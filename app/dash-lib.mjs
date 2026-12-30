// CrewZero 營運監察台：畫面資料（唯一計算處）。伺服器 GET /api/dashboard 回傳呢個函數嘅結果，頁面只負責畫。
// 兩個來源合併，頁面唔分「示範」定「真實」：
//   (a) ledger/state.json（帳本；有就用，欄位逐項合併，冇嘅欄位當空）
//   (b) 原型現有檔：company/page.json（公司概覽）、ledger/confirmed.json（成頁確認）、asks/（問題包）、ledger/status.json（AI 工作）、adapter-cert.json（AI 設定）
// 示範帳本（state.demo = true）嘅時間寫成相對值（例如 "@-3d"、"@+5d 21:00"、"@wed"），讀嘅時候按今日推算，示範資料唔會過期。
import { writeNextAction } from './next-action-lib.mjs';
import { typeFixed } from './form-type.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { itemList, activeDealActors, applyChange, milestoneInactive, demoteNextMilestone, nextActionStrict, nextActionRecords, putNextAt, promoteActions } from './item-ops.mjs';
export { milestoneInactive };
import { routeFieldsOf, routeStep, applyRoute, hasRoute, routeEdit, routeRevert, routeEntries, waitingOn, countsTowardGoal, stationRoute, orderBasis } from './route-rules.mjs';
import { canPrepare, prepareNote, prepareStations, listActions, pickStation, keepOnly, currentStation } from './line-actions.mjs';
import { listShown } from './minutes-lib.mjs';
import { isMinutesFileName } from './minutes-check.mjs';
import { shellLockAlive } from './store-lib.mjs';
import { factKey } from './fact-ops.mjs';
const SCHEMA = createRequire(import.meta.url)('./schema.js');
import { hosts, modelCandidates, modelName } from './host-lib.mjs';
import { isInboxAttachment, isOutputMd, NAMES, BIZ_TYPES, readJSON, listPacks, loadPack, loadAnswers, localIso, pad, clockNow, readLog } from './ask-lib.mjs';
import { loadBrain } from './brain-lib.mjs';
import { applyActorOp, ACTOR_OPS, ownerKind, ownerView, peopleView, ownershipOf, actorsMentioned, GAP_DAYS, peopleSyncKey, resolveActorId } from './people-ops.mjs';
import { applyTermOp } from './terms-ops.mjs';
import { rhythmOf, nextRunAt, nextWeekday, isRunDay, scheduleEligibility, slotClosed, isSlotRun, runEnding, runUnfinished } from './rhythm-lib.mjs';
import { PACES, PACE_KEYS, PACE_ESTIMATE, PACE_OPS, paceKey, fuseOf, itemsCapOf, countedItems, countStarts, runIdsOfDay, workDayOf, proofreadStarts, applyPaceOps, addDays, SPRINT_MAX_DAYS, sprintDefaultUntil, unreadCount, freePlan, orderCanDo, actionKeyOf, freeFailDays, FREE_RULE } from './pace-lib.mjs';
import { readMoney, listImportBatches, withdrawnMoneyLive } from './money-store.mjs';
import { samePeriodMetrics, monthCountedIds, compareMonths, cashRunway, goalProgress, trend as moneyTrend, topUnlistedPayers, payerStats, monthMetrics, liveRecords, hasEvidence, recordFlags, openImportBatches } from './money-lib.mjs';
import { readCanvas } from './canvas-store.mjs';
import { factMergeOn } from './features.mjs';

// 公司標誌：創辦人自己上載嘅 data/company/logo.<png|jpg|webp>（伺服器先寫得入）；有幾個就用最新嗰個。
// v 係修改時間，頁面用嚟分辨換咗新圖；冇就 null。
export const LOGO_EXTS = ['png', 'jpg', 'webp'];
// J3 單元 B（OD-34）：里程碑不活躍＝已封存、已撤回或待處理（與 run.mjs markRequest、item-ops forZero、server 新增團隊成員同一定義）。
// 創辦人要親身做的事（首頁清單、業務路徑日程「你要做」）不列不活躍里程碑名下的工作；沒有連里程碑的照列
export const taskUnderInactiveMilestone = (state, task) => { const id = task && task.milestoneId; return !!id && milestoneInactive(((state && state.milestones) || []).find(m => m && m.id === id)); };
export function companyLogo(DIR) {
  let best = null;
  for (const ext of LOGO_EXTS) {
    const file = path.join(DIR.company, 'logo.' + ext);
    try { const s = fs.statSync(file); if (s.isFile() && (!best || s.mtimeMs > best.v)) best = { file, ext, v: Math.round(s.mtimeMs) }; } catch { }
  }
  return best;
}

// 日常工作的進度只從同一個外殼紀錄及帳本計算。
function dailyProgress(DIR, run) {
  const state = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {};
  const runs = Array.isArray(state.runs) ? state.runs : [];
  const steps = Array.isArray(run.steps) ? run.steps : [];
  const itemSteps = steps.map(s => ({ s, match: /^ai(\d*)$/.exec(s.key || '') })).filter(x => x.match).sort((a, b) => (Number(b.match[1]) || 1) - (Number(a.match[1]) || 1));
  const current = itemSteps[0], item = current ? Number(current.match[1]) || 1 : 0;
  const prep = [...steps].reverse().find(s => ['people', 'brain-checkup', 'brain-opportunities'].includes(s.key) && s.state === 'running');
  const phase = item ? 'item' : prep ? ({ people: 'people', 'brain-checkup': 'checkup', 'brain-opportunities': 'opportunities' })[prep.key] : '';
  let lines = []; try { lines = fs.readFileSync(path.join(DIR.ledger, 'ai-starts.log'), 'utf8').split(/\r?\n/); } catch {}
  const starts = lines.map(line => {
    const [time, type, name] = line.split('\t');
    if (!name || !(name === run.id || name.startsWith(run.id + '-'))) return null;
    const suffix = name.slice(run.id.length);
    const n = /^-i(\d+)(?:-|$)/.exec(suffix);
    const preparation = /^-(people|checkup|opportunities)(?:-|$)/.test(suffix);
    return { time, type, item: preparation ? 0 : n ? Number(n[1]) : 1 };
  }).filter(Boolean);
  const day = workDayOf(run.startedAt);
  const todayRuns = runs.filter(r => r && (r.workDay || workDayOf(r.startedAt)) === day);
  const done = countedItems(todayRuns.flatMap(r => Array.isArray(r.items) ? r.items : [])).length;
  const currentRun = todayRuns.find(r => r.id === run.id);
  const before = done - countedItems(currentRun && Array.isArray(currentRun.items) ? currentRun.items : []).length;
  const cap = itemsCapOf(state), pace = paceKey(state);
  // 「上一件用時」只取每日工作（交入、確認單等其他工作的用時不同，不作估計）
  const completed = runs.filter(r => r && ['rhythm', 'interview', 'on-demand'].includes(r.type)).flatMap(r => Array.isArray(r.items) ? r.items : []).filter(i => i && i.ending === 'artifact' && Number.isFinite(Date.parse(i.startedAt)) && Number.isFinite(Date.parse(i.endedAt)) && Date.parse(i.endedAt) >= Date.parse(i.startedAt)).sort((a,b) => Date.parse(b.endedAt) - Date.parse(a.endedAt));
  const lastDurationSeconds = completed.length ? Math.round((Date.parse(completed[0].endedAt) - Date.parse(completed[0].startedAt)) / 1000) : undefined;
  return { phase, item, starts, ...(current?.s.taskTitle ? { taskTitle: current.s.taskTitle, taskId: current.s.taskId } : {}), ...(current?.s.free ? { free: true, ...(current.s.action ? { action: String(current.s.action) } : {}) } : {}), done, cap, pace, max: Math.max(1, cap - before), ...(lastDurationSeconds === undefined ? {} : { lastDurationSeconds }) };
}

// 頁頭同各畫面共用：只在外殼程序仍然存在時，才把 status.json 的 running
// 記錄顯示為真正工作中；遺留的狀態檔不能自己變成「進行中」。
export function workStatus(DIR, { outerAlive = false, pending = [], status = null } = {}) {
  const shell = status || readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }) || { runs: [] };
  const running = outerAlive ? (shell.runs || []).find(r => r && r.state === 'running') : null;
  const activeFiles = new Set(running && Array.isArray(running.replyFiles) ? running.replyFiles : []);
  const files = Array.isArray(pending) ? pending : [];
  const step = running && (running.steps || []).find(s => s && s.key === 'ai');
  const ended = (shell.runs || []).filter(r => r && r.state !== 'running').slice().sort((a,b) => String(b.endedAt || b.startedAt || '').localeCompare(String(a.endedAt || a.startedAt || '')))[0];
  const ledger = ended && ended.kind === 'rhythm' ? (readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).runs || [] : [];
  const record = ended && ledger.find(r => r && r.id === ended.id), its = record && Array.isArray(record.items) ? record.items : [];
  const lastEnded = ended ? { id: ended.id || '', kind: ended.kind || '', state: ended.state || '', label: ended.label || '', ...(ended.kind === 'rhythm' ? { items: its.length, outputs: its.filter(i => i && i.ending === 'artifact').length } : {}) } : null;
  return {
    lastEnded,
    running: running ? { id: running.id || '', label: String((step && step.label) || running.label || ''), startedAt: running.startedAt || '', kind: running.kind || '', ref: running.ref || '', ...(running.debatePass ? { debatePass: running.debatePass } : {}), ...(running.kind === 'rhythm' ? { progress: dailyProgress(DIR, running) } : {}) } : null,
    queued: files.filter(file => !activeFiles.has(file)).length
  };
}

const DAY = 86400000;
// 作業系統排程（MVP 規格第 2 節第 3 項）：登記標記 ledger/schedule.json；登記時嘅節奏同帳本而家嘅節奏唔同＝須重新登記
export const scheduleMark = DIR => readJSON(path.join(DIR.ledger, 'schedule.json'), null);
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const parseDay = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const daysBetween = (a, b) => Math.round((dayStart(b) - dayStart(a)) / DAY);
const isDay = s => { const d = parseDay(s); return !!d && ymd(d) === String(s || ''); };
// 待決事項標題截短（F2-8 用到；以前未定義，開關打開時 /api/home、/api/asks 回 500）
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const snoozeDays = (s, now) => {
  if (!s || !isDay(s.until) || !s.startedAt) return 0;
  const start = parseDay(String(s.startedAt).slice(0, 10)), end = parseDay(s.until);
  if (!start || !end) return 0;
  return Math.max(0, daysBetween(start, new Date(Math.min(dayStart(now).getTime(), end.getTime()))));
};

// 創辦人操作覆蓋：伺服器只追加 founder-ops.json；畫面立即套用，外殼下一次開工才合併入 state.json。
// 外殼中斷留下的批次同樣要顯示，已寫入帳本的操作則不可重播。
const founderOpsBatchTime = file => Number((/\.founder-ops-\d+-(\d+)\.json$/.exec(file) || [])[1]) || 0;
const founderOpsFiles = DIR => {
  let batches = [];
  try {
    batches = fs.readdirSync(DIR.ledger).filter(file => /^\.founder-ops-\d+-\d+\.json$/.test(file))
      .sort((a, b) => founderOpsBatchTime(a) - founderOpsBatchTime(b) || a.localeCompare(b)).map(file => path.join(DIR.ledger, file));
  } catch { }
  return batches;
};
// 隊列原貌（未按 state 去重）。讀取次序固定：founder-ops.json 先、再列批次檔，呼叫者須在其後才讀 state.json。
// 外殼合併是「改名 → 套用 → 存檔 → 刪批次檔」，所以此次序下，剛排隊的操作不是仍在隊列檔／批次檔，就是已寫入稍後才讀的 state.founderOpsDone。
export const readFounderOpsQueue = DIR => {
  const seen = new Set(), list = [], take = file => {
    const ops = readJSON(file, []);
    if (!Array.isArray(ops)) return;
    for (const op of ops) {
      if (!op || typeof op !== 'object' || op.id && seen.has(op.id)) continue;
      list.push(op);
      if (op.id) seen.add(op.id);
    }
  };
  take(path.join(DIR.ledger, 'founder-ops.json'));
  for (const file of founderOpsFiles(DIR)) take(file);
  return list;
};
// 現時公司概覽係咪已確認：重新交資料會搬走確認檔；舊確認檔冇 pageId 當有效
export const overviewIsCurrent = (page, confirmed) => !page?.page?.id || !!(confirmed && (!confirmed.pageId || confirmed.pageId === page.page.id));
export const filterFounderOps = (queue, state) => {
  const done = new Set(Array.isArray(state && state.founderOpsDone) ? state.founderOpsDone : []);
  return queue.filter(op => !(op.id && done.has(op.id)));
};
export const pendingFounderOps = (DIR, state) => filterFounderOps(readFounderOpsQueue(DIR), state);
// 伺服器核對用：隊列先讀、state.json 最後讀，兩者互相一致
export const readFounderOpsSnapshot = DIR => {
  const queue = readFounderOpsQueue(DIR), state = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  return { state, pending: filterFounderOps(queue, state) };
};
export function oneLinerOf(page, state) {
  const current = state?.company?.oneLiner;
  return typeof current === 'string' && current.trim() ? current : typeof page?.company?.oneLiner === 'string' ? page.company.oneLiner : '';
}
// 所有新欄可缺，舊資料沒有覆蓋檔時保持原有行為。
export function applyFounderOps(state, ops = []) {
  if (Array.isArray(ops)) ops = ops.filter(item => item?.op !== 'questionClose' && item?.op !== 'questionReopen');
  if (!Array.isArray(ops) || !ops.length) return state || {};
  let out = { ...(state || {}), founderSnoozes: { ...((state && state.founderSnoozes) || {}) }, founderSnoozeDays: { ...((state && state.founderSnoozeDays) || {}) }, targetOverride: { ...((state && state.targetOverride) || {}) }, targetOverrideBase: { ...((state && state.targetOverrideBase) || {}) }, targetOverrideAt: { ...((state && state.targetOverrideAt) || {}) }, goals: { ...((state && state.goals) || {}) } };
  if (out.goals.quarter && typeof out.goals.quarter === 'object') out.goals.quarter = { ...out.goals.quarter, ...(out.goals.quarter.target ? { target: { ...out.goals.quarter.target } } : {}) };
  if (state && state.company) out.company = { ...state.company };
  if (state && state.interviews) out.interviews = { ...state.interviews };
  if (Array.isArray(state && state.milestones)) out.milestones = state.milestones.map(m => ({ ...m }));
  if (Array.isArray(state && state.tasks)) out.tasks = state.tasks.map(t => ({ ...t }));
  for (const item of ops) {
    if (!item || typeof item !== 'object') continue;
    const value = item.value && typeof item.value === 'object' ? item.value : {};
    if (item.op === 'restore' && value.of === 'assumptionDrop' && value.overview && item.id) {
      const list = out.company?.assumptions || [], index = list.findIndex(a => a && a.id === item.target), record = list[index];
      const last = record?.history?.findLast(h => h.field === 'status' && !h.stale);
      if (!record || (record.history || []).some(h => h.source?.kind === 'op' && h.source.id === item.id) || record.status !== 'dropped' || last?.source?.kind !== 'overview' || last.to !== 'dropped') continue;
      const restored = last.from, next = { ...record, history: [...(record.history || []), { at: item.at || localIso(), by: 'founder', how: 'restore', field: 'status', from: 'dropped', to: restored, basisDate: isDay(String(item.at || '').slice(0, 10)) ? String(item.at).slice(0, 10) : '', basisAssumed: !isDay(String(item.at || '').slice(0, 10)), source: { kind: 'op', id: item.id }, op: 'restore' }] };
      if (restored == null || restored === '') delete next.status; else next.status = restored;
      out.company = { ...out.company, assumptions: list.slice() }; out.company.assumptions[index] = next;
      continue;
    }
    // 嚴重缺陷 R4-09：「照建議開始」已收到而外殼未合併：名單不再出按鈕，改寫「已收到，等 Zero 開始」（免得創辦人再按而被拒）
    if (item.op === 'prospectStart' && typeof item.target === 'string') {
      const list = out.company && Array.isArray(out.company.actors) ? out.company.actors : null, at = list ? list.findIndex(a => a && a.id === item.target) : -1;
      if (at >= 0) { out.company = { ...out.company, actors: list.slice() }; const actor = { ...list[at], suggestStarting: String(value.title || '') }; delete actor.suggestNext; out.company.actors[at] = actor; }
      continue;
    }
    const basisDate = isDay(String(item.at || '').slice(0, 10)) ? String(item.at).slice(0, 10) : '', basisAssumed = !basisDate;
    // 乙2 單元 5：改先後（F14）、停做連新先後（F05）及其還原。計劃只由 route-rules.mjs 出（routeEdit 核基準及整份候選；routeRevert 現值仍等於寫入值的才還原），
    // 這裏逐站逐欄寫入，每欄一筆歷史（開工同步 keepRouteFields 憑它不蓋回；還原及稽核憑它找回）；不合即整項不寫。看板預覽與外殼合併同用這一段。
    const routeUndo = item.op === 'restore' && value.of === 'routeOrder';
    if (item.op === 'routeOrder' || routeUndo) {
      if (typeof item.id !== 'string' || !item.id || !Array.isArray(out.milestones)) continue;
      if (out.milestones.some(m => (m.history || []).some(h => h && h.source && h.source.kind === 'op' && h.source.id === item.id))) continue;   // 重播不重寫
      const at = item.at || localIso();
      const plan = routeUndo ? routeRevert(out.milestones, routeEntries(out.milestones, value.opId)) : routeEdit(out.milestones, value, { at });
      if (plan.problems.length || !plan.writes.length) continue;
      for (const w of plan.writes) {
        const m = out.milestones.find(x => x && x.id === w.id);
        if (w.to == null) delete m[w.field]; else m[w.field] = structuredClone(w.to);
        if (w.field === 'archivedAt') { if (w.to == null) delete m.archivedBy; else m.archivedBy = 'founder'; }
      }
      // 先按新先後重算開站及退回，才補這個操作的歷史：否則這幾筆歷史會被當成該站「其後的創辦人紀錄」，令系統開的站條件不成立亦不退（第二節第 18 行）
      applyRoute(out.milestones, { at, source: { kind: 'op', id: item.id }, tasks: out.tasks, route: hasRoute(out) });
      for (const w of plan.writes) {
        const m = out.milestones.find(x => x && x.id === w.id);
        m.history = [...(m.history || []), { at, by: 'founder', how: routeUndo ? 'restore' : w.field === 'archivedAt' ? 'status' : 'update', field: w.field, from: w.from, to: w.to, basisDate, basisAssumed, source: { kind: 'op', id: item.id }, op: item.op, ...(routeUndo ? { of: 'routeOrder', restoredOp: value.opId } : {}) }];
      }
      out = promoteActions(out);
      continue;
    }
    const spec = {
      taskDone: ['todo', 'status', 'status', 'done'], taskCancel: ['todo', 'status', 'status', 'cancelled'],
      taskRetitle: ['todo', 'correct', 'title', value.title], milestoneUndone: ['milestone', 'correct', 'state', 'active'],
      milestoneArchive: ['milestone', 'status', 'archivedAt', String(item.at || localIso()).slice(0, 10)],
      milestoneRestore: ['milestone', 'restore', 'archivedAt', undefined], assumptionGrade: ['assumption', 'correct', 'grade', value.grade],
      assumptionDrop: ['assumption', 'status', 'status', 'dropped']
    };
    const original = item.op === 'restore' ? spec[value.of] : spec[item.op];
    // 乙2 單元 5（F05，不設例外）：有站以 dependsOn 等這站，停做要連新先後一併確認（routeOrder 帶 stop），單獨停做不寫、亦不自動開後站；沒有顯式依賴的照舊
    if ((item.op === 'milestoneArchive' || (item.op === 'restore' && value.of === 'milestoneRestore')) && typeof item.target === 'string' && waitingOn(out.milestones, item.target).length) continue;
    if (original && typeof item.id === 'string' && item.id && typeof item.target === 'string') {
      const [kind, operation, field, intended] = original;
      const rows = kind === 'todo' ? out.tasks : kind === 'milestone' ? out.milestones : out.company?.assumptions;
      const record = (rows || []).find(r => r && r.id === item.target);
      if (!record) continue;
      const prior = item.op === 'restore' ? (record.history || []).find(h => h.source?.kind === 'op' && h.source.id === value.opId && h.field === field && h.op === value.of) : null;
      if (item.op === 'restore' && (!prior || JSON.stringify(record[field]) !== JSON.stringify(prior.to))) continue;
      if ((record.history || []).some(h => h.source?.kind === 'op' && h.source.id === item.id)) continue;
      const at = item.at || localIso(), nextValue = prior ? prior.from : intended;
      const extras = kind === 'todo' ? ['doneAt', 'cancelledAt', 'confirmedBy', 'acceptedBy'] : kind === 'milestone' ? ['doneAt', 'doneEvidence', 'doneInputId', 'doneCounterpartIds', 'archivedBy'] : [];
      const before = Object.fromEntries(extras.filter(k => Object.hasOwn(record, k)).map(k => [k, record[k]]));
      const result = applyChange(out, { kind, id: item.target, how: prior ? 'restore' : operation, set: { [field]: nextValue }, source: { kind: 'op', id: item.id }, by: 'founder', confirmed: true }, { now: at });
      if (result.result === 'duplicate') continue;
      out = result.state;
      const target = (kind === 'todo' ? out.tasks : kind === 'milestone' ? out.milestones : out.company.assumptions).find(r => r.id === item.target);
      let entry = (target.history || []).findLast(h => h.source?.kind === 'op' && h.source.id === item.id && h.field === field);
      // 統一函數把近似文字或空值視為相同；頁面要求的精確更正仍須記錄。
      if (!entry) {
        target.history = (target.history || []).filter(h => !(h.source?.id === item.id && h.how === 'reinforce'));
        entry = { at, by: 'founder', how: prior ? 'restore' : operation, basisDate, basisAssumed, source: { kind: 'op', id: item.id }, field, from: record[field], to: nextValue };
        target.history.push(entry); target[field] = nextValue;
      }
      entry.basisDate = basisDate; entry.basisAssumed = basisAssumed;
      entry.op = item.op; entry.extraBefore = before;
      if (prior) {
        for (const k of extras) { if (Object.hasOwn(prior.extraBefore || {}, k)) target[k] = prior.extraBefore[k]; else delete target[k]; }
      } else if (item.op === 'taskDone') { target.doneAt = at; target.confirmedBy = 'founder'; if (target.needsAcceptance) target.acceptedBy = 'founder'; }
      else if (item.op === 'taskCancel') target.cancelledAt = at;
      else if (item.op === 'milestoneUndone') {
        for (const k of ['doneAt', 'doneEvidence', 'doneInputId', 'doneCounterpartIds']) delete target[k];
        demoteNextMilestone(out.milestones, target, { at, source: { kind: 'op', id: item.id }, tasks: out.tasks, route: hasRoute(out) });
      }
      else if (item.op === 'milestoneArchive') target.archivedBy = 'founder';
      else if (item.op === 'milestoneRestore') { delete target.archivedAt; delete target.archivedBy; }
      if (nextValue == null) delete target[field];
      // 乙2 單元 2：看板的停做、還原、恢復、未完成都經同一規則重算開站及退回（用操作時間，重播結果相同），再按可準備資格升位
      if (kind === 'milestone') {
        if (item.op !== 'milestoneUndone') applyRoute(out.milestones, { at, source: { kind: 'op', id: item.id }, tasks: out.tasks, route: hasRoute(out) });
        out = promoteActions(out);
      }
      continue;
    }
    // 揀先為哪一站準備（需求 D19）：只換今日準備的位置，不改任何一站的內容；換不到（站已不可準備、動作已取消）即不變
    if (item.op === 'prepareFor') { out = pickStation(out, value.station); continue; }
    // 乙1 單元 5：對下一個對外動作的操作按站。value.station（還原鍵一律帶）或 value.milestoneId 指站：改期、取消、還原取消用嚴格找；
    // 定下一步（setNext）的 milestoneId 是要寫的欄，不作地址：沒有 station 即原位（舊畫面的修改框改的是原位那張卡）。舊操作沒有站即原位。寫後升位。
    const naOps = ['reschedule', 'cancelNext', 'setNext'].includes(item.op) || (item.op === 'restore' && value.of === 'cancelNext');
    const naHasSt = Object.hasOwn(value || {}, 'station'), naSt = naHasSt ? value.station : value?.milestoneId;
    const naAddr = !naOps ? null : naHasSt || (item.op !== 'setNext' && Object.hasOwn(value || {}, 'milestoneId')) ? nextActionStrict(out, naSt) : { where: 'primary', index: -1, record: out.company && out.company.nextExternalAction || null };
    const current = naAddr && naAddr.record && typeof naAddr.record === 'object' ? naAddr.record : null;
    const naOpDone = !!item.id && nextActionRecords(out).some(r => (r?.history || []).some(h => h.source?.kind === 'op' && h.source.id === item.id));
    const putNext = rec => { out = promoteActions(putNextAt(out, naAddr, rec)); };
    const writeFields = (record, fields, outcomeField) => {
      if (item.id && (record.history || []).some(h => h.source?.kind === 'op' && h.source.id === item.id)) return;
      const at = item.at || localIso(), history = [...(record.history || [])];
      for (const [field, to] of Object.entries(fields)) {
        const from = record[field];
        if (JSON.stringify(from) === JSON.stringify(to)) continue;
        history.push({ at, by: 'founder', how: 'update', field, from: from === undefined ? null : from, to: to === undefined ? null : to, basisDate, basisAssumed, source: { kind: 'op', id: item.id || '' }, ...(field === outcomeField && from ? { outcome: 'superseded' } : {}) });
        if (to === undefined) delete record[field]; else record[field] = to;
      }
      if (history.length === (record.history || []).length) {
        const field = Object.keys(fields).at(-1), value = record[field];
        history.push({ at, by: 'founder', how: 'update', field, from: value === undefined ? null : value, to: value === undefined ? null : value, basisDate, basisAssumed, source: { kind: 'op', id: item.id || '' } });
      }
      record.history = history;
    };
    // J1 單元 7：下一個對外動作經唯一寫入函數（next-action-lib.mjs writeNextAction）
    const changeNext = (fields, outcomeField, after) => {
      if (!naAddr) return;
      const rec = writeNextAction(current, fields, { mode: 'fields', at: item.at || localIso(), by: 'founder', source: { kind: 'op', id: item.id || '' }, basisDate, basisAssumed, recordUnchanged: true, outcomeField, founderOp: true });
      if (after) after(rec);
      putNext(rec);
    };
    if (item.op === 'restore' && value.of === 'cancelNext') {
      const original = ops.find(op => op?.id === value.opId && op.op === 'cancelNext' && op.target === 'nextAction') || (out.events || []).find(e => e.opId === value.opId && e.founderOp === 'cancelNext');
      const cancelledAt = original?.at || value.cancelledAt;
      if (current && cancelledAt && current.cancelledAt === cancelledAt) {
        changeNext({ cancelledAt: undefined }, undefined, rec => { delete rec.cancelledAt; });
      }
      continue;
    }
    if (item.op === 'setGoal' && typeof value.text === 'string' && value.text.trim() && (value.endsOn === '' || isDay(value.endsOn))) {
      const at = item.at || localIso();
      out.goals.quarter = { ...(out.goals.quarter || {}), text: value.text.trim(), endsOn: value.endsOn, by: 'founder', setAt: at.slice(0, 10), founderUpdatedAt: at };
    } else if (item.op === 'setOneLiner' && typeof value.text === 'string' && value.text.trim()) {
      out.company = { ...(out.company || {}), oneLiner: value.text.trim(), oneLinerAt: item.at || localIso() };
    } else if (item.op === 'setInfo' && typeof item.target === 'string' && item.target && typeof value.text === 'string' && value.text.trim() && value.text.trim().length <= 200 && item.pageId) {
      out.company = { ...(out.company || {}), info: { ...(out.company?.info || {}), [item.target]: { text: value.text.trim(), at: item.at || localIso(), by: 'founder', source: item.source === 'proposal' ? 'proposal' : 'edit', ...(item.proposalId ? { proposalId: item.proposalId } : {}), pageId: item.pageId } } };
    } else if (item.op === 'reschedule' && current && isDay(value.date)) changeNext({ pendingUpdate: false, date: value.date });
    else if (item.op === 'cancelNext' && current) changeNext({ cancelledAt: item.at || localIso() });
    else if (item.op === 'setNext' && typeof value.text === 'string' && value.text.trim()) {
      if (naOpDone || !naAddr || (naHasSt && !current)) continue;
      const at = item.at || localIso();
      const fields = { cancelledAt: undefined, milestoneId: typeof value.milestoneId === 'string' ? value.milestoneId : '', date: isDay(value.date) ? value.date : undefined, text: value.text.trim().slice(0, 200) };
      const rec = writeNextAction(current, fields, { mode: 'replace', at, basisDate: basisDate || localIso().slice(0, 10), basisAssumed: false, source: { kind: 'op', id: item.id || '' }, recordUnchanged: true, founderOp: true });
      out = promoteActions(keepOnly(putNextAt(out, naAddr, rec), rec, { at, source: { kind: 'op', id: item.id || '' } }));   // 改掛另一站而該站已有自己的動作：併成一個
    } else if (item.op === 'snooze' && typeof item.target === 'string' && isDay(value.until)) {
      out.founderSnoozes[item.target] = { until: value.until, startedAt: item.at || localIso() };
    } else if (item.op === 'unsnooze' && typeof item.target === 'string') {
      const prior = out.founderSnoozes[item.target];
      if (prior) out.founderSnoozeDays[item.target] = Number(out.founderSnoozeDays[item.target] || 0) + snoozeDays(prior, new Date(item.at || Date.now()));
      delete out.founderSnoozes[item.target];
    } else if (item.op === 'setRhythm' && ['daily', 'weekdays', 'weekly'].includes(value.runCadence) && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value.runTime || '')) && Number.isInteger(value.interviewWeekday) && value.interviewWeekday >= 1 && value.interviewWeekday <= 7) {
      const before = (out.company && out.company.rhythm) || {};
      const changedDay = Number(before.interviewWeekday) !== value.interviewWeekday;
      out.company = out.company || {};
      out.company.rhythm = { ...before, runCadence: value.runCadence, runTime: value.runTime, interviewWeekday: value.interviewWeekday, updatedAt: item.at, from: 'system' };
      if (changedDay) {
        const day = /^\d{4}-\d{2}-\d{2}/.test(String(item.at || '')) ? String(item.at).slice(0, 10) : ymd(new Date());
        out.interviews = { ...(out.interviews || {}), nextOn: nextWeekday(day, value.interviewWeekday) };
      }
    } else if (item.op === 'setTarget' && typeof item.target === 'string' && (value.date === '' || isDay(value.date))) {
      const milestone = (out.milestones || []).find(m => m && m.id === item.target);
      // 同一個操作重播時，基準只可以記第一次見到嘅公司概覽日期。
      if (!Object.prototype.hasOwnProperty.call(out.targetOverride, item.target)) {
        if (milestone && milestone.targetDate !== undefined) out.targetOverrideBase[item.target] = isDay(milestone.targetDate) ? milestone.targetDate : '';
        else delete out.targetOverrideBase[item.target];
      }
      out.targetOverride[item.target] = value.date;
      out.targetOverrideAt[item.target] = item.at || localIso();
      if (milestone) { writeFields(milestone, { targetDate: value.date }); delete milestone.targetDateTentative; }
    } else if (item.op === 'setTaskDue' && typeof item.target === 'string' && (value.date === '' || isDay(value.date))) {
      const task = (out.tasks || []).find(t => t && t.id === item.target);
      if (task) {
        const time = /T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(String(task.dueAt || ''));
        const dueAt = value.date ? value.date + (time ? time[0] : '') : '';
        writeFields(task, { dueAt });
      }
    } else if (item.op === 'setGoalNumber' && ['income', 'net', 'payers'].includes(value.metric)) {
      const at = /^\d{4}-\d{2}-\d{2}/.test(String(item.at || '')) ? String(item.at).slice(0, 10) : '';
      if (!at) continue;
      const prior = out.goals && out.goals.quarter && out.goals.quarter.target;
      const metric = value.metric;
      const amountText = typeof value.amount === 'string' ? value.amount : '';
      const amountCents = Number.isSafeInteger(value.amountCents) ? value.amountCents
        : /^\d+$/.test(amountText) ? Number(amountText)
          : /^\d+\.\d{1,2}$/.test(amountText) ? Number(amountText.split('.')[0]) * 100 + Number((amountText.split('.')[1] + '00').slice(0, 2)) : null;
      const count = Number(value.count);
      const valid = metric === 'payers' ? Number.isSafeInteger(count) && count > 0 : Number.isSafeInteger(amountCents) && amountCents > 0;
      if (!valid) continue;
      const quarter = out.goals.quarter && typeof out.goals.quarter === 'object' ? out.goals.quarter : {};
      const target = {
        metric,
        ...(metric === 'payers' ? { count } : { amountCents, currency: typeof value.currency === 'string' ? value.currency : (prior && prior.currency) || '' }),
        from: prior && prior.metric === metric && isDay(prior.from) ? prior.from : at,
        setAt: item.at || '', by: 'founder'
      };
      out.goals = { ...out.goals, quarter: { ...quarter, target } };
    } else if (PACE_OPS.includes(item.op)) {
      // 節奏及暫停 Zero：交 pace-lib.applyPaceOps（只傳它會讀寫的欄），預覽與外殼套用同一套邏輯
      out = paceOverlay(out, item);
    } else if (item.op === 'peopleSync') {
      // 請 Zero 整理名單：只記「已要求」，外殼下一次先做（people-ops peopleSyncDue）
      out.peopleSync = { ...(out.peopleSync || {}), requested: true, requestedAt: item.at || localIso() };
    } else if (item.op === 'oppScan') {
      // 需求 P03 第④點（甲）：按「現在掃描」只記「已要求」及時間，外殼下一次只做商機掃描（run.mjs oppScanRun）；新要求清走上次的失敗原因
      out.oppScan = { requested: true, requestedAt: item.at || localIso() };
    } else if (ACTOR_OPS.includes(item.op) && typeof item.target === 'string') {
      // 名單改正（改名、類別、合併、不再接觸、成員狀態、工作負責人）：純函數在 people-ops.mjs；失敗（找不到、重名、已合併）時原樣不動
      const r = applyActorOp({ company: out.company || {}, tasks: out.tasks || [], milestones: out.milestones || [] }, item.op, { ...value, id: item.target, from: item.target, at: item.at || '', opId: item.id || '' });
      if (r.ok) { out.company = r.state.company; out.tasks = r.state.tasks; }
    } else if (['termAdd', 'termRename', 'termRemove'].includes(item.op) && typeof item.target === 'string') {
      // 常用名稱表同樣只疊加純函數結果；重播相同操作不會新增第二筆名稱。
      const at = /^\d{4}-\d{2}-\d{2}/.test(String(item.at || '')) ? String(item.at).slice(0, 10) : localIso().slice(0, 10);
      const r = applyTermOp({ company: out.company || {}, termSync: out.termSync || {} }, item.op, { ...value, id: item.target }, { today: at, opId: item.id || '' });
      if (r.ok) { out.company = r.state.company; out.termSync = r.state.termSync; }
    }
  }
  return out;
}

