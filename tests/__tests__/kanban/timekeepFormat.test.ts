// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { analyzeTimerData, validTimerData, timerBlocks, timerState, timerDuration, toggleTimer } from '../../../src/kanban/integrations/timekeepFormat';

const now = new Date('2026-11-26T10:02:00Z');
const leaf = { name: 'Existing', startTime: '2026-11-26T10:00:00Z', endTime: null, subEntries: null };
const wrap = (value: unknown) => 'Before\n```timekeep\n' + JSON.stringify(value) + '\n```\nAfter';

describe('selected Timekeep 1.16 fenced format', () => {
	it('ignores tracker examples in YAML frontmatter and HTML comments while preserving both byte-for-byte', () => {
		const prefix =
			'---\ndescription: |\n  ```timekeep\n  {"entries":[]}\n  ```\n---\n<!--\n```timekeep\n{"entries":[]}\n```\n-->\n';
		const content = prefix + wrap({ entries: [] });
		const blocks = timerBlocks(content);
		expect(blocks).toHaveLength(1);
		const updated = toggleTimer(content, 0, blocks[0].raw, false, 'Real tracker', now);
		expect(updated.startsWith(prefix)).toBe(true);
		expect(timerBlocks(updated)[0].data!.entries).toHaveLength(1);
		expect(timerBlocks('---\nunclosed: true')[0].data).toBeNull();
		expect(timerBlocks('<!-- unclosed')[0].data).toBeNull();
	});
	it('preserves indentation of a tracker nested in Markdown list content', () => {
		const content = '- Task\n\n  ```timekeep\n  {"entries":[]}\n  ```\n\nTail';
		const block = timerBlocks(content)[0];
		const updated = toggleTimer(content, 0, block.raw, false, 'Nested tracker', now);
		expect(updated.startsWith('- Task\n\n  ```timekeep\n  {\n')).toBe(true);
		expect(updated.endsWith('\n  ```\n\nTail')).toBe(true);
		expect(timerBlocks(updated)[0].data!.entries).toHaveLength(1);
	});
	it('preserves surrounding Markdown, unknown data and nested groups while stopping only the selected tracker', () => {
		const data = {
			extra: 'keep',
			entries: [{ name: 'Group', startTime: null, endTime: null, subEntries: [{ ...leaf, custom: 7 }] }],
		};
		const content = wrap(data) + '\n' + wrap({ entries: [leaf] });
		const blocks = timerBlocks(content);
		expect(blocks).toHaveLength(2);
		expect(timerState(blocks[0].data!, now.getTime())).toEqual({
			running: true,
			milliseconds: 120000,
			currentMilliseconds: 120000,
		});
		const updated = toggleTimer(content, 0, blocks[0].raw, true, 'ignored', now);
		const after = timerBlocks(updated);
		expect(after[1].raw).toBe(blocks[1].raw);
		expect(after[0].data!.extra).toBe('keep');
		const nested = after[0].data!.entries[0].subEntries![0];
		expect(nested.custom).toBe(7);
		expect(nested.endTime).toBe(now.toISOString());
		expect(updated.startsWith('Before\n')).toBe(true);
		expect(updated.endsWith('\n```\nAfter')).toBe(true);
	});
	it('starts exactly one period and refuses replay of the same expected raw activation', () => {
		const content = wrap({ entries: [] }),
			block = timerBlocks(content)[0];
		const updated = toggleTimer(content, 0, block.raw, false, 'New period', now);
		expect(timerBlocks(updated)[0].data!.entries).toEqual([
			{ name: 'New period', startTime: now.toISOString(), endTime: null, subEntries: null },
		]);
		expect(() => toggleTimer(updated, 0, block.raw, false, 'duplicate', now)).toThrow('timekeep-conflict');
	});
	it.each([
		null,
		{ entries: [{ ...leaf, startTime: 'bad' }] },
		{ entries: [{ name: 'bad' }] },
		{ entries: [{ ...leaf, subEntries: [], startTime: '2026-01-01' }] },
	])('does not treat malformed data as valid zero duration: %j', (value) => {
		const block = timerBlocks(wrap(value))[0];
		expect(block.data).toBeNull();
		expect(() => toggleTimer(wrap(value), 0, block.raw, false, 'New', now)).toThrow();
	});
	it('warns only for reversed completed leaves, excludes them and preserves history across Start/Stop', () => {
		const old = [
			{ ...leaf, endTime: '2026-11-26T10:01:00Z', unknown: { keep: true } },
			{ ...leaf, endTime: '2020-01-01', extra: 7 },
		];
		const data = { entries: old, unknown: ['keep'] };
		expect(validTimerData(data)).toBe(false);
		expect(analyzeTimerData(data, now.getTime())).toMatchObject({
			kind: 'warning', data, excludedCount: 1, milliseconds: 60000, running: false,
			warnings: [{ code: 'end-before-start', entryPath: [1] }],
		});
		const other = wrap({ entries: [] });
		const content = wrap(data) + '\n' + other;
		const block = timerBlocks(content)[0];
		const started = toggleTimer(content, 0, block.raw, false, 'New', now);
		const running = timerBlocks(started)[0];
		const stopped = toggleTimer(started, 0, running.raw, true, 'unused', new Date(now.getTime() + 30000));
		const after = timerBlocks(stopped);
		expect(after[0].data!.entries.slice(0, 2)).toEqual(old);
		expect(after[0].data!.unknown).toEqual(['keep']);
		expect(after[0].data!.entries[2]).toMatchObject({ name: 'New', endTime: '2026-11-26T10:02:30.000Z' });
		expect(analyzeTimerData(after[0].data).milliseconds).toBe(90000);
		expect(after[1].raw).toBe(timerBlocks(content)[1].raw);
		expect(stopped.slice(stopped.indexOf('\nAfter'))).toBe(content.slice(content.indexOf('\nAfter')));
	});

	it('reports nested warning paths without counting groups and still stops all valid active leaves', () => {
		const data = { entries: [
			{ name: 'Group', startTime: null, endTime: null, subEntries: [
				{ ...leaf, endTime: '2020-01-01' }, leaf,
			] },
			leaf,
		] };
		expect(analyzeTimerData(data, now.getTime())).toMatchObject({
			excludedCount: 1, milliseconds: 240000, running: true,
			warnings: [{ code: 'end-before-start', entryPath: [0, 0] }],
		});
		const content = wrap(data), block = timerBlocks(content)[0];
		const updated = timerBlocks(toggleTimer(content, 0, block.raw, true, '', now))[0].data!;
		expect(updated.entries[0].subEntries![0]).toEqual(data.entries[0].subEntries![0]);
		expect(updated.entries[0].subEntries![1].endTime).toBe(now.toISOString());
		expect(updated.entries[1].endTime).toBe(now.toISOString());
	});

	it('does not let warnings override structural bounds or the future-active stop guard', () => {
		const reversed = { ...leaf, endTime: '2020-01-01' };
		for (const data of [
			{ entries: [reversed, { ...leaf, startTime: 'bad' }] },
			{ entries: Array.from({ length: 10001 }, () => reversed) },
		]) expect(analyzeTimerData(data).kind).toBe('malformed');
		let deep: unknown = leaf;
		for (let i = 0; i < 66; i++) deep = { name: 'Group', startTime: null, endTime: null, subEntries: [deep] };
		expect(analyzeTimerData({ entries: [deep] }).kind).toBe('malformed');
		const content = wrap({ entries: [reversed, { ...leaf, startTime: '2026-11-27T10:00:00Z' }] });
		expect(() => toggleTimer(content, 0, timerBlocks(content)[0].raw, true, '', now)).toThrow('timekeep-conflict');
	});
	it('handles empty native trackers, CRLF and tildes but ignores tracker examples inside outer fences', () => {
		const content = 'Before\r\n~~~timekeep\r\n\r\n~~~\r\nAfter';
		const block = timerBlocks(content)[0];
		expect(block.data).toEqual({ entries: [] });
		const updated = toggleTimer(content, 0, block.raw, false, 'New', now);
		expect(updated.includes('\r\n~~~\r\nAfter')).toBe(true);
		expect(updated.replace(/\r\n/g, '').includes('\n')).toBe(false);
		expect(timerBlocks('````md\n' + wrap({ entries: [] }) + '\n````')).toEqual([]);
		expect(timerBlocks('```timekeep\n{"entries":[]}')[0].data).toBeNull();
	});
	it('does not guess a selected tracker after removal or an unrelated concurrent edit within it', () => {
		const original = wrap({ entries: [] }),
			block = timerBlocks(original)[0];
		expect(() => toggleTimer(original, 1, block.raw, false, 'New', now)).toThrow();
		expect(() => toggleTimer(wrap({ entries: [], extra: 1 }), 0, block.raw, false, 'New', now)).toThrow();
		expect(() => toggleTimer(original, 0, block.raw, true, 'New', now)).toThrow();
	});
	it('does not stop a future-started period by creating negative duration', () => {
		const content = wrap({ entries: [{ ...leaf, startTime: '2026-11-27T10:00:00Z' }] });
		expect(() => toggleTimer(content, 0, timerBlocks(content)[0].raw, true, '', now)).toThrow();
	});
	it('matches the original Kanban duration notation and separates the latest active period from the total', () => {
		expect(timerDuration(36564000)).toBe('10h 9m 24s');
		expect(timerDuration(7200000)).toBe('2h');
		expect(timerDuration(0)).toBe('0s');
		expect(timerDuration(61000)).toBe('1m 1s');
		const data = {
			entries: [
				{ ...leaf, endTime: now.toISOString() },
				{ ...leaf, startTime: '2026-11-26T10:01:00Z' },
			],
		};
		expect(timerState(data, now.getTime())).toEqual({
			running: true,
			milliseconds: 180000,
			currentMilliseconds: 60000,
		});
	});
});
