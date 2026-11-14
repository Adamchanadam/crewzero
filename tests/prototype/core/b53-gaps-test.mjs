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
const load = name => import(pathToFileURL(path.join(proto, name)).href);
const [items, item, confirm, ledger, people, terms, syncOps, money, company] = await Promise.all(['event-items.mjs', 'item-ops.mjs', 'sheet-confirm.mjs', 'ledger-ops.mjs', 'people-ops.mjs', 'terms-ops.mjs', 'sync-ops.mjs', 'money-lib.mjs', 'company-page-check.mjs'].map(load));
const NAMES = createRequire(import.meta.url)(path.join(proto, 'names.js')), U = NAMES.ui;
const { RETURN_NAMES } = createRequire(import.meta.url)(path.join(proto, 'schema.js'));
const source = fs.readFileSync(path.join(proto, 'run.mjs'), 'utf8');
const section = (a, b) => { const i = source.indexOf(a), j = source.indexOf(b, i); assert(i >= 0 && j > i); return source.slice(i, j); };
const copy = x => structuredClone(x), today = '2026-11-13', now = '2026-11-13T12:00:00Z';
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
let failed = false;
function check(name, fn) { try { fn(); console.log('PASS ' + name); } catch (error) { failed = true; console.log('FAIL ' + name + '：' + error.message); } }

const stateForList = { tasks: Array.from({ length: 160 }, (_, i) => ({ id: 't' + i, title: '工作' + i, owner: 'zero', status: 'planned', dueAt: i % 3 === 0 ? '2026-11-20' : '2027-01-01' })), milestones: [{ id: 'm1', short: '里程碑', state: 'active', pathStatus: 'confirmed' }], company: { assumptions: [{ id: 'a1', text: '假設', grade: 'guess' }], actors: [{ id: 'p1', name: '對象甲', kind: 'customer' }] } };
const noteCtx = { fs, path, ROOT: proto, DIR: { company: out }, loadState: () => copy(stateForList), zeroList: items.zeroList, zeroAsOf: items.zeroAsOf, localIso: () => today + 'T09:00:00+00:00', todayIso: () => today, validDay: company.validDay, addDays, writeAttachments: () => [], currentRoute: () => [], writeConfirmedPage: () => {}, writeJSON: (file, value) => fs.writeFileSync(file, JSON.stringify(value)), };
Object.assign(noteCtx, { STATUS: 'status', readJSON: () => ({ runs: [{ id: 'own-run', ref: 'own' }] }) });
fs.writeFileSync(path.join(out, 'page.json'), '{}');
vm.createContext(noteCtx); vm.runInContext(section('function noteTask(', '\n}') + '\n}', noteCtx);
for (const type of ['adhoc', 'order']) check(type + ' 清單排序、截斷及省略數', () => {
  const sb = path.join(out, type); fs.mkdirSync(sb);
  noteCtx.noteTask(sb, type, '對象甲 工作5');
  const actual = JSON.parse(fs.readFileSync(path.join(sb, 'items.json'), 'utf8'));
  const all = items.zeroList(stateForList, { today });
  assert(all.length > 150);
  const priority = x => ['assumption', 'milestone', 'nextAction'].includes(x.kind) ? 0 : (x.name || x.title) && '對象甲 工作5'.includes(x.name || x.title) ? 1 : x.kind === 'todo' && company.validDay(x.value) && x.value <= addDays(today, 30) ? 2 : 3;
  const expected = all.map((x, i) => ({ x, i })).sort((a, b) => priority(a.x) - priority(b.x) || a.i - b.i).slice(0, 150).map(v => v.x);
  assert.deepEqual(actual.items, JSON.parse(JSON.stringify(expected))); assert.equal(actual.itemsOmitted, all.length - 150);
});
check('少於上限時不寫省略數', () => {
  const original = stateForList.tasks; stateForList.tasks = original.slice(0, 2);
  try { const sb = path.join(out, 'short'); fs.mkdirSync(sb); noteCtx.noteTask(sb, 'adhoc', ''); const list = JSON.parse(fs.readFileSync(path.join(sb, 'items.json'), 'utf8')); assert.equal(list.items.length, items.zeroList(stateForList, { today }).length); assert(!Object.hasOwn(list, 'itemsOmitted')); }
  finally { stateForList.tasks = original; }
});
check('清單剔除今次自己的臨時工作，省略數不包括它', () => {
  const original = stateForList.tasks; stateForList.tasks = [...original, { id: 'a-own', title: '自己', owner: 'zero', status: 'planned' }, { id: 'a-other', title: '另一工作', owner: 'zero', status: 'planned' }];
  try {
    const sb = path.join(out, 'own-run'); fs.mkdirSync(sb); noteCtx.noteTask(sb, 'adhoc', '自己 另一工作');
    const list = JSON.parse(fs.readFileSync(path.join(sb, 'items.json'), 'utf8'));
    const all = items.zeroList(stateForList, { today }); assert(all.some(x => x.id === 'a-own'));
    assert(!list.items.some(x => x.kind === 'todo' && x.id === 'a-own')); assert(list.items.some(x => x.id === 'a-other'));
    assert.equal(list.itemsOmitted, all.length - 1 - list.items.length);
  } finally { stateForList.tasks = original; }
});
check('清單段落說明先對照及引用編號', () => { const text = fs.readFileSync(path.join(proto, 'ai-note.md'), 'utf8'); assert.match(text, /items\.json[^\r\n]*先對照[^\r\n]*編號/); });

