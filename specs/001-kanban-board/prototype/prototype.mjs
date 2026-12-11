import { createPlacement, orderedCards, placeCard, isCollapsed, duplicateNote } from './board-state.mjs';
import { resolveColumnColor } from './status-colors.mjs';
import { DEFAULT_LAYOUT, compactLayout } from './card-layout.mjs';
import { mountLayoutEditor } from './layout-editor.mjs';
const response = await fetch('./scenarios.json');
if (!response.ok) throw new Error('Не удалось загрузить сценарии');
const seed = await response.json();
const $ = (selector) => document.querySelector(selector);
const clone = (value) => structuredClone(value);
const escape = (value) =>
	String(value ?? '').replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
	);
let cards = clone(seed.cards);
const denseCards = seed.columns
	.filter((c) => !c.collapsed)
	.flatMap((column, index) =>
		Array.from({ length: 9 }, (_, i) => ({
			id: `dense-${index}-${i}`,
			title: `План ${index + 1}.${i + 1} · Дополнительная локальная заметка`,
			column: column.id,
			kind: 'note',
			tags: ['план'],
			person: 'Я',
		})),
	);
cards.push(...denseCards);
let nextId = 1;
let draggedId = null;
let searchExpanded = new Set();
let scrollPositions = new Map();
let mode = 'local';
let renderedMode = mode;
let fault = null;
let running = 'n4';
let timerStartedAt = performance.now();
const timerTotals = { n4: 8, n5: 116436 };
const timerSessions = { n4: 5, n5: 0 };
let tab = 'columns';
let draft;
let scope = 'view';
let contextMenu = null;
let contextAnchor = null;
function makeColumns() {
	return clone(seed.columns).map((column) => {
		delete column.color;
		return column;
	});
}
let global = {
	width: 270,
	titleSource: 'summary',
	layout: clone(DEFAULT_LAYOUT),
};
let views = {
	local: { columns: makeColumns(), override: null, unlisted: 'hide', placement: createPlacement(cards) },
	jira: { columns: makeColumns(), override: null, unlisted: 'hide', placement: createPlacement(cards) },
};
const config = () => views[mode];
const display = () => config().override ?? global;

