// CrewZero 問題包共用工具：外殼（run.mjs）、伺服器（server.mjs）、命令（ask.mjs）都用呢度，規則只寫一次。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { factMergeOn } from './features.mjs';
import { sheetDateGate } from './sheet-date.mjs';
import { ROLE_MAX } from './people-ops.mjs';

export const pad = n => String(n).padStart(2, '0');
// 模擬實例（設計稿第 8 節）：SOS_SIM=1 而且有獨立資料夾（SOS_DATA）先生效；時間 = 真時間 + founder/desk/sim-clock.json 嘅偏移。
// 伺服器、外殼、監察台讀同一個值；真實實例永遠用真時間。
export const isSim = () => process.env.SOS_SIM === '1' && !!process.env.SOS_DATA;
let simCache = { at: 0, off: 0 };
export function clockNow() {
  if (!isSim()) return new Date();
  const t = Date.now();
  if (t - simCache.at > 500) { let off = 0; try { off = Number(JSON.parse(fs.readFileSync(path.join(process.env.SOS_DATA, 'founder', 'desk', 'sim-clock.json'), 'utf8')).offsetMs) || 0; } catch { } simCache = { at: t, off }; }
  return new Date(t + simCache.off);
}
export function localIso(d = clockNow()) {
  const off = -d.getTimezoneOffset(), a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${off >= 0 ? '+' : '-'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
export const stamp = (d = clockNow()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
export const readJSON = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return dflt; } };
// 先讀後整份寫回的清單檔（例如 founder-ops.json）用：檔案不存在才回空清單；暫時讀不到會短暫重試；
// 仍讀不到或內容不是清單就回 null，呼叫者不可寫回（否則會蓋掉未處理的項目；主線全面審查 2026-11-12 06-architecture 第 1 項）。
// 問題包版本雜湊：保留全部題目，只去掉 closed／reopened 標記，所以收起或取回題目不會令創辦人已開着的作答頁失效；
// 已收起的題逐題不套用（factClosedStale），其餘答案照常。開關打開時作答頁看到的問題包已濾走已收起的題，
// 所以由伺服器 /api/ask 以磁碟上的完整問題包計好交給作答頁（hash 欄），作答頁照送。
// 沒有這兩種標記的問題包，結果與 0.43.0 的 fnv(JSON.stringify(pack)) 相同。ask.html 的 packHash（後備）必須用同一算法。
export function packHash(pack) {
  const qs = pack && Array.isArray(pack.questions) ? pack.questions : null;
  if (!qs || !qs.some(q => q && typeof q === 'object' && ('closed' in q || 'reopened' in q))) return fnv(JSON.stringify(pack));
  return fnv(JSON.stringify({ ...pack, questions: qs.map(q => { if (!q || typeof q !== 'object') return q; const { closed, reopened, ...rest } = q; return rest; }) }));
}
export function readListStrict(f) { return readListResult(f).list; }
// K-16：清單檔的四種結果（唯一定義處）：missing（不存在，當空清單）、ok、busy（一時被其他程式佔用，讀檔帶系統錯誤碼；重試後仍讀不到）、
// broken（讀得到而內容不是清單，例如斷電後的半截或零位元組；等多久都不會好）。開頭的 BOM 照讀。tries 是讀檔次數，最後一次失敗不再等。
export function readListResult(f, { tries = 10 } = {}) {
  let code = '';
  for (let i = 0; i < tries; i++) {
    let raw;
    try { raw = fs.readFileSync(f, 'utf8'); }
    catch (e) {
      if (e && e.code === 'ENOENT') return { list: [], state: 'missing' };
      code = String(e?.code || '');
      if (i < tries - 1) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      continue;
    }
    try { const v = JSON.parse(raw.replace(/^\uFEFF/, '')); return Array.isArray(v) ? { list: v, state: 'ok' } : { list: null, state: 'broken' }; }
    catch { return { list: null, state: 'broken' }; }
  }
  return { list: null, state: 'busy', code };
}
// 一時被佔用（獨佔讀檔，或只准別人讀時改名、覆寫）的系統錯誤碼：不當壞檔、不改名、不出錯，留待下次
export const BUSY_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);
// 只取筆記末尾的系統資料區塊，保留創辦人原文中的區塊。
export function splitTrailingJson(text, { kind } = {}) {
  const match = /```json[ \t]*\r?\n((?:(?!```)[\s\S])*)```\s*$/.exec(text);
  if (match) {
    try {
      const data = JSON.parse(match[1]);
      if (data && typeof data === 'object' && !Array.isArray(data) && (kind === undefined || data.kind === kind)) return { body: text.slice(0, match.index).trimEnd(), data };
    } catch {}
  }
  return { body: text, data: null };
}

// Founder 回覆由入口及外殼共用同一套解析規則：標頭不可重複，且只能有一個 JSON 區塊。
// 否則入口與下游可能各自取到不同內容，令保護檢查失效。
export function parseFounderReply(text) {
  const source = String(text || ''), lines = source.split(/\r?\n/), head = {}, seen = new Set(), duplicates = new Set();
  let end = lines.findIndex(line => !line.trim());
  if (end < 0) end = lines.length;
  for (const line of lines.slice(0, end)) {
    const m = /^([A-Za-z][A-Za-z0-9-]*):[ \t]?(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (seen.has(key)) duplicates.add(key);
    seen.add(key); head[key] = m[2].trim();
  }
  const blocks = [...source.matchAll(/```json[ \t]*\r?\n([\s\S]*?)```/gi)];
  let machine = null;
  try { machine = blocks.length === 1 ? JSON.parse(blocks[0][1]) : null; } catch { machine = null; }
  const duplicateFields = [...duplicates];
  return {
    head, machine, duplicateFields, duplicateVia: duplicates.has('via'),
    ok: duplicateFields.length === 0 && blocks.length === 1 && !!machine && typeof machine === 'object' && !Array.isArray(machine)
  };
}
export function validateAskReply(parsed, pack, answerStore = {}) {
  if (!parsed?.ok || !pack || parsed.head.kind !== 'ask-answer' || parsed.machine.format !== 'startup-os.ask-reply/0.1' || parsed.head.ref !== pack.id || parsed.machine.pack !== pack.id || !Array.isArray(parsed.machine.answers) || !Array.isArray(pack.questions)) return { ok: false, reason: 'identity-or-format' };
  const ids = new Set(pack.questions.map(q => String(q.id))), seen = new Set();
  if (ids.size !== pack.questions.length) return { ok: false, reason: 'unknown-or-duplicate-question' };
  const sheetPack = pack.type === 'changeList';
  if (sheetPack && Object.hasOwn(parsed.machine, 'sheet')) {
    const s = parsed.machine.sheet;
    if (!s || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).some(k => !['formType', 'actorIds', 'basisDate', 'basisAssumed', 'parent'].includes(k)) ||
      ('formType' in s && (typeof s.formType !== 'string' || s.formType.length > 40)) ||
      ('actorIds' in s && (!Array.isArray(s.actorIds) || s.actorIds.length > 20 || s.actorIds.some(x => typeof x !== 'string'))) ||
      ('basisDate' in s && s.basisDate !== '' && !createRequire(import.meta.url)('./schema.js').isDay(s.basisDate)) ||
      ('basisAssumed' in s && typeof s.basisAssumed !== 'boolean') ||
      ('parent' in s && (typeof s.parent !== 'string' || s.parent.length > 80))) return { ok: false, reason: 'invalid-sheet' };
    // J1 單元 13：類型要按頁頂「類型　改」更改（Zero 會重擬）；確認時表頭帶不同類型不收（原本只存入沒有讀取處的 sheetHeader，改了等於沒改）
    if ('formType' in s && s.formType !== (pack.sheet?.formType ?? s.formType)) return { ok: false, reason: 'sheet-type-use-menu' };
  }
  for (const a of parsed.machine.answers) {
    if (!a || !['string', 'number'].includes(typeof a.id) || !ids.has(String(a.id)) || seen.has(String(a.id))) return { ok: false, reason: 'unknown-or-duplicate-question' };
    const q = pack.questions.find(item => String(item.id) === String(a.id));
    if (q.overdueFollowUp) {
      if (typeof a.value === 'string' && !a.value.trim() && !['result', 'date', 'note'].some(key => Object.hasOwn(a, key))) { seen.add(String(a.id)); continue; }
      const op = (q.options || []).find(o => o.text === a.value)?.apply?.op;
      const invalid = () => ({ ok: false, reason: 'invalid-overdue-followup' });
      if (!['followUpDone', 'followUpMove', 'followUpDrop'].includes(op)) return invalid();
      if (op === 'followUpDone' && (!['agreed', 'pending', 'declined'].includes(a.result) || ('note' in a && (typeof a.note !== 'string' || [...a.note].length > 200)) || 'date' in a)) return invalid();
      if (op === 'followUpMove' && (!createRequire(import.meta.url)('./schema.js').isDay(a.date) || a.date < localIso().slice(0, 10) || 'result' in a || 'note' in a)) return invalid();
      if (op === 'followUpDrop' && ('result' in a || 'date' in a || 'note' in a)) return invalid();
    }
    if (!sheetPack && typeof a.role === 'string' && a.role.trim().length > ROLE_MAX) return { ok: false, reason: 'role-too-long' };
    if (['adhoc', 'order'].includes(pack.request?.type) && q.row?.op === 'misc' &&
      (!['accept', 'skip'].includes(a.value) || ('choice' in a && a.choice !== a.value) ||
       ('resent' in a && (a.resent !== true || a.choice !== 'skip')))) return { ok: false, reason: 'invalid-sheet-answer' };
    if (sheetPack) {
      if (Object.keys(a).some(k => !['id', 'value', 'choice', 'to', 'target', 'resent', 'edit'].includes(k)) || !Object.hasOwn(a, 'value') ||
        ('choice' in a && !['accept', 'skip', 'edit', 'retarget'].includes(a.choice)) ||
        ('target' in a && (typeof a.target !== 'string' || !/^[\w-]{1,80}$/.test(a.target))) ||
        ('resent' in a && (a.resent !== true || q.row?.op !== 'misc' || a.choice !== 'skip'))) return { ok: false, reason: 'invalid-sheet-answer' };
      if ('to' in a) {
        let value; try { value = JSON.stringify(a.to); } catch { return { ok: false, reason: 'invalid-sheet-answer' }; }
        if (value === undefined || Buffer.byteLength(value, 'utf8') > 4096) return { ok: false, reason: 'invalid-sheet-answer' };
      }
      // J1 單元 9（SYN-G3-5、SYN-C-223）：確認單收支行可「修改後入帳」，修改值放 edit（欄位與舊收據題相同）；收支行不收 to、target、resent
      if (q.kind === 'money') {
        const edited = a.value === NAMES.ui.mnyConfirmEdit;
        if (![NAMES.ui.mnyConfirm, NAMES.ui.mnyReject, NAMES.ui.mnyConfirmEdit].includes(a.value) || ['to', 'target', 'resent'].some(k => k in a) || ('choice' in a && !((a.choice === 'accept' && a.value !== NAMES.ui.mnyReject) || (a.choice === 'skip' && a.value === NAMES.ui.mnyReject)))) return { ok: false, reason: 'invalid-money-answer' };
        if (Object.hasOwn(a, 'edit') !== edited || edited && (!a.edit || typeof a.edit !== 'object' || Array.isArray(a.edit) || !Object.keys(a.edit).length || Object.keys(a.edit).some(k => !['amount', 'date', 'category', 'what', 'payer'].includes(k)))) return { ok: false, reason: 'invalid-money-edit' };
      } else if ('edit' in a) return { ok: false, reason: 'invalid-sheet-answer' };
      if (q.kind !== 'money' && (!['accept', 'skip', 'edit', 'retarget'].includes(a.value) || ('choice' in a && a.choice !== a.value))) return { ok: false, reason: 'invalid-sheet-answer' };
    } else if (q && q.kind === 'money') {
      const allowed = [NAMES.ui.mnyConfirm, NAMES.ui.mnyConfirmEdit, NAMES.ui.mnyReject];
      if (!allowed.includes(a.value)) return { ok: false, reason: 'invalid-money-answer' };
      const hasEdit = Object.hasOwn(a, 'edit');
      if (hasEdit !== (a.value === NAMES.ui.mnyConfirmEdit)) return { ok: false, reason: 'invalid-money-edit' };
      if (hasEdit) {
        if (!a.edit || typeof a.edit !== 'object' || Array.isArray(a.edit)) return { ok: false, reason: 'invalid-money-edit' };
        const keys = Object.keys(a.edit), allowedKeys = ['amount', 'date', 'category', 'what', 'payer'];
        if (!keys.length || keys.some(key => !allowedKeys.includes(key))) return { ok: false, reason: 'invalid-money-edit' };
      }
    }
    seen.add(String(a.id));
  }
  if (sheetPack && sheetDateGate(pack, Object.hasOwn(parsed.machine, 'sheet') ? parsed.machine.sheet : answerStore?.sheet)) return { ok: false, reason: 'sheet-date-needed' };
  return { ok: true };
}
// Windows：另一個程序啱啱讀緊同一個檔時，改名覆蓋會暫時被拒（EPERM／EBUSY），等一陣再試
export function writeJSON(f, obj, { flush = false } = {}) {
  const tmp = `${f}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { flush });
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, f); return; }
    catch (e) { if (i >= 40 || !BUSY_CODES.has(e.code)) { try { fs.rmSync(tmp, { force: true }); } catch { } throw e; } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); }
  }
}
export function fnv(str) {
  let x = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
  return ('0000000' + x.toString(16)).slice(-8);
}

