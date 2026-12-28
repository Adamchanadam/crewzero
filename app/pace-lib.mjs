// 節奏三檔、按檔保險絲、衝刺期限、積壓保護、兩次失敗停止、校對計數、對外判定（0.41.0，設計稿；唯一定義處）。
// 純函數：只收狀態與日期，回判定或新狀態；不讀寫檔、不讀時鐘。定稿決定（proposal-v2.md 文末）第 3、4 點；狀態表 Z27–Z49。
import { ownerKind } from './people-ops.mjs';
import { hasFigure as fcHasFigure, hasDate as fcHasDate } from './factcheck-lib.mjs';

const clone = x => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
const dayMs = d => Date.parse(String(d).slice(0, 10) + 'T00:00:00Z');
export const diffDays = (a, b) => (isDay(String(a).slice(0, 10)) && isDay(String(b).slice(0, 10))) ? Math.round((dayMs(a) - dayMs(b)) / 86400000) : null;
export const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/* ---------- 三檔（唯一定義處）：件數上限、保險絲（每日 AI 啟動上限）、排程器逾時 ---------- */
export const PACES = {
  // J2 每日件數（創辦人 2026-11-28 決定）：標準 3 件、加速 5 件，衝刺不變；保險絲不變；每次開工時限按件數加長（約每件 30 分鐘）
  standard: { itemsPerDay: 3, fuse: 40, timeoutMinutes: 90 },
  fast: { itemsPerDay: 5, fuse: 50, timeoutMinutes: 150 },
  sprint: { itemsPerDay: 9, fuse: 80, timeoutMinutes: 240 }   // 2026-12-01 由 10 改 9（創辦人批）；縮鏈後每件最差 7，9 × 7 ＋ 7 ＝ 70
};
export const PACE_KEYS = Object.keys(PACES);
export const SPRINT_MAX_DAYS = 14;
export const BACKLOG_MAX = 10;        // 未看產出超過此數即暫停衝刺
export const NO_REPLY_DAYS = 2;       // 創辦人連續兩日沒有回覆任何題目
export const TOOL_FAIL_LIMIT = 2;     // AI 工具連續兩次失敗
export const ARTIFACTS_MAX = 2;       // 每次最多收兩份產出
// 系統頁顯示：每檔估計每日 AI 次數（典型／最差）。每件最差 7 次（見 STARTS_PER_ITEM 註）；典型約 2.1 次（做 1＋用字改寫 0.3＋對外一半 × (校 1＋三分之一 × 2)）；加恆常典型 1
export const STARTS_PER_ITEM = { worst: 7, typical: 2.1, internalWorst: 7 };   // 2026-12-01 19:5x：作戰簡報及請求最差 7（研究、補查、做、用字改寫、補寫、硬缺陷核對、改正標出的句子）；指定工作最差 7（做、用字改寫、補寫、校對、重寫、用字改寫、再校對）
// J2 U4（N-192）：每日工作前置步驟最差次數：生意體檢 4（做、用字改寫、修正、再改寫）＋整理聯絡人 2（做、修正）＋商機掃描 1；崗位不計（段二刪去）。
// 「最差」連前置步驟；「典型」不加（前置步驟只在到期的日子做）
export const PREREQ_WORST = 7;
// 估計次數由件數及每件次數算出（典型：件數 × 2.1 ＋ 恆常 1，四捨五入；最差：件數 × 每件最差 ＋ 前置步驟最差），不手寫
export const PACE_ESTIMATE = Object.fromEntries(Object.entries(PACES).map(([k, p]) => [k, { typical: Math.round(p.itemsPerDay * STARTS_PER_ITEM.typical + 1), worst: p.itemsPerDay * STARTS_PER_ITEM.worst + PREREQ_WORST }]));

export const paceKey = state => { const p = state && state.company && state.company.rhythm && state.company.rhythm.pace; return PACE_KEYS.includes(p) ? p : 'standard'; };
export const paceOf = state => PACES[paceKey(state)];
export const fuseOf = state => paceOf(state).fuse;
export const itemsCapOf = state => paceOf(state).itemsPerDay;
export const timeoutOf = state => paceOf(state).timeoutMinutes;

