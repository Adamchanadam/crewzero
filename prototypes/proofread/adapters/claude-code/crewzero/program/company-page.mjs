// 一頁公司資料（需求 A13、I03；創辦人 2026-11-30 14:1x 揀甲，第一版 2026-12-03 有餘時間做）：
// 已確認的公司概覽頁「複製公司資料」及「和 Zero 討論」讀的 `ask.mjs --brief` 共用同一份全文，貼入任何 AI 工具都帶齊現行公司資料。
// 防止（dev/rules/coding.md 專案附錄第 4 條）：創辦人在自己的 AI 工具只帶截短或舊的資料，AI 照舊值或自行假設未定的事（看錯而做錯決定）。
// 規則：只取現行值（confirmed.json 蓋過擬稿值；目標、下一步、里程碑、公司一句照現行帳本，與公司概覽頁同一來源）；Zero 未經確認的提議不出現；
// 不截字、不限項數；互相矛盾的值照列不調和；不收電話、電郵、私人地址、檔案路徑、金鑰，亦不讀業績金額紀錄。不用 AI，不寫檔。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { dashboardState, oneLinerOf, overviewIsCurrent, currentCompanyView, unknownAnswer } from './dash-lib.mjs';
import { confirmedSnapshot } from './ask-lib.mjs';
import { readCanvas } from './canvas-store.mjs';
import { isUnverified } from './brief-check.mjs';
import { openingFields } from './company-page-check.mjs';

