// 工作票 15：純函數可獨立驗證；完整模式需要啟動兩個伺服器。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';
import { usePass, certifyDirect, seedCompany } from '../lib/testkit.mjs';

const [protoArg, outArg, portArg, adapterArg] = process.argv.slice(2);
if (!protoArg || !outArg) throw new Error('需要原型資料夾及全新輸出資料夾');
const PROTO = path.resolve(protoArg), OUT = path.resolve(outArg), pure = portArg === '--pure';
if (!pure && (!adapterArg || !Number.isInteger(Number(portArg)) || Number(portArg) <= 1024)) throw new Error('完整模式需要大於 1024 的整數埠及假 adapter');
if (fs.existsSync(OUT)) throw new Error('輸出資料夾必須是新名稱');
assertTestOut(OUT);
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const ok = (name, pass) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value)); };
const dash = await import(pathToFileURL(path.join(PROTO, 'dash-lib.mjs')).href);
const moneyStore = await import(pathToFileURL(path.join(PROTO, 'money-store.mjs')).href);
const actors = [
  { id: 'old', kind: 'team', mergedInto: 'new' },
  { id: 'new', name: '成員', kind: 'team', status: 'active', team: { state: 'active' } },
  { id: 'left', name: '離職', kind: 'team', status: 'active', team: { state: 'left' } },
  { id: 'customer', name: '客戶', kind: 'customer', status: 'active' }
];
const role = dash.teamView({ company: { actors }, teammates: [{ id: 'role', title: '營運', supports: ['old', 'new', 'left', 'customer', 'missing'] }] }).roles[0];
ok('崗位支援成員解開合併、去重及排除非成員', same(role.supportIds, ['new']));
const DIR = { ledger: path.join(OUT, 'ledger'), company: path.join(OUT, 'company'), asks: path.join(OUT, 'asks'), answers: path.join(OUT, 'answers') };
for (const dir of Object.values(DIR)) fs.mkdirSync(dir, { recursive: true });
const record = { id: 'mn-2026-11-10-120000-001', dir: 'in', amountCents: 10000, currency: 'HKD', date: '2026-11-10', counterpartId: '', payer: '顧客', payerKey: '顧客', category: 'sales', what: '貨品', refund: false, evidence: [], source: 'quick', importBatch: '', importKey: '', confirmedAt: '2026-11-10T12:00:00Z', confirmedBy: 'founder', status: 'confirmed', voidedAt: '', voidReason: '', replaces: '' };
write(path.join(DIR.ledger, 'money.json'), { schema: 1, mainCurrency: 'HKD', records: [record, { ...record, id: 'mn-2026-11-10-120000-002', refund: true, refundOf: record.id }] });
ok('無證據一般收入計入，手記退款不計入', moneyStore.readMoney(DIR).records.length === 2 && dash.moneyView(DIR, { today: '2026-11-13' }).noEvidence === 1);

if (!pure) {
  const port = Number(portArg), adapter = path.resolve(adapterArg), data = path.join(OUT, 'sim'), demo = path.join(OUT, 'demo');
  const base = `http://127.0.0.1:${port}`, demoBase = `http://127.0.0.1:${port + 2}`;
  const inputs = Array.from({ length: 7 }, (_, i) => ({ id: `in-item${i + 1}`, via: i === 0 || i === 3 ? 'event' : 'doc', source: 'web', title: `輸入${i + 1}`, receivedAt: `2026-11-${String(13 - i).padStart(2, '0')}T10:00:00Z`, status: i >= 5 ? 'pending' : 'processed', ...(i === 5 ? { packId: 'ask-open' } : i === 6 ? { packId: 'ask-closed' } : {}) }));
  for (const [dir, isDemo] of [[data, false], [demo, true]]) {
    seedCompany(dir, PROTO);
    const page = JSON.parse(fs.readFileSync(path.join(dir, 'company', 'page.json'), 'utf8'));
    write(path.join(dir, 'ledger', 'confirmed.json'), { company: page.company.name, pageId: page.page.id, confirmedAt: new Date().toISOString(), order: page.path.milestones.map(item => item.id), values: {}, edits: [] });
    write(path.join(dir, 'ledger', 'state.json'), { schemaVersion: 1, demo: isDemo, intake: { state: 'complete' }, company: { name: '測試公司', actors: [] }, tasks: [], events: [], milestones: [], inputs });
    write(path.join(dir, 'ledger', 'status.json'), { runs: [6, 7].map(i => ({ id: `run${i}`, kind: 'note', ref: `item${i}`, state: 'failed' })) });
    write(path.join(dir, 'asks', 'ask-open.json'), { id: 'ask-open', title: '未答', askedAt: '2026-11-10', questions: [{ id: 'q1' }] });
    write(path.join(dir, 'asks', 'ask-closed.json'), { id: 'ask-closed', title: '已答', askedAt: '2026-11-10', questions: [{ id: 'q1' }] });
    write(path.join(dir, 'ledger', 'answers', 'ask-closed.json'), { answers: { q1: { value: '已答' } } });
    fs.writeFileSync(path.join(dir, 'ledger', '.lock'), String(process.pid));
    await certifyDirect(dir, PROTO, adapter);
  }
  const start = (dir, p) => spawn(process.execPath, [path.join(PROTO, 'server.mjs'), '--port', String(p)], { cwd: PROTO, env: { ...process.env, SOS_SIM: '1', SOS_DATA: dir, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1' }, stdio: 'ignore', windowsHide: true });
  const servers = [start(data, port), start(demo, port + 2)];
  const api = async (url, route, body) => { const r = await fetch(url + route, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify(body) }); return { code: r.status, json: await r.json() }; };
  try {
    await usePass(base); await usePass(demoBase);
    const home = (await api(base, '/api/home')).json;
    ok('首頁保留最近五件並交回兩件較舊失敗輸入', home.inputs.length === 5 && home.inputsFailedTotal === 2 && same(home.inputsFailed.map(i => i.id), ['in-item6', 'in-item7']));
    ok('首頁只列未答完的題目包', same(home.inputAbout, { 'ask-open': { inputId: 'in-item6', title: '輸入6', source: 'web' } }));
    ok('首頁每種來源取最新輸入', home.inputLatest.event?.id === 'in-item1' && home.inputLatest.doc?.id === 'in-item2');
    ok('狀態提供接下來題功能訊號', (await api(base, '/api/status')).json.features?.whatNext === true);
    const body = { action: 'add', dir: 'in', amount: '100', currency: 'HKD', date: '2026-11-10', payer: '客戶', category: 'sales', what: '貨品', files: [] };
    ok('獨立模擬實例可記一筆收支', (await api(base, '/api/money', body)).code === 202);
    const denied = await api(demoBase, '/api/money', body);
    ok('示範資料拒絕收支寫入', denied.code === 409 && denied.json.error === 'demo');
    const schedule = await api(base, '/api/setup', { action: 'schedule', op: 'on' });
    ok('模擬實例仍拒絕作業系統排程', schedule.code === 409 && schedule.json.error === 'demo');
  } catch (error) { console.log('FAIL 伺服器測試：' + String(error)); results.push(false); }
  finally { for (const server of servers) server.kill(); }
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(result => !result)) process.exitCode = 1;
