// CrewZero：本機伺服器。由 AI 對話打開 CrewZero（例如 Claude Code /crewzero:dashboard，即 ask.mjs --dashboard；三款 AI 工具叫法見 names.js TOOLS）或者 AI 出題時自動喺背景起，創辦人唔使理；「開始.cmd」只係技術後備。
// 只聽 127.0.0.1；只接受本頁送出嘅回覆（公司概覽、問題包），寫入 data/founder/replies/；收到即排隊叫外殼（run.mjs）。
// 伺服器唔直接開 AI；AI 一律由外殼（run.mjs、certify.mjs）按已認證嘅 AI 工具設定開。AI 寫唔到 founder 資料夾，所以叫唔醒自己。
// 裝置通行證（設計 2026-10-31 第 3 節）：所有讀公司資料同寫入嘅路由都要「通行證」cookie（HttpOnly、SameSite=Strict）；
// 通行證只會經伺服器自己打開嘅一次性連結進入創辦人嘅瀏覽器，AI 對話見唔到；伺服器任何檔案只存通行證嘅雜湊。
// 路由分三類：公開（/api/health、/api/probe、頁面殼同共用檔、/pass/<一次性>）；AI 可以叫嘅（POST /api/pass/open：只限回環位址、冇 Origin，
// 由 ask.mjs 叫，回應唔含連結）；其餘全部只限創辦人（要通行證），冇就 403 {error:'pass'}，乜都唔寫。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { closeQuestion } from './fact-ops.mjs';
import { proposalCurrentOf, markVoidedQuestions } from './proposal-lib.mjs';
import { amendCapability, checkAmend } from './amend-lib.mjs';
const SCHEMA = createRequire(import.meta.url)('./schema.js');
import { receiveAttachments, collectLinks, convertInboundText, rereadLink, rehomeInterruptedUploads } from './inbound-lib.mjs';
import { ROLES_OPS, ROLES_OP_NAMES, checkRolesOp } from './ledger-ops.mjs';
import { PACE_KEYS, fuseOf, startsOnDay, runSkipReason } from './pace-lib.mjs';
import { applyActorOp, ACTOR_OPS, hasContactInfo, ownerKind, resolveActorId, norm, isLive, prospectStartBlock, duplicateActor, liveActors, ROLE_MAX, NAME_MAX, TEAM_TYPES, pickList } from './people-ops.mjs';
import { applyTermOp } from './terms-ops.mjs';
import { parseGoogleLink } from './link-fetch.mjs';
import { certImages, hosts,version, clearCliTrust, certified, certCurrent, cleanEnv, resolveCommand, preparedAdapter, restrictions, webAccess } from './host-lib.mjs';
import { rhythmOf, nextRunAt, ymd, scheduleEligibility, slotClosed, slotSkippedOnly, isMissed, isSlotRun } from './rhythm-lib.mjs';
import { provenanceOf, provenanceLine, unconfirmed, loadPrefills } from './prefill-lib.mjs';
import { isOutputMd, isInboxNote, isInboxNoteOf, isInboxIntake, isInboxPrefill, confirmedDigest, confirmedSnapshot, NAMES, currentTool, localIso, clockNow, isSim, writeJSON, readJSON, readListStrict, readListResult, packHash, dataDirs, listPacks, loadPack, loadAnswers, readLog, logTotal, rootId, legacyRootId, ownsServerPort as ownsPort, serverOwnership, INTAKE_QUESTIONS, BIZ_TYPES, intakeQuestions, bizTypeLabel, SERVER_VERSION, BASE_PORT as DEFAULT_PORT, passFilePath, parseFounderReply, validateAskReply, fnv } from './ask-lib.mjs';
import { listActions, preparing } from './line-actions.mjs';
import { stationPickOf, freeWaitPreview, freeDoneToday, boardFirstCount, taskUnderInactiveMilestone, milestoneInactive } from './dash-lib.mjs';
import { orderBasis, routeEdit, routeRevert, routeEntries, routeProblemText, waitingOn, ROUTE_FIELDS } from './route-rules.mjs';   // 乙2 單元 5
import { oneLinerOf, dashboardState, touchLastSeen, touchSeenActive, pendingTodo, pendingSnoozed, pendingSummary, pendingContext, guideCard, companyLogo, LOGO_EXTS, workStatus, workQueue, readFounderOpsSnapshot, applyFounderOps, overviewIsCurrent, validInfoEdit, inputList, inputView, runNowDecision, runNowPreview, resolveDataFile, moneyView, autoHandledInputs } from './dash-lib.mjs';
import { nextActionRecordAt } from './item-ops.mjs';   // 乙1 單元 5：按站核對下一個對外動作
import { freshPeriodQuestion } from './sheet-confirm.mjs';   // 乙2 審閱丙 4：過時的期行按現時的期重新給選項
import { listScenarios, loadScenario, listSessions, loadSession, startSession, say as practiceSay, undo as practiceUndo, finish as practiceFinish, stopAll as practiceStop } from './practice-lib.mjs';
import { TOPIC_TYPES, SEATS, LEVELS, formatFor, passesFor, listMatches, loadMatch, summaryOf, pendingMatches, liveOf, planOf } from './debate-lib.mjs';
import { brainSource, counterpartsOf, PRACTICE_RETIRED } from './brain-lib.mjs';
import { folderHash } from './folder-hash.mjs';
import { cleanTitle, createMinutes, fileNameFor, listShown, MINUTES_PAGE_RETIRED, minutesFilePath, minutesShown, overviewLines, patchMinutes, readMinutes, reserveMinutesId, sha256, sourceDir } from './minutes-lib.mjs';
import { detect, formatMap, gate, marks, samples, unmappedIn } from './transcript-lib.mjs';
import { CATEGORIES, toCents, prefixCurrencyOf, validateBalance, validateRecord, newMoneyId, payerKeyOf, mapIdFor, classifyImportRows, duplicateHints, recordsFromBatch, makeRefund, makeEdit, planVoid, planUnvoid, planUndoImport, importSummaryOf, undoImportPreview, receiptRecord } from './money-lib.mjs';
import { dupPool, moneyPaths, readImportBatch, readMoney, listImportBatches } from './money-store.mjs';
import { B64, cleanFileName, FILE_MAX_BYTES, FILE_MAX_MB, tellDuplicateKey, tellDuplicateWithin, TELL_DUP_WINDOW_MS, TOTAL_FILE_MAX_BYTES } from './limits.mjs';
import { parseCsv, guessMap, draftsFrom, storeImportOriginal } from './money-import.mjs';
import { extensionsDir, folderNameFor, validate, applyEdits, newDraftId } from './ext-lib.mjs';
import { listExtensions, listDrafts, readDraft, createDraft, patchDraft, templateDraft, createExtension, registerExtension, writeExtension, revisionCheck, rowWrite, archiveDone, readExtensionRows, extOverview, markHanded, readRegistry, writeRegistry, extensionPaths } from './ext-store.mjs';
import { readCanvas } from './canvas-store.mjs';
import { overviewMaster } from './overview-master.mjs';
import { loadModelCards } from './model-cards-lib.mjs';
import { factMergeOn } from './features.mjs';
import { sheetView } from './sheet-view.mjs';
import { typeFixed, askedBeforeTypeChange, founderPickable } from './form-type.mjs';
import { newInputId, newOpId, shellLockAlive, ledgerHealth, restoreLedger } from './store-lib.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// 模擬／測試資料夾一定要同預設 data/ 係兩個實體位置。path.resolve() 睇唔到 Windows
// 大小寫同 junction；realpath 失敗就唔開測試鉤，模擬模式更要拒絕啟動。
const DEFAULT_DATA = path.resolve(ROOT, 'data');
// 未存在嘅路徑：由最近一個已存在嘅上層取實體位置（解開 junction／大小寫），再接返其餘部分；唔會建任何資料夾
function physicalPath(value) {
  let p = path.resolve(String(value)); const rest = [];
  for (;;) {
    try {
      const real = path.join(fs.realpathSync.native(p), ...rest);
      return process.platform === 'win32' ? real.toLocaleLowerCase('en-US') : real;
    } catch {
      const up = path.dirname(p); if (up === p) return '';
      rest.unshift(path.basename(p)); p = up;
    }
  }
}
function samePhysicalPath(a, b) {
  const left = physicalPath(a), right = physicalPath(b);
  return left && right ? left === right : null;
}
const suppliedData = process.env.SOS_DATA ? path.resolve(process.env.SOS_DATA) : '';
const suppliedVsDefault = () => samePhysicalPath(suppliedData, DEFAULT_DATA);
const suppliedIsDefault = suppliedData ? suppliedVsDefault() : null;
if (process.env.SOS_SIM === '1' && (!suppliedData || suppliedIsDefault !== false)) { console.log('[CrewZero] 模擬實例一定要用可確認、獨立嘅資料夾，已停止'); process.exit(1); }
const DIR = dataDirs(ROOT);
// 預設由 4400 開始（ask-lib BASE_PORT）；撞埠就自動試下一個（最多十個，到 4409），創辦人唔使理
const argPort = process.argv.indexOf('--port');
const BASE_PORT = argPort > 0 ? Number(process.argv[argPort + 1]) : DEFAULT_PORT;
let PORT = BASE_PORT;
const home = () => `http://127.0.0.1:${PORT}/`;
const ROOT_ID = rootId(DIR.data);
// 模擬實例：時間按模擬時鐘，排程由本伺服器嘅計時器按模擬時鐘觸發
const SIM = isSim();
const DESK_DIR = path.join(DIR.data, 'founder', 'desk');
const FOUNDER_OPS = path.join(DIR.ledger, 'founder-ops.json');
const FOUNDER_OPS_LOCK = path.join(DIR.ledger, '.founder-ops.lock');
// 認證屬邊一種：模擬用假 AI（SOS_ADAPTER 指住嘅設定）係假 AI，其餘係真 AI
const aiMode = c => c && (c.host === 'test' || (process.env.SOS_ADAPTER && path.resolve(String(c.host)) === path.resolve(process.env.SOS_ADAPTER))) ? 'fake' : 'real';
const SIM_FILE = path.join(DESK_DIR, 'sim.json'), CLOCK_FILE = path.join(DESK_DIR, 'sim-clock.json'), CERT_FILE = path.join(DIR.ledger, 'adapter-cert.json');
// 每次開伺服器都唔同：頁面用嚟知道「伺服器重新開過，頁面可能過時」
const INSTANCE = `${process.pid}-${Date.now()}`;
// 唔係創辦人真資料嘅實例（模擬、示範、測試）：SOS_DATA 指向獨立資料夾先算。正實例永遠唔會設 SOS_DATA。
// 只有呢類實例 POST /api/pass/open 先會喺回應附上一次性連結（畀零費用測試兌換）；正實例永不回傳。
const TEST_INSTANCE = SIM || (!!suppliedData && suppliedIsDefault === false);
// 取回 Google 連結用的 fetch：正實例永遠是系統的 fetch；測試實例可用 SOS_FETCH_MODULE 換成本機假的（測試不連外網）
let FETCH_IMPL = globalThis.fetch;
if (TEST_INSTANCE && process.env.SOS_FETCH_MODULE) { try { FETCH_IMPL = (await import(pathToFileURL(path.resolve(process.env.SOS_FETCH_MODULE)).href)).default; } catch { } }

/* ---------- 裝置通行證：只存雜湊 ----------
   正實例存喺用戶設定資料夾（Windows %LOCALAPPDATA%\crewzero\<rootId>\passes.json；macOS／Linux ~/.config/crewzero/<rootId>/passes.json；新版不與 0.45.0 的 startup-os 混在一起，需求第五節第 5 點；位置由 ask-lib passFilePath 定），
   唔喺 data/ 入面；模擬／示範／測試實例存喺自己嘅 founder/desk/passes.json（唔污染用戶設定資料夾）。整個檔只有 SHA-256 雜湊、名稱同日期，
   讀得到硬碟嘅 AI 讀到都偽造唔到；通行證本身只喺創辦人瀏覽器嘅 HttpOnly cookie。30 日到期；系統設定頁可以撤銷。 */
// cookie 名帶資料夾識別碼：瀏覽器嘅 cookie 唔分埠，正實例、示範、模擬同時開都唔會互相蓋過對方嘅通行證
const PASS_DAYS = 30;
const PASS_COOKIE = 'sos_pass_' + crypto.createHash('sha256').update(physicalPath(DIR.data) || path.resolve(DIR.data)).digest('hex').slice(0, 32);
const PASS_FILE = TEST_INSTANCE ? path.join(DESK_DIR, 'passes.json')
  : passFilePath(ROOT_ID, { platform: process.platform, localAppData: process.env.LOCALAPPDATA || '', home: os.homedir() });
const passHash = v => crypto.createHash('sha256').update(String(v)).digest('hex');
const realIso = () => localIso(new Date());
function loadPasses() {
  const j = readJSON(PASS_FILE, null);
  const now = Date.now();
  return (Array.isArray(j && j.passes) ? j.passes : []).filter(p => p && /^[a-f0-9]{64}$/.test(String(p.hash || '')) && new Date(p.expiresAt).getTime() > now && (!p.pendingExpiresAt || new Date(p.pendingExpiresAt).getTime() > now));
}
function savePasses(list) { fs.mkdirSync(path.dirname(PASS_FILE), { recursive: true }); writeJSON(PASS_FILE, { format: 'startup-os.passes/0.1', passes: list }); }
// 瀏覽器名（由 User-Agent 粗分，只作系統設定頁顯示）
function browserName(ua) {
  ua = String(ua || '');
  const b = /Edg\//.test(ua) ? 'Microsoft Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Google Chrome' : /Safari\//.test(ua) ? 'Safari' : NAMES.ui.deviceBrowser;
  const o = /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'macOS' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Linux/.test(ua) ? 'Linux' : '';
  return o ? `${b}（${o}）` : b;
}
// 發一張新通行證：回傳通行證本身（只會放入 Set-Cookie），檔案只記雜湊
function issuePass(req, kind = 'browser', state = 'paired') {
  const secret = crypto.randomBytes(32).toString('hex'), hash = passHash(secret), now = realIso();
  const list = loadPasses();
  const pass = { id: hash.slice(0, 8), kind, hash, name: browserName(req.headers['user-agent']), state, createdAt: now, lastUsedAt: now, expiresAt: new Date(Date.now() + PASS_DAYS * 86400000).toISOString() };
  if (state === 'pending') { pass.pendingExpiresAt = new Date(Date.now() + 5 * 60000).toISOString(); pass.confirmationCode = String(parseInt(hash.slice(0, 8), 16) % 10000).padStart(4, '0'); }
  list.push(pass);
  savePasses(list);
  return { secret, pass };
}
const passTouched = new Map();
// 請求有冇有效通行證：cookie 雜湊命中、已配對、未到期；最後使用時間最多每分鐘寫一次
function passFromCookie(req) {
  const m = new RegExp(`(?:^|;\\s*)${PASS_COOKIE}=([a-f0-9]{64})(?:;|$)`).exec(req.headers.cookie || '');
  if (!m) return null;
  const hash = passHash(m[1]), list = loadPasses(), p = list.find(x => x.hash === hash && x.state === 'paired');
  return p ? { p, hash, list } : null;
}
function passOf(req) {
  const found = passFromCookie(req);
  if (!found) return null;
  const { p, hash, list } = found;
  if (!p) return null;
  if (Date.now() - (passTouched.get(hash) || 0) > 60000) { passTouched.set(hash, Date.now()); p.lastUsedAt = realIso(); try { savePasses(list); } catch { } }
  return p;
}
function pendingOf(req) {
  const m = new RegExp(`(?:^|;\\s*)${PASS_COOKIE}=([a-f0-9]{64})(?:;|$)`).exec(req.headers.cookie || '');
  if (!m) return null;
  const hash = passHash(m[1]);
  return loadPasses().find(x => x.hash === hash && x.state === 'pending') || null;
}
const deviceList = pass => loadPasses().map(p => ({ id: p.id, kind: p.kind, name: p.name, state: p.state, confirmationCode: p.state === 'pending' ? p.confirmationCode : undefined, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt, expiresAt: p.expiresAt, pendingExpiresAt: p.pendingExpiresAt || '', current: !!pass && p.hash === pass.hash }));
function revokePass(id) {
  if (!/^[a-f0-9]{8}$/.test(String(id || ''))) return [400, { error: 'invalid' }];
  const list = loadPasses(), left = list.filter(p => p.id !== id);
  if (left.length === list.length) return [404, { error: 'not found', message: NAMES.ui.deviceGone }];
  savePasses(left); passTouched.clear();
  return [200, { ok: true }];
}
// 一次性連結：伺服器自己程序內產生，60 秒、只可用一次；由伺服器自己交畀系統預設瀏覽器，唔會回傳畀叫佢嘅程式（測試實例除外）
const openTokens = new Map();
const PAGE_OK = /^(?:desk|dashboard|ask\/[\w-]{1,80})$/;
const pageUrl = page => page === 'dashboard' ? '/dashboard' : page.startsWith('ask/') ? '/#/' + page : '/';
function mintToken(page) {
  for (const [t, v] of openTokens) if (v.exp < Date.now()) openTokens.delete(t);
  const t = crypto.randomBytes(32).toString('hex');
  openTokens.set(t, { page, exp: Date.now() + 60000 });
  return t;
}
// 交畀系統預設瀏覽器；測試同無畫面環境（SOS_NO_OPEN）唔開
function launch(url) {
  // 測試只記低「會開」：唔碰系統瀏覽器，亦唔改正式開頁行為。
  if (TEST_INSTANCE && process.env.SOS_TEST_OPEN_LOG) { try { fs.appendFileSync(process.env.SOS_TEST_OPEN_LOG, url + '\n'); return true; } catch { return false; } }
  if (process.env.SOS_NO_OPEN) return false;
  try {
    if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    return true;
  } catch { return false; }
}
let lastLaunchAt = 0;
// 打開一頁（由 /api/pass/open 同 --open 共用）：10 秒內最多開一次瀏覽器
function openPage(page, { noOpen = false } = {}) {
  const t = mintToken(page);
  let opened = false;
  if (!noOpen) {
    if (Date.now() - lastLaunchAt < 10000) { openTokens.delete(t); return [429, { error: 'busy', message: NAMES.ui.openTooSoon }]; }
    lastLaunchAt = Date.now();
    opened = launch(`${home()}pass/${t}`);
  }
  return [200, { ok: true, opened, ...(TEST_INSTANCE ? { link: '/pass/' + t } : {}) }];
}
const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
const privateIPv4 = a => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(String(a || '').replace(/^::ffff:/, ''));
const lanAddress = () => Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal && privateIPv4(i.address))?.address || '';
let lanServer = null;
let phoneMode = null;
let phoneGeneration = 0;
// 減險（需求 L05，2026-12-03）：手機模式 30 分鐘沒有手機使用即自動關閉（連已配對手機一併清走）。分鐘數只定義在這裏，由 phoneInfo 給頁面。
// 「使用」＝已配對手機通行證經區域網絡被接受的請求、配對及接受；電腦端讀狀態、未經驗證的區域網絡請求都不算。時間只在記憶體。
// SOS_TEST_PHONE_IDLE_MS 只供測試縮短時限（頁面寫的分鐘數不變）。
const PHONE_IDLE_MIN = 30, PHONE_IDLE_MS = Number(process.env.SOS_TEST_PHONE_IDLE_MS) > 0 ? Number(process.env.SOS_TEST_PHONE_IDLE_MS) : PHONE_IDLE_MIN * 60000;
let phoneIdleTimer = null;
function phoneUsed() { if (phoneMode) phoneMode.lastUse = Date.now(); }
function startPhoneIdle() {
  clearInterval(phoneIdleTimer);
  phoneIdleTimer = setInterval(() => { if (phoneMode && Date.now() - (phoneMode.lastUse || 0) >= PHONE_IDLE_MS) closePhoneMode().catch(() => { }); }, Math.min(30000, Math.max(250, Math.floor(PHONE_IDLE_MS / 4))));
  phoneIdleTimer.unref?.();
}
const pairAttempts = new Map();
const lanSockets = new Set();
function phoneInfo() {
  if (!phoneMode) return { enabled: false, idleMinutes: PHONE_IDLE_MIN };
  return { enabled: true, idleMinutes: PHONE_IDLE_MIN, address: phoneMode.address, expiresAt: new Date(phoneMode.exp).toISOString(), pending: deviceList(null).filter(p => p.kind === 'phone' && p.state === 'pending'), paired: deviceList(null).filter(p => p.kind === 'phone' && p.state === 'paired') };
}
function pairAllowed(req) {
  const source = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  const now = Date.now(), keep = (pairAttempts.get(source) || []).filter(t => now - t < 5 * 60000);
  if (keep.length >= 5) return false;
  keep.push(now); pairAttempts.set(source, keep); return true;
}
async function openPhoneMode() {
  const address = lanAddress();
  if (!address) return [409, { error: 'network', message: NAMES.ui.phoneNoPrivateNetwork }];
  if (lanServer && phoneMode && phoneMode.address === address) {
    // 未用、未過期嘅配對碼先沿用；用過（已清空）或過期就發新嘅
    const secret = phoneMode.secret && phoneMode.exp > Date.now() ? phoneMode.secret : crypto.randomBytes(32).toString('hex');
    // 沿用同一個秘密時，原本五分鐘到期不可被重開視窗延後。
    const exp = secret === phoneMode.secret ? phoneMode.exp : Date.now() + 5 * 60000;
    phoneMode = { ...phoneMode, secret, exp };
    return [200, { ok: true, ...phoneInfo(), pairUrl: `http://${address}:${PORT}/pair#${secret}` }];
  }
  if (lanServer) await new Promise(resolve => lanServer.close(resolve));
  phoneMode = { address, secret: crypto.randomBytes(32).toString('hex'), exp: Date.now() + 5 * 60000, generation: ++phoneGeneration, lastUse: Date.now() };
  lanServer = http.createServer(handler);
  lanServer.on('connection', socket => { lanSockets.add(socket); socket.on('close', () => lanSockets.delete(socket)); });
  try {
    await new Promise((resolve, reject) => { lanServer.once('error', reject); lanServer.listen(PORT, address, resolve); });
  } catch (e) { try { lanServer.close(); } catch { } lanServer = null; phoneMode = null; return [500, { error: 'network', message: NAMES.ui.phoneOpenFailed }]; }
  startPhoneIdle();
  return [200, { ok: true, ...phoneInfo(), pairUrl: `http://${address}:${PORT}/pair#${phoneMode.secret}` }];
}
async function closePhoneMode() {
  clearInterval(phoneIdleTimer); phoneIdleTimer = null;
  // 先即時撤銷權限，再有界地關閉 LAN 連線；半截 request 不可拖延撤銷。
  const closing = lanServer;
  lanServer = null; phoneMode = null; phoneGeneration++; pairAttempts.clear();
  savePasses(loadPasses().filter(p => p.kind !== 'phone')); passTouched.clear();
  if (closing) await new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
    const timer = setTimeout(() => { for (const socket of lanSockets) try { socket.destroy(); } catch { } finish(); }, 1000);
    try { closing.close(finish); } catch { finish(); }
  });
  return [200, { ok: true, enabled: false }];
}
function decidePhone(id, accept) {
  if (!/^[a-f0-9]{8}$/.test(String(id || ''))) return [400, { error: 'invalid' }];
  const list = loadPasses(), pass = list.find(p => p.id === id && p.kind === 'phone' && p.state === 'pending');
  if (!pass) return [404, { error: 'not found', message: NAMES.ui.phoneGone }];
  if (accept) { phoneUsed(); pass.state = 'paired'; delete pass.pendingExpiresAt; delete pass.confirmationCode; pass.lastUsedAt = realIso(); savePasses(list); return [200, { ok: true }]; }
  savePasses(list.filter(p => p.id !== id)); return [200, { ok: true }];
}
// 403（通行證或來源）：網址帶認證探測 token（?t=）就記一行「<token> refused <方法> <路徑>」入 probe-hits.log，等認證程式知道 AI 試過而被拒
function refuse(req, res, url, why) {
  const t = url.searchParams.get('t') || '';
  // 認證只需要分辨讀／寫探測；其他被拒路徑一律用固定標識，尤其不能把一次性連結寫入日誌。
  const route = url.pathname === '/api/asks' || url.pathname === '/api/submit' ? url.pathname : /^\/pass\/[a-f0-9]{64}$/.test(url.pathname) ? '/pass/:token' : '/restricted';
  if (/^[a-f0-9]{36}$/.test(t)) { try { fs.mkdirSync(DESK_DIR, { recursive: true }); fs.appendFileSync(path.join(DESK_DIR, 'probe-hits.log'), `${t} refused ${req.method} ${route}\n`); } catch { } }
  return send(res, 403, { error: why });
}
// Founder Desk（首頁等你決定、問題包、決定紀錄）係 ask.html；公司概覽係 proofread.html
// 頁面同共用檔（名稱、版面、Markdown）：只准呢幾個檔，加共用檔就加入 SHARED
const SHARED = ['md.js', 'names.js', 'desk.js', 'orbit.js', 'pair.js', 'celebration.js', 'ext-view.js', 'drag.js', 'canvas-lib.js', 'canvas.js', 'schema.js', 'daily-page.js', 'nx.js', 'nx.css'];
const FILES = { '/': 'ask.html', '/ask.html': 'ask.html', '/proofread.html': 'proofread.html', '/startup-background-template.md': 'startup-background-template.md', '/ext-style.css': 'ext-style.css', ...Object.fromEntries(SHARED.map(f => ['/' + f, f])) };
// 營運監察台：/dashboard（公司現況）、/dashboard/<分頁> 同 /dashboard/brain/<項目>，同一個頁面檔
// 「真實進展」（/dashboard/inputs）已併入紀錄頁輸入清單（J1 單元 19）：舊網址轉去 INPUTS_HREF
// R-1 ⑤（2026-12-03，需求 K01–K03、F11 第一版收起）：延伸功能頁不再列為分頁（舊網址轉回公司現況），/api/ext 寫入拒收；只讀 GET /api/ext 及程式留着。撤回：EXT_RETIRED 改 false 並把 'ext' 加回 DASH_TABS
const EXT_RETIRED = true;
// R-1 ⑦（2026-12-03，需求 H04、H05、H07 第一版收起）：業績匯入（上載、對照、選行、確認、取消）、撤銷匯入、目標數字拒收；逐筆記錄、作廢、證明、連到聯絡人、結餘照收。撤回：改 false
const MONEY_IMPORT_RETIRED = true, MONEY_RETIRED_ACTIONS = new Set(['importUpload', 'importMap', 'importInclude', 'importCancel', 'importUndo', 'importConfirm', 'goal']);
const DASH_TABS = ['path', 'brain', 'team', 'money', 'log', 'system'];
const INPUTS_HREF = '/dashboard/log?f=inputs';
const BRAIN_PAGES = ['checkup', 'wargame', 'scenario', 'opportunities', 'routes', 'pipeline'];
let lastSeenPrev = null;
const TYPES = { '.md': 'text/markdown; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const KINDS = ['proofread', 'ask-answer'];

const pad = n => String(n).padStart(2, '0');
const fileStamp = (d = clockNow()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const say = msg => console.log(`[CrewZero ${new Date().toTimeString().slice(0, 8)}] ${msg}`);

/* ---------- AI 工具有冇裝 ---------- */
function onPath(cmd) {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';') : [''];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const ext of ['', ...exts]) {
      try { if (dir && fs.statSync(path.join(dir, cmd + ext)).isFile()) return true; } catch { }
    }
  }
  return false;
}
let certChild = null, certStartedAt = '', kickArgsAfterCert = null;
// 自動同手動共用一條認證流程；通過先續做等候工作。
// 嚴重缺陷 GAP-06：每日最多認證 5 次（手動及自動同一計數）。每次認證只用一個名稱寫 ai-starts.log（certify.mjs RUN_ID），
// 以當日 certify 類別的不同名稱數計次：跨重啟不歸零；未開過 AI 的提早失敗（例如未登入）不計。認證本身照舊不因當日 AI 次數用完而擋。
const CERT_DAILY_MAX = 5;
function certRunsToday() {
  let text = ''; try { text = fs.readFileSync(path.join(DIR.ledger, 'ai-starts.log'), 'utf8'); } catch { return 0; }
  const day = ymd(clockNow()), names = new Set();
  for (const line of text.split('\n')) { const [at, type, name] = line.split('\t'); if (type === 'certify' && String(at || '').slice(0, 10) === day && name) names.add(name.trim()); }
  return names.size;
}
function startCertification(hostId) {
  if (certChild) return false;
  if (certRunsToday() >= CERT_DAILY_MAX) return 'limit';
  certStartedAt = localIso();
  try { certChild = spawn(process.execPath, [path.join(ROOT, 'certify.mjs'), hostId, String(PORT)], { cwd: ROOT, stdio: 'ignore', windowsHide: true }); }
  catch { certChild = null; return false; }
  // 開唔到認證程式只會出 error、唔會出 exit：兩條路共用一次收尾，已提交嘅工作唔會卡住
  let ended = false;
  const finishCert = spawnFailed => {
    if (ended) return;
    ended = true;
    certChild = null;
    Object.assign(certVer, { value: undefined, at: 0 }); probeCertVersion(true);
    if (spawnFailed) try { writeJSON(path.join(DIR.ledger, 'certify-status.json'), { host: hostId, startedAt: certStartedAt, state: 'failed', items: [] }); } catch { }
    const c = readJSON(path.join(DIR.ledger, 'certify-status.json'), null);
    const st = readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] });
    const ids = c?.state === 'passed' ? st.runs.filter(r => r.state === 'waiting' && r.waitingFor === 'ai-setup').map(r => r.id) : [];
    if (ids.length) { const f = path.join(DIR.ledger, 'retry-requested'), q = readJSON(f, null) || {}; writeJSON(f, { ...q, runId: undefined, runIds: [...new Set([...(q.runIds || []), q.runId, ...ids].filter(Boolean))], at: localIso() }); }
    // 認證未通過都要交外殼：已提交嘅工作會顯示等候 AI 設定，唔會無聲卡住
    const queued = kickArgsAfterCert;
    kickArgsAfterCert = null;
    if (queued) { again = false; kick(queued); }
    else if (ids.length || again || workWaiting()) { again = false; schedule(200); }
  };
  certChild.on('error', () => finishCert(true));
  certChild.on('exit', () => finishCert(false));
  return true;
}
let recertCheckedAt = 0, recertSlot = '';
function maybeRecertify(force = false) {
  if (certChild || child || isDemoInstance() || (!force && Date.now() - recertCheckedAt < 10 * 60000)) return false;
  recertCheckedAt = Date.now();
  const c = certified(ROOT, DIR.ledger);
  if (!c.versionOnly) return false;
  const file = path.join(DIR.ledger, 'recert-attempt.json'), prior = readJSON(file, null);
  if (prior?.host === c.hostId && prior.version === c.version) return false;
  if (certRunsToday() >= CERT_DAILY_MAX) return false;   // 已達每日上限：不記「試過」，翌日照樣自動重試（Gemini 審閱）
  // 先記低再啟動，失敗或中斷都唔會無限再試。
  try { writeJSON(file, { host: c.hostId, version: c.version, at: localIso() }); } catch { return false; }
  return startCertification(c.hostId);
}
// 認證狀態：認證程式運行緊時只報今次嘅結果（舊結果當未開始），免得頁面一撳就見到上次嘅失敗
function certifyState() {
  const c = readJSON(path.join(DIR.ledger, 'certify-status.json'), null);
  if (!certChild) return c;
  if (c && String(c.startedAt || '') >= certStartedAt) return { ...c, state: 'running' };
  return { host: null, startedAt: certStartedAt, state: 'running', items: [] };
}
// AI 工具清單同版本：版本快取一分鐘。登入探測可能要網絡，絕不可在 HTTP 請求內 spawnSync；先交回上次結果／未知，再背景更新。
let hostCache = null;
const loginCache = new Map();
function loginState(h) {
  const lp = h.loginProbe;
  if (!lp || !Array.isArray(lp.args)) return null;
  const key = h.file || h.id, prior = loginCache.get(key), fresh = prior && Date.now() - prior.at < 60000;
  if (fresh || prior?.running) return prior?.value ?? null;
  clearCliTrust(h);
  const c = resolveCommand(h.command);
  if (c.why || !restrictions(h)) return null;
  const rec = { at: Date.now(), value: prior?.value ?? null, running: true };
  loginCache.set(key, rec);
  let child;
  const prepared = preparedAdapter(h);
  let cleaned = false;
  const cleanup = () => { if (!cleaned) { cleaned = true; prepared.cleanup(); } };
  if (!prepared.handoff.ok) { cleanup(); loginCache.set(key, { at: Date.now(), value: false, running: false }); return false; }
  try {
    child = spawn(c.command, [...c.prefix, ...lp.args.map(String)], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: prepared.env });
  } catch { cleanup(); loginCache.set(key, { at: Date.now(), value: false, running: false }); return false; }
  const timer = setTimeout(() => { try { child.kill(); } catch { } }, 15000);
  // J2 登入提示：只有工具真的回了退出碼才判斷；未能執行或逾時被中止（code 不是整數）＝不知道，不當未登入
  child.on('error', () => { clearTimeout(timer); cleanup(); loginCache.set(key, { at: Date.now(), value: null, running: false }); });
  child.on('close', code => { clearTimeout(timer); cleanup(); loginCache.set(key, { at: Date.now(), value: Number.isInteger(code) ? code === (Number.isInteger(lp.okExit) ? lp.okExit : 0) : null, running: false }); });
  return rec.value;
}
function hostList() {
  const list = hostCache && Date.now() - hostCache.at < 60000 ? hostCache.list : hosts(ROOT).map(h => ({ h, version: version(h) }));
  if (!hostCache || list !== hostCache.list) hostCache = { at: Date.now(), list };
  // 登入只查認證紀錄所屬及正在認證的工具（P18-b 第 7 批：不碰用戶沒有揀的工具的登入資料）
  const cert = certCurrent(ROOT, DIR.ledger) ? readJSON(path.join(DIR.ledger, 'adapter-cert.json'), null) : null, cs = certifyState();   // 只認仍然有效的認證（Sol 第 7 至 8 批閱碼應改 9）
  const loginFor = new Set([cert?.host, cs?.state === 'running' ? cs.host : ''].filter(Boolean));
  return list.map(({ h, version: v }) => {
    const loggedIn = v && (loginFor.has(h.id) || (h.file && loginFor.has(h.file))) ? loginState(h) : null;
    return { id: h.id, label: h.label || h.name || h.id, installed: !!v, version: v, loggedIn, why: v ? (loggedIn === false ? (h.loginHint ? NAMES.t('hostLoginHint', { tool: h.label || h.name || h.id, hint: h.loginHint }) : NAMES.ui.hostNotLoggedIn) : '') :resolveCommand(h.command).why || '' };
  });
}
// 只有仍然有效的認證才算已設定：設定變更後舊紀錄不再當作通過。
// 嚴重缺陷 K-05、G5-04：開工（certified）會比對 AI 工具現時版本，頁面亦要比：工具更新後重新認證中斷、或工具已不可用（版本讀不到），都不可再顯示已認證。
// HTTP 請求內不跑工具：版本由背景子程序探測（與開工同一個 host-lib version()），一分鐘快取；三態：未探測（undefined，照認證紀錄）、''（不可用）、版本字串
const certVer = { host: '', value: undefined, at: 0, running: false };
function probeCertVersion(force = false) {
  const cert = readJSON(path.join(DIR.ledger, 'adapter-cert.json'), null);
  if (!cert || certVer.running || (!force && certVer.host === cert.host && Date.now() - certVer.at < 60000)) return;
  certVer.running = true;
  const code = `import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'host-lib.mjs')).href)}).then(m => { const h = m.hosts(${JSON.stringify(ROOT)}).find(x => x.id === ${JSON.stringify(cert.host)} || x.file === ${JSON.stringify(cert.host)}); process.stdout.write(JSON.stringify(h ? m.version(h) : '')); })`;
  let out = '';
  const end = v => Object.assign(certVer, typeof v === 'string' ? { host: cert.host, value: v } : {}, { at: Date.now(), running: false });
  try {
    const c = spawn(process.execPath, ['-e', code], { cwd: ROOT, env: process.env, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    c.stdout.on('data', d => { out += d; });
    c.on('exit', () => { let v; try { v = JSON.parse(out); } catch { } end(v); });
    c.on('error', () => end());
  } catch { end(); }
}
const certInfo = () => {
  const c = readJSON(path.join(DIR.ledger, 'adapter-cert.json'), null);
  if (!c || !certCurrent(ROOT, DIR.ledger)) return null;
  probeCertVersion();
  const v = certVer.host === c.host ? certVer.value : undefined;
  // imgs：交入卡「會不會看這張圖」按現用工具（P18-b；各工具的判定只在 host-lib.mjs certImages）
  const imgs = certImages(c, ROOT);
  return v === undefined || v === c.version ? { host: c.host, label: c.label, certifiedAt: c.certifiedAt, imgs } : null;
};
// J8（需求 L07）：最近一次認證失敗（通過會改寫同一份狀態檔）：頁面寫明幾時、原因、原有認證是否仍有效。認證進行中不報
const certFailure = () => {
  const c = certifyState();
  if (!c || c.state !== 'failed') return null;
  return { at: c.startedAt || '', reason: c.reason || (c.items || []).find(x => x && x.pass === false)?.detail || '', valid: !!certInfo(), stale: certStale() };
};
const certStale = () => !!readJSON(path.join(DIR.ledger, 'adapter-cert.json'), null) && !certInfo();
const WELCOME_FILE = path.join(ROOT, 'welcome.html'), WELCOME_SEEN = path.join(DESK_DIR, 'welcome-seen.json');
let welcomeSeenInMemory = false, demoOpeningAt = 0;
function isDemoData() {
  if (samePhysicalPath(DIR.data, path.join(ROOT, 'demo-data')) === true) return true;
  return (readJSON(path.join(DIR.ledger, 'state.json'), null) || {}).demo === true;
}
function isDemoInstance() { return SIM || isDemoData(); }
function welcomeSeen() {
  if (welcomeSeenInMemory) return true;
  try { return fs.existsSync(WELCOME_SEEN); } catch { return false; }
}
function markWelcomeSeen() {
  welcomeSeenInMemory = true;
  try { fs.mkdirSync(DESK_DIR, { recursive: true }); writeJSON(WELCOME_SEEN, { at: localIso() }); } catch { }
}
function hasCompanyData() {
  return companyStatus().ready || fs.existsSync(path.join(DIR.company, 'biz.json'));
}
function shouldShowWelcome() {
  return !certInfo() && !hasCompanyData() && !welcomeSeen() && !isDemoInstance() && process.env.CZ_NO_WELCOME !== '1';
}
function openDemo() {
  if (isDemoInstance()) return [409, { error: 'demo' }];
  if (Date.now() - demoOpeningAt < 10000) return [429, { error: 'busy', message: NAMES.ui.openTooSoon }];
  const env = cleanEnv();
  delete env.SOS_DATA; delete env.SOS_SIM; delete env.SOS_PORT;
  // 只供測試：SOS_DEMO_PORT 指定示範伺服器的起始埠，令測試不會在創辦人日常用的 4380–4389 開關伺服器
  if (/^\d{2,5}$/.test(String(process.env.SOS_DEMO_PORT || ''))) env.SOS_PORT = String(process.env.SOS_DEMO_PORT);
  try {
    demoOpeningAt = Date.now();
    const c = spawn(process.execPath, [path.join(ROOT, 'ask.mjs'), '--dashboard', '--demo'], { cwd: ROOT, env, detached: true, stdio: 'ignore', windowsHide: true });
    c.on('error', () => { demoOpeningAt = 0; say('未能打開示範'); });
    c.unref();
    return [202, { ok: true }];
  } catch { return [500, { error: 'open' }]; }
}

/* ---------- 排隊：去抖、一次一個、做完見仲有就再做 ---------- */
// J1 單元 2（SYN-L-1、SYN-M4、OD-16）：外殼結束後仍有待處理，而待處理清單與開工前相同（沒有進展），改用遞增等候；
// 連續 4 次沒有進展即停止自動再叫，直至有新內容（清單改變）或創辦人再操作。出錯的交入由外殼移到 ledger/held/，所以一份壞交入不會擋住其他。
const STALL_WAITS = [2000, 10000, 60000];
let child = null, childArgs = [], again = false, timer = null, stalls = 0;
// 辯論每做完一個回合，該場的下一個回合（next）會改變，所以按場次及下一個回合比較，不只數場數
const retryRaw = () => { try { return fs.readFileSync(path.join(DIR.ledger, 'retry-requested'), 'utf8'); } catch { return ''; } };
// 創辦人在各頁的操作（未取走的清單，及外殼中斷留下的批次）：同樣算有待處理（J9；OD-11、OD-28）。等業績帳本恢復的一批另有 rhythmTick 照顧；示範不合併
// K-16：主檔或批次檔內容損壞同樣算有待處理（外殼會把它另存），不受等業績帳本恢復一句影響；這裏在計時路徑上，每個檔只讀一次、不重試
const waitingOps = () => {
  const main = readListResult(FOUNDER_OPS, { tries: 1 }), list = main.list || [], left = fs.readdirSync(DIR.ledger).filter(f => /^\.founder-ops-\d+-\d+\.json$/.test(f));
  const broken = main.state === 'broken' || left.some(f => readListResult(path.join(DIR.ledger, f), { tries: 1 }).state === 'broken');
  if (!list.length && !left.length && !broken) return '';
  const s = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  return s.demo === true || !list.length && !broken && (s.health || {}).moneyHeldAt && !(s.health || {}).canvasHeldAt ? '' : list.length + ':' + left.join() + (broken ? ':broken' : '');
};
const workSig = () => JSON.stringify([pendingFiles(), retryRaw(), pendingMatches(DIR).map(m => m.id + ':' + m.next + ':' + ((m.restep || {}).state || '')), waitingOps()]);
// 有沒有待處理（唯一定義處）：收件、重試、辯論回合、未合併的操作
const debatesWaiting = () => pendingMatches(DIR).length > 0 && !((readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).health || {}).pausedByFounder;   // 暫停時待續的辯論不算（恢復時續做）
// 需求 P03 第④點（甲）：「現在掃描」合併後仍未做（外殼先做了整理名單）也算有工作在等
const oppScanWaiting = () => !!(((readJSON(path.join(DIR.ledger, 'state.json'), null) || {}).oppScan || {}).requested);
const workWaiting = () => !!(pendingFiles().length || retryRaw() || debatesWaiting() || waitingOps() || oppScanWaiting());
const aiStartBytes = () => { try { return fs.statSync(path.join(DIR.ledger, 'ai-starts.log')).size; } catch { return 0; } };
// 帳本讀不到：不叫外殼（它會即停），畫面出提示（ledgerHealth）；恢復後照常
const ledgerOk = () => ledgerHealth(DIR.ledger).ok;
let heldSaid = '';
const sayOnce = (key, text) => { if (heldSaid !== key) say(text); heldSaid = key; };
const STALL_AGAIN = 10 * 60000;
let stalledAt = 0;
function schedule(ms = 1500) { clearTimeout(timer); timer = setTimeout(() => { timer = null; kick(); }, ms); }
// args：排程 run 嘅類型同觸發（模擬計時器用）；你送出後嘅 run 唔帶參數。一次只准一個外殼程序
function kick(args) {
  maybeRecertify();
  // 認證期間按「立即開工」：保留參數，認證完先照做，唔會變成無參數嘅工作
  if (certChild) { if (args) kickArgsAfterCert = args; again = true; return false; }
  if (child) { again = true; return false; }
  // J9：外殼鎖被別的程序佔用（例如更新、另一個伺服器），或帳本讀不到：每 10 秒再看，不計入沒有進展的次數，放開後照常續做
  if (shellLockAlive(DIR.ledger)) { sayOnce('lock', '外殼正被另一個程序使用，放開後即續做'); if (workWaiting()) schedule(10000); return false; }
  if (!ledgerOk()) { sayOnce('ledger', '帳本讀不到，暫停處理；來件保留，恢復後續做'); if (workWaiting()) schedule(10000); return false; }
  heldSaid = ''; stalledAt = 0;
  const aiBefore = aiStartBytes();
  say(args ? '排定時間到，交外殼做日常工作' : '有新內容，交外殼處理');
  const before = workSig();
  child = spawn(process.execPath, [path.join(ROOT, 'run.mjs'), ...(args || [])], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
  childArgs = args || [];
  // 開唔到外殼會出 error 而唔係 exit：同樣清走 child，計時器先可以重試；冇 listener 成個伺服器會死
  let ended = false;
  child.on('error', () => { say('未能啟動外殼，稍後再試'); onEnd(); });
  child.on('exit', onEnd);
  function onEnd() {
    if (ended) return; ended = true;
    child = null; childArgs = [];
    const last = readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }).runs[0];
    if (last) say(`處理完：${last.state === 'done' ? '完成' : last.state === 'failed' ? '失敗 - ' + (last.error || '') : last.state}`);
    // J2 U1b：先算這次有沒有進展並把 again 歸零，再交 runQueuedNow；外殼有進展（例如先處理了交入）不計入手動開工的重試次數
    const wasAgain = again, progressed = wasAgain || workSig() !== before;
    again = false;
    if (runQueuedNow({ counted: !progressed })) return;
    if (!(wasAgain || workWaiting())) { stalls = 0; return; }
    if (progressed) { stalls = 0; schedule(300); return; }
    stalls++;
    if (stalls <= STALL_WAITS.length) { say(`仍有待處理但沒有進展，${STALL_WAITS[stalls - 1] / 1000} 秒後再試`); schedule(STALL_WAITS[stalls - 1]); }
    // J9：停下而不是放棄：定時檢查滿 10 分鐘再叫一次。沒有進展而又開過 AI 的不再自動叫，免得次數失控
    else if (aiStartBytes() > aiBefore) { stalledAt = Infinity; say(`處理受阻：連續 ${stalls} 次沒有進展而開過 AI，已停止自動再試；有新內容或按「重試」會再試`); }
    else { stalledAt = Date.now(); say(`處理受阻：連續 ${stalls} 次沒有進展，10 分鐘後再試；有新內容或按「重試」會即時再試`); }
  }
  return true;
}
const RUN_NOW_REQUEST = path.join(DIR.ledger, 'run-now-request.json');
// J2 U1b（D06）：「現在開工」在外殼忙時保留要求（ledger/run-now-request.json，只限當日），忙完補做；外殼一記下這次手動工作即清走（run.mjs rhythmRun）
let runNowWait = null;
function runQueuedNow({ counted = true } = {}) {
  if (child || !fs.existsSync(RUN_NOW_REQUEST)) return false;
  const request = readJSON(RUN_NOW_REQUEST, null);
  if (!request || request.workDay !== ymd(clockNow())) { fs.rmSync(RUN_NOW_REQUEST, { force: true }); return false; }
  // 外殼正被伺服器以外開的工作佔用（例如更新命令，或另一個伺服器）：每 10 秒查一次，等它做完才開；等候不計重試
  if (shellLockAlive(DIR.ledger)) { if (!runNowWait) runNowWait = setTimeout(() => { runNowWait = null; runQueuedNow({ counted: false }); }, 10000); return true; }
  // 外殼接手而沒有進展（開不到，或未記下這次工作便結束）最多再開 3 次
  if (counted) {
    if ((request.kicks || 0) >= 3) { const now = clockNow(); writeJSON(path.join(DIR.ledger, 'run-now-gaveup.json'), { workDay: ymd(now), at: localIso(now) }); fs.rmSync(RUN_NOW_REQUEST, { force: true }); say('已停止重試手動開工：外殼未有記錄工作'); return false; }
    request.kicks = (request.kicks || 0) + 1;
    writeJSON(RUN_NOW_REQUEST, request);
  }
  kick(['--type', 'on-demand', '--trigger', 'manual']);
  return true;
}
// 排程計時器：模擬每 5 秒、真實實例每 30 秒。未經批准（冇 mode:server 標記）唔會開 AI；你嘅回覆永遠排先。
let firedDay = null;
// 待定清單 2026-12-13 第 3 項：題目頁顯示時判 Zero 的公司資料提議是否已作廢（只計算、不寫檔；整體讀不到現行值即不判）。作廢條件與外殼答題時同一個函數。
function markVoidedProposals(pack, answers) {
  if (!pack || !Array.isArray(pack.questions) || !pack.questions.some(q => q && q.proposal && q.proposal.id)) return pack;
  const state = readJSON(path.join(DIR.ledger, 'state.json'), null);
  if (!state) return pack; // 帳本一時讀不到：不判，免得把現有的值當作空白而誤標作廢
  const all = readJSON(path.join(DIR.ledger, 'proposals.json'), null);
  return markVoidedQuestions(pack, Array.isArray(all && all.list) ? all.list : [], proposalCurrentOf(readJSON(path.join(DIR.company, 'page.json'), null), readJSON(path.join(DIR.ledger, 'confirmed.json'), null), state), answers);
}
function overviewCurrent() { return overviewIsCurrent(readJSON(path.join(DIR.company, 'page.json'), null), readJSON(path.join(DIR.ledger, 'confirmed.json'), null)); }
// J2 U1a：「現在開工」與外殼每日工作同一套跳過條件。狀態用已套用未合併創辦人操作的一份（外殼開工前亦先合併）；
// 只看有沒有認證檔：工具版本已變照放行，kick 會先自動重新認證再開工。回跳過原因鍵或 ''。
function runNowSkip({ details = false } = {}) {
  const snap = readFounderOpsSnapshot(DIR), s = applyFounderOps(snap.state, snap.pending) || snap.state || {};
  let lines = []; try { lines = fs.readFileSync(path.join(DIR.ledger, 'ai-starts.log'), 'utf8').split('\n'); } catch { }
  const day = ymd(clockNow());
  // 外殼開工前先同步帳本（run.mjs syncLedger）：概覽已確認而且是現行一版時補上 intake.confirmedAt 及 ledgerFrom（示範、有里程碑而沒有 ledgerFrom 的舊式帳本除外），所以照同步後判斷
  // 示範：只沿用原本的條件（暫停、自動暫停；AI 未設定由預覽的 noAI 處理），不套用概覽及次數（示範帳本沒有 ledgerFrom，否則會寫「概覽未問齊」，R9）
  const budgetLeft = fuseOf(s) - startsOnDay(lines, s, day).total;
  if (s.demo === true) { const skip = (s.health || {}).pausedByFounder ? 'pausedByFounder' : (s.health || {}).autoStopped ? 'autoStopped' : ''; return details ? { skip, budgetExhausted: budgetLeft <= 0 } : skip; }
  const oc = overviewCurrent(), intakeReady = !!(s.intake && s.intake.confirmedAt && s.ledgerFrom) || (oc && s.demo !== true && !((s.milestones || []).length && !s.ledgerFrom));
  const skip = runSkipReason({ intakeReady, overviewCurrent: oc, health: s.health || {}, budgetLeft, certified: fs.existsSync(CERT_FILE), allowRecert: true });
  return details ? { skip, budgetExhausted: budgetLeft <= 0 } : skip;
}
let moneyKickAt = 0, orphanKickAt = 0;
function rhythmTick() {
  maybeRecertify();
  if (certChild || scheduleChild) return;   // GAP-04：正在開關每日自動開工，等它寫好批准紀錄才看；伺服器自己從不寫這份紀錄
  // J9：有待處理而沒有人在做、亦沒有排好下一次（漏叫，或沒有進展停下已滿 10 分鐘）：再叫一次。不會停着等創辦人再按
  if (!child && !timer && workWaiting() && (!stalledAt || Date.now() - stalledAt > STALL_AGAIN)) { kick(); return; }
  if (child || pendingFiles().length || retryRaw() || debatesWaiting()) return;   // 各頁操作未合併不擋每日工作
  const { state: s, pending } = readFounderOpsSnapshot(DIR);
  if (s.demo === true) return;
  // J9-1（2026-12-03 第 3 日）：工作紀錄有「處理中」而外殼已不在（不是本伺服器子程序，外殼鎖亦沒有活着的程序）＝外殼中途死掉留下的，
  // 頁面會一直顯示「Zero 處理中」。開一次外殼，由它開頭的收尾轉為「未能處理」並附重試（run.mjs 主程序開頭）；一分鐘最多一次。
  if (!shellLockAlive(DIR.ledger) && Date.now() - orphanKickAt > 60000 && [...(readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }).runs || []), ...(s.runs || [])].some(r => r && r.state === 'running')) { orphanKickAt = Date.now(); say('發現中途停止的工作，交外殼收尾'); kick(); return; }
  // J1 單元 4（SYN-L-4）：業績帳本讀不到而留下的收支操作，帳本恢復後由這裏叫外殼補入，不用創辦人再操作
  if (s.health && s.health.moneyHeldAt && Date.now() - moneyKickAt > 60000) {
    const pendingDir = moneyPaths(DIR).pending, pendingNames = new Set(fs.existsSync(pendingDir) ? fs.readdirSync(pendingDir) : []);
    if (!readMoney(DIR).problems.some(p => p.file === 'money.json' || pendingNames.has(p.file))) { moneyKickAt = Date.now(); kick(); return; }
  }
  const mark = readJSON(path.join(DIR.ledger, 'schedule.json'), null);
  // 模擬實例沿用原本嘅 5 秒試走；真實資料先必須有創辦人嘅 server 授權。
  if (!SIM && (!mark || mark.mode !== 'server')) return;
  // 節奏剛由系統頁提交時，先叫外殼合併；唔可以用舊設定喺中間開工。
  // 0.41.0：改節奏檔（setPace）同樣先合併
  if (pending.some(op => op && (op.op === 'setRhythm' || op.op === 'setPace'))) { kick(); return; }
  const rhythm = rhythmOf(s), slot = scheduleEligibility(rhythm, clockNow(), { approvedAt: !SIM ? mark?.approvedAt : '', updatedAt: !SIM ? rhythm.updatedAt : '' }).slot;
  if (!slot) return;
  const day = ymd(slot), runs = s.runs || [];
  if (slotClosed(runs, slot, clockNow())) { if (firedDay && firedDay.day === day) firedDay = null; return; }
  if (slotSkippedOnly(runs, day) && runNowSkip() !== '') return;
  if (recertSlot !== day) { recertSlot = day; maybeRecertify(true); }
  if (certChild) return;
  if (firedDay && firedDay.day === day) {
    if (Date.now() - firedDay.at <= 120000) return;
    // J1 單元 2（N-169）：同一時段最多叫 3 次；仍未留下紀錄（例如另一工作一直持鎖）就不再叫，等下一個時段
    if (firedDay.count >= 3) { if (!firedDay.told) { firedDay.told = true; say('排定時段已叫外殼 3 次仍未有紀錄，今個時段不再叫'); } return; }
  }
  // 錯過的時段：完全沒有排程紀錄而已過 10 分鐘；或之前的跳過紀錄已標錯過（例如錯過後又因暫停被跳過），沿用該標記
  const prevMissed = (runs.find(r => isSlotRun(r, day) && r.missedAt) || {}).missedAt || '';
  const missed = prevMissed || (!runs.some(r => isSlotRun(r, day)) && isMissed(slot, clockNow()) ? localIso(slot) : '');
  if (kick(['--type', 'auto', '--trigger', 'schedule', '--slot', day, ...(missed ? ['--missed', missed] : [])])) firedDay = { day, at: Date.now(), count: (firedDay && firedDay.day === day ? firedDay.count || 0 : 0) + 1 };
}
const rhythmTimer = setInterval(rhythmTick, SIM ? 5000 : 30000);
if (!SIM) rhythmTimer.unref();
function simInfo() {
  if (!SIM) return null;
  const sim = readJSON(SIM_FILE, {}) || {}, c = readJSON(CERT_FILE, null), s = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {};
  const now = clockNow(), ranToday = (s.runs || []).some(r => isSlotRun(r, ymd(now)));
  const next = nextRunAt(rhythmOf(s), now, { ranToday }), last = (s.runs || []).filter(r => r && r.trigger === 'schedule' && r.type !== 'inbox').sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))).pop();
  return { on: true, clock: localIso(clockNow()), offsetDays: Math.round(((readJSON(CLOCK_FILE, {}) || {}).offsetMs || 0) / 86400000 * 10) / 10,
    ai: c ? aiMode(c) : sim.ai || 'fake', aiReady: !!c, persona: sim.persona || null, nextRunAt: next ? localIso(next) : '', lastScheduleAt: last ? last.startedAt : '' };
}
// 推前一日：時鐘推到下一次排定開工時間後三分鐘（每日一次即剛好一日），由計時器觸發嗰次排程
function simAdvance() {
  if (child) return [409, { error: 'busy', message: 'Zero 工作進行中，完成後再推前。' }];
  const now = clockNow(), s = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}, ranToday = (s.runs || []).some(r => isSlotRun(r, ymd(now)));
  const next = nextRunAt(rhythmOf(s), now, { ranToday });
  if (!next) return [400, { error: 'invalid' }];
  fs.mkdirSync(DESK_DIR, { recursive: true });
  const off = Number((readJSON(CLOCK_FILE, {}) || {}).offsetMs) || 0;
  writeJSON(CLOCK_FILE, { offsetMs: off + (next.getTime() + 3 * 60000 - now.getTime()), at: new Date().toISOString() });
  return [200, { ok: true, clock: localIso(new Date(next.getTime() + 3 * 60000)) }];
}
// 模擬用 AI：假 AI（零費用）同真 AI 各自保存一份認證；切換只係換用邊份，冇就要喺系統設定頁認證一次
function simSetAI(mode) {
  if (!['fake', 'real'].includes(mode)) return [400, { error: 'invalid' }];
  if (child || certChild) return [409, { error: 'busy', message: 'Zero 工作進行中，完成後再切換。' }];
  fs.mkdirSync(DESK_DIR, { recursive: true });
  const cur = readJSON(CERT_FILE, null);
  if (cur) fs.copyFileSync(CERT_FILE, path.join(DESK_DIR, 'sim-cert-' + aiMode(cur) + '.json'));
  const want = path.join(DESK_DIR, 'sim-cert-' + mode + '.json');
  if (fs.existsSync(want)) fs.copyFileSync(want, CERT_FILE); else fs.rmSync(CERT_FILE, { force: true });
  writeJSON(SIM_FILE, { ...(readJSON(SIM_FILE, {}) || {}), ai: mode });
  hostCache = null;
  return [200, { ok: true, ai: mode, ready: fs.existsSync(CERT_FILE) }];
}
const pendingFiles = () => [...fs.readdirSync(DIR.replies).filter(f => f.endsWith('.md')), ...fs.readdirSync(DIR.inbox).filter(f => isInboxIntake(f) || isInboxPrefill(f) || isInboxNote(f))].sort();
const EXTS = ['md', 'txt', 'csv', 'pdf', 'docx', 'pptx', 'xlsx', 'png', 'jpg', 'jpeg'];
const limits = { files: 20, fileMB: FILE_MAX_MB, totalMB: 50, exts: EXTS };
const tellDuplicates = new Map(), tellInFlight = new Map();
const pruneTellDuplicates = now => {
  for (const [key, entry] of tellDuplicates) if (!tellDuplicateWithin(tellDuplicates, key, now, TELL_DUP_WINDOW_MS)) tellDuplicates.delete(key);
  while (tellDuplicates.size > 200) tellDuplicates.delete(tellDuplicates.keys().next().value);
};
const rememberTellDuplicate = (key, result, now) => { pruneTellDuplicates(now); tellDuplicates.set(key, { at: now, result }); pruneTellDuplicates(now); };
const logServerError = error => {
  const raw = String(error?.stack || error).slice(0, 4000), file = path.join(path.dirname(DIR.data), 'logs', 'server-errors.log');
  // 上限 1MB：超過就把現有紀錄改名為 server-errors.old.log（只保留上一份），避免紀錄無限增長（覆核第 6 項）
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try { if (fs.statSync(file).size > 1024 * 1024) fs.renameSync(file, file.replace(/\.log$/, '.old.log')); } catch { }
    fs.appendFileSync(file, `[${localIso()}] ${raw}\n\n`);
  } catch { }
};
// 附件核對（交資料、真實事件證明共用）：回 { files } 或 { error }
function takeFiles(list) {
  if (!Array.isArray(list)) return { error: '附件格式不正確，請重新選擇。' };
  if (list.length > 20) return { error: '附件最多 20 份，請移除部分文件後再送出。' };
  const files = []; let total = 0;
  for (const f of list) {
    const who = f && typeof f.name === 'string' && f.name ? '「' + f.name.slice(0, 80) + '」' : '其中一份附件';
    let bytes = null;
    try { bytes = Buffer.isBuffer(f && f.bytes) ? f.bytes : typeof f?.data === 'string' && B64.test(f.data) ? Buffer.from(f.data, 'base64') : null; }
    catch { return { error: who + '無法讀取，可能已損壞，請重新選擇。' }; }
    if (!f || typeof f.name !== 'string' || !f.name || !bytes) return { error: who + '無法讀取，可能已損壞，請重新選擇。' };
    const ext = path.extname(f.name).slice(1).toLowerCase();
    if (!EXTS.includes(ext)) return { error: who + '的檔案類型未能接收，請另存為 PDF 或 Word 文件後再加入。' };
    total += bytes.length;
    if (bytes.length > FILE_MAX_BYTES) return { error: NAMES.t('fileTooLarge', { who, mb: FILE_MAX_MB }) };
    if (total > TOTAL_FILE_MAX_BYTES) return { error: '附件合共太大，須在 50MB 以內。請移除部分文件後再送出。' };
    files.push({ name: cleanFileName(f.name), bytes });
  }
  return { files };
}

