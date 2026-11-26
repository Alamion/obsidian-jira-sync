import type JiraPlugin from '../../main';
import type { LocalStagePropertyRegistryV1, LocalStageRegistryStateV2 } from '../../interfaces/kanban';
import { readLocalStageRegistry } from './settingsState';

/** Store changes are private to ownership operations; failed saves never publish new permissions. */
export class LocalStageRegistry {
	constructor(private readonly plugin: JiraPlugin) {}
	read(): LocalStageRegistryStateV2 {
		return readLocalStageRegistry(
			this.plugin.settings.localStageProperties,
			Object.prototype.hasOwnProperty.call(this.plugin.settings, 'localStageProperties'),
		);
	}
	async change(update: (registry: LocalStagePropertyRegistryV1) => void): Promise<void> {
		await this.plugin.saveSettings((settings) => {
			const state = readLocalStageRegistry(
				settings.localStageProperties,
				Object.prototype.hasOwnProperty.call(settings, 'localStageProperties'),
			);
			if (state.kind !== 'ready') throw new Error(state.reason);
			update(state.registry);
			if (readLocalStageRegistry(state.registry, true).kind !== 'ready')
				throw new Error('invalid-local-stage-registry');
			return { localStageProperties: state.registry };
		});
	}
}
