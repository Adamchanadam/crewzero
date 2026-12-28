// J2 根修 P1「先研究」：哪些工作附研究說明、問題包每條一般問題的 basis 核對（純函數，不讀寫檔）。
// 做法及驗收：evidence/J2/W1/根修-做法及驗收.md P1；需求規則 R16。
export const RESEARCH_HEADING = '## 先研究，才問、才交';
// 每日工作（連其重寫）、臨時工作及答題後續附研究說明。
// 研究入口（附「先研究，才問、才交」的工作；P18c 代讀網頁亦照此定要研究的工作）：唯一定義
export const isResearchEntry = job => { const j = job || {}; return ['rhythm', 'qa-rewrite', 'ask-continue'].includes(j.type) || (j.type === 'note' && j.noteType === 'adhoc'); };
export function needsResearchRules(job, taskText = '') {
  return isResearchEntry(job) && !String(taskText || '').includes(RESEARCH_HEADING);
}
// 外殼只在會收問題包的入口核對（qa-rewrite 是重寫產出，不收題）
export const gatesQuestions = job => !!job && (['rhythm', 'ask-continue'].includes(job.type) || (job.type === 'note' && job.noteType === 'adhoc'));

export const FOUNDER_ONLY_WHY = ['intent', 'private', 'commitment'];
const isUrl = s => typeof s === 'string' && /^https?:\/\/[^\s]+\.[^\s]+/.test(s.trim());
// 每條不帶 propose 的題要有 basis；提議題由外殼按規則出題（只可採用或不採用，屬創辦人決定），不在此核對
export function basisProblems(raw) {
  const qs = raw && Array.isArray(raw.questions) ? raw.questions : [];
  const out = [];
  qs.forEach((q, i) => {
    if (!q || typeof q !== 'object' || q.propose) return;
    const b = q.basis, id = String(q.id || `#${i + 1}`);
    if (!b || typeof b !== 'object') return out.push({ id, reason: '缺少 basis' });
    if (b.kind === 'founderOnly') { if (!FOUNDER_ONLY_WHY.includes(b.why)) out.push({ id, reason: 'founderOnly 要寫 why（intent、private 或 commitment）' }); return; }
    if (b.kind === 'researched') { if (!Array.isArray(b.sources) || !b.sources.some(isUrl)) out.push({ id, reason: 'researched 要附網址' }); return; }
    if (b.kind === 'estimate') { if (!String(b.formula || '').trim()) out.push({ id, reason: 'estimate 要寫算式' }); return; }
    out.push({ id, reason: 'basis 的 kind 只可以是 founderOnly、researched 或 estimate' });
  });
  return out;
}
// 只拿走不合的題，其餘照留（不丟整包）
export function dropQuestions(raw, ids) {
  const set = new Set(ids);
  return { ...raw, questions: (raw.questions || []).filter((q, i) => !set.has(String((q && q.id) || `#${i + 1}`))) };
}
// 補寫 basis 的段落（合併補寫用）及單獨補寫說明（只改 out/ask.json）
export function basisFixLines(problems) {
  return ['`out/ask.json` 有些題沒有寫明屬哪一類（見下）。為這些題加上 `basis`；查得到的事應先查，再把題改成在候選中揀（`researched`，附網址），或把題拿走並在產出寫明查到的結果。不要改其他題。', '',
    '`basis` 寫法：只有創辦人知道或要他定 `{ "kind": "founderOnly", "why": "intent" | "private" | "commitment" }`；已研究 `{ "kind": "researched", "sources": ["https://…"] }`；推算 `{ "kind": "estimate", "formula": "算式及數字出處" }`。', '',
    ...problems.map(p => `- \`${p.id}\`：${p.reason}`), ''];
}
export function basisFixTask(problems) {
  return ['# 這次的工作：為問題包補寫 basis', '', '只改 `out/ask.json`，不要改其他檔。', '', ...basisFixLines(problems)].join('\n');
}

