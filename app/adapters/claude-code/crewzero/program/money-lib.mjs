// 業績資料的純計算、合併及匯入重複判斷；不讀寫檔案。
import crypto from 'node:crypto';
import { isActorId } from './item-ops.mjs';

export const MAX_CENTS = 100000000000;
export const CATEGORIES = Object.freeze({
  in: Object.freeze(['sales', 'service', 'deposit', 'grant', 'funding', 'otherIn']),
  out: Object.freeze(['goods', 'people', 'rent', 'marketing', 'tools', 'shipping', 'professional', 'otherOut'])
});
const UNATTRIBUTED = '未註明對方';
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj || {}, key);
const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
const validDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
const dateNumber = value => validDate(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
const validTimestamp = value => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
  validDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
const asArray = value => Array.isArray(value) ? value : [];
const clone = value => JSON.parse(JSON.stringify(value));

// 金額文字前的幣別字頭（HK$、US$、NT$、RMB 或三個字母代號）；沒有字頭回空字串。
const PREFIX_CURRENCY = { 'HK$': 'HKD', 'US$': 'USD', 'NT$': 'TWD', 'RMB': 'CNY' };
export function prefixCurrencyOf(value) {
  const m = /^(HK\$|US\$|NT\$|RMB|[A-Z]{3})/i.exec(String(value ?? '').trim());
  if (!m) return '';
  const p = m[1].toUpperCase();
  return PREFIX_CURRENCY[p] || p;
}
// 將常見金額文字轉成整數分；格式不符、零、負數或超過上限時回傳 null。
// 給了帳本幣別 currency 時，字頭寫了另一種幣別即回 null（嚴重缺陷 G1-15：USD 100 曾被靜靜記成港幣 100 元）。
export function toCents(value, currency = '') {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 && value <= MAX_CENTS ? value : null;
  const prefix = prefixCurrencyOf(value);
  if (prefix && currency && prefix !== String(currency).trim().toUpperCase()) return null;
  let text = String(value ?? '').trim().replace(/^(?:HK\$|US\$|NT\$|RMB\s*|[A-Z]{3}\s*)/i, '').replace(/,/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, decimal = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number((decimal + '00').slice(0, 2));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= MAX_CENTS ? cents : null;
}


// 核對 AI 從收據提出的一項入帳建議；只整理輸入，不讀寫檔案。
// 原話逐字寫明這一日（YYYY-MM-DD、YYYY/M/D、「M 月 D 日」、「YYYY 年 M 月 D 日」；「7/12」一類有歧義，不認）
// J6 單元 F（需求 H03；Fable 根因檢查 2026-12-13）：只貼收據文字時，四樣要「寫明在原話」。先統一寫法（全形轉半形、換行統一），
// 金額只認「貨幣標記連一個完整數字」整件，標記有方向；日期認常見寫法，沒有年份只認交入那一年；對方及付款方式不分大小寫、空白。
const textNorm = text => String(text || '').replace(/，/g, '、').replace(/\r\n?|[\u2028\u2029]/g, '\n').normalize('NFKC');
const looseNorm = text => textNorm(text).toLowerCase().replace(/[ \t　]+/g, ' ').trim();
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
// 原話寫明的日子：[年 或 null, 月, 日]。有年份：YYYY-M-D、YYYY/M/D、YYYY.M.D、YYYY 年 M 月 D 日（日／號）、D/M/YYYY、D-M-YYYY（香港寫法）、
// 「13 Dec 2026」「Dec 13, 2026」；沒有年份：「M 月 D 日／號」。「7/12」一類沒有年份的斜線寫法有歧義，不認。
const monthOf = mo => MONTHS[mo.slice(0, 4).toLowerCase()] || MONTHS[mo.slice(0, 3).toLowerCase()];
const DATE_RULES = [
  [/(?<!\d)(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日號号]/g, g => [g[1], g[2], g[3]]],
  [/(?<!\d)(\d{4})([-\/.])(\d{1,2})\2(\d{1,2})(?![\d.]\d|\d)/g, g => [g[1], g[3], g[4]]],
  [/(?<!\d)(\d{1,2})([-\/])(\d{1,2})\2(\d{4})(?!\d)/g, g => [g[4], g[3], g[1]]],
  [new RegExp('(?<![\\d\\w])(\\d{1,2})\\s+' + MON_RE + '\\.?,?\\s+(\\d{4})(?!\\d)', 'gi'), g => [g[3], monthOf(g[2]), g[1]]],
  [new RegExp('(?<![A-Za-z])' + MON_RE + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})(?!\\d)', 'gi'), g => [g[3], monthOf(g[1]), g[2]]],
  [/(?<!\d)(\d{1,2})\s*月\s*(\d{1,2})\s*[日號号]/g, g => [null, g[1], g[2]]]
];
const TIME_RE = /(?<!\d)\d{1,2}:\d{2}(?::\d{2})?(?!\d)/g;
function datesInText(text) {
  let src = textNorm(text); const out = [];
  for (const [re, pick] of DATE_RULES) src = src.replace(re, (...g) => { const [y, m, d] = pick(g); out.push([y == null ? null : Number(y), Number(m), Number(d)]); return ' '; });
  return out;
}
// 遮去日期及時間（換成同長度的空格），免得其中的數字被當作金額或搶走旁邊的貨幣標記
function maskDatesTimes(src) {
  const blank = m => ' '.repeat(m.length);
  for (const [re] of DATE_RULES) src = src.replace(re, blank);
  return src.replace(TIME_RE, blank);
}
// day 是否寫明在原話。沒有年份的寫法只認交入那一年（refDay 的年份；交入月份早於該月日時，亦認上一年，例如一月貼上年十二月的收據）。
export function dayInText(day, text, refDay = '') {
  if (!validDate(day)) return false;
  const [y, m, d] = String(day).split('-').map(Number);
  const ref = validDate(refDay) ? String(refDay).split('-').map(Number) : null;
  return datesInText(text).some(([ty, tm, td]) => tm === m && td === d && (ty != null ? ty === y : !!ref && (y === ref[0] || (y === ref[0] - 1 && (m > ref[1] || (m === ref[1] && d > ref[2]))))));
}
// 金額：只認「貨幣標記連一個完整數字」整件。標記方向：「元／蚊」只跟前面的數；「$」類符號只跟後面的數；幣別代號及中文幣名可在前或後，
// 中文幣名先配慣常的一邊（港幣、人民幣在前；港元、美元在後），那邊沒有數字才配另一邊；代號配較貼近的一邊，兩邊一樣近不認。「USD $300」「$300（美元）」一類疊寫合併，幣別不同即不認。
// 完整數字：後面緊接數字、緊貼的萬／千／百／億／k／m、%、時間或日期分隔符、空格加正好三位數（「1 200」）的，都不當金額（日期及時間已先遮去）。
const MONEY_CODES = ['HKD', 'USD', 'CNY', 'RMB', 'TWD', 'EUR', 'GBP', 'JPY', 'SGD', 'MOP', 'AUD', 'CAD'];
const MONEY_SYMBOLS = [['MOP$', ['MOP']], ['HK$', ['HKD']], ['US$', ['USD']], ['NT$', ['TWD']], ['A$', ['AUD']], ['S$', ['SGD']], ['C$', ['CAD']], ['$', null], ['¥', ['CNY', 'JPY']], ['€', ['EUR']], ['£', ['GBP']]];
const MONEY_WORDS = [['港幣', ['HKD']], ['港币', ['HKD']], ['港元', ['HKD']], ['美元', ['USD']], ['美金', ['USD']], ['人民幣', ['CNY']], ['人民币', ['CNY']], ['新台幣', ['TWD']], ['歐元', ['EUR']], ['英鎊', ['GBP']], ['日圓', ['JPY']], ['日元', ['JPY']], ['澳元', ['AUD']]];
const wordAfterNumber = token => /[元圓]$/.test(token);   // 港元、美元……慣常寫在數字後；港幣、人民幣……慣常寫在數字前
const MONEY_SUFFIX = [['元', null], ['蚊', null]];
const escRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MARK_RE = new RegExp([...MONEY_WORDS, ...MONEY_SUFFIX, ...MONEY_SYMBOLS].map(([t]) => escRe(t)).sort((a, b) => b.length - a.length).join('|') + '|(?<![A-Za-z])(?:' + MONEY_CODES.join('|') + ')(?![A-Za-z])', 'gi');
const NUM_TOKEN = /(?<!\d)(?<!\d[.,])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g;
const numComplete = rest => !/^(?:[.,]?\d|萬|万|千|百|億|亿|[kKmM](?![A-Za-z])|[ \t]*%|:\d|[-\/]\d|[ \t]\d{3}(?!\d))/.test(rest);
function amountsInText(text) {
  const src = maskDatesTimes(textNorm(text)), nums = [];
  for (const m of src.matchAll(NUM_TOKEN)) if (numComplete(src.slice(m.index + m[0].length, m.index + m[0].length + 6)) && toCents(m[0].replace(/,/g, ''))) nums.push({ at: m.index, end: m.index + m[0].length, cents: toCents(m[0].replace(/,/g, '')), marks: [] });
  const marks = [];
  for (const m of src.matchAll(MARK_RE)) {
    let token = m[0], at = m.index, kind, cur;
    const up = token.toUpperCase();
    if (MONEY_CODES.includes(up)) { kind = 'code'; cur = [up === 'RMB' ? 'CNY' : up]; }
    else if (MONEY_SUFFIX.some(([t]) => t === token)) { kind = 'suffix'; cur = null; }
    else if (MONEY_WORDS.some(([t]) => t === token)) { kind = 'word'; cur = MONEY_WORDS.find(([t]) => t === token)[1]; }
    else {
      kind = 'symbol'; cur = (MONEY_SYMBOLS.find(([t]) => t === up) || [, null])[1];
      // 「FPS$300」「Visa$300」：符號前緊貼英文字母時，只當「$」（不限幣別），不當新加坡元等
      if (token.length > 1 && /[A-Za-z]/.test(src[at - 1] || '')) { at += token.length - 1; token = '$'; cur = null; }
    }
    marks.push({ at, end: m.index + m[0].length, kind, cur, token });
  }
  const gapLeft = pos => { let i = pos; while (i > 0 && /[ \t]/.test(src[i - 1])) i--; if (/[(（]/.test(src[i - 1] || '')) { i--; while (i > 0 && /[ \t]/.test(src[i - 1])) i--; } return i; };
  const gapRight = pos => { let i = pos; while (i < src.length && /[ \t]/.test(src[i])) i++; return i; };
  const numEndingAt = pos => nums.find(n => n.end === pos), numStartingAt = pos => nums.find(n => n.at === pos);
  for (const mk of marks) {
    const leftPos = gapLeft(mk.at), left = numEndingAt(leftPos);
    let rightPos = gapRight(mk.end), right = numStartingAt(rightPos);
    // 疊寫：代號或中文幣名後面緊接「$」類符號（「USD $300」「港幣$300」），一併算作那個數字的標記
    if (!right && (mk.kind === 'code' || mk.kind === 'word')) { const sym = marks.find(x => x.kind === 'symbol' && x.at === rightPos); if (sym) right = numStartingAt(gapRight(sym.end)); }
    let target = null;
    if (mk.kind === 'suffix') target = left;
    else if (mk.kind === 'symbol') target = right;
    else if (mk.kind === 'word') target = wordAfterNumber(mk.token) ? (left || right) : (right || left);
    else if (left && right) { const dl = mk.at - left.end, dr = right.at - mk.end; target = dl < dr ? left : dr < dl ? right : null; }
    else target = left || right;
    if (target) target.marks.push(mk.cur);
  }
  const found = [];
  for (const n of nums) {
    if (!n.marks.length) continue;
    let currencies = null, conflict = false;
    for (const cur of n.marks) { if (!cur) continue; if (!currencies) currencies = cur; else { const both = currencies.filter(x => cur.includes(x)); if (!both.length) conflict = true; currencies = both; } }
    if (!conflict) found.push({ cents: n.cents, currencies });
  }
  return found;
}
export const TEXT_MONEY_FIELDS = ['amount', 'date', 'payer', 'method'];
// 創辦人只貼文字、沒有附件的款項：金額、日期、對方、付款方式四樣都要逐字見於原話，才可出入帳行（創辦人 2026-12-01 13:2x 揀 B；仍經確認單）。
// 由外殼逐樣核對，不信 AI 自報；回傳缺哪幾樣（TEXT_MONEY_FIELDS），畫面照列。不從自由文字猜（R5）。
// 付款方式：不分大小寫及空白；常見同義寫法互認（例如 FPS＝轉數快）
const METHOD_SAME = [['fps', '轉數快', '转数快'], ['現金', 'cash', '现金'], ['轉帳', '轉賬', '轉數', 'bank transfer', '转账'], ['支票', 'cheque'], ['信用卡', 'credit card', 'visa', 'mastercard'], ['八達通', 'octopus'], ['支付寶', 'alipay', 'alipayhk'], ['微信支付', 'wechat pay', 'wechatpay'], ['payme']];
function methodSaid(said, method) {
  const text = looseNorm(said), want = looseNorm(method);
  if (text.includes(want)) return true;
  const group = METHOD_SAME.find(list => list.includes(want));
  return !!group && group.some(alt => text.includes(alt));
}
export function textMoneyItem(it, saidText, { refDay = '' } = {}) {
  const item = plain(it) ? it : {}, said = String(saidText || '');
  const errors = [], missing = [];
  const dir = item.dir;
  if (dir !== 'in' && dir !== 'out') errors.push('dir 只可寫 in（收入）或 out（支出）');
  let amountText = typeof item.amount === 'number' && Number.isFinite(item.amount) ? String(item.amount) : typeof item.amount === 'string' ? item.amount.trim() : '';
  const statedCurrency = typeof item.currency === 'string' ? item.currency.trim().toUpperCase() : '', compactAmount = amountText.replace(/[\s,]/g, '');
  amountText = compactAmount.replace(/^(?:HK\$|US\$|NT\$|RMB\s*|[A-Z]{3}\s*)/i, '');
  const amountCents = compactAmount ? toCents(compactAmount, statedCurrency) : null;
  // 原文出現過的每個數換成分，與 AI 給的金額比；不用 AI 的字串砌比對式（嚴重缺陷 G1-01：1200.5 對不上 1,200.50；G1-02：怪格式令整份交入出錯）
  // 原文在該數前後寫明幣別時，要與 AI 給的幣別相同（J6 單元 F）
  const amountSaid = Number.isSafeInteger(amountCents) && amountsInText(said).some(found => found.cents === amountCents && (!found.currencies || found.currencies.includes(statedCurrency)));
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || !amountSaid) missing.push('amount');
  const date = typeof item.date === 'string' ? item.date.trim() : '';
  if (!dayInText(date, said, refDay)) missing.push('date');
  const payer = typeof item.payer === 'string' ? item.payer.trim() : '';
  if (!payer || !looseNorm(said).includes(looseNorm(payer))) missing.push('payer');
  const method = typeof item.method === 'string' ? item.method.trim() : '';
  if (!method || !methodSaid(said, method)) missing.push('method');
  const currency = statedCurrency;
  if (!/^[A-Z]{3}$/.test(currency)) errors.push('currency 要寫三個英文字母的幣別代號，例如 HKD');
  const what = typeof item.what === 'string' ? item.what.trim() : '';
  if (!what) errors.push('what 要寫內容，不可留空');
  if (errors.length || missing.length) return { ok: false, errors, missing };
  const proposedCategory = typeof item.category === 'string' ? item.category.trim() : '';
  const categoryGuessed = !CATEGORIES[dir].includes(proposedCategory);
  return { ok: true, missing, dir, amountText, amountCents, currency, date, payer, what, method, file: '',
    quote: typeof item.quote === 'string' ? item.quote.trim() : '',
    category: categoryGuessed ? (dir === 'in' ? 'otherIn' : 'otherOut') : proposedCategory, categoryGuessed };
}
export function eventMoneyItem(it, attachmentNames) {
  const item = plain(it) ? it : {};
  const names = Array.isArray(attachmentNames) ? attachmentNames.filter(name => typeof name === 'string') : [];
  const errors = [];
  const dir = item.dir;
  if (dir !== 'in' && dir !== 'out') errors.push('dir 只可寫 in（收入）或 out（支出）');

  let amountText = '';
  if (typeof item.amount === 'number' && Number.isFinite(item.amount)) amountText = String(item.amount);
  else if (typeof item.amount === 'string') amountText = item.amount.trim();
  const compactAmount = amountText.replace(/[\s,]/g, '');
  amountText = compactAmount.replace(/^(?:HK\$|US\$|NT\$|RMB\s*|[A-Z]{3}\s*)/i, '');
  const amountCents = compactAmount ? toCents(compactAmount, typeof item.currency === 'string' ? item.currency.trim() : '') : null;
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) errors.push('amount 要寫大於 0 的金額，例如 1293.50；不加幣別符號，最多兩位小數');

  const currency = typeof item.currency === 'string' ? item.currency.trim() : '';
  if (!/^[A-Z]{3}$/.test(currency)) errors.push('currency 要寫三個英文大寫字母的幣別代號，例如 HKD');
  const date = typeof item.date === 'string' ? item.date.trim() : '';
  if (!validDate(date)) errors.push('date 要寫收據上的日期，格式 YYYY-MM-DD，例如 2026-11-06');
  const payer = typeof item.payer === 'string' ? item.payer.trim() : '';
  if (!payer) errors.push('payer 要寫對方名稱，不可留空');
  const what = typeof item.what === 'string' ? item.what.trim() : '';
  if (!what) errors.push('what 要寫內容，不可留空');
  const file = typeof item.file === 'string' ? item.file.trim() : '';
  if (!file || !names.includes(file)) errors.push('file 要寫今次附件的檔名，可用：' + (names.length ? names.join('、') : '（今次沒有附件）'));
  if (errors.length) return { ok: false, errors };

  const proposedCategory = typeof item.category === 'string' ? item.category.trim() : '';
  const categoryGuessed = !CATEGORIES[dir].includes(proposedCategory);
  return { ok: true, dir, amountText, amountCents, currency, date, payer, what, file,
    quote: typeof item.quote === 'string' ? item.quote.trim() : '',
    category: categoryGuessed ? (dir === 'in' ? 'otherIn' : 'otherOut') : proposedCategory, categoryGuessed };
}

// 核對創辦人確認的現金結餘；金額可以是零，但不可為負數。
export function validateBalance(balance) {
  const errors = [];
  if (!plain(balance)) return { ok: false, errors: ['現金結餘不是物件'] };
  if (!Number.isSafeInteger(balance.amountCents) || balance.amountCents < 0 || balance.amountCents > MAX_CENTS) errors.push('現金結餘金額必須是上限內的非負整數分');
  if (typeof balance.currency !== 'string' || !/^[A-Z]{3}$/.test(balance.currency)) errors.push('現金結餘貨幣必須是三個大寫英文字母');
  if (!validDate(balance.asOf)) errors.push('現金結餘截至日期必須是有效的 YYYY-MM-DD');
  if (!validTimestamp(balance.confirmedAt)) errors.push('現金結餘確認時間格式不正確');
  if (balance.by !== 'founder') errors.push('現金結餘確認人必須是 founder');
  return { ok: errors.length === 0, errors };
}

// 產生名稱的穩定比對鍵：NFKC、去空白及常見標點，英文字母轉小寫。
export function payerKeyOf(value) {
  return String(value ?? '').normalize('NFKC').toLocaleLowerCase('en-US')
    .replace(/[\s\u3000\p{P}\p{S}]/gu, '');
}

// 擷取寫在內容內、帶標籤的單據號碼；不把日期、金額或一般數字當成單據號碼。
export function docNumbersOf(text) {
  const found = new Set(), source = String(text ?? '');
  const take = value => {
    const no = String(value || '').toUpperCase().replace(/[\s\-/]/g, '');
    if (/^[A-Z0-9]{3,30}$/.test(no) && /\d/.test(no)) found.add(no);
  };
  const chinese = /(?:單據|發票|收據|訂單|帳單)(?:號碼|編號|號)[\s：:]*(?<no>[A-Za-z0-9][A-Za-z0-9/-]{2,29})/gu;
  const english = /(?:\b(?:Invoice|Receipt|Order|Inv)\b(?:\s+No\.?)?|(?<![A-Za-z])No\.(?![A-Za-z])|#)[\s：:]*(?<no>[A-Za-z0-9][A-Za-z0-9/-]{2,29})/giu;
  for (const match of source.matchAll(chinese)) take(match.groups?.no);
  for (const match of source.matchAll(english)) take(match.groups?.no);
  return [...found];
}

// 找出內容內正規化後等於 norm 的單據號碼的原本寫法；找不到回傳空字串。
export function docNumberShown(text, norm) {
  const source = String(text ?? ''), want = String(norm || '');
  const chinese = /(?:單據|發票|收據|訂單|帳單)(?:號碼|編號|號)[\s：:]*(?<no>[A-Za-z0-9][A-Za-z0-9/-]{2,29})/gu;
  const english = /(?:\b(?:Invoice|Receipt|Order|Inv)\b(?:\s+No\.?)?|(?<![A-Za-z])No\.(?![A-Za-z])|#)[\s：:]*(?<no>[A-Za-z0-9][A-Za-z0-9/-]{2,29})/giu;
  for (const re of [chinese, english]) for (const match of source.matchAll(re)) {
    const raw = String(match.groups?.no || '');
    if (raw.toUpperCase().replace(/[\s\-/]/g, '') === want) return raw;
  }
  return '';
}

const daysApart = (left, right) => {
  const a = dateNumber(left), b = dateNumber(right);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) / 86400000 : Infinity;
};
const unknownPayer = record => String(record?.payer || '').trim() === UNATTRIBUTED;
const dupPayerKey = record => unknownPayer(record) ? '' : payerKeyOf(record?.payerKey || record?.payer);
const hasCounterpart = record => !unknownPayer(record) && !!(String(record?.counterpartId || '') || dupPayerKey(record));
const sameCounterpart = (left, right) => {
  if (unknownPayer(left) || unknownPayer(right)) return false;
  const leftId = String(left?.counterpartId || ''), rightId = String(right?.counterpartId || '');
  if (leftId && rightId && leftId === rightId) return true;
  const leftKey = dupPayerKey(left), rightKey = dupPayerKey(right);
  return !!leftKey && leftKey === rightKey;
};

// 「金額日期相近」：收據重複提示的金額層及 CSV 匯入的重複判斷共用同一條規則（同方向、同幣別、同金額、相隔不超過 days 日）。
export function sameAmountNear(candidate, record, days = 3) {
  return !!record && !!candidate && record.status === 'confirmed' && record.dir === candidate.dir && record.currency === candidate.currency &&
    record.amountCents === candidate.amountCents && daysApart(candidate.date, record.date) <= days;
}

// 收據紀錄已在 evidence 保存輸入編號及附件識別；此處整理為比對來源，避免同一事件（同一次交出）的各項互相提示。
// 附件識別只在同一次交出內有效：不同次交出的同一份檔案（例如同一張付款證明交兩次）正是要提示的情況，所以附件鍵連同輸入編號。
export function duplicateSourceOf(record) {
  const inputs = new Set(), attachments = new Set();
  if (typeof record?.fromInput === 'string' && record.fromInput) inputs.add(record.fromInput);
  for (const item of asArray(record?.evidence)) {
    const inputId = typeof item?.inputId === 'string' ? item.inputId : '';
    if (inputId) inputs.add(inputId);
    const attachment = typeof item?.hash === 'string' && item.hash ? item.hash : typeof item?.file === 'string' && item.file ? item.file : typeof item?.name === 'string' ? item.name : '';
    if (attachment && inputId) attachments.add(inputId + ':' + attachment);
  }
  return { inputs: [...inputs], attachments: [...attachments] };
}
const sourceOverlap = (left, right) => {
  const current = left || { inputs: [], attachments: [] }, prior = right || { inputs: [], attachments: [] };
  return asArray(current.inputs).some(value => asArray(prior.inputs).includes(value)) || asArray(current.attachments).some(value => asArray(prior.attachments).includes(value));
};

// 為一筆候選紀錄找出最多三筆相近紀錄；只回傳創辦人需要判斷的資料。
export function duplicateHints(candidate, pool, { limit = 3 } = {}) {
  const current = plain(candidate) ? candidate : {}, candidateNos = new Set(docNumbersOf(current.what));
  const currentSource = duplicateSourceOf(current);
  const max = Number.isSafeInteger(limit) && limit >= 0 ? limit : 3;
  const hints = [];
  for (const entry of asArray(pool)) {
    const record = plain(entry?.record) ? entry.record : null;
    if (!record || record.status !== 'confirmed' || (current.id && current.id === record.id)) continue;
    if (record.dir !== current.dir || record.currency !== current.currency) continue;
    if (!!record.refund !== !!current.refund || sourceOverlap(currentSource, entry?.source || duplicateSourceOf(record))) continue;
    const distance = daysApart(current.date, record.date), same = sameCounterpart(current, record);
    const matchedNo = [...candidateNos].find(no => docNumbersOf(record.what).includes(no));
    let why = '', no = '';
    if (matchedNo && (same || !hasCounterpart(current) || !hasCounterpart(record))) { why = 'number'; no = matchedNo; }
    else if (record.amountCents === current.amountCents && same && String(record.what || '').includes('單據未顯示已付款') && distance <= 60) why = 'payer';
    else if (record.amountCents === current.amountCents && same && distance <= 14) why = 'payer';
    // 剛好一方是收據時（另一方是月結單匯入或手動紀錄），銀行描述與收據店名通常寫法不同，對方名稱不同亦提示（主線全面審查 M1；只是提示，創辦人可仍要入帳）
    else if (sameAmountNear(current, record, 3) && (!hasCounterpart(current) || !hasCounterpart(record) || (current.source === 'receipt') !== (record.source === 'receipt'))) why = 'amount';
    if (!why) continue;
    // 畫面顯示單據上原本的寫法（例如 INV-2026-0187），比對仍用正規化號碼
    const shownNo = no ? docNumberShown(record.what, no) || docNumberShown(current.what, no) || no : '';
    hints.push({ date: String(record.date || ''), amountCents: record.amountCents, currency: String(record.currency || ''), payer: String(record.payer || ''), where: entry.where === 'waiting' ? 'waiting' : 'ledger', why, ...(no ? { no, noShown: shownNo } : {}), distance });
  }
  return hints.sort((left, right) => (left.why === 'number' ? 0 : 1) - (right.why === 'number' ? 0 : 1) || left.distance - right.distance || left.date.localeCompare(right.date))
    .slice(0, max).map(({ distance, ...hint }) => hint);
}

// 產生手動或收據業績紀錄的編號；同一處理內時鐘相同或倒退時，仍以毫秒遞增避免兩筆收據撞號。
let lastMoneyIdAt = -1;
export function newMoneyId(d = new Date()) {
  const source = d instanceof Date && Number.isFinite(d.getTime()) ? d : new Date();
  const at = Math.max(source.getTime(), lastMoneyIdAt + 1); lastMoneyIdAt = at;
  d = new Date(at);
  const pad = n => String(n).padStart(2, '0');
  return `mn-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, '0')}`;
}

// 依匯入批次及原始行號產生可重現的紀錄編號。
export function recordIdForImport(batchId, line) {
  const stamp = String(batchId || '').replace(/^mb-/, '');
  const fee = /^fee:(\d+)$/.exec(String(line || ''));
  if (fee) return `mn-${stamp}-F${fee[1]}`;
  return `mn-${stamp}-L${Number(line)}`;
}

// 判斷紀錄是否已有收據、手動附件或匯入原檔證據。
export function hasEvidence(record) {
  if (String(record?.importBatch || '')) return true;
  return asArray(record?.evidence).some(item => plain(item) &&
    ((typeof item.inputId === 'string' && !!item.inputId && typeof item.file === 'string' && !!item.file) ||
      (item.store === 'money' && typeof item.file === 'string' && !!item.file)));
}

// 核對一筆業績紀錄是否符合共用接口。
export function validateRecord(record) {
  // fields：創辦人在「記一筆」看得到的欄出錯時記下欄名（J6 單元 C，SYN-G4-4：寫明哪一欄）
  const errors = [], fields = new Set();
  if (!plain(record)) return { ok: false, errors: ['紀錄不是物件'] };
  const textFields = [
    ['id', '紀錄編號'], ['dir', '方向'], ['currency', '貨幣'], ['date', '日期'], ['counterpartId', '對方編號'],
    ['payer', '對方名稱'], ['payerKey', '對方比對鍵'], ['category', '類別'], ['what', '說明'], ['source', '來源'],
    ['importBatch', '匯入批次'], ['importKey', '匯入鍵'], ['confirmedAt', '確認時間'], ['confirmedBy', '確認人'],
    ['status', '狀態'], ['voidedAt', '作廢時間'], ['voidReason', '作廢原因'], ['replaces', '取代紀錄']
  ];
  for (const [key, label] of textFields) if (typeof record[key] !== 'string') errors.push(`${label}必須是文字`);
  if (own(record, 'refundOf') && typeof record.refundOf !== 'string') errors.push('退款原紀錄必須是文字');
  if (typeof record.id === 'string' && !/^mn-\d{4}-\d{2}-\d{2}-\d{6}-\d{3}(?:-[LF]\d+)?$/.test(record.id)) errors.push('紀錄編號格式不正確');
  if (typeof record.dir === 'string' && !['in', 'out'].includes(record.dir)) errors.push('方向必須是 in 或 out');
  if (!Number.isSafeInteger(record.amountCents) || record.amountCents <= 0 || record.amountCents > MAX_CENTS) { errors.push('金額必須是上限內的大於零整數分'); fields.add('amount'); }
  if (typeof record.currency === 'string' && !/^[A-Z]{3}$/.test(record.currency)) { errors.push('貨幣必須是三個大寫英文字母'); fields.add('currency'); }
  if (!validDate(record.date)) { errors.push('日期必須是有效的 YYYY-MM-DD'); fields.add('date'); }
  const categories = typeof record.dir === 'string' ? (CATEGORIES[record.dir] || []) : [];
  if (typeof record.category === 'string' && !categories.includes(record.category)) { errors.push('類別不屬於此方向可用的類別'); fields.add('category'); }
  if (typeof record.what !== 'string' || Array.from(record.what).length > 120) { errors.push('說明最多 120 字'); fields.add('what'); }
  if (typeof record.payer !== 'string' || Array.from(record.payer).length > 80) { errors.push('對方名稱最多 80 字'); fields.add('payer'); }
  if (typeof record.voidReason !== 'string' || Array.from(record.voidReason).length > 200) errors.push('作廢原因最多 200 字');
  if (typeof record.status === 'string' && !['confirmed', 'void'].includes(record.status)) errors.push('狀態必須是 confirmed 或 void');
  if (typeof record.source === 'string' && !['receipt', 'quick', 'import'].includes(record.source)) errors.push('來源必須是 receipt、quick 或 import');
  if (typeof record.refund !== 'boolean') errors.push('退款標記必須是布林值');
  if (!Array.isArray(record.evidence)) errors.push('證據必須是陣列');
  return { ok: errors.length === 0, errors, fields: [...fields] };
}

// 列出清單中各舊版本對應的新版本。
export function replacedById(records) {
  const list = asArray(records), ids = new Set(list.map(record => record?.id)), result = new Map();
  for (const record of list) if (record?.replaces && ids.has(record.replaces)) result.set(record.replaces, record.id);
  return result;
}

// 一次整理版本鏈、已確認成員及退款，供同一批計算共用。
function chainIndex(records) {
  const list = asArray(records), byId = new Map(list.map(record => [record?.id, record]));
  const firstById = new Map(), roots = new Map(), members = new Map(), confirmed = new Map(), refunds = new Map(), incomes = new Map(), batches = new Map(), refundMembers = new Map();
  const rootOf = id => {
    if (roots.has(id)) return roots.get(id);
    const path = [], seen = new Map();
    let current = id, root;
    while (true) {
      if (roots.has(current)) { root = roots.get(current); break; }
      if (seen.has(current)) { root = path.slice(seen.get(current)).sort()[0]; break; }
      seen.set(current, path.length); path.push(current);
      const previous = byId.get(current)?.replaces;
      if (!previous || !byId.has(previous)) { root = current; break; }
      current = previous;
    }
    for (const item of path) roots.set(item, root);
    return root;
  };
  for (const item of list) {
    if (!firstById.has(item.id)) firstById.set(item.id, item);
    const root = rootOf(item.id);
    if (!members.has(root)) members.set(root, []);
    members.get(root).push(item);
    if (item.importBatch) {
      if (!batches.has(item.importBatch)) batches.set(item.importBatch, []);
      batches.get(item.importBatch).push(item);
    }
    if (item.refund === true && item.refundOf) {
      const incomeRoot = rootOf(item.refundOf);
      if (!refundMembers.has(incomeRoot)) refundMembers.set(incomeRoot, []);
      refundMembers.get(incomeRoot).push(item);
    }
    if (item.status === 'confirmed' && item.dir === 'in' && !item.refund && !incomes.has(root)) incomes.set(root, item);
    if (item.status === 'confirmed' && item.refund === true && item.refundOf) {
      const incomeRoot = rootOf(item.refundOf);
      if (!refunds.has(incomeRoot)) refunds.set(incomeRoot, { total: 0, ids: [] });
      const entry = refunds.get(incomeRoot); entry.total += item.amountCents; entry.ids.push(item.id);
    }
  }
  for (const [root, items] of members) {
    items.sort((a, b) => String(a.confirmedAt || '').localeCompare(String(b.confirmedAt || '')) || String(a.id || '').localeCompare(String(b.id || '')));
    confirmed.set(root, items.filter(item => item.status === 'confirmed'));
  }
  return { rootOf, firstById, members, confirmed, refunds, incomes, batches, refundMembers };
}

// 僅重播操作涉及的版本鏈，以及相連的收入和退款鏈。
export function checkTouched(records, ops, { pending = [] } = {}, index = chainIndex(records)) {
  const additions = asArray(pending), added = new Map(additions.map(item => [item.id, item]));
  const pendingRoots = new Map(), pendingMembers = new Map(), pendingRefunds = new Map();
  const rootOf = id => {
    if (!added.has(id)) return index.rootOf(id);
    if (pendingRoots.has(id)) return pendingRoots.get(id);
    const seen = new Set(); let current = id;
    while (added.has(current) && !seen.has(current)) { seen.add(current); const prev = added.get(current).replaces; if (!prev) break; current = prev; }
    const root = added.has(current) ? (seen.has(current) && added.get(current).replaces ? [...seen].sort()[0] : current) : index.rootOf(current);
    for (const item of seen) pendingRoots.set(item, root);
    return root;
  };
  for (const item of additions) {
    const root = rootOf(item.id);
    if (!pendingMembers.has(root)) pendingMembers.set(root, []);
    pendingMembers.get(root).push(item);
    if (item.refund === true && item.refundOf) {
      const incomeRoot = rootOf(item.refundOf);
      if (!pendingRefunds.has(incomeRoot)) pendingRefunds.set(incomeRoot, []);
      pendingRefunds.get(incomeRoot).push(item);
    }
  }
  const selected = new Map(), visited = new Set(), queue = [];
  const enqueue = id => { if (id) queue.push(id); };
  for (const op of asArray(ops)) {
    if (['moneyVoid', 'moneyUnvoid', 'moneyAdd'].includes(op.op)) enqueue(op.target);
    if (op.op === 'moneyUndoImport') {
      for (const item of index.batches.get(op.target) || []) enqueue(item.id);
      for (const item of additions) if (item.importBatch === op.target) enqueue(item.id);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const root = rootOf(queue[i]);
    if (visited.has(root)) continue;
    visited.add(root);
    const members = [...(index.members.get(root) || []), ...(pendingMembers.get(root) || [])];
    for (const item of members) {
      selected.set(item.id, item);
      if (item.refund === true && item.refundOf) enqueue(item.refundOf);
    }
    for (const item of [...(index.refundMembers.get(root) || []), ...(pendingRefunds.get(root) || [])]) enqueue(item.id);
  }
  const scope = [...selected.values()];
  let latest = -Infinity;
  for (const item of scope) for (const value of [item.confirmedAt, item.voidedAt]) {
    const time = Date.parse(value); if (Number.isFinite(time)) latest = Math.max(latest, time);
  }
  const next = Number.isFinite(latest) ? latest + 1 : 0;
  const at = new Date(next).toISOString();
  const simulated = asArray(ops).map((op, i) => ({ ...op, id: `fo-${(next + i).toString(36)}-000000`, at }));
  const merged = mergeMoney({ base: { records: scope.filter(item => !added.has(item.id)) }, pending: scope.filter(item => added.has(item.id)), ops: simulated });
  const result = chainIndex(merged.records);
  for (const items of result.confirmed.values()) if (items.length > 1) return { ok: false, rule: 'chain', ids: items.map(item => item.id) };
  for (const [root, income] of result.incomes) {
    const refunds = result.refunds.get(root);
    if (refunds && refunds.total > income.amountCents) return { ok: false, rule: 'refundCap', ids: [income.id, ...refunds.ids] };
  }
  for (const [root, refunds] of result.refunds) {
    const income = (result.confirmed.get(root) || [])[0];
    if (!income) return { ok: false, rule: 'orphanRefund', ids: refunds.ids.slice() };
    const linked = (result.refundMembers.get(root) || []).filter(item => item.status === 'confirmed');
    if (income.dir !== 'in' || income.refund === true || income.category === 'funding' || linked.some(item => item.date < income.date)) return { ok: false, rule: 'refundKind', ids: [income.id, ...refunds.ids] };
  }
  return { ok: true };
}

// 沿版本鏈找最舊紀錄；循環時選用固定編號，確保同鏈結果一致。
export function chainRootId(id, records, index = chainIndex(records)) {
  return index.rootOf(id);
}

// 依確認時間及編號列出同一根的所有分支。
export function chainMembers(id, records, index = chainIndex(records)) {
  return (index.members.get(index.rootOf(id)) || []).slice();
}

// 判斷同一版本鏈是否有另一筆已確認紀錄。
export function isSuperseded(record, records, index = chainIndex(records)) {
  return (index.confirmed.get(index.rootOf(record?.id)) || []).some(next => next.id !== record?.id);
}

// 由舊至新列出版本及指定欄位的差異。
export function versionChain(record, records) {
  const list = asArray(records), byId = new Map(list.map(item => [item.id, item]));
  return chainMembers(record?.id, list).map(current => {
    const previous = byId.get(current.replaces);
    const changes = previous ? ['amountCents', 'date', 'counterpartId', 'payer', 'what', 'category']
      .filter(field => previous[field] !== current[field]).map(field => ({ field, from: previous[field], to: current[field] })) : [];
    return { id: current.id, status: current.status, confirmedAt: current.confirmedAt, replaces: current.replaces, changes };
  });
}

// 計算同一收入版本鏈的已確認退款及餘額。
export function refundState(record, records, index = chainIndex(records)) {
  // refundIndex 在整份帳沒有退款時回 null（第 781 行）；這裏照建索引，免得呼叫處傳入 null 即出錯（第 5 日走查二）
  index = index || chainIndex(records);
  const refunds = index.refunds.get(index.rootOf(record.id)) || { total: 0, ids: [] }, refundedCents = refunds.total;
  return { refundedCents, remainingCents: record.amountCents - refundedCents, full: refundedCents === record.amountCents, over: refundedCents > record.amountCents, refundIds: refunds.ids.slice() };
}

// 核對資料並建立一筆連到原收入的退款紀錄。
export function makeRefund(original, input, { id, confirmedAt }, records, index = chainIndex(records)) {
  const errors = [], data = plain(input) ? input : {};
  if (original?.status !== 'confirmed' || isSuperseded(original, records, index)) errors.push('原紀錄不是可退款的已確認版本');
  if (original?.dir !== 'in' || original?.refund === true || original?.category === 'funding') errors.push('此紀錄不可退款');
  const amountCents = toCents(data.amount, original?.currency);
  if (!amountCents || amountCents > refundState(original, records, index).remainingCents) errors.push('退款金額不正確或超過餘額');
  if (!validDate(data.date) || data.date < original.date) errors.push('退款日期不正確或早於原收入');
  if (errors.length) return { ok: false, errors, ops: [] };
  const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
  const record = { id, confirmedAt, dir: 'in', currency: original.currency, counterpartId: original.counterpartId,
    payer: original.payer, payerKey: payerKeyOf(original.payer), category: original.category, amountCents, date: data.date,
    what: Array.from(`退款：${reason || original.what}`).slice(0, 120).join(''), refund: true, refundOf: original.id,
    evidence: [], source: 'quick', importBatch: '', importKey: '', confirmedBy: 'founder', status: 'confirmed', voidedAt: '', voidReason: '', replaces: '' };
  const checked = validateRecord(record);
  if (!checked.ok) return { ...checked, ops: [] };
  const ops = [{ op: 'moneyAdd', target: id, value: { kind: 'refund', refundOf: original.id } }];
  const guard = checkTouched(records, ops, { pending: [record] }, index);
  return guard.ok ? { ok: true, record, ops } : { ok: false, reason: 'ruleBroken', rule: guard.rule, errors: [`收支規則不合：${guard.rule}`], ops: [] };
}

// 核對修改範圍與退款上限，建立保留來源的新版本。
export function makeEdit(original, changes, { id, confirmedAt, reason = '' }, records, index = chainIndex(records)) {
  // 創辦人 2026-11-13 08:07 批准：退款紀錄不可修改，只可作廢後再記
  if (original?.refund === true) return { ok: false, reason: 'refundNotEditable', errors: ['退款紀錄不可修改，請作廢後再記'], ops: [] };
  const errors = [], data = plain(changes) ? changes : {};
  if (original?.status !== 'confirmed' || isSuperseded(original, records, index)) errors.push('原紀錄不是可修改的已確認版本');
  const record = { ...original, id, confirmedAt, replaces: original.id, confirmedBy: 'founder', status: 'confirmed', voidedAt: '', voidReason: '' };
  if (own(data, 'amount')) record.amountCents = toCents(data.amount, original.currency);
  for (const field of ['date', 'counterpartId', 'payer', 'what', 'category']) if (own(data, field)) record[field] = data[field];
  record.payerKey = payerKeyOf(record.payer);
  if (['amountCents', 'date', 'counterpartId', 'payer', 'what', 'category'].every(field => record[field] === original[field])) errors.push('沒有改動');
  if (original.dir === 'in' && !original.refund && record.amountCents < refundState(original, records, index).refundedCents) errors.push('金額不可少於已退款總額');
  errors.push(...validateRecord(record).errors);
  const detail = String(reason || '').trim();
  const voidReason = Array.from(detail ? `已修改：${detail}` : '已修改').slice(0, 200).join('');
  if (errors.length) return { ok: false, errors, ops: [] };
  const ops = [
    { op: 'moneyAdd', target: id, value: { kind: 'edit' } },
    { op: 'moneyVoid', target: original.id, value: { reason: voidReason, edit: true } }
  ];
  const guard = checkTouched(records, ops, { pending: [record] }, index);
  return guard.ok ? { ok: true, record, ops } : { ok: false, reason: 'ruleBroken', rule: guard.rule, errors: [`收支規則不合：${guard.rule}`], ops: [] };
}

// 規劃作廢：只作廢這一筆。（2026-12-03 第 3 日 J6-6，開發計劃 J6 過關第 3 點、規則 R1：之前作廢修改後的一筆會自動把修改前的一筆
// 取消作廢並重新計入業績，創辦人沒有確認過；改為前一版保持作廢，要改回就在那一筆按「取消作廢」，planUnvoid 照舊准許。）
export function planVoid(record, records, { reason = '', undoneBatches = [] } = {}, index = chainIndex(records)) {
  const fail = reason => ({ ok: false, reason, ops: [] });
  if (record?.status !== 'confirmed') return fail('notConfirmed');
  if (record.dir === 'in' && !record.refund && refundState(record, records, index).refundedCents > 0) return fail('hasRefunds');
  reason = Array.from(String(reason ?? '').trim()).slice(0, 190).join('');
  if (reason === '撤銷匯入') reason = '手動作廢：撤銷匯入';
  const ops = [{ op: 'moneyVoid', target: record.id, value: { reason } }];
  const guard = checkTouched(records, ops, {}, index);
  return guard.ok ? { ok: true, reason: '', ops } : { ok: false, reason: 'ruleBroken', rule: guard.rule, ops: [] };
}

// 規劃取消作廢，重新套用修改時同時作廢前版。
export function planUnvoid(record, records, { undoneBatches = [] } = {}, index = chainIndex(records)) {
  const fail = reason => ({ ok: false, reason, ops: [] });
  if (record?.status !== 'void') return fail('notVoid');
  if (asArray(undoneBatches).includes(record.importBatch)) return fail('undoneImport');
  const confirmed = (index.confirmed.get(index.rootOf(record.id)) || []).filter(item => item.id !== record.id);
  if (confirmed.length && (confirmed.length !== 1 || confirmed[0].id !== record.replaces)) return fail('superseded');
  if (record.refund && record.refundOf) {
    const income = index.incomes.get(index.rootOf(record.refundOf));
    if (!income) return fail('incomeVoid');
    if (refundState(income, records, index).refundedCents + record.amountCents - (confirmed[0]?.refund ? confirmed[0].amountCents : 0) > income.amountCents) return fail('overRefund');
  }
  if (record.dir === 'in' && !record.refund && refundState(record, records, index).refundedCents > record.amountCents) return fail('overRefund');
  const ops = [{ op: 'moneyUnvoid', target: record.id }];
  if (confirmed.length) ops.push({ op: 'moneyVoid', target: confirmed[0].id, value: { reason: '已修改', edit: true } });
  const guard = checkTouched(records, ops, {}, index);
  return guard.ok ? { ok: true, reason: '', ops } : { ok: false, reason: 'ruleBroken', rule: guard.rule, ops: [] };
}

// 規劃撤銷匯入；如創辦人不批，改為連帶作廢相關退款，細節另定。
export function planUndoImport(batchId, records, { undoneBatches = [], refundPolicy = 'reject' } = {}, index = chainIndex(records)) {
  const fail = reason => ({ ok: false, reason, ops: [] });
  if (asArray(undoneBatches).includes(batchId)) return fail('undoneImport');
  const batch = index.batches.get(batchId) || [];
  if (!batch.length) return fail('notFound');
  const refundIds = new Set();
  for (const item of batch) for (const id of (index.refunds.get(index.rootOf(item.id))?.ids || [])) refundIds.add(id);
  // 其他政策值目前一律按 reject 處理。
  if (refundIds.size) return { ...fail('hasRefunds'), refundIds: [...refundIds] };
  const ops = [{ op: 'moneyUndoImport', target: batchId }];
  const guard = checkTouched(records, ops, {}, index);
  return guard.ok ? { ok: true, reason: '', ops } : { ok: false, reason: 'ruleBroken', rule: guard.rule, ops: [] };
}

export function canVoid(record, records) { const { ok, reason } = planVoid(record, records); return { ok, reason }; }
export function canUnvoid(record, records, opts) { const { ok, reason } = planUnvoid(record, records, opts); return { ok, reason }; }

// 彙總匯入批次中已選主要貨幣行，格式與伺服器一致。
export function importSummaryOf(batch, mainCurrency) {
  const rows = asArray(plain(batch) ? batch.rows : []);
  const picked = rows.filter(row => row.include && ['ok', 'dup'].includes(row.status) && row.draft?.currency === mainCurrency);
  const inRows = picked.filter(row => row.draft.dir === 'in'), outRows = picked.filter(row => row.draft.dir === 'out');
  const dates = picked.map(row => row.draft.date).filter(Boolean).sort();
  return { total: picked.length, inN: inRows.length, inSum: inRows.reduce((sum, row) => sum + row.draft.amountCents, 0), outN: outRows.length, outSum: outRows.reduce((sum, row) => sum + row.draft.amountCents, 0), from: dates[0] || '', to: dates.at(-1) || '', seen: rows.filter(row => row.status === 'seen').length, dup: rows.filter(row => row.status === 'dup').length, incomplete: rows.filter(row => row.status === 'incomplete').length, cancelled: rows.filter(row => row.status === 'cancelled').length };
}

// 列出未確認的匯入批次及其摘要。
export function openImportBatches(batches, mainCurrency) {
  return asArray(batches).filter(batch => batch?.state === 'parsed').slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map(batch => ({ id: batch.id, createdAt: batch.createdAt, kind: batch.kind, fileName: String(batch.file?.name || '').split(/[\\/]/).at(-1), summary: importSummaryOf(batch, mainCurrency) }));
}

// 預覽撤銷批次對各月份收支及其他貨幣的影響。
export function undoImportPreview(batchId, records, mainCurrency) {
  const picked = liveRecords(records).filter(record => record.importBatch === batchId);
  const months = [...new Set(picked.filter(record => record.currency === mainCurrency).map(record => record.date.slice(0, 7)))].sort()
    .map(month => { const result = monthMetrics(picked, month, mainCurrency); return { month, incomeCents: result.income, expenseCents: result.expense, fundingCents: result.funding }; });
  return { count: picked.length, months, otherCurrencyCount: picked.filter(record => record.currency !== mainCurrency).length };
}

// 為每筆紀錄整理版本、退款和可用操作標記。
export function recordFlags(records, { undoneBatches = [] } = {}) {
  const list = asArray(records), index = chainIndex(list), replacements = replacedById(list), flags = {};
  const safeRefundScopes = new Map(), unlinkedRoots = new Map();
  for (const record of list) {
    const superseded = isSuperseded(record, list, index), eligible = record.status === 'confirmed';
    const state = record.dir === 'in' && !record.refund ? refundState(record, list, index) : { refundedCents: 0, remainingCents: 0, full: false };
    const root = index.rootOf(record.id), members = index.members.get(root) || [];
    if (!unlinkedRoots.has(root)) unlinkedRoots.set(root, !index.refundMembers.has(root) && members.every(item => !item.refund || !item.refundOf));
    const unvoid = record.status === 'void' && !asArray(undoneBatches).includes(record.importBatch) &&
      (index.confirmed.get(root) || []).length === 0 && unlinkedRoots.get(root)
      ? { ok: true, reason: '' } : planUnvoid(record, list, { undoneBatches }, index);
    let voidOk;
    if (eligible && record.refund === true && record.refundOf && members.length === 1 && !index.refundMembers.has(root)) {
      const incomeRoot = index.rootOf(record.refundOf);
      if (!safeRefundScopes.has(incomeRoot)) safeRefundScopes.set(incomeRoot, checkTouched(list, [{ op: 'moneyAdd', target: record.refundOf }], {}, index).ok);
      if (safeRefundScopes.get(incomeRoot)) voidOk = true;
    }
    if (voidOk === undefined) voidOk = planVoid(record, list, { undoneBatches }, index).ok;
    flags[record.id] = { superseded, replacedBy: replacements.get(record.id) || '', replaces: record.replaces || '', refundedCents: state.refundedCents,
      remainingCents: state.remainingCents, fullyRefunded: state.full, canEdit: eligible && record.refund !== true,
      canRefund: eligible && record.dir === 'in' && !record.refund && record.category !== 'funding' && state.remainingCents > 0,
      canVoid: voidOk, canUnvoid: unvoid.ok, unvoidReason: unvoid.reason };
  }
  return flags;
}

// 由匯入批次的已選行建立正式紀錄。
export function recordsFromBatch(batch) {
  if (!plain(batch) || !['confirmed', 'undone'].includes(batch.state) || !Array.isArray(batch.rows)) return [];
  return batch.rows.filter(row => plain(row) && row.include === true && ['ok', 'dup'].includes(row.status) && plain(row.draft)).map(row => {
    const draft = row.draft;
    const dir = draft.dir;
    return {
      id: recordIdForImport(batch.id, row.line), dir, amountCents: draft.amountCents,
      currency: draft.currency, date: draft.date, counterpartId: '', payer: String(draft.payer || ''),
      payerKey: payerKeyOf(draft.payer), category: draft.category || (dir === 'in' ? 'sales' : 'otherOut'),
      what: String(draft.what || ''), refund: !!draft.refund, evidence: [], source: 'import',
      importBatch: String(batch.id || ''), importKey: String(row.importKey || ''),
      confirmedAt: String(batch.confirmedAt || ''), confirmedBy: 'founder', status: 'confirmed',
      voidedAt: '', voidReason: '', replaces: ''
    };
  });
}

// 取得合併後紀錄的主要貨幣，已存的選擇永遠優先。
export function mainCurrencyOf(saved, records = []) {
  if (/^[A-Z]{3}$/.test(String(saved || ''))) return saved;
  const candidate = asArray(records).filter(record => plain(record) && /^[A-Z]{3}$/.test(String(record.currency || '')))
    .sort((a, b) => {
      const left = Date.parse(a.confirmedAt), right = Date.parse(b.confirmedAt);
      if (Number.isFinite(left) && Number.isFinite(right) && left !== right) return left - right;
      return String(a.id || '').localeCompare(String(b.id || ''));
    })[0];
  return candidate ? candidate.currency : '';
}

// 合併帳本、待合併紀錄、匯入批次及創辦人操作，並保持同一操作重播後不變。
// J6 細節清單（創辦人 2026-12-14 定）：確認單入帳時，對方仍未有編號而付款人與候選聯絡人中唯一一位同名（同一張單剛新增的亦算），即連上；
// 候選名單由呼叫者篩好（仍有效、支出不連團隊成員），本函數不另判狀態
export function linkReceiptCounterpart(record, actors) {
  if (!record || record.counterpartId || !payerKeyOf(record.payer)) return record;
  const hits = (Array.isArray(actors) ? actors : []).filter(a => a && a.id && payerKeyOf(a.name) === payerKeyOf(record.payer));
  return hits.length === 1 ? { ...record, counterpartId: hits[0].id } : record;
}
// J1 單元 9：收據答案（確認單收支行或舊收據題）→ 一筆已確認的收支紀錄。伺服器核對答案及外殼確認時入帳共用，不各寫一份。
export function receiptRecord(base, edit = {}, now = '') {
  const has = key => Object.prototype.hasOwnProperty.call(edit || {}, key);
  const payer = has('payer') ? edit.payer : base.payer, payerChanged = has('payer') && payerKeyOf(payer) !== payerKeyOf(base.payer);
  const record = { id: String(base.id || ''), dir: base.dir, amountCents: has('amount') ? toCents(edit.amount, base.currency) : base.amountCents, currency: base.currency, date: has('date') ? edit.date : base.date,
    counterpartId: payerChanged ? '' : String(base.counterpartId || ''), payer, payerKey: '', category: has('category') ? edit.category : base.category, what: has('what') ? edit.what : base.what,
    refund: !!base.refund, evidence: Array.isArray(base.evidence) ? base.evidence : [], source: 'receipt', importBatch: '', importKey: '', confirmedAt: now, confirmedBy: 'founder', status: 'confirmed', voidedAt: '', voidReason: '', replaces: '' };
  record.payerKey = payerKeyOf(record.payer);
  return record;
}
export function mergeMoney({ base = {}, pending = [], batches = [], ops = [] } = {}) {
  const source = plain(base) ? base : {};
  const byId = new Map(), rejected = [];
  const take = record => {
    const result = validateRecord(record);
    const id = plain(record) && typeof record.id === 'string' ? record.id : '';
    if (!result.ok) { rejected.push({ id, reason: result.errors.join('；') }); return; }
    if (byId.has(record.id)) return;
    const accepted = clone(record);
    accepted.payerKey = payerKeyOf(accepted.payer);
    byId.set(record.id, accepted);
  };
  if (own(source, 'records') && !Array.isArray(source.records)) rejected.push({ id: '', reason: 'records 必須是陣列' });
  asArray(source.records).forEach(take);
  asArray(pending).forEach(take);
  asArray(batches).forEach(batch => recordsFromBatch(batch).forEach(take));

  const links = plain(source.links) ? { ...source.links } : {};
  const mergedBatches = new Set(asArray(source.mergedBatches).filter(Boolean));
  const undoneBatches = new Set(asArray(source.undoneBatches).filter(Boolean));
  const seenOpIds = new Set(), uniqueOps = [];
  for (const [index, op] of asArray(ops).entries()) {
    if (!plain(op)) continue;
    if (op.id && seenOpIds.has(op.id)) continue;
    if (op.id) seenOpIds.add(op.id);
    uniqueOps.push({ op, index });
  }
  const idMillis = op => {
    const match = /^fo-([0-9a-z]+)-/.exec(String(op?.id || ''));
    const value = match ? parseInt(match[1], 36) : NaN;
    return Number.isFinite(value) ? value : -Infinity;
  };
  const atMillis = op => {
    const time = Date.parse(op?.at);
    return Number.isFinite(time) ? time : -Infinity;
  };
  const millis = op => idMillis(op) !== -Infinity ? idMillis(op) : atMillis(op);
  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const undoEvents = new Map();
  const addUndo = (id, at, op = null, index = -1) => {
    if (!id) return;
    if (!undoEvents.has(id)) undoEvents.set(id, { id, times: [], opTimes: [], op: null, index: -1 });
    const event = undoEvents.get(id), time = op ? millis(op) : Date.parse(at);
    if (op) event.opTimes.push({ time, at: atMillis(op), index });
    else if (Number.isFinite(time)) event.times.push(time);
    if (op && !event.op) { event.op = op; event.index = index; }
  };
  for (const id of undoneBatches) addUndo(id);
  for (const batch of asArray(batches)) if (plain(batch) && batch.state === 'undone') addUndo(batch.id, batch.undoneAt);
  for (const batch of asArray(batches)) if (plain(batch) && batch.state === 'confirmed' && batch.id) mergedBatches.add(batch.id);

  for (const { op, index } of uniqueOps) {
    if (op.op === 'moneyUndoImport' && op.target) { addUndo(op.target, op.at, op, index); undoneBatches.add(op.target); }
    if (op.op === 'moneyImport' && op.target) mergedBatches.add(op.target);
  }
  const events = uniqueOps.filter(({ op }) => ['moneyVoid', 'moneyUnvoid'].includes(op.op)).map(({ op, index }) => {
    return { op, index, time: idMillis(op), at: atMillis(op) };
  });
  for (const event of undoEvents.values()) {
    const earliest = event.opTimes.sort((a, b) => compare(a.time, b.time) || compare(a.at, b.at) || compare(a.index, b.index))[0];
    events.push({ undo: event.id, index: earliest?.index ?? event.index,
      time: earliest?.time ?? (event.times.length ? Math.min(...event.times) : -Infinity), at: earliest?.at ?? -Infinity });
  }
  events.sort((a, b) => compare(a.time, b.time) || compare(a.at, b.at) || compare(a.index, b.index));
  const undoneAtEvent = new Set();
  for (const { op, undo } of events) {
    if (undo) {
      for (const record of byId.values()) if (record.importBatch === undo && record.status === 'confirmed') {
        record.status = 'void'; record.voidReason = '撤銷匯入';
      }
      undoneAtEvent.add(undo); undoneBatches.add(undo);
      continue;
    }
    const record = byId.get(op.target), value = plain(op.value) ? op.value : {};
    if (!record) continue;
    if (op.op === 'moneyVoid' && record.status === 'confirmed') {
      record.status = 'void'; record.voidReason = Array.from(String(value.reason || '')).slice(0, 200).join('');
      record.voidedAt = String(op.createdAt || op.at || '');
    } else if (op.op === 'moneyUnvoid' && record.status === 'void' && !undoneAtEvent.has(record.importBatch)) {
      record.status = 'confirmed'; record.voidedAt = ''; record.voidReason = '';
    }
  }
  for (const { op } of uniqueOps) {
    const value = plain(op.value) ? op.value : {};
    if (op.op === 'moneyEvidence' && byId.has(op.target) && typeof value.file === 'string' && value.file) {
      const record = byId.get(op.target); const evidence = asArray(record.evidence);
      if (!evidence.some(item => plain(item) && item.store === 'money' && item.file === value.file)) evidence.push({ store: 'money', file: value.file });
      record.evidence = evidence;
    }
  }
  const linkOps = uniqueOps.map(({ op, index }) => ({ op, index, at: Date.parse(op?.at) }))
    .filter(({ op }) => plain(op) && op.op === 'moneyLink')
    .sort((left, right) => Number.isFinite(left.at) && Number.isFinite(right.at) && left.at !== right.at ? left.at - right.at : left.index - right.index);
  for (const { op } of linkOps) {
    const value = plain(op.value) ? op.value : {};
    if (typeof op.target === 'string' && typeof value.counterpartId === 'string' && value.counterpartId) links[op.target] = value.counterpartId;
  }
  let balance = null;
  if (source.balance !== undefined && source.balance !== null) {
    const checked = validateBalance(source.balance);
    if (checked.ok) balance = clone(source.balance);
    else rejected.push({ id: 'balance', reason: checked.errors.join('；') });
  }
  const seenBalanceOpIds = new Set(), balanceOps = [];
  for (const { op, index } of uniqueOps) {
    if (!plain(op) || op.op !== 'moneyBalance' || op.target !== 'balance') continue;
    const id = typeof op.id === 'string' && op.id ? op.id : '';
    if (id && seenBalanceOpIds.has(id)) continue;
    if (id) seenBalanceOpIds.add(id);
    const value = plain(op.value) ? op.value : {};
    const amount = typeof value.amount === 'string' && /^\d+$/.test(value.amount) ? Number(value.amount) : NaN;
    const candidate = {
      amountCents: amount, currency: value.currency, asOf: value.asOf,
      confirmedAt: typeof op.at === 'string' ? op.at : '', by: 'founder'
    };
    const checked = validateBalance(candidate);
    if (!checked.ok) { rejected.push({ id: 'balance', reason: checked.errors.join('；') }); continue; }
    balanceOps.push({ at: Date.parse(candidate.confirmedAt), id, index, balance: candidate });
  }
  balanceOps.sort((left, right) => left.at - right.at || left.id.localeCompare(right.id) || left.index - right.index);
  const latestBalanceOp = balanceOps.at(-1);
  if (latestBalanceOp) {
    const baseAt = Date.parse(balance?.confirmedAt);
    if (!balance || !Number.isFinite(baseAt) || latestBalanceOp.at >= baseAt) balance = latestBalanceOp.balance;
  }
  const records = [...byId.values()];
  return {
    mainCurrency: mainCurrencyOf(source.mainCurrency, records), records, importMaps: asArray(source.importMaps),
    links, mergedBatches: [...mergedBatches], undoneBatches: [...undoneBatches], balance, rejected
  };
}

// 篩出尚未作廢的已確認紀錄。
export const liveRecords = records => asArray(records).filter(record => record?.status === 'confirmed');

// 依對方編號、名稱連結或名稱比對鍵取得統一身份。
export function identityOf(record, links = {}) {
  if (typeof record?.counterpartId === 'string' && record.counterpartId) return record.counterpartId;
  const key = record?.payerKey || payerKeyOf(record?.payer);
  if (key && plain(links) && typeof links[key] === 'string' && links[key]) return links[key];
  return key || UNATTRIBUTED;
}
const linkedToActor = (record, links, actors) => {
  const key = record?.payerKey || payerKeyOf(record?.payer);
  const linked = !!((typeof record?.counterpartId === 'string' && record.counterpartId) ||
    (key && plain(links) && typeof links[key] === 'string' && links[key]));
  return linked && (!Array.isArray(actors) || isActorId(identityOf(record, links), actors));
};
const isIncome = record => record?.dir === 'in' && record?.category !== 'funding';
const isQualifiedIncome = (record, links) => isIncome(record) && !record.refund && identityOf(record, links) !== UNATTRIBUTED;
const sumDelta = record => record.refund ? -record.amountCents : record.amountCents;
// 每位已註明客戶在範圍內的淨收入：收入減同一客戶在範圍內的退款（退款按原收入 refundOf 歸屬）。
// 淨額不大於 0 的不算付款客戶（需求「業績數字的計法」；業績、目標進度共用，不另寫一套）。
// 一筆收入或退款所屬的收入：退款按原收入版本鏈的現行一版歸屬（嚴重缺陷 G1-05：原收入改了付款人後，退款仍扣舊付款人）
function incomeOwner(records) {
  const index = liveRecords(records).some(record => record.refund) ? chainIndex(records) : null;
  const currentOf = id => (index.confirmed.get(index.rootOf(id)) || []).filter(record => !record.refund).pop() || null;
  return record => record.refund && index ? currentOf(record.refundOf) || record : record;
}
function netByPayer(records, inRange, mainCurrency, links = {}) {
  const live = liveRecords(records), ownerOf = incomeOwner(records);
  const owner = record => identityOf(ownerOf(record), links);
  const groups = new Map();
  for (const record of live) {
    if (record.currency !== mainCurrency || !inRange(record) || !isIncome(record)) continue;
    const id = owner(record); if (id === UNATTRIBUTED) continue;
    if (!groups.has(id)) groups.set(id, { net: 0, records: [] });
    const group = groups.get(id);
    if (record.refund) group.net -= record.amountCents; else { group.net += record.amountCents; group.records.push(record); }
  }
  return new Map([...groups].filter(([, group]) => group.net > 0));
}
// 未被全數退款的已註明收入（對象付款次數、業務路徑「已付款」、回頭客用）
const isPaidIncome = (record, links, live, index) => isQualifiedIncome(record, links) && (!index || !refundState(record, live, index).full);
// 只在有退款紀錄時才建索引（沒有退款就不可能全數退款；免得每次計數都多做一次）
// 用完整紀錄建索引（含已作廢的前版），收入改版後仍連得回退款（嚴重缺陷 G1-05）
const refundIndex = records => liveRecords(records).some(record => record.refund) ? chainIndex(records) : null;

// 計算某月的主要貨幣指標及其他貨幣的提示數字。
// until：只計該日或之前的紀錄（同期比較用）；records 要是完整紀錄（含作廢的前版），退款才找得回現行付款人（J6 單元 E）
export function monthMetrics(records, month, mainCurrency, links = {}, { until = '' } = {}) {
  const result = { income: 0, expense: 0, net: 0, funding: 0, payers: 0, repeat: 0, avg: null, unattributed: 0, other: {} };
  const inPeriod = record => typeof record?.date === 'string' && record.date.startsWith(`${month}-`) && (!until || record.date <= until);
  const monthly = liveRecords(records).filter(inPeriod);
  const eligible = [];
  for (const record of monthly) {
    const bucket = record.currency === mainCurrency ? result : (result.other[record.currency] ||= { income: 0, expense: 0 });
    if (record.category === 'funding') { if (record.currency === mainCurrency) result.funding += sumDelta(record); continue; }
    if (record.dir === 'in') bucket.income += sumDelta(record);
    if (record.dir === 'out') bucket.expense += sumDelta(record);
    if (record.currency === mainCurrency && isQualifiedIncome(record, links)) eligible.push(record);
    if (record.currency === mainCurrency && isIncome(record) && !record.refund && identityOf(record, links) === UNATTRIBUTED) result.unattributed++;
  }
  result.net = result.income - result.expense;
  // 需求「業績數字的計法」：付款客戶＝本月收入減本月對該客戶的退款後仍大於 0；平均收入＝這些客戶的本月淨收入 ÷ 人數；
  // 回頭客＝付款客戶之中，本月最後一筆付款之前已有一筆未全數退款的收入。退款按原收入（refundOf）歸到同一客戶。
  const live = liveRecords(records), index = refundIndex(records);
  const paying = [...netByPayer(records, inPeriod, mainCurrency, links)];
  result.payers = paying.length;
  const allPaid = live.filter(record => record.currency === mainCurrency && isPaidIncome(record, links, live, index));
  result.repeat = paying.filter(([identity, g]) => {
    const last = (g.records.filter(record => isPaidIncome(record, links, live, index)).map(record => record.date).sort().at(-1)) || g.records.map(record => record.date).sort().at(-1);
    return allPaid.some(record => identityOf(record, links) === identity && record.date < last);
  }).length;
  result.avg = result.payers ? Math.round(paying.reduce((sum, [, g]) => sum + g.net, 0) / result.payers) : null;
  return result;
}

// J6 單元 B：本月收入、本月支出兩格實際計入的紀錄編號（條件同 monthMetrics：主要貨幣、未作廢、日期在本月內、注資不計），供頁面篩選。
export function monthCountedIds(records, month, mainCurrency) {
  const ids = { income: [], expense: [] };
  for (const record of liveRecords(records)) {
    if (record.currency !== mainCurrency || record.category === 'funding' || typeof record?.date !== 'string' || !record.date.startsWith(`${month}-`)) continue;
    if (record.dir === 'in') ids.income.push(record.id);
    if (record.dir === 'out') ids.expense.push(record.id);
  }
  return ids;
}

// 比較兩個月的同一數值。
export function compareMonths(cur, prev) {
  const now = typeof cur === 'number' ? cur : Number(cur?.income || 0);
  const before = typeof prev === 'number' ? prev : Number(prev?.income || 0);
  return { diff: now - before, pct: before === 0 ? null : (now - before) / Math.abs(before) };
}

// 由結束月份倒推指定數量的月份，結果由舊至新。
export function monthsBack(endMonth, n) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(endMonth || ''));
  if (!match || !Number.isInteger(n) || n < 1) return [];
  const out = [], end = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  for (let i = n - 1; i >= 0; i--) { const date = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1)); out.push(`${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`); }
  return out;
}

