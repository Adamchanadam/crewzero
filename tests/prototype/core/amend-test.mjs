// 改答差額的純函數驗收；輸出資料夾必須使用新名稱。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2), root = path.resolve(proto), target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const load = name => import(pathToFileURL(path.join(root, name)).href);
const [am, people, pace, ledger] = await Promise.all(['amend-lib.mjs', 'people-ops.mjs', 'pace-lib.mjs', 'ledger-ops.mjs'].map(load));
const names = createRequire(import.meta.url)(path.join(root, 'names.js'));
const source = fs.readFileSync(path.join(root, 'run.mjs'), 'utf8');
const part = (a, b) => { const start = source.indexOf(a), end = source.indexOf(b, start); if (start < 0 || end < 0) throw new Error('找不到外殼片段：' + a); return source.slice(start, end); };
const helpers = { ...vm.runInNewContext(part('const clip =', '\n',) + '\n' + part('function founderUpdatedAfter(', '\nconst EV_RANK') + '\n' + part('function actionDay(', '\nconst nameWords') + '\n({ clip, founderUpdatedAfter, nextActionDay, withDay })', { addDays: pace.addDays, dayText: ledger.dayText, pad: n => String(n).padStart(2, '0') }), evKey: names.evKey };
const t = (key, vars = {}) => key.startsWith('amz') ? key + JSON.stringify(vars) : names.t(key, vars);
const at = '2026-11-13T12:00:00+00:00', before = '2026-11-10T10:00:00+00:00', today = '2026-11-13';
const results = [], ok = (name, pass) => { results.push(!!pass); if (!pass) console.log('FAIL ' + name); };
const base = () => ({ company: { actors: [], assumptions: [], nextExternalAction: { text: '舊動作', milestoneId: 'm', basisDate: '2026-11-01', basisFrom: 'founder' } }, milestones: [{ id: 'm', short: '站', state: 'active', pathStatus: 'confirmed', targetDate: '2026-12-01' }], events: [], tasks: [], interviews: {} });
const pack = (q, type = 'interview') => ({ id: 'pack', ...(type === 'interview' ? { rhythm: { kind: 'interview' } } : type === 'peopleSync' ? { peopleSync: {} } : type === 'event' ? { realEvent: { inputId: 'input' } } : {}), questions: [q] });
const store = v => ({ answers: { q: { value: v, at: before, reply: 'old.json', history: [{ value: '更早', at: '2026-11-01', reply: 'older.json' }] } } });
const q = (bind, extra = {}) => ({ id: 'q', ask: '問題', about: '事項', bind, kind: 'choice', options: [{ text: names.ui.interviewSame }], ...extra });
const run = (s, p, old, value, expected) => am.amendAnswer(s, p, store(old), { qid: 'q', value, at, today, runId: 'run-1', reply: 'new.json', t, helpers: { ...helpers, ...(expected ? { expectedOldAction: () => expected } : {}) } });
const same = names.ui.interviewSame, keep = names.ui.interviewTentKeep;

