import type { RequestContext } from '../interfaces/kanban';

export interface JqlAdditionRow {
	connectionId: string;
	jql: string;
	context?: RequestContext;
}
export interface JqlAdditionDraft {
	enabled: boolean;
	rows: JqlAdditionRow[];
}
export const jqlAdditionPolicy = { maxSources: 10, maxQueryLength: 16000, maxMatches: 1000 };

export function validJqlAdditionDraft(value: unknown): value is JqlAdditionDraft {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const data = value as Record<string, unknown>;
	if (
		Object.keys(data).some((key) => !['enabled', 'rows'].includes(key)) ||
		typeof data.enabled !== 'boolean' ||
		!Array.isArray(data.rows) ||
		data.rows.length > jqlAdditionPolicy.maxSources
	)
		return false;
	return data.rows.every((raw) => {
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
		const row = raw as Record<string, unknown>,
			context = row.context as Record<string, unknown> | undefined;
		return (
			Object.keys(row).every((key) => ['connectionId', 'jql', 'context'].includes(key)) &&
			typeof row.connectionId === 'string' &&
			row.connectionId.length <= 4096 &&
			typeof row.jql === 'string' &&
			row.jql.length <= jqlAdditionPolicy.maxQueryLength &&
			(context === undefined ||
				(!!context &&
					typeof context === 'object' &&
					!Array.isArray(context) &&
					Object.keys(context).every((key) =>
						['connectionId', 'expectedBaseUrl', 'expectedAccount', 'apiVersion'].includes(key),
					) &&
					['connectionId', 'expectedBaseUrl', 'expectedAccount'].every(
						(key) => typeof context[key] === 'string' && !!context[key],
					) &&
					context.connectionId === row.connectionId &&
					['2', '3'].includes(context.apiVersion as string)))
		);
	});
}
