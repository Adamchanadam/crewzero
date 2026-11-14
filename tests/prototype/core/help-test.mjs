// 求助鏈：未有公司概覽或 AI 都可收件；AI 設定後接續；重問最多兩次；兩個頁面入口都只交求助。
// 用法：node help-test.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { freshTestOut } from '../lib/out-guard.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { certify, usePass } from '../lib/testkit.mjs';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';

const argv = process.argv.slice(2);
const [CHROME, OUT, PROTO, a, b] = argv;
const ADAPTER = b ? a : process.env.SOS_TEST_FAKE || '';
const PORT = Number(b || a);
const BASE = 'http://127.0.0.1:' + PORT;
const DATA = path.join(OUT, 'data');
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
const lib = await import(new URL('file:///' + path.join(PROTO, 'ask-lib.mjs').replace(/\\/g, '/')).href);
const results = [];
const ok = (name, pass, info) => results.push({ name, pass: !!pass, info });
const mode = m => fs.writeFileSync(path.join(DATA, 'fake-mode.txt'), m + '\n');
const fence = String.fromCharCode(96).repeat(3);
const helpStill = N.ui.helpStill;

freshTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const srv = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(PORT)], {
  cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1' },
  stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
});
let log = '';
srv.stdout.on('data', d => { log += d; });
srv.stderr.on('data', d => { log += d; });
let cdp = null;

const get = async p => {
  const r = await fetch(BASE + p);
  let j = null; try { j = await r.json(); } catch {}
  return { code: r.status, j };
};
const post = async (p, body) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch {}
  return { code: r.status, j };
};
async function waitFor(fn, ms = 45000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value;
    await sleep(350);
  }
  return null;
}
function allPacks() {
  const dir = path.join(DATA, 'asks');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}
function pack(id) {
  return JSON.parse(fs.readFileSync(path.join(DATA, 'asks', id + '.json'), 'utf8'));
}
async function answer(p, value) {
  const q = p.questions[0];
  const machine = {
    format: 'startup-os.ask-reply/0.1',
    pack: p.id,
    confirmedAt: lib.localIso(),
    batch: [q.id],
    answers: [{ id: q.id, value, ai: q.value, changed: value !== q.value }]
  };
  const head = ['kind: ask-answer', 'ref: ' + p.id, 'option: confirm', 'rev: 1', 'hash: ' + (lib.packHash ? lib.packHash(p) : lib.fnv(JSON.stringify(p))), 'batch: false', 'shownAt: ' + lib.localIso()];
  return post('/api/submit', { kind: 'ask-answer', ref: p.id, text: head.join('\n') + '\n\n# 答案\n\n' + fence + 'json\n' + JSON.stringify(machine) + '\n' + fence + '\n' });
}
function tree(root) {
  const rows = [];
  const visit = (dir, rel) => {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name), sub = rel ? rel + '/' + name : name, stat = fs.statSync(file);
      if (stat.isDirectory()) { rows.push(sub + '/'); visit(file, sub); }
      else rows.push(sub + ':' + stat.size + ':' + crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    }
  };
  visit(root, '');
  return rows;
}
function archivedHelp(id) {
  const root = path.join(DATA, 'founder', 'archive');
  let found = '';
  const visit = dir => {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name), stat = fs.statSync(file);
      if (stat.isDirectory()) visit(file);
      else if (name.startsWith(id + '-note-help.')) found = fs.readFileSync(file, 'utf8');
    }
  };
  visit(root);
  return found;
}
const state = () => {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, 'ledger', 'state.json'), 'utf8')); } catch { return {}; }
};

