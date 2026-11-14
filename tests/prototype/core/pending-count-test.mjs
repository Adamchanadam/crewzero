// 待決數字及捨棄會議預檢：測試資料亦供不啟動伺服器的核對重用。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { usePass } from '../lib/testkit.mjs';

const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2)); };
export const SPEAKERS = 'm-2026-11-13-120000-001', READY = 'm-2026-11-13-120000-002';
export function seedPending(data, now = new Date()) {
  const dirs = { data, ledger: path.join(data, 'ledger'), asks: path.join(data, 'asks'), answers: path.join(data, 'ledger', 'answers'), company: path.join(data, 'company'), inbox: path.join(data, 'founder', 'inbox') };
  for (const dir of Object.values(dirs)) fs.mkdirSync(dir, { recursive: true });
  const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
  const date = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  const packs = [
    { id:'general', questions:[{id:'q',kind:'money'},{id:'extra'}] },
    { id:'optional', questions:[{id:'q'}] },
    { id:'brain', debate:{kind:'response'}, questions:[{id:'q',kind:'money'}] },
    { id:'adopt', debate:{kind:'adopt'}, questions:[{id:'q',kind:'money'}] },
    { id:'fact', questions:[{id:'q',options:[{apply:{op:'setNextExternalAction'}}]}] },
    { id:'help', help:{packId:'general'}, questions:[{id:'q',kind:'money'}] },
    { id:'sheet', type:'changeList', questions:[{id:'q'}] },
    { id:'snooze', questions:[{id:'q',kind:'money'}] },
    { id:'done', questions:[{id:'q',kind:'money'}] }
  ];
  for (const pack of packs) write(path.join(dirs.asks, pack.id + '.json'), { title: pack.id, askedAt:'2026-11-01', ...pack });
  write(path.join(dirs.answers, 'done.json'), { answers:{q:{value:'是'}} });
  const inputs = [{id:'in-failed',via:'event',status:'new',receivedAt:'2020-01-01'}, ...Array.from({length:6}, (_, i) => ({id:'in-ok-'+i,via:'event',status:'processed',receivedAt:'2026-11-0'+(i+1)}))];
  write(path.join(dirs.ledger, 'state.json'), { company:{name:'測試'}, tasks:[], milestones:[], inputs, founderSnoozes:{snooze:{until:date(tomorrow)}} });
  write(path.join(dirs.ledger, 'status.json'), { runs:[{id:'run-failed',kind:'note',ref:'failed',state:'failed'}] });
  for (const [id,state] of [[SPEAKERS,'speakers'],[READY,'ready']]) write(path.join(dirs.ledger,'minutes',id+'.json'), {id,state,title:'測試會議'});
  fs.mkdirSync(path.join(dirs.ledger,'minutes',SPEAKERS), {recursive:true});
  fs.writeFileSync(path.join(dirs.ledger,'minutes',SPEAKERS,'source.txt'), '測試來源');
  fs.writeFileSync(path.join(dirs.inbox,SPEAKERS+'-note-minutes-speakers.md'), '測試筆記');
  return dirs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [PROTO, OUT, PORT, ADAPTER] = process.argv.slice(2);
  if (!PROTO || !OUT || !PORT || !ADAPTER) throw new Error('需要原型、輸出、埠及假轉接器');
  const DATA = path.join(OUT,'data'), dirs = seedPending(DATA), base = 'http://127.0.0.1:' + Number(PORT), results = [];
  fs.writeFileSync(path.join(dirs.ledger,'.lock'), String(process.pid));
  const server = spawn(process.execPath, [path.join(PROTO,'server.mjs'),'--port',String(PORT)], {cwd:PROTO,env:{...process.env,SOS_DATA:DATA,SOS_ADAPTER:ADAPTER,SOS_NO_OPEN:'1'},stdio:['ignore','pipe','pipe'],windowsHide:true});
  let errors = '';
  const keep = chunk => { for (const line of String(chunk).split('\n')) if (/請求出錯/.test(line)) errors += line + '\n'; };
  server.stdout.on('data', keep); server.stderr.on('data', keep);
  const ok = (name, condition, detail) => results.push({name, pass:!!condition, detail});
  const api = async (route, body) => { const r = await fetch(base+route, body === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify(body)}); return {code:r.status,json:await r.json()}; };
  try {
    await usePass(base);
    const status = await api('/api/status'), asks = await api('/api/asks'), shell = await api('/api/shell');
    ok('狀態、待決頁及頁面殼數字皆為五', status.json.pendingCount === 5 && asks.json.pendingCount === 5 && shell.json.metrics.pending === 5, {status:status.json.pendingCount,asks:asks.json.pendingCount,shell:shell.json.metrics.pending});
    const expected = {
      general:{counted:true,requiredLeft:1,optionalIds:['extra']}, optional:{counted:false,requiredLeft:0,optionalIds:['q']},
      brain:{counted:false,requiredLeft:1,optionalIds:[]}, adopt:{counted:false,requiredLeft:1,optionalIds:[]},
      fact:{counted:true,requiredLeft:0,optionalIds:[]}, help:{counted:false,requiredLeft:1,optionalIds:[]},
      sheet:{counted:true,requiredLeft:0,optionalIds:[]}, snooze:{counted:false,requiredLeft:1,optionalIds:[]}, done:{counted:false,requiredLeft:0,optionalIds:[]}
    };
    for (const [id,want] of Object.entries(expected)) {
      const rows = [...asks.json.packs,...asks.json.todo,...asks.json.snoozed].filter(row => row.id === id);
      ok('各處題目包 '+id, rows.length > 0 && rows.every(({counted,requiredLeft,optionalIds}) => JSON.stringify({counted,requiredLeft,optionalIds}) === JSON.stringify(want)), rows);
    }
    const others = [...asks.json.todo,...asks.json.snoozed].filter(row => row.kind !== 'ask');
    ok('非題目包不計數', others.length > 0 && others.every(row => row.counted === false && row.requiredLeft === 0 && Array.isArray(row.optionalIds) && !row.optionalIds.length), others);
    const dropped = await api('/api/minutes',{action:'discard',id:SPEAKERS});
    const listed = await api('/api/minutes');
    ok('捨棄講者預檢及筆記', dropped.code === 200 && dropped.json.ok === true && !fs.existsSync(path.join(dirs.ledger,'minutes',SPEAKERS+'.json')) && !fs.existsSync(path.join(dirs.ledger,'minutes',SPEAKERS)) && !fs.existsSync(path.join(dirs.inbox,SPEAKERS+'-note-minutes-speakers.md')) && !listed.json.items.some(item => item.id === SPEAKERS), {dropped,listed});
    const ready = await api('/api/minutes',{action:'discard',id:READY});
    const missing = await api('/api/minutes',{action:'discard',id:'m-2026-11-13-120000-999'});
    ok('待檢查不得捨棄', ready.code === 409 && ready.json.error === 'state' && fs.existsSync(path.join(dirs.ledger,'minutes',READY+'.json')), ready);
    ok('不存在的紀錄回 404', missing.code === 404, missing);
    ok('伺服器沒有請求錯誤', !errors, errors);
  } finally { server.kill(); }
  for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (!r.pass ? ' ' + JSON.stringify(r.detail) : ''));
  const pass = results.filter(r => r.pass).length;
  console.log(`${pass}/${results.length} passed`);
  if (pass !== results.length) process.exitCode = 1;
}
