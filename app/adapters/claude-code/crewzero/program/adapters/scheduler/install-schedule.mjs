// CrewZero 排程：每日開工由開着的 CrewZero 伺服器計時；這裏只記錄或收回創辦人的批准，不登記任何作業系統工作。
// 用法：node install-schedule.mjs [--register] [--status] [--remove] [--data <資料夾>]
// --remove 另外清走舊版可能登記過的「登入電腦時自動打開」（J8，需求 M08：登記的程式已刪，只保留清走的能力）：
//   一律查系統本身，不看狀態檔（登記到一半失敗時狀態檔寫「未開啟」而系統內其實有，SYN-G6-4）；新舊兩個登記名都清。
// 測試：SOS_SCHED_CMD 指向假程式，只記錄系統命令，唔會改電腦設定。
import fs from 'node:fs';
import path from 'node:path';
import osLib from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { rhythmOf, nextRunAt, runUnfinished, isSlotRun } from '../../rhythm-lib.mjs';
import { rootId, BASE_PORT, winPsEnv } from '../../ask-lib.mjs';
import { overviewIsCurrent } from '../../dash-lib.mjs';

const PROTO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const argv = process.argv.slice(2), has = k => argv.includes('--' + k);
const arg = k => { const i = argv.indexOf('--' + k); return i >= 0 ? String(argv[i + 1] || '') : ''; };
const platform = arg('os') || (process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'mac' : 'linux');
const data = path.resolve(arg('data') || process.env.SOS_DATA || path.join(PROTO, 'data'));
const MARK = path.join(data, 'ledger', 'schedule.json');
const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const state = readJSON(path.join(data, 'ledger', 'state.json')) || {};
const r = rhythmOf(state);
const CADENCE = { daily: '每日', weekdays: '平日（星期一至五）', weekly: '每星期一次' };
const say = s => console.log(s);
const tech = s => console.error('（技術細節，只供 AI 排查，毋須交給創辦人）' + s);
const q = s => String(s).replace(/'/g, "''");
const local = d => { if (!d) return '未有'; const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
// 登記名：安裝資料夾位置的雜湊；0.45.0 以前登記的用 startup-os- 開頭
export const taskNames = root => { const id = crypto.createHash('sha256').update(path.resolve(root).toLowerCase()).digest('hex').slice(0, 8); return ['crewzero-' + id, 'startup-os-' + id]; };
const NAMES_OS = taskNames(PROTO), home = process.env.HOME || osLib.homedir();
const markNow = readJSON(MARK);

function runNative(command, args) {
  const fake = process.env.SOS_SCHED_CMD;
  const res = fake ? spawnSync(process.execPath, [fake, command, ...args], { encoding: 'utf8', windowsHide: true })
    : spawnSync(command, args, { encoding: 'utf8', windowsHide: true, env: winPsEnv() });   // powershell.exe 不承繼 PowerShell 7 的模組路徑（ask-lib winPsEnv）
  return { ok: res.status === 0, out: String(res.stdout || '').trim(), err: String(res.stderr || res.error || '').trim().slice(0, 400) };
}
// 逐個名稱：移走，再查一次確實沒有；只有「找不到」才算沒有，查不到（例如存取被拒）當作未清走
function winRemoveScript() {
  const gone = "if ($_.CategoryInfo.Category -ne 'ObjectNotFound' -or $_.Exception -is [System.Management.Automation.CommandNotFoundException]) { throw }";
  return `$ErrorActionPreference = 'Stop'; foreach ($n in @(${NAMES_OS.map(n => `'${q(n)}'`).join(', ')})) { try { Unregister-ScheduledTask -TaskName $n -Confirm:$false -ErrorAction Stop } catch { ${gone} }; $still = $true; try { Get-ScheduledTask -TaskName $n -ErrorAction Stop | Out-Null } catch { ${gone}; $still = $false }; if ($still) { throw 'still registered' } }; '{"removed":true}'`;
}
function removeLoginStart() {
  if (platform === 'windows') { const x = runNative('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', winRemoveScript()]); return { ...x, ok: x.ok && /\{"removed":true\}/.test(x.out) }; }
  const files = NAMES_OS.map(n => platform === 'mac' ? path.join(home, 'Library', 'LaunchAgents', n + '.plist') : path.join(home, '.config', 'autostart', n + '.desktop'));
  if (platform === 'mac') { const uid = String(process.getuid ? process.getuid() : process.env.UID || 0); NAMES_OS.forEach((n, i) => { if (fs.existsSync(files[i])) runNative('launchctl', ['bootout', 'gui/' + uid + '/' + n]); }); }
  for (const f of files) fs.rmSync(f, { force: true });
  return { ok: !files.some(f => fs.existsSync(f)) };
}
function lastRun() {
  // 嚴重缺陷 GAP-03：只處理收件的排程工作（type inbox）不是每日工作，不當「上次實際結果」（與 rhythm-lib isSlotRun 同一判斷）
  return (state.runs || []).filter(x => x && x.trigger === 'schedule' && x.type !== 'inbox').sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))).pop() || null;
}
const lastJson = last => last ? { at: last.startedAt || '', state: last.state || '', skipReason: last.skipReason || '', ending: last.ending || '', rejected: !!last.rejected, rejectReason: last.rejectReason || '' } : null;
function skipText(reason) {
  return ({ intakeNotComplete: '公司概覽未問齊', pausedByFounder: '已按創辦人指示暫停', autoStopped: 'Zero 已暫停', budgetExhausted: '今日 Zero 次數已用完', adapterNotCertified: 'AI 工具未設定', adapterVersionChanged: 'AI 工具已更新，須重新認證', alreadyRan: '今日已做過' })[reason] || reason || '';
}
function statusLine(last) {
  if (!last) return '未有';
  if (last.state === 'skipped') return '跳過：' + skipText(last.skipReason);
  if (last.state === 'ended') return runUnfinished(last) ? '未完成，請打開 CrewZero 查看' : '完成';
  return last.state === 'running' ? '進行中' : last.state || '未有';
}
function serverMark() {
  return { mode: 'server', cadence: r.runCadence, runTime: r.runTime, timezone: r.timezone, interviewWeekday: r.interviewWeekday, approvedAt: new Date().toISOString() };
}
async function serverOpen() {
  for (let port = BASE_PORT; port < BASE_PORT + 10; port++) { try { const response = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(300) }), body = response.ok ? await response.json() : null; if (body && body.root === rootId(data)) return true; } catch { } }
  return false;
}