// 公司概覽版本雜湊（校對頁載入時算一次，確認回覆帶回；外殼用同一算法核對）。來源連結可以在同一頁更正（伺服器改 page.json），
// 所以雜湊略去 sources[] 的 url、urlBefore、fixedOn；沒有這三欄的舊頁面雜湊與 0.39.1 的算法結果相同。proofread.html 的 hashView() 必須同一算法。
// 紅藍對打根修乙批（2026-12-20）：草稿的 checks（外殼重算的確認頁提示，確認時拿走）不屬內容，雜湊亦略去；沒有 checks 的頁面結果不變。
export function proofreadHash(page0) {
  const page = page0 && typeof page0 === 'object' && Object.hasOwn(page0, 'checks') ? (({ checks, ...rest }) => rest)(page0) : page0;
  const view = page && Array.isArray(page.sources) ? { ...page, sources: page.sources.map(s => { if (!s || typeof s !== 'object') return s; const { url, urlBefore, fixedOn, ...rest } = s; return rest; }) } : page;
  return fnv(JSON.stringify(view));
}
// 收件匣檔案分類（唯一定義處）：附件存檔名是「<編號>-note-<類型>-file-NN-<原名>」「<編號>-intake-NN-<原名>」「<編號>-prefill-NN-<原名>」，原名可以是任何字（例如以 -note-event.md、-intake.md 結尾），
// 所以「看結尾認筆記」不可靠：先排除附件（舊檔同樣適用，不用改檔名），餘下才按筆記命名規則認。
// 0.42.0：minutes-speakers（建議講者）、minutes-draft（整理會議紀錄草稿）由伺服器寫入收件匣，外殼 run.mjs handleNote 處理
const NOTE_TYPES_RE = 'order|adhoc|help|feedback|brain-decide|practice-prep|debrief|debate-start|debate-action|event|doc|ideate|minutes-speakers|minutes-draft|ext-draft|inputfix';
export const isInboxAttachment = f => /-note-(?:order|adhoc|event|doc)-file-\d+-/.test(String(f)) || /-(?:intake|prefill)-\d+-/.test(String(f));
// J2 試用回饋 F1：Zero 交出的產出檔名（收據 artifacts[].file）：只可是同一資料夾內的 .md 檔名；中文照收，不可有路徑符號、Windows 不准的字元或控制字元、不可以點開頭
export const isOutputMd = f => { const n = String(f == null ? '' : f); return n.length > 3 && n.length <= 120 && n.endsWith('.md') && !n.startsWith('.') && !/[\\/:*?"<>|\x00-\x1f]/.test(n); };
export const isInboxNote = f => !isInboxAttachment(f) && (new RegExp('-note-(?:' + NOTE_TYPES_RE + ')\\.md$').test(String(f)) || /-feedback-[a-z]+\.md$/.test(String(f)));
export const isInboxNoteOf = (f, type) => !isInboxAttachment(f) && String(f).endsWith('-note-' + type + '.md');
export const isInboxIntake = f => !isInboxAttachment(f) && String(f).endsWith('-intake.md');
export const isInboxPrefill = f => !isInboxAttachment(f) && String(f).endsWith('-prefill.md');
// 0.39.1 及以前的算法（整頁不略去任何欄）：升級前已載入的校對頁帶回這個值。只供「確認流程的版本比對」兼收，不用於新頁面。
export function proofreadHashLegacy(page) { return fnv(JSON.stringify(page)); }
export function proofreadHashMatches(page, hash) { return typeof hash === 'string' && (hash === proofreadHash(page) || hash === proofreadHashLegacy(page)); }

// 公司概覽「最近一次確認內容」的摘要值（唯一定義處之一；proofread.html 的 digestOf() 用同一算法）：
// 以 { 全部欄位 id 排序後的 [id, 值]、路線次序、各站真事／工作 } 串起後取 fnv。
// 校對頁以目前有效內容算同一個值，與伺服器確認內容的摘要值相同才算「已交付」。
const digestOf = (values, order, kinds) => fnv(JSON.stringify([
  Object.keys(values).sort().map(id => [id, String(values[id] ?? '')]),
  order.map(String),
  Object.keys(kinds).sort().map(id => [id, kinds[id] === 'task' ? 'task' : 'real'])]));
// 公司概覽資料裡的全部欄位（id → 值）：與外殼 run.mjs 的 registry() 同一走法
function pageFieldValues(page) {
  const out = {};
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    if (typeof o.id === 'string' && 'value' in o && 'label' in o) out[o.id] = String(o.value ?? '');
    for (const k in o) if (o[k] && typeof o[k] === 'object') walk(o[k]);
  })(page);
  return out;
}
// 伺服器已確認的內容（值、路線次序、各站真事／工作類別、摘要值）。給了公司概覽資料（page）就按該頁補齊：
// 欄位缺的用 Zero 原值、類別缺的用該站原本的類別、次序缺的用原次序（例如示範資料的確認紀錄沒有 kinds），
// 令校對頁用同一算法算出的摘要值一致。confirmed.json 沒有版次欄位：確認只可能屬於目前這一頁（新頁安裝時舊確認會被移走），
// 這裡再核對 pageId；不屬本頁就沒有快照。
export function confirmedSnapshot(c, page) {
  if (!c || typeof c !== 'object' || !c.values || typeof c.values !== 'object') return null;
  if (page) {
    if (!page.page || !page.page.id || c.pageId !== page.page.id) return null;
    const ms = Array.isArray(page.path && page.path.milestones) ? page.path.milestones : [];
    const base = pageFieldValues(page), values = {};
    for (const id of Object.keys(base)) values[id] = String(c.values[id] ?? base[id]);
    const ck = c.kinds && typeof c.kinds === 'object' ? c.kinds : {}, kinds = {};
    for (const m of ms) kinds[m.id] = (ck[m.id] ?? m.kind) === 'task' ? 'task' : 'real';
    const order = Array.isArray(c.order) ? c.order.map(String) : ms.map(m => String(m.id));
    return { pageId: c.pageId, revision: page.page.revision || 0, digest: digestOf(values, order, kinds), values, order, kinds, autoIds: (Array.isArray(c.autoEdits) ? c.autoEdits : []).map(e => e && e.id).filter(id => typeof id === 'string' && id in values), confirmedAt: c.confirmedAt || '', replyFile: c.replyFile || '', ...(c.merge !== undefined ? { merge: c.merge } : {}) };
  }
  const values = {}; for (const id of Object.keys(c.values)) values[id] = String(c.values[id] ?? '');
  const kinds = c.kinds && typeof c.kinds === 'object' ? c.kinds : {};
  return { pageId: c.pageId, revision: null, digest: digestOf(values, Array.isArray(c.order) ? c.order : [], kinds), values, order: Array.isArray(c.order) ? c.order.map(String) : [], kinds, autoIds: [], confirmedAt: c.confirmedAt || '', replyFile: c.replyFile || '', ...(c.merge !== undefined ? { merge: c.merge } : {}) };
}
export function confirmedDigest(c, page) {
  const s = confirmedSnapshot(c, page);
  return s ? s.digest : '';
}

