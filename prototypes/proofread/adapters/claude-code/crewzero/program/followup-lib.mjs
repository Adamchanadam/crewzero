// 過期跟進題及答案的純函數；日期、時間、操作編號及字句由呼叫者提供。
import { addEffect, applyFollowUp, followUpTaskId } from './ledger-ops.mjs';
import { applyFounderOps } from './dash-lib.mjs';
import { activeDealActors, itemList } from './item-ops.mjs';

const results = ['agreed', 'pending', 'declined'];
const ops = ['followUpDone', 'followUpMove', 'followUpDrop'];
const isDay = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export function convertOverdueFollowUp(q, ctx) {
  if (!q || q.overdueFollowUp || !Array.isArray(q.options)) return null;
  const choices = q.options.filter(option => option?.apply?.op === 'addFollowUp');
  if (choices.length !== 1 || [q, ...q.options, ...q.options.map(option => option?.apply)].some(x => x && (Object.hasOwn(x, 'revisionOfTaskId') || Object.hasOwn(x, 'sameAsTask')))) return null;
  if (ctx.followUpState(q, ctx) !== 'overdueRelated') return null;
  const copy = structuredClone(q), original = { ask: copy.ask, options: copy.options, value: copy.value };
  const item = choices[0].apply;
  const state = ctx.state || {}, actorIds = [q.actorIds, ...q.options.flatMap(o => [o?.actorIds, o?.apply?.actorIds])].flatMap(ids => Array.isArray(ids) ? ids : []);
  const activeIds = new Set(activeDealActors(state));
  const deal = (state.company?.actors || []).find(a => a && actorIds.includes(a.id) && activeIds.has(a.id) && a.name);
  const milestone = itemList(state, { today: ctx.today }).some(i => i.kind === 'milestone' && i.status === 'active' && i.id === item.station);
  const judge = deal ? (milestone ? 'f09ExplainBoth' : 'f09ExplainDeal') : (milestone ? 'f09ExplainMilestone' : 'f09ExplainNone');
  const makeApply = op => ({ ...structuredClone(item), op });
  return {
    ...copy, kind: 'choice', ask: ctx.t('f09Question', { task: item.action }), judge: ctx.t(judge, { deal: deal?.name || '' }),
    overdueFollowUp: { date: item.date, action: item.action, station: item.station, ...(item.actorIds !== undefined ? { actorIds: structuredClone(item.actorIds) } : {}), original, clue: null },
    options: [
      { text: ctx.t('f09Done'), hint: ctx.t('f09DoneNote'), apply: makeApply('followUpDone'), needs: ['result'] },
      { text: ctx.t('f09Move'), hint: ctx.t('f09MoveNote'), apply: makeApply('followUpMove'), needs: ['date'] },
      { text: ctx.t('f09Drop'), hint: ctx.t('f09DropNote'), apply: makeApply('followUpDrop') }
    ], value: ''
  };
}

export function applyOverdueFollowUp(state, { inputId, qid, packId, apply, answer, now, today, newOpId, t }) {
  const invalid = () => ({ state, events: [], said: [t('f09zInvalid')] });
  const saidKey = { followUpDone: 'f09zSaidDone', followUpMove: 'f09zSaidMove', followUpDrop: 'f09zSaidDrop' };
  if (!ops.includes(apply?.op) || !answer ||
      (apply.op === 'followUpDone' && (!results.includes(answer.result) || (answer.note !== undefined && (typeof answer.note !== 'string' || [...answer.note].length > 200)))) ||
      (apply.op === 'followUpMove' && (!isDay(answer.date) || !isDay(today) || answer.date < today))) return invalid();
  const id = followUpTaskId(inputId, qid);
  if ((state.tasks || []).some(task => task?.id === id)) return { state, events: [], said: [t(saidKey[apply.op])] };
  const input = (state.inputs || []).find(row => row?.id === inputId);
  if (!input) return invalid();
  const item = { ...apply, date: apply.op === 'followUpMove' ? answer.date : apply.date };
  if (apply.op === 'followUpDone') { item.basisDate = today; item.basisAssumed = false; }
  let next = applyFollowUp(state, { inputId, qid, answer: 'accept', item, now });
  if (!(next.tasks || []).some(task => task?.id === id)) return invalid();
  const events = [];
  if (apply.op !== 'followUpMove') {
    // 只還原建立前該輸入的 effects，保留原有紀錄，再加入本次結果。
    const nextInput = next.inputs.find(row => row?.id === inputId);
    if (Object.hasOwn(input, 'effects')) nextInput.effects = structuredClone(input.effects);
    else delete nextInput.effects;
    const op = apply.op === 'followUpDone' ? 'taskDone' : 'taskCancel';
    next = applyFounderOps(next, [{ id: newOpId(), at: now, op, target: id, value: { status: op === 'taskDone' ? 'done' : 'cancelled' } }]);
    if (apply.op === 'followUpDone') {
      const task = next.tasks.find(row => row?.id === id);
      task.outcome = { result: answer.result, ...(answer.note !== undefined ? { note: answer.note } : {}) };
      const r = t({ agreed: 'f09Agreed', pending: 'f09Undecided', declined: 'f09Refused' }[answer.result]);
      events.push({ actor: 'founder', type: 'input', at: now, title: t('f09zDoneEvent', { a: apply.action, r }), relatedIds: [id, ...(apply.station ? [apply.station] : []), ...(apply.actorIds || [])], ...(apply.actorIds?.length ? { actorIds: structuredClone(apply.actorIds) } : {}) });
      next = addEffect(next, inputId, { targetKind: 'followUp', targetId: id, change: t('f09zDoneEvent', { a: apply.action, r }) });
    } else next = addEffect(next, inputId, { targetKind: 'followUp', targetId: id, change: t('f09zEffectDrop', { a: apply.action }) });
  }
  return { state: next, events, said: [t(saidKey[apply.op])] };
}

export function setFollowUpClue(pack, qid, clue) {
  const question = pack?.questions?.find(q => q?.id === qid);
  if (!question?.overdueFollowUp || !clue || typeof clue !== 'object' || Array.isArray(clue) ||
      typeof clue.text !== 'string' || !clue.text.trim() || typeof clue.quote !== 'string' || !clue.quote.trim() || typeof clue.inputId !== 'string' || !clue.inputId.trim() ||
      !clue.suggest || typeof clue.suggest !== 'object' || Array.isArray(clue.suggest) || !['done', 'move', 'drop'].includes(clue.suggest.option) ||
      (clue.suggest.option === 'done' && !results.includes(clue.suggest.result)) ||
      (clue.suggest.result !== undefined && !results.includes(clue.suggest.result))) return pack;
  const next = structuredClone(pack);
  next.questions.find(q => q?.id === qid).overdueFollowUp.clue = structuredClone(clue);
  return next;
}
