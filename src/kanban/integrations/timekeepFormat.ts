export interface TimerEntry {
	name: string;
	startTime: string | null;
	endTime: string | null;
	subEntries: TimerEntry[] | null;
	[key: string]: unknown;
}
export interface TimerData {
	entries: TimerEntry[];
	[key: string]: unknown;
}
export interface TimerBlock {
	start: number;
	end: number;
	raw: string;
	data: TimerData | null;
	indent?: string;
}

export function validTimerData(value: unknown): value is TimerData {
	if (!value || typeof value !== 'object' || !Array.isArray((value as TimerData).entries)) return false;
	const queue = [{ entries: (value as TimerData).entries, depth: 0 }];
	let count = 0;
	while (queue.length) {
		const { entries, depth } = queue.pop()!;
		if (depth > 64) return false;
		for (const entry of entries) {
			if (++count > 10000 || !entry || typeof entry !== 'object' || typeof entry.name !== 'string') return false;
			for (const key of ['startTime', 'endTime'] as const)
				if (entry[key] !== null && (typeof entry[key] !== 'string' || !Number.isFinite(Date.parse(entry[key]))))
					return false;
			if (entry.subEntries === null) {
				if (entry.startTime === null && entry.endTime !== null) return false;
				if (
					entry.startTime !== null &&
					entry.endTime !== null &&
					Date.parse(entry.endTime) < Date.parse(entry.startTime)
				)
					return false;
			} else {
				if (!Array.isArray(entry.subEntries) || entry.startTime !== null || entry.endTime !== null)
					return false;
				queue.push({ entries: entry.subEntries, depth: depth + 1 });
			}
		}
	}
	return true;
}

/** Scan Markdown fences without treating nested/example fences as writable trackers. */
export function timerBlocks(content: string): TimerBlock[] {
	const blocks: TimerBlock[] = [];
	const lines = [...content.matchAll(/.*(?:\r?\n|$)/g)].filter((match) => match[0].length);
	let startLine = 0;
	if (/^\uFEFF?---[ \t]*(?:\r?\n|$)/.test(content)) {
		const end = lines.findIndex((line, index) => index > 0 && /^---[ \t]*(?:\r?\n|$)/.test(line[0]));
		if (end < 0) return [{ start: 0, end: content.length, raw: content, data: null }];
		startLine = end + 1;
	}
	let inComment = false;
	let open: { marker: string; length: number; timer: boolean; start: number; indent: string } | null = null;
	for (const line of lines.slice(startLine)) {
		const text = line[0].replace(/\r?\n$/, '');
		if (!open) {
			const commentLine = inComment || text.includes('<!--');
			for (const token of text.matchAll(/<!--|-->/g)) {
				if (token[0] === '<!--' && !inComment) inComment = true;
				else if (token[0] === '-->' && inComment) inComment = false;
			}
			if (commentLine) {
				continue;
			}
			const match = /^( {0,3})(`{3,}|~{3,})([^`]*)$/.exec(text);
			if (match)
				open = {
					marker: match[2][0],
					length: match[2].length,
					timer: match[3].trim() === 'timekeep',
					start: line.index! + line[0].length,
					indent: match[1],
				};
		} else {
			const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(text);
			if (!close || close[1][0] !== open.marker || close[1].length < open.length) continue;
			if (open.timer) {
				const end = line.index!,
					raw = content.slice(open.start, end);
				let data: TimerData | null = null;
				try {
					const parsed = raw.trim() ? JSON.parse(raw) : { entries: [] };
					if (validTimerData(parsed)) data = parsed;
				} catch {
					/* Malformed trackers remain visible but non-writing. */
				}
				blocks.push({ start: open.start, end, raw, data, indent: open.indent });
			}
			open = null;
		}
	}
	if (open?.timer)
		blocks.push({
			start: open.start,
			end: content.length,
			raw: content.slice(open.start),
			data: null,
			indent: open.indent,
		});
	if (inComment) blocks.push({ start: content.length, end: content.length, raw: '', data: null });
	return blocks;
}

function leaves(data: TimerData): TimerEntry[] {
	const result: TimerEntry[] = [],
		queue = [...data.entries];
	for (let index = 0; index < queue.length; index++) {
		const entry = queue[index];
		if (entry.subEntries === null) result.push(entry);
		else queue.push(...entry.subEntries);
	}
	return result;
}
export function timerState(
	data: TimerData,
	now = Date.now(),
): { running: boolean; milliseconds: number; currentMilliseconds: number | null } {
	let running = false,
		milliseconds = 0,
		latestStart: number | null = null;
	for (const entry of leaves(data)) {
		if (entry.startTime === null) continue;
		running ||= entry.endTime === null;
		if (entry.endTime === null) latestStart = Math.max(latestStart ?? -Infinity, Date.parse(entry.startTime));
		milliseconds += Math.max(
			0,
			(entry.endTime === null ? now : Date.parse(entry.endTime)) - Date.parse(entry.startTime),
		);
	}
	return { running, milliseconds, currentMilliseconds: latestStart === null ? null : Math.max(0, now - latestStart) };
}
export function timerDuration(milliseconds: number): string {
	const seconds = Math.max(0, Math.floor(milliseconds / 1000));
	const hours = Math.floor(seconds / 3600),
		minutes = Math.floor((seconds % 3600) / 60),
		remainder = seconds % 60;
	return [
		...(hours ? [`${hours}h`] : []),
		...(minutes ? [`${minutes}m`] : []),
		...(remainder || (!hours && !minutes) ? [`${remainder}s`] : []),
	].join(' ');
}

/** Revalidate the selected raw block inside vault.process; never retry a conflicting activation. */
export function toggleTimer(
	content: string,
	index: number,
	expected: string,
	wasRunning: boolean,
	name: string,
	now = new Date(),
): string {
	const block = timerBlocks(content)[index];
	if (!block?.data || block.raw !== expected || timerState(block.data, now.getTime()).running !== wasRunning)
		throw new Error('timekeep-conflict');
	const data = structuredClone(block.data);
	if (wasRunning) {
		for (const entry of leaves(data))
			if (entry.startTime !== null && entry.endTime === null) {
				if (Date.parse(entry.startTime) > now.getTime()) throw new Error('timekeep-conflict');
				entry.endTime = now.toISOString();
			}
	} else data.entries.push({ name, startTime: now.toISOString(), endTime: null, subEntries: null });
	const newline = block.raw.includes('\r\n') ? '\r\n' : '\n';
	return (
		content.slice(0, block.start) +
		JSON.stringify(data, null, 2)
			.split('\n')
			.map((line) => (block.indent ?? '') + line)
			.join(newline) +
		newline +
		content.slice(block.end)
	);
}
