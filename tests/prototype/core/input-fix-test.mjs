import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const load = name => import(pathToFileURL(path.resolve(PROTO, name)).href);
const fix = await load('input-fix.mjs');
const { applyChange } = await load('item-ops.mjs');
const { applyNewActor } = await load('people-ops.mjs');
const { applyFollowUp } = await load('ledger-ops.mjs');
const { makeEdit } = await load('money-lib.mjs');
const { rowsFromItems } = await load('sheet-build.mjs');
const { sheetPlan } = await load('sheet-confirm.mjs');
const { applyFounderOps } = await load('dash-lib.mjs');
let passed = 0, total = 0, tick = 0;
function test(name, fn) { total++; try { fn(); passed++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.stack); } }
function freeze(v) { if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const x of Object.values(v)) freeze(x); } return v; }
const now = '2026-11-13T10:00:00Z';
const opts = { opId: 'op-1', today: '2026-11-13', now, t: key => key };
const base = () => ({ inputs: ['in-a', 'in-b', 'in-c'].map(id => ({ id, effects: [] })), tasks: [{ id: 't1', title: 'Task', status: 'planned', dueAt: '2026-11-20', basisDate: '2026-11-01' }], milestones: [{ id: 'ms1', short: 'MS', state: 'active' }], company: { assumptions: [{ id: 'as1', text: 'A', grade: 'said', status: 'open', changedAt: '2026-11-01' }], actors: [{ id: 'ac1', name: 'A', status: 'active' }, { id: 'ac2', name: 'B', status: 'active' }], nextExternalAction: { text: 'Old', basisDate: '2026-11-01' } }, misc: [] });
function change(s, kind, id, values, src = 'in-a', date = '2026-11-10', extra = {}) {
  const r = applyChange(freeze(s), { kind, id, how: 'update', set: values, source: { kind: src.startsWith('op-') ? 'op' : 'input', id: src }, by: 'founder', confirmed: true, basisDate: date, basisAssumed: false, ...extra }, { now: `2026-11-13T11:${String(tick++ % 60).padStart(2, '0')}:00Z` });
  return r.state;
}
function add(s, kind, record, src = 'in-a') { return applyChange(freeze(s), { kind, id: record.id, how: 'add', record, source: { kind: 'input', id: src }, by: 'founder', confirmed: true, basisDate: '2026-11-10' }, { now }).state; }
const plan = s => fix.withdrawPlan(freeze(s), 'in-a', opts);
const effect = (s, targetKind, targetId, how, more = {}) => { const x = structuredClone(s); x.inputs[0].effects.push({ targetKind, targetId, packId: 'ask-1', rowId: 'r1', how, change: 'x', ...more }); return x; };
function execute(s, p) { let out = s; for (const c of JSON.parse(JSON.stringify(p)).changes) { const r = applyChange(freeze(out), c, { now }); out = r.state; if (['applied', 'reinforced'].includes(r.result) && c.after) { out = structuredClone(out); const rec = c.kind === 'nextAction' ? out.company.nextExternalAction : (c.kind === 'todo' ? out.tasks : c.kind === 'milestone' ? out.milestones : c.kind === 'actor' ? out.company.actors : c.kind === 'assumption' ? out.company.assumptions : out.misc).find(x => x.id === c.id); Object.assign(rec, c.after.set); for (const k of c.after.unset) delete rec[k]; } } return out; }

