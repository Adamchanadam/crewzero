// 改答端到端：舊答案先由伺服器及外殼的正式處理器寫入。
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';
import { oldInstall } from '../fixtures/old-install.mjs';
import { usePass } from '../lib/testkit.mjs';
// 初始化外殼可能已放出訪問包（例如星期六放下星期一的訪問）；固定訪問日時一併收走
import { pinInterviewDay } from '../lib/interview-pin.mjs';

const [protoArg, outArg, portArg, adapter] = process.argv.slice(2);
const proto = path.resolve(protoArg), out = assertTestOut(outArg), port = Number(portArg);
if (fs.existsSync(out) || !adapter || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('需要全新輸出目錄、假轉接器及有效的埠');
await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', reject); probe.listen(port, '127.0.0.1', () => probe.close(resolve)); });
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data');
for (const dir of ['company', 'ledger']) fs.mkdirSync(path.join(data, dir), { recursive: true });
oldInstall(data, proto);
const lib = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
const people = await import(pathToFileURL(path.join(proto, 'people-ops.mjs')).href);
const N = createRequire(import.meta.url)(path.join(proto, 'names.js'));
const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' };
const stateFile = path.join(data, 'ledger', 'state.json');
const state = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const runs = () => JSON.parse(fs.readFileSync(path.join(data, 'ledger', 'status.json'), 'utf8')).runs || [];
const put = s => fs.writeFileSync(stateFile, JSON.stringify(s, null, 2));
const shell = () => spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 90000 });
const BASE = `http://127.0.0.1:${port}`, sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [], ok = (name, pass, detail = '') => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass || !detail ? '' : '：' + detail)); };
const get = async p => (await fetch(BASE + p)).json();
const post = async (p, body) => { const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const answerFile = id => path.join(data, 'ledger', 'answers', id + '.json');
const answers = id => JSON.parse(fs.readFileSync(answerFile(id), 'utf8')).answers;
const packFile = id => path.join(data, 'asks', id + '.json');
const writePack = p => fs.writeFileSync(packFile(p.id), JSON.stringify(p, null, 2));
const replyNames = () => fs.readdirSync(path.join(data, 'founder', 'replies')).sort();
async function waitFor(fn, ms = 45000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch {} await sleep(250); } throw new Error('等候處理逾時'); }
async function submit(pack, rows, amend) {
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: lib.localIso(), batch: rows.map(x => x.id), answers: rows, ...(amend ? { amend } : {}) };
  const head = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + lib.packHash(pack), 'batch: true', 'shownAt: ' + lib.localIso()];
  return post('/api/submit', { kind: 'ask-answer', ref: pack.id, text: head.join('\n') + '\n\n# 答案\n\n```json\n' + JSON.stringify(machine) + '\n```\n' });
}
async function initial(pack, id, value) {
  const r = await submit(pack, [{ id, value, changed: true }]);
  if (r.status !== 200) throw new Error('原答案未獲接收：' + JSON.stringify(r));
  await waitFor(() => fs.existsSync(answerFile(pack.id)) && answers(pack.id)[id] && runs().some(x => x.ref === pack.id && x.state === 'done'));
}
async function amend(pack, id, value) {
  const old = answers(pack.id)[id].value, before = runs().map(x => x.id);
  const r = await submit(pack, [{ id, value, changed: true }], { qid: id, prev: old });
  if (r.status !== 200) throw new Error('改答未獲接收：' + JSON.stringify(r));
  const run = await waitFor(() => runs().find(x => !before.includes(x.id) && x.ref === pack.id && x.state === 'done'));
  const s = state(), a = answers(pack.id)[id], log = (await get('/api/log')).entries;
  const events = (s.events || []).filter(e => e.runId === run.id);
  ok(id + ' 答案歷史、決定及事件', a.history?.at(-1)?.value === old && log.some(e => e.runId === run.id && e.amend === true) && events.length > 0 && events.every(e => JSON.stringify(e.affected) === JSON.stringify(run.result.affected)));
  return { s, run };
}
let srv;
try {
  const init = shell(); if (init.status !== 0) throw new Error('初始化外殼失敗：' + String(init.error || init.stderr || init.stdout || init.status).slice(-500));
  let s = state(); pinInterviewDay(s, data); s.peopleSync = { ...(s.peopleSync || {}), pending: [] };
  const m = s.milestones[0]; if (!m) throw new Error('沒有初始里程碑');
  m.watchItems = [{ id: 'w-test', label: '測試數字', value: 1, history: [{ at: '2020-01-01', value: 1, by: 'founder' }] }];
  s.company.nextExternalAction = { text: '原有動作', milestoneId: m.id, basisDate: '2020-01-01', basisFrom: 'founder' }; put(s);
  srv = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore' });
  await usePass(BASE);
  const listeners = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' }).stdout.split(/\r?\n/).filter(line => line.includes(':' + port + ' ') && /LISTENING/.test(line));
  if (!listeners.length || !listeners.every(line => line.trim().split(/\s+/).at(-1) === String(srv.pid))) throw new Error('伺服器埠不屬於本測試程序');
  const item = name => ({ kind: 'newActor', name, actorKind: 'customer' });
  const pq = name => ({ id: 'q', ask: name, about: name, kind: 'choice', options: [{ text: '加入', apply: { op: 'addActor', mode: 'add', item: item(name) } }, { text: '不加入', apply: { op: 'keep' } }] });
  const pp = (id, name) => ({ id, type: 'peopleSync', title: '名單整理', peopleSync: {}, questions: [pq(name)] });
  const p1 = pp('f27w-people1', '測試甲'); writePack(p1); await initial(p1, 'q', '不加入');
  const p2 = pp('f27w-people2', '測試乙'); writePack(p2); await initial(p2, 'q', '加入');
  const interview = (id, question) => ({ id, type: 'interview', title: '每週訪問', rhythm: { kind: 'interview', on: '2026-11-13' }, questions: [question] });
  const q = (id, bind, extra = {}) => ({ id, bind, ask: '測試' + id, about: '測試事項', kind: 'text', ...extra });
  // 拒收前後逐一比對帳本所有檔案，包括答案和決定紀錄。
  const ledgerSnapshot = () => {
    const root = path.join(data, 'ledger');
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [[path.relative(root, path.join(dir, e.name)), fs.readFileSync(path.join(dir, e.name)).toString('base64')]]);
    return JSON.stringify(walk(root));
  };
  async function denied(pack, id, value) {
    const old = answers(pack.id)[id].value, before = ledgerSnapshot(), replies = JSON.stringify(replyNames());
    const r = await submit(pack, [{ id, value, changed: true }], { qid: id, prev: old });
    ok('拒收及帳本不變 ' + pack.id, r.status === 400 && r.body.error === 'amend-not-allowed' && r.body.why === 'item' && ledgerSnapshot() === before && JSON.stringify(replyNames()) === replies, JSON.stringify(r));
  }
  await denied(p1, 'q', '加入'); await denied(p2, 'q', '不加入');
  const rejectedPacks = [p1, p2];
  for (const bind of ['contact', 'next', 'next2', 'newDate', 'odDate', 'assume', 'watch']) {
    const date = ['newDate', 'odDate'].includes(bind), p = interview('f42-' + bind, q(bind, bind, date ? { kind: 'date' } : {}));
    writePack(p);
    fs.writeFileSync(answerFile(p.id), JSON.stringify({ answers: { [bind]: { value: date ? '2027-01-01' : '舊答案', at: lib.localIso() } } }));
    fs.appendFileSync(path.join(data, 'ledger', 'decisions.jsonl'), JSON.stringify({ source: 'ask', packId: p.id, qid: bind, question: p.questions[0].ask, answer: '舊答案' }) + '\n');
    await denied(p, bind, date ? '2027-02-01' : '新答案'); rejectedPacks.push(p);
  }
  const allowedPacks = [];
  for (const bind of ['results', 'none', 'held', 'tent']) {
    const extra = bind === 'tent' ? { tent: { plan: 'f42-plan' } } : {};
    const p = interview('f42-allowed-' + bind, q(bind, bind, extra)); writePack(p);
    s = state(); s.interviews.nextOn = '2099-01-01'; put(s);
    if (bind === 'results') await initial(p, bind, '原答案');
    else {
      fs.writeFileSync(answerFile(p.id), JSON.stringify({ answers: { [bind]: { value: '原答案', at: lib.localIso() } } }));
      fs.appendFileSync(path.join(data, 'ledger', 'decisions.jsonl'), JSON.stringify({ source: 'ask', packId: p.id, qid: bind, question: p.questions[0].ask, answer: '原答案' }) + '\n');
    }
    s = state(); s.interviews.nextOn = '2099-01-01'; put(s);
    const changed = await amend(p, bind, '更正答案');
    ok('允許改答 ' + bind, answers(p.id)[bind].value === '更正答案' && changed.run.state === 'done');
    allowedPacks.push(p);
  }
  s = state(); s.interviews.nextOn = '2099-01-01'; put(s);
  const np = allowedPacks.find(p => p.id.endsWith('-none'));
  const sameAnswer = JSON.stringify(answers(np.id).none), sameLogCount = (await get('/api/log')).entries.length, sameEventCount = state().events.length, sameRuns = runs().map(x => x.id);
  const sameReply = await submit(np, [{ id: 'none', value: '更正答案', changed: true }], { qid: 'none', prev: '更正答案' });
  const sameRun = await waitFor(() => runs().find(x => !sameRuns.includes(x.id) && x.ref === np.id && x.state === 'done'));
  ok('相同答案不新增紀錄', sameReply.status === 200 && sameRun.result.summary === N.t('amSame') && JSON.stringify(answers(np.id).none) === sameAnswer && (await get('/api/log')).entries.length === sameLogCount && state().events.length === sameEventCount);
  const classified = (await get('/api/log')).entries;
  for (const p of rejectedPacks) ok('決定紀錄不可改答 ' + p.id, classified.some(e => e.packId === p.id && e.qid === p.questions[0].id && e.amendable === false));
  for (const p of allowedPacks) ok('決定紀錄可改答 ' + p.id, classified.some(e => e.packId === p.id && e.qid === p.questions[0].id && e.amendable === true));
  s = state(); s.interviews.nextOn = '2099-01-01'; put(s);
  const cap = interview('f27w-cap', q('stale', 'stale', { kind: 'choice', options: [{ text: '舊' }, { text: '新' }] })); cap.questions.push(q('unanswered', 'none')); writePack(cap); await initial(cap, 'stale', '舊');
  const got = await get('/api/ask?id=' + cap.id); ok('能力：跟進題及未答題', got.amend.stale?.why === 'chain' && !Object.hasOwn(got.amend, 'unanswered'));
  const ev = { id: 'f27w-event', type: 'event', title: '事件', realEvent: { inputId: 'in-test' }, questions: [q('eventq', 'none')] }; writePack(ev); await initial(ev, 'eventq', '舊');
  const ec = await get('/api/ask?id=' + ev.id); ok('事件能力連輸入編號', ec.amend.eventq?.why === 'event' && ec.amend.eventq?.inputId === 'in-test');
  const logs = (await get('/api/log')).entries.filter(e => e.source === 'ask' && [p1.id, cap.id].includes(e.packId));
  ok('決定紀錄能力一致', logs.some(e => e.packId === p1.id && e.amendable === false) && logs.some(e => e.packId === cap.id && e.amendable === false));
  fs.appendFileSync(path.join(data, 'ledger', 'decisions.jsonl'), JSON.stringify({ source: 'ask', packId: 'f27w-missing-log', qid: 'q' }) + '\n');
  ok('決定紀錄的題包已不在時不可改答', (await get('/api/log')).entries.find(e => e.packId === 'f27w-missing-log')?.amendable === false);
  async function rejected(name, pack, rows, marker, status, error, why, inputId) { const before = replyNames(); const r = await submit(pack, rows, marker); ok(name, r.status === status && r.body.error === error && (!why || r.body.why === why) && (!inputId || r.body.inputId === inputId) && JSON.stringify(replyNames()) === JSON.stringify(before), JSON.stringify(r)); }
  await rejected('兩條答案拒收', cap, [{ id: 'stale', value: '新' }, { id: 'unanswered', value: '新' }], { qid: 'stale', prev: '舊' }, 400, 'amend-invalid');
  await rejected('跟進題拒收', cap, [{ id: 'stale', value: '新' }], { qid: 'stale', prev: '舊' }, 400, 'amend-not-allowed', 'chain');
  await rejected('事件題拒收並附輸入編號', ev, [{ id: 'eventq', value: '新' }], { qid: 'eventq', prev: '舊' }, 400, 'amend-not-allowed', 'event', 'in-test');
  await rejected('舊答案不符拒收', np, [{ id: 'none', value: '其他答案' }], { qid: 'none', prev: '錯' }, 409, 'amend-stale');
  await rejected('找不到題包', { ...p1, id: 'f27w-missing' }, [{ id: 'q', value: '不加入' }], { qid: 'q', prev: '加入' }, 404, 'pack-not-here');
  s = state(); s.interviews.nextOn = '2099-01-01'; put(s);
  const orderPack = interview('f27y-order', q('none', 'none')); writePack(orderPack);
  fs.writeFileSync(answerFile(orderPack.id), JSON.stringify({ answers: { none: { value: '原答案', at: lib.localIso() } } }));
  await sleep(1000 - Date.now() % 1000 + 20);
  const priorRuns = runs().map(x => x.id);
  const firstReply = await submit(orderPack, [{ id: 'none', value: '先送答案', changed: true }], { qid: 'none', prev: '原答案' });
  const secondReply = await submit(orderPack, [{ id: 'none', value: '後送答案', changed: true }], { qid: 'none', prev: '原答案' });
  const orderRuns = await waitFor(() => { const found = runs().filter(x => !priorRuns.includes(x.id) && x.ref === orderPack.id && ['done', 'failed'].includes(x.state)); return found.length === 2 ? found : null; });
  const failedRun = orderRuns.find(x => x.state === 'failed');
  ok('同秒兩份回覆按收件次序處理', firstReply.status === 200 && secondReply.status === 200 && secondReply.body.file.replace(/-2\.md$/, '.md') === firstReply.body.file && answers(orderPack.id).none.value === '先送答案' && failedRun?.errorCode === 'amend-stale');
  const retry = await post('/api/retry', { runId: failedRun?.id });
  ok('過時改答不可重試', retry.status === 409 && retry.body.error === 'amend-stale' && retry.body.message === N.ui.amStale);
  s = state(); s.demo = true; put(s); await rejected('示範資料拒收', p1, [{ id: 'q', value: '不加入' }], { qid: 'q', prev: '加入' }, 409, 'demo');
} catch (e) { ok('流程出錯', false, String(e.stack || e)); }
finally {
  if (srv) { srv.kill(); await new Promise(resolve => { if (srv.exitCode !== null) resolve(); else { srv.once('exit', resolve); setTimeout(resolve, 5000); } }); }
  const passed = results.filter(Boolean).length; console.log(`${passed}/${results.length} passed`); if (passed !== results.length) process.exitCode = 1;
}

