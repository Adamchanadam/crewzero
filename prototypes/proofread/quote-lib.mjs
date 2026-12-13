// J1 單元 16（規則 R5、已批第 13 項）：確認單每一行的逐字出處及「共 N 句、已對應 M 句」（唯一定義處）。純函數，不讀檔。
// 外殼（run.mjs checkEvent 核對引句、finishEvent 算覆蓋率）及之後的畫面同用。
import { isPageLine } from './transcript-lib.mjs';

const COMMENT_LINE = /^\s*<!--.*-->\s*$/u;
const squash = s => String(s || '').replace(/\s+/g, '');

// 原文：創辦人原話（「（沒有補充）」不算）及附件文字版；文字版剔走頁碼行及檔頭註解行（頁碼行規則與逐字稿同一條）
export function sourceTexts(said, fileTexts = []) {
  const clean = t => String(t || '').split(/\r?\n/).filter(line => !isPageLine(line) && !COMMENT_LINE.test(line)).join('\n');
  const s = String(said || '').trim();
  return [...(s && s !== '（沒有補充）' ? [s] : []), ...(Array.isArray(fileTexts) ? fileTexts : []).map(clean).filter(t => t.trim())];
}
// 逐字：引句是原文的一段。與收據引句（run.mjs checkEvent money quote）同一取向，只多容許空白及換行不同（PDF 文字版會在行尾斷行）
export function quoteFound(quote, sources) {
  const q = String(quote || '').trim();
  if (!q) return false;
  const k = squash(q);
  return (Array.isArray(sources) ? sources : []).some(t => String(t).includes(q) || squash(t).includes(k));
}
// 切句：句號、感嘆號、問號、分號及換行；文字及數字少於 2 個的不計（例如表格分隔線「|---|---|」只有符號；只有日期、金額或編號的行照計）
const WORD = /[\p{L}\p{N}]/gu;
export function sentencesOf(sources) {
  return (Array.isArray(sources) ? sources : []).flatMap(t => String(t).split(/[。！？!?；;\n]+/)).map(s => s.trim()).filter(s => (s.match(WORD) || []).length >= 2);
}
// 沒有文字版的附件（相片等，或轉文字失敗）及 PDF 未能讀出的頁：引句無從對照，覆蓋率亦不包括。rows：run.mjs attachmentRows 的行（name、textName、unreadPages）
export function uncheckedFiles(rows) {
  return (Array.isArray(rows) ? rows : []).flatMap(r => {
    if (!r || typeof r.name !== 'string' || !r.name) return [];
    if (!r.textName && !/\.(md|txt|csv)$/i.test(r.name)) return [{ name: r.name }];
    return Array.isArray(r.unreadPages) && r.unreadPages.length ? [{ name: r.name, pages: r.unreadPages.slice(0, 50) }] : [];
  }).slice(0, 20);
}
// 覆蓋率：某一行的引句在這句之內，或這句在引句之內（去掉空白比對），這句就算已對應。未對應的原句只作顯示，不會寫入任何紀錄
// 只計對得上原文的引句（虛構的長引句不可因包含一句短原句而令它算作已對應）
export function coverageOf(sources, quotes, { max = 200 } = {}) {
  const qs = (Array.isArray(quotes) ? quotes : []).filter(q => quoteFound(q, sources)).map(squash).filter(Boolean);
  const all = sentencesOf(sources);
  const unmatched = all.filter(s => { const k = squash(s); return !qs.some(q => k.includes(q) || q.includes(k)); });
  return { total: all.length, matched: all.length - unmatched.length, unmatched: unmatched.slice(0, max).map(s => s.slice(0, 200)), ...(unmatched.length > max ? { unmatchedMore: unmatched.length - max } : {}) };
}