test('restore field using real history and applyChange', () => { const s = change(base(), 'todo', 't1', { dueAt: '2026-11-25' }); const p = plan(s); assert.equal(p.changes[0].set.dueAt, '2026-11-20'); const out = execute(s, p); assert.equal(out.tasks[0].dueAt, '2026-11-20'); assert.equal(out.tasks[0].history.at(-1).how, 'restore'); });
test('later source blocks even if value returns', () => { let s = change(base(), 'todo', 't1', { dueAt: '2026-11-25' }); s = change(s, 'todo', 't1', { dueAt: '2026-11-26' }, 'in-b', '2026-11-11'); s = change(s, 'todo', 't1', { dueAt: '2026-11-25' }, 'in-c', '2026-11-12'); assert.equal(plan(s).affected[0].why, 'changed'); });
test('interleaved A B A blocks', () => { let s = change(base(), 'todo', 't1', { dueAt: '2026-11-25' }); s = change(s, 'todo', 't1', { dueAt: '2026-11-28' }, 'in-b', '2026-11-11'); s = change(s, 'todo', 't1', { dueAt: '2026-11-30' }, 'in-a', '2026-11-12', { how: 'correct' }); const p = plan(s); assert.equal(p.changes.length, 0); assert.equal(p.affected[0].why, 'changed'); });
test('consecutive writes restore first value', () => { let s = change(base(), 'todo', 't1', { dueAt: '2026-11-25' }); s = change(s, 'todo', 't1', { dueAt: '2026-11-27' }, 'in-a', '2026-11-11', { how: 'correct' }); assert.equal(plan(s).changes[0].set.dueAt, '2026-11-20'); });
test('assumption two actors use record current', () => { let s = change(base(), 'assumption', 'as1', { grade: 'said' }, 'in-b', '2026-11-02', { actorId: 'ac1' }); s = change(s, 'assumption', 'as1', { grade: 'said' }, 'in-c', '2026-11-03', { actorId: 'ac2' }); s = change(s, 'assumption', 'as1', { grade: 'did' }, 'in-a', '2026-11-10', { actorId: 'ac1' }); s = change(s, 'assumption', 'as1', { grade: 'paid' }, 'in-b', '2026-11-11', { actorId: 'ac2' }); const p = plan(s); assert.equal(p.changes.length, 0); assert.equal(p.affected.length, 1); });
test('assumption restores recordFrom and side fields', () => { let s = change(base(), 'assumption', 'as1', { grade: 'said' }, 'in-b', '2026-11-02', { actorId: 'ac1' }); s = change(s, 'assumption', 'as1', { grade: 'did' }, 'in-a', '2026-11-10'); s = structuredClone(s); Object.assign(s.company.assumptions[0], { sourceId: 'in-a', changedAt: '2026-11-10', status: 'supported' }); const p = plan(s), a = execute(s, p).company.assumptions[0]; assert.equal(a.grade, 'said'); assert.equal(a.status, 'open'); assert.equal(a.changedAt, '2026-11-02'); assert.equal(a.changedAtAssumed, false); assert.equal(a.sourceId, undefined); });
test('actor voice after against is manual', () => { let s = change(base(), 'assumption', 'as1', { grade: 'guess' }, 'in-b', '2026-11-02', { actorId: 'ac1', against: true }); s = change(s, 'assumption', 'as1', { grade: 'did' }, 'in-a', '2026-11-10', { actorId: 'ac1' }); const p = plan(s); assert.equal(p.changes.length, 0); assert.equal(p.affected[0].why, 'manual'); assert.equal(p.affected[0].detail, ''); });
test('old actor grade without recordFrom is affected', () => { let s = change(base(), 'assumption', 'as1', { grade: 'did' }, 'in-a', '2026-11-10', { actorId: 'ac1' }); s = structuredClone(s); delete s.company.assumptions[0].history[0].recordFrom; const p = plan(s); assert.equal(p.affected[0].why, 'manual'); assert.equal(p.affected[0].detail, ''); });
test('stale and against only not listed', () => { let s = change(base(), 'todo', 't1', { dueAt: '2026-11-22' }, 'in-b', '2026-11-12'); s = change(s, 'todo', 't1', { dueAt: '2026-11-25' }, 'in-a', '2026-11-05'); s = change(s, 'assumption', 'as1', { grade: 'guess' }, 'in-a', '2026-11-10', { against: true }); const p = plan(s); assert.equal(p.changes.length + p.affected.length, 0); });
test('added task cancelled with cancelledAt', () => { let s = add(base(), 'todo', { id: 't2', title: 'New', status: 'planned' }); const p = plan(s); assert.equal(p.changes[0].after.set.cancelledAt, now); assert.equal(execute(s, p).tasks[1].cancelledAt, now); });
test('added task changed after add is affected', () => { let s = add(base(), 'todo', { id: 't2', title: 'New', status: 'planned' }); s = change(s, 'todo', 't2', { status: 'done' }, 'in-b', '2026-11-12'); assert.equal(plan(s).affected[0].why, 'manual'); });
test('real applyNewActor effect without history is cancelled', () => { let s = applyNewActor(freeze(base()), { inputId: 'in-a', qid: 'q1', item: { kind: 'newActor', name: 'Dora', actorKind: 'customer' }, answer: 'add', today: '2026-11-10', now }); s = structuredClone(s); const id = s.company.actors.at(-1).id; s.inputs[0].effects = [{ targetKind: 'actor', targetId: id, packId: 'ask-1', rowId: 'q1', how: 'add', change: 'x' }]; const p = plan(s); assert.equal(p.changes.length, 1); assert.equal(p.affected.length, 0); assert.equal(execute(s, p).company.actors.at(-1).status, 'inactive'); });
test('effect only actor changed later is affected', () => { let s = applyNewActor(freeze(base()), { inputId: 'in-a', qid: 'q1', item: { kind: 'newActor', name: 'Dora', actorKind: 'customer' }, answer: 'add', today: '2026-11-10', now }); s = structuredClone(s); const id = s.company.actors.at(-1).id; s.inputs[0].effects = [{ targetKind: 'actor', targetId: id, packId: 'ask-1', rowId: 'q1', how: 'add', change: 'x' }]; s = change(s, 'actor', id, { name: 'Dora B' }, 'in-b', '2026-11-12', { how: 'correct' }); assert.equal(plan(s).affected[0].why, 'manual'); });
// 工作票 75（L1）：名稱已不在名稱表的效果不列。
test('legacy followUp is manual and a term no longer in the table is not listed', () => { let s = applyFollowUp(freeze(base()), { inputId: 'in-a', qid: 'q1', answer: 'accept', item: { date: '2026-11-21', action: 'Call', basisDate: '2026-11-10' }, now }); s = effect(s, 'term', 'term1', 'add'); const p = plan(s); assert.equal(p.changes.length, 0); assert.equal(p.affected.length, 1); assert.ok(p.affected.every(a => a.why === 'manual' && a.detail === '')); assert.ok(!p.affected.some(a => a.id === 'term1')); });
test('skip and elsewhere ignored including money', () => { let s = base(); s.money = { records: [{ id: 'm1', status: 'confirmed' }] }; s = effect(s, 'money', 'm1', 'skip'); s = effect(s, 'todo', 'missing', 'elsewhere'); const p = plan(s); assert.equal(p.affected.length + p.moneyVoid.length, 0); assert.equal(fix.writtenBy(freeze(s), 'in-a').length, 0); });
test('money versions and missing and void', () => { let s = base(); s.money = { records: [{ id: 'old', status: 'void' }, { id: 'new', status: 'confirmed', replaces: 'old' }, { id: 'ok', status: 'confirmed' }, { id: 'void', status: 'void' }] }; for (const id of ['old', 'ok', 'void', 'missing']) s = effect(s, 'money', id, 'add'); const p = plan(s); assert.deepEqual(p.moneyVoid, ['ok']); assert.deepEqual(p.affected.map(x => [x.id, x.why]), [['old', 'changed'], ['missing', 'missing']]); });
test('real money edit successor blocks original void', () => { const rec = { id: 'mn-2026-11-10-120000-001', dir: 'in', amountCents: 10000, currency: 'HKD', date: '2026-11-10', counterpartId: '', payer: 'Bob', payerKey: 'bob', what: 'Deposit', category: 'sales', status: 'confirmed', confirmedAt: '2026-11-10T12:00:00Z', evidence: [], source: 'quick', importBatch: '', importKey: '', confirmedBy: 'founder', voidedAt: '', voidReason: '', replaces: '', refund: false }; const edit = makeEdit(rec, { amount: '120' }, { id: 'mn-2026-11-12-120000-002', confirmedAt: '2026-11-12T12:00:00Z' }, [rec]); assert.equal(edit.ok, true, JSON.stringify(edit)); let s = base(); s.money = { records: [{ ...rec, status: 'void' }, edit.record] }; s = effect(s, 'money', rec.id, 'add'); const p = plan(s); assert.deepEqual(p.moneyVoid, []); assert.equal(p.affected[0].why, 'changed'); });
test('writtenBy preserves copies across all kinds', () => { let s = change(base(), 'milestone', 'ms1', { state: 'done' }); s = change(s, 'todo', 't1', { dueAt: '2026-11-25' }); s = change(s, 'assumption', 'as1', { grade: 'did' }); s = change(s, 'nextAction', 'next-action', { text: 'New' }); s = change(s, 'actor', 'ac1', { name: 'New' }, 'in-a', '2026-11-10', { how: 'correct' }); s = add(s, 'misc', { id: 'mi1', text: 'Misc', status: 'open' }); s = effect(s, 'money', 'm1', 'add'); freeze(s); const before = JSON.stringify(s), entries = fix.writtenBy(s, 'in-a'); assert.deepEqual(entries.map(e => e.kind), ['milestone', 'todo', 'assumption', 'nextAction', 'actor', 'misc', 'money']); entries[0].entry.to = 'changed'; assert.equal(JSON.stringify(s), before); });
test('side fields without prior valid history are unset', () => { let s = change(base(), 'nextAction', 'next-action', { text: 'New' }); const p = plan(s); assert.deepEqual(p.changes[0].after.unset, ['basisDate', 'basisFrom']); assert.equal(execute(s, p).company.nextExternalAction.basisDate, undefined); });
test('milestone completion is manual', () => { let s = change(base(), 'milestone', 'ms1', { state: 'done' }); s = structuredClone(s); Object.assign(s.milestones[0], { doneAt: now, doneEvidence: ['x'], doneCounterpartIds: ['ac1'], doneInputId: 'in-a' }); const p = plan(s), m = execute(s, p).milestones[0]; assert.equal(p.changes.length, 0); assert.equal(p.affected[0].why, 'manual'); assert.equal(p.affected[0].detail, ''); assert.equal(m.state, 'done'); assert.equal(m.doneAt, now); });
test('next action side fields use preceding founder entry', () => { let s = change(base(), 'nextAction', 'next-action', { text: 'Prior' }, 'op-2', '2026-11-05'); s = change(s, 'nextAction', 'next-action', { text: 'New' }, 'in-a', '2026-11-10'); const a = execute(s, plan(s)).company.nextExternalAction; assert.equal(a.text, 'Prior'); assert.equal(a.basisDate, '2026-11-05'); assert.equal(a.basisFrom, 'founder'); });
test('absent original restores through JSON and real applyChange', () => { const s = change(base(), 'todo', 't1', { milestoneId: 'ms1' }); const p = JSON.parse(JSON.stringify(plan(s))); assert.equal(p.changes.length, 1); assert.equal(p.affected.length, 0); const c = p.changes[0]; assert.equal(c.how, 'restore'); assert.deepEqual(c.set, { milestoneId: null }); assert.ok(c.after.unset.includes('milestoneId')); const r = applyChange(freeze(s), c, { now }); assert.equal(r.result, 'applied'); assert.equal(r.state.tasks[0].history.length, s.tasks[0].history.length + 1); assert.equal(r.state.tasks[0].history.at(-1).how, 'restore'); assert.equal(r.state.tasks[0].history.at(-1).to, null); const out = execute(s, p); assert.equal(Object.hasOwn(out.tasks[0], 'milestoneId'), false); });
test('absent original changed by later source is affected', () => { let s = change(base(), 'todo', 't1', { milestoneId: 'ms1' }); s = change(s, 'todo', 't1', { milestoneId: 'ops' }, 'in-b', '2026-11-11'); const p = plan(s); assert.equal(p.changes.length, 0); assert.equal(p.affected.length, 1); assert.equal(p.affected[0].why, 'changed'); });
test('redate missing prior history and independent dates', () => { let s = base(); s.inputs[0].eventDate = '2026-11-10'; s = change(s, 'todo', 't1', { dueAt: '2026-11-25' }); s = change(s, 'nextAction', 'next-action', { text: 'New' }, 'in-a', '2026-11-09'); const p = fix.redatePlan(freeze(s), 'in-a', '2026-11-11', opts); assert.deepEqual(p.affected.map(x => [x.id, x.why]), [['t1', 'manual']]); assert.deepEqual(Object.keys(p), ['affected']); assert.throws(() => fix.redatePlan(s, 'in-a', '2026-02-30', opts), { code: 'DATE_INVALID' }); });
test('all three pack links and answered questions', () => { const packs = freeze([{ id: 'p1', sheet: { inputId: 'in-a' }, questions: [{ id: 'q1' }, { id: 'q2' }], answers: { q2: { value: 'yes' } } }, { id: 'p2', request: { noteId: 'a' }, questions: [{ id: 'q3' }] }, { id: 'p3', realEvent: { inputId: 'in-a' }, questions: [{ id: 'q4' }] }]); assert.deepEqual(fix.withdrawPlan(freeze(base()), 'in-a', { ...opts, packs }).closeQuestions, [{ packId: 'p1', qids: ['q1'] }, { packId: 'p2', qids: ['q3'] }, { packId: 'p3', qids: ['q4'] }]); });
test('deterministic, pure and withdrawn empty', () => { const s = freeze(change(base(), 'todo', 't1', { dueAt: '2026-11-25' })); const before = JSON.stringify(s); assert.deepEqual(plan(s), plan(s)); assert.equal(JSON.stringify(s), before); const w = structuredClone(s); w.inputs[0].status = 'withdrawn'; assert.deepEqual(plan(w), { changes: [], moneyVoid: [], closeQuestions: [], affected: [] }); });
test('imports are allowed', () => { const source = fs.readFileSync(path.resolve(PROTO, 'input-fix.mjs'), 'utf8'); const imports = [...source.matchAll(/^import\s+.*?from\s+['"]([^'"]+)['"]/gm)].map(x => x[1]); assert.deepEqual(imports, ['node:module', './item-ops.mjs', './people-ops.mjs', './money-lib.mjs', './ledger-ops.mjs', './sheet-build.mjs']); });
test('alias to existing actor stays active and is manual', () => { let s = applyNewActor(freeze(base()), { inputId: 'in-a', qid: 'q1', item: { kind: 'newActor', name: 'Alias', actorKind: 'customer' }, answer: 'alias', aliasOf: 'ac1', today: '2026-11-10', now }); const p = plan(s); assert.equal(p.changes.length, 0); assert.ok(p.affected.some(x => x.id === 'ac1' && x.why === 'manual' && x.detail === '')); assert.equal(execute(s, p).company.actors[0].status, 'active'); });
test('effect on existing task is manual', () => { const s = effect(base(), 'todo', 't1', 'accept'); const p = plan(s); assert.equal(p.changes.length, 0); assert.equal(p.affected[0].why, 'manual'); assert.equal(p.affected[0].detail, ''); assert.equal(execute(s, p).tasks[0].status, 'planned'); });
test('actor grade with recordFrom is manual', () => { const s = change(base(), 'assumption', 'as1', { grade: 'did' }, 'in-a', '2026-11-10', { actorId: 'ac1' }); const p = plan(s); assert.equal(p.changes.length, 0); assert.equal(p.affected[0].why, 'manual'); assert.equal(p.affected[0].detail, ''); assert.equal(execute(s, p).company.assumptions[0].grade, 'did'); });
// 工作票 72（主線 2026-11-14 批）：cancelledAt、pendingUpdate 只由系統寫入而歷史完整，撤回時自動還原。
test('next action cancellation and pending update are restored', () => { let s = change(base(), 'nextAction', 'next-action', { cancelledAt: now, pendingUpdate: { text: 'Hold' } }); const p = plan(s); assert.ok(p.changes.some(c => c.kind === 'nextAction')); assert.ok(!p.affected.some(a => a.id === 'next-action')); const n = execute(s, p).company.nextExternalAction; assert.ok(!Object.hasOwn(n, 'cancelledAt')); assert.ok(!Object.hasOwn(n, 'pendingUpdate')); });
test('legacy shell may have cleared cancellation, so next action is manual', () => { let s = base(); s.company.nextExternalAction.cancelledAt = now; s = change(s, 'nextAction', 'next-action', { text: 'New' }); s = structuredClone(s); delete s.company.nextExternalAction.cancelledAt; s.company.nextExternalAction.basisFrom = 'in-a'; const p = plan(s); assert.equal(p.changes.length, 0); assert.equal(p.affected[0].why, 'manual'); assert.equal(p.affected[0].detail, ''); assert.equal(execute(s, p).company.nextExternalAction.text, 'New'); });
test('decision and money without how are manual', () => { let s = effect(base(), 'decision', 'ask-1', undefined); s = effect(s, 'money', 'q5', undefined); const p = plan(s); assert.equal(p.moneyVoid.length + p.changes.length, 0); assert.deepEqual(p.affected.map(x => [x.why, x.detail]), [['manual', ''], ['manual', '']]); });
// 照 run.mjs syncLedger 的 G5 一段（地基乙 41b）：概覽確認在原物件上逐欄改，留下 source.kind 'overview' 的歷史
function overviewG5(s, g5, pageId = 'pg-1', basisDate = '2026-11-12', basisAssumed = false) {
  const out = structuredClone(s), founderNext = out.company.nextExternalAction;
  const history = [...(founderNext.history || [])], at = '2026-11-12T09:00:00Z';
  for (const [field, to] of Object.entries(g5)) {
    const from = founderNext[field];
    if (JSON.stringify(from) === JSON.stringify(to)) continue;
    history.push({ at, by: 'founder', how: 'update', field, from: from === undefined ? null : from, to, basisDate, basisAssumed, source: { kind: 'overview', id: pageId }, ...(field === 'text' && from ? { outcome: 'superseded' } : {}) });
    founderNext[field] = to;
  }
  founderNext.history = history;
  delete founderNext.pendingUpdate; delete founderNext.basisFrom;
  Object.assign(founderNext, { basisDate, basisAssumed });
  return out;
}
test('overview confirm after input: changed with two choices (main line 41b case)', () => {
  let s = change(base(), 'nextAction', 'next-action', { text: 'Prior' }, 'op-prior', '2026-11-05');
  s = change(s, 'nextAction', 'next-action', { text: 'New' }, 'in-a', '2026-11-10');
  s = overviewG5(s, { text: 'Overview' });
  const p = plan(s);
  assert.equal(p.changes.length, 0);
  assert.equal(p.affected.length, 1);
  const a = p.affected[0];
  assert.equal(a.kind, 'nextAction'); assert.equal(a.why, 'changed'); assert.equal(a.field, undefined);
  assert.equal(a.before, 'Prior'); assert.equal(a.wrote, 'New'); assert.equal(a.now, 'Overview');
  assert.deepEqual(a.restoreOp, { op: 'setNext', target: 'nextAction', value: { text: 'Prior' } });
  assert.equal(execute(s, p).company.nextExternalAction.text, 'Overview');
});
test('overview confirm after input without earlier history offers restore choice', () => {
  let s = change(base(), 'nextAction', 'next-action', { text: 'New' }, 'in-a', '2026-11-10');
  const before = s.company.nextExternalAction.history[0].from;
  s = overviewG5(s, { text: 'Overview' });
  const p = plan(s), a = p.affected[0];
  assert.equal(p.changes.length, 0); assert.equal(p.affected.length, 1);
  assert.equal(a.kind, 'nextAction'); assert.equal(a.why, 'changed');
  assert.equal(a.before, before); assert.equal(a.before, 'Old');
  assert.deepEqual(a.restoreOp, { op: 'setNext', target: 'nextAction', value: { text: 'Old' } });
});
test('next action with null or empty original offers cancellation', () => {
  for (const before of [null, '']) {
    let s = base(); s.company.nextExternalAction.text = before;
    s = change(s, 'nextAction', 'next-action', { text: 'New' });
    assert.equal(s.company.nextExternalAction.history[0].from, before);
    s = overviewG5(s, { text: 'Overview' });
    const a = plan(s).affected[0];
    assert.equal(a.why, 'changed'); assert.equal(a.before, before);
    assert.deepEqual(a.restoreOp, { op: 'cancelNext', target: 'nextAction', value: {} });
  }
});
test('task due with null or empty original offers empty date', () => {
  for (const before of [null, '']) {
    let s = base(); s.tasks[0].owner = 'founder'; s.tasks[0].dueAt = before;
    s = change(s, 'todo', 't1', { dueAt: '2026-11-25' });
    assert.equal(s.tasks[0].history[0].from, before);
    s = change(s, 'todo', 't1', { dueAt: '2026-11-26' }, 'in-b', '2026-11-11');
    const a = plan(s).affected[0];
    assert.equal(a.why, 'changed'); assert.equal(a.before, before);
    assert.deepEqual(a.restoreOp, { op: 'setTaskDue', target: 't1', value: { date: '' } });
  }
});
test('missing or undefined from offers no restore choice', () => {
  for (const missing of [true, false]) {
    let s = change(base(), 'nextAction', 'next-action', { text: 'New' });
    s = overviewG5(s, { text: 'Overview' }); s = structuredClone(s);
    if (missing) delete s.company.nextExternalAction.history[0].from;
    else s.company.nextExternalAction.history[0].from = undefined;
    const a = plan(s).affected[0];
    assert.equal(a.why, 'changed'); assert.equal(Object.hasOwn(a, 'restoreOp'), false);
  }
});
test('null assumption grade offers no restore choice', () => {
  let s = base(); s.company.assumptions[0].grade = null;
  s = change(s, 'assumption', 'as1', { grade: 'did' });
  s = structuredClone(s); s.company.assumptions[0].history[0].from = null;
  s = change(s, 'assumption', 'as1', { grade: 'paid' }, 'in-b', '2026-11-11');
  const a = plan(s).affected[0];
  assert.equal(a.why, 'changed'); assert.equal(Object.hasOwn(a, 'restoreOp'), false);
});
test('reinforced restoration still applies side fields', () => { const s = add(base(), 'todo', { id: 't2', title: 'Already cancelled', status: 'cancelled' }); const p = plan(s); assert.equal(p.changes[0].set.status, 'cancelled'); assert.equal(p.changes[0].after.set.cancelledAt, now); const r = applyChange(freeze(s), p.changes[0], { now }); assert.equal(r.result, 'reinforced'); assert.equal(execute(s, p).tasks[1].cancelledAt, now); });

