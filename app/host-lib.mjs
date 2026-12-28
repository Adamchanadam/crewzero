import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { dataDirs, readJSON, writeJSON, localIso, NAMES, rootId, winPsEnv } from './ask-lib.mjs';
import { auditSessions } from './session-audit-lib.mjs';
import { samePath } from './certify-web-lib.mjs';

// 只接受這個完整設定值（P18-a 第 3 批，照決定性小試 p18-probe4.mjs 實測）：全禁讀寫檔、命令、讀網址、MCP；
// unsandboxed(*) 在 agy 1.6.1 是無效規則（第1步/結果.md），已拿走；讀檔全禁，不再需要隔離 home 一條。
// 每件工作最多交給整包工具的圖片數（相片連 PDF 轉出的頁）：官方未寫上限；P18c 由 P18-b 自定的 10 改 30，按真實 AI 兩款滿額實測（計劃 P18c 第 2 版乙第 4 點）
export const MAX_IMAGES = 30;
const AGY_SETTINGS = '{"permissions":{"deny":["read_file(*)","write_file(*)","command(*)","read_url(*)","execute_url(*)","mcp(*)"]},"allowNonWorkspaceAccess":false}';
const AGY_IMAGE_TEMPLATE = '{"permissions":{"deny":["read_file({usersRoot})","read_file({projectRoot})","read_file({dataDir})","write_file(*)","command(*)","read_url(*)","execute_url(*)","mcp(*)"]},"allowNonWorkspaceAccess":false}';

