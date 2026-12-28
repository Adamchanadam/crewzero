// CrewZero 紅藍對打（辯論）同轉強：場次、記分、關鍵時刻、格式核對、轉強卡核對、問題包（唯一計算處）。
// 監察台（經 brain-lib）、Founder Desk（經伺服器）、外殼（run.mjs）都用呢度；伺服器只讀。
// 設計：docs/plan/DESIGN-debate-and-strengthen-2026-10-27.md；檔案格式：試驗資料夾 wargame/FORMAT.md，原型多出嘅可選欄見 debate-format.md。
// 規則：辯論、反駁、裁判、轉強全部係「AI 建議 · 未確認」，唔算證據；記分只供畫面，唔入進度、唔觸發特效。
// 場次存放：
//   舊場：生意大腦來源資料夾嘅 wargame/（示範 data/brain/wargame；真實 = 試驗資料夾/wargame），唯讀
//   新場：<資料夾>/debates/<場次 id>/（外殼寫）；舊場嘅創辦人回應同外殼產出寫喺 <資料夾>/debates/<舊場 id>/，讀時優先
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readJSON, localIso, NAMES } from './ask-lib.mjs';
import { readDisplay, deCodeJSON, folderAssumptions, clipProse } from './plain-lib.mjs';
import { findQuote } from './page-text.mjs';
import { proposalShown } from './proposal-lib.mjs';
import { readCanvasFile } from './canvas-store.mjs';
const CANVAS_LIB = createRequire(import.meta.url)('./canvas-lib.js');

export const TOPIC_TYPES = ['business', 'strategy', 'pricing', 'partner', 'pitch', 'milestone'];
// 整體生意、策略、伙伴提案用全場（加藍方反駁）；其餘細題目用快打（設計稿 1.3，主線按推薦）
const FULL = ['business', 'strategy', 'partner'];
export const formatFor = type => FULL.includes(type) ? '全場' : '快打';
export const passesFor = format => format === '全場' ? ['blue', 'red', 'rebuttal', 'judge'] : ['blue', 'red', 'judge'];
const SECOND_HALF = ['strengthen', 'reattack-red', 'reattack-judge'];
// 每段通常多久（唯一一處；秒）：由工作紀錄 runs.log 的起訖計的中位數，2026-12-22 計——
// 藍 10 次、紅 10、反駁 9、裁判 10、重判 4、轉強 11、再攻紅 12、再攻裁判 12。畫面的「通常約 n」全部由它換算
export const PASS_SECONDS = { blue: 93, red: 149, rebuttal: 24, judge: 321, rejudge: 50, strengthen: 127, 'reattack-red': 27, 'reattack-judge': 51 };
export const secondsFor = passes => passes.reduce((n, p) => n + (PASS_SECONDS[p] || 0), 0);
// 開場頁用：這種賽制各步要多久、你回應後再要多久
export const planOf = format => ({ steps: passesFor(format).map(p => ({ pass: p, seconds: PASS_SECONDS[p] })), seconds: secondsFor(passesFor(format)), later: secondsFor(SECOND_HALF) });
// 紅方預設席位（設計稿 1.1、1.2；畫面可以加減，上限六席）
export const SEATS = {
  business: ['付款者', '買家或使用者', '伙伴或渠道', '競爭者', '投資者'],
  strategy: ['付款者', '伙伴或渠道', '競爭者', '投資者'],
  pricing: ['付款者', '採購或審批者', '競爭者', '投資者'],
  partner: ['伙伴本人', '伙伴的競爭者', '我方其他伙伴', '投資者'],
  pitch: ['投資者聽眾', '客戶聽眾', '競爭者'],
  milestone: ['該里程碑的外部角色', '競爭者', '投資者']
};
export const LEVELS = { easy: '溫和', normal: '一般', hard: '嚴厲' };
export const VERDICTS = ['企得住', '受傷', '倒下'];
export const HANDLING = ['修正', '反轉做優勢', '先驗證', '接受並監察'];
export const CELLS = ['客戶群', '對方的問題', '現有替代方案', '價值主張', '渠道', '客戶關係', '收入', '關鍵資源', '關鍵活動', '關鍵伙伴', '成本', '產品要求', '外部角色'];
export const CARD_STATUS = ['擬議', '已採用', '已改處理', '唔採用'];
export const HARD_CAP = 11;
// 判決規則版本：2＝判決只看論證，證據級另列（創辦人 2026-12-14 16:0x）；3＝每擊分三層（致命、可以接受、錦上添花），論點判決由程式推出（創辦人 2026-12-20）；舊場沒有記即 1
export const JUDGE_RULES = 3;
export const TIERS = ['致命', '可以接受', '錦上添花'];
const SEV = ['高', '中', '低'];
const POINTS = { '企得住': 2, '受傷': 1, '倒下': 0 };
const okId = id => /^[\w-]{1,40}$/.test(String(id || ''));
const txt = (x, n) => typeof x === 'string' && x.trim() ? x.trim().slice(0, n) : '';
// J4 單元 B：敘述欄超長退到句末並寫明其後未顯示（只限字串；編號、網址、身份、陷阱、改前改後格照用 txt）
const prose = (x, n) => typeof x === 'string' && x.trim() ? clipProse(x, n) : '';
const arr = x => Array.isArray(x) ? x : [];
// J4 過關核對同類掃查（2026-12-15）：程式手上已有原文的，照紀錄印，不用 Zero 自寫的版本
// 生意模式格的「改前」照公司概覽原文（先找「生意模式圖」一節，再找全頁）；找不到留空。Zero 曾把另一欄的字寫成改前。
const PAGE_CELL = { 客戶群: '客戶', 價值主張: '價值', 產品要求: '產品或服務的要求與特色' };
// Zero 讀的是概覽，會寫概覽顯示的格名：正名或概覽顯示名完全相同才收，一律存正名（結局、轉強卡、修訂草案共用）；認不得回空字串
export const cellName = x => { const s = txt(x, 40); return CELLS.includes(s) ? s : Object.keys(PAGE_CELL).find(k => PAGE_CELL[k] === s) || ''; };
// 格名對生意模式圖的寫入目標，只在這裏定義；「產品要求」「外部角色」不在圖上，沒有目標，採用時不寫入
export const CELL_TARGET = { 客戶群: 'customer', 對方的問題: 'customer.problem', 現有替代方案: 'customer.alternatives', 價值主張: 'value', 渠道: 'channel', 客戶關係: 'relationship', 收入: 'revenue', 關鍵資源: 'resources', 關鍵活動: 'activities', 關鍵伙伴: 'partners', 成本: 'cost' };
// Zero 只交要換走的一段（old）及新寫法（new）；整格改前改後由程式以未截短的原文砌出（canvas-lib patchCell）。裁判策略及轉強卡同一做法。對不上的照留，how 寫明，採用時不寫入
function changeOf(x, page, canvas) {
  const cell = cellName(x && x.cell), raw = k => typeof (x && x[k]) === 'string' ? x[k].trim() : '', old = raw('old'), next = CANVAS_LIB.oneLine(x && x.new);
  if (!cell || (!old && !next)) return null;
  const target = CELL_TARGET[cell], before = target && canvas ? CANVAS_LIB.cellText(canvas, target) : typeof page === 'string' ? pageCellText(page, cell) : '';
  const made = next.length > 200 ? { how: 'long' } : CANVAS_LIB.patchCell(before, { old, new: next }), ok = CANVAS_LIB.patched(made);
  return { cell, before, after: ok ? made.text : prose(next, 200), old: ok ? old : prose(old, 300), new: ok ? next : prose(next, 200), how: made.how };
}
// 採用這張卡會不會寫入生意模式圖（題目、題包說明、結果句及畫面都只問這裏）：回要寫入的一格，不會寫就回 null
export const adoptWrites = c => c && ['修正', '反轉做優勢'].includes(c.handling) ? arr(c.changes).find(x => x && CELL_TARGET[x.cell] && ['add', 'replace', 'remove'].includes(x.how)) || null : null;
// 採用轉強卡寫入生意模式圖所用的建議編號：每張卡固定一個，重做不會重複寫
export const cardSugId = (matchId, cardId) => 'ds-' + matchId + '-' + cardId;
// 採用這張卡而不寫入的原因（字句鍵）；會寫入或沒有改格的回空字串
export function whyNotWrite(c) {
  const x = arr(c && c.changes)[0], U = NAMES.ui;
  if (!x || !x.how || adoptWrites(c)) return '';
  return !CELL_TARGET[x.cell] ? U.cvNo_off : U['cvNo_' + x.how] || NAMES.t('cvNo_handling', { h: c.handling });
}
// 採用這張卡會不會寫入圖的一句（題目及紅藍對打頁共用）；沒有改格或舊場次回空字串
export const adoptNote = c => { const why = whyNotWrite(c); return adoptWrites(c) ? NAMES.ui.cvAdoptWrites : why ? NAMES.t('cvAdoptOnly', { why }) : ''; };
export function pageCellText(page, cell) {
  const label = PAGE_CELL[cell] || cell, lines = String(page || '').split(/\r?\n/), at = lines.findIndex(l => /^##\s+生意模式圖/.test(l));
  const pick = list => (list.find(l => l.startsWith('- ' + label + '：')) || '').slice(label.length + 3).trim();
  const canvas = at < 0 ? [] : lines.slice(at + 1, (i => i < 0 ? lines.length : at + 1 + i)(lines.slice(at + 1).findIndex(l => /^##\s/.test(l))));
  return prose(pick(canvas) || pick(lines), 300);
}
// 出處標籤（J4 過關核對根修，創辦人 2026-12-15 揀 A）：「誰說的」由程式按公司概覽紀錄定，Zero 只寫條目編號，不再按字眼猜。
// 公司概覽每條項目的來源只在 pageItemSource 定（run.mjs confirmedMarkdown 編號時用）；編號換標籤只在 resolveSource。
export const SRC = Object.fromEntries(['you', 'doc', 'ok', 'ai', 'read'].map(k => [k, NAMES.SRC[k].text]));
const SRC_RANK = NAMES.SRC.order.map(k => SRC[k]);
export const weakestSource = list => list.filter(s => SRC_RANK.includes(s)).sort((a, b) => SRC_RANK.indexOf(a) - SRC_RANK.indexOf(b))[0] || SRC.read;
// 只有紀錄存有創辦人親手輸入的文字才是「你原話」（確認單親手改的欄、創辦人備註、公司資料清單親手填的）；不認得的一律保守。
// kind：founder 創辦人親手寫；guess「Zero 假設」一節；depth「為甚麼」答案（Zero 推斷同 dash-lib depthOf assumed）；open 未定或未答；unconfirmed Zero 建議而你未揀；confirmed 程式按已確認紀錄寫的句
export function pageItemSource({ founderTyped = false, origin = '', canvasTag = '', kind = '' } = {}) {
  if (founderTyped || kind === 'founder') return SRC.you;
  if (kind === 'guess' || (kind === 'depth' && origin === 'ai')) return SRC.read;
  if (kind === 'open' || kind === 'unconfirmed' || origin === 'missing' || canvasTag === 'open') return SRC.ai;
  // 生意模式圖 mine 同時包括文件預填（canvas-lib originTag）及創辦人改格，分不出即保守當文件預填（審閱 2026-12-15）
  if (origin === 'doc' || canvasTag === 'mine') return SRC.doc;
  if (kind === 'confirmed' || origin === 'ai' || origin === 'default' || canvasTag === 'pick' || canvasTag === 'zero') return SRC.ok;
  return SRC.read;
}
// Zero 寫「概覽 P3、P7」「外部 [n]」（兩種可並列，各最多 3 個）或「Zero 解讀」；extra 是該欄另准的固定字（反駁「無」）。
// 引用之外同時寫「Zero 解讀」（一半有依據、一半是推測）：引用照留，標籤取最弱的「Zero 解讀」。
// 逐段解析：概覽引文存 sourceRefs（標籤只在引文之間取最弱），外部編號存 sourceExt，兩種不互排強弱。sourceNs 有給時，外部編號要在該回合來源之內。
// 任何一段認不得、編號對不上、自由文字或舊寫法，整條「Zero 解讀」並經 warn 提示；回傳 { source, sourceRefs?, sourceExt? }
export function resolveSource(raw, items, warn = () => {}, extra = [], sourceNs = null) {
  const s = txt(raw, 120), ids = [], ext = [];
  if (extra.includes(s) || s === SRC.read) return { source: s };
  let kind = '', good = !!s, own = false;
  for (const part of s.split(/\s*[、,，;；]\s*/)) {
    if (part === SRC.read) { own = true; continue; }
    const m = /^(概覽|外部(?:事實)?)?\s*(?:\[(\d{1,3})\]|\[?(P\d{1,3})\]?)$/.exec(part);
    if (m && m[1]) kind = m[1][0];
    if (!m || kind !== (m[3] ? '概' : '外')) { good = false; break; }
    if (m[3]) ids.push(m[3]); else if (!ext.includes(Number(m[2]))) ext.push(Number(m[2]));
  }
  const refs = ids.map(id => arr(items).find(x => x.id === id));
  if (!good || ids.length > 3 || ext.length > 3 || !refs.every(Boolean) || (sourceNs && ext.some(n => !sourceNs.includes(n)))) { warn(s); return { source: SRC.read }; }
  return { source: own ? SRC.read : refs.length ? weakestSource(refs.map(r => r.source)) : s,
    ...(refs.length ? { sourceRefs: refs.map(r => ({ id: r.id, field: txt(r.field, 60), text: txt(r.text, 400), source: r.source })) } : {}), ...(ext.length ? { sourceExt: ext } : {}), ...(own ? { sourceOwn: true } : {}) };
}

/* ---------- 全場來源編號（J4 過關核對，創辦人 2026-12-15「照做」） ---------- */
// 每個回合的 AI 各自編來源號，同一個「外部 [1]」會指不同網頁。外殼收件時按網址換成全場一套編號（numberRound），存檔標 numbering: 'match'。
// 來源表不另存：讀場次時由各回合檔案的 sources 合成（foldSources）。舊場次沒有標記，只在讀取時推算，不改檔；對不上的寫明沒有出處紀錄，不猜。
const REF = /外部(事實|來源)?\s*(\[\d{1,3}(?:\s*[、,，]\s*\d{1,3})*\](?:[\s、,，;；及和與/&]*\[\d{1,3}(?:\s*[、,，]\s*\d{1,3})*\])*)/g;
const refNums = t => [...String(t || '').matchAll(REF)].flatMap(m => m[2].match(/\d+/g).map(Number));
export const NO_REF = '外部［沒有出處紀錄］';
const urlKey = u => { try { const x = new URL(String(u)); return x.host.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + x.search; } catch { return ''; } };
const validSource = s => !!(s && typeof s === 'object' && !Array.isArray(s) && txt(s.title, 160) && /^https?:\/\//.test(String(s.url || '')));
const refText = (s, resolve, none) => s.replace(REF, (_, word, list) => { const ns = list.match(/\d+/g).map(n => resolve(Number(n))), known = ns.filter(Boolean); return [known.length ? '外部' + (word || '') + ' ' + known.map(n => '[' + n + ']').join('、') : '', known.length < ns.length ? none : ''].filter(Boolean).join('、'); });
// 網址、標題、概覽引文原文不動；sourceExt、裁判的 factChecks 及 checks 是數字編號，一併換
function renumber(v, resolve, none = NO_REF, key = '') {
  if (typeof v === 'string') return ['url', 'title', 'quote', 'passage', 'heading'].includes(key) ? v : refText(v, resolve, none);
  if (!v || typeof v !== 'object' || key === 'sourceRefs' || key === 'evidenceRefs') return v;
  if (key === 'sourceExt') return arr(v).map(n => resolve(Number(n))).filter(Boolean);
  if (key === 'checks') return arr(v).filter(Boolean).map(x => ({ ...renumber(x, resolve, none), n: resolve(Number(x.n)) || 0 }));   // 對不上編號的照留，收件時寫明沒有出處
  if (key === 'factChecks') return arr(v).filter(Boolean).map(x => ({ ...renumber(x, resolve, none), n: resolve(Number(x.n)) })).filter(x => x.n);
  if (Array.isArray(v)) return v.map(x => renumber(x, resolve, none));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renumber(x, resolve, none, k)]));
}
// 把一張來源表併入另一張：同一編號只留一項；其後有回合讀過全文的，以讀過全文那項為準
export function mergeSources(book, list) {
  const out = arr(book).map(s => ({ ...s }));
  for (const s of arr(list)) { if (!s) continue; const e = out.find(x => x.n === s.n); if (!e) out.push({ ...s }); else if (s.fullText === true && e.fullText !== true) Object.assign(e, s); }
  return out;
}
// 一張自編號的來源表對到全場編號：同一頁用原有編號，新頁接住最大號；同一自編號指兩頁即作廢（null）
function ownNumbers(list, book, valid) {
  const own = new Map(), pages = [...book], sources = [];
  arr(list).slice(0, 30).forEach((s, i) => {
    const local = Number(s && s.n) || i + 1;
    if (!valid(s)) { own.set(local, null); return; }
    const key = urlKey(s.url);
    let page = key ? pages.find(x => urlKey(x.url) === key) : null;
    if (!page) { page = { ...s, n: Math.max(0, ...pages.map(x => Number(x.n) || 0)) + 1 }; pages.push(page); }
    own.set(local, own.has(local) && own.get(local) !== page.n ? null : page.n);
    if (!sources.some(x => x.n === page.n)) sources.push({ ...s, n: page.n });
  });
  return { own, sources };
}
// 收件：AI 自己列了的編號照它的來源表換；沒有再列的要在全場來源表內（連該項來源一併存入本檔，每份檔自足，重跑覆寫也不會令編號失去網頁）；兩邊都沒有即寫明沒有出處紀錄
export function numberRound(out, book = []) {
  const { own, sources } = ownNumbers(out && out.sources, arr(book), validSource), cited = new Set();
  const resolve = n => { const g = own.has(n) ? own.get(n) : arr(book).some(s => s.n === n) ? n : null; if (g) cited.add(g); return g; };
  const { sources: _, ...rest } = out || {}, data = renumber(rest, resolve);
  return { data: { ...data, sources: mergeSources(sources, arr(book).filter(s => cited.has(s.n) && !sources.some(x => x.n === s.n))) }, text: s => refText(String(s || ''), resolve, NO_REF) };
}
// 單獨一份未統一編號的舊回合檔（再攻紅方）：從沒存來源，編號一律作沒有出處紀錄
export const numberedOnly = j => j && j.numbering !== 'match' ? renumber(j, () => null) : j;
// 依次合成全場來源表，並把未統一編號的舊回合檔換成全場編號（只在記憶體）
export function foldSources(files) {
  let book = []; const said = new Map(), out = { ...files };
  const note = (local, n) => { if (n) said.set(local, (said.get(local) || new Set()).add(n)); };
  for (const k of ['blue', 'red', 'reb', 'judge', 'str']) {
    const j = files[k]; if (!j) continue;
    if (j.numbering === 'match') { book = mergeSources(book, j.sources); arr(j.sources).forEach(s => note(s.n, s.n)); continue; }
    if (k === 'str' && !Array.isArray(j.sources)) { out[k] = renumber(j, () => null); continue; }
    const { own, sources } = ownNumbers(j.sources, book, s => !!(s && txt(s.title, 160))), { sources: _, ...rest } = j;
    // 自己沒有列的編號：之前各回合說法一致才照換，不一致即不猜
    out[k] = { ...renumber(rest, n => own.has(n) ? own.get(n) : (said.get(n) || new Set()).size === 1 ? [...said.get(n)][0] : null), sources };
    book = mergeSources(book, sources); own.forEach((n, local) => note(local, n));
  }
  return { files: out, book: book.sort((a, b) => a.n - b.n) };
}
// 離開這場的文字（下一場的參考、待決事項的理由）：編號換成網頁名，讀者不用對表
export function spellRefs(v, book, { url = false } = {}) {
  if (typeof v === 'string') return v.replace(REF, (_, word, list) => list.match(/\d+/g).map(n => { const s = arr(book).find(x => x.n === Number(n)); return s ? '外部「' + clip(s.title, url ? 160 : 30) + '」' + (url && s.url ? '（' + s.url + '）' : '') : NO_REF; }).join('、'));
  if (Array.isArray(v)) return v.map(x => spellRefs(x, book, { url }));
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['url', 'title', 'quote', 'passage', 'heading'].includes(k) ? x : k === 'sources' && arr(x).some(s => s && s.n) ? arr(x).map(({ n, ...s }) => s) : k === 'factChecks' || k === 'checks' ? arr(x).map(({ n, ...f }) => ({ source: (arr(book).find(s => s.n === Number(n)) || {}).title || NO_REF, ...f })) : spellRefs(x, book, { url })]));
}

