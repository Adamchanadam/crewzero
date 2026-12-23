import { createRequire } from 'node:module';
import { toItem, milestoneInactive, nextActionRecordAt, nextActionRecords, periodWithdrawPlan, periodText } from './item-ops.mjs';
import { resolveActorId } from './people-ops.mjs';
import { replacedById } from './money-lib.mjs';
import { compareByDate, followUpTaskId } from './ledger-ops.mjs';
import { findSheetHolder } from './sheet-build.mjs';

const { isDay } = createRequire(import.meta.url)('./schema.js');
const list = value => Array.isArray(value) ? value : [];
const inputOf = (state, id) => list(state?.inputs).find(input => input?.id === id);
const correctionOpIds = (state, id) => new Set(list(inputOf(state, id)?.corrections).map(c => c?.opId).filter(id => typeof id === 'string' && id));
const ownSource = (entry, id, opIds) => entry?.source?.kind === 'input' && entry.source.id === id || entry?.source?.kind === 'op' && opIds.has(entry.source.id);
const applied = entry => entry && !entry.stale && !entry.against && entry.how !== 'redate';
const rows = state => [
  ['milestone', list(state?.milestones)], ['todo', list(state?.tasks)],
  ['assumption', list(state?.company?.assumptions)],
  ['nextAction', nextActionRecords(state || {})],   // 乙1 單元 4：原位及清單逐紀錄掃
  ['actor', list(state?.company?.actors)], ['misc', list(state?.misc)]
];
const idOf = (kind, record) => kind === 'nextAction' ? 'next-action' : record.id;
const publicKind = kind => ({ todo: 'task', misc: 'other' })[kind] || kind;
const effectKind = kind => ({ task: 'todo', todo: 'todo', milestone: 'milestone', assumption: 'assumption', actor: 'actor', term: 'term', nextAction: 'nextAction', other: 'misc', misc: 'misc', followUp: 'todo' })[kind];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const writingEffect = e => e?.targetId && !['skip', 'elsewhere', 'resent', 'awaitingFounder', 'timeline'].includes(e.how) && e.targetKind !== 'dated';
const moneyEffect = e => e.targetKind === 'money' && ['add', 'accept'].includes(e.how);
const autoFields = { todo: ['dueAt', 'title', 'status', 'milestoneId'], nextAction: ['text', 'date', 'pendingUpdate', 'cancelledAt'], assumption: ['grade'] };
const copy = value => value === undefined ? undefined : structuredClone(value);
const titleOf = (state, kind, record, today) => toItem(kind, record, state, today)?.title || '';
const valueHistory = h => applied(h) && h.field && ['update', 'correct', 'status', 'restore'].includes(h.how);
// 乙2 單元 7：撤回一期留給創辦人的理由（route-rules.mjs periodWithdrawPlan 的 why）
const PERIOD_KEPT = { proof: 'f03PeriodProof', earlier: 'f03PeriodEarlier', otherProof: 'f03PeriodOtherProof', redated: 'f03PeriodRedated', laterPeriod: 'f03PeriodLater' };
function generatedEffect(effect, inputId, kind) {
  const qid = effect?.rowId;
  if (effect?.how !== 'add' || typeof qid !== 'string' || !qid) return false;
  const actorPrefix = String(inputId || '').replace(/^in-/, '').replace(/[^\w-]/g, '').slice(0, 40);
  return (kind === 'actor' && effect.targetId === 'pc-' + actorPrefix + '-' + qid.replace(/[^\w-]/g, '').slice(0, 20)) ||
    (kind === 'todo' && effect.targetId === followUpTaskId(inputId, qid)) ||
    (kind === 'misc' && effect.targetId === 'mi-' + String(inputId).replace(/^in-/, '') + '-' + qid);
}
function choice(state, kind, id, record, history, first, last, today) {
  const field = last.entry.field;
  if (!Object.hasOwn(first.entry, 'from') || first.entry.from === undefined || first.entry.actorId !== undefined || last.entry.actorId !== undefined) return {};
  const before = first.entry.from, wrote = last.entry.to, current = record[field];
  if (same(before, current)) return {};
  let op, value, target = id;
  if (kind === 'todo' && field === 'title' && typeof before === 'string' && before.trim() && before.length <= 80) { op = 'taskRetitle'; value = { title: before }; }
  else if (kind === 'todo' && field === 'dueAt' && (before === null || before === '' || isDay(before)) && (!before || before >= today) && !/T/.test(String(current || '')) && record.owner === 'founder' && !['done', 'cancelled'].includes(record.status)) { op = 'setTaskDue'; value = { date: before ?? '' }; }
  else if (kind === 'nextAction' && field === 'text' && (before === null || before === '') && record.text && !record.cancelledAt) { op = 'cancelNext'; target = 'nextAction'; value = {}; }
  else if (kind === 'nextAction' && field === 'text' && typeof before === 'string' && before.trim() && before.length <= 200 && (!record.date || isDay(record.date)) && (!record.milestoneId || list(state?.milestones).some(m => m.id === record.milestoneId && !m.archivedAt))) { op = 'setNext'; target = 'nextAction'; value = { text: before, ...(record.date ? { date: record.date } : {}), ...(record.milestoneId ? { milestoneId: record.milestoneId } : {}) }; }
  else if (kind === 'nextAction' && field === 'date' && isDay(before) && !record.cancelledAt && record.text) { op = 'reschedule'; target = 'nextAction'; value = { date: before }; }
  else if (kind === 'assumption' && field === 'grade' && ['guess', 'said', 'did', 'paid', 'stuck'].includes(before)) { op = 'assumptionGrade'; value = { grade: before }; }
  if (!op) return {};
  // 還原鍵一律帶站（該紀錄現時所屬的里程碑，空白＝沒有里程碑），看板操作按站嚴格找回它（乙1 B5）
  if (kind === 'nextAction') value = { ...value, station: record.milestoneId || '' };
  return { before: copy(before), wrote: copy(wrote), now: copy(current), restoreOp: { op, target, value } };
}
const sideOf = (entry, key) => entry && entry[key] && typeof entry[key] === 'object' && !Array.isArray(entry[key]) ? entry[key] : {};
const touches = (entry, key) => !!entry && (entry.field === key || Object.hasOwn(sideOf(entry, 'side'), key));
const blank = value => value === undefined || value === null;
const sameNow = (a, b) => blank(a) && blank(b) || same(a, b);
// 記帳用的欄（依據日期、來源等），不算創辦人看到的改動
const bookkeeping = { nextAction: ['basisDate', 'basisAssumed', 'basisFrom', 'founderUpdatedAt'], assumption: ['status', 'changedAt', 'changedAtAssumed', 'sourceId'], todo: ['updatedAt', 'basisDate', 'basisAssumed'] };
// 每種還原鍵（創辦人操作）能還原的欄
const opCovers = { setNext: ['text', 'date', 'milestoneId', 'pendingUpdate', 'cancelledAt'], cancelNext: ['text'], reschedule: ['date', 'pendingUpdate'], taskRetitle: ['title'], setTaskDue: ['dueAt'], assumptionGrade: ['grade'] };
// J5 單元 A：整項留給創辦人時，「還原」鍵要把這件輸入改過而現時不同的欄全部還原（連里程碑及日期）；一個操作做不到就不給鍵
function itemChoice(state, kind, id, record, writes, baseline, history, today, milestoneUsable) {
  const changed = [...writes.keys()].filter(key => !bookkeeping[kind]?.includes(key) && !sameNow(record[key], baseline[key]));
  const primary = ({ nextAction: ['text', 'date'], todo: ['title', 'dueAt'], assumption: ['grade'] })[kind]?.find(key => changed.includes(key));
  if (!primary) return {};
  const offer = choice(state, kind, id, record, history, { entry: { field: primary, from: baseline[primary] } }, { entry: { field: primary, to: writes.get(primary).at(-1).to } }, today);
  const covers = opCovers[offer.restoreOp?.op];
  if (!covers || changed.some(key => !covers.includes(key))) return {};
  if (changed.includes('pendingUpdate') && baseline.pendingUpdate) return {};
  if (changed.includes('cancelledAt') && !blank(baseline.cancelledAt)) return {};
  if (offer.restoreOp.op !== 'setNext') return offer;
  const value = { text: offer.restoreOp.value.text, ...(offer.restoreOp.value.station !== undefined ? { station: offer.restoreOp.value.station } : {}) };
  const date = writes.has('date') ? baseline.date : record.date;
  if (!blank(date) && date !== '' && !isDay(date)) return {};
  if (!blank(date) && date !== '') value.date = date;
  const m = writes.has('milestoneId') ? baseline.milestoneId : record.milestoneId;
  if (!blank(m) && m !== '' && m !== 'ops') { if (!milestoneUsable(m)) return {}; value.milestoneId = m; }
  // 放回的站已有另一個動作：不給還原鍵，留給創辦人（乙1 B6）
  if (!blank(m) && m !== '' && m !== 'ops' && m !== (record.milestoneId || '')) { const other = nextActionRecordAt(state, m); if (other && other !== record) return {}; }
  return { ...offer, restoreOp: { ...offer.restoreOp, value } };
}

