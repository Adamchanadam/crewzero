// 經營節奏（規劃書 3.6、3.9、附錄 A rhythm）：外殼、伺服器、監察台、排程安裝程式共用嘅計時規則，唯一定義處。
// 星期：1＝星期一 … 7＝星期日（同監察台 WD[(n) % 7] 一致）；時間一律用本機牆鐘（模擬實例用模擬時鐘）。
import { pad } from './ask-lib.mjs';

// 時區：原型按本機牆鐘計時，所以預設記低本機時區（唔係另一個時區）
const LOCAL_TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Hong_Kong'; } catch { return 'Asia/Hong_Kong'; } })();
export const RHYTHM_DEFAULT = { runCadence: 'daily', runTime: '21:00', timezone: LOCAL_TZ, interviewWeekday: 1, runCapMinutes: 30, aiStartsPerDay: 40 };   // J2 U3（N-207）：刪去從未執行的「每小時最多 6 次」
export const rhythmOf = s => ({ ...RHYTHM_DEFAULT, ...((s && s.company && s.company.rhythm) || {}) });
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const jsDay = wd => (Number(wd) || 1) % 7;
const noon = day => new Date(day + 'T12:00:00');
export const addDays = (day, n) => {
  const d = noon(day);
  return ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

export function isRunDay(r, d) {
  const g = d.getDay();
  return r.runCadence === 'weekdays' ? g >= 1 && g <= 5 : r.runCadence === 'weekly' ? g === jsDay(r.interviewWeekday) : true;
}
export function slotOf(r, d) {
  const [h, m] = String(r.runTime || '21:00').split(':').map(Number);
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setHours(h || 0, m || 0, 0, 0);
  return t;
}
// 下一次排程開工（嚴格喺 now 之後）；同日已實際排程過就唔會因為改時間再開一次。
export function nextRunAt(r, now, { ranToday = false } = {}) {
  for (let i = 0; i < 9; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    if (!isRunDay(r, d)) continue;
    if (i === 0 && ranToday) continue;
    const t = slotOf(r, d);
    if (t > now) return t;
  }
  return null;
}
export const CATCH_UP_MS = 24 * 3600000;
export const MISSED_AFTER_MS = 10 * 60000;
export const isMissed = (slot, now) => now - slot > MISSED_AFTER_MS;
// J2 U2b（N-188）：該時段的排程每日工作紀錄（唯一定義）。排程叫起時剛好有新交入，外殼先處理交入並記成 type inbox、trigger schedule、同一 slot；那筆不算每日工作
export const isSlotRun = (r, day) => !!r && r.trigger === 'schedule' && r.slot === day && r.type !== 'inbox';
// J9-11（2026-12-03 第 3 日）：一次工作怎樣收尾、算不算「未完成」，只在這裏判斷（頁面工作紀錄、月曆、排程狀態共用）。
// 收件工作（type inbox）做完而沒有成品、沒有出題，之前的外殼記作 ending 'blocked'（卡住），其實已處理完：照實讀作 'done'；失敗的有 rejected，照舊。
export const runEnding = r => r && r.type === 'inbox' && r.ending === 'blocked' && !r.rejected ? 'done' : String((r && r.ending) || '');
export const runUnfinished = r => !!r && !!(r.rejected || r.state === 'failed' || r.state === 'interrupted' || (r.state === 'ended' && runEnding(r) === 'blocked'));
export function slotDone(runs, slot, now) {
  return (runs || []).some(r => r && r.state !== 'skipped' && (isSlotRun(r, ymd(slot)) || (isMissed(slot, now) && r.trigger === 'manual' && !r.station && ['on-demand', 'rhythm', 'interview'].includes(r.type) && r.workDay === ymd(now))));
}
// J2 U2c：只被跳過的時段，原因由創辦人或環境解除後才重做；「今日次數用完」「當日已做」不重做（次數午夜歸零後不應自動開工）
export const NO_RETRY_SKIPS = Object.freeze(['budgetExhausted', 'alreadyRan']);
export const slotRetryAllowed = (runs, day) => !(runs || []).some(r => isSlotRun(r, day) && r.state === 'skipped' && NO_RETRY_SKIPS.includes(r.skipReason));
// 時段已了結（伺服器排程及系統頁、日程共用，唯一定義）：已做，或只被跳過而原因不可重做
export const slotClosed = (runs, slot, now) => slotDone(runs, slot, now) || (slotSkippedOnly(runs, ymd(slot)) && !slotRetryAllowed(runs, ymd(slot)));
export function slotSkippedOnly(runs, day) {
  const scheduled = (runs || []).filter(r => isSlotRun(r, day));
  return scheduled.length > 0 && scheduled.every(r => r.state === 'skipped');
}
// 到咗時間、未過 24 小時的最近一次排程；回該次排程時間。
export function dueSlot(r, now) {
  for (const back of [0, 1]) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    if (!isRunDay(r, d)) continue;
    const t = slotOf(r, d);
    if (now >= t && now - t <= CATCH_UP_MS) return t;
  }
  return null;
}
// 排程同面板共用：只回傳真正可開工嘅時段；補做另要 AI 已設定及未暫停。
export function scheduleEligibility(r, now, { approvedAt = '', updatedAt = '', recorded = () => false, enabled = true, sample = false, aiReady = true, paused = false } = {}) {
  const slot = dueSlot(r, now);
  if (!slot || !enabled || sample || recorded(ymd(slot), slot)) return { slot: null, catchUp: false };
  const approved = approvedAt ? new Date(approvedAt) : null;
  const updated = updatedAt ? new Date(updatedAt) : null;
  if (approved && Number.isFinite(approved.getTime()) && slot < approved) return { slot: null, catchUp: false };
  // 時間只記到秒；相同一秒仍屬改動前，不能倒灌開工。
  if (updated && Number.isFinite(updated.getTime()) && slot <= updated) return { slot: null, catchUp: false };
  const late = slot < now && now.getTime() - slot.getTime() <= CATCH_UP_MS;
  const approvedEarly = !approved || !Number.isFinite(approved.getTime()) || approved < slot;
  const updatedEarly = !updated || !Number.isFinite(updated.getTime()) || updated < slot;
  return { slot, catchUp: !!(late && approvedEarly && updatedEarly && aiReady && !paused) };
}
// 某日之後（不含當日）嘅下一個訪問日
export function nextWeekday(day, weekday) {
  const start = noon(day);
  for (let i = 1; i <= 7; i++) { const x = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i); if (x.getDay() === jsDay(weekday)) return ymd(x); }
  return null;
}
export const isWeekday = (day, weekday) => noon(day).getDay() === jsDay(weekday);

