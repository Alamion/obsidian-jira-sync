import JiraPlugin from '../main';
import type { Vault } from 'obsidian';

/** Create missing vault parents, accepting folder races but never replacing a file. */
export async function ensureVaultFolder(vault: Vault, folderPath: string): Promise<void> {
	let current = '';
	for (const part of folderPath.split('/').filter(Boolean)) {
		if (part === '.' || part === '..' || part.includes('\\')) throw new Error('creation-folder-missing');
		current = current ? `${current}/${part}` : part;
		if (vault.getFolderByPath(current)) continue;
		if (vault.getAbstractFileByPath(current)) throw new Error('creation-path-exists');
		try {
			await vault.createFolder(current);
		} catch (error) {
			if (!vault.getFolderByPath(current)) throw error;
		}
	}
}

/**
 * Ensure the issues folder exists
 */
export async function ensureIssuesFolder(plugin: JiraPlugin): Promise<void> {
	const folderPath = plugin.settings.global.issuesFolder;
	await ensureVaultFolder(plugin.app.vault, folderPath);
}

/**
 * Capitalize the first letter of a string
 * @param str The string to capitalize
 * @returns The capitalized string
 */
export function capitalizeFirstLetter(str: string): string {
	return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
}