function moneyWithResolvedActors(saved, actors) {
  const list = Array.isArray(actors) ? actors : [];
  const resolvedId = id => resolveActorId(list, id) || id;
  return {
    ...saved,
    records: saved.records.map(record => record?.counterpartId ? { ...record, counterpartId: resolvedId(record.counterpartId) } : record),
    links: Object.fromEntries(Object.entries(saved.links || {}).map(([key, id]) => [key, resolvedId(id)]))
  };
}

// 業績頁與頁頂共用同一個只讀投影；金額與指標一律交由 money-lib 計算。
export function moneyView(DIR, { today, full = false } = {}) {
  const at = isDay(today) ? today : ymd(clockNow());
  const saved = readMoney(DIR);
  const state0 = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  const state = state0.demo === true ? state0 : applyFounderOps(state0, pendingFounderOps(DIR, state0));
  const money = moneyWithResolvedActors(saved, state.company?.actors);
  const period = samePeriodMetrics(money.records, at, money.mainCurrency, money.links);
  const page = readJSON(path.join(DIR.company, 'page.json'), null);
  const confirmed = readJSON(path.join(DIR.ledger, 'confirmed.json'), null);
  const values = page ? registryValues(page, confirmed) : {};
  const goalRow = page && page.glance && (page.glance.rows || []).find(row => row.plan === 'G1');
  const pageEnds = goalRow && goalRow.due ? String(values[goalRow.due.id] ?? goalRow.due.value ?? '') : '';
  const quarter = state.goals && state.goals.quarter || {};
  const target = quarter.target && typeof quarter.target === 'object' ? quarter.target : null;
  const goal = target && isDay(quarter.endsOn || pageEnds) ? goalProgress(target, money.records, quarter.endsOn || pageEnds, money.mainCurrency, money.links) : null;
  const live = liveRecords(money.records);
  const noEvidenceIds = live.filter(record => !record.refundOf && !hasEvidence(record)).map(record => record.id);
  let waiting = 0, packs = [];
  try { packs = listPacks(DIR); } catch { }
  for (const item of packs) {
    const pack = loadPack(DIR, item.id), answers = loadAnswers(DIR, item.id).answers || {};
    if (pack && Array.isArray(pack.questions)) waiting += pack.questions.filter(question => question && question.kind === 'money' && !(question.closed && !question.reopened) && !answers[question.id]).length;
  }
  const base = {
    has: live.length > 0,
    mainCurrency: money.mainCurrency,
    today: at,
    month: period.month,
    cur: period.cur,
    prev: period.prev,
    cutoff: period.cutoff,
    cmp: {
      income: compareMonths(period.curToDate.income, period.prev.income),
      expense: compareMonths(period.curToDate.expense, period.prev.expense),
      net: compareMonths(period.curToDate.net, period.prev.net),
      payers: compareMonths(period.curToDate.payers, period.prev.payers)
    },
    runway: cashRunway(money.balance, money.records, at, money.mainCurrency),
    goal,
    waiting,
    noEvidence: noEvidenceIds.length,
    // J1 單元 4（SYN-L-4）：業績帳本讀不到時照實標明，畫面提示（不可只顯示待入帳的幾筆當作全部）
    unreadable: (saved.problems || []).some(problem => problem.file === 'money.json')
  };
  if (!full) return base;
  const categoryTotals = new Map();
  for (const record of live) {
    if (record.currency !== money.mainCurrency || record.dir !== 'out' || String(record.date || '').slice(0, 7) !== period.month) continue;
    categoryTotals.set(record.category, (categoryTotals.get(record.category) || 0) + (record.refund ? -record.amountCents : record.amountCents));
  }
  const currentCanvas = readCanvas(DIR).view;
  const valueOfPlan = key => String(currentCanvas?.cells?.[key]?.text || '');
  return {
    ...base,
    records: money.records,
    // J6 單元 B：三個篩選列出的就是該格實際計入的紀錄
    ids: { ...monthCountedIds(money.records, period.month, money.mainCurrency), evidence: noEvidenceIds },
    flags: recordFlags(money.records, { undoneBatches: listImportBatches(DIR).batches.filter(batch => batch.state === 'undone').map(batch => batch.id) }),
    openBatches: openImportBatches(listImportBatches(DIR).batches, money.mainCurrency),
    trend: moneyTrend(money.records, period.month, 6, money.mainCurrency, money.links),
    top: topUnlistedPayers(money.records, money.mainCurrency, money.links),
    categories: [...categoryTotals.entries()].map(([category, totalCents]) => ({ category, totalCents })).sort((left, right) => right.totalCents - left.totalCents || left.category.localeCompare(right.category)),
    batches: listImportBatches(DIR).batches.map(batch => {
      const total = Array.isArray(batch.rows) ? batch.rows.filter(row => row?.include === true && ['ok', 'dup'].includes(row.status)).length : 0;
      return { id: batch.id, state: batch.state, file: batch.file?.name ? { name: path.basename(batch.file.name) } : null, summary: { ...(batch.summary || {}), total }, confirmedAt: batch.confirmedAt || '', createdAt: batch.createdAt || '' };
    }),
    plan: { income: valueOfPlan('revenue'), expense: valueOfPlan('cost') }
  };
}

function termsView(state) {
  const terms = Array.isArray(state?.company?.terms) ? state.company.terms : [];
  const dayText = value => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    return m ? Number(m[2]) + ' 月 ' + Number(m[3]) + ' 日' : '';
  };
  return terms.slice().sort((a, b) => String(b?.addedAt || '').localeCompare(String(a?.addedAt || ''))).map(term => {
    const kind = ['product', 'campaign', 'other'].includes(term?.kind) ? term.kind : 'other';
    const from = ['event', 'doc', 'chat', 'manual'].includes(term?.addedFrom) ? term.addedFrom : 'manual';
    const addedAt = typeof term?.addedAt === 'string' ? term.addedAt : '';
    const addedAtText = dayText(addedAt);
    return { id: String(term?.id || ''), name: String(term?.name || ''), kind, kindText: N_('term_kind_' + kind), aliases: Array.isArray(term?.aliases) ? term.aliases.filter(alias => typeof alias === 'string' && alias) : [], addedAt, addedAtText, from, fromText: N_('term_from_' + from, { d: addedAtText }) };
  }).filter(term => term.id && term.name);
}

