// 公司概覽核對同可修正嘅欄位。
import { createRequire } from 'node:module';
import { BIZ_TYPES } from './ask-lib.mjs';
import { KINDS as ACTOR_KINDS, TEAM_TYPES, hasContactInfo } from './people-ops.mjs';
import { checkRoute, ROUTE_FIELDS, zhCount, isRepeat, nextDue } from './route-rules.mjs';
const NAMES = createRequire(import.meta.url)('./names.js');

/* ---------- 規劃書 3.1 就緒清單同 3.3 里程碑四格（唯一定義處；外殼、校對頁統計、測試共用） ----------
   G1–G10 全部有值先可以排里程碑：「有值」包括暫定值同用預設。G4＝「目前去到哪裏」各項；G7、G8、G10 喺規則區。
   每個里程碑要填齊四格：事件、決策者（外部角色）、見證人、證明。 */
// 只在新草稿核對時補齊；舊公司概覽遷移不加生意模式欄位。
export const READING_FIELDS = [
  ['biz.type', '生意類型'],
  ['biz.goal', '想做成哪種生意'],
  ['canvas.customer', '客戶'],
  ['canvas.problem', '對方的問題'],
  ['canvas.alternatives', '現有替代方案'],
  ['canvas.value', '價值'],
  ['canvas.channel', '渠道'],
  ['canvas.relationship', '客戶關係'],
  ['canvas.revenue', '收入'],
  ['canvas.resources', '關鍵資源'],
  ['canvas.activities', '關鍵活動'],
  ['canvas.partners', '關鍵伙伴'],
  ['canvas.cost', '成本']
];
export const READING_PLANS = READING_FIELDS.map(([plan]) => plan);
function completeReading(page) {
  const detail = page.detail = page.detail && typeof page.detail === 'object' ? page.detail : {};
  const reading = listOf(detail.reading), ids = new Set(fieldsOf(page).map(f => f.id));
  const uid = base => { let id = base, n = 2; while (ids.has(id)) id = base + '-' + n++; ids.add(id); return id; };
  const labels = Object.values(BIZ_TYPES).map(x => x.label);
  const goals = ['fast', 'steady', 'scale', 'raise', 'open'].map(key => ({ key, text: NAMES.ui['goal_' + key] }));
  detail.reading = READING_FIELDS.map(([plan, label]) => {
    const f = reading.find(x => x && x.plan === plan) || { plan, value: '待你補充', origin: 'missing' };
    if (typeof f.id !== 'string' || !f.id) f.id = uid(plan.replaceAll('.', '-'));
    f.label = label;
    if (!String(f.value ?? '').trim()) { f.value = '待你補充'; f.origin = 'missing'; }
    if (plan === 'biz.type') {
      f.value = labels.includes(f.value) ? f.value : BIZ_TYPES.other.label;
      f.kind = 'choice'; f.origin = 'ai';
      f.options = labels.map(text => ({ text, ...(text === f.value ? { rec: true } : {}) }));
      f.why = '只影響問題及例子的用字，可以更改。';
      delete f.src;
    } else if (plan === 'biz.goal') {
      f.value = goals.some(goal => goal.text === f.value) ? f.value : NAMES.ui.goal_open;
      f.kind = 'choice';
      f.origin = ['doc', 'ai', 'default', 'missing'].includes(f.origin) ? f.origin : 'ai';
      f.options = goals.map(goal => ({ text: goal.text, ...(goal.text === f.value ? { rec: true } : {}) }));
      f.why = NAMES.ui.goalWhy;
      delete f.src;
    } else if (!f.kind) f.kind = 'text';
    return f;
  }).concat(reading.filter(x => x && !READING_PLANS.includes(x.plan)));
}
// 日子次序（只在 ready 核對時當錯誤，叫 AI 修正一次；仍有問題不阻校對，校對頁會提示、確認時再收窄）
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
// 只認存在的日子（2027-02-30 這類會被日期物件溢出成 3 月 2 日，不當有效）
export function validDay(s) {
  const m = DAY.exec(String(s || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
// 句首日期規則：與校對頁 legacyDate() 用同一組（前綴「至／在／於」可有可無；ISO 日期同樣；日期後可有「前」）
export const LEGACY_LEAD = {
  iso: /^\s*(?:至|在|於)?\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*(?:前|之前|止)?\s*[：:，,]\s*/,
  zh: /^\s*(?:至|在|於)?\s*(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*(?:前|之前|止)?\s*[：:，,]\s*/
};
// 以日期開頭（不論有沒有冒號）：任何一項都報告
const DATE_LEAD = /^\s*(?:至|在|於)?\s*(?:(?:\d{4}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}-\d{1,2}-\d{1,2})/;
// 內容任何位置的日期（月日，不論有無年份；或 ISO）：只查 G1、G2
const DATE_ANY = /(?:\d{4}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*日|\d{4}-\d{1,2}-\d{1,2}/;
export function dateOrderIssues(page) {
  const out = [], rows = (page && page.glance && Array.isArray(page.glance.rows)) ? page.glance.rows : [];
  const g1 = rows.find(r => r && r.plan === 'G1'), g2 = rows.find(r => r && r.plan === 'G2');
  const dueVal = r => r && r.due ? String(r.due.value || '') : '';
  const g1Due = validDay(dueVal(g1)) ? dueVal(g1) : '', g2Due = validDay(dueVal(g2)) ? dueVal(g2) : '';
  for (const [r, nm] of [[g1, 'G1.endsOn'], [g2, 'G2.endsOn']]) if (r && dueVal(r) && !validDay(dueVal(r))) out.push('「' + NAMES.field[nm] + '」（' + dueVal(r) + '）不是存在的日子：請改為真實存在的日子（YYYY-MM-DD）');
  if (g2 && !dueVal(g2)) out.push('「' + NAMES.field.G2 + '」沒有獨立期限：請加 due（plan 寫 "G2.endsOn"、kind 寫 "date"、value 寫 YYYY-MM-DD），日期預設取目前目標期限與設定日加 28 日中較早的一個');
  for (const r of rows) {
    const v = String(r && r.value || '');
    if (!r || r.kind === 'grade') continue;
    // 只防「期限寫進句子」：任何一項以日期開頭都報告；G1、G2 內容任何位置有日期都報告（其他項目中間的事實日期可以有，例如「2026 年 11 月 6 日已答應加入」）
    const name = '「' + (NAMES.field[r.plan] || r.label || '一項') + '」';
    if (DATE_LEAD.test(v)) out.push(name + '內容以日期開頭：日期只可放在 due，內容不要以日期開頭');
    else if (['G1', 'G2'].includes(r.plan) && DATE_ANY.test(v)) out.push(name + '內容寫了日期：期限只可放在 due，內容不要寫日期');
  }
  if (g1Due && g2Due && g2Due > g1Due) out.push('「' + NAMES.field['G2.endsOn'] + '」（' + g2Due + '）遲於「' + NAMES.field['G1.endsOn'] + '」（' + g1Due + '）：請改為不遲於目前目標期限');
  const badUntil = fieldsOf(page).filter(f => f.tentative && f.tentative.until != null && String(f.tentative.until) !== '' && !validDay(f.tentative.until));
  if (badUntil.length) out.push(badUntil.length + ' 項暫定值的覆核日不是存在的日子（' + badUntil.slice(0, 3).map(f => f.label || f.id).join('、') + (badUntil.length > 3 ? ' 等' : '') + '）：請改為真實存在的日子（YYYY-MM-DD）');
  if (g1Due) {
    const late = fieldsOf(page).filter(f => f.tentative && validDay(f.tentative.until) && f.tentative.until > g1Due);
    if (late.length) out.push(late.length + ' 項暫定值的覆核日遲於「' + NAMES.field['G1.endsOn'] + '」（' + g1Due + '）：請把 tentative.until 改為不遲於目前目標期限（' + late.slice(0, 3).map(f => f.label || f.id).join('、') + (late.length > 3 ? ' 等' : '') + '）');
  }
  // 紅藍對打根修改動三（反審必改 9）：準備日之前的日子、里程碑越界及先後倒置，同一處核對、叫 AI 修正一次
  const prepared = validDay(page && page.page && page.page.preparedAt) ? page.page.preparedAt : '';
  if (prepared) {
    if (g1Due && g1Due < prepared) out.push('「' + NAMES.field['G1.endsOn'] + '」（' + g1Due + '）早於這份概覽的準備日（' + prepared + '）：請改為準備日或之後');
    if (g2Due && g2Due < prepared) out.push('「' + NAMES.field['G2.endsOn'] + '」（' + g2Due + '）早於這份概覽的準備日（' + prepared + '）：請改為準備日或之後');
    const early = fieldsOf(page).filter(f => f.tentative && validDay(f.tentative.until) && f.tentative.until < prepared);
    if (early.length) out.push(early.length + ' 項暫定值的覆核日早於這份概覽的準備日（' + prepared + '）：請改為準備日或之後（' + early.slice(0, 3).map(f => f.label || f.id).join('、') + (early.length > 3 ? ' 等' : '') + '）');
  }
  const ms = (page && page.path && Array.isArray(page.path.milestones) ? page.path.milestones : []).filter(m => m && typeof m === 'object');
  const raw = m => String((m && m.target && m.target.value) || ''), tgt = m => validDay(raw(m)) ? raw(m) : '';
  const nm = m => '「' + (String((m.short && typeof m.short === 'object' ? m.short.value : m.short) || '') || m.id || '一個里程碑') + '」';
  // 每月重複的站做滿 n 期的日子：由首期日起，每期照 route-rules 的 nextDue 用每月重複日推（每月 31 日、首期 2 月 28 日，第二期是 3 月 31 日；第四稿 B1，Sol 審閱 S07）
  const doneBy = (dep, m) => { const d = tgt(dep); if (!d) return ''; const n = isRepeat(dep) ? Math.max(1, Number(m.dependsPeriods && m.dependsPeriods[dep.id]) || 1) : 1; let at = d; for (let k = 1; k < Math.min(n, 240); k++) at = nextDue(at, dep.repeatDay); return at; /* 期數上限 240（20 年），防 AI 交極大期數令開局空轉（Sol F 批一般項） */ };
  ms.forEach((m, i) => {
    if (raw(m) && !tgt(m)) { out.push('里程碑' + nm(m) + '的目標日期（' + raw(m) + '）不是存在的日子：請改為真實存在的日子（YYYY-MM-DD）'); return; }
    const d = tgt(m); if (!d) return;
    if (prepared && d < prepared) out.push('里程碑' + nm(m) + '的目標日期（' + d + '）早於這份概覽的準備日（' + prepared + '）：請改為準備日或之後');
    // 每月重複的站不屬目前目標的期限，不查遲於（Sol 審閱 S07）
    if (g1Due && d > g1Due && m.beyondGoal !== true && !isRepeat(m)) out.push('里程碑' + nm(m) + '的目標日期（' + d + '）遲於「' + NAMES.field['G1.endsOn'] + '」（' + g1Due + '）：屬目前目標以後的站就加 beyondGoal: true，否則改為不遲於目前目標期限');
    // 要等的站照 route-rules.mjs 的等待規則：寫了 dependsOn 照所列（[]＝不用等；dependsAny＝任一完成即可，比最早一站；每月站照所需期數）；
    // 沒有寫即同一條線次序較前、非每月重複的站，全部完成才開
    const deps = Array.isArray(m.dependsOn) ? ms.filter(x => m.dependsOn.includes(x.id)) : ms.slice(0, i).filter(x => (x.lineId || 'main') === (m.lineId || 'main') && !isRepeat(x));
    const dated = deps.map(w => ({ w, at: doneBy(w, m) })).filter(x => x.at);
    const late = Array.isArray(m.dependsOn) && m.dependsAny === true ? (dated.length === deps.length && dated.length && dated.every(x => d < x.at) ? [dated.reduce((a, b) => (b.at < a.at ? b : a))] : []) : dated.filter(x => d < x.at);
    for (const { w, at } of late) out.push('里程碑' + nm(m) + '的目標日期（' + d + '）早於它要等的' + nm(w) + '（' + at + (isRepeat(w) ? '，做滿所需期數' : '') + '）：請把要先完成的站排在前面、改日期，或寫明 dependsOn（不用等寫 []）');
  });
  return out;
}
// 紅藍對打根修改動三：確認頁提示（不退回，不判對錯）——服務對象三句並排給創辦人判斷；Zero 填的生意模式格寫了金額或百分比
const MONEY = /(?:HK\$|US\$|\$|港幣|港元)\s*\d|\d[\d,.]*\s*(?:%|％|港元|元|蚊|美元|HKD|USD)/;
export function consistencyNotices(page) {
  const out = [], model = (page && page.detail && page.detail.model) || {}, fields = fieldsOf(page);
  const str = v => typeof v === 'string' ? v.trim() : '';
  const cust = fields.find(f => f.plan === 'canvas.customer'), first = ((page && page.path && page.path.milestones) || [])[0];
  const actor = first && first.actor && str(first.actor.value);
  const test = str(model.firstTest && typeof model.firstTest === 'object' ? model.firstTest.text : model.firstTest);
  const three = [['客戶', cust && str(cust.value)], ['付款者', str(model.payer)], ['第一個驗證', test ? test + (actor ? '（第一站決策者：' + actor + '）' : '') : actor ? '第一站決策者：' + actor : '']].filter(([, v]) => v);
  if (three.length >= 2) out.push('服務對象並排，請確認是否同一批人：' + three.map(([k, v]) => k + '「' + v + '」').join('｜'));
  const money = fields.filter(f => /^canvas\./.test(f.plan || '') && f.origin !== 'doc' && MONEY.test(String(f.value || '')));
  if (money.length) out.push(money.length + ' 格由 Zero 填的生意模式格寫了金額或百分比（' + money.map(f => f.label || f.id).join('、') + '）：請核對數字的來源');
  return out;
}
// 開局答案欄（唯一定義處之一；proofread.html 的 openingIds() 用同一判斷寫法）：
// 每個 G1–G10 計劃只有一個欄是開局答案——「目標與現況」(glance) 內的欄優先，其次規則區 (detail.rules)，再其次里程碑以外的其他位置（按文件次序，先出現的）。
// 嚴重缺陷 G4-05：里程碑內的同計劃欄（例如各站負責人也用 plan:G6）一律不是開局答案，不承諾每週覆核；概覽沒有整體分工欄時，就缺這一欄（規整會補獨立欄），不拿某站負責人當全公司的答案。就緒檢查用同一判斷。
const withoutMilestones = page => page && page.path && typeof page.path === 'object' ? { ...page, path: { ...page.path, milestones: [] } } : page;
export function openingFields(page) {
  const out = {};
  const walk = o => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    if (typeof o.id === 'string' && 'value' in o && 'label' in o && /^G(?:10|[1-9])$/.test(String(o.plan || '')) && o.kind !== 'grade' && !out[o.plan]) out[o.plan] = o;
    for (const k in o) if (o[k] && typeof o[k] === 'object') walk(o[k]);
  };
  walk(page && page.glance); walk(page && page.detail && page.detail.rules); walk(withoutMilestones(page));
  return out;
}
export const ROW_PLANS = ['G1', 'G2', 'G3', 'G5', 'G6', 'G9'];
export const RULE_PLANS = ['G7', 'G8', 'G10'];
export const CELLS = [['event', 'milestone.event'], ['actor', 'milestone.actor'], ['witness', 'milestone.witness'], ['proof', 'milestone.evidence']];
// 用預設嘅欄（3.1 表：G8 節奏、G10 業務線預設一條、G7 三格預設）
const DEFAULTS = { G7: '用預設：對外聯絡、花錢、作出承諾及刪除檔案，均須先問你', G8: '用預設：每日晚上 9 時工作一次；逢星期一了解近況', G10: '一條業務線' };
const TASKISH = /定稿|寫好|擬好|整理好|完成(?:研究|文件|草稿|簡報|計劃)/;
function fieldsOf(page) {
  const out = [];
  (function walk(o) { if (Array.isArray(o)) return o.forEach(walk); if (!o || typeof o !== 'object') return; if (typeof o.id === 'string' && 'label' in o && 'value' in o) out.push(o); for (const k in o) if (o[k] && typeof o[k] === 'object') walk(o[k]); })(page);
  return out;
}
const listOf = x => Array.isArray(x) ? x : x && Array.isArray(x.items) ? x.items : [];
const filled = f => f && f.kind !== 'grade' && String(f.value ?? '').trim() !== '';
// 就緒清單：每個 G 欄有冇、有冇值；里程碑四格齊唔齊
export function readiness(page) {
  const open = openingFields(page), by = p => open[p];
  const status = listOf(page && page.glance && page.glance.status && page.glance.status.items);
  const rules = listOf(page && page.detail && page.detail.rules);
  const absent = [], empty = [];
  for (const p of ROW_PLANS.concat(RULE_PLANS)) { const f = by(p) || (p === 'G7' && rules.find(r => r.boxes)); if (!f) absent.push(p); else if (!filled(f) && !(p === 'G7' && f.boxes)) empty.push(p); }
  if (!status.length) absent.push('G4');
  const cells = ((page && page.path && page.path.milestones) || []).map(m => ({ id: m.id, have: CELLS.map(([k]) => filled(m[k])) }));
  return { absent, empty, cells, missingPlans: absent.concat(empty).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))) };
}
function addDays(iso, n) { const d = new Date((iso || new Date().toISOString().slice(0, 10)) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// 規整（新草稿核對後、舊公司概覽遷移時都做；冪等）：補缺欄（未知）、暫定值補來源同限期（最遲四星期）、四格補空欄、真事／工作建議
export function normalizePage(page, options = {}) {
  const warnings = [];
  const prepared = (page.page && page.page.preparedAt) || options.preparedAt || new Date().toISOString().slice(0, 10);
  const latest = addDays(prepared, 28), ids = new Set(fieldsOf(page).map(f => f.id));
  const uid = base => { let id = base, n = 2; while (ids.has(id)) id = base + '-' + n++; ids.add(id); return id; };
  page.glance = page.glance || {}; page.glance.rows = Array.isArray(page.glance.rows) ? page.glance.rows : [];
  page.detail = page.detail && typeof page.detail === 'object' ? page.detail : {};
  const rules = page.detail.rules = listOf(page.detail.rules);
  const r = readiness(page);
  for (const p of r.absent) {
    if (p === 'G4') continue; // 冇候選事件就冇得補，校對頁「尚未問齊」會列出
    if (p === 'G7') { const withBoxes = rules.find(x => x.boxes); if (withBoxes) { withBoxes.plan = 'G7'; continue; } }
    const f = { id: uid('g' + p.slice(1)), plan: p, label: NAMES.field[p], kind: 'text', value: DEFAULTS[p] || '', origin: DEFAULTS[p] ? 'default' : 'missing' };
    if (RULE_PLANS.includes(p)) rules.push(f); else page.glance.rows.push(f);
    warnings.push('公司概覽缺少「' + NAMES.field[p] + '」，已加入' + (DEFAULTS[p] ? '預設值' : '空欄待你補上'));
  }
  // 暫定值：AI 建議嘅 G 欄同目標日期一律暫定；每個暫定值要有來源（AI 建議／對方提出／你暫定）同限期（最遲設定日加四星期）
  for (const f of fieldsOf(page)) {
    const isG = /^G(?:[1-35-9]|10)$/.test(String(f.plan || '')) || f.plan === 'milestone.targetDate';
    if (isG && f.origin === 'ai' && filled(f) && !f.tentative) f.tentative = { by: 'ai' };
    if (!f.tentative || typeof f.tentative !== 'object') { if (f.tentative) delete f.tentative; continue; }
    const t = f.tentative;
    if (!['ai', 'actor', 'founder'].includes(t.by)) t.by = 'ai';
    if (!validDay(t.until) || t.until > latest || t.until < prepared) t.until = latest;
  }
  // 四格：缺嘅格加空欄（由你補，或者 AI 再建議）；真事／工作：AI 冇判就按事件字面推斷（寫好文件一類係工作）
  const msIds = new Set();
  for (const m of (page.path && page.path.milestones) || []) {
    msIds.add(m.id);
    for (const [k, plan] of CELLS) if (!m[k] || typeof m[k] !== 'object') m[k] = { id: uid(m.id + '-' + k), plan, label: NAMES.field[plan], kind: 'text', value: '', origin: 'missing' };
    if (!['real', 'task'].includes(m.kind)) m.kind = TASKISH.test(String(m.event && m.event.value || '')) ? 'task' : 'real';
  }
  for (const it of listOf(page.glance.status && page.glance.status.items)) if (it.milestone && !msIds.has(it.milestone)) delete it.milestone;
  page.page = { ...(page.page || {}), schema: 2 };
  return { page, warnings };
}
// 乙2 單元 4：路線欄（線清單 path.lines；每站 lineId、dependsOn、dependsAny、dependsPeriods、repeatDay）照想改計劃同一套規則核（route-rules.mjs checkRoute），
// 開局另核：有線清單即每站要寫 lineId 而且在清單內、每月重複的站要有合法目標日期（修補甲 甲6、甲8）。交不合的原因一句或 ''；句子是開局專用（修補甲 甲4），交 AI 修正用。
// 沒有路線欄的舊概覽沒有任何問題。
const routeSay = {
  linesShape: () => '`path.lines` 要寫成清單，每項有 `id` 及 `name`', lineNoId: () => '`path.lines` 每項都要有 `id`（不變的編號）',
  lineName: p => '線' + (p.ref ? '「' + p.ref + '」' : '') + '的名稱未寫或超過二十字', lineIdDup: p => '兩條線的編號相同（「' + p.ref + '」）：每條線要用不同的 `id`', lineNameDup: p => '有兩條線同名（「' + p.ref + '」）',
  noLine: q => q + '未寫屬哪條線：有 `path.lines` 時每站都要寫 `lineId`', line: q => q + '的 `lineId` 不在 `path.lines` 內',
  dependsOn: q => q + '的 `dependsOn` 要寫成站 `id` 的清單', self: q => q + '要等自己', cycle: q => q + '所等的站互相等，成了環', missing: q => q + '要等的站不在路線上（`path.milestones` 沒有這個 `id`）',
  dependsAny: q => q + '的 `dependsAny` 要寫 true 或 false', anyEmpty: q => q + '寫了任一完成即開，卻沒有寫 `dependsOn`',
  periodsKey: q => q + '要做滿幾期（`dependsPeriods`）的站要在 `dependsOn` 內，而且是每月重複的站', periodsValue: q => q + '要做滿的期數（`dependsPeriods`）要寫成 {站 `id`: 正整數}',
  repeatDay: q => q + '每月重複的日子要寫數字 1 至 31（不加引號）', noTarget: q => q + '每月重複，要寫目標日期（`target`，value 寫 YYYY-MM-DD）作為第一期' };
export function routeIssues(page) {
  const ms = Array.isArray(page?.path?.milestones) ? page.path.milestones.filter(m => m && typeof m === 'object') : [], raw = page?.path?.lines, problems = [];
  if (raw != null && !Array.isArray(raw)) problems.push({ why: 'linesShape' });
  const lines = Array.isArray(raw) ? raw : [], name = l => l && typeof l.name === 'string' ? l.name.trim() : '';
  for (const l of lines) {
    if (!l || typeof l !== 'object') { problems.push({ why: 'linesShape' }); continue; }
    if (typeof l.id !== 'string' || !l.id) problems.push({ why: 'lineNoId' });
    if (!name(l) || name(l).length > 20) problems.push({ why: 'lineName', ref: typeof l.id === 'string' ? l.id : '' });
  }
  const dup = xs => xs.find((x, i) => x && xs.indexOf(x) !== i);
  const idDup = dup(lines.map(l => l && l.id)), nameDup = dup(lines.map(name));
  if (idDup) problems.push({ why: 'lineIdDup', ref: idDup });
  if (nameDup) problems.push({ why: 'lineNameDup', ref: nameDup });
  // 有線清單：只認清單內的線（不另認 main）；沒有線清單即只有 main 一條
  const listed = lines.map(l => l && l.id).filter(x => typeof x === 'string' && x), lineIds = new Set(listed.length ? listed : ['main']);
  for (const m of ms) {
    if (!Object.hasOwn(m, 'lineId')) { if (listed.length) problems.push({ id: m.id, why: 'noLine' }); }
    else if (!(typeof m.lineId === 'string' && lineIds.has(m.lineId))) problems.push({ id: m.id, why: 'line' });
    if (Object.hasOwn(m, 'dependsOn') && !(Array.isArray(m.dependsOn) && m.dependsOn.every(d => typeof d === 'string' && d))) problems.push({ id: m.id, why: 'dependsOn' });
    if (Object.hasOwn(m, 'dependsAny') && typeof m.dependsAny !== 'boolean') problems.push({ id: m.id, why: 'dependsAny' });
    if (Object.hasOwn(m, 'dependsPeriods') && !(m.dependsPeriods && typeof m.dependsPeriods === 'object' && !Array.isArray(m.dependsPeriods))) problems.push({ id: m.id, why: 'periodsValue' });
    if (Object.hasOwn(m, 'repeatDay') && !validDay(m.target && m.target.value)) problems.push({ id: m.id, why: 'noTarget' });
  }
  problems.push(...checkRoute(ms));
  const short = new Map(ms.map(m => [m.id, m.short || m.title || ''])), q = id => short.get(id) ? '「' + short.get(id) + '」' : '有一站';
  const out = [...new Set(problems.map(p => (routeSay[p.why] || (() => '路線資料未能通過核對'))(Object.hasOwn(p, 'id') ? q(p.id) : p, p)))];
  return out.length ? '路線不合規格：' + out.join('；') + '（照格式說明「路線」一段改好）' : '';
}
// 機械可修的不交 AI 修（修補甲 甲3、甲4）：lines 寫在頂層而 path 沒有線清單即搬入 path；每月日寫成純數字字串即轉成整數。交警告清單。
function tidyRoute(page) {
  const warnings = [], p = page.path;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return warnings;
  if (Object.hasOwn(page, 'lines') && Array.isArray(page.lines)) { if (p.lines == null) { p.lines = page.lines; warnings.push('業務路徑的線清單放錯了位置，已自動放回'); } delete page.lines; }   // path 已有線清單即只留 path 那份
  for (const m of Array.isArray(p.milestones) ? p.milestones : []) if (m && typeof m.repeatDay === 'string' && /^\s*\d+\s*$/.test(m.repeatDay)) m.repeatDay = Number(m.repeatDay.trim());
  return warnings;
}
// 修正一次仍錯（修補甲 甲2，呼叫者開 routeFallback）：拿走線清單及各站路線欄，草稿照一條線收下；警告同時寫入校對頁路線段會顯示的 path.guide。
export const ROUTE_FALLBACK_NOTE = NAMES.ui.u9RouteDropped;   // 句子只在 names.js 定義一次（校對頁按同一句認出並在收起時顯示）
function dropRoute(page) {
  const p = page.path;
  delete p.lines;
  for (const m of Array.isArray(p.milestones) ? p.milestones : []) if (m && typeof m === 'object') for (const k of ROUTE_FIELDS) delete m[k];
  const guide = typeof p.guide === 'string' ? p.guide : '';
  if (!guide.includes(ROUTE_FALLBACK_NOTE)) p.guide = guide ? ROUTE_FALLBACK_NOTE + guide : ROUTE_FALLBACK_NOTE;
  return ROUTE_FALLBACK_NOTE;
}
// 修補丁：新草稿收件時，path.lines 多於一條即「業務線數目」（G10）由程式照線清單寫，不靠 Zero 寫準（真實樣本曾寫「一條業務線」而路線有兩條）。
// 來源記 ai：線清單本身是 Zero 擬的草稿，要創辦人校對確認（ai 的 G 欄由 normalizePage 補暫定）；不記 doc（程式給不出創辦人文件出處，沒有 src 亦會被改回 ai）、不記 default（會讀成「用預設」）。
// 放在路線核對（含降回一條線）之後、規整之前：Zero 沒寫這欄即在此補上，規整不會再補「一條業務線」。沒有 path.lines 或只有一條即不動。
function lineCountFromRoute(page) {
  const lines = Array.isArray(page?.path?.lines) ? page.path.lines : [];
  if (lines.length < 2) return;
  let f = openingFields(page).G10;
  if (!f) {
    const ids = new Set(fieldsOf(page).map(x => x.id)); let id = 'g10', n = 2; while (ids.has(id)) id = 'g10-' + n++;
    page.detail = page.detail && typeof page.detail === 'object' ? page.detail : {};
    page.detail.rules = listOf(page.detail.rules); f = { id, plan: 'G10', label: NAMES.field.G10 }; page.detail.rules.push(f);
  }
  f.kind = 'text'; delete f.options; delete f.src;
  f.value = zhCount(lines.length) + '條業務線：' + lines.map(l => String(l.name).trim()).join('、');
  f.origin = 'ai';
  f.why = '照業務路徑寫的線計出，與路線一致；要改線，確認後可到業務路徑改。';
}
export function checkCompanyPage(page, options = {}) {
  const errors = [], warnings = [], ids = new Set(), fields = [];
  if (!page || typeof page !== 'object' || Array.isArray(page)) return { ok: false, errors: ['資料格式不完整'], warnings };
  if (!String(page.format || '').startsWith('startup-os.proofread/')) errors.push('資料格式不完整');
  if (!page.page || !page.page.id) errors.push('缺少頁面資料');
  if (!page.company || !page.company.name) errors.push('缺少公司名稱');
  if (!page.glance || !Array.isArray(page.glance.rows)) errors.push('缺少公司現況');
  if (!page.path || !Array.isArray(page.path.milestones) || !page.path.milestones.length) errors.push('缺少里程碑');
  if (Array.isArray(page.path?.milestones) && new Set(page.path.milestones.map(m => m.id)).size !== page.path.milestones.length) errors.push('里程碑編號重複');
  // 清單區段（rules、missing、reading、assumptions）AI 有時寫成 { title, items, boxes }：改成清單，boxes 放第一項（畫面按清單畫）
  const dt = page.detail;
  if (dt && typeof dt === 'object') for (const k of ['rules', 'missing', 'reading', 'assumptions']) {
    const x = dt[k];
    if (x == null || Array.isArray(x)) continue;
    if (x && Array.isArray(x.items)) { dt[k] = x.items.map((it, i) => i === 0 && x.boxes && it && !it.boxes ? { ...it, boxes: x.boxes } : it); warnings.push('公司概覽有一區格式為物件，已改為清單'); }
    else if (x && typeof x === 'object' && (x.title || x.label || x.id)) { dt[k] = [x]; warnings.push('公司概覽有一區只有一項，已改為清單'); }
    else { delete dt[k]; warnings.push('公司概覽有一區格式無法讀取，已移除'); }
  }
  if (options.newDraft) completeReading(page);
  warnings.push(...tidyRoute(page));
  function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    if (typeof o.id === 'string' && 'label' in o && 'value' in o) {
      fields.push(o);
      if (ids.has(o.id)) errors.push('項目編號重複'); else ids.add(o.id);
      if (!o.kind) o.kind = Array.isArray(o.options) ? 'choice' : 'text';
      if (!['choice','grade','date','text','multi'].includes(o.kind)) errors.push('項目類型不正確');
      if (!['doc','ai','default','missing'].includes(o.origin)) errors.push('項目來源不正確');
      if (o.origin === 'doc' && (!Array.isArray(o.src) || !o.src.length)) { o.origin = 'ai'; if (!warnings.includes('有一項資料未註明出處，已改為 Zero 建議')) warnings.push('有一項資料未註明出處，已改為 Zero 建議'); }
    }
    Object.values(o).forEach(walk);
  }
  walk(page);
  // 公司以外的決策者清單（人物及機構名單的來源）：項目用 actorKind（客戶 customer、供應或合作方 partner、投資者或資助方 investor、顧問或協助者 advisor、團隊成員 team）、org、role、team；
  // 不收聯絡方式。item.kind 是可改項目的欄位類型，不可借用作類別。
  for (const it of listOf(page.detail && page.detail.actors && page.detail.actors.items)) {
    if (!it || typeof it !== 'object') continue;
    if (hasContactInfo(it.label)) errors.push('決策者資料不可包含電郵或電話號碼');
    if (it.actorKind != null && !ACTOR_KINDS.includes(it.actorKind)) { delete it.actorKind; warnings.push('決策者資料有一項類別不正確，已移除'); }
    for (const f of ['org', 'role']) {
      if (it[f] == null) continue;
      const v = String(it[f]).trim();
      if (!v || v.length > 40 || hasContactInfo(v)) { delete it[f]; warnings.push('決策者資料有一項的' + (f === 'org' ? '機構' : '角色') + '不合規格，已移除'); } else it[f] = v;
    }
    if (it.actorKind === 'team') {
      const tm = it.team && typeof it.team === 'object' ? it.team : {};
      it.team = { type: TEAM_TYPES.includes(tm.type) ? tm.type : 'parttime', ...(Array.isArray(tm.owns) ? { owns: tm.owns.filter(x => typeof x === 'string' && x).slice(0, 20) } : {}) };
    } else delete it.team;
  }
  const st = page.glance && page.glance.status;
  if (st && typeof st.prepared === 'string' && /^[\d\s./-]*$/.test(st.prepared)) { delete st.prepared; warnings.push('狀態卡「已準備好」一行只有日期，已移除'); }
  const decide = Array.isArray(page.decide) ? page.decide : page.decide?.items;
  if (!Array.isArray(decide) || decide.some(id => id !== '@status' && !ids.has(id))) {
    const defaults = ['@status', fields.find(x => x.plan === 'G5')?.id, fields.find(x => x.plan === 'G1')?.id].filter(Boolean);
    if (Array.isArray(page.decide)) page.decide = defaults; else page.decide = { ...(page.decide || {}), items: defaults };
  }
  if (page.page && options.id) Object.assign(page.page, { id: options.id, kind: 'intake', revision: options.revision || 1, preparedAt: options.preparedAt || new Date().toISOString().slice(0, 10) });
  // 就緒清單同四格（3.1、3.3）：新草稿要求 AI 補齊（ready: true 時當錯誤，叫 AI 修正一次）；修正後仍缺就加空欄，等你喺校對頁補
  if (!errors.length && options.ready) {
    const r = readiness(page);
    for (const p of r.absent) errors.push('缺少「' + (p === 'G4' ? '目前去到哪裏' : NAMES.field[p]) + '」一欄（照格式說明「一定要齊」一節補上；文件沒有寫就寫 Zero 建議值並標為暫定）');
    errors.push(...dateOrderIssues(page));
    const ms = (page.path && page.path.milestones) || [];
    for (const c of r.cells) { const miss = CELLS.filter((x, i) => !c.have[i]).map(x => NAMES.field[x[1]]); const m = ms.find(x => x.id === c.id); if (miss.length) errors.push('「' + ((m && m.short) || '一個里程碑') + '」缺少：' + miss.join('、') + '（文件沒有寫就寫 Zero 建議值）'); }
  }
  // 乙2 單元 4：路線欄不合即當錯誤（新草稿叫 AI 修正一次，與就緒清單一併列出）；
  // 修補甲 甲2：呼叫者開 routeFallback（修正一次仍錯後的寬鬆核對）即拿走路線欄、照一條線收下並記警告，不因可選的路線欄令整份草稿不採用。
  const routeIssue = routeIssues(page);
  if (routeIssue && options.routeFallback && page.path && typeof page.path === 'object' && !Array.isArray(page.path)) warnings.push(dropRoute(page));
  else if (routeIssue) errors.push(routeIssue);
  if (!errors.length && options.newDraft) lineCountFromRoute(page);
  if (!errors.length) warnings.push(...normalizePage(page, options).warnings);
  // 嚴重缺陷 L1-17：「⚑ 下一步」旗標（flagTo＝所屬里程碑）只屬 G5「下一個對外動作」一欄（各處亦一律照 G5 欄取下一步）；放在別欄的移回 G5
  // （G5 已有便不蓋；放在補欄之後，草稿缺 G5 時亦有欄可放），別欄拿走。
  const glanceRows = listOf(page.glance && page.glance.rows), nextRow = glanceRows.find(r => r && r.plan === 'G5');
  for (const r of glanceRows) if (r && r !== nextRow && r.flagTo) {
    const moved = !!nextRow && !nextRow.flagTo;
    if (moved) nextRow.flagTo = r.flagTo;
    delete r.flagTo;
    const note = moved ? '「下一步」標記放錯了欄，已改回「下一個對外動作」一欄' : '「下一步」標記放錯了欄，已拿走';
    if (!warnings.includes(note)) warnings.push(note);
  }
  return { ok: !errors.length, errors, warnings, page };
}
export default checkCompanyPage;
