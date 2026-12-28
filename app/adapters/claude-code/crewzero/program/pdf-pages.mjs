// 只有圖的 PDF 頁轉圖（P18c 乙）：用 Windows 內置 Windows.Data.Pdf（Windows PowerShell 5.1，不用另裝）把讀不出文字的頁轉成 PNG，
// 照相片交給讀圖的整包工具（Codex、Antigravity）。只在 Windows 做；固定程式文字，路徑、頁碼只經子程序環境變數傳入，不拼入命令（同 host-lib imageAcl）。
// 寫入：outDir 內 <stem>-p<三位頁碼>.png（三位數令打包時按檔名排次序即頁次序）。逾時或出錯即刪今次新寫的頁，回 ok:false，呼叫者照現行（只交文字版及未讀頁碼）。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { winPsEnv } from './ask-lib.mjs';

export const PDF_RENDER_MAX_PAGES = 60;   // 最多轉的頁數：整包每件最多交 30 張（host-lib MAX_IMAGES），轉到 60 頁令超出的頁照 R4 以檔名列出
const TIMEOUT_MS = 60000;                 // 每份限時（計劃 P18c 第 2 版乙第 2 點）
const WIDTH = 1600, MAX_HEIGHT = 4000;    // 頁寬；極長的頁改按高度縮（Windows 按顯示比例放大，實際像素以輸出為準）

const SCRIPT = [
  "$ErrorActionPreference='Stop'",
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  '$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]',
  '$null=[Windows.Data.Pdf.PdfDocument,Windows.Data.Pdf,ContentType=WindowsRuntime]',
  '$null=[Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]',
  '$m=[System.WindowsRuntimeSystemExtensions].GetMethods()',
  "$at=($m|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'})[0]",
  "$aa=($m|Where-Object{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'})[0]",
  'function W($op,[Type]$t){$k=$at.MakeGenericMethod($t).Invoke($null,@($op));$k.Wait();$k.Result}',
  'function A($op){$k=$aa.Invoke($null,@($op));$k.Wait()}',
  '$f=W ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:CZ_PDF)) ([Windows.Storage.StorageFile])',
  '$d=W ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($f)) ([Windows.Data.Pdf.PdfDocument])',
  '$n=[int]$d.PageCount;$max=[int]$env:CZ_MAX;$wd=[double]$env:CZ_W;$hx=[double]$env:CZ_H',
  "'TOTAL '+$n",
  "if($env:CZ_PAGES){$want=@($env:CZ_PAGES.Split(',')|ForEach-Object{[int]$_})}else{$want=@(1..$n)}",
  '$c=0',
  'foreach($p in $want){if($p -lt 1 -or $p -gt $n){continue};if($c -ge $max){break}',
  ' $pg=$d.GetPage($p-1);$o=New-Object Windows.Data.Pdf.PdfPageRenderOptions;$w=$pg.Size.Width;$h=$pg.Size.Height',
  ' if($w -gt 0 -and ($h/$w*$wd) -gt $hx){$o.DestinationHeight=[uint32]$hx;$o.DestinationWidth=[uint32][Math]::Max(1,[Math]::Round($hx*$w/$h))}else{$o.DestinationWidth=[uint32]$wd}',
  ' $s=New-Object Windows.Storage.Streams.InMemoryRandomAccessStream;A ($pg.RenderToStreamAsync($s,$o))',
  ' $r=[System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($s.GetInputStreamAt(0))',
  " $name=$env:CZ_STEM+'-p'+$p.ToString('000')+'.png';$out=[System.IO.Path]::Combine($env:CZ_OUT,$name)",
  ' $fs=[System.IO.File]::Create($out);$r.CopyTo($fs);$fs.Close();$r.Dispose();$s.Dispose();$pg.Dispose();$c++',
  " 'PAGE '+$p}",
].join('\n');

const pageName = (stem, p) => `${stem}-p${String(p).padStart(3, '0')}.png`;

// pages：要轉的頁碼（null 即全份）；回 { ok, reason?, total, pages:[頁碼], files:[檔名] }
export function renderPdfPages(pdf, outDir, stem, pages = null, opts = {}) {
  const fail = reason => ({ ok: false, reason, total: 0, pages: [], files: [] });
  if (process.platform !== 'win32') return fail('platform');
  const ps = process.env.SOS_PDF_PS || (process.env.SystemRoot && path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'));
  if (!ps || !fs.existsSync(ps)) return fail('powershell');
  const want = Array.isArray(pages) ? pages.filter(p => Number.isInteger(p) && p > 0) : null;
  if (want && !want.length) return fail('no-pages');
  const max = Math.max(1, Math.min(Number(opts.maxPages) || PDF_RENDER_MAX_PAGES, PDF_RENDER_MAX_PAGES));
  // 今次之前已存在的同名頁不刪（只刪今次新寫的）
  const candidates = (want || Array.from({ length: max }, (_, i) => i + 1)).map(p => path.join(outDir, pageName(stem, p)));
  const before = new Set(candidates.filter(f => fs.existsSync(f)));
  const r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
    encoding: 'utf8', windowsHide: true, timeout: Number(opts.timeoutMs) || TIMEOUT_MS,
    env: winPsEnv({ CZ_PDF: path.resolve(pdf), CZ_OUT: path.resolve(outDir), CZ_STEM: stem, CZ_PAGES: want ? want.join(',') : '', CZ_MAX: String(max), CZ_W: String(WIDTH), CZ_H: String(MAX_HEIGHT) }),
  });
  const lines = String(r.stdout || '').split(/\r?\n/);
  const total = Number((lines.find(l => /^TOTAL \d+$/.test(l)) || 'TOTAL 0').slice(6));
  const done = lines.filter(l => /^PAGE \d+$/.test(l)).map(l => Number(l.slice(5)));
  const files = done.map(p => pageName(stem, p));
  if (r.error || r.status !== 0 || !files.every(f => fs.existsSync(path.join(outDir, f)))) {
    for (const f of candidates) if (!before.has(f)) { try { fs.rmSync(f, { force: true }); } catch { } }   // 逐個已知檔名刪，不遞迴
    return fail(r.error && r.error.code === 'ETIMEDOUT' ? 'timeout' : 'render');
  }
  return { ok: true, total, pages: done, files };
}