// 研究深度（2026-12-01 作戰簡報走查：兩份簡報「先做功課」都只得 1 分，多處只見搜尋摘要；字句管不到，加程式一層）
// 收據 research：這一步要查的每件事，kind 為 public（公開查得到）／founderOnly／estimate／unverified（查過但未能核實，簡報照實寫明）。
// 只在可讀網頁（search+read）時核對：public 項要有網址，而且該網址在 out/sources.json 標為讀過全文。回問題清單。
export const RESEARCH_KINDS = ['public', 'founderOnly', 'estimate', 'unverified', 'record', 'notApplicable'];   // record：紀錄已有，不用查；notApplicable：方法卡的必看項目不適用（附 why）
// unverified 要寫 tried（實際查過的搜尋字眼或網址），不可不查就標未能核實（第三輪走查：只搜尋 1 次就把 3 項標未能核實）；
// searches（這件工作實際網上搜尋次數，量不到即 null）加讀過全文的頁數，要不少於 public 及 unverified 項數。
export function researchDepthProblems(receipt, sources, access, searches = null) {
  if (access !== 'search+read' || !receipt) return [];
  const list = Array.isArray(receipt.research) ? receipt.research : null;
  if (!list) return [{ item: '', reason: 'missingResearch' }];
  const read = new Set((Array.isArray(sources) ? sources : []).filter(s => s && s.fullText === true && isUrl(s.url)).map(s => String(s.url).trim()));
  const out = [];
  let lookups = 0;
  list.forEach((r, i) => {
    const item = String((r && r.item) || `#${i + 1}`).slice(0, 80);
    if (!r || !RESEARCH_KINDS.includes(r.kind)) return out.push({ item, reason: 'badKind' });
    if (r.kind === 'public' || r.kind === 'unverified') lookups++;
    if (r.kind === 'public' && !(isUrl(r.url) && read.has(String(r.url).trim()))) out.push({ item, reason: 'notRead' });
    // 試過三種不同字眼或來源才算查過（ai-research-step.md；第五輪走查多項只試一種）
    if (r.kind === 'unverified' && new Set((Array.isArray(r.tried) ? r.tried : []).map(t => String(t || '').trim()).filter(Boolean)).size < 3) out.push({ item, reason: 'notTried' });
  });
  if (Number.isFinite(searches) && searches + read.size < lookups) out.push({ item: '', reason: 'tooFewLookups', need: lookups, did: searches + read.size });
  return out;
}
// 估計的情境及原文（2026-12-03，每日工作全新評審三次不過，顧問根修）：三次的計算錯處（只算一款豆、漏運費、錯價段、丟「如需」條件）
// 全落在估計免檢區——數字在來源找得到，但數字的條件在它被用的情境不成立。每項估計要寫 scenario（這個數在甚麼數量、地區、次數或選項下成立）；
// 算式用了創辦人文件或網頁上的數時，terms 要逐字引用所用的條款或價目（連條件），外殼在文件、來源及紀錄逐字核對。不認行業。
// docText：創辦人文件原文及來源取用的事實（用來認「算式用了文件的數」）；allText：可引用的全部原文（文件、來源、紀錄、公司概覽）。
const normQ = s => String(s == null ? '' : s).normalize('NFKC').replace(/[\s|*`>#]/g, '');
const numsIn = s => String(s == null ? '' : s).normalize('NFKC').match(/\d+(?:\.\d+)?/g) || [];
const bigNum = n => (n.includes('.') || n.length >= 2) && !/^(?:19|20)\d\d$/.test(n);
export const ESTIMATE_WHY = {
  noScenario: '估計沒有寫情境（scenario：這個數在甚麼數量、地區、次數或選項下成立）',
  noTerms: '估計用了創辦人文件或網頁上的數，但沒有逐字引用所用的條款或價目（terms，連條件）',
  termNotVerbatim: '引用的條款在創辦人文件、來源或紀錄找不到逐字原文：照原文整句抄（連「如需」「未滿」「九龍及港島」一類條件），不要改寫或只抄一半'
};
export function estimateProblems(items, { docText = '', allText = '' } = {}) {
  const docNums = new Set(numsIn(docText).filter(bigNum)), all = normQ(allText), out = [];
  (Array.isArray(items) ? items : []).forEach((it, i) => {
    if (!it || it.kind !== 'estimate') return;
    const item = String(it.item || `#${i + 1}`).slice(0, 80);
    if (!String(it.scenario || '').trim()) out.push({ item, reason: 'noScenario' });
    const terms = (Array.isArray(it.terms) ? it.terms : []).map(t => String(t == null ? '' : t).trim()).filter(Boolean);
    const used = [...new Set(numsIn(it.formula).filter(n => bigNum(n) && docNums.has(n)))];
    if (!terms.length && used.length) out.push({ item, reason: 'noTerms', nums: used.slice(0, 5) });
    for (const t of terms) { const q = normQ(t); if (q.length < 6 || !all.includes(q)) out.push({ item, reason: 'termNotVerbatim', term: t.slice(0, 60) }); }
  });
  return out;
}
// 公開項的逐字引句（2026-12-08 J2 廣度第三輪根修：餐廳 1 網1 把撥款文件的銀行戶口要求合寫入開戶要求頁一列，經裁定會令人做錯；
// 根因：公開項只交自由文字 finding，程式不看，卻照印入今日資料。改為 quotes 逐字抄該網址那一頁的句子，按同一網址在 sources.json facts 逐字核對；
// 核對不過的句子由 verifiedQuotes 拿走，不印給創辦人。只核對 Zero 自己抄的來源紀錄，不是原頁：頁面照實標「程式未對原頁」）
const urlKey = u => String(u == null ? '' : u).trim();
const factsByUrl = sources => { const m = new Map(); for (const s of Array.isArray(sources) ? sources : []) { if (!s || s.fullText !== true || !isUrl(s.url)) continue;   // 只認讀過全文的來源（只見搜尋摘要的不算原頁句子）
    const f = Array.isArray(s.facts) ? s.facts.join('\n') : String(s.facts == null ? '' : s.facts); m.set(urlKey(s.url), normQ((m.get(urlKey(s.url)) || '') + '\n' + f)); } return m; };
