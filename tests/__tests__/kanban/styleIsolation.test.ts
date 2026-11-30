// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildSync } from 'esbuild';
import { readFileSync, readdirSync } from 'node:fs';

describe('distributed stylesheet contract', () => {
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
		expect(css).toContain(':where(.jira-raw-issue-container) .hljs');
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
			// Registered JSON grammar, Jira/permission state composition.
			'hljs-attr',
			'hljs-string',
			'hljs-number',
			'hljs-literal',
			'hljs-keyword',
			'hljs-punctuation',
			'status-new',
			'status-indeterminate',
			'status-done',
			'is-checking',
			'is-blocked',
			'is-allowed',
			// Obsidian/CodeMirror native DOM.
			'setting-item-heading',
			'setting-item-info',
			'setting-item-control',
			'setting-item-name',
			'search-input-container',
			'modal-header',
			'cm-inline-code',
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
