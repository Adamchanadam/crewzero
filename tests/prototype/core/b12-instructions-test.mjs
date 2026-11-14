import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [protoArg, out] = process.argv.slice(2);
const proto = path.resolve(protoArg);
fs.mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { FORM_TYPES } = require(path.join(proto, 'schema.js'));
const names = require(path.join(proto, 'names.js'));
const { CATEGORIES } = await import(pathToFileURL(path.join(proto, 'money-lib.mjs')));
const categoriesMatch = () => ['in','out'].every(dir => {
  const prefix = dir === 'in' ? '- 收入（`dir` 為 `in`）：' : '- 支出（`dir` 為 `out`）：';
  const line = template.split(/\r?\n/).find(s => s.startsWith(prefix)) || '';
  const pairs = [...line.matchAll(/`([A-Za-z]+)`（([^）]+)）/g)].map(m => [m[1], m[2]]);
  return JSON.stringify(pairs.map(p => p[0])) === JSON.stringify(CATEGORIES[dir]) && pairs.every(([key, label]) => names.ui['mnyCat_' + key] === label);
});
const { renderEventInstructions } = await import(pathToFileURL(path.join(proto, 'event-task-text.mjs')));
const template = fs.readFileSync(path.join(proto, 'ai-event.md'), 'utf8');
const render = forms => renderEventInstructions(template, { FORM_TYPES: forms, names });
const text = render(FORM_TYPES);
let fails = 0;
const check = (name, pass) => { console.log((pass ? 'PASS ' : 'FAIL ') + name); if (!pass) fails++; };
check('全文沒有佔位符', !text.includes('{{'));
const formBlock = text.slice(text.indexOf('只可用以下七個值：'), text.indexOf('判斷 `ask` 時'));
check('七個類型及次序', JSON.stringify([...formBlock.matchAll(/^- `([^`]+)`/gm)].map(x => x[1])) === JSON.stringify(['happened','minutes','receipt','doc','ask','plan','other']));
const kindBlock = text.slice(text.indexOf('可用十一類：'), text.indexOf('\r\n', text.indexOf('可用十一類：')));
const allKinds = [...new Set(FORM_TYPES.flatMap(f => f.returns || []))];
for (const form of FORM_TYPES) {
  if (form.returns === null) { check(form.formType + ' 使用獨立路線', kindBlock.includes('`' + form.formType + '`') && kindBlock.includes('按各自路線')); continue; }
  const sentence = kindBlock.split('。').find(s => s.startsWith(names.ui[form.nameKey]));
  const actual = sentence && sentence.includes('可用全部') ? allKinds : [...(sentence || '').matchAll(/`([^`]+)`/g)].map(m => m[1]);
  check(form.formType + ' 類別反映分類表', JSON.stringify([...actual].sort()) === JSON.stringify([...form.returns].sort()));
}
check('收據含跟進', ['money','newActor','misc','followUp'].every(k => kindBlock.split('。').find(s => s.startsWith(names.ui.sch_form_receipt)).includes('`' + k + '`')));
check('會後紀錄及每週訪問沒有角色更新', ['debrief','interview'].every(k => !kindBlock.split('。').find(s => s.startsWith(names.ui['sch_form_' + k])).includes('`actorUpdate`')));
const fake = FORM_TYPES.map(f => f.formType === 'receipt' ? { ...f, returns: ['misc'] } : f.formType === 'doc' ? { ...f, pick: false } : f);
const changed = render(fake);
check('改動分類表會改變類別和類型清單', changed !== text && changed.includes('收據或單據只用 `misc`。') && !changed.slice(changed.indexOf('只可用以下七個值：'), changed.indexOf('判斷 `ask` 時')).includes('- `doc`'));
const [before, rest] = template.split('{{formTypes}}');
const [middle, after] = rest.split('{{itemKinds}}');
check('兩個佔位以外逐字不變', text.startsWith(before) && text.endsWith(after) && text.includes(middle) && text === before + text.slice(before.length, text.indexOf(middle, before.length)) + middle + text.slice(text.indexOf(middle, before.length) + middle.length, text.length - after.length) + after);
const checks = {
  'event-test.mjs': /一次過讀整份/.test(template) && /唔好用 `pages` 參數/.test(template) && /Word、PowerPoint、Excel/.test(template) && /另存為 PDF/.test(template) && template.split(/\r?\n/).some(l => /unreadable/.test(l) && /reason/.test(l) && /最多 80 字/.test(l)) && /"kind": "newActor"/.test(template) && /逐字/.test(template) && /唔好寫電話、電郵/.test(template),
  'date-precedence-flow-test.mjs': template.includes('asOf') && template.split(/\r?\n/).some(l => l.includes('沒有提供')),
  'inputs-v040-test.mjs': /"read"/.test(template) && /`reason`/.test(template) && /"followUp"/.test(template) && /文字版/.test(template),
  'receipt-test.mjs': /quote/.test(template) && /只有圖片/.test(template),
  'review-fix-c-test.mjs': /### 收據及入帳建議/.test(template) && /只有今次附件清楚載有/.test(template),
  'receipt-event-test.mjs': ['以付款憑據判斷，不看單據標題','「PAID」','未付的不加 `money`','`reason` 亦要用一句說明','不早於事件日期，才另加一項 `followUp`','訂金只按實收金額入帳','單據未顯示已付款','在 `what` 末尾寫「單據號碼 <號碼>」'].every(s => template.includes(s)) && /`amount`[^\n]*1293\.50/.test(template) && /最多兩位小數/.test(template) && /不加幣別符號/.test(template) && categoriesMatch()
};
for (const [file, pass] of Object.entries(checks)) check('靜態字句 ' + file, pass);
process.exitCode = fails ? 1 : 0;