// 伺服器用嚟認返自己（同一個資料夾）；ask.mjs 用嚟搵返開緊嘅伺服器
// 資料夾識別碼：完整路徑嘅雜湊（舊算法只取路徑尾段，唔同項目資料夾名尾幾個字相同就會撞）
export const rootId = root => crypto.createHash('sha256').update(String(root).toLowerCase()).digest('hex').slice(0, 24);
// 0.33 或更舊版本嘅算法：只用嚟認出仲開緊嘅舊伺服器（要同時核對到程序屬同一資料夾先算）
export const legacyRootId = root => Buffer.from(String(root).toLowerCase()).toString('base64url').slice(-24);
// 叫 Windows PowerShell（5.1）的子程序環境（唯一定義）：拿走 PSModulePath。由 PowerShell 7 開出的程序（例如 AI 工具用 pwsh 執行「打開 CrewZero」）承繼它的模組路徑，5.1 會先找到 7 的同名模組而載入失敗（Get-Acl、Get-CimInstance、排程指令都「無法載入模組」）；拿走後 5.1 用自己的預設（P18-b 第 11 批全套查到）
export function winPsEnv(extra = {}) { const out = { ...process.env, ...extra }; for (const k of Object.keys(out)) if (k.toUpperCase() === 'PSMODULEPATH') delete out[k]; return out; }
// 由作業系統核對開緊嘅伺服器屬唔屬 <programRoot>：回傳 'same'（同一程式資料夾）、'other'（確定係其他程序或程式資料夾）、'unknown'（核對唔到，例如冇 lsof）
// Windows：netstat 本機位址＝127.0.0.1:<埠> 嘅任何一行（部分版本監聽行狀態欄唔可靠或唔列出）＋Win32_Process；macOS／Linux：lsof＋ps
export function serverOwnership(port, reportedPid, programRoot) {
  const pid = Number(reportedPid);
  if (!Number.isInteger(pid) || pid <= 0) return 'unknown';
  const run = (cmd, args, timeout) => { const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout, env: winPsEnv() }); return r.error || r.status === null ? null : String(r.stdout || ''); };
  let owners, command;
  if (process.platform === 'win32') {
    const netstat = run('netstat.exe', ['-ano', '-p', 'tcp'], 5000);
    if (netstat === null) return 'unknown';
    owners = new Set(netstat.split(/\r?\n/).map(s => s.trim().split(/\s+/)).filter(c => c[0] === 'TCP' && c[1] === `127.0.0.1:${Number(port)}`).map(c => Number(c[c.length - 1])));
    if (!owners.size) return 'unknown';
    if (!owners.has(pid)) return 'other';
    // 2026-12-03 J8-2：Windows PowerShell 預設以主控台代碼頁輸出，中文資料夾名（例如「我的生意」）讀回變亂碼而判為別的程序，更新及關閉都拒絕；先設 UTF-8 輸出
    command = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; (Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = ${pid}").CommandLine`], 10000);
  } else {
    const lsof = run('lsof', ['-nP', `-iTCP@127.0.0.1:${Number(port)}`, '-sTCP:LISTEN', '-Fp'], 5000);
    if (lsof === null) return 'unknown';
    owners = new Set(lsof.split(/\r?\n/).filter(l => /^p\d+$/.test(l)).map(l => Number(l.slice(1))));
    if (!owners.size) return 'unknown';
    if (!owners.has(pid)) return 'other';
    command = run('ps', ['-o', 'command=', '-p', String(pid)], 5000);
  }
  if (!command || !command.trim()) return 'unknown';
  const norm = s => process.platform === 'win32' ? String(s).replaceAll('/', '\\').toLocaleLowerCase('en-US') : String(s);
  return norm(command).includes(norm(path.join(programRoot, 'server.mjs'))) ? 'same' : 'other';
}
export const ownsServerPort = (port, reportedPid, programRoot) => serverOwnership(port, reportedPid, programRoot) === 'same';export const SERVER_VERSION = 'proofread-chain-0.63.1';
// 新版預設由 4400 開始（需求第五節第 4 點：避開 0.45.0 的 4380–4389，兩份可同時開）；SOS_PORT 可以改（測試用）
export const BASE_PORT = Number(process.env.SOS_PORT) || 4400;
// 正實例的通行證檔（需求第五節第 5 點：放 crewzero，不與 0.45.0 的 startup-os 混在一起）
export function passFilePath(rootIdValue, { platform = process.platform, localAppData = process.env.LOCALAPPDATA || '', home = '' } = {}) {
  const base = platform === 'win32' ? (localAppData || path.join(home, 'AppData', 'Local')) : path.join(home, '.config');
  return path.join(base, 'crewzero', rootIdValue, 'passes.json');
}
// 這份安裝（target＝安裝資料夾，data、demo＝其資料及示範資料夾）開着的伺服器：BASE_PORT 起十個端口，/api/health（舊版只有 /api/status）回報的 root
// 對得上本安裝；舊式識別碼要再由作業系統核對不屬別份安裝。update.mjs 換版前關閉、stop.mjs 關閉共用這一個判斷（2026-12-03 J8-2 由 update.mjs 原樣移來）。
// 關閉後核對（停止命令用；嚴重缺陷 G5-25）：每個已發出關閉的服務最多等 tries × pauseMs，/api/health 仍有回應的列入 up，不可報已關閉
export async function waitServersDown(list, { probe = port => fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(500) }).then(() => true, () => false), tries = 20, pauseMs = 250 } = {}) {
  const down = [], up = [];
  for (const s of list) {
    let answering = true;
    for (let i = 0; i < tries; i++) { if (!(await probe(s.port))) { answering = false; break; } await new Promise(r => setTimeout(r, pauseMs)); }
    (answering ? up : down).push(s);
  }
  return { down, up };
}
export async function ourServers(data, demo, target) {
  const found = [];
  const isDemo = root => root === rootId(demo) || root === legacyRootId(demo);
  const ours = (j, p) => j.root === rootId(data) || j.root === rootId(demo) || (j.root === legacyRootId(data) || j.root === legacyRootId(demo)) && serverOwnership(p, Number(j.pid), target) !== 'other';
  for (let p = BASE_PORT; p < BASE_PORT + 10; p++) {
    try {
      const response = await fetch(`http://127.0.0.1:${p}/api/health`, { signal: AbortSignal.timeout(800) });
      const j = response.ok ? await response.json() : null;
      if (j && ours(j, p)) { found.push({ demo: isDemo(j.root), port: p, pid: Number(j.pid) || 0, busy: !!j.busy, version: String(j.version || ''), legacy: false }); continue; }
    } catch { }
    // 舊版只公開 /api/status；必須同樣列入忙碌判斷及關閉名單，不能遺留無通行證入口。
    try {
      const response = await fetch(`http://127.0.0.1:${p}/api/status`, { signal: AbortSignal.timeout(800) });
      const j = response.ok ? await response.json() : null;
      if (j && Number(j.pid) > 0 && ours(j, p)) found.push({ demo: isDemo(j.root), port: p, pid: Number(j.pid), busy: !!j.busy, version: String(j.version || 'legacy-no-pass'), legacy: true });
    } catch { }
  }
  return found;
}

