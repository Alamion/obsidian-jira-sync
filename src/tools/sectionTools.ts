import { debugLog } from './debugLogging';

const UNIFIED_REGEX =
	/`jira-sync-(section|line|inline-start|block-start)-([\w-]+)`([\s\S]*?)(?:`jira-sync-?[^-]*-end`|(?=`jira-sync-|$))/g; // Keep old endings readable: existing notes must not lose synchronized regions.

interface ParsedBlock {
	type: 'section' | 'line' | 'inline' | 'block';
	name: string;
	content: string;
	startIndex: number;
	endIndex: number;
	fullMatch: string;
}

export function trackerRanges(text: string) {
	const ranges: { start: number; end: number }[] = [];
	let fence: { start: number; run: string; tracker: boolean } | undefined;
	for (const line of text.matchAll(/^( {0,3})(`{3,}|~{3,})([^\r\n]*)(?:\r?\n|$)/gm)) {
		const [, , run, info] = line;
		if (!fence) {
			fence = { start: line.index, run, tracker: /^(timekeep|simple-time-tracker)(?:\s|$)/.test(info.trim()) };
		} else if (run.startsWith(fence.run) && !info.trim()) {
			if (fence.tracker) ranges.push({ start: fence.start, end: line.index + line[0].length });
			fence = undefined;
		}
	}
	if (fence?.tracker) ranges.push({ start: fence.start, end: text.length });
	return ranges;
}

export function parseFileContent(fileContent: string, protectTrackers = false): ParsedBlock[] {
	if (!protectTrackers) return parseSegment(fileContent);
	const result: ParsedBlock[] = [];
	let offset = 0;
	for (const { start, end } of [
		...trackerRanges(fileContent),
		{ start: fileContent.length, end: fileContent.length },
	]) {
		for (const block of parseSegment(fileContent.slice(offset, start)))
			result.push({ ...block, startIndex: block.startIndex + offset, endIndex: block.endIndex + offset });
		offset = end;
	}
	return result;
}

function parseSegment(fileContent: string): ParsedBlock[] {
	const blocks: ParsedBlock[] = [];
	let match;

	// Reset regex state
	UNIFIED_REGEX.lastIndex = 0;

	while ((match = UNIFIED_REGEX.exec(fileContent)) !== null) {
		const [fullMatch, typeRaw, name, rawContent] = match;
		let type: ParsedBlock['type'];
		let extractedContent: string;
		let actualEndIndex: number;

		// Determine actual type and extract content
		if (typeRaw === 'section') {
			type = 'section';
			// Cut at first heading or another jira-sync-*
			const headingMatch = rawContent.match(/\n#+? /);
			const contentBeforeHeading = headingMatch
				? rawContent.substring(0, (headingMatch.index || 0) + 1)
				: rawContent;
			actualEndIndex = match.index + fullMatch.length - (rawContent.length - contentBeforeHeading.length);
			extractedContent = contentBeforeHeading.trim();
		} else if (typeRaw === 'line') {
			type = 'line';
			// Content is on the same line only
			const firstLine = rawContent.split('\n')[0];
			actualEndIndex = match.index + fullMatch.length - (rawContent.length - firstLine.length);
			extractedContent = firstLine.trim();
		} else if (typeRaw === 'inline-start') {
			type = 'inline';
			// Content between inline-start and inline-end (markers included in fullMatch)
			actualEndIndex = match.index + fullMatch.length;
			extractedContent = rawContent.trim();
		} else if (typeRaw === 'block-start') {
			type = 'block';
			// Content between block-start and block-end
			const lines = rawContent.split('\n');
			const contentLines = lines.slice(lines[0] === '' ? 1 : 0, -1);
			const joinedContent = contentLines.join('\n');
			actualEndIndex = match.index + fullMatch.length;
			extractedContent = joinedContent.trim();
		} else {
			continue;
		}

		blocks.push({
			type,
			name,
			content: extractedContent,
			startIndex: match.index,
			endIndex: actualEndIndex,
			// indexesContent: fileContent.substring(match.index, actualEndIndex),
			fullMatch,
		});
	}

	return blocks;
}

export function extractAllJiraSyncValuesFromContent(
	fileContent: string,
	protectTrackers = false,
): Record<string, string> {
	const blocks = parseFileContent(fileContent, protectTrackers);
	const result: Record<string, string> = {};

	for (const block of blocks) {
		result[block.name] = block.content;
	}

	debugLog(`extracted content from file: ${JSON.stringify(result)}`);
	return result;
}

export function updateJiraSyncContent(
	fileContent: string,
	updates: Record<string, string | number | object>,
	protectTrackers = false,
): string {
	const blocks = parseFileContent(fileContent, protectTrackers);

	// Sort blocks in reverse order to replace from end to start
	// This prevents index shifting issues
	blocks.sort((a, b) => b.startIndex - a.startIndex);

	let result = fileContent;

	for (const block of blocks) {
		if (!Object.prototype.hasOwnProperty.call(updates, block.name)) {
			continue;
		}

		const newContent = updates[block.name];
		let newBlock: string;

		switch (block.type) {
			case 'section':
				newBlock = `\`jira-sync-section-${block.name}\`\n${newContent}\n`;
				break;
			case 'line':
				newBlock = `\`jira-sync-line-${block.name}\`${typeof newContent === 'string' ? newContent.split('\n')[0] : newContent}`;
				break;
			case 'inline':
				newBlock = `\`jira-sync-inline-start-${block.name}\`${newContent}\`jira-sync-end\``;
				break;
			case 'block':
				newBlock = `\`jira-sync-block-start-${block.name}\`\n${newContent}\n\`jira-sync-end\``;
				break;
		}

		// Replace from end to start to avoid index shifting
		result = result.substring(0, block.startIndex) + newBlock + result.substring(block.endIndex);
	}

	const trackers = (text: string) => trackerRanges(text).map(({ start, end }) => text.slice(start, end));
	if (protectTrackers && JSON.stringify(trackers(result)) !== JSON.stringify(trackers(fileContent)))
		throw new Error('creation-template-unsupported');
	return result;
}
