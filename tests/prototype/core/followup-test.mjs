// 過期跟進純函數驗收；輸出資料夾必須使用新名稱。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';

const [proto, out] = process.argv.slice(2), root = path.resolve(proto), target = assertTestOut(out);
if (fs.existsSync(target)) throw new Error('測試輸出資料夾必須是新名稱');
fs.mkdirSync(target, { recursive: true });
const load = name => import(pathToFileURL(path.join(root, name)).href);
const [fu, dash, ledger, people, brain, ask] = await Promise.all(['followup-lib.mjs', 'dash-lib.mjs', 'ledger-ops.mjs', 'people-ops.mjs', 'brain-lib.mjs', 'ask-lib.mjs'].map(load));
const checks = [], ok = (name, pass) => { checks.push(!!pass); if (!pass) console.log('FAIL ' + name); };
const t = (key, vars = {}) => ask.NAMES.t(key, vars);
const today = '2026-11-13', now = '2026-11-13T12:00:00+00:00';
const base = () => ({ inputs: [{ id: 'input', effects: [{ targetKind: 'other', targetId: 'x', change: '原有' }] }], tasks: [], milestones: [{ id: 'm', state: 'active' }], company: { actors: [], assumptions: [] } });
const question = () => ({ id: 'q', factKey: 'fact', about: '聯絡', priority: 2, effect: 'now', ask: '舊問題', value: '加入', options: [{ text: '加入', apply: { op: 'addFollowUp', date: '2026-11-10', action: '聯絡甲', station: 'm', actorIds: ['a'], sourceLine: '原文', basisDate: '2026-11-01', basisAssumed: true } }, { text: '不加入', apply: { op: 'keep' } }] });
// 真實相關性判斷由另一條線提供；此處只注入有界替身。
const followUpState = (q, ctx) => {
  const a = q.options.find(o => o.apply?.op === 'addFollowUp').apply;
  return a.date >= ctx.today ? 'current' : ctx.state.milestones.some(m => m.id === a.station && m.state === 'active') || a.actorIds?.some(id => ctx.activeActors.includes(id)) ? 'overdueRelated' : 'overdueUnrelated';
};
const ctx = { today, state: base(), activeActors: [], followUpState, t };
const q = question(), before = JSON.stringify(q), converted = fu.convertOverdueFollowUp(q, ctx);
const fact = await load('fact-ops.mjs');
const actualQuestion = question(); delete actualQuestion.factKey; delete actualQuestion.options[0].apply.basisDate; delete actualQuestion.options[0].apply.basisAssumed;
const actualConverted = fu.convertOverdueFollowUp(actualQuestion, ctx);
ok('真實事實鍵轉換前後相同', fact.factKey(actualQuestion) === 'followUp:2026-11-10:聯絡甲' && fact.factKey(actualConverted) === fact.factKey(actualQuestion));
const newerQuestion = structuredClone(actualQuestion); newerQuestion.id = 'new';
const cleanup = fact.planCleanup({ packs: [{ id: 'old', askedAt: '2026-11-01T00:00:00Z', realEvent: { date: '2026-11-01' }, questions: [actualConverted] }, { id: 'new', askedAt: '2026-11-02T00:00:00Z', realEvent: { date: '2026-11-02' }, questions: [newerQuestion] }], today });
ok('較新事件重提時收起轉換題', cleanup.closures.some(item => item.packId === 'old' && item.qId === actualQuestion.id && item.by?.packId === 'new'));
ok('相關題轉換及保留', converted?.id === q.id && converted.factKey === q.factKey && converted.about === q.about && converted.priority === q.priority && converted.effect === q.effect && converted.value === '' && converted.options.every(o => o.apply.basisDate === '2026-11-01' && o.apply.basisAssumed && o.apply.sourceLine === '原文') && JSON.stringify(converted.overdueFollowUp.original) === JSON.stringify({ ask: q.ask, options: q.options, value: q.value }));
ok('輸入題目不變', JSON.stringify(q) === before);
const unrelated = question(); unrelated.options[0].apply.station = 'other'; unrelated.options[0].apply.actorIds = ['other'];
ok('無關過期不轉', fu.convertOverdueFollowUp(unrelated, ctx) === null);
const current = question(); current.options[0].apply.date = today;
ok('未過期不轉', fu.convertOverdueFollowUp(current, ctx) === null);
const revised = question(); revised.options[0].apply.revisionOfTaskId = 'old';
ok('修訂題不轉', fu.convertOverdueFollowUp(revised, ctx) === null);
const same = question(); same.sameAsTask = 'old';
ok('相同工作不轉', fu.convertOverdueFollowUp(same, ctx) === null);
const emptyRevision = question(); emptyRevision.options[0].apply.revisionOfTaskId = '';
ok('帶空修訂欄位不轉', fu.convertOverdueFollowUp(emptyRevision, ctx) === null);
const multi = question(); multi.options.push(structuredClone(multi.options[0]));
ok('多個跟進選項不轉', fu.convertOverdueFollowUp(multi, ctx) === null);
ok('已轉換不再轉', fu.convertOverdueFollowUp(converted, ctx) === null);
const noFollow = question(); noFollow.options.shift();
ok('沒有跟進選項不轉', fu.convertOverdueFollowUp(noFollow, ctx) === null);
const byActor = question(); byActor.options[0].apply.station = 'other';
ok('按對象判斷相關', !!fu.convertOverdueFollowUp(byActor, { ...ctx, activeActors: ['a'] }));
const explanationState = { ...base(), company: { actors: [{ id: 'a', name: '交易甲', status: 'active' }], assumptions: [] }, tasks: [{ id: 'deal', status: 'planned', actorIds: ['a'] }] };
const explanation = (state, item = question()) => fu.convertOverdueFollowUp(item, { ...ctx, state, followUpState: () => 'overdueRelated' }).judge;
ok('里程碑及交易解釋', explanation(explanationState) === t('f09ExplainBoth', { deal: '交易甲' }));
ok('只有交易解釋', explanation({ ...explanationState, milestones: [] }) === t('f09ExplainDeal', { deal: '交易甲' }));
ok('只有里程碑解釋', explanation({ ...explanationState, tasks: [] }) === t('f09ExplainMilestone'));
ok('沒有相符名稱的解釋', explanation({ ...explanationState, tasks: [], milestones: [] }) === t('f09ExplainNone'));