export const BIZ_TYPES = Object.assign(Object.create(null), {
  service: { label: '服務', example: '上門照顧、顧問、維修' },
  goods: { label: '實體貨品', example: '手作、零售、食品' },
  online: { label: '軟件、網上服務或內容', example: '網上工具、訂閱、課程' },
  platform: { label: '平台或配對', example: '連接買方與賣方' },
  nonprofit: { label: '非牟利或社企', example: '社區計劃、資助項目' },
  other: { label: '其他', example: '請用一句說明' }
});

export const INTAKE_QUESTIONS = [
  { n: 1, ask: '你在做甚麼，或打算做甚麼？', hint: '一句即可；初步想法亦可。', example: '為咖啡店供應低糖果醬', required: true },
  { n: 2, ask: '主要是給誰的？', hint: '使用者、購買者或服務對象皆可。', example: '五至二十人的私家診所', required: false },
  { n: 3, ask: '對方為甚麼需要？', hint: '對方現時的麻煩，或為甚麼選你；不清楚可留空。', example: '家長一改時段，主任便要全部重排', required: false },
  { n: 4, ask: '如何收取款項或得到資金？', hint: '有數字就寫，未定可留空。', example: '每瓶 78 元，成本約 30 元；每月訂閱；佣金 15%；正申請資助', required: false },
  { n: 5, ask: '到目前為止，有誰已經試用、付款或答應合作？', hint: '只寫已發生的事；沒有也可留空。', example: '兩人查詢、一間已試用、三間已付款', required: false },
  { n: 6, ask: '下一步打算做甚麼？', hint: '未想好可留空。', example: '下星期約見第三間診所', required: false },
  { n: 7, ask: '有誰一起做或協助？', hint: '只有你一人可留空；也可以寫你自己的相關經驗或人脈。', example: '一名兼職幫手；兩間合作機構；我做過八年餐飲採購', required: false },
  { n: 8, ask: '你最擔心甚麼？', hint: '想到甚麼寫甚麼。', example: '', required: false }
];

