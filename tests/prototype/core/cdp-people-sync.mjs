// F01b：名單整理題類別、團隊欄位、草稿及送出格式；主線執行。
// 用法：node cdp-people-sync.mjs <chrome> <輸出資料夾> <原型資料夾> <假 adapter（不用）> <port>
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { freshTestOut } from '../lib/out-guard.mjs';
import { openChrome, sleep } from '../lib/cdp-lib.mjs';

const [CHROME, OUT, PROTO, , PORT_ARG] = process.argv.slice(2);
const PORT = Number(PORT_ARG), BASE = 'http://127.0.0.1:' + PORT;
const N = createRequire(import.meta.url)(path.join(PROTO, 'names.js'));
const kinds = ['customer', 'partner', 'investor', 'advisor', 'team'];
const add = kind => ({ text: N.t('newActorYes', { k: N.dash['ppl_kind_' + kind] }), ...(kind === 'partner' ? { rec: true } : {}), ...(kind === 'team' ? { needs: ['role', 'teamType'] } : {}), apply: { op: 'addActor', mode: 'add', item: { name: '陳小姐', actorKind: kind } } });
const fix = kind => ({ text: N.t('peopleSyncKindYes', { b: N.dash['ppl_kind_' + kind] }), ...(kind === 'partner' ? { rec: true } : {}), ...(kind === 'team' ? { needs: ['role', 'teamType'] } : {}), apply: { op: 'fixKind', id: 'pr-1', kind } });
const pack = { id: 'f01b-people', title: '名單整理測試', askedBy: 'Zero', askedAt: '2026-11-13T12:00:00Z', peopleSync: { key: 'test' }, questions: [
  { id: 'add', ask: '加入名單？', kind: 'choice', effect: 'now', options: [...['partner', ...kinds.filter(k => k !== 'partner')].map(add), { text: N.ui.newActorNo, apply: { op: 'keep' } }], value: add('partner').text },
  { id: 'fix', ask: '改變類別？', kind: 'choice', effect: 'now', options: [{ text: N.t('peopleSyncKindNo', { a: N.dash.ppl_kind_advisor }), apply: { op: 'keepKind', id: 'pr-1', kind: 'advisor' } }, fix('partner'), ...['customer', 'investor', 'team'].map(fix)], value: fix('partner').text }
] };
const variant = { ...pack, id: 'f01b-variant', questions: [ { ...pack.questions[0], options: [{ text:N.t('newActorAlias', { n:'陳先生' }), rec:true, apply:{ op:'addActor', mode:'alias', aliasOf:'pr-1' } }, ...pack.questions[0].options] }, { ...pack.questions[1], options: [{ ...pack.questions[1].options[0], apply:{ op:'keepKind', id:'pr-1' } }, { ...fix('team'), rec:true, apply:{ ...fix('team').apply, role:'營運主管', teamType:'fulltime' } }, fix('partner')], value: fix('team').text } ] };
const event = { id: 'f01b-event', title: '事件題測試', askedBy: 'Zero', askedAt: pack.askedAt, realEvent: {}, questions: [{ id: 'event', ask: '事件加入名單？', kind: 'choice', effect: 'now', options: [{ text: add('partner').text, rec: true, apply: add('partner').apply }, { text: N.ui.newActorNo, apply: { op: 'keep' } }], value: add('partner').text }] };
let submitted = null, roleReject = false;
freshTestOut(OUT);
const server = http.createServer((req, res) => {
  const url = new URL(req.url, BASE), json = (x, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(x)); };
  if (url.pathname === '/api/status') return json({ ok: true, company: { ready: true, confirmed: true }, today: '2026-11-13', helpInFlight: [], pending: [], runs: [] });
  if (url.pathname === '/api/ask') return json({ ok: true, pack: url.searchParams.get('id') === event.id ? event : url.searchParams.get('id') === variant.id ? variant : pack, answers: {}, hash: 'f01b-test' });
  if (url.pathname === '/api/submit') { let data = ''; req.on('data', x => data += x); req.on('end', () => { submitted = JSON.parse(data); if (roleReject) return json({ error:'role-too-long' }, 400); json({ ok: true, file: 'test.md', receivedAt: '2026-11-13T12:00:00Z' }); }); return; }
  if (url.pathname.startsWith('/api/')) return json({ ok: true });
  const target = path.resolve(PROTO, '.' + decodeURIComponent(url.pathname));
  if (!target.startsWith(path.resolve(PROTO) + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('Content-Type', target.endsWith('.js') ? 'text/javascript' : target.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream'); fs.createReadStream(target).pipe(res);
});
const results = [], check = (name, pass, info) => results.push({ name, pass: !!pass, info });
let chrome;
try {
  await new Promise(resolve => server.listen(PORT, '127.0.0.1', resolve));
  chrome = await openChrome(CHROME, path.join(OUT, 'profile'), PORT + 1);
  const shotWidth = process.env.CZ_SHOT_DIR && [390, 1440].includes(Number(process.env.CZ_SHOT_W)) ? Number(process.env.CZ_SHOT_W) : undefined;
  async function maybeShot(name, full = true) {
    if (!process.env.CZ_SHOT_DIR) return;
    let timer, cancelled = false;
    try {
      await Promise.race([(async () => {
        await sleep(400);
        const size = await chrome.ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
        if (cancelled) return;
        const opts = { format:'png', ...(full ? {captureBeyondViewport:true, clip:{x:0,y:0,width:size.width,height:size.height,scale:1}} : {}) };
        const image = await chrome.send('Page.captureScreenshot', opts);
        if (cancelled) return;
        fs.mkdirSync(process.env.CZ_SHOT_DIR, {recursive:true});
        fs.writeFileSync(path.join(process.env.CZ_SHOT_DIR, name+'-'+size.width+'.png'), Buffer.from(image.data,'base64'));
      })(), new Promise((_, reject) => { timer=setTimeout(() => reject(new Error('timeout')), 20000); })]);
    } catch { cancelled = true; console.log('SHOT FAILED '+name); } finally { clearTimeout(timer); }
  }

  const ev = e => chrome.ev(e), go = id => chrome.go(BASE + '/ask.html#/ask/' + id, shotWidth || 1440);
  const setRole = async (id, value) => ev(`(()=>{const e=document.querySelector('#people-role-${id}');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await go(pack.id);
  check('按選項類別顯示保持原類別', await ev(`document.querySelector('#q-fix').textContent.includes('對，保持「顧問或協助者」')`));
  check('尚未選擇的名單題標為未答', await ev(`document.querySelector('#q-add .dq-head').textContent.includes('未答')`));
  check('五類及建議次序，沒有預選', await ev(`(()=>{const c=document.querySelector('#q-add');return c.querySelectorAll('[data-people-kind]').length===5 && c.querySelector('[data-people-kind]').dataset.peopleKind==='partner' && c.querySelector('[data-people-kind]').textContent.includes('★ Zero 建議') && !c.querySelector('[aria-pressed=true]')})()`));
  check('改類別其他選項預設收起', await ev(`document.querySelector('#q-fix').textContent.includes('改為其他類別…') && !document.querySelector('#q-fix').textContent.includes('改為團隊成員')`));
  await ev(`Array.from(document.querySelectorAll('#q-fix button')).find(b=>b.textContent.trim().startsWith('對，保持')).click()`);
  await ev(`document.querySelector('#q-add [data-people-kind=team]').click()`);
  check('團隊欄位沒有預選，缺角色時未答完', await ev(`!!document.querySelector('#people-role-add') && document.querySelectorAll('#q-add [data-team-type]').length===4 && !document.querySelector('#q-add [data-team-type][aria-pressed=true]') && document.querySelector('[data-people-error=add]').textContent.includes('角色')`));
  await ev(`document.querySelector('#go-main').click()`);
  check('缺資料不能進入送出確認', await ev(`document.querySelector('#go-main').disabled && !document.querySelector('#do-confirm') && document.querySelector('#r49-why')?.textContent===window.SOS_NAMES.t('r49NowOne',{q:'加入名單？'})`));
  await setRole('add', '電話 91234567');
  check('電話被阻擋', await ev(`document.querySelector('[data-people-error=add]').textContent.includes('電話')`));
  await setRole('add', '營運 a@b.com');
  check('電郵被阻擋', await ev(`document.querySelector('[data-people-error=add]').textContent.includes('電郵')`));
  await setRole('add', 'Node.js 工程師');
  check('一般職稱不被網址檢查誤擋', await ev(`!document.querySelector('[data-people-error=add]').textContent.includes('電郵')`));
  await ev(`document.querySelector('#go-main').click()`);
  check('角色合格但未選成員類別仍不能完成', await ev(`!document.querySelector('#do-confirm') && document.querySelector('[data-people-error=add]').textContent.includes('成員類別')`));
  await setRole('add', '角'.repeat(41));
  check('超過 40 字被阻擋', await ev(`document.querySelector('[data-people-error=add]').textContent.includes('40')`));
  await setRole('add', '  營運  ');
  await ev(`document.querySelector('#q-add [data-team-type=fulltime]').click()`);
  check('資料齊全後題卡標為已答', await ev(`document.querySelector('#q-add .dq-head').textContent.includes('已答')`));
  await chrome.send('Page.reload'); await sleep(1000);
  await ev(`document.querySelector('.u03-summary button')?.click()`);
  check('角色和成員類別由草稿還原', await ev(`document.querySelector('#people-role-add').value==='  營運  ' && document.querySelector('#q-add [data-team-type=fulltime]').getAttribute('aria-pressed')==='true'`));
  await ev(`Array.from(document.querySelectorAll('#q-fix button')).find(b=>b.textContent.includes('改為其他類別…')).click()`);
  await maybeShot('12-f01f02-correction-buttons-people');
  await ev(`Array.from(document.querySelectorAll('#q-fix button')).find(b=>b.textContent.trim()==='改為團隊成員').click()`);
  check('其他類別的團隊成員也展開欄位', await ev(`!!document.querySelector('#people-role-fix')`));
  await setRole('fix', '包裝');
  await ev(`document.querySelector('#q-fix [data-team-type=contractor]').click()`);
  await ev(`document.querySelector('#go-main').click()`);
  check('資料齊全可進入送出確認', await ev(`!!document.querySelector('#do-confirm')`));
  check('確認框列出角色及成員類別', await ev(`document.querySelector('#modal-root').textContent.includes('營運') && document.querySelector('#modal-root').textContent.includes('全職') && document.querySelector('#modal-root').textContent.includes('包裝') && document.querySelector('#modal-root').textContent.includes('外判')`));
  const preview = await ev(`document.querySelector('#modal-root pre.file').textContent`);
  const firstMatch = /```json\s*([\s\S]*?)\s*```/.exec(preview), first = firstMatch && JSON.parse(firstMatch[1]);
  check('加入及改類別答案均包含去空白角色及成員類別', first && first.answers[0].role === '營運' && first.answers[0].teamType === 'fulltime' && first.answers[1].role === '包裝' && first.answers[1].teamType === 'contractor', first && first.answers);
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await ev(`document.querySelector('#q-add [data-people-kind=partner]').click()`);
  roleReject = true; await ev(`document.querySelector('#go-main').click()`);
  await ev(`document.querySelector('#do-confirm').click()`); await sleep(300);
  check('伺服器拒收過長角色時回到角色欄並顯示錯誤', await ev(`document.activeElement?.id==='people-role-fix' && document.querySelector('[data-people-error=fix]').textContent.includes('角色最多 40 字')`));
  roleReject = false; await ev(`document.querySelector('#go-main').click()`);
  await ev(`document.querySelector('#do-confirm').click()`); await sleep(300);
  const match = submitted && /```json\s*([\s\S]*?)\s*```/.exec(submitted.text), reply = match && JSON.parse(match[1]);
  check('改選非團隊類別後送出不帶團隊資料', reply && !('role' in reply.answers[0]) && !('teamType' in reply.answers[0]) && reply.answers[1].teamType === 'contractor', reply && reply.answers);
  await go(event.id);
  check('事件題維持兩個原有選項，沒有團隊欄位', await ev(`document.querySelectorAll('#q-event .opt').length===2 && !document.querySelector('#q-event .people-fields') && !document.querySelector('#q-event [data-people-kind]')`));
  await go(variant.id);
  check('別名建議只顯示一個建議標記', await ev(`document.querySelectorAll('#q-add .badge-ai').length===1 && document.querySelector('#q-add').textContent.includes('另一個對象')`));
  check('缺少類別時保留原選項文字', await ev(`document.querySelector('#q-fix').textContent.includes(${JSON.stringify(N.t('peopleSyncKindNo', { a: N.dash.ppl_kind_advisor }))})`));
  await ev(`document.querySelector('#q-add [data-people-kind=partner]').click()`);
  check('選另一個對象後仍只有一個建議標記', await ev(`document.querySelectorAll('#q-add .badge-ai').length===1 && document.querySelector('#q-add').textContent.includes('另一個對象，加入聯絡人，類別：')`));
  await ev(`Array.from(document.querySelectorAll('#q-fix button')).find(b=>b.textContent.trim().startsWith('改為團隊成員')).click()`);
  check('建議團隊成員預填角色和類別', await ev(`document.querySelector('#people-role-fix').value==='營運主管' && document.querySelector('#q-fix [data-team-type=fulltime]').getAttribute('aria-pressed')==='true'`));
  check('頁面沒有腳本錯誤', chrome.errors.length === 0, chrome.errors);
} catch (e) { check('瀏覽器測試執行', false, String(e && e.stack || e)); }
finally { if (chrome) chrome.close(); await new Promise(resolve => server.close(resolve)); }
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.pass ? '' : '\n      ' + JSON.stringify(r.info ?? '')));
console.log(`${results.filter(r => r.pass).length}/${results.length} passed`);
process.exitCode = results.every(r => r.pass) ? 0 : 1;
