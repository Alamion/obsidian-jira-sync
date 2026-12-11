import { Notice, Setting } from 'obsidian';
import { SettingsComponent, SettingsComponentProps } from '../../interfaces/settingsTypes';
import { validateSettings } from '../../api';
import type { JiraIssue } from '../../interfaces';
import { MappingSampleController } from '../mappings/sampleController';
import { sampleFailureMessage } from '../mappings/sampleFailure';
import { renameExistingIssueFiles } from '../../file_operations/getIssue';
import { ConfirmModal } from '../../modals/ConfirmModal';
import debounce from 'lodash/debounce';
import { JsonInspector } from '../inspection/JsonInspector';
import { useTranslations } from '../../localization/translator';
import { setupArrayTextSetting } from '../tools/setupArrayTextString';

const t = useTranslations('settings.fetch_issue').t;
export class FetchIssueComponent implements SettingsComponent {
	private props: SettingsComponentProps;
	private issueDataContainer: HTMLElement | null = null;
	private inspector?: JsonInspector;
	private debouncedFetch: ReturnType<typeof debounce>;
	private currentIssueKey: string = '';
	private unsubscribe?: () => void;
	readonly sampleController: MappingSampleController;

	constructor(props: SettingsComponentProps, sampleController?: MappingSampleController) {
		this.props = props;
		this.sampleController = sampleController ?? new MappingSampleController(props.plugin);
		props.plugin.register(() => {
			this.hide();
			if (!sampleController) this.sampleController.dispose();
		});
		this.debouncedFetch = debounce((read: () => Promise<void>) => {
			void read();
		}, 500);
	}

	render(containerEl: HTMLElement): void {
		const { plugin } = this.props;
		this.unsubscribe?.();
		this.inspector?.destroy();

		const filenameTemplateSetting = new Setting(containerEl)
			.setName(t('filenameTemplate.name'))
			.setDesc(t('filenameTemplate.desc'));

		filenameTemplateSetting.addText((text) => {
			text.setPlaceholder(t('filenameTemplate.placeholder'))
				.setValue(plugin.settings.fetchIssue.filenameTemplate || '')
				.onChange(async (value) => {
					plugin.settings.fetchIssue.filenameTemplate = value;
					await plugin.saveSettings();
				});
		});

		filenameTemplateSetting.addButton((btn) =>
			btn.setButtonText(t('rename_files')).onClick(async () => {
				if (!validateSettings(plugin)) return;

				const cacheSize = plugin.getAllIssueKeysMap().size;
				if (cacheSize === 0) {
					new Notice(t('no_files_to_rename'));
					return;
				}

				new ConfirmModal(
					plugin.app,
					t('rename_confirm', { count: cacheSize.toString() }),
					() => {
						void renameExistingIssueFiles(plugin)
							.then((result) => {
								if (result.renamed > 0) {
									new Notice(t('rename_success', { count: result.renamed.toString() }));
								}
								if (result.errors.length > 0) {
									new Notice(
										t('rename_errors', { count: result.errors.length.toString() }) +
											': ' +
											result.errors.slice(0, 3).join(', '),
									);
								}
								if (result.renamed === 0 && result.errors.length === 0) {
									new Notice(t('rename_no_changes'));
								}
							})
							.catch(() => new Notice(useTranslations('settings.common').t('operation_failed')));
					},
					() => {},
				).open();
			}),
		);

		const link =
			plugin.getCurrentConnection()?.apiVersion === '3'
				? 'https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/#api-rest-api-3-search-jql-post'
				: 'https://developer.atlassian.com/cloud/jira/platform/rest/v2/api-group-issue-search/#api-rest-api-2-search-jql-post';

		const securityNote = containerEl.createEl('p');
		securityNote.createEl('strong', {
			text: t('note.desc0'),
		});
		securityNote.createSpan({
			text: t('note.desc1'),
		});
		securityNote.createEl('br');
		securityNote.createEl('br');
		securityNote.createSpan({
			text: t('note.desc2'),
		});
		securityNote.createEl('a', {
			text: t('note.link_label'),
			href: link,
			cls: 'external-link',
		});
		securityNote.createSpan({
			text: t('note.desc3'),
		});

		new Setting(containerEl)
			.setName(t('fields.name'))
			.setDesc(t('fields.desc'))
			.addText((text) => {
				text.setPlaceholder(t('fields.def'));
				setupArrayTextSetting(text, plugin.settings.fetchIssue.fields, async (array) => {
					plugin.settings.fetchIssue.fields = array;
					this.rerenderIssueData();
					await plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName(t('expand.name'))
			.setDesc(t('expand.desc'))
			.addText((text) => {
				text.setPlaceholder(t('expand.def'));
				setupArrayTextSetting(text, plugin.settings.fetchIssue.expand, async (array) => {
					plugin.settings.fetchIssue.expand = array;
					this.rerenderIssueData();
					await plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName(t('key.name'))
			.setDesc(t('key.desc'))
			.addText((text) =>
				text
					.setPlaceholder('PROJ-123')
					.setValue(this.currentIssueKey)
					.onChange((value) => {
						this.currentIssueKey = value;
						this.rerenderIssueData();
					}),
			);

		this.issueDataContainer = containerEl.createDiv({
			cls: 'jira-raw-issue-container',
		});
		this.inspector = new JsonInspector(this.issueDataContainer, this.props.app);
		this.unsubscribe = this.sampleController.subscribe(() => {
			const state = this.sampleController.state;
			if (state.status === 'ready') this.displayIssueData(state.sample!.issue);
			else this.clearIssueData();
		});
		const issue = this.sampleController.currentIssue;
		if (issue) this.displayIssueData(issue);
	}

	private rerenderIssueData() {
		this.sampleController.invalidate();
		if (this.currentIssueKey) {
			const read = this.sampleController.prepare(this.currentIssueKey);
			const generation = this.sampleController.state.generation;
			this.debouncedFetch(async () => {
				await read();
				const state = this.sampleController.state;
				if (state.generation === generation && state.status === 'error') new Notice(sampleFailureMessage(state));
			});
		} else {
			this.debouncedFetch.cancel();
			this.sampleController.clear();
			this.clearIssueData();
		}
	}

	private displayIssueData(issueData: JiraIssue): void {
		if (!this.issueDataContainer) return;

		this.inspector?.setValue(issueData);
	}

	private clearIssueData(): void {
		if (this.issueDataContainer) {
			this.inspector?.clear();
		}
	}

	hide(): void {
		this.unsubscribe?.();
		this.unsubscribe = undefined;
		this.sampleController.invalidate();
		this.clearIssueData();
		this.inspector?.destroy();
		this.inspector = undefined;
		this.issueDataContainer = null;
		this.debouncedFetch.cancel();
	}
}
