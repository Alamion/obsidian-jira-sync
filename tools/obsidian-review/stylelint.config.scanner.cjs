// Snapshot of SCANNER_STYLELINT_CONFIG from
// obsidianmd/obsidian-workflows@8167caed39664214d82c86fdfa32e06d8d55f61d (MIT).
// Regenerate only together with tools/obsidian-review/UPSTREAM.md and the contract tests.
module.exports = {
	"plugins": [
		"stylelint-no-unsupported-browser-features"
	],
	"ignoreDisables": true,
	"ignoreFiles": [
		"node_modules",
		"dist",
		"build",
		"pkg",
		"test-vault",
		".obsidian",
		"**/.obsidian/**",
		"esbuild.config.mjs",
		"version-bump.mjs",
		"**/*.test.*",
		"**/*.tests.*",
		"**/*.spec.*",
		"**/*.specs.*",
		"**/test/**",
		"**/tests/**",
		"**/__tests__/**",
		"**/mocks/**",
		"**/__mocks__/**",
		"**/*.cjs",
		"**/*.mjs",
		"**/*.cts",
		"**/*.mts",
		"**/vite*",
		"**/scripts/**",
		"**/docs/**",
		"**/i18n/**",
		"**/i18next/**",
		"**/locale/**",
		"**/locales/**",
		"**/translations/**",
		"**/l10n/**",
		".pnpm-store",
		"**/*.spec.ts",
		"**/testUtils**",
		"automation/**",
		"e2e-tests/**"
	],
	"rules": {
		"function-url-scheme-disallowed-list": [
			[
				"http",
				"https",
				"file"
			],
			{
				"severity": "error",
				"message": "External URLs are not allowed in themes. To embed images & fonts encode them as base64 <https://docs.obsidian.md/Themes/App+themes/Embed+fonts+and+images+in+your+theme>"
			}
		],
		"function-url-scheme-allowed-list": [
			"data"
		],
		"declaration-no-important": [
			true,
			{
				"severity": "warning",
				"message": "Avoid !important \u2014 override styles by increasing selector specificity or using CSS variables instead."
			}
		],
		"color-named": [
			"never",
			{
				"severity": "warning",
				"message": "Use hex colors or Obsidian CSS variables instead of named colors to ensure proper light/dark theme support. <https://docs.obsidian.md/Reference/CSS+variables/CSS+variables>"
			}
		],
		"custom-property-no-missing-var-function": null,
		"no-duplicate-selectors": null,
		"no-duplicate-at-import-rules": null,
		"declaration-block-no-duplicate-properties": [
			true,
			{
				"severity": "warning"
			}
		],
		"shorthand-property-no-redundant-values": null,
		"plugin/no-unsupported-browser-features": [
			true,
			{
				"severity": "warning",
				"browsers": [
					"electron >= 39"
				],
				"ignore": [
					"css-nesting",
					"css-cascade-layers"
				]
			}
		],
		"selector-pseudo-class-disallowed-list": [
			[
				"has"
			],
			{
				"severity": "warning",
				"message": "Avoid :has() \u2014 it can cause significant performance issues due to broad selector invalidation."
			}
		],
		"selector-pseudo-class-no-unknown": [
			true,
			{
				"ignorePseudoClasses": [
					"global",
					"local"
				],
				"severity": "warning"
			}
		],
		"selector-pseudo-element-no-unknown": [
			true,
			{
				"severity": "warning"
			}
		],
		"selector-type-no-unknown": [
			true,
			{
				"ignoreTypes": [],
				"severity": "warning"
			}
		],
		"at-rule-no-unknown": [
			true,
			{
				"ignoreAtRules": [
					"layer",
					"property",
					"container"
				],
				"severity": "warning"
			}
		],
		"unit-no-unknown": [
			true,
			{
				"severity": "warning"
			}
		],
		"property-disallowed-list": [
			[
				"all"
			],
			{
				"severity": "warning"
			}
		]
	}
};