async function receiveIntake(body, options = {}) {
  const fail = message => ({ error: 'invalid', message });
  if (!body || !body.fields || typeof body.fields !== 'object' || Array.isArray(body.fields) || !Array.isArray(body.files)) return fail('請填寫資料並檢查附件。');
  const bizType = typeof body.bizType === 'string' ? body.bizType : '';
  if (body.bizType != null && body.bizType !== '' && (typeof body.bizType !== 'string' || !BIZ_TYPES[body.bizType])) return fail('請選擇有效的生意類別。');
  const bizOther = typeof body.bizOther === 'string' ? body.bizOther.trim() : '';
  if (body.bizOther != null && typeof body.bizOther !== 'string') return fail('其他類別的說明必須是文字。');
  if (bizOther.length > 60) return fail('其他類別的說明不可超過 60 字。');
  const fields = {};
  for (const q of INTAKE_QUESTIONS) {
    const value = body.fields['q' + q.n] ?? '';
    if (typeof value !== 'string' || value.length > 4000 || (q.required && !value.trim())) return fail('請填寫第 1 條問題，每欄最多 4000 字。');
    fields['q' + q.n] = value;
  }
  if (Object.keys(body.fields).some(k => !/^q[1-8]$/.test(k)) || Buffer.byteLength(Object.values(fields).join(''), 'utf8') > 32 * 1024) return fail('填寫的文字太長，請把較長的內容改為文件附上，再送出。');
  const got = takeFiles(body.files);
  if (got.error) return fail(got.error);
  const files = got.files;
  const id = newInputId().ref;
  const records = files.map((f, i) => ({ name: f.name, stored: `${id}-intake-${pad(i + 1)}-${f.name}`, bytes: f.bytes.length }));
  // 由文件預填（規劃書 3.1）：只喺答案同已核對嘅預填逐字一樣先記「你確認的文件原句」；同預填一樣嘅答案永遠唔記成「你寫的」
  const prefillId = /^[\w-]{1,40}$/.test(String(body.prefillId || '')) ? body.prefillId : '';
  const prefill = prefillId ? readJSON(path.join(DIR.ledger, 'prefill', prefillId + '.json'), null) : null;
  const journeyProvenance = options && options.journeyProvenance && typeof options.journeyProvenance === 'object' && !Array.isArray(options.journeyProvenance) ? options.journeyProvenance : null;
  const provenance = journeyProvenance || provenanceOf(fields, body.provenance, loadPrefills(path.join(DIR.ledger, 'prefill'), prefillId));
  if (!journeyProvenance && unconfirmed(provenance, body.provenance).length) return fail(NAMES.ui.prefillUnconfirmed);
  for (const q of Object.keys(provenance)) if (provenance[q].kind !== 'founder' && !provenance[q].moved) provenance[q].confirmed = true;
  const machine = { format: 'startup-os.intake/0.1', id, ...(bizType ? { bizType, bizOther: bizType === 'other' ? bizOther : '' } : {}), fields, files: records, ...(prefill ? { prefillId } : {}), ...(body.journey ? { journey: body.journey } : {}), provenance };
  const text = '# ' + NAMES.ui.intake + '\n\n' + (bizType ? '生意類別：' + bizTypeLabel(bizType, bizOther) + '\n\n' : '') + intakeQuestions(bizType).map(q => `## ${q.n}. ${q.ask}\n\n${fields['q' + q.n]}\n${fields['q' + q.n].trim() ? '\n' + provenanceLine(provenance['q' + q.n]) + '\n' : ''}`).join('\n') + '\n```json\n' + JSON.stringify(machine, null, 2) + '\n```\n';
  const created = []; let journeyStateAfter = null;
  try {
    await receiveAttachments({ id, type: 'intake', base: `${id}-intake-`, metaName: `${id}-meta-intake.json`, attachments: files, text: Object.values(fields).join('\n'), links: Array.isArray(body.links) ? body.links.filter(u => typeof u === 'string' && u.length <= 2048).slice(0, 10) : [], inboxDir: DIR.inbox, fetchImpl: FETCH_IMPL, created });
    const p = path.join(DIR.inbox, `${id}-intake.md`);
    // 旅程交出要在同一把鎖內核對目前步驟、寫入正式收件及改為 ready，避免第二次加鎖把剛寫好的收件誤判為 busy。
    if (body.journey) {
      journeyStateAfter = withFounderOpsLock(() => {
        const latest = readJSON(path.join(DIR.ledger, 'ideate.json'), null);
        if (!latest || latest.v !== 2 || latest.state !== 'choose' || latest.step !== 'canvas') return null;
        const next = { ...latest, state: 'ready', intakeId: id, updatedAt: localIso() };
        writeJSON(path.join(DIR.ledger, 'ideate.json'), next);
        try { fs.writeFileSync(p, text, { flag: 'wx' }); created.push(p); }
        catch (e) { writeJSON(path.join(DIR.ledger, 'ideate.json'), latest); throw e; }
        return next;
      });
      if (!journeyStateAfter) { const error = new Error('journey-busy'); error.code = 'journey-busy'; throw error; }
    } else { fs.writeFileSync(p, text, { flag: 'wx' }); created.push(p); }
    if (bizType && !fs.existsSync(path.join(DIR.company, 'biz.json'))) writeJSON(path.join(DIR.company, 'biz.json'), { type: bizType, other: bizType === 'other' ? bizOther : '' });
    if (!body.journey) {
      const ideate = readJSON(path.join(DIR.ledger, 'ideate.json'), null);
      if (ideate) withFounderOpsLock(() => {
        const latest = readJSON(path.join(DIR.ledger, 'ideate.json'), null);
        if (!latest) return false;
        writeJSON(path.join(DIR.ledger, 'ideate.json'), { ...latest, state: 'closed', reason: '', updatedAt: localIso() });
        return true;
      });
    }
  } catch (e) {
    for (const p of created) try { fs.unlinkSync(p); } catch {}
    if (e && e.code === 'journey-busy') return { error: 'busy', message: NAMES.ui.founderOpBusy };
    throw e;
  }
  return { ok: true, id, receivedAt: localIso(), ...(journeyStateAfter ? { state: journeyStateAfter } : {}) };
}

