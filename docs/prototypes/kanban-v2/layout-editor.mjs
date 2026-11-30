import { FIELD_LABELS, MAX_LAYOUT_ROWS, moveLayoutField, toggleLayoutField } from './card-layout.mjs';
const escape = (value) =>
	String(value).replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
	);

export function mountLayoutEditor(host, { value, onChange, preview }) {
	let layout = structuredClone(value);
	let dragged = null;
	let message = '';
	const commit = (next) => {
		if (!next) {
			message = 'В строке максимум три поля. Выбери другую строку или создай новую.';
			render();
			return;
		}
		layout = next;
		message = '';
		onChange(structuredClone(layout));
		render();
	};
	const chip = (field) =>
		`<div class="layout-chip ${layout.enabled.includes(field) ? '' : 'is-hidden'}" data-layout-chip="${field}"><span draggable="true" class="layout-grip" data-layout-field="${field}" aria-label="Перетащить: ${FIELD_LABELS[field]}" title="Перетащить поле">⠿</span><span>${FIELD_LABELS[field]}</span></div>`;
	function render() {
		host.innerHTML = `<div class="layout-builder"><div class="layout-palette">${Object.entries(FIELD_LABELS)
			.map(
				([field, label]) =>
					`<label><input type="checkbox" data-layout-toggle="${field}" ${field === 'description' ? 'id="description"' : ''} ${layout.enabled.includes(field) ? 'checked' : ''}>${label}</label>`,
			)
			.join(
				'',
			)}</div><p class="hint">Тяни ⠿: рядом с полем — в одну строку; в нижнюю область — в новую. До трёх полей в строке. Выключение не стирает позицию.</p><div class="layout-rows">${layout.rows.map((row, i) => `<section class="layout-editor-row" data-layout-row="${i}" aria-label="Строка ${i + 1}"><div class="layout-row-title"><small>Строка ${i + 1}</small><button data-row-up="${i}" aria-label="Строку ${i + 1} выше" ${i === 0 ? 'disabled' : ''}>↑</button><button data-row-down="${i}" aria-label="Строку ${i + 1} ниже" ${i === layout.rows.length - 1 ? 'disabled' : ''}>↓</button></div><div class="layout-row-fields">${row.map(chip).join('') || '<small>Перетащи поле сюда</small>'}</div></section>`).join('')}</div><div class="layout-new-row" data-layout-row="${layout.rows.length}">＋ Перетащи сюда для новой строки</div><details class="layout-keyboard"><summary>Разместить без перетаскивания</summary><label>Поле<select id="layout-field">${Object.entries(
			FIELD_LABELS,
		)
			.map(([field, label]) => `<option value="${field}">${label}</option>`)
			.join(
				'',
			)}</select></label><label>Строка<select id="layout-row">${layout.rows.map((_, i) => `<option value="${i}">Строка ${i + 1}</option>`).join('')}<option value="${layout.rows.length}">Новая строка</option></select></label><label>Позиция<select id="layout-before"><option value="">В конец строки</option></select></label><button id="place-layout-field">Разместить</button></details><small class="layout-message" role="status">${escape(message)}</small></div><aside class="layout-preview"><small>Предпросмотр · без записей</small><div id="layout-card-preview">${preview(layout)}</div></aside>`;
		host.querySelectorAll('[data-layout-toggle]').forEach(
			(input) =>
				(input.onchange = () => commit(toggleLayoutField(layout, input.dataset.layoutToggle, input.checked))),
		);
		for (const direction of ['up', 'down'])
			host.querySelectorAll(`[data-row-${direction}]`).forEach(
				(button) =>
					(button.onclick = () => {
						const i = Number(button.dataset[direction === 'up' ? 'rowUp' : 'rowDown']);
						const next = structuredClone(layout);
						const j = i + (direction === 'up' ? -1 : 1);
						[next.rows[i], next.rows[j]] = [next.rows[j], next.rows[i]];
						commit(next);
					}),
			);
		const updateAnchors = () => {
			const row = layout.rows[Number(host.querySelector('#layout-row').value)] ?? [];
			host.querySelector('#layout-before').innerHTML =
				'<option value="">В конец строки</option>' +
				row
					.filter((field) => field !== host.querySelector('#layout-field').value)
					.map((field) => `<option value="${field}">Перед: ${FIELD_LABELS[field]}</option>`)
					.join('');
		};
		host.querySelector('#layout-row').onchange = updateAnchors;
		host.querySelector('#layout-field').onchange = updateAnchors;
		updateAnchors();
		host.querySelector('#place-layout-field').onclick = () =>
			commit(
				moveLayoutField(
					layout,
					host.querySelector('#layout-field').value,
					Number(host.querySelector('#layout-row').value),
					host.querySelector('#layout-before').value || null,
				),
			);
	}
	const clear = () =>
		host
			.querySelectorAll('.layout-drop-target,.layout-drop-before')
			.forEach((e) => e.classList.remove('layout-drop-target', 'layout-drop-before'));
	host.ondragstart = (event) => {
		const grip = event.target.closest('[data-layout-field]');
		if (!grip) return;
		dragged = grip.dataset.layoutField;
		event.dataTransfer.setData('text/plain', `layout-field:${dragged}`);
		event.dataTransfer.effectAllowed = 'move';
	};
	host.ondragover = (event) => {
		if (!dragged) return;
		const row = event.target.closest('[data-layout-row]');
		if (!row) return;
		event.preventDefault();
		clear();
		const target = event.target.closest('[data-layout-chip]');
		(target ?? row).classList.add(target ? 'layout-drop-before' : 'layout-drop-target');
	};
	host.ondrop = (event) => {
		const row = event.target.closest('[data-layout-row]');
		if (!row || !dragged || event.dataTransfer.getData('text/plain') !== `layout-field:${dragged}`) return;
		event.preventDefault();
		const field = dragged;
		dragged = null;
		clear();
		const index = Number(row.dataset.layoutRow);
		if (index >= MAX_LAYOUT_ROWS) {
			message = 'Максимум восемь строк.';
			render();
			return;
		}
		commit(
			moveLayoutField(
				layout,
				field,
				index,
				event.target.closest('[data-layout-chip]')?.dataset.layoutChip ?? null,
			),
		);
	};
	host.ondragend = () => {
		dragged = null;
		clear();
	};
	render();
}