export const LIVE_PASSES = ['blue', 'red', 'rebuttal', 'judge'];
export const LIVE_MAX_MINUTES = 35;

export function liveOf(sandboxRoot, view, { now = new Date() } = {}) {
  if (!view || !view.live || view.failed) return null;
  const { pass, run, startedAt } = view.live;
  if (!LIVE_PASSES.includes(pass) || view.next !== pass || typeof run !== 'string' || !/^R\d{8}-\d{6}-\d{3}$/.test(run)) return null;
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started) || !Number.isFinite(now.getTime()) || now.getTime() - started > LIVE_MAX_MINUTES * 60000) return null;
  const root = path.resolve(sandboxRoot), folder = path.resolve(root, run, 'out', 'live');
  if (!folder.startsWith(root + path.sep)) return null;
  let files, folderPath;
  try {
    const realRoot = fs.realpathSync(root), realFolder = fs.realpathSync(folder);
    if (!realFolder.startsWith(realRoot + path.sep)) return null;
    const prefixes = { blue: ['blue'], red: ['red', 'blind'], rebuttal: ['reb'], judge: ['jdg', 'risk'] }[pass];
    files = fs.readdirSync(realFolder).filter(name => {
      const match = /^(blue|red|reb|jdg|blind|risk)-(\d{3})\.json$/.exec(name);
      return (match && prefixes.includes(match[1])) || (pass === 'red' && name === 'missed.json');
    }).sort((a, b) => (Number(a.match(/-(\d{3})\.json$/)?.[1] || 1000) - Number(b.match(/-(\d{3})\.json$/)?.[1] || 1000)) || a.localeCompare(b)).slice(0, 60);
    // Read only regular files in the live folder, never follow a file symlink.
    folderPath = realFolder;
  } catch { return null; }
  const result = { pass, startedAt, unchecked: true, items: [], blind: [], missed: null, risks: [] }, seen = new Set();
  for (const name of files) {
    try {
      const file = path.join(folderPath, name);
      const st = fs.lstatSync(file); if (!st.isFile() || st.size > 65536) continue;
      const x = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!x || typeof x !== 'object' || Array.isArray(x)) continue;
      let item, id;
      if (name.startsWith('blue-')) {
        if (!/^B\d{1,2}$/.test(x.id) || !prose(x.claim, 300)) continue;
        id = x.id; item = { id, topic: txt(x.topic, 20) || '其他', claim: prose(x.claim, 300) };
      } else if (name.startsWith('red-')) {
        if (!/^R\d{1,3}$/.test(x.id) || !/^B\d{1,2}$/.test(x.claimId) || !prose(x.attack, 300)) continue;
        id = x.id; item = { id, claimId: x.claimId, persona: txt(x.persona, 40), attack: prose(x.attack, 300), severity: SEV.includes(x.severity) ? x.severity : '中' };
      } else if (name.startsWith('reb-')) {
        if (!/^R\d{1,3}$/.test(x.attackId) || !['認低威', '推翻', '部分'].includes(x.stance) || !prose(x.text, 300)) continue;
        id = x.attackId; item = { attackId: id, stance: x.stance, text: prose(x.text, 300) };
      } else if (name.startsWith('jdg-')) {
        // 判決判完才顯示（第四稿 B1；刪去 Sol 審閱 G03、N05 的直播判決）：判決由外殼按分層及核實後的事實推出，
        // 小檔未經事實核對，直播時只顯示「裁判判緊」，不出判決顏色；重播讀完場正式結果，不受影響
        continue;
      } else if (name.startsWith('blind-')) {
        const text = prose(x.text, 300); if (text && result.blind.length < 3) result.blind.push(text); continue;
      } else if (name.startsWith('risk-')) {
        const risk = prose(x.weakness, 300) || prose(x.risk, 300); if (risk && result.risks.length < 3) result.risks.push({ risk }); continue;
      } else {
        const name = txt(x.name, 40); if (name) result.missed = { name, summary: prose(x.summary, 300) }; continue;
      }
      if (!seen.has(id) && result.items.length < 30) { seen.add(id); result.items.push(item); }
    } catch { /* Ignore incomplete or invalid live files. */ }
  }
  // 撰寫中的條目未統一來源編號：不顯示 AI 自編的號碼
  return renumber(result, () => null, '外部［完成後核對］');
}

/* ---------- 場次：列出、讀一場（合併疊加） ---------- */
export const debatesDir = DIR => path.join(DIR.data, 'debates');
function legacyInfo(src) {
  if (!src || !src.dir || src.kind === 'missing') return null;
  const dir = path.join(src.dir, 'wargame');
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir);
  if (!files.includes('blue.json') && !files.some(f => f.endsWith('.md') && !/FORMAT/i.test(f))) return null;
  const m = readJSON(path.join(dir, 'match.json'), null);
  return { id: m && okId(m.id) ? m.id : 'W1', dir };
}
function dirsOf(DIR, src, id) {
  const L = legacyInfo(src);
  return [path.join(debatesDir(DIR), id)].concat(L && L.id === id ? [L.dir] : []);
}
// 讀場次檔：有顯示用白話版本（原檔冇改過）就用顯示用版本（plain-lib.mjs）
function reader(dirs, DIR, id) {
  return n => {
    for (const d of dirs) {
      const f = path.join(d, n), key = d === dirs[0] ? 'debates/' + id + '/' + n : 'source/wargame/' + n;
      let j = null; try { const s = n === 'match.json' || !DIR ? fs.readFileSync(f, 'utf8') : readDisplay(DIR, key, f); j = s == null ? null : JSON.parse(s); } catch { j = null; }
      if (j) return j;
    }
    return null;
  };
}
function mtime(f) { try { return fs.statSync(f).mtime.toISOString(); } catch { return ''; } }
export function matchIds(DIR, src) {
  const L = legacyInfo(src), ids = [];
  if (L) ids.push(L.id);
  const dd = debatesDir(DIR);
  if (fs.existsSync(dd)) for (const d of fs.readdirSync(dd)) if (okId(d) && d !== (L && L.id) && fs.existsSync(path.join(dd, d, 'match.json'))) ids.push(d);
  return ids;
}
// 補擬待做（需求 G04 ⑧）：排好或已開始而未完的；未設定 AI（setup）及失敗（failed）由「重試」接手，不列入
export const restepDue = m => !!(m && m.restep && ['queued', 'started'].includes(m.restep.state));
// 外殼要做嘅下一個回合（有 next、未失敗）；待補擬的排先，因為創辦人正等新的一步，通常半分鐘做完
export function pendingMatches(DIR) {
  const dd = debatesDir(DIR);
  if (!fs.existsSync(dd)) return [];
  return fs.readdirSync(dd).map(d => readJSON(path.join(dd, d, 'match.json'), null)).filter(m => m && okId(m.id) && (restepDue(m) || (m.next && !m.failed))).sort((a, b) => restepDue(b) - restepDue(a) || String(a.queuedAt || '').localeCompare(String(b.queuedAt || '')));
}
export function readMatchFile(DIR, src, id, name) { return okId(id) ? reader(dirsOf(DIR, src, id))(name) : null; }
// 外殼用：一場各回合的正式檔（已換成全場來源編號）連合成的來源表
export function matchFiles(DIR, src, id) {
  const rd = n => readMatchFile(DIR, src, id, n);
  return foldSources({ blue: rd('blue.json'), red: rd('red.json'), reb: rd('rebuttal.json'), judge: rd('judge.json'), str: rd('strengthen.json') });
}
// 畫面用：同上，但優先讀顯示用版本
function viewReader(DIR, src, id) { return reader(dirsOf(DIR, src, id), DIR, id); }
export function matchDir(DIR, id) { return path.join(debatesDir(DIR), id); }
export function isLegacy(src, id) { const L = legacyInfo(src); return !!L && L.id === id; }
export function legacyDir(src) { const L = legacyInfo(src); return L ? L.dir : null; }

// 示範：按建立示範後嘅秒數逐步出現（同真實資料夾陸續寫入一樣）
function applyReveal(f, reveal, nowMs) {
  const sec = (nowMs - new Date(reveal.seededAt).getTime()) / 1000;
  const shown = (map, id) => !map || map[id] == null || map[id] <= sec;
  const at = k => reveal[k] == null || reveal[k] <= sec;
  const out = { ...f };
  if (out.red) out.red = { ...out.red, attacks: arr(out.red.attacks).filter(a => shown(reveal.red, a.id)), strategyAttacks: at('strategyAttacksAt') ? out.red.strategyAttacks : [], missedStrategy: at('strategyAttacksAt') ? out.red.missedStrategy : null };
  if (out.red && !out.red.attacks.length) out.red = null;
  if (out.reb) { out.reb = { rebuttals: arr(out.reb.rebuttals).filter(r => shown(reveal.rebuttal, r.attackId)) }; if (!out.reb.rebuttals.length) out.reb = null; }
  if (out.judge) {
    const v = arr(out.judge.verdicts).filter(x => shown(reveal.judge, x.claimId));
    const ids = new Set(v.map(x => x.claimId)), atk = new Map(arr(f.red && f.red.attacks).map(a => [a.id, a.claimId]));
    const av = arr(out.judge.attackVerdicts).filter(x => ids.has(atk.get(x.attackId)));
    out.judge = at('synthesisAt') ? { ...out.judge, verdicts: v, attackVerdicts: av } : { verdicts: v, attackVerdicts: av, partial: true };
    if (!v.length && out.judge.partial) out.judge = null;
  }
  if (out.match && out.match.founder && !at('founderAt')) out.match = { ...out.match, founder: null };
  if (out.str) {
    const cards = arr(out.str.cards).filter(c => shown(reveal.strengthen, c.id)).map(c => ({ ...c, reattacks: arr(c.reattacks).filter(r => shown(reveal.reattack, c.id) || r.round > 1) }));
    out.str = cards.length ? { ...out.str, cards, accepted: at('strengthenDoneAt') ? out.str.accepted : [], modelRevision: at('strengthenDoneAt') ? out.str.modelRevision : null, partial: !at('strengthenDoneAt') } : null;
  }
  return out;
}

// 自認弱點：新場係 {claimId, text}；舊場係文字（有論點編號或者論點頭幾個字先算對得上）
function admittedOf(blue) {
  const claims = arr(blue && blue.claims);
  return arr(blue && blue.admittedWeaknesses).map(w => {
    if (w && typeof w === 'object') return { claimId: claims.some(c => c.id === w.claimId) ? w.claimId : '', text: prose(w.text, 300) };
    const s = String(w || '');
    const c = claims.find(c => new RegExp('\\b' + c.id + '\\b').test(s) || (String(c.claim || '').length >= 6 && s.includes(String(c.claim).slice(0, 6))));
    return { claimId: c ? c.id : '', text: s.slice(0, 300) };
  }).filter(w => w.text);
}

/* ---------- 現時排序（第六稿 A1；創辦人 2026-12-20 21:51 第①項） ---------- */
// 重判之後「最傷」按現時判決排：每項風險的一格取所涉論點最急的一格（先改 > 先補一步 > 照做），同格照裁判原序。
// 論點＝今日卡的 claimIds 加風險 attackIds 所屬論點。未重判、舊規則或混合場、任何一項沒有關聯：不重排，照原序。
// 唯一計算處：各入口只照印 synthesis.riskNow；原 riskRank、題號、工作編號、卡號一律不改（Sol 審閱 3.2）。
const STEP_RANK = { fix: 0, patch: 1, go: 2 };
export function riskNowOf(v) {
  const s = v && v.synthesis, risks = arr(s && s.topRisks), today = arr(s && s.ending && s.ending.today);
  const rows = arr(v && v.rows), stepOf = new Map(rows.map(r => [r.claim.id, r.verdict && r.verdict.nextStep])), claimOfAttack = new Map(rows.flatMap(r => arr(r.attacks).map(a => [a.id, r.claim.id])));
  const items = risks.map((r, i) => {
    const rank = Number(r.rank), card = today.find(c => Number(c && c.riskRank) === rank) || {};
    const claimIds = [...new Set([...arr(card.claimIds), ...arr(r.attackIds).map(a => claimOfAttack.get(a)).filter(Boolean)])];
    const step = claimIds.map(id => stepOf.get(id)).filter(k => k in STEP_RANK).sort((a, b) => STEP_RANK[a] - STEP_RANK[b])[0] || '';
    return { rank, claimIds, step, i };
  });
  const rejudged = rows.some(r => r.verdict && r.verdict.rejudged);
  const sortable = usesNextStep(v && v.judgeRules, v && v.judgeRulesMixed) && rejudged && items.length > 1 && items.every(x => x.step);
  const ordered = sortable ? items.slice().sort((a, b) => STEP_RANK[a.step] - STEP_RANK[b.step] || a.i - b.i) : items;
  return ordered.map((x, k) => ({ rank: x.rank, pos: k + 1, step: x.step, claimIds: x.claimIds, ...(x.i !== k ? { moved: true } : {}) }));
}
// 今日可做某名次的現況：唯一計算處，只在 loadMatch 叫一次（帶帳本待辦）；畫面、三件事、交 AI 都讀 todayNow，不讀卡內副本。
// 狀態：未答、已排定、已完成、已取消、已不採用；有效選擇：t 題答案及方向題「先試一步」中較後的一個。
// 今日卡三款版面：未答；已採用（已排定印日期，已做完、已取消各一句）；已不採用（創辦人 2026-12-21 16:1x 所揀：照實寫沒有已排定的一步，有「想改計劃」「和 Zero 討論」入口）。
// 其他出口不重印這一步及其狀態，只寫第一步是「最傷第 N 位」的今日可做，N 即今日卡標題的現時名次（刪減審查第 9 項；需求 G04 ⑧）。
export const taskIdOf = (matchId, rank) => 'de-' + matchId + '-' + Number(rank);
// 不採用之後補擬的一步（需求 G04 ⑧）：一張卡只有一個現行版本，換上即不可走回頭；換過的一步只由它自己那一題決定。
// 題號及待辦編號只在這兩個函數砌；補擬只在 todayCards 疊上去（loadMatch 叫一次）
export const stepQid = c => 't' + Number(c.riskRank) + (c.replaced ? 'v2' : '');
export const stepTaskId = (matchId, c) => taskIdOf(matchId, c.riskRank) + (c.replaced ? '-v2' : '');
export const taskOfRank = (tasks, matchId, rank) => { const id = taskIdOf(matchId, rank), at = x => arr(tasks).find(t => t && t.id === x); return at(id + '-v2') || at(id) || null; };   // 同一弱點的待辦：先認補擬那一步的
export function todayCards(today, restep, old) {   // old＝場次的 restep.old：舊一步、兩種結果及他寫的原因，原文照印
  const by = new Map(arr(restep && restep.cards).filter(x => x && x.step && old && old[x.riskRank]).map(x => [Number(x.riskRank), x]));
  return arr(today).map(c => { const x = c && by.get(Number(c.riskRank)); return x ? { ...c, checks: [], options: [], step: x.step, zeroChecked: '', passLine: '', numbers: [], ifs: arr(x.ifs), replaced: old[x.riskRank] } : c; });   // 查證、候選、及格線及數字是為舊一步寫的，不可留在新一步之下
}
const whyText = r => r ? `（原因：${r}）` : '（沒有寫原因）';
export const taskStateOf = t => !t ? '' : t.status === 'cancelled' || t.recentlyCancelled ? '已取消' : t.status === 'done' || t.column === 'done' ? '已完成' : '已排定';   // 待辦欄位對狀態的唯一對應
export function todayStepOf(v, rank, { tasks, paused = false } = {}) {
  if (!Array.isArray(tasks)) throw new Error('todayStepOf 要傳帳本待辦（tasks）');
  const s = v && v.synthesis, ending = s && s.ending, R = Number(rank), c = arr(ending && ending.today).find(x => Number(x && x.riskRank) === R);
  if (!c || !c.step) return null;
  const D = NAMES.dash, decs = arr(v.founder && v.founder.decisions), strat = arr(ending && ending.strategy);
  const old = c.replaced || null, t1 = decs.find(d => d && String(d.questionId) === stepQid(c));
  const tried = old ? [] : decs.filter(d => d && d.tried && /^s\d+$/.test(String(d.questionId)) && Number((strat[Number(String(d.questionId).slice(1)) - 1] || {}).firstStep) === R);
  const events = [t1 && { at: t1.at, ok: !t1.rejected, d: t1, tried: false }, ...tried.map(d => ({ at: d.at, ok: true, d, tried: true }))].filter(Boolean).sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const last = events[events.length - 1] || null, id = stepTaskId(v.id, c), task = tasks.find(x => x && x.id === id) || null;
  const oldTaskId = old && taskStateOf(tasks.find(x => x && x.id === taskIdOf(v.id, R))) === '已排定' ? taskIdOf(v.id, R) : null;   // 不採用之前已先試一步而開的待辦仍在日程
  let state = '未答', date = null, reason = null;
  if (last && !last.ok) { state = '已不採用'; reason = txt(last.d.reason, 300); }
  else if (last) { state = taskStateOf(task) || '已排定'; date = task ? String(task.dueAt || '').slice(0, 10) || null : null; }
  const noStep = state === '已不採用' || state === '已取消', answer = !last ? '' : last.tried ? D.end_try : txt(last.d.answer, 60);
  // 補擬中：等一會便有新的一步，先不叫他去想改計劃；交不出、未能收下或已補擬過一次，才寫沒有已排定的一步連兩個入口
  const rs = !old && v.restep && arr(v.restep.ranks).map(Number).includes(R) ? v.restep : null, waiting = rs && ['queued', 'started'].includes(rs.state);
  const said = waiting ? (paused ? D.restep_paused : reason ? D.restep_waiting : D.restep_waitingNo) : rs && rs.state === 'setup' ? D.restep_setup : old ? D.restep_once : rs ? D.restep_failed : '';
  const lines = state === '已不採用'
    ? [{ key: 'rejected', text: D.sup_rejectedHead + c.step.what }, ...(waiting || rs && rs.state === 'setup' ? [{ key: 'restep', text: said }] : [{ key: 'none', text: D.sup_none }, ...(said ? [{ key: 'restep', text: said }] : []), { key: 'entry', text: D.sup_planChange }, { key: 'discuss', text: D.arena_discussBtn }])]
    : [...(old ? [{ key: 'restep', text: D.restep_mark }] : []), { key: 'step', text: D.arena_next + (c.step.when === '聽日' ? D.arena_tomorrow : c.step.when) + D.arena_about + c.step.minutes + D.arena_minutes }, { key: 'what', text: c.step.what }, ...arr(c.ifs).map(x => ({ key: 'if', text: D.arena_if + x.see + ' → ' + x.then })),
      ...(old ? [{ key: 'old', text: D.restep_old + old.what + whyText(old.reason) + (oldTaskId ? '。' + D.restep_oldTask : '') }] : []),
      ...(state === '未答' ? [] : [{ key: 'task', text: state === '已排定' ? D.arena_adopted + (date ? D.arena_due.replace('{date}', date) : '') : state === '已完成' ? D.arena_taskDone : D.arena_taskCancelled, log: state !== '已取消' }])];
  const current = state === '已排定' || state === '已完成' ? { what: c.step.what, ifs: arr(c.ifs), date, state } : null;
  const ai = { rank: R, weakness: c.weakness, state, date, reason: state === '已不採用' ? (reason || '沒有寫原因') : null, firstJudgeSuggestion: old ? { what: old.what, ifs: arr(old.ifs) } : { what: c.step.what, ifs: arr(c.ifs) },
    ...(old ? { zeroReplacement: { what: c.step.what, ifs: arr(c.ifs) }, historyReplaced: { what: old.what, reason: old.reason || '沒有寫原因' } } : state === '未答' ? { judgeSuggestionUnanswered: { what: c.step.what, ifs: arr(c.ifs) } } : {}), ...(current ? { current } : {}),
    ...(state === '已不採用' ? { historyRejected: { what: c.step.what, reason: reason || '沒有寫原因' } } : {}),
    note: state === '已不採用' ? '現時沒有已排定的一步' : state === '已取消' ? '待辦已取消' : state === '未答' ? (old ? 'Zero 補擬，創辦人未答' : '裁判建議，創辦人未答') : old ? 'Zero 補擬，創辦人已採用' : '' };
  return { rank: R, weakness: c.weakness, what: c.step.what, when: c.step.when, minutes: c.step.minutes, ifs: arr(c.ifs), claimIds: arr(c.claimIds),
    state, date, reason, noStep, decidedBy: last ? String(last.d.questionId) : null, answer, answeredAt: last ? last.d.at || '' : '', openTaskId: taskStateOf(task) === '已排定' ? id : null, ...(oldTaskId ? { oldTaskId } : {}),   // 這個名次的待辦仍未做完（不論有沒有決定）：未做完待辦清單用它；oldTaskId＝已換走的舊一步仍在日程
   
    existingTest: current ? c.step.what : '',   // 生意體檢及下一場的「已有測試」：只有已排定或已完成才算
    cardLine: state === '已不採用' ? D.card_rejected.replace('{reason}', reason ? '（' + reason + '）' : '') : state === '已取消' ? D.card_cancelled.replace('{what}', c.step.what) : '成本最低的測試：' + c.step.what,   // 交 Zero「要修改」卡：已不採用、已取消各一句，其餘照 79 號
    lines, answered: !last ? '' : D.wgYourAnswer.replace('{answer}', answer) + (state === '已不採用' && reason ? ' · ' + D.wgRejectReason.replace('{reason}', reason) : ''), ai };
}
// 第七稿規則 2：交 AI 的今日可做現況，分「首判建議」「現行措施」「歷史（已不採用及原因）」；外殼對原始檔及顯示資料都用這一個
export function todayNowForAI(v) {
  return arr(v && v.synthesis && v.synthesis.ending && v.synthesis.ending.today).map(c => ((v.todayNow || {})[c.riskRank] || {}).ai).filter(Boolean);
}
// 精簡轉強卡交 AI：只留名次（test.fromToday），拿走舊檔殘留的第一步副本；現況及日期本場看 today-now.json、下一場看 ledger.json 的 existingTests（刪減審查第 10 項）
export function cardsForAI(cards) {
  return arr(cards).map(c => {
    if (!c || !c.test || !(Number(c.test.fromToday) > 0)) return c;
    const { what, ifs, by, history, historyReason, historyNote, currentStep, judgeSuggestionUnanswered, historyRejected, ...rest } = c.test;
    return { ...c, test: rest };
  });
}
export const risksNow = v => { const s = v && v.synthesis, risks = arr(s && s.topRisks); return arr(s && s.riskNow).map(n => risks.find(r => Number(r.rank) === n.rank)).filter(Boolean); };