for (const bind of ['results', 'none', 'held', 'tent', 'contact', 'next', 'next2', 'newDate', 'odDate', 'assume', 'watch', 'stale', 'overdue', 'other']) {
  const got = am.amendCapability(pack(q(bind)), store('舊'), {} ).q;
  const expected = ['stale', 'overdue'].includes(bind) ? { ok: false, why: 'chain' } : bind === 'other' ? { ok: false, why: 'type' } : ['results', 'none', 'held', 'tent'].includes(bind) ? { ok: true } : { ok: false, why: 'item' };
  ok('能力 ' + bind, JSON.stringify(got) === JSON.stringify(expected));
  if (expected.why === 'item') {
    const checked = am.checkAmend(pack(q(bind)), store('舊'), { amend: { qid: 'q', prev: '舊' }, answers: [{ id: 'q', value: '新' }] }, {});
    ok('核對拒收 ' + bind, JSON.stringify(checked) === JSON.stringify({ ok: false, status: 400, error: 'amend-not-allowed', why: 'item' }));
  }
}
const peoplePack = pack(q('none'), 'peopleSync');
ok('能力名單', JSON.stringify(am.amendCapability(peoplePack, store('舊'), {}).q) === JSON.stringify({ ok: false, why: 'item' }));
ok('核對拒收名單', JSON.stringify(am.checkAmend(peoplePack, store('舊'), { amend: { qid: 'q', prev: '舊' }, answers: [{ id: 'q', value: '新' }] }, {})) === JSON.stringify({ ok: false, status: 400, error: 'amend-not-allowed', why: 'item' }));
for (const type of ['interview', 'peopleSync', 'event', 'other']) {
  const misc = pack(q('none', { row: { op: 'misc' }, closed: true }), type);
  ok('雜項行一律不可改答 ' + type, JSON.stringify(am.amendCapability(misc, store('舊'), { demo: true }).q) === JSON.stringify({ ok: false, why: 'type' }));
}
const miscPack = pack(q('none', { row: { op: 'misc' } }), 'peopleSync');
ok('核對能力拒收雜項改答', am.checkAmend(miscPack, store('舊'), { amend: { qid: 'q', prev: '舊' }, answers: [{ id: 'q', value: '新' }] }, {}).why === 'type');
ok('能力事件及輸入', am.amendCapability(pack(q('none'), 'event'), store('舊'), {}).q.inputId === 'input');
ok('能力其他', am.amendCapability(pack(q('none'), 'other'), store('舊'), {}).q.why === 'type');
ok('能力收起', am.amendCapability(pack(q('none', { closed: true })), store('舊'), {}).q.why === 'closed');
ok('能力示範', am.amendCapability(pack(q('none')), store('舊'), { demo: true }).q.why === 'demo');
ok('未答不列', Object.keys(am.amendCapability(pack(q('none')), { answers: {} }, {})).length === 0);
const cp = pack(q('none', { allowCustom: false, options: [{ text: '舊' }, { text: '新' }] }));
const machine = { amend: { qid: 'q', prev: '舊' }, answers: [{ id: 'q', value: '新' }] };
ok('核對格式', am.checkAmend(cp, store('舊'), { ...machine, amend: null }, {}).error === 'amend-invalid');
ok('核對數量', am.checkAmend(cp, store('舊'), { ...machine, answers: [] }, {}).error === 'amend-invalid');
ok('核對題號', am.checkAmend(cp, store('舊'), { ...machine, answers: [{ id: 'x', value: '新' }] }, {}).error === 'amend-invalid');
ok('核對選項', am.checkAmend(cp, store('舊'), { ...machine, answers: [{ id: 'q', value: '錯' }] }, {}).error === 'amend-invalid');
ok('核對能力', am.checkAmend(pack(q('stale')), store('舊'), machine, {}).why === 'chain');
ok('核對過時', am.checkAmend(cp, store('不同'), machine, {}).status === 409);
ok('核對示範', am.checkAmend(cp, store('舊'), machine, { demo: true }).error === 'demo');
ok('核對成功', am.checkAmend(cp, store('舊'), machine, {}).ok);

const oldState = base(), snapshot = JSON.stringify(oldState), identical = run(oldState, pack(q('none')), '舊', '舊');
ok('同答案', identical.events.length === 0 && identical.said.length === 1 && identical.said[0] === names.t('amSame'));
const basic = run(oldState, pack(q('none')), '舊', '新');
ok('不改傳入帳本', JSON.stringify(oldState) === snapshot);
ok('保留答案歷史', basic.answer.history.length === 2 && basic.answer.history[1].value === '舊' && basic.answer.reply === 'new.json');
ok('主事件配對及受影響', basic.events[0].runId === 'run-1' && Array.isArray(basic.events[0].affected));
for (const bind of ['none', 'held']) ok(bind + ' 只改答案', JSON.stringify(run(base(), pack(q(bind)), '舊', '新').state) === JSON.stringify(base()));