test('prototype 07 six changes and founder decision', () => {
  let s = base(); s.inputs[0].eventDate = '2026-11-10';
  s.tasks.push({ id: 't3', title: 'Send introduction', status: 'planned', dueAt: '2026-11-20', basisDate: '2026-11-01' });
  s = change(s, 'nextAction', 'next-action', { text: 'Prior agreement' }, 'op-prior', '2026-11-03');
  s = change(s, 'todo', 't1', { title: 'Prior task' }, 'op-prior', '2026-11-03');
  s = change(s, 'todo', 't3', { status: 'done' }, 'op-prior', '2026-11-03', { how: 'status' });
  s = change(s, 'todo', 't3', { status: 'planned' }, 'op-prior', '2026-11-04', { how: 'status' });
  const qs = rowsFromItems([{ kind: 'followUp', revisionOfTaskId: 't1', date: '2026-11-20', action: 'Task with minimum order and payment terms' }], freeze(s), { input: s.inputs[0], today: opts.today, now });
  const q = qs.find(q => q.row.field === 'title'); assert.ok(q); assert.equal(q.row.to, 'Task with minimum order and payment terms');
  assert.equal(qs.length, 2); assert.equal(qs.find(q => q.row.field === 'dueAt').row.op, 'reinforce');
  const sheet = sheetPlan({ type: 'changeList', sheet: { inputId: 'in-a' }, questions: qs }, { answers: Object.fromEntries(qs.map(q => [q.id, { choice: 'accept' }])) }, freeze(s), { today: opts.today, now, moneyOptions: ['yes', 'no'] }); assert.deepEqual(sheet.invalid, []);
  for (const step of sheet.steps) { assert.ok(step.change); s = applyChange(freeze(s), step.change, { now }).state; }
  assert.ok(s.tasks[0].history.some(h => h.how === 'reinforce' && h.source.id === 'in-a'));
  s = change(s, 'todo', 't3', { status: 'done' }, 'in-a', '2026-11-10', { how: 'status' });
  s = change(s, 'nextAction', 'next-action', { text: 'Agreement on Nov 18' });
  s = applyNewActor(freeze(s), { inputId: 'in-a', qid: 'r4', item: { kind: 'newActor', name: 'Dora', actorKind: 'customer' }, answer: 'add', today: '2026-11-10', now });
  s = structuredClone(s); s.inputs[0].effects = []; const actorId = s.company.actors.at(-1).id;
  s = effect(s, 'actor', actorId, 'add', { rowId: 'r4' });
  s = add(s, 'todo', { id: 'fu-in-a-r5', title: 'Meet Dora', status: 'planned', actorIds: [actorId] });
  s = effect(s, 'todo', 'fu-in-a-r5', 'add', { rowId: 'r5' });
  s = structuredClone(s); s.money = { records: [{ id: 'money-r6', status: 'confirmed', amountCents: 20000, currency: 'HKD', dir: 'out' }] }; s = effect(s, 'money', 'money-r6', 'add', { rowId: 'r6' });
  s = applyFounderOps(freeze(s), [{ op: 'setNext', target: 'nextAction', value: { text: 'Agreement on Nov 17' }, id: 'op-biz', at: now }]);
  const founderHistory = s.company.nextExternalAction.history.filter(h => h.source?.id === 'op-biz'); assert.ok(founderHistory.some(h => h.by === 'founder' && h.how === 'update' && h.field === 'text' && h.outcome === 'superseded' && h.basisAssumed === false));
  const p = plan(s); assert.equal(p.changes.length, 4); assert.deepEqual(p.moneyVoid, ['money-r6']); assert.equal(p.affected.length, 1);
  assert.deepEqual(p.affected[0], { kind: 'nextAction', id: 'next-action', title: 'Agreement on Nov 17', why: 'changed', detail: '', before: 'Prior agreement', wrote: 'Agreement on Nov 18', now: 'Agreement on Nov 17', restoreOp: { op: 'setNext', target: 'nextAction', value: { text: 'Prior agreement' } } });
  assert.deepEqual(Object.keys(fix.redatePlan(freeze(s), 'in-a', '2026-11-08', opts)), ['affected']);
  const f02 = applyFounderOps(freeze(s), [{ ...p.affected[0].restoreOp, id: 'op-choice', at: now }]); assert.equal(f02.company.nextExternalAction.text, 'Prior agreement');
  const out = execute(s, p); assert.equal(out.tasks.find(t => t.id === 't1').title, 'Prior task'); assert.equal(out.tasks.find(t => t.id === 't3').status, 'planned'); assert.equal(out.company.actors.find(a => a.id === actorId).status, 'inactive'); assert.equal(out.tasks.find(t => t.id === 'fu-in-a-r5').status, 'cancelled');
});
test('redate comparison without rebase', () => {
  let s = base(); s.inputs[0].eventDate = '2026-11-10';
  s = change(s, 'todo', 't1', { dueAt: '2026-11-22' }, 'op-prior', '2026-11-05');
  s = change(s, 'todo', 't1', { dueAt: '2026-11-25' }, 'in-a', '2026-11-10');
  assert.deepEqual(fix.redatePlan(freeze(s), 'in-a', '2026-11-08', opts), { affected: [] });
  const older = fix.redatePlan(freeze(s), 'in-a', '2026-11-04', opts); assert.equal(older.affected[0].why, 'older'); assert.deepEqual(Object.keys(older), ['affected']);
});
test('changed actor assumption has no restore operation', () => { let s = change(base(), 'assumption', 'as1', { grade: 'did' }, 'in-a', '2026-11-10', { actorId: 'ac1' }); s = change(s, 'assumption', 'as1', { grade: 'paid' }, 'in-b', '2026-11-12', { actorId: 'ac2' }); const a = plan(s).affected[0]; assert.equal(a.why, 'changed'); assert.equal(Object.hasOwn(a, 'restoreOp'), false); });
test('generated effect task and misc cancelled, other source blocks', () => { let s = base(); s.tasks.push({ id: 'fu-in-a-r5', title: 'New', status: 'planned' }); s.misc.push({ id: 'mi-a-r6', text: 'Misc', status: 'open' }); s = effect(s, 'todo', 'fu-in-a-r5', 'add', { rowId: 'r5' }); s = effect(s, 'misc', 'mi-a-r6', 'add', { rowId: 'r6' }); const out = execute(s, plan(s)); assert.equal(out.tasks.at(-1).status, 'cancelled'); assert.equal(out.misc.at(-1).status, 'dismissed'); s = change(s, 'todo', 'fu-in-a-r5', { title: 'Changed' }, 'in-b', '2026-11-12', { how: 'correct' }); assert.equal(plan(s).affected.find(a => a.id === 'fu-in-a-r5').why, 'manual'); });


