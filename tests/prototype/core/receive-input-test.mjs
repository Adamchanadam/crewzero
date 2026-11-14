// 統一收件的伺服器驗收；埠由測試總入口分配。
// 用法：node receive-input-test.mjs <原型資料夾> <輸出資料夾> <port> <假 adapter>
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { assertTestOut } from '../lib/out-guard.mjs';
import { usePass, certifyDirect, seedCompany } from '../lib/testkit.mjs';

const [PROTO, OUT, PORT, ADAPTER] = process.argv.slice(2);
if (!PROTO || !OUT || !PORT || !ADAPTER) throw new Error('需要原型資料夾、輸出資料夾、埠及假 adapter');
assertTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const DATA = fs.mkdtempSync(path.join(OUT, 'receive-input-'));
const BASE = 'http://127.0.0.1:' + PORT;
const results = [];
const ok = (name, pass, info = '') => results.push({ name, pass: !!pass, info });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const writeJSON = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); };
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
seedCompany(DATA, PROTO);
writeJSON(path.join(DATA, 'ledger', 'confirmed.json'), { confirmedAt: new Date().toISOString() });
writeJSON(path.join(DATA, 'ledger', 'state.json'), { company: { actors: [{ id: 'pc-1', name: '測試客戶' }, { id: 'pc-2', name: '另一客戶' }] }, inputs: [], tasks: [], events: [] });
fs.writeFileSync(path.join(DATA, 'ledger', '.lock'), String(process.pid));
await certifyDirect(DATA, PROTO, ADAPTER);
const server = spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(PORT)], { cwd: PROTO, env: { ...process.env, SOS_DATA: DATA, SOS_ADAPTER: ADAPTER, SOS_NO_OPEN: '1' }, stdio: 'ignore', windowsHide: true });
const post = async (route, body, chat = false) => {
  const headers = { 'Content-Type': 'application/json', ...(chat ? {} : { Origin: BASE }) };
  const response = await fetch(BASE + route, { method: 'POST', headers, body: JSON.stringify(body) });
  return { code: response.status, json: await response.json() };
};
const intake = body => post('/api/intake', { kind: 'note', ...body });
const note = (result, type = 'event') => {
  const file = path.join(DATA, 'founder', 'inbox', (result.json?.id || '') + '-note-' + type + '.md');
  if (!fs.existsSync(file)) return null;
  const source = fs.readFileSync(file, 'utf8'), match = /```json\s*([\s\S]*?)\s*```/.exec(source);
  return { source, meta: match ? JSON.parse(match[1]) : null };
};
try {
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) { try { ready = (await fetch(BASE + '/api/health')).ok; } catch { } if (!ready) await sleep(250); }
  if (!ready) throw new Error('伺服器未就緒');
  await usePass(BASE);

  const pending = await intake({ text: '沒有選類型的輸入', date: '2026-11-01' }), pn = note(pending);
  ok('沒有類型按事件收件並標記待判斷', pending.code === 202 && pn?.source.includes('type: event\n') && pn.meta?.typePending === true, pending);
  const undated = await intake({ type: 'event', text: '沒有日期的事件' }), un = note(undated);
  ok('事件沒有日期照收，日期空白並標記假定', undated.code === 202 && un?.meta?.date === '' && un.meta.dateAssumed === true && undated.json?.message !== '請選擇事件日期。', undated);
  const chat = await post('/api/tell', { text: '討論時沒有選類型' }, true), cn = note(chat);
  ok('討論沒有類型照收並記為 chat', chat.code === 202 && cn?.meta?.typePending === true && cn.meta.channel === 'chat', chat);
  const invalid = await intake({ type: 'invalid', text: '無效類型' });
  const invalidChat = await post('/api/tell', { type: 'doc', text: '討論無效類型' }, true);
  ok('不合法類型仍拒收', invalid.code === 400 && invalidChat.code === 400, { invalid, invalidChat });

  const files = [{ name: 'b.txt', data: Buffer.from('乙附件').toString('base64') }, { name: 'a.txt', data: Buffer.from('甲附件').toString('base64') }];
  const one = await intake({ type: 'event', text: '  相同內容  ', date: '2026-11-02', files });
  const two = await intake({ type: 'event', text: '相同內容', date: '2026-11-03', files: [...files].reverse() });
  const three = await intake({ type: 'event', text: '不同內容', date: '2026-11-04', files });
  const h1 = note(one)?.meta?.contentHash, h2 = note(two)?.meta?.contentHash, h3 = note(three)?.meta?.contentHash;
  const expected = hash('相同內容' + hash('甲附件') + hash('乙附件'));
  ok('內容雜湊按檔名排序，去除文字首尾空白', one.code === 202 && two.code === 202 && three.code === 202 && h1 === expected && h2 === expected && /^[a-f0-9]{64}$/.test(h3 || '') && h3 !== h1, { h1, h2, h3, expected });
  const dup = await intake({ type: 'event', text: '  相同內容  ', date: '2026-11-02', files });
  ok('原有重複送出判斷保留', dup.code === 202 && dup.json?.duplicate === true && dup.json.id === one.json.id, dup);

  const inbox = path.join(DATA, 'founder', 'inbox');
  const noteCount = () => fs.readdirSync(inbox).filter(name => /-note-.*\.md$/.test(name)).length;
  let before = noteCount();
  const firstType = await intake({ type: 'adhoc', text: '跨類型的同一內容', date: '2026-11-05' });
  const nextType = await intake({ text: '跨類型的同一內容', date: '2026-11-05' });
  ok('不同類型的重複送出交回首次結果且只新增一份筆記', firstType.code === 202 && nextType.code === 202 && nextType.json?.duplicate === true && nextType.json.id === firstType.json.id && nextType.json.receivedAt === firstType.json.receivedAt && !!note(firstType, 'adhoc') && noteCount() - before === 1, { firstType, nextType });

  before = noteCount();
  const firstDate = await intake({ text: '不同日期的同一句', date: '2026-11-06' });
  const nextDate = await intake({ text: '不同日期的同一句', date: '2026-11-07' });
  ok('不同日期各自收成一份筆記', firstDate.code === 202 && nextDate.code === 202 && firstDate.json.id !== nextDate.json.id && !!note(firstDate) && !!note(nextDate) && noteCount() - before === 2, { firstDate, nextDate });

  before = noteCount();
  const firstActor = await intake({ text: '不同對象的同一句', date: '2026-11-08', aboutActorIds: ['pc-1'] });
  const nextActor = await intake({ text: '不同對象的同一句', date: '2026-11-08', aboutActorIds: ['pc-2'] });
  ok('不同相關對象各自收成一份筆記', firstActor.code === 202 && nextActor.code === 202 && firstActor.json.id !== nextActor.json.id && note(firstActor)?.meta?.aboutActorIds?.[0] === 'pc-1' && note(nextActor)?.meta?.aboutActorIds?.[0] === 'pc-2' && noteCount() - before === 2, { firstActor, nextActor });

  const debrief = await intake({ type: 'debrief', text: '會後記錄對方的回應' });
  const practice = await intake({ type: 'practice-prep', text: '準備會面' });
  ok('會後紀錄標記 debrief 通道，練習準備不加通道', debrief.code === 202 && note(debrief, 'debrief')?.meta?.channel === 'debrief' && practice.code === 202 && note(practice, 'practice-prep')?.meta && !Object.hasOwn(note(practice, 'practice-prep').meta, 'channel'), { debrief, practice });

  const badSupplement = await intake({ type: 'event', text: '補充', supplementOf: 'missing-pack' });
  const badActors = await intake({ type: 'event', text: '有關對象', aboutActorIds: ['missing-actor'] });
  ok('無效 supplementOf 仍拒收', badSupplement.code === 400, badSupplement);
  ok('無效 aboutActorIds 仍拒收', badActors.code === 400, badActors);

  // 無須開 AI：抽出實際函數內的通道運算式並執行，另核對定稿呼叫有傳入 minutes。
  const source = fs.readFileSync(path.join(PROTO, 'server.mjs'), 'utf8');
  const receive = source.slice(source.indexOf('async function receiveWorkOnce('), source.indexOf('/* ---------- 會議紀錄：'));
  const channel = /const channel = ([^;]+);/.exec(receive)?.[1];
  const minutesCall = /receiveWork\(\{ type: 'event', text: summary, date, files \}, \{ channel: 'minutes', minutes:/.test(source);
  const channelFor = opts => channel && vm.runInNewContext(channel, { opts });
  ok('會後紀錄呼叫傳入 minutes，收件函數識別通道', minutesCall && channelFor({ channel: 'minutes' }) === 'minutes' && channelFor({ source: 'chat' }) === 'chat' && channelFor({ channel: 'phone' }) === 'phone' && channelFor({}) === 'web');
} catch (error) {
  ok('測試程式出錯', false, String(error?.stack || error));
} finally {
  server.kill();
  for (const result of results) console.log((result.pass ? 'PASS ' : 'FAIL ') + result.name + (result.pass ? '' : '\n      ' + JSON.stringify(result.info)));
  console.log(`${results.filter(result => result.pass).length}/${results.length} passed`);
  process.exit(results.every(result => result.pass) ? 0 : 1);
}
