export function createPreview(workerSource) {
	let active;
	let sequence = 0;
	const cancel = () => {
		if (!active) return;
		active.finish({ status: 'cancelled' });
	};
	const run = (request) => {
		cancel();
		return new Promise((resolve) => {
			const blob = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
			let worker, timer;
			const id = ++sequence;
			const finish = (result) => {
				if (active?.id !== id) return;
				clearTimeout(timer);
				worker?.terminate();
				URL.revokeObjectURL(blob);
				active = undefined;
				resolve(result);
			};
			active = { id, finish };
			try {
				worker = new Worker(blob);
				worker.onmessage = ({ data }) => {
					if (active?.id !== id) return;
					if (data.type === 'unavailable') finish({ status: 'unavailable' });
					else if (data.type === 'ready') {
						clearTimeout(timer);
						timer = setTimeout(
							() => finish({ status: 'timeout', message: 'Execution watchdog (3s)' }),
							3000,
						);
						worker.postMessage({ ...request, id });
					} else if (data.id === id) finish(data);
				};
				worker.onerror = () => finish({ status: 'unavailable', message: 'Worker initialization failed' });
				timer = setTimeout(
					() => finish({ status: 'unavailable', message: 'Engine initialization exceeded 5s' }),
					5000,
				);
			} catch {
				finish({ status: 'unavailable', message: 'Worker unavailable' });
			}
		});
	};
	return { run, cancel, isRunning: () => Boolean(active) };
}
