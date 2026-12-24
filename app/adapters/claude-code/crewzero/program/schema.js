// CrewZero 共用資料結構及登記表。
// 本檔零匯入，只提供資料與純函數。
// 瀏覽器與 Node 共用同一份定義。
(function (g) {
  var kindRows = [
    ['milestone','milestone',['milestone'],[]], ['todo','item',['followUp','taskDone'],[]],
    ['assumption','item',['assumption'],['cell']], ['watch','item',[],[]],
    ['nextAction','item',['nextAction'],[]], ['actor','people',['newActor','actorUpdate'],['customer','partners']],
    ['term','people',['newTerm'],[]], ['money','none',['money'],['revenue','cost']],
    ['canvasCell','none',[],['own']], ['goal','overview',[],[]], ['input','inputs',[],[]],
    ['minutes','inputs',[],[]], ['event','timeline',['happened'],[]], ['misc','misc',['misc'],[]],
    ['pack','system',[],[]], ['answer','system',[],[]], ['interview','system',[],[]],
    ['role','system',[],[]], ['op','system',[],[]], ['run','system',[],[]]
  ];
  var KINDS = kindRows.map(function (r, i) { return { key:r[0], part:i < 14 ? 'item':'system', home:r[1], returns:r[2], canvas:r[3], nameKey:'sch_kind_'+r[0] }; });
  var RETURN_NAMES = {}; KINDS.forEach(function (k) { k.returns.forEach(function (r) { RETURN_NAMES[r] = k.key; }); });
  var common = ['followUp','taskDone','assumption','milestone','nextAction','newActor','newTerm','money','happened','misc'];
  var formRows = [['happened','event',common.concat('actorUpdate'),true],['minutes','event',common.concat('actorUpdate'),true],['receipt','doc',['money','newActor','misc','followUp'],true],['doc','doc',common.concat('actorUpdate'),true],['ask','adhoc',null,true],['plan','order',null,true],['other','event',common,true],['debrief','debrief',common,false],['interview','event',common,false]];
  // hidden：第一版收起，創辦人不可揀、Zero 判為此類亦不改道（「請 Zero 做一件事」，創辦人 2026-12-01 20:5x；2026-12-02 補齊改類型選單及 Zero 自行改道）
  var HIDDEN_TYPES = ['ask'];
  var FORM_TYPES = formRows.map(function (r) { return { formType:r[0], via:r[1], returns:r[2], nameKey:'sch_form_'+r[0], pick:r[3], hidden:HIDDEN_TYPES.indexOf(r[0]) >= 0 }; });
  var STATUS = ['notStarted','active','waitingOther','done','cancelled'].map(function (k) { return { key:k, nameKey:'sch_st_'+k }; });
  var FLAGS = ['blocked','awaitingFounder','awaitingAcceptance','trial','proposed','pendingReview','merged','unassigned','dateAssumed','overdue','stale'].map(function (k) { return { key:k, nameKey:'sch_flag_'+k, in045:!['awaitingAcceptance','trial','proposed'].includes(k) }; });
  function sm(when,status,flags) { return {when:when,status:status,flags:flags || []}; }
  // status 為 null＝沿用該紀錄按其他行計出的狀況，只加標記
  var STATUS_MAP = {
    todo:[sm('status=planned','notStarted'),sm('status=active','active'),sm('status=blocked','active',['blocked']),sm('status=waiting','active',['awaitingFounder']),sm('status=review or status=done and needsAcceptance and not acceptedBy','active',['awaitingAcceptance']),sm('waitFor.kind=external and not done','waitingOther'),sm('status=done','done'),sm('status=cancelled','cancelled')],
    milestone:[sm('state=not_started','notStarted'),sm('state=active','active'),sm('state=blocked','active',['blocked']),sm('state=waiting','active',['awaitingFounder']),sm('state=done','done'),sm('pathStatus=trial',null,['trial']),sm('pathStatus=proposed',null,['proposed']),sm('pathStatus=retired or archivedAt','cancelled'),sm('pendingReview',null,['pendingReview'])],
    assumption:[sm('status=open|supported|weakened','active'),sm('status=dropped','cancelled')], watch:[sm('always','active')],
    nextAction:[sm('text and date','active'),sm('text and not date','notStarted'),sm('pendingUpdate',null,['awaitingFounder']),sm('cancelledAt','cancelled')],
    actor:[sm('status=active','active'),sm('status=inactive','cancelled'),sm('mergedInto','cancelled',['merged'])],
    input:[sm('status=unprocessed','notStarted'),sm('status=awaitingFounder','active',['awaitingFounder']),sm('status=processed','done'),sm('status=withdrawn','cancelled')],
    money:[sm('status=confirmed','done'),sm('status=void','cancelled')], misc:[sm('status=open','active'),sm('status=sorted','done'),sm('status=dismissed','cancelled')]
  };
  var packRows = [
    ['help','help','required','handleHelpAnswer'],['ideate','ideate','yes','handleIdeateAnswer'],['interview','rhythm.kind=interview','required','handleInterviewAnswer'],['monthly','rhythm.kind=monthly','required','handleMonthlyAnswer'],['trial','rhythm.kind=trial','yes','handleTrialAnswer'],['second','rhythm.kind=second','yes','handleSecondAnswer'],['debateOffer','rhythm.kind=debate','no','handleDebateOfferAnswer'],['opportunity','rhythm.kind=opportunity','no','handleOpportunityAnswer'],['stop','rhythm.kind=autoStop|paused','yes','handleStopAnswer'],['retire','rhythm.kind=retire','yes','handleRetireAnswer'],['peopleSync','peopleSync','required','handlePeopleSyncAnswer'],['rolesSync','rolesSync','required',null /* J2 U14：崗位退場，舊崗位確認題包由外殼 handleAsk 收尾、不套用 */],['canvasSug','questions.canvasSug','no','handleCanvasSuggestionAnswer'],['proposal','questions.proposal','yes','handleProposalAnswer'],['depth','depth','no','handleDepthAnswer'],['acceptance','acceptance','yes','handleAcceptance'],['actionConfirm','actionConfirm','yes','handleActionConfirm'],['debate','debate','grade','handleDebateAnswer'],['adhoc','request.type=adhoc','required','followUp'],['order','request.type=order','yes','followUp'],['general','otherwise','grade','followUp'],['changeList','type only','sheet','handleSheetConfirm'],['whatNext','type only','yes','handleWhatNextAnswer']
  ];
  var PACK_TYPES = packRows.map(function(r,i) { return {type:r[0], order:i+1, legacy:r[1], count:r[2], handler:r[3], nameKey:'sch_pack_'+r[0]}; });
  // 操作行的欄位依設計及現有接收點記錄。
  var opRows = [
    
    ['reschedule','nextAction','date','date station','founderRescheduled','redo'],['cancelNext','nextAction','cancelledAt','station','founderCancelled','restore'],['setNext','nextAction','text milestoneId date','text date milestoneId station','founderSetNext','restore'],
    ['snooze',null,'','until','founderSnoozed','inverse:unsnooze'],['unsnooze',null,'','','founderUnsnoozed','inverse:snooze'],['setTarget','milestone','targetDate','date','founderTargetChanged','redo'],['setTaskDue','todo','dueAt','date','founderTaskDueChanged','redo'],
    ['peopleSync',null,'','','peopleSyncRequested','n/a'],['setRhythm',null,'','runCadence runTime interviewWeekday','rhythmSaved','redo'],['setPace',null,'','pace sprintUntil','founderPaceChanged','redo'],['pauseZero',null,'','','skip_pausedByFounder','inverse:resumeZero'],['resumeZero',null,'','','founderZeroResumed','inverse:pauseZero'],['rolePause',null,'','reason','founderRolePaused','inverse:roleResume'],['roleResume',null,'','','founderRoleResumed','inverse:rolePause'],['rolesSync',null,'','','founderRolesRequested','n/a'],
    ['actorAdd','actor','record','name kind','peopleAdded','none'],['actorRename','actor','name','name','actorRenamed','redo'],['actorKind','actor','kind role','kind','actorKinded','redo'],['actorMerge','actor','mergedInto','into','actorMerged','none'],['actorStatus','actor','status','status',['actorReopened','actorClosed'],'redo'],['actorTeam','actor','team','team','actorTeamed','redo'],['taskOwner','todo','owner','owner','taskOwnerChanged','redo'],
    ['termAdd','term','record','name kind','termAdded','inverse:termRemove'],['termRename','term','name','name','termRenamed','redo'],['termRemove','term','removedAt','','termRemoved','none'],['moneyAdd','money','record','','mnyRecord','redo'],['moneyImport','money','record','','mnyImport','inverse:moneyUndoImport'],['moneyUndoImport','money','record','','mnyImportUndo','none'],['moneyVoid','money','status','reason','mnyVoided','inverse:moneyUnvoid'],['moneyEvidence','money','evidence','file','mnyAddEvidence','none'],['moneyLink','money','counterpartId','counterpartId','mnyListed','redo'],['moneyBalance','money','balance','amount currency asOf','mnyBalanceUpdate','redo'],['setGoalNumber','goal','target','metric count amount currency','mnyGoalSet','redo'],['extEnable',null,'','','extEnabled','n/a'],['canvasEdit','canvasCell','text','text forRev pageId','cvEditSaved','restore'],['canvasSugAnswer','canvasCell','text','action text pageId suggestion',['cvSugKept','cvSugDone'],'none'],['setSourceUrl',null,'','title','sourceUrlFixed','restore']
  ];
  var newOps = [
    ['taskDone','0.45','todo','status'],['taskCancel','0.45','todo','status'],['taskRetitle','0.45','todo','title'],['milestoneUndone','0.45','milestone','state'],['milestoneArchive','0.45','milestone','archivedAt'],['milestoneRestore','0.45','milestone','archivedAt'],['openSecond','reserved','milestone','state'],['setBizGoal','reserved','goal','text'],['assumptionGrade','0.45','assumption','grade'],['assumptionDrop','0.45','assumption','status'],['inputFix','0.45','input','eventDate formType status'],['actorProgress','0.46','actor','progress'],['miscSort','0.46','misc','sortedTo'],['miscDismiss','0.46','misc','status'],['miscReopen','0.46','misc','status'],['sheetFix','0.45','input','corrections']
  ];
  function words(s) { return s ? s.split(' ') : []; }
  var FOUNDER_OPS = opRows.map(function(r) { return {name:r[0],stage:r[0].indexOf('canvas')===0?'0.44':'0.43',kind:r[1],fields:words(r[2]),valueFields:words(r[3]),titleKey:r[4],undo:r[5]}; }).concat(newOps.map(function(r) { return {name:r[0],stage:r[1],kind:r[2],fields:words(r[3]),valueFields:words(r[3]),titleKey:r[1]==='0.45'?r[0]:null,undo:'restore'}; }));
  // J10 段二：確認後在公司概覽單項修改目前目標及公司一句（0.50）
  // 需求 D19：揀 Zero 先為哪一站準備；只換位置，想改回就再揀一次
  FOUNDER_OPS.push({name:'prepareFor',stage:'0.50',kind:'nextAction',fields:[],valueFields:['station'],titleKey:'founderPrepareFor',undo:'redo'});
  FOUNDER_OPS.push({name:'setGoal',stage:'0.50',kind:'goal',fields:['text','endsOn'],valueFields:['text','endsOn'],titleKey:'founderGoalSet',undo:'redo'});
  FOUNDER_OPS.push({name:'setOneLiner',stage:'0.50',kind:'goal',fields:['oneLiner','oneLinerAt'],valueFields:['text'],titleKey:'founderOneLinerSet',undo:'redo'});
  FOUNDER_OPS.push({name:'setInfo',stage:'0.50',kind:'goal',fields:['info'],valueFields:['text'],titleKey:'founderInfoSet',undo:'redo'});
  // 需求 P03 第④點（甲）：按「現在掃描」，只記「已要求」，不改公司紀錄（同 peopleSync）
  FOUNDER_OPS.push({name:'oppScan',stage:'0.50',kind:null,fields:[],valueFields:[],titleKey:'oppScanRequested',undo:'n/a'});
  FOUNDER_OPS.push({name:'moneyUnvoid',stage:'0.45',kind:'money',fields:['status'],valueFields:['status'],titleKey:'moneyUnvoid',undo:'inverse:moneyVoid'});
  FOUNDER_OPS.push({name:'questionClose',stage:'0.45',kind:null,fields:['closed'],valueFields:['qids','reason'],titleKey:'qcEventClosed',undo:'inverse:questionReopen'});
  FOUNDER_OPS.push({name:'questionReopen',stage:'0.45',kind:null,fields:['closed'],valueFields:['qid'],titleKey:'qcEventReopened',undo:'inverse:questionClose'});
  FOUNDER_OPS.push({name:'prospectStart',stage:'0.50',kind:null,fields:['tasks'],valueFields:['title'],titleKey:'prospectStarted',undo:'none'});
  FOUNDER_OPS.push({name:'actorAliasRemove',stage:'0.50',kind:'actor',fields:['aliases'],valueFields:['alias'],titleKey:'actorAliasRemoved',undo:'none'});
  FOUNDER_OPS.push({name:'suppCancel',stage:'0.50',kind:null,fields:['corrections'],valueFields:['inputId','runId'],titleKey:'suppCancelEvent',undo:'none'});
  FOUNDER_OPS.push({name:'restore',stage:'0.45',kind:null,fields:[],valueFields:['of','opId'],titleKey:'f02Restored',undo:'none'});
  // 乙2 單元 5：改先後（F14）及停做連新先後（F05）：一個操作多站多欄一次寫入，還原由 applyFounderOps 自己處理（現值仍等於寫入值的才還原）
  FOUNDER_OPS.push({name:'routeOrder',stage:'0.50',kind:'milestone',fields:['dependsOn','dependsAny','dependsPeriods','archivedAt'],valueFields:['route','stop','basis'],titleKey:'routeOrderSaved',undo:'restore'});
  // B1b 的處理函數 handleSheetConfirm 隨確認單一批加入 run.mjs，屆時再加 shell: 路徑
  var entryRows = [
    ['A1','content',['note:event','api:/api/intake']],['A2','content',['note:doc']],['A3','content',['note:adhoc']],['A4','content',['note:order']],['A5','content',['api:/api/minutes','note:minutes-speakers','note:minutes-draft']],['A6','content',[]],['A7','content',['api:/api/tell']],['A8','content',['api:/api/ext']],['A9','content',['shell:handleInterviewAnswer']],['A10','content',['note:debrief']],['A11','none',['note:help']],['A12','none',['note:feedback','note:brain-decide']],['A13','auto',['note:debate-start','note:debate-action']],['A14','none',['note:practice-prep','api:/api/practice']],['A15','content',['api:/api/intake','shell:handleIntake']],['A16','none',['api:/api/intake','shell:handlePrefill']],['A17','none',['note:ideate','api:/api/ideate']],
    ['B1','op',['api:/api/submit','shell:handleAsk']],['B1b','op',['api:/api/submit']],['B2','op',['shell:handleProofread']],['B3','op',[]],['B4','op',['op:moneyAdd']],
    ['C1','op',['op:reschedule','op:cancelNext','op:setNext','op:prepareFor']],['C2','none',['op:snooze','op:unsnooze']],['C3','op',['op:setTarget','op:setTaskDue']],['C4','op',['op:actorAdd','op:actorRename','op:actorKind','op:actorMerge','op:actorStatus','op:actorTeam','op:taskOwner']],['C5','op',['op:termAdd','op:termRename','op:termRemove']],['C6','none',['op:setRhythm','op:setPace','op:pauseZero','op:resumeZero','op:rolePause','op:roleResume','op:peopleSync','op:rolesSync']],['C7','op',['op:moneyVoid','op:moneyEvidence','op:moneyLink','op:moneyBalance','op:setGoalNumber']],['C8','op',['op:moneyImport','op:moneyUndoImport']],['C9','op',['op:canvasEdit','op:canvasSugAnswer']],['C10','none',['op:extEnable']],['C11','none',['op:setSourceUrl']],
    ['C12','op',['op:inputFix','note:inputfix']],
    ['D1','none',['note:ext-draft']],['D2','none',['cli:ask.mjs']],['D3','none',['api:/api/input-reread']],['D4','none',['api:/api/setup','api:/api/logo','api:/api/celebrations/seen']],['D5','none',['cli:skills/extend']],['D6','none',['cli:skills/install','cli:skills/update']],['E1','auto',['shell:rhythmRun']],['E2','auto',['shell:dailyLoop','shell:workItem']],['E3','auto',['shell:syncLedger']],['E4','none',['api:/api/retry']]
  ];
  var ENTRIES = entryRows.map(function(r) { return {id:r[0],routes:r[2],shape:r[1]}; });
  var linkRows = [['L1','milestone done','activate next milestone and ask nextAction','ask','0.45.0'],['L2','nextAction replaced and outcome unknown','ask old outcome','ask','0.46.0'],['L3','input corrected or withdrawn','list affected items','ask','0.45.0'],['L4','money has actor','ask about unfinished todos','ask','later'],['L5','actor inactive or merged','ask about todos and nextAction','ask','later'],['L6','milestone items done','show hint','hint','later'],['L7','money has evidence and actor','derive actor progress','derive','0.45.0'],['L8','event differs from overview','ask to update canvas or actor role','ask','0.46.0']];
  var LINK_RULES = linkRows.map(function(r) { return {id:r[0],when:r[1],then:r[2],result:r[3],version:r[4]}; });
  function isDay(v) { if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false; var d = new Date(v+'T00:00:00Z'); return !isNaN(d.getTime()) && d.toISOString().slice(0,10) === v; }
  function realDay(v) { return isDay(v) ? String(v) : ''; }
  function addDays(day,n) { if (!isDay(day)) return ''; var d = new Date(day+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); }
  function packTypeOf(p) {
    p = p && typeof p === 'object' ? p : {};
    if (PACK_TYPES.some(function(r) { return r.type === p.type; })) return p.type;
    if (p.help) return 'help'; if (p.ideate) return 'ideate';
    var k = p.rhythm && p.rhythm.kind;
    if (['interview','monthly','trial','second','opportunity','retire'].includes(k)) return k;
    if (k === 'debate') return 'debateOffer'; if (k === 'autoStop' || k === 'paused') return 'stop';
    if (p.peopleSync) return 'peopleSync'; if (p.rolesSync) return 'rolesSync';
    if (Array.isArray(p.questions) && p.questions.some(function(q) { return q && q.canvasSug; })) return 'canvasSug';
    if (Array.isArray(p.questions) && p.questions.some(function(q) { return q && q.proposal; })) return 'proposal';
    if (p.depth) return 'depth'; if (p.acceptance) return 'acceptance'; if (p.actionConfirm) return 'actionConfirm'; if (p.debate) return 'debate';
    if (p.request && ['adhoc','order'].includes(p.request.type)) return p.request.type; return 'general';
  }
  // F09：過期跟進題的狀況只在此判斷（地基乙介面第七節「相關」）。
  // 'current'：不是跟進題、資料不足、或仍有選項未過期；'overdueRelated'：全部選項已過期，而所屬是進行中的里程碑或對象屬進行中交易；'overdueUnrelated'：全部已過期而無關。
  function followUpState(q,ctx) {
    if (!q || !ctx || !realDay(ctx.today) || !Array.isArray(q.options)) return 'current';
    var options = q.options.filter(function(o) { return o && o.apply && o.apply.op === 'addFollowUp'; });
    if (!options.length) return 'current';
    // 呼叫者未傳 items 或 activeDealActorIds，即無法判斷相關與否：照舊問、照舊計數，不可靜默當作無關。
    if (ctx.items === undefined || ctx.activeDealActorIds === undefined) return 'current';
    var overdue = options.every(function(o) { return realDay(o.apply.date) && o.apply.date < ctx.today; });
    if (!overdue) return 'current';
    var items = Array.isArray(ctx.items) ? ctx.items : [];
    var active = ctx.activeDealActorIds instanceof Set ? ctx.activeDealActorIds : new Set(Array.isArray(ctx.activeDealActorIds) ? ctx.activeDealActorIds : []);
    var ids = Array.isArray(q.actorIds) ? q.actorIds.slice() : [];
    q.options.forEach(function(o) { if (!o) return; if (Array.isArray(o.actorIds)) ids = ids.concat(o.actorIds); if (o.apply && Array.isArray(o.apply.actorIds)) ids = ids.concat(o.apply.actorIds); });
    var related = ids.some(function(id) { return active.has(id); }) || options.some(function(o) { return items.some(function(i) { return i && i.kind === 'milestone' && i.id === o.apply.station && i.status === 'active'; }); });
    return related ? 'overdueRelated' : 'overdueUnrelated';
  }
  // 所有跟進選項均已過期且無關，才可不計。
  function obsoleteFollowUp(q,ctx) { return followUpState(q,ctx) === 'overdueUnrelated'; }
  function isRequired(type,q,ctx) { return !obsoleteFollowUp(q,ctx) && !!(q && typeof q === 'object' && !Array.isArray(q) && (type === 'ideate' || type === 'actionConfirm' || type === 'acceptance' && q.id === 'accept' || type !== 'acceptance' && q.acceptance || q.effect === 'now' || q.conflict || q.bind === 'results' || q.kind === 'money' || q.sameThing)); }
  // J1 單元 5（規則 R2）：確認單每一行「必須你決定」只在此判斷；伺服器確認、外殼、待決數字及畫面都用這一個。
  // 未定案的行，屬收支、同一件事、同日衝突或即時生效者才必答；只加紀錄的行（多一個來源、只入時間線、已在另一張單、雜項）不用答，
  // 唯一例外是「已做」一行被認作同一件事：要你答是不是同一件事。
  function rowMustAnswer(q) {
    if (!q || typeof q !== 'object' || q.closed && !q.reopened) return false;
    var row = q.row || {};
    // J1 單元 16（R5）：引句對不上原文（或沒有引句）的行必須你決定；雜項另由「其他雜項」處理（單元 17）
    if (row.quoteFound === false && row.op !== 'misc' && row.op !== 'elsewhere') return true; // 「已在另一張單」的行不會寫入，不計
    // J7：會議紀錄沒有寫明由誰做的待辦必須你決定（不可照建議寫錯誰去做）
    if (row.ownerUnsure === true && row.op === 'add') return true;
    // 乙2 審閱丙 3：每月一期的行，凡不是按事件月份對得上的期（該月已確認而建議作補證明、日期不明、對不上）必須你揀，不可照建議靜靜當補證明
    if (row.kind === 'milestone' && row.field === 'period' && row.period && row.period.why && row.op !== 'misc' && row.op !== 'elsewhere') return true;
    return (q.sameThing && row.kind === 'taskDone' || ['reinforce','timeline','elsewhere','misc'].indexOf(row.op) < 0) && isRequired('changeList', q);
  }
  // 確認單哪些行放入「要你決定」組（逐行顯示、有按鈕）：必答的行，及一切會改現況的行（需求 B06：不可藏在預設收起處而照建議寫入）。
  function rowToDecide(q) {
    if (!q || typeof q !== 'object' || q.closed && !q.reopened) return false;
    return rowMustAnswer(q) || ['update','add','close'].indexOf((q.row || {}).op) >= 0;
  }
  function isKey(pack,q,ctx) {
    if (!q || typeof q !== 'object') return false; ctx = ctx || {}; var type = packTypeOf(pack), items = Array.isArray(ctx.items) ? ctx.items : [];
    if (obsoleteFollowUp(q,ctx)) return false;
    if (isRequired(type,q,ctx) || ['stop','trial','second','retire','whatNext'].includes(type)) return true;
    // 12-10 真走查三項①：今日一頁的補資料題（daily-packet fillQuestions 的 fill 記號）未答時 Zero 停着等，計入待決，不收在「可再補充」；不是必答（其餘照建議照樣可答）
    if (q.fill === 'daily') return true;
    var fk = typeof ctx.factKeyOf === 'function' ? ctx.factKeyOf(q,pack) : q.factKey || ''; fk = typeof fk === 'string' ? fk : '';
    if (fk.indexOf('assumption:') === 0) { var aid = fk.slice(11).split(':')[0], a = items.find(function(i) { return i && i.kind === 'assumption' && i.id === aid; }); if (a && Array.isArray(a.milestoneIds) && items.some(function(i) { return i && i.kind === 'milestone' && i.status === 'active' && a.milestoneIds.includes(i.id); })) return true; }
    if (fk === 'nextAction' || fk.indexOf('nextAction:') === 0) return true;
    var limit = addDays(ctx.today,14), row = q.row || {}, target = q.target || row.target, item = items.find(function(i) { return i && i.id === target; });
    function due(v) { return !!(limit && realDay(v) && v <= limit); }
    if (q.kind === 'date' && due(q.value) || row.field === 'dueAt' && due(row.to) || item && due(item.dueAt)) return true;
    var ids = [].concat(Array.isArray(q.actorIds)?q.actorIds:[],Array.isArray(row.actorIds)?row.actorIds:[]), match = /^actor:([^:]+)/.exec(fk); if (match) ids.push(match[1]);
    var active = ctx.activeDealActorIds instanceof Set ? ctx.activeDealActorIds : new Set(Array.isArray(ctx.activeDealActorIds)?ctx.activeDealActorIds:[]); return ids.some(function(id) { return active.has(id); });
  }
  function packPending(p,answers,ctx) {
    answers = answers || {}; ctx = ctx || {};
    var result = { counted:false, requiredLeft:0, optionalIds:[] };
    if (!p || typeof p !== 'object' || !Array.isArray(p.questions)) return result;
    if (Object.prototype.hasOwnProperty.call(p,'rolesSync')) return result;   // J2 U14：舊崗位確認題包當已完結（崗位退場，不改寫題包檔）
    var a = answers[p.id] && answers[p.id].answers || {}, type = packTypeOf(p), sheet = Object.prototype.hasOwnProperty.call(p,'sheet') || type === 'changeList';
    var until = ctx.snoozes && ctx.snoozes[p.id] && ctx.snoozes[p.id].until;
    var excluded = type === 'help' || realDay(until) && realDay(ctx.today) && until > ctx.today;
    p.questions.forEach(function(q) {
      if (!q || q.closed) return;
      var exists = Object.prototype.hasOwnProperty.call(a,q.id) && a[q.id] != null, required = type === 'changeList' ? rowMustAnswer(q) : isRequired(type,q,ctx), v = exists && a[q.id].value;
      var empty = v == null || v === '' || Array.isArray(v) && v.length === 0;
      if (required && (!exists || empty)) result.requiredLeft++;
      if (!sheet && !exists && !isKey(p,q,ctx)) result.optionalIds.push(q.id);
      // 補資料題（fill）空白答案不算答了：Zero 照樣在等（pace-lib freePlan 不計空白），所以照計待決（Sol 12-10 審閱）
      if (!excluded && (sheet ? !exists : isKey(p,q,ctx) && (!exists || (required || q.fill === 'daily') && empty))) result.counted = true;
    });
    return result;
  }
  function countPending(packs,answers,ctx) {
    ctx = ctx || {}; var count = 0;
    (Array.isArray(packs)?packs:[]).forEach(function(p) { if (packPending(p,answers,ctx).counted) count++; });
    return count + (Array.isArray(ctx.inputs)?ctx.inputs.filter(function(i) { return i && i.code === 'failed'; }).length:0) + (Array.isArray(ctx.minutesDrafts)?ctx.minutesDrafts.length:0);
  }
  function unifiedStatus(kind, record, today) {
    if (!record || typeof record !== 'object' || Array.isArray(record) || !['todo','milestone','assumption','watch','nextAction','actor','misc'].includes(kind)) return null;
    var status = 'active', flags = [], date = '';
    if (kind === 'todo') {
      if (record.status === 'cancelled') status = 'cancelled';
      else if (record.status === 'done') status = record.needsAcceptance && !record.acceptedBy ? 'active' : 'done';
      else {
        status = record.status === 'planned' || !['active','blocked','waiting','review'].includes(record.status) ? 'notStarted' : 'active';
        if (record.status === 'blocked') flags.push('blocked');
        if (record.status === 'waiting') flags.push('awaitingFounder');
        if (record.waitFor && record.waitFor.kind === 'external') status = 'waitingOther';
      }
      date = record.dueAt;
    } else if (kind === 'milestone') {
      if (record.archivedAt || record.pathStatus === 'retired') status = 'cancelled';
      else if (record.state === 'done') status = 'done';
      else if (['active','blocked','waiting'].includes(record.state)) {
        status = 'active';
        if (record.state === 'blocked') flags.push('blocked');
        if (record.state === 'waiting') flags.push('awaitingFounder');
      } else status = 'notStarted';
      if (record.pendingReview) flags.push('pendingReview');
      date = record.targetDate;
    } else if (kind === 'assumption') status = record.status === 'dropped' ? 'cancelled' : 'active';
    else if (kind === 'nextAction') {
      status = record.cancelledAt ? 'cancelled' : record.text && isDay(record.date) ? 'active' : 'notStarted';
      if (record.pendingUpdate) flags.push('awaitingFounder');
      date = record.date;
    } else if (kind === 'actor') {
      if (record.mergedInto) { status = 'cancelled'; flags.push('merged'); }
      else if (record.status === 'inactive') status = 'cancelled';
    } else if (kind === 'misc') status = record.status === 'sorted' ? 'done' : record.status === 'dismissed' ? 'cancelled' : 'active';
    if (isDay(date) && isDay(today) && date < today && status !== 'done' && status !== 'cancelled') flags.push('overdue');
    return { status:status, flags:FLAGS.filter(function(f) { return flags.includes(f.key); }).map(function(f) { return f.key; }) };
  }
  var SCHEMA = {tableVersion:1,OPS:'ops',SAME_THING_DAYS:7,KINDS:KINDS,RETURN_NAMES:RETURN_NAMES,FORM_TYPES:FORM_TYPES,STATUS:STATUS,FLAGS:FLAGS,STATUS_MAP:STATUS_MAP,PACK_TYPES:PACK_TYPES,FOUNDER_OPS:FOUNDER_OPS,ENTRIES:ENTRIES,LINK_RULES:LINK_RULES,isDay:isDay,realDay:realDay,addDays:addDays,packTypeOf:packTypeOf,isRequired:isRequired,rowMustAnswer:rowMustAnswer,rowToDecide:rowToDecide,followUpState:followUpState,isKey:isKey,packPending:packPending,countPending:countPending,unifiedStatus:unifiedStatus};
  g.SCHEMA = SCHEMA;
  if (typeof module === 'object' && module.exports) module.exports = SCHEMA;
})(typeof globalThis !== 'undefined' ? globalThis : this);
