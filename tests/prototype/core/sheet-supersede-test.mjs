// 工作票 77：較新確認單收起舊單後，核對舊輸入狀態。
// 用法：node sheet-supersede-test.mjs <原型> <輸出> <埠> <假 AI 設定檔>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { oldInstall } from '../fixtures/old-install.mjs';
import { assertTestOut } from '../lib/out-guard.mjs';
import { certifyDirect, usePass, forgetPass } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, adapterArg] = process.argv.slice(2);
assert.ok(protoArg && outArg && portArg && adapterArg, '需要原型、輸出、埠及假 AI 設定檔');
const proto = path.resolve(protoArg), OUT = path.resolve(outArg), adapter = path.resolve(adapterArg), port = Number(portArg);
assert.ok(Number.isInteger(port) && port >= 1025 && port <= 65534, '埠須為有效埠號（由呼叫者分配，例如 run-all）');
assert.ok(!fs.existsSync(OUT), '輸出資料夾已存在');
assertTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const base = `http://127.0.0.1:${port}`;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (fn, timeout = 90000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const value = await fn(); if (value) return value; await sleep(300); }
  throw new Error('等候逾時');
};
function listeners() {
  const result = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) throw new Error('無法查詢埠');
  return result.stdout.split(/\r?\n/).filter(line => /LISTENING/i.test(line) && new RegExp(`:${port}\\s`).test(line)).map(line => line.trim().split(/\s+/).at(-1));
}
async function request(route, body) {
  const response = await fetch(base + route, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
  return { code: response.status, json: await response.json() };
}
async function idle(w) {
  const ledger = path.join(w.data, 'ledger'), inbox = path.join(w.data, 'founder', 'inbox'), replies = path.join(w.data, 'founder', 'replies');
  await sleep(600);
  await until(() => {
    if (fs.existsSync(path.join(ledger, '.lock'))) return false;
    if (fs.existsSync(inbox) && fs.readdirSync(inbox).some(f => !f.startsWith('.'))) return false;
    const ops = path.join(ledger, 'founder-ops.json');
    if (fs.existsSync(ops) && read(ops).length) return false;
    if (fs.readdirSync(ledger).some(f => /^\.founder-ops-/.test(f))) return false;
    return !(fs.existsSync(replies) && fs.readdirSync(replies).some(f => f.endsWith('.md')));
  });
  await sleep(800);
  await until(() => !fs.existsSync(path.join(ledger, '.lock')));
}
async function world(name, enabled) {
  const data = path.join(OUT, name, 'data');
  fs.mkdirSync(data, { recursive: true });
  oldInstall(data, proto);
  await certifyDirect(data, proto, adapter);
  const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_SHEETS: enabled ? '1' : '0', SOS_FACT_MERGE: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(OUT, 'no-real-codex-auth.json') };
  const seed = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
  if (seed.error || seed.status !== 0) throw new Error('建立場景失敗：' + (seed.error?.message || seed.status));
  const stateFile = path.join(data, 'ledger', 'state.json'), state = () => read(stateFile), save = value => write(stateFile, value);
  const s = state();
  s.company.actors = [...(s.company.actors || []), { id: 'ac-x', name: '陳經理', label: '陳經理', kind: 'customer', aliases: [], status: 'active', addedFrom: 'event', fromMilestoneIds: [] }];
  s.peopleSync = { ...(s.peopleSync || {}), for: 'test' }; s.rolesSync = { for: 'test' }; save(s);
  const ivId = s.interviews?.packId;
  assert.ok(ivId && fs.existsSync(path.join(data, 'asks', ivId + '.json')), '訪問包未放出');
  if (listeners().length) throw new Error('指定埠已有監聽程序');
  const server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore', windowsHide: true });
  let error; server.on('error', e => { error = e; });
  const w = { data, state, save, server, ivId };
  try {
    await until(async () => {
      if (error) throw error;
      if (server.exitCode !== null) throw new Error('伺服器已退出：' + server.exitCode);
      const pids = listeners();
      if (pids.some(pid => pid !== String(server.pid))) throw new Error('指定埠不屬於本測試程序');
      if (!pids.length) return false;
      try { return (await fetch(base + '/api/health')).ok; } catch { return false; }
    }, 30000);
    await usePass(base);
    return w;
  } catch (e) { await stop(w); throw e; }
}
async function stop(w) {
  if (!w) return;
  forgetPass(base);
  if (w.server.exitCode === null && w.server.signalCode === null) {
    const ended = new Promise(resolve => w.server.once('exit', resolve));
    w.server.kill();
    await Promise.race([ended, sleep(5000)]);
    if (w.server.exitCode === null && w.server.signalCode === null) throw new Error('本測試伺服器未退出');
  }
}
async function intake(w, items, date, text) {
  write(path.join(w.data, 'replay-event.json'), { summary: '測試事件記錄。', grade: 'said', read: { summary: '已閱讀事件資料。', highlights: [] }, contrasts: [], items });
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/intake', { kind: 'note', type: 'event', text, date });
  assert.equal(sent.code, 202);
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'note' && ['done', 'failed'].includes(r.state)));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
  await idle(w);
  const input = w.state().inputs.find(i => i.id === 'in-' + sent.json.id);
  assert.ok(input, '找不到事件輸入');
  return { input, pack: input.packId ? read(path.join(w.data, 'asks', input.packId + '.json')) : null };
}
async function answer(w, pack) {
  const view = await request('/api/ask?id=' + encodeURIComponent(pack.id));
  assert.equal(view.code, 200);
  const answers = pack.questions.map(q => ({ id: q.id, value: q.value == null || q.value === '' ? (q.options || [])[0]?.text || '沒有' : q.value, ...(pack.type === 'changeList' && q.kind !== 'money' ? { choice: 'accept' } : {}) }));
  const now = new Date().toISOString();
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: now, batch: answers.map(a => a.id), answers, ...(pack.type === 'changeList' ? { sheet: { basisDate: '2026-11-13', basisAssumed: false } } : {}) };
  const text = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + view.json.hash, 'batch: false', 'shownAt: ' + now, '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/submit', { kind: 'ask-answer', ref: pack.id, text });
  assert.equal(sent.code, 200, JSON.stringify(sent.json));
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'ask' && r.ref === pack.id && ['done', 'failed'].includes(r.state)));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
  await idle(w);
}
const pack = (w, id) => read(path.join(w.data, 'asks', id + '.json'));
const history = (w, id) => (w.state().company.assumptions.find(a => a.id === id)?.history || []).filter(h => h.actorId === 'ac-x');
let failed = false;
async function scenario(name, enabled, run) {
  let w;
  try { w = await world(name, enabled); await run(w); console.log('PASS ' + name); }
  catch (e) { failed = true; console.log('FAIL ' + name + '：' + String(e.stack || e)); }
  finally { try { await stop(w); } catch (e) { failed = true; console.log('FAIL 停止伺服器：' + e.message); } }
}
for (const mode of ['same', 'diff']) await scenario('新單收起舊單：' + mode, true, async w => {
  const st = w.state();
  st.tasks = [...(st.tasks || []), { id:'t-64', title:'寄報價給甲農場', owner:'founder', status:'planned', dueAt:'2026-11-30', basisDate:'2026-11-01', history:[{ at:'2026-11-01T10:00:00+00:00', by:'founder', how:'add', basisDate:'2026-11-01', basisAssumed:false, source:{kind:'op',id:'seed'} }] }];
  w.save(st);
  const fu = date => ({kind:'followUp',target:'t-64',action:'寄報價給甲農場',date,why:'對方確認寄報價期限。'});
  const a = await intake(w,[fu(mode==='same'?'2026-12-05':'2026-12-01')],'2026-11-05','11 月 5 日甲農場談寄報價期限。');
  assert.ok(a.pack, '舊確認單不存在');
  const b = await intake(w,[fu('2026-12-05')],'2026-11-13','11 月 13 日甲農場確認十二月五日前寄報價。');
  assert.ok(b.pack, '新確認單不存在');
  const old = pack(w,a.pack.id); assert.ok(old.questions.length && old.questions.every(q=>q.closed?.reasonKey==='newerSheet'), '舊題未全部收起');
  if (w.state().inputs.find(i=>i.id===b.input.id).status !== 'processed') await answer(w,b.pack);
  const input = w.state().inputs.find(i=>i.id===a.input.id);
  assert.equal(input.status,'processed'); assert.ok(input.processedAt);
  assert.ok((input.effects||[]).some(e=>e.targetKind==='dated' && e.change.includes('較新的確認單')),'缺少較新確認單效果');
});
if (failed) process.exitCode = 1;
