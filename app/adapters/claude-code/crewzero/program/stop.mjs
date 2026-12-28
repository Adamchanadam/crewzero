// CrewZero 關閉命令（第一版發佈第 3 日 J8-2；收起決定稿第 8 項最小版「關閉 CrewZero 的方法」，README「關閉及移除」一節用它）。
// 用法：node stop.mjs <項目根> [--where]
// 只關這份安裝開着的 CrewZero 及示範頁面伺服器：與更新命令同一個判斷（ask-lib ourServers：4400 起十個端口，/api/health 的身份對得上本安裝），
// 並由作業系統核對該埠擁有者及命令列；核對不到的不終止，照實叫你重新開機。Zero 工作進行中（伺服器忙或外殼鎖有活着的程序）就不關，一個程序都不終止。
// --where：另外印出移除時要刪的位置（安裝資料夾、這部電腦的瀏覽器配對資料夾、Claude Code 為 Zero 工作留下的資料夾、Codex 及 Antigravity 的隔離工作夾區及 Antigravity 圖片區，只列名稱及數目）。本命令不刪、不改任何檔案。
// 結束碼：0 已關閉或本來沒有開；1 用法或資料夾錯；2 未安裝；4 Zero 工作進行中；5 0.50.0 之前的舊版，或有程序未能核對身份（未終止），或發出關閉後仍有回應。
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { findInstall, oldInstall, oldInstallText, INSTALL_DIR } from './bundle-rules.mjs';
import { ourServers, ownsServerPort, passFilePath, rootId, waitServersDown } from './ask-lib.mjs';
import { shellLockAlive } from './store-lib.mjs';

const say = s => console.log('[CrewZero] ' + s);
const argv = process.argv.slice(2), arg = argv.find(a => !a.startsWith('--')), WHERE = argv.includes('--where');
if (!arg) { say('用法：node stop.mjs <項目根> [--where]'); process.exit(1); }
const proj = path.resolve(arg);
let isDir = false; try { isDir = fs.statSync(proj).isDirectory(); } catch { }
if (!isDir) { say('找不到項目資料夾：' + proj); process.exit(1); }
const target = findInstall(proj);
if (!target) { say('這個資料夾沒有安裝 CrewZero（找不到 ' + path.join(proj, INSTALL_DIR) + '）。'); process.exit(2); }
const old = oldInstall(target);
if (old.old) { say(oldInstallText(old.version)); process.exit(5); }
const DATA = path.join(target, 'data'), DEMO = path.join(target, 'demo-data');

const servers = await ourServers(DATA, DEMO, target);
if (servers.some(s => s.busy) || shellLockAlive(path.join(DATA, 'ledger'))) { say('Zero 工作進行中，今次沒有關閉；請等工作完成後再關閉一次。'); process.exit(4); }
const name = s => s.demo ? '示範頁面' : ' CrewZero ';
const closed = [], unverified = [];
for (const s of servers) {
  if (!s.pid || !ownsServerPort(s.port, s.pid, target)) { unverified.push(s); continue; }
  try { process.kill(s.pid); closed.push(s); } catch { unverified.push(s); }
}
// 終止後確認該埠已沒有回應（最多約 5 秒）；仍有回應的照實報，不報已關閉（嚴重缺陷 G5-25）
const { down, up: stillUp } = await waitServersDown(closed);
if (!servers.length) say('CrewZero 本來沒有開着，不用關閉。');
for (const s of down) say(`已關閉${name(s).trimEnd()}（埠 ${s.port}）。`);
if (stillUp.length) say(`已向${stillUp.map(s => name(s).trim() + '（埠 ' + s.port + '）').join('、')}發出關閉指令，但仍有回應；請重新開機，之後才移除檔案。`);
if (unverified.length) say(`${unverified.map(s => name(s).trim()).join('、')} 正在開着，但未能核對是這份安裝的程序，所以沒有終止；請重新開機。`);
if (WHERE) {
  const pass = path.dirname(passFilePath(rootId(DATA), { platform: process.platform, localAppData: process.env.LOCALAPPDATA || '', home: os.homedir() }));
  say('移除時要刪的位置（本命令沒有刪除任何檔案）：');
  say('  1. 安裝資料夾（程式、公司資料、更新備份）：' + target);
  say('  2. 這部電腦的瀏覽器配對資料：' + pass + (fs.existsSync(pass) ? '' : '（未有，不用刪）'));
  // Claude Code 即使帶 --no-session-persistence，仍按工作資料夾在 ~/.claude/projects/ 開一個資料夾存放上網研究時下載的網頁等（名稱＝路徑的非英數字元換成「-」）
  const ccDir = path.join(os.homedir(), '.claude', 'projects'), prefix = (path.join(DATA, 'sandbox') + path.sep).replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
  let cc = []; try { cc = fs.readdirSync(ccDir).filter(n => n.toLowerCase().startsWith(prefix)); } catch { }
  say(`  3. Claude Code 為 Zero 每次工作留下的資料夾（上網研究時下載的網頁等）：${ccDir} 內名稱以「${prefix}」開頭的 ${cc.length} 個` + (cc.length ? '' : '（找不到相符名稱；如 Zero 曾上網研究，可在該資料夾找名稱包含「crewzero-data-sandbox」的）'));
  // P18-b：Codex、Antigravity 每件工作的隔離資料夾區（與 host-lib.mjs jobArea 同一算法），及 Antigravity 讀相片時的圖片區（agyImageArea）；對所有用戶都列出
  const localBase = process.platform === 'win32' ? (process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')) : path.join(os.homedir(), '.local', 'state');
  const jobsAt = path.join(localBase, 'crewzero', rootId(DATA)), imgAt = process.platform === 'win32' && process.env.ProgramData ? path.join(process.env.ProgramData, 'CrewZero', rootId(DATA)) : '';
  const where4 = [jobsAt, imgAt].filter(Boolean).map(d => d + (fs.existsSync(d) ? '' : '（未有，不用刪）')).join('；');
  say('  4. 用 Codex 或 Antigravity 做背景工作時留下的工作夾及圖片區（平日每件工作完即刪，未能刪走的留在這裏）：' + where4);
}
process.exit(unverified.length || stillUp.length ? 5 : 0);
