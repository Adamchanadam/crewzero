import { createRequire } from 'node:module';
import { sameValue, nextActionAt, periodProblem, periodFor } from './item-ops.mjs';
import { trialRow, assumptionActorId, periodShape } from './sheet-build.mjs';
import { KINDS, TEAM_TYPES, nextActorId, matchActorName, resolveActorId, isLive, canOwnTask } from './people-ops.mjs';
import { followUpTaskId } from './ledger-ops.mjs';

const SCHEMA = createRequire(import.meta.url)('./schema.js');
const list = value => Array.isArray(value) ? value : [];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= 120;
const grades = ['guess', 'said', 'did', 'paid', 'stuck'];
const kindOf = kind => ['followUp', 'taskDone'].includes(kind) ? 'todo' : kind === 'actorUpdate' ? 'actor' : kind;
// 下一個對外動作按該行的站取現值（乙1 單元 3；line-actions.mjs 寫入地址＝站）
const recordOf = (state, kind, id, station = '') => kind === 'todo' ? list(state.tasks).find(x => x?.id === id)
  : kind === 'assumption' ? list(state.company?.assumptions).find(x => x?.id === id)
  : kind === 'milestone' ? list(state.milestones).find(x => x?.id === id)
  : kind === 'actor' ? list(state.company?.actors).find(x => x?.id === id && !x.mergedInto && x.status !== 'inactive')
  : kind === 'nextAction' && id === 'next-action' ? (nextActionAt(state, station) || {}) : undefined;
const available = record => !!record && record.status !== 'cancelled' && record.state !== 'cancelled' && record.status !== 'dropped' && record.status !== 'inactive' && !record.cancelledAt && !record.archivedAt && record.pathStatus !== 'retired';
const allowedKeys = (value, keys) => Object.keys(value).every(k => keys.includes(k));
// J1 F6：跟進的負責人是你或在職同事
const ownerOk = (state, owner) => owner === 'founder' || canOwnTask(list(state?.company?.actors).find(a => a?.id === owner));

function validEdit(row, value, state) {
  if (row.field === 'status' || row.field === 'state') return false;
  // 乙2 單元 6：創辦人揀哪一期（作答 { choice: 'edit', to: 期日子 }）：要是這站此刻可確認的期地址
  if (row.kind === 'milestone' && row.field === 'period') return typeof value === 'string' && !periodProblem(list(state.milestones).find(m => m && m.id === row.target), state, value);
  if (row.field === 'dueAt') return SCHEMA.isDay(value);
  if (row.field === 'grade') return grades.includes(value);
  if (row.kind === 'actorUpdate' && row.field === 'role') {
    if (!text(value) || value.trim().length > 40) return false;
    const role = value.normalize('NFKC'), numbers = role.match(/\+?\d[\d\s().-]*\d/g) || [];
    return !/@|https?:\/\/|www\./i.test(role) && !numbers.some(n => n.replace(/\D/g, '').length >= 8 && !/^\d{4}\s*-\s*\d{4}$/.test(n));
  }
  if (['text', 'action', 'title'].includes(row.field)) return text(value);
  if (row.field === 'milestoneId') return value === 'ops' || typeof value === 'string' && list(state.milestones).some(m => m.id === value && available(m));
  if (row.field || row.op !== 'add' || !object(value)) return false;
  if (row.kind === 'followUp') return allowedKeys(value, ['action', 'date', 'owner', 'station', 'by']) && text(value.action) && (SCHEMA.isDay(value.date) || value.date === '')
    && (!Object.hasOwn(value, 'owner') || ownerOk(state, value.owner)) && (!Object.hasOwn(value, 'station') || typeof value.station === 'string')
    && (!Object.hasOwn(value, 'by') || value.by === 'other');
  if (row.kind === 'newActor') return allowedKeys(value, ['name', 'kind', 'org', 'role', 'teamType']) && text(value.name) && KINDS.includes(value.kind)
    && (!Object.hasOwn(value, 'teamType') || TEAM_TYPES.includes(value.teamType)) && (value.kind !== 'team' || TEAM_TYPES.includes(value.teamType))
    && ['org', 'role'].every(k => !Object.hasOwn(value, k) || typeof value[k] === 'string' && value[k].length <= 120);
  if (row.kind === 'newTerm') return allowedKeys(value, ['name', 'aliases', 'kind']) && text(value.name)
    && (!Object.hasOwn(value, 'aliases') || Array.isArray(value.aliases) && value.aliases.every(x => typeof x === 'string'))
    && (!Object.hasOwn(value, 'kind') || typeof value.kind === 'string');
  return false;
}

