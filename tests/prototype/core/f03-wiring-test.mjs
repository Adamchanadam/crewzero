// F03 真實伺服器接線測試；輸出只建立，不清理。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { usePass, certifyDirect } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, fakeArg] = process.argv.slice(2);
if (!protoArg || !outArg || !portArg || !fakeArg) throw Error('需要原型、輸出、埠及假 AI 設定');
const proto = path.resolve(protoArg), out = path.resolve(outArg), port = Number(portArg), fake = path.resolve(fakeArg);
if (fs.existsSync(out) || !Number.isInteger(port) || port < 1025 || port > 64999) throw Error('輸出位置已存在或埠超出範圍');
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data'); oldInstall(data, proto);
const { readMoney } = await import(pathToFileURL(path.join(proto, 'money-store.mjs')).href);
await certifyDirect(data, proto, fake);
const base = `http://127.0.0.1:${port}`, wait = ms => new Promise(r => setTimeout(r, ms));
const ledger = path.join(data, 'ledger'), inbox = path.join(data, 'founder', 'inbox'), stateFile = path.join(ledger, 'state.json');
const read = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const state = () => read(stateFile);
const get = async p => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const checks = [];
function ok(label, value) { checks.push(!!value); console.log((value ? 'PASS ' : 'FAIL ') + label); }
async function until(fn, ms = 40000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await wait(250); } throw Error('等候逾時'); }
const runs = async () => (await get('/api/status')).runs || [];
const seen = async () => new Set((await runs()).map(r => r.id));
const complete = async (before, match) => until(async () => (await runs()).find(r => !before.has(r.id) && match(r) && ['done', 'failed'].includes(r.state)));
const day = new Date().toISOString().slice(0, 10);
const datePlus = n => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let server, log = '', eventSerial = 0;
async function event(items, text = 'Alice Alpha met today.', files = []) {
  text += ' ' + (++eventSerial);
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:event-ok\n');
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ summary: 'Meeting update.', grade: 'said', read: { summary: 'Read.', highlights: [] }, ...(items.length ? {} : { reason: 'No changes.' }), contrasts: [], items }));
  const before = await seen(), submitted = await post('/api/intake', { kind: 'note', type: 'event', text, date: day, ...(files.length ? { files } : {}) });
  if (submitted.status !== 202) throw Error('輸入失敗 ' + JSON.stringify(submitted));
  const run = await complete(before, r => r.kind === 'note' && r.noteType === 'event');
  if (run.state !== 'done') throw Error('事件失敗 ' + JSON.stringify(run));
  const input = state().inputs.find(i => i.id === 'in-' + submitted.body.id);
  return { input, pack: input.packId ? read(path.join(data, 'asks', input.packId + '.json')) : null };
}
async function answer(pack, pick = () => ({ choice: 'accept' })) {
  const before = await seen(), view = await get('/api/ask?id=' + encodeURIComponent(pack.id));
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: new Date().toISOString(), batch: pack.questions.map(q => q.id), answers: pack.questions.map(q => { const selected = pick(q); return { id: q.id, value: selected.choice === 'retarget' ? 'retarget' : q.value, ...selected }; }) };
  const head = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + view.hash, 'batch: false', 'shownAt: ' + new Date().toISOString()];
  const reply = await post('/api/submit', { kind: 'ask-answer', ref: pack.id, text: head.join('\n') + '\n\n```json\n' + JSON.stringify(machine) + '\n```\n' });
  if (reply.status !== 200) throw Error('確認失敗 ' + JSON.stringify(reply));
  const run = await complete(before, r => r.kind === 'ask' && r.ref === pack.id);
  if (run.state !== 'done') throw Error('確認單工作失敗 ' + JSON.stringify(run));
}
async function fix(id, value) {
  const before = await seen(), r = await post('/api/founder-op', { op: 'inputFix', target: id, value });
  if (r.status !== 202) throw Error('更正未排隊 ' + JSON.stringify(r));
  const shell = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => { shell.once('error', reject); shell.once('exit', resolve); });
  const run = await complete(before, x => x.noteType === 'inputfix');
  return { run, opId: r.body.op.id };
}
try {
  server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  server.stdout.on('data', b => { log += b; }); server.stderr.on('data', b => { log += b; });
  let spawnError; server.on('error', e => { spawnError = e; });
  await until(async () => { if (spawnError) throw spawnError; if (server.exitCode !== null) throw Error('伺服器已退出'); try { return (await fetch(base + '/api/health')).ok; } catch { return false; } }, 15000);
  await usePass(base);
  await event([]);
  const initial = state();
  initial.tasks.push({ id: 't-existing', title: 'Existing task', status: 'active', owner: 'founder', dueAt: datePlus(5), basisDate: datePlus(-3), actorIds: [] });
  for (const id of ['t-date-older', 't-date-unknown']) initial.tasks.push({ id, title: id, status: 'active', owner: 'founder', dueAt: datePlus(5), basisDate: datePlus(-3), actorIds: [], history: [{ at: datePlus(-3) + 'T12:00:00Z', by: 'founder', how: 'update', field: 'status', from: 'planned', to: 'active', basisDate: datePlus(-3), basisAssumed: false, source: { kind: 'op', id: 'prior-' + id } }] });
  initial.company.nextExternalAction = { text: '升級前的對外動作', basisDate: datePlus(-3) };
  fs.writeFileSync(stateFile, JSON.stringify(initial));
  const upgraded = await event([{ kind: 'nextAction', target: 'next-action', text: '事件後的對外動作', why: 'Meeting.' }], 'Upgrade event.');
  if (!upgraded.pack) throw Error('升級資料測試沒有確認單');
  await answer(upgraded.pack);
  const upgradeHistory = state().company.nextExternalAction.history || [];
  ok('升級資料沒有更早歷史，事件寫入原值', upgradeHistory.length === 1 && upgradeHistory[0].source?.id === upgraded.input.id && upgradeHistory[0].from === '升級前的對外動作');
  const upgradeNext = await post('/api/founder-op', { op: 'setNext', target: 'nextAction', value: { text: '創辦人後來的對外動作' } });
  if (upgradeNext.status !== 202) throw Error('升級資料測試更改對外動作失敗');
  await until(() => state().company?.nextExternalAction?.text === '創辦人後來的對外動作');
  await until(() => !fs.existsSync(path.join(ledger, '.lock')));
  const upgradeFix = await fix(upgraded.input.id, { how: 'withdraw' });
  const upgradeChoice = upgradeFix.run.result?.affected?.find(row => row.kind === 'nextAction' && row.why === 'changed');
  ok('升級資料撤回提供還原選擇', upgradeFix.run.state === 'done' && upgradeChoice?.before === '升級前的對外動作' && upgradeChoice?.restoreOp?.op === 'setNext');
  if (!upgradeChoice?.restoreOp) throw Error('升級資料缺少還原操作');
  const upgradeRestore = await post('/api/founder-op', upgradeChoice.restoreOp);
  if (upgradeRestore.status !== 202) throw Error('升級資料還原操作失敗 ' + JSON.stringify(upgradeRestore));
  await until(() => state().company?.nextExternalAction?.text === '升級前的對外動作');
  await until(() => !fs.existsSync(path.join(ledger, '.lock')));
  ok('升級資料經創辦人操作還原原文', state().company.nextExternalAction.text === '升級前的對外動作');
  for (const [id, value, reason] of [['t-date-older', { how: 'date', eventDate: datePlus(-5) }, 'older'], ['t-date-unknown', { how: 'date', dateAssumed: true }, 'manual']]) {
    const dated = await event([{ kind: 'taskDone', target: id, why: 'Completed.' }], id + ' completed.');
    if (!dated.pack) throw Error('日期測試沒有確認單');
    await answer(dated.pack);
    const corrected = await fix(dated.input.id, value);
    ok('日期比較 ' + reason, corrected.run.state === 'done' && corrected.run.result.affected.some(row => row.id === id && row.why === reason));
  }
  const before07 = state();
  before07.tasks.push({ id: 't-done-07', title: 'Existing completed task', status: 'active', owner: 'founder', dueAt: datePlus(6), basisDate: datePlus(-3), actorIds: [] });
  fs.writeFileSync(stateFile, JSON.stringify(before07));
  const priorNext = await post('/api/founder-op', { op: 'setNext', target: 'nextAction', value: { text: 'Prior agreement' } });
  if (priorNext.status !== 202) throw Error('設定原有對外動作失敗');
  await until(() => state().company?.nextExternalAction?.text === 'Prior agreement');
  await until(() => !fs.existsSync(path.join(ledger, '.lock')));
  const jpeg = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const e07 = await event([
    { kind: 'nextAction', target: 'next-action', text: 'New agreement', why: 'Meeting.' },
    { kind: 'followUp', target: 't-existing', action: 'Existing task', date: datePlus(7), why: 'Rescheduled.' },
    { kind: 'taskDone', target: 't-done-07', why: 'Completed.' },
    { kind: 'newActor', target: 'new', name: 'Dora Delta', actorKind: 'customer', why: 'Met Dora.' },
    { kind: 'followUp', target: 'new', action: 'Meet Dora', date: datePlus(3), why: 'Meeting.' },
    { kind: 'money', dir: 'out', amount: 200, currency: 'HKD', date: day, payer: 'Dora Delta', what: 'Sample fee', category: 'tools', file: 'receipt.jpg', why: 'Paid.' }
  ], 'Dora Delta meeting and sample fee.', [{ name: 'receipt.jpg', data: jpeg }]);
  if (!e07.pack) throw Error('原型 07 沒有確認單');
  await answer(e07.pack);
  const oldPack = { ...e07.pack, id: 'ask-f03-open', questions: [{ ...e07.pack.questions[0], id: 'q-open' }] };
  fs.writeFileSync(path.join(data, 'asks', oldPack.id + '.json'), JSON.stringify(oldPack));
  const next = await post('/api/founder-op', { op: 'setNext', target: 'nextAction', value: { text: 'Later agreement' } });
  if (next.status !== 202) throw Error('更改對外動作失敗');
  await until(() => state().company?.nextExternalAction?.text === 'Later agreement');
  await until(() => !fs.existsSync(path.join(ledger, '.lock')));
  const out07 = await fix(e07.input.id, { how: 'withdraw' });
  const actions07 = out07.run.result?.restored?.map(row => row.action).sort() || [];
  const decision07 = out07.run.result?.affected || [];
  ok('原型 07 五項已還原及一項待決', JSON.stringify(actions07) === JSON.stringify(['cancel','cancel','restore','restore','void']) && decision07.length === 1 && decision07[0].why === 'changed' && decision07[0].restoreOp?.op === 'setNext');
  const voidId = out07.run.result?.restored?.find(row => row.action === 'void')?.id;
  const money = readMoney({ data, ledger });
  const closed = read(path.join(data, 'asks', oldPack.id + '.json')).questions[0].closed;
  const event07 = state().events.find(row => row.type === 'inputFix' && row.opId === out07.opId);
  ok('原型 07 收支已作廢及舊題已收起', money.records.some(row => row.id === voidId && row.status === 'void') && closed?.status === 'withdrawn' && closed?.reasonKey === 'inputWithdrawn' && closed?.by?.opId === out07.opId);
  ok('原型 07 時間線和回執均有操作及工作編號', event07?.runId === out07.run.id && out07.run.result.runId === out07.run.id && out07.run.result.opId === out07.opId && Array.isArray(event07.affected) && Array.isArray(event07.restored));
  const blockedState = state();
  blockedState.company.actors.push({id:'pc-mixed62',name:'混合測試對象',kind:'customer'});
  blockedState.company.assumptions.push({id:'as-mixed62',text:'混合測試假設',grade:'said',status:'open'});
  blockedState.tasks.push({id:'t-type-block',title:'Type block task',status:'active',owner:'founder',dueAt:datePlus(5),basisDate:datePlus(-3),actorIds:[]});
  fs.writeFileSync(stateFile,JSON.stringify(blockedState));
  const blockedEvent = await event([{kind:'followUp',target:'t-type-block',action:'Type block task',date:datePlus(7),why:'Follow.'},{kind:'assumption',target:'as-mixed62',grade:'said',actors:['pc-mixed62'],why:'對方表示。'}],'Type block event.');
  if (!blockedEvent.pack) throw Error('改類型阻擋測試沒有確認單');
  await answer(blockedEvent.pack);
  const founderChange = await post('/api/founder-op',{op:'setTaskDue',target:'t-type-block',value:{date:datePlus(9)}});
  if (founderChange.status !== 202) throw Error('改期限失敗');
  await until(()=>state().tasks.find(t=>t.id==='t-type-block')?.dueAt===datePlus(9));
  await until(()=>!fs.existsSync(path.join(ledger,'.lock')));
  const beforeType=state(), beforeInbox=fs.readdirSync(inbox).sort();
  const blockedFix=await fix(blockedEvent.input.id,{how:'type',formType:'ask'});
  const afterType=state(), comparable=x=>{const v=structuredClone(x); delete v.events; delete v.revision; delete v.updatedAt; delete v.runs; delete v.health; return JSON.stringify(v);};
  const afterInput=afterType.inputs.find(i=>i.id===blockedEvent.input.id), beforeInput=beforeType.inputs.find(i=>i.id===blockedEvent.input.id);
  ok('改類型遇後來更改時整體不動',blockedFix.run.state==='done' && blockedFix.run.result?.blocked==='typeNeedsReview' && blockedFix.run.result.opId===blockedFix.opId && blockedFix.run.result.affected.some(a=>a.id==='t-type-block'&&a.why==='changed') && beforeInput.formType===afterInput.formType && beforeInput.status===afterInput.status && comparable(beforeType)===comparable(afterType) && JSON.stringify(fs.readdirSync(inbox).sort())===JSON.stringify(beforeInbox));
  // 同一輸入改派後重播相同說法，核對真正確認流程不重複。
  const voiceState=state();
  voiceState.company.actors.push({id:'pc-voice62',name:'說法對象',kind:'customer'});
  voiceState.company.assumptions.push({id:'as-voice62',text:'對方願意試用',grade:'said',status:'open'});
  fs.writeFileSync(stateFile,JSON.stringify(voiceState));
  const voiceItem={kind:'assumption',target:'as-voice62',grade:'said',actors:['pc-voice62'],why:'對方表示。'};
  const voiceEvent=await event([voiceItem],'說法對象表示願意試用。');
  if (state().inputs.find(i=>i.id===voiceEvent.input.id)?.status==='awaitingFounder') await answer(voiceEvent.pack);
  const voiceHistory=()=>state().company.assumptions.find(a=>a.id==='as-voice62').history.filter(h=>h.voice===true&&h.source?.id===voiceEvent.input.id);
  if (voiceHistory().length!==1) throw Error('原有說法未確實記錄');
  fs.writeFileSync(path.join(data,'fake-mode.txt'),'event:event-ok\n');
  fs.writeFileSync(path.join(data,'replay-event.json'),JSON.stringify({summary:'說法。',grade:'said',read:{summary:'已讀。',highlights:[]},contrasts:[],items:[voiceItem]}));
  const voiceBefore=await seen(), voiceFix=await fix(voiceEvent.input.id,{how:'type',formType:'doc'});
  ok('只有說法改類型不受阻',voiceFix.run.state==='done'&&!voiceFix.run.result?.blocked&&state().inputs.find(i=>i.id===voiceEvent.input.id)?.formType==='doc');
  if (voiceFix.run.result?.blocked) throw Error('只有說法仍受阻');
  const voiceShell=spawn(process.execPath,[path.join(proto,'run.mjs')],{cwd:proto,env:{...process.env,SOS_DATA:data,SOS_ADAPTER:fake,SOS_NO_OPEN:'1',SOS_SHEETS:'1'},stdio:'ignore',windowsHide:true});
  await new Promise((resolve,reject)=>{voiceShell.once('error',reject);voiceShell.once('exit',code=>code===0?resolve():reject(Error('重處理外殼失敗')));});
  const voiceRun=await complete(voiceBefore,r=>r.noteType==='doc'&&r.ref===voiceEvent.input.id.slice(3));
  if (voiceRun.state!=='done') throw Error('說法重處理失敗');
  const voiceInput=state().inputs.find(i=>i.id===voiceEvent.input.id), voicePack=voiceInput.packId&&read(path.join(data,'asks',voiceInput.packId+'.json'));
  if (voiceInput.status==='awaitingFounder') await answer(voicePack);
  ok('改類型重處理及確認後說法不重複',voiceHistory().length===1&&voiceHistory()[0].actorId==='pc-voice62'&&voiceHistory()[0].grade==='said');
  ok('說法與其他已更改事項同時存在仍擋改類型', blockedFix.run.result?.blocked==='typeNeedsReview' && blockedFix.run.result.affected.some(a=>a.id==='as-mixed62'&&a.detailKey==='f03VoiceKept') && blockedFix.run.result.affected.some(a=>a.id==='t-type-block'&&a.why==='changed'));
  const docSource = await event([{ kind: 'followUp', target: 'new', action: 'Document follow up', date: datePlus(4), why: 'Follow.' }], 'Document follow up.', [{ name: 'receipt.jpg', data: jpeg }]);
  if (!docSource.pack) throw Error('改派測試沒有確認單');
  await answer(docSource.pack);
  const originalFiles = state().inputs.find(row => row.id === docSource.input.id).files;
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:event-ok\n');
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ summary: 'Document update.', grade: 'said', read: { summary: 'Read.', highlights: [] }, contrasts: [], items: [{ kind: 'followUp', target: 'new', action: 'New document follow up', date: datePlus(8), why: 'Follow.' }] }));
  const docBefore = await seen();
  const docFix = await fix(docSource.input.id, { how: 'type', formType: 'doc' });
  const docShell = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => { docShell.once('error', reject); docShell.once('exit', resolve); });
  const docRun = await complete(docBefore, row => row.noteType === 'doc' && row.ref === docSource.input.id.slice(3));
  const docInput = state().inputs.find(row => row.id === docSource.input.id);
  const docPack = docInput.packId && read(path.join(data, 'asks', docInput.packId + '.json'));
  ok('改派文件路保留附件及確認單關聯', docFix.run.state === 'done' && docRun.state === 'done' && JSON.stringify(docInput.files) === JSON.stringify(originalFiles) && docPack?.sheet?.revisionOf === docSource.pack.id);
  await answer(docPack);
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:event-ok\n');
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ summary: 'Event update.', grade: 'said', read: { summary: 'Read.', highlights: [] }, contrasts: [], items: [{ kind: 'followUp', target: 'new', action: 'New event follow up', date: datePlus(9), why: 'Follow.' }] }));
  const eventBefore = await seen();
  const eventFix = await fix(docSource.input.id, { how: 'type', formType: 'happened' });
  const eventShell = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => { eventShell.once('error', reject); eventShell.once('exit', resolve); });
  const eventRun = await complete(eventBefore, row => row.noteType === 'event' && row.ref === docSource.input.id.slice(3));
  const eventInput = state().inputs.find(row => row.id === docSource.input.id);
  const eventPack = eventInput.packId && read(path.join(data, 'asks', eventInput.packId + '.json'));
  ok('改派事件路保留附件及確認單關聯', eventFix.run.state === 'done' && eventRun.state === 'done' && JSON.stringify(eventInput.files) === JSON.stringify(originalFiles) && eventPack?.sheet?.revisionOf === docPack.id);

  const ev = await event([{ kind: 'newActor', target: 'new', name: 'Alice Alpha', actorKind: 'customer', why: 'Met Alice.' }, { kind: 'followUp', target: 'new', action: 'Send details', date: datePlus(2), actors: ['row:r1'], why: 'Follow.' }]);
  if (!ev.pack) throw Error('事件沒有確認單');
  await answer(ev.pack);
  const confirmed = state(), task = confirmed.tasks.find(t => t.fromInput === ev.input.id);
  // 工作票 48：工作對象改經 applyChange 的 side，記在同一筆歷史的 side.actorIds，不再另起 actorIds 歷史。
  ok('真伺服器輸入及確認單建立對象歷史', !!task?.history?.some(h => h.source?.id === ev.input.id && Array.isArray(h.side?.actorIds) && h.side.actorIds.length > 0));
  const withdrawn = await fix(ev.input.id, { how: 'withdraw' });
  const after = state(), input = after.inputs.find(i => i.id === ev.input.id), timeline = after.events.find(e => e.type === 'inputFix' && e.opId === withdrawn.opId);
  ok('撤回與時間線及工作回執對應', withdrawn.run.state === 'done' && input.status === 'withdrawn' && timeline?.runId === withdrawn.run.id && withdrawn.run.result?.opId === withdrawn.opId && Array.isArray(timeline.affected) && Array.isArray(timeline.restored));
  ok('新增對象和工作已取消', withdrawn.run.result?.restored?.filter(x => x.action === 'cancel').length === 2);
  const second = await event([],'Second event.');
  const changed = await fix(second.input.id, { how: 'date', eventDate: datePlus(-1) });
  ok('改日期', changed.run.state === 'done' && state().inputs.find(i => i.id === second.input.id).eventDate === datePlus(-1) && changed.run.result.restored.length === 0);
  const assumed = await fix(second.input.id, { how: 'date', dateAssumed: true });
  ok('記不起日子保留日期', assumed.run.state === 'done' && state().inputs.find(i => i.id === second.input.id).dateAssumed === true && state().inputs.find(i => i.id === second.input.id).eventDate === datePlus(-1));
  const reroute = await fix(second.input.id, { how: 'type', formType: 'ask' });
  const rerouted = await until(() => { const x = state().inputs.find(i => i.id === second.input.id); return x?.via === 'adhoc' && x.formType === 'ask' ? x : null; });
  ok('改類型保留同一輸入', reroute.run.state === 'done' && rerouted.formTypeBy === 'founder');
  const routeShell = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => { routeShell.once('error', reject); routeShell.once('exit', resolve); });
  await until(async () => (await runs()).some(r => r.noteType === 'adhoc' && r.ref === second.input.id.slice(3) && ['done','failed'].includes(r.state)));
  await until(() => !fs.existsSync(path.join(ledger, '.lock')));
  // 損壞筆記與另一份事件同時排隊；外殼每次處理一份，下一次繼續處理事件。
  const target = await event([], 'Damaged inputfix target.');
  const damagedName = '000-f03-damaged-note-inputfix.md', normalName = '001-f03-normal-note-event.md';
  const beforeDamaged = await seen();
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:event-ok\n');
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ summary: 'Meeting update.', grade: 'said', read: { summary: 'Read.', highlights: [] }, reason: 'No changes.', contrasts: [], items: [] }));
  fs.writeFileSync(path.join(inbox, damagedName), 'kind: note\ntype: inputfix\nat: ' + new Date().toISOString() + '\n\n```json\n{"inputId":"' + target.input.id + '", invalid}\n```\n');
  fs.writeFileSync(path.join(inbox, normalName), 'kind: note\ntype: event\nat: ' + new Date().toISOString() + '\n\nNormal event.\n\n```json\n' + JSON.stringify({ date: day }) + '\n```\n');
  const runShell = async () => { const child = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true }); await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', code => code === 0 ? resolve() : reject(Error('外殼退出 ' + code))); }); };
  await runShell();
  const damaged = await complete(beforeDamaged, r => r.ref === '000-f03-damaged');
  const reason = state().inputs.find(i => i.id === target.input.id)?.failedReason;
  ok('損壞筆記封存，工作完成且輸入記下原因', !fs.existsSync(path.join(inbox, damagedName)) && damaged.state === 'done' && !damaged.error && !(damaged.steps || []).some(x => x.state === 'failed' || x.detail === reason) && reason === '這項操作已不適用，請重新讀取頁面。');
  await runShell();
  const normal = await complete(beforeDamaged, r => r.ref === '001-f03-normal');
  ok('同批正常事件可在下一次外殼處理', normal.state === 'done' && !fs.existsSync(path.join(inbox, normalName)) && !!state().inputs.find(i => i.id === 'in-001-f03-normal'));
  await runShell();
  ok('損壞筆記不會再處理', (await runs()).filter(r => r.ref === '000-f03-damaged').length === 1);
  const beforeRace = await seen(), beforeState = JSON.stringify(state());
  fs.writeFileSync(path.join(out, 'before-repeat.json'), beforeState);
  fs.writeFileSync(path.join(inbox, 'f03-repeat-note-inputfix.md'), ['kind: note','type: inputfix','at: ' + new Date().toISOString(),'','', '```json', JSON.stringify({opId:'op-repeat',inputId:ev.input.id,how:'withdraw'}),'```',''].join('\n'));
  // 啟動獨立外殼處理預先排隊的筆記。
  const shell = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => { shell.once('error', reject); shell.once('exit', resolve); });
  const failed = await complete(beforeRace, r => r.noteType === 'inputfix');
  fs.writeFileSync(path.join(out, 'after-repeat.json'), JSON.stringify(state()));
  const business = x => { const v = JSON.parse(x); delete v.revision; delete v.runs; delete v.health; delete v.updatedAt; return JSON.stringify(v); };
  ok('已撤回輸入重新核對失敗且業務資料不變', failed.state === 'failed' && business(JSON.stringify(state())) === business(beforeState));
  const repeatCount = (await runs()).filter(r => r.ref === 'f03-repeat').length;
  const shell2 = spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true });
  await new Promise((resolve, reject) => { shell2.once('error', reject); shell2.once('exit', resolve); });
  ok('排隊筆記只處理一次', (await runs()).filter(r => r.ref === 'f03-repeat').length === repeatCount && repeatCount === 1);
  // 使用獨立名單，驗證別名撤回與改類型後的真實重處理。
  const aliasState = state();
  aliasState.company.actors = [{ id: 'pc-alias63b', name: '何志明', label: '何志明', kind: 'customer', aliases: [], status: 'active', addedFrom: 'event', fromMilestoneIds: [] }];
  fs.writeFileSync(stateFile, JSON.stringify(aliasState));
  const aliasItem = name => ({ kind: 'newActor', target: 'new', name, actorKind: 'customer', why: '對方出現在原話。' });
  const confirmAlias = async name => {
    const e = await event([aliasItem(name)], name + '來電。');
    const q = e.pack?.questions.find(x => x.row?.kind === 'newActor');
    if (!q || !q.sameThing) throw Error('別名測試沒有相似對象行');
    await answer(e.pack, x => x.id === q.id ? { choice: 'retarget', target: 'pc-alias63b' } : { choice: 'accept' });
    const current = state().inputs.find(i => i.id === e.input.id);
    ok('確認單效果保留別名及原對象', current.effects.some(x => x.how === 'alias' && x.alias === name && x.targetId === 'pc-alias63b'));
    return e;
  };
  const aliasWithdraw = await confirmAlias('何志明校長');
  const aliasReceipt = await fix(aliasWithdraw.input.id, { how: 'withdraw' });
  const a63 = state().company.actors;
  ok('撤回列出保留別名且名單不變', aliasReceipt.run.state === 'done' && aliasReceipt.run.result?.affected?.some(x => x.detailKey === 'f03AliasKept' && x.detailVars?.alias === '何志明校長' && x.detailVars?.actor === '何志明') && a63.length === 1 && a63[0].status === 'active' && a63[0].aliases.includes('何志明校長'));
  const aliasType = await confirmAlias('何志明老師');
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:event-ok\n');
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ summary: '重新讀取。', grade: 'said', read: { summary: '已讀。', highlights: [] }, contrasts: [], items: [aliasItem('何志明老師')] }));
  const aliasBefore = await seen(), aliasFix = await fix(aliasType.input.id, { how: 'type', formType: 'doc' });
  ok('保留別名不擋改類型', aliasFix.run.state === 'done' && !aliasFix.run.result?.blocked && aliasFix.run.result?.affected?.some(x => x.detailKey === 'f03AliasKept'));
  if (aliasFix.run.result?.blocked) throw Error('別名改類型受阻');
  await runShell();
  const aliasRun = await complete(aliasBefore, r => r.noteType === 'doc' && r.ref === aliasType.input.id.slice(3));
  const aliasInput = state().inputs.find(i => i.id === aliasType.input.id);
  const rePack = aliasInput.packId && aliasInput.packId !== aliasType.pack.id ? read(path.join(data, 'asks', aliasInput.packId + '.json')) : null;
  const afterAliasType = state().company.actors;
  ok('改類型重處理沒有新對象行或重複對象', aliasRun.state === 'done' && !rePack?.questions?.some(q => q.row?.kind === 'newActor') && afterAliasType.length === 1 && afterAliasType[0].id === 'pc-alias63b' && afterAliasType[0].aliases.includes('何志明老師'));
  // 較新確認單撤回提示不應阻擋同一輸入改類型。
  const newerType = await event([], '較新單改類型測試。');
  const newerPack = { ...e07.pack, id: 'ask-ticket68-new', sheet: { inputId: newerType.input.id }, questions: [] };
  const olderPack = { ...e07.pack, id: 'ask-ticket68-old', sheet: { inputId: 'in-ticket68-old' }, questions: [{ id: 'r2', row: { kind: 'followUp', target: 't-ticket68', targetTitle: '舊工作' }, closed: { status: 'superseded', reasonKey: 'newerSheet', by: { packId: newerPack.id, qId: 'r1' }, at: new Date().toISOString() } }] };
  const olderPath = path.join(data, 'asks', olderPack.id + '.json');
  fs.writeFileSync(path.join(data, 'asks', newerPack.id + '.json'), JSON.stringify(newerPack));
  fs.writeFileSync(olderPath, JSON.stringify(olderPack));
  const newerFix = await fix(newerType.input.id, { how: 'type', formType: 'doc' });
  const newerAffected = newerFix.run.result?.affected || [];
  ok('只有較新單收起提示時改類型不受阻，舊行保持收起', newerFix.run.state === 'done' && !newerFix.run.result?.blocked && newerAffected.length === 1 && newerAffected[0].detailKey === 'f03NewerClosed' && newerAffected[0].detailVars?.title === '舊工作' && state().inputs.find(i => i.id === newerType.input.id)?.formType === 'doc' && JSON.stringify(read(olderPath).questions[0].closed) === JSON.stringify(olderPack.questions[0].closed));
} catch (e) { ok('測試流程：' + String(e.stack || e), false); }
finally {
  if (server && server.exitCode === null && server.signalCode === null) { const end = new Promise(r => server.once('exit', r)); server.kill(); await Promise.race([end, wait(5000)]); }
  ok('測試伺服器已關閉', !server || server.exitCode !== null || server.signalCode !== null);
  fs.writeFileSync(path.join(out, 'server.log'), log);
  console.log(`${checks.filter(Boolean).length}/${checks.length} passed`);
  if (checks.some(x => !x)) process.exitCode = 1;
}
