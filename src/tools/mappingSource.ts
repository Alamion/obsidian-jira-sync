import { parse } from 'acorn';
import { FROM_JIRA_PARAMS, TO_JIRA_PARAMS } from '../default/obsidianJiraFieldsMapping';

export type MappingDirection = 'toJira' | 'fromJira';
const SYNTAX_KEYWORDS = ['return', 'if', 'else', 'for', 'while', 'switch', 'try', 'catch'];

export function isSimpleMappingExpression(source: string): boolean {
	const trimmed = source.trim();
	if (/^\s*\(.*?\)\s*=>\s*.*$/s.test(trimmed)) return false;
	const complex = SYNTAX_KEYWORDS.some((keyword) => new RegExp(`\\b${keyword}\\b`).test(trimmed));
	return !complex && !(trimmed.includes('{') && trimmed.includes('}') && trimmed.includes('return'));
}

/** Preserve legacy compilation semantics, including parameter/body handling, without executing source. */
export function normalizeMappingSource(source: string, direction: MappingDirection, related = false) {
	const parameters = [...(direction === 'fromJira' ? FROM_JIRA_PARAMS : TO_JIRA_PARAMS)];
	if (direction === 'fromJira' && related) parameters.push('related');
	const arrow = source.match(/^\s*\((.*?)\)\s*=>\s*(.*)$/s);
	let body = arrow ? arrow[2].trim() : source.trim();
	if (!source.trim()) body = 'return null;';
	else {
		if (isSimpleMappingExpression(body)) body = `return ${body};`;
		if (body.startsWith('{') && body.endsWith('}') && !body.includes('return'))
			body = `{ return ${body.slice(1, -1)} }`;
	}
	return { source, body, parameters };
}

export function validateMappingSyntax(
	source: string,
	direction: MappingDirection,
): { isValid: boolean; errorMessage?: string } {
	const normalized = normalizeMappingSource(source, direction);
	try {
		parse(`function __mapping(${normalized.parameters.join(',')},context){with(context) { ${normalized.body} }}`, {
			ecmaVersion: 'latest',
		});
		return { isValid: true };
	} catch {
		return { isValid: false, errorMessage: 'invalid-mapping-syntax' };
	}
}
