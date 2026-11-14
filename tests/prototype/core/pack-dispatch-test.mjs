// 從外殼原文解析舊分派，與資料表的題目包類型逐項對照。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const { packTypeOf, PACK_TYPES } = createRequire(import.meta.url)(path.resolve(PROTO, 'schema.js'));
const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures');
const legacy = fs.readFileSync(path.join(fixtures, 'legacy-handleask-0440.txt'), 'utf8');
const src = fs.readFileSync(path.resolve(PROTO, 'run.mjs'), 'utf8');
const results = [], ok = (name, pass, info) => results.push({ name, pass: !!pass, info });
const body = /async function handleAsk\([^)]*\) \{([\s\S]*?)\r?\n\}/.exec(legacy)?.[1] || '';
const rules = [];
const add = (pos, kind, value, handler) => rules.push({ pos, kind, value, handler });
const help = /if \(pack\.help\)\s*\{[\s\S]*?return\s+(\w+)\(/.exec(body);
if (help) add(help.index, 'flag', 'help', help[1]);
for (const m of body.matchAll(/if \(pack\.(\w+)\) return (\w+)\(/g)) add(m.index, 'flag', m[1], m[2]);
const rhythm = /if \(pack\.rhythm\)\s*\{([\s\S]*?)\}\s*\r?\n\s*if \(pack\.peopleSync\)/.exec(body);
if (rhythm) for (const m of rhythm[1].matchAll(/if \(((?:k === '[^']+'(?:\s*\|\|\s*)?)+)\) return (\w+)\(/g)) {
  for (const k of m[1].matchAll(/k === '([^']+)'/g)) add(rhythm.index + m.index, 'kind', k[1], m[2]);
}
const canvas = /if \([^\n]*\.some\([^\n]*canvasSug[^\n]*\)\) return (\w+)\(/.exec(body);
if (canvas) add(canvas.index, 'canvasSug', '', canvas[1]);
const next = /if \(pack\.next && pack\.next\.task\) return (\w+)\(/.exec(body);
if (next) add(next.index, 'next', '', next[1]);
const applied = /if \(applied\)/.exec(body);
if (applied && /const applied = pack\.request && pack\.request\.type === 'order' \? applyOrder\(/.test(body)) add(applied.index, 'applied', '', 'applied');
rules.sort((a, b) => a.pos - b.pos);
const flags = rules.filter(r => r.kind === 'flag'), kinds = rules.filter(r => r.kind === 'kind');
const missing = [];
if (!body) missing.push('handleAsk 函數');
if (!help || help[1] !== 'handleHelpAnswer') missing.push('help 區塊');
if (flags.length < 9) missing.push(`旗標只有 ${flags.length} 個`);
if (!rhythm || kinds.length < 9) missing.push(`rhythm.kind 只有 ${kinds.length} 個`);
for (const [label, found] of [['canvasSug', canvas], ['next.task', next], ['applied', rules.find(r => r.kind === 'applied')]]) if (!found) missing.push(label);
const dispatchLines = body.split(/\r?\n/).filter(line => /if \(pack\.\w+\) return |if \(k === |\.some\([^\n]*canvasSug|if \(pack\.next && pack\.next\.task\) return |if \(applied\)/.test(line));
if (dispatchLines.length !== flags.length - (help ? 1 : 0) + new Set(kinds.map(r => r.pos)).size + 3) missing.push('有分派語句未被解析');
ok('舊分派語句解析', missing.length === 0, { missing, rules: rules.map(({kind,value,handler}) => ({kind,value,handler})) });
const currentBody = /async function handleAsk\([^)]*\) \{([\s\S]*?)\r?\n\}/.exec(src)?.[1] || '';
const table = /const PACK_HANDLERS = \{([\s\S]*?)\};/.exec(src)?.[1] || '';
const names = PACK_TYPES.map(row => row.handler).filter(name => name && name !== 'followUp');
const absent = names.filter(name => !new RegExp('\\b' + name + '\\b').test(table) || !new RegExp('\\bfunction\\s+' + name + '\\s*\\(').test(src));
ok('處理器對照物件及函數存在', absent.length === 0, absent);
ok('現行分派已查表', !!currentBody && !/if \(pack\.(?:ideate|peopleSync|rolesSync|realEvent|depth|acceptance|actionConfirm|debate)\) return|if \(k === |\.some\([^\n]*canvasSug[^\n]*\)\) return/.test(currentBody) && /PACK_TYPES\.find\(row => row\.type === packTypeOf\(pack\)\)/.test(currentBody) && /PACK_HANDLERS\[spec\.handler\]/.test(currentBody) && /handler\(run, pack, store, new Set\(\(machine\.answers \|\| \[\]\)\.map\(a => a\.id\)\)\)/.test(currentBody) && /handler\(run, pack, store\)/.test(currentBody));
ok('外殼不再呼叫舊放包函數', !/\bplacePacks\s*\(/.test(src));
const helperSource = /function placeTyped\(packs\) \{[\s\S]*?\r?\n\}/.exec(src)?.[0] || '';
const { placePack } = await import(pathToFileURL(path.resolve(PROTO, 'store-lib.mjs')).href);
const dirs = { asks: fs.mkdtempSync(path.join(OUT, 'packs-')) };
const placeTyped = new Function('placePack', 'packTypeOf', 'DIR', helperSource + '; return placeTyped;')(placePack, packTypeOf, dirs);
const first = {id:'ask-test', title:'測試', questions:[{}], acceptance:{}};
const second = {id:'ask-test', title:'第二包', questions:[{},{}], type:'general'};
const placed = placeTyped([first, second]);
const storedFirst = JSON.parse(fs.readFileSync(path.join(dirs.asks, first.id + '.json'), 'utf8'));
const storedSecond = JSON.parse(fs.readFileSync(path.join(dirs.asks, second.id + '.json'), 'utf8'));
let invalid = false;
try { placeTyped([{id:'ask-invalid', type:'invalid', questions:[]}]); } catch (e) { invalid = e.code === 'PACK_TYPE_INVALID'; }
ok('放包類型、碰撞改號及傳入物件', first.id === 'ask-test' && first.type === 'acceptance' && second.id === 'ask-test-b' && second.type === 'general' && storedFirst.type === first.type && storedSecond.id === second.id && storedSecond.type === second.type && JSON.stringify(placed) === JSON.stringify([{id:first.id,title:first.title,count:1},{id:second.id,title:second.title,count:2}]) && invalid);

function oldDispatch(p) {
  for (const r of rules) {
    if (r.kind === 'flag' && p[r.value] || r.kind === 'kind' && p.rhythm && p.rhythm.kind === r.value || r.kind === 'canvasSug' && (p.questions || []).some(q => q && q.canvasSug) || r.kind === 'next' && p.next && p.next.task || r.kind === 'applied' && p.request?.type === 'order') return r.handler;
  }
  return 'recordOnly';
}
function newDispatch(p) {
  const type = packTypeOf(p);
  const handler = PACK_TYPES.find(row => row.type === type).handler;
  if (handler && handler !== 'followUp') return handler;
  if (p.next && p.next.task) return 'aiAfterAsk';
  return type === 'order' ? 'applied' : 'recordOnly';
}
const samples = [
  ...flags.map(r => [r.value, { [r.value]: true }]),
  ...kinds.map(r => ['rhythm.' + r.value, { rhythm: { kind: r.value } }]),
  ['未知節奏加驗收', { rhythm:{ kind:'foo' }, acceptance:true }], ['未知節奏', { rhythm:{ kind:'foo' } }],
  ...['adhoc','order'].flatMap(type => [[type, {request:{type}}], [type+' next', {request:{type},next:{task:'x'}}]]),
  ['next', {next:{task:'x'}}], ['空', {}], ['canvasSug', {questions:[{canvasSug:true}]}],
  ['demo-14', JSON.parse(fs.readFileSync(path.join(fixtures, 'demo-14.json'), 'utf8'))]
];
const mismatches = cases => cases.flatMap(([name,p]) => { const old = oldDispatch(p), current = newDispatch(p); return old === current ? [] : [{name, old, current}]; });
const errors = mismatches(samples);
ok('單一旗標及實例對照', errors.length === 0, errors);
const multi = mismatches([['acceptance + actionConfirm',{acceptance:true,actionConfirm:true}], ['help + ideate',{help:true,ideate:true}], ['realEvent + next',{realEvent:true,next:{task:'x'}}], ['rhythm + acceptance',{rhythm:{kind:'monthly'},acceptance:true}]]);
ok('多旗標對照', multi.length === 0, multi);
const recognized = {type:'general', debate:{matchId:'d',kind:'decision'}};
recognized.type = 'debate';
ok('辯論事後認定更新類型', newDispatch(recognized) === 'handleDebateAnswer' && /pack\.debate = \{ matchId, kind: 'decision' \}; pack\.type = 'debate'/.test(currentBody));
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.info !== undefined ? '\n      ' + JSON.stringify(r.info) : ''));
const pass = results.filter(r => r.pass).length; console.log(`${pass}/${results.length} passed`); process.exit(pass === results.length ? 0 : 1);
