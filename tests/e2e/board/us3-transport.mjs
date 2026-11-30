import assert from 'node:assert/strict';
import { createSuite, installRecoveryClock, tickRecovery, plugin, modal } from './us3-common.mjs';

/** Real Node mutations and host-stack keepalive traffic; no fabricated network responses. */
export async function run(h, context) {
	await installRecoveryClock(h);
	const s = await createSuite(h, context, 'us3-transport', 'transport-fixtures');
	const base = await s.makeBoard('status');
	await s.open(base);
	assert.equal((await (await fetch(`${context.jiraOrigin}/__health`, { redirect: 'error' })).json()).latencyMs, 300);
	await h.evaluate(`(() => {
  const calls=[], ipcCalls=[], originals=[];
  const state=window.__transportObservation={calls,ipcCalls,expirePath:null,expired:false};
  for(const protocol of ['http','https']) {
   const mod=window.require(protocol), original=mod.request;
   originals.push(()=>{mod.request=original;});
   mod.request=function(url,options,callback) {
    const path=new URL(String(url)).pathname;
    calls.push({protocol,method:options.method,path,isolated:options.agent===false});
    if(state.expirePath===path&&!state.expired) {
     state.expired=true;
     options={...options,headers:{...options.headers,Cookie:'JSESSIONID=expired-fixture'}};
    }
    return original.call(this,url,options,callback);
   };
  }
  const ipc=window.require('electron').ipcRenderer, send=ipc.send;
  originals.push(()=>{ipc.send=send;});
  ipc.send=function(channel,...args) {
   if(channel==='request-url') {
    const p=args.find(x=>x&&typeof x==='object'&&typeof x.url==='string');
    if(p&&['post','put'].includes(p.method?.toLowerCase())) ipcCalls.push({method:p.method.toUpperCase(),path:new URL(p.url).pathname});
   }
   return send.call(this,channel,...args);
  };
  window.__transportHostRequest=params=>new Promise((resolve,reject)=>{
   const channel='kanban-transport-test-'+crypto.randomUUID();
   const cleanup=()=>{clearTimeout(timer);ipc.removeListener(channel,reply);};
   const reply=(_event,result)=>{cleanup();if(result.error)reject(new Error('Host-stack request failed'));else resolve({status:result.status});};
   const timer=setTimeout(()=>{cleanup();reject(new Error('Host-stack request timed out'));},15000);
   ipc.once(channel,reply);
   try{ipc.send('request-url',channel,params);}catch{cleanup();reject(new Error('Host-stack send failed'));}
  });
  state.restore=()=>{for(const restore of originals.reverse())restore();delete window.__transportHostRequest;delete window.__transportObservation;};
  return null;
 })()`);
	const prime = async () =>
		h.evaluate(`(async()=>{
  const r=await window.__transportHostRequest({url:${JSON.stringify(context.jiraOrigin + '/jira-a/rest/api/3/myself')},method:'GET',headers:{Authorization:'Bearer fake-token-a',Connection:'keep-alive'}});
  if(r.status!==200)throw new Error('Host keepalive prime failed');return null;
 })()`);
	const expected = [];
	const firstLedger = (await h.ledger()).length;
	try {
		await prime();
		h.check('actual Obsidian host HTTP stack primes the shared keepalive pool', true);
		for (const [index, fault, committed, scheduled] of [
			[0, 'committed-then-drop', true, false],
			[1, 'uncommitted-drop', false, true],
			[2, 'canonical-read-failure', true, false],
		]) {
			const item = s.cards[index],
				before = await h.readVault(item.path);
			await h.injectJiraFault({ contextPath: '/jira-a', issueKey: item.key, kind: fault });
			const offset = (await h.ledger()).length;
			await prime();
			await s.move(item);
			await s.waitNotice(item);
			await s.checkStores(item, true, false);
			await h.assertVaultUnchanged(item.path, before);
			assert.equal((await s.remote(item)).fields.status.name, committed ? 'Done' : 'To Do');
			expected.push(s.expectedWrite(item));
			await s.exactWrites(
				offset,
				[s.expectedWrite(item)],
				`${fault}: exactly one scoped mutation, durable pending and unchanged note`,
			);
			h.check(
				`${fault}: pending badge disables another move`,
				await h.evaluate(
					`!!document.querySelector(${JSON.stringify(s.card(item) + ' .jira-kanban-pending-badge')})?.textContent.trim()&&document.querySelector(${JSON.stringify(s.card(item) + ' [data-action="move-to"]')}).disabled`,
				),
			);
			const recovery = (await h.ledger()).length;
			if (scheduled) await tickRecovery(h);
			else await s.refresh(item);
			await s.assertAgreement(item, committed ? 'Done' : 'To Do', committed ? 'status-3' : 'status-0');
			await s.exactWrites(
				recovery,
				[],
				`${fault}: first ${scheduled ? 'scheduled' : 'explicit'} GET-only recovery clears pending without replay`,
			);
		}
		const normal = s.cards[3],
			normalOffset = (await h.ledger()).length;
		await prime();
		await s.showTargets(normal);
		await h.waitFor(
			`document.querySelector(${JSON.stringify(modal + ' [data-column-id="status-3"]')})?.dataset.permission==='allowed'`,
			15000,
		);
		const started = Date.now();
		await s.selectTarget('status-3');
		await h.waitFor(`!document.querySelector(${JSON.stringify(modal)})`);
		await s.assertAgreement(normal, 'Done', 'status-3');
		await h.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(null))))');
		const elapsedMs = Date.now() - started;
		h.check('normal isolated Node204/canonical GET/note/paint completes within strict3seconds', elapsedMs < 3000, {
			elapsedMs,
		});
		expected.push(s.expectedWrite(normal));
		await s.exactWrites(normalOffset, [s.expectedWrite(normal)], 'normal204 makes exactly one explicit mutation');
		const item = s.cards[4];
		const priority = await s.makeBoard('priority', 'priority', {
			columns: [
				['medium', 'Medium'],
				['high', 'High'],
			],
			targets: [
				{
					connectionId: 'fixture-a',
					property: 'note.priority',
					localValue: 'High',
					jiraField: 'priority',
					jiraValue: { id: '1' },
				},
			],
		});
		await s.open(priority);
		await h.injectJiraFault({ contextPath: '/jira-a', issueKey: item.key, kind: 'committed-then-drop' });
		const putOffset = (await h.ledger()).length;
		await prime();
		await s.move(item, 'high');
		await s.waitNotice(item);
		await s.checkStores(item, true, false);
		assert.equal((await s.local(item)).priority, 'Medium');
		assert.equal((await s.remote(item)).fields.priority.name, 'High');
		expected.push(s.expectedWrite(item, null, { priority: { id: '1' } }));
		await s.exactWrites(
			putOffset,
			[s.expectedWrite(item, null, { priority: { id: '1' } })],
			'PUT lost response makes exactly one mutation and retains pending',
		);
		const putRecovery = (await h.ledger()).length;
		await tickRecovery(h);
		await s.checkStores(item, false, false);
		assert.equal((await s.local(item)).priority, 'High');
		await s.exactWrites(
			putRecovery,
			[],
			'scheduled PUT reconciliation reads current state with zero issue mutation',
		);
		const basic = s.cards[22],
			basicOffset = (await h.ledger()).length;
		await s.open(base);
		await prime();
		await s.move(basic);
		await s.assertAgreement(basic, 'Done', 'status-3');
		expected.push(s.expectedWrite(basic));
		await s.exactWrites(
			basicOffset,
			[s.expectedWrite(basic)],
			'Basic auth and Serverv2 context keep scoped routing and one mutation',
		);
		const session = s.cards[5],
			sessionOffset = (await h.ledger()).length;
		await s.patchSettings({
			connections: [
				{ ...s.initial.connections[0], authMethod: 'session', sessionCookie: 'fake-session-a' },
				...s.initial.connections.slice(1),
			],
		});
		await h.evaluate(
			`(() => {window.__transportObservation.expirePath=${JSON.stringify('/jira-a/rest/api/3/issue/' + session.key + '/transitions')};return null;})()`,
		);
		await s.move(session);
		await s.assertAgreement(session, 'Done', 'status-3');
		assert.equal(await h.evaluate('window.__transportObservation.expired'), true);
		expected.push(s.expectedWrite(session), s.expectedWrite(session));
		await s.exactWrites(
			sessionOffset,
			[s.expectedWrite(session), s.expectedWrite(session)],
			'real expired session401 permits one login and one explicit retry after definite rejection',
		);
		const login = (await h.ledger())
			.slice(sessionOffset)
			.filter((row) => row.path.endsWith('/rest/auth/1/session'));
		assert.equal(login.length, 1);
		const observation = await h.evaluate(
			'({calls:window.__transportObservation.calls,ipcCalls:window.__transportObservation.ipcCalls})',
		);
		assert.equal(observation.calls.length, 8);
		assert(observation.calls.every((call) => call.isolated));
		assert.deepEqual(observation.ipcCalls, [{ method: 'POST', path: '/jira-a/rest/auth/1/session' }]);
		h.check(
			'all8issue attempts use isolated Node sockets; host mutation IPC contains only sessionlogin',
			true,
			observation,
		);
		await s.exactWrites(
			firstLedger,
			expected,
			'full transport ledger contains only explicit issue attempts and no recovery replay',
		);
	} finally {
		await h.evaluate('window.__transportObservation?.restore()');
		await s.patchSettings({
			connections: s.initial.connections,
			currentConnectionIndex: s.initial.currentConnectionIndex,
		});
		await s.control({ action: 'acceptance-ledger', value: false });
	}
}
