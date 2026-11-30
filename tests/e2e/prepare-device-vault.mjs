#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const artifactNames = ['main.js', 'manifest.json', 'styles.css'];
const statuses = ['To Do', 'In Progress', 'Done'];
const fakeConnections = ['2', '3'].map((apiVersion) => ({
	connectionId: `mobile-smoke-v${apiVersion}`,
	name: `FAKE offline Jira v${apiVersion}`,
	jiraUrl: `https://jira-mobile-smoke.invalid/v${apiVersion}`,
	apiVersion,
	authMethod: apiVersion === '2' ? 'bearer' : 'basic',
	apiToken: '',
	username: '',
	email: '',
	password: '',
	sessionCookie: '',
	jqlPresets: [],
	lastJqlQuery: '',
}));
const cards = [
	{ key: 'MOB-1', filename: 'MOB-1 Parent', status: 'To Do', summary: 'Родитель: To Do', account: 0 },
	{
		key: 'MOB-2',
		filename: 'MOB-2 Child',
		status: 'Done',
		summary: 'Дочерняя задача: Done, родитель To Do',
		parent_key: 'MOB-1',
		account: 0,
	},
	{
		key: 'MOB-3',
		filename: 'MOB-3 Orphan',
		status: 'In Progress',
		summary: 'Родитель MOB-404 отсутствует в текущем источнике',
		parent_key: 'MOB-404',
		account: 0,
	},
	{ key: 'MOB-4', filename: 'MOB-4 Blank status', status: '', summary: 'Пустой статус', account: 0 },
	{
		key: 'MOB-5',
		filename: 'MOB-5 Long fields',
		status: 'In Progress',
		summary: 'Длинное название для проверки переноса и прокрутки на узком экране. '.repeat(5),
		account: 1,
	},
].map((card) => ({ ...card, path: `Notes/${card.filename}.md` }));

function board(mode) {
	const config = {
		schemaVersion: 1,
		fields: {
			key: 'note.key',
			summary: 'note.summary',
			status: 'note.status',
			parent: 'note.parent_key',
			assignee: 'note.assignee',
			type: 'note.issuetype',
			labels: 'note.labels',
		},
		columnsByProperty: {
			'note.status': statuses.map((value, index) => ({
				id: `status-${index}`,
				value,
				label: value,
				collapsed: false,
				wipLimit: null,
			})),
		},
		subtaskMode: mode,
		filters: { assignee: { mode: 'any', values: [] }, types: [], labels: [], text: '' },
		connectionBindings: cards.map((card) => ({
			path: card.path,
			issueKey: card.key,
			connectionId: fakeConnections[card.account].connectionId,
		})),
		meBindings: [],
		fieldTargets: [],
	};
	// JSON is a YAML subset; the native Bases parser reads these .base documents.
	return JSON.stringify(
		{
			filters: { and: ['file.inFolder("Notes")', 'file.ext == "md"'] },
			views: [
				{
					type: 'jira-kanban',
					name: mode === 'flat' ? 'Flat mobile smoke' : 'Nested mobile smoke',
					groupBy: { property: 'status', direction: 'ASC' },
					order: ['key', 'summary', 'status', 'issuetype', 'assignee', 'labels', 'related', 'reference'],
					sort: [{ property: 'key', direction: 'ASC' }],
					jiraKanban: JSON.stringify(config),
				},
			],
		},
		null,
		2,
	);
}

