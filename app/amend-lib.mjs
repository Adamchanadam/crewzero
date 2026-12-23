// 改答的能力及差額處理；時間、字句和外殼輔助函數均由呼叫者提供。
import { createRequire } from 'node:module';
import { addDays } from './pace-lib.mjs';
import { applyChange, nextActionRecordAt, nextActionStrict, putNextAt, promoteActions } from './item-ops.mjs';
import { writeNextAction } from './next-action-lib.mjs';
import { validateAskReply } from './ask-lib.mjs';
import { NAMES } from './ask-lib.mjs';
import { applyPeopleAnswer, applyActorOp, removeAlias, resolveActorId, nextActorId, norm } from './people-ops.mjs';
const { packTypeOf, isDay } = createRequire(import.meta.url)('./schema.js');
const supported = new Set(['results', 'none', 'held', 'tent']);
const excluded = new Set(['contact', 'next', 'next2', 'newDate', 'odDate', 'assume', 'watch']);
const questions = p => Array.isArray(p?.questions) ? p.questions : [];
const opt = (q, value) => (q.options || []).find(o => o.text === value);

export function amendCapability(pack, store, { demo } = {}) {
  const type = packTypeOf(pack), out = {};
  for (const q of questions(pack)) {
    if (!Object.hasOwn(store?.answers || {}, q.id) || store.answers[q.id] == null) continue;
    let why = q.row?.op === 'misc' ? 'type' : demo ? 'demo' : q.closed || q.revisedBy || q.supersededBy || q.replacedBy ? 'closed' : '';
    if (!why && type === 'event') why = 'event';
    else if (!why && type === 'interview') why = ['stale', 'overdue'].includes(q.bind) ? 'chain' : supported.has(q.bind) ? '' : excluded.has(q.bind) ? 'item' : 'type';
    else if (!why && type === 'peopleSync') why = 'item';
    else if (!why) why = 'type';
    out[q.id] = why ? { ok: false, why, ...(why === 'event' ? { inputId: pack.realEvent?.inputId } : {}) } : { ok: true };
  }
  return out;
}

export function checkAmend(pack, store, reply, { demo } = {}) {
  if (demo) return { ok: false, status: 409, error: 'demo' };
  const a = reply?.amend, rows = reply?.answers;
  const bad = () => ({ ok: false, status: 400, error: 'amend-invalid' });
  if (!a || typeof a !== 'object' || Array.isArray(a) || typeof a.qid !== 'string' || !a.qid || !Object.hasOwn(a, 'prev') || !Array.isArray(rows) || rows.length !== 1 || rows[0]?.id !== a.qid || typeof rows[0]?.value !== 'string') return bad();
  const q = questions(pack).find(x => x.id === a.qid), v = rows[0].value;
  if (!q || !v.trim() || q.kind === 'date' && !isDay(v) || q.kind === 'choice' && !opt(q, v) && (pack.actionConfirm || q.allowCustom === false || q.custom === false)) return bad();
  if (!validateAskReply({ ok: true, head: { kind: 'ask-answer', ref: pack.id }, machine: { ...reply, format: 'startup-os.ask-reply/0.1', pack: pack.id } }, pack, store).ok) return bad();
  const cap = amendCapability(pack, store, { demo })[a.qid];
  if (!cap) return bad();
  if (!cap.ok) return { ok: false, status: 400, error: 'amend-not-allowed', why: cap.why, ...(cap.inputId ? { inputId: cap.inputId } : {}) };
  if (JSON.stringify(a.prev) !== JSON.stringify(store.answers[a.qid].value)) return { ok: false, status: 409, error: 'amend-stale' };
  return { ok: true };
}

