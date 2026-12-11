import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { servePrototype } from '../../../specs/001-kanban-board/prototype/serve.mjs';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';

export const fixtures = ['v2-mixed'];

export async function run(h, { vaultPath }) {
	const noteHashes = async () => {
		const walk = async (folder) => {
			const result = {};
			for (const entry of await readdir(folder, { withFileTypes: true })) {
				if (entry.name === '.obsidian') continue;
				const path = join(folder, entry.name);
				if (entry.isDirectory()) Object.assign(result, await walk(path));
				else if (entry.name.endsWith('.md'))
					result[path] = createHash('sha256')
						.update(await readFile(path))
						.digest('hex');
			}
			return result;
		};
		return JSON.stringify(await walk(vaultPath));
	};
	const notesBefore = await noteHashes();
	const server = await servePrototype();
	const client = h.client;
	const evaluate = (expression) => client.evaluate(expression);
	const beforeSettings = await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8');
	const beforeNote = await readFile(join(vaultPath, 'v2-mixed-cards/card-001.md'), 'utf8');
	const ledger = await h.ledger();
	const artifactRoot = dirname(process.env.REPORT_PATH);
	await mkdir(artifactRoot, { recursive: true });
	const click = async (selector) => {
		await client.waitFor(`document.querySelector(${JSON.stringify(selector)})`);
		const box = await evaluate(
			`(async () => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({block:'center',inline:'center'}); await new Promise(requestAnimationFrame); const r = e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`,
		);
		await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...box, button: 'left', clickCount: 1 });
		await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...box, button: 'left', clickCount: 1 });
	};
	const key = async (key, code = key) => {
		const windowsVirtualKeyCode = { Escape: 27, Enter: 13, Tab: 9, ArrowDown: 40, ArrowUp: 38, Home: 36, End: 35 }[
			key
		];
		await client.send('Input.dispatchKeyEvent', {
			type: 'keyDown',
			key,
			code,
			windowsVirtualKeyCode,
			...(key === 'Enter' ? { text: '\r' } : {}),
		});
		await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode });
		if (key === 'Escape') await client.waitFor(`!document.querySelector('dialog[open]')`);
		await evaluate('new Promise(requestAnimationFrame)');
	};
	const shot = async (name) => {
		const result = await client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(artifactRoot, `${name}.png`), Buffer.from(result.data, 'base64'));
	};
	const openMove = async (id, target) => {
		await click(`[data-move="${id}"]`);
		await click('[data-action="move"]');
		await click(`[data-target="${target}"]`);
		await click('#confirm-position');
	};
	const dragBefore = async (sourceId, targetId) => {
		await evaluate(`document.querySelector('[data-column="inbox"] .cards').scrollTop=0`);
		const points = await evaluate(
			`(() => { const a=document.querySelector('[data-card="${sourceId}"] h3').getBoundingClientRect(), b=document.querySelector('[data-card="${targetId}"]').getBoundingClientRect(); return { from:{x:a.x+a.width/2,y:a.y+a.height/2},to:{x:b.x+b.width/2,y:b.y+5} }; })()`,
		);
		let timer;
		let receive;
		const intercepted = new Promise((resolve, reject) => {
			receive = (event) => {
				const message = JSON.parse(event.data);
				if (message.method === 'Input.dragIntercepted') resolve(message.params.data);
			};
			client.ws.addEventListener('message', receive);
			timer = setTimeout(() => reject(new Error('Physical HTML drag was not intercepted')), 5000);
		});
		await client.send('Input.setInterceptDrags', { enabled: true });
		try {
			await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...points.from });
			await client.send('Input.dispatchMouseEvent', {
				type: 'mousePressed',
				...points.from,
				button: 'left',
				buttons: 1,
				clickCount: 1,
			});
			await client.send('Input.dispatchMouseEvent', {
				type: 'mouseMoved',
				x: points.from.x + 15,
				y: points.from.y + 15,
				button: 'left',
				buttons: 1,
			});
			const data = await intercepted;
			for (const type of ['dragEnter', 'dragOver'])
				await client.send('Input.dispatchDragEvent', { type, ...points.to, data });
			h.check(
				'physical drag shows an exact insertion marker',
				await evaluate(`document.querySelector('[data-card="${targetId}"]').classList.contains('drop-before')`),
			);
			await client.send('Input.dispatchDragEvent', { type: 'drop', ...points.to, data });
		} finally {
			clearTimeout(timer);
			client.ws.removeEventListener('message', receive);
			await client.send('Input.setInterceptDrags', { enabled: false });
			await client.send('Input.dispatchMouseEvent', {
				type: 'mouseReleased',
				...points.to,
				button: 'left',
				buttons: 0,
				clickCount: 1,
			});
		}
	};
	const dragLayoutField = async (field, before) => {
		await evaluate(`document.querySelector('[data-layout-field="${field}"]').scrollIntoView({block:'center'})`);
		const points = await evaluate(
			`(() => { const a=document.querySelector('[data-layout-field="${field}"]').getBoundingClientRect(),b=document.querySelector('[data-layout-chip="${before}"]').getBoundingClientRect();return {from:{x:a.x+a.width/2,y:a.y+a.height/2},to:{x:b.x+b.width/2,y:b.y+5}};})()`,
		);
		let timer, receive;
		const intercepted = new Promise((resolve, reject) => {
			receive = (event) => {
				const m = JSON.parse(event.data);
				if (m.method === 'Input.dragIntercepted') resolve(m.params.data);
			};
			client.ws.addEventListener('message', receive);
			timer = setTimeout(() => reject(new Error('Layout field drag was not intercepted')), 5000);
		});
		await client.send('Input.setInterceptDrags', { enabled: true });
		try {
			await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...points.from });
			await client.send('Input.dispatchMouseEvent', {
				type: 'mousePressed',
				...points.from,
				button: 'left',
				buttons: 1,
				clickCount: 1,
			});
			await client.send('Input.dispatchMouseEvent', {
				type: 'mouseMoved',
				x: points.from.x + 15,
				y: points.from.y + 10,
				button: 'left',
				buttons: 1,
			});
			const data = await intercepted;
			for (const type of ['dragEnter', 'dragOver'])
				await client.send('Input.dispatchDragEvent', { type, ...points.to, data });
			h.check(
				'layout drag shows an inline insertion marker',
				await evaluate(
					`document.querySelector('[data-layout-chip="${before}"]').classList.contains('layout-drop-before')`,
				),
			);
			await client.send('Input.dispatchDragEvent', { type: 'drop', ...points.to, data });
		} finally {
			clearTimeout(timer);
			client.ws.removeEventListener('message', receive);
			await client.send('Input.setInterceptDrags', { enabled: false });
			await client.send('Input.dispatchMouseEvent', {
				type: 'mouseReleased',
				...points.to,
				button: 'left',
				buttons: 0,
				clickCount: 1,
			});
		}
	};
	try {
		await client.send('Page.navigate', { url: server.url });
		await client.waitFor(`document.documentElement.dataset.ready === 'true'`);
		h.check(
			'prototype explicitly labels in-memory-only operations',
			await evaluate(`document.body.textContent.includes('Нет записей в Obsidian или Jira')`),
		);
		await client.send('Emulation.setDeviceMetricsOverride', {
			width: 1920,
			height: 1080,
			deviceScaleFactor: 1,
			mobile: false,
		});
		h.check(
			'five working columns and two collapsed strips fit at 1920',
			await evaluate(
				`(() => { const b = document.querySelector('#board'); return document.querySelectorAll('.column:not(.collapsed)').length === 5 && document.querySelectorAll('.column.collapsed').length === 2 && b.scrollWidth <= b.clientWidth && [...document.querySelectorAll('.column:not(.collapsed)')].every(c => c.clientWidth >= 240); })()`,
			),
		);
		await shot('prototype-dark-1920');
		h.check(
			'timers are compact icon-only controls with transparent 44px hit extensions',
			await evaluate(
				`(() => {const a=document.querySelector('[data-card="n4"] .timer'),b=document.querySelector('[data-card="n5"] .timer');return a.classList.contains('is-running') && !!a.querySelector('button svg rect') && !!b.querySelector('button svg path') && [...document.querySelectorAll('[data-timer]')].every(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e),p=getComputedStyle(e,'::before'),icon=e.querySelector('svg').getBoundingClientRect();return r.width===30&&r.height===30&&r.width-parseFloat(p.left)-parseFloat(p.right)>=44&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&parseFloat(s.borderTopWidth)===0&&icon.width===18;}) && parseFloat(getComputedStyle(a.querySelector('.time-duration')).fontSize)===12;})()`,
			),
		);
		const startClock = await evaluate(
			`window.__timerCard=document.querySelector('[data-card="n4"]'); window.__timerCard.querySelector('[data-timer-total]').textContent`,
		);
		await client.waitFor(
			`document.querySelector('[data-card="n4"] [data-timer-total]').textContent!==${JSON.stringify(startClock)}`,
			5000,
		);
		h.check(
			'simulated running time advances without rerendering the board',
			await evaluate(`window.__timerCard===document.querySelector('[data-card="n4"]')`),
		);
		const timerEdge = await evaluate(
			`(() => {const e=document.querySelector('[data-timer="n4"]');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x-4,y:r.y+r.height/2};})()`,
		);
		await client.send('Input.dispatchMouseEvent', {
			type: 'mousePressed',
			...timerEdge,
			button: 'left',
			clickCount: 1,
		});
		await client.send('Input.dispatchMouseEvent', {
			type: 'mouseReleased',
			...timerEdge,
			button: 'left',
			clickCount: 1,
		});
		const stoppedClock = await evaluate(
			`document.querySelector('[data-card="n4"] [data-timer-total]').textContent`,
		);
		await evaluate('new Promise(resolve=>setTimeout(resolve,1200))');
		h.check(
			'stop freezes elapsed time and does not open the note',
			await evaluate(
				`document.querySelector('[data-card="n4"] [data-timer-total]').textContent===${JSON.stringify(stoppedClock)} && !document.querySelector('[data-card="n4"] .timer').classList.contains('is-running') && !document.querySelector('dialog[open]')`,
			),
		);
		await click('[data-timer="n5"]');
		h.check(
			'play switches only the selected simulated tracker to its running state',
			await evaluate(
				`document.querySelector('[data-card="n5"] .timer').classList.contains('is-running') && !document.querySelector('[data-card="n4"] .timer').classList.contains('is-running')`,
			),
		);
		await click('[data-timer="n5"]');
		await click('[data-timer="n4"]');
		await click('[data-move="n1"]');
		h.check(
			'three dots open a compact anchored context menu, not a dialog or backdrop',
			await evaluate(
				`(() => {const e=document.querySelector('#card-context-menu'),r=e.getBoundingClientRect();return e.getAttribute('role')==='menu' && !document.querySelector('dialog[open]') && r.width<=280 && r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight;})()`,
			),
		);
		await shot('prototype-context-menu-dark');
		await key('End');
		h.check(
			'context menu supports keyboard navigation',
			await evaluate(`document.activeElement.dataset.action==='move'`),
		);
		await key('Escape');
		h.check(
			'Escape dismisses the context menu and restores its trigger focus',
			await evaluate(
				`!document.querySelector('#card-context-menu') && document.activeElement.dataset.move==='n1'`,
			),
		);
		await click('[data-move="n1"]');
		await click('#mode-label');
		h.check(
			'outside click dismisses the menu without opening a modal',
			await evaluate(`!document.querySelector('#card-context-menu') && !document.querySelector('dialog[open]')`),
		);
		await click('#theme');
		await shot('prototype-light-1920');
		await click('#settings');
		await click('[data-tab="cards"]');
		await click('[data-layout-toggle="person"]');
		h.check(
			'assignee can be hidden while status remains visible in the live draft preview',
			await evaluate(
				`!document.querySelector('#layout-card-preview [data-card-field="person"]') && !!document.querySelector('#layout-card-preview [data-card-field="status"]') && !!document.querySelector('[data-card="n4"] [data-card-field="person"]')`,
			),
		);
		await click('[data-layout-toggle="person"]');
		await dragLayoutField('priority', 'status');
		h.check(
			'physical field drop combines three independent fields in one preview row',
			await evaluate(
				`[...document.querySelectorAll('#layout-card-preview .card-field-row')].some(row=>row.querySelector('[data-card-field="person"]') && row.querySelector('[data-card-field="priority"]') && row.querySelector('[data-card-field="status"]'))`,
			),
		);
		await click('.layout-keyboard summary');
		await evaluate(
			`document.querySelector('#layout-field').value='status';document.querySelector('#layout-field').dispatchEvent(new Event('change'));document.querySelector('#layout-row').value=String(document.querySelectorAll('[data-layout-row]').length-1);document.querySelector('#layout-row').dispatchEvent(new Event('change'))`,
		);
		await click('#place-layout-field');
		h.check(
			'keyboard placement can split status onto its own new row',
			await evaluate(
				`(() => {const p=document.querySelector('#layout-card-preview [data-card-field="person"]').parentElement,s=document.querySelector('#layout-card-preview [data-card-field="status"]').parentElement;return p!==s && !!p.querySelector('[data-card-field="priority"]');})()`,
			),
		);
		await shot('prototype-layout-editor');
		await click('#description');
		await click('#apply');
		h.check(
			'view override changes cards',
			await evaluate(`document.querySelectorAll('.column .description').length > 0`),
		);
		h.check(
			'Apply transfers the row layout to cards without retaining draft-only state',
			await evaluate(
				`document.querySelector('[data-card="n4"] [data-card-field="person"]').parentElement!==document.querySelector('[data-card="n4"] [data-card-field="status"]').parentElement`,
			),
		);
		await click('#jira-view');
		h.check(
			'second view independently inherits defaults',
			await evaluate(`document.querySelectorAll('.column .description').length === 0`),
		);
		await openMove('n6', 'doing');
		await openMove('n6', 'review');
		h.check(
			'aggregated Jira column asks for an explicit route',
			await evaluate(`document.querySelectorAll('[data-route]').length === 2`),
		);
		await key('Escape');
		await openMove('n11', 'done');
		h.check(
			'ordinary note with incidental key moves locally in Jira mode without a Jira route dialog',
			await evaluate(
				`document.querySelector('[data-card="n11"]').closest('[data-column]').dataset.column === 'done' && !document.querySelector('#detail-dialog').open && document.querySelector('#notice').textContent.includes('Ноль обращений')`,
			),
		);
		await click('#local-view');
		h.check(
			'local-note placement is independent between views',
			await evaluate(
				`document.querySelector('[data-card="n11"]').closest('[data-column]').dataset.column === 'inbox'`,
			),
		);
		await click('.lab summary');
		await click('[data-fault="ownership"]');
		await openMove('n2', 'done');
		h.check(
			'unavailable registry blocks a local move',
			await evaluate(
				`document.querySelector('[data-card="n2"]').closest('[data-column]').dataset.column === 'inbox'`,
			),
		);
		await key('Escape');
		await click('#reread');
		await click('[data-fault="local"]');
		await openMove('n4', 'done');
		h.check(
			'local uncertainty blocks repeat write and explains no replay',
			await evaluate(
				`document.querySelector('[data-card="n4"]').closest('[data-column]').dataset.column === 'doing' && document.querySelector('#notice').textContent.includes('не подтверждена')`,
			),
		);
		await key('Escape');
		await click('#reread');
		h.check(
			'expanded and collapsed chevrons have at least 44px square hitboxes',
			await evaluate(
				`Array.from(document.querySelectorAll('[data-collapse]')).every(e => { const r=e.getBoundingClientRect(); return r.width >= 44 && r.height >=44; })`,
			),
		);
		await click('[data-collapse="later"]');
		h.check(
			'collapsed strip chevron actually expands its column',
			await evaluate(`!document.querySelector('[data-column="later"]').classList.contains('collapsed')`),
		);
		await click('[data-collapse="later"]');
		const edge = await evaluate(
			`(() => {const r=document.querySelector('[data-collapse="later"]').getBoundingClientRect();return {x:r.x+3,y:r.y+3};})()`,
		);
		await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...edge, button: 'left', clickCount: 1 });
		await client.send('Input.dispatchMouseEvent', {
			type: 'mouseReleased',
			...edge,
			button: 'left',
			clickCount: 1,
		});
		h.check(
			'collapsed chevron responds to an edge click, not only the glyph',
			await evaluate(`!document.querySelector('[data-column="later"]').classList.contains('collapsed')`),
		);
		await click('[data-collapse="later"]');
		await evaluate(
			`document.querySelector('#search').value='Упростить'; document.querySelector('#search').dispatchEvent(new Event('input'))`,
		);
		h.check(
			'search temporarily collapses empty columns but preserves matching column',
			await evaluate(
				`!document.querySelector('[data-column="inbox"]').classList.contains('collapsed') && document.querySelector('[data-column="doing"]').dataset.autoCollapsed === 'true' && document.querySelector('[data-column="later"]').classList.contains('collapsed')`,
			),
		);
		await evaluate(
			`document.querySelector('#search').value=''; document.querySelector('#search').dispatchEvent(new Event('input'))`,
		);
		h.check(
			'clearing search restores manual collapse state',
			await evaluate(
				`document.querySelectorAll('.column.collapsed').length === 2 && !document.querySelector('[data-column="doing"]').classList.contains('collapsed')`,
			),
		);
		await evaluate(
			`document.querySelector('#search').value='Старый план'; document.querySelector('#search').dispatchEvent(new Event('input'))`,
		);
		h.check(
			'a matching search never opens an already manually collapsed column',
			await evaluate(
				`document.querySelector('[data-column="archive"]').classList.contains('collapsed') && document.querySelector('[data-column="archive"] small').textContent==='1'`,
			),
		);
		await evaluate(
			`document.querySelector('#search').value=''; document.querySelector('#search').dispatchEvent(new Event('input'))`,
		);
		await evaluate(`document.querySelectorAll('.cards').forEach(e => e.scrollTop=0)`);
		const scrollBox = await evaluate(
			`(() => { const e=document.querySelector('[data-column="doing"] .cards'); const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`,
		);
		await client.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...scrollBox, deltaX: 0, deltaY: 370 });
		await client.waitFor(`document.querySelector('[data-column="doing"] .cards').scrollTop > 0`);
		h.check(
			'wheel scrolls only one column, not the page or its neighbour',
			await evaluate(
				`document.querySelector('[data-column="inbox"] .cards').scrollTop === 0 && scrollY === 0 && document.documentElement.scrollHeight <= innerHeight`,
			),
		);
		await evaluate(
			`const body=document.querySelector('[data-column="doing"] .cards'); body.scrollTop=body.scrollHeight`,
		);
		await client.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...scrollBox, deltaX: 0, deltaY: 700 });
		await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
		h.check(
			'overscroll at the column bottom does not propagate to page or neighbour',
			await evaluate(
				`document.querySelector('[data-column="inbox"] .cards').scrollTop===0 && scrollY===0 && document.documentElement.scrollHeight<=innerHeight`,
			),
		);
		await click('#settings');
		await click('[data-tab="columns"]');
		h.check(
			'settings exposes three colors per column and no collapse controls',
			await evaluate(
				`document.querySelectorAll('#settings-body input[type="color"]').length === 21 && !document.querySelector('#settings-body input[type="checkbox"]')`,
			),
		);
		await evaluate(
			`for (const [selector,value] of [['[data-color="0"]','#aa88cc'],['[data-background="0"]','#273746'],['[data-title-color="0"]','#f7e8a4']]) { const e=document.querySelector(selector); e.value=value; e.dispatchEvent(new Event('input')); }`,
		);
		await click('#apply');
		h.check(
			'column background, title and accent colors apply independently',
			await evaluate(
				`(() => {const e=document.querySelector('[data-column="inbox"]'); return getComputedStyle(e).backgroundColor==='rgb(39, 55, 70)' && getComputedStyle(e.querySelector('h3')).color==='rgb(247, 232, 164)' && getComputedStyle(e.querySelector('.column-head')).borderTopColor==='rgb(170, 136, 204)';})()`,
			),
		);
		const headerColorsMatch = `(() => { const e=document.querySelector('[data-column="inbox"]'); return ['h3','small','button'].map(s=>getComputedStyle(e.querySelector('.column-head '+s)).color).every((v,i,a)=>v===a[0]); })()`;
		h.check(
			'expanded header count, title and chevron have identical text colors',
			await evaluate(headerColorsMatch),
		);
		await click('[data-collapse="inbox"]');
		h.check(
			'collapsed header count, title and chevron retain the same custom color',
			await evaluate(headerColorsMatch),
		);
		await click('[data-collapse="inbox"]');
		await click('#settings');
		await click('[data-tab="columns"]');
		await evaluate(
			`for(const [selector,value] of [['[data-label="4"]','Closed'],['[data-values="4"]','Closed, Resolved, Завершено']]) { const e=document.querySelector(selector);e.value=value;e.dispatchEvent(new Event('input')); }`,
		);
		await click('#apply');
		h.check(
			'English and Russian completion synonyms automatically resolve to green',
			await evaluate(
				`getComputedStyle(document.querySelector('[data-column="done"] .column-head')).borderTopColor==='rgb(122, 188, 160)'`,
			),
		);
		await click('#settings');
		await evaluate(
			`const color=document.querySelector('[data-color="4"]');color.value='#113355';color.dispatchEvent(new Event('input'));const label=document.querySelector('[data-label="4"]');label.value='Закрыто';label.dispatchEvent(new Event('input'))`,
		);
		await click('#apply');
		h.check(
			'manual accent takes precedence over automatic naming defaults',
			await evaluate(
				`getComputedStyle(document.querySelector('[data-column="done"] .column-head')).borderTopColor==='rgb(17, 51, 85)'`,
			),
		);
		await click('#settings');
		await click('[data-reset-colors="4"]');
		await click('#apply');
		h.check(
			'reset removes the manual accent and restores synonym-driven defaults',
			await evaluate(
				`getComputedStyle(document.querySelector('[data-column="done"] .column-head')).borderTopColor==='rgb(122, 188, 160)'`,
			),
		);
		await click('[data-move="n2"]');
		await click('[data-action="move"]');
		await click('[data-target="inbox"]');
		await evaluate(`document.querySelector('#insert-before').value='n1'`);
		await click('#confirm-position');
		h.check(
			'precise same-column position insertion is available without dragging',
			await evaluate(`document.querySelector('[data-column="inbox"] .card').dataset.card === 'n2'`),
		);
		await click('[data-move="n2"]');
		await click('[data-action="bottom"]');
		h.check(
			'card menu can reorder to the bottom without a Jira action',
			await evaluate(
				`Array.from(document.querySelectorAll('[data-column="inbox"] .card')).at(-1).dataset.card === 'n2'`,
			),
		);
		await dragBefore('n11', 'n1');
		h.check(
			'physical drop inserts before the chosen card rather than appending',
			await evaluate(`document.querySelector('[data-column="inbox"] .card').dataset.card==='n11'`),
		);
		await click('[data-move="n1"]');
		await click('[data-action="duplicate"]');
		h.check(
			'Jira duplicate is an ordinary note without a Jira identity or timer',
			await evaluate(
				`(() => {const e=document.querySelector('[data-card="copy-1"]'); return e && e.querySelector('.kind').textContent.includes('Заметка') && !e.querySelector('[data-link],.timer');})()`,
			),
		);
		await click('[data-move="copy-1"]');
		await click('[data-action="copy"]');
		h.check(
			'copy link points to its own note, not the source Jira issue',
			await evaluate(`document.querySelector('#card-link').value.startsWith('[[Prototype/copy-1|')`),
		);
		await key('Escape');
		await click('[data-move="copy-1"]');
		await click('[data-action="delete"]');
		await key('Escape');
		h.check(
			'deletion requires explicit confirmation and cancel preserves the note',
			await evaluate(`!!document.querySelector('[data-card="copy-1"]')`),
		);
		await click('[data-move="copy-1"]');
		await click('[data-action="delete"]');
		await click('#confirm-delete');
		h.check(
			'confirmed deletion removes only the duplicated note',
			await evaluate(
				`!document.querySelector('[data-card="copy-1"]') && !!document.querySelector('[data-card="n1"]')`,
			),
		);
		await click('[data-move="n1"]');
		await click('[data-action="before"]');
		await click('#create-note');
		h.check(
			'insert before creates a local note at the exact position',
			await evaluate(
				`(() => {const cards=[...document.querySelectorAll('[data-column="inbox"] .card')];return cards.findIndex(e=>e.dataset.card==='new-2')+1===cards.findIndex(e=>e.dataset.card==='n1');})()`,
			),
		);
		await shot('prototype-reviewed-1920');
		await click('#hidden');
		h.check(
			'hidden statuses remain inspectable',
			await evaluate(`document.querySelector('#detail-body').textContent.includes('Waiting for vendor')`),
		);
		await key('Escape');
		await client.send('Emulation.setDeviceMetricsOverride', {
			width: 640,
			height: 900,
			deviceScaleFactor: 1,
			mobile: false,
		});
		await evaluate(`document.querySelector('#settings').focus()`);
		await key('Enter');
		h.check(
			'keyboard opens settings at narrow width',
			await evaluate(`document.querySelector('#settings-dialog').open`),
		);
		await key('Tab');
		h.check(
			'native dialog traps keyboard focus',
			await evaluate(`document.querySelector('#settings-dialog').contains(document.activeElement)`),
		);
		await shot('prototype-settings-narrow');
		await key('Escape');
		await evaluate(
			`document.querySelector('[data-card="n2"]').scrollIntoView(); document.querySelector('[data-card="n2"]').focus()`,
		);
		await key('Enter');
		h.check(
			'keyboard opens ordinary note card',
			await evaluate(
				`document.querySelector('#detail-dialog').open && document.querySelector('#detail-title').textContent === 'Идеи для следующей встречи'`,
			),
		);
		await key('Escape');
		await shot('prototype-light-narrow');
		await click('#theme');
		await shot('prototype-dark-narrow');
		h.check(
			'prototype did not change notes/settings or send Jira requests',
			beforeSettings === (await readFile(join(vaultPath, '.obsidian/plugins/jira-sync/data.json'), 'utf8')) &&
				beforeNote === (await readFile(join(vaultPath, 'v2-mixed-cards/card-001.md'), 'utf8')) &&
				JSON.stringify(ledger) === JSON.stringify(await h.ledger()) &&
				notesBefore === (await noteHashes()),
		);
	} finally {
		await server.close();
	}
}