/* ---------- 記分、關鍵時刻、席位 ---------- */
// 丙（創辦人 2026-12-20 揀）：判決規則 3 的論點按下一步分，唯一定義處。倒下＝先改；受傷而裁判標明阻住目前一站（urgency 現在）＝先補一步；其餘＝照做
export const NEXT_STEPS = ['fix', 'patch', 'go'];
export const nextStepOf = v => !v || !VERDICTS.includes(v.verdict) ? '' : v.verdict === '倒下' ? 'fix' : v.verdict === '受傷' && v.urgency === '現在' ? 'patch' : 'go';
// 規則 3 而非混合場次才用丙（混合場次未重判的論點是舊規則判決，沒有分層；Fable 反審必改 3）
export const usesNextStep = (rules, mixed) => Number(rules) >= JUDGE_RULES && !mixed;
export function scoreOf(claims, verdicts, attacks, attackVerdicts, { rules = 1, mixed = false } = {}) {
  const vs = claims.map(c => (verdicts.find(v => v.claimId === c.id) || {}).verdict).filter(v => POINTS[v] != null);
  const n = { standing: vs.filter(v => v === '企得住').length, wounded: vs.filter(v => v === '受傷').length, fallen: vs.filter(v => v === '倒下').length };
  const hit = arr(attackVerdicts).filter(x => x.landed === '成立' || x.landed === '部分').length;
  return {
    ...n, judged: vs.length, total: claims.length,
    blueRate: vs.length ? Math.round(100 * vs.reduce((s, v) => s + POINTS[v], 0) / (2 * vs.length)) / 100 : null,
    redHitRate: arr(attackVerdicts).length && attacks.length ? Math.round(100 * hit / attacks.length) / 100 : null,
    attacks: { high: attacks.filter(a => a.severity === '高').length, mid: attacks.filter(a => a.severity === '中').length, low: attacks.filter(a => a.severity === '低').length },
    evidence: [0, 1, 2, 3, 4].map(k => claims.filter(c => Number(c.evidence) === k).length),
    ...(usesNextStep(rules, mixed) ? {
      nextStep: Object.fromEntries(NEXT_STEPS.map(k => [k, claims.filter(c => nextStepOf(verdicts.find(v => v.claimId === c.id)) === k).length])),
      tiers: { 致命: arr(attackVerdicts).filter(x => x.tier === '致命').length, 可以接受: arr(attackVerdicts).filter(x => x.tier === '可以接受').length, 錦上添花: arr(attackVerdicts).filter(x => x.tier === '錦上添花').length, 不成立: arr(attackVerdicts).filter(x => x.landed === '不成立').length }
    } : {})
  };
}
const sevRank = s => SEV.indexOf(s) < 0 ? 3 : SEV.indexOf(s);
// 機械規則（設計稿 2.3），最多五張，按種類次序取
export function keyMomentsOf(v) {
  const out = [], seen = new Set();
  // 「漏咗嘅路」先留一格，其餘最多四張；「反轉」最多兩張（判決只看論證後站得住腳變多）
  const ms0 = v.missedStrategy, route0 = ms0 && v.synthesis ? arr(v.synthesis.routes).find(x => !new Set(arr(v.strategies).map(s => s.id)).has(x.id) || x.name === ms0.name) : null;
  const push = (m, cap = route0 ? 4 : 5) => { if (out.length < cap && !seen.has(m.kind + m.ref)) { seen.add(m.kind + m.ref); out.push({ ...m, order: out.length + 1 }); return true; } return false; };
  const landedRank = a => ({ '成立': 0, '部分': 1 }[a.landed] ?? 2), v3 = Number(v.judgeRules) >= 3;
  for (const r of v.rows) if (r.verdict && r.verdict.verdict === '倒下') {
    // 判決規則 3：一擊倒下取裁判判為致命的一擊（不看紅方自評嚴重度）；因事實屬錯而倒下、沒有致命一擊的，用裁判理由（Sol 審閱 S02）
    const fatal = v3 ? r.attacks.filter(a => a.tier === '致命').sort((a, b) => sevRank(a.severity) - sevRank(b.severity))[0]
      : r.attacks.slice().sort((a, b) => landedRank(a) - landedRank(b) || sevRank(a.severity) - sevRank(b.severity))[0];
    push({ kind: '一擊倒下', ref: r.claim.id, text: r.claim.claim, detail: fatal ? fatal.attack : r.verdict.reason, persona: fatal ? fatal.persona : '', attackId: fatal ? fatal.id : '' });
  }
  const top = v.synthesis && v.synthesis.topRisks.find(x => Number(x.rank) === 1);
  // 「最傷」關鍵時刻固定指原第 1 位（回應題及投票以 risk1 指向，Sol 審閱 3.2）；重判後現時排序改了即標「首判時」（第六稿 A1）
  const now0 = v.synthesis && arr(v.synthesis.riskNow)[0];
  if (top) push({ kind: '最傷', ref: 'risk1', text: top.risk, detail: top.cheapestTest, stop: top.stop, ...(now0 && now0.rank !== 1 ? { firstJudge: true } : {}) });
  for (const r of v.rows) if (r.verdict && (r.verdict.verdict === '受傷' || r.verdict.verdict === '倒下') && Number(r.claim.evidence) >= 2 && !r.admitted)
    push({ kind: '盲點', ref: r.claim.id, text: r.claim.claim, detail: r.verdict.reason });
  let flips = 0;
  // 反轉：站得住腳的論點擋住了一擊嚴重攻擊；判決規則 3 只取裁判判為不成立的（錦上添花算打中了）
  for (const r of v.rows) if (r.verdict && r.verdict.verdict === '企得住') for (const a of r.attacks) if (a.severity === '高' && (!v3 || a.landed === '不成立') && flips < 2 && push({ kind: '反轉', ref: r.claim.id, text: a.attack, detail: a.landedNote || r.verdict.reason, persona: a.persona, attackId: a.id })) flips++;
  const ms = v.missedStrategy;
  if (ms && v.synthesis) {
    const blueIds = new Set(v.strategies.map(s => s.id));
    const route = v.synthesis.routes.find(x => !blueIds.has(x.id) || x.name === ms.name);
    if (route) push({ kind: '漏咗嘅路', ref: route.id, text: route.name, detail: ms.summary || route.why }, 5);
  }
  return out;
}
// 席位卡全是 Zero 想像該身份怎樣想：來源由程式一律印 Zero 解讀，Zero 不填（舊場次存有自選的「你上次會面紀錄」「外部事實 [n]」，讀取時同樣不採，不改檔）
function seatsOf(match, red, attacks, avMap) {
  const names = arr(match.roles && match.roles.red && match.roles.red.personas).map(String);
  for (const a of attacks) if (a.persona && !names.includes(a.persona)) names.push(a.persona);
  const cards = Object.fromEntries(arr(red && red.seats).map(s => [String(s.persona || ''), s]));
  const cares = Object.fromEntries(arr(red && red.seats).map(s => [String(s.persona || ''), prose(s.cares, 200)]));
  const counterpartIds = Object.fromEntries(arr(red && red.seats).filter(s => s.counterpartId).map(s => [String(s.persona || ''), s.counterpartId]));
  const hasAV = avMap.size > 0;
  return names.map(name => {
    const mine = attacks.filter(a => a.persona === name);
    const hit = mine.filter(a => ['成立', '部分'].includes((avMap.get(a.id) || {}).landed)).length;
    return { name, interests: cards[name]?.interests || '', fears: cards[name]?.fears || '', criteria: cards[name]?.criteria || '', changeMind: cards[name]?.changeMind || '', source: cards[name] ? SRC.read : '', attacks: mine.length, high: mine.filter(a => a.severity === '高').length, hitRate: hasAV && mine.length ? Math.round(100 * hit / mine.length) / 100 : null, cares: cares[name] || '', ...(counterpartIds[name] ? { counterpartId: counterpartIds[name] } : {}) };
  }).sort((a, b) => (b.hitRate ?? -1) - (a.hitRate ?? -1) || b.high - a.high || b.attacks - a.attacks);
}

/* ---------- 這場現在到哪裏（介面表 B18b；唯一一處，頂圖一句、擂台頁、場次頁都讀它，畫面不自己推） ---------- */
// 你交出的答案在哪個狀態。回覆檔名是「<時間>-ask-answer-<題包>.md」，重名加「-<n>」；題包編號本身有 -b、-c，所以要整個比對
function replyStateOf(DIR, id, today) {
  if (!okId(id) || !DIR.replies || !DIR.ledger) return { state: 'none' };
  const runs = arr((readJSON(path.join(DIR.ledger, 'status.json'), {}) || {}).runs).filter(r => r && r.kind === 'ask' && r.ref === id);
  const mine = new RegExp('-ask-answer-' + id + '(?:-\\d+)?\\.md$');
  const queued = fs.existsSync(DIR.replies) && fs.readdirSync(DIR.replies).some(f => mine.test(f));
  if (queued || runs.some(r => r.state === 'running')) return { state: 'sent' };
  if (!DIR.asks || !fs.existsSync(path.join(DIR.asks, id + '.json'))) return { state: 'none' };
  if (runs[0] && runs[0].state === 'failed') return { state: 'failed' };
  const hold = ((readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).founderSnoozes || {})[id];
  return hold && /^\d{4}-\d{2}-\d{2}$/.test(hold.until || '') && hold.until > today ? { state: 'snoozed', until: hold.until } : { state: 'open' };
}
export function turnOf(DIR, v, match, { now = new Date() } = {}) {
  const attacks = arr(v.rows).flatMap(r => arr(r.attacks)), highs = attacks.filter(a => a.severity === '高').length, next = v.next || '';
  // 全場而紅方沒有高嚴重度攻擊：外殼直接到裁判（run.mjs nextAfter），步數照實少一步
  const skip = v.format === '全場' && attacks.length > 0 && !highs && !v.rebuttals && next !== 'rebuttal';
  const first = passesFor(v.format).filter(p => !(skip && p === 'rebuttal')), round = Number(match.round) || 1;
  const pass = next || (v.phase === 'failed' && v.failed ? v.failed.pass || '' : '');
  const list = first.includes(pass) ? first : SECOND_HALF.includes(pass) ? (round > 1 ? SECOND_HALF.slice(1) : SECOND_HALF) : [];
  // 正式檔已寫好而外殼仍在這一段：正在改成易讀字句
  const written = { blue: arr(v.rows).length > 0, red: attacks.length > 0, rebuttal: v.rebuttals > 0, judge: !!v.synthesis, strengthen: !!v.strengthen && !v.strengthen.partial }[next] === true;
  const act = next ? 'zero' : { failed: 'failed', done: 'respond', adopt: 'adopt', adopted: 'over' }[v.phase] || 'idle';
  const today = localIso(now).slice(0, 10), packs = v.packs || {}, ids = act === 'respond' ? [packs.response] : act === 'adopt' ? [].concat(packs.adoption || []) : [];
  const replies = ids.filter(Boolean).map(id => ({ id, ...replyStateOf(DIR, id, today) }));
  const reply = ['sent', 'failed', 'open', 'snoozed'].map(s => replies.find(r => r.state === s)).find(Boolean) || { id: '', state: 'none' };
  const paused = !!(next && DIR.ledger && ((readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).health || {}).pausedByFounder);
  return {
    act, pass, half: SECOND_HALF.includes(pass) ? 2 : list.length ? 1 : 0, step: list.indexOf(pass) + 1, total: list.length, round, seconds: PASS_SECONDS[pass] || 0, written, skip, paused,
    strengthen: canStrengthen(v), later: canStrengthen(v) ? secondsFor(SECOND_HALF) : 0,
    ...(act === 'respond' || act === 'adopt' ? { reply: reply.state, packId: reply.id, ...(reply.until ? { until: reply.until } : {}) } : {}),
    ...(act === 'failed' ? { waitingAI: !!(v.failed && v.failed.waitingAI), rerun: !!(v.failed && (v.failed.waitingAI || !(v.budget && v.budget.reruns >= 1))) } : {}),
    claims: arr(v.rows).length, attacks: attacks.length, highs, cards: v.strengthen ? v.strengthen.cards.length : 0
  };
}

