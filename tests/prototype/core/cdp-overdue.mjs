// F09 第七節介面：模擬回應及瀏覽器驗收，交主線執行。
// 用法：node cdp-overdue.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter（不使用）> <埠號>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { freshTestOut } from '../lib/out-guard.mjs';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
const [CHROME, OUT, PROTO, , PORT] = process.argv.slice(2);
freshTestOut(OUT); fs.mkdirSync(OUT, { recursive:true });
const base = {action:'致電工房丙確認加供 10 公斤的報價',date:'2026-11-06',station:'m1',actorIds:['p1']};
const options = [{text:'已經做了',hint:'再選擇結果。',apply:{op:'followUpDone'},needs:['result']},{text:'未做，改期',hint:'改期後會在新日子再提醒你。',apply:{op:'followUpMove'},needs:['date']},{text:'不會做了',hint:'這項跟進標為已取消，紀錄保留。',apply:{op:'followUpDrop'}}];
const staleMisc = [
  {id:'mi-many-1',text:'試飲裝的包裝紙要不要改用再造紙，也請比較不同供應商的最低訂購數量。',inputId:'in-x'},
  {id:'mi-many-2',text:'月月鮮烘的週末試食活動可以邀請附近街坊參加。'},
  {id:'mi-many-3',text:'下次與工房討論時，確認麵包保鮮袋是否可以減少用膠。'}
];
let submitted = null;
const server = http.createServer((req,res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const json = data => { res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); };
  if (u.pathname === '/api/status') return json({ok:true,company:{ready:true,confirmed:true},today:'2026-11-13',helpInFlight:[],runs:[],pending:[]});
  if (u.pathname === '/api/ask') {
    const id=u.searchParams.get('id'), clue=id.startsWith('clue'), optional=id.startsWith('optional'), none=id.startsWith('none');
    if (id==='f7-stale-misc') return json({ok:true,hash:'fixture-f7',answers:{},pack:{id,title:'每週訪問',askedAt:'2026-11-13',type:'interview',rhythm:{kind:'interview'},questions:[{id:'f7',kind:'text',ask:'有 4 項其他雜項超過 14 日未處理：「試飲裝的包裝紙要不要改用再造紙…」、「月月鮮烘的週末試食活動可以邀請…」、「下次與工房討論時，確認麵包保鮮…」。可逐項重新交給 Zero。',misc:staleMisc}]}});
    const overdue = {...base}; if (none || id==='deal-only') delete overdue.station; if (none || id==='milestone-only') overdue.actorIds=[];
    if (clue) overdue.clue={text:'公司紀錄顯示對方答應。',quote:'對方已答應',inputId:'in-1',suggest:{option:'done',result:'agreed'}};
    if (id==='clue-text') overdue.clue={text:'只有線索，尚無建議。'};
    if (id==='clue-move') overdue.clue={text:'建議改期',quote:'另約',suggest:{option:'move'}};
    if (id==='clue-drop') overdue.clue={text:'建議取消',quote:'不用跟進',suggest:{option:'drop'}};
    if (id==='invalid') overdue.date='2026-02-30';
    const legacy = id==='legacy' || id==='weekly';
    return json({ok:true,hash:'fixture',answers:{},refs:{milestones:{m1:{name:'工房簽約'}},actors:{p1:{name:'工房丙簽約'}}},pack:{id,title:'每週訪問',askedAt:'2026-11-13',questions:[{id:'q1',ask:legacy||id==='invalid'?'原問題':'「致電工房丙確認加供 10 公斤的報價」有沒有做？結果如何？',judge:'這項跟進的日子已過，而且與現行里程碑及正在商討的工房丙簽約有關，所以改為問結果，不再問是否加入日程。',kind:'choice',value:'',options:legacy?[{text:'甲'},{text:'乙'}]:options,...(optional ? {} : {effect:'now'}),...(legacy ? (id==='weekly'?{overdue:{milestoneId:'m1'}}:{}) : {overdueFollowUp:overdue})}]}});
  }
  if (u.pathname === '/api/asks') return json({packs:[]});
  if (u.pathname === '/api/submit') { let data=''; req.on('data',c=>data+=c); return req.on('end',()=>{submitted=JSON.parse(data);json({ok:true,file:'test.md',receivedAt:'2026-11-13T11:00:00'});}); }
  if (u.pathname.startsWith('/api/')) return json({ok:true});
  const target=path.resolve(PROTO,'.'+decodeURIComponent(u.pathname));
  if (!target.startsWith(path.resolve(PROTO)+path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',target.endsWith('.js')?'text/javascript':target.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream'); fs.createReadStream(target).pipe(res);
});
await new Promise(resolve=>server.listen(Number(PORT),'127.0.0.1',resolve));
let chrome; const results=[];
const check=(name,pass,detail='')=>results.push({name,pass:!!pass,detail});
try {
  chrome=await openChrome(CHROME,path.join(OUT,'profile'),Number(PORT)+1);
  const shotWidth = process.env.CZ_SHOT_DIR && [390, 1440].includes(Number(process.env.CZ_SHOT_W)) ? Number(process.env.CZ_SHOT_W) : undefined;
  async function maybeShot(name, full = true) {
    if (!process.env.CZ_SHOT_DIR) return;
    let timer, cancelled = false;
    try {
      await Promise.race([(async () => {
        await sleep(400);
        for (let i = 0; i < 50 && await chrome.ev(`!!document.querySelector('#toast') && document.querySelector('#toast').checkVisibility()`); i++) await sleep(100);
        if (cancelled) return;
        await chrome.ev(`(()=>{const t=document.querySelector('#toast');if(t && t.checkVisibility()) t.hidden=true})()`);
        if (cancelled) return;
        if (full) await chrome.ev(`(()=>{const s=document.createElement('style');s.id='cz-shot-static-bars';s.textContent='#cbar,#pbar,#jr-journey .jr-bar{position:static!important}';document.head.appendChild(s)})()`);
        const size = await chrome.ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
        if (cancelled) return;
        const opts = { format:'png', ...(full ? {captureBeyondViewport:true, clip:{x:0,y:0,width:size.width,height:size.height,scale:1}} : {}) };
        const image = await chrome.send('Page.captureScreenshot', opts);
        if (cancelled) return;
        fs.mkdirSync(process.env.CZ_SHOT_DIR, {recursive:true});
        fs.writeFileSync(path.join(process.env.CZ_SHOT_DIR, name+'-'+size.width+'.png'), Buffer.from(image.data,'base64'));
      })(), new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('timeout')), 20000); })]);
    } catch { cancelled = true; console.log('SHOT FAILED '+name); } finally {
      clearTimeout(timer);
      if (full) { try { await chrome.ev(`document.querySelector('#cz-shot-static-bars')?.remove()`); } catch { console.log('SHOT FAILED restoring bars '+name); } }
    }
  }

  const ev=x=>chrome.ev(x), click=async sel=>{if (!await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) throw Error('缺少 '+sel); await ev(`document.querySelector(${JSON.stringify(sel)}).click()`); await sleep(150);};
  async function go(id,width=1440) { submitted=null; await chrome.go(`http://127.0.0.1:${PORT}/ask.html#/ask/${id}`,shotWidth || width); for(let i=0;i<50;i++){if(await ev("!!document.querySelector('#q-q1')"))return;await sleep(100);} throw Error('題卡未載入 '+id); }
  async function send(expectedDate) { await click('#go-main'); if(expectedDate) check('確認視窗顯示完整改期日期',await ev(`document.querySelector('.modal').innerText.includes(${JSON.stringify(expectedDate)})`)); await click('#do-confirm'); for(let i=0;i<50&&!submitted;i++) await sleep(100); const m=submitted?.text?.match(/```json\n([\s\S]*?)\n```/); if(!m) throw Error('缺少送出內容'); return JSON.parse(m[1]).answers[0]; }
  await go('ask');
  check('問句、日期與星期、關聯及三個小字',await ev(`(()=>{let c=document.querySelector('#q-q1'),t=c.innerText;return t.includes('「致電工房丙確認加供 10 公斤的報價」有沒有做？結果如何？') && ['2026 年 11 月 6 日（星期五）','已過 7 日','里程碑「工房簽約」','進行中：工房丙簽約','再選擇結果。','改期後會在新日子再提醒你。','這項跟進標為已取消，紀錄保留。','公司紀錄沒有這項跟進的結果。'].every(x=>t.includes(x)) && c.querySelectorAll('[data-f09-choice]').length===3 && !c.querySelector('[aria-pressed="true"]')})()`));
  await maybeShot('14-f09-overdue-followup-ask');
  await click('[data-f09-choice="done"]');
  check('選已做未選結果仍未答',await ev(`document.querySelector('#q-q1 .qn')?.textContent==='未答' && document.querySelectorAll('[data-f09-result]').length===3`));
  if (process.env.CZ_SHOT_DIR) {
    await click('[data-f09-result="agreed"]');
    await maybeShot('14-f09-overdue-followup-done');
    await click('[data-f09-choice="move"]'); await click('[data-f09-choice="done"]');
  }
  await click('#go-main'); check('結果未選擋下',await ev(`!document.querySelector('.modal') && document.querySelector('#go-main').disabled && document.querySelector('#r49-why')?.textContent===window.SOS_NAMES.t('r49NowOne',{q:'「致電工房丙確認加供 10 公斤的報價」有沒有做？結果如何？'.slice(0,24)+'…'})`));
  await click('[data-f09-result="declined"]'); check('選結果即已答',await ev(`document.querySelector('#q-q1 .qdone')?.textContent==='已答'`));
  check('R19 補充框在結果小區內、顯示完整且有例子',await ev(`(()=>{const c=document.querySelector('#q-q1'),n=c.querySelector('[data-f09-note]'),box=n?.closest('.f09-sub'),area=c.querySelector('[data-f09-result]')?.closest('.f09-sub');return !!box && !!area && area!==box && area.contains(box) && getComputedStyle(box).display!=='inline' && box.getBoundingClientRect().right<=c.getBoundingClientRect().right+1 && n.placeholder==='例如：陳師傅答應每月加供 10 公斤，報價每公斤 HK$165。'})()`));
  await ev(`(()=>{const n=document.querySelector('[data-f09-note]');n.value='字'.repeat(210);n.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  check('補充最多 200 字',await ev(`document.querySelector('[data-f09-note]').maxLength===200`));
  let a=await send(); check('送出 done 與 result 和 note',!('choice' in a)&&a.result==='declined'&&!('date' in a)&&a.value==='已經做了'&&a.note.length===200,a);
  await go('move'); await click('[data-f09-choice="move"]'); await maybeShot('14-f09-overdue-followup-move'); await click('#go-main');
  check('未填日期時擋下',await ev(`!document.querySelector('.modal') && document.querySelector('#q-q1 .qn')?.textContent==='未答' && document.querySelector('#go-main').disabled && document.querySelector('#r49-why')?.textContent===window.SOS_NAMES.t('r49NowOne',{q:'「致電工房丙確認加供 10 公斤的報價」有沒有做？結果如何？'.slice(0,24)+'…'})`));
  await ev(`(()=>{let d=document.querySelector('[data-f09-date]');d.value='2099-11-20';d.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  check('輸入日期不會自動確認且最低日期為今日',await ev(`document.querySelector('#q-q1 .qn') && document.querySelector('[data-f09-date]').min==='2026-11-13'`));
  await ev(`(()=>{document.querySelector('[data-f09-date]').value='2026-11-12'})()`); await click('[data-f09-use-date]');
  check('過去日期不可確認',await ev(`document.querySelector('#q-q1 .qn') && !document.querySelector('#q-q1 .qdone')`));
  await ev(`(()=>{document.querySelector('[data-f09-date]').value='2099-11-20'})()`);
  await click('[data-f09-use-date]'); await click('[data-f09-choice="move"]');
  check('確認日期後已答，重按保留日期',await ev(`document.querySelector('#q-q1 .qdone')?.textContent==='已答' && document.querySelector('[data-f09-date]').value==='2099-11-20'`));
  const fullDate=await ev(`(()=>{const d=new Date(2099,10,20),w=['日','一','二','三','四','五','六'];return '2099 年 11 月 20 日（星期'+w[d.getDay()]+'）'})()`);
  await ev(`[...document.querySelectorAll('.cards > button')].find(b=>b.textContent.trim()==='收起').click()`); await sleep(150);
  check('分組摘要顯示完整改期日期',await ev(`document.querySelector('.u03-summary').innerText.includes(${JSON.stringify(fullDate)})`));
  a=await send(fullDate); check('送出 move 與 date',!('choice' in a)&&a.date==='2099-11-20'&&!('result' in a)&&a.value==='未做，改期' && submitted.text.includes(fullDate),a);
  await go('clue-yes'); await maybeShot('14-f09-overdue-followup-clue'); check('線索建議預設收起且未答',await ev(`document.querySelector('#q-q1').innerText.includes('Zero 建議 · 已經做了，對方答應') && document.querySelector('#q-q1 .qn') && !document.querySelector('[data-f09-choice]')`));
  check('線索包含原文',await ev(`document.querySelector('#q-q1').innerText.includes('「對方已答應」')`));
  await click('[data-f09-confirm="yes"]'); check('R19 接受已做建議後仍可補充',await ev(`!!document.querySelector('#q-q1 [data-f09-note]')`)); a=await send(); check('對：採用建議',!('choice' in a)&&a.result==='agreed'&&a.value==='已經做了'&&a.changed===false&&!('date' in a),a);
  await go('clue-no'); await click('[data-f09-confirm="no"]'); await click('#go-main');
  check('否定建議後未選仍擋下',await ev(`!document.querySelector('.modal') && document.querySelector('#go-main').disabled && document.querySelector('#r49-why')?.textContent===window.SOS_NAMES.t('r49NowOne',{q:'「致電工房丙確認加供 10 公斤的報價」有沒有做？結果如何？'.slice(0,24)+'…'})`));
  check('不對：展開其餘選項',await ev(`document.querySelectorAll('[data-f09-choice]').length===3 && document.querySelector('[data-f09-choice="done"]').textContent.includes('對方未決定或拒絕')`));
  await click('[data-f09-choice="done"]'); check('建議以外的兩種結果',await ev(`!document.querySelector('[data-f09-result="agreed"]') && !!document.querySelector('[data-f09-result="pending"]') && !!document.querySelector('[data-f09-result="declined"]')`));
  await click('[data-f09-result="pending"]'); a=await send(); check('待決結果送出',a.value==='已經做了'&&a.result==='pending'&&!('choice' in a),a);
  await go('drop'); await click('[data-f09-choice="drop"]'); a=await send(); check('送出 drop 無其他答案欄',!('choice' in a)&&a.value==='不會做了'&&!('result' in a)&&!('date' in a)&&!('note' in a),a);
  for(const id of ['legacy','invalid','weekly']) { await go(id); check(id+' 退回原題卡',await ev(`!document.querySelector('.f09-card') && document.querySelector('#q-q1').innerText.includes('原問題')`)); }
  await go('clue-text'); check('有線索而沒有建議',await ev(`document.querySelector('#q-q1').innerText.includes('只有線索，尚無建議。') && !document.querySelector('[data-f09-confirm]')`));
  for(const id of ['explain-both','milestone-only','deal-only','none']) { await go(id); check(id+' 使用伺服器說明',await ev(`document.querySelector('#q-q1 .p-judge').innerText.includes('這項跟進的日子已過，而且與現行里程碑及正在商討的工房丙簽約有關，所以改為問結果，不再問是否加入日程。')`)); }
  await go('none'); check('名稱不可得時不顯示編號',await ev(`!document.querySelector('#q-q1').innerText.includes('m1') && !document.querySelector('#q-q1').innerText.includes('p1')`));
  await go('clue-move'); check('改期建議無日期仍顯示選項',await ev(`document.querySelector('#q-q1').innerText.includes('Zero 建議 · 未做，改期')`));
  await click('[data-f09-confirm="yes"]'); check('接受改期建議仍須填日期',await ev(`!!document.querySelector('[data-f09-date]') && !!document.querySelector('#q-q1 .qn')`));
  await go('clue-move');
  await click('[data-f09-confirm="no"]'); check('否定改期後移除改期選項',await ev(`document.querySelectorAll('[data-f09-choice]').length===2 && !document.querySelector('[data-f09-choice="move"]')`));
  await go('clue-drop'); await click('[data-f09-confirm="no"]'); check('否定取消後移除取消選項',await ev(`document.querySelectorAll('[data-f09-choice]').length===2 && !document.querySelector('[data-f09-choice="drop"]')`));
  await go('draft'); await click('[data-f09-choice="done"]'); await click('[data-f09-result="pending"]');
  await chrome.go('about:blank',shotWidth || 1440);
  await chrome.go(`http://127.0.0.1:${PORT}/ask.html#/ask/draft`,shotWidth || 1440);
  for(let i=0;i<50 && !await ev(`!!document.querySelector('.u03-summary')`);i++) await sleep(100);
  check('重載還原過期跟進草稿摘要',await ev(`document.querySelector('.u03-summary')?.innerText.includes('已經做了，對方未決定')`));
  await click('.u03-summary button'); check('重載後可編輯已還原的結果',await ev(`document.querySelector('[data-f09-result="pending"].on') && document.querySelector('#q-q1 .qdone')`));
  await go('optional'); await click('#go-main'); check('非必答跟隨 SCHEMA 可繼續',await ev(`!!document.querySelector('.modal')`));
  await go('mobile',390); check('390 無橫向捲動及選項至少 44px',await ev(`document.documentElement.scrollWidth<=document.documentElement.clientWidth && [...document.querySelectorAll('#q-q1 button')].every(e=>e.getBoundingClientRect().height>=44)`));
  await click('[data-f09-choice="done"]'); check('390 結果按鈕至少 44px',await ev(`[...document.querySelectorAll('#q-q1 button')].every(e=>e.getBoundingClientRect().height>=44) && document.documentElement.scrollWidth<=document.documentElement.clientWidth`));
  await click('[data-f09-result="agreed"]'); check('R19 390 補充框在結果小區且不凸出卡外',await ev(`(()=>{const c=document.querySelector('#q-q1'),n=c.querySelector('[data-f09-note]'),box=n?.closest('.f09-sub'),area=c.querySelector('[data-f09-result]')?.closest('.f09-sub');return !!box && !!area && area!==box && area.contains(box) && getComputedStyle(box).display!=='inline' && box.getBoundingClientRect().right<=c.getBoundingClientRect().right+1})()`));
  await click('[data-f09-choice="move"]'); check('390 日期欄至少 44px',await ev(`document.querySelector('[data-f09-date]').getBoundingClientRect().height>=44 && document.documentElement.scrollWidth<=document.documentElement.clientWidth`));
  await go('clue-mobile',390); check('390 兩個建議按鈕至少 44px 且無橫向捲動',await ev(`(()=>{let a=[...document.querySelectorAll('[data-f09-confirm]')];return a.length===2 && a.every(e=>e.getBoundingClientRect().height>=44) && document.documentElement.scrollWidth<=document.documentElement.clientWidth})()`));
  await click('[data-f09-confirm="no"]'); check('390 展開後三個選項至少 44px 且無橫向捲動',await ev(`(()=>{let a=[...document.querySelectorAll('[data-f09-choice]')];return a.length===3 && a.every(e=>e.getBoundingClientRect().height>=44) && document.documentElement.scrollWidth<=document.documentElement.clientWidth})()`));
  // R7：每週訪問逾期雜項逐項出口；換頁先清空。
  await chrome.go('about:blank',shotWidth || 1440);
  await chrome.go(`http://127.0.0.1:${PORT}/ask.html#/ask/f7-stale-misc`,shotWidth || 1440);
  for(let i=0;i<50 && !await ev(`!!document.querySelector('#q-f7')`);i++) await sleep(100);
  check('f7 三項按次序顯示全文並各有重新交給 Zero',await ev(`(()=>{const rows=[...document.querySelectorAll('#q-f7 [data-r7-misc]')], texts=${JSON.stringify(staleMisc.map(x=>x.text))};return rows.length===3 && rows.every((r,i)=>r.innerText.includes(texts[i]) && r.querySelector('[data-r7-retell]')?.textContent==='重新交給 Zero')})()`));
  check('f7 只有有來源的項目提供看原文',await ev(`(()=>{const links=[...document.querySelectorAll('#q-f7 [data-r7-original]')];return links.length===1 && links[0].getAttribute('href')==='#/feedback/in-x' && links[0].textContent==='看原文'})()`));
  check('f7 保留文字作答欄',await ev(`!!document.querySelector('#q-f7 textarea')`));
  await maybeShot('16-f7-stale-misc');
  await click('[data-r7-retell="mi-many-1"]');
  check('f7 預填完整文字並顯示已放入頁頂框',await ev(`document.querySelector('#quick-text')?.value.includes(${JSON.stringify(staleMisc[0].text)}) && document.querySelector('[data-r7-misc="mi-many-1"] [role="status"]')?.textContent==='已放入頁頂框'`));
  await click('[data-r7-retell="mi-many-1"]');
  check('f7 可再次按下且不改題目答案',await ev(`document.querySelector('#quick-text')?.value.includes(${JSON.stringify(staleMisc[0].text)}) && document.querySelector('#q-f7 textarea').value===''`));
  await click('#go-main'); check('f7 留空仍可繼續',await ev(`!!document.querySelector('.modal')`));
  check('頁面沒有未處理錯誤',chrome.errors.length===0,chrome.errors);
} catch(e) { check('測試中斷',false,String(e.stack||e)); }
finally { if(chrome) chrome.close(); server.close(); }
for(const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.pass?'':' '+JSON.stringify(r.detail)));
console.log(`${results.filter(r=>r.pass).length}/${results.length} passed`); if(results.some(r=>!r.pass)) process.exitCode=1;