try {
  await usePass(BASE);
  const started = await waitFor(async () => (await get('/api/status')).j);
  ok('伺服器已啟動，AI 尚未設定', started && started.ai && started.ai.ready === false, started && started.ai);

  cdp = await openChrome(CHROME, path.join(OUT, 'profile'), PORT + 5);
  await usePass(BASE, cdp);
  await cdp.go(BASE + '/', 1280, 2200);
  const headerHelp = await cdp.ev('(()=>{const b=document.getElementById("open-help");return b?{first:document.querySelector(".tool-right button")===b,text:b.textContent}:null})()');
  ok('頁頭最前有「需要幫助」按鈕', headerHelp && headerHelp.first && headerHelp.text === N.ui.helpOpen, headerHelp);
  const tools = await cdp.ev('(()=>({direct:[...document.querySelectorAll(".tool-right > button")].map(b=>b.id),inMore:[...document.querySelectorAll("#tool-more .tool-menu button")].map(b=>b.id),open:document.getElementById("tool-more").open}))()');
  ok('頁頭只直接顯示求助，其餘工具（含開啟資料夾）收入「更多」', tools.direct.join() === 'open-help' && tools.inMore.join() === 'open-feedback,open-folder,open-phone,refresh-now,fx,pause' && !tools.open, tools);
  await cdp.click('#open-help');
  const dialog = await cdp.ev('(()=>{const d=document.getElementById("help-modal"),b=d&&d.querySelector(".layer").getBoundingClientRect();return d?{text:d.innerText,focus:document.activeElement&&document.activeElement.id,boxHidden:document.getElementById("help-ask-box").hidden,right:Math.round(b.right),left:Math.round(b.left)}:null})()');
  ok('頁頭有「需要幫助」：側欄靠右不遮整頁，輸入欄先收起，說明不含技術術語', dialog && dialog.focus === 'help-ask' && dialog.boxHidden && dialog.right === 1280 && dialog.left > 800 && !/PNG|MB|埠|伺服器|JSON|run|sandbox/i.test(dialog.text), dialog);
  await cdp.click('#help-ask');
  ok('按「仍然卡住」才打開輸入欄並聚焦', await cdp.ev('!document.getElementById("help-ask-box").hidden&&document.activeElement.id==="help-text"'), null);
  await cdp.type('#help-text', '我不知道這一步應該怎樣開始。');
  await cdp.click('#help-send');
  const noAi = await waitFor(async () => {
    const value = await cdp.ev('(()=>{const e=document.getElementById("help-note");return e?{text:e.innerText,href:(e.querySelector("a")||{}).getAttribute("href")}:null})()');
    return value && value.text.includes('已收到') ? value : null;
  }, 5000);
  ok('AI 未設定：照樣收到求助，說明會自動處理並有前往設定連結', noAi && noAi.text.includes('已收到') && noAi.text.includes('設定') && noAi.href === '/#/setup', noAi);
  await cdp.ev('document.getElementById("help-modal")?.remove()');
  await cdp.go(BASE + '/dashboard/system', 1280, 1600);
  const dashboardHelp = await cdp.ev('(()=>{const b=document.getElementById("open-help");return b?b.textContent:""})()');
  ok('營運監察台共用同一個「需要幫助」入口', dashboardHelp === N.ui.helpOpen, dashboardHelp);
  await cdp.click('#open-help');
  const dashboardNext = await waitFor(async () => await cdp.ev('(()=>{const a=document.querySelector("#help-next a");return a&&a.getAttribute("href")})()'), 5000);
  await cdp.click('#help-next a');
  const dashboardDestination = await cdp.ev('location.pathname + location.hash');
  ok('從營運監察台的求助框按下一步，會打開 CrewZero 對應頁', dashboardNext === '/#/setup' && dashboardDestination === '/#/setup', { href: dashboardNext, destination: dashboardDestination });

  await cdp.go(BASE + '/', 1280, 1300);
  await cdp.click('#open-help');
  await cdp.ev('window.__helpFetch=window.fetch;window.fetch=function(u,o){return String(u).includes("/api/intake")?Promise.resolve(new Response(JSON.stringify({error:"invalid",message:"請用一句話寫下你卡住的地方。"}),{status:400,headers:{"Content-Type":"application/json"}})):window.__helpFetch.call(this,u,o)}');
  await cdp.click('#help-ask');
  await cdp.type('#help-text', '模擬錯誤。');
  await cdp.click('#help-send');
  const uiError = await waitFor(async () => {
    const value = await cdp.ev('(document.getElementById("help-note")||{}).innerText||""');
    return /請用一句話/.test(value || '') ? value : null;
  }, 5000);
  ok('求助送出失敗：只顯示中文原因，不洩漏技術原文', /請用一句話/.test(uiError || '') && !/invalid|400|Error|Failed/i.test(uiError || ''), uiError);
  await cdp.ev('window.fetch=window.__helpFetch;document.getElementById("help-modal")?.remove()');

  const blank = await post('/api/intake', { kind: 'note', type: 'help', text: '  ' });
  const long = await post('/api/intake', { kind: 'note', type: 'help', text: '字'.repeat(2001) });
  ok('求助入口：空白及超過 2000 字均以中文拒收', blank.code === 400 && long.code === 400 && /一句話/.test(blank.j && blank.j.message || '') && /2000/.test(long.j && long.j.message || ''), { blank, long });

  const sent = await post('/api/intake', {
    kind: 'note', type: 'help', text: '公司概覽尚未建立時，我仍然不知道下一步。',
    context: { page: 'pending', packId: 'p-1', packTitle: '測試題目', ask: '這題怎樣回答？', ignored: '不可寫入' }
  });
  ok('未有公司概覽：求助仍被收件，沒有被一般要求入口擋住', sent.code === 202 && sent.j && sent.j.id, sent);
  const inboxFile = sent.j && path.join(DATA, 'founder', 'inbox', sent.j.id + '-note-help.md');
  ok('正常求助先寫入收件匣，檔名及類型正確', inboxFile && fs.existsSync(inboxFile) && fs.readFileSync(inboxFile, 'utf8').includes('type: help'), inboxFile);
  const received = inboxFile && fs.readFileSync(inboxFile, 'utf8');
  ok('收件資料只保留允許的脈絡欄位', received && /type: help/.test(received) && /"page":"pending"/.test(received) && /"packId":"p-1"/.test(received) && !received.includes('ignored'), received && received.slice(-500));

  const waiting = await waitFor(async () => {
    const s = (await get('/api/status')).j;
    return s && s.runs && s.runs.find(r => r.kind === 'note' && r.noteType === 'help' && r.state === 'waiting');
  });
  ok('AI 未設定：求助停在等待狀態而不是失敗，日後可接續', waiting && waiting.state === 'waiting', waiting && { state: waiting.state, error: waiting.error });

  const cert = await certify(BASE);
  ok('設定測試 AI 後認證完成', cert && cert.certify && cert.certify.state === 'passed', cert && cert.certify);
  const first = await waitFor(() => allPacks().find(p => p.help && p.help.noteId === sent.j.id), 45000);
  ok('設定 AI 後重試求助：沿用原工作資料產生固定問題和原題關聯，不建立工作', first && JSON.stringify(first.help) === JSON.stringify({ noteId: sent.j.id, packId: 'p-1' }) && first.questions.length === 1 && first.questions[0].ask === '你想怎樣做？' && first.questions[0].options.at(-1).text === helpStill && !(state().tasks || []).length, first && { help: first.help, questions: first.questions, tasks: state().tasks });
  const retriedHelpSandbox = first && path.join(DATA, 'sandbox', first.fromRun);
  const retriedHelpNote = retriedHelpSandbox && fs.existsSync(path.join(retriedHelpSandbox, 'note.md')) ? fs.readFileSync(path.join(retriedHelpSandbox, 'note.md'), 'utf8') : '';
  const retriedHelpState = retriedHelpSandbox && fs.existsSync(path.join(retriedHelpSandbox, 'state.md')) ? fs.readFileSync(path.join(retriedHelpSandbox, 'state.md'), 'utf8') : '';
  ok('重試求助後保留原題文字及頁面脈絡，state.md 有待決事項和最近紀錄結構', !!first && retriedHelpNote.includes('公司概覽尚未建立時，我仍然不知道下一步。') && retriedHelpNote.includes('這題怎樣回答？') && retriedHelpState.includes('## 待決事項') && retriedHelpState.includes('## 最近紀錄') && retriedHelpState.includes('### 事件') && retriedHelpState.includes('### 已記錄答案') && retriedHelpState.includes('已設定。'), { sandbox: retriedHelpSandbox, note: retriedHelpNote, state: retriedHelpState });

  const helpOnly = { status: (await get('/api/status')).j, asks: (await get('/api/asks')).j, dashboard: (await get('/api/dashboard')).j };
  ok('求助回覆不計入待決數目、待決清單或監察台待決指標', first && helpOnly.status.openAsks === 0 && !helpOnly.asks.todo.some(t => t.id === first.id) && helpOnly.dashboard.metrics.pending === 0, { openAsks: helpOnly.status.openAsks, todo: helpOnly.asks.todo, pending: helpOnly.dashboard.metrics.pending });

  await cdp.go(BASE + '/#/', 1280, 1800);
  const firstHome = await cdp.ev('(()=>{const row=document.querySelector("[data-help-reply]"),a=row&&row.querySelector("a"),intake=document.querySelector("a[href=\'#/intake\']");return row?{text:row.innerText,href:a&&a.getAttribute("href"),button:a&&a.textContent,intake:!!intake,hero:!!document.querySelector(".hero"),legacy:!!document.querySelector("#help-replies")}:null})()');
  ok('未有公司概覽而只有求助回覆：首頁保留交資料入口，回覆成為「接下來」一列', firstHome && firstHome.text.includes(N.ui.helpReplyLine) && firstHome.href === '#/ask/' + first.id && firstHome.button === N.ui.helpView && firstHome.intake && !firstHome.hero && !firstHome.legacy, firstHome);
  fs.writeFileSync(path.join(DATA, 'asks', 'p-1.json'), JSON.stringify({ id: 'p-1', title: '待解釋的原題', askedBy: 'AI', askedAt: lib.localIso(new Date(Date.now() - 4 * 86400000)), questions: [{ id: 'p1', ask: '原題怎樣處理？', kind: 'choice', options: [{ text: '照建議', rec: true }, { text: '暫緩' }], value: '照建議', priority: 1 }] }));
  // 頁面已在 #/：再打開同一網址不會重新載入，要等下一次定時更新；改為真正重新載入，即時讀到新題
  await cdp.send('Page.reload'); await sleep(1800);
  const optionalHelp = await cdp.ev(`(()=>{const row=document.querySelector('#u04-optional [data-optional="p1"]'),reply=document.querySelector('[data-help-reply="${first.id}"]');return {optional:!!row, listed:!!document.querySelector('#next-list [data-todo="p-1"]'),reply:reply?.querySelector('a')?.getAttribute('href')};})()`);
  ok('原題不計數時放可補充，求助回覆仍單獨顯示', optionalHelp.optional && !optionalHelp.listed && optionalHelp.reply === '#/ask/' + first.id, optionalHelp);
  const original = JSON.parse(fs.readFileSync(path.join(DATA, 'asks', 'p-1.json'), 'utf8')); original.questions[0].effect = 'now'; fs.writeFileSync(path.join(DATA, 'asks', 'p-1.json'), JSON.stringify(original));
  await cdp.send('Page.reload'); await sleep(1800);
  const pairedHelp = await waitFor(() => cdp.ev('(()=>{const row=document.querySelector("[data-todo=\\\"p-1\\\"]"),a=row&&row.querySelector("a[data-help-reply]");return row&&a?{text:row.innerText,href:a.getAttribute("href"),button:a.textContent,legacy:!!document.querySelector("#help-replies")}:null})()'), 5000);
  ok('求助回覆配回原題：原題列寫明已解釋，並連去回覆題包', pairedHelp && pairedHelp.text.includes(N.ui.helpReadyLine) && pairedHelp.href === '#/ask/' + first.id && pairedHelp.button === N.ui.helpView && !pairedHelp.legacy, pairedHelp);
  await cdp.click('[data-todo="p-1"] a[data-help-reply]');
  await cdp.ev(`document.querySelector('.mini-row button:nth-of-type(2)')?.click()`);
  const qButton = await cdp.ev('(()=>{const b=document.querySelector(".q-help");return b?{text:b.textContent,disabled:b.disabled}:null})()');
  ok('每條問題有「不明白」入口', qButton && qButton.text === N.ui.helpNotClear && !qButton.disabled, qButton);
  mode('note:slow');
  await cdp.click('.q-help');
  const qSent = await waitFor(async () => {
    const value = await cdp.ev('(()=>{const b=document.querySelector(".q-help");return b?{text:b.textContent,disabled:b.disabled}:null})()');
    return value && value.disabled ? value : null;
  }, 5000);
  ok('題目求助送出後顯示已交出並避免重複送出', qSent && qSent.text === N.ui.helpAsked && qSent.disabled, qSent);
  const qQueued = await waitFor(async () => { const v = await cdp.ev('(()=>{const e=document.querySelector(".help-status");return e&&e.innerText})()'); return v === N.ui.helpStarting ? v : null; }, 5000);
  ok('題目求助：未有其他工作時顯示即將開始，不說排隊', qQueued === N.ui.helpStarting, qQueued);
  const qWorking = await waitFor(async () => { const v = await cdp.ev('(()=>{const e=document.querySelector(".help-status");return e&&e.innerText})()'); return v && v.includes(N.ui.helpWorking.split('，')[0]) ? v : null; }, 8000);
  ok('題目求助：AI 接手後顯示處理中與已用時間', qWorking && /已用 \d+ 秒/.test(qWorking), qWorking);
  const qReady = await waitFor(async () => await cdp.ev('(()=>{const a=document.querySelector(".help-status a");return a&&a.getAttribute("href")})()'), 12000);
  ok('題目求助：完成後提供回覆連結', qReady && /^\/#\/ask\//.test(qReady), qReady);
  ok('題目求助：按下後只留一句等待狀態，不重複顯示已交出', await cdp.ev('!document.querySelector(".q-help").offsetParent'), null);
  const doneToast = await waitFor(async () => { const t = await cdp.ev('(document.getElementById("toast")||{}).textContent||""'); return t.includes(N.ui.workDone.split('{label}')[0]) ? t : null; }, 15000);
  ok('AI 工作完成：彈出提示', !!doneToast, doneToast);
  // 求助回覆不計待決，要有一項真正的待決事項才看得到標題數目
  const titlePack = path.join(DATA, 'asks', 'ask-title-test.json');
  fs.writeFileSync(titlePack, JSON.stringify({ format: 'startup-os.ask/0.1', id: 'ask-title-test', title: '標題測試', askedBy: 'AI', askedAt: new Date().toISOString(), questions: [{ id: 'q1', ask: '測試題目？', kind: 'choice', effect: 'now', options: [{ text: '甲', rec: true }, { text: '乙' }], value: '甲', priority: 1, why: '測試' }] }));
  await cdp.ev('Object.defineProperty(document,"hidden",{configurable:true,get:()=>true});document.dispatchEvent(new Event("visibilitychange"))');
  const hiddenTitle = await waitFor(async () => { const t = await cdp.ev('document.title'); return /^\(\d+\) /.test(t) ? t : null; }, 20000);
  fs.unlinkSync(titlePack);
  await cdp.ev('delete document.hidden;document.dispatchEvent(new Event("visibilitychange"))');
  ok('分頁在背景時標題顯示待決數目，回到前景移除', /^\(\d+\) /.test(hiddenTitle) && !/^\(\d+\) /.test(await cdp.ev('document.title')), hiddenTitle);
  const contextual = await waitFor(() => allPacks().find(p => p.help && p.help.packId === first.id && p.help.noteId !== sent.j.id), 45000);
  const contextualSandbox = contextual && path.join(DATA, 'sandbox', contextual.fromRun);
  const contextualNote = contextualSandbox && fs.readFileSync(path.join(contextualSandbox, 'note.md'), 'utf8');
  ok('題目求助的 note.md 只帶該題原因、風險和選項', contextualNote && contextualNote.includes('原因：先用最直接的方式處理。') && contextualNote.includes('風險：沒有。') && contextualNote.includes('選項：先按建議做') && contextualNote.includes('選項：' + helpStill), contextualNote);

  const staleId = 'ask-stale-help';
  fs.writeFileSync(path.join(DATA, 'asks', staleId + '.json'), JSON.stringify({ id: staleId, title: '等候多日的待決事項', askedBy: 'AI', askedAt: lib.localIso(new Date(Date.now() - 4 * 86400000)), questions: [{ id: 'stale-q', ask: '這一項怎樣處理？', kind: 'choice', effect: 'now', options: [{ text: '照建議', rec: true }, { text: '暫緩' }], value: '照建議', priority: 1 }] }));
  await cdp.go(BASE + '/#/', 1280, 1800);
  const staleButton = await waitFor(() => cdp.ev(`(()=>{const row=document.querySelector('[data-todo="${staleId}"]'),b=row&&[...row.querySelectorAll('button')].find(x=>x.textContent===${JSON.stringify(N.ui.helpStale)});return b?{text:b.textContent,primary:b.classList.contains('primary')}:null})()`), 5000);
  ok('等候 3 日以上的題有「不明白這項？」入口', staleButton && staleButton.text === N.ui.helpStale && !staleButton.primary, staleButton);
  await cdp.ev(`(()=>{const r=document.querySelector('[data-todo="${staleId}"]'),d=r&&r.closest('details');if(d)d.open=true;})()`);
  await cdp.click(`[data-todo="${staleId}"] .q-help-line button`);
  const staleProgress = await waitFor(() => cdp.ev(`(()=>{const row=document.querySelector('[data-todo="${staleId}"]'),b=row&&row.querySelector('.q-help-line button'),s=row&&row.querySelector('.help-status');return row&&(!b||b.hidden)&&s&&s.textContent?{text:s.textContent}:null})()`), 5000);
  ok('按「不明白這項？」後按鈕隱藏，該列即時顯示 Zero 的進度', staleProgress && (staleProgress.text === N.ui.helpStarting || staleProgress.text.includes(N.ui.helpWorking.split('，')[0])), staleProgress);
  await cdp.send('Page.reload', { ignoreCache: true }); await sleep(1200);
  const reloadedProgress = await waitFor(() => cdp.ev(`(()=>{const row=document.querySelector('[data-todo="${staleId}"]'),b=row&&[...row.querySelectorAll('button')].find(x=>x.textContent===${JSON.stringify(N.ui.helpStale)}),s=row&&row.querySelector('.help-status'),h=row&&row.querySelector('a[data-help-reply]');return row&&!b&&(h?{text:h.textContent}:s&&s.textContent?{text:s.textContent}:null)})()`), 5000);
  ok('伺服器 helpInFlight 有該題時，重新載入仍顯示進度而不再顯示求助按鈕（假 AI 已回覆則顯示查看解釋）', reloadedProgress && (reloadedProgress.text === N.ui.helpStarting || reloadedProgress.text.includes(N.ui.helpWorking.split('，')[0]) || reloadedProgress.text === N.ui.helpView), reloadedProgress);
  const staleReply = await waitFor(() => allPacks().find(p => p.help && p.help.packId === staleId), 45000);
  const staleReady = await waitFor(() => cdp.ev(`(()=>{const row=document.querySelector('[data-todo="${staleId}"]'),a=row&&row.querySelector('a[data-help-reply]');return row&&a?{text:row.textContent,href:a.getAttribute('href'),button:a.textContent}:null})()`), 15000);
  ok('假 AI 回覆後，原題列自動變成「查看解釋」', staleReply && staleReady && staleReady.text.includes(N.ui.helpReadyLine) && staleReady.href === '#/ask/' + staleReply.id && staleReady.button === N.ui.helpView, { staleReply: staleReply && staleReply.id, staleReady });

  const a1 = await answer(first, helpStill);
  ok('第一次要求換方式：答案可送出', a1.code === 200, a1);
  const second = await waitFor(() => allPacks().find(p => p.help && p.helpRetries === 1), 45000);
  ok('第一次仍不明白：自動排入不同方式的求助，計數為 1', second && second.helpRetries === 1, second && { id: second.id, retries: second.helpRetries });

  const a2 = second && await answer(second, helpStill);
  const third = await waitFor(() => allPacks().find(p => p.help && p.helpRetries === 2), 45000);
  ok('第二次仍不明白：只再自動重問一次，計數為 2', a2 && a2.code === 200 && third && third.helpRetries === 2, { answer: a2, third: third && { id: third.id, retries: third.helpRetries } });

  const a3 = third && await answer(third, helpStill);
  const limit = await waitFor(async () => {
    const s = (await get('/api/status')).j;
    return s && (s.runs || []).find(r => r.kind === 'ask' && r.result && r.result.summary === N.ui.helpRepeatLimit);
  });
  ok('第三次仍不明白：停止自動重問並保留回到 AI 對話的固定指引', a3 && a3.code === 200 && limit && limit.result.summary === N.ui.helpRepeatLimit && !allPacks().some(p => p.help && p.helpRetries > 2), limit && limit.result);

  const ordinaryRequest = await post('/api/intake', { kind: 'note', type: 'help', text: '我已明白，請記錄這個答案。' });
  const ordinary = ordinaryRequest.code === 202 && await waitFor(() => allPacks().find(p => p.help && p.help.noteId === ordinaryRequest.j.id), 45000);
  const normal = ordinary && await answer(ordinary, '先按建議做');
  const recorded = await waitFor(async () => {
    const s = (await get('/api/status')).j;
    return s && (s.runs || []).find(r => r.kind === 'ask' && r.result && r.result.summary === N.ui.helpAnswerRecorded);
  });
  ok('一般回答：只記錄求助答案，不建立工作或再次提問', normal && normal.code === 200 && recorded && !(state().tasks || []).length, { normal, recorded: recorded && recorded.result, tasks: state().tasks });

  mode('note:help-fact');
  const unsafeRequest = await post('/api/intake', { kind: 'note', type: 'help', text: '請給我下一步。' });
  const unsafe = unsafeRequest.code === 202 && await waitFor(() => allPacks().find(p => p.help && p.help.noteId === unsafeRequest.j.id), 45000);
  const unsafeQ = unsafe && unsafe.questions[0];
  ok('求助建議把守：不安全既成事實不會成為建議或預設答案', unsafeQ && unsafeQ.value === '先確認目前情況' && unsafeQ.options.find(o => o.rec).text === '先確認目前情況', unsafeQ);

  mode('note:note-noask');
  const failedRequest = await post('/api/intake', { kind: 'note', type: 'help', text: '請測試失敗後重試。' });
  const failedRun = failedRequest.code === 202 && await waitFor(async () => (await get('/api/status')).j.runs.find(r => r.ref === failedRequest.j.id && r.state === 'failed'), 45000);
  if (failedRun) await post('/api/retry', { runId: failedRun.id });
  await waitFor(() => allPacks().find(p => p.help && p.help.noteId === failedRequest.j.id), 45000);
  const freshRequest = await post('/api/intake', { kind: 'note', type: 'help', text: '請讀取最新狀況。' });
  const fresh = freshRequest.code === 202 && await waitFor(() => allPacks().find(p => p.help && p.help.noteId === freshRequest.j.id), 45000);
  const freshState = fresh && fs.readFileSync(path.join(DATA, 'sandbox', fresh.fromRun, 'state.md'), 'utf8');
  ok('舊失敗重試成功後：state.md 有待決、事件、答案，未完成原因不誤報舊失敗', failedRun && freshState && freshState.includes('## 待決事項') && freshState.includes('### 事件') && freshState.includes('提出求助') && freshState.includes('題目：你想怎樣做？；答案：先按建議做') && freshState.includes('## 最近一次未完成的原因\n\n沒有。'), freshState);

  const documentRequest = await post('/api/intake', { kind: 'note', type: 'help', text: '請幫我製作文件。' });
  const documentPack = documentRequest.code === 202 && await waitFor(() => allPacks().find(p => p.help && p.help.noteId === documentRequest.j.id && p.next && p.next.task), 45000);
  const documentAnswer = documentPack && await answer(documentPack, '先按建議做');
  const documentFollow = await waitFor(async () => {
    const s = (await get('/api/status')).j;
    return s && (s.runs || []).find(r => r.kind === 'ask' && r.ref === documentPack.id && r.state === 'done' && r.result && r.result.summary !== N.ui.helpAnswerRecorded);
  }, 45000);
  ok('求助內同意製作文件：按確認後啟動後續 AI 工作', documentAnswer && documentAnswer.code === 200 && !!documentFollow, { answer: documentAnswer, follow: documentFollow && documentFollow.result });

  await waitFor(async () => {
    const s = (await get('/api/status')).j;
    return s && !s.busy && !(s.pending || []).length;
  }, 15000);
  fs.copyFileSync(path.join(PROTO, 'fixtures', 'example-company-page.json'), path.join(DATA, 'company', 'page.json'));
  const beforeStatus = tree(DATA);
  const status = spawnSync(process.execPath, [path.join(PROTO, 'ask.mjs'), '--status'], {
    cwd: PROTO, env: { ...process.env, SOS_DATA: DATA }, encoding: 'utf8', windowsHide: true
  });
  const afterStatus = tree(DATA);
  const lines = String(status.stdout || '').trim().split(/\r?\n/);
  ok('--status：有認證及公司概覽時不會要求設定 AI，只印三行且不改資料、不啟動頁面', status.status === 0 && lines.length === 3 && /^目前：/.test(lines[0] || '') && /^下一步：/.test(lines[1] || '') && /^重新打開：/.test(lines[2] || '') && !lines.join('\n').includes(N.ui.goSetup) && JSON.stringify(beforeStatus) === JSON.stringify(afterStatus), { code: status.status, lines, stderr: status.stderr });
  ok('頁面沒有程式錯誤', !cdp.errors.length, cdp.errors);
} catch (e) {
  ok('測試程式出錯', false, String(e && e.stack || e));
} finally {
  try { cdp && cdp.close(); } catch {}
  try { srv.kill(); } catch {}
  await sleep(250);
}

for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '\n      ' + JSON.stringify(r.info || null).slice(0, 1000)));
console.log('\n' + results.filter(r => r.pass).length + '/' + results.length + ' passed');
fs.writeFileSync(path.join(OUT, 'server-log.txt'), log);
process.exit(results.every(r => r.pass) ? 0 : 1);