const tq = pack(q('tent', { tent: { plan: 'plan' }, options: [{ text: keep }] }));
let s = base(); s.tentOverride = { plan: '2026-12-08' }; let r = run(s, tq, keep, '改變');
ok('tent 撤回', !('plan' in r.state.tentOverride));
s = base(); s.tentOverride = { plan: '2027-01-01' }; r = run(s, tq, keep, '改變'); ok('tent 已改', r.affected.length === 1 && r.state.tentOverride.plan === '2027-01-01');
s = base(); r = run(s, tq, '改變', keep); ok('無舊效果套新值', r.state.tentOverride.plan === '2026-12-11');
{
  const original = base(), changed = run(original, tq, '改變', keep);
  const reverted = am.amendAnswer(changed.state, tq, { answers: { q: changed.answer } }, { qid: 'q', value: '改變', at: '2026-11-14T12:00:00+00:00', today: '2026-11-14', runId: 'run-2', t, helpers });
  ok('tent 改答再撤回：原本沒有計劃覆蓋欄位', !Object.hasOwn(original.tentOverride || {}, 'plan') && Object.hasOwn(changed.state.tentOverride, 'plan') && reverted.affected.length === 0 && !Object.hasOwn(reverted.state.tentOverride, 'plan'));
}

const wq = pack(q('watch', { watch: { milestoneId: 'm', id: 'w' } }));
s = base(); s.milestones[0].watchItems = [{ id: 'w', value: 2, history: [{ at: '2026-11-01', value: 1, by: 'founder' }, { at: '2026-11-10', value: 2, by: 'founder' }] }];
r = run(s, wq, '2', same); ok('watch 還原', r.state.milestones[0].watchItems[0].value === 1);
s.milestones[0].watchItems[0].history.push({ at: '2026-11-12', value: 3, by: 'founder' }); s.milestones[0].watchItems[0].value = 3;
r = run(s, wq, '2', '4'); ok('watch 後來更改', r.affected.length === 1 && r.state.milestones[0].watchItems[0].value === 3);
s = base(); s.milestones[0].watchItems = [{ id: 'w', value: 2, history: [{ at: '2026-11-10', value: 2, by: 'founder' }] }];
r = run(s, wq, same, '3'); ok('watch 基線不當成改值', r.state.milestones[0].watchItems[0].value === 3 && r.state.milestones[0].watchItems[0].history.length === 2);
r = run(s, wq, '2', '3'); ok('watch 缺少舊值不猜', r.affected.length === 1);
s.milestones[0].watchItems[0].history.push({ at: '2026-11-12', value: 5, by: 'founder' }); s.milestones[0].watchItems[0].value = 5;
r = run(s, wq, same, '3'); ok('無痕跡但後來更改', r.affected.length === 1 && r.state.milestones[0].watchItems[0].value === 5);

const aq = pack(q('assume', { options: [{ text: '維持「假設」', apply: { id: 'a', grade: 'guess' } }, { text: '改為「聽說」', apply: { id: 'a', grade: 'said' } }] }));
s = base(); s.company.assumptions = [{ id: 'a', text: '假設', grade: 'guess', status: 'open', sourceId: 'pack', changedAt: '2026-11-10' }];
r = run(s, aq, '維持「假設」', '改為「聽說」'); ok('維持仍有痕跡', r.state.company.assumptions[0].grade === 'said' && r.state.company.assumptions[0].history?.at(-1).how === 'correct');
s.company.assumptions[0].status = 'weakened'; r = run(s, aq, '維持「假設」', '改為「聽說」'); ok('assume 狀態不符', r.affected.length === 1); s.company.assumptions[0].status = 'open';
s.company.assumptions[0].changedAt = '2026-11-12'; s.company.assumptions[0].sourceId = 'other'; r = run(s, aq, '維持「假設」', '改為「聽說」'); ok('assume 後來更改', r.affected.length === 1);
const lowerQ = pack(q('assume', { options: [{ text: '維持「做到」', apply: { id: 'a', grade: 'did' } }, { text: '改為「聽說」', apply: { id: 'a', grade: 'said' } }] }));
s = base(); s.company.assumptions = [{ id: 'a', text: '假設', grade: 'said', status: 'weakened', sourceId: 'pack', changedAt: '2026-11-10' }];
r = run(s, lowerQ, '改為「聽說」', '維持「做到」'); ok('assume 低於原級別為 weakened', r.affected.length === 0 && r.state.company.assumptions[0].grade === 'did');
s.company.assumptions[0].status = 'open'; r = run(s, lowerQ, '改為「聽說」', '維持「做到」'); ok('assume 錯誤狀態不覆蓋', r.affected.length === 1);