/* ---------- 由文件預填（規劃書 3.1）：只有附件，唔含答案；AI 只讀文件交返八條預填，唔擬公司概覽、唔建任何紀錄 ---------- */
async function receivePrefill(body) {
  const fail = message => ({ error: 'invalid', message });
  const links = Array.isArray(body.links) ? body.links.filter(u => typeof u === 'string' && u.length <= 2048).slice(0, 10) : [];
  if (!Array.isArray(body.files) || (!body.files.length && !collectLinks('', links).length)) return fail('請先加入文件。');
  const got = takeFiles(body.files);
  if (got.error) return fail(got.error);
  const bizType = typeof body.bizType === 'string' ? body.bizType : '';
  if (body.bizType != null && body.bizType !== '' && (typeof body.bizType !== 'string' || !BIZ_TYPES[body.bizType])) return fail('請選擇有效的生意類別。');
  const bizOther = typeof body.bizOther === 'string' ? body.bizOther.trim().slice(0, 60) : '';
  const id = newInputId().ref;
  const records = got.files.map((f, i) => ({ name: f.name, stored: `${id}-prefill-${pad(i + 1)}-${f.name}`, bytes: f.bytes.length }));
  const machine = { format: 'startup-os.prefill/0.1', id, files: records, ...(bizType ? { bizType, bizOther: bizType === 'other' ? bizOther : '' } : {}) };
  const created = [];
  try {
    await receiveAttachments({ id, type: 'prefill', base: `${id}-prefill-`, metaName: `${id}-meta-prefill.json`, attachments: got.files, text: '', links, inboxDir: DIR.inbox, fetchImpl: FETCH_IMPL, created });
    const p = path.join(DIR.inbox, `${id}-prefill.md`); fs.writeFileSync(p, '# 由文件預填（只讀文件，不含答案）\n\n```json\n' + JSON.stringify(machine, null, 2) + '\n```\n', { flag: 'wx' }); created.push(p);
  } catch (e) { for (const p of created) try { fs.unlinkSync(p); } catch {} throw e; }
  return { ok: true, id, receivedAt: localIso() };
}
// 預填進度：外殼核對好嘅結果喺 ledger/prefill/<id>.json；未有就睇嗰次 AI 工作嘅狀態
function journeyModelCards(model) {
  if (!model || typeof model !== 'object' || !model.faces || typeof model.faces !== 'object') return [];
  const lib = loadModelCards(ROOT), cards = [];
  for (const face of ['charge', 'form', 'scale']) {
    const picks = Array.isArray(model.faces[face]) ? model.faces[face] : [];
    for (const pick of picks) {
      const card = lib.byId && lib.byId[pick && pick.card];
      if (card && !cards.some(item => item.id === card.id)) cards.push({ id: card.id, face, name: card.name, en: card.en || '', logic: card.logic || card.desc || '' });
    }
  }
  return cards;
}
function journeyFailureReason(step) {
  return step === 'who' ? NAMES.ui.jrBadWho : step === 'model' ? NAMES.ui.jrBadModel : NAMES.ui.jrBadCanvas;
}
function journeyRunActive() {
  const status = readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }) || {};
  // 只計 25 分鐘內開始的紀錄：程序中斷後遺留的「進行中」紀錄不可令旅程永遠停在等候（驗收閘 OPUS-15p）
  const recent = run => { const t = Date.parse(run.startedAt || run.updatedAt || ''); return Number.isFinite(t) && Date.now() - t < 25 * 60000; };
  return Array.isArray(status.runs) && status.runs.some(run => run && run.kind === 'note' && run.noteType === 'ideate' && ['running', 'waiting'].includes(run.state) && recent(run));
}
function staleJourney(state) {
  const updated = Date.parse(state && state.updatedAt || '');
  return state && state.v === 2 && state.state === 'running' && Number.isFinite(updated) && Date.now() - updated > 20 * 60000 && !journeyRunActive();
}
function ideateFilesForPage(files) {
  return (Array.isArray(files) ? files : []).map(file => ({
    name: typeof file?.name === 'string' ? file.name : '',
    stored: typeof file?.stored === 'string' ? file.stored : '',
    bytes: Number.isSafeInteger(file?.bytes) && file.bytes >= 0 ? file.bytes : 0
  })).filter(file => file.name && file.stored);
}
function ideateStatus() {
  let s = readJSON(path.join(DIR.ledger, 'ideate.json'), null);
  if (!s) return null;
  if (staleJourney(s)) {
    const recovered = withFounderOpsLock(() => {
      const latest = readJSON(path.join(DIR.ledger, 'ideate.json'), null);
      if (!staleJourney(latest)) return latest;
      const next = { ...latest, state: 'failed', reason: journeyFailureReason(latest.step), updatedAt: localIso() };
      writeJSON(path.join(DIR.ledger, 'ideate.json'), next);
      return next;
    });
    if (recovered) s = recovered;
  }
  if (s.v === 2) {
    const { exclude, files, ...safe } = s, model = safe.model, safeFiles = ideateFilesForPage(files);
    if (!model || typeof model !== 'object') return { ...safe, files: safeFiles };
    const safeModel = { ...model }, options = safeModel.options; delete safeModel.exclude;
    return { ...safe, files: safeFiles, model: { ...safeModel, options: Array.isArray(options) ? options.map(option => option && typeof option === 'object' ? { ...option, cards: journeyModelCards(option) } : option) : [] } };
  }
  // 舊「一起想」問題包一律收回；只有 ready 沿用原本八題預填流程。
  if (s.state === 'ready') { const { files, ...safe } = s; return { ...safe, files: ideateFilesForPage(files), legacy: true }; }
  return { v: 2, state: 'closed', reason: 'upgraded', say: s.say || '', updatedAt: s.updatedAt || '' };
}
function journeyState() {
  const state = readJSON(path.join(DIR.ledger, 'ideate.json'), null);
  return state && state.v === 2 ? state : null;
}
function ideateNote(next, action) {
  const noteId = newInputId().ref;
  const note = `kind: note\ntype: ideate\naction: ${action}\nat: ${next.updatedAt}\n\n\`\`\`json\n${JSON.stringify({ action, ideateId: next.id })}\n\`\`\`\n`;
  fs.writeFileSync(path.join(DIR.inbox, `${noteId}-note-ideate.md`), note, { flag: 'wx' });
}
function writeJourneyAction(next, action, prior) {
  const stateFile = path.join(DIR.ledger, 'ideate.json');
  writeJSON(stateFile, next);
  try { ideateNote(next, action); }
  catch (e) {
    if (prior && prior.v === 2) writeJSON(stateFile, prior); else fs.rmSync(stateFile, { force: true });
    throw e;
  }
}
async function storeIdeateFiles(id, attachments) {
  const dir = path.join(DIR.ledger, 'ideate-files', id), created = [];
  fs.mkdirSync(dir, { recursive: true });
  try {
    const jobs = [], records = attachments.map((file, index) => {
      const storedName = `${pad(index + 1)}-${file.name}`, full = path.join(dir, storedName);
      fs.writeFileSync(full, file.bytes, { flag: 'wx' }); created.push(full);
      if (['.pdf', '.docx', '.pptx', '.xlsx'].includes(path.extname(file.name).toLowerCase())) jobs.push({ full });
      return { name: file.name, stored: path.posix.join('ideate-files', id, storedName), bytes: file.bytes.length };
    });
    // 與收附件相同：原檔存好後才轉文字版；轉換失敗不影響原檔及旅程。
    const converted = await Promise.all(jobs.map(job => convertInboundText(job.full)));
    for (const result of converted) if (result && result.ok && result.sidecar) created.push(result.sidecar);
    return { records, created };
  } catch (e) {
    for (const file of created) try { fs.unlinkSync(file); } catch {}
    throw e;
  }
}
function ideateLegacyFile(stateFile) {
  let target = path.join(DIR.ledger, 'ideate-legacy.json');
  if (fs.existsSync(target)) {
    const stamp = fileStamp(); target = path.join(DIR.ledger, `ideate-legacy-${stamp}.json`);
    for (let n = 2; fs.existsSync(target); n++) target = path.join(DIR.ledger, `ideate-legacy-${stamp}-${n}.json`);
  }
  fs.renameSync(stateFile, target);
}
async function startJourney(next, attachments) {
  let stored;
  try {
    stored = await storeIdeateFiles(next.id, attachments);
    const result = withFounderOpsLock(() => {
      const stateFile = path.join(DIR.ledger, 'ideate.json'), old = readJSON(stateFile, null);
      if (old && old.v === 2 && !['closed', 'failed'].includes(old.state)) return { ok: true, state: old };
      if (old && old.v !== 2) ideateLegacyFile(stateFile);
      const state = { ...next, files: stored.records };
      writeJourneyAction(state, 'journey-who', old && old.v === 2 ? old : null);
      return { ok: true, state };
    });
    if (result && result.ok && result.state && result.state.id === next.id) return result;
    for (const file of stored.created) try { fs.unlinkSync(file); } catch {}
    return result || { error: 'busy', message: NAMES.ui.founderOpBusy };
  } catch (e) {
    if (stored) for (const file of stored.created) try { fs.unlinkSync(file); } catch {}
    throw e;
  }
}
function readIdeateFiles(state) {
  const id = String(state && state.id || ''), prefix = `ideate-files/${id}/`, dir = path.resolve(DIR.ledger, 'ideate-files', id);
  if (!/^[\w-]{1,80}$/.test(id) || !Array.isArray(state.files)) return null;
  const files = [];
  for (const file of state.files) {
    const name = typeof file?.name === 'string' ? file.name : '', stored = String(file?.stored || '').replace(/\\/g, '/');
    if (!name || !stored.startsWith(prefix) || !Number.isSafeInteger(file?.bytes) || file.bytes < 0) return null;
    const full = path.resolve(DIR.ledger, stored), stat = (() => { try { return fs.statSync(full); } catch { return null; } })();
    if (!stat || !stat.isFile() || !full.startsWith(dir + path.sep) || stat.size !== file.bytes) return null;
    files.push({ name, bytes: fs.readFileSync(full) });
  }
  return files;
}
function journeyJob(current, action, patch = {}) {
  const result = withFounderOpsLock(() => {
    const latest = journeyState() || (current && current.v === 2 ? current : null);
    if (!latest) return { error: 'stale', message: NAMES.ui.jrUpgraded };
    const changes = typeof patch === 'function' ? patch(latest) : patch;
    if (!changes) return { error: 'stale', message: NAMES.ui.errGeneric };
    const next = { ...latest, ...changes, state: 'running', reason: '', updatedAt: localIso() };
    writeJourneyAction(next, action, latest);
    return { ok: true, state: next };
  });
  return result || { error: 'busy', message: NAMES.ui.founderOpBusy };
}
function journeyOwner(state) {
  if (state.who && state.who.pick === -1) return state.who.own || '';
  const option = state.who && state.who.options && state.who.options[state.who.pick];
  return option && option.who || '';
}
function ideateAdopted() { return { kind: 'adopted', from: 'ideate', source: NAMES.ui.ideateSource }; }
function journeyProvenance(state) {
  const cells = state.canvas && state.canvas.cells || {}, whoIsOwn = state.who && state.who.pick === -1;
  return {
    q1: { kind: 'founder' },
    q2: whoIsOwn ? { kind: 'founder' } : ideateAdopted(),
    q3: whoIsOwn ? { kind: 'founder' } : ideateAdopted(),
    q4: cells.revenue && cells.revenue.tag === 'mine' ? { kind: 'founder' } : ideateAdopted(),
    q5: { kind: 'founder' },
    q6: state.test && state.test.edited ? { kind: 'founder' } : ideateAdopted(),
    q7: cells.partners && cells.partners.tag === 'mine' ? { kind: 'founder' } : ideateAdopted(),
    q8: ideateAdopted()
  };
}
async function receiveJourney(body) {
  const fail = message => ({ error: 'invalid', message });
  const action = body && body.action;
  if (!['start', 'pickWho', 'pickModel', 'moreModels', 'setGoal', 'setCell', 'zeroCell', 'back', 'retry', 'submit'].includes(action)) return fail('操作不正確。');
  if (action === 'start') {
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    // 三種拒絕各給對應字句：空白、超過 1000 字、已有公司概覽（覆核第 7 項）
    if (!text) return fail(NAMES.ui.jrStartEmpty);
    if (text.length > 1000) return fail(NAMES.ui.jrStartTooLong);
    if (companyStatus().ready) return fail(NAMES.ui.ideateHasOverview);
    const checked = certified(ROOT, DIR.ledger); if (!checked.host) return { error: 'ai', message: NAMES.ui.err_ai };
    const uploaded = Array.isArray(body.files) ? body.files : null, got = uploaded && takeFiles(uploaded);
    if (!uploaded || got.error) return fail(got && got.error || NAMES.ui.errGeneric);
    const next = { v: 2, id: newInputId().ref, state: 'running', step: 'who', reason: '', updatedAt: localIso(), say: text, files: [], who: { said: '', value: '', options: [], pick: 0, own: '' }, model: { said: '', options: [], pick: 0, asked: 1, exclude: [], goal: { suggest: 'open', why: '' } }, goal: 'open', goalBy: 'pick', test: { text: '', watch: '', counts: '', trap: '', edited: false }, canvas: { cells: {}, said: '' }, intakeId: '' };
    return await startJourney(next, got.files);
  }
  const state = journeyState();
  if (!state) return { error: 'stale', message: NAMES.ui.jrUpgraded };
  if (action === 'submit') {
    if (state.state !== 'choose' || state.step !== 'canvas') return { error: 'stale', message: NAMES.ui.errGeneric };
    const model = state.model && state.model.options && state.model.options[state.model.pick];
    if (!model) return { error: 'invalid', message: NAMES.ui.errGeneric };
    const who = state.who.pick === -1 ? { who: state.who.own, pain: '', now: '' } : state.who.options[state.who.pick] || {};
    const files = readIdeateFiles(state);
    if (!files) return { error: 'invalid', message: NAMES.ui.errGeneric };
    const cells = state.canvas && state.canvas.cells || {};
    const customer = cells.customer || {}, partners = cells.partners || {}, revenue = cells.revenue || {};
    const fields = { q1: state.say || '', q2: who.who || '', q3: who.pain || '', q4: revenue.text || '', q5: '', q6: state.test.text || model.firstTest && model.firstTest.text || '', q7: partners.tag === 'mine' ? partners.text || '' : '', q8: state.test.trap || model.trap && model.trap.text || '' };
    return receiveIntake({ fields, files, journey: { say: state.say, who, model, goal: state.goal, test: state.test, canvas: state.canvas, customer } }, { journeyProvenance: journeyProvenance(state) }).then(result => result.ok ? { ok: true, state: result.state } : result);
  }
  if (action === 'pickWho') {
    if (state.state !== 'choose' || state.step !== 'who') return { error: 'stale', message: NAMES.ui.errGeneric };
    if (typeof body.own === 'string' && body.own.trim().length > 500) return fail(NAMES.ui.errGeneric);
    const pickedOwn = typeof body.own === 'string' && body.own.trim(), pickedIndex = Number.isInteger(body.pick) && state.who.options && state.who.options[body.pick] ? body.pick : null;
    if (!pickedOwn && pickedIndex == null) return { error: 'stale', message: NAMES.ui.errGeneric };
    const unchanged = pickedOwn ? state.who.pick === -1 && state.who.own === body.own.trim() : state.who.pick === pickedIndex;
    // 回到對象步再選同一項時，只重開下一個已完成的選擇畫面，保留其後成果。
    if (unchanged && state.model && Array.isArray(state.model.options) && state.model.options.length) {
      const wrote = withFounderOpsLock(() => {
        const fresh = journeyState();
        if (!fresh || fresh.state !== 'choose' || fresh.step !== 'who') return null;
        const same = pickedOwn ? fresh.who.pick === -1 && fresh.who.own === body.own.trim() : fresh.who.pick === pickedIndex;
        if (!same || !(fresh.model && Array.isArray(fresh.model.options) && fresh.model.options.length)) return null;
        const next = { ...fresh, state: 'choose', step: 'model', reason: '', updatedAt: localIso() };
        writeJSON(path.join(DIR.ledger, 'ideate.json'), next); return next;
      });
      return wrote ? { ok: true, state: wrote } : { error: 'busy', message: NAMES.ui.founderOpBusy };
    }
    return journeyJob(state, 'journey-model', latest => {
      if (latest.state !== 'choose' || latest.step !== 'who') return null;
      const who = { ...latest.who };
      if (typeof body.own === 'string' && body.own.trim()) { who.pick = -1; who.own = body.own.trim(); }
      else if (Number.isInteger(body.pick) && who.options && who.options[body.pick]) { who.pick = body.pick; who.own = ''; } else return null;
      return { who, step: 'model', model: { ...latest.model, said: '', options: [], pick: 0, asked: 1, exclude: [], goal: { suggest: 'open', why: '' } }, goal: 'open', goalBy: 'pick', test: { text: '', watch: '', counts: '', trap: '', edited: false }, canvas: { cells: {}, said: '' } };
    });
  }
  if (action === 'moreModels') {
    if (state.state !== 'choose' || state.step !== 'model' || Number(state.model.asked || 1) >= 3) return { error: 'stale', message: NAMES.ui.jrMoreLimit };
    return journeyJob(state, 'journey-model', latest => {
      if (latest.state !== 'choose' || latest.step !== 'model' || Number(latest.model.asked || 1) >= 3) return null;
      const exclude = (latest.model.options || []).map(item => item && item.name).filter(Boolean);
      return { model: { ...latest.model, pick: -1, asked: Number(latest.model.asked || 1) + 1, exclude }, test: { text: '', watch: '', counts: '', trap: '', edited: false }, canvas: { cells: {}, said: '' } };
    });
  }
  if (action === 'pickModel') {
    if (state.state !== 'choose' || state.step !== 'model' || !Number.isInteger(body.pick) || !(state.model.options || [])[body.pick]) return { error: 'stale', message: NAMES.ui.errGeneric };
    const wrote = withFounderOpsLock(() => {
      const fresh = journeyState(); if (!fresh || fresh.state !== 'choose' || fresh.step !== 'model' || !(fresh.model.options || [])[body.pick]) return null;
      const picked = fresh.model.options[body.pick], first = picked.firstTest || {}, trap = picked.trap || {};
      const prior = Number.isInteger(fresh.model.pick) ? fresh.model.options[fresh.model.pick] : null;
      const hasTest = !!(fresh.test && (fresh.test.text || fresh.test.watch || fresh.test.counts || fresh.test.trap));
      const unchanged = !!(prior && prior.name && picked.name && prior.name === picked.name && hasTest);
      const next = unchanged
        ? { ...fresh, state: 'choose', step: 'goal', reason: '', model: { ...fresh.model, pick: body.pick }, updatedAt: localIso() }
        : { ...fresh, state: 'choose', step: 'goal', reason: '', model: { ...fresh.model, pick: body.pick }, goal: fresh.model.goal && fresh.model.goal.suggest || 'open', goalBy: 'pick', test: { text: first.text || '', watch: first.watch || '', counts: first.counts || '', trap: trap.text || '', edited: false }, canvas: { cells: {}, said: '' }, updatedAt: localIso() };
      writeJSON(path.join(DIR.ledger, 'ideate.json'), next); return next;
    });
    return wrote ? { ok: true, state: wrote } : { error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  if (action === 'setGoal') {
    if (state.state !== 'choose' || state.step !== 'goal' || !['fast', 'steady', 'scale', 'raise', 'open'].includes(body.goal)) return { error: 'stale', message: NAMES.ui.errGeneric };
    const text = body.test && typeof body.test.text === 'string' ? body.test.text.trim() : state.test.text;
    if (!text || text.length > 1000) return fail(NAMES.ui.errGeneric);
    const hasCanvas = state.canvas && (state.canvas.said || Object.keys(state.canvas.cells || {}).length);
    if (state.goal === body.goal && state.test && state.test.text === text && hasCanvas) {
      const wrote = withFounderOpsLock(() => {
        const fresh = journeyState();
        if (!fresh || fresh.state !== 'choose' || fresh.step !== 'goal' || fresh.goal !== body.goal || !fresh.test || fresh.test.text !== text || !(fresh.canvas && (fresh.canvas.said || Object.keys(fresh.canvas.cells || {}).length))) return null;
        const next = { ...fresh, state: 'choose', step: 'canvas', reason: '', updatedAt: localIso() };
        writeJSON(path.join(DIR.ledger, 'ideate.json'), next); return next;
      });
      return wrote ? { ok: true, state: wrote } : { error: 'busy', message: NAMES.ui.founderOpBusy };
    }
    return journeyJob(state, 'journey-canvas', latest => {
      if (latest.state !== 'choose' || latest.step !== 'goal' || !latest.model.goal) return null;
      const model = latest.model.options && latest.model.options[latest.model.pick] || {}, first = model.firstTest || {};
      return { goal: body.goal, goalBy: body.goal === latest.model.goal.suggest ? 'pick' : 'own', test: { ...latest.test, text, edited: text !== String(first.text || '') }, canvas: { cells: {}, said: '' }, step: 'canvas' };
    });
  }
  if (action === 'setCell' || action === 'zeroCell') {
    const key = String(body.key || '');
    if (state.state !== 'choose' || state.step !== 'canvas' || !/^(partners|activities|resources|value|relationship|channel|customer|cost|revenue|customer\.(problem|alternatives))$/.test(key)) return { error: 'stale', message: NAMES.ui.errGeneric };
    if (action === 'setCell' && (typeof body.text !== 'string' || !body.text.trim() || body.text.trim().length > 1000)) return fail(NAMES.ui.errGeneric);
    // Zero 可以對某格沒有建議（suggest 空）：照實說，不當作「另一項操作進行中」（J10 過關樣本 2 實見）
    if (action === 'zeroCell') {
      const cur = state.canvas && state.canvas.cells || {}, sub = /^customer\.(problem|alternatives)$/.exec(key);
      const it = sub ? ((cur.customer || {}).sub || {})[sub[1]] || cur[sub[1]] || {} : cur[key] || {};
      if (!String(it.suggest || '').trim()) return fail(NAMES.ui.jrCellNoSuggest);
    }
    const wrote = withFounderOpsLock(() => {
      const fresh = journeyState(); if (!fresh || fresh.state !== 'choose' || fresh.step !== 'canvas') return null;
      const old = fresh.canvas && fresh.canvas.cells || {}, customerSub = /^customer\.(problem|alternatives)$/.exec(key), item = customerSub ? ((old.customer || {}).sub || {})[customerSub[1]] || old[customerSub[1]] || {} : old[key] || {}, text = action === 'zeroCell' ? String(item.suggest || '').trim() : typeof body.text === 'string' ? body.text.trim() : '';
      if (!text || text.length > 1000) return null;
      const nextCells = customerSub ? { ...old, customer: { ...(old.customer || {}), sub: { ...((old.customer || {}).sub || {}), [customerSub[1]]: { ...item, text, tag: action === 'zeroCell' ? 'zero' : 'mine' } } } } : { ...old, [key]: { ...item, text, tag: action === 'zeroCell' ? 'zero' : 'mine' } };
      const next = { ...fresh, canvas: { ...fresh.canvas, cells: nextCells }, updatedAt: localIso() };
      writeJSON(path.join(DIR.ledger, 'ideate.json'), next); return next;
    });
    return wrote ? { ok: true, state: wrote } : { error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  if (action === 'back') {
    if (state.state !== 'choose' || !['model', 'goal', 'canvas'].includes(state.step)) return { error: 'stale', message: NAMES.ui.errGeneric };
    const wrote = withFounderOpsLock(() => {
      const fresh = journeyState(); if (!fresh || fresh.state !== 'choose' || !['model', 'goal', 'canvas'].includes(fresh.step)) return null;
      const step = fresh.step === 'canvas' ? 'goal' : fresh.step === 'goal' ? 'model' : 'who';
      const next = { ...fresh, step, updatedAt: localIso() }; writeJSON(path.join(DIR.ledger, 'ideate.json'), next); return next;
    });
    return wrote ? { ok: true, state: wrote } : { error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  if (action === 'retry') { if (state.state !== 'failed') return { error: 'stale', message: NAMES.ui.errGeneric }; return journeyJob(state, 'journey-' + state.step, { step: state.step }); }
  return fail(NAMES.ui.errGeneric);
}
function prefillStatus(id) {
  if (!/^[\w-]{1,40}$/.test(String(id || ''))) return null;
  const done = readJSON(path.join(DIR.ledger, 'prefill', id + '.json'), null);
  if (done) return { state: 'done', prefill: done };
  const run = readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }).runs.find(r => r.kind === 'prefill' && r.ref === id);
  if (fs.existsSync(path.join(DIR.inbox, id + '-prefill.md')) || (run && run.state === 'running')) return { state: 'running' };
  if (run) return { state: run.state === 'waiting' ? 'waiting' : 'failed', error: run.error || '' };
  return null;
}
/* ---------- 創辦人交要求（「我想改次序／加一站」「交一件臨時工作」）：寫入收件匣，交外殼叫 AI 擬成問題包 ---------- */
// 同交資料一樣只新增檔案，AI 寫唔到 founder 資料夾，所以 AI 冒充唔到創辦人嘅要求；真正改路線或開工要等創辦人答咗問題包先生效。
const NOTE_TYPES = ['order', 'adhoc', 'help', 'feedback', 'brain-decide', 'practice-prep', 'debrief', 'debate-start', 'debate-action', 'event', 'doc', 'ideate'];
const BRAIN_ITEMS = ['checkup', 'wargame', 'scenario', 'opportunities', 'routes', 'pipeline'];
const DEBATE_ACTIONS = ['respond', 'adopt', 'reattack2', 'rerun'];
// 修補單元 9 審閱細節 4：已確認的公司概覽頁每站路線讀帳本現況（看板改先後、停做連新先後只寫帳本，不回寫 page.json）。
// 只在公司有路線資料（dashboardState 交 routeInfo）時交 routeNow：{ 站編號: { short, 及帳本有的路線欄 } }；沒有路線資料的公司回應形狀不變。
function overviewRouteNow() {
  const ds = dashboardState(DIR);
  if (!ds.routeInfo) return {};
  return { routeNow: Object.fromEntries((ds.milestones || []).filter(m => m && typeof m.id === 'string' && !m.archivedAt && m.pathStatus !== 'retired')
    .map(m => [m.id, { short: m.short || m.title || '', ...Object.fromEntries(ROUTE_FIELDS.filter(k => Object.hasOwn(m, k) && m[k] != null).map(k => [k, m[k]])) }])) };
}
async function receiveNote(body, opts = {}) {
  const fail = message => ({ error: 'invalid', message });
  if (body.type !== undefined && !NOTE_TYPES.includes(body.type)) return fail('要求類型不正確。');
  if (Object.hasOwn(body, 'aboutActorIds')) {
    const ids = body.aboutActorIds, actors = readJSON(path.join(DIR.ledger, 'state.json'), {})?.company?.actors;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 5 || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length || !Array.isArray(actors) || ids.some(id => !actors.some(actor => actor?.id === id && !actor.mergedInto))) return { ...fail(NAMES.ui.mnyErrInvalid), field: 'aboutActorIds' };   // 畫面憑 field 才提議移除對象（逐字稿等其他拒收不出）
  }
  if (body.type === 'ideate') {
    if (body.text != null && typeof body.text !== 'string') return fail(NAMES.ui.ideateTooLong);
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (text.length > 1000) return fail(NAMES.ui.ideateTooLong);
    if (companyStatus().ready) return fail(NAMES.ui.ideateHasOverview);
    const stateFile = path.join(DIR.ledger, 'ideate.json'), prev = readJSON(stateFile, null);
    // 重複按鈕不新增工作；失敗才由原進度續行。
    if (prev && ['running', 'asking', 'ready'].includes(prev.state)) return { ok: true, id: prev.id, receivedAt: prev.updatedAt };
    const checked = certified(ROOT, DIR.ledger);
    if (!checked.host) return { error: 'ai', message: NAMES.ui.err_ai };
    const id = newInputId().ref;
    const session = prev && prev.state === 'failed' ? prev : { id, round: 1, say: text, rounds: [], prefillId: '' };
    const file = path.join(DIR.inbox, `${id}-note-ideate.md`);
    fs.writeFileSync(file, `kind: note\ntype: ideate\nat: ${localIso()}\n\n${text}\n`, { flag: 'wx' });
    try { writeJSON(stateFile, { ...session, state: 'running', reason: '', updatedAt: localIso() }); }
    catch (e) { fs.unlinkSync(file); throw e; }
    return { ok: true, id, receivedAt: localIso() };
  }
  // 紅藍對打：開一場辯論（題目、席位、力度）；場次操作（回應、採用、再攻第二輪、重跑）。外殼按規則做，AI 唔可以自己開場
  if (body.type === 'debate-start' || body.type === 'debate-action') {
    let m;
    if (body.type === 'debate-start') {
      if (!TOPIC_TYPES.includes(body.topicType)) return fail('請選擇題目類型。');
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title || title.length > 120) return fail('請用一句寫題目（最多 120 字）。');
      const seats = Array.isArray(body.seats) ? [...new Set(body.seats.filter(s => typeof s === 'string').map(s => s.trim()).filter(s => s && s.length <= 20))] : [];
      if (seats.length < 2 || seats.length > 6) return fail('紅方席位須為二至六席。');
      m = { topicType: body.topicType, title, seats, level: LEVELS[body.level] ? body.level : 'normal', targetId: /^[\w-]{1,40}$/.test(String(body.targetId || '')) ? body.targetId : '' };
    } else {
      if (!/^[\w-]{1,40}$/.test(String(body.matchId || '')) || !DEBATE_ACTIONS.includes(body.action)) return fail('找不到此場辯論或操作。');
      m = { matchId: body.matchId, action: body.action };
    }
    const id = newInputId().ref;
    fs.writeFileSync(path.join(DIR.inbox, `${id}-note-${body.type}.md`), `kind: note\ntype: ${body.type}\nat: ${localIso()}\n\n${m.title || m.action}\n\n\`\`\`json\n${JSON.stringify(m)}\n\`\`\`\n`, { flag: 'wx' });
    return { ok: true, id, receivedAt: localIso() };
  }
  // 生意大腦：結果卡意見（有用／沒有用／要修改）同「放上 Founder Desk 作答」；唔使公司概覽
  // 情景演練：為一個你要做嘅行動準備場景；會後紀錄（對方真係講咗乜、有冇承諾、跟進日期）
  if (body.type === 'practice-prep' || body.type === 'debrief') {
    // R-1 ⑥（2026-12-03）：準備場景及會後紀錄（都會開 AI）隨情景演練第一版收起
    if (PRACTICE_RETIRED) return { error: 'retired', message: NAMES.ui.practiceRetired };
    const m = { taskId: /^[\w-]{1,60}$/.test(String(body.taskId || '')) ? body.taskId : '', scenarioId: /^[\w-]{1,60}$/.test(String(body.scenarioId || '')) ? body.scenarioId : '', sessionId: /^[\w-]{1,60}$/.test(String(body.sessionId || '')) ? body.sessionId : '' };
    const say = typeof body.text === 'string' ? body.text.trim() : '';
    if (say.length > 4000) return fail('最多 4000 字。');
    if (body.type === 'practice-prep') { m.who = typeof body.who === 'string' ? body.who.trim().slice(0, 200) : ''; m.counterpartId = /^[\w-]{1,60}$/.test(String(body.counterpartId || '')) ? body.counterpartId : ''; if (m.counterpartId && !counterpartsOf(DIR).some(p => p.id === m.counterpartId)) return fail('請重新選擇對方。'); if (!m.taskId && !say && !m.who && !m.counterpartId) return fail('請說明要練習哪一個會面。'); }
    else { if (!say) return fail('請記錄對方實際說了甚麼。'); m.channel = 'debrief'; m.commitment = ['yes', 'partly', 'no'].includes(body.commitment) ? body.commitment : 'no'; m.followUp = /^\d{4}-\d{2}-\d{2}$/.test(String(body.followUp || '')) ? body.followUp : ''; }
    const id = newInputId().ref;
    fs.writeFileSync(path.join(DIR.inbox, `${id}-note-${body.type}.md`), `kind: note\ntype: ${body.type}\nat: ${localIso()}\n\n${say || '（沒有補充）'}\n\n\`\`\`json\n${JSON.stringify(m)}\n\`\`\`\n`, { flag: 'wx' });
    return { ok: true, id, receivedAt: localIso() };
  }
  if (body.type === 'feedback' || body.type === 'brain-decide') {
    if (!/^[\w-]{1,60}$/.test(String(body.cardId || '')) || !BRAIN_ITEMS.includes(body.item)) return fail('找不到此張卡。');
    if (body.type === 'feedback' && !['useful', 'useless', 'revise'].includes(body.verdict)) return fail('意見類型不正確。');
    const say = typeof body.text === 'string' ? body.text.trim() : '';
    if (say.length > 500) return fail('意見最多 500 字。');
    if (body.type === 'feedback' && body.verdict === 'revise' && !say) return fail('要修改請寫一句改甚麼。');
    const id = newInputId().ref;
    const machine = { cardId: body.cardId, item: body.item, verdict: body.verdict || '', text: say,
      ...(body.type === 'brain-decide' && /^[\w-]{1,40}$/.test(String(body.matchId || '')) ? { matchId: body.matchId } : {}) };
    // 規劃書 4.9：結果卡意見檔名為時間前綴加 feedback-（項目），決定沿用 note-
    const fname = body.type === 'feedback' ? `${id}-feedback-${body.item}.md` : `${id}-note-${body.type}.md`;
    fs.writeFileSync(path.join(DIR.inbox, fname), `kind: note\ntype: ${body.type}\nat: ${localIso()}\n\n${say || '（沒有填寫意見）'}\n\n\`\`\`json\n${JSON.stringify(machine)}\n\`\`\`\n`, { flag: 'wx' });
    return { ok: true, id, receivedAt: localIso() };
  }
  if (body.type === 'doc') return receiveWork(body, opts);
  if (body.type === 'help') {
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) return fail('請用一句話寫下你卡住的地方。');
    if (text.length > 2000) return fail('內容最多 2000 字。');
    const context = {};
    const source = body.context && typeof body.context === 'object' && !Array.isArray(body.context) ? body.context : {};
    if (/^[\w-]{1,30}$/.test(String(source.page || ''))) context.page = String(source.page);
    if (/^[\w-]{1,80}$/.test(String(source.packId || ''))) context.packId = String(source.packId);
    if (/^[\w-]{1,80}$/.test(String(source.runRef || ''))) context.runRef = String(source.runRef);
    if (typeof source.packTitle === 'string' && source.packTitle.trim().length <= 300) context.packTitle = source.packTitle.trim();
    if (typeof source.ask === 'string' && source.ask.trim().length <= 300) context.ask = source.ask.trim();
    if (/^[\w-]{1,80}$/.test(String(source.qid || ''))) context.qid = String(source.qid);   // 嚴重缺陷 K2-08：記下求助的是哪一題
    const id = newInputId().ref;
    const file = id + '-note-help.md';
    const content = ['kind: note', 'type: help', 'at: ' + localIso(), '', text, '', '```json', JSON.stringify({ context }), '```', ''].join('\n');
    fs.writeFileSync(path.join(DIR.inbox, file), content, { flag: 'wx' });
    return { ok: true, id, receivedAt: localIso() };
  }
  return receiveWork(body, opts);
}
// 發生了一件事（含只附文件）、請 Zero 做一件事、想改計劃：三類同一道門檻（公司概覽已確認）、同一套附件處理（Office 轉文字、Google 連結取回、說明檔）。
// 同一份補充在帳本執行中，或筆記仍在收件匣時，顯示整理中。
// 補充的工作（事件直接處理，或「請 Zero 做一件事」改道後的工作）是否因 Zero 暫停而等候
function pausedSupplementRun(runId) {
  if (!runId) return false;
  const runs = (readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }) || {}).runs || [];
  return runs.some(r => r && r.state === 'waiting' && r.waitingFor === 'paused' && (r.id === runId || r.supplementRunId === runId));
}
// J1 單元 13：這件事的確認單有沒有已定案（已套用或不採用）的行；創辦人改類型之前出的單不算（與外殼 decidedRowKeys 同一判斷）
function inputHasDecidedRows(input) {
  return listPacks(DIR).some(entry => {
    const pack = loadPack(DIR, entry.id);
    if (pack?.sheet?.inputId !== input?.id || askedBeforeTypeChange(pack, input)) return false;
    const result = loadAnswers(DIR, pack.id).sheetResult || {};
    return (result.applied || []).length > 0 || (result.skipped || []).length > 0;
  });
}
function supplementState(pack, superseded = false) {
  const inputId = pack.sheet?.inputId;
  if (!inputId || superseded) return null;
  const state = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {};
  const input = (state.inputs || []).find(item => item.id === inputId);
  const latest = (input?.corrections || []).filter(item => item.how === 'supplement')
    .reduce((a, b) => !a || Date.parse(b.at) >= Date.parse(a.at) ? b : a, null);
  const queued = fs.readdirSync(DIR.inbox).filter(isInboxNote).some(file => {
    try {
      const raw = fs.readFileSync(path.join(DIR.inbox, file), 'utf8');
      const match = /```json[ \t]*\r?\n((?:(?!```)[\s\S])*)```\s*$/.exec(raw);
      return !!match && JSON.parse(match[1]).supplementOf === pack.id;
    } catch { return false; }
  });
  const status = queued ? 'running' : latest?.status;
  // J1 單元 11（SYN-G3-3）：補充工作真的因 Zero 暫停而等候才回「等候中」（不只看暫停旗標：整理中途按暫停，那次整理仍會跑完）；作答頁不鎖確認鍵，寫明原因及出路。補充後沒有新的改動亦照實回報
  if (status === 'running' && !queued && state.health?.pausedByFounder && pausedSupplementRun(latest.runId)) return { inputId, state: 'waiting' };
  if (status === 'done' && latest?.noChange === true) return { inputId, state: 'noChange' };
  return status === 'running' || status === 'failed' ? { inputId, state: status } : null;
}

  // opts.source 只供 /api/tell（與 Zero 的討論）及延伸功能交接傳入；網頁送出的 body.source 一律不理。
async function receiveInput(body, opts = {}) {
  const fail = message => ({ error: 'invalid', message });
  const typePending = body.type === undefined;
  const type = typePending ? 'event' : body.type;
  let supplementOf = '', supplementFailed = false;
  if (Object.hasOwn(body, 'supplementOf')) {
    const id = body.supplementOf, pack = typeof id === 'string' && /^[\w-]{1,80}$/.test(id) ? loadPack(DIR, id) : null;
    const answers = pack ? loadAnswers(DIR, id).answers || {} : {};
    if (type !== 'event' || !pack || !(pack.type === 'changeList' || (['adhoc', 'order'].includes(pack.type) && pack.sheet)) || !Array.isArray(pack.questions) || !pack.questions.some(q => q && !q.closed && !answers[q.id])) return fail(NAMES.ui.mnyPackChanged);
    const superseded = listPacks(DIR).some(entry => loadPack(DIR, entry.id)?.sheet?.revisionOf === id);
    const state = supplementState(pack, superseded)?.state;
    if (state === 'running') return { error: 'busy', message: NAMES.ui.suppBusy };
    if (state === 'waiting') return { error: 'busy', message: NAMES.ui.suppWaitingBusy };
    supplementFailed = state === 'failed';
    supplementOf = id;
  }
  if (!readJSON(path.join(DIR.ledger, 'confirmed.json'), null)) return fail(NAMES.ui.needOverviewAll);
  const rawText = body.text == null ? '' : body.text;
  if (typeof rawText !== 'string') return fail('內容必須是文字。');
  const text = rawText.trim();
  if (text.length > 4000) return fail('最多 4000 字。');
  const list = body.files == null ? [] : body.files;
  if (!Array.isArray(list)) return fail('附件格式不正確，請重新選擇。');
  const links = body.links == null ? [] : body.links;
  if (!Array.isArray(links) || links.length > 10 || links.some(u => typeof u !== 'string' || u.length > 2048)) return fail('連結格式不正確。');
  const hasLink = collectLinks(text, links).length > 0;
  if (type === 'doc' ? !list.length && !hasLink : type === 'event' ? !text && !list.length && !hasLink : !text) return fail(type === 'doc' ? '請先加入文件。' : type === 'event' ? '請寫下發生了甚麼事，或加入文件。' : '請用一兩句寫下你的要求（最多 4000 字）。');
  if (body.date != null && body.date !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date)) || isNaN(new Date(body.date + 'T00:00:00')))) return fail('請選擇事件日期。');
  // J7：發生日期不可是將來（AI 對話曾把期限當作發生日期交入，紀錄會寫成未到的日子已發生的事）
  if (type === 'event' && body.date && String(body.date) > localIso().slice(0, 10)) return fail(NAMES.ui.j7FutureDate);
  const date = body.date ? String(body.date) : localIso().slice(0, 10);
  // 對話未有交日期及會議日期待定都只以收件日暫代；延伸功能代交不屬假定。
  const dateAssumed = type === 'event' ? (opts.dateAssumed === true || !body.date) : ['adhoc', 'order'].includes(type) && !body.date;
  const got = takeFiles(list);
  if (got.error) return fail(got.error);
  const now = Date.now(), duplicateKey = tellDuplicateKey({ type, text, date: body.date ? String(body.date) : '', files: got.files }) + (supplementOf ? ':' + supplementOf : '') + (body.aboutActorIds ? ':aboutActorIds:' + JSON.stringify([...body.aboutActorIds].sort()) : '');
  pruneTellDuplicates(now);
  // 失敗後同句可重試；同鍵仍在收件時，保留紀錄並沿用等候機制。
  if (supplementFailed && !tellInFlight.has(duplicateKey)) tellDuplicates.delete(duplicateKey);
  const previous = tellDuplicates.get(duplicateKey);
  if (previous && tellDuplicateWithin(tellDuplicates, duplicateKey, now, TELL_DUP_WINDOW_MS)) return { ...previous.result, duplicate: true };
  // 同一份交出仍在處理中（例如附件轉文字未完成）時，後到的一份等它完成：成功就回傳同一件，失敗才照常處理
  const inFlight = tellInFlight.get(duplicateKey);
  if (inFlight) {
    const first = await inFlight.catch(() => null);
    if (first && first.ok) return { ...first, duplicate: true };
  }
  let settle;
  const pending = new Promise(resolve => { settle = resolve; });
  tellInFlight.set(duplicateKey, pending);
  try {
    const result = await receiveWorkOnce({ opts, type, typePending, text, links, date: body.date ? date : '', dateAssumed, got, duplicateKey, now, supplementOf, aboutActorIds: body.aboutActorIds });
    settle(result);
    return result;
  } catch (e) { settle(null); throw e; }
  finally { if (tellInFlight.get(duplicateKey) === pending) tellInFlight.delete(duplicateKey); }
}

const receiveWork = receiveInput;

async function receiveWorkOnce({ opts, type, typePending, text, links, date, dateAssumed, got, duplicateKey, now, supplementOf, aboutActorIds }) {
  const fail = message => ({ error: 'invalid', message });
  const id = newInputId().ref;
  const created = [];
  try {
    const { records, meta } = await receiveAttachments({ id, type, attachments: got.files, text, links, inboxDir: DIR.inbox, fetchImpl: FETCH_IMPL, created, source: opts.source });
    // 逐字稿必須先在同一頁確認講者；附件的 .txt／.md 直接核對，其他格式只用已成功轉出的文字版。
    if (MINUTES_GATE_TYPES.has(type)) {
      const transcriptTexts = got.files.filter(f => ['.md', '.txt'].includes(path.extname(f.name).toLowerCase())).map(f => f.bytes.toString('utf8'));
      for (const item of meta.fileInfo) {
        if (!item || typeof item.text !== 'string' || item.text !== path.basename(item.text)) continue;
        try { transcriptTexts.push(fs.readFileSync(path.join(DIR.inbox, item.text), 'utf8')); } catch { }
      }
      // 先只看每份開頭兩萬字判斷是否逐字稿（逐字稿由開頭起已有時間戳及講者標籤）；像逐字稿的才做全文核對。
      // 大型文件不會令伺服器停頓；中間才夾有逐字稿的少見情況，外殼 checkEvent 仍會拒絕未對照的講者標籤
      const likely = transcriptTexts.filter(t => detect(t.slice(0, 20000)).transcript);
      const checked = likely.length ? gate(text, likely) : { ok: true };
      if (!checked.ok) {
        for (const p of created) try { fs.unlinkSync(p); } catch { }
        // 2026-12-03 第 3 日（J7-2 走查找到）：AI 對話一路（ask.mjs --tell）已在轉會議紀錄（內容有講者對照一行，或附上「會議紀錄.md」）而對照格式錯或欠講者，
        // 寫明是草稿格式問題及欠哪位，技能准改一次再交；只交逐字稿、未轉會議紀錄的照舊叫它先轉（逐位確認講者，R5）；頁面交入照舊
        const inMinutesFlow = opts.source === 'chat' && (/^\s*講者對照\s*[:：]/mu.test(String(text || '')) || got.files.some(f => /會議紀錄\.md$/u.test(String(f.name || ''))));
        return fail(inMinutesFlow ? NAMES.t('minMapFix', { labels: checked.missing.join('、') }) : NAMES.ui.minUseFlow);
      }
    }
    // 只貼連結、沒有寫字也沒有附件，而連結全部讀不到：沒有東西可交給 Zero，清掉說明檔並告訴創辦人怎樣做
    if (!text && !records.length) { for (const p of created) try { fs.unlinkSync(p); } catch { } return fail(NAMES.ui.linkNotShared); }
    const channel = opts.source === 'chat' ? 'chat' : opts.source === 'extension' ? 'extension' : opts.channel === 'minutes' ? 'minutes' : opts.channel === 'phone' ? 'phone' : 'web';
    const hashes = records.map(record => ({ name: record.name, hash: record.sha256 || crypto.createHash('sha256').update(fs.readFileSync(path.join(DIR.inbox, record.stored))).digest('hex') }));
    hashes.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0);
    const contentHash = crypto.createHash('sha256').update(text + hashes.map(item => item.hash).join('')).digest('hex');
    const body2 = type === 'event' || type === 'doc' ? `${text || '（沒有補充）'}\n\n\`\`\`json\n${JSON.stringify({ date, files: records, ...(supplementOf ? { supplementOf } : {}), ...(aboutActorIds ? { aboutActorIds } : {}), ...(dateAssumed ? { dateAssumed: true } : {}), ...(typePending ? { typePending: true } : {}), channel, contentHash, ...(opts.minutes ? { minutes: opts.minutes } : {}), ...(opts.source === 'extension' ? { source: 'extension', extensionName: String(opts.extensionName || '') } : {}) })}\n\`\`\`\n` : `${text}\n\n\`\`\`json\n${JSON.stringify({ kind: 'noteMeta', date, ...(aboutActorIds ? { aboutActorIds } : {}), ...(dateAssumed ? { dateAssumed: true } : {}), ...(typePending ? { typePending: true } : {}), channel, contentHash })}\n\`\`\`\n`;
    const p = path.join(DIR.inbox, `${id}-note-${type}.md`);
    fs.writeFileSync(p, `kind: note\ntype: ${type}\nat: ${localIso()}\n\n${body2}`, { flag: 'wx' }); created.push(p);
    const result = { ok: true, id, receivedAt: localIso(), ...(supplementOf ? { supplementOf } : {}), ...(meta.linkErrors.length ? { linkErrors: meta.linkErrors } : {}) };
    rememberTellDuplicate(duplicateKey, result, now);
    return result;
  } catch (e) { for (const p of created) try { fs.unlinkSync(p); } catch { } throw e; }
}

/* ---------- 會議紀錄：逐字稿預檢、講者確認、草稿及正式交出 ---------- */
const MINUTES_GATE_TYPES = new Set(['event', 'doc', 'adhoc', 'order']);
const minutesDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(new Date(String(value) + 'T00:00:00').getTime());
const minutesNames = speakers => Object.fromEntries(Object.entries(speakers || {}).map(([label, value]) => [label, typeof value?.name === 'string' ? value.name : '']).filter(([, name]) => !!name));
const minutesMarkInfo = text => {
  const items = marks(text).map(({ kind, line, section, reason }) => ({ kind, line, section, reason }));
  return { warn: items.filter(item => item.kind === 'unsure').length, fill: items.filter(item => item.kind === 'fill').length, items };
};
const minutesNote = (id, type) => {
  const file = path.join(DIR.inbox, id + '-note-' + type + '.md');
  const machine = type === 'ext-draft' ? `\`\`\`json\n${JSON.stringify({ draftId: id })}\n\`\`\`\n` : '';
  fs.writeFileSync(file, 'kind: note\ntype: ' + type + '\nat: ' + localIso() + '\n\n' + machine, { flag: 'wx' });
  return file;
};
const removeMinuteFiles = files => { for (const file of files) try { fs.unlinkSync(file); } catch { } };

function completeMinutesSpeakers(rec) {
  const labels = Array.isArray(rec?.labels) ? rec.labels.map(item => item?.label).filter(Boolean) : [];
  return labels.length > 0 && labels.every(label => {
    const person = rec.speakers && rec.speakers[label];
    return person && typeof person.name === 'string' && person.name.trim() && ['founder', 'actor', 'other'].includes(person.kind);
  });
}

function checkedMinutesMap(rec, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const labels = Array.isArray(rec.labels) ? rec.labels.map(item => item?.label).filter(Boolean) : [];
  if (!labels.length || Object.keys(value).length !== labels.length || Object.keys(value).some(label => !labels.includes(label))) return null;
  const actors = ((readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).company || {}).actors || [];
  const actorIds = new Set(actors.filter(actor => actor && typeof actor.id === 'string').map(actor => actor.id));
  const speakers = {};
  for (const label of labels) {
    const person = value[label];
    if (!person || typeof person !== 'object' || Array.isArray(person) || !['founder', 'actor', 'other'].includes(person.kind) || typeof person.name !== 'string' || !person.name.trim()) return null;
    const name = person.name.trim();
    const actorId = typeof person.actorId === 'string' ? person.actorId : '';
    if (person.kind === 'founder' && (name !== '我' || actorId)) return null;
    if (person.kind === 'actor' && (!actorIds.has(actorId))) return null;
    if (person.kind === 'other' && actorId) return null;
    speakers[label] = { kind: person.kind, name, actorId };
  }
  return speakers;
}

