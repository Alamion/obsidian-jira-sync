import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Setting, ButtonComponent } from 'obsidian';
import { EditorView } from '@codemirror/view';
import { TemporaryTests, type TemporaryTestInputs } from '../../../src/settings/mappings/temporaryTests';
import type { MappingPreviewClient } from '../../../src/settings/mappings/preview/client';
import type { PreviewResult, PreviewRun } from '../../../src/settings/mappings/preview/protocol';
import { mappingAssistanceDelayMs } from '../../../src/settings/mappings/preview/policy';

function hostElement(tag = 'div', parent?: HTMLElement): HTMLElement {
	const element = document.createElement(tag);
	parent?.append(element);
	element.createEl = ((name: string, options: { cls?: string; text?: string } = {}) => {
		const child = hostElement(name, element);
		child.className = options.cls ?? '';
		child.textContent = options.text ?? '';
		return child;
	}) as typeof element.createEl;
	element.createDiv = ((cls: string) => element.createEl('div', { cls })) as typeof element.createDiv;
	element.setText = (text: string) => {
		element.textContent = text;
	};
	return element;
}

function fixture(direction: 'fromJira' | 'toJira' = 'toJira') {
	let inputs: TemporaryTestInputs = {
		status: 'ready',
		apiVersion: '3',
		dataSource: {},
		sourceRevision: 1,
		generation: 1,
		label: 'current',
	};
	const pending: { request: PreviewRun; resolve: (value: PreviewResult) => void }[] = [];
	const client = {
		capability: 'available',
		check: vi.fn(async () => true),
		cancel: vi.fn(),
		dispose: vi.fn(),
		run: vi.fn(
			(request: PreviewRun) => new Promise<PreviewResult>((resolve) => pending.push({ request, resolve })),
		),
	};
	const tests = new TemporaryTests({
		doc: document,
		win: window,
		t: (key) => key,
		sessionPrefix: 'test',
		resolve: () => inputs,
		makeClient: () => client as unknown as MappingPreviewClient,
	});
	const panel = hostElement();
	document.body.append(panel);
	tests.mount(panel, direction);
	panel.querySelector<HTMLButtonElement>('[data-mapping="test-add"]')!.click();
	const result = panel.querySelector<HTMLElement>('pre')!;
	const editor = EditorView.findFromDOM(panel.querySelector<HTMLElement>('.cm-editor')!)!;
	return {
		tests,
		client,
		pending,
		result,
		editor,
		panel,
		setInputs: (next: TemporaryTestInputs) => {
			inputs = next;
		},
	};
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(Setting.prototype, 'addButton').mockImplementation(function (callback) {
		const button = new ButtonComponent(this.controlEl);
		Object.assign(button, {
			setClass: (cls: string) => {
				button.buttonEl.classList.add(cls);
				return button;
			},
		});
		callback(button);
		return this;
	});
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.useRealTimers();
	document.body.replaceChildren();
});