test('generated effect with own field history still cancels', () => { let s = base(); s.company.actors.push({ id: 'pc-a-r4', name: 'Old', status: 'active' }); s = change(s, 'actor', 'pc-a-r4', { name: 'New' }, 'in-a', '2026-11-10', { how: 'correct' }); s = effect(s, 'actor', 'pc-a-r4', 'add', { rowId: 'r4' }); const p = plan(s); assert.equal(p.affected.length, 0); assert.equal(execute(s, p).company.actors.at(-1).status, 'inactive'); });
test('older title exposes the founder operation with supported value', () => { let s = base(); s.inputs[0].eventDate = '2026-11-10'; s = change(s, 'todo', 't1', { title: 'Prior' }, 'op-prior', '2026-11-05'); s = change(s, 'todo', 't1', { title: 'New' }, 'in-a', '2026-11-10'); const a = fix.redatePlan(freeze(s), 'in-a', '2026-11-04', opts).affected[0]; assert.equal(a.why, 'older'); assert.deepEqual(a.restoreOp, { op: 'taskRetitle', target: 't1', value: { title: 'Prior' } }); assert.equal(applyFounderOps(freeze(s), [{ ...a.restoreOp, id: 'op-choice', at: now }]).tasks[0].title, 'Prior'); });
test('redate returns only affected', () => { assert.deepEqual(Object.keys(fix.redatePlan(freeze(base()), 'in-a', '2026-11-08', opts)), ['affected']); });
test('redate does not mutate side fields or history', () => {
  let s = base(); s.inputs[0].eventDate = '2026-11-10';
  s = change(s, 'assumption', 'as1', { grade: 'guess' }, 'op-prior', '2026-11-05');
  s = change(s, 'assumption', 'as1', { grade: 'did' }, 'in-a', '2026-11-10');
  const before = JSON.stringify(s); fix.redatePlan(freeze(s), 'in-a', '2026-11-08', opts); assert.equal(JSON.stringify(s), before);
});
test('later history on a different field prevents automatic restoration', () => {
  let s = change(base(), 'todo', 't1', { title: 'Changed' }); s = structuredClone(s);
  s.tasks[0].history.push({ at: now, by: 'founder', how: 'reinforce', field: 'dueAt', stale: true, source: { kind: 'op', id: 'op-later' } });
  assert.equal(plan(s).affected.find(x => x.id === 't1').why, 'manual'); assert.equal(plan(s).changes.length, 0);
});
test('references outside input block cancelling an added actor', () => {
  let s = applyNewActor(freeze(base()), { inputId: 'in-a', qid: 'r4', item: { kind: 'newActor', name: 'Dora', actorKind: 'customer' }, answer: 'add', today: '2026-11-10', now });
  s = structuredClone(s); const id = s.company.actors.at(-1).id; s = effect(s, 'actor', id, 'add', { rowId: 'r4' });
  s.tasks[0].actorIds = [id]; const p = plan(s); assert.equal(p.affected.find(x => x.id === id).why, 'manual'); assert.ok(!p.changes.some(x => x.id === id));
});
test('reinforce only produces no withdrawal action', () => {
  const s = applyChange(freeze(base()), { kind: 'todo', id: 't1', how: 'update', set: { dueAt: '2026-11-20' }, source: { kind: 'input', id: 'in-a' }, by: 'founder', confirmed: true, basisDate: '2026-11-10' }, { now }).state;
  assert.equal(s.tasks[0].history.at(-1).how, 'reinforce');
  const p = plan(s); assert.equal(p.changes.length + p.affected.length, 0);
});
test('effect-only existing item uses evidenced processing order', () => {
  let s = change(base(), 'actor', 'ac1', { name: 'Earlier' }, 'op-prior', '2026-11-02', { how: 'correct' });
  s = applyNewActor(freeze(s), { inputId: 'in-a', qid: 'q1', item: { kind: 'newActor', name: 'Alias', actorKind: 'customer' }, answer: 'alias', aliasOf: 'ac1', today: '2026-11-10', now });
  s = structuredClone(s); s.inputs[0].processedAt = '2026-11-13T12:00:00Z';
  assert.equal(plan(s).affected.find(a => a.id === 'ac1').why, 'manual');
  s = applyChange(freeze(s), { kind: 'actor', id: 'ac1', how: 'correct', set: { name: 'Later' }, source: { kind: 'op', id: 'op-later' }, by: 'founder', confirmed: true, basisDate: '2026-11-12' }, { now: '2026-11-13T13:00:00Z' }).state;
  assert.equal(plan(s).affected.find(a => a.id === 'ac1').why, 'manual');
  const unknown = structuredClone(s); delete unknown.inputs[0].processedAt;
  assert.equal(plan(unknown).affected.find(a => a.id === 'ac1').why, 'manual');
});
test('assumed input excludes quote dates from redate', () => {
  let s = base(); Object.assign(s.inputs[0], { eventDate: '2026-11-13', dateAssumed: true });
  s = change(s, 'assumption', 'as1', { grade: 'guess' }, 'op-prior', '2026-11-05');
  s = change(s, 'assumption', 'as1', { grade: 'did' }, 'in-a', '2026-11-10');
  for (const date of ['2026-11-08', '2026-11-04']) assert.deepEqual(fix.redatePlan(freeze(s), 'in-a', date, opts), { affected: [] });
});
test('assumed date only flags rows which relied on comparison', () => {
  let s = base(); s.inputs[0].eventDate = '2026-11-10';
  s = change(s, 'todo', 't1', { title: 'Prior' }, 'op-prior', '2026-11-05');
  s = change(s, 'todo', 't1', { title: 'New' }, 'in-a', '2026-11-10');
  s = change(s, 'nextAction', 'next-action', { text: 'New action' }, 'in-a', '2026-11-10');
  const p = fix.redatePlan(freeze(s), 'in-a', undefined, { ...opts, dateAssumed: true });
  assert.deepEqual(p.affected.map(x => [x.id, x.why]), [['t1', 'manual']]);
});
test('retired milestone cannot be restored automatically', () => {
  let s = base(); s.milestones[0].pathStatus = 'retired'; s.tasks[0].milestoneId = 'ms1';
  s = change(s, 'todo', 't1', { milestoneId: 'ops' });
  assert.equal(plan(s).affected.find(x => x.id === 't1').why, 'manual'); assert.equal(plan(s).changes.length, 0);
});

