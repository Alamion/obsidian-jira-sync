import { Setting } from 'obsidian';
import { relatedConfigState, relatedPolicy, validRelatedAlias } from '../../tools/relatedMappingConfig';
import type { RelatedMappingConfigV1 } from '../../interfaces/relatedIssueMapping';
import type { MappingRecord } from './mappingRecords';

/** Native source drafts only; persistence, sample authority and requests stay with the modal. */
export class RelatedSourcesEditor {
	private draft?: RelatedMappingConfigV1;
	private expanded = new WeakMap<object, boolean>();
	private static sequence = 0;
	private id = `related-types-${++RelatedSourcesEditor.sequence}`;
	constructor(
		private parent: HTMLElement,
		private record: MappingRecord,
		private t: (key: string, params?: Record<string, string>) => string,
		private changed: () => void,
		private sample: () => unknown = () => undefined,
	) {
		this.render();
	}
	refresh(record: MappingRecord): void {
		this.record = record;
		this.draft = undefined;
		this.render();
	}
	refreshSample(): void {
		const names = sampleLinkTypeNames(this.sample());
		for (const list of this.parent.querySelectorAll('datalist')) {
			const signature = JSON.stringify(names);
			if (list.dataset.signature === signature) continue;
			list.dataset.signature = signature;
			list.replaceChildren(
				...names.map((name) => {
					const option = list.ownerDocument.createElement('option');
					option.value = name;
					return option;
				}),
			);
		}
	}
	private render(): void {
		this.parent.empty();
		const state = relatedConfigState(this.record.related);
		new Setting(this.parent)
			.setName(this.t('related_sources'))
			.setDesc(this.t('related_hint'))
			.addToggle((toggle) => {
				toggle.setValue(state.state !== 'legacy').onChange((enabled) => {
					if (enabled)
						this.record.related = {
							schemaVersion: 1,
							sources: [
								{
									alias: 'source',
									selector: { kind: 'link', typeName: 'Relates', direction: 'outward' },
								},
							],
						};
					else delete this.record.related;
					this.changed();
					this.render();
					this.parent.querySelector<HTMLElement>('[data-mapping="related-enabled"]')?.focus();
				});
				toggle.toggleEl.dataset.mapping = 'related-enabled';
			});
		if (state.state === 'legacy') return;
		const config =
			this.draft && this.record.related === this.draft
				? this.draft
				: state.state === 'ready'
					? state.config
					: undefined;
		if (!config) {
			this.parent.createEl('p', { cls: 'setting-item-description', text: this.t('mapping-invalid-related') });
			return;
		}
		this.draft = config;
		const usageUpdates: Array<() => void> = [];
		const update = () => {
			this.record.related = config;
			usageUpdates.forEach((fn) => fn());
			this.changed();
		};
		for (const [index, source] of config.sources.entries()) {
			const multiple = config.sources.length > 1;
			const section = multiple
				? this.parent.createEl('details', { cls: 'mapping-authoring-context mapping-authoring-spoiler' })
				: this.parent.createDiv('mapping-authoring-context');
			const summaryText = () =>
				`${source.alias || this.t('related_alias')} — ${this.t(`related_kind_${source.selector.kind}`)}`;
			const summary = multiple ? section.createEl('summary', { text: summaryText() }) : undefined;
			let aliasSetting: Setting | undefined, typeSetting: Setting | undefined;
			let aliasInput: HTMLInputElement | undefined, typeInput: HTMLInputElement | undefined;
			if (multiple) {
				(section as HTMLDetailsElement).open = this.expanded.get(source) ?? true;
				section.addEventListener('toggle', () =>
					this.expanded.set(source, (section as HTMLDetailsElement).open),
				);
			}
			section.dataset.relatedIndex = String(index);
			if (config.sources.length > 1) {
				aliasSetting = new Setting(section)
					.setName(this.t('related_alias'))
					.setDesc(this.t('related_alias_hint'))
					.addText((text) => {
						aliasInput = text.inputEl;
						text.setValue(source.alias).onChange((value) => {
							source.alias = value;
							summary?.setText(summaryText());
							update();
						});
						text.inputEl.dataset.mapping = 'related-alias';
						text.inputEl.setAttribute('aria-label', this.t('related_alias'));
					});
			}
			new Setting(section).setName(this.t('related_kind')).addDropdown((dropdown) => {
				for (const kind of ['link', 'parent', 'subtasks'] as const)
					dropdown.addOption(kind, this.t(`related_kind_${kind}`));
				dropdown.setValue(source.selector.kind).onChange((value) => {
					source.selector =
						value === 'parent' || value === 'subtasks'
							? { kind: value }
							: { kind: 'link', typeName: 'Relates', direction: 'outward' };
					update();
					this.render();
					this.parent
						.querySelector<HTMLElement>(`[data-related-index="${index}"] [data-mapping="related-kind"]`)
						?.focus();
				});
				dropdown.selectEl.dataset.mapping = 'related-kind';
				dropdown.selectEl.setAttribute('aria-label', this.t('related_kind'));
			});
			const selector = source.selector;
			if (selector.kind === 'link') {
				const list = section.createEl('datalist');
				list.id = `${this.id}-${index}`;
				typeSetting = new Setting(section)
					.setName(this.t('related_type'))
					.setDesc(this.t('related_type_hint'))
					.addText((text) => {
						typeInput = text.inputEl;
						text.setValue(selector.typeName).onChange((value) => {
							selector.typeName = value;
							update();
						});
						text.inputEl.dataset.mapping = 'related-type';
						text.inputEl.setAttribute('aria-label', this.t('related_type'));
						text.inputEl.setAttribute('list', list.id);
					});
				new Setting(section).setName(this.t('related_direction')).addDropdown((dropdown) => {
					dropdown
						.addOption('outward', this.t('related_outward'))
						.addOption('inward', this.t('related_inward'))
						.setValue(selector.direction)
						.onChange((value) => {
							selector.direction = value === 'inward' ? 'inward' : 'outward';
							update();
						});
					dropdown.selectEl.dataset.mapping = 'related-direction';
					dropdown.selectEl.setAttribute('aria-label', this.t('related_direction'));
				});
			}
			const one = new Setting(section).setName(this.t('related_one'));
			one.settingEl.dataset.mapping = 'related-one-help';
			const all = new Setting(section).setName(this.t('related_all'));
			all.settingEl.dataset.mapping = 'related-all-help';
			const usage = () => {
				const valid = relatedConfigState(config).state === 'ready';
				const alias = config.sources.length === 1 ? '' : JSON.stringify(source.alias);
				const aliasError = !validRelatedAlias(source.alias)
					? this.t('related_alias_invalid')
					: config.sources.filter((other) => other.alias === source.alias).length > 1
						? this.t('related_alias_duplicate')
						: '';
				const typeError =
					source.selector.kind === 'link' &&
					(!source.selector.typeName.trim() || source.selector.typeName.length > 128)
						? this.t('related_type_invalid')
						: '';
				aliasSetting?.setDesc(aliasError || this.t('related_alias_hint'));
				aliasSetting?.descEl.classList.toggle('mapping-authoring-problem', !!aliasError);
				aliasInput?.setAttribute('aria-invalid', String(!!aliasError));
				typeSetting?.setDesc(typeError || this.t('related_type_hint'));
				typeSetting?.descEl.classList.toggle('mapping-authoring-problem', !!typeError);
				typeInput?.setAttribute('aria-invalid', String(!!typeError));
				one.setDesc(
					valid
						? this.t('related_one_hint', {
								expression: `related.one(${alias})?.fields.summary`,
								predicate: `related.one(${alias ? alias + ', ' : ''}item => item.fields.issuetype?.name === "Task")`,
							})
						: this.t('mapping-invalid-related'),
				);
				all.setDesc(
					valid
						? this.t('related_all_hint', { expression: `related.all(${alias}).map(item => item.key)` })
						: this.t('mapping-invalid-related'),
				);
			};
			usageUpdates.push(usage);
			usage();
			if (config.sources.length > 1)
				new Setting(section).addButton((button) => {
					button.setButtonText(this.t('related_remove')).onClick(() => {
						config.sources.splice(index, 1);
						update();
						this.render();
						this.parent
							.querySelector<HTMLElement>(
								`[data-related-index="${Math.min(index, config.sources.length - 1)}"] [data-mapping="related-kind"]`,
							)
							?.focus();
					});
					button.buttonEl.dataset.mapping = 'related-remove';
				});
		}
		new Setting(this.parent).addButton((button) => {
			button
				.setButtonText(this.t('related_add'))
				.setDisabled(config.sources.length >= relatedPolicy.sources)
				.onClick(() => {
					if (config.sources.length >= relatedPolicy.sources) return;
					let number = 2;
					while (config.sources.some((source) => source.alias === `source${number}`)) number++;
					config.sources.push({
						alias: `source${number}`,
						selector: { kind: 'link', typeName: 'Relates', direction: 'outward' },
					});
					update();
					this.render();
					this.parent
						.querySelector<HTMLElement>(
							`[data-related-index="${config.sources.length - 1}"] [data-mapping="related-alias"]`,
						)
						?.focus();
				});
			button.buttonEl.dataset.mapping = 'related-add';
		});
		this.refreshSample();
	}
}

/** Suggestions use only own plain sample data, never a schema crawl or accessor invocation. */
export function sampleLinkTypeNames(sample: unknown): string[] {
	const own = (value: unknown, key: string) =>
		value && typeof value === 'object' ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
	const links = own(own(sample, 'fields'), 'issuelinks');
	if (!Array.isArray(links)) return [];
	const names = new Set<string>();
	for (let i = 0; i < Math.min(links.length, relatedPolicy.relations); i++) {
		const name = own(own(own(links, String(i)), 'type'), 'name');
		if (typeof name === 'string' && name.length <= 128 && name.trim()) names.add(name);
	}
	return [...names].sort();
}