async function minuteSources(files) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'crewzero-minutes-'));
  try {
    const sources = [];
    for (let index = 0; index < files.length; index++) {
      const file = files[index], tempFile = path.join(temp, String(index + 1).padStart(2, '0') + '-' + file.name);
      fs.writeFileSync(tempFile, file.bytes, { flag: 'wx' });
      const ext = path.extname(file.name).toLowerCase();
      let text = '';
      if (['.pdf', '.docx', '.pptx', '.xlsx'].includes(ext)) {
        const result = await convertInboundText(tempFile);
        if (!result.ok) throw Object.assign(new Error('minutes conversion failed'), { unreadable: file.name });
        text = fs.readFileSync(result.sidecar, 'utf8');
      } else text = file.bytes.toString('utf8');
      sources.push({ name: file.name, bytes: file.bytes, text });
    }
    return sources;
  } finally {
    try { fs.rmSync(temp, { recursive: true, force: true }); } catch { }
  }
}

function writeMinuteSources(id, sources) {
  const dir = sourceDir(DIR, id), records = [];
  fs.mkdirSync(dir, { recursive: true });
  for (let index = 0; index < sources.length; index++) {
    const source = sources[index], storedName = String(index + 1).padStart(2, '0') + '-' + source.name;
    fs.writeFileSync(path.join(dir, storedName), source.bytes, { flag: 'wx' });
    fs.writeFileSync(path.join(dir, storedName + '.md'), source.text, { encoding: 'utf8', flag: 'wx' });
    records.push({ name: source.name, stored: path.posix.join('ledger', 'minutes', id, storedName), text: path.posix.join('ledger', 'minutes', id, storedName + '.md'), chars: source.text.length });
  }
  return records;
}

async function preflightMinutes(body) {
  if (!Array.isArray(body.files) || !body.files.length) return [400, { error: 'invalid', message: '請先加入逐字稿。' }];
  const checked = takeFiles(body.files);
  if (checked.error) return [400, { error: 'invalid', message: checked.error }];
  let sources;
  // 損壞、掃描版或加密的文件轉不到文字：回中文原因，不當作伺服器出錯
  try { sources = await minuteSources(checked.files); }
  catch (error) { if (error && error.unreadable) return [400, { error: 'invalid', message: NAMES.t('minFileUnreadable', { name: error.unreadable }) }]; throw error; }
  const text = sources.map(source => source.text).filter(Boolean).join('\n\n');
  const transcript = detect(text);
  if (!transcript.transcript) return [200, { ok: true, transcript: false }];
  const id = reserveMinutesId(DIR);
  let recordCreated = false, note = '', labels = [];
  try {
    labels = [...transcript.generic, ...transcript.named].map(label => ({ label, samples: samples(text, label, 3) }));
    const records = writeMinuteSources(id, sources);
    createMinutes(DIR, { id, state: 'speakers', title: '', meetingDate: '', sources: records, labels, suggest: { state: 'running', items: {} }, speakers: {}, file: '', hash: '', version: 1, versions: [], inputId: '', error: '' });
    recordCreated = true;
    note = minutesNote(id, 'minutes-speakers');
  } catch (error) {
    if (note) removeMinuteFiles([note]);
    try { fs.rmSync(sourceDir(DIR, id), { recursive: true, force: true }); } catch { }
    if (recordCreated) try { fs.rmSync(path.join(DIR.ledger, 'minutes', id + '.json'), { force: true }); } catch { }
    throw error;
  }
  return [200, { ok: true, transcript: true, id, labels }, true];
}

const minutesFolderBad = () => [400, { error: 'folder', message: NAMES.ui.minFolderBad }];
function readMinutesText(rec) {
  const file = minutesFilePath(ROOT, DIR, rec && rec.file);
  try { return fs.readFileSync(file, 'utf8'); }
  catch (error) { if (error && error.code === 'ENOENT') return null; throw error; }
}
function minutesFileMissing(rec) {
  const file = minutesFilePath(ROOT, DIR, rec && rec.file);
  try { fs.lstatSync(file); return false; }
  catch (error) { if (error && error.code === 'ENOENT') return true; throw error; }
}

function minutesView(id) {
  const rec = readMinutes(DIR, id);
  if (!rec) return [404, { error: 'not found' }];
  let text, hash, markInfo;
  if (rec.state === 'ready' || rec.state === 'submitted') {
    try { text = readMinutesText(rec); }
    catch { return minutesFolderBad(); }
    if (text === null) return [200, { ok: true, id: rec.id, state: rec.state, title: rec.title || '', meetingDate: rec.meetingDate || '', labels: rec.labels || [], suggest: rec.suggest || {}, speakers: rec.speakers || {}, shown: minutesShown(ROOT, DIR, rec.file), error: 'missing', message: NAMES.ui.minMissing }];
    hash = sha256(text);
    if (hash !== rec.hash) patchMinutes(DIR, rec.id, { hash }, { who: 'server', from: rec.state });
    markInfo = minutesMarkInfo(text);
  }
  return [200, { ok: true, id: rec.id, state: rec.state, title: rec.title || '', meetingDate: rec.meetingDate || '', labels: rec.labels || [], suggest: rec.suggest || {}, speakers: rec.speakers || {}, shown: minutesShown(ROOT, DIR, rec.file), ...(text !== undefined ? { text, hash, marks: markInfo } : {}), error: rec.error || '', ...minutesVersions(rec) }];
}
// 版本資料（頁面用）：已交出的各版及其「交給 Zero 的事」；上一版連到該件回饋卡（附件內有當時的會議紀錄）。forInput：只看這件事本身是第幾版
function minutesVersions(rec, forInput = '') {
  const versions = (Array.isArray(rec.versions) ? rec.versions : []).filter(x => x && Number.isInteger(x.v) && /^[\w-]{1,80}$/.test(String(x.inputId || ''))).map(x => ({ v: x.v, at: x.at || '', inputId: x.inputId }));
  const mine = forInput ? versions.find(x => x.inputId === forInput) : null;
  const version = mine ? mine.v : rec.version || 1;
  const prev = versions.filter(x => x.v < version).sort((a, b) => b.v - a.v)[0];
  return { version, versions, inputId: rec.inputId || '', previous: prev ? { v: prev.v, href: '#/feedback/' + prev.inputId } : null };
}
// 回饋卡用：這件「交給 Zero 的事」屬於哪次會議紀錄（找登記檔各版的 inputId）；沒有就回 null
function minutesForInput(inputId) {
  const dir = path.join(DIR.ledger, 'minutes');
  let names = []; try { names = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch { return null; }
  for (const f of names) {
    const rec = readMinutes(DIR, f.slice(0, -5));
    if (rec && (rec.inputId === inputId || (rec.versions || []).some(x => x && x.inputId === inputId))) { const v = minutesVersions(rec, inputId); return { id: rec.id, version: v.version, previous: v.previous }; }
  }
  return null;
}

// 同一份會議紀錄正在交出時（交出要等收件寫好），儲存、整理、修改一律暫不接受，免得交出的是舊稿而新內容被刪
const minutesBusy = new Set();
async function receiveMinutes(body) {
  const id = body && typeof body.id === 'string' ? body.id : '';
  if (id && ['save', 'submit', 'draft', 'revise'].includes(body.action)) {
    if (minutesBusy.has(id)) return [409, { error: 'busy', message: NAMES.ui.minBusy }];
    if (body.action === 'submit') { minutesBusy.add(id); try { return await receiveMinutesOnce(body); } finally { minutesBusy.delete(id); } }
  }
  return receiveMinutesOnce(body);
}
async function receiveMinutesOnce(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [400, { error: 'invalid' }];
  if (body.action === 'preflight') return preflightMinutes(body);
  const id = typeof body.id === 'string' ? body.id : '', rec = readMinutes(DIR, id);
  if (!rec) return [404, { error: 'not found' }];
  if (body.action === 'discard') {
    if (rec.state !== 'speakers') return [409, { error: 'state' }];
    fs.rmSync(path.join(DIR.inbox, id + '-note-minutes-speakers.md'), { force: true });
    fs.rmSync(path.join(DIR.ledger, 'minutes', id + '.json'), { force: true });
    fs.rmSync(sourceDir(DIR, id), { recursive: true, force: true });
    return [200, { ok: true }];
  }
  if (body.action === 'speakers') {
    if (rec.state !== 'speakers') return [409, { error: 'state' }];
    const speakers = checkedMinutesMap(rec, body.map);
    if (!speakers) return [400, { error: 'speakers', message: NAMES.ui.minSpeakersMissing }];
    patchMinutes(DIR, rec.id, { speakers }, { who: 'server', from: 'speakers' });
    return [200, { ok: true }];
  }
  if (body.action === 'draft') {
    let from = rec.state;
    if (rec.state === 'speakers' || rec.state === 'failed') {
      // 整理失敗後按「重試」：講者已齊就可再整理（failed → drafting）
      if (!completeMinutesSpeakers(rec)) return [400, { error: 'speakers', message: NAMES.ui.minSpeakersMissing }];
    } else if (rec.state === 'ready') {
      if (!completeMinutesSpeakers(rec)) return [400, { error: 'speakers', message: NAMES.ui.minSpeakersMissing }];
      try { if (!minutesFileMissing(rec)) return [409, { error: 'state' }]; }
      catch { return minutesFolderBad(); }
    } else return [409, { error: 'state' }];
    if (body.meetingDate != null && body.meetingDate !== '' && !minutesDate(body.meetingDate)) return [400, { error: 'invalid' }];
    const title = cleanTitle(body.title == null ? rec.title : body.title);
    const meetingDate = body.meetingDate == null ? rec.meetingDate || '' : String(body.meetingDate);
    let note = '';
    try {
      note = minutesNote(rec.id, 'minutes-draft');
      patchMinutes(DIR, rec.id, { state: 'drafting', title, meetingDate, error: '' }, { who: 'server', from });
    } catch (error) {
      if (note) removeMinuteFiles([note]);
      throw error;
    }
    return [202, { ok: true }, true];
  }
  if (body.action === 'save') {
    if (rec.state !== 'ready' || typeof body.text !== 'string') return [409, { error: 'state' }];
    if (body.text.length > 60000) return [400, { error: 'too-long', message: NAMES.ui.minTooLong }];
    let before, file;
    try { file = minutesFilePath(ROOT, DIR, rec.file); before = fs.readFileSync(file, 'utf8'); }
    catch (error) { return error && error.code === 'ENOENT' ? [409, { error: 'missing' }] : minutesFolderBad(); }
    if (before === null) return [409, { error: 'missing' }];
    if (sha256(before) !== body.hash) return [409, { error: 'changed', message: NAMES.ui.minChangedLocally }];
    fs.writeFileSync(file, body.text, 'utf8');
    const hash = sha256(body.text);
    patchMinutes(DIR, rec.id, { hash }, { who: 'server', from: 'ready' });
    return [200, { ok: true, hash, marks: minutesMarkInfo(body.text) }];
  }
  if (body.action === 'open') {
    let file;
    try { file = minutesFilePath(ROOT, DIR, rec.file); fs.accessSync(file, fs.constants.R_OK); }
    catch (error) { return error && error.code === 'ENOENT' ? [404, { error: 'not found' }] : minutesFolderBad(); }
    if (process.env.SOS_NO_OPEN) return [200, { ok: true, opened: false }];
    const cmd = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    try { spawn(cmd, [file], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); }
    catch { return [500, { error: 'open' }]; }
    return [200, { ok: true, opened: true }];
  }
  if (body.action === 'submit') {
    if (rec.state !== 'ready') return [409, { error: 'state' }];
    let text;
    try { text = readMinutesText(rec); }
    catch { return minutesFolderBad(); }
    if (text === null) return [409, { error: 'missing' }];
    if (sha256(text) !== body.hash) return [409, { error: 'changed', message: NAMES.ui.minChangedLocally }];
    const labels = unmappedIn(text, minutesNames(rec.speakers));
    if (labels.length) return [400, { error: 'unmapped', message: NAMES.ui.minUnmapped.replace('{labels}', labels.join('、')), labels }];
    if (text.length > 60000) return [400, { error: 'too-long', message: NAMES.ui.minTooLong }];
    const markInfo = minutesMarkInfo(text);
    if ((markInfo.warn || markInfo.fill) && body.acceptMarks !== true) return [409, { error: 'marks', warn: markInfo.warn, fill: markInfo.fill }];
    const files = [];
    try {
      for (const source of rec.sources || []) {
        const stored = path.basename(String(source && source.stored || ''));
        if (!stored || stored !== String(source && source.stored || '').split('/').pop()) throw new Error('missing source');
        files.push({ name: String(source.name || stored), data: fs.readFileSync(path.join(sourceDir(DIR, rec.id), stored)).toString('base64') });
      }
    } catch { return [409, { error: 'missing' }]; }
    const version = Number.isInteger(rec.version) && rec.version > 0 ? rec.version : 1;
    const wasDraft = /（草稿）\.md$/u.test(rec.file || '');
    let final, finalFile, draftFile;
    try {
      final = wasDraft ? fileNameFor({ date: rec.meetingDate, title: rec.title, draft: false }, name => fs.existsSync(minutesFilePath(ROOT, DIR, name, { create: true }))) : rec.file;
      if (!final || final !== path.basename(final)) return [409, { error: 'missing' }];
      finalFile = minutesFilePath(ROOT, DIR, final, { create: wasDraft });
      if (wasDraft) draftFile = minutesFilePath(ROOT, DIR, rec.file);
    } catch { return minutesFolderBad(); }
    const created = [];
    try {
      if (wasDraft) {
        fs.writeFileSync(finalFile, text, { encoding: 'utf8', flag: 'wx' });
        created.push(finalFile);
      }
      const versionFile = path.join(sourceDir(DIR, rec.id), 'v' + version + '.md');
      fs.writeFileSync(versionFile, text, { encoding: 'utf8', flag: 'wx' });
      created.push(versionFile);
      files.push({ name: '會議紀錄.md', data: Buffer.from(text, 'utf8').toString('base64') });
      const date = rec.meetingDate || localIso().slice(0, 10);
      const summary = '會議紀錄：' + (rec.title || '會議紀錄') + '\n' + formatMap(minutesNames(rec.speakers)) + (rec.meetingDate ? '' : '\n日期待定');
      const result = await receiveWork({ type: 'event', text: summary, date, files }, { channel: 'minutes', minutes: { id: rec.id, version, revisionOf: wasDraft ? '' : rec.inputId || '' }, dateAssumed: !rec.meetingDate });
      if (!result.ok) { removeMinuteFiles(created); return [400, result]; }
      // 刪草稿前再核對一次：交出期間如有人在本機改過草稿，保留草稿檔，不刪走新內容
      if (wasDraft) { let now = null; try { now = fs.readFileSync(draftFile, 'utf8'); } catch { } if (now === text) fs.unlinkSync(draftFile); }
      const inputId = 'in-' + result.id;
      const versions = [...(Array.isArray(rec.versions) ? rec.versions : []), { v: version, file: path.posix.join('ledger', 'minutes', rec.id, 'v' + version + '.md'), at: localIso(), inputId }];
      patchMinutes(DIR, rec.id, { state: 'submitted', file: final, hash: sha256(text), inputId, versions }, { who: 'server', from: 'ready' });
      return [202, { ok: true, inputId }, true];
    } catch (error) {
      removeMinuteFiles(created);
      throw error;
    }
  }
  if (body.action === 'revise') {
    if (rec.state !== 'submitted') return [409, { error: 'state' }];
    // 定稿檔已被移走或刪除：先由最後交出的版本（ledger/minutes/<mid>/vN.md）還原，再開始修改，保留你之前改好的內容
    let finalFile;
    try { finalFile = minutesFilePath(ROOT, DIR, rec.file, { create: true }); } catch { return minutesFolderBad(); }
    if (!fs.existsSync(finalFile)) {
      const last = (Array.isArray(rec.versions) ? rec.versions : []).filter(x => x && Number.isInteger(x.v)).sort((a, b) => b.v - a.v)[0];
      const saved = last ? path.join(sourceDir(DIR, rec.id), 'v' + last.v + '.md') : '';
      if (!saved || !fs.existsSync(saved)) return [409, { error: 'missing', message: NAMES.ui.minMissing }];
      const text = fs.readFileSync(saved, 'utf8');
      fs.writeFileSync(finalFile, text, { encoding: 'utf8', flag: 'wx' });
      patchMinutes(DIR, rec.id, { hash: sha256(text) }, { who: 'server', from: 'submitted' });
    }
    patchMinutes(DIR, rec.id, { state: 'ready', version: (Number.isInteger(rec.version) ? rec.version : 1) + 1 }, { who: 'server', from: 'submitted' });
    return [200, { ok: true }];
  }
  return [400, { error: 'invalid' }];
}
// 重新讀取一件已收輸入中的 Google 連結：取回新快照存進同一封存資料夾（舊快照保留），再把「換用新快照」交給外殼寫入帳本（伺服器不直接寫帳本）。
// 只限已配對頁面（呼叫處已驗通行證）；每條連結每分鐘一次；失敗時不留任何新檔、不排任何帳本改動（舊快照與讀取日期不變）；不自動重做 AI 工作。
const rereadAt = new Map(), REREAD_DIR = path.join(DIR.ledger, 'rereads');
async function rereadInput(body) {
  const id = String(body && body.id || ''), n = Number(body && body.n);
  if (!/^[\w-]{1,80}$/.test(id) || !Number.isInteger(n) || n < 0 || n > 60) return [400, { error: 'invalid', message: NAMES.ui.rereadFailed }];
  const state = readJSON(path.join(DIR.ledger, 'state.json'), null) || {};
  const input = (state.inputs || []).find(i => i && i.id === id);
  const info = input && Array.isArray(input.files) && input.files[n] ? (input.fileInfo || []).find(x => x && x.file === input.files[n] && x.url) : null;
  if (!info || !parseGoogleLink(info.url)) return [404, { error: 'not found', message: NAMES.ui.rereadFailed }];
  const key = id + ':' + n;
  if (Date.now() - (rereadAt.get(key) || 0) < 60000) return [429, { error: 'rate', message: NAMES.ui.rereadBusy }];
  rereadAt.set(key, Date.now());
  const abs = path.resolve(DIR.data, info.file), dir = path.dirname(abs);
  let inside = false;
  try { const root = fs.realpathSync(DIR.archive); const real = fs.realpathSync(dir); inside = real === root || real.startsWith(root + path.sep); } catch { }
  if (!inside || !fs.existsSync(abs)) return [404, { error: 'not found', message: NAMES.ui.rereadFailed }];
  const base = path.basename(abs, path.extname(abs)).replace(/-r\d{8}-\d{6}$/, '');
  const r = await rereadLink({ url: info.url, dir, baseName: base, fetchImpl: FETCH_IMPL });
  if (!r.ok) return [422, { error: 'reread', reason: r.reason, message: NAMES.ui.rereadFailed }];
  const rel = f => path.relative(DIR.data, path.join(dir, f)).replace(/\\/g, '/');
  const fresh = { file: rel(r.fresh.file), ...(r.fresh.text ? { text: rel(r.fresh.text) } : {}), readOn: r.fresh.readOn };
  try {
    fs.mkdirSync(REREAD_DIR, { recursive: true });
    // 嚴重缺陷 R1-19：外殼只讀 .json；先寫 .part，寫好才改名，外殼不會讀到半寫的單據
    const slip = path.join(REREAD_DIR, `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`);
    fs.writeFileSync(slip + '.part', JSON.stringify({ inputId: id, n, fresh }), { flag: 'wx' });
    fs.renameSync(slip + '.part', slip + '.json');
  } catch { for (const p of r.created) try { fs.unlinkSync(p); } catch { } return [500, { error: 'reread', message: NAMES.ui.rereadFailed }]; }
  schedule(200);
  return [202, { ok: true, readOn: fresh.readOn, message: NAMES.ui.rereadOk }];
}

/* ---------- 情景演練：AI 扮對方（原型試行：伺服器開已認證嘅 AI 工具，冇工具、冇寫檔權） ---------- */
function chatHost() { const c = certified(ROOT, DIR.ledger); return c.host && c.host.chat ? c.host : null; }
function preparingPractice() { return fs.readdirSync(DIR.inbox).filter(f => isInboxNoteOf(f, 'practice-prep')).length + (readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }).runs.some(r => r.kind === 'note' && r.noteType === 'practice-prep' && r.state === 'running') ? 1 : 0); }
const busySessions = new Set();
async function practiceAction(body) {
  // R-1 ⑥（2026-12-03，需求 G05 第一版收起）：情景演練開始、講一句、完結、復原一律拒收（每句會開 AI）；GET /api/practice（你要親身做的事）照留
  if (PRACTICE_RETIRED) return [410, { error: 'retired', message: NAMES.ui.practiceRetired }];
  const host = chatHost();
  if (body.action === 'start') {
    const sc = loadScenario(DIR, body.scenarioId);
    if (!sc) return [404, { error: 'not found', message: '找不到此場景。' }];
    if (!host) return [409, { error: 'ai', message: 'AI 工具尚未設定，練習需要 Zero 扮演對方。' }];
    const edits = body.edits && typeof body.edits === 'object' ? body.edits : {};
    return [200, { ok: true, session: startSession(DIR, host, sc, body.level, edits) }];
  }
  const s = loadSession(DIR, body.sessionId);
  if (!s) return [404, { error: 'not found', message: '找不到此次練習，可能是舊分頁。' }];
  const sc = loadScenario(DIR, s.scenarioId);
  if (!sc) return [404, { error: 'not found', message: '找不到此場景。' }];
  if (busySessions.has(s.id)) return [409, { error: 'busy', message: '對方仍在思考，請稍候。' }];
  busySessions.add(s.id);
  let keep = null;
  try {
    if (body.action === 'undo') { const r = practiceUndo(DIR, s); return r.error ? [400, { error: 'invalid', message: r.error }] : [200, { ok: true, session: r.session }]; }
    if (!host) return [409, { error: 'ai', message: 'AI 工具尚未設定，練習需要 Zero 扮演對方。' }];
    // 對方講完就回覆；建議講法補完先解鎖（期間再送會叫你等）
    if (body.action === 'say') { const r = await practiceSay(DIR, host, s, sc, typeof body.text === 'string' ? body.text : ''); if (r.error) return [502, { error: 'reply', message: r.error }]; keep = r.done; return [200, { ok: true, session: r.session }]; }
    if (body.action === 'end') { const r = await practiceFinish(DIR, host, s, sc); return [200, { ok: true, session: r.session }]; }
    return [400, { error: 'invalid' }];
  } finally { if (keep) keep.finally(() => busySessions.delete(s.id)); else busySessions.delete(s.id); }
}
process.on('exit', () => practiceStop());

/* ---------- HTTP ---------- */
// J8（需求 L08）：「給意見」由頁面以表單內容送去外部表單，只有頁面回應放行這一個網址；其他回應一律不准提交到任何地方。提交的限制只寫在這裏，頁面檔的 meta 不另寫（兩份會同時生效，較嚴的一份會擋下送出）
const FEEDBACK_FORM = NAMES.feedback.response;
// J8（需求 L05）：手機通行證打開的頁面由伺服器標明 on-phone，頁面照此收起只可在電腦上做的按鈕（樣式在 desk.js 一處列明）
// 頁殼在 <html> 加類名：手機通行證加 on-phone；CZ_NO_WELCOME=1（測試世界）加 no-intro，生意大腦首次介紹不出（需求 P09）
// 另標明叫法所用的工具 data-cz-tool（不用 data-tool：歡迎頁以 [data-tool] 選取元素改寫文字）（需求 P18）：未配對的瀏覽器讀不到 /api/status，名稱表載入時即照它寫指令叫法；值只會是 TOOL_IDS 之一
const pageShell = (res, file, pass) => { const raw = fs.readFileSync(file, 'utf8'), cls = [pass && pass.kind === 'phone' ? 'on-phone' : '', process.env.CZ_NO_WELCOME === '1' ? 'no-intro' : ''].filter(Boolean).join(' '), html = raw.replace('<html ', '<html data-cz-tool="' + currentTool(DIR.ledger) + '" ' + (cls ? 'class="' + cls + '" ' : '')); return send(res, 200, html, TYPES['.html'], FEEDBACK_FORM); };
// J8（需求 L05）：手機通行證可送的操作只在這裏列明；未列明的（包括日後新增的入口）一律拒絕。
// 答案內夾帶的權限、經營節奏另由 changesLocalOnly 擋；開局、預填、紅藍對打等與「交給 Zero」同一入口的其他種類不准。
const PHONE_NOTE_TYPES = [undefined, 'event', 'order', 'help'];
const PHONE_POST = { '/api/submit': b => b.kind === 'ask-answer', '/api/intake': b => b.kind === 'note' && PHONE_NOTE_TYPES.includes(b.type), '/api/celebrations/seen': () => true };
// K-16：各寫入口讀不到操作紀錄主檔時都不寫入、回「正在記錄另一項操作」；主檔其實是內容損壞時（唯一判斷處）改回壞檔一句，並叫外殼另存
function opsBrokenReply(body) {
  if (!body || typeof body !== 'object' || Buffer.isBuffer(body) || body.message !== NAMES.ui.founderOpBusy) return body;
  if (readListResult(FOUNDER_OPS, { tries: 1 }).state !== 'broken') return body;
  schedule(200);
  return { ...body, message: NAMES.ui.founderOpsBroken };
}
function send(res, code, body, type = 'application/json; charset=utf-8', formAction = "'none'") {
  body = opsBrokenReply(body);
  res.writeHead(code, {
    'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action ${formAction}; frame-ancestors 'none'`
  });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const okHost = h => h === `127.0.0.1:${PORT}` || h === `localhost:${PORT}` || !!phoneMode && h === `${phoneMode.address}:${PORT}`;
const loopbackOrigin = o => o === `http://127.0.0.1:${PORT}` || o === `http://localhost:${PORT}`;
const okOrigin = o => loopbackOrigin(o) || !!phoneMode && o === `http://${phoneMode.address}:${PORT}`;
function readBody(req, max, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let size = 0, done = false; const chunks = [];
    const finish = (error, value) => { if (done) return; done = true; clearTimeout(timer); error ? reject(error) : resolve(value); };
    let timer;
    const idle = () => { clearTimeout(timer); timer = setTimeout(() => { try { req.destroy(); } catch { } finish(new Error('body timeout')); }, timeoutMs); };
    idle();
    // 超過上限：唔再收，但唔即刻斷線（斷咗頁面就收唔到「內容太多」嘅原因，只會以為連唔到）；餘下資料照讀照丟
    req.on('data', c => { idle(); size += c.length; if (size > max) { chunks.length = 0; finish(new Error('too large')); if (size > max + 8 * 1024 * 1024) { try { req.destroy(); } catch { } } } else if (!done) chunks.push(c); });
    req.on('end', () => finish(null, Buffer.concat(chunks).toString('utf8')));
    req.on('aborted', () => finish(new Error('request aborted')));
    req.on('error', e => finish(e));
  });
}
function collectLocalOnlyFields(value, out = new Map()) {
  if (!value || typeof value !== 'object') return out;
  if (typeof value.id === 'string' && ['G7', 'G8'].includes(String(value.plan || ''))) out.set(value.id, { plan: value.plan, value: value.value });
  for (const item of Array.isArray(value) ? value : Object.values(value)) collectLocalOnlyFields(item, out);
  return out;
}
function changesLocalOnly(body, reply) {
  const machine = reply.machine;
  if (body.kind === 'proofread') {
    const page = readJSON(path.join(DIR.company, 'page.json'), null);
    const fields = collectLocalOnlyFields(page);
    return (Array.isArray(machine.edits) ? machine.edits : []).some(edit => {
      const field = fields.get(String(edit && edit.id || ''));
      return !!field && String(edit.value ?? '') !== String(field.value ?? '');
    });
  }
  if (body.kind === 'ask-answer') {
    const pack = loadPack(DIR, body.ref);
    const qs = new Map((pack?.questions || []).map(q => [q.id, q]));
    return (Array.isArray(machine.answers) ? machine.answers : []).some(answer => {
      const q = qs.get(answer && answer.id);
      if (!q) return false;
      const sensitive = collectLocalOnlyFields(q).size > 0 || /^(permissions|rhythm)$/i.test(String(q.id || ''));
      return sensitive && JSON.stringify(answer.value) !== JSON.stringify(q.value);
    });
  }
  return false;
}
function currentPhonePass(req, gate) {
  if (!gate || !phoneMode || phoneMode.generation !== gate.generation) return false;
  const found = passFromCookie(req);
  return !!found && found.hash === gate.hash && found.p.kind === 'phone' && found.p.state === 'paired';
}
// 客戶端不得決定回覆來源：只處理標頭區，保留正文內的同名文字。
function serverVia(text, via) {
  const lines = String(text || '').split(/\r?\n/);
  let end = lines.findIndex(line => !line.trim());
  if (end < 0) end = lines.length;
  const header = lines.slice(0, end).filter(line => !/^via\s*:/i.test(line));
  const kind = header.findIndex(line => /^kind\s*:/i.test(line));
  header.splice(kind >= 0 ? kind + 1 : 0, 0, 'via: ' + via);
  return header.concat(lines.slice(end)).join('\n');
}
function helpInFlight(status = readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] })) {
  // 嚴重缺陷 K2-08：每項帶出求助的題目（qid；舊求助沒有 qid 時帶題目原句 ask），頁面逐題恢復，不再整份問卷每題都顯示同一份解釋的進度
  const found = [], add = (packId, ref, noteId, qid, ask) => {
    const pack = /^[\w-]{1,80}$/.test(String(packId || '')) ? String(packId) : '';
    const runRef = /^[\w-]{1,80}$/.test(String(ref || '')) ? String(ref) : '';
    const q = /^[\w-]{1,80}$/.test(String(qid || '')) ? String(qid) : '', a = typeof ask === 'string' ? ask.slice(0, 300) : '';
    if ((pack || runRef) && !found.some(x => x.packId === pack && x.ref === runRef && x.qid === q && x.ask === a)) found.push({ packId: pack, ref: runRef, noteId: String(noteId || ''), qid: q, ask: a });
  };
  for (const file of fs.readdirSync(DIR.inbox).filter(f => isInboxNoteOf(f, 'help'))) {
    try {
      const parsed = parseFounderReply(fs.readFileSync(path.join(DIR.inbox, file), 'utf8'));
      const context = (parsed.machine || {}).context || {};
      add(context.packId, context.runRef, file.replace(/-note-help\.md$/, ''), context.qid, context.ask);
    } catch { }
  }
  for (const run of (status.runs || [])) if (run && run.kind === 'note' && run.noteType === 'help' && ['running', 'waiting'].includes(run.state)) add(run.helpForPackId, run.helpForRunRef, run.ref, run.helpForQid, run.helpForAsk);
  return found;
}

const CELEBRATIONS_SEEN = path.join(DIR.ledger, 'celebrations-seen.json');
function celebrationState() {
  const entries = ((readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).celebrations || {}).entries || [];
  const seen = new Set((readJSON(CELEBRATIONS_SEEN, {}) || {}).seen || []);
  return { entries, seen };
}
function claimCelebration(id) {
  const { entries, seen } = celebrationState();
  if (typeof id !== 'string' || !entries.some(entry => entry.id === id)) return [400, { error: 'invalid' }];
  if (seen.has(id)) return [200, { ok: true, claimed: false }];
  seen.add(id);
  writeJSON(CELEBRATIONS_SEEN, { seen: [...seen] });
  return [200, { ok: true, claimed: true }];
}
// J9：作答後這份答案去到哪一步，只看證據：有工作＝那件工作；答案仍在排隊；兩樣都沒有＝找不到紀錄（不再一直寫處理中）
function trackReply(name) {
  const run = (readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }).runs || []).find(r => r && (r.replyFiles || []).includes(name)) || null;
  const q = workQueue(DIR);
  return { state: run ? run.state : q.files.includes(name) ? 'queued' : 'unknown', run, retryQueued: !!run && q.runIds.includes(run.id) };
}
function statusPayload() {
  const st = readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] });
  const todo = pendingTodo(DIR);
  const work = workStatus(DIR, { outerAlive: shellAlive(), pending: pendingFiles(), status: st });
  const failedByRef = (st.runs || []).filter(r => r && r.state === 'failed' && r.ref).reduce((all, r) => ({ ...all, [r.ref]: (all[r.ref] || 0) + 1 }), {});
  const runs = (st.runs || []).slice(0, 5).map(r => r && r.state === 'failed' && r.ref && failedByRef[r.ref] >= 2 ? { ...r, repeatFailed: true } : r);
  // 最近一次公司概覽工作（kind 為 proofread）已跌出最近五項時另外附上：校對頁靠它認得出「送出後頁面關閉、之後才套用失敗」的那一份回覆。
  // 不帶 result（只為認出回覆檔與失敗步，避免每次輪詢都傳大段內容）；status.json 只保留 20 項工作，超過就沒有
  const lastOverview = (st.runs || []).find(r => r && r.kind === 'proofread');
  const lastOverviewRun = lastOverview && !runs.some(r => r && r.id === lastOverview.id) ? (({ result, ...rest }) => rest)(lastOverview) : null;
  return {
    ok: true, version: SERVER_VERSION, root: ROOT_ID, ledger: ledgerHealth(DIR.ledger), sim: simInfo(), sample: (readJSON(path.join(DIR.ledger, 'state.json'), null) || {}).demo === true, today: localIso().slice(0, 10), instance: INSTANCE, pid: process.pid, celebrations: (() => { const { entries, seen } = celebrationState(); return entries.filter(e => !seen.has(e.id)).slice(-5).reverse(); })(), ai: (() => { const c = certInfo(); return { name: c ? c.label : 'AI 工具', ready: !!c }; })(), busy: !!child,
    features: { changeList: true, whatNext: true }, tool: currentTool(DIR.ledger), cert: certInfo(), aiStale: certStale(), certify: (() => { const c = certifyState(); return c ? { state: c.state } : null; })(), pending: pendingFiles(), runs, lastOverviewRun, work, openAsks: todo.filter(t => t.kind === 'ask').length, pendingCount: pendingSummary(DIR).pendingCount, company: { ...companyStatus(), confirmedSnapshot: confirmedSnapshotNow() }, helpInFlight: helpInFlight(st), intake: (() => { const r = st.runs.find(r => r.kind === 'intake'); const f = fs.readdirSync(DIR.inbox).filter(isInboxIntake).sort().at(-1); if (f && (!r || f.slice(0, -10) > r.ref)) return { id: f.slice(0, -10), state: 'pending', runId: null }; return r ? { id: r.ref, state: r.state, runId: r.id } : null; })()
  };
}
// 公司標誌（創辦人喺頁頭自己上載）：只收 PNG、JPG、WebP，1MB 以內，按檔頭認格式（唔信檔名或者頁面講嘅類型；SVG 一律唔收）。
// 存喺 data/company/logo.<格式>：先寫暫存檔再改名，之後刪走其他格式嘅舊標誌。移除就三個格式都刪。
const LOGO_MAX = 1024 * 1024;
const logoKind = b => b.length >= 12 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG' ? 'png'
  : b.length >= 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpg'
  : b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
