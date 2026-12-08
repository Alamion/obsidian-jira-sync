import { Plugin } from 'obsidian';
import { open } from './ui';

declare global {
	interface Window {
		MappingProbe?: { open: typeof open };
		__mappingProbe?: ReturnType<typeof open>;
	}
}
export default class MappingAuthoringProbe extends Plugin {
	onload() {
		window.MappingProbe = { open };
		this.addCommand({
			id: 'open-mapping-prototype',
			name: 'Open mapping authoring prototype',
			callback: () => {
				window.__mappingProbe?.dispose();
				window.__mappingProbe = open(this.app, (this.app as any).plugins.plugins['jira-sync']);
			},
		});
		this.register(() => {
			window.__mappingProbe?.dispose();
			delete window.__mappingProbe;
			delete window.MappingProbe;
		});
	}
}
