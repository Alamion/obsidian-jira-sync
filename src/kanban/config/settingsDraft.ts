import type { KanbanDefaultsV1, KanbanPresentationV2 } from '../../interfaces/kanban';
import { emptyBoardConfigV2, validatePresentationV2 } from './boardCodec';
import { setPresentationOverride, resetPresentationOverride } from './boardDraft';
import { resolveBoardSettings, type ResolvedBoardSettings } from './resolveSettings';

export class PresentationDraftV2 {
	constructor(
		private readonly owner: { presentation: Partial<KanbanPresentationV2> },
		readonly scope: 'global' | 'view',
		private readonly defaults?: KanbanDefaultsV1,
		private readonly nativeOrder: readonly string[] = [],
	) {
		validatePresentationV2(owner.presentation);
	}
	private resolve(presentation = this.owner.presentation): ResolvedBoardSettings {
		const config = emptyBoardConfigV2();
		if (this.scope === 'view') config.presentation = presentation;
		return resolveBoardSettings(
			config,
			this.scope === 'global' ? { schemaVersion: 1, presentation } : this.defaults,
			{ nativePropertyOrder: this.nativeOrder },
		);
	}
	effective(): KanbanPresentationV2 {
		return this.resolve().presentation;
	}
	source(key: keyof KanbanPresentationV2): ResolvedBoardSettings['sources'][keyof KanbanPresentationV2] {
		return this.resolve().sources[key];
	}
	overridden(key: keyof KanbanPresentationV2): boolean {
		return Object.prototype.hasOwnProperty.call(this.owner.presentation, key);
	}
	inherited<K extends keyof KanbanPresentationV2>(key: K): KanbanPresentationV2[K] {
		const presentation = { ...this.owner.presentation };
		delete presentation[key];
		return this.resolve(presentation).presentation[key];
	}
	set<K extends keyof KanbanPresentationV2>(key: K, value: KanbanPresentationV2[K]): void {
		this.owner.presentation = setPresentationOverride(this.owner, key, value).presentation;
	}
	reset(key: keyof KanbanPresentationV2): void {
		this.owner.presentation = resetPresentationOverride(this.owner, key).presentation;
	}
}
