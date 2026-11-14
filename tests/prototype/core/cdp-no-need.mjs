// Q7b：以正式介面的模擬回應測試收起、拒絕與取回。由主線執行。
// 用法：node cdp-no-need.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter（不使用）> <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
import { freshTestOut } from '../lib/out-guard.mjs';

const [CHROME, OUT, PROTO, , portArg] = process.argv.slice(2);
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
const port = Number(portArg), base = `http://127.0.0.1:${port}`;
freshTestOut(OUT);
const sampleQuestions = { a:'工房丙的報價是否已收到？', b:'試飲裝包材是否需要更換？', c:'週末試飲活動的場地是否已確認？', d:'首月訂閱價格是否已確認？', e:'綠野咖啡店的試飲安排是否已確認？', z:'首批咖啡豆的包裝是否已完成？', nodate:'工房乙的樣本是否已寄出？', noreason:'訂戶試訂名單是否已整理？' };
const question = (id, extra = {}) => ({ id, ask: sampleQuestions[id] || '問題 ' + id, kind: 'choice', effect: 'now', value: '已確認', options: [{ text: '已確認' }, { text: '尚待確認' }], ...extra });
const packs = {
  old: { id: 'old', title: '工房及包材跟進', askedAt: '2026-11-03', askedBy: 'Zero', realEvent: { inputId: 'in-1' }, questions: [question('a'), question('b')] },
  optional: { id: 'optional', title: '補充', askedAt: '2026-11-03', askedBy: 'Zero', questions: [question('c', { effect: 'later' })] },
  required: { id: 'required', title: '首月訂閱安排', askedAt: '2026-11-03', askedBy: 'Zero', questions: [question('d', { effect: 'later' })] },
  sheet: { id: 'sheet', title: '確認單', type: 'changeList', sheet: { inputId: 'in-sheet' }, questions: [question('e')] },
  archived: { id: 'archived', title: '已收起的題', questions: [question('z', { closed: { status: 'applied' }, closedBy: 'zero', closeReason: 'applied' }), question('nodate', { closed: { by:{ from:'founder' } }, closeReason:'handled' }), question('noreason', { closed: { by:{ from:'zero' } } })] }
};
let calls = [], writes = [], intakes = [], rejectCode = '', rejectReopen = '', packAnswers = {}, statusRuns = [], sheetResults = {};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, base);
  if (req.method !== 'GET') writes.push({ method:req.method, url:url.pathname });
  const json = (v, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
  const alive = p => p.questions.filter(q => !q.closed);
  if (url.pathname === '/api/status') return json({ company: { ready: true, confirmed: true }, pendingCount: [packs.old, packs.required, packs.sheet].filter(p => alive(p).length).length, runs: statusRuns, pending: [], helpInFlight: [], cert: true });
  if (url.pathname === '/api/asks') {
    const list = Object.values(packs).map(p => ({ id: p.id, title: p.title, open: alive(p).length, total: p.questions.length, counted: p.id !== 'optional' && !!alive(p).length, requiredLeft: p.id === 'optional' ? 0 : alive(p).length, optionalIds: p.id === 'optional' ? ['c'] : p.id === 'sheet' ? ['e'] : [], closed: p.questions.filter(q => q.closed) }));
    return json({ company: { ready: true, confirmed: true }, packs: list, todo: list.filter(p => p.open).map(p => ({ id: p.id, kind: 'ask', type: 'decision', text: p.title })), snoozed: [], autoHandled: [{ inputId:'auto-1', title:'工房送貨紀錄', at:'2026-11-12T12:00:00Z' }, { inputId:'auto-2', title:'試飲回覆', at:'2026-11-11T12:00:00Z' }] });
  }
  if (url.pathname === '/api/ask') return json({ pack: packs[url.searchParams.get('id')], answers: packAnswers[url.searchParams.get('id')] || {}, hash: 'sample-hash', ...(sheetResults[url.searchParams.get('id')] ? { sheetResult: sheetResults[url.searchParams.get('id')] } : {}) });
  if (url.pathname === '/api/home') return json({ inputs: [], nextAction: null });
  if (url.pathname === '/api/minutes') return json({ items: [] });
  if (url.pathname === '/api/practice') return json({ actions: [] });
  if (url.pathname === '/api/intake') { let raw = ''; req.on('data', chunk => { raw += chunk; }); return req.on('end', () => { intakes.push(JSON.parse(raw)); json({ ok:true, id:'test-' + intakes.length }); }); }
  if (url.pathname === '/api/founder-op') {
    let raw = ''; req.on('data', chunk => { raw += chunk; });
    return req.on('end', () => {
      const body = JSON.parse(raw); calls.push({ url: url.pathname, body });
      const pack = packs[body.target];
      if (body.op === 'questionClose') {
        if (body.target === 'partial' && body.value.qids.includes('p20')) return json({ ok:false, error:'notAllowed', bad:['p20'] }, 400);
        if (rejectCode) return json({ ok: false, error: rejectCode === 'bad' ? 'notAllowed' : rejectCode, ...(rejectCode === 'bad' ? { bad: ['b'] } : {}) }, ['stale', 'demo', 'busy'].includes(rejectCode) ? 409 : 400);
        for (const id of body.value.qids) { const q = pack.questions.find(x => x.id === id); q.closed = { status: 'withdrawn', at: '2026-11-13T12:30:00Z' }; q.closedBy = 'founder'; q.closeReason = body.value.reason; }
        return json({ ok: true, op: { op: body.op, target: body.target }, closed: body.value.qids }, 202);
      }
      if (body.op === 'questionReopen') {
        if (body.value.qid === rejectReopen) return json({ ok: false, error: 'busy' }, 409);
        const q = pack.questions.find(x => x.id === body.value.qid); delete q.closed; delete q.closedBy; delete q.closeReason;
        if (rejectReopen === 'stale:' + body.value.qid) return json({ ok:false, error:'stale' }, 409);
        return json({ ok: true, op: { op: body.op, target: body.target } }, 202);
      }
      return json({ ok: false, error: 'invalid' }, 400);
    });
  }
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
        if (full) await chrome.ev(`(()=>{const s=document.createElement('style');s.id='s7b-shot-bars';s.textContent='#cbar, .pbar, #jr-journey .jr-bar { position: static !important; }';document.head.append(s)})()`);
        try {
          const size = await chrome.ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
          if (cancelled) return;
          const opts = { format:'png', ...(full ? {captureBeyondViewport:true, clip:{x:0,y:0,width:size.width,height:size.height,scale:1}} : {}) };
          const image = await chrome.send('Page.captureScreenshot', opts);
          if (cancelled) return;
          fs.mkdirSync(process.env.CZ_SHOT_DIR, {recursive:true});
          fs.writeFileSync(path.join(process.env.CZ_SHOT_DIR, name+'-'+size.width+'.png'), Buffer.from(image.data,'base64'));
        } finally { if (full) await chrome.ev(`document.querySelector('#s7b-shot-bars')?.remove()`); }
      })(), new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('timeout')), 20000); })]);
    } catch { cancelled = true; console.log('SHOT FAILED '+name); } finally { clearTimeout(timer); }
  }

  const expect = (condition, message) => { if (!condition) throw new Error(message); console.log('PASS ' + message); };
  const wait = async expression => { for (let i = 0; i < 60; i++) { if (await chrome.ev(expression)) return; await sleep(100); } throw new Error('畫面等候逾時：' + expression); };
  const goHub = async () => { await chrome.go(base + '/#/', shotWidth || 390); await wait(`!!document.querySelector('[data-todo="old"]')`); };
  packs.sheet.questions.push(question('r26-sheet', { ask:'月月鮮烘舊資料', row:{kind:'followUp',op:'update'}, closed:{status:'superseded',reasonKey:'newerSheet',reason:'較新的建議取代未答題',by:{packId:'new sheet/1',qId:'new-row'},at:'2026-11-14T10:00:00Z'} }));
  packs.sheet.questions.push(question('r26-no-target', { ask:'月月鮮烘缺少單號', row:{kind:'followUp',op:'update'}, closed:{status:'superseded',reasonKey:'newerSheet',by:{},at:'2026-11-14T10:00:00Z'} }));
  packs.archived.questions.push(question('r26-interview', { ask:'月月鮮烘每週訪問舊題', closed:{status:'superseded',reasonKey:'interview',by:{from:'zero'},at:'2026-11-14T10:00:00Z'} }));
  await goHub();
  expect(await chrome.ev(`(()=>{const a=document.querySelector('[data-fact-closed="r26-sheet"]'),b=document.querySelector('[data-fact-closed="r26-interview"]');return !!a&&!a.querySelector('button')&&a.querySelector('a')?.getAttribute('href')==='#/ask/new%20sheet%2F1'&&a.querySelector('a')?.textContent===window.SOS_NAMES.ui.r26ViewNewer&&!!b?.querySelector('button')&&b.querySelector('button').textContent===window.SOS_NAMES.ui.factReopen})()`), 'R26 較新確認單不可取回，訪問題仍可取回');
  expect(await chrome.ev(`(()=>{const a=document.querySelector('[data-fact-closed="r26-no-target"]');return !!a&&!a.querySelector('a,button')})()`), 'R26 缺單號時沒有連結及取回');
  await chrome.send('Emulation.setDeviceMetricsOverride', {width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await chrome.click('[data-todo="old"] [data-q7-open]');
  expect(await chrome.ev(`(()=>{const p=document.querySelector('[data-todo="old"] [data-q7-panel]').getBoundingClientRect(),c=document.querySelector('#next-list').getBoundingClientRect();return p.right<=c.right+1})()`), 'R5 寬版原因面板不超出卡片');
  await chrome.send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
  expect(await chrome.ev(`(()=>{const b=[...document.querySelectorAll('[data-q7-panel] [data-q7-reason]')];if(b.length!==2)return false;return Math.abs(b[0].getBoundingClientRect().top-b[1].getBoundingClientRect().top)<=4})()`), 'R5 手機兩個原因同一行');
  expect(await chrome.ev(`(()=>{const rows=[...document.querySelectorAll('#next-list .row')].filter(r=>r.querySelector(':scope > .foot > .primary'));return rows.length>0&&rows.every(r=>r.querySelector(':scope > .foot > .primary').getBoundingClientRect().width>=r.getBoundingClientRect().width*.9)})()`), 'R5 手機待決主按鈕佔每列九成闊度');
  await chrome.send('Emulation.clearDeviceMetricsOverride');
  await chrome.send('Page.navigate', {url:'about:blank'}); await goHub();
  expect(await chrome.ev(`(()=>{const a=document.querySelector('#v5-auto');return a?.innerText.includes('只加紀錄、不改現況，所以不用你確認：工房送貨紀錄（11 月 12 日）；試飲回覆（11 月 11 日）。')&&a.querySelector('#v5-auto-list').hidden})()`), '自動處理摘要顯示名稱與日期，清單維持收起');
  await maybeShot('state-before');
  if (process.env.CZ_SHOT_DIR) { try { await chrome.ev("document.querySelector('#u04-optional').open=true; document.querySelector('#fact-closed').open=true"); await maybeShot('06-u04-pending-more'); await chrome.ev("document.querySelector('#u04-optional').open=false; document.querySelector('#fact-closed').open=false"); } catch { console.log('SHOT FAILED preparing optional state'); } }
  expect(await chrome.ev(`!!document.querySelector('[data-todo="old"] [data-q7-open]') && !document.querySelector('[data-todo="required"] [data-q7-open]') && !document.querySelector('[data-todo="sheet"] [data-q7-open]') && !!document.querySelector('[data-optional="c"] [data-q7-open]')`), '只在舊事件及可補充題顯示入口');
  expect(await chrome.ev(`!document.querySelector('#u04-optional').open`), '可再補充預設收起');
  await chrome.ev(`document.querySelector('#u04-optional').open=true`);
  await chrome.click('[data-optional="c"] [data-q7-open]'); await chrome.click('[data-q7-reason="handled"]');
  await wait(`!!document.querySelector('[data-fact-closed="c"]') && !document.querySelector('[data-optional="c"]')`);
  expect(JSON.stringify(calls.at(-1).body.value.qids)==='["c"]', '首頁可再補充只送一題');
  await chrome.click('[data-q7-undo]'); await wait(`!!document.querySelector('[data-optional="c"]')`);
  await chrome.click('[data-todo="old"] [data-q7-open]');
  expect(await chrome.ev(`document.querySelector('[data-q7-panel]').innerText.includes('這 2 題不用再問？') && document.querySelectorAll('[data-q7-panel] ol li').length===2 && document.documentElement.scrollWidth<=innerWidth`), '列出未答題及手機版面');
  await maybeShot('state-pick');
  for (const [code, phrase] of [['useSkip', N.ui.qcUseSkip], ['notAllowed', N.ui.qcNotAllowed], ['bad', N.t('qcRejected', { questions: '試飲裝包材是否需要更換？', reason: N.ui.qcNotAllowed })], ['demo', N.ui.founderDemoDenied], ['busy', N.ui.err_busy], ['invalid', N.ui.err_invalid]]) {
    rejectCode = code; await chrome.click('[data-q7-reason="handled"]');
    await wait(`document.body.innerText.includes(${JSON.stringify(phrase)})`);
    expect(await chrome.ev(`document.querySelector('.u04-number').textContent==='3' && !!document.querySelector('[data-todo="old"]') && !document.querySelector('#q7-undo') && !!document.querySelector('[data-q7-panel]')`), code + ' 不扣數字及保留待決列');
    if (code === 'bad') expect(await chrome.ev(`document.querySelector('[data-q7-panel] [role=status]').textContent.includes('試飲裝包材是否需要更換？')`), 'bad 的錯誤提示列出未收起題目');
    if (code === 'useSkip') { await sleep(3500); expect(await chrome.ev(`document.querySelector('[data-q7-panel] [role=status]').textContent.includes('確認單')`), '原因面板開啟時輪詢不抹去錯誤'); }
  }
  rejectCode = 'stale'; await chrome.click('[data-q7-reason="handled"]'); await wait(`!!document.querySelector('[data-todo="old"] [data-q7-open]') && !document.querySelector('[data-q7-panel]')`);
  expect(await chrome.ev(`document.querySelector('.u04-number').textContent==='3' && document.querySelector('#toast').textContent.includes('題目已有變動')`), 'stale 重新載入且不扣數字');
  rejectCode = ''; await chrome.click('[data-todo="old"] [data-q7-open]'); await chrome.click('[data-q7-reason="stale"]');
  await wait(`!!document.querySelector('#q7-undo') && !document.querySelector('[data-todo="old"]')`);
  expect(await chrome.ev(`document.querySelector('#q7-undo').innerText.includes('已收起 2 題') && document.querySelector('.u04-number').textContent==='2' && document.querySelectorAll('[data-fact-closed]').length===8`), '成功後即時讀伺服器及列出收起題目');
  await maybeShot('state-after');
  const close = calls.filter(x => x.body.op === 'questionClose').at(-1);
  expect(close.url === '/api/founder-op' && JSON.stringify(close.body) === JSON.stringify({ op: 'questionClose', target: 'old', value: { qids: ['a', 'b'], reason: 'stale' } }), '一次送出多題的正式格式');
  rejectReopen = 'b'; await chrome.click('[data-q7-undo]'); await wait(`document.body.innerText.includes('以下題目未能取回')`);
  expect(!packs.old.questions[0].closed && !!packs.old.questions[1].closed && await chrome.ev(`document.body.innerText.includes('試飲裝包材是否需要更換？')`), '部分取回失敗時列出題目');
  const reopen = calls.filter(x => x.body.op === 'questionReopen' && x.body.target === 'old');
  expect(reopen.length === 2 && reopen.every(x => x.url === '/api/founder-op' && x.body.target === 'old' && Object.keys(x.body.value).join() === 'qid') && reopen.map(x => x.body.value.qid).join() === 'a,b', '還原逐題送出 questionReopen');
  rejectReopen = ''; await wait(`!!document.querySelector('[data-q7-undo]:not(:disabled)')`); await chrome.click('[data-q7-undo]'); await wait(`!!document.querySelector('[data-todo="old"]')`);
  await chrome.go(base + '/#/ask/old', shotWidth || 390); await wait(`!!document.querySelector('[data-q7-card="a"]')`);
  if (process.env.CZ_SHOT_DIR) await chrome.ev(`document.querySelector('[data-q7-card="a"]').closest('.dq').scrollIntoView({block:'center'})`);
  await maybeShot('state-card-before', false);
  await chrome.click('[data-q7-card="a"]'); await maybeShot('state-card'); await chrome.click('[data-q7-reason="handled"]');
  await wait(`!document.querySelector('[data-q7-card="a"]') && !!document.querySelector('[data-q7-undo]')`);
  expect(await chrome.ev(`!document.querySelector('[data-q7-card="a"]') && !!document.querySelector('[data-q7-card="b"]') && !!document.querySelector('[data-q7-undo]')`), '作答頁可單題收起及還原');
  expect(JSON.stringify(calls.at(-1).body.value.qids)==='["a"]', '作答頁只送一題');
  rejectReopen = 'stale:a'; await chrome.click('[data-q7-undo]'); await wait(`!!document.querySelector('[data-q7-card="a"]') && !document.querySelector('#q7-undo')`);
  expect(await chrome.ev(`!document.querySelector('#q7-undo')`), '取回遇 stale 當作已取回並清除還原列'); rejectReopen = '';
  await chrome.go(base + '/#/ask/required', shotWidth || 390); await wait(`!!document.querySelector('#q-d')`);
  expect(await chrome.ev(`!document.querySelector('[data-q7-card], #q7-undo')`), '必答新題卡沒有入口，另一包不顯示還原列');
  await chrome.click('#q-d .mini-row button:last-child');
  await wait(`!!Array.from(document.querySelectorAll('#q-d button')).find(b=>b.textContent.includes('自訂答案'))`);
  await chrome.ev(`Array.from(document.querySelectorAll('#q-d button')).find(b=>b.textContent.includes('自訂答案')).click()`);
  await wait(`!!document.querySelector('#q-d textarea')`);
  await chrome.ev(`(()=>{const t=document.querySelector('#q-d textarea');t.value='自訂的新答案';t.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await chrome.click('#go-main');
  expect(await chrome.ev(`document.querySelector('#modal-root').textContent.includes('自訂的新答案')`), '未按使用直接完成時確認框保留輸入');
  await chrome.ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  packs.sheet.questions.push(question('r38-misc', { ask:'月月鮮烘的句子', row:{op:'misc', sourceQuote:'月月鮮烘準備新麵包'} }));
  await chrome.go(base + '/#/ask/sheet', shotWidth || 390); await wait(`!!document.querySelector('#u02-rows')`);
  expect(await chrome.ev(`!document.querySelector('[data-q7-card], [data-q7-open]')`), '確認單即使列在 optionalIds 也沒有入口');
  expect(await chrome.ev(`(()=>{const heading=[...document.querySelectorAll('#u02-rows h3')].find(h=>h.textContent.includes('對不上的句子'));const section=heading?.parentElement;return !!section && [...section.querySelectorAll('p')].some(p=>p.textContent===${JSON.stringify(N.ui.u02MiscHint)}) && !section.textContent.includes('其他雜項')})()`), 'R38 確認單顯示名稱表提示全文且沒有其他雜項');
  await chrome.go(base + '/#/ask/optional', shotWidth || 390); await wait(`!!document.querySelector('[data-q7-card="c"]')`);
  await chrome.click('[data-q7-card="c"]'); await chrome.click('[data-q7-reason="stale"]');
  await wait(`location.hash==='#/'`); await wait(`!!document.querySelector('[data-fact-closed="c"]')`);
  await chrome.ev(`document.querySelector('#fact-closed').open = true`);
  expect(await chrome.ev(`(()=>{const d=document.querySelector('#fact-closed details');return !!d&&!d.open&&d.querySelector('summary').textContent.includes('其餘')&&[...d.querySelectorAll('[data-fact-closed]')].every(e=>!e.checkVisibility())})()`), 'R5 其餘已收起題預設隱藏');
  await chrome.ev(`document.querySelector('#fact-closed details summary').click()`);
  await wait(`document.querySelector('#fact-closed details summary .btn')?.textContent==='收起'`);
  expect(await chrome.ev(`document.querySelector('#fact-closed details summary .btn')?.textContent==='收起'`), '展開後顯示收起');
  expect(await chrome.ev(`document.querySelector('#fact-closed details').open && [...document.querySelectorAll('#fact-closed details [data-fact-closed]')].every(e=>e.getClientRects().length>0)`), 'R5 全部查看展開其餘題目');
  expect(await chrome.ev(`document.querySelector('#fact-closed').innerText.includes('已收起') && document.querySelector('[data-fact-closed="c"]').innerText.includes('你在 11 月 13 日收起 · 內容已過時') && !document.querySelector('[data-fact-closed="c"]').innerText.includes('日 收起') && document.querySelector('[data-fact-closed="z"]').innerText.includes('Zero 收起 · 現有紀錄已是這個答案')`), '已收起區顯示收起者、日期及原因');
  await maybeShot('state-done');
  expect(await chrome.ev(`document.querySelector('[data-fact-closed="nodate"]').textContent.includes('你收起 · 事情已處理') && document.querySelector('[data-fact-closed="noreason"]').textContent.includes('Zero 收起') && !document.querySelector('[data-fact-closed="noreason"]').textContent.includes(' · ')`), '缺日期或原因時顯示後備字句');
  await chrome.click('[data-fact-closed="c"] button'); await wait(`!document.querySelector('[data-fact-closed="c"]')`);
  expect(calls.at(-1).body.op === 'questionReopen' && calls.at(-1).body.target === 'optional' && calls.at(-1).body.value.qid === 'c', '摺疊區取回使用正式介面');
  expect(await chrome.ev(`!document.querySelector('#q7-undo')`), '摺疊區取回後移除對應還原列');
  packs.big = { id: 'big', title: '多題舊事件', realEvent: { inputId: 'in-big' }, questions: Array.from({ length: 21 }, (_, i) => question('big' + i)) };
  await chrome.go(base + '/#/', shotWidth || 390); await wait(`!!document.querySelector('[data-todo="big"] [data-q7-open]')`);
  await chrome.click('[data-todo="big"] [data-q7-open]'); await chrome.click('[data-q7-reason="handled"]');
  await wait(`!document.querySelector('[data-todo="big"]')`);
  const batches = calls.filter(x => x.body.op === 'questionClose' && x.body.target === 'big');
  expect(batches.length === 2 && batches[0].body.value.qids.length === 20 && batches[1].body.value.qids.length === 1 && await chrome.ev(`document.querySelector('.u04-number').textContent==='3'`), '分批收起後顯示伺服器數字');
  packs.partial = { id:'partial', title:'部分拒絕', realEvent:{ inputId:'in-partial' }, questions:Array.from({length:21}, (_,i)=>question('p'+i)) };
  await chrome.go(base + '/#/', shotWidth || 390); await wait(`!!document.querySelector('[data-todo="partial"] [data-q7-open]')`);
  await chrome.click('[data-todo="partial"] [data-q7-open]'); await chrome.click('[data-q7-reason="handled"]');
  await wait(`document.querySelector('#toast').textContent.includes('這一批沒有收起') && document.querySelector('#q7-undo')?.textContent.includes('20 題')`);
  expect(await chrome.ev(`document.querySelector('#toast').textContent.includes('問題 p20') && !document.querySelector('#toast').textContent.includes('本次沒有收起任何題目') && document.querySelector('#q7-undo').textContent.includes('20 題')`), '第二批被拒時只說該批未收起');
  expect(!writes.some(x => x.url === '/api/submit') && chrome.errors.length === 0, '收起及取回沒有送答案，頁面沒有未處理錯誤');
  async function waitIntakes(n) { for (let i=0; i<80 && intakes.length<n; i++) await sleep(100); if (intakes.length<n) throw new Error('收件請求逾時'); }
  await chrome.click('#give-open');
  await chrome.ev(`(()=>{const t=document.querySelector('#quick-text');t.value='一般內容';t.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await chrome.click('#quick-send'); await waitIntakes(1); await wait(`!!document.querySelector('.give-receipt:not([hidden]) button')`);
  expect(!('type' in intakes[0]) && intakes[0].text==='一般內容', '不選類型時不送 type');
  await chrome.click('.give-receipt button');
  await chrome.ev(`(()=>{const d=new DataTransfer();d.items.add(new File(['內容'],'資料.txt',{type:'text/plain'}));const f=document.querySelector('#quick-files');f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await wait(`!document.querySelector('#quick-send').disabled`); await chrome.click('#quick-send'); await waitIntakes(2); await wait(`!!document.querySelector('.give-receipt:not([hidden]) button')`);
  expect(!('type' in intakes[1]) && intakes[1].files.length===1, '只附文件也不送 type');
  await chrome.click('.give-receipt button'); await chrome.click('#quick-adhoc');
  await chrome.ev(`(()=>{const t=document.querySelector('#quick-text');t.value='請處理';t.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await chrome.click('#quick-send'); await waitIntakes(3);
  expect(intakes[2].type==='adhoc', '已選類型照選擇送出');

  packs['r34-week'] = { id:'r34-week', title:'月月鮮烘每週訪問', askedAt:'2026-11-14', askedBy:'Zero', rhythm:{kind:'interview'}, questions:[
    question('w1', {ask:'月月鮮烘本週有甚麼進展？', kind:'text', value:null}),
    question('w2', {ask:'月月鮮烘下週有甚麼計劃？', kind:'text', value:null})
  ] };
  await chrome.go(base + '/#/ask/r34-week', shotWidth || 390); await wait(`!!document.querySelector('#q-w1 textarea')`);
  await chrome.ev(`(()=>{const t=document.querySelector('#q-w1 textarea');t.value='月月鮮烘草稿答案';t.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const draft = await chrome.ev(`(()=>{const key=Object.keys(localStorage).find(k=>k.startsWith('crewzero-ask-draft:r34-week:'));return {key, value:localStorage.getItem(key)}})()`);
  expect(!!draft.key && JSON.parse(draft.value).edits.w1 === '月月鮮烘草稿答案', 'R34 作答草稿包含 w1 答案');
  for (const q of packs['r34-week'].questions) q.closed = {status:'superseded', reasonKey:'interview', by:{from:'zero'}, at:'2026-11-14T10:00:00Z'};
  await chrome.send('Page.navigate', {url:'about:blank'});
  await chrome.go(base + '/#/ask/r34-week', shotWidth || 390); await wait(`!!document.querySelector('.u03-finished')`);
  expect(await chrome.ev(`localStorage.getItem(${JSON.stringify(draft.key)})`) === draft.value, 'R34 全部未答題收起後保留原草稿鍵及內容');
  for (const q of packs['r34-week'].questions) delete q.closed;
  await chrome.send('Page.navigate', {url:'about:blank'});
  await chrome.go(base + '/#/ask/r34-week', shotWidth || 390); await wait(`!!document.querySelector('#q-w1 textarea')`);
  expect(await chrome.ev(`document.querySelector('#q-w1 textarea').value === '月月鮮烘草稿答案' && !!document.querySelector('.u03-resume')`), 'R34 取回後 w1 文字框還原答案並顯示接續提示');
  packAnswers['r34-week'] = {w1:{value:'已答'}, w2:{value:'已答'}};
  await chrome.send('Page.navigate', {url:'about:blank'});
  await chrome.go(base + '/#/ask/r34-week', shotWidth || 390); await wait(`!!document.querySelector('.u03-finished')`);
  expect(await chrome.ev(`!Object.keys(localStorage).some(k=>k.startsWith('crewzero-ask-draft:r34-week:'))`), 'R34 沒有收起題且全部已答時清除草稿');

  // 恢復同一包已送出的工作，再讓狀態輪詢收到套用完成。
  for (const mode of ['closed', 'complete', 'sheet']) {
    const id = 'r38-' + mode, runId = 'run-' + id;
    const closed = mode !== 'complete';
    packs[id] = { id, title:'月月鮮烘每週記錄', ...(mode === 'sheet' ? {type:'changeList', sheet:{inputId:'in-' + id}} : {rhythm:{kind:'interview'}}), questions:[
      question('w1', {ask:'月月鮮烘本週有甚麼進展？', kind:'text', value:null, ...(closed ? {closed:{status:'superseded', reasonKey:'interview', by:{from:'zero'}, at:'2026-11-14T10:00:00Z'}} : {})}),
      question('w2', {ask:'月月鮮烘下週有甚麼計劃？', kind:'text', value:null})
    ] };
    packAnswers[id] = {w2:{value:'月月鮮烘已送出的答案'}, ...(closed ? {} : {w1:{value:'月月鮮烘已送出的答案'}})};
    const draftKey = 'crewzero-ask-draft:' + id + ':sample-hash';
    const saved = {savedAt:Date.now(), edits:{w1:'月月鮮烘未送出的草稿'}, sent:{runId, total:1, adopted:0, blank:0}};
    await chrome.ev(`localStorage.setItem(${JSON.stringify(draftKey)}, ${JSON.stringify(JSON.stringify(saved))})`);
    statusRuns = [{id:runId, ref:id, state:'running', steps:[]}];
    await chrome.send('Page.navigate', {url:'about:blank'});
    await chrome.go(base + '/#/ask/' + id, shotWidth || 390);
    await wait(`document.querySelector('.u03-finished h2')?.textContent === ${JSON.stringify(N.ui.a2Processing)}`);
    if (mode === 'sheet') sheetResults[id] = {at:'2026-11-14T10:00:00Z', changed:[], invalid:[]};
    statusRuns = [{id:runId, ref:id, state:'done', steps:[{key:'applied', state:'done'}]}];
    await wait(`document.querySelector('.u03-finished h2')?.textContent === ${JSON.stringify(N.ui.u03Done)}`);
    const result = await chrome.ev(`localStorage.getItem(${JSON.stringify(draftKey)})`);
    if (closed) expect(!!result && JSON.parse(result).edits.w1 === '月月鮮烘未送出的草稿', 'R38 ' + mode + ' 套用後保留已收起未答題的草稿');
    else expect(result === null && await chrome.ev(`!Object.keys(localStorage).some(k=>k.startsWith(${JSON.stringify('crewzero-ask-draft:' + id + ':')}))`), 'R38 沒有收起題且全部已答時套用後清草稿');
  }
  statusRuns = [];

} finally {
  if (chrome) chrome.close();
  await new Promise(resolve => server.close(resolve));
}
