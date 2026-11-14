import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { oldInstall } from '../fixtures/old-install.mjs';
import { usePass } from '../lib/testkit.mjs';
import { writeAdapters } from '../lib/adapters.mjs';

const [protoArg, outArg, portArg, fakeArg] = process.argv.slice(2);
if (!protoArg || !outArg || !fakeArg || !Number.isInteger(Number(portArg)) || Number(portArg) < 1025 || Number(portArg) > 64999) throw Error('參數不完整');
const proto = path.resolve(protoArg), out = path.resolve(outArg), fake = path.resolve(fakeArg), port = Number(portArg);
if (fs.existsSync(out)) throw Error('輸出位置已存在');
fs.mkdirSync(out, { recursive: true });
const adapters = writeAdapters(path.join(out, 'adapters'));
// run-all 的 {fake} 是假 AI 設定檔（JSON），自行執行時可直接給腳本；兩者都轉成腳本路徑。
const fakeScript = /.json$/i.test(fake) ? JSON.parse(fs.readFileSync(fake, 'utf8')).args[0] : fake;
const wrapper = path.join(out, 'fake-replay.mjs');
fs.writeFileSync(wrapper, `import fs from 'node:fs';\nimport path from 'node:path';\nimport { pathToFileURL } from 'node:url';\nconst job = fs.existsSync('job.json') ? JSON.parse(fs.readFileSync('job.json','utf8')) : {};\nif (['event','event-repair'].includes(job.type)) {\n  const ev = JSON.parse(fs.readFileSync(path.join(process.env.SOS_DATA,'replay-event.json'),'utf8'));\n  if (ev.__firstInvalid && job.type === 'event') ev.summary = '';\n  delete ev.__firstInvalid;\n  fs.mkdirSync('out',{recursive:true});\n  fs.writeFileSync('out/event.json',JSON.stringify(ev));\n  console.log(JSON.stringify({is_error:false,total_cost_usd:0,duration_ms:1,permission_denials:[]}));\n} else await import(pathToFileURL(${JSON.stringify(fakeScript)}).href);\n`);
const adapter = JSON.parse(fs.readFileSync(adapters.fake, 'utf8'));
adapter.args = [wrapper];
const adapterFile = path.join(out, 'fake-adapter.json');
fs.writeFileSync(adapterFile, JSON.stringify(adapter));
const data = path.join(out, 'data');
for (const d of ['company', 'ledger']) fs.mkdirSync(path.join(data, d), { recursive: true });
oldInstall(data, proto);
const net = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
if (net.status !== 0) throw Error('無法核對監聽埠');
if (net.stdout.split(/\r?\n/).some(line => new RegExp('^\\s*TCP\\s+\\S+:' + port + '\\s+\\S+\\s+LISTENING\\s+', 'i').test(line))) throw Error('埠已有程序監聽');
const srv = spawn(process.execPath, [path.join(proto, 'server.mjs'), '--port', String(port)], { cwd: proto, env: { ...process.env, SOS_DATA: data, SOS_ADAPTER: adapterFile, SOS_SHEETS: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let log = ''; srv.stdout.on('data', x => { log += x; }); srv.stderr.on('data', x => { log += x; });
const base = `http://127.0.0.1:${port}`;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, ms = 40000) { const start = Date.now(); while (Date.now() - start < ms) { try { const value = await fn(); if (value) return value; } catch {} await wait(200); } throw Error('等待逾時：' + log.slice(-1500)); }
const get = async p => (await fetch(base + p)).json();
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
const state = () => JSON.parse(fs.readFileSync(path.join(data, 'ledger', 'state.json'), 'utf8'));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const lib = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
const day = lib.localIso().slice(0, 10);
const plus = n => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
let passed = 0, total = 0;
function check(name, value, details) { total++; if (value) passed++; console.log((value ? 'PASS ' : 'FAIL ') + name + (value ? '' : ' ' + JSON.stringify(details))); }
async function event(items, text, options = {}) {
  fs.writeFileSync(path.join(data, 'replay-event.json'), JSON.stringify({ summary: '已整理這件事。', grade: 'said', read: { summary: '已讀取創辦人原話。', highlights: [] }, contrasts: [], items, ...(items.length ? {} : { reason: '沒有需要確認的更新。' }), ...(options.repair ? { __firstInvalid: true } : {}) }));
  const before = new Set((await get('/api/status')).runs.map(r => r.id));
  const submitted = await post('/api/intake', { kind: 'note', type: 'event', text, ...(options.assumed ? {} : { date: day }), ...(options.files ? { files: options.files } : {}) });
  if (submitted.status !== 202) throw Error('收件失敗 ' + JSON.stringify(submitted));
  const run = await until(async () => (await get('/api/status')).runs.find(r => !before.has(r.id) && r.kind === 'note' && r.noteType === 'event' && ['done','failed'].includes(r.state)));
  if (run.state !== 'done') throw Error('外殼未完成 ' + JSON.stringify(run));
  const input = state().inputs.find(i => i.id === 'in-' + submitted.body.id);
  return { input, run, pack: input?.packId ? read(path.join(data, 'asks', input.packId + '.json')) : null };
}
try {
  await until(async () => { try { return (await fetch(base + '/')).ok; } catch { return false; } }, 15000);
  await usePass(base);
  await post('/api/setup', { action: 'certify', host: 'test' });
  const cert = await until(async () => { const s = await get('/api/setup'); return s.certify && s.certify.state !== 'running' ? s.certify : null; });
  if (cert.state !== 'passed') throw Error('認證未通過 ' + cert.state);
  await event([], '測試初始化。');
  const ui = createRequire(import.meta.url)(path.join(proto, 'names.js')).ui;
  check('兩個原因文字均非空', ['sheetMiscRelativeDate', 'sheetMiscFollowUpBeforeEvent'].every(key => typeof ui[key] === 'string' && ui[key].trim()));
  const quote = '下星期三再跟進甲公司';
  const assumed = await event([{ kind: 'followUp', target: 'new', date: plus(7), action: '跟進甲公司', sourceQuote: quote, why: '由下星期三換算。' }], quote, { assumed: true });
  check('相對日期原因的確認單不自動確認', assumed.pack?.answers?.auto !== true && state().inputs.find(i => i.id === assumed.input.id)?.status === 'awaitingFounder');
  const m = assumed.pack?.questions.filter(q => q.row?.kind === 'misc') || [];
  check('沒有確實日子：原句及原因留在確認單', assumed.input.dateAssumed === true && m.length === 1 && m[0].row.to.text === quote && m[0].row.to.reason === 'relativeDate' && m[0].row.reasonKey === 'sheetMiscRelativeDate', { input: assumed.input, questions: assumed.pack?.questions });
  const fallback = await event([{ kind: 'followUp', target: 'new', date: plus(8), action: '跟進沒有引句的客戶', why: '由下星期換算。' }], '下星期跟進沒有引句的客戶。', { assumed: true });
  check('沒有引句時使用跟進內容', fallback.pack?.questions.some(q => q.row?.kind === 'misc' && q.row.to.text === '跟進沒有引句的客戶' && !!q.row.to.reason), fallback.pack?.questions);
  const pastQuote = '昨天跟進乙公司';
  const repaired = await event([{ kind: 'followUp', target: 'new', date: plus(-1), action: '跟進乙公司', sourceQuote: pastQuote, why: '原話提到跟進。' }], pastQuote, { repair: true });
  const job = read(path.join(data, 'sandbox', repaired.run.id, 'job.json'));
  check('早於事件原因的確認單不自動確認', repaired.pack?.answers?.auto !== true && state().inputs.find(i => i.id === repaired.input.id)?.status === 'awaitingFounder');
  const bad = repaired.pack?.questions.filter(q => q.row?.kind === 'misc') || [];
  check('修正後仍早於事件：確認單保留雜項', job.type === 'event-repair' && bad.length === 1 && bad[0].row.to.text === pastQuote && bad[0].row.to.reason === 'followUpBeforeEvent' && bad[0].row.reasonKey === 'sheetMiscFollowUpBeforeEvent', { job, questions: repaired.pack?.questions });
  const first = await event([{ kind: 'followUp', target: 'new', date: plus(-1), action: '跟進丁公司', sourceQuote: '昨天跟進丁公司', why: '原話提到跟進。' }], '昨天跟進丁公司');
  const firstMisc = first.pack?.questions.filter(q => q.row?.kind === 'misc') || [];
  check('第一次核對早於事件：確認單保留專用原因', read(path.join(data, 'sandbox', first.run.id, 'job.json')).type === 'event' && firstMisc.length === 1 && firstMisc[0].row.to.reason === 'followUpBeforeEvent' && firstMisc[0].row.reasonKey === 'sheetMiscFollowUpBeforeEvent', first.pack?.questions);
  // 錯誤附件名須留在確認單，並等待創辦人確認。
  const jpeg69 = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const money69 = await event([{kind:'money',dir:'out',amount:'1293.50',currency:'HKD',date:day,payer:'器材店',category:'tools',what:'購買器材',file:'IMG_9999.jpg',quote:'1293.50'}], '附上一張買器材的收據。', {files:[{name:'IMG_2041.jpg',data:jpeg69}]});
  const issue69 = money69.input?.moneyIssues?.[0], row69 = money69.pack?.questions?.find(q => q.row?.kind === 'misc');
  check('不合格收支記錄附件問題', money69.input?.moneyNotRecorded === 1 && money69.input?.moneyIssues?.length === 1 && issue69?.file === 'IMG_9999.jpg' && JSON.stringify(issue69.files) === JSON.stringify(['IMG_2041.jpg']) && issue69.fileOk === false && issue69.what === '購買器材' && issue69.amountText === '1293.50', issue69);
  check('確認單保留收支問題並等待創辦人', row69?.row?.to?.moneyIssue?.file === 'IMG_9999.jpg' && money69.pack?.answers?.auto !== true && money69.input?.status === 'awaitingFounder', {input:money69.input,pack:money69.pack});
  const beforeMoney69 = (await get('/api/money')).records || [];
  const view69 = await get('/api/ask?id=' + encodeURIComponent(money69.pack.id));
  const answers69 = money69.pack.questions.map(q => ({id:q.id,value:q.value,choice:'accept'}));
  const now69 = new Date().toISOString();
  const machine69 = {format:'startup-os.ask-reply/0.1',pack:money69.pack.id,confirmedAt:now69,batch:answers69.map(a=>a.id),answers:answers69,sheet:{basisDate:day,basisAssumed:false}};
  const text69 = ['kind: ask-answer','ref: '+money69.pack.id,'option: confirm','rev: 1','hash: '+view69.hash,'batch: false','shownAt: '+now69,'','```json',JSON.stringify(machine69),'```',''].join('\n');
  const sent69 = await post('/api/submit',{kind:'ask-answer',ref:money69.pack.id,text:text69});
  const done69 = await until(() => state().inputs.find(i => i.id === money69.input.id && i.status === 'processed'));
  const afterMoney69 = (await get('/api/money')).records || [];
  check('創辦人確認後才完成且沒有收支入帳',sent69.status === 200 && done69.status === 'processed' && beforeMoney69.length === 0 && afterMoney69.length === 0, {sent:sent69,status:done69.status,before:beforeMoney69.length,after:afterMoney69.length});
  const saved69 = (state().misc || []).find(x => x.source?.id === money69.input.id);
  check('雜項紀錄保存收支問題',saved69?.raw?.moneyIssue?.file === 'IMG_9999.jpg', saved69);
  const good = await event([{ kind: 'followUp', target: 'new', date: plus(4), action: '跟進丙公司', why: '原話提到跟進。' }], '跟進丙公司。');
  check('合格跟進仍是跟進行', good.pack?.questions.some(q => q.row?.kind === 'followUp' && q.row.action === '跟進丙公司'), good.pack?.questions);
} finally {
  if (srv.exitCode === null && srv.signalCode === null) { srv.kill(); await new Promise(resolve => { if (srv.exitCode !== null || srv.signalCode !== null) resolve(); else srv.once('exit', resolve); }); }
}
console.log(`${passed}/${total} passed`);
if (passed !== total) process.exitCode = 1;