const start = `# Мобильная проверка Kanban

Это отдельное одноразовое хранилище. Все задачи и подключения вымышлены; домен .invalid не ведёт в Jira. Токены, пароли и pending-записи не добавлены. Не запускайте команды загрузки/синхронизации Jira в этом наборе.

1. Откройте это хранилище в Obsidian Mobile. В настройках включите основной плагин Bases и разрешите установленный community-плагин Jira Issue Manager. Перезагрузите приложение, если оно предлагает это сделать. Запишите версии Obsidian, ОС и плагина из device-smoke-manifest.json.
2. Откройте [[Flat]]: должны отображаться пять карточек, включая MOB-4 в колонке пустого значения. Затем откройте [[Nested]]: MOB-2 со статусом Done вложена под MOB-1 в To Do; MOB-3 остаётся самостоятельной карточкой. Отсутствующий родитель не должен подтягиваться из других заметок или Jira.
3. Проверьте загрузку, закрытие и повторное открытие досок, затем обычный полный перезапуск приложения. Не должно быть Unknown view type, падения плагина или ошибок require/Node/Electron. Доска остаётся доступна без сети.
4. На физическом экране проведите пальцем по доске горизонтально и по длинной карточке вертикально. Прокрутка не должна открывать заметку или перемещать задачу. Проверьте длинные поля MOB-5 в обеих ориентациях экрана.
5. Коротко нажмите на свободную область MOB-1 и MOB-2: открывается соответствующий точный файл Notes/MOB-1 Parent.md или Notes/MOB-2 Child.md. Нажатие на дочернюю карточку не должно открывать родительскую.
6. В поле related нажмите внутреннюю ссылку: открывается Notes/MOB-2 Child.md. В reference нажмите внешнюю ссылку Пример: открывается https://example.com/ стандартным обработчиком ссылок; карточка не должна перехватывать это нажатие. Такие же ссылки есть в теле заметок.
7. На mobile перемещение через Kanban отключено: кнопки перемещения недоступны, видимых/доступных drag handles нет. У обычных MOB-1/MOB-2 должна быть причина на языке приложения: «Перемещение задач с этой доски доступно в настольном Obsidian. На этом устройстве можно просматривать доску и обновлять заметки.» Для английского интерфейса ожидается английский текст. Специальная причина для пустого статуса допустима; проверяйте desktop-ограничение на MOB-1/MOB-2.
8. Сравните поля status в исходных заметках с ожидаемыми выше: попытки touch/drag не меняют файлы. Отсутствуют запросы изменения задач; если открыта удалённая отладка, проверьте Network без добавления настоящих credentials.

Результат запишите вне этого набора: модель/ОС, версии, хэш main.js, pass/fail каждого шага, текст ошибки и снимок проблемного экрана. Набор подготовлен генератором; физическое устройство этим фактом не проверено. Pending recovery проверяется отдельным сценарием с настоящим dispatch и реальным сбоем — здесь pending не имитируется.
`;

