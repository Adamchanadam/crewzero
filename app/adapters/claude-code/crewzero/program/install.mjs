// CrewZero 安裝命令（MVP 規格 2026-10-29 第 2 節第 1 項；規劃書附錄 B `sos install` 嘅最小版）
// 用法：node install.mjs <項目根>
// 將呢個程式資料夾複製去 <項目根>/crewzero/（排除清單見 bundle-rules.mjs），建空 data/，寫 VERSION、START-HERE.md。
// 目標已經有安裝就拒絕，一個檔都唔改（結束碼 2）：0.50.0 之前嘅舊版（包括改名前嘅 startup-os/）只講「這份是舊版…請在新的資料夾安裝」，唔提議更新（J8-15；需求第五節第 1、6 點）。
// 上層資料夾已有安裝（舊版或新版）就停（結束碼 3），一個檔都唔建：技能會向上找到上層安裝，打開及更新都會作用喺佢身上（需求第五節第 3 點）。
// 排程登記另外一步（adapters/scheduler/install-schedule.mjs --register），要創辦人批准。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAMES, hostArg, hostUnknownText, writeInstallHost, startHereTool } from './ask-lib.mjs';
import { programFiles, pluginVersion, INSTALL_SKIP, compareVersions, writeGenerated, INSTALL_DIR, findInstall, oldInstall, oldInstallText, notInstallText, stageDir, sweepStages } from './bundle-rules.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const say = s => console.log('[CrewZero] ' + s);
// --host <claude|codex|agy>：安裝所用的 AI 工具（技能傳入），寫入 data/ledger/install-host.json，叫法照它印；沒有照 Claude Code（需求 P18）
const argv = process.argv.slice(2), HOST_OPT = hostArg(argv);
if (HOST_OPT.bad) { say(hostUnknownText(HOST_OPT.value) + '今次沒有改動任何檔案。'); process.exit(1); }
const HOST = HOST_OPT.id || 'claude', UPDATE_CMD = NAMES.cmd('update', HOST);
const arg = argv.find((a, i) => !a.startsWith('--') && i !== HOST_OPT.skip);
if (!arg) { say('用法：node install.mjs <項目根> [--host claude|codex|agy]'); process.exit(1); }
const proj = path.resolve(arg);
let isDir = false; try { isDir = fs.statSync(proj).isDirectory(); } catch { }
if (!isDir) { say('找不到項目資料夾：' + proj); process.exit(1); }
const existing = findInstall(proj, '');
if (existing && !fs.existsSync(path.join(existing, 'ask.mjs'))) { let dir = false; try { dir = fs.statSync(existing).isDirectory(); } catch { } say(notInstallText(path.basename(existing), dir)); process.exit(2); }
if (existing) {
  const { old, version: v } = oldInstall(existing);
  if (old) { say(oldInstallText(v)); process.exit(2); }
  const nv = pluginVersion(ROOT), older = compareVersions(v, nv) < 0;
  say(`已安裝：${existing}${v ? '（版本 ' + v + '）' : ''}。今次沒有改動任何檔案。${older ? '插件已有新版本 ' + nv + '，要更新程式請在對話輸入更新指令（' + UPDATE_CMD + '）。' : '要登記或移除排程，請在對話輸入「安裝排程」或「移除排程」。'}`);
  process.exit(2);
}
// 由上一層逐層向上，直至磁碟根目錄
for (let dir = path.dirname(proj); ; dir = path.dirname(dir)) {
  const up = findInstall(dir);
  if (up) {
    const { old, version } = oldInstall(up);
    say(`上層資料夾已有 CrewZero 安裝（${old ? '舊版' : '版本 ' + version}，在「${path.basename(dir) || dir}」資料夾內），今次沒有改動任何檔案。請揀一個不在這個資料夾之內的新資料夾再安裝。`);
    console.error('（技術細節，只供 AI 排查，毋須交給創辦人）上層安裝位置：' + up);
    process.exit(3);
  }
  if (path.dirname(dir) === dir) break;
}
const target = path.join(proj, INSTALL_DIR);
if (path.resolve(ROOT).toLowerCase().startsWith(path.resolve(target).toLowerCase() + path.sep)) { say('不可以裝入程式自己的資料夾'); process.exit(1); }

const version = pluginVersion(ROOT);
const files = programFiles(ROOT, INSTALL_SKIP);
// 先複製去臨時資料夾，全部成功先改名做 crewzero/；失敗就清走臨時資料夾，唔留半套；上次安裝中途被終止留下的亦在這裏清走
sweepStages(proj);
const tmp = stageDir(proj, 'installing');
try {
  for (const f of files) {
    const dst = path.join(tmp, ...f.split('/'));
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(path.join(ROOT, ...f.split('/')), dst);
  }
  fs.mkdirSync(path.join(tmp, 'data'));
  if (HOST_OPT.id) writeInstallHost(path.join(tmp, 'data', 'ledger'), HOST);
  // VERSION、START-HERE.md（同更新命令共用同一個生成函數）
  writeGenerated(tmp, target, ROOT, version, startHereTool(HOST));
  fs.renameSync(tmp, target);
} catch (e) {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { }
  // 創辦人會經 AI 聽到呢句：只講原因同做法；錯誤原文（英文、路徑）只寫去 stderr 供 AI 排查
  const c = e && e.code;
  const cause = c === 'EPERM' || c === 'EBUSY' || c === 'EACCES' ? '部分檔案正被其他程式使用，或這個資料夾不准寫入。請關閉正在開啟這個資料夾的程式，再安裝一次。'
    : c === 'ENOSPC' ? '電腦的儲存空間不足。請騰出空間後，再安裝一次。' : '電腦未能完成寫入檔案。請重新開機後，再安裝一次。';
  say('安裝未完成，項目沒有任何改動。原因：' + cause);
  console.error('（技術細節，只供 AI 排查，毋須交給創辦人）' + (e && e.message || e));
  process.exit(1);
}
say('CrewZero 已安裝完成，其他資料沒有改動。');
say('下一步：打開 CrewZero，在頁頂按「前往設定」設定 AI 工具。');
say('以後在 AI 對話說「打開 CrewZero」，便可再次打開；想先和 Zero 討論，說「和 Zero 討論」。');
