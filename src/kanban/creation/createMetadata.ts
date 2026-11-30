import type JiraPlugin from '../../main';
import type { RequestContext } from '../../interfaces/kanban';
import { baseRequest } from '../../api/base';
import { isRecord } from '../boardConfig';
import { resolveContextConnection } from '../../tools/kanbanConnection';
import { metadataCache, metadataTtl } from '../metadataCache';

export interface CreateOption {
	id: string;
	name: string;
}
export interface CreateField {
	id: string;
	name: string;
	required: boolean;
	schema: { type: string; items?: string; custom?: string };
	allowedValues: CreateOption[];
	defaultValue?: unknown;
}
type Read = (path: string, params?: Record<string, unknown>) => Promise<unknown>;
const nonempty = (value: unknown): value is string => typeof value === 'string' && !!value && value.length <= 2048;
export const createScopeId = (value: string): string => {
	if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('invalid-jira-metadata');
	return encodeURIComponent(value);
};
export function createOption(value: unknown): CreateOption {
	if (!isRecord(value) || !nonempty(value.id) || !nonempty(value.name ?? value.value))
		throw new Error('invalid-jira-metadata');
	return { id: value.id, name: String(value.name ?? value.value) };
}
/** Consume the full explicit pagination contract; never accept truncated metadata as complete. */
export async function readCreatePages(read: Read, path: string, keys: readonly string[]): Promise<unknown[]> {
	const rows: unknown[] = [];
	for (let page = 0, startAt = 0; page < 100; page++) {
		const response = await read(path, { startAt, maxResults: 100 });
		if (Array.isArray(response)) {
			if (page) throw new Error('invalid-jira-metadata');
			return response;
		}
		if (!isRecord(response)) throw new Error('invalid-jira-metadata');
		const key = keys.find((key) => Array.isArray(response[key]));
		if (!key) throw new Error('invalid-jira-metadata');
		const batch = response[key] as unknown[];
		if (response.startAt !== undefined && response.startAt !== startAt) throw new Error('invalid-jira-metadata');
		rows.push(...batch);
		if (rows.length > 10000) throw new Error('invalid-jira-metadata');
		if (response.isLast === true || (typeof response.total === 'number' && rows.length === response.total))
			return rows;
		if (!batch.length || (response.isLast !== false && typeof response.total !== 'number'))
			throw new Error('invalid-jira-metadata');
		startAt += batch.length;
	}
	throw new Error('invalid-jira-metadata');
}
export function createField(value: unknown): CreateField {
	if (
		!isRecord(value) ||
		!nonempty(value.fieldId ?? value.key) ||
		!nonempty(value.name) ||
		typeof value.required !== 'boolean' ||
		!isRecord(value.schema) ||
		!nonempty(value.schema.type) ||
		(value.allowedValues !== undefined && !Array.isArray(value.allowedValues))
	)
		throw new Error('invalid-jira-metadata');
	const id = String(value.fieldId ?? value.key);
	if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(id) || ['constructor', 'prototype', '__proto__'].includes(id))
		throw new Error('invalid-jira-metadata');
	const schema = value.schema;
	return {
		id,
		name: value.name,
		required: value.required,
		schema: {
			type: String(schema.type),
			...(nonempty(schema.items) ? { items: schema.items } : {}),
			...(nonempty(schema.custom) ? { custom: schema.custom } : {}),
		},
		allowedValues: (value.allowedValues ?? []).map(createOption),
		...(value.hasDefaultValue === true && value.defaultValue !== undefined
			? { defaultValue: value.defaultValue }
			: {}),
	};
}
export function createMetadataClient(plugin: JiraPlugin, context: RequestContext, fresh = false) {
	const read: Read = async (path, params) => {
		resolveContextConnection(plugin.settings.connections, context);
		const response = await baseRequest(plugin, 'get', path, undefined, params, 0, context);
		resolveContextConnection(plugin.settings.connections, context);
		return response;
	};
	const client = {
		initialStatus: async (project: string, type: string): Promise<string | undefined> => {
			if (context.apiVersion !== '3') return undefined;
			try {
				const mapping = await read('/workflowscheme/project', { projectId: createScopeId(project) });
				if (!isRecord(mapping) || !Array.isArray(mapping.values)) return undefined;
				const matches = mapping.values.filter(
					(value) => isRecord(value) && Array.isArray(value.projectIds) && value.projectIds.includes(project),
				);
				if (matches.length !== 1 || !isRecord(matches[0]) || !isRecord(matches[0].workflowScheme))
					return undefined;
				const scheme = matches[0].workflowScheme;
				const name =
					isRecord(scheme.issueTypeMappings) && typeof scheme.issueTypeMappings[type] === 'string'
						? scheme.issueTypeMappings[type]
						: scheme.defaultWorkflow;
				if (typeof name !== 'string' || !name) return undefined;
				const workflows = await readCreatePages(
					(path, params) => read(path, { ...params, workflowName: name, expand: 'transitions,statuses' }),
					'/workflow/search',
					['values'],
				);
				const selected = workflows.filter(
					(value) => isRecord(value) && isRecord(value.id) && value.id.name === name,
				);
				if (selected.length !== 1 || !isRecord(selected[0]) || !Array.isArray(selected[0].transitions))
					return undefined;
				const initial = selected[0].transitions.filter(
					(value) =>
						isRecord(value) &&
						value.type === 'initial' &&
						Array.isArray(value.from) &&
						value.from.length === 0 &&
						typeof value.to === 'string',
				);
				const ids = new Set(initial.map((value) => (value as Record<string, unknown>).to as string));
				return ids.size === 1 ? [...ids][0] : undefined;
			} catch {
				resolveContextConnection(plugin.settings.connections, context);
				return undefined;
			}
		},
		projects: async (): Promise<CreateOption[]> =>
			(await readCreatePages(read, context.apiVersion === '3' ? '/project/search' : '/project', ['values'])).map(
				createOption,
			),
		types: async (project: string): Promise<CreateOption[]> => {
			const rows = await readCreatePages(read, `/issue/createmeta/${createScopeId(project)}/issuetypes`, [
				'issueTypes',
				'values',
			]);
			return rows.filter((value) => isRecord(value) && value.subtask !== true).map(createOption);
		},
		fields: async (project: string, type: string): Promise<CreateField[]> => {
			const rows = await readCreatePages(
				read,
				`/issue/createmeta/${createScopeId(project)}/issuetypes/${createScopeId(type)}`,
				['values', 'fields'],
			);
			const fields = rows.map(createField);
			if (
				new Set(fields.map((field) => field.id)).size !== fields.length ||
				!fields.some((field) => field.id === 'summary' && field.required)
			)
				throw new Error('invalid-jira-metadata');
			return fields;
		},
		statuses: async (project: string, type: string): Promise<CreateOption[]> => {
			const response = await read(`/project/${createScopeId(project)}/statuses`);
			if (!Array.isArray(response)) throw new Error('invalid-jira-metadata');
			const matches = response.filter((value) => isRecord(value) && value.id === type);
			if (matches.length !== 1 || !isRecord(matches[0]) || !Array.isArray(matches[0].statuses))
				throw new Error('invalid-jira-metadata');
			return matches[0].statuses.map(createOption);
		},
	};
	const cache = metadataCache(plugin);
	return {
		projects: () => cache.read(context, 'create-projects', client.projects, metadataTtl, fresh),
		types: (project: string) =>
			cache.read(context, `create-types:${project}`, () => client.types(project), metadataTtl, fresh),
		fields: (project: string, type: string) =>
			cache.read(
				context,
				`create-fields:${project}:${type}`,
				() => client.fields(project, type),
				metadataTtl,
				fresh,
			),
		statuses: (project: string, type: string) =>
			cache.read(
				context,
				`create-statuses:${project}:${type}`,
				() => client.statuses(project, type),
				metadataTtl,
				fresh,
			),
		initialStatus: (project: string, type: string) =>
			cache.read(
				context,
				`create-initial:${project}:${type}`,
				() => client.initialStatus(project, type),
				metadataTtl,
				fresh,
			),
	};
}