const oq = pack(q('odDate', { kind: 'date', overdue: { milestoneId: 'm' } }));
s = base(); s.targetOverride = { m: '2026-12-01' }; s.milestones[0].targetDate = '2026-12-01'; s.targetOverrideAt = { m: before }; r = run(s, oq, '2026-12-01', '2026-12-20'); ok('odDate 舊資料替換並記更正', r.state.milestones[0].targetDate === '2026-12-20' && r.state.milestones[0].history.at(-1).how === 'correct');
s.targetOverrideAt.m = '2026-11-12T10:00:00+00:00'; r = run(s, oq, '2026-12-01', '2026-12-20'); ok('odDate 後來更改', r.affected.length === 1);
const nq = pack(q('next')); s = base(); s.company.nextExternalAction = { text: '已寫動作', milestoneId: 'm', basisDate: '2026-11-10', basisFrom: 'founder' };
r = run(s, nq, '已寫動作', '新動作', { text: '已寫動作', milestoneId: 'm' }); ok('next 舊資料替換並記更正', r.state.company.nextExternalAction.text === '新動作' && r.state.company.nextExternalAction.history.at(-1).how === 'correct');
r = run(s, nq, '已寫動作', '新動作'); ok('next 寫入痕跡足夠', r.affected.length === 0 && r.state.company.nextExternalAction.text === '新動作');
r = run(s, nq, '不同動作', '新動作'); ok('next 寫入文字不符', r.affected.length === 1 && r.state.company.nextExternalAction.text === '已寫動作');
r = run(s, nq, '已寫動作', '新動作', { text: '已寫動作', milestoneId: 'other' }); ok('next 不依賴注入的舊動作', r.affected.length === 0 && r.state.company.nextExternalAction.text === '新動作');
r = run(s, nq, '已寫動作', same); ok('找不到動作舊值', r.affected.length === 1 && r.affected[0].detail.startsWith('amzRevertManual'));
s.company.nextExternalAction.founderUpdatedAt = '2026-11-12T10:00:00+00:00'; r = run(s, nq, '已寫動作', '新動作'); ok('next 後來更改', r.affected.length === 1);
const n2q = pack(q('next2', { options: [{ text: '選項', apply: { text: '原動作', milestoneId: 'm' } }, { text: '新選項', apply: { text: '新動作', milestoneId: 'm' } }] }));
s = base(); s.company.nextExternalAction = { text: '原動作', milestoneId: 'm', basisDate: '2026-11-10', basisFrom: 'founder' };
r = run(s, n2q, '選項', '新選項', { text: '原動作', milestoneId: 'm' }); ok('next2 舊資料替換並記更正', r.state.company.nextExternalAction.text === '新動作' && r.state.company.nextExternalAction.history.at(-1).how === 'correct');
s.company.nextExternalAction.founderUpdatedAt = '2026-11-12T10:00:00+00:00'; r = run(s, n2q, '選項', '新選項'); ok('next2 後來更改', r.affected.length === 1);
const ndq = pack(q('newDate', { kind: 'date' })); s = base(); s.company.nextExternalAction = { text: '聯絡', date: '2026-12-01', milestoneId: 'm', basisDate: '2026-11-10', basisFrom: 'founder' };
r = run(s, ndq, '2026-12-01', '2026-12-20', { text: '聯絡', milestoneId: 'm', date: '2026-12-01' }); ok('newDate 舊資料替換並記更正', r.state.company.nextExternalAction.date === '2026-12-20' && r.state.company.nextExternalAction.history.at(-1).how === 'correct');
s.company.nextExternalAction.founderUpdatedAt = '2026-11-12T10:00:00+00:00'; r = run(s, ndq, '2026-12-01', '2026-12-20'); ok('newDate 後來更改', r.affected.length === 1);
const cq = pack(q('contact', { contact: { id: 'a' }, options: [{ text: '聯絡' }, { text: '延後' }, { text: '不接觸' }] }));
s = base(); s.company.actors = [{ id: 'a', name: '甲', kind: 'customer', status: 'active' }]; s.tasks = [{ id: 'ct-pack-a', title: '聯絡甲', prospectId: 'a', owner: 'founder', status: 'planned', dueAt: '2026-11-17', updatedAt: before }];
r = run(s, cq, '聯絡', '延後'); ok('contact 工作未開始可撤回', r.state.tasks[0].status === 'cancelled' && r.state.interviews.contactSnooze.a === '2026-11-27');
s.tasks[0].status = 'active'; r = run(s, cq, '聯絡', '延後'); ok('contact 工作已開始', r.affected.length === 1 && r.state.tasks[0].status === 'active');
s = base(); s.company.actors = [{ id: 'a', name: '甲', kind: 'customer', status: 'active' }]; s.interviews.contactSnooze = { a: '2026-11-24' };
r = run(s, cq, '延後', '不接觸'); ok('contact 延後轉停用', !r.state.interviews.contactSnooze.a && r.state.company.actors[0].status === 'inactive');
s.interviews.contactSnooze.a = '2026-12-01'; r = run(s, cq, '延後', '不接觸'); ok('contact 延後已改', r.affected.length === 1);
s = base(); s.company.actors = [{ id: 'a', name: '甲', kind: 'customer', status: 'inactive' }]; r = run(s, cq, '不接觸', '延後'); ok('contact 停用缺少可靠痕跡', r.affected.length === 1 && r.state.company.actors[0].status === 'inactive');

