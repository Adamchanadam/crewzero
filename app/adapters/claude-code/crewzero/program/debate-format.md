# 紅藍對打檔案格式（原型用；同試驗資料夾 wargame/FORMAT.md 一致，加幾個可選欄）

所有檔用 UTF-8、欄位固定、一句一欄；`|` 分隔嘅係只可以揀其中一個。檔案未出現即代表嗰一方未完成。辯論、反駁、裁判、轉強全部屬「Zero 建議 · 未確認」或「Zero 解讀」，唔算證據；只有真實客戶、伙伴或付款者嘅行為先可以令證據級上升。

證據級（0–4）：0 假設、1 口頭表示、2 實際行動、3 付出成本、4 形成依賴。來源只可以寫：「概覽 P3」（引 `confirmed-page.md` 行首 `[P3]` 那一條；最多三條，例如「概覽 P3、P7」）、「外部 [n]」（n 係 `sources.json` 已登記或者本檔 `sources` 新列嘅編號；幾個來源寫「外部 [1]、[2]」）、「Zero 解讀」；一句同時用到公司概覽及網上資料，就並列寫「概覽 P3、外部 [1]」。外殼存檔後，`source` 會換成標籤，所引概覽原文在 `sourceRefs`，外部編號在 `sourceExt`。不寫「你原話」或章節名：誰說的由程式按紀錄標。`[P3]` 一類編號只寫在來源欄，不寫入論點、攻擊或反駁的句子。

## blue.json（藍方：最強但誠實嘅論證）

```json
{ "thesis": "一句話主張", "whyNow": "一句",
  "claims": [ { "id": "B1", "topic": "付款|採購|價錢|渠道|交付|競爭|時間窗|擴展|需要|其他", "claim": "一句", "evidence": 0, "source": "概覽 P3｜外部 [n]｜Zero 解讀", "assumptionIds": ["H1"] } ],
  "strategies": [ { "id": "S1", "name": "短名", "summary": "一句", "upside": "一句", "firstTest": "一句", "success": "一句", "stop": "一句" } ],
  "admittedWeaknesses": [ { "claimId": "B3", "text": "一句：藍方自己承認嘅弱點" } ],
  "sources": [ { "n": 1, "title": "…", "url": "…", "readOn": "YYYY-MM-DD" } ] }
```

上限：論點 6 條、策略 2 條；自認弱點至少 2 條（原型要 `claimId`，畫面用嚟搵「盲點」）。

## red.json（紅方：幾個席位逐點攻擊）

```json
{ "blindAttacks": [ "一句：未讀 blue.json 前寫、不指向任何論點嘅攻擊" ],
  "suggestedSeat": { "name": "建議下場加入嘅身份", "why": "一句" },
  "attacks": [ { "id": "R1", "claimId": "B1", "persona": "席位名（照 topic.md）", "attack": "一句", "failureScenario": "一句：點樣失敗", "refuteBy": "一句：見到乜證據就推翻呢個攻擊", "severity": "高|中|低", "source": "概覽 P3｜外部 [n]｜Zero 解讀" } ],
  "strategyAttacks": [ { "strategyId": "S1", "attack": "一句", "severity": "高|中|低" } ],
  "missedStrategy": { "name": "短名", "summary": "一句：藍方漏咗嘅路線" },
  "seats": [ { "persona": "席位名", "cares": "一句：呢個身份最在意乜", "interests": "利益", "fears": "怕失去", "criteria": "判斷準則", "changeMind": "甚麼會改變立場", "counterpartId": "對象編號或空" } ],
  "sources": [ { "n": 3, "title": "…", "url": "…", "readOn": "YYYY-MM-DD" } ] }
```

上限：攻擊 12 條；每條論點至少一條攻擊；`seats` 必須覆蓋全部席位。`blindAttacks` 必填 1–3 條（冇就整份唔收）；`suggestedSeat` 冇就填 null。

## rebuttal.json（藍方反駁，只限全場：只對「高」攻擊，每條一句，唔加新論點）

```json
{ "rebuttals": [ { "attackId": "R4", "stance": "認低威|推翻|部分", "text": "一句", "evidence": "概覽 P3｜外部 [n]｜無" } ],
  "sources": [ { "n": 3, "title": "…", "url": "…", "readOn": "YYYY-MM-DD" } ] }
```

## judge.json（裁判：核實、逐條判）

```json
{ "verdicts": [ { "claimId": "B1", "reason": "一句（評語）", "urgency": "現在|以後", "factWrong": false } ],
  "ending": { "today": [ { "weakness": "一句", "claimIds": ["B1"], "attackIds": ["R1"], "step": { "who": "你", "what": "一件事", "when": "今日|聽日", "minutes": 30 }, "checks": [ { "finding": "一句解讀", "n": 1, "quote": "原頁逐字一句" } ], "options": [ "候選做法一句" ], "passLine": "及格線（Zero 建議，你可改）", "ifs": [ { "see": "做完見到…", "then": "就…" }, { "see": "…", "then": "…" } ] } ],
    "strategy": [ { "title": "一句", "attackIds": [ "R1" ], "why": "一句", "changes": { "kind": "path|canvas", "text": "業務路徑改乜", "cell": "客戶群|對方的問題|現有替代方案|價值主張|渠道|客戶關係|收入|關鍵資源|關鍵活動|關鍵伙伴|成本", "old": "要換走嗰段原文", "new": "新寫法" }, "cost": "一句", "risk": "一句", "firstStep": 1, "checks": [] } ] },
  "attackVerdicts": [ { "attackId": "R1", "landed": "成立|部分|不成立", "tier": "致命|可以接受|錦上添花（不成立唔寫）", "note": "一句" } ],
  "overall": "一句總評",
  "factChecks": [ { "n": 1, "ok": true, "note": "一句：已核實或者點解未能核實" } ],
  "routes": [ { "id": "S1", "name": "短名", "recommended": true, "why": "一句", "redScore": "高|中|低|未評分", "firstTest": "一句", "stop": "一句" } ],
  "founderDecisions": [ { "question": "一句", "attackIds": [ "R1" ], "options": [ "A …", "B …" ], "recommend": "A", "why": "一句", "risk": "一句具體後果", "checks": [] } ],
  "assumptionChanges": [ { "change": "一句：改後的假設內容", "label": "Zero 建議 · 未確認" } ],
  "sources": [ { "n": 3, "title": "…", "url": "…", "readOn": "YYYY-MM-DD" } ] }
```