const onPage = (page, q) => { const n = normQ(q); return !!(page && n && page.includes(n)); };   // 正規化後為空的引句（例如只有 **）不算
const quotesOf = it => (Array.isArray(it && it.quotes) ? it.quotes : []).map(q => String(q == null ? '' : q).trim()).filter(Boolean);
export const QUOTE_WHY = {
  noQuotes: '公開查得到的項目沒有逐字引句（quotes：照原文抄下這一項網址那一頁所用的句子）',
  quoteNotOnPage: '引句在 sources.json 同一網址的 facts 找不到逐字原文：照該頁原文整句抄，並抄入該網址的 facts；別頁的事另開一項',
  absentClaim: '解讀（finding）寫了原頁「沒有提及／說明」一類：你只讀了該頁的一部分，改寫成「Zero 讀的部分未見……，要問對方或另查」；講公司紀錄沒有寫的不用改'
};
// 2026-12-08 廣度第四輪根修：長者網3 解讀寫「沒有提及第三者責任」，原頁第 3.8 條其實有，三位核對者兩位判會令人做錯。
// 只看字眼、不判真假：公開項的解讀按句號分句，句內有「沒有／未有／並無／並未／未曾（中間可隔四字以內，例如「沒有明確說明」）+ 提及／提到／說明／寫明／列明／註明／指明」、
// 「未提及」一類或「並無相關」即算；否定詞之前八字內講「紀錄」「概覽」（講公司紀錄沒有寫）或緊接「如／若」（轉述條件）的不算。
const ABSENT = /(?:沒有|未有|並無|並未|未曾|沒)[^，。；,;]{0,4}?(?:提及|提到|說明(?!書)|寫明|列明|註明|指明|講明)|未(?:提及|提到|說明(?!書)|寫明|列明|註明|指明)|並無相關/g;
export const absentClaimIn = finding => String(finding == null ? '' : finding).split(/[。；;\n]/).some(c => [...c.matchAll(ABSENT)].some(m => { const before = c.slice(0, m.index); return !/(紀錄|概覽)[^。；]{0,8}$/.test(before) && !/[如若]$/.test(before); }));
export function publicQuoteProblems(items, sources) {
  const facts = factsByUrl(sources), out = [];
  (Array.isArray(items) ? items : []).forEach((it, i) => {
    if (!it || it.kind !== 'public') return;
    const item = String(it.item || `#${i + 1}`).slice(0, 80), qs = quotesOf(it);
    if (absentClaimIn(it.finding)) out.push({ item, reason: 'absentClaim' });
    if (!qs.length) return out.push({ item, reason: 'noQuotes' });
    const page = facts.get(urlKey(it.url)) || '';
    qs.forEach((q, n) => { if (!onPage(page, q)) out.push({ item, reason: 'quoteNotOnPage', nth: n + 1 }); });   // 不帶引句原文：核對不過的句子不印給創辦人
  });
  return out;
}
// 寫入主資料夾前：公開項只留按同一網址核對得到的引句；拿走的另記 quotesDropped（句數），資料包照實寫明
export function verifiedQuotes(items, sources) {
  const facts = factsByUrl(sources);
  return (Array.isArray(items) ? items : []).map(it => {
    if (!it || it.kind !== 'public') return it;
    const { quotesDropped, absentClaim, ...base } = it;   // Zero 自己寫的 quotesDropped、absentClaim 一律拿走，只留程式算的
    const rest = absentClaimIn(it.finding) ? { ...base, absentClaim: true } : base;   // 補查後仍寫「原頁沒有」：資料包在來源標示加註
    if (!Array.isArray(it.quotes)) return rest;
    const page = facts.get(urlKey(it.url)) || '', qs = quotesOf(it), ok = qs.filter(q => onPage(page, q));
    return { ...rest, quotes: ok, ...(qs.length - ok.length ? { quotesDropped: qs.length - ok.length } : {}) };
  });
}