/* ---------- 衝刺期限（定稿第 4 點）：預設到紀錄內最近的真實日期（下一個對外動作日、目前目標日、有日期的創辦人行動），最長 14 日 ---------- */
export function sprintDefaultUntil(state, today) {
  if (!isDay(today)) return '';
  const s = state || {}, cands = [];
  const na = (s.company || {}).nextExternalAction; if (na && isDay(na.date)) cands.push(na.date);
  for (const m of s.milestones || []) if (m && m.pathStatus !== 'retired' && ['active', 'waiting', 'blocked', 'next'].includes(m.state) && isDay(m.targetDate)) cands.push(m.targetDate);
  for (const t of s.tasks || []) if (t && t.owner === 'founder' && !['done', 'cancelled'].includes(t.status) && isDay(String(t.dueAt || '').slice(0, 10))) cands.push(String(t.dueAt).slice(0, 10));
  const max = addDays(today, SPRINT_MAX_DAYS);
  const future = cands.filter(d => d > today && d <= max).sort();
  return future[0] || max;
}
// 改檔（Z35）：pace 寫入；轉衝刺時沒有 sprintUntil 就用預設；超過 14 日即截到 14 日
export function setPace(state, { pace, sprintUntil = '', today = '' } = {}) {
  if (!PACE_KEYS.includes(pace)) return state;
  const s = clone(state || {}); s.company = s.company || {}; s.company.rhythm = s.company.rhythm || {};
  const r = s.company.rhythm; r.pace = pace;
  const wasSprint = !!(state && state.company && state.company.rhythm && state.company.rhythm.pace === 'sprint');
  if (pace === 'sprint') {
    const max = isDay(today) ? addDays(today, SPRINT_MAX_DAYS) : '';
    let u = isDay(sprintUntil) ? sprintUntil : sprintDefaultUntil(s, today);
    if (max && u > max) u = max;
    if (isDay(today) && u <= today) u = max;
    r.sprintUntil = u; delete r.sprintEndedOn;
    if (isDay(today) && !wasSprint) r.sprintStartedOn = today;   // 衝刺開始日（衝刺中改期限不重設）
  }
  if (!(pace === 'sprint' && wasSprint)) delete r.sprintPause;   // 衝刺中只改期限：積壓暫停照留（覆核建議 e）
  return s;
}
// 到期（Z48）：sprintUntil 過後首次開工，pace 寫回 standard，sprintUntil 保留、記 sprintEndedOn
export function expireSprint(state, today) {
  const s0 = state || {}, r0 = (s0.company || {}).rhythm || {};
  if (r0.pace !== 'sprint' || !isDay(r0.sprintUntil) || !isDay(today) || today <= r0.sprintUntil) return state;
  const s = clone(s0); const r = s.company.rhythm; r.pace = 'standard'; r.sprintEndedOn = today; delete r.sprintPause;
  return s;
}
export const sprintExpired = (state, today) => { const r = ((state || {}).company || {}).rhythm || {}; return r.pace === 'sprint' && isDay(r.sprintUntil) && isDay(today) && today > r.sprintUntil; };

/* ---------- 工作日（必修 3）：開工時鎖定日期，件數及保險絲按該工作日全部工作計，跨午夜不歸零 ---------- */
export const workDayOf = startedAt => String(startedAt || '').slice(0, 10);
// J2 U1a：某工作日的啟動次數（外殼保險絲、伺服器「現在開工」、頁面同一算法）。lines：ai-starts.log 各行；
// 沙盒名屬另一個工作日 run 的行只計入那一日（M2），屬該工作日的 run 即使跨午夜仍計入。
export function startsOnDay(lines, state, day) {
  const st = state || {}, mine = runIdsOfDay(st, day), others = (st.runs || []).filter(r => r && r.id && (r.workDay || workDayOf(r.startedAt)) !== day).map(r => r.id);
  let L = (lines || []).filter(Boolean);
  if (others.length) L = L.filter(l => { const sb = String(l).split('\t')[2] || ''; return !others.some(id => sb.startsWith(id)) || mine.some(id => sb.startsWith(id)); });
  return countStarts(L, day, { runIds: mine });
}
// J2 U1a：每日工作的跳過條件（外殼 rhythmRun、伺服器「現在開工」、預覽同用）；回跳過原因鍵（names.js skip_*）或 ''。
// certChanged：工具版本或設定已變；allowRecert（伺服器）＝照放行，伺服器先自動重新認證再開工。
export function runSkipReason({ ranToday = false, intakeReady = false, overviewCurrent = false, health = {}, budgetLeft = 1, certified = false, certChanged = false, allowRecert = false } = {}) {
  const h = health || {};
  if (ranToday) return 'alreadyRan';
  if (!(intakeReady && overviewCurrent)) return !overviewCurrent && intakeReady ? 'overviewPending' : 'intakeNotComplete';
  if (h.pausedByFounder) return 'pausedByFounder';
  if (h.autoStopped) return 'autoStopped';
  if (budgetLeft <= 0) return 'budgetExhausted';
  if (!certified) return certChanged ? (allowRecert ? '' : 'adapterVersionChanged') : 'adapterNotCertified';
  return '';
}
/* ---------- 啟動計數（Z36）：解析 ai-starts.log 每行「時間\t類別\t沙盒名」（run.mjs 第 501 行格式）。
   類別：proofread（統籌校對）、qa-rewrite（校對發回的重寫）計入「其中校對」；現有 rewrite（用字改寫）屬 work，不算校對。
   runIds：屬該工作日的全部 run 編號（runs[].workDay === day）；沙盒名以 run 編號開頭的行即使跨午夜仍計入該工作日。 ---------- */
export const START_KINDS = { factcheck: 'proofread', factfix: 'proofread', proofread: 'proofread', 'qa-rewrite': 'qaRewrite', roles: 'roles', 'roles-repair': 'roles', work: 'work', rhythm: 'work', rewrite: 'work', 'ask-fix': 'work' };   // ask-fix：P1 問題包補寫分類，屬同一件工作
export function countStarts(lines, day, { runIds = [] } = {}) {
  const out = { total: 0, work: 0, proofread: 0, qaRewrite: 0, roles: 0, other: 0 };
  const ids = (runIds || []).filter(Boolean);
  for (const l of (Array.isArray(lines) ? lines : String(lines || '').split('\n'))) {
    if (!l) continue;
    const cols = String(l).split('\t'), sb = cols[2] || '';
    if (!String(l).startsWith(day) && !ids.some(id => sb.startsWith(id))) continue;
    out.total++; const k = START_KINDS[cols[1] || ''] || 'other'; out[k]++;
  }
  return out;
}
export const proofreadStarts = c => (c.proofread || 0) + (c.qaRewrite || 0);
export const runIdsOfDay = (state, day) => ((state || {}).runs || []).filter(r => r && (r.workDay || workDayOf(r.startedAt)) === day).map(r => r.id);
export const fuseLeft = (state, counts) => fuseOf(state) - (counts ? counts.total : 0);
// 系統頁一句的數字：{ used, fuse, proofread }
export const usageView = (state, counts) => ({ used: counts ? counts.total : 0, fuse: fuseOf(state), proofread: counts ? proofreadStarts(counts) : 0 });