export function intakeQuestions(type) {
  return INTAKE_QUESTIONS.map(q => ({ ...q }));
}

export function bizTypeLabel(type, other = '') {
  const label = BIZ_TYPES[type] && BIZ_TYPES[type].label;
  return type === 'other' && String(other).trim() ? `${label}：${String(other).trim()}` : label || '';
}

// 測試用 SOS_DATA 指定另一個資料夾，唔會郁到創辦人用緊嘅 data/
export function dataDirs(root, options = {}) {
  const data = process.env.SOS_DATA || path.join(root, 'data');
  const d = {
    data,
    replies: path.join(data, 'founder', 'replies'),
    inbox: path.join(data, 'founder', 'inbox'),
    company: path.join(data, 'company'),
    archive: path.join(data, 'archive'),
    ledger: path.join(data, 'ledger'),
    answers: path.join(data, 'ledger', 'answers'),
    asks: path.join(data, 'asks'),
    sandbox: path.join(data, 'sandbox'),
    work: path.join(data, 'work')
  };
  if (options.create !== false) for (const [k, v] of Object.entries(d)) if (k !== 'data') fs.mkdirSync(v, { recursive: true });
  return d;
}

/* ---------- 紀錄：每條答案一行（公司概覽同問題包共用） ---------- */
const logFile = dirs => path.join(dirs.ledger, 'decisions.jsonl');
export function appendLog(dirs, entries) {
  if (!entries.length) return;
  fs.appendFileSync(logFile(dirs), entries.map(e => JSON.stringify(e)).join('\n') + '\n');
}
function logEntries(dirs) {
  let t = '';
  try { t = fs.readFileSync(logFile(dirs), 'utf8'); } catch { return []; }
  return t.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}
