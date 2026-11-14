import { createRequire } from 'node:module';
import { toItem } from './item-ops.mjs';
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
  ['nextAction', state?.company?.nextExternalAction ? [state.company.nextExternalAction] : []],
  ['actor', list(state?.company?.actors)], ['misc', list(state?.misc)]
];
const idOf = (kind, record) => kind === 'nextAction' ? 'next-action' : record.id;
const publicKind = kind => ({ todo: 'task', misc: 'other' })[kind] || kind;
const effectKind = kind => ({ task: 'todo', todo: 'todo', milestone: 'milestone', assumption: 'assumption', actor: 'actor', term: 'term', nextAction: 'nextAction', other: 'misc', misc: 'misc', followUp: 'todo' })[kind];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameField = (_kind, a, b) => a.field === b.field;
const writingEffect = e => e?.targetId && !['skip', 'elsewhere', 'resent', 'awaitingFounder', 'timeline'].includes(e.how) && e.targetKind !== 'dated';
const moneyEffect = e => e.targetKind === 'money' && ['add', 'accept'].includes(e.how);
const autoFields = { todo: ['dueAt', 'title', 'status', 'milestoneId'], nextAction: ['text', 'date', 'pendingUpdate', 'cancelledAt'], assumption: ['grade'] };
const copy = value => value === undefined ? undefined : structuredClone(value);
const titleOf = (state, kind, record, today) => toItem(kind, record, state, today)?.title || '';
const valueHistory = h => applied(h) && h.field && ['update', 'correct', 'status', 'restore'].includes(h.how);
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
  return { before: copy(before), wrote: copy(wrote), now: copy(current), restoreOp: { op, target, value } };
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

