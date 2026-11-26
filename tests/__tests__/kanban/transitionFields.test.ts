import { describe, expect, it } from 'vitest';
import { transitionFields, transitionPayload } from '../../../src/kanban/transitionFields';
import type { TransitionOffer } from '../../../src/kanban/movePermissions';

const offer: TransitionOffer = {
	connectionId: 'a',
	issueKey: 'BOARD-1',
	generation: 1,
	actionId: 'finish',
	actionName: 'Finish',
	destination: { id: '4', name: 'Done' },
	hasScreen: true,
	fields: {
		customfield_10001: {
			name: 'Commit URL',
			required: true,
			operations: ['set'],
			schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:url' },
		},
	},
};
describe('transition screen payload', () => {
	it('requires the custom commit field and sends canonical text without adding status or note properties', () => {
		const fields = transitionFields(offer);
		expect(() => transitionPayload(fields, undefined, '2')).toThrow('creation-required-field');
		expect(
			transitionPayload(
				fields,
				{ metadata: fields, values: { customfield_10001: 'https://git.invalid/commit/1' } },
				'2',
			),
		).toEqual({ customfield_10001: 'https://git.invalid/commit/1' });
	});
	it('rejects changed metadata and unknown payload fields', () => {
		const fields = transitionFields(offer),
			input = { metadata: fields, values: { customfield_10001: 'test' } };
		expect(() => transitionPayload([{ ...fields[0], required: false }], input, '2')).toThrow(
			'transition-input-changed',
		);
		expect(() => transitionPayload(fields, { ...input, values: { ...input.values, status: 'Done' } }, '2')).toThrow(
			'creation-invalid-field',
		);
	});
	it('does not resend an untouched filled required field, but blocks an empty second issue', () => {
		const fields = transitionFields(offer),
			input = { metadata: fields, values: {} };
		expect(transitionPayload(fields, input, '2', { customfield_10001: 'existing-A' })).toEqual({});
		expect(() => transitionPayload(fields, input, '2', {})).toThrow('creation-required-field');
		expect(
			transitionPayload(fields, { metadata: fields, values: { customfield_10001: 'edited-B' } }, '2', {}),
		).toEqual({ customfield_10001: 'edited-B' });
	});
	it('blocks unsupported required fields but omits unsupported optional fields', () => {
		const unsupported = { required: true, operations: ['set'], schema: { type: 'user' } };
		expect(() => transitionFields({ ...offer, fields: { assignee: unsupported } })).toThrow('required-input');
		expect(transitionFields({ ...offer, fields: { assignee: { ...unsupported, required: false } } })).toEqual([]);
		expect(() => transitionFields({ ...offer, fields: undefined })).toThrow('unknown-transition-input');
	});
	it('encodes canonical resolution and rejects disabled options', () => {
		const fields = transitionFields({
			...offer,
			fields: {
				resolution: {
					required: true,
					operations: ['set'],
					schema: { type: 'resolution' },
					allowedValues: [
						{ id: '1', name: 'Fixed' },
						{ id: '2', name: 'Old', disabled: true },
					],
				},
			},
		});
		expect(transitionPayload(fields, { metadata: fields, values: { resolution: '1' } }, '2')).toEqual({
			resolution: { id: '1' },
		});
		expect(() => transitionPayload(fields, { metadata: fields, values: { resolution: '2' } }, '2')).toThrow(
			'creation-invalid-field',
		);
	});
	it('encodes Cloud textarea as ADF and leaves Server textarea as text', () => {
		const fields = transitionFields({
			...offer,
			fields: {
				customfield_10002: {
					required: true,
					operations: ['set'],
					schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' },
				},
			},
		});
		const input = { metadata: fields, values: { customfield_10002: 'Commit details' } };
		expect(transitionPayload(fields, input, '2')).toEqual(input.values);
		expect(transitionPayload(fields, input, '3').customfield_10002).toMatchObject({ type: 'doc', version: 1 });
	});
});
