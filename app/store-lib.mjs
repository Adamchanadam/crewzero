// 帳本、編號及鎖的共用檔案操作。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { clockNow, localIso, pad, stamp, writeJSON } from './ask-lib.mjs';
const { PACK_TYPES } = createRequire(import.meta.url)('./schema.js');

export { localIso };
export const todayIso = (now = clockNow()) => localIso(now).slice(0, 10);
const issued = new Set();
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export function makeId(prefix, { now = clockNow(), taken = () => false } = {}) {
  if (typeof prefix !== 'string' || !/^[a-z]{1,8}$/.test(prefix)) throw new Error('編號前綴不正確');
  for (let i = 0; i < 50; i++) {
    const id = `${prefix}-${stamp(now)}-${crypto.randomBytes(2).toString('hex')}`;
    if (!issued.has(id) && !taken(id)) { issued.add(id); return id; }
  }
  throw new Error('未能產生不重複的編號');
}
export function newInputId({ now = clockNow() } = {}) {
  const ref = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}-${String(now.getMilliseconds()).padStart(3, '0')}`;
  return { ref, id: 'in-' + ref };
}
export const newRunId = ({ now = clockNow(), pid = process.pid } = {}) => 'R' + stamp(now) + '-' + String(pid).slice(-3);
// 同一程序內毫秒遞增；跨程序仍只靠隨機尾碼防重。
let lastOpMs = -Infinity;
// 頁面讀的工作紀錄（status.json）只留最近 keep 次，但仍未處理完的輸入（openRefs：未處理或等你確認的輸入，不含 in- 開頭）的工作一律保留，
// 最多另留 extra 筆。（2026-12-03 第 3 日 J9-1：之前一律只留 20 次，未能處理的一件被之後的工作擠走後，首頁改判「處理中」、重試回「找不到這項工作」；
// 假 AI 真路徑重現：失敗一件再交 21 件。）純函數。
export function trimRuns(runs, openRefs = new Set(), { keep = 20, extra = 100 } = {}) {
  const list = Array.isArray(runs) ? runs : [], open = openRefs instanceof Set ? openRefs : new Set(openRefs || []);
  if (list.length <= keep) return list.slice();
  const older = list.slice(keep).filter(r => r && r.kind === 'note' && open.has(String(r.ref || ''))).slice(0, extra);
  return [...list.slice(0, keep), ...older];
}
export const newOpId = ({ now = clockNow() } = {}) => {
  let t = now.getTime();
  if (t <= lastOpMs) t = lastOpMs + 1;
  lastOpMs = t;
  return 'fo-' + t.toString(36) + '-' + crypto.randomBytes(3).toString('hex');
};
export function newPackId(suffix = '', { now = clockNow() } = {}) {
  if (typeof suffix !== 'string' || !/^[a-z0-9-]{0,12}$/.test(suffix)) throw new Error('題目包編號後綴不正確');
  return 'ask-' + stamp(now) + '-' + String(now.getMilliseconds()).padStart(3, '0') + (suffix ? '-' + suffix : '');
}
function lockState(file, staleMs) {
  try {
    const stat = fs.statSync(file), pid = Number(fs.readFileSync(file, 'utf8').trim());
    let gone = false;
    if (Number.isInteger(pid) && pid > 0) { try { process.kill(pid, 0); } catch (e) { gone = e.code === 'ESRCH'; } }
    return { recover: gone || Date.now() - stat.mtimeMs > staleMs, running: Number.isInteger(pid) && pid > 0 && !gone, alive: Number.isInteger(pid) && pid > 0 && !gone && Date.now() - stat.mtimeMs <= staleMs };
  } catch { return { recover: false, alive: false }; }
}
// 鎖檔內是持有者的程序編號。放鎖、心跳及寫帳本之前都先認是不是自己的
const lockHolder = file => { try { return fs.readFileSync(file, 'utf8').trim(); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; } };
function dropLock(file) { try { if (lockHolder(file) === String(process.pid)) fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
const LOCK_BUSY = ['EEXIST', 'EPERM', 'EACCES', 'EBUSY'];
// 收回舊鎖：同一時間只准一個程序收（先取 .recover），取得後再判一次才刪；否則兩個程序同判可收，後者會刪走前者剛建的新鎖。
// 持有者仍在而只是時間過期（例如電腦剛睡醒），等 waitMs 看有沒有恢復心跳
function recoverLock(file, staleMs, waitMs = 0) {
  const guard = file + '.recover';
  if (waitMs) { const s = lockState(file, staleMs); if (s.recover && s.running) sleep(waitMs); if (!lockState(file, staleMs).recover) return false; }
  try { fs.writeFileSync(guard, String(process.pid), { flag: 'wx' }); }
  catch (e) { if (!LOCK_BUSY.includes(e.code)) throw e; try { if (Date.now() - fs.statSync(guard).mtimeMs > 10000) fs.unlinkSync(guard); } catch { } return false; }
  try { if (!lockState(file, staleMs).recover) return false; fs.unlinkSync(file); return true; }
  catch (e) { if (e.code === 'ENOENT') return true; if (LOCK_BUSY.includes(e.code)) return false; throw e; }
  finally { try { fs.unlinkSync(guard); } catch { } }
}
export function withFileLock(lockFile, fn, { waitMs = 2000, staleMs = 60000 } = {}) {
  const until = Date.now() + waitMs;
  let recovered = false;
  for (;;) {
    try { fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx' }); break; }
    catch (e) {
      if (!LOCK_BUSY.includes(e.code)) throw e;
      if (!recovered && lockState(lockFile, staleMs).recover && recoverLock(lockFile, staleMs)) { recovered = true; continue; }
      if (Date.now() >= until) return null;
      sleep(12);
    }
  }
  try { return fn(); } finally { dropLock(lockFile); }
}
export const withFounderOpsLock = (dir, fn) => withFileLock(path.join(dir, '.founder-ops.lock'), fn);
// J2 U3（規則 R10）：AI 啟動紀錄 ai-starts.log 的唯一寫入處（外殼、認證、情景演練共用；格式「時間\t類別\t名稱」，pace-lib countStarts 照此計）。
// 寫不入回 { ok: false, error }：呼叫者不可開 AI（沒有紀錄的啟動不計入保險絲）。
export function recordAiStart(ledgerDir, type, name, now = clockNow()) {
  try { fs.mkdirSync(ledgerDir, { recursive: true }); fs.appendFileSync(path.join(ledgerDir, 'ai-starts.log'), `${localIso(now)}\t${type}\t${name}\n`); return { ok: true }; }
  catch (e) { return { ok: false, error: String((e && (e.code || e.message)) || e) }; }
}
export const SHELL_BEAT_MS = 5000;
// 外殼仍持有自己的鎖？鎖檔不見了（例如被人手刪走）就補回；被別的程序拿走回 false，呼叫者要停手
export function keepShellLock(dir) {
  const file = path.join(dir, '.lock'), me = String(process.pid);
  for (let i = 0; i < 20; i++) {
    try { const holder = lockHolder(file); if (holder) { if (holder !== me) return false; const n = new Date(); fs.utimesSync(file, n, n); return true; } fs.writeFileSync(file, me, { flag: 'wx' }); return true; }
    catch (e) { if (!LOCK_BUSY.includes(e.code) && e.code !== 'ENOENT') throw e; sleep(25); }
  }
  return true;   // 檔案被防毒或同步軟件鎖住、一直讀不到：不當作失去鎖
}
export function takeShellLock(dir, { staleMs = 1200000 } = {}) {
  const file = path.join(dir, '.lock');
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(file, String(process.pid), { flag: 'wx' }); return true; }
    catch (e) { if (!LOCK_BUSY.includes(e.code)) throw e; if (i || !lockState(file, staleMs).recover || !recoverLock(file, staleMs, SHELL_BEAT_MS * 2)) return false; }
  }
  return false;
}
export function dropShellLock(dir) { dropLock(path.join(dir, '.lock')); }
export const shellLockAlive = dir => lockState(path.join(dir, '.lock'), 1200000).alive;
export function loadLedger(file, { tries = 20, pauseMs = 150 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const result = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('not an object');
      return result;
    } catch (e) { if (e.code === 'ENOENT') return { schemaVersion: 1, tasks: [], events: [] }; last = e; sleep(pauseMs); }
  }
  const e = new Error('帳本 ' + path.basename(file) + ' 讀不到或內容損壞，今次停止處理，沒有改動帳本：' + String(last?.code || last?.message || '').slice(0, 120)); e.code = 'LEDGER_UNREADABLE'; throw e;
}
export function saveLedger(file, state, { now = clockNow(), onWarn = () => {} } = {}) {
  state.revision = (state.revision || 0) + 1; state.updatedAt = localIso(now); state.updatedBy = 'shell';
  saveWithPrev(file, state, { onWarn });
}
export function saveWithPrev(file, value, { onWarn = () => {} } = {}) {
  for (let i = 0; i < 6; i++) {
    try { fs.copyFileSync(file, file + '.prev'); break; }
    catch (e) { if (e.code === 'ENOENT') break; if (i === 5) onWarn('未能保留上一版帳本：' + String(e.code || e)); else sleep(100); }
  }
  // J9：新帳本先落到磁碟才換入，停電時不會換入一份空檔而上一份亦未寫好
  for (const f of [file + '.prev']) try { const fd = fs.openSync(f, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } } catch { }
  writeJSON(file, value, { flush: true });
}
// 帳本讀不讀得到（J9）：ok；讀不到時連上一份可否用及其時間。檔案不存在是全新安裝，不算壞
const ledgerObject = file => { const v = JSON.parse(fs.readFileSync(file, 'utf8')); if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object'); return v; };
export function ledgerHealth(dir) {
  const file = path.join(dir, 'state.json');
  let code = '';
  for (let i = 0; i < 3; i++) { try { ledgerObject(file); return { ok: true }; } catch (e) { if (e.code === 'ENOENT') return { ok: true }; code = e.code || ''; if (i < 2) sleep(40); } }
  // 有系統錯誤代號＝被其他程式佔用（防毒、同步軟件），內容未必壞：不給恢復，通常自己會好
  if (code) return { ok: false, locked: true, canRestore: false, prevAt: '' };
  let prevAt = '';
  try { const prev = ledgerObject(file + '.prev'); prevAt = String(prev.updatedAt || '') || new Date(fs.statSync(file + '.prev').mtimeMs).toISOString(); } catch { }
  return { ok: false, canRestore: !!prevAt, prevAt };
}
// 用上一份帳本恢復：取外殼鎖才做；壞檔改名留底，不刪。比上一份新的確認單結果拿走「已套用」標記並交回要續做的輸入；
// 上一份沒有登記的來件由封存放回收件匣。逐行及收支都有編號防重，重新套用不會寫兩次。
export function restoreLedger(dirs, { now = clockNow() } = {}) {
  const dir = dirs.ledger, file = path.join(dir, 'state.json');
  const now0 = ledgerHealth(dir); if (now0.ok) return { ok: false, error: 'healthy' };
  if (now0.locked) return { ok: false, error: 'locked' };   // 只有內容真的壞才換走
  if (!takeShellLock(dir)) return { ok: false, error: 'busy' };
  try {
    let prev; try { prev = ledgerObject(file + '.prev'); } catch { return { ok: false, error: 'no-prev' }; }
    const since = Date.parse(prev.updatedAt || ''), read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
    const kept = file + '.broken-' + stamp(now);
    fs.copyFileSync(file, kept); writeJSON(file, prev, { flush: true });
    const inputs = new Set((prev.inputs || []).map(i => i && i.id)), again = [], back = [], own = id => (prev.inputs || []).find(i => i && i.id === id) || {};
    // 丟失的那次存檔之後才放出、帳本未認的單：移到一旁，由來件或重試再出
    const unknown = (pack, id) => !(Date.parse(pack.askedAt || '') < since) && (!inputs.has(id) || own(id).packId !== pack.id && !Object.hasOwn(own(id).sheetApplied || {}, pack.id));
    for (const f of fs.readdirSync(dirs.asks).filter(f => f.endsWith('.json'))) {
      const pack = read(path.join(dirs.asks, f)), id = pack?.sheet?.inputId; if (!id) continue;
      if (unknown(pack, id)) { fs.mkdirSync(path.join(dir, 'held'), { recursive: true }); fs.renameSync(path.join(dirs.asks, f), path.join(dir, 'held', f)); continue; }
      if (!inputs.has(id)) continue;
      const af = path.join(dirs.answers, pack.id + '.json'), store = read(af);
      if (store?.sheetResult && !(Date.parse(store.sheetResult.at) < since) && !Object.hasOwn(own(id).sheetApplied || {}, pack.id)) { delete store.sheetResult; writeJSON(af, store); again.push(id); }
    }
    const status = read(path.join(dir, 'status.json')) || { runs: [] }, months = fs.readdirSync(dirs.archive, { withFileTypes: true }).filter(x => x.isDirectory()).map(x => path.join(dirs.archive, x.name));
    status.runs = (status.runs || []).filter(r => {
      if (!r || r.kind !== 'note' || !['event', 'doc', 'adhoc', 'order'].includes(r.noteType) || r.supplementOf || inputs.has('in-' + r.ref) || Date.parse(r.startedAt || '') < since) return true;
      const pre = r.ref + '-note-'; let found = false;
      for (const month of months) for (const f of fs.readdirSync(month)) if (f.startsWith(pre)) { const to = path.join(dirs.inbox, f); if (!fs.existsSync(to)) fs.copyFileSync(path.join(month, f), to); found = true; }
      if (found) back.push(r.ref); return !found;
    });
    if (back.length) writeJSON(path.join(dir, 'status.json'), status);
    if (again.length) { const rf = path.join(dir, 'retry-requested'), q = read(rf) || {}; writeJSON(rf, { ...q, inputIds: [...new Set([...(q.inputIds || []), ...again])], at: localIso(now) }); }
    return { ok: true, at: prev.updatedAt || '', kept: path.basename(kept), again: again.length, back: back.length };
  } finally { dropShellLock(dir); }
}
export function placePack(dirs, pack) {
  if (!pack || !PACK_TYPES.some(row => row.type === pack.type)) { const e = new Error('題目包類型不正確'); e.code = 'PACK_TYPE_INVALID'; throw e; }
  if (typeof pack.id !== 'string' || !/^[\w-]{1,80}$/.test(pack.id)) { const e = new Error('題目包編號不正確'); e.code = 'PACK_ID_INVALID'; throw e; }
  for (let n = 0; n < 26; n++) {
    const id = pack.id + (n ? '-' + String.fromCharCode(97 + n) : '');
    const target = path.join(dirs.asks, id + '.json');
    const temp = path.join(dirs.asks, `.${process.pid}-${crypto.randomBytes(12).toString('hex')}.tmp`);
    let madeTemp = false;
    try {
      const content = JSON.stringify({ ...pack, id }, null, 2);
      const tempFd = fs.openSync(temp, 'wx'); madeTemp = true;
      try { fs.writeFileSync(tempFd, content); } finally { fs.closeSync(tempFd); }
      try { fs.linkSync(temp, target); }
      catch (e) {
        if (!['EPERM','ENOTSUP','EXDEV','ENOSYS'].includes(e.code)) throw e;
        const fd = fs.openSync(target, 'wx');
        try { fs.writeFileSync(fd, content); }
        catch (err) { try { fs.closeSync(fd); } catch {} try { fs.unlinkSync(target); } catch {} throw err; }
        fs.closeSync(fd);
      }
      return id;
    } catch (e) { if (!madeTemp || e.code !== 'EEXIST') throw e; }
    finally { if (madeTemp) { try { fs.unlinkSync(temp); } catch {} } }
  }
  throw new Error('題目包編號已全部使用');
}
export function loadListStrict(file, { tries = 10, pauseMs = 50 } = {}) {
  for (let i = 0; i < tries; i++) {
    let content;
    try { content = fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return []; if (i + 1 < tries) { sleep(pauseMs); continue; } return null; }
    try { const value = JSON.parse(content); return Array.isArray(value) ? value : null; } catch { return null; }
  }
  return null;
}
