// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function source(path: string): ts.SourceFile {
	return ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
}
function nodes<T extends ts.Node>(root: ts.Node, guard: (node: ts.Node) => node is T): T[] {
	const found: T[] = [];
	const visit = (node: ts.Node): void => {
		if (guard(node)) found.push(node);
		ts.forEachChild(node, visit);
	};
	visit(root);
	return found;
}
function constructors(path: string, name: string): ts.NewExpression[] {
	return nodes(source(path), ts.isNewExpression).filter((node) => node.expression.getText() === name);
}

describe('shared settings composition boundaries', () => {
	it('uses native hide/show for the board-settings uncertain-save recovery action', () => {
		const modal = readFileSync('src/kanban/settings/BoardSettingsModal.ts', 'utf8');
		expect(modal).toMatch(/refresh\.hidden = true;\s*refresh\.hide\(\);/);
		expect(modal).toMatch(/refresh\.hidden = false;\s*refresh\.show\(\);/);
	});
	it('reveals the existing Refresh action after uncertain global persistence', () => {
		const component = readFileSync('src/settings/components/KanbanSettingsComponent.ts', 'utf8');
		expect(component).toMatch(/refresh\.settingEl\.hidden = false;\s*refresh\.settingEl\.show\(\);/);
	});
	it('places the Kanban section after the existing plugin sections', () => {
		const sections = constructors('src/settings/JiraSettingTab.ts', 'CollapsibleSection');
		expect(sections.map((section) => section.arguments?.[2].getText())).toEqual([
			'this.connectionSettings',
			'this.generalSettings',
			'this.fieldMappingsSettings',
			'this.fetchIssue',
			'this.timekeepSettings',
			'this.kanbanSettings',
			'this.automationSettings',
		]);
	});
	it('composes the same presentation/layout editors instead of separate global and view forms', () => {
		for (const path of [
			'src/settings/components/KanbanSettingsComponent.ts',
			'src/kanban/settings/BoardSettingsModal.ts',
		]) {
			expect(constructors(path, 'SettingsEditor')).toHaveLength(1);
			expect(constructors(path, 'CardLayoutEditor')).toHaveLength(0);
		}
		expect(constructors('src/kanban/settings/SettingsEditor.ts', 'CardLayoutEditor')).toHaveLength(1);
		for (const path of ['src/kanban/settings/SettingsEditor.ts', 'src/kanban/settings/ColumnAppearanceEditor.ts']) {
			const calls = nodes(source(path), ts.isCallExpression).filter(
				(node) => node.expression.getText() === 'addWidthControl',
			);
			expect(calls).toHaveLength(1);
		}
	});
	it('does not pass redundant effective/inherited presentation snapshots to the view editor', () => {
		const context = nodes(source('src/kanban/settings/BoardSettingsModal.ts'), ts.isInterfaceDeclaration).find(
			(node) => node.name.text === 'BoardSettingsContextV2',
		)!;
		expect(context.members.map((member) => member.name?.getText())).not.toContain('presentation');
		const layout = context.members.find((member) => member.name?.getText() === 'layout') as ts.PropertySignature;
		expect(ts.isTypeLiteralNode(layout.type!)).toBe(true);
		expect((layout.type as ts.TypeLiteralNode).members.map((member) => member.name?.getText())).toEqual([
			'properties',
			'sample',
			'propertyKinds',
		]);
		const kinds = (layout.type as ts.TypeLiteralNode).members.find(
			(member) => member.name?.getText() === 'propertyKinds',
		) as ts.PropertySignature;
		expect(kinds.type?.getText()).toBe('ReadonlyMap<string, NativeFieldKind>');
		const primitiveKind = nodes(source('src/kanban/fieldPresentation.ts'), ts.isTypeAliasDeclaration).find(
			(node) => node.name.text === 'NativeFieldKind',
		)!;
		expect(primitiveKind.type.getText()).toBe("'text' | 'tags' | 'date'");
		expect(constructors('src/kanban/settings/CardLayoutEditor.ts', 'NullValue')).toHaveLength(0);
		expect(readFileSync('src/kanban/settings/CardLayoutEditor.ts', 'utf8')).toContain('NullValue.value');
	});
});