test('subsequent date correction compares original history without rebase', () => {
  let s = base(); s.inputs[0].eventDate = '2026-11-10';
  s = change(s, 'todo', 't1', { title: 'Prior' }, 'op-prior', '2026-11-05');
  s = change(s, 'todo', 't1', { title: 'New' }, 'in-a', '2026-11-10');
  s = structuredClone(s); s.inputs[0].eventDate = '2026-11-08'; s.inputs[0].corrections = [{ how: 'date', from: '2026-11-10', to: '2026-11-08' }];
  assert.equal(fix.redatePlan(freeze(s), 'in-a', '2026-11-04', opts).affected[0].why, 'older');
});
test('date correction leaves later history to founder', () => {
  let s = base(); s.inputs[0].eventDate = '2026-11-10';
  s = change(s, 'todo', 't1', { title: 'Prior' }, 'op-prior', '2026-11-05');
  s = change(s, 'todo', 't1', { title: 'New' }, 'in-a', '2026-11-10');
  s = structuredClone(s); s.tasks[0].history.push({ at: now, by: 'founder', how: 'reinforce', field: 'dueAt', source: { kind: 'op', id: 'op-later' } });
  assert.equal(fix.redatePlan(freeze(s), 'in-a', '2026-11-08', opts).affected[0].why, 'manual');
});