let state, serial = 0;
const ctx = { path, formatMoney: money.formatMoney, NAMES, U, RETURN_NAMES, DIR: { answers: out }, sheetPlan: confirm.sheetPlan, matchActorName: people.matchActorName, applyChange: item.applyChange, applyNewActor: people.applyNewActor, applyPeopleAnswer: people.applyPeopleAnswer, pnorm: people.norm, mixSpace: people.mixSpace, rematchOpenActorQuestions() {}, ADVANCED: false, applyNewTerm: terms.applyNewTerm, nextActorId: people.nextActorId, followUpTaskId: ledger.followUpTaskId, loadPack: () => null, loadState: () => copy(state), saveState: s => { state = copy(s); }, todayIso: () => today, localIso: () => now, newestEventDate: ledger.newestEventDate, makeId: p => p + '-test-' + (++serial), writeJSON: (f, x) => fs.writeFileSync(f, JSON.stringify(x)), appendEvent: item.appendEvent, log() {}, isSim: () => false, stamp: () => '123', randomUUID: () => String(++serial), activeMilestones: syncOps.activeMilestones, deriveActors: (_p, _m, a) => a, loadPage: () => ({}), clip: (s, n) => String(s).slice(0, n), finish() {}, step() {}, placeTyped: ps => ps.map(p => ({ id: p.id, count: p.questions.length })) };
Object.assign(ctx, { listPacks: () => [] });
vm.createContext(ctx);
vm.runInContext(section('const dayText =', 'function founderUpdatedAfter(') + section('function pushEvent(', 'function addEvent(') + section('const EV_RANK =', '// CrewZero 整理的會議紀錄') + section('const INPROG =', 'function secondProblem(') + section('const eventGradeChange =', '// 你確認真實事件') + '\nthis.confirmSheet = handleSheetConfirm;', ctx);
for (const [label, basisDate, basisAssumed] of [['確定日期', '2026-11-10', false], ['假定日期', '2026-11-09', true], ['沒有日期', '', true]]) check('已發生事件：' + label, () => {
  state = { inputs: [{ id: 'in-event', eventDate: today, status: 'awaitingFounder', effects: [] }], events: [], tasks: [], milestones: [], company: { actors: [], assumptions: [] } };
  const row = { kind: 'happened', op: 'timeline', target: 'new', field: '', from: null, to: { title: '事件甲' }, actorIds: [], basisDate, basisAssumed, parent: 'ops' };
  const pack = { id: 'b53', type: 'changeList', sheet: { inputId: 'in-event' }, questions: [{ id: 'r1', kind: 'row', effect: 'tentative', row }] };
  ctx.confirmSheet({ id: 'run' }, pack, { answers: { r1: { choice: 'accept' } } });
  const event = state.events.find(e => e.type === 'happened'); assert(event); assert.equal(event.basisDate, basisDate); assert.equal(event.basisAssumed, basisAssumed);
});

check('每週訪問只答已完成：輸入日期屬假定', () => {
  state = { inputs: [], interviews: { lastFor: today }, events: [], tasks: [], milestones: [{ id: 'm1', short: '甲', state: 'active', pathStatus: 'confirmed' }], company: { actors: [], assumptions: [] } };
  let registration;
  Object.assign(ctx, ledger, { registerInput: (s, input) => { registration = copy(input); return ledger.registerInput(s, input); }, replyArchived: x => x, replySubmittedAt: () => now, founderUpdatedAfter: () => false, factMergeOn: () => false, dupPool: () => [], fnv: x => String(x.length), finishCelebration() {}, writeInterviewRecord() {}, placeTyped: ps => ps.map(p => p.id) });
  vm.runInContext(section('function eventPack(', 'function openSheets(') + section('function handleInterviewAnswer(', '// 撤回一站') + '\nthis.interview = handleInterviewAnswer;', ctx);
  const q = { id: 'done', bind: 'overdue', overdue: { milestoneId: 'm1' } };
  ctx.interview({ id: 'run' }, { id: 'weekly', rhythm: { on: today }, questions: [q] }, { answers: { done: { value: U.overdueDone, reply: 'done.md' } } }, new Set(['done']));
  assert.equal(registration.eventDate, today); assert.equal(registration.dateAssumed, true); assert.equal(state.inputs[0].dateAssumed, true);
});
if (failed) process.exitCode = 1;
