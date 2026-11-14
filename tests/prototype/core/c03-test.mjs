// 自動停工資料的看板讀回測試。
// 用法：node c03-test.mjs <原型資料夾> <新輸出資料夾>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertTestOut } from '../lib/out-guard.mjs';
import { oldInstall } from '../fixtures/old-install.mjs';

const [proto, output] = process.argv.slice(2), out = assertTestOut(output);
if (fs.existsSync(out)) throw new Error('需要新輸出資料夾');
fs.mkdirSync(out, { recursive: true });
const data = path.join(out, 'data');
oldInstall(data, proto);
process.env.SOS_DATA = data;
const ask = await import(pathToFileURL(path.join(proto, 'ask-lib.mjs')).href);
const { dashboardState } = await import(pathToFileURL(path.join(proto, 'dash-lib.mjs')).href);
const dirs = ask.dataDirs(proto), file = path.join(dirs.ledger, 'state.json');
const write = (f, value) => fs.writeFileSync(f, JSON.stringify(value));
write(file, { company: {}, health: { autoStopped: true, autoStopReason: '沒有進展' }, milestones: [], tasks: [], events: [], inputs: [] });
write(path.join(dirs.asks, 'stop.json'), { id: 'stop', title: '要繼續嗎？', askedAt: '2026-11-13', rhythm: { kind: 'autoStop' }, questions: [{ id: 'q1', ask: '要繼續嗎？', effect: 'now' }] });
const stopped = dashboardState(dirs).pace.zero;
const tests = [['自動停工原因和題目包編號', stopped.autoStopReason === '沒有進展' && stopped.stopPackId === 'stop']];
write(file, { company: {}, health: {}, milestones: [], tasks: [], events: [], inputs: [] });
const normal = dashboardState(dirs).pace.zero;
tests.push(['未停工時不顯示停工題目包', !Object.hasOwn(normal, 'stopPackId') && normal.autoStopReason === '']);
for (const [name, pass] of tests) console.log((pass ? 'PASS ' : 'FAIL ') + name);
console.log(`${tests.filter(x => x[1]).length}/${tests.length} 通過`);
if (tests.some(x => !x[1])) process.exitCode = 1;