function notice(text = '') {
	$('#notice').textContent = text;
}
function showDetail(title, html) {
	closeCardMenu(false);
	$('#detail-title').textContent = title;
	$('#detail-body').innerHTML = html;
	$('#detail-dialog').showModal();
}
function duration(seconds) {
	const h = Math.floor(seconds / 3600),
		m = Math.floor((seconds % 3600) / 60),
		s = seconds % 60;
	return `${h ? h + 'h ' : ''}${m ? m + 'm ' : ''}${s}s`;
}
function timerSeconds(id, session = false) {
	return (
		(session ? (timerSessions[id] ?? 0) : (timerTotals[id] ?? 0)) +
		(running === id ? Math.floor((performance.now() - timerStartedAt) / 1000) : 0)
	);
}
function toggleSimTimer(id) {
	const previous = running;
	if (previous) {
		timerTotals[previous] = timerSeconds(previous);
		timerSessions[previous] = 0;
	}
	running = previous === id ? null : id;
	timerStartedAt = performance.now();
}
function renderField(card, field, preview = false) {
	if (field === 'tags')
		return `<div class="tags">${card.tags.map((tag) => (preview ? `<span class="tag">#${escape(tag)}</span>` : `<a href="#" class="tag" data-tag="${escape(tag)}">#${escape(tag)}</a>`)).join('')}</div>`;
	if (field === 'person')
		return `<div class="card-meta"><span class="avatar">${escape(card.person?.[0] ?? '—')}</span><span>${escape(card.person ?? 'Нет исполнителя')}</span></div>`;
	if (field === 'status') return `<span class="card-status">${escape(card.status ?? 'Локальная заметка')}</span>`;
	if (field === 'priority') return card.priority ? `<small>${escape(card.priority)} приоритет</small>` : '';
	if (field === 'description')
		return card.description ? `<p class="description">${escape(card.description)}</p>` : '';
	if (field === 'timer' && card.timer)
		return `<div class="timer ${running === card.id ? 'is-running' : ''}"><div class="timer-clock"><span class="time-duration" data-timer-total="${card.id}">${duration(timerSeconds(card.id))}</span><span class="time-session" data-timer-session="${card.id}">${running === card.id ? '(' + duration(timerSeconds(card.id, true)) + ')' : ''}</span></div><button class="timer-action" ${preview ? 'disabled' : `data-timer="${card.id}"`} aria-label="${running === card.id ? 'Остановить' : 'Запустить'} таймер" title="${running === card.id ? 'Остановить' : 'Запустить'} · имитация"><svg viewBox="0 0 24 24" aria-hidden="true">${running === card.id ? '<rect x="4" y="4" width="16" height="16" rx="1"/>' : '<path d="m6 3 15 9-15 9Z"/>'}</svg></button><small class="timer-caption">Timekeep · имитация</small></div>`;
	return '';
}
function cardRows(card, layout, preview = false) {
	return layout.rows
		.map((row) => {
			const fields = row
				.filter((field) => layout.enabled.includes(field))
				.map((field) => ({ field, html: renderField(card, field, preview) }))
				.filter((value) => value.html);
			return fields.length
				? `<div class="card-field-row ${fields.some((value) => value.field === 'timer') ? 'has-timer' : ''}" style="--field-count:${fields.length}">${fields.map(({ field, html }) => `<div class="card-field field-${field}" data-card-field="${field}">${html}</div>`).join('')}</div>`
				: '';
		})
		.join('');
}
function cardMarkup(card) {
	const d = display();
	return `<article class="card" tabindex="0" role="button" aria-label="${escape(card.title)}" draggable="true" data-card="${card.id}">
	<div class="identity"><span class="kind">${card.kind === 'jira' ? '↗ Jira' : '◇ Заметка'}</span>${card.kind === 'jira' ? `<a href="#" data-link="${card.id}">${escape(card.key)}</a>` : ''}<button data-move="${card.id}" aria-label="Действия: ${escape(card.title)}" aria-haspopup="menu" aria-expanded="false" aria-controls="card-context-menu">⋯</button></div>
	<h3>${escape(d.titleSource === 'note' ? (card.noteName ?? (card.kind === 'jira' ? card.key : card.title)) : card.title)}</h3>
	${cardRows(card, d.layout)}</article>`;
}
function render() {
	closeCardMenu(false);
	for (const card of cards)
		for (const view of Object.values(views))
			if (!view.placement.order.includes(card.id)) {
				view.placement.order.push(card.id);
				view.placement.columns[card.id] = card.column;
			}
	for (const list of document.querySelectorAll('.cards'))
		scrollPositions.set(`${renderedMode}:${list.closest('[data-column]').dataset.column}`, list.scrollTop);
	const query = $('#search').value.toLowerCase();
	const matches = cards.filter((card) =>
		`${card.title} ${card.key ?? ''} ${card.tags.join(' ')}`.toLowerCase().includes(query),
	);
	const columns = [...config().columns];
	if (config().unlisted === 'fallback')
		columns.push({
			id: 'unlisted',
			label: 'Другие статусы',
			collapsed: config().fallbackCollapsed ?? false,
			color: '#8b95a5',
		});
	$('#board').innerHTML = columns
		.map((column) => {
			const items = orderedCards(matches, config().placement, column.id);
			const collapsed =
				column.collapsed || (isCollapsed(column, items.length, query) && !searchExpanded.has(column.id));
			return `<section class="column ${collapsed ? 'collapsed' : ''}" data-column="${column.id}" data-auto-collapsed="${collapsed && !column.collapsed}" style="--column-color:${resolveColumnColor(column)};--column-background:${column.background ?? 'var(--panel)'};--column-title:${column.titleColor ?? 'var(--text)'};${collapsed ? '' : `flex-basis:${display().width}px`}"><div class="column-head"><h3>${escape(column.label)}</h3><small>${items.length}</small><button data-collapse="${column.id}" aria-expanded="${!collapsed}" aria-label="${collapsed ? 'Развернуть' : 'Свернуть'} ${escape(column.label)}">${collapsed ? '›' : '‹'}</button></div>${collapsed ? '' : `<div class="cards" tabindex="0" aria-label="Карточки: ${escape(column.label)}">${items.map(cardMarkup).join('') || '<p class="empty">Нет совпадений</p>'}</div>`}</section>`;
		})
		.join('');
	renderedMode = mode;
	for (const list of document.querySelectorAll('.cards'))
		list.scrollTop = scrollPositions.get(`${mode}:${list.closest('[data-column]').dataset.column}`) ?? 0;
	$('#hidden').textContent =
		`Не показаны (${cards.filter((card) => config().placement.columns[card.id] === 'unlisted').length})`;
	$('#hidden').hidden = config().unlisted !== 'hide';
	$('#count').textContent =
		`${matches.length} заметок · 7 колонок · ${config().override ? 'Настройки этого вида' : 'Общие настройки карточек'}`;
	$('#mode-label').textContent = mode === 'local' ? 'Локальные этапы' : 'Процесс Jira';
	$('#mode-help').textContent =
		mode === 'local'
			? 'Свойство stage · Jira-статусы не изменяются'
			: 'Jira-задачи → допустимые переходы · Локальные заметки → раскладка этого вида, без Jira';
	$('#local-view').classList.toggle('active', mode === 'local');
	$('#jira-view').classList.toggle('active', mode === 'jira');
}
function move(id, target, beforeId = null, reorder = false) {
	const card = cards.find((item) => item.id === id);
	if (!card || !config().columns.some((column) => column.id === target)) return;
	const source = config().placement.columns[id];
	if (source === target) {
		if (reorder) {
			placeCard(config().placement, cards, id, target, beforeId);
			render();
		}
		$('#detail-dialog').close();
		notice('Порядок изменён только в этом виде. Jira Rank и свойства заметок не меняются.');
		return;
	}
	if (
		(fault === 'ownership' && (mode === 'local' || card.kind === 'jira')) ||
		(fault === 'local' && id === 'n4') ||
		(fault === 'pending' && id === 'n6')
	) {
		notice('Перемещение заблокировано. ' + seed.errors[fault]);
		return;
	}
	const commit = () => {
		if (!placeCard(config().placement, cards, id, target, beforeId)) {
			notice('Позиция устарела. Выбери её ещё раз.');
			return;
		}
		$('#detail-dialog').close();
		notice(
			card.kind === 'note'
				? 'Локальная заметка перемещена в раскладке вида. Ноль обращений к Jira. Прототип: только память.'
				: 'Перемещено только в памяти прототипа. Заметка и Jira не менялись.',
		);
		render();
	};
	if (mode === 'jira' && card.kind === 'jira' && target === 'review') {
		showDetail(
			'Как перевести задачу?',
			'<p class="hint">В этой колонке несколько статусов. Показаны имитированные допустимые переходы, а не все статусы проекта.</p><div class="move-list"><button data-route="review">На ревью → Review</button><button data-route="qa">На тестирование → QA</button></div>',
		);
		$('#detail-body')
			.querySelectorAll('[data-route]')
			.forEach((button) => (button.onclick = commit));
	} else commit();
}
function moveMenu(id) {
	const card = cards.find((c) => c.id === id);
	showDetail(
		'Переместить карточку',
		`<p class="hint">${mode === 'local' || card.kind === 'note' ? 'Локальное действие, без Jira. Для обычной заметки в Jira-режиме меняется только раскладка вида.' : 'Переход Jira требует подтверждённой привязки.'}</p><div class="move-list">${config()
			.columns.map((column) => `<button data-target="${column.id}">${escape(column.label)}</button>`)
			.join('')}</div>`,
	);
	$('#detail-body')
		.querySelectorAll('[data-target]')
		.forEach(
			(button) =>
				(button.onclick = () => {
					const target = button.dataset.target;
					showDetail(
						'Позиция в колонке',
						`<label class="field"><span>Вставить</span><select id="insert-before"><option value="">В конец</option>${orderedCards(
							cards,
							config().placement,
							target,
						)
							.filter((c) => c.id !== id)
							.map((c) => `<option value="${c.id}">Перед: ${escape(c.title)}</option>`)
							.join(
								'',
							)}</select></label><button id="confirm-position" class="primary">Переместить</button>`,
					);
					$('#confirm-position').onclick = () => move(id, target, $('#insert-before').value || null, true);
				}),
		);
}

