// 共用儲存函數測試；只在指定輸出資料夾建立檔案。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const dir=fs.mkdtempSync(path.join(OUT,'store-'));
const file=path.resolve(PROTO,'store-lib.mjs'), src=fs.readFileSync(file,'utf8'), S=await import(pathToFileURL(file).href), results=[];
const ok=(name,pass,info)=>results.push({name,pass:!!pass,info});
const throws=fn=>{try{fn();return false;}catch{return true;}};
const imports=[...src.matchAll(/\bimport\s+(?:[^;]*?\s+from\s+)?['"]([^'"]+)['"]/g)].map(m=>m[1]);
ok('匯入範圍', imports.length===5 && imports.every(x=>['node:fs','node:path','node:crypto','node:module','./ask-lib.mjs'].includes(x)) && /import\s*\{\s*clockNow,\s*localIso,\s*pad,\s*stamp,\s*writeJSON\s*\}\s*from\s*'\.\/ask-lib\.mjs'/.test(src) && /createRequire\(import\.meta\.url\)\(['"]\.\/schema\.js['"]\)/.test(src));
const now=new Date(2026,10,13,9,15,2,45), ids=Array.from({length:2000},()=>S.makeId('ms',{now})); let hits=0;
ok('一般編號及碰撞', ids.every(x=>/^[a-z]{1,8}-\d{8}-\d{6}-[0-9a-f]{4}$/.test(x)) && new Set(ids).size===2000 && /^[a-z]{1,8}-\d{8}-\d{6}-[0-9a-f]{4}$/.test(S.makeId('ms',{now,taken:()=>++hits<=2})) && hits===3 && ['Ms','','abcdefghi'].every(prefix=>throws(()=>S.makeId(prefix,{now}))) && throws(()=>S.makeId('ms',{now,taken:()=>true})));
const input=S.newInputId({now});
ok('四種專用編號', input.ref==='2026-11-13-091502-045' && input.id==='in-'+input.ref && S.newRunId({now,pid:12345})==='R20261113-091502-345' && /^fo-[0-9a-z]+-[0-9a-f]{6}$/.test(S.newOpId({now})) && S.newPackId('ev',{now})==='ask-20261113-091502-045-ev' && S.newPackId('',{now})==='ask-20261113-091502-045' && throws(()=>S.newPackId('bad!',{now})) && S.todayIso(now)==='2026-11-13');
const opNow=new Date(2026,10,13,9,30,0,0), opIds=Array.from({length:1000},()=>S.newOpId({now:opNow}));
const opMs=id=>parseInt(id.split('-')[1],36);
ok('操作編號同毫秒不重複及遞增', new Set(opIds).size===1000 && opMs(opIds[0])===opNow.getTime() && opIds.every((id,i)=>i===0 || opMs(id)>opMs(opIds[i-1])));
const forwardNow=new Date(2026,10,13,10,0,0,500), backwardNow=new Date(forwardNow.getTime()-1000);
const forwardOp=S.newOpId({now:forwardNow}), backwardOp=S.newOpId({now:backwardNow});
ok('操作編號時鐘倒退仍遞增及格式不變', opMs(forwardOp)===forwardNow.getTime() && opMs(backwardOp)>opMs(forwardOp) && [forwardOp,backwardOp].every(id=>/^fo-[0-9a-z]+-[0-9a-f]{6}$/.test(id)));
const lock=path.join(dir,'lock');
ok('短鎖取得、釋放與例外', S.withFileLock(lock,()=>fs.readFileSync(lock,'utf8')===String(process.pid))===true && !fs.existsSync(lock) && throws(()=>S.withFileLock(lock,()=>{throw Error('x');})) && !fs.existsSync(lock));
fs.writeFileSync(lock,'999999'); const dead=S.withFileLock(lock,()=>true,{waitMs:50}); fs.writeFileSync(lock,String(process.pid)); const busy=S.withFileLock(lock,()=>true,{waitMs:50}); fs.utimesSync(lock,new Date(0),new Date(0)); const stale=S.withFileLock(lock,()=>true,{waitMs:50,staleMs:100});
ok('短鎖回收及等候', dead===true && busy===null && stale===true && !fs.existsSync(lock));
ok('創辦人操作鎖路徑', S.withFounderOpsLock(dir,()=>fs.existsSync(path.join(dir,'.founder-ops.lock'))) && !fs.existsSync(path.join(dir,'.founder-ops.lock')));
const shell=path.join(dir,'.lock'), one=S.takeShellLock(dir), two=S.takeShellLock(dir), alive=S.shellLockAlive(dir); S.dropShellLock(dir); const gone=!S.shellLockAlive(dir); fs.writeFileSync(shell,'999999'); const recovered=S.takeShellLock(dir); S.dropShellLock(dir);
ok('外殼鎖生命週期', one && !two && alive && gone && recovered);
const ledger=path.join(dir,'state.json'), blank1=S.loadLedger(ledger), blank2=S.loadLedger(ledger); fs.writeFileSync(ledger,'{'); const fail=(f)=>{try{S.loadLedger(f,{tries:2,pauseMs:1});return false;}catch(e){return e.code==='LEDGER_UNREADABLE' && e.message.startsWith('帳本 '+path.basename(f)+' 讀不到或內容損壞，今次停止處理，沒有改動帳本：');}}; const corrupt=fail(ledger); fs.writeFileSync(ledger,'[]'); const array=fail(ledger), folder=fail(dir); fs.writeFileSync(ledger,'{"revision":2}'); const normal=S.loadLedger(ledger);
const originalWait=Atomics.wait; let waits=0, arrayError;
Atomics.wait=(...args)=>{ waits++; return 'timed-out'; };
try { fs.writeFileSync(ledger,'[]'); try { S.loadLedger(ledger,{tries:2,pauseMs:1}); } catch (e) { arrayError=e; } } finally { Atomics.wait=originalWait; }
ok('帳本非物件原因及每次失敗均等待', arrayError?.message.endsWith('not an object') && waits===2);
ok('帳本嚴格讀取', blank1!==blank2 && JSON.stringify(blank1)===JSON.stringify({schemaVersion:1,tasks:[],events:[]}) && corrupt && array && folder && normal.revision===2);
const saved=path.join(dir,'saved.json'), state={tasks:[]}; S.saveLedger(saved,state,{now}); const first=fs.readFileSync(saved,'utf8'), noPrev=!fs.existsSync(saved+'.prev') && state.revision===1; S.saveLedger(saved,state,{now});
ok('帳本備份與寫入', noPrev && fs.readFileSync(saved+'.prev','utf8')===first && state.revision===2 && state.updatedBy==='shell' && state.updatedAt===S.localIso(now) && !fs.readdirSync(dir).some(x=>x.endsWith('.tmp')));
const warned=path.join(dir,'warned.json'); fs.writeFileSync(warned,'{}'); const originalCopy=fs.copyFileSync; let warning='';
fs.copyFileSync=()=>{const e=new Error('模擬失敗'); e.code='EACCES'; throw e;};
try { S.saveWithPrev(warned,{saved:true},{onWarn:msg=>{warning=msg;}}); } finally { fs.copyFileSync=originalCopy; }
ok('備份失敗警告字句及繼續寫入', warning==='未能保留上一版帳本：EACCES' && JSON.parse(fs.readFileSync(warned,'utf8')).saved===true);
const list=path.join(dir,'list.json'), missing=S.loadListStrict(list); fs.writeFileSync(list,'[1,2]'); const good=S.loadListStrict(list); fs.writeFileSync(list,'{'); const bad=S.loadListStrict(list,{tries:2,pauseMs:1}); fs.writeFileSync(list,'{}');
ok('清單嚴格讀取', Array.isArray(missing) && !missing.length && JSON.stringify(good)==='[1,2]' && bad===null && S.loadListStrict(list)===null);
const prevFile=path.join(dir,'founder-ops.json');
S.saveWithPrev(prevFile,[{op:'snooze'}]); const initial=fs.readFileSync(prevFile,'utf8'), noInitialPrev=!fs.existsSync(prevFile+'.prev');
S.saveWithPrev(prevFile,[{op:'other'}]);
ok('一般檔案備份與清單寫入', noInitialPrev && JSON.parse(initial)[0].op==='snooze' && fs.readFileSync(prevFile+'.prev','utf8')===initial && JSON.parse(fs.readFileSync(prevFile,'utf8'))[0].op==='other' && !fs.readdirSync(dir).some(x=>x.endsWith('.tmp')));
const asks=fs.mkdtempSync(path.join(dir,'asks-')), dirs={asks}, pack={id:'ask-test',type:'general',questions:[{id:'q'}]}, before=JSON.stringify(pack);
const errorCode=(fn,code)=>{try{fn();return false;}catch(e){return e.code===code;}};
ok('題目包類型及編號核對', errorCode(()=>S.placePack(dirs,{id:'x',type:'unknown'}),'PACK_TYPE_INVALID') && errorCode(()=>S.placePack(dirs,{id:'x'}),'PACK_TYPE_INVALID') && errorCode(()=>S.placePack(dirs,{id:'../x',type:'general'}),'PACK_ID_INVALID'));
const originalWrite=fs.writeFileSync, writeFailure=Object.assign(new Error('模擬空間不足'),{code:'ENOSPC'}); let caughtWrite;
fs.writeFileSync=(file,content,...args)=>{ if (typeof file==='number') { originalWrite(file,content.slice(0,5),...args); throw writeFailure; } return originalWrite(file,content,...args); };
try { S.placePack(dirs,pack); } catch (e) { caughtWrite=e; } finally { fs.writeFileSync=originalWrite; }
ok('題目包暫存寫入失敗後清理', caughtWrite===writeFailure && !fs.readdirSync(asks).some(x=>x.endsWith('.tmp')) && !fs.existsSync(path.join(asks,pack.id+'.json')));
const originalLink=fs.linkSync; let linkCalls=0, linkSuccess=0;
fs.linkSync=(...args)=>{linkCalls++; const result=originalLink(...args); linkSuccess++; return result;};
let placed;
try { placed=[S.placePack(dirs,pack),S.placePack(dirs,pack),S.placePack(dirs,pack)]; } finally { fs.linkSync=originalLink; }
ok('題目包寫入及撞號', JSON.stringify(placed)===JSON.stringify(['ask-test','ask-test-b','ask-test-c']) && JSON.stringify(pack)===before && placed.every(id=>{const p=JSON.parse(fs.readFileSync(path.join(asks,id+'.json'),'utf8')); return p.id===id && p.type==='general';}) && !fs.readdirSync(asks).some(x=>x.endsWith('.tmp')));
console.log('題目包實際路徑：'+(linkSuccess ? 'linkSync' : linkCalls ? 'wx 退路' : '未觀察到'));
fs.linkSync=()=>{const e=new Error('不支援'); e.code='ENOTSUP'; throw e;};
let fallback;
try { fallback=S.placePack(dirs,pack); } finally { fs.linkSync=originalLink; }
ok('題目包退路及撞號', fallback==='ask-test-d' && JSON.parse(fs.readFileSync(path.join(asks,fallback+'.json'),'utf8')).id===fallback && !fs.readdirSync(asks).some(x=>x.endsWith('.tmp')));
// 退路在目標寫入失敗時須清除半份檔案並保留原錯誤。
const failAsks=fs.mkdtempSync(path.join(dir,'fallback-fail-')), failDirs={asks:failAsks};
let fallbackError, writes=0;
fs.linkSync=()=>{ throw Object.assign(new Error('不支援'),{code:'ENOTSUP'}); };
fs.writeFileSync=(file,content,...args)=>{ if (typeof file==='number' && ++writes===2) { originalWrite(file,content.slice(0,5),...args); throw writeFailure; } return originalWrite(file,content,...args); };
try { S.placePack(failDirs,pack); } catch (e) { fallbackError=e; } finally { fs.linkSync=originalLink; fs.writeFileSync=originalWrite; }
ok('退路寫入失敗清除目標及暫存，保留原錯誤', fallbackError===writeFailure && !fs.existsSync(path.join(failAsks,pack.id+'.json')) && !fs.readdirSync(failAsks).some(x=>x.endsWith('.tmp')));
// 模擬暫存清理受拒，成功放置仍須交回編號。
const unlinkAsks=fs.mkdtempSync(path.join(dir,'unlink-fail-')), unlinkDirs={asks:unlinkAsks}, originalUnlink=fs.unlinkSync; let unlinkId;
fs.unlinkSync=file=>{ if (String(file).endsWith('.tmp')) throw Object.assign(new Error('拒絕'),{code:'EPERM'}); return originalUnlink(file); };
try { unlinkId=S.placePack(unlinkDirs,pack); } finally { fs.unlinkSync=originalUnlink; }
ok('暫存清理受拒仍交回編號及完整目標', unlinkId===pack.id && JSON.stringify(JSON.parse(fs.readFileSync(path.join(unlinkAsks,unlinkId+'.json'),'utf8')))===JSON.stringify(pack));
for(const r of results) console.log((r.pass?'PASS ':'FAIL ')+r.name+(r.pass?'':'\n      '+JSON.stringify(r.info)));
const pass=results.filter(r=>r.pass).length; console.log(`${pass}/${results.length} passed`); process.exit(pass===results.length?0:1);
