import type JiraPlugin from '../main';
import { AutomationStore, automationPolicy } from './automationStore';
import { AutomationScheduler } from './scheduler';
import { FolderRefresh } from './folderRefresh';

export class AutomationRuntime {
	readonly store: AutomationStore;
	readonly scheduler: AutomationScheduler;
	private disposed = false;
	private started = false;
	constructor(private readonly plugin: JiraPlugin) {
		this.store = new AutomationStore(plugin);
		const runner = new FolderRefresh(plugin, this.store);
		this.scheduler = new AutomationScheduler(this.store, (rule, claim, active) =>
			runner.run(rule, claim, active, (progress) => {
				this.scheduler.progress = progress;
			}),
		);
		plugin.register(() => {
			this.disposed = true;
			this.scheduler.dispose();
		});
	}
	async start(): Promise<void> {
		if (this.started || this.disposed) return;
		this.started = true;
		await this.plugin.kanbanRuntime.creations.ready;
		if (this.disposed) return;
		const tick = (): void => {
			void this.scheduler.evaluate();
		};
		this.plugin.registerInterval(window.setInterval(tick, automationPolicy.tickMs));
		this.plugin.registerDomEvent(window, 'focus', tick);
		this.plugin.registerDomEvent(document, 'visibilitychange', tick);
		tick();
	}
}
