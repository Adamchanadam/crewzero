// 首頁業務主線頁面：以真實伺服器及瀏覽器核對下一個對外動作卡、暫緩、輸入區不被輪詢清走、手機版面。
// 用法：node main-line-page-test.mjs <chrome> <輸出> <原型> <假 adapter> <port>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { freshTestOut } from '../lib/out-guard.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';
import { certify, seedCompany, usePass } from '../lib/testkit.mjs';

const [CHROME, OUT, PROTO, ADAPTER, PORT_ARG] = process.argv.slice(2);
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
const PORT = Number(PORT_ARG), BASE = 'http://127.0.0.1:' + PORT, DATA = path.join(OUT, 'data');
const results = [], ok = (name, pass, info) => results.push({ name, pass: !!pass, info });
const waitFor = async (fn, ms = 10000) => { const until = Date.now() + ms; while (Date.now() < until) { try { const v = await fn(); if (v) return v; } catch { } await sleep(200); } return null; };
freshTestOut(OUT); fs.mkdirSync(OUT, { recursive: true });
const server = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(PORT)], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1' }, stdio: 'ignore', windowsHide: true });
const pack = (id, title, extra = {}) => ({ format: 'startup-os.ask/0.1', id, title, askedBy: 'AI', askedAt: new Date().toISOString(), questions: [{ id: 'q1', ask: title + '？', kind: 'choice', effect: 'now', options: [{ text: '甲', rec: true }, { text: '乙' }], value: '甲', priority: 1, why: '測試理由' }], ...extra });
let c;
try {
  await usePass(BASE);
  await certify(BASE);
  seedCompany(DATA, PROTO);
  fs.mkdirSync(path.join(DATA, 'ledger'), { recursive: true }); fs.mkdirSync(path.join(DATA, 'asks'), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'ledger', 'confirmed.json'), JSON.stringify({ confirmedAt: new Date().toISOString() }));
  fs.writeFileSync(path.join(DATA, 'ledger', 'state.json'), JSON.stringify({ company: { name: '測試公司', initials: '測試', nextExternalAction: { text: '約見第一位客戶', milestoneId: 'm1' }, rhythm: { runCadence: 'weekly', runTime: '21:00', interviewWeekday: 1, runCapMinutes: 30 } }, milestones: [{ id: 'm1', title: '第一站', short: '第一站', event: '第一位客戶書面答覆', order: 1, state: 'active', pathStatus: 'confirmed', lineId: 'main' }], interviews: { nextOn: '2099-01-05', applied: {} }, tasks: [], events: [] }));
  for (const p of [pack('ask-main-a', '主線問題甲'), pack('ask-main-b', '主線問題乙'), pack('ask-optional', '可選問題', { questions:[{id:'q-opt',ask:'可再補充甚麼？',kind:'choice',options:[{text:'甲'}],value:'甲'}] }), pack('ask-brain', '對打回應', { todoType: 'decision', debate: { kind: 'response', matchId: 'D1' }, brainItem: 'wargame' }), pack('ask-judge', '紅藍對打：需要你決定的事', { todoType: 'decision', brainItem: 'wargame' })]) fs.writeFileSync(path.join(DATA, 'asks', p.id + '.json'), JSON.stringify(p));
  c = await openChrome(CHROME, path.join(OUT, 'profile'), PORT + 1); await usePass(BASE, c);
  const text = sel => c.ev(`(document.querySelector(${JSON.stringify(sel)})||{}).innerText||''`);
  await c.go(BASE + '/#/', 1440, 2500);
  const card = await waitFor(async () => { const t = await text('#next-action'); return t.includes('約見第一位客戶') ? t : null; });
  ok('下一個對外動作有已完成、改期、取消此動作', card && ['已完成', '改期', '取消此動作'].every(x => card.includes(x)), card);
  const top = await c.ev(`(()=>{const a=document.querySelector('#next-action').getBoundingClientRect().top,b=document.querySelector('#next-list').getBoundingClientRect().top;return a>b})()`);
  ok('下一個對外動作排在待決清單之後', top, null);
  ok('主色按鈕只在頁頂交給 Zero 送出、主線卡、待決列、生意大腦作答及開工入口出現', await c.ev(`(()=>{const visible=[...document.querySelectorAll('#app .btn.primary')].filter(b=>b.offsetParent);const rows=[...document.querySelectorAll('#next-list .row')];return visible.every(b=>b.matches('#quick-input > .give-bar > button:last-child')||b.closest('#next-action')||b.id==='run-now'||b.closest('#next-list .row'))&&rows.every(r=>r.querySelectorAll('.btn.primary').length<=1)})()`), await c.ev(`[...document.querySelectorAll('#app .btn.primary')].filter(b=>b.offsetParent).map(b=>b.textContent)`));
  ok('隱藏中的新日期欄及確定按鈕不顯示', !(await text('#next-action')).includes('確定新日期'), await text('#next-action'));
  const rows = await c.ev(`[...document.querySelectorAll('#next-list [data-todo]')].map(r=>r.dataset.todo)`);
  ok('對打回應不在待決清單，裁判決定題留在清單，生意大腦入口指向專頁', !rows.includes('ask-brain') && rows.includes('ask-judge') && await c.ev(`!!document.querySelector('#brain-row a[href="/dashboard/brain"]')`), rows);
  ok('不計數的問題包只在可再補充並可直達該題', !rows.includes('ask-optional') && await c.ev(`!!document.querySelector('#u04-optional [data-optional="q-opt"] a[href="#/ask/ask-optional/q-opt"]')`));
  ok('生意大腦待處理有一行入口（可收入其他待決事項）', await c.ev(`(()=>{const r=document.querySelector('#brain-row'),a=r&&r.querySelector('a');return !!r&&/生意大腦/.test(r.textContent||'')&&a&&a.getAttribute('href')==='/dashboard/brain'})()`), await c.ev(`(document.querySelector('#brain-row')||{}).textContent||null`));
  ok('頁腳保留情景演練、紅藍對打及系統設定，舊功能卡已移除', await c.ev(`(()=>{const p=document.querySelector('#foot-practice'),d=document.querySelector('#foot-debate'),setup=document.querySelector('.desk-foot a[href="#/setup"]');return !!p&&p.getAttribute('href')==='#/practice'&&!!d&&d.getAttribute('href')==='#/debate'&&!!setup&&!document.querySelector('#practice-card,#debate-card,#brain-line,#tell-help')})()`));

  await c.click('#next-done');
  ok('已完成只預填文字，不預填日期', await c.ev(`document.querySelector('#quick-text').value==='約見第一位客戶' && document.querySelector('#quick-date').value===''`));
  await c.click('#quick-cancel');
  // 輸入區：輪詢重畫不可清走正在輸入的字
  await c.click('#give-open');
  ok('展開交事框後日期及附件欄可用', await c.ev(`!document.querySelector('#tell-form').hidden && !!document.querySelector('#quick-date') && !!document.querySelector('#quick-files')`), null);
  await c.click('#quick-adhoc');
  await c.ev(`document.querySelector('#quick-text').focus()`); await c.send('Input.insertText', { text: '客戶來電改期。' });
  await sleep(9500);
  ok('輸入中等候輪詢，文字及類型不被清走', await c.ev(`document.querySelector('#quick-text').value==='客戶來電改期。'&&document.querySelector('#quick-adhoc').getAttribute('aria-pressed')==='true'&&document.querySelector('#quick-order').getAttribute('aria-pressed')==='false'`), await c.ev(`document.querySelector('#quick-text').value`));
  await c.ev(`document.activeElement.blur()`);
  await sleep(9500);
  ok('失焦後有未送出內容，文字仍保留', await c.ev(`document.querySelector('#quick-text').value==='客戶來電改期。'`), await c.ev(`document.querySelector('#quick-text').value`));
  await c.click('#quick-adhoc');
  ok('日期預設空白', await c.ev(`document.querySelector('#quick-date').value === ''`));
  await c.ev(`window.__u05fetch=window.fetch;window.__u05body=null;window.fetch=function(u,o){if(String(u).includes('/api/intake'))window.__u05body=JSON.parse(o.body);return window.__u05fetch.apply(this,arguments)}`);
  // 暫停外殼消費，以便讀回兩份收件筆記。
  const dateLock = path.join(DATA, 'ledger', '.lock');
  fs.writeFileSync(dateLock, String(process.pid), { flag: 'wx' });
  const assumedNote = () => fs.readdirSync(path.join(DATA, 'founder', 'inbox')).filter(f => /-note-event\.md$/.test(f)).some(f => /"dateAssumed":true/.test(fs.readFileSync(path.join(DATA, 'founder', 'inbox', f), 'utf8')));
  await c.ev(`(()=>{const t=document.querySelector('#quick-text');t.value='客戶來電改期，日期待定。';t.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await c.click('#quick-send');
  ok('沒有日期送出：不帶日期並以假定日期收件', !!(await waitFor(async () => await c.ev(`window.__u05body && !('date' in window.__u05body) && !!document.querySelector('.give-receipt button')`) && assumedNote(), 5000)));
  await c.click('.give-receipt button');
  await c.ev(`document.querySelector('#quick-text').focus()`); await c.send('Input.insertText', { text: '記不起日期的客戶會面。' });
  await c.click('#quick-date-unsure');
  ok('記不起：清空日期並顯示假定說明', await c.ev(`!document.querySelector('#quick-date').value && document.querySelector('#quick-date-note b').textContent==='日期屬假定。'`));
  await c.ev(`window.__u05body=null`);
  await c.click('#quick-send');
  ok('記不起送出：不帶日期並以假定日期收件', !!(await waitFor(async () => await c.ev(`window.__u05body && !('date' in window.__u05body) && !!document.querySelector('.give-receipt button')`) && fs.readdirSync(path.join(DATA, 'founder', 'inbox')).filter(f => /-note-event\.md$/.test(f) && /"dateAssumed":true/.test(fs.readFileSync(path.join(DATA, 'founder', 'inbox', f), 'utf8'))).length >= 2, 5000)));
  fs.unlinkSync(dateLock);
  await c.click('.give-receipt button');
  await c.ev(`document.querySelector('#quick-text').focus()`); await c.send('Input.insertText', { text: '客戶來電改期。' });
  await c.ev(`window.__realDate=Date;window.Date=class extends window.__realDate { constructor(...a){super(...(a.length?a:[2001,0,1]))} }`);
  await c.click('#quick-date-today');
  ok('選今日：採用伺服器日期並顯示已選擇', await c.ev(`document.querySelector('#quick-date').value===window.SOS_DESK.giveState.status.today && document.querySelector('#quick-date-today').getAttribute('aria-pressed')==='true'`));
  await c.click('#quick-date-today');
  ok('今日再次按下會取消', await c.ev(`!document.querySelector('#quick-date').value && document.querySelector('#quick-date-today').getAttribute('aria-pressed')==='false'`));
  await c.click('#quick-date-today');
  await c.ev(`window.Date=window.__realDate`);
  await c.click('#quick-send');
  const sent = await waitFor(() => fs.readdirSync(path.join(DATA, 'founder', 'inbox')).concat(fs.existsSync(path.join(DATA, 'archive')) ? fs.readdirSync(path.join(DATA, 'archive')) : []).find(f => /-note-event\.md$/.test(f)));
  ok('送出後產生事件輸入，並清空輸入', !!sent && (await c.ev(`document.querySelector('#quick-text').value`)) === '', sent);
  ok('送出後有可見的即時下一步：#quick-track 連到查看回饋', !!(await waitFor(() => c.ev(`(()=>{const a=document.querySelector('#quick-track');return a&&a.offsetParent&&a.getAttribute('href').startsWith('/#/feedback/in-')})()`), 5000)), await text('#quick-note'));
  await c.ev(`document.activeElement.blur()`);
  const statePath = path.join(DATA, 'ledger', 'state.json');
  const changedState = JSON.parse(fs.readFileSync(statePath, 'utf8')); changedState.company.nextExternalAction.text = '輪詢更新後的對外動作'; fs.writeFileSync(statePath, JSON.stringify(changedState));
  ok('送出後首頁會恢復輪詢並讀回伺服器變化', !!(await waitFor(async () => (await text('#next-action')).includes('輪詢更新後的對外動作'), 40000)), await text('#next-action'));
  ok('「最近交給 Zero 的事」列出剛送出的事，並只提供查看回饋', !!(await waitFor(() => c.ev(`!![...document.querySelectorAll('#recent-list li')].find(li=>li.textContent.includes('客戶來電改期')&&li.querySelector('[data-feedback]')&&!li.querySelector('[data-answer]'))`), 20000)), await c.ev(`(document.querySelector('#recent-inputs')||{}).innerText`));

  fs.writeFileSync(path.join(DATA, 'fake-mode.txt'), 'note:fail\n');
  const inputIds = new Set((JSON.parse(fs.readFileSync(path.join(DATA, 'ledger', 'state.json'), 'utf8')).inputs || []).map(x => x.id));
  await c.click('.give-receipt button');
  await c.click('#quick-adhoc');
  await c.ev(`document.querySelector('#quick-text').focus()`); await c.send('Input.insertText', { text: '測試失敗交辦。' });
  await c.click('#quick-send');
  const failedInput = await waitFor(async () => {
    const home = await (await fetch(BASE + '/api/home')).json();
    return (home.inputs || []).find(x => !inputIds.has(x.id) && x.status && x.status.code === 'failed') || null;
  }, 40000);
  // 頁面在輸入欄有焦點時不重畫（免得清走正在輸入的字）；同一網址 go 不會重新載入，所以先移走焦點再真正重新載入
  await c.ev('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
  await c.send('Page.reload', { ignoreCache: true }); await sleep(2000);
  const failedRow = await waitFor(() => c.ev(`(()=>{const r=document.querySelector('[data-failed-input="${failedInput && failedInput.id}"]'),a=r&&r.querySelector('a'),b=r&&r.querySelector('button');return r&&a?{id:r.dataset.failedInput,href:a.getAttribute('href'),text:a.textContent,retry:b&&b.textContent}:null})()`), 10000);
  ok('有失敗交辦時顯示待決列，並連到該交辦的回饋卡', failedInput && failedRow && failedRow.id === failedInput.id && failedRow.href === '#/feedback/' + failedInput.id && failedRow.text === N.ui.failedGo && failedRow.retry === N.ui.u04Retry, { failedInput: failedInput && failedInput.id, failedRow });

  // 改期、暫緩、取消此動作：即時生效
  await c.send('Page.reload'); await waitFor(() => c.ev(`!!document.querySelector('#next-reschedule')`));
  await c.click('#next-reschedule');
  await c.ev(`document.querySelector('#next-new-date').value='2099-02-03'`);
  const t0 = Date.now(); await c.click('#next-save-date');
  const moved = await waitFor(async () => (await text('#next-action')).includes('2 月 3 日'), 5000);
  ok('改期：5 秒內顯示新日期，不用等 AI', !!moved, { ms: Date.now() - t0, card: await text('#next-action') });
  const beforeSnooze = await c.ev(`document.querySelector('#next-list [data-todo]').dataset.todo`);
  const snoozeClass = await c.ev(`[...document.querySelectorAll('#next-list [data-todo] button')].find(b=>/暫緩/.test(b.textContent)).className`);
  ok('「暫緩 7 天」是淡色文字按鈕', snoozeClass === 'btn link quiet', snoozeClass);
  await c.ev(`[...document.querySelectorAll('#next-list [data-todo]')[0].querySelectorAll('button')].find(b=>/暫緩/.test(b.textContent)).click()`);
  ok('暫緩：項目移入「已暫緩」', !!(await waitFor(() => c.ev(`!!document.querySelector('#snoozed')&&document.querySelector('#next-list [data-todo]').dataset.todo!==${JSON.stringify(beforeSnooze)}`))), beforeSnooze);
  await c.click('#next-cancel');
  ok('取消後出現還原', !!(await waitFor(() => c.ev(`!!document.querySelector('#next-restore')`))), await text('#next-action'));
  await c.ev(`(()=>{const f=window.fetch;window.fetch=function(u,o){if(String(u).includes('/api/founder-op')&&o&&JSON.parse(o.body).op==='restore')return Promise.resolve(new Response(JSON.stringify({message:'測試還原被拒'}),{status:400,headers:{'Content-Type':'application/json'}}));return f.apply(this,arguments)};})()`);
  await c.click('#next-restore');
  ok('還原遭伺服器拒絕時顯示錯誤', !!(await waitFor(() => c.ev(`document.querySelector('#toast')?.textContent.includes('測試還原被拒') && !!document.querySelector('#next-restore')`))), await text('#toast'));
  ok('取消此動作：卡變「待你定」並附建議', !!(await waitFor(async () => { const t = await text('#next-action'); return t.includes('待你定') && t.includes('第一位客戶書面答覆') ? t : null; })), await text('#next-action'));
  await c.click('#next-text'); await c.send('Input.insertText', { text: '未送出的客戶會面安排' });
  await c.ev(`(()=>{const d=document.querySelector('#next-date');d.value='2099-02-07';d.dispatchEvent(new Event('input',{bubbles:true}));document.activeElement.blur()})()`);
  await sleep(9500);
  ok('待你定草稿失焦後不會被輪詢清走', await c.ev(`document.querySelector('#next-text').value==='未送出的客戶會面安排'&&document.querySelector('#next-date').value==='2099-02-07'`), await c.ev(`({text:document.querySelector('#next-text').value,date:document.querySelector('#next-date').value})`));
  await c.click('#next-adopt');
  ok('採用建議：成為新的下一個對外動作', !!(await waitFor(async () => (await text('#next-action h2')).includes('第一位客戶書面答覆'))), await text('#next-action'));
  await c.click('#next-reschedule');
  await c.ev(`(()=>{const d=document.querySelector('#next-new-date');d.value='2099-02-08';d.dispatchEvent(new Event('input',{bubbles:true}));document.activeElement.blur()})()`);
  await sleep(9500);
  ok('改期欄草稿及已打開狀態失焦後不會被輪詢清走', await c.ev(`document.querySelector('#next-new-date').value==='2099-02-08'&&!document.querySelector('#next-new-date').hidden&&!document.querySelector('#next-save-date').hidden&&document.querySelector('#next-reschedule').hidden`), await c.ev(`({date:document.querySelector('#next-new-date').value,open:!document.querySelector('#next-new-date').hidden})`));

  // 手機
  await c.go(BASE + '/?m=1#/', 390, 2000); await c.send('Page.reload');
  await waitFor(() => c.ev(`!!document.querySelector('#next-done')`));
  const phone = await c.ev(`(()=>{const b=document.querySelector('#next-list .row .btn.primary');return {w:document.documentElement.scrollWidth,bottom:b?Math.round(b.getBoundingClientRect().bottom):null,h:innerHeight}})()`);
  ok('手機寬度：無橫向捲動，清單首列主按鈕在第一屏', phone.w <= 390 && phone.bottom != null && phone.bottom <= phone.h, phone);
  ok('瀏覽器沒有程式錯誤', !c.errors.length, c.errors);
} catch (error) {
  ok('測試程式出錯', false, String(error?.stack || error));
} finally {
  try { c?.close(); } catch { }
  try { server.kill(); } catch { }
}
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '\n      ' + JSON.stringify(r.info || null).slice(0, 900)));
console.log(`\n${results.filter(r => r.pass).length}/${results.length} passed`);
process.exit(results.every(r => r.pass) ? 0 : 1);
