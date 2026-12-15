import assert from 'node:assert/strict';
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';

// Reviewed interaction contract: one record, explicit Save, automatic isolated assistance.
export async function run(h, { vaultPath }) {
	const root = dirname(process.env.REPORT_PATH),
		plugin = `app.plugins.plugins['jira-sync']`;
	const reviewLocale = process.env.E2E_LOCALE ?? 'en';
	assert.ok(['en', 'ru'].includes(reviewLocale), 'E2E_LOCALE must be en or ru');
	// The host caches its language at startup. Reload the throwaway host, not only
	// the plugin, so public getLanguage() and native controls see the real locale.
	await h.evaluate(`localStorage.setItem('language',${JSON.stringify(reviewLocale)});null`);
	await h.reload(`typeof app!=='undefined' && app.workspace.layoutReady && Boolean(${plugin})`);
	const multilineSource =
		String.raw`(issue) => {
    const description = issue?.fields?.description || '';
    const match = description.match(/https?:\/\/[^\s"\\]*confluence[^\s\\"]*/i);
    return match ? ` +
		'`[Аналитика](${match[0]})`' +
		String.raw` : '';
}`;
	const shot = async (name) => {
		await h.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))');
		const { data } = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(root, `${name}.png`), Buffer.from(data, 'base64'));
	};
	const change = (selector, value, event = 'input') =>
		h.evaluate(`(()=>{
		const el=document.querySelector(${JSON.stringify(selector)});
		el.value=${JSON.stringify(value)};el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));return null})()`);
	const key = async (key, code, windowsVirtualKeyCode, modifiers = 0) => {
		for (const type of ['keyDown', 'keyUp'])
			await h.client.send('Input.dispatchKeyEvent', {
				type,
				key,
				code,
				windowsVirtualKeyCode,
				modifiers,
				...(type === 'keyDown' && key === 'Enter' ? { text: '\r' } : {}),
			});
	};
	const completionReady = async (label) => {
		await h.waitFor(
			`document.querySelector('.cm-completionLabel')?.textContent.includes(${JSON.stringify(label)})`,
		);
		// Respect CM6's deliberate interaction delay before accepting a newly opened tooltip.
		await h.evaluate(
			`new Promise(resolve=>{let frames=0;const frame=()=>++frames>=8?resolve(null):requestAnimationFrame(frame);requestAnimationFrame(frame)})`,
		);
	};
	const chooseCompletion = async (label) => {
		const options = `.cm-tooltip-autocomplete [role="option"]`;
		await h.waitFor(
			`[...document.querySelectorAll('${options} .cm-completionLabel')].some(el=>el.textContent.split(' · ')[0]===${JSON.stringify(label)})`,
		);
		await h.evaluate(
			`new Promise(resolve=>{let frames=0;const frame=()=>++frames>=8?resolve(null):requestAnimationFrame(frame);requestAnimationFrame(frame)})`,
		);
		for (let i = 0; i < 100; i++) {
			if (
				await h.evaluate(
					`document.querySelector('${options}[aria-selected="true"] .cm-completionLabel')?.textContent.split(' · ')[0]===${JSON.stringify(label)}`,
				)
			)
				return;
			await key('ArrowDown', 'ArrowDown', 40);
		}
		throw new Error(`Completion option was not reachable: ${label}`);
	};
	const source = async (text, direction = 'expression') => {
		if (await h.evaluate(`!!document.querySelector('.cm-tooltip-autocomplete')`)) await key('Escape', 'Escape', 27);
		await h.click(`[data-mapping="${direction}"] .cm-content`);
		await key('a', 'KeyA', 65, 2);
		await h.client.send('Input.insertText', { text });
	};
	const status = (expected, direction = 'result') =>
		h.waitFor(
			`document.querySelector('[data-mapping="${direction}"]')?.dataset.status===${JSON.stringify(expected)}`,
			12000,
		);
	const testRow = async (direction, index, text) => {
		const row = `.mapping-authoring-tests[data-direction="${direction}"] .mapping-authoring-test:nth-of-type(${index})`;
		await h.click(`${row} .cm-content`);
		await key('a', 'KeyA', 65, 2);
		await h.client.send('Input.insertText', { text });
		return row;
	};
	const open = async (name) => {
		await h.evaluate(
			`(()=>{${name ? `document.querySelector('[data-mapping-record="${name}"] [data-mapping="edit"]')` : `document.querySelector('[data-mapping="open"]')`}.click();return null})()`,
		);
		await h.waitFor(`document.querySelector('[data-mapping="to-expression"] .cm-content')`);
	};
	const confirm = (accept) =>
		h.evaluate(`(()=>{const modal=[...document.querySelectorAll('.modal')].at(-1);
		modal.querySelectorAll('button')[${accept ? 0 : 1}].click();return null})()`);
	const close = async (discard = false, evidence) => {
		await h.click('[data-mapping="close"]');
		if (discard) {
			await h.waitFor(`document.querySelectorAll('.modal').length>=3`);
			if (evidence) {
				await shot(`${evidence}-narrow`);
				h.check(
					`confirmation buttons stay inside the narrow dialog ${evidence}`,
					await h.evaluate(`(()=>{
					const modal=[...document.querySelectorAll('.modal')].at(-1),box=modal.getBoundingClientRect();
					return [...modal.querySelectorAll('button')].every(button=>{
						const r=button.getBoundingClientRect();return r.left>=box.left && r.right<=box.right && r.bottom<=box.bottom;
					});
				})()`),
				);
				await h.client.send('Emulation.setDeviceMetricsOverride', {
					width: 1440,
					height: 900,
					deviceScaleFactor: 1,
					mobile: false,
				});
				await shot(`${evidence}-normal`);
			}
			await confirm(true);
		}
		await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	};
	const hashNotes = async (directory = vaultPath) => {
		const hashes = {};
		for (const item of await readdir(directory, { withFileTypes: true })) {
			if (item.name === '.obsidian') continue;
			const path = join(directory, item.name);
			if (item.isDirectory()) Object.assign(hashes, await hashNotes(path));
			else if (item.name.endsWith('.md'))
				hashes[path.slice(vaultPath.length)] = createHash('sha256')
					.update(await readFile(path))
					.digest('hex');
		}
		return hashes;
	};
	const sentinels = Object.fromEntries(
		['issue', 'source', 'result', 'credential', 'decoy'].map((name) => [
			name,
			`MAPPING_PRIVATE_${name}_${randomBytes(12).toString('hex')}`,
		]),
	);
	const diagnostics = [],
		opaque = [];
	const capture = (event) => {
		const packet = JSON.parse(event.data);
		if (!['Runtime.consoleAPICalled', 'Runtime.exceptionThrown', 'Log.entryAdded'].includes(packet.method)) return;
		diagnostics.push(JSON.stringify(packet.params));
		if (packet.params?.args?.some((arg) => arg.objectId)) opaque.push(packet.method);
	};
	h.client.ws.addEventListener('message', capture);
	await h.client.send('Runtime.enable');
	await h.client.send('Log.enable');
	if (process.env.E2E_THEME_CSS) {
		const themePrefix = (await readFile(process.env.E2E_THEME_CSS, 'utf8')).slice(0, 200).trim();
		await h.waitFor(
			`[...document.querySelectorAll('style')].some(el=>el.textContent.includes(${JSON.stringify(themePrefix)}))`,
		);
		h.check('requested review theme is actually loaded in the native host', true);
	}
	await h.seedJiraFixture('/jira-a', 'MAP-1');
	await h.patchJiraFixture('/jira-a', 'MAP-1', {
		summary: 'Mapping sample',
		customfield_demo: { value: 'Nested example', count: 0, flag: false },
		description: 'See https://docs.confluence.example/pages/123 for details.',
		privacy_sample: sentinels.issue,
	});
	const notePath = 'mapping-inputs-note.md';
	const noteText = '---\nlabel: Note value\ncount: 3\nquoted: "123"\n---\n`jira-sync-line-summary`Body summary\n';
	const decoyNotePath = 'mapping-inputs-decoy.md';
	await h.evaluate(`(async()=>{
		await app.vault.create(${JSON.stringify(notePath)},${JSON.stringify(noteText)});
		await app.vault.create(${JSON.stringify(decoyNotePath)},${JSON.stringify(`private decoy ${sentinels.decoy}`)});
		return null
	})()`);
	const notesBefore = await hashNotes(),
		offset = (await h.ledger()).length;
	await h.evaluate(`(()=>{app.setting.open();app.setting.openTabById('jira-sync');
		const button=document.querySelector('[data-mapping="open"]');
		const header=button.closest('.jira-collapsible-section').querySelector('.jira-collapsible-header');
		if(header.getAttribute('aria-expanded')==='false')header.click();return null})()`);
	await h.evaluate(`(async()=>{await ${plugin}.settingsSaveChain;return null})()`);
	const before = await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8');
	await h.evaluate(`(()=>{
		${plugin}.settings.connections[0].password=${JSON.stringify(sentinels.credential)};
		const original=Worker.prototype.postMessage;
		window.__mappingPacketAudit={count:0,bad:0};
		Worker.prototype.postMessage=function(data,...rest){
			const text=JSON.stringify(data);window.__mappingPacketAudit.count++;
			if(${JSON.stringify([sentinels.credential, sentinels.decoy])}.some(value=>text.includes(value)))window.__mappingPacketAudit.bad++;
			return original.call(this,data,...rest);
		};
		window.__mappingRestorePackets=()=>{Worker.prototype.postMessage=original};
		window.__mappingDecoy=${JSON.stringify(sentinels.decoy)};return null;
	})()`);
	await open();
	h.check(
		'authoring uses the actual host language after reload',
		await h.evaluate(
			`document.querySelector('[data-mapping="field-name"]').getAttribute('aria-label')===${JSON.stringify(reviewLocale === 'ru' ? 'Имя поля в Obsidian' : 'Field name in Obsidian')}`,
		),
	);
	h.check(
		'single-record modal has both directions, no mandatory Test/suggestion buttons and no Draft heading',
		await h.evaluate(`!document.querySelector('[data-mapping="test"],[data-mapping="suggest"]') &&
			![...document.querySelectorAll('.jira-mapping-authoring h3')].some(el=>/draft|черновик/i.test(el.textContent))`),
	);
	await change('[data-mapping="field-name"]', 'review_summary');
	await change('[data-mapping="jira-field-tag"]', 'summary');
	h.check(
		'identity fields scroll with the body and stay out of the fixed header',
		await h.evaluate(`(() => {
			const field = document.querySelector('.jira-kanban-inspector-list .mapping-authoring-metadata [data-mapping="field-name"]');
			const header = document.querySelector('.jira-kanban-inspector-controls [data-mapping="field-name"]');
			return !!field && !header && !!field.placeholder && !!document.querySelector('[data-mapping="field-name"]').placeholder.trim();
		})()`),
	);
	const layout = await h.evaluate(`(() => {
			const [from, to] = document.querySelectorAll('.mapping-authoring-direction');
			const fromDetails = [...from.querySelectorAll(':scope > details')];
			const toDetails = [...to.querySelectorAll(':scope > details')];
			return {
				fromDetails: fromDetails.length,
				issueMode: !!fromDetails[0]?.querySelector('[data-mapping="issue-mode"]'),
				issueKey: !!fromDetails[0]?.querySelector('[data-mapping="issue-key"]'),
				extraValues: !!fromDetails[0]?.querySelector('[data-mapping="data-source"]'),
				json: !!fromDetails[1]?.querySelector('.jira-raw-issue-container'),
				fromTests: !!fromDetails[2]?.classList.contains('mapping-authoring-tests'),
				related: !!fromDetails[3]?.querySelector('[data-mapping="related-enabled"]'),
				toDetails: toDetails.length,
				valueMode: !!toDetails[0]?.querySelector('[data-mapping="value-mode"]'),
				value: !!toDetails[0]?.querySelector('[data-mapping="value"]'),
				notePath: !!toDetails[0]?.querySelector('[data-mapping="note-path"]'),
				toTests: !!toDetails[1]?.classList.contains('mapping-authoring-tests'),
				collapsed: !fromDetails.some((details) => details.open) && !toDetails.some((details) => details.open),
			};
		})()`);
	assert.deepEqual(layout, {
		fromDetails: 4,
		issueMode: true,
		issueKey: true,
		extraValues: true,
		json: true,
		fromTests: true,
		related: true,
		toDetails: 2,
		valueMode: true,
		value: true,
		notePath: true,
		toTests: true,
		collapsed: true,
	});
	h.check('each direction keeps its test inputs in a collapsed spoiler', true);
	await change('[data-mapping="issue-key"]', 'MAP-1');
	await status('success');
	await status('success', 'to-result');
	h.check(
		'sample fetch and both previews run automatically on the actual host',
		await h.evaluate(`document.querySelector('[data-mapping="result"]').textContent==='"Mapping sample"'`),
	);
	h.check(
		'suggestion provenance and highlighted issue JSON are shown',
		await h.evaluate(
			`document.querySelector('[data-mapping="source"]').textContent.includes('MAP-1') && !!document.querySelector('.jira-mapping-authoring .jira-json-key')`,
		),
	);
	await h.client.send('Network.enable');
	await h.client.send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
	await source('return [typeof app,typeof process,typeof fetch,typeof require].join(",");');
	await status('success');
	h.check(
		'automatic cold Worker is offline and cannot access host globals',
		await h.evaluate(
			`document.querySelector('[data-mapping="result"]').textContent==='"undefined,undefined,undefined,undefined"'`,
		),
	);
	await h.client.send('Network.setBlockedURLs', { urls: [] });
	await source('iss');
	await chooseCompletion('issue');
	await key('Tab', 'Tab', 9);
	await chooseCompletion('issue.fields');
	h.check(
		'Tab automatically reopens child paths without suggesting the accepted root again',
		await h.evaluate(
			`document.querySelector('[data-mapping="expression"] .cm-content').textContent==='issue' &&
		![...document.querySelectorAll('.cm-completionLabel')].some(el=>el.textContent.split(' · ')[0]==='issue')`,
		),
	);
	await shot('mapping-review-tab-root');
	await key('Tab', 'Tab', 9);
	await chooseCompletion('issue.fields.customfield_demo');
	await key('ArrowDown', 'ArrowDown', 40);
	await key('ArrowUp', 'ArrowUp', 38);
	await key('Tab', 'Tab', 9);
	await chooseCompletion('issue.fields.customfield_demo.value');
	await shot('mapping-review-tab-nested');
	await key('Tab', 'Tab', 9);
	await status('success');
	await h.waitFor(`!document.querySelector('.cm-tooltip-autocomplete')`);
	h.check(
		'Tab and arrows traverse root to nested leaf without typing dots or repeating the accepted path',
		await h.evaluate(
			`document.querySelector('[data-mapping="expression"] .cm-content').textContent==='issue.fields.customfield_demo.value' &&
		document.querySelector('[data-mapping="result"]').textContent==='"Nested example"' &&
		document.querySelector('[data-mapping="expression"]').contains(document.activeElement)`,
		),
	);
	await source('issue.fields.customfield_demo.va');
	await completionReady('customfield_demo.value');
	await shot('mapping-review-completion');
	await key('Tab', 'Tab', 9);
	await status('success');
	h.check(
		'Tab accepts the suggestion without moving editor focus',
		await h.evaluate(`document.querySelector('[data-mapping="expression"] .cm-content').textContent==='issue.fields.customfield_demo.value' &&
			document.querySelector('[data-mapping="expression"]').contains(document.activeElement)`),
	);
	await source('issue.fields.customfield_demo.va');
	await completionReady('customfield_demo.value');
	await key('Enter', 'Enter', 13);
	await status('success');
	h.check(
		'real keyboard completion inserts the nested source and updates its result automatically',
		await h.evaluate(`document.querySelector('[data-mapping="expression"] .cm-content').textContent==='issue.fields.customfield_demo.value' &&
			document.querySelector('[data-mapping="result"]').textContent==='"Nested example"'`),
	);
	h.check(
		'Enter accepts the suggestion and blurs the editor',
		await h.evaluate(`!document.querySelector('[data-mapping="expression"]').contains(document.activeElement)`),
	);
	await h.click('[data-mapping="expression"] .cm-content');
	const indexBuildMs = await h.evaluate(
		`Number(document.querySelector('[data-mapping="expression"]').dataset.indexBuildMs)`,
	);
	h.check(
		'editor has a rendered visible caret',
		await h.evaluate(`(()=>{
		const cursor=document.querySelector('[data-mapping="expression"] .cm-cursor');
		if(!cursor)return false;const style=getComputedStyle(cursor);
		return style.borderLeftColor!=='transparent' && parseFloat(style.borderLeftWidth)>0 && cursor.getBoundingClientRect().height>0;
	})()`),
	);
	await shot('mapping-review-caret');
	const caret = await h.evaluate(`(()=>{
		const cursor=document.querySelector('[data-mapping="expression"] .cm-cursor');
		const editor=document.querySelector('[data-mapping="expression"]');
		const rect=editor.getBoundingClientRect();
		return { focused:editor.contains(document.activeElement),cursorVisibility:cursor ? getComputedStyle(cursor).visibility : 'missing',
			x:rect.x,y:rect.y,width:rect.width,height:rect.height};
	})()`);
	h.check('caret belongs to the focused editable area', caret.focused && caret.cursorVisibility === 'visible');
	const caretShot = await h.client.send('Page.captureScreenshot', {
		format: 'png',
		clip: { x: caret.x, y: caret.y, width: caret.width, height: caret.height, scale: 1 },
	});
	await writeFile(join(root, 'mapping-review-caret-detail.png'), Buffer.from(caretShot.data, 'base64'));
	await change('[data-mapping="value"]', '{"label":"Local","count":0}');
	await source('val', 'to-expression');
	await chooseCompletion('value');
	await key('Tab', 'Tab', 9);
	await chooseCompletion('value.label');
	await key('Tab', 'Tab', 9);
	await status('success', 'to-result');
	await h.waitFor(`!document.querySelector('.cm-tooltip-autocomplete')`);
	h.check(
		'To Jira also chains root to value leaf using only Tab and arrows',
		await h.evaluate(
			`document.querySelector('[data-mapping="to-expression"] .cm-content').textContent==='value.label' &&
		document.querySelector('[data-mapping="to-result"]').textContent==='"Local"' &&
		document.querySelector('[data-mapping="to-expression"]').contains(document.activeElement)`,
		),
	);
	await source('value.la', 'to-expression');
	await completionReady('value.label');
	await key('Tab', 'Tab', 9);
	h.check(
		'To Jira Tab accepts and retains focus',
		await h.evaluate(
			`document.querySelector('[data-mapping="to-expression"] .cm-content').textContent==='value.label' &&
		document.querySelector('[data-mapping="to-expression"]').contains(document.activeElement)`,
		),
	);
	await source('value.la', 'to-expression');
	await completionReady('value.label');
	await key('Enter', 'Enter', 13);
	h.check(
		'To Jira Enter accepts and blurs',
		await h.evaluate(
			`document.querySelector('[data-mapping="to-expression"] .cm-content').textContent==='value.label' &&
		!document.querySelector('[data-mapping="to-expression"]').contains(document.activeElement)`,
		),
	);
	await status('success', 'to-result');
	h.check(
		'To Jira uses the visible manual JSON value',
		await h.evaluate(`document.querySelector('[data-mapping="to-result"]').textContent==='"Local"'`),
	);
	await source('return 0;');
	await key('Enter', 'Enter', 13);
	h.check(
		'Enter without a suggestion still creates a code line',
		await h.evaluate(
			`document.querySelectorAll('[data-mapping="expression"] .cm-line').length===2 &&
		document.querySelector('[data-mapping="expression"]').contains(document.activeElement)`,
		),
	);
	await source('return 0;');
	await key('Tab', 'Tab', 9);
	h.check(
		'Tab without a suggestion keeps ordinary focus navigation',
		await h.evaluate(
			`!document.querySelector('[data-mapping="expression"]').contains(document.activeElement) &&
		document.querySelector('[data-mapping="expression"] .cm-content').textContent==='return 0;'`,
		),
	);
	await source(
		`/*${sentinels.source}*/globalThis.__reviewHostExecution=1;return ${JSON.stringify(sentinels.result)};`,
	);
	await status('success');
	h.check(
		'automatic preview stays in the guest and does not execute in the host',
		await h.evaluate(`typeof globalThis.__reviewHostExecution==='undefined' &&
			document.querySelector('[data-mapping="result"]').textContent===${JSON.stringify(JSON.stringify(sentinels.result))}`),
	);
	await source('while(true){}');
	await status('timeout');
	await source('function f(){return f()} return f();');
	await status('expression-error');
	await shot('mapping-review-recursion');
	await source('issue.fields.customfield_demo.value');
	await status('success');
	h.check(
		'the same editor recovers after timeout and recursion',
		await h.evaluate(`document.querySelector('[data-mapping="result"]').textContent==='"Nested example"'`),
	);
	h.check(
		'automatic assistance never persists settings before Save',
		(await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8')) === before,
	);

	// Preview inputs (T054/T055): value mode, note field by authored name, extra values for both directions.
	const noteHashBefore = (await hashNotes())[`/${notePath}`];
	await change('[data-mapping="field-name"]', 'label');
	await source('value', 'to-expression');
	await change('[data-mapping="value-mode"]', 'note', 'change');
	await h.evaluate(`(()=>{
		const vault=app.vault, original=vault.read;
		window.__mappingRestoreNoteRead=()=>{vault.read=original;delete window.__mappingRestoreNoteRead};
		vault.read=async function(file){if(file.path===${JSON.stringify(notePath)})await new Promise(r=>setTimeout(r,800));return original.call(this,file)};
		return null
	})()`);
	await change('[data-mapping="note-path"]', notePath);
	await h.waitFor(`document.querySelector('[data-mapping="note-value"]').dataset.status==='loading'`);
	await status('unsupported-input', 'to-result');
	await h.waitFor(`document.querySelector('[data-mapping="note-value"]').textContent.includes('Note value')`);
	await status('success', 'to-result');
	await h.evaluate('window.__mappingRestoreNoteRead();null');
	h.check(
		'note mode takes the value from the Obsidian field name and hides manual JSON',
		await h.evaluate(`document.querySelector('[data-mapping="to-result"]').textContent==='\"Note value\"' &&
			document.querySelector('[data-mapping="value"]').closest('.setting-item').hidden &&
			document.querySelector('[data-mapping="note-value"]').textContent.includes('label') &&
			document.querySelector('[data-mapping="note-value"]').textContent.includes('Note value')`),
	);
	await change('[data-mapping="field-name"]', 'quoted');
	await h.waitFor(`document.querySelector('[data-mapping="to-result"]').textContent==='"123"'`);
	h.check('note preview preserves quoted frontmatter strings without implicit JSON parsing', true);
	await change('[data-mapping="field-name"]', 'label');
	await h.waitFor(`document.querySelector('[data-mapping="to-result"]').textContent==='"Note value"'`);
	h.check('reading a note value never writes the note', (await hashNotes())[`/${notePath}`] === noteHashBefore);
	await h.evaluate(`(async()=>{
		await app.vault.modify(app.vault.getAbstractFileByPath(${JSON.stringify(notePath)}),'---\\nlabel: Changed\\n---\\n');
		return null
	})()`);
	await h.waitFor(`document.querySelector('[data-mapping="note-value"]').dataset.status==='stale'`);
	await status('unsupported-input', 'to-result');
	h.check(
		'stale note preview explains staleness instead of claiming deletion',
		await h.evaluate(`document.querySelector('[data-mapping="to-result-source"]').textContent===
			document.querySelector('[data-mapping="note-value"]').textContent`),
	);
	for (const theme of ['light', 'dark']) {
		for (const width of [1440, 390]) {
			await h.client.send('Emulation.setDeviceMetricsOverride', {
				width,
				height: 900,
				deviceScaleFactor: 1,
				mobile: false,
			});
			await h.evaluate(`(()=>{
				document.body.classList.toggle('theme-dark',${theme === 'dark'});
				document.body.classList.toggle('theme-light',${theme === 'light'});
				const button=document.querySelector('[data-mapping="reload-note"]');
				button.closest('details').open=true;button.scrollIntoView({block:'center'});return null})()`);
			await shot(`note-reload-${reviewLocale}-${theme}-${width}`);
		}
	}
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1440,
		height: 900,
		deviceScaleFactor: 1,
		mobile: false,
	});
	h.check(
		'an edited note invalidates the selected value instead of reusing it',
		await h.evaluate(
			`document.querySelector('[data-mapping="note-value"]').dataset.status==='stale' &&
			document.querySelector('[data-mapping="to-result"]')?.textContent===''`,
		),
	);
	await h.evaluate(`(async()=>{
		await app.vault.modify(app.vault.getAbstractFileByPath(${JSON.stringify(notePath)}),${JSON.stringify(noteText)});
		return null
	})()`);
	// Explicit reload retains the selected path and reads the new snapshot.
	h.check(
		'Reload selected note is keyboard-focusable',
		await h.evaluate(`(()=>{
			const button=document.querySelector('[data-mapping="reload-note"]');
			button.focus();return document.activeElement===button && button.tabIndex>=0;
		})()`),
	);
	await key('Enter', 'Enter', 13);
	await h.waitFor(`document.querySelector('[data-mapping="note-value"]').textContent.includes('Note value')`);
	await status('success', 'to-result');
	h.check(
		'Reload selected note recovers the preview without reselecting its path',
		await h.evaluate(`document.querySelector('[data-mapping="note-path"]').value===${JSON.stringify(notePath)}`),
	);
	// Sync sends only frontmatter, so a body-only section must not be substituted.
	await change('[data-mapping="field-name"]', 'summary');
	await status('unsupported-input', 'to-result');
	h.check(
		'a body-only field name is reported missing instead of falling back to a section',
		await h.evaluate(`document.querySelector('[data-mapping="to-result"]').textContent==='' &&
			document.querySelector('[data-mapping="note-value"]').textContent.includes('frontmatter.summary')`),
	);
	await change('[data-mapping="field-name"]', 'label');
	await status('success', 'to-result');
	await change('[data-mapping="value-mode"]', 'json', 'change');
	await source('value.label', 'to-expression');
	await status('success', 'to-result');
	await h.check(
		'manual JSON value becomes editable again in JSON mode',
		await h.evaluate(
			`!document.querySelector('[data-mapping="value"]').closest('.setting-item').hidden && document.querySelector('[data-mapping="to-result"]').textContent==='\"Local\"'`,
		),
	);
	await change('[data-mapping="field-name"]', 'review_summary');
	await h.check(
		'api version stays visible beside the explicit inputs',
		await h.evaluate(`/API [23]/.test(document.querySelector('[data-mapping="api-version"]').textContent)`),
	);
	await change('[data-mapping="data-source"]', '{"version":"1.2.3"}');
	await source('data_source.version', 'to-expression');
	await status('success', 'to-result');
	h.check(
		'extra values are readable by To Jira as data_source',
		await h.evaluate(
			`document.querySelector('[data-mapping="to-result"]').textContent==='"1.2.3"' &&
			document.querySelector('[data-mapping="to-result-source"]').textContent.includes('data_source: {1}')`,
		),
	);
	await change('[data-mapping="data-source"]', '{"version":"2.0.0"}');
	await h.waitFor(`document.querySelector('[data-mapping="to-result"]').textContent==='"2.0.0"'`);
	h.check('changing only data_source reruns the main To Jira preview', true);
	await change('[data-mapping="data-source"]', '{"version":');
	await status('unsupported-input', 'to-result');
	h.check(
		'invalid shared data_source clears both main direction results without editing expressions',
		await h.evaluate(`['result','to-result'].every(name=>{
			const el=document.querySelector('[data-mapping="'+name+'"]');
			return el.dataset.status==='unsupported-input' && el.textContent==='';
		})`),
	);
	await change('[data-mapping="data-source"]', '{}');
	await source('value.label', 'to-expression');
	await status('success', 'to-result');
	await change('[data-mapping="data-source"]', '{"extra":{"deep":"Source value"}}');
	await source('data_source.e');
	await completionReady('data_source.extra');
	await key('Tab', 'Tab', 9);
	await chooseCompletion('data_source.extra.deep');
	await key('Tab', 'Tab', 9);
	await status('success');
	h.check(
		'authored data_source is both a visible input and a completion root for From Jira',
		await h.evaluate(
			`document.querySelector('[data-mapping="expression"] .cm-content').textContent==='data_source.extra.deep' &&
			document.querySelector('[data-mapping="result"]').textContent==='"Source value"' &&
			document.querySelector('[data-mapping="result-source"]').textContent.includes('data_source: {1}')`,
		),
	);
	await h.evaluate(
		`(()=>{document.querySelector('.mapping-authoring-inputs').scrollIntoView({block:'center'});return null})()`,
	);
	await shot('mapping-review-inputs');
	await change('[data-mapping="data-source"]', '{"extra":');
	await h.waitFor(`document.querySelector('[data-mapping="result"]').dataset.status==='unsupported-input'`);
	h.check(
		'invalid data_source is reported and executes nothing',
		await h.evaluate(`document.querySelector('[data-mapping="result"]').textContent===''`),
	);
	await change('[data-mapping="data-source"]', '');
	await source('issue.fields.customfield_demo.value');
	await status('success');

	// Manual issue JSON replaces the fetched sample without any Jira request.
	await change('[data-mapping="issue-mode"]', 'json', 'change');
	await change(
		'[data-mapping="issue-json"]',
		'{"key":"JSON-1","fields":{"summary":"Manual summary","customfield_demo":{"value":"Local issue"}}}',
	);
	await source('issue.fields.summary');
	await status('success');
	const manualIssueState = await h.evaluate(
		`JSON.stringify({result:document.querySelector('[data-mapping="result"]').textContent,label:document.querySelector('[data-mapping="result-source"]').textContent,view:document.querySelector('.jira-mapping-authoring .jira-json-document .cm-content').textContent.slice(0,60)})`,
	);
	const manualIssue = JSON.parse(manualIssueState);
	assert.equal(manualIssue.result, '"Manual summary"');
	assert.ok(manualIssue.label.startsWith(reviewLocale === 'ru' ? 'JSON-задача' : 'JSON issue'));
	assert.ok(manualIssue.view.includes('"JSON-1"'));
	h.check('manual issue JSON feeds From Jira and the issue view without Jira', true);
	await change('[data-mapping="issue-json"]', '{"key":');
	await h.waitFor(`document.querySelector('[data-mapping="result"]').dataset.status==='invalid-input'`);
	h.check(
		'invalid issue JSON is reported and executes nothing',
		await h.evaluate(`document.querySelector('[data-mapping="result"]').textContent===''`),
	);
	await change('[data-mapping="issue-mode"]', 'jira', 'change');
	await source('issue.fields.customfield_demo.value');
	await status('success');

	// Temporary tests (T056): independent expressions per direction, never saved.
	const savedMappings = await h.evaluate(
		`JSON.stringify(app.plugins.plugins['jira-sync'].settings.fieldMapping.fieldMappings)`,
	);
	await h.evaluate(`(()=>{
		for (const direction of ['fromJira','toJira']) document.querySelector('.mapping-authoring-tests[data-direction="'+direction+'"]').open=true;
		return null
	})()`);
	for (const direction of ['fromJira', 'toJira']) {
		await h.click(`.mapping-authoring-tests[data-direction="${direction}"] [data-mapping="test-add"]`);
		await h.waitFor(
			`document.querySelectorAll('.mapping-authoring-tests[data-direction="${direction}"] .mapping-authoring-test').length===1`,
		);
	}
	await change('[data-mapping="data-source"]', '{"extra":{"deep":"Source value"}}');
	const fromFirst = await testRow('fromJira', 1, 'issue.fields.customfield_demo.value');
	await h.waitFor(
		`document.querySelector('${fromFirst} pre').dataset.status==='success' && document.querySelector('${fromFirst} pre').textContent==='"Nested example"'`,
	);
	await h.click('.mapping-authoring-tests[data-direction="fromJira"] [data-mapping="test-add"]');
	await h.waitFor(
		`document.querySelectorAll('.mapping-authoring-tests[data-direction="fromJira"] .mapping-authoring-test').length===2`,
	);
	const fromSecond = await testRow('fromJira', 2, 'data_source.extra.deep');
	await h.waitFor(
		`document.querySelector('${fromSecond} pre').textContent==='"Source value"' && document.querySelector('${fromFirst} pre').textContent==='"Nested example"'`,
	);
	const toFirst = await testRow('toJira', 1, 'value.label');
	await h.waitFor(`document.querySelector('${toFirst} pre').textContent==='"Local"'`);
	h.check(
		'temporary tests evaluate independently in both directions with shared inputs',
		await h.evaluate(`document.querySelector('${fromSecond} pre').dataset.status==='success' &&
			document.querySelector('${toFirst} pre').dataset.status==='success'`),
	);
	await shot('mapping-review-temporary-tests');
	await testRow(
		'fromJira',
		2,
		'(issue) => { const until = Date.now() + 650; while (Date.now() < until) {} return "obsolete"; }',
	);
	await h.waitFor(`document.querySelector('${fromSecond} pre').dataset.status==='running'`);
	await change('[data-mapping="data-source"]', '{"invalid":');
	await h.waitFor(`document.querySelector('${fromSecond} pre').dataset.status==='unsupported-input'`);
	await h.evaluate('new Promise(resolve=>setTimeout(()=>resolve(null),1100))');
	h.check(
		'late temporary run cannot overwrite invalid shared inputs with obsolete success',
		await h.evaluate(`document.querySelector('${fromSecond} pre').dataset.status==='unsupported-input' &&
			document.querySelector('${fromSecond} pre').textContent===''`),
	);
	await shot('mapping-review-temporary-invalid');
	await change('[data-mapping="data-source"]', '{"extra":{"deep":"Source value"}}');
	await testRow('fromJira', 2, 'data_source.extra.deep');
	await h.waitFor(`document.querySelector('${fromSecond} pre').textContent==='"Source value"'`);
	await status('success');
	await h.click(
		`.mapping-authoring-tests[data-direction="fromJira"] .mapping-authoring-test:nth-of-type(1) [data-mapping="test-remove"]`,
	);
	await h.waitFor(
		`document.querySelectorAll('.mapping-authoring-tests[data-direction="fromJira"] .mapping-authoring-test').length===1`,
	);
	h.check(
		'removing one test keeps the remaining result and the record preview untouched',
		await h.evaluate(
			`document.querySelector('.mapping-authoring-tests[data-direction="fromJira"] .mapping-authoring-test:nth-of-type(1) pre').textContent==='"Source value"' &&
			document.querySelector('[data-mapping="result"]').dataset.status==='success'`,
		),
	);
	await h.click('.mapping-authoring-tests[data-direction="fromJira"] [data-mapping="test-reset"]');
	await h.waitFor(
		`document.querySelectorAll('.mapping-authoring-tests[data-direction="fromJira"] .mapping-authoring-test').length===0`,
	);
	h.check(
		'reset clears only that direction and temporary tests never persist settings',
		(await h.evaluate(`JSON.stringify(app.plugins.plugins['jira-sync'].settings.fieldMapping.fieldMappings)`)) ===
			savedMappings &&
			(await h.evaluate(
				`document.querySelectorAll('.mapping-authoring-tests[data-direction="toJira"] .mapping-authoring-test').length===1`,
			)),
	);
	await h.click('.mapping-authoring-tests[data-direction="toJira"] [data-mapping="test-reset"]');
	await h.waitFor(
		`document.querySelectorAll('.mapping-authoring-tests[data-direction="toJira"] .mapping-authoring-test').length===0`,
	);
	await change('[data-mapping="data-source"]', '');

	const timings = [];
	for (let i = 0; i < 30; i++) {
		if (await h.evaluate(`!!document.querySelector('.cm-tooltip-autocomplete')`)) await key('Escape', 'Escape', 27);
		const suffix = i % 2 ? 'value' : 'count',
			prefix = `issue.fields.customfield_demo.${suffix[0]}`;
		await h.evaluate(`(()=>{
			window.__mappingCompletionFrame=new Promise((resolve,reject)=>{
				document.querySelector('[data-mapping="expression"] .cm-content').addEventListener('input',()=>{
					const start=performance.now(),check=()=>{
						if([...document.querySelectorAll('.cm-completionLabel')].some(el=>el.textContent.startsWith(${JSON.stringify(`issue.fields.customfield_demo.${suffix}`)})))resolve(performance.now()-start);
						else if(performance.now()-start>2000)reject(new Error('Current completion frame missing'));
						else requestAnimationFrame(check);
					};requestAnimationFrame(check);
				},{once:true,capture:true});
			});return null;
		})()`);
		await source(prefix);
		timings.push(await h.evaluate('window.__mappingCompletionFrame'));
	}
	const sorted = [...timings].sort((a, b) => a - b);
	h.check(
		'30 current-prefix input-to-frame samples meet 200 ms',
		timings.length === 30 && Math.max(...timings) <= 200,
	);
	await writeFile(
		join(root, 'mapping-timing-report.json'),
		JSON.stringify(
			{
				completion: {
					inputToFrameMs: timings,
					maxMs: Math.max(...timings),
					p95Ms: sorted[Math.ceil(0.95 * sorted.length) - 1],
				},
				indexBuildMs,
				deviceApproval: 'pending maintainer confirmation',
				humanSC001: { status: 'unverified' },
			},
			null,
			2,
		),
	);
	await source('issue.fields.customfield_demo.value');
	await status('success');
	await h.click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	let settings = await h.readSettings();
	h.check(
		'explicit Save persists the selected name, Jira tag and both authored directions',
		settings.fieldMapping.fieldMappingsStrings.review_summary?.fromJira === 'issue.fields.customfield_demo.value' &&
			settings.fieldMapping.fieldMappingsStrings.review_summary?.toJira === 'value.label' &&
			settings.fieldMapping.fieldMappingsStrings.review_summary?.jiraFieldName === 'summary',
	);
	await h.evaluate(
		`(()=>{document.querySelector('.jira-field-mappings').scrollIntoView({block:'center'});return null})()`,
	);
	await shot('mapping-review-inventory');
	await open('review_summary');
	await status('success');
	h.check(
		'reopened selected mapping retains the session key, connection and issue data',
		await h.evaluate(`document.querySelector('[data-mapping="issue-key"]').value==='MAP-1' &&
			document.querySelector('[data-mapping="result"]').textContent==='"Nested example"' &&
			document.querySelector('[data-mapping="to-expression"] .cm-content').textContent==='value.label'`),
	);
	await change('[data-mapping="field-name"]', 'not_saved');
	await h.click('[data-mapping="close"]');
	await h.waitFor(`document.querySelectorAll('.modal').length>=3`);
	h.check(
		'Discard confirmation uses the same native title and regular body as removal',
		await h.evaluate(`(()=>{
		const modal=[...document.querySelectorAll('.modal')].at(-1),message=modal.querySelector('.modal-content p');
		return !!modal.querySelector('.modal-title') && !!message && !modal.querySelector('h2') &&
		parseFloat(getComputedStyle(message).fontSize)<=parseFloat(getComputedStyle(document.body).fontSize)*1.25;
	})()`),
	);
	await shot('mapping-review-discard');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 390,
		height: 844,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await shot('mapping-review-discard-narrow');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1440,
		height: 900,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await confirm(false);
	h.check(
		'Continue retains unsaved edits',
		await h.evaluate(`document.querySelector('[data-mapping="field-name"]').value==='not_saved'`),
	);
	await close(true);
	h.check(
		'Discard does not change the saved mapping',
		!(await h.readSettings()).fieldMapping.fieldMappingsStrings.not_saved,
	);
	await open();
	await change('[data-mapping="field-name"]', 'review_second');
	await source(multilineSource);
	await status('success');
	h.check(
		'production-like multiline arrow source produces the expected bounded preview',
		await h.evaluate(
			`document.querySelector('[data-mapping="result"]').textContent==='"[Аналитика](https://docs.confluence.example/pages/123)"'`,
		),
	);
	await shot('mapping-review-multiline-editor');
	await h.click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	h.check(
		'multiline source is saved byte-for-byte, not flattened into its inventory excerpt',
		(await h.readSettings()).fieldMapping.fieldMappingsStrings.review_second.fromJira === multilineSource,
	);
	h.check(
		'inventory separates and bounds both direction excerpts',
		await h.evaluate(`(()=>{
		const row=document.querySelector('[data-mapping-record="review_second"]');
		const parts=[...row.querySelectorAll('.jira-mapping-record-direction')];
		return parts.length===2 && parts.every(p=>p.querySelector('.jira-mapping-record-label') && p.querySelector('code')) &&
			parts[0].getBoundingClientRect().bottom<=parts[1].getBoundingClientRect().top+1 &&
			parts.every(p=>p.querySelector('code').textContent.length<=161 && !p.querySelector('code').textContent.includes('\\n'));
	})()`),
	);
	await h.evaluate(
		`(()=>{document.querySelector('[data-mapping-record="review_second"]').scrollIntoView({block:'center'});return null})()`,
	);
	await shot('mapping-review-multiline-inventory');
	// Desktop settings keep a fixed native sidebar; 800 px leaves a narrow usable content pane.
	// The plugin-owned modal is still verified at 390 px below.
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 800,
		height: 844,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(
		`(()=>{document.querySelector('[data-mapping-record="review_second"]').scrollIntoView({block:'center'});return null})()`,
	);
	await shot('mapping-review-multiline-inventory-narrow');
	h.check(
		'multiline inventory excerpts stay bounded at narrow width',
		await h.evaluate(`(()=>{
		const row=document.querySelector('[data-mapping-record="review_second"]');
		return [...row.querySelectorAll('code')].every(el=>el.clientHeight<40 && el.clientWidth>0 &&
			getComputedStyle(el).overflow==='hidden' && getComputedStyle(el).textOverflow==='ellipsis');
	})()`),
	);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1440,
		height: 900,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await open('review_second');
	await status('success');
	h.check(
		'reopened multiline editor retains every authored line',
		await h.evaluate(
			`[...document.querySelectorAll('[data-mapping="expression"] .cm-line')].map(e=>e.textContent).join('\\n')===${JSON.stringify(multilineSource)}`,
		),
	);
	await close();
	await h.evaluate(
		`(()=>{document.querySelector('[data-mapping-record="review_second"] [data-mapping="remove"]').click();return null})()`,
	);
	h.check(
		'remove question uses a native title and normal body text, not a document heading',
		await h.evaluate(`(()=>{
		const modal=[...document.querySelectorAll('.modal')].at(-1);
		const message=modal.querySelector('.modal-content p'), title=modal.querySelector('.modal-title');
		return !!title && !!message && !modal.querySelector('h2') &&
			parseFloat(getComputedStyle(message).fontSize)<=parseFloat(getComputedStyle(document.body).fontSize)*1.25;
	})()`),
	);
	await shot('mapping-review-remove');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 390,
		height: 844,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await shot('mapping-review-remove-narrow');
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1440,
		height: 900,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await confirm(false);
	await h.evaluate(
		`(()=>{document.querySelector('[data-mapping-record="review_second"] [data-mapping="remove"]').click();return null})()`,
	);
	await confirm(true);
	await h.waitFor(`!document.querySelector('[data-mapping-record="review_second"]')`);
	h.check(
		'confirmed delete removes only the chosen record; cancellation can be retried',
		!!(await h.readSettings()).fieldMapping.fieldMappingsStrings.review_summary,
	);
	await open('review_summary');
	await change('[data-mapping="jira-field-tag"]', 'customfield_99');
	await h.evaluate(
		`(()=>{window.__reviewSaveData=${plugin}.saveData;${plugin}.saveData=async()=>{throw new Error('synthetic save failure')};return null})()`,
	);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`document.querySelector('.mapping-authoring-problem')?.textContent.length>0`);
	h.check(
		'failed save retains editable values and does not publish new settings',
		await h.evaluate(`document.querySelector('[data-mapping="jira-field-tag"]').value==='customfield_99' &&
			${plugin}.settings.fieldMapping.fieldMappingsStrings.review_summary.jiraFieldName==='summary'`),
	);
	await h.evaluate(`(()=>{${plugin}.saveData=window.__reviewSaveData;delete window.__reviewSaveData;return null})()`);
	await h.click('[data-mapping="save"]');
	await h.waitFor(`!document.querySelector('.jira-mapping-authoring')`);
	h.check(
		'failed Save can be retried with exact readback',
		(await h.readSettings()).fieldMapping.fieldMappingsStrings.review_summary.jiraFieldName === 'customfield_99',
	);
	await h.waitFor(`document.querySelectorAll('.notice').length===0`, 10000);

	for (const locale of [reviewLocale])
		for (const theme of ['light', 'dark']) {
			await h.evaluate(`(()=>{
			document.body.classList.toggle('theme-dark',${theme === 'dark'});document.body.classList.toggle('theme-light',${theme === 'light'});return null})()`);
			await open('review_summary');
			await source(multilineSource);
			await status('success');
			for (const [size, width, height] of [
				['normal', 1440, 900],
				['narrow', 390, 844],
			]) {
				await h.client.send('Emulation.setDeviceMetricsOverride', {
					width,
					height,
					deviceScaleFactor: 1,
					mobile: false,
				});
				if (size === 'normal') {
					h.check(
						`metadata inputs align without sibling borders ${locale}/${theme}`,
						await h.evaluate(`(()=>{
						const inputs=['field-name','jira-field-tag'].map(name=>document.querySelector('[data-mapping="'+name+'"]'));
						return Math.abs(inputs[0].getBoundingClientRect().top-inputs[1].getBoundingClientRect().top)<1 &&
							inputs.every(el=>parseFloat(getComputedStyle(el.closest('.setting-item')).borderTopWidth)===0);
					})()`),
					);
				}
				await shot(`mapping-review-${locale}-${theme}-${size}`);
				if (size === 'normal') {
					for (const direction of ['expression', 'to-expression']) {
						await h.click(`[data-mapping="${direction}"] .cm-content`);
						await key('a', 'KeyA', 65, 2);
						await h.waitFor(
							`document.querySelector('[data-mapping="${direction}"] .cm-selectionBackground')?.getBoundingClientRect().width>0`,
						);
						h.check(
							`native selection uses the host theme ${direction}/${locale}/${theme}`,
							await h.evaluate(`(()=>{
							const selection=document.querySelector('[data-mapping="${direction}"] .cm-selectionBackground');
							const probe=document.createElement('span');probe.style.backgroundColor='var(--text-selection)';
							selection.parentElement.append(probe);
							const expected=getComputedStyle(probe).backgroundColor,actual=getComputedStyle(selection).backgroundColor;
							probe.remove();return actual===expected && actual!=='rgba(0, 0, 0, 0)';
						})()`),
						);
						await shot(`mapping-review-selection-${direction}-${locale}-${theme}`);
						await key('ArrowRight', 'ArrowRight', 39);
					}
				}
				if (size === 'narrow') {
					await h.click('[data-mapping="to-expression"] .cm-content');
					await shot(`mapping-review-to-${locale}-${theme}-${size}`);
					h.check(
						`To Jira is reachable by real focus ${locale}/${theme}`,
						await h.evaluate(
							`document.querySelector('[data-mapping="to-expression"]').contains(document.activeElement)`,
						),
					);
				}
				await h.evaluate(
					`(()=>{const d=document.querySelector('.jira-mapping-authoring details');d.open=true;d.scrollIntoView({block:'center'});return null})()`,
				);
				await shot(`mapping-review-json-${locale}-${theme}-${size}`);
				h.check(
					`both directions and Save are accessible ${locale}/${theme}/${size}`,
					await h.evaluate(`(()=>{
				const modal=document.querySelector('.jira-mapping-authoring'),box=modal.getBoundingClientRect();
				return box.left>=0 && box.right<=innerWidth+1 && !!document.querySelector('[data-mapping="save"]') &&
					!!document.querySelector('[data-mapping="to-expression"]') && !!document.querySelector('.jira-mapping-authoring .jira-json-key');
			})()`),
				);
				await h.evaluate(
					`(()=>{document.querySelector('.jira-mapping-authoring details').open=false;document.querySelector('.jira-kanban-inspector-list').scrollTop=0;return null})()`,
				);
			}
			await close(true, `mapping-review-discard-${locale}-${theme}`);
			await h.client.send('Emulation.setDeviceMetricsOverride', {
				width: 1440,
				height: 900,
				deviceScaleFactor: 1,
				mobile: false,
			});
		}
	settings = await h.readSettings();
	h.check(
		'only explicit chosen-row operations changed field mappings',
		Object.keys(settings.fieldMapping.fieldMappingsStrings).length === 1 &&
			!!settings.fieldMapping.fieldMappingsStrings.review_summary,
	);
	h.check(
		'redundant standalone mapping tests are removed',
		await h.evaluate(`!document.querySelector('.jira-test-mappings-container')`),
	);
	h.check('no note was changed', JSON.stringify(await hashNotes()) === JSON.stringify(notesBefore));
	h.check(
		'only scoped reads reached the fake Jira',
		(await h.ledger()).slice(offset).every((row) => ['GET', 'HEAD'].includes(row.method)),
	);
	const audit = await h.evaluate('window.__mappingPacketAudit');
	const leaks = Object.values(sentinels).filter((value) =>
		diagnostics.some((line) => [value, encodeURIComponent(value)].some((encoded) => line.includes(encoded))),
	);
	h.check('automatic runs do not transfer credentials or decoys', audit.count > 0 && audit.bad === 0);
	h.check('automatic source, issue and result do not leak to diagnostics', leaks.length === 0 && opaque.length === 0);
	await writeFile(
		join(root, 'mapping-privacy-report.json'),
		JSON.stringify(
			{
				status: leaks.length === 0 && opaque.length === 0 && !audit.bad ? 'passed' : 'failed',
				diagnosticEvents: diagnostics.length,
				opaqueObjectEvents: opaque.length,
				leakCount: leaks.length,
				packets: audit.count,
				forbiddenPackets: audit.bad,
			},
			null,
			2,
		),
	);
	await h.evaluate(
		'(()=>{window.__mappingRestorePackets();delete window.__mappingRestorePackets;delete window.__mappingPacketAudit;delete window.__mappingDecoy;delete window.__mappingCompletionFrame;return null})()',
	);
	h.client.ws.removeEventListener('message', capture);
	await h.reload(`typeof app!=='undefined' && app.workspace.layoutReady && Boolean(${plugin})`);
	h.check(
		'saved custom nested-field mapping is compiled and usable after actual host reload',
		await h.evaluate(`(()=>{
			const fn=${plugin}.settings.fieldMapping.fieldMappings.review_summary?.fromJira;
			return typeof fn==='function' && fn({fields:{customfield_demo:{value:'After reload'}}},'3',{})==='After reload';
		})()`),
	);
	h.check(
		'host reload preserves note bytes and the saved mapping sources',
		JSON.stringify(await hashNotes()) === JSON.stringify(notesBefore) &&
			JSON.stringify((await h.readSettings()).fieldMapping.fieldMappingsStrings) ===
				JSON.stringify(settings.fieldMapping.fieldMappingsStrings),
	);
}