`factChecks` 係原型多出嘅可選欄（畫面「外部事實核實」用）。`ending.today` 按最傷次序排，排第一就係最傷：名次、「最大風險」清單由外殼照呢度推出，唔使另寫。要你決定嘅事最多三條；每項 `founderDecisions` 必須寫 `risk`，說明不作或作出該決定的具體後果。

改生意模式一格（`strategy` 嘅 `changes`、轉強卡嘅 `changes` 同一寫法）：只寫要改嗰一段，其餘原文由外殼照紀錄保留，唔使再寫。
- `old`：喺 `confirmed-page.md` 嗰一格逐字抄要換走嗰一段，只抄要改嗰幾個字或者嗰一句，一個字、一個標點都唔好改；原文仍然啱、只係加多一句，就留空。
- `new`：換上去嘅寫法，或者要加嗰一句，用書面語，最多 150 字，唔寫編號；只刪走唔補，就留空。
- `old` 同原文對唔上，外殼就唔會寫入，創辦人要自己改。唔好為咗加一句而抄成格換走，原有嘅事實會冇咗。

`checks`（`today`、`strategy`、`founderDecisions` 同一格式，每項最多三個，冇用到網上事實就留空）：`n` 係來源編號；`quote` 由原頁逐字抄一句（原文語言，唔好翻譯、唔好刪改、唔好自己駁句）；`finding` 係你對呢句嘅解讀，要連原頁嘅條件同範圍一齊寫（邊類人、邊段時間、排第幾）。外殼會用 `quote` 對原頁，對到就連所屬標題同整段印畀創辦人睇，對唔到會照實寫明。

## rejudge.json（重判：創辦人挑戰之後，只可以改指定嘅論點，最多三條）

```json
{ "verdicts": [ { "claimId": "B5", "reason": "一句：有冇改判、點解", "urgency": "現在|以後", "factWrong": "只可寫 false（取消原判的事實屬錯）；唔使取消就唔寫" } ],
  "attackVerdicts": [ { "attackId": "R7", "landed": "成立|部分|不成立", "tier": "致命|可以接受|錦上添花（不成立唔寫）", "note": "一句" } ],
  "sources": [ { "n": 4, "title": "…", "url": "…", "readOn": "YYYY-MM-DD" } ] }
```

## strengthen.json（轉強：藍方模型出卡）

```json
{ "cards": [ { "id": "T1", "rank": 1, "handling": "修正|反轉做優勢|先驗證|接受並監察", "whyThis": "一句：點解揀呢個處理方式",
      "changes": [ { "cell": "客戶群|對方的問題|現有替代方案|價值主張|渠道|客戶關係|收入|關鍵資源|關鍵活動|關鍵伙伴|成本|產品要求|外部角色", "old": "要換走嗰段原文", "new": "新寫法" } ],
      "advantage": "一句（反轉時：新賣點或合作機會；其他為空）",
      "routeImpact": [ { "milestoneId": "里程碑編號", "change": "delay|retarget|add|retire|trial|newLine|none", "detail": "一句" } ],
      "recommend": "採用|改為先驗證|不採用" },
    { "id": "T4", "claimId": "B2", "handling": "接受並監察", "whyThis": "一句：回應創辦人點解唔同意", "changes": [], "advantage": "", "routeImpact": [], "recommend": "採用" } ],
  "sources": [ { "n": 4, "title": "…", "url": "…", "readOn": "YYYY-MM-DD" } ] }
```

`rank` 係 `judge.json` 結局 `today` 嘅次序（第一張寫 1）；創辦人唔同意裁判嘅論點改寫 `claimId`。論點、攻擊、批評、裁判判定同第一步由外殼照紀錄印，唔使寫。`routeImpact` 最多一項。其他欄（未出卡嘅弱點、修訂草案、狀態）都由外殼出。任何欄都唔可以寫證據級。

## reattack-red.json（紅方再攻：每張卡一條）

```json
{ "attacks": [ { "cardId": "T1", "persona": "一句：邊個身份", "attack": "一句", "severity": "高|中|低" } ],
  "sources": [ { "n": 4, "title": "…", "url": "…", "readOn": "YYYY-MM-DD" } ] }
```

## reattack-judge.json（裁判判卡）

```json
{ "verdicts": [ { "cardId": "T1", "landed": "成立|部分|不成立", "tier": "致命|可以接受|錦上添花（不成立唔寫）", "reason": "一句" } ],
  "sources": [ { "n": 4, "title": "…", "url": "…", "readOn": "YYYY-MM-DD" } ] }
```