// 預覽覆蓋用的兩個包裝：只把純函數會讀寫的欄傳入，結果寫回；純函數認為無效（找不到卡、已是該狀態）時原樣回傳
function paceOverlay(out, item) {
  const slice = { company: out.company || {}, health: out.health || {}, milestones: out.milestones || [], tasks: out.tasks || [] };
  const today = String(item.at || localIso()).slice(0, 10);
  const next = applyPaceOps(slice, [{ ...item, value: item.value && typeof item.value === 'object' ? item.value : {} }], { today });
  return next === slice ? out : { ...out, company: next.company, health: next.health };
}
// Zero 整理名單的狀態（團隊頁及推進板入口用）：none（未確認概覽／示範）、requested（已要求，Zero 下一次先做）、asked（已擬好題，packId 指向待決事項）、done（此版概覽已整理）、idle（可以要求）
// 需求 P03 第④點（甲）「現在掃描」一格：上次掃描日期、三態（可按／已要求／掃描中）、沒有新發現、上次按掣的失敗原因、未答的上一包商機題
// res：生意大腦這一項的結果（真實資料是帳本結果檔，示範或資料夾來源是 brain.json；brain-lib 讀好）
export function oppScanView(DIR, state, runs, packs, res) {
  const o = res || null, os = (state || {}).oppScan || {}, all = Array.isArray(runs) ? runs : [];
  const scanning = all.some(r => r && r.state === 'running' && (r.kindRaw === 'opportunities' || r.kind === 'opportunities' || r.brainItem === 'opportunities'));
  const status = scanning ? 'running' : os.requested ? 'requested' : 'idle';
  const offer = (readJSON(path.join(DIR.ledger, 'brain-offers.json'), {}) || {}).opportunities, waitPackId = offer && offer.packId && (packs || []).some(p => p.id === offer.packId) ? offer.packId : '';
  return { state: status, queued: status === 'requested' && all.some(r => r && r.state === 'running'), lastAt: (o && o.updatedAt) || '', empty: !!o && o.status === 'done' && Array.isArray(o.list) && o.list.every(c => c && c.scannedAt),   // 沒有新發現：清單是空，或只有由上次帶過來的頁底卡
    // 失敗原因只在其後沒有一次掃描完成時顯示（之後每日工作掃描成功即不再寫）
    failed: status === 'idle' && os.lastTry && os.lastTry.reason && !(o && o.updatedAt && Date.parse(o.updatedAt) >= Date.parse(os.lastTry.at || '')) ? String(os.lastTry.reason) : '', waitPackId };
}
// 需求 P03 第④點（乙）（丙）（丁）商機掃描頁的擺位（只讀；現時這一站與外殼同一判法 line-actions currentStation，所以到了某站，屬該站的卡即升上色帶）：
// 色帶＝這次掃描屬現時這一站的新發現（照 Zero 清單次序）；仍等你決定＝開着的商機題包內未答的題，屬較早一次掃描的（這次的新發現只在色帶，不重複）；
// 頁底＝屬後面某站的新發現，及屬後面某站的未答舊卡（每站一組）；所屬站未能確定的另放頁底一組。舊格式結果（沒有所屬站一欄）全部放色帶。
export function oppLayoutView(DIR, state, packs, res) {
  const o = res || null, list = (o && Array.isArray(o.list) ? o.list : []).filter(Boolean);
  const cs = currentStation(state), ms = Array.isArray(state && state.milestones) ? state.milestones : [];
  const known = id => ms.find(x => x && x.id === id) || null, live = id => { const m = known(id); return m && m.pathStatus !== 'retired' && m.state !== 'done' && m.state !== 'stopped' && !m.archivedAt ? m : null; };
  const legacy = list.length > 0 && !list.some(c => 'stationId' in c), tnorm = t => String(t || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  // 這次掃描放出的題（色帶卡加「作答」）及較早一次的未答題（仍等你決定）
  const wait = [], askedNow = new Map();
  for (const p0 of packs || []) {
    const p = p0 && loadPack(DIR, p0.id);
    if (!p || !p.rhythm || p.rhythm.kind !== 'opportunity') continue;
    const answers = (loadAnswers(DIR, p.id) || {}).answers || {}, now = !!(o && p.rhythm.resultAt === o.updatedAt);
    for (const q of p.questions || []) if (q && q.oppData && !(answers[q.id] && String(answers[q.id].value == null ? '' : answers[q.id].value).trim())) { if (now) askedNow.set(q.opp || '', p.id); else wait.push({ ...q.oppData, packId: p.id, qid: q.id, oppId: q.opp || '', askedAt: p.askedAt || '', resultAt: p.rhythm.resultAt || '' }); }
  }
  // 同一張：Zero 沿用上次編號（previousId）或標題相同；不比本次編號（編號只精確到分鐘，兩次掃描可撞號）
  const same = (c, w) => !!((c.previousId && c.previousId === w.oppId) || (tnorm(c.title) && tnorm(c.title) === tnorm(w.title)));
  const band = [], later = new Map(), unplaced = [], waiting = [];
  // active：該站也在進行中（另一條線），頁面寫「屬某站」而不寫「到某站時」
  const toLater = (m, item) => { if (!later.has(m.id)) later.set(m.id, { stationId: m.id, station: m.short || m.title || '', order: m.order || 0, active: canPrepare(state, m.id), items: [] }); later.get(m.id).items.push(item); };
  for (const c0 of list.filter(c => !wait.some(w => same(c, w)))) {
    const c = askedNow.has(c0.id) ? { ...c0, askPackId: askedNow.get(c0.id) } : c0;
    if (legacy || !cs || c.stationId === cs.id) { band.push(c); continue; }
    const m = c.stationId && live(c.stationId), k = c.stationId && known(c.stationId);
    if (m) toLater(m, { ...c, wait: false }); else unplaced.push(k ? { ...c, doneStation: k.short || k.title || '' } : c);
  }
  for (const w of wait) { const m = w.stationId && cs && w.stationId !== cs.id && live(w.stationId); if (m) toLater(m, { ...w, wait: true }); else waiting.push(w); }
  return { station: cs, band, waiting, later: [...later.values()].sort((a, b) => a.order - b.order), unplaced, legacy, updatedAt: (o && o.updatedAt) || '' };
}
export function peopleSyncView(DIR, state) {
  const s = state || {}, ps = s.peopleSync || {}, key = peopleSyncKey(s);
  if (!key || s.demo === true) return { state: 'none' };
  const open = ps.packId && (listPacks(DIR).find(p => p.id === ps.packId && p.open) || null);
  if (open) return { state: 'asked', packId: open.id, count: open.open };
  if (ps.requested) return { state: 'requested' };
  if (Array.isArray(ps.pending) && ps.pending.length) return { state: 'requested', pending: ps.pending.length };
  const failed = ps.lastTry && ps.lastTry.key === key && ps.lastTry.reason ? { failed: ps.lastTry.reason } : {};
  if (ps.for === key) return { state: 'done', at: ps.at || '', ...failed };
  return { state: 'idle', ...failed };
}

const N_ = (key, v) => NAMES.t(key, v);
// 團隊頁沒有崗位卡時的欄位。
export function teamView(state, ctx = {}) {
  // 2026-12-11 創辦人揀收起統籌卡（介面表 T14）：團隊頁不再有統籌（lead）一張卡；崗位已退場（J2 U14）
  return { roles: [], history: [], over: false, overText: '' };
}

/* ---------- 節奏三檔、用量、衝刺提示（系統頁 R5） ----------
   ctx：{ today, counts（countStarts 結果；沒有紀錄檔時 null）, tele（teleOf：starts、minutes、usd）, unread（未看產出數） } */
export function paceView(state, ctx = {}) {
  const s = state || {}, r = (s.company || {}).rhythm || {}, key = paceKey(s), today = ctx.today || '', tele = ctx.tele || {};
  const used = ctx.counts ? ctx.counts.total : (tele.starts || 0), fuse = fuseOf(s), proofread = ctx.counts ? proofreadStarts(ctx.counts) : 0;
  const unread = ctx.unread || 0;
  const pause = key === 'sprint' && r.sprintPause && r.sprintPause.reason ? { reason: r.sprintPause.reason, since: r.sprintPause.since || '', text: r.sprintPause.reason === 'backlog' ? N_('pace_sprintPausedBacklog', { n: unread }) : N_('pace_sprintPausedNoReply') } : null;
  const h = s.health || {};
  return {
    current: key,
    options: PACE_KEYS.map(k => ({ key: k, text: NAMES.ui['pace_' + k] || k, estimate: N_('pace_estimate', { a: PACE_ESTIMATE[k].typical, b: PACE_ESTIMATE[k].worst }), fuse: PACES[k].fuse, fuseText: N_('pace_fuseOf', { n: PACES[k].fuse }), itemsPerDay: PACES[k].itemsPerDay, current: k === key })),
    sprint: { until: key === 'sprint' && isDay(r.sprintUntil) ? r.sprintUntil : '', defaultUntil: today ? sprintDefaultUntil(s, today) : '', min: isDay(today) ? addDays(today, 1) : '', max: isDay(today) ? addDays(today, SPRINT_MAX_DAYS) : '',
      startedOn: key === 'sprint' ? r.sprintStartedOn || '' : '', endedOn: key !== 'sprint' && isDay(r.sprintEndedOn) ? r.sprintEndedOn : '', endedText: key !== 'sprint' && isDay(r.sprintEndedOn) ? N_('pace_sprintEnded', { d: r.sprintEndedOn }) : '', pause },
    usage: { used, fuse, proofread, line: N_('pace_usage', { a: used, b: fuse, n: proofread }), pct: fuse ? Math.min(100, Math.round(used / fuse * 1000) / 10) : 0, minutes: tele.minutes || 0, usd: tele.usd == null ? null : tele.usd, fuses: PACE_KEYS.map(k => ({ key: k, fuse: PACES[k].fuse })) },
    zero: { paused: !!h.pausedByFounder, autoStopped: !!h.autoStopped, pausedAt: h.pausedByFounderAt || '' },
    unread
  };
}

/* ---------- 回饋卡（R4／R6）及今日交付一覽（R7） ---------- */
// 〈崗位〉交付 · 已另核對／另核對後仍有 N 處要留意（只有 flagged；pass_with_notes 同 pass，Z29）／另核對中；teammateId 缺＝「Zero 交付」（統籌卡已收起）。
// J2-6（規則 R3；N-017、N-190）：只照核對紀錄寫。硬缺陷核對只做了程式層（verdict none＋factcheck）寫「只經程式核對」；
// 沒有核對紀錄（qa 缺、對內產出 none、答題後續工作、舊資料）寫「未另核對」，不寫「已核對」。
export function qaLine(roleTitle, qa) {
  const t = roleTitle || 'Zero ', q = qa && typeof qa === 'object' ? qa : {};
  const issues = (Array.isArray(q.issues) ? q.issues : []).slice(0, 5).map(i => ({ where: String((i && i.where) || ''), what: String((i && i.what) || ''), fix: String((i && i.fix) || '') }));
  const verdict = ['pass', 'pass_with_notes', 'flagged', 'pending', 'fixed', 'partial'].includes(q.verdict) ? q.verdict : 'none';
  const n = Math.max(1, issues.length);
  const out = { verdict, audience: q.audience === 'external' ? 'external' : 'internal', line: String(q.line || ''), rounds: Number(q.rounds) || 0, issues };
  if (verdict === 'pass' || verdict === 'pass_with_notes') return { ...out, tone: 'ok', tag: 'proofread', text: N_('qa_delivered', { t }) };
  if (verdict === 'flagged') return { ...out, tone: 'wait', tag: 'notes', n, text: N_('qa_flagged', { t, n }) };
  if (verdict === 'pending') return { ...out, tone: 'wait', tag: 'pending', text: N_('qa_pendingLine', { t }) };
  // 2026-12-04：核對找到的已改正而沒有再核（FC.qaSummary），不標已校對
  if (verdict === 'fixed') return { ...out, tone: 'wait', tag: 'fixed', text: N_('qa_fixedUnchecked', { t }) };
  // 核對有一成以上的句子未有判定（FC.qaSummary）：不標已校對
  if (verdict === 'partial') return { ...out, tone: 'wait', tag: 'partial', text: N_('qa_partial', { t }) };
  if (q.factcheck === true) return { ...out, tone: 'plain', tag: 'program', text: N_('qa_programOnly', { t }) };
  return { ...out, tone: 'plain', tag: 'unchecked', text: N_('qa_unchecked', { t }) };
}
// ctx：{ today, tasks（帳本原始 tasks）, msTitle(id), readReceipt(runId)→收據或 null, todo（畫面待決清單）, pace（paceView）, openTodo（要你決定的題數）, counts }
// 嚴重缺陷 K-09：交件卡按每一版的驗收結果標示。task 是帳本工作，workId 是該版交付。
// 外殼每件日常工作收尾都把 lastWorkId 記為最新一版（重做交出後並刪 returnNote）；不是最新一版的即舊稿，不論新版之後是否接受
export function deliveryAcceptState(task, workId) {
  if (!task) return '';
  if (task.lastWorkId && String(task.lastWorkId) !== String(workId)) return 'superseded';
  if (task.returnNote && task.status !== 'done') return 'returned';
  if (task.acceptedBy) return 'accepted';
  if (task.needsAcceptance && task.status === 'done') return 'pending';
  return '';
}
export function deliveriesView(state, ctx = {}) {
  const s = state || {}, today = ctx.today || '', raw = s.tasks || [], taskBy = id => raw.find(t => t && t.id === id) || null;
  const msTitle = ctx.msTitle || (() => ''), readReceipt = ctx.readReceipt || (() => null), todo = ctx.todo || [];
  const openPack = id => !!id && todo.some(x => x.id === id);
  const mk = (run, item, rc) => {
    const task = taskBy(item.taskId);
    const art = rc && Array.isArray(rc.artifacts) && rc.artifacts[0] ? rc.artifacts[0].title : '';
    const milestoneId = task ? task.milestoneId || '' : '';
    const packId = task && task.packId ? task.packId : '';
    // workId：這一份成果的工作夾（多件工作是該件，收件工作是本身），畫面「看成果」用
    return { key: run.id + ':' + (item.taskId || ''), runId: run.id, workId: String(item.workId || run.id), taskId: item.taskId || '', at: item.endedAt || run.endedAt || run.startedAt || '', ending: item.ending || 'artifact',
      title: (task && task.artifactTitle) || art || (task && task.title) || run.label || '', roleId: '', roleTitle: 'Zero', avatar: '/assets/crew-role-lead.webp', color: '#e88d4f',
      station: msTitle(milestoneId), standing: !milestoneId || (task && task.cadence === 'standing'), packId: openPack(packId) ? packId : '', qa: qaLine('', item.qa) };
  };
  const runs = (Array.isArray(s.runs) ? s.runs : []).filter(r => r && r.id).slice().sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  const dayOf = r => String(r.workDay || r.startedAt || '').slice(0, 10);
  let receipts = 0;
  const entries = [];
  for (const run of runs) {
    if (Array.isArray(run.items) && run.items.length) { for (const it of run.items) if (it) entries.push({ run, it, d: mk(run, it, null), multi: true }); }
    else if (run.state === 'ended' && run.aiStarted !== false && (run.ending === 'artifact' || run.artifacts > 0) && receipts++ < 12) {
      const rc = readReceipt(run.id) || {};
      entries.push({ run, d: mk(run, { taskId: (run.taskIds || [])[0] || rc.taskId || '', qa: rc.qa || run.qa, ending: 'artifact' }, rc), multi: false });
    }
  }
  // 2026-12-09：多件工作內沒有對應工作項目的一件（例如今日一頁）原本落到工作類型名（「即時工作」）；只對畫面實際顯示的件（今日及近期 6 件）讀該件收據取成果標題，不逐件讀舊日子的檔
  const fillTitle = e => { if (!e.multi || e.d._titled || taskBy(e.it && e.it.taskId) || !(e.it && e.it.workId)) return; e.d._titled = true; const rc = readReceipt(e.it.workId); const art = rc && Array.isArray(rc.artifacts) && rc.artifacts[0] ? rc.artifacts[0].title : ''; if (art) e.d.title = art; };
  for (const e of entries.filter(e => e.d.ending === 'artifact' && dayOf(e.run) === today)) fillTitle(e);
  for (const e of entries.filter(e => e.d.ending === 'artifact' && dayOf(e.run) !== today).slice(0, 6)) fillTitle(e);
  for (const e of entries) delete e.d._titled;
  const delivered = entries.filter(e => e.d.ending === 'artifact');
  const todayEntries = entries.filter(e => dayOf(e.run) === today);
  const accFirst = (a, b) => (b.packId ? 1 : 0) - (a.packId ? 1 : 0);   // 等你驗收的排前（R7 按優先排列）；同級保持交付先後
  const todayDone = todayEntries.filter(e => e.d.ending === 'artifact').map(e => e.d).sort((a, b) => String(a.at).localeCompare(String(b.at))).sort(accFirst);
  const multi = todayEntries.some(e => e.multi) && todayEntries.length >= 2;
  const todayRuns = runs.filter(r => dayOf(r) === today && Array.isArray(r.items));
  // 「同一對象只做一件，餘下的再按才做」只在今日最近一次開工才顯示：之後再開工已重新判定（標準檔做滿或做完不記停因），不留舊句
  const stopFound = todayRuns.find(r => r.stopReason) || null;
  const stopRun = stopFound && stopFound.stopReason === 'sameProspect' && todayRuns[0] !== stopFound ? null : stopFound, pace = ctx.pace || null, key = pace ? pace.current : paceKey(s);
  // 上限跟那一次工作的節奏（run.pace），不跟現在的節奏；舊紀錄沒有 pace 才退回目前節奏
  const runPace = stopRun && PACES[stopRun.pace] ? PACES[stopRun.pace].itemsPerDay : null, capNow = runPace != null ? runPace : itemsCapOf(s);
  const stopN = { itemsCap: runPace != null && stopRun.stopReason === 'itemsCap' && Array.isArray(stopRun.items) && stopRun.items.length ? stopRun.items.length : capNow, waitingFounder: ctx.openTodo || 0, backlog: (pace && pace.unread) || 0 };
  const stopKey = stopRun ? 'stop_' + stopRun.stopReason : '';
  const stopText = stopRun && NAMES.ui[stopKey] ? N_(stopKey, { n: stopN[stopRun.stopReason] || 0 }) : '';
  const decisions = todo.filter(x => x.type === 'acceptance').map(x => { const d = todayDone.concat(delivered.map(e => e.d)).find(z => z.packId === x.id); return { id: x.id, text: x.text, href: x.href, line: d ? d.qa.text : '' }; });
  const notDone = todayEntries.filter(e => e.d.ending !== 'artifact').map(e => e.d);
  return {
    recent: delivered.filter(e => !(multi && dayOf(e.run) === today)).slice(0, 6).map(e => e.d),
    today: { day: today, multi, items: todayDone, count: todayEntries.filter(e => !e.it || countedItems([e.it]).length).length, cap: capNow, pace: key, sprintUntil: key === 'sprint' && pace ? pace.sprint.until : '', usageLine: pace ? pace.usage.line : '', stopReason: stopRun ? stopRun.stopReason : '', stopText, decisions, pausedRoles: [], notDoneCount: notDone.length }
  };
}

// 月曆只帶每日歸納，不能把完整帳本 runs 送到畫面。未完成比完成重，完成比跳過重。
export function calendarRunDays(runs, from, to, today = null) {
  const currentDay = today instanceof Date ? today : parseDay(today);
  const byDay = {}, todayKey = currentDay ? ymd(currentDay) : '', rank = { skipped: 1, completed: 2, running: 3, unfinished: 4 };
  for (const run of Array.isArray(runs) ? runs : []) {
    if (!run || typeof run !== 'object') continue;
    const scheduledSlot = String(run.slot || '').slice(0, 10);
    const source = run.trigger === 'schedule' && isDay(scheduledSlot) ? scheduledSlot : String(run.startedAt || '').slice(0, 10);
    const day = parseDay(source);
    if (!day || day < from || day > to) continue;
    const state = run.state === 'skipped' ? 'skipped'
      : run.state === 'running' ? (ymd(day) === todayKey ? 'running' : 'unfinished')
        : runUnfinished(run) ? 'unfinished'
        : run.state === 'ended' || run.state === 'done' || run.state === 'completed' ? 'completed' : null;
    if (!state) continue;
    const reason = state === 'skipped' ? NAMES.ui['skip_' + run.skipReason] || run.summary || NAMES.ui.runSkipped
      : run.rejectReason || run.summary || (state === 'running' ? NAMES.ui.runWorking : state === 'unfinished' ? NAMES.ui.runUnfinished || '未完成' : '');
    const key = ymd(day), candidate = { state, reason: String(reason || ''), runId: String(run.id || '') };
    if (!byDay[key] || rank[candidate.state] > rank[byDay[key].state]) byDay[key] = candidate;
  }
  return byDay;
}
const WEEKDAY = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/* ---------- 示範帳本：相對時間 ---------- */
function resolveToken(s, now) {
  let m = /^@(sun|mon|tue|wed|thu|fri|sat)(?:([+-]\d+))?$/.exec(s);
  if (m) {
    const d = dayStart(now); d.setDate(d.getDate() + ((WEEKDAY[m[1]] - d.getDay() + 7) % 7) + Number(m[2] || 0));
    return ymd(d);
  }
  m = /^@([+-]\d+)([dhm])(?: (\d{2}):(\d{2}))?$/.exec(s);
  if (!m) return s;
  const n = Number(m[1]);
  if (m[2] === 'd' && !m[3]) { const d = dayStart(now); d.setDate(d.getDate() + n); return ymd(d); }
  const d = new Date(now.getTime());
  if (m[2] === 'd') { d.setDate(d.getDate() + n); d.setHours(Number(m[3]), Number(m[4]), 0, 0); }
  // 對齊到分鐘：同一分鐘內讀幾多次都一樣，監察台唔會因為秒數變而每次重畫
  else { d.setTime(d.getTime() + n * (m[2] === 'h' ? 3600000 : 60000)); d.setSeconds(0, 0); }
  return localIso(d);
}
export function resolveTimes(o, now) {
  if (typeof o === 'string') return o.startsWith('@') ? resolveToken(o, now) : o;
  if (Array.isArray(o)) return o.map(x => resolveTimes(x, now));
  if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = resolveTimes(o[k], now); return r; }
  return o;
}