function insertNote(reference, before) {
	showDetail(
		'Новая локальная заметка',
		'<label class="field"><span>Название</span><input id="new-note-title" value="Новая заметка"></label><button id="create-note" class="primary">Создать (в памяти)</button>',
	);
	$('#create-note').onclick = () => {
		const title = $('#new-note-title').value.trim();
		if (!title) return;
		const id = `new-${nextId++}`;
		const column = config().placement.columns[reference.id];
		const peers = orderedCards(cards, config().placement, column);
		const anchor = before ? reference.id : (peers[peers.findIndex((c) => c.id === reference.id) + 1]?.id ?? null);
		cards.push({ id, kind: 'note', title, column, tags: [], person: 'Я' });
		placeCard(config().placement, cards, id, column, anchor);
		$('#detail-dialog').close();
		render();
		notice('Новая локальная заметка вставлена в выбранную позицию. Прототип: только память.');
	};
}

function closeCardMenu(restoreFocus = true) {
	if (!contextMenu) return;
	contextMenu.remove();
	contextMenu = null;
	contextAnchor?.setAttribute('aria-expanded', 'false');
	if (restoreFocus && contextAnchor?.isConnected) contextAnchor.focus({ preventScroll: true });
	contextAnchor = null;
}

const menuIcons = {
	open: 'M14 3h7v7 M21 3l-9 9 M10 3H3v18h18v-7',
	rename: 'm16 3 5 5-12 12-6 1 1-6Z M13 6l5 5',
	copy: 'm10 13 4-4 M8 16l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0 M16 8l1-1a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0',
	duplicate: 'M8 8h13v13H8Z M16 8V3H3v13h5',
	before: 'M4 4h16 M4 10h16 M4 16h10 M18 14v8 M15 17l3-3 3 3',
	after: 'M4 4h16 M4 10h16 M4 16h10 M18 14v8 M15 19l3 3 3-3',
	up: 'm5 14 7-7 7 7 M12 7v14',
	down: 'm5 10 7 7 7-7 M12 3v14',
	top: 'M4 3h16 M12 21V7 M6 13l6-6 6 6',
	bottom: 'M4 21h16 M12 3v14 M6 11l6 6 6-6',
	delete: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
	move: 'M3 5h12 M3 12h12 M3 19h12 M18 8l4 4-4 4',
};

