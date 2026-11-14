import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [protoArg, outArg] = process.argv.slice(2);
assert(protoArg && outArg);
const proto = path.resolve(protoArg), out = path.resolve(outArg);
assert(!fs.existsSync(out), '輸出目錄已存在');
fs.mkdirSync(out, { recursive: true });
const ledger = await import(pathToFileURL(path.join(proto, 'ledger-ops.mjs')).href);
const { withdrawPlan } = await import(pathToFileURL(path.join(proto, 'input-fix.mjs')).href);
const NAMES = createRequire(import.meta.url)(path.join(proto, 'names.js')), U = NAMES.ui;
const source = fs.readFileSync(path.join(proto, 'run.mjs'), 'utf8');
const section = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); assert(start >= 0 && end > start); return source.slice(start, end); };
const copy = x => structuredClone(x), today = '2026-11-13', now = '2026-11-13T12:00:00Z';
const checks = [];
function check(name, fn) { try { fn(); console.log('PASS ' + name); checks.push(true); } catch (e) { console.log('FAIL ' + name + '：' + e.message); checks.push(false); } }
function world(kinds, textReply = 'text.md') {
  let state = { inputs: [{ id: 'in-iv-123' }], interviews: { lastFor: today }, events: [], tasks: [], milestones: [{ id: 'm1', short: '甲', state: 'active', pathStatus: 'confirmed' }], company: { actors: [], assumptions: [] } };
  const packs = [], tasks = [], registrations = [];
  let serial = 0;
  const ctx = {
    ...ledger, NAMES, U, DIR: {},
    loadState: () => copy(state), saveState: s => { state = copy(s); },
    registerInput: (s, input) => { const before = copy(s); const after = ledger.registerInput(s, input); registrations.push({ before, input: copy(input), after: copy(after) }); return after; },
    todayIso: () => today, localIso: () => now, stamp: () => '123', clip: (s, n) => String(s).slice(0, n), dayText: x => x,
    replyArchived: x => x, replySubmittedAt: () => now, founderUpdatedAfter: () => false, factMergeOn: () => false,
    dupPool: () => [], fnv: x => String(x.length),
    finishCelebration() {}, writeInterviewRecord() {}, step() {}, finish() {},
    placeTyped: ps => { packs.push(...copy(ps)); return ps.map(p => p.id); },
    newSandbox: () => 'sandbox', eventTask: (_sb, _s, ev) => { tasks.push(copy(ev)); }, runAIStep() {},
  };
  vm.createContext(ctx);
  vm.runInContext(section('function eventPack(', 'function openSheets(') + '\n' + section('function handleInterviewAnswer(', '// 撤回一站') + '\nthis.interview = handleInterviewAnswer; this.eventPack = eventPack;', ctx);
  const questions = [], answers = {};
  if (kinds.includes('done')) { questions.push({ id: 'done', bind: 'overdue', overdue: { milestoneId: 'm1' } }); answers.done = { value: U.overdueDone, reply: 'done.md' }; }
  if (kinds.includes('text')) { questions.push({ id: 'text', bind: 'none', ask: '問題' }); answers.text = { value: '文字答案', reply: textReply }; }
  const pack = { id: 'weekly', rhythm: { on: today }, questions }, store = { answers }, run = { id: 'run' };
  const send = () => ctx.interview(run, pack, store, new Set(questions.map(q => q.id)));
  send();
  return { state: () => state, packs, tasks, registrations, run, send, ctx };
}
const inputs = w => w.state().inputs.filter(i => i.id !== 'in-iv-123');
let both;
check('只答已完成：一筆輸入及一個連結的完成確認包', () => {
  const w = world(['done']), [i] = inputs(w); assert.equal(inputs(w).length, 1); assert.equal(w.packs.length, 1); assert.equal(w.packs[0].realEvent.inputId, i.id); assert.equal(i.packId, w.packs[0].id); assert.equal(i.file, 'done.md');
});
check('只答文字：一筆輸入及同編號事件工作', () => {
  const w = world(['text']), [i] = inputs(w); assert.equal(inputs(w).length, 1); assert.equal(w.tasks.length, 1); assert.equal('in-' + w.run.ref, i.id); assert.equal(w.tasks[0].ref, w.run.ref); assert.equal(i.dateAssumed, true);
});
check('兩種答案：同一輸入、確認包及文字工作，保留欄位', () => {
  both = world(['done', 'text']); const [i] = inputs(both), [first, second] = both.registrations;
  assert.equal(inputs(both).length, 1); assert.equal(first.input.id, second.input.id); assert.equal(both.packs[0].realEvent.inputId, i.id); assert.equal('in-' + both.run.ref, i.id); assert.equal(both.tasks[0].ref, both.run.ref);
  const prior = second.before.inputs.find(x => x.id === i.id), updated = second.after.inputs.find(x => x.id === i.id);
  for (const key of ['packId', 'awaitingFounderText', 'file']) assert.equal(updated[key], prior[key]);
  assert.equal(i.packId, both.packs[0].id); assert.equal(i.awaitingFounderText, U.eventAwaiting); assert.equal(i.file, 'text.md'); assert(i.title.includes('文字答案')); assert.equal(i.dateAssumed, true);
  const noTextFile = world(['done', 'text'], ''); assert.equal(inputs(noTextFile)[0].file, 'done.md');
});
check('撤回計劃：兩個題目包未答題均收起', () => {
  const input = inputs(both)[0], second = both.ctx.eventPack({ id: 'event-run' }, both.state(), input, [{ kind: 'milestone', id: 'm1', done: true }]);
  second.id = 'event-second';
  const packs = [...both.packs, second];
  const plan = withdrawPlan(both.state(), input.id, { opId: 'op-1', today, now, packs });
  for (const p of packs) { const close = plan.closeQuestions.find(x => x.packId === p.id); assert(close); assert.deepEqual(close.qids, p.questions.map(q => q.id)); }
});
check('同一答案重播：不新增輸入或工作', () => {
  const before = { count: inputs(both).length, packs: both.packs.length, tasks: both.tasks.length }; both.send();
  assert.deepEqual({ count: inputs(both).length, packs: both.packs.length, tasks: both.tasks.length }, before);
});
if (checks.some(x => !x)) process.exitCode = 1;