// 使用真實事項操作建立歷史，涵蓋同日後續寫入及沒有舊效果。
const { applyChange } = await load('item-ops.mjs');
const recorded = (state, kind, id, field, value, source = { kind: 'pack', id: 'pack' }, when = before) => applyChange(state, { kind, id, how: 'update', set: { [field]: value }, by: 'founder', confirmed: true, source, basisDate: '2026-11-10', basisAssumed: false }, { now: when }).state;
const later = (state, kind, id, field, value) => recorded(state, kind, id, field, value, { kind: 'op', id: 'later' }, '2026-11-10T11:00:00+00:00');
for (const [label, question, field, oldValue, newValue] of [
  ['next', nq, 'text', '已寫動作', '新動作'],
  ['next2', n2q, 'text', '原動作', '新動作'],
  ['newDate', ndq, 'date', '2026-12-10', '2026-12-20']
]) {
  const oldAnswer = label === 'next2' ? '選項' : oldValue, newAnswer = label === 'next2' ? '新選項' : newValue;
  const initial = base(); if (field === 'date') initial.company.nextExternalAction.date = '2026-12-01';
  const priorValue = initial.company.nextExternalAction[field];
  const withHistory = recorded(initial, 'nextAction', 'next-action', field, oldValue);
  r = run(withHistory, question, oldAnswer, newAnswer, { text: '錯誤注入' });
  ok(label + ' 歷史自動更正', !r.affected.length && r.state.company.nextExternalAction[field] === newValue && r.state.company.nextExternalAction.history.at(-1).how === 'correct');
  const changed = later(withHistory, 'nextAction', 'next-action', field, field === 'date' ? '2026-12-11' : '後來');
  r = run(changed, question, oldAnswer, newAnswer); ok(label + ' 歷史同日後改', r.affected[0]?.why === 'changed' && r.state.company.nextExternalAction[field] === changed.company.nextExternalAction[field]);
  r = run(withHistory, question, oldAnswer, same); ok(label + ' 歷史撤回', (field === 'text' ? r.affected[0]?.detail.startsWith('amzRevertManual') : !r.affected.length) && r.state.company.nextExternalAction[field] === priorValue && r.state.company.nextExternalAction.history.at(-1).how === 'correct');
  const noEffect = structuredClone(initial); noEffect.company.nextExternalAction.history = [{ at: before, by: 'founder', how: 'reinforce', source: { kind: 'pack', id: 'pack' } }];
  r = run(noEffect, question, same, newAnswer); ok(label + ' 無舊效果寫入', !r.affected.length && r.state.company.nextExternalAction[field] === newValue);
  const laterNoEffect = later(noEffect, 'nextAction', 'next-action', field, field === 'date' ? '2026-12-11' : '後來');
  r = run(laterNoEffect, question, same, newAnswer); ok(label + ' 無舊效果但後改', r.affected[0]?.why === 'changed');
  const mismatch = structuredClone(withHistory); mismatch.company.nextExternalAction[field] = field === 'date' ? '2026-12-11' : '現值不符';
  r = run(mismatch, question, oldAnswer, newAnswer); ok(label + ' 歷史現值不符', r.affected[0]?.why === 'changed');
}
{
  const original = base(); original.company.nextExternalAction.history = [{ at: before, how: 'update', field: 'text', from: '更早', to: '過時', stale: true, source: { kind: 'pack', id: 'pack' } }];
  r = run(original, nq, '過時', '新動作'); ok('只有過時歷史屬無舊效果', !r.affected.length && r.state.company.nextExternalAction.text === '新動作');
  const h = recorded(base(), 'nextAction', 'next-action', 'text', '已寫動作');
  h.company.nextExternalAction.history.push({ at: at, how: 'update', field: 'date', from: '', to: '2026-12-20', source: { kind: 'op', id: 'other-field' } });
  r = run(h, nq, '已寫動作', '新動作'); ok('其他欄歷史不阻止更正', !r.affected.length && r.state.company.nextExternalAction.text === '新動作');
}
{
  const original = base(), prior = original.milestones[0].targetDate, h = recorded(original, 'milestone', 'm', 'targetDate', '2026-12-10');
  r = run(h, oq, '2026-12-10', '2026-12-20'); ok('odDate 歷史自動更正', !r.affected.length && r.state.milestones[0].targetDate === '2026-12-20' && r.state.targetOverride.m === '2026-12-20' && r.state.milestones[0].history.at(-1).how === 'correct');
  r = run(later(h, 'milestone', 'm', 'targetDate', '2026-12-11'), oq, '2026-12-10', '2026-12-20'); ok('odDate 歷史後改', r.affected[0]?.why === 'changed');
  r = run(h, oq, '2026-12-10', same); ok('odDate 歷史撤回', !r.affected.length && r.state.milestones[0].targetDate === prior && r.state.targetOverride.m === prior);
  original.milestones[0].history = [{ at: before, how: 'reinforce', source: { kind: 'pack', id: 'pack' } }];
  r = run(original, oq, same, '2026-12-20'); ok('odDate 無舊效果寫入', !r.affected.length && r.state.milestones[0].targetDate === '2026-12-20');
  r = run(later(original, 'milestone', 'm', 'targetDate', '2026-12-11'), oq, same, '2026-12-20'); ok('odDate 無舊效果但後改', r.affected[0]?.why === 'changed');
}
{
  const original = base(); original.company.assumptions = [{ id: 'a', text: '假設', grade: 'guess', status: 'open' }];
  const question = pack(q('assume', { options: [{ text: '維持「假設」', apply: { id: 'a', grade: 'guess' } }, { text: '改為「聽說」', apply: { id: 'a', grade: 'said' } }, { text: '改為「做到」', apply: { id: 'a', grade: 'did' } }] }));
  const h = recorded(original, 'assumption', 'a', 'grade', 'said');
  r = run(h, question, '改為「聽說」', '改為「做到」'); ok('assume 歷史自動更正', !r.affected.length && r.state.company.assumptions[0].grade === 'did' && r.state.company.assumptions[0].history.at(-1).how === 'correct');
  r = run(later(h, 'assumption', 'a', 'grade', 'did'), question, '改為「聽說」', '改為「做到」'); ok('assume 歷史後改', r.affected[0]?.why === 'changed');
  r = run(h, question, '改為「聽說」', '維持「假設」'); ok('assume 歷史撤回', !r.affected.length && r.state.company.assumptions[0].grade === 'guess');
  original.company.assumptions[0].history = [{ at: before, how: 'reinforce', source: { kind: 'pack', id: 'pack' } }];
  r = run(original, question, '維持「假設」', '改為「聽說」'); ok('assume 無舊效果寫入', !r.affected.length && r.state.company.assumptions[0].grade === 'said');
  r = run(later(original, 'assumption', 'a', 'grade', 'did'), question, '維持「假設」', '改為「聽說」'); ok('assume 無舊效果但後改', r.affected[0]?.why === 'changed');
}
{
  const original = base(); original.company.actors = [{ id: 'a', name: '甲', kind: 'customer', status: 'active' }];
  const tid = 'ct-pack-a', record = { id: tid, title: '聯絡甲', owner: 'founder', status: 'planned', dueAt: '2026-11-17', prospectId: 'a' };
  const h = applyChange(original, { kind: 'todo', id: tid, how: 'add', record, source: { kind: 'pack', id: 'pack' }, by: 'founder', confirmed: true, basisDate: '2026-11-10', basisAssumed: false }, { now: before }).state;
  r = run(h, cq, '聯絡', '延後'); ok('contact 歷史自動更正及撤回', !r.affected.length && r.state.tasks[0].status === 'cancelled' && r.state.tasks[0].cancelledAt === at && r.state.tasks[0].history.at(-1).how === 'status' && r.state.interviews.contactSnooze.a === '2026-11-27');
  r = run(later(h, 'todo', tid, 'title', '後來'), cq, '聯絡', '延後'); ok('contact 歷史後改', r.affected[0]?.why === 'changed' && r.state.tasks[0].status === 'planned');
  r = run(h, cq, '聯絡', '稍後再答'); ok('contact 歷史撤回', !r.affected.length && r.state.tasks[0].status === 'cancelled');
  r = run(original, cq, '稍後再答', '聯絡'); ok('contact 無舊效果新增', !r.affected.length && r.state.tasks[0].history.at(-1).how === 'add' && r.state.tasks[0].history.at(-1).source.id === 'run-1');
  const occupied = structuredClone(original); occupied.tasks = [{ ...record, history: [{ at, how: 'add', source: { kind: 'op', id: 'later' } }] }];
  r = run(occupied, cq, '稍後再答', '聯絡'); ok('contact 無舊效果但工作已存在', r.affected[0]?.why === 'changed' && r.state.tasks[0].status === 'planned');
}