/* ---------- 公司概覽 → 里程碑（未有帳本時用） ---------- */
function registryValues(page, confirmed) {
  const v = {};
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    if (typeof o.id === 'string' && 'value' in o && 'label' in o) v[o.id] = o.value;
    for (const k in o) if (o[k] && typeof o[k] === 'object') walk(o[k]);
  })(page);
  return confirmed && confirmed.values ? { ...v, ...confirmed.values } : v;
}
// 外殼喺成頁確認時亦用呢個函數為帳本種子（run.mjs syncLedger），欄位對應只寫一次
// extra.founder：{ 站 id: [你嘅深化答案 × 5] }（外殼同步時帶入，重算深度）
export function milestonesFromPage(page, confirmed, extra = {}) {
  if (!page || !page.path || !Array.isArray(page.path.milestones)) return [];
  const v = registryValues(page, confirmed);
  const val = f => (f && f.id ? String(v[f.id] ?? f.value ?? '') : '');
  const order = confirmed && Array.isArray(confirmed.order) ? confirmed.order : page.path.milestones.map(m => m.id);
  const byId = Object.fromEntries(page.path.milestones.map(m => [m.id, m]));
  const list = order.filter(id => byId[id]).concat(page.path.milestones.map(m => m.id).filter(id => !order.includes(id)));
  const lineIds = new Set((pageLines(page) || []).map(l => l.id));   // 乙2 單元 1：線及等哪站照概覽帶入，不再寫死主線
  return list.map((id, i) => {
    const m = byId[id];
    const target = val(m.target);
    const ft = (extra.founder || {})[id] || [];
    const dp = depthOf([0, 1, 2, 3, 4].map(k => { const d = (m.depth || [])[k], f = ft[k] && typeof ft[k] === 'object' ? ft[k] : { text: ft[k] || '' }; return { text: val(d), origin: d ? d.origin : 'missing', founderText: f.text || '', adopted: !!f.adopted }; }));
    return {
      id, title: m.short, short: m.short, ...routeFieldsOf(m, lineIds), order: i + 1,
      pathStatus: confirmed ? 'confirmed' : 'proposed', state: 'not_started',
      event: val(m.event), actorName: val(m.actor), witness: val(m.witness), evidence: val(m.proof), deliveryCondition: val(m.deliver),
      ownerName: val(m.owner), targetDate: /^\d{4}-\d{2}-\d{2}$/.test(target) ? target : '', targetText: /^\d{4}-\d{2}-\d{2}$/.test(target) ? '' : target,
      depth: dp.depth, depthAnswers: dp.answers, depthRefs: (m.depth || []).map(d => d && d.id || ''),
      beyondGoal: !!m.beyondGoal, kind: m.kind === 'task' ? 'task' : m.kind === 'real' ? 'real' : '', fourCells: [m.event, m.actor, m.witness, m.proof].map(f => !!val(f).trim()), watchItems: []
    };
  });
}
// 乙2 單元 1：概覽的線清單（path.lines，每項 id、name）。概覽沒有寫線即 null（同步不寫預設主線入帳本）；有站不屬清單內的線，補一條主線。
export function pageLines(page) {
  const raw = page && page.path && page.path.lines; if (!Array.isArray(raw)) return null;
  const seen = new Set(), out = [];
  for (const l of raw) if (l && typeof l.id === 'string' && l.id && !seen.has(l.id)) { seen.add(l.id); out.push({ id: l.id, name: String(l.name || l.id) }); }
  if (!out.length) return null;
  if (!seen.has('main') && (page.path.milestones || []).some(m => !(m && typeof m.lineId === 'string' && seen.has(m.lineId)))) out.push({ id: 'main', name: '主線' });
  return out;
}
/* ---------- J1 單元 15（R6、KI二-3 J1 部分）：看板及交給 Zero 的公司概覽同用的現行紀錄 ---------- */
// 下一個對外動作：帳本有就照帳本，沒有才回落到已確認的公司概覽（G5）
export function storedNextActionOf(state, page, confirmed, values = page ? registryValues(page, confirmed) : {}) {
  const nextRow = page && page.glance && (page.glance.rows || []).find(r => r.plan === 'G5');
  return (state && state.company && state.company.nextExternalAction) || (nextRow ? { text: String(values[nextRow.id] ?? nextRow.value), milestoneId: confirmed && confirmed.nextActionMilestone || nextRow.flagTo || '' } : null);
}
// 里程碑來源：帳本有就照帳本，沒有才由公司概覽建（未去掉已封存的，由呼叫者處理）
export function milestoneSource(state, page, confirmed) {
  return Array.isArray(state && state.milestones) && state.milestones.length ? state.milestones : milestonesFromPage(page, confirmed);
}
// 下一個對外動作的判斷（只有明確日期才作逾期判定）：已取消或沒有文字當作未定；待你更新、所屬里程碑已完成、日期已過都要更新
// milestones 給齊全部（連已撤回的）：所屬里程碑已撤回或待處理（milestoneInactive，與 itemList forZero 同一判法），這一項不再是有效的下一步，當作未定
export function nextActionView(stored, milestones, today) {
  const linked = stored && (milestones || []).find(m => m.id === stored.milestoneId), off = milestoneInactive(linked) ? { short: linked.short || linked.title || '', pending: !linked.archivedAt && linked.pathStatus !== 'retired' } : null;
  const linkedMilestone = off ? null : linked;
  const actionText = String(stored && stored.text || '').trim();
  const actionDate = isDay(stored && stored.date) ? stored.date : '';
  const cancelled = !!(stored && stored.cancelledAt);
  return { linkedMilestone, actionText, actionDate, cancelled, off: off && actionText && !cancelled ? off : null, missingAction: !actionText || cancelled || !!off, completedLink: !!(linkedMilestone && linkedMilestone.state === 'done'),
    staleDate: !!(!off && actionDate && today && parseDay(actionDate) < today), pendingUpdate: !!(stored && stored.pendingUpdate) };
}
// 交給 Zero 的公司概覽（confirmed-page.md）：凡帳本有現行來源的欄改讀帳本（目標、下一個對外動作及所屬里程碑、里程碑完成或撤回、目標日、次序），
// 其餘照用確認當日的值（不用帳本的空值蓋掉概覽原有的字）；沒有帳本時照舊。不讀檔，交回值及標記，由 run.mjs confirmedMarkdown 寫成文字。
export const unknownAnswer = v => String(v || '').trim() === NAMES.ui.unknownLater || /^(?:未定|不知道|稍後(?:提供|再定|再答|補充)?)/.test(String(v || '').trim());
// 公司概覽清單區段：舊資料寫成 { title, items } 或單一項亦照讀（外殼 run.mjs 引用這一份）
export const listOf = x => Array.isArray(x) ? x : x && Array.isArray(x.items) ? x.items : x && typeof x === 'object' && (x.title || x.label || x.id) ? [x] : [];
export const missingItems = page => listOf(page?.detail?.missing);
// 公司資料清單及缺少項的「你定／未定」：空白（佔位字已當作空白）或「不知道／稍後提供」一類即未定
const infoStatus = value => !value || unknownAnswer(value) ? 'undecided' : 'decided';
export function validInfoEdit(page, confirmed, target, value) {
  const text = typeof value?.text === 'string' ? value.text.trim() : '';
  if (!page?.page?.id || !confirmed || confirmed.pageId !== page.page.id || !missingItems(page).some(it => it?.edit?.id === target) || !text || text.length > 200) return null;
  return { text, pageId: page.page.id };
}
// 里程碑現況只在這裏定，交給 Zero 的概覽照印（run.mjs confirmedMarkdown）；試行的另標
export const stageOf = m => (m.archivedAt || m.pathStatus === 'retired' ? 'retired' : m.pendingReview ? 'pending' : m.state || 'not_started') + (m.pathStatus === 'trial' ? ' trial' : '');
export function currentCompanyView(page, confirmed, state, { today } = {}) {
  const c = confirmed || {}, values = { ...(c.values || {}) }, s = state && typeof state === 'object' ? state : {};
  const infoList = missingItems(page).filter(it => it?.edit && typeof it.edit.id === 'string' && it.edit.id).map(it => {
    const e = it.edit, saved = s.company?.info?.[e.id], record = saved && saved.pageId === page?.page?.id ? saved : null;
    // 「待你補充」一類佔位字不是值：當作未填（頁面、編輯框及提議題「現時記錄」都不再照印佔位字）
    const raw = String(record ? record.text ?? '' : values[e.id] ?? e.value ?? '').trim(), value = NAMES.isPlaceholder(raw) ? '' : raw;
    const at = String(record ? record.at || '' : c.confirmedAt || ''), kind = record ? (record.source === 'proposal' ? 'proposal' : 'edit') : 'confirmed';
    return { id: e.id, title: String(it.title || e.label || ''), value, status: infoStatus(value), source: { kind, at }, date: at.slice(0, 10) };
  });
  // 「缺少的資料」全部各項（概覽原有次序；交給 Zero 的概覽及帳本同步逐項讀這一份）：有可改值的項取上面清單的現行值；
  // 只指向概覽其他欄位（ref）的項取該欄位的現行值（概覽欄位值、確認值，再加本函數下面由帳本補上的較新值；出口時才算），raw 保留原文供分「未定」（佔位字）與「未知」（空白）
  const byEdit = new Map(infoList.map(x => [x.id, x])), reg = page ? registryValues(page, confirmed) : {};
  const missingOf = () => missingItems(page).filter(it => it && (typeof it.edit?.id === 'string' && it.edit.id || typeof it.ref === 'string' && it.ref)).map(it => {
    const info = byEdit.get(it.edit?.id), base = { id: String(it.id || ''), title: String(it.title || it.edit?.label || ''), how: String(it.how || '') };
    if (info) return { ...base, title: info.title, editId: info.id, value: info.value, status: info.status, by: info.source.kind };   // by：edit＝創辦人在清單親手填（出處標籤用）
    const raw = String(values[it.ref] ?? reg[it.ref] ?? '').trim(), value = NAMES.isPlaceholder(raw) ? '' : raw;
    return { ...base, ref: it.ref, raw, value, status: infoStatus(value) };
  });
  const pageMs = (page && page.path && page.path.milestones) || [], ids = pageMs.map(m => m.id);
  const baseOrder = (Array.isArray(c.order) ? c.order : ids).filter(id => ids.includes(id)).concat(ids.filter(id => !(c.order || []).includes(id)));
  const fromLedger = (Array.isArray(s.milestones) && s.milestones.length > 0) || !!(s.company && s.company.nextExternalAction) || !!(s.goals && s.goals.quarter);
  if (!fromLedger) return { values, infoList, missing: missingOf(), order: baseOrder, nextActionMilestone: c.nextActionMilestone || '', nextRowId: '', done: [], retired: [], next: null, fromLedger: false };
  const rows = (page && page.glance && page.glance.rows) || [];
  const goalRow = rows.find(r => r.plan === 'G1'), q = s.goals && s.goals.quarter;
  if (goalRow && q && typeof q.text === 'string' && q.text.trim()) { values[goalRow.id] = q.text; if (goalRow.due && (q.endsOn || q.founderUpdatedAt)) values[goalRow.due.id] = q.endsOn || ''; }
  const all = milestoneSource(s, page, c), live = all.filter(m => !m.archivedAt);
  const stored = storedNextActionOf(s, page, c), na = nextActionView(stored, all, today);
  const nextRow = rows.find(r => r.plan === 'G5');   // 與 storedNextActionOf 同一欄（嚴重缺陷 L1-17：不按旗標找，舊資料旗標放錯欄亦不會寫錯欄）
  if (nextRow && stored) { values[nextRow.id] = na.missingAction ? '' : na.actionText; if (nextRow.due && (na.actionDate || na.off)) values[nextRow.due.id] = na.off ? '' : na.actionDate; }
  const done = [], retired = [], stages = {};
  for (const m of pageMs) {
    const sm = all.find(x => x.id === m.id); if (!sm) continue;
    if (sm.state === 'done') done.push(m.id);
    if (sm.archivedAt || sm.pathStatus === 'retired') retired.push(m.id);
    stages[m.id] = stageOf(sm);
    const target = sm.targetDate || sm.targetText;
    if (m.target && m.target.id && target) values[m.target.id] = target;
  }
  const rank = id => { const sm = all.find(x => x.id === id); return sm && Number.isFinite(sm.order) ? sm.order : Infinity; };
  const order = baseOrder.map((id, i) => [id, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
  const markId = (stored && stored.milestoneId) || c.nextActionMilestone || '', mark = all.find(x => x.id === markId), nextActionMilestone = milestoneInactive(mark) ? '' : markId;
  const owner = nextActionMilestone && !ids.includes(nextActionMilestone) ? mark : null;
  // 確認後加入、不在概覽頁內的里程碑（例如試行）：現況亦由概覽交出，免 Zero 無從得知
  const extra = all.filter(m => !ids.includes(m.id) && !milestoneInactive(m)).map(m => ({ short: m.short || m.title || '', stage: stageOf(m) })).filter(m => m.short);
  const next = stored ? { missing: na.missingAction, off: na.off, pendingUpdate: na.pendingUpdate, completedLink: na.completedLink, staleDate: na.staleDate, date: na.actionDate,
    outside: owner ? { short: owner.short || owner.title || '', retired: !!(owner.archivedAt || owner.pathStatus === 'retired') } : null } : null;
  return { values, infoList, missing: missingOf(), order, nextActionMilestone, nextRowId: nextRow ? nextRow.id : '', done, retired, stages, extra, next, fromLedger: true };
}

// 深度檢查（規劃書 3.3，唯一計算處）：五條「為甚麼」都有答案、而且只靠假設（AI 推斷、未有文件或你的答案作來源）的不多於三條＝已深化；
// 否則待深化。你答過嘅（founderText）同文件寫明嘅算有來源；冇五條就當未答齊。
export function depthOf(items) {
  const answers = [0, 1, 2, 3, 4].map(k => {
    const it = items[k] || {}, text = String(it.text || '').trim(), founderText = it.founderText ? String(it.founderText) : '', adopted = !!it.adopted && !!text;
    const answered = !!founderText || (!!text && it.origin !== 'missing' && !/答唔到|要問/.test(text));
    return { text, assumed: answered && !founderText && !adopted && it.origin === 'ai', answered, ...(founderText ? { founderText } : {}), ...(adopted ? { adopted: true } : {}) };
  });
  const ok = answers.every(a => a.answered) && answers.filter(a => a.assumed).length <= 3;
  return { depth: ok ? 'ok' : 'shallow', answers };
}
// 假設清單（規劃書 3.2、附錄 A company.assumptions[]）：公司概覽「尚待驗證的假設」每條一項，起始級一律「假設」
export function assumptionsFromPage(page) {
  const dt = page && page.detail || {};
  const x = dt.assumptions, list = Array.isArray(x) ? x : x && Array.isArray(x.items) ? x.items : [];
  const validCell = new Set(['partners', 'activities', 'resources', 'value', 'relationship', 'channel', 'customer', 'cost', 'revenue', 'problem', 'alternatives']);
  return list.filter(a => a && (a.label || a.value)).map((a, i) => ({
    id: 'H' + (i + 1), pageRef: a.id || '', text: String(a.label || a.value),
    cheapestTest: String((a.tentative && a.tentative.test) || a.test || ''), grade: 'guess', status: 'open',
    ...(validCell.has(a.cell) ? { cell: a.cell } : {}),
    milestoneIds: Array.isArray(a.milestoneIds) ? [...new Set(a.milestoneIds.filter(id => typeof id === 'string' && id))] : []
  }));
}

/* ---------- 主函數 ---------- */
function modelDisplay(DIR, cert) {
  const host = cert && hosts(path.dirname(fileURLToPath(import.meta.url))).find(h => h.id === cert.host || h.file === cert.host);
  if (!host?.models) return {};
  const seen = readJSON(path.join(DIR.ledger, 'model-seen.json'), {}), selected = {};
  for (const role of ['everyday', 'blue', 'red', 'judge']) {
    const candidates = modelCandidates(host, role);
    const candidate = candidates.find(c => c.model === seen[role]?.requested) || candidates[0];
    if (!candidate) return {};
    const actual = seen[role]?.requested === candidate.model ? seen[role].actual : '';
    selected[role] = { candidate, name: modelName(actual, candidate.label || candidate.model) + (candidate.effort === 'high' ? NAMES.ui.aiDeepThinking : '') };
  }
  const teams = selected.blue.name === selected.red.name ? NAMES.t('aiModelTeams', { model: selected.blue.name }) : NAMES.t('aiModelSplit', { blue: selected.blue.name, red: selected.red.name });
  const fallback = [...new Set(Object.entries(selected).filter(([role, s]) => seen[role]?.fallback && s.candidate.model === seen[role].requested).map(([, s]) => NAMES.t('aiModelFallback', { model: s.name })))];
  return { models: NAMES.t('aiModelsLine', { everyday: selected.everyday.name, teams, judge: selected.judge.name }), modelWarnings: fallback, modelNotice: readJSON(path.join(DIR.ledger, 'model-notice.json'), null) };
}
// 目標及期限的現行值（公司概覽頁及 Zero 提議題共用；J2 W1 由 dashboardState 抽出，行為不變）：
// 帳本的目標（例如每月覆核改寫的文字）沒有期限時，期限回落到已確認的公司概覽；創辦人自己改過而留空期限則照留空
export function quarterGoalOf(page, confirmed, state, values = page ? registryValues(page, confirmed) : {}) {
  const goalRow = page && page.glance && (page.glance.rows || []).find(r => r.plan === 'G1');
  const pageQuarter = goalRow ? { text: String(values[goalRow.id] ?? goalRow.value), endsOn: goalRow.due ? String(values[goalRow.due.id] ?? goalRow.due.value ?? '') : '' } : null;
  const q = state && state.goals && state.goals.quarter;
  return q ? { ...q, endsOn: q.endsOn || (q.founderUpdatedAt ? '' : pageQuarter ? pageQuarter.endsOn : '') } : pageQuarter;
}
export function dashboardState(DIR, extra = {}) {
  const now = extra.now || clockNow();
  const today = dayStart(now);
  let state = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  const sample = state.demo === true;
  if (sample) state = resolveTimes(state, now);
  else state = applyFounderOps(state, pendingFounderOps(DIR, state));
  state = withSheetDates(DIR, state);
  const page = readJSON(path.join(DIR.company, 'page.json'), null);
  const confirmed = readJSON(path.join(DIR.ledger, 'confirmed.json'), null);
  const status = readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] });
  const pendingEntries = pendingPacks(DIR), listedPacks = pendingEntries.map(entry => entry.listed);
  const pendingContext = pendingCtx(state, now, pendingEntries, status.runs || [], listShown(DIR).filter(item => item.state === 'ready'), workQueue(DIR));
  const answers = Object.fromEntries(pendingEntries.filter(entry => entry.full).map(entry => [entry.listed.id, entry.answer]));
  const pendingCount = SCHEMA.countPending(pendingEntries.filter(entry => entry.full && brainLane(entry.full) !== 'brain').map(entry => entry.full), answers, pendingContext);
  const sourceIndex = new Map();
  for (const item of pendingContext.items) {
    if (!sourceIndex.has(item.kind)) sourceIndex.set(item.kind, new Map());
    sourceIndex.get(item.kind).set(item.id, item.sources);
  }
  const sourcesOf = (kind, id) => sourceIndex.get(kind)?.get(id) || [];
  const cert = extra.cert || null;

  /* 公司 */
  const co = { ...(page && page.company || {}), ...(state.company || {}) };
  const biz = readJSON(path.join(DIR.company, 'biz.json'), null);
  const overviewCurrent = overviewIsCurrent(page, confirmed);
  const overviewPending = !!page?.page?.id && !overviewCurrent;
  const company = { name: co.name || '', initials: co.initials || '', logo: (companyLogo(DIR) || {}).v || 0, oneLiner: co.oneLiner || '', ready: !!(page || state.company), confirmed: overviewCurrent && !!(confirmed || (state.intake && state.intake.state === 'complete')),
    ...(biz && BIZ_TYPES[biz.type] ? { bizType: biz.type } : {}),
    // G4：公司資料清單的修改（已套用未合併的創辦人操作）；公司概覽頁、「複製公司資料」及 ask.mjs --brief 全文經此讀現行值
    ...(co.info && typeof co.info === 'object' ? { info: co.info } : {}) };
  const values = page ? registryValues(page, confirmed) : {};
  const nextRow = page && page.glance && (page.glance.rows || []).find(r => r.plan === 'G5');
  const quarter = quarterGoalOf(page, confirmed, state, values);
  const goals = state.goals ? { ...state.goals, quarter } : { quarter };
  const money = moneyView(DIR, { today: ymd(today), full: false });
  const storedNextAction = storedNextActionOf(state, page, confirmed, values);

  /* 里程碑 */
  // J1 單元 15：與交給 Zero 的公司概覽同一來源（milestoneSource）
  let milestones = milestoneSource(state, page, confirmed).map(m => ({ ...m, sources: sourcesOf('milestone', m.id) }));
  const currentOpId = (item, field) => { const h = (item.history || []).findLast(entry => entry.field === field && !entry.stale); return h?.source?.kind === 'op' && h.source.id ? { opId: h.source.id } : {}; };
  // 修補單元 9 審閱嚴重 1：經改先後一併停做（routeOrder 帶 stop）的站另交 stopOp，頁面「已停做的里程碑」的還原改送 restore of routeOrder，連等它的站的先後一併改回（只在這種站加欄，其他站形狀不變）
  const stopOpOf = m => (m.history || []).findLast(h => h.field === 'archivedAt' && !h.stale)?.op === 'routeOrder' ? { stopOp: 'routeOrder' } : {};
  const archivedMilestones = milestones.filter(m => m.archivedAt).map(m => ({ ...m, ...currentOpId(m, 'archivedAt'), ...stopOpOf(m) }));
  milestones = milestones.filter(m => !m.archivedAt);
  const lines = Array.isArray(state.lines) && state.lines.length ? state.lines : [{ id: 'main', name: '主線' }];
  // 乙2 單元 2：畫面不再自行推算進行中（帳本有就照帳本）；未有帳本（由公司概覽建）時經同一規則（route-rules routeStep）算出應開的站，只供顯示，不寫入
  if (!(Array.isArray(state.milestones) && state.milestones.length)) { const open = new Set(routeStep(milestones, { route: hasRoute(state) }).open.map(x => x.id)); for (const m of milestones) if (open.has(m.id)) m.state = 'active'; }
  // 假設清單：帳本有就照帳本（級別只由你確認改），冇就由公司概覽列出（全部「假設」級）
  const asList = state.company && Array.isArray(state.company.assumptions) ? state.company.assumptions : assumptionsFromPage(page);
  const ACTED = ['did', 'paid', 'stuck'];
  const assumptions = { list: asList.map(a => { const last = a.history?.findLast(h => h.field === 'status' && !h.stale); return { id: a.id, text: a.text, grade: a.grade || 'guess', status: a.status || 'open', changedAt: a.changedAt || '', sources: sourcesOf('assumption', a.id), ...(a.status === 'dropped' ? currentOpId(a, 'status') : {}), ...(a.status === 'dropped' && last?.source?.kind === 'overview' && last.to === 'dropped' ? { droppedBy: 'overview' } : {}) }; }), guess: asList.filter(a => (a.grade || 'guess') === 'guess').length, acted: asList.filter(a => ACTED.includes(a.grade)).length };
  // 乙2 單元 8：交給頁面的路線資料，只在公司有路線資料時交（沒有路線資料的公司資料形狀與底本相同；頁面以有沒有 routeInfo 分辨）。
  // 交創辦人處理而沒有自動退回的站＝routeStep 的 hold（later 其後有紀錄、noReason 未經你確認而開始條件不成立）
  const routed = hasRoute(state), ledgerMs = Array.isArray(state.milestones) && state.milestones.length ? state.milestones : milestones;
  // 單元 9 甲：每站自己的下一個對外動作（未取消、有所屬站；未歸屬的不掛站），只在有路線資料時交，頁面按站畫小旗
  // 修補單元 9 審閱細節 2：已完成或不可準備的站不掛小旗（listActions 的 inactive、prepare）
  const stationActs = routed ? listActions(state).filter(a => a.milestoneId && !a.cancelled && !a.inactive && a.prepare) : [];
  const routeHeld = routed ? new Map(routeStep(ledgerMs, { tasks: state.tasks || [], route: true }).hold.map(h => [h.id, h.why])) : new Map();
  const orderUnconfirmed = lines.filter(ln => !milestones.some(m => (m.lineId || 'main') === ln.id && m.pathStatus === 'confirmed') && milestones.some(m => (m.lineId || 'main') === ln.id)).map(ln => ln.id);
  for (const m of milestones) {
    m.lineId = m.lineId || 'main';
    m.short = m.short || m.title;
    // 修補單元 9 審閱細節 3：waitedBy 誰以 dependsOn 等這站，與伺服器 waitingOn 同一判法（待處理、停做、未確認的站不算），頁面停做及「先後待你定」照用
    if (routed) m.route = { ...stationRoute(m, ledgerMs, state, lines), waitedBy: waitingOn(ledgerMs, m.id), canPrepare: canPrepare(state, m.id), ...(routeHeld.has(m.id) ? { hold: routeHeld.get(m.id) } : {}), orderHold: !!m.orderHold, ...((a => a ? { next: { text: String(a.text || ''), date: a.date || '', ...(a.pendingUpdate ? { pendingUpdate: true } : {}) } } : {})(stationActs.find(a => a.milestoneId === m.id))) };
    if (m.trial) {
      const until = parseDay(m.trial.until), started = parseDay(m.trial.startedAt);
      m.trial.daysLeft = until ? daysBetween(today, until) : null;
      m.trial.notStarted = !started || started > today;
      m.trial.overdue = !!(until && until < today && !m.trial.verdict) || !!(m.trial.stopSignal && m.trial.stopSignal.met);
    }
    for (const w of m.watchItems || []) {
      const h = w.history || [];
      w.unconfirmed = !h.length;
      w.lastChange = h.length ? h[h.length - 1].at : null;
      w.trend = h.length >= 2 ? Math.sign(Number(h[h.length - 1].value) - Number(h[h.length - 2].value)) || 0 : null;
    }
  }

  // 下一個對外動作：只有明確日期才作逾期判定；舊資料沒有日期時維持原有顯示。
  const activeMilestones = milestones.filter(m => m.pathStatus === 'confirmed' && m.state !== 'done').sort((a, b) => (a.state === 'active' ? -1 : 0) - (b.state === 'active' ? -1 : 0) || (a.order || 0) - (b.order || 0));
  // J1 單元 15：與交給 Zero 的公司概覽同一判斷（nextActionView）
  const { linkedMilestone, actionText, actionDate, cancelled, missingAction, completedLink, staleDate } = nextActionView(storedNextAction, milestones.concat(archivedMilestones), today);
  // 單元 9 甲（審閱丙第 13 項）：有路線資料時建議的站與外殼同一揀法（可準備資格，line-actions prepareStations），不建議未可開始的站；沒有路線資料照舊
  const suggestedMilestone = routed ? milestones.find(m => m.id === (prepareStations(state)[0] || {}).id) || null : activeMilestones[0] || null;
  const suggestion = (missingAction || completedLink) && suggestedMilestone && String(suggestedMilestone.event || suggestedMilestone.short || '').trim()
    ? { text: String(suggestedMilestone.event || suggestedMilestone.short).trim(), milestoneId: suggestedMilestone.id, milestone: suggestedMilestone.short || suggestedMilestone.title || '' } : null;
  const nextAction = {
    ...(storedNextAction || {}), text: actionText, date: actionDate, milestone: linkedMilestone ? linkedMilestone.short || linkedMilestone.title || '' : '',
    stale: missingAction || !!(storedNextAction && storedNextAction.pendingUpdate) || completedLink || staleDate,
    missing: missingAction, completedLink, staleDate, suggestion
  };

  /* 問題包 → 待你處理（同 Founder Desk 待決事項同一份清單） */
  const packs = listedPacks.filter(p => p.open > 0);
  const decisions = Array.isArray(state.decisions) ? state.decisions : [];
  const msTitle = id => (milestones.find(m => m.id === id) || {}).short || '';
  const allTodo = buildTodo(DIR, { state, milestones, company, page, now });
  const todo = allTodo.filter(t => t.lane !== 'brain');
  const brainTodo = allTodo.filter(t => t.lane === 'brain');
  const snoozed = snoozedTodo(DIR, { state, milestones, company, page, now }).filter(t => t.lane !== 'brain');

  /* 工作（看板） */
  const COL = { planned: 'todo', active: 'doing', waiting: 'waiting', blocked: 'blocked', review: 'review', done: 'done', cancelled: null };
  const rawTasks = Array.isArray(state.tasks) ? state.tasks : [];
  const byTask = Object.fromEntries(rawTasks.map(t => [t.id, t]));
  const openPackIds = new Set(packs.map(p => p.id));
  // 負責人（約定）：owner 為 'founder'／'ai'／成員編號。「由人處理」＝創辦人或成員；成員離開後工作歸創辦人名下顯示，owner 不改寫
  const actorsList = ((state.company || {}).actors) || [], human = t => ownerKind(t.owner) !== 'ai';
  const founderDone = t => t.status === 'done' && !(t.needsAcceptance && !t.acceptedBy) && (!human(t) || t.confirmedBy === 'founder');   // 要驗收而未驗收的不算完成（同 schema.js unifiedStatus）
  const msOrder = id => { const m = milestones.find(x => x.id === id); return m ? (m.order || ((milestones.find(x => x.id === m.branchFrom) || {}).order || 50) + 0.5) : 99; };
  // 等候乜：另一項工作、你一個決定、你一個現實行動、外部回覆（可附預計日期）；做咗／答咗／收到就唔再等
  function waitOf(t) {
    const w = t.waitFor;
    if (!w) return (t.status === 'waiting' || t.status === 'blocked') && t.waitingFor ? { kind: 'other', text: t.waitingFor, done: false } : null;
    if (w.kind === 'task') { const o = byTask[w.id] || {}; return { kind: 'task', text: '工作「' + (o.title || '另一項工作') + '」完成', done: !!byTask[w.id] && founderDone(o) }; }
    if (w.kind === 'action') { const o = byTask[w.id] || {}; return { kind: 'action', text: '你先「' + (o.title || '一個行動') + '」' + (o.dueAt ? '（' + o.dueAt.slice(5, 10).replace('-', '/') + '）' : ''), done: !!byTask[w.id] && founderDone(o) }; }
    if (w.kind === 'decision') { const p = packs.find(x => x.id === w.packId); return { kind: 'decision', text: '你決定「' + (p ? p.title : w.text || '一個決定') + '」', done: !openPackIds.has(w.packId) }; }
    if (w.kind === 'external') return { kind: 'external', text: (w.who || '對方') + '回覆' + (w.text ? '：' + w.text : ''), eta: w.eta || '', done: !!w.received };
    return null;
  }
  // 點解排先（固定規則，由上至下）：1 日期迫近（你嘅行動之前要準備好）；2 等得耐（對方要幾個星期先決定）；3 風險大（測試關鍵假設）；4 其餘照次序
  function whyOf(t) {
    if (founderDone(t) || t.status === 'cancelled') return null;
    if (t.firstBatch) return { rule: 0, key: String(t.updatedAt || ''), text: '缺少的資料：首批工作，排最前' };
    const soon = [];
    if (human(t) && t.dueAt) soon.push({ at: t.dueAt, title: t.title, self: true });
    for (const id of [].concat(t.prepFor || [])) { const a = byTask[id]; if (a && a.dueAt && !founderDone(a)) soon.push({ at: a.dueAt, title: a.title }); }
    const s = soon.sort((a, b) => String(a.at).localeCompare(String(b.at)))[0];
    if (s) { const n = daysBetween(today, parseDay(s.at) || today); if (n <= 14) return { rule: 1, key: String(s.at), text: s.self ? (n <= 0 ? '已到期，完成後需你確認' : n + ' 日後到期') : (n <= 0 ? '今日' : n + ' 日後') + '你需要「' + s.title + '」，之前要準備好' }; }
    if (t.longWait && t.longWait.weeks) return { rule: 2, key: String(99 - t.longWait.weeks).padStart(3, '0'), text: (t.longWait.who || '對方') + '通常需要約 ' + t.longWait.weeks + ' 星期才作決定，須及早開始' };
    if (t.riskTest) return { rule: 3, key: '', text: '測試關鍵假設「' + t.riskTest + '」：假設不成立則整個生意模式不成立' };
    const ord = msOrder(t.milestoneId);
    return { rule: 4, key: String(Math.round(ord * 10)).padStart(4, '0') + String(t.updatedAt || ''), text: t.milestoneId ? '按路線次序（' + (msTitle(t.milestoneId) || '') + '）' : t.capabilityId ? '其他工作，按次序' : '臨時工作，按提交先後' };   // R-1 ⑧：能力建設第一版收起（J2-23），字眼改「其他工作」
  }
  const tasks = rawTasks.map(t => {
    let col = COL[t.status];
    if (t.status === 'done' && t.needsAcceptance && !t.acceptedBy) col = 'review';
    // 你嘅現實行動：AI 唔可以標完成；未經你確認嘅「完成」一律當待你確認
    if (human(t) && t.status === 'done' && t.confirmedBy !== 'founder') col = 'review';
    const wait = waitOf(t), why = whyOf(t), ov = human(t) ? ownerView(t, actorsList) : null;
    const cancelledAt = t.status === 'cancelled' ? (t.cancelledAt || (Array.isArray(t.history) ? t.history.findLast(h => h?.field === 'status' && h.to === 'cancelled')?.at : undefined)) : undefined;
    const cancelledDay = parseDay(cancelledAt), cancelledAge = cancelledDay ? daysBetween(cancelledDay, today) : -1;
    const recentlyCancelled = t.status === 'cancelled' && cancelledAge >= 0 && cancelledAge < 7;
    return { id: t.id, title: t.title, status: t.status, column: col, sources: sourcesOf('todo', t.id), ...(cancelledAt ? { cancelledAt } : {}), ...(recentlyCancelled ? { recentlyCancelled: true, ...currentOpId(t, 'status') } : {}), milestoneId: t.milestoneId || '', milestone: msTitle(t.milestoneId), adhoc: t.adhoc === true || (!t.milestoneId && !t.capabilityId && !human(t)), capability: !!t.capabilityId,
      owner: human(t) ? 'founder' : 'ai', teammateId: human(t) ? '' : t.teammateId || '', ...(ov && ov.kind === 'team' ? { assigneeId: ov.actorId, assignee: ov.name, ...(ov.paused ? { assigneePaused: true } : {}) } : {}), ...(ov && ov.left ? { ownerLeft: true, formerOwner: ov.name } : {}), dueAt: t.dueAt || '', scenarioId: t.scenarioId || '', prepFor: [].concat(t.prepFor || []).map(id => (byTask[id] || {}).title).filter(Boolean),
      wait: wait && !wait.done ? wait : null, ready: !(wait && !wait.done) && !founderDone(t) && col !== 'review', why,
      // U14 遮蔽：工作不顯示崗位卡稱號。
      teammate: human(t) ? (ov && ov.kind === 'team' ? ov.name : '你') : '', next: t.next || '', updatedAt: t.updatedAt || '', packId: t.packId || '', waitingFor: t.waitingFor || '', artifact: t.artifactTitle || '' };
  }).filter(t => t.column || t.recentlyCancelled).sort((a, b) => ((a.why ? a.why.rule : 9) - (b.why ? b.why.rule : 9)) || String(a.why ? a.why.key : '').localeCompare(String(b.why ? b.why.key : '')));

  /* 兩站並行：最多兩站同時進行（試行另計），第二站要你確認 */
  // 單元 9 甲（審閱丙第 13 項）：有路線資料時同時進行的站不計每月重複站（永遠進行中，不是「同時做」的另一站）；count 與 ids 一致
  const inProgress = milestones.filter(m => m.pathStatus === 'confirmed' && ['active', 'waiting', 'blocked'].includes(m.state) && (!routed || countsTowardGoal(m))).sort((a, b) => (a.order || 0) - (b.order || 0));
  const second = inProgress[1];
  const parallel = { count: inProgress.length, max: 2, ids: inProgress.map(m => m.id), confirmedAt: second ? second.parallelConfirmedAt || '' : '', confirmed: !second || !!second.parallelConfirmedAt, over: inProgress.length > 2 };

  /* AI 工作紀錄：帳本 runs + 原型外殼嘅 status.json */
  // 呢次工作屬邊項生意大腦：由外殼狀態檔真實記錄讀出（體檢／商機掃描嘅進行中步驟、紅藍對打、情景演練）；冇對應就留空
  const brainItemOf = r => { const st = (r.steps || []).find(s => String(s.key || '').startsWith('brain-') && s.state === 'running'); return st ? String(st.key).slice(6) : r.kind === 'opportunities' ? 'opportunities' : r.kind === 'debate' ? 'wargame' : r.noteType === 'practice-prep' || r.noteType === 'debrief' ? 'scenario' : ''; };
  const shellRuns = (status.runs || []).map(r => ({ id: r.id, type: r.kind === 'intake' ? 'inbox' : r.kind === 'note' ? 'inbox' : 'inbox', label: (r.steps || []).find(s => s.key === 'ai')?.label || r.label || String((r.steps || []).find(s => s.key === 'received')?.detail || ''), state: r.state === 'running' ? 'running' : r.state === 'done' ? 'ended' : r.state === 'failed' ? 'failed' : r.state === 'waiting' ? 'waiting' : 'ended',
    startedAt: r.startedAt, endedAt: r.endedAt || '', lastAt: (r.steps || []).map(x => String(x.at || '')).concat(String(r.startedAt || ''), String(r.aiActive || '')).sort().pop(), summary: r.result && r.result.summary || r.error || '', artifacts: (r.result && r.result.artifacts || []).length, moduleIds: ['ai-week', 'artifacts'], aiStarted: !!(r.steps || []).find(s => s.key === 'ai'), aiActive: !!r.aiActive, kindRaw: r.kind || '', brainItem: brainItemOf(r) }));
  // 同一次 run 兩邊都有（排程 run、你送出後嘅 run 都記入帳本）：照用外殼狀態嗰份（名稱、狀態、產出），加上帳本嘅觸發來源同收尾；只喺帳本有嘅（例如跳過嘅排程 run）照帳本
  const ledgerById = Object.fromEntries((Array.isArray(state.runs) ? state.runs : []).map(r => [r.id, r])), shellIds = new Set(shellRuns.map(r => r.id));
  const readReceipt = id => /^R[\w-]{1,40}$/.test(String(id || '')) && DIR.work ? readJSON(path.join(DIR.work, id, 'receipt.json'), null) : null;
  const runs = [...shellRuns.map(r => { const l = ledgerById[r.id]; return l ? { ...r, type: l.type || r.type, trigger: l.trigger, ending: l.ending, slot: l.slot, ledgerSummary: l.summary || '', ...(l.missedAt ? { missedAt: l.missedAt } : {}), ...(l.briefFor ? { briefFor: l.briefFor } : {}) } : r; }), ...(Array.isArray(state.runs) ? state.runs : []).filter(r => !shellIds.has(r.id)).map(r => ({ ...r }))].sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
  // J9-11：收尾及「未完成」照 rhythm-lib 一個判斷（頁面照用 r.unfinished）；外殼紀錄的失敗不帶 rejected，帳本的一併計入
  for (const r of runs) { const l = ledgerById[r.id], basis = l ? { ...r, rejected: !!(r.rejected || l.rejected) } : r; r.ending = runEnding(basis); r.unfinished = runUnfinished(basis); }
  for (const r of runs) {
    // 只讀今日每日工作的收據（開工卡及「Zero 交件」只用今日那次；首頁每幾秒讀一次，不為舊日子逐件讀檔）
    const l = ledgerById[r.id]; if (!l || !Array.isArray(l.items) || !['on-demand', 'rhythm', 'interview'].includes(l.type) || String(l.workDay || l.startedAt || '').slice(0, 10) !== ymd(today)) continue;
    r.items = l.items.map((item, index) => { const workId = String(item.workId || (index ? l.id + '-i' + (index + 1) : l.id)); const rc = readReceipt(workId) || {}; return { n: index + 1, workId, ending: item.ending || '', summary: String(rc.summary || ''), hasDelivery: (Array.isArray(rc.artifacts) && rc.artifacts.some(a => a && isOutputMd(a.file))) || (Array.isArray(rc.founderNext) && rc.founderNext.some(x => String(x || '').trim())), accept: deliveryAcceptState((Array.isArray(state.tasks) ? state.tasks : []).find(t => t && t.id === (item.taskId || rc.taskId)), workId) }; });
    r.outputs = r.items.filter(i => i.ending === 'artifact').length;
    const start = Date.parse(l.startedAt), end = Date.parse(l.endedAt); if (Number.isFinite(start) && Number.isFinite(end) && end >= start) r.seconds = Math.round((end - start) / 1000);
  }
  const running = runs.find(r => r.state === 'running');

  /* 事件 */
  // J4 單元 F（N-108）：生意大腦「等你處理」只計一次：屬生意大腦的題包，加上未有題包而等你的項目（去處已是題包的不重計）；總頁標題、分頁徽章、等你處理條同用
  const brainBase = loadBrain(DIR, { now, runs: status.runs || [], packs, state }), brainPackHrefs = brainTodo.filter(t => t.brain).map(t => t.href);
  const brainWaitOnly = (brainBase.items || []).filter(x => x.status === 'waiting' && !brainPackHrefs.includes(x.waitHref) && !/^\/#\/ask\//.test(x.waitHref || ''));
  const brain = { ...brainBase, pending: brainTodo.length, waitCount: brainTodo.filter(t => t.brain).length + brainWaitOnly.length };
  { const oppItem = (brain.items || []).find(x => x.id === 'opportunities'); if (oppItem) { oppItem.scan = oppScanView(DIR, state, runs, packs, oppItem.detail); oppItem.layout = oppLayoutView(DIR, state, packs, oppItem.detail); } }
  const actorIds = ((state.company || {}).actors) || [], moneyForPeople = moneyWithResolvedActors(readMoney(DIR), actorIds);
  const enrichProspects = detail => {
    if (!detail || !Array.isArray(detail.prospects)) return detail;
    return { ...detail, prospects: detail.prospects.map(prospect => {
      const id = resolveActorId(actorIds, prospect && prospect.id);
      if (!id) return prospect;
      const paid = payerStats(moneyForPeople.records, id, moneyForPeople.links, moneyForPeople.mainCurrency);
      const needsEvidence = liveRecords(moneyForPeople.records).some(record => {
        const linked = record.counterpartId || moneyForPeople.links[record.payerKey];
        return record.dir === 'in' && !record.refund && record.category !== 'funding' && !hasEvidence(record) && linked === id;
      });
      return { ...prospect, fromMerge: actorIds.filter(a => a && a.id !== id && resolveActorId(actorIds, a.id) === id).map(a => a.name), money: { ...paid, needsEvidence } };
    }) };
  };
  if (Array.isArray(brain.items)) brain.items = brain.items.map(item => item && item.id === 'pipeline' ? { ...item, detail: enrichProspects(item.detail) } : item);
  // 結果卡意見事件：標題用現時顯示版嘅卡名（帳本原文唔改；卡名改寫過都一致）
  const fbTitle = e => { const f = e.type === 'input' && /^你對「.*」的意見：/.test(String(e.title || '')) && brain && brain.feedback && brain.feedback[(e.relatedIds || [])[0]];
    return f && f.title ? { ...e, title: '你對「' + (f.itemName ? f.itemName + '：' : '') + f.title + '」的意見：' + String(e.title).replace(/^你對「.*」的意見：/, '') } : e; };
  // J1 流程模擬審查：交入時沒有確實日子的事，事件標題內的日子標「日期屬假定」（帳本原文唔改）
  const inputById = new Map((Array.isArray(state.inputs) ? state.inputs : []).filter(Boolean).map(i => [i.id, i]));
  const assumedTitle = e => { if (!e || e.type !== 'input') return e; const id = [...(e.relatedIds || []), ...(e.source && e.source.kind === 'input' ? [e.source.id] : [])].find(x => inputById.has(x)); const t = id ? markAssumedDay(e.title, inputById.get(id)) : e.title; return t === e.title ? e : { ...e, title: t }; };
  const events = (Array.isArray(state.events) ? state.events : []).map(fbTitle).map(assumedTitle).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  // 只記錄（冇開 AI）嘅外殼工作唔算 AI 事件：佢哋已經記咗做創辦人輸入
  for (const r of shellRuns) if ((r.state === 'ended' || r.state === 'failed') && r.aiStarted) events.push({ id: 'ev-' + r.id, at: r.endedAt || r.startedAt, actor: 'ai', type: 'run', title: (r.state === 'failed' ? 'Zero 工作未完成：' : 'Zero 完成工作：') + (r.label || ''), relatedIds: [r.id], moduleIds: ['ai-week', 'artifacts'] });
  events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const businessEvents = events.filter(e => !['run', 'health', 'capability'].includes(e.type));

  /* 輸入同訪問 */
  const inputs = Array.isArray(state.inputs) ? state.inputs : [];
  const inboxFiles = fs.existsSync(DIR.inbox) ? fs.readdirSync(DIR.inbox).filter(f => !f.startsWith('.')) : [];
  const unprocessed = inputs.filter(i => i.status === 'unprocessed').map(i => ({ id: i.id, title: correctedInputTitle(i), at: i.receivedAt }));
  // 預填同放入文件嘅附件跟住說明檔，唔另計
  for (const f of inboxFiles) if (!/-(?:prefill|note-doc-file)-\d+-/.test(f) && !(isInboxAttachment(f) && !/-intake-\d+-/.test(f)) && !unprocessed.some(u => u.title === f)) unprocessed.push({ id: f, title: /-intake(\.md|-)/.test(f) ? '公司資料（' + NAMES.ui.intake + '）' : /-prefill\.md$/.test(f) ? '由文件預填（Zero 正在讀）' : /-note-doc\.md$/.test(f) ? '文件（等 Zero 閱讀）' : /-note-/.test(f) ? '你的要求（等 Zero 處理）' : /-feedback-/.test(f) ? '你對生意大腦的意見' : '文件', at: '' });
  const awaiting = inputs.filter(i => i.status === 'awaitingFounder').map(i => ({ id: i.id, title: correctedInputTitle(i), question: i.awaitingFounderText || '', packId: i.packId || '', at: i.receivedAt }));
  const recentInputs = inputs.filter(i => i.status === 'processed').sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt))).slice(0, 3).map(i => ({ id: i.id, title: correctedInputTitle(i), at: i.receivedAt, effects: (i.effects || []).map(e => e.change).filter(Boolean) }));
  // 輸入頁「真實事件」欄：最近記錄嘅真實事件（任何狀態）同各自收據
  const eventInputs = inputs.filter(i => i.eventDate).sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt))).slice(0, 4).map(i => ({ id: i.id, title: correctedInputTitle(i), at: i.receivedAt, date: i.eventDate, status: i.status, packId: i.packId || '', effects: (i.effects || []).map(e => e.change).filter(Boolean), unreadable: Array.isArray(i.unreadable) ? i.unreadable.map(u => ({ file: String(u.file || ''), reason: String(u.reason || '') })) : [] }));
  const interviews = state.interviews || null;
  const rhythm = state.company && state.company.rhythm || null;
  // 排程狀態（系統頁）：邊個負責按時叫 AI 開工、上次實際觸發、下次開工；作業系統排程未安裝就冇「下次」
  const schedMark = sample ? null : scheduleMark(DIR);
  const scheduler = sample ? 'demo' : extra.scheduler === 'sim' ? 'sim' : schedMark && schedMark.mode === 'server' ? 'server' : 'none';
  // 嚴重缺陷 GAP-03（系統頁同一病）：只處理收件的排程工作不當「上次排程」
  const lastSched = (Array.isArray(state.runs) ? state.runs : []).filter(r => r && r.trigger === 'schedule' && r.type !== 'inbox').sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))).pop() || null;
  const ranToday = (Array.isArray(state.runs) ? state.runs : []).some(r => isSlotRun(r, ymd(now)));
  // 嚴重缺陷 K-11：暫停（創辦人暫停或自動停止）時不算下一次開工；系統頁按 paused 寫明恢復前不會自動開工
  const schedulePaused = !!(state.health && (state.health.pausedByFounder || state.health.autoStopped));
  const nextAt = !schedulePaused && scheduler !== 'none' ? nextRunAt(rhythmOf(state), now, { ranToday }) : null;
  const cleanupPending = !!(schedMark && schedMark.mode === 'stopped');
  const due = scheduleEligibility(rhythmOf(state), now, { enabled: scheduler === 'server', sample, aiReady: !!cert, paused: schedulePaused || overviewPending, recorded: (day, slot) => slotClosed(state.runs, slot, now), approvedAt: scheduler === 'server' ? schedMark.approvedAt : '', updatedAt: scheduler === 'server' ? rhythm?.updatedAt : '' });
  const rhythmInfo = { scheduler, paused: schedulePaused, cleanupPending, overviewPending, ranToday, catchUp: due.catchUp, catchUpAt: due.catchUp ? localIso(due.slot) : '', nextRunAt: nextAt ? localIso(nextAt) : '', lastScheduleAt: lastSched ? lastSched.startedAt : '', lastSchedule: lastSched ? { state: lastSched.state, skipReason: lastSched.skipReason || '', ending: runEnding(lastSched), unfinished: runUnfinished(lastSched), rejected: !!lastSched.rejected, rejectReason: lastSched.rejectReason || '', label: lastSched.label || '' } : null };

  /* 日程：14 日清單與月曆共用同一個資料入口。 */
  // J3 單元 C（N-093）：「到公司概覽確認」連去公司概覽頁（之前 /dashboard/overview 是公司現況）
  const OVERVIEW_PAGE = '/proofread.html';
  const actionHref = '/#next-action';
  const rhythmHref = '/dashboard/system?editRhythm=1#sys-rhythm';
  const pathHref = id => '/dashboard/path#' + encodeURIComponent(id);
  const changeTargetHref = id => '/#/change/target/' + encodeURIComponent(id);
  const changeTaskHref = id => '/#/change/task/' + encodeURIComponent(id);
  const calendarFrom = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const calendarTo = new Date(today.getFullYear(), today.getMonth() + 3, 0);
  // J7：等對方做的事標「等對方」，不標「你要做」
  const actionKind = t => { const w = (byTask[t.id] || {}).waitFor; return w && w.kind === 'external' && !w.received ? 'wait' : 'action'; };
  const calendarItems = (from, to, includeExternal = false) => {
    const list = [];
    const add = (date, kind, text, extra2) => {
      const d = parseDay(date); if (!d || d < from || d > to) return;
      list.push({ date: ymd(d), kind, text, overdue: d < today, ...(extra2 || {}) });
    };
    const interviewTodo = todo.find(t => t.type === 'interview');
    if (interviews && interviews.nextOn) {
      add(interviews.nextOn, 'interview', NAMES.d('calInterview'), { href: interviewTodo?.href || rhythmHref, action: interviewTodo ? NAMES.d('calGoAnswer') : NAMES.d('calChangeVisit') });
      const first = parseDay(interviews.nextOn);
      if (first) for (let d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7); d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) if (d >= from && d >= today) add(ymd(d), 'interview', NAMES.d('calInterview'), { href: rhythmHref, action: NAMES.d('calChangeVisit'), planned: true });
    }
    if (interviews && interviews.lastOn) add(interviews.lastOn, 'interview', NAMES.d('calInterviewDone'), { href: OVERVIEW_PAGE, action: NAMES.d('toOverview'), completed: true });
    for (const m of milestones) {
      if (m.pathStatus === 'retired' || m.state === 'done') continue;
      if (m.trial && m.trial.until && !m.trial.verdict) add(m.trial.until, 'trial', NAMES.d('calTrial', { t: m.short }), { milestoneId: m.id, href: pathHref(m.id), action: NAMES.d('calViewPath') });
      if (m.targetDate && m.pathStatus !== 'proposed') add(m.targetDate, 'target', NAMES.d('calTarget', { t: m.short }) + (m.targetDateTentative ? '（' + NAMES.d('tentative') + '）' : ''), { milestoneId: m.id, href: changeTargetHref(m.id), action: NAMES.d('calChangeDate') });
    }
    if (goals && goals.month && goals.month.endsOn) add(goals.month.endsOn, 'target', NAMES.d('calMonthCheck', { t: goals.month.text }), { href: OVERVIEW_PAGE, action: NAMES.d('toOverview') });
    // 你嘅現實行動（有日子嘅）
    for (const t of tasks) if (t.status !== 'cancelled' && t.owner === 'founder' && t.dueAt && t.column !== 'done' && t.column !== 'review' && !taskUnderInactiveMilestone(state, t)) add(t.dueAt, actionKind(t), t.title + (/T\d{2}:\d{2}/.test(t.dueAt) ? ' ' + t.dueAt.slice(11, 16) : ''), { taskId: t.id, milestoneId: t.milestoneId, href: changeTaskHref(t.id), action: NAMES.d('calChangeDate'), who: t.assignee ? { kind: 'member', name: t.assignee } : t.ownerLeft ? { kind: 'left', name: t.formerOwner } : { kind: 'me', name: '' } });
    for (const t of todo) if (t.due) add(t.due, 'decision', NAMES.d('calDecision', { t: t.text }), { href: t.href || '/', action: NAMES.d('calGoAnswer') });
    if (includeExternal && actionDate && !cancelled) add(actionDate, 'external', NAMES.d('calExternal', { t: actionText }), { href: actionHref, action: NAMES.d('calExternalAction') });
    return list.sort((a, b) => (b.overdue - a.overdue) || a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  };
  const horizon = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 14);
  // 清單保留所有逾期項目；已作答同之後每週推算只上月曆
  const sched = calendarItems(new Date(0), horizon).filter(item => !item.planned && !item.completed);
  // 嚴重缺陷 K-11 覆核：暫停時日程清單亦不列下一次開工
  if (!schedulePaused && rhythm && rhythm.runTime && scheduler !== 'none') {
    const shown = rhythmOf(state);
    const next = nextRunAt(shown, now, { ranToday });
    if (next) sched.push({ date: ymd(next), kind: 'ai', text: NAMES.d('calAiWork', { t: shown.runTime }), overdue: false, href: rhythmHref, action: NAMES.d('calChangeTime'), planned: true });
  }
  sched.sort((a, b) => (b.overdue - a.overdue) || a.date.localeCompare(b.date));
  // J7：未定日期的事（例如會議待辦沒有寫日子）另列一組，排在日程清單尾，同樣可以完成、定日子或取消；不上月曆
  const undatedActions = tasks.filter(t => t.status !== 'cancelled' && t.owner === 'founder' && !t.dueAt && t.column !== 'done' && t.column !== 'review' && !taskUnderInactiveMilestone(state, t)).map(t => ({ date: '', kind: actionKind(t), text: t.title, overdue: false, undated: true, taskId: t.id, milestoneId: t.milestoneId, who: t.assignee ? { kind: 'member', name: t.assignee } : t.ownerLeft ? { kind: 'left', name: t.formerOwner } : { kind: 'me', name: '' } }));

  /* 作業網（設計稿 2026-10-28 第 3 節）：「工作中」、亮線同粒子只由真正運行中嘅會話、子代理或者外殼自己嘅 AI 工作觸發；冇新鮮度窗 */
  const work = workOf({ shellRuns, ledgerRuns: Array.isArray(state.runs) ? state.runs : [], sample, busy: !!extra.busy, observed: extra.observed, observeFolders: extra.observeFolders, observePending: extra.observePending, tasks, events, now });
  const hot = new Set();
  for (const s of work.sessions.filter(s => s.state === 'working')) {
    hot.add('system');
    for (const id of s.moduleIds) hot.add(id);
    if (s.taskIds.length) { hot.add('ai-week'); hot.add('now'); }
  }
  const active = milestones.find(m => m.state === 'active' || m.state === 'waiting' || m.state === 'blocked') || null;
  const trials = milestones.filter(m => m.pathStatus === 'trial');
  const options = (Array.isArray(state.pathOptions) ? state.pathOptions : []).filter(o => o.status === 'open' && !archivedMilestones.some(m => m.id === o.branchFromMilestoneId));
  // U14 遮蔽：畫面按沒有崗位卡呈現。
  const teammates = [];
  const health = { ...(state.health || {}), warnings: [...((state.health || {}).warnings || [])] };
  // 乙2 單元 8（主會話 12-19 定）：創辦人已拿走兩站上限，「超過兩個里程碑上限」「第二個里程碑未經你確認」兩句一律不出（有沒有路線資料都一樣）；
  // parallel 照留形狀（max、over、confirmed 只為舊呼叫者），交創辦人處理的站另見每站 route.hold 及 routeInfo.held
  const pausedCalendar = !!(health.pausedByFounder || health.autoStopped);
  const calendarRhythm = rhythmOf(state);
  const canPlanCalendar = !!(rhythm && rhythm.runTime && scheduler !== 'none');
  const plannedRunDays = [], pausedDays = [];
  // 過去只看帳本；未來從同一個「下次開工」判斷開始推算（包括 ranToday）。
  const nextCalendarRun = canPlanCalendar ? nextRunAt(calendarRhythm, now, { ranToday }) : null;
  const firstPlannedDay = nextCalendarRun ? dayStart(nextCalendarRun) : null;
  for (let d = new Date(today.getFullYear(), today.getMonth(), today.getDate()); d <= calendarTo; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    // 今日只有未到開工時間又未開過工先算推算
    if (d.getTime() === today.getTime() && !due.catchUp && !(firstPlannedDay && firstPlannedDay.getTime() === today.getTime())) continue;
    if (!isRunDay(calendarRhythm, d)) continue;
    if (pausedCalendar) pausedDays.push(ymd(d));
    else if ((due.catchUp && d.getTime() === today.getTime()) || (firstPlannedDay && d >= firstPlannedDay)) plannedRunDays.push(ymd(d));
  }
  const calendar = {
    from: ymd(calendarFrom), to: ymd(calendarTo),
    runDays: calendarRunDays(state.runs, calendarFrom, calendarTo, today),
    plannedRunDays, paused: pausedCalendar, pausedDays,
    items: calendarItems(calendarFrom, calendarTo, true),
    rhythm: rhythm ? { runCadence: calendarRhythm.runCadence, runTime: calendarRhythm.runTime, interviewWeekday: calendarRhythm.interviewWeekday, scheduler } : null,
    quarter: goals && goals.quarter ? { text: goals.quarter.text || '', endsOn: goals.quarter.endsOn || '', target: goals.quarter.target || null } : null,
    ready: company.ready && company.confirmed
  };
  // 模組狀態：等待、受阻由帳本事實推導（靜態色）；工作中只由作業網入面工作中嘅會話推導
  const pick = (...c) => ['unknown', 'blocked', 'waiting', 'working'].find(s => c.includes(s)) || 'idle';
  const lit = id => hot.has(id) ? 'working' : '';
  const workingTasks = new Set(work.tasks.filter(t => t.state === 'working').map(t => t.id));
  if (tasks.some(t => workingTasks.has(t.id) && t.teammate && t.owner !== 'founder')) hot.add('team');
  const activity = {
    now: pick(active && active.state === 'blocked' ? 'blocked' : '', active && active.state === 'waiting' ? 'waiting' : '', lit('now')),
    evidence: pick(lit('evidence')),
    // J3 單元 C（N-030）：待決事項有逾期不寫「受阻」（受阻指工作卡住）；照「等待回覆」，該格一行照寫「已逾期 n 日」
    decisions: pick(todo.length ? 'waiting' : '', lit('decisions')),
    paths: pick(trials.some(m => m.trial && m.trial.overdue) ? 'blocked' : '', options.length ? 'waiting' : '', lit('paths')),
    'ai-week': pick(tasks.some(t => t.column === 'blocked') ? 'blocked' : '', tasks.some(t => t.column === 'waiting') ? 'waiting' : '', lit('ai-week')),
    inputs: pick(awaiting.length ? 'waiting' : '', work.inbox.processing ? 'working' : ''),
    team: pick(teammates.some(t => t.lifecycle === 'planned' && t.activationTaskId) ? 'waiting' : '', lit('team')),
    recent: 'idle',
    artifacts: pick(lit('artifacts')),
    system: pick(!cert || health.autoStopped ? 'blocked' : '', (health.warnings || []).length ? 'waiting' : '', lit('system'))
  };

  /* 頁首指標 */
  const counted = milestones.filter(m => (m.pathStatus === 'confirmed' || m.pathStatus === 'trial') && countsTowardGoal(m));   // 乙2 單元 7：完成比只計非重複站
  const metrics = {
    quarter: { done: counted.filter(m => m.state === 'done').length, total: counted.length, text: goals && goals.quarter ? goals.quarter.text : '', endsOn: goals && goals.quarter ? goals.quarter.endsOn : '', target: goals && goals.quarter ? goals.quarter.target || null : null },
    pending: pendingCount,
    inbox: unprocessed.length,
    nextInterview: interviews && interviews.nextOn || '',
    repliesWaiting: fs.existsSync(DIR.replies) ? fs.readdirSync(DIR.replies).filter(f => f.endsWith('.md')).length : 0
  };

  /* 你上次嚟之後 */
  // 路徑事件之後受影響節點保留細外環，直到創辦人下次打開公司現況頁（同「上次離開之後」同一界線，規劃書 4.2）；第一次打開冇外環
  let since = null, pathTouched = [];
  const last = extra.lastSeen;
  if (last && last.at) {
    const t = new Date(last.at).getTime();
    const ran = runs.filter(r => new Date(r.startedAt).getTime() > t && r.aiStarted !== false && r.state !== 'skipped'), after = ran.filter(r => r.state !== 'running' && r.state !== 'waiting' && !r.unfinished), unfinishedN = ran.filter(r => r.unfinished || r.state === 'waiting').length;   // K-14：「完成了 n 次」只計做完的（未完成照 rhythm-lib runUnfinished）
    const msIds = new Set((state.milestones || []).map(m => m.id));
    pathTouched = [...new Set(events.filter(e => (e.type === 'path' || e.type === 'milestone') && new Date(e.at).getTime() > t).flatMap(e => (e.relatedIds || []).filter(id => msIds.has(id))))];
    const catchUpRun = runs.filter(r => r && r.missedAt && r.state !== 'skipped' && new Date(r.startedAt).getTime() > t).sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0];
    since = { at: last.at, awayDays: Number.isFinite(t) ? Math.max(0, daysBetween(new Date(last.at), now)) : 0, runs: after.length, unfinished: unfinishedN, withOutput: after.filter(r => r.artifacts > 0 || (r.ending === 'artifact')).length, waiting: todo.length, latest: (businessEvents.find(e => new Date(e.at).getTime() > t) || {}).title || '', catchUp: catchUpRun ? { missedAt: catchUpRun.missedAt, startedAt: catchUpRun.startedAt, state: catchUpRun.state === 'running' ? 'running' : catchUpRun.unfinished ? 'failed' : 'done' } : null };   // K-14：只有做完才寫已補做；用合併後紀錄及 rhythm-lib runUnfinished 一個判斷
  }

  /* 甲板 */
  const lastRun = runs.find(r => r.state !== 'running' && r.aiStarted !== false);
  const deck = {
    nextDecision: todo.find(t => ['trial', 'order', 'autoStop', 'path', 'blocking', 'decision'].includes(t.type)) || todo[0] || null,
    recentChanges: events.filter(e => e.type === 'path' || e.type === 'milestone').slice(0, 3),
    freshness: { ledgerAt: state.updatedAt || (status.updatedAt || ''), lastRunAt: lastRun ? (lastRun.endedAt || lastRun.startedAt) : '' }
  };

  /* 指引：而家最要緊嗰一步（阻塞卡） */
  const ivDone = !!(interviews && interviews.lastOn), firstAccept = todo.find(t => t.type === 'acceptance') && !(state.tasks || []).some(t => t.acceptedBy === 'founder');
  const hasInterview = !!(interviews && interviews.nextOn) && todo.some(t => t.type === 'interview');
  const guide = !cert ? 'noAI' : !company.ready ? 'noCompany' : !company.confirmed ? 'proofread' : firstAccept ? 'accept' : !ivDone ? (hasInterview ? 'firstInterview' : 'waitInterview') : 'daily';

  /* 0.41.0 Zero 團隊分工：團隊頁（R2）、節奏及用量（R5）、回饋卡及今日交付（R4、R6、R7）；舊資料沒有新欄時照資料約定「舊資料沒有時」 */
  let startLines = [];
  try { startLines = fs.readFileSync(path.join(DIR.ledger, 'ai-starts.log'), 'utf8').split('\n').filter(Boolean); } catch { }
  const dayKey = ymd(today);
  const startCounts = startLines.length ? countStarts(startLines, dayKey, { runIds: runIdsOfDay(state, dayKey) }) : null;
  const teleNow = teleOf(runs, rhythm, rhythmInfo, now, state, startCounts);
  // 嚴重缺陷 L1-08：與衝刺停閘（pace-lib unreadCount，數所有未答驗收）同一份清單：已延後的驗收照計
  const unreadN = todo.concat(snoozed).filter(t => t.type === 'acceptance').length;
  const pace = paceView(state, { today: dayKey, counts: startCounts, tele: teleNow, unread: unreadN });
  const stopPack = (pace.zero.autoStopped || pace.zero.paused) && pendingEntries.find(entry => entry.listed.open && ['autoStop', 'paused'].includes(entry.full?.rhythm?.kind));
  pace.zero = { ...pace.zero, autoStopReason: state.health?.autoStopReason || '', ...(stopPack ? { stopPackId: stopPack.listed.id } : {}) };
  const team = teamView(state, { today: dayKey, msTitle, tasks, working: workingTasks, counts: startCounts, actors: actorsList });
  const deliveries = deliveriesView(state, { today: dayKey, msTitle, readReceipt, todo, pace, openTodo: todo.filter(t => ['decision', 'blocking', 'path', 'autoStop', 'acceptance'].includes(t.type)).length });

  return {
    ok: true, sample, now: localIso(now), today: ymd(today), guide, firstWeekDone: ivDone,
    company, goals, nextAction, metrics, money, ext: extra.ext || null, since, pathTouched,
    ai: { ready: !!cert, label: cert ? cert.label : '', certifiedAt: cert ? cert.certifiedAt : '', ...modelDisplay(DIR, cert), busy: !!extra.busy || !!running, running: running ? { label: running.label, startedAt: running.startedAt } : null },
    lines, orderUnconfirmed, ...(routed ? { routeInfo: { orderBasis: orderBasis(ledgerMs), held: [...routeHeld].map(([id, why]) => ({ id, why })), noPrepare: prepareNote(state) } } : {}), milestones: [...milestones, ...archivedMilestones], assumptions, options, todo, brainTodo, snoozed, schedule: sched, undatedActions, calendar, tasks, parallel,
    brain, people: { ...(() => { const v = peopleView(state, { today: ymd(today) }); return { external: v.external, closed: v.closed, team: v.team }; })(), terms: termsView(state), ownership: ownershipOf(state), gapDays: GAP_DAYS, sync: peopleSyncView(DIR, state) },
    teammates: [],
    team, pace, deliveries, rolesSync: { state: 'none' },
    // 乙段單元 7：公司現況今日一頁小卡（dailyCardOf；讀不到即不出卡，不阻整頁）
    dailyCard: (() => { try { return sample ? null : dailyCardOf(DIR, state, dayKey); } catch { return null; } })(),
    capabilities: Array.isArray(state.capabilities) ? state.capabilities : [],
    // 紀錄頁只交最近 400 件；eventsTotal 供畫面寫明另有幾件較早的（J1 單元 19，N-085）
    events: events.slice(0, 400), eventsTotal: events.length, recent: businessEvents.slice(0, 8),
    inputs: { unprocessed, awaiting, recent: recentInputs, events: eventInputs, all: inputList(DIR, state, { packs: listedPacks, runs: status.runs || [] }) },
    interviews, rhythm, rhythmInfo, tele: teleNow, itemsToday: { done: (Array.isArray(state.runs) ? state.runs : []).filter(r => r && (r.workDay || workDayOf(r.startedAt)) === dayKey).reduce((n, r) => n + (Array.isArray(r.items) ? countedItems(r.items).length : 0), 0), cap: itemsCapOf(state), pace: paceKey(state) }, sim: extra.sim || null, runs: runs.slice(0, 20), health, activity, deck, work,
    artifacts: (Array.isArray(state.artifacts) ? state.artifacts : []).concat(shellRuns.filter(r => r.artifacts).map(r => ({ title: r.label, runId: r.id, at: r.endedAt || r.startedAt, milestoneId: '' }))).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6)
  };
}

