import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const fixtures = ['v2-mixed'];
export async function run(h, { manifest, vaultPath }) {
	const plugin = "app.plugins.plugins['jira-sync']";
	const shot = async (name) => {
		const image = await h.client.send('Page.captureScreenshot', { format: 'png' });
		await writeFile(join(dirname(vaultPath), name + '.png'), Buffer.from(image.data, 'base64'));
	};
	await h.evaluate(
		`(async()=>{localStorage.setItem('language','en');await app.workspace.openLinkText(${JSON.stringify(manifest.datasets['v2-mixed'].paths[0])},'',false);})()`,
	);
	await h.waitFor(`app.commands.commands['jira-sync:update-work-log-jira-manually'].checkCallback(true)`);
	await h.evaluate(`(()=>{
		let base;for(let p=Object.getPrototypeOf(app.setting);p;p=Object.getPrototypeOf(p))
			if(Object.hasOwn(p,'open')&&Object.hasOwn(p,'close'))base=p;
		const open=base.open;
		base.open=function(...args){window.__reviewWorklog=this;this.onSubmit=(...values)=>{window.__reviewSubmission=values};return open.apply(this,args)};
		try{app.commands.executeCommandById('jira-sync:update-work-log-jira-manually')}finally{base.open=open}
	})()`);
	await h.waitFor(`document.querySelector('.jira-sync-worklog')`);
	await h.waitFor(`document.querySelectorAll('.notice').length===0`, 15000);
	const expected = await h.evaluate(`(()=>{
		const m=window.__reviewWorklog,month=m.displayDate.split('/')[1];
		const inputs=[...document.querySelectorAll('.jira-sync-worklog input')];
		for(const [i,value]of ['1h','02/'+month+'/20 09:30 AM'].entries()){inputs[i].value=value;inputs[i].dispatchEvent(new Event('input',{bubbles:true}))}
		document.querySelector('.jira-sync-worklog textarea').value='Fixture work';
		document.querySelector('.jira-sync-worklog textarea').dispatchEvent(new Event('input',{bubbles:true}));
		return m.parseDisplayDate(inputs[1].value).toISOString().split('.')[0]+'.000+0000';
	})()`);
	await shot('worklog-entered-date');
	await h.evaluate(
		`(()=>{const input=document.querySelectorAll('.jira-sync-worklog input')[1];window.__validReviewDate=input.value;input.value='32/'+input.value.split('/')[1]+'/20 09:30 AM';input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.jira-sync-worklog button.mod-cta').click();})()`,
	);
	assert.equal(await h.evaluate(`!!window.__reviewSubmission`), false);
	assert(await h.evaluate(`!!document.querySelector('.jira-sync-worklog .invalid')`));
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 520,
		height: 760,
		deviceScaleFactor: 1,
		mobile: false,
	});
	await h.evaluate(`document.body.classList.remove('theme-dark');document.body.classList.add('theme-light')`);
	await shot('worklog-invalid-light-narrow');
	await h.evaluate(
		`(()=>{const input=document.querySelectorAll('.jira-sync-worklog input')[1];input.value=window.__validReviewDate;input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
	);
	await h.click('.jira-sync-worklog button.mod-cta');
	assert.deepEqual(await h.evaluate('window.__reviewSubmission'), ['1h', expected, 'Fixture work']);
	h.check('real manual worklog form submits the entered historical local date as API UTC, not opening time', true);
	await h.client.send('Emulation.setDeviceMetricsOverride', {
		width: 1440,
		height: 900,
		deviceScaleFactor: 1,
		mobile: false,
	});

	await h.evaluate(
		`(()=>{app.setting.open();app.setting.openTabById('jira-sync');const root=app.setting.activeTab.timekeepSettings.containerEl;const header=root.closest('.jira-collapsible-section').querySelector('.jira-collapsible-header');if(header.getAttribute('aria-expanded')==='false')header.click();root.scrollIntoView({block:'start'});})()`,
	);
	await h.waitFor(`document.querySelector('.timekeep-settings')`);
	await h.evaluate(`(()=>{
		const root=document.querySelector('.timekeep-settings'),selects=root.querySelectorAll('select:not([aria-hidden="true"])');
		for(const[i,value]of ['block_path','custom'].entries()){selects[i].value=value;selects[i].dispatchEvent(new Event('change',{bubbles:true}))}
		const dates=root.querySelectorAll('.custom-dates-container input');
		for(const[i,value]of ['2020-01-01','2020-01-31'].entries()){dates[i].value=value;dates[i].dispatchEvent(new Event('input',{bubbles:true}))}
	})()`);
	await h.waitFor(
		`(async()=>{const s=JSON.parse(await app.vault.adapter.read(${JSON.stringify('.obsidian/plugins/jira-sync/data.json')}));return s.timekeep.sendComments==='block_path'&&s.timekeep.statisticsTimeType==='custom'&&s.timekeep.customDateRange.start==='2020-01-01'&&s.timekeep.customDateRange.end==='2020-01-31'})()`,
	);
	await shot('timekeep-statistics-persisted');
	await h.waitFor(`document.querySelectorAll('.notice').length===0`, 15000);
	await shot('timekeep-statistics-clear');
	await h.evaluate('app.setting.close()');
	await h.saveLayout();
	await h.restart();
	const settings = await h.readSettings();
	assert.equal(settings.timekeep.sendComments, 'block_path');
	assert.equal(settings.timekeep.statisticsTimeType, 'custom');
	assert.deepEqual(settings.timekeep.customDateRange, { start: '2020-01-01', end: '2020-01-31' });
	h.check(
		'native Timekeep statistics controls persist immediately and survive physical restart without an unrelated settings save',
		true,
	);
	await h.client.send('Emulation.clearDeviceMetricsOverride');
}
