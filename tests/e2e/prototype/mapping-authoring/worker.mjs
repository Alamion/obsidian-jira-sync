import { runGuest, initializeGuest } from './guest.mjs';
initializeGuest().then(
	() => self.postMessage({ type: 'ready' }),
	() => self.postMessage({ type: 'unavailable' }),
);
self.onmessage = async ({ data }) => {
	try {
		self.postMessage({ id: data.id, ...(await runGuest(data)) });
	} catch {
		self.postMessage({ id: data.id, status: 'unavailable', message: 'Guest engine unavailable' });
	}
};