/* ---------- 即時微動畫用嘅真數據（規劃書 4.7 (3)）：下次排程 AI 工作、今日 AI 啟動次數、今日用時同費用 ----------
   頁面每秒用本機時鐘重算倒數，唔打網路；冇費用紀錄就唔寫費用。 */
function teleOf(runs, rhythm, rhythmInfo, now, state = null, counts = null) {
  const day = localIso(now).slice(0, 10);
  const today = runs.filter(r => String(r.startedAt || '').slice(0, 10) === day && r.aiStarted !== false && r.state !== 'skipped');
  const minutes = Math.round(today.reduce((a, r) => a + Math.max(0, (new Date(r.endedAt || now).getTime() - new Date(r.startedAt).getTime()) / 60000), 0));
  const costed = today.filter(r => r.aiCost && typeof r.aiCost.usd === 'number');
  return { nextRunAt: (rhythmInfo && rhythmInfo.nextRunAt) || '', starts: counts ? counts.total : today.length, cap: fuseOf(state || { company: { rhythm } }), minutes, usd: costed.length ? Math.round(costed.reduce((a, r) => a + r.aiCost.usd, 0) * 100) / 100 : null };
}

/* ---------- 作業網資料（設計稿 2026-10-28 第 3 節；唯一定義處）：頁面只畫、唔推斷 ----------
   會話有兩種來源：
   (1) 外殼自己嘅 AI 工作：status.json 運行中（外殼程序仍在 → 工作中；程序唔喺 → 待核實）；示範帳本 runs[] 運行中照計（虛構）
   (2) 觀測來源：監察台讀回時伺服器叫轉接層觀測程式（最多每 5 秒一次），只觀察帳本 observe.folders[] 登記嘅公司工作資料夾（已驗欄位、遮蓋、截斷）
   工作中嘅 run 超過 15 分鐘冇新步驟 → 待核實、唔再亮線（4.8）；觀測會話由轉接層按同一口徑判定。
   並發數 = 工作中會話 + 佢哋進行中嘅子代理 + 收件匣處理中（1）；並發 0 → 冇亮線、冇粒子。 */
