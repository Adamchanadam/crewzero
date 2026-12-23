// 程式逐項核對（創辦人 2026-12-01 17:xx：不靠 AI 自律）：成品內每個金額、百分比、日期，要在公司紀錄、研究結果、來源清單或創辦人原話找得到。
// 推算（同一行有算式或「Zero 估計」）及 Zero 的建議（同一行有「建議」）不在此列；這些由硬缺陷核對及評審判斷。只放純函數，不讀寫檔。
const MONEY = /(?:HK\$|US\$|NT\$|RMB|[$€£¥￥]|港幣|港元|美元)\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:元|港元|美元)/g;
const PCT = /\d+(?:\.\d+)?\s?%/g;
const DATE = /(?:(\d{4})\s?年\s?)?(\d{1,2})\s?月\s?(\d{1,2})\s?日|(\d{4})-(\d{2})-(\d{2})/g;
const SKIP_LINE = /Zero\s?估計|[=＝×÷]|建議/;
const num = s => String(s).replace(/[^\d.]/g, '').replace(/^0+(?=\d)/, '');
const dayKey = (m, d) => `${Number(m)}-${Number(d)}`;
// 句子有沒有金額或百分比（與上面逐項核對同一套認法）。
export const hasFigure = s => { const t = String(s == null ? '' : s); return new RegExp(MONEY.source).test(t) || new RegExp(PCT.source).test(t); };
// J2 G1：句子有沒有月加日的日期（與逐項核對同一套認法；「12 月」「兩星期內」不算，程式無從追相對期限）
export const hasDate = s => new RegExp(DATE.source).test(String(s == null ? '' : s));
// J2 G1：拿走〔核對：…〕標示（退回後上一版放入 previous-N.md 前，免 Zero 照抄標示，令再核對不再加標示、改正被拒）
export const stripMarks = s => String(s == null ? '' : s).replace(/ ?〔核對：[^〕]*〕/g, '');