/* ---------- 閱讀積壓（J3）、兩日沒有回覆（J4） ---------- */
// 未看產出（必修 4，取代先前 J3 定義）：仍未作答的驗收題數。只有需要創辦人驗收的產出才出驗收題（對外產出、啟用任務）；內部產出不出題、不計。
// packs：待決事項內的問題包（{ id, open, todoType, acceptance? }），由呼叫者讀入；驗收題以 todoType 'acceptance' 識別（現有團隊頁入口同一類）。
export const isAcceptancePack = p => !!p && p.open !== false && (p.todoType === 'acceptance' || !!p.acceptance);
export const unreadCount = (packs) => (Array.isArray(packs) ? packs : []).filter(isAcceptancePack).length;
// 一件收尾後要不要出驗收題：對外產出或啟用任務 → 出；內部產出 → 不出（Z54）
// J2 G1（需求 D04：帶金額或日期的要點同樣另核對並出驗收題，範圍不收窄）：checked＝這件交出的產出經了另核對
export const needsAcceptance = ({ external = false, activation = false, checked = false, ending = 'artifact' } = {}) => ending === 'artifact' && (external || activation || checked);
// J2 G1：看板工作交出的產出要不要另核對——唯一定義。對外（isExternal）、或全文帶金額（本檔較闊的 MONEY，連「萬元」「蚊」「HKD」）、百分比或月日日期（factcheck-lib 同一套）；全文計，連「建議」「估計」行
// 外殼在工作說明附上的答案日期（「（2026-12-01 答）」）是出處標記，Zero 照寫入依據欄不算產出帶日期（Fable G1 提交前審閱：否則幾乎每件都核對）
const ANSWER_DATE = /（\d{4}-\d{2}-\d{2} 答）/g;
export const needsFactcheck = (artifact, opts = {}) => { const a = artifact || {}, t = String(a.text || ''), d = t.replace(ANSWER_DATE, ''); return isExternal(a, opts).external || MONEY.test(t) || fcHasFigure(t) || fcHasDate(d); };
// 有未答題目而最後一次創辦人輸入距今 ≥ 2 個日曆日 → 回日數；否則 0
export function noReplyDays(state, { today = '', openPacks = 0 } = {}) {
  if (!openPacks || !isDay(today)) return 0;
  const last = String(((state || {}).health || {}).lastInputAt || '').slice(0, 10);
  if (!isDay(last)) return 0;
  const d = diffDays(today, last);
  return d >= NO_REPLY_DAYS ? d : 0;
}

/* ---------- 當日連續工作的停止判定（Z39–Z47）：每件做完叫一次；回 { stop: boolean, reason } ----------
   ctx：{ pace, itemsDone, canDo（餘下可以做的件數）, blockedByQuestions（餘下全受未答題影響）, counts（countStarts）, unread, noReply（noReplyDays 回值）, toolFails（連續失敗次數）, pausedRoles（今日被停的崗位數）, timedOut, briefFails } */
