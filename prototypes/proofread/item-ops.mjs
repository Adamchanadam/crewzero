// 事項共用函數均為純函數，不讀檔、不讀時鐘，也不使用隨機數。
// 時間與編號由呼叫者提供。
import { createRequire } from 'node:module';
import { compareByDate, recordBasis } from './ledger-ops.mjs';
import { voicesFor, emptyActorVoice } from './evidence-ops.mjs';
const { isDay, realDay, addDays, unifiedStatus, FLAGS } = createRequire(import.meta.url)('./schema.js');

export function appendEvent(state, event, { now, id, setting = false } = {}) {
  const invalid = () => { const e = new Error('事件資料不正確'); e.code = 'EVENT_INVALID'; throw e; };
  const nonempty = v => typeof v === 'string' && v.length > 0;
  const strings = v => Array.isArray(v) && v.every(x => typeof x === 'string');
  if (!state || typeof state !== 'object' || !event || typeof event !== 'object' || !nonempty(id) || !nonempty(now)) invalid();
  const events = state.events == null ? [] : state.events;
  if (!Array.isArray(events) || events.some(e => e && e.id === id)) invalid();
  const relatedIds = event.relatedIds === undefined ? [] : event.relatedIds;
  if (!nonempty(event.actor) || !nonempty(event.type) || !nonempty(event.title) || !strings(relatedIds)) invalid();
  if (event.basisDate !== undefined && !isDay(event.basisDate) || event.basisAssumed !== undefined && typeof event.basisAssumed !== 'boolean' || event.actorIds !== undefined && !strings(event.actorIds)) invalid();
  if (event.source !== undefined && (!event.source || typeof event.source !== 'object' || !['input','pack','op','overview','run','system'].includes(event.source.kind) || !Object.prototype.hasOwnProperty.call(event.source, 'id'))) invalid();
  if (event.source && ['op','run'].includes(event.source.kind) && !relatedIds.length && setting !== true) { const e = new Error('操作或執行事件必須關聯事項'); e.code = 'EVENT_NO_RELATED'; throw e; }
  const entry = { ...event, id, at: typeof event.at === 'string' ? event.at : now, relatedIds };
  return { ...state, events: [...events, entry] };
}
// 里程碑不活躍（已封存、已撤回或待處理）：全產品只此一處定義（J3 單元 B，2026-12-12）
export const milestoneInactive = m => !!m && (!!m.archivedAt || m.pathStatus === 'retired' || !!m.pendingReview);
// 里程碑由完成退回時，同一條線緊接的下一個已確認里程碑若因它完成而自動進行中（沒有確認並行），退回未開始。
// 業務路徑「未完成」及撤回時還原里程碑共用（J5 單元 B，2026-12-13）；直接改 milestones 內的紀錄，回傳被退回的里程碑或 null。
export function demoteNextMilestone(milestones, target, { at, source, untouchedSince } = {}) {
  const next = (Array.isArray(milestones) ? milestones : []).filter(m => m && (m.lineId || 'main') === (target.lineId || 'main') && (m.order || 0) > (target.order || 0) && m.pathStatus === 'confirmed' && m.state !== 'done' && !m.archivedAt && !m.pendingReview).sort((a, b) => (a.order || 0) - (b.order || 0))[0];
  if (!['active', 'waiting', 'blocked'].includes(next?.state) || next.parallelConfirmedAt) return null;
  if (untouchedSince && (next.history || []).some(h => h && h.how !== 'reinforce' && String(h.at || '') > untouchedSince)) return { kept: next };
  const previousState = next.state;
  next.state = 'not_started';
  next.history = [...(next.history || []), { at, by: 'system', how: 'state', field: 'state', from: previousState, to: 'not_started', source }];
  return next;
}

export function parentOf(record, milestones) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) return 'ops';
  const id = record && record.milestoneId;
  return typeof id === 'string' && id && id !== 'ops' && Array.isArray(milestones) && milestones.some(m => m && m.id === id) ? id : 'ops';
}
export function isActorId(id, actors) {
  return typeof id === 'string' && id.length > 0 && Array.isArray(actors) && actors.some(a => a && a.id === id);
}