const NAMES = createRequire(import.meta.url)('./names.js'), SCHEMA = createRequire(import.meta.url)('./schema.js');
const one = t => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
// 去除電郵、電話、私人地址、Windows 檔案路徑及金鑰一類字串（`ask.mjs --brief` 的 safe() 先截字再用同一做法）。
// 路徑：「C:/」及「C:\」兩種都去除。
// 嚴重缺陷 G4-02：日期、日期範圍及年度範圍先保護起來；電話只認三種：國際碼、前有電話字樣、香港八位號碼寫法（前面不是金額、後面不是單位、兩半不都是整百）。
// 一般業務數字及區間（12000000、1000-2000 人、HK$1200-1800）照留。
// 嚴重缺陷 G4-03：私人地址只認明確寫法：中文街名＋門牌號、大廈＋樓層或室號、英文 Flat／Room／Unit 號、樓層 /F、門牌＋英文街名；「知道」「渠道」一類詞不算街名。
const DATE = /\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?|\b(?:19|20)\d{2}\s*[-–~至]\s*(?:19|20)\d{2}\b/g;
const PHONE_AFTER_WORD = /((?:電話|手機|手提|致電|來電|WhatsApp|Whatsapp|whatsapp|Signal|Tel|TEL|tel|Phone|phone|Mobile|mobile|Fax|fax|傳真)\s*(?:號碼)?\s*[:：]?\s*)\+?\d[\d\s-]{6,}\d/g;
const MONEY_BEFORE = /(?:HK\$|US\$|NT\$|RMB|\$|＄|港幣|港元|美元)\s*$/, UNIT_AFTER = /^\s*(?:元|蚊|萬|億|港元|美元|個|件|人|次|位|份|%|％)/;
const NAME = '(?:(?![在於到寄送往去從的是和及與])[\\u4e00-\\u9fff])';
const ADDR = [
  new RegExp(NAME + '{1,6}(?<![知渠報頻管軌味通出思網銷門線航賽跑])(?:街|道|路|里|巷)(?:[一二三四五六七八九十]+段)?\\s*\\d+(?:\\s*[-至]\\s*\\d+)?\\s*[A-Za-z]?\\s*號(?:\\s*(?:[A-Za-z0-9一二三四五六七八九十]+\\s*(?:樓|室|座|舖)|地下|閣樓))*', 'g'),
  new RegExp(NAME + '{1,8}(?:大廈|中心|花園|商場|邨|苑)\\s*(?:[A-Za-z0-9]+\\s*座\\s*)?(?:(?:\\d+|[一二三四五六七八九十]+)\\s*(?:樓|\\/F)(?:\\s*[A-Za-z0-9]+\\s*室)?|\\d+\\s*室)', 'g'),
  /\b(?:Flat|Room|Rm|Unit|Shop)\s+[A-Z0-9][A-Za-z0-9-]{0,4}\b(?![%％])\s*,?\s*/g,
  /\b\d+\s*\/\s*F\b\s*,?\s*/g,
  /\b\d+(?:-\d+)?[A-Za-z]?\s+(?:[A-Z][A-Za-z'’-]*\s+){1,4}(?:Road|Rd|Street|St|Avenue|Ave|Lane|Terrace|Drive)\b\.?/g
];
const hkPhone = (m, a, b, at, all) => MONEY_BEFORE.test(all.slice(Math.max(0, at - 6), at)) || UNIT_AFTER.test(all.slice(at + m.length, at + m.length + 3)) || (/00$/.test(a) && /00$/.test(b)) ? m : '';
export function stripPrivate(t) {
  const kept = [];
  let s = one(t).replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '').replace(DATE, m => { kept.push(m); return '\u0000' + (kept.length - 1) + '\u0000'; });
  s = s.replace(/\+\d{1,3}[\s-]?(?:\d[\s-]?){6,12}\d/g, '').replace(PHONE_AFTER_WORD, '$1')
    .replace(/(?<![\d$＄.,])([2-35-9]\d{3})[\s-]?(\d{4})(?![\d,.])/g, hkPhone);
  for (const re of ADDR) s = s.replace(re, '');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[+i])
    .replace(/\b[A-Za-z]:[\\/][^\s，。；）)]*/g, '')
    .replace(/\b(?:sk|pk|rk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{12,}|\b[A-Za-z0-9+/_-]{32,}={0,2}/g, '')
    .replace(/\s{2,}/g, ' ').trim();
}
const ymd = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${+m[1]} 年 ${+m[2]} 月 ${+m[3]} 日` : ''; };
// 內容沿用公司概覽原句，句中「你」指創辦人、「Zero」是整理資料的 AI 助手：外人的 AI 不知道（K3b 第 0 步實測過會看不懂），開頭一句講明
export const COMPANY_PAGE_INTRO = '給 AI 的說明：以下是這間公司的現行資料，已經創辦人確認。寫任何東西時以此為準；「未定，要問我」所列的事，不可自行假設或填數字，要先問創辦人；「已在待決事項答過」一節已有答案的，以該答案為準。文中的「你」指創辦人；「Zero」是創辦人用來整理公司資料的 AI 助手，標「Zero 建議」或「Zero 的估計」的，是創辦人已確認採用的暫定做法或推算，不是已核實的事實。';

// 純函數：資料 → 全文（Markdown）。d 各欄可缺；缺的行不印。
export function companyPageText(d = {}) {
  const s = stripPrivate, out = [`# 公司資料（${ymd(d.today) || '日期不明'}）`, '', COMPANY_PAGE_INTRO, ''];
  const row = (label, v) => { const t = s(v); if (t) out.push(`- ${label}：${t}`); };
  out.push('## 公司', '');
  row('名稱', d.name); row('一句話', d.oneLiner); row('產品或服務的要求與特色', d.feature);
  out.push('', '## 目標及進度', '');
  const g = d.goal || {};
  row('目前目標', g.text);
  if (g.endsOn) row('目標期限', ymd(g.endsOn));
  row('怎樣才算有進展', d.progress);
  if (d.check && (one(d.check.text) || d.check.due)) row('下一個檢查期', [s(d.check.text), d.check.due ? '檢查日：' + ymd(d.check.due) : ''].filter(Boolean).join('（') + (one(d.check.text) && d.check.due ? '）' : ''));
  const ms = (Array.isArray(d.milestones) ? d.milestones : []).filter(m => m && one(m.name));
  if (ms.length) {
    out.push('- 里程碑：');
    ms.forEach((m, i) => out.push(`  ${i + 1}. ${s(m.name)}：${[m.done ? '已完成' : m.notStarted ? '未開始' : '', m.target ? '目標日 ' + ymd(m.target) : '目標日未定'].filter(Boolean).join('，')}`));
  }
  const na = d.nextAction || {};
  if (one(na.text)) row('下一個對外動作', s(na.text) + (na.date ? `（${na.overdue ? '原定 ' + ymd(na.date) + '，已過' : ymd(na.date)}）` : ''));
  row('負責', d.owner);
  const cells = (Array.isArray(d.canvas && d.canvas.cells) ? d.canvas.cells : []).filter(c => c && s(c[1]));
  if (cells.length) {
    out.push('', `## 生意模式${d.canvas.confirmedOn ? '（' + ymd(d.canvas.confirmedOn) + '確認）' : ''}`, '');
    for (const [label, text] of cells) row(label, text);
  }
  const decided = (Array.isArray(d.decided) ? d.decided : []).filter(x => x && s(x.label) && s(x.value));
  if (decided.length) { out.push('', '## 已定的事', ''); for (const x of decided) row(x.label, x.value); }
  const open = (Array.isArray(d.undecided) ? d.undecided : []).map(s).filter(Boolean);
  out.push('', '## 未定，要問我', '');
  if (open.length) for (const t of open) out.push('- ' + t); else out.push('- （公司概覽沒有列出未定的事）');
  // 嚴重缺陷 K-08：創辦人在待決事項答過、未必已寫回公司概覽的題目；上面列作未定的事，這裏已有答案便以答案為準
  const asked = (Array.isArray(d.answered) ? d.answered : []).filter(x => x && s(x.ask) && s(x.value));
  if (asked.length) {
    out.push('', '## 已在待決事項答過（未必已寫入公司概覽）', '');
    for (const x of asked) out.push(`- ${s(x.ask)}：${s(x.value)}${ymd(x.at) ? '（' + ymd(x.at) + '）' : ''}`);
  }
  const as = (Array.isArray(d.assumptions) ? d.assumptions : []).filter(a => a && s(a.text));
  if (as.length) { out.push('', '## 尚待驗證的假設', ''); for (const a of as) out.push(`- ${s(a.text)}${a.grade ? '（' + s(a.grade) + '）' : ''}`); }
  return out.join('\n') + '\n';
}

