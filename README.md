# CrewZero（零號隊員）

CrewZero 是陪 startup founder 一起闖關的 AI。Zero 是你的軍師，由一句構思開始，陪你一關一關走。

CrewZero 在你的電腦上運行，給已在用 Claude Code、Codex 或 Antigravity 的創辦人與小團隊。Zero 團隊先替你整理資料、上網查證，並把要你決定的事列成題目；見客、收款、簽約仍由你決定和去做。

- 介紹頁：https://adamchanadam.github.io/crewzero/
- 每個版本改了甚麼：[版本說明](https://github.com/Adamchanadam/crewzero/releases)

## 你需要

Windows 電腦、[Node.js](https://nodejs.org)（免費程式），以及已安裝並登入的 Claude Code、Codex 或 Antigravity 其中一款（用你自己的訂閱額度）。

## 安裝（每部電腦一次）

| 工具 | 怎樣安裝 |
|---|---|
| Claude Code | 在 Claude Code 對話輸入 `/plugin marketplace add Adamchanadam/crewzero`，再輸入 `/plugin install crewzero@crewzero` |
| Codex | 在終端機輸入 `codex plugin marketplace add Adamchanadam/crewzero`，再輸入 `codex plugin add crewzero@crewzero` |
| Antigravity | 在終端機輸入 `agy plugin install https://github.com/Adamchanadam/crewzero/tree/main/app/adapters/claude-code/crewzero` |

之後的安裝到生意資料夾、打開及更新都在 AI 對話進行，AI 工具會先問過你才執行。如 AI 工具要求重新開啟，請照做。

## 開始

1. 在 AI 對話說「安裝 CrewZero」。如尚未有工作位置，請先為你的生意開一個專用資料夾；AI 工具會在開始前問你是否同意。
2. 完成後，在 AI 對話說「打開 CrewZero」。第一次打開時，系統會替你的瀏覽器配對，不用輸入任何東西。

以後每日只需在 AI 對話說「打開 CrewZero」，便可再次打開，先看到公司現況，待決事項也在同一頁。有新進展，就在每頁頂部的「交給 Zero」寫一兩句或放入檔案：發生了一件事直接寫；想改計劃，可以選「想改計劃」，不選 Zero 也會自己判斷。Zero 會對照現有紀錄整理成確認單，需要你決定的改動，會在你確認後才套用；送出後發現有錯，可以在「紀錄」頁的輸入清單打開那次輸入，撤回或更正。

想先傾一傾、想一個問題或請 Zero 研究，說「和 Zero 討論」：Zero 先讀公司現況，傾完把結論交給 Zero 跟進，你同意才會交。

| 指令 | Claude Code | Codex | Antigravity |
|---|---|---|---|
| 安裝 | `/crewzero:install` | `$crewzero:install` | `/install` |
| 打開 CrewZero | `/crewzero:dashboard` | `$crewzero:dashboard` | `/dashboard` |
| 和 Zero 討論 | `/crewzero:discuss` | `$crewzero:discuss` | `/discuss` |
| 轉會議紀錄 | `/crewzero:minutes` | `$crewzero:minutes` | `/minutes` |
| 更新 | `/crewzero:update` | `$crewzero:update` | `/update` |

## 取得新版

到 AI 對話說「更新 CrewZero」，AI 工具會先問過你才進行。更新只換程式，你的公司資料不會改動；舊版程式備份只保留最近兩個版本。

## 你的資料

公司資料只存放在這部電腦。網頁只有已配對的瀏覽器或手機可以打開；這部電腦上在生意資料夾開的 AI 對話，不用配對亦可讀公司現況、放入題目及把一件事交給 Zero；交入的事與在頁面交入的一樣處理，要你決定的改動，你在頁面確認後才寫入。手機只可看、作答及「交給 Zero」，其他改動要在電腦上做；手機配對可以隨時撤銷。手機只可在與這部電腦相同、你信任的家中或辦公室 Wi-Fi 使用；30 分鐘沒有手機使用，手機連線會自動關閉，之後要重新配對。其他人要使用，請在這部電腦的瀏覽器開啟。

私隱政策：[https://adamchanadam.github.io/crewzero/privacy.html](https://adamchanadam.github.io/crewzero/privacy.html)

## 關閉及移除

**關閉**：CrewZero 打開後在背景運行，直至你關閉它或重新開機。要關閉，在生意資料夾的 AI 對話請它執行 `node crewzero/stop.mjs .`。Zero 工作進行中不會關閉，請等完成再試；有程序未能核對是這份安裝的，不會被終止，會請你重新開機。

**移除**：在生意資料夾的 AI 對話說「照 crewzero/START-HERE.md 移除 CrewZero」（下面同一組步驟寫在安裝資料夾內的 `START-HERE.md`）。AI 工具會逐項列出，你答「好」才做；要刪的項目一律移到資源回收筒（可還原），不會強制刪除。

1. 執行 `node crewzero/stop.mjs . --where`：關閉 CrewZero，並列出第 3、4 項在這部電腦的實際位置及數目（這個命令本身不刪任何檔案）。
2. 執行 `node crewzero/adapters/scheduler/install-schedule.mjs --remove`：收回每日自動開工的批准，並清走舊版可能登記過的「登入電腦時自動打開」。
3. 生意資料夾內的 `crewzero` 資料夾：程式、公司資料（`crewzero/data/`）及更新備份都在這裏。想保留公司資料，先把 `crewzero/data/` 複製到別處。
4. 這部電腦的瀏覽器配對資料，及用 Codex 或 Antigravity 時留下的工作夾（都在 `%LOCALAPPDATA%\crewzero\` 內屬這份安裝的資料夾）；Antigravity 讀相片用的圖片區（`%ProgramData%\CrewZero\` 內屬這份安裝的資料夾）；以及 Claude Code 為 Zero 每次工作留下的資料夾（`%USERPROFILE%\.claude\projects\` 內，名稱由生意資料夾路徑轉成〔中文、空格及符號都變成「-」〕並包含 `crewzero-data-sandbox`，第 1 步會列出名稱開頭及數目；存放 Zero 上網研究時下載的網頁等）。
5. 所有生意資料夾都不再用 CrewZero，才移除插件：Claude Code 輸入 `/plugin uninstall crewzero@crewzero`；Codex 在終端機輸入 `codex plugin remove crewzero@crewzero`；Antigravity 在終端機輸入 `agy plugin uninstall crewzero`。

會留下的：你請 AI 對話轉成的會議紀錄檔（在生意資料夾，檔名以「會議紀錄.md」結尾）是你的文件，不會刪；另有瀏覽器內一個只對這部電腦本機網頁有效的配對紀錄，30 日後失效；可在瀏覽器清除 127.0.0.1 的 Cookie。

## 授權及作者

CrewZero（零號隊員）由 Adam Chan 製作，以 [Apache License 2.0](LICENSE) 授權，任何人都可以按授權條款使用，包括用於經營業務；轉載或改編時須保留 `LICENSE` 及 `NOTICE`。

CrewZero、零號隊員名稱、標誌及 Zero 角色圖不在授權範圍內。

## 意見及支持

歡迎[給意見](https://docs.google.com/forms/d/e/1FAIpQLScnJzUP1-pt5IfWE29x8URA9fJpVBvgji4vHHdj12wIb2zRgA/viewform)，或[支持 CrewZero](https://buymeacoffee.com/adamchan)。