// 原驗收腳本的六個真實流程情景。
async function counterexamples27y(protoArg, outArg, portArg, adapter, only) {
const proto = path.resolve(protoArg), out = assertTestOut(outArg), port = Number(portArg);
if (fs.existsSync(out) || !adapter || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('需要全新輸出目錄、假轉接器及有效的埠');
await new Promise((resolve, reject) => { const probe = net.createServer(); probe.once('error', reject); probe.listen(port, '127.0.0.1', () => probe.close(resolve)); });
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data');
for (const dir of ['company', 'ledger']) fs.mkdirSync(path.join(data, dir), { recursive: true });
oldInstall(data, proto);
const lib = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
const people = await import(pathToFileURL(path.join(proto, 'people-ops.mjs')).href);
const N = createRequire(import.meta.url)(path.join(proto, 'names.js')), U = N.ui;
const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1' };
const stateFile = path.join(data, 'ledger', 'state.json');
const state = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const runs = () => { try { return JSON.parse(fs.readFileSync(path.join(data, 'ledger', 'status.json'), 'utf8')).runs || []; } catch { return []; } };
const put = s => fs.writeFileSync(stateFile, JSON.stringify(s, null, 2));
const shell = () => spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 90000 });
const BASE = `http://127.0.0.1:${port}`, sleep = ms => new Promise(r => setTimeout(r, ms));
const report = [];
const rec = (id, pass, expect, detail) => { report.push({ id, pass: !!pass, expect, detail }); console.log((pass ? 'OK   ' : 'CX   ') + id + '｜' + expect + (pass ? '' : '｜實際：' + JSON.stringify(detail).slice(0, 900))); };
const answerFile = id => path.join(data, 'ledger', 'answers', id + '.json');
const answers = id => JSON.parse(fs.readFileSync(answerFile(id), 'utf8')).answers;
const packFile = id => path.join(data, 'asks', id + '.json');
const writePack = p => fs.writeFileSync(packFile(p.id), JSON.stringify(p, null, 2));
const loadPack = id => JSON.parse(fs.readFileSync(packFile(id), 'utf8'));
async function waitFor(fn, ms = 60000) { const end = Date.now() + ms; while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch {} await sleep(250); } throw new Error('等候逾時'); }
async function post(p, body, base = BASE, headers = {}) { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify(body) }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, body: j }; }
const get = async p => (await fetch(BASE + p)).json();
function replyBody(pack, rows, amend) {
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: lib.localIso(), batch: rows.map(x => x.id), answers: rows, ...(amend ? { amend } : {}) };
  const head = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + lib.packHash(pack), 'batch: false', 'shownAt: ' + lib.localIso()];
  return { kind: 'ask-answer', ref: pack.id, text: head.join('\n') + '\n\n# 答案\n\n```json\n' + JSON.stringify(machine) + '\n```\n' };
}
const doneRun = (before, ref) => runs().find(x => !before.includes(x.id) && x.ref === ref && ['done', 'failed'].includes(x.state));
async function answer(packId, id, value, extra = {}) {
  const pack = loadPack(packId), before = runs().map(x => x.id);
  const r = await post('/api/submit', replyBody(pack, [{ id, value, changed: true, ...extra }]));
  if (r.status !== 200) throw new Error('原答案未獲接收：' + JSON.stringify(r));
  return waitFor(() => doneRun(before, packId));
}
const strip = o => { if (!o || typeof o !== 'object') return o; const { history, ...rest } = o; return rest; };
async function amend(packId, qid, value, extra = {}) {
  const pack = loadPack(packId), old = answers(packId)[qid], before = runs().map(x => x.id), s0 = state();
  const beforeAnswer = fs.readFileSync(answerFile(packId)), beforeLedger = fs.readFileSync(stateFile), beforeDecisions = fs.readFileSync(path.join(data, 'ledger', 'decisions.jsonl'));
  const appliedBefore = JSON.stringify([s0.interviews?.applied || {}, s0.peopleSync?.applied || {}]);
  const r = await post('/api/submit', replyBody(pack, [{ id: qid, value, changed: true, ...extra }], { qid, prev: old.value }));
  if (r.status !== 200) return { rejected: r, unchanged: beforeAnswer.equals(fs.readFileSync(answerFile(packId))) && beforeLedger.equals(fs.readFileSync(stateFile)) && beforeDecisions.equals(fs.readFileSync(path.join(data, 'ledger', 'decisions.jsonl'))) };
  const run = await waitFor(() => doneRun(before, packId));
  const s = state(), a = answers(packId)[qid], log = (await get('/api/log')).entries.filter(e => e.runId === run.id);
  const events = (s.events || []).filter(e => e.runId === run.id), affected = run.result?.affected || [];
  const wiring = { history: a.history?.at(-1)?.value === old.value, amendLog: log.some(e => e.amend === true && e.qid === qid), events: events.length > 0 && events.every(e => JSON.stringify(e.affected) === JSON.stringify(affected)), applied: JSON.stringify([s.interviews?.applied || {}, s.peopleSync?.applied || {}]) === appliedBefore, value: a.value === value };
  allWiring.push({ packId, qid, runId: run.id, state: run.state, ...wiring, logFields: log.every(e => ['from', 'answer', 'packId', 'qid', 'question'].every(k => k in e)) });
  return { run, s, a, events, log, affected, wiring, summary: run.result?.summary || run.why || '' };
}
const allWiring = [];
const deniedItem = r => r?.rejected?.status === 400 && r.rejected.body?.error === 'amend-not-allowed' && r.rejected.body?.why === 'item' && r.unchanged;
const interview = (id, questions) => ({ id, type: 'interview', title: '每週訪問', rhythm: { kind: 'interview', on: '2026-11-13' }, questions });
const tq = (id, bind, extra = {}) => ({ id, bind, ask: '測試題 ' + id, about: '測試事項 ' + id, kind: 'text', effect: 'tentative', ...extra });
const nea = () => state().company.nextExternalAction;
const resetNext = (fields) => { const s = state(); s.company.nextExternalAction = { milestoneId: M, basisDate: '2020-01-01', basisFrom: 'founder', ...fields }; put(s); };
async function founderOp(body, until) { const r = await post('/api/founder-op', body); if (!r.body?.ok) throw new Error('創辦人操作失敗：' + JSON.stringify(r)); await waitFor(until, 60000); return r; }
const want = name => !only || only.split(',').includes(name);
async function scenario(name, fn) { if (!want(name)) return; try { await fn(); } catch (e) { rec(name, false, '情景未能完成', String(e.stack || e).slice(0, 600)); } }

