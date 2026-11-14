import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { usePass, certifyDirect, seedCompany } from '../lib/testkit.mjs';

const [protoArg, outArg, port, fake] = process.argv.slice(2);
assert.ok(protoArg && outArg && port && fake);
const proto = path.resolve(protoArg), out = path.resolve(outArg), data = path.join(out, 'data');
const base = 'http://127.0.0.1:' + port;
assert.ok(!fs.existsSync(out));
fs.mkdirSync(out, { recursive: true });
seedCompany(data, proto);
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); };
const page = JSON.parse(fs.readFileSync(path.join(data, 'company', 'page.json'), 'utf8'));
write(path.join(data, 'ledger', 'confirmed.json'), { company: page.company.name, pageId: page.page.id, confirmedAt: new Date().toISOString(), order: page.path.milestones.map(m => m.id), values: {}, edits: [] });
write(path.join(data, 'ledger', 'state.json'), { schemaVersion: 1, intake: { state: 'complete' }, tasks: [{ id: 'fu-in-2026-11-03-091455-120-q2', title: 'Task', status: 'active' }, { id: 'fu-in-2026-11-05-140210-331-q1', title: 'Candidate', status: 'active' }], events: [], milestones: [{ id: 'm2', short: 'Milestone', state: 'active' }, { id: 'archived', short: 'Archived', archivedAt: '2026-01-01' }], interviews: { applied: {} }, company: { actors: [{ id: 'pr-a1', name: 'Actor', org: 'Org', kind: 'customer' }, { id: 'merged', mergedInto: 'pr-a1' }], assumptions: [{ id: 'H1', text: 'Assumption' }, { id: 'dropped', status: 'dropped' }], nextExternalAction: { text: 'Next action', date: '2026-11-20' } } });
fs.writeFileSync(path.join(data, 'ledger', '.lock'), String(process.pid));
const fixture = JSON.parse(fs.readFileSync(new URL('../fixtures/changelist/sample-pack.json', import.meta.url), 'utf8'));
const moneyQuestion = fixture.questions.find(question => question.id === 'r8');
const rejectQuestion = { ...moneyQuestion, id: 'r8-reject', money: { ...moneyQuestion.money, id: 'mn-20261113-101500-002' } };
const pack = { ...fixture, id: 'ask-sheet-25', questions: [...fixture.questions, rejectQuestion] };
write(path.join(data, 'asks', pack.id + '.json'), pack);
const newer = { ...pack, id: 'ask-sheet-25-next', sheet: { ...pack.sheet, revisionOf: pack.id } };
const latest = { ...pack, id: 'ask-sheet-25-latest', sheet: { ...pack.sheet, revisionOf: newer.id } };
write(path.join(data, 'asks', newer.id + '.json'), newer);
write(path.join(data, 'asks', latest.id + '.json'), latest);
const closedMoney = { ...pack, id: 'ask-sheet-closed-money', questions: pack.questions.map(q => q.id === 'r8' ? { ...q, closed: true } : q) };
const cycleA = { ...pack, id: 'ask-cycle-a', sheet: { ...pack.sheet, revisionOf: 'ask-cycle-b' } };
const cycleB = { ...pack, id: 'ask-cycle-b', sheet: { ...pack.sheet, revisionOf: cycleA.id } };
const answered = { ...pack, id: 'ask-answered' };
const adhoc = { id: 'ask-adhoc-no-sheet', type: 'adhoc', questions: [{ id: 'q1', value: 'yes' }] };
const referenced = { ...pack, id: fixture.questions[10].row.candidate, title: 'Referenced sheet' };
for (const item of [closedMoney, cycleA, cycleB, answered, adhoc, referenced]) write(path.join(data, 'asks', item.id + '.json'), item);
write(path.join(data, 'ledger', 'answers', answered.id + '.json'), { answers: Object.fromEntries(answered.questions.map(q => [q.id, { value: 'accept' }])) });
const review86 = { ...pack, id:'ask-review-86' };
const review86b = { ...pack, id:'ask-review-86b', questions: pack.questions.map(q => q.id==='r6' ? { ...q, row:{...q.row, op:'elsewhere', target:'new', from:'舊值'} } : q) };
write(path.join(data,'asks',review86b.id+'.json'),review86b);
write(path.join(data,'ledger','answers',review86b.id+'.json'),{answers:{},sheetResult:{changed:[{rowId:'r6',reason:'op',nowOp:'add',now:null}]}});
const reviewFile86 = path.join(data, 'asks', review86.id + '.json');
write(reviewFile86, review86);
write(path.join(data, 'ledger', 'answers', review86.id + '.json'), { answers:{}, sheetResult:{changed:[{rowId:'r11',reason:'op',nowOp:'update',now:'現值'},{rowId:'r1',reason:'from',now:{op:'timeline',from:'另一現值'}}]} });
const review89b = { ...pack, id: 'ask-review-89b' };
const reviewFile89b = path.join(data, 'asks', review89b.id + '.json');
write(reviewFile89b, review89b);
write(path.join(data, 'ledger', 'answers', review89b.id + '.json'), { answers: {}, sheetResult: { changed: [
  { rowId: 'r6', reason: 'similar', nowOp: 'similar', now: { op: 'similar', similarTo: 'pr-a1', similarName: 'Actor' } },
  { rowId: 'r7', reason: 'linkedSimilar', nowOp: 'similar', now: { op: 'similar', ofRow: 'r6' } },
  { rowId: 'r2', reason: 'gone', nowOp: 'similar', now: { op: 'similar' } }
] } });
await certifyDirect(data, proto, fake);
const server = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: fake, SOS_NO_OPEN: '1', SOS_SHEETS: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const api = async (route, body, signal) => {
  const response = await fetch(base + route, { method: body === undefined ? 'GET' : 'POST', headers: body === undefined ? undefined : { 'Content-Type': 'application/json', Origin: base }, body: body === undefined ? undefined : JSON.stringify(body), signal });
  return { code: response.status, json: await response.json() };
};
const results = [];
const check = async (name, fn) => { try { await fn(); results.push({ name, pass: true }); } catch (error) { results.push({ name, pass: false, info: String(error.message).replace(/\s*\r?\n\s*/g, ' ') }); } };
try {
  let ready = false;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base + '/api/health')).ok) { ready = true; break; } } catch {} await sleep(250); }
  assert.ok(ready); await usePass(base);
  await check('確認單功能已開啟', async () => assert.equal((await api('/api/status')).json.features.changeList, true));
  const view = await api('/api/ask?id=' + pack.id);
  await check('新增行再看時交出 add 及空的原值', async () => {
    const response=await api('/api/ask?id='+review86b.id), q=response.json.pack.questions.find(x=>x.id==='r6');
    assert.equal(response.code,200); assert.equal(q.row.op,'add'); assert.equal(q.row.from,null);
  });
  await check('再看行顯示試算處理種類及現值，原單不變', async () => {
    const before=fs.readFileSync(reviewFile86,'utf8'), response=await api('/api/ask?id='+review86.id);
    assert.equal(response.code,200);
    for (const [id,op,from] of [['r11','update','現值'],['r1','timeline','另一現值']]) { const q=response.json.pack.questions.find(x=>x.id===id); assert.equal(q.row.op,op); assert.equal(q.row.from,from); }
    assert.equal(fs.readFileSync(reviewFile86,'utf8'),before);
  });
  const before89b = fs.readFileSync(reviewFile89b, 'utf8'), response89b = await api('/api/ask?id=' + review89b.id);
  for (const [id, label] of [['r6', '相近新對象'], ['r7', '相近對象依附行'], ['r2', '已不存在事項']]) {
    await check(label + '保留原行', async () => {
      assert.equal(response89b.code, 200);
      assert.deepEqual(response89b.json.pack.questions.find(q => q.id === id).row, review89b.questions.find(q => q.id === id).row);
    });
  }
  await check('相近新對象保留 add', async () => assert.equal(response89b.json.pack.questions.find(q => q.id === 'r6').row.op, 'add'));
  await check('相近對象再看不改原單', async () => assert.equal(fs.readFileSync(reviewFile89b, 'utf8'), before89b));
  await check('讀取確認單成功', async () => assert.equal(view.code, 200));
  await check('reference contents', async () => { assert.deepEqual(view.json.refs.actors['pr-a1'], { name: 'Actor', org: 'Org', kind: 'customer' }); assert.deepEqual(view.json.refs.milestones.m2, { name: 'Milestone' }); assert.deepEqual(view.json.refs.items['next-action'], { kind: 'nextAction', title: 'Next action' }); assert.deepEqual(view.json.refs.items['fu-in-2026-11-05-140210-331-q1'], { kind: 'todo', title: 'Candidate' }); assert.deepEqual(view.json.refs.sheets[fixture.questions[10].row.candidate], { title: 'Referenced sheet' }); });
  await check('choice contents', async () => { assert.deepEqual(view.json.choices.actors.map(x => x.id), ['pr-a1']); assert.deepEqual(view.json.choices.milestones.map(x => x.id), ['ops', 'm2']); assert.deepEqual(view.json.choices.items.map(x => x.id).sort(), ['H1', 'fu-in-2026-11-03-091455-120-q2', 'fu-in-2026-11-05-140210-331-q1', 'm2'].sort()); }); await check('顯示日期關卡', async () => assert.equal(view.json.dateGate, true));
  await check('題目帶有必答標記', async () => assert.equal(typeof view.json.pack.questions[0].mustDecide, 'boolean')); await check('顯示最新替代單', async () => assert.equal(view.json.supersededBy, latest.id));
  await check('revision cycle terminates', async () => { const response = await api('/api/ask?id=' + cycleA.id, undefined, AbortSignal.timeout(3000)); assert.equal(response.code, 200); assert.equal(response.json.supersededBy, cycleB.id); });
  for (const id of [answered.id, adhoc.id, '../ask-sheet-25', 'ask-sheet-25/../x', 'ask-sheet-25\\x']) await check('invalid supplement ' + id, async () => assert.equal((await api('/api/intake', { kind: 'note', type: 'event', text: 'Invalid supplement', supplementOf: id })).code, 400));
  const supplement = await api('/api/intake', { kind: 'note', type: 'event', text: 'Supplement', supplementOf: pack.id });
  await check('補充資料送出成功', async () => assert.equal(supplement.code, 202)); await check('補充資料關聯確認單', async () => assert.equal(supplement.json.supplementOf, pack.id));
  await check('補充資料檔案記錄關聯', async () => assert.equal(JSON.parse(/```json\s*([\s\S]*?)```/.exec(fs.readFileSync(path.join(data, 'founder', 'inbox', supplement.json.id + '-note-event.md'), 'utf8'))[1]).supplementOf, pack.id));
  await check('拒絕不存在的補充對象', async () => assert.equal((await api('/api/intake', { kind: 'note', type: 'event', text: 'Other', supplementOf: 'missing' })).code, 400));
  const reply = (answers, sheet) => {
    const machine = { format: 'startup-os.ask-reply/0.1', pack: pack.id, answers, ...(sheet === undefined ? {} : { sheet }) };
    return ['kind: ask-answer', 'ref: ' + pack.id, 'option: confirm', 'rev: 1', 'hash: ' + view.json.hash, 'batch: false', 'shownAt: 2026-11-13T10:00:00+00:00', '', '```json', JSON.stringify(machine), '```', ''].join('\n');
  };
  const submit = (answers, sheet) => api('/api/submit', { kind: 'ask-answer', ref: pack.id, text: reply(answers, sheet) });
  const row = [{ id: 'r1', value: 'accept', choice: 'accept' }];
  const files = dir => fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
  const repliesDir = path.join(data, 'founder', 'replies'), pendingDir = path.join(data, 'ledger', 'money', 'pending');
  const rejectedBefore = { replies: files(repliesDir), pending: files(pendingDir) };
  const missing = await submit(row); await check('缺日期答覆遭拒', async () => assert.equal(missing.code, 400)); await check('缺日期錯誤代碼', async () => assert.equal(missing.json.error, 'date-needed'));
  await check('rejected submission leaves no files', async () => assert.deepEqual({ replies: files(repliesDir), pending: files(pendingDir) }, rejectedBefore));
  const { validateAskReply, NAMES } = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
  const mismatchBefore = { replies: files(repliesDir), pending: files(pendingDir) };
  const mismatch = await submit([{ id: 'r8', value: NAMES.ui.mnyConfirm, choice: 'skip' }], { basisAssumed: true });
  await check('money choice mismatch rejected', async () => assert.equal(mismatch.code, 400));
  await check('money rejection leaves no files', async () => assert.deepEqual({ replies: files(repliesDir), pending: files(pendingDir) }, mismatchBefore));
  await check('假設日期答覆成功', async () => assert.equal((await submit(row, { basisAssumed: true })).code, 200));
  const otherRejectedBefore = { replies: files(repliesDir), pending: files(pendingDir) };
  await check('拒絕修改後入帳', async () => assert.equal((await submit([{ id: 'r8', value: NAMES.ui.mnyConfirmEdit }], { basisAssumed: true })).code, 400));
  await check('非雜項拒絕重新送出', async () => assert.equal((await submit([{ id: 'r1', value: 'skip', choice: 'skip', resent: true }], { basisAssumed: true })).code, 400));
  await check('other rejected submissions leave no files', async () => assert.deepEqual({ replies: files(repliesDir), pending: files(pendingDir) }, otherRejectedBefore));
  const storedAnswer = { sheet: { basisDate: '2026-11-12' }, answers: {} };
  write(path.join(data, 'ledger', 'answers', pack.id + '.json'), storedAnswer);
  const parsedStoredReply = { ok: true, head: { kind: 'ask-answer', ref: pack.id }, machine: { format: 'startup-os.ask-reply/0.1', pack: pack.id, answers: row } };
  await check('stored date pure validation accepts', async () => assert.equal(validateAskReply(parsedStoredReply, pack, storedAnswer).ok, true));
  await check('stored date submit agrees', async () => assert.equal((await submit(row)).code, 200));
  const closedView = await api('/api/ask?id=' + closedMoney.id);
  const closedMachine = { format: 'startup-os.ask-reply/0.1', pack: closedMoney.id, answers: [{ id: 'r8', value: NAMES.ui.mnyConfirm, choice: 'accept' }], sheet: { basisAssumed: true } };
  const closedText = ['kind: ask-answer', 'ref: ' + closedMoney.id, 'option: confirm', 'rev: 1', 'hash: ' + closedView.json.hash, 'batch: false', 'shownAt: 2026-11-13T10:00:00+00:00', '', '```json', JSON.stringify(closedMachine), '```', ''].join('\n');
  const closedResult = await api('/api/submit', { kind: 'ask-answer', ref: closedMoney.id, text: closedText });
  await check('closed money submission accepted', async () => assert.equal(closedResult.code, 200));
  await check('closed money creates no pending record', async () => assert.equal(fs.existsSync(path.join(pendingDir, moneyQuestion.money.id + '.json')), false));
  const accepted = await submit([{ id: 'r2', value: 'edit', choice: 'edit', to: 'Updated' }, { id: 'r3', value: 'retarget', choice: 'retarget', target: 'new' }], { basisDate: '2026-11-12', basisAssumed: false });
  await check('修改及改指向答覆成功', async () => assert.equal(accepted.code, 200));
  const savedMachine = () => JSON.parse(/```json\s*([\s\S]*?)```/.exec(fs.readFileSync(path.join(data, 'founder', 'replies', accepted.json.file), 'utf8'))[1]);
  await check('保留修改選擇', async () => assert.equal(savedMachine().answers[0].choice, 'edit')); await check('保留修改內容', async () => assert.equal(savedMachine().answers[0].to, 'Updated')); await check('保留改指向目標', async () => assert.equal(savedMachine().answers[1].target, 'new')); await check('保留依據日期', async () => assert.equal(savedMachine().sheet.basisDate, '2026-11-12'));
  const pending = path.join(data, 'ledger', 'money', 'pending');
  const rejectFile = path.join(pending, rejectQuestion.money.id + '.json');
  const rejectedMoney = await submit([{ id: rejectQuestion.id, value: NAMES.ui.mnyReject }], { basisAssumed: true });
  await check('收支行不入帳：送出成功', async () => assert.equal(rejectedMoney.code, 200));
  await check('收支行不入帳：暫存區沒有該筆紀錄', async () => assert.equal(fs.existsSync(rejectFile), false));
  const confirmedMoney = await submit([{ id: moneyQuestion.id, value: NAMES.ui.mnyConfirm }], { basisAssumed: true });
  await check('收支行入帳：送出成功', async () => assert.equal(confirmedMoney.code, 200));
  const confirmedRecord = () => JSON.parse(fs.readFileSync(path.join(pending, moneyQuestion.money.id + '.json'), 'utf8'));
  await check('收支行入帳：暫存區有該筆紀錄', async () => assert.equal(confirmedRecord().id, moneyQuestion.money.id));
  await check('收支行入帳：紀錄來源為 receipt', async () => assert.equal(confirmedRecord().source, 'receipt'));
} finally { server.kill(); }
for (const result of results) console.log(`${result.pass ? 'PASS' : 'FAIL'} ${result.name}${result.info ? ': ' + result.info : ''}`);
console.log(`${results.filter(result => result.pass).length}/${results.length} passed`);
if (results.some(result => !result.pass)) process.exitCode = 1;