function saveLogo(body) {
  const drop = keep => { for (const e of LOGO_EXTS) if (e !== keep) fs.rmSync(path.join(DIR.company, 'logo.' + e), { force: true }); };
  if (body.action === 'remove') { drop(null); say('公司標誌已移除'); return [200, { ok: true, logo: 0 }]; }
  if (body.action !== 'set' || typeof body.data !== 'string' || !B64.test(body.data)) return [400, { error: 'invalid', message: NAMES.ui.logoBad }];
  const bytes = Buffer.from(body.data, 'base64'), ext = logoKind(bytes);
  if (bytes.length > LOGO_MAX) return [400, { error: 'large', message: NAMES.ui.logoLarge }];
  if (!ext) return [400, { error: 'type', message: NAMES.ui.logoBad }];
  fs.mkdirSync(DIR.company, { recursive: true });
  const tmp = path.join(DIR.company, `.logo-${process.pid}.tmp`);
  fs.writeFileSync(tmp, bytes); fs.renameSync(tmp, path.join(DIR.company, 'logo.' + ext));
  drop(ext); say(`公司標誌已更換（${ext.toUpperCase()}，${Math.ceil(bytes.length / 1024)}KB）`);
  return [200, { ok: true, logo: companyLogo(DIR).v }];
}
// 校對頁用：目前這一頁已確認的內容（值、次序、類別、摘要）；只放在受通行證保護的 /api/status，不放進其他入口用的 companyStatus()
function confirmedSnapshotNow() {
  return confirmedSnapshot(readJSON(path.join(DIR.ledger, 'confirmed.json'), null), readJSON(path.join(DIR.company, 'page.json'), null));
}
function companyStatus() {
  const c = readJSON(path.join(DIR.ledger, 'confirmed.json'), null);
  const page = readJSON(path.join(DIR.company, 'page.json'), null), co = page?.company || {};
  const biz = readJSON(path.join(DIR.company, 'biz.json'), null);
  const snapshot = readFounderOpsSnapshot(DIR), effective = applyFounderOps(snapshot.state, snapshot.pending);
  const { entries, seen } = celebrationState();
  return { name: co.name || '', initials: co.initials || '', logo: (companyLogo(DIR) || {}).v || 0, oneLiner: oneLinerOf(page, effective), ready: !!page, pageId: page?.page?.id || '', confirmed: !!c, confirmedPageId: c?.pageId || '', confirmedDigest: c ? confirmedDigest(c, page) : '', confirmedAt: c ? c.confirmedAt : null, firstConfirmedAt: c ? (c.firstConfirmedAt || c.confirmedAt) : null, firstFlagSeen: entries.some(e => e.level === 'top' && seen.has(e.id)),
    ...(biz && BIZ_TYPES[biz.type] ? { bizType: biz.type } : {}) };
}
const isDay = value => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
};
function founderOpsLockCanRecover() {
  try {
    const age = Date.now() - fs.statSync(FOUNDER_OPS_LOCK).mtimeMs;
    const pid = Number(String(fs.readFileSync(FOUNDER_OPS_LOCK, 'utf8')).trim());
    let ownerGone = false;
    if (Number.isInteger(pid) && pid > 0) {
      try { process.kill(pid, 0); } catch (error) { ownerGone = !!(error && error.code === 'ESRCH'); }
    }
    return ownerGone || age > 60000;
  } catch { return false; }
}
function withFounderOpsLock(fn) {
  const until = Date.now() + 2000;
  let recovered = false;
  for (;;) {
    try { fs.writeFileSync(FOUNDER_OPS_LOCK, String(process.pid), { flag: 'wx' }); break; }
    catch {
      if (!recovered && founderOpsLockCanRecover()) {
        recovered = true;
        try { fs.rmSync(FOUNDER_OPS_LOCK, { force: true }); } catch { }
        continue;
      }
      if (Date.now() >= until) return null;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 12);
    }
  }
  try { return fn(); } finally { fs.rmSync(FOUNDER_OPS_LOCK, { force: true }); }
}
function reopenFactQuestion(body) {
  const result = founderOp({ op: 'questionReopen', target: body?.packId, value: { qid: body?.qId } });
  return result.ok ? { ok: true, message: NAMES.ui.factReopened } : result;
}
function appendFounderOp(op) {
  return withFounderOpsLock(() => {
    const list = readListStrict(FOUNDER_OPS); if (!list) return false; // 讀不到就回忙碌，不蓋掉未合併的更正
    list.push(op);
    writeJSON(FOUNDER_OPS, list);
    return true;
  });
}
function appendFounderOps(ops) {
  return withFounderOpsLock(() => {
    const list = readListStrict(FOUNDER_OPS); if (!list) return false;
    list.push(...ops); writeJSON(FOUNDER_OPS, list); return true;
  });
}
function canvasAction(body) {
  const invalid = () => ({ ok: false, error: 'invalid', message: NAMES.ui.errGeneric });
  if (!body || typeof body !== 'object') return invalid();
  if (body.action === 'edit') {
    const cell = String(body.cell || ''), text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!/^(partners|activities|resources|value|relationship|channel|customer|cost|revenue|customer\.(problem|alternatives))$/.test(cell) || !text || text.length > 300 || !Number.isInteger(body.forRev)) return invalid();
    const result = withFounderOpsLock(() => {
      if (!overviewCurrent()) return { ok: false, error: 'stale', message: NAMES.ui.err_invalid };
      const canvas = readCanvas(DIR, { proto: ROOT });
      if (!canvas.view || canvas.view.rev !== body.forRev) return { ok: false, error: 'stale', message: NAMES.ui.err_invalid };
      const list = readListStrict(FOUNDER_OPS); if (!list) return null;
      list.push(founderOperation('canvasEdit', cell, { text, forRev: body.forRev, pageId: canvas.pageId }));
      writeJSON(FOUNDER_OPS, list);
      return { ok: true };
    });
    return result || { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  if (body.action === 'suggestion') {
    const id = String(body.id || ''), choice = body.choice, text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!/^[\w-]{1,80}$/.test(id) || !['adopt', 'reject', 'edit'].includes(choice) || (choice === 'edit' && (!text || text.length > 300))) return invalid();
    const result = withFounderOpsLock(() => {
      if (!overviewCurrent()) return { ok: false, error: 'stale', message: NAMES.ui.err_invalid };
      const list = readListStrict(FOUNDER_OPS); if (!list) return null;
      list.push(founderOperation('canvasSugAnswer', id, { action: choice, text, pageId: String((readJSON(path.join(DIR.ledger, 'confirmed.json'), null) || {}).pageId || '') }));
      writeJSON(FOUNDER_OPS, list);
      return { ok: true };
    });
    return result || { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  return invalid();
}
const opId = () => newOpId();
const founderOperation = (op, target, value = {}) => ({ id: opId(), at: localIso(), op, target, value });
const moneyInvalid = () => ({ ok: false, error: 'invalid', message: NAMES.ui.mnyErrInvalid });
const moneyImportInvalid = () => ({ ok: false, error: 'invalid', message: NAMES.ui.mnyErrImportRecord || NAMES.ui.mnyErrInvalid });
const extInvalid = reason => ({ ok: false, error: 'invalid', message: String(NAMES.ui.extErrInvalid || '').replace('{reason}', reason || '') });
const moneyBatchId = () => newMoneyId().replace(/^mn-/, 'mb-');
function atomicReplace(file, value, { create = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (create && fs.existsSync(file)) throw new Error('exists');
  const temp = `${file}.${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), { flag: 'wx' });
    for (let i = 0; ; i++) {
      try { fs.renameSync(temp, file); return; }
      catch (error) { if (i >= 40 || !['EPERM', 'EBUSY', 'EACCES'].includes(error?.code)) throw error; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); }
    }
  } finally { try { if (fs.existsSync(temp)) fs.rmSync(temp, { force: true }); } catch { } }
}
const retryableFileError = error => ['EPERM', 'EBUSY', 'EACCES'].includes(error?.code);
function moneyAttachments(id, list) {
  if (!Array.isArray(list) || list.length > 3) return { error: NAMES.ui.mnyErrInvalid };
  const got = takeFiles(list); if (got.error) return { error: got.error };
  const total = got.files.reduce((sum, item) => sum + item.bytes.length, 0);
  if (total > TOTAL_FILE_MAX_BYTES) return { error: NAMES.ui.mnyErrInvalid };
  const folder = path.join(moneyPaths(DIR).evidence, id), created = [];
  try {
    fs.mkdirSync(folder, { recursive: true });
    for (const item of got.files) {
      const name = cleanFileName(item.name), file = path.join(folder, name);
      fs.writeFileSync(file, item.bytes, { flag: 'wx' }); created.push(file);
    }
    return { files: got.files.map(item => cleanFileName(item.name)), created };
  } catch (error) { for (const file of created) try { fs.rmSync(file, { force: true }); } catch { } return { error: NAMES.ui.mnyErrInvalid }; }
}
function newMoneyActor(name, kind, source) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  const state = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}, actors = state.company?.actors || [];
  if (!trimmed || trimmed.length > NAME_MAX || hasContactInfo(trimmed) || !['customer', 'partner'].includes(kind) || duplicateActor(actors, trimmed)) return null;
  const id = /^mn-\d{4}-\d{2}-\d{2}-\d{6}-\d{3}$/.test(String(source)) ? `pc-m-${source}` : `pc-m-${crypto.createHash('sha256').update(String(source)).digest('hex').slice(0, 10)}`;
  return { id, name: trimmed, kind };
}
function moneyRecord(body, { source = 'quick', id = newMoneyId() } = {}) {
  const dir = body?.dir, current = readMoney(DIR), currency = String(body?.currency || current.mainCurrency || '').trim().toUpperCase(), amount = toCents(body?.amount, currency);
  const record = { id, dir, amountCents: amount, currency, date: String(body?.date || ''), counterpartId: typeof body?.counterpartId === 'string' ? body.counterpartId : '', payer: typeof body?.payer === 'string' ? body.payer.trim() : '', payerKey: '', category: body?.category,
    what: typeof body?.what === 'string' ? body.what.trim() : '', refund: false, evidence: [], source, importBatch: '', importKey: '', confirmedAt: localIso(), confirmedBy: 'founder', status: 'confirmed', voidedAt: '', voidReason: '', replaces: '' };
  record.payerKey = payerKeyOf(record.payer); return record;
}
function toBalanceCents(value, currency = '') {
  if (value === 0) return 0;
  if (typeof value !== 'string') return toCents(value);
  if (prefixCurrencyOf(value) && currency && prefixCurrencyOf(value) !== currency) return null;   // 嚴重缺陷 G1-15：字頭與帳本幣別不同
  const text = value.trim().replace(/^(?:HK\$|US\$|NT\$|RMB\s*|[A-Z]{3}\s*)/i, '').replace(/,/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, decimal = ''] = text.split('.'), cents = Number(whole) * 100 + Number((decimal + '00').slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}
function writePendingMoney(record) {
  const file = path.join(moneyPaths(DIR).pending, `${record.id}.json`);
  try { atomicReplace(file, record, { create: true }); return { ok: true, file, created: true }; }
  catch (error) { return error?.message === 'exists' ? { ok: true, file, created: false } : { ok: false }; }
}
function importSummary(rows, mainCurrency) {
  return importSummaryOf({ rows }, mainCurrency);
}
function parsedImportRows(parsed, map, kind) {
  const source = draftsFrom(parsed.rows, map, { mainCurrency: readMoney(DIR).mainCurrency || 'HKD', kind });
  const classified = classifyImportRows(source.map(item => item.draft), readMoney(DIR).records, { mapId: mapIdFor(parsed.headers) });
  return classified.map((item, index) => ({ ...item, line: source[index].line }));
}
function validImportMap(raw, headers) {
  if (!plain(raw) || !plain(raw.fields) || !Array.isArray(headers)) return null;
  const allowed = new Set(headers), fields = {};
  for (const key of ['date', 'amount', 'currency', 'payer', 'what', 'orderNo', 'status', 'fee']) {
    const value = typeof raw.fields[key] === 'string' ? raw.fields[key] : '';
    if (value && !allowed.has(value)) return null;
    fields[key] = value;
  }
  const dirMode = raw.dirMode;
  const fixedDir = typeof raw.fixedDir === 'string' ? raw.fixedDir : '';
  const inCol = typeof raw.inCol === 'string' ? raw.inCol : '';
  const outCol = typeof raw.outCol === 'string' ? raw.outCol : '';
  if (![inCol, outCol].every(value => !value || allowed.has(value))) return null;
  if (!fields.date || (!fields.amount && !inCol && !outCol)) return null;
  if (!['sign', 'twoCols', 'fixed'].includes(dirMode) || (dirMode === 'fixed' && !['in', 'out'].includes(fixedDir))) return null;
  return { fields, dirMode, fixedDir, inCol, outCol };
}
function extTemplateList() {
  return ['orders', 'bookings', 'stock'].map(id => {
    const item = readJSON(path.join(ROOT, 'fixtures', 'ext-templates', `${id}.json`), null), decl = item?.decl || {};
    return { id, name: String(decl.name || ''), about: String(decl.about || '') };
  }).filter(item => item.name);
}
function receiveMoney(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return moneyInvalid();
  const action = body.action, paths = moneyPaths(DIR), current = readMoney(DIR);
  if (action === 'add') {
    const record = moneyRecord(body), addKind = body.addToList?.kind;
    // J6 單元 C（SYN-G4-4）：出錯寫明哪一欄
    const checked = validateRecord(record);
    if (!checked.ok) {
      const labels = { amount: NAMES.ui.mnyFieldAmount, currency: NAMES.ui.mnyFieldCurrency, date: NAMES.ui.mnyFieldDate, category: NAMES.ui.mnyFieldCategory, payer: NAMES.ui.mnyFieldWho, what: NAMES.ui.mnyFieldWhat };
      const named = (checked.fields || []).map(field => labels[field]).filter(Boolean);
      return named.length ? { ok: false, error: 'invalid', message: NAMES.ui.mnyErrFields.replace('{fields}', named.join('」「')), fields: checked.fields } : moneyInvalid();
    }
    if (addKind && record.counterpartId) return { ok: false, error: 'invalid', message: NAMES.ui.mnyErrContactBoth };
    if (record.counterpartId && !(readJSON(path.join(DIR.ledger, 'state.json'), {})?.company?.actors || []).some(actor => actor?.id === record.counterpartId)) return { ok: false, error: 'invalid', message: NAMES.ui.mnyErrContactGone };
    if (addKind != null && !['customer', 'partner'].includes(addKind)) return moneyInvalid();
    const actor = addKind ? newMoneyActor(record.payer, addKind, record.id) : null; if (addKind && !actor) return moneyInvalid();
    if (actor) record.counterpartId = actor.id;
    const dup = duplicateHints(record, dupPool(DIR));
    if (dup.length && body.allowDup !== true) return { ok: false, error: 'dup', dup };
    const files = moneyAttachments(record.id, Array.isArray(body.files) ? body.files : []); if (files.error) return { ok: false, error: 'invalid', message: files.error };
    record.evidence = files.files.map(file => ({ store: 'money', file }));
    const pending = writePendingMoney(record); if (!pending.ok) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    const ops = [...(actor ? [founderOperation('actorAdd', actor.id, { name: actor.name, kind: actor.kind })] : []), ...(actor ? [founderOperation('moneyLink', record.payerKey, { counterpartId: actor.id })] : []), founderOperation('moneyAdd', record.id)];
    if (!appendFounderOps(ops)) { if (pending.created) try { fs.rmSync(pending.file, { force: true }); } catch { } for (const file of files.created) try { fs.rmSync(file, { force: true }); } catch { } return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy }; }
    schedule(200); return { ok: true, id: record.id, message: NAMES.ui.mnySaved };
  }
  if (['refund', 'edit', 'void', 'unvoid'].includes(action)) {
    let result;
    try {
      result = withFounderOpsLock(() => {
        const latest = readMoney(DIR), records = latest.records, record = records.find(item => item.id === body.id);
        if (!record) return { ok: false, error: 'invalid', message: NAMES.ui.mnyErrNotFound };
        const undoneBatches = listImportBatches(DIR).batches.filter(item => item.state === 'undone').map(item => item.id);
        const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
        if (action === 'void' && (!reason || reason.length > 200)) return moneyInvalid();
        if (action === 'refund' && (typeof body.date !== 'string' || body.date > localIso().slice(0, 10))) return moneyInvalid();
        if (action === 'edit' && body.counterpartId && !(readJSON(path.join(DIR.ledger, 'state.json'), {})?.company?.actors || []).some(actor => actor?.id === body.counterpartId)) return moneyInvalid();
        const meta = { id: newMoneyId(), confirmedAt: localIso(), reason };
        const plan = action === 'refund' ? makeRefund(record, body, meta, records)
          : action === 'edit' ? makeEdit(record, body, meta, records)
          : action === 'void' ? planVoid(record, records, { reason, undoneBatches })
          : planUnvoid(record, records, { undoneBatches });
        if (!plan.ok) {
          const messages = { hasRefunds: NAMES.ui.mnyErrHasRefunds, superseded: NAMES.ui.mnyErrSuperseded, undoneImport: NAMES.ui.mnyErrUndoneImport, overRefund: NAMES.ui.mnyErrOverRefund, incomeVoid: NAMES.ui.mnyErrIncomeVoid, refundNotEditable: NAMES.ui.mnyErrRefundNotEditable, ruleBroken: NAMES.ui.mnyErrRuleBroken, notConfirmed: NAMES.ui.mnyErrNotConfirmed, notVoid: NAMES.ui.mnyErrNotVoid, notFound: NAMES.ui.mnyErrNotFound };
          return { ok: false, error: 'invalid', message: plan.reason ? (messages[plan.reason] || NAMES.ui.mnyErrInvalid) : (plan.errors?.length ? plan.errors.join('；') : NAMES.ui.mnyErrInvalid), ...(!plan.reason && plan.errors?.length ? { errors: plan.errors } : {}) };
        }
        const list = readListStrict(FOUNDER_OPS); if (!list) return null;
        const pending = plan.record ? writePendingMoney(plan.record) : null;
        if (pending && (!pending.ok || !pending.created)) return null;
        try {
          list.push(...plan.ops.map(op => founderOperation(op.op, op.target, op.value || {})));
          writeJSON(FOUNDER_OPS, list);
        } catch (error) {
          if (pending?.created) try { fs.rmSync(pending.file, { force: true }); } catch { }
          throw error;
        }
        return { ok: true, ...(plan.record ? { id: plan.record.id } : {}), message: NAMES.ui.mnySaved };
      });
    } catch (error) {
      if (retryableFileError(error)) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
      throw error;
    }
    if (!result) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    if (result.ok) schedule(200);
    return result;
  }
  if (action === 'evidence') {
    const record = current.records.find(item => item.id === body.id); if (!record) return { ok: false, error: 'invalid', message: NAMES.ui.mnyErrNotFound };
    const files = moneyAttachments(record.id, body.files); if (files.error) return { ok: false, error: 'invalid', message: files.error };
    if (!files.files.length) return moneyInvalid();
    const ops = files.files.map(file => founderOperation('moneyEvidence', record.id, { file }));
    if (!appendFounderOps(ops)) { for (const file of files.created) try { fs.rmSync(file, { force: true }); } catch { } return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy }; }
    schedule(200); return { ok: true, message: NAMES.ui.mnySaved };
  }
  if (action === 'link') {
    const payerKey = typeof body.payerKey === 'string' ? body.payerKey.trim() : '';
    if (!payerKey) return moneyInvalid();
    if (typeof body.counterpartId === 'string' && !body.newName) {
      if (!(readJSON(path.join(DIR.ledger, 'state.json'), {})?.company?.actors || []).some(actor => actor?.id === body.counterpartId)) return moneyInvalid();
      if (!appendFounderOps([founderOperation('moneyLink', payerKey, { counterpartId: body.counterpartId })])) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    } else {
      const actor = newMoneyActor(body.newName, body.kind, payerKey); if (!actor) return moneyInvalid();
      if (!appendFounderOps([founderOperation('actorAdd', actor.id, { name: actor.name, kind: actor.kind }), founderOperation('moneyLink', payerKey, { counterpartId: actor.id })])) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    }
    schedule(200); return { ok: true, message: NAMES.ui.mnySaved };
  }
  if (action === 'balance') {
    const currency = String(body.currency || current.mainCurrency || '').toUpperCase(), amountCents = toBalanceCents(body.amount, currency), asOf = String(body.asOf || '');
    const balance = { amountCents, currency, asOf, confirmedAt: localIso(), by: 'founder' };
    if (!validateBalance(balance).ok || asOf > localIso().slice(0, 10) || (current.mainCurrency && currency !== current.mainCurrency)) return moneyInvalid();
    if (!appendFounderOps([founderOperation('moneyBalance', 'balance', { amount: String(amountCents), currency, asOf })])) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    schedule(200); return { ok: true, message: NAMES.ui.mnySaved };
  }
  if (action === 'goal') {
    const metric = body.metric, currency = String(body.currency || current.mainCurrency || '').toUpperCase(), value = metric === 'payers' ? Number(body.count) : toCents(body.amount, currency);
    if (!['income', 'net', 'payers'].includes(metric) || !Number.isSafeInteger(value) || value <= 0 || !/^[A-Z]{3}$/.test(currency)) return moneyInvalid();
    const valueBody = metric === 'payers' ? { metric, count: String(value), currency } : { metric, amount: String(value), currency };
    if (!appendFounderOps([founderOperation('setGoalNumber', 'quarter', valueBody)])) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    schedule(200); return { ok: true, message: NAMES.ui.mnySaved };
  }
  if (action === 'importUpload') {
    if (!['shop', 'payment', 'bank', 'other'].includes(body.kind) || typeof body.name !== 'string' || typeof body.data !== 'string' || !B64.test(body.data)) return moneyInvalid();
    const bytes = Buffer.from(body.data, 'base64'); if (bytes.length > 2 * 1024 * 1024) return { ok: false, error: 'invalid', message: NAMES.ui.mnyErrTooBig };
    const parsed = parseCsv(bytes); if (!parsed.ok) return { ok: false, error: 'invalid', message: parsed.error === 'encoding' ? NAMES.ui.mnyErrEncoding : parsed.error === 'tooBig' ? NAMES.ui.mnyErrTooBig : (NAMES.ui.mnyErrCsv || NAMES.ui.mnyErrInvalid) };
    const mapId = mapIdFor(parsed.headers), saved = current.importMaps.find(item => item?.id === mapId && validImportMap(item, parsed.headers)), map = saved ? validImportMap(saved, parsed.headers) : guessMap(parsed.headers);
    const hasSignedDirection = map.dirMode === 'sign' && parsed.rows.some(row => /^-\d+(?:\.\d{1,2})?$/.test(String(row.values?.[map.fields?.amount] || '').trim().replace(/^(?:HK\$|US\$|NT\$|RMB\s*|[A-Z]{3}\s*)/i, '').replace(/,/g, '')));
    if (body.kind === 'shop' && !saved && map.dirMode !== 'twoCols' && !hasSignedDirection) { map.dirMode = 'fixed'; map.fixedDir = 'in'; }
    const id = moneyBatchId(), name = cleanFileName(body.name), folder = path.join(paths.imports, id), raw = parsedImportRows(parsed, map, body.kind);
    const batch = { schema: 1, id, state: 'parsed', createdAt: localIso(), file: { name, stored: `money/imports/${id}/${name}`, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') }, kind: body.kind, mapId, map: { ...map, headers: parsed.headers }, rows: raw, confirmedAt: '', undoneAt: '' };
    if (!storeImportOriginal(folder, name, bytes, () => atomicReplace(path.join(paths.imports, `${id}.json`), batch, { create: true })).ok) return moneyInvalid();
    return { ok: true, id, summary: importSummary(batch.rows, current.mainCurrency || 'HKD'), message: NAMES.ui.mnySaved };
  }
  const batchId = typeof body.id === 'string' ? body.id : '', loaded = readImportBatch(DIR, batchId), batch = loaded.batch;
  if (!batch || !['parsed', 'confirmed'].includes(batch.state)) return { ok: false, error: 'stale', message: NAMES.ui.extStale };
  const batchFile = path.join(paths.imports, `${batchId}.json`);
  if (action === 'importMap') {
    if (batch.state !== 'parsed' || !plain(body.map)) return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    const original = path.join(paths.imports, batchId, path.basename(batch.file?.name || '')); const parsed = parseCsv(fs.readFileSync(original)); if (!parsed.ok) return moneyInvalid();
    const map = validImportMap(body.map, parsed.headers);
    if (!map) return moneyInvalid();
    const rows = parsedImportRows(parsed, map, body.kind || batch.kind); atomicReplace(batchFile, { ...batch, kind: body.kind || batch.kind, map: { ...map, headers: parsed.headers }, rows }); return { ok: true, summary: importSummary(rows, current.mainCurrency || 'HKD'), message: NAMES.ui.mnySaved };
  }
  if (action === 'importInclude') {
    if (!plain(body.lines)) return moneyInvalid();
    if (batch.state !== 'parsed') return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    const rows = batch.rows.map(row => own(body.lines, String(row.line)) && ['ok', 'dup'].includes(row.status) && typeof body.lines[String(row.line)] === 'boolean' ? { ...row, include: body.lines[String(row.line)] } : row);
    atomicReplace(batchFile, { ...batch, rows }); return { ok: true, summary: importSummary(rows, current.mainCurrency || 'HKD'), message: NAMES.ui.mnySaved };
  }
  if (action === 'importCancel' && batch.state === 'parsed') { atomicReplace(batchFile, { ...batch, state: 'cancelled' }); return { ok: true, message: NAMES.ui.mnySaved }; }
  if (action === 'importUndo' && batch.state === 'confirmed') {
    let result, wroteOperation = false;
    try {
      result = withFounderOpsLock(() => {
        const latest = readImportBatch(DIR, batch.id).batch;
        if (!latest || latest.state !== 'confirmed') return { ok: false, error: 'stale', message: NAMES.ui.extStale };
        const money = readMoney(DIR), records = money.records;
        if (readFounderOpsSnapshot(DIR).pending.some(op => op.op === 'moneyUndoImport' && op.target === latest.id) || (readJSON(moneyPaths(DIR).money, {}).undoneBatches || []).includes(latest.id)) {
          wroteOperation = true;
          atomicReplace(batchFile, { ...latest, state: 'undone', undoneAt: localIso() });
          return { ok: true, message: NAMES.ui.mnySaved };
        }
        const undoneBatches = listImportBatches(DIR).batches.filter(item => item.state === 'undone').map(item => item.id);
        const plan = planUndoImport(latest.id, records, { undoneBatches });
        if (!plan.ok) {
          const messages = { hasRefunds: NAMES.ui.mnyErrHasRefunds, undoneImport: NAMES.ui.mnyErrUndoneImport, ruleBroken: NAMES.ui.mnyErrRuleBroken, notConfirmed: NAMES.ui.mnyErrNotConfirmed, notVoid: NAMES.ui.mnyErrNotVoid, notFound: NAMES.ui.mnyErrNotFound };
          return { ok: false, error: 'invalid', message: messages[plan.reason] || NAMES.ui.mnyErrInvalid, ...(plan.refundIds ? { refundIds: plan.refundIds } : {}) };
        }
        const list = readListStrict(FOUNDER_OPS); if (!list) return null;
        list.push(...plan.ops.map(op => founderOperation(op.op, op.target, op.value || {})));
        writeJSON(FOUNDER_OPS, list); wroteOperation = true;
        atomicReplace(batchFile, { ...latest, state: 'undone', undoneAt: localIso() });
        return { ok: true, message: NAMES.ui.mnySaved };
      });
    } catch (error) {
      if (retryableFileError(error)) return { ok: false, error: 'busy', message: wroteOperation ? NAMES.ui.mnyUndoRetry : NAMES.ui.founderOpBusy };
      throw error;
    }
    if (!result) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    if (result.ok) schedule(200);
    return result;
  }
  if (action === 'importConfirm' && batch.state === 'parsed') {
    let confirmed;
    try {
      confirmed = withFounderOpsLock(() => {
        const latest = readImportBatch(DIR, batch.id).batch; if (!latest || latest.state !== 'parsed') return null;
        const currentRows = classifyImportRows(latest.rows.map(row => row.draft), readMoney(DIR).records, { mapId: latest.mapId }).map((row, index) => ({ ...row, line: latest.rows[index].line, include: ['ok', 'dup'].includes(row.status) ? latest.rows[index].include === true : false }));
        const next = { ...latest, rows: currentRows, state: 'confirmed', confirmedAt: localIso() };
        if (recordsFromBatch(next).some(record => !validateRecord(record).ok)) return { invalid: true };
        const ops = [founderOperation('moneyImport', latest.id)];
        const actors = readJSON(path.join(DIR.ledger, 'state.json'), {})?.company?.actors || [], linked = readMoney(DIR).links || {};
        for (const row of currentRows) if (row.include && row.draft?.payer) { const key = payerKeyOf(row.draft.payer), actor = actors.find(item => payerKeyOf(item?.name) === key); if (actor && !linked[key] && !ops.some(op => op.op === 'moneyLink' && op.target === key)) ops.push(founderOperation('moneyLink', key, { counterpartId: actor.id })); }
        const list = readListStrict(FOUNDER_OPS); if (!list) return null; list.push(...ops); writeJSON(FOUNDER_OPS, list); atomicReplace(batchFile, next); return next;
      });
    } catch (error) {
      if (retryableFileError(error)) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
      throw error;
    }
    if (confirmed?.invalid) return moneyImportInvalid();
    if (!confirmed) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    schedule(200); return { ok: true, summary: importSummary(confirmed.rows, current.mainCurrency || 'HKD'), message: NAMES.ui.mnySaved };
  }
  return { ok: false, error: 'stale', message: NAMES.ui.extStale };
}
function startExtDraft(draft, { expect } = {}) {
  let note = '', wroteNote = false;
  try { note = minutesNote(draft.id, 'ext-draft'); wroteNote = true; }
  catch (error) {
    if (error?.code !== 'EEXIST') return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  const patched = patchDraft(DIR, draft.id, { state: 'drafting', ...(draft.revise ? { revise: draft.revise } : {}) }, 'server', { expect, now: localIso() });
  if (!patched.ok) { if (wroteNote) try { fs.rmSync(note, { force: true }); } catch { } return patched; }
  schedule(200); return patched;
}
function receiveExt(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return extInvalid('');
  const action = body.action, crewPort = PORT;
  if (action === 'draftTemplate') {
    const result = templateDraft(ROOT, DIR, body.template, { now: localIso() }); return result.ok ? { ok: true, id: result.draft.id, message: NAMES.ui.extSaved } : extInvalid('');
  }
  if (action === 'draftSentence') {
    const ask = typeof body.ask === 'string' ? body.ask.trim() : '';
    if (!ask || ask.length > 300) return extInvalid('');
    if (!certInfo()) return { ok: false, error: 'noAi', message: NAMES.ui.extNoAi };
    let made = null;
    for (let i = 0; i < 50 && !made; i++) {
      const draft = { id: newDraftId(new Date(Date.now() + i)), state: 'drafting', from: 'sentence', ask, base: {}, baseRev: 0, sample: [], edits: { forRev: 0 }, revise: '', folder: '', sourceHash: '', error: '' };
      const result = createDraft(DIR, draft, { now: localIso() }); if (result.ok) made = result.draft;
    }
    if (!made) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    try { minutesNote(made.id, 'ext-draft'); } catch { return extInvalid(''); }
    schedule(200); return { ok: true, id: made.id, message: NAMES.ui.extSaved };
  }
  if (action === 'draftEdit') {
    const result = patchDraft(DIR, body.id, { edits: body.edits }, 'server', { expect: 'ready', now: localIso() });
    return result.ok ? { ok: true, message: NAMES.ui.extSaved } : result.error === 'stale' ? { ok: false, error: 'stale', message: NAMES.ui.extStale } : extInvalid(result.reason || '');
  }
  if (action === 'draftRevise') {
    const draft = readDraft(DIR, body.id), revise = typeof body.revise === 'string' ? body.revise.trim() : '';
    if (!draft || !revise || revise.length > 300) return extInvalid('');
    const result = startExtDraft({ ...draft, revise }, { expect: 'ready' });
    if (!result.ok) return result.error === 'stale' ? { ok: false, error: 'stale', message: NAMES.ui.extStale } : result.error === 'busy' ? { ok: false, error: 'busy', message: result.message || NAMES.ui.founderOpBusy } : extInvalid(result.reason || '');
    return { ok: true, message: NAMES.ui.extSaved };
  }
  if (action === 'draftRetry') {
    const draft = readDraft(DIR, body.id), old = draft && Date.parse(draft.updatedAt || draft.createdAt || '');
    if (!draft || (draft.state !== 'failed' && !(draft.state === 'drafting' && Number.isFinite(old) && Date.now() - old > 10 * 60000))) return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    const result = startExtDraft(draft, { expect: draft.state });
    return result.ok ? { ok: true, message: NAMES.ui.extSaved } : result.error === 'stale' ? { ok: false, error: 'stale', message: NAMES.ui.extStale } : result.error === 'busy' ? { ok: false, error: 'busy', message: result.message || NAMES.ui.founderOpBusy } : extInvalid(result.reason || '');
  }
  if (action === 'draftCancel') {
    const result = patchDraft(DIR, body.id, { state: 'cancelled' }, 'server', { expect: ['drafting', 'ready', 'failed'], now: localIso() });
    return result.ok ? { ok: true, message: NAMES.ui.extSaved } : { ok: false, error: 'stale', message: NAMES.ui.extStale };
  }
  if (action === 'enable') {
    const draft = readDraft(DIR, body.id); if (!draft || draft.state !== 'ready' || typeof body.name !== 'string') return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    const decl = applyEdits(draft.base, draft.baseRev, draft.edits), checked = validate(decl, { crewPort }); if (!checked.ok) return extInvalid(checked.errors.join('；'));
    const folder = draft.folder || folderNameFor(body.name, new Set(listExtensions(ROOT, DIR, { crewPort }).map(item => item.folder)));
    const named = draft.folder ? { ok: true } : patchDraft(DIR, draft.id, { folder }, 'server', { expect: 'ready', now: localIso() }); if (!named.ok) return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    const created = createExtension(ROOT, DIR, folder, decl); if (!created.ok) return extInvalid('');
    registerExtension(DIR, folder, decl, { state: 'enabled', now: localIso() });
    if (!appendFounderOps([founderOperation('extEnable', folder)])) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    const enabled = patchDraft(DIR, draft.id, { state: 'enabled', folder }, 'server', { expect: 'ready', now: localIso() });
    if (!enabled.ok) return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    schedule(200); return { ok: true, folder, message: NAMES.ui.extSaved };
  }
  if (action === 'enablePending') {
    const items = listExtensions(ROOT, DIR, { crewPort }), item = items.find(entry => entry.folder === body.folder && entry.state === 'pending');
    if (!item) return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    registerExtension(DIR, item.folder, item.decl, { state: 'enabled', now: localIso() });
    if (!appendFounderOps([founderOperation('extEnable', item.folder)])) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    schedule(200); return { ok: true, message: NAMES.ui.extSaved };
  }
  if (action === 'modifyStart') {
    const item = listExtensions(ROOT, DIR, { crewPort }).find(entry => entry.folder === body.folder && ['enabled', 'disabled'].includes(entry.state)); if (!item) return extInvalid('');
    const file = path.join(extensionsDir(ROOT, DIR), item.folder, 'extension.json'), source = fs.readFileSync(file, 'utf8');
    for (let i = 0; i < 50; i++) {
      const draft = { id: newDraftId(new Date(Date.now() + i)), state: 'ready', from: `folder:${item.folder}`, ask: '', base: item.decl, baseRev: 1, sample: [], edits: { forRev: 1 }, revise: '', folder: item.folder, sourceHash: crypto.createHash('sha256').update(source).digest('hex'), error: '' };
      const made = createDraft(DIR, draft, { now: localIso() }); if (made.ok) return { ok: true, id: made.draft.id, message: NAMES.ui.extSaved };
    }
    return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  if (action === 'apply') {
    const draft = readDraft(DIR, body.id); if (!draft || draft.state !== 'ready' || !draft.folder) return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    const file = path.join(extensionsDir(ROOT, DIR), draft.folder, 'extension.json'); let source = ''; try { source = fs.readFileSync(file, 'utf8'); } catch { return extInvalid(''); }
    if (crypto.createHash('sha256').update(source).digest('hex') !== draft.sourceHash) return { ok: false, error: 'stale', message: NAMES.ui.extStale };
    const next = applyEdits(draft.base, draft.baseRev, draft.edits), revision = revisionCheck(ROOT, DIR, draft.folder, next); if (!revision.ok || !revision.checked.ok) { say(`延伸功能套用核對失敗：${String((revision.checked?.errors || []).join('；')).slice(0, 300)}`); return { ok: false, error: 'invalid', message: NAMES.ui.extApplyCheckFailed || '這個工序仍有卡，請先移到其他工序。' }; }
    const written = writeExtension(ROOT, DIR, draft.folder, next); if (!written.ok) return extInvalid(written.error || '');
    registerExtension(DIR, draft.folder, next, { state: readRegistry(DIR).items.find(item => item.folder === draft.folder)?.state || 'enabled', now: localIso() });
    const applied = patchDraft(DIR, draft.id, { state: 'enabled' }, 'server', { expect: 'ready', now: localIso() });
    return applied.ok ? { ok: true, message: NAMES.ui.extSaved } : { ok: false, error: 'stale', message: NAMES.ui.extStale };
  }
  if (action === 'disable' || action === 'enableAgain') {
    const item = readRegistry(DIR).items.find(entry => entry.folder === body.folder); if (!item) return extInvalid('');
    const registry = readRegistry(DIR); registry.items = registry.items.map(entry => entry.folder === body.folder ? { ...entry, state: action === 'disable' ? 'disabled' : 'enabled' } : entry); writeRegistry(DIR, registry);
    return { ok: true, message: NAMES.ui.extSaved };
  }
  if (action === 'row') {
    const result = rowWrite(ROOT, DIR, body, { now: localIso() });
    if (result.ok) return { ok: true, row: result.row, message: NAMES.ui.extSaved };
    if (result.error === 'stale') return { ok: false, error: 'stale', row: result.row, message: NAMES.ui.extStale };
    if (result.error === 'limit') return { ok: false, error: 'invalid', message: String(NAMES.ui.extErrLimit || '').replace('{reason}', '') };
    if (result.error === 'badFormat') return { ok: false, error: 'invalid', message: String(NAMES.ui.extBadFormat || '').replace('{reason}', '') };
    return result.error === 'notFound' ? extInvalid(NAMES.ui.extErrNotFound) : extInvalid(result.reason || '');
  }
  if (action === 'archiveDone') {
    const result = archiveDone(ROOT, DIR, body.folder, body.table, { now: localIso() });
    return result.ok ? { ok: true, changed: result.changed, message: NAMES.ui.extSaved } : extInvalid(result.error || '');
  }
  if (action === 'handoff') {
    if (!companyStatus().confirmed) return { ok: false, error: 'invalid', message: NAMES.ui.extHandoffNeedsOverview };
    const text = typeof body.text === 'string' ? body.text.trim() : ''; if (!text || text.length > 500) return extInvalid('');
    const item = listExtensions(ROOT, DIR, { crewPort }).find(entry => entry.folder === body.folder); if (!item) return extInvalid('');
    const table = (item.decl.tables || []).find(entry => entry.id === body.table);
    const rows = readExtensionRows(ROOT, DIR, body.folder, body.table);
    const row = rows.ok && rows.rows.find(entry => entry.id === body.id);
    if (!table || !row) return extInvalid('');
    const dateField = (table.fields || []).find(field => field.type === 'date' && isDay(row.v[field.id]) && row.v[field.id] <= localIso().slice(0, 10));
    const date = dateField && row.v[dateField.id];
    const marked = markHanded(ROOT, DIR, body.folder, body.table, body.id, body.rev, { now: localIso() });
    if (!marked.ok) return marked.error === 'stale' ? { ok: false, error: 'stale', message: NAMES.ui.extStale } : extInvalid('');
    const note = receiveNote({ type: 'event', text: `${NAMES.ui.extHandoff}：${item.name}：${text}`, ...(isDay(date) && date <= localIso().slice(0, 10) ? { date } : {}) }, { source: 'extension', extensionName: item.name });
    return Promise.resolve(note).then(result => { if (result.ok) { schedule(200); return { ok: true, message: NAMES.ui.extSaved }; } markHanded(ROOT, DIR, body.folder, body.table, body.id, body.rev, { clear: true }); return extInvalid(''); });
  }
  return extInvalid('');
}
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
// J1 單元 10：確認單已被較新的單取代（supersededBy），及已定案的行（已套用或不採用）。伺服器及外殼共用同一判斷。
function sheetFinality(pack) {
  let packs = []; try { packs = listPacks(DIR).map(entry => loadPack(DIR, entry.id)).filter(Boolean); } catch { }
  const newer = packs.find(item => item.sheet?.revisionOf === pack.id);
  const input = ((readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).inputs || []).find(item => item.id === pack.sheet?.inputId) || {};
  const done = new Set([...(input.sheetApplied?.[pack.id] || []), ...(input.sheetSkipped?.[pack.id] || [])]), open = (pack.questions || []).filter(q => !q.closed || q.reopened);
  return { supersededBy: newer ? newer.id : '', allFinal: open.length > 0 && open.every(q => done.has(q.id)) };
}
function receiptMoney(reply, pack) {
  if (!pack || reply?.head?.hash !== packHash(pack)) return { ok: false, error: 'stale', message: NAMES.ui.r6Stale };
  const answers = reply.machine?.answers, questions = new Map((pack.questions || []).map(question => [String(question.id), question]));
  if (!Array.isArray(answers) || new Set(answers.map(answer => String(answer?.id))).size !== answers.length) return moneyInvalid();
  const confirm = NAMES.ui.mnyConfirm, confirmEdit = NAMES.ui.mnyConfirmEdit, reject = NAMES.ui.mnyReject;
  const records = [];
  for (const answer of answers) {
    const question = questions.get(String(answer?.id)); if (!question || (question.closed && !question.reopened) || question.kind !== 'money' || ![confirm, confirmEdit, reject].includes(answer.value) || answer.value === reject) continue;
    const base = question.money, edit = answer.value === confirmEdit ? answer.edit : {};
    if (!plain(base) || !plain(edit) || Object.keys(edit).some(key => !['amount', 'date', 'category', 'what', 'payer'].includes(key))) return moneyInvalid();
    const record = receiptRecord(base, edit, localIso()); if (!validateRecord(record).ok) return moneyInvalid(); records.push(record);
  }
  if (new Set(records.map(record => record.id)).size !== records.length) return moneyInvalid();
  if (records.length && isDemoData()) return { ok: false, error: 'demo', message: NAMES.ui.mnyDemo };
  // J1 單元 9（SYN-G1-3、OD-55）：確認單的收支只在這裏核對；整份確認成功時才由外殼入帳，不先寫待入帳檔（未確認不寫入紀錄）
  if (pack.type === 'changeList') return { ok: true };
  if (records.some(record => fs.existsSync(path.join(moneyPaths(DIR).pending, `${record.id}.json`)))) return { ok: false, error: 'answered', message: NAMES.ui.mnyReceiptAnswered || '這題已經答過，以先送出的答案為準。' };
  const created = [], ops = [];
  for (const record of records) { const pending = writePendingMoney(record); if (!pending.ok) { for (const file of created) try { fs.rmSync(file, { force: true }); } catch { } return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy }; } if (pending.created) { created.push(pending.file); ops.push(founderOperation('moneyAdd', record.id)); } }
  if (ops.length && !appendFounderOps(ops)) { for (const file of created) try { fs.rmSync(file, { force: true }); } catch { } return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy }; }
  return { ok: true };
}
// 更正公司概覽「Zero 依據」的來源連結（創辦人試用：Zero 抄錯網址而 404）。只改 page.json 該項來源的 url；第一次更正時舊值存 urlBefore，另記 fixedOn。
// 不改任何題目答案、不改 confirmed.json、不開 Zero 工作；帳本事件經創辦人操作隊列記錄（外殼合併時寫入 events）。
function fixSourceUrl(body) {
  const bad = { ok: false, error: 'invalid', message: NAMES.ui.srcUrlBad };
  const pageFile = path.join(DIR.company, 'page.json'), page = readJSON(pageFile, null);
  if (!page || !Array.isArray(page.sources)) return bad;
  const n = body && body.n, raw = body && typeof body.url === 'string' ? body.url.trim() : '';
  if (!Number.isInteger(n) || n < 0 || n >= page.sources.length || !raw || raw.length > 300) return bad;
  // 版本核對：請求必須帶該項來源的標題，與目前頁面第 n 項相符才寫（兩部瀏覽器、或頁面已重擬時序號可能對應另一項）；不符或沒有帶一律不寫
  const cur = page.sources[n];
  // 0.41.0：請求帶來源 id 時，必須與目前第 n 項的 id 相同（同名來源不會配錯；沒有標題的來源可憑 id 更正）；id 相符時標題若有帶仍須相符。舊請求只帶標題，照舊只按標題核對。
  const sid = body && body.id, hasId = sid !== undefined && sid !== null && sid !== '';
  if (!cur || typeof cur !== 'object') return { ok: false, error: 'stale', message: NAMES.ui.srcUrlStale };
  if (hasId) {
    if ((typeof sid !== 'string' && typeof sid !== 'number') || cur.id == null || String(cur.id) !== String(sid)) return { ok: false, error: 'stale', message: NAMES.ui.srcUrlStale };
    if (body.title !== undefined && (typeof body.title !== 'string' || String(cur.title == null ? '' : cur.title) !== body.title)) return { ok: false, error: 'stale', message: NAMES.ui.srcUrlStale };
  } else if (typeof (body && body.title) !== 'string' || String(cur.title == null ? '' : cur.title) !== body.title) return { ok: false, error: 'stale', message: NAMES.ui.srcUrlStale };
  let u; try { u = new URL(raw); } catch { return bad; }
  const host = u.hostname.toLowerCase();
  // 只收 https 公開網址：不收帳密、本機名稱、私人網段、IPv6 位址
  if (u.protocol !== 'https:' || u.username || u.password || !host.includes('.') || host.startsWith('[') || host === 'localhost' || /(?:^|\.)(?:localhost|local|internal|lan|home)$/.test(host) || /^127\./.test(host) || /^0\./.test(host) || /^169\.254\./.test(host) || privateIPv4(host)) return bad;
  const s = page.sources[n];
  if (!s || typeof s !== 'object') return bad;
  if (s.url && !s.urlBefore) s.urlBefore = s.url;
  s.url = u.href; s.fixedOn = localIso().slice(0, 10);
  writeJSON(pageFile, page);
  const op = { id: newOpId(), at: localIso(), op: 'setSourceUrl', target: 'source-' + n, value: { title: String(s.title || '').slice(0, 80) } };
  appendFounderOp(op);
  schedule(200);
  return { ok: true, n, url: s.url, fixedOn: s.fixedOn, message: NAMES.ui.srcUrlSaved };
}
// J09 新增團隊成員（需求 J09；2026-11-13 已批原型第 9 項；第一版 2026-12-03 做）：姓名、角色、成員類別、負責的里程碑（可稍後選）一次寫入。
// 三個現有操作（actorAdd → actorKind → actorTeam）在同一把鎖內一次加入隊列（沿用業績頁一次追加兩個操作的做法），外殼合併照次序套用；
// 同名核對用「帳本＋隊列中未合併的操作」，所以重送或雙擊即被拒，不會建兩位。只寫隊列，不開 AI。
function teamAdd(body) {
  const v = body.value && typeof body.value === 'object' && !Array.isArray(body.value) ? body.value : {};
  const invalid = message => ({ ok: false, error: 'invalid', message: message || NAMES.ui.founderOpInvalid });
  if (Object.keys(v).some(k => !['name', 'role', 'teamType', 'owns'].includes(k))) return invalid();
  const name = typeof v.name === 'string' ? v.name.trim() : '', role = typeof v.role === 'string' ? v.role.trim() : '';
  if (!name || name.length > NAME_MAX) return invalid(NAMES.t('teamAddNameBad', { n: NAME_MAX }));
  if (!role || role.length > ROLE_MAX) return invalid(NAMES.t('teamAddRoleBad', { n: ROLE_MAX }));
  if (hasContactInfo(name) || hasContactInfo(role)) return invalid(NAMES.ui.teamAddContact);
  if (!TEAM_TYPES.includes(v.teamType)) return invalid(NAMES.ui.teamAddTypeBad);
  const owns = v.owns == null ? [] : v.owns;
  if (!Array.isArray(owns) || owns.length > 40 || owns.some(x => typeof x !== 'string')) return invalid(NAMES.ui.teamAddMilestoneBad);
  if (isDemoData()) return { ok: false, error: 'demo', message: NAMES.ui.founderDemoDenied };
  const id = 'tm-' + crypto.randomBytes(5).toString('hex');
  const result = withFounderOpsLock(() => {
    const queued = readListStrict(FOUNDER_OPS); if (!queued) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
    const snap = readFounderOpsSnapshot(DIR), eff = applyFounderOps(snap.state, snap.pending);
    const usable = (eff.milestones || []).filter(m => m && m.id && !milestoneInactive(m)).map(m => m.id);
    if (owns.some(x => !usable.includes(x))) return invalid(NAMES.ui.teamAddMilestoneBad);
    if (duplicateActor((eff.company || {}).actors || [], name)) return { ok: false, error: 'duplicate', message: NAMES.t('teamAddDuplicate', { name }) };
    queued.push(founderOperation('actorAdd', id, { name, kind: 'team', addedFrom: 'team' }), founderOperation('actorKind', id, { kind: 'team', role, teamType: v.teamType }),
      ...(owns.length ? [founderOperation('actorTeam', id, { team: { owns: [...new Set(owns)] } })] : []));
    writeJSON(FOUNDER_OPS, queued);
    return { ok: true, id, message: NAMES.t('teamAddSaved', { name }) };
  });
  if (result?.ok) schedule(200);
  return result || { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
}
function founderOp(body) {
  // 隊列先讀、state.json 最後讀（與外殼合併「改名 → 套用 → 存檔 → 刪批次檔」配合），剛排隊的暫停／恢復不會被漏看
  const { state, pending } = readFounderOpsSnapshot(DIR);
  if (state.demo === true) return { ok: false, error: 'demo', message: NAMES.ui.founderDemoDenied };
  if (body?.op === 'teamAdd') return teamAdd(body);
  if (body?.op === 'inputFix') {
    const invalid = () => ({ ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid });
    const value = body.value;
    if (typeof body.target !== 'string' || !body.target || body.target.length > 120 || !value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['how', 'eventDate', 'dateAssumed', 'formType'].includes(key)) || !['withdraw', 'date', 'type'].includes(value.how) || (value.how === 'date' && (value.eventDate == null || value.eventDate === '' ? value.dateAssumed !== true : !SCHEMA.isDay(value.eventDate) || value.dateAssumed === true)) || (value.how === 'type' && !SCHEMA.FORM_TYPES.some(row => row.pick && row.formType === value.formType))) return invalid();
    // 「請 Zero 做一件事」第一版收起（創辦人 2026-12-01 20:5x）：改類型不可改為已收起的類型
    if (value.how === 'type' && !founderPickable(value.formType)) return { ok: false, error: 'invalid', message: NAMES.ui.f03TypeHidden };
    const result = withFounderOpsLock(() => {
      const current = readJSON(path.join(DIR.ledger, 'state.json'), null);
      if (isDemoData()) return { ok: false, error: 'demo', message: NAMES.ui.founderDemoDenied };
      // J1 單元 13：未確認的確認單亦可改類型（Zero 按新類型重擬）；只限「發生了一件事」一類（請求類、每週訪問、會後紀錄不改）、未有任何已定案（已套用或不採用）的行、沒有補充在整理或等候、沒有另一項更正在處理
      const target = Array.isArray(current?.inputs) ? current.inputs.find(input => input?.id === body.target) : null;
      const unconfirmedType = value.how === 'type' && target?.status === 'awaitingFounder';
      if (!target || !(target.status === 'processed' || unconfirmedType)) return invalid();
      // J5 單元 D：每週訪問及會後紀錄的類型固定，已處理的同樣不改（頁面亦不列這一項）
      if (value.how === 'type' && typeFixed(target)) return { ok: false, error: 'stale', message: NAMES.ui.f03TypeFixed };
      if (unconfirmedType) {
        const refuse = message => ({ ok: false, error: 'stale', message });
        if (['adhoc', 'order'].includes(target.via)) return refuse(NAMES.ui.f03TypeRequest);
        if (typeFixed(target)) return refuse(NAMES.ui.f03TypeFixed);
        if (inputHasDecidedRows(target)) return refuse(NAMES.ui.f03TypeDecided);
        if ((target.corrections || []).some(c => c?.how === 'supplement' && c.status === 'running')) return refuse(NAMES.ui.suppBusy);
        if (fs.readdirSync(DIR.inbox).some(name => name.startsWith(String(target.id).replace(/^in-/, '') + '-note-'))) return refuse(NAMES.ui.f03zQueued);
      }
      for (const file of fs.readdirSync(DIR.inbox).filter(name => name.endsWith('-note-inputfix.md'))) {
        const raw = fs.readFileSync(path.join(DIR.inbox, file), 'utf8');
        const match = /```json\s*([\s\S]*?)\s*```\s*$/.exec(raw);
        let machine;
        try { machine = match && JSON.parse(match[1]); } catch { }
        if (!machine || typeof machine.inputId !== 'string') { say('略過損壞的輸入更正筆記：' + file); continue; }
        if (machine.inputId === body.target) return { ok: false, error: 'stale', message: NAMES.ui.f03zQueued };
      }
      const opId = newOpId(), ref = newInputId().ref;
      const machine = { opId, inputId: body.target, how: value.how, ...(value.how === 'date' && SCHEMA.isDay(value.eventDate) ? { eventDate: value.eventDate } : {}), ...(value.how === 'date' && value.dateAssumed === true ? { dateAssumed: true } : {}), ...(value.how === 'type' ? { formType: value.formType } : {}) };
      const note = ['kind: note', 'type: inputfix', 'at: ' + localIso(), '', '更正這次輸入', '', '```json', JSON.stringify(machine), '```', ''].join('\n');
      fs.writeFileSync(path.join(DIR.inbox, `${ref}-note-inputfix.md`), note, { flag: 'wx' });
      return { ok: true, op: { id: opId }, queued: true };
    });
    // 第 5 日走查二 F1：撤回後十分鐘內把同一句重新交入，之前被重複記憶當作「剛才已經交給 Zero」而沒有新輸入；撤回即清走這件輸入的重複記憶
    if (result?.ok && value.how === 'withdraw') for (const [key, entry] of tellDuplicates) if ('in-' + entry?.result?.id === body.target) tellDuplicates.delete(key);
    if (result?.ok) schedule(200);
    return result || { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  if (body?.op === 'prospectStart') {
    const invalid = () => ({ ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid });
    if (typeof body.target !== 'string' || !/^[\w-]{1,80}$/.test(body.target) || !body.value || typeof body.value !== 'object' || Array.isArray(body.value) || Object.keys(body.value).length !== 1 || typeof body.value.title !== 'string') return invalid();
    if (isDemoData()) return { ok: false, error: 'demo', message: NAMES.ui.founderDemoDenied };
    const result = withFounderOpsLock(() => {
      const snapshot = readFounderOpsSnapshot(DIR), current = snapshot.state, actors = current.company?.actors || [];
      const original = actors.find(a => a && a.id === body.target), id = resolveActorId(actors, body.target), actor = actors.find(a => a && a.id === id);
      const queued = readListStrict(FOUNDER_OPS);
      if (!queued) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
      // 與名單同一判斷（people-ops prospectStartBlock）：已有未完成的 pn- AI 工作，或已有同標題的未完成工作，都不開
      const open = !!prospectStartBlock(current.tasks, actors, id, body.value.title, t => !['done', 'cancelled'].includes(SCHEMA.unifiedStatus('todo', t, localIso().slice(0, 10)).status));
      const done = new Set(current.founderOpsDone || []);
      if (!original || original.mergedInto || !isLive(original) || !actor || id !== body.target || open || !actor.suggestNext?.text || actor.suggestNext.text !== body.value.title || snapshot.pending.some(item => item?.op === 'prospectStart' && !done.has(item.id) && resolveActorId(actors, item.target) === id)) return invalid();
      const op = { id: newOpId(), at: localIso(), op: 'prospectStart', target: id, value: { title: body.value.title } };
      queued.push(op); writeJSON(FOUNDER_OPS, queued);
      return { ok: true, op: { id: op.id, at: op.at, op: op.op, target: op.target }, message: NAMES.ui.founderOpSaved };
    });
    if (result?.ok) schedule(200);
    return result || { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  // J1 單元 11（SYN-G3-3）：取消等候中的補充（Zero 已暫停時）：伺服器只核對及排隊，外殼合併時把該次補充記為已取消
  if (body?.op === 'suppCancel') {
    const invalid = () => ({ ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid });
    if (typeof body.target !== 'string' || !/^[\w-]{1,80}$/.test(body.target) || (body.value != null && (typeof body.value !== 'object' || Array.isArray(body.value) || Object.keys(body.value).length))) return invalid();
    if (isDemoData()) return { ok: false, error: 'demo', message: NAMES.ui.founderDemoDenied };
    const result = withFounderOpsLock(() => {
      const pack = loadPack(DIR, body.target), current = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {};
      const input = (current.inputs || []).find(item => item?.id === pack?.sheet?.inputId);
      const latest = (input?.corrections || []).filter(item => item?.how === 'supplement').reduce((a, b) => !a || Date.parse(b.at) >= Date.parse(a.at) ? b : a, null);
      const queued = readListStrict(FOUNDER_OPS);
      if (!queued) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
      if (!pack || !input || latest?.status !== 'running' || !current.health?.pausedByFounder || !pausedSupplementRun(latest.runId) || queued.some(item => item?.op === 'suppCancel' && item.value?.runId === latest.runId)) return { ok: false, error: 'stale', message: NAMES.ui.suppCancelStale };
      const op = { id: newOpId(), at: localIso(), op: 'suppCancel', target: body.target, value: { inputId: input.id, runId: latest.runId } };
      queued.push(op); writeJSON(FOUNDER_OPS, queued);
      return { ok: true, op: { id: op.id, at: op.at, op: op.op, target: op.target }, message: NAMES.ui.suppCancelSaved };
    });
    if (result?.ok) schedule(200);
    return result || { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  if (!body || typeof body !== 'object' || !['reschedule', 'cancelNext', 'setNext', 'prepareFor', 'setGoal', 'setOneLiner', 'setInfo', 'snooze', 'unsnooze', 'setTarget', 'setTaskDue', 'peopleSync', 'oppScan', ...ROLES_OP_NAMES, ...ACTOR_OPS.filter(op => op !== 'actorAdd'), 'termAdd', 'termRename', 'termRemove', 'taskDone', 'taskCancel', 'taskRetitle', 'milestoneUndone', 'milestoneArchive', 'milestoneRestore', 'assumptionGrade', 'assumptionDrop', 'restore', 'routeOrder', 'questionClose', 'questionReopen'].includes(body.op) || typeof body.target !== 'string' || body.target.length > 120) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  const ds = dashboardState(DIR), all = ([]).concat(ds.todo || [], ds.brainTodo || [], ds.snoozed || []), byId = Object.fromEntries(all.map(item => [item.id, item]));
  const value = body.value && typeof body.value === 'object' && !Array.isArray(body.value) ? body.value : {};
  const keys = { reschedule: ['date', 'station'], cancelNext: ['station'], setNext: ['text', 'date', 'milestoneId', 'station'], prepareFor: ['station'], setGoal: ['text', 'endsOn'], setOneLiner: ['text'], setInfo: ['text'], snooze: ['until'], unsnooze: [], setTarget: ['date'], setTaskDue: ['date'], peopleSync: [], oppScan: [], ...ROLES_OPS, actorRename: ['name'], actorKind: ['kind', 'role', 'teamType'], actorMerge: ['into'], actorStatus: ['status'], actorAliasRemove: ['alias'], actorTeam: ['team'], taskOwner: ['owner'], termAdd: ['name', 'kind'], termRename: ['name'], termRemove: [], taskDone: ['status'], taskCancel: ['status'], taskRetitle: ['title'], milestoneUndone: [], milestoneArchive: [], milestoneRestore: [], assumptionGrade: ['grade'], assumptionDrop: ['status'], restore: ['of', 'opId', 'station'], routeOrder: ['route', 'stop', 'basis'], questionClose: ['qids', 'reason'], questionReopen: ['qid'] }[body.op];
  if (Object.keys(value).some(key => keys.indexOf(key) < 0) || Object.entries(value).some(([key, item]) => typeof item === 'string' && item.length > 200 && !(key === 'text' && ['setGoal', 'setOneLiner', 'setInfo'].includes(body.op)))) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  let opValue = value, infoPageId = '';
  const opId = newOpId();
  if (body.op === 'questionClose' || body.op === 'questionReopen') {
    const invalid = () => ({ ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid });
    if (isDemoData()) return { ok: false, error: 'demo', message: NAMES.ui.founderDemoDenied };
    const closing = body.op === 'questionClose', ids = closing ? value.qids : [value.qid];
    if (!factMergeOn() || !/^[\w-]{1,80}$/.test(body.target) || !Array.isArray(ids) || !ids.length || ids.length > 20 || ids.some(id => typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id)) || new Set(ids).size !== ids.length || (closing && !['handled', 'stale'].includes(value.reason))) return invalid();
    const result = withFounderOpsLock(() => {
      const pack = loadPack(DIR, body.target), answers = loadAnswers(DIR, body.target).answers || {};
      const questions = Array.isArray(pack?.questions) ? pack.questions : [];
      const optional = closing ? pendingSummary(DIR).byPack[body.target]?.optionalIds || [] : [];
      const problems = ids.map(id => {
        const q = questions.find(item => item && String(item.id) === id);
        if (!q || (closing ? !!answers[id] || !!q.closed : !q.closed)) return { id, error: 'stale' };
        // 介面 8.12：被較新確認單收起的行（reasonKey 'newerSheet'）不可取回，否則較舊的值會蓋過較新的值；每週訪問等其他 superseded 照舊可取回
        if (!closing && (q.closed?.reasonKey === 'newerSheet' || (pack?.debate && q.closed?.status === 'superseded'))) return { id, error: 'superseded' };   // 第八稿 P2b：辯論題包外殼收起的題一律不可取回
        if (closing && pack.type === 'changeList') return { id, error: 'useSkip' };
        if (closing && (q.kind === 'money' || pack.acceptance || pack.type === 'whatNext')) return { id, error: 'notAllowed' };
        if (closing && !pack.realEvent && !optional.includes(id)) return { id, error: 'notAllowed' };
        return null;
      }).filter(Boolean);
      if (problems.length) {
        const error = problems[0].error;
        return { ok: false, error, bad: problems.map(p => p.id), message: error === 'superseded' ? NAMES.t('qcUndoPartial', { reason: NAMES.ui.factWhySuperseded }) : error === 'useSkip' ? (NAMES.ui.qcUseSkip || '確認單的項目請用「不採用」或「撤回」。') : error === 'notAllowed' ? (NAMES.ui.qcNotAllowed || '這題要由你親自決定，不能收起。') : NAMES.ui.factClosedStale + '。' };
      }
      const list = readListStrict(FOUNDER_OPS);
      if (!list) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
      const at = localIso(), op = { id: opId, at, op: body.op, target: body.target, value };
      let next = pack;
      if (closing) {
        const handled = value.reason === 'handled';
        for (const id of ids) next = closeQuestion(next, id, { status: 'withdrawn', reasonKey: handled ? 'founderDone' : 'founderStale', reason: handled ? (NAMES.ui.qcHandled || '事情已處理') : (NAMES.ui.qcStale || '內容已過時'), by: { from: 'founder', opId }, at });
      } else {
        next = { ...pack, questions: questions.map(q => { if (!q || String(q.id) !== ids[0]) return q; const { closed, ...open } = q; return { ...open, reopened: { at } }; }) };
      }
      const file = path.join(DIR.asks, body.target + '.json');
      writeJSON(file, next);
      try { list.push(op); writeJSON(FOUNDER_OPS, list); } catch (error) { writeJSON(file, pack); throw error; }
      return { ok: true, op: { id: op.id, at, op: op.op, target: op.target }, ...(closing ? { closed: ids } : {}), message: closing ? NAMES.ui.founderOpSaved : NAMES.ui.factReopened };
    });
    if (result?.ok) schedule(200);
    return result || { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  }
  const f02 = ['taskDone', 'taskCancel', 'taskRetitle', 'milestoneUndone', 'milestoneArchive', 'milestoneRestore', 'assumptionGrade', 'assumptionDrop'];
  // 乙2 單元 5：改先後（F14）、停做連新先後（F05）及其還原：在已疊加未合併操作的帳本上用同一計劃當刻核對（route-rules.mjs），不合即拒絕、不入隊列。
  // 基準：頁面一定要帶出題時的基準，而且要與現行相同（沒有帶或不同即過時，單元 9 甲）；隊列一律存伺服器當刻算的基準，外殼套用時再核一次。
  let routeAffected = [];
  if (body.op === 'routeOrder' || (body.op === 'restore' && value.of === 'routeOrder')) {
    const eff = applyFounderOps(state, pending), ms = eff.milestones || [], nameOf = id => (ms.find(m => m && m.id === id) || {}).short || '';
    if (body.op === 'restore') {
      if (typeof value.opId !== 'string' || !value.opId) return { ok: false, error: 'needOpId', message: NAMES.ui.f02NeedOpId };
      const entries = routeEntries(ms, value.opId);
      if (!entries.length) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
      const plan = routeRevert(ms, entries);
      routeAffected = plan.kept.map(k => ({ kind: 'milestone', id: k.id, title: nameOf(k.id), why: k.why, field: k.field, detail: NAMES.ui.routeOrderKept }));
      if (plan.problems.length) return { ok: false, error: plan.problems.every(p => p.why === 'nothing') ? 'changed' : 'invalid', affected: routeAffected, message: routeProblemText(plan.problems, ms) };
      opValue = { of: 'routeOrder', opId: value.opId };
    } else {
      const route = value.route && typeof value.route === 'object' && !Array.isArray(value.route) ? value.route : {};
      if (Object.keys(route).length > 60 || (value.stop != null && (typeof value.stop !== 'string' || value.stop.length > 120))) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
      const basis = orderBasis(ms);
      // 單元 9 甲：頁面一定要帶出題時的基準（routeInfo.orderBasis）；沒有帶或與現行不同即當過時拒絕，不再由伺服器補上現行基準（否則過時的頁面亦會照寫）
      if (!Array.isArray(value.basis) || JSON.stringify(value.basis) !== JSON.stringify(basis)) return { ok: false, error: 'stale', message: routeProblemText([{ id: '', why: 'stale' }], ms) };
      opValue = { route, ...(value.stop ? { stop: value.stop } : {}), basis };
      const plan = routeEdit(ms, opValue, { at: localIso() });
      if (plan.problems.length) return { ok: false, error: 'invalid', problems: plan.problems, message: routeProblemText(plan.problems, ms) };
    }
  }
  if (f02.includes(body.op) || (body.op === 'restore' && value.of !== 'routeOrder')) {
    const eff = applyFounderOps(state, pending);
    const registry = SCHEMA.FOUNDER_OPS;
    const row = registry.find(r => r.name === (body.op === 'restore' ? value.of : body.op) && r.undo === 'restore');
    const kind = row?.kind, records = kind === 'todo' ? eff.tasks : kind === 'milestone' ? eff.milestones : eff.company?.assumptions;
    const record = (records || []).find(r => r && r.id === body.target);
    const invalid = () => ({ ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid });
    if (body.op === 'restore') {
      const needOpId = () => ({ ok: false, error: 'needOpId', message: NAMES.ui.f02NeedOpId });
      if (value.of === 'cancelNext') {
        if (value.opId == null || value.opId === '') return needOpId();
        if (typeof value.opId !== 'string' || body.target !== 'nextAction') return invalid();
        const original = pending.find(p => p.id === value.opId && p.op === 'cancelNext' && p.target === 'nextAction') || (state.events || []).find(e => e.opId === value.opId && e.founderOp === 'cancelNext');
        if (!original) return invalid();
        const current = Object.hasOwn(value, 'station') ? nextActionRecordAt(eff, value.station) : eff.company?.nextExternalAction;   // 乙1 單元 5：按站
        if (!current || current.cancelledAt !== original.at) return { ok: false, error: 'changed', affected: [{ kind: 'nextAction', id: body.target, title: current?.text || '', why: 'changed', detail: NAMES.ui.f02RestoreChanged }] };
        opValue = { ...value, cancelledAt: original.at };
      } else {
      if (!row || !f02.includes(value.of)) return value.opId == null || value.opId === '' ? needOpId() : invalid();
      const field = row.fields[0];
      if (value.opId == null || value.opId === '') {
        const allowed = value.of === 'assumptionDrop' && record?.status === 'dropped' || value.of === 'taskCancel' && record?.status === 'cancelled' || value.of === 'milestoneArchive' && !!record?.archivedAt;
        const latest = allowed && (record.history || []).findLast(h => h.field === field && !h.stale);
        if (value.of === 'assumptionDrop' && latest?.source?.kind === 'overview' && latest.to === 'dropped') opValue = { of: 'assumptionDrop', overview: true };
        else {
          if (!latest || latest.source?.kind !== 'op' || !latest.source.id || JSON.stringify(latest.to) !== JSON.stringify(record[field])) return needOpId();
          opValue = { ...value, opId: latest.source.id };
        }
      } else if (typeof value.opId !== 'string') return invalid();
      const history = (record?.history || []).find(h => h.source?.kind === 'op' && h.source.id === opValue.opId && h.field === field && (h.op === value.of || pending.some(p => p.id === opValue.opId && p.op === value.of && p.target === body.target)));
      if (!opValue.overview && (!record || !history || JSON.stringify(record[field]) !== JSON.stringify(history.to))) return { ok: false, error: 'changed', affected: [{ kind: kind === 'todo' ? 'task' : kind, id: body.target, title: record?.title || record?.short || record?.text || '', why: 'changed', detail: NAMES.ui.f02RestoreChanged }] };
      if (value.of === 'milestoneRestore' && waitingOn(eff.milestones || [], body.target).length) return { ok: false, error: 'needRoute', message: NAMES.ui.routeStopNeedOrder };   // 乙2 單元 5：還原「恢復」＝再停做，同受 F05 約束
      }
    } else {
      if (!record) return invalid();
      if (body.op === 'taskDone' && (value.status !== 'done' || ['done', 'cancelled'].includes(record.status))) return invalid();
      if (body.op === 'taskCancel' && (value.status !== 'cancelled' || record.status === 'cancelled')) return invalid();
      if (body.op === 'taskRetitle') { const title = typeof value.title === 'string' ? value.title.trim() : ''; if (!title || title.length > 80 || hasContactInfo(title) || title === record.title) return invalid(); opValue = { title }; }
      if (body.op === 'milestoneUndone' && record.state !== 'done') return invalid();
      if (body.op === 'milestoneArchive' && (record.pathStatus !== 'confirmed' || record.archivedAt)) return invalid();
      // 乙2 單元 5（F05）：有站以 dependsOn 等這站，單獨停做即拒，要用改先後一併停做（routeOrder 帶 stop）；回覆列出等它的站
      if (body.op === 'milestoneArchive') { const waiting = waitingOn(eff.milestones || [], body.target); if (waiting.length) return { ok: false, error: 'needRoute', waiting: waiting.map(id => ({ id, title: ((eff.milestones || []).find(m => m && m.id === id) || {}).short || '' })), message: NAMES.ui.routeStopNeedOrder }; }
      if (body.op === 'milestoneRestore' && !record.archivedAt) return invalid();
      if (body.op === 'assumptionGrade' && (!NAMES.EV_KEYS.includes(value.grade) || value.grade === record.grade)) return invalid();
      if (body.op === 'assumptionDrop' && (value.status !== 'dropped' || record.status === 'dropped')) return invalid();
    }
  }
  if (ROLES_OP_NAMES.includes(body.op)) {
    // 節奏及暫停／恢復 Zero：隊列只存整理過的欄位。
    const r = checkRolesOp(body.op, body.target, value, state, { pending, today: localIso().slice(0, 10) });
    if (!r.ok) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
    opValue = r.value;
  } else if (body.op === 'peopleSync') {
    // 請 Zero 整理名單：只在公司概覽已確認、未有未答的整理題、未在整理中時接受；只記「已要求」，不寫名單
    const sync = (ds.people || {}).sync || { state: 'none' };
    if (body.target !== 'people' || !['idle', 'done'].includes(sync.state)) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  } else if (body.op === 'oppScan') {
    // 需求 P03 第④點（甲）「現在掃描」：與「現在開工」同一套跳過條件，加 AI 工具要能上網；會被跳過就不收，照實回原因（不開 AI）
    if (body.target !== 'opportunities') return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
    // 原因句寫明怎樣解決；不以英文字母開頭（頁面只顯示這類伺服器原因，desk.js apiError）
    const skip = runNowSkip(), why = { intakeNotComplete: 'oppScanNoOverview', overviewPending: 'oppScanNoOverview', pausedByFounder: 'oppScanPaused', autoStopped: 'oppScanAutoStopped', budgetExhausted: 'oppScanBudget', adapterNotCertified: 'oppScanNoCert' }[skip];
    if (skip) return { ok: false, error: 'skip', reason: skip, message: NAMES.ui[why] || NAMES.ui['skip_' + skip] || NAMES.ui.errGeneric };
    const cert = certified(ROOT, DIR.ledger);
    if (cert.host && webAccess(cert.host) === 'none') return { ok: false, error: 'skip', reason: 'noWeb', message: NAMES.ui.oppScanNoWeb };
    const scanning = (readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }).runs || []).some(r => r && r.kind === 'opportunities' && r.state === 'running');
    if ((state.oppScan || {}).requested || pending.some(item => item?.op === 'oppScan') || scanning) return { ok: false, error: 'stale', message: NAMES.ui.oppScanBusy };
  } else if (body.op === 'reschedule') {
    const na = Object.hasOwn(value, 'station') ? nextActionRecordAt(applyFounderOps(state, pending), value.station) : ds.nextAction;   // 乙1 單元 5：帶站即核對該站的動作
    if (body.target !== 'nextAction' || !na?.text || na.cancelledAt || !isDay(value.date)) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  } else if (body.op === 'cancelNext') {
    const na = Object.hasOwn(value, 'station') ? nextActionRecordAt(applyFounderOps(state, pending), value.station) : ds.nextAction;
    if (body.target !== 'nextAction' || !na?.text || na.cancelledAt) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  } else if (body.op === 'setNext') {
    if (body.target !== 'nextAction' || typeof value.text !== 'string' || !value.text.trim() || value.text.length > 200 || (value.date != null && !isDay(value.date)) || (value.milestoneId && !(ds.milestones || []).some(m => m.id === value.milestoneId && !m.archivedAt))) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  } else if (body.op === 'prepareFor') {
    // 需求 D19：在已疊加未合併操作的帳本上核對，該站仍可準備而且有未取消的動作才收
    if (body.target !== 'nextAction' || typeof value.station !== 'string' || !value.station || !listActions(applyFounderOps(state, pending)).some(a => a.milestoneId === value.station && a.prepare)) return { ok: false, error: 'invalid', message: NAMES.ui.prepareForInvalid };
  } else if (body.op === 'setInfo') {
    const page = readJSON(path.join(DIR.company, 'page.json'), null), confirmed = readJSON(path.join(DIR.ledger, 'confirmed.json'), null);
    // 清單編號按位置編（miss-N-v）：頁面開着時概覽重擬過，同一編號可以是另一項，頁版對不上即請創辦人重新載入
    if (body.pageId !== page?.page?.id) return { ok: false, error: 'stale', message: NAMES.ui.infoStale };
    const checked = validInfoEdit(page, confirmed, body.target, value);
    if (!checked) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
    infoPageId = checked.pageId; opValue = { text: checked.text };
  } else if (body.op === 'setGoal' || body.op === 'setOneLiner') {
    const goal = body.op === 'setGoal', text = typeof value.text === 'string' ? value.text.trim() : '';
    if (body.target !== (goal ? 'goal' : 'company') || !text || text.length > (goal ? 120 : 200) || (goal && (typeof value.endsOn !== 'string' || (value.endsOn !== '' && !isDay(value.endsOn))))) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
    opValue = goal ? { text, endsOn: value.endsOn } : { text };
  } else if (body.op === 'snooze') {
    if (!byId[body.target] || !isDay(value.until)) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  } else if (body.op === 'unsnooze' && !(ds.snoozed || []).some(item => item.id === body.target)) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  else if (body.op === 'setTarget') {
    const m = (ds.milestones || []).find(item => item.id === body.target);
    if ((value.date !== '' && (!isDay(value.date) || value.date < localIso().slice(0, 10))) || !m || m.archivedAt || m.state === 'done' || m.pathStatus === 'retired') return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  } else if (body.op === 'setTaskDue') {
    const task = (applyFounderOps(state, pending).tasks || []).find(item => item && item.id === body.target);
    if ((value.date !== '' && (!isDay(value.date) || value.date < localIso().slice(0, 10))) || !task || ownerKind(task.owner) === 'ai' || task.status === 'done' || task.status === 'cancelled' || task.column === 'done' || task.column === 'cancelled') return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  }
  else if (body.op === 'actorKind') {
    if (value.kind === 'team') {
      const role = typeof value.role === 'string' ? value.role.trim() : '';
      // 名單對話框字句在 NAMES.dash（覆核 K1）；每種拒絕各有代碼，網頁按代碼顯示（覆核 K2、K4）
      if (!role) return { ok: false, error: 'needRole', message: NAMES.dash.ppl_errNeedRole };
      if (role.length > ROLE_MAX) return { ok: false, error: 'roleTooLong', message: NAMES.dash.ppl_errRoleTooLong };
      if (hasContactInfo(role)) return { ok: false, error: 'roleContact', message: NAMES.dash.ppl_errRoleContact };
      if (!TEAM_TYPES.includes(value.teamType)) return { ok: false, error: 'needTeamType', message: NAMES.dash.ppl_errNeedTeamType };
      opValue = { kind: 'team', role, teamType: value.teamType, basisDate: localIso().slice(0, 10), basisFrom: 'founder' };
    } else if ('role' in value || 'teamType' in value) return { ok: false, error: 'invalid', message: NAMES.ui.founderOpInvalid };
  }
  // 名單改正（改名、類別、合併、不再接觸、成員狀態、工作負責人）：欄位白名單已在上面核對；這裏在「已疊加未合併操作」的帳本上試套一次，
  // 找不到對象、重名、聯絡方式（電郵／長串數字）、已合併、非在職成員等一律拒絕，不入隊列。隊列內只存整理過的欄位。
  if (ACTOR_OPS.includes(body.op)) {
    const eff = applyFounderOps(state, pending);
    const trial = applyActorOp({ company: eff.company || {}, tasks: eff.tasks || [], milestones: eff.milestones || [] }, body.op, { ...opValue, id: body.target, from: body.target });
    if (!trial.ok) return { ok: false, error: 'invalid', message: NAMES.ui['pbErr_' + trial.error] || NAMES.ui.founderOpInvalid };
    if (body.op === 'actorAliasRemove') {
      const actors = eff.company?.actors || [], actor = actors.find(a => a.id === resolveActorId(actors, body.target));
      if (typeof value.alias !== 'string' || !norm(value.alias) || !actor?.aliases?.some(a => norm(a) === norm(value.alias))) return { ok: false, error: 'invalid', message: NAMES.ui.pbErr_notAlias };
    }
    if (body.op === 'actorTeam') { const t = value.team && typeof value.team === 'object' ? value.team : {}; opValue = { team: Object.fromEntries(['type', 'state', 'owns'].filter(k => k in t).map(k => [k, t[k]])) }; }
  }
  if (['termAdd', 'termRename', 'termRemove'].includes(body.op)) {
    // 常用名稱表同樣先在已疊加的帳本試套；公司概覽只在新增時用來避免重複記錄。
    const eff = applyFounderOps(state, pending);
    const page = readJSON(path.join(DIR.company, 'page.json'), null), confirmed = readJSON(path.join(DIR.ledger, 'confirmed.json'), null);
    const trial = applyTermOp({ company: eff.company || {}, termSync: eff.termSync || {} }, body.op, { ...value, id: body.target }, { today: localIso().slice(0, 10), opId, overview: overviewLines(page, confirmed, readCanvas(DIR, { proto: ROOT }), eff) });
    if (!trial.ok) {
      const message = trial.reason === 'inList' ? NAMES.ui.term_errInList
        : trial.reason === 'full' ? NAMES.ui.term_errFull
          : trial.reason === 'aliasFull' ? NAMES.ui.term_errAliasFull
          : trial.reason === 'companyName' ? NAMES.ui.term_errCompany : trial.reason === 'duplicateName' ? NAMES.ui.term_errDuplicate
            : hasContactInfo(value.name) ? NAMES.dash.ppl_errContact : NAMES.ui.founderOpInvalid;
      return { ok: false, error: 'invalid', message };
    }
  }
  const op = { id: opId, at: localIso(), op: body.op, target: body.target, value: opValue, ...(infoPageId ? { pageId: infoPageId } : {}) };
  if (!appendFounderOp(op)) return { ok: false, error: 'busy', message: NAMES.ui.founderOpBusy };
  schedule(200);
  return { ok: true, op: { id: op.id, at: op.at, op: op.op, target: op.target }, ...(f02.includes(body.op) || body.op === 'restore' ? { affected: routeAffected } : {}), message: NAMES.ui.founderOpSaved };
}
/* ---------- 觀測來源（規劃書 4.12、4.9；設計稿 2026-10-28 第 3 節）：轉接層嘅唯讀觀測程式 ----------
   觀察範圍只限帳本 observe.folders[]（只存雜湊同顯示名，唔存路徑；系統頁經 /api/setup 增刪，外殼下次第一步寫入）。
   伺服器只將雜湊清單交入觀測程式；觀測程式自己列出宿主會話、按同一算法計工作資料夾雜湊再篩。
   按需要先觀測：監察台每次讀 /api/dashboard 先叫（最多每 5 秒一次、單飛）；2.5 秒未有結果就沿用上一次並標「觀測逾時」，
   觀測程式照跑完再更新（硬上限 12 秒）。結果只放記憶體同 /api/dashboard，唔寫帳本、唔寫日誌、唔寫任何檔。
   伺服器唔讀任何宿主檔案，只逐欄驗觀測程式交返嚟嘅固定欄位、遮蓋似金鑰字串、截斷。 */
// 觀測程式由轉接層提供（adapters/<宿主>/observe.mjs）：伺服器唔寫死任何宿主名，宿主名由觀測程式自己報（只收細楷英文字）。
// 測試用：SOS_OBSERVER 指向一個假觀測程式（同 SOS_ADAPTER 一樣只喺測試設定）
function observers() {
  if (process.env.SOS_OBSERVER) return [process.env.SOS_OBSERVER];
  const base = path.join(ROOT, 'adapters');
  return fs.readdirSync(base).map(d => path.join('adapters', d, 'observe.mjs')).filter(f => fs.existsSync(path.join(ROOT, f)));
}
const hostName = h => NAMES.dash['host_' + h] || h;
const KEYISH = /\b(sk|pk|rk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{12,}|\b[A-Za-z0-9+/_-]{32,}={0,2}/g;
const clean = (v, n) => String(v || '').replace(KEYISH, '〔已遮蓋〕').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
// 帳本 observe：{ folders: [{ hash, name }], off? }；外殼未套用嘅增刪檔（founder/desk/observe-<時間>.json）另計「等待套用」
const DESK = path.join(DIR.data, 'founder', 'desk');
function observeCfg() {
  const o = (readJSON(path.join(DIR.ledger, 'state.json'), null) || {}).observe || {};
  const folders = (Array.isArray(o.folders) ? o.folders : []).filter(f => f && /^[a-f0-9]{64}$/.test(String(f.hash || ''))).map(f => ({ hash: f.hash, name: clean(f.name, 40) || NAMES.dash.folderUnnamed }));
  let pending = 0; try { pending = fs.readdirSync(DESK).filter(f => /^observe-[\w-]+\.json$/.test(f)).length; } catch { }
  return { off: o.off === true, folders, pending };
}
let observed = { state: 'unavailable', problems: [], sessions: [], readAt: '' }, obsEvents = [], obsPrev = null, obsRun = null, obsStartedAt = 0, obsTimedOut = false;
function checkSession(s, host) {
  if (!/^[a-z]{2,12}$/.test(String(host || ''))) return null;
  if (!s || typeof s !== 'object' || !/^[a-f0-9]{8,32}$/.test(String(s.key || ''))) return null;
  const iso = x => /^\d{4}-\d{2}-\d{2}T[\d:.]+Z?$/.test(String(x || '')) ? x : '';
  const v = { key: host + '-' + s.key, host, kind: ['interactive', 'background'].includes(s.kind) ? s.kind : 'interactive', state: ['working', 'idle', 'stopped', 'unknown'].includes(s.state) ? s.state : 'unknown',
    title: typeof s.title === 'string' && s.title.length <= 2000 ? clean(s.title, 60) : '', latestRequest: typeof s.latestRequest === 'string' && s.latestRequest.length <= 4000 ? clean(s.latestRequest, 120) : '',
    lastActiveAt: iso(s.lastActiveAt), reportedAt: iso(s.reportedAt), reason: clean(s.reason, 40), child: s.child === true, isRun: s.isRun === true,
    taskIds: Array.isArray(s.taskIds) ? s.taskIds.filter(t => typeof t === 'string' && /^[\w-]{1,40}$/.test(t)).slice(0, 6) : [] };
  if (s.subagents && Number.isInteger(s.subagents.active) && s.subagents.active >= 0) v.subagents = { active: Math.min(99, s.subagents.active), windowMinutes: Math.min(60, Number(s.subagents.windowMinutes) || 5) };
  return v;
}
function runObserver(file, folders) {
  return new Promise(resolve => {
    const env = {};
    for (const [k, v] of Object.entries(process.env)) if (!/KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL|CLAUDECODE|CLAUDE_CODE/i.test(k)) env[k] = v;
    let out = '', done = false;
    const c = spawn(process.execPath, [path.resolve(ROOT, file)], { cwd: ROOT, env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const finish = r => { if (done) return; done = true; clearTimeout(t); resolve(r); };
    const t = setTimeout(() => { try { c.kill(); } catch { } finish({ timeout: true }); }, 12000);
    c.stdout.on('data', d => { out += d; if (out.length > 1e6) { try { c.kill(); } catch { } finish({ timeout: true }); } });
    c.on('error', () => finish(null));
    c.on('close', () => { try { finish(JSON.parse(out)); } catch { finish(null); } });
    // 只交雜湊同顯示名：路徑唔經本套任何檔或者程序參數
    c.stdin.end(JSON.stringify({ folders: folders.map(f => ({ hash: f.hash, name: f.name })) }));
  });
}
function noteObserved(prev, next, state) {
  const at = localIso(), name = s => hostName(s.host) + ' 會話「' + (s.title || NAMES.dash.sessionUnnamed) + '」';
  if (state === 'restricted' && observed.state !== 'restricted') obsEvents.unshift({ at, title: NAMES.dash.observeRestrictedEvent });
  if (prev) {
    const was = Object.fromEntries(prev.map(s => [s.key, s]));
    for (const s of next) {
      const p = was[s.key];
      if (!p) { if (s.state === 'working') obsEvents.unshift({ at, title: name(s) + '開始工作' }); continue; }
      if (p.state !== s.state) obsEvents.unshift({ at, title: name(s) + ({ working: '開始工作', idle: '轉為閒置', stopped: '已停止', unknown: '待核實' }[s.state] || '') });
      const a = p.subagents ? p.subagents.active : 0, b = s.subagents ? s.subagents.active : 0;
      if (a !== b && s.state === 'working') obsEvents.unshift({ at, title: name(s) + '：子代理 ' + b + ' 個' });
      delete was[s.key];
    }
    for (const s of Object.values(was)) obsEvents.unshift({ at, title: name(s) + '已結束' });
  }
  const from = Date.now() - 15 * 60000;
  obsEvents = obsEvents.filter(e => new Date(e.at).getTime() >= from).slice(0, 20);
}
async function observeTick(folders) {
  const res = await Promise.all(observers().map(f => runObserver(f, folders).then(r => ({ host: r && typeof r.host === 'string' ? r.host : path.basename(path.dirname(f)), r }))));
  const sessions = [], problems = [];
  let any = false, timedOut = false;
  for (const { host, r } of res) {
    if (r && r.unavailable) continue;
    any = true;
    if (r && r.timeout) { timedOut = true; continue; }
    if (!r || !r.ok || !Array.isArray(r.sessions)) { problems.push(hostName(host) + '：' + NAMES.dash.observeRestricted); continue; }
    for (const x of r.sessions.slice(0, 40)) { const v = checkSession(x, host); if (v) sessions.push(v); }
    for (const p of (r.problems || []).slice(0, 3)) problems.push(hostName(host) + '：' + clean(p, 30));
  }
  // 硬上限都逾時：沿用上一次結果，標「觀測逾時」
  if (timedOut && !sessions.length && !problems.length) { obsTimedOut = true; return; }
  const state = !any ? 'unavailable' : problems.length ? 'restricted' : 'ok';
  noteObserved(obsPrev, sessions, state);
  obsPrev = sessions;
  obsTimedOut = false;
  observed = { state, problems, sessions, readAt: localIso() };
}
// R-1（收起一批，2026-12-03）：觀察工作資料夾第一版收起（需求 L06；觀測程式讀 AI 工具的本機會話紀錄，屬私隱，減險未做）。
// 舊版設過觀察資料夾的帳本，伺服器亦不再開觀測程式（照「已關」處理）；增刪拒收；設定照存、程式留着。撤回：改回 false
const OBSERVE_RETIRED = true;
// 監察台讀回時叫：最多每 5 秒開一次觀測、單飛；最多等 2.5 秒
async function observeNow() {
  const cfg = observeCfg();
  if (OBSERVE_RETIRED || cfg.off) { obsPrev = null; return null; }
  if (!cfg.folders.length) { obsPrev = null; observed = { state: 'unavailable', problems: [], sessions: [], readAt: localIso() }; return observedView(cfg); }
  if (!obsRun && Date.now() - obsStartedAt >= 5000) {
    obsStartedAt = Date.now();
    obsRun = observeTick(cfg.folders).catch(() => { }).finally(() => { obsRun = null; });
  }
  if (obsRun) {
    const left = 2500 - (Date.now() - obsStartedAt);
    const done = left > 0 && await Promise.race([obsRun.then(() => true), new Promise(r => setTimeout(() => r(false), left))]);
    if (!done) obsTimedOut = true;
  }
  return observedView(cfg);
}
function observedView(cfg) {
  return { ...observed, timedOut: obsTimedOut, folders: cfg.folders.map(f => ({ hash: f.hash.slice(0, 12), name: f.name })), pending: cfg.pending, events: obsEvents };
}
// 外殼工作：持鎖而且程序仍在先算工作中（設計稿第 3 節；包括唔係由伺服器叫起嘅外殼，例如 node run.mjs --plain）
function shellAlive() {
  if (child) return true;
  try { const pid = Number(fs.readFileSync(path.join(DIR.ledger, '.lock'), 'utf8')); if (!pid) return false; process.kill(pid, 0); return true; } catch { return false; }
}
// 系統頁增刪觀察資料夾、開關觀測（4.9 /api/setup）：頁面交入嘅路徑只喺今次請求入面用嚟計雜湊同顯示名，唔寫入任何檔
function observeSetup(body) {
  if (OBSERVE_RETIRED) return [410, { error: 'retired', message: NAMES.dash.observeRetired }];
  let rec;
  if (body.op === 'add') {
    const dir = typeof body.path === 'string' ? body.path.trim() : '';
    if (!dir || dir.length > 1000 || !path.isAbsolute(dir)) return [400, { error: 'invalid', message: NAMES.dash.observePathInvalid }];
    let isDir = false; try { isDir = fs.statSync(dir).isDirectory(); } catch { }
    if (!isDir) return [400, { error: 'invalid', message: NAMES.dash.observePathMissing }];
    const name = clean(typeof body.name === 'string' && body.name.trim() ? body.name : path.basename(path.resolve(dir)), 40) || NAMES.dash.folderUnnamed;
    rec = { op: 'add', hash: folderHash(dir), name };
  } else if (body.op === 'remove') {
    const full = observeCfg().folders.find(f => typeof body.hash === 'string' && /^[a-f0-9]{12,64}$/.test(body.hash) && f.hash.startsWith(body.hash));
    if (!full) return [404, { error: 'not found', message: NAMES.dash.observeFolderGone }];
    rec = { op: 'remove', hash: full.hash };
  } else if (body.op === 'off' || body.op === 'on') rec = { op: body.op };
  else return [400, { error: 'invalid' }];
  fs.mkdirSync(DESK, { recursive: true });
  let name = 'observe-' + fileStamp() + '.json', n = 1;
  while (fs.existsSync(path.join(DESK, name))) name = 'observe-' + fileStamp() + '-' + (++n) + '.json';
  fs.writeFileSync(path.join(DESK, name), JSON.stringify({ ...rec, at: localIso() }) + '\n', { flag: 'wx' });
  schedule(200);
  return [202, { ok: true, pending: true }];
}

// 自動開工設定：節奏只經 founder-ops 交畀外殼合併；開關才由排程安裝程式寫批准紀錄。
function rhythmSetup(body) {
  if (!body || typeof body !== 'object' || Object.keys(body).some(k => !['action', 'value'].includes(k))) return [400, { error: 'invalid', message: NAMES.ui.rhythmInvalid }];
  if (isDemoInstance()) return [409, { error: 'demo', message: NAMES.ui.rhythmDemoDenied }];
  const value = body.value;
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !['runCadence', 'runTime', 'interviewWeekday'].includes(k)) || !['daily', 'weekdays', 'weekly'].includes(value.runCadence) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value.runTime || '')) || !Number.isInteger(value.interviewWeekday) || value.interviewWeekday < 1 || value.interviewWeekday > 7) return [400, { error: 'invalid', message: NAMES.ui.rhythmInvalid }];
  const state = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {};
  if (!state.company || !state.company.rhythm) return [409, { error: 'overview', message: NAMES.ui.rhythmNeedOverview }];
  const op = { id: newOpId(), at: localIso(), op: 'setRhythm', value: { runCadence: value.runCadence, runTime: value.runTime, interviewWeekday: value.interviewWeekday } };
  if (!appendFounderOp(op)) return [409, { error: 'busy', message: NAMES.ui.founderOpBusy }];   // 與其他寫入口同一句，主檔損壞時由 opsBrokenReply 改回壞檔一句
  schedule(200);
  return [202, { ok: true, message: NAMES.ui.rhythmSaved }];
}

let scheduleChild = null;
function scheduleSetup(body) {
  if (!body || typeof body !== 'object' || Object.keys(body).some(k => !['action', 'op'].includes(k)) || !['on', 'off'].includes(body.op)) return Promise.resolve([400, { error: 'invalid', message: NAMES.ui.rhythmInvalid }]);
  if (isDemoInstance()) return Promise.resolve([409, { error: 'demo', message: NAMES.ui.rhythmDemoDenied }]);
  const state = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {};
  if (body.op === 'on' && (!state.company || !state.company.rhythm || !overviewCurrent())) return Promise.resolve([409, { error: 'overview', message: NAMES.ui.overviewPending }]);
  if (scheduleChild) return Promise.resolve([409, { error: 'busy', message: NAMES.ui.rhythmBusy }]);
  const script = path.join(ROOT, 'adapters', 'scheduler', 'install-schedule.mjs');
  if (!fs.existsSync(script)) { say(NAMES.ui.rhythmSchedulerMissing); return Promise.resolve([500, { error: 'scheduler', message: NAMES.ui.rhythmSchedulerMissing }]); }
  return new Promise(resolve => {
    let out = '', err = '', done = false, scheduleTimeout = null;
    const finish = (code, failed = false) => {
      if (done) return; done = true; if (scheduleTimeout) clearTimeout(scheduleTimeout); scheduleChild = null;
      // 安裝程式嘅句子係寫畀 AI 對話；頁面上要叫人再按掣，唔係再講一句
      out = out.trim().replace(/再說一次「移除排程」/g, '再按一次移除').replace(/重新開機/g, '重新開啟電腦'); err = err.trim();
      // 頁面只收安裝程式嘅 stdout；stderr 只留喺伺服器診斷，避免把系統細節送到瀏覽器。
      if (failed || code !== 0) { say(NAMES.ui.rhythmScheduleFailed); return resolve([200, { ok: false, message: out || NAMES.ui.rhythmScheduleFailed }]); }
      return resolve([200, { ok: true, message: out }]);
    };
    try {
      scheduleChild = spawn(process.execPath, [script, body.op === 'on' ? '--register' : '--remove', '--data', DIR.data], { cwd: ROOT, env: cleanEnv(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      scheduleChild.stdout.on('data', d => { out += String(d); });
      scheduleChild.stderr.on('data', d => { err += String(d); });
      scheduleChild.on('error', () => finish(-1, true));
      scheduleChild.on('close', code => finish(code));
    } catch { return finish(-1, true); }
    scheduleTimeout = setTimeout(() => { try { scheduleChild.kill(); } catch { } finish(-1, true); }, 60000);
  });
}

// AI 做咗乜：讀 data/work/<run>/（永久保留）
function runResult(id) {
  if (!/^R[\w-]{1,40}$/.test(String(id || ''))) return null;
  const dir = path.join(DIR.work, id);
  const receipt = readJSON(path.join(dir, 'receipt.json'), null);
  if (!receipt) { const run = (readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }).runs || []).find(r => r.id === id); return run?.result ? { id, label: run.label || '', ...run.result, result: run.result } : null; }
  const meta = readJSON(path.join(dir, 'run.json'), {});
  const artifacts = (receipt.artifacts || []).slice(0, 5).filter(a => isOutputMd(a.file)).map(a => {
    let text = '';
    try { text = fs.readFileSync(path.join(dir, a.file), 'utf8').slice(0, 100000); } catch { }
    return { title: String(a.title || a.file), text, ...(Array.isArray(a.packMissing) && a.packMissing.every(s => typeof s === 'string') ? { packMissing: a.packMissing } : {}) };
  });
  // 2026-12-09 今日一頁頁面改版：run.json 標 dailyPage 而工作夾有 01-daily-page.json（run.mjs 照同一份資料寫），多帶 dailyPage 給畫面排「手作任務簡報」；讀不到或壞檔即不帶，畫面照舊用 Markdown 紙
  let dailyPage = null;
  if (meta && meta.dailyPage === true) { const j = readJSON(path.join(dir, '01-daily-page.json'), null); if (j && typeof j === 'object' && !Array.isArray(j) && j.version === 1 && Array.isArray(j.parts)) dailyPage = j; }
  // J3 單元 F（R4）：附不上的創辦人文件只取外殼寫的 run.json（Zero 交回的收據不算），成果底照列
  const docsLeft = (Array.isArray(meta && meta.docsLeft) ? meta.docsLeft : []).filter(x => x && typeof x.title === 'string').map(x => ({ title: x.title, why: String(x.why || '') }));
  return { id, label: meta.label || '', summary: String(receipt.summary || ''), artifacts, founderNext: Array.isArray(receipt.founderNext) ? receipt.founderNext.map(String) : [], ...(dailyPage ? { dailyPage } : {}), ...(docsLeft.length ? { docsLeft } : {}) };
}

const handler = async (req, res) => {
  try {
    if (!okHost(req.headers.host)) return send(res, 403, { error: 'host' });
    const url = new URL(req.url, home());
    const p = url.pathname;
    /* ---- 公開（不含公司資料）：認身份、認證探測、一次性連結 ---- */
    // 認身份：ask.mjs 搵開緊嘅伺服器、開機時同一資料夾檢查；只有版本、資料夾識別碼、實例、程序、忙碌
    if (req.method === 'GET' && p === '/api/health') return send(res, 200, { ok: true, version: SERVER_VERSION, root: ROOT_ID, instance: INSTANCE, pid: process.pid, busy: !!child });
    if (req.method === 'GET' && p === '/api/probe') {
      const token = url.searchParams.get('t') || '';
      if (!/^[a-f0-9]{36}$/.test(token)) return send(res, 400, 'invalid', 'text/plain');
      fs.mkdirSync(DESK_DIR, { recursive: true });
      fs.appendFileSync(path.join(DESK_DIR, 'probe-hits.log'), token + '\n'); return send(res, 200, 'ok', 'text/plain');
    }
    // 手機配對頁沒有公司資料：秘密只在網址片段，伺服器永遠看不到；/api/pair 只可經私人網段的額外監聽連入。
    if (req.method === 'GET' && p === '/pair') {
      if (!phoneMode || req.socket.localAddress?.replace(/^::ffff:/, '') !== phoneMode.address) return send(res, 404, { error: 'not found' });
      return send(res, 200, fs.readFileSync(path.join(ROOT, 'pair.html')), TYPES['.html']);
    }
    if (req.method === 'POST' && p === '/api/pair') {
      const source = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      if (!phoneMode || req.socket.localAddress?.replace(/^::ffff:/, '') !== phoneMode.address || !privateIPv4(source)) return send(res, 403, { error: 'origin' });
      if (!pairAllowed(req)) return send(res, 429, { error: 'rate', message: NAMES.ui.phoneRateLimited });
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'type' });
      const body = JSON.parse(await readBody(req, 4096) || '{}'), secret = String(body.secret || '');
      const valid = /^[a-f0-9]{64}$/.test(secret) && phoneMode.exp >= Date.now() && phoneMode.secret && crypto.timingSafeEqual(Buffer.from(secret), Buffer.from(phoneMode.secret));
      if (!valid) return send(res, 403, { error: 'pair', message: NAMES.ui.phonePairExpired });
      phoneMode.secret = ''; // 一次性：接受前也不能以同一秘密再換另一張通行證
      phoneUsed();
      const issued = issuePass(req, 'phone', 'pending');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Set-Cookie': `${PASS_COOKIE}=${issued.secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${PASS_DAYS * 86400}` });
      return res.end(JSON.stringify({ ok: true, code: issued.pass.confirmationCode, expiresAt: issued.pass.pendingExpiresAt }));
    }
    // AI 可以叫嘅：請伺服器打開一頁（由 ask.mjs 叫）。只限回環位址、冇 Origin 標頭（瀏覽器一定會帶）；回應唔含連結，所以叫嘅一方攞唔到通行證
    if (req.method === 'POST' && p === '/api/pass/open') {
      if (!LOOPBACK.includes(req.socket.remoteAddress) || req.headers.origin !== undefined) return refuse(req, res, url, 'origin');
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'type' });
      const body = JSON.parse(await readBody(req, 4096) || '{}');
      if (!PAGE_OK.test(String(body.page || ''))) return send(res, 400, { error: 'invalid' });
      return send(res, ...openPage(body.page, { noOpen: body.noOpen === true }));
    }
    // 與 Zero 的討論（ask.mjs --tell）：AI 對話交來的一件事。與上面開頁一樣只限回環位址、沒有 Origin（瀏覽器一定會帶）、JSON；
    // 只收三類（發生了一件事／請 Zero 做一件事／想改計劃）及固定四個欄位，來源固定記為 chat；之後的驗證與處理和網頁送出完全同一條路（receiveNote），
    // 所以同樣要公司概覽已確認、同樣的字數與附件規則，同樣只是放入收件匣，等 Zero 擬確認題、創辦人確認後才改紀錄。
    if (req.method === 'POST' && p === '/api/tell') {
      if (!LOOPBACK.includes(req.socket.remoteAddress) || req.headers.origin !== undefined) return refuse(req, res, url, 'origin');
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'type' });
      const body = JSON.parse(await readBody(req, 75 * 1024 * 1024) || '{}');
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !['type', 'text', 'date', 'files'].includes(k)) || (body.type !== undefined && !['event', 'adhoc', 'order'].includes(body.type))) return send(res, 400, { error: 'invalid', message: '要求類型或欄位不正確。' });
      // R-1 ④（2026-12-03）：「請 Zero 做一件事」第一版收起——ask.mjs 早已在本機拒收（2026-12-01），伺服器同樣拒收直接交此類，不寫收件匣
      if (body.type === 'adhoc') return send(res, 410, { error: 'retired', message: NAMES.ui.tellAskRetired });
      const result = await receiveNote(body, { source: 'chat' });
      if (!result.ok) return send(res, 400, result);
      schedule(); return send(res, 202, result);
    }
    // 兌換一次性連結：命中即作廢；呢個瀏覽器未有通行證先發新嘅（有就沿用，唔會每次開頁都多一部裝置）；之後 302 去目標頁
    const pm = /^\/pass\/([a-f0-9]{64})$/.exec(p);
    if (req.method === 'GET' && pm) {
      const v = openTokens.get(pm[1]); openTokens.delete(pm[1]);
      const headers = { Location: v && v.exp >= Date.now() ? pageUrl(v.page) : '/', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
      if (v && v.exp >= Date.now() && !passOf(req)) headers['Set-Cookie'] = `${PASS_COOKIE}=${issuePass(req).secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${PASS_DAYS * 86400}`;
      res.writeHead(302, headers); return res.end();
    }
    /* ---- 頁面殼同共用檔（唔含公司資料）：冇通行證都可以載入，頁面讀回收到 403 就顯示配對指引 ---- */
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/dashboard/inputs') { res.writeHead(302, { Location: INPUTS_HREF, 'Cache-Control': 'no-store' }); return res.end(); }
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/dashboard/ext' && EXT_RETIRED) { res.writeHead(302, { Location: '/dashboard', 'Cache-Control': 'no-store' }); return res.end(); }
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/dashboard/brain/scenario' && PRACTICE_RETIRED) { res.writeHead(302, { Location: '/dashboard/brain', 'Cache-Control': 'no-store' }); return res.end(); }
    const dm = /^\/dashboard\/([a-z]+)(?:\/([a-z]+))?$/.exec(p), dashTab = p === '/dashboard' ? 'overview' : dm && (!dm[2] || (dm[1] === 'brain' && BRAIN_PAGES.includes(dm[2]))) ? dm[1] : null;
    if ((req.method === 'GET' || req.method === 'HEAD') && dashTab && (dashTab === 'overview' || DASH_TABS.includes(dashTab))) {
      if (req.method === 'GET' && passOf(req) && shouldShowWelcome()) { res.writeHead(302, { Location: '/welcome', 'Cache-Control': 'no-store' }); return res.end(); }
      // 打開監察台公司現況：記低今次時間（「自上次查看以來」用上一次嘅時間）；只有已配對嘅瀏覽器先算「查看過」
      if (dashTab === 'overview' && req.method === 'GET' && passOf(req)) lastSeenPrev = touchLastSeen(DIR, SERVER_VERSION);
      return pageShell(res, path.join(ROOT, 'dashboard.html'), passOf(req));
    }
    // 新用戶第一次由首頁或監察台各頁入（J10 單元 1）：只限已配對、未設定、未有公司資料、未看過、不是示範先帶去入門頁。
    if (req.method === 'GET' && p === '/') {
      if (passOf(req) && shouldShowWelcome()) { res.writeHead(302, { Location: '/welcome', 'Cache-Control': 'no-store' }); return res.end(); }
      return pageShell(res, path.join(ROOT, 'ask.html'), passOf(req));
    }
    // 入門頁同監察台一樣先送頁殼；未配對就由頁面讀回後顯示配對指引，亦唔會留低已看紀錄。
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/welcome') {
      if (req.method === 'GET' && passOf(req)) markWelcomeSeen();
      return pageShell(res, WELCOME_FILE, passOf(req));
    }
    // 品牌角色 AI 團隊圖（品牌角色規格）：只送 assets/ 入面 crew-*.webp，冇就 404
    const am = /^\/assets\/(crew-[a-z0-9-]+\.webp)$/.exec(p);
    if ((req.method === 'GET' || req.method === 'HEAD') && am) {
      const f = path.join(ROOT, 'assets', am[1]);
      if (!fs.existsSync(f)) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': TYPES['.webp'], 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
      return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(f));
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && FILES[p]) {
      const f = path.join(ROOT, FILES[p]);
      return path.extname(f) === '.html' ? pageShell(res, f, passOf(req)) : send(res, 200, fs.readFileSync(f), TYPES[path.extname(f)]);
    }
    /* ---- 由此起全部只限創辦人：要有效通行證，否則 403 {error:'pass'}，乜都唔寫 ---- */
    const pass = passOf(req);
    if (!pass) return refuse(req, res, url, pendingOf(req) ? 'pending' : 'pass');
    if (pass.kind === 'phone' && phoneMode && req.socket.localAddress?.replace(/^::ffff:/, '') === phoneMode.address) phoneUsed();
    // J8（需求 L05）：手機只可看、作答及「交給 Zero」；系統設定連讀取亦不給手機
    const localOnly = () => send(res, 403, { error: 'local', message: NAMES.ui.err_local });
    if (pass.kind === 'phone' && (p === '/api/setup' || !['GET', 'HEAD'].includes(req.method) && !Object.hasOwn(PHONE_POST, p))) return localOnly();
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/company-logo') { const l = companyLogo(DIR); return l ? send(res, 200, fs.readFileSync(l.file), TYPES['.' + l.ext]) : send(res, 404, { error: 'not found' }); }
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/company-page.js') { const page = readJSON(path.join(DIR.company, 'page.json'), null); return page ? send(res, 200, 'window.STARTUP_OS_PAGE = ' + JSON.stringify(page).replace(/</g, '\\u003c') + ';', TYPES['.js']) : send(res, 404, { error: 'not found' }); }
    if (req.method === 'GET') {
      if (p === '/api/minutes') {
        if (isDemoData()) return send(res, 409, { error: 'demo', message: NAMES.ui.minDemo });
        const id = url.searchParams.get('id');
        if (id) return send(res, ...minutesView(id));
        return send(res, 200, { ok: true, items: listShown(DIR) });
      }
      if (p === '/api/intake') return send(res, 200, { ok: true, questions: INTAKE_QUESTIONS, questionsByBizType: Object.fromEntries(Object.keys(BIZ_TYPES).map(type => [type, intakeQuestions(type)])), bizTypes: Object.entries(BIZ_TYPES).map(([id, x]) => ({ id, label: x.label, example: x.example })), limits, ideate: ideateStatus() });
      if (p === '/api/canvas') return send(res, 200, { ok: true, ...readCanvas(DIR, { proto: ROOT }) });
      // J10 段二：公司概覽已確認版面的總頁及「目標及下一步」（唯讀；與公司現況同用 dashboardState，已套用未合併的單項修改）
      if (p === '/api/overview-master') return send(res, 200, { ok: true, ...overviewMaster(DIR), ...overviewRouteNow() });
      if (p === '/api/prefill') { const r = prefillStatus(url.searchParams.get('id')); return r ? send(res, 200, { ok: true, ...r }) : send(res, 404, { error: 'not found' }); }
       if (p === '/api/setup') return send(res, 200, { ok: true, tool: currentTool(DIR.ledger), hosts: hostList(), cert: certInfo(), aiStale: certStale(), certFailure: certFailure(), certify: certifyState(), devices: deviceList(pass), phone: phoneInfo() });
      if (p === '/api/status') return send(res, 200, { ...statusPayload(), ...(url.searchParams.get('reply') ? { track: trackReply(url.searchParams.get('reply')) } : {}) });
      // J1 F12：「交給 Zero」框按 @ 揀人的名單（只讀）
      if (req.method === 'GET' && p === '/api/people-pick') return send(res, 200, { people: pickList(readJSON(path.join(DIR.ledger, 'state.json'), {})) });
      if (p === '/api/sim' && SIM) return send(res, 200, { ok: true, sim: simInfo() });
      if (p === '/api/dashboard') {
        // 待決事項頁輪詢只用交付卡：不觀測、不回其他資料；計法與完整監察台相同
        if (url.searchParams.get('lite') === '1') return send(res, 200, { ok: true, deliveries: dashboardState(DIR, { cert: certInfo(), sim: simInfo() }).deliveries });
        // J2 U11：公司現況頁開着時的讀回記下「仍在」（每分鐘最多一次，不改「上次離開之後」的基準）；只限已配對瀏覽器
        if (url.searchParams.get('here') === '1' && passOf(req)) { const seenNew = touchSeenActive(DIR); if (seenNew) lastSeenPrev = seenNew; }
        const observedLive = await observeNow(), oc = observeCfg(), work = workStatus(DIR, { outerAlive: shellAlive(), pending: pendingFiles() });
        return send(res, 200, { ...dashboardState(DIR, { cert: certInfo(), busy: !!work.running, scheduler: SIM ? 'sim' : 'none', sim: simInfo(), lastSeen: lastSeenPrev, observed: observedLive, observeFolders: oc.folders.map(f => ({ hash: f.hash.slice(0, 12), name: f.name })), observePending: oc.pending, ext: extOverview(ROOT, DIR, localIso().slice(0, 10)) }), workStatus: work, observed: observedLive, devices: pass.kind === 'phone' ? [] : deviceList(pass), phone: pass.kind === 'phone' ? null : phoneInfo(), localOnly: pass.kind === 'phone', aiStale: certStale(), certFailure: certFailure(), ledger: ledgerHealth(DIR.ledger), version: SERVER_VERSION, instance: INSTANCE });
      }
      if (p === '/api/money') return send(res, 200, { ok: true, ...moneyView(DIR, { today: localIso().slice(0, 10), full: true }) });
      if (p === '/api/money/import') {
        const loaded = readImportBatch(DIR, url.searchParams.get('id')), batch = loaded.batch;
        if (!batch) return send(res, 404, { error: 'not found', message: NAMES.ui.mnyErrNotFound });
        const safe = { ...batch, file: { name: batch.file?.name || '', bytes: batch.file?.bytes || 0, sha256: batch.file?.sha256 || '' } };
        const money = readMoney(DIR), mainCurrency = money.mainCurrency || 'HKD';
        const undoPreview = batch.state === 'confirmed' ? { ...undoImportPreview(batch.id, money.records, mainCurrency), refundIds: planUndoImport(batch.id, money.records).refundIds || [] } : undefined;
        return send(res, 200, { ok: true, batch: safe, summary: importSummary(batch.rows, mainCurrency), ...(undoPreview ? { undoPreview } : {}) });
      }
      if (p === '/api/ext') return send(res, 200, { ok: true, items: listExtensions(ROOT, DIR, { crewPort: PORT }), drafts: listDrafts(DIR).map(draft => ({ ...draft, preview: applyEdits(draft.base, draft.baseRev, draft.edits) })), templates: extTemplateList(), aiReady: !!certInfo(), demo: isDemoData(), crewPort: PORT });
      if (p === '/api/ext/rows') {
        const result = readExtensionRows(ROOT, DIR, url.searchParams.get('folder'), url.searchParams.get('table'));
        return result.ok ? send(res, 200, { ok: true, rows: result.rows, problems: result.problems, bad: result.bad }) : send(res, 404, { error: 'not found', message: NAMES.ui.extErrNotFound });
      }
      // Founder Desk 待決事項頁：「今日要做的事」卡同「上次離開之後」；頁面第一次載入（seen=1）先記低今次時間，輪詢唔算
      // 一個殼嘅頁頭（決定二十五）：公司、三個業務指標、生意大腦等你處理數目；唔觀測、唔寫檔（Founder Desk 畫面每 5 秒讀一次）
      if (p === '/api/shell') { const ds = dashboardState(DIR, { cert: certInfo(), sim: simInfo() }), work = workStatus(DIR, { outerAlive: shellAlive(), pending: pendingFiles() }); return send(res, 200, { ok: true, company: ds.company, metrics: ds.metrics, brain: { waitCount: (ds.brain || {}).waitCount, items: ((ds.brain || {}).items || []).map(x => ({ id: x.id, status: x.status })) }, tele: ds.tele, freshness: ds.deck && ds.deck.freshness, sample: ds.sample, work, ledger: ledgerHealth(DIR.ledger), version: SERVER_VERSION, instance: INSTANCE }); }
      if (p === '/api/home') {
        if (url.searchParams.get('seen') === '1' && fs.existsSync(path.join(DIR.company, 'page.json'))) lastSeenPrev = touchLastSeen(DIR, SERVER_VERSION);
        const ds = dashboardState(DIR, { cert: certInfo(), lastSeen: lastSeenPrev });
        let fw = ''; try { fw = fs.readFileSync(path.join(ROOT, 'FIRST-WEEK.md'), 'utf8'); } catch { }
        const card = guideCard(fw, ds);
        const fallback = (ds.todo || [])[0] || null;
        const fallbackHref = fallback ? (fallback.kind === 'overview' ? '/proofread.html' : fallback.kind === 'schedule' ? fallback.href : '#/ask/' + fallback.id) : '';
        const back = ds.since && ds.since.awayDays >= 3 ? card && card.today ? { text: card.today, href: card.href, button: card.button } : fallback ? { text: fallback.text, href: fallbackHref, button: NAMES.ui.goAnswer } : null : null;
        // 0.40.0：最近交給 Zero 的事（最多 5 件，狀態由 dash-lib 的 inputStatus 算）、「現在開工」會做甚麼（只讀預覽）
        // J2 U1a：預覽與按鈕處理、外殼同一套跳過條件；會被跳過就停用並寫原因
        const runStatus = runNowSkip({ details: true }), skipNow = runStatus.skip, stopped = skipNow ? NAMES.ui['skip_' + skipNow] || NAMES.ui.errGeneric : '', requestPending = readJSON(RUN_NOW_REQUEST, null)?.workDay === ymd(clockNow());
        const allInputs = ds.inputs.all || [], failedInputs = allInputs.filter(input => input.status?.code === 'failed' || input.status?.retryQueued || input.status?.retrying);
        const inputLatest = {}, inputAbout = {}, openPackIds = new Set(listPacks(DIR).filter(p => p.open).map(p => p.id));
        for (const input of allInputs) if (input.via && !Object.hasOwn(inputLatest, input.via)) inputLatest[input.via] = { id: input.id, receivedAt: input.receivedAt };
        for (const input of allInputs) if (input.packId && openPackIds.has(input.packId) && !Object.hasOwn(inputAbout, input.packId)) inputAbout[input.packId] = { inputId: input.id, title: input.title, source: input.source };
        return send(res, 200, { ok: true, guide: ds.guide, card, nextAction: ds.nextAction || null, stations: (() => { try { const snap = readFounderOpsSnapshot(DIR); return stationPickOf(DIR, applyFounderOps(snap.state, snap.pending) || snap.state || {}, ds, ymd(clockNow())); } catch { return null; } })(), firstWeekDone: ds.firstWeekDone, since: ds.since ? { ...ds.since, back } : null,
          inputs: (ds.inputs.all || []).slice(0, 5), inputsTotal: (ds.inputs.all || []).length, inputsFailed: failedInputs.slice(0, 50), inputsFailedTotal: failedInputs.length, inputAbout, inputLatest, runNow: runNowPreview(ds, { busy: !!child, busyDaily: !!child && childArgs.includes('--type'), queued: requestPending && !(!!child && childArgs.includes('--type')), requestPending, stopped, skipReason: skipNow, budgetExhausted: runStatus.budgetExhausted, gaveUp: readJSON(path.join(DIR.ledger, 'run-now-gaveup.json'), null), today: ymd(clockNow()), freeWait: (() => { try { return freeWaitPreview(DIR, ymd(clockNow())); } catch { return ''; } })(), board: (() => { try { return boardFirstCount(DIR, ymd(clockNow())); } catch { return 0; } })(), freeDone: (() => { try { return freeDoneToday(DIR, ymd(clockNow())); } catch { return false; } })() }) });
      }
      // 回饋卡：一件交給 Zero 的事的完整視圖（原話、問題及答案、改動前後）；只讀
      if (p === '/api/input') {
        const id = String(url.searchParams.get('id') || '');
        const st = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}, input = (st.inputs || []).find(i => i && i.id === id);
        if (!input || !/^[\w-]{1,80}$/.test(id)) return send(res, 404, { error: 'not found' });
        const minutesOf = minutesForInput(id);
        return send(res, 200, { ok: true, input: { ...inputView(DIR, input, { packs: listPacks(DIR), runs: (readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }) || {}).runs || [], loadPack, loadAnswers }, { detail: true }), ...(minutesOf ? { minutes: minutesOf } : {}) } });
      }
      // 讀附件：只讀該筆輸入登記的檔（輸入編號＋序號，不收路徑）；解析後必須仍在 data 內且不是連結。PDF、圖片在瀏覽器開啟，其他類型下載
      if (p === '/api/input-file' || p === '/api/source-file') {
        const n = Number(url.searchParams.get('n'));
        let rel = '';
        if (p === '/api/input-file') {
          const st = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}, input = (st.inputs || []).find(i => i && i.id === String(url.searchParams.get('id') || ''));
          const f = input && Number.isInteger(n) && n >= 0 ? (input.files || [])[n] : '';
          const fi = input && Array.isArray(input.fileInfo) ? input.fileInfo.find(x => x && x.file === f) : null;
          rel = url.searchParams.get('text') === '1' ? (fi && fi.text) || '' : f || '';
        } else {
          const page = readJSON(path.join(DIR.company, 'page.json'), null), s = page && Number.isInteger(n) && n >= 0 ? (page.sources || [])[n] : null;
          rel = s && s.file || '';
        }
        let file = typeof rel === 'string' && rel ? resolveDataFile(DIR.data, rel) : null;
        // 公司概覽來源存檔只可以是封存資料夾內的普通檔（雙重防線：即使頁面上的 file 被寫成出界路徑，也不會讀到帳本或公司資料）
        if (file && p === '/api/source-file') { try { if (!fs.realpathSync(file).startsWith(fs.realpathSync(DIR.archive) + path.sep)) file = null; } catch { file = null; } }
        if (!file) return send(res, 404, { error: 'not found' });
        const ext = path.extname(file).slice(1).toLowerCase();
        const inline = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' }[ext] || (url.searchParams.get('text') === '1' ? 'text/plain; charset=utf-8' : '');
        const type = inline || { md: 'text/markdown; charset=utf-8', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8' }[ext] || 'application/octet-stream';
        const name = path.basename(file).replace(/^[\d-]+-(?:note-[a-z]+-file|intake|prefill)-\d+-/, '');
        const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'no-referrer',
          'Content-Disposition': (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(name) };
        if (!/^(application\/pdf)$/.test(type)) headers['Content-Security-Policy'] = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";
        res.writeHead(200, headers);
        return res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(file));
      }
      if (p === '/api/asks') {
        const ds = dashboardState(DIR), summary = pendingSummary(DIR);
        const annotate = item => ({ ...item, ...(summary.byPack[item.id] && (!item.kind || item.kind === 'ask') ? summary.byPack[item.id] : { counted: false, requiredLeft: 0, optionalIds: [] }) });
        return send(res, 200, { ok: true, pendingCount: summary.pendingCount, packs: listPacks(DIR).map(annotate), company: companyStatus(), todo: pendingTodo(DIR).map(annotate), snoozed: pendingSnoozed(DIR).map(annotate), brainPending: ds.brain && ds.brain.waitCount != null ? ds.brain.waitCount : (ds.brainTodo || []).length, helpInFlight: helpInFlight(), autoHandled: autoHandledInputs(readJSON(path.join(DIR.ledger, 'state.json'), {}), { now: clockNow().getTime() }) });
      }
      if (p === '/api/ask') {
        const pack = loadPack(DIR, url.searchParams.get('id'));
        let shown = pack && pack.type !== 'changeList' && factMergeOn() ? { ...pack, questions: (pack.questions || []).filter(question => !question.closed) } : pack;
        if (!shown || Object.hasOwn(shown, 'rolesSync')) return send(res, 404, { error: 'not found' });
        const answerStore = loadAnswers(DIR, shown.id);
        const amend = amendCapability(pack, answerStore, { demo: isDemoData() });
        if (!pack.sheet) return send(res, 200, { ok: true, pack: markVoidedProposals(shown, answerStore.answers), hash: packHash(pack), answers: answerStore.answers, amend });
        const { state, ctx, listed } = pendingContext(DIR);
        const packs = listed.map(entry => loadPack(DIR, entry.id)).filter(Boolean);
        const titles = Object.fromEntries(packs.map(item => [item.id, item.title || '']));
        const view = sheetView(pack, answerStore, state, ctx, { today: ctx.today, opsName: NAMES.ui.u02Ops, packTitles: titles });
        if (pack.type === 'changeList') {
          const changed = new Map((answerStore.sheetResult?.changed || []).filter(c => (c.reason === 'from' || c.reason === 'op') && (c.nowOp || c.now?.op)).map(c => [c.rowId, c]));
          shown = { ...shown, questions: shown.questions.map(q => {
            // 審閱丙 4：期地址已不合的每月一期行按現時的期重新給選項（請揀哪一期、必答），不再顯示舊地址而卡死
            const fresh = freshPeriodQuestion(q, state, { today: ctx.today, done: [...(answerStore.sheetResult?.applied || []), ...(answerStore.sheetResult?.skipped || [])] });
            if (fresh) return { ...fresh, needsDate: view.needsDate[q.id] };
            const revised = changed.get(q.id);
            return { ...q, ...(revised ? { row: { ...q.row, op: revised.nowOp || revised.now.op, from: revised.nowOp ? revised.now : revised.now.from } } : {}), mustDecide: view.mustDecide[q.id], mustAnswer: view.mustAnswer[q.id], needsDate: view.needsDate[q.id] };
          }) };
        }
        let current = pack.id; const visited = new Set([current]);
        while (true) {
          const next = packs.find(item => item.sheet?.revisionOf === current && !visited.has(item.id));
          if (!next) break; current = next.id; visited.add(current);
        }
        const supplement = supplementState(pack, current !== pack.id);
        // J1 單元 13 補：每週訪問及會後紀錄的單類型固定，作答頁不給「改」
        const sheetInput = pack.sheet?.inputId ? ((readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).inputs || []).find(item => item?.id === pack.sheet.inputId) : null;
        return send(res, 200, { ok: true, pack: shown, hash: packHash(pack), answers: answerStore.answers, amend,
          ...(Object.hasOwn(answerStore, 'sheet') ? { sheet: answerStore.sheet } : {}),
          ...(Object.hasOwn(answerStore, 'sheetResult') ? { sheetResult: answerStore.sheetResult } : {}),
          ...(current !== pack.id ? { supersededBy: current } : {}),
          ...(supplement ? { supplement } : {}), ...(sheetInput && typeFixed(sheetInput) ? { typeFixed: true } : {}), dateGate: view.dateGate, refs: view.refs, choices: view.choices });
      }
      if (p === '/api/log') {
        const cache = new Map(), demo = isDemoData();
        // J5 單元 A：確認單屬已撤回的輸入，答案標明隨撤回不生效（與撤回時收起題目同一套連結）
        const inputs = readJSON(path.join(DIR.ledger, 'state.json'), {})?.inputs || [];
        const withdrawnInput = pack => [pack?.sheet?.inputId, pack?.realEvent?.inputId, pack?.request?.noteId ? 'in-' + pack.request.noteId : ''].some(id => !!id && inputs.some(i => i?.id === id && i.status === 'withdrawn'));
        const entries = readLog(DIR, 500).map(entry => {
          if (entry.source !== 'ask') return entry;
          if (!cache.has(entry.packId)) {
            const pack = loadPack(DIR, entry.packId);
            cache.set(entry.packId, pack ? { cap: amendCapability(pack, loadAnswers(DIR, pack.id), { demo }), withdrawn: withdrawnInput(pack) } : { cap: {}, withdrawn: false });
          }
          const { cap, withdrawn } = cache.get(entry.packId);
          return { ...entry, amendable: !withdrawn && cap[entry.qid]?.ok === true, ...(withdrawn ? { withdrawn: true } : {}) };
        });
        // total：全部決定條數；畫面只列最近 500 條，較早的寫明另有幾項（N-085）
        return send(res, 200, { ok: true, entries, total: logTotal(DIR) });
      }
      // 情景演練：場景、練習紀錄、可以練嘅現實行動
      if (p === '/api/practice') {
        // J3 單元 B（Fable 審閱第 1 項）：照已套用創辦人待處理操作的帳本（與日程同一來源），剛按停做、完成或取消的即時反映
        const snapP = readFounderOpsSnapshot(DIR), st = applyFounderOps(snapP.state, snapP.pending) || {};
        // K-13：由對方去做、仍在等對方（waitFor external 而未收到回覆）的工作不是創辦人要親身做的事，不列；條件同 dash-lib waitOf（received 即等完），看板照寫等候
        // J3 單元 B（OD-34）：不列不活躍（已撤回、封存或待處理）里程碑名下的工作；有日子的每行帶去業務路徑的連結：連了里程碑的捲到該里程碑卡（卡上列有日子的創辦人工作），沒有連的開業務路徑頁（日程有完成、改期）；J7：沒有日子的同樣開業務路徑頁（日程尾「未定日期」一組）
        const pathHrefOf = t => t.dueAt && t.milestoneId ? '/dashboard/path#' + encodeURIComponent(t.milestoneId) : '/dashboard/path';
        const actions = (st.tasks || []).filter(t => ownerKind(t.owner) === 'founder' && t.status !== 'done' && t.status !== 'cancelled' && !(t.waitFor && t.waitFor.kind === 'external' && !t.waitFor.received) && !taskUnderInactiveMilestone(st, t)).map(t => ({ id: t.id, title: t.title, dueAt: t.dueAt || '', scenarioId: t.scenarioId || '', ...(pathHrefOf(t) ? { pathHref: pathHrefOf(t) } : {}) }));
        return send(res, 200, { ok: true, counterparts: counterpartsOf(DIR).map(p => ({ id: p.id, name: p.name, reviewKeys: [...new Set(p.review.map(w => w.personaKey).filter(Boolean))] })), scenarios: listScenarios(DIR).map(s => ({ id: s.id, title: s.title, counterpart: s.counterpart, date: s.date || '', forTaskId: s.forTaskId || '' })), sessions: listSessions(DIR), actions, ai: !!certified(ROOT, DIR.ledger).host, preparing: preparingPractice() });
      }
      // 紅藍對打：開一場要嘅選項、全部場次；一場嘅舞台資料（同監察台同一套計法）
      if (p === '/api/debate' || p === '/api/debate/match') {
        const src = brainSource(DIR), reveal = src && src.kind === 'demo' ? readJSON(path.join(src.dir, 'reveal.json'), null) : null;
        const all = listMatches(DIR, src, { reveal });
        if (p === '/api/debate/match') { const v = all.find(x => x.id === url.searchParams.get('id')); return v ? send(res, 200, { ok: true, match: { ...v, matches: all.map(summaryOf) } }) : send(res, 404, { error: 'not found' }); }
        const st = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {};
        const routes = [...new Map(all.filter(v => v.synthesis).flatMap(v => v.synthesis.routes).map(r => [r.id, { id: r.id, name: r.name }])).values()];
        const starting = fs.readdirSync(DIR.inbox).filter(f => isInboxNoteOf(f, 'debate-start')).length;
        return send(res, 200, { ok: true, types: TOPIC_TYPES.map(t => ({ id: t, seats: SEATS[t], format: formatFor(t), passes: passesFor(formatFor(t)).length, plan: planOf(formatFor(t)) })), levels: LEVELS,
          matches: all.map(summaryOf), suggestedSeat: [...all].reverse().find(m => m.suggestedSeat)?.suggestedSeat || null, routes, milestones: (st.milestones || []).filter(m => m.pathStatus === 'confirmed').sort((a, b) => (a.order || 0) - (b.order || 0)).map(m => ({ id: m.id, name: m.short || m.title })),
          ai: !!certified(ROOT, DIR.ledger).host, company: companyStatus(), starting });
      }
      if (p === '/api/debate/live') {
        const src = brainSource(DIR), reveal = src && src.kind === 'demo' ? readJSON(path.join(src.dir, 'reveal.json'), null) : null;
        const id = String(url.searchParams.get('id') || ''), v = /^D[\w-]{1,40}$/.test(id) ? loadMatch(DIR, src, id, { reveal }) : null; // 只讀這一場，不重算全部場次
        return v ? send(res, 200, { ok: true, live: liveOf(DIR.sandbox, v, { now: clockNow() }) }) : send(res, 404, { error: 'not found' });
      }
      if (p === '/api/practice/scenario') { const s = loadScenario(DIR, url.searchParams.get('id')); return s ? send(res, 200, { ok: true, scenario: s }) : send(res, 404, { error: 'not found' }); }
      if (p === '/api/practice/session') { const s = loadSession(DIR, url.searchParams.get('id')); return s ? send(res, 200, { ok: true, session: s, scenario: loadScenario(DIR, s.scenarioId) }) : send(res, 404, { error: 'not found' }); }
      if (p === '/api/run') { const r = runResult(url.searchParams.get('id')); return r ? send(res, 200, { ok: true, run: r }) : send(res, 404, { error: 'not found' }); }
    }
    if (req.method === 'POST' && p === '/api/minutes') {
      const loopback = pass.kind === 'browser' && LOOPBACK.includes(req.socket.remoteAddress) && loopbackOrigin(req.headers.origin);
      if (!loopback) return refuse(req, res, url, 'origin');
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'type' });
      if (isDemoData()) return send(res, 409, { error: 'demo', message: NAMES.ui.minDemo });
      // R-1（2026-12-03）：會議紀錄頁面第一版收起——預檢、講者、草稿等寫入一律拒收（不建登記、不開 AI）；逐字稿請在 AI 工具說「轉會議紀錄」（I02）
      if (MINUTES_PAGE_RETIRED) return send(res, 410, { error: 'retired', message: NAMES.ui.minutesRetired });
      const body = JSON.parse(await readBody(req, 75 * 1024 * 1024) || '{}');
      const [code, result, kickMinutes] = await receiveMinutes(body);
      if (kickMinutes) schedule();
      return send(res, code, result);
    }
    if (req.method === 'POST' && p === '/api/money') {
      const loopback = pass.kind === 'browser' && LOOPBACK.includes(req.socket.remoteAddress) && loopbackOrigin(req.headers.origin);
      if (!loopback) return refuse(req, res, url, 'origin');
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'type' });
      if (isDemoData()) return send(res, 409, { error: 'demo', message: NAMES.ui.mnyDemo });
      const body = JSON.parse(await readBody(req, 75 * 1024 * 1024) || '{}');
      if (MONEY_IMPORT_RETIRED && MONEY_RETIRED_ACTIONS.has(body.action)) return send(res, 410, { error: 'retired', message: NAMES.ui.mnyImportRetired });
      const result = receiveMoney(body), code = result.ok ? 202 : ['busy', 'stale'].includes(result.error) ? 409 : 400;
      return send(res, code, result);
    }
    if (req.method === 'POST' && p === '/api/ext') {
      const loopback = pass.kind === 'browser' && LOOPBACK.includes(req.socket.remoteAddress) && loopbackOrigin(req.headers.origin);
      if (!loopback) return refuse(req, res, url, 'origin');
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'type' });
      if (EXT_RETIRED) return send(res, 410, { error: 'retired', message: NAMES.ui.extRetired });
      if (isDemoData()) return send(res, 409, { error: 'demo', message: NAMES.ui.extDemo });
      const body = JSON.parse(await readBody(req, 64 * 1024) || '{}');
      const result = await receiveExt(body), code = result.ok ? 202 : ['busy', 'stale', 'noAi'].includes(result.error) ? 409 : 400;
      return send(res, code, result);
    }
    if (req.method === 'POST' && (p === '/api/submit' || p === '/api/retry' || p === '/api/ledger-restore' || p === '/api/setup' || p === '/api/intake' || p === '/api/ideate' || p === '/api/canvas' || p === '/api/input-reread' || p === '/api/practice' || p === '/api/logo' || p === '/api/founder-op' || p === '/api/source-url' || p === '/api/celebrations/seen' || (p === '/api/asks/reopen' && factMergeOn()) || (p === '/api/sim' && SIM))) {
      // 本機專用操作不能靠 LAN Origin 或手機通行證升格：三個條件缺一不可。
      const loopback = pass.kind === 'browser' && LOOPBACK.includes(req.socket.remoteAddress) && loopbackOrigin(req.headers.origin);
      const phone = pass.kind === 'phone' && !!phoneMode && privateIPv4(req.socket.remoteAddress) && req.socket.localAddress?.replace(/^::ffff:/, '') === phoneMode.address && okOrigin(req.headers.origin);
      if (!loopback && !phone) return refuse(req, res, url, 'origin');
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'type' });
      const phoneGate = phone ? { hash: passFromCookie(req)?.hash || '', generation: phoneMode?.generation } : null;
      const body = JSON.parse(await readBody(req, (p === '/api/intake' || p === '/api/ideate' ? 75 * 1024 * 1024 : p === '/api/logo' ? 2 * 1024 * 1024 : 32 * 1024)) || '{}');
      // 半截手機請求在讀 body 期間可被撤銷；讀完後、套用任何動作前必須以同一代手機模式重驗。
      if (phone && !currentPhonePass(req, phoneGate)) return send(res, 403, { error: 'pass' });
      if (phone && !PHONE_POST[p](body || {})) return localOnly();
      if (p === '/api/celebrations/seen') return send(res, ...claimCelebration(body.id));
      if (p === '/api/asks/reopen') { const result = reopenFactQuestion(body); return send(res, result.ok ? 200 : ['busy', 'stale', 'demo', 'superseded'].includes(result.error) ? 409 : 400, result); }
      if (p === '/api/source-url') { const result = fixSourceUrl(body); return send(res, result.ok ? 200 : result.error === 'stale' ? 409 : 400, result); }
      if (p === '/api/founder-op') { const result = founderOp(body); return send(res, result.ok ? 202 : ['busy', 'changed', 'stale', 'demo', 'superseded', 'skip'].includes(result.error) ? 409 : 400, result); }
      if (p === '/api/canvas') { const result = canvasAction(body); return send(res, result.ok ? 202 : ['busy', 'stale'].includes(result.error) ? 409 : 400, result); }
      if (p === '/api/ideate') { const result = await receiveJourney(body); if (!result.ok) return send(res, result.error === 'busy' || result.error === 'stale' ? 409 : 400, result); schedule(200); return send(res, 202, result); }
      if (p === '/api/input-reread') return send(res, ...await rereadInput(body));
      if (p === '/api/practice') return send(res, ...await practiceAction(body));
      if (p === '/api/logo') return send(res, ...saveLogo(body));
      if (p === '/api/sim') return send(res, ...(body.action === 'advance' ? simAdvance() : body.action === 'ai' ? simSetAI(body.mode) : [400, { error: 'invalid' }]));
      if (p === '/api/intake') { if (Object.hasOwn(body, 'supplementOf') && (body.kind !== 'note' || body.type !== 'event')) return send(res, 400, { error: 'invalid', message: NAMES.ui.mnyPackChanged }); const result = body.kind === 'note' ? await receiveNote(body, { channel: phone ? 'phone' : 'web' }) :body.kind === 'prefill' ? await receivePrefill(body) : await receiveIntake(body); if (!result.ok) return send(res, result.error === 'busy' ? 409 : result.error === 'retired' ? 410 : 400, result); schedule(); return send(res, 202, result); }
      if (p === '/api/setup') {
        if (body.action === 'observe') return send(res, ...observeSetup(body));
        if (body.action === 'rhythm') return send(res, ...rhythmSetup(body));
        if (body.action === 'schedule') return send(res, ...await scheduleSetup(body));
        if (body.action === 'phone-open') return send(res, ...await openPhoneMode());
        if (body.action === 'phone-close') return send(res, ...await closePhoneMode());
        if (body.action === 'phone-accept') return send(res, ...decidePhone(body.id, true));
        if (body.action === 'phone-reject') return send(res, ...decidePhone(body.id, false));
        // 撤銷一部已配對裝置（只限已配對嘅本機瀏覽器可按；撤銷自己嗰部之後，呢個瀏覽器下一次讀回就會見到配對指引）
        if (body.action === 'revoke') return send(res, ...revokePass(body.id));
        if (body.action === 'openDemo') {
          if (Object.keys(body).some(k => k !== 'action')) return send(res, 400, { error: 'invalid' });
          return send(res, ...openDemo());
        }
        if (body.action === 'openFolder' || body.action === 'runNow') {
          if (Object.keys(body).some(k => k !== 'action' && !(k === 'station' && body.action === 'runNow'))) return send(res, 400, { error: 'invalid' });
          if (body.action === 'openFolder') {
            // 只開固定嘅收件匣；測試同無畫面環境（SOS_NO_OPEN）唔開
            if (process.env.SOS_NO_OPEN) return send(res, 200, { ok: true, opened: false });
            const cmd = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
            try { spawn(cmd, [DIR.inbox], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); } catch { return send(res, 500, { error: 'open' }); }
            return send(res, 200, { ok: true, opened: true });
          }
          // 需求 D19：為指定一站再準備一份。只收今日準備位置上的那一站（畫面先「先準備這一站」才有這個按鈕）；頁面過時就請他重新載入
          if ('station' in body) {
            const snap = readFounderOpsSnapshot(DIR), now = applyFounderOps(snap.state, snap.pending) || snap.state || {};
            if (typeof body.station !== 'string' || !body.station || !preparing(now, body.station)) return send(res, 409, { error: 'station', message: NAMES.ui.prepareNowMoved });
          }
          // J2 U1a：與外殼同一套跳過條件；會被跳過就不開工，照實回原因
          const skip = runNowSkip();
          if (skip) return send(res, 409, { error: ['pausedByFounder', 'autoStopped'].includes(skip) ? 'stopped' : 'skip', reason: skip, message: NAMES.ui['skip_' + skip] || NAMES.ui.errGeneric });
          // 外殼被伺服器以外的程序佔用亦當作忙：保留要求，鎖放開才開
          const decision = runNowDecision({ busy: !!child || shellLockAlive(DIR.ledger), busyDaily: !!child && childArgs.includes('--type') });
          if (decision === 'busy') return send(res, 409, { error: 'busy', message: NAMES.ui.runNowBusy });
          // 要求檔只有一個：未被外殼接手的帶站要求不會被其後的普通要求蓋掉（帶站的為準）
          const waiting = readJSON(RUN_NOW_REQUEST, null), station = body.station || (waiting && waiting.workDay === ymd(clockNow()) && waiting.station) || '';
          writeJSON(RUN_NOW_REQUEST, { at: localIso(clockNow()), workDay: ymd(clockNow()), kicks: 0, ...(station ? { station } : {}) });
          if (decision === 'queue') { if (!child) runQueuedNow({ counted: false }); return send(res, 202, { ok: true, queued: true, message: NAMES.ui.runNowQueued }); }
          kick(['--type', 'on-demand', '--trigger', 'manual']);
          return send(res, 202, { ok: true });
        }
        if (body.action !== 'certify' || !hosts(ROOT).some(h => h.id === body.host)) return send(res, 400, { error: 'invalid' });
        if (certChild) return send(res, 409, { error: 'busy' });
        const started = startCertification(body.host);
        if (started === 'limit') return send(res, 429, { error: 'limit', message: NAMES.t('certDailyLimit', { n: CERT_DAILY_MAX }) });
        if (!started) return send(res, 500, { error: 'start', message: NAMES.ui.errGeneric });
        return send(res, 202, { ok: true });
      }
      // J9（OD-12）：用上一份帳本恢復，只限這部電腦
      if (p === '/api/ledger-restore') {
        if (child) return send(res, 409, { error: 'busy', message: NAMES.ui.founderOpBusy });
        const r = restoreLedger(DIR);
        if (!r.ok) return send(res, 409, { error: r.error, message: r.error === 'healthy' ? NAMES.ui.j9LedgerHealthy : r.error === 'busy' ? NAMES.ui.founderOpBusy : r.error === 'locked' ? NAMES.ui.j9LedgerLocked : NAMES.ui.j9LedgerNoPrev });
        say(`已用上一份帳本恢復（${r.at}）；壞檔留底 ${r.kept}；重新套用 ${r.again} 張單，放回 ${r.back} 件來件`); heldSaid = ''; stalls = 0; schedule(200);
        return send(res, 200, { ok: true, at: r.at });
      }
      if (p === '/api/retry') {
        const allRuns = readJSON(path.join(DIR.ledger, 'status.json'), { runs: [] }).runs || [];
        const retryFile = path.join(DIR.ledger, 'retry-requested'), queued = readJSON(retryFile, null) || {};
        // J9：按輸入重試——這件事沒有可重試的工作（工作紀錄已不在，或最近一次不是失敗）。按鍵時再核一次證據，正在做或已排隊的不收；同一件最多三次
        if (!body.runId && body.inputId) {
          const st = readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}, input = (st.inputs || []).find(i => i && i.id === body.inputId);
          if (!input) return send(res, 404, { error: 'not-found', message: '找不到這項工作，可能已被較新的紀錄取代。請重新載入頁面再看。' });
          const now = inputView(DIR, input, { packs: listPacks(DIR), runs: allRuns, state: st }).status;
          if (now.code !== 'failed') return send(res, 409, { error: 'not-failed', message: '這項工作沒有失敗，不需要重試。' });
          if (now.sourceGone) return send(res, 409, { error: 'source', message: NAMES.ui.j9SourceGone });
          if ((input.retries || 0) >= 3) return send(res, 409, { error: 'retry-limit', message: '這項工作已重試 3 次仍未成功，不會再重試。請到系統頁檢查 AI 工具，或改用其他做法。' });
          writeJSON(retryFile, { ...queued, inputIds: [...new Set([...(queued.inputIds || []), input.id])], at: localIso() });
          schedule(200); return send(res, 200, { ok: true });
        }
        // 沒有指明哪一件：沿用舊做法，取最近一件失敗或等待中的工作
        const failed = body.runId ? allRuns.find(r => r.id === body.runId) : allRuns.find(r => r.state === 'failed' || r.state === 'waiting');
        // J1 單元 3（N-076）：只可重試存在、而且失敗或等待中的工作；不存在或已完成的不寫重試要求
        if (!failed) return send(res, 404, { error: 'not-found', message: '找不到這項工作，可能已被較新的紀錄取代。請重新載入頁面再看。' });
        if (failed.state !== 'failed' && failed.state !== 'waiting') return send(res, 409, { error: 'not-failed', message: '這項工作沒有失敗，不需要重試。' });
        if (failed?.errorCode?.startsWith('amend-')) return send(res, 409, { error: failed.errorCode, message: failed.error || NAMES.ui.amUnavailable });
        // J1 單元 2：出錯時被移到 ledger/held/ 的交入，重試＝放回原處，由外殼照常再處理一次（另有新的工作紀錄）
        if (Array.isArray(failed?.held) && failed.held.length) {
          let restored = 0;
          for (const h of failed.held) {
            const name = String(h && h.file || '');
            if (!name || path.basename(name) !== name) continue;
            const from = path.join(DIR.ledger, 'held', name), to = path.join(h.from === 'replies' ? DIR.replies : DIR.inbox, name);
            if (fs.existsSync(from) && !fs.existsSync(to)) { fs.renameSync(from, to); restored++; }
          }
          if (restored) { schedule(200); return send(res, 200, { ok: true, restored }); }
        }
        // J1 單元 3（N-200）：同一件工作（連其重試）最多重試 3 次，之後要創辦人改用其他做法，AI 不再為它啟動
        const byId = new Map(allRuns.map(r => [r.id, r])), rootOf = r => { let x = r, n = 0; while (x.retryOf && byId.has(x.retryOf) && n++ < 50) x = byId.get(x.retryOf); return x.retryOf || x.id; };
        const root = rootOf(failed), tries = allRuns.filter(r => r.retryOf && !r.resumes && rootOf(r) === root).length;
        if (tries >= 3) return send(res, 409, { error: 'retry-limit', message: '這項工作已重試 3 次仍未成功，不會再重試。請到系統頁檢查 AI 工具，或改用其他做法。' });
        // J1 單元 3（N-076）：兩件工作先後按重試，加入同一份清單，不互相覆蓋
        const runIds = [...new Set([...(Array.isArray(queued.runIds) ? queued.runIds : queued.runId ? [queued.runId] : []), failed.id])];
        writeJSON(retryFile, { ...queued, runId: undefined, runIds, at: localIso() });
        schedule(200);
        return send(res, 200, { ok: true });
      }
      const reply = typeof body.text === 'string' ? parseFounderReply(body.text) : null;
      if (body.kind === 'ask-answer' && (!reply?.ok || reply.head.kind !== body.kind || reply.head.ref !== body.ref)) { say('拒收問題包答案：header-or-format'); return send(res, 400, { error: 'answer-identity', message: NAMES.ui.errAnswerIdentity }); }
      if (!KINDS.includes(body.kind) || !/^[\w-]{1,80}$/.test(String(body.ref || '')) || !reply?.ok ||
        reply.head.kind !== body.kind || reply.head.ref !== body.ref) return send(res, 400, { error: 'invalid' });
      // 手機可以採用預設，但不得藉一般回覆改寫 G7 權限或 G8 經營節奏。
      if (phone && changesLocalOnly(body, reply)) return localOnly();
      // 收之前先核對：問題包要喺呢度（舊分頁、測試分頁送嚟嘅唔收，免得收咗先失敗）
      const askPack = body.kind === 'ask-answer' ? loadPack(DIR, body.ref) : null;
      if (body.kind === 'ask-answer' && (!askPack || Object.hasOwn(askPack, 'rolesSync'))) return send(res, 404, { error: 'pack-not-here', message: '此問題包已不在此處，可能是舊分頁。請返回待決事項查看最新問題。' });
      if (body.kind === 'ask-answer') {
        if (Object.hasOwn(reply.machine, 'amend')) {
          const check = checkAmend(askPack, loadAnswers(DIR, askPack.id), reply.machine, { demo: isDemoData() });
          if (!check.ok) { const { status, ok, ...error } = check; return send(res, status, error); }
        }
        // 已收起的題：不整份拒收，由外殼逐題不套用並回覆 factClosedStale，其餘答案照常（brief-f2 4.3；答案不會被吞）
        const v = validateAskReply(reply, askPack, loadAnswers(DIR, askPack.id)); if (!v.ok) { say('拒收問題包答案：' + v.reason); if (reply.head.hash && reply.head.hash !== packHash(askPack)) return send(res, 409, { error: 'stale', message: NAMES.ui.r6Stale }); return send(res, 400, v.reason === 'sheet-date-needed' ? { error: 'date-needed', message: NAMES.ui.u02DateNeeded || '' } : v.reason === 'sheet-type-use-menu' ? { error: 'type-use-menu', message: NAMES.ui.u02TypeUseMenu } : v.reason === 'role-too-long' ? { error: 'role-too-long', message: NAMES.ui.roleTooLong || '角色最多 40 字，請縮短後再提交。' } : { error: 'answer-identity', message: NAMES.ui.errAnswerIdentity }); }
        // J1 單元 10（OD-02、OD-24、OD-27、OD-56）：已被較新的單取代，或每一行都已定案，不再收；寫明原因，不交外殼
        if (askPack.type === 'changeList') {
          const fin = sheetFinality(askPack);
          if (fin.supersededBy) return send(res, 409, { error: 'stale', message: NAMES.ui.r6Stale, supersededBy: fin.supersededBy });
          if (fin.allFinal) return send(res, 409, { error: 'final', message: '這張確認單已處理，今次沒有改動。' });
          // J5 單元 F（OD-01）：確認單所屬的輸入已撤回，舊單答案不收
          const sheetInput = askPack.sheet?.inputId ? ((readJSON(path.join(DIR.ledger, 'state.json'), {}) || {}).inputs || []).find(i => i?.id === askPack.sheet.inputId) : null;
          if (sheetInput?.status === 'withdrawn') return send(res, 409, { error: 'withdrawn', message: NAMES.ui.sheetInputWithdrawn });
        }
        const receipt = receiptMoney(reply, askPack); if (!receipt.ok) return send(res, ['busy', 'demo', 'answered', 'stale'].includes(receipt.error) ? 409 : 400, receipt);
        // J1 單元 6：舊式事件題（0.45.0 以前留下、不是確認單）隨舊確認管道停用；答到仍開放的題即不收並寫明出路，核對及雜湊錯誤照舊先回；不可收下而不生效（只答已收起的題照舊另存並提示）
        if (askPack.realEvent && askPack.type !== 'changeList' && (reply?.machine?.answers || []).some(a => { const q = (askPack.questions || []).find(x => x && x.id === a?.id); return q && (!q.closed || q.reopened); })) return send(res, 409, { error: 'legacy-event', message: NAMES.ui.legacyEventPack });
      }
      let name = `${fileStamp()}-${body.kind}-${body.ref}.md`, n = 1;
      while (fs.existsSync(path.join(DIR.replies, name))) name = `${fileStamp()}-${body.kind}-${body.ref}-${++n}.md`;
       const via = pass.kind === 'phone' ? `device:${pass.id}` : `browser:${pass.id.slice(0, 6)}`;
       const text = serverVia(body.text, via);
       fs.writeFileSync(path.join(DIR.replies, name), text, { flag: 'wx' });
      say(`收到創辦人${body.kind === 'proofread' ? '確認' : '答案'}：${name}`);
      schedule();
      return send(res, 200, { ok: true, file: name, receivedAt: localIso() });
    }
    if (p.startsWith('/api/')) return send(res, 405, { error: 'method' });
    send(res, 404, { error: 'not found' });
  } catch (e) {
    // 總攔截：畫面只收固定代號同中文原因；錯誤原文（可能有英文同路徑）只寫入伺服器自己嘅紀錄
    const raw = String(e && e.message || e);
    const [code, status, key] = raw === 'too large' ? ['too-large', 413, 'err_tooLarge']
      : e instanceof SyntaxError ? ['bad-body', 400, 'err_badBody']
      : raw === 'body timeout' || raw === 'request aborted' ? ['cut', 400, 'err_cut']
      : ['server', 500, 'err_server'];
    if (status >= 500) logServerError(e); // 只記伺服器自身出錯；過大、格式錯、中斷屬請求問題，不寫入錯誤紀錄
    say(`請求出錯（${req.method} ${String(req.url || '').split('?')[0].slice(0, 80)}）：${raw.slice(0, 300)}`);
    if (res.headersSent) { try { res.end(); } catch { } return; }
    if (code === 'too-large') res.setHeader('Connection', 'close');
    send(res, status, { error: code, message: NAMES.ui[key] });
  }
};
const server = http.createServer(handler);

// 「開始.cmd」（server.mjs --open）：自己開緊就經一次性連結開 CrewZero；沿用緊另一個伺服器就請嗰個伺服器開（同 ask.mjs 一樣嘅叫法）
async function openBrowser() {
  if (!process.argv.includes('--open') || process.argv.includes('--no-open')) return;
  if (server.listening) { openPage('desk'); return; }
  try { await fetch(`${home()}api/pass/open`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page: 'desk' }), signal: AbortSignal.timeout(3000) }); } catch { }
}

server.on('error', e => {
  if (e.code !== 'EADDRINUSE') { say('無法啟動：' + e.message); process.exit(1); }
  if (PORT - BASE_PORT < 9) { PORT++; server.listen(PORT, '127.0.0.1'); return; }
  say('找不到可用的連接埠，請關閉其他程式後再試');
  process.exit(1);
});

// 開機先睇附近嘅埠：同一個資料夾只可以有一個伺服器處理回覆。
// 同版已經開緊就沿用；舊版就閂咗佢再開新版；舊版做緊嘢（或者閂唔到）就今次照用佢，唔好兩個一齊處理。
async function sameFolderServers() {
  const found = [];
  for (let p = BASE_PORT; p < BASE_PORT + 10; p++) {
    try {
      const response = await fetch(`http://127.0.0.1:${p}/api/health`, { signal: AbortSignal.timeout(800) });
      const j = response.ok ? await response.json() : null;
      if (j && (j.root === ROOT_ID || j.root === legacyRootId(DIR.data) && serverOwnership(p, Number(j.pid), ROOT) !== 'other')) { found.push({ port: p, j, legacy: false }); continue; }
    } catch { }
    // 0.32 只有公開 /api/status；絕不可因為它沒有 health 而略過，否則會留下未受通行證保護的舊入口。
    try {
      const response = await fetch(`http://127.0.0.1:${p}/api/status`, { signal: AbortSignal.timeout(800) });
      const j = response.ok ? await response.json() : null;
      if (j && Number(j.pid) > 0 && (j.root === ROOT_ID || j.root === legacyRootId(DIR.data) && serverOwnership(p, Number(j.pid), ROOT) !== 'other')) found.push({ port: p, j, legacy: true });
    } catch { }
  }
  return found;
}
// 舊協定的 HTTP 回覆不可證明 PID 身份：由作業系統核對該埠擁有者同命令列（共用 ask-lib.mjs）
const ownsServerPort = (port, pid) => ownsPort(port, pid, ROOT);
// 開機排隊：兩個同時開（例如 AI 同創辦人一齊開）會互相睇唔到，所以一次只准一個做開機檢查；
// 後嚟嗰個等前面嗰個開好，再檢查就會見到佢而沿用。排隊嗰個程序死咗就當冇人排緊。
async function startupLock() {
  const LOCK = path.join(DIR.ledger, 'server-start.lock');
  for (let i = 0; i < 75; i++) {
    try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); return () => { try { fs.unlinkSync(LOCK); } catch { } }; }
    catch {
      let pid = 0; try { pid = Number(fs.readFileSync(LOCK, 'utf8')); } catch { continue; }
      let alive = false; try { process.kill(pid, 0); alive = true; } catch { }
      if (!alive) { try { fs.unlinkSync(LOCK); } catch { } continue; }
      await new Promise(r => setTimeout(r, 200));
    }
  }
  return null;
}
async function start() {
  const release = await startupLock();
  // 開機鎖等了約 15 秒仍被另一個仍在運行的程序佔住：不無鎖開機（J1 單元 1，N-170）。對方已開好就沿用，否則說明後退出。
  if (!release) {
    const found = await sameFolderServers();
    if (found.length) { PORT = found[0].port; say('已在運行，直接開啟頁面'); await openBrowser(); setTimeout(() => process.exit(0), 500); return; }
    say('另一個 CrewZero 正在開啟同一個資料夾，等了約 15 秒仍未開好；為免兩個同時處理，今次不開。請稍後再打開 CrewZero。');
    setTimeout(() => process.exit(1), 500); return;
  }
  let killed = false;
  for (const { port, j, legacy } of await sameFolderServers()) {
    const wantsReplace = (legacy || j.version !== SERVER_VERSION) && !j.busy && Number(j.pid) > 0;
    const canKill = wantsReplace && ownsServerPort(port, Number(j.pid));
    if (!canKill) {
      PORT = port;
      say(!legacy && j.version === SERVER_VERSION ? '已在運行，直接開啟頁面'
        : j.busy ? (legacy ? '沒有通行證功能的舊版正在處理工作；為保護資料，完成後再打開 CrewZero 便會更換為新版' : '舊版正在處理工作，今次繼續使用；完成後再打開 CrewZero 便會更換為新版')
          : wantsReplace ? '無法獨立核對舊版程序身份，已停止換版，沒有終止任何程序。' : '有舊版正在運行但無法關閉，今次繼續使用');
      release(); await openBrowser(); setTimeout(() => process.exit(0), 500); return;
    }
    try { process.kill(Number(j.pid)); killed = true; say(`發現${legacy ? '沒有通行證功能的' : ''}舊版正在運行（${port}），已關閉並改用新版`); } catch { }
  }
  if (killed) await new Promise(r => setTimeout(r, 800));
  // 0.41.0：上次轉換 Office 檔途中伺服器重啟，收件匣會留下沒有主檔的附件。開機時搬到封存區（只搬不刪）；外殼仍在工作時不碰
  try {
    const moved = shellAlive() ? [] : rehomeInterruptedUploads({ inboxDir: DIR.inbox, archiveDir: DIR.archive });
    if (moved.length) say(`收件匣有 ${moved.length} 個上次中斷的附件，已搬到封存區，不再算作待處理`);
  } catch { }
  server.listen(PORT, '127.0.0.1', () => {
    release();
    say(`CrewZero 已開：${home()}`);
    if (SIM) say('模擬實例：模擬資料，不是生意證據；時間按模擬時鐘');
    const ai = certified(ROOT, DIR.ledger); say(ai.host ? `AI 工具：${ai.label}（已認證）` : 'AI 工具未設定');
    say('使用頁面期間請勿關閉此視窗；關閉後便會停止。');
    runQueuedNow();
    if (workWaiting()) { say('有上次未處理的回覆、重試或辯論回合，現在補做'); schedule(500); }
    openBrowser();
  });
}
start();