let srv, M, M2, AS = [];
try {
  const init = shell(); if (init.status !== 0) throw new Error('初始化外殼失敗：' + String(init.stderr || init.stdout).slice(-400));
  let s = state(); pinInterviewDay(s, data); s.peopleSync = { ...(s.peopleSync || {}), pending: [] };
  const ms = s.milestones; M = ms[0].id; M2 = (ms[1] || ms[0]).id;
  ms[0].pathStatus = 'confirmed'; ms[0].state = 'active';
  ms[0].watchItems = [{ id: 'w-a', label: '測試數字甲', value: 1, history: [{ at: '2020-01-01', value: 1, by: 'founder' }] }, { id: 'w-empty', label: '測試數字乙', value: 1, history: [] }];
  AS = (s.company.assumptions || []).map(a => a.id);
  s.company.nextExternalAction = { text: '起始動作', milestoneId: M, basisDate: '2020-01-01', basisFrom: 'founder' };
  for (const [i, n] of ['聯絡甲', '聯絡乙', '聯絡丙', '聯絡丁', '聯絡戊'].entries()) s.company.actors.push({ id: 'ac-cx-' + (i + 1), name: n, label: n, kind: 'customer', aliases: [], status: 'active', addedFrom: 'event', addedAt: '2026-10-01', fromMilestoneIds: [] });
  put(s);
  fs.writeFileSync(path.join(out, 'setup.json'), JSON.stringify({ milestones: ms.map(m => ({ id: m.id, short: m.short, state: m.state, pathStatus: m.pathStatus, targetDate: m.targetDate, event: m.event })), assumptions: s.company.assumptions }, null, 2));
  srv = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore' });
  await usePass(BASE);
  // 在聽的必須是自己開的程序
  const ns = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' }).stdout.split(/\r?\n/).filter(l => l.includes(':' + port + ' ') && /LISTENING/.test(l));
  const mine = ns.length > 0 && ns.every(l => l.trim().split(/\s+/).at(-1) === String(srv.pid));
  rec('埠核對', mine, '在聽 ' + port + ' 的是本腳本開的伺服器（PID ' + srv.pid + '）', ns);
  if (!mine) throw new Error('埠核對失敗');

  const pq = name => ({ id: 'q', ask: '要把「' + name + '」加入名單嗎？', about: name, kind: 'choice', options: [{ text: '加入', apply: { op: 'addActor', mode: 'add', item: { kind: 'newActor', name, actorKind: 'customer' } } }, { text: '不加入', apply: { op: 'keep' } }] });
  const pp = (id, name) => ({ id, type: 'peopleSync', title: '名單整理', peopleSync: {}, questions: [pq(name)] });

  const asOpts = (id, g, up) => [{ text: '維持「' + N.evName(g) + '」', rec: true, apply: { op: 'setAssumptionGrade', id, grade: g } }, { text: '改為「' + N.evName(up) + '」', apply: { op: 'setAssumptionGrade', id, grade: up } }];
  const aq = (id, g, up) => ({ id: 'a-' + id, bind: 'assume', about: '測試假設', ask: '假設仍然成立嗎？', kind: 'choice', options: asOpts(id, g, up), value: '維持「' + N.evName(g) + '」', effect: 'tentative' });
  const asOf = (s, id) => (s.company.assumptions || []).find(a => a.id === id);
  const cq = aid => { const a = state().company.actors.find(x => x.id === aid); return { id: 'contact', bind: 'contact', contact: { id: aid }, about: a.name, ask: '你最近有聯絡' + a.name + '嗎？', kind: 'choice', options: [{ text: N.t('contactYes', { n: a.name }) }, { text: U.contactSnooze }, { text: U.contactClose }], value: N.t('contactYes', { n: a.name }), effect: 'tentative' }; };
  const opt = (pid, i) => loadPack(pid).questions.find(q => q.id === 'contact').options[i].text;
  const contactView = (s, aid, pid) => ({ actor: s.company.actors.find(a => a.id === aid)?.status, task: (t => t && { status: t.status, cancelledAt: t.cancelledAt })((s.tasks || []).find(t => t.id === 'ct-' + pid + '-' + aid)), snooze: s.interviews?.contactSnooze?.[aid] });
  // N1 同一題連改兩次（下一個對外動作）
  await scenario('N1', async () => {
    resetNext({ text: '基準一' }); writePack(interview('cx-n1', [tq('next', 'next')]));
    await answer('cx-n1', 'next', '動作甲');
    const a1 = await amend('cx-n1', 'next', '動作乙');
    rec('N1 next 連改入口', deniedItem(a1), '拒收改答且答案及帳本不變', a1);
  });
  // N4 next 答後經 F02 取消，再改答
  await scenario('N4', async () => {
    resetNext({ text: '基準四' }); writePack(interview('cx-n4', [tq('next', 'next')]));
    await answer('cx-n4', 'next', '動作庚'); await sleep(1100);
    await founderOp({ op: 'cancelNext', target: 'nextAction', value: {} }, () => nea().cancelledAt);
    const before = strip(nea());
    const a1 = await amend('cx-n4', 'next', '動作辛');
    rec('N4 next 經 F02 取消後改答', deniedItem(a1), '拒收改答且答案及帳本不變', a1);
  });
  // A3 假設：維持（處理器沒有寫）→ F02 停用 → 改答改為
  await scenario('A3', async () => {
    const id = AS[2], pre = strip(asOf(state(), id)); writePack(interview('cx-a3', [aq(id, pre.grade || 'guess', 'said')]));
    await answer('cx-a3', 'a-' + id, '維持「' + N.evName(pre.grade || 'guess') + '」'); await sleep(1100);
    await founderOp({ op: 'assumptionDrop', target: id, value: { status: 'dropped' } }, () => asOf(state(), id).status === 'dropped');
    const a1 = await amend('cx-a3', 'a-' + id, '改為「' + N.evName('said') + '」');
    rec('A3 assume 經 F02 停用後改答', deniedItem(a1), '拒收改答且答案及帳本不變', a1);
  });
  // N6 取消 → next2 → 改答為「不知道」：pendingUpdate 應回復
  await scenario('N6', async () => {
    resetNext({ text: '將取消動作' });
    writePack(interview('cx-n6', [{ id: 'stale', bind: 'stale', about: '下一個對外動作', ask: '「將取消動作」發生了嗎？', kind: 'choice', options: [U.staleHeld, U.staleMoved, U.staleCancelled, U.unknownLater].map(text => ({ text })), value: U.unknownLater, effect: 'tentative' }]));
    const pre = strip(nea());
    await answer('cx-n6', 'stale', U.staleCancelled);
    const afterStale = strip(nea()), n2 = loadPack('cx-n6').questions.find(q => q.id === 'next2');
    if (!n2) throw new Error('外殼沒有加 next2 題：' + JSON.stringify(afterStale));
    await answer('cx-n6', 'next2', n2.value);
    const afterNext2 = strip(nea());
    const a1 = await amend('cx-n6', 'next2', U.unknownLater);
    rec('N6 next2 撤回', deniedItem(a1), '拒收改答且答案及帳本不變', a1);
  });
  // P1 名單：加入 → 其後有工作以 actorIds／waitFor 指向該對象 → 改答不加入
  await scenario('P1', async () => {
    writePack(pp('cx-p1', '測試丙')); await answer('cx-p1', 'q', '加入');
    const id = people.nextActorId('cx-p1', 'q'), s = state();
    s.tasks = s.tasks || []; s.tasks.push({ id: 'fu-cx-p1', title: '跟進測試丙報價', owner: 'founder', status: 'planned', dueAt: '2026-11-30', actorIds: [id], waitFor: { kind: 'external', actorId: id, who: '測試丙' }, milestoneId: M, createdAt: lib.localIso(), history: [] }); put(s);
    const a1 = await amend('cx-p1', 'q', '不加入');
    rec('P1 名單加入後改答', deniedItem(a1), '拒收改答且答案及帳本不變', a1);
  });
  // C1 聯絡：暫時維持 → 一星期內聯絡 → 不再接觸
  await scenario('C1', async () => {
    const aid = 'ac-cx-1'; writePack(interview('cx-c1', [cq(aid)]));
    await answer('cx-c1', 'contact', opt('cx-c1', 1)); const v0 = contactView(state(), aid, 'cx-c1');
    const a1 = await amend('cx-c1', 'contact', opt('cx-c1', 0));
    rec('C1 聯絡題改答', deniedItem(a1), '拒收改答且答案及帳本不變', a1);
  });
} catch (e) { rec('流程', false, '流程出錯', String(e.stack || e).slice(0, 800)); }
finally {
  if (srv) { srv.kill(); await new Promise(resolve => { if (srv.exitCode !== null) resolve(); else { srv.once('exit', resolve); setTimeout(resolve, 5000); } }); }
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  const n = report.filter(r => r.pass).length; console.log(`${n}/${report.length} 反例情景通過`); if (n !== report.length) process.exitCode = 1;
}
}
// 反例用起點埠加 5（主流程剛關閉的伺服器可能仍佔用起點埠；run-all 每組 10 個埠）
await counterexamples27y(protoArg, out + "-cx", port + 5, adapter, "N1,N4,A3,N6,P1,C1");
