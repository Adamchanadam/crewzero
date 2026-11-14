import { createRequire } from 'node:module';
import { applyChange, toItem, sameValue } from './item-ops.mjs';
import { factKey } from './fact-ops.mjs';
import { checkAsOf, compareByDate } from './ledger-ops.mjs';
import { formatMoney } from './money-lib.mjs';
import { matchActorName } from './people-ops.mjs';

const SCHEMA = createRequire(import.meta.url)('./schema.js');
const list = value => Array.isArray(value) ? value : [];
const available = (kind, record) => kind === 'nextAction' || !!record && record.status !== 'cancelled' && record.state !== 'cancelled' && record.status !== 'dropped' && record.status !== 'inactive' && !record.archivedAt && record.pathStatus !== 'retired';
const basis = input => input.eventDate && input.dateAssumed !== true
  ? { basisDate: input.eventDate, basisAssumed: false }
  : { basisDate: '', basisAssumed: true };
const distance = (a, b) => SCHEMA.isDay(a) && SCHEMA.isDay(b)
  ? Math.abs(Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000
  : Infinity;

function eligibleTasks(state, today) {
  return list(state.tasks).filter(task => {
    if (!task || task.status === 'cancelled') return false;
    if (task.status !== 'done') return true;
    const activity = String(task.updatedAt || task.doneAt || list(task.history).at(-1)?.at || '').slice(0, 10);
    return SCHEMA.isDay(activity) && SCHEMA.isDay(today) && activity <= today && activity >= SCHEMA.addDays(today, -14);
  });
}

export function findSameThing(proposal, state, { today } = {}) {
  const ids = list(proposal.actorIds), candidates = [];
  for (const task of eligibleTasks(state, today)) {
    const view = toItem('todo', task, state, today);
    const days = distance(proposal.date, view.dueAt);
    if (days >= SCHEMA.SAME_THING_DAYS) continue;
    const sameActors = ids.some(id => view.actorIds.includes(id));
    const oneEmpty = !ids.length || !view.actorIds.length;
    if (!sameActors && !(oneEmpty && view.parent === proposal.parent && sameValue('todo', 'title', proposal.action, view.title))) continue;
    candidates.push({ id: task.id, days });
  }
  candidates.sort((a, b) => a.days - b.days);
  return candidates[0]?.id || '';
}

export function assumptionActorId(state, row) {
  return list(row.actorIds).find(id => typeof id === 'string' && id && !id.startsWith('row:'));
}

// 新資料依題號尋找；舊資料沿用跨單合併的事實及對象條件。
export function findSheetHolder(question, pack) {
  const row = question?.row || {}, questions = list(pack?.questions);
  if (row.candidateRow) return questions.find(q => q?.id === row.candidateRow && q.row?.op !== 'elsewhere');
  if (!question?.factKey) return undefined;
  return questions.find(q => {
    if (!q?.factKey || q.factKey !== question.factKey || q.row?.op === 'elsewhere') return false;
    if (row.kind !== 'assumption') return true;
    const left = assumptionActorId(null, row), right = assumptionActorId(null, q.row || {});
    return left && right ? left === right : !list(row.actorIds).length && !list(q.row?.actorIds).length;
  });
}

// 同一套試算亦供確認時使用，避免兩邊對處理種類的判斷不一致。
export function trialRow(state, row, { inputId, now, newestDate } = {}) {
  if (row.voiceConflict === true) return { op: 'update', result: { result: 'needsFounder' } };
  if (row.kind === 'assumption' && row.against === true) return { op: 'timeline', result: { result: 'staleOnly', fields: { grade: 'against' } } };
  if (row.kind === 'assumption' && row.field === 'grade' && sameValue('assumption', 'grade', state.company?.assumptions?.find(a => a.id === row.target)?.grade, row.to)) return { op: 'reinforce', result: { result: 'reinforced' } };
  const kind = ['followUp', 'taskDone'].includes(row.kind) ? 'todo' : row.kind === 'actorUpdate' ? 'actor' : row.kind;
  const how = row.kind === 'milestone' || row.kind === 'taskDone' ? 'status' : row.corrects === true ? 'correct' : 'update';
  const actorId = kind === 'assumption' ? assumptionActorId(state, row) : undefined;
  const result = applyChange(state, { kind, id: row.target, how, set: { [row.field]: row.to },
    source: { kind: 'input', id: inputId }, by: 'zero', basisDate: row.basisDate, basisAssumed: row.basisAssumed,
    ...(actorId ? { actorId } : {}) }, { now, newestDate });
  return { op: result.result === 'reinforced' || result.result === 'duplicate' ? (kind === 'nextAction' && state.company?.nextExternalAction?.cancelledAt ? 'update' : 'reinforce')
    : result.result === 'staleOnly' ? 'timeline' : how === 'status' ? 'close' : 'update', result };
}

export function rowsFromItems(items, state, { input, today, now, newestDate, moneyOptions } = {}) {
  if (typeof input?.id !== 'string' || !input.id || typeof now !== 'string' || !now) throw new Error('input.id 及 now 必須提供');
  const sentence = item => {
    const excluded = new Set(['kind', 'target', 'id', 'itemId', 'actors', 'asOf', 'date', 'station', 'milestoneId']);
    const keys = ['text', 'sourceQuote', 'why', 'action', 'title', 'name', ...Object.keys(item)];
    return keys.filter(key => !excluded.has(key)).map(key => item[key]).find(value => typeof value === 'string' && value.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(value.trim()) && !/^[a-z]{1,4}-[\w-]+$/.test(value.trim())) || '';
  };
  const expanded = list(items).flatMap(item => {
    const task = item?.kind === 'followUp' && item.revisionOfTaskId && list(state.tasks).find(t => t.id === item.revisionOfTaskId);
    if (!task) return [item];
    const fields = [['dueAt', item.date]];
    if (typeof item.action === 'string' && !sameValue('todo', 'title', item.action, task.title)) fields.push(['title', item.action]);
    if (typeof item.station === 'string' && !sameValue('todo', 'milestoneId', item.station, task.milestoneId || '')) fields.push(['milestoneId', item.station || 'ops']);
    return fields.map(([field, value]) => ({ ...item, sameAsTask: task.id, revisionField: field, revisionValue: value }));
  });
  return expanded.map((item, index) => {
    item = item && typeof item === 'object' ? item : {};
    const actorIds = [...(list(item.actors).length ? list(item.actors) : ['followUp', 'taskDone'].includes(item.kind) ? list(input.aboutActorIds) : [])];
    const asOf = checkAsOf(item.asOf, { eventDate: input.eventDate, dateAssumed: input.dateAssumed,
      quote: item.sourceQuote || item.sourceLine || item.why, why: item.why });
    const dates = item.dated ? { basisDate: item.dated.basisDate, basisAssumed: item.dated.basisAssumed }
      : asOf ? { basisDate: asOf, basisAssumed: false }
      : { ...basis(input), ...(item.basisAssumedWhy ? { basisAssumed: true } : {}) };
    const parent = (item.kind === 'followUp' ? item.station : item.kind === 'nextAction' ? item.milestoneId || item.parent || input.parent : item.parent || input.parent) || 'ops';
    let op = 'add', target = 'new', field = '', to = null, record, changeKind, reason;
    if (item.kind === 'followUp' && item.sameAsTask) {
      target = item.sameAsTask; field = item.revisionField || 'dueAt'; to = item.revisionField ? item.revisionValue : item.date; changeKind = 'todo';
      record = list(state.tasks).find(task => task.id === target);
    } else if (item.kind === 'followUp') {
      to = { action: item.action, date: item.date, owner: 'founder', ...(item.station ? { station: item.station } : {}), ...(item.by === 'other' ? { by: 'other' } : {}), ...(input.minutes?.id && item.sourceLine ? { minutesSource: { id: input.minutes.id, line: item.sourceLine } } : {}) };
    } else if (item.kind === 'assumption') {
      target = item.id; field = 'grade'; to = item.grade; changeKind = 'assumption';
      record = list(state.company?.assumptions).find(a => a.id === target);
    } else if (item.kind === 'milestone') {
      target = item.id; field = 'state'; to = 'done'; changeKind = 'milestone';
      record = list(state.milestones).find(m => m.id === target);
    } else if (item.kind === 'nextAction') {
      target = 'next-action'; field = 'text'; to = item.text; changeKind = 'nextAction'; record = state.company?.nextExternalAction || {};
    } else if (item.kind === 'newActor' || item.kind === 'newTerm') {
      const keys = item.kind === 'newActor' ? ['name', 'org', 'role', ...(item.teamType ? ['teamType'] : [])] : ['name', 'aliases'];
      to = Object.fromEntries(keys.filter(key => item[key] !== undefined).map(key => [key, item[key]]));
      const category = item.kind === 'newActor' ? item.actorKind : item.termKind;
      if (category !== undefined) to.kind = category;
    } else if (item.kind === 'misc') reason = ['noKind', 'unknownRef', 'badShape', 'relativeDate', 'followUpBeforeEvent'].includes(item.reason) ? item.reason : '';
    else if (item.kind !== 'money') reason = 'noKind';
    if (changeKind && !available(changeKind, record)) reason = 'unknownRef';
    if (item.kind === 'followUp' && (!SCHEMA.isDay(item.date) || !item.sameAsTask && (typeof item.action !== 'string' || !item.action.trim()))) reason = 'badShape';
    const view = record && toItem(changeKind, record, state, today);
    const row = { op, kind: item.kind, target, targetTitle: view?.title || '', field,
      from: record ? (record[field] ?? null) : null, to, ...(item.kind === 'followUp' ? { action: item.action } : {}),
      sourceQuote: item.sourceQuote || (item.kind === 'misc' ? item.text : '') || '', actorIds, ...dates, dateFrom: asOf ? 'item' : 'input', parent, corrects: item.corrects === true,
      ...(item.kind === 'assumption' && item.against === true ? { against: true } : {}),
      ...(item.kind === 'nextAction' && input.minutes?.id && item.sourceLine ? { minutesSource: { id: input.minutes.id, line: item.sourceLine } } : {}) };
    let conflict = false, sameThing = false;
    if (item.kind === 'newActor') {
      const match = matchActorName(list(state.company?.actors), item.name);
      const actor = match && list(state.company?.actors).find(a => a.id === match.id);
      if (actor) { Object.assign(row, { similarTo: match.id, similarHow: match.how, candidate: match.id, candidateTitle: actor.name }); sameThing = true; }
    }
    if (item.kind === 'newTerm' && item.similarTo) {
      const term = list(state.company?.terms).find(t => t?.id === item.similarTo);
      if (term) { Object.assign(row, { similarTo: term.id, candidate: term.id, candidateTitle: term.name }); sameThing = true; }
    }
    if (changeKind && reason === undefined) {
      try {
        const trial = trialRow(state, row, { inputId: input.id, now, newestDate });
        row.op = trial.op;
        // 創辦人親口所講即屬決定；日期一按規則（D49）只適用於 AI 讀出的內容。
        conflict = trial.result.result === 'needsFounder' && (trial.result.why === 'sameDay' || trial.result.why === 'assumed' && row.basisAssumed === true && !(input.kind === 'interview' || input.via === 'debrief'));
        if (row.kind === 'assumption' && row.field === 'grade') {
          const actorId = assumptionActorId(state, row);
          const previous = actorId && list(record?.history).filter(h => h?.field === 'grade' && h.actorId === actorId && !h.stale).at(-1);
          if (previous && (!sameValue('assumption', 'grade', row.to, previous.to) || (row.against === true) !== (previous.against === true))) {
            const date = compareByDate({ basisDate: row.basisDate, basisAssumed: row.basisAssumed, hasCurrent: true, currentDate: previous.basisDate, currentAssumed: previous.basisAssumed });
            conflict ||= date.result === 'sameDay' || date.result === 'unknown' && date.why === 'basisAssumed' && !!date.currentDate && !(input.kind === 'interview' || input.via === 'debrief');
            if (conflict) { row.op = 'update'; row.voiceConflict = true; }
          }
        }
      } catch { reason = 'badShape'; }
    } else if (item.kind === 'followUp' && reason === undefined) {
      const ambiguity = list(item.revisionAmbiguity?.choices).find(choice => choice?.revisionOfTaskId);
      const exact = !ambiguity && eligibleTasks(state, today).find(task => SCHEMA.isDay(item.date) && task.dueAt === item.date && sameValue('todo', 'title', item.action, task.title));
      if (exact) {
        row.op = 'reinforce'; row.target = exact.id; row.targetTitle = exact.title || '';
        row.field = 'dueAt'; row.from = exact.dueAt; row.to = item.date;
      } else {
        const candidate = ambiguity?.revisionOfTaskId || findSameThing({ action: item.action, date: item.date, actorIds, parent }, state, { today });
        if (candidate) { sameThing = true; row.candidate = candidate; }
      }
    }
    if (reason !== undefined) {
      Object.assign(row, { op: 'misc', kind: 'misc', target: 'new', targetTitle: '', field: '', from: null,
        to: { text: sentence(item), reason, ...(item.kind === 'misc' && item.moneyIssue ? { moneyIssue: item.moneyIssue } : {}) } });
      if (reason === 'relativeDate') row.reasonKey = 'sheetMiscRelativeDate';
      else if (reason === 'followUpBeforeEvent') row.reasonKey = 'sheetMiscFollowUpBeforeEvent';
      delete row.action;
    }
    const question = { id: 'r' + (index + 1), priority: index + 1,
      ask: row.targetTitle || row.to?.action || row.to?.name || row.to?.text || (row.op === 'misc' ? sentence(item) : '') || item.kind,
      kind: item.kind === 'money' ? 'money' : 'row', effect: 'tentative',
      value: item.kind === 'money' ? list(moneyOptions)[0] : 'accept',
      ...(conflict ? { conflict: true } : {}), ...(sameThing ? { sameThing: true } : {}),
      ...(item.kind === 'followUp' && sameThing && input.minutes?.version >= 2 ? { suggest: { choice: 'retarget', target: row.candidate } } : {}),
      factKey: reason !== undefined ? '' : row.target !== 'new' && item.kind === 'followUp' ? 'task:' + row.target : factKey(item, state) || '', actorIds };
    if (typeof item.why === 'string' && item.why.trim()) question.why = item.why.trim();
    if (item.kind === 'money') {
      question.ask = `${item.money.payer}：${item.money.what} ${formatMoney(item.money.amountCents, item.money.currency)}`;
      question.money = item.money;
      question.options = list(moneyOptions).map(text => ({ text }));
      question.why = item.why || '';
      question.about = item.about || item.money?.payer || '';
    }
    question.row = row;
    return question;
  });
}

export function rowsFromNotes(notes, state, { startIndex = 0, input = {} } = {}) {
  return list(notes).map((note, index) => {
    const item = note.item || {}, actorIds = [...list(item.actors)];
    const field = note.kind === 'assumption' ? 'grade' : note.kind === 'nextAction' ? 'text' : 'dueAt';
    const target = note.kind === 'nextAction' ? 'next-action' : note.targetId;
    const record = note.kind === 'assumption' ? list(state.company?.assumptions).find(a => a.id === target)
      : note.kind === 'followUp' ? list(state.tasks).find(t => t.id === target) : state.company?.nextExternalAction;
    const targetTitle = item.targetTitle || toItem(note.kind === 'followUp' ? 'todo' : note.kind, record || {}, state)?.title || '';
    const parent = (item.kind === 'followUp' ? item.station : item.parent || input.parent) || 'ops';
    const from = field === 'dueAt' ? note.now?.dueAt : note.now, to = field === 'dueAt' ? note.said?.dueAt : note.said;
    return { id: 'r' + (startIndex + index + 1), priority: startIndex + index + 1, kind: 'row', value: 'accept', effect: 'tentative', factKey: '',
      ask: targetTitle || item.action || item.text || item.kind, actorIds,
      row: { op: 'timeline', kind: note.kind, target, targetTitle, field, from, to, sourceQuote: item.sourceQuote || '', actorIds,
        basisDate: note.basisDate, basisAssumed: false, dateFrom: 'item', parent, ...(note.kind === 'followUp' ? { action: item.action } : {}) } };
  });
}

export function markElsewhere(rows, openSheets) {
  return mergeAcrossSheets(rows, openSheets).rows;
}

export function mergeAcrossSheets(rows, openSheets) {
  const closes = [];
  const result = list(rows).map(question => {
    const copy = () => ({ ...question, row: { ...question.row } });
    if (!question.factKey || question.row?.against === true) return copy();
    const candidates = [];
    for (const pack of list(openSheets)) {
      if (pack?.type !== 'changeList') continue;
      for (const q of list(pack.questions)) {
        if (!q || q.factKey !== question.factKey || q.closed || q.reopened || q.row?.against === true || q.row?.op === 'elsewhere') continue;
        const answers = pack.answers?.answers || pack.answers || {};
        if (Object.hasOwn(answers, q.id) && answers[q.id] != null) continue;
        if (question.row?.kind === 'assumption') {
          const left = assumptionActorId(null, question.row), right = assumptionActorId(null, q.row || {});
          if (!(left && right ? left === right : !list(question.row.actorIds).length && !list(q.row?.actorIds).length)) continue;
        }
        const row = question.row || {}, old = q.row;
        const kind = ['followUp', 'taskDone'].includes(row.kind) ? 'todo' : row.kind === 'actorUpdate' ? 'actor' : row.kind;
        const date = compareByDate({ basisDate: row.basisDate, basisAssumed: row.basisAssumed, hasCurrent: true, currentDate: old?.basisDate, currentAssumed: old?.basisAssumed });
        const newer = date.result === 'newer' || date.result === 'unknown' && date.why === 'currentUndated';
        const elsewhere = !old || sameValue(kind, row.field, row.to, old.to) && !newer || date.result === 'olderDiffers' || date.result === 'unknown' && date.why === 'basisAssumed';
        candidates.push({ pack, q, elsewhere, newer });
      }
    }
    const blocking = candidates.find(c => c.elsewhere);
    if (blocking) {
      const { sameThing, conflict, ...rest } = question;
      return { ...rest, row: { ...question.row, op: 'elsewhere', candidate: blocking.pack.id, candidateRow: blocking.q.id } };
    }
    for (const c of candidates.filter(c => c.newer)) closes.push({ packId: c.pack.id, qId: c.q.id, status: 'superseded', reasonKey: 'newerSheet', reason: '較新的建議取代未答題', rowId: question.id });
    return copy();
  });
  return { rows: result, closes };
}

export function buildSheet({ input, rows, packId, now, fromRun, title, context, afterConfirm, sheet = {} }) {
  const dates = basis(input);
  return { format: 'startup-os.ask/0.1', id: packId, type: 'changeList', title, context, afterConfirm,
    next: null, askedBy: 'AI', askedAt: now, fromRun,
    sheet: { inputId: input.id, formType: sheet.formType, formTypeBy: sheet.formTypeBy ?? 'zero',
      actorIds: sheet.actorIds ?? [], basisDate: sheet.basisDate ?? dates.basisDate,
      basisAssumed: sheet.basisAssumed ?? dates.basisAssumed, parent: sheet.parent ?? 'ops', revisionOf: sheet.revisionOf ?? '' },
    questions: rows };
}

export function splitFounderRows(rows) {
  const decide = [], auto = [];
  for (const q of rows) (q.conflict || q.kind === 'money' || q.sameThing ? decide : auto).push(q);
  return { decide, auto };
}

export function autoConfirmable(pack) {
  const questions = list(pack.questions);
  return questions.length > 0 && questions.every(q => q.kind !== 'money' && !q.row?.reasonKey && !q.row?.to?.moneyIssue && ['reinforce', 'timeline', 'elsewhere', 'misc'].includes(q.row?.op));
}
