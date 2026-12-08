import { parentPort, workerData } from 'node:worker_threads';
const { runGuest } = await import(workerData.moduleUrl);
try {
	for (const request of workerData.requests) parentPort.postMessage(await runGuest(request));
} catch (error) {
	parentPort.postMessage({ status: 'runner-error', message: error.message });
}
