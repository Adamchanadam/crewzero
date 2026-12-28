// 程式檔清單（MVP 規格 2026-10-29 第 2 節第 1、6 項）：安裝（install.mjs）同插件打包（build-plugin.mjs）共用同一張排除清單。
// 次序：先排除插件資料夾本身同市集資訊資料夾（避免將插件複製入插件），再排除資料、示範、設計稿、截圖、交接筆記。
// fixtures/ 唔排除：交資料、情景演練、紅藍對打、示範種子都要讀入面嘅虛構範本（「月月鮮烘」），排除咗交資料會失敗。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// adapters/claude-code/retired-skills：第一版收起的技能（R-1 ⑤ 2026-12-03 延伸功能），留在原型作撤回用，不隨插件程式及安裝發出
// adapters/hosts/codex.json、agy.json：P18-b 開放，隨插件程式及安裝發出
export const EXCLUDE_PATHS = ['adapters/claude-code/crewzero', 'adapters/claude-code/.claude-plugin', 'adapters/claude-code/retired-skills'];

// 項目入面嘅安裝資料夾：新安裝叫 crewzero/；改名前（startup-os 年代）裝嘅叫 startup-os/，原位沿用，兩個名都要認得。
export const INSTALL_DIR = 'crewzero', LEGACY_INSTALL_DIR = 'startup-os';
// 已安裝嘅資料夾（先 crewzero/，再舊版 startup-os/）；mark 係用嚟認安裝嘅檔（預設 ask.mjs；傳 '' 就只要資料夾存在）。冇就回 ''
export function findInstall(proj, mark = 'ask.mjs') {
  for (const n of [INSTALL_DIR, LEGACY_INSTALL_DIR]) { const d = path.join(proj, n); if (fs.existsSync(mark ? path.join(d, mark) : d)) return d; }
  return '';
}
// J8-15（2026-12-02；需求第五節第 1、3、6 點）：0.50.0 之前的安裝（包括改名前的 startup-os/）屬舊版：新版不更新、不還原、不在其項目之內再裝；
// 版本讀不到或格式不對同樣當舊版。只按版本判斷，不按資料夾名（0.45.0 的安裝資料夾已叫 crewzero/）。
export const FIRST_NEW_VERSION = '0.50.0';
export function oldInstall(dir) {
  let v = ''; try { v = fs.readFileSync(path.join(dir, 'VERSION'), 'utf8').trim(); } catch { }
  const old = path.basename(dir) === LEGACY_INSTALL_DIR || !/^\d+\.\d+\.\d+/.test(v) || compareVersions(v, FIRST_NEW_VERSION) < 0;
  return { old, version: v };
}
// 嚴重缺陷 G5-06：項目已有同名資料夾（或檔案）而裏面沒有 CrewZero 程式檔：不是舊版，不可說照舊運作
export const notInstallText = (name, isDir = true) => `這個項目已有名為 ${name} 的${isDir ? '資料夾' : '檔案'}，但看不出是 CrewZero（${isDir ? '裏面沒有 CrewZero 的程式檔' : '不是資料夾'}）。為免覆寫，今次沒有安裝，一個檔都沒有改。請把它改名或移走，或改在另一個項目資料夾安裝。`;
export const oldInstallText =(version, dir = '') => `這份是舊版 CrewZero${dir ? '（' + dir + '）' : ''}${version ? '，版本 ' + version : ''}，照舊運作；新版不讀舊資料，要用新版請在新的資料夾安裝（不可放在這個項目資料夾之內）。今次沒有改動任何檔案。`;
export const EXCLUDE_TOP =['data', 'demo-data', 'mockups', 'screenshots', 'PROTOTYPE-HANDOFF.md', 'node_modules', '.git'];
// 安裝時另外唔帶嘅開發用檔（安裝後由安裝命令自己生成或者用唔着）
export const INSTALL_SKIP = ['VERSION', 'START-HERE.md', '開始.cmd', 'start-here-template.md'];