/* ---------- 待你處理（規劃書 4.3，唯一定義處）：營運監察台同 Founder Desk 待決事項共用同一份清單同次序 ----------
   排序：先按逾期日數由大至小（決定＝提出後超過七日未答；試行到期、訪問按其日期；你的行動按 dueOn）；
   同級按類型：試行到期 > 次序確認 > 自動停 > 路徑決定 > 其他阻塞決定 > 驗收 > 收件回覆 > 訪問 > 問題 > 不阻塞決定 > 你的行動；再按提出時間先後。 */
const plusDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const TODO_RANK = { trial: 0, order: 1, autoStop: 2, path: 3, blocking: 4, acceptance: 5, inbox: 6, interview: 7, question: 8, decision: 9, action: 10 };
const DECIDES = ['decision', 'blocking', 'path', 'autoStop'];
const brainLane = full => {
  const debate = full && full.debate && full.debate.kind;
  return debate === 'response' || debate === 'adopt' || full && full.brainItem && full.rhythm ? 'brain' : 'main';
};
function buildTodoLists(DIR, { state, milestones, company, page, now }) {
  const today = dayStart(now);
  // 求助回覆有固定入口，不屬待決事項，也不應影響待決數目或等候提示。
  const packs = listPacks(DIR).filter(p => p.open > 0 && !p.isHelp);
  const decisions = Array.isArray(state.decisions) ? state.decisions : [];
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const msTitle = id => ((milestones || []).find(m => m.id === id) || {}).short || '';
  const todo = [], snoozed = [];
  const holds = state.founderSnoozes || {}, pausedBefore = state.founderSnoozeDays || {};
  const add = item => {
    const hold = holds[item.id] || (isDay(item.snoozedUntil) ? { until: item.snoozedUntil, startedAt: '' } : null);
    const paused = Number(pausedBefore[item.id] || 0) + snoozeDays(hold, now);
    item.overdueDays = Math.max(0, Number(item.overdueDays || 0) - paused);
    item.state = item.overdueDays > 0 ? 'overdue' : 'open';
    if (hold && isDay(hold.until) && parseDay(hold.until) > today) snoozed.push({ ...item, snoozedUntil: hold.until });
    else todo.push(item);
  };
  for (const p of packs) {
    const full = readJSON(path.join(DIR.asks, p.id + '.json'), {}) || {};
    const d = decisions.find(x => x.packId === p.id) || {};
    const type = full.todoType || d.todoType || (full.actionConfirm ? 'action' : d.kind === 'path' ? 'path' : d.kind === 'trial' ? 'trial' : d.kind ? (d.blocking ? 'blocking' : 'decision') : 'question');
    const askedAt = d.askedAt || full.askedAt || p.askedAt || '';
    const waited = askedAt ? daysBetween(new Date(askedAt), now) : 0;
    const task = full.actionConfirm ? tasks.find(t => t.id === full.actionConfirm.taskId) : null;
    const due = String(d.due || full.due || (task && (task.dueOn || task.dueAt)) || (DECIDES.includes(type) && askedAt ? ymd(plusDays(new Date(askedAt), 7)) : '')).slice(0, 10);
    const overdueDays = due && parseDay(due) < today ? daysBetween(parseDay(due), today) : 0;
    const q0 = (full.questions || [])[0] || {};
    const rec = full.rec || (q0.options || []).find(o => o.rec)?.text || (q0.value != null && !Array.isArray(q0.value) ? String(q0.value) : '');
    const lane = brainLane(full);
    const input = full.realEvent && (state.inputs || []).find(row => row && row.id === full.realEvent.inputId);
    const baseText = full.todoText || d.title || p.title;
    const inputTitle = input && String(input.title || '').replace(/^[^：]*：/, '').trim();
    const todoText = factMergeOn() && inputTitle ? clip(baseText + '：' + clip(inputTitle, 48), 90) : baseText;
    add({ id: p.id, type, text: todoText, milestoneId: full.milestoneId || d.milestoneId || '', milestone: msTitle(full.milestoneId || d.milestoneId), rec, due, askedAt, waited, overdueDays, ...(askedAt ? { staleDays: Math.max(0, waited) } : {}), lane, brain: full.brainItem || (lane === 'brain' ? 'wargame' : ''), forNextAction: full.forNextAction === true, inputReceivedAt: input && (input.receivedAt || input.createdAt || ''),
      state: overdueDays > 0 ? 'overdue' : 'open', count: p.open, href: '/#/ask/' + p.id, kind: 'ask' });
  }
  // 排程節奏改咗（交資料第 9 題或者系統頁）：放一張「重新登記排程」提示卡，按下去系統頁（或者喺對話輸入「重新登記排程」）
  const sm = state.demo === true ? null : scheduleMark(DIR);
  if (sm && sm.mode === 'stopped' && !state.demo) add({ id: 'schedule-cleanup', type: 'order', text: NAMES.ui.schedCleanupTodo, milestoneId: '', milestone: '', rec: NAMES.ui.schedRemoveAgain, due: '', askedAt: sm.stoppedAt || '', waited: 0, overdueDays: 0, lane: 'main', state: 'open', href: '/dashboard/system', kind: 'schedule' });
  // 嚴重缺陷 GAP-03：只做收件的排程工作不算，否則每日工作因 AI 工具更新跳過後，一次收件就令「請重新認證」待辦消失
  const lastSchedule = (Array.isArray(state.runs) ? state.runs : []).filter(r => r && r.trigger === 'schedule' && r.type !== 'inbox').sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))).pop();
  const certAt = (readJSON(path.join(DIR.ledger, 'adapter-cert.json'), null) || {}).certifiedAt || '';
  if (lastSchedule && lastSchedule.skipReason === 'adapterVersionChanged' && !(certAt && new Date(certAt) > new Date(lastSchedule.startedAt))) add({ id: 'schedule-recertify', type: 'order', text: NAMES.ui.schedRecertifyTodo, milestoneId: '', milestone: '', rec: NAMES.ui.schedRecertify, due: '', askedAt: lastSchedule.startedAt || '', waited: 0, overdueDays: 0, lane: 'main', state: 'open', href: '/dashboard/system', kind: 'schedule' });
  if (company.ready && !company.confirmed) { const at = page && page.page && page.page.preparedAt || ''; add({ id: 'overview', type: 'order', text: '公司概覽及里程碑次序待確認', milestoneId: '', milestone: '', rec: '按 Zero 建議次序', due: '', askedAt: at, waited: at ? daysBetween(parseDay(at) || today, today) : 0, overdueDays: 0, lane: 'main', state: 'open', href: '/proofread.html', kind: 'overview' }); }
  const at = t => { const v = new Date(t.askedAt).getTime(); return Number.isFinite(v) ? v : Infinity; };
  const rankOf = t => t.forNextAction ? 7.5 : (TODO_RANK[t.type] ?? 9);
  const sort = (a, b) => (b.overdueDays - a.overdueDays) || (rankOf(a) - rankOf(b)) || (at(a) - at(b));
  const sameTitles = factMergeOn() ? new Set(todo.filter(item => item.kind === 'ask' && item.inputReceivedAt && todo.some(other => other !== item && other.text === item.text)).map(item => item.text)) : new Set();
  for (const item of todo) if (sameTitles.has(item.text)) item.text = NAMES.t('pendingSameTitle', { t: item.text, d: String(item.inputReceivedAt).slice(0, 16).replace('T', ' ') });
  return { todo: todo.sort(sort), snoozed: snoozed.sort(sort) };
}
export function buildTodo(DIR, args) {
  return buildTodoLists(DIR, args).todo;
}
export function snoozedTodo(DIR, args) {
  return buildTodoLists(DIR, args).snoozed;
}
// 一次讀取題目包及答案，採用 listPacks 的有效性、排序及顯示統計。
function pendingPacks(DIR) {
  const files = fs.readdirSync(DIR.asks).filter(f => f.endsWith('.json'));
  const fileKey = f => process.platform === 'win32' ? f.toLowerCase() : f;
  const raw = new Map(files.map(f => [fileKey(f), readJSON(path.join(DIR.asks, f), null)]));
  const answerCache = new Map(), entries = [];
  for (const f of files) {
    const p = raw.get(fileKey(f));
    if (!p || !Array.isArray(p.questions)) continue;
    const answerKey = fileKey(String(p.id));
    if (!answerCache.has(answerKey)) answerCache.set(answerKey, loadAnswers(DIR, p.id));
    const answer = answerCache.get(answerKey), a = answer.answers;
    const legacyRoles = Object.hasOwn(p, 'rolesSync');   // J2 U14：舊崗位確認題包當已完結（與 ask-lib listPacks 相同）
    const merge = factMergeOn(), visible = q => !legacyRoles && !a[q.id] && (!merge || !q.closed);
    const answered = legacyRoles ? p.questions.length : p.questions.filter(q => a[q.id]).length;
    const closed = merge ? p.questions.filter(q => q && q.closed && !q.revisedBy) : [];
    const listed = { id: p.id, title: p.title, askedBy: p.askedBy, askedAt: p.askedAt, total: p.questions.length, answered, open: p.questions.filter(visible).length, urgent: p.questions.some(q => visible(q) && (q.effect === 'now' || q.conflict)), fromRun: p.fromRun || null, helpForPackId: p.help && p.help.packId || '', isHelp: !!p.help, ...(merge && closed.length ? { closed } : {}) };
    let full = null;
    if (/^[\w-]{1,80}$/.test(String(p.id || ''))) {
      const key = fileKey(p.id + '.json');
      if (!raw.has(key)) raw.set(key, loadPack(DIR, p.id));
      full = raw.get(key) || null;
    }
    entries.push({ listed, full, answer });
  }
  return entries.sort((x, y) => String(y.listed.askedAt).localeCompare(String(x.listed.askedAt)));
}
function pendingCtx(state, now, entries, runs, minutesDrafts, queue) {
  const today = ymd(now), listed = entries.map(entry => entry.listed);
  const inputs = (Array.isArray(state.inputs) ? state.inputs : []).filter(i => i && INPUT_VIA.includes(i.via)).map(input => {
    const lp = input.packId ? listed.find(p => p.id === input.packId) : null;
    const pack = lp ? { questions: Array.from({ length: lp.total }, (_, k) => ({ id: 'q' + k })) } : null;
    const answers = lp ? Object.fromEntries(Array.from({ length: lp.answered }, (_, k) => ['q' + k, true])) : {};
    return { code: inputStatus(input, { pack, answers, runs, said: input.via === 'doc' ? '' : 'x', queue }).code };
  });
  return { today, items: itemList(state, { today }), activeDealActorIds: activeDealActors(state), snoozes: state.founderSnoozes,
    factKeyOf: q => factKey(q, state), inputs, minutesDrafts };
}
// 待決數字與每包狀態共用已載入資料，生意大腦包不計數。
function pendingFrom(state, now, entries, runs, minutesDrafts, queue) {
  const ctx = pendingCtx(state, now, entries, runs, minutesDrafts, queue), answers = {}, byPack = {}, included = [];
  for (const { listed, full, answer } of entries) {
    if (!full) continue;
    answers[listed.id] = answer;
    const summary = SCHEMA.packPending(full, answers, ctx);
    if (brainLane(full) === 'brain') summary.counted = false;
    else included.push(full);
    byPack[listed.id] = summary;
  }
  return { pendingCount: SCHEMA.countPending(included, answers, ctx), byPack };
}
export function pendingContext(DIR, now = clockNow()) {
  let state = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  if (state.demo === true) state = resolveTimes(state, now);
  else state = applyFounderOps(state, pendingFounderOps(DIR, state));
  const entries = pendingPacks(DIR), runs = (readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }) || {}).runs || [];
  const minutesDrafts = listShown(DIR).filter(item => item.state === 'ready');
  return { state, ctx: pendingCtx(state, now, entries, runs, minutesDrafts, workQueue(DIR)), listed: entries.map(entry => entry.listed) };
}
export function pendingSummary(DIR, now = clockNow()) {
  let state = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  if (state.demo === true) state = resolveTimes(state, now);
  else state = applyFounderOps(state, pendingFounderOps(DIR, state));
  const entries = pendingPacks(DIR), runs = (readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }) || {}).runs || [];
  return pendingFrom(state, now, entries, runs, listShown(DIR).filter(item => item.state === 'ready'), workQueue(DIR));
}
// Founder Desk 待決事項用（唔使計成個監察台）
export function pendingTodo(DIR, now = clockNow()) {
  let state = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  if (state.demo === true) state = resolveTimes(state, now);
  else state = applyFounderOps(state, pendingFounderOps(DIR, state));
  const page = readJSON(path.join(DIR.company, 'page.json'), null), confirmed = readJSON(path.join(DIR.ledger, 'confirmed.json'), null);
  const milestones = Array.isArray(state.milestones) && state.milestones.length ? state.milestones : milestonesFromPage(page, confirmed);
  const company = { ready: !!(page || state.company), confirmed: !!(confirmed || (state.intake && state.intake.state === 'complete')) };
  return buildTodo(DIR, { state, milestones, company, page, now }).filter(t => t.lane !== 'brain');
}
export function pendingSnoozed(DIR, now = clockNow()) {
  let state = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  if (state.demo === true) state = resolveTimes(state, now);
  else state = applyFounderOps(state, pendingFounderOps(DIR, state));
  const page = readJSON(path.join(DIR.company, 'page.json'), null), confirmed = readJSON(path.join(DIR.ledger, 'confirmed.json'), null);
  const milestones = Array.isArray(state.milestones) && state.milestones.length ? state.milestones : milestonesFromPage(page, confirmed);
  const company = { ready: !!(page || state.company), confirmed: !!(confirmed || (state.intake && state.intake.state === 'complete')) };
  return snoozedTodo(DIR, { state, milestones, company, page, now }).filter(t => t.lane !== 'brain');
}

/* ---------- 「今日要做的事」卡（規劃書 4.1）：文字全部由 FIRST-WEEK.md 供應，伺服器只揀段同入口 ---------- */
const GUIDE_HEAD = { 'AI 未設定': 'noAI', 'AI 工具未設定': 'noAI', '未交資料': 'noCompany', '尚未告訴 Zero': 'noCompany', '待校對公司概覽': 'proofread', '待驗收首份產出': 'accept', '首次訪問未到': 'waitInterview', '待首次訪問': 'firstInterview', '日常': 'daily' };
export function guideCard(text, ds) {
  const sec = {};
  let cur = null;
  for (const line of String(text || '').split(/\r?\n/)) {
    const hd = /^##\s+(.+?)\s*$/.exec(line);
    if (hd) { cur = GUIDE_HEAD[hd[1]] || null; if (cur) sec[cur] = {}; continue; }
    const m = cur && /^-\s*(今日要做的事|入口|不會自動發生)：(.+)$/.exec(line.trim());
    if (m) sec[cur][{ 今日要做的事: 'today', 入口: 'button', 不會自動發生: 'notAuto' }[m[1]]] = m[2].trim();
  }
  // 首次訪問未到但已有待決事項：今日主線係作答，唔係等訪問
  const guide = ds.guide === 'waitInterview' && (ds.todo || []).length ? 'daily' : ds.guide;
  const s = sec[guide];
  if (!s || !s.today) return null;
  const first = type => (ds.todo || []).find(t => t.type === type);
  const mainFirst = (ds.todo || [])[0];
  const dailyHref = mainFirst ? (mainFirst.kind === 'overview' ? '/proofread.html' : mainFirst.kind === 'schedule' ? mainFirst.href : '#/ask/' + mainFirst.id) : '';
  const href = { noAI: '#/setup', noCompany: '#/intake', proofread: '/proofread.html', accept: first('acceptance') ? '#/ask/' + first('acceptance').id : '', waitInterview: '#/request/event', firstInterview: first('interview') ? '#/ask/' + first('interview').id : '', daily: dailyHref }[guide];
  const date = (ds.interviews && ds.interviews.nextOn) || '';
  return { key: guide, today: String(s.today).replace(/\{date\}/g, /^\d{4}-\d{2}-\d{2}$/.test(date) ? Number(date.slice(5, 7)) + ' 月 ' + Number(date.slice(8)) + ' 日' : '稍後'), button: s.button || '', notAuto: s.notAuto || '', href, date };
}

