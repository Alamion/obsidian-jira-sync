import { obsidianJiraFieldMappings } from '../../../../src/default/obsidianJiraFieldsMapping';
import { defaultIssue } from '../../../../src/default/defaultIssue';
import { jiraFunctionToString, safeStringToFunction } from '../../../../src/tools/convertFunctionString';
import {
	MappingPreviewClient,
	currentPreviewTarget,
	browserPreviewBinding,
} from '../../../../src/settings/mappings/preview/client';

function decode(tag: { kind: string; value?: unknown }): unknown {
	if (tag.kind === 'undefined') return undefined;
	if (tag.kind === 'null') return null;
	if (tag.kind === 'array')
		return (tag.value as [string, Parameters<typeof decode>[0]][]).map(([, value]) => decode(value));
	if (tag.kind === 'object')
		return Object.fromEntries(
			(tag.value as [string, Parameters<typeof decode>[0]][]).map(([key, value]) => [key, decode(value)]),
		);
	return tag.value;
}

/** Host reference is restricted to this authored fixture corpus, never caller-provided source. */
export function createAdoptionRunner() {
	const engineErrors: string[] = [];
	const preview = new MappingPreviewClient(currentPreviewTarget(window), () => {
		const binding = browserPreviewBinding(window);
		(binding.worker as Worker).addEventListener('error', (event) => engineErrors.push(event.message.slice(0, 500)));
		return binding;
	});
	let revision = 0;
	const intent = () => ({
		sessionId: 'native-adoption',
		generation: 1,
		sourceRevision: 1,
		expressionRevision: ++revision,
	});
	const fixtures: {
		name: string;
		source: string;
		direction: 'toJira' | 'fromJira';
		input: Record<string, unknown>;
	}[] = [];
	for (const [name, mapping] of Object.entries(obsidianJiraFieldMappings)) {
		for (const api of ['2', '3'] as const)
			for (const direction of ['fromJira', 'toJira'] as const)
				fixtures.push({
					name: `${name}/${direction}/API${api}`,
					source: jiraFunctionToString(mapping[direction], direction === 'fromJira'),
					direction,
					input: {
						issue: defaultIssue,
						value: api === '3' ? { type: 'doc', version: 1, content: [] } : 'Example',
						data_source: {},
						api_version: api,
					},
				});
	}
	for (const source of [
		'value + "!"',
		'(value) => value',
		'if(value) return value; return null;',
		'',
		'false',
		'0',
		'null',
		'undefined',
		'({nested:[0,false,null]})',
	])
		fixtures.push({
			name: `legacy/${fixtures.length}`,
			source,
			direction: 'toJira',
			input: { value: 'Example', api_version: '3' },
		});
	return {
		target() {
			return currentPreviewTarget(window);
		},
		recheck() {
			return preview.check();
		},
		engineErrors() {
			return engineErrors;
		},
		fixtureNames() {
			return fixtures.map((fixture) => fixture.name);
		},
		async parity(index?: number) {
			if (!(await preview.check())) throw new Error('Production preview unavailable');
			const rows = [];
			for (const fixture of index === undefined ? fixtures : [fixtures[index]]) {
				const guest = await preview.run({
					source: fixture.source,
					direction: fixture.direction,
					apiVersion: fixture.input.api_version as '2' | '3',
					issue: fixture.input.issue,
					value: fixture.input.value,
					dataSource: fixture.input.data_source,
					intent: intent(),
				});
				let expected: unknown,
					referenceStatus = 'success';
				try {
					const fn = await safeStringToFunction(fixture.source, fixture.direction, false);
					if (!fn) throw new Error('fixture syntax unsupported');
					expected =
						fixture.direction === 'fromJira'
							? fn(fixture.input.issue, fixture.input.api_version, fixture.input.data_source)
							: fn(fixture.input.value, fixture.input.api_version);
				} catch {
					referenceStatus = 'expression-error';
				}
				const actual = guest.status === 'success' && guest.output ? decode(guest.output) : undefined;
				rows.push({
					name: fixture.name,
					status: guest.status,
					referenceStatus,
					pass:
						guest.status === referenceStatus &&
						(guest.status !== 'success' || JSON.stringify(actual) === JSON.stringify(expected)),
				});
			}
			return rows;
		},
		run(source: string) {
			return preview.run({
				source,
				direction: 'fromJira',
				apiVersion: '3',
				issue: { fields: { summary: 'Fixture' } },
				dataSource: {},
				intent: intent(),
			});
		},
		cancel() {
			preview.cancel();
		},
		isRunning() {
			return preview.isRunning();
		},
	};
}
