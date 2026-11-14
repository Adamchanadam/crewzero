import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { oldInstall } from '../fixtures/old-install.mjs';
import { pinInterviewDay } from '../lib/interview-pin.mjs';
import { certifyDirect, usePass, forgetPass } from '../lib/testkit.mjs';

const [protoArg, outArg, port, fake] = process.argv.slice(2);
assert.ok(protoArg && outArg && port && fake, 'expected {proto} {out} {port} {fake}');
const proto = path.resolve(protoArg), out = path.resolve(outArg);
const base = `http://127.0.0.1:${port}`;
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [];
const check = async (name, fn) => {
  try { const info = await fn(); results.push({ name, pass: true, info }); }
  catch (error) { results.push({ name, pass: false, error: String(error.message).replace(/\s*\r?\n\s*/g, ' ') }); }
};
const until = async (fn, timeout = 45000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const value = await fn(); if (value) return value; await sleep(250); }
  throw new Error('timeout');
};
const request = async (route, body) => {
  const r = await fetch(base + route, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) });
  return { code: r.status, json: await r.json() };
};
fs.mkdirSync(out, { recursive: true });
let serial = 0;
async function world(enabled) {
  const data = path.join(out, 'world-' + (++serial), 'data');
  fs.mkdirSync(data, { recursive: true });
  oldInstall(data, proto);
  const childEnv = { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_SHEETS: enabled ? '1' : '0', SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_CODEX_AUTH: path.join(out, 'no-real-codex-auth.json') };
  await certifyDirect(data, proto, fake);
  const seed = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), '--type', 'rhythm', '--trigger', 'manual'], { cwd: proto, env: childEnv, encoding: 'utf8', timeout: 120000, windowsHide: true });
  if (seed.error || seed.status !== 0) throw new Error('seed failed: ' + (seed.error?.message || seed.status));
  const stateFile = path.join(data, 'ledger', 'state.json');
  const state = () => read(stateFile);
  const s = state();
  pinInterviewDay(s, data);
  s.peopleSync = { ...(s.peopleSync || {}), for: 'test' };
  s.rolesSync = { for: 'test' };
  write(stateFile, s);
  const server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: childEnv, stdio: 'ignore', windowsHide: true });
  let spawnError; server.on('error', e => { spawnError = e; });
  try {
    await until(async () => { if (spawnError) throw spawnError; if (server.exitCode !== null) throw new Error('server exited: ' + server.exitCode); try { return (await fetch(base + '/api/health')).ok; } catch { return false; } }, 20000);
    await usePass(base);
  } catch (error) { server.kill(); throw error; }
  return { data, state, save: value => write(stateFile, value), server };
}
async function stop(w) {
  if (!w) return;
  forgetPass(base);
  if (w.server.exitCode === null) {
    const ended = new Promise(resolve => w.server.once('exit', resolve));
    w.server.kill();
    await Promise.race([ended, sleep(5000)]);
    if (w.server.exitCode === null && w.server.signalCode === null) throw new Error('server did not exit');
  }
}
const event = items => ({ summary: '測試事件記錄。', grade: 'said', read: { summary: '已閱讀事件資料。', highlights: [] }, contrasts: [], items });
async function intake(w, items, extra = {}) {
  write(path.join(w.data, 'replay-event.json'), event(items));
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/intake', { kind: 'note', type: 'event', text: '測試事件：陳經理與陳經理乙已會面並安排跟進。', date: '2026-11-13', ...extra });
  assert.equal(sent.code, 202, JSON.stringify(sent.json));
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'note' && (r.state === 'done' || r.state === 'failed')));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
  const old = extra.supplementOf && read(path.join(w.data, 'asks', extra.supplementOf + '.json'));
  const input = w.state().inputs.find(i => i.id === (old ? old.sheet.inputId : 'in-' + sent.json.id));
  assert.ok(input, 'input missing');
  const pack = input.packId ? read(path.join(w.data, 'asks', input.packId + '.json')) : null;
  return { sent, run, input, pack };
}
async function answer(w, pack, choices = {}, afterSubmit = () => {}) {
  const view = await request('/api/ask?id=' + encodeURIComponent(pack.id));
  assert.equal(view.code, 200);
  const answers = pack.questions.map(q => ({ id: q.id, value: q.value, ...(pack.type === 'changeList' && q.kind !== 'money' ? { choice: 'accept' } : {}), ...(choices[q.id] || {}) }));
  const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, confirmedAt: new Date().toISOString(), batch: answers.map(a => a.id), answers, ...(pack.type === 'changeList' ? { sheet: { basisDate: '2026-11-13', basisAssumed: false } } : {}) };
  const text = ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + view.json.hash, 'batch: false', 'shownAt: ' + new Date().toISOString(), '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
  const sent = await request('/api/submit', { kind: 'ask-answer', ref: pack.id, text });
  assert.equal(sent.code, 200, JSON.stringify(sent.json));
  let submitError;
  try { await afterSubmit(sent); } catch (error) { submitError = error; }
  const run = await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'ask' && r.ref === pack.id && (r.state === 'done' || r.state === 'failed')));
  assert.equal(run.state, 'done', JSON.stringify(run.error));
  if (submitError) throw submitError;
  return { run, sent, text, store: read(path.join(w.data, 'ledger', 'answers', pack.id + '.json')) };
}
const assumption = w => { const a = w.state().company.assumptions.find(x => x.pageRef === 'a1'); assert.ok(a?.id?.startsWith('as-')); return a.id; };
const milestone = w => { const m = w.state().milestones.find(x => x.state === 'active') || w.state().milestones[0]; assert.ok(m); return m.id; };
let w;
try {
  await check('1 三項確認單及帳本結果', async () => {
    w = await world(true);
    const s0 = w.state(), first = milestone(w), next = s0.milestones.find(m => m.id !== first).id;
    s0.company.nextExternalAction.pendingUpdate = true; s0.company.nextExternalAction.milestoneId = first; w.save(s0);
    const made = await intake(w, [{ kind: 'assumption', id: assumption(w), grade: 'did', why: '已有實際行動。' }, { kind: 'milestone', id: first, done: true, why: '已完成。' }, { kind: 'nextAction', text: '向陳經理寄出新報價', milestoneId: next, why: '會面後跟進。' }]);
    assert.equal(made.pack?.type, 'changeList'); assert.equal(made.pack.questions.length, 3);
    const before = (await request('/api/status')).json.pendingCount;
    const done = await answer(w, made.pack), s = w.state(), input = s.inputs.find(i => i.id === made.input.id);
    assert.equal(s.company.nextExternalAction.milestoneId, next); assert.ok(!s.company.nextExternalAction.pendingUpdate);
    assert.equal(s.runs.find(r => r.id === done.run.id)?.ending, 'advanced');
    assert.equal(s.events.filter(e => e.type === 'input' && e.source?.id === input.id).length, 1);
    assert.equal(input.effects.length, 3); assert.ok(input.effects.every(e => e.packId === made.pack.id && e.rowId && e.how));
    assert.ok(done.store.sheetResult); assert.ok((await request('/api/status')).json.pendingCount < before);
  });
} finally { await stop(w); w = null; }
try {
  await check('2 里程碑完成後追問', async () => {
    w = await world(true); const first = milestone(w), s0 = w.state();
    s0.company.nextExternalAction.milestoneId = first; w.save(s0);
    const made = await intake(w, [{ kind: 'milestone', id: first, done: true, why: '已完成。' }]);
    assert.equal(made.pack?.type, 'changeList'); await answer(w, made.pack);
    const current = w.state(), input = current.inputs.find(i => i.id === made.input.id);
    assert.equal(current.company.nextExternalAction.pendingUpdate, true);
    const packs = fs.readdirSync(path.join(w.data, 'asks')).filter(f => f.endsWith('.json')).map(f => read(path.join(w.data, 'asks', f)));
    const follow = packs.find(p => p.questions?.some(q => q.id === 'nad'));
    assert.ok(follow, 'follow-up pack missing'); await answer(w, follow);
    const after = w.state(); assert.ok(!after.company.nextExternalAction.pendingUpdate);
    assert.equal(after.inputs.find(i => i.id === input.id).status, 'processed');
  });
} finally { await stop(w); w = null; }
try {
  await check('3 現值改變、重新作答及舊答案重送', async () => {
    w = await world(true);
    const made = await intake(w, [{ kind: 'nextAction', text: '向陳經理寄出新報價', why: '會面後跟進。' }]);
    assert.equal(made.pack?.type, 'changeList');
    const row = made.pack.questions.find(q => q.row?.kind === 'nextAction'); assert.ok(row);
    const s = w.state(); s.company.nextExternalAction.text = '創辦人已改為另一個動作'; w.save(s);
    const pendingBefore = (await request('/api/status')).json.pendingCount;
    const first = await answer(w, made.pack);
    assert.ok(first.store.sheetResult.changed.some(x => x.rowId === row.id));
    assert.ok(!first.store.answers[row.id]);
    assert.equal((await request('/api/status')).json.pendingCount, pendingBefore);
    await sleep(1200);
    const second = await answer(w, made.pack);
    assert.ok(second.store.sheetResult.applied.includes(row.id));
    assert.equal(w.state().company.nextExternalAction.text, '向陳經理寄出新報價');
    const snapshot = () => { const s = w.state(); return JSON.stringify({ effects: s.inputs.find(i => i.id === made.input.id).effects, next: s.company.nextExternalAction, events: s.events }); };
    const beforeReplay = snapshot();
    const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
    const resent = await request('/api/submit', { kind: 'ask-answer', ref: made.pack.id, text: first.text });
    if (resent.code === 200) await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'ask' && r.ref === made.pack.id && ['done', 'failed'].includes(r.state)));
    else assert.equal(resent.code, 409);
    assert.equal(snapshot(), beforeReplay);
  });
} finally { await stop(w); w = null; }
try {
  await check('4 全部補強時自動確認', async () => {
    w = await world(true); const s = w.state();
    s.tasks.push({ id: 'test-existing', title: '跟進陳經理的報價', dueAt: '2026-11-25', status: 'active', owner: 'founder' }); w.save(s);
    const before = (await request('/api/status')).json.pendingCount;
    const made = await intake(w, [{ kind: 'followUp', date: '2026-11-25', action: '跟進陳經理的報價', why: '再次確認。' }]);
    const p = made.pack || (made.input.autoConfirmPackId && read(path.join(w.data, 'asks', made.input.autoConfirmPackId + '.json')));
    assert.equal(p?.type, 'changeList'); assert.ok(p.questions.every(q => q.row.op === 'reinforce'));
    const store = read(path.join(w.data, 'ledger', 'answers', p.id + '.json'));
    assert.ok(p.questions.every(q => store.answers[q.id]?.auto === true));
    assert.ok(!made.run.result?.asks?.length); assert.equal((await request('/api/status')).json.pendingCount, before);
  });
} finally { await stop(w); w = null; }
try {
  await check('5 補強混合改動須確認', async () => {
    w = await world(true); const s = w.state();
    s.tasks.push({ id: 'test-existing', title: '跟進陳經理的報價', dueAt: '2026-11-25', status: 'active', owner: 'founder' }); w.save(s);
    const made = await intake(w, [{ kind: 'followUp', date: '2026-11-25', action: '跟進陳經理的報價', why: '再次確認。' }, { kind: 'nextAction', text: '向陳經理寄出新報價', why: '會面後跟進。' }]);
    assert.equal(made.pack?.type, 'changeList');
    assert.ok(made.pack.questions.some(q => q.row.op === 'reinforce'));
    assert.ok(made.pack.questions.some(q => q.row.op === 'update'));
    const file = path.join(w.data, 'ledger', 'answers', made.pack.id + '.json');
    const store = fs.existsSync(file) ? read(file) : { answers: {} };
    assert.ok(!Object.values(store.answers || {}).some(a => a.auto));
    assert.equal(w.state().inputs.find(i => i.id === made.input.id).status, 'awaitingFounder');
  });
} finally { await stop(w); w = null; }
try {
  await check('6 重新提出已取消的對外動作', async () => {
    w = await world(true); const s = w.state();
    s.company.nextExternalAction.text = '向陳經理寄出報價'; s.company.nextExternalAction.cancelledAt = '2026-11-12'; w.save(s);
    const made = await intake(w, [{ kind: 'nextAction', text: '向陳經理寄出報價', why: '再次提出。' }]);
    assert.equal(made.pack?.type, 'changeList', '相同文字被事件入口過濾，沒有確認單');
    await answer(w, made.pack);
    assert.ok(!w.state().company.nextExternalAction.cancelledAt);
  });
} finally { await stop(w); w = null; }
try {
  await check('7 新對象及同單跟進引用', async () => {
    w = await world(true);
    const made = await intake(w, [{ kind: 'newActor', name: '黃小姐', actorKind: 'customer', why: '她是新客戶。' }, { kind: 'followUp', date: '2026-11-25', action: '跟進黃小姐的報價', by: 'other', actors: ['row:r1'], why: '由她跟進。' }], { text: '黃小姐是新客戶，將跟進報價。' });
    assert.equal(made.pack?.type, 'changeList');
    const actorRow = made.pack.questions.find(q => q.row?.kind === 'newActor');
    const followRow = made.pack.questions.find(q => q.row?.kind === 'followUp');
    assert.ok(actorRow && followRow); assert.ok(followRow.row.actorIds.includes('row:' + actorRow.id));
    await answer(w, made.pack);
    const s = w.state(), actor = s.company.actors.find(a => a.name === '黃小姐');
    assert.ok(actor); assert.equal(actor.id, 'pc-' + made.input.id.replace(/^in-/, '').replace(/[^\w-]/g, '').slice(0, 40) + '-' + actorRow.id);
    const task = s.tasks.find(t => t.title.includes('跟進黃小姐的報價'));
    assert.ok(task?.actorIds.includes(actor.id)); assert.equal(task.waitFor?.actorId, actor.id);
  });
} finally { await stop(w); w = null; }
try {
  await check('7 略過新對象時記下連結及兩次後不再建議', async () => {
    w = await world(true);
    const actor = { kind: 'newActor', name: '黃小姐', actorKind: 'customer', why: '她是新客戶。' };
    const follow = { kind: 'followUp', date: '2026-11-25', action: '跟進黃小姐的報價', actors: ['row:r1'], why: '她負責跟進。' };
    const first = await intake(w, [actor, follow], { text: '黃小姐是新客戶，將跟進報價。' });
    const a = first.pack?.questions.find(q => q.row?.kind === 'newActor');
    const f = first.pack?.questions.find(q => q.row?.kind === 'followUp'); assert.ok(a && f);
    const done = await answer(w, first.pack, { [a.id]: { value: 'skip', choice: 'skip' } });
    assert.ok(done.store.sheetResult.droppedLinks.some(x => x.rowId === f.id && x.ref === 'row:' + a.id));
    const second = await intake(w, [actor], { text: '再次記錄黃小姐是新客戶。' });
    const a2 = second.pack?.questions.find(q => q.row?.kind === 'newActor'); assert.ok(a2);
    await answer(w, second.pack, { [a2.id]: { value: 'skip', choice: 'skip' } });
    const third = await intake(w, [actor], { text: '第三次記錄黃小姐是新客戶。' });
    assert.ok(!third.pack?.questions.some(q => q.row?.kind === 'newActor' && q.row?.to?.name === '黃小姐'));
  });
} finally { await stop(w); w = null; }
try {
  await check('8 收支送出一次及確認後不重複', async () => {
    w = await world(true);
    const jpeg = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
    const made = await intake(w, [{ kind: 'money', dir: 'out', amount: 1293.5, currency: 'HKD', date: '2026-11-13', payer: '青嶺咖啡器材行', what: '器材', category: 'tools', file: 'receipt.jpg', quote: 'HK$1,293.50', why: '收據顯示付款。' }, { kind: 'nextAction', text: '向陳經理寄出新報價', why: '會面後跟進。' }], { files: [{ name: 'receipt.jpg', data: jpeg }] });
    assert.equal(made.pack?.type, 'changeList');
    const q = made.pack.questions.find(x => x.kind === 'money'); assert.ok(q?.money?.id);
    const next = made.pack.questions.find(x => x.row?.kind === 'nextAction'); assert.ok(next);
    const s = w.state(); s.company.nextExternalAction.text = '創辦人已改為另一個動作'; w.save(s);
    const money = await import(pathToFileURL(path.join(proto, 'money-store.mjs')).href);
    const records = () => money.readMoney({ ledger: path.join(w.data, 'ledger') }).records.filter(x => x.id === q.money.id);
    const done = await answer(w, made.pack, {}, () => assert.equal(records().length, 1));
    assert.equal(records().length, 1); assert.ok(done.store.sheetResult.changed.some(x => x.rowId === next.id));
    await sleep(1200);
    const view = await request('/api/ask?id=' + encodeURIComponent(made.pack.id));
    const machine = { format: 'startup-os.ask-reply/0.1', pack: made.pack.id, answers: [{ id: next.id, value: 'accept', choice: 'accept' }], sheet: { basisDate: '2026-11-13', basisAssumed: false } };
    const text = ['kind: ask-answer', 'ref: ' + made.pack.id, 'option: confirm', 'rev: 1', 'hash: ' + view.json.hash, 'batch: false', 'shownAt: ' + new Date().toISOString(), '', '```json', JSON.stringify(machine), '```', ''].join('\n');
    const seen = new Set((await request('/api/status')).json.runs.map(r => r.id));
    const resent = await request('/api/submit', { kind: 'ask-answer', ref: made.pack.id, text });
    assert.ok([200, 409].includes(resent.code), 'resubmit status ' + resent.code);
    if (resent.code === 200) await until(async () => (await request('/api/status')).json.runs.find(r => !seen.has(r.id) && r.kind === 'ask' && r.ref === made.pack.id && ['done', 'failed'].includes(r.state)));
    assert.equal(records().length, 1);
    return '重送 HTTP ' + resent.code;
  });
} finally { await stop(w); w = null; }
try {
  await check('9 指定對象的跟進', async () => {
    w = await world(true); const s = w.state();
    s.company.actors = [{ id: 'pc-a', name: '陳經理', kind: 'customer' }, { id: 'pc-b', name: '陳經理乙', kind: 'customer' }]; w.save(s);
    const made = await intake(w, [{ kind: 'followUp', date: '2026-11-25', action: '跟進陳經理的報價', why: '會面後跟進。' }], { aboutActorIds: ['pc-a'] });
    assert.equal(made.pack?.type, 'changeList'); await answer(w, made.pack);
    const tasks = w.state().tasks.filter(t => t.title.includes('跟進陳經理的報價'));
    assert.equal(tasks.length, 1); assert.deepEqual(tasks[0].actorIds, ['pc-a']);
  });
} finally { await stop(w); w = null; }
try {
  await check('10 重新交給 Zero 不進入其他雜項', async () => {
    w = await world(true);
    // 只有雜項行的單會按介面 8.3 自動確認；加一行要決定的項目，令單等創辦人作答。
    const made = await intake(w, [{ kind: 'misc', text: '無法配對的句子', why: '未能配對。' }, { kind: 'nextAction', text: '向陳經理寄出新報價', why: '會面後跟進。' }], { text: '無法配對的句子。向陳經理寄出新報價。' });
    const q = made.pack?.questions.find(x => x.row?.op === 'misc'); assert.ok(q, '事件入口沒有產生雜項行');
    await answer(w, made.pack, { [q.id]: { value: 'skip', choice: 'skip', resent: true } });
    const s = w.state(), input = s.inputs.find(i => i.id === made.input.id);
    assert.ok(input.effects.some(e => e.rowId === q.id && e.how === 'resent'));
    assert.ok(!(s.misc || []).some(x => x.source?.id === made.input.id));
  });
} finally { await stop(w); w = null; }
try {
  await check('11 帳本寫入失敗後重試', async () => {
    w = await world(true);
    const made = await intake(w, [{ kind: 'nextAction', text: '向陳經理寄出新報價', why: '會面後跟進。' }]);
    assert.equal(made.pack?.type, 'changeList');
    const stateFile = path.join(w.data, 'ledger', 'state.json');
    const originalMode = fs.statSync(stateFile).mode;
    let failed = false;
    try {
      fs.chmodSync(stateFile, 0o444);
      assert.equal(fs.statSync(stateFile).mode & 0o222, 0, '未能設成唯讀');
      try { await answer(w, made.pack); } catch { failed = true; }
      const during = w.state();
      assert.ok(failed, '未能重現寫入失敗');
      const log = fs.readFileSync(path.join(w.data, 'ledger', 'runs.log'), 'utf8');
      assert.match(log, /(?:EPERM|EACCES)[^\r\n]*state\.json|state\.json[^\r\n]*(?:EPERM|EACCES)/i, '沒有帳本寫入失敗證據');
      assert.notEqual(during.inputs.find(i => i.id === made.input.id).status, 'processed');
      assert.notEqual(during.company.nextExternalAction.text, '向陳經理寄出新報價');
    } finally { fs.chmodSync(stateFile, originalMode); }
    const retry = await request('/api/retry', {}); assert.equal(retry.code, 200);
    await until(() => w.state().inputs.find(i => i.id === made.input.id)?.status === 'processed');
    const after = w.state(), input = after.inputs.find(i => i.id === made.input.id);
    assert.equal(after.company.nextExternalAction.text, '向陳經理寄出新報價');
    assert.equal(input.effects.filter(e => e.packId === made.pack.id && e.rowId).length, 1);
  });
} finally { await stop(w); w = null; }
try {
  await check('12 補充後的新單及待決', async () => {
    w = await world(true); const id = assumption(w);
    const first = await intake(w, [{ kind: 'assumption', id, grade: 'did', why: '已有實際行動。' }]);
    assert.equal(first.pack?.type, 'changeList');
    const revised = await intake(w, [{ kind: 'assumption', id, grade: 'paid', why: '已有付款。' }], { supplementOf: first.pack.id, text: '補充：陳經理已付款。' });
    const view = await request('/api/ask?id=' + encodeURIComponent(first.pack.id));
    const latestId = view.json.supersededBy; assert.ok(latestId);
    const latest = read(path.join(w.data, 'asks', latestId + '.json'));
    assert.equal(latest.sheet.revisionOf, first.pack.id); assert.equal(latest.sheet.inputId, first.input.id);
    assert.ok(read(path.join(w.data, 'asks', first.pack.id + '.json')).questions.every(q => q.closed));
    assert.ok(!(await request('/api/asks')).json.snoozed.some(item => item.id === first.pack.id));
    assert.equal((await request('/api/status')).json.pendingCount, 1);
    assert.ok(revised.sent.json.supplementOf === first.pack.id);
  });
} finally { await stop(w); w = null; }
try {
  await check('開關關閉時使用舊事件包', async () => {
    w = await world(false);
    const made = await intake(w, [{ kind: 'assumption', id: assumption(w), grade: 'did', why: '已有實際行動。' }]);
    assert.ok(made.pack?.realEvent); assert.notEqual(made.pack.type, 'changeList');
    assert.equal((await request('/api/status')).json.features.changeList, false);
  });
} finally { await stop(w); }
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.error ? ': ' + r.error : r.info ? ': ' + r.info : ''}`);
console.log(`${results.filter(r => r.pass).length}/${results.length} passed`);
if (results.some(r => !r.pass)) process.exitCode = 1;