const resultq = pack(q('results', { kind: 'text' })); s = base(); s.events = [{ id: 'e', title: '本週成果：舊', relatedIds: ['pack'] }];
r = run(s, resultq, '舊', '新'); ok('成果更正', r.state.events[0].correctedBy === 'run-1' && r.events.length === 2);
s.events[0].correctedBy = 'later'; r = run(s, resultq, '舊', '新'); ok('成果已更正', r.affected.length === 1);

const item = { kind: 'newActor', name: '甲', actorKind: 'customer' }, add = { text: '加入', apply: { op: 'addActor', mode: 'add', item } }, skip = { text: '不加入', apply: { op: 'keep' } }, alias = { text: '別名', apply: { op: 'addActor', mode: 'alias', aliasOf: 'b', item } }, p = pack(q('none', { options: [add, skip, alias] }), 'peopleSync');
s = base(); s.company.actors.push({ id: 'b', name: '乙', kind: 'customer', status: 'active', aliases: [] }); s.peopleSync = { declined: { [people.norm('甲')]: 1 } };
r = run(s, p, '不加入', '加入'); ok('不加入轉加入', r.state.company.actors.some(a => a.id === people.nextActorId('pack', 'q')) && !r.state.peopleSync.declined[people.norm('甲')]);
r = run(s, p, '不加入', '別名'); ok('不加入轉別名', r.state.company.actors[0].aliases.includes('甲'));
let added = run(s, p, '不加入', '加入').state; r = run(added, p, '加入', '不加入'); ok('加入轉不加入', r.state.company.actors.find(a => a.id === people.nextActorId('pack', 'q')).status === 'inactive');
added.events.push({ actorIds: [people.nextActorId('pack', 'q')] }); r = run(added, p, '加入', '不加入'); ok('有紀錄不撤加入', r.affected.length === 1);
added.events = []; r = run(added, p, '加入', '別名'); ok('加入轉別名', r.state.company.actors.find(a => a.id === people.nextActorId('pack', 'q')).mergedInto === 'b');
let aliased = run(s, p, '不加入', '別名').state; r = run(aliased, p, '別名', '加入'); ok('別名轉加入', !r.state.company.actors.find(a => a.id === 'b').aliases.includes('甲') && r.state.company.actors.some(a => a.id === people.nextActorId('pack', 'q')));
r = run(aliased, p, '別名', '不加入'); ok('別名轉不加入', !r.state.company.actors[0].aliases.includes('甲'));
const otherItem = { ...item, actorKind: 'partner' }, p2 = pack(q('none', { options: [add, { text: '改類別', apply: { op: 'addActor', mode: 'add', item: otherItem } }, skip] }), 'peopleSync');
r = run(added, p2, '加入', '改類別'); ok('加入轉其他類別', r.state.company.actors.find(a => a.id === people.nextActorId('pack', 'q')).kind === 'partner');
const kq = pack(q('none', { options: [{ text: '維持', apply: { op: 'keepKind', id: 'b', kind: 'customer' } }, { text: '改', apply: { op: 'fixKind', id: 'b', kind: 'partner' } }] }), 'peopleSync');
r = run(s, kq, '維持', '改'); ok('維持轉改類別', r.state.company.actors[0].kind === 'partner');
let kChanged = r.state; r = run(kChanged, kq, '改', '維持'); ok('改轉維持類別', r.state.company.actors[0].kind === 'customer');
r = run(s, p, '自訂', '加入'); ok('自訂轉選項', r.state.company.actors.some(a => a.id === people.nextActorId('pack', 'q')));

