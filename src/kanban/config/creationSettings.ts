import type { CardCreationSettingsV2, KanbanDefaultsV1 } from '../../interfaces/kanban';
import { validateCreationSettingsV2 } from './boardCodec';
import { DEFAULT_SETTINGS } from '../../settings/default';

export class CreationSettingsDraftV2 {
	constructor(
		private readonly owner: { creation?: Partial<CardCreationSettingsV2> },
		readonly scope: 'global' | 'view',
		private readonly defaults?: KanbanDefaultsV1,
		private readonly issuesFolder = DEFAULT_SETTINGS.global.issuesFolder,
		private readonly templatePath = DEFAULT_SETTINGS.global.templatePath,
	) {}
	effective(): CardCreationSettingsV2 {
		return {
			templatePath: this.templatePath,
			folder: this.issuesFolder || DEFAULT_SETTINGS.global.issuesFolder,
			...(this.scope === 'view' ? this.defaults?.creation : {}),
			...this.owner.creation,
		};
	}
	source(key: keyof CardCreationSettingsV2): 'view' | 'global' | 'built-in' {
		if (this.overridden(key)) return this.scope;
		return this.scope === 'view' && this.defaults?.creation?.[key] !== undefined ? 'global' : 'built-in';
	}
	overridden(key: keyof CardCreationSettingsV2): boolean {
		return this.owner.creation?.[key] !== undefined;
	}
	set(key: keyof CardCreationSettingsV2, value: string): void {
		const next = { ...this.owner.creation, [key]: value };
		validateCreationSettingsV2(next);
		this.owner.creation = next;
	}
	reset(key: keyof CardCreationSettingsV2): void {
		const next = { ...this.owner.creation };
		delete next[key];
		if (Object.keys(next).length) this.owner.creation = next;
		else delete this.owner.creation;
	}
}