export const STOP_REASONS = ['itemsCap', 'nothingToDo', 'waitingFounder', 'backlog', 'noReply', 'toolFailed', 'fuse', 'timeout', 'rolesPaused', 'briefFailed', 'expired', 'paceChanged', 'paused', 'manualExtra', 'sameProspect', 'freeWaiting'];
// 每件之間（必修 3）：重讀帳本後核對——創辦人暫停／自動停、改回標準或加速、程序內總時限（按開工時的檔）。回 { stop, reason }
export function betweenItems(reloaded, { startedPace, startedAt, now } = {}) {
  const h = (reloaded || {}).health || {};
  if (h.pausedByFounder || h.autoStopped) return { stop: true, reason: 'paused' };
  const cur = paceKey(reloaded);
  if (startedPace && cur !== startedPace && PACES[cur].itemsPerDay < PACES[startedPace].itemsPerDay) return { stop: true, reason: 'paceChanged' };
  if (startedAt && now) { const min = (Date.parse(now) - Date.parse(startedAt)) / 60000; if (min >= PACES[startedPace || cur].timeoutMinutes) return { stop: true, reason: 'timeout' }; }
  return { stop: false, reason: '' };
}
export function nextStop(state, ctx = {}) {
  const pace = PACES[ctx.pace || paceKey(state)], sprint = (ctx.pace || paceKey(state)) === 'sprint';
  const total = ctx.counts ? ctx.counts.total : 0;
  if (ctx.timedOut) return { stop: true, reason: 'timeout' };
  if (ctx.paused) return { stop: true, reason: 'paused' };
  if (ctx.paceChanged) return { stop: true, reason: 'paceChanged' };
  if (total >= pace.fuse) return { stop: true, reason: 'fuse' };
  if ((ctx.toolFails || 0) >= TOOL_FAIL_LIMIT) return { stop: true, reason: 'toolFailed' };
  if ((ctx.pausedRoles || 0) >= 2) return { stop: true, reason: 'rolesPaused' };
  if (ctx.briefFails) return { stop: true, reason: 'briefFailed' };
  if (sprint && (ctx.unread || 0) > BACKLOG_MAX) return { stop: true, reason: 'backlog' };
  if (sprint && (ctx.noReply || 0) >= NO_REPLY_DAYS) return { stop: true, reason: 'noReply' };
  if ((ctx.itemsDone || 0) >= pace.itemsPerDay) return { stop: true, reason: 'itemsCap' };
  if ((ctx.canDo || 0) <= 0) return { stop: true, reason: ctx.blockedByQuestions ? 'waitingFounder' : 'nothingToDo' };
  if (ctx.blockedByQuestions) return { stop: true, reason: 'waitingFounder' };
  return { stop: false, reason: '' };
}
// J2 U4（N-204）：每日工作前置步驟（整理聯絡人、擬崗位、生意體檢、商機掃描）開 AI 之前的停止判定，與多件循環同一套（唯一定義處）：
// betweenItems（暫停、改慢了節奏、逾時）＋nextStop（次數用完、工具連續失敗）。前置步驟不是一件工作：canDo 當 1、件數當 0（不因沒有工作可做或當日件數已滿而停；同日再開工時整理名單重試、改卡重擬、商機掃描照做）。
export function prereqStop(state, { startedPace, startedAt, now, counts, toolFails = 0 } = {}) {
  const bt = betweenItems(state, { startedPace, startedAt, now });
  if (bt.stop) return bt;
  return nextStop(state, { pace: startedPace, itemsDone: 0, canDo: 1, counts, toolFails });
}
// 衝刺暫停狀態（Z42、Z43）：寫入／清除 rhythm.sprintPause；不改 pace。回新狀態（沒改動原樣）
export function applySprintPause(state, { unread = 0, noReply = 0, today = '' } = {}) {
  const s0 = state || {}, r0 = (s0.company || {}).rhythm || {};
  if (r0.pace !== 'sprint') return r0.sprintPause ? (() => { const s = clone(s0); delete s.company.rhythm.sprintPause; return s; })() : state;
  const reason = unread > BACKLOG_MAX ? 'backlog' : noReply >= NO_REPLY_DAYS ? 'noReply' : '';
  if (!reason) { if (!r0.sprintPause) return state; const s = clone(s0); delete s.company.rhythm.sprintPause; return s; }
  if (r0.sprintPause && r0.sprintPause.reason === reason) return state;
  const s = clone(s0); s.company.rhythm.sprintPause = { reason, since: today }; return s;
}
// 工具連續失敗（Z44）：results 為當日逐件結果 [{ ok, failKind }]；只計啟動失敗、逾時、拒收（failKind 非空），blocked 不算
export const toolFailStreak = results => { let n = 0; for (const r of results || []) { if (r && r.failKind) n++; else n = 0; } return n; };
// 防空轉按日（Z49）：當日所有件都沒有創辦人輸入亦沒有經核實進展 → 日終 +1；達 2 自動停。items：[{ hadInput, advanced }]
export function dailyStreak(prev, items) {
  const any = (items || []).some(i => i && (i.hadInput || i.advanced));
  const streak = any ? 0 : (Number(prev) || 0) + 1;
  return { streak, autoStop: streak >= 2 };
}
// 防空轉每日計數前（J2 2026-11-29 反審後定）：health 的最近輸入（lastInputAt：作答、交入；pageInputAt：頁面操作）落在 workDay → 當日有你的輸入，不加一；
// 落在 prevDay（上一個計數日）或之後 → 那一日其實有輸入（舊程式只認頁面輸入，會記成沒有輸入），之前記的日數不算。回 { inputToday, resetBefore }
export function dailyInputCheck(health, { workDay = '', prevDay = '' } = {}) {
  const days = [(health || {}).lastInputAt, (health || {}).pageInputAt].filter(Boolean).map(workDayOf).filter(d => isDay(d));
  return { inputToday: !!workDay && days.includes(workDay), resetBefore: !!prevDay && days.some(d => d >= prevDay) };
}

/* ---------- 每日多件的計劃（Z37、Z38）：按檔決定今日最多做幾件；恆常任務不佔 ---------- */
export const itemsLeftToday = (state, itemsDone) => Math.max(0, itemsCapOf(state) - (itemsDone || 0));

/* ---------- 對外判定（Z27、Z28；state-table-041.md「對外判定規則及例子」）。artifact：{ type, title, text }；selfReport：Zero 自報 'external'|'internal'；actors：名單。回 { external, rules: [...] }
   收窄（覆核建議 a）：收件人規則只認稱呼句式（致／給／您好），不認標題或內文提到對象名；內部準備類型（questions／checklist／research／plan／list）只有含金額才按規則 4 判對外，
   日期、數量、「研究顯示」一類句式在內部類型不算（站名「三間餐廳」、內部時間表「兩星期內」、給創辦人的研究摘要都不對外）。 ---------- */