// J8（N-176）：安裝及更新中途被終止留下的暫存資料夾（只在項目根、名稱連程序編號）。新名 .crewzero-…，舊名 .startup-os-… 亦認得。
// 只清那個程序已不在的；連結或名稱不符的一律不碰。只可在已確定不是舊版、而且真的要寫入時呼叫。
const STAGE_NAME = /^\.(?:crewzero|startup-os)-(?:installing|updating|backup)-(\d+)$/;
export const stageDir = (proj, what) => path.join(proj, `.crewzero-${what}-${process.pid}`);
export function sweepStages(proj) {
  let n = 0;
  for (const e of fs.readdirSync(proj, { withFileTypes: true })) {
    const m = STAGE_NAME.exec(e.name); if (!m || !e.isDirectory() || Number(m[1]) === process.pid) continue;
    let alive = false; try { process.kill(Number(m[1]), 0); alive = true; } catch (x) { alive = x?.code === 'EPERM'; }
    if (alive) continue;
    try { fs.rmSync(path.join(proj, e.name), { recursive: true, force: true }); n++; } catch { }
  }
  return n;
}
// J8（N-167）：認得的備份資料夾：名稱 .backup-<版本>（可加 -次數）、不是連結、內有 ask.mjs。新至舊。
export function backupsOf(target) {
  return fs.readdirSync(target, { withFileTypes: true }).filter(e => e.isDirectory() && /^\.backup-(?:\d+\.\d+\.\d+|未知)(?:-\d+)?$/.test(e.name) && fs.existsSync(path.join(target, e.name, 'ask.mjs')))
    .map(e => { const dir = path.join(target, e.name); let version = ''; try { version = fs.readFileSync(path.join(dir, 'VERSION'), 'utf8').trim(); } catch { } return { dir, version: version || e.name.replace(/^\.backup-/, '').replace(/-\d+$/, ''), at: fs.statSync(dir).mtimeMs }; })
    .sort((a, b) => b.at - a.at);
}
// 只留最近兩個版本，各留最新一份（同版本「換回插件版本」亦會備份，不可因此擠走真正的上一版）
export const KEEP_BACKUP_VERSIONS = 2;
export function oldBackups(target) {
  const kept = new Set();
  return backupsOf(target).filter(b => { if (kept.has(b.version) || kept.size >= KEEP_BACKUP_VERSIONS) return true; kept.add(b.version); return false; });
}

// 列出程式檔（相對路徑，用「/」分隔，按字母排）
export function programFiles(root, extraSkip = []) {
  const out = [];
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (EXCLUDE_PATHS.includes(r)) continue;
      if (!rel && (EXCLUDE_TOP.includes(e.name) || extraSkip.includes(e.name))) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, r); else if (e.isFile()) out.push(r);
    }
  })(root, '');
  return out.sort();
}

// 版本號：插件資訊檔（喺插件入面行：program/../.claude-plugin；喺原型行：adapters/claude-code/crewzero/.claude-plugin）
export function pluginVersion(root) {
  for (const f of [path.join(root, '..', '.claude-plugin', 'plugin.json'), path.join(root, 'adapters', 'claude-code', 'crewzero', '.claude-plugin', 'plugin.json'), path.join(root, 'VERSION')]) {
    try {
      const t = fs.readFileSync(f, 'utf8');
      const v = f.endsWith('.json') ? JSON.parse(t).version : t.trim();
      if (/^\d+\.\d+\.\d+$/.test(String(v))) return String(v);
    } catch { }
  }
  return '';
}

// 版本比較（安裝同更新共用）：三節數字逐節比，a 新過 b 回 1、舊過回 -1、一樣回 0；唔似版本號當 0.0.0
export function compareVersions(a, b) {
  const n = v => (/^\d+\.\d+\.\d+$/.test(String(v || '').trim()) ? String(v).trim() : '0.0.0').split('.').map(Number);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}

