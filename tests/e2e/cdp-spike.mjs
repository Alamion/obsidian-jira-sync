#!/usr/bin/env node
/**
 * Autonomous spike check over the Chrome DevTools Protocol.
 *
 * Prerequisites:
 *   - Obsidian is running with --remote-debugging-port=<port>
 *   - The vault contains spike-kanban.base + spike-cards/
 *
 * It does not use the mouse, clipboard, or the user's display.
 */

import { connect, delay } from './cdp-client.mjs';

const PORT = process.env.CDP_PORT || '9223';
const BASE_NAME = process.env.SPIKE_BASE || 'spike-kanban.base';
const EXPECTED_BUILD = process.env.SPIKE_BUILD || 'v5';
const REPORT_PATH = process.env.REPORT_PATH || '/tmp/opencode/obsidian-e2e/e2e-report.json';
const SHOT_PATH = process.env.SHOT_PATH || '/tmp/opencode/obsidian-e2e/e2e-final.png';

const checks = [];
function check(name, ok, details = undefined) {
	checks.push({ name, ok: Boolean(ok), details });
	if (!ok) console.error(`FAIL ${name}`, details ?? '');
	else console.log(`ok   ${name}`);
}

async function main() {
	const client = await connect(PORT, { timeoutMs: 30000 });
	const { send, evaluate, waitFor, close } = client;
	const step = (name) => console.error(`[step] ${name}`);

	const setStatus = async (path, status) => {
		await evaluate(`(async () => {
			const file = app.vault.getAbstractFileByPath(${JSON.stringify(path)});
			if (!file) throw new Error('missing file: ' + ${JSON.stringify(path)});
			await app.fileManager.processFrontMatter(file, (fm) => { fm.status = ${JSON.stringify(status)}; });
			return true;
		})()`);
		await delay(350);
	};

	const statusOf = async (path) => {
		const text = await evaluate(`app.vault.adapter.read(${JSON.stringify(path)})`);
		const match = String(text).match(/^status:\s*(.*)$/m);
		return match ? match[1].trim() : '';
	};

	step('enable CDP domains');
	await send('Runtime.enable');
	await send('Page.enable');

	step('wait for app');
	await waitFor('app && app.vault && app.workspace');
	await waitFor(`app.plugins && app.plugins.plugins['jira-sync']`, 25000);
	check('vault is the isolated e2e vault', (await evaluate('app.vault.getName()')) === 'vault');

	const pluginInfo = await evaluate(`(() => {
		const plugin = app.plugins.plugins['jira-sync'];
		return plugin ? { version: plugin.manifest.version, id: plugin.manifest.id } : null;
	})()`);
	check('jira-sync plugin is loaded', Boolean(pluginInfo), pluginInfo);
	check(
		'spike commands are registered',
		await evaluate(`Boolean(app.commands.commands['jira-sync:kanban-spike-cycle-colors'])`),
	);

	step('open base');
	await evaluate(`app.workspace.openLinkText(${JSON.stringify(BASE_NAME)}, '', false)`);
	await waitFor(`document.querySelector('.jira-kanban-spike')`);
	await waitFor(`document.querySelector('.jira-kanban-spike [data-column]')`, 15000);
	step('base rendered');

	const ROOT = `([...document.querySelectorAll('.jira-kanban-spike')].find((el) => el.querySelector('[data-column]')) || document.querySelector('.jira-kanban-spike'))`;
	const header = await evaluate(`${ROOT}?.textContent || ''`);
	check(`view build is ${EXPECTED_BUILD}`, header.includes(`build ${EXPECTED_BUILD}`), header.slice(0, 200));

	const columns = await evaluate(`(() => {
		const root = ${ROOT};
		return root ? [...root.querySelectorAll('[data-column]')].map((el) => el.dataset.column) : [];
	})()`);
	check(
		'columns include empty Review and uncategorized group',
		['To Do', 'In Progress', 'Review', 'Done', '∅'].every((column) => columns.includes(column)),
		columns,
	);

	const keys = await evaluate(`(() => {
		const root = ${ROOT};
		return root ? [...root.querySelectorAll('[data-key]')].map((el) => el.dataset.key) : [];
	})()`);
	check('cards include SPIKE-1 and nested SPIKE-5', keys.includes('SPIKE-1') && keys.includes('SPIKE-5'), keys);

	const nested = await evaluate(`(() => {
		const root = ${ROOT};
		const parent = root ? [...root.querySelectorAll('[data-key]')].find((el) => el.dataset.key === 'SPIKE-1') : null;
		return Boolean(parent && parent.querySelector('[data-key="SPIKE-5"]'));
	})()`);
	check('SPIKE-5 is nested inside SPIKE-1', nested);

	// Colors
	step('colors');
	await evaluate(`app.commands.executeCommandById('jira-sync:kanban-spike-cycle-colors')`);
	await delay(600);
	const colorState = await evaluate(`(() => {
		const root = ${ROOT};
		const column = root ? [...root.querySelectorAll('[data-column]')].find((el) => el.dataset.column === 'In Progress') : null;
		if (!column) return null;
		const style = getComputedStyle(column);
		return { borderTopColor: style.borderTopColor, background: style.backgroundColor };
	})()`);
	check(
		'colors are applied to a column',
		Boolean(colorState && colorState.borderTopColor !== 'rgba(0, 0, 0, 0)'),
		colorState,
	);

	// Parent / child independence through commands
	step('parent/child commands');
	await setStatus('spike-cards/alpha.md', 'To Do');
	await setStatus('spike-cards/child.md', 'In Progress');
	await evaluate(`app.commands.executeCommandById('jira-sync:kanban-spike-move-child')`);
	await delay(700);
	check('child-only move updates child', (await statusOf('spike-cards/child.md')) === 'Done');
	check('child-only move leaves parent', (await statusOf('spike-cards/alpha.md')) === 'To Do');

	await evaluate(`app.commands.executeCommandById('jira-sync:kanban-spike-move-parent')`);
	await delay(700);
	check('parent-only move updates parent', (await statusOf('spike-cards/alpha.md')) === 'Review');
	check('parent-only move leaves child', (await statusOf('spike-cards/child.md')) === 'Done');

	await evaluate(`app.commands.executeCommandById('jira-sync:kanban-spike-move-parent-with-children')`);
	await delay(900);
	check(
		'explicit cascade updates parent and child',
		(await statusOf('spike-cards/alpha.md')) === 'In Progress' &&
			(await statusOf('spike-cards/child.md')) === 'In Progress',
	);

	// Real DOM drag events (no OS pointer)
	step('DOM drag events');
	await setStatus('spike-cards/alpha.md', 'To Do');
	await setStatus('spike-cards/child.md', 'In Progress');
	await delay(500);

	const childDragPath = await evaluate(`(() => {
		const root = ${ROOT};
		const child = root ? root.querySelector('[data-path="spike-cards/child.md"]') : null;
		if (!child) return null;
		const dt = new DataTransfer();
		child.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
		return dt.getData('text/plain');
	})()`);
	check(
		'child drag carries only the child path (stopPropagation works)',
		childDragPath === 'spike-cards/child.md',
		childDragPath,
	);

	const parentDragPath = await evaluate(`(() => {
		const root = ${ROOT};
		const parent = root ? root.querySelector('[data-path="spike-cards/alpha.md"]') : null;
		if (!parent) return null;
		const dt = new DataTransfer();
		parent.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
		return dt.getData('text/plain');
	})()`);
	check('parent drag carries the parent path', parentDragPath === 'spike-cards/alpha.md', parentDragPath);

	const dropResult = await evaluate(`(() => {
		const root = ${ROOT};
		const child = root ? root.querySelector('[data-path="spike-cards/child.md"]') : null;
		const target = root ? [...root.querySelectorAll('[data-drop-column]')].find((el) => el.dataset.dropColumn === 'Done') : null;
		if (!child || !target) return { ok: false, reason: 'missing child or target' };
		const dt = new DataTransfer();
		child.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
		target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
		target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
		return { ok: true, payload: dt.getData('text/plain') };
	})()`);
	check('DOM drop dispatched', dropResult?.ok, dropResult);
	await delay(900);
	check('DOM drop changes child status only', (await statusOf('spike-cards/child.md')) === 'Done');
	check('DOM drop leaves parent status', (await statusOf('spike-cards/alpha.md')) === 'To Do');

	// Config persistence in the .base file
	const baseFile = await evaluate(`app.vault.adapter.read(${JSON.stringify(BASE_NAME)})`);
	check('spikeColors persisted in .base', String(baseFile).includes('spikeColors'));
	check('spikeColumns persisted in .base', String(baseFile).includes('spikeColumns'));

	// Screenshot for humans
	const shot = await send('Page.captureScreenshot', { format: 'png' });
	if (shot?.data) {
		const fs = await import('node:fs');
		fs.writeFileSync(SHOT_PATH, Buffer.from(shot.data, 'base64'));
	}

	const fs = await import('node:fs');
	fs.mkdirSync(REPORT_PATH.replace(/\/[^/]+$/, ''), { recursive: true });
	fs.writeFileSync(REPORT_PATH, JSON.stringify({ checks, shot: SHOT_PATH }, null, 2));

	const failed = checks.filter((item) => !item.ok);
	console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
	console.log(`report: ${REPORT_PATH}`);
	console.log(`screenshot: ${SHOT_PATH}`);
	close();
	if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
