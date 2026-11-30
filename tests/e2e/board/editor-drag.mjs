/** Physical HTML drag initiation, with CDP delivery of the captured native payload. */
export async function dragEditor(h, sourceSelector, targetSelector, inspect) {
	await h.evaluate(
		`document.querySelector(${JSON.stringify(sourceSelector)}).scrollIntoView({block:'nearest',behavior:'instant'})`,
	);
	await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
	const points = await h.evaluate(
		`(()=>{const a=document.querySelector(${JSON.stringify(sourceSelector)}).getBoundingClientRect(),b=document.querySelector(${JSON.stringify(targetSelector)}).getBoundingClientRect();return {from:{x:a.x+a.width/2,y:a.y+a.height/2},to:{x:b.x+b.width/2,y:b.y+5}};})()`,
	);
	let timer, receive;
	const intercepted = new Promise((resolve, reject) => {
		receive = (event) => {
			const message = JSON.parse(event.data);
			if (message.method === 'Input.dragIntercepted') resolve(message.params.data);
		};
		h.client.ws.addEventListener('message', receive);
		timer = setTimeout(() => reject(new Error('Native editor drag was not intercepted')), 5000);
	});
	await h.client.send('Input.setInterceptDrags', { enabled: true });
	try {
		await h.client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...points.from });
		await h.client.send('Input.dispatchMouseEvent', {
			type: 'mousePressed',
			...points.from,
			button: 'left',
			buttons: 1,
			clickCount: 1,
		});
		await h.client.send('Input.dispatchMouseEvent', {
			type: 'mouseMoved',
			x: points.from.x + 12,
			y: points.from.y + 12,
			button: 'left',
			buttons: 1,
		});
		const data = await intercepted;
		// Default-host dialogs may need scrolling between the source and target.
		// Do not deliver dragOver to an offscreen stale coordinate after native scrolling.
		await h.evaluate(
			`document.querySelector(${JSON.stringify(targetSelector)}).scrollIntoView({block:'nearest',behavior:'instant'})`,
		);
		await h.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
		points.to = await h.evaluate(
			`(()=>{const b=document.querySelector(${JSON.stringify(targetSelector)}).getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+5}})()`,
		);
		for (const type of ['dragEnter', 'dragOver'])
			await h.client.send('Input.dispatchDragEvent', { type, ...points.to, data });
		await h.client.send('Input.dispatchDragEvent', { type: 'dragOver', ...points.to, data });
		if (inspect) await inspect();
		await h.client.send('Input.dispatchDragEvent', { type: 'drop', ...points.to, data });
	} finally {
		clearTimeout(timer);
		h.client.ws.removeEventListener('message', receive);
		await h.client.send('Input.setInterceptDrags', { enabled: false });
		await h.client.send('Input.dispatchMouseEvent', {
			type: 'mouseReleased',
			...points.to,
			button: 'left',
			clickCount: 1,
		});
	}
}