// 建立最近月份的趨勢資料。
export const trend = (records, endMonth, n, mainCurrency, links = {}) => monthsBack(endMonth, n).map(month => ({ month, ...monthMetrics(records, month, mainCurrency, links) }));

const shiftMonth = (month, delta) => {
  const match = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  if (!match || !Number.isInteger(delta)) return '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};
const lastDayOfMonth = month => {
  const match = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  return match ? new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate() : 0;
};
const emptyRunway = () => ({
  state: 'unset', balanceCents: 0, currency: '', asOf: '', stale: false,
  basisMonths: [], avgNetCents: 0, burnCents: 0, months: null, otherCurrencies: []
});

// 以最近完整月份的平均淨額，估算已確認現金結餘可支撐多久。
export function cashRunway(balance, records, today, mainCurrency) {
  if (!validateBalance(balance).ok || !validDate(today)) return emptyRunway();
  const expiryMonth = shiftMonth(String(balance.asOf).slice(0, 7), 1);
  const expiry = `${expiryMonth}-${String(Math.min(Number(String(balance.asOf).slice(8, 10)), lastDayOfMonth(expiryMonth))).padStart(2, '0')}`;
  const result = {
    ...emptyRunway(), state: 'noHistory', balanceCents: balance.amountCents, currency: balance.currency,
    asOf: balance.asOf, stale: dateNumber(today) > dateNumber(expiry)
  };
  if (mainCurrency && balance.currency !== mainCurrency) return { ...result, state: 'otherCurrency' };
  if (!mainCurrency) return result;

  const relevant = liveRecords(records).filter(record => record?.currency === mainCurrency && record.category !== 'funding' && validDate(record.date));
  if (!relevant.length) return result;
  const first = relevant.slice().sort((left, right) => left.date.localeCompare(right.date))[0];
  const startMonth = Number(first.date.slice(8, 10)) >= 8 ? shiftMonth(first.date.slice(0, 7), 1) : first.date.slice(0, 7);
  const endMonth = shiftMonth(today.slice(0, 7), -1);
  const basisMonths = monthsBack(endMonth, 3).filter(month => month >= startMonth);
  if (!basisMonths.length || !relevant.some(record => basisMonths.includes(record.date.slice(0, 7)))) return result;

  const totalNetCents = basisMonths.reduce((sum, month) => sum + monthMetrics(relevant, month, mainCurrency).net, 0);
  result.basisMonths = basisMonths;
  result.otherCurrencies = [...new Set(liveRecords(records)
    .filter(record => typeof record?.date === 'string' && basisMonths.includes(record.date.slice(0, 7)) && typeof record.currency === 'string' && record.currency !== mainCurrency)
    .map(record => record.currency))].sort();
  result.avgNetCents = Math.round(totalNetCents / basisMonths.length);
  if (totalNetCents >= 0) return { ...result, state: 'balanced' };
  result.burnCents = Math.round(-totalNetCents / basisMonths.length);
  result.months = Math.floor(balance.amountCents * 10 * basisMonths.length / -totalNetCents) / 10;
  return { ...result, state: 'months' };
}

// 比較本月截至今日與上月同日止的收入、支出及付款者指標。
export function samePeriodMetrics(records, today, mainCurrency, links = {}) {
  if (!validDate(today)) {
    const empty = monthMetrics([], '', mainCurrency, links);
    return { month: '', prevMonth: '', cutoff: '', cur: empty, curToDate: empty, prev: empty };
  }
  const month = today.slice(0, 7), prevMonth = shiftMonth(month, -1);
  const cutoff = `${prevMonth}-${String(Math.min(Number(today.slice(8, 10)), lastDayOfMonth(prevMonth))).padStart(2, '0')}`;
  // J6 單元 D：四格照需求「日期在本月內」計整月（連本月較後日子的紀錄，與類別及篩選同一口徑）；
  // 「上月同期」比較另算兩段同樣長短的日子：本月截至今日對上月同日
  return {
    month, prevMonth, cutoff,
    cur: monthMetrics(records, month, mainCurrency, links),
    curToDate: monthMetrics(records, month, mainCurrency, links, { until: today }),
    prev: monthMetrics(records, prevMonth, mainCurrency, links, { until: cutoff })
  };
}

// 計算一個目標由設定日到結束日的累計進度。
export function goalProgress(target, records, endDate, mainCurrency, links = {}) {
  const metric = target?.metric, from = String(target?.from || ''), end = String(endDate || '');
  let income = 0, expense = 0;
  const inRange = record => validDate(record.date) && record.date >= from && record.date <= end;
  for (const record of liveRecords(records)) {
    if (record.currency !== mainCurrency || !inRange(record)) continue;
    if (record.category === 'funding') continue;
    if (record.dir === 'in') income += sumDelta(record);
    if (record.dir === 'out') expense += sumDelta(record);
  }
  const payers = netByPayer(records, inRange, mainCurrency, links);
  const goal = metric === 'payers' ? Number(target?.count || 0) : Number(target?.amountCents || 0);
  const current = metric === 'income' ? income : metric === 'net' ? income - expense : metric === 'payers' ? payers.size : 0;
  return { metric, goal, current, ratio: goal > 0 ? Math.max(0, Math.min(1, current / goal)) : 0 };
}

// 列出尚未連到名單、貢獻最高的付款者；有名單按名單，沒有名單按連結，不看字首。
export function topUnlistedPayers(records, mainCurrency, links = {}, limit = 5, actors) {
  // J6 單元 E：退款歸屬與 netByPayer 共用 incomeOwner（按原收入版本鏈的現行一版）；名稱及是否已連到聯絡人逐筆按所屬收入判斷；
  // 已全數退款（淨收入 0 或以下）的客戶不列（待定清單 24.11）
  const ownerOf = incomeOwner(records), groups = new Map();
  for (const record of liveRecords(records)) {
    if (record.currency !== mainCurrency || !isIncome(record)) continue;
    const base = ownerOf(record), identity = identityOf(base, links);
    if (identity === UNATTRIBUTED || linkedToActor(base, links, actors)) continue;
    const item = groups.get(identity) || { name: '', payerKey: identity, totalCents: 0, date: '' };
    item.totalCents += sumDelta(record);
    if (String(record.date || '') >= item.date) { item.name = String(base.payer || ''); item.date = String(record.date || ''); }
    groups.set(identity, item);
  }
  return [...groups.values()].filter(item => item.totalCents > 0).sort((a, b) => b.totalCents - a.totalCents || a.payerKey.localeCompare(b.payerKey)).slice(0, limit)
    .map(({ name, payerKey, totalCents }) => ({ name, payerKey, totalCents }));
}

// 計算一位名單對象的已付款次數及總額。
export function payerStats(records, counterpartId, links = {}, mainCurrency) {
  let count = 0, totalCents = 0;
  const live = liveRecords(records), index = refundIndex(records);
  for (const record of live) if (record.currency === mainCurrency && isPaidIncome(record, links, live, index) && identityOf(record, links) === counterpartId) { count++; totalCents += refundState(record, live, index).remainingCents; }
  return { count, totalCents, currency: mainCurrency };
}

// 找出已有證據的名單付款；有名單按名單，沒有名單按連結，不看字首。
export function pipelinePaidIds(records, links = {}, actors) {
  const ids = new Set();
  const live = liveRecords(records), index = refundIndex(records);
  for (const record of live) if (isPaidIncome(record, links, live, index) && hasEvidence(record)) {
    if (linkedToActor(record, links, actors)) ids.add(identityOf(record, links));
  }
  return ids;
}

// 按 CrewZero 的簡短格式顯示以分為單位的金額。
export function formatMoney(cents, currency) {
  const amount = Number(cents || 0), sign = amount < 0 ? '-' : '', abs = Math.abs(Math.trunc(amount));
  const whole = Math.floor(abs / 100).toLocaleString('en-US'), decimal = abs % 100;
  const number = whole + (decimal ? `.${String(decimal).padStart(2, '0')}` : '');
  const prefix = { HKD: 'HK$', USD: 'US$', TWD: 'NT$', CNY: 'RMB ' }[currency] || `${currency || '---'} `;
  return `${sign}${prefix}${number}`;
}

// 依原始欄名穩定產生匯入對應表編號。
export function mapIdFor(headers) {
  const text = asArray(headers).map(value => String(value)).sort((a, b) => a.localeCompare(b)).join('\u0000');
  return `map-${crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 8)}`;
}

// 建立匯入列的重複判斷鍵。
export function importKeyOf(draft, mapId, occurrence = 1) {
  const order = String(draft?.orderNo || '').trim();
  if (order) return `${mapId}|o|${order}`;
  return `${mapId}|h|${draft?.date || ''}|${draft?.amountCents || ''}|${draft?.currency || ''}|${draft?.dir || ''}|${payerKeyOf(draft?.payer)}|${payerKeyOf(draft?.what)}|#${occurrence}`;
}

// 為匯入草稿標示可入帳、重複、已見、缺資料或已取消的狀態。
export function classifyImportRows(drafts, existing, { mapId } = {}) {
  const all = asArray(existing), seen = new Map();
  const groups = new Map();
  for (const record of all) if (record?.importKey) {
    if (!groups.has(record.importKey)) groups.set(record.importKey, []);
    groups.get(record.importKey).push(record);
  }
  for (const [key, group] of groups) {
    if (group.some(record => record.status === 'confirmed') || !group.some(record => record.status === 'void' && record.voidReason === '撤銷匯入'))
      seen.set(key, new Set(group.map(record => chainRootId(record.id, all))).size);
  }
  const occurrences = new Map();
  return asArray(drafts).map(draft => {
    const fingerprint = `${draft?.date || ''}|${draft?.amountCents || ''}|${draft?.currency || ''}|${draft?.dir || ''}|${payerKeyOf(draft?.payer)}|${payerKeyOf(draft?.what)}`;
    const occurrence = (occurrences.get(fingerprint) || 0) + 1; occurrences.set(fingerprint, occurrence);
    const importKey = importKeyOf(draft, mapId, occurrence);
    let status = 'ok', reason = '', seenCount = 0;
    if (draft?.cancelled) { status = 'cancelled'; reason = String(draft.cancelReason || '此行已取消'); }
    else {
      const dir = draft?.dir, problems = [];
      if (!validDate(draft?.date)) problems.push('日期');
      if (!Number.isSafeInteger(draft?.amountCents) || draft.amountCents <= 0) problems.push('金額');
      if (!['in', 'out'].includes(dir)) problems.push('方向');
      if (!/^[A-Z]{3}$/.test(String(draft?.currency || ''))) problems.push('貨幣');
      if (!CATEGORIES[dir]?.includes(draft?.category)) problems.push('類別');
      if (typeof draft?.payer !== 'string' || Array.from(draft.payer).length > 80) problems.push('對方');
      if (typeof draft?.what !== 'string' || Array.from(draft.what).length > 120) problems.push('說明');
      if (problems.length) { status = 'incomplete'; reason = `資料不全：${problems.join('、')}`; }
      else if (seen.has(importKey)) { status = 'seen'; seenCount = seen.get(importKey); reason = `已匯入過 ${seenCount} 筆`; }
    }
    if (status === 'ok') {
      // CSV 匯入規則維持 0.43.0（規格 9.1「CSV 匯入不變」）：金額日期相近（與收據重複提示的金額層同一條 sameAmountNear），而雙方對方不衝突
      const duplicate = all.some(record => {
        if (!sameAmountNear(draft, record, 3)) return false;
        const oldOrder = /^([^|]+)\|o\|(.+)$/.exec(String(record.importKey || ''));
        const newOrder = String(draft.orderNo || '').trim();
        if (oldOrder && oldOrder[1] === String(mapId) && newOrder && oldOrder[2] !== newOrder) return false;
        const draftPayerKey = payerKeyOf(draft?.payer);
        const recordPayerKey = payerKeyOf(record?.payer) || payerKeyOf(record?.payerKey);
        return !(draftPayerKey && recordPayerKey && draftPayerKey !== recordPayerKey);
      });
      if (duplicate) { status = 'dup'; reason = '日期相近而方向、金額及貨幣相同，可能重複'; }
    }
    return { draft, importKey, status, reason, seenCount, include: status === 'ok' };
  });
}
