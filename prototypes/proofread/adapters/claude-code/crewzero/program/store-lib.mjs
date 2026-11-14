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
    return { recover: gone || Date.now() - stat.mtimeMs > staleMs, alive: Number.isInteger(pid) && pid > 0 && !gone && Date.now() - stat.mtimeMs <= staleMs };
  } catch { return { recover: false, alive: false }; }
}
export function withFileLock(lockFile, fn, { waitMs = 2000, staleMs = 60000 } = {}) {
  const until = Date.now() + waitMs;
  let recovered = false;
  for (;;) {
    try { fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx' }); break; }
    catch (e) {
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      if (!recovered && lockState(lockFile, staleMs).recover) { recovered = true; try { fs.unlinkSync(lockFile); } catch (err) { if (err.code !== 'ENOENT') throw err; } continue; }
      if (Date.now() >= until) return null;
      sleep(12);
    }
  }
  try { return fn(); } finally { try { fs.unlinkSync(lockFile); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
}
export const withFounderOpsLock = (dir, fn) => withFileLock(path.join(dir, '.founder-ops.lock'), fn);
export function takeShellLock(dir, { staleMs = 1200000 } = {}) {
  const file = path.join(dir, '.lock');
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(file, String(process.pid), { flag: 'wx' }); return true; }
    catch (e) { if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; if (i || !lockState(file, staleMs).recover) return false; try { fs.unlinkSync(file); } catch (err) { if (err.code !== 'ENOENT') throw err; } }
  }
  return false;
}
export function dropShellLock(dir) { try { fs.unlinkSync(path.join(dir, '.lock')); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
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
  writeJSON(file, value);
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