// 讀現行資料（伺服器及 `ask.mjs --brief` 共用）。公司概覽未確認或確認不屬現行這一頁：回 null（頁面不出按鍵，--brief 不印這一段）
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const pad = n => String(n).padStart(2, '0');
export function companyPageData(DIR, { now = new Date(), proto } = {}) {
  const page = readJSON(path.join(DIR.company, 'page.json'), null), confirmed = readJSON(path.join(DIR.ledger, 'confirmed.json'), null);
  if (!page || !page.company || !confirmed || !overviewIsCurrent(page, confirmed)) return null;
  const snap = confirmedSnapshot(confirmed, page), values = (snap && snap.values) || {};
  const state = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  let ds = {}; try { ds = dashboardState(DIR, { now }) || {}; } catch { }
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const q = (ds.goals && ds.goals.quarter) || {}, na = ds.nextAction || {};
  const glance = (page.glance && Array.isArray(page.glance.rows)) ? page.glance.rows : [];
  const rowOf = id => glance.find(r => r && r.id === id) || null;
  const val = id => (id && id in values ? values[id] : '');
  // 嚴重缺陷 G4-01：格式只要求編號唯一，按用途（plan）找欄再用它的實際編號取值；沒有 plan 的舊資料才用範例編號
  // 只有整頁都沒有 plan 的舊資料才回退範例編號，免得取到里程碑內同編號的欄（Gemini 審閱）
  const opening = openingFields(page), legacy = !Object.keys(opening).length;
  const fieldOf = (plan, sample) => opening[plan] || (legacy ? rowOf(sample) : null), idOf = (plan, sample) => (fieldOf(plan, sample) || {}).id || '';
  const g1 = fieldOf('G1', 'g1'), g2 = fieldOf('G2', 'g2');
  const milestones = (Array.isArray(ds.milestones) ? ds.milestones : []).filter(m => m && m.pathStatus !== 'retired' && !m.archivedAt)
    .map(m => ({ name: m.short || m.title, target: /^\d{4}-\d{2}-\d{2}/.test(String(m.targetDate || '')) ? m.targetDate : '', done: m.state === 'done', notStarted: m.state === 'not_started' }));
  // 「待你補充」一類佔位字＝未定；寫回了「不知道／稍後提供」「未定」一類答案亦是未定（顧問 12-03 12:2x 補核：isPlaceholder 不認這兩種，之前會錯放入「已定的事」），附原答
  const decided = [], undecided = [];
  for (const it of currentCompanyView(page, confirmed, { ...state, company: ds.company || state.company }).infoList) {
    const v = one(it.value), label = it.title;
    if (it.status === 'decided') decided.push({ label, value: v });
    else if (v && unknownAnswer(v)) undecided.push(`${label}（創辦人答：${v}）`);
    else undecided.push(label);
  }
  let canvas = null;
  try {
    const c = readCanvas(DIR, proto ? { proto } : {});
    if (c.confirmed && c.view) {
      const labels = { value: '價值', customer: '客戶', problem: '對方的問題', alternatives: '現有替代方案', channel: '渠道', relationship: '客戶關係', revenue: '收入', cost: '成本', activities: '關鍵活動', resources: '關鍵資源', partners: '關鍵伙伴' };
      const cells = Object.entries(labels).map(([key, label]) => { const cell = key === 'problem' || key === 'alternatives' ? c.view.cells.customer?.sub?.[key] || c.view.cells[key] : c.view.cells[key]; return [label, cell && cell.text]; });
      canvas = { confirmedOn: String(confirmed.confirmedAt || '').slice(0, 10), cells };
    }
  } catch { }
  // 嚴重缺陷 K-08：公司概覽首次確認後，創辦人在一般問題包及深化題答過的題目（不限項數）；不收確認單、提議題、已關閉的題及「不知道／稍後提供」
  const since = String(confirmed.firstConfirmedAt || confirmed.confirmedAt || ''), answered = [];
  try {
    for (const f of fs.readdirSync(DIR.asks).filter(n => n.endsWith('.json'))) {
      const p = readJSON(path.join(DIR.asks, f), null);
      if (!p || !Array.isArray(p.questions) || p.sheet || !['general', 'depth'].includes(SCHEMA.packTypeOf(p))) continue;
      const ans = ((readJSON(path.join(DIR.answers, p.id + '.json'), null) || {}).answers) || {};
      for (const q of p.questions) {
        const a = q && !q.closed && !q.proposal && !q.propose ? ans[q.id] : null;
        const v = a ? one(Array.isArray(a.value) ? a.value.join('、') : a.value) : '';
        if (!v || NAMES.isPlaceholder(v) || unknownAnswer(v) || (since && String(a.at || '') < since)) continue;
        answered.push({ ask: q.ask, value: v, at: String(a.at || '') });
      }
    }
  } catch { }
  answered.sort((x, y) => x.at.localeCompare(y.at));
  const assumptions = (((state.company || {}).assumptions) || []).filter(a => a && a.status !== 'dropped' && isUnverified(NAMES.evKey(a.grade || 'guess')))
    .map(a => ({ text: a.text, grade: NAMES.evName(a.grade || 'guess') }));
  return {
    today, name: page.company.name, oneLiner: oneLinerOf(page, (ds && ds.company) ? { company: ds.company } : state), feature: val(idOf('G9', 'g9')),
    goal: { text: q.text || val(idOf('G1', 'g1')), endsOn: q.endsOn || val(g1 && g1.due && g1.due.id ? g1.due.id : 'g1-due') }, progress: val(idOf('G3', 'g3')),
    check: g2 ? { text: val(g2.id), due: g2.due && g2.due.id ? val(g2.due.id) : '' } : null,
    milestones, nextAction: na.text && !na.missing && !na.cancelledAt ? { text: na.text, date: na.date || '', overdue: !!(na.date && na.date < today) } : null,
    owner: val(idOf('G6', 'g6')), canvas, decided, undecided, answered, assumptions
  };
}
export function companyPage(DIR, opts = {}) { const d = companyPageData(DIR, opts); return d ? companyPageText(d) : ''; }