export function readLog(dirs, limit = 500) { return logEntries(dirs).reverse().slice(0, limit); }
// 創辦人答過的業務答案（2026-12-03 顧問根修「核對只看 15 條答覆」）：先讀齊全部紀錄、篩好，才限長（最新先）。
// 不算業務答案：驗收題（-acc 或 todoType acceptance）、Zero 提議題、確認單逐行的接受／不採用（題包 type 為 changeList：改動已寫入紀錄）。
// 舊做法先截最近 200 筆原始紀錄再篩、再取 15 條，確認單逐行佔去大半，十多日前的答覆便交不到 Zero 及核對（走查見到：十多日前答過的題又再問一次）。
export function isBusinessAnswer(e, pack) {
  if (!e || e.source !== 'ask' || !e.question || !e.answer) return false;
  if (/-acc$/.test(String(e.packId || ''))) return false;
  if (pack && (pack.todoType === 'acceptance' || pack.acceptance || pack.type === 'changeList')) return false;
  const q = pack && (pack.questions || []).find(x => x && x.id === e.qid);
  return !(q ? q.proposal : /^proposal-\d+$/.test(String(e.qid || '')));
}
export function businessAnswers(dirs, limit = 40) {
  const out = [], packs = new Map(), packOf = id => { if (!packs.has(id)) packs.set(id, loadPack(dirs, id)); return packs.get(id); };
  for (const e of readLog(dirs, Infinity)) { if (out.length >= limit) break; if (isBusinessAnswer(e, e && e.packId ? packOf(e.packId) : null)) out.push(e); }
  return out;
}
// 決定紀錄全部條數（與 readLog 同一計法）；畫面只列最近 500 條時用來寫明另有幾項較早的（J1 單元 19，N-085）
export function logTotal(dirs) { return logEntries(dirs).length; }
const norm = s => String(s || '').replace(/[\s，。、？?！!：:；;「」『』（）()\-—…·.,]/g, '').toLowerCase();
function askedBefore(dirs) {
  const seen = new Set();
  // 公司概覽同問題包嘅答案都計：答過嘅唔再問（答「不知道」嘅另計：到期前唔問，到期可以再問）
  for (const e of readLog(dirs, 100000)) if (e.question && e.qid !== 'rest' && !e.unknown) seen.add(norm(e.question));
  return seen;
}
/* ---------- 「不知道／稍後提供」（規劃書 3.1 未有細節、4.10）：答咗不知道嘅事記入帳本 intake.missingDetails，到期前唔再問 ---------- */
export const UNKNOWN_DAYS = 7;
export function openUnknowns(dirs, now = clockNow()) {
  const s = readJSON(path.join(dirs.ledger, 'state.json'), null);
  const list = s && s.intake && Array.isArray(s.intake.missingDetails) ? s.intake.missingDetails : [];
  const today = localIso(now).slice(0, 10);
  return list.filter(m => m && m.question && !m.answeredAt && (!m.until || m.until >= today));
}
// 同一件事：AI 填嘅 about 相同，或者問題字面相近（去掉常見問法後雙字詞重疊 ≥ 0.45；2026-10-28 試走嘅重複題同不同事項之間分得開）
const ASK_FILLER = /是甚麼|是什麼|是幾點|是誰|請直接寫出|請寫一兩句|請寫出|請直接|直接|實際|具體|甚麼|什麼|哪裏|如何|多少|以及|的|與|和|及|或|在|中/g;
const grams = s => { const b = new Set(); for (let i = 0; i < s.length - 1; i++) b.add(s.slice(i, i + 2)); return b; };
export function sameThing(a, b) {
  if (a.about && b.about && norm(a.about) === norm(b.about)) return true;
  const x = grams(norm(a.ask || a.question).replace(ASK_FILLER, '')), y = grams(norm(b.ask || b.question).replace(ASK_FILLER, ''));
  if (!x.size || !y.size) return false;
  let n = 0; for (const g of x) if (y.has(g)) n++;
  return 2 * n / (x.size + y.size) >= 0.45;
}
// AI 建議係提示句（「要你提供」「請填寫……」）：改為「不知道／稍後提供」選項並作建議；原句留作自訂答案框嘅提示
export function unknownOption(q) {
  const kind = q.kind || 'choice';
  if (kind !== 'choice' && kind !== 'text') return q;
  const all = Array.isArray(q.options) ? q.options : [], opts = all.filter(o => o && !NAMES.isPlaceholder(o.text));
  const bad = NAMES.isPlaceholder(q.value), U = NAMES.ui.unknownLater;
  // 待定清單第 17 項：原有選項已有「不知道／稍後提供」時不再加一個；沒有佔位選項而重複時只去重、不截斷
  const isU = o => !!o && String(o.text).trim() === U, firstU = all.findIndex(isU);
  if (!bad && opts.length === all.length) return all.filter(isU).length < 2 ? q : { ...q, options: all.filter((o, k) => !isU(o) || k === firstU) };
  // 建議本身係真答案、只係有個選項係「我自己填」：建議照用，嗰個選項換成「不知道／稍後提供」
  const real = opts.filter(o => !isU(o));
  if (!bad) return { ...q, options: real.slice(0, 2).concat([{ text: U }]) };
  return { ...q, kind: 'choice', hint: String(q.value), value: U, options: real.map(o => ({ ...o, rec: false })).slice(0, 2).concat([{ text: U, rec: true }]) };
}

