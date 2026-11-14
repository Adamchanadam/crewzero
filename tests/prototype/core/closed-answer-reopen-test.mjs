// 工作票 75：核對已收起答案可取回再答。
// 用法：node closed-answer-reopen-test.mjs <原型> <輸出> <埠> <假 AI 設定檔>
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

const results = [];
function check(name, fn) {
  try { fn(); results.push(true); console.log('PASS ' + name); }
  catch (e) { results.push(false); console.log('FAIL ' + name + '：' + e.message); }
}
const show = (name, value) => console.log(name + '：' + JSON.stringify(value));
async function submit(id, hash, answers) {
  const now = new Date().toISOString();
  const machine = { format: 'startup-os.ask-reply/0.1', pack: id, confirmedAt: now, batch: answers.map(a => a.id), answers };
  const text = ['kind: ask-answer', 'ref: ' + id, 'option: confirm', 'rev: 1', 'hash: ' + hash, 'batch: false', 'shownAt: ' + now, '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/submit', { kind: 'ask-answer', ref: id, text });
  if (sent.code !== 200) return { sent };
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && ['done', 'failed'].includes(r.state)));
  await idle(w);
  return { sent, run };
}
let w;
try {
  w = await world('iv', true);
  const file = path.join(w.data, 'asks', w.ivId + '.json');
  const iv = read(file), target = iv.questions.find(q => q.bind === 'results'), next = iv.questions.find(q => q.bind === 'next');
  assert.ok(target && next, '缺少成果題或下一步題');
  const old = await request('/api/ask?id=' + encodeURIComponent(w.ivId));
  target.closed = { status: 'superseded', reasonKey: 'interview', reason: '已有較新一期訪問', by: { packId: 'ask-newer-iv', qId: target.id }, at: new Date().toISOString().slice(0, 10) };
  write(file, iv);
  assert.equal((await request('/api/ask?id=' + encodeURIComponent(w.ivId))).json.hash, old.json.hash, '收起前後的 hash 應相同');
  const typed = '本週收到三張訂單，共 HK$4,200';
  const first = await submit(w.ivId, old.json.hash, [{ id: target.id, value: typed }, { id: next.id, value: next.value }]);
  const answerFile = path.join(w.data, 'ledger', 'answers', w.ivId + '.json');
  const stored = fs.existsSync(answerFile) ? read(answerFile) : {};
  show('第 1 項摘要', first.run?.result?.summary);
  show('第 1 項 closedReplies', stored.closedReplies);
  check('舊頁送出', () => {
    assert.equal(first.sent.code, 200); assert.equal(first.run?.state, 'done');
    const notice = '這一題已收起，你的答案「' + typed + '」未有套用；如需要，請在「已收起」取回再答。';
    assert.equal(first.run?.result?.summary?.split(notice).length, 2);
    assert.equal(stored.answers?.[target.id], undefined); assert.equal(stored.closedReplies?.[target.id]?.[0]?.value, typed);
    assert.ok(stored.closedReplies[target.id][0].at && stored.closedReplies[target.id][0].reply && stored.closedReplies[target.id][0].runId === first.run.id);
    assert.deepEqual(first.run.closedReplies, [{ id: target.id, value: typed }]);
    const decisions = path.join(w.data, 'ledger', 'decisions.jsonl');
    const entries = fs.existsSync(decisions) ? fs.readFileSync(decisions, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)) : [];
    assert.ok(!entries.some(e => e.runId === first.run.id && e.qid === target.id));
    assert.ok(!(w.state().events || []).some(e => String(e.title || '').includes('本週成果')));
  });
  check('其他未收起題照常記錄', () => assert.equal(stored.answers?.[next.id]?.value, next.value));
  const again = await submit(w.ivId, old.json.hash, [{ id: target.id, value: '第二次收起答案', role: '測試角色', teamType: '測試團隊', changed: true }]);
  check('同一收起題送出兩次保留兩筆及附加欄位', () => {
    const replies = read(answerFile).closedReplies[target.id];
    assert.equal(again.run?.state, 'done'); assert.equal(replies.length, 2);
    assert.equal(replies[0].value, typed); assert.equal(replies[1].value, '第二次收起答案');
    assert.equal(replies[1].role, '測試角色'); assert.equal(replies[1].teamType, '測試團隊'); assert.equal(replies[1].changed, true);
  });
  const reopened = await request('/api/founder-op', { op: 'questionReopen', target: w.ivId, value: { qid: target.id } });
  await idle(w);
  const view = await request('/api/ask?id=' + encodeURIComponent(w.ivId));
  const q = view.json.pack?.questions?.find(x => x.id === target.id);
  const list = await request('/api/asks');
  const row = [...(list.json.packs || []), ...(list.json.todo || []), ...(list.json.snoozed || [])].find(x => x.id === w.ivId);
  show('第 3 項 /api/ask 題目狀態', { question: q, answer: view.json.answers?.[target.id] ?? null, pack: row });
  check('取回', () => {
    assert.equal(reopened.code, 202); assert.ok(q && !q.closed && q.reopened); assert.equal(view.json.answers?.[target.id], undefined); assert.ok(row?.counted && row.open > 0, '待決清單沒有把該包計作未答');
  });
  const second = await submit(w.ivId, view.json.hash, [{ id: target.id, value: typed }]);
  const event = (w.state().events || []).find(e => String(e.title || '').includes('本週成果：' + typed));
  show('第 4 項摘要及時間線', { summary: second.run?.result?.summary, event: event || null });
  check('取回後再答', () => { assert.equal(second.sent.code, 200); assert.equal(second.run?.state, 'done'); assert.ok(event, '時間線沒有本週成果'); });
  const state = w.state();
  state.inputs = state.inputs || [];
  state.inputs.push({ id: 'in-f75', kind: 'event', title: '測試事件', eventDate: '2026-11-13', receivedAt: new Date().toISOString(), status: 'unprocessed', effects: [] });
  w.save(state);
  const eventPack = { id: 'f75-event', title: '測試事件', askedBy: 'Zero', askedAt: new Date().toISOString(), open: true, realEvent: { inputId: 'in-f75', date: '2026-11-13' }, questions: [{ id: 'e1', ask: '是否確認', kind: 'choice', effect: 'now', options: [{ text: '確認' }, { text: '稍後' }] }] };
  const eventFile = path.join(w.data, 'asks', eventPack.id + '.json'); write(eventFile, eventPack);
  const oldEvent = await request('/api/ask?id=' + eventPack.id);
  eventPack.questions[0].closed = { status: 'withdrawn', reasonKey: 'handled', at: new Date().toISOString().slice(0, 10) }; write(eventFile, eventPack);
  const eventReply = await submit(eventPack.id, oldEvent.json.hash, [{ id: 'e1', value: '確認' }]);
  const eventAnswerFile = path.join(w.data, 'ledger', 'answers', eventPack.id + '.json');
  const eventStore = fs.existsSync(eventAnswerFile) ? read(eventAnswerFile) : {};
  show('第 5 項摘要', eventReply.run?.result?.summary);
  check('事件包收起題', () => {
    assert.equal(eventReply.sent.code, 200); assert.equal(eventReply.run?.state, 'done');
    const notice = '這一題已收起，你的答案「確認」未有套用；如需要，請在「已收起」取回再答。';
    assert.equal(eventReply.run?.result?.summary?.split(notice).length, 2);
    assert.ok(!eventReply.run.result.summary.includes('找不到這件事')); 
    assert.equal(eventStore.answers?.e1, undefined); assert.equal(eventStore.closedReplies?.e1?.[0]?.value, '確認');
  });
  try {
    // 再次收起須走正式操作，並以先前開啟的頁面送出。
    const reclosePack = { ...eventPack, id: 'f82-reclose', questions: [{ ...eventPack.questions[0], id: 'f82-reclose-q' }] };
    delete reclosePack.questions[0].closed;
    const recloseFile = path.join(w.data, 'asks', reclosePack.id + '.json');
    write(recloseFile, reclosePack);
    const oldPage = await request('/api/ask?id=' + reclosePack.id);
    const close = () => request('/api/founder-op', { op: 'questionClose', target: reclosePack.id, value: { qids: ['f82-reclose-q'], reason: 'handled' } });
    assert.equal((await close()).code, 202); await idle(w);
    assert.equal((await request('/api/founder-op', { op: 'questionReopen', target: reclosePack.id, value: { qid: 'f82-reclose-q' } })).code, 202); await idle(w);
    assert.ok(read(recloseFile).questions[0].reopened);
    assert.equal((await close()).code, 202); await idle(w);
    const reclosed = read(recloseFile).questions[0];
    const recloseReply = await submit(reclosePack.id, oldPage.json.hash, [{ id: 'f82-reclose-q', value: '再次收起的答案' }]);
    const recloseStore = read(path.join(w.data, 'ledger', 'answers', reclosePack.id + '.json'));
    check('再次收起後舊頁答案隔離並只提示一次', () => {
      assert.ok(reclosed.closed); assert.ok(!Object.hasOwn(reclosed, 'reopened'));
      assert.equal(recloseReply.run?.state, 'done'); assert.equal(recloseStore.answers?.['f82-reclose-q'], undefined);
      assert.equal(recloseStore.closedReplies?.['f82-reclose-q']?.[0]?.value, '再次收起的答案');
      assert.equal((recloseReply.run.result.summary.match(/這一題已收起/g) || []).length, 1);
      assert.ok(recloseReply.run.result.summary.includes('你的答案「再次收起的答案」未有套用'));
    });

    // 舊版已收起題仍有答案時，訪問及事件包都只顯示本次隔離提示。
    for (const kind of ['interview', 'event']) {
      const id = 'f82-legacy-' + kind, qid = 'f82-legacy-q';
      const question = kind === 'interview' ? { ...target, id: qid } : { ...eventPack.questions[0], id: qid };
      question.closed = { status: 'withdrawn', reasonKey: 'founderDone' }; delete question.reopened;
      const legacyPack = kind === 'interview' ? { ...iv, id, questions: [question] } : { ...eventPack, id, questions: [question] };
      write(path.join(w.data, 'asks', id + '.json'), legacyPack);
      const answerFile = path.join(w.data, 'ledger', 'answers', id + '.json');
      write(answerFile, { answers: { [qid]: { value: '舊答案', at: '2026-01-01T00:00:00Z' } } });
      const legacyStore = read(answerFile); legacyStore.closedReplies = { [qid]: { value: '已收起的舊紀錄', at: '2025-01-01T00:00:00Z', role: '原角色' } }; write(answerFile, legacyStore);
      const page = await request('/api/ask?id=' + id);
      const sent = await submit(id, page.json.hash, [{ id: qid, value: '新答案' }]);
      const storedLegacy = read(answerFile), summary = sent.run?.result?.summary || '';
      check('舊資料收起題只提示一次：' + kind, () => {
        assert.equal(sent.run?.state, 'done'); assert.equal(storedLegacy.answers[qid].value, '舊答案');
        assert.deepEqual(storedLegacy.closedReplies[qid].map(entry => entry.value), ['已收起的舊紀錄', '新答案']);
        assert.equal(storedLegacy.closedReplies[qid][0].role, '原角色');
        assert.equal((summary.match(/這一題已收起/g) || []).length, 1);
        assert.ok(summary.includes('你的答案「新答案」未有套用')); assert.ok(!summary.startsWith('已更新：'));
      });
    }
  } catch (e) { check('工作票 82 場景執行', () => { throw e; }); }
} catch (e) { console.log('測試程序出錯：' + (e.stack || e)); }
finally { try { await stop(w); } catch (e) { console.log('停止伺服器出錯：' + e.message); } }
while (results.length < 5) { results.push(false); console.log('FAIL 未能執行餘下項目'); }
const passed = results.filter(Boolean).length;
console.log(`${passed}/${results.length} passed`);
if (passed !== results.length) process.exitCode = 1;