/* ---------- 讀一場：舞台、Founder Desk、外殼共用嘅樣 ---------- */
export function loadMatch(DIR, src, id, { now = new Date(), reveal = null, prev = null } = {}) {
  if (!okId(id)) return null;
  const legacy = isLegacy(src, id), dirs = dirsOf(DIR, src, id), rd = viewReader(DIR, src, id);
  if (!legacy && !fs.existsSync(path.join(dirs[0], 'match.json'))) return null;
  const fold = foldSources({ blue: rd('blue.json'), red: rd('red.json'), reb: rd('rebuttal.json'), judge: rd('judge.json'), str: rd('strengthen.json') });
  let f = { match: rd('match.json') || {}, ...fold.files };
  if (legacy && reveal && reveal.seededAt) f = applyReveal(f, reveal, now.getTime());
  const { match, blue, red, reb, judge, str } = f, restep = rd('restep.json');
  const files = dirs.flatMap(d => ['blue.json', 'red.json', 'rebuttal.json', 'judge.json', 'strengthen.json', 'restep.json', 'match.json'].map(n => mtime(path.join(d, n)))).filter(Boolean).sort();
  const base = {
    id, legacy, topic: { type: TOPIC_TYPES.includes(match.topic && match.topic.type) ? match.topic.type : 'business', title: txt(match.topic && match.topic.title, 120), targetId: txt(match.topic && match.topic.targetId, 40) },
    format: match.format === '快打' ? '快打' : match.format === '全場' ? '全場' : (reb ? '全場' : '快打'), level: LEVELS[match.level] ? match.level : 'normal',
    startedAt: match.startedAt || (legacy ? mtime(path.join(dirs[dirs.length - 1], 'blue.json')) : ''), endedAt: match.endedAt || '',
    roles: match.roles || null, warnings: arr(match.warnings).map(String), web: match.web === true, label: 'Zero 建議 · 未確認',
    next: match.next || '', failed: match.failed || null, budget: match.budget || null, packs: match.packs || {},
    previousMatchId: match.previousMatchId || '', judgeRules: Number(match.judgeRules) || 1, ...(match.judgeRulesMixed ? { judgeRulesMixed: true } : {}), live: match.live || null,
    updatedAt: files.pop() || '', chosenRouteId: match.chosenRouteId || '', routeOrderFor: match.routeOrderFor || '', ...(match.restep ? { restep: match.restep } : {})
  };
  // 舊場只有各隊文件（未有 JSON）：照文件顯示
  if (!blue) {
    const wd = legacy ? dirs[dirs.length - 1] : null;
    const docs = wd && fs.existsSync(wd) ? fs.readdirSync(wd).filter(n => n.endsWith('.md') && !/FORMAT/i.test(n)).sort().map((n, i) => {
      const t = (() => { try { return fs.readFileSync(path.join(wd, n), 'utf8'); } catch { return ''; } })();
      const h1 = (/^#\s+(.+)$/m.exec(t) || [])[1];
      return { id: 'wgdoc-' + (i + 1), title: (h1 || n.replace(/\.md$/, '')).trim(), md: t.replace(/^#\s+.+$/m, '').trim(), team: /裁判/.test(n) ? 3 : /紅隊|紅方/.test(n) ? 2 : /藍隊|藍方/.test(n) ? 1 : 0 };
    }) : [];
    const top = docs.length ? Math.max(...docs.map(d => d.team)) : 0;
    const early = { ...base, docsOnly: docs.length > 0, docs, phase: match.failed && !match.next ? 'failed' : match.next ? 'blue' : docs.length ? ['preparing', 'red', 'judge', 'done'][top] : 'preparing', stage: top === 3 ? 4 : top === 2 ? 2 : top ? 1 : 0,
      thesis: '', whyNow: '', rows: [], strategies: [], extraRoutes: [], admittedWeaknesses: [], sources: [], strategyAttacks: [], missedStrategy: null, synthesis: null, score: null, keyMoments: [], seats: [], strengthen: null, founder: null,
      progress: { done: top, total: 3 } };
    return { ...early, turn: docs.length ? { act: 'idle' } : turnOf(DIR, early, match, { now }) };
  }
  const claims = arr(blue.claims), attacks = arr(red && red.attacks), verdicts = arr(judge && judge.verdicts);
  const rebMap = new Map(arr(reb && reb.rebuttals).map(r => [r.attackId, r]));
  const avMap = new Map(arr(judge && judge.attackVerdicts).map(x => [x.attackId, x]));
  const admitted = admittedOf(blue);
  const rows = claims.map(c => {
    const v0 = verdicts.find(x => x.claimId === c.id) || null, v = v0 && usesNextStep(match.judgeRules, match.judgeRulesMixed) ? { ...v0, nextStep: nextStepOf(v0) } : v0;
    return { claim: c, verdict: v, points: v && POINTS[v.verdict] != null ? POINTS[v.verdict] : null, admitted: admitted.some(w => w.claimId === c.id),
      attacks: attacks.filter(a => a.claimId === c.id).map(a => ({ ...a, rebuttal: rebMap.get(a.id) || null, landed: (avMap.get(a.id) || {}).landed || '', landedNote: (avMap.get(a.id) || {}).note || '', ...((avMap.get(a.id) || {}).tier ? { tier: avMap.get(a.id).tier } : {}) })) };
  });
  const basisOf = (ids, must) => riskBasis(ids, attacks, { factChecks: arr(judge && judge.factChecks), must });
  const synth = judge && !judge.partial && (judge.topRisks || judge.routes || judge.founderDecisions) ? judge : null;
  const strategies = arr(blue.strategies).map(s => ({ ...s, attacks: arr(red && red.strategyAttacks).filter(a => a.strategyId === s.id), route: synth ? arr(synth.routes).find(r => r.id === s.id) || null : null }));
  const blueIds = new Set(strategies.map(s => s.id));
  const v = {
    ...base, stage: !attacks.length ? 1 : !verdicts.length ? 2 : !synth ? 3 : 4,
    thesis: blue.thesis || '', whyNow: blue.whyNow || '', rows, strategies, admittedWeaknesses: admitted, sources: fold.book,
    strategyAttacks: arr(red && red.strategyAttacks), missedStrategy: red && red.missedStrategy || null, blindAttacks: arr(red && red.blindAttacks), suggestedSeat: red && red.suggestedSeat || null,
    extraRoutes: synth ? arr(synth.routes).filter(r => !blueIds.has(r.id)).map(r => ({ ...r, redAdded: !!(red && red.missedStrategy && (red.missedStrategy.name === r.name || !blueIds.has(r.id))) })) : [],
    synthesis: synth ? { topRisks: arr(synth.topRisks).map(r => ({ ...r, basis: basisOf(r.attackIds, true) })), routes: arr(synth.routes), founderDecisions: arr(synth.founderDecisions).map(d => ({ ...d, basis: basisOf(d.attackIds) })), assumptionChanges: arr(synth.assumptionChanges), overall: prose(synth.overall, 300), ending: synth.ending ? { ...synth.ending, today: todayCards(synth.ending.today, restep, match.restep && match.restep.old), strategy: arr(synth.ending.strategy).map(s => ({ ...s, basis: basisOf(s.attackIds) })) } : null, endingStale: synth.endingStale === true } : null,
    rebuttals: arr(reb && reb.rebuttals).length,
    founder: match.founder || null
  };
  v.score = verdicts.length ? scoreOf(claims, verdicts, attacks, judge && judge.attackVerdicts, { rules: v.judgeRules, mixed: v.judgeRulesMixed }) : null;
  if (v.score && synth) v.score.overall = prose(synth.overall, 300);
  const fc = arr(judge && judge.factChecks);
  // 裁判核對原頁時寫下的備註（例如同一頁兩個價錢不一）跟着來源走，論點及來源清單照印，不可只剩「✓」
  v.sources = v.sources.map(s => { const f = fc.find(x => Number(x.n) === Number(s.n)), note = prose(f && f.note, 200); return note ? { ...s, check: { ok: f.ok === true, note } } : s; });
  v.verified = fc.length ? { ok: fc.filter(x => x.ok === true).length, failed: fc.filter(x => x.ok !== true).length } : null;
  if (v.synthesis) v.synthesis.riskNow = riskNowOf(v);
  v.keyMoments = keyMomentsOf(v);
  v.seats = seatsOf(match, red, attacks, avMap);
  // 推進：藍方論點、紅方攻擊、反駁（全場先計高攻擊）、裁判逐條、整合
  const highs = attacks.filter(a => a.severity === '高').length;
  v.progress = { done: claims.length + attacks.length + (v.format === '全場' ? Math.min(highs, rebMap.size) : 0) + verdicts.length + (synth ? 1 : 0),
    total: claims.length + Math.max(attacks.length, claims.length) + (v.format === '全場' ? Math.max(highs, rebMap.size) : 0) + claims.length + 1 };
  // 下半場：轉強卡（狀態只由外殼按你嘅回覆改）
  if (str && arr(str.cards).length) {
    const cards = arr(str.cards).map(c => ({ ...c, basis: basisOf(c.from && c.from.attackIds, true), status: CARD_STATUS.includes(c.status) ? c.status : '擬議', label: c.status === '已採用' || c.status === '已改處理' ? 'Zero 建議 · 你已認同' : 'Zero 建議 · 未確認', reattacks: arr(c.reattacks), adoptNote: !c.status || c.status === '擬議' ? adoptNote(c) : '' }));
    const st = Object.fromEntries(cards.map(c => [c.id, c.status])), onMap = new Set(arr((DIR.ledger && readCanvasFile(DIR.ledger).value || {}).suggestions).filter(s => s && s.state === 'adopted').map(s => s.id));   // 有沒有寫入只看生意模式圖本身的紀錄
    v.strengthen = { cards, accepted: arr(str.accepted), founderQuestions: arr(str.founderQuestions), partial: !!str.partial,
      modelRevision: str.modelRevision ? { ...str.modelRevision, cells: arr(str.modelRevision.cells).map(x => ({ ...x, adopted: st[x.fromCardId] === '已採用' || st[x.fromCardId] === '已改處理', rejected: st[x.fromCardId] === '唔採用', wrote: onMap.has(cardSugId(match.id, x.fromCardId)) })) } : null,
      rounds: Math.max(0, ...cards.map(c => Math.max(0, ...c.reattacks.map(r => Number(r.round) || 0)))) };
  } else v.strengthen = null;
  v.phase = phaseOf(v, match);
  if (v.phase === 'adopted' && !v.strengthen) v.noStrengthen = true;
  // 最後保險：AI 文字仲有編號就機械換成名稱（創辦人 2026-10-28：畫面唔可以有冇解釋嘅編號）
  const ctx = { claims: Object.fromEntries(v.rows.map(r => [r.claim.id, r.claim.claim])), routes: Object.fromEntries(v.strategies.map(s => [s.id, s.name]).concat(v.synthesis ? v.synthesis.routes.map(r => [r.id, r.name]) : [])), cards: v.strengthen ? Object.fromEntries(v.strengthen.cards.map((c, i) => [c.id, { n: i + 1, title: c.critique || '' }])) : {},
    attacks: Object.fromEntries(v.rows.flatMap(r => r.attacks || []).map(x => [x.id, x.attack])), ...(() => { const st = DIR.ledger ? readJSON(path.join(DIR.ledger, 'state.json'), {}) || {} : {}; return { assumptions: { ...Object.fromEntries(((st.company || {}).assumptions || []).filter(a => a && a.id && a.text).map(a => [a.id, a.text])), ...(src && src.kind === 'folder' ? folderAssumptions(src.dir) : {}) }, actors: Object.fromEntries(((st.company || {}).actors || []).filter(a => a && a.id && a.name).map(a => [a.id, a.name])), milestones: Object.fromEntries((st.milestones || []).map(m => [m.id, m.short || m.title])) }; })() };
  if (prev && prev.score && v.score && prev.judgeRules === v.judgeRules && !prev.judgeRulesMixed && !v.judgeRulesMixed) v.delta = { prevId: prev.id, standing: v.score.standing - prev.score.standing, wounded: v.score.wounded - prev.score.wounded, fallen: v.score.fallen - prev.score.fallen, ...(v.score.nextStep && prev.score.nextStep ? { nextStep: Object.fromEntries(NEXT_STEPS.map(k => [k, v.score.nextStep[k] - prev.score.nextStep[k]])) } : {}) };
  const out = deCodeJSON(v, ctx);
  // 第八稿 P2a：今日可做現況只在這裏算一次（帶帳本待辦及今日），三件事、轉強卡第一步及各出口都讀 todayNow
  const st0 = DIR.ledger ? readJSON(path.join(DIR.ledger, 'state.json'), {}) || {} : {};
  out.todayNow = Object.fromEntries(arr(out.synthesis && out.synthesis.ending && out.synthesis.ending.today).map(c => [c.riskRank, todayStepOf(out, c.riskRank, { tasks: arr(st0.tasks), paused: !!(st0.health || {}).pausedByFounder })]).filter(x => x[1]));
  if (out.strengthen) out.strengthen.cards = arr(out.strengthen.cards).map(c => c && c.test && Number(c.test.fromToday) > 0 ? { ...c, step: out.todayNow[c.test.fromToday] || null } : c);
  out.brief = briefOf(out);
  if (out.synthesis && out.synthesis.ending) out.synthesis.ending.today = arr(out.synthesis.ending.today).map(c => ({ ...c, taskId: stepTaskId(out.id, c) }));
  out.turn = turnOf(DIR, v, match, { now });
  return out;
}
// 完場以下新排法（創辦人 2026-12-20 10:4x 樣圖、15:1x 用 A；反審照改在 evidence 計劃檔）：
// 粗體一句的切法及三件事的來源只在這裏定；畫面照指向取原有資料排版，不另抄內容、不另判斷。
const LEAD_MARKS = ['，而且', '，即使', '，並', '；'];
export function leadOf(text) {
  const t = typeof text === 'string' ? text : '', cuts = [];
  for (const m of LEAD_MARKS) for (let i = t.indexOf(m); i >= 0; i = t.indexOf(m, i + 1)) cuts.push([i, m]);
  cuts.sort((a, b) => a[0] - b[0]);
  for (const [i, m] of cuts) {
    if (i < 8) continue;          // 粗體太短（例如「方向成立；」）即試下一個切點
    if (i > 60) break;            // 粗體太長即整句照出
    return { head: t.slice(0, i), rest: t.slice(i + 1) };   // 只省去切開處的標點，「而且」「即使」「並」照留（樣圖說明第 4 點）
  }
  return { head: t, rest: '' };
}
const blindText = z => typeof z === 'string' ? z : z && (z.text || z.attack) || '';
const timeOf = x => { const n = Date.parse(x || ''); return Number.isFinite(n) ? n : null; };
export function briefOf(v) {
  const s = v && v.synthesis;
  if (!s) return null;
  // 第 1 件及其餘風險照現時排序（A1 riskNow；沒有 riskNow 的舊資料照原序）
  const now = risksNow(v), risks = now.length ? now : arr(s.topRisks), today = arr(s.ending && s.ending.today), dirs = arr(s.ending && s.ending.strategy), decs = arr(s.founderDecisions), first = risks[0] || null;
  // 已答各題的對應只在這裏計（第四稿 D 批，Sol 審閱 N06、N07）：按完整題號及類型對回原題（t＝今日可做、s＝方向、d＝決定），連採用或拒絕及原因
  const raw = arr(v.founder && v.founder.decisions).filter(d => d && txt(d.answer, 400)), byQ = new Map(raw.map(d => [String(d.questionId), d]));
  const slim = d => d ? { answer: txt(d.answer, 400).replace(/^[A-Z]\s+/, ''), rejected: d.rejected === true, reason: txt(d.reason, 300), at: d.at || '' } : null;
  const kindOf = id => /^t\d+(v2)?$/.test(id) ? 'today' : /^s\d+$/.test(id) ? 'direction' : /^d\d+$/.test(id) ? 'decision' : 'other';
  // 今日可做的題號是「t＋riskRank」（endingPacks），不是陣列位置；方向「s＋位置」、決定「d＋位置」（第四稿 F 批，Sol F06）
  const todayOf = n => today.find(c => Number(c && c.riskRank) === n);
  const targetOf = (k, n, id) => k === 'today' ? txt((c => c && c.step && (c.replaced && id !== stepQid(c) ? c.replaced.what : c.step.what))(todayOf(n)), 300) : k === 'direction' ? txt(dirs[n - 1] && dirs[n - 1].title, 200) : k === 'decision' ? txt(decs[n - 1] && decs[n - 1].question, 300) : '';
  const answers = raw.slice().sort((a, b) => String(a.questionId).localeCompare(String(b.questionId), 'en', { numeric: true }))
    .map(d => { const id = String(d.questionId), k = kindOf(id); return { questionId: id, kind: k, target: targetOf(k, Number((/\d+/.exec(id) || [])[0]) || 0, id), question: txt(d.question, 300), ...slim(d) }; });
  const todayAns = today.map(c => { const n = (v.todayNow || {})[c && c.riskRank]; return n && n.decidedBy ? { answer: n.answer, rejected: n.noStep, reason: n.reason || '', at: n.answeredAt } : null; }), dirAns = dirs.map((_, i) => slim(byQ.get('s' + (i + 1))));
  const pending = { today: todayAns.some(a => !a), dirs: dirAns.some(a => !a), decisions: decs.some((_, i) => !byQ.has('d' + (i + 1))) };
  // 第 3 件：第一個沒有被拒絕的今日可做做主；今日可做全部被拒絕，改照已採用的決定或方向，沒有就不出；沒有今日可做而已答，照第一題答案原文；兩樣都沒有，用第 1 位風險的測試
  const posNow = i => { const k = arr(s.riskNow).findIndex(n => n.rank === Number(today[i] && today[i].riskRank)); return k < 0 ? 99 : k; };   // 現時排序（riskNow）；沒有的照原序
  const main = today.map((_, i) => i).filter(i => !(todayAns[i] && todayAns[i].rejected)).sort((a, b) => posNow(a) - posNow(b) || a - b).concat(-1)[0], accepted = answers.filter(a => !a.rejected && a.kind !== 'today');
  const answeredAt = answers.length ? timeOf(answers[0].at) : null, endedAt = timeOf(v.endedAt), before = answeredAt != null && endedAt != null && answeredAt > endedAt;
  const third = today.length ? (main >= 0 ? { source: 'today', index: main, answers } : accepted.length ? { source: 'answer', rank: null, before, answers: accepted } : null)
    : answers.length ? { source: 'answer', rank: first && first.cheapestTest ? first.rank : null, before, answers }
    : first && first.cheapestTest ? { source: 'riskTest', rank: first.rank, answers } : null;
  return {
    todayAns, dirAns, pending, answers,
    headline: leadOf(s.overall || ''),
    // 第 1 件：由今日可做推出的風險只出弱點（那一步在第 3 件）；第 1 位風險的測試若已在第 3 件出，這裏不重複
    first: first ? { rank: first.rank, fromToday: !!first.fromToday, lead: leadOf(first.risk || ''), showTest: !first.fromToday && !(third && third.rank === first.rank && third.source !== 'today') } : null,
    // 第 2 件首條連紅方身份（舊資料是帶 persona 的物件；第四稿 D 批，Sol 審閱 N07）
    second: arr(v.blindAttacks).length ? { lead: leadOf(blindText(v.blindAttacks[0])), persona: v.blindAttacks[0] && typeof v.blindAttacks[0] === 'object' ? txt(v.blindAttacks[0].persona, 40) : '' } : null,
    third,
    // 其餘風險：第 2 位起、不是由今日可做推出的（由今日可做推出的已在第 3 件的其餘今日可做）
    otherRisks: risks.slice(1).filter(r => !r.fromToday).map(r => r.rank)
  };
}
// 轉強卡按結局今日三步出；舊格式的場次沒有，回應後不排轉強（Zero 交回的卡必被退，白開 AI）
export const canStrengthen = v => arr(v && v.synthesis && v.synthesis.ending && v.synthesis.ending.today).length > 0;
function phaseOf(v, match) {
  if (v.failed && !v.next) return 'failed';
  if (v.next) return { blue: 'blue', red: 'red', rebuttal: 'rebuttal', judge: 'judge', rejudge: 'judge', strengthen: 'strengthening', 'reattack-red': 'reattack', 'reattack-judge': 'reattack' }[v.next] || 'preparing';
  if (!v.rows.some(r => r.attacks.length)) return 'red';
  if (!v.synthesis) return v.rows.some(r => r.verdict) ? 'judge' : v.format === '全場' && match.status === 'rebuttal' ? 'rebuttal' : 'judge';
  if (!v.strengthen) return v.founder && v.founder.respondedAt ? (canStrengthen(v) ? 'strengthening' : 'adopted') : 'done';
  if (v.strengthen.partial) return 'strengthening';
  const cards = v.strengthen.cards;
  if (cards.every(c => c.status !== '擬議')) return 'adopted';
  return 'adopt';
}
// 全部場次（舊場排先、按開始時間）；每場有記分同較上場
export function listMatches(DIR, src, opts = {}) {
  const views = matchIds(DIR, src).map(id => loadMatch(DIR, src, id, opts)).filter(Boolean)
    .sort((a, b) => (b.legacy - a.legacy) || String(a.startedAt).localeCompare(String(b.startedAt)));
  // 較上場：只同同一類題目嘅上一場比
  views.forEach((v, i) => { v.n = i + 1; const p = views.slice(0, i).reverse().find(x => x.score && x.topic.type === v.topic.type && x.judgeRules === v.judgeRules && !x.judgeRulesMixed); if (p && v.score && !v.judgeRulesMixed) v.delta = { prevId: p.id, prevN: p.n, standing: v.score.standing - p.score.standing, wounded: v.score.wounded - p.score.wounded, fallen: v.score.fallen - p.score.fallen, ...(v.score.nextStep && p.score.nextStep ? { nextStep: Object.fromEntries(NEXT_STEPS.map(k => [k, v.score.nextStep[k] - p.score.nextStep[k]])) } : {}) }; });
  return views;
}
export const summaryOf = v => ({ id: v.id, n: v.n, legacy: v.legacy, topic: v.topic, format: v.format, phase: v.phase, ...(v.noStrengthen ? { noStrengthen: true } : {}), startedAt: v.startedAt, judgeRules: v.judgeRules, ...(v.judgeRulesMixed ? { judgeRulesMixed: true } : {}), score: v.score ? { standing: v.score.standing, wounded: v.score.wounded, fallen: v.score.fallen, ...(v.score.nextStep ? { nextStep: v.score.nextStep } : {}) } : null, cards: v.strengthen ? v.strengthen.cards.length : 0, packs: v.packs, failed: v.failed, next: v.next, budget: v.budget, turn: v.turn });

/* ---------- 外殼：核對 AI 交嘅每個回合（唔啱就退回或者截短，並記警告） ---------- */
function result(errors, warnings, data) { return { ok: !errors.length, errors, warnings, data }; }
// 判決規則 3（唯一推算處）：每擊分層照規矩整理——不成立沒有分層；只有「成立」可判致命，「部分」最多可以接受；打中而沒寫分層記為缺
// 同一攻擊只留一個判定：完全相同的重複列合併；互相矛盾的記 conflict（呼叫處退回），不按列次序靜靜取一條（Sol 審閱 S03）
export function tiersOf(list, aids) {
  const out = new Map();
  for (const x of arr(list)) {
    if (!x || (aids && !aids.has(x.attackId)) || !['成立', '部分', '不成立'].includes(x.landed)) continue;
    const base = { attackId: x.attackId, landed: x.landed, note: prose(x.note, 200) };
    const row = x.landed === '不成立' ? base : !TIERS.includes(x.tier) ? { ...base, missingTier: true } : { ...base, tier: x.landed === '部分' && x.tier === '致命' ? '可以接受' : x.tier };
    const had = out.get(x.attackId);
    if (!had) out.set(x.attackId, row);
    else if (had.landed !== row.landed || had.tier !== row.tier || !!had.missingTier !== !!row.missingTier) had.conflict = true;
  }
  return [...out.values()];
}
export const tierProblems = tiered => [
  ...(arr(tiered).some(x => x.missingTier) ? ['攻擊判定缺少分層：打中（成立或部分）的每一擊要寫 tier（致命、可以接受或錦上添花）'] : []),
  ...(arr(tiered).some(x => x.conflict) ? ['同一條攻擊有互相矛盾的判定：' + arr(tiered).filter(x => x.conflict).map(x => x.attackId).join('、') + '（每條攻擊只可以判一次）'] : [])
];
const cleanTier = ({ missingTier, conflict, ...x }) => x;
// 論點判決：有致命或所依事實屬錯＝倒下；否則有可以接受＝受傷；其餘（只有錦上添花、不成立或沒人攻擊）＝企得住。事實屬錯照留在判決上供重判及畫面用
export function verdictsFromTiers(claims, attacks, tiered) {
  const tierOf = new Map(arr(tiered).map(x => [x.attackId, x.tier]));
  return arr(claims).map(c => {
    const tiers = arr(attacks).filter(a => a && a.claimId === c.claimId).map(a => tierOf.get(a.id)).filter(Boolean);
    const verdict = c.factWrong || tiers.includes('致命') ? '倒下' : tiers.includes('可以接受') ? '受傷' : '企得住';
    const { factWrong, ...rest } = c;
    return { ...rest, ...(factWrong ? { factWrong: true } : {}), verdict };
  });
}
// 「所依事實屬錯」只在有依據時採用：理由要引外部來源，而所引來源全部經核實；沒有引（或引用已被外殼拿走）、來源未核實，或重判沒有核對機制，
// 都不作倒下，照攻擊分層判並提示（Sol 審閱 S06；第四稿 B1，N03）
function factWrongBacked(reasons, verified, w, label) {
  for (const r of reasons) if (r.factWrong) {
    const ext = refNums(r.reason), lost = String(r.reason || '').includes(NO_REF);
    if (!ext.length || lost || !ext.every(n => verified(n))) { r.factWrong = false; w.push(`${label}論點 ${r.claimId} 標明所依事實屬錯，但${ext.length ? '所引外部事實未核實' : '理由沒有引外部來源'}，不作被推翻，照攻擊判定`); }
  }
  return reasons;
}
// AI 先做自己做得到嘅測試（規劃書 3.15）：測試由邊個做；AI 已查結果（外部事實冇網址同查閱日期就當觀察）
export const TEST_BY = ['ai', 'founder', 'approval'];
const testByOf = (...xs) => xs.find(x => TEST_BY.includes(x)) || '';
function roundSourcesOf(list, access) {
  return arr(list).filter(validSource).slice(0, 30).map((s, i) => { const full = s.fullText === true && access !== 'search', t = txt(s.title, 160); return { n: Number(s.n) || i + 1, title: full || t.includes('只經搜尋摘要') ? t : t + '（只經搜尋摘要）', fullText: full, url: access === 'none' ? '' : txt(s.url, 400), readOn: txt(s.readOn, 10) }; });
}
function aiCheckedOf(list, warnings, where, roundSources = [], access = 'search+read') {
  return arr(list).filter(x => x && prose(x.finding, 300)).slice(0, 6).map(x => {
    const sources = arr(x.sources).filter(s => s && txt(s.title, 160)).slice(0, 5).map(s => { const url = /^https?:\/\//.test(String(s.url || '')) ? txt(s.url, 400) : ''; return { title: txt(s.title, 160), url, readOn: /^\d{4}-\d{2}-\d{2}$/.test(String(s.readOn || '')) ? s.readOn : url ? isoDay(new Date()) : '' }; });
    let label = x.label === 'fact' ? 'fact' : 'observation';
    if (access === 'none') sources.forEach(s => { s.url = ''; });
    if (label === 'fact' && !sources.some(s => s.url && s.readOn && roundSources.some(r => urlKey(r.url) === urlKey(s.url)))) { label = 'observation'; warnings.push(`${where}：所查網頁沒有列入本場來源，或欠網址、查閱日期，已由外部事實改為觀察`); }
    return { finding: prose(x.finding, 300), label, sources, minutes: Math.max(0, Math.min(120, Math.round(Number(x.minutes) || 0))) };
  });
}
export function checkBlue(j, { maxClaims = 6, ledger = null, access = 'search+read', items = null } = {}) {
  const e = [], w = [];
  if (!j || typeof j !== 'object') return result(['藍方未有交出論證'], w, null);
  const claims = arr(j.claims).filter(c => c && /^B\d{1,2}$/.test(String(c.id)) && prose(c.claim, 300));
  if (!claims.length) e.push('藍方沒有有效論點');
  if (claims.length > maxClaims) w.push(`論點多過 ${maxClaims} 條，已截短`);
  const ids = new Set(), sources = roundSourcesOf(j.sources, access);
  const data = {
    thesis: prose(j.thesis, 300), whyNow: prose(j.whyNow, 300),
    claims: claims.slice(0, maxClaims).filter(c => !ids.has(c.id) && ids.add(c.id)).map(c => ({ id: c.id, topic: txt(c.topic, 20) || '其他', claim: prose(c.claim, 300), evidence: Math.max(0, Math.min(4, Math.round(Number(c.evidence) || 0))), ...resolveSource(c.source, items, x => w.push(NAMES.dash.warnSourceRef.replace('{id}', '論點 ' + c.id).replace('{s}', x || '（空白）')), [], sources.map(x => x.n)), assumptionIds: arr(c.assumptionIds).map(String).slice(0, 5) })),
    strategies: arr(j.strategies).filter(s => s && /^S\d{1,2}$/.test(String(s.id)) && txt(s.name, 40)).slice(0, 4).map(s => ({ id: s.id, name: txt(s.name, 40), summary: prose(s.summary, 300), upside: prose(s.upside, 200), firstTest: prose(s.firstTest, 200), success: prose(s.success, 200), stop: prose(s.stop, 200) })),
    admittedWeaknesses: arr(j.admittedWeaknesses).slice(0, 6).map(x => x && typeof x === 'object' ? { claimId: String(x.claimId || ''), text: prose(x.text, 300) } : prose(x, 300)).filter(x => x && (typeof x === 'string' || x.text)),
    // 有網址冇查閱日期：用今次回合嘅日子（同日查嘅）
    sources: sources.map(s => ({ ...s, readOn: /^\d{4}-\d{2}-\d{2}$/.test(s.readOn) ? s.readOn : s.url ? isoDay(new Date()) : '' }))
  };
  data.aiChecked = aiCheckedOf(j.aiChecked, w, '藍方', data.sources, access);
  if (ledger) {
    const byId = new Map(arr(ledger.assumptions).map(a => [a.id, a]));
    for (const c of data.claims) {
      const original = c.assumptionIds; c.assumptionIds = original.filter(id => byId.has(id));
      if (original.length !== c.assumptionIds.length) w.push(NAMES.dash.warnClaimMissing.replace('{id}', c.id));
      if (original.length) { const ceiling = c.assumptionIds.length ? Math.max(...c.assumptionIds.map(id => Math.max(0, NAMES.EV_KEYS.indexOf(byId.get(id).grade)))) : 0; if (c.evidence > ceiling) { c.evidence = ceiling; w.push(NAMES.dash.warnClaimGrade.replace('{id}', c.id)); } }
    }
  }
  if (access === 'none') { data.sources.forEach(s => { s.url = ''; }); w.push(NAMES.dash.warnNoWeb); }
  if (!data.thesis) e.push('藍方未有寫出一句話主張');
  if (data.admittedWeaknesses.length < 1) w.push('藍方未有承認任何弱點');
  return result(e, w, data);
}
export function checkRed(j, blue, seats, actorIds = [], { allowIncomplete = false, access = 'search+read', traps = [], book = [], items = null } = {}) {
  const e = [], w = [];
  if (!j || typeof j !== 'object') return result(['紅方未有交出攻擊'], w, null);
  const sources = roundSourcesOf(j.sources, access), cited = mergeSources(book, sources);
  const cids = new Set(arr(blue.claims).map(c => c.id)), sids = new Set(arr(blue.strategies).map(s => s.id));
  const seen = new Set();
  const allowedTraps = new Set(arr(traps).map(value => txt(value, 300)).filter(Boolean));
  const attacks = arr(j.attacks).filter(a => a && /^R\d{1,3}$/.test(String(a.id)) && cids.has(a.claimId) && prose(a.attack, 300) && !seen.has(a.id) && seen.add(a.id)).slice(0, 18).map(a => {   // 說明寫最多 12 條；略多照收，免得截走最後一條論點的攻擊而要補跑一次
    const persona = txt(a.persona, 40) || '其他';
    if (seats && seats.length && !seats.includes(persona)) w.push(`有一條攻擊的身份不在席位內：${persona}`);
    const trap = txt(a.trap, 300);
    if (trap && allowedTraps.size && !allowedTraps.has(trap)) w.push(`紅方攻擊「${a.id}」的模式陷阱不是原句，已刪除。`);
    // 攻擊出處與藍方論點同一解析；沒有寫或認不得即 Zero 解讀，攻擊照留
    const src = txt(a.source, 120) ? resolveSource(a.source, items, s => w.push(NAMES.dash.warnSourceRef.replace('{id}', '一條紅方攻擊').replace('{s}', s)), [], cited.map(x => Number(x.n))) : { source: SRC.read };
    return { id: a.id, claimId: a.claimId, persona, ...src, attack: prose(a.attack, 300), failureScenario: prose(a.failureScenario, 300), refuteBy: prose(a.refuteBy, 300), severity: SEV.includes(a.severity) ? a.severity : '中', ...(trap && allowedTraps.has(trap) ? { trap } : {}) };
  });
  if (!attacks.length) e.push('紅方沒有有效攻擊（攻擊須對準藍方論點）');
  if (arr(j.attacks).length > attacks.length) w.push(`有 ${arr(j.attacks).length - attacks.length} 條攻擊格式不正確或未對準論點，已剔除`);
  const missing = [...cids].filter(id => !attacks.some(a => a.claimId === id));
  if (missing.length) { w.push(NAMES.dash.warnUnattacked.replace('{n}', missing.length)); if (missing.length >= cids.size / 2 && !allowIncomplete) e.push('紅方攻擊覆蓋不足'); }
  const blindAttacks = arr(j.blindAttacks).map(x => prose(x, 300)).filter(Boolean).slice(0, 3);
  if (!blindAttacks.length) e.push('紅方未有交出盲攻');
  const data = { attacks, blindAttacks, suggestedSeat: j.suggestedSeat && txt(j.suggestedSeat.name, 40) ? { name: txt(j.suggestedSeat.name, 40), why: prose(j.suggestedSeat.why, 200) } : null,
    strategyAttacks: arr(j.strategyAttacks).filter(a => a && sids.has(a.strategyId) && prose(a.attack, 300)).slice(0, 8).map(a => ({ strategyId: a.strategyId, attack: prose(a.attack, 300), severity: SEV.includes(a.severity) ? a.severity : '中' })),
    missedStrategy: j.missedStrategy && txt(j.missedStrategy.name, 40) ? { name: txt(j.missedStrategy.name, 40), summary: prose(j.missedStrategy.summary, 300) } : null,
    sources,
    seats: arr(j.seats).filter(s => s && seats.includes(s.persona)).slice(0, 6).map(s => { return { persona: txt(s.persona, 40), cares: prose(s.cares, 200), interests: prose(s.interests, 200), fears: prose(s.fears, 200), criteria: prose(s.criteria, 200), changeMind: prose(s.changeMind, 200), source: SRC.read, ...(actorIds.includes(s.counterpartId) ? { counterpartId: s.counterpartId } : {}) }; }) };
  data.aiChecked = aiCheckedOf(j.aiChecked, w, '紅方', cited, access);
  if (seats.some(name => !data.seats.some(s => s.persona === name))) e.push(NAMES.dash.warnSeatMissing);
  for (const card of data.seats) if (!card.interests || !card.fears || !card.criteria || !card.changeMind) e.push(NAMES.dash.warnSeatIncomplete.replace('{id}', card.persona));
  if (access === 'none') w.push(NAMES.dash.warnNoWeb);
  return result(e, w, data);
}
// 一句風險、弱點、建議或批評來自哪些紅方攻擊（程式只講自己核對過的事，不判斷說法對錯）：
// 每條所引攻擊都有程式核對過的出處（resolveSource 的概覽引文，或裁判沒有判「未能核實」的外部來源）才寫已附出處，否則寫明只是紅方的說法。
// must：這一項一定要寫來自哪條攻擊（最傷三點、轉強卡），沒有寫即照實標；舊場次的攻擊沒有出處欄（source），不補標籤。
export function riskBasis(ids, attacks, { factChecks = [], must = false } = {}) {
  if (!arr(attacks).some(a => a && a.source)) return '';
  const list = arr(ids).map(id => attacks.find(a => a && a.id === id)).filter(Boolean), failed = new Set(arr(factChecks).filter(x => x && x.ok !== true).map(x => Number(x.n)));
  if (!list.length) return must ? NAMES.dash.basisUnknown : '';
  const cited = a => arr(a.sourceRefs).some(r => r.source !== SRC.read) || arr(a.sourceExt).some(n => !failed.has(Number(n)));
  return list.every(cited) ? NAMES.dash.basisCited : NAMES.dash.basisNone;
}
export const basisMark = b => b === NAMES.dash.basisNone ? NAMES.dash.basisNoneShort : b === NAMES.dash.basisUnknown ? NAMES.dash.basisUnknownShort : '';
export function checkRebuttal(j, red, { items = null, book = [], access = 'search+read' } = {}) {
  const w = [], own = roundSourcesOf(j && j.sources, access), cited = mergeSources(book, own), extText = n => { const s = cited.find(x => Number(x.n) === n); return '外部 [' + n + ']' + (s ? '：' + clip(s.title, 60) : ''); };
  const highs = new Set(arr(red.attacks).filter(a => a.severity === '高').map(a => a.id));
  const ST = ['認低威', '推翻', '部分'];
  const all = arr(j && j.rebuttals);
  const rebuttals = all.filter(r => r && highs.has(r.attackId) && ST.includes(r.stance) && prose(r.text, 300)).slice(0, 10).map(r => { const { source, sourceRefs, sourceExt } = resolveSource(r.evidence || '無', items, x => w.push(NAMES.dash.warnSourceRef.replace('{id}', '一條反駁').replace('{s}', x || '（空白）')), ['無'], cited.map(x => Number(x.n))); return { attackId: r.attackId, stance: r.stance, text: prose(r.text, 300), evidence: (sourceRefs || []).map(x => x.source + '：' + x.field).concat((sourceExt || []).map(extText)).join('；') || source, ...(sourceRefs ? { evidenceRefs: sourceRefs } : {}) }; });
  if (all.length > rebuttals.length) w.push('反駁只可針對高嚴重攻擊，其餘已剔除');
  return result(highs.size && !rebuttals.length ? ['藍方沒有有效反駁'] : [], w, { rebuttals, sources: own });
}
export function checkJudge(j, blue, red, { access = 'search+read', page, canvas, book = [], pages = null, programPages = false } = {}) {
  const e = [], w = [];
  if (!j || typeof j !== 'object') return result(['裁判未有交出判定'], w, null);
  const claims = arr(blue.claims), aids = new Set(arr(red.attacks).map(a => a.id));
  const attackIdsOf = ids => [...new Set(arr(ids).map(String))].filter(id => aids.has(id)).slice(0, 4);
  // 判決規則 3：裁判只交每擊的 landed＋tier，論點判決由 verdictsFromTiers 推出（唯一推算處）；裁判自寫的論點判決不採用
  const attackVerdicts = tiersOf(j.attackVerdicts, aids);
  e.push(...tierProblems(attackVerdicts));
  // 判決由分層推出，漏判一擊會令論點靜靜變成站得住：紅方每一擊都要有判定
  { const judged = new Set(attackVerdicts.map(x => x.attackId)), miss = arr(red.attacks).filter(a => a && a.id && !judged.has(a.id)).map(a => a.id);
    if (miss.length) e.push('裁判未有判定所有攻擊：' + miss.slice(0, 5).join('、') + (miss.length > 5 ? ' 等 ' + miss.length + ' 條' : '') + '（每條攻擊都要判成立、部分或不成立）'); }
  // 每條論點都要一列評語（理由、urgency、事實屬錯欄）；漏交即退回，不補「未寫理由」當正常判決（Sol 審閱 G01）
  { const miss = claims.filter(c => !arr(j.verdicts).some(x => x && x.claimId === c.id && prose(x.reason, 300))).map(c => c.id);
    if (miss.length) e.push('裁判未判定所有論點：' + miss.join('、') + '（每條論點都要寫理由）'); }
  const reasons = claims.map(c => { const v = arr(j.verdicts).find(x => x && x.claimId === c.id) || {}; return { claimId: c.id, reason: prose(v.reason, 300) || '未寫理由', urgency: v.urgency === '現在' || v.urgency === '以後' ? v.urgency : '', factWrong: v.factWrong === true }; });
  // 第六稿 A2（F02）：寫錯或漏寫的 urgency 存成未知（''），不補「以後」，免重判時被當作裁判寫過而沿用
  // 漏「事實屬錯」一欄照收當否，但要提示（同一說明下 AI 時填時漏，盤點-讀寫位置.md 第八節）
  { const miss = claims.filter(c => { const v = arr(j.verdicts).find(x => x && x.claimId === c.id); return v && !('factWrong' in v); }).map(c => c.id);
    if (miss.length) w.push('裁判沒有寫「所依事實屬錯」一欄：論點 ' + miss.join('、') + '，當作否'); }
  const decisions = arr(j.founderDecisions), own = roundSourcesOf(j.sources, access), roundSources = mergeSources(book, own);
  if (decisions.some(d => !d || !prose(d.risk, 120))) e.push('裁判的創辦人決定缺少風險');
  // 三大風險由今日三步推出（同一件事只寫一次）；舊格式（示範及舊紀錄）自己寫了最傷三點的照舊用
  const own3 = arr(j.topRisks).length > 0 && !arr(j.ending && j.ending.today).some(c => c && !c.riskRank), checkList = l => checksOf(l, roundSources, pages);
  const data = {
    verdicts: [],
    topRisks: (own3 ? arr(j.topRisks) : []).filter(r => r && prose(r.risk, 300)).slice(0, 3).map((r, i) => {
      const testBy = testByOf(r.testBy, r.by), aiChecked = aiCheckedOf(r.aiChecked, w, `最傷第 ${i + 1} 位`, roundSources, access);
      if (testBy === 'ai' && !aiChecked.length) w.push(`最傷第 ${i + 1} 位：Zero 可自行完成的測試尚未進行`);
      const attackIds = attackIdsOf(r.attackIds);
      if (!attackIds.length) w.push(NAMES.dash.warnRiskNoAttack.replace('{n}', i + 1));
      return { rank: i + 1, risk: prose(r.risk, 300), attackIds, cheapestTest: prose(r.cheapestTest, 300), stop: prose(r.stop, 300), testBy, aiChecked };
    }),
    routes: arr(j.routes).filter(r => r && txt(r.name, 40)).slice(0, 5).map((r, i) => ({ id: /^S\d{1,2}$/.test(String(r.id)) ? r.id : 'S' + (9 + i), name: txt(r.name, 40), recommended: r.recommended === true, why: prose(r.why, 300), redScore: SEV.includes(r.redScore) ? r.redScore : '未評分', firstTest: prose(r.firstTest, 300), stop: prose(r.stop, 300) })),
    founderDecisions: decisions.filter(d => d && prose(d.question, 200) && arr(d.options).length >= 2 && prose(d.risk, 120)).slice(0, 3).map(d => ({ question: prose(d.question, 200), attackIds: attackIdsOf(d.attackIds), options: arr(d.options).slice(0, 3).map(o => txt(String(o), 120)), recommend: txt(String(d.recommend || ''), 10), why: prose(d.why, 300), risk: prose(d.risk, 120), ...(arr(d.checks).length ? { checks: checkList(d.checks) } : {}), ...(prose(d.conflict, 120) ? { conflict: prose(d.conflict, 120) } : {}) })),
    assumptionChanges: arr(j.assumptionChanges).filter(a => a && txt(a.change, 300)).slice(0, 12).map(a => ({ change: txt(a.change, 300), label: 'Zero 建議 · 未確認' })),
    attackVerdicts: attackVerdicts.map(cleanTier),
    overall: prose(j.overall, 300),
    sources: own,
    factChecks: arr(j.factChecks).filter(x => x && Number(x.n)).slice(0, 30).map(x => ({ n: Number(x.n), ok: x.ok === true, note: prose(x.note, 200) }))
  };
  const refs = new Set([...reasons.map(v => v.reason), ...data.attackVerdicts.map(v => v.note)].flatMap(refNums));
  let missing = 0; for (const n of refs) if (!data.factChecks.some(f => f.n === n)) { data.factChecks.push({ n, ok: false, note: '裁判未核對' }); missing++; }
  if (missing) w.push(NAMES.dash.warnUnchecked.replace('{n}', missing));
  if (access !== 'search+read') for (const f of data.factChecks) { f.ok = false; f.note = access === 'search' ? '只經搜尋摘要' : '這場未有上網'; }
  // 事實核對做完才推判決：未核實的外部事實不可令論點被推翻
  // 「核實」要三樣齊：來源在全場來源表而讀過全文、外殼讀到原頁（與 checksOf 同一判法）、裁判核對為真；裁判自填的 ok 不夠（第四稿 F 批，Sol F01）
  // programPages（P18c）：Antigravity 一場只經搜尋摘要，原頁由程式讀並交給裁判，以程式讀到的原頁作核實依據，不要求出處自報讀過全文
  const pageRead = n => { const src = roundSources.find(s => Number(s.n) === n), p = src && pages && pages.get(n); return !!(src && (src.fullText === true || programPages) && p && p.state === 'ok' && (!p.url || p.url === src.url)); };
  // 第六稿 A2（F01）：「已核實」以外殼讀到原頁為準；讀不到的不留裁判自填的 ok（只在外殼有提供原頁資料時套用）
  if (pages instanceof Map) for (const f of data.factChecks) if (f.ok === true && !pageRead(Number(f.n))) { f.ok = false; f.note = (f.note ? f.note + '；' : '') + '系統讀不到原頁，當作未核實'; }
  data.verdicts = verdictsFromTiers(factWrongBacked(reasons, n => (data.factChecks.find(f => f.n === n) || {}).ok === true && pageRead(n), w, ''), arr(red.attacks), attackVerdicts);
  // urgency 決定受傷論點屬「先補一步」還是「照做」：受傷而漏寫或寫錯即退回，不當作以後；其餘論點用不到 urgency，只提示（第四稿 B1，Sol 審閱 N04、G01）
  { const rawU = id => (arr(j.verdicts).find(x => x && x.claimId === id) || {}).urgency, odd = data.verdicts.filter(v => rawU(v.claimId) !== '現在' && rawU(v.claimId) !== '以後');
    const hurt = odd.filter(v => v.verdict === '受傷').map(v => v.claimId), rest = odd.filter(v => v.verdict !== '受傷').map(v => v.claimId);
    if (hurt.length) e.push('論點 ' + hurt.join('、') + ' 有可以接受的弱點，但沒有寫明阻不阻住目前一站（urgency 要寫「現在」或「以後」）');
    if (rest.length) w.push('論點 ' + rest.join('、') + ' 沒有寫明阻不阻住目前一站（現在／以後），記為未知'); }
  data.aiChecked = aiCheckedOf(j.aiChecked, w, '裁判', roundSources, access);
  if (access === 'none') w.push(NAMES.dash.warnNoWeb);
  { const en = endingOf(j.ending, { attackIdsOf, checkList, claimIds: claims.map(c => c.id), riskRanks: own3 ? data.topRisks.map(r => r.rank) : null, sourceNs: roundSources.map(s => s.n), page, canvas }); data.ending = en.ending; w.push(...en.warnings);
    if (!own3) data.topRisks = arr(en.ending && en.ending.today).map(c => {
      if (!c.attackIds.length) w.push(NAMES.dash.warnRiskNoAttack.replace('{n}', c.riskRank));
      // 第七稿規則 1：由今日可做推出的風險不另存第一步及兩種結果（讀 todayStepOf）
      return { rank: c.riskRank, fromToday: true, risk: c.weakness, attackIds: c.attackIds, testBy: 'founder', aiChecked: [] };
    }); }
  if (!data.topRisks.length) e.push(own3 || !arr(j.ending && j.ending.today).length ? '裁判未有列出今日三步' : '裁判的今日三步全部不合格');
  if (!data.attackVerdicts.length) w.push('裁判未有逐條判定攻擊，紅方命中率不會顯示');
  return result(e, w, data);
}

// J4 單元 N：裁判判完即出的結局（今日卡最多 3、策略最多 3）。不合格的項只丟棄並記提示，不改正；出處對不上的句子拿走
const WHEN = ['今日', '聽日'], CANVAS = CELLS.filter(c => !['產品要求', '外部角色'].includes(c));
// 一步加兩種結果：首判（endingOf）及補擬（checkRestep）共用同一套核對
const stepDay = c => c && c.step && c.step.when === '明日' ? { ...c, step: { ...c.step, when: '聽日' } } : c;
const ifsOf = c => arr(c.ifs).filter(x => x && prose(x.see, 200) && prose(x.then, 200)).slice(0, 2).map(x => ({ see: prose(x.see, 200), then: prose(x.then, 200) }));
const stepOf = c => ({ who: '你', what: prose(c.step.what, 300), when: c.step.when, minutes: Number(c.step.minutes) });
const stepWhy = c => !c.step || c.step.who !== '你' ? '要由你做' : !prose(c.step.what, 300) ? '一步' : !WHEN.includes(c.step.when) ? '今日或聽日'
  : !(Number.isInteger(Number(c.step.minutes)) && Number(c.step.minutes) >= 1 && Number(c.step.minutes) <= 120) ? '分鐘' : ifsOf(c).length < 2 ? '兩種結果' : '';
// 補擬的一步：只收今次要補的名次；「由你做」由程式填。做甚麼一欄不可寫日子，因為日期由程式按答案計；不可把已不採用的一步原樣交回
const bare = s => String(s || '').replace(/[\s\p{P}\p{S}]/gu, '');
export function checkRestep(j, { ranks = [], rejected = {} } = {}) {
  const w = [], cards = [];
  arr(j && j.cards).slice(0, 6).forEach((c0, i) => {
    const c = stepDay(c0 && typeof c0 === 'object' && c0.step && typeof c0.step === 'object' ? { ...c0, step: { ...c0.step, who: '你' } } : c0), rank = Number(c && c.riskRank);
    const why = !c || typeof c !== 'object' ? '格式' : !ranks.map(Number).includes(rank) ? '名次' : cards.some(x => x.riskRank === rank) ? '名次重複' : stepWhy(c)
      || (/今日|今天|聽日|(?<![說寫列註注證聲表標訂指講查問載])明日|明天/.test(c.step.what) ? '做甚麼寫了日子' : arr(rejected[rank]).some(x => bare(x) === bare(c.step.what)) ? '與你已不採用的一步相同' : '');
    if (why) { w.push(NAMES.dash.warnRestepDrop.replace('{n}', i + 1).replace('{why}', why)); return; }
    cards.push({ riskRank: rank, step: stepOf(c), ifs: ifsOf(c) });
  });
  return result(cards.length ? [] : ['沒有交回合格的一步'], w, { cards });
}
// riskRanks 為 null：名次由程式按交回次序連續排（不合格的不佔名次），Zero 寫的 firstStep 按原次序換成新名次
export function endingOf(raw, { attackIdsOf = () => [], checkList = () => [], claimIds = [], riskRanks = [], sourceNs = [], page, canvas } = {}) {
  const w = [];
  if (!raw || typeof raw !== 'object') return { ending: null, warnings: w };
  const ns = new Set(sourceNs.map(Number)), refsOk = t => !String(t || '').includes(NO_REF) && refNums(t).every(n => ns.has(n));
  const keepRef = (t, where) => { if (!t) return ''; if (refsOk(t)) return t; w.push(NAMES.dash.warnEndingSource.replace('{w}', where)); return ''; };
  const today = [], ranks = new Set(), newRank = new Map();
  arr(raw.today).slice(0, 6).map(stepDay).forEach((c, i) => {
    const why = !c || typeof c !== 'object' ? '格式' : riskRanks && !riskRanks.includes(Number(c.riskRank)) ? '最傷名次' : riskRanks && ranks.has(Number(c.riskRank)) ? '名次重複'
      : !arr(c.claimIds).length || arr(c.claimIds).some(id => !claimIds.includes(id)) ? '論點編號' : !prose(c.weakness, 300) ? '弱點' : stepWhy(c);
    if (why) { w.push(NAMES.dash.warnEndingDrop.replace('{n}', i + 1).replace('{why}', why)); return; }
    if (today.length >= 3) return;
    const rank = riskRanks ? Number(c.riskRank) : today.length + 1;
    ranks.add(rank); newRank.set(riskRanks ? rank : i + 1, rank);
    today.push({ riskRank: rank, weakness: prose(c.weakness, 300), claimIds: arr(c.claimIds).map(String), attackIds: attackIdsOf(c.attackIds), checks: checkList(c.checks), options: arr(c.options).map(x => prose(x, 200)).filter(Boolean).slice(0, 3),
      step: stepOf(c),
      zeroChecked: keepRef(prose(c.zeroChecked, 400), '今日卡 ' + (i + 1)), passLine: prose(c.passLine, 200),
      numbers: arr(c.numbers).map(x => prose(x, 160)).filter(Boolean).slice(0, 5).map(x => keepRef(x, '今日卡 ' + (i + 1))).filter(Boolean),
      ifs: ifsOf(c) });
  });
  const strategy = [];
  arr(raw.strategy).slice(0, 6).forEach((s, i) => {
    const ch = s && s.changes && typeof s.changes === 'object' ? s.changes : null, cell = ch ? cellName(ch.cell) : '', made = ch && ch.kind === 'canvas' ? changeOf(ch, page, canvas) : null;
    const why = !s || !prose(s.title, 200) ? '建議' : !ch || !['path', 'canvas'].includes(ch.kind) ? '會改到甚麼'
      : ch.kind === 'canvas' && (!CANVAS.includes(cell) || !made) ? '生意模式格' : ch.kind === 'path' && !prose(ch.text, 200) ? '業務路徑'
      : !prose(s.cost, 200) || !prose(s.risk, 200) ? '代價及風險' : '';
    if (why) { w.push(NAMES.dash.warnStrategyDrop.replace('{n}', i + 1).replace('{why}', why)); return; }
    if (strategy.length >= 3) return;
    const fs1 = Number(s.firstStep);
    strategy.push({ title: prose(s.title, 200), attackIds: attackIdsOf(s.attackIds), why: prose(s.why, 300),
      changes: ch.kind === 'canvas' ? { kind: 'canvas', ...made } : { kind: 'path', text: prose(ch.text, 200) },
      cost: prose(s.cost, 200), risk: prose(s.risk, 200), firstStep: newRank.get(fs1) || null, ...(arr(s.checks).length ? { checks: checkList(s.checks) } : {}) });
  });
  return { ending: { today, strategy }, warnings: w };
}
// 重判：只可以改指定幾條（≤3）
// 重判（判決規則 3）：只收指定論點各攻擊的 landed＋tier，論點判決照 verdictsFromTiers 推出；重判沒有交的攻擊沿用原判（prior）並提示
// explicit：創辦人指定了要重判的論點，指定的每一條都要交回（Sol 審閱 G02）；沒有指定才由 Zero 揀最多三條
export function checkRejudge(j, targets, { access = 'search+read', attacks = [], prior = [], priorVerdicts = [], explicit = false } = {}) {
  const e = [], w = [], picked = [...new Set(arr(j && j.verdicts).filter(v => v && targets.includes(v.claimId) && prose(v.reason, 300)).map(v => v.claimId))].slice(0, 3);
  if (explicit) { const miss = targets.slice(0, 3).filter(id => !picked.includes(id)); if (miss.length) e.push('重判未有回應你指定的論點：' + miss.join('、')); }
  const mine = arr(attacks).filter(a => a && picked.includes(a.claimId)), aids = new Set(mine.map(a => a.id));
  const fresh = tiersOf(j && j.attackVerdicts, aids);
  e.push(...tierProblems(fresh).map(s => '重判：' + s));
  // 沿用的原判只取有分層、沒有矛盾的一列（第四稿 B2，Sol 審閱 S03）；矛盾的要重判，否則下面「缺」即退回
  const freshIds = new Set(fresh.map(x => x.attackId)), kept = tiersOf(prior, aids).filter(x => !freshIds.has(x.attackId) && !x.missingTier && !x.conflict);
  if (kept.length) w.push(`重判沒有重新判定 ${kept.length} 條攻擊，沿用原判`);
  // 原判沒有分層（舊規則場次）或根本沒判的攻擊不可沿用：所選論點每一擊都要有可推算的判定
  { const covered = new Set([...fresh, ...kept].map(x => x.attackId)), miss = mine.filter(a => !covered.has(a.id)).map(a => a.id);
    if (miss.length) e.push('重判要逐條判定所選論點的全部攻擊：缺 ' + miss.join('、')); }
  // 「所依事實屬錯」（第四稿 B2）：重判沒有逐條核對外部來源，不可新判事實屬錯；首判已核實的照留，重判寫明 "factWrong": false 才取消
  const pvOf = id => arr(priorVerdicts).find(x => x && x.claimId === id) || {};
  const reasons = picked.map(id => { const v = arr(j.verdicts).find(x => x && x.claimId === id), pv = pvOf(id);
    if (v.factWrong === true && pv.factWrong !== true) w.push(`重判：論點 ${id} 標明所依事實屬錯，但重判沒有核對機制，不作被推翻，照攻擊判定`);
    return { claimId: id, reason: prose(v.reason, 300) || '重判', factWrong: v.factWrong === false ? false : pv.factWrong === true }; });
  const verdicts = verdictsFromTiers(reasons, mine, [...fresh, ...kept]).map(x => {
    const u = (arr(j.verdicts).find(v => v && v.claimId === x.claimId) || {}).urgency;
    return u === '現在' || u === '以後' ? { ...x, urgency: u } : x;
  });
  // 重判寫了 urgency 而不是「現在／以後」即退回，不靜靜沿用原判（第四稿 F 批，Sol F02）
  { const odd = picked.filter(id => { const u = (arr(j.verdicts).find(v => v && v.claimId === id) || {}).urgency; return u != null && u !== '' && u !== '現在' && u !== '以後'; });
    if (odd.length) e.push('重判：論點 ' + odd.join('、') + ' 的 urgency 寫錯（要寫「現在」或「以後」）'); }
  // 受傷論點要有 urgency 分「先補一步」或「照做」：重判沒有寫、原判亦沒有寫明（未知）即退回；原判有的沿用（第四稿 B2，Sol 審閱 N04）
  { const bad = verdicts.filter(x => x.verdict === '受傷' && !x.urgency && pvOf(x.claimId).urgency !== '現在' && pvOf(x.claimId).urgency !== '以後').map(x => x.claimId);
    if (bad.length) e.push('重判：論點 ' + bad.join('、') + ' 有可以接受的弱點，但沒有寫明阻不阻住目前一站（urgency 要寫「現在」或「以後」）'); }
  if (!verdicts.length) e.push('裁判未有交出重判結果');
  return result(e, w, { verdicts, attackVerdicts: fresh.map(cleanTier), kept: kept.map(cleanTier), sources: roundSourcesOf(j && j.sources, access) });
}
// 今日三步、方向及決定題所引的網上事實（創辦人 2026-12-15「事實由程式供給」）：Zero 交一句解讀、來源編號及原頁逐字一句；
// 對到原頁就由原頁取整段及所屬標題（page-text.mjs findQuote），對不到或讀不到照實記下原因。只說「原頁有這一句」，不替解讀背書。
// pages：Map 來源編號 → { state, text }（run.mjs matchPages）；沒有給 pages（沒有上網或測試）一律當讀不到
const CHECKS_MAX = 3;
function checksOf(list, sources, pages) {
  return arr(list).filter(c => c && prose(c.finding, 300)).slice(0, CHECKS_MAX).map(c => {
    const n = Number(c.n) || 0, src = sources.find(s => Number(s.n) === n), p = src && pages && pages.get(n), page = p && p.state === 'ok' && (!p.url || p.url === src.url) ? p : null, hit = page ? findQuote(page.text, txt(c.quote, 500)) : null;
    return { finding: prose(c.finding, 300), n: src ? n : 0, quote: hit ? hit.quote : txt(c.quote, 500), found: !!hit, ...(hit ? { heading: txt(hit.heading, 160), passage: hit.passage } : { miss: !src ? 'source' : page ? 'quote' : 'page' }) };
  });
}
// 題目理由用：創辦人在待決事項作答時看不到場次頁，所以解讀及對不對得到原頁一併寫
export const checksNote = list => arr(list).length ? 'Zero 查到：' + arr(list).map(c => `${c.finding.replace(/。$/, '')}（${c.found ? NAMES.dash.checkFoundShort : c.miss === 'quote' ? NAMES.dash.checkQuoteShort : c.miss === 'source' ? NAMES.dash.checkSourceShort : NAMES.dash.checkUnreadShort}）`).join('；') : '';
// 你嘅行動「必須先問」：改價、承諾（關鍵伙伴）、改里程碑（設計稿 3.4：外殼重算，AI 填嘅值唔理）
export const askFirstOf = c => arr(c.changes).some(x => x.cell === '收入' || x.cell === '關鍵伙伴') || arr(c.routeImpact).some(r => r.change && r.change !== 'none') || !!adoptWrites(c);   // 會寫入生意模式圖的卡，不可被「其餘照 Zero 建議」帶過
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// 轉強卡機械核對（設計稿 3.4）：唔合格嘅卡退回並記原因
// 交 Zero 的轉強卡副本剔走舊場次已存而已拿走的欄（2026-12-15：routeImpact value、假設變化的編號及取代；舊檔仍有，免 Zero 照抄）
export const withoutRouteValue = s => s && typeof s === 'object' ? { ...s, cards: arr(s.cards).map(c => c && typeof c === 'object' ? { ...c, routeImpact: arr(c.routeImpact).map(r => { if (!r || typeof r !== 'object') return r; const { value, ...rest } = r; return rest; }), ...(Array.isArray(c.assumptionChanges) ? { assumptionChanges: c.assumptionChanges.map(a => { if (!a || typeof a !== 'object') return a; const { assumptionId, supersedes, ...rest } = a; return rest; }) } : {}) } : c) } : s;
export function checkStrengthen(j, v, { now = new Date(), matchId = '', access = 'search+read', page, canvas, pageId = '', book = [] } = {}) {
  const w = [], rejected = [];
  if (!j || !Array.isArray(j.cards)) return { ...result(['藍方未有交出轉強卡'], w, null), rejected };
  const claims = new Map(v.rows.map(r => [r.claim.id, r])), atk = new Map(v.rows.flatMap(r => r.attacks.map(a => [a.id, a])));
  const votes = new Map(arr(v.founder && v.founder.votes).map(x => [x.ref, x.agree]));
  const last = isoDay(addDays(now, 1)); // 第一步今日或聽日（創辦人 2026-12-14：14 日內測試太理論化）
  const ids = new Set(), cards = [], own = roundSourcesOf(j.sources, access), roundSources = mergeSources(book, own);
  // 精簡卡（2026-12-15 創辦人揀 A）：Zero 只交名次（或你不同意的論點）、處理方式、理由、改哪格、路線影響、推薦；
  // 論點、攻擊、批評、判決及第一步由程式按今日三步取，同一件事不寫兩次。自帶 from 的是舊格式，照舊處理
  const steps = arr(v.synthesis && v.synthesis.ending && v.synthesis.ending.today);
  const expand = c => {
    if (!c || c.from || !(c.rank || c.claimId)) return c;
    const s = steps.find(x => Number(x.riskRank) === Number(c.rank)), r = s ? null : claims.get(String(c.claimId || ''));
    if (!s && !r) return { ...c, from: { claimIds: [] } };
    const a = r ? r.attacks.filter(x => x.landed !== '不成立') : [];
    return { ...c, critique: s ? s.weakness : r.claim.claim, from: s ? { claimIds: s.claimIds, attackIds: arr(s.attackIds), topRiskRank: s.riskRank } : { claimIds: [r.claim.id], attackIds: a.slice(0, 1).map(x => x.id) }, test: { fromToday: s ? s.riskRank : 0 } };   // 第七稿規則 1：精簡卡只留名次，第一步及日期由 todayStepOf 推出，不抄不補
  };
  const leanCards = j.cards.some(c => c && !c.from && (c.rank || c.claimId));
  for (const [k, c0] of j.cards.slice(0, 12).entries()) {
    const c = expand(c0), n = k + 1, bad = why => rejected.push({ id: String(c && c.id || '?'), n, why });
    if (!c || !/^T\d{1,2}$/.test(String(c.id)) || ids.has(c.id)) { bad('編號不正確或重複'); continue; }
    const from = c.from || {}, cids = arr(from.claimIds).map(String), aids = arr(from.attackIds).map(String);
    if (!cids.length || cids.some(x => !claims.has(x))) { bad('指向不存在的論點'); continue; }
    if (aids.some(x => !atk.has(x))) { bad('指向不存在的攻擊'); continue; }
    const verdict = (claims.get(cids[0]).verdict || {}).verdict || '';
    const disagreed = cids.some(x => votes.get(x) === false) || arr(v.founder && v.founder.challenges).some(x => cids.includes(x.claimId));
    const riskRank = [1, 2, 3].includes(Number(from.topRiskRank)) && arr(v.synthesis && v.synthesis.topRisks).some(r => Number(r.rank) === Number(from.topRiskRank)) ? Number(from.topRiskRank) : 0;
    if (verdict === '企得住' && !disagreed && !riskRank) { bad(NAMES.verdictName(verdict) + '的論點不需出卡'); continue; }
    if (!HANDLING.includes(c.handling)) { bad('處理方式不正確'); continue; }
    if (verdict === '倒下' && !['修正', '反轉做優勢'].includes(c.handling)) { bad(NAMES.verdictName(verdict) + '的論點只可修正或反轉'); continue; }
    if (JSON.stringify(c).match(/"(?:evidence|grade|證據級)"\s*:/)) { bad('卡內不可寫證據級'); continue; }
    const given = arr(c.changes).filter(x => x && (x.cell || x.old || x.new)), changes = given.map(x => changeOf(x, page, canvas)).filter(Boolean);
    if (given.length > changes.length) { bad(given.some(x => !cellName(x.cell)) ? '生意模式格名不正確' : '改生意模式一格沒有寫明新寫法'); continue; }
    if (['修正', '反轉做優勢'].includes(c.handling) && !changes.length) { bad('修正或反轉須寫明修改哪一格'); continue; }
    if (changes.length > 1) { w.push(`第 ${n} 張轉強卡：一張卡只改一格，只留「${changes[0].cell}」，其餘已拿走`); changes.length = 1; }   // 創辦人在題目只看到一格，不可多寫
    const t = c.test || {}, fixed = t.fromToday !== undefined;
    if (fixed && !riskRank && !disagreed) { bad('不屬最傷三點，你亦沒有表示不同意'); continue; }
    if (fixed && riskRank && cards.some(x => x.from.topRiskRank === riskRank)) { bad('同一名次已有一張卡'); continue; }
    if (!fixed && (!prose(t.what, 300) || !prose(t.stop, 300))) { bad('沒有今日或聽日開始得到的測試與停止條件'); continue; }
    let by = /^\d{4}-\d{2}-\d{2}$/.test(String(t.by || '')) ? t.by : last;
    if (by > last) { w.push(`第 ${n} 張轉強卡的第一步遲過聽日，已改為 ${zhDay(last)}`); by = last; }
    if (by < isoDay(now)) by = last;
    const card = {
      id: c.id, from: { claimIds: cids, attackIds: aids, verdict, persona: txt(from.persona, 40) || (atk.get(aids[0]) || {}).persona || '', topRiskRank: Number(from.topRiskRank) || null, founderVote: disagreed ? '唔同意' : votes.has(cids[0]) ? '同意' : '未投' },
      critique: prose((atk.get(aids[0]) || {}).attack, 300) || prose(c.critique, 300), judgeSaid: prose((claims.get(cids[0]).verdict || {}).reason, 300) || prose(c.judgeSaid, 300),   // 照紅方攻擊及裁判理由原文；原文沒有才用 Zero 寫的
      handling: c.handling, whyThis: prose(c.whyThis, 300), changes, advantage: c.handling === '反轉做優勢' ? prose(c.advantage, 300) : '',
      assumptionChanges: arr(c.assumptionChanges).filter(a => a && prose(a.text, 300)).slice(0, 4).map(a => ({ change: ['改寫', '新增', '拆開', '加限制', '取代'].includes(a.change) ? a.change : '改寫', text: prose(a.text, 300), cheapestTest: prose(a.cheapestTest, 300) })),
      routeImpact: arr(c.routeImpact).filter(r => r && txt(r.milestoneId, 20)).slice(0, 3).map(r => ({ milestoneId: txt(r.milestoneId, 20), change: ['delay', 'retarget', 'add', 'retire', 'trial', 'newLine', 'none'].includes(r.change) ? r.change : 'none', detail: prose(r.detail, 300) })),   // J4 過關核對（2026-12-15）：value 沒有任何畫面或寫入讀，硬要 Zero 填一句只會多一處寫錯，已拿走
      test: fixed ? { fromToday: t.fromToday, testBy: '', founderAction: '', aiChecked: [] } : { what: prose(t.what, 300), by, testBy: testByOf(t.testBy, t.by) || (prose(t.founderAction, 200) ? 'founder' : ''), success: prose(t.success, 300), stop: prose(t.stop, 300), founderAction: prose(t.founderAction, 200), costHours: Math.max(0, Math.min(40, Number(t.costHours) || 0)), aiChecked: aiCheckedOf(t.aiChecked, w, `第 ${n} 張轉強卡`, roundSources, access) },
      reattacks: [], status: '擬議', label: 'Zero 建議 · 未確認', founderNote: ''
    };
    // AI 自己做得到嘅測試唔交畀你做；應查而未查嘅照出卡，標「AI 未查」
    if (card.test.testBy === 'ai' && card.test.founderAction) { w.push(`第 ${n} 張轉強卡：Zero 可自行完成的測試不需由你進行，已剔除「你要做」`); card.test.founderAction = ''; }
    if (card.test.testBy === 'ai' && !card.test.aiChecked.length) { card.test.aiNote = /時限/.test(JSON.stringify(t)) ? '時限不足' : '未查'; w.push(`第 ${n} 張轉強卡：Zero 可自行完成的測試尚未進行`); }
    card.askFirst = askFirstOf(card);
    ids.add(card.id); cards.push(card);
  }
  if (cards.length > 8) { w.push('轉強卡多於八張，已截短'); cards.length = 8; }
  if (leanCards && cards.length > 5) { w.push('轉強卡多於五張，已截短'); cards.length = 5; }
  const kept = new Set(cards.map(c => c.id)), raw = new Map(j.cards.map(c => [c && c.id, c])), inCard = new Set(cards.flatMap(c => c.from.claimIds));
  const data = {
    matchId, ...(pageId ? { pageId } : {}), sources: own, basedOn: { blue: 'blue.json', red: 'red.json', rebuttal: v.rebuttals ? 'rebuttal.json' : '', judge: 'judge.json' }, cards,
    accepted: leanCards ? v.rows.filter(r => r.verdict && ['受傷', '倒下'].includes(r.verdict.verdict) && !inCard.has(r.claim.id)).map(r => ({ claimId: r.claim.id, note: '' })) : arr(j.accepted).filter(a => a && claims.has(a.claimId)).slice(0, 12).map(a => ({ claimId: a.claimId, note: prose(a.note, 300) })),
    modelRevision: leanCards ? (cards.some(c => c.changes.length) ? { version: 2, summary: '', cells: cards.flatMap(c => c.changes.map(x => ({ cell: x.cell, text: x.after, old: x.old, new: x.new, how: x.how, fromCardId: c.id }))) } : null) : j.modelRevision ? { version: Number(j.modelRevision.version) || 2, summary: prose(j.modelRevision.summary, 300), cells: arr(j.modelRevision.cells).filter(x => x && cellName(x.cell) && kept.has(x.fromCardId) && prose(x.text, 300)).map(x => ({ cell: cellName(x.cell), text: prose(x.text, 300), fromCardId: x.fromCardId })) } : null,
    founderQuestions: (leanCards ? cards.map(c => ({ cardId: c.id, recommend: raw.get(c.id).recommend, why: c.whyThis })) : arr(j.founderQuestions)).filter(q => q && kept.has(q.cardId)).map(q => ({ cardId: q.cardId, recommend: Object.values(ADOPT_OPTS).includes(q.recommend) ? q.recommend : ({ A: ADOPT_OPTS.adopt, B: ADOPT_OPTS.test, C: ADOPT_OPTS.reject })[q.recommend] || ADOPT_OPTS.adopt, why: prose(q.why, 300) }))   // 推薦用程式三個選項（舊 A/B/C 照對應），不存 Zero 自擬題目
  };
  for (const r of rejected) w.push(`第 ${r.n} 張轉強卡已退回：${r.why}`);
  return { ...result(cards.length ? [] : ['全部轉強卡均不合格'], w, data), rejected };
}
export function checkReattackRed(j, cards, { access = 'search+read' } = {}) {
  const ids = new Set(cards.map(c => c.id));
  const attacks = arr(j && j.attacks).filter(a => a && ids.has(a.cardId) && prose(a.attack, 300)).map(a => ({ cardId: a.cardId, persona: txt(a.persona, 40) || '紅方', attack: prose(a.attack, 300), severity: SEV.includes(a.severity) ? a.severity : '中' }));
  const one = [...new Map(attacks.map(a => [a.cardId, a])).values()];
  return result(one.length ? [] : ['紅方未有再攻任何一張卡'], one.length < ids.size ? [`紅方只再攻了 ${one.length}／${ids.size} 張卡`] : [], { attacks: one, sources: roundSourcesOf(j && j.sources, access) });
}
export function checkReattackJudge(j, attacks, { access = 'search+read' } = {}) {
  // 判決規則 3：每張卡的一擊交 landed＋tier，卡的判決照 verdictsFromTiers 推出（一張卡當一條論點、該擊當它唯一的攻擊）
  const ids = new Set(attacks.map(a => a.cardId)), list = arr(j && j.verdicts).filter(v => v && ids.has(v.cardId));
  const tiered = tiersOf(list.map(v => ({ attackId: v.cardId, landed: v.landed, tier: v.tier, note: v.reason }))), byCard = new Map(tiered.map(x => [x.attackId, x]));
  const rows = [...new Map(list.map(v => [v.cardId, v])).values()];
  const e = tierProblems(tiered).map(s => '再攻判卡：' + s);
  const verdicts = verdictsFromTiers(rows.filter(v => byCard.has(v.cardId)).map(v => ({ claimId: v.cardId, reason: prose(v.reason, 300) || '未寫理由' })), tiered.map(x => ({ id: x.attackId, claimId: x.attackId })), tiered)
    .map(({ claimId, ...v }) => { const t = byCard.get(claimId); return { cardId: claimId, ...v, landed: t.landed, ...(t.tier ? { tier: t.tier } : {}) }; });
  // 每張被再攻的卡都要有判定；漏判一張即退回，不沿用前一輪判決或原推薦（Sol 審閱 S05）
  { const miss = [...ids].filter(id => !verdicts.some(v => v.cardId === id)); if (miss.length) e.push('裁判未有判定所有轉強卡：缺 ' + miss.join('、')); }
  return result(e, [], { verdicts, sources: roundSourcesOf(j && j.sources, access) });
}

// 交給 Zero 的範例用新格式：由示範場次（舊格式）轉出，兩處不必各寫一份
export function leanExample(judge, strengthen) {
  const ranks = arr(judge.topRisks), { topRisks, aiChecked, ...jr } = judge, en = judge.ending || {};
  const order = arr(en.today).map(t => t.riskRank);
  const ck = [{ finding: '一句中文解讀，連原頁的條件及範圍', n: 1, quote: '原頁逐字一句' }];
  return {
    judge: { ...jr, verdicts: arr(jr.verdicts).map(({ verdict, ...v }) => v), ending: { today: arr(en.today).map(({ riskRank, zeroChecked, numbers, ...t }, i) => ({ ...t, attackIds: arr((ranks.find(r => r.rank === riskRank) || {}).attackIds), checks: i ? [] : ck, options: [] })), strategy: arr(en.strategy).map(s => ({ ...s, firstStep: order.indexOf(s.firstStep) + 1 || null })) } },
    strengthen: { cards: arr(strengthen.cards).filter(c => order.includes(c.from && c.from.topRiskRank) || (c.from && c.from.founderVote === '唔同意')).map((c, i) => ({ id: c.id, ...(order.includes(c.from.topRiskRank) ? { rank: order.indexOf(c.from.topRiskRank) + 1 } : { claimId: c.from.claimIds[0] }), handling: c.handling, whyThis: c.whyThis, changes: arr(c.changes).slice(0, 1).map(x => ({ cell: x.cell, old: i ? x.before : '', new: x.after })), routeImpact: arr(c.routeImpact).slice(0, 1), recommend: '採用' })) }
  };
}

/* ---------- 問題包（外殼機械出，唔使 AI） ---------- */
const KM_LABEL = { '一擊倒下': '一擊倒下', '最傷': '最傷', '盲點': '盲點', '反轉': '反轉', '漏咗嘅路': '遺漏的路線' };
const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// 今日可做一題：首判及補擬共用；補擬的寫明是 Zero 補擬，並帶他之前不採用的一步及原因
// 原因題：again＝不採用之後會補擬（只限首判的今日可做），理由寫明原因會用來另擬一步
const whyQuestion = again => ({ id: 'why', priority: 99, ask: NAMES.dash.end_whyAsk, kind: 'choice', options: [{ text: '沒有', rec: true }, { text: NAMES.dash.end_whyWrite, input: true }], inputHint: NAMES.dash.end_whyHint, value: '沒有', why: again ? NAMES.dash.end_whyAgain : NAMES.dash.end_whyWhy });
function todayQuestion(v, c) {
  const value = c.step.when === '今日' ? NAMES.dash.end_today : NAMES.dash.end_tomorrow, old = c.replaced;
  return { id: stepQid(c), priority: c.riskRank, ask: clip(`「${clip(c.weakness, 60)}」${basisMark((arr(v.synthesis.topRisks).find(r => Number(r.rank) === c.riskRank) || {}).basis)}→ ${old ? NAMES.dash.restep_ask : '一步：'}${clip(c.step.what, 80)}（你 · ${c.step.when === '聽日' ? '明日' : c.step.when} · 約 ${c.step.minutes} 分鐘）。採用嗎？`, 200), kind: 'choice', effect: 'now',
    options: [NAMES.dash.end_today, NAMES.dash.end_tomorrow, NAMES.dash.end_reject].map(text => ({ text, ...(text === value ? { rec: true } : {}) })), value,
    why: [clip(arr(c.ifs).map(x => `如果${x.see} → ${x.then}`).join('；'), 200), old ? NAMES.dash.restep_why.replace('{what}', () => clip(old.what, 60)) + whyText(clip(old.reason, 60)) : checksNote(c.checks)].filter(Boolean).map(x => x.replace(/。$/, '')).join('。') };
}
// 補擬題包：不經紅方及裁判，所以另有標題及開頭；標題不可以「紅藍對打結局・方向」開頭（brain-lib.mjs routeStateOf 靠它認方向包）
export function restepPack(v) {
  const cards = arr(v && v.synthesis && v.synthesis.ending && v.synthesis.ending.today).filter(c => c.replaced).slice(0, 3);
  if (!cards.length) return null;
  return { format: 'startup-os.ask/0.1', title: clip(NAMES.dash.restep_packTitle + (v.topic.title || '紅藍對打'), 60), context: NAMES.dash.restep_context, afterConfirm: NAMES.dash.restep_after, debate: { matchId: v.id, kind: 'ending', part: 'today', restep: true },
    questions: cards.map(c => todayQuestion(v, c)).concat([whyQuestion()]) };
}
// 幾時補擬（唯一定義處）：今次收下了今日題的答案、全部名次都已決定、最少一項已不採用、這場未補擬過。舊一步及原因在這刻定下
export function restepFor(v, received, at) {
  const today = arr(v && v.synthesis && v.synthesis.ending && v.synthesis.ending.today);
  if (!today.length || v.restep || ![...(received || [])].some(id => /^t\d+$/.test(String(id)))) return null;
  const now = today.map(c => (v.todayNow || {})[c.riskRank]);
  if (now.some(n => !n || n.state === '未答')) return null;
  const no = now.filter(n => n.state === '已不採用');
  return no.length ? { state: 'queued', at, ranks: no.map(n => n.rank), old: Object.fromEntries(no.map(n => [n.rank, { what: n.what, ifs: n.ifs, reason: n.reason || '' }])) } : null;
}
// 下一場裁判不可原樣再提的各項：今日可做照現況判（後來揀「先試一步」即不算拒）；已換走的舊一步必定列入
export function rejectedItems(v, decisions) {
  const today = arr(v && v.synthesis && v.synthesis.ending && v.synthesis.ending.today);
  return arr(decisions).filter(d => {
    if (!d || !d.rejected) return false;
    const q = String(d.questionId), m = /^t(\d+)(v2)?$/.exec(q), c = m && today.find(x => Number(x.riskRank) === Number(m[1]));
    return !m || !v || !!(c && c.replaced && q !== stepQid(c)) || ((v.todayNow || {})[Number(m[1])] || {}).state === '已不採用';
  }).map(d => ({ questionId: String(d.questionId), question: d.question, reason: d.reason || '' }));
}
// 結局分兩包（現有題包每包即時題最多 3 條）：今日卡一包、策略一包；各附一條原因題（預設「沒有」）
export function endingPacks(v) {
  const ending = v && v.synthesis && v.synthesis.ending;
  if (!ending || (!arr(ending.today).length && !arr(ending.strategy).length)) return [];
  const head = part => ({ format: 'startup-os.ask/0.1', title: clip((part === 'today' ? '紅藍對打結局・今日可做：' : '紅藍對打結局・方向：') + (v.topic.title || '紅藍對打'), 60), context: part === 'today' ? NAMES.dash.end_context : NAMES.dash.end_contextDir, afterConfirm: NAMES.dash.end_after, debate: { matchId: v.id, kind: 'ending', part } });
  const today = arr(ending.today).slice(0, 3).map(c => todayQuestion(v, c));
  const strat = [];
  arr(ending.strategy).slice(0, 3).forEach((s, i) => {
    const change = s.changes.kind === 'path' ? s.changes.text : `${s.changes.cell}${s.changes.how ? '一格，' : '：'}${NAMES.cellChange(s.changes)}`;
    strat.push({ id: 's' + (i + 1), priority: 11 + i, ask: clip(`${clip(s.title, 60)}${basisMark(s.basis)}（會改到：${clip(change, 80)}）`, 200), kind: 'choice', effect: 'now',
      options: [{ text: NAMES.dash.end_adopt, rec: true }, ...(s.firstStep ? [{ text: NAMES.dash.end_try }] : []), { text: NAMES.dash.end_reject }], value: NAMES.dash.end_adopt, why: [`代價：${s.cost}；風險：${s.risk}`, checksNote(s.checks)].filter(Boolean).map(x => x.replace(/。$/, '')).join('。'), risk: clip(s.risk, 120) });
  });
  return [today.length ? { ...head('today'), questions: today.concat([whyQuestion(true)]) } : null, strat.length ? { ...head('strategy'), questions: strat.concat([whyQuestion()]) } : null].filter(Boolean);
}

export function endingResults(v, questions, answers, { today, received = null }) {
  const ending = v && v.synthesis && v.synthesis.ending;
  const cards = arr(ending && ending.today), strategies = arr(ending && ending.strategy), tasks = new Map(), decisions = [], replaced = [];
  // 第八稿 P2c：received＝今次收下的答案（applyAnswers 的名單，正常送出及續行同一份）；只處理這些，已入帳的決定不重算。
  // 原因只配同一次收下的不採用：今次沒有收下原因題，較後收下的不採用照實記沒有原因（第二次作答畫面不再問原因）
  const inThis = id => !received || received.has(id);
  const reasonText = inThis('why') ? String((answers.why || {}).value || '').trim() : '';
  const reason = reasonText === NAMES.dash.end_whyWrite || /^(沒有|没有|無|冇|不用|暫時沒有|暫時冇)?$/.test(reasonText) ? '' : clip(reasonText, 300);
  // 日期按該答案作答當日計（分次作答時舊答案不會隨處理日子漂移）
  const dayOf = a => (/^\d{4}-\d{2}-\d{2}/.exec(String((a && a.at) || '')) || [today])[0];
  const plusOne = d => { const [y, mo, da] = d.split('-').map(Number), t = new Date(y, mo - 1, da + 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const taskOf = (c, dueAt) => ({ id: stepTaskId(v.id, c), title: clip(c.step.what, 40), owner: 'founder', status: 'planned', dueAt,
    next: clip(arr(c.ifs).map(x => `如果${x.see} → ${x.then}`).join('；'), 120), debate: { matchId: v.id, rank: c.riskRank } });
  for (const q of arr(questions)) {
    const a = answers[q.id];
    if (!a || !inThis(q.id)) continue;
    const card = cards.find(c => q.id === stepQid(c));
    const index = /^s[1-9]\d*$/.test(q.id) ? Number(q.id.slice(1)) - 1 : -1, strategy = strategies[index];
    const base = { questionId: q.id, question: q.ask, answer: a.value, at: a.at };
    if (card && [NAMES.dash.end_today, NAMES.dash.end_tomorrow].includes(a.value)) {
      const task = taskOf(card, a.value === NAMES.dash.end_today ? dayOf(a) : plusOne(dayOf(a))); tasks.set(task.id, task); decisions.push({ ...base, adopted: true });
    } else if ((card || strategy) && a.value === NAMES.dash.end_reject) decisions.push({ ...base, rejected: true, reason });
    else if (strategy && a.value === NAMES.dash.end_adopt) decisions.push({ ...base, adopted: true });
    else if (strategy && strategy.firstStep && a.value === NAMES.dash.end_try) {
      const first = cards.find(c => c.riskRank === strategy.firstStep);
      decisions.push({ ...base, adopted: true, tried: true });
      if (first && first.replaced) replaced.push(first.replaced.what);   // 所指的一步已換過：只記方向，由補擬那一題決定
      else if (first) { const task = taskOf(first, dayOf(a)); if (!tasks.has(task.id)) tasks.set(task.id, task); }
    }
  }
  return { tasks: [...tasks.values()], decisions, replaced };
}
const when = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(String(iso || '')); return m ? `${+m[2]} 月 ${+m[3]} 日 ${m[4]}` : ''; };
const zhDay = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${+m[2]} 月 ${+m[3]} 日` : String(s || ''); };
// 「辯論回應」：三條關鍵時刻各一題同意／唔同意；收起：真實證據（連證據級）、挑戰裁判。唔答就照裁判原判開始轉強。
export function responsePack(v) {
  const kms = v.keyMoments.slice(0, 3);
  const name = v.topic.title || '紅藍對打';
  const refs = {};
  const qs = kms.map((k, i) => {
    refs['v' + (i + 1)] = k.ref;
    const row = v.rows.find(r => r.claim.id === k.ref);
    return { id: 'v' + (i + 1), priority: i + 1, ask: `【${KM_LABEL[k.kind] || k.kind}】${clip(k.text, 60).replace(/[。．.]+$/, '')}${row && row.verdict ? `——裁判判「${NAMES.claimLabel(row.verdict)}」` : ''}。你同意裁判嗎？`, kind: 'choice',
      options: [{ text: '同意裁判', rec: true }, { text: '不同意' }], value: '同意裁判', why: clip(spellRefs(row && row.verdict ? row.verdict.reason : k.detail || '按裁判判定', v.sources), 120) };
  });
  qs.push({ id: 'ev', priority: 4, ask: `就「${clip(name, 24)}」（${when(v.startedAt)}）這場，你手上有沒有真實證據可以推翻某條攻擊？如有，請寫一句：是誰、做過甚麼。`, kind: 'text', value: '沒有', why: '只有公司以外的人實際做了的事才算證據；你確認後才會記錄，Zero 不會自行更改證據級。' });
  qs.push({ id: 'evg', priority: 5, ask: `如果有，這個證據去到哪一級？（${when(v.startedAt)} 場）`, kind: 'choice', options: [{ text: NAMES.dash.ev_1, rec: true }, { text: NAMES.dash.ev_2 }, { text: NAMES.dash.ev_3 }], value: NAMES.dash.ev_1, why: '按實際發生的事選擇；沒有證據便無須理會。' });
  qs.push({ id: 'ch', priority: 6, ask: `你覺得裁判判錯了哪一條？為甚麼？（${when(v.startedAt)} 場；沒有就留空）`, kind: 'text', value: '沒有', why: '寫了就會請裁判重判（最多三條，一場一次）；你的原話會原文交給裁判。' });
  return { format: 'startup-os.ask/0.1', title: clip('紅藍對打回應：' + name, 60), context: '裁判已判定。請對三個關鍵時刻表態；不答就按裁判判定開始轉強。辯論結果不算證據。',
    afterConfirm: '按你的回應開始轉強：Zero 把有弱點的論點變成轉強卡，紅方再攻一輪，之後請你採用。', questions: qs, debate: { matchId: v.id, kind: 'response', refs } };
}
const H_SHORT = { '修正': '修正', '反轉做優勢': '反轉做優勢', '先驗證': '先驗證', '接受並監察': '接受並監察' };
export const ADOPT_OPTS = { adopt: '採用', test: '改為先驗證', reject: '不採用' };
// 「轉強採用」：有改格或路線改動的卡必須先問，每包最多三條；其餘卡暫定。
export function adoptionPacks(v, { tasks = [] } = {}) {
  if (!v.strengthen) return [];
  const cards = v.strengthen.cards.filter(c => c.status === '擬議');
  const fq = new Map(v.strengthen.founderQuestions.map(q => [q.cardId, q]));
  const qOf = (c, now) => {
    const ch = c.changes[0];
    const last = c.reattacks.filter(r => r.round === Math.max(...c.reattacks.map(x => x.round)))[0], re = last && last.verdict;
    // 推薦在再攻之前寫；再攻後被推翻的卡，星號、預設值及理由一併跟最後一次判決。兩輪都被推翻而外殼已改為「先驗證」的卡，採用即先做測試，照推薦採用
    const overturned = re === '倒下', tested = overturned && last.round >= 2 && c.handling === '先驗證';
    const fallen = c.from.verdict === '倒下';
    const opts = [{ text: ADOPT_OPTS.adopt, rec: true }].concat(fallen || c.handling === '先驗證' ? [] : [{ text: ADOPT_OPTS.test }]).concat([{ text: ADOPT_OPTS.reject }]);
    const q = fq.get(c.id);
    // 精簡卡（test.fromToday 有值）採用只記錄：題目只寫第一步是「最傷第 N 位」的今日可做（與今日卡同一號碼），不重印那一步、不寫待辦狀況，總說明在題包開頭（刪減審查第 11 項）
    // 舊格式卡有自己的測試，照 79 號；所屬弱點已有今日可做待辦（不論狀態）採用只記錄，仍未做完才寫「已有待辦」
    const lean = c.test.fromToday !== undefined, posNow = r => ((arr(v.synthesis && v.synthesis.riskNow).find(n => n.rank === Number(r)) || {}).pos || Number(r)), stepRef = lean && Number(c.test.fromToday) > 0 ? `（${NAMES.dash.firstStepOf.replace('{n}', posNow(c.test.fromToday))}）` : '', had = !lean && c.from && c.from.topRiskRank ? taskOfRank(tasks, v.id, c.from.topRiskRank) : null, kept = taskStateOf(had) === '已排定' ? had : null;
    const r0 = q && q.recommend, rec = overturned ? (tested ? ADOPT_OPTS.adopt : ADOPT_OPTS.reject) : r0 === 'C' || r0 === ADOPT_OPTS.reject ? ADOPT_OPTS.reject : (r0 === 'B' || r0 === ADOPT_OPTS.test) && !fallen && c.handling !== '先驗證' ? ADOPT_OPTS.test : ADOPT_OPTS.adopt;
    opts.forEach(o => { o.rec = o.text === rec; });
    return { id: 'c-' + c.id, ask: `「${clip(c.critique, 40)}」${basisMark(c.basis)}→ ${H_SHORT[c.handling]}${ch ? `：${ch.cell}${ch.how ? '一格，' + NAMES.cellChange(ch) : `改為「${clip(ch.after, 50)}」`}` : c.test.what ? `：${clip(c.test.what, 50)}` : ''}${stepRef}${re ? `（再攻後${NAMES.verdictName(re)}）` : ''}。${adoptNote(c) && adoptNote(c) + '。'}採用嗎？`, ...(ch && ch.how ? { judge: NAMES.t('prNowOnly', { now: proposalShown({ text: ch.before }) }) } : {}),
      kind: 'choice', effect: now ? 'now' : 'tentative', options: opts, value: rec, why: clip(spellRefs(re ? (overturned && tested && !lean ? '兩輪再攻後仍被推翻，採用即先做測試；' : '') + '再攻後裁判判「' + NAMES.verdictName(re) + '」：' + last.reason : (q && q.why) || c.whyThis || '按轉強規則', v.sources), re ? 200 : 120) + ((c.test.aiChecked || []).length ? `；Zero 已查證 ${c.test.aiChecked.length} 項` : c.test.testBy === 'ai' ? '；Zero 未查' : '') + (kept ? `；這個弱點已有待辦「${clip(kept.title, 30)}」${kept.dueAt ? `（${zhDay(kept.dueAt)}）` : ''}，採用只記錄、不另開` : had ? `；這個弱點的待辦「${clip(had.title, 30)}」${taskStateOf(had)}，採用只記錄、不另開` : c.test.founderAction ? `；採用後${c.test.testBy === 'approval' ? '要你批准' : '你要做'}：${clip(c.test.founderAction, 40)}（${zhDay(c.test.by)} 前）${c.from && c.from.topRiskRank ? '（如這個弱點其後已有紅藍對打今日可做待辦，則只記錄）' : ''}` : '') };
  };
  // 新出的採用題即時照 askFirstOf 計，不只信存下的 askFirst（Sol 審閱 G06）
  const mustAsk = c => !!c.askFirst || askFirstOf(c), first = cards.filter(mustAsk), rest = cards.filter(c => !mustAsk(c));
  const lean = cards.every(c => c.test.fromToday !== undefined), LEAN_NOTE = '採用轉強卡只記下你選的處理方向，不開工作；第一步看「今日可做」題，你揀今日做或明日做才開待辦。' + (cards.some(adoptWrites) ? `題目寫明「${NAMES.ui.cvAdoptWrites}」的，採用後就更新該格，上一版會保留，該格原有的驗證是針對舊寫法；其他公司紀錄不變，證據級不會上升。` : '採用亦不會改生意模式圖、價錢或任何公司紀錄，不會令證據級上升；要改請在公司概覽自己改。');
  const name = clip(v.topic.title || '紅藍對打', 30);
  const packs = [];
  const chunks = [];
  for (let i = 0; i < first.length; i += 3) chunks.push(first.slice(i, i + 3));
  if (!chunks.length) chunks.push([]);
  chunks.forEach((part, i) => {
    const qs = part.map((c, k) => ({ ...qOf(c, true), priority: k + 1 })).concat(i === 0 ? rest.map((c, k) => ({ ...qOf(c, false), priority: 4 + k })) : []);
    if (!qs.length) return;
    packs.push({ format: 'startup-os.ask/0.1', title: clip('採用轉強：' + name + (chunks.length > 1 ? `（${i + 1}／${chunks.length}）` : ''), 60),
      context: '每張轉強卡把一個批評變成修正、優勢、測試或觀察；改價、承諾及里程碑要你逐張確認。' + (lean ? LEAN_NOTE : '採用只開跟進工作（你要做的行動有日期，列在日程；Zero 的測試未定日期，列在工作看板；Zero 已查證的卡不開工作；所屬弱點已有紅藍對打今日可做待辦的卡，採用只記錄、不另開），不會改生意模式圖、價錢或任何公司紀錄，亦不會令證據級上升；要改請在公司概覽自己改。'),
      afterConfirm: lean ? LEAN_NOTE : '採用的卡只開跟進工作（你要做的行動有日期，列在日程；Zero 的測試未定日期，列在工作看板；Zero 已查證的卡不開工作；所屬弱點已有紅藍對打今日可做待辦的卡，採用只記錄、不另開），生意模式圖及公司紀錄不變；不採用的卡保留紀錄。', questions: qs, debate: { matchId: v.id, kind: 'adopt', cards: part.map(c => c.id).concat(i === 0 ? rest.map(c => c.id) : []) } });
  });
  return packs;
}
export function evidencePack(v, text, grade) {
  return { format: 'startup-os.ask/0.1', title: clip('確認真實證據：' + (v.topic.title || '紅藍對打'), 60), context: '你在辯論回應寫了一個真實證據。確認後記錄為真實進展；證據級只由你確認先算。',
    questions: [{ id: 'confirm', priority: 1, ask: `你寫的證據：「${clip(text, 80)}」（${NAMES.evName(grade)}）。確認記錄為真實證據嗎？`, kind: 'choice', effect: 'now', options: [{ text: '確認記錄', rec: true }, { text: '暫不記錄' }], value: '確認記錄', why: '只有公司以外的人實際做了的事才算證據。' }],
    debate: { matchId: v.id, kind: 'evidence', text: clip(text, 300), grade } };
}