describe('temporary preview lifecycle', () => {
	it('shares related snapshots only with From Jira and invalidates pending related rows immediately', async () => {
		for (const direction of ['fromJira', 'toJira'] as const) {
			const h = fixture(direction);
			try {
				const related = {
					schemaVersion: 1 as const,
					policyRevision: 'related-read-v1' as const,
					sources: {
						source: { state: 'ready' as const, issues: [], relationsByKey: {} },
					},
				};
				h.setInputs({
					status: 'ready',
					apiVersion: '3',
					dataSource: {},
					sourceRevision: 7,
					generation: 1,
					label: 'ready',
					related,
				});
				await vi.advanceTimersByTimeAsync(mappingAssistanceDelayMs);
				expect(h.pending[0].request.related).toEqual(direction === 'fromJira' ? related : undefined);
				h.client.cancel.mockClear();
				h.tests.refresh('fromJira');
				expect(h.client.cancel).toHaveBeenCalledTimes(direction === 'fromJira' ? 1 : 0);
				if (direction === 'fromJira') {
					h.pending[0].resolve({ status: 'success', output: { kind: 'string', value: 'stale' } });
					await Promise.resolve();
					expect(h.result.textContent).not.toContain('stale');
				}
			} finally {
				h.tests.dispose();
			}
		}
	});
	it.each(['blocked', 'empty', 'changed'] as const)(
		'invalidates immediately before debounce and rejects late success after %s input',
		async (kind) => {
			const h = fixture();
			try {
				await vi.advanceTimersByTimeAsync(mappingAssistanceDelayMs);
				expect(h.pending).toHaveLength(1);
				const old = h.pending[0];
				h.client.cancel.mockClear();
				if (kind === 'blocked') {
					h.setInputs({ status: 'blocked', label: 'invalid', result: 'invalid-input' });
					h.tests.refresh();
				} else {
					h.editor.dispatch({
						changes: {
							from: 0,
							to: h.editor.state.doc.length,
							insert: kind === 'empty' ? '' : 'value + 1',
						},
					});
				}
				expect(h.client.cancel).toHaveBeenCalledOnce();
				expect(h.result.dataset.status).toBe('waiting');
				old.resolve({ status: 'success', output: { kind: 'string', value: 'OLD' } });
				await Promise.resolve();
				expect(h.result.textContent).not.toContain('OLD');
				await vi.advanceTimersByTimeAsync(mappingAssistanceDelayMs);
				if (kind === 'changed') {
					expect(h.pending).toHaveLength(2);
					expect(h.pending[1].request.intent.expressionRevision).toBeGreaterThan(
						old.request.intent.expressionRevision,
					);
					h.pending[1].resolve({ status: 'success', output: { kind: 'number', value: 2 } });
					await Promise.resolve();
					expect(h.result.textContent).toBe('2');
				} else {
					expect(h.result.dataset.status).toBe(kind === 'blocked' ? 'invalid-input' : 'idle');
					expect(h.pending).toHaveLength(1);
				}
			} finally {
				h.tests.dispose();
			}
		},
	);

	it('rejects late success even after a blocked run has already reported its status', async () => {
		const h = fixture();
		try {
			await vi.advanceTimersByTimeAsync(mappingAssistanceDelayMs);
			h.setInputs({ status: 'blocked', label: 'invalid', result: 'invalid-input' });
			h.tests.refresh();
			await vi.advanceTimersByTimeAsync(mappingAssistanceDelayMs);
			expect(h.result.dataset.status).toBe('invalid-input');
			h.pending[0].resolve({ status: 'success', output: { kind: 'string', value: 'OLD' } });
			await Promise.resolve();
			expect(h.result.dataset.status).toBe('invalid-input');
			expect(h.result.textContent).toBe('');
		} finally {
			h.tests.dispose();
		}
	});

	it('never publishes a late result after disposal', async () => {
		const h = fixture();
		await vi.advanceTimersByTimeAsync(mappingAssistanceDelayMs);
		h.tests.dispose();
		h.pending[0].resolve({ status: 'success', output: { kind: 'string', value: 'OLD' } });
		await Promise.resolve();
		expect(h.client.dispose).toHaveBeenCalledOnce();
		expect(h.result.textContent).not.toContain('OLD');
	});

	it('removing a row does not invalidate the remaining row', async () => {
		const h = fixture();
		try {
			await vi.advanceTimersByTimeAsync(mappingAssistanceDelayMs);
			h.panel.querySelector<HTMLButtonElement>('[data-mapping="test-add"]')!.click();
			await vi.advanceTimersByTimeAsync(mappingAssistanceDelayMs);
			for (const item of h.pending) item.resolve({ status: 'success', output: { kind: 'number', value: 7 } });
			await Promise.resolve();
			h.client.cancel.mockClear();
			h.panel.querySelector<HTMLButtonElement>('[data-mapping="test-remove"]')!.click();
			expect(h.client.cancel).not.toHaveBeenCalled();
			expect(h.panel.querySelector('pre')?.textContent).toBe('7');
			expect(h.panel.querySelector('pre')?.dataset.status).toBe('success');
		} finally {
			h.tests.dispose();
		}
	});
});