// 改答歷史必須認得前一次工作，並保護之後的其他操作。
{
  const prior = recorded(base(), 'nextAction', 'next-action', 'text', '第一答');
  const first = run(prior, nq, '第一答', '第二答');
  const nextStore = { answers: { q: first.answer } };
  const second = am.amendAnswer(first.state, nq, nextStore, { qid: 'q', value: '第三答', at: '2026-11-13T13:00:00+00:00', today, runId: 'run-2', t, helpers });
  ok('連改兩次認前次工作', second.state.company.nextExternalAction.text === '第三答' && !second.affected.length);
  for (const field of ['founderUpdatedAt', 'cancelledAt']) {
    const changed = structuredClone(prior); changed.company.nextExternalAction[field] = '2026-11-11T10:00:00+00:00';
    const protectedResult = run(changed, nq, '第一答', '不應覆蓋');
    ok('下一動作後續操作 ' + field, protectedResult.affected.length === 1 && protectedResult.state.company.nextExternalAction.text === '第一答');
  }
  const assumption = base(); assumption.company.assumptions = [{ id: 'a', grade: 'guess', status: 'dropped', history: [] }];
  const blocked = run(assumption, aq, '維持「假設」', '改為「聽說」');
  ok('停用假設不可復活', blocked.affected.length === 1 && blocked.state.company.assumptions[0].status === 'dropped');
  const withDate = structuredClone(prior); delete withDate.company.nextExternalAction.date;
  const reverted = run(withDate, nq, '第一答', same);
  ok('無法還原日期須提示', reverted.affected[0]?.detail.startsWith('amzRevertManual'));
  const actorId = people.nextActorId('pack', 'q');
  for (const task of [{ actorIds: [actorId] }, { waitFor: { actorId } }]) {
    const used = structuredClone(added); used.tasks = [task];
    const blockedActor = run(used, p, '加入', '不加入');
    ok('工作指向對象須保留', blockedActor.affected[0]?.id === actorId && blockedActor.state.company.actors.find(x => x.id === actorId).status === 'active');
  }
  const money = am.amendAnswer(added, p, store('加入'), { qid: 'q', value: '不加入', at, today, runId: 'money', t, helpers: { ...helpers, hasMoneyRecord: id => id === actorId } });
  ok('收支指向對象須保留', money.affected[0]?.id === actorId);
  const teamStore = store('不加入'); teamStore.answers.q.role = '舊角色'; teamStore.answers.q.teamType = '舊類別';
  const team = am.amendAnswer(s, p, teamStore, { qid: 'q', value: '加入', role: '新角色', teamType: '新類別', at, today, runId: 'team', t, helpers });
  ok('新舊答案保留角色及類別', team.answer.role === '新角色' && team.answer.teamType === '新類別' && team.answer.history.at(-1).role === '舊角色' && team.answer.history.at(-1).teamType === '舊類別');
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(x => !x)) process.exitCode = 1;
