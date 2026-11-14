// 核對登記查詢及每項現有操作的處理位置。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const S = createRequire(import.meta.url)(path.resolve(PROTO, 'schema.js'));
const { opSpec, isRegisteredOp, countsAsFounderInput, HANDLER_HOME } = await import(pathToFileURL(path.resolve(PROTO, 'founder-ops.mjs')));
const results = [], ok = (name, pass, info) => results.push({ name, pass: !!pass, info });
ok('操作查詢', opSpec('setTaskDue') === S.FOUNDER_OPS.find(x => x.name === 'setTaskDue') && opSpec('不存在') === null);
ok('已登記版本', ['0.43', '0.44', '0.45'].every(stage => S.FOUNDER_OPS.filter(x => x.stage === stage).every(x => isRegisteredOp(x.name))) && ['reserved', '0.46'].every(stage => S.FOUNDER_OPS.filter(x => x.stage === stage).every(x => !isRegisteredOp(x.name))) && !isRegisteredOp('不存在'));
ok('創辦人輸入', !countsAsFounderInput('snooze') && countsAsFounderInput('setTaskDue') && countsAsFounderInput('canvasEdit') && !countsAsFounderInput('不存在'));
ok('收起及取回事件題不計創辦人輸入', !countsAsFounderInput('questionClose') && !countsAsFounderInput('questionReopen'));
const expected = S.FOUNDER_OPS.filter(x => ['0.43', '0.44'].includes(x.stage) || ['questionClose', 'questionReopen', 'moneyUnvoid'].includes(x.name)).map(x => x.name).sort();
ok('moneyUnvoid 收支處理位置', HANDLER_HOME.moneyUnvoid?.check === 'server.mjs#receiveMoney' && HANDLER_HOME.moneyUnvoid?.apply === 'run.mjs#mergeMoneyOps');
ok('處理位置完整且無多餘鍵', JSON.stringify(Object.keys(HANDLER_HOME).sort()) === JSON.stringify(expected));
for (const [name, home] of Object.entries(HANDLER_HOME)) for (const part of ['check', 'apply']) {
  const ref = home[part], match = /^([\w-]+\.mjs)#([\w$]+)$/.exec(ref || '');
  let valid = false, error = '';
  try {
    if (match && ['server.mjs', 'run.mjs'].includes(match[1])) valid = new RegExp('\\bfunction\\s+' + match[2] + '\\s*\\(').test(fs.readFileSync(path.resolve(PROTO, match[1]), 'utf8'));
    else if (match && /-(?:ops|lib)\.mjs$/.test(match[1])) valid = typeof (await import(pathToFileURL(path.resolve(PROTO, match[1]))))[match[2]] === 'function';
  } catch (e) { error = e.message; }
  ok(`${name} ${part} ${ref}`, valid, error || undefined);
}
for (const r of results) console.log((r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.info !== undefined ? ' ' + JSON.stringify(r.info) : ''));
const pass = results.filter(r => r.pass).length; console.log(`${pass}/${results.length} passed`); process.exit(pass === results.length ? 0 : 1);
