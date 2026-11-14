// 用法：node supplement-state-test.mjs <原型資料夾> <輸出資料夾> <埠> <假 adapter>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import { assertTestOut } from '../lib/out-guard.mjs';
import { usePass, certifyDirect, seedCompany } from '../lib/testkit.mjs';

const [protoArg, outArg, port, fake] = process.argv.slice(2);
assert.ok(protoArg && outArg && port && fake);
const proto = path.resolve(protoArg), out = assertTestOut(outArg), data = path.join(out, 'data');
assert.ok(!fs.existsSync(out));
fs.mkdirSync(out, { recursive: true });
seedCompany(data, proto);
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); };
const stateFile = path.join(data, 'ledger', 'state.json');
const page = JSON.parse(fs.readFileSync(path.join(data, 'company', 'page.json'), 'utf8'));
write(path.join(data, 'ledger', 'confirmed.json'), { company: page.company.name, pageId: page.page.id, confirmedAt: new Date().toISOString(), order: page.path.milestones.map(m => m.id), values: {}, edits: [] });
const state = { schemaVersion: 1, intake: { state: 'complete' }, tasks: [], events: [], milestones: [], interviews: { applied: {} }, company: { actors: [], assumptions: [] }, inputs: [{ id: 'in-original', corrections: [] }] };
const save = () => write(stateFile, state);
save();
fs.writeFileSync(path.join(data, 'ledger', '.lock'), String(process.pid));
const fixture = JSON.parse(fs.readFileSync(new URL('../fixtures/changelist/sample-pack.json', import.meta.url), 'utf8'));
const pack = { ...fixture, id: 'ask-f47', sheet: { ...fixture.sheet, inputId: 'in-original' } };
write(path.join(data, 'asks', pack.id + '.json'), pack);
await certifyDirect(data, proto, fake);
const base = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: 'ignore', windowsHide: true });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const api = async (route, body) => { const response = await fetch(base + route, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? undefined : { 'Content-Type': 'application/json', Origin: base }, body: body === undefined ? undefined : JSON.stringify(body) }); return { code: response.status, json: await response.json() }; };
const ask = async () => (await api('/api/ask?id=' + pack.id)).json;
const send = async text => api('/api/intake', { kind: 'note', type: 'event', text, supplementOf: pack.id });
const inbox = path.join(data, 'founder', 'inbox');
const files = () => fs.readdirSync(inbox).sort();
const corrections = state.inputs[0].corrections;
const results = [];
async function check(name, fn) { try { await fn(); results.push(true); console.log('PASS ' + name); } catch (error) { results.push(false); console.log('FAIL ' + name + ': ' + error.message); } }
try {
  let ready = false;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base + '/api/health')).ok) { ready = true; break; } } catch {} await sleep(250); }
  assert.ok(ready); await usePass(base);
  await check('沒有補充不附狀態', async () => assert.equal((await ask()).supplement, undefined));
  corrections.push({ how: 'supplement', at: '2026-11-13T12:00:00Z', status: 'running' }, { how: 'supplement', at: '2026-11-12T12:00:00Z', status: 'done' }); save();
  await check('按時間取最近的處理中補充', async () => assert.deepEqual((await ask()).supplement, { inputId: 'in-original', state: 'running' }));
  await check('處理中拒收且不寫筆記', async () => { const before = files(), r = await send('第二次補充'); assert.equal(r.code, 409); assert.equal(r.json.error, 'busy'); assert.deepEqual(files(), before); });
  corrections[0].status = 'failed'; save();
  await check('失敗顯示狀態', async () => assert.equal((await ask()).supplement.state, 'failed'));
  corrections[0].status = 'done'; save();
  await check('完成不附狀態', async () => assert.equal((await ask()).supplement, undefined));
  const retryText = '同一句補充失敗後重試';
  const beforeRetry = files();
  let firstSupplement;
  await check('同句補充首次收件新增筆記', async () => {
    firstSupplement = await send(retryText);
    assert.equal(firstSupplement.code, 202); assert.notEqual(firstSupplement.json.duplicate, true);
    assert.deepEqual(files().filter(f => !beforeRetry.includes(f)), [firstSupplement.json.id + '-note-event.md']);
  });
  await check('同句補充待處理時仍回 409', async () => {
    const before = files(), r = await send(retryText);
    assert.equal(r.code, 409); assert.equal(r.json.error, 'busy'); assert.deepEqual(files(), before);
  });
  fs.renameSync(path.join(inbox, firstSupplement.json.id + '-note-event.md'), path.join(data, 'first-supplement.md'));
  corrections.push({ how: 'supplement', status: 'failed', at: '2026-11-14T12:00:00Z' }); save();
  await check('同句補充失敗後重試新增筆記', async () => {
    const before = files(), r = await send(retryText);
    assert.equal(r.code, 202); assert.notEqual(r.json.duplicate, true); assert.notEqual(r.json.id, firstSupplement.json.id);
    assert.deepEqual(files().filter(f => !before.includes(f)), [r.json.id + '-note-event.md']);
    fs.renameSync(path.join(inbox, r.json.id + '-note-event.md'), path.join(data, 'retry-supplement.md'));
  });
  corrections.pop(); save();
  await check('一般輸入同句仍視為重複', async () => {
    const body = { kind: 'note', type: 'event', text: '一般輸入同句重複對照' };
    const before = files(), first = await api('/api/intake', body), again = await api('/api/intake', body);
    assert.equal(first.code, 202); assert.equal(again.code, 202); assert.equal(again.json.duplicate, true); assert.equal(again.json.id, first.json.id);
    assert.deepEqual(files().filter(f => !before.includes(f)), [first.json.id + '-note-event.md']);
    fs.renameSync(path.join(inbox, first.json.id + '-note-event.md'), path.join(data, 'ordinary-input.md'));
  });
  const queued = path.join(inbox, 'f47-note-event.md');
  fs.writeFileSync(queued, 'kind: note\n\n原文\n\n```json\n' + JSON.stringify({ supplementOf: pack.id }) + '\n```\n');
  await check('待處理筆記顯示處理中', async () => assert.equal((await ask()).supplement.state, 'running'));
  await check('待處理筆記拒收且不寫筆記', async () => { const before = files(), r = await send('再補充'); assert.equal(r.code, 409); assert.equal(r.json.error, 'busy'); assert.deepEqual(files(), before); });
  const next = { ...pack, id: 'ask-f47-next', sheet: { ...pack.sheet, revisionOf: pack.id } };
  write(path.join(data, 'asks', next.id + '.json'), next);
  await check('已有新包不附補充狀態', async () => { const r = await ask(); assert.equal(r.supersededBy, next.id); assert.equal(r.supplement, undefined); });
  fs.unlinkSync(path.join(data, 'asks', next.id + '.json'));
  fs.unlinkSync(queued);
  // 在沒有收件時啟動外殼，分別核對中斷及等待恢復的紀錄。
  corrections[0].status = 'running'; corrections[0].runId = 'interrupted-57';
  state.inputs.push({ id: 'in-waiting', corrections: [{ how: 'supplement', at: '2026-11-13T12:00:00Z', status: 'running', runId: 'waiting-original-57' }] });
  Object.assign(state.inputs[0], { status: 'awaitingFounder', via: 'event', file: 'original.md', files: [], effects: [], eventDate: '2026-11-12' });
  state.milestones = [{ id: 'm57', state: 'active' }]; save();
  fs.writeFileSync(path.join(data, 'original.md'), 'kind: note\n\n原始內容');
  write(path.join(data, 'ledger', 'status.json'), { runs: [{ id: 'waiting-retry-57', state: 'waiting', supplementRunId: 'waiting-original-57', steps: [] }] });
  fs.unlinkSync(path.join(data, 'ledger', '.lock'));
  const shellEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' };
  const startShell = () => spawn(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: shellEnv, stdio: 'ignore', windowsHide: true });
  const firstShell = startShell();
  const [firstCode] = await once(firstShell, 'exit'); assert.equal(firstCode, 0);
  const current = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  await check('啟動後中斷補充變失敗', async () => assert.equal(current().inputs.find(i => i.id === 'in-original').corrections[0].status, 'failed'));
  await check('等待恢復的補充保持處理中', async () => assert.equal(current().inputs.find(i => i.id === 'in-waiting').corrections[0].status, 'running'));
  fs.writeFileSync(path.join(data, 'ledger', '.lock'), String(process.pid));
  fs.writeFileSync(path.join(data, 'fake-mode.txt'), 'event:slow\n');
  await check('失敗後容許再補充', async () => assert.equal((await send('失敗後再補充')).code, 202));
  fs.unlinkSync(path.join(data, 'ledger', '.lock'));
  const worker = startShell();
  try {
    let running = null;
    for (let i = 0; i < 160; i++) {
      const status = JSON.parse(fs.readFileSync(path.join(data, 'ledger', 'status.json'), 'utf8'));
      const candidate = status.runs.find(r => r.noteType === 'event' && r.state === 'running' && r.steps?.some(s => s.key === 'ai' && s.state === 'running'));
      if (candidate) { running = candidate; break; }
      await sleep(100);
    }
    await check('筆記移出後 AI 期間原輸入已處理中', async () => {
      assert.ok(running); assert.ok(!files().some(f => f.endsWith('-note-event.md')));
      const rows = current().inputs.find(i => i.id === 'in-original').corrections.filter(c => c.runId === running.id);
      assert.equal(rows.length, 1); assert.equal(rows[0].status, 'running'); assert.equal((await ask()).supplement.state, 'running');
    });
    await check('AI 期間再補充回 409', async () => { const r = await send('處理期間再補充'); assert.equal(r.code, 409); assert.equal(r.json.error, 'busy'); });
  } finally {
    if (worker.exitCode === null) await once(worker, 'exit');
  }
} finally {
  if (server.exitCode === null) { server.kill(); await once(server, 'exit'); }
}
// 補充與答案同時排隊，答案先處理後補充轉為獨立輸入。
await check('已答確認單的排隊補充轉為新輸入', async () => {
  const { oldInstall } = await import('../fixtures/old-install.mjs');
  const { pinInterviewDay } = await import('../lib/interview-pin.mjs');
  const { forgetPass } = await import('../lib/testkit.mjs');
  const { spawnSync } = await import('node:child_process');
  const data2 = path.join(out, 'race', 'data'); fs.mkdirSync(data2, { recursive: true }); oldInstall(data2, proto);
  const env2 = { ...process.env, SOS_DATA: data2, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(out, 'no-auth.json') };
  await certifyDirect(data2, proto, fake);
  const seed = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: env2, stdio: 'ignore', windowsHide: true }); assert.equal(seed.status, 0);
  const state2 = path.join(data2, 'ledger', 'state.json'), read2 = () => JSON.parse(fs.readFileSync(state2, 'utf8'));
  const initial = read2(); pinInterviewDay(initial, data2); initial.peopleSync = { for:'test' }; initial.rolesSync = { for:'test' }; write(state2, initial);
  fs.writeFileSync(path.join(data2, 'fake-mode.txt'), 'event:event-ok\n');
  write(path.join(data2, 'replay-event.json'), { summary:'已整理輸入。', read:{summary:'已閱讀輸入。',highlights:[]}, reason:'沒有其他建議。', contrasts:[], items:[{kind:'followUp',target:'new',action:'安排會議',date:'2026-12-20',why:'需要跟進。'}] });
  let srv;
  const start = async () => { srv=spawn(process.execPath,[path.join(proto,'server.mjs'),'--port',String(port)],{cwd:proto,env:env2,stdio:'ignore',windowsHide:true}); for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok){await usePass(base);return;}}catch{} await sleep(200);} throw Error('伺服器未就緒'); };
  const stop = async () => { forgetPass(base); if(srv && srv.exitCode===null && srv.signalCode===null){const ended=once(srv,'exit');srv.kill();await ended;} srv=null; };
  const req = async (route, body) => {const r=await fetch(base+route,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify(body)});return {code:r.status,json:await r.json()};};
  const wait = async fn => {for(let i=0;i<300;i++){const x=await fn();if(x)return x;await sleep(200);}throw Error('等候逾時');};
  const lock2=path.join(data2,'ledger','.lock');
  const shell2=async()=>{await stop();fs.unlinkSync(lock2);const child=spawn(process.execPath,[path.join(proto,'run.mjs')],{cwd:proto,env:env2,stdio:'ignore',windowsHide:true});const [code]=await once(child,'exit');assert.equal(code,0);fs.writeFileSync(lock2,String(process.pid));};
  try {
    forgetPass(base); await start(); const sent=await req('/api/intake',{kind:'note',type:'event',text:'與客戶會面。',date:'2026-11-13'}); assert.equal(sent.code,202);
    const original=await wait(()=>{const i=(read2().inputs || []).find(x=>x.id==='in-'+sent.json.id);return i?.packId?i:null;});
    const p=JSON.parse(fs.readFileSync(path.join(data2,'asks',original.packId+'.json'),'utf8'));
    fs.writeFileSync(lock2,String(process.pid));
    const sup=await req('/api/intake',{kind:'note',type:'event',text:'補充：對方同意二十人參加。',supplementOf:p.id}); assert.equal(sup.code,202);
    const view=await req('/api/ask?id='+encodeURIComponent(p.id)); const answers=p.questions.filter(q=>!q.closed).map(q=>({id:q.id,value:q.value,...(p.type==='changeList'&&q.kind!=='money'?{choice:'accept'}:{})}));
    const machine={format:'startup-os.ask-reply/0.1',pack:p.id,confirmedAt:new Date().toISOString(),batch:answers.map(a=>a.id),answers,...(p.type==='changeList'?{sheet:{basisDate:'2026-11-13',basisAssumed:false}}:{})};
    const reply=['kind: ask-answer','ref: '+p.id,'option: confirm','rev: 1','hash: '+view.json.hash,'batch: false','shownAt: '+new Date().toISOString(),'','```json',JSON.stringify(machine),'```',''].join('\n');
    const ans=await req('/api/submit',{kind:'ask-answer',ref:p.id,text:reply}); assert.equal(ans.code,200); await sleep(800);
    await shell2(); await shell2(); await start();
    const st=read2(), redirect=st.inputs.find(i=>i.id===original.id).corrections.find(c=>c.how==='supplement'&&c.redirectInputId==='in-'+sup.json.id);
    assert.equal(redirect?.status,'done'); assert.equal(st.inputs.find(i=>i.id==='in-'+sup.json.id)?.status,'processed');
    assert.equal(st.inputs.find(i=>i.id==='in-'+sup.json.id)?.eventDate,original.eventDate);
    assert.equal(st.inputs.find(i=>i.id==='in-'+sup.json.id)?.dateAssumed,original.dateAssumed);
    assert.equal(st.inputs.find(i=>i.id==='in-'+sup.json.id)?.supplementOfInputId,original.id);
    const status=await req('/api/status'); assert(status.json.runs.some(r=>r.ref===sup.json.id&&r.state==='done')); assert(!status.json.runs.some(r=>r.ref===sup.json.id&&r.state==='failed'));
    assert.notEqual((await req('/api/ask?id='+encodeURIComponent(p.id))).json.supplement?.state,'failed');
  } finally { if(fs.existsSync(lock2)) fs.unlinkSync(lock2); await stop(); }
});
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(value => !value)) process.exitCode = 1;