if (has('status')) {
  const mark = readJSON(MARK), last = lastRun(), now = new Date(), ranToday = (state.runs || []).some(x => isSlotRun(x, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`)), next = nextRunAt(r, now, { ranToday });
  if (mark && mark.mode === 'stopped') {
    console.log(JSON.stringify({ ok: true, mode: 'stopped', cleanupPending: true, lastRun: lastJson(last), next: '' }));
    say('每日自動開工已停用；舊版登記過的登入啟動尚未完全移除，請再說一次「移除排程」。');
    process.exit(0);
  }
  // 嚴重缺陷 GAP-02：每日自動開工由開着的 CrewZero 伺服器負責；沒有開着（例如重開電腦後）便不報下次時間，講明要先打開
  const on = !!(mark && mark.mode === 'server'), live = on && await serverOpen();
  console.log(JSON.stringify({ ok: true, mode: on ? 'server' : 'none', lastRun: lastJson(last), serverOpen: live, next: live && next ? next.toISOString() : '' }));
  if (!on) say('每日自動開工未開啟。');
  else say(`${live ? `每日自動開工已開啟：下次 ${local(next)}` : '每日自動開工已批准，但 CrewZero 現在沒有開着：打開一次 CrewZero 才會按時開工'}；上次實際結果：${statusLine(last)}。電腦重開後，要先打開一次 CrewZero。`);
  process.exit(0);
}
if (has('remove')) {
  // 先收回批准，再清系統：伺服器計時器即刻停；清不走時保留「已停用」標記，下次再清
  const x = (() => { if (markNow) fs.writeFileSync(MARK, JSON.stringify({ ...markNow, mode: 'stopped', stoppedAt: new Date().toISOString() }, null, 2)); return removeLoginStart(); })();
  if (x.ok) { fs.rmSync(MARK, { force: true }); say('已移除每日自動開工；Zero 只會在你提交答案或要求時開始工作。'); process.exit(0); }
  say(markNow ? '每日自動開工已停用；但未能確認電腦內沒有舊版登記過的登入啟動，請重新開機後再說一次「移除排程」。' : '未能確認電腦內沒有舊版登記過的登入啟動，請重新開機後再說一次「移除排程」。');
  if (x.err) tech('結果：' + x.err);
  process.exit(1);
}
if (has('register')) {
  // 嚴重缺陷 GAP-01：與系統頁入口（server.mjs scheduleSetup）同一條件：已有經營節奏（確認公司概覽時寫入）而現行公司概覽已確認；不合即不寫標記
  const page = readJSON(path.join(data, 'company', 'page.json')), confirmed = readJSON(path.join(data, 'ledger', 'confirmed.json'));
  if (!(state.company && state.company.rhythm) || !overviewIsCurrent(page, confirmed)) {
    say('公司概覽未確認：請先在 CrewZero 確認公司概覽（每日開工時間在確認時定下），之後再批准每日自動開工。今次沒有改動任何設定。');
    process.exit(3);
  }
  if (markNow && (markNow.mode !== 'server' || markNow.autostart && markNow.autostart.enabled)) removeLoginStart();   // 舊版留下的登入啟動順道清走；清不走不影響批准
  fs.mkdirSync(path.dirname(MARK), { recursive: true }); fs.writeFileSync(MARK, JSON.stringify(serverMark(), null, 2));
  const live = await serverOpen();
  say(live ? `每日自動開工已生效：${CADENCE[r.runCadence] || '每日'} ${r.runTime}。` : `每日自動開工已批准：打開 CrewZero 一次後開始生效（${CADENCE[r.runCadence] || '每日'} ${r.runTime}）。`);
  say('電腦重開後，請打開一次 CrewZero 才會恢復。');
  process.exit(0);
}

say('每日自動開工尚未開啟。');
say(`批准後，CrewZero 伺服器會於${CADENCE[r.runCadence] || '每日'} ${r.runTime}開工；伺服器必須開着，錯過後會在 24 小時內補做一次（只補最近一次；當日已開過工就不補）。`);
say('電腦重開後，要打開一次 CrewZero 才會恢復。');