const answers = [{ value: '已做', result: 'agreed', note: '確認' }, { value: '改期', date: today }, { value: '取消' }];
const run = (state, index, answer = answers[index], newOpId = () => 'op-' + index) => fu.applyOverdueFollowUp(state, { inputId: 'input', qid: 'q', packId: 'pack', apply: converted.options[index].apply, answer, now, today, newOpId, t });
const id = ledger.followUpTaskId('input', 'q');
const states = [];
for (let i = 0; i < 3; i++) {
  const initial = base(), snapshot = JSON.stringify(initial), output = run(initial, i), task = output.state.tasks.find(x => x.id === id), history = task?.history || [];
  states.push(output.state);
  ok('輸入帳本不變 ' + i, JSON.stringify(initial) === snapshot);
  ok('工作狀態及時間 ' + i, !!task && task.status === ['done', 'planned', 'cancelled'][i] && (i === 0 ? task.doneAt === now && task.basisDate === today && !task.basisAssumed : i === 1 ? task.dueAt === today : task.cancelledAt === now));
  ok('操作歷史 ' + i, i === 1 ? history.length === 0 : history.some(h => h.source?.kind === 'op' && h.source.id === 'op-' + i && h.op === (i === 0 ? 'taskDone' : 'taskCancel')));
  ok('結果及事件 ' + i, i === 0 ? task.outcome?.result === 'agreed' && task.outcome.note === '確認' && output.events.length === 1 && output.events[0].actor === 'founder' && output.events[0].type === 'input' && output.events[0].at === now && output.events[0].title.includes(t('f09Agreed')) && JSON.stringify(output.events[0].relatedIds) === JSON.stringify([id, 'm', 'a']) && output.events[0].actorIds[0] === 'a' : !task.outcome && output.events.length === 0);
  if (i === 0) {
    const contactState = { ...output.state, company: { ...output.state.company, actors: [{ id: 'a', name: '甲', kind: 'customer', status: 'active' }] }, events: output.events };
    const dirs = { ledger: target, company: target, data: target };
    ok('名單最近接觸為作答日', people.peopleView(contactState, { today }).actors.find(a => a.id === 'a')?.lastContact?.date === today);
    ok('生意大腦最近接觸為作答日', brain.pipelineOf(dirs, { today, state: contactState }).prospects.find(a => a.id === 'a')?.lastContact?.date === today);
  }
  const effects = output.state.inputs[0].effects;
  ok('效果 ' + i, effects.length === 2 && effects[0].change === '原有' && (i === 1 ? effects[1].change.includes('已加入日程') : !effects[1].change.includes('已加入日程')));
  const bytes = JSON.stringify(output.state), repeat = run(output.state, i, answers[i], () => 'new-op');
  ok('重跑帳本不變及無事件 ' + i, JSON.stringify(repeat.state) === bytes && repeat.events.length === 0);
  ok('回覆 ' + i, output.said[0] === t(['f09zSaidDone', 'f09zSaidMove', 'f09zSaidDrop'][i]));
}
const restored = dash.applyFounderOps(states[2], [{ id: 'restore-1', at: now, op: 'restore', target: id, value: { of: 'taskCancel', opId: 'op-2' } }]);
ok('取消後還原', restored.tasks[0].status === 'planned' && !restored.tasks[0].cancelledAt && restored.tasks[0].history.some(h => h.op === 'restore' && h.source.id === 'restore-1'));
for (const [label, index, answer] of [
  ['缺結果', 0, { value: '已做' }], ['結果不合法', 0, { value: '已做', result: 'other' }], ['補充過長', 0, { value: '已做', result: 'pending', note: '字'.repeat(201) }],
  ['日期欠缺', 1, { value: '改期' }], ['日期已過', 1, { value: '改期', date: '2026-11-12' }], ['日期不存在', 1, { value: '改期', date: '2026-11-31' }]
]) {
  const state = base(), old = JSON.stringify(state), output = run(state, index, answer);
  ok('拒收' + label, output.state === state && JSON.stringify(state) === old && output.events.length === 0 && output.said[0] === t('f09zInvalid'));
}
const pack = { id: 'pack', questions: [converted] }, clue = { text: '有紀錄', quote: '原文', suggest: { option: 'done', result: 'pending' }, inputId: 'later' };
const withClue = fu.setFollowUpClue(pack, 'q', clue);
ok('線索正常及原包不變', withClue !== pack && withClue.questions[0].overdueFollowUp.clue.text === '有紀錄' && pack.questions[0].overdueFollowUp.clue === null);
ok('線索題目不存在', fu.setFollowUpClue(pack, 'missing', clue) === pack);
ok('線索未轉換題', fu.setFollowUpClue({ questions: [q] }, 'q', clue).questions[0] === q);
ok('線索格式不合', fu.setFollowUpClue(pack, 'q', { ...clue, suggest: { option: 'wrong' } }) === pack);
ok('線索引句為空', fu.setFollowUpClue(pack, 'q', { ...clue, quote: '  ' }) === pack);
ok('已做線索欠結果', fu.setFollowUpClue(pack, 'q', { ...clue, suggest: { option: 'done' } }) === pack);
for (const key of ['f09Question', 'f09Done', 'f09Move', 'f09Drop', 'f09DoneNote', 'f09MoveNote', 'f09DropNote', 'f09Agreed', 'f09Undecided', 'f09Refused', 'f09ExplainMilestone', 'f09ExplainDeal', 'f09ExplainBoth', 'f09ExplainNone', 'f09zDoneEvent', 'f09zEffectDrop', 'f09zInvalid', 'f09zSaidDone', 'f09zSaidMove', 'f09zSaidDrop']) ok('字句鍵 ' + key, typeof ask.NAMES.ui[key] === 'string' && t(key) === ask.NAMES.ui[key]);
console.log(`${checks.filter(Boolean).length}/${checks.length} passed`);
if (checks.some(x => !x)) process.exitCode = 1;
