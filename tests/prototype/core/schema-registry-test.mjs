// 逐一對照現有三張來源清單，避免登記表遺漏。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const [PROTO, OUT]=process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
fs.mkdtempSync(path.join(OUT,'registry-'));
const root=path.resolve(PROTO), S=createRequire(import.meta.url)(path.join(root,'schema.js'));
const server=fs.readFileSync(path.join(root,'server.mjs'),'utf8'), ask=fs.readFileSync(path.join(root,'ask-lib.mjs'),'utf8'), run=fs.readFileSync(path.join(root,'run.mjs'),'utf8');
const roles=await import(pathToFileURL(path.join(root,'ledger-ops.mjs')).href), people=await import(pathToFileURL(path.join(root,'people-ops.mjs')).href);
const results=[], ok=(name,pass,info)=>results.push({name,pass:!!pass,info});
const noteArray=/const NOTE_TYPES\s*=\s*\[([^\]]*)\]/.exec(server), noteRe=/const NOTE_TYPES_RE\s*=\s*'([^']+)'/.exec(ask);
const notes=noteArray?[...noteArray[1].matchAll(/'([^']+)'/g)].map(m=>m[1]):[], notes2=noteRe?noteRe[1].split('|'):[];
const noteErrors=[...new Set([...notes,...notes2])].filter(n=>S.ENTRIES.filter(e=>e.routes.includes('note:'+n)).length!==1);
ok('筆記類型來源及登記', !!noteArray && !!noteRe && notes.length>=10 && notes2.length>=12 && !noteErrors.length, !noteArray?'找不到 NOTE_TYPES':!noteRe?'找不到 NOTE_TYPES_RE':noteErrors);
const allow=/\['reschedule',\s*'cancelNext'[\s\S]*?\]\.includes\(body\.op\)/.exec(server), title=/function founderEventTitle\([^]*?\n\}/.exec(run);
const ops=new Set([...server.matchAll(/founderOperation\(\s*'([^']+)'/g)].map(m=>m[1]));
const recordedOps=server.split(/\r?\n/).filter(line=>line.includes('newOpId(')||line.includes("'fo-'")).flatMap(line=>[...line.matchAll(/\bop:\s*'([^']+)'/g)].map(m=>m[1]));
ok('創辦人操作紀錄來源數目', recordedOps.length>=2, recordedOps);
for(const name of recordedOps) ops.add(name);
if(allow) { for(const m of allow[0].matchAll(/'([^']+)'/g)) if(m[1]!=='actorAdd') ops.add(m[1]); for(const n of roles.ROLES_OP_NAMES) ops.add(n); for(const n of people.ACTOR_OPS) ops.add(n); }
if(title) for(const m of title[0].matchAll(/op\.op\s*===\s*'([^']+)'/g)) ops.add(m[1]);
const opErrors=[...ops].filter(n=>S.FOUNDER_OPS.filter(x=>x.name===n && ['0.43','0.44','0.45'].includes(x.stage)).length!==1);
ok('創辦人操作來源及登記', !!allow && !!title && ops.size>=30 && !opErrors.length && ['canvasEdit','canvasSugAnswer'].every(n=>S.FOUNDER_OPS.some(x=>x.name===n)), !allow?'找不到操作允許清單':!title?'找不到 founderEventTitle':opErrors);
// 以下旗標及節奏種類來自 0.44.0 的 handleAsk 分派。
const flags=['help','ideate','peopleSync','rolesSync','realEvent','depth','acceptance','actionConfirm','debate'];
const kinds=['interview','monthly','trial','second','debate','opportunity','autoStop','paused','retire'];
const legacyErrors=[...flags.map(n=>({flag:n,pack:{[n]:true}})),...kinds.map(n=>({kind:n,pack:{rhythm:{kind:n}}}))].flatMap(({flag,kind,pack})=>{const type=S.packTypeOf(pack), count=S.PACK_TYPES.filter(x=>x.type===type).length;return type==='general'||count!==1?[{flag,kind,type,count}]:[];});
const body=/async function handleAsk\([^]*?\n\}/.exec(run), handlers=/const PACK_HANDLERS\s*=\s*\{([^]*?)\};/.exec(run);
const entries=handlers?handlers[1].split(',').map(x=>x.trim()).filter(Boolean):[];
const handlerNames=entries.map(entry=>/^(\w+)(?:\s*:\s*\w+)?$/.exec(entry)?.[1]);
const invalidHandlers=entries.filter((entry,i)=>!handlerNames[i]);
const missingHandlers=S.PACK_TYPES.filter(row=>row.handler!==null && row.handler!=='followUp' && !handlerNames.includes(row.handler)).map(row=>({type:row.type,handler:row.handler}));
const unregisteredHandlers=handlerNames.filter(name=>name && !S.PACK_TYPES.some(row=>row.handler===name));
const routeErrors=[...(!body?['找不到 handleAsk']:['PACK_TYPES','PACK_HANDLERS'].filter(name=>!new RegExp('\\b'+name+'\\b').test(body[0]))),...(!handlers?['找不到 PACK_HANDLERS']:[])];
ok('題目包分派來源及登記', !legacyErrors.length && !invalidHandlers.length && !missingHandlers.length && !unregisteredHandlers.length && !routeErrors.length, {legacyErrors,invalidHandlers,missingHandlers,unregisteredHandlers,routeErrors});
for(const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.pass?'':'\n      '+JSON.stringify(r.info)));
const pass=results.filter(r=>r.pass).length; console.log(`${pass}/${results.length} passed`); process.exit(pass===results.length?0:1);
