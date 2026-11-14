// F04 改答：模擬介面，瀏覽器測試由主線執行。
// 用法：node cdp-amend.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter> <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { openChrome } from '../lib/cdp-lib.mjs';
import { freshTestOut } from '../lib/out-guard.mjs';

const [CHROME, OUT, PROTO, , portArg] = process.argv.slice(2);
const port = Number(portArg), base = `http://127.0.0.1:${port}`;
freshTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const pack = { id: 'ask-amend', title: '測試問題', askedBy: 'Zero', askedAt: '2026-11-13T10:00:00+00:00', open: true, peopleSync: true,
  questions: [{ id: 'q1', kind: 'choice', ask: '選哪一個？', value: '甲', options: [{ text: '甲' }, { text: '乙' }] },
    { id:'q3', kind:'choice', ask:'成員類別？', value:'其他', options:[{ text:'其他' }, { text:'團隊成員', needs:['role','teamType'], apply:{ role:'營運主管', teamType:'fulltime' } }] }] };
const ordinaryPack = {id:'ordinary',title:'一般選擇題',askedBy:'Zero',askedAt:'2026-11-13T10:00:00+00:00',open:true,questions:[{id:'q4',kind:'choice',ask:'一般選擇題？',value:'甲',options:[{text:'甲'},{text:'乙'}]}]};
const eventPack = {id:'event-pack',title:'事件問題',askedBy:'Zero',askedAt:'2026-11-13T10:00:00+00:00',open:true,realEvent:{inputId:'in-example'},questions:[{id:'q2',kind:'choice',ask:'事件問題？',value:'甲',options:[{text:'甲'},{text:'乙'}]}]};
const freshPack = { id:'ask-fresh', title:'剛送出的名單', askedBy:'Zero', askedAt:'2026-11-13T10:00:00+00:00', open:true, peopleSync:true, questions:[{ id:'q1', kind:'choice', ask:'新對象？', value:'甲', options:[{text:'甲'},{text:'乙'}] }] };
const overduePack = {id:'overdue-log',title:'過期跟進',questions:[{id:'q9',kind:'choice',ask:'「跟進客戶」有沒有做？結果如何？',overdueFollowUp:{action:'跟進客戶',date:'2026-11-06'},options:[{text:'已經做了',apply:{op:'followUpDone'},needs:['result']},{text:'未做，改期',apply:{op:'followUpMove'},needs:['date']},{text:'不會做了',apply:{op:'followUpDrop'}}]}]};
const contactOptions = [{text:'一星期內聯絡甲'}, {text:'暫時維持，兩星期後再問'}, {text:'不再接觸'}];
const peopleOptions = [{text:'記為別名',apply:{op:'addActor',mode:'alias'}}, {text:'加入',apply:{op:'addActor',mode:'add'}}, {text:'不加入',apply:{op:'keep'}}];
const itemCases = {
  'item-target':{why:'item',bind:'odDate',href:'/dashboard/path'},
  'item-assumption':{why:'item',bind:'assume',href:'/dashboard/brain'},
  'item-next':{why:'item',bind:'next',href:'/#next-action'},
  'item-next2':{why:'item',bind:'next2',href:'/#next-action'},
  'item-newdate':{why:'item',bind:'newDate',href:'/#next-action'},
  'item-task':{why:'item',bind:'contact',options:contactOptions,value:contactOptions[0].text,href:'/dashboard/path'},
  'item-contact-close':{why:'item',bind:'contact',options:contactOptions,value:contactOptions[2].text,href:'/dashboard/brain/pipeline'},
  'item-people':{why:'item',peopleSync:true,options:peopleOptions,value:'加入',href:'/dashboard/brain/pipeline'},
  'item-people-skip':{why:'item',peopleSync:true,options:peopleOptions,value:'不加入',text:'如要把這個名字加入聯絡人，可在頁頂「交給 Zero」寫一句。'},
  'item-kind':{why:'item',peopleSync:true,options:[{text:'改類別',apply:{op:'fixKind'}}],value:'改類別',href:'/dashboard/brain/pipeline'},
  'item-contact-wait':{why:'item',bind:'contact',options:contactOptions,value:contactOptions[1].text,text:'Zero 會在 14 日後再次詢問。'},
  'item-watch':{why:'item',bind:'watch',text:'可在下一次每週訪問回答新數字。'},
  'item-alias':{why:'item',peopleSync:true,options:peopleOptions,value:'記為別名',text:'別名暫時未能更改。'},
  'unknown-feedback':{why:'future-value',bind:'odDate',inputId:'in-example',href:'/#/feedback/in-example',unknown:true},
  'unknown-fallback':{why:'future-value',bind:'odDate',href:'/#/',unknown:true}
};
const logEntries = [
  {source:'ask',packId:'overdue-log',qid:'q9',question:'跟進客戶',packTitle:'過期跟進',at:'2026-11-13T12:30:00Z',reply:'overdue',answer:'不會做了',amendable:true},
  { source:'ask', packId:'ask-amend', qid:'q1', question:'選哪一個？', packTitle:'測試問題', at:'2026-11-13T12:00:00Z', reply:'new', amend:true, from:'甲', answer:'乙', amendable:true },
  { source:'ask', packId:'other-pack', qid:'q1', question:'另一包同題號', packTitle:'另一包', at:'2026-11-13T11:30:00Z', reply:'other', answer:'甲', amendable:true },
  { source:'ask', packId:'ask-amend', qid:'q1', question:'選哪一個？', packTitle:'測試問題', at:'2026-11-13T11:00:00Z', reply:'old', answer:'甲', changed:true, amendable:true }
];
let submits = [], retries = [], reads = [], mode = 'old', completed = false;
const affected = [
  { kind: 'milestone', id: 'm1', title: '里程碑甲', why: 'changed', detail: '請確認日期' },
  { kind: 'task', id: 't1', title: '工作乙', why: 'missing', detail: '' },
  { kind: 'assumption', id: 'a1', title: '假設丙', why: 'changed' },
  { kind: 'actor', id: 'p1', title: '對象丁', why: 'missing' },
  { kind: 'other', title: '其他事項', why: 'changed', detail: '請留意' },
  { kind: 'task', id: 'manual', title: '手動處理項', why: 'manual' },
  { kind: 'task', id: 'older', title: '較舊資料項', why: 'older' },
  { title: '可讀名稱', detail: { raw: 'not-shown' } }, null
];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, base);
  const json = (v, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
  if (url.pathname === '/api/ask') {
    reads.push(url.searchParams.get('id'));
    if (['none','held','tent','single-none','single-held','single-tent'].includes(url.searchParams.get('id'))) { const id=url.searchParams.get('id'); return json({pack:{id,title:'改答測試',questions:[{id:'q1',kind:'choice',bind:id.replace('single-',''),ask:'如何回答？',options:id.startsWith('single-') ? [{text:'原答案'}] : [{text:'原答案'},{text:'另一答案'}]}]},hash:'test-hash',answers:{q1:{value:'原答案'}},amend:{q1:{ok:true}}}); }
    if (url.searchParams.get('id') === 'overdue-log') return json({pack:overduePack,hash:'overdue-hash',answers:{q9:{value:'不會做了'}},amend:{q9:{ok:true}}});
    const item = itemCases[url.searchParams.get('id')];
    if (item) return json({pack:{id:url.searchParams.get('id'),title:'受限題',peopleSync:item.peopleSync,questions:[{id:'q1',kind:'choice',ask:'受限問題？',bind:item.bind,options:item.options || [{text:'甲'}]}]},hash:'item-hash',answers:{q1:{value:item.value || '甲'}},amend:{q1:{ok:false,why:item.why,inputId:item.inputId}}});
    if (url.searchParams.get('id') === 'ordinary') return json({pack:ordinaryPack,hash:'ordinary-hash',answers:{q4:{value:'甲'}},amend:{q4:{ok:false,why:'type'}}});
    if (url.searchParams.get('id') === 'event-pack') return json({pack:eventPack,hash:'event-hash',answers:{q2:{value:'甲'}},amend:{q2:{ok:false,why:'event',inputId:'in-example'}}});
    if (url.searchParams.get('id') === 'ask-fresh') return json({ pack:freshPack, hash:'fresh-hash', answers:completed ? { q1:{value:'甲',reply:'reply.md'} } : {}, amend:completed ? { q1:{ok:true} } : {} });
    return json({ pack, hash: 'latest-hash', answers: { q1: completed ? { value: '乙', reply: 'reply.md', amendedAt: '2026-11-13', runId:'run-amend' } : { value: '甲' }, q3:mode === 'same-role' ? {value:'團隊成員',role:'營運主管',teamType:'fulltime'} : { value:'其他' } }, amend: { q1: { ok: true }, q3:{ ok:true } } });
  }
  if (url.pathname === '/api/log') return json({entries:logEntries});
  if (url.pathname === '/api/status') return json({ pending: [], runs: mode === 'old' ? [{ state: 'done', replyFiles: ['reply.md'] }] : mode.startsWith('failed') ? [{ id:'run-amend', state:'failed', replyFiles:['reply.md'], ...(mode === 'failed-fallback' ? {error:'amend-stale'} : {errorCode:mode === 'failed-stale' ? 'amend-stale' : mode === 'failed-denied' ? 'amend-not-allowed' : mode === 'failed-invalid' ? 'amend-invalid' : mode === 'failed-demo' ? 'demo' : 'unexpected-code',error:'old-internal-code'}) }] : mode === 'summary' ? [{id:'run-amend',state:'done',replyFiles:['reply.md'],result:{summary:'答案沒有改變。'}}] : mode === 'fresh' && completed ? [{id:'run-fresh',state:'done',replyFiles:['reply.md'],steps:[{key:'applied',state:'done'}]}] : mode === 'done' && completed ? [{ state: 'done', replyFiles: ['reply.md'], result: { affected } }] : [], helpInFlight: [] });
  if (url.pathname === '/api/run') return json({ run:{ id:'run-amend', result: mode === 'run-fallback' ? { affected } : {} } });
  if (url.pathname === '/api/dashboard') return json({ events: mode === 'event-fallback' || mode === 'op-fallback' ? [{ runId:'unrelated', affected:[{title:'不應顯示'}] }, { ...(mode === 'op-fallback' ? { opId:'run-amend' } : { runId:'run-amend' }), affected }] : [] });
  if (url.pathname === '/api/retry') { let body=''; req.on('data', x=>{ body+=x; }); return req.on('end',()=>{ retries.push(JSON.parse(body)); mode='done'; completed=true; json({ok:true}); }); }
  if (url.pathname === '/api/submit') { let body = ''; req.on('data', x => { body += x; }); return req.on('end', () => {
    submits.push(JSON.parse(body));
    const failures = { invalid: [400, 'amend-invalid'], denied: [400, 'amend-not-allowed'], stale: [409, 'amend-stale'], missing: [404, 'pack-not-here'], demo: [409, 'demo'], role: [400, 'role-too-long'] };
    if (mode === 'pack-stale') return json({error:'stale',message:'問題包已經更改，請重新開啟頁面再作答。'},409);
    if (failures[mode]) return json({ error: failures[mode][1], why: 'chain' }, failures[mode][0]);
    completed = ['done','run-fallback','event-fallback','op-fallback','fresh'].includes(mode); return json({ ok: true, ...(mode === 'old' ? {} : { file:'reply.md' }), receivedAt: '2026-11-13T10:00:00Z' });
  }); }
  if (url.pathname.startsWith('/api/')) return json({});
  const relative = decodeURIComponent(url.pathname === '/' ? '/ask.html' : url.pathname).replace(/^\/+/, '');
  const root = path.resolve(PROTO), file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); res.end(data); });
});
await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
let chrome;
try {
  chrome = await openChrome(CHROME, path.join(OUT, 'profile'), port + 1);
  const expect = (condition, message) => { if (!condition) throw new Error(message); console.log('PASS ' + message); };
  const wait = async expression => { for (let i=0; i<80; i++) { if (await chrome.ev(expression)) return; await new Promise(resolve => setTimeout(resolve, 100)); } throw new Error('畫面等候逾時：' + expression); };
  await chrome.go(base + '/#/ask/ask-amend');
  expect(await chrome.ev(`!!document.querySelector('a[href*="amend=q1"]')`), '已答題顯示更正入口');
  await chrome.go(base + '/#/ask/event-pack');
  expect(await chrome.ev(`document.body.textContent.includes('這是記錄事件的題') && !!document.querySelector('a[href="/#/feedback/in-example"]')`), '事件原因及回饋頁連結');
  await chrome.go(base + '/#/ask/ordinary');
  expect(await chrome.ev(`!document.querySelector('a[href*="amend=q4"]') && document.body.textContent.includes('這類問題答了就不可再改')`), '一般選擇題按能力表不提供更正');
  for (const [id, item] of Object.entries(itemCases)) {
    await chrome.go('about:blank'); await chrome.go(base + '/ask.html?id=' + id + '&amend=q1');
    const expectedText = item.text || (item.unknown ? '這題目前不能更正，請查看相關資料。' : '這類答案已記入相關項目');
    expect(await chrome.ev(`(()=>{const v=document.querySelector('#amend-view'),a=v&&v.querySelectorAll('a');return !!v && v.textContent.includes(${JSON.stringify(expectedText)}) && !document.querySelector('#amend-editor') && ${item.href ? `a.length===1 && a[0].getAttribute('href')===${JSON.stringify(item.href)}` : 'a.length===0'}})()`), id + ' 顯示對應提示及連結');
  }
  for (const id of ['none','held','tent']) {
    mode='old'; completed=false; await chrome.go('about:blank'); await chrome.go(base + '/ask.html?id=' + id + '&amend=q1');
    expect(await chrome.ev(`document.querySelectorAll('#amend-editor .opt').length===2 && [...document.querySelectorAll('#amend-editor button')].some(b=>b.textContent.includes('自訂答案'))`), id + ' 列出原題選項及自訂答案');
    await chrome.click('#go-main'); expect(await chrome.ev(`document.querySelector('#amend-message').textContent.trim()==='答案沒有改變。' && !document.querySelector('#amend-message a')`), id + ' 相同答案使用一般提示');
    await chrome.ev(`document.querySelectorAll('#amend-editor .opt')[1].click()`); await chrome.click('#go-main'); await chrome.click('#do-confirm');
    let m=JSON.parse(submits.at(-1).text.match(/```json\s*([\s\S]*?)\s*```/)[1]);
    expect(m.pack===id && m.answers.length===1 && m.answers[0].id==='q1' && m.answers[0].value==='另一答案' && m.amend.prev==='原答案', id + ' 改選送出答案物件');
    await chrome.go('about:blank'); await chrome.go(base + '/ask.html?id=single-' + id + '&amend=q1');
    expect(await chrome.ev(`document.querySelectorAll('#amend-editor .opt').length===1`), id + ' 單一原選項亦可自訂');
    await chrome.ev(`[...document.querySelectorAll('#amend-editor button')].find(b=>b.textContent.includes('自訂答案')).click()`);
    await chrome.type('#amend-editor textarea','自行填寫的答案'); await chrome.click('#go-main'); await chrome.click('#do-confirm');
    m=JSON.parse(submits.at(-1).text.match(/```json\s*([\s\S]*?)\s*```/)[1]);
    expect(m.pack==='single-'+id && m.answers[0].value==='自行填寫的答案' && m.amend.qid==='q1' && m.amend.prev==='原答案', id + ' 自訂文字送出答案物件');
  }
  mode='pack-stale'; await chrome.go('about:blank'); await chrome.go(base + '/ask.html?id=none&amend=q1');
  await chrome.ev(`document.querySelectorAll('#amend-editor .opt')[1].click()`); await chrome.click('#go-main'); await chrome.click('#do-confirm');
  await wait(`document.querySelector('#amend-message').textContent.includes('這份問題已更新')`);
  expect(await chrome.ev(`document.querySelector('#amend-message').textContent.includes('這份問題已更新，請重新載入後再答。') && !document.body.innerText.includes('問題包') && [...document.querySelectorAll('#amend-message button')].some(b=>b.textContent==='重新載入')`), '更正答案舊題提示及重新載入');
  const readBefore=reads.filter(id=>id==='none').length; await chrome.ev(`window.__r6Editor=document.querySelector('#amend-editor')`); await chrome.click('#amend-message button'); await wait(`!!document.querySelector('#amend-editor') && document.querySelector('#amend-editor')!==window.__r6Editor`);
  expect(reads.filter(id=>id==='none').length>readBefore, '更正答案重新讀取同一題');
  submits=[]; mode='old'; completed=false; await chrome.go('about:blank');
  await chrome.go(base + '/ask.html?id=ask-amend&amend=q1', 390);
  expect(await chrome.ev(`document.body.innerText.includes('原本的答案：甲') && document.documentElement.scrollWidth <= innerWidth`), '單題入口顯示原答案及手機版');
  await chrome.shot(path.join(OUT, 'amend-mobile.png'), null, {});
  expect(await chrome.ev(`!!document.querySelector('#amend-editor .opt.cur') && !document.querySelector('#amend-editor textarea') && !!document.querySelector('#go-main')`), '預填現有答案');
  await chrome.click('#go-main');
  expect(await chrome.ev(`document.querySelector('#amend-message').innerText.includes('答案沒有改變')`) && submits.length === 0, '相同答案不送出');
  async function openAndSend(testMode) {
    mode = testMode; completed = false;
    await chrome.go('about:blank'); await chrome.go(base + '/ask.html?id=ask-amend&amend=q1', 390);
    await chrome.ev(`document.querySelectorAll('#amend-editor .opt')[1].click()`);
    await chrome.click('#go-main'); await chrome.click('#do-confirm');
  }
  for (const [testMode, words] of [['invalid','不符合這題要求'], ['denied','已帶出跟進的問題'], ['stale','其他地方改過'], ['missing','已不在此處'], ['demo','示範資料不可更改']]) {
    await openAndSend(testMode);
    expect(await chrome.ev(`document.querySelector('#amend-message').innerText.includes(${JSON.stringify(words)}) && !document.body.innerText.includes('已更正：')`), '錯誤 ' + testMode + ' 照實顯示');
    if (testMode === 'stale') expect(await chrome.ev(`document.querySelector('#amend-message button').innerText.includes('重新載入')`), '過時附重新載入');
  }
  await openAndSend('old');
  await wait(`document.querySelector('#amend-message').innerText.includes('尚未確認更正結果')`);
  expect(await chrome.ev(`!document.body.innerText.includes('已更正：') && !!document.querySelector('#amend-message button')`), '舊伺服器收件不當作更正完成並可重新載入');
  await openAndSend('done');
  await wait(`!!document.querySelector('#amend-affected')`);
  expect(await chrome.ev(`document.body.innerText.includes('已更正：由「甲」改為「乙」')`), '讀回更正後顯示新舊答案');
  const body = submits.at(-1), machine = JSON.parse(body.text.match(/```json\s*([\s\S]*?)\s*```/)[1]);
  expect(body.kind === 'ask-answer' && body.ref === 'ask-amend' && body.text.includes('hash: latest-hash') && machine.answers.length === 1 && machine.answers[0].id === 'q1' && machine.answers[0].value === '乙' && machine.amend.qid === 'q1' && machine.amend.prev === '甲', '送出一題、最新 hash 及舊答案');
  expect(await chrome.ev(`(()=>{const e=document.querySelector('#amend-affected');return !!e && e.innerText.includes('里程碑甲') && e.innerText.includes('其後已有更新，未有改動，請在這裏決定') && e.innerText.includes('這項已不存在，未能更正') && e.innerText.includes('請確認日期') && !!e.querySelector('a[href="/dashboard/path"]') && !!e.querySelector('a[href="/dashboard/brain"]') && [...e.querySelectorAll('a[href="/dashboard/brain/pipeline"]')].some(a=>a.textContent==='對象丁') && !e.innerText.includes('[object Object]') && e.innerText.includes('請留意') && [...e.querySelectorAll('li')].some(x=>x.innerText.includes('其他事項')&&!x.querySelector('a'));})()`), '受影響清單顯示名稱、原因、說明及連結，異常格式安全');
  expect(await chrome.ev(`(()=>{const rows=[...document.querySelectorAll('#amend-affected li')],m=rows.find(x=>x.innerText.includes('手動處理項')),o=rows.find(x=>x.innerText.includes('較舊資料項'));return !!m && !!o && m.innerText.includes('這次輸入寫入的內容，Zero 不會自動還原，請檢查。') && o.innerText.includes('改日期後，這次的資料比原有紀錄舊，請決定。') && !/其後已有更新|原值未有保存/.test(m.innerText) && !o.innerText.includes('其後已有更新')})()`), '新原因顯示正確且沒有套用舊原因');
  for (const testMode of ['run-fallback','event-fallback','op-fallback']) {
    await openAndSend(testMode); await wait(`!!document.querySelector('#amend-affected')`);
    expect(await chrome.ev(`document.querySelector('#amend-affected').innerText.includes('里程碑甲') && !document.body.innerText.includes('不應顯示')`), testMode + ' 按工作編號讀回受影響清單');
  }
  for (const testMode of ['failed-stale','failed-fallback','failed-denied','failed-invalid','failed-demo','failed-other']) {
    await openAndSend(testMode);
    const reload = ['failed-stale','failed-fallback','failed-other'].includes(testMode);
    const words = { 'failed-stale':'其他地方改過', 'failed-fallback':'其他地方改過', 'failed-denied':'這題目前不能更正', 'failed-invalid':'不符合這題要求', 'failed-demo':'示範資料不可更改', 'failed-other':'更正處理未完成' }[testMode];
    await wait(`document.querySelector('#amend-message').innerText.includes(${JSON.stringify(words)})`);
    expect(await chrome.ev(`(()=>{const m=document.querySelector('#amend-message'),b=m.querySelector('button');return (!!b===${reload}) && (!b || b.innerText.includes('重新載入')) && !/amend-stale|unexpected-code|old-internal-code/.test(m.innerText) && !m.innerText.includes('重試')})()` ) && retries.length === 0, testMode + ' 顯示對應結果且不重試');
  }
  await openAndSend('summary'); await wait(`document.querySelector('#amend-message').innerText.includes('答案沒有改變。')`);
  expect(await chrome.ev(`!document.querySelector('#amend-message button')`), '完成但答案未更新時直接顯示摘要');
  mode='same-role'; completed=false; await chrome.go(base + '/ask.html?id=ask-amend&amend=q3', 390);
  const beforeSameRole = submits.length;
  await chrome.ev(`(()=>{const x=document.querySelector('#amend-role');x.value='新角色';x.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await chrome.click('#go-main');
  expect(submits.length === beforeSameRole && await chrome.ev(`document.querySelector('#amend-message').innerText.includes(window.SOS_NAMES.ui.a10SameRole) && !!document.querySelector('#amend-message a[href="/dashboard/brain/pipeline"]') && !document.querySelector('#do-confirm')`), '只改角色不送出並連到聯絡人');
  await chrome.ev(`(()=>{const x=document.querySelector('#amend-role');x.value='營運主管';x.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#amend-editor .chip:not(.on)').click();})()`); await chrome.click('#go-main');
  expect(submits.length === beforeSameRole && await chrome.ev(`document.querySelector('#amend-message').innerText.includes('答案沒有改變')`), '只改成員類別不送出');
  mode='log'; await chrome.go(base + '/#/log'); await wait(`document.body.innerText.includes('過期跟進')`);
  expect(await chrome.ev(`!document.querySelector('a[href*="id=overdue-log&amend=q9"]')`), '過期跟進在決定紀錄不提供更正入口');
  expect(await chrome.ev(`document.body.innerText.includes('已更正：由「甲」改為「乙」') && document.querySelectorAll('a[href*="id=ask-amend&amend=q1"]').length===1 && document.querySelectorAll('a[href*="id=other-pack&amend=q1"]').length===1`), '決定紀錄顯示更正並按包及題目只保留最新入口');
  await chrome.go(base + '/#/ask/overdue-log'); await wait(`document.body.textContent.includes('「跟進客戶」有沒有做？結果如何？')`);
  expect(await chrome.ev(`document.body.textContent.includes('「跟進客戶」有沒有做？結果如何？') && !document.querySelector('a[href*="id=overdue-log&amend=q9"]')`), '過期跟進已答清單顯示問句而不提供更正');
  mode='fresh'; completed=false; await chrome.go(base + '/#/ask/ask-fresh');
  await chrome.ev(`[...document.querySelectorAll('#q-q1 .mini-row button')].find(b=>b.textContent.trim()==='對').click()`); await chrome.click('#go-main'); await chrome.click('#do-confirm');
  await wait(`!!document.querySelector('a[href*="id=ask-fresh&amend=q1"]')`);
  expect(await chrome.ev(`document.body.innerText.includes('已作答') && !!document.querySelector('a[href*="id=ask-fresh&amend=q1"]')`), '送出後完成畫面讀回已作答及更正入口');
  mode = 'role'; completed = false; await chrome.go(base + '/ask.html?id=ask-amend&amend=q3', 390);
  await chrome.ev(`document.querySelectorAll('#amend-editor .opt')[1].click()`);
  expect(await chrome.ev(`document.querySelector('#amend-role').value==='營運主管' && document.querySelector('#amend-editor .chip.on').textContent.includes('全職')`), '更正選項預填角色及成員類別');
  await chrome.click('#go-main'); await chrome.click('#do-confirm'); await wait(`document.querySelector('#amend-role-error').textContent.includes('角色最多 40 字')`);
  expect(await chrome.ev(`!document.querySelector('#amend-message').textContent.includes('送出中')`), '角色被拒後狀態不再顯示送出中');
  const roleBody = submits.at(-1), roleMachine = JSON.parse(roleBody.text.match(/```json\s*([\s\S]*?)\s*```/)[1]);
  expect(roleMachine.answers[0].role === '營運主管' && roleMachine.answers[0].teamType === 'fulltime', '更正送出角色及成員類別');
  expect(chrome.errors.length === 0, '頁面沒有未處理錯誤');
} finally {
  if (chrome) chrome.close();
  await new Promise(resolve => server.close(resolve));
}