/* ---------- 問題包：核對、答過唔再問、按優先拆包 ---------- */
const KINDS = ['choice', 'multi', 'date', 'text'];
export const MAX_PER_PACK = 12;
// 所有畫面名稱（書面語）；問題包標題要過同一條口語字檢查
export const NAMES = createRequire(import.meta.url)('./names.js');
// 叫法所用的工具（需求 P18，計劃附錄乙「安裝工具」）：安裝所用工具（data/ledger/install-host.json，install.mjs、update.mjs、ask.mjs --dashboard 收到 --host 時寫）；
// 沒有照 Claude Code。插件裝在哪款工具，指令就要在哪款輸入，所以不看認證；費用及登入探測另看認證所屬工具（server.mjs certInfo、hostList）。
// 同時設定名稱表的叫法（NAMES.setTool），頁面經 /api/status 的 tool 同樣設定
export const TOOL_IDS = ['claude', 'codex', 'agy'];
export function currentTool(ledger) {
  const ih = readJSON(path.join(ledger, 'install-host.json'), null);
  const id = TOOL_IDS.includes(ih?.host) ? ih.host : 'claude';
  NAMES.setTool(id); return id;
}
// 命令列 --host <工具>：沒有即 { id: '' }；值不在 TOOL_IDS 即 bad（呼叫者照「不認得這個 AI 工具」回覆，不寫任何檔）
export function hostArg(argv) {
  const i = argv.indexOf('--host');
  if (i < 0) return { id: '', skip: -1 };
  const v = argv[i + 1] || '';
  return TOOL_IDS.includes(v) ? { id: v, skip: i + 1 } : { id: '', bad: true, value: v, skip: i + 1 };
}
export const hostUnknownText = v => `不認得這個 AI 工具：${v || '（未有填）'}。可用的是 claude、codex、agy。`;
// 未能交到 AI 手上的附件併入讀不到清單（R4；Sol 第 7 至 8 批閱碼必改 6、7）：notes 是執行層交回的 files/ 相對路徑；原檔已有文字稿 <名>.md 而文字稿交到了，即不列
// 同一工作夾多次開 AI（主步驟後改寫或修正）的未交入清單只加不減：第一次讀圖出錯的相片其後照列（Fable 窄審必改 1）
export function addUndelivered(prev, list) { return [...new Set([...(Array.isArray(prev) ? prev : []), ...(Array.isArray(list) ? list : [])])]; }
export function mergeUndelivered(notes, list, hasFile) {
  const out = [...(list || [])];
  for (const p of Array.isArray(notes) ? notes : []) {
    const m = /^files\/(.+)$/.exec(String(p));
    if (!m || out.some(u => u.file === m[1])) continue;
    if (hasFile(m[1] + '.md') && !notes.includes('files/' + m[1] + '.md')) continue;
    out.push({ file: m[1], reason: NAMES.ui.undeliveredReason });
  }
  return out;
}
export function writeInstallHost(ledger, id) { if (!TOOL_IDS.includes(id)) return false; fs.mkdirSync(ledger, { recursive: true }); writeJSON(path.join(ledger, 'install-host.json'), { host: id }); return true; }
// START-HERE.md 的叫法（bundle-rules.mjs writeGenerated 用；那邊不載入名稱表）
export const startHereTool = id => ({ label: NAMES.toolLabel(id), cmd: s => NAMES.cmd(s, id), id });
// strictTitle：命令入口（AI 可以即刻改）用 true，標題有口語字就退回；AI 流程入面用 false，只記警告照樣放上去，免得創辦人睇唔到問題
export function preparePacks(raw, { dirs, askedBy = 'AI', fromRun = null, strictTitle = true, system = false, noDedupe = false } = {}) {
  const errors = [], warnings = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['內容不是問題包'] };
  if (raw.format !== 'startup-os.ask/0.1') errors.push('問題包格式版本不正確');
  const title = String(raw.title || '').trim();
  if (!title) errors.push('缺少標題');
  else if (title.length > 60) errors.push('標題超過 60 字');
  else if (NAMES.isColloquial(title)) (strictTitle ? errors : warnings).push(`標題須使用書面語（含口語字：${[...new Set(NAMES.colloquial(title))].join('、')}）`);
  const actionConfirm = raw.actionConfirm && /^[\w-]{1,80}$/.test(String(raw.actionConfirm.taskId || '')) ? { taskId: String(raw.actionConfirm.taskId) } : null;
  if (raw.actionConfirm && !actionConfirm) errors.push('本人行動題的工作編號不正確');
  const sourceQs = Array.isArray(raw.questions) ? raw.questions : [];
  if (actionConfirm && sourceQs.length > 1) errors.push('本人行動問題包只可有一條題目');
  if (noDedupe && sourceQs.length > 1) errors.push('求助問題包只可有一條題目');
  const qs = actionConfirm ? sourceQs.map(q => ({ id: q && q.id, priority: q && q.priority, about: q && q.about, ask: q && q.ask, judge: q && q.judge, kind: 'choice', effect: 'now',
    options: [{ text: NAMES.ui.actionDone }, { text: NAMES.ui.actionNotDone }, { text: NAMES.ui.actionReschedule }], ...(q && q.conflict ? { conflict: q.conflict } : {}) })) : sourceQs;
  if (!qs.length) errors.push('缺少題目');
  const ids = new Set();
  qs.forEach((q, i) => {
    const at = `第 ${i + 1} 條`;
    if (!q || typeof q !== 'object') { errors.push(at + '格式不正確'); return; }
    if (!/^[\w-]{1,40}$/.test(String(q.id || ''))) errors.push(at + '編號不正確');
    else if (ids.has(String(q.id))) errors.push(at + '編號重複');
    else ids.add(String(q.id));
    if (!String(q.ask || '').trim()) errors.push(at + '缺少問題內容');
    const kind = q.kind || 'choice';
    if (!KINDS.includes(kind)) errors.push(at + '題目類型不正確');
    const opts = Array.isArray(q.options) ? q.options : [];
    if (opts.length > 3) errors.push(at + '選項超過三個');
    if (kind === 'multi' && opts.length < 2) errors.push(at + '多選題須至少有兩個選項');
    if (kind === 'choice' && opts.length === 1) errors.push(at + '只有一個選項');
    const v = q.value;
    if (!actionConfirm && (v == null || (!Array.isArray(v) && !String(v).trim()) || (Array.isArray(v) && !v.length && kind !== 'multi'))) errors.push(at + '缺少 Zero 建議答案');
    if (!actionConfirm && kind === 'multi' && !Array.isArray(v)) errors.push(at + '多選題的建議答案格式不正確');
    if (!actionConfirm && kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) errors.push(at + '日期格式不正確（須包含年、月、日）');
    if (!actionConfirm && !String(q.why || '').trim()) errors.push(at + '缺少建議理由');
    const eff = q.effect || 'tentative';
    if (!['tentative', 'now'].includes(eff)) errors.push(at + '效力設定不正確');
    if (eff === 'now' && kind !== 'date' && !opts.length) errors.push(at + '即時生效的題目必須提供選項');
    for (const key of ['risk', 'conflict']) if (q[key] != null && (typeof q[key] !== 'string' || q[key].trim().length > 120)) errors.push(at + key + '須為 120 字以內的文字');
    if (eff === 'now' && !system && !actionConfirm && !String(q.risk || '').trim()) errors.push(at + '不合規格：即時生效的題目必須說明風險');
  });
  // 即刻生效嘅題目要逐條問，一定入第一批，所以一個包最多 3 條
  if (qs.filter(q => q && q.effect === 'now').length > 3) errors.push('每個問題包最多只可有 3 條即時生效的題目');
  // 規劃書 4.10：畫面會顯示嘅字（說明、題目、判斷句、理由、選項、建議值）命中內部術語、AI 腔、自足檢查或口語字：
  // 命令入口交嘅包即退回（對話中嘅 AI 可以即時改）；AI 流程入面只記警告（外殼另有改寫一次同機械替換）。標「你原話」嘅行唔掃。
  const shown = [['說明', raw.context]].concat(qs.flatMap((q, i) => !q || typeof q !== 'object' ? [] : [[`第 ${i + 1} 條`, q.ask], [`第 ${i + 1} 條`, q.judge], [`第 ${i + 1} 條理由`, q.why], [`第 ${i + 1} 條風險`, q.risk], [`第 ${i + 1} 條差異`, q.conflict]]
    .concat((Array.isArray(q.options) ? q.options : []).map(o => [`第 ${i + 1} 條選項`, o && o.text]), q.kind === 'date' ? [] : [[`第 ${i + 1} 條建議`, Array.isArray(q.value) ? q.value.join('、') : q.value]])));
  const titleHits = NAMES.styleIssues(title).filter(h => h.kind !== 'colloquial');
  if (titleHits.length) shown.unshift(['標題', title]);
  for (const [where, s] of shown) {
    if (typeof s !== 'string') continue;
    const hits = s.split(/\r?\n/).filter(l => !/你原話/.test(l)).flatMap(l => NAMES.styleIssues(l)).filter(h => !(where === '標題' && h.kind === 'colloquial'));
    if (hits.length) (strictTitle ? errors : warnings).push(`${where}須使用自足的商用書面語（含：${[...new Set(hits.map(h => h.term.trim()))].slice(0, 5).join('、')}）`);
  }
  if (errors.length) return { ok: false, errors };
  const seen = dirs ? askedBefore(dirs) : new Set(), unknowns = dirs ? openUnknowns(dirs) : [];
  const dropped = [], keep = [];
  qs.forEach((q, i) => {
    if (!noDedupe && seen.has(norm(q.ask))) { dropped.push(q.ask); return; }
    // J2 根修 P1：已研究、請創辦人在候選中揀的題（basis.kind researched）不受「答過不知道」的相近題過濾：他之前不知道，Zero 現在查到了
    if (q.effect !== 'now' && !(q.basis && q.basis.kind === 'researched') && unknowns.some(u => sameThing(q, u))) { dropped.push(q.ask); warnings.push('你已答「' + NAMES.ui.unknownLater + '」的事項，到期前不再詢問：' + q.ask); return; }
    const fixed = q.effect === 'now' ? q : unknownOption(q);
    if (fixed !== q) warnings.push('Zero 建議只是提示句，已改為「' + NAMES.ui.unknownLater + '」：' + q.ask);
    keep.push({ ...fixed, kind: fixed.kind || 'choice', effect: q.effect || 'tentative', priority: Number(q.priority) || i + 1 });
  });
  if (!keep.length) return { ok: true, packs: [], dropped, warnings };
  keep.sort((a, b) => a.priority - b.priority);
  const chunks = [];
  for (let i = 0; i < keep.length; i += MAX_PER_PACK) chunks.push(keep.slice(i, i + MAX_PER_PACK));
  const base = 'ask-' + stamp();
  const packs = chunks.map((part, i) => ({
    format: raw.format,
    id: base + (chunks.length > 1 ? '-' + (i + 1) : ''),
    title: chunks.length > 1 ? `${title}（${i + 1}／${chunks.length}）` : title,
    context: raw.context ? String(raw.context) : '',
    afterConfirm: raw.afterConfirm ? String(raw.afterConfirm) : '',
    next: raw.next && raw.next.task ? { task: String(raw.next.task) } : null,
    askedBy, askedAt: localIso(), fromRun,
    questions: part,
    ...(actionConfirm ? { actionConfirm } : {})
  }));
  return { ok: true, packs, dropped, warnings };
}
export function placePacks(dirs, packs) {
  const placed = [];
  for (const p of packs) {
    let id = p.id, n = 1;
    while (fs.existsSync(path.join(dirs.asks, id + '.json'))) id = p.id + '-' + String.fromCharCode(97 + n++);
    p.id = id;
    writeJSON(path.join(dirs.asks, id + '.json'), p);
    placed.push({ id, title: p.title, count: p.questions.length });
  }
  return placed;
}
export function loadPack(dirs, id) {
  if (!/^[\w-]{1,80}$/.test(String(id || ''))) return null;
  return readJSON(path.join(dirs.asks, id + '.json'), null);
}
export function loadAnswers(dirs, id) { return readJSON(path.join(dirs.answers, id + '.json'), { answers: {} }); }
// 每週訪問續行判斷的共用定義；其餘既有流程暫時維持自己的既定判斷。
export function requiresFounder(pack, q) {
  return !!(q && (pack && pack.ideate || q.effect === 'now' || q.conflict || q.bind === 'results' || pack && pack.actionConfirm || pack && pack.acceptance && q.id === 'accept'));
}
export function listPacks(dirs) {
  return fs.readdirSync(dirs.asks).filter(f => f.endsWith('.json')).map(f => {
    const p = readJSON(path.join(dirs.asks, f), null);
    if (!p || !Array.isArray(p.questions)) return null;
    const a = loadAnswers(dirs, p.id).answers;
    const legacyRoles = Object.hasOwn(p, 'rolesSync');
    const merge = factMergeOn(), visible = q => !legacyRoles && !a[q.id] && (!merge || !q.closed);
    const answered = legacyRoles ? p.questions.length : p.questions.filter(q => a[q.id]).length;
    const closed = merge ? p.questions.filter(q => q && q.closed && !q.revisedBy).map(q => ({ ...q,
      closedBy: q.closed.by?.from === 'founder' ? 'founder' : 'zero',
      closeReason: q.closed.by?.from === 'founder' ? (q.closed.reasonKey === 'founderDone' ? 'handled' : q.closed.reasonKey === 'founderStale' ? 'stale' : q.closed.reasonKey || q.closed.status) : q.closed.reasonKey || q.closed.status
    })) : [];
    return { id: p.id, title: p.title, askedBy: p.askedBy, askedAt: p.askedAt, total: p.questions.length, answered, open: p.questions.filter(visible).length, urgent: p.questions.some(q => visible(q) && (q.effect === 'now' || q.conflict)), fromRun: p.fromRun || null, helpForPackId: p.help && p.help.packId || '', isHelp: !!p.help, ...(merge && closed.length ? { closed } : {}) };
  }).filter(Boolean).sort((x, y) => String(y.askedAt).localeCompare(String(x.askedAt)));
}