// 開局答案「經營節奏」嘅文字 → 節奏；認唔到嘅部分用預設（例：「每日晚上 9 時工作一次；逢星期一了解近況；每次最多 30 分鐘」）
const WDN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
export function rhythmFromText(text) {
  const t = String(text || '').replace(/\s+/g, '');
  const r = { ...RHYTHM_DEFAULT };
  if (/平日|工作日|(?:星期|週|周)一至(?:星期|週|周)?五/.test(t)) r.runCadence = 'weekdays';
  else if (/每(?:星期|週|周|禮拜)(?:工作)?一次/.test(t)) r.runCadence = 'weekly';
  let m = /(\d{1,2}):(\d{2})/.exec(t);
  if (m) r.runTime = pad(Math.min(23, Number(m[1]))) + ':' + pad(Math.min(59, Number(m[2])));
  else if ((m = /(早上|上午|中午|下午|晚上|夜晚|凌晨)?(\d{1,2})(?:時|點)(半)?/.exec(t))) {
    let h = Number(m[2]);
    if (['下午', '晚上', '夜晚'].includes(m[1]) && h < 12) h += 12;
    if (h <= 23) r.runTime = pad(h) + ':' + (m[3] ? '30' : '00');
  }
  if ((m = /(?:逢|每)(?:星期|週|周|禮拜)([一二三四五六日天])(?!次)/.exec(t))) r.interviewWeekday = WDN[m[1]];
  if ((m = /最多(\d{2})分鐘/.exec(t))) { const n = Number(m[1]); r.runCapMinutes = n <= 37 ? 30 : n <= 52 ? 45 : 60; }
  return r;
}
