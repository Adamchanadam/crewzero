import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [proto, out] = process.argv.slice(2);
assert.ok(proto && out);
const load = name => import(pathToFileURL(path.resolve(proto, name)).href);
const { sheetView } = await load('sheet-view.mjs');
const { itemList, activeDealActors } = await load('item-ops.mjs');
const { validateAskReply, NAMES } = await load('ask-lib.mjs');
const fixture = name => JSON.parse(fs.readFileSync(new URL('../fixtures/changelist/' + name, import.meta.url), 'utf8'));
const pack = fixture('sample-pack.json'), answers = fixture('sample-answers.json');
const today = '2026-11-13';
const state = { company: { actors: [{ id: 'pr-a1', name: 'Actor', org: 'Org', kind: 'customer', status: 'active' }, { id: 'merged', mergedInto: 'pr-a1' }, { id: 'inactive', status: 'inactive' }], assumptions: [{ id: 'H1', text: 'A' }, { id: 'H2', text: 'B' }, { id: 'dropped', status: 'dropped' }], nextExternalAction: { text: 'Next action', date: '2026-11-20' } },
  milestones: [{ id: 'm2', short: 'Milestone', state: 'active' }, { id: 'archived', short: 'Archived', archivedAt: today }], tasks: [
    { id: pack.questions[0].row.target, title: 'Task 1', status: 'active', dueAt: '2026-11-27' },
    { id: pack.questions[2].row.candidate, title: 'Candidate', status: 'active', dueAt: '2026-11-20' },
    { id: 'cancelled', title: 'Cancelled', status: 'cancelled' },
    { id: 'old', title: 'Old', status: 'done', doneAt: '2026-10-29' },
    { id: 'recent', title: 'Recent', status: 'done', doneAt: '2026-10-30' },
    { id: 'future', title: 'Future', status: 'done', doneAt: '2026-11-14' },
    { id: 'today', title: 'Today', status: 'done', doneAt: today },
    { id: 'no-date', title: 'No date', status: 'done' }
  ] };