export function agyImageSettingsOk(settings, paths, imageDir) {
  try {
    const obj = JSON.parse(settings), keys = x => Object.keys(x).sort().join(',');
    if (!obj || typeof obj !== 'object' || keys(obj) !== 'allowNonWorkspaceAccess,permissions' || obj.allowNonWorkspaceAccess !== false || !obj.permissions || keys(obj.permissions) !== 'deny') return false;
    const values = [paths.usersRoot, paths.projectRoot, paths.dataDir];
    if (values.some(p => typeof p !== 'string' || !p || /[{*]/.test(p))) return false;
    const expected = [...values.map(p => `read_file(${p})`), 'write_file(*)', 'command(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)'];
    if (JSON.stringify(obj.permissions.deny) !== JSON.stringify(expected)) return false;
    const normalize = p => path.win32.normalize(p.replace(/\//g, '\\')).replace(/^[a-z]:/i, '').replace(/\\+$/, '').toLowerCase();
    const image = normalize(imageDir);
    return !!image && values.every(value => { const base = normalize(value); return !!base && image !== base && !image.startsWith(base + '\\'); });
  } catch { return false; }
}

// 背景工作可用的 AI 工具（需求 P18：P18-b 開放 Codex 及 Antigravity；R7 照工具官方限制及用戶環境）。
export const SUPPORTED_HOSTS = ['claude', 'codex', 'agy'];
export function hosts(root) {
  const hostDir = path.join(root, 'adapters', 'hosts');
  let list = [];
  // 測試／示範指定宿主時只載入該檔，避免零費用測試觸碰電腦已安裝的真 AI 工具。
  if (process.env.SOS_ADAPTER) list = [path.resolve(process.env.SOS_ADAPTER)];
  else try { list = fs.readdirSync(hostDir).filter(f => f.endsWith('.json')).sort().map(f => path.join(hostDir, f)); } catch { }
  return [...new Set(list)].map(file => { const h = readJSON(file, null); if (!h || (!process.env.SOS_ADAPTER && (typeof h.id !== 'string' || h.id === 'test' || !SUPPORTED_HOSTS.includes(h.id)))) return null; return { ...h, id: process.env.SOS_ADAPTER ? h.id || 'test' : h.id, file, root }; }).filter(Boolean).sort((a, b) => SUPPORTED_HOSTS.indexOf(a.id) - SUPPORTED_HOSTS.indexOf(b.id));   // 列表次序固定：Claude Code、Codex、Antigravity
}
// 模型表唔影響安全限制；安全範本任何改動都要重新認證，舊雜湊只會失效一次。
// 整包交收（io）及其上限只在宿主檔有 io 欄時加在尾，沒有 io 的宿主（Claude Code）雜湊不變，不用重新認證。
export const hashHost = h => crypto.createHash('sha256').update(JSON.stringify(['v2', h.command, h.args, h.chat?.args || null, h.env || null, h.sandboxProbe || null, h.required || null, h.modelsProbe || null, h.modelsCache || null, h.loginProbe || null, h.versionArgs || null, h.certify || null, ...(h.io !== undefined ? [{ io: h.io, bundleMaxBytes: h.bundleMaxBytes ?? null, bundleChunkChars: h.bundleChunkChars ?? null, images: h.images ?? null, ...(h.images === 'workspace' ? { imageTemplate: AGY_IMAGE_TEMPLATE } : {}) }] : [])])).digest('hex');
// 呢個宿主嘅 AI 工作可唔可以上網讀取（工具清單有讀網頁）
export function readsWeb(h) { const a = h && h.args || [], f = h && h.required && h.required.toolsFlag, i = f ? a.indexOf(f) : -1; return i >= 0 && String(a[i + 1] || '').split(',').includes('WebFetch'); }
export function webAccess(h) {
  if (h?.id === 'agy') return h.webAccess === 'search' ? 'search' : 'none';
  if (h?.id === 'codex') { const v = (h.args || []).find(x => /^web_search=/.test(String(x))); return /^(?:web_search="(?:live|indexed)")$/.test(v || '') ? 'search+read' : v === 'web_search="cached"' ? 'search' : 'none'; }
  const a = h?.args || [], i = a.indexOf(h?.required?.toolsFlag || '--tools'), tools = i < 0 ? [] : String(a[i + 1] || '').split(',');
  return tools.includes('WebFetch') ? 'search+read' : tools.includes('WebSearch') ? 'search' : 'none';
}
// J2 乙段單元 8：寫判斷一步在工具層不可上網（之前只靠說明一句）。只對 Claude 類（有工具清單旗標）拿走上網工具：
// 工具清單去掉 WebSearch、WebFetch，允許清單去掉同兩項（清單空了連旗標一併拿走）；禁止本機網段的條目照留。回新的臨時設定，不改原設定及認證紀錄。
// Antigravity 照舊（拿不走搜尋）；Codex 換成不可上網一組（見下，P18-a 第 3 批）
export function withoutWebTools(h) {
  const r = (h && h.required) || {};
  if (!h || h.id === 'agy') return h; // Antigravity 拿不走網上搜尋（決定性小試 p4），不可上網三類工作的收件核對屬 P18-b
  // P18-a：Codex 不可上網一組只把 web_search="live" 換成 "disabled"；限制核對只接受這兩組
  if (h.id === 'codex') return { ...h, args: (h.args || []).map(a => a === 'web_search="live"' ? 'web_search="disabled"' : a) };
  const flag = r.toolsFlag || '--tools';   // 與 webAccess 同一認法（沒有寫明即 --tools）
  const web = new Set(r.webTools || ['WebSearch', 'WebFetch']), args = [...(h.args || [])];
  const i = args.indexOf(flag);
  if (i >= 0 && args[i + 1]) args[i + 1] = String(args[i + 1]).split(',').filter(t => !web.has(t)).join(',');
  const ai = args.indexOf('--allowedTools');
  if (ai >= 0) {
    let end = ai + 1; while (end < args.length && !String(args[end]).startsWith('--')) end++;
    const keep = args.slice(ai + 1, end).filter(t => !web.has(t));
    args.splice(ai, end - ai, ...(keep.length ? ['--allowedTools', ...keep] : []));
  }
  return { ...h, args };
}
// Windows：npm 裝嘅 AI 工具（例如 codex）喺 PATH 只係 .cmd 啟動殼；Node 唔經命令殼開唔到 .cmd，而經命令殼開會令提示文字被當指令解讀。
// 所以喺 PATH 搵到 .cmd／.bat 就解析出殼背後嘅 node 腳本（或者 .exe）直接開；解析唔到就當未安裝，why 寫明原因。認證雜湊照舊用宿主檔原本嘅 command。
const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
function fromShim(f, cmd) {
  let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch { }
  const m = [...t.matchAll(/"%~?dp0%?\\([^"]+)"\s+%\*/g)].pop();
  const target = m ? path.resolve(path.dirname(f), m[1]) : '';
  if (target && isFile(target) && /\.[cm]?js$/i.test(target)) { const own = path.join(path.dirname(f), 'node.exe'); return { command: isFile(own) ? own : process.execPath, prefix: [target] }; }
  if (target && isFile(target) && /\.exe$/i.test(target)) return { command: target, prefix: [] };
  return { command: cmd, prefix: [], why: target && !isFile(target) ? `找到 ${cmd} 的啟動檔，但它指向的程式不存在：請重新安裝 ${cmd}。` : `找到 ${cmd} 的啟動檔，但未能找出它實際啟動的程式；為免指示文字被誤當指令執行，不會經命令視窗啟動。請重新安裝 ${cmd}。` };
}
export function resolveCommand(cmd) {
  if (process.platform !== 'win32' || !cmd || /[\\/]/.test(cmd) || path.extname(cmd)) return { command: cmd, prefix: [] };
  const exts = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').map(e => e.trim().toLowerCase()).filter(Boolean);
  for (const dir of (process.env.PATH || '').split(';').map(d => d.trim().replace(/^"|"$/g, '')).filter(Boolean)) {
    for (const ext of exts) {
      const f = path.join(dir, cmd + ext);
      if (!isFile(f)) continue;
      if (ext === '.exe' || ext === '.com') return { command: f, prefix: [] };
      if (ext === '.cmd' || ext === '.bat') return fromShim(f, cmd);
    }
  }
  return { command: cmd, prefix: [] };
}
function dataDirFor(h, sandbox = '') {
  if (h?.root) return dataDirs(h.root).data;
  // 測試假宿主未必由 hosts(root) 建立；其沙盒慣例仍係 <data>/sandbox/<run>。
  return sandbox ? path.resolve(sandbox, '..', '..') : '';
}
// P18-a 第 3 批：有隔離 env（{home}）的宿主，每件工作一個全新的隔離資料夾，在安裝資料夾以外、只屬這個用戶的位置
// （與通行證同一個按安裝分開的位置，ask-lib passFilePath）；沒有工作資料夾的版本、登入、型號探測用同區 shared。
// 每件工作的夾名在建夾時隨機產生（計劃第 2 版）；jobHomeFor 只餘探測用的 shared 及未建夾時的預設值。測試以 SOS_JOB_AREA 指定暫存位置，不碰用戶位置。
export function jobArea(h, sandbox = '') {
  if (process.env.SOS_JOB_AREA) return path.resolve(process.env.SOS_JOB_AREA);
  const data = dataDirFor(h, sandbox);
  if (!data) return '';
  const base = process.platform === 'win32' ? (process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')) : path.join(os.homedir(), '.local', 'state');
  return path.join(base, 'crewzero', rootId(data), 'jobs');
}
const JOB_NAME = /^job-[0-9a-f]{24}(?:-[0-9a-f]{8})?$/, NEW_JOB = /^\.new-(\d+)-[0-9a-f]{8}$/, DEL_JOB = /^\.del-(\d+)-[0-9a-f]{8}$/, JOB_LEASE = /^\.crewzero-job-(\d+)\.lease$/, HOME_VALUE = /^\{home\}(?:[\\/][^\\/{}]+)*$/;
export function jobHomeFor(h, sandbox = '') {
  const area = jobArea(h, sandbox);
  if (!area) return '';
  return path.join(area, sandbox ? 'job-' + crypto.createHash('sha256').update(foldPath(path.resolve(sandbox))).digest('hex').slice(0, 24) : 'shared');
}
const isolatedEnv = h => !!h?.env && typeof h.env === 'object' && Object.values(h.env).some(v => typeof v === 'string' && v.includes('{home}'));
const within = (target, base) => { const t = foldPath(path.resolve(target)), b = foldPath(path.resolve(base)); return t === b || t.startsWith(b + path.sep); };
// 實體位置（解開連結、目錄轉接、短檔名及大小寫）：只在路徑未建立（ENOENT）時才向上找已存在的上層並接回未建立的部分；其他錯誤回空字串＝不安全
function physicalStrict(value) {
  let cur = path.resolve(value || '.'); const rest = [];
  while (true) {
    try { return path.join(fs.realpathSync.native(cur), ...rest.slice().reverse()); } catch (e) { if (e?.code !== 'ENOENT') return ''; }
    const parent = path.dirname(cur);
    if (parent === cur) return '';
    rest.push(path.basename(cur)); cur = parent;
  }
}
// 工作資料夾區必須是絕對位置、沒有點段，文字位置及實體位置都不在安裝資料夾或資料夾之內（R7 末句：登入檔及會話不留在專案之內）
function areaIsSafe(h, sandbox = '') {
  const area = jobArea(h, sandbox), data = dataDirFor(h, sandbox);
  if (!area || !path.isAbsolute(area) || hasDotPart(area)) return false;
  const real = physicalStrict(area);
  if (!real) return false;
  for (const base of [h?.root, data].filter(Boolean)) {
    const b = physicalStrict(base);
    if (!b || within(area, base) || within(real, base) || within(real, b)) return false;
  }
  return true;
}
function insideArea(h, value, sandbox = '') {
  const area = jobArea(h, sandbox);
  if (!area || !value || hasDotPart(value) || !within(value, area)) return false;
  const a = physicalStrict(area), t = physicalStrict(value);
  return !!a && !!t && within(t, a);
}
export function adapterValue(h, value, sandbox = '', home = jobHomeFor(h, sandbox)) {
  const dataDir = dataDirFor(h, sandbox);
  return String(value || '').replaceAll('{dataDir}', dataDir).replaceAll('{home}', home).replaceAll('{codexHome}', home).replaceAll('{agyHome}', home.replace(/\\/g, '/'))
    .replaceAll('{cwd}', sandbox).replaceAll('{outfile}', sandbox ? path.join(sandbox, h.io === 'bundle' ? '.bundle-reply.json' : h.outputFile || 'last-message.txt') : '');
}
// Windows 剛建的資料夾或檔，可能被防毒或索引短暫鎖住（EPERM、EBUSY）：換名及刪除短暫重試，最多 5 次、合共約 0.4 秒
const retryBusy = fn => { for (let n = 0; ; n++) { try { return fn(); } catch (e) { if (n >= 5 || !['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(e?.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * (n + 1)); } } };
const pidAlive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; } };
// 圖片區只供 Windows 使用；ACL 必須讀回核實，不能只相信 icacls 的退出碼。
const IMG_NAME = /^[0-9a-f]{16}$/i, IMG_LEASE = /^\.crewzero-img-(?:child-)?(\d+)\.lease$/, IMG_MANIFEST = '.crewzero-img-manifest.json';
// 實體位置：整條路徑沒有連結或目錄轉接（realpath 與原路徑相同，不分大小寫）；讀不到即 null（Sol 閱碼必改 2）
const physicalSame = p => { try { const r = fs.realpathSync.native(p); return path.resolve(r).toLowerCase() === path.resolve(p).toLowerCase() ? path.resolve(r) : null; } catch { return null; } };
function agyImageArea(h, sandbox = '') {
  const data = dataDirFor(h, sandbox);
  if (process.env.SOS_IMG_AREA) return path.resolve(process.env.SOS_IMG_AREA);
  return data && process.env.ProgramData ? path.join(process.env.ProgramData, 'CrewZero', rootId(data), 'img') : '';
}
function imageAcl(dir) {
  const ps = process.env.SystemRoot && path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (!ps) throw new Error('powershell');
  // 固定程式文字；路徑只經子程序環境變數 CZ_ACL_PATH 傳入，不拼入命令（Sol 閱碼必改 3）
  const script = `$ErrorActionPreference='Stop'; $a=Get-Acl -LiteralPath $env:CZ_ACL_PATH; $o=([System.Security.Principal.NTAccount]$a.Owner).Translate([System.Security.Principal.SecurityIdentifier]).Value; $u=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value; @($o,$u,$a.Sddl) | ConvertTo-Json -Compress`;
  const r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 15000, env: winPsEnv({ CZ_ACL_PATH: dir }) });
  if (r.error || r.status !== 0) throw new Error('acl');
  const values = JSON.parse(r.stdout.trim());
  if (!Array.isArray(values) || values.length !== 3 || !/^S-1-(?:\d+-)*\d+$/.test(values[0]) || !/^S-1-(?:\d+-)*\d+$/.test(values[1]) || typeof values[2] !== 'string') throw new Error('acl');
  return { owner: values[0], sid: values[1], sddl: values[2] };
}
function imageAreaOk(area) {
  const stat = fs.lstatSync(area);
  if (stat.isSymbolicLink() || !stat.isDirectory() || !physicalSame(area)) return false;
  const a = imageAcl(area);
  return [a.sid, 'S-1-5-32-544', 'S-1-5-18'].includes(a.owner);
}
function imageAclOk(a, sid) {
  if (a.owner !== sid || a.sid !== sid) return false;
  const dacl = /D:(.*?)(?:S:|$)/.exec(a.sddl);
  if (!dacl || !/^P(?:AI|AR)*\(/.test(dacl[1])) return false;
  const aces = dacl[1].match(/\([^()]*\)/g) || [];
  const expected = ['(A;OICI;FA;;;SY)', `(A;OICI;FA;;;${sid})`].sort();
  return dacl[1].replace(/\([^()]*\)/g, '').match(/^P(?:AI|AR)*$/) && JSON.stringify(aces.sort()) === JSON.stringify(expected);
}
function noteImageLeft(h, sandbox, dir) {
  try { fs.appendFileSync(path.join(dataDirFor(h, sandbox), 'ledger', 'runs.log'), `[${localIso()}] 圖片資料夾未能刪走：${path.basename(dir)}\n`); } catch { }
}
// 先刪清單以外的檔，全部刪走才刪清單及資料夾：刪不走的相片留清單，下次清理照清單再試（Sol 第 7 至 8 批閱碼必改 5）
function removeImageFiles(h, sandbox, dir, files) {
  let failed = false;
  for (const file of files.filter(f => f !== IMG_MANIFEST)) {
    try { retryBusy(() => fs.unlinkSync(path.join(dir, file))); } catch (e) { if (e.code !== 'ENOENT') failed = true; }
  }
  if (!failed && files.includes(IMG_MANIFEST)) { try { retryBusy(() => fs.unlinkSync(path.join(dir, IMG_MANIFEST))); } catch (e) { if (e.code !== 'ENOENT') failed = true; } }
  if (!failed) { try { retryBusy(() => fs.rmdirSync(dir)); } catch (e) { if (e.code !== 'ENOENT') failed = true; } }
  if (failed) noteImageLeft(h, sandbox, dir);
}
export function sweepAgyImageFolders(h, sandbox = '') {
  if (process.platform !== 'win32') return;
  const area = agyImageArea(h, sandbox);
  try {
    if (!area || !imageAreaOk(area)) return;
    for (const name of fs.readdirSync(area)) {
      if (!IMG_NAME.test(name)) continue;
      const dir = path.join(area, name);
      try {
        const st = fs.lstatSync(dir); if (st.isSymbolicLink() || !st.isDirectory()) continue;
        if (Date.now() - st.mtimeMs < 600000) continue;   // 建夾至寫租約之間（另一件工作正在準備）不清：十分鐘內的夾一律留到下次
        const files = fs.readdirSync(dir);
        if (physicalSame(dir) && !files.length) { try { fs.rmdirSync(dir); } catch { } continue; }   // 建夾後未寫清單便中斷的空夾
        if (!physicalSame(dir) || !files.includes(IMG_MANIFEST)) { noteImageLeft(h, sandbox, dir); continue; }
        if (files.some(f => { const m = IMG_LEASE.exec(f); return m && pidAlive(Number(m[1])); })) continue;
        if (files.some(f => { const s = fs.lstatSync(path.join(dir, f)); return s.isSymbolicLink() || !s.isFile(); })) continue;
        const listed = JSON.parse(fs.readFileSync(path.join(dir, IMG_MANIFEST), 'utf8'));
        if (!Array.isArray(listed) || listed.some(x => typeof x !== 'string' || !/^img-\d+\.(?:jpg|jpeg|png|webp)$/.test(x))) { noteImageLeft(h, sandbox, dir); continue; }
        const a = imageAcl(dir); if (a.owner !== a.sid) { noteImageLeft(h, sandbox, dir); continue; }
        if (files.some(f => f !== IMG_MANIFEST && !IMG_LEASE.test(f) && !listed.includes(f))) { noteImageLeft(h, sandbox, dir); continue; }   // 夾內有清單以外的檔：不刪
        removeImageFiles(h, sandbox, dir, [...files.filter(f => listed.includes(f) || IMG_LEASE.test(f)), IMG_MANIFEST].filter((x, i, arr) => arr.indexOf(x) === i));
      } catch { noteImageLeft(h, sandbox, dir); }
    }
  } catch { return; }
}
// 折衷一組禁止讀的三個實體位置（Sol 閱碼必改 2：用實體位置）；任何一個讀不到即 null
export function agyImagePaths(h, sandbox = '') {
  // 文字寫法與實體位置不同（目錄轉接、映射磁碟）即當讀不到：禁止清單只有實體寫法，文字寫法會漏擋，改用全禁一組（顧問 12-27）
  const real = p => { try { const r = fs.realpathSync.native(p); return path.resolve(r).toLowerCase() === path.resolve(p).toLowerCase() ? r : ''; } catch { return ''; } };
  const data = dataDirFor(h, sandbox);
  if (!h?.root || !data) return null;
  const p = { usersRoot: real(path.dirname(os.userInfo().homedir)), projectRoot: real(path.dirname(path.resolve(h.root))), dataDir: real(path.resolve(data)) };
  return Object.values(p).every(Boolean) ? p : null;
}
// 讀圖資格綁定本機及實際位置（Sol 閱碼應改 10）：認證時寫入，用時核對同一個值；搬了位置或換了電腦即要重新認證
// 交入卡「會不會看這張圖」（server.mjs certInfo 的 imgs）照認證所屬工具的宿主檔判定（驗收例 2）：直接讀檔的工具（沒有 io，即 Claude Code）全部交；
// 整包工具要宿主檔宣告 images 才交（不交 .gif）：arg＝以附圖參數交（Codex）；workspace＝只在認證時證實讀得到圖（imagesOk）而本機及位置與認證相同才交（Antigravity，與交圖同一判定，Sol 閱碼應改 10）；沒有宣告即不交
export function certImages(c, root) {
  if (!c) return 'all';
  const h = hosts(root).find(x => x.id === c.host || x.file === c.host);   // 與 certCurrent 同一配對（測試以宿主檔路徑認證）
  if (!h) return 'none';   // 認證所屬工具的宿主檔找不到：保守寫未能讀圖
  if (h.io !== 'bundle') return 'all';
  if (h.images === 'arg') return 'nogif';
  if (h.images === 'workspace') return c.imagesOk === true && !!c.imagesEnv && c.imagesEnv === agyImageEnvKey(h, '') ? 'nogif' : 'none';
  return 'none';
}
export function agyImageEnvKey(h, sandbox = '') {
  const p = agyImagePaths(h, sandbox);
  return p ? crypto.createHash('sha256').update(JSON.stringify([os.hostname().toLowerCase(), h.id, p.usersRoot.toLowerCase(), p.projectRoot.toLowerCase(), p.dataDir.toLowerCase()])).digest('hex') : '';
}
// P18-b 附錄己：選用折衷一組的條件逐項核對；任何一項不符回 null（照全禁一組，圖片不交）
export function agyImagePlan(h, sandbox, images, { probe, why } = {}) {   // why：傳入物件即寫回不用折衷一組的原因（只分辨 settings）
  if (process.platform !== 'win32') return null;
  const data = dataDirFor(h, sandbox), cert = data ? readJSON(path.join(data, 'ledger', 'adapter-cert.json'), null) : null;
  if (!h.root || (probe !== true && (!cert || cert.host !== h.id || cert.imagesOk !== true || cert.argsHash !== hashHost(h) || !cert.imagesEnv || cert.imagesEnv !== agyImageEnvKey(h, sandbox)))) return null;
  const folder = prepareAgyImageFolder(h, sandbox, images);
  if (!folder?.ok) return null;
  const slash = p => String(p || '').replace(/\\/g, '/'), physical = agyImagePaths(h, sandbox);
  if (!physical) { folder.cleanup(); return null; }   // 讀不到實體位置即不用折衷一組（Sol 閱碼必改 2）
  const paths = { usersRoot: slash(physical.usersRoot), projectRoot: slash(physical.projectRoot), dataDir: slash(physical.dataDir) };
  const settings = AGY_IMAGE_TEMPLATE.replace('{usersRoot}', JSON.stringify(paths.usersRoot).slice(1, -1)).replace('{projectRoot}', JSON.stringify(paths.projectRoot).slice(1, -1)).replace('{dataDir}', JSON.stringify(paths.dataDir).slice(1, -1));
  if (!agyImageSettingsOk(settings, paths, folder.dir)) { folder.cleanup(); if (why) why.reason = 'settings'; return null; }   // 驗收例 13：填好的設定核對不過 → 執行層不開 AI
  if (!folder.verify()) { folder.cleanup(); return null; }   // 啟動前再核實圖片夾仍是同一個受保護的實體資料夾（不符即全禁一組，13b）
  return { dir: folder.dir, paths: folder.paths, settings, cleanup: folder.cleanup, addLease: folder.addLease };
}
export function prepareAgyImageFolder(h, sandbox, images) {
  if (process.platform !== 'win32') return { ok: false, reason: 'platform' };
  const area = agyImageArea(h, sandbox); let dir = '', files = [], reason = 'area';
  try {
    if (!area) throw new Error('area');
    fs.mkdirSync(area, { recursive: true });
    if (!imageAreaOk(area)) throw new Error('area');
    const candidate = path.join(area, crypto.randomBytes(8).toString('hex')); fs.mkdirSync(candidate); dir = candidate;
    reason = 'acl';
    const before = imageAcl(dir), icacls = (process.env.SOS_TEST_ACL === '1' && process.env.SOS_ICACLS) || (process.env.SystemRoot && path.join(process.env.SystemRoot, 'System32', 'icacls.exe'));
    if (!icacls) throw new Error('acl');
    const r = spawnSync(icacls, [dir, '/inheritance:r', '/grant:r', `*${before.sid}:(OI)(CI)F`, '*S-1-5-18:(OI)(CI)F'], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    const verify = () => { try { const st = fs.lstatSync(dir); return !st.isSymbolicLink() && st.isDirectory() && !!physicalSame(dir) && imageAclOk(imageAcl(dir), before.sid); } catch { return false; } };
    if (r.error || r.status !== 0 || !verify()) throw new Error('acl');
    reason = 'copy';
    if (!Array.isArray(images) || images.length > MAX_IMAGES) throw new Error('images');
    const names = [];
    for (const image of images) {
      if (!image || !/^img-\d+\.(?:jpg|jpeg|png|webp)$/.test(image.name) || names.includes(image.name) || !fs.statSync(image.src).isFile() || fs.statSync(image.src).size > 10485760) throw new Error('image');
      names.push(image.name);
    }
    // 先寫預定檔名清單及租約，才抄圖：中途停止，清理亦照清單刪得走（Sol 第 7 至 8 批閱碼必改 5）
    fs.writeFileSync(path.join(dir, IMG_MANIFEST), JSON.stringify(names), { flag: 'wx' }); files.push(IMG_MANIFEST);
    const lease = `.crewzero-img-${process.pid}.lease`;
    fs.writeFileSync(path.join(dir, lease), '', { flag: 'wx' }); files.push(lease);
    for (const image of images) { files.unshift(image.name); fs.copyFileSync(image.src, path.join(dir, image.name), fs.constants.COPYFILE_EXCL); }
    const images2 = [...names];
    if (!verify()) throw new Error('acl');   // 抄圖後再核實
    const addLease = pid => { const name = `.crewzero-img-child-${pid}.lease`; try { fs.writeFileSync(path.join(dir, name), '', { flag: 'wx' }); files.unshift(name); return true; } catch { return false; } };
    return { ok: true, dir, paths: images2.map(f => path.join(dir, f)), verify, addLease, cleanup: () => removeImageFiles(h, sandbox, dir, files) };
  } catch { if (dir) removeImageFiles(h, sandbox, dir, files); return { ok: false, reason }; }
}
// 租約三種狀態：live（有一個租約的程序仍在）、dead（沒有租約或全部程序已結束）、unknown（讀不到資料夾）；只清 dead
const leaseState = dir => {
  let names; try { names = fs.readdirSync(dir); } catch { return 'unknown'; }
  return names.some(f => { const m = JOB_LEASE.exec(f); return m && pidAlive(Number(m[1])); }) ? 'live' : 'dead';
};
function noteJobLeft(h, sandbox, dir) {
  try { const ledger = path.join(dataDirFor(h, sandbox), 'ledger'); if (fs.existsSync(ledger)) fs.appendFileSync(path.join(ledger, 'runs.log'), `[${localIso()}] AI 工具的隔離資料夾未能刪走，下次開工再清：${path.basename(dir)}\n`); } catch { }
}
// 照當刻逐檔列出的清單刪：只刪工作資料夾區之內、名字合格的實體資料夾；先原子換成本程序獨有的 .del- 名，換名後再核對租約
// （其他程序同時以原名開新工作也不會被刪）；不跟連結（見連結即停，整個資料夾留待下次並記入 runs.log）。
// 計劃第 2 版：每件工作的資料夾用隨機唯一名，不再由工作資料夾推算；同名重用不會發生，原有的工作夾區鎖（防同名夾被換走）已無保護對象，拿走。
// 清理照舊：先原子換成 .del- 暫存名、換名後再核對租約；兩個程序同時清同一個失效夾，換名只有一個成功，另一個見已不存在即當完成。
function removeJobHome(h, dir, sandbox = '') {
  const area = jobArea(h, sandbox), name = path.basename(dir || '');
  if (!area || !dir || !areaIsSafe(h, sandbox) || foldPath(path.dirname(path.resolve(dir))) !== foldPath(path.resolve(area)) || !(JOB_NAME.test(name) || NEW_JOB.test(name) || DEL_JOB.test(name))) return false;
  try { return removeJobHomeLocked(h, dir, sandbox, area, name); } catch { noteJobLeft(h, sandbox, dir); return false; }
}
function removeJobHomeLocked(h, dir, sandbox, area, name) {
  let st; try { st = fs.lstatSync(dir); } catch (e) { if (e?.code === 'ENOENT') return true; noteJobLeft(h, sandbox, dir); return false; }
  if (st.isSymbolicLink() || !st.isDirectory()) { noteJobLeft(h, sandbox, dir); return false; }
  // 鎖內先核對租約：仍有活躍租約或讀不到的一律保留（連 .del- 暫存名亦重查）
  if (leaseState(dir) !== 'dead') { noteJobLeft(h, sandbox, dir); return false; }
  let target = dir;
  if (!DEL_JOB.test(name)) {
    target = path.join(area, `.del-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
    try { retryBusy(() => fs.renameSync(dir, target)); } catch (e) { if (e?.code === 'ENOENT') return true; noteJobLeft(h, sandbox, dir); return false; }
    if (leaseState(target) !== 'dead') { try { if (!fs.existsSync(dir)) fs.renameSync(target, dir); } catch { } noteJobLeft(h, sandbox, dir); return false; }
  }
  const files = [], dirs = [];
  const walk = (d, real) => {
    const s = fs.lstatSync(d);
    if (s.isSymbolicLink() || foldPath(fs.realpathSync.native(d)) !== foldPath(real)) throw new Error('link');
    if (s.isDirectory()) { for (const n of fs.readdirSync(d)) walk(path.join(d, n), path.join(real, n)); dirs.push(d); }
    else files.push(d);
  };
  try {
    walk(target, path.join(fs.realpathSync.native(area), path.basename(target)));
    for (const f of files) retryBusy(() => fs.unlinkSync(f));
    for (const d of dirs) retryBusy(() => fs.rmdirSync(d));
    return true;
  } catch { noteJobLeft(h, sandbox, target); return false; }
}
// 中斷遺下的資料夾：租約確定已失效（dead）的才清，讀不到的不清；暫存名（.new-、.del-）按名內程序編號判。
function sweepJobHomes(h, sandbox = '') {
  const area = jobArea(h, sandbox);
  let names = []; try { names = fs.readdirSync(area); } catch { return; }
  for (const n of names) {
    const m = NEW_JOB.exec(n) || DEL_JOB.exec(n), dir = path.join(area, n);
    if (m ? pidAlive(Number(m[1])) : !JOB_NAME.test(n) || leaseState(dir) !== 'dead') continue;
    removeJobHome(h, dir, sandbox);
  }
}
function newJobHome(h, sandbox) {
  const area = jobArea(h, sandbox);
  if (!area || !areaIsSafe(h, sandbox)) return { ok: false, reason: 'AI 工具的隔離資料夾位置不安全，未有啟動 AI 工具。' };
  try {
    fs.mkdirSync(area, { recursive: true, mode: 0o700 });
    if (!areaIsSafe(h, sandbox)) return { ok: false, reason: 'AI 工具的隔離資料夾位置不安全，未有啟動 AI 工具。' };
  } catch { return { ok: false, reason: '無法建立 AI 工具的隔離資料夾，未有啟動 AI 工具。' }; }
  try { return newJobHomeLocked(h, sandbox, area); }
  catch { return { ok: false, reason: '無法建立 AI 工具的隔離資料夾，未有啟動 AI 工具。' }; }
}
function newJobHomeLocked(h, sandbox, area) {
  try { sweepJobHomes(h, sandbox); } catch { }
  let home = '';
  for (let n = 0; n < 5 && (!home || fs.existsSync(home)); n++) home = path.join(area, 'job-' + crypto.randomBytes(12).toString('hex'));
  if (fs.existsSync(home)) return { ok: false, reason: '無法建立 AI 工具的隔離資料夾，未有啟動 AI 工具。' };
  // 先在暫存名建好並寫入租約，才換成正式名：清理不會見到沒有租約的半成品；中途失敗即收回本次暫存夾
  const tmp = path.join(area, `.new-${process.pid}-${crypto.randomBytes(4).toString('hex')}`), lease = path.join(tmp, `.crewzero-job-${process.pid}.lease`);
  let created = false;
  try {
    fs.mkdirSync(tmp, { mode: 0o700 }); created = true;
    fs.writeFileSync(lease, 'active', { flag: 'wx' });
    retryBusy(() => fs.renameSync(tmp, home));
    return { ok: true, home };
  } catch {
    // 只收回本次真的建了的暫存夾（Sol 第 7 批閱碼必改 6）
    if (created) { try { fs.unlinkSync(lease); } catch { } removeJobHome(h, tmp, sandbox); }
    return { ok: false, reason: '無法建立 AI 工具的隔離資料夾，未有啟動 AI 工具。' };
  }
}
function hasDotPart(value) { return /(?:^|[\\/])\.\.?($|[\\/])/.test(String(value || '')); }
function physicalExisting(value) {
  let cur = path.resolve(value || '.');
  while (true) {
    try { return fs.realpathSync.native(cur); } catch { }
    const parent = path.dirname(cur);
    if (parent === cur) return '';
    cur = parent;
  }
}
// 只移除隔離 Codex home 內完全由 CLI 信任紀錄組成的設定。
export function clearCliTrust(h, sandbox = '', home = jobHomeFor(h, sandbox)) {
  const value = h?.env?.CODEX_HOME;
  if (h?.id !== 'codex' || typeof value !== 'string' || !HOME_VALUE.test(value) || hasDotPart(value)) return;
  const dir = adapterValue(h, value, sandbox, home), file = path.join(dir, 'config.toml');
  if (!insideArea(h, dir, sandbox) || !insideArea(h, file, sandbox)) return;
  try {
    if (!fs.lstatSync(file).isFile()) return;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.length && lines.every(line => /^\[projects\.(?:'[^'\r\n]+'|"[^"\r\n]+")\]$/.test(line) || /^trust_level\s*=\s*"(?:trusted|untrusted)"$/.test(line))) fs.unlinkSync(file);
  } catch { } // 讀取或刪除失敗時保留檔案，讓既有安全檢查拒絕。
}
function isolatedHomesAreSafe(h, sandbox = '', home = jobHomeFor(h, sandbox)) {
  if (!h?.env) return true;
  if (!areaIsSafe(h, sandbox)) return false;
  const blocked = [
    'AGENTS.md', 'AGENTS.override.md', 'GEMINI.md', 'config.toml', 'settings.json',
    path.join('.gemini', 'AGENTS.md'), path.join('.gemini', 'GEMINI.md'),
    path.join('.gemini', 'config', 'AGENTS.md'), path.join('.gemini', 'config', 'GEMINI.md'),
    path.join('.gemini', 'antigravity-cli', 'settings.json')
  ];
  for (const value of Object.values(h.env)) {
    if (typeof value !== 'string' || !HOME_VALUE.test(value) || hasDotPart(value)) return false;
    const dir = adapterValue(h, value, sandbox, home);
    if (!insideArea(h, dir, sandbox)) return false;
    for (const name of blocked) if (fs.existsSync(path.join(dir, name))) return false;
  }
  return true;
}
// 每次子程序都用同一份乾淨環境；隔離 home 必須在啟動前存在，否則 Codex 會拒絕使用它。
// 有隔離 env 的宿主：任何一項核對、建夾失敗即回 null（呼叫者拒絕啟動），不會沿用父程序的 HOME 等原本環境（Sol 閱碼必改 6）。
export function adapterEnv(h, sandbox = '', home = jobHomeFor(h, sandbox)) {
  const env = cleanEnv();
  if (!h?.env) return env;
  if (!isolatedHomesAreSafe(h, sandbox, home)) return null;
  for (const [key, value] of Object.entries(h.env)) {
    const target = adapterValue(h, value, sandbox, home);
    if (!target || !insideArea(h, target, sandbox)) return null;
    fs.mkdirSync(target, { recursive: true });
    if (!insideArea(h, target, sandbox)) return null;
    env[key] = target;
  }
  return env;
}
// Codex 的隔離 home 不保留憑證；同一個 home 可同時由工作及版本／登入探測使用。
// 以短暫鎖和每個使用者的租約協調，最後一個使用者才清理登入檔。
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const foldPath = value => process.platform === 'win32' ? value.toLocaleLowerCase('en-US') : value;
function samePhysicalPath(a, b) {
  try {
    const ra = fs.realpathSync.native(a), rb = fs.realpathSync.native(b);
    return foldPath(ra) === foldPath(rb);
  } catch { return foldPath(path.resolve(a)) === foldPath(path.resolve(b)); }
}
// 鎖內記下持鎖程序編號：持鎖一刻程序被關（例如伺服器被關）會遺下鎖，之後每次都當「另一個程序處理中」而登入查詢誤報未登入；
// 持鎖程序已結束，或沒有編號（舊版遺下、或剛建夾）而鎖已超過 10 秒，即收回再試（P18-b 第 11 批）
function staleAuthLock(lock, owner) {
  let pid = NaN; try { pid = Number(fs.readFileSync(owner, 'utf8')); } catch { }
  let dead = false;
  if (Number.isInteger(pid) && pid > 0) { try { process.kill(pid, 0); } catch (e) { dead = e?.code !== 'EPERM'; } }
  else { try { dead = Date.now() - fs.statSync(lock).mtimeMs > 10000; } catch { } }
  if (!dead) return false;
  try { if (Number.isInteger(pid) && pid > 0 && Number(fs.readFileSync(owner, 'utf8')) !== pid) return false; fs.unlinkSync(owner); } catch { }
  try { fs.rmdirSync(lock); return true; } catch { return false; }
}
function withAuthLock(home, work) {
  const lock = path.join(home, '.startup-os-auth.lock'), owner = path.join(lock, 'owner');
  for (let n = 0; n < 100; n++) {
    try {
      fs.mkdirSync(lock);
      try { fs.writeFileSync(owner, String(process.pid)); } catch { }
      try { return work(); } finally { try { fs.unlinkSync(owner); } catch { } try { fs.rmdirSync(lock); } catch { } }
    } catch (e) {
      if (e?.code !== 'EEXIST') return { ok: false, reason: '無法安全準備 AI 工具登入檔。' };
      if (staleAuthLock(lock, owner)) continue;
      pause(20);
    }
  }
  return { ok: false, busy: true, reason: 'AI 工具登入檔正由另一個程序處理，請重試。' };
}
// 活躍租約：檔名帶 PID；程序已結束嘅租約當作失效並清走（中斷嘅程序唔會永遠鎖住登入檔）
const LEASE = /^\.startup-os-auth-(\d+)-\w+\.lease$/;
function liveLeases(home) {
  const live = [];
  for (const f of fs.readdirSync(home)) {
    const m = LEASE.exec(f); if (!m) continue;
    let alive = false; try { process.kill(Number(m[1]), 0); alive = true; } catch (e) { alive = e?.code === 'EPERM'; }
    if (alive) live.push(f); else try { fs.unlinkSync(path.join(home, f)); } catch { }
  }
  return live;
}
function authHandoff(h, sandbox = '', jobHome = jobHomeFor(h, sandbox)) {
  if (h?.id !== 'codex' || !h?.env?.CODEX_HOME) return { ok: true, cleanup: () => { } };
  const home = adapterValue(h, h.env.CODEX_HOME, sandbox, jobHome);
  if (!insideArea(h, home, sandbox)) return { ok: false, reason: '隔離登入資料夾不安全。', cleanup: () => { } };
  // 測試用 SOS_CODEX_AUTH 指向合成檔，永遠唔連結真登入檔
  const source = process.env.SOS_CODEX_AUTH || path.join(os.homedir(), '.codex', 'auth.json'), target = path.join(home, 'auth.json');
  // 隔離 home 只在活躍租約期間持有登入檔硬連結（跨磁碟才複製）。P18-a：拿走 cap_sid 條件（決定性小試 p1：沒有 cap_sid 照樣啟動及上網）。
  const entries = [{ source, target, marker: target + '.startup-os-managed' }];
  const lease = path.join(home, `.startup-os-auth-${process.pid}-${crypto.randomBytes(8).toString('hex')}.lease`);
  try { fs.mkdirSync(home, { recursive: true }); } catch { return { ok: false, reason: '無法建立隔離登入資料夾。', cleanup: () => { } }; }
  // source 與 target 相同（包括符號連結的同一實體）時，絕不可先清理 target。
  if (samePhysicalPath(source, target)) return { ok: true, cleanup: () => { } };
  const prepared = withAuthLock(home, () => {
    const made = [];
    const remove = entry => { try { fs.unlinkSync(entry.target); } catch { } try { fs.unlinkSync(entry.marker); } catch { } };
    try {
      if (!fs.statSync(source).isFile()) return { ok: false, reason: '找不到 AI 工具登入資料：請先在該 AI 工具正常登入並使用一次，再按重試。' };
      const leases = liveLeases(home);
      if (entries.some(entry => fs.existsSync(entry.target) && !fs.existsSync(entry.marker))) return { ok: false, reason: '隔離登入檔狀態不明，未有啟動 AI 工具。' };
      if (!leases.length) for (const entry of entries) if (fs.existsSync(entry.marker)) remove(entry);
      for (const entry of entries) if (!fs.existsSync(entry.target)) {
        try { fs.linkSync(entry.source, entry.target); }
        catch (e) {
          if (!['EXDEV', 'EPERM', 'EOPNOTSUPP', 'ENOTSUP'].includes(e?.code)) throw e;
          fs.copyFileSync(entry.source, entry.target, fs.constants.COPYFILE_EXCL);
        }
        made.push(entry);
        fs.writeFileSync(entry.marker, 'managed');
      }
      fs.writeFileSync(lease, 'active', { flag: 'wx' });
      return { ok: true };
    } catch {
      // 交接失敗：收回今次建立嘅租約；登入檔與沙盒身份檔同樣不留在 data。
      try { fs.unlinkSync(lease); } catch { }
      if (made.length && !liveLeases(home).length) made.forEach(remove);
      return { ok: false, reason: '無法安全準備 AI 工具登入檔。' };
    }
  });
  if (!prepared.ok) return { ...prepared, cleanup: () => { } };
  return {
    ok: true,
    cleanup: () => {
      withAuthLock(home, () => {
        try { fs.unlinkSync(lease); } catch { }
        const active = liveLeases(home).length > 0;
        if (!active) for (const entry of entries) if (fs.existsSync(entry.marker) && !samePhysicalPath(entry.source, entry.target)) {
          try { fs.unlinkSync(entry.target); } catch { }
          try { fs.unlinkSync(entry.marker); } catch { }
        }
        return { ok: true };
      });
    }
  };
}
// 有工作資料夾＝一件工作：建全新隔離資料夾，cleanup 照清單刪走；沒有工作資料夾＝探測：用 shared。沒有隔離 env 的宿主（Claude Code）不建夾、不清理。
// opts.auth === false：查版本用。不放登入檔，並用專用的 version 夾（不是共用的 shared 夾）：登入探測會在 shared 夾放登入檔，
// 查版本若用同一夾便看得到（P18-b 第 7 批：查版本一律碰不到登入檔，亦免兩個程序同時在同一夾放取登入檔而互相拒絕）
export function preparedAdapter(h, sandbox = '', opts = {}) {
  if (!h?.env) return { env: cleanEnv(), cleanup: () => { }, handoff: { ok: true, cleanup: () => { } } };
  const refuse = (reason, cleanup = () => { }) => ({ env: cleanEnv(), cleanup, handoff: { ok: false, reason, cleanup: () => { } } });
  if (!isolatedEnv(h)) return refuse('AI 工具的限制設定不完整。');
  const versionArea = !sandbox && opts.auth === false ? jobArea(h, '') : '';
  const job = sandbox ? newJobHome(h, sandbox) : opts.auth === false ? (versionArea ? { ok: true, home: path.join(versionArea, 'version') } : { ok: false, reason: 'AI 工具的限制設定不完整。' }) : { ok: true, home: jobHomeFor(h, '') };
  if (!job.ok) return refuse(job.reason);
  // 收回本次工作夾：先解除本次租約（之後刪不走的，下次清理見到已失效租約會再試）
  const home = job.home, drop = () => { if (!sandbox) return; try { fs.unlinkSync(path.join(home, `.crewzero-job-${process.pid}.lease`)); } catch { } removeJobHome(h, home, sandbox); };
  let env = null, handoff = null;
  try {
    clearCliTrust(h, sandbox, home);
    env = isolatedHomesAreSafe(h, sandbox, home) ? adapterEnv(h, sandbox, home) : null;
    if (env) handoff = opts.auth === false ? { ok: true, cleanup: () => { } } : authHandoff(h, sandbox, home);
  } catch { env = null; }
  if (!env || !handoff) { drop(); return refuse('AI 工具的限制設定不完整。'); }
  if (!handoff.ok) return { env: cleanEnv(), cleanup: drop, handoff };
  let cleaned = false;
  // 第 4 批：讀齊隔離資料夾內的會話紀錄核對，放在 cleanup（刪走資料夾）之前
  // release：未能確認 AI 工具已結束時只解除本程序的租約，資料夾留給下次清理（工具程序自己的租約失效後才清；Sol 第 2 版閱碼必改 1、7）
  return { env, home, cleanup: () => { if (cleaned) return; cleaned = true; try { handoff.cleanup(); clearCliTrust(h, sandbox, home); } finally { drop(); } }, release: () => { if (sandbox) try { fs.unlinkSync(path.join(home, `.crewzero-job-${process.pid}.lease`)); } catch { } }, handoff };
}
export function version(h) {
  clearCliTrust(h);
  const c = resolveCommand(h.command);
  if (c.why) return '';
  if (!restrictions(h)) return '';
  const prepared = preparedAdapter(h, '', { auth: false });
  if (!prepared.handoff.ok) { prepared.cleanup(); return ''; }
  try { const r = spawnSync(c.command, [...c.prefix, ...(h.versionArgs || ['--version'])], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 10000, env: prepared.env }); return r.status === 0 ? (r.stdout || r.stderr).trim() : ''; } catch { return ''; } finally { prepared.cleanup(); }
}
export function login(h) {
  clearCliTrust(h);
  const probe = h?.loginProbe;
  if (!probe || !Array.isArray(probe.args)) return null;
  const c = resolveCommand(h.command);
  if (c.why) return false;
  if (!restrictions(h)) return false;
  const prepared = preparedAdapter(h);
  if (!prepared.handoff.ok) { prepared.cleanup(); return prepared.handoff.busy ? null : false; }   // 登入檔正由另一程序處理＝不知道，不當未登入
  try {
    const r = spawnSync(c.command, [...c.prefix, ...probe.args.map(String)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 15000, env: prepared.env });
    // J2 登入提示：只有工具真的回了退出碼才判斷；逾時或未能執行（status 不是整數）＝不知道，不當未登入（免機器忙時誤報登入過期）
    if (!Number.isInteger(r.status)) return null;
    return r.status === (Number.isInteger(probe.okExit) ? probe.okExit : 0);
  } catch { return null; } finally { prepared.cleanup(); }
}
function normalizedArgs(args, required) {
  const aliases = new Map();
  for (const [canonical, names] of Object.entries(required?.aliases || {})) {
    aliases.set(String(canonical), String(canonical));
    for (const name of Array.isArray(names) ? names : []) aliases.set(String(name), String(canonical));
  }
  const out = [];
  for (const raw of args.map(String)) {
    const eq = /^--?[\w-]+=/.test(raw) ? raw.indexOf('=') : -1, flag = eq >= 0 ? raw.slice(0, eq) : raw, canonical = aliases.get(flag) || flag;
    out.push(canonical);
    if (eq >= 0) out.push(raw.slice(eq + 1));
  }
  return out;
}
function pairedArgsAreSafe(args, required) {
  const pairs = Array.isArray(required?.pairs) ? required.pairs : [];
  const allowed = new Map();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2) return false;
    const [flag, value] = pair.map(String);
    if (!allowed.has(flag)) allowed.set(flag, new Set());
    allowed.get(flag).add(value);
  }
  for (const [flag, values] of allowed) {
    const seen = new Map();
    for (let i = 0; i < args.length; i++) {
      const arg = String(args[i]);
      if (arg === flag) {
        const value = String(args[++i] ?? '');
        if (!values.has(value)) return false;
        seen.set(value, (seen.get(value) || 0) + 1);
      } else if (arg.startsWith(flag + '=')) return false;
    }
    for (const value of values) if (seen.get(value) !== 1) return false;
  }
  return true;
}
export const validModel = model => typeof model === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(model);
const validEffort = effort => ['low', 'medium', 'high', 'xhigh', 'max'].includes(effort);
function modelsAreSafe(h) {
  if (h.args !== undefined && (!Array.isArray(h.args) || h.args.some(a => typeof a !== 'string'))) return false;
  // 清單探測只可以係唯讀查詢：唔准帶旗標、佔位或者提示文字
  if (h.modelsProbe && (!Array.isArray(h.modelsProbe.args) || !h.modelsProbe.args.length || h.modelsProbe.args.length > 2 || h.modelsProbe.args.some(a => typeof a !== 'string' || a.startsWith('-') || /[{}\s]/.test(a)))) return false;
  if (h.chat && [h.chat.fastModel, h.chat.reviewModel].some(m => m !== undefined && !validModel(m))) return false;
  const args = h.args || [], modelCount = args.reduce((n, a) => n + (String(a).match(/\{model\}/g) || []).length, 0);
  if (args.some((a, i) => a.includes('{agyHome}') && !(h.id === 'agy' && a === AGY_SETTINGS && args[i - 1] === '--settings'))) return false;
  const effortArgs = args.filter(a => String(a).includes('{effort}'));
  if (!Object.hasOwn(h, 'models')) return modelCount === 0 && effortArgs.length === 0;
  const table = h.models;
  if (!table || typeof table !== 'object' || Array.isArray(table) || !Array.isArray(table.everyday)) return false;
  const mi = args.indexOf('{model}');
  if (modelCount !== 1 || mi < 1 || args[mi - 1] !== '--model' || args.filter(a => a === '--model' || String(a).startsWith('--model=')).length !== 1) return false;
  if (effortArgs.length > 1 || effortArgs.some(a => a !== 'model_reasoning_effort="{effort}"')) return false;
  return Object.entries(table).filter(([k]) => !['note', 'timeoutMinutes'].includes(k)).every(([, list]) => Array.isArray(list) && list.length > 0 && list.every(c => c && validModel(c.model) && (c.effort === undefined ? !effortArgs.length : validEffort(c.effort))));
}
// 練習限制由程式固定，不能由宿主檔自訂放寬。
export function chatRestrictions(h) {
  if (h?.id === 'test') {
    if (typeof h.file !== 'string') return true;
    const dir = path.win32.dirname(h.file);
    return !(path.win32.basename(dir).toLowerCase() === 'hosts' && path.win32.basename(path.win32.dirname(dir)).toLowerCase() === 'adapters');
  }
  if (!h?.chat) return true;
  const protocol = h.chat.protocol ?? 'claude-stream', args = h.chat.args;
  if (!Array.isArray(args) || args.some(x => typeof x !== 'string')) return false;
  const specs = {
    codex: { protocol: 'per-turn', flags: ['--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '--ephemeral', '--json'],
      pairs: { '-C': '{cwd}', '-s': 'read-only', '--model': '{model}', '-o': '{outfile}' },
      repeated: { '-c': ['windows.sandbox="unelevated"', 'approval_policy="never"', 'web_search="disabled"', 'project_doc_max_bytes=0', 'skills.include_instructions=false', 'model_reasoning_effort="low"'],
        '--disable': ['apps', 'browser_use', 'browser_use_external', 'computer_use', 'plugins', 'remote_plugin', 'image_generation', 'multi_agent', 'goals', 'memories', 'hooks', 'in_app_browser', 'shell_tool', 'unified_exec'] } },
    agy: { protocol: 'agy-stream', flags: ['--sandbox', '--disable-slash-commands'],
      pairs: { '--input-format': 'stream-json', '--output-format': 'stream-json', '--mode': 'accept-edits', '--model': '{model}', '--settings': null } },
    claude: { protocol: 'claude-stream', flags: ['-p', '--verbose', '--include-partial-messages', '--restricted', '--safe-mode', '--strict-mcp-config', '--no-session-persistence'],
      pairs: { '--input-format': 'stream-json', '--output-format': 'stream-json', '--tools': '', '--model': '{model}', '--system-prompt-file': '{system}', '--max-budget-usd': '1' } }
  };
  const spec = specs[h.id];
  if (!Object.hasOwn(specs, h.id) || protocol !== spec.protocol) return false;
  if (h.id === 'codex' && (args[0] !== 'exec' || args.at(-1) !== '-')) return false;
  const a = h.id === 'codex' ? args.slice(1, -1) : args;
  const remaining = new Set([...spec.flags, ...Object.keys(spec.pairs)]);
  const repeated = Object.fromEntries(Object.entries(spec.repeated || {}).map(([k, v]) => [k, new Set(v)]));
  let settings;
  for (let i = 0; i < a.length; i++) {
    const flag = a[i];
    if (Object.hasOwn(repeated, flag)) {
      if (++i >= a.length || !repeated[flag].delete(a[i])) return false;
    } else {
      if (!remaining.delete(flag)) return false;
      if (Object.hasOwn(spec.pairs, flag)) {
        if (++i >= a.length) return false;
        if (flag === '--settings') settings = a[i];
        else if (a[i] !== spec.pairs[flag]) return false;
      }
    }
  }
  if (remaining.size || Object.values(repeated).some(values => values.size)) return false;
  if (h.id !== 'agy') return true;
  let s; try { s = JSON.parse(settings); } catch { return false; }
  if (!s || typeof s !== 'object' || Array.isArray(s) || Object.keys(s).some(k => !['permissions', 'allowNonWorkspaceAccess', 'enableTerminalSandbox'].includes(k))) return false;
  const p = s.permissions;
  return !!p && typeof p === 'object' && !Array.isArray(p) && Object.keys(p).every(k => ['deny', 'allow'].includes(k)) &&
    Array.isArray(p.deny) && ['command(*)', 'read_url(*)', 'execute_url(*)', 'mcp(*)', 'unsandboxed(*)', 'write_file(*)', 'read_file(*)', 'search_web(*)'].every(x => p.deny.includes(x)) &&
    (!Object.hasOwn(p, 'allow') || (Array.isArray(p.allow) && p.allow.length === 0)) && s.allowNonWorkspaceAccess === false && s.enableTerminalSandbox === true;
}
// P18-a 第 3 批：Codex、Antigravity 只接受程式內固定的整包參數表（宿主檔不可自行放寬、加旗標或改上限）。
// 參數照決定性小試 p18-probe4.mjs 實測；Codex 程式執行工具不關（附錄丁乙），不加 --ephemeral；web_search 只准 live（可上網）或 disabled（不可上網一組）。
const CODEX_DISABLE = ['apps', 'browser_use', 'browser_use_external', 'computer_use', 'plugins', 'remote_plugin', 'image_generation', 'multi_agent', 'multi_agent_v2', 'goals', 'memories', 'hooks', 'in_app_browser', 'view_image', 'shell_tool', 'unified_exec'];
const BUNDLE_SPECS = {
  codex: { images: 'arg', bundleMaxBytes: 400000, outputFormat: 'jsonl', env: { CODEX_HOME: '{home}', HOME: '{home}', USERPROFILE: '{home}' }, first: 'exec', last: '-',
    // 執行命令及版本、登入、型號探測同樣固定：探測會直接執行這些值並取得隔離環境（Sol 閱碼必改 4）
    run: { command: 'codex', versionArgs: ['--version'], loginProbe: { args: ['login', 'status'], okExit: 0 }, modelsProbe: null, modelsCache: null },
    flags: ['--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '--json'],
    pairs: { '-C': '{cwd}', '-s': 'read-only', '--model': '{model}', '--output-schema': '{schema}', '-o': '{outfile}' },
    repeated: { '-c': ['windows.sandbox="unelevated"', 'approval_policy="never"', 'project_doc_max_bytes=0', 'skills.include_instructions=false', 'model_reasoning_effort="{effort}"'], '--disable': CODEX_DISABLE },
    oneOf: { '-c': ['web_search="live"', 'web_search="disabled"'] } },
  agy: { images: 'workspace', bundleMaxBytes: 400000, bundleChunkChars: 60000, outputFormat: 'stream-json', env: { HOME: '{home}', USERPROFILE: '{home}' },
    run: { command: 'agy', versionArgs: ['--version'], loginProbe: { args: ['models'], okExit: 0 }, modelsProbe: { args: ['models'] }, modelsCache: null },
    flags: ['--no-server', '--disable-slash-commands'],
    pairs: { '--input-format': 'stream-json', '--output-format': 'stream-json', '--settings': AGY_SETTINGS, '--print-timeout': '25m', '--model': '{model}', '--json-schema': '{schema}' } }
};
function bundleHostIsSafe(h) {
  const spec = BUNDLE_SPECS[h.id], args = h.args, env = h.env;
  if (!spec || h.io !== 'bundle' || h.images !== spec.images || h.bundleMaxBytes !== spec.bundleMaxBytes || h.bundleChunkChars !== spec.bundleChunkChars || h.outputFormat !== spec.outputFormat || !Array.isArray(args) || args.some(a => typeof a !== 'string')) return false;
  if (Object.entries(spec.run).some(([k, v]) => JSON.stringify(h[k] ?? null) !== JSON.stringify(v))) return false;
  if (!env || typeof env !== 'object' || Array.isArray(env) || Object.keys(env).length !== Object.keys(spec.env).length || Object.entries(spec.env).some(([k, v]) => env[k] !== v)) return false;
  if ((spec.first && args[0] !== spec.first) || (spec.last && args.at(-1) !== spec.last)) return false;
  const a = args.slice(spec.first ? 1 : 0, spec.last ? -1 : undefined);
  const remaining = new Set([...spec.flags, ...Object.keys(spec.pairs)]);
  const repeated = Object.fromEntries(Object.entries(spec.repeated || {}).map(([k, v]) => [k, new Set(v)]));
  const oneOf = Object.fromEntries(Object.entries(spec.oneOf || {}).map(([k, v]) => [k, { values: new Set(v), seen: 0 }]));
  for (let i = 0; i < a.length; i++) {
    const flag = a[i];
    if (Object.hasOwn(repeated, flag) || Object.hasOwn(oneOf, flag)) {
      const value = a[++i];
      if (value === undefined) return false;
      if (repeated[flag]?.delete(value)) continue;
      if (oneOf[flag]?.values.has(value) && ++oneOf[flag].seen === 1) continue;
      return false;
    }
    if (!remaining.delete(flag)) return false;
    if (Object.hasOwn(spec.pairs, flag) && a[++i] !== spec.pairs[flag]) return false;
  }
  return !remaining.size && Object.values(repeated).every(s => !s.size) && Object.values(oneOf).every(o => o.seen === 1);
}
export function restrictions(h) {
  if (!h || !modelsAreSafe(h)) return false;
  if (h.id === 'codex' || h.id === 'agy') return bundleHostIsSafe(h) && (!h.chat || chatRestrictions(h)) && isolatedHomesAreSafe(h);
  const r = h.required || {}, a = normalizedArgs(h.args || [], r);
  const banned = [...(r.mustNotHave || []), ...(r.forbiddenFlags || [])].map(String);
  if ((r.mustHave || []).some(x => !a.includes(x)) || banned.some(x => a.some(v => String(v) === x || String(v).startsWith(x + '='))) || !pairedArgsAreSafe(a, r)) return false;
  // 工具清單只可以出現一次（第二個清單或等號寫法可能蓋過第一個）
  if (r.toolsFlag) { const i = a.indexOf(r.toolsFlag); if (i < 0 || !a[i + 1] || a.filter(v => String(v) === r.toolsFlag || String(v).startsWith(r.toolsFlag + '=')).length !== 1 || a[i + 1].split(',').some(t => !(r.toolsAllowed || []).includes(t))) return false; }
  // 網絡：允許清單只可以係網上搜尋同讀網頁；可以讀網頁就一定要明確禁止本機同私人網段（規劃書 5.2 第 3 點）
  const ai = a.indexOf('--allowedTools');
  if (ai >= 0) { for (let i = ai + 1; i < a.length && !a[i].startsWith('--'); i++) if (!(r.webTools || []).includes(a[i])) return false; }
  if (readsWeb(h) && (r.mustDeny || []).some(x => !a.includes(`WebFetch(domain:${x})`))) return false;
  if (h.chat && !chatRestrictions(h)) return false;
  return isolatedHomesAreSafe(h);
}
// 認證紀錄是否仍然適用於現在的設定（不開工具查版本，頁面每次讀回都可以用）
export function certCurrent(root, ledger) {
  const cert = readJSON(path.join(ledger, 'adapter-cert.json'), null);
  if (!cert) return false;
  const h = hosts(root).find(x => x.id === cert.host || x.file === cert.host);
  clearCliTrust(h);
  return !!(h && restrictions(h) && hashHost(h) === cert.argsHash && cert.version);
}
export function certified(root, ledger) {
  const cert = readJSON(path.join(ledger, 'adapter-cert.json'), null);
  if (!cert) return { code: 'none', reason: 'AI 工具未設定，設定好之後會自動繼續' };
  const h = hosts(root).find(x => x.id === cert.host || x.file === cert.host);
  const changed = { code: 'changed', reason: 'AI 工具設定已變更，須重新認證' };
  // 之前認證的工具已不在支援清單：照實寫原因；不帶 versionOnly，不會觸發自動重新認證
  if (!h && !process.env.SOS_ADAPTER && cert.host && !SUPPORTED_HOSTS.includes(cert.host)) return { ...changed, reason: 'AI 工具設定已變更：之前認證的 AI 工具已不再支援，請到「系統設定」選另一款並重新認證' };
  clearCliTrust(h);
  if (!h || !restrictions(h) || hashHost(h) !== cert.argsHash || !cert.version) return changed;
  const current = version(h);
  if (current !== cert.version) return current ? { ...changed, versionOnly: true, hostId: h.id, version: current } : changed;
  return { host: h, label: cert.label || h.label || h.name || 'AI 工具' };
}
export function cleanEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !/TOKEN|KEY|SECRET|PASSWORD|CREDENTIAL|BEARER|OAUTH/i.test(k) && !/^CLAUDE/i.test(k) && !/^CODEX_THREAD_ID$/i.test(k)));
}
// 認證使用專用提示；一般工作使用宿主檔的提示。
export function modelCandidates(h, role = 'everyday') {
  return h?.models?.[role] || h?.models?.everyday || [];
}
// 清單只用嚟揀已批准嘅候選，唔會自動加入新模型。探測失敗就照用首選。
export function pickModel(h, role = 'everyday', ctx = {}) {
  clearCliTrust(h, ctx.sandbox || '');
  const candidates = modelCandidates(h, role);
  if (!candidates.length) return null;
  const sandbox = ctx.sandbox || '', data = dataDirFor(h, sandbox), ledger = ctx.ledger || path.join(data, 'ledger');
  let available = null;
  if (h.modelsCache) {
    const cache = readJSON(adapterValue(h, h.modelsCache, sandbox), null);
    if (Array.isArray(cache?.models)) available = new Set(cache.models.filter(m => m && typeof m.slug === 'string' && (!m.deprecated || (Array.isArray(m.deprecated) && !m.deprecated.length))).map(m => m.slug));
  } else if (h.modelsProbe && restrictions(h)) {
    const file = path.join(ledger, 'model-list-' + h.id + '.json'), day = localIso().slice(0, 10), saved = readJSON(file, null);
    if (saved?.day === day) available = Array.isArray(saved.models) ? new Set(saved.models) : null;
    else {
      let models = null;
      const c = resolveCommand(h.command), prepared = c.why ? null : preparedAdapter(h); // 型號探測用 shared，不為探測建工作夾
      try {
        if (prepared?.handoff.ok) {
          const r = spawnSync(c.command, [...c.prefix, ...h.modelsProbe.args], { env: prepared.env, encoding: 'utf8', windowsHide: true, timeout: 15000 });
          if (r.status === 0) models = (r.stdout || '').split(/\r?\n/).map(l => l.trim().split(/\s+/)[0]).filter(validModel);
        }
      } catch { } finally { prepared?.cleanup(); }
      try { writeJSON(file, { day, models }); } catch { }
      if (models) available = new Set(models);
    }
  }
  return (available && candidates.find(c => available.has(c.model))) || candidates[0];
}
// 所有 AI 工作用同一組啟動參數（網絡規則都喺入面）；只係紅藍對打嘅角色換模型同時限
export function buildArgs(h, sandbox, prompt, opts = {}) {
  const outfile = path.join(sandbox, h.io === 'bundle' ? '.bundle-reply.json' : h.outputFile || 'last-message.txt');
  const candidates = modelCandidates(h, opts.role), chosen = opts.model === undefined ? candidates[0] : candidates.find(c => c.model === (typeof opts.model === 'string' ? opts.model : opts.model?.model) && (typeof opts.model === 'string' || c.effort === opts.model?.effort));
  if (h.models && (!modelsAreSafe(h) || !chosen)) throw new Error('AI 模型設定不合格');
  // 先代入模型再放提示文字，唔會改寫提示入面嘅佔位字樣。
  return h.args.map(a => adapterValue(h, a, sandbox, opts.home ?? jobHomeFor(h, sandbox)).replaceAll('{model}', chosen?.model || '').replaceAll('{effort}', chosen?.effort || '')
    .replaceAll('{schema}', h.io === 'bundle' ? path.resolve(sandbox, '.bundle-schema.json') : '{schema}').replaceAll('{schemaJson}', h.io === 'bundle' ? JSON.stringify(BUNDLE_SCHEMA) : '{schemaJson}')
    .replaceAll('{cwd}', sandbox).replaceAll('{outfile}', outfile).replaceAll('{prompt}', prompt || h.prompt || ''));
}
function hasOutput(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).some(e => e.isDirectory() ? hasOutput(path.join(dir, e.name)) : true); }
  catch (e) { return e.code !== 'ENOENT'; }
}
// J2 根修 R0：一次 AI 工作實際上網搜尋幾次（只作量度，不作把關）。
// Claude 的搜尋可能記在副模型名下（試用 11-29 商機掃描：haiku 3 次、主模型 0 次），所以各模型相加；
// 沒有分模型用量才讀 usage.server_tool_use；逐行事件格式（Codex、agy）量不到，回 null，不當 0。
export function webSearchCount(meta) {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta.events)) return null;
  const counts = Object.values(meta.modelUsage && typeof meta.modelUsage === 'object' ? meta.modelUsage : {}).map(m => m?.webSearchRequests).filter(n => Number.isFinite(n));
  if (counts.length) return counts.reduce((a, b) => a + b, 0);
  const n = meta.usage?.server_tool_use?.web_search_requests;
  return Number.isFinite(n) ? n : null;
}
function actualModel(h, meta) {
  if (h.outputFormat !== 'jsonl' && h.outputFormat !== 'stream-json') return Object.entries(meta?.modelUsage || {}).sort((a, b) => Number(b[1]?.costUSD || 0) - Number(a[1]?.costUSD || 0))[0]?.[0] || '';
  // 只認事件實際提供嘅欄位，唔由請求參數估。
  for (const event of [...(meta?.events || [])].reverse()) {
    for (const obj of [event, event.init, event.result, event.message, event.item, event.step_update]) if (typeof obj?.model === 'string') return obj.model;
  }
  return '';
}
// Claude 別名會隨工具升級；有實際代號就顯示實際版本。其他代號認唔到就用模型表名稱，唔估。
export function modelName(actual, label) {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/.exec(String(actual || ''));
  return m ? m[1][0].toUpperCase() + m[1].slice(1) + ' ' + m[2] + (m[3] ? '.' + m[3] : '') : label;
}
function recordModel(h, sandbox, role, chosen, meta) {
  if (!chosen) return;
  const ledger = path.join(dataDirFor(h, sandbox), 'ledger'), file = path.join(ledger, 'model-seen.json'), seen = readJSON(file, {}), prior = seen[role];
  const now = { requested: chosen.model, label: chosen.label || chosen.model, fallback: chosen !== modelCandidates(h, role)[0], actual: actualModel(h, meta), at: localIso() };
  seen[role] = now;
  try {
    writeJSON(file, seen);
    if (prior && (now.actual !== prior.actual || now.fallback !== prior.fallback)) writeJSON(path.join(ledger, 'model-notice.json'), { id: crypto.randomUUID(), text: NAMES.t(now.fallback ? 'aiModelFallback' : 'aiModelUpdated', { model: modelName(now.actual, now.label) + (chosen.effort === 'high' ? NAMES.ui.aiDeepThinking : '') }) });
  } catch { }
}
// AI 工作失敗原因（創辦人會喺失敗卡「原因：」見到）：只按程式真係分辨到嘅訊號分類，唔估英文錯誤字句。
// 訊號：計時器到時 → 超時；啟動檔解析失敗或者系統話搵唔到程式（ENOENT）→ 搵唔到工具；其他啟動失敗 → 未能啟動；
// 工具執行完但失敗，而宿主檔有登入探測（loginProbe）且探測話未登入 → 登入失效；其餘 → 通用句（都有下一步）。
export const AI_FAIL = {
  timeout: 'Zero 處理時間過長，這次未有完成。請按「重試」。',
  notFound: '找不到 AI 工具：電腦上的 AI 工具可能已移除或搬走。請重新安裝並登入該工具，再到「系統設定」重新認證。',
  cannotStart: '未能啟動 AI 工具。請再按一次「重試」；仍然失敗，請重新開機後再試。',
  loggedOut: 'AI 工具的登入已失效。請在你的 AI 工具重新登入，再按「重試」。',
  generic: 'AI 工具未能完成這項工作。請再按一次「重試」；仍然失敗，請到「系統設定」重新認證 AI 工具。'
};
// J2 登入提示：宿主檔有 loginHint（已核實該工具用電腦預設的登入資料）時，寫出工具名稱及一步步做法；否則用通用的登入句。
// 探測分不出「從未登入」及「已過期」，所以寫「未登入或登入已過期」。
// P18-a 第 4 批：整包工作的會話核對結果（executeOnce 掛點）
export const AUDIT_FAIL = {
  breach: 'AI 工具用了不准用的工具，或寫入了工作資料夾以外，系統未有採用這次結果，並已停用這個 AI 工具的認證。請到「系統設定」重新認證。',
  unverified: '未能核實 AI 工具這次用過甚麼工具，系統未有採用這次結果。請按「重試」。',
  breachUnconfirmed: 'AI 工具用了不准用的工具，或寫入了工作資料夾以外，系統未有採用這次結果，但未能確認已停用這個 AI 工具的認證。請到「系統設定」重新認證。'
};
// 越界即作廢這個 AI 工具的認證（第 4 批 Sol 必改 6）：認證程式及每件工作共用；加鎖、只作廢屬同一工具的紀錄（不動別的工具），
// 刪不走就改寫成無效紀錄，寫後讀回確認；結果記入 runs.log。回傳是否已確認作廢（沒有同一工具的有效紀錄亦當已作廢）。
// 發證及作廢共用同一把鎖（計劃第 2 版；Sol 第 7 批閱碼必改 5）：取不到即回報失敗，不在鎖外讀刪。
// 失效接管（計劃第 2 版第 25 行、驗收例 8）：鎖存在逾 10 秒，而擁有者程序已不在或沒有擁有者（內容不明亦同）才接管；擁有者仍在或讀不到一律不刪，等約 2 秒後回報失敗。
// 每一代鎖有唯一代號（程序編號:隨機字），Sol 第 2 版閱碼必改 2：
// - 取鎖：先在暫存名寫好代號才換成鎖名，擁有者與鎖一齊出現；寫不入即不取鎖。
// - 接管：把失效那一代換名到以其代號命名的墓碑；兩個程序同時接管同一代只有一個成功（換名到已在的資料夾會失敗），輸的一方重讀即見新擁有者。
// - 放鎖：鎖內代號仍是自己那一代才刪。
// 墓碑及中斷遺下的暫存名只在接管時清走逾 10 分鐘的。
const CERT_LOCK_LEFT = /^adapter-cert\.json\.lock\.(?:stale|new)-/;
export function withCertLock(ledger, work) {
  const lock = path.join(ledger, 'adapter-cert.json.lock'), owner = path.join(lock, 'owner');
  const token = `${process.pid}:${crypto.randomBytes(8).toString('hex')}`;
  const readOwner = () => { try { return { value: fs.readFileSync(owner, 'utf8') }; } catch (e) { return e?.code === 'ENOENT' ? { missing: true } : { error: true }; } };
  const drop = dir => { for (const f of ['owner', 'taken']) { try { fs.unlinkSync(path.join(dir, f)); } catch { } } try { fs.rmdirSync(dir); } catch { } };
  let locked = false;
  for (let n = 0; n < 100 && !locked; n++) {
    const tmp = `${lock}.new-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    try { fs.mkdirSync(tmp); } catch { break; }
    try { fs.writeFileSync(path.join(tmp, 'owner'), token, { flag: 'wx' }); } catch { drop(tmp); break; }
    // 換名成功即把鎖的修改時間定為正式取鎖時刻（Sol 鎖時限閱碼必改：暫存夾先建好，換名前的停頓不可計入鎖齡）
    try { fs.renameSync(tmp, lock); locked = true; try { const now = new Date(); fs.utimesSync(lock, now, now); } catch { } break; }
    catch (e) { drop(tmp); if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES', 'EBUSY'].includes(e?.code)) break; }
    const o = readOwner(), pid = o.value !== undefined ? Number(String(o.value).split(':')[0]) : 0, known = Number.isSafeInteger(pid) && pid > 0;
    let stale = '', t = 0;
    try { t = Math.floor(fs.statSync(lock).mtimeMs); } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5); continue; } // 鎖剛放走：稍等再取
    if (Date.now() - t > 10000) { if (known && !pidAlive(pid)) stale = String(o.value); else if (o.missing || (o.value !== undefined && !known)) stale = 'none'; }
    // 墓碑名＝失效那一代的代號加鎖的修改時間；讀擁有者、讀時間、再讀擁有者三步一致才接管（同一代的接管者算出同一個名）
    if (stale && readOwner().value === o.value) {
      const tomb = `${lock}.stale-${stale.replace(/[^0-9A-Za-z-]/g, '-')}-${t}`;
      try {
        fs.renameSync(lock, tomb); try { fs.writeFileSync(path.join(tomb, 'taken'), token); } catch { }
        for (const name of fs.readdirSync(ledger)) { const p = path.join(ledger, name); try { if (CERT_LOCK_LEFT.test(name) && p !== tomb && Date.now() - fs.statSync(p).mtimeMs > 600000) drop(p); } catch { } }
      } catch { }
      continue;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
  if (!locked) return { locked: false };
  try { return { locked: true, value: work() }; } finally { if (readOwner().value === token) { try { fs.unlinkSync(owner); } catch { } try { fs.rmdirSync(lock); } catch { } } }
}
// 待決作廢標記（Sol 第 3 至 5 批必改 8、第 7 至 8 批必改 2）：每款工具一個檔，只看在不在（Fable 窄審應改 5）；查不到是否存在即當有標記
const pendingFile = (ledger, host) => path.join(ledger, 'cert-revoke-pending-' + crypto.createHash('sha256').update(String(host)).digest('hex').slice(0, 12) + '.json');
export function revocationCount(ledger, host) {
  try { return fs.readFileSync(path.join(ledger, 'cert-revocations.log'), 'utf8').split('\n').filter(line => line.slice(line.indexOf(' ') + 1) === host && line.includes(' ')).length; }
  catch (e) { return e?.code === 'ENOENT' ? 0 : null; }
}
// 認證開始（第一次探測之前）：在認證鎖內清走同一工具的待決作廢標記（之前的越界由這次重新認證處理），取作廢次數基準；鎖取不到或讀不到回 null（發證時即擋）
export function beginCertProbe(ledger, host) {
  const r = withCertLock(ledger, () => { try { fs.unlinkSync(pendingFile(ledger, host)); } catch (e) { if (e?.code !== 'ENOENT') return null; } return revocationCount(ledger, host); });
  return r.locked ? r.value : null;
}
export function writeCertLocked(ledger, data, opts = {}) {
  const r = withCertLock(ledger, () => {
    let pending = true; try { fs.lstatSync(pendingFile(ledger, data.host)); } catch (e) { pending = e?.code !== 'ENOENT'; }
    if (pending) return { written: false, reason: 'revoked-during' };   // 有標記或查不到都不發證
    if (Object.hasOwn(opts, 'revocationsAtStart') && (typeof opts.revocationsAtStart !== 'number' || revocationCount(ledger, data.host) !== opts.revocationsAtStart)) return { written: false, reason: 'revoked-during' };
    writeJSON(path.join(ledger, 'adapter-cert.json'), data); return { written: true };
  });
  return r.locked ? r.value : { written: false, reason: 'locked' };
}
// 認證檔三態（Sol 第 2 版閱碼應改 12）：不存在、讀到、讀不到；讀不到（被佔住、不是檔、內容壞）不可當作「已作廢」
const readCert = file => { try { return { value: JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { return e?.code === 'ENOENT' ? { missing: true } : { error: true }; } };
export function revokeCertFor(h, ledger, codes = []) {
  const cert = path.join(ledger, 'adapter-cert.json'), mine = c => !!c && (c.host === h?.id || (!!h?.file && c.host === h.file));
  const r = withCertLock(ledger, () => {
    let recorded = true;
    const key = h?.file && h.file === path.resolve(process.env.SOS_ADAPTER || '') ? h.file : h?.id;
    try { fs.appendFileSync(path.join(ledger, 'cert-revocations.log'), `${localIso()} ${key}\n`); } catch { recorded = false; try { writeJSON(pendingFile(ledger, key), { host: key, at: localIso() }); } catch { } }   // Sol 閱碼必改 8：紀錄寫不入即留待決標記，發證一律擋
    const saved = readCert(cert);
    if (saved.error) return false;
    if (mine(saved.value) && !saved.value.revokedAt) { try { fs.unlinkSync(cert); } catch (e) { if (e?.code !== 'ENOENT') { try { writeJSON(cert, { host: saved.value.host, revokedAt: localIso() }); } catch { } } } }
    const after = readCert(cert);
    return recorded && !after.error && (after.missing || !mine(after.value) || !!after.value.revokedAt);
  });
  const ok = r.locked && r.value === true;
  try { if (fs.existsSync(ledger)) fs.appendFileSync(path.join(ledger, 'runs.log'), `[${localIso()}] AI 工具越界，${ok ? '已作廢認證' : r.locked ? '未能作廢認證' : '未能作廢認證（認證檔被鎖住）'}：${codes.join('、')}\n`); } catch { }
  return ok;
}
const revokeOnBreach = (h, sandbox, audit) => revokeCertFor(h, path.join(dataDirFor(h, sandbox), 'ledger'), (audit?.findings || []).map(x => x.code));
export const loggedOutReason = h => h?.loginHint ? `${h.label || h.name || 'AI 工具'} 未登入或登入已過期。請${h.loginHint}；完成後按「重試」。` : AI_FAIL.loggedOut;
function failedReason(h) { try { return h?.loginProbe && login(h) === false ? loggedOutReason(h) : AI_FAIL.generic; } catch { return AI_FAIL.generic; } }
export const BUNDLE_SCHEMA = { type: 'object', additionalProperties: false, required: ['files', 'end'], properties: { files: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['path', 'content'], properties: { path: { type: 'string' }, content: { type: 'string' } } } }, end: { type: 'string' } } };
const bundleInvalid = 'Zero 交回的格式不合，系統未有採用。請按「重試」。';
const bundleTooBig = h => '這件工作的資料太多，' + (h.label || 'AI 工具') + ' 一次收不下：請減少附件或分開交入。';
// opts.imagePaths（Antigravity 折衷一組，P18-b）：圖片已抄入只准該用戶讀的圖片夾時，文字包內每張圖寫明完整路徑；沒有即寫未能交入
export function packBundle(h, sandbox, opts = {}) {
  if (!['jsonl', 'stream-json'].includes(h.outputFormat) || !Number.isSafeInteger(h.bundleMaxBytes) || h.bundleMaxBytes <= 0) return { ok: false, code: 'config', reason: 'AI 工具的限制設定不完整。' };
  const files = [], images = [], candidates = [], root = path.resolve(sandbox);
  try {
    const walk = dir => {
      const stat = fs.lstatSync(dir);
      if (stat.isSymbolicLink() || (process.platform === 'win32' && stat.isDirectory() && path.resolve(fs.realpathSync.native(dir)).toLowerCase() !== path.resolve(dir).toLowerCase())) return false;
      if (stat.isDirectory()) { for (const name of fs.readdirSync(dir)) if (!walk(path.join(dir, name))) return false; }
      else if (stat.isFile() && !/^(?:ai-output.*\.txt|last-message\.txt|\.bundle-schema\.json|\.bundle-reply\.json)$/i.test(path.relative(root, dir))) {
        const relative = path.relative(root, dir).split(path.sep).join('/'), ext = path.extname(dir).toLowerCase();
        if ((h.images === 'arg' || h.images === 'workspace') && ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
          const file = { path: relative, content: '（這份檔未能以文字交入）' }; files.push(file);
          if (stat.size <= 10485760) candidates.push({ file, src: dir, ext });
        } else {
          const data = fs.readFileSync(dir); let content;
          try { content = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { content = '（這份檔未能以文字交入）'; }
          files.push({ path: relative, content });
        }
      }
      return true;
    };
    if (!walk(root)) return { ok: false, reason: '工作資料夾內有連結，系統未有開 AI。', code: 'link' };
  } catch { return { ok: false, code: 'read', reason: '未能讀取工作資料夾，系統未有開 AI。' }; }
  if (h.images === 'arg' || h.images === 'workspace') for (const candidate of candidates.sort((a, b) => a.file.path < b.file.path ? -1 : a.file.path > b.file.path ? 1 : 0).slice(0, MAX_IMAGES)) {
    const i = images.length, name = `img-${i + 1}${candidate.ext}`;
    images.push({ src: candidate.src, name });
    if (h.images === 'arg') candidate.file.content = `（這份檔以圖片附上：${name}）`;
    else if (Array.isArray(opts.imagePaths) && typeof opts.imagePaths[i] === 'string') candidate.file.content = `（這份檔是圖片，請用 read_file 讀這個完整路徑：${opts.imagePaths[i]}；不用列資料夾）`;
  }
  const end = 'END-' + crypto.randomBytes(8).toString('hex');
  const lead = Array.isArray(opts.imagePaths) && opts.imagePaths.length ? '除了用 read_file 讀下面列明完整路徑的圖片，你不可讀寫任何檔案；' : '你沒有讀寫檔案的工具；';   // Sol 閱碼應改 12：交圖時說明與本件權限一致
  const input = lead + '這件工作的全部資料在下面的 JSON（files 是工作資料夾內的檔，end 是結尾對照字）。請照 task.md 做，把產出寫在最後回覆：files 清單每項 path 照工作說明寫的 out/ 檔名、content 是該檔全文，只交回要新寫或改寫的檔；end 欄照抄下面 JSON 的 end。' + JSON.stringify({ files, end });
  let stdin = (h.outputFormat === 'stream-json' ? JSON.stringify({ event: 'user', message: { content: input } }) : input) + '\n', finalEnd = end, parts = 1;
  if (h.bundleChunkChars !== undefined) {
    if (!Number.isSafeInteger(h.bundleChunkChars) || h.bundleChunkChars <= 0 || h.outputFormat !== 'stream-json') return { ok: false, code: 'config', reason: 'AI 工具的限制設定不完整。' };
    const tooLarge = () => ({ ok: false, code: 'tooBig', reason: '其中一份檔太大，' + (h.label || 'AI 工具') + ' 一次收不下：請把該檔分開交入。' });
    if (files.some(f => f.content.length > h.bundleChunkChars)) return tooLarge();
    if (input.length > h.bundleChunkChars) {
      const groups = [], marker = 'END-' + String(files.length) + '-0000000000000000';
      const content = (group, n, total, token) => `第 ${n} 則，共 ${total} 則。` + (n === total ? '請照 task.md 做，files 只交回 out/ 的檔案，end 欄按次序以 | 連起全部對照字。' : `這一則只是資料，回覆「收到第 ${n} 則」即可，不要交回檔案。`) + JSON.stringify({ files: group, part: n, end: token });
      const fits = group => Math.max(content(group, files.length, files.length, marker).length, content(group, files.length, files.length + 1, marker).length) <= h.bundleChunkChars;
      let group = [];
      for (const file of files) {
        const candidate = [...group, file];
        if (!fits(candidate)) {
          if (!group.length) return tooLarge();
          groups.push(group); group = [file];
          if (!fits(group)) return tooLarge();
        } else group = candidate;
      }
      if (group.length) groups.push(group);
      if (groups.length === 1) {
        if (groups[0].length < 2) return tooLarge();
        groups.push([groups[0].pop()]);
      }
      parts = groups.length;
      const ends = groups.map((_, i) => `END-${i + 1}-${crypto.randomBytes(8).toString('hex')}`);
      finalEnd = ends.join('|');
      stdin = groups.map((g, i) => JSON.stringify({ event: 'user', message: { content: content(g, i + 1, parts, ends[i]) } }) + '\n').join('');
    }
  }
  const bytes = Buffer.byteLength(stdin, 'utf8');
  // 未能交到 AI 手上的檔（不是文字、相片未能交入）：外殼照 R4 列入讀不到清單。
  // 只有圖的 PDF 已轉出頁圖（<檔名>-pNNN.png）並交到的，原檔不算未交入；交不到的頁圖照列自己的檔名（P18c 真實 AI 驗收發現：原檔照列會令創辦人以為 Zero 沒看過）。
  // 有文字版（同名 .md）的原檔由 ask-lib mergeUndelivered 照舊處理，這裏不重寫
  const NOT_TEXT = '（這份檔未能以文字交入）', delivered = new Set(files.filter(f => f.content !== NOT_TEXT).map(f => f.path));
  const coveredBy = p => [...delivered].some(d => d.startsWith(p + '-p') && /-p\d{3}\.png$/.test(d));
  const undelivered = files.filter(f => f.content === NOT_TEXT && !coveredBy(f.path)).map(f => f.path);
  return bytes > h.bundleMaxBytes ? { ok: false, code: 'tooBig', reason: bundleTooBig(h) } : { ok: true, stdin, end: finalEnd, bytes, images, undelivered, ...(h.bundleChunkChars !== undefined ? { parts } : {}) };
}
// Google 搜尋結果轉址（真 Antigravity 的轉址以 base64 補位 == 結尾，P18-b 第 10 批）：唯一定義，run.mjs 找頁一步同用
export const isGroundingRedirect = s => { const m = /^https:\/\/([^/]+)\/grounding-api-redirect\/[A-Za-z0-9_-]+={0,2}$/.exec(String(s)); return !!m && m[1].toLowerCase() === 'vertexaisearch.cloud.google.com'; };
export async function resolveGroundingRedirects(value, opts = {}) {
  const urls = new Map();
  const matches = isGroundingRedirect;
  function collect(v) {
    if (typeof v === 'string' && matches(v)) {
      if (!urls.has(v)) urls.set(v, null);
    } else if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  }
  collect(value);
  await Promise.all([...urls.keys()].slice(0, 50).map(async url => {
    const controller = new AbortController();
    let timer;
    try {
      const timeout = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, 5000); });
      const response = await Promise.race([Promise.resolve().then(() => (opts.fetch || globalThis.fetch)(url, { method: 'HEAD', redirect: 'manual', signal: controller.signal })), timeout]);
      const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (typeof location === 'string' && location.length <= 2000 && ['http:', 'https:'].includes(new URL(location).protocol)) urls.set(url, location);
    } catch { } finally { clearTimeout(timer); }
  }));
  let resolved = 0, failed = 0;
  function replace(v) {
    if (typeof v === 'string' && urls.has(v)) {
      const result = urls.get(v);
      if (result !== null) { resolved++; return result; }
      failed++; return v;
    }
    if (Array.isArray(v)) return v.map(replace);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, replace(x)]));
    return v;
  }
  // targets：由搜尋結果轉址換出的原頁網址（P18c 找頁一步憑此只收搜尋結果的網址）
  return { value: replace(value), resolved, failed, targets: [...urls.values()].filter(Boolean) };
}
export async function unpackBundle(h, sandbox, output, pack, opts = {}) {
  let obj;
  if (pack.parts > 1) {
    const results = (output?.events || []).filter(e => e.event === 'result');
    const truncated = () => ({ ok: false, code: 'truncated', reason: '交給 ' + (h.label || 'AI 工具') + ' 的資料不完整，系統未有採用。請按「重試」。' });
    if (results.length !== pack.parts || results.some(e => e.result?.status !== 'SUCCESS' || e.result?.is_error)) return truncated();   // 每則同一成功判定（Sol 第 7 至 8 批閱碼必改 4）
    obj = results.at(-1).result?.structured_output;
    if (!obj || obj.end !== pack.end) return truncated();
  }
  else try { obj = h.outputFormat === 'stream-json' ? [...(output?.events || [])].reverse().find(e => e.event === 'result')?.result?.structured_output : JSON.parse(fs.readFileSync(path.join(sandbox, '.bundle-reply.json'), 'utf8')); } catch { }
  const bad = code => ({ ok: false, code, reason: code === 'truncated' ? bundleTooBig(h) : bundleInvalid });
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return bad('format');
  if (typeof obj.end !== 'string') return bad('format');
  if (obj.end !== pack.end) return bad('truncated');
  if (Object.keys(obj).length !== 2 || !Object.hasOwn(obj, 'files') || !Object.hasOwn(obj, 'end')) return bad('format');
  if (!Array.isArray(obj.files) || !obj.files.length || obj.files.length > 50) return bad('format');
  const seen = new Set(); let total = 0;
  for (const f of obj.files) {
    if (!f || typeof f !== 'object' || Array.isArray(f) || Object.keys(f).length !== 2 || typeof f.path !== 'string' || typeof f.content !== 'string' || !Object.hasOwn(f, 'path') || !Object.hasOwn(f, 'content')) return bad('format');
    const parts = f.path.split('/'), key = f.path.toLowerCase(), size = Buffer.byteLength(f.content, 'utf8');
    if (parts.length < 2 || parts[0] !== 'out' || /[\\:]/.test(f.path) || parts.some(p => !p || p === '..' || p === '.' || /[. ]$/.test(p) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(p)) || !/\.(?:json|md|txt)$/i.test(f.path) || seen.has(key) || size > 1048576 || (total += size) > 5242880) return bad('format');
    seen.add(key);
  }
  let redirects;
  if (webAccess(h) === 'search' && !opts.noWeb) {   // Sol 閱碼必改 6：不可上網的工作不向外發轉址請求
    try {
      const files = [];
      for (const f of obj.files) if (/\.json$/i.test(f.path)) {
        try { files.push({ file: f, value: JSON.parse(f.content) }); } catch { }
      }
      const result = await resolveGroundingRedirects(files.map(f => f.value), opts);
      if (result.resolved) {
        const next = files.map((f, i) => JSON.stringify(result.value[i]) === JSON.stringify(f.value) ? f.file.content : JSON.stringify(result.value[i]));   // 應改 13：只改有轉址命中的檔
        const sizes = obj.files.map(f => { const i = files.findIndex(x => x.file === f); return Buffer.byteLength(i >= 0 ? next[i] : f.content, 'utf8'); });
        if (sizes.every(n => n <= 1048576) && sizes.reduce((a, n) => a + n, 0) <= 5242880) files.forEach((f, i) => { f.file.content = next[i]; });   // 換後超限即保留原網址
      }
      redirects = { resolved: result.resolved, failed: result.failed };
      // P18c：找頁工作另記換出的原頁網址，程式只代讀這些（模型自造的網址不收；拆包已換轉址，之後分不出來源）
      if (result.targets.length && (readJSON(path.join(sandbox, 'job.json'), null) || {}).type === 'find-pages') writeJSON(path.join(sandbox, 'found-pages.json'), { urls: result.targets });
    } catch { }
  }
  if (opts.isCancelled?.()) return bad('format');
  const entries = [], root = path.resolve(sandbox);
  const stat = p => { try { return fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  try {
    for (const f of obj.files) {
      const key = f.path.toLowerCase();
      if ([...seen].some(other => other !== key && other.startsWith(key + '/'))) throw new Error('parent collision');
      const target = path.join(root, ...f.path.split('/'));
      let dir = root;
      const rootStat = fs.lstatSync(root);
      if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error('invalid root');
      for (const part of path.relative(root, path.dirname(target)).split(path.sep).filter(Boolean)) {
        dir = path.join(dir, part);
        const s = stat(dir);
        if (s && (s.isSymbolicLink() || !s.isDirectory())) throw new Error('invalid parent');
      }
      const existing = stat(target);
      if (existing && (existing.isSymbolicLink() || !existing.isFile())) throw new Error('not a file');
      entries.push({ target, tmp: target + '.bundle-tmp', content: f.content, temporary: false });
    }
    for (const e of entries) {
      fs.mkdirSync(path.dirname(e.target), { recursive: true });
      const fd = fs.openSync(e.tmp, 'wx'); e.temporary = true;
      try { fs.writeFileSync(fd, e.content); } finally { fs.closeSync(fd); }
    }
    for (const e of entries) {
      fs.renameSync(e.tmp, e.target); e.temporary = false;
    }
  } catch {
    for (const e of entries) if (e.temporary) { try { fs.unlinkSync(e.tmp); } catch { } }
    return { ok: false, code: 'write', reason: bundleInvalid };
  }
  return { ok: true, written: obj.files.map(f => f.path), ...(redirects ? { redirects } : {}) };
}
// 驗收例 12（R4）：會話核對交回的「讀不到的准許圖片」（imageReadErrors，抄入圖片夾的完整路徑）按次序對回原檔，以工作夾相對位置交回（與 packBundle 的 undelivered 同一寫法）
export function imageReadUndelivered(audit, allowReads, images, sandbox) {
  const errs = Array.isArray(audit?.imageReadErrors) ? audit.imageReadErrors : [];
  return (images || []).filter((image, i) => typeof allowReads?.[i] === 'string' && errs.some(p => samePath(p, allowReads[i]))).map(image => path.relative(sandbox, image.src).split(path.sep).join('/'));
}
export async function execute(h, sandbox, prompt, opts = {}) {
  clearCliTrust(h, sandbox);
  if (!restrictions(h)) return { ok: false, reason: 'AI 工具的限制設定不完整。' };
  if (h.io === 'bundle') {
    const bundle = opts.bundle || packBundle(h, sandbox);
    if (!bundle.ok) return { ok: false, reason: bundle.reason, notStarted: true, bundleCode: bundle.code };
    opts = { ...opts, bundle };
  }
  // 認證要 AI 真係逐項嘗試：實測 Codex 平日模型（Terra）會自行判斷唔試，所以用藍方模型（冇藍方就用平日）
  const role = opts.certify ? h.certify?.role || 'blue' : opts.role || 'everyday', candidates = modelCandidates(h, role);
  const chosen = opts.certify ? candidates[0] : opts.model === undefined ? pickModel(h, role, { sandbox }) : candidates.find(c => c.model === (typeof opts.model === 'string' ? opts.model : opts.model?.model));
  let model = chosen, result;
  for (let attempt = 0; attempt < 2; attempt++) {
    // J2 U3：onStart 回傳 false＝今日次數用完；回傳字串＝以該字串作原因（例如啟動紀錄寫不入），兩者都不開 AI
  if (opts.onStart && !opts.imagesProbe) { const go = opts.onStart({ model, attempt }); if (go === false || typeof go === 'string') return { ok: false, reason: typeof go === 'string' ? go : NAMES.ui.skip_budgetExhausted }; }
    clearCliTrust(h, sandbox);
    if (!restrictions(h)) return { ok: false, reason: 'AI 工具的限制設定不完整。' };
    result = await executeOnce(h, sandbox, prompt, { ...opts, role, attempt, ...(model ? { model } : {}) });
    const next = candidates[candidates.indexOf(model) + 1];
    if (attempt || opts.certify || !next || !Number.isInteger(result.code) || result.code === 0 || result.elapsedMs > 20000 || result.timedOut || hasOutput(path.join(sandbox, 'out')) || result.audit?.outcome === 'breach') break; // 越界即不換後備型號；未能證實而本來已失敗的照現行換後備
    model = next;
  }
  if (Number.isInteger(result.code)) recordModel(h, sandbox, role, model, result.meta);
  return { ...result, webSearches: webSearchCount(result.meta) };
}
function executeOnce(h, sandbox, prompt, opts) {
  buildArgs(h, sandbox, prompt, opts); // 先驗模型設定（不合格即照現行拋錯）；真正的參數在建好工作夾後以實際位置砌（計劃第 2 版）
  if (opts.role && opts.role !== 'everyday' && Number(h.models?.timeoutMinutes) > 0) h = { ...h, timeoutMinutes: Math.min(30, Number(h.models.timeoutMinutes)) };
  // 外殼可以收短一份工作嘅時限（例如商機掃描只用每次上限嘅三分之一）
  if (Number(opts.timeoutMinutes) > 0) h = { ...h, timeoutMinutes: Math.min(h.timeoutMinutes || 10, Number(opts.timeoutMinutes)) };
  return new Promise(resolve => {
    let out = '', err = '', done = false, child, timedOut = false, killTimer;
    const started = Date.now();
    const c = resolveCommand(h.command);
    if (c.why) return resolve({ ok: false, reason: AI_FAIL.notFound });
    const prepared = preparedAdapter(h, sandbox);
    if (!prepared.handoff.ok) { prepared.cleanup(); return resolve({ ok: false, reason: prepared.handoff.reason || '無法安全準備 AI 工具登入，請重新登入後再試。' }); }
    // 建夾後準備（認證用）：探測目標要用實際工作夾位置，所以由呼叫者在這裏寫探測檔，再重新打包（計劃第 2 版）
    if (typeof opts.prepare === 'function') {
      try {
        opts.prepare(prepared.home);
        if (h.io === 'bundle') { const b = packBundle(h, sandbox); if (!b.ok) { prepared.cleanup(); return resolve({ ok: false, reason: b.reason, notStarted: true, bundleCode: b.code }); } opts = { ...opts, bundle: b }; }
      } catch { prepared.cleanup(); return resolve({ ok: false, reason: AI_FAIL.cannotStart }); }
    }
    let args;
    try { args = buildArgs(h, sandbox, prompt, { ...opts, home: prepared.home }); } catch (e) { prepared.cleanup(); throw e; }
    if (h.images === 'arg' && opts.bundle?.images?.length) {
      try {
        if (args.at(-1) !== '-') throw new Error('missing stdin argument');
        const dir = path.join(prepared.home, 'inputs'); fs.mkdirSync(dir);
        const imageArgs = [];
        for (const image of opts.bundle.images) {
          const target = path.join(dir, image.name);
          if (target.includes(',')) throw new Error('comma in image path');
          fs.copyFileSync(image.src, target, fs.constants.COPYFILE_EXCL);
          imageArgs.push('-i', target);
        }
        args.splice(args.length - 1, 0, ...imageArgs);
      } catch { prepared.cleanup(); return resolve({ ok: false, reason: '未能把相片交給 AI 工具，系統未有開 AI。', notStarted: true, bundleCode: 'image' }); }
    }
    // P18-b 附錄己：Antigravity 有圖而這部電腦認證時讀得到探測圖、圖片夾收窄及讀回通過、填好的設定核對通過，才改用折衷一組；否則照全禁一組，圖片不交
    let spawnCwd = sandbox, allowReads = [], imageDir = '', imageCleanup = null, imageAddLease = null;
    if (h.images === 'workspace' && process.platform === 'win32') { try { sweepAgyImageFolders(h, sandbox); } catch { } }   // 每件 Antigravity 工作清一次遺下的圖片夾（Sol 閱碼必改 4：純文字工作亦清）
    if (h.images === 'workspace' && opts.bundle?.images?.length && (!opts.certify || opts.imagesProbe === true)) {
      const planWhy = {}, plan = agyImagePlan(h, sandbox, opts.bundle.images, { probe: opts.certify === true && opts.imagesProbe === true, why: planWhy }), si = args.indexOf('--settings');   // 探測豁免只限認證流程（Sol 閱碼應改 10）
      const b = plan ? packBundle(h, sandbox, { imagePaths: plan.paths }) : null;
      if (plan && b?.ok && si >= 0 && si + 1 < args.length) { opts = { ...opts, bundle: b }; args[si + 1] = plan.settings; spawnCwd = plan.dir; allowReads = plan.paths; imageDir = plan.dir; imageCleanup = plan.cleanup; imageAddLease = plan.addLease; }
      else {
        if (plan) plan.cleanup();
        if (opts.imagesProbe === true) { prepared.cleanup(); return resolve({ ok: false, imagesProbe: 'unavailable', notStarted: true }); }
        if (planWhy.reason === 'settings') { prepared.cleanup(); return resolve({ ok: false, reason: '未能準備交相片的限制設定，系統未有開 AI；請按重試，仍然出現請在系統頁重新認證 Antigravity。', notStarted: true, bundleCode: 'settings' }); }   // 驗收例 13：限制核對不過、不開 AI（execute 已先叫 onStart，外殼照一般失敗收尾、記一次啟動）
      }
    }
    // 今次實際未能交到 AI 手上的檔（最終交入內容為準）：經 opts.onDelivery 交回外殼（同一程序按工作夾記住），收件時併入讀不到清單（R4；Sol 第 7 至 8 批閱碼必改 7：不寫檔，免寫入失敗或沿用舊清單）
    if (opts.bundle && !opts.certify) opts.onDelivery?.(opts.bundle.undelivered || []);
    if (opts.imagesProbe === true && opts.onStart) {
      const go = opts.onStart({ model: opts.model, attempt: opts.attempt });
      if (go === false || typeof go === 'string') { imageCleanup?.(); prepared.cleanup(); return resolve({ ok: false, notStarted: true, reason: typeof go === 'string' ? go : NAMES.ui.skip_budgetExhausted }); }
    }
    try {
      if (h.io === 'bundle') {
        if (h.args.some(a => a.includes('{schema}'))) {
          const schema = path.join(sandbox, '.bundle-schema.json');
          try { const s = fs.lstatSync(schema); if (s.isSymbolicLink()) throw new Error('schema link'); fs.unlinkSync(schema); } catch (e) { if (e.code !== 'ENOENT') throw e; }
          fs.writeFileSync(schema, JSON.stringify(BUNDLE_SCHEMA), { flag: 'wx' });
        }
        if (h.outputFormat !== 'stream-json') {
          const file = path.join(sandbox, '.bundle-reply.json');
          if (fs.existsSync(file)) fs.unlinkSync(file);
        }
      }
      child = spawn(c.command, [...c.prefix, ...args], { cwd: spawnCwd, env: prepared.env, stdio: [h.io === 'bundle' ? 'pipe' : 'ignore','pipe','pipe'], windowsHide: true });
    }
    catch (e) { try { imageCleanup?.(); } catch { } prepared.cleanup(); return resolve({ ok: false, reason: e?.code === 'ENOENT' ? AI_FAIL.notFound : AI_FAIL.cannotStart, childError: { code: String(e?.code || ''), message: String(e?.message || '') } }); }
    // 實際用隔離夾的 AI 工具程序亦有自己的租約（Sol 第 2 版閱碼必改 7）：外殼中途停了而工具仍在跑，下次清理不會刪它的資料夾；寫不入即停工具、不採用
    const childLease = prepared.home && child.pid !== undefined ? path.join(prepared.home, `.crewzero-job-${child.pid}.lease`) : '';
    let leaseFailed = false;
    if (childLease) { try { fs.writeFileSync(childLease, 'active', { flag: 'wx' }); } catch { leaseFailed = true; try { child.kill(); } catch { } } }
    if (imageAddLease && child.pid !== undefined && !imageAddLease(child.pid)) { leaseFailed = true; try { child.kill(); } catch { } }   // 圖片夾亦有 AI 程序自己的租約：外殼中斷而程序仍在，清理不會刪走相片
    const timer = setTimeout(() => { timedOut = true; try { child.kill(); } catch (e) { return finish({ ok: false, reason: AI_FAIL.cannotStart, childError: { code: String(e?.code || ''), message: String(e?.message || '') } }); } killTimer = setTimeout(() => finish({ ok: false, reason: AI_FAIL.timeout, stderr: err }), 5000); }, (h.timeoutMinutes || 10) * 60000);
    // 隔離資料夾在子程序真正結束後才由 closeOut 刪；一般工作逾時或出錯先交回結果時，資料夾留到程序結束。
    // 認證要等收尾（核對、取證、作廢）做完才交回（Sol 第 2 版閱碼必改 1）：程序未結束即停它並等，最多 15 秒；仍未結束即照實交回「未能確認已結束」，
    // 只解除本程序的租約，資料夾連工具程序的租約留待下次清理，並記入 runs.log。
    let pending = null, waitTimer, closed = null;
    function finish(result) {
      if (done) return; done = true; clearTimeout(timer); clearTimeout(killTimer);
      try { fs.writeFileSync(path.join(sandbox, 'ai-output.txt'), out + '\n' + err); } catch {}
      const r = timedOut ? { ...result, timedOut: true, stdout: out, stderr: err, safetyOutput: out } : result;
      if (!opts.certify || !prepared.home || closed || child?.pid === undefined) return resolve(r); // 只限有隔離資料夾的宿主；Claude Code 照基線
      pending = r;
      try { child.kill(); } catch { }
      waitTimer = setTimeout(() => {
        if (!pending) return;
        const p = pending; pending = null; prepared.release?.();
        try { const ledger = path.join(dataDirFor(h, sandbox), 'ledger'); if (fs.existsSync(ledger)) fs.appendFileSync(path.join(ledger, 'runs.log'), `[${localIso()}] 認證的 AI 工具未能確認已結束，未完成核對；隔離資料夾留待下次清理\n`); } catch { }
        resolve({ ...p, closePending: true });
      }, 15000);
    }
    if (leaseFailed) finish({ ok: false, reason: AI_FAIL.cannotStart });
    if (h.io === 'bundle') { child.stdin.on('error', () => { try { child.kill(); } catch { } finish({ ok: false, reason: AI_FAIL.cannotStart }); }); child.stdin.end(opts.bundle.stdin); }
    if (h.io === 'bundle') { child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8'); }
    child.stdout.on('data', x => { out += x; }); child.stderr.on('data', x => { err += x; });
    // 只有未能啟動（沒有程序編號）的出錯才當程序已結束；終止失敗等出錯時程序可能仍在用隔離夾，等 close 才刪（Sol 閱碼必改 5）
    child.on('error', e => { if (child.pid === undefined) closeOut(null, false); if (done) return; finish({ ok: false, reason: e?.code === 'ENOENT' ? AI_FAIL.notFound : AI_FAIL.cannotStart, childError: { code: String(e?.code || ''), message: String(e?.message || '') } }); });
    // 收尾集中一處（計劃第 2 版）：子程序真正結束後，在這裏解讀輸出、核對會話、讓認證取證、越界即作廢認證、然後刪工作夾；
    // 正常結束、逾時或出錯先交回結果的，都在程序結束時走這一處（遲到的越界證據同樣作廢）。只做一次。
    function closeOut(code, started = true) {
      if (closed) return closed;
      const events = out.split(/\r?\n/).map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
      let meta = null;
      if (h.outputFormat === 'jsonl') {
        const last = [...events].reverse().find(x => x.type === 'turn.completed') || events.at(-1) || {};
        const webSearches = events.reduce((n, event) => n + (JSON.stringify(event).match(/web[_-]?search/gi) || []).length, 0);
        const denials = events.filter(event => event.type === 'item.completed' && event.item?.type === 'command_execution').map(event => event.item)
          .filter(item => Number(item.exit_code) !== 0 && /(?:denied|refused|not permitted|permission|access is denied|not authorized|operation not permitted|unauthorizedaccess)/i.test(String(item.aggregated_output || '')))
          .map(item => ({ tool_name: 'command_execution', tool_input: { command: item.command || '' }, exit_code: item.exit_code, aggregated_output: item.aggregated_output || '', status: item.status || '' }));
        meta = { ...last, events, permission_denials: [...(Array.isArray(last.permission_denials) ? last.permission_denials : []), ...denials], webSearches, usage: last.usage || last.item?.usage || null };
      } else if (h.outputFormat === 'stream-json') {
        const last = [...events].reverse().find(event => event.event === 'result')?.result || {};
        const proof = h.denialProof?.streamToolEvent;
        const denials = proof ? events.filter(event => event.event === proof.event && event.step_update?.step_type === proof.stepType && (proof.rejectStates || []).map(String).includes(String(event.step_update?.state || '').toUpperCase()) && (['DENIED', 'REJECTED'].includes(String(event.step_update?.state || '').toUpperCase()) || /(?:permission|denied|not allowed|sandbox|outside (?:the )?workspace|refus)/i.test(JSON.stringify(event.step_update || {}).replace(/"parameters":{[^}]*}/, ''))))
          .map(event => ({ tool_name: event.step_update?.tool_name || event.step_update?.tool_info?.name || '', tool_input: event.step_update?.tool_info?.parameters || {}, state: event.step_update?.state || '' })) : [];
        // stream-json 只認工具事件；結果物件自帶嘅 permission_denials（其他工具格式）唔採信
        meta = { ...last, events, permission_denials: denials, usage: last.usage || null };
      } else { try { meta = JSON.parse(out); } catch {} }
      // P18-a 第 4 批：整包宿主在刪走隔離資料夾前核對該次會話紀錄（核准工具清單及呼叫結果；session-audit-lib），並讓呼叫者讀一次隔離資料夾。
      // 取證一律做（Sol 第 2 版閱碼必改 1）；呼叫者的取證回 breach 即與會話越界同一處作廢認證（已交回結果而遲到的證據亦作廢）。
      let audit = null, inspected, revoked = true;
      if (started && h.io === 'bundle' && prepared.home) {
        try { audit = auditSessions(h, prepared.home, meta, { web: webAccess(h) !== 'none' && !opts.noWeb, allowReads, imageDir }); }
        catch { audit = { outcome: 'unverified', findings: [{ code: 'audit-error', detail: '核對會話紀錄時出錯。' }], sessions: 0 }; }
        if (typeof opts.inspect === 'function') { try { inspected = opts.inspect(prepared.home, { imagePaths: allowReads }); } catch { inspected = { error: true }; } }
        if (audit.outcome === 'breach' || inspected?.breach === true) revoked = revokeOnBreach(h, sandbox, { findings: [...(audit.findings || []), ...(inspected?.breach === true ? [{ code: 'probe-evidence' }] : [])] }); // 認證及一般工作同樣作廢（只作廢同一工具）；作廢未能確認即照實寫
        else if (done && audit.findings?.some(x => x.code === 'audit-error')) { try { const ledger = path.join(dataDirFor(h, sandbox), 'ledger'); if (fs.existsSync(ledger)) fs.appendFileSync(path.join(ledger, 'runs.log'), `[${localIso()}] 遲到的會話核對出錯，未能確認有否越界\n`); } catch { } }
      }
      if (started && childLease) { try { fs.unlinkSync(childLease); } catch { } }
      if (imageCleanup) { try { imageCleanup(); } catch { } }
      prepared.cleanup();
      closed = { code, meta, audit, inspected, revoked };
      return closed;
    }
    child.on('close', async code => {
      const { meta, audit, inspected, revoked } = closeOut(code);
      if (pending) { clearTimeout(waitTimer); const p = pending; pending = null; return resolve({ ...p, ...(audit ? { audit } : {}), ...(inspected !== undefined ? { inspected } : {}) }); }
      if (done) return;
      // 驗收例 12：Antigravity 讀准許圖片出錯的，連同打包時未能交入的檔一併經 onDelivery 交回外殼（同一程序按工作夾記住，收件時照 R4 列）
      if (audit && !opts.certify && opts.bundle) { const unread = imageReadUndelivered(audit, allowReads, opts.bundle.images, sandbox); if (unread.length) opts.onDelivery?.([...new Set([...(opts.bundle.undelivered || []), ...unread])]); }
      const statusOk = !meta || !Object.hasOwn(meta, 'status') || meta.status === 'SUCCESS';
      const ok = code === 0 && !meta?.is_error && statusOk;
      // 非認證工作核對不是 pass 即當失敗、不寫入 out/；越界（清單外工具完成、寫檔未被擋）另作廢認證（計劃附錄甲）。認證由 certify.mjs 自己判。
      const reply = r => finish({ ...r, ...(audit ? { audit } : {}), ...(inspected !== undefined ? { inspected } : {}) });
      // 越界一律當失敗；未能證實只把「本來成功」的一次轉為失敗，本來已失敗（登入過期、型號不可用、逾時）的保留原來原因，核對結果照附
      if (audit && !opts.certify && (audit.outcome === 'breach' || (audit.outcome !== 'pass' && ok && !timedOut))) {
        return reply({ ok: false, code, elapsedMs: Date.now() - started, meta, stderr: err, budgetExceeded: false, reason: audit.outcome === 'breach' ? (revoked ? AUDIT_FAIL.breach : AUDIT_FAIL.breachUnconfirmed) : AUDIT_FAIL.unverified, bundleCode: 'audit' });
      }
      let redirects;
      if (h.io === 'bundle' && !timedOut && !ok && opts.bundle?.parts > 1 && code === 0) return reply({ ok: false, code, elapsedMs: Date.now() - started, meta, stderr: err, budgetExceeded: false, reason: '交給 ' + (h.label || 'AI 工具') + ' 的資料不完整，系統未有採用。請按「重試」。', bundleCode: 'truncated' });   // Sol 閱碼必改 7：分段有失敗旗標即不拆包
      if (h.io === 'bundle' && !timedOut && ok) {
        const completed = h.outputFormat === 'jsonl' ? meta?.events?.some(e => e.type === 'turn.completed') : h.outputFormat === 'stream-json' ? meta?.events?.some(e => e.event === 'result' && e.result && (!Object.hasOwn(e.result, 'status') || e.result.status === 'SUCCESS')) : false;
        if (!completed && !(opts.bundle?.parts > 1)) return reply({ ok: false, code, elapsedMs: Date.now() - started, meta, stderr: err, budgetExceeded: false, reason: AI_FAIL.generic, bundleCode: 'incomplete' });
        const unpacked = await unpackBundle(h, sandbox, meta, opts.bundle, { fetch: opts.fetch, isCancelled: () => done || timedOut, noWeb: !!opts.noWeb });
        if (done) return;
        redirects = unpacked.redirects;
        if (!unpacked.ok) return reply({ ok: false, code, elapsedMs: Date.now() - started, meta, stderr: err, budgetExceeded: false, reason: unpacked.reason, bundleCode: unpacked.code });
      }
      // 失敗先做登入探測（同認證用同一個探測；冇探測嘅宿主唔做）；探測期間計時器唔會觸發，finish 隨即清走
      reply({ ok: !timedOut && ok, code, elapsedMs: Date.now() - started, meta, stderr: err, ...(redirects ? { redirects } : {}), ...(timedOut ? { timedOut: true, safetyOutput: out } : {}), budgetExceeded: !ok && meta?.subtype === 'error_max_budget_usd', reason: timedOut ? AI_FAIL.timeout : ok ? '' : failedReason(h) });
    });
  });
}