const kinds = ['todo', 'milestone', 'assumption', 'actor', 'nextAction', 'misc'];
const list = x => Array.isArray(x) ? x : [];
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const empty = x => x == null || x === '' || Array.isArray(x) && !x.length;
const clone = x => x === undefined ? x : structuredClone(x);
// 與 fact-ops.mjs 的 clean 使用同一正規式。
const clean = x => String(x == null ? '' : x).normalize('NFKC').replace(/[\s　，、。．,.:：;；!?！？「」『』（）()\[\]{}<>〈〉《》\-—–_…·]/g, '').toLowerCase();
const sorted = x => Array.isArray(x) ? x.map(sorted) : object(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x;

export function sameValue(kind, field, a, b) {
  if (empty(a) && empty(b)) return true;
  if (isDay(a) && isDay(b)) return a === b;
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (typeof a === 'string') return clean(a) === clean(b);
  if (Array.isArray(a)) {
    const key = v => typeof v === 'string' ? clean(v) : JSON.stringify(sorted(v));
    const as = new Set(a.map(key)), bs = new Set(b.map(key));
    return a.length === b.length && as.size === bs.size && [...as].every(x => bs.has(x));
  }
  if (object(a) && object(b)) return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  return a === b;
}

const records = (s, k) => k === 'todo' ? list(s.tasks) : k === 'milestone' ? list(s.milestones) : k === 'misc' ? list(s.misc) : list((s.company || {})[k === 'actor' ? 'actors' : 'assumptions']);
const getRecord = (s, k, id) => k === 'nextAction' ? (s.company || {}).nextExternalAction || {} : records(s, k).find(r => r && r.id === id);
function putRecord(s, k, r, adding, id = r.id) {
  if (k === 'nextAction') return { ...s, company: { ...s.company, nextExternalAction: r } };
  const key = k === 'todo' ? 'tasks' : k === 'milestone' ? 'milestones' : k === 'misc' ? 'misc' : k === 'actor' ? 'actors' : 'assumptions';
  const rows = records(s, k), index = rows.findIndex(x => x && x.id === id), next = adding ? [...rows, r] : rows.map((x, i) => i === index ? r : x);
  return ['actor', 'assumption'].includes(k) ? { ...s, company: { ...s.company, [key]: next } } : { ...s, [key]: next };
}
function fallback(s, kind, record, field) {
  if (kind === 'todo' || kind === 'assumption' || kind === 'nextAction') {
    const b = recordBasis(s, { kind: kind === 'todo' ? 'task' : kind, id: record.id });
    return { date: b.date, assumed: b.assumed };
  }
  const date = kind === 'milestone' ? (field === 'state' || field === undefined ? String(record.doneAt || '').slice(0, 10) : '') : kind === 'actor' ? (field === 'role' ? record.roleBasisDate : String(record.addedAt || '').slice(0, 10)) : record.basisDate;
  return { date: realDay(date), assumed: kind === 'misc' && record.basisAssumed === true };
}
const historyOf = r => list(r.history);
const sameSource = (h, c, how) => h && h.how === how && h.source && h.source.kind === c.source.kind && h.source.id === c.source.id && (h.actorId || '') === (c.actorId || '');
const error = (code, message) => { const e = new Error(message); e.code = code; throw e; };

export function applyChange(state, change, { now, makeId, newestDate, side } = {}) {
  if (change?.voiceOnly === true && change.kind !== 'assumption') error('CHANGE_INVALID', '改動內容不正確');
  if (!change || !kinds.includes(change.kind)) error('KIND_NOT_SUPPORTED', '不支援這類事項');
  const c = change, { kind, id, how } = c;
  if (!object(state) || typeof id !== 'string' || !id || kind === 'nextAction' && id !== 'next-action' || !['add','update','reinforce','correct','status','merge','restore'].includes(how) || !object(c.source) || !['input','pack','op','overview','run','system'].includes(c.source.kind) || typeof c.source.id !== 'string' || !['founder','zero','system'].includes(c.by) || c.basisDate != null && c.basisDate !== '' && !isDay(c.basisDate) || c.basisAssumed !== undefined && typeof c.basisAssumed !== 'boolean' || typeof now !== 'string' || !now || c.against !== undefined && typeof c.against !== 'boolean') error('CHANGE_INVALID', '改動資料不正確');
  if (how === 'add' && (kind === 'nextAction' || !object(c.record) || c.record.id !== id) || how === 'reinforce' && c.set !== undefined && c.voiceOnly !== true || !['add','reinforce'].includes(how) && (!object(c.set) || !Object.keys(c.set).length)) error('CHANGE_INVALID', '改動內容不正確');
  if (object(c.set) && ['id','history','createdAt'].some(field => Object.hasOwn(c.set, field))) error('CHANGE_INVALID', '不可改動固定欄位');
  if (c.against === true && (kind !== 'assumption' || how === 'add' || !object(c.set) || Object.keys(c.set).length !== 1 || !Object.hasOwn(c.set, 'grade'))) error('CHANGE_INVALID', '改動內容不正確');
  if (c.voiceOnly !== undefined && typeof c.voiceOnly !== 'boolean' || c.voiceOnly === true && (kind !== 'assumption' || how === 'add' || !object(c.set) || Object.keys(c.set).length !== 1 || !Object.hasOwn(c.set, 'grade') || typeof c.actorId !== 'string' || c.against !== undefined)) error('CHANGE_INVALID', '改動內容不正確');
  if (side !== undefined && (!object(side) || Object.keys(side).some(field => field === 'id' || field === 'history' || Object.hasOwn(c.set || {}, field)))) error('CHANGE_INVALID', '旁欄資料不正確');
  const sideValues = side === undefined ? null : Object.fromEntries(Object.entries(side).map(([key, value]) => [key, value === undefined ? null : clone(value)]));
  const sideFrom = record => Object.fromEntries(Object.keys(side || {}).map(key => [key, Object.hasOwn(record || {}, key) ? clone(record[key]) : null]));
  const writeSide = record => { for (const [key, value] of Object.entries(side || {})) { if (value === undefined) delete record[key]; else record[key] = clone(value); } };
  const basisDate = c.basisDate || '', basisAssumed = c.basisAssumed === undefined ? !basisDate : c.basisAssumed;
  const base = { at: now, by: c.by, how, basisDate, basisAssumed, source: clone(c.source), ...(how === 'restore' && typeof c.restoreOf === 'string' && c.restoreOf ? { restoreOf: c.restoreOf } : {}), ...(c.actorId !== undefined ? { actorId: c.actorId } : {}), ...(c.outcome !== undefined ? { outcome: clone(c.outcome) } : {}) };
  const old = getRecord(state, kind, id);
  if (how === 'add') {
    if (old) {
      if (historyOf(old).some(h => sameSource(h, c, 'add'))) return { state, result: 'duplicate', fields: {} };
      error('ID_TAKEN', '事項編號已使用');
    }
    const r = { ...clone(c.record), createdAt: c.record.createdAt || now, history: [...historyOf(c.record), base] };
    if (sideValues) { base.side = sideValues; base.sideFrom = sideFrom(null); writeSide(r); }
    if (kind === 'todo') r.updatedAt = now;
    return { state: putRecord(state, kind, r, true), result: 'applied', fields: {} };
  }
  if (!old) error('CHANGE_INVALID', '找不到事項');
  const history = historyOf(old);
  if (c.voiceOnly === true) {
    const value = c.set.grade;
    if (history.some(h => h && h.voice === true && h.field === 'grade' && h.source?.kind === c.source.kind && h.source?.id === c.source.id && h.actorId === c.actorId && JSON.stringify(h.grade) === JSON.stringify(value))) return { state, result: 'duplicate', fields: { grade: 'duplicate' } };
    const actorId = voicesFor({ history: [{ actorId: c.actorId, grade: 'guess' }] }, state)[0].actorId;
    const previousVoice = voicesFor(old, state).find(voice => voice.actorId === actorId);
    const older = previousVoice && compareByDate({ basisDate, basisAssumed, hasCurrent: true, currentDate: previousVoice.basisDate, currentAssumed: previousVoice.basisAssumed }).result === 'olderDiffers';
    const entry = { ...base, field: 'grade', from: previousVoice ? clone(previousVoice.grade) : null, recordFrom: old.grade === undefined ? null : clone(old.grade), to: clone(value), grade: clone(value), voice: true, ...(older ? { stale: true } : {}) };
    return { state: putRecord(state, kind, { ...old, history: [...history, entry] }, false, id), result: older ? 'staleOnly' : 'reinforced', fields: { grade: older ? 'staleOnly' : 'reinforced' } };
  }
  if (c.against === true) {
    const value = c.set.grade;
    if (history.some(h => h && h.against === true && h.field === 'grade' && h.source?.kind === c.source.kind && h.source?.id === c.source.id && (h.actorId || '') === (c.actorId || '') && JSON.stringify(h.grade) === JSON.stringify(value))) return { state, result: 'duplicate', fields: { grade: 'duplicate' } };
    const entry = { ...base, field: 'grade', from: old.grade === undefined ? null : clone(old.grade), recordFrom: old.grade === undefined ? null : clone(old.grade), to: clone(value), grade: clone(value), against: true };
    return { state: putRecord(state, kind, { ...old, history: [...history, entry] }, false, id), result: 'staleOnly', fields: { grade: 'against' } };
  }
  if (how === 'reinforce') {
    if (history.some(h => sameSource(h, c, 'reinforce'))) return { state, result: 'duplicate', fields: {} };
    const r = { ...old, history: [...history, base], ...(kind === 'todo' ? { updatedAt: now } : {}) };
    return { state: putRecord(state, kind, r, false, id), result: 'reinforced', fields: {} };
  }
  const fields = {}, reasons = {}, currentValues = new Map();
  // J5 單元 C：撤回或改類型還原某件輸入寫的值時，還原紀錄記下 restoreOf，依據日期沿用被還原之前的紀錄；
  // 判重複時，同一件輸入同一欄其後已被還原的寫入不算——它按新類型再寫同一個值要真的寫入
  const restoreOf = how === 'restore' && typeof c.restoreOf === 'string' && c.restoreOf ? c.restoreOf : '';
  const restoredLater = (index, field) => history.slice(index + 1).some(r => r?.how === 'restore' && r.field === field && r.restoreOf && r.restoreOf === c.source.id);
  const basisBefore = {};
  for (const [field, value] of Object.entries(c.set)) {
    const gradeByActor = kind === 'assumption' && field === 'grade';
    const finalActor = actorId => voicesFor({ history: [{ actorId, grade: 'guess' }] }, state)[0].actorId;
    const actorId = gradeByActor ? finalActor(c.actorId || '') : '';
    const relevant = history.filter(h => h && h.field === field && !h.stale && !h.voice && (!gradeByActor || actorId || !h.against) && (kind !== 'assumption' || (gradeByActor ? finalActor(h.actorId || '') === actorId : (h.actorId || '') === (c.actorId || ''))));
    const prev = relevant.at(-1);
    const current = gradeByActor && !actorId ? emptyActorVoice(old, state)?.grade : kind === 'assumption' ? (prev ? prev.to : c.actorId ? undefined : old[field]) : old[field];
    currentValues.set(field, current);
    if (restoreOf) {
      const touching = history.filter(h => h && !h.stale && !h.voice && (h.field === field || h.side && typeof h.side === 'object' && Object.hasOwn(h.side, field)) && (kind !== 'assumption' || field !== 'grade' || !h.actorId));
      const firstOwn = touching.findIndex(h => h.source?.kind === 'input' && h.source.id === restoreOf);
      const before = firstOwn > 0 ? touching[firstOwn - 1] : null;
      basisBefore[field] = before ? { date: before.basisDate || '', assumed: before.basisAssumed === true } : (({ date, assumed }) => ({ date: date || '', assumed: assumed === true || !date }))(fallback(state, kind, old, field));
    }
    if (history.some((h, i) => sameSource(h, c, how) && h.field === field && JSON.stringify(h.to) === JSON.stringify(value) && !(c.source.kind === 'input' && restoredLater(i, field)))) fields[field] = 'duplicate';
    // 還原要一字不差（J5 單元 A）：近似文字（例如只差標點）不算已是原值
    else if (how === 'restore' ? JSON.stringify(current ?? null) === JSON.stringify(value ?? null) : sameValue(kind, field, current, value)) fields[field] = 'reinforced';
    else if (how === 'correct' || how === 'restore') fields[field] = 'applied';
    else {
      const b = prev ? { date: prev.basisDate, assumed: prev.basisAssumed } : fallback(state, kind, old, field);
      const comparison = compareByDate({ basisDate, basisAssumed, hasCurrent: !empty(current), currentDate: b.date, currentAssumed: b.assumed, newestDate }).result;
      fields[field] = ({ newer:'applied', olderDiffers:'staleOnly', sameDay:'needsFounder', unknown:'needsFounder', olderMissing:'needsFounder' })[comparison];
      if (fields[field] === 'needsFounder') { reasons[field] = comparison === 'unknown' ? 'assumed' : comparison; if (c.confirmed === true) fields[field] = 'applied'; }
    }
  }
  const blocked = Object.keys(fields).find(f => fields[f] === 'needsFounder');
  if (blocked) return { state, result: 'needsFounder', why: reasons[blocked], fields };
  const next = { ...old }, entries = [];
  for (const [field, result] of Object.entries(fields)) if (result === 'applied' || result === 'staleOnly' || restoreOf && result === 'reinforced') {
    const value = c.set[field];
    const previous = currentValues.get(field);
    const h = { ...base, field, from: previous === undefined ? null : clone(previous), to: clone(value), ...(result === 'staleOnly' ? { stale: true } : {}), ...(restoreOf ? { basisDate: basisBefore[field].date, basisAssumed: basisBefore[field].assumed } : {}) };
    if (kind === 'assumption' && field === 'grade') { h.grade = clone(value); h.recordFrom = old.grade === undefined ? null : clone(old.grade); if (c.against === true) h.against = true; }
    entries.push(h); if (result === 'applied' || result === 'reinforced') next[field] = clone(value);
  }
  if (Object.values(fields).includes('reinforced') && !history.some(h => sameSource(h, c, 'reinforce'))) entries.push({ ...base, how: 'reinforce' });
  const result = ['applied','staleOnly','reinforced','duplicate'].find(x => Object.values(fields).includes(x));
  if (!entries.length) return { state, result: result === 'reinforced' ? 'duplicate' : result, fields };
  if (result === 'applied' && sideValues) { const entry = entries.find(h => !h.stale && fields[h.field] === 'applied'); entry.side = sideValues; entry.sideFrom = sideFrom(old); writeSide(next); }
  next.history = [...history, ...entries]; if (kind === 'todo') next.updatedAt = now;
  return { state: putRecord(state, kind, next, false, id), result, fields };
}

export function toItem(kind, record, state = {}, today) {
  if (!kinds.includes(kind) || !object(record)) return null;
  const history = historyOf(record), milestones = list(state.milestones);
  const target = kind === 'milestone' && Object.prototype.hasOwnProperty.call(state.targetOverride || {}, record.id) ? state.targetOverride[record.id] : record.targetDate;
  const status = unifiedStatus(kind, kind === 'milestone' ? { ...record, targetDate: target } : record, today);
  const h = [...history].reverse().find(x => x && (x.field || x.how === 'add' || x.how === 'update' && x.basisDate) && !x.stale && !x.voice && !(x.how === 'correct' && ['milestoneId', 'pendingUpdate', 'basisFrom', 'basisAssumed'].includes(x.field)) && !(kind === 'assumption' && x.against));
  const b = h ? { date: realDay(h.basisDate), assumed: h.basisAssumed === true } : fallback(state, kind, record);
  const basisDate = b.date || '', basisAssumed = !basisDate || b.assumed === true;
  const parent = ['todo','nextAction'].includes(kind) ? parentOf(record, milestones) : kind === 'assumption' ? list(record.milestoneIds).find(id => milestones.some(m => m && m.id === id)) || 'ops' : null;
  const flagSet = new Set(status.flags);
  if (['todo','nextAction'].includes(kind) && record.milestoneId !== 'ops' && parent === 'ops') flagSet.add('unassigned');
  if (basisAssumed) flagSet.add('dateAssumed');
  const actorIds = kind === 'actor' ? [] : [...new Set([...list(record.actorIds), record.prospectId, record.counterpartId, ...list(record.counterpartIds), ...list(record.doneCounterpartIds), record.waitFor?.actorId].filter(x => typeof x === 'string' && x))];
  const sources = [], seen = new Set();
  const addSource = (source, basis, at, how) => {
    if (!source || typeof source.kind !== 'string' || typeof source.id !== 'string') return;
    const key = JSON.stringify([source.kind, source.id]); if (seen.has(key)) return;
    seen.add(key); sources.push({ kind: source.kind, id: source.id, basisDate: basis || '', at: at || '', how: how || '' });
  };
  for (const entry of history) if (entry) addSource(entry.source, entry.basisDate, entry.at, entry.how);
  for (const id of [record.fromInput, record.basisFrom, kind === 'assumption' && record.sourceId, kind === 'milestone' && record.doneInputId, kind === 'misc' && record.source]) if (typeof id === 'string' && id) addSource({ kind: id.startsWith('in-') ? 'input' : id.startsWith('ask-') ? 'pack' : 'system', id }, '', '', 'legacy');
  const item = { id: kind === 'nextAction' ? 'next-action' : record.id, kind, title: record[({ todo:'title', milestone:'short', assumption:'text', nextAction:'text', actor:'name', misc:'text' })[kind]] || '', status: status.status, flags: FLAGS.map(f => f.key).filter(f => flagSet.has(f)), actorIds, dueAt: (kind === 'todo' ? record.dueAt : kind === 'nextAction' ? record.date : kind === 'milestone' ? target : '') || '', basisDate, basisAssumed, sources, parent, createdAt: record.createdAt || history[0]?.at || '', updatedAt: record.updatedAt || history.at(-1)?.at || '', history: clone(history) };
  if (kind === 'todo') { item.owner = record.owner || 'ai'; item.waitFor = clone(record.waitFor); }
  if (kind === 'milestone') { item.state = record.state; item.targetDate = target || ''; }
  if (kind === 'assumption') {
    item.grade = record.grade; item.milestoneIds = clone(list(record.milestoneIds));
    item.evidence = voicesFor(record, state).map(({ actorId, grade, against, basisDate }) => ({ actorId, grade, against, basisDate }));
  }
  if (kind === 'nextAction') item.date = record.date || '';
  if (kind === 'actor') { item.role = record.role; item.actorKind = record.kind; item.org = record.org; }
  if (kind === 'misc') item.reason = record.reason;
  return item;
}

export function itemList(state, { today, forZero = false, actorId } = {}) {
  const s = state || {}, company = s.company || {}, all = [];
  for (const kind of ['milestone','todo','nextAction','assumption','actor','misc']) {
    const rows = kind === 'nextAction' ? (company.nextExternalAction && (company.nextExternalAction.text || company.nextExternalAction.cancelledAt) ? [company.nextExternalAction] : []) : records(s, kind);
    for (const record of rows) {
      const item = toItem(kind, record, s, today); if (!item) continue;
      if (actorId && !item.actorIds.includes(actorId) && !(kind === 'actor' && item.id === actorId)) continue;
      if (forZero) {
        if (item.status === 'cancelled' || item.flags.includes('pendingReview')) continue;
        const parent = ['todo','nextAction'].includes(kind) && list(s.milestones).find(m => m && m.id === item.parent);
        if (milestoneInactive(parent)) continue;
        const activity = String(record.updatedAt || record.doneAt || historyOf(record).at(-1)?.at || '').slice(0, 10);
        if (kind !== 'milestone' && item.status === 'done' && isDay(activity) && isDay(today) && activity < addDays(today, -14)) continue;
      }
      all.push(item);
    }
  }
  return all;
}

export function staleMisc(state, today, { days = 14 } = {}) {
  if (!isDay(today) || !Number.isFinite(days) || days < 0) return [];
  const end = Date.parse(today + 'T00:00:00Z');
  return list((state || {}).misc).filter(item => {
    const day = String(item?.createdAt || '').slice(0, 10);
    return item?.status === 'open' && !item.interviewPromptedAt && isDay(day) && (end - Date.parse(day + 'T00:00:00Z')) / 86400000 > days;
  }).map(item => ({ id: item.id, text: item.text, createdAt: item.createdAt, days: (end - Date.parse(String(item.createdAt).slice(0, 10) + 'T00:00:00Z')) / 86400000 }))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

export function activeDealActors(state) {
  const s = state || {}, active = new Set();
  for (const task of list(s.tasks)) {
    const item = toItem('todo', task, s);
    if (item && !['done','cancelled'].includes(item.status)) for (const id of item.actorIds) active.add(id);
  }
  return list((s.company || {}).actors).filter(a => a && a.status !== 'inactive' && !a.mergedInto && active.has(a.id)).map(a => a.id);
}