const ctx = { today, items: itemList(state, { today }), activeDealActorIds: activeDealActors(state) };
const options = { today, opsName: 'Operations', packTitles: { [pack.questions[10].row.candidate]: 'Other sheet' } };
const before = JSON.stringify([pack, answers, state, ctx, options]);
const results = [];
const check = (name, fn) => { try { fn(); results.push({ name, pass: true }); } catch (error) { results.push({ name, pass: false, info: String(error.message).replace(/\s*\r?\n\s*/g, ' ') }); } };
const result = sheetView(pack, {}, state, ctx, options);
const expectedMustDecide = { r1: true, r2: true, r3: true, r4: false, r5: false, r6: false, r7: false, r8: true, r9: false, r10: false, r11: false, r12: false };
for (const [id, expected] of Object.entries(expectedMustDecide)) check('mustDecide ' + id, () => assert.equal(result.mustDecide[id], expected));
for (const q of pack.questions) check('needsDate ' + q.id, () => assert.equal(result.needsDate[q.id], q.id === 'r1'));
const closedPack = { ...pack, questions: pack.questions.map(q => q.id === 'r1' ? { ...q, closed: true } : q) };
const closedView = sheetView(closedPack, {}, state, ctx, options);
check('closed row needs no date', () => assert.equal(closedView.needsDate.r1, false));
check('closed row does not gate', () => assert.equal(closedView.dateGate, false));
const reopenedPack = { ...closedPack, questions: closedPack.questions.map(q => q.id === 'r1' ? { ...q, reopened: true } : q) };
check('reopened row gates', () => assert.equal(sheetView(reopenedPack, {}, state, ctx, options).dateGate, true));
const inputDatePack = { ...pack, sheet: { ...pack.sheet, basisDate: today, basisAssumed: false } };
check('input date does not resolve row assumption', () => assert.equal(sheetView(inputDatePack, {}, state, ctx, options).dateGate, true));
check('forgotten date resolves gate', () => assert.equal(sheetView(inputDatePack, { sheet: { basisAssumed: true } }, state, ctx, options).dateGate, false));
check('缺日期時顯示日期關卡', () => assert.equal(result.dateGate, true));
check('已有答案日期不顯示關卡', () => assert.equal(sheetView(pack, answers, state, ctx, options).dateGate, false));
check('指定日期不顯示關卡', () => assert.equal(sheetView(pack, { sheet: { basisDate: '2026-11-12' } }, state, ctx, options).dateGate, false));
check('名單引用', () => assert.deepEqual(result.refs.actors['pr-a1'], { name: 'Actor', org: 'Org', kind: 'customer' }));
check('里程碑引用', () => assert.equal(result.refs.milestones.m2.name, 'Milestone'));
check('營運里程碑引用', () => assert.equal(result.refs.milestones.ops.name, 'Operations'));
check('事項引用', () => assert.equal(result.refs.items[pack.questions[2].row.candidate].title, 'Candidate'));
check('next action reference', () => assert.deepEqual(result.refs.items['next-action'], { kind: 'nextAction', title: 'Next action' }));
check('inactive and merged actors excluded', () => assert.deepEqual(result.choices.actors.map(a => a.id), ['pr-a1']));
check('archived milestones excluded', () => assert.deepEqual(result.choices.milestones.map(m => m.id), ['ops', 'm2']));
check('dropped assumptions excluded', () => assert.ok(!result.choices.items.some(i => i.id === 'dropped')));
check('確認單引用', () => assert.equal(result.refs.sheets[pack.questions[10].row.candidate].title, 'Other sheet'));
check('營運里程碑排首位', () => assert.equal(result.choices.milestones[0].id, 'ops'));
check('排除取消及較舊完成事項', () => assert.ok(!result.choices.items.some(i => ['cancelled', 'old', 'future', 'no-date'].includes(i.id))));
check('保留近期完成事項', () => assert.ok(result.choices.items.some(i => i.id === 'recent')));
check('today activity included', () => assert.ok(result.choices.items.some(i => i.id === 'today')));
check('假設引用提供各對象最新說法', () => {
  const q = pack.questions.find(x => x.row?.kind === 'assumption');
  assert.ok(q);
  const copy = structuredClone(state), a = copy.company.assumptions.find(x => x.id === q.row.target);
  assert.ok(a); a.grade = 'did'; a.history = [{ field: 'grade', to: 'did', actorId: 'pr-a1' }];
  const view = sheetView(pack, {}, copy, ctx, options);
  assert.ok(view.refs.items[a.id].voices.some(v => v.actorId === 'pr-a1' && v.grade === 'did'));
});
check('不改傳入資料', () => assert.equal(JSON.stringify([pack, answers, state, ctx, options]), before));
const other = sheetView({ ...pack, type: 'adhoc' }, {}, state, ctx, options);
check('其他包沒有必答行', () => assert.deepEqual(other.mustDecide, {})); check('其他包沒有日期要求', () => assert.deepEqual(other.needsDate, {})); check('其他包沒有日期關卡', () => assert.equal(other.dateGate, false));
const source = fs.readFileSync(path.resolve(proto, 'sheet-view.mjs'), 'utf8');
check('匯入模組範圍', () => assert.deepEqual([...source.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]), ['node:module', './evidence-ops.mjs', './item-ops.mjs', './sheet-date.mjs']));
const reply = (a, sheet) => ({ ok: true, head: { kind: 'ask-answer', ref: pack.id }, machine: { format: 'startup-os.ask-reply/0.1', pack: pack.id, answers: a, ...(sheet === undefined ? {} : { sheet }) } });
const a = [{ id: 'r1', value: 'accept', choice: 'accept' }];
check('缺日期時拒絕', () => assert.equal(validateAskReply(reply(a), pack).reason, 'sheet-date-needed'));
check('允許假設日期', () => assert.equal(validateAskReply(reply(a, { basisAssumed: true }), pack).ok, true));
check('沿用既有答案日期', () => assert.equal(validateAskReply(reply(a), pack, answers).ok, true));
check('拒絕無效日期', () => assert.equal(validateAskReply(reply(a, { basisDate: '2026-02-30' }), pack).reason, 'invalid-sheet'));
check('確認單拒絕修改後入帳', () => assert.equal(validateAskReply(reply([{ id: 'r8', value: NAMES.ui.mnyConfirmEdit }], { basisAssumed: true }), pack).reason, 'invalid-money-answer'));
check('非雜項拒絕重新送出', () => assert.equal(validateAskReply(reply([{ id: 'r1', value: 'skip', choice: 'skip', resent: true }], { basisAssumed: true }), pack).reason, 'invalid-sheet-answer'));
check('雜項允許重新送出', () => assert.equal(validateAskReply(reply([{ id: 'r12', value: 'skip', choice: 'skip', resent: true }], { basisAssumed: true }), pack).ok, true));
check('拒絕過長改動', () => assert.equal(validateAskReply(reply([{ ...a[0], to: 'x'.repeat(4097) }], { basisAssumed: true }), pack).reason, 'invalid-sheet-answer'));
for (const [value, choice] of [[NAMES.ui.mnyConfirm, 'skip'], [NAMES.ui.mnyReject, 'accept'], [NAMES.ui.mnyConfirm, 'retarget'], [NAMES.ui.mnyReject, 'edit']]) check('money choice mismatch ' + choice, () => assert.equal(validateAskReply(reply([{ id: 'r8', value, choice }], { basisAssumed: true }), pack).reason, 'invalid-money-answer'));
for (const [value, choice] of [[NAMES.ui.mnyConfirm, 'accept'], [NAMES.ui.mnyReject, 'skip']]) check('money choice agrees ' + choice, () => assert.equal(validateAskReply(reply([{ id: 'r8', value, choice }], { basisAssumed: true }), pack).ok, true));
check('reply sheet takes precedence', () => assert.equal(validateAskReply(reply(a, {}), inputDatePack, { sheet: { basisDate: today } }).reason, 'sheet-date-needed'));
check('input date alone rejected', () => assert.equal(validateAskReply(reply(a), inputDatePack).reason, 'sheet-date-needed'));
check('closed date row accepted', () => assert.equal(validateAskReply(reply(a), closedPack).ok, true));
const legacy = { id: 'legacy', questions: [{ id: 'm', kind: 'money' }] };
const oldReply = value => ({ ok: true, head: { kind: 'ask-answer', ref: legacy.id }, machine: { format: 'startup-os.ask-reply/0.1', pack: legacy.id, answers: [{ id: 'm', value, ...(value === NAMES.ui.mnyConfirmEdit ? { edit: { amount: '12' } } : {}) }] } });
for (const value of [NAMES.ui.mnyConfirm, NAMES.ui.mnyConfirmEdit, NAMES.ui.mnyReject]) check('舊問題包保留收支選項：' + value, () => assert.equal(validateAskReply(oldReply(value), legacy).ok, true));
check('對象說法以檔頭 ESM 匯入', () => {
  const source = fs.readFileSync(path.join(proto, 'sheet-view.mjs'), 'utf8');
  assert.match(source, /import\s*\{\s*voicesFor\s*\}\s*from\s*['"]\.\/evidence-ops\.mjs['"]/);
  assert.doesNotMatch(source, /createRequire\(import\.meta\.url\)\(['"]\.\/evidence-ops\.mjs/);
});
const termPack = { ...pack, questions: [{ id: 'term-row', row: { kind: 'newTerm', candidate: 'term-a', similarTo: 'term-b', target: 'term-target' } }] };
const termState = structuredClone(state);
termState.company.terms = [{ id: 'term-a', name: '名稱甲', kind: 'product' }, { id: 'term-b', name: '名稱乙', kind: 'service' }, { id: 'missing-name' }, { name: '缺編號' }, null];
termState.company.actors.push({ id: 'term-a', name: '不應引用的對象' });
termState.tasks.push({ id: 'term-b', title: '不應引用的工作', status: 'active' }, { id: 'term-target', title: '不應引用的新名稱編號', status: 'active' });
const termView = sheetView(termPack, { answers: { 'term-row': { choice: 'retarget', target: 'term-b' } } }, termState, ctx, options);
check('名稱選項包含完整有效資料', () => assert.deepEqual(termView.choices.terms, [{ id: 'term-a', name: '名稱甲', kind: 'product' }, { id: 'term-b', name: '名稱乙', kind: 'service' }]));
check('新名稱候選引用', () => assert.deepEqual(termView.refs.terms['term-a'], { name: '名稱甲', kind: 'product' }));
check('新名稱相似引用', () => assert.deepEqual(termView.refs.terms['term-b'], { name: '名稱乙', kind: 'service' }));
check('新名稱編號不引用同編號對象或工作', () => { assert.equal(termView.refs.actors['term-a'], undefined); assert.equal(termView.refs.items['term-b'], undefined); assert.equal(termView.refs.items['term-target'], undefined); });
const retargetPack = { ...termPack, questions: [{ id: 'term-row', row: { kind: 'newTerm' } }] };
check('重新指向答案引用名稱', () => assert.deepEqual(sheetView(retargetPack, { answers: { 'term-row': { choice: 'retarget', target: 'term-b' } } }, termState, ctx, options).refs.terms['term-b'], { name: '名稱乙', kind: 'service' }));
check('非重新指向答案不引用名稱', () => assert.deepEqual(sheetView(retargetPack, { answers: { 'term-row': { choice: 'skip', target: 'term-b' } } }, termState, ctx, options).refs.terms, {}));
check('沒有名稱表時選項為空', () => assert.deepEqual(result.choices.terms, []));
for (const result of results) console.log(`${result.pass ? 'PASS' : 'FAIL'} ${result.name}${result.info ? ': ' + result.info : ''}`);
console.log(`${results.filter(result => result.pass).length}/${results.length} passed`);
if (results.some(result => !result.pass)) process.exitCode = 1;