const INBOX_KINDS = ['intake', 'note', 'ask', 'proofread'];
const STALE_MS = 15 * 60000;
function workOf({ shellRuns, ledgerRuns, sample, busy, observed, observeFolders, observePending, tasks, events, now }) {
  const off = observed === null;
  const ob = observed || { state: 'unavailable', sessions: [], problems: [], folders: observeFolders || [], pending: observePending || 0, events: [] };
  const sessions = [];
  for (const r of shellRuns.filter(r => r.state === 'running')) {
    const stale = now.getTime() - new Date(r.lastAt || r.startedAt).getTime() > STALE_MS;
    // J2 過關第 3 點：外殼程序在跑而沒有開 AI（只做機械步驟、Zero 停着等你、跳過）不算工作中；外殼開 AI 期間在開工標 aiActive（run.mjs runAI）
    if (busy && !stale && !r.aiActive) continue;
    sessions.push({ key: 'run-' + r.id, host: 'shell', kind: 'run', state: busy && !stale ? 'working' : 'unknown', title: r.label || 'Zero 團隊工作', latestRequest: '',
      lastActiveAt: r.lastAt || r.startedAt, reason: !busy ? 'Zero 團隊程序已停止，等待收尾' : stale ? '15 分鐘內沒有新進度' : 'Zero 團隊正在處理', taskIds: [], moduleIds: r.moduleIds || [], runKind: r.type, brainItem: r.brainItem || '' });
  }
  // 帳本嘅運行中 run：示範照計（虛構）；真資料要外殼程序仍在先算工作中，同一次 run 唔重複計
  for (const r of ledgerRuns.filter(r => r.state === 'running' && (sample || busy) && !shellRuns.some(x => x.id === r.id) && !sessions.some(x => x.key === 'run-' + r.id))) {
    sessions.push({ key: 'run-' + r.id, host: 'shell', kind: 'run', state: 'working', title: r.label || 'Zero 團隊工作', latestRequest: '', lastActiveAt: r.startedAt || '',
      reason: 'Zero 團隊正在處理', taskIds: Array.isArray(r.taskIds) ? r.taskIds : [], moduleIds: r.moduleIds || [] });
  }
  for (const s of ob.sessions || []) sessions.push({ ...s, moduleIds: [] });
  const proc = shellRuns.find(r => r.state === 'running' && busy && INBOX_KINDS.includes(r.kindRaw) && sessions.some(x => x.key === 'run-' + r.id && x.state === 'working'));
  const inbox = proc ? { processing: true, elapsedSeconds: Math.max(0, Math.round((now.getTime() - new Date(proc.startedAt).getTime()) / 1000)), runId: proc.id } : { processing: false, elapsedSeconds: 0 };
  const linked = new Set(sessions.filter(s => s.state === 'working').flatMap(s => s.taskIds));
  const wtasks = tasks.filter(t => t.column === 'doing' && t.owner !== 'founder').map(t => ({ id: t.id, title: t.title, milestoneId: t.milestoneId, milestone: t.milestone || '', state: linked.has(t.id) ? 'working' : 'idle' }));
  const working = sessions.filter(s => s.state === 'working');
  const subs = working.reduce((a, s) => a + (s.subagents ? s.subagents.active : 0), 0);
  const concurrency = working.length + subs + (inbox.processing ? 1 : 0);
  const who = { founder: 'you', ai: 'ai', shell: 'shell' };
  const evs = events.slice(0, 14).map(e => ({ id: e.id || '', at: e.at, actor: who[e.actor] || 'ai', title: e.title, taskId: (e.relatedIds || []).find(id => tasks.some(t => t.id === id)) || '', observed: false }))
    .concat((ob.events || []).map(e => ({ at: e.at, actor: 'observe', title: e.title, observed: true })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 34);
  const D = NAMES.dash;
  const text = off ? D.observeOffText : ob.state === 'unavailable' ? ((ob.folders || []).length ? D.observeNoneText : D.observeNoFolders)
    : ob.state === 'restricted' ? D.observeRestrictedText
      : D.observeOkText.replace('{n}', (ob.folders || []).length);
  return {
    observe: { state: ob.state, off, text: text + (ob.timedOut ? '（' + D.observeTimedOut + '）' : ''), timedOut: !!ob.timedOut, sources: (ob.folders || []).length, folders: ob.folders || [], pending: ob.pending || 0, readAt: ob.readAt || '' },
    sessions, inbox, tasks: wtasks, events: evs,
    meta: { workingSessions: working.length, activeSubagents: subs, processingCount: inbox.processing ? 1 : 0, concurrency, workLevel: concurrency === 0 ? 0 : concurrency <= 2 ? 1 : concurrency <= 5 ? 2 : 3 }
  };
}

/* ---------- 「你上次嚟之後」：伺服器喺本機打開監察台首頁時寫（唯一覆寫） ----------
   J2 U11（N-016；需求 F01「不可因重新載入而清走」）：last-seen.json 記 at（最近一次在頁面的時間：打開時，及公司現況頁開着時每分鐘最多一次）
   及 since（今次「上次離開之後」的基準）。打開時距上次 at 不足 30 分鐘，當作同一次查看（重新載入、轉頁再回來），基準不變；否則以上次 at 作新基準。 */
export const SEEN_SAME_VISIT_MS = 30 * 60000;
const seenFile = DIR => path.join(DIR.data, 'founder', 'desk', 'last-seen.json');
export function touchLastSeen(DIR, version) {
  const f = seenFile(DIR), prev = readJSON(f, null), now = clockNow();
  const prevAt = prev && prev.at ? new Date(prev.at).getTime() : NaN, gap = now.getTime() - prevAt;
  const since = Number.isFinite(prevAt) && gap >= 0 && gap < SEEN_SAME_VISIT_MS ? (prev.since || prev.at) : (prev && prev.at) || null;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify({ at: localIso(now), version, ...(since ? { since } : {}) }));
  return since ? { at: since, version: prev.version } : null;
}
// 公司現況頁開着時的讀回：每分鐘最多一次更新 at，不改基準；未曾打開過（沒有檔）不寫。
// 距上次 at 已滿 30 分鐘（分頁收起或電腦睡了才再讀回）當作新一次查看：以上次 at 作新基準，回傳 { at: 新基準 } 給伺服器更新；否則回傳 null
export function touchSeenActive(DIR) {
  const f = seenFile(DIR), prev = readJSON(f, null), now = clockNow();
  const prevAt = prev && prev.at ? new Date(prev.at).getTime() : NaN, gap = now.getTime() - prevAt;
  if (!Number.isFinite(prevAt) || gap < 60000) return null;
  const fresh = gap >= SEEN_SAME_VISIT_MS, since = fresh ? prev.at : prev.since;
  fs.writeFileSync(f, JSON.stringify({ ...prev, at: localIso(now), ...(since ? { since } : {}) }));
  return fresh ? { at: since, version: prev.version } : null;
}

/* ---------- 交給 Zero 的事（0.40.0）：狀態判斷只在 inputStatus（唯一定義處）；首頁、回饋卡、真實進展頁全部只用它的結果 ----------
   狀態表見 docs/evidence/v0400-ui-2026-11-07/status-table.md；情境驗證見 tests/prototype/core/input-status-test.mjs。
   inputStatus(input, { pack, answers, runs, said })：純函數，不讀檔、不看時間。
   pack ＝這件事的問題包（沒有或已被取代＝null）；answers ＝該包的答案紀錄；runs ＝ status.json 的工作紀錄（最新在前）；said ＝你的原話。
   回傳 { code, tag, button, steps, open, total, answered, packGone, applying, failed, legacy, textless, source }。 */
// J9：現在有沒有人在做——只看得到的證據（收件匣及回覆、已排的重試、外殼是否在跑）。輸入狀態及作答進度同用這一份。
export function workQueue(DIR) {
  const list = dir => { try { return fs.readdirSync(dir).filter(f => f.endsWith('.md')); } catch { return []; } };
  const retry = readJSON(path.join(DIR.ledger, 'retry-requested'), null) || {};
  return { files: [...list(DIR.replies), ...list(DIR.inbox)], runIds: [...(Array.isArray(retry.runIds) ? retry.runIds : []), retry.runId].filter(Boolean), inputIds: Array.isArray(retry.inputIds) ? retry.inputIds : [], alive: shellLockAlive(DIR.ledger) };
}
export const INPUT_VIA = ['event', 'doc', 'debrief', 'adhoc', 'order'];
const hasDetail = i => !!(i.read || i.reason || (Array.isArray(i.effects) && i.effects.some(e => e && (e.before || e.after || e.dueAt))));
export function inputStatus(input, { pack = null, answers = {}, runs = [], said = '', queue = null, sourceOk = true } = {}) {   // 待定清單 23b：「不採用」（how: skip）的效果不算改動
  const i = input || {}, ref = String(i.id || '').replace(/^in-/, '');
  const mine = (Array.isArray(runs) ? runs : []).filter(r => r && r.kind === 'note' && r.ref === ref);
  const last = mine[0] || null;
  const effects = Array.isArray(i.effects) ? i.effects.filter(e => e && e.how !== 'skip' && !e.revertedBy) : [];
  const total = pack && Array.isArray(pack.questions) ? pack.questions.length : 0;
  const answered = pack && total ? pack.questions.filter(q => answers && answers[q.id]).length : 0;
  const open = Math.max(0, total - answered);
  const base = { open, total, answered, packGone: false, applying: false, failed: false, aiWaiting: false, pausedWaiting: false, source: i.source === 'chat' ? 'chat' : 'web', textless: !String(said || '').trim() };
  const out = (code, extra) => {
    const tag = { withdrawn: 'inStWithdrawn', working: 'inStWorking', failed: 'inStFailed', awaiting: 'inStAwaiting', updated: 'inStUpdated', noeffect: 'inStNoEffect' }[code];
    const steps = { withdrawn: ['received', 'read', 'withdrawn'], working: ['received', 'read'], failed: ['received', 'read'], awaiting: ['received', 'read', 'confirm'], updated: ['received', 'read', 'confirm', 'changed'], noeffect: ['received', 'read', 'why'] }[code];
    const button = { withdrawn: 'feedback', working: 'feedback', failed: 'retry', awaiting: 'answer', updated: 'feedback', noeffect: 'feedback' }[code];
    return { ...base, code, tag, button, steps, legacy: i.status === 'processed' && !hasDetail(i), ...extra };
  };
  if (i.status === 'withdrawn') return out('withdrawn');
  if (i.status === 'processed') return out(effects.length ? 'updated' : 'noeffect', Number(i.moneyNotRecorded) > 0 ? { tag: 'inStMoneyNotRecorded', moneyNotRecorded: true } : effects.length && effects.every(effect => effect.targetKind === 'dated' || effect.targetKind === 'overview') ? { tag: 'inStKeptNewer' } : {});
  if (i.status === 'awaitingFounder' && pack && open > 0) return out('awaiting');
  // 問題包不見了（被取代或移除）或已全部作答但仍在套用：不可叫人作答
  const flags = i.status !== 'awaitingFounder' ? {} : pack ? { applying: true } : { packGone: true };
  // 這件事最近一次工作：自己的一件，或答案正在套用的題包
  const asked = i.status === 'awaitingFounder' && i.packId ? (Array.isArray(runs) ? runs : []).find(r => r && (r.kind === 'ask' && r.ref === i.packId || r.kind === 'note' && r.ref === ref)) : last;
  const now = asked || last, tried = now ? { runId: now.id || '', triedAt: now.endedAt || now.startedAt || '' } : { runId: '', triedAt: '' };
  const failed = error => out('failed', { ...flags, failed: true, ...tried, error, ...(sourceOk ? {} : { sourceGone: true, button: 'feedback' }) });
  // J9：有證據才寫處理中——收件匣有它的檔、已排重試、工作在進行或等候、外殼正在跑。沒有證據就照實寫未能處理並給重試，不會永遠「處理中」
  const inFiles = !!queue && (queue.files || []).some(f => f.startsWith(ref + '-note-') || i.packId && f.includes('-ask-answer-' + i.packId));
  const retryQueued = !!queue && ((queue.inputIds || []).includes(i.id) || !!now && (queue.runIds || []).includes(now.id));
  // 等待有兩個原因：AI 未設定，或你暫停了 Zero（waitingFor paused）
  const waiting = !!(now && now.state === 'waiting'), paused = waiting && now.waitingFor === 'paused';
  if (retryQueued) return out('working', { ...flags, ...tried, retryQueued: true, tag: 'inStRetryQueued' });
  if (waiting) return out('working', { ...flags, aiWaiting: !paused, pausedWaiting: paused, tag: paused ? 'inStPaused' : 'inStAiWait' });
  if (now && now.state === 'running' && (!queue || queue.alive)) return out('working', { ...flags, ...(now.retryOf ? { ...tried, retrying: true, tag: 'inStRetrying' } : {}) });
  const queued = () => out('working', { ...flags, ...(queue.alive ? {} : { queued: true, tag: 'inStQueued' }) });
  if (inFiles) return queued();
  if (now && now.state === 'failed') return failed(now.error || '');
  if (queue && i.reroute) return queued();   // 工作單隨帳本記下而未寫出，開工時補寫
  if (!queue || queue.alive || now && now.state === 'running') return out('working', flags);
  return failed(NAMES.ui.j9NoTrace);
}
// 只認 data 資料夾內的普通檔：解析後仍在內、本身不是連結、真實路徑也在真實 data 內（不跟隨連結）
const inside = (base, rel) => { try { const r = path.resolve(base, String(rel || '')), rb = path.resolve(base), lst = fs.lstatSync(r); return !lst.isSymbolicLink() && lst.isFile() && r.startsWith(rb + path.sep) && fs.realpathSync(r).startsWith(fs.realpathSync(rb) + path.sep) ? r : null; } catch { return null; } };
export const resolveDataFile = inside;
const fileLabel = f => path.basename(String(f || '')).replace(/^[\d-]+-(?:note-[a-z]+-file|intake|prefill)-\d+-/, '');
// 需求 P12：紀錄頁「會議紀錄」分類。只在有 minutes 標記（空物件或舊頁的帶編號物件都算）、經 AI 工具交入（source 或 channel 是 chat；兩欄都沒有＝來源待核對）、
// 附件有以「會議紀錄.md」結尾的檔時才有。files 是候選附件的原序號（檔名剛好是「會議紀錄.md」的排先，其餘照原次序，同 run.mjs minuteCandidates），
// 最多 5 份、不會是空陣列；未核對內容，頁面打開時才逐份核對標示行。網頁、手機或舊會議紀錄頁交入的不列。
function meetingOf(input) {
  const m = input && input.minutes;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  const src = typeof input.source === 'string' ? input.source : '', ch = typeof input.channel === 'string' ? input.channel : '';
  const unsure = !src && !ch;
  if (!unsure && src !== 'chat' && ch !== 'chat') return null;
  const list = (Array.isArray(input.files) ? input.files : []).map((f, n) => ({ n, name: fileLabel(f) })).filter(x => isMinutesFileName(x.name));
  const files = list.filter(x => x.name === '會議紀錄.md').concat(list.filter(x => x.name !== '會議紀錄.md')).slice(0, 5).map(x => x.n);
  return files.length ? { files, ...(unsure ? { unsure: true } : {}) } : null;
}
// 原話：由已封存的筆記檔讀（檔頭之後、機器欄位之前）；讀不到就回空字串
export function noteText(DIR, input) {
  const f = input && input.file ? inside(DIR.data, input.file) : null;
  if (!f) return '';
  const t = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  // J3 單元 C：檔頭鍵名有大楷（例如回覆檔的 shownAt），之前只剝小楷鍵名，令「這張單不對？」及原文一格露出「shownAt: …」
  const body = t.replace(/^kind:[^\n]*\n(?:[a-zA-Z]+:[^\n]*\n)*\n?/, '').split(/\n```json/)[0].trim();
  return /^（沒有補充）$/.test(body) ? '' : body.slice(0, 4000);
}
export function inputFiles(DIR, input) {
  const info = Array.isArray(input.fileInfo) ? input.fileInfo : [];
  return (Array.isArray(input.files) ? input.files : []).map((f, n) => {
    const fi = info.find(x => x && x.file === f) || {};
    // J1 單元 14（SYN-G6-1）：PDF 未能讀出的頁，回饋卡照列
    const unreadPages = (Array.isArray(fi.unreadPages) ? fi.unreadPages : []).filter(p => Number.isInteger(p) && p > 0).slice(0, 200);
    // P18c：讀不出文字而轉成圖片交到 AI 的頁，及未交到的頁（run.mjs 完成時寫入）
    const pages = k => (Array.isArray(fi[k]) ? fi[k] : []).filter(p => Number.isInteger(p) && p > 0).slice(0, 200), imagePages = pages('imagePages'), imagePagesLeft = pages('imagePagesLeft');
    return { n, name: fileLabel(f), openable: !!inside(DIR.data, f), hasText: !!(fi.text && inside(DIR.data, fi.text)), url: fi.url || '', readOn: fi.readOn || '', gkind: fi.kind || '', convert: fi.convert || '', ...(unreadPages.length ? { unreadPages } : {}), ...(imagePages.length ? { imagePages } : {}), ...(imagePagesLeft.length ? { imagePagesLeft } : {}) };
  });
}
const effectView = e => ({ how: String(e.how || ''), text: String(e.change || ''), before: e.before || '', after: e.after || '', targetKind: e.targetKind || '', targetId: e.targetId || '', dueAt: e.dueAt || '',
  // J1 單元 20（N-074）：假設清單在生意大腦頁（與 desk.js 受影響項目的連結表同一去向），字眼「在生意大腦查看」
  href: e.targetKind === 'assumption' && e.targetId ? '/dashboard/brain' : (e.targetKind === 'milestone' || e.targetKind === 'station') && e.targetId ? '/dashboard/path#station-' + e.targetId : e.targetKind === 'overview' && e.edit === 'revenue' ? '/proofread.html#edit-revenue' : '',
  ...(e.targetKind === 'assumption' && e.targetId ? { hrefKey: 'fbOnBrain' } : {}),
  // J1 單元 18：價錢說法的連結字眼是「改收入一格」（其他連結照舊「在業務路徑查看」）
  ...(e.targetKind === 'overview' && e.edit === 'revenue' ? { hrefKey: 'fbEditRevenue' } : {}),
  // J1 單元 17：留在紀錄的雜項原句及創辦人選定的日子（假定的不記），供回饋卡「補一句交 Zero」
  ...(e.targetKind === 'misc' && typeof e.quote === 'string' && e.quote ? { quote: e.quote.slice(0, 200), ...(/^\d{4}-\d{2}-\d{2}$/.test(String(e.basisDate || '')) ? { basisDate: e.basisDate } : {}) } : {}) });
const inputDayText = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${+m[2]} 月 ${+m[3]} 日` : String(d || ''); };
// J1 流程模擬審查（2026-11-23）：交入時沒有確實日子（留空或揀「記不起確實日子」）便以收件當日暫代；標題內的日子標「日期屬假定」（帳本照舊，只改顯示）
const ASSUMED_DAY_VIA = ['event', 'doc'];
function markAssumedDay(title, input) {
  if (!input || input.dateAssumed !== true || !ASSUMED_DAY_VIA.includes(input.via) || !input.eventDate) return title;
  const day = inputDayText(input.eventDate), from = '（' + day + '）';
  // 確認單日期題揀了確實日子（sheetDate，見 withSheetDates）：以揀定的日子為準，不標假定
  if (input.sheetDate) return input.sheetDate === input.eventDate ? title : String(title || '').replace(from, '（' + inputDayText(input.sheetDate) + '）');
  return String(title || '').replace(from, '（' + NAMES.ui.assumedDayNote.replace('{d}', day) + '）');
}
// 確認單日期題（「這件事發生在哪天？」）的答案存在該單答案檔的 sheet；帳本的輸入仍記 dateAssumed。顯示前把揀定的確實日子帶入輸入（sheetDate，只供顯示，不寫回帳本）
function sheetChosenDay(DIR, input, loadAnswers) {
  if (!input || input.dateAssumed !== true || !input.packId || !ASSUMED_DAY_VIA.includes(input.via)) return '';
  let a = null; try { a = loadAnswers ? loadAnswers(DIR, input.packId) : readJSON(path.join(DIR.ledger, 'answers', input.packId + '.json'), null); } catch { a = null; }
  const sh = a && a.sheet; return sh && sh.basisAssumed === false && isDay(String(sh.basisDate || '')) ? sh.basisDate : '';
}
export function withSheetDates(DIR, state) {
  if (!state || !Array.isArray(state.inputs)) return state;
  return { ...state, inputs: state.inputs.map(i => { const d = sheetChosenDay(DIR, i); return d ? { ...i, sheetDate: d } : i; }) };
}
function correctedInputTitle(input) {
  const original = input.title || '', corrections = Array.isArray(input.corrections) ? input.corrections : [];
  const firstDate = corrections.find(c => c?.how === 'date'), firstType = corrections.find(c => c?.how === 'type' && c.by !== 'zero');
  const oldKey = 'sch_form_' + firstType?.from, newKey = 'sch_form_' + input.formType;
  const oldType = firstType?.from && NAMES.t(oldKey), newType = NAMES.t(newKey);
  let title = firstType && firstType.from !== input.formType && typeof oldType === 'string' && oldType && oldType !== oldKey
    && typeof newType === 'string' && newType && newType !== newKey && original.startsWith(oldType)
    ? newType + original.slice(oldType.length) : original;
  const oldDate = firstDate?.from && inputDayText(firstDate.from);
  const newDate = firstDate && input.dateAssumed === true ? NAMES.ui.f03DateUnknown : input.eventDate && inputDayText(input.eventDate);
  if (oldDate && newDate) return title.replace('（' + oldDate + '）', '（' + newDate + '）');
  return firstDate ? title : markAssumedDay(title, input);
}
// 單件視圖：detail＝回饋卡（含原話、問題及答案）；否則列表（首頁、紀錄頁輸入清單）
// ctx：{ packs（listPacks 結果）, runs（status.json runs）, state, loadPack, loadAnswers }
// K-16 例 8：「待核實：收支未作廢」按收支現況即時判斷；該輸入的收支後來已作廢（例如創辦人在業績頁作廢）即不再顯示。只在有標記的輸入才讀業績
const verifyMoneyLive = (DIR, input) => withdrawnMoneyLive(input, readMoney(DIR).records);   // 判法只在 money-store
export function inputView(DIR, input, ctx = {}, { detail = false } = {}) {
  { const d = input && !input.sheetDate ? sheetChosenDay(DIR, input, ctx.loadAnswers) : ''; if (d) input = { ...input, sheetDate: d }; }
  const lp = input.packId ? (ctx.packs || []).find(p => p.id === input.packId) : null;
  const full = detail && input.packId && ctx.loadPack ? ctx.loadPack(DIR, input.packId) : null;
  const answers = detail && input.packId && ctx.loadAnswers ? (ctx.loadAnswers(DIR, input.packId).answers || {}) : {};
  const pack = detail ? full : lp ? { questions: Array.from({ length: lp.total }, (_, k) => ({ id: 'q' + k })) } : null;
  const ans = detail ? answers : lp ? Object.fromEntries(Array.from({ length: lp.answered }, (_, k) => ['q' + k, true])) : {};
  const said = detail ? noteText(DIR, input) : (input.via === 'doc' ? '' : 'x');
  const sourceOk = input.channel === 'interview' && !!input.interviewText || !!inside(DIR.data, input.file), queue = ctx.queue || (ctx.queue = workQueue(DIR));
  const status = inputStatus(input, { pack, answers: ans, runs: ctx.runs, said, queue, sourceOk });
  const state = detail ? (readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}) : (ctx.state || {});
  const kept = new Set(['f03VoiceKept', 'f03AliasKept', 'f03TermKept', 'f03NewerClosed']);
  const pending = new Set((Array.isArray(state.events) ? state.events : [])
    .filter(e => e?.type === 'inputFix' && Array.isArray(e.relatedIds) && e.relatedIds.includes(input.id))
    .flatMap(e => Array.isArray(e.affected) ? e.affected.filter(a => a && a.id != null && a.id !== '' && !kept.has(a.detailKey)).map(a => a.id) : []));
  // 主線 C（2026-12-02）：改類型時外殼取消的紀錄，回饋卡照現況寫「已因改類型取消」，不再沿用「留在紀錄」原句
  const typeOps = new Set((Array.isArray(input.corrections) ? input.corrections : []).filter(c => c?.how === 'type' && c.opId).map(c => c.opId));
  const cancelledText = e => NAMES.t(e.targetKind === 'money' ? 'fbTypeVoided' : 'fbTypeCancelled', { t: Array.from(String(e.quote || e.change || '').trim()).slice(0, 60).join('') });
  const effects = (Array.isArray(input.effects) ? input.effects : []).filter(Boolean).map(e => ({ ...effectView(e), ...(e.revertedBy ? { reverted: true } : {}), ...(e.revertedBy && typeOps.has(e.revertedBy) ? { text: cancelledText(e) } : {}), ...(!e.revertedBy && pending.has(e.targetId) ? { fixPending: true } : {}) }));
  const originalTitle = input.title || '', title = correctedInputTitle(input);
  const dateCorrected = (Array.isArray(input.corrections) ? input.corrections : []).some(c => c?.how === 'date');
  const v = { id: input.id, via: input.via || '', ...(typeFixed(input) ? { typeFixed: true } : {}), source: status.source, receivedAt: input.receivedAt || '', date: input.eventDate || '', title, ...(dateCorrected && input.dateAssumed === true ? { dateAssumed: true } : {}),
    // J1 單元 17：交入時由創辦人選定的日期（沒有選時 eventDate 是收件當日，屬假定，不給「補一句交 Zero」帶入）
    ...(input.eventDate && input.dateAssumed !== true ? { dateChosen: input.eventDate } : {}), ...(title !== originalTitle ? { originalTitle } : {}), summary: input.summary || '', packId: input.packId || '',
    corrections: (Array.isArray(input.corrections) ? input.corrections : []).filter(c => c !== null && typeof c === 'object' && !Array.isArray(c) && c.by !== 'zero').map(c => ({ how: c?.how, at: c?.at })),
    status, files: inputFiles(DIR, input), effects, linkErrors: Array.isArray(input.linkErrors) ? input.linkErrors.map(x => ({ url: String(x.url || ''), kind: String(x.kind || ''), reason: String(x.reason || '') })) : [],
    unreadable: Array.isArray(input.unreadable) ? input.unreadable.map(u => ({ file: String(u.file || ''), reason: String(u.reason || '') })) : [],
    read: input.read && typeof input.read === 'object' ? { summary: String(input.read.summary || ''), highlights: (Array.isArray(input.read.highlights) ? input.read.highlights : []).map(h => ({ text: String(h.text || ''), page: h.page == null ? '' : h.page, file: String(h.file || '') })) } : null,
    moneyIssues: Array.isArray(input.moneyIssues) ? input.moneyIssues.map(issue => Object.fromEntries(['file', 'files', 'fileOk', 'what', 'amountText', 'reasonKey'].filter(key => Object.hasOwn(issue ?? {}, key)).map(key => [key, issue[key]]))) : [],
    reason: input.reason || '', ...(input.droppedNote ? { droppedNote: String(input.droppedNote) } : {}), ...(input.verify && input.verify.why === 'moneyNotVoided' && verifyMoneyLive(DIR, input) ? { verifyNote: NAMES.ui.opsVerifyMoney } : {}), ...(input.askHidden === true ? { askHidden: true } : {}), moneyNotRecorded: Number(input.moneyNotRecorded) > 0,
    moneyMissing: Array.isArray(input.moneyMissing) ? input.moneyMissing.filter(key => ['amount', 'date', 'payer', 'method'].includes(key)) : [] };
  { const mt = meetingOf(input); if (mt) v.meeting = mt; }
  if (detail) {
    const qa = full && Array.isArray(full.questions) ? full.questions.map(q => { const a = answers[q.id]; return { ask: String(q.ask || q.about || ''), answer: a ? String(Array.isArray(a.value) ? a.value.join('、') : a.value) : '', at: a ? a.at || '' : '', suggest: String(q.value || ''), ...(a && a.auto === true ? { auto: true } : {}),
      // J1 流程模擬審查（2026-11-23）：更改現有一項的行，回饋卡要寫改前及改後；只寫 ask（即現有內容）會令人以為在確認舊安排
      change: q.row && q.row.op === 'update' && q.row.field && Object.hasOwn(q.row, 'from') && Object.hasOwn(q.row, 'to') ? { field: String(q.row.field), from: q.row.from, to: q.row.to } : null }; }) : [];
    v.said = said; v.qa = qa; v.confirmedAt = qa.map(x => x.at).filter(Boolean).sort().pop() || ''; v.packTitle = full ? full.title || '' : '';
    v.compare = (Array.isArray(input.compare) ? input.compare : []).slice(0, 3).map(item => {
      const row = item && typeof item === 'object' ? item : {}, past = Array.isArray(row.past) ? row.past : [];
      return { now: String(row.now == null ? '' : row.now), past: past.slice(0, 3).map(old => {
        const source = old && typeof old === 'object' ? old : {};
        return { quote: String(source.quote == null ? '' : source.quote), from: String(source.from == null ? '' : source.from) };
      }), note: String(row.note == null ? '' : row.note) };
    });
    // 回饋卡第二步「提到的對象」：原話、標題及 Zero 摘要內出現的名單對象（完整名稱或別名；最長名稱優先；已合併者不單獨列）
    try { const actors = ((state.company || {}).actors) || []; v.mentioned = actorsMentioned(actors, [said, input.title, input.summary].filter(Boolean).join(' ')).map(a => ({ name: a.name, org: a.org || '' })).slice(0, 6); } catch { v.mentioned = []; }
  }
  return v;
}
export function autoHandledInputs(state, { now = Date.now() } = {}) {
  if (!Array.isArray(state?.inputs)) return [];
  return state.inputs.filter(input => {
    if (!input || typeof input.autoConfirmPackId !== 'string' || !input.autoConfirmPackId || input.status !== 'processed' || !input.processedAt) return false;
    const at = Date.parse(input.processedAt);
    return Number.isFinite(at) && at <= now && now - at <= 7 * 24 * 60 * 60 * 1000;
  }).sort((a, b) => Date.parse(b.processedAt) - Date.parse(a.processedAt))
    .map(input => ({ inputId: input.id, packId: input.autoConfirmPackId, title: correctedInputTitle(input), at: input.processedAt }));
}
export const inputList = (DIR, state, ctx = {}) => (ctx = { queue: workQueue(DIR), ...ctx }, Array.isArray(state.inputs) ? state.inputs : []).filter(i => i && INPUT_VIA.includes(i.via))
  .sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt))).map(i => inputView(DIR, i, Object.assign(ctx, { state })));