function cardMenu(id) {
	closeCardMenu(false);
	const card = cards.find((c) => c.id === id);
	const noteWriteBlocked =
		fault === 'ownership' || (fault === 'pending' && id === 'n6') || (fault === 'local' && id === 'n4');
	const actions = [
		['open', 'Открыть заметку'],
		['rename', 'Переименовать заметку'],
		['copy', 'Скопировать ссылку'],
		['duplicate', 'Дублировать'],
		['before', 'Вставить перед'],
		['after', 'Вставить после'],
		['up', 'Выше'],
		['down', 'Ниже'],
		['top', 'В начало колонки'],
		['bottom', 'В конец колонки'],
		['delete', 'Удалить заметку…'],
		['move', 'Переместить…'],
	];
	contextAnchor = $(`[data-move="${id}"]`);
	contextAnchor.setAttribute('aria-expanded', 'true');
	contextMenu = document.createElement('div');
	contextMenu.id = 'card-context-menu';
	contextMenu.className = 'card-context-menu';
	contextMenu.setAttribute('role', 'menu');
	contextMenu.setAttribute('aria-label', `Действия: ${card.title}`);
	contextMenu.innerHTML = `${noteWriteBlocked ? '<small class="menu-note">Записи заметки заблокированы</small>' : ''}${actions.map(([action, label]) => `${['duplicate', 'up', 'delete', 'move'].includes(action) ? '<div role="separator" class="menu-separator"></div>' : ''}<button role="menuitem" tabindex="-1" data-action="${action}" ${action === 'delete' ? 'class="danger"' : ''} ${noteWriteBlocked && ['rename', 'duplicate', 'before', 'after', 'delete'].includes(action) ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${menuIcons[action]}"/></svg><span>${label}</span>${action === 'move' ? '<span class="menu-arrow">›</span>' : ''}</button>`).join('')}`;
	document.body.append(contextMenu);
	const anchorRect = contextAnchor.getBoundingClientRect(),
		menuRect = contextMenu.getBoundingClientRect();
	contextMenu.style.left = `${Math.max(8, Math.min(anchorRect.left, innerWidth - menuRect.width - 8))}px`;
	contextMenu.style.top = `${Math.max(8, Math.min(anchorRect.bottom + 4 + menuRect.height <= innerHeight ? anchorRect.bottom + 4 : anchorRect.top - menuRect.height - 4, innerHeight - menuRect.height - 8))}px`;
	contextMenu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
	contextMenu.querySelectorAll('[data-action]').forEach(
		(button) =>
			(button.onclick = async () => {
				const action = button.dataset.action;
				closeCardMenu(false);
				if (action === 'move') {
					moveMenu(id);
					return;
				}
				if (action === 'open') {
					$('#detail-dialog').close();
					$(`[data-card="${id}"]`).click();
					return;
				}
				if (action === 'before' || action === 'after') {
					insertNote(card, action === 'before');
					return;
				}
				if (action === 'rename') {
					showDetail(
						'Переименовать заметку',
						`<p class="hint">Не изменяет summary или ключ задачи в Jira. При заголовке из summary название карточки Jira не изменится.</p><input id="rename-title" aria-label="Название заметки" value="${escape(card.noteName ?? card.title)}"><button id="rename-note">Сохранить (в памяти)</button>`,
					);
					$('#rename-note').onclick = () => {
						if (!$('#rename-title').value.trim()) return;
						card.noteName = $('#rename-title').value.trim();
						if (card.kind === 'note') card.title = card.noteName;
						$('#detail-dialog').close();
						render();
					};
					return;
				}
				if (action === 'copy') {
					const link = `[[Prototype/${id}|${card.title.replace(/[\[\]|\n\r]/g, ' ')}]]`;
					showDetail(
						'Ссылка на заметку карточки',
						`<p class="hint">Демонстрационная ссылка, не ведущая к реальному vault.</p><input id="card-link" aria-label="Ссылка на карточку" readonly value="${escape(link)}"><button id="copy-link">Скопировать</button><small id="copy-result" role="status"></small>`,
					);
					$('#copy-link').onclick = async () => {
						try {
							await navigator.clipboard.writeText(link);
							$('#copy-result').textContent = 'Скопировано';
						} catch {
							$('#card-link').select();
							$('#copy-result').textContent = 'Автокопирование недоступно. Нажми Ctrl/Cmd+C.';
						}
					};
					return;
				}
				if (action === 'delete') {
					showDetail(
						'Удалить заметку?',
						`<p>${escape(card.title)}</p><p class="hint">В продукте заметка будет перемещена в корзину и исчезнет из всех видов. Jira-задача останется без изменений. Здесь удаляется только объект в памяти.</p><button id="confirm-delete" class="danger">Удалить заметку (имитация)</button>`,
					);
					$('#confirm-delete').onclick = () => {
						cards = cards.filter((c) => c.id !== id);
						for (const view of Object.values(views)) {
							delete view.placement.columns[id];
							view.placement.order = view.placement.order.filter((v) => v !== id);
						}
						if (running === id) running = null;
						$('#detail-dialog').close();
						render();
						notice('Заметка удалена из памяти прототипа. Jira не изменялась.');
					};
					return;
				}
				const column = config().placement.columns[id];
				const peers = orderedCards(cards, config().placement, column);
				const index = peers.findIndex((c) => c.id === id);
				if (action === 'duplicate') {
					const copy = duplicateNote(card, `copy-${nextId++}`);
					cards.push(copy);
					placeCard(config().placement, cards, copy.id, column, peers[index + 1]?.id ?? null);
					notice(
						'Дубликат — локальная заметка без Jira-ключа, привязки и запущенного таймера. Только память.',
					);
				} else {
					const anchor =
						action === 'top'
							? peers[0]?.id
							: action === 'up'
								? peers[index - 1]?.id
								: action === 'down'
									? (peers[index + 2]?.id ?? null)
									: null;
					if (action !== 'up' || index > 0) placeCard(config().placement, cards, id, column, anchor);
					notice('Ручной порядок сохранён в памяти этого вида. Jira Rank не меняется.');
				}
				$('#detail-dialog').close();
				render();
			}),
	);
}

function renderSettings() {
	$('#inheritance').textContent =
		scope === 'global'
			? 'Только внешний вид · Не даёт прав на Jira'
			: draft.override
				? 'Переопределено для этого вида'
				: 'Наследуются общие настройки';
	document
		.querySelectorAll('[data-tab]')
		.forEach((button) => button.setAttribute('aria-selected', String(button.dataset.tab === tab)));
	const body = $('#settings-body');
	const d = scope === 'global' ? draft.global : (draft.override ?? draft.global);
	if (tab === 'columns') {
		body.innerHTML =
			scope === 'global'
				? '<p>Режим работы, привязки и колонки выбираются отдельно для каждого вида. Общие настройки не разрешают перемещения.</p>'
				: `<p class="hint">Режим: ${mode === 'local' ? 'локальные этапы, свойство stage' : 'Jira + локальная раскладка обычных заметок'}. Сворачивание — только chevron на доске. Поиск временно сворачивает пустые колонки.</p>${draft.columns.map((column, i) => `<div class="column-row"><input aria-label="Название колонки ${i + 1}" data-label="${i}" value="${escape(column.label)}"><input aria-label="Значения колонки ${i + 1}" data-values="${i}" value="${escape(column.values.join(', '))}"><div class="column-colors"><label>Обводка <input type="color" aria-label="Обводка колонки ${i + 1}" data-color="${i}" value="${column.color}"></label><label>Фон <input type="color" aria-label="Фон колонки ${i + 1}" data-background="${i}" value="${column.background ?? (document.documentElement.dataset.theme === 'dark' ? '#24262d' : '#eeeff4')}"></label><label>Заголовок <input type="color" aria-label="Цвет названия колонки ${i + 1}" data-title-color="${i}" value="${column.titleColor ?? (document.documentElement.dataset.theme === 'dark' ? '#e4e6ed' : '#282c3b')}"></label><button data-reset-colors="${i}" aria-label="Сбросить цвета колонки ${i + 1}">↺</button></div></div>`).join('')}<label class="field"><span>Неописанные статусы</span><select id="unlisted"><option value="hide" ${draft.unlisted === 'hide' ? 'selected' : ''}>Скрыть с количеством</option><option value="fallback" ${draft.unlisted === 'fallback' ? 'selected' : ''}>Одна общая колонка</option></select></label>`;
		body.querySelectorAll('[data-label],[data-values],[data-color],[data-background],[data-title-color]').forEach(
			(input) =>
				(input.oninput = () => {
					if (input.dataset.label !== undefined) {
						draft.columns[input.dataset.label].label = input.value;
						body.querySelector(`[data-color="${input.dataset.label}"]`).value = resolveColumnColor(
							draft.columns[input.dataset.label],
						);
					}
					if (input.dataset.values !== undefined)
						draft.columns[input.dataset.values].values = input.value
							.split(',')
							.map((v) => v.trim())
							.filter(Boolean);
					if (input.dataset.color !== undefined) draft.columns[input.dataset.color].color = input.value;
					if (input.dataset.background !== undefined)
						draft.columns[input.dataset.background].background = input.value;
					if (input.dataset.titleColor !== undefined)
						draft.columns[input.dataset.titleColor].titleColor = input.value;
				}),
		);
		body.querySelectorAll('[data-color]').forEach(
			(input) => (input.value = resolveColumnColor(draft.columns[input.dataset.color])),
		);
		body.insertAdjacentHTML(
			'afterbegin',
			'<p class="hint">Автообводка по названию/значениям RU/EN; ручной цвет приоритетнее. ↺ возвращает автоматические цвета.</p>',
		);
		body.querySelectorAll('[data-reset-colors]').forEach(
			(button) =>
				(button.onclick = () => {
					const i = Number(button.dataset.resetColors);
					delete draft.columns[i].color;
					delete draft.columns[i].background;
					delete draft.columns[i].titleColor;
					renderSettings();
				}),
		);
		if ($('#unlisted')) $('#unlisted').onchange = () => (draft.unlisted = $('#unlisted').value);
	} else if (tab === 'cards') {
		body.innerHTML = `<p class="hint">Поля независимы: строки задают раскладку, переключатели — видимость. Предпросмотр меняется сразу; доска — после Применить.</p><label class="field"><span>Ширина колонок, px</span><input id="width" type="number" min="240" max="420" value="${d.width}"></label><h3>Раскладка карточки</h3><div id="layout-editor" class="layout-editor"></div>`;
		body.insertAdjacentHTML(
			'afterbegin',
			`<label class="field"><span>Заголовок карточки</span><select id="title-source"><option value="summary" ${d.titleSource === 'summary' ? 'selected' : ''}>Сводка / имя заметки</option><option value="note" ${d.titleSource === 'note' ? 'selected' : ''}>Имя заметки (ключ Jira в примере)</option></select></label>`,
		);
		const edit = () => {
			if (scope === 'global') return draft.global;
			$('#inheritance').textContent = 'Переопределено для этого вида';
			return (draft.override ??= clone(draft.global));
		};
		$('#title-source').onchange = () => {
			const current = edit();
			current.titleSource = $('#title-source').value;
			$('#layout-card-preview').innerHTML = preview(current.layout);
		};
		$('#width').oninput = () => (edit().width = Math.max(240, Math.min(420, Number($('#width').value) || 270)));
		const preview = (layout) => {
			const sample = { ...seed.cards.find((card) => card.id === 'n4'), priority: 'Высокий' };
			const current = scope === 'global' ? draft.global : (draft.override ?? draft.global);
			return `<div class="card preview-card"><small>Образец · демонстрационные значения</small><h3>${escape(current.titleSource === 'note' ? sample.key : sample.title)}</h3>${cardRows(sample, layout, true)}</div>`;
		};
		mountLayoutEditor($('#layout-editor'), {
			value: d.layout,
			onChange: (layout) => (edit().layout = layout),
			preview,
		});
	} else {
		body.innerHTML =
			'<p class="hint">Черновик маппинга. Выражения здесь не исполняются: безопасность preview требует отдельного доказательства T009.</p><div class="tools-grid"><button id="raw">Посмотреть JSON и историю образца</button><label>Свойство заметки <input value="summary" aria-label="Свойство заметки"></label><label>Выражение <input value="(issue) => issue.fields.summary" aria-label="Выражение маппинга"></label><small>Подсказка из образца: fields.summary · string</small><button id="binding">Проверить явную привязку DEMO-21</button></div>';
		$('#raw').onclick = () =>
			showDetail(
				'Образец задачи · только чтение',
				`<p class="hint">Страница 1 из 24 · 10 событий. Реальный ленивый просмотр и поиск ещё не реализованы.</p><pre>${escape(JSON.stringify({ key: 'DEMO-21', fields: { summary: seed.cards[0].title, status: { id: 'open', name: 'Open' } } }, null, 2))}</pre><p>История: Open → In Progress · Анна · сегодня</p>`,
			);
		$('#binding').onclick = () => {
			showDetail(
				'Подтвердить привязку заметки?',
				'<p class="hint">Ключ и ссылка — только подсказки. В продукте подтвердится точная заметка, время создания, ключ и подключение.</p><div class="choice">Заметка: demo/Ссылка на DEMO-21.md<br>Ключ: DEMO-21<br>Подключение: Demo A<br>Идентичность файла: 1700000000011</div><button id="confirm-binding">Подтвердить только в прототипе</button>',
			);
			$('#confirm-binding').onclick = () => {
				$('#detail-dialog').close();
				notice('Привязка просмотрена; это UX-имитация, разрешение на реальные Jira-запросы не создано.');
			};
		};
	}
}

document.addEventListener(
	'pointerdown',
	(event) => {
		if (contextMenu && !contextMenu.contains(event.target) && !contextAnchor?.contains(event.target))
			closeCardMenu(false);
	},
	true,
);
document.addEventListener('keydown', (event) => {
	if (!contextMenu) return;
	if (event.key === 'Escape') {
		event.preventDefault();
		closeCardMenu();
		return;
	}
	if (event.key === 'Tab') {
		closeCardMenu();
		return;
	}
	if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
		event.preventDefault();
		const items = [...contextMenu.querySelectorAll('button:not(:disabled)')];
		const index = items.indexOf(document.activeElement);
		items[
			event.key === 'Home'
				? 0
				: event.key === 'End'
					? items.length - 1
					: (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
		]?.focus();
	}
});
document.addEventListener(
	'scroll',
	(event) => {
		if (contextMenu && !contextMenu.contains(event.target)) closeCardMenu(false);
	},
	true,
);
window.addEventListener('resize', () => closeCardMenu(false));

$('#board').onclick = (event) => {
	const element = event.target.closest('button,a,.card');
	if (!element) return;
	if (element.dataset.collapse) {
		const column =
			config().columns.find((c) => c.id === element.dataset.collapse) ??
			(element.dataset.collapse === 'unlisted'
				? { id: 'unlisted', collapsed: config().fallbackCollapsed ?? false }
				: null);
		if (!column) return;
		const effective = element.closest('[data-column]').classList.contains('collapsed');
		column.collapsed = !effective;
		if (column.id === 'unlisted') config().fallbackCollapsed = column.collapsed;
		if (effective && $('#search').value.trim()) searchExpanded.add(column.id);
		else searchExpanded.delete(column.id);
		render();
	} else if (element.dataset.move) cardMenu(element.dataset.move);
	else if (element.dataset.timer) {
		toggleSimTimer(element.dataset.timer);
		render();
		notice('Timekeep имитируется; соседний плагин и файл не изменялись.');
	} else if (element.dataset.link) {
		event.preventDefault();
		notice('DEMO-ссылка: в продукте откроется Jira, не сама заметка.');
	} else if (element.dataset.tag) {
		event.preventDefault();
		$('#search').value = element.dataset.tag;
		render();
	} else if (element.dataset.card) {
		const card = cards.find((c) => c.id === element.dataset.card);
		showDetail(
			card.title,
			`<p class="hint">Открытие заметки имитируется. В продукте откроется ${escape(card.id)}.md.</p><p>${escape(card.description ?? 'Каждая карточка — отдельная заметка.')}</p>`,
		);
	}
};
$('#board').onkeydown = (event) => {
	if (event.target.matches('.card') && ['Enter', ' '].includes(event.key)) {
		event.preventDefault();
		event.target.click();
	}
};
$('#board').ondragstart = (event) => {
	if (event.target.closest('button,a,input')) {
		event.preventDefault();
		return;
	}
	const card = event.target.closest('[data-card]');
	if (card) {
		draggedId = card.dataset.card;
		event.dataTransfer.setData('text/plain', draggedId);
		event.dataTransfer.effectAllowed = 'move';
	}
};
function dropPosition(event) {
	const column = event.target.closest('[data-column]');
	if (!column) return null;
	const card = event.target.closest('[data-card]');
	if (!card)
		return {
			target: column.dataset.column,
			before: null,
			element: column.querySelector('.cards') ?? column,
			marker: 'drop-end',
		};
	const before = event.clientY < card.getBoundingClientRect().top + card.getBoundingClientRect().height / 2;
	const peers = orderedCards(cards, config().placement, column.dataset.column).filter((c) => c.id !== draggedId);
	return {
		target: column.dataset.column,
		before: before
			? card.dataset.card
			: (peers[peers.findIndex((c) => c.id === card.dataset.card) + 1]?.id ?? null),
		element: card,
		marker: before ? 'drop-before' : 'drop-after',
	};
}
function clearDrop() {
	document
		.querySelectorAll('.drop-before,.drop-after,.drop-end')
		.forEach((e) => e.classList.remove('drop-before', 'drop-after', 'drop-end'));
}
$('#board').ondragover = (event) => {
	if (!draggedId) return;
	event.preventDefault();
	clearDrop();
	const position = dropPosition(event);
	position?.element.classList.add(position.marker);
};
$('#board').ondragend = () => {
	draggedId = null;
	clearDrop();
};
$('#board').ondrop = (event) => {
	event.preventDefault();
	const id = event.dataTransfer.getData('text/plain');
	const position = dropPosition(event);
	clearDrop();
	if (position && id === draggedId && cards.some((c) => c.id === id))
		move(id, position.target, position.before, true);
	draggedId = null;
};
for (const view of ['local', 'jira'])
	$(`#${view}-view`).onclick = () => {
		mode = view;
		searchExpanded.clear();
		render();
		notice();
	};
$('#search').oninput = () => {
	searchExpanded.clear();
	render();
};
$('#theme').onclick = () =>
	(document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
$('#hidden').onclick = () =>
	showDetail(
		'Не показаны в колонках',
		cards
			.filter((c) => config().placement.columns[c.id] === 'unlisted')
			.map((c) => `<div class="choice">${escape(c.title)}<small>${escape(c.status)}</small></div>`)
			.join(''),
	);
$('#settings').onclick = () => {
	draft = { ...clone(config()), global: clone(global) };
	scope = 'view';
	$('#scope').value = scope;
	renderSettings();
	$('#settings-dialog').showModal();
};
$('#scope').onchange = () => {
	scope = $('#scope').value;
	renderSettings();
};
document.querySelectorAll('[data-tab]').forEach(
	(button) =>
		(button.onclick = () => {
			tab = button.dataset.tab;
			renderSettings();
		}),
);
$('#inherit').onclick = () => {
	draft.override = null;
	renderSettings();
};
$('#apply').onclick = () => {
	if (draft.columns.some((c) => !c.label.trim() || !c.values.length)) {
		notice('У каждой колонки должны быть название и значения.');
		return;
	}
	draft.global.layout = compactLayout(draft.global.layout);
	if (draft.override) draft.override.layout = compactLayout(draft.override.layout);
	global = draft.global;
	views[mode] = {
		columns: draft.columns,
		override: draft.override,
		unlisted: draft.unlisted,
		placement: config().placement,
		fallbackCollapsed: config().fallbackCollapsed,
	};
	$('#settings-dialog').close();
	render();
	notice('Настройки применены только в памяти прототипа.');
};
document
	.querySelectorAll('[data-close]')
	.forEach((button) => (button.onclick = () => button.closest('dialog').close()));
document.querySelectorAll('[data-fault]').forEach(
	(button) =>
		(button.onclick = () => {
			fault = button.dataset.fault;
			notice(seed.errors[fault]);
		}),
);
$('#reread').onclick = () => {
	fault = null;
	notice('Имитация свежего чтения завершена. Повтор записи и откат не выполнялись.');
};
$('#reset').onclick = () => location.reload();
render();
const timerClock = setInterval(() => {
	for (const element of document.querySelectorAll('[data-timer-total]'))
		element.textContent = duration(timerSeconds(element.dataset.timerTotal));
	for (const element of document.querySelectorAll('[data-timer-session]'))
		element.textContent =
			running === element.dataset.timerSession ? '(' + duration(timerSeconds(running, true)) + ')' : '';
}, 1000);
window.addEventListener('pagehide', () => clearInterval(timerClock), { once: true });
document.documentElement.dataset.ready = 'true';
