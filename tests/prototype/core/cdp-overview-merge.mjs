// F06 校對頁：用樣本測試舊內容、草稿、確認及送出。用法：node cdp-overview-merge.mjs <chrome> <輸出資料夾> <原型資料夾> <埠號>
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
import { freshTestOut } from '../lib/out-guard.mjs';

const [chromePath, out, proto, portArg] = process.argv.slice(2);
freshTestOut(out);
fs.mkdirSync(out, { recursive: true });
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(proto, 'fixtures', 'sample-company-page.js'), 'utf8'), context);
const page = JSON.parse(JSON.stringify(context.window.STARTUP_OS_PAGE));
const items = [
  { key:'ms:old1', kind:'milestone', title:'首批試飲訂單', status:'active', progress:{done:false,tasks:2,watch:1,target:true}, sameIdOnPage:'', rec:'keep', recWhy:'hasProgress', targets:[{id:'new1',title:'社區試飲活動'},{id:'new2',title:'每月烘焙訂閱'}], recTarget:'' },
  { key:'ms:old2', kind:'milestone', title:'工房簽約', status:'done', progress:{done:true,tasks:0,watch:0,target:false}, sameIdOnPage:'new3', rec:'merge', recWhy:'sameId', targets:[{id:'new3',title:'工房租約簽訂'}], recTarget:'new3' },
  { key:'as:old3', kind:'assumption', title:'客戶願意預訂咖啡豆', status:'said', progress:{grade:'said',history:1}, sameIdOnPage:'', rec:'archive', recWhy:'hasProgress', targets:[], recTarget:'' },
  { key:'as:old4', kind:'assumption', title:'訂戶願意自取', status:'guess', progress:{grade:'guess',history:0}, sameIdOnPage:'', rec:'archive', recWhy:'noProgress', targets:[], recTarget:'' },
  { key:'ms:old5', kind:'milestone', title:'首月訂戶', status:'not_started', progress:{done:false,tasks:0,watch:0,target:false}, sameIdOnPage:'', rec:'merge', recWhy:'sameName', targets:[{id:'new5',title:'首月訂戶招募'}], recTarget:'new5' }
];
let mode = 'merge', version = 1, fail = false, submitted = null, confirmed = false, snapshotData = false, applyFailure = false, badTarget = false, similarCase = false, statusDelay = 0, g6Case = null;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const json = (value, status=200) => { res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(value)); };
  if (u.pathname === '/company-page.js') {
    const p = structuredClone(page); p.page.revision = mode === 'merge' ? 2 : 1;
    if (g6Case !== null) p.glance.rows.push({id:'r52-g6',plan:'G6',label:'已有人負責的事',kind:'text',value:g6Case,origin:'ai'});
    if (mode === 'merge') p.merge = { items: structuredClone(items), auto: { matched:[{kind:'milestone',title:'包裝設計完成',progress:{done:true,tasks:0,watch:1,target:false}}], archive:[{kind:'assumption',title:'免費派樣安排'},{kind:'milestone',title:'舊式包裝試產'}] } };
    if (similarCase && p.merge) { Object.assign(p.merge.items[0], {rec:'merge', recWhy:'', recTarget:'new1'}); Object.assign(p.merge.items[2], {targets:[{id:'as-new1',title:'試飲回覆率達三成'}], recTarget:'as-new1'}); }
    if (version !== 1) p.merge.items[0].recWhy = 'sameName';
    if (badTarget && p.merge) p.merge.items[4].recTarget = 'missing';
    res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}); return res.end('window.STARTUP_OS_PAGE = ' + JSON.stringify(p));
  }
  if (u.pathname === '/api/status') {
    const status = { ok:true, instance:'test', company:{ready:true,confirmed: snapshotData === 'companyLegacy' ? {merge:{'ms:old1':{choice:'archive'}}} : confirmed,confirmedSnapshot:snapshotData ? {pageId:page.page.id,revision:mode === 'merge' ? 2 : 1,values:{},order:[],kinds:{},digest:'unknown',...(snapshotData === 'legacy' || snapshotData === 'correct' ? {confirmed:{merge:{'ms:old1':{choice:'archive'}}}} : {}),...(snapshotData === 'correct' ? {merge:{'ms:old1':{choice:'keep'},'ms:old2':{choice:'merge',into:'new3'}}} : {})} : undefined}, ai:{ready:true}, pending:[], runs:applyFailure ? [{kind:'proofread',state:'failed',replyFiles:['test.md'],steps:[{key:'applied',state:'failed'}],error:'套用失敗'}] : [], openAsks:0 };
    if (statusDelay) { setTimeout(() => { if (!res.destroyed) json(status); }, statusDelay); return; }
    return json(status);
  }
  if (u.pathname === '/api/submit') { let body=''; req.on('data', c => body += c); req.on('end', () => { submitted=JSON.parse(body); if (fail) return json({ok:false,code:'invalid',message:'伺服器拒絕測試'}, 400); json({ok:true,file:'test.md',receivedAt:'2026-11-13T10:00:00'}); }); return; }
  if (u.pathname.startsWith('/api/')) return json({ok:true});
  const file = path.resolve(proto, '.' + decodeURIComponent(u.pathname));
  if (!file.startsWith(path.resolve(proto) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript; charset=utf-8' : file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream'); fs.createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(Number(portArg), '127.0.0.1', resolve));