export function writtenBy(state, inputId) {
  const found = [], opIds = correctionOpIds(state, inputId);
  for (const [kind, records] of rows(state)) for (const record of records) {
    if (!record) continue;
    for (const entry of list(record.history)) if (ownSource(entry, inputId, opIds))
      found.push({ kind, id: idOf(kind, record), field: entry.field, how: entry.how, entry: copy(entry) });
  }
  for (const effect of list(inputOf(state, inputId)?.effects)) if (writingEffect(effect) && moneyEffect(effect))
    found.push({ kind: 'money', id: effect.targetId, field: undefined, how: effect.change, entry: copy(effect) });
  return found;
}

export function withdrawPlan(state, inputId, { opId, today, now, packs = [], t, how } = {}) {
  const changes = [], moneyVoid = [], closeQuestions = [], affected = [], opIds = correctionOpIds(state, inputId);
  if (inputOf(state, inputId)?.status === 'withdrawn') return { changes, moneyVoid, closeQuestions, affected };
  const effects = list(inputOf(state, inputId)?.effects);
  // 只豁免確定可一併取消的同次新增事項；一項被外部引用時連鎖重算。
  const candidates = new Set();
  for (const [kind, records] of rows(state)) for (const r of records) {
    if (!r || !['todo', 'actor', 'misc'].includes(kind)) continue;
    const history = list(r.history), added = history.findIndex(h => ownSource(h, inputId, opIds) && h.how === 'add');
    const generated = effects.some(e => effectKind(e.targetKind) === kind && e.targetId === r.id && generatedEffect(e, inputId, kind));
    if (added < 0 && !generated) continue;
    const later = added >= 0 ? history.slice(added + 1) : history;
    if (!later.some(h => h && !ownSource(h, inputId, opIds))) candidates.add(r.id);
  }
  const externalReference = id => {
    if (list(state?.inputs).some(i => i?.id !== inputId && list(i?.effects).some(e => e?.targetId === id))) return true;
    return rows(state).some(([, records]) => records.some(r => {
      if (!r || candidates.has(r.id)) return false;
      return list(r.actorIds).includes(id) || r.owner === id || r.prospectId === id || r.waitFor?.actorId === id || r.aliasOf === id || r.mergedInto === id;
    }));
  };
  let removed;
  do {
    removed = false;
    for (const id of candidates) if (externalReference(id)) { candidates.delete(id); removed = true; }
  } while (removed);
  // 還原到的里程碑要仍然存在而且有效（未封存、未撤回、未停）；空白或「營運」即不屬任何里程碑，可以
  const milestoneUsable = value => blank(value) || value === '' || value === 'ops' || list(state?.milestones).some(m => m?.id === value && !milestoneInactive(m) && !['stopped', 'retired'].includes(m.state));
  const affectedKeys = new Set(), itemInfo = new Map(), infoKey = (kind, id, record) => kind + '|' + id + (kind === 'nextAction' ? '@' + (record?.milestoneId || '') : '');
  // 多過一個下一個對外動作時，留給創辦人的列及改動都帶站，分得出是哪一個
  const multi = nextActionRecords(state || {}).length > 1, tagOf = (kind, record) => kind === 'nextAction' && multi ? { station: record?.milestoneId || '' } : {};
  const fail = (kind, id, title, why, field = '', extra = {}) => {
    const key = JSON.stringify([kind, id, why, field, extra.station]);
    if (affectedKeys.has(key)) return;
    affectedKeys.add(key);
    affected.push({ kind: publicKind(kind), id, title, why, detail: '', ...extra });
  };
  // The shell must apply after on both applied and reinforced results.
  const addChange = (kind, id, set, after, fields, record) => changes.push({ kind, id, ...(kind === 'nextAction' ? { station: record?.milestoneId || '' } : {}), how: 'restore', restoreOf: inputId, set: copy(set), ...(fields ? { fields } : {}), source: { kind: 'op', id: opId }, by: 'founder', confirmed: true, basisDate: today, basisAssumed: false, ...(after && (Object.keys(after.set).length || after.unset.length) ? { after } : {}) });
  const extras = (kind, record, field, value, history, firstIndex) => {
    const after = { set: {}, unset: [] };
    const put = (key, v) => { if (v === undefined || v === null || v === '') after.unset.push(key); else after.set[key] = v; };
    const previous = [...history.slice(0, firstIndex)].reverse().find(h => applied(h) && !h.voice && h.field === field);
    if (kind === 'todo' && field === 'status' && value === 'cancelled') put('cancelledAt', now);
    if (kind === 'assumption' && field === 'grade') {
      if (record.sourceId === inputId) after.unset.push('sourceId');
      put('changedAt', previous?.basisDate);
      put('changedAtAssumed', previous?.basisAssumed);
      after.set.status = ['did', 'paid', 'stuck'].includes(value) ? 'supported' : 'open';
    }
    if (kind === 'nextAction') {
      if (history[firstIndex]?.how === 'correct' && ['pendingUpdate', 'cancelledAt'].includes(field)) {
        for (const key of ['basisFrom', 'basisDate', 'basisAssumed']) put(key, record[key]);
      } else {
        put('basisDate', previous?.basisDate);
        put('basisFrom', previous?.by === 'founder' ? 'founder' : undefined);
      }
    }
    return after;
  };
  for (const [kind, records] of rows(state)) for (const record of records) {
    if (!record) continue;
    const id = idOf(kind, record), history = list(record.history), title = titleOf(state, kind, record, today);
    // 乙2 單元 7（第二節「同一期多個來源及撤回」）：每月一期的期紀錄另行判斷，不經下面按欄判斷——只在撤回時自動撤最近一期，
    // 而且只限該期由這件交入確認、其後沒有人改過；較早一期、只是補證明、該期另有其他證明、其後改過日子，留給創辦人並寫明哪一種
    if (kind === 'milestone' && history.some(h => h && h.field === 'period' && ownSource(h, inputId, opIds))) {
      const gone = gid => list(state?.inputs).some(i => i?.id === gid && i.status === 'withdrawn');
      for (const p of periodWithdrawPlan(record, state || {}, src => ownSource({ source: src }, inputId, opIds), gone)) {
        if (p.act === 'withdraw' && how === 'withdraw') changes.push({ kind: 'milestone', id, how: 'restore', restoreOf: inputId, set: { period: null }, period: p.due, fields: ['period'], source: { kind: 'op', id: opId }, by: 'founder', confirmed: true, basisDate: today, basisAssumed: false });
        else {
          // 審閱丙 14：改類型時，這件交入記下而本可自動撤的一期照舊擋住改類型，另寫明原因
          const key = p.act === 'withdraw' && how === 'type' ? 'f03PeriodType' : PERIOD_KEPT[p.why];
          fail('milestone', id, title, 'manual', 'period', { period: p.due, ...(key ? { detailKey: key, detailVars: { m: record.short || record.title || '', p: periodText(p.due) } } : {}) });
        }
      }
    }
    const ownWrites = history.filter(h => ownSource(h, inputId, opIds) && applied(h) && (h.voice === true || h.how !== 'reinforce') && h.field !== 'period');
    const voiceOnly = kind === 'assumption' && ownWrites.length > 0 && ownWrites.every(h => h.field === 'grade' && h.actorId != null);
    const voiceDetail = voiceOnly ? { detailKey: 'f03VoiceKept' } : {};
    const own = history.map((entry, index) => ({ entry, index })).filter(x => ownSource(x.entry, inputId, opIds) && applied(x.entry) && !x.entry.voice && x.entry.how !== 'reinforce' && x.entry.field !== 'period');
    const added = own.find(x => x.entry.how === 'add');
    const generated = !added && effects.some(e => effectKind(e.targetKind) === kind && e.targetId === id && generatedEffect(e, inputId, kind));
    if (generated && own.length) {
      const changed = history.some(h => h && h.how !== 'redate' && !ownSource(h, inputId, opIds));
      const status = ({ todo: 'cancelled', actor: 'inactive', misc: 'dismissed' })[kind];
      if (changed || !candidates.has(id)) fail(kind, id, title, 'manual', '', tagOf(kind, record));
      else addChange(kind, id, { status }, extras(kind, record, 'status', status, history, 0), undefined, record);
      continue;
    }
    if (added) {
      const changed = history.slice(added.index + 1).some(h => h && h.how !== 'redate' && !ownSource(h, inputId, opIds));
      const status = ({ todo: 'cancelled', actor: 'inactive', misc: 'dismissed' })[kind];
      if (changed || !status || !candidates.has(id)) fail(kind, id, title, 'manual', '', tagOf(kind, record));
      else addChange(kind, id, { status }, extras(kind, record, 'status', status, history, added.index), undefined, record);
      continue;
    }
    // J5 單元 A、B：按「欄」走一遍這件輸入的全部寫入（主欄及旁欄同一套），整項判斷——
    // 任何一欄不能自動還原，整項留給創辦人、只列一次；否則整項還原到這件輸入第一次寫入之前。
    // 每欄：寫入前的值取第一次寫它那條的原值；自己的連續寫入要一條接一條（中間有自己的還原，可回到寫入前的值）；
    // 第一次寫入之後其他來源寫過這欄、或現值不是自己最後寫入的值，即「其後被改過」。
    const ownVoice = history.some(h => ownSource(h, inputId, opIds) && h.voice === true);
    let manual = ownVoice, changedAt = '';
    const blame = key => { if (!changedAt) changedAt = key; };
    const other = h => (valueHistory(h) || h?.voice === true) && !ownSource(h, inputId, opIds);
    const writes = new Map(), mainKeys = new Set();
    for (const x of own) {
      const e = x.entry;
      if (!['update', 'correct', 'status', 'restore'].includes(e.how) || !e.field) { manual = true; continue; }
      if (e.actorId !== undefined) manual = true;
      const push = (key, from, to, main) => { if (!writes.has(key)) writes.set(key, []); writes.get(key).push({ index: x.index, from, to, how: e.how, main }); };
      const grade = kind === 'assumption' && e.field === 'grade';
      push(e.field, grade ? (Object.hasOwn(e, 'recordFrom') ? e.recordFrom : !e.actorId ? e.from : undefined) : Object.hasOwn(e, 'from') ? e.from : undefined, e.to, true);
      if (e.how !== 'restore') mainKeys.add(e.field);
      const sideFrom = sideOf(e, 'sideFrom'), side = sideOf(e, 'side');
      for (const key of new Set([...Object.keys(side), ...Object.keys(sideFrom)])) {
        if (!Object.hasOwn(side, key) || !Object.hasOwn(sideFrom, key)) { manual = true; continue; }
        push(key, sideFrom[key], side[key], false);
      }
    }
    if (!writes.size) { if (manual) fail(kind, id, title, 'manual', '', { ...tagOf(kind, record), ...voiceDetail }); continue; }
    const restores = history.map((h, index) => ({ h, index })).filter(x => ownSource(x.h, inputId, opIds) && x.h.source?.kind === 'op' && ['restore', 'reinforce'].includes(x.h.how)).map(x => x.index);
    const baseline = {}, needs = [];
    for (const [key, items] of writes) {
      const first = items[0], last = items.at(-1);
      baseline[key] = first.from;
      for (let i = 1; i < items.length; i++) {
        const prev = items[i - 1], cur = items[i];
        const reset = restores.some(r => r > prev.index && r <= cur.index);
        if (!sameNow(cur.from, prev.to) && !(reset && sameNow(cur.from, first.from))) blame(key);
      }
      if (history.slice(first.index + 1).some(h => other(h) && touches(h, key))) blame(key);
      // 自己的還原（例如改類型時先還原）把整項帶回寫入之前；其後沒有再寫，現值應是寫入前的值
      const resetAfter = restores.some(r => r > last.index);
      if (!sameNow(record[key], resetAfter ? first.from : last.to)) blame(key);
      if (!sameNow(record[key], first.from)) needs.push(key);
    }
    // 里程碑只在撤回時、而且是這件輸入把它標為完成，才可自動還原（改類型照舊留給創辦人）
    const milestoneDone = kind === 'milestone' && how === 'withdraw' && writes.get('state')?.at(-1).to === 'done';
    for (const key of mainKeys) if (!(autoFields[kind]?.includes(key) || milestoneDone && key === 'state')) manual = true;
    if (milestoneDone && history.slice(writes.get('state').findLast(w => w.to === 'done').index + 1).some(h => h && !ownSource(h, inputId, opIds) && !(h.how === 'reinforce' && !h.field && h.voice !== true))) manual = true;
    // The legacy shell can clear cancelledAt without history when setting basisFrom.
    if (kind === 'nextAction' && record.basisFrom === inputId && own.some(x => x.entry.field === 'text' && x.entry.how !== 'restore' && !(Object.hasOwn(sideOf(x.entry, 'side'), 'basisFrom') && Object.hasOwn(sideOf(x.entry, 'sideFrom'), 'basisFrom')))) manual = true;
    const lastOwnIndex = history.findLastIndex(h => ownSource(h, inputId, opIds));
    if (history.slice(lastOwnIndex + 1).some(h => h && !(h.how === 'reinforce' && !h.field && h.voice !== true))) manual = true;
    const milestoneGone = needs.includes('milestoneId') && !milestoneUsable(baseline.milestoneId);
    if (milestoneGone) manual = true;
    // 還原里程碑會撞上該站已有的另一個動作：留給創辦人（乙1 B6）
    if (kind === 'nextAction' && needs.includes('milestoneId') && !blank(baseline.milestoneId) && baseline.milestoneId !== '' && baseline.milestoneId !== 'ops') { const other = nextActionRecordAt(state, baseline.milestoneId); if (other && other !== record) manual = true; }
    if (changedAt) {
      fail(kind, id, title, 'changed', changedAt, { ...tagOf(kind, record), ...(own.some(x => x.entry.actorId !== undefined) ? {} : itemChoice(state, kind, id, record, writes, baseline, history, today, milestoneUsable)) });
      itemInfo.set(infoKey(kind, id, record), { kind, id, baseline, left: true, station: record.milestoneId || '' });
      continue;
    }
    // 只因原本所屬的里程碑已封存或停做而留下，寫明這個原因（不說「其後被改過」）
    const goneDetail = milestoneGone && !voiceOnly ? { detailKey: 'f03MilestoneGone', detailVars: { m: (list(state?.milestones).find(m => m?.id === baseline.milestoneId)?.short) || String(baseline.milestoneId) } } : voiceDetail;
    if (manual) { fail(kind, id, title, 'manual', [...mainKeys][0] || '', { ...tagOf(kind, record), ...goneDetail }); itemInfo.set(infoKey(kind, id, record), { kind, id, baseline, left: true, station: record.milestoneId || '' }); continue; }
    // 改類型：值已回到寫入前（例如同一輸入改了又改回）亦留還原紀錄，重擬寫回曾用過的值才不會被當作重複（撤回後輸入不會再寫，毋須）
    if (!needs.length && !(how === 'type' && mainKeys.size)) continue;
    const set = {};
    for (const key of needs) if (writes.get(key).some(w => w.main)) set[key] = blank(baseline[key]) ? null : copy(baseline[key]);
    for (const key of mainKeys) if (!Object.hasOwn(set, key) && sameNow(record[key], baseline[key])) set[key] = blank(baseline[key]) ? null : copy(baseline[key]);
    if (!Object.keys(set).length) { const key = [...mainKeys][0] || [...writes.keys()].find(k => writes.get(k).some(w => w.main)); set[key] = blank(baseline[key]) ? null : copy(baseline[key]); }
    const after = { set: {}, unset: [] };
    if (needs.length) for (const key of Object.keys(set).sort((a, b) => writes.get(a)[0].index - writes.get(b)[0].index)) {
      const more = extras(kind, record, key, baseline[key], history, writes.get(key)[0].index);
      for (const k of more.unset) { delete after.set[k]; if (!after.unset.includes(k)) after.unset.push(k); }
      for (const [k, v] of Object.entries(more.set)) { after.unset = after.unset.filter(item => item !== k); after.set[k] = v; }
    }
    for (const key of writes.keys()) {
      if (Object.hasOwn(set, key)) { if (set[key] === null && !after.unset.includes(key)) after.unset.push(key); continue; }
      after.unset = after.unset.filter(item => item !== key); delete after.set[key];
      if (!needs.includes(key)) continue;
      if (blank(baseline[key])) after.unset.push(key); else after.set[key] = copy(baseline[key]);
    }
    // 舊紀錄的完成欄沒有旁欄歷史：還原成未完成時一併清走（與「未完成」操作同一組欄）
    if (milestoneDone) for (const key of ['doneAt', 'doneEvidence', 'doneInputId', 'doneCounterpartIds']) if (!writes.has(key) && Object.hasOwn(record, key) && !after.unset.includes(key)) after.unset.push(key);
    // 回到原值的欄（例如同一輸入改了又改回）同樣算已還原，供外殼標記 revertedBy
    addChange(kind, id, set, after, [...writes.keys()], record);
    itemInfo.set(infoKey(kind, id, record), { kind, id, baseline, left: false, station: record.milestoneId || '' });
  }
  // J5 單元 B：下一個對外動作還原後所屬的里程碑若是完成狀態，要同一次一併還原成未完成（動作改動寫明依賴它）；
  // 做不到（里程碑不是這件輸入完成的，或其後被改過），兩者都留給創辦人，免得動作掛在已完成的里程碑之下。
  // 動作留給創辦人而這件輸入原本把它由某里程碑移走，該里程碑的「已完成」亦一併留下。
  // 乙1 單元 4：每個動作紀錄各自判斷（按站找回該紀錄）；只得一個動作時與原來相同
  const milestoneOf = mid => list(state?.milestones).find(m => m?.id === mid);
  const milestoneChange = mid => changes.findIndex(c => c.kind === 'milestone' && c.id === mid && Object.hasOwn(c.set, 'state'));
  const completedHere = mid => itemInfo.has('milestone|' + mid);
  const keepBoth = (milestone, actionTitle, tag = {}) => {
    const vars = { m: milestone.short || milestone.title || '' };
    if (completedHere(milestone.id)) {
      for (const row of affected) if (row.kind === 'milestone' && row.id === milestone.id) Object.assign(row, { why: 'manual', detailKey: 'f03MilestoneKept', detailVars: vars });
      if (!affected.some(row => row.kind === 'milestone' && row.id === milestone.id)) fail('milestone', milestone.id, titleOf(state, 'milestone', milestone, today), 'manual', 'state', { detailKey: 'f03MilestoneKept', detailVars: vars });
    }
    if (actionTitle !== undefined && !affected.some(row => row.kind === 'nextAction' && row.station === tag.station)) fail('nextAction', 'next-action', actionTitle, 'manual', 'milestoneId', { ...tag, detailKey: 'f03ActionWithMilestone', detailVars: vars });
  };
  if (how === 'withdraw') {
    for (const c of changes.filter(x => x.kind === 'nextAction')) {
      const record = nextActionRecordAt(state, c.station) || {};
      const target = Object.hasOwn(c.set, 'milestoneId') ? c.set.milestoneId : Object.hasOwn(c.after?.set || {}, 'milestoneId') ? c.after.set.milestoneId : (c.after?.unset || []).includes('milestoneId') ? null : record.milestoneId;
      const milestone = milestoneOf(target);
      if (milestone && milestone.state === 'done') {
        if (milestoneChange(milestone.id) >= 0) c.dependsOn = { kind: 'milestone', id: milestone.id };
        else { changes.splice(changes.indexOf(c), 1); keepBoth(milestone, titleOf(state, 'nextAction', record, today), tagOf('nextAction', record)); }
      }
    }
    for (const info of [...itemInfo.values()].filter(x => x.kind === 'nextAction' && x.left)) {
      // 動作留給創辦人：它現時所屬及這件輸入之前所屬的里程碑，若由這件輸入完成，亦一併留下
      const record = nextActionRecordAt(state, info.station) || {};
      for (const mid of new Set([record.milestoneId, Object.hasOwn(info.baseline || {}, 'milestoneId') ? info.baseline.milestoneId : undefined])) {
        const milestone = milestoneOf(mid), mIndex = milestone ? milestoneChange(milestone.id) : -1;
        if (mIndex >= 0) { changes.splice(mIndex, 1); keepBoth(milestone); }
      }
    }
    // 留給創辦人的動作，其還原鍵不可把它放回已完成的里程碑之下
    for (const row of affected) if (row.kind === 'nextAction' && row.restoreOp?.value?.milestoneId && milestoneOf(row.restoreOp.value.milestoneId)?.state === 'done') delete row.restoreOp;
  }
  const seenEffects = new Set(), seenAliases = new Set();
  for (const effect of effects) {
    if (!writingEffect(effect)) continue;
    if (effect.targetKind === 'term') {
      const term = list(state?.company?.terms).find(t => t?.id === effect.targetId);
      if (!term) continue;
      const title = term.name || '';
      if (effect.how === 'alias') {
        const alias = effect.alias, key = JSON.stringify(['term', term.id, alias]);
        if (typeof alias !== 'string' || !alias || !list(term.aliases).includes(alias) || seenAliases.has(key)) continue;
        seenAliases.add(key);
        affected.push({ kind: 'term', id: term.id, title, why: 'manual', detail: '', detailKey: 'f03AliasKept', detailVars: { alias, actor: title } });
      } else {
        const key = JSON.stringify(['term', term.id]);
        if (seenEffects.has(key)) continue;
        seenEffects.add(key);
        affected.push({ kind: 'term', id: term.id, title, why: 'manual', detail: '', detailKey: 'f03TermKept', detailVars: { title } });
      }
      continue;
    }
    if (effect.targetKind === 'actor' && effect.how === 'alias') {
      const actors = list(state?.company?.actors), id = resolveActorId(actors, effect.targetId);
      const actor = actors.find(a => a?.id === id), alias = effect.alias;
      if (!actor || typeof alias !== 'string' || !alias || !list(actor.aliases).includes(alias) || seenAliases.has(alias)) continue;
      seenAliases.add(alias);
      affected.push({ kind: 'actor', id, title: actor.name || '', why: 'manual', detail: '', detailKey: 'f03AliasKept', detailVars: { alias, actor: actor.name || '' } });
      continue;
    }
    const effectKey = JSON.stringify([effect.targetKind, effect.targetId]);
    if (seenEffects.has(effectKey)) continue;
    if (effect.targetKind === 'money') {
      seenEffects.add(effectKey);
      if (!moneyEffect(effect)) { fail('money', effect.targetId, '', 'manual'); continue; }
      const records = list(state?.money?.records), record = records.find(row => row?.id === effect.targetId);
      if (!record) fail('money', effect.targetId, '', 'missing');
      else if (replacedById(records).has(record.id)) fail('money', record.id, '', 'changed');
      else if (record.status === 'confirmed') moneyVoid.push(record.id);
      else if (record.status !== 'void') fail('money', record.id, '', 'manual');
      continue;
    }
    seenEffects.add(effectKey);
    const kind = effectKind(effect.targetKind);
    if (!kind) { fail('misc', effect.targetId, '', 'manual'); continue; }
    // 同一編號有多過一個紀錄（下一個對外動作每站一個）時，取這件輸入寫過的那個
    const pool = rows(state).find(row => row[0] === kind)[1].filter(r => r && idOf(kind, r) === effect.targetId);
    const record = pool.find(r => list(r.history).some(h => ownSource(h, inputId, opIds))) || pool[0];
    if (!record) { fail(kind, effect.targetId, '', 'missing'); continue; }
    const history = list(record.history);
    if (history.some(h => ownSource(h, inputId, opIds))) continue;
    const title = titleOf(state, kind, record, today);
    const generated = generatedEffect(effect, inputId, kind);
    const processedAt = Date.parse(inputOf(state, inputId)?.processedAt || '');
    const changed = history.some(h => h && !ownSource(h, inputId, opIds) && (generated || Number.isFinite(processedAt) && Date.parse(h.at) > processedAt));
    const status = ({ todo: 'cancelled', actor: 'inactive', misc: 'dismissed' })[kind];
    if (effect.how === 'add' && generated && status && !changed && candidates.has(effect.targetId)) addChange(kind, effect.targetId, { status }, extras(kind, record, 'status', status, history, 0), undefined, record);
    else fail(kind, effect.targetId, title, 'manual');
  }
  // 較新單撤回後，先前被收起的舊行仍不會恢復，逐題提示。
  const ownSheets = new Set(list(packs).filter(pack => pack?.sheet?.inputId === inputId).map(pack => pack.id));
  const seenClosed = new Set();
  for (const pack of list(packs)) {
    if (!pack || ownSheets.has(pack.id)) continue;
    for (const q of list(pack.questions)) {
      const closedByOwn = q?.closed?.reasonKey === 'newerSheet' && ownSheets.has(q.closed.by?.packId);
      const linkedInput = inputOf(state, pack.sheet?.inputId);
      const answer = (pack.answers?.answers || pack.answers || {})[q?.id];
      const holder = list(packs).find(p => p?.id === q?.row?.candidate);
      const elsewhereOnOwn = q?.row?.op === 'elsewhere' && ownSheets.has(q.row.candidate)
        && (linkedInput?.sheetApplied?.[pack.id] || []).includes(q.id)
        && (!q.factKey || !!findSheetHolder(q, holder)) && linkedInput?.status !== 'withdrawn'
        && (answer?.choice || answer?.value) !== 'skip' && !list(linkedInput?.sheetSkipped?.[pack.id]).includes(q.id)
        && !list(linkedInput?.effects).some(e => e?.packId === pack.id && e.rowId === q.id && e.how !== 'elsewhere');
      if (!closedByOwn && !elsewhereOnOwn) continue;
      const key = JSON.stringify([pack.id, q.id]);
      if (seenClosed.has(key)) continue;
      seenClosed.add(key);
      const title = [q.row?.targetTitle, q.ask, q.about].find(value => typeof value === 'string' && value.trim()) || '';
      affected.push({ kind: publicKind(effectKind(q.row?.kind) || 'misc'), id: q.row?.target || q.id, title, why: 'manual', detail: '', detailKey: 'f03NewerClosed', detailVars: { title } });
    }
  }
  for (const pack of list(packs)) {
    if (!pack || !(pack.sheet?.inputId === inputId || pack.realEvent?.inputId === inputId || (pack.request?.noteId && 'in-' + pack.request.noteId === inputId))) continue;
    const answers = pack.answers?.answers || pack.answers || {};
    const qids = list(pack.questions).filter(q => q?.id && !q.closed && !(Object.hasOwn(answers, q.id) && answers[q.id] != null)).map(q => q.id);
    if (qids.length) closeQuestions.push({ packId: pack.id, qids });
  }
  return { changes, moneyVoid, closeQuestions, affected };
}

