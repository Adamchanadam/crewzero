// 紅藍對打「事實由程式供給」（創辦人 2026-12-15 揀 A；做法 evidence/J4/對打精簡-做法.md）：純函數，不讀寫檔、不連外。
// 防止（dev/rules/coding.md 專案附錄第 4 條）：Zero 讀漏網頁條件、自己推算日期出錯。網頁由 link-check.mjs readPage 讀。
// 一、htmlToText：網頁轉成保留標題（#）、段落及表格列的文字，交 Zero 直接讀，亦作對原句之用。
// 二、findQuote：在原頁文字找 Zero 抄的一句；找到即由原頁取出整段及所屬標題（條件通常同段），不用 Zero 的抄本。
// 三、dateTable：由公司紀錄的期限算出各個日子，Zero 引用，不自行推算。

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', deg: '°', pound: '£', euro: '€', yen: '¥', times: '×' };
const cp = n => { try { return String.fromCodePoint(n); } catch { return ''; } };
const decode = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => cp(Number(d))).replace(/&([a-z]+);/gi, (m, k) => ENT[k.toLowerCase()] ?? ' ');
const BLOCK = 'p|div|section|article|main|ul|ol|li|table|thead|tbody|blockquote|figure|figcaption|dl|dt|dd|pre|br|hr';
// 拿走註解及不是正文的整段。由頭到尾只掃一次（不用會回溯的寫法：外來網頁可以有大量未關閉的標籤，同步執行會卡住外殼）；
// 沒有關閉的 script、style、註解等，其後全部不是正文
function dropBlocks(s) {
  const low = s.toLowerCase(), open = /<!--|<(script|style|noscript|svg|template|iframe|nav|footer|button|select|head)\b/g, gone = new Set(); let out = '', at = 0, m;
  while ((m = open.exec(low))) {
    const tag = m[1], end = tag ? '</' + tag : '-->'; if (gone.has(end)) continue;
    const k = low.indexOf(end, open.lastIndex);
    if (k < 0) { if (!tag || ['script', 'style', 'noscript', 'svg', 'template', 'iframe'].includes(tag)) return out + s.slice(at, m.index); gone.add(end); continue; }
    const g = tag ? low.indexOf('>', k) : k + 2;
    out += s.slice(at, m.index) + ' '; if (g < 0) return out; at = open.lastIndex = g + 1;
  }
  return out + s.slice(at);
}
export function htmlToText(html) {
  return decode(dropBlocks(String(html || ''))
    .replace(/<h([1-6])\b[^<>]*>/gi, (_, n) => '\n' + '#'.repeat(Number(n)) + ' ').replace(/<\/h[1-6]\s*>/gi, '\n')
    .replace(/<tr\b[^<>]*>/gi, '\n').replace(/<\/tr\s*>/gi, '\n').replace(/<\/t[dh]\s*>/gi, ' | ')
    .replace(new RegExp('<\\/?(?:' + BLOCK + ')\\b[^<>]*>', 'gi'), '\n')
    .replace(/<[^<>]+>/g, ' '))
    .replace(/[^\S\n]+/g, ' ').split('\n').map(l => { l = l.trim(); let e = l.length; while (e > 0 && (l[e - 1] === '|' || l[e - 1] === ' ')) e--; return l.slice(0, e); }).filter(l => l && !/^[#|\s]+$/.test(l)).join('\n');
}

// 對字：全形半形、大小寫、引號、橫線及空白的差異不計；字、數目及次序要相同
const DROP = /[\s\u200b-\u200d\ufeff'"`‘’“”「」『』]/, DASH = /[\u2010-\u2015\u2212]/;
function flat(s) { let out = ''; const at = []; [...String(s || '')].forEach((ch, i) => { for (const c of ch.normalize('NFKC').toLowerCase()) if (!DROP.test(c)) { out += DASH.test(c) ? '-' : c; at.push(i); } }); return { out, at }; }
const MIN_QUOTE = 8, MAX_PASSAGE = 600;
// 引句頭尾是字母或數字時，原頁相鄰那個字不可是同一個字或數的一部分（「5%」不可對到「35%」，「3」不可對到「3.5」）
const WORD = /[a-z0-9]/i;
function whole(chars, from, to) {
  const a = chars[from], b = chars[to], p = chars[from - 1] || '', n = chars[to + 1] || '';
  return !(WORD.test(a) && WORD.test(p)) && !(/\d/.test(a) && /[.,]/.test(p) && /\d/.test(chars[from - 2] || '')) && !(WORD.test(b) && WORD.test(n)) && !(/\d/.test(b) && /[.,]/.test(n) && /\d/.test(chars[to + 2] || ''));
}
// 回 { heading, quote, passage } 或 null；quote 是原頁那一句，不是 Zero 的抄本。一段過長只取原句前後一截；表格列交回整個表（同一標題下相連的列）
export function findQuote(text, quote) {
  const q = flat(quote).out.replace(/[.。!！?？]+$/, '');
  if (q.length < MIN_QUOTE) return null;
  const lines = String(text || '').split('\n'); let heading = '';
  for (let i = 0; i < lines.length; i++) {
    const h = /^#{1,6} (.*)$/.exec(lines[i]); if (h) heading = h[1];
    const f = flat(lines[i]), chars = [...lines[i]]; let k = f.out.indexOf(q);
    while (k >= 0 && !whole(chars, f.at[k], f.at[k + q.length - 1])) k = f.out.indexOf(q, k + 1);
    if (k < 0) continue;
    const from = f.at[k], to = f.at[k + q.length - 1], hit = chars.slice(from, to + 1).join('');
    if (lines[i].includes(' | ')) {
      let a = i, b = i; const size = () => lines.slice(a, b + 1).join('\n').length;
      for (let grew = true; grew;) { grew = false; if (a > 0 && lines[a - 1].includes(' | ') && size() + lines[a - 1].length < MAX_PASSAGE) { a--; grew = true; } if (b < lines.length - 1 && lines[b + 1].includes(' | ') && size() + lines[b + 1].length < MAX_PASSAGE) { b++; grew = true; } }
      return { heading, quote: hit, passage: lines.slice(a, b + 1).join('\n') };
    }
    if (chars.length <= MAX_PASSAGE) return { heading, quote: hit, passage: lines[i] };
    const pad = Math.max(60, Math.floor((MAX_PASSAGE - (to - from)) / 2)), a = Math.max(0, from - pad), b = Math.min(chars.length, to + pad);
    return { heading, quote: hit, passage: (a ? '…' : '') + chars.slice(a, b).join('') + (b < chars.length ? '…' : '') };
  }
  return null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/, utc = d => Date.parse(d + 'T00:00:00Z'), iso = ms => new Date(ms).toISOString().slice(0, 10);
export const isDate = d => DAY.test(String(d || '')) && iso(utc(d)) === d;
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const addDays = (d, n) => iso(utc(d) + n * 864e5);
// 加減月份：該月沒有這一日就取月尾
export function addMonths(d, n) { const [y, m, day] = d.split('-').map(Number), k = y * 12 + m - 1 + n, yy = Math.floor(k / 12), mm = k - yy * 12; return iso(Date.UTC(yy, mm, Math.min(day, new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate()))); }
// deadlines：[{ label, date }]，由呼叫者由公司紀錄取（run.mjs）；沒有有效日期的不列
export function dateTable({ today, deadlines = [] }) {
  const list = deadlines.filter(d => d && isDate(d.date)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const gap = d => { const n = daysBetween(today, d); return n < 0 ? `已過 ${-n} 日` : n === 0 ? '今日' : `還有 ${n} 日${n >= 14 ? `（${Math.floor(n / 7)} 星期${n % 7 ? `零 ${n % 7} 日` : ''}）` : ''}`; };
  const L = ['# 日期表（程式按公司紀錄計）', '', `今日：${today}`, '', '日數及時間夠不夠，一律引用本表，不自行推算。本表只列已確認公司概覽內寫有日期、而仍未完成的期限；沒有列出的寫「未定」。', ''];
  if (!list.length) L.push('已確認公司概覽沒有未完成而寫有日期的期限。');
  else {
    L.push('## 各個期限', '', '「早一個月」即：一件事要相隔一個月發生兩次而第二次不遲過期限，第一次最遲是這日。', '', '| 期限 | 日期 | 距今日 | 早一星期 | 早兩星期 | 早一個月 | 早兩個月 | 早三個月 |', '|---|---|---|---|---|---|---|---|');
    for (const d of list) L.push(`| ${d.label} | ${d.date} | ${gap(d.date)} | ${addDays(d.date, -7)} | ${addDays(d.date, -14)} | ${addMonths(d.date, -1)} | ${addMonths(d.date, -2)} | ${addMonths(d.date, -3)} |`);
    if (list.length > 1) { L.push('', '## 期限之間', ''); list.forEach((a, i) => list.slice(i + 1).forEach(b => L.push(`- 「${a.label}」${a.date} 至「${b.label}」${b.date}：相隔 ${daysBetween(a.date, b.date)} 日`))); }
  }
  L.push('', '## 由今日往後', '', '| 一星期 | 兩星期 | 三星期 | 四星期 | 一個月 | 兩個月 | 三個月 | 六個月 |', '|---|---|---|---|---|---|---|---|', '| ' + [addDays(today, 7), addDays(today, 14), addDays(today, 21), addDays(today, 28), addMonths(today, 1), addMonths(today, 2), addMonths(today, 3), addMonths(today, 6)].join(' | ') + ' |');
  return L.join('\n') + '\n';
}
