// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildSync } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';

describe('distributed stylesheet contract', () => {
	it('bounds global layout rows and preview without adding another scroller to board modals', () => {
		const css = readFileSync('src/styles/kanban/card-layout-editor.css', 'utf8');
		expect(css).toMatch(
			/\.jira-kanban-global-settings :is\(\.jira-kanban-layout-rows, \.jira-kanban-layout-preview\)\s*\{[^}]*max-height:\s*min\(28rem, 50vh\);[^}]*overflow-y:\s*auto/s,
		);
		expect(css).not.toMatch(/^\s*\.jira-kanban-layout-rows\s*\{/m);
	});
	it('keeps section-chevron state and folder rule inventory with the shared settings owner', () => {
		const css = readFileSync('src/styles/settings.css', 'utf8');
		const report = readFileSync('src/styles/timekeep-report.css', 'utf8');
		expect(css).toContain(".jira-collapsible-header[aria-expanded='false'] > .jira-collapse-icon");
		expect(css).toMatch(/\.jira-collapse-icon\s*\{[^}]*transition:\s*transform 0\.2s ease/s);
		expect(css).toMatch(
			/\.jira-automation-rule-list\s*\{[^}]*max-height:\s*min\(28rem, 50vh\);[^}]*overflow-y:\s*auto/s,
		);
		expect(report).not.toMatch(/^\s*\.jira-collapse-icon\s*\{/m);
		expect(report).toContain('.timekeep-group-card:not([open]) .jira-collapse-icon');
	});
	it('bounds the Timekeep report once and keeps expansion native, without truncating entries', () => {
		const css = readFileSync('src/styles/timekeep-report.css', 'utf8');
		const renderer = readFileSync('src/settings/components/TimekeepSettingsComponent.ts', 'utf8');
		expect(css).toMatch(/\.all-periods-display\s*\{[^}]*max-height:\s*min\(28rem, 50vh\);[^}]*overflow-y:\s*auto/s);
		expect(css).toContain('@container jira-sync-settings (max-width: 600px)');
		expect(css).not.toContain('max-height: fit-content');
		expect(css).not.toContain('text-overflow: ellipsis');
		expect(renderer).toContain("createEl('details', { cls: 'timekeep-group-card' })");
		expect(renderer).toContain("createEl('summary', { cls: 'timekeep-group-header' })");
	});
	it('bundles sources into one lowered stylesheet, including independent dialogs and portals', () => {
		const result = buildSync({
			entryPoints: ['src/styles/index.css'],
			bundle: true,
			write: false,
			target: ['chrome95', 'safari15'],
			supported: { nesting: false },
		});
		const css = result.outputFiles[0].text;
		expect(css).not.toContain('@import');
		expect(css).toContain(':where(.jira-sync-settings) .mod-warning');
		expect(css).toContain('.jira-json-inspector .jira-json-key');
		expect(css).toContain('.jira-json-document .cm-searchMatch-selected');
		expect(css).toContain('jira-sync-timekeep-fade-in');
		expect(css).toContain('jira-sync-jql-pulse');
		expect(css).toContain('prefers-reduced-motion');
		expect(css).not.toMatch(/(?:^|})\s*\.is-editor-dragging\s*\{/m);
		expect(css).toContain('.jira-kanban-drag-ghost');
		expect(css).toContain('.jira-kanban-status-refresh-modal');
	});
	it('routes every CSS module to a documented owner, without old monoliths or retired selectors', () => {
		const index = readFileSync('src/styles/index.css', 'utf8');
		const owners = readFileSync('src/styles/README.md', 'utf8');
		const imports = [...index.matchAll(/@import '\.\/([^']+)';/g)].map((match) => match[1]);
		expect(new Set(imports).size).toBe(imports.length);
		for (const path of imports) {
			expect(owners).toContain('`' + path + '`');
			const css = readFileSync('src/styles/' + path, 'utf8');
			expect(css).not.toMatch(
				/suggest-select-|test-mappings-header|timekeep-issue-name|\.jira-kanban-create\s|add-test-mapping-btn|jql-preview-total-icon|jira-kanban-layout-palette|jira-kanban-layout-keyboard|jira-kanban-local-grip/,
			);
		}
		expect(index).not.toMatch(/legacy\.css|presentation\.css|accessibility\.css/);
	});
	it('does not inject whole-stylesheet copies per view or settings instance', () => {
		for (const path of ['src/kanban/V2BoardSurface.ts', 'src/settings/components/KanbanSettingsComponent.ts'])
			expect(readFileSync(path, 'utf8')).not.toMatch(/createElement\(['"]style['"]\)|cardLayoutStyles/);
	});
	it('requires explicit provenance for classes not emitted literally by product code', () => {
		const source = readdirSync('src', { recursive: true })
			.filter((path) => path.endsWith('.ts'))
			.map((path) => readFileSync('src/' + path, 'utf8'))
			.join('\n');
		const injected = new Set([
			// Jira/permission state composition.
			'status-new',
			'status-indeterminate',
			'status-done',
			'is-checking',
			'is-blocked',
			'is-allowed',
			// Obsidian/CodeMirror native DOM.
			'is-mobile', // Obsidian body marker, verified on the physical Android host.
			'setting-item-heading',
			'setting-item-info',
			'setting-item-control',
			'setting-item-name',
			'search-input-container',
			'modal-header',
			'modal-header-button', // Obsidian mobile modal action, positioned by the host.
			'modal-content',
			'modal-title',
			'cm-inline-code',
			'cm-editor',
			'cm-scroller',
			'cm-content',
			'cm-cursor',
			'cm-focused',
			'cm-selectionBackground',
			'cm-gutters',
			'cm-panels',
			'cm-searchMatch',
			'cm-searchMatch-selected',
			'cm-tooltip-autocomplete',
			'cm-completionLabel',
			'cm-completionDetail',
		]);
		const orphaned = new Set<string>();
		for (const path of readdirSync('src/styles', { recursive: true }).filter((path) => path.endsWith('.css'))) {
			const css = readFileSync('src/styles/' + path, 'utf8')
				.replace(/\/\*[\s\S]*?\*\//g, '')
				.replace(/@import[^;]+;/g, '');
			for (const [, name] of css.matchAll(/\.([a-zA-Z_][\w-]*)/g))
				if (!source.includes(name) && !injected.has(name)) orphaned.add(name);
		}
		expect([...orphaned].sort()).toEqual([]);
	});
});
