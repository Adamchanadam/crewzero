# 排程轉接層

每日自動開工由已開啟的 CrewZero 伺服器負責：它按經營節奏檢查，錯過排定時間會在 24 小時內補做一次（只補最近一次；當日已開過工就不補）。install-schedule.mjs 只記錄或收回創辦人的批准，不登記任何作業系統工作。

| 動作 | 命令 | 結果 |
|---|---|---|
| 印說明 | node adapters/scheduler/install-schedule.mjs | 不寫入 |
| 開啟每日自動開工 | --register | 寫入 data/ledger/schedule.json 的 mode: "server" 批准紀錄；若伺服器未開，首次打開 CrewZero 後才生效 |
| 讀回 | --status | 第一行 JSON：ok、mode、帳本的上次實際結果、伺服器是否開着、下次時間 |
| 移除 | --remove | 先收回批准，再清走舊版可能登記過的「登入電腦時自動打開」（一律查系統本身，新舊兩個登記名都清）；清不到時保留「已停用」標記，以失敗結束 |

- **登入電腦時自動打開：**第一版不提供，登記的程式已刪（2026-12-17），只保留清走的能力。
- **批准紀錄只由本檔寫：**伺服器只讀不寫，移除後不會被寫回來。
- **測試：**設定 SOS_SCHED_CMD=tests/prototype/lib/fake-schtasks.mjs 只記錄命令，絕不碰真排程。