// 來源文字內所有數值及日期（月-日）
export function corpusIndex(texts) {
  const all = (Array.isArray(texts) ? texts : [texts]).map(t => typeof t === 'string' ? t : JSON.stringify(t || '')).join('\n');
  const nums = new Set((all.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(num).filter(Boolean));
  const days = new Set();
  for (const m of all.matchAll(DATE)) days.add(m[2] ? dayKey(m[2], m[3]) : dayKey(m[5], m[6]));
  return { nums, days };
}
// 成品內找不到來源的金額、百分比、日期：回 [{ line, token, kind }]
export function untraced(text, index) {
  const out = [], all = String(text || '').split(/\r?\n/);
  // 同一份成品內 Zero 已在某行標明「建議」或「Zero 估計」的數值及日期，其他行再提到亦當有出處（第七輪：建議日期在別行被誤報三次）
  const own = corpusIndex(all.filter(l => SKIP_LINE.test(l)).join('\n'));
  index = { nums: new Set([...index.nums, ...own.nums]), days: new Set([...index.days, ...own.days]) };
  all.forEach((line, i) => {
    if (!line.trim() || SKIP_LINE.test(line) || /^\s*[-*]?\s*(?:https?:\/\/)/.test(line)) return;
    scan(line, i + 1, index, out);
  });
  return out;
}
function scan(text, line, index, out) {
  for (const m of text.matchAll(MONEY)) if (!index.nums.has(num(m[0]))) out.push({ line, token: m[0].trim(), kind: 'money' });
  for (const m of text.matchAll(PCT)) if (!index.nums.has(num(m[0]))) out.push({ line, token: m[0].trim(), kind: 'percent' });
  for (const m of text.matchAll(DATE)) { const k = m[2] ? dayKey(m[2], m[3]) : dayKey(m[5], m[6]); if (!index.days.has(k)) out.push({ line, token: m[0].trim(), kind: 'date' }); }
}
// 研究清單逐句核對（2026-12-02 第十二輪：第十一輪郵費數字因同一行末有「Zero 估計」被整行略過）。
// rows：[{ line, text, skip }]；text 不含外殼加的出處括號；skip 是整項略過（估計、未能核實、要創辦人定的項目）。
// 只略過標明 Zero 估計、有算式或建議的句子；其他句子只可借用這些被略過句子內的數字（不可借用同一行其他句子的）。index 不可含研究結果本身。
const SENT = /(?<=[。；;！？!?])/;
export function untracedResearch(rows, index) {
  const list = Array.isArray(rows) ? rows : [], skipped = [];
  for (const r of list) if (r && !r.skip) for (const s of String(r.text || '').split(SENT)) if (SKIP_LINE.test(s)) skipped.push(s);
  const own = corpusIndex(skipped.join('\n'));
  const idx = { nums: new Set([...index.nums, ...own.nums]), days: new Set([...index.days, ...own.days]) }, out = [];
  for (const r of list) if (r && !r.skip) for (const s of String(r.text || '').split(SENT)) if (s.trim() && !SKIP_LINE.test(s)) scan(s, r.line, idx, out);
  return out;
}
// 在有問題的行末加標示（不改原句；同一行只加一次）。marks：[{ line, note }]
export const MARK = '〔核對：';
export function annotate(text, marks) {
  const lines = String(text || '').split(/\r?\n/), by = new Map();
  for (const m of marks || []) if (m && m.line >= 1 && m.line <= lines.length) { const l = by.get(m.line) || []; if (!l.includes(m.note)) l.push(m.note); by.set(m.line, l); }
  for (const [n, notes] of by) if (!lines[n - 1].includes(MARK)) lines[n - 1] += ' ' + notes.map(x => MARK + x + '〕').join(' ');
  return lines.join('\n');
}
// 改一次（創辦人 2026-12-01 19:5x 揀 A）：Zero 只交被標出的行的新寫法（out/fixes.json：[{ file, line, text }]，text 空即刪去該句）。
// 外殼只套用在被標出的行，其餘行一字不動；行數不變（刪去的行留空），餘下標示照原行號。回 { text, fixed: [行號] }
// noDelete：被標「用錯條件」的行（2026-12-03 顧問根修）要重算或補回條件，不可整句刪去了事（刪了數字便消失，頂部及決定題仍引用它）
export function applyFixes(text, fixes, flagged, noDelete = []) {
  const lines = String(text || '').split(/\r?\n/), allow = new Set(flagged || []), keep = new Set(noDelete || []), fixed = [];
  for (const f of Array.isArray(fixes) ? fixes : []) {
    const n = Number(f && f.line);
    if (!allow.has(n) || fixed.includes(n) || typeof (f && f.text) !== 'string' || /\r|\n/.test(f.text) || f.text.includes(MARK)) continue;
    if (keep.has(n) && !f.text.trim()) continue;
    lines[n - 1] = f.text; fixed.push(n);
  }
  return { text: lines.join('\n'), fixed };
}
// 核對結果怎樣寫（2026-12-04 簡報鏈重設計第一級第 1 項，創辦人「唔可以將已知嘅問題隱藏或者忽略」）：
// 改正後沒有再核對，不可寫「沒有餘下的硬缺陷」，verdict 用 fixed（交付卡不標已校對）。回 { verdict, line }
export function qaSummary({ issues = 0, aiDone = false, fixed = 0, rechecked = false, unjudged = 0, minor = 0, total = 0 } = {}) {
  const fixedTxt = fixed ? `已改正 ${fixed} 句；` : '';
  // 逐行核對（第一級第 3 項）：有內容而沒有判定的行、第二級（次要）問題照實附在句末
  const tail = (unjudged ? `；${unjudged} 行未有判定` : '') + (minor ? `；另有 ${minor} 處次要問題（出處標籤或背景資料）` : '');
  if (issues > 0) return { verdict: 'flagged', line: `核對：${fixedTxt}仍有 ${issues} 處要你先確認（已在原文標示）${tail}` };
  if (!aiDone) return { verdict: 'none', line: '' };
  // 未判定的行超過一成（至少 3 行）：核對未完成，不可算已校對（獨立審閱：AI 交回的行號全部對不上時仍會標已校對）
  if (unjudged >= 3 && unjudged > total * 0.1) return { verdict: 'partial', line: `核對未完成：${fixedTxt}${unjudged} 行未有判定${minor ? `；另有 ${minor} 處次要問題（出處標籤或背景資料）` : ''}` };
  if (fixed && !rechecked) return { verdict: 'fixed', line: `核對：找到的 ${fixed} 句已改正；改正後未再核對${tail}` };
  return { verdict: 'pass', line: `核對：${fixedTxt}${fixed ? '改過的句子再核對' : ''}沒有找到硬缺陷${tail}` };
}
// 逐行核對交回（out/factcheck.json { lines: [{ file: 'draft-k.md', line, verdict: ok|na|problem, type, level, why }] }）轉成各檔的標示（2026-12-04 第一級第 3 項）。
// 只收第一級而類型合規、行號在範圍內的作標示（之後交改正）；第二級另計 minor；有內容（非空、非標題）而沒有判定的行數計 unjudged。
// 回 { marks: [每檔標示陣列], minor: [{ file, line, type, why }], unjudged, total }；交回的是舊格式（issues）即回 null，由呼叫處照舊處理
// 寬容：空項略過；檔名 draft-k.md 或 lines-k.md；行號可寫「L12」；判 problem 而類型不合的當未判定（不靜默丟走）
export function linesProblems(raw, arts) {
  if (!raw || !Array.isArray(raw.lines)) return null;
  const list = Array.isArray(arts) ? arts : [], marks = list.map(() => []), minor = [], judged = list.map(() => new Set());
  for (const r of raw.lines) {
    if (!r || typeof r !== 'object') continue;
    const m = /^(?:draft|lines)-(\d+)\.md$/.exec(String(r.file || 'draft-1.md').trim()), k = m ? Number(m[1]) - 1 : -1, a = list[k];
    if (!a) continue;
    const n = Number(String(r.line == null ? '' : r.line).replace(/^\s*L/i, '')), lines = String(a.text || '').split(/\r?\n/);
    if (!Number.isInteger(n) || n < 1 || n > lines.length) continue;
    if (!['ok', 'na', 'problem'].includes(r.verdict) || (r.verdict === 'problem' && !DEFECT_TYPES[r.type])) continue;
    judged[k].add(n);
    if (r.verdict !== 'problem') continue;
    const why = String(r.why || '').slice(0, 80);
    if (Number(r.level) === 2) { minor.push({ file: a.file, line: n, type: r.type, why }); continue; }
    if (!marks[k].some(m => m.line === n)) marks[k].push({ line: n, note: DEFECT_TYPES[r.type] + (why ? '（' + why + '）' : ''), type: r.type });
  }
  let unjudged = 0, total = 0;
  // 表格分隔線（只有 |、-、:、空白）沒有文字，不算要判的行（2026-12-11 另核對量度第一輪：AI 跳過分隔線即令整份算未完成）
  list.forEach((a, k) => String(a.text || '').split(/\r?\n/).forEach((l, i) => { if (l.trim() && !/^\s*#/.test(l) && !/^[\s|:-]+$/.test(l)) { total++; if (!judged[k].has(i + 1)) unjudged++; } }));
  return { marks, minor, unjudged, total };
}
// AI 核對交回的問題：只收原句逐字見於成品的（定位到行），類型只限五種硬缺陷（condition 用錯條件：2026-12-03 顧問根修，每日工作評審三次不過）
export const DEFECT_TYPES = { invented: '紀錄及來源都找不到，請先確認', mislabel: '出處標錯，請按實際來源看', offTopic: '未回答這件工作，請留意', stale: '用了已被取代的舊資料', condition: '條件或情境用錯，請按原文重算或補回條件' };
export function locateIssues(text, issues) {
  const lines = String(text || '').split(/\r?\n/), out = [];
  for (const it of Array.isArray(issues) ? issues.slice(0, 20) : []) {
    const q = String((it && it.quote) || '').trim(), type = it && it.type;
    if (!q || q.length < 4 || !DEFECT_TYPES[type]) continue;
    const i = lines.findIndex(l => l.includes(q));
    if (i >= 0) out.push({ line: i + 1, note: DEFECT_TYPES[type] + (it.why ? '（' + String(it.why).slice(0, 60) + '）' : ''), type });
  }
  return out;
}