test('all outside reference forms block cancellation', () => {
  const source = () => {
    let s = applyNewActor(freeze(base()), { inputId: 'in-a', qid: 'r4', item: { kind: 'newActor', name: 'Dora', actorKind: 'customer' }, answer: 'add', today: '2026-11-10', now });
    s = structuredClone(s); const id = s.company.actors.at(-1).id; s = effect(s, 'actor', id, 'add', { rowId: 'r4' }); return { s, id };
  };
  for (const set of [
    (s, id) => { s.inputs[1].effects.push({ targetId: id }); },
    (s, id) => { s.tasks[0].actorIds = [id]; }, (s, id) => { s.tasks[0].owner = id; },
    (s, id) => { s.tasks[0].prospectId = id; }, (s, id) => { s.tasks[0].waitFor = { actorId: id }; },
    (s, id) => { s.company.actors[0].aliasOf = id; }, (s, id) => { s.company.actors[0].mergedInto = id; }
  ]) { const { s, id } = source(); set(s, id); assert.equal(plan(s).affected.find(x => x.id === id).why, 'manual'); }
});
test('reference from a same-input item that cannot be cancelled blocks cancellation', () => {
  let s = applyNewActor(freeze(base()), { inputId: 'in-a', qid: 'r4', item: { kind: 'newActor', name: 'Dora', actorKind: 'customer' }, answer: 'add', today: '2026-11-10', now });
  s = structuredClone(s); const id = s.company.actors.at(-1).id; s = effect(s, 'actor', id, 'add', { rowId: 'r4' });
  s = add(s, 'todo', { id: 'fu-in-a-r5', title: 'Meet Dora', status: 'planned', actorIds: [id] });
  s = effect(s, 'todo', 'fu-in-a-r5', 'add', { rowId: 'r5' }); s = structuredClone(s); s.inputs[1].effects.push({ targetId: 'fu-in-a-r5' });
  const p = plan(s); assert.equal(p.affected.find(x => x.id === id).why, 'manual'); assert.equal(p.affected.find(x => x.id === 'fu-in-a-r5').why, 'manual');
});