// 「現在開工」會做甚麼（首頁 Zero 近期工作卡）：未讀件數＋下一個對外動作；伺服器只讀算出
export function runNowDecision({ busy = false, busyDaily = false, skip = '' } = {}) {
  return skip ? 'skip' : busy ? (busyDaily ? 'busy' : 'queue') : 'run';
}
// 2026-12-04 鏈 1：自選簡報停閘（pace-lib freePlan）的取資料及「在等甚麼」一句，外殼收尾及首頁預告共用同一個判斷——
// 之前預告只看有沒有下一個對外動作，寫「會做一次日常工作」而外殼其實不開 AI（同一動作已交過、仍在等你）
// 只有 Zero 寫的一般決定題包（packTypeOf 為 general）才是簡報的題包：同一次工作另放的深化里程碑、紅藍對打建議等答了不算回應簡報、亦不點名（2026-12-04 真走 A 見到）
export function freePlanOf(dirs, st) {
  const packs = listPacks(dirs).map(p => ({ p, f: loadPack(dirs, p.id) || {} })).filter(({ f }) => SCHEMA.packTypeOf(f) === 'general')
    .map(({ p, f }) => ({ ...p, questions: (f.questions || []).filter(Boolean).map(q => ({ id: q.id, proposal: !!q.proposal, ...(q.fill ? { fill: q.fill } : {}) })) }));
  return freePlan(st, { packs, answers: readLog(dirs, 100000).filter(e => e && e.source === 'ask' && e.packId), unknownText: NAMES.ui.unknownLater });
}
// 停閘收尾寫明在等甚麼：未答的題包先，其次上次成果寫給創辦人的下一步
export function freeWaitTextOf(dirs, plan) {
  if (plan.waitPacks.length) return plan.waitPacks.slice(0, 2).map(t => NAMES.t('freeWait_pack', { t: clip(t, 30) })).join('；');
  const last = plan.counted[plan.counted.length - 1], rc = last ? readJSON(path.join(dirs.work, String(last.workId || ''), 'receipt.json'), {}) || {} : {};
  const next = (Array.isArray(rc.founderNext) ? rc.founderNext : []).map(x => typeof x === 'string' ? x : x && (x.text || x.what)).filter(Boolean);
  return next.length ? NAMES.t('freeWait_next', { t: next.slice(0, 2).map(x => clip(x, 40)).join('；') }) : NAMES.ui.freeWait_any;
}
// 首頁預告用（待定清單第 19 項）：看板上 Zero 這次會先做的工作件數（判斷同 freeWaitPreview、freeDoneToday）
export function boardFirstCount(dirs, today) {
  const st = readJSON(path.join(dirs.ledger, 'state.json'), {}) || {};
  const zeroOk = new Set(itemList(st, { today, forZero: true }).map(i => `${i.kind}:${i.id}`));   // 同外殼 run.mjs forZeroIds
  return orderCanDo(st, { today, retryFailed: true }).filter(t => zeroOk.has(`todo:${t.id}`)).length;
}
// 首頁預告用：外殼這次會做自選簡報（沒有可做的工作）而停閘是「等你」，回在等甚麼的一句；否則回空
export function freeWaitPreview(dirs, today) {
  const st = readJSON(path.join(dirs.ledger, 'state.json'), {}) || {};
  if (orderCanDo(st, { today }).length) return '';
  const plan = freePlanOf(dirs, st);
  return plan.mode === 'wait' ? freeWaitTextOf(dirs, plan) : '';
}
// 2026-12-09（乙段單元 4 真走查）：外殼每個工作日只在「當日未做任何一件」時自行準備一次（run.mjs 每日迴圈 free＝!list && !today）；
// 當日已做過而沒有其他可做的工作，按「現在開工」不會再做（收尾寫「可以做的工作已做完」），預告卻寫「做一次日常工作」。
// 與外殼同一判斷：沒有可做的工作清單、當日已計入至少一件，即回 true，首頁照實寫下一個工作日才重新準備
export function freeDoneToday(dirs, today) {
  if (!today) return false;
  const st = readJSON(path.join(dirs.ledger, 'state.json'), {}) || {};
  // 預告是為手動按鈕寫的：外殼手動開工會重做當日因工具失敗的工作（run.mjs retryFailed: manual），這裏同樣計入（12-09 複審）
  if (orderCanDo(st, { today, retryFailed: true }).length) return false;
  const items = (st.runs || []).filter(r => r && (r.workDay || workDayOf(r.startedAt)) === today).flatMap(r => (Array.isArray(r.items) ? r.items : []).filter(Boolean));
  return countedItems(items).length > 0;
}
// 乙段單元 7：公司現況「等你處理」第三卡的今日一頁小卡（介面表「今日一頁小卡」一列）。只讀；用外殼同一判斷（freePlan 停閘、當日件數、可做工作清單），畫面只照畫。
// 回 null（不出卡）或 { state: new|ask|wait|redo|fail, ... }：
//   new 今日交出（freePlan prior 已包括確認後首件及答題後續的 briefFor）；ask／wait 已按現行做法準備過、之後沒有實質回應（有／沒有未答而答了會令 Zero 再做的題包）；
//   redo 會重新準備（why：answered 之後有實質回應、rule 做法更新）；fail 今日開了 AI 而交不出（未能啟動不計），時間較後於今日的交出。
//   when（redo、fail）：otherFirst 先做其他可做的工作；nextDay 當日已做過一件；nextRun 下次開工。動作從未準備過（first）而今日沒有交不出：不出卡。
export function dailyCardOf(dirs, st, today) {
  const s = st || {}, nea = (s.company || {}).nextExternalAction || {}, action = String(nea.text || '').trim();
  if (!action || !today) return null;
  const plan = freePlanOf(dirs, s), key = actionKeyOf(action);
  const dayOf = r => String(r.workDay || workDayOf(r.startedAt) || '').slice(0, 10);
  // 時間先後一律按時刻比（紀錄帶本機時差，字串比會錯；Fable 12-10 提交前審閱）
  const t = v => { const x = Date.parse(String(v || '')); return Number.isFinite(x) ? x : 0; };
  // 失敗步驟按該件在開工內的次序取（外殼 runRhythmItem：第 1 件 ai，第 n 件 ai+n）
  const fails = (s.runs || []).filter(r => r && dayOf(r) === today).flatMap(r => (Array.isArray(r.items) ? r.items : []).map((i, k) => ({ i, k })).filter(({ i }) => i && !i.taskId && i.workId && i.action === key && i.ending === 'failed' && i.failKind && i.failKind !== 'start').map(({ i, k }) => ({ ...i, runId: r.id, stepKey: k ? 'ai' + (k + 1) : 'ai' })))
    .sort((a, b) => t(a.endedAt || a.startedAt) - t(b.endedAt || b.startedAt));
  const fail = fails[fails.length - 1] || null;
  const arts = plan.prior.filter(i => i.ending === 'artifact'), art = arts[arts.length - 1] || null;
  const newToday = art && art.workDay === today ? art : null;
  if (plan.mode === 'none' || (plan.mode === 'first' && !fail)) return null;
  const isDaily = id => !!id && (readJSON(path.join(dirs.work, String(id), 'run.json'), {}) || {}).dailyPage === true;
  // 與首頁預告（freeWaitPreview、freeDoneToday）同一判斷；外殼另有「同一對象只做一件」等篩選，這裏未計（與預告同一已知限制）
  const other = orderCanDo(s, { today, retryFailed: true }).length > 0;
  const when = () => other ? 'otherFirst' : freeDoneToday(dirs, today) ? 'nextDay' : 'nextRun';
  const own = listActions(s).filter(a => a.prepare && a.milestoneId).length > 1 && (s.milestones || []).find(m => m && m.id === nea.milestoneId);
  const base = { action, day: art ? art.workDay : '', ...(own ? { where: [((s.lines || []).find(l => l && l.id === (own.lineId || 'main')) || {}).name, own.short || own.title].filter(Boolean).join(' · ') } : {}) };
  if (fail && (!newToday || t(fail.endedAt || fail.startedAt) > t(newToday.at))) {
    const run = ((readJSON(path.join(dirs.ledger, 'status.json'), { runs: [] }) || {}).runs || []).find(r => r && r.id === fail.runId) || {};
    const step = (Array.isArray(run.steps) ? run.steps : []).find(x => x && x.key === fail.stepKey && x.state === 'failed');
    return { ...base, state: 'fail', reason: step ? String(step.detail || '').split('（已連續')[0].slice(0, 120) : '', failDays: freeFailDays(s, { key, before: today }) + 1, when: when() };
  }
  if (newToday) {
    const packs = plan.openPacks.filter(p => p.fromRun === newToday.workId), hl = (readJSON(path.join(dirs.work, newToday.workId, '01-daily-page.json'), {}) || {}).highlights || {};
    const askN = packs.reduce((n, p) => n + (p.open || 0), 0), answered = plan.mode === 'unblock';   // 待定清單第 12 項：同日你已回應（計劃轉為按回應重做），寫明重新準備及何時
    return { ...base, state: 'new', workId: newToday.workId, daily: isDaily(newToday.workId), todo: String(hl.todo || ''), askN, packId: packs[0] ? packs[0].id : '', ...(answered ? { answered: true, when: when() } : {}) };
  }
  if (plan.mode === 'wait') {
    const redo = plan.openPacks.filter(p => p.redo);
    // other：同日有其他可做的工作時，外殼照開 AI 做那些工作，卡不可寫「今日 Zero 不開 AI」
    return { ...base, state: redo.length ? 'ask' : 'wait', other, waitText: freeWaitTextOf(dirs, plan), packId: redo[0] ? redo[0].id : '', askN: redo.reduce((n, p) => n + (p.open || 0), 0) };
  }
  // 「看上一份」只給最近交出的一份，而且它是今日一頁（不跳過較新的舊式交件）
  const prev = art && isDaily(art.workId) ? art : null;
  // 有按現行做法交過（rule＝FREE_RULE）而落 unblock＝之後有實質回應；一份都沒有＝做法更新了（plan.last 連很久以前的交入都計，不可用來分）
  const why = plan.prior.some(i => i.rule === FREE_RULE && i.action === key) ? 'answered' : 'rule';
  return { ...base, state: 'redo', why, workId: prev ? prev.workId : '', when: when() };
}
// 需求 D19：待決事項各站的卡。有兩個或以上可準備而有下一步的站才交資料，否則交 null（頁面與只有一個站時相同）。只讀；日期及等候的站數由程式照紀錄計，不由 Zero 寫。
// main＝今日準備的一站：plan 照外殼同一判斷（freePlan）；wait＝已準備過而未有回應，按了亦不會開 AI，改給上一份的連結；last＝今日最近一次為指定站開工而沒有準備到的原因
export function stationPickOf(dirs, st, ds, today) {
  const acts = listActions(st).filter(a => a.prepare && a.milestoneId), primary = acts.find(a => a.primary);
  if (acts.length < 2 || !primary) return null;
  const now = parseDay(today), day = s => { const d = parseDay(s); return d ? `${d.getMonth() + 1} 月 ${d.getDate()} 日` : ''; };
  const view = a => {
    const m = (ds.milestones || []).find(x => x && x.id === a.milestoneId) || {}, due = parseDay(a.date), left = due && now ? daysBetween(now, due) : null, wait = ((m.route || {}).waitedBy || []).length;
    return { station: a.milestoneId, name: String(m.short || m.title || ''), text: String(a.text || ''), where: [(m.route || {}).line, m.short || m.title].filter(Boolean).join(' · '),
      facts: [left == null ? NAMES.ui.spNoDate : NAMES.t(left > 0 ? 'spDateLeft' : left < 0 ? 'spDatePast' : 'spDateToday', { d: day(a.date), n: Math.abs(left) }), ...(wait ? [NAMES.t('spWaited', { n: wait })] : [])] };
  };
  const plan = freePlanOf(dirs, st), wait = plan.mode === 'wait', prev = plan.counted[plan.counted.length - 1];
  const last = ((st && st.runs) || []).filter(r => r && r.station && r.state === 'ended' && String(r.workDay || '').slice(0, 10) === today).sort((a, b) => Date.parse(b.startedAt || '') - Date.parse(a.startedAt || ''))[0];
  const mine = !!last && last.station === primary.milestoneId, moved = !!last && last.stopReason === 'stationMoved';
  const later = !!last && plan.prior.some(i => i.ending === 'artifact' && Date.parse(i.at || '') > Date.parse(last.startedAt || ''));
  const why = last && !wait && !later && (mine ? !moved && (last.aiStarted === false || last.rejected) : moved) ? String(last.summary || last.rejectReason || '') : '';
  return { main: { ...view(primary), ...(wait ? { wait: freeWaitTextOf(dirs, plan), ...(prev && prev.ending === 'artifact' ? { workId: prev.workId } : {}) } : {}), ...(why ? { last: { at: String(last.startedAt || ''), why } } : {}) }, others: acts.filter(a => a !== primary).map(view) };
}
export function runNowPreview(ds, { busy = false, busyDaily = false, queued = false, requestPending = queued, stopped = '', today = '', skipReason = '', budgetExhausted = false, gaveUp = null, freeWait = '', freeDone = false, board = 0 } = {}) {
  // 只計「最近交給 Zero 的事」清單會顯示的輸入（每週訪問的文字答案等不在清單內，不計入）
  const listed = new Set(((ds.inputs && ds.inputs.all) || []).map(x => x && x.id));
  const unread = ((ds.inputs && ds.inputs.unprocessed) || []).filter(x => listed.has(x.id)).length;
  const na = ds.nextAction, next = na && na.text && !na.missing && !na.cancelledAt ? String(na.text) : '';
  // J2 U1a：按「現在開工」後仍被外殼跳過（例如按下後條件剛改變）：按鈕旁寫上次沒有開始的原因，直至下一次手動開工
  // 只認當日、屬日常工作類型（on-demand、rhythm、interview）的手動紀錄；只處理交入的（inbox）不算
  const lastManual = (Array.isArray(ds.runs) ? ds.runs : []).filter(r => r && r.trigger === 'manual' && ['on-demand', 'rhythm', 'interview'].includes(r.type) && today && String(r.workDay || r.startedAt || '').slice(0, 10) === today).sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))[0];
  const gaveUpAt = gaveUp && gaveUp.workDay === today && today ? Date.parse(gaveUp.at) : NaN;
  const laterManual = (Array.isArray(ds.runs) ? ds.runs : []).some(r => r && r.trigger === 'manual' && Date.parse(r.startedAt) > gaveUpAt);
  const gaveUpLast = !queued && !requestPending && Number.isFinite(gaveUpAt) && !laterManual;
  // 細節清單第 17 項：上次沒有開始的原因現時已不成立（例如答「繼續」已恢復）而現在真的可以按時，改寫為「現在已可以再按」；有別的原因擋住時不寫（按鍵旁已寫現時原因）
  const canRunNow = !!(ds.ai && ds.ai.ready) && !stopped && !queued && !(busy && busyDaily);
  const lastSkipWhy = r => NAMES.ui['skip_' + r.skipReason] || r.summary || NAMES.ui.runSkipped;
  const lastSkip = gaveUpLast ? N_('runNowLastSkipped', { r: NAMES.ui.skip_shellNoRecord }) : lastManual && lastManual.state === 'skipped' && lastManual.skipReason ? (lastManual.skipReason === skipReason ? N_('runNowLastSkipped', { r: lastSkipWhy(lastManual) }) : canRunNow ? N_('runNowLastSkippedResolved', { r: lastSkipWhy(lastManual).replace(/。$/, '') }) : '') : '';
  // J2 試用回饋 F1（2026-11-27）：先寫今日開工的結果（因），才寫現在開工會做甚麼（果）；只取外殼紀錄，不另推測。
  // lastWork：今日最近一次有做事的每日工作（手動或排程）；lastNoWork：之後最近一次手動按下而沒有做新工作（照外殼收尾一句，例如「今日已滿 1 件」）；
  // itemsFull：Zero 自己的當日件數已滿（工具失敗的件不計；J2 每日件數 2026-11-28：創辦人按「現在開工」會再多做一件）
  const dailyToday = (Array.isArray(ds.runs) ? ds.runs : []).filter(r => r && ['on-demand', 'rhythm', 'interview'].includes(r.type) && ['manual', 'schedule'].includes(r.trigger) && today && String(r.workDay || r.startedAt || '').slice(0, 10) === today).sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')));
  const worked = dailyToday.find(r => r.state === 'ended' && r.aiStarted !== false && String(r.summary || '').trim()), latest = dailyToday[0];
  const idle = latest && latest !== worked && latest.trigger === 'manual' && latest.state === 'ended' && latest.aiStarted === false ? String(latest.ledgerSummary || latest.summary || '').trim() : '';
  const it = ds.itemsToday, itemsFull = it && it.cap > 0 && it.done >= it.cap ? { n: it.cap, pace: NAMES.ui['pace_' + it.pace] || String(it.pace || '') } : null;
  // 2026-12-09：確認後首件及答題後續交出的今日一頁是收件工作（briefFor 記號，不是每日工作的件），同樣放入首頁「Zero 交件」；
  // 只取今日、比今日最近一次有做事的每日工作新的一份（舊的由較新的每日工作交件取代），工作夾就是收件工作本身
  const briefRun = (Array.isArray(ds.runs) ? ds.runs : []).filter(r => r && r.briefFor && r.briefFor.workId && r.state === 'ended' && today && String(r.briefFor.at || r.endedAt || '').slice(0, 10) === today).sort((a, b) => String(b.briefFor.at || '').localeCompare(String(a.briefFor.at || '')))[0];
  // 較新的每日工作要真有交件才取代（只做了事而沒有交件的不取代；審閱 12-09）
  const lastBrief = briefRun && !(worked && (worked.items || []).some(i => i && i.hasDelivery) && String(worked.startedAt || '') > String(briefRun.briefFor.at || '')) ? { id: String(briefRun.id), at: String(briefRun.briefFor.at || briefRun.endedAt || ''), items: [{ n: 1, workId: String(briefRun.briefFor.workId), ending: 'artifact', hasDelivery: true }] } : null;
  const unreadWhen = (ds.health && ds.health.pausedByFounder) || !(ds.ai && ds.ai.ready) || skipReason === 'budgetExhausted' || budgetExhausted ? 'wait' : 'auto';
  // 待定清單第 20 項：只在你親手暫停時帶出（自動暫停時你的任何輸入即解除暫停，run.mjs applyFounderInput），給首頁補資料題寫明恢復後才再準備；直接讀 health，不經跳過原因
  return { stoppedBy: ds.health && ds.health.pausedByFounder ? 'pausedByFounder' : '', unread, unreadWhen, next, ...(freeWait && next ? { freeWait } : {}), ...(freeDone && next && !freeWait ? { freeDone: true } : {}), ...(board > 0 ? { board } : {}), canRun: !!(ds.ai && ds.ai.ready) && !stopped && !queued && !(busy && busyDaily), busy: !!busy, busyDaily: !!busyDaily, queued: !!queued, noAI: !(ds.ai && ds.ai.ready), stopped: String(stopped || ''), lastSkip,
    lastWork: worked ? { id: String(worked.id), at: String(worked.startedAt || ''), summary: String(worked.summary).trim(), items: worked.items || [], outputs: worked.outputs || 0, ...(worked.seconds === undefined ? {} : { seconds: worked.seconds }) } : null, lastNoWork: idle ? { at: String(latest.startedAt || ''), reason: idle } : null, lastBrief, itemsFull };
}