export const PACK_MARKER = '要點及事實：成品請用你慣用的 AI 工具做（未發送）。';
export const PACK_SECTIONS = ['給 AI 的說明', '任務', '背景', '要問或要做的事', '不可寫', '未定，要問創辦人', '已知不一致', '做好之後', '依據'];
export function packCheck(text) {
  const lines = String(text || '').split(/\r?\n/), index = lines.findIndex(line => line.trim() === PACK_MARKER);
  return index < 0 ? { isPack: false, missing: [] } : { isPack: true, missing: PACK_SECTIONS.filter(stem => !lines.slice(index + 1).some(line => line.startsWith('## ' + stem))) };
}
export function needsPackRules(taskText, jobType) {
  const text = String(taskText || '');
  return jobType !== 'proofread' && jobType !== 'rewrite' && text.includes(PACK_MARKER) && !text.includes('## 交接包格式');
}
export const DELIVERABLE_TYPES = ['message', 'quote', 'proposal', 'intro', 'reply', 'questions', 'checklist', 'research', 'plan', 'list'];
export const EXTERNAL_TYPES = ['message', 'quote', 'proposal', 'intro', 'reply'];
// J2 K3（2026-11-30，創辦人定 Zero 不擬對外文字稿）：新產出只可用內部五種；對外五種留在 DELIVERABLE_TYPES 以讀舊紀錄，外殼照舊對外判定及另核對作後備
export const NEW_DELIVERABLE_TYPES = DELIVERABLE_TYPES.filter(t => !EXTERNAL_TYPES.includes(t));
// R4（2026-12-01）：金額判定不限港元美元：通用貨幣符號、常用 ISO 4217 代號加數字、中文貨幣詞；編號（ISO 9001）、序數、元素、元件不算
const CUR_SYMBOL = '[$€£¥￥₩₹₽₱฿₫₪₺₦₴₸]';
const CUR_CODE = '(?:USD|HKD|EUR|GBP|JPY|CNY|RMB|TWD|NTD|SGD|AUD|CAD|NZD|CHF|KRW|INR|MYR|THB|IDR|VND|MOP|AED|SAR|SEK|NOK|DKK|ZAR|BRL|MXN|RUB|TRY)';
const CUR_WORD = '(?:港幣|港元|美元|美金|歐元|英鎊|日圓|日元|人民幣|新台幣|台幣|澳門幣|葡幣|澳元|加元|紐元|新加坡元|坡幣|韓圜|韓元|泰銖|令吉|披索|盧比|法郎)';
const MONEY = new RegExp(`${CUR_SYMBOL}\\s*\\d|(?<![A-Za-z])${CUR_CODE}\\s*\\d|\\d\\s*${CUR_CODE}(?![A-Za-z])|${CUR_WORD}\\s*\\d|\\d\\s*(?:萬|千|百|億)?\\s*(?:${CUR_WORD}|元|圓|蚊|塊錢)(?![素件])`);
const DATE_PROMISE = /(\d{1,2}\s*月\s*\d{1,2}\s*日(前|之前|內)|[兩二三四五六七八九十\d]+\s*(星期|週|周|日|個月)內)/;
const QTY_PROMISE = /每\s*(週|周|星期|月|日|年)\s*[\d一二三四五六七八九十]+\s*(次|間|份|件|個)/;
const CLAIM = /(據[^，。]{1,12}(顯示|指出|統計|報道|報導)|研究顯示|數據顯示|調查顯示|現時有\s*[\d一二三四五六七八九十百千萬]+\s*(間|個|名|位|家))/;
const RECIPIENT = /^(致|給|敬啟者|尊敬的|親愛的)|(您好|你好)[，：]/m;
export function isExternal(artifact, { selfReport = '', actors = [] } = {}) {
  const a = artifact || {}, text = String(a.text || ''), body = text.replace(/^#[^\n]*\n/, ''), head = body.trim().slice(0, 60), rules = [];
  const internalType = DELIVERABLE_TYPES.includes(a.type) && !EXTERNAL_TYPES.includes(a.type);
  if (EXTERNAL_TYPES.includes(a.type)) rules.push('type');
  if (text.slice(0, 40).includes('草稿，未發送')) rules.push('draft');
  if (RECIPIENT.test(head)) rules.push('recipient');
  const money = MONEY.test(text), other = DATE_PROMISE.test(text) || QTY_PROMISE.test(text) || CLAIM.test(text);
  if (money || (!internalType && other)) rules.push('claims');
  if (selfReport === 'external') rules.push('self');
  return { external: rules.length > 0, rules };
}

/* ---------- 校對結果核對（Z29–Z32）：proofread.json { verdict, checks[6], line, issues[] } ---------- */
// 每件最差啟動次數上限。
export const startsPerItem = external => external ? STARTS_PER_ITEM.worst : STARTS_PER_ITEM.internalWorst;
// 收據只收前兩份（Z33）：回 { kept, dropped }
export const keepArtifacts = arts => { const a = Array.isArray(arts) ? arts : []; return { kept: a.slice(0, ARTIFACTS_MAX), dropped: Math.max(0, a.length - ARTIFACTS_MAX) }; };

/* ---------- 每日多件的工作循環（必修 1）：外殼自己排「可以做」清單並逐件派工，每件收尾寫明工作狀態，當日已做或已卡住的件排除 ----------
   次序照 ai-rhythm.md 的揀選次序：1 缺少的資料（firstBatch）→ 2 下一個對外動作的準備（prepFor 有日期的創辦人行動、或屬下一個對外動作所在站，日期由近至遠）
   → 3 進行中的站（state active／waiting／blocked）按路線次序 → 4 其餘按路線次序，再按建立次序。只收 AI 負責、未完成、不在等待的工作。 ---------- */
const openAI = t => t && ownerKind(t.owner) === 'ai' && !['done', 'cancelled', 'waiting', 'blocked'].includes(t.status);
// J2 每日件數（創辦人 2026-11-28 決定）：工具未能啟動（failKind start，例如登入過期，AI 沒有做出東西）的件不算當日一件；逾時、收據不合格照算（AI 已做了工作）。舊紀錄沒有 failKind 的失敗件當未能啟動
export const countedItems = items => (items || []).filter(i => i && !(i.ending === 'failed' && (!i.failKind || i.failKind === 'start')));
// retryFailed：創辦人按「現在開工」時，當日較早因工具失敗的工作可再做（無人看管的開工照舊不重派）；doneToday 仍排除這次開工內已做過的件
// host：現用 AI 工具；標了「這款工具收不下」（bundleNoFit，P18-b）的工作不自動派，創辦人按「現在開工」（retryFailed）照可再試
export function orderCanDo(state, { today = '', doneToday = [], retryFailed = false, host = '' } = {}) {
  const s = state || {}, ms = (s.milestones || []).filter(Boolean), by = Object.fromEntries((s.tasks || []).filter(Boolean).map(t => [t.id, t]));
  const ord = id => { const m = ms.find(x => x.id === id); return m ? (Number(m.order) || Number(m.orderConfirmed) || 99) : 99; };
  const na = (s.company || {}).nextExternalAction || {}, naMs = na.milestoneId || '';
  const skip = new Set(doneToday || []);
  const rank = t => {
    if (t.firstBatch) return [0, '', ord(t.milestoneId)];
    const due = [].concat(t.prepFor || []).map(id => by[id]).filter(a => a && a.dueAt && !['done', 'cancelled'].includes(a.status)).map(a => String(a.dueAt).slice(0, 10)).sort()[0];
    if (due) return [1, due, ord(t.milestoneId)];
    if (naMs && t.milestoneId === naMs) return [1, String(na.date || '9999'), ord(t.milestoneId)];
    const m = ms.find(x => x.id === t.milestoneId);
    if (m && ['active', 'waiting', 'blocked'].includes(m.state)) return [2, '', ord(t.milestoneId)];
    return [3, '', ord(t.milestoneId)];
  };
  return (s.tasks || []).filter(t => openAI(t) && !skip.has(t.id) && (retryFailed || t.failedOn !== today) && (retryFailed || !host || !t.bundleNoFit || t.bundleNoFit.host !== host) && t.blockedOn !== today && t.cadence !== 'standing')
    .map((t, i) => ({ t, r: rank(t), i })).sort((a, b) => a.r[0] - b.r[0] || String(a.r[1]).localeCompare(String(b.r[1])) || a.r[2] - b.r[2] || a.i - b.i).map(x => x.t);
}
// J2 根修 R1（做法 evidence/J2/W1/根修-做法及驗收.md）：沒有指定工作時 Zero 自行準備下一個對外動作（自選工作）的照實歷史及停閘。純函數，只讀紀錄。
// 同一個對外動作＝nextExternalAction 最近一次真正改了文字（前後不同）之後的時段。prior＝時段內自選而有交出（交付或寫明卡住）的件，由外殼紀錄 runs[].items 推算，不信 AI 自報的 for。
// 實質回應：答了由這些件出的題包（提議題、「不知道／稍後提供」不算；今日一頁補資料題答「不知道」例外，見下），或有已處理的交入。counted＝最後一次實質回應之後、按現行規則版本（FREE_RULE）做的件；
// 舊紀錄沒有 rule：照列入歷史，不計入停閘。說明要求日後提高時把 FREE_RULE 加一，每個卡住的動作會再做一次。
// mode：none（沒有下一個對外動作，不套停閘）、first（沒有 prior）、unblock（counted 空）、wait（不開 AI）。packs 要有 id、fromRun、open、title、questions[{ id, proposal, fill }]；answers 是決定紀錄（at、packId、qid、answer）。
// 每件自選件另記當時動作文字的指紋（action）：counted 只計指紋與現行文字相同的件——改動作的途徑不一定都留下文字前後的歷史（每週訪問、重新確認概覽），
// 單靠歷史會把舊件算到新動作頭上，令從未做過的新動作也「在等你」。舊件沒有指紋：只按歷史時段列入 prior，本來就不計入停閘。
export const FREE_RULE = 6;// 2026-12-01 P1 先研究上線加到 2；2026-12-02 通用性修正（類型按動作本身、卡目錄、辦妥一件事卡）加到 3；2026-12-03 估計要寫情境及原文、核對加「用錯條件」（每日工作評審三次不過，顧問根修）加到 4；2026-12-04 簡報鏈重設計（判斷標準一套、逐行核對；決定檔 12-04 13:3x，創辦人 11:59「已知問題不可隱藏」）加到 5：每個卡住的動作按新說明再做一次。2026-12-09 乙段單元 8 拿走開關（SOS_DAILY_PAGE），今日一頁成為唯一做法，加到 6：每個卡住的動作按今日一頁再做一次（evidence/J2/每日工作-乙段/單元8-退役刪除-計劃.md）
const normText = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
export const actionKeyOf = text => { let h = 0x811c9dc5; for (const ch of normText(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
// 2026-12-04 鏈 1 第 1(b) 項：未答題目交 Zero 看（免得重出同一件事的題；教育局一題曾給與未答題相反的建議）。
// 寫於創辦人改動公司資料之前的題目，題目及 Zero 當時的建議內的日期、金額、數字由程式遮去（12-02 第十二輪：舊題目的期限被照抄，當時改為只附標題）
const FIGURE = /(?:HK\$|US\$|\$|＄)?\s?\d[\d,，.:：\/-]*\s?(?:%|％)?/g;
const CN_FIGURE = /[零〇一二兩三四五六七八九十百千萬]+(?=\s?(?:年|月|日|號|時|點|分|位|人|間|家|堂|期|元|個|星期|週|周|次|件|份|班|歲|小時|天|成|倍))/g;
export function maskFigures(text) { return String(text == null ? '' : text).replace(FIGURE, '…').replace(CN_FIGURE, '…').replace(/…(?:\s*…)+/g, '…'); }
export function openQuestionView(pack, { before = false } = {}) {
  const t = v => before ? maskFigures(v) : String(v == null ? '' : v);
  const qs = ((pack && pack.questions) || []).filter(q => q && q.ask);
  return { title: t(pack && pack.title), questions: qs.map(q => ({ ask: t(q.ask), ...(q.value != null && String(q.value).trim() ? { zeroSuggested: t(q.value) } : {}) })) };
}
export function freePlan(state, { packs = [], answers = [], unknownText = '' } = {}) {
  const s = state || {}, nea = (s.company || {}).nextExternalAction || {}, norm = normText;
  const empty = { mode: 'none', since: '', prior: [], counted: [], waitPacks: [], openPacks: [] };
  if (!norm(nea.text)) return empty;
  const key = actionKeyOf(nea.text);
  const ms = v => { const t = Date.parse(String(v || '')); return Number.isFinite(t) ? t : NaN; };
  const since = (nea.history || []).filter(h => h && h.field === 'text' && norm(h.from) !== norm(h.to) && Number.isFinite(ms(h.at))).map(h => String(h.at)).sort((a, b) => ms(a) - ms(b)).pop() || '';
  const after = (t, base) => Number.isFinite(ms(t)) && (!base || ms(t) > ms(base));
  // 2026-12-04 鏈 1：確認後第一件及跟進簡報題包的答題後續交出的作戰簡報，記在收件工作的 briefFor（不是每日工作的件，不計每日件數），同樣列入
  const briefOf = r => r && r.briefFor && r.briefFor.workId ? [{ taskId: '', workId: r.briefFor.workId, ending: 'artifact', endedAt: r.briefFor.at || r.endedAt, rule: r.briefFor.rule, action: r.briefFor.action }] : [];
  const prior = (s.runs || []).filter(Boolean).flatMap(r => (r.items || []).concat(briefOf(r)).filter(i => i && !i.taskId && i.workId && ['artifact', 'blocked'].includes(i.ending)).map(i => ({ workId: String(i.workId), at: String(i.endedAt || i.startedAt || ''), ending: i.ending, workDay: String(r.workDay || i.endedAt || i.startedAt || '').slice(0, 10), ...(i.rule ? { rule: i.rule } : {}), ...(i.action ? { action: i.action } : {}) })))
    .filter(i => after(i.at, since) && (!i.action || i.action === key)).sort((a, b) => ms(a.at) - ms(b.at));
  if (!prior.length) return { ...empty, mode: 'first', since };
  const ids = new Set(prior.map(i => i.workId)), byId = new Map((packs || []).filter(p => p && ids.has(String(p.fromRun || ''))).map(p => [p.id, p]));
  // 12-10 真走查三項②：今日一頁的補資料題（fill: 'daily'）答「不知道／稍後提供」亦算回應——創辦人照實答了，Zero 照此重寫；同一件事一星期內不再問（ask-lib openUnknowns），不會循環。
  // 只限題號對得上、有記號、不是提議題的題；其他題答「不知道」照舊不算
  const qOf = e => (byId.get(e.packId).questions || []).find(q => q && q.id === e.qid);
  const counts = e => { const q = qOf(e); if (q && q.proposal) return false; return norm(e.answer) !== norm(unknownText) || !!(q && q.fill === 'daily'); };
  const times = (answers || []).filter(e => e && byId.has(e.packId) && norm(e.answer) && counts(e)).map(e => String(e.at || ''))
    .concat((s.inputs || []).filter(i => i && i.status === 'processed' && after(i.processedAt, since)).map(i => String(i.processedAt)))
    .filter(t => Number.isFinite(ms(t)));
  const last = times.sort((a, b) => ms(a) - ms(b)).pop() || '';
  const counted = prior.filter(i => i.rule === FREE_RULE && i.action === key && after(i.at, last));
  // 收尾只點名答了會令 Zero 再做的題包：至少有一條不是提議題
  const waitPacks = [...byId.values()].filter(p => (p.open || 0) > 0 && (p.questions || []).some(q => q && !q.proposal)).map(p => String(p.title || '')).filter(Boolean);
  // 乙段單元 7（公司現況今日一頁小卡）：只加欄——未答題包（連編號、未答題數、出自哪一件、答了會否令 Zero 再做），小卡與收尾用同一判斷
  const openPacks = [...byId.values()].filter(p => (p.open || 0) > 0).map(p => ({ id: String(p.id), title: String(p.title || ''), open: p.open, fromRun: String(p.fromRun || ''), redo: (p.questions || []).some(q => q && !q.proposal) }));
  return { mode: counted.length ? 'wait' : 'unblock', since, prior, counted, waitPacks, openPacks };
}
// J2 每日工作乙段單元 1：同一個對外動作（key＝actionKeyOf）的自選件，在 before（工作日）之前跨日連續交不出（AI 開了而交不出；未能啟動不算）的日數。
// 由 runs[].items 及收件工作的 briefFor 推算、不另存；遇到有交出（artifact、blocked 或 briefFor）即止。只用來在收尾照實寫，不加停閘（每日只試一次由件數規則保證）。
export function freeFailDays(state, { key = '', before = '' } = {}) {
  const at = v => String(v || '');
  const rows = ((state && state.runs) || []).filter(Boolean).flatMap(r => (r.items || []).filter(i => i && !i.taskId && i.workId && i.action === key)
    .map(i => ({ day: at(r.workDay || i.endedAt || i.startedAt).slice(0, 10), at: at(i.endedAt || i.startedAt), ok: ['artifact', 'blocked'].includes(i.ending), fail: i.ending === 'failed' && !!i.failKind && i.failKind !== 'start' }))
    .concat(r.briefFor && r.briefFor.action === key ? [{ day: at(r.briefFor.at).slice(0, 10), at: at(r.briefFor.at), ok: true, fail: false }] : []))
    .filter(x => x.day && (!before || x.day < before)).sort((a, b) => b.at.localeCompare(a.at));
  const days = new Set();
  for (const x of rows) { if (x.ok) break; if (x.fail) days.add(x.day); }
  return days.size;
}
// 一件收尾後的工作狀態（Z53）：artifact → done（要驗收的標 needsAcceptance，驗收前不算已接受）；
// blocked → 只記 blockedOn（卡住的工作日）及 waitingFor，**狀態不變**（0.40 沒有任何程式會解除 status: blocked，一改就永遠不做）——只在同一工作日內排除，翌日自動可再做；
// failed（工具失敗）→ 只記 failedOn，當日不再派；noFit（整包資料太多，這款工具收不下，P18-b）→ 記 failedOn 及 bundleNoFit（之後不自動派，交付成功即拿走）
export function applyItemEnding(state, { taskId, ending, waitingFor = '', today = '', now = '', needsAcceptance: acc = false, artifactTitle = '', host = '' } = {}) {
  const s = clone(state || {}); const t = (s.tasks || []).find(x => x && x.id === taskId);
  if (!t || !['artifact', 'blocked', 'failed', 'noFit'].includes(ending)) return state;
  if (ending === 'artifact') { t.status = 'done'; t.doneOn = today; delete t.blockedOn; delete t.bundleNoFit; if (acc) { t.needsAcceptance = true; delete t.acceptedBy; } if (artifactTitle) t.artifactTitle = artifactTitle; }
  else if (ending === 'blocked') { t.waitingFor = String(waitingFor || '').slice(0, 80); t.blockedOn = today; }
  else { t.failedOn = today; if (ending === 'noFit' && host) t.bundleNoFit = { host: String(host), on: today }; }
  if (now) t.updatedAt = now;
  return s;
}
// 創辦人輸入到達（回覆、告訴 Zero、驗收；外殼 noteFounderInput 處呼叫）：解除當日卡住的工作，同日可再做。milestoneIds 給了就只解除那些站的工作，沒有就全部
export function releaseBlocked(state, { milestoneIds = null, today = '' } = {}) {
  const s = clone(state || {}); let changed = false;
  for (const t of s.tasks || []) {
    if (!t || !t.blockedOn) continue;
    if (Array.isArray(milestoneIds) && !milestoneIds.includes(t.milestoneId)) continue;
    delete t.blockedOn; changed = true;
  }
  return changed ? s : state;
}
// 當日已做的件（排除用）：runs[].items 內 workDay 等於今日的 taskId
export const doneTodayIds = (state, day) => ((state || {}).runs || []).filter(r => r && (r.workDay || workDayOf(r.startedAt)) === day).flatMap(r => (r.items || []).map(i => i && i.taskId).filter(Boolean));

/* ---------- 創辦人操作隊列（Z58）：「暫停 Zero」及改節奏經現有 founder-ops 隊列傳遞（伺服器寫 ledger/founder-ops.json，外殼每件之間 mergeFounderOps 合併），
   衝刺程序持鎖時亦能在下一件前生效；回覆檔路徑只在開工前套用，持鎖時處理不到。ops：[{ op, value, at }]；不認識的 op 原樣略過（由 run.mjs applyFounderOps 處理其他） ---------- */
export const PACE_OPS = ['setPace', 'pauseZero', 'resumeZero'];
export function applyPaceOps(state, ops, { today = '' } = {}) {
  let s = state;
  for (const op of ops || []) {
    if (!op || !PACE_OPS.includes(op.op)) continue;
    const day = today || String(op.at || '').slice(0, 10);
    if (op.op === 'setPace') s = setPace(s, { pace: op.value && op.value.pace, sprintUntil: (op.value && op.value.sprintUntil) || '', today: day });
    else if (op.op === 'pauseZero') { const n = clone(s || {}); n.health = { ...(n.health || {}), pausedByFounder: true, pausedByFounderAt: op.at || '' }; s = n; }
    else if (op.op === 'resumeZero') { const n = clone(s || {}); n.health = { ...(n.health || {}) }; delete n.health.pausedByFounder; delete n.health.pausedByFounderAt; s = n; }
  }
  return s;
}