const port = server.address().port, base = 'http://127.0.0.1:' + port;
let chrome;
try {
  chrome = await openChrome(chromePath, path.join(out, 'profile'), port + 1);
  const ev = chrome.ev;
  const shotWidth = process.env.CZ_SHOT_DIR && [390, 1440].includes(Number(process.env.CZ_SHOT_W)) ? Number(process.env.CZ_SHOT_W) : undefined;
  async function maybeShot(name, full = true) {
    if (!process.env.CZ_SHOT_DIR) return;
    let timer, cancelled = false;
    try {
      await Promise.race([(async () => {
        await sleep(400);
        if (cancelled) return;
        if (full) await ev(`(()=>{const s=document.createElement('style');s.id='s7b-shot-bars';s.textContent='#cbar, .pbar, #jr-journey .jr-bar { position: static !important; }';document.head.append(s)})()`);
        try {
          const size = await ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
          if (cancelled) return;
          const opts = { format:'png', ...(full ? {captureBeyondViewport:true, clip:{x:0,y:0,width:size.width,height:size.height,scale:1}} : {}) };
          const image = await chrome.send('Page.captureScreenshot', opts);
          if (cancelled) return;
          fs.mkdirSync(process.env.CZ_SHOT_DIR, {recursive:true});
          fs.writeFileSync(path.join(process.env.CZ_SHOT_DIR, name+'-'+size.width+'.png'), Buffer.from(image.data,'base64'));
        } finally { if (full) await ev(`document.querySelector('#s7b-shot-bars')?.remove()`); }
      })(), new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('timeout')), 20000); })]);
    } catch { cancelled = true; console.log('SHOT FAILED '+name); } finally { clearTimeout(timer); }
  }

  const check = (name, yes) => { console.log((yes ? 'PASS ' : 'FAIL ') + name); if (!yes) process.exitCode = 1; };
  const go = async () => { await chrome.go('about:blank'); await chrome.go(base + '/proofread.html', shotWidth); for (let i=0;i<50;i++) { if (await ev("!!document.querySelector('#go-main:not([disabled])')")) return; await sleep(100); } throw new Error('校對頁未載入'); };
  mode='first';
  for (const [raw, shown] of [['依團隊名單','依團隊成員資料'],['創辦人負責試飲','創辦人負責試飲']]) {
    g6Case=raw; await go();
    check('G6 摘要顯示：'+raw, await ev(`(()=>{const lines=[...document.querySelectorAll('.pv .rs-line')]; const prefix=window.SOS_NAMES.field.G6+'：'; const matches=lines.filter(x=>x.textContent.startsWith(prefix)); return matches.length===1 && matches[0].textContent.slice(prefix.length)===${JSON.stringify(shown)} && (${JSON.stringify(raw)} === ${JSON.stringify(shown)} || !lines.some(x=>x.textContent.includes(${JSON.stringify(raw)})))})()`));
    await ev("document.querySelector('#rest-toggle').click()");
    let rowReady = false;
    for (let i=0;i<50;i++) { if (await ev("!!document.querySelector('[data-row=\"r52-g6\"] .ed-val')")) { rowReady = true; break; } await sleep(100); }
    if (!rowReady) throw new Error('G6 逐行內容未出現');
    check('G6 逐行顯示：'+raw, await ev(`document.querySelector('[data-row=\"r52-g6\"] .ed-val')?.textContent.includes(${JSON.stringify(shown)})`));
    await ev(`document.querySelector('[data-row=\"r52-g6\"] .ed-val').click()`);
    check('G6 編輯欄保留原值：'+raw, await ev(`document.querySelector('[data-row=\"r52-g6\"] textarea')?.value === ${JSON.stringify(raw)}`));
    await ev('localStorage.clear()');
  }
  g6Case=null; await go();
  check('首次開局沒有舊內容', await ev("!document.querySelector('#f06-merge') && !document.querySelector('#f06-auto') && !!document.querySelector('.decide > .dq')"));
  mode='merge'; statusDelay=4000; await chrome.go('about:blank'); await chrome.go(base + '/proofread.html', shotWidth);
  check('讀取狀態期間沒有三選卡且不能提前確認', await ev("!document.querySelector('#f06-merge') && !!document.querySelector('#go-main[disabled]')"));
  statusDelay=0; await sleep(2600);
  check('狀態讀取後顯示三選卡', await ev("!!document.querySelector('#f06-card-0') && !!document.querySelector('#go-main:not([disabled])')"));
  check('大卡按夾具計算舊內容數目及顯示分組提示', await ev(`document.querySelector('.hero').textContent.includes('其中 ${items.length} 件是舊概覽有、新概覽沒有寫到的內容。') && document.querySelector('.hero .eyebrow').textContent.includes('已按新方向重新擬好') && document.querySelector('.dq-top').textContent.includes('每次顯示 3 件')`));
  await maybeShot('01-f06-overview-merge-merge');
  await ev("document.querySelector('#f06-card-1 [data-choice=keep]').click(); document.querySelector('#go-main').click()");
  check('確認標題、版數及按鈕', await ev("document.querySelector('.m-head .eyebrow').textContent==='公司概覽 · 第 2 版' && document.querySelector('#mt').textContent==='確認新的公司概覽' && document.querySelector('#do-confirm').textContent==='確認並開始'"));
  check('新概覽列出路線及保留的已完成里程碑', await ev("(()=>{const t=document.querySelector('#f06-new-overview').textContent; return t.includes('新的公司概覽') && t.includes('路線') && t.includes('工房簽約（已完成）')})()"));
  check('自行選擇不標建議，代填建議有標記', await ev("(()=>{const t=document.querySelector('#f06-confirm').textContent; return t.includes('工房簽約：保留') && !t.includes('工房簽約：保留（Zero 建議）') && t.includes('首批試飲訂單：保留（Zero 建議）')})()"));
  await ev("document.querySelector('#modal-root .m-foot button').click(); localStorage.clear()"); await go();
  similarCase=true; await go();
  check('里程碑及假設的相近項目各用相應字句', await ev("document.querySelector('#f06-card-0').textContent.includes('新概覽有一個相近的「社區試飲活動」。') && document.querySelector('#f06-card-2').textContent.includes('新概覽有一條相近的假設「試飲回覆率達三成」。')"));
  check('畫面沒有佔位符號', await ev("!/[〈〉]/.test(document.body.innerText)"));
  await ev("document.querySelector('#f06-card-0 select').value='new2'; document.querySelector('#f06-card-0 select').dispatchEvent(new Event('change')); document.querySelector('#f06-card-1 [data-choice=keep]').click()");
  check('改選目標及重畫後相近項目不變', await ev("document.querySelector('#f06-card-0 select').value==='new2' && document.querySelector('#f06-card-0').textContent.includes('新概覽有一個相近的「社區試飲活動」。')"));
  similarCase=false; await ev("localStorage.clear()"); await go();
  check('沒有建議目標的卡不顯示相近項目', await ev("!document.querySelector('#f06-card-2').textContent.includes('新概覽有一條相近的假設')"));
  check('每次三件且舊內容先出，建議沒有預選', await ev("document.querySelectorAll('#f06-merge .dq').length===3 && !document.querySelector('.decide > .dq') && !document.querySelector('#f06-merge [aria-pressed=true]')"));
  check('自動處理兩組逐項列出', await ev("document.querySelector('#f06-auto').textContent.includes('包裝設計完成') && document.querySelector('#f06-auto').textContent.includes('免費派樣安排')"));
  check('相同編號合成一題並固定目標', await ev("document.querySelector('#f06-card-1').textContent.includes('是不是同一個') && document.querySelector('#f06-card-1').textContent.includes('工房租約簽訂') && !document.querySelector('#f06-card-1 select')"));
  check('結構進度和原因顯示中文', await ev("(()=>{const t=document.body.innerText; return t.includes('名下工作 2 項') && t.includes('留意數字 1 個') && t.includes('改過目標日') && !['[object Object]','hasProgress','sameId','sameName','noProgress'].some(v=>t.includes(v))})()"));
  check('假設進度顯示證據級和歷史', await ev("document.querySelector('#f06-card-2').textContent.includes('口頭表示') && document.querySelector('#f06-card-2').textContent.includes('歷史 1 筆')"));
  check('已完成不重複且固定建議目標顯示相近項目', await ev("(()=>{const c=document.querySelector('#f06-card-1'); return (c.querySelector('.p-judge').textContent.match(/已完成/g)||[]).length===1 && c.textContent.includes('新概覽有一個相近的「工房租約簽訂」。')})()"));
  check('有進度的歸檔選項沒有建議標記', await ev("!document.querySelector('#f06-card-2 [data-choice=archive] .badge-ai')"));
  check('預設建議目標', await ev("document.querySelector('#f06-card-0 select').value==='new1'"));
  await ev("document.querySelector('#f06-card-0 select').value='new2'; document.querySelector('#f06-card-0 select').dispatchEvent(new Event('change')); document.querySelector('#f06-card-1 [data-choice=keep]').click()");
  check('未選併入的目標跨重畫保留', await ev("document.querySelector('#f06-card-0 select').value==='new2'"));
  await ev("document.querySelector('#f06-card-0 select').value='new2'; document.querySelector('#f06-card-0 select').dispatchEvent(new Event('change')); document.querySelector('#f06-card-0 [data-choice=merge]').click()");
  await go();
  check('同一頁草稿恢復', await ev("document.querySelector('#f06-card-0 [data-choice=merge]').getAttribute('aria-pressed')==='true'"));
  version=2; await go();
  check('頁面內容變更不錯套舊答案', await ev("document.querySelector('#f06-card-0 [data-choice=merge]').getAttribute('aria-pressed')==='false'"));
  version=1; await go();
  await ev("document.querySelector('#f06-card-1 [data-choice=merge]').click(); document.querySelector('#f06-card-2 [data-choice=archive]').click()");
  check('答完第一組出下一組而非原有問題', await ev("!!document.querySelector('#f06-card-3') && !document.querySelector('.decide > .dq')"));
  check('無進度假設副題不重複', await ev("document.querySelector('#f06-card-3 .p-judge').textContent === '假設'"));
  check('沒有併入目標時選項不可用並淡化，有目標時仍可用', await ev("(()=>{const disabled=document.querySelector('#f06-card-3 [data-choice=merge]'), enabled=document.querySelector('#f06-card-4 [data-choice=merge]'); return disabled.disabled && Number(getComputedStyle(disabled).opacity) < 1 && !enabled.disabled && Number(getComputedStyle(enabled).opacity) === 1})()"));
  if (process.env.CZ_SHOT_DIR) {
    const draft = await ev(`JSON.stringify(Object.entries(localStorage))`);
    try {
      await ev(`localStorage.clear()`); await go();
      await ev(`document.querySelector('#go-main').click(); document.querySelector('#modal-root .m-foot button').click()`);
      await ev(`document.querySelector('#f06-merge .f06-summary button').click()`);
      await ev(`(()=>{const b=[...document.querySelectorAll('#f06-merge > button')].find(x=>x.textContent.trim()===window.SOS_NAMES.ui.f06NextGroup);if(!b)throw new Error('找不到下一組');b.click()})()`);
      if (!await ev(`document.querySelector('#f06-merge .f06-summary')?.textContent.includes('（Zero 建議）') && !!document.querySelector('#f06-card-3')`)) throw new Error('未到建議摘要及下一組');
      await maybeShot('01-f06-overview-merge-next');
    } catch { console.log('SHOT FAILED 01-f06-overview-merge-next: suggested summary unavailable'); }
    finally { await ev(`(()=>{localStorage.clear();for(const [k,v] of JSON.parse(${JSON.stringify(draft)}))localStorage.setItem(k,v)})()`); await go(); }
  }
  check('第二組顯示已答摘要及同名題的三個問法', await ev("(()=>{const e=document.querySelector('#f06-card-4'); return document.querySelector('#f06-merge .f06-summary').textContent.includes('首批試飲訂單') && e.textContent.includes('是不是同一個') && e.querySelector('[data-choice=merge]').textContent.includes('是同一個，進度照舊') && e.querySelector('[data-choice=keep]').textContent.includes('不是同一個：保留') && e.querySelector('[data-choice=archive]').textContent.includes('不是同一個：歸檔')})()"));
  check('第二組沒有代碼且無進度歸檔有建議標記', await ev("(()=>{const t=document.querySelector('#f06-merge').innerText; return !['[object Object]','hasProgress','sameId','sameName','noProgress'].some(v=>t.includes(v)) && !!document.querySelector('#f06-card-3 [data-choice=archive] .badge-ai')})()"));
  await ev("document.querySelector('#f06-card-3 [data-choice=keep]').click(); document.querySelector('#f06-card-4 [data-choice=merge]').click()");
  check('答完舊內容後才出原有問題', await ev("!!document.querySelector('.decide > .dq') && !!document.querySelector('#f06-merge .f06-summary')"));
  await ev("document.querySelector('#go-main').click()");
  check('確認列出目標、處理數目及正確後果', await ev("(()=>{const t=document.querySelector('#f06-confirm').textContent; return t.includes('每月烘焙訂閱') && t.includes('工房租約簽訂') && t.includes('保留 1 項、併入 3 項、歸檔 3 項') && t.includes('保留的假設：') && !t.includes('保留的里程碑：') && t.includes('併入的里程碑：') && !t.includes('併入的假設：') && t.includes('歸檔的里程碑：') && t.includes('歸檔的假設：') && t.includes('下一個對外動作') && t.includes('免費派樣安排')})()"));
  if (process.env.CZ_SHOT_DIR) {
    const viewport = await ev(`({width:innerWidth,height:innerHeight,scrollTop:document.querySelector('#modal-root .m-body').scrollTop})`);
    const draft = await ev(`JSON.stringify(Object.entries(localStorage))`);
    try {
      await ev(`document.querySelector('#modal-root .m-foot button').click(); localStorage.clear()`);
      await go();
      await ev(`document.querySelector('#go-main').click()`);
      if (viewport.width === 1440) await chrome.send('Emulation.setDeviceMetricsOverride', {width:1440,height:1400,deviceScaleFactor:1,mobile:false});
      await ev(`document.querySelector('#modal-root .m-body').scrollTop=0`);
      const visible = await ev(`(()=>{const body=document.querySelector('#modal-root .m-body'),list=document.querySelector('#f06-confirm ul'),marker=[...list.querySelectorAll('li')].find(e=>e.textContent.includes('（Zero 建議）')),heading=document.querySelector('#f06-new-overview h4');const b=body.getBoundingClientRect();const inside=e=>{const r=e.getBoundingClientRect();return r.top>=b.top&&r.bottom<=b.bottom};return inside(list)&&!!marker&&inside(marker)&&(innerWidth!==1440||inside(heading))})()`);
      if (!visible) throw new Error('確認清單或公司概覽標題未完全入鏡');
      await maybeShot('01-f06-overview-merge-confirm', false);
    } catch (e) { console.log('SHOT FAILED 01-f06-overview-merge-confirm: ' + e.message); }
    finally {
      if (viewport.width === 1440) await chrome.send('Emulation.setDeviceMetricsOverride', {width:viewport.width,height:viewport.height,deviceScaleFactor:1,mobile:false});
      await ev(`(()=>{localStorage.clear();for(const [k,v] of JSON.parse(${JSON.stringify(draft)}))localStorage.setItem(k,v)})()`);
      await go();
      await ev(`document.querySelector('#go-main').click()`);
      await ev(`document.querySelector('#modal-root .m-body').scrollTop=${viewport.scrollTop}`);
    }
  }
  check('人讀回覆列出自選處理且沒有聲稱全部採用建議', await ev("(()=>{const t=document.querySelector('#modal-root pre.file').textContent; return t.includes('客戶願意預訂咖啡豆：歸檔') && !t.includes('全部採用 Zero 建議')})()"));
  check('確認摘要及回覆人讀部分沒有代碼或物件字串', await ev("(()=>{const t=document.querySelector('#f06-confirm').innerText + document.querySelector('#modal-root pre.file').textContent.split('```json')[0]; return !['[object Object]','hasProgress','sameId','sameName','noProgress'].some(v=>t.includes(v))})()"));
  fail=true; await ev("document.querySelector('#do-confirm').click()"); await sleep(500);
  check('失敗顯示伺服器字句且不假裝成功', await ev("document.querySelector('#send-err')?.textContent.includes('伺服器拒絕測試') && !!document.querySelector('#do-confirm')"));
  const machine = JSON.parse(submitted.text.match(/```json\n([\s\S]*?)\n```/)[1]);
  check('送出全部項目、固定目標及明確歸檔', machine.merge['ms:old1'].into==='new2' && machine.merge['ms:old2'].into==='new3' && machine.merge['as:old3'].choice==='archive' && Object.keys(machine.merge).length===5 && machine.merge['ms:old5'].into==='new5');
  await ev("document.querySelector('#modal-root .m-foot button').click(); localStorage.clear()");
  await go(); await ev("document.querySelector('#go-main').click()");
  check('異常歸檔建議一按帶過改保留並說明', await ev("document.querySelector('#f06-confirm').textContent.includes('有進度，建議歸檔已改為保留')"));
  check('代填前的未答舊內容計入數目', await ev("document.querySelector('.m-rest').textContent.includes('未作答的 8 條按 Zero 建議')"));
  check('防線改保留不標成 Zero 建議，普通代填則有標記', await ev("(()=>{const t=document.querySelector('#f06-confirm').textContent; return t.includes('客戶願意預訂咖啡豆：保留') && !t.includes('客戶願意預訂咖啡豆：保留（Zero 建議）') && t.includes('訂戶願意自取：歸檔（Zero 建議）')})()"));
  await ev("document.querySelector('#modal-root .m-foot button').click()");
  check('代填後返回立即顯示已答摘要及建議', await ev("document.querySelector('#f06-merge .f06-summary').textContent.includes('首批試飲訂單：保留（Zero 建議）')"));
  await ev("document.querySelector('#f06-merge .f06-summary button').click()");
  check('展開後卡片即時顯示已答，選項只標星號', await ev("(()=>{const c=document.querySelector('#f06-card-0'); return c.classList.contains('done') && c.querySelector('[data-choice=keep]').getAttribute('aria-pressed')==='true' && c.querySelector('[data-choice=keep]').textContent.includes('★ Zero 建議') && !c.textContent.includes('（Zero 建議）')})()"));
  await ev("document.querySelector('#f06-card-0 select').value='new2'; document.querySelector('#f06-card-0 select').dispatchEvent(new Event('change')); document.querySelector('#f06-card-0 [data-choice=merge]').click()");
  check('修改已答卡後整組保持展開', await ev("!!document.querySelector('#f06-card-0') && document.querySelector('#f06-card-0 [data-choice=merge]').getAttribute('aria-pressed')==='true'"));
  await ev("document.querySelector('#go-main').click()");
  check('修改其他項後有進度防線紀錄仍在', await ev("document.querySelector('#f06-confirm').textContent.includes('客戶願意預訂咖啡豆') && document.querySelector('#f06-confirm').textContent.includes('有進度，建議歸檔已改為保留')"));
  fail=false; applyFailure=true; submitted=null; await ev("document.querySelector('#do-confirm').click()"); await sleep(500);
  const safe = JSON.parse(submitted.text.match(/```json\n([\s\S]*?)\n```/)[1]);
  check('一按帶過送出完整安全建議', safe.merge['as:old3'].choice==='keep' && safe.merge['as:old4'].choice==='archive' && safe.merge['ms:old1'].choice==='merge' && safe.merge['ms:old1'].into==='new2' && Object.keys(safe.merge).length===5);
  for (let i=0;i<50;i++) { if (await ev("Object.keys(localStorage).some(k=>k.startsWith('sos-proofread:') && JSON.parse(localStorage.getItem(k)).confirmed?.unapplied)")) break; await sleep(100); }
  check('套用失敗已記錄', await ev("Object.keys(localStorage).some(k=>k.startsWith('sos-proofread:') && JSON.parse(localStorage.getItem(k)).confirmed?.unapplied)"));
  await go();
  check('套用失敗後重新載入保留答案並顯示舊內容', await ev("document.querySelector('#f06-merge .f06-summary')?.textContent.includes('首批試飲訂單：併入「每月烘焙訂閱」') && !document.querySelector('#f06-confirmed')"));
  await ev("document.querySelector('#f06-merge .f06-summary button').click()");
  check('重新載入後三選卡恢復選擇', await ev("document.querySelector('#f06-card-0 [data-choice=merge]')?.getAttribute('aria-pressed')==='true' && document.querySelector('#f06-card-0 select').value==='new2'"));
  applyFailure=false; submitted=null; await ev("document.querySelector('#go-main').click(); document.querySelector('#do-confirm').click()"); await sleep(500);
  const retry = JSON.parse(submitted.text.match(/```json\n([\s\S]*?)\n```/)[1]);
  check('套用失敗後再送保留選擇並帶 merge', retry.merge['ms:old1'].choice==='merge' && retry.merge['ms:old1'].into==='new2' && Object.keys(retry.merge).length===5);
  confirmed=true; await go();
  for (let i=0;i<50;i++) { if (await ev("!!document.querySelector('#f06-confirmed')")) break; await sleep(100); }
  check('已確認不顯示三選卡及自動處理，顯示確認字句', await ev("!!document.querySelector('#f06-confirmed') && document.querySelector('#f06-confirmed').textContent.includes('這次重新擬定已確認') && !document.querySelector('#f06-merge') && !document.querySelector('#f06-auto')"));
  check('已確認後舊內容答案不計入清除修改', await ev("![...document.querySelectorAll('footer button')].some(e=>e.textContent.includes('清除我的修改'))"));
  snapshotData='legacy'; await go();
  check('只有快照內舊 confirmed.merge 路徑時不顯示摘要', await ev("!!document.querySelector('#f06-confirmed') && !document.querySelector('#f06-confirmed ul')"));
  snapshotData='companyLegacy'; await go();
  check('只有 company.confirmed.merge 路徑時不顯示摘要', await ev("!!document.querySelector('#f06-confirmed') && !document.querySelector('#f06-confirmed ul')"));
  snapshotData='correct'; await go();
  for (let i=0;i<50;i++) { if (await ev("document.querySelector('#f06-confirmed')?.textContent.includes('首批試飲訂單：保留')")) break; await sleep(100); }
  check('只按 confirmedSnapshot.merge 顯示唯讀摘要及已換算目標', await ev("(()=>{const t=document.querySelector('#f06-confirmed')?.textContent || ''; return t.includes('首批試飲訂單：保留') && !t.includes('首批試飲訂單：歸檔') && t.includes('工房簽約：併入「工房租約簽訂」') && !document.querySelector('#f06-merge')})()"));
  await ev("document.querySelector('#go-main').click()"); submitted=null; await ev("document.querySelector('#do-confirm').click()"); await sleep(500);
  const again = JSON.parse(submitted.text.match(/```json\n([\s\S]*?)\n```/)[1]);
  check('已確認後再送不含舊內容答案', !Object.hasOwn(again, 'merge'));
  confirmed=false; snapshotData=false; badTarget=true; await ev("localStorage.clear()"); await go();
  await ev("document.querySelector('#go-main').click()");
  await ev("document.querySelector('#modal-root .m-foot button').click()");
  await ev("document.querySelector('#f06-merge .f06-summary button').click(); [...document.querySelectorAll('#f06-merge button')].find(b=>b.textContent==='下一組').click()");
  check('找不到建議目標不顯示相近項目', await ev("!!document.querySelector('#f06-card-4') && !document.querySelector('#f06-card-4').textContent.includes('新概覽有一個相近的')"));
  await ev("document.querySelector('#go-main').click()");
  check('併入目標失效改保留不標成建議', await ev("(()=>{const t=document.querySelector('#f06-confirm').textContent; return t.includes('首月訂戶：保留') && !t.includes('首月訂戶：保留（Zero 建議）') && t.includes('建議併入的目標無法使用')})()"));
  check('頁面沒有未捕捉錯誤', chrome.errors.length===0);
} finally { if (chrome) chrome.close(); await new Promise(resolve => server.close(resolve)); }
