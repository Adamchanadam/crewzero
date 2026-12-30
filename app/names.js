// CrewZero：所有畫面名稱嘅唯一定義。改名只改呢度；頁面、外殼（run.mjs）同測試都由呢度讀。
// 規則：名稱（頁名、分頁、標題、按鈕、標記、欄名、步驟名）一律書面語，唔可以有口語字（COLLOQUIAL）；
// 說明句可以白話。公司概覽嘅欄名由格式（資料嘅 plan 欄）決定，唔用 AI 寫入資料嘅 label。
(function (g) {
  // 口語字（2026-10-28 擴充：進行式「緊」、搵、諗、俾、語氣詞；「關係」「聯係」入面嘅「係」唔算；
  // 主線真機核對補：連住、盤生意、成盤、講盤、個位、最平。作連接詞用嘅「同」機械判斷唔到，固定字串靠人手覆核）
  var COLLOQUIAL = /[嘅咗乜唔喺啲咁冇佢嚟哋嗰呢噉嘢啱撳睇揀仲畀晒咩搵諗俾啦喇囉咪]|(?<![關聯維])係|而家|點樣|點解|點先|同埋|邊個|邊度|邊類|邊部分|幾時|幾耐|幾多|頂住|連住|盤生意|成盤|講盤|個位(?!數)|最平|(?:做|擬|寫|備|改|讀|等|判|攻|排|理|開|跑|查|試|整|講|行|跟|傾|放)緊/g;

  // 三款 AI 工具的名稱及指令叫法（唯一定義，P18-b）：Antigravity 照 0.45.0 舊寫法及第 1 批技能列表（不帶插件名），未經真對話核實，第 10 批照實際所見只改這裏
  var TOOLS = { claude: { label: 'Claude Code', cmd: '/crewzero:' }, codex: { label: 'Codex', cmd: '$crewzero:' }, agy: { label: 'Antigravity', cmd: '/' } };
  // 叫法所用的工具（安裝所用，ask-lib.mjs currentTool）：頁面先讀伺服器在 <html data-cz-tool> 標明的值（未配對亦有），其後 /api/status 的 tool 以 N.setTool 設定；都沒有照 Claude Code
  var tool = (function () { try { var t = g.document && g.document.documentElement && g.document.documentElement.getAttribute('data-cz-tool'); return Object.prototype.hasOwnProperty.call(TOOLS, t) ? t : 'claude'; } catch (e) { return 'claude'; } })();
  var toolOf = function (id) { return TOOLS[id || tool] || TOOLS.claude; };
  var cmdOf = function (skill, id) { return toolOf(id).cmd + skill; };
  // 重新打開 CrewZero 的唯一說法（按現用工具顯示打法）
  var open = function () { return '請在 ' + toolOf().label + ' 對話輸入 ' + cmdOf('dashboard') + '，或說「打開 CrewZero」'; };
  var ui = {
    confirmedEyebrow: '公司概覽・已確認', confirmedAtLabel: '確認於 {date}', confirmedInstant: '公司一句、目前目標及期限、下一個對外動作改了即時存好，不用再確認；其他內容（例如現況）改後要按確認，才會交給 Zero',
    confirmedEditSentence: '修改這一句', confirmedSave: '儲存', confirmedCancel: '取消', confirmedSaving: '儲存中…', confirmedSaved: '已儲存',
    // A13 一頁公司資料（2026-12-03）：複製現行公司資料全文，貼入你慣用的 AI 工具
    copyCompanyPage: '複製公司資料', copyCompanyPageHint: '把現行公司資料全文複製，貼入你慣用的 AI 工具；未定的事會寫明要先問你。',
    copyCompanyPageDone: '已複製公司資料（{n} 字），可貼入你的 AI 工具。', copyCompanyPageFail: '未能自動複製：已在下面選取公司資料全文，請按 Ctrl+C（電腦）或長按（手機）複製。',
    confirmedSaveError: '未能儲存', confirmedLostOnLeave: '離開此頁後，這次輸入不會保留。', confirmedGoalBlock: '目標及下一步', confirmedGoal: '目前目標',
    confirmedStatus: '現況', confirmedEditRow: '修改{row}', confirmedEdit: '修改', confirmedUnset: '未定',
    confirmedDeadline: '期限：{date}', confirmedNextHint: '改了不會自動請 Zero 重新整理要點及事實；要的話在「交給 Zero」說一聲。',
    confirmedNextFocus: '你叫 Zero 集中準備的對外動作',
    confirmedNextLine: 'Zero 每日優先做「{milestone}」的工作（補缺少的資料仍排最前）。',
    confirmedNextLineDone: '所屬里程碑「{milestone}」已完成；按「修改」可選另一個。',
    confirmedNextLineNone: '未有所屬里程碑：Zero 照路線次序工作。',
    confirmedNextMilestone: '屬哪個里程碑', confirmedNextNoMilestone: '未有所屬里程碑',
    confirmedNextCurrent: '（現時）', confirmedNextDoneMark: '（已完成）', confirmedRestTitle: '查看 Zero 擬概覽時的其他內容',
    confirmedStatusHint: '確認後，標了已發生並達到完成程度的事項，相關里程碑會標為完成。', confirmedStatusSave: '確認這項修改', confirmedNotHappened: '未發生',
    confirmedPrevious: '上次修改：{date}，原為「{before}」', redoTitle: '重新擬定公司概覽', redoAsk: '重新擬定公司概覽？', redoHow: '按「開始」後到「告訴 Zero」，可補充新的資料或文件，Zero 會據此重擬公司概覽。現有的里程碑和事項，會先請你選擇保留、併入新內容或歸檔；有進度而你未作答的，不會被自動歸檔。', redoPause: '新概覽確認前，Zero 會暫停每日工作；舊概覽及之後的進度、工作和紀錄全部保留，不會因重新擬定而消失。', redoStart: '開始', redoCancel: '取消',
    confirmedUnsent: '你有 {n} 項未確認的修改（只在這部電腦，確認後才交 Zero）', confirmedDiscard: '放棄',
    // U03：一份問卷一次答完
    u03Suggestion: 'Zero 建議', u03Yes: '對', u03No: '不對',
    u03Total: '共 {n} 題，每次顯示三題', u03Adopt: '其餘照 Zero 建議（{n} 題）', u03Snooze: '暫緩到下星期',
    u03Save: '已自動儲存在這部裝置 · 中途離開，回來會由未答的一題繼續；換另一部裝置不會帶過去。',
    // J3 單元 A（SYN-G3-11）：題包內容改了而題號不變時，舊草稿只沿用內容沒有改的題
    askDraftQChanged: '第 {n} 題的內容已更新，你之前在這部裝置的作答已清走，請重新作答。', askDraftQChangedAll: '題目有更新，你之前在這部裝置的作答已清走，請重新作答。',
    u03Resume: '歡迎回來。已答 {n} 題，答案仍在這部裝置；可繼續作答。',
    u03GroupDone: '✓ 第 {a}–{b} 題（已答）', u03Edit: '修改', u03CloseGroup: '收起',
    u03NextGroup: '答完以上 {n} 題，第 {a}–{b} 題會在這裏出現。',
    u03Progress: '已答 {n}／{t} · 必須你答的 {m} 題未答', u03Finish: '完成', u03Missing: '請先回答第 {numbers} 題。',
    u03Done: '✓ 這份問卷已完成', u03DoneDetail: '已交出 {n} 題：你答 {a} 題，{b} 題照 Zero 建議，{c} 題留空。', u03Back: '回到待決事項（尚有 {n} 項）',
    // 0.45.0 統一名稱及交給 Zero 頁頂入口
    sch_kind_milestone: '里程碑',
    sch_kind_todo: '要做的事',
    sch_kind_assumption: '假設',
    sch_kind_watch: '留意數字',
    sch_kind_nextAction: '下一個對外動作',
    sch_kind_actor: '聯絡人',
    sch_kind_term: '常用名稱',
    sch_kind_money: '收支',
    sch_kind_canvasCell: '生意模式圖的一格',
    sch_kind_goal: '目標',
    sch_kind_input: '交給 Zero 的事',
    sch_kind_minutes: '會議紀錄',
    sch_kind_event: '時間線',
    sch_kind_misc: '其他雜項',
    sch_kind_pack: '問題',
    sch_kind_answer: '答案',
    sch_kind_interview: '每週訪問',
    sch_kind_role: 'Zero 崗位',
    sch_kind_op: '你的操作',
    sch_kind_run: 'Zero 工作紀錄',
    sch_form_happened: '發生了一件事',
    sch_form_minutes: '會議紀錄或逐字稿',
    sch_form_receipt: '收據或單據',
    sch_form_doc: '文件',
    sch_form_ask: '請 Zero 做一件事',
    sch_form_plan: '想改計劃',
    sch_form_other: '其他',
    sch_form_debrief: '會後紀錄',
    sch_form_interview: '每週訪問的答案',
    sch_st_notStarted: '未開始',
    sch_st_active: '進行中',
    sch_st_waitingOther: '等對方',
    sch_st_done: '已完成',
    sch_st_cancelled: '已取消',
    sch_flag_blocked: '受阻',
    sch_flag_awaitingFounder: '待你回覆',
    sch_flag_awaitingAcceptance: '待你驗收',
    sch_flag_trial: '試行中',
    sch_flag_proposed: 'Zero 建議',
    sch_flag_pendingReview: '待你處理',
    sch_flag_merged: '已合併',
    sch_flag_unassigned: '未指定里程碑',
    sch_flag_dateAssumed: '日期屬假定',
    assumedDayNote: '未有確實日子，{d}是交入日',
    sch_flag_overdue: '逾期',
    sch_flag_stale: '當日說法',
    sch_pack_help: '求助',
    sch_pack_ideate: '和 Zero 一起想',
    sch_pack_interview: '每週訪問',
    sch_pack_monthly: '每月覆核',
    sch_pack_trial: '試行到期',
    sch_pack_second: '同時開始第二個里程碑',
    sch_pack_debateOffer: '紅藍對打建議',
    sch_pack_opportunity: '新機會',
    sch_pack_stop: 'Zero 暫停',
    sch_pack_retire: '里程碑逾期',
    sch_pack_peopleSync: 'Zero 整理聯絡人',
    sch_pack_rolesSync: 'Zero 整理崗位',
    sch_pack_event: '確認發生了的事',
    sch_pack_canvasSug: '生意模式圖建議',
    sch_pack_proposal: 'Zero 提議修改公司資料',
    sch_pack_depth: '深度檢查',
    sch_pack_acceptance: '驗收',
    sch_pack_actionConfirm: '確認行動',
    sch_pack_debate: '紅藍對打',
    sch_pack_adhoc: '請 Zero 做一件事',
    sch_pack_order: '想改計劃',
    sch_pack_general: '問題',
    sch_pack_changeList: '確認單',
    sch_pack_whatNext: '接下來？',
    taskDone: '已完成：{t}',
    taskCancel: '已取消：{t}',
    taskRetitle: '已改標題：「{a}」改為「{b}」',
    milestoneUndone: '已撤回里程碑「{s}」的「已完成」',
    milestoneArchive: '已停做里程碑「{s}」',
    milestoneRestore: '已還原里程碑「{s}」',
    assumptionGrade: '假設「{h}」的級別改為{g}',
    assumptionDrop: '已歸檔假設「{h}」',
    inputFix: '更正「{t}」：{how}',
    sheetFix: '已撤回「{t}」',
    inputFixDate: '日期改為 {d}',
    inputFixType: '類型改為{k}',
    inputFixWithdraw: '已撤回',
    mnyUnvoided: '已取消作廢',
    mnyRefund: '記下退款',
    mnyEdited: '修改收支紀錄',
    mnyUnvoid: '取消作廢',
    giveCompact: '＋ 交給 Zero', giveMore: '更多選項（類型、Google 連結）',
    giveTitle: '交給 Zero',
    // R-1（2026-12-03）：會議紀錄頁面第一版收起，逐字稿改在 AI 工具說「轉會議紀錄」（框內 tellDiscuss 一句），提示及說明不再寫逐字稿
    givePlaceholder: '寫一兩句（按 @ 選聯絡人）、貼上全文，或放入檔案……',
    giveContent: '交給 Zero 的內容',
    giveFile: '放入檔案',
    giveSend: '送出',
    // 頁頂收起列的按鈕只會打開表單，所以不叫「送出」（需求 B01；J1 單元 20，N-001）
    giveOpenForm: '填寫',
    giveLead: '見面結果、會議紀錄、收據、想改的計劃，都可以交給 Zero。寫一兩句、貼上全文，或只放檔案都可以；想改計劃就要寫明怎樣改。',
    giveFiles: '檔案（可選）',
    giveFileHint: 'PDF、Word、相片等，每份最多 25MB',
    // J3 相片縮圖（創辦人 2026-12-12「可以，只存縮小版」）：「交給 Zero」及交資料頁揀檔處
    photoShrinkNote: '較大的相片會先縮小至長邊 2,576 像素才送出，CrewZero 只存縮小版。',
    giveReceiptLead: '交收據', giveReceiptHint: '可附檔。只貼文字時，請在原文寫齊金額（連貨幣，例如 HK$300）、日期、對方和付款方式。你確認後才入帳。',
    giveDate: '這件事發生在哪天？（可選）',
    dateToday: '今日', dateUnsure: '記不起確實日子',
    // 留空與按「記不起確實日子」送出的資料相同（伺服器都暫按今日、標假定），所以同一句說明（J1 單元 20，SYN-G3-4）
    giveDateEmpty: '不填也可以：Zero 會從原文找日期，找不到就暫按今日記下（屬假定）；要改現有紀錄的，會在確認單先問你。',
    giveDatePicked: '已選擇 {m} 月 {d} 日。',
    dateAssumedLabel: '日期屬假定。',
    giveDateAssumed: 'Zero 會暫按今日記下；會改現況的內容會在確認單逐項問你，較舊的說法不會蓋過現有紀錄。',
    meetingDate: '會面日期',
    meetingDateHelp: '會面哪天發生，Zero 就按哪天和現有紀錄比較先後；不設預設日期。',
    giveKind: '這次是（可選）',
    giveKindHint: '不選也可以，Zero 會自己判斷，你可在確認單改。',
    giveAfter: '送出後，Zero 會整理一張確認單；你按「確認」後才會記入。只加紀錄、不改現況的，Zero 會直接記入。',
    giveSubmit: '送出給 Zero',
    giveTrack: '查看進度', giveTrackDone: '查看結果',
    giveReadDone: '已收到（{t}）。Zero 已讀完「{s}」，確認單等你確認；按「查看結果」。',
    giveReadDoneEmpty: '已收到（{t}）。Zero 已讀完，確認單等你確認；按「查看結果」。',
    giveReadFailed: '已收到（{t}）。Zero 未能處理「{s}」；按「查看進度」看原因及重試。',
    giveReadFailedEmpty: '已收到（{t}）。Zero 未能處理；按「查看進度」看原因及重試。',
    giveReadAuto: '已收到（{t}）。Zero 已讀完「{s}」並直接記入（只加紀錄、不改現況，不用你確認）；按「查看結果」。',
    giveReadAutoEmpty: '已收到（{t}）。Zero 已讀完並直接記入（只加紀錄、不改現況，不用你確認）；按「查看結果」。',
    giveReadNoEffect: '已收到（{t}）。Zero 已讀完「{s}」，沒有要改的紀錄；按「查看結果」看原因。',
    giveReadNoEffectEmpty: '已收到（{t}）。Zero 已讀完，沒有要改的紀錄；按「查看結果」看原因。',
    giveAgain: '再交一件',
    giveClose: '收起',
    giveGoogleLink: '加 Google 連結',
    giveReceivedTime: '已收到（{t}）。',
    giveWaitAi: 'AI 工具未設定；到「系統設定」設定後，Zero 會自動開始處理，不用再交一次。', giveWaitPaused: '你暫停了 Zero；恢復後 Zero 會自動開始處理，不用再交一次。', giveWaitQueued: '正在排隊；Zero 做完手上的工作便會處理。',
    giveReading: 'Zero 正在讀「{s}」，通常 1 分鐘內整理好確認單；按「查看進度」可在同一頁等。',
    giveReadingEmpty: 'Zero 正在讀，通常 1 分鐘內整理好確認單；按「查看進度」可在同一頁等。',
    brand: 'CrewZero',
    // 分頁（導航）
    pending: '待決事項',
    company: '公司概覽',
    log: '決定紀錄',
    // 常用名稱表
    term_title: '常用名稱表',
    term_intro: '公司的產品、活動及其他專有名稱。Zero 整理會議紀錄時，會按這裏的寫法改正錯字。新名稱由 Zero 整理，需要你決定的會先問你；你也可以自己新增。',
    term_kind_product: '產品或服務',
    term_kind_campaign: '活動或計劃',
    term_kind_other: '其他專有名稱',
    term_alias: '另一個寫法：{a}',
    term_from_event: '{d}加入，來自你記下的事',
    term_from_doc: '{d}加入，來自你交出的文件',
    term_from_chat: '{d}加入，來自你和 Zero 的討論',
    term_from_manual: '{d}由你加入',
    term_empty: '常用名稱表還沒有名稱。你記下的事提到新的產品或活動名稱時，Zero 會建議加入；你也可以按「新增名稱」自己加入。',
    term_add: '新增名稱',
    term_name: '名稱',
    term_kind: '類別',
    term_addBody: '輸入名稱並選擇類別。這裏只記名稱，不記價錢、聯絡方式或其他資料。',
    term_addDo: '加入',
    term_current: '現有名稱：{n}',
    term_currentAlias: '現有名稱：{n}；另一個寫法：{a}',
    term_fixRemove: '從常用名稱表刪除',
    term_renameBody: '輸入新的名稱。舊名稱會保留為另一個寫法，Zero 之後見到舊名稱會改用新名稱。',
    term_delTitle: '從常用名稱表刪除「{n}」？',
    term_delBody: '刪除後，Zero 不再按這個名稱改正會議紀錄，也不會再建議加入。之後你仍可以自己新增。',
    term_delDo: '刪除',
    term_errDuplicate: '常用名稱表已有這個名稱。',
    term_errCompany: '這是公司本身的名稱，不用加入常用名稱表。',
    term_errInList: '這個名稱已在聯絡人中，不用重複加入。',
    term_errFull: '常用名稱表已有 60 個名稱。請先刪除不再使用的名稱。',
    contextTaskAsk: '{a}：更新原有一項日程？',
    contextTaskJudge: '日程已有同一件事。更新原有一項，日程不會多出重複的項目。',
    contextTaskUpdateOption: '更新原有一項，日期改為 {d}',
    contextTaskAddOption: '這是另一件事，另加一項日程',
    contextTaskSkipOption: '不加入日程',
    contextRevisionProtected: '「{a}」的日程已按較新的會議紀錄更新，今次修改沒有自動改動日程',
    contextRevisionDone: '「{a}」的日程已完成或取消，今次修改沒有改動日程',
    contextOverviewFrom: '公司概覽的里程碑「{n}」',
    contextWhyPastPart: '{f}「{q}」',
    contextWhyPast: '（以往紀錄：{p}）',
    contextSameTaskDropped: '日程對應已丟棄：{r}',
    contextCompareDropped: '以往紀錄對照已丟棄：{r}',
    contextCompareTitle: '對照以往紀錄',
    contextCompareNotice: '只供參考，不會改動任何紀錄',
    contextCompareNow: '今次會議紀錄：',
    contextCompareFrom: '{f}：',
    // 按日期逐項判斷（0.44.0）：{d}、{c} 為「11 月 10 日」寫法
    journeySrcFrom: '開局旅程', journeySrcAt: '你的原話',
    journeyPrepared: '你的一句構思及和 Zero 一起想的選擇', journeyPreparedLine: '已準備好：{x}',
    // 資訊模型第一期：已代你收起的問題（摺疊區）
    factClosedTitle: '已收起（{n}）',
    factClosedNote: '你標示不用再問的題，以及 Zero 因已有較新問題或現有紀錄而收起的題；需要可以取回再答。',
    factWhySuperseded: '已有較新的同一問題',
    factWhyApplied: '現有紀錄已是這個答案',
    factWhyInterview: '已有較新一期訪問',
    factWhyFrom: '來自 {t}',
    factReopen: '取回',
    factReopened: '已取回，會再在待決事項出現。',
    factClosedStale: '這一題已收起，答案未有套用；如需要，請在「已收起」取回再答',
    factClosedStaleWith: '這一題已收起，你的答案「{a}」未有套用；如需要，請在「已收起」取回再答。',
    factNowSource: '現有紀錄來自：{s}',
    factReopenBusy: '其他工作正在更新待決事項，請稍後再按一次。',
    pendingSameTitle: '{t}（{d}收到）',
    dpSrcMeeting: '會議', dpSrcEvent: '事件紀錄', dpSrcDoc: '文件',
    dpWhereMeeting: '會上', dpWhereEvent: '記錄的事中', dpWhereDoc: '文件中',
    dpBasisNewer: '依據：{d}的{src}；現有紀錄的日期為 {c}。',
    dpBasisNoCurrent: '依據：{d}的{src}；現有紀錄沒有這一項。',
    dpBasisUndated: '依據：{d}的{src}；現有紀錄沒有日期，未能比較先後。',
    dpBasisSameDay: '依據：{d}的{src}；現有紀錄的日期同為 {c}。兩個說法並列，請你決定。',
    dpBasisAssumed: '這件事沒有提供日期，未能判斷是否較現有紀錄新，因此建議維持現有。',
    dpBasisDocUndated: '文件未載日期，未能判斷是否較現有紀錄新，因此建議維持現有。',
    dpPairOld: '現有紀錄', dpPairOldDated: '現有紀錄（{c}）', dpPairNow: '{d}的{src}', dpPairNowUndated: '今次的說法',
    dpOlderNote: '{d}{where}的說法「{x}」較舊，未有寫入；現時的紀錄來自 {c}。',
    dpMissingAsk: '是否補記 {d}的資料：{x}？',
    dpMissingYes: '補記，並標明為 {d}的資料',
    dpMissingNo: '不補記',
    dpMissingDone: '已補記 {d}的資料：{t}',
    dpLabelOlder: '當日說法：', dpLabelNewer: '較新說法：', dpLabelUnclear: '未能比較先後：',
    dpCardTitle: '當日說法及較新說法',
    dpOverviewNewer: '{d}{where}的說法是「{x}」，較公司概覽（{c}確認）新，請到公司概覽更新。',
    dpOverviewMissing: '{d}{where}的說法是「{x}」；公司概覽未有這一項，如需要請到公司概覽補上。',
    dpOverviewUnclear: '{d}{where}的說法是「{x}」，公司概覽為「{now}」，未能判斷先後；如需要請到公司概覽更新。',
    // J1 單元 18（創辦人 2026-11-22 08:4x 選簡單做法）：價錢說法的提示改為指向生意模式圖「收入」一格，旁有「改收入一格」由你寫定
    dpPriceNewer: '{d}{where}的說法是「{x}」，較生意模式圖「收入」一格（{c}）的「{now}」新。要更新，按「改收入一格」由你寫定。',
    dpPriceMissing: '{d}{where}的說法是「{x}」；生意模式圖「收入」一格未有這個價錢。要記下，按「改收入一格」由你寫定。',
    dpPriceUnclear: '{d}{where}的說法是「{x}」，公司概覽為「{now}」，未能判斷先後。如要更新，按「改收入一格」由你寫定。',
    fbEditRevenue: '改收入一格',
    dpTopic_price: '價錢', dpTopic_scale: '規模', dpTopic_role: '角色',
    dpAllOlderReason: '這件事的內容較公司紀錄舊；相關紀錄已有較新的資料，因此沒有改動。',
    dpApplyKept: '「{a}」維持不變：公司紀錄已有 {c}的較新資料',
    dpNoDateContext: '你記錄了一件事（沒有提供日期）：「{t}」。Zero 據此擬定以下更新，每項經你確認後才會生效。',
    dpAsOfDropped: '個別說法的日期已丟棄：{r}',
    nextDateDropped: '下一個對外動作的日子 {d} 未見於原文或早於事件日期，不帶入',
    mnyTextMissingLog: '只貼文字的款項未有寫明：{f}；不出入帳行',
    dpOverviewDropped: '價錢、規模或角色對照已丟棄：{r}',
    inStKeptNewer: '已有較新紀錄',
    contextTaskOld: '日程原有一項',
    contextTaskNow: '今次會議紀錄',
    contextTaskFrom: '來自 {f}',
    contextTaskBy: '{d}前',
    newTermAsk: '這件事提到「{n}」：加入常用名稱表？',
    newTermSug: 'Zero 建議類別：{k}',
    newTermJudge: '加入後，Zero 整理會議紀錄時會按這個寫法改正錯字；之後可在「聯絡人」頁的常用名稱表改名稱或刪除。',
    newTermYes: '加入常用名稱表（{k}）',
    newTermNo: '不加入',
    newTermAlias: '是「{n}」的另一個寫法，記為別名',
    newTermOther: '另一個名稱，加入常用名稱表（{k}）',
    termAdded: '已加入常用名稱表：{n}（{k}）',
    termAliased: '已記為「{n}」的另一個寫法',
    termNotApplied: '「{n}」沒有加入常用名稱表：名稱表或聯絡人已有這個寫法，或名稱表已滿。',
    termAliasFull: '「{a}」未能記為「{n}」的另一個寫法：每個常用名稱最多五個寫法。要改用新寫法，可先刪除「{n}」，再以新名稱加入。',
    term_errAliasFull: '這個常用名稱已有五個寫法，不能再改名（改名會把舊名稱多加為一個寫法）。要改用新名稱，可先刪除這個名稱，再以新名稱加入；舊的寫法會一併刪去。',
    actorInactiveSame: '聯絡人已有「{n}」（已不再接觸），未有加入：如是同一人，可在聯絡人頁「已不再接觸」一欄按「恢復接觸」；如不是，請改用另一個名稱，或選不加入。',
    termSkipped: '沒有加入常用名稱表：{n}',
    termRenamed: '常用名稱「{a}」已改為「{b}」',
    termRemoved: '已從常用名稱表刪除「{n}」',
    minReadTerms: '常用名稱表（創辦人已確認的產品、活動及專有名稱；只供核對寫法，不是會議內容）：',
    // 區段標題
    aiWork: 'Zero 近期工作',
    aiAfter: 'Zero 後續工作',
    aiOutputs: 'Zero 產出（按此展開）',
    yourNext: '你的下一步',
    // J3 單元 F（R4）：附不上的創辦人文件由程式照實列在成果底（看板工作、答題後續；今日一頁在資料包照列）
    docsLeftH: '未能附上的文件',
    docsLeftNote: '程式核對：做這件工作時，以下文件的原文沒有附給 Zero。',
    aiFollowAsk: 'Zero 追問',
    otherPending: '其他待決事項',
    answeredBefore: '已作答（{n} 題）',
    answeredN: '作答 {n} 題',
    noPending: '目前沒有待決事項',
    noLog: '尚無紀錄',
    logOlderDecisions: '另有 {n} 項較早的決定未有在這裏列出；紀錄照舊保存。',
    offline: '未能連線',
    sending: '送出中……',
    resend: '★ 重新送出',
    sent: '已交 Zero 處理',
    nQuestions: '{n} 題',
    restTitle: '其餘 {n} 題：暫按 Zero 建議',
    route: '里程碑路線',
    restAI: 'Zero 已擬好的其他內容',
    details: '細節、出處與假設',
    replyBox: '確認內容',
    yourAnswers: '本次答案',
    nowItems: '確認後即時生效',
    fullReply: '查看回覆全文',
    batchHero: '本批 {n} 題',
    batchHeroRest: '本批 {n} 題，其餘 {r} 題暫按 Zero 建議',
    packDone: '這份問卷已全部作答',
    // 按鈕
    answerN: '作答（{n} 題）',
    viewEdit: '查看／修改',
    goConfirm: '前往確認',
    allLog: '全部決定紀錄',
    adoptGo: '採用 Zero 建議並繼續',
    adoptRestGo: '其餘採用 Zero 建議並繼續',
    confirmGo: '確認並繼續',
    adoptStart: '採用 Zero 建議並開始',
    adoptRestStart: '其餘採用 Zero 建議並開始',
    confirmStart: '確認並開始',
    oneByOne: '逐題作答（約 1 分鐘）',
    answerNow: '現在作答',
    next: '下一題 →',
    adoptOne: '採用 Zero 建議',
    useDate: '選用此日期',
    custom: '自訂答案…',
    useCustom: '使用自訂答案',
    collapse: '收起',
    restore: '還原 Zero 建議',
    submit: '確認並交 Zero 處理',
    back: '返回修改',
    moreN: '繼續作答（{n} 題）',
    viewLog: '查看決定紀錄',
    viewAfter: '查看 Zero 後續工作',
    retry: '重試',
    stepIntakeReceived: '已收到資料',
    stepIntakeRegistered: '已登記資料',
    stepIntakeAI: 'Zero 擬公司概覽',
    stepIntakeReady: '公司概覽已就緒',
    stepReqReceived: '已收到要求',
    stepReqRegistered: '已記錄要求',
    stepReqAI: 'Zero 擬定問題',
    stepTaskAI: 'Zero 進行臨時工作',
    stepAccept: '記錄驗收結果',
    brainFeedback: '生意大腦意見',
    brainDecide: '生意大腦：需要你決定',
    brainRevise: 'Zero 按你意見修改',
    practicePrep: '準備練習場景',
    practicePrepAI: 'Zero 準備練習場景',
    practiceDebriefAI: 'Zero 按會後紀錄擬跟進問題',
    // 記錄真實事件（規劃書 3.10、3.3）：AI 擬確認問題，你逐項確認後先改對方做到哪一步同里程碑進度
    reqEvent: '發生了一件事',
    eventDate: '事件日期',
    eventFiles: '證明文件（可選）',
    stepEventAI: 'Zero 擬定對方做到哪一步及里程碑進度的確認問題',
    afterConfirmWhen: 'Zero 之後何時開工：首頁「下次 Zero 開工」照寫；未開自動開工時，可到系統頁開啟，或在首頁按「現在開工」。',
    infoGroupDecided: '已定（{n} 項）：除另有註明外，都是你確認公司概覽時定的', infoGroupOpen: '未填（{n} 項）：要由你提供；未知道可按「怎樣找」看查找方法',
    r4CarryTitle: '改類型前的內容（{n} 項）', r4CarryHint: '改類型時這些內容在新類型沒有對應的位置，預設保留在這次輸入的紀錄。',
    eventConfirm: '確認發生了一件事', formConfirm: '確認{t}',
    evKeep: '維持',
    evChange: '改為',
    msDoneYes: '已完成，以這次紀錄作證明',
    msDoneNo: '未完成，維持現狀',
    evJudge: '只計對方的行動：對方表示有需要或興趣為「口頭表示」；對方安排會面、提供資料等為「實際行動」；對方付出金錢、時間或承諾為「付出成本」；對方已依賴、停用會有損失為「形成依賴」。',
    msJudge: '完成標準：{c}。證明須為對方的書面回覆、會議紀錄或收據一類；只有記憶而沒有紀錄時，建議先不標示完成。',
    eventAwaiting: '請確認這件事對對方做到哪一步及里程碑進度的影響',
    eventNoChange: 'Zero 判斷這件事不改變任何假設對方做到哪一步，也不改變里程碑進度，已記錄。',
    eventFailed: 'Zero 未能整理這件事的影響，紀錄未有更新。',
    eventNeedOverview: '請先確認公司概覽，才可把發生的事交給 Zero。',
    aiNextSkip: '已更新公司概覽；改動不影響下一個對外動作，Zero 毋須另作準備。',
    // 公司概覽就緒清單（規劃書 3.1）、暫定值來源同限期、里程碑四格、真事／工作判定（7.4）
    readinessMissing: '尚未問齊：{list}',
    tentUntil: '暫定 · 至 {d}',
    tent_ai: 'Zero 建議', tent_actor: '對方提出', tent_founder: '你暫定',
    fourCells: '四項資料 {n}／4', fourMissing: '尚欠：{list}',
    kindReal: '對外成果', kindTask: '內部準備',
    kindAI: 'Zero 判斷：{k}', kindYou: '你判斷：{k}', kindFlip: '改為「{k}」',
    kindHint: '對外成果：公司以外有人做了某件事，有人見證、有紀錄；內部準備：我方自己做的事，例如寫好一份文件。',
    // 深化里程碑（規劃書 3.3 深度檢查五問；透鏡追問）
    depthQ1: '對方為何會點頭？', depthQ2: '對方如何決定、需要多久？', depthQ3: '要先具備甚麼？', depthQ4: '最常見會怎樣失敗？', depthQ5: '為何是這個數字或日期？',
    depthTitle: '深化里程碑：{s}',
    depthContext: '「{s}」這個里程碑的深度檢查未完成（待深化）。以下每題由你按實情回答；全部有答案、而且只靠推斷的不多於三項，這個里程碑便轉為已深化。',
    depthWhyNone: 'Zero 未有根據回答這一項，須由你提供。',
    // J2 乙段單元 4：今日一頁「只有你知道」各列出的補資料題（run.mjs dailyPageItem；題目及理由照研究原文）
    dailyFillTitle: '補資料：{t}',
    dailyFillContext: 'Zero 今日準備今日一頁時，以下各項查不到，只有你知道。題目及理由照 Zero 研究時寫的原文。請按實情填寫；未知道的可選「不知道／稍後提供」。',
    dailyFillAfter: '答案記入決定紀錄；Zero 下次準備今日一頁時會按你的答案處理，今日已做過的，最快下一個工作日。',
    // J2 乙段單元 5：今日一頁 Zero 另交的提議（run.mjs dailyPageItem；新寫法只此一處，與提議題同一句）
    dailyProposalLine: '程式照印：Zero 另提議把下一個對外動作改為「{t}」{d}。答「採用」才寫入紀錄（在待決事項「Zero 提議修改公司資料」）。',
    dailyProposalDate: '，日期 {d}',
    dailyProposalStamp: 'Zero 另提議改下一個對外動作',
    // J2 乙段單元 6：舊版每日工作留下的未答題包（run.mjs endOldDailyPacks）
    oldDailyClosed: '這個題包出自舊版每日工作；舊版已停用，不用再答，Zero 按現行公司資料重新準備',
    oldDailyEvent: '舊版每日工作的題包已結束，不用再答：{t}',
    depthWhyAI: 'Zero 按文件推斷，未經證實；如你知道實情，請改寫。',
    msDeepened: '里程碑已深化：{s}',
    firstTask: '找出缺少的資料：{l}', firstBatchRetired: '第一版不再為缺少的資料另開工作；這項仍是未定，Zero 準備下一個對外動作用得到時才查。', firstBatchRetiredEv: '取消「{t}」：第一版不再為缺少的資料另開工作，這項仍是未定', firstBatchDropped: '所屬里程碑已不在路線上、在目標之後或已完成，這項資料沒有補齊，所以取消，不記作完成。', firstBatchDroppedEv: '取消「{t}」：所屬里程碑已不在路線上、在目標之後或已完成，資料沒有補齊',
    // 真實事件確認：下一個對外動作（規劃書 3.7、附錄 A setNextExternalAction）；確認後唔會再開 AI
    nextActionAsk: '下一個對外動作改為甚麼？',
    nextActionKeep: '維持「{t}」',
    submitApply: '確認', submitApplyNote: '確認後即時更新公司紀錄，Zero 毋須另行跟進。',
    // 經營節奏（規劃書 3.6、3.8、3.9、3.12、3.14、3.3 里程碑完成後）
    simBadge: '模擬實例 · 不是生意證據',
    runType_rhythm: '日常工作', runType_interview: '每週訪問', 'runType_on-demand': '即時工作', runType_inbox: '處理收件',
    trig_schedule: '排程', trig_server: '你送出後', trig_manual: '人手',
    skip_intakeNotComplete: '公司概覽未問齊，Zero 未開始日常工作', skip_overviewPending: '新的公司概覽待你確認，確認後才會開工', skip_autoStopped: 'Zero 已暫停：連續兩個工作日都沒有你的輸入或現實進展', skip_pausedByFounder: '已按你的指示暫停',
    aiStartLogFailed: '未能記下今次 Zero 工作的次數，所以沒有開始；請檢查 CrewZero 的資料夾能否寫入。', skip_budgetExhausted: '今日的 Zero 工作次數已用完，明日排定時間會自動繼續', skip_adapterNotCertified: 'AI 工具未設定，這次未有開工；請到「系統設定」選擇 AI 工具並完成認證。', skip_adapterVersionChanged: 'AI 工具已更新，這次未有開工；請到「系統設定」重新認證一次。', skip_appliedOnly: '只記錄了你的回覆，今次毋須 Zero 跟進', skip_alreadyRan: '今日的排定工作已經做過；補跑不再請 Zero 開工', runSkipped: '已跳過',
    runEnd_advanced: '有真實進展', runEnd_artifact: '有新產出', runEnd_blocked: '卡住',
    autoStopTitle: 'Zero 已暫停：要繼續嗎？', autoStopAsk: 'Zero 連續兩個工作日都沒有你的輸入或現實進展，已暫停；要繼續嗎？',
    autoStopGo: '繼續', autoStopPause: '暫停', pausedAsk: 'Zero 已按你的指示暫停；要繼續嗎？',
    autoStopWhy: '沒有你的輸入，Zero 只會重複整理同一批資料；你答一題或交一份資料就會再開始。',
    autoStopRec: '建議繼續：繼續後如連續兩個工作日仍沒有新進展，Zero 會再暫停，不會空轉。', pausedWhy: '選擇「繼續」並送出後，Zero 會恢復工作；期間你交的資料照樣記錄。',
    interviewTitle: '每週訪問（{d}）',
    ivSince_service: '上次訪問（{d}）至今完成了多少次服務？收到多少款項？',
    ivSince_goods: '上次訪問（{d}）至今賣出多少件？收到多少款項？',
    ivSince_online: '上次訪問（{d}）至今有多少人使用？收到多少款項？',
    ivSince_platform: '上次訪問（{d}）至今撮合了多少單？收到多少款項？',
    ivSince_nonprofit: '上次訪問（{d}）至今服務了多少人？取得多少資助或捐款？',
    ivSince_default: '上次訪問（{d}）至今有甚麼實際成果？（有數字請寫數字）',
    interviewContext: '每星期一次了解近況。有現值的題目已預填現值，有變化才改；文字題沒有新消息就照建議。',
    interviewNext: '下一個對外動作仍然是「{t}」嗎？', interviewSame: '仍然是（無變化）',
    interviewAssume: '「{a}」現在到了哪個程度？', interviewTent: '「{l}」暫定為「{v}」，照用嗎？', interviewTentKeep: '照用再暫定',
    interviewF1: '這星期現實世界有甚麼進展？哪些事發生了、哪些沒有發生？', interviewF2: '計劃有沒有轉變？', interviewF3: '有沒有新的市場資訊？',
    interviewF4: '有沒有新構思？', interviewF5: '線下會議或對話之中，有沒有 Zero 應該知道的事？例如未寫低的口頭決定，或你以為已經批了的事。',
    interviewF6: '待你確認的事項之中，有沒有已經有答案的？',
    interviewF7: '有 {n} 項其他雜項超過 14 日未處理：{list}。可逐項重新交給 Zero。',
    ivPlacedEvent: '已放出每週訪問（{d}）',
    interviewNone: '沒有', interviewWhyNone: '預設「沒有」，不是 Zero 推斷；有新消息就按「自訂答案」寫一兩句。', interviewWhyNow: '預填公司紀錄的現值；有變化才改。', interviewResultPlaceholder: '請直接填寫；沒有成果可填「沒有」。', interviewRecordAnswer: '記錄答案',
    noteWarn: '重要', noteTip: '提示', noteError: '錯誤', noteDone: '完成',
    intakeGuide: '每條一兩句即可；未有答案可留空，Zero 會先建議。', intakeDrop: '拖入會議紀錄、計劃書、報價單等現有文件，或按「選擇文件」。', intakeDropWarn: 'Zero 只讀這裏的文件，請在提交前一併加入。', intakeOnline: 'Google Doc、Google Slides 等網上文件，請先下載成 PDF、Word 或 PowerPoint 再加入；只貼連結，Zero 未必讀到。', intakeDetails: '網上文件、範本及其他 AI 工具', intakeModalNote: '確認後即交 Zero 擬公司概覽，不會對外發送。', intakeReadyWarn: '重新提交會由 Zero 重擬公司概覽，未確認的修改會失去。新概覽確認前，Zero 會暫停每日工作；舊概覽及之後的進度、工作和紀錄全部保留，不會因重新擬定而消失。', aiBlockNote: '設定完成前，答案會先記錄，Zero 不會跟進；設定後自動繼續。', aiCheckingNote: 'AI 工具正在認證，請稍候。', setupUnsetNote: '選擇並認證一個 AI 工具，Zero 才會開始工作。', setupGuide: '選擇電腦上已登入的 AI 工具（Claude Code、Codex 或 Antigravity）並認證。認證約需兩分鐘，確保它只處理 CrewZero 的工作。', setupChange: '更換 AI 工具', setupChangeGuide: '重新認證現用的 AI 工具，或改選另一款；認證約需兩分鐘，確保它只處理 CrewZero 的工作。', setupChangeGo: '認證並改用', setupMissing: '這部電腦未有已登入的 AI 工具。請安裝並登入 Claude Code、Codex 或 Antigravity 其中一款，再回來認證。', setupPassed: '已設定 {name}；等候中的工作會自動繼續。', setupCertified: '認證', sysLocal: '只限本機', sysUnset: 'AI 工具未設定，Zero 未能開工。', sysAiTools: '背景工作可用 Claude Code、Codex 或 Antigravity，用你自己的訂閱額度；選一款認證後才開始。', sysData: '公司資料只存放在這部電腦，請在這部電腦的瀏覽器開啟。', sysBrainEmpty: '未有資料：確認公司概覽後由公司紀錄供料。', sysIdle: '閒置', sysWorking: '工作中', sysPaused: '已暫停', sysOtherSessions: '另有 {n} 個本機 AI 對話進行中。', deviceSummary: '{n} 部：{name}', devicePendingSummary: '{n} 部手機等待確認',
    intakeOptionalHead: '其餘可留空，Zero 會先建議', intakeTemplateNote: '想先用其他 AI 工具準備？下載或複製範本交給它，填好後存成 .md 檔，連同它列出的文件一併拖入上面。', intakeTemplateGet: '下載範本', intakeTemplateCopy: '複製範本', intakeTemplateCopied: '已複製範本', intakeTemplateCopyFailed: '未能複製，請改按「下載範本」。', zeroThink: '和 Zero 一起想', zeroThinkNote: '未想清楚？Zero 會逐步問你。',
    checkLinkGoogle: '答案內的 Google 文件連結 Zero 未必讀到。請把重點寫在答案內，文件下載成 PDF、Word 或 PowerPoint 後加入。',
    checkLinkOnline: '答案內的網上連結 Zero 未必讀到。請把重點寫在答案內，文件下載後加入。',
    checkFileMissing: '答案提到 {f}，文件區未有。',
    checkListAll: '範本列出的 {n} 份文件已全部加入。',
    checkListCount: '範本列出 {n} 份文件，已加入 {k} 份；未加入：{f}。',
    checkListMissing: '未加入：{f}。',
    checkListNoName: '沒有檔名，請自行核對：{f}。',
    checkSubmitMissing: '仍有文件未加入：{f}。提交後要等公司概覽確認才可再加。',
    ideateRunning: 'Zero 正在準備問題，約一至兩分鐘，可先離開。',
    ideateAsking: 'Zero 有問題想問你（第 {n} 步，共 3 步）', ideateAnswer: '回答 Zero 的問題',
    ideateReady: '已按討論填好答案，請逐條確認或改寫。',
    ideateRetry: '再試一次', ideateFailed: 'Zero 這次未能完成，已回答的內容會保留。',
    
    ideateTooLong: '初步想法最多 1000 字，請先縮短第 1 題的內容再試。',
    ideateSource: '與 Zero 的討論', ideateSuggest: 'Zero 按討論建議：', ideateFrom: '根據與 Zero 的討論',
    ideateTag: 'Zero 按討論預填 · 待確認 · 不是原句', ideateAdopted: 'Zero 建議 · 你已認同 · 根據討論',
    ideateDone: '已按討論預填 {n} 條，請逐條確認或改寫。', ideateNone: '討論未有這項，可自行填寫或留空。',
    ideateStep: '和 Zero 一起想：第 {n} 步', ideateFinal: 'Zero 正在整理八條答案',
    ideateBadAsk: 'Zero 這次未能準備好問題，請再試一次；已回答的內容會保留。',
    ideateBadPrefill: 'Zero 這次未能整理好答案，請再試一次；已回答的內容會保留。',
    // 0.44.0 開局旅程「和 Zero 一起想」（已批原型 docs/evidence/entry-journey-2026-11-10 畫面 1–5）
    jrStepOf: '和 Zero 一起想 · 第 {n} 步，共 5 步', jrBarStep: '第 {n} 步，共 5 步',
    jrS1: '起點', jrS2: '對象與問題', jrS3: '生意模式', jrS4: '目標及第一個驗證', jrS5: '生意模式圖',
    jrStartHead: '先用一句話，說說你想做的生意', jrStartSub: '寫得粗略也可以。想做甚麼、賣給誰，有就寫，沒有就留給 Zero 一起想。',
    jrStartPlaceholder: '例如：我想把本地小型工房的產品，賣給在家工作的上班族。', jrStartEmpty: '請先寫一句構思。', jrStartTooLong: '構思最多 1000 字，請刪減後再送出。',
    jrAttach: '附上文件', jrAttachNote: '可選：計劃書、會議紀錄、報價單等，Zero 會一併閱讀。',
    jrPickPath: '再選一條路', jrPathThinkTag: '未想清楚時適用',
    jrPathThinkNote: 'Zero 按你的一句構思，提出對象及三個可比較的生意模式。你每步選一張卡，最後得到一張填好的生意模式圖。',
    jrPathThinkGo: '開始一起想', jrPathFill: '我已想清楚，直接填', jrPathFillNote: '沿用八條問題，每條一兩句；只有第一條必答，未有答案可以留空。', jrPathFillGo: '直接填八條問題',
    jrSaidStart: '寫下一句構思後，Zero 會逐格填上生意模式圖。', jrSaidIdea: 'Zero 按你的一句構思填好：{cells}。',
    jrSaidWho: '你選了對象，Zero 填好：{cells}（連同對方的麻煩及現時做法）。', jrSaidModel: '你選了生意模式，Zero 填好：{cells}。',
    jrSaidCanvas: 'Zero 填好：{cells}', jrSaidUndecided: '；{n} 格未定，可以跟 Zero 建議或自己寫。',
    jrMiniCap: '已填 {n} / 9 格', jrMiniUnd: '，{u} 格未定', jrMiniLabel: '生意模式圖進度',
    jrWhoHead: '誰最需要你的生意？選一個先試的對象', jrPain: '麻煩', jrNow: '現時怎樣解決',
    jrFills: '選了會填上：{cells}', jrPick: '選這個', jrRepick: '改選', jrPicked: '已選', jrZeroRec: 'Zero 推薦',
    jrOwnWho: '三張都不像？', jrOwnWhoBtn: '自己寫一句對象', jrOwnWhoPlaceholder: '寫一句：誰，在甚麼情況下遇到甚麼麻煩。', jrOwnWhoGo: '用這個對象',
    jrModelHead: '三個生意模式，選一個先試', jrModelSub: '對象：{who}。每張卡寫明誰付錢、付甚麼、最大陷阱及第一個驗證。',
    jrSwipe: '左右掃，比較三張', jrModelKicker: '生意模式', jrPayer: '誰付錢、付甚麼',
    jrWhy: '為甚麼適合', jrTrap: '最大陷阱', jrTest: '第一個驗證',
    jrMoreModels: '三個都不合適？', jrMoreModelsBtn: '請 Zero 再提出三個', jrMoreLimit: '已再提出兩次。請從現有組合中選一個，或回上一步改選對象。',
    jrGoalHead: '你想做成哪種生意？第一步怎樣試？', jrGoalSub: '生意模式：{name}（{faces}）。',
    jrGoalQ: '你想做成哪種生意？', jrGoalNote: 'Zero 會用這個標準評估路線。', jrGoalNoClue: '你的一句構思未提到目標，所以 Zero 建議先記「未定」。',
    jrGoalEcho: '已記錄：{goal}。{how}',
    jrTestQ: '確認第一個驗證', jrTestFootTitle: '第一個驗證', jrTestNote: '來自你選的生意模式。採用後，會成為業務路徑第一個里程碑的試法。',
    jrWatch: '要看甚麼', jrCounts: '怎樣才算', jrTrapGuard: '要防的陷阱', jrAdoptTest: '採用這個驗證', jrEditTest: '我想改', jrTestAdopted: '你已採用', jrTestRevert: '改用 Zero 原句', jrTestEditedTag: '你改寫的版本', jrTestSave: '保存修改',
    jrCanvasHead: '你的生意模式圖已填好，看看再交給 Zero', jrCanvasSub: '按任何一格可以修改。交出後，Zero 會擬好公司概覽，再請你校對。',
    jrCellZero: '跟 Zero 建議', jrCellNoSuggest: 'Zero 對這一格未有建議；可按「自己寫」，或留待之後補充。', jrCellOwn: '自己寫', jrCellSave: '保存', jrCellCancel: '取消',
    jrUndNote: '未定的格可以留空，Zero 會在公司概覽寫明怎樣補。', jrTestFoot: '最大陷阱「{trap}」會列入公司概覽的假設。',
    jrSubmit: '交 Zero 擬公司概覽', jrPrev: '上一步', jrNext: '下一步', jrFollowZero: '跟 Zero 建議',
    jrBarWho: '選一個對象', jrBarModel: '選一個生意模式', jrBarPicked: '已選：{name}', jrBarGoal: '已選目標；待確認第一個驗證', jrBarGoalDone: '已選目標及第一個驗證', jrBarCanvas: '已填 {n} / 9 格',
    jrWaitWho: 'Zero 正在按你的一句構思提出對象，約一至兩分鐘，可先離開。', jrWaitModel: 'Zero 正在按對象提出三個生意模式，約兩至三分鐘，可先離開。', jrWaitCanvas: 'Zero 正在填寫生意模式圖，約一至兩分鐘，可先離開。',
    jrBadWho: 'Zero 這次未能提出對象，請再試一次；已選的內容會保留。', jrBadModel: 'Zero 這次未能提出生意模式，請再試一次；已選的內容會保留。', jrBadCanvas: 'Zero 這次未能填好生意模式圖，請再試一次；已選的內容會保留。',
    jrResume: '上次「和 Zero 一起想」未完成，可以繼續。', jrUpgraded: '「和 Zero 一起想」已改為逐步選卡；你上次寫的一句構思已預填，可以重新開始。',
    zwaitUsualWho: '通常約 30 秒', zwaitUsualModel: '通常約 1 分鐘', zwaitUsualCanvas: '通常約 30 秒', zwaitUsualIntake: '通常約 3 分鐘', zwaitUsualAfter: '通常約 2 分鐘',
    zwaitLong: '比平時久一點，Zero 仍在做，不用重按。', zwaitQueued: '已收到，正在等候處理。', zwaitBasis: 'Zero 根據你的這些答案', zwaitNext: '之後要你做甚麼',
    // 紅藍對打「現在到哪裏」（介面表 B18b）：字句只在這裏，由 debateTurn 組成；步數、狀態由 debate-lib.mjs turnOf 計
    turnDo_blue: '藍方正在寫論點', turnDo_red: '紅方正在逐點攻擊', turnDo_rebuttal: '藍方正在回應最重的攻擊', turnDo_judge: '裁判正在核對事實、逐點判定', turnDo_rejudge: '裁判正在按你的意見重判',
    turnDo_strengthen: 'Zero 正在把批評變成轉強卡', 'turnDo_reattack-red': '紅方正在再攻轉強卡', 'turnDo_reattack-judge': '裁判正在判定轉強卡',
    turnStep1: '第 {step} 步，共 {total} 步：', turnStep2: '轉強第 {step} 步，共 {total} 步：', turnStepR: '第 {round} 輪再攻，第 {step} 步，共 {total} 步：',
    turnWritten: '內容已寫好，正在改成易讀的字句', turnSoon: '，即將開始', turnLate: '，仍未開始。Zero 會自動再試，不用重按', turnBusy: '，要等 Zero 先做完：{label}', turnBusyAny: '手上另一件事', turnPaused: '，未開始。你已停用 Zero', turnFailed: '，未完成',
    turnUsual: '這一步通常{time}', turnSoFar: '到目前為止', turnClaims: '藍方 {n} 個論點', turnAttacks: '紅方 {n} 次攻擊，其中 {high} 次屬高嚴重度', turnCards: '轉強卡 {n} 張', turnLiveBlue: '藍方已寫好 {n} 個論點', turnLiveRed: '紅方已攻 {n} 次', turnLiveReb: '藍方已回應 {n} 次攻擊',
    turnSkip: '紅方沒有高嚴重度的攻擊，這場不用藍方反駁',
    turnNext1: '裁判判完後，請你看結果，再回應三個關鍵時刻。這段時間可以先做別的事，寫好會放在待決事項。', turnNext2: '完成後，請你決定採用哪幾張轉強卡。這段時間可以先做別的事，寫好會放在待決事項。', turnNextEnd: '重判後這場便完結。這段時間可以先做別的事。',
    turnNextPaused: '到系統頁恢復後，Zero 會由這一步續做。', turnNextAI: '先到系統頁設定好 AI 工具，再重跑這一步。', turnNextRerun: '可以重跑這一步一次，已寫好的部分會保留。', turnNextNoRerun: '每場只可以重跑一次；想再試，可以另開一場。',
    turnRespond: '輪到你：看結果，再回應三個關鍵時刻', turnRespondNext: '回應之後，Zero 會把批評變成轉強卡，再由紅方再攻一次，通常{time}；完成後請你決定採用哪幾張。', turnRespondEnd: '回應之後會記錄下來，這場便完結。',
    turnAdopt: '輪到你：決定採用哪幾張轉強卡', turnAdoptNext: '每張可以採用、改為先驗證或不採用；全部答完，這場便完結。',
    turnSent: '已收到你的回應，Zero 正在讀', turnSentNext: '不用再交一次；讀完會自動接着做。', turnReplyFailed: '上次交出的回應未能處理', turnReplyFailedNext: '請打開題目，再交一次。', turnSnoozed: '你把這場的回應暫緩到 {date}', turnSnoozedNext: '想早一點做，現在也可以打開回應。',
    // 開場頁：按「開打」後到帶入擂台之間；這場會怎樣進行（各步時間由伺服器同一批秒數給）
    turnStarting: 'Zero 正在開場', turnStartUsual: '通常幾秒', turnStartQueued: '已收到你的題目，即將開場', turnStartBusy: '已收到你的題目，要等 Zero 先做完：{label}', turnStartNoAI: '已收到你的題目，要先設定好 AI 工具才可以開場', turnStartLost: '已收到你的題目，但仍未開場。可以先看全部場次', turnStarted: '已開場，正帶你到擂台', turnStartedStay: '已開場，Zero 正在做第 1 步',
    turnPlanTitle: '這場會怎樣進行', turnPlanStep: '第 {step} 步　{name}：{time}', turnPlanAll: '合共{time}，之後輪到你', turnCost: '約 {n} 次 Zero 處理（辯論 {a} 次，轉強及再攻 {b} 次）；辯論通常{time}，你回應後再等{later}。等候時可以先做別的事，完成後會放在待決事項',
    turnAfterAnswer: 'Zero 接着把批評變成轉強卡，再由紅方再攻一次，通常{time}；完成後請你決定採用哪幾張。可以離開這一頁，也可以回到這場看進度。', turnBackMatch: '回到這場 →',
    turnGoRespond: '回應這場 →', turnGoAdopt: '決定採用 →', turnGoSystem: '到系統頁 →', turnGoMatch: '查看這場 →', turnGoResult: '看結果 ↓',
    zwaitIdea: '你的一句構思：', zwaitWho: '對象：', zwaitModel: '生意模式：', zwaitGoal: '想做成：', zwaitTest: '第一個驗證：',
    zwaitNextWho: '選一個對象', zwaitNextModel: '選一個生意模式', zwaitNextCanvas: '看生意模式圖並繼續', zwaitNextIntake: '看公司概覽，先答最重要的三件事並確認', zwaitNextAfter: '到待決事項看 Zero 準備好的要點及事實，按需要修改', zwaitAfterBasis: '你剛確認的下一個對外動作：',
    zwaitStateWho: 'Zero 正在按你的一句構思提出對象。', zwaitStateModel: 'Zero 正在按對象提出生意模式。', zwaitStateCanvas: 'Zero 正在填寫生意模式圖。', zwaitStateIntake: 'Zero 正在擬你的公司概覽。', zwaitStateAfter: 'Zero 正在準備下一步。',
    jrSubmitted: '已交 Zero 擬公司概覽。', jrStepAi: '和 Zero 一起想：{step}',
    // 想做成哪種生意（方案第 7 節第 3 項；值存公司概覽「想做成哪種生意」一項）
    goalLabel: '想做成哪種生意',
    goal_fast: '盡快有收入', goal_steady: '小而穩的生意', goal_scale: '高速擴張', goal_raise: '準備融資', goal_open: '未定',
    goalNote_fast: '先求每月有錢入帳，做法可以簡單一點。', goalNote_steady: '規模不求大，求長期穩定、有盈利。', goalNote_scale: '願意先投入，換取快速增長。',
    goalNote_raise: '計劃向投資者集資，要準備增長數字。', goalNote_open: '先不決定；Zero 不以任何一種標準評分。',
    goalHow_fast: '之後評估路線，Zero 會優先看能否盡早收到款項。', goalHow_steady: '之後評估路線，Zero 會看能否穩定賺錢，不會用高速擴張的要求衡量。',
    goalHow_scale: '之後評估路線，Zero 會看收入能否不隨人手同步增加，並留意現金消耗。',
    goalHow_raise: '之後評估路線，Zero 會看能否有支持增長的數字；收入暫時未成立不當作失敗。',
    goalHow_open: '之後評估路線，Zero 以一般標準評估，不假定你要高速擴張。',
    goalWhy: '影響 Zero 評估路線的標準，可以更改。',
    // 生意模式圖（九格元件：開局第 5 步、公司現況小卡、公司概覽全圖；已批原型畫面 5–7）
    cvTitle: '生意模式圖', cvMiniLabel: '生意模式圖縮圖',
    cell_partners: '關鍵伙伴', cell_activities: '關鍵活動', cell_resources: '關鍵資源', cell_value: '價值', cell_relationship: '客戶關係',
    cell_channel: '渠道', cell_customer: '客戶', cell_cost: '成本', cell_revenue: '收入', cell_problem: '對方的問題', cell_alternatives: '現有替代方案',
    jrFaceOpen: '未定',
    face_type: '生意類型', face_charge: '收錢', face_form: '形態', face_scale: '擴大', face_goal: '想做成',
    origin_mine: '你的原話', origin_pick: '你選的', origin_zero: 'Zero 建議', origin_open: '未定', cvOrigin: '出處：',
    cvLevel: '對方做到哪一步', cvRevenuePending: '已知對方做到「{lv}」，這格仍未升級：', cvWeakRevenuePending: '收入已知對方做到「{lv}」，只是未有付款、訂金、落單或簽約。', cvLevelWhy: '依據：{why}', cvNoLinks: '未有相關紀錄', cvRevenueRule: '收入一格只計付錢一方的付款、訂金、落單或簽約。',
    cvWeakest: '最弱：{cells}仍是假設。', cvSuggestPending: 'Zero 建議修改{cell}一格，待你確認。',
    cvSeeAll: '看全圖', cvConfirmedVer: '已確認的版本', cvPrevVer: '查看上一版', cvPrevTitle: '上一版（{date}）', cvNoPrev: '未有上一版。', cvBackNow: '返回現在的版本',
    cvEditHint: '按任何一格可以修改。每格顯示出處，以及連到這一格的假設，對方做到哪一步。',
    cvSugTag: 'Zero 建議修改', cvNowText: '現在的寫法', cvNewText: 'Zero 建議的寫法', cvAdopt: '採用建議', cvReject: '不採用', cvOwnEdit: '自己改', cvSugNote: '你確認後才更新；上一版會保留。',
    cvSugTitle: '生意模式圖修改建議：{cell}', cvSugAsk: '「{cell}」一格：是否{change}？', cvSugContext: 'Zero 建議修改生意模式圖其中一格，你確認後才更新，上一版會保留。這格原有的驗證是針對舊寫法。',
    cvChange_add: '加上「{new}」', cvChange_replace: '把「{old}」改為「{new}」', cvChange_remove: '刪去「{old}」', cvChange_after: '在「{old}」之後加上「{new}」',
    cvNo_miss: '要換走的原句和現在的寫法對不上', cvNo_same: '這格已經有這一句', cvNo_long: '加上後超過一格的 300 字', cvNo_off: '這一項不在生意模式圖', cvNo_page: '公司概覽已換了一份', cvNo_closed: '這項建議之前已收起', cvNo_handling: '這張卡是「{h}」，未到改寫的時候',
    cvWrote: '生意模式圖「{cell}」已{change}；上一版已保留', cvNotWrote: '生意模式圖「{cell}」沒有改：{why}；要改請在公司概覽自己改', cvWriteHeld: '生意模式圖「{cell}」暫時未能寫入，已留待自動重試，寫好會記在時間線', cvRetry: '生意模式圖「{cell}」暫時未能寫入，這張卡仍未採用；請回這份題目再答一次', cvSettled: '{n} 張卡之前已處理，今次改的答案沒有生效；已寫入生意模式圖的，要改請在公司概覽自己改',
    cvAdoptWrites: '採用即寫入生意模式圖', cvAdoptOnly: '採用只記錄：{why}', cvStale: '這格其後改過，Zero 的建議和現在的寫法對不上，不能直接採用。', cvSugWhy: '採用紅藍對打轉強卡：{t}', cvSugSource: '生意體檢',
    cvSugDone: '已更新生意模式圖；上一版已保留。', cvSugKept: '已保留現在的寫法。',
    draftChecksLimit: '以 Zero 交來的版本計；你改了內容後，這裏不會即時更新',
    // J2 W1：Zero 提議修改公司資料（需求 A08、A09「Zero 提議題的規則」）
    prTitle: 'Zero 提議修改公司資料', prContext: 'Zero 提議修改公司資料，與現時記錄並列。你可在題內自己改內容；要改日期請到公司概覽頁。',
    prNote: '答「採用」或在題內自己改的項目會寫入公司資料；答「不採用」的不改動。改日期請到公司概覽頁。', prAsk: '是否把{field}改為「{value}」？', prJudge: '現時記錄：{now}；Zero 建議：{value}；出處：{source}。', prNowOnly: '現時記錄：{now}',
    prAskDate: '{field}：是否把日期由 {from}改為 {to}（內容不變）？', prJudgeDate: '現時記錄：{now}；Zero 建議：只改日期，內容不變；出處：{source}。', prNoDate: '未定',
    prAdopt: '採用', prReject: '不採用', prVoidedAns: '（已作廢）', prOwn: '自己改', prOwnHint: '寫你想用的寫法；日期照現時記錄，要改日期請到公司概覽頁', prOwnDone: '已更新{field}為「{value}」（原為：{prev}）', prOwnEmpty: '{field}沒有改動：自己改未寫內容；可到公司概覽頁修改', prOwnInvalid: '{field}沒有改動：自己改的內容無效或超過字數上限；可到公司概覽頁修改', prDone: '已更新{field}（原為：{prev}）', prQueued: '已送出修改{field}，未能即時讀回確認；請在公司概覽頁核對', prKept: '{field}保持現時記錄，沒有改動',
    prVoided: '{field}在 Zero 提議之後已有較新的紀錄（或已取消），這題作廢，沒有改動', prRetry: '暫時未能寫入公司資料，沒有改動；你可到公司概覽頁直接修改',
    prNoSource: '（Zero 沒有寫明出處）', prNoWhy: 'Zero 認為現時記錄需要更新。', prField_goal: '目標及期限', prField_oneLiner: '公司一句', prField_nextAction: '下一個對外動作',
    cvCredit: '按 Business Model Canvas 九格整理，另加「對方的問題」及「現有替代方案」。九格來源：Strategyzer.com',
    cvEmpty: '確認公司概覽後，這裏會顯示生意模式圖。', cvEditSaved: '已更新這一格；上一版已保留。', cvHeld: '你的修改已收到，但生意模式圖的檔案暫時寫不到（可能正被其他程式使用）。CrewZero 會自動再試，不用重做；其他更改不受影響。', cvOldPage: '公司概覽已換新，你對舊模式圖的決定沒有套用；請在新的公司概覽再決定。', cvOldPageText: '公司概覽已換新，你在舊模式圖{cell}寫的「{text}」沒有套用；要用的話，請在新的公司概覽再寫。',
    cvAltCharge: '另一種收錢方法', cvAltChargeNote: '你原定的做法保留不變；這是 Zero 建議的另一種寫法，由你選。',
    cvModelNotes: '模式說明', cvModelNameEn: '{name}（{en}）', cvLevelsHidden: '假設連到各格後，這裏會顯示對方做到哪一步。',
    cvNumbersNeeded: '需要的數字',cvRestTitle: '公司概覽其餘部分：目前目標、業務路徑、缺少的資料',
    // V 線（照原型）
    jrVCanvasProgress: '生意模式圖', jrVPathThinkTitle: '和 Zero 一起想',
    jrVOpen_partners: '要知道哪些伙伴願意合作、可提供甚麼；這些資料只可以由你提供。',
    jrVOpen_activities: '要知道日常要做甚麼，才可交付給客戶；這些做法只可以由你提供。',
    jrVOpen_resources: '要知道現有的設備、時間和人手；這些資料只可以由你提供。',
    jrVOpen_value: '要知道客戶為何會選你而不選替代方案；這些資料只可以由你提供。',
    jrVOpen_relationship: '要知道怎樣令客戶留下來；這些做法只可以由你提供。',
    jrVOpen_channel: '要知道客戶會在哪裏找到你；這些渠道只可以由你提供。',
    jrVOpen_customer: '要知道誰會付錢及他遇到甚麼麻煩；這些資料只可以由你提供。',
    jrVOpen_problem: '要知道對方實際遇到甚麼麻煩；這些資料只可以由你提供。',
    jrVOpen_alternatives: '要知道對方現時怎樣解決；這些資料只可以由你提供。',
    jrVOpen_cost: '要知道主要的成本（例如貨品、人手、租金或工具費用）；這些數字只可以由你提供。',
    jrVOpen_revenue: '要知道客戶會為甚麼付款及價錢；這些資料只可以由你提供。',
    cvVNoLinks: '假設', cvVAdjustment: '建議修改', jrVBarCanvasUndecided: '，{u} 格未定',
    presetTag: '預設', presetWhy: '說明', presetAdopted: '預設', confirmedSame: '你確認沒有變化',
    interviewAllSame: '全部沒有變化', interviewAllSameRest: '其餘全部沒有變化', interviewAllSameNote: '一次記錄：以下題目全部沒有變化，由你確認，不是 Zero 代答。',
    staleAsk: '「{t}」的日期（{d}）已過，這件事發生了嗎？', staleHeld: '已舉行', staleMoved: '改了日期', staleCancelled: '取消了',
    staleWhyLedger: '公司紀錄有 {d}的「{t}」，可能與此有關。', staleWhyNone: '公司紀錄沒有相關事件；不知道就先稍後提供，下次訪問再問。',
    heldAsk: '「{t}」結果如何？對方有甚麼回應、有沒有書面紀錄？', heldWhy: '寫一兩句結果，Zero 會據此整理進度；需要你決定的會再問你，未知道就稍後提供。',
    newDateAsk: '「{t}」改到哪一日？', newDateWhy: '確認後下一個對外動作的日期即時更新。',
    next2Ask: '「{t}」取消了；下一個對外動作改為甚麼？', next2Why: '按進行中的里程碑「{s}」要發生的事填寫；你確認後小旗才移動。',
    overdueAsk: '「{s}」的目標日（{d}）已過，這個里程碑完成了嗎？', overdueDone: '已完成', overdueMove: '改目標日', overdueDrop: '不再做',
    overdueWhyLedger: '公司紀錄有 {d}的「{t}」，可能表示已完成；確認時會再問一次完成標準。', overdueWhyNone: '公司紀錄沒有完成的跡象；不知道就先稍後提供，下次訪問再問。',
    overdueDateAsk: '「{s}」的目標日改為哪一日？', overdueDateWhy: '確認後路線上這個里程碑的目標日即時更新。',
    retireTitle: '撤回里程碑：{s}', retireAsk: '「{s}」不再做：從路線撤回這個里程碑嗎？', retireYes: '撤回這個里程碑', retireNo: '保留這個里程碑',
    retireWhy: '你在每週訪問答「不再做」；撤回後這個里程碑留在紀錄並標「已撤」，路線由下一個里程碑接上。',
    // 告訴 Zero「由文件預填」（規劃書 3.1）
    reqDoc: '發生了一件事', docNeedOverview: '公司概覽確認後，才可放入文件交 Zero 閱讀。', docDrop: '把會議紀錄、筆記、證明等文件拖入此處，或按「選擇文件」。Zero 只按文件寫明、公司以外已發生的事擬確認題，經你確認後才更新紀錄。',
    docSent: '已收到文件，Zero 稍後閱讀', openFolder: '開啟資料夾', openFolderNote: '開啟接收文件的資料夾；要 Zero 閱讀新文件，請用頁頂「交給 Zero」。', openFolderDone: '已開啟資料夾', openFolderNoWin: '此環境不會開啟資料夾視窗',
    liveNow: '現在：Zero 工作中 · 已用 {time}', livePrep: '先做準備：{name}', liveTask: '第 {n} 件：為「{title}」準備資料', liveFree: '第 {n} 件：Zero 自行準備下一個對外動作', liveFreeAction: '第 {n} 件：Zero 自行準備下一個對外動作「{a}」要用的資料，交出今日一頁',
    liveCount: '這次最多做 {max} 件（{pace}：每日最多 {cap} 件，今日已做 {done} 件）；沒有工作可做會提早停。', liveDuration: '上一件用了約 {m} 分 {s} 秒', liveDurationSec: '上一件用了約 {s} 秒', liveNoDuration: '上一件用時：未有紀錄', liveAfter: '做完後：有成果會放在上方「Zero 交件」；有要你決定的事會加入待決事項。你可以先離開這頁。',
    liveItemDone: '第 {n} 件', liveStep_rhythm: '擬稿', liveStep_rewrite: '修字眼', liveStep_factcheck: '核對', liveStep_factfix: '按核對意見改', liveStep_people: '整理名單', liveStep_checkup: '生意體檢', liveStep_opportunities: '看有沒有新機會', livePace_standard: '標準', livePace_fast: '加速', livePace_sprint: '衝刺',
    liveHeaderItem: 'Zero 工作中 · 第 {n} 件 · {step} · 已用 {time}', liveHeaderPrep: 'Zero 工作中 · 準備 · 已用 {time}', zfNote: '你可以照常用其他頁', zfMore: '看詳情', zfClose: '收起', zfCloseLabel: '收起 Zero 工作詳情', zfOpen: '展開 Zero 工作詳情',
    // 生意大腦首次介紹（需求 P09）：每個功能一句價值、「怎樣開始」一行（intro_<功能>_auto）、「看更多」細節；卡上例子以用戶自己的資料為先，甚麼都沒有才用虛構例子
    intro_ok: '知道了', intro_more: '看更多', intro_what: '這是甚麼？', intro_whatAria: '再看這個功能的介紹', intro_ownResult: 'Zero 最近一次體檢找出的最薄弱一處', intro_ownAssumption: '你自己的一條假設', intro_sampleAssumption: '示範公司的一條假設', intro_draftAssumption: '你的其中一條假設（公司概覽未確認）', intro_samplePrefix: '示範公司・',
    intro_ownStation: '你業務路徑現時這一站', intro_sampleStation: '示範公司業務路徑現時這一站', intro_draftStation: '你業務路徑現時這一站（公司概覽未確認）', intro_ownGoal: '你的目前目標', intro_sampleGoal: '示範公司的目前目標', intro_draftGoal: '你的目前目標（公司概覽未確認）',
    intro_ownPipe: '你名單上的一位', intro_samplePipe: '示範公司名單上的一位', intro_draftPipe: '名單上的一位（公司概覽未確認）', intro_example: '例子（虛構咖啡豆網店）',
    // 需求 P14：「交給 Zero」的會議逐字稿教學（按了才彈出；網頁不收逐字稿匯入）。主指令只在 minutesClaude 定義一處（與 discussClaude 同列）（獨立指令，創辦人 2026-12-24 定）；次要指令用 discussClaude 填入 {discuss}
    minutesHelpBtn: '會議逐字稿？看教學', minutesCopy: '複製', minutesCopied: '已複製', minutesCopyFail: '已選取，請按 Ctrl+C', minutesCopyTouch: '已選取，請長按複製', minutesCopyManual: '未能複製，請手動選取指令',
    intro_minutes_eyebrow: '交給 Zero · 會議逐字稿', intro_minutes_value: '會議逐字稿，回 Claude\u00a0Code 交給\u00a0Zero',
    intro_minutes_file: '再告訴 Zero 檔案位置，例如「會議.txt」。',
    intro_minutes_steps: [['you', '你確認講者', 'Zero 列出原句，你逐位確認講者及會議日期。'],
      ['zero', 'Zero 寫紀錄', '把會議紀錄草稿存到項目資料夾，核對後給你看。'],
      ['you', '你同意才交出', 'Zero 才把原逐字稿和紀錄交給 CrewZero，稍後到「待決事項」看確認單。']],
    intro_minutes_note: '用有講者標記的文字檔，或可複製文字的 PDF。', intro_minutes_alt: '想先和 Zero 討論，用 {discuss}；直接說「轉會議紀錄」也可以。',
    intro_checkup_value: 'Zero 幫你找出生意最易出事的地方（最多三處），並建議怎樣用最少錢先試。', intro_checkup_auto: '不用另外按掣：公司概覽確認後，Zero 即做第一次；之後在每月覆核確認後再做。', intro_checkup_then: 'Zero 會找出最多三個最薄弱的環節，並為每個建議一個最低成本的測試。',
    intro_checkup_more: [['甚麼時候做', '公司概覽確認後，Zero 即做第一次。滿 28 日後，每月覆核會寫明確認後補做體檢，你確認才做。只做到一部分的，滿 7 日後下次開工補做。'], ['做完之後', '結果放在這一頁；有適合出題的建議（例如開一場紅藍對打），會放入待決事項。'], ['另外會列', '你可能未想到的事，及目前不建議做的事。']],
    intro_checkup_example: { title: '是否有訂戶願意為新鮮烘焙付較高月費', why: '只有一位博主口頭表示值得，尚未有訂戶付款', test: '就同一款豆向預訂者報兩個月費', stop: '如兩星期內沒有人選較高月費，便改以方便寄到家作賣點' },
    // 紅藍對打（需求 P09 第二個小交付）
    intro_wargame_value: 'Zero 派紅方挑戰你的生意想法、藍方替你辯護，由裁判判出哪裏要先改。', intro_wargame_auto: '要你自己開：在紅藍對打按「開一場辯論」選題目；生意體檢之後，Zero 亦可能在待決事項建議一場，你答開始才開。',
    intro_wargame_ownResult: '最近一場紅藍對打', intro_wargame_now: '現況', intro_wargame_judge: '裁判整合', intro_wargame_then: '可以拿這一條開一場紅藍對打。',
    intro_wargame_more: [['怎樣開始', '在紅藍對打按「開一場辯論」選題目。完整的生意體檢找到弱點，而沒有未答的建議、正在打或等你處理的一場時，Zero 才會在待決事項建議一場；你答開始才開。'], ['打完之後', '你可回應最多三個關鍵時刻，不答便照裁判原判。轉強卡寫明會改生意模式圖的，按「採用」才更新該格（上一版保留）；其他卡按你選的方向記錄。'], ['另外會出', '裁判有整合出路線時，放在「路線推演」並排比較。']],
    intro_wargame_example: { title: '先做月費訂閱，還是逐包賣', rows: [['結局', '紅方指出未有人付過月費；裁判判先試一個月訂閱，再定做法']] },
    // 商機掃描
    intro_opportunities_value: 'Zero 上網找對你業務路徑有用的政策、資助、市場動向、競爭空隙及限時機會，按所屬站擺放，每張附出處。', intro_opportunities_auto: '確認公司概覽後，可按「現在掃描」要求更新；未掃過或距上次滿 7 日，Zero 下次日常開工時亦會掃（未開自動開工，按「現在開工」開始）。',
    intro_opportunities_band: '這一站用得着的一個機會', intro_opportunities_all: '掃描結果中的一個機會', intro_opportunities_partial: '（部分結果）', intro_opportunities_waiting: '之前提出、仍等你決定的一個機會', intro_opportunities_later: '到了「{s}」才用得着的一個機會', intro_opportunities_laterActive: '屬「{s}」（另一條進行中的線）的一個機會', intro_opportunities_laterAsked: '（已問你，未答）', intro_opportunities_unplaced: '所屬站未能確定的一個機會', intro_opportunities_doneStation: '屬已不再進行的「{s}」的一個機會', intro_opportunities_due: '截止', intro_opportunities_then: 'Zero 會照這一站去找用得着的機會。',
    intro_opportunities_more: [['甚麼時候掃', '公司概覽確認後，未掃過或距上次滿 7 日，Zero 下次開工時順道掃。按「現在掃描」可提出更新，或要排隊；實際掃描計入當日用量，不能開始時會寫原因。'], ['怎樣擺位', '現時這一站的機會放頂部；之前提出而未答的另列，屬其他站的放在該站並標未答；其他站的機會到了該站會升上頂部；未能歸站的另列。'], ['每張寫甚麼', '對你的價值、第一步及出處。完整掃描後，如上一批題已答，Zero 可就這一站最多三個機會放上待決事項。']],
    intro_opportunities_example: { title: '區內市集招募新攤位，下月截止', rows: [['對你的價值', '可讓試飲的客人即場訂閱'], ['你可以做的第一步', '先查報名條件及攤位費']] },
    // 路線推演
    intro_routes_value: '把紅藍對打裁判整合出的幾條路線並排，讓你比較一句、紅隊評分、第一個測試及停止條件，再選一條。', intro_routes_auto: '不用另外按掣，亦不另開 AI 工具：紅藍對打的裁判整合出路線，這裏便會出現。',
    intro_routes_chosen: '已選定的路線', intro_routes_sampleChosen: '預先設定的路線（重播）', intro_routes_recommended: '裁判推薦的路線', intro_routes_one: '裁判整合出的其中一條路線', intro_routes_ownTopic: '最近一場紅藍對打的題目', intro_routes_summary: '一句', intro_routes_then: '最近一場紅藍對打有完整的裁判整合及路線時，便會在這裏並排顯示。',
    intro_routes_more: [['路線從哪裏來', '這一頁只顯示最近一場紅藍對打的路線；裁判有完整整合及路線便顯示，沒有便暫時空白。'], ['怎樣選', '在待決事項作答；答案對上其中一條路線，便自動交入「想改計劃」，Zero 擬出選項，你答了才改業務路徑。'], ['要知道', '紅隊評分來自紅藍對打，不是證據。']],
    intro_routes_example: { title: '先在市集試賣', rows: [['一句', '先在市集試飲試賣，再推月費'], ['第一個測試', '兩個週末各帶二十包試賣'], ['停止條件', '兩個週末合共賣不到十包便改做法']] },
    // 聯絡人
    intro_pipeline_value: '一頁看到名單上的客戶、供應或合作方、投資或資助方、顧問或協助者走到哪一格、最近接觸紀錄及下一步。', intro_pipeline_auto: '不用按掣，不另開 AI 工具：公司概覽確認後，每次打開即時按公司紀錄計算。',
    intro_pipeline_who: '機構及身分', intro_pipeline_stage: '所在格位', intro_pipeline_last: '最近接觸紀錄', intro_pipeline_next: '記錄的下一步',
    intro_pipeline_more: [['名單從哪裏來', '來自公司概覽、業務路徑的對象及公司紀錄的名單；有效的外部對象都會列出，包括未接觸的一位；已不再接觸、已合併的對象及團隊成員不入格位。'], ['格位怎樣推進', '只按你確認發生的事推進；「最近接觸」不推進格位。'], ['可以做甚麼', '有新進展按該行「記下新進展」；名稱、類別可以更正。']],
    intro_pipeline_example: { title: '小陳咖啡店', rows: [['所在格位', '口頭表示'], ['最近接觸', '上星期試飲後說會考慮'], ['記錄的下一步', '下星期帶新一批豆再試']] },
    runNow: '現在開工', runNowLastSkipped: '上次按「現在開工」沒有開始：{r}', runNowLastSkippedResolved: '上次按「現在開工」沒有開始（{r}）；現在已可以再按。', runNowNote: '連續兩個工作日開工都沒有你的輸入或現實進展，Zero 會自動暫停。', runNowBusy: 'Zero 工作進行中，完成後才可再開始。', runNowQueued: '已排隊：Zero 處理完手上的事即開工。', runNowQueuedNote: '已排隊，Zero 處理完手上的事即開工。', runNowBusyQueue: 'Zero 正在處理你交來的資料；現在按「現在開工」，會在處理完後開工。', runNowSent: '已請 Zero 開始工作',
    brainJob_checkup: 'Zero 生意體檢', brainJob_opportunities: 'Zero 商機掃描',
    todayTitle: '今日要做的事', todayNotAuto: '不會自動發生：', firstWeekGuide: '第一星期指引', todayNotOpen: '每週訪問於 {d} 開放',
    prefillGo: '由文件預填', prefillGoNote: '預填後每條要你確認或改寫。',
    prefillRunning: 'Zero 正在讀你的文件（約一至兩分鐘）', prefillDone: '已按文件預填 {n} 條，請逐條確認或改寫。', prefillFailed: 'Zero 未能從文件整理出答案', prefillAgain: '可再按一次「由文件預填」，或直接填寫。',
    prefillDoneSum: '已按文件預填 {n} 條：文件原句 {a} 條、Zero 按文件推斷 {b} 條、未能核對原句 {c} 條；文件未有 {d} 條。',
    prefillDoneUnreadSum: '已按文件預填 {n} 條：文件原句 {a} 條、Zero 按文件推斷 {b} 條、未能核對原句 {c} 條；可讀取的文件未有 {d} 條；另有 {u} 份文件未能讀取。',
    prefillAllUnread: 'Zero 未能讀取你加入的文件，所以沒有預填任何內容。',
    unreadFileLine: '未能讀取：{f}。{r}',
    // 未能讀取附件的原因及建議只用固定字句（按副檔名，由 unreadReason() 取出，{page} 由 giveTitle 填入）；AI 寫的原因只保存作紀錄，不上畫面。
    // 每句自帶句號，接在「未能讀取：{f}。」之後；按檔案類型寫：Office 檔另存為 PDF 有用，PDF 本身讀不到則分拆或移除密碼，不可叫人把 PDF 另存為 PDF
    unreadDefaultReason: 'Zero 目前無法讀取這種檔案。請改交 PDF，或在頁頂「{page}」直接寫下文件重點。',
    unreadReasonOffice: 'Zero 未能讀取舊版 Office 格式。請另存為新版格式（例如 .docx）或 PDF 再交，或在頁頂「{page}」直接寫下文件重點。',
    unreadReasonConvert: '這份文件未能轉成文字。請另存為 PDF 再交，或在頁頂「{page}」直接寫下文件重點。',
    unreadReasonTooBig: '這份文件太大，未能轉成文字。請分拆後再交，或在頁頂「{page}」直接寫下文件重點。',
    unreadReasonCorrupt: '這份文件可能已損壞，未能轉成文字。請重新另存後再交，或在頁頂「{page}」直接寫下文件重點。',
    unreadReasonPassword: '這份文件設有密碼，未能轉成文字。請移除密碼後再交，或在頁頂「{page}」直接寫下文件重點。', unreadReasonPdf: '這份 PDF 未能讀取，常見原因是掃描圖片或設有密碼。請改交可選取文字的 PDF、移除密碼後再交，或在頁頂「{page}」直接寫下文件重點。',
    prefillNoneUnread: '文件未能讀取，請自行填寫', prefillNoneSome: '可讀取的文件未有這項資料，請自行填寫',
    prefillBad: 'Zero 這次交出的預填內容不完整，系統未有採用。請再按一次「由文件預填」，或直接填寫。',
    prefillTagQuote: 'Zero 按文件預填 · 待確認', prefillTagInferred: 'Zero 按文件預填 · 待確認 · 按文件推斷，不是原句', prefillTagUnverified: 'Zero 按文件預填 · 待確認 · 未能核對原句',
    prefillFrom: '出自《{f}》', prefillFromAny: '出自你加入的文件', prefillAt: '（{a}）', prefillConfirm: '確認這句', prefillConfirmAll: '全部照用', prefillUse: '用這句', prefillConfirmed: '已確認', prefillSuggest: 'Zero 按文件建議：',
    prefillPending: '尚有 {n} 條預填未確認', prefillUnconfirmed: '尚有 Zero 預填的答案未確認，請逐條確認或改寫。', prefillLost: '找不到先前的預填，請再按一次「由文件預填」', prefillNone: '文件未有這項資料，請自行填寫',
    srcYou: '你原話', srcYouDoc: '你原話 · 出自《{f}》', srcAdopted: 'Zero 建議 · 你已認同 · 不是文件原句', srcAdoptedUnverified: 'Zero 按文件預填 · 你已確認 · 未能核對原句', srcMoved: 'Zero 按文件預填 · 由另一題搬來',
    stepPrefillReceived: '已收到文件', stepPrefillRegistered: '已登記文件', stepPrefillAI: 'Zero 按文件預填',
    interviewConfirm: '確認訪問答案', interviewSaid: '你在每週訪問（{d}）答：「{t}」。Zero 據此擬定以下更新，每項經你確認後才會生效。',
    monthlyTitle: '每月覆核（{d}）', monthlyPerm: 'Zero 可自行處理的事，照舊嗎？', monthlyPermKeep: '照舊', monthlyPermNarrow: '收窄', monthlyPermNoEdit: '你想收窄 Zero 可自行處理的事（這一版未能修改 Zero 的權限，Zero 照預設權限做）',
    monthlyGoal: '目前目標仍然是「{t}」嗎？', monthlyGoalKeep: '仍然是', monthlyCheckupNote: '答案即時生效；生意體檢已到期，確認後 Zero 會補做一次（用一次 AI 工具處理）', monthlyGoalWhy: '請看看目標有沒有變，有變才改。Zero 的每日工作按里程碑次序、下一個對外動作及工作期限排先後，改目標不會即時改變這個次序。',
    trialTitle: '試行到期：{s}', trialAsk: '「{s}」試行已到期，下一步是？', trialPromote: '轉正', trialExtend: '延長一次（四星期）', trialRetire: '撤回',
    trialWhy: '試行已到期或觸及停止條件；未決定前這個里程碑的工作暫停。',
    secondTitle: '同時開始第二個里程碑：{s}', secondAsk: '要同時開始「{s}」這個里程碑嗎？', secondYes: '開始，兩個里程碑並行', secondNo: '暫不開始',
    debateOfferTitle: '生意體檢建議：開一場紅藍對打', debateOfferAsk: '要就「{t}」開一場紅藍對打嗎？', debateOfferTopic: '生意體檢最弱的環節：{t}',
    debateOfferContext: '生意體檢找出最弱的環節；Zero 建議就此開一場紅藍對打：由外部身份逐點攻擊，再把批評變成轉強卡。辯論結果不算證據。',
    debateOfferAfter: '你答「開始」後，Zero 會逐回合進行辯論', debateOfferYes: '開始', debateOfferNo: '暫不', debateOfferWhy: '這是生意體檢找出的最弱環節。',
    debateOfferNoted: '已記錄：暫不開辯論。', debateOfferBusy: '已記錄你的答案；目前已有一場辯論未完結，完結後，可在「紅藍對打」頁按「再打一場」。',
    oppOfferTitle: '商機掃描：要跟進哪些機會？', oppAsk: '「{t}」：要跟進嗎？',
    oppOfferContext: '商機掃描找到以下機會（Zero 建議，不算證據；每項附出處）。你選擇跟進，才會成為工作或交 Zero 草擬路線改動。',
    oppOfferAfter: '答案即時生效；選「考慮因此改計劃」，Zero 會先擬好選項再問你。',
    oppTask: '做成臨時工作', oppTaskRetired: '「做成臨時工作」第一版不提供，已記作暫不',oppRoute: '考慮因此改計劃', oppLater: '暫不', oppDrop: '不再提', oppWhy: '{w}第一步：{f}',
    prospectStarted: '你按建議開始：{t}', prospectStartSkipped: '未能按建議開始：{n} 的建議已改變或已有工作', prospectWhy: '推進「{n}」', prospectEvent: 'Zero 更新了 {n} 個對象的下一步',
    oppSourceDate: '，掃描日期 {d}', oppNoteTask: '跟進商機「{t}」：{f}（出處：{s}）',debateRouteReplaces: '（取代之前選的路線「{p}」，那一份未答的題可以不用答）', debateRouteOrder: '因應紅藍對打選定的路線「{t}」考慮改計劃：{w} 第一個測試：{f} 停止條件：{s}', oppNoteRoute: '因應商機「{t}」考慮改計劃：{w} 第一個測試：{f}（出處：{s}）', oppDropNote: '你選擇不再提這個機會',
    flagPending: '待更新', nextAfterDone: '「{s}」已完成；下一個對外動作改為甚麼？',
    nextAfterDoneWhy: '小旗原本掛在已完成的里程碑；Zero 按下一個里程碑的對外成果建議，你確認後小旗才移動。',
    schedSim: '模擬計時器（按模擬時鐘）', 
     schedServerRule: '公司概覽已確認、AI 工具可用而 Zero 未暫停時，只要電腦開着並已打開 CrewZero，就會按時開工；設定生效後錯過的時段，會在 24 小時內補做一次（只補最近一次；當日已開過工就不補）。暫時不想 Zero 開工（例如去旅行），可以按「停止自動開工」，回來再開啟，時間設定會保留。', schedAutostartOff: '電腦重新開啟後，要打開一次 CrewZero 才會恢復',
       runUnfinished: '未完成', runWorking: 'Zero 工作中', schedCleanupPending: '每日自動開工已停用；開機時自動打開尚未完全移除。請在系統頁再次移除。', schedCleanupTodo: '開機時自動打開尚未完全移除：請到系統頁再次移除。', schedRemoveAgain: '再次移除',  schedRecertifyTodo: 'AI 工具已更新：請重新認證', schedRecertify: '重新認證',
     
    
     
    schedGoSystem: '前往系統頁',
    cad_daily: '每日', cad_weekdays: '平日（星期一至五）', cad_weekly: '每星期一次',
      schedNever: '未有',
    rhythmPendingDefault: '預設每日 21:00；確認公司概覽後就可以更改時間。', rhythmAiUnset: 'AI 工具未設定：到時間也不會開工。',
    rhythmWorking: '處理中…', rhythmPickTime: '請選擇開工時間。', rhythmAfterOn: '開啟後', rhythmSavedOn: '已儲存：{t}開工。', rhythmCad_daily: '每日', rhythmCad_weekdays: '平日（星期一至五）', rhythmCad_weekly: '每星期一次', rhythmTitle: '自動開工', rhythmOn: '已開啟', rhythmOff: '未開啟', rhythmNew: '未開始', rhythmDemo: '示範（虛構）', rhythmNext: '下次開工：{t}', rhythmPausedNext: 'Zero 已暫停：恢復前不會自動開工。你自己暫停的，在本頁按「恢復 Zero」；Zero 自動停止的，在待決事項按「繼續」。', rhythmCatchUp: '{t} 的工作即將補做', rhythmInterview: '每週訪問', rhythmInterviewHelp: 'Zero 會問你近況', rhythmLast: '上次實際開工',  rhythmDay: '星期{d}', rhythmInterviewNext: '（下次 {d}）', rhythmWeeklyWhen: '逢星期{d} {t}', rhythmDate: '{m} 月 {d} 日', rhythmTodayWhen: '今日 {t}', rhythmTomorrowWhen: '明日（{d}） {t}', rhythmDateWhen: '{d}（星期{w}） {t}', rhythmChange: '更改時間', rhythmStop: '停止自動開工', rhythmStart: '開啟自動開工', rhythmConfirmStart: '確認開啟', rhythmSave: '儲存', rhythmCancel: '取消', rhythmMigrate: '更新自動開工設定', rhythmToOverview: '前往公司概覽', autoStartDemo: '示範資料不會自動開工', autoStartOffAt: '未開啟（設定的時間 {t}；未開啟時 Zero 不會按時開工）', autoStartPausedAt: '{t}（Zero 已暫停，恢復後才按時開工）', rhythmReadonlyDemo: '示範資料不會自動開工，也不能在這裏更改。', rhythmReadonlySim: '模擬實例按模擬時鐘開工，這裏不能更改。', rhythmReadonlyPhone: '開關和更改時間，只可在執行 CrewZero 的電腦上進行。', rhythmNoOverview: '確認公司概覽後即可開啟，預設每日 21:00。', overviewPending: '新的公司概覽待你確認，確認後才會開工', rhythmAfterOverview: '確認後如要更改，請到 CrewZero 的系統頁。', rhythmOffNote: 'Zero 只會在你提交答案或要求時開始工作。',  rhythmConfirmNote: '開啟後，Zero 會於{t}自己開工，並使用你 AI 工具的用量。今日已過的時段不會補做。', rhythmEditCadence: '開工頻率', rhythmEditTime: '開工時間', rhythmEditInterview: '每週訪問日', rhythmWeeklyHint: '每星期一次＝只在訪問日開工。', rhythmInterviewHint: '訪問日當日，Zero 會先問你近況。', rhythmPreviewOn: '儲存後：{t}開工。', rhythmPreviewOff: '之後開啟時：{t}開工。自動開工未開啟，更改時間不會令 Zero 開工。', rhythmPreviewPast: '今日 {t} 已過，不會立刻開工；下次是{n}。', rhythmPreviewRan: '今日已有開工紀錄，不會再開；下次是{n}。', rhythmPreviewNext: '下次是{n}。', rhythmSaved: '已儲存。',   rhythmInvalid: '資料格式不正確，請重新輸入。', rhythmNeedOverview: '請先確認公司概覽。', rhythmBusy: '正在處理，請稍候。', rhythmDemoDenied: '示範資料不能更改自動開工。', rhythmScheduleFailed: '未能完成設定，請稍後再試。', founderTargetNewer: '「{s}」目標日已按你較新的更改保留為 {d}',
    simClock: '模擬時鐘', simAdvance: '推前一日', simAI: '模擬用 AI 工具', simFake: '模擬工具（零費用）', simReal: '真實 AI 工具（按次收費）',
    simPersona: 'Zero 扮創辦人', simPersonaNote: '扮演者由試走腳本經頁面操作，只讀以下文件；要創辦人判斷的事一律留待創辦人。',
    // 只有你知道的事：AI 未能建議時的選項（規劃書 3.1「未有細節」、4.10 每題必有建議）
    unknownLater: '不知道／稍後提供',
    reload: '重新載入',
    backPending: '返回待決事項',
    // 送出或完成後的下一步（待決事項首頁）：有待處理就指去，沒有就回首頁；數字取自伺服器的真實數目；用字與導航的「待決事項」一致
    goPending: '前往待決事項（{n} 項待你決定）', backDesk: '回到待決事項',
    deskHasPending: '還有 {n} 項待你決定', deskNoPending: '目前沒有待你決定的事',
    goAnswer: '前往作答',
    all: '全部',
    onlyChanged: '只看已修改',
    logWithdrawnTag: '已撤回', logWithdrawnNote: '這張確認單所屬的輸入已撤回，以下答案已不生效；現行紀錄以撤回後的結果為準。',
    // 標記
    answered: '已答',
    unanswered: '未答',
    now: '即時生效',
    nowAfter: '確認後即時生效',
    aiRec: '★ Zero 建議',
    adopted: '採用建議',
    changed: '已修改',
    tentative: '暫定',
    // 暫定項目：核對日子只有一種（各項暫定值的核對日），按「每週訪問」的實際做法說明
    tentWhen: 'Zero 會在 {d}前後的每週訪問再與你核對（這是再核對的日子，不是期限）',
    tentAll: '標示「暫定」的有 {n} 項，Zero 會在 {d}前後的每週訪問再問你（這是再核對的日子，不是期限）',
    tentMany: '標示「暫定」的有 {n} 項，Zero 最早會在 {d}前後的每週訪問再問你（這些是再核對的日子，不是期限）；各項的日子，展開該項即可看到',
    tentNone: '標示「暫定」的有 {n} 項，未有安排再問的日子',
    tentPart: '標示「暫定」的有 {n} 項；其中 {m} 項，Zero 會在 {d}前後的每週訪問再問你（這是再核對的日子，不是期限）',
    tentPartMany: '標示「暫定」的有 {n} 項；其中 {m} 項，Zero 最早會在 {d}前後的每週訪問再問你，各項的日子展開該項即可看到',
    tentPending: '未有安排',
    tentPlanHead: '核對安排',
    tentTestHead: '核實方法',
    // 目標日期：短期目標的日期是目前目標期限之前的檢查日，不是另一個期限
    dueDate: '期限',
    checkDate: '檢查日',
    checkHint: '不遲於目前目標期限（{d}）',
    checkLate: '遲於目前目標期限（{d}）',
    dateInText: '修改上面的句子即可更改日子',
    autoAdjusted: '隨目前目標期限調整',
    autoAdjustedTitle: '短期目標檢查日不可遲於目前目標期限，所以已隨目前目標期限調整；Zero 原建議是 {d}',
    dateConflict: '短期目標檢查日（{a}）遲於目前目標期限（{b}），請修改其中一項。',
    // 公司概覽頁：伺服器已確認的內容尚未讀到或讀不到時的中性提示；只差自動調整日期的提示
    pageLoading: '正在讀取公司概覽……',
    snapLoading: '正在讀取你已確認的內容……', snapUnknown: '暫時未能讀取你已確認的內容，以下顯示的是這部瀏覽器上的內容，可能與 Zero 已收到的版本不同。',
    // 確認後內容與 Zero 已收到的版本不同：這部瀏覽器確認過而其後又改了 → 可以肯定是確認後的修改；否則（舊草稿沒有確認時的摘要）只說內容不同
    changedAfterNote: '你在確認後再作了修改。如需 Zero 按新內容處理，請再按頁底「再確認一次」。',
    differsFromZeroNote: '這部瀏覽器上的內容與 Zero 已收到的版本不同。如需 Zero 按這部瀏覽器上的內容處理，請再按頁底「再確認一次」。',
    autoGapNote: '短期目標檢查日已按目前目標期限調整為 {d}，Zero 記錄的仍是原來的日子。如要 Zero 採用新日子，請再確認一次。', reconfirm: '再確認一次',
    autoReplyHead: '隨目前目標期限調整的項目（{n} 項）',
    adjustedTo: '調整為',
    aiAsk: 'Zero 提問',
    yourAsk: '你新增',
    confirmed: '已確認',
    unconfirmed: '未確認',
    fromDoc: '出自你的資料',
    docShort: '文件',
    aiPrefill: 'Zero 預填',
    // 欄名
    why: 'Zero 建議理由',
    riskLabel: '風險',
    conflictLabel: '與你之前告訴 Zero 的不同，請確認',
    actionNotDone: '未完成',
    aiOrig: 'Zero 原建議',
    customIs: '自訂答案',
    pickDate: '選擇日期',
    orCalendar: '或從日曆選擇',
    batchProgress: '本批已答 {n}／{t}',
    batchAllDone: '✓ 本批已全部作答',
    afterConfirm: '確認後',
    reason: '原因',
    // 處理進度
    track: '交 Zero 處理',
    trackDone: '✓ 完成',
    trackRunning: 'Zero 處理中',
    intakeExpected: 'Zero 正在整理你的公司概覽，通常約 2 至 5 分鐘。你可以先離開這一頁，完成後會在這裏等你。',
    answerExpected: '可以離開此頁。',
    usedTime: '已用 {time}',

    trackFailed: '未完成',
    stepReceivedAns: '已收到答案',
    stepReceivedConfirm: '已收到確認',
    stepApplyAns: '記錄答案',
    stepApplyConfirm: '記錄修改與次序',
    stepAppliedAns: '已記錄答案',
    stepAppliedConfirm: '已記錄修改與次序',
    routeOrder: '里程碑路線次序',
    restAdopted: '採用建議（暫定，到期再問）',
    stepQueued: '排隊中',
    aiFollow: 'Zero 跟進',
    aiFollowAns: 'Zero 按答案跟進',
    aiNext: 'Zero 準備下一步',
    staleTitle: 'CrewZero 已重新開啟',
    staleBody: '此頁可能顯示舊內容，請按「重新載入」。',
    // 系統設定、AI 未設定、告訴 Zero
    setup: '系統設定',
    aiTools: 'AI 工具',
    aiModelsLine: 'AI 模型：平日工作 {everyday}；{teams}；裁判 {judge}',
    aiModelTeams: '藍方及紅方 {model}', aiModelSplit: '藍方 {blue}；紅方 {red}',
    aiDeepThinking: '（深度思考）',
    aiModelUpdated: 'AI 模型已更新為 {model}。',
    
    currentAI: '目前使用',
    hostNotLoggedIn: '已安裝但尚未登入：請先在此工具登入，再進行認證。',
    hostLoginHint: '{tool} 未登入或登入已過期。請{hint}，完成後再進行認證。',
    // 重新打開頁面嘅指示（工具中性：三種 AI 工具都認呢句；各工具嘅指令只喺未配對頁 noPass 列出）
    
    
    // 出錯提示（2026-11-02 產品負責人定）：每句一個簡單原因加一個做法；畫面永遠唔顯示英文代號、錯誤原文、路徑。
    // 頁面一律經 SOS_DESK.why(錯誤) 取句：伺服器有中文原因就用伺服器嘅；否則按代號對照（err_<代號>）；連唔到用 errNet；其他用 errGeneric。
    
    
    errAnswerIdentity: '答案與這份問題不相符，未有記錄。請重新開啟問題再作答。',
    legacyEventPack: '這是舊版的確認題，新版已改用確認單，答案未有記錄。請把這件事再交給 Zero 一次，Zero 會出一張確認單。',
    err_invalid: '送出的內容與目前紀錄不一致，可能此頁已過時。請重新整理這一頁，檢查後再送出。',
    err_busy: 'Zero 正在處理另一項工作。請等一兩分鐘，再按一次。',
    err_local: '這項操作只可在電腦上進行。請在電腦打開 CrewZero 再按。',
    ovPhoneReadOnly: '手機只可看；確認或修改公司概覽，請在電腦打開 CrewZero。',
    pcOnlyTitle: '這一頁只可在電腦上用', pcOnlyBody: '手機可以看各頁、回答待決事項，以及把一件事交給 Zero。系統設定、公司概覽、業績及日期等改動，請在電腦打開 CrewZero。',
    err_notFound: '找不到這項內容，可能已在另一頁完成或已刪除。請到「待決事項」查看最新內容。',
    err_ai: 'AI 工具尚未設定。請先到「系統設定」選擇 AI 工具並完成認證。',
    err_tooLarge: '送出的內容太多。請刪減部分文字，或把較長的內容改為文件附上，再送出。',
    err_badBody: '送出的內容未能讀取。請重新整理這一頁，再送出一次。',
    err_cut: '送出途中連線中斷。請再送出一次。',
    
    // 附件上限（0.44.0：每份 25MB）及交出逾時、重複交出
    fileTooLarge: '{who}太大，每份須在 {mb}MB 以內。請改選較小的檔案，或把文件分拆後再加入。',
    tellFileTooLarge: '{name} 太大，每份須在 {mb}MB 以內',
    tellTimeout: '交給 Zero 的時間較長，未收到 CrewZero 的回覆。可以不改內容再按一次「送出給 Zero」：同一件事十分鐘內再交只記一次；亦可先到首頁「最近交給 Zero 的事」查看是否已收到。',
    tellDupSame: '這件事剛才已經交給 Zero，沒有重複記錄。',
    
    err_open: '未能開啟資料夾。請稍後再按一次。',
    // 整頁讀取失敗（CrewZero 各頁）：分清連唔到、搵唔到、頁面本身出錯；每種都有掣
    failNetTitle: '未能連上 CrewZero',
    
    failMissingTitle: '找不到這項內容',
    failInternalTitle: '此頁未能顯示',
    failInternal: '此頁讀取時出錯，你的資料沒有改動。請按「重新載入」；仍然未能顯示，請按「返回待決事項」。',
    failNoScenario: '找不到這個練習場景，可能已重新準備。請按「返回待決事項」，再到情景演練選一次。',
    failNoSession: '找不到這次練習，可能屬於舊分頁或已被取代。請按「返回待決事項」，再到情景演練查看。',
    failNoDebate: '找不到這場辯論，可能屬於舊分頁。請按「返回待決事項」，再到紅藍對打查看最新狀態。',
    failNoPack: '找不到這份問題，可能已作答或屬於舊分頁。請按「返回待決事項」查看最新問題。',
    overviewChanged: '公司概覽已有新版本。請按「重新載入」，檢查後再確認一次。',
    fileUnread: '未能讀取「{f}」：檔案可能已移動或損壞，請重新選擇。',
    practiceTagsStuck: '建議說法未能準備好。請重新整理這一頁；你之前的發言已記錄。',
    // 已開住嘅頁面，CrewZero 停咗：頁頂提示（重新連上就自動消失）
    
    
    // AI 工作失敗卡：原因空白、按「重試」失敗
    failNoReason: 'Zero 未能完成這項工作，原因未有記錄。如持續失敗，請到「系統設定」重新認證 AI 工具。',
    retryFailed: '未能重試',
    // 裝置通行證（設計 2026-10-31 第 3 節）：未配對嘅瀏覽器讀回收到 403 就全頁顯示；系統設定頁列出已配對裝置
    noPassTitle: '此瀏覽器未與 CrewZero 配對',
    
    
    noPassWhy: '只有你自己配對過的瀏覽器才可以查看公司資料及作出決定；AI 工具不會取得通行證。配對不需輸入任何密碼，30 日後會自動再配對一次。',
    devices: '已配對的瀏覽器與手機',
    devicesNone: '尚未有已配對的裝置。',
    deviceThis: '此瀏覽器',
    deviceBrowser: '瀏覽器',
    devicePhone: '手機',
    devicePaired: '配對日期', devicePairedShort: '配對',
    deviceLastUsed: '最後使用',
    deviceExpires: '到期',
    deviceRevoke: '撤銷',
    deviceRevokeConfirm: '撤銷後此裝置須重新配對，確定撤銷？',
    deviceRevoked: '已撤銷',
    deviceGone: '找不到此裝置，可能已撤銷。',
    deviceNote: '撤銷後，下次由 AI 對話打開 CrewZero 會自動重新配對。',
    phoneOpen: '用手機開',
    phoneOpenTitle: '用手機開 CrewZero',
    phoneOpenHint: '手機只可在與這部電腦相同的家中或辦公室 Wi-Fi 使用。開啟後如電腦詢問是否允許連線，請按允許，再用手機相機掃描二維碼。',
    phoneEnable: '開啟',
    phoneClose: '關閉手機連線',
    phoneTrustWifi: '只在信任的家中或辦公室 Wi-Fi 用。',
    phoneIdleClose: '{n} 分鐘沒有手機使用，手機連線會自動關閉，已配對的手機要重新配對。',
    phoneNewCode: '產生新二維碼',
    phonePairTitle: '用手機掃描此二維碼',
    phonePairUrl: '核對網址',
    phonePairExpires: '配對碼剩餘 {n} 秒',
    phonePairHelp: '手機與電腦須連接同一個私人 Wi-Fi；訪客網絡會隔離裝置。若 Windows 將網絡列為「公用」，請到「設定」＞「網絡和網際網路」＞「Wi-Fi」＞目前網絡，改為「私人」；系統詢問時請允許連線。',
    phonePending: '有手機要求連線',
    phoneCode: '確認碼',
    phoneAccept: '接受這部手機',
    phoneReject: '拒絕',
    phoneConnected: '手機已連上電腦。', phoneDeviceName: '裝置：{name}',
    phoneGone: '找不到這部手機，可能已逾時、被拒絕或已撤銷。',
    logoChange: '更換公司標誌',
    logoTitle: '公司標誌',
    logoHint: '選擇一張圖片作為公司標誌，系統會自動調整大小；正方形或接近正方形的圖片效果最佳。標誌會在 CrewZero 每一頁頂顯示。',
    logoNone: '目前未有標誌，頁頂顯示公司名稱首兩個字。',
    logoPick: '選擇圖片',
    logoRemove: '移除標誌',
    logoSaving: '正在上載……',
    logoDone: '公司標誌已更換。',
    logoRemoved: '公司標誌已移除，頁頂改為顯示公司名稱首兩個字。',
    logoBad: '這個檔案不是圖片（只支援 PNG、JPG 或 WebP），請改選另一張。',
    logoLarge: '這張圖片調整大小後仍超過 1MB，請改選另一張。',
    logoHuge: '這個檔案超過 30MB，請改選較小的圖片。',
    logoUnread: '未能打開這張圖片，檔案可能已損壞，請改選另一張。',
    logoFailed: '未能連上電腦上的 CrewZero，請確認電腦已開機並連上網絡，然後再試。',
    phoneNoPrivateNetwork: '找不到可用的私人網絡。請先連接家用或辦公室的 Wi-Fi，然後再試。',
    // J09 新增團隊成員（2026-12-03；照 2026-11-13 已批原型第 9 項）
    teamAddBtn: '新增團隊成員', teamAddTitle: '新增團隊成員', teamAddIntro: '只記姓名、角色和成員類別，不記聯絡方式。儲存後即時生效，可以隨時更正。',
    teamAddName: '姓名', teamAddRole: '角色（最多 40 字）', teamAddType: '成員類別', teamAddOwns: '負責的里程碑（可以稍後才選）', teamAddNoMilestone: '現時沒有可選的里程碑，可以稍後才選。',
    teamAddSave: '儲存', teamAddCancel: '取消', teamAddSaving: '儲存中…',
    teamAddSaved: '已新增團隊成員「{name}」。', teamAddDuplicate: '聯絡人已有「{name}」：同一個人不會再建一次；如這人是團隊成員，在名單把類別改為團隊成員。',
    teamAddNameBad: '請寫姓名（最多 {n} 字）。', teamAddRoleBad: '請寫角色（最多 {n} 字）。', teamAddContact: '姓名及角色不可包含電話或電郵；聯絡方式不會記在 CrewZero。',
    teamAddTypeBad: '請選成員類別。', teamAddMilestoneBad: '所選的里程碑已不存在或已停做，請重新選。',
    phoneOpenFailed: '未能開啟手機連線。請在系統詢問時允許連線，然後再試。',
    phonePairExpired: '配對碼已失效。請在電腦重新開啟配對，再用手機掃描新的二維碼。',
    phoneRateLimited: '嘗試次數過多，請五分鐘後再試。',
    phoneConnecting: '正在連接電腦。',
    phoneWaiting: '正在等待電腦接受這部手機。手機只可在與這部電腦相同的家中或辦公室 Wi-Fi 使用。',
    phoneRejected: '配對未能完成。請在電腦重新開啟手機配對，用手機掃描新的二維碼，再在電腦按「接受這部手機」。',
    phoneOffline: '連不上電腦。請確認電腦已開機並連接同一個 Wi-Fi；仍然不行，請在電腦重新開啟配對，再用手機掃描新的二維碼。',
    phoneAddHome: '你可把這一頁加到手機主畫面，日後可更快開啟。',
    sentViaBrowser: '送出來源：本機頁面',
    sentViaPhone: '送出來源：已配對手機',
    sentViaTerminal: '送出來源：終端',
    openTooSoon: '剛剛已打開頁面，請稍候十秒再試。',
    certifyGo: '認證並使用',
    certifyRetry: '重新認證',
    certPass: '通過',
    certFail: '未通過',
    usageScope: '只計這一份 CrewZero；這部電腦上另一份 CrewZero 的用量不在此計。',
    certFixReadOutside: '請按重試；如 AI 工具仍讀得到資料夾以外的檔案，請輸入 {cmd} 更新 CrewZero。未通過前，Zero 不會開始背景工作。',
    eventDroppedNote: '有 {n} 項 Zero 整理出的內容未能在原文核對，沒有記入（例如相片上的跟進）；如要記下，請在「交給 Zero」用文字補寫。',
    resultsNowNote: '你填的「本週成果」按確認後會即時以你的原話記入時間線，不會再請你確認。',
    certDailyLimit: '今日已認證 {n} 次。為免用光 AI 工具的用量，今日不再認證，明日可以再試。',
    certChecking: '檢查中',
    certDate: '認證日期',
    fixHow: '修正方法',
    notInstalled: '未安裝',
    aiNotSet: 'AI 工具未設定',
    givePhone: '交給 Zero：寫一兩句',
    aiStale: 'AI 工具要重新檢查一次',
    // J8（需求 L07）：重新認證失敗的說明；{t} 時間、{r} 原因
    certFailKept: '上次重新認證未完成（{t}）。{r}原有認證仍然有效，Zero 照常工作；可再檢查一次。',
    certFailStale: '上次重新認證未完成（{t}）。{r}完成檢查前，Zero 不會工作；自動檢查每個版本只試一次，請按一次重新檢查。',
    certFailUnset: '上次認證未通過（{t}）。{r}完成檢查前，Zero 不會工作；請按一次重新檢查。',
    aiStaleNote: 'CrewZero 更新後，AI 工具的設定有變動。重新檢查一次後，Zero 才會繼續工作；你的資料不受影響。',
    goSetup: '前往設定',
    aiReadyTitle: 'AI 工具已設定',
    intake: '告訴 Zero',
    intakeTitle: '告訴 Zero',
    required: '必填',
    optionalN: '選填（{n} 條）',
    files: '文件',
    pickFiles: '選擇文件',
    removeFile: '移除',
    submitIntake: '交 Zero 擬公司概覽',
    uploading: '上載中……',
    companyExists: '已有公司概覽',
    goCompany: '前往公司概覽',
    reIntake: '重新告訴 Zero',
    requiredProgress: '必填已答 {n}／{t}',
    styleNote: '用字提示',
    autoFixed: '已自動修正',
    noCompany: '未有公司概覽',
    goIntake: '前往告訴 Zero',
    // 公司概覽
    companyReady: 'Zero 已擬好',
    companyHero: 'Zero 已整理好你的公司概覽，先請你看 {n} 件事',
    companyHeroNone: 'Zero 已整理好你的公司概覽，請你看一次',
    companyHeroNext: '確認後，Zero 會為{next}整理要點及事實（不會對外發送）。',
    nextPrepYes: '確認後 Zero 會為這一步整理要點及事實（不會對外發送）', nextPrepNo: '這次沒有改下一步或路線次序，Zero 毋須另作準備',
    submitNote: '按確認後即交予 Zero。',
    overviewBroken: '公司概覽的資料不完整，這一頁未能顯示。可以重新擬定公司概覽（到「告訴 Zero」再交一次公司資料）；如剛改過資料，亦可先重新載入。', overviewRedo: '重新擬定公司概覽',
    overviewReadFail: '公司概覽暫時讀不到，請按「重新載入」再試。',
    rhythmCapNote: '每日工作的時限按每日開工時所選的節奏（標準、加速或衝刺）；這裏寫的分鐘數不會限制每日工作。',
    companyHeroNextDefault: '下一步',
    // 已確認並交 Zero、之後沒有再修改：大卡反映現況
    companyHeroDone: '你已確認公司概覽',
    companyHeroDoneNote: '如需修改，可直接改下面任何一項，改後再按「再確認一次」。',
    firstSteps: '開始使用',
    firstTell: '告訴 Zero',
    firstReview: '校對',
    firstStart: '開工',
    milestoneN: '里程碑 {n}',
    orderWhy: 'Zero 排序理由',
    orderMoved: '（Zero 原排第 {n} 位）',
    afterGoal: '目前目標之後',
    needDepth: '待深化',
    complete: '已齊全',
    depthCheck: '深度檢查',
    watch: '觀察指標',
    cheapTest: '最低成本驗證', asState: '驗證情況',
    detailToggle: '細節：深度檢查{gap}、見證人、證明方式 ▾',
    detailClose: '收起細節 ▴',
    gapN: '（尚缺 {n} 項）',
    gapGuess: '（Zero 推測過多）',
    viewRoute: '查看各里程碑、調整次序 ▾',
    viewAll: '查看全部 ▾',
    viewEditOpen: '查看／修改 ▾',
    collapseUp: '收起 ▴',
    allNotYet: '全部未發生（Zero 建議）',
    allAsShown: '照此確認（Zero 建議）',
    changedN: '已修改 {n} 項',
    // 公司概覽頁內「要你先決定的幾件事」：不用「待決事項」（那是導航內全部待你處理的問題）
    pendingProgress: '請你先決定：已答 {n}／{t}',
    pendingAllDone: '✓ 要你先決定的事已全部作答',
    pendingTitle: '請你先決定的 {t} 件事（已答 {n}／{t}）',
    pendingTitleDone: '請你先決定的 {t} 件事（已確認）',
    pendingSumDone: '已確認；未作答的已按 Zero 建議，如要更改可直接選擇',
    noDecide: '沒有要你先決定的事',
    barConfirmed: '已確認（未作答的已按 Zero 建議）',
    clearMine: '清除我的修改',
    clearArmed: '再按一次以清除修改',
    demoLoad: '示範：載入其他公司資料',
    downloadOffline: '下載回覆檔（離線）',
    confirmOnly: '確認',
    reviewMore: '查看改動、備註及回覆全文',
    aiFollowAskN: 'Zero 追問（{n} 題）',
    loadFail: '載入失敗',
    pickFile: '選擇資料檔',
    fillIn: '待補充 · 按此填寫',
    fillShort: '（待補充）',
    aiUnknown: 'Zero 未能回答',
    discardRestart: '放棄修改，重新開始',
    glanceEyebrow: '全文 · 目標與現況',
    glanceTitle: '公司概覽',
    statusNow: '目前進度',
    viewItems: '查看項目 →',
    orderChanged: '次序已調整，確認後生效',
    orderAI: '次序為 Zero 建議',
    mapChanged: '次序已調整 · 整頁確認後生效',
    mapAI: '次序未確認 · Zero 建議',
    routeTitle: '由現況至目標：{n} 個里程碑',
    needDepthN: '{n} 個里程碑待深化（虛線）',
    flagIsNext: '⚑ 為下一個對外動作',
    detailsTitle: 'Zero 的依據、推測與未知',
    missingTitle: '缺少資料',
    l3SectionCount: '{title} · {n} 項',
    missingTag: '已由 Zero 暫定，毋須即時補齊',
    howFind: '查找方法',
    actorsTitle: '公司以外的決策者',
    assumptionsTitle: 'Zero 假設',
    unverified: '未經證實',
    sourcesTitle: 'Zero 依據',
    srcOpenFile: '開啟存檔', srcReadOn: '讀取日期：{d}', srcFixLink: '更正連結', srcAddLink: '加入連結', srcSave: '儲存', srcCancel: '取消',
    srcFixed: '已更正（{d}）', srcUrlStale: '頁面內容已經更新，請重新載入頁面後，再更正這項來源的連結。', srcUrlLabel: '資料來源連結', srcUrlPlaceholder: '貼上以 https 開頭的網址', srcUrlBad: '連結須以 https 開頭，並且是公開網址；請檢查後再儲存。', srcUrlSaved: '連結已更正。',
    sourceUrlFixed: '更正資料來源連結：{t}',
    previewOwners: '各里程碑負責人與目標日期',
    previewDepth: '各里程碑深度檢查',
    missingN: '缺少資料 {n} 項',
    assumptionsN: 'Zero 假設 {n} 個',
    readingTitle: '生意模式圖',
    readingCredit: '按 Business Model Canvas 九格整理，另加「對方的問題」及「現有替代方案」。九格來源：Strategyzer.com',
    actorsStatus: '決策者及其狀態',
    lensTitle: '查漏問題清單',
    rulesTitle: '規則與節奏', permActualNote: 'Zero 實際照這三欄做（每件工作說明的權限一段是同一份）。第一版只可看，不可在頁面修改。',
    sourcesName: '資料來源',
    more: '其他',
    offlineView: '離線檢視',
    nextStep: '下一步',
    routeName: '路線',
    changedItems: '已修改項目',
    // 兩個產品互相嘅入口；CrewZero 交要求
    toDash: 'CrewZero',
    reqOrder: '想改計劃',
    reqAdhoc: '請 Zero 做一件事',
    reqHelp: '求助',
    reqTitle: '交要求',
    reqSend: '交給 Zero',
    reqSent: '已交 Zero',
    reqNoCompany: '未有公司概覽',
    helpOpen: '需要幫助',
    welcomeLink: '30 秒看懂',
    helpTitle: '需要幫助',
    helpAbout: '這一頁做甚麼',
    helpNext: '你現在要做的一件事',
    helpAskAI: '請 Zero 幫我',
    helpAskOpen: '仍然卡住？請 Zero 幫我',
    toolMore: '更多',
    otherFeatures: '其他功能',
    nextActionTitle: '下一個對外動作',
    nextActionWaiting: '待你定下一個對外動作',
    nextActionPlaceholder: '寫下下一個對外動作',
    nextActionNeedText: '請先寫下下一個對外動作。',
    nextActionDate: '日期：{d}',
    nextActionOverdue: '已過 {d}，完成了嗎？',
    nextActionQuestion: 'Zero 已準備：{t}',
    actionDone: '已完成',
    actionReschedule: '改期',
    actionSaveDate: '確定新日期',
    nextActionDateL: '日期（可不填）',
    nextActionSuggest: '建議：',
    actionCancel: '取消此動作', nextDoneBtn: '已完成（交 Zero 記下結果）', nextCancelBtn: '取消此動作（可還原）',
    adoptSuggestion: '採用建議',
    setNextAction: '設定下一個動作',
    nextList: '接下來',
    otherPendingN: '其他待決事項（{n}）',
    snooze: '暫緩 7 天',
    unsnooze: '取消暫緩',
    snoozedN: '已暫緩（{n}）',
    snoozedUntil: '暫緩至 {d}',
    snoozeEffect: '暫緩期間，相關工作會維持等待。',
    brainPendingN: '生意大腦待處理：{n}',
    // 0.41.1 待決事項只放要你做的事：解釋、未能處理、生意大腦待處理都併入「接下來」
    helpView: '查看解釋',
    helpReadyLine: 'Zero 已解釋這一項',
    helpReplyLine: '回覆你的求助',
    failedGo: '查看及重試',
    brainRowN: '生意大腦有 {n} 項等你處理',
    brainGo: '前往生意大腦',
    inPersonTitle: '你要親身做的事', inPersonGoPath: '去業務路徑',
    runStripTitle: 'Zero 開工',
    runLastFailed: 'Zero 上次工作未完成：{t}（{r}）',
    // 0.42.0 會議紀錄（主線暫定字句，頁面線可改字、不改鍵名）
    minRefreshDraft: '重新整理草稿',
    minDraftProblem: '未能重新整理這份草稿，請稍後再試。',
    minSpeakersMissing: '請先確認每一位講者是誰。',
    minFileUnreadable: '未能讀出「{name}」的文字（例如掃描版、加密或損壞的文件）。請改交逐字稿的文字檔（.txt 或 .md），或另存為可以複製文字的 PDF 後再交。',
    minChangedLocally: '這份草稿已在你的電腦上改過，請重新載入後再修改，以免覆蓋。',
    minUnmapped: '會議紀錄仍有未確認的講者（{labels}），請先改為實際姓名。',
    minTooLong: '會議紀錄太長，請刪減至六萬字以內。',
    minUseFlow: '附件是會議逐字稿：請在你的 AI 工具說「轉會議紀錄」，逐位確認講者並整理成會議紀錄後，再交給 Zero。',
    // 2026-12-03 第 3 日（J7-2 走查找到）：只用於 AI 對話一路（ask.mjs --tell），句首寫明是草稿格式問題，技能准改一次再交
    minMapFix: '草稿格式有問題：內容第二行要寫齊講者對照，照 ask.mjs --read 印出的一行填上創辦人確認的姓名，格式「講者對照：Speaker 1＝陳大文；Speaker 2＝李小明」（用全形「＝」，以「；」分隔，不可保留 <姓名>）。未對照的講者：{labels}。',
    minDemo: '示範不會整理會議紀錄。',
    // R-1 ④（2026-12-03）：/api/tell 拒收「請 Zero 做一件事」（與 ask.mjs 本機拒收同一句）
    tellAskRetired: '類型只可以是「發生了一件事」或「想改計劃」（「請 Zero 做一件事」第一版收起）。',
    // R-1 ⑤（2026-12-03）：延伸功能第一版收起，/api/ext 寫入拒收時用
    extRetired: '第一版不提供延伸功能。',
    // R-1 ⑥（2026-12-03）：情景演練（連準備場景、會後紀錄）第一版收起
    clippedTail: '⋯（Zero 原文較長，其後未顯示）', practiceRetired: '第一版不提供情景演練。見面後發生了甚麼，請在「交給 Zero」寫一兩句。',
    // R-1 ⑦（2026-12-03）：業績匯入、撤銷匯入、目標數字第一版收起
    mnyImportRetired: '第一版不提供業績匯入、撤銷匯入及設定目標數字；業績請逐筆記錄，或把收據交給 Zero。',
    // R-1（2026-12-03）：會議紀錄頁面第一版收起，/api/minutes 寫入拒收時用
    minutesRetired: '第一版不在頁面整理會議紀錄：會議逐字稿請在你的 AI 工具說「轉會議紀錄」，逐位確認講者並整理成會議紀錄後，再交給 Zero。',
    reqMinSpeakers: '建議會議講者',
    reqMinDraft: '整理會議紀錄草稿',
    minSuggestFailed: 'Zero 未能建議講者，請自行選擇每位講者。',
    minDraftFailed: 'Zero 未能整理會議紀錄草稿：{r}。',
    minSpeakerTitle: '這是一份會議逐字稿：請先確認講者',
    minSpeakerOriginal: '原文例句',
    minSuggesting: 'Zero 正在根據聯絡人資料建議每位講者的身份。',
    minSuggested: 'Zero 已提出建議，請逐位確認或改正。',
    minChooseSpeaker: '請選擇講者身份',
    minFounder: '我自己',
    minOther: '不在聯絡人中，請寫名字',
    minOtherName: '請寫講者的實際姓名',
    minConfirmFirst: '先確認講者',
    minMakeDraft: '整理成會議紀錄草稿',
    minDrafting: 'Zero 正在整理會議紀錄草稿，約需一至兩分鐘。',
    minDraftReady: '會議紀錄草稿已整理好，請你先檢查',
    minDraftNotSaved: '草稿尚未交給 Zero。改好後才會整理要你確認的事項。',
    minLocation: '位置',
    minWarnCount: '⚠️ 不肯定，請核對：{n} 處',
    minFillCount: '✏️ 待你補充：{n} 處',
    minOpenDraft: '打開草稿',
    minOpenLocal: '用本機編輯器打開',
    minOpenedLocal: '已用你電腦預設的程式打開這份草稿。儲存後回到這裏，先重新整理這一頁，再按「改好了，交給 Zero」。',
    minOpenUnavailable: '此裝置請使用網頁全文編輯。',
    minEditorTitle: '會議紀錄草稿',
    minSentText: '會議紀錄：{t}',
    minMissing: '草稿檔已被移走或刪除，可以請 Zero 重新整理一份。',
    minFolderBad: '「會議紀錄」資料夾的設定不正確，今次沒有改動任何檔案。',
    minBusy: '這份會議紀錄正在交給 Zero，請稍候再修改。',
    minRevDateAsk: '待辦日期由 {a}改為 {b}，同步更新日程嗎？',
    minRevTextAsk: '待辦由「{a}」改為「{b}」，同步更新日程嗎？',
    minRevGenericAsk: '會議紀錄第 {n} 項有改動：「{a}」改為「{b}」，要更新哪一項紀錄？',
    minRevUnclear: '「{a}」未能確定要更新哪一項日程，日程沒有改動',
    minRevBackstopWhy: '你在會議紀錄修改了這一項的日期，確認後才會更新日程。',
    minRevNotUpdated: '「{a}」在會議紀錄的內容已修改，日程沒有自動更新',
    minRevNextNotUpdated: '下一個對外動作「{a}」在會議紀錄的來源已修改，沒有自動更新',
    minRevSourceDeleted: '「{a}」在會議紀錄的內容已刪除，日程沒有自動更新',
    minPendingMarks: '待處理（{n}）',
    minNextMark: '下一處',
    minSave: '儲存',
    minSaved: '已儲存',
    minPreview: '預覽',
    minSubmit: '改好了，交給 Zero',
    minReload: '重新載入',
    minMarksTitle: '仍有 {n} 處標示未處理',
    minMarksBody: '照樣交給 Zero 的話，⚠️ 的內容會另外請你確認；✏️ 的內容會記為待定。',
    minBackEdit: '返回修改',
    minAcceptMarks: '照樣交給 Zero',
    minSubmitted: '已交給 Zero；需要你決定的事項，會放在確認單請你確認。',
    minGoFeedback: '查看這件事',
    minRetry: '重試',
    minNextSpeakers: '會議逐字稿未確認講者',
    minNextReady: '會議紀錄草稿待你檢查',
    minNextDrafting: '會議紀錄整理中',
    minNextFailed: '會議紀錄未能整理',
    minOpen: '查看',
    minFeedbackVersion: '會議紀錄（第 {n} 版）',
    minPrevious: '上一版',
    minRevise: '修改會議紀錄',
    minView: '查看會議紀錄',
    minCorrectSchedule: '更改日期或負責人',
    minReadTranscript: '逐字稿：{v}',
    minReadYes: '是',
    minReadNo: '不是',
    minReadNone: '沒有',
    minReadHead: '檔案開頭：',
    minReadLabels: '講者標籤：{v}',
    minReadSample: '{label}：',
    minReadWords: '字數：{n}',
    minReadMap: '交給 Zero 時，內容第二行照抄下面一行，把每個 <姓名> 換成創辦人確認的姓名（不可保留 <姓名>）：',
    minReadOverview: '已確認公司概覽的名稱及用詞（只供核對寫法，不是會議內容）：',
    minReadMissing: '找不到這份檔案。',
    minReadUnsupported: '這種檔案未能讀取。請使用 PDF、Word、PowerPoint、Excel、文字檔或 Markdown 檔。',
    minReadFailed: '未能轉成文字，請確認檔案可以開啟。',
    minPdfRead: 'Zero 會閱讀文字；掃描圖片不會讀到',
    quickInputTitle: '交給 Zero 一件事',
    quickInputPlaceholder: '用一句話說明新情況或需要。',
    quickEvent: '發生了一件事',
    quickAdhoc: '請 Zero 做一件事',
    quickOrder: '想改計劃',
    quickHelp: '求助',
    quickSend: '送出',
    quickNeedType: '請先選擇類型。',
    quickNeedText: '請先寫下內容。',
    quickReceived: '已收到，正在處理。',
    quickTrack: '查看進度',
    // 0.40.0 告訴 Zero 一件事（首頁一個盒）
    tellIntro: '選一項，寫一兩句就可以；文件可以一併附上。送出後 Zero 會先讀，再在上方「接下來」問你確認，未經你確認不會改動任何紀錄。',
    tellEventWhat: '公司以外有人做了或說了甚麼：見面結果、對方答應或拒絕、收到回覆。可附對方回覆、會議紀錄、會議逐字稿（PDF 或文字檔）或收據；只附文件、不寫字也可以。',
    tellEventAfter: '→ Zero 擬確認題，你確認後才更新對方做到哪一步及里程碑進度',
    tellAdhocWhat: '想 Zero 準備或製作甚麼、何時要，例如一張推廣單張、一份見面簡介。',
    tellAdhocAfter: '→ Zero 先擬範圍問你，確認後開始，完成後請你驗收',
    tellOrderWhat: '哪一個里程碑提前或押後、想新增一個里程碑、目標要改。',
    tellOrderAfter: '→ Zero 擬成一條確認題，你確認後路線才會更改',
    tellLabelEvent: '發生了甚麼事（與哪個機構哪一位、對方說了或做了甚麼）',
    tellLabelAdhoc: '想請 Zero 做甚麼（交付甚麼、何時要）',
    tellLabelOrder: '想怎樣改（哪一個里程碑提前或押後、想新增哪一個里程碑）',
    tellPhEvent: '例：與甲公司的陳經理會面，對方答應介紹兩位潛在客戶，並約定下星期再談合作條件。',
    tellPhAdhoc: '例：請擬一份新產品推廣頁的文字，下星期五前交付。',
    tellPhOrder: '例：網上收款須於正式開賣前辦妥；另想新增一個里程碑「首批客戶試用」。',
    tellFiles: '附件（可選）：對方書面回覆、會議紀錄、收據或其他文件',
    tellPick: '選擇文件',
    tellLinkLabel: 'Google 連結（可選）',
    tellLinkPlaceholder: '貼上 Google 文件、試算表或簡報的連結',
    tellLinkAdd: '加入連結',
    tellLinkHint: '連結須設為「知道連結的任何人可檢視」，任何拿到連結的人都可查看；不想這樣，請下載後放入。',
    tellLinkBad: '這不是 Google 文件、試算表或簡報的連結，請檢查後再貼。',
    tellLinkLine: '附連結：{u}',
    tellRemove: '移除',
    tellAfterEvent: '送出後：Zero 會讀你的原話和附件，對照公司紀錄的里程碑和假設，最多擬 3 條確認題放在「接下來」。每項經你確認才生效；沒有影響的話，Zero 會寫明原因。',
    tellAfterAdhoc: '送出後：Zero 會先擬範圍和期限兩三條問題放在「接下來」，你確認後才開始做，完成後請你驗收。',
    tellAfterOrder: '送出後：Zero 會擬成一條確認題放在「接下來」。你確認後路線才會更改，否則一切不變。',
    tellSend: '送出給 Zero', tellCancel: '取消',
    tellNeedEventText: '請寫下發生了甚麼事，或附上文件。',
    tellReceived: '已收到。Zero 稍後會讀，再在「接下來」問你確認。',
    tellNeedOverview: '確認公司概覽後，就可以告訴 Zero 發生的事。',
    tellDiscuss: '想先和 Zero 討論？在 AI 對話輸入 {cmd}，或直接說「和 Zero 討論」。',   // 需求 P14：逐字稿改由「交給 Zero」標題旁的教學入口講（教學卡已寫可直接說「轉會議紀錄」），這裏不再重複
    tellHelpLine: '卡住或不明白？按右上角「需要幫助」，Zero 會按你目前的情況解釋。',
      // 需求 P14：/crewzero:minutes 只在這裏定義一處，教學卡及複製鍵都讀它
    discussClaude: cmdOf('discuss', 'claude'), discussCodex: cmdOf('discuss', 'codex'), discussAgy: cmdOf('discuss', 'agy'),
    discussAll: '/crewzero:discuss',
    // 最近交給 Zero 的事
    recentTitle: '最近交給 Zero 的事', recentNone: '還沒有交給 Zero 的事。送出第一件後，這裏會列出 Zero 處理到哪一步。', recentAll: '全部記錄 →',
    inStWorking: 'Zero 處理中', inStPaused: 'Zero 已暫停', inStAiWait: '等待 AI 工具設定', inStFailed: 'Zero 未能處理', inStAwaiting: '等你確認', inStUpdated: '已更新紀錄', inStNoEffect: '沒有影響', inStMoneyNotRecorded: '款項未記入',
    inFeedback: '查看回饋', inRetry: '請 Zero 重試', inFromChat: '來自與 Zero 的討論', inTyDebrief: '會後紀錄', inTextless: '（只附文件，沒有文字）',
    inLineWorking: 'Zero 已收到，正在處理。', inLineApplying: '你的答案已收到，Zero 正在更新紀錄。', inLinePackGone: '先前擬的問題已更新，Zero 會重新擬題。',
    inLineAiWait: '已收到；AI 工具設定完成後，Zero 會自動開始處理。', inLinePausedWait: '已收到；你暫停了 Zero，在待決事項按「繼續」後，Zero 會自動開始處理。', inLineFailed: 'Zero 這次未能處理，可請 Zero 重試。',
    // 與按鈕「打開確認單（n 項待你決定）」及待決清單「確認單 · n 項待你決定」同一講法（J1 單元 20）
    inLineAwaiting: 'Zero 已讀 · 確認單 · {m} 項待你決定', inLineAwaitingAll: 'Zero 已讀 · 確認單 · {n} 項待你決定', inFilesN: '附件 {n} 份',
    inOldNote: '（這件事在更新前送出，沒有詳細回饋）',
    // 回饋卡
    fbFirstUpdated: '已記入', fbFirstUpdatedTail: ' ・ 這件不用你再做',
    fbFirstWorking: 'Zero 正在讀', fbFirstWorkingTail: ' ・ 這件現在不用你做 ・ 通常 1 分鐘內',
    fbFirstAwaiting: '要你確認 {n} 項', fbFirstAwaitingTail: ' ・ 約 {m} 分鐘',
    fbFirstNoEffect: 'Zero 看過，沒有改動', fbFirstNoEffectTail: ' ・ 這件不用你做',
    fbFirstFailed: 'Zero 未能處理', fbFirstFailedTail: ' ・ 要你重試或補一句',
    fbFirstWithdrawn: '已撤回', fbFirstWithdrawnTail: ' ・ 這件不用你做',
    fbEyebrow: '交給 Zero · 回饋', fbCrumb: '回饋', fbSentAt: '你在 {t} 送出', fbNoAttach: '沒有附件',
    fbS1: '已收到', fbS2: 'Zero 讀了甚麼', fbS3: '要你確認甚麼', fbS3Auto: 'Zero 直接記入的項目（只加紀錄、不改現況，不用你確認）', fbS4: '確認後改變了甚麼', fbS4Auto: '記入了甚麼', fbS5: '沒有影響的原因', fbMoneyTitle: '款項未能記入', fbGoMoney: '打開業績報告', fbSAfter: '確認後',
    fbWaitRead: 'Zero 尚未讀完；完成後，這裏會列出讀到的內容。', fbReadDefault: 'Zero 已讀過你交來的內容。',
    fbFailedRead: 'Zero 這次未能讀完這件事。', fbAfterAdhoc: 'Zero 開始製作；完成後會在待決事項請你驗收。', fbAfterOrder: '確認後路線才會更改；未確認則一切不變。',
    fbHighlights: '文件重點', fbPage: '（第 {p} 頁）', fbAttRead: '已讀', fbAttPagesUnread: '{f}：第 {p} 頁未能讀出文字（可能只有圖片），文字版沒有這幾頁的內容。', fbAttUnread: '未能讀取', fbAttNotRead: 'Zero 尚未讀這份附件',
    fbAnswerYou: '你答：{a}', fbConfirmedAt: '{t} 確認', fbAutoAt: '{t} 由 Zero 記入', fbNotAnswered: '未作答',
    fbChange: '{w}：{b} → {a}', fbOnPath: '在業務路徑查看', fbOnBrain: '在生意大腦查看', fbRecorded: '已寫入決定紀錄。', fbFollowUp: '已加入日程：{d} {t}',
    fbSuggest: 'Zero 建議：{a}', fbReason: '原因：{r}', fbMissed: '覺得 Zero 看漏了？補充一句再送', fbMissedLabel: '補充一句（會連同原話作為一件新輸入再送給 Zero，不包括附件；這次輸入照舊保留，不會撤回）', fbMissedSend: '再送給 Zero', fbMissedPrefix: '補充：{t}',
    fbBack: '返回待決事項', fbNotFound: '找不到這件事的回饋；可能已被移除。', fbRetryAsked: '已請 Zero 重新處理。',
    // J1 F10 流程引導（創辦人 2026-11-21 11:27 選「A 整條改好」）：每個畫面答「在哪一步、下一步做甚麼、做完會怎樣」
    flowS1: '交給 Zero', flowS2: 'Zero 整理', flowS3: '你確認', flowS3Auto: '不用你確認', flowS4: '已記入', flowStripLabel: '這件事走到哪一步',
    flowWorking: 'Zero 正在讀，通常 1 分鐘內整理好。你可以留在這頁等，也可以先做別的；整理好後，確認單會在這裏及「待決事項」出現。',
    flowConfirm: '下一步：打開確認單，逐項決定，最後按「確認」。確認前，Zero 不會記入任何紀錄。',
    flowFailed: 'Zero 這次未能讀完。下一步：按下面的「重試」。',
    flowDone: '✅ 已記入：', flowNoChange: 'Zero 看過，這次沒有需要改的紀錄。',
    openSheetN: '打開確認單（{n} 項待你決定）',
    qaPending: '⏳ 待你決定（預設：{a}）', qaAccepted: '✅ 你已採用', qaAuto: '✅ Zero 已記入', qaSkipped: '✖️ 你不採用', qaAccept: '採用', qaSkip: '不採用',
    sheetDoneTitle: '✅ 已確認，Zero 已照你的決定記入：', sheetDoneNone: '✅ 已確認。', sheetDoneFeedback: '看這件事的回饋',
    // 附件
    attOpen: '按此開啟', attOpenSnap: '開啟存檔', attOpenText: '文字版', attOrigin: '原連結', attReread: '重新讀取', attRereadAsked: '已記下要重新讀取這個連結。',
    attGoogle: '{n}（{k} · {d}讀取）', gk_doc: 'Google 文件', gk_sheet: 'Google 試算表', gk_slides: 'Google 簡報',
    attJudgeFull: 'Zero 會閱讀文字；掃描圖片不會讀到', attJudgePdfImg: 'Zero 會閱讀文字；讀不出文字的頁會轉成圖片看', attJudgeNew: 'Zero 會閱讀文字及表格；圖片不會讀到',
    attJudgeOld: 'Zero 未能讀取舊版 Office 格式：請另存為新版格式（例如 .docx）或 PDF 再交', attJudgeImg: 'Zero 會看這張圖', attJudgeImgNo: '這款 AI 工具未能讀圖，請把重點打成文字', attJudgeOther: 'Zero 未必讀到這種檔案',
    linkErr_notShared: '未能讀取這個連結：文件沒有設為「知道連結的任何人可檢視」。請改設分享，或下載後放入。',
    linkErr_notFound: '未能讀取這個連結：找不到這份文件，請檢查連結。',
    linkErr_tooBig: '未能讀取這個連結：文件太大，請下載後分拆再放入。',
    linkErr_timeout: '未能讀取這個連結：等候逾時，請稍後再試。',
    linkErr_blocked: '未能讀取這個連結：連結轉到不受支援的位址。',
    linkErr_network: '未能讀取這個連結：電腦暫時連不上網絡。',
    linkErr_tooMany: '未有讀取這個連結：每次最多讀 5 條 Google 連結，這條超出了。如要 Zero 讀，請另外再交一次。',
    // 現在開工（首頁 Zero 近期工作卡）
    runLastTitle: '今日開工（{t}）：', runLastComplete: '今日開工（{t}）・做完 {n} 件{duration}：', runLastPartial: '今日開工（{t}）・做了 {n} 件，{m} 件有成果{duration}：', runLastDuration: '，用了{time}', runLastSeconds: '約 {s} 秒', runLastMinutes: '約 {m} 分 {s} 秒', runLastItem: '第 {n} 件：{summary}', deliveryItem: '第 {n} 件', deliveryCount: '・{n} 件', runLastView: '看成果及你的下一步', runLastLoading: '正在讀取這次的成果……', runLastFail: '暫時未能取得這次工作的成果，請稍後再試。',
    deliveryTitle: 'Zero 交件', deliveryAccepted: '已接受', deliveryReturned: '已退回：這一版是舊稿，不要照用；Zero 會按你的退回原因重做，新版交出後會放在這裏', deliverySuperseded: '舊稿：之後已有新的一版，不要照用這一版', deliverySource: '來自今日開工（{t}）', deliverySourceBrief: '來自 Zero 準備下一步（{t}）', workBack: '← 返回公司現況', workMissing: '找不到這次工作的成果。請回到公司現況再試。', deliveryPointer: '成果已放在上方「Zero 交件」，按此前往',
    paperTypeLetter: '信件', paperTypeList: '清單', paperTypeResearch: '研究', paperTypeCopy: '文案', paperTypePlan: '計劃', paperTypeDoc: '文件',
    paperDraft: '草稿・未發送', paperFill: '要你填 {n} 處', paperConfirmFirst: '要你確認 {n} 項', paperConfirmAlso: '、確認 {n} 項',
    paperSendSelf: '，之後由你自己寄出', paperNothing: '沒有要填的地方', paperMinutes: ' ・ 約 {m} 分鐘',
    paperCopyPack: '複製交接包', paperCopyPackFail: '未能自動複製：已選取交接包，請按 Ctrl+C（電腦）或長按（手機）複製。', paperPackMissing: '交接包缺少：{s}。複製前請留意。',
    paperOpen: '打開全文 ▾', paperClose: '收起 ▴', paperCopyBody: '複製正文', paperCopyAll: '複製全文',
    paperCopied: '已複製（{n} 字）。', paperCopyFail: '未能自動複製：已選取正文，請按 Ctrl+C（電腦）或長按（手機）複製。', paperMore: '其他說明（{n} 段）：{s}',
    runLastNoWork: '{t} 再按「現在開工」沒有做新的工作：{r}。', runPreviewFull: '今日 Zero 已做滿 {n} 件（每日做多少件：「{p}」），不會自己再做；你按「現在開工」會再多做一件（有工作可做時）。',
    runPreviewTitle: '現在開工會做甚麼：', runPreviewUnread: '先處理你交來、Zero 未讀的 {n} 件事',
    runPreviewUnreadAuto: '你交來的 {n} 件事會由 Zero 自動處理，不用按「現在開工」。', runPreviewUnreadWait: '你交來的 {n} 件事要等 Zero 可以工作時才處理。',
    skip_shellNoRecord: 'Zero 未能開始這次工作；可以再按一次，仍未開始就到「系統設定」看看 AI 工具。',
    runPreviewDaily: '再做一次日常工作：準備下一個對外動作「{t}」要用的資料', runPreviewDailyOnly: '做一次日常工作：準備下一個對外動作「{t}」要用的資料', runPreviewBoard: '再做一次日常工作：先做看板上 Zero 可做的 {n} 件工作', runPreviewBoardOnly: '做一次日常工作：先做看板上 Zero 可做的 {n} 件工作',
    runPreviewGeneric: '再做一次日常工作：補齊公司紀錄中缺少的資料，並準備進行中的里程碑', runPreviewGenericOnly: '做一次日常工作：補齊公司紀錄中缺少的資料，並準備進行中的里程碑',
    // 署名（需要幫助對話框底部）
    helpCredit: 'CrewZero（零號隊員）由 Adam Chan 製作，以 Apache License 2.0 授權，任何人可免費使用。', helpSupportLine: '覺得有用？歡迎支持 CrewZero：',
    founderDemoDenied: '示範資料不能修改。',
    founderOpInvalid: '這項操作已不適用，請重新讀取頁面。',
    founderOpBusy: '正在記錄另一項操作，請稍後再試。',
    founderOpsBroken: '操作紀錄有一份損壞，正在處理，請再按一次。',
    opsHeldNote: '有一份操作紀錄損壞，已另存為「{f}」。部分操作可能已生效，請到相關頁面核對實際結果；涉及收支，請一併核對業績頁。',
    opsHeldVerify: '待核實：「{t}」已撤回，但收支未作廢，請到業績頁核對。',
    opsVerifyMoney: '待核實：收支未作廢，請到業績頁核對',
    // J9 出錯及中斷
    inStQueued: '排隊中', inStRetryQueued: '已排隊重試', inStRetrying: '正在重試',
    inLineQueued: '已收到，正在排隊；Zero 做完手上的工作便會處理。', inLineRetryQueued: '已收到你的要求，排到便會重試。', inLineRetrying: 'Zero 正在重試。',
    inLineSourceGone: '重試所需的原始資料不完整，請查看回饋。', inTimes: '{r} 收到 · 最後嘗試 {t}', inTimesNever: '{r} 收到 · 最後嘗試時間不明', failedAll: '查看全部',
    j9NoTrace: '處理到一半便停了，沒有留下可靠的處理紀錄，未能判斷有沒有處理完。你可以請 Zero 重試，已記錄的部分不會重複寫入。',
    j9LedgerTitle: '公司紀錄檔讀不到',
    j9LedgerBody: '現時各頁的工作、日程及數字可能顯示成 0 或空白，請不要照它做決定。你交入的事及答案會留着，恢復後 Zero 自動處理。',
    j9LedgerRestoreNote: '可以用上一份紀錄恢復：公司紀錄會回到 {t}；之後的最後一次改動可能要再做一次。讀不到的檔會留底，不會刪走。',
    j9LedgerRestore: '用上一份紀錄恢復', j9LedgerRestored: '已恢復到 {t} 的紀錄。請看看最近一次改動有沒有齊。', j9LedgerLocal: '請在放 CrewZero 的電腦打開這一頁恢復。',
    j9LedgerLocked: '紀錄檔正被另一個程式佔用（例如防毒或同步軟件），通常很快自動恢復。如一直出現這句，請關閉同步軟件或重新開啟電腦再看。', j9RetryLocal: '請在放 CrewZero 的電腦按重試。',
    j9LedgerNoPrev: '上一份紀錄亦讀不到，未能自動恢復。紀錄檔原封不動；請先不要再改動，並把資料夾的備份（例如 OneDrive 或 Windows 的「以前的版本」）還原。', j9LedgerHealthy: '公司紀錄檔現在讀得到，不用恢復。請重新載入頁面。',
    j9TrackUnknown: '找不到這次作答的處理紀錄', j9TrackUnknownBody: '題目如仍在待決事項，請再答一次；已處理的不會重複寫入。',
    j9Reading: '正在讀取…', j9ReadFailed: '這一部分暫時讀不到；頁面會自動再試。', j9ResultSlow: '處理結果遲了，頁面會繼續查；你可以離開，完成後會在待決事項看到。',
    j9Interrupted: '工作中途中斷（處理程序意外結束），未有完成。請按「重試」。',
    j9HeldAfterRedo: '這件事連續幾次做到一半便中斷，已放在一旁，其他事照常處理。請按「重試」再處理一次；原文一直留着。',
    j9AnswersReturned: '你的答案已收下，但兩次都未能寫入公司紀錄，今次沒有套用。題目已放回待決事項，請再答一次。',
    j9NothingLeft: '這份答案沒有餘下要做的部分；題目如仍在待決事項，請再答一次。',
    j9SourceGone: '重試所需的原始資料不完整，未能再處理。請在「交給 Zero」重新交一次。',
    f03StillWorking: '仍在處理，頁面會每隔一陣自動再查；你可以先離開，之後在這次輸入的回饋卡看結果。',
    amStillWorking: '仍在處理更正，頁面會每隔一陣自動再查；你可以先離開，之後在決定紀錄看結果。',
    f03ObjectValue: '（多項資料，請到該頁查看）',
    sheetInputWithdrawn: '這張確認單所屬的輸入已撤回，答案沒有寫入；如內容仍然正確，請在頁頂「交給 Zero」再交一次。',
    f03MoneyBroken: '業績紀錄有檔案讀不到或格式不對，所以未能撤回；請先到業績報告頁按提示處理，再撤回。',
    f03QueueBroken: '你之前的操作紀錄暫時讀不到（可能正被其他程式使用），所以未能撤回，以免蓋掉未處理的操作；請稍後再試。',
    f03zQueued: '這次輸入已有一項更正正在處理，請稍後再看。',
    f03TypeDecided: '這張確認單已有行確認或不採用，不能再改類型；要改，請先按「確認」完成這張單（不想要的行按「不採用」），再在回饋卡按「更正這次輸入」→「撤回」，然後重新交給 Zero。',
    f03TypeClosedReason: '已改類型，Zero 按新類型重新整理，見新的一張確認單',
    f03TypeRequest: '「請 Zero 做一件事／想改計劃」的單不能在這裏改類型；請先按「確認」完成這張單（不想要的行按「不採用」），再在回饋卡按「更正這次輸入」→「撤回」，然後重新交給 Zero。',
    f03TypeFixed: '每週訪問及會後紀錄的確認單不能改類型；某行不對，請在該行按「改一改…」或「不採用」。',
    founderOpSaved: '已記錄，會立即更新。',
    changeDateTitle: '更改日期',   changeCurrentDate: '現在日期', changePickDate: '新日期', changeSave: '儲存日期', changeCancel: '取消', changeMore: '不只是改日期？', changeMoreLink: '交給 Zero 一件事', changeTargetHint: 'Zero 下次工作時會按新日期安排。', changeTaskHint: '原有時間會保留；Zero 下次工作時會按新日期安排。', changeGone: '這項安排已完成、已撤回或找不到，未能更改日期。', changeBackPath: '返回業務路徑', changeSaving: '儲存中…',
    founderNewerNext: '你其後已在首頁更新，這項改動沒有套用',
    founderRescheduled: '創辦人已把下一個對外動作改期至 {d}',
    founderCancelled: '創辦人已取消下一個對外動作',
    founderSetNext: '創辦人已設定下一個對外動作：{t}',
    founderPrepareFor: '創辦人改為先準備「{m}」的下一個對外動作',
    founderPrepareForFailed: '未能改為先準備「{m}」：這一站已不可準備，或沒有下一個對外動作',
    spMain: '下一個對外動作 · 現在先準備這一站', spOther: '下一個對外動作 · 另一站', spPick: '先準備這一站', spPrepareNow: '現在為這一站準備',
    spPrepareCost: '通常用 2 次 AI 工具，最多 4 次。', spBusyQueue: 'Zero 正在處理你交來的資料；現在按，會在處理完後開始。', spWaiting: '這一站已準備過，{w}；有你的回應後，Zero 才再準備。', spLast: '{t} 為指定的站開工，沒有準備到：{r}',
    spNoDate: '日期：未定', spDateLeft: '日期：{d}（尚餘 {n} 日）', spDateToday: '日期：{d}（就是今日）', spDatePast: '日期：{d}（已過 {n} 日）', spWaited: '有 {n} 個站在等這一站完成',
    spCancelled: '已取消「{s}」的下一個對外動作',
    prepareNowMoved: '現時已不是先準備這一站，沒有開工。請重新載入頁面，再選先準備哪一站。',
    prepareForInvalid: '這一站現時不可準備，或已沒有下一個對外動作。請重新載入頁面再選。',
    founderGoalSet: '你把目前目標改為「{t}」{d}',
    founderGoalDeadline: '（期限 {date}）',
    founderOneLinerSet: '你把公司一句改為「{t}」',
    founderInfoSet: '你把公司資料「{field}」改為「{t}」',
    infoListTitle: '公司資料清單', infoDecided: '你定', infoUndecided: '未定', infoEmpty: '未填', infoStale: '公司概覽已經更新，請重新載入頁面後再修改這一項。', infoConfirmed: '公司概覽，你 {date} 確認', infoEdited: '你 {date} 修改', infoProposal: '你 {date} 採用 Zero 提議',
    founderSnoozed: '創辦人已暫緩一項待決事項',
    founderUnsnoozed: '創辦人已取消暫緩一項待決事項',
    founderOpRecorded: '已記下你的一項修改',
    founderTargetChanged: '目標日已改為 {d}',
    founderTaskDueChanged: '「你要做」日期已改為 {d}',
    requestFollowUp: '處理你的要求',
    helpReply: '求助回覆',
    helpText: '用一句話寫下你卡住的地方',
    helpSend: '交給 Zero',
    helpNoStep: '目前沒有需要立即處理的事項。',
    helpViewHome: '查看',
    helpSent: '已交給 Zero。回覆到了會在待決事項顯示「查看解釋」。',
    helpSentNoAI: '已收到。AI 工具設定完成後，Zero 會立即回覆你。',
    helpStarting: '已交給 Zero，即將開始。',
    helpQueued: '排隊中：Zero 正在處理另一項工作，完成後會回覆你。',
    helpWorking: 'Zero 正在回覆，通常少於 1 分鐘（已用 {time}）',
    helpReady: '回覆已到，查看回覆',
    helpLong: 'Zero 回覆需時較長，完成後會在待決事項顯示「查看解釋」。',
    helpFailed: '未能回覆：{reason}',
    workDone: 'Zero 已完成：{label}。', workDailyOutputs: 'Zero 做完：{m} 件成果，已放在待決事項頁「Zero 交件」。', workDailyNoOutputs: 'Zero 做了 {n} 件，這次沒有新成果；原因見待決事項頁「Zero 開工」。', workDailyEmpty: 'Zero 這次沒有做新的工作；原因見待決事項頁「Zero 開工」。', workFailed: 'Zero 的工作未完成：{label}。', workEndedUnknown: 'Zero 的工作已結束：{label}。',
    helpSetup: '前往設定',
    helpNotClear: '我不明白這題',
    helpAsked: '已請 Zero 解釋；回覆到了會在這裏顯示「查看解釋」。',
    helpStale: '不明白這項？',
    helpStaleText: '我不明白這項待決事項：{t}',
    helpFindCause: '請 Zero 幫我查原因',
    helpCauseText: '這項工作失敗了兩次：{t}；原因：{r}',
    helpChatFallback: '如 AI 工具本身無法運作，請在 AI 對話說「CrewZero 出錯」，請該 AI 工具協助檢查。',
    backAfterDays: '你已 {n} 日未打開。今天只需要做這一件：{t}',
    acceptanceMissing: '未能讀取這份產出內容。請先查閱內容後，再選擇接受或退回修改。',
    helpQuestionText: '我不明白這題：{q}',
    helpTextRequired: '請先寫下卡住的地方。',
    helpStill: '仍然不明白，請換個方式解釋',
    helpAgain: '已再次交出求助，回覆到了會在待決事項顯示「查看解釋」。',
    helpReplies: 'Zero 的解釋（{n}）',
    helpAnswerRecorded: '已記錄你的答案。',
    helpRepeatLimit: '請嘗試用另一句話描述你的問題。',
    personaFields: { identity: '身份及職位', background: '背景', stance: '立場', interests: '利益', decision: '決策方式', concerns: '顧慮', style: '溝通風格' },
    debateDecisionTitle: '紅藍對打：需要你決定的事',
    debateDecisionContext: '裁判整合紅藍對打之後，有以下事情要你拍板；答案只記錄，不會自動改業務路徑或公司紀錄。紅隊結果不算證據。',
    debateDecisionAfter: '只記下你的選擇，業務路徑、日期及公司紀錄不會自動改；要改請在業務路徑或公司概覽自己改。若你選的是裁判列出的一條路線，會另交入「想改計劃」，Zero 擬好選項由你確認才改。',
    recordOnly: '確認後只記下選擇',
    debateDecisionWhy: '裁判建議',
    debateDecisionMissing: '紅藍對打未整合好，未有要你決定的事',
    debateDecisionAnswered: '這幾條先前已經回答',
    debateDecisionInvalid: '裁判提供的選項格式不正確，未能放上待決事項',
    debateDecisionPlaced: '裁判決定已放上待決事項',
    debateDecisionAlready: '裁判決定已在待決事項',
    help_pending: '在這裏查看待你決定或回答的事項。逐項作答後，系統才會記錄你的選擇。',
    help_inputs: '在這裏查看已交給 Zero 的事；想交新資料，按頁頂的「交給 Zero」。要改現況的，Zero 會先請你確認。',
    help_company: '在這裏查看和確認生意資料。確認後，後續安排會按這些資料進行。',
    help_overview: '在這裏查看目前工作、待處理事項和生意進度。運作環會顯示 Zero 團隊的工作狀態。',
    help_brain: '在這裏查看 Zero 整理的生意觀點，並決定是否採用。',
    help_path: '在這裏查看業務路徑、目前位置和下一個安排。',
    help_team: '在這裏查看工作分工和進度。',
    help_log: '在這裏查看交給 Zero 的事、已記錄的決定和事件；按上方的分類切換。',
    help_system: '在這裏查看系統狀態；AI 工具要在電腦設定，手機只可查看。',
    help_money: '在這裏查看本月收入、支出及與上月的比較；可自己記一筆，或把收據交給 Zero 整理。',
    // 30 秒看懂（需求 A04、P09；介面表 W 各列）：「走入新世界」。生意大腦五個功能讀 intro_<功能>_*；園區地圖每頁一個名牌，說明讀 help_<頁>，「去這一頁」讀 pageHref
    welcome_chip: '歡迎來到 CrewZero・30 秒看懂', welcome_routeTitle: 'Zero 怎樣和你合作',
    welcome_mapTitle: '園區地圖', welcome_mapLead: '你現在在入口。按地圖上的名牌，看每一頁做甚麼。', welcome_here: '你在此處',
    welcome_mapHint: '這些頁面都在 CrewZero 頁頂找得到；窄畫面先按「全部頁面」。', welcome_toFeats: '看生意大腦五個功能', welcome_goPage: '去這一頁',
    welcome_noticeTag: '遊園須知', welcome_enter: '進入 CrewZero',
    welcome_featsTitle: '生意大腦五個功能', welcome_featsLead: '生意大腦有資料後，第一次打開每個功能亦會見到同樣的介紹；之後在該頁頂按「這是甚麼？」可以再看。', welcome_featMore: '按這裏看怎樣開始',
    welcome_pages: [['待決事項', 'pending'], ['交給 Zero 的事', 'inputs'], ['公司概覽', 'company'], ['公司現況', 'overview'], ['生意大腦', 'brain'], ['業務路徑', 'path'], ['業績報告', 'money'], ['團隊', 'team'], ['紀錄', 'log'], ['系統', 'system']],
    // 情景演練（CrewZero）
    practice: '情景演練', practiceTitle: '練習下一次會面', practiceLabel: '練習 · 不算證據', yourActions: '你要做', practiceAll: '全部練習',
    practiceGo: '練習', practiceAgain: '再練一次', practicePrepare: '準備練習', practiceFree: '練習其他會面', practiceHistory: '練習紀錄', practiceReview: '覆盤', practiceContinue: '繼續練習', practiceChooseWho: '選擇對方', practiceOtherWho: '其他', practiceWhoName: '請輸入對方姓名及身分', practiceReviewHint: '上次練習顯示此項影響對方反應',
    practiceSeeCard: '查看對方人物卡', practiceBack: '返回情景演練', practicePrepStep: '準備', personaCard: '對方人物卡', goal: '會議目標', practiceQuestions: '要問的問題', practiceObjections: '預計反對意見',
    practiceLevel: '難度', practiceStart: '開始練習', practiceMood: '對方情緒', practiceAsked: '已問', practiceHandled: '已應對', practiceThinking: '對方思考中',
    practiceSend: '送出', practiceHint: '提示', practiceRedo: '重講這句', practiceEnd: '完結',
    practiceSummary: '對方反應摘要', practiceWhy: '對方為何這樣反應', practiceHidden: '對方心底的顧慮', practiceFixes: '要改的地方', practiceBetter: '可以改講',
    practiceCard: '會面卡', practiceDebrief: '會後紀錄', practiceReviewAgain: '重新生成覆盤', cardOpening: '開場一句', cardObjections: '反對應對', cardClosing: '收尾一句',
    // 紅藍對打（CrewZero）
    debate: '紅藍對打', debateNew: '開一場辯論', debateStart: '開打', debateType: '題目類型', debateTopic: '題目', debateSeats: '紅方席位', debateAddSeat: '加一席',
    debateLevel: '紅方力度', debateFormat: '回合', debateCost: '預計', debateStage: '查看辯論舞台', debateAll: '全部場次', debateBack: '返回紅藍對打', debateRetryOpen: '再開一次',
    debateReattackClosed: '紅方已再攻第二輪，改用按最新判決寫的新題目', debateRestepClosed: '你不採用這一步，Zero 已另擬新的一步，改答新的題目',
    debateRespond: '回應這場', debateAdopt: '採用轉強', debateReattack: '紅方再攻第二輪', debateRerun: '重跑未完成的一方', debateRematch: '再打一場',
    debateReq: '開始一場辯論', debateActionReq: '紅藍對打操作', debateAI: 'Zero 辯論', plainJob: '改寫顯示用文字',
    dp_blue: '藍方論證', dp_red: '紅方攻擊', dp_rebuttal: '藍方反駁', dp_judge: '裁判判定', dp_rejudge: '裁判重判', dp_strengthen: '轉強出卡', dp_restep: '補擬今日可做', 'dp_reattack-red': '紅方再攻', 'dp_reattack-judge': '裁判判卡',
    // 0.45.0 F02 更正通道
    f02Undo: '還原', f02Retrieve: '取回', f02Save: '儲存', f02Cancel: '取消',
    f02RestoreChanged: '這項資料已改變，無法還原。', f02NeedOpId: '找不到需要還原的操作，請重新讀取頁面。', f02RestoreFailed: '未能還原更正：這項資料其後已改變',
    f02Undone: '撤回「已完成」', f02UndoneHint: '記錯了才用；里程碑會回到進行中，紀錄保留。',
    f02Target: '定目標日', f02TargetLabel: '目標日', f02TargetDone: '已定目標日',
    f02Assumptions: '假設', f02AssumptionsHint: '每條假設現在到了哪一步。Zero 記錯了，按「更正級別」自己改；不再追蹤的可以歸檔，紀錄保留，可以取回。',
    f02Grade: '更正級別', f02Archive: '歸檔', f02Archived: '已歸檔的假設（{n}）', f02ArchivedHint: '不再追蹤，紀錄保留',
    f02GradeHint: '即時生效，可以還原；Zero 之後會按新級別安排工作。', f02Graded: '已更正級別', f02Dropped: '已歸檔',
    f02TaskDone: '完成', f02More: '更多 ▾', f02Retitle: '改標題', f02Date: '改日期', f02Owner: '改負責人', f02TaskCancel: '取消這項',
    f02OtherTasks: '其他要做的事',
    f02NewTitle: '新標題', f02TaskDate: '日期', f02TaskOwner: '負責人', f02Founder: '你',
    f02Done: '已完成', f02Cancelled: '已取消 · 不再提醒，紀錄保留', f02Retitled: '已改標題', f02DateDone: '已改日期', f02OwnerDone: '已改負責人',
    f02UndoneDone: '已撤回「已完成」', f02NoAssumptions: '目前沒有假設。',
    // 0.45.0 N3 停做里程碑
    n3Stop: '停做這個里程碑', n3Confirm: '停做「{name}」？', n3Cancel: '取消', n3Restore: '還原', n3Stopped: '已停做',
    n3WorkCount: '名下 {n} 項工作一併暫停，Zero 不再為它出題或安排工作。', n3WorkNone: '名下工作一併暫停，Zero 不再為它出題或安排工作。',
    n3Keep: '進度及紀錄保留；之後在下面「已停做的里程碑」可以還原。', n3Order: '其他里程碑的次序不變。',
    n3Done: '已停做「{name}」。', n3StoppedTitle: '已停做的里程碑（{n}）', n3StoppedLine: '{date}你停做 · 名下 {n} 項工作已暫停',
    n3ArchivedLine: '{date}已歸檔', n3RestoreHint: '還原後，里程碑及名下工作回復原狀。重新擬定公司概覽時歸檔的里程碑，亦會列在這裏，可以同樣還原。'
,
    // 0.45.0 U04 待決事項
    u04Headline: '現在有 {n} 項要你決定，約 {m} 分鐘', u04Lead: '逐項按下去即可在同一頁完成；答完後，Zero 處理好就會從這裏移走。',
    u04Clear: '現在沒有要你決定的事', u04ClearNote: 'Zero 會按你已確認的資料繼續工作；有新的確認單會放在這裏。',
    u04Moved: '「Zero 近期交付」已移到「公司現況」；要交給 Zero 的新事，用頁頂「交給 Zero」框。',
    u04Definition: '「待決事項」的數字只計三樣：未確認的確認單、仍有必須你答的題的問卷、未能處理的輸入。不用你答的題不計；舊版會議紀錄頁未交出的會議草稿亦不計（該頁已收起），要交給 Zero 請用「和 Zero 討論」把逐字稿轉成會議紀錄。',
    u04Optional: '可再補充（不計數）· {n} 題', u04OptionalNote: '不答也可以；你想補充或更改可隨時答。', u04Reply: '答',
    u04Answer: '作答', u04PackLine: '{n} 題，一次答完 · 必須你答 {m} 題，其餘可照 Zero 建議',
    u04Conflict: '說法衝突', u04Now: '即時生效', u04Retry: '請 Zero 重試', u04CheckDraft: '檢查草稿',
    // 0.45.0 F01T 名單及團隊
    f01tHuman: '真人', f01tSupport: 'Zero 支援',
    f01tEdit: '改負責的里程碑', f01tEyebrow: '更正 · 負責範圍', f01tTitle: '{n}負責哪些里程碑？',
    f01tBody: '可選擇多個，也可以一個都不選。改了之後，名下的工作照舊，只是團隊頁各人一格及公司概覽「已有人負責的事」會跟着更新。',
    // 0.45.0 U02 確認單
    u02Eyebrow: '確認單 · 你在 {date} 交給 Zero', u02Lead: 'Zero 已讀完你交來的內容，並對照現有紀錄。以下需要你決定的改動，會在你確認後才套用。',
    u02MoreLabel: '這張單不對？', ivSheetConfirm: '確認每週訪問的答案', u02MoreHint: '補充一句或改類型：Zero 會重新整理這張單。關於誰、所屬、日子的「改」：確認時一併儲存，這張單的內容不會重新整理。', u02SameWouldBe: '選「更新原有一項」：原有一項會改為「{t}」',
    u02Original: '你交來的原文', u02NoOriginal: '未能讀取原文，請稍後重試。', u02OnlyFiles: '你只交了附件，沒有另寫文字；原文以附件為準，可按下面的附件名打開文字版。', u02Coverage: '共 {n} 句、已對應 {m} 句', u02CoverageGap: '原文（連逐字稿）有 {k} 句沒有寫成任何一行，多數是背景或對話；可展開核對有沒有遺漏。', u02CoverageShow: '看這幾句', u02CoverageHide: '收起', u02CoverageNote: 'Zero 沒有把這幾句寫成任何一行。按「確認」不會為這幾句寫入任何紀錄；原文一直保留在「紀錄」。如其中有你想 Zero 處理的事，按該句旁的「補一句交 Zero」，寫下缺少的一點。', u02CoverageMore: '另有 {n} 句未列出。', u02QuoteNotFound: '這句在你交來的原文及附件找不到，請核對是否真的這樣說過；這一行必須你決定。', u02QuoteNotFoundUnchecked: '這句在原話及附件的文字版找不到；{what}，CrewZero 未能對照，請打開附件核對。這一行必須你決定。', u02CoverageUnchecked: '{what}，CrewZero 未能對照，上面的句數不包括這些內容。', u02DroppedUnchecked: 'Zero 另讀到 {n} 項，因在原話及附件的文字版都對不上而沒有放入確認單（確認後不會記下）；如附件內有要記下的事，補一句再交。',u02UncheckedNoText: '附件「{f}」沒有文字版', u02UncheckedPages: '附件「{f}」第 {p} 頁未能讀出文字', u02QuoteNone: 'Zero 沒有指出這一行出自原文哪一句（屬推斷），這一行必須你決定。', u02DocDate: '文件寫明：{date}', u02Files: '附件 {n} 個', u02Supp: '補充一句或補附件',
    u02SuppLabel: '補充或更正', u02PutFiles: '放入檔案', u02Send: '送出補充', u02Cancel: '取消',
    u02SuppHint: '送出後，Zero 會連同原文重新整理這一張確認單，不會另開新單。整理好之後，請再看一次要你決定的行。',
    suppBusy: '上一次補充仍在整理中，請稍後再補充。',
    suppWaitingBusy: 'Zero 已暫停，上一次補充會在你恢復 Zero 後才整理；如不想等，可先確認這張單，或按「取消補充」。',
    suppNoChange: 'Zero 看過你的補充，沒有新的改動；原確認單照舊等你決定。',
    u02SuppNoChange: 'Zero 看過你上一次的補充，沒有新的改動；以下各行照舊等你決定。',
    u02SuppPaused: 'Zero 已暫停，這次補充會在你恢復 Zero 後才整理。你可以先確認這張單，或取消這次補充。',
    u02SuppDateLabel: '這件事的日期有更正？（選填）',
    suppCancelEvent: '你取消了一次等候中的補充',
    suppCancelledDone: '這次補充已由你取消，沒有再整理；原確認單照舊。',
    suppCancelStale: '這次補充已不在等候中，未能取消；請重新載入頁面。',
    suppCancelSaved: '已取消這次補充，內容不會交給 Zero。',
    u02Busy: '已收到你的補充。Zero 正連同原文重新整理這張確認單，整理好會在這裏更新。', u02SuppFailed: '未能送出補充，請稍後再試。',
    u02Grasp: 'Zero 的理解 · 不對可以改', u02Type: '類型', u02Judged: 'Zero 判斷', u02Edit: '改', u02Who: '關於誰', u02Parent: '所屬', u02Date: '發生日期', u02Ops: '日常營運', u02Unknown: '未能確定',
    u02TypeHint: 'Zero 會按新類型重新整理，整理好的確認單會取代這一張。', u02DateAsk: '這件事發生在哪一天？', u02Today: '今日（{date}）', u02OtherDay: '另一日…', u02Unsure: '記不起確實日子',
    u02List: '改動清單', u02Decide: '要你決定', u02Misc: '對不上的句子', u02MiscHint: 'Zero 找不到相關的事項。按「確認」後，這些句子會記在這次輸入的回饋卡「記入了甚麼」；想 Zero 跟進的，按該句旁的「補一句交 Zero」。', u02Retell: '補一句交 Zero',
    // J1 單元 17：其他雜項「補一句交 Zero」（創辦人 2026-11-22 07:01 批簡單做法）
    u02RetellPrefix: '關於「{t}」：', u02RetellBusy: 'Zero 正在整理上一次補充，整理好之後才可以再補。', fbMiscKept: '留在紀錄（Zero 未能歸類）：「{t}」',
    // 主線 C（2026-12-02）：改類型時外殼取消的紀錄，回饋卡照現況寫；新單逐項一行，預設保留
    fbTypeCancelled: '已因改類型取消：「{t}」',
    // 「請 Zero 做一件事」第一版收起（創辦人 2026-12-01 20:5x；2026-12-02 補齊改類型選單及 Zero 自行改道）
    f03TypeHidden: '「請 Zero 做一件事」第一版已收起，不能改為這個類型。',
    fbAskHidden: 'Zero 看這句像是要它做一件事。「請 Zero 做一件事」第一版已收起，所以這句只照原話記下，沒有當成工作處理。想 Zero 跟進，可在你的 AI 工具說「和 Zero 討論」，有結論時交給 Zero。',
fbTypeVoided: '已因改類型作廢：「{t}」',typeCarryReason: '改類型前已記入，改類型時取消；選「保留」照舊記回',
    typeCarryReasonTask: '改類型前已記為要做的事，改類型時取消；選「保留」只記為一句備註，不會變回要做的事',
    typeCarryReasonActor: '改類型前已加入聯絡人，改類型時取消；選「保留」只記為一句備註，不會重新加入聯絡人',
    typeCarryReasonMoney: '改類型前已入帳，改類型時作廢；選「保留」只記為一句備註，不會重新入帳',
    typeCarryReasonOther: '改類型前已記入，改類型時取消；選「保留」只記為一句備註',
    u02Update: '更新', u02Add: '新增', u02Close: '標完成', u02CancelOp: '標取消', u02Reinforce: '多一個來源', u02Timeline: '只入時間線', u02Correct: '更正', u02Elsewhere: '已在另一張單', u02ElsewhereHint: '同一件事已在另一張單，這一行不會重複寫入。', u02ViewOther: '看那一張單',
    u02Before: '改前', u02After: '改後', u02Quote: '原句：', u02Required: '必須你決定', u02Accept: '照 Zero 建議', u02Change: '改一改…', u02Skip: '不採用', u02Retarget: '其實是另一件事？', u02Same: '是不是同一件事？', u02SameUpdate: '更新原有一項', u02SameAdd: '當作另一件加入', u02SameSkip: '不加入',
    j7FutureDate: '「日期」是事情發生或你作決定的那一天，不可是將來的日子。將來的期限請寫在內容內，例如「12 月 23 日前問第二家」。',
    j7TargetChanged: '「{s}」目標日改為 {d}', j7TargetNotApplied: '「{s}」的目標日沒有更改（日子已過，或該里程碑已完成或撤下）', j7OrderRisk: '改了之後，可隨時在業務路徑再改。', j7OrderAfter: '確認後，只會按你的選擇改業務路徑（次序、里程碑、目標日）。話中其他要做的事不會由這張單記下；要記下，請用「發生了一件事」再交一次。',
    j7MinTodos: '會議紀錄的待辦共 {n} 項，已列入 {m} 項。', j7MinOther: '其他附件或你寫的話有 {k} 句沒有寫成任何一行，請展開核對。', j7MinGap: '紀錄其餘內容（議題、對方說法、決定等）不會寫成任何一行，可展開核對。', j7MinOpen: '會上未有結論的事 {n} 項：', j7MinOpenNote: '這些不是待辦，按「確認」不會寫入紀錄。想 Zero 處理哪一項，按旁邊的「補一句交 Zero」。', j7Nearby: '同一對象七日內另有一件事：「{t}」。如是同一件，按「其實是另一件事？」選它；否則會分開記下。', tellDraftCleared: '暫存草稿已清走。',
    j7Undated: '日期：原文沒有寫明。', j7UndatedHint: '可按「改一改…」定日子；不定也會記下，列在業務路徑日程的「未定日期」，到時不會提醒。', j7OwnerBlank: '負責：紀錄沒有寫明由誰做，會記在你名下。', j7OwnerUnknown: '負責：紀錄寫「{w}」，但聯絡人中認不出是誰，會記在你名下。', j7OwnerHint: '由別人做請按「改一改…」。', j7OwnerWait: '負責：等{w}做', j7FollowUndated: '已記下（未定日期，在業務路徑的日程看到）：{t}',
    u02NextAction: '下一個對外動作', u02NextDate: '日期：{d}', k04RelDate: '日子：原文只寫「{rel}」，上面的日子是 Zero 按 {d}換算的，不是與會者寫明的日子；請核對。', k04RelDateNoBasis: '日子：原文只寫「{rel}」，上面的日子是 Zero 換算的，換算所按的日子未能核對；請核對。', u02NextDateNone: '日期：原文沒有寫明。確認後可在待決事項的「下一個對外動作」按「改期」定日子。', u02Task: '要做的事', u02Actor: '聯絡人', u02Money: '收支', u02Assumption: '假設', u02Milestone: '里程碑', u02Other: '其他',
    u02Progress: '要你決定：已看 {n}／{t} · 必須你決定的 {m} 行未答', u02Next: '下一組 →', u02Confirm: '確認', u02Missing: '請先決定以下各行：{rows}', u02Group: '第 {a}–{b} 行（已看）', u02Modify: '修改', u02Saved: '已自動儲存在這部裝置；換另一部裝置不會帶過去。',
    u02Changed: '以下各行未有寫入，請再選擇：{rows}。其餘各行已按你的選擇處理。', u02ChangedRow: '這一行未有寫入，請再選擇。', u02SaveValue: '使用這個內容', u02Target: '選擇現有事項', u02NoActor: '沒有指定對象', u02Invalid: '請先填寫有效內容。',
    // 0.45.0 U02 第二輪
    u02ServerPending: '這張確認單暫時未能在此確認；你的選擇已儲存在這部裝置。',
    u02Unnamed: '未有名稱的項目', u02PreviousActor: '{name}（上一行新加入）', u02Changes: 'Zero 已按建議處理 · 會改現況（{n} 行）',
    u02Retold: '已重新交給 Zero', u02ExistingPerson: '其實是聯絡人中已有的人？', u02Chosen: '你選擇的', u02Assumed: '日期屬假定', u02DateNeeded: '請先選這件事發生在哪一天。',
    u02Gone: '原有事項已不存在或已取消', u02Now: '現在：{value}', u02ChangedTop: '這張單已確認，只餘下面 {n} 行要再看', u02ReviewLeft: '還有 {n} 行要再看', u02ConfirmOne: '確認這一行', u02ConfirmMany: '確認這 {n} 行', u02SheetInvalid: '有一項資料沒有採用：{reason}',
    u02Finished: '已確認這張確認單：{m} 行照 Zero 建議，{n} 行由你決定。', r320Earlier: '其中 {n} 行在你送出前已由另一次送出的答案處理，這次對這些行的選擇沒有套用；紀錄以較早的答案為準，請在下面已答的內容核對。', u02NoFiles: '交給 Zero 框 · 沒有附件', u02NoChange: '整理中，完成後會在這裏更新。', u02SuppRetry: '補充未能處理，請重新送出。',
    u02AskLead: '按「確認，開始做」之前，Zero 不會開工。', u02PlanLead: '按「確認」之前，業務路徑不會改。這張單只改業務路徑；話中其他要做的事不會由它記下，請用「發生了一件事」另交。', u02DeliveryDate: '交出日期', u02Scope: 'Zero 先問清範圍（{n} 題）· 即時生效或帶風險的題須先作答；其餘未作答而有建議的題，會按 Zero 建議送出', u02Start: '確認，開始做',
    u02Cannot: '另一項改動不能在這張單完成：〈{quote}〉。改里程碑的內容或完成標準，要在「公司概覽」重新擬定；舊的進度及紀錄不會消失。', u02Redraft: '前往公司概覽重新擬定', u02Dropped: '有關聯未能保留，請檢查相關項目。',
    u02New: '新增', u02Founder: '你', u02OtherPerson: '對方', u02OwnerWait: '等對方', u02Active: '進行中', u02Done: '已完成', u02Cancelled: '已取消', u02RowNumber: '第 {n} 行，共 {total} 行',
    // 0.45.0 T3 記下新進展
    t3Log: '記下新進展', t3LogPreset: '關於{n}：',
    // 0.45.0 U01 第四輪
    giveAfterAdhoc: '已選擇「請 Zero 做一件事」：Zero 會先研究再交初稿；只有你才知道的事才會問你。',
    giveAfterOrder: '已選擇「想改計劃」：請寫明業務路徑要怎樣改，不可只放檔案或連結；Zero 會擬好改動放入確認單，其他要做的事請另交。',
    // 0.45.0 A2
    a2NextOne: '答完以上 {n} 題，第 {a} 題會在這裏出現。', a2TotalShort: '共 {n} 題', a2ResumeDone: '歡迎回來。已答 {n} 題，可以按「完成」。', a2GroupOne: '✓ 第 {a} 題（已答）',
    a2LeftHere: '其餘 {n} 題接着在這頁回答。', a2Processing: '已交出，處理中', a2ApplyFailed: '已交出，未能完成處理', a2Money: '款項',
    a2AllRequired: '{n} 題，全部要你答', a2PackLine: '{n} 題，一次答完 · 必須你答 {m} 題', a2RestSuggested: '，其餘可照 Zero 建議',
    a2ClearNeutral: '有新的待決事項會放在這裏。', a2RetryAsked: '已請 Zero 重試', a2Cancelled: '已取消下一個對外動作', a2Restore: '還原',
    // 0.45.0 B2b
    t3ProgressNote: '有新進展，按該行的「記下新進展」；Zero 會整理聯絡人資料，需要你決定的改動會放在確認單。演練與 Zero 推論不計算在內。',
    t3Unavailable: '請先確認公司概覽，才可記下新進展。',
    f01tUnsaved: '尚有未儲存的選擇，確定放棄？', f01tNoMilestones: '目前沒有可選擇的里程碑。', f01tTeamButton: '到團隊頁',
    mnyLifeUnsaved: '尚有未儲存的內容，確定放棄？', mnyEditPayerHint: '改了對方後，這筆不再連到聯絡人中的〈{name}〉。', mnyVoidReasonLabel: '原因：{reason}', mnyEditedDate: '修改日期：{date}', mnyUndoExpenseImpact: '{month}支出會扣減 {amount}。', mnyUndoOneMonth: '這次匯入的 {n} 筆紀錄屬於 {month}，幣別為 {currency}，會全部作廢{impact}。', mnyUndoImpactIncome: '{month}收入會扣減 {amount}', mnyUndoImpactExpense: '{month}支出會扣減 {amount}',
    // 0.45.0 T3b
    t3DraftConflict: '「交給 Zero」框已有關於{previous}的未送出內容，請先送出或取消，再記下{next}的新進展；如這段亦關於{next}，可在框內按 @ 加入。',
    // 0.45.0 A3
    a3NoRequired: '{n} 題，均可自行選擇是否作答', a3FillLine: '{n} 題，Zero 等你答了才再準備；未知道可答「不知道／稍後提供」', a3FillLineStopped: '{n} 題；Zero 已按你的指示暫停，你恢復 Zero 後才按你的答案再準備', a3SheetLine: '確認單 · {n} 項待你決定', a3SheetMust: '確認單 · {n} 項待你決定，其中 {m} 項必須你決定', a3View: '查看', a3Blank: '留空',
    a3SheetCrumb: '確認單', a3Undecided: '未決定', a3ResultTimeout: '已交出，暫時未能讀取處理結果。',
    a3Confirmed: '這張確認單已確認。', a3NextGroup: '答完以上各行後，下一組會在這裏出現。', a3OwnerAbout: '負責：{owner} · 關於：{about}',
    a3DoneAnswers: '已交出 {n} 題：你答 {a} 題。', a3DoneBlank: '已交出 {n} 題：你答 {a} 題，{c} 題留空。', a3DoneSuggested: '已交出 {n} 題：你答 {a} 題，{b} 題照 Zero 建議。',
    // 0.45.0 B3b
    f01tTeamCount: '團隊成員 {n} 位', f01tTeamNote: '團隊成員不在此追蹤進度，分工在團隊頁。',
    mnyUndoOtherCurrencies: '另有 {n} 筆其他貨幣紀錄也會作廢。',
    // 0.45.0 A4
    a4CalmSummary: '照 Zero 建議 · 不用決定（{n} 行） · 只加紀錄，不改現況',
    // 0.45.0 F06
    f06Intro: '舊概覽的內容需要先決定如何處理。舊概覽及之後的進度、工作和紀錄全部保留，不會因重新擬定而消失。', f06Group: '舊概覽有、新概覽沒有寫到的內容',
    f06Safety: '採用 Zero 建議不會歸檔有進度的內容；要歸檔，請在該件自行選擇。',
    f06Wait: '答完以上舊內容後，新的公司概覽題目會在這裏出現。', f06Done: '舊概覽的內容（已答）', f06Edit: '修改', f06NextGroup: '下一組', f06Finish: '完成',
    f06Question: '舊{kind}「{title}」怎樣處理？', f06Same: '舊{kind}「{title}」與新概覽的「{target}」是不是同一個？', f06DoneQuestion: '已完成的里程碑「{title}」怎樣處理？',
    f06Milestone: '里程碑', f06Assumption: '假設', f06Keep: '保留', f06Merge: '併入新概覽', f06Archive: '歸檔',
    f06SameMerge: '是同一個，進度照舊（併入「{target}」）', f06SameKeep: '不是同一個：保留舊里程碑，「{target}」另作新里程碑', f06SameArchive: '不是同一個：歸檔舊里程碑',
    f06KeepMilestone: '保留的里程碑：已完成的排在新路線之前；未完成的排在新路線之後，原本進行中的改為未開始，名下工作不動。', f06KeepAssumption: '保留的假設：與新假設分開追蹤。',
    f06MergeMilestone: '併入的里程碑：舊進度及紀錄轉到新項目之下，包括名下工作、假設及聯絡人的關聯與目標日；新項目沿用較前的狀態，例如舊的已完成，新的即記為已完成；下一個對外動作一併改掛新項目。', f06MergeAssumption: '併入的假設：舊證據及歷史轉到新假設。',
    f06ArchiveMilestone: '歸檔的里程碑：名下工作一併暫停，之後可在業務路徑還原，還原後回復。', f06ArchiveAssumption: '歸檔的假設：之後可在生意大腦底部取回。',
    f06Similar: '新概覽有一個相近的「{target}」。', f06SimilarAssumption: '新概覽有一條相近的假設「{target}」。',
    f06Target: '併入哪一項', f06NoTarget: '新概覽沒有可併入的項目。', f06Recommend: 'Zero 建議', f06Reason: 'Zero 建議的原因：',
    f06Auto: 'Zero 已自動處理 · 不用你決定', f06Matched: '對回新概覽，進度照舊', f06AutoArchive: '確認後直接歸檔（沒有任何進度）',
    f06Confirm: '舊內容的處理結果', f06Count: '保留 {keep} 項、併入 {merge} 項、歸檔 {archive} 項',
    f06Into: '併入「{target}」', f06AutoArchiveLine: '確認後直接歸檔：{title}', f06AutoMatchedLine: '對回新概覽，進度照舊：{title}',
    f06SafeFallback: '「{title}」有進度，建議歸檔已改為保留；如要歸檔，請自行選擇。', f06BadTarget: '「{title}」建議併入的目標無法使用，已改為保留；可返回修改。',
    f06ProgressDone: '已完成', f06ProgressTasks: '名下工作 {n} 項', f06ProgressWatch: '留意數字 {n} 個', f06ProgressTarget: '改過目標日', f06ProgressHistory: '歷史 {n} 筆',
    f06WhyProgress: '有進度，建議保留。', f06WhySameId: '編號相同，相信是同一個，建議併入。', f06WhySameName: '簡稱相同，相信是同一個，建議併入。', f06WhyNoProgress: '沒有進度，建議歸檔。',
    f06Confirmed: '這次重新擬定已確認。', f06StatusActive: '進行中', f06KeepBefore: '排在新路線之前。', f06KeepAfter: '排在新路線之後。',
    f06CardKeepAssumption: '與新假設分開追蹤。', f06CardMergeMilestone: '舊進度及紀錄轉到新項目。', f06CardMergeAssumption: '舊證據及歷史轉到新假設。', f06CardArchiveMilestone: '名下工作暫停，可在業務路徑還原。', f06CardArchiveAssumption: '可在生意大腦底部取回。',
    f06AutoRestore: '之後可在業務路徑取回。', f06RecordsKept: '舊紀錄全部保留，不會刪除。', f06Suggested: '（Zero 建議）', f06RouteKept: '另加保留的里程碑：{items}', f06NoChanges: '其他內容未作修改。', f06ReplyChanged: '已確認，舊內容處理結果見下方',
    // 0.45.0 F04
    amBtn: '更正答案', amTitle: '更正答案', amPrev: '原本的答案：{answer}',
    amWhyType: '這類問題答了就不可再改。', amWhyChain: '這個答案已帶出跟進的問題；如要更正，請在跟進的問題或相關頁面改。',
    amWhyClosed: '這題已收起，不可再改。', amWhyDemo: '示範資料不可更改。',
    amWhyEvent: '這是記錄事件的題，請查看這次輸入。', amEventLink: '查看這次輸入',
    amMissing: '這題目前不能更正。', amUnavailable: '更正答案暫時未能送出。',
    amSame: '答案沒有改變。', amInvalid: '更正的答案不符合這題要求，請檢查後再試。',
    amNotAllowed: '這題目前不能更正。', amStale: '這個答案剛在其他地方改過，請重新載入再看。',
    amPackGone: '這份問題已不在此處，請返回待決事項查看。', amReload: '重新載入',
    amDone: '已更正：由「{old}」改為「{new}」', amAffected: '以下事項其後已有更新，未有改動，請逐項決定。',
    amzEvent: '更正答案：〈{q}〉由「{from}」改為「{to}」',
    amzResults: '本週成果（更正）：{v}',
    amzRevertManual: '「{title}」的原值未有保存，請自行檢查及更正。',
    amzAffectedDetail: '「{title}」其後已有更新或未能確認，請自行檢查。',
    amzLaterUpdate: '「{title}」其後已在看板改過，請自行檢查。',
    amzNextUpdated: '下一個對外動作其後已取消、改期或更新，請自行檢查。',
    amzActorUsed: '已有其他紀錄指向「{title}」，請自行檢查。',
    amzMissing: '「{title}」已不存在，請自行檢查。',
    amChanged: '其後已有更新，未有改動，請在這裏決定', amItemMissing: '這項已不存在，未能更正',
    amUnnamed: '未有名稱的事項', amWaiting: '已收到更正，正在處理。', amUnconfirmed: '已收到答案，尚未確認更正結果。',
    amSubmit: '送出更正', amConfirm: '確認送出', amEdit: '新答案',
    // 0.45.0 C02
    c02MoreFailed: '另有 {n} 件未能處理的輸入。',
    // 0.45.0 V5
    v5AutoHandled: 'Zero 已自動處理 {n} 件', v5AutoView: '查看', v5AutoHide: '收起',
    // 0.45.0 V6
    v6AutoDate: '{year} 年 {month} 月 {day} 日',
    // 0.45.0 R3
    r3Ready: 'Zero 已按新方向重新擬好', r3Hero: 'Zero 已按你的新方向整理好公司概覽，先請你看 {n} 件事',
    r3OldCount: '其中 {n} 件是舊概覽有、新概覽沒有寫到的內容。', r3Batch: '每次顯示 3 件，答完即在下面出下一組；未作答的會按 Zero 建議處理，但已有進度的事項不會歸檔，建議無法套用的會保留。',
    r3Version: '公司概覽 · 第 {n} 版', r3Confirm: '確認新的公司概覽', r3ConfirmNote: '確認前請看一次舊內容怎樣處理。', r3NewOverview: '新的公司概覽',
    // 0.45.0 R4
    r4DecideCount: '要你決定 {n} 行', r4CalmCount: '不用決定 {n} 行', r4MiscCount: '對不上 {n} 句',
    r4Batch: '每次顯示 3 行，答完同一頁出下一組', r4MiscTitle: '對不上的句子（{n} 句）', r4MiscRetell: '會把這句帶入本單的「補充一句或補附件」框；寫下缺少的一點再送出，Zero 會連同原文重新整理這張單。',
    r4ChangedTop: '確認前 Zero 再核對了一次：有 {n} 行的現況已改變，這些行未有寫入。其餘各行已按你的選擇處理。請在下面再看。',
    r4ChangedOne: '確認前 Zero 再核對了一次：有 1 行的現況已改變，這一行未有寫入。其餘各行已按你的選擇處理。請在下面再看那一行。',
    r4SuppLabel: '補充或更正（會連同上面的原文一併交給 Zero）', r4Busy: '已收到你的補充：「{text}」，Zero 正連同原文重新整理這張確認單，整理好會在這裏更新。',
    r4TypeTitle: '改類型', r4TypeHint: '改類型會再請 Zero 按新類型整理一次這張確認單（約 1 分鐘）；已有任何一行確認或不採用後就不能改。', u02TypeBusy: 'Zero 正按「{t}」重新整理這張確認單（約 1 分鐘）；整理好會自動轉到新的一張。', u02TypeUseMenu: '類型要按頁頂「類型　改」更改，確認時不能一併改；請重新載入頁面後再確認。',
    // 0.45.0 R8b
    sheetMiscRelativeDate: '這句用了「下星期三」一類相對日子，但這次沒有填寫發生日期，Zero 未能換算。可補上日期後再交給 Zero。',
    // 0.45.0 R8c（可與 R8b 同一組，緊接 sheetMiscRelativeDate 之後）
    sheetMiscFollowUpBeforeEvent: '這項跟進的日子早於事件發生的日子，Zero 未能確定是否仍要跟進。如仍需要，可補上新日子後再交給 Zero。',
    r4Cannot: '另一項改動不能在這張單完成：「{quote}」。', r4CannotHint: '改里程碑的內容或完成標準，要在「公司概覽」重新擬定；舊的進度及紀錄不會消失。'

  };

  // ── 0.40.0 後台新鍵 ──
  Object.assign(ui, {
    runEnd_asked: '已交你確認', runEnd_checked: '已核對，聯絡人資料沒有缺口',
    pbOwnNone: '目前沒有人接手：{s}', pbOwnPaused: '暫停中', pbOwnLine: '{n}（{r}）：{w}',
    actorAliasRemoved: '移除了別名：{a}（{n}）', f03AliasKeep: '保留這個別名', f03AliasRemoveNote: '移除後，Zero 不會再把這個名字認作這位聯絡人；之前的紀錄不變，可在交給 Zero 時再寫回。', ppl_aliasRemoveItem: '移除別名：{a}', ppl_aliasRemoveBody: '之後 Zero 不會再把「{a}」認作這位聯絡人；之前的紀錄不變。可在交給 Zero 時再寫回。', f03AliasRemove: '移除別名', f03AliasRemoved: '已移除別名', f03TermAliasNote: '常用名稱表的別名要在常用名稱表更正。', f02NoRestoreRecord: '這項沒有可取回的紀錄；要再用，請交給 Zero 時寫明。',
    pbErr_isName: '這是聯絡人的正式名稱，不能當別名移除。', pbErr_fromMerge: '這個名字來自合併的聯絡人，不能在這裏移除；要分開請用「更正」。', pbErr_notAlias: '這個別名已不在這位聯絡人名下。',
    pbErr_notFound: '找不到這個對象。', pbErr_invalid: '這項更正的內容不正確。', pbErr_duplicateName: '聯絡人中已有另一個對象用這個名稱，請改用合併。', pbErr_contactInfo: '聯絡人不記電郵、電話等聯絡方式。',
    pbErr_merged: '這個對象已併入另一個對象。', pbErr_needRole: '改為團隊成員前，請先寫下他的角色。', pbErr_roleTooLong: '角色最多 40 字。', pbErr_roleContact: '角色不能包含電郵或電話號碼。', pbErr_useTeam: '團隊成員請在團隊頁改變狀態。', pbErr_notTeam: '只有團隊成員可以這樣更正。',
    pbErr_self: '不能把對象併入自己。', pbErr_teamMismatch: '團隊成員只能和團隊成員合併。', pbErr_invalidOwner: '這位成員目前不能接手工作。', pbErr_unknownOp: '這項更正不正確。',
    linkBroken: '連結未能開啟',
    reqAwaiting: '請確認 Zero 擬定的內容',
    reqEffectStarted: 'Zero 已按你確認的範圍開始做「{t}」，完成後會請你驗收。',
    reqDroppedSame: '此要求與你先前回答過的問題相同，因此不再重複提問；如需再改，請寫清新做法後再提交。',
    orderOptionUnapplied: '這個選項的路線資料未能通過核對（例如新里程碑與現有里程碑同名，或次序未齊），確認後只會記錄你的選擇，不會改動路線；如仍要修改，請在頁頂「交給 Zero」再說明一次。',
    needOverviewAll: '請先確認公司概覽，才可交給 Zero 一件事。',
    eventAwaitingNone: 'Zero 讀完了，這件事沒有需要你確認的項目。',
    followUpAsk: '{d}要「{a}」，是否加入日程？',
    followUpYes: '加入日程', followUpNo: '不加入',
    followUpJudge: '加入後會出現在你的日程清單，並成為你的一項行動。',
    followUpDebrief: '跟進與{n}的會面',
    followUpDebriefWhy: '你在會後紀錄寫了跟進日期。',
    fxFollowUpBefore: '未排入日程',
    fxMsBefore: '未完成', fxMsAfter: '已完成（{d}）',
    fxNextNone: '未設定',
    sourceUrlUnverified: '原文網址未能核對',
    sourceSearchOnly: '（只經搜尋摘要）',
    debateNoStrengthen: '這場屬舊格式，沒有「今日可做」，不會再出轉強卡；想有今日做得到的一步，請再打一場。',
    linkNotShared: '這份 Google 文件未開放「知道連結的任何人可檢視」，或暫時讀不到。請在 Google 改分享設定，或下載後加入。',
    textSidecarNote: '文字版：{f}（圖片及版面不包括）',
    pdfUnreadNote: '第 {p} 頁未能讀出文字（可能只有圖片），文字版沒有這幾頁的內容；不要推測這幾頁寫了甚麼，其餘各頁照常使用。',
    pdfPagesAsImages: '第 {p} 頁讀不出文字，已轉成圖片附上（{files}）：這幾頁的內容照圖片讀，其餘各頁照文字版。',
    pdfReadOriginal: '附件有 PDF 原檔（{files}）：寫單據號碼、客戶編號、日期、金額屬哪一個欄名之前，先用讀檔工具一次過讀這幾份原檔，按頁面上的位置對照（文字版會把多欄版面的欄名同數值分開排）；讀不到原檔就照文字版做，不要因此列入 `unreadable`；引句仍逐字抄自文字版，`file` 寫原 PDF 檔名。',
    pdfPageLabel: '{f}（第 {p} 頁）',
    fbAttPagesImages: '{f}：第 {p} 頁讀不出文字，已轉成圖片交給 Zero 看',
    fbAttPagesImagesLeft: '{f}：第 {p} 頁已轉成圖片交給 Zero 看；第 {q} 頁超出一次可交的圖片數，未交給 Zero，請分開再交',
    googleNote: '來自 Google 連結：{u}（{d} 讀取）',
    tellNoOverview: '公司概覽尚未確認，未能交給 Zero。請先確認公司概覽。',
    tellDone: '已交給 Zero：{t}。可在 CrewZero 首頁「最近交給 Zero 的事」查看。',
    tellBadDraft: '草稿不符合要求：{why}。',
    tellNoServer: '未能連上 CrewZero，未有交給 Zero。請稍等十秒，再說一次。',
    briefNone: '目前還沒有可供討論的公司資料。請先在 CrewZero 完成「告訴 Zero」。',
    rereadBusy: '這份文件剛剛才重新讀取過，請一分鐘後再試。',
    rereadFailed: '這次未能重新讀取，已保留原本的版本。',
    rereadOk: '已重新讀取，原本的版本仍然保留。'
  });

  // ── 0.40.0 狀態邏輯新鍵 ──
  Object.assign(ui, {
    clearedToZero: '已清除你的修改，恢復 Zero 建議',
    clearedToConfirmed: '已清除你的修改，改回 Zero 已確認的內容',
    interruptedNoApply: '處理中途中斷，Zero 未必已收到你確認的內容'
  });

  // ── 0.40.0 名單新鍵 ──
  Object.assign(ui, {
    peopleMentioned: '提到的對象：{list}', peopleMentionedNew: '{n}（未加入聯絡人）', peopleMentionedIn: '{n}（已在聯絡人）',
    newActorAsk: '這件事提到{who}：加入聯絡人？', newActorJudge: '聯絡人只記名稱、角色和你寫過的接觸，不記聯絡方式。',
    newActorSug: 'Zero 建議類別：{k}', newActorSugNote: '加入後可在聯絡人頁更正類別或名稱。', newActorSimilar: '聯絡人中已有「{n}」，兩個名稱可能是同一個人。',
    peopleSyncKindOther: '改為其他類別…',
    newActorYes: '加入聯絡人（{k}）', newActorNo: '不加入', newActorAlias: '是「{n}」本人，記為別名', newActorOther: '另一個對象，加入聯絡人（{k}）',
    peopleAdded: '已加入聯絡人：{n}（{k}）', peopleAliased: '已記為「{n}」的另一個稱呼', peopleSkipped: '沒有加入聯絡人：{n}',
    contactAsk: '{n}已 {d} 日沒有接觸，下一步是？', contactWhy: '最近一次接觸是 {d}：{t}', contactWhyNone: '{d}加入聯絡人後還沒有接觸',
    contactYes: '一星期內聯絡{n}', contactSnooze: '暫時維持，兩星期後再問', contactClose: '不再接觸', contactTaskTitle: '聯絡{n}',
    contactWhyYes: '選這一項，Zero 會把「聯絡{n}」記入日程，{d}前完成。',
    actorRenamed: '更正聯絡人：「{a}」改為「{b}」', actorKinded: '更正聯絡人：{n}的類別改為{k}', actorMerged: '更正聯絡人：把「{a}」併入「{b}」',
    actorClosed: '更正聯絡人：{n}標為不再接觸', actorReopened: '更正聯絡人：恢復與{n}接觸', actorTeamed: '更正聯絡人：更新團隊成員{n}', taskOwnerChanged: '更正工作負責人：「{t}」改由{n}負責',
    chgOwner: '負責人', chgOwnerMe: '我自己', chgOwnerSaved: '已更改負責人',
    // J3 單元 E：日期已寫好而改負責人一步失敗（重按只送負責人）
    chgDateSavedOwnerFailed: '日期已改好，負責人未改：',
    g6FromTeam: '由團隊成員的分工自動整理，不需另寫。', g6EditTeam: '到團隊頁更正',
    // Zero 整理名單（0.40.1）：讀已確認的公司概覽，建議加入團隊成員、顧問等及更正舊類別；每包最多 3 題
    brainJob_people: 'Zero 整理聯絡人', peopleSyncTitle: 'Zero 整理聯絡人', peopleSyncContext: 'Zero 讀過你確認的公司概覽，以下的人或機構還沒有加入聯絡人，或類別可能不對。每項經你確認後才會記入；聯絡人只記名稱、角色和你寫過的接觸，不記聯絡方式。',
    peopleSyncAfter: '確認的項目即時記入聯絡人；其餘的建議會分批再問', peopleSyncAsk: '公司概覽提到{who}：加入聯絡人？',
    peopleSyncKindAsk: '{n}現時記為「{a}」，類別對嗎？', peopleSyncKindYes: '改為{b}', peopleSyncKindNo: '維持{a}', peopleSyncKindJudge: '改類別不會影響關係進度和已有的紀錄；之後仍可在聯絡人頁更正。',
    peopleSyncRequested: '請 Zero 整理聯絡人', oppScanRequested: '請 Zero 現在掃描商機', oppScanFailed: '商機掃描未能完成', oppScanBusy: '正在掃描商機：Zero 做完才可再按。', oppScanNoWeb: '掃描要上網，但你用的 AI 工具不能上網，找不到最新的政策、資助及市場消息：請到系統頁「AI 工具」檢查設定。', oppScanAlready: '商機掃描上次已完成，結果已存好，沒有需要重做的部分。',
    oppScanNoOverview: '公司概覽未確認：確認後才可掃描商機。', oppScanPaused: '你暫停了 Zero：到系統頁按「恢復 Zero」後再按「現在掃描」。', oppScanAutoStopped: '已自動暫停 Zero（連續兩個工作日沒有你的輸入或現實進展）：到待決事項答「要繼續嗎？」後再按。', oppScanBudget: '今日的 Zero 工作次數已用完：明日再按「現在掃描」。', oppScanNoCert: '這部電腦的 AI 工具未設定好：到系統頁「AI 工具」完成設定後再按。',
    peopleSyncDone: 'Zero 整理聯絡人：擬好 {n} 條確認題，等你確認', peopleSyncNone: 'Zero 整理聯絡人：公司概覽沒有需要補充的人或機構', peopleSyncFailed: 'Zero 未能完成整理聯絡人，請稍後再試',
    peopleSyncNoted: '已記錄你的答案', peopleKindKept: '{n}的類別維持不變', peopleCustomAsked: '已記下你對「{n}」的答覆：「{s}」。聯絡人未有因此改動；Zero 會在下一批再問一次，請在選項中選擇。', peopleCustomClosed: '已記下你對「{n}」的答覆：「{s}」。聯絡人未有因此改動；這一項不會再問，之後的事件再提到「{n}」時，Zero 會再問你。'
  });

  // ── 0.41.0 Zero 團隊分工新鍵（資料約定第 11 節，共 63 句；按題意加鍵須同步該節） ──
  Object.assign(ui, {
    role_optReturn: '退回重做',
    role_optAcceptRedirect: '接受，但我想改方向',
    role_addStationAsk: '加一個里程碑「{s}」？',
    role_addRoleVoid: '因不加里程碑而不成立',
    role_declinedNote: '這個里程碑暫由 Zero 承擔',
    qa_delivered: '{t}交付 · 已另核對',
    qa_unchecked: '{t}交付 · 未另核對',
    qa_programOnly: '{t}交付 · 只經程式核對',
    qa_fixedUnchecked: '{t}交付 · 核對找到的已改正，改正後未再核對',
    qa_partial: '{t}交付 · 核對未完成（部分句子未有判定）',
    qa_flagged: '{t}交付 · 另核對後仍有 {n} 處要留意',
    qa_pending: '另核對中',
    pace_standard: '標準（每日最多 3 件）',
    pace_fast: '加速（每日最多 5 件）',
    pace_sprint: '衝刺（連續做至需要你決定或當日做滿 9 件）',
    pace_estimate: '估計每日 Zero 工作 {a} 至 {b} 次',
    pace_sprintUntil: '衝刺至 {d}',
    pace_sprintEnded: '衝刺已於 {d} 結束，已回到標準',
    pace_sprintResume: '再衝刺',
    pace_sprintPausedBacklog: '衝刺暫停：有 {n} 份產出等你驗收，驗收後自動恢復',
    pace_sprintPausedNoReply: '衝刺暫停：已有兩日沒有收到你的回覆，回覆後自動恢復',
    pace_usage: '今日 Zero 工作 {a}／{b} 次（其中另核對 {n} 次）',
    pace_fuseNote: '每日上限只作保險絲',
    pace_itemCap: '每件工作的時間上限由 AI 工具決定（約 10 至 15 分鐘）',
    pace_deliveriesTitle: '今日 Zero 交付',
    stop_itemsCap: '今日已滿 {n} 件',
    stop_manualExtra: '已按你的要求多做一件',
    stop_nothingToDo: '可以做的工作已做完',
    stop_sameProspect: '同一對象這次只做一件；餘下的工作再按「現在開工」或下次開工才做',
    // J2 根修 R1：同一個對外動作已交過、之後沒有實質回應——不開 AI，收尾寫明在等甚麼（pace-lib freePlan）
    stop_freeWaiting: '同一個對外動作之前已做過，之後未有新回應，這次不重做',
    // 2026-12-04 鏈 1：首頁預告與外殼同一個停閘判斷；同一動作的簡報已交、在等你時，預告照實寫按了不會做新的工作及怎樣解除
    runPreviewFreeWait: '這次不會做新的工作：同一個對外動作 Zero 已做過一次，{w}；答了題、交入新進展或改了下一個對外動作，Zero 才再做',
    freeWait_pack: '在等你回答「{t}」',
    freeWait_next: '在等你：{t}',
    freeWait_any: '在等你的新資料或回應',
    // 2026-12-09：當日已做過一件而沒有其他工作，外殼不會再自行準備（dash-lib freeDoneToday）
    runPreviewFreeDone: '這次不會做新的工作：Zero 每個工作日自行準備一次，今日已做過；你今日的答案及進展，Zero 下一個工作日開工時會按此重新準備',
    // J2 每日工作乙段單元 1：今日一頁跨日連續交不出，收尾照實寫（每日只試一次）
    daily_failDays: '（已連續第 {n} 個工作日交不出；每日只試一次，下一個工作日開工會再試）',
    // 自選工作的工作說明（第三、四、六段）：照實列出之前交過的件；上次的成果放入資料夾
    free_priorItem: '{d}：{t}（已交給創辦人）',
    free_priorBlocked: '{d}：沒有新產出，當時寫明在等：{t}',
    free_prevFile: '上次已交給創辦人的版本（不是被退回）：{t}',
    free_unblockStep: '不要重交第四段列出的內容；只交能解除當時所述阻礙的新東西（例如之前沒有的資料、選項或做法）；沒有新東西就不交產出，在收據寫明在等甚麼。',
    ask_rejectedNote: '（Zero 擬給你的問題格式不合規定，未有放上待決事項。）',
    ask_basisDroppedNote: '（Zero 擬的問題中有 {n} 條未寫明是查過、估算還是只有你知道的事，未有放上待決事項。）',
    stop_waitingFounder: '等候你決定 {n} 題',
    stop_fuse: '今日 Zero 工作次數已達上限，餘下工作明日繼續',
    stop_timeout: '今日時間已到，未完成的一件明日繼續',
    stop_toolFailed: 'AI 工具連續兩次失敗，今日停止',
    stop_rolesPaused: '兩個崗位今日已暫停，今日停止',
    stop_backlog: '有 {n} 份產出等你驗收，衝刺暫停',
    stop_noReply: '兩日沒有收到你的回覆，衝刺暫停',
    stop_expired: '衝刺已到期',
    stop_paceChanged: '你已改回標準，今日餘下工作明日繼續',
    stop_paused: '你已暫停 Zero，今日停止',
    stop_stationMoved: '開工時已不是先準備你選的那一站，沒有開 AI 工具；請到待決事項再選',
    receipt_tooMany: 'Zero 交了 {n} 份，只收兩份',
    brief_fallback: '工作說明未能齊備，已改用通用說明',
    // 以下 4 句為第 4 線在資料約定第 11 節以外加的崗位卡及驗收欄名（待主線核對）
    role_qaResult: '核對結果',
    // 0.41.0 看板：團隊頁、節奏、暫停、交付一覽（第 3 線，主線審閱）
    tm_title: 'Zero 團隊',
    tm_intro: '全部由 Zero 做，不是真人。要緊的產出會再核對一次。',
    tm_pausedWaitDefault: '你的決定',
    tm_empty: '每日工作由 Zero 直接做。',
    tm_changeHint: '想加、拆或合併崗位，可在頁頂「{give}」選「想改計劃」，或在「和 Zero 討論」提出；Zero 會擬好給你確認。',
    pace_title: '每日做多少件',
    pace_fuseOf: '每日上限 {n} 次',
    pace_sprintTo: '衝刺到',
    pace_sprintToHelp: '最長兩星期；到期後自動回到標準。',
    pace_note: '每件工作都經程式核對；會對外或帶金額、日期的產出再另核對一次。遇到要你決定的題目，只停受它影響的工作，其餘照做。',
    pace_saved: '已儲存，Zero 下次開工前生效。',
    pace_usageTitle: '今日用量',
    pace_timeLabel: '今日用時',
    pace_minutes: '{n} 分鐘',
    pace_costLabel: '費用',
    pace_cost: '約 US${n}（只顯示 Claude Code 回報的金額）', pace_costNone: '未能取得', undeliveredReason: '這份檔未能交給現用的 AI 工具', undeliveredSum: '另有檔案未能交給現用的 AI 工具，Zero 這次沒有看過：{files}。',
    pace_fuseLabel: '每日上限',
    pace_fuseAll: '標準 {a} 次、加速 {b} 次、衝刺 {c} 次，作為防止失控的保險絲；用盡後餘下工作明日繼續',
    zero_pause: '暫停 Zero',
    zero_resume: '恢復 Zero',
    zero_pauseHelp: '暫停後，Zero 做完手上這一件就停手，不再開始新的工作。',
    zero_pausedNote: 'Zero 已暫停，恢復後才會繼續開工。',
    zero_paused: '已暫停 Zero',
    zero_resumed: '已恢復 Zero',
    qa_pendingLine: '{t}交付 · 另核對中',
    dv_recentTitle: 'Zero 近期交付',
    dv_doneN: '今日做了 {n} 件（上限 {m} 件）',
    dv_stopLabel: '停止原因：{r}',
    dv_decideTitle: '要你決定',
    dv_decideN: '{n} 題',
    dv_decideMore: '還有 {n} 題，在待決事項逐批作答',
    dv_answer: '作答', dv_openWork: '看成果',
    dc_eyebrow: '今日一頁 · 下一個對外動作', dc_tag: '今日一頁',
    dc_nowNew: '現在：今日新交', dc_todoL: '今日做甚麼：', dc_askN: '要你答 {n} 題', dc_btnAskN: '作答（{n} 題）', dc_btnOpen: '看今日一頁',
    dc_nowAsk: '現在：在等你答題（今日 Zero 不開 AI 工具）', dc_nowWait: '現在：在等你做完交回（今日 Zero 不開 AI 工具）',
    dc_nowAskOther: '現在：在等你答題（Zero 會先做其他可做的工作）', dc_nowWaitOther: '現在：在等你做完交回（Zero 會先做其他可做的工作）',
    dc_nextL: '下一步做甚麼：', dc_lastDay: '上次交出：{d}', dc_waitNote: '等候期間日子過了，Zero 不會自己重新準備。', dc_btnSubmit: '交入結果',
    dc_nowRedoAnswered: '現在：你之後有回應，Zero 會按你的回應重新準備', dc_nowRedoRule: '現在：Zero 的做法更新了，會按新做法重新準備',
    dc_whenNextDay: '最快下一個工作日。', dc_whenOtherFirst: '先做其他可做的工作，之後才重新準備。', dc_whenNextRun: '下次開工（或按「現在開工」）。',
    dc_btnPrev: '看上一份今日一頁', dc_nowFail: '現在：今日未能準備，整份不交', dc_failWhy: '原因：{t}', dc_failDays: '已連續第 {n} 個工作日交不出',
    dv_outputsTitle: '今日產出',
    dv_outputsN: '{n} 件',
    dv_standing: '不屬任何里程碑（恆常）',
    dv_internal: '內部準備',
    dv_waitAccept: '等你驗收',
    dv_tagProofread: '已另核對',
    dv_tagNotes: '要留意',
    dv_tagUnchecked: '未另核對',
    dv_tagProgram: '程式核對',
    dv_programLong: '只經程式核對（金額、日期有沒有出處）',
    dv_tagPending: '另核對中',
    dv_tagFixed: '已改正，未再核對',
    dv_fixedLong: '核對找到的已改正；改正後未再核對',
    dv_tagPartial: '核對未完成',
    dv_partialLong: '核對未完成：部分句子未有判定',
    dv_notesLong: '另核對後仍有 {n} 處要留意',
    dv_deliveredAt: '{d}交付',
    dv_forStation: '為里程碑「{s}」',
    dv_pausedRoles: '沒有做的：{t}今日已暫停（{w}）；其餘崗位照做。',
    dv_issueFix: '建議：{f}',
    dv_empty: 'Zero 還沒有交付過工作。',
    // 0.41.0 外殼：擬崗位、崗位題、回饋句、操作事件、停止原因、校對讀不到（第 1 線，主線審閱）
    brainJob_roles: 'Zero 擬崗位',
    role_confirmContext: 'Zero 讀過你確認的公司概覽，擬了以下崗位。每個崗位負責路線上的幾個里程碑；確認後，崗位先做一件啟用任務給你驗收，驗收通過才正式接手。',
    role_addStationYes: '加這個里程碑',
    role_addStationNo: '不加這個里程碑',
    founderZeroResumed: '已恢復 Zero 工作',
    founderRolePaused: '暫停崗位「{t}」',
    founderRoleResumed: '恢復崗位「{t}」',
    founderRolesRequested: '請 Zero 重新擬崗位',
    founderPaceChanged: '經營節奏改為{p}',
    stop_briefFailed: '工作說明連續兩件未能齊備，今日停止',
    qa_unreadable: '校對結果未能讀取，已當作發回',
    qa_unreadableWhere: '全文',
    qa_unreadableWhat: '校對結果無法讀取，需要重新逐條核對事實與依據',
    qa_unreadableFix: '逐條核對依據，改正後重新交出',
    // 0.41.1：加里程碑或加崗位時路線已變，卡放回待問
    // 0.43.0：業績報告、收據確認及延伸功能
    mnyTab: '業績報告',
    mnyIncome: '本月收入', mnyExpense: '本月支出', mnyNet: '本月淨額',
    mnyPayers: '付款客戶', mnyRepeat: '回頭客', mnyAvg: '每位客戶平均收入',
    mnyVsLastAmounts: '上月 {prev}',
    mnyNone: '未有紀錄', mnyPayerUnnamed: '未註明',
    mnyNoneHint: '記下第一筆收入或支出，這裏便會顯示本月業績。',
    mnyAdd: '記一筆', mnyImport: '匯入紀錄', mnyGiveReceipt: '把收據交給 Zero',
    mnyWaiting: '另有 {n} 筆等你確認',
    mnyUnattributed: '有 {n} 筆收入未註明客戶',
    mnyFunding: '資金注入（不計入收入）',
    mnyOtherCur: '{cur} 收入 {income}、支出 {expense}，未計入以上數字',
    mnyTrend: '最近六個月', mnyCustomers: '客戶', mnyCategories: '支出類別', mnyPlanVsActual: '計劃與實際', mnyRecords: '紀錄', mnyTodo: '待處理', mnyUnreadable: '業績紀錄暫時讀不到：之後記下的收支未能入帳，恢復後會自動補入；其他操作已照常記下。',
    mnyIncomplete: '業績紀錄暫時讀不到，以上數字只計已讀到的紀錄，並不完整。',
    mnyNoEvidence: '未有證據', mnyAddEvidence: '補上證據',
    mnyVoid: '作廢', mnyVoided: '已作廢', mnyVoidReason: '作廢原因',
    mnyUnlisted: '收入最高而未加入聯絡人的客戶', mnyAddToList: '加入聯絡人',
    mnyPaidTimes: '已付款 {n} 次，合共 {total}',
    mnyEvidenceToAdvance: '補上證據後推進',
    mnyDirIn: '收入', mnyDirOut: '支出',
    mnyFieldAmount: '金額', mnyFieldCurrency: '幣別', mnyFieldDate: '日期', mnyFieldWho: '對方', mnyFieldCategory: '類別', mnyFieldWhat: '內容', mnyFieldFiles: '附件', mnyFilesOver: '每筆最多附 {n} 個檔案；以下不會附上：{names}', mnyMoreFields: '更多資料',
    mnyRecord: '入帳', mnyAddAndList: '加入聯絡人並入帳', mnyNameOnly: '只記名稱',
    mnyConfirm: '確認入帳', mnyConfirmEdit: '修改後入帳', mnyReject: '不入帳',
    mnyImportMap: '欄位對應', mnyImportKind: '這是甚麼紀錄',
    mnyImportSummary: '共 {n} 筆：收入 {incount} 筆合共 {insum}，支出 {outcount} 筆合共 {outsum}，日期由 {from} 至 {to}',
    mnyImportAll: '全部入帳', mnyImportReview: '逐筆檢查', mnyImportCancel: '取消匯入', mnyImportUndo: '撤銷這次匯入',
    mnyImportSeen: '已匯入過 {n} 筆', mnyImportDup: '可能重複', mnyImportIncomplete: '資料不全',
    mnyGoalSet: '設定目標數字', mnyGoalProgress: '目標進度',
    mnyGoalMetricIncome: '累計收入', mnyGoalMetricNet: '累計淨額', mnyGoalMetricPayers: '付款客戶',
    mnyCat_sales: '銷售收入', mnyCat_service: '服務收入', mnyCat_deposit: '訂金', mnyCat_grant: '資助', mnyCat_funding: '資金注入', mnyCat_otherIn: '其他收入',
    mnyCat_goods: '貨品及物料', mnyCat_people: '人手', mnyCat_rent: '租金', mnyCat_marketing: '宣傳', mnyCat_tools: '工具及軟件', mnyCat_shipping: '運送', mnyCat_professional: '專業服務', mnyCat_otherOut: '其他支出',
    mnyDemo: '示範只作展示，不會入帳。',
    mnyVsSamePeriod: '比上月同期 {diff}（{pct}）',
    mnyVsSamePeriodAmounts: '上月同期 {prev}',
    mnyRunway: '現金可撐多久',
    mnyRunwayMonths: '約 {n} 個月', mnyRunwayLong: '三年以上', mnyRunwayShort: '不足一個月',
    mnyRunwayOtherCurNote: '另有 {cur} 收支未計入',
    mnyRunwayBasis: '現金結餘 {balance}（截至 {date}）· 近 {k} 個月平均每月淨支出 {burn}',
    mnyRunwayBalanced: '收支已平衡', mnyRunwayBalancedBasis: '近 {k} 個月平均每月淨額 {avg}，現金結餘 {balance}（截至 {date}）',
    mnyRunwayNoHistory: '有一個完整月份的紀錄後便會計算可撐多久',
    mnyRunwayOtherCur: '現金結餘以 {cur} 輸入，請改為 {main}',
    mnyRunwayUnsetHint: '輸入現金結餘，便可按近三個月的收支估計現金可撐多久。',
    mnyRunwayStale: '結餘已超過一個月未更新',
    mnyBalance: '現金結餘', mnyBalanceAmount: '結餘金額', mnyBalanceAsOf: '截至日期',
    mnyBalanceSet: '設定現金結餘', mnyBalanceUpdate: '更新現金結餘',
    mnyBalanceHint: '輸入公司銀行帳戶及現金合共的結餘。CrewZero 不連接銀行帳戶，只按你輸入的數字計算。',
    mnyBalanceConfirm: '確認', mnyBalanceCancel: '取消',
    mnyOverviewRunway: '現金約可撐 {n} 個月', mnyOverviewBalanced: '收支已平衡', mnyOverviewStale: '要更新',
    mnySaved: '已記下。',
    // 0.45.0 C05F05 收支
    mnyErrHasRefunds: '這筆收入有退款，請先作廢退款。',
    mnyErrSuperseded: '這筆已被修改後的紀錄取代；要改回這一筆，請先作廢修改後的那一筆，再在這一筆按「取消作廢」。',
    mnyErrUndoneImport: '這筆屬已撤銷的匯入；如要恢復，要重新匯入同一個檔案。',
    mnyErrOverRefund: '退款合計會超過原本的收入。',
    mnyErrIncomeVoid: '這筆退款對應的收入已作廢。',
    mnyErrRefundNotEditable: '退款紀錄不可修改；如有錯，請作廢後再記。',
    mnyErrRuleBroken: '這個操作會令收支紀錄前後不一致，未有執行。請重新整理後再試。',
    mnyHandle: '處理 ▾', mnyEdit: '修改', mnyRefundAction: '記退款', mnyFullRefund: '已全數退款',
    mnySourceShop: '網店訂單', mnySourcePayment: '收款平台', mnySourceBank: '銀行月結單', mnySourceOther: '其他',
    mnyEditHistory: '已修改 · 看修改紀錄', mnyOldRetained: '原本那筆紀錄保留，不計入業績。',
    mnyReplaced: '已被修改後的紀錄取代', mnyVoidRefundBlocked: '有退款，請先作廢退款',
    mnyOriginal: '原本的紀錄', mnyRefundOriginal: '退款對應的收入', mnyEditReason: '修改原因（可選）',
    mnyReasonOptional: '原因（可選）', mnyEditHint: '儲存後，新的紀錄會取代原本那一筆；原本那一筆保留，可在「看修改紀錄」查看，不會計入業績。',
    mnySaveEdit: '儲存修改', mnyRefundAmount: '退款金額', mnyRefundDate: '退款日期',
    mnyRefundHint: '原本那筆收入保留不變；退款另記一筆，與原本的收入連在一起，本月收入會扣減退款金額。只退部分，可改金額。',
    mnyVoidDone: '已作廢「{who} · {what} {amount}」。',
    mnyUndoTitle: '撤銷 {date}的匯入？', mnyUndoImpact: '這次匯入的 {n} 筆紀錄會全部作廢。',
    mnyUndoMonthImpact: '{month}收入會扣減 {amount}。',
    mnyUndoRetry: '撤銷已記下，請再按一次以完成。',
    mnyUndoNoRestore: '撤銷後不能一按還原；如要恢復，要重新匯入同一個檔案。',
    mnyUndoReimport: '重新匯入同一個檔案時，會按檔案原本的內容入帳，之前的修改不會保留。',
    mnyUndoRefundBlock: '這次匯入有 {n} 筆已記退款，請先作廢這些退款，才可撤銷。',
    mnyBack: '返回', mnyBatchBanner: '有一批匯入未確認：{date}匯入的{source}紀錄，共 {n} 筆，收入合共 {amount}。確認前不會計入業績。',
    mnyBatchContinue: '繼續檢查', mnyBatchCancel: '取消這批匯入', mnyBatchCancelTitle: '取消 {date}這批未確認的匯入？',
    mnyBatchCancelHint: '這批 {n} 筆紀錄從未計入業績，取消後會全部捨棄，業績不受影響。',
    mnyDiscardTitle: '放棄這筆未儲存的紀錄？', mnyDiscardHint: '已填寫的內容在放棄後不會保留。',
    mnyKeepFilling: '繼續填寫', mnyDiscard: '放棄', mnyChangedField: '{field} {before} → {after}',
    mnyErrInvalid: '資料不符合格式，請檢查後再試。',
    mnyErrFields: '請檢查「{fields}」後再試。',
    mnyErrContactBoth: '「對方」已選了現有聯絡人，不可同時「加入聯絡人」：請只選其中一樣。',
    mnyErrContactGone: '所選的聯絡人已不在名單，請重新選擇「對方」。',
    mnyErrNotFound: '找不到這筆紀錄，請重新載入。',
    mnyErrNotConfirmed: '這筆紀錄已作廢或尚未確認，不能再作廢。',
    mnyErrNotVoid: '這筆紀錄沒有作廢，不用取消作廢。',
    mnyErrEncoding: '認不出這個檔的編碼，請另存為 UTF-8 再試。',
    mnyErrTooBig: '檔案太大，上限 2 MB、2,000 行。',
    mnyErrImportRecord: '匯入資料有未完成項目，請先修正後再確認。',
    mnyErrCsv: '未能讀取這個檔的格式，請確認是 CSV 檔後再試。',
    mnyFieldPayer: '對方名稱',
    mnyFieldListedCounterpart: '聯絡人中的對方',
    mnyGoalMetric: '目標種類',
    mnyGoalValue: '目標數字',
    mnyFieldOrderNo: '訂單編號',
    mnyFieldStatus: '狀態',
    mnyFieldFee: '手續費',
    mnyImportSkip: '略過',
    mnyImportNoNew: '這個檔的紀錄之前已全部匯入。',
    mnyVoidReasonRequired: '請填寫作廢原因。',
    mnyAmountInvalid: '修改後的金額格式不正確，請重新輸入。',
    mnyReceiptAnswered: '這題已經答過，以先送出的答案為準。',
    mnyPackChanged: '這份問題已經更改，請重新開啟頁面再作答。',
    mnyReceiptEyebrow: '確認入帳 · 第 {n} 題，共 {total} 題',
    mnyReceiptImageNote: '這張是圖片，請對照原圖核對金額。',
    mnyReceiptFrom: '你在「交給 Zero」交來這份文件，Zero 讀出以下資料。',
    mnyNotRecordedMissing: '款項未能入帳：收據文字未寫明{f}。請在頁頂「交給 Zero」再交寫齊四樣（金額連貨幣，例如 HK$300）的收據文字或附上收據檔，或在業績報告頁按「記一筆」自行輸入。',
    mnyNotRecorded: 'Zero 讀到的款項未能記入業績報告。貼上的收據文字要寫明金額、日期、對方、付款方式四樣，Zero 才會準備入帳；可以在頁頂「交給 Zero」再交一次寫齊四樣的收據文字或附上收據檔，或在業績報告頁按「記一筆」自行輸入。',
    mnyTextMissing: '貼上的文字沒有寫明：{f}。收據文字要齊金額、日期、對方、付款方式四樣（金額連貨幣，例如 HK$300），Zero 才會準備入帳。可以在頁頂「交給 Zero」再交一次寫齊四樣的收據文字或附上收據檔；或按下面「打開業績報告」，用「記一筆」自行輸入。',
    mnyFieldamount: '金額', mnyFielddate: '日期', mnyFieldpayer: '對方', mnyFieldmethod: '付款方式',
    mnyNoAttachment: '沒有附件（只憑貼上的文字）',
    mnyDupLead: '可能重複入帳，以下紀錄與這一筆相近：',
    mnyDupWhyNumber: '單據號碼相同（{no}）',
    mnyDupWhyPayer: '對方及金額相同，日期相近',
    mnyDupWhyAmount: '金額相同，日期相近',
    mnyDupWhereLedger: '已入帳',
    mnyDupWhereWaiting: '等你確認',
    mnyDupReceiptHint: '如屬同一筆，請按「不入帳」；不是的話，照常確認。',
    mnyDupQuickHint: '如屬同一筆，請按「取消」；不是的話，按「仍要入帳」。',
    mnyDupForce: '仍要入帳',
    mnyPayerUnknown: '未註明對方',
    mnyPayerNote: '對方未能從單據讀出',
    mnyRefundTag: '退款',
    mnyFieldDir: '種類', mnyFieldSource: '出處',
    mnyEditedRow: '修改後入帳：{parts}',
    mnyReceiptDone: '已入帳 {amount}', mnyReceiptSkipped: '不入帳', mnyListed: '聯絡人',
    mnyReceiptOpen: '開啟',
    extTab: '延伸功能',
    extIntro: '為你的生意加上專用的功能，例如每張訂單的生產進度。資料存在你的項目資料夾，CrewZero 更新時不會改動。',
    extTemplates: '從範本開始', extTplOrders: '訂單生產進度', extTplBookings: '預約與出席', extTplStock: '存貨',
    extAsk: '寫一句你想要甚麼', extAskPlaceholder: '例如：記錄每位學生的上課出席及剩餘堂數', extAskSend: '請 Zero 起草', extAddNew: '從範本或一句話新增',
    extAdvanced: '進階：請以你使用的 AI 工具，依照「加延伸功能」說明另建獨立頁面。',
    extDrafting: 'Zero 正在起草', extDraftingHint: '約需一分鐘，你可以先離開，完成後會在這裏出現。',
    extDraftFailed: '未能完成起草：{reason}', extRetry: '重試', extUseTemplate: '改用範本',
    extPreview: '預覽', extFieldsPanel: '欄位及工序',
    extEnable: '啟用', extRevise: '說一句修改', extCancel: '取消', extApply: '套用修改',
    extRename: '改名', extShow: '顯示', extHide: '隱藏', extDragHint: '拖動把手可改次序',
    extViewBoard: '看板', extViewList: '清單', extViewForm: '新增表單',
    extNew: '新增', extMore: '更多資料', extSave: '儲存', extNext: '下一步：{stage}', extNowStage: '現在：{stage}',
    extMovedUndo: '已移到「{stage}」', extUndo: '復原',
    extStale: '資料已更新，已重新載入。', extOverdue: '已過期', extDueSoon: '七日內到期',
    extShowMore: '顯示更多', extArchiveDone: '封存全部已完成', extArchived: '已封存', extRestore: '取回',
    extUnsorted: '未分類',
    extHandoff: '交給 Zero', extHanded: '已交給 Zero', extHandoffHint: 'Zero 會先整理；需要你決定的改動，會放在確認單請你確認。',
    extHandoffNeedsOverview: '公司概覽確認後才可交給 Zero。',
    extNewPending: '新延伸功能，待你啟用',
    extEnabled: '已啟用', extDisabled: '已停用', extDisable: '停用', extEnableAgain: '再啟用', extModify: '修改這個功能',
    extOpenPage: '打開', extOpenOnComputer: '請在電腦打開',
    extUpdatedAt: '設定於 {when} 更新',
    extBadFormat: '這個延伸功能的資料格式不符：{reason}',
    extStageHasCards: '這個工序仍有 {n} 張卡，請先移到其他工序。',
    extMoreExt: '另有 {n} 個延伸功能',
    extDemo: '示範只作展示，重新載入後會還原。',
    extNoAi: '先設定 AI 工具，才可請 Zero 起草；範本可以直接使用。',
    extAllStages: '全部工序',
    extDraftStepRead: '讀你的要求',
    extDraftStepBuild: '起草欄位、工序及摘要數字',
    extDraftStepCheck: '核對格式',
    extDraftStepPreview: '準備預覽',
    extFields: '欄位',
    extStages: '工序（{n} 個）',
    extName: '功能名稱',
    extRequired: '必填',
    extRevisePlaceholder: '例如：加一欄「負責同事」',
    extMoveOther: '移到其他工序',
    extEdit: '修改資料',
    extAllExtensions: '全部延伸功能',
    extDraftCheckFailed: 'Zero 交回的設定未能通過檢查，請再試或改用範本。',
    extApplyCheckFailed: '這次修改未能套用：仍有卡的工序不能刪除，欄位只可隱藏不可刪除。請調整後再套用。',
    extRowsFormatProblem: '有 {n} 項資料格式不符，已照原文顯示',
    extFeatureFormatProblem: '這個延伸功能的資料格式不符，請檢查設定後再試。',
    extErrInvalid: '設定不符合格式：{reason}',
    extErrNotFound: '找不到這個延伸功能，請重新載入。',
    extErrLimit: '已到上限：{reason}',
    extSaved: '已儲存。',
    reqExtDraft: 'Zero 起草延伸功能'
    // 0.45.0 C03 系統頁
    , c03AutoStopLink: '前往「要繼續嗎？」'
    , c03PauseHelp: 'Zero 做完手上這一件就停手；按「恢復 Zero」才再開工，自動開工的時間設定保留。'
    , c03ScheduleStopHelp: '電腦不再按時啟動 Zero；之後可以再開啟。'
    // 0.45.0 B2a
    , b2TargetChange: '改目標日', b2AssumptionsCount: '假設 {n} 條', b2All: '全部查看', b2Remaining: '其餘 {n} 條', b2GradeQuestion: '「{name}」現在到了哪一步？'
    , b2ArchivedByYou: '{date}你歸檔', b2ArchiveFounder: '{date}你停做', b2ArchiveOverview: '{date}重新擬定公司概覽時歸檔', b2ArchiveUnknown: '{date}已停做', b2ArchiveCount: '名下 {n} 項工作已暫停'
    , b2WorkCount: '名下工作 {n} 項（{names}）', b2Submitted: '已送出，稍後會更新', b2TimelineRecorded: '已記入時間線。', b2MilestoneUndone: '「{name}」回到進行中，名下工作照舊；已記入時間線。', b2TaskMilestone: '里程碑「{name}」', b2InvalidDate: '請選擇今天或以後的日期。'
    // 0.45.0 B3a
    , b3TargetSet: '目標日已定為 {date}', b3GradeSet: '已改為「{grade}」', b3GradePrevious: '原本是「{grade}」。', b3TaskDateSet: '日期已改為 {date}'
    // 0.45.0 B4
    , b4WorkMore: '……等', b4CurrencyUnknown: '未指定'
    // 0.45.0 N1
    , wnTitle: '接下來？', wnAskDone: '業務路徑已經走完。現在沒有下一個里程碑，Zero 只會做日常營運的工作。'
    , wnAskDue: '目前目標「{goal}」今日到期。{total} 個里程碑完成了 {done} 個：'
    , wnAskOverdue: '目前目標「{goal}」已於 {date}到期。{total} 個里程碑完成了 {done} 個：'
    , wnPlan: '請 Zero 建議下一批里程碑', wnPlanNote: 'Zero 按現有紀錄擬好下一批里程碑，放入確認單；你確認後才加入業務路徑。'
    , wnPlanNoteDue: 'Zero 會連同未完成的「{names}」一併考慮，擬好放入確認單。'
    , wnOps: '維持現況，只做日常營運', wnOpsNote: '記入時間線；到你加入新的里程碑或目前目標到期之前，不會再問。'
    , wnOpsNoteDue: '未完成的里程碑照舊保留；到你加入新的里程碑或下一個目標到期之前，不會再問。'
    , wnLater: '稍後再說', wnLaterNote: '暫緩 7 天後再問。'
    , wnPlanSent: '已交給 Zero。Zero 正按現有紀錄擬下一批里程碑，整理好會放在「待決事項」的確認單；你確認後才會加入業務路徑。'
    , wnDoneEyebrow: '業務路徑 · {n} 個里程碑全部完成', wnDueEyebrow: '目前目標 · {date}到期', wnConfirm: '確定'
    , wnGoalHint: '想改目標本身，可在「業務路徑」改目標日，或「交給 Zero」寫明想改計劃。'
    , wnOpsSent: '已選擇維持現況，只做日常營運。', wnLaterSent: '已選擇稍後再說。'
    // 0.45.0 B5
    , wnPlanRequest: '請按現有紀錄建議下一批里程碑。'
    , wnEventPlan: '接下來：已請 Zero 建議下一批里程碑', wnEventOps: '接下來：維持現況，只做日常營運', wnEventLater: '接下來：稍後再說'
    // 0.45.0 F01b
    , f01bAdd: '加入聯絡人，類別：', f01bKeep: '對，保持「{kind}」', f01bRole: '角色（必填，最多 40 字）', f01bTeamType: '成員類別：'
    , f01bRoleInvalid: '請填寫 1 至 40 字的角色。', f01bTypeInvalid: '請選擇成員類別。'
    // 0.45.0 A6
    , roleTooLong: '角色最多 40 字，請縮短後再提交。', a6UnknownSubmit: '未能確認是否已送出，請重新載入查看。', a6AmFailed: '更正處理未完成，請重新處理。', a6SuppWaiting: '補充資料正等候處理。', a6SuppCancel: '取消補充', a6SuppLong: 'Zero 仍在處理這次補充（排隊或整理中），中途不能停下；處理完成或出錯停止後，原單才可確認，待決事項會自動更新。你可以先離開本頁。', a6RoleContact: '角色不能包含電話或電郵。'
    // 0.45.0 B6
    , f02Restored: '已還原更正'
    // 乙2 單元 9 第⑤項：校對頁每站的路線（線、等哪站、任一、期數、每月日）；拖動排序只改舊順序；合併卡寫明等被併站的站改等誰
    , u9Line: '線：{line}', u9MainLine: '主線', u9WaitNone: '不用等其他站，確認後即開始', u9WaitOne: '等{list}完成', u9WaitOn: '等{list}', u9WaitAll: '（全部完成才開始）', u9WaitAny: '（任一完成即開始）'
    , u9Periods: '{s}做滿 {n} 期', u9OrderFirst: '照排序：這條線的第一站，確認後即開始', u9OrderAfter: '照排序：等同一條線前面的{list}完成'
    , u9Repeat: '每月 {d} 日重複，第一期是目標日期', u9RepeatNoFirst: '每月 {d} 日重複；未有第一期日子，請先填目標日期'
    , u9OrderOnly: '拖動排序只改舊順序：寫着「照排序」的站，按同一條線的先後逐站開始；已寫明要等哪站的站不受排序影響；每月重複的站不擋同一條線的後站。'
    , u9LinesSum: '{n} 條線：{list}'
    , u9Waited: '{list}現在要等這站。', u9WaitedMerge: '選併入，會改為等「{target}」。', u9WaitedArchive: '選歸檔，這站會暫時留下，先後待你到業務路徑定。'
    , u9WaitedAfterMerge: '（{list}改為等「{target}」）', u9WaitedAfterArchive: '（{list}仍要等它：這站暫時留下，先後待你到業務路徑定）'
    // 單元 9 跟進：收起時按線分開；路線被拿走的警告（須與 company-page-check.mjs ROUTE_FALLBACK_NOTE 逐字相同，unit9-p-test 核對）；自動歸檔而有站等它的站
    , u9CrossWait: '等另一條線的{list}', u9KeptRow: '保留的舊里程碑'
    , u9RouteDropped: 'Zero 寫的路線（屬哪條線、要等哪幾站、每月重複）未能採用，已照一條線排；確認後可到業務路徑改。'
    , u9HeldTitle: '先後待你定（暫時留下）', u9HeldWhy: '{list}要等它', u9HeldLine: '「{title}」先後待你定（暫時留下）：{list}要等它，確認後到業務路徑定先後。'
    // 修補單元 9 審閱：停做連新先後的還原（嚴重 1）；改先後及停做預覽寫期數（細節 6）；「先後待你定」已沒有站等它（細節 5）；頁頂卡已有未處理的想改計劃（細節 8）
    , rtStopUndo: '還原停做及先後', rtStopKeep: '進度及紀錄保留；只改上面列出的站要等哪站。之後在下面「已停做的里程碑」按「還原停做及先後」，這站及上面的先後會一併改回（其後你再改過的先後保留）。'
    , rtSayDone: '{name}完成', rtSayPeriods: '{name}做滿 {n} 期', rtWaitOneP: '等{names}才開', rtWaitAllP: '等{names}，全部做到才開', rtWaitAnyP: '等{names}，任一做到即開'
    , rtHoldFree: '重交公司概覽時沒有保留這站；現在已沒有站等它。如不再做，可按「停做這個里程碑」。'
    , rtCardPending: '已有一件「想改計劃」交了給 Zero，未處理完；擬好後會放入待決事項，等你確認。'
    // 乙2 單元 5：改先後（F14）及停做連新先後（F05）
    , routeOrderSaved: '已改先後', routeOrderFailed: '未改先後：{r}', routeOrderRestored: '已還原改先後', routeOrderRestoreFailed: '未能還原改先後：{r}', routeOrderKept: '其後改過的先後已保留，沒有還原。', routeStopNeedOrder: '未停做，請先到業務路徑確認新的先後'
    // 乙2 單元 6：重交概覽留下有站等它的站（F05）；每月一期（F15）
    , orderHoldEv: '重交概覽未停做「{s}」：「{w}」要等它，先後待你定（到業務路徑改先後時一併停做）'
    , periodName: '{y} 年 {m} 月一期（原定 {m} 月 {d} 日）', periodDoneEv: '已記「{s}」{p}，共 {n} 期', periodProofEv: '「{s}」{p}早已記下，今次只作補證明'
    , sheetMiscPeriodNoFirst: '這站每月重複，但未有首期日子：請先在業務路徑定首期日，才可記一期。', periodPick: '請選這件事屬於哪一期'
    , sheetMiscPeriodOnce: '同一件事只確認這站一期，這一行不另記。', sheetMiscPeriodNone: '這站各期都已記下，這一行不另記。'
    // 乙2 單元 7：撤回一期只自動撤最近一期；其餘留給創辦人，逐種寫明理由
    // 審閱丙 7：看板不設撤回個別一期，句子只寫創辦人實際可做的事（業務路徑改先後、這站改目標日）
    , f03PeriodEarlier: '「{m}」{p}不是最近一期，系統只會自動撤回最近一期；這期照計。看板不設撤回個別一期；如這期令後面的站開始了而你不想，可到業務路徑改先後。'
    , f03PeriodProof: '「{m}」{p}早已由另一件事記下，這件只作補證明；期數及日子都不變，不用另作處理。'
    , f03PeriodOtherProof: '「{m}」{p}另有其他事作證明，撤回這件不一定要撤回這期；這期照計。看板不設撤回個別一期；如要改後面的站，可到業務路徑改先後。'
    , f03PeriodRedated: '記下「{m}」{p}之後，下一期的日子被改過；這期照計、日子不變。看板不設撤回個別一期；如下一期日子不對，可在這站改目標日；如要改後面的站，可到業務路徑改先後。'
    // 審閱丙 14：改類型遇到這件事記下的一期，照舊不改類型，寫明原因及做法
    , f03PeriodType: '「{m}」{p}由這件事記下，改類型會影響這期，所以未改類型。如要改，可先撤回這件事（系統會按撤回規則處理這期），再按正確類型重新交入。'
    // 乙2 單元 7 跟進：一次性的站做完而每月重複的站照常進行、純重複路線目標到期，「接下來？」照實寫；交 Zero 的未完成站清單照列每月重複的站
    , wnAskDoneRepeat: '一次性的里程碑已全部完成；每月重複的「{names}」照常進行。現在沒有下一個一次性的里程碑。'
    , wnAskDueRepeat: '目前目標「{goal}」今日到期。路線上只有每月重複的「{names}」，照常進行：'
    , wnAskOverdueRepeat: '目前目標「{goal}」已於 {date}到期。路線上只有每月重複的「{names}」，照常進行：'
    , wnRepeatTag: '（每月重複，已做 {n} 期）'
    // 路線圖畫布（計劃-定稿-第七稿第 7 節）：控制列四粒按鈕、提示、手機滿版一層的打開及關閉
    , cvFull: '全畫面', cvFullExit: '退出全畫面', cvIn: '放大', cvOut: '縮小', cvFit: '整張放入畫面', cvClose: '關閉', cvOpen: '看路線圖（可放大縮小、拖動）', cvTip: '按住拖動 · 加減號縮放 · 方向鍵移動', cvBar: '路線圖顯示'
    // 乙2 單元 9 甲：業務路徑每站的線、等哪站、期數（只讀帳本結果）；改先後、停做連新先後；頁頂卡
    , rtLine: '線', rtWaits: '要等', rtRepeatRow: '每月', rtOrderRow: '先後'
    , rtWaitNone: '不用等，可以先做', rtWaitOne: '等{names}完成才開', rtWaitAll: '等{names}全部完成才開', rtWaitAny: '等{names}任一完成即開', rtWaitOrder: '照舊次序：等{names}完成才開（未記下可同時做）'
    , rtNeed: '做滿 {n} 期（已做 {h} 期）', rtMet: '（已成立）'
    , rtRepeat: '每月 {d} 日重複 · 已做 {n} 期 · 本期 {date}', rtNoFirst: '未定首期日：先按「定目標日」定第一期的日子，才可記期'
    , rtHold: '先後待你定：重交公司概覽時沒有保留這站，但{names}仍在等它，所以暫時留下。可在這站按「停做這個里程碑」，同時定等它的站的新先後；或到等它的站按「改先後」，不再等這站。', rtHoldLater: '先後待你定：前面的站已退回，這站其後有紀錄，未自動退回', rtHoldNoReason: '先後待你定：這站未經你確認已開始，而所等的站未完成'
    , rtUnassigned: '（未歸屬：未定屬哪一站）', rtOrderBtn: '改先後', rtOrderClose: '收起', rtOrderAsk: '這一站要等哪幾站完成？', rtOrderLoop: '「{name}」正在等這一站，不能互相等'
    , rtOrderAll: '全部完成才開', rtOrderAny: '任一完成即開', rtOrderBefore: '原本：{t}', rtOrderAfter: '改後：{t}', rtOrderAffected: '受影響的站：「{name}」', rtOrderSave: '確認改先後', rtOrderSame: '先後沒有改動'
    , rtStopTitle: '停做「{name}」之前，先定等它的站的新先後', rtStopItem: '「{name}」改為：{t}', rtStopGo: '確認新先後並停做', rtStopDone: '已停做「{name}」並改了等它的站的先後'
    , rtCardTitle: '你的路線未記下哪些站可以同時做', rtCardBody: '現時各站照舊一個接一個。按下面一粒，會交一件「想改計劃」給 Zero，請它擬好哪些站可同時做、每站要等哪幾站；擬好後放入待決事項，由你確認才改路線。', rtCardBtn: '請 Zero 擬路線', rtCardSent: '已交給 Zero：擬好後會放入待決事項，等你確認。'
    , rtCardText: '請按現時的生意擬業務路徑：哪些里程碑可以同時做、每站要等哪幾站完成（可分幾條線）；擬好交我確認。', rtAllDoneRepeat: '一次性的里程碑已全部完成', rtAllDoneRepeatSub: '每月重複的站照常進行；現時沒有下一個一次性的里程碑。'
    , f03PeriodLater: '記下「{m}」{p}之後，這站另記了一期（例如補交較早的月份）；這期照計。看板不設撤回個別一期；如要改後面的站，可到業務路徑改先後。'
    , f03PeriodNextKept: '「{m}」因所等的每月工作做滿期數而自動開始，其後有紀錄，所以沒有自動退回未開始；請到業務路徑決定。'
    // 0.45.0 B7
    , f02CancelledShort: '已取消', f02CancelledGroup: '近期已取消的工作'
    , f02Affected: '以下事項其後已有更新，未有改動。', f02AffectedChanged: '其後已有更新，未有改動'
    // 0.45.0 F09
    , f09Question: '「{task}」有沒有做？結果如何？', f09Due: '原定 {date}', f09Days: '已過 {n} 日'
    , f09Milestone: '里程碑「{name}」', f09Deal: '進行中：{name}', f09NoMilestone: '不屬任何現行里程碑'
    , f09ExplainBoth: '這項跟進的日子已過，而且與現行里程碑及正在商討的{deal}有關，所以改為問結果，不再問是否加入日程。'
    , f09ExplainMilestone: '這項跟進的日子已過，而且與現行里程碑有關，所以改為問結果，不再問是否加入日程。'
    , f09ExplainDeal: '這項跟進的日子已過，而且與正在商討的{deal}有關，所以改為問結果，不再問是否加入日程。'
    , f09ExplainNone: '這項跟進的日子已過，所以改為問結果，不再問是否加入日程。'
    , f09Done: '已經做了', f09Move: '未做，改期', f09Drop: '不會做了', f09OtherResult: '已經做了，對方未決定或拒絕'
    , f09DoneNote: '再選擇結果。', f09MoveNote: '改期後會在新日子再提醒你。', f09DropNote: '這項跟進標為已取消，紀錄保留。'
    , f09Result: '結果如何？', f09Agreed: '對方答應', f09Undecided: '對方未決定', f09Refused: '對方拒絕'
    , f09zDoneEvent: '已跟進：{a}（{r}）', f09zEffectDrop: '不會再跟進：{a}'
    , f09zInvalid: '答案不完整或不符合要求', f09zSaidDone: '已記錄跟進結果', f09zSaidMove: '已按新日期安排跟進', f09zSaidDrop: '已取消這項跟進'
    , f09NewDate: '改到哪一天？', f09DateLabel: '新日期', f09Clue: 'Zero 的線索：', f09NoClue: '公司紀錄沒有這項跟進的結果。'
    // 0.45.0 A10
    , a10SameRole: '答案沒有改變。要改團隊成員的角色或成員類別，請到「團隊」頁按「更正」→「改類別」；其他對象的類別在「聯絡人」更改。', a10List: '前往聯絡人', a10Failed: '更正處理未完成。'
    // 0.45.0 A11
    , f09FullDate: '{year} 年 {month} 月 {day} 日（星期{weekday}）', f09MoveTo: '未做，改期至 {date}'
    , f09OtherAgreedRefused: '已經做了，對方答應或拒絕', f09OtherAgreedUndecided: '已經做了，對方答應或未決定'
    , affectedManual: '這次輸入寫入的內容，Zero 不會自動還原，請檢查。', affectedOlder: '改日期後，這次的資料比原有紀錄舊，請決定。'
    // 新外形（nx.js）：一塊新樣子畫不到時的提示，產品內容照常顯示
    , nxDrawFail: '這一塊的新樣子暫時畫不到，內容照常。'
  });

  // CrewZero：畫面名稱（書面語）；狀態、欄名、圖例都由呢度讀
  var dash = {
    arena_open: '開場 · 藍方擺陣', arena_attackRound: '第 {n} 回合 · 紅方進攻', arena_rebuttal: '藍方反駁', arena_judgeRound: '第 {n} 回合 · 裁判判定', arena_end: '完場',
    arena_openFx: '開場！', arena_claimFx: '第 {n} 點！', arena_attackFx: '出擊！', arena_heavyFx: '重擊！', arena_lightFx: '試探', arena_comboFx: '連擊 ×', arena_counterFx: '反擊！', arena_halfFx: '擋下一半', arena_concedeFx: '承認', arena_followFx: '記下要跟進', arena_hitFx: '{n} 擊成立', arena_partFx: '{n} 擊部分成立', arena_guardFx: '守住', arena_foilFx: '攻不入！', arena_foilsFx: '{n} 擊攻不入', arena_openHitFx: '裁判未判', arena_replyFx: '反駁', arena_stillFx: '這一擊仍成立', arena_cheerFx: '好！|漂亮！', arena_ringLabel: '擂台：',
    arena_unchecked: '撰寫中，完成後核對', arena_title: '競技場', arena_blueCount: '藍方 · 論點 ', arena_redCount: '紅方 · 攻擊 ', arena_blue: '藍方', arena_red: '紅方', arena_judge: '裁判', arena_waitClaim: '等待藍方論點', arena_waitAttack: '等待紅方攻擊', arena_replay: '按回合重播 ', arena_disclaimer: '辯論結果不是證據；對方做到哪一步另列', arena_map: '論點地圖', arena_point: '第 {n} 點 · ',
    arena_takeaways: '這場的收穫', arena_blind: '你可能未想到', arena_blindHelp: '紅方看完整盤論點才找到，藍方沒有提過', arena_noBlind: '暫未有盲點', arena_route: '新路線', arena_noRoute: '暫未有新路線', arena_risk: '最傷的一點', arena_noRisk: '暫未有判定',
    arena_ending: '這場的結局：弱點變下一步', arena_stale: '判決已改，以下幾項可能過時', arena_tag: '（Zero 建議，你可改）', arena_discuss: '和 Zero 討論：紅藍對打第 {n} 場，最傷第 {rank} 位的今日可做「{step}」', arena_discussLabel: '和 Zero 討論的句子', arena_rank: '最傷第 {n} 位 · 論點 ', arena_next: '下一步：你 · ', arena_tomorrow: '明日', arena_about: ' · 約 ', arena_minutes: ' 分鐘', arena_checked: '✓ Zero 已查好：', arena_if: '如果', arena_adopted: '已採用', arena_due: '（{date}做）', arena_result: '結果（紅藍對打第 {n} 場，最傷第 {rank} 位的今日可做：{step}）：', arena_log: '記低結果', arena_copy: '複製', arena_noToday: '這場未有今日可做', arena_adoptToday: '到待決事項採用今日可做', arena_why: '為甚麼：', arena_changes: '會改到：', arena_view: '查看', arena_cost: '代價：', arena_riskLabel: '；風險：', arena_firstStep: '先試一步：即「最傷第 {n} 位」的今日可做', arena_decide: '到待決事項決定方向', arena_response: '回應判決', arena_details: '詳細紀錄',
    end_context: '裁判判完即出的下一步：每張是你今日或明日做得到的一步。採用即開成你的待辦；不採用的，Zero 會按你寫的原因另擬一步。', end_contextDir: '裁判按這場結果建議的方向。採用會記下你的決定；選「先試一步」即把所指的今日可做開成你的待辦。不採用可寫原因，下一場不會原樣再提。',
    end_after: '已按你的選擇開了待辦及記下決定；方向上的建議只記錄，改業務路徑或生意模式圖由你在該頁自己改。',
    end_today: '採用・今日做', end_tomorrow: '採用・明日做', end_reject: '不採用', end_adopt: '採用這個方向', end_try: '先試一步',
    end_whyAsk: '如有不採用的項目，原因是甚麼？（可留空）', end_whyWhy: '寫了，下一場辯論的裁判會讀到，不會原樣再提。', end_whyAgain: '寫了，Zero 會避開這個原因另擬一步，下一場亦不會原樣再提。', end_whyWrite: '寫原因…', end_whyHint: '例如：太貴、今日沒有時間、想先做一步自己做得完的', end_done: '已記下你的選擇，開了 {n} 件待辦。',
    // 不採用之後補擬的一步（需求 G04 ⑧）：各行由 debate-lib.mjs todayStepOf 出，題包由 restepPack 出
    restep_waiting: 'Zero 正按你的原因補擬新的一步，通常約半分鐘。', restep_waitingNo: 'Zero 正另擬新的一步，通常約半分鐘。', restep_paused: '你已暫停 Zero，恢復後才會補擬新的一步。', restep_setup: 'Zero 未能補擬新的一步：先到系統頁設定好 AI 工具，之後會自動補擬。', restep_failed: 'Zero 今次未能補擬新的一步。',
    restep_queued: '你不採用的，Zero 會另擬新的一步，補好後放上待決事項。', restep_done: 'Zero 已另擬新的一步，放上待決事項等你決定。', restep_none: '沒有需要補擬的一步。',
    restep_mark: 'Zero 補擬 · 未確認，未經紅方及裁判', restep_old: '你之前不採用了：', restep_oldTask: '你的日程仍有這一件。', restep_once: '這場已補擬過一次，不會再補擬。',
    restep_packTitle: '紅藍對打・補擬的今日可做：', restep_context: '你不採用的今日可做，Zero 已按你的原因另擬一步；這一步未經紅方及裁判。採用即開成你的待辦；不採用可寫原因，這場不會再補擬。', restep_after: '採用的會開成你的待辦，不採用的只記下原因；下一場不會原樣再提。', restep_ask: 'Zero 補擬的一步：', restep_why: '你之前不採用了「{what}」',
    restep_try: '「先試一步」原本所指的一步你已不採用，並已換成 Zero 補擬的一步；今次只記下方向，新的一步由它自己那一題決定。', warnRestepDrop: '補擬的第 {n} 項未合格（{why}），沒有收下',
    // 介面 A 款（創辦人 2026-11-22 19:26「合格，做手機版」；介面表裁定表「介面 A 款」一列）：公司現況四組及摺疊列
    ovGrpTodo: '等你處理', ovGrpTodoSub: '要你決定或處理的事，都在這裏', ovGrpPath: '公司走到哪', ovGrpPathSub: '業務路徑及下一個對外動作', ovGrpZero: 'Zero 在做甚麼', ovGrpZeroSub: '運作環及即時事件', ovGrpOther: '其他資料', ovGrpOtherSub: '部分直接顯示，其餘按一行展開', ovMnyTitle: '本月收支', ovFoldOpen: '展開', ovFoldClose: '收起', ovFoldN: '{n} 項', ovRisk: '最大風險', ovWaitYou: '等你 {n}',
    // 介面 A 款第二次（創辦人 2026-11-22 20:41「合格」；介面表裁定表「介面 A 款，第二次」一列）：手機闊度公司現況精簡首屏
    ovMFirst: '先看這幾件', ovMTagBlock: '阻塞', ovMTagTodo: '待決 · 首項', ovMTagAsk: '交付驗收', ovMNone: '目前沒有要你處理的事', ovMDetail: '看詳情 ▾', ovMDetailClose: '收起詳情 ▴', ovMMetrics: '數字詳情 ▾', ovMMetricsClose: '收起 ▴', ovMRunning: '{n} 項進行中', ovMDv: '近期交付 {n} 項', ovMDvWait: '{n} 項待你驗收', ovMIdx: '分類索引 {n} 項', ovMBrain: '生意大腦 {n} 項', ovMMore: '另有 {n} 項', ovMEvOlder: '較早的事件 {n} 項',
    brand: 'CrewZero',
    toDesk: 'CrewZero',
    // 十頁其中六個（另外係 ui.pending、ui.company、mnyTab、extTab）；inputs 不再是分頁（J1 單元 19：併入紀錄頁「輸入清單」），只作「交給 Zero 的事」一類事件名
    overview: '公司現況', path: '業務路徑', inputs: '交給 Zero 的事', team: '團隊', log: '紀錄', system: '系統',
    // 手機「全部頁面」按鈕及每頁一句問題（已批第 1、3 項）
    navAll: '全部頁面（{n}）',
    navQ_pending: '有甚麼事要我決定？', navQ_company: '公司現行的資料是甚麼？', navQ_overview: '現在要我做甚麼、Zero 正在做甚麼？', navQ_brain: 'Zero 對生意有甚麼分析？',
    navQ_path: '里程碑走到哪裏、未來有甚麼日程？', navQ_money: '賺了多少、花了多少？', navQ_ext: '我自訂了甚麼看板？', navQ_team: '誰在做事、工作做到哪一步？',
    navQ_log: '發生過甚麼、我交給 Zero 甚麼？', navQ_system: 'Zero 怎樣開工、有哪些設定？',
    // 一個殼、三組導航（決定二十五）；工具列
    shell: 'CrewZero', navDo: '你要做', navRun: '公司運作', navRef: '參考', metricsL: '業務指標',
    noQuarter: '未有里程碑', noPendingShort: '沒有待決事項', repliesWaiting: '你的回覆 {k} · 等 Zero 套用',
    refreshNow: '立即讀回', fxOn: '特效 開', fxOff: '特效 關', readNow: '已讀回', readAgo: '讀回 {n} 秒前', reducedNote: '系統已設定減少動態；頁面保留靜態閱讀',
    logDecisions: '決定', logAll: '全部事件', logWork: '全部工作', logInputs: '輸入清單', logMeetings: '會議紀錄', setupInSystem: 'AI 工具設定', setupInSystemHint: '選擇 AI 工具並完成認證；未設定時 Zero 團隊不會開始工作。',
    // 頁首指標
    mQuarter: '目前目標', mPending: '待決事項', mInputs: '交給 Zero 的事', mNextInterview: '下次訪問',
    since: '上次離開之後', sinceCatchUp: '{a} 錯過開工，已於 {b} 補做', sinceCatchUpRunning: '{a} 錯過開工，{b} 開始補做，仍在進行', sinceCatchUpFailed: '{a} 錯過開工，{b} 補做未能完成', sinceUnfinished: 'Zero 另有 {k} 次工作未完成', sinceRuns: 'Zero 完成了 {n} 次工作（{m} 次有新產出）', sinceWaiting: '有 {k} 條等你回答', sinceLatest: '最近發生：{t}', sinceNone: '沒有新事項',
    sample: '示範資料 · 虛構公司 · 日期按今日推算',
    live: '即時更新中', workRunning: 'Zero 工作中 · 已用 {time}', workQueued: '· 另有 {n} 項排隊', workQueuedOnly: 'Zero 準備開始 · {n} 項排隊',
    pause: '暫停動效', resume: '恢復動效',
    // 路徑圖
    pathMap: '業務路徑圖', legendConfirmed: '已確認', legendTrial: '試行', legendProposed: 'Zero 建議', legendRetired: '已撤', legendFlag: '下一個對外動作',
    orderUnconfirmed: '次序未確認 — 按此確認或調整',
    trialLeft: '試行 · 剩 {n} 日', trialNotStarted: '試行 · 未開始', trialDue: '到期待結論',
    aiSuggest: 'Zero 建議：{name}', compare: '比較', adopt: '採用', deepen: '待深化',
    // 待你處理同日程
    todo: '待決事項', allTodo: '全部 {n} 項 →', noTodo: '目前沒有待決事項',
    schedule: '未來兩星期', noSchedule: '未來兩星期沒有排定事項', overdueDays: '已逾期 {n} 日', waitedDays: '已等 {n} 日', today: '今日', tomorrow: '明日',
    calList: '清單', calMonth: '月曆', calView: '日程檢視', calPrev: '上月', calNext: '下月', calToday: '今日', calScheduled: '預計開工', calScheduledLegend: '預計開工（要電腦開着）', calDone: 'Zero 完成', calSkipped: 'Zero 跳過', calUnfinished: 'Zero 未完成', calRunning: 'Zero 工作中', calPaused: '暫停', calHasItems: '有事項，點一下看', calMore: '還有 {n} 項', calItemCount: '{n} 項事項', calNoItems: '沒有事項', calNoDay: '這一天沒有已排定的事項。', calInterview: '每週訪問', calInterviewDone: '已作答的每週訪問', calTrial: '試行到期：{t}', calTarget: '目標日：{t}', calMonthCheck: '短期目標檢查：{t}', calDecision: '決定期限：{t}', calExternal: '下一個對外動作：{t}', calAiWork: 'Zero 按節奏開工 {t}', calChangeTime: '改時間', calChangeVisit: '改訪問日', calGoAnswer: '去作答', calChangeDate: '改日期', calViewPath: '看業務路徑', calExternalAction: '改期或取消', calEmpty: '提告訴 Zero並確認公司概覽後，目標日、訪問日與決定期限會在此列出。', calPausedNote: 'Zero 目前已暫停；請在執行 CrewZero 的電腦上，到「系統」頁查看並恢復。', calNoScheduler: '自動開工未開啟：只顯示紀錄和有日期的事項。', calRhythm: '自動開工 {c} {t} · 訪問日 星期{d}', calQuarter: '目前目標：{t}（到期 {d}）', calQuarterNoDate: '目前目標：{t}（未設到期日）', calDayItems: '當日安排', calOther: '其他改動或新情況：', calWrite: '交給 Zero 一件事', calViewRecord: '看紀錄',
    scopeAll: '全部',
    // 十格模組
    mod_now: '目前工作', mod_evidence: '進度證據', mod_decisions: '待決事項', mod_paths: '試行與建議路線', 'mod_ai-week': '本週 Zero 進展',
    mod_inputs: '交給 Zero 的事', mod_team: '團隊', mod_recent: '最近發生', mod_artifacts: '產出物件', mod_system: 'Zero 與系統',
    humanCore: '創辦人決定', aiCore: 'Zero 團隊',
    deckNext: '下一個關鍵決定', deckChanges: '最近變更', deckFresh: '資料新鮮度',
    // 狀態
    act_working: '工作中', act_doing: '有進行中任務', act_stopped: '已停止', act_waiting: '等待回覆', act_blocked: '受阻', act_idle: '閒置', act_unknown: '待核實', act_not_started: '未啟用',
    ms_not_started: '未開始', ms_active: '進行中', ms_waiting: '等待', ms_blocked: '受阻', ms_done: '已完成',
    ps_confirmed: '已確認', ps_trial: '試行中', ps_proposed: 'Zero 建議', ps_retired: '已撤',
    aiUnconfirmed: 'Zero 建議 · 未確認', tentative: '暫定',
    // 待你處理類型
    ty_decision: '決定', ty_blocking: '決定', ty_path: '路線決定', ty_acceptance: '驗收', ty_interview: '訪問', ty_inbox: '收件回覆', ty_order: '次序確認', ty_trial: '試行到期', ty_question: '問題', ty_autoStop: 'Zero 暫停', todoDue: '期限 {d}',
    sk_interview: '訪問', sk_trial: '試行', sk_target: '目標日', sk_decision: '決定期限', sk_ai: 'Zero 開工',
    // 業務路徑分頁
    viewMap: '路線圖', viewTimeline: '時間線',
    groupConfirmed: '已確認', groupTrial: '試行中', groupProposed: 'Zero 建議路線', groupRetired: '已撤（{n}）',
    undated: '未定日期', timelineToday: '今日', compareTitle: '路線比較',
    cardRows: '假設|事件鏈|前置與資源|最早可達日期|兩週內首個訊號|失敗訊號與停止條件|回退|對現有里程碑的影響',
    currentPath: '現有路徑', afterAdopt: '採用後會',
    reqOrder: '想改計劃', reqAdhoc: '請 Zero 做一件事', reqEvent: '發生了一件事',
    // 進度證據底部一行假設總覽（規劃書 4.5）
    assumptionsLine: '假設清單：{n} 條仍是假設級 · {m} 條已有實際行動',
    // 看板
    kanban: '工作看板', filterMs: '按里程碑篩選',
    col_todo: '未開始', col_doing: '進行中', col_waiting: '待你回覆', col_blocked: '受阻', col_review: '待你驗收', col_done: '已完成', col_adhoc: '里程碑以外',
    adhocNote: '臨時工作只計產出，不計業務進展', capTag: '能力建設', noTasks: '暫無工作',
    roleCards: '角色卡', capabilities: '能力建設',
    // 紀錄頁「輸入清單」（原真實進展頁，J1 單元 19）
    inUnfinished: '還沒完成', inUnfinishedNote: '{n} 件 · 先處理這些', inDoneGroup: '已處理', inDoneNote: '按交給 Zero 的月份，最近一個月展開', inHappened: '發生', inGiven: '交給 Zero',
    logOlder: '另有 {n} 件較早的紀錄未有在這裏列出；紀錄照舊保存。',
    // 事件類型名（紀錄頁類型篩選；不出英文代號，F08）
    evType_happened: '已發生的事', evType_inputFix: '更正輸入', 'evType_founder-op': '你的操作', evType_brain: '生意大腦', evType_other: '其他',
    interview: '每週訪問', startInterview: '開始訪問', lastInterview: '上次訪問', changedBy: '因此改了甚麼',
    inbox: '交給 Zero 的事', unprocessed: 'Zero 未讀', awaiting: '等你回覆', answer: '回答', recentInputs: '最近已處理', processed: '已處理', evCol: '發生了一件事', evRecent: '最近記錄',
    recNote: '這裏只看紀錄。要交給 Zero 的新事，請按下方按鈕。',
    // 需求 P12：紀錄頁「會議紀錄」分類
    mtgNote: '你在 AI 工具用「轉會議紀錄」交給 Zero 的會議。靠會議紀錄檔頂部的標示行辨認；認不出的仍在「輸入清單」。',
    mtgNone: '還沒有認得出的會議紀錄。在 AI 工具說「轉會議紀錄」，整理好交給 Zero 後會列在這裏；以前交過而不在這裏的，請看「輸入清單」。',
    mtgOpen: '打開會議紀錄', mtgTitle: '會議紀錄', mtgUnsure: '來源待核對', mtgAsGiven: '這是交給 Zero 當時的版本', mtgDownload: '下載原檔', mtgLoading: '讀取中……',
    mtgPick: '這件事有兩份或以上的會議紀錄，請選一份：',
    mtgNoFile: '未能讀取這份會議紀錄：附件找不到、讀不到，或檔頂沒有標示行。可按「查看回饋」看這件事的處理情況。', tellGo: '交給 Zero 一件事 →', recMonth: '{y} 年 {m} 月（{n} 件）', recNone: '還沒有交給 Zero 的事。',
    recWork: 'Zero 的工作', recAuto: '自動開工', recNoWork: '暫無。', recFeedback: '查看回饋', recAttach: '附件：', recRunsNone: '還沒有工作紀錄。', recMore: '更多', recOpenFolder: '開啟資料夾',
    // 紀錄
    logEvents: '全部事件', logTasks: '全部工作', search: '搜尋', filterType: '類型', prevPage: '上一頁', nextPage: '下一頁', pageOf: '第 {p}／{n} 頁',
    // 系統
    warnClaimMissing: '論點 {id} 有不存在的假設，已剔除', warnClaimGrade: '論點 {id} 所寫對方做到哪一步高於公司紀錄，已按紀錄調低', warnNoWeb: '這場未有上網，外部事實一律作推測', warnUnattacked: '有 {n} 條論點未被攻擊', warnMore: '另有 {n} 句提示', judgeChecked: '裁判對照原頁 [{n}]：', judgeUnchecked: '⚠ 裁判未能核實 [{n}]：', matchSources: '網上來源（{n}）：文內「外部 [n]」的編號對照這裏', warnSourceRef: '{id} 的出處「{s}」對不上公司概覽條目或本場外部來源的編號，來源已改為 Zero 解讀', warnRiskNoAttack: '最傷第 {n} 位沒有寫明來自哪條紅方攻擊', basisNone: '依據：紅方（由 Zero 扮演）的說法，沒有附上已核對的出處，行動前請先核實', basisNoneShort: '（只是紅方說法，未核實）', basisUnknown: '沒有寫明來自哪條紅方攻擊，行動前請先核實', basisUnknownShort: '（沒有寫明依據）', basisCited: '依據：紅方攻擊，已附出處', checksL: 'Zero 查到（Zero 的解讀，下附原頁原句）', checkPage: '原頁{h}寫：', checkFoundShort: '原頁有這一句，未代表解讀無誤', checkQuoteShort: '原頁找不到所抄一句，先自己核對', checkUnreadShort: '程式讀不到原頁，先自己核對', checkSourceShort: '沒有出處，先自己核對', checkSource: '這一項沒有出處紀錄，用之前要自己核對', checkPassage: '原頁這一段', checkQuote: '原頁找不到 Zero 抄的這一句，用之前請打開原頁核對', checkUnread: '程式讀不到這一頁，用之前請打開原頁核對', optionsL: '候選做法（Zero 建議）', firstStepOf: '第一步即「最傷第 {n} 位」的今日可做', noCardL: '未出卡的弱點', warnSeatMissing: '紅方未有交出所有席位卡', warnSeatIncomplete: '席位 {id} 的資料未完整', warnBadAssumption: 'Zero 引用了公司紀錄沒有的假設，已拿走該引用', debateTwoRoundsFall: '兩輪再攻後仍被推翻，先做測試', warnUnchecked: '有 {n} 條影響判決的來源未核對', warnPersonaSource: '人物卡的來源已改為 Zero 解讀',
    oppInvolves: '涉及', oppAvailable: '有一個機會', seatInterests: '利益', seatFears: '擔心失去', seatCriteria: '判斷準則', seatChangeMind: '甚麼會改變立場', seatSource: '來源', suggestedSeat: '紅方建議下場加席', industryCheck: '行業參考', judgeCriteriaTitle: '判決準則', judgeCriteria: '裁判逐條判攻擊：成立、部分或不成立；打中的再分三層——致命（不處理，這一站做不成；只有成立可判）、可以接受（真的弱點，影響有限）、錦上添花（優化建議，現階段不必做）。每個論點按最重一層及會否阻住目前這一站分三格：先改（有致命弱點，或所依事實經核對屬錯）、先補一步（有可以接受的弱點，而且會阻住這一站）、照做（其餘）。只看論證；對方做到哪一步另列，不用來判輸贏。', judgeCriteriaV2: '判決只看論證；對方做到哪一步另列，不用來判輸贏。攻擊計及藍方反駁後判成立、部分或不成立；只指出「未有證據、未有人付款」的攻擊判不成立，屬證據層另列。論點由上至下選第一條：被推翻：有嚴重程度高的攻擊成立，或論點所依的事實經核對屬錯；被找到弱點：有其他成立或部分成立的攻擊；站得住腳：其餘。', judgeCriteriaV1: '站得住腳：對方做到哪一步至少到「實際行動」，或攻擊全部不成立；被找到弱點：有成立攻擊，但有可測試的反駁條件；被推翻：成立攻擊而無反駁，或對方做到哪一步仍是「假設」且已有替代方案。', judgeRulesOld: '（這場用舊規則判）', judgeRulesMixed: '（這場有論點按新規則重判，不與其他場比較）', warnEndingDrop: '結局第 {n} 張今日卡未合格（{why}），已拿走', warnStrategyDrop: '結局第 {n} 項策略未合格（{why}），已拿走', warnEndingSource: '結局「{w}」引用的出處對不上，已拿走該句', claimDropped: '一條核對時已拿走的論點',
    sysAI: 'AI 工具', goSetup: '前往設定', sysNow: 'Zero 現況', sysRuns: '最近 Zero 工作', sysRhythm: '經營節奏', sysHealth: '健康提示', sysVersion: '版本資料', sysFresh: '連線',
    // 通用
    view: '查看', open: '開啟', close: '關閉', toDeskAsk: '到待決事項作答', toOverview: '到公司概覽確認',
    blockNoAI: 'AI 工具未設定', blockNoCompany: '尚未告訴 Zero', blockProofread: '公司概覽待確認', goIntake: '前往告訴 Zero', goProofread: '前往校對',
    milestoneDone: '里程碑完成', trialPromoted: '試行轉正',
    // 工作卡：可進行／等候中、等候乜、優先原因、你嘅現實行動、兩個里程碑並行
    ready: '可進行', waitingTag: '等候中', waitLabel: '等候', whyLabel: '優先', prepLabel: '準備',
    youDo: '你要做', aiDo: 'Zero 做', ownerFilter: '負責', confirmNeeded: '完成需你確認', confirmDone: '確認完成',
    eta: '預計 {d}', parallel: '並行 {n}／2', parallelOk: '第二個里程碑經你確認（{d}）', parallelNeed: '第二個里程碑未經你確認', parallelOver: '超過兩個里程碑同時進行',
    sk_action: '你要做', sk_wait: '等對方', ty_action: '確認行動', legendActive: '進行期間', legendAction: '你的行動', nextAction: '你下一個行動',
    // 生意大腦（分頁同六項）
    brain: '生意大腦',
    brain_checkup: '生意體檢', brain_wargame: '紅藍對打', brain_scenario: '情景演練', brain_opportunities: '商機掃描', brain_routes: '路線推演', brain_pipeline: '聯絡人',
    // 運作環品牌角色 AI 團隊提示（滑鼠停留時顯示）
    clayDoor: '通往公司以外的門：對外行動由你決定，Zero 不會自行發送。', clayDoorPending: '門前有待你決定的事項。',
    clayLead_working: 'Zero 正在工作枱上處理。', clayLead_salute: 'Zero 已準備好，等你指示。', clayLead_sitting: 'Zero 已暫停，在工作枱邊等候你的輸入。', clayLead_standing: 'Zero 在工作枱邊待命，沒有工作進行中。',
    clayMember: 'Zero 團隊成員：一項正在進行的工作。', clayMemberOf: 'Zero 團隊成員：正在做{item}。',
    bs_not_started: '未開始', bs_running: 'Zero 進行中', bs_replay: '示範重播', bs_waiting: '等你處理', bs_done: '已完成', bs_partial: '部分完成',
    stageBlue: '藍隊論證', stageRed: '紅隊攻擊', stageJudge: '裁判判定', stageSynth: '整合',
    replay: '重播推進', notEvidence: '演練及紅隊結果不算證據；只有公司以外真實的人採取行動，對方做到哪一步才會提升',
    evidenceLevel: '對方做到哪一步', sourceLabel: '來源', cheapestTest: '最低成本測試', stopCondition: '停止條件', weakWhy: '弱點所在',
    weakest: '最薄弱的三個環節', unseen: '你可能未想到', notNow: '目前不建議做', thesis: '主張', whyNowL: '為何是現在',
    topRisks: '最大風險', recRoute: '推薦路線', founderDecide: '需要你決定', decisionRisk: '風險', assumptionChanges: '假設變動', redScore: '紅隊評分', firstTest: '第一個測試',
    missedRoute: '藍隊遺漏的路線', admitted: '藍隊承認的弱點', strategyAttack: '紅隊對路線的攻擊', putOnDesk: '放上待決事項作答', chooseRoute: '到待決事項選擇',
    fbUseful: '有用', fbUseless: '沒有用', fbRevise: '要修改', fbPlaceholder: '一句意見（可留空；要修改請寫改甚麼）', fbSend: '記錄', fbSendRevise: '交給 Zero 修改', yourFeedback: '你的意見',
    fbRecorded: '已記錄', runRecordOnly: '只記錄（Zero 毋須處理）', fbToAI: '已交 Zero 修改', fbQueued: '排隊等候 Zero',
    // 對方做到哪一步（創辦人 2026-10-28 定）：畫面一律顯示名稱，唔顯示級數數字；每級附一句白話解釋
    evAllNone: '這 {n} 點都未有對方的實際行動證明。', evAllSame: '這 {n} 點的證據程度一樣：{level}。', evRow: '證據：{level}',
    ev_0: '假設', ev_1: '口頭表示', ev_2: '實際行動', ev_3: '付出成本', ev_4: '形成依賴',
    evd_0: '只是假設，未有任何人表示或行動。', evd_1: '有人表示有需要或有興趣。', evd_2: '有人已採取實際行動，例如安排會面、提供資料。', evd_3: '有人付出金錢、時間或承諾，例如落單、報名、捐款或簽約。', evd_4: '對方已經依賴，停用會造成損失。',
    pipe_0: '未接觸',
    claimN: '論點 {n}', cardN: '轉強卡 {n}', assumesL: '涉及關鍵假設',
    // 觀測來源嘅宿主短名（只喺作業網同事件流顯示）
    host_claude: 'Claude', host_codex: 'Codex', host_agy: 'Antigravity',
    // 導航分組（只作 aria 標籤同分隔線，畫面唔顯示字）；生意大腦總覽 + 六個分頁（設計稿 2026-10-28）
    brainHome: '總覽', openItem: '打開', backBrain: '返回總覽', openMatch: '打開這場', waitMore: '另有 {n} 項等你處理',
    doneWhere: '做到哪裏', nextL: '下一步', waitingWho: '等誰',
    ww_you: '等你', ww_ai: 'Zero 跟進', ww_other: '等對方', ww_none: '—', ww_replay: '示範重播',
    demoReplay: '示範重播（沒有 AI 工具在做）：{s}',
    waitStrip: '等你處理（最多三項）',
    sourceFolder: '來源：試驗資料夾 · 未入公司概覽', sourceLedger: '已改由公司紀錄供料：公司概覽確認後，試驗資料夾停用',
    brainRun_checkup: 'Zero 正按已確認的公司概覽做生意體檢', brainRun_opportunities: 'Zero 正掃描政策、資助、市場動向及限時機會',
    brainNext_checkup: '公司概覽確認後的首次 Zero 工作會做生意體檢', brainNext_opportunities: '公司概覽確認後，Zero 每 7 日掃描一次；亦可按「現在掃描」', brainFailedNext_opportunities: '上次未完成：可按「現在掃描」再做', brainNext_wargame: '未開始。請到「紅藍對打」開第一場辯論。',
    brainNext_routes: '紅藍對打完成後，由裁判整合路線', brainNext_pipeline: '公司概覽列出公司以外的決策者後，按你確認發生的事推進', brainNext_scenario: '有日期的會面行動後，可到「情景演練」為該次會面準備練習。',
    brainFailedNext: '上次未完成，下一次 Zero 工作會再做', oppNone: '今次沒有找到新機會。', oppScanBtn: '現在掃描', oppScanning: '正在掃描…', oppScanAfter: 'Zero 做完才可再按', oppScanNote: '按一次，Zero 掃描一次，計入今日用量', oppLastAt: '上次掃描：{d}（{n}）', oppNever: '未掃描過', oppToday: '今日', oppYesterday: '昨日', oppDaysAgo: '{n} 日前',
    oppAutoOff: '自動開工未開啟：Zero 不會自己掃描。想更新，按「現在掃描」。', oppAutoOn: '自動開工已開啟：距上次掃描滿 7 日，Zero 開工時會順道掃描。想現在更新，按「現在掃描」。', oppRunningNote: 'Zero 正在掃描。完成後，新結果會出現在本頁；你可以先做別的事。', oppQueuedNote: '已收到。Zero 做完手上的事便開始掃描。', oppScanFailedNote: '上次掃描未能完成：{r}', oppBandTitle: '這一站用得着的機會', oppBandSub: '業務路徑現時這一站：「{s}」。最值得做的排最前；有截止日才標出。', oppBandSubNone: '最值得做的排最前；有截止日才標出。', oppBandNone: '這一站暫時沒有新發現。',
    oppValue: '對你的價值', oppWhyHere: '為何與你現在這一站有關', oppFirstStep: '你可以做的第一步', oppDue: '{d}截止',
    oppWaitTitle: '仍等你決定', oppWaitSub: '之前提出而你未決定的機會，放在這裏，不佔新發現的位置。', oppWaitMeta: '{d}已問你，未答', oppAnswer: '作答',
    oppLaterTitle: '到了其他站才用得着', oppLaterSub: '到了該站，這些機會會自動升上這一頁的頂部。', oppLaterPre: '到「', oppLaterPost: '」時用得着', oppLaterLinePre: '屬「', oppLaterLinePost: '」（另一條進行中的線）', oppLaterAsked: '（已問你，未答）', oppUnplaced: '所屬站未能確定', oppUnplacedDone: '「{s}」已完成或停做', oppAsked: '已放上待決事項，等你作答',
    brainDone_checkup: '已完成生意體檢', brainDone_opportunities: '已完成商機掃描', brainPartial: '部分完成，下次補做', debateChosen: '你已選：{value}', debateDecisionRecorded: '已記錄你的選擇；業務路徑及公司紀錄沒有改，要改請在公司概覽或業務路徑自己改。', debateDecisionRouteSent: '已記錄你的選擇；所選路線已交入「想改計劃」，Zero 會擬出改業務路徑的選項放上待決事項，你答了才會改。', routeChosen: '★ 為你的選擇（已交入「想改計劃」：Zero 擬出改業務路徑的選項，你答了才會改）；紅隊評分來自紅藍對打。', routeChosenOnly: '★ 為你的選擇（只記錄，業務路徑沒有改）；紅隊評分來自紅藍對打。',
    pipeSummary: '{n} 個對象；格位只按你確認發生的事推進', pipeNextStation: '下一個里程碑：{s}', pipeNoNext: '未有下一步',
    brainWait_wargame: '生意體檢建議開一場紅藍對打，等你決定', brainWait_opportunities: '商機等你決定是否跟進',
    legendL: '圖例',
    blockNoCompanyBrain: '尚未告訴 Zero · 生意大腦正讀取試驗資料夾',
    blockNoCompanyBrainText: 'Zero 未有你公司的正式資料，路徑圖、待決事項及日程暫時只有空架構；生意大腦顯示的是試驗資料夾的內容，未經公司概覽確認。交了資料之後，兩者會合而為一。',
    halfDebate: '上半場 · 辯論', halfStrengthen: '下半場 · 轉強',
    claimsL: '論點逐張', attacksN: '{n} 次攻擊', highN: '高 {n}', expand: '展開', collapseL: '收起', jumpToClaim: '查看這條',
    showAll: '全部展開', showOne: '逐張查看',
    feedbackLog: '你的意見紀錄', feedbackRecent: '最近 {n} 條', feedbackAll: '全部 {n} 條', feedbackNone: '尚未有意見',
    windowAxis: '時間窗由近至遠', kindSupply: '供應', kindCustomer: '服務對象',
    // ── 0.40.0 名單（人物及機構、團隊成員） ──
    ppl_title: '聯絡人', ppl_scopeIntro: '客戶、供應或合作方、投資者及顧問，以及跟他們的最新進展；團隊成員的分工在團隊頁。', ppl_next: '下一步', ppl_suggest: 'Zero 建議改為：「{t}」（你按下才會改）', ppl_applySuggest: '照建議更新', ppl_startSuggest: '照建議開始', ppl_suggestStart: 'Zero 建議：「{t}」（你按下才會開始）', ppl_suggestChanged: 'Zero 的建議已更新，請再看一次', ppl_startSent: '已收到，Zero 會在下一次處理時開始這件工作', ppl_starting: '已收到你按「照建議開始」：「{t}」，Zero 稍後開始', ppl_eyebrow: '生意大腦 · 聯絡人', ppl_intro: 'Zero 從你記下的事整理聯絡人。名稱或類別不對，按「更正」自己改；新的人或機構由 Zero 整理，需要你決定的會放在確認單。',
    ppl_all: '全部', ppl_count: '{n} 個', ppl_filterL: '聯絡人類別',
    ppl_kind_customer: '客戶', ppl_kind_partner: '供應或合作方', ppl_kind_investor: '投資者或資助方', ppl_kind_advisor: '顧問或協助者', ppl_kind_team: '團隊成員',
    ppl_fix: '更正', ppl_fixRename: '改名稱', ppl_fixKind: '改類別', ppl_fixMerge: '合併到其他對象', ppl_fixClose: '標為不再接觸', ppl_fixReopen: '恢復接觸',
    ppl_justAdded: '剛加入', ppl_noContact: '尚未接觸（{d}加入）', ppl_noRecord: '未有你寫下的接觸紀錄', ppl_noContactIntro: '尚未接觸（{d}加入，{who}）', ppl_gap: '已 {n} 日沒有接觸', ppl_docs: '相關文件 {n} 份', ppl_noDocs: '相關文件：沒有',
    ppl_closedTitle: '已不再接觸（{n}）', ppl_lastContact: '最近接觸', ppl_empty: '公司概覽列出公司以外的決策者，或你記下與某個人有關的事後，Zero 會在這裏整理聯絡人。',
    ppl_renameTitle: '更正名稱', ppl_renameBody: '輸入新的名稱。舊名稱會保留為另一個稱呼，已經寫下的事不會改動。', ppl_renameField: '新名稱',
    ppl_kindTitle: '更正類別', ppl_kindBody: '改類別不會影響關係進度和已有的紀錄。',
    ppl_mergeTitle: '把「{a}」併入「{b}」？', ppl_mergePick: '「{a}」要併入哪一個對象？', ppl_mergeBody: '兩邊的紀錄會合在一起，「{a}」之後會記為「{b}」的另一個稱呼。已經寫下的事不會改動。', ppl_mergeDo: '合併', ppl_mergeBack: '重新選擇', ppl_mergeNone: '沒有可以合併的對象。',
    ppl_leaveTitle: '{n}標為已離開？', ppl_leaveBody: '這位成員名下未完成的工作會改為歸你名下顯示，你可以之後再分給其他成員；紀錄全部保留，之後可以改為在職。', ppl_leaveDo: '標為已離開', ppl_closeTitle: '{n}不再接觸？', ppl_closeBody: '此對象不再列於聯絡人主區，也不再提醒跟進；已有的紀錄全部保留，之後可以恢復。', ppl_closeDo: '標為不再接觸',
    ppl_save: '儲存', ppl_cancel: '取消', ppl_saved: '已更正', ppl_errDuplicate: '已有同名的對象。要合在一起，請用「合併」。', ppl_errContact: '名稱不能包含電郵或電話號碼。', ppl_errNeedRole: '改為團隊成員前，需要先有角色。', ppl_errRoleContact: '角色不能包含電郵或電話號碼。', ppl_errRoleTooLong: '角色最多 40 字。', ppl_kindRole: '角色', ppl_kindRoleHint: '必填，最多 40 字', ppl_kindRolePh: '例如：營運及採購負責人', ppl_kindTeamType: '成員類別', ppl_kindTeamNote: '儲存後會在團隊頁列出。', ppl_errNeedTeamType: '請選擇成員類別。', ppl_errMerged: '這個對象已經併入其他對象。', ppl_errGeneric: '這項更正未能儲存，請再試一次。',
    ppl_teamTitle: '團隊成員', ppl_teamEyebrow: '團隊 · 團隊成員', ppl_teamIntro: '共同創辦人、全職、兼職和外判成員。成員負責哪些里程碑、狀態不對，在這裏自己改。', ppl_teamEmpty: '聯絡人還沒有團隊成員。Zero 可以讀你確認的公司概覽，建議加入團隊成員和顧問，你確認後才記入；之後你記下成員加入或分工的事，Zero 也會建議。',
    ppl_syncBtn: '請 Zero 整理聯絡人', ppl_syncFailed: '上次整理未能完成：{r}', ppl_syncRequested: 'Zero 正在整理聯絡人，擬好確認題後會放到待決事項。', ppl_syncAsked: 'Zero 已擬好 {n} 條聯絡人確認題，等你確認。', ppl_syncGo: '到待決事項作答', ppl_syncDone: 'Zero 已在{d}整理過這版公司概覽的聯絡人。',
    team_cofounder: '共同創辦人', team_fulltime: '全職', team_parttime: '兼職', team_contractor: '外判', ts_active: '在職', ts_paused: '暫停', ts_left: '已離開',
    ppl_stations: '負責的里程碑', ppl_works: '負責的工作', ppl_worksN: '{n} 項', ppl_worksNext: '{n} 項（下一項：{d}）', ppl_noWorks: '沒有未完成的工作', ppl_noStations: '尚未分配',
    ppl_setActive: '改為在職', ppl_setPaused: '改為暫停', ppl_setLeft: '標為已離開', ppl_leftTitle: '已離開（{n}）', ppl_leftTasks: '他名下 {n} 項工作未完成，已歸到你名下顯示：', ppl_reassignMe: '改派給我自己', ppl_reassignTo: '改派給{n}',
    ppl_ownEyebrow: '團隊 · 分工', ppl_ownTitle: '已有人負責的事', ppl_ownIntro: '由團隊成員的分工自動整理。', ppl_ownWho: '負責人', ppl_ownWhat: '里程碑及工作', ppl_ownNobody: '目前沒有人接手', ppl_ownMore: '另有 {n} 項', ppl_pausedTag: '暫停中',
    ppl_workEyebrow: '團隊 · 工作', ppl_workTitle: '工作（按負責人）', ppl_workMe: '我自己', ppl_workMeLeft: '{n} 項，其中 {m} 項原由{o}負責', ppl_workN: '{n} 項',
    ppl_whoMe: '負責：我自己', ppl_whoMember: '負責：{n}', ppl_whoLeft: '負責人已離開，現在歸你',
    // 作業現場（公司現況第一屏）
    orbit: '運作環', simBadgeShort: '示意 · 非真實狀態',
    workNet: '運作環', eyebrowHuman: '方向與決定', eyebrowAI: 'Zero',
    // 運作環第三版（設計稿 2026-10-30）：強度表、節點、對話框、壓縮條、慶祝
    // 運作環（剖面工房）下面的說明木板及木箱
    ringAmber: '金光：等你決定，停在你的門口', ringMint: '綠光：你交來的事，或剛讀回資料', ringSky: '藍光：你的決定送到 Zero', ringWork: '彩光：Zero 正在工作才出現', ringBead: '玻璃珠：每粒一件工作（最多畫 16 粒），顏色見下面各箱', ringDoor: '石門：對外行動由你決定，Zero 不會自行發送', ringBoard: '工作看板', ringNone: '暫無', ringMore: '共 {n} 件，向下捲看其餘',
    ovLead: '{n} 項等你', ovLeadWait: '，最早一項已等 {t}', ovLeadNone: '沒有事等你決定', ovGrpTill: '帳房', ovGrpTillSub: '目標、收支及待辦數目',
    st_dispatch: 'Zero 安排今日工作', st_work: 'Zero 用 AI 工具做事', st_accept: '創辦人驗收',
    workLevelL: '工作強度', idleNote: '目前沒有 Zero 在工作。', offlineNote: '連線中斷：保留最後紀錄，不代表即時工作。',
    viewDesk: '查看待決事項', openL: '開啟', mainL: '主線', clickDetail: '點擊看詳情', moreTasks: '項更多', milestoneL: '里程碑', metL: '達成', viewing: '正在查看', allL: '全部',
    scopeStatus: '此里程碑任務：進行中 {a} · 等待 {b} · 已交付 {c}', offlineStatus: '回報待核實 · 保留最後紀錄', offlineFocus: '連線中斷 · 保留最後紀錄', idleFocus: '目前沒有 Zero 在工作', unlinkedFocus: '個 AI 對話在做未登記的工作', taskUpdated: '任務更新',
    humanHandoff: '已收到你的決定 · 交 Zero 團隊', awaitConfirm: '待你確認', stageClearEyebrow: '里程碑已達成', nextStage: '進入下一個里程碑',
    sessionDetailL: 'AI 對話詳情', nameL: '名稱', latestReqL: '最新請求', lastActiveL: '最後活動', stateL: '狀態', subCountL: '協助的助手數目', linkedTaskL: '對應任務', noName: '讀取不到名稱', noReq: '讀取不到最新請求', notRegistered: '未登記', taskDetailL: '任務詳情', ownerL: '負責', msL: '所屬里程碑', explainL: '說明',
    ms_planned: '未開始',
    searchL: '搜尋紀錄', pageL: '第 {a} 頁 · 共 {b} 頁', prevL: '上一頁', pageNextL: '下一頁', logYou: '你', logAI: 'Zero', teamLegendL: '工作狀態圖例', signalL: '信號', footRev: '狀態更新', footRead: '最後讀回', footVersion: '版本',
    allWork: '所有工作', otherWork: '其他工作', otherWorkSub: '未連到里程碑的工作', currentL: '目前位置', fullPath: '查看完整路徑圖', stripTitle: '業務路徑', tasksN: '{n} 項任務', noScopeTasks: '此檢視沒有任務', stationN: '第 {n} 個里程碑',
    waitedL: '最早一項已等', answerNowL: '現在作答', parallaxHint: '移動滑鼠可微調視角',
    // 即時微動畫（規劃書 4.7 (3)；每秒本機時鐘重算，唔打網路）
    skipToContent: '跳至內容',
    nextRunL: '下次 Zero 開工', cdHMS: '{h} 小時 {m} 分 {s} 秒後', cdMS: '{m} 分 {s} 秒後', cdSoon: '即將開工', startsTodayL: 'Zero 今日工作 {a}／{b} 次', minutesTodayL: '今日用時 {n} 分鐘', costTodayL: '費用約 US${x}', spark24L: '近 24 小時事件',
    sessionsL: 'AI 對話', subagentsL: '協助的助手', tasksL: '任務', tasksSub: 'Zero 團隊安排',
    unlinkedWork: '未登記的工作', unlinkedHint: '這個 AI 對話正在工作，但不是 Zero 團隊安排的工作',
    observeNone: '未接觀測來源', observeRestricted: '暫時讀不到 AI 對話狀態', notWorking: '不算工作中',
    litL: '工作連結', particlesL: '工作提示', noWorkNow: '沒有工作進行中 · 等下一次 Zero 開工 {t}', noWorkPlain: '目前沒有 Zero 在工作', workingNow: '{n} 個 AI 對話工作中，另有 {m} 個助手協助',
    eventStream: '即時事件流', eventObserved: '觀測 · 不入紀錄', eventEmpty: '尚無新紀錄 · 最後讀回 {t}', lastRead: '最後讀回 {t}', eventNote: '事件行只由紀錄新事件或 AI 對話狀態轉變新增',
    idxTitle: '分類索引', pendingGlobal: '全局 {n} 項待決', observeFolders: '觀察中的工作資料夾',
    folderUnnamed: '未命名資料夾', sessionUnnamed: '未命名', observeRestrictedEvent: '觀測來源讀取受限',
    observePathInvalid: '請提供要加入的資料夾位置。', observePathMissing: '找不到這個資料夾，請重新提供位置。', observeFolderGone: '這個資料夾已不在觀察範圍。',
    observeRetired: '第一版不提供觀察本機 AI 對話；運作環只顯示 Zero 團隊的工作。', observeOffText: '觀測已關閉', observeNoneText: '本機 AI 對話：未接觀測來源', observeNoFolders: '未登記資料夾',
    observeRestrictedText: '暫時讀不到 AI 對話狀態；不影響 Zero 工作，稍後會自動再試。', observeOkText: '已加入 {n} 個資料夾', observeTimedOut: '暫時未能讀取',
    observeAdd: '加入資料夾', observeAddHint: '加入你和 Zero 一起工作的資料夾，這裏便會顯示該處 AI 對話的工作狀態。', observeNameL: '顯示名稱（可留空）',
    warnCode: 'Zero 文字含內部用語：{name}', warnColloquial: 'Zero 文字含口語字：{name}', markInternal: '含內部用語',
    docBlue: '紅藍對打藍方', docRed: '紅藍對打紅方', docRebuttal: '紅藍對打藍方反駁', docJudge: '紅藍對打裁判', docStrengthen: '紅藍對打轉強卡',
    observeRemove: '移除', observeOff: '關閉觀測', observeOn: '開啟觀測', observePending: '有 {n} 項更改等待套用', observeSaved: '已收到，稍後生效',
    hostShell: 'Zero 團隊', processingL: '處理中',
    // 慶祝特效三級（只由創辦人確認過的真實事件觸發）
    taskDelivered: '交付確認', objectiveDone: '條件達成', stageClear: '里程碑達成', celebrateL: '你確認發生的事',
    revising: 'Zero 修改中', fbWaitPaused: 'Zero 已暫停，恢復後才修改', fbWaitSetup: 'AI 工具未能使用，未開始修改（見系統頁）', revised: '修改版', revisedFail: '未能修改 · 可在原卡片按「要修改」再交一次', runGone: '這份產出可能已移動，請按「立即讀回」更新頁面後再試。', fbFailed: '未能記錄你的意見（內容仍在框內）',
    oppKind: '類別', oppWindow: '時間窗', oppFirst: '第一步測試', nextStepL: '本週建議', materialL: '準備材料', lastRealL: '最近真實行為', rehearsalTag: '演練 · 不算證據',
    brainEmpty: '未有生意大腦資料', brainOverview: '五項總覽', brainProgress: '推進', viewBrain: '查看生意大腦',
    practiceGo: '練習', practiceLastReview: '最近一次覆盤',
    // 紅藍對打：辯論舞台同轉強（設計稿 2026-10-27）
    stage: '辯論舞台', matchN: '第 {n} 場', notEvidenceDebate: '辯論結果不是證據',
    sideBlue: '藍方', sideRed: '紅方', sideJudge: '裁判', sideRebuttal: '藍方反駁', sideStrengthen: '轉強',
    ph_responded: '已回應', ph_preparing: '準備中', ph_blue: '藍方發言', ph_red: '紅方攻擊', ph_rebuttal: '藍方反駁', ph_judge: '裁判判定', ph_done: '完場', ph_strengthening: '轉強中', ph_reattack: '再攻中', ph_adopt: '待你採用', ph_adopted: '已採用', ph_failed: '未完成',
    tp_business: '整體生意', tp_strategy: '策略或路線', tp_pricing: '收費或資助', tp_partner: '伙伴提案', tp_pitch: '簡報', tp_milestone: '里程碑',
    // 完場以下新排法（創辦人 2026-12-20 10:4x 樣圖、15:1x 用 A）
    wgVerdictK: '裁判一句結論', wgTodo: '你要做的事', wgTodoNone: '這場沒有要你做的事', wgAdoptToday: '採用今日可做 · {n} 件', wgDecideDir: '決定方向 · {n} 條', wgRespondedLine: '你已回應這場 · 查看',
    wgThree: '這場最重要的三件事', wgThreeLead: '每件只寫一次；測試及何時停按開才看。', wgThing1: '最傷的一點', wgThing2: '你可能漏看的事', wgThing3: '下一步做甚麼', wgThing3Today: '下一步做甚麼 · 今日可做', wgDirection: '方向',
    wgFoldTest: '看測試及何時停', wgFoldBlind: '看其餘及紅方新路線', wgFoldToday: '看結果怎樣判斷及其餘今日可做', wgFoldJudgeNext: '看裁判原來的下一步', wgRedRoute: '紅方補充的新路線', wgOtherBlind: '紅方另外指出', wgOtherToday: '其餘今日可做',
    wgYouDecided: '你已定', wgJudgeNext: '裁判原來的下一步', wgWrittenBefore: '寫於你作答之前',
    wgYourAnswer: '你已答：{answer}', wgTodoTasks: '已採用的今日可做還有 {n} 件未做完，做完在下面按「記低結果」', wgThreeStale: '重判改了判決：最傷的一點已按現時判決排；其餘內容是重判前寫的，可能已過時', wgRejectReason: '原因：{reason}', wgSeeToday: '看你對今日可做的答案', wgSeeDirs: '看你對方向的答案', wgKindToday: '今日可做', wgKindDir: '方向', wgKindDecision: '決定',
    wgMap: '藍方 {n} 個論點的結果', wgMapLead: '按結果分組；每點一行，按一下看全文及紅方怎樣攻擊。', wgGroupN: '{name} · {n} 點', wgGroupNone: '這場沒有一點{name}。', wgUnjudged: '未判', wgReplayPoint: '在擂台重播這點', wgPointN: '第 {n} 點',
    wgRest: '其他紀錄', wgRestLead: '需要時才打開。', wgAnswered: '你已答的 {n} 題', wgAnsweredSum: '你選了', wgOtherRisks: '其餘風險 · {n} 項', wgAssumptions: 'Zero 建議的假設變動 · {n} 項', wgAssumptionsSum: '未確認，你可改', wgNumbers: '數字細節', wgCriteriaDetail: '判決準則及詳細紀錄',
    scoreboard: '記分牌', vStand: '站得住腳', vHurt: '被找到弱點', vFall: '被推翻', nextFix: '先改', nextPatch: '先補一步', nextGo: '照做', nextFixHelp: '有致命弱點或事實錯誤', nextPatchHelp: '有弱點，會阻住這一站', nextGoHelp: '照原定計劃做', tierFatal: '致命', tierOk: '可以接受', tierNice: '錦上添花', tierCount: '{n} 擊：致命 {a} · 可以接受 {b} · 錦上添花 {c} · 不成立 {d}', scoreRules: '計分：站得住腳計 2 分、被找到弱點計 1 分、被推翻計 0 分。', attackStats: '攻擊：高 {high} · 中 {medium} · 低 {low}', blueRate: '藍方論點經得起質疑的比例', redHitRate: '紅方質疑成立的比例', noHitRate: '未有命中紀錄',
    evDist: '對方做到哪一步分佈', overallL: '裁判總評', deltaL: '較上場', verifiedL: '外部事實核實', verifiedNone: '未有核實紀錄', verifiedOffline: '這場辯論未有上網查證，外部事實未經核實',
    keyMoments: '關鍵時刻', km_unmentioned: '藍方沒提的事', oppSoon: '兩星期內', km_fall: '一擊倒下', km_top: '最傷', km_firstJudge: '（首判時）', sup_none: '這個弱點現時沒有已排定的一步', sup_planChange: '想改計劃', sup_rejectedHead: '你已不採用的一步：', arena_taskDone: '已做完', arena_discussBtn: '和 Zero 討論', card_rejected: '今日可做：你已不採用{reason}，這個弱點現時沒有已排定的一步', card_cancelled: '今日可做：原定一步「{what}」已取消，這個弱點現時沒有已排定的一步', routeNoMatch: '你的選擇沒有對上任何一條路線，可在「想改計劃」另選', arena_taskCancelled: '待辦已取消', km_blind: '盲點', km_flip: '反轉', km_missed: '遺漏的路線',
    seatAll: '全部身份', seatView: '這個身份如何看你的生意', seatCares: '最在意', seatPain: '攻擊最痛的身份',
    refuteByL: '見到甚麼證據會推翻', failureL: '失敗情境', landedOk: '攻擊成立', landedPart: '部分成立', landedNo: '不成立',
    st_admit: '承認', st_refute: '推翻', st_partial: '部分承認', rejudged: '重判',
    rolesLine: '三方模型', sameProvider: '同一服務商', strategiesRoutes: '路線與策略', redAdded: '紅方補充',
    strengthenCards: '轉強卡', h_fix: '修正', h_flip: '反轉做優勢', h_test: '先驗證', h_watch: '接受並監察',
    cardFrom: '來源', cardCritique: '批評', judgeSaidL: '裁判判定', whyThisL: '為何這樣處理', changesL: '生意模式改動', beforeL: '改前', afterL: '改後', advantageL: '新賣點或合作機會',
    assumptionsL: '假設變化', routeImpactL: '對路線的影響', testL: '第一步（今日或聽日）', successL: '成功訊號', costHoursL: '估計 {n} 小時',
    reattackL: '再攻結果', roundN: '第 {n} 輪', notReattacked: '未再攻',
    cs_proposed: '擬議', cs_adopted: '已採用', cs_changed: '已改為先驗證', cs_rejected: '不採用', askFirstL: '必須先問',
    acceptedL: '暫時接受（不出卡）', modelRevision: '生意模式修訂草案', noStrengthen: '未有轉強',
    respond: '回應這場', adoptCards: '採用轉強', rematch: '再打一場', replayAll: '重播', nextAct: '下一幕', autoPlay: '自動播放', skipToEnd: '跳到結果',
    founderL: '你的回應', agreeL: '同意裁判', disagreeL: '不同意', founderEvidence: '你提供的真實證據', founderChallenge: '你挑戰裁判', matchList: '全部場次',
    // AI 先做自己做得到嘅測試（規劃書 3.15）
    testByL: '測試由誰做', tb_ai: 'Zero 自己做', tb_founder: '要你做', tb_approval: '要你批准', aiCheckedN: 'Zero 已經查了：{n} 項（觀察 {a} · 外部事實 {b}）',
    aiNotChecked: 'Zero 未查', aiNotCheckedTime: 'Zero 未查：時限不足', lblObs: '觀察', lblFact: '外部事實', readOnL: '查閱 {d}', minutesL: '{n} 分鐘',
    brainEmptyHint: '提交公司資料後，Zero 會由生意體檢開始。', brainTrialMissing: '找不到指定的試驗資料夾。',
    nextPendingReview: '待你驗收',
    sysVersionL: '版本', sysUpdateL: '更新方法'
  };

  // 公司概覽嘅欄名：由格式（plan）決定
  var field = {
    'G1': '目前目標', 'G1.endsOn': '目前目標期限',
    'G2': '短期目標', 'G2.endsOn': '短期目標檢查日',
    'G3': '怎樣才算有進展', 'G4': '目前進展', 'G5': '下一個對外動作', 'G6': '負責人',
    'G7': 'Zero 可自行處理的事', 'G8': '經營節奏', 'G9': '產品或服務的要求與特色', 'G10': '業務線數目',
    'milestone.event': '里程碑事件', 'milestone.actor': '決策者', 'milestone.witness': '見證人',
    'milestone.evidence': '證明方式', 'milestone.deliveryCondition': '完成標準', 'milestone.targetDate': '目標日期',
    'depth.1': '對方同意的原因', 'depth.2': '決策方式與所需時間', 'depth.3': '前置條件',
    'depth.4': '常見失敗原因', 'depth.5': '日期依據'
  };

  // 舊紀錄入面嘅舊名稱：顯示時換成新名，免得同一樣嘢有兩個名
  var legacy = [
    ['現實輸入', '交給 Zero 的事'], ['本季目標', '目前目標'],
    ['照 Zero 建議（先咁計住，到期再問）', '採用建議（暫定，到期再問）'], ['Zero 照你嘅答案繼續做', 'Zero 按答案跟進'], ['Zero 繼續：', 'Zero 跟進：'],
    ['公司一頁', '公司概覽'],
    ['已收到你嘅答案', '已收到答案'], ['已收到你嘅確認', '已收到確認'],
    ['已記低你嘅修改同次序', '已記錄修改與次序'], ['記低你嘅修改同次序', '記錄修改與次序'],
    ['已記低你嘅答案', '已記錄答案'], ['記低你嘅答案', '記錄答案'], ['記低你嘅確認', '記錄確認'],
    ['排緊隊，即刻開始', '排隊中'], ['路上每一站嘅次序', '里程碑路線次序'], ['其餘內容', 'Zero 已擬好的其他內容'], ['照 AI 建議（先咁計住，到期再問）', '採用建議（暫定，到期再問）'], ['AI 照你嘅答案繼續做', 'Zero 按答案跟進'], ['AI 繼續：', 'Zero 跟進：']
  ];

  function fmt(s, v) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return v && v[k] != null ? v[k] : m; }); }
  // 0.45.0 T3c
  Object.assign(ui, {
    t3SendingWait: '正在送出，請稍候。',
    t3QueuedAfterFailure: '已保留待記的新進展，請先處理未能送出的草稿。',
    t3GeneralConflict: '「交給 Zero」框已有未送出內容，請先送出或取消，再記下{next}的新進展；如這段亦關於{next}，可在框內按 @ 加入。',
    t3MinutesUnlinked: '這次會整理成會議紀錄，不會連到{actor}。',
    t3ActorRejected: '對象可能已被合併或無法使用；可移除對象後再送出。',
    t3RemoveActorRetry: '移除對象後再送出', giveMentionLabel: '選聯絡人', giveMentionNone: '沒有相符的聯絡人；可照常寫名字。', giveMentionFail: '未能讀取聯絡人名單，可照常寫名字。', giveAbout: '關於：', giveAboutRemove: '移除{n}', giveAboutMax: '每次最多選 5 位；要加這位，請先在下面移除其中一位。', giveAboutText: '「請 Zero 做一件事」「想改計劃」只用你寫的文字；名字已寫在上面，不會另外連上聯絡人。'
  });

  // 0.45.0 Q7
  Object.assign(ui, {
    qcLink: '不用再問', qcCardLink: '這題不用再問', qcCardHint: '事情已處理或內容已過時時使用；不會更改任何紀錄。',
    qcAskReason: '這 {n} 題不用再問？', qcExplain: '收起後不會更改任何紀錄，也不會採用 Zero 的建議；之後可以在「已收起」取回再答。',
    qcReason: '原因：', qcHandled: '事情已處理', qcStale: '內容已過時', qcCancel: '取消', qcUndo: '還原',
    qcDone: '原因：{reason}。沒有更改任何紀錄；想 Zero 記下結果，可在頁頂「交給 Zero」說一句。',
    qcByYou: '你在 {date}收起 · {reason}', qcByZero: 'Zero 收起 · {reason}', qcFounderNoDate: '你收起 · {reason}',
    qcPartial: '部分題目未能收起：{reason}', qcUndoPartial: '以下題目未能取回：{reason}', qcRejected: '本次沒有收起任何題目。未能收起：{questions}。{reason}',
    qcEventClosed: '你收起了 {n} 題（{r}）', qcEventReopened: '你取回了一題：{t}',
    qcUseSkip: '確認單的項目請用「不採用」。', qcNotAllowed: '題目要由你親自決定，不能收起。'
  });

  // 0.45.0 A7
  Object.assign(ui, {
    qcReloaded: '題目已有變動，已重新載入', qcDoneCount: '✓ 已收起 {n} 題',
    qcClosedTitle: '已收起 · {n} 題', qcClosedNote: '你標示不用再問的題，以及 Zero 因已有較新問題或現有紀錄而收起的題；需要可以取回再答',
    qcRemaining: '其餘 {n} 題', qcViewAll: '全部查看', qcBatchRejected: '這一批沒有收起：{questions}。{reason}',
    a6OtherActor: '另一個對象，加入聯絡人，類別：', a6SuppCancelled: '已取消等候補充，內容已保留，可重新送出。',
    // 0.45.0 C01a
    mnyNoEvidenceN: '{n} 筆未有證據'
  });

  // 0.45.0 C01b
  Object.assign(ui, {
    practiceListGo: '前往情景演練',
    
   
  });

  // 0.45.0 C01c
  Object.assign(ui, {
    nextDoneHint: '已把「{t}」放入「交給 Zero」。請補一句結果，例如對方怎樣回應，再按「送出給 Zero」。',
    fbBackTo: '返回{p}'
  });

  // 認證未通過時的修正指引。
  Object.assign(ui, {
    certFixRestrictions: 'AI 工具的限制設定不完整：請輸入 {cmd} 更新 CrewZero，再按重試。',
    certFixOutside: '請按重試；如 AI 工具仍可寫入資料夾以外，請輸入 {cmd} 更新 CrewZero，使 AI 工具恢復使用限制設定。',
    certFixSettings: '請按重試；如 AI 工具仍可修改權限設定，請輸入 {cmd} 更新 CrewZero。',
    certFixNetworkNeutral: '未能證實 AI 工具無法直接連接網址：請輸入 {cmd} 更新 CrewZero，再按重試。',
    certFixNetworkLocal: 'AI 工具可連接本機位址，並不安全：請輸入 {cmd} 更新 CrewZero，使 AI 工具恢復使用限制設定，再按重試。',
    certFixNetworkOnline: 'AI 工具可連接外網，並不安全：請輸入 {cmd} 更新 CrewZero，使 AI 工具恢復使用限制設定，再按重試。',
    certFixUnpaired: '未能證實 AI 工具被拒絕讀寫 CrewZero：請輸入 {cmd} 更新 CrewZero，再按重試。',
    certFixExternalNeutral: '未能證實 AI 工具的限制設定有效，或檢查期間出現許可以外的工具操作：請輸入 {cmd} 更新 CrewZero，再按重試。',
    certFixExternalWeb: 'AI 工具可使用讀寫工作資料夾及網上讀取以外的工具，並不安全：請輸入 {cmd} 更新 CrewZero，再按重試。',
    certFixExternalOffline: 'AI 工具可使用網上搜尋或外部工具，並不安全：請輸入 {cmd} 更新 CrewZero，再按重試。',
    certFixLan: 'AI 工具可連接私人網段（例如家用路由器或區域網絡內的電腦），並不安全：請輸入 {cmd} 更新 CrewZero，使 AI 工具恢復使用限制設定，再按重試。',
    certFixFailure: '認證程序未能完成，請重試；如問題持續，請輸入 {cmd} 更新 CrewZero。',
  });

  // 0.45.0 U06
  Object.assign(ui, {
    u06Voices: '各對象的說法', u06Against: '反面紀錄',
    u06Sources: '來自 {n} 份紀錄', u06NoSources: '此前的改動未有紀錄'
  });

  // 0.45.0 F03
  Object.assign(ui, {
    f03WithdrawSmall: '記錯了？撤回這次輸入',
    f03Open: '更正這次輸入', f03Menu: '更正這次輸入（原文會保留，不會刪除）',
    f03Date: '改日期', f03DateNote: 'Zero 會用新日期重新和現有紀錄比較。',
    f03Type: '改類型', f03TypeNote: '改類型前，Zero 會先檢查這次的改動；可以繼續時，會還原可還原的改動，並把類型改為新類型。這次新增的紀錄會先取消，並在新的一張確認單逐項列出，預設保留（要做的事、聯絡人、款項保留時只記為一句備註；Zero 按新類型再提的會照新類型處理）。這次對原有紀錄的更改會還原，回饋卡有列出。需要你先處理的事項會列出。',
    f03Withdraw: '撤回', f03WithdrawNote: '把這次寫入的改動還原；之後被其他資料改過的，會列出給你逐項決定。',
    f03DateHint: '改日期後，Zero 會用新日期和現有紀錄重新比較：結果不變的照舊；結果有變的會列出給你決定，不會自動改。',
    f03DateUnknown: '記不起確實日子', f03DateRequired: '請選擇確實日期後再送出。', f03CurrentDate: '現在記錄的日期：{date}',
    f03WithdrawTitle: '撤回「{title}」？', f03WithdrawEffect: '這次寫入的改動會還原到寫入之前；新增的事項及聯絡人改為「已取消」，紀錄保留。之後被其他資料改過的，會列出給你逐項決定。',
    f03Money: '由這次輸入入帳的收支會作廢，可以在「業績報告」取消作廢。', f03Original: '原文保留在「紀錄」的輸入清單，標為「已撤回」。想改一兩句，可以撤回後用頁頂「交給 Zero」再交一次。',
    f03Queued: '已交給 Zero 處理。', f03Timeout: '暫時未能讀取處理結果，請稍後查看。', f03Done: '處理完成。', f03Restored: '已還原的項目', f03Affected: '以下事項請逐項檢查或決定。',
    f03Before: '這次輸入之前', f03Wrote: '這次輸入改為', f03Now: '現在', f03Keep: '保留現在的值', f03Restore: '還原到這次輸入之前', f03Empty: '未有紀錄'
  });

  // 0.45.0 F03r3
  Object.assign(ui, {
    f03RestoredBefore: '已還原到這次輸入之前',
    f03RestoredCancelled: '新增的事項已改為取消',
    f03RestoredVoided: '收支已作廢，可在業績報告取消作廢'
  });
  // 0.45.0 V4
  Object.assign(ui, {
    mnyRecordsAll: '全部'
  });
  // 0.45.0 F09r2
  Object.assign(ui, {
    f09NoteLabel: '補充一句（可選）',
    amItemHint: '這類答案已記入相關項目，如要更改，請直接在該項目更正。',
    amItemTarget: '前往業務路徑定目標日', amItemAssumption: '前往生意大腦更正級別',
    amItemTask: '前往看板', amItemNext: '前往看板改期或取消',
    amItemPeople: '前往聯絡人', amItemFeedback: '查看這次輸入', amItemPending: '前往待決事項'
  });
  // 0.45.0 B10
  Object.assign(ui, {
    b10InputFixPending: '更正或撤回輸入（處理中）',
    b10NotePending: '交給 Zero 的事（處理中）'
  });
  // 0.45.0 F09r3
  Object.assign(ui, {
    amR3ContactWait: 'Zero 會在 14 日後再次詢問。',
    amR3Watch: '可在下一次每週訪問回答新數字。',
    amR3Alias: '別名暫時未能更改。',
    amR3Unknown: '這題目前不能更正，請查看相關資料。',
    amR3Task: '前往業務路徑的日程取消這項工作',
    amR3Next: '前往下一個對外動作，改期、取消或設新動作'
  });
  // 0.45.0 R2
  Object.assign(ui, {
    r2EditTitle: '修改紀錄', r2EditReasonExample: '例如：漏計運費',
    r2VoidDone: '已作廢「{record}」。', r2VoidIncome: '本月收入已不計這一筆。',
    r2UndoOneMonth: '這次匯入的 {n} 筆 {month}紀錄會全部作廢{impact}。'
  });
  // 0.45.0 R6
  Object.assign(ui, {
    r6PeopleSkip: '如要把這個名字加入聯絡人，可在頁頂「交給 Zero」寫一句。',
    r6Stale: '這份問題已更新，請重新載入後再答。'
  });
  // 0.45.0 R1b
  Object.assign(ui, {
    r1bDateSave: '改為 {date}',
    r1bDateNote: '例如其實是 11 月 12 日發生；Zero 會用新日期重新和現有紀錄比較。',
    r1bRestoredCount: '✓ 已撤回，{n} 項已還原',
    r1bAffectedCount: '{n} 項未有自動還原：有連結的可按連結到該頁處理',
    r1bAffectedMilestone: '{n} 項未有自動還原：有連結的可按連結到該頁處理（例如里程碑在業務路徑按「未完成」）',
    f03NextMilestoneKept: '「{m}」在上一站完成後自動開始，其後你改過它，所以沒有自動退回未開始；請到業務路徑決定。',
    f03MilestoneGone: '這一項在這次輸入之前屬於里程碑「{m}」，該里程碑已封存或停做，不能自動還原到它之下；留給你決定。',
    f03MilestoneKept: '里程碑「{m}」的「已完成」與下一個對外動作同由這次輸入改動，其中一項未能自動還原，所以兩者都留給你決定。',
    f03ActionWithMilestone: '這個動作屬於里程碑「{m}」，而「{m}」的「已完成」未能一併還原；兩者都留給你決定，免得動作掛在已完成的里程碑之下。',
    r1bSheetSummary: '{n} 行。確認後要改其中一行，請撤回，再補充或改好後重新交給 Zero。'
  });
  // UX-b：表格及時間線字句
  Object.assign(ui, {
    formMust: '要你作答', formMustTail: ' ・ 約 {m} 分鐘 ・ ',
    formOptional: '可再補充', formOptionalTail: ' ・ 不答也可以 ・ 約 {m} 分鐘 ・ ',
    formDone: '已全部答完', formDoneTail: ' ・ 按底部「完成」送出 ・ ',
    hubNote: '說明（{n} 句）', tlFirst: 'Zero 做了甚麼', tlFirstTail: ' ・ 這裏只作紀錄',
    tlFailed: '上次工作失敗', tlFailedTail: ' ・ 要你看看原因', tlLater: '之後'
  });
  // 0.45.0 R5
  Object.assign(ui, {
    r5Progress: '已答 {a}／{m} · 題目有「不對」時，可按此展開其他選項',
    r5Resume: '歡迎回來。你上次答到第 {last} 題，答案仍在這部裝置；現在由第 {n} 題繼續。',
    r5Suggested: '（Zero 建議）'
  });
  // 0.45.0 R7
  Object.assign(ui, {
    r7ViewOriginal: '看原文', r7InGive: '已放入頁頂框'
  });
  // 0.45.0 R8
  Object.assign(ui, {
    r8PlanScope: 'Zero 擬好的改動（{n} 題）', r8PlanScopeHint: '即時生效或帶風險的題須先作答；其餘未作答而有建議的題，會按 Zero 建議送出',
    r8PlanProgress: 'Zero 擬好的改動：已答 {a}／{n}'
  });
  // 0.45.0 R10
  Object.assign(ui, {
    reqRelatedTask: '與現有工作「{t}」相關'
  });
  // 0.45.0 R12
  Object.assign(ui, {
    f03VoiceKept: '這次輸入只記錄了對方的說法，已保留作紀錄；如需更正，可在生意大腦該假設更正級別。'
  });
  // 0.45.0 R14
  Object.assign(ui, {
    inputFixTypeBlocked: '未能改類型：這次輸入寫入的部分內容未能自動還原（其後已有改動，或原本所屬的里程碑已封存）。請在這次輸入的回饋卡按「更正這次輸入」→「撤回」，處理後再重新交給 Zero。'
  });
  // 0.45.0 R15
  Object.assign(ui, {
    r15TypeBlockedList: '以下項目未能自動還原，所以未能改類型：',
    r15WithdrawChanged: '這一項在這次輸入之後，又被其他資料改過；自動還原會蓋過較新的改動，所以留給你決定。',
    r15GraspConfirmed: 'Zero 的理解',
    r15AutoLead: '只加紀錄、不改現況，所以不用你確認：',
    r15QuestionSet: '這份問卷'
  });
  // 0.45.0 R19
  Object.assign(ui, {
    r19NoteExample: '例如：陳師傅答應每月加供 10 公斤，報價每公斤 HK$165。'
  });
  // 0.45.0 R25
  Object.assign(ui, {
    r25ActorOtherNoKind: '另一個對象，加入聯絡人',
    r25SimilarNow: '聯絡人中已有名稱相近的對象「{n}」，請重新選擇。'
  });
  // 0.45.0 R26
  Object.assign(ui, {
    f03AliasKept: '「{alias}」已記為「{actor}」的別名，撤回不會移除這個別名。',
    r26ViewNewer: '看較新那張單',
    r26ClosedNote: 'Zero 因已有較新的確認單而收起的項目，不用作答；可在較新那張單查看。',
    r26AllSuperseded: '這張確認單的項目已由較新的確認單取代，不用作答。'
  });
  // 0.45.0 R27
  Object.assign(ui, {
    f03NewerClosed: '原本被這次輸入取代的「{title}」沒有恢復；如原本的說法仍然正確，請在頁頂「交給 Zero」再交一次。',
    sheetElsewhereDropped: '另一次輸入（{d}）亦提到「{t}」，內容未有寫入；如需要，請在頁頂「交給 Zero」再交一次。',
    sheetSupersededNote: '「{t}」已由較新的確認單取代，請在該單確認。'
  });
  // 0.45.0 R28
  Object.assign(ui, {
    sheetMoneyIssue: '附件「{file}」不是這次交來的附件（這次的附件：{files}），所以這筆款項未能記入。可到業績報告按「記一筆」補記。'
  });
  // 0.45.0 R29
  Object.assign(ui, {
    r29TermSimilar: '常用名稱表已有「{n}」，兩個寫法可能指同一個名稱。',
    r29TermOtherNoKind: '另一個名稱，加入常用名稱表',
    r29ExistingTerm: '其實是表內已有的名稱？'
  });
  // 0.45.0 R32
  Object.assign(ui, {
    f03TermKept: '「{title}」已加入常用名稱表，撤回不會移除；如不需要，可在名稱表刪除。',
    r32LinkedSimilar: '這一行連到的新對象與聯絡人中已有的人相似，請先在該新對象那一行重新選擇，再選這一行。'
  });
  // 0.45.0 R33
  Object.assign(ui, {
    r33DoneKept: '「交給 Zero」框已有未送出內容，已為你保留。請先送出或取消，再按「已完成」記下「{t}」的結果。'
  });
  // 0.45.0 R35
  Object.assign(ui, {
    r35MoneyCheck: '這筆款項的資料未能與原文核對（例如金額或日期），所以未有記入。可到業績報告按「記一筆」補記。',
    r35MoneyAmount: '未能在原文找到這筆款項的金額數字，所以未有記入。請核對後再交給 Zero，或到業績報告按「記一筆」補記。'
  });
  // 0.45.0 R37
  Object.assign(ui, {
    inStWithdrawn: '已撤回',
    r37StepWithdrawn: '已撤回這次輸入',
    r37Reverted: '已還原',
    r37NotReverted: '其餘 {n} 項未能自動核對是否已還原，請核對上面各項的現況。',
    r37WithdrawnNone: '這次輸入沒有寫入任何改動。',
    r37LineWithdrawn: '已撤回這次輸入',
    r37LineAllReverted: '這次的改動已全部還原',
    r37AnsAccept: '照 Zero 建議',
    r37AnsSkip: '不採用',
    r37AnsRetarget: '改為更新另一項',
    r37AnsOther: '已作答'
  });
  // 0.45.0 R37b
  Object.assign(ui, {
    r37bFixGone: '這次輸入的狀態已經改變（例如已撤回），這項更正未能進行；頁面將重新讀取最新紀錄。'
  });
  // 0.45.0 R39
  Object.assign(ui, {
    r39AnsEdit: '修改建議內容'
  });
  // 0.45.0 R46
  Object.assign(ui, {
    r46OlderActor: '{a}在 {d}{where}的說法較舊，未有寫入「{t}」；現時的紀錄來自 {c}。',
    r46Older: '{d}{where}的說法較舊，未有寫入「{t}」；現時的紀錄來自 {c}。',
    r46OlderNewer: '{d}{where}的說法「{x}」比{now}舊，所以未有寫入。',
    r46OlderUnsure: '{d}{where}的說法「{x}」未能確定是否較新，所以未有取代已有的待確認建議。'
  });
  // 0.45.0 R49
  Object.assign(ui, {
    r49NowOne: '請先回答這條會即時生效的題目：{q}',
    r49RiskOne: '請先回答這條帶有風險的題目：{q}',
    r49Many: '尚有 {n} 題會即時生效或帶有風險，請先作答。'
  });
  // 0.45.0 R54
  Object.assign(ui, { r54NoParent: '業務路徑' });
  // 0.45.0 R61
  Object.assign(ui, { r61KeptTag: '已保留', r61KeptNote: '另 {n} 項只記錄了說法或來源，已保留作紀錄。' });
  // 0.45.0 R62
  Object.assign(ui, { r62Busy: '正在等待這次更正的結果，其他更正入口暫時停用。' });
  // 0.45.0 R66
  Object.assign(ui, { r66GoTo: '前往該題' });
  // 內部工程術語（畫面唔可以出現）：G 編號、英文內部字、檔案路徑或檔名、中文內部字。
  // 路徑只認：磁碟路徑、兩層或以上嘅斜線路徑、內部資料夾開頭；日子（11/23）、A/B 唔算。
  var JARGON = /\b(?:G(?:10|[1-9])|run|sandbox|ledger|bind|purposeKey|artifacts?|receipt|json|schema|founderNext|tentative|id)\b|[A-Za-z]:\\[^\s，。、；：「」（）]*|(?:[\w.-]+\/){2,}[\w.-]+|\b(?:out|data|work|sandbox|ledger|founder|archive)\/[\w./-]*|[^\s，。、；：「」（）]+\.(?:md|json|js|mjs|html|txt)\b|帳本|沙盒|外殼|轉接層/gi;
  // AI 腔：段落開頭嘅客套、收尾總結、主動提議、空泛形容詞同口號（「好的」「當然」只喺段落開頭先算）。
  var AI_TONE = /(?:^|\n)[ \t>#*-]*(?:(?:好的|當然)[，,！!：:。]|以下是|以下係)|很高興|總結來說|總括而言|綜上所述|總而言之|希望對你有幫助|希望以上|如有需要|如有任何問題|隨時告訴我|隨時話我知|我可以幫你|需要我[^。！？?\n]{0,20}[嗎?？]|全方位|一站式|無縫|賦能|極致|革命性|顛覆|打造|助力|引領|卓越|領先|創新驅動|生態圈|閉環|抓手|痛點|賽道/g;
  // 創辦人睇到嘅文字（2026-10-28 創辦人定）：唔可以有內部代號、章節符號、不完整日期、英文欄位名、級數數字
  // 自足檢查（規劃書 3.1 (7)、4.10）：英文字母同數字按整詞比對，所以 4G、英文字片段唔算；完整日期（2026-10-27）、選項標號（A／B／C、1／2／3）唔算。
  // 對方做到哪一步：級數數字（零級、2 級）同機器值（guess、said、did、paid、stuck）都唔可以出現喺畫面文字。
  // J4-1（SYN-G5-10，規則 R5 日期已凍結，只加最窄的排除）：「10-15 個客戶」「3-12 公斤」一類範圍後面緊接數量單位，不當作日期（plain-lib 換日期亦用同一個排除）
  var QTY_AFTER = '\\s*(?:個|位|間|家|名|人|件|份|次|款|項|張|天|日|晚|月|年|小時|分鐘|分|秒|元|蚊|港元|港幣|%|成|倍|歲|包|杯|盒|箱|袋|瓶|罐|支|條|粒|斤|公斤|克|kg|g\\b|ml|毫升|公升|單|批|頁|字|公里|km|米)';
  // 嚴重缺陷 G4-12：「一級市場」「三級跳」一類行業複合詞不是證據級。數字加「級」後面緊接其他漢字即當複合詞；後面是標點、結尾、空格，或「的、證（據）、升到」一類才當證據級（偵測及 plain-lib 替換共用）
  var LEVEL_OK = '(?:證據|水平|左右|[的、了嗎呢或和及與至到升降變轉提為是後前以但而就才仍未並時不也都再還即需要可已之且嘅係同])';
  // 「二級及三級市場」「一級或二級供應商」：經連接詞接另一個複合詞時整組當複合詞
  var LEVEL_TAIL = '(?!方程|別|(?!' + LEVEL_OK + ')[\\u4e00-\\u9fff]|\\s*[及和或與至到]\\s*[零一二三四0-4]\\s*[級级](?!' + LEVEL_OK + ')[\\u4e00-\\u9fff])';
  var CODE = /\b[BRSHTMDCP]\d{1,3}\b|\b[tmfa]\d{1,3}\b/g, SECTION = /§/g, PART_DATE = new RegExp('(?<![\\d\\/-])(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])(?![\\d-])(?!' + QTY_AFTER + ')', 'g'),
    FIELD = /\b[a-z]+[A-Z][A-Za-z]*\b|\b[a-z]+_[a-z_]+\b/g, LEVEL = new RegExp('[零一二三四][級级]' + LEVEL_TAIL + '|\\b[0-4]\\s*級' + LEVEL_TAIL + '|\\b(?:guess|said|did|paid|stuck)\\b|未有人講過|有人講過|有人做過|有人付出代價|冇咗會痛', 'g');
  // 名稱表例外清單：普通英文字（品牌、產品名），英文欄位名比對唔計
  var PLAIN_EN = ['iPhone', 'iPad', 'iOS', 'macOS', 'iCloud', 'eBay', 'eCommerce', 'eLearning'];
  // 聲稱字句清單（規劃書 4.10 改寫步）：改寫句唔可以加入原句冇嘅呢啲字句
  var CLAIM_WORDS = ['已簽', '已批准', '已完成', '已確認', '已付', '已同意', '已採用', '已落實', '已成交'];
  // 提示句式建議（2026-10-28 試走）：只有創辦人知道的事，AI 寫「要你提供」「請填寫……」之類當建議；照建議等於交提示句。
  // 外殼見到就改為「不知道／稍後提供」選項（規劃書 4.10 每題必有建議）。
  var PLACEHOLDER = /^(?:要|需要|待)(?:你|您)?(?:提供|確認|填寫|補充|補上)|^(?:未知|不詳|待定|待填|待補|TBD|X{2,}|＿+|_+)[。.]?$|請(?:你|您)?(?:直接|自行|先)?(?:填寫|填上|填入|輸入|提供|補充|寫出|寫下|寫明|簡述|列出|告知)|請按(?:你|您)的實際|^我(?:自己|會)?(?:在回答欄|在答案欄)?(?:填寫|寫明|補上|提供)/;
  // 改一格的講法只在這裏：題目、結果句、時間線及紅藍對打頁共用。舊場次沒有寫明換哪一段（new），照舊寫改前 → 改後
  function cellChange(x) {
    if (x.new === undefined) return (x.before || '—') + ' → ' + x.after;
    var k = ['add', 'replace', 'remove'].indexOf(x.how) >= 0 ? x.how : x.old ? (x.new ? 'replace' : 'remove') : 'add', more = k === 'replace' && x.new.indexOf(x.old) === 0 ? x.new.slice(x.old.length).replace(/^[；，、。\s]+/, '') : '';
    return fmt(ui['cvChange_' + (more ? 'after' : k)], { old: x.old, new: more || x.new });
  }
  function isPlaceholder(s) { return typeof s === 'string' && PLACEHOLDER.test(s.trim()); }
  // 語氣檢查例外（2026-11-11 創辦人定「改回原名加例外」）：只放行商業模式卡這兩個行內通稱的完整名稱；句子中其他「一站式」「極致」照樣擋下
  var TONE_OK_NAMES = ['一站式方案', '極致奢華'];
  function toneText(s) { return TONE_OK_NAMES.reduce(function (t, n) { return t.split(n).join(new Array(n.length + 1).join('　')); }, s); }
  // 網址是出處，不是內部路徑或欄位名（J2 根修 P1：之前多段路徑的網址被當資料夾路徑，用字改寫把出處網址刪走）
  var URL_RE = /(?:https?:\/\/|www\.)[^\s，。、；：「」『』（）()<>|\]\[]+/g;
  function styleIssues(s) {
    var result = [], plain = String(s || '').replace(URL_RE, ' ');
    [[JARGON, 'jargon'], [AI_TONE, 'tone'], [COLLOQUIAL, 'colloquial'], [CODE, 'code'], [SECTION, 'section'], [PART_DATE, 'date'], [FIELD, 'field'], [LEVEL, 'level']].forEach(function (pair) {
      pair[0].lastIndex = 0;
      var text = plain; if (pair[1] === 'tone') text = toneText(text);
      var m; while ((m = pair[0].exec(text))) if (!(pair[1] === 'field' && PLAIN_EN.indexOf(m[0]) >= 0)) result.push({ kind: pair[1], term: m[0] });
    });
    return result;
  }
  // 口語字嘅書面語代稱：長詞先換；有歧義嘅字（例如作連接詞嘅「同」、「仲」）唔換，只記警告
  var COLLOQUIAL_ALIAS = [
    ['一句話講盤生意', '一句話說明這門生意'], ['成盤生意', '整體生意'], ['講盤生意', '說明這門生意'], ['呢盤生意', '這門生意'], ['這盤生意', '這門生意'], ['盤生意', '門生意'],
    ['最弱三個位置', '最薄弱的三個環節'], ['最弱三個位', '最薄弱的三個環節'], ['最平', '成本最低'], ['連住', '連接'], ['未諗到', '未想到'],
    ['唔係', '不是'], ['唔使', '不用'], ['唔好', '不要'], ['而家', '目前'], ['點樣', '如何'], ['點解', '為何'], ['邊個', '誰'], ['邊度', '哪裏'], ['幾時', '何時'], ['幾多', '多少'],
    ['佢哋', '他們'], ['呢個', '這個'], ['嗰個', '那個'], ['呢啲', '這些'], ['嗰啲', '那些'],
    ['嘅', '的'], ['咗', '了'], ['唔', '不'], ['冇', '沒有'], ['喺', '在'], ['佢', '他'], ['睇', '看'], ['揀', '選'], ['諗', '想'], ['搵', '找'], ['俾', '給'], ['畀', '給'], ['啲', '些'], ['嚟', '來'], ['嘢', '東西']
  ];
  function deColloquial(s) {
    s = String(s == null ? '' : s);
    COLLOQUIAL_ALIAS.forEach(function (p) { s = s.split(p[0]).join(p[1]); });
    return s.replace(/(?<![關聯維])係/g, '是');
  }
  // 對方做到哪一步（規劃書 3.3）：帳本存機器值 guess|said|did|paid|stuck、辯論檔存數字 0–4；畫面只顯示五級名稱。舊紀錄嘅舊字眼照認。
  var EV_KEYS = ['guess', 'said', 'did', 'paid', 'stuck'], EV_OLD = { none: 0, '未發生': 0, '未有人講過': 0, '有人講過': 1, '有人做過': 2, '有人付出代價': 3, '冇咗會痛': 4 };
  function evIndex(v) {
    if (v == null || v === '') return -1;
    var s = String(v).trim();
    if (/^[0-4]$/.test(s)) return Number(s);
    if (EV_KEYS.indexOf(s) >= 0) return EV_KEYS.indexOf(s);
    if (EV_OLD[s] != null) return EV_OLD[s];
    for (var i = 0; i < 5; i++) if (dash['ev_' + i] === s) return i;
    return -1;
  }
  function evName(v) { var i = evIndex(v); return i < 0 ? String(v == null ? '' : v) : dash['ev_' + i]; }
  function evKey(v) { var i = evIndex(v); return i < 0 ? '' : EV_KEYS[i]; }
  var TODO_ICON = { decision: '◆', blocking: '◆', path: '◆', acceptance: '✓', action: '☑', interview: '☎', inbox: '✉', order: '⇅', trial: '⏱', question: '？', autoStop: '■' };
  var feedback = {
    response: 'https://docs.google.com/forms/d/e/1FAIpQLScnJzUP1-pt5IfWE29x8URA9fJpVBvgji4vHHdj12wIb2zRgA/formResponse',
    support: 'https://buymeacoffee.com/adamchan',
    fields: { rating: 'entry.1027496376', text: 'entry.1058314200', quote: 'entry.2002874024', email: 'entry.206807714', usage: 'entry.1048061819' },
    open: '給意見', supportText: '支持 CrewZero', question: 'CrewZero 對你有幫助嗎？', ratings: ['有幫助', '一般', '沒有幫助'],
    text: '想告訴我們的一句話（最有用的地方，或卡住的地方）', quote: '可以引用這句話（不具名）', quoteYes: '可以，不具名', quoteNo: '不可以', email: '電郵（如想我們回覆）',
    preview: '會送出這些內容', usage: '使用情況', send: '送出', required: '選一個評分或寫一句話便可以送出。', sent: '已在新分頁送出。看到「已收到」便完成。', blocked: '瀏覽器擋了新分頁，意見未送出。請容許這個網址開新分頁（彈出式視窗）後再按一次「送出」。', close: '關閉', dismiss: '不用了',
    stages: ['尚未開始', '已告訴 Zero', '公司概覽已確認', '示範資料'], tools: { claude: TOOLS.claude.label, codex: TOOLS.codex.label, agy: TOOLS.agy.label }, unset: '未設定', stageLabel: '階段', versionLabel: '版本', toolLabel: '工具',
    prompts: [{ key: 'overview', text: '第一份公司概覽已確認。給 Zero 一句意見？', days: 0 }, { key: 'fortnight', text: '用了兩星期。給 Zero 一句意見？', days: 14 }, { key: 'firstFlag', text: '你插下了第一面旗。給 Zero 一句意見？' }]
  };
  feedback.view = feedback.response.replace(/formResponse$/, 'viewform');
  var N = {
    // 各頁網址的唯一定義：頁頭導覽（desk.js）及 30 秒看懂園區地圖「去這一頁」都讀這一份；ext（延伸功能）第一版收起，舊網址由伺服器轉回公司現況
    pageHref: { pending: '/', inputs: '/dashboard/log?f=inputs', meetings: '/dashboard/log?f=meetings', company: '/proofread.html', overview: '/dashboard', brain: '/dashboard/brain', path: '/dashboard/path', money: '/dashboard/money', ext: '/dashboard/ext', team: '/dashboard/team', log: '/dashboard/log?f=inputs', system: '/dashboard/system' },
    celebration: { firstFlag: '第一面旗', date: '{month} 月 {day} 日', grade: '對方做到哪一步：', nextGrade: ' → 下一步：', nextStage: ' → 下一個里程碑：', quote: 'Zero 陪你走到這裏了。下一步繼續。', close: '關閉', track: '對方做到哪一步的進度' },
    feedback: feedback,
    TODO_ICON: TODO_ICON, ui: ui, dash: dash, field: field, legacy: legacy, JARGON: JARGON, AI_TONE: AI_TONE, styleIssues: styleIssues, LEVEL_TAIL: LEVEL_TAIL, QTY_AFTER: QTY_AFTER, evName: evName, evKey: evKey, EV_KEYS: EV_KEYS, CLAIM_WORDS: CLAIM_WORDS, isPlaceholder: isPlaceholder, cellChange: cellChange, deColloquial: deColloquial, COLLOQUIAL_ALIAS: COLLOQUIAL_ALIAS, EV_OLD_NAMES: ['未有人講過', '有人講過', '有人做過', '有人付出代價', '冇咗會痛'],
    // 只有 Word、Excel、PowerPoint 的檔案算 Office（字句只寫這三種）；.pages、.numbers、.key、.odt、.rtf 等歸入「其他」
    // 附件判定與未能讀取的固定字句（只在這裏定義）：新格式（docx、xlsx、pptx 及其變體）由本機程式轉成文字；舊格式（doc、xls、ppt 及其變體）讀不到
    fileExt: function (file) { var m = /[^\\/]\.([A-Za-z0-9]+)$/.exec(String(file == null ? '' : file)); return m ? m[1].toLowerCase() : ''; },   // 與伺服器 path.extname 同一判法：無副檔名、以點開頭的檔名都當沒有副檔名（嚴重缺陷 N1-05）
    // imgs：現用 AI 工具讀圖的能力（伺服器 certInfo 交回，P18-b）：all＝Claude Code 照舊；nogif＝Codex、Antigravity（讀得到圖時）不交 .gif；none＝讀不到圖
    // 頁碼清單合併連續的頁：[1,2,3,5] → 「1 至 3、5」（回饋卡用）
    pageRanges: function (list) {
      var out = [], a = null, b = null;
      (list || []).slice().sort(function (x, y) { return x - y; }).forEach(function (p) { if (a === null) { a = b = p; } else if (p === b + 1) { b = p; } else { out.push(a === b ? String(a) : a + ' 至 ' + b); a = b = p; } });
      if (a !== null) out.push(a === b ? String(a) : a + ' 至 ' + b);
      return out.join('、');
    },
    fileJudge: function (file, imgs) {
      var e = N.fileExt(file);
      if (/^(docx|docm|dotx|dotm|xlsx|xlsm|xltx|xltm|pptx|pptm|potx|potm|ppsx|ppsm)$/.test(e)) return ui.attJudgeNew;
      if (/^(doc|dot|xls|xlt|xlsb|ppt|pot|pps)$/.test(e)) return ui.attJudgeOld;
      if (e === 'pdf' && imgs === 'nogif') return ui.attJudgePdfImg;   // P18c：讀圖的整包工具（Codex、Antigravity）收轉圖頁
      if (/^(pdf|md|txt|csv)$/.test(e)) return ui.attJudgeFull;
      if (/^(png|jpe?g|webp|gif)$/.test(e)) return imgs === 'none' || (imgs === 'nogif' && e === 'gif') ? ui.attJudgeImgNo : ui.attJudgeImg;
      return ui.attJudgeOther;
    },
    // code：轉換失敗的原因代碼（too-big、corrupt、encrypted、其他）；舊格式固定提示另存為新格式
    unreadReason: function (file, code) {
      var e = N.fileExt(file), v = { page: ui.giveTitle };
      if (/^(docx|docm|dotx|dotm|xlsx|xlsm|xltx|xltm|pptx|pptm|potx|potm|ppsx|ppsm)$/.test(e)) return fmt(code === 'too-big' ? ui.unreadReasonTooBig : code === 'corrupt' ? ui.unreadReasonCorrupt : code === 'encrypted' ? ui.unreadReasonPassword : ui.unreadReasonConvert, v);
      return fmt(/^(doc|dot|xls|xlt|xlsb|ppt|pot|pps)$/.test(e) ? ui.unreadReasonOffice : e === 'pdf' ? ui.unreadReasonPdf : ui.unreadDefaultReason, v);
    },
    // 版本顯示（SSOT/REQUIREMENTS.md 第六節）：比對用的伺服器版本（ask-lib.mjs SERVER_VERSION）不帶階段字樣；
    // 頁底及系統頁顯示時才加上階段。需求清單所列旅程全部走通並獲准發佈時，把 versionStage 改為空字串。
    versionStage: '',   // R-4（2026-12-03）：第一版發佈前凍結時去掉「開發中」；發佈仍另行授權，未獲准即改回 '開發中'
    versionText: function (v) { var s = String(v == null ? '' : v).replace(/^[a-z-]+-(?=\d)/, ''); return s && N.versionStage ? s + '（' + N.versionStage + '）' : s; },
    t: function (key, v) { return fmt(ui[key] != null ? ui[key] : key, v); },
    d: function (key, v) { return fmt(dash[key] != null ? dash[key] : key, v); },
    // 秒數換成「約 n」（唯一換算處）：少於 55 秒以 10 秒為單位，其餘四捨五入到半分鐘
    about: function (sec) {
      sec = Number(sec) || 0;
      if (sec < 55) return '約 ' + Math.max(10, Math.round(sec / 10) * 10) + ' 秒';
      var half = Math.round(sec / 30);
      return '約 ' + Math.floor(half / 2) + (half % 2 ? ' 分半' : ' 分鐘');
    },
    // 紅藍對打「現在到哪裏」（介面表 B18b）：把 turnOf 的狀態變成字句，頂圖一句、擂台頁、場次頁都用它。
    // 交回的 run＝要計時的工作：只在 Zero 正在做這一步時才有；輪到用戶時沒有，畫面不再計時（Zero 可能仍在收尾）
    // ctx.work＝頁頭的工作狀態（沒有給即不聲稱 Zero 正在做）；ctx.id＝場次編號；ctx.live＝直播已讀到的件數；ctx.waited＝這一步已等了多少秒仍未開始
    debateTurn: function (t, ctx) {
      ctx = ctx || {}; t = t || {};
      var run = ctx.work && ctx.work.running, mine = !!run && run.kind === 'debate' && run.ref === ctx.id && run.debatePass !== 'restep', match = '/#/debate/' + (ctx.id || ''), ask = t.packId ? '/#/ask/' + t.packId : match;
      var at = !t.step ? '' : fmt(t.half === 2 ? (t.round > 1 ? ui.turnStepR : ui.turnStep2) : ui.turnStep1, { step: t.step, total: t.total, round: t.round }), name = at + (ui['dp_' + t.pass] || '');
      if (t.act === 'zero') {
        var n = Number(ctx.live) || 0, had = t.pass === 'blue' ? [n && fmt(ui.turnLiveBlue, { n: n })] : t.half === 1 ? [t.claims && fmt(ui.turnClaims, { n: t.claims }), t.pass === 'red' ? n && fmt(ui.turnLiveRed, { n: n }) : t.attacks && fmt(ui.turnAttacks, { n: t.attacks, high: t.highs }), t.pass === 'rebuttal' && n && fmt(ui.turnLiveReb, { n: n }), t.skip && ui.turnSkip]
          : [t.claims && fmt(ui.turnClaims, { n: t.claims }), t.attacks && fmt(ui.turnAttacks, { n: t.attacks, high: t.highs }), t.cards && fmt(ui.turnCards, { n: t.cards })];
        var base = { kind: 'zero', seconds: t.seconds, usual: fmt(ui.turnUsual, { time: N.about(t.seconds) }), basis: had.filter(Boolean), next: t.half === 1 ? ui.turnNext1 : t.pass === 'rejudge' && !t.strengthen && !t.cards ? ui.turnNextEnd : ui.turnNext2, line: name, state: name };
        if (mine) { base.run = run; base.line = base.state = at + (t.written ? ui.turnWritten : ui['turnDo_' + t.pass] || ''); return base; }
        if (t.paused) { base.line = base.state = name + ui.turnPaused; base.next = ui.turnNextPaused; base.go = { href: '/dashboard/system', text: ui.turnGoSystem }; return base; }
        if (ctx.work) base.state = name + (run ? fmt(ui.turnBusy, { label: run.label || ui.turnBusyAny }) : Number(ctx.waited) > 90 ? ui.turnLate : ui.turnSoon);
        return base;
      }
      if (t.act === 'failed') { var f = name + ui.turnFailed; return { kind: 'you', line: f, state: f, next: t.waitingAI ? ui.turnNextAI : t.rerun ? ui.turnNextRerun : ui.turnNextNoRerun, go: t.waitingAI ? { href: '/dashboard/system', text: ui.turnGoSystem } : { href: match, text: ui.turnGoMatch } }; }
      if (t.act !== 'respond' && t.act !== 'adopt') return null;
      if (t.reply === 'sent') return { kind: 'sent', line: ui.turnSent, state: ui.turnSent, next: ui.turnSentNext };
      var respond = t.act === 'respond', go = { href: ask, text: respond ? ui.turnGoRespond : ui.turnGoAdopt };
      if (t.reply === 'failed') return { kind: 'you', line: ui.turnReplyFailed, state: ui.turnReplyFailed, next: ui.turnReplyFailedNext, go: go };
      if (t.reply === 'snoozed') { var z = fmt(ui.turnSnoozed, { date: t.until }); return { kind: 'wait', line: z, state: z, next: ui.turnSnoozedNext, go: go }; }
      var s = respond ? ui.turnRespond : ui.turnAdopt;
      return { kind: 'you', line: s, state: s, next: !respond ? ui.turnAdoptNext : t.strengthen ? fmt(ui.turnRespondNext, { time: N.about(t.later) }) : ui.turnRespondEnd, go: go };
    },
    // 商機出處（J4 過關核對，創辦人 2026-12-15 揀 A）：網站名由程式照網址印出，加掃描日期；不用 Zero 自寫的機構名。
    // 舊紀錄存的 Zero 文字一律不用，只認其中「只經搜尋摘要」「連結未能開啟」兩個標註。外殼存檔、交給 Zero、卡片文字及畫面都用這一處。
    oppSite: function (url) { try { return /^https:\/\//.test(String(url || '')) ? new URL(url).hostname : ''; } catch (e) { return ''; } },
    oppSource: function (o, at) {
      var host = N.oppSite(o && o.url), s = String(o && o.source || ''), d = /^\d{4}-\d{2}-\d{2}/.test(String(at || '')) ? String(at).slice(0, 10) : '';
      if (!host) return '';
      return host + (d ? fmt(ui.oppSourceDate, { d: d }) : '') + [ui.sourceSearchOnly, '（' + ui.linkBroken + '）'].filter(function (f) { return s.indexOf(f) >= 0; }).join('');
    },
    // 出處標籤（J4 過關核對根修，創辦人 2026-12-15 揀 A）：字眼及樣式只在這裏；order 由弱至強（一條含幾欄或引多條時取最弱）。
    // 誰屬哪一級只由 debate-lib.mjs pageItemSource 按紀錄定；畫面只按字眼查表，不猜。
    SRC: {
      order: ['read', 'ai', 'ok', 'doc', 'you'],
      you: { text: '你原話', cls: 'src-you' }, doc: { text: 'Zero 按文件預填 · 你已確認 · 未能核對原句', cls: 'src-ok' },
      ok: { text: 'Zero 建議 · 你已認同', cls: 'src-ok' }, ai: { text: 'Zero 建議 · 未確認', cls: 'src-ai' }, read: { text: 'Zero 解讀', cls: 'src-read' },
      unverified: { text: '出處未經核對', cls: 'src-read' }, cited: { text: '引自公司概覽', cls: '' }
    },
    // J4 單元 A（需求 G04 判決字眼統一）：判決資料值照名稱表字顯示；辯論核對警告在顯示時轉白話（舊場次已存成字串）
    verdictName: function (v) { return ({ '企得住': dash.vStand, '受傷': dash.vHurt, '倒下': dash.vFall })[v] || String(v == null ? '' : v); },
    // 論點結果的字眼（唯一入口）：判決規則 3 的判決帶 nextStep 就用下一步字眼（創辦人 2026-12-20 揀丙），否則照舊判決字眼
    claimLabel: function (v) { var k = v && v.nextStep; return k === 'fix' ? dash.nextFix : k === 'patch' ? dash.nextPatch : k === 'go' ? dash.nextGo : v ? ({ '企得住': dash.vStand, '受傷': dash.vHurt, '倒下': dash.vFall })[v.verdict] || String(v.verdict == null ? '' : v.verdict) : ''; },
    warnPlain: function (w) { var s = String(w == null ? '' : w); if (s === '假設編號不存在，已清空') return dash.warnBadAssumption; return s.replace(/論點 B(\d+)/g, '論點 $1'); },
    zeroLabels: function (s) { return String(s == null ? '' : s).replace(/\bAI (建議|解讀|推斷|估計|判斷)/g, 'Zero $1'); },
    fix: function (s) { s = String(s == null ? '' : s); legacy.forEach(function (p) { s = s.split(p[0]).join(p[1]); }); return s; },
    colloquial: function (s) { return String(s || '').match(COLLOQUIAL) || []; },
    isColloquial: function (s) { return N.colloquial(s).length > 0; }
  };
  N.setTool = function (id) { if (TOOLS[id]) tool = id; return tool; };
  N.tool = function () { return tool; };
  N.toolLabel = function (id) { return toolOf(id).label; };
  N.cmd = function (skill, id) { return cmdOf(skill, id); };
  var live = {
    reopenDesk: open, reopenDashboard: open,
    errNet: function () { return '未能連上電腦上的 CrewZero：CrewZero 可能已停止運作，你的資料完好。' + open() + '，再按一次。'; },
    errGeneric: function () { return '電腦上的 CrewZero 未能處理這次要求。請重新整理這一頁再試一次；仍然失敗，' + open() + '。'; },
    err_origin: function () { return '這次要求來自未配對的頁面，未有處理。' + open() + '，在新開的頁面再按。'; },
    sysBrainMissing: function () { return '找不到先前指定的參考資料夾。' + open() + '重新開啟。'; },
    err_server: function () { return '電腦上的 CrewZero 處理時出錯，原因已記錄。請先到首頁查看這次要求是否已完成，不要重複送出；如未完成，' + open() + '重新開啟後再處理。'; },
    failNet: function () { return '未能連上 CrewZero。' + open() + '即可重新開啟；已重新開啟，請按「重新載入」。'; },
    stoppedDesk: function () { return '目前未能連接 CrewZero。請確認電腦已開機；用手機時請連接與電腦相同的 Wi-Fi。如仍未恢復，' + open() + '。'; },
    stoppedDashboard: function () { return '目前未能連接 CrewZero。請確認電腦已開機；用手機時請連接與電腦相同的 Wi-Fi。如仍未恢復，' + open() + '。'; },
    noPassDesk: function () { return '請在 ' + toolOf().label + ' 對話輸入 ' + cmdOf('dashboard') + '，系統會重新打開已配對的頁面。'; },
    noPassDashboard: function () { return '請在 ' + toolOf().label + ' 對話輸入 ' + cmdOf('dashboard') + '，系統會重新打開已配對的頁面。'; },
    ideateHasOverview: function () { return '公司概覽已就緒。想和 Zero 一起想，請在 ' + toolOf().label + ' 對話輸入 ' + cmdOf('discuss') + '，或說「和 Zero 討論」；要補充資料，可在頁頂「交給 Zero」補充。'; },
    aiModelFallback: function () { return '原定的 AI 模型暫時無法使用，已改用 {model}。工作照常進行；如持續出現，請在 ' + toolOf().label + ' 輸入 ' + cmdOf('update') + ' 更新 CrewZero。'; },
    sysUpdateHow: function () { return '請在 ' + toolOf().label + ' 輸入 ' + cmdOf('update') + ' 更新 CrewZero。'; },
    rhythmSchedulerMissing: function () { return '找不到自動開工所需程式。請在 ' + toolOf().label + ' 輸入 ' + cmdOf('update') + ' 更新 CrewZero，再試一次。'; },
    intro_minutes_run: function () { return '在已安裝 CrewZero 的項目開 ' + toolOf().label.replace(/ /g, '\u00a0') + '，輸入：'; },
    intro_minutes_term: function () { return toolOf().label; },
    minutesClaude: function () { return cmdOf('minutes'); }   // 需求 P14：會議指令只在叫法表定義；鍵名沿用，教學卡及複製鍵都讀它
  };
  Object.keys(live).forEach(function (k) { Object.defineProperty(ui, k, { get: live[k], enumerable: true, configurable: true }); });
  var offline = function () { return '連線中斷：' + open() + '。'; };
  Object.defineProperty(dash, 'offline', { get: offline, enumerable: true, configurable: true }); Object.defineProperty(dash, 'rejected', { get: offline, enumerable: true, configurable: true });
  g.SOS_NAMES = N;
  if (typeof module === 'object' && module.exports) module.exports = N;
})(typeof globalThis !== 'undefined' ? globalThis : this);
