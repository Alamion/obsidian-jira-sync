import { describe, expect, it, vi } from 'vitest';
import { App, TFolder } from 'obsidian';
import { AutomationStore, readAutomationStore, validAutomationFolder } from '../../../src/automation/automationStore';
import { DEFAULT_SETTINGS } from '../../../src/settings/default';

function setup(raw?: unknown) {
	const app = new App();
	vi.spyOn(app.vault, 'getAbstractFileByPath').mockImplementation((path) =>
		path === 'Tasks' ? (new TFolder() as any) : null,
	);
	const plugin = {
		app,
		settings: { ...structuredClone(DEFAULT_SETTINGS), jiraAutomation: raw },
		saveSettings: vi.fn(async (update: (settings: any) => any) => {
			const changes = update(plugin.settings);
			plugin.settings = { ...plugin.settings, ...changes };
		}),
	};
	return { plugin, store: new AutomationStore(plugin as any) };
}
describe('durable automation settings owner', () => {
	it('creates a fully configured rule in one save instead of an intermediate root placeholder', async () => {
		const { store, plugin } = setup();
		const result = await store.add(
			1000,
			{ folder: 'Tasks', cron: '*/15 * * * *', enabled: false, catchUpOnResume: false },
			'UTC',
		);
		expect(result.folder).toBe('Tasks');
		expect(result.cron).toBe('*/15 * * * *');
		expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
		expect(store.read()!.rules).toHaveLength(1);
	});
	it('blocks dispatch across store wrappers after a potentially applied save failure', async () => {
		const { store, plugin } = setup();
		plugin.saveSettings.mockImplementationOnce(async (update) => {
			update(plugin.settings);
			throw new Error('lost acknowledgement');
		});
		await expect(store.add(1000)).rejects.toThrow('lost acknowledgement');
		expect(new AutomationStore(plugin as any).dispatchBlocked).toBe(true);
	});

	it('rejects duplicate rules, future nested state and unsafe timestamps', async () => {
		const { store } = setup();
		const initial = await store.add(1000);
		const rule = await store.edit(initial.id, 1, { enabled: true }, 1000, 'UTC');
		const data = store.read()!;
		expect(readAutomationStore({ ...data, rules: [rule, rule] })).toBeNull();
		expect(
			readAutomationStore({ ...data, rules: [{ ...rule, state: { ...rule.state, extra: true } }] }),
		).toBeNull();
		expect(
			readAutomationStore({ ...data, rules: [{ ...rule, state: { ...rule.state, evaluatedThroughUtc: -1 } }] }),
		).toBeNull();
	});

	it('keeps schedule cursor and revision when saving an unchanged rule', async () => {
		const { store } = setup();
		const initial = await store.add(1000);
		const rule = await store.edit(initial.id, 1, { enabled: true }, 1000, 'UTC');
		expect(await store.edit(rule.id, rule.revision, { cron: rule.cron, enabled: true }, 120000, 'UTC')).toEqual(
			rule,
		);
	});
	it('treats absence as empty disabled automation without writing settings', () => {
		const { store, plugin } = setup();
		expect(store.read()).toEqual({ schemaVersion: 1, rules: [], accountCooldowns: [] });
		expect(plugin.saveSettings).not.toHaveBeenCalled();
	});

	it.each([null, {}, { schemaVersion: 2, rules: [] }, { schemaVersion: 1, rules: [], extra: true }])(
		'preserves unsupported payload without permitting mutation: %j',
		async (raw) => {
			const { store, plugin } = setup(raw);
			expect(readAutomationStore(raw)).toBeNull();
			await expect(store.add(1000)).rejects.toThrow('automation-store-unavailable');
			expect(plugin.settings.jiraAutomation).toEqual(raw);
		},
	);

	it.each(['', 'Tasks', 'Tasks/Sub folder'])('accepts explicit safe folder %j', (folder) => {
		expect(validAutomationFolder(folder)).toBe(true);
	});
	it.each(['/Tasks', '../Tasks', 'Tasks/../Other', 'Tasks//Sub', 'Tasks/', 'C:\\Tasks', 'Tasks\u0000x'])(
		'rejects unsafe or non-normalized folder %j',
		(folder) => {
			expect(validAutomationFolder(folder)).toBe(false);
		},
	);

	it('excludes the actual config directory by path segments without poisoning persisted rules', async () => {
		expect(validAutomationFolder('.obsidian', '.obsidian')).toBe(false);
		expect(validAutomationFolder('.obsidian/plugins', '.obsidian')).toBe(false);
		const { store, plugin } = setup();
		plugin.app.vault.configDir = 'Meta/Settings';
		for (const path of ['Meta/Settings', 'Meta/Settings/plugins', 'meta/settings/cache'])
			expect(validAutomationFolder(path, plugin.app.vault.configDir)).toBe(false);
		for (const path of ['', 'Meta/Settings-notes', 'Tasks/Meta/Settings', '.obsidian'])
			expect(validAutomationFolder(path, plugin.app.vault.configDir)).toBe(true);
		const rule = await store.add(1000);
		await expect(store.edit(rule.id, 1, { folder: 'Meta/Settings', enabled: true }, 2000, 'UTC')).rejects.toThrow(
			'automation-invalid-update',
		);
		await expect(
			store.add(1000, {
				folder: 'Meta/Settings/plugins',
				cron: '* * * * *',
				enabled: false,
				catchUpOnResume: false,
			}),
		).rejects.toThrow('automation-invalid-update');
		const raw = { schemaVersion: 1, rules: [{ ...rule, folder: 'Meta/Settings' }], accountCooldowns: [] };
		plugin.settings.jiraAutomation = raw;
		expect(store.read()?.rules[0].folder).toBe('Meta/Settings');
		await store.remove(rule.id, 1);
		expect(store.read()?.rules).toEqual([]);
	});

	it('adds disabled defaults and merges updates without touching other settings', async () => {
		const { store, plugin } = setup();
		const rule = await store.add(1000);
		expect(rule).toMatchObject({
			enabled: false,
			folder: '',
			cron: '0 9 * * *',
			catchUpOnResume: false,
			revision: 1,
		});
		const changed = await store.edit(rule.id, 1, { folder: 'Tasks', enabled: true }, 2000, 'UTC');
		expect(changed.revision).toBe(2);
		expect(changed.state?.nextSlot.atUtc).toBeGreaterThan(2000);
		expect(plugin.settings.currentConnectionIndex).toBe(DEFAULT_SETTINGS.currentConnectionIndex);
		expect(plugin.settings.collapsedSections).toEqual(DEFAULT_SETTINGS.collapsedSections);
		await expect(store.edit(rule.id, 1, { folder: 'Other' }, 3000, 'UTC')).rejects.toThrow(
			'automation-rule-changed',
		);
	});

	it('persists claim and advances the cursor before exposing runnable work', async () => {
		const { store } = setup();
		const initial = await store.add(1000);
		const rule = await store.edit(initial.id, 1, { cron: '* * * * *', enabled: true }, 1000, 'UTC');
		const claim = await store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC');
		expect(claim.slotUtc).toBe(60000);
		const persisted = store.read()!.rules[0];
		expect(persisted.state!.lastClaim).toEqual(claim);
		expect(persisted.state!.nextSlot.atUtc).toBe(120000);
		await expect(store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC')).rejects.toThrow();
	});

	it('does not publish a claim if persistence fails', async () => {
		const { store, plugin } = setup();
		const initial = await store.add(1000);
		const rule = await store.edit(initial.id, 1, { cron: '* * * * *', enabled: true }, 1000, 'UTC');
		const before = structuredClone(store.read());
		plugin.saveSettings.mockRejectedValueOnce(new Error('disk'));
		await expect(store.claim(rule.id, rule.revision, 60000, 'scheduled', 'UTC')).rejects.toThrow('disk');
		expect(store.read()).toEqual(before);
	});

	it('keeps max account cooldown outside rule lifecycle and across restart', async () => {
		const { store, plugin } = setup();
		const scope = {
			connectionId: 'A',
			expectedBaseUrl: 'https://jira.example',
			expectedAccount: 'user',
			apiVersion: '2' as const,
		};
		const rule = await store.add(1000);
		await store.cooldown(scope, 100000);
		await store.cooldown(scope, 90000);
		await store.remove(rule.id, rule.revision);
		await store.add(2000);
		const restarted = new AutomationStore(plugin as any);
		expect(restarted.notBefore(scope)).toBe(100000);
		expect(restarted.notBefore({ ...scope, connectionId: 'B' })).toBe(0);
	});

	it('normalizes missing schema-1 cooldowns but never clears corrupt data', () => {
		expect(readAutomationStore({ schemaVersion: 1, rules: [] })?.accountCooldowns).toEqual([]);
		expect(
			readAutomationStore({ schemaVersion: 1, rules: [], accountCooldowns: [{ notBeforeUtc: -1 }] }),
		).toBeNull();
	});
});
