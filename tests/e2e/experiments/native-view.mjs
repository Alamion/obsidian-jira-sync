import { parse, stringify } from 'yaml';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const fixtures = ['edge'];
export async function run(h, { manifest }) {
	const path = 'V2 native probe.base';
	const waitSaved = async (predicate) => {
		for (let i = 0; i < 80; i++) {
			if (predicate(await h.readVault(path))) return;
			await delay(100);
		}
		throw new Error('Host persistence timed out');
	};
	const fixture = parse(await h.readVault(manifest.datasets.edge.base));
	fixture.formulas = { caption: '"Formula: " + file.name' };
	fixture.views[0].type = 'table';
	fixture.views[0].name = 'V2 native probe unique';
	fixture.views[0].order.push('formula.caption');
	await h.evaluate(
		`(async () => { await app.vault.create(${JSON.stringify(path)}, ${JSON.stringify(stringify(fixture))}); await app.workspace.openLinkText(${JSON.stringify(path)}, '', false); })()`,
	);
	await h.waitFor(`document.querySelector('.workspace-leaf.mod-active .bases-table')`);
	await h.click('.workspace-leaf.mod-active .bases-toolbar-views-menu .text-icon-button');
	await h.click('.menu.bases-toolbar-views-menu .bases-toolbar-menu-item.mod-active .bases-toolbar-menu-item-icon');
	await h.click('.menu.bases-toolbar-views-menu .view-config-menu .combobox-button');
	const suggestion = async (text) => {
		await h.waitFor(
			`(() => { const e = [...document.querySelectorAll('.combobox .suggestion-title')].find(e => e.getBoundingClientRect().width && e.textContent.trim() === ${JSON.stringify(text)}); if (!e) return false; e.dataset.nativeProbe = 'target'; return true; })()`,
		);
		await h.click('[data-native-probe="target"]');
		await h.evaluate(`document.querySelectorAll('[data-native-probe]').forEach(e => delete e.dataset.nativeProbe)`);
	};
	await suggestion('Jira Kanban');
	await h.click('.menu.bases-toolbar-views-menu .close-icon');
	await h.waitFor(`document.querySelector('.workspace-leaf.mod-active .jira-kanban')`);
	h.check('native selector chooses registered Jira view without creation command', true);
	await h.click('.workspace-leaf.mod-active .bases-toolbar-sort-menu .text-icon-button');
	await h.click('.menu.bases-toolbar-sort-menu .bases-groupby-container .bases-sort-property');
	await suggestion('assignee');
	await h.waitFor(
		`document.querySelector('.workspace-leaf.mod-active .jira-kanban')?.dataset.groupProperty === 'note.assignee'`,
	);
	h.check('actual native grouping is seen by guarded adapter', true);
	await h.client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
	await h.client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', windowsVirtualKeyCode: 27 });
	h.check(
		'formulas evaluate per entry rather than against active Base',
		await h.evaluate(
			`(() => { const entries = app.workspace.activeLeaf.view.controller.view.data.data; const values = entries.slice(0,3).map(e => e.getValue('formula.caption').toString()); return values.length === 3 && new Set(values).size === 3 && values.every(v => v.startsWith('Formula: ')); })()`,
		),
	);
	const saveObservation = await h.evaluate(
		`(async () => { const host = app.workspace.activeLeaf.view; host.controller.view.config.set('v2Probe', 'saved-marker'); const inMemory = host.controller.view.config.get('v2Probe'); const persistedImmediately = (await app.vault.read(host.file)).includes('saved-marker'); return { inMemory, persistedImmediately }; })()`,
	);
	h.check('config.set is immediately readable in memory', saveObservation.inMemory === 'saved-marker');
	await waitSaved((text) => text.includes('saved-marker'));
	h.check('config.set is persisted by the host (not assumed synchronous)', true, saveObservation);
	await h.evaluate(`app.workspace.activeLeaf.view.controller.view.config.set('v2Probe', null)`);
	await waitSaved((text) => !text.includes('saved-marker'));
	h.check('null resets experimental view option durably', true);
	await h.waitFor(
		`(() => { const runtime = app.plugins.plugins['jira-sync'].kanbanRuntime; const view = app.workspace.activeLeaf.view.controller.view; return runtime.origin(view.sourceView)?.originBasePath === ${JSON.stringify(path)}; })()`,
	);
	await h.evaluate(
		`(async () => { const host = app.workspace.activeLeaf.view; await app.vault.create('V2 native copied.base', await app.vault.read(host.file)); })()`,
	);
	await h.waitFor(
		`(() => { const r = app.plugins.plugins['jira-sync'].kanbanRuntime; return !r.origin(app.workspace.activeLeaf.view.controller.view.sourceView); })()`,
	);
	h.check('copied saved origins are ambiguous in actual runtime', true);
	await h.evaluate(`app.vault.delete(app.vault.getFileByPath('V2 native copied.base'))`);
	const rawUnknown = JSON.stringify({ schemaVersion: 999, opaque: { preserve: [1, 'future'] } });
	await h.evaluate(
		`app.workspace.activeLeaf.view.controller.view.config.set('jiraKanban', ${JSON.stringify(rawUnknown)})`,
	);
	await waitSaved((text) => text.includes('future'));
	const unknownSaved = await h.readVault(path);
	await h.evaluate(`app.workspace.activeLeaf.view.controller.view.onDataUpdated()`);
	await h.client.send('Page.reload');
	await h.waitFor(
		`app.workspace.layoutReady && app.workspace.activeLeaf?.view?.controller?.view?.config?.get('jiraKanban') === ${JSON.stringify(rawUnknown)}`,
		30000,
	);
	h.check(
		'unknown schema is preserved through render and actual host reload',
		parse(unknownSaved).views[0].jiraKanban === rawUnknown &&
			parse(await h.readVault(path)).views[0].jiraKanban === rawUnknown,
	);
	const menu = await h.evaluate(
		`(() => { const c = app.workspace.activeLeaf.view.controller; const header = c.viewHeaderEl; if (!(header instanceof HTMLElement)) return { available: false }; const button = document.createElement('button'); button.textContent = '⋯'; button.ariaLabel = 'Experimental board settings'; button.dataset.v2ProbeMenu = 'button'; const popover = document.createElement('div'); popover.className = 'menu'; popover.hidden = true; popover.dataset.v2ProbeMenu = 'popover'; const action = document.createElement('button'); action.textContent = 'Board settings (probe only)'; action.onclick = () => { popover.hidden = true; button.dataset.invoked = 'true'; }; popover.append(action); button.onclick = () => { popover.hidden = !popover.hidden; }; header.append(button, popover); const r = button.getBoundingClientRect(), p = header.getBoundingClientRect(); return { available: true, fits: r.width > 0 && r.right <= p.right && r.height <= 44 }; })()`,
	);
	h.check('compact experimental menu fits the actual Bases header slot', menu.available && menu.fits);
	await h.click('[data-v2-probe-menu="button"]');
	await h.click('[data-v2-probe-menu="popover"] button');
	h.check(
		'header menu can invoke a settings action without note writes',
		await h.evaluate(`document.querySelector('[data-v2-probe-menu="button"]').dataset.invoked === 'true'`),
	);
	await h.evaluate(`document.querySelectorAll('[data-v2-probe-menu]').forEach(e => e.remove())`);
	await writeFile(
		join(dirname(process.env.REPORT_PATH), 'native-probe-limits.json'),
		JSON.stringify(
			{
				host: '1.10.3',
				header: 'Disposable DOM slot/interaction experiment, not Obsidian Menu API or product UI implementation',
				grouping: 'Private host adapter guarded; no public SDK grouping setter',
				minimumHost: '1.10.1 untested',
				mobile: 'unverified',
				saveObservation,
			},
			null,
			2,
		),
	);
}
