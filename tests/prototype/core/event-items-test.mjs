import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [PROTO, OUT] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const E = await import(pathToFileURL(path.resolve(PROTO, 'event-items.mjs')));
const B = await import(pathToFileURL(path.resolve(PROTO, 'sheet-build.mjs')));
const freeze = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const results = [], ok = (name, pass) => results.push({ name, pass: !!pass });
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const state = freeze({ tasks: [
  { id: 't1', title: 'Call', dueAt: '2026-11-12', status: 'active', milestoneId: 'm1', actorIds: ['a1'], basisDate: '2026-11-01' },
  { id: 't2', title: 'Done', dueAt: '2026-11-12', status: 'done', updatedAt: '2026-11-12', basisDate: '2026-11-01' },
  { id: 't3', title: 'Cancelled', status: 'cancelled' },
  { id: 't4', title: 'Archived', status: 'active', milestoneId: 'm2' }
], milestones: [{ id:'m1', short:'M1', state:'active' }, { id:'m2', short:'M2', state:'active', archivedAt:'2026-11-01' }], company: {
  nextExternalAction: { text:'Next' }, actors: [{ id:'a1', name:'A', kind:'customer', org:'Org', role:'Old', email:'private@example.test', phone:'12345678', roleBasisDate:'2026-11-01' }, { id:'a2', name:'Merged', mergedInto:'a1' }],
  assumptions: [{ id:'h1', text:'H', grade:'said', history:[{actorId:'a1',grade:'guess',basisDate:'2026-11-01'}, {grade:'said',basisDate:'2026-11-02'}, {actorId:'a1',grade:'did',against:true,basisDate:'2026-11-03'}] }]
} });
const input = freeze({ id:'in-1', eventDate:'2026-11-12', dateAssumed:false, parent:'m1' });
const opts = freeze({ input, today:'2026-11-13', now:'2026-11-13T12:00:00Z', newestDate:'2026-11-12' });
const before = JSON.stringify({ state, input });
const zl = E.zeroList(state, { today: opts.today });
ok('取消工作和歸檔所屬不交出', !zl.some(x => ['t3','t4'].includes(x.id)));
ok('假設每對象最新及空對象', eq(zl.find(x=>x.id==='h1').byActor, [{actorId:'a1',grade:'did',against:true,basisDate:'2026-11-03'},{actorId:'',grade:'said',against:false,basisDate:'2026-11-02'}]));
ok('名單只含允許欄', eq(Object.keys(zl.find(x=>x.id==='a1')).sort(), ['id','kind','name','org','role']));
ok('清單現行值', zl.find(x=>x.id==='t1').value==='2026-11-12' && zl.find(x=>x.id==='h1').value==='said' && zl.find(x=>x.id==='next-action').value==='Next');
const items = freeze([{kind:'assumption',target:'h1'}, {kind:'milestone',target:'m1'}, {kind:'nextAction',target:'next-action'}, {kind:'followUp',target:'t1'}, {kind:'newActor',target:'new'}, {kind:'newTerm'}, {kind:'money'}, {kind:'taskDone',target:'t1'}, {kind:'happened'}, {kind:'misc'}, {kind:'actorUpdate',target:'a1',role:'New'}]);
const norm = E.normalizeReturned(items,{state});
ok('十一個種類',norm.items.length===11 && norm.misc.length===0);
ok('舊欄位轉換',norm.items[0].id==='h1' && norm.items[1].id==='m1' && norm.items[3].sameAsTask==='t1' && norm.items[3].target==='t1');
const invalid = E.normalizeReturned(freeze([{kind:'unknown'}, {kind:'followUp'}, {kind:'taskDone',target:'missing'}, {kind:'taskDone',target:'h1'}, {kind:'nextAction',target:'wrong'}, {kind:'newActor',target:'a1'}]),{state});
ok('種類及編號錯誤',eq(invalid.misc.map(x=>x.reason),['noKind','unknownRef','unknownRef','unknownRef','unknownRef']) && invalid.items[0].kind==='followUp');
ok('空類型按事件處理', E.normalizeReturned(freeze([{kind:'happened'}]),{state,formType:null}).items.length===1);
const receiptFollow = E.normalizeReturned(freeze([{kind:'followUp',target:'new'}]),{state,formType:'receipt'});
ok('收據容許跟進而非雜項',receiptFollow.items.length===1 && receiptFollow.items[0].kind==='followUp' && receiptFollow.misc.length===0);
const { checkFollowUpItem } = await import(pathToFileURL(path.resolve(PROTO, 'ledger-ops.mjs')));
const receiptDateErrors = date => checkFollowUpItem({ kind:'followUp', date, action:'跟進付款' }, '收據跟進', { eventDate:'2026-11-12' });
ok('收據跟進日期：事件當日及之後可用，之前須退回', ['2026-11-12','2026-11-13'].every(d => receiptDateErrors(d).length===0) && receiptDateErrors('2026-11-11').some(e => e.includes('date 不可早於事件日期')));

