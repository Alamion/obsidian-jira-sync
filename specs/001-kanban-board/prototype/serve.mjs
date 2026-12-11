#!/usr/bin/env node
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const files = {
	'/card-layout.mjs': ['card-layout.mjs', 'text/javascript'],
	'/layout-editor.mjs': ['layout-editor.mjs', 'text/javascript'],
	'/status-colors.mjs': ['status-colors.mjs', 'text/javascript'],
	'/board-state.mjs': ['board-state.mjs', 'text/javascript'],
	'/': ['index.html', 'text/html'],
	'/index.html': ['index.html', 'text/html'],
	'/prototype.css': ['prototype.css', 'text/css'],
	'/prototype.mjs': ['prototype.mjs', 'text/javascript'],
	'/scenarios.json': ['scenarios.json', 'application/json'],
};

export async function servePrototype(port = 0) {
	const server = http.createServer(async (request, response) => {
		const file = files[new URL(request.url, 'http://127.0.0.1').pathname];
		if (request.method !== 'GET' || !file) {
			response.writeHead(404);
			response.end();
			return;
		}
		try {
			const content = await readFile(join(root, file[0]));
			response.writeHead(200, {
				'Content-Type': `${file[1]}; charset=utf-8`,
				'Cache-Control': 'no-store',
				'X-Content-Type-Options': 'nosniff',
				'Cross-Origin-Resource-Policy': 'same-origin',
			});
			response.end(content);
		} catch {
			response.writeHead(500);
			response.end('Prototype asset unavailable');
		}
	});
	await new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(port, '127.0.0.1', resolve);
	});
	return {
		url: `http://127.0.0.1:${server.address().port}`,
		close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
	};
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const port = Number(process.env.PROTOTYPE_PORT ?? 4177);
	if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid PROTOTYPE_PORT');
	const server = await servePrototype(port);
	console.log(`Kanban UX prototype: ${server.url} (no Jira/Obsidian writes; Ctrl+C to stop)`);
	for (const signal of ['SIGINT', 'SIGTERM'])
		process.once(signal, async () => {
			await server.close();
			process.exit(0);
		});
}