export function redatePlan(state, inputId, newDate, { today, t, dateAssumed = false } = {}) {
  if (!dateAssumed && !isDay(newDate)) { const error = new Error('DATE_INVALID'); error.code = 'DATE_INVALID'; throw error; }
  const affected = [], input = inputOf(state, inputId), opIds = correctionOpIds(state, inputId);
  const originalDate = list(input?.corrections).find(c => c?.how === 'date' && isDay(c.from))?.from || input?.eventDate;
  const multi = nextActionRecords(state || {}).length > 1;
  for (const [kind, records] of rows(state)) for (const record of records) {
    if (!record) continue;
    const id = idOf(kind, record), history = list(record.history), groups = new Map();
    history.forEach((entry, index) => {
      if (!ownSource(entry, inputId, opIds) || !valueHistory(entry)) return;
      const latest = [...history.slice(index + 1)].reverse().find(h => h?.how === 'redate' && h.redateOf === inputId && h.dateFor === entry.field);
      const currentDate = latest ? latest.to : entry.basisDate;
      if (!originalDate || (currentDate !== originalDate && currentDate !== input?.eventDate)) return;
      if (!groups.has(entry.field)) groups.set(entry.field, []);
      groups.get(entry.field).push({ entry, index });
    });
    for (const group of groups.values()) {
      const first = group[0], last = group.at(-1), field = first.entry.field;
      const prior = [...history.slice(0, first.index)].reverse().find(h => valueHistory(h) && h.field === field);
      const beforeDate = prior?.basisDate;
      const latest = [...history.slice(last.index + 1)].reverse().find(h => h?.how === 'redate' && h.redateOf === inputId && h.dateFor === field);
      const currentDate = input?.eventDate || (latest ? latest.to : last.entry.basisDate);
      const later = history.slice(last.index + 1).some(h => h && !ownSource(h, inputId, opIds));
      let why = '';
      if (later) why = 'manual';
      else if (dateAssumed) { if (prior && !ownSource(prior, inputId, opIds)) why = 'manual'; }
      else if (input?.dateAssumed === true) why = prior ? 'manual' : '';
      else if (!prior || !isDay(beforeDate) || prior.basisAssumed === true || !isDay(currentDate) || !latest && first.entry.basisAssumed === true) why = 'manual';
      else {
        const compare = date => compareByDate({ basisDate: date, basisAssumed: false, hasCurrent: true, currentDate: beforeDate, currentAssumed: false }).result;
        const oldResult = compare(currentDate), newResult = compare(newDate);
        if (oldResult !== newResult) why = newResult === 'olderDiffers' ? 'older' : 'manual';
      }
      if (!why) continue;
      const row = { kind: publicKind(kind), id, ...(kind === 'nextAction' && multi ? { station: record.milestoneId || '' } : {}), title: titleOf(state, kind, record, today), why, detail: '', ...(why === 'older' && !group.some(x => x.entry.actorId !== undefined) ? choice(state, kind, id, record, history, first, last, today) : {}) };
      const at = affected.findIndex(x => x.kind === row.kind && x.id === row.id && x.station === row.station);
      if (at < 0) affected.push(row); else if (row.why === 'older' && affected[at].why !== 'older') affected[at] = row;

    }
  }
  return { affected };
}