// 安裝／更新時由命令自己生成嘅檔（唔計入程式檔清單；更新時重新生成）
export const GENERATED = ['VERSION', 'START-HERE.md', 'MANIFEST.sha256'];
// J8（需求第五節第 9 點、M08）：0.51.0 及以前生成的排程及登入啟動檔，已不用；不在清單內，更新時按這個固定名單清走（舊版備份仍有，還原時照舊放回）
export const RETIRED_GENERATED = ['run-schedule.cmd', 'run-schedule.sh', 'start-crewzero.cmd', 'start-crewzero.sh'];

// 寫生成檔去 dir（安裝時係臨時資料夾，更新時係暫存資料夾）；target 係最終嘅安裝資料夾（crewzero/，或者舊版嘅 startup-os/）絕對路徑（START-HERE.md 嘅 {dir} 填資料夾名）
// 移除插件的最後一步（按安裝所用工具；三款官方插件指令）
const UNINSTALL = { claude: '在 Claude Code 輸入 `/plugin uninstall crewzero@crewzero` 移除插件', codex: '在終端機輸入 `codex plugin remove crewzero@crewzero` 移除插件', agy: '在終端機輸入 `agy plugin uninstall crewzero` 移除插件' };
// tool：{ label, cmd(技能), id }（ask-lib.mjs startHereTool）；沒有照 Claude Code
export function writeGenerated(dir, target, root, version, tool = { label: 'Claude Code', cmd: s => '/crewzero:' + s, id: 'claude' }) {
  fs.writeFileSync(path.join(dir, 'VERSION'), (version || '0.0.0') + '\n');
  const d = new Date(), date = `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  fs.writeFileSync(path.join(dir, 'START-HERE.md'), fs.readFileSync(path.join(root, 'start-here-template.md'), 'utf8').replace('{version}', version || '未知').replace('{date}', date).replaceAll('{dir}', path.basename(target)).replaceAll('{tool}', tool.label).replace(/\{cmd:(\w+)\}/g, (m, s) => tool.cmd(s)).replace('{uninstall}', UNINSTALL[tool.id] || UNINSTALL.claude));
}

// 檔案雜湊清單（同 build-plugin.mjs 嘅 MANIFEST.sha256 同一格式：「<sha256>  <相對路徑>」每行一個）
export function manifestOf(root, files) {
  return files.map(f => sha256(fs.readFileSync(path.join(root, ...f.split('/')))) + '  ' + f);
}
export function parseManifest(text) {
  const out = {};
  for (const l of String(text || '').trim().split(/\r?\n/)) { const m = l.match(/^([a-f0-9]{64})  (.+)$/); if (m) out[m[2]] = m[1]; }
  return out;
}

// 安裝資料夾內的清單只可指向程式檔；更新或還原前先拒絕可能跨出資料夾或碰到公司資料的項目。
export function manifestEntryProblem(rel, root) {
  if (typeof rel !== 'string' || !rel) return '項目為空白';
  const parts = rel.split('/');
  if (parts.some(part => part === '..')) return '項目含有不允許的路徑片段';
  if (rel.includes('\\')) return '項目含有不允許的反斜線';
  if (rel.includes(':') || path.isAbsolute(rel) || path.posix.isAbsolute(rel) || path.win32.isAbsolute(rel)) return '項目不是相對路徑';
  const normalized = parts.filter(part => part !== '.');
  if (!normalized.length || normalized.some(part => !part)) return '項目為空白';
  const first = normalized[0].toLocaleLowerCase('en-US');
  if (first === 'data' || first === 'demo-data') return '項目指向受保護資料夾';
  const base = path.resolve(root), resolved = path.resolve(base, ...normalized), relative = path.relative(base, resolved);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return '項目不在安裝資料夾之內';
  let current = base;
  for (const part of normalized) {
    current = path.join(current, part);
    try { if (fs.lstatSync(current).isSymbolicLink()) return '項目經連結指向安裝資料夾外'; }
    catch { break; }
  }
  return '';
}
export const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
