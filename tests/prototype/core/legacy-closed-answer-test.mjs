// 工作票 75b：核對舊答案清理及重新作答。
// 用法：node closed-answer-reopen-test.mjs <原型> <輸出> <埠> <假 AI 設定檔>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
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
async function world(name, enabled, prepare) {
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
  prepare({ data, state, save, ivId, childEnv });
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

const results = [];
async function check(name, fn) {
  try { await fn(); results.push(true); console.log('PASS ' + name); }
  catch (e) { results.push(false); console.log('FAIL ' + name + '：' + e.message); }
}
let w, first, second, event, normal, open, collision, beforeGrades;
const oldAt = '2020-01-01T00:00:00Z', reopenedAt = '2021-01-01T00:00:00Z';
const oldAnswer = value => ({ value, at: oldAt, reply: '舊回覆.md', runId: 'old-run' });
function prepare(x) {
  const state = x.state(); delete state.closedAnswerSweep;
  const file = path.join(x.data, 'asks', x.ivId + '.json'), pack = read(file);
  const candidates = pack.questions.filter(q => q.bind === 'assume' && q.options?.[1]);
  assert.ok(candidates.length >= 2, '缺少兩條假設題');
  [first, second] = candidates;
  first.closed = { status: 'superseded', reasonKey: 'interview', at: reopenedAt };
  second.reopened = { at: reopenedAt };
  normal = pack.questions.find(q => q.id !== first.id && q.id !== second.id && q.bind !== 'results');
  open = pack.questions.find(q => q.id !== first.id && q.id !== second.id && q.id !== normal.id && q.bind !== 'results');
  collision = pack.questions.find(q => ![first.id, second.id, normal?.id, open?.id, 'results'].includes(q.id));
  assert.ok(normal && open && collision);
  normal.reopened = { at: reopenedAt };
  collision.reopened = { at: reopenedAt };
  pack.questions.push({ id: 'f83-collision', ask: '碰撞測試', reopened: { at: reopenedAt } });
  write(file, pack);
  const answerFile = path.join(x.data, 'ledger', 'answers', x.ivId + '.json');
  fs.mkdirSync(path.dirname(answerFile), { recursive: true });
  write(answerFile, { answers: { [first.id]: oldAnswer(first.options[1].text), [second.id]: oldAnswer(second.options[1].text), [normal.id]: { ...oldAnswer('正常答案'), at: '2022-01-01T00:00:00Z' }, [open.id]: oldAnswer('未收起答案'), [collision.id]: oldAnswer('較遲的舊答案'), 'f83-collision': { ...oldAnswer('舊答案'), changed: true, role: '原角色', teamType: '原團隊' } }, closedReplies: { [collision.id]: { ...oldAnswer('較早的舊答案'), at: '2019-01-01T00:00:00Z' }, 'f83-collision': { ...oldAnswer('新答案'), at: '2020-06-01T00:00:00Z', role: '新角色' } } });
  beforeGrades = [first, second].map(q => state.company.assumptions.find(a => a.id === q.options[1].apply.id)?.grade);
  state.inputs = state.inputs || [];
  state.inputs.push({ id: 'in-f75b', kind: 'event', title: '測試事件', eventDate: '2026-11-13', receivedAt: oldAt, status: 'awaitingFounder', effects: [] });
  x.save(state);
  event = { id: 'f75b-event', title: '測試事件', askedBy: 'Zero', askedAt: oldAt, open: true, realEvent: { inputId: 'in-f75b', date: '2026-11-13' }, questions: [{ id: 'e1', ask: '加入日程嗎？', kind: 'choice', effect: 'now', options: [{ text: '加入日程', apply: { op: 'addFollowUp', date: '2026-12-01', action: '測試跟進', station: '' } }, { text: '不用', apply: { op: 'keep' } }], closed: { status: 'withdrawn', reasonKey: 'founderDone', at: reopenedAt } }] };
  write(path.join(x.data, 'asks', event.id + '.json'), event);
  write(path.join(x.data, 'ledger', 'answers', event.id + '.json'), { answers: { e1: oldAnswer('加入日程') } });
  write(path.join(x.data, 'asks', 'f75b-sheet.json'), { id: 'f75b-sheet', type: 'changeList', questions: [{ id: 's1', reopened: { at: reopenedAt } }] });
  write(path.join(x.data, 'ledger', 'answers', 'f75b-sheet.json'), { answers: { s1: oldAnswer('確認單答案') } });
}
async function submit(id, hash, answers) {
  const now = new Date().toISOString();
  const machine = { format: 'startup-os.ask-reply/0.1', pack: id, confirmedAt: now, batch: answers.map(a => a.id), answers };
  const text = ['kind: ask-answer', 'ref: ' + id, 'option: confirm', 'rev: 1', 'hash: ' + hash, 'batch: false', 'shownAt: ' + now, '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/submit', { kind: 'ask-answer', ref: id, text });
  assert.equal(sent.code, 200);
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && ['done', 'failed'].includes(r.state)));
  await idle(w); assert.equal(run.state, 'done');
}
try {
  w = await world('legacy', true, prepare);
  await check('每週訪問仍收起：取回及再答', async () => {
    assert.equal(w.state().company.assumptions.find(a => a.id === first.options[1].apply.id)?.grade, beforeGrades[0]);
    assert.equal((await request('/api/founder-op', { op: 'questionReopen', target: w.ivId, value: { qid: first.id } })).code, 202);
    await idle(w);
    const view = (await request('/api/ask?id=' + encodeURIComponent(w.ivId))).json;
    const stored = read(path.join(w.data, 'ledger', 'answers', w.ivId + '.json'));
    assert.ok(view.pack.questions.find(q => q.id === first.id)?.reopened);
    assert.equal(view.answers?.[first.id], undefined);
    assert.deepEqual(stored.closedReplies?.[first.id]?.[0], { ...oldAnswer(first.options[1].text), releasedAt: stored.closedReplies?.[first.id]?.[0]?.releasedAt, releasedBy: 'reopen' });
    assert.ok(stored.closedReplies[first.id][0].releasedAt);
    const list = (await request('/api/asks')).json;
    assert.ok([...(list.packs || []), ...(list.todo || []), ...(list.snoozed || [])].find(row => row.id === w.ivId)?.open > 0);
    await submit(w.ivId, view.hash, [{ id: first.id, value: first.options[1].text }]);
    assert.equal(w.state().company.assumptions.find(a => a.id === first.options[1].apply.id)?.grade, first.options[1].apply.grade);
  });
  await check('每週訪問已取回：掃描及再答', async () => {
    const view = (await request('/api/ask?id=' + encodeURIComponent(w.ivId))).json;
    assert.equal(view.answers?.[second.id], undefined); assert.equal(w.state().closedAnswerSweep, '0.45.0');
    const stored = read(path.join(w.data, 'ledger', 'answers', w.ivId + '.json'));
    assert.deepEqual(stored.closedReplies?.[second.id]?.[0], { ...oldAnswer(second.options[1].text), releasedAt: stored.closedReplies?.[second.id]?.[0]?.releasedAt, releasedBy: 'sweep' });
    assert.ok(stored.closedReplies[second.id][0].releasedAt);
    await submit(w.ivId, view.hash, [{ id: second.id, value: second.options[1].text }]);
    assert.notEqual(beforeGrades[1], second.options[1].apply.grade);
    assert.equal(w.state().company.assumptions.find(a => a.id === second.options[1].apply.id)?.grade, second.options[1].apply.grade);
  });
  await check('事件包：取回及再答', async () => {
    assert.equal((await request('/api/founder-op', { op: 'questionReopen', target: event.id, value: { qid: 'e1' } })).code, 202);
    await idle(w);
    const view = (await request('/api/ask?id=' + event.id)).json;
    const store = read(path.join(w.data, 'ledger', 'answers', event.id + '.json'));
    assert.ok(view.pack.questions[0].reopened); assert.equal(view.answers?.e1, undefined); assert.equal(store.closedReplies?.e1?.[0]?.value, '加入日程');
    await submit(event.id, view.hash, [{ id: 'e1', value: '加入日程' }]);
    assert.ok((w.state().tasks || []).some(t => t.title === '測試跟進'));
  });
  await check('正常答案及未收起答案保留', async () => {
    const store = read(path.join(w.data, 'ledger', 'answers', w.ivId + '.json'));
    assert.equal(store.answers?.[normal.id]?.value, '正常答案'); assert.equal(store.answers?.[open.id]?.value, '未收起答案');
    assert.equal(store.answers?.[collision.id], undefined); assert.deepEqual(store.closedReplies?.[collision.id].map(x => x.value), ['較早的舊答案', '較遲的舊答案']);
    assert.equal(read(path.join(w.data, 'ledger', 'answers', 'f75b-sheet.json')).answers.s1.value, '確認單答案');
  });
  await check('碰撞保留完整欄位及重掃不重複', async () => {
    const answerFile = path.join(w.data, 'ledger', 'answers', w.ivId + '.json');
    const store = read(answerFile), replies = store.closedReplies['f83-collision'];
    assert.deepEqual(replies.map(x => x.value), ['新答案', '舊答案']);
    assert.equal(replies[0].role, '新角色'); assert.equal(replies[1].changed, true);
    assert.equal(replies[1].role, '原角色'); assert.equal(replies[1].teamType, '原團隊');
    assert.equal(replies[1].reply, '舊回覆.md'); assert.equal(replies[1].runId, 'old-run');
    assert.ok(replies[1].releasedAt); assert.equal(replies[1].releasedBy, 'sweep');
    store.answers['f83-collision'] = { ...oldAnswer('舊答案'), changed: true, role: '原角色', teamType: '原團隊' };
    write(answerFile, store);
    const state = w.state(); delete state.closedAnswerSweep; w.save(state);
    const childEnv = { ...process.env, SOS_DATA: w.data, SOS_ADAPTER: adapter, SOS_SHEETS: '1', SOS_FACT_MERGE: '1', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(OUT, 'no-real-codex-auth.json') };
    const rerun = spawnSync(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
    assert.equal(rerun.status, 0);
    const after = read(answerFile); assert.equal(after.answers['f83-collision'], undefined);
    assert.deepEqual(after.closedReplies['f83-collision'], replies);
  });
  await check('待處理作答優先，之後再掃描', async () => {
    await stop(w); w = null;
    const { packHash } = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
    let checked;
    w = await world('pending', true, x => {
      prepare(x);
      const pack = read(path.join(x.data, 'asks', x.ivId + '.json'));
      const now = new Date().toISOString(), value = second.options[1].text;
      const machine = { format: 'startup-os.ask-reply/0.1', pack: x.ivId, confirmedAt: now, batch: [second.id], answers: [{ id: second.id, value }] };
      const reply = ['kind: ask-answer', 'ref: ' + x.ivId, 'option: confirm', 'rev: 1', 'hash: ' + packHash(pack), 'batch: false', 'shownAt: ' + now, '', '```json', JSON.stringify(machine), '```', ''].join('\n');
      fs.writeFileSync(path.join(x.data, 'founder', 'replies', 'f75b-pending.md'), reply);
      const run = spawnSync(process.execPath, [path.join(proto, 'run.mjs')], { cwd: proto, env: x.childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
      assert.equal(run.status, 0, '處理待答失敗');
      const store = read(path.join(x.data, 'ledger', 'answers', x.ivId + '.json'));
      checked = { flag: x.state().closedAnswerSweep, answer: store.answers?.[second.id], grade: x.state().company.assumptions.find(a => a.id === second.options[1].apply.id)?.grade };
    });
    assert.equal(checked.flag, undefined); assert.ok(Date.parse(checked.answer.at) > Date.parse(reopenedAt));
    assert.equal(checked.grade, second.options[1].apply.grade);
    assert.equal((await request('/api/founder-op', { op: 'questionReopen', target: w.ivId, value: { qid: first.id } })).code, 202);
    await idle(w);
    assert.equal(w.state().closedAnswerSweep, '0.45.0');
    assert.equal(read(path.join(w.data, 'ledger', 'answers', w.ivId + '.json')).answers[second.id].value, second.options[1].text);
  });
} catch (e) { console.log('測試程序出錯：' + (e.stack || e)); }
finally { try { await stop(w); } catch (e) { console.log('停止伺服器出錯：' + e.message); } }
while (results.length < 5) { results.push(false); console.log('FAIL 未能執行餘下項目'); }
const passed = results.filter(Boolean).length;
console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;