test('撤回說法需人手處理，其他來源說法阻止回復', () => {
  const s = structuredClone(base());
  s.company.assumptions = [{ id:'a46', text:'假設', grade:'said', history:[{field:'grade',how:'update',from:'guess',to:'said',source:{kind:'input',id:'in-a'}},{field:'grade',how:'reinforce',from:'said',to:'did',grade:'did',voice:true,actorId:'Y',source:{kind:'input',id:'in-b'}}] }];
  assert.equal(plan(s).affected.find(x => x.id === 'a46')?.why, 'changed');
  const own = fix.withdrawPlan(s,'in-b',{opId:'op-46',today:'2026-11-13',now});
  assert.equal(own.affected.find(x => x.id === 'a46')?.why, 'manual');
});
test('撤回工作還原首筆旁欄並刪除原本不存在的欄位', () => {
  let s = base(); s.tasks[0].actorIds = ['ac1'];
  const write = (state, date, side) => applyChange(freeze(state), { kind: 'todo', id: 't1', how: 'update', set: { dueAt: date }, source: { kind: 'input', id: 'in-a' }, by: 'founder', confirmed: true, basisDate: '2026-11-10', basisAssumed: false }, { now, side }).state;
  s = write(s, '2026-11-25', { actorIds: ['ac2'], extra: '新增' });
  s = write(s, '2026-11-27', { actorIds: ['ac1', 'ac2'], extra: '再改' });
  const p = plan(s), task = execute(s, p).tasks[0];
  assert.equal(p.affected.length, 0); assert.equal(task.dueAt, '2026-11-20'); assert.deepEqual(task.actorIds, ['ac1']); assert.equal(Object.hasOwn(task, 'extra'), false);
});
test('另一來源更改主欄時標記 changed 且不還原旁欄', () => {
  let s = base(); s.tasks[0].actorIds = ['ac1'];
  s = applyChange(freeze(s), { kind: 'todo', id: 't1', how: 'update', set: { dueAt: '2026-11-25' }, source: { kind: 'input', id: 'in-a' }, by: 'founder', confirmed: true, basisDate: '2026-11-10', basisAssumed: false }, { now, side: { actorIds: ['ac2'] } }).state;
  s = change(s, 'todo', 't1', { dueAt: '2026-11-26' }, 'in-b', '2026-11-11');
  const p = plan(s), task = execute(s, p).tasks[0];
  assert.equal(p.affected.length, 1); assert.equal(p.affected[0].why, 'changed'); assert.equal(p.changes.length, 0); assert.equal(task.dueAt, '2026-11-26'); assert.deepEqual(task.actorIds, ['ac2']);
});
test('撤回假設以旁欄實際舊值覆蓋既有推算', () => {
  let s = base(); Object.assign(s.company.assumptions[0], { status: 'supported', sourceId: 'in-old', changedAt: '', changedAtAssumed: false });
  s = applyChange(freeze(s), { kind: 'assumption', id: 'as1', how: 'update', set: { grade: 'did' }, source: { kind: 'input', id: 'in-a' }, by: 'founder', confirmed: true, basisDate: '2026-11-10', basisAssumed: false }, { now, side: { status: 'open', sourceId: 'in-a', changedAt: '2026-11-10', changedAtAssumed: true } }).state;
  const p = plan(s), assumption = execute(s, p).company.assumptions[0];
  assert.equal(p.affected.length, 0); assert.equal(assumption.grade, 'said'); assert.equal(assumption.status, 'supported'); assert.equal(assumption.sourceId, 'in-old'); assert.equal(assumption.changedAt, ''); assert.equal(assumption.changedAtAssumed, false);
});
test('其他欄位後續歷史須人手處理且旁欄不動', () => {
  let s = base(); s.tasks[0].actorIds = ['ac1'];
  s = applyChange(freeze(s), { kind: 'todo', id: 't1', how: 'update', set: { dueAt: '2026-11-25' }, source: { kind: 'input', id: 'in-a' }, by: 'founder', confirmed: true, basisDate: '2026-11-10', basisAssumed: false }, { now, side: { actorIds: ['ac2'] } }).state;
  s = change(s, 'todo', 't1', { title: '後續更改' }, 'in-b', '2026-11-11');
  const p = plan(s); assert.equal(p.affected.length, 1); assert.equal(p.affected[0].why, 'manual'); assert.equal(p.changes.length, 0); assert.deepEqual(execute(s, p).tasks[0].actorIds, ['ac2']);
});
test('只有對象級別說法時提供保留說明，其他人手項目不提供', () => {
  for (const voice of [false, true]) { const s = structuredClone(base()); s.company.assumptions[0].history = [{field:'grade',how:voice ? 'reinforce' : 'update',from:'guess',to:'said',actorId:'ac1',...(voice ? {voice:true} : {}),source:{kind:'input',id:'in-a'}}]; s.company.assumptions[0].grade='said'; const a=plan(s).affected[0]; assert.equal(a.why,'manual'); assert.equal(a.kind,'assumption'); assert.equal(a.id,'as1'); assert.equal(a.detailKey,'f03VoiceKept'); }
  let other=change(base(),'milestone','ms1',{state:'done'}); assert.equal(Object.hasOwn(plan(other).affected[0],'detailKey'),false);
  const mixed=structuredClone(base()); mixed.company.assumptions[0].grade='said'; mixed.company.assumptions[0].history=[{field:'grade',how:'update',from:'guess',to:'said',actorId:'ac1',source:{kind:'input',id:'in-a'}},{field:'status',how:'update',from:'open',to:'supported',source:{kind:'input',id:'in-a'}}]; assert(plan(mixed).affected.every(a=>!Object.hasOwn(a,'detailKey')));
});
test('本輸入先前操作取消新增工作，不列受影響', () => {
  let s = add(base(), 'todo', { id: 't-own', title: '新增工作', status: 'planned' });
  s = change(s, 'todo', 't-own', { status: 'cancelled' }, 'op-1', '2026-11-11', { how: 'status' });
  s = structuredClone(s); s.inputs[0].corrections = [{ opId: 'op-1' }];
  const p = plan(s); assert.ok(!p.affected.some(x => x.id === 't-own')); assert.equal(execute(s, p).tasks.find(x => x.id === 't-own').status, 'cancelled');
});
test('其他操作取消新增工作仍須人手處理', () => {
  let s = add(base(), 'todo', { id: 't-other', title: '新增工作', status: 'planned' });
  s = change(s, 'todo', 't-other', { status: 'cancelled' }, 'op-x', '2026-11-11', { how: 'status' });
  s = structuredClone(s); s.inputs[0].corrections = [{ opId: 'op-1' }];
  assert.equal(plan(s).affected.find(x => x.id === 't-other')?.why, 'manual');
});
test('本輸入先前更正的欄位自動還原最初值', () => {
  let s = change(base(), 'todo', 't1', { title: '第一次' });
  s = change(s, 'todo', 't1', { title: '更正後' }, 'op-1', '2026-11-11', { how: 'correct' });
  s = structuredClone(s); s.inputs[0].corrections = [{ opId: 'op-1' }];
  const p = plan(s); assert.equal(p.affected.length, 0); assert.equal(execute(s, p).tasks[0].title, 'Task');
  assert.ok(fix.writtenBy(s, 'in-a').some(x => x.entry.source?.id === 'op-1'));
});
test('改日期認得本輸入先前更正並保留其他操作的阻擋', () => {
  let s = base(); s.inputs[0].eventDate = '2026-11-10';
  s = change(s, 'todo', 't1', { title: '原先' }, 'op-prior', '2026-11-05');
  s = change(s, 'todo', 't1', { title: '輸入' }, 'in-a', '2026-11-10');
  s = change(s, 'todo', 't1', { title: '更正' }, 'op-1', '2026-11-10', { how: 'correct' });
  s = structuredClone(s); s.inputs[0].corrections = [{ opId: 'op-1' }];
  assert.deepEqual(fix.redatePlan(freeze(s), 'in-a', '2026-11-08', opts), { affected: [] });
  s = change(s, 'todo', 't1', { title: '其他更改' }, 'op-x', '2026-11-11');
  assert.equal(fix.redatePlan(freeze(s), 'in-a', '2026-11-08', opts).affected.find(x => x.id === 't1')?.why, 'manual');
});
test('本輸入已還原的標題不列受影響及還原步驟', () => {
  let s = change(base(), 'todo', 't1', { title: '輸入更改' });
  s = change(s, 'todo', 't1', { title: 'Task' }, 'op-1', '2026-11-11', { how: 'restore' });
  s = structuredClone(s); s.inputs[0].corrections = [{ opId: 'op-1' }];
  const p = plan(s); assert.ok(!p.affected.some(x => x.id === 't1')); assert.ok(!p.changes.some(x => x.id === 't1'));
});
test('還原後本輸入再改標題，自動還原最初值', () => {
  let s = change(base(), 'todo', 't1', { title: '輸入更改' });
  s = change(s, 'todo', 't1', { title: 'Task' }, 'op-1', '2026-11-11', { how: 'restore' });
  s = change(s, 'todo', 't1', { title: '再次更改' }, 'op-2', '2026-11-12', { how: 'correct' });
  s = structuredClone(s); s.inputs[0].corrections = [{ opId: 'op-1' }, { opId: 'op-2' }];
  const p = fix.withdrawPlan(freeze(s), 'in-a', { ...opts, opId: 'op-3' }); assert.equal(p.affected.length, 0); assert.equal(p.changes.find(x => x.id === 't1')?.set.title, 'Task'); assert.equal(execute(s, p).tasks[0].title, 'Task');
});
test('還原後其他來源再改標題，列為 changed', () => {
  let s = change(base(), 'todo', 't1', { title: '輸入更改' });
  s = change(s, 'todo', 't1', { title: 'Task' }, 'op-1', '2026-11-11', { how: 'restore' });
  s = change(s, 'todo', 't1', { title: '其他更改' }, 'op-x', '2026-11-12');
  s = structuredClone(s); s.inputs[0].corrections = [{ opId: 'op-1' }];
  const p = plan(s); assert.equal(p.affected.find(x => x.id === 't1')?.why, 'changed'); assert.ok(!p.changes.some(x => x.id === 't1'));
});
test('別名保留：同名去重且不改對象', () => {
  let s = base(); s.company.actors[0].aliases = ['別稱甲', '別稱乙'];
  for (const alias of ['別稱甲', '別稱甲', '別稱乙']) s = effect(s, 'actor', 'ac1', 'alias', { alias });
  const p = plan(s);
  assert.deepEqual(p.affected, ['別稱甲', '別稱乙'].map(alias => ({ kind: 'actor', id: 'ac1', title: 'A', why: 'manual', detail: '', detailKey: 'f03AliasKept', detailVars: { alias, actor: 'A' } })));
  assert.ok(!p.changes.some(c => c.kind === 'actor' && c.id === 'ac1'));
  assert.equal(execute(s, p).company.actors[0].status, 'active');
});
test('別名對象合併後跟隨最終對象', () => {
  let s = base(); s.company.actors[0].mergedInto = 'ac2'; s.company.actors[1].aliases = ['別稱甲']; s = effect(s, 'actor', 'ac1', 'alias', { alias: '別稱甲' });
  assert.deepEqual(plan(s).affected, [{ kind: 'actor', id: 'ac2', title: 'B', why: 'manual', detail: '', detailKey: 'f03AliasKept', detailVars: { alias: '別稱甲', actor: 'B' } }]);
});
test('別名對象不存在時略過', () => {
  let s = effect(base(), 'actor', 'missing', 'alias', { alias: '別稱甲' });
  assert.deepEqual(plan(s).affected, []);
});
test('撤回較新單時逐行提示舊行，且不改動舊行', () => {
  const closed = { status: 'superseded', reasonKey: 'newerSheet', by: { packId: 'ask-new', qId: 'r1' }, at: now };
  const old = { id: 'ask-old', questions: [
    { id: 'r2', row: { kind: 'followUp', target: 't-old', targetTitle: '舊工作' }, ask: '題目', closed },
    { id: 'r3', row: { kind: 'unknown' }, ask: '  ', about: '舊事項', closed },
    { id: 'r4', row: { kind: 'actor', target: 'ac1', targetTitle: '' }, ask: '舊對象', closed },
    { id: 'r5', closed: { ...closed, reasonKey: 'other' } },
    { id: 'r6', closed: { ...closed, by: { packId: 'ask-else' } } }
  ] };
  const packs = freeze([{ id: 'ask-new', sheet: { inputId: 'in-a' }, questions: [], answers: {} }, old, structuredClone(old)]);
  const before = JSON.stringify(packs), p = fix.withdrawPlan(freeze(base()), 'in-a', { ...opts, packs });
  assert.deepEqual(p.affected, [
    { kind: 'task', id: 't-old', title: '舊工作', why: 'manual', detail: '', detailKey: 'f03NewerClosed', detailVars: { title: '舊工作' } },
    { kind: 'other', id: 'r3', title: '舊事項', why: 'manual', detail: '', detailKey: 'f03NewerClosed', detailVars: { title: '舊事項' } },
    { kind: 'actor', id: 'ac1', title: '舊對象', why: 'manual', detail: '', detailKey: 'f03NewerClosed', detailVars: { title: '舊對象' } }
  ]);
  assert.deepEqual(p.changes, []);
  assert.ok(!p.closeQuestions.some(item => item.packId === 'ask-old'));
  assert.equal(JSON.stringify(packs), before);
});
test('名稱及別名保留並不擋改類型', () => {
  let s = base(); s.company.terms = [{ id: 'tn1', name: '計劃甲', aliases: ['別稱'] }, { id: 'tn2', name: '計劃乙' }];
  s = effect(s, 'term', 'tn1', 'alias', { alias: '別稱' }); s = effect(s, 'term', 'tn2', 'add'); s = effect(s, 'term', 'missing', 'add');
  const p = plan(s); assert.deepEqual(p.changes, []);
  assert.deepEqual(p.affected, [{ kind:'term', id:'tn1', title:'計劃甲', why:'manual', detail:'', detailKey:'f03AliasKept', detailVars:{alias:'別稱', actor:'計劃甲'} }, { kind:'term', id:'tn2', title:'計劃乙', why:'manual', detail:'', detailKey:'f03TermKept', detailVars:{title:'計劃乙'} }]);
  const source = fs.readFileSync(path.join(PROTO, 'run.mjs'), 'utf8'); const match = source.match(/const blocksTypeChange = item => ([^;]+);/); assert(match);
  const blocks = new Function('item', 'return ' + match[1]); assert(p.affected.every(x => !blocks(x))); assert(blocks({detailKey:'other'}));
});
test('重提已取消動作後撤回保留原依據', () => {
  let s = { inputs:[{id:'in-old',status:'processed'}, {id:'in-a',status:'processed',effects:[]}], tasks:[], milestones:[], misc:[], company:{actors:[],assumptions:[]} };
  s = applyChange(s,{kind:'nextAction',id:'next-action',how:'update',set:{text:'致電甲'},source:{kind:'input',id:'in-old'},by:'founder',confirmed:true,basisDate:'2026-11-10',basisAssumed:false},{now:'2026-11-10T10:00:00Z',side:{basisFrom:'in-old',basisDate:'2026-11-10'}}).state;
  s=structuredClone(s); const n=s.company.nextExternalAction; const cancelled='2026-11-11T12:00:00Z'; n.history.push({at:cancelled,by:'founder',how:'update',field:'cancelledAt',from:null,to:cancelled,basisDate:'2026-11-11',basisAssumed:false,source:{kind:'op',id:'fo-cancel'}}); n.cancelledAt=cancelled;
  const r=applyChange(s,{kind:'nextAction',id:'next-action',how:'correct',set:{cancelledAt:undefined},source:{kind:'input',id:'in-a'},by:'founder',basisDate:'2026-11-13',basisAssumed:false},{now:'2026-11-13T10:00:00Z'}); s=structuredClone(r.state); delete s.company.nextExternalAction.cancelledAt;
  const p=plan(s); assert(p.changes.some(c=>c.kind==='nextAction')); const out=execute(s,p).company.nextExternalAction;
  assert.equal(out.cancelledAt,cancelled); assert.equal(out.basisFrom,'in-old'); assert.equal(out.basisDate,'2026-11-10');
});
test('沒有實際寫入的名稱及對象別名不列保留', () => {
  let s = base(); s.company.terms = [{ id:'tn1', name:'名稱甲', aliases:[] }];
  s = effect(s, 'term', 'tn1', 'alias', { alias:'未寫入名稱' });
  s = effect(s, 'actor', 'ac1', 'alias', { alias:'未寫入對象' });
  assert.ok(!plan(s).affected.some(x => x.detailKey === 'f03AliasKept'));
});
test('撤回持有單提示其他未撤回單的 elsewhere 行並去重', () => {
  const s=base(); s.inputs[2].status='withdrawn';
  s.inputs[1].sheetApplied={'ask-other':['r1']};
  const other={id:'ask-other',sheet:{inputId:'in-b'},questions:[{id:'r1',row:{kind:'followUp',target:'t1',targetTitle:'寄報價給甲農場',op:'elsewhere',candidate:'ask-own'}}]};
  const withdrawn={id:'ask-withdrawn',sheet:{inputId:'in-c'},questions:[{id:'r2',row:{kind:'followUp',target:'t2',op:'elsewhere',candidate:'ask-own'}}]};
  const own={id:'ask-own',sheet:{inputId:'in-a'},questions:[]};
  const p=fix.withdrawPlan(freeze(s),'in-a',{...opts,packs:freeze([own,other,structuredClone(other),withdrawn])});
  assert.deepEqual(p.affected,[{kind:'task',id:'t1',title:'寄報價給甲農場',why:'manual',detail:'',detailKey:'f03NewerClosed',detailVars:{title:'寄報價給甲農場'}}]);
});
const base86 = base;
test('撤回只列仍然依附持有行的說法', () => {
  const base = () => { const s=base86(); s.inputs[1].sheetApplied={dep86:['r1']}; return s; };
  const holder={id:'holder86',sheet:{inputId:'in-a'},questions:[{id:'lin',factKey:'assumption:as1',row:{kind:'assumption',actorIds:['ac1']}},{id:'chan',factKey:'assumption:as1',row:{kind:'assumption',actorIds:['ac2']}}]};
  const dep={id:'dep86',sheet:{inputId:'in-b'},questions:[{id:'r1',factKey:'assumption:as1',ask:'陳經理',row:{kind:'assumption',target:'as1',actorIds:['ac2'],op:'elsewhere',candidate:'holder86',candidateRow:'chan'}}]};
  const affected=(state,pack=dep)=>fix.withdrawPlan(freeze(state),'in-a',{...opts,packs:freeze([holder,pack])}).affected.filter(x=>x.detailKey==='f03NewerClosed');
  assert.equal(affected(base()).length,1);
  assert.equal(affected(base(),{...dep,answers:{answers:{r1:{choice:'skip'}}}}).length,0);
  let s=base(); s.inputs[1].sheetSkipped={dep86:['r1']}; assert.equal(affected(s).length,0);
  for (const how of ['retarget','update']) { s=base(); s.inputs[1].effects=[{packId:'dep86',rowId:'r1',how}]; assert.equal(affected(s).length,0); }
  s=base(); s.inputs[1].effects=[{packId:'dep86',rowId:'r1',how:'elsewhere'}]; assert.equal(affected(s).length,1);
  const legacy=structuredClone(dep); delete legacy.questions[0].row.candidateRow; assert.equal(affected(base(),legacy).length,1);
});
test('只有已確認及記入題號的依附行才列撤回提示', () => {
  const own={id:'own86b',sheet:{inputId:'in-a'},questions:[]};
  const dep={id:'dep86b',sheet:{inputId:'in-b'},questions:[{id:'r1',row:{kind:'followUp',target:'t1',op:'elsewhere',candidate:'own86b'}}]};
  const affected=s=>fix.withdrawPlan(freeze(s),'in-a',{...opts,packs:freeze([own,dep])}).affected.filter(x=>x.detailKey==='f03NewerClosed');
  let s=base(); s.inputs[1].status='awaitingFounder'; assert.equal(affected(s).length,0);
  s=base(); s.inputs[1].status='processed'; s.inputs[1].sheetApplied={dep86b:['other']}; assert.equal(affected(s).length,0);
  s=base(); s.inputs[1].status='processed'; s.inputs[1].sheetApplied={dep86b:['r1']}; assert.equal(affected(s).length,1);
});
console.log(`${passed}/${total} passed`);
if (passed !== total) process.exitCode = 1;
