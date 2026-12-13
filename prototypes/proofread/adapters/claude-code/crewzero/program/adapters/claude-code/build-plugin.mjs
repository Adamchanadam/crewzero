// 程式隨插件附帶（MVP 規格 2026-10-29 第 2 節第 6 項）：將原型程式複製去插件資料夾入面嘅 program/，寫 program/MANIFEST.sha256。
// 原型仍然係唯一來源，program/ 只係生成物：每次換入正式版嘅最後一步重跑一次。排除清單同安裝命令共用（bundle-rules.mjs）。
// 用法：node adapters/claude-code/build-plugin.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROTO = path.resolve(HERE, '..', '..');
const OUT = path.join(HERE, 'crewzero', 'program');
const { programFiles, pluginVersion } = await import(new URL('../../bundle-rules.mjs', import.meta.url).href);

// 生成物：只照舊清單逐檔更新（R-2，2026-12-03；不用遞迴強制刪除，dev/rules/coding.md 專案附錄第 5 條）。
// program/ 內每個檔都要列在舊的 MANIFEST.sha256（或是清單本身），否則停下、不改任何檔；新清單沒有的舊檔逐個刪除，之後由深至淺刪已清空的資料夾。
function listFiles(dir) {
  const out = [];
  (function walk(d, rel) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const r = rel ? rel + '/' + e.name : e.name, p = path.join(d, e.name);
      if (e.isSymbolicLink()) throw new Error('program/ 內有連結，沒有改動任何檔案，已停止：' + r);
      if (e.isDirectory()) walk(p, r); else out.push(r);
    }
  })(dir, '');
  return out;
}
function listDirs(dir) {
  const out = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) { const p = path.join(d, e.name); walk(p); out.push(p); } })(dir);
  return out; // 先深後淺
}
if (path.basename(OUT) !== 'program' || !OUT.startsWith(path.join(HERE, 'crewzero') + path.sep)) throw new Error('輸出位置不正確');
const files = programFiles(PROTO), want = new Set(files);
if (fs.existsSync(OUT)) {
  if (fs.lstatSync(OUT).isSymbolicLink()) throw new Error('program/ 是連結，已停止');
  const manifestPath = path.join(OUT, 'MANIFEST.sha256');
  const listed = new Set(fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8').split('\n').map(l => l.slice(66).trim()).filter(Boolean) : []);
  const unknown = listFiles(OUT).filter(f => f !== 'MANIFEST.sha256' && !listed.has(f));
  if (unknown.length) { console.error('program/ 有清單以外的檔，沒有改動任何檔案，已停止：' + unknown.slice(0, 5).join('、') + (unknown.length > 5 ? ` 等 ${unknown.length} 個` : '')); process.exit(1); }
  for (const f of listed) if (!want.has(f)) { const p = path.join(OUT, ...f.split('/')); if (fs.existsSync(p)) fs.unlinkSync(p); }
  for (const d of listDirs(OUT)) if (!fs.readdirSync(d).length) fs.rmdirSync(d);
}
const lines = [];
for (const f of files) {
  const src = path.join(PROTO, ...f.split('/')), dst = path.join(OUT, ...f.split('/'));
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  const buf = fs.readFileSync(src);
  fs.writeFileSync(dst, buf);
  lines.push(crypto.createHash('sha256').update(buf).digest('hex') + '  ' + f);
}
fs.writeFileSync(path.join(OUT, 'MANIFEST.sha256'), lines.join('\n') + '\n');
console.log(`已生成 program/：${files.length} 個程式檔，版本 ${pluginVersion(PROTO) || '未知'}；清單 program/MANIFEST.sha256`);
