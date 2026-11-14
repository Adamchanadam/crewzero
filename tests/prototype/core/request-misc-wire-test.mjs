// 伺服器及外殼的確認單雜項行端到端驗收。
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';
import { oldInstall } from '../fixtures/old-install.mjs';
import { pinInterviewDay } from '../lib/interview-pin.mjs';
import { certifyDirect, usePass } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, adapter] = process.argv.slice(2);
const proto = path.resolve(protoArg), out = assertTestOut(outArg), port = Number(portArg);
if (fs.existsSync(out) || !adapter || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('需要全新輸出目錄、假轉接器及指定範圍內的埠');
await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', reject); probe.listen(port, '127.0.0.1', () => probe.close(resolve)); });
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data');
fs.mkdirSync(data, { recursive: true });
oldInstall(data, proto);
const lib = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
const { requestMiscQuestions } = await import(pathToFileURL(path.join(proto, 'request-misc.mjs')).href);
const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' };
const stateFile = path.join(data, 'ledger', 'state.json');
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const write = (f, x) => fs.writeFileSync(f, JSON.stringify(x, null, 2));
const state = () => read(stateFile);
const runs = () => read(path.join(data, 'ledger', 'status.json')).runs || [];
const answerFile = id => path.join(data, 'ledger', 'answers', id + '.json');
const answers = id => read(answerFile(id)).answers;
const base = `http://127.0.0.1:${port}`, sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [], ok = (name, pass, detail = '') => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass || !detail ? '' : '：' + detail)); };
const get = async p => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
async function waitFor(fn, ms = 45000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(250); } throw new Error('等候處理逾時'); }
async function submit(pack, rows, amend) {
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: lib.localIso(), batch: rows.map(x => x.id), answers: rows, ...(amend ? { amend } : {}) };
  const head = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + lib.packHash(pack), 'batch: true', 'shownAt: ' + lib.localIso()];
  return post('/api/submit', { kind: 'ask-answer', ref: pack.id, text: head.join('\n') + '\n\n# 答案\n\n```json\n' + JSON.stringify(machine) + '\n```\n' });
}
function makePack(id, type = 'adhoc', close = false) {
  const input = { id: 'in-' + id, eventDate: '2026-11-12', dateAssumed: false, effects: [], status: 'waiting' };
  const s = state(); s.inputs = [...(s.inputs || []), input]; write(stateFile, s);
  const misc = requestMiscQuestions([{ text: '雜項甲獨特文字', reason: 'noKind' }, { text: '雜項乙獨特文字', reason: 'badShape' }, { text: '雜項丙獨特文字', reason: 'noKind' }], s, { input, now: lib.localIso() });
  if (close) misc[2].closed = { status: 'superseded', reasonKey: 'stale' };
  const pack = { id, title: '雜項接線測試', request: { type, noteId: id }, sheet: { inputId: input.id }, next: { task: '依一般題繼續工作' }, questions: [{ id: 'a1', ask: '一般問題甲', kind: 'text' }, { id: 'a2', ask: '一般問題乙', kind: 'text' }, ...misc] };
  write(path.join(data, 'asks', id + '.json'), pack); return pack;
}
async function accepted(pack, rows) {
  const before = runs().map(x => x.id), r = await submit(pack, rows);
  if (r.status !== 200) throw new Error('答案未獲接收：' + JSON.stringify(r));
  const run = await waitFor(() => runs().find(x => !before.includes(x.id) && x.ref === pack.id && ['done', 'failed'].includes(x.state)));
  await waitFor(async () => { const status = await get('/api/status'); return !status.busy && !status.pending.length; });
  return run;
}
let srv;
try {
  await certifyDirect(data, proto, adapter);
  const init = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 90000, windowsHide: true });
  if (init.status !== 0) throw new Error('初始化外殼失敗：' + String(init.error || init.stderr || init.stdout || init.status).slice(-500));
  const s = state(); pinInterviewDay(s, data); s.peopleSync = { ...(s.peopleSync || {}), pending: [] }; write(stateFile, s);
  srv = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore', windowsHide: true });
  await usePass(base);
  const regular = [{ id: 'a1', value: '一般答案甲' }, { id: 'a2', value: '一般答案乙' }];
  const p = makePack('f28-explicit');
  const invalid = await submit(p, [{ id: 'm1', value: 'maybe' }]);
  const invalidResent = await submit(p, [{ id: 'm1', value: 'accept', choice: 'accept', resent: true }]);
  ok('無效答案及接受時重交均拒收', invalid.status === 400 && invalidResent.status === 400, JSON.stringify([invalid, invalidResent]));
  const rows = [...regular, { id: 'm1', value: 'accept', choice: 'accept' }, { id: 'm2', value: 'skip', choice: 'skip' }, { id: 'm3', value: 'skip', choice: 'skip', resent: true }];
  const run = await accepted(p, rows), st = state(), input = st.inputs.find(x => x.id === p.sheet.inputId), saved = answers(p.id);
  ok('接受寫入雜項及輸入效果', run.state === 'done' && st.misc.some(x => x.id === 'mi-f28-explicit-f28-explicit-m1') && input.effects.filter(x => x.rowId === 'm1' && x.how === 'add').length === 1, JSON.stringify(run));
  ok('略過及重新交給 Zero 不寫入，並保存欄位', !st.misc.some(x => x.id.includes(p.id + '-m2') || x.id.includes(p.id + '-m3')) && saved.m2.value === 'skip' && saved.m3.choice === 'skip' && saved.m3.resent === true);
  const cap = await get('/api/ask?id=' + p.id);
  ok('改答能力表拒絕雜項', JSON.stringify(cap.amend?.m1) === JSON.stringify({ ok: false, why: 'type' }));
  const amend = await submit(p, [{ id: 'm1', value: 'skip', choice: 'skip' }], { qid: 'm1', prev: 'accept' });
  ok('改答經能力表拒收', amend.status === 400 && amend.body.why === 'type', JSON.stringify(amend));
  const sandbox = path.join(data, 'sandbox', run.id);
  const answerText = fs.readFileSync(path.join(sandbox, 'answers.md'), 'utf8'), aiPack = read(path.join(sandbox, 'pack.json'));
  ok('交給 Zero 的答案和題包不含雜項', answerText.includes('一般問題甲') && !answerText.includes('雜項甲獨特文字') && aiPack.questions.every(q => q.row?.op !== 'misc'));
  const replay = await accepted(p, rows), again = state(), effects = again.inputs.find(x => x.id === p.sheet.inputId).effects;
  ok('重送不重複寫入及效果', replay.state === 'done' && again.misc.filter(x => x.id === 'mi-f28-explicit-f28-explicit-m1').length === 1 && effects.filter(x => x.packId === p.id).length === input.effects.filter(x => x.packId === p.id).length);
  const automatic = makePack('f28-auto', 'adhoc', true), autoRun = await accepted(automatic, regular), autoState = state(), autoAnswers = answers(automatic.id), autoInput = autoState.inputs.find(x => x.id === automatic.sheet.inputId);
  ok('未送出雜項按建議寫入並保存自動答案', autoRun.state === 'done' && ['m1', 'm2'].every(id => autoAnswers[id]?.auto === true && autoState.misc.some(x => x.id === `mi-f28-auto-f28-auto-${id}`)));
  ok('收起的雜項不寫入且不阻礙完成', !autoState.misc.some(x => x.id === 'mi-f28-auto-f28-auto-m3') && !autoAnswers.m3 && autoInput.status === 'processed');
  const order = makePack('f28-order', 'order', true), orderRun = await accepted(order, regular);
  ok('想改計劃亦接上預設寫入', orderRun.state === 'done' && answers(order.id).m1?.auto === true && state().misc.some(x => x.id === 'mi-f28-order-f28-order-m1'));
} catch (e) { ok('流程出錯', false, String(e.stack || e)); }
finally {
  if (srv) { const ended = new Promise(resolve => srv.once('exit', resolve)); if (srv.exitCode === null && srv.signalCode === null) { srv.kill(); await Promise.race([ended, sleep(5000)]); } if (srv.exitCode === null && srv.signalCode === null) ok('伺服器已關閉', false); }
  const passed = results.filter(Boolean).length; console.log(`${passed}/${results.length} passed`); if (passed !== results.length) process.exitCode = 1;
}
