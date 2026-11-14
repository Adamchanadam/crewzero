// 驗證外殼放出的題目包在無人作答時不會以已套用收起。
// 用法：node no-applied-on-placement-test.mjs <原型資料夾> <新輸出資料夾> <埠> <假 adapter>
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { assertTestOut } from '../lib/out-guard.mjs';
import { oldInstall } from '../fixtures/old-install.mjs';

const [proto, output, port, adapter] = process.argv.slice(2);
const results = [];
const ok = (name, pass) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name); };
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const add = (date, days) => { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const seen = new Map();
let interview = false, assumption = false, violation = false;

try {
  if (!proto || !output || !port || !adapter) throw new Error('需要原型、輸出、埠及假 adapter 四個參數');
  const out = assertTestOut(output);
  if (fs.existsSync(out)) throw new Error('需要新輸出資料夾');
  fs.mkdirSync(out, { recursive: true });
  const data = path.join(out, 'world', 'data');
  oldInstall(data, proto);
  fs.mkdirSync(path.join(data, 'founder', 'desk'), { recursive: true });
  const clock = date => fs.writeFileSync(path.join(data, 'founder', 'desk', 'sim-clock.json'), JSON.stringify({ offsetMs: Date.parse(date + 'T12:00:00') - Date.now(), at: new Date().toISOString() }));
  const options = { ...process.env, SOS_SIM: '1', SOS_DATA: data, SOS_ADAPTER: adapter, SOS_NO_OPEN: '1', CZ_NO_WELCOME: '1', SOS_FACT_MERGE: '1' };
  const shell = (...args) => {
    const r = spawnSync(process.execPath, [path.join(proto, 'run.mjs'), ...args], { cwd: proto, env: options, encoding: 'utf8', timeout: 120000, windowsHide: true });
    if (r.status !== 0) throw new Error('外殼失敗：' + String(r.error || r.stderr).slice(-1000));
  };
  for (let day = 0; day < 21; day++) {
    const date = add('2026-11-02', day);
    clock(date);
    shell('--type', 'rhythm', '--trigger', 'manual');
    const asks = path.join(data, 'asks');
    for (const file of fs.existsSync(asks) ? fs.readdirSync(asks).filter(f => f.endsWith('.json')) : []) {
      const pack = read(path.join(asks, file));
      const kind = pack.rhythm?.kind ?? null, type = pack.type ?? null;
      seen.set(file, { kind, type });
      if (kind === 'interview') {
        interview = true;
        if ((pack.questions || []).some(q => q.bind === 'assume')) assumption = true;
      }
      const answerFile = path.join(data, 'ledger', 'answers', pack.id + '.json');
      const answers = fs.existsSync(answerFile) ? read(answerFile).answers : {};
      if (answers != null && (typeof answers !== 'object')) throw new Error('答案格式無效：' + pack.id);
      if (Object.keys(answers || {}).length) continue;
      for (const q of pack.questions || []) {
        if (q.closed?.status === 'applied') {
          violation = true;
          console.log('違反不變式：' + JSON.stringify({ 日期: date, 包編號: pack.id, 'rhythm.kind': kind, type, 題目編號: q.id, closed: q.closed }));
        }
      }
    }
    if (violation) break;
  }
  ok('無答案的題目包沒有題目以 applied 收起', !violation);
  ok('見過每週訪問', interview);
  ok('每週訪問包含假設題', assumption);
} catch (error) {
  console.log('錯誤：' + String(error.stack || error));
  ok('測試程序', false);
}
const counts = new Map();
for (const { kind, type } of seen.values()) {
  const label = JSON.stringify({ 'rhythm.kind': kind, type });
  counts.set(label, (counts.get(label) || 0) + 1);
}
console.log('期間見過的題目包類型及數目：');
for (const [label, count] of counts) console.log(label + '：' + count);
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
if (results.some(x => !x)) process.exitCode = 1;
