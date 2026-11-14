import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [protoArg, outArg] = process.argv.slice(2);
assert(protoArg && outArg);
const proto = path.resolve(protoArg), out = path.resolve(outArg);
fs.mkdirSync(out, { recursive: true });
const ledger = await import(pathToFileURL(path.join(proto, 'ledger-ops.mjs')).href);
const { applyChange } = await import(pathToFileURL(path.join(proto, 'item-ops.mjs')).href);
const { validDay } = await import(pathToFileURL(path.join(proto, 'company-page-check.mjs')).href);
const NAMES = createRequire(import.meta.url)(path.join(proto, 'names.js')), U = NAMES.ui;
const source = fs.readFileSync(path.join(proto, 'run.mjs'), 'utf8');
const section = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); assert(start >= 0 && end > start); return source.slice(start, end); };
const today = '2026-11-13', now = '2026-11-13T12:00:00Z', copy = x => structuredClone(x);
const base = () => ({ interviews: {}, inputs: [{ id: 'in-event', eventDate: '2026-11-01', dateAssumed: false }], events: [], tasks: [], milestones: [{ id: 'm1', short: '甲', state: 'active', pathStatus: 'confirmed', order: 1 }], company: { actors: [], assumptions: [{ id: 'a1', text: '假設', grade: 'guess', changedAt: '2026-11-01' }], nextExternalAction: { text: '舊動作', milestoneId: 'm1', basisDate: '2026-11-01' } } });
let state = base(), captured, gate, taskArgs;
const ctx = {
  NAMES, U, STATE: 'state', DIR: { ledger: 'ledger' }, ROOT: 'root', PRACTICE_DIR: 'practice', ADVANCED: false,
  inputHasOpenPacks: () => false,
  ...ledger, applyChange, validDay, path, fs: { writeFileSync() {}, copyFileSync() {} },
  mergeInPlace: (target, next) => Object.assign(target, next),
  loadState: () => copy(state), saveState: s => { state = copy(s); }, readJSON: (_p, fallback) => fallback,
  writeJSON() {}, addEvent() {}, pushEvent: (s, e) => s.events.push(e), step() {}, finish() {},
  newSandbox: () => 'sandbox', writeCounterparts() {}, eventTask: (_sb, _s, ev) => { taskArgs = copy(ev); }, runAIStep() {},
  registerInput: (s, input) => { captured = copy(input); return ledger.registerInput(s, input); },
  todayIso: () => today, localIso: () => now, makeId: p => p + '-test',
  replySubmittedAt: () => now, founderUpdatedAfter: () => false, factMergeOn: () => false,
  clip: (s, n) => String(s).slice(0, n), dayText: s => s, currentRoute: () => [],
  addDays: (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); },
  rhythmOf: () => ({ interviewWeekday: 1 }), isWeekday: () => true, nextWeekday: () => '2026-11-20',
  EV_RANK: g => ({ guess: 0, said: 1, did: 2, paid: 3 }[g] ?? 0), noteCelebration() {}, finishCelebration() {},
  writeInterviewRecord() {}, appendLog() {}, uniqueInputId: (_s, id) => id, stamp: () => '123', replyArchived: () => '',
  eventGradeChange: () => '級別', eventGradeTitle: () => '級別', eventNextChange: () => '動作', eventFollowChange: () => '跟進',
  compareByDate: args => { gate = copy(args); return ledger.compareByDate(args); },
};
vm.createContext(ctx);
vm.runInContext(section('async function handleDebrief(', 'function noteTask(') + section('function handleEventConfirm(', '/* ---------- 深化站點') + section('function handleInterviewAnswer(', '// 撤回一站') + '\nthis.debrief = handleDebrief; this.event = handleEventConfirm; this.interview = handleInterviewAnswer;', ctx);
const results = [];
async function check(name, fn) { try { await fn(); results.push(true); console.log('PASS ' + name); } catch (e) { results.push(false); console.log('FAIL ' + name + '：' + e.message); } }
function interview(q, value) { return ctx.interview({ id: 'run', result: {} }, { id: 'ask-test', title: '訪問', rhythm: { on: '2026-11-06' }, questions: [q] }, { answers: { [q.id]: { value } } }, new Set([q.id])); }
function event(op, answer, extra = {}) {
  const apply = { op, basisDate: '2026-11-01', basisAssumed: false, basisFrom: 'in-event', ...extra };
  return ctx.event({ id: 'run' }, { id: 'pack', realEvent: { inputId: 'in-event', date: '2026-11-01' }, questions: [{ id: 'q', options: [{ text: '原選項', apply }] }] }, { answers: { q: { value: answer } } });
}
await check('週訪問級別：歷史及旁欄標為假定，現值更新', () => {
  state = base(); interview({ id: 'a', bind: 'assume', options: [{ text: '維持', apply: { id: 'a1', grade: 'guess' } }, { text: '升級', apply: { id: 'a1', grade: 'did' } }] }, '升級');
  const a = state.company.assumptions[0]; assert.equal(a.grade, 'did'); assert.equal(a.changedAt, today); assert.equal(a.changedAtAssumed, true); assert.equal(a.history[0].basisDate, ''); assert.equal(a.history[0].basisAssumed, true);
});
// 測試真實訪問紀錄輸出，並量度是否呼叫級別寫入或慶祝。
let recordText = '', gradeWrites = 0, celebrationCalls = 0;
ctx.DIR.work = 'work';
ctx.fs.mkdirSync = () => {};
ctx.fs.writeFileSync = (_file, text) => { recordText = text; };
ctx.applyChange = (...args) => { gradeWrites++; return applyChange(...args); };
ctx.noteCelebration = () => { celebrationCalls++; };
vm.runInContext(section('function writeInterviewRecord(', '// 每月覆核'), ctx);
const gradeQuestion = { id: 'a', bind: 'assume', ask: '假設級別？', options: [
  { text: '維持「假設」', apply: { id: 'a1', grade: 'guess' } },
  { text: '改為「口頭表示」', apply: { id: 'a1', grade: 'said' } },
  { text: '改為「實際行動」', apply: { id: 'a1', grade: 'did' } }
] };
for (const [name, current, answer, expected, writes] of [
  ['放題後改為口頭表示，再答維持：保留新級別並記錄答案', 'said', '維持「假設」', 'said', 0],
  ['放題後改為口頭表示，再答實際行動：保留新級別並記錄答案', 'said', '改為「實際行動」', 'said', 0],
  ['放題後沒有改動，再答口頭表示：照舊寫入', 'guess', '改為「口頭表示」', 'said', 1],
  ['放題後沒有改動，再答維持：級別不變', 'guess', '維持「假設」', 'guess', 0]
]) await check(name, () => {
  state = base(); state.company.assumptions[0].grade = current;
  const original = copy(state.company.assumptions[0]);
  const store = { answers: { a: { value: answer } } };
  const run = { id: 'run', result: {} };
  gradeWrites = 0; celebrationCalls = 0; recordText = '';
  ctx.interview(run, { id: 'ask-test', title: '訪問', rhythm: { on: '2026-11-06' }, questions: [gradeQuestion] }, store, new Set(['a']));
  assert.equal(state.company.assumptions[0].grade, expected);
  assert.equal(gradeWrites, writes);
  assert.equal(celebrationCalls, writes);
  if (!writes) assert.deepEqual(state.company.assumptions[0], original);
  else assert.equal(state.company.assumptions[0].history.length, 1);
  assert.equal(store.answers.a.value, answer);
  assert(recordText.includes('- 答：' + answer));
  assert(state.interviews.applied['ask-test'].includes('a'));
});
await check('週訪問下一個對外動作：旁欄及歷史標為假定', () => {
  state = base(); interview({ id: 'n', bind: 'next' }, '新動作'); const a = state.company.nextExternalAction;
  assert.equal(a.text, '新動作'); assert.equal(a.basisDate, today); assert.equal(a.basisAssumed, true); assert.equal(a.history[0].basisDate, ''); assert.equal(a.history[0].basisAssumed, true);
});
await check('週訪問文字答案：收到日期標為假定', () => {
  state = base(); captured = undefined; taskArgs = undefined; interview({ id: 't', bind: 'none', ask: '問題' }, '文字答案'); assert.equal(captured.eventDate, today); assert.equal(captured.dateAssumed, true); assert.equal(taskArgs.dateAssumed, true);
});
await check('會後紀錄：工作日期不遲於今日為確實', async () => {
  for (const dueAt of ['2026-10-20', today]) { state = base(); state.tasks = [{ id: 'meeting', dueAt }]; await ctx.debrief({ id: 'run', ref: 'test' }, { taskId: 'meeting', meetingDate: '2026-01-01', commitment: 'yes' }, '內容'); assert.equal(captured.eventDate, dueAt); assert.equal(captured.dateAssumed, false); }
});
await check('會後紀錄：沒有工作編號或找不到工作時為假定', async () => {
  for (const taskId of ['', 'missing']) { state = base(); await ctx.debrief({ id: 'run', ref: 'test' }, { taskId, meetingDate: '2026-01-01', commitment: 'yes' }, '內容'); assert.equal(captured.eventDate, today); assert.equal(captured.dateAssumed, true); }
});
await check('會後紀錄：已取消工作忽略日期，時間格式取日期', async () => {
  for (const [task, expected, assumed] of [[{id:'meeting',status:'cancelled',dueAt:'2026-10-20'},today,true],[{id:'meeting',dueAt:'2026-10-20T12:30:00Z'},'2026-10-20',false],[{id:'meeting',dueAt:'2026-11-20T12:30:00Z'},today,true]]) { state=base(); state.tasks=[task]; await ctx.debrief({id:'run',ref:'test'},{taskId:'meeting',commitment:'yes'},'內容'); assert.equal(captured.eventDate,expected); assert.equal(captured.dateAssumed,assumed); }
});
await check('會後紀錄：工作日期遲於今日為假定', async () => {
  state = base(); state.tasks = [{ id: 'meeting', dueAt: '2026-11-20' }]; await ctx.debrief({ id: 'run', ref: 'test' }, { taskId: 'meeting', commitment: 'yes' }, '內容'); assert.equal(captured.eventDate, today); assert.equal(captured.dateAssumed, true);
});
await check('會後紀錄：工作沒有日期或日期無效時為假定', async () => {
  for (const dueAt of [undefined, '2026-02-30', '2026-10-20Tbad']) { state = base(); state.tasks = [{ id: 'meeting', dueAt }]; await ctx.debrief({ id: 'run', ref: 'test' }, { taskId: 'meeting', commitment: 'yes' }, '內容'); assert.equal(captured.eventDate, today); assert.equal(captured.dateAssumed, true); }
});
await check('事件自訂級別：依據日期為空及假定', () => {
  state = base(); gate = undefined; event('setAssumptionGrade', NAMES.evName('did'), { id: 'a1', grade: 'said' }); const a = state.company.assumptions[0];
  assert.equal(a.grade, 'did'); assert.equal(a.changedAtAssumed, true); assert.equal(gate.basisDate, ''); assert.equal(gate.basisAssumed, true);
});
await check('事件自訂動作：依據日期為空及假定', () => {
  state = base(); gate = undefined; event('setNextExternalAction', '自訂動作', { text: '原動作', milestoneId: 'm1' }); const a = state.company.nextExternalAction;
  assert.equal(a.text, '自訂動作'); assert.equal(a.basisDate, ''); assert.equal(a.basisAssumed, true); assert.equal(gate.basisDate, ''); assert.equal(gate.basisAssumed, true);
});
await check('事件自訂跟進日期：期限與依據分開', () => {
  state = base(); event('addFollowUp', '2026-12-05', { date: '2026-11-20', action: '跟進' }); const task = state.tasks[0];
  assert.equal(task.dueAt, '2026-12-05'); assert(!task.basisDate); assert.equal(task.basisAssumed, true); assert.deepEqual(ledger.recordBasis(state, { kind: 'task', id: task.id }), { has: true, date: '', assumed: true });
});
await check('工作依據：假定優先，確實日期及來源回落維持原樣', () => {
  state = base(); state.inputs.push({ id: 'in-minutes', eventDate: '2026-10-20', minutes: { id: 'min-1' } });
  const ref = { kind: 'task', id: 't' };
  for (const task of [{ id: 't', basisAssumed: true, basisDate: '2026-11-10', fromInput: 'in-event' }, { id: 't', basisAssumed: true, minutesSource: { id: 'min-1' }, fromInput: 'in-event' }]) { state.tasks = [task]; assert.deepEqual(ledger.recordBasis(state, ref), { has: true, date: '', assumed: true }); }
  for (const [task, date] of [[{ id: 't', basisDate: '2026-11-10', fromInput: 'in-event' }, '2026-11-10'], [{ id: 't', minutesSource: { id: 'min-1' }, fromInput: 'in-event' }, '2026-10-20'], [{ id: 't', fromInput: 'in-event' }, '2026-11-01'], [{ id: 't' }, '']]) { state.tasks = [task]; assert.deepEqual(ledger.recordBasis(state, ref), { has: true, date, assumed: false }); }
  state.tasks = []; assert.deepEqual(ledger.recordBasis(state, ref), { has: false, date: '', assumed: false });
});
await check('事件原有選項：保留原依據日期及結果', () => {
  state = base(); event('setNextExternalAction', '原選項', { text: '原動作', milestoneId: 'm1' }); const a = state.company.nextExternalAction;
  assert.equal(a.text, '原動作'); assert.equal(a.basisDate, '2026-11-01'); assert.equal(a.basisAssumed, undefined);
  state = base(); event('setNextExternalAction', '原選項', { text: '原動作', milestoneId: 'm1', basisDate: '', basisAssumed: true }); assert.equal(state.company.nextExternalAction.basisDate, '2026-11-01'); assert.equal(state.company.nextExternalAction.basisAssumed, true); assert.equal(gate.basisAssumed, false);
  state = base(); event('setAssumptionGrade', '原選項', { id: 'a1', grade: 'said' }); assert.equal(state.company.assumptions[0].grade, 'said'); assert.equal(state.company.assumptions[0].changedAt, '2026-11-01'); assert.equal(state.company.assumptions[0].changedAtAssumed, undefined);
  state = base(); event('addFollowUp', '原選項', { date: '2026-11-20', action: '跟進' }); assert.equal(state.tasks[0].dueAt, '2026-11-20'); assert.equal(state.tasks[0].basisDate, '2026-11-01'); assert.equal(state.tasks[0].basisAssumed, undefined);
});
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(x => !x)) process.exitCode = 1;