/** Copy an explicit bundle allowlist into a new, credential-free disposable vault. */
export async function prepareDeviceVault({ pluginDirectory, outputDirectory }) {
	const pluginDirectoryPath = await realpath(resolve(pluginDirectory));
	const output = resolve(outputDirectory);
	const nested = relative(pluginDirectoryPath, output);
	if (!nested || (nested !== '..' && !nested.startsWith(`..${sep}`) && !isAbsolute(nested)))
		throw new Error('Output must be outside the source plugin directory');
	const artifacts = new Map();
	for (const name of artifactNames) {
		const bytes = await readFile(join(pluginDirectoryPath, name));
		if (!bytes.length) throw new Error(`Empty required bundle artifact: ${name}`);
		artifacts.set(name, bytes);
	}
	const pluginManifest = JSON.parse(artifacts.get('manifest.json').toString('utf8'));
	if (pluginManifest.id !== 'jira-sync' || pluginManifest.isDesktopOnly !== false)
		throw new Error('Expected jira-sync bundle with isDesktopOnly explicitly false');
	const files = new Map();
	for (const [name, bytes] of artifacts) files.set(`.obsidian/plugins/jira-sync/${name}`, bytes);
	const json = (value) => JSON.stringify(value, null, 2) + '\n';
	files.set('.obsidian/app.json', '{}\n');
	files.set(
		'.obsidian/core-plugins.json',
		json({ 'file-explorer': true, switcher: true, 'command-palette': true, bases: true }),
	);
	files.set('.obsidian/community-plugins.json', json(['jira-sync']));
	files.set(
		'.obsidian/plugins/jira-sync/data.json',
		json({
			connections: fakeConnections,
			currentConnectionIndex: 0,
			global: { issuesFolder: 'Notes', templatePath: '' },
			issueKeyToFilePathCache: {},
		}),
	);
	files.set('START.md', start);
	files.set('Flat.base', board('flat') + '\n');
	files.set('Nested.base', board('nested') + '\n');
	for (const card of cards) {
		const account = fakeConnections[card.account];
		const fields = {
			key: card.key,
			summary: card.summary,
			status: card.status,
			...(card.parent_key ? { parent_key: card.parent_key } : {}),
			issuetype: card.parent_key ? 'Sub-task' : 'Task',
			assignee:
				card.key === 'MOB-5' ? 'Очень длинное имя ответственного для узкого экрана '.repeat(3) : 'Demo user',
			labels: card.key === 'MOB-5' ? ['mobile-smoke', 'long-label-'.repeat(12)] : ['mobile-smoke'],
			self: `${account.jiraUrl}/rest/api/${account.apiVersion}/issue/${card.key}`,
			related: '[[Notes/MOB-2 Child|Дочерняя задача]]',
			reference: '[Пример](https://example.com/)',
		};
		files.set(
			card.path,
			`---\n${Object.entries(fields)
				.map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
				.join(
					'\n',
				)}\n---\n\n# ${card.key}\n\nТочный файл: ${card.path}\n\n[[Notes/MOB-2 Child|Дочерняя задача]]\n\n[Пример](https://example.com/)\n`,
		);
	}
	const manifest = {
		schemaVersion: 1,
		kind: 'offline-mobile-smoke',
		plugin: {
			id: pluginManifest.id,
			version: pluginManifest.version,
			minAppVersion: pluginManifest.minAppVersion,
			isDesktopOnly: pluginManifest.isDesktopOnly,
		},
		generatedAt: new Date().toISOString(),
		files: [...files].map(([path, content]) => {
			const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
			return {
				path,
				bytes: bytes.length,
				sha256: createHash('sha256').update(bytes).digest('hex'),
				origin: artifactNames.some((name) => path === `.obsidian/plugins/jira-sync/${name}`)
					? 'explicit-bundle-artifact'
					: 'generated-fixture',
			};
		}),
	};
	await mkdir(dirname(output), { recursive: true });
	await mkdir(output); // Refuse an existing vault, including an existing empty directory.
	for (const [path, bytes] of files) {
		await mkdir(dirname(join(output, path)), { recursive: true });
		await writeFile(join(output, path), bytes, { flag: 'wx' });
	}
	await writeFile(join(output, 'device-smoke-manifest.json'), json(manifest), { flag: 'wx' });
	return {
		output,
		manifest: join(output, 'device-smoke-manifest.json'),
		files: files.size + 1,
		plugin: manifest.plugin,
	};
}

async function main(args) {
	if (args.length === 1 && args[0] === '--help') {
		console.log('Usage: node tests/e2e/prepare-device-vault.mjs --plugin-dir /isolated/bundle --output /new/vault');
		return;
	}
	const options = {};
	for (let index = 0; index < args.length; index += 2) {
		const key = { '--plugin-dir': 'pluginDirectory', '--output': 'outputDirectory' }[args[index]];
		if (!key || !args[index + 1] || args[index + 1].startsWith('--') || options[key])
			throw new Error('Provide exactly one --plugin-dir and one --output');
		options[key] = args[index + 1];
	}
	if (!options.pluginDirectory || !options.outputDirectory) throw new Error('Missing --plugin-dir or --output');
	console.log(JSON.stringify(await prepareDeviceVault(options), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	main(process.argv.slice(2)).catch((error) => {
		console.error(error.message);
		process.exitCode = 1;
	});
}
