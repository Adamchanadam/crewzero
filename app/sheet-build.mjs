import { createRequire } from 'node:module';
import { applyChange, toItem, sameValue, nextActionAt, isRepeat, periodFor, periodText } from './item-ops.mjs';
import { factKey } from './fact-ops.mjs';
import { checkAsOf, compareByDate, relativePhraseOf } from './ledger-ops.mjs';
import { formatMoney } from './money-lib.mjs';
import { matchActorName, isLive, canOwnTask } from './people-ops.mjs';

const SCHEMA = createRequire(import.meta.url)('./schema.js');
const list = value => Array.isArray(value) ? value : [];
// 主線 C（2026-12-02）：改類型時取消、帶到新單的內容；行上照代碼顯示 names.js typeCarryReason… 一句（照實寫會否變回原種類）
const TYPE_CARRY = ['typeCarry', 'typeCarryTask', 'typeCarryActor', 'typeCarryMoney', 'typeCarryOther'];
// J1 F6：Zero 寫明由在職同事負責的跟進（by 是該同事的編號），預設負責人是該同事；其他情況是創辦人（確認單上可改）
const taskOwnerOf = (state, by) => typeof by === 'string' && by !== 'other' && canOwnTask(list(state?.company?.actors).find(a => a?.id === by)) ? by : 'founder';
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

// 確認單單名（待定清單 2026-12-11）：按類型寫「確認＋類型名」（發生了一件事照舊）；日期屬假定時括號內寫明，與單頭「日期屬假定」同一寫法。
// 名稱（names.ui）及日期格式由呼叫者傳入（本檔不載入名稱表）。單名在出單時寫定，那時的日期是否屬假定照輸入紀錄。
export function confirmTitle(input, U, dayText) {
  const i = input || {}, t = i.formType && i.formType !== 'happened' ? U['sch_form_' + i.formType] : '';
  // J3 單元 C：每週訪問文字答案的確認單寫明是每週訪問（之前寫「確認發生了一件事」，單內才寫每週訪問）
  if (i.channel === 'interview' && typeof i.interviewText === 'string' && i.interviewText) return String(U.ivSheetConfirm || '確認每週訪問的答案') + '（' + dayText(i.eventDate) + (i.dateAssumed === true ? '，' + U.u02Assumed : '') + '）';
  return (t ? String(U.formConfirm || '確認{t}').replace('{t}', t) : U.eventConfirm) + '（' + dayText(i.eventDate) + (i.dateAssumed === true ? '，' + U.u02Assumed : '') + '）';
}
// 「等〔姓名〕：」是確認時加在標題前的（sheet-confirm.mjs），比對同一件事時不計
const sameTitle = (action, title) => sameValue('todo', 'title', action, title) || sameValue('todo', 'title', action, String(title || '').replace(/^等[^：]{1,40}：/u, ''));
// J7：兩句事項（剔走對象名稱、日期及數字）有沒有相同的詞：中文以相連兩字計，英文以三個字母以上的字計；任何一句剔剩沒有字可比就當作有，照舊要創辦人答
function sharesWords(a, b, names) {
  const words = text => {
    let value = String(text || '').normalize('NFKC').toLowerCase().replace(/^等[^：:]{1,40}[：:]/u, '');
    for (const name of names) value = value.split(name).join(' ');
    value = value.replace(/\d+\s*(?:年|月|日|號)?/gu, ' ');
    return new Set([...(value.match(/\p{Script=Han}+/gu) || []).flatMap(run => { const chars = Array.from(run); return chars.slice(1).map((ch, i) => chars[i] + ch); }), ...(value.match(/[a-z]{3,}/gu) || [])]);
  };
  const left = words(a), right = words(b);
  return !left.size || !right.size || [...left].some(word => right.has(word));
}
const actorNamesOf = (state, ids) => list(state?.company?.actors).filter(actor => actor && ids.includes(actor.id)).flatMap(actor => [actor.name, actor.org, ...list(actor.aliases)]).filter(name => typeof name === 'string' && name.trim().length >= 2).map(name => name.normalize('NFKC').toLowerCase().trim()).sort((a, b) => b.length - a.length);
export const findSameThing = (proposal, state, opts) => nearThings(proposal, state, opts).same;
// same：要問「是不是同一件事」的一項；nearby：同一對象七日內但字眼完全不同的一項，只作提示
export function nearThings(proposal, state, { today } = {}) {
  const ids = list(proposal.actorIds), candidates = [], apart = [];
  for (const task of eligibleTasks(state, today)) {
    const view = toItem('todo', task, state, today);
    // J7：一邊未定日期而事項相同，亦列作「是不是同一件事」（例如補了日期再交，不可多開一項）
    const undatedSame = (!SCHEMA.isDay(proposal.date) || !SCHEMA.isDay(view.dueAt)) && sameTitle(proposal.action, view.title);
    const days = undatedSame ? 0 : distance(proposal.date, view.dueAt);
    if (days >= SCHEMA.SAME_THING_DAYS) continue;
    if (undatedSame) { candidates.push({ id: task.id, days }); continue; }
    const sameActors = ids.some(id => view.actorIds.includes(id));
    const oneEmpty = !ids.length || !view.actorIds.length;
    if (!sameActors && !(oneEmpty && view.parent === proposal.parent && sameTitle(proposal.action, view.title))) continue;
    (sharesWords(proposal.action, view.title, actorNamesOf(state, [...ids, ...view.actorIds])) ? candidates : apart).push({ id: task.id, days });
  }
  const nearest = rows => rows.sort((a, b) => a.days - b.days)[0]?.id || '';
  return { same: nearest(candidates), nearby: nearest(apart) };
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
    ...(actorId ? { actorId } : {}), ...(kind === 'nextAction' && row.parent && row.parent !== 'ops' ? { station: row.parent } : {}) }, { now, newestDate });
  return { op: result.result === 'reinforced' || result.result === 'duplicate' ? (kind === 'nextAction' && nextActionAt(state, row.parent)?.cancelledAt ? 'update' : 'reinforce')
    : result.result === 'staleOnly' ? 'timeline' : how === 'status' && row.field !== 'period' ? 'close' : 'update', result };   // 乙2 單元 6：記一期不是「標完成」
}