ok('其他類型不容許角色',E.normalizeReturned(freeze([{kind:'actorUpdate',target:'a1',role:'New'}]),{state,formType:'other'}).misc[0].reason==='noKind');
const links = E.normalizeReturned(freeze([{kind:'happened',actors:['a1','a2','absent','row:r2','row:r9']},{kind:'newActor',target:'new'}]),{state});
ok('對象連結及逐項丟棄',eq(links.items[0].actors,['a1','row:r2']) && eq(links.droppedLinks,[{index:0,ref:'a2'},{index:0,ref:'absent'},{index:0,ref:'row:r9'}]));
const role = E.normalizeReturned(freeze([{kind:'actorUpdate',target:'a1',role:'Call 12345678'}, {kind:'actorUpdate',target:'a1',role:'New',org:'X'}, {kind:'actorUpdate',target:'a1',role:'  New  '}]),{state});
ok('角色拒絕聯絡資料及其他欄',role.misc.length===2 && role.misc.every(x=>x.reason==='badShape') && role.items[0].role==='New');
const rowItems=freeze([{kind:'taskDone',target:'t1',sourceQuote:'Done'}, {kind:'taskDone',target:'t2'}, {kind:'happened',title:'Different',date:'2026-12-30'}, {kind:'actorUpdate',target:'a1',role:'New'}, {kind:'actorUpdate',target:'a1',role:'Old'}]);
const rows=E.newKindRows(rowItems,state,{...opts,startIndex:4});
ok('工作完成與補強',rows[0].row.op==='close' && rows[1].row.op==='reinforce');
const matchedRows=E.newKindRows([{kind:'happened',title:'Call',date:'2026-11-12',actors:['a1']}],state,opts);
ok('已發生配對未完成及沒有配對',matchedRows[0].row.kind==='taskDone' && matchedRows[0].row.target==='t1' && rows[2].row.op==='timeline' && rows[2].row.to.title==='Different');
ok('角色更新與補強',rows[3].row.op==='update' && E.newKindRows([{kind:'actorUpdate',target:'a1',role:'Old'}],state,opts)[0].row.op==='reinforce');
ok('續接行號及事實鍵',rows.every((r,i)=>r.id==='r'+(i+5) && r.priority===i+5) && rows[0].factKey==='task:t1' && rows[2].factKey==='' );
const baseline = B.rowsFromItems(freeze([{kind:'milestone',id:'m1'}]),state,opts)[0];
ok('題目層及行鍵一致',rows.every(r=>eq(Object.keys(r).sort(),Object.keys(baseline).sort()) && eq(Object.keys(r.row).sort(),Object.keys(baseline.row).sort())));
ok('假設同輸入按對象區分',E.itemDedupeKey({kind:'assumption',id:'h1',actors:['a1']})!==E.itemDedupeKey({kind:'assumption',id:'h1',actors:['a2']}) && E.itemDedupeKey({kind:'assumption',id:'h1'})==='assumption:h1:');
ok('其他事實鍵沿用',E.itemDedupeKey({kind:'followUp',sameAsTask:'t1'},state)==='task:t1');
ok('source index', norm.items.every((x,i)=>x.index===i) && invalid.items[0].index===1);
ok('new target wins', !('sameAsTask' in E.normalizeReturned([{kind:'followUp',target:'new',sameAsTask:'t1',id:'t1'}],{state}).items[0]) && !('id' in E.normalizeReturned([{kind:'followUp',target:'new',id:'t1'}],{state}).items[0]));
ok('prototype form types', ['toString','constructor','__proto__'].every(formType=>E.normalizeReturned([{kind:'happened'}],{state,formType}).misc[0].reason==='noKind'));
ok('match requires decision', matchedRows[0].sameThing===true && matchedRows[0].row.candidate==='t1');
ok('dedupe keys', E.itemDedupeKey({kind:'taskDone',target:'t1'})==='task:t1' && E.itemDedupeKey({kind:'actorUpdate',target:'a1'})==='actor:a1:role' && ['happened','misc','money'].every(kind=>E.itemDedupeKey({kind})===null));
ok('duplicate fact', E.newKindRows([{kind:'taskDone',target:'t1'},{kind:'happened',title:'Call',date:'2026-11-12',actors:['a1']}],state,opts).length===1);
ok('role normalization', E.normalizeReturned([{kind:'actorUpdate',target:'a1',role:'VP (2019 - 2023)'},{kind:'actorUpdate',target:'a1',role:'１２３４５６７８'},{kind:'actorUpdate',target:'a1',role:'a＠b'}],{state}).items.length===1);
ok('misc original text', E.newKindRows([{kind:'taskDone',target:'bad',sourceQuote:'Original'}],state,opts)[0].ask==='Original');
const inactiveState = { ...state, company: { ...state.company, actors: [...state.company.actors, { id:'a3', name:'Inactive', status:'inactive' }] } };
const inactive = E.normalizeReturned([{kind:'actorUpdate',target:'a3',role:'New'}, {kind:'happened',actors:['a3','a1']}],{state:inactiveState});
ok('停用對象不可更新或連結', inactive.misc[0].reason==='unknownRef' && eq(inactive.items[0].actors,['a1']) && eq(inactive.droppedLinks,[{index:1,ref:'a3'}]));
const missingText = E.normalizeReturned([{kind:'newActor',target:'a3',name:'Name'}, {kind:'money',target:'bad',what:'Purchase'}], {state:inactiveState});
ok('被拒項目取名稱及收支內容', eq(missingText.misc.map(x=>x.text),['Name','Purchase']));
const C = await import(pathToFileURL(path.resolve(PROTO, 'sheet-confirm.mjs')));
const activeRows = E.newKindRows([{kind:'actorUpdate',target:'a1',role:'New'}],state,opts);
const linkedRows = B.rowsFromItems([{kind:'followUp',action:'Follow',date:'2026-11-20',actors:['a1']}],state,opts);
linkedRows[0].id = 'r2';
const nowInactive = {...state, company:{...state.company, actors:state.company.actors.map(a=>a.id==='a1'?{...a,status:'inactive'}:a)}};
const planInactive = C.sheetPlan({type:'changeList',sheet:{inputId:'in-1'},questions:[...activeRows,...linkedRows]}, {answers:{r1:{choice:'accept'},r2:{choice:'accept'}}}, nowInactive, {now:opts.now,newestDate:opts.newestDate,moneyOptions:['yes','no']});
ok('出單後停用的對象更新及連結被拒', planInactive.changed.some(x=>x.rowId==='r1' && x.reason==='gone') && !planInactive.steps.some(x=>x.rowId==='r1') && planInactive.droppedLinks.some(x=>x.rowId==='r2' && x.ref==='a1') && !planInactive.steps.find(x=>x.rowId==='r2')?.actorIds.includes('a1'));
const src=fs.readFileSync(path.resolve(PROTO,'event-items.mjs'),'utf8');
const imports=[...src.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map(m=>m[1]);
ok('匯入及純函數限制',imports.every(x=>['node:module','./item-ops.mjs','./sheet-build.mjs','./fact-ops.mjs'].includes(x)) && !/Date\.now|new\s+Date\s*\(|Math\.random|\bfs\.|\bimport\s*\(/.test(src));
ok('凍結輸入沒有改動',JSON.stringify({state,input})===before);
for (const {name,pass} of results) console.log(`${pass?'PASS':'FAIL'} ${name}`);
console.log(`${results.filter(x=>x.pass).length}/${results.length} passed`);
if (results.some(x=>!x.pass)) process.exitCode=1;
