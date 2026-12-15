import type JiraPlugin from '../../main';
import type { RelatedSnapshotV1 } from '../../interfaces/relatedIssueMapping';
import { relatedConfigState } from '../../tools/relatedMappingConfig';
import { prepareRelatedIssues } from '../../sync/relatedIssueResolver';
import { MappingSampleController } from './sampleController';

export class RelatedSampleController {
	private generation = 0;
	private disposed = false;
	private value?: { snapshot: RelatedSnapshotV1; revision: number; config: string };
	status: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
	constructor(
		private plugin: JiraPlugin,
		private samples: MappingSampleController,
		private metadata: () => unknown,
	) {}
	get snapshot(): RelatedSnapshotV1 | undefined {
		if (
			this.value &&
			this.samples.state.status === 'ready' &&
			this.samples.state.sample?.sourceRevision === this.value.revision &&
			JSON.stringify(this.metadata()) === this.value.config
		)
			return this.value.snapshot;
		return undefined;
	}
	invalidate(): void {
		++this.generation;
		this.value = undefined;
		this.status = 'idle';
	}
	async fetch(): Promise<boolean> {
		this.invalidate();
		const generation = this.generation,
			config = JSON.stringify(this.metadata());
		const sampleGeneration = this.samples.state.generation;
		const metadata = relatedConfigState(this.metadata());
		if (metadata.state !== 'ready') {
			this.status = 'failed';
			return true;
		}
		this.status = 'loading';
		const current = () => {
			if (this.disposed || generation !== this.generation || JSON.stringify(this.metadata()) !== config)
				throw new Error('related-sample-stale');
		};
		try {
			const full = await this.samples.ensureFull(current);
			// Recapture the controller's own upgrade; external changes from this point invalidate.
			const revision = full.revision;
			const guard = () => {
				current();
				if (this.samples.state.status !== 'ready' || this.samples.state.sample?.sourceRevision !== revision)
					throw new Error('related-sample-stale');
			};
			const result = await prepareRelatedIssues(
				this.plugin,
				full.issue,
				{ record: metadata.config },
				full.context,
				{ current: guard },
			);
			guard();
			this.value = { snapshot: result.snapshots.record, revision, config };
			this.status = Object.values(result.snapshots.record.sources).some((s) => s.state === 'failed')
				? 'failed'
				: 'ready';
			return true;
		} catch {
			if (this.disposed || generation !== this.generation) return false;
			if (this.samples.state.generation !== sampleGeneration) {
				this.status = 'idle';
				return false;
			}
			this.status = 'failed';
			return true;
		}
	}
	dispose(): void {
		this.disposed = true;
		this.invalidate();
	}
}