// startIndex：同一輸入之後出的確認單由之前各張的最大行號接續（run.mjs priorRowCount），新紀錄編號（輸入＋行號）才不會撞上舊單已建的紀錄
export function rowsFromItems(items, state, { input, today, now, newestDate, moneyOptions, startIndex = 0 } = {}) {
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
  const repeatSeen = new Set();   // 乙2 單元 6：同站一件交入只確認一期
  return expanded.map((item, index) => {
    item = item && typeof item === 'object' ? item : {};
    // Zero 沒有指明對象的跟進及已完成行：創辦人只揀了一人才連上他；揀了多人不猜（J1 F12）
    const actorIds = [...(list(item.actors).length ? list(item.actors) : ['followUp', 'taskDone'].includes(item.kind) && list(input.aboutActorIds).length === 1 ? list(input.aboutActorIds) : [])];
    const asOf = checkAsOf(item.asOf, { eventDate: input.eventDate, dateAssumed: input.dateAssumed,
      quote: item.sourceQuote || item.sourceLine || item.why, why: item.why });
    const dates = item.dated ? { basisDate: item.dated.basisDate, basisAssumed: item.dated.basisAssumed }
      : asOf ? { basisDate: asOf, basisAssumed: false }
      : { ...basis(input), ...(item.basisAssumedWhy ? { basisAssumed: true } : {}) };
    const parent = (item.kind === 'followUp' ? item.station : item.kind === 'nextAction' ? item.milestoneId || item.parent || input.parent : item.parent || input.parent) || 'ops';
    let op = 'add', target = 'new', field = '', to = null, record, changeKind, reason, period;
    if (item.kind === 'followUp' && item.sameAsTask) {
      target = item.sameAsTask; field = item.revisionField || 'dueAt'; to = item.revisionField ? item.revisionValue : item.date; changeKind = 'todo';
      record = list(state.tasks).find(task => task.id === target);
      if (item.undated === true) to = record?.dueAt || '';   // 紀錄沒有寫日期：不改現有工作的日子
    } else if (item.kind === 'followUp') {
      to = { action: item.action, date: item.date, owner: taskOwnerOf(state, item.by), ...(item.station ? { station: item.station } : {}), ...(item.by === 'other' ? { by: 'other', ...(item.who ? { who: item.who } : {}) } : {}), ...(input.minutes?.id && item.sourceLine ? { minutesSource: { id: input.minutes.id, line: item.sourceLine } } : {}) };
    } else if (item.kind === 'assumption') {
      target = item.id; field = 'grade'; to = item.grade; changeKind = 'assumption';
      record = list(state.company?.assumptions).find(a => a.id === target);
    } else if (item.kind === 'milestone') {
      target = item.id; field = 'state'; to = 'done'; changeKind = 'milestone';
      record = list(state.milestones).find(m => m.id === target);
      // 乙2 單元 6：每月重複的站不寫整站完成，改為確認一期（期地址＝站＋該期原定目標日）。按事件日期（行的 asOf 或交入日期）所屬月份定期；
      // 該期已確認即建議作補證明，日期不明或對不上即列出未確認各期由創辦人揀（建議留空）；未有首期日、同一件已有一行指向這站即不出這一行
      if (isRepeat(record)) {
        period = periodFor(record, state, { date: dates.basisDate, assumed: dates.basisAssumed === true, today });
        field = 'period'; to = period.due;
        if (period.why === 'noFirst') reason = 'periodNoFirst'; else if (repeatSeen.has(target)) reason = 'periodOnce'; else if (!to && !period.choices.length) reason = 'periodNone';
        repeatSeen.add(target);
      }
    } else if (item.kind === 'nextAction') {
      target = 'next-action'; field = 'text'; to = item.text; changeKind = 'nextAction'; record = nextActionAt(state, parent) || {};
    } else if (item.kind === 'newActor' || item.kind === 'newTerm') {
      const keys = item.kind === 'newActor' ? ['name', 'org', 'role', ...(item.teamType ? ['teamType'] : [])] : ['name', 'aliases'];
      to = Object.fromEntries(keys.filter(key => item[key] !== undefined).map(key => [key, item[key]]));
      const category = item.kind === 'newActor' ? item.actorKind : item.termKind;
      if (category !== undefined) to.kind = category;
    } else if (item.kind === 'misc') reason = ['noKind', 'unknownRef', 'badShape', 'relativeDate', 'followUpBeforeEvent', ...TYPE_CARRY].includes(item.reason) ? item.reason : '';
    else if (item.kind !== 'money') reason = 'noKind';
    if (changeKind && !available(changeKind, record)) reason = 'unknownRef';
    if (item.kind === 'followUp' && (!SCHEMA.isDay(item.date) && item.undated !== true || !item.sameAsTask && (typeof item.action !== 'string' || !item.action.trim()))) reason = 'badShape';
    const view = record && toItem(changeKind, record, state, today);
    const row = { op, kind: item.kind, target, targetTitle: view?.title || '', field,
      from: record ? (record[field] ?? null) : null, to, ...(item.kind === 'followUp' ? { action: item.action } : {}),
      sourceQuote: item.sourceQuote || (item.kind === 'misc' ? item.text : '') || '', actorIds, ...dates, dateFrom: asOf ? 'item' : 'input', parent, corrects: item.corrects === true,
      ...(item.kind === 'assumption' && item.against === true ? { against: true } : {}),
      // J7：紀錄沒有寫日期（未定日期照樣記下）；紀錄沒有寫明或認不出由誰做（必須創辦人決定）
      ...(item.kind === 'followUp' && item.undated === true ? { undated: true } : {}), ...(item.kind === 'followUp' && item.ownerUnsure === true ? { ownerUnsure: true, ...(item.who ? { ownerText: item.who } : {}) } : {}),
      ...(item.kind === 'nextAction' && input.minutes?.id && item.sourceLine ? { minutesSource: { id: input.minutes.id, line: item.sourceLine } } : {}),
      // 走查一缺口 15：新動作原文寫明的日子（外殼已核對逐字見於原文），確認單列出，確認後寫入
      ...(item.kind === 'nextAction' && SCHEMA.isDay(item.date) ? { actionDate: item.date } : {}),
      // 嚴重缺陷 K-04：跟進期限或下一個對外動作的日子由「下星期一」一類相對說法換算，確認單在日子旁寫明原文說法及換算所按的日子，請創辦人核對
      ...((item.kind === 'followUp' || item.kind === 'nextAction' && SCHEMA.isDay(item.date)) && (relativePhraseOf(item.why) || relativePhraseOf(item.sourceLine)) ? { relativeFrom: relativePhraseOf(item.why) || relativePhraseOf(item.sourceLine) } : {}),
      // J1 單元 16（R5）：引句對不上原文（或沒有引句）的行：照收、標明，必須創辦人決定；對不上的引句只作顯示
      ...(item.quoteFound === false ? { quoteFound: false, ...(item.unverifiedQuote ? { unverifiedQuote: item.unverifiedQuote } : {}) } : {}) };
    let conflict = false, sameThing = false;
    if (item.kind === 'newActor') {
      // J1 單元 12（OD-14）：停用、已離開的聯絡人不給「同一人」
      const match = matchActorName(list(state.company?.actors), item.name, { filter: isLive });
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
      const exact = !ambiguity && eligibleTasks(state, today).find(task => SCHEMA.isDay(item.date) && task.dueAt === item.date && sameTitle(item.action, task.title));
      if (exact) {
        row.op = 'reinforce'; row.target = exact.id; row.targetTitle = exact.title || '';
        row.field = 'dueAt'; row.from = exact.dueAt; row.to = item.date;
      } else {
        const near = ambiguity ? { same: ambiguity.revisionOfTaskId } : nearThings({ action: item.action, date: item.date, actorIds, parent }, state, { today });
        if (near.same) { sameThing = true; row.candidate = near.same; }
        else if (near.nearby) row.nearby = { id: near.nearby, title: list(state.tasks).find(task => task?.id === near.nearby)?.title || '' };
      }
    }
    if (reason !== undefined) {
      Object.assign(row, { op: 'misc', kind: 'misc', target: 'new', targetTitle: '', field: '', from: null,
        to: { text: sentence(item), reason, ...(item.kind === 'misc' && item.moneyIssue ? { moneyIssue: item.moneyIssue } : {}) } });
      if (reason === 'relativeDate') row.reasonKey = 'sheetMiscRelativeDate';
      else if (reason === 'followUpBeforeEvent') row.reasonKey = 'sheetMiscFollowUpBeforeEvent';
      else if (TYPE_CARRY.includes(reason)) row.reasonKey = 'typeCarryReason' + reason.slice('typeCarry'.length);
      else if (['periodNoFirst', 'periodOnce', 'periodNone'].includes(reason)) row.reasonKey = 'sheetMisc' + reason[0].toUpperCase() + reason.slice(1);
      delete row.action;
    }
    const question = { id: 'r' + (startIndex + index + 1), priority: startIndex + index + 1,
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
    if (row.kind === 'milestone' && row.field === 'period') periodShape(question, row, period, item.id);
    question.row = row;
    return question;
  });
}

// 每月一期的行寫明哪一期及揀期清單（period 是 periodFor 的結果）；出單及作答頁重新給選項（sheet-confirm.mjs freshPeriodQuestion）共用
export function periodShape(question, row, period, title = '') {
  row.period = { due: row.to, why: period.why, ...(period.why ? { choices: period.choices } : {}), labels: Object.fromEntries([row.to, ...(period.why ? period.choices : [])].filter(Boolean).map(d => [d, periodText(d)])) };
  row.periodLabel = periodText(row.to);   // 未定哪一期時是「請揀哪一期」
  question.ask = (row.targetTitle || title) + '：' + row.periodLabel;
  if (!row.to) question.conflict = true;   // 要創辦人揀哪一期：必答
  return question;
}

export function rowsFromNotes(notes, state, { startIndex = 0, input = {} } = {}) {
  return list(notes).map((note, index) => {
    const item = note.item || {}, actorIds = [...list(item.actors)];
    const field = note.kind === 'assumption' ? 'grade' : note.kind === 'nextAction' ? 'text' : 'dueAt';
    const target = note.kind === 'nextAction' ? 'next-action' : note.targetId;
    const record = note.kind === 'assumption' ? list(state.company?.assumptions).find(a => a.id === target)
      : note.kind === 'followUp' ? list(state.tasks).find(t => t.id === target) : nextActionAt(state, item.milestoneId || item.parent || input.parent || '');
    const targetTitle = item.targetTitle || toItem(note.kind === 'followUp' ? 'todo' : note.kind, record || {}, state)?.title || '';
    const parent = (item.kind === 'followUp' ? item.station : item.parent || input.parent) || 'ops';
    const from = field === 'dueAt' ? note.now?.dueAt : note.now, to = field === 'dueAt' ? note.said?.dueAt : note.said;
    return { id: 'r' + (startIndex + index + 1), priority: startIndex + index + 1, kind: 'row', value: 'accept', effect: 'tentative', factKey: '',
      ask: targetTitle || item.action || item.text || item.kind, actorIds,
      row: { op: 'timeline', kind: note.kind, target, targetTitle, field, from, to, sourceQuote: item.sourceQuote || '', actorIds,
        basisDate: note.basisDate, basisAssumed: false, dateFrom: 'item', parent, ...(note.kind === 'followUp' ? { action: item.action } : {}) } };
  });
}

// J1 單元 11（SYN-G1-7）：補充重擬時認出「同一件事」已在舊單定案的鍵。收支：方向、金額、貨幣、日期、對方；其他：類別、對象、欄位及內容。
// 不用每次處理新造的編號（收支編號、雜項位置、字句雜湊）；已套用後同一件事再出（例如跟進變成「多一個來源」）仍認得出。
export function decidedKey(q) {
  const row = q && q.row || {}, to = row.to;
  const norm = value => String(value ?? '').replace(/\s+/g, '').toLowerCase();
  const text = value => norm(value && typeof value === 'object' ? JSON.stringify(value) : value);
  if (q?.kind === 'money' || row.kind === 'money') { const m = q.money || {}; return ['money', m.dir, m.amountCents, m.currency, m.date, norm(m.payer)].join('|'); }
  if (row.kind === 'followUp') {
    const action = row.action ?? to?.action;
    if ((!row.field || row.field === 'dueAt') && action) return ['followUp', to && typeof to === 'object' ? to.date : to, norm(action)].join('|');
    return ['followUp', row.target, row.field, text(to)].join('|');
  }
  if (row.kind === 'nextAction') return ['nextAction', norm(to && typeof to === 'object' ? to.text : to)].join('|');
  if (row.kind === 'newActor' || row.kind === 'newTerm') return [row.kind, norm(to?.name)].join('|');
  if (row.kind === 'happened') return ['happened', norm(to?.title)].join('|');
  if (row.kind === 'misc') return ['misc', norm(to?.text)].join('|');
  return [row.kind, row.target, row.field, text(to), row.against === true ? 'against' : ''].join('|');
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
      basisAssumed: sheet.basisAssumed ?? dates.basisAssumed, parent: sheet.parent ?? 'ops', revisionOf: sheet.revisionOf ?? '', ...(sheet.coverage ? { coverage: sheet.coverage } : {}), ...(sheet.docDate ? { docDate: sheet.docDate } : {}) },
    questions: rows };
}

export function splitFounderRows(rows) {
  const decide = [], auto = [];
  for (const q of rows) (q.conflict || q.kind === 'money' || q.sameThing ? decide : auto).push(q);
  return { decide, auto };
}

export function autoConfirmable(pack) {
  const questions = list(pack.questions);
  // J1 單元 16（R5）：引句對不上原文的行不可由 Zero 自行確認
  // 乙2 單元 6：每月重複的站每期要創辦人作答，一律不准自動確認（不論補強與否）
  return questions.length > 0 && !questions.some(q => q.row?.kind === 'milestone' && q.row?.field === 'period') && questions.every(q => q.kind !== 'money' && !q.row?.reasonKey && !q.row?.to?.moneyIssue && (q.row?.op === 'elsewhere' || q.row?.quoteFound !== false) && ['reinforce', 'timeline', 'elsewhere', 'misc'].includes(q.row?.op));
}
