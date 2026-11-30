#!/usr/bin/env node
/**
 * Enables community plugins in a fresh isolated Obsidian vault without
 * clicking the "Trust author" modal.
 *
 * Obsidian stores restricted-mode state in localStorage under
 * `enable-plugin-<appId>`. Setting it to "true" and reloading the page
 * is equivalent to the "Trust author and enable plugins" button.
 */

import { connect, delay } from './cdp-client.mjs';

const PORT = process.env.CDP_PORT || '9223';

async function main() {
	let client = await connect(PORT);
	await client.waitFor(
		'app && app.appId && app.workspace?.layoutReady && app.plugins && app.plugins.isEnabled',
		60000,
	);

	const appId = await client.evaluate('app.appId');
	const enabled = await client.evaluate('app.plugins.isEnabled()');
	if (enabled) {
		// A trusted vault may still be loading its plugins. Reloading here both
		// distorts startup timings and interrupts the very lifecycle being tested.
		await client.waitFor(`Boolean(app.plugins.plugins['jira-sync'])`, 30000);
		console.log(`plugins already enabled (appId=${appId})`);
		client.close();
		return;
	}

	await client.evaluate(`localStorage.setItem(${JSON.stringify(`enable-plugin-${appId}`)}, 'true')`);
	console.log(`set enable-plugin-${appId}=true; reloading`);
	await client.send('Page.reload');
	client.close();

	await delay(5000);
	client = await connect(PORT);
	await client.waitFor(`app.plugins.isEnabled() && Boolean(app.plugins.plugins['jira-sync'])`, 30000);
	console.log('plugins enabled and jira-sync loaded');
	client.close();
}

main().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