export function amendAnswer(state, pack, store, { qid, value, at, today, runId, t, reply = '', helpers = {}, role, teamType }) {
  const q = questions(pack).find(x => x.id === qid), old = store.answers[qid], from = old.value;
  const answer = { value, changed: true, at, reply, runId, amendedAt: at, ...(typeof role === 'string' && role.trim() ? { role } : {}), ...(typeof teamType === 'string' && teamType.length <= 20 ? { teamType } : {}), history: [...(old.history || []), { value: from, at: old.at, reply: old.reply, ...(old.runId ? { runId: old.runId } : {}), ...(old.role != null ? { role: old.role } : {}), ...(old.teamType != null ? { teamType: old.teamType } : {}) }] };
  const decision = { source: 'ask', amend: true, from, answer: value, packId: pack.id, qid, question: q.ask };
  let s = structuredClone(state); const affected = [], events = [], said = [];
  if (JSON.stringify(value) === JSON.stringify(from)) return { state: s, said: [t('amSame')], affected, answer, decision, events };
  const fail = (kind, id, title, why = 'changed', manual = false, reason = '') => affected.push({ kind, id: id || '', title: title || q.about || q.ask || '', why, detail: t(manual ? 'amzRevertManual' : reason || (why === 'missing' ? 'amzMissing' : 'amzLaterUpdate'), { title: title || q.about || q.ask || '', id: id || '' }) });
  const day = helpers.processedDay ? helpers.processedDay(old) : String(old.at || '').slice(0, 10);
  const runs = new Set([old.runId, ...(old.history || []).map(x => x.runId)].filter(Boolean));
  const belongs = x => x?.source?.kind === 'pack' && x.source.id === pack.id || x?.source?.kind === 'run' && runs.has(x.source.id);
  const actorList = () => s.company?.actors || [];
  const applyOp = (op, v, title) => { const r = applyActorOp(s, op, v); if (!r.ok) { fail('actor', v.id || v.from, title, r.error === 'notFound' ? 'missing' : 'changed'); return false; } s = r.state; return true; };
  const changedAfter = (h, field) => (h || []).some(x => (!field || x.field === field) && String(x.at || '').slice(0, 10) > day);
  if (packTypeOf(pack) === 'peopleSync') {
    const originalPeopleState = structuredClone(s);
    const a = opt(q, from)?.apply, b = opt(q, value)?.apply, add = (q.options || []).find(o => o.apply?.op === 'addActor')?.apply;
    const fix = (q.options || []).find(o => o.apply?.op === 'fixKind')?.apply;
    const name = add?.item?.name || q.about || '', id = nextActorId(pack.id, qid), person = actorList().find(x => x.id === id);
    const oldMode = a?.op === 'addActor' ? a.mode : a?.op === 'keep' ? 'skip' : a?.op === 'fixKind' ? 'fix' : a?.op === 'keepKind' ? 'keepKind' : 'custom';
    const newMode = b?.op === 'addActor' ? b.mode : b?.op === 'keep' ? 'skip' : b?.op === 'fixKind' ? 'fix' : b?.op === 'keepKind' ? 'keepKind' : 'custom';
    let proceed = true;
    if (oldMode === 'alias' && (newMode !== 'alias' || a.aliasOf !== b?.aliasOf)) {
      const r = removeAlias(s, { id: a.aliasOf, alias: name, at });
      if (!r.ok) { fail('actor', a.aliasOf, name, r.error === 'notFound' ? 'missing' : 'changed'); proceed = false; } else s = r.state;
    }
    if (oldMode === 'add' && ['add', 'alias', 'skip', 'custom'].includes(newMode)) {
      if (!person) { fail('actor', id, name, 'missing'); proceed = false; }
      else if (person.mergedInto || person.kind !== a.item?.actorKind || changedAfter(person.history, 'kind')) { fail('actor', id, name); proceed = false; }
      else if (newMode === 'add') { proceed = applyOp('actorKind', { id, kind: b.item.actorKind, role, teamType, at }, name); }
      else if (newMode === 'alias') { proceed = applyOp('actorMerge', { from: id, into: b.aliasOf }, name); }
      else {
        const used = (s.events || []).some(e => (e.actorIds || []).includes(id)) || (s.tasks || []).some(x => x.prospectId === id || x.owner === id || x.actorId === id || (x.actorIds || []).includes(id) || x.waitFor?.actorId === id) || actorList().some(x => x.id !== id && x.mergedInto === id) || helpers.hasMoneyRecord?.(id);
        if (used) { fail('actor', id, name, 'changed', false, 'amzActorUsed'); proceed = false; }
        else if (applyOp('actorStatus', { id, status: 'inactive' }, name)) { const target = actorList().find(x => x.id === id); target.history = [...(target.history || []), { at, runId, by: 'founder', how: 'amend', field: 'status', from: 'active', to: 'inactive' }]; } else proceed = false;
      }
    } else if (['fix', 'keepKind'].includes(oldMode) && ['fix', 'keepKind'].includes(newMode)) {
      const targetId = fix?.id, target = actorList().find(x => x.id === targetId), oldKind = a?.kind;
      if (!target) { fail('actor', targetId, name, 'missing'); proceed = false; }
      else if (target.mergedInto || oldKind && target.kind !== oldKind || changedAfter(target.history, 'kind')) { fail('actor', targetId, name); proceed = false; }
      else proceed = applyOp('actorKind', { id: targetId, kind: b.kind, role, teamType, at }, name);
    } else if (proceed && newMode === 'add' && person?.status === 'inactive' && person.history?.at(-1)?.how === 'amend' && runs.has(person.history.at(-1).runId)) {
      proceed = applyOp('actorStatus', { id, status: 'active' }, name);
    } else if (proceed && !['custom'].includes(newMode)) {
      const result = applyPeopleAnswer(s, { question: q, answer: { value, role, teamType }, inputId: pack.id, qid, today, now: at, addedFrom: 'overview' });
      if (['invalid', 'unchanged'].includes(result.change.kind)) { fail('actor', b?.aliasOf || id, name); proceed = false; } else s = result.state;
    } else if (newMode === 'custom') { fail('actor', id, name); proceed = false; }
    if (proceed && s.peopleSync) {
      const key = fix ? 'kind:' + fix.id + ':' + fix.kind : norm(name);
      if (s.peopleSync.declined && ['add', 'alias', 'fix'].includes(newMode)) delete s.peopleSync.declined[key];
      if (newMode === 'skip' || newMode === 'keepKind') { s.peopleSync.declined = s.peopleSync.declined || {}; s.peopleSync.declined[key] = newMode === 'skip' ? (s.peopleSync.declined[key] || 0) + 1 : 1; }
      if (s.peopleSync.reasked && oldMode === 'custom') delete s.peopleSync.reasked[key];
      if (oldMode === 'custom' && Array.isArray(s.peopleSync.pending)) s.peopleSync.pending = s.peopleSync.pending.filter(x => fix ? !(x.kind === 'actorKind' && x.id === fix.id && x.actorKind === fix.kind) : !(x.kind === 'newActor' && norm(x.name) === key));
      if (newMode === 'custom' && add?.item) { s.peopleSync.reasked = { ...(s.peopleSync.reasked || {}), [key]: 1 }; s.peopleSync.pending = Array.isArray(s.peopleSync.pending) ? s.peopleSync.pending : []; if (!s.peopleSync.pending.some(x => x.kind === 'newActor' && norm(x.name) === key)) s.peopleSync.pending.push({ kind: 'newActor', ...add.item, why: q.why }); }
    }
    if (!proceed) s = originalPeopleState;
  } else if (packTypeOf(pack) === 'interview') {
    const val = String(value).trim(), prev = String(from ?? '').trim(), same = t('interviewSame'), unknown = t('unknownLater');
    const writing = x => !!x && x !== unknown && x !== same;
    // 以事項歷史的順序及欄位判斷；沒有該包紀錄時，以答案時間為界。
    const historyCheck = (item, field) => {
      const h = item.history;
      const ix = h.findLastIndex(x => belongs(x) && x.field === field && !x.stale);
      const anchor = h.findLastIndex(belongs);
      const later = ix >= 0 ? h.slice(ix + 1).some(x => x?.field === field) : h.some((x, i) => x?.field === field && (anchor >= 0 ? i > anchor : Date.parse(x.at || '') >= Date.parse(old.at || '')));
      return { entry: h[ix], changed: later || ix >= 0 && JSON.stringify(item[field]) !== JSON.stringify(h[ix].to) };
    };
    // 乙1 單元 7：每週訪問的題目記下問的是哪一站的動作（舊題沒有站即原位），更正寫回那一站
    const amSt = Object.hasOwn(q || {}, 'station') ? q.station : undefined, naRec = () => amSt === undefined ? s.company?.nextExternalAction : nextActionRecordAt(s, amSt);
    const correct = (kind, id, field, target) => {
      const r = applyChange(s, { kind, id, ...(kind === 'nextAction' && amSt !== undefined ? { station: amSt } : {}), how: 'correct', set: { [field]: target }, source: { kind: 'run', id: runId }, by: 'founder', basisDate: today, basisAssumed: false }, { now: at });
      s = r.state;
    };
    if (!isDay(day) && !['none', 'held'].includes(q.bind)) {
      fail('other', qid, q.about || q.ask);
    } else if (q.bind === 'results') {
      const titles = ['本週成果：' + helpers.clip(prev, 80), t('amzResults', { v: prev })], rows = (s.events || []).filter(e => titles.includes(e.title) && (e.relatedIds || []).includes(pack.id));
      if (rows.length === 1 && !rows[0].correctedBy) { rows[0].correctedBy = runId; events.push({ actor: 'founder', type: 'input', title: t('amzResults', { v: val }), relatedIds: [pack.id], runId }); }
      else fail('other', rows[0]?.id || pack.id, q.about || q.ask);
    } else if (q.bind === 'tent') {
      const key = q.tent?.plan, current = s.tentOverride?.[key], trace = current === addDays(day, 28), oldWrite = prev === t('interviewTentKeep'), newWrite = val === t('interviewTentKeep');
      if (trace && oldWrite) { if (newWrite) s.tentOverride[key] = addDays(today, 28); else delete s.tentOverride[key]; }
      else if (oldWrite || current != null && newWrite) fail('other', key, q.about);
      else if (newWrite) { s.tentOverride = { ...(s.tentOverride || {}), [key]: addDays(today, 28) }; }
    } else if (q.bind === 'watch') {
      const m = (s.milestones || []).find(x => x.id === q.watch?.milestoneId), w = m?.watchItems?.find(x => x.id === q.watch?.id);
      if (!w) fail('milestone', q.watch?.milestoneId, q.about, 'missing');
      else {
        const h = w.history || [], ix = writing(prev) && Number.isFinite(Number(prev)) ? h.findLastIndex((x, i) => i > 0 && x.at === day && x.by === 'founder' && Number(x.value) === Number(prev) && Number(x.value) !== Number(h[i - 1].value)) : -1;
        const trace = ix >= 0, newer = trace ? ix !== h.length - 1 : h.some(x => String(x.at || '') > day);
        const n = writing(val) && Number.isFinite(Number(val)) ? Number(val) : null;
        const missingBaseline = !trace && writing(prev) && Number.isFinite(Number(prev)) && h.some(x => x.at === day && x.by === 'founder' && Number(x.value) === Number(prev));
        const sameDayChange = !trace && h.some((x, i) => i > 0 && x.at === day && Number(x.value) !== Number(h[i - 1].value));
        if (newer || missingBaseline || sameDayChange || trace && Number(w.value) !== Number(h[ix].value)) fail('milestone', m.id, q.about);
        else if (trace || n !== null) { const next = n === null ? h[ix - 1].value : n; if (Number(w.value) !== Number(next)) { w.history = [...h, { at: today, value: next, by: 'founder' }]; w.value = next; } }
      }
    } else if (q.bind === 'assume' && Array.isArray(s.company?.assumptions?.find(x => x.id === (opt(q, from)?.apply?.id || opt(q, value)?.apply?.id || q.options?.[0]?.apply?.id))?.history)) {
      const next = opt(q, value)?.apply, id = opt(q, from)?.apply?.id || next?.id || q.options?.[0]?.apply?.id, a = s.company.assumptions.find(x => x.id === id);
      const h = historyCheck(a, 'grade');
      const custom = !next && writing(val) && helpers.evKey ? helpers.evKey(val.replace(/^(?:改為|維持)/, '').replace(/[「」\s]/g, '')) : '';
      const target = /^維持「/.test(val) || !writing(val) ? h.entry?.from : next?.grade || custom;
      const statusChanged = a.status === 'dropped' || (a.history || []).some(x => x.field === 'status' && !belongs(x) && Date.parse(x.at || '') > Date.parse(old.at || ''));
      if (statusChanged || h.changed && (h.entry || target) || writing(val) && !/^維持「/.test(val) && !target) fail('assumption', id, q.about);
      else if (target != null) {
        const oldGrade = a.grade;
        if (oldGrade !== target) correct('assumption', id, 'grade', target);
        const updated = s.company.assumptions.find(x => x.id === id), ranks = ['guess', 'said', 'did', 'paid', 'stuck'];
        if (updated.grade !== target) fail('assumption', id, q.about);
        else if (oldGrade !== target) updated.status = ranks.indexOf(target) >= 2 ? 'supported' : 'open';
      }
    } else if (q.bind === 'assume') {
      const prior = opt(q, from)?.apply, next = opt(q, value)?.apply, id = prior?.id || next?.id || q.options?.[0]?.apply?.id, a = s.company?.assumptions?.find(x => x.id === id);
      if (!a) fail('assumption', id, q.about, 'missing');
      else {
        const trace = a.sourceId === pack.id && a.changedAt === day, newer = changedAfter(a.history, 'grade') || a.changedAt >= day && a.sourceId !== pack.id;
        const baselineGrade = (q.options || []).find(o => /^維持「/.test(o.text || ''))?.apply?.grade;
        const rank = g => Math.max(0, NAMES.EV_KEYS.indexOf(g));
        const expectedStatus = helpers.expectedAssumptionStatus?.(q, old, pack) || (prior?.grade && baselineGrade ? (rank(prior.grade) < rank(baselineGrade) ? 'weakened' : rank(prior.grade) >= 2 ? 'supported' : 'open') : '');
        const customGrade = !next && writing(val) && helpers.evKey ? helpers.evKey(val.replace(/^(?:改為|維持)/, '').replace(/[「」\s]/g, '')) : '';
        const baseline = baselineGrade, target = next?.grade || customGrade || (trace && baseline !== prior?.grade ? baseline : null);
        if (a.status === 'dropped' || !next && writing(val) && !helpers.evKey || newer || trace && (!prior || a.grade !== prior.grade || !expectedStatus || a.status !== expectedStatus) || !trace && a.sourceId === pack.id && a.changedAt !== day) fail('assumption', id, q.about);
        else if (target && target !== a.grade) {
          const ranks = ['guess', 'said', 'did', 'paid', 'stuck'], oldRank = ranks.indexOf(a.grade || 'guess'), newRank = ranks.indexOf(target);
          const lastGrade = (a.history || []).findLast(h => h.field === 'grade' && !h.stale && !h.actorId);
          if (oldRank < 0 || newRank < 0 || lastGrade && lastGrade.to !== a.grade) fail('assumption', id, q.about);
          else { const r = applyChange(s, { kind: 'assumption', id, how: 'correct', set: { grade: target }, source: { kind: 'run', id: runId }, by: 'founder' }, { now: at }); if (r.state.company.assumptions.find(x => x.id === id)?.grade !== target) fail('assumption', id, q.about); else { s = r.state; const updated = s.company.assumptions.find(x => x.id === id); updated.status = newRank < oldRank ? 'weakened' : newRank >= 2 ? 'supported' : 'open'; updated.sourceId = pack.id; updated.changedAt = today; } }
        }
        else if (trace && !target) fail('assumption', id, q.about, 'changed', true);
      }
    } else if (q.bind === 'odDate' && Array.isArray((s.milestones || []).find(x => x.id === q.overdue?.milestoneId)?.history)) {
      const id = q.overdue.milestoneId, m = s.milestones.find(x => x.id === id), h = historyCheck(m, 'targetDate');
      const target = isDay(val) ? val : h.entry?.from;
      if (Date.parse(s.targetOverrideAt?.[id] || '') > Date.parse(old.at || '') || h.changed && (h.entry || target != null)) fail('milestone', id, q.about);
      else if (target != null || h.entry && !writing(val)) {
        const hadOverride = Object.hasOwn(s.targetOverride || {}, id), baseline = m.targetDate;
        correct('milestone', id, 'targetDate', target);
        s.targetOverride = { ...(s.targetOverride || {}), [id]: target };
        if (!hadOverride) s.targetOverrideBase = { ...(s.targetOverrideBase || {}), [id]: baseline || '' };
        s.targetOverrideAt = { ...(s.targetOverrideAt || {}), [id]: at };
        delete s.milestones.find(x => x.id === id).targetDateTentative;
      }
    } else if (q.bind === 'odDate') {
      const id = q.overdue?.milestoneId, m = (s.milestones || []).find(x => x.id === id), current = s.targetOverride?.[id], newer = Date.parse(s.targetOverrideAt?.[id] || '') > Date.parse(old.at || '');
      if (!m) fail('milestone', id, q.about, 'missing');
      else if (newer || current && current !== prev || current === prev && m.targetDate !== prev) fail('milestone', id, q.about);
      else if (isDay(val)) { const baseline = m.targetDate || ''; correct('milestone', id, 'targetDate', val); s.targetOverride = { ...(s.targetOverride || {}), [id]: val }; s.targetOverrideBase = { ...(s.targetOverrideBase || {}), ...(current ? {} : { [id]: baseline }) }; s.targetOverrideAt = { ...(s.targetOverrideAt || {}), [id]: at }; delete s.milestones.find(x => x.id === id).targetDateTentative; }
    } else if (['next', 'next2', 'newDate'].includes(q.bind) && Array.isArray(naRec()?.history)) {
      const action = naRec(), nextOpt = opt(q, val)?.apply;
      const packEntry = action.history.findLast(x => belongs(x) && ['text', 'date'].includes(x.field) && !x.stale);
      const field = q.bind === 'newDate' ? packEntry?.field || (isDay(action.date) ? 'date' : 'text') : 'text';
      const h = historyCheck(action, field);
      let target = h.entry?.from;
      if (writing(val)) {
        if (q.bind === 'newDate') {
          const ad = helpers.nextActionDay(action, today);
          if (!isDay(val) || field === 'text' && !ad) { fail('nextAction', 'next-action', q.about); target = null; }
          else target = field === 'date' ? val : helpers.clip(helpers.withDay(action.text, ad, val), 120);
        } else target = helpers.clip(nextOpt?.text || val, 120);
      }
      const newer = helpers.founderUpdatedAfter?.(action, old.at) || Date.parse(action.cancelledAt || '') > Date.parse(old.at || '');
      if (newer || h.changed && (h.entry || writing(val))) fail('nextAction', 'next-action', q.about, 'changed', false, 'amzNextUpdated');
      else if (target != null || h.entry && !writing(val)) {
        if (!writing(val) && field === 'text' && h.entry) {
          const before = action.history.slice(0, action.history.indexOf(h.entry));
          for (const key of ['pendingUpdate', 'milestoneId']) {
            const entry = before.findLast(x => x.field === key && x.source?.kind === 'pack' && x.source.id === pack.id && !x.stale);
            if (entry && !Object.hasOwn(action, key)) action[key] = entry.to;
          }
        }
        correct('nextAction', 'next-action', field, target);
        if (!writing(val) && field === 'text' && h.entry) fail('nextAction', 'next-action', q.about, 'changed', true);
      }
    } else if (['next', 'next2', 'newDate'].includes(q.bind)) {
      const action = naRec(), previousOpt = opt(q, prev)?.apply, nextOpt = opt(q, val)?.apply;
      if (!action) fail('nextAction', 'next-action', q.about, 'missing');
      else {
        const expected = q.bind === 'newDate' ? null : helpers.clip(previousOpt?.text || prev, 120);
        const trace = action.basisFrom === 'founder' && action.basisDate === day && (q.bind === 'newDate' ? action.date === prev || helpers.nextActionDay(action, day)?.day === prev : action.text === expected);
        const newer = helpers.founderUpdatedAfter(action, old.at) || action.basisDate > day;
        if (newer || !trace && writing(prev) || trace && !writing(val)) fail('nextAction', 'next-action', q.about, 'changed', trace && !writing(val));
        else if (writing(val)) {
          const active = (s.milestones || []).filter(m => m.pathStatus === 'confirmed' && m.state === 'active').sort((a, b) => (a.order || 0) - (b.order || 0))[0];
          let text = nextOpt?.text || val, milestoneId = nextOpt?.milestoneId || action.milestoneId || '', fields = {};
          if (q.bind === 'newDate') { const ad = helpers.nextActionDay(action, today); if (!isDay(val) || !ad) { fail('nextAction', 'next-action', q.about); text = null; } else { text = isDay(action.date) ? action.text : helpers.withDay(action.text, ad, val); if (isDay(action.date)) fields.date = val; } }
          else if (q.bind === 'next2' && !nextOpt) milestoneId = active?.id || '';
          if (text !== null) { const field = Object.hasOwn(fields, 'date') ? 'date' : 'text'; correct('nextAction', 'next-action', field, field === 'date' ? fields.date : helpers.clip(text, 120)); { const addr = amSt === undefined ? { where: 'primary', index: -1, record: s.company.nextExternalAction } : nextActionStrict(s, amSt); if (addr) s = promoteActions(putNextAt(s, addr, writeNextAction(addr.record, { text: helpers.clip(text, 120), milestoneId, basisDate: today, basisFrom: 'founder', ...fields }, { mode: 'rebuild' }))); } }
        }
      }
    } else if (q.bind === 'contact') {
      const id = resolveActorId(actorList(), q.contact?.id), actor = actorList().find(x => x.id === id), oldIndex = (q.options || []).findIndex(o => o.text === prev), newIndex = (q.options || []).findIndex(o => o.text === val), tid = 'ct-' + pack.id + '-' + id, task = (s.tasks || []).find(x => x.id === tid), snooze = s.interviews?.contactSnooze?.[id];
      let good = true;
      if (!actor || actor.mergedInto) { fail('actor', id, q.about, 'missing'); good = false; }
      else if (oldIndex === 0 && task && Array.isArray(task.history)) {
        const ix = task.history.findLastIndex(x => belongs(x) && (x.how === 'add' || x.field === 'status' && x.to === 'planned'));
        if (ix >= 0 && (ix !== task.history.length - 1 || task.status !== 'planned' || task.owner !== 'founder' || task.prospectId !== id || task.title !== t('contactTaskTitle', { n: actor.name }))) { fail('task', tid, task.title); good = false; }
        else if (ix >= 0) { s = applyChange(s, { kind: 'todo', id: tid, how: 'status', set: { status: 'cancelled' }, source: { kind: 'run', id: runId }, by: 'founder', confirmed: true }, { now: at }).state; s.tasks.find(x => x.id === tid).cancelledAt = at; }
        else if (newIndex === 0) { fail('task', tid, task.title); good = false; }
      } else if (oldIndex === 0 && task) {
        if (task.status !== 'planned' || task.owner !== 'founder' || task.prospectId !== id || task.title !== t('contactTaskTitle', { n: actor.name }) || task.dueAt !== addDays(day, 7) || String(task.updatedAt || '').slice(0, 10) !== day || changedAfter(task.history)) { fail('task', tid, task.title); good = false; }
        else { s = applyChange(s, { kind: 'todo', id: tid, how: 'status', set: { status: 'cancelled' }, source: { kind: 'run', id: runId }, by: 'founder', confirmed: true }, { now: at }).state; s.tasks.find(x => x.id === tid).cancelledAt = at; }
      } else if (oldIndex === 1 && snooze === addDays(day, 14)) delete s.interviews.contactSnooze[id];
      else if (oldIndex === 2) { const history = (actor.history || []).filter(x => x.field === 'status'); const last = history.at(-1); if (actor.status === 'inactive' && last?.to === 'inactive' && String(last.at || '').slice(0, 10) === day) good = applyOp('actorStatus', { id, status: 'active' }, q.about); else { fail('actor', id, q.about); good = false; } }
      else if (oldIndex >= 0 && (task || snooze || actor.status === 'inactive')) { fail('actor', id, q.about); good = false; }
      if (good && newIndex >= 0) {
        const currentActor = actorList().find(x => x.id === id);
        if (currentActor.status === 'inactive' || currentActor.mergedInto) fail('actor', id, q.about);
        else if (newIndex === 0) { s.tasks = s.tasks || []; const prior = s.tasks.find(x => x.id === tid), last = prior?.history?.at(-1); if (prior && prior.status === 'cancelled' && belongs(last) && last.field === 'status' && last.to === 'cancelled') { s = applyChange(s, { kind: 'todo', id: tid, how: 'status', set: { status: 'planned' }, source: { kind: 'run', id: runId }, by: 'founder', confirmed: true }, { now: at }).state; delete s.tasks.find(x => x.id === tid).cancelledAt; } else if (prior) fail('task', tid, q.about); else s = applyChange(s, { kind: 'todo', id: tid, how: 'add', record: { id: tid, title: t('contactTaskTitle', { n: actor.name }), owner: 'founder', status: 'planned', dueAt: addDays(today, 7), prospectId: id }, source: { kind: 'run', id: runId }, by: 'founder' }, { now: at }).state; }
        else if (newIndex === 1) { s.interviews = s.interviews || {}; s.interviews.contactSnooze = { ...(s.interviews.contactSnooze || {}), [id]: addDays(today, 14) }; }
        else applyOp('actorStatus', { id, status: 'inactive' }, q.about);
      }
    }
  }
  said.push(t('amDone', { old: from, new: value }));
  if (affected.length) said.push(t('amAffected'));
  events.unshift({ actor: 'founder', type: 'decision', title: t('amzEvent', { q: q.ask, from, to: value }), relatedIds: [...new Set([pack.id, ...affected.map(x => x.id).filter(Boolean)])], affected, runId });
  return { state: s, said, affected, answer, decision, events };
}