export function withdrawPlan(state, inputId, { opId, today, now, packs = [], t } = {}) {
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
  const invalidMilestone = (field, value) => field === 'milestoneId' && value && list(state?.milestones).some(m => m.id === value && (m.archivedAt || m.pathStatus === 'retired' || ['stopped', 'retired'].includes(m.state)));
  const affectedKeys = new Set();
  const fail = (kind, id, title, why, field = '', extra = {}) => {
    const key = JSON.stringify([kind, id, why, field]);
    if (affectedKeys.has(key)) return;
    affectedKeys.add(key);
    affected.push({ kind: publicKind(kind), id, title, why, detail: '', ...extra });
  };
  // The shell must apply after on both applied and reinforced results.
  const addChange = (kind, id, field, value, entry, after) => changes.push({ kind, id, how: 'restore', set: { [field]: copy(value) }, source: { kind: 'op', id: opId }, by: 'founder', confirmed: true, basisDate: today, basisAssumed: false, ...(after && (Object.keys(after.set).length || after.unset.length) ? { after } : {}) });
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
    const ownWrites = history.filter(h => ownSource(h, inputId, opIds) && applied(h) && (h.voice === true || h.how !== 'reinforce'));
    const voiceOnly = kind === 'assumption' && ownWrites.length > 0 && ownWrites.every(h => h.field === 'grade' && h.actorId != null);
    const voiceDetail = voiceOnly ? { detailKey: 'f03VoiceKept' } : {};
    for (const h of history) if (ownSource(h, inputId, opIds) && h.voice === true) fail(kind, id, title, 'manual', h.field || '', voiceDetail);
    const own = history.map((entry, index) => ({ entry, index })).filter(x => ownSource(x.entry, inputId, opIds) && applied(x.entry) && !x.entry.voice && x.entry.how !== 'reinforce');
    const added = own.find(x => x.entry.how === 'add');
    const generated = !added && effects.some(e => effectKind(e.targetKind) === kind && e.targetId === id && generatedEffect(e, inputId, kind));
    if (generated && own.length) {
      const changed = history.some(h => h && h.how !== 'redate' && !ownSource(h, inputId, opIds));
      const status = ({ todo: 'cancelled', actor: 'inactive', misc: 'dismissed' })[kind];
      if (changed || !candidates.has(id)) fail(kind, id, title, 'manual');
      else addChange(kind, id, 'status', status, null, extras(kind, record, 'status', status, history, 0));
      continue;
    }
    if (added) {
      const changed = history.slice(added.index + 1).some(h => h && h.how !== 'redate' && !ownSource(h, inputId, opIds));
      const status = ({ todo: 'cancelled', actor: 'inactive', misc: 'dismissed' })[kind];
      if (changed || !status || !candidates.has(id)) fail(kind, id, title, 'manual');
      else addChange(kind, id, 'status', status, null, extras(kind, record, 'status', status, history, added.index));
      continue;
    }
    const groups = new Map();
    for (const x of own) {
      if (!['update', 'correct', 'status', 'restore'].includes(x.entry.how) || !x.entry.field) { fail(kind, id, title, 'manual'); continue; }
      const key = x.entry.field;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    }
    for (const group of groups.values()) {
      const first = group[0], last = group.at(-1), field = last.entry.field;
      if (last.entry.how === 'restore') {
        // 已還原後，仍須識別其他來源對同一欄的後續更改。
        const changedAfterRestore = history.slice(last.index + 1).some(h => (valueHistory(h) || h?.voice === true) && !ownSource(h, inputId, opIds) && sameField(kind, h, last.entry));
        if (changedAfterRestore || !same(record[field], last.entry.to)) fail(kind, id, title, 'changed', field, group.some(x => x.entry.actorId !== undefined) ? {} : choice(state, kind, id, record, history, first, last, today));
        continue;
      }
      const later = history.slice(first.index + 1).some(h => (valueHistory(h) || h?.voice === true) && !ownSource(h, inputId, opIds) && sameField(kind, h, last.entry));
      const lastOwnIndex = history.findLastIndex(h => ownSource(h, inputId, opIds));
      const laterAny = history.slice(lastOwnIndex + 1).some(Boolean);
      const grade = kind === 'assumption' && field === 'grade';
      const value = grade ? (Object.hasOwn(first.entry, 'recordFrom') ? first.entry.recordFrom : !first.entry.actorId ? first.entry.from : undefined) : first.entry.from;
      // The legacy shell can clear cancelledAt without history when setting basisFrom.
      const uncertainCancellation = kind === 'nextAction' && record.basisFrom === inputId && !group.some(x => x.entry.sideFrom && typeof x.entry.sideFrom === 'object');
      const manual = !autoFields[kind]?.includes(field) || group.some(x => x.entry.actorId !== undefined) || uncertainCancellation || laterAny || invalidMilestone(field, value);
      if (later || !same(record[field], last.entry.to)) fail(kind, id, title, 'changed', field, group.some(x => x.entry.actorId !== undefined) ? {} : choice(state, kind, id, record, history, first, last, today));
      else if (manual) fail(kind, id, title, 'manual', field, voiceDetail);
      else {
        const after = extras(kind, record, field, value, history, first.index);
        for (const [key, original] of Object.entries(first.entry.sideFrom || {})) {
          after.unset = after.unset.filter(item => item !== key);
          if (original === null) { delete after.set[key]; after.unset.push(key); }
          else after.set[key] = copy(original);
        }
        if (value == null) after.unset.push(field);
        addChange(kind, id, field, value === undefined ? null : value, last.entry, after);
      }
    }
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
    const record = rows(state).find(row => row[0] === kind)[1].find(r => r && idOf(kind, r) === effect.targetId);
    if (!record) { fail(kind, effect.targetId, '', 'missing'); continue; }
    const history = list(record.history);
    if (history.some(h => ownSource(h, inputId, opIds))) continue;
    const title = titleOf(state, kind, record, today);
    const generated = generatedEffect(effect, inputId, kind);
    const processedAt = Date.parse(inputOf(state, inputId)?.processedAt || '');
    const changed = history.some(h => h && !ownSource(h, inputId, opIds) && (generated || Number.isFinite(processedAt) && Date.parse(h.at) > processedAt));
    const status = ({ todo: 'cancelled', actor: 'inactive', misc: 'dismissed' })[kind];
    if (effect.how === 'add' && generated && status && !changed && candidates.has(effect.targetId)) addChange(kind, effect.targetId, 'status', status, null, extras(kind, record, 'status', status, history, 0));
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
      if (why) affected.push({ kind: publicKind(kind), id, title: titleOf(state, kind, record, today), why, detail: '', ...(why === 'older' && !group.some(x => x.entry.actorId !== undefined) ? choice(state, kind, id, record, history, first, last, today) : {}) });

    }
  }
  return { affected };
}