// 審閱丙 4：出單後期地址已不合（例如每月日改了）的每月一期行，作答頁按現時的期重新給選項：改為「請揀哪一期」並附現時未確認各期，必答。
// 地址仍合、不是期行、已定案（done：已套用或已不採用的行編號）或站已不可用（另由 gone 處理）交 null。站已不是每月站或沒有首期日時沒有合法的期，清單是空的，這一行只能不採用。
export function freshPeriodQuestion(q, state, { today = '', done = [] } = {}) {
  const row = q && q.row;
  if (!row || row.kind !== 'milestone' || row.field !== 'period' || !row.to || ['elsewhere', 'misc'].includes(row.op) || q.closed && !q.reopened || list(done).includes(q.id)) return null;
  const record = recordOf(state, 'milestone', row.target);
  if (!available(record) || !periodProblem(record, state, row.to)) return null;
  const out = { ...q, row: { ...row, to: '' } };
  periodShape(out, out.row, periodFor(record, state, { assumed: true, today }) || { due: '', why: 'unknown', choices: [] }, row.target);
  return { ...out, mustDecide: SCHEMA.rowToDecide(out), mustAnswer: SCHEMA.rowMustAnswer(out) };
}

// 嚴重缺陷 R3-20：已定案的行之中，這次回覆的答案與答案檔較早的答案不同的行數（兩個分頁先後送出）。比較選擇、值、目標、修改內容（to）、
// 收支修改值（edit）；物件按鍵名排序比較；同一答案重送不算。呼叫者先把不適用的 edit 拿走（與答案檔寫法一致）。
const sameKeys = x => x && typeof x === 'object' ? (Array.isArray(x) ? x.map(sameKeys) : Object.fromEntries(Object.keys(x).sort().map(k => [k, sameKeys(x[k])]))) : x;
const answerKey = x => JSON.stringify(sameKeys([x?.choice ?? null, x?.value ?? null, x?.target ?? null, x?.to ?? null, x?.edit ?? null]));
export function sheetEarlierCount(doneIds, storeAnswers, replyAnswers) {
  const done = doneIds instanceof Set ? doneIds : new Set(Array.isArray(doneIds) ? doneIds : []), store = storeAnswers && typeof storeAnswers === 'object' ? storeAnswers : {};
  return (Array.isArray(replyAnswers) ? replyAnswers : []).filter(a => a && done.has(a.id) && store[a.id] && answerKey(store[a.id]) !== answerKey(a)).length;
}
export function sheetPlan(pack, answerStore, state, opts = {}) {
  if (pack?.type !== 'changeList') throw new Error('pack.type 必須為 changeList');
  // moneyOptions：[確認入帳, 不入帳, 修改後入帳]；第三項可省（J1 單元 9 起確認單收支行可修改後入帳）
  if (!Array.isArray(opts.moneyOptions) || ![2, 3].includes(opts.moneyOptions.length)) throw new Error('moneyOptions 必須有兩或三項');
  const inputId = pack.sheet.inputId, header = { ...pack.sheet };
  const steps = [], skipped = [], changed = [], missingRequired = [], invalid = [], droppedLinks = [];
  const overrides = object(answerStore?.sheet) ? answerStore.sheet : {};
  const checks = {
    formType: v => typeof v === 'string', actorIds: v => Array.isArray(v) && v.every(x => typeof x === 'string'),
    basisDate: v => v === '' || SCHEMA.isDay(v), basisAssumed: v => typeof v === 'boolean', parent: v => typeof v === 'string'
  };
  for (const [key, check] of Object.entries(checks)) if (Object.hasOwn(overrides, key)) {
    if (check(overrides[key])) {
      if (!(['basisDate', 'basisAssumed'].includes(key) && overrides.basisDate === '' && overrides.basisAssumed === false)) header[key] = overrides[key];
    }
    else invalid.push({ rowId: 'sheet', reason: key });
  }
  if (SCHEMA.isDay(overrides.basisDate)) header.basisAssumed = false;
  else if (overrides.basisAssumed === true) header.basisDate = '';
  const answers = object(answerStore?.answers) ? answerStore.answers : {}, questions = list(pack.questions), prepared = [];
  const applied = new Set(list(opts.applied)), deferredActors = new Set();
  // J1 單元 10（OD-27）：已「不採用」定案的行與已套用的一樣不再處理
  const finalSkipped = new Set(list(opts.skipped));
  const trialOpts = { inputId, now: opts.now, newestDate: opts.newestDate };
  for (const q of questions) {
    if (applied.has(q.id) || finalSkipped.has(q.id) || q.closed && !q.reopened) continue;
    let answer = answers[q.id]; const original = q.row;
    const required = SCHEMA.rowMustAnswer(q);
    let choice = answer?.choice || (['accept', 'skip', 'edit', 'retarget'].includes(answer?.value) ? answer.value : undefined);
    if (q.kind === 'money') {
      const explicitChoice = answer?.choice;
      if (explicitChoice != null && !['', 'accept', 'skip'].includes(explicitChoice)) { invalid.push({ rowId: q.id, reason: '收支選擇不正確' }); continue; }
      const value = answer?.value;
      if (value == null || value === '') { if (required) missingRequired.push(q.id); continue; }
      if (!opts.moneyOptions.includes(value)) { invalid.push({ rowId: q.id, reason: '收支選項不正確' }); continue; }
      choice = value === opts.moneyOptions[1] ? 'skip' : 'accept';
      if (explicitChoice && explicitChoice !== choice) { invalid.push({ rowId: q.id, reason: '收支選擇不一致' }); continue; }
    } else if (!choice) {
      if (required) { missingRequired.push(q.id); continue; }
      choice = 'accept';
    }
    if (choice === 'skip') { skipped.push(q.id); continue; }
    if (!['accept', 'edit', 'retarget'].includes(choice)) { invalid.push({ rowId: q.id, reason: '選擇不正確' }); continue; }
    if (q.kind === 'money') { prepared.push({ q, choice, edit: opts.moneyOptions[2] && answer?.value === opts.moneyOptions[2] ? answer.edit : null }); continue; }
    if (!object(original)) { invalid.push({ rowId: q.id, reason: '行資料不正確' }); continue; }
    const row = { ...original, actorIds: [...list(original.actorIds)] }, kind = kindOf(row.kind);
    if (choice === 'retarget' && answer.target === row.target && !(['newActor', 'newTerm'].includes(row.kind) && row.op === 'add')) choice = 'accept';
    if (row.kind === 'newActor' && row.op === 'add' && choice === 'accept' && !row.similarTo) {
      const match = matchActorName(list(state.company?.actors), row.to?.name, { filter: isLive });
      const actor = match && list(state.company?.actors).find(a => a.id === match.id);
      if (actor) { deferredActors.add(q.id); changed.push({ rowId: q.id, reason: 'similar', now: { op: 'similar', similarTo: match.id, similarName: actor.name } }); continue; }
    }
    if (original.op === 'elsewhere' && opts.elsewhereGone?.has(q.id)) {
      if (row.target === 'new') changed.push({ rowId: q.id, reason: 'op', now: { op: 'add', from: null } });
      else {
        const record = recordOf(state, kind, row.target, row.parent);
        if (kind !== 'nextAction' && !available(record)) changed.push({ rowId: q.id, reason: 'gone', now: { op: '', from: null } });
        else changed.push({ rowId: q.id, reason: 'op', now: { op: trialRow(state, { ...original, op: 'update' }, trialOpts).op, from: record[row.field] ?? null } });
      }
      continue;
    }
    // 先以出單原樣核對，再套用創辦人的更改。
    if (choice !== 'retarget' && row.target && row.target !== 'new' && ['todo', 'assumption', 'milestone', 'nextAction', 'actor'].includes(kind) && !['elsewhere', 'misc'].includes(row.op)) {
      const record = recordOf(state, kind, row.target, row.parent);
      if (kind !== 'nextAction' && !available(record)) { changed.push({ rowId: q.id, reason: 'gone', now: { op: '', from: null } }); continue; }
      // 乙2 單元 6：過時未答的單——出單時的期地址此刻已不合（不是重複站、每月日改了、首期日沒有了）即不寫，交創辦人重新確認。
      // 審閱丙 4：作答「改」另揀一期的照收——改後的值由下面 validEdit 按現時地址核對，處理種類按改後的值重算（舊地址的試算已無意義，不比較）
      const stalePeriod = row.kind === 'milestone' && row.field === 'period' && !!original.to && !!periodProblem(record, state, original.to);
      if (stalePeriod && choice !== 'edit') { changed.push({ rowId: q.id, reason: 'period', now: { op: '', from: null } }); continue; }
      if (row.field && !stalePeriod) {
        const from = record[row.field] ?? null, op = trialRow(state, original, trialOpts).op;
        if (!sameValue(kind, row.field, from, original.from)) { changed.push({ rowId: q.id, reason: 'from', now: { op, from } }); continue; }
        if (op !== original.op && !(['timeline', 'reinforce'].includes(op) && ['timeline', 'reinforce'].includes(original.op))) { changed.push({ rowId: q.id, reason: 'op', now: { op, from } }); continue; }
      }
    }
    if (row.dateFrom !== 'item') {
      if (SCHEMA.isDay(overrides.basisDate)) { row.basisDate = overrides.basisDate; row.basisAssumed = false; }
      else if (overrides.basisAssumed === true) { row.basisDate = ''; row.basisAssumed = true; }
    }
    if (choice === 'edit') {
      // 頁面照抄整行再改：minutesSource、who 不是創辦人可改的欄，先剔走才核對，下面照原行補回（SYN-G3-1）
      if (row.kind === 'followUp' && object(answer.to)) { const { minutesSource, who, ...editable } = answer.to; answer = { ...answer, to: editable }; }
      if (!validEdit(row, answer.to, state)) { invalid.push({ rowId: q.id, reason: '修改值不正確' }); continue; }
      row.to = typeof answer.to === 'string' && ['text', 'action', 'title', 'role'].includes(row.field) ? answer.to.trim()
        : object(answer.to) ? { ...answer.to, ...(typeof answer.to.action === 'string' ? { action: answer.to.action.trim() } : {}), ...(typeof answer.to.name === 'string' ? { name: answer.to.name.trim() } : {}), ...(row.kind === 'followUp' && row.to?.minutesSource ? { minutesSource: row.to.minutesSource } : {}), ...(row.kind === 'followUp' && row.to?.who && answer.to.by === 'other' ? { who: row.to.who } : {}) } : answer.to;
    }
    if (row.kind === 'milestone' && row.field === 'period' && !row.to) { missingRequired.push(q.id); continue; }   // 乙2 單元 6：未揀哪一期不寫
    // 乙2 單元 6：創辦人在表頭把日期改到另一個月（或改為日期不明，審閱丙 10）而沒有在這一行揀期：不按舊月份寫，要他揀哪一期
    if (row.kind === 'milestone' && row.field === 'period' && choice !== 'edit' && row.dateFrom !== 'item'
      && (SCHEMA.isDay(overrides.basisDate) ? overrides.basisDate.slice(0, 7) !== String(row.to).slice(0, 7) : overrides.basisAssumed === true)) { missingRequired.push(q.id); continue; }
    if (choice === 'retarget' && row.kind === 'newActor' && row.op === 'add') {
      const target = resolveActorId(list(state.company?.actors), answer.target);
      if (!target || !available(recordOf(state, 'actor', target))) { invalid.push({ rowId: q.id, reason: '配對對象不正確' }); continue; }
      row.op = 'alias'; row.target = target;
    } else if (choice === 'retarget' && row.kind === 'newTerm' && row.op === 'add') {
      if (typeof answer.target !== 'string' || !list(state.company?.terms).some(term => term?.id === answer.target)) { invalid.push({ rowId: q.id, reason: '配對名稱不正確' }); continue; }
      row.op = 'alias'; row.target = answer.target;
    } else if (choice === 'retarget') {
      const target = answer.target, record = recordOf(state, kind, target);
      if (!['todo', 'assumption', 'milestone'].includes(kind) || typeof target !== 'string' || !target || target !== 'new' && !available(record) || target === 'new' && row.kind !== 'followUp') {
        invalid.push({ rowId: q.id, reason: '配對對象不正確' }); continue;
      }
      if (target === 'new') {
        const action = object(answer.to) && Object.hasOwn(answer.to, 'action') ? answer.to.action : row.action;
        const date = object(answer.to) && Object.hasOwn(answer.to, 'date') ? answer.to.date : (object(row.to) ? row.to.date : row.to);
        if (!text(action) || !SCHEMA.isDay(date) && date !== '') { invalid.push({ rowId: q.id, reason: '新增工作所需資料不足' }); continue; }
        row.to = { ...(object(row.to) && row.to.by === 'other' ? { by: 'other', ...(row.to.who ? { who: row.to.who } : {}) } : {}), action: action.trim(), date }; row.field = ''; row.op = 'add';
      } else {
        if (row.kind === 'followUp') { row.to = object(row.to) ? row.to.date : row.to; row.field = 'dueAt'; }
        row.from = row.field ? record[row.field] ?? null : null;
        if (row.kind === 'followUp' && row.to === '') row.to = row.from ?? '';   // 未定日期的行連到現有工作：不清走它的日子
      }
      row.target = target;
    }
    if (row.target && row.target !== 'new' && row.field && !['elsewhere', 'misc'].includes(row.op)) {
      row.op = trialRow(state, row, trialOpts).op;
      if (choice === 'accept' && ['timeline', 'reinforce'].includes(original.op) && ['timeline', 'reinforce'].includes(row.op)) row.op = original.op;
    }
    if (['update', 'close', 'timeline'].includes(row.op) && row.target !== 'new' && !row.field && ['todo', 'assumption', 'milestone', 'nextAction', 'actor'].includes(kind)) {
      invalid.push({ rowId: q.id, reason: 'noField' }); continue;
    }
    if (row.kind === 'followUp' && row.op === 'add' && (!object(row.to) || typeof row.to.action !== 'string' || !row.to.action.trim() || !SCHEMA.isDay(row.to.date) && row.to.date !== '')) {
      invalid.push({ rowId: q.id, reason: '新增工作所需資料不足' }); continue;
    }
    prepared.push({ q, row, choice });
  }
  // 因作答出錯、相似或必答未答而未成為步驟的新對象，連同依賴行須重新確認。
  for (const q of questions) if (q.row?.kind === 'newActor' && q.row.op === 'add' && !applied.has(q.id) && !prepared.some(x => x.q.id === q.id)
    && !skipped.includes(q.id) && (answers[q.id]?.choice || answers[q.id]?.value) !== 'skip' && !(q.closed && !q.reopened)
    && !list(list(state.inputs).find(input => input.id === inputId)?.sheetSkipped?.[pack.id]).includes(q.id)) deferredActors.add(q.id);
  const deferredRows = new Map();
  let added;
  do {
    added = false;
    for (const { q, row } of prepared) {
      if (deferredRows.has(q.id)) continue;
      const linked = list(row?.actorIds).find(id => typeof id === 'string' && id.startsWith('row:') && deferredActors.has(id.slice(4)));
      if (!linked) continue;
      deferredRows.set(q.id, linked.slice(4));
      if (row?.kind === 'newActor' && row.op === 'add') deferredActors.add(q.id);
      added = true;
    }
  } while (added);
  const actorRows = prepared.filter(x => !deferredRows.has(x.q.id) && x.row?.kind === 'newActor' && ['add', 'alias'].includes(x.row.op));
  const actorIds = new Map(actorRows.map(x => [x.q.id, x.row.op === 'alias' ? x.row.target : nextActorId(inputId, x.q.id)]));
  for (const q of questions) if (applied.has(q.id) && q.row?.kind === 'newActor' && q.row.op === 'add') {
    const answer = answers[q.id], choice = answer?.choice || answer?.value;
    const target = choice === 'retarget' ? resolveActorId(list(state.company?.actors), answer.target) : nextActorId(inputId, q.id);
    if (target) actorIds.set(q.id, target);
  }
  const actorNames = new Map(list(state.company?.actors).map(x => [x.id, x.name || '']));
  for (const q of questions) if (actorIds.has(q.id)) {
    const preparedActor = actorRows.find(x => x.q.id === q.id);
    actorNames.set(actorIds.get(q.id), preparedActor?.row.to?.name ?? answers[q.id]?.to?.name ?? q.row.to?.name ?? '');
  }
  const ordered = [...prepared.filter(x => x.row?.kind === 'newActor'), ...prepared.filter(x => x.row?.kind !== 'newActor')];
  for (const { q, row, choice, edit } of ordered) {
    if (deferredRows.has(q.id)) { changed.push({ rowId: q.id, reason: 'linkedSimilar', now: { op: 'similar', ofRow: deferredRows.get(q.id) } }); continue; }
    if (q.kind === 'money') { steps.push({ rowId: q.id, kind: 'money', op: 'add', money: q.money, ...(edit ? { edit } : {}) }); continue; }
    const actors = [];
    for (const id of row.actorIds) {
      if (typeof id === 'string' && id.startsWith('row:')) {
        const resolved = actorIds.get(id.slice(4));
        if (resolved) actors.push(resolved); else droppedLinks.push({ rowId: q.id, ref: id });
      } else if (row.kind === 'assumption' && typeof id === 'string' && id || list(state.company?.actors).some(actor => actor?.id === id && !actor.mergedInto && actor.status !== 'inactive')) actors.push(id);
      else droppedLinks.push({ rowId: q.id, ref: id });
    }
    let target = row.target;
    if (row.op === 'add' && row.kind === 'followUp') target = followUpTaskId(inputId, q.id);
    else if (row.kind === 'newActor' && row.op === 'add') target = actorIds.get(q.id);
    const voiceActor = row.kind === 'assumption' ? assumptionActorId(state, row) || assumptionActorId(state, { ...row, actorIds: actors }) : undefined;
    const voiceHistory = voiceActor && list(recordOf(state, 'assumption', target)?.history).filter(h => h?.field === 'grade' && h.actorId === voiceActor && !h.stale).at(-1);
    const sameGradeVoice = row.kind === 'assumption' && row.field === 'grade' && row.against !== true && voiceActor && sameValue('assumption', 'grade', recordOf(state, 'assumption', target)?.grade, row.to);
    const newVoice = sameGradeVoice || row.kind === 'assumption' && row.op === 'reinforce' && voiceActor && (!voiceHistory || voiceHistory.to !== row.to || voiceHistory.against === true);
    const how = sameGradeVoice ? 'reinforce' : row.against === true ? 'update' : row.op === 'add' ? 'add' : ['milestone', 'taskDone'].includes(row.kind) ? 'status' : row.op === 'reinforce' ? 'reinforce' : row.corrects ? 'correct' : 'update';
    let change = null;
    if (['followUp', 'taskDone', 'assumption', 'milestone', 'nextAction', 'actorUpdate'].includes(row.kind) && ['add', 'update', 'close', 'reinforce', 'timeline'].includes(row.op) && (row.op !== 'timeline' || row.target && row.target !== 'new')) {
      change = { kind: kindOf(row.kind), id: target, how, basisDate: row.basisDate, basisAssumed: row.basisAssumed,
        source: { kind: 'input', id: inputId }, by: opts.by === 'zero' ? 'zero' : 'founder', ...(opts.by === 'zero' ? {} : { confirmed: true }) };
      if (newVoice) change.voiceOnly = true;
      if (row.kind === 'assumption') {
        const actorId = assumptionActorId(state, row) || assumptionActorId(state, { ...row, actorIds: actors });
        if (actorId) change.actorId = actorId;
        if (row.against === true) change.against = true;
      }
      if (how === 'add' && row.kind === 'followUp') {
        // J7：由對方做的事，標題寫明等誰（日程、看板及交給 Zero 的資料都讀標題），免得看成你要做；事項本身已有姓名就不重複
        const waitWho = row.to.by === 'other' ? String(row.to.who || row.ownerText || '').trim() : '', act = row.to.action.replace(/\s+/g, ' ').trim();
        const label = waitWho && !act.includes(waitWho) ? `等${waitWho}：${act}` : act;
        const parent = row.to.station || row.parent;
        change.record = { id: target, title: label.length > 40 ? label.slice(0, 39) + '…' : label, owner: row.to.owner && ownerOk(state, row.to.owner) ? row.to.owner : 'founder', status: 'planned', dueAt: row.to.date,
          ...(parent && parent !== 'ops' && list(state.milestones).some(m => m.id === parent) ? { milestoneId: parent } : {}),
          fromInput: inputId, ...(row.to.minutesSource ? { minutesSource: row.to.minutesSource } : {}), ...(SCHEMA.isDay(row.basisDate) ? { basisDate: row.basisDate } : {}), actorIds: actors,
          ...(row.to.by === 'other' ? { waitFor: { kind: 'external', who: (row.to.who || row.ownerText || actorNames.get(actors[0]) || '').trim(), ...(actors.length ? { actorId: actors[0] } : {}) } } : {}) };
      } else if (how !== 'reinforce' || newVoice) change.set = { [row.field]: row.to };
    }
    steps.push({ rowId: q.id, kind: row.kind, op: row.op, how, target, field: row.field, from: row.from, to: row.to,
      actorIds: actors, basisDate: row.basisDate, basisAssumed: row.basisAssumed, parent: row.kind === 'followUp' && row.op === 'add' ? row.to.station || row.parent : row.parent,
      ...(row.kind === 'nextAction' && SCHEMA.isDay(row.actionDate) ? { actionDate: row.actionDate } : {}),
      founderEdited: choice === 'edit' || choice === 'retarget', change });
  }
  return { header, steps, skipped, changed, missingRequired, invalid, droppedLinks };
}

export function sheetConfirmable(plan) {
  return plan.missingRequired.length === 0 && plan.invalid.length === 0;
}
