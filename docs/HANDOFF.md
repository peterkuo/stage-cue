# 專案交接（stage-cue｜演講提示燈牌）

## 目標與使用情境
實體演講、簡報、辯論台下提示燈桌牌：將手機或平板橫放（或直放）立於講台下／譜架上，從遠處一眼分辨 **綠燈（正常）→ 黃燈（快到點）→ 紅燈（到點／超時微閃 `+MM:SS`）**。支援自訂三段門檻、選用靜音或輕柔鈴聲、防誤觸長按鎖定與 Screen Wake Lock 防休眠，100% 離線可用。

## 使用者已確認的偏好、專案例外及原因
- **授權範圍**：使用者已一次性授權規格定案、實作、自動化驗收、`offline.html`、獨立 Git 建倉提交、`peterkuo/stage-cue` 公開儲存庫與 GitHub Pages（`v001 · Beta`）、投遞箱同步公開目錄（`directory-queue`）與收尾釋鎖。
- **專案例外／設計重點**：
  - `version.js` 維持標準 `v001`，頁首顯示 `v001 · Beta by TaiOne` 純文字不可點擊。
  - 黃燈採 `#e0a008` 底搭配深炭黑字 `#1b1400`（對比約 9.8:1），避免白字黃底低對比。
  - 分享按鈕依 R053 歸類為純個人即時工具，置於「？」說明頁頂端，不增加主頁按鈕。
  - `tools/verify.mjs` 與 `tools/history.mjs` 精確放行 `#otherApps`（`https://peterkuo.github.io/webApps/`）與 `#feedback`（`https://peterkuo.github.io/webApps/feedback/?...`）。

## 檔案分工、資料保存、版本與快取機制
- `index.html` / `style.css` / `app.js`：主介面、全螢幕燈色、三燈幾何記號、等寬讀數、三段門檻與設定彈窗、防誤觸長按鎖定、Undo toast、Web Audio 輕柔鈴聲、Screen Wake Lock、錯誤逃生列。
- `locales.js` / `tools/directory-names.json`：完整 18 語系（含 `de` 長字串與 `ar` RTL）。
- `site.js` / `sw.js` / `download.js` / `versions.js`：`webapp-kit` 標準瀏覽器／安裝版隔離更新、GoatCounter `/stage-cue/` 統計、Ctrl+S/⌘S 單檔下載、按需歷史版本。
- `localStorage`：直接呼叫 `getItem`/`setItem`/`removeItem`（`stage-cue.state.v1` 含 `schemaVersion: 1`，`stage-cue.language`），支援損毀 JSON 安全降級與網址片段 `#t=&y=&r=&c=` 臨時覆寫（不污染預設偏好）。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（內嵌 CSS/JS/LICENSE、保留 `#feedback` 與 `#otherApps` 白名單連結、排除統計與更新程式）。
- 自製 `tools/icons.mjs`（180/192/512 PNG）、自寫 Web Audio 合成鈴聲與系統字型／行內幾何 SVG。詳見 `docs/RIGHTS.md`。

## 本次更新的通用偏好與範本同步狀態
- 依 `webapp-kit` 最新範本（`AGENTS.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`、`docs/TASTE.md`）建立，保留 `.webapp-kit` 基準與 `docs/WEBAPP-RULES.md`。
- 建議共通規範：評估於 `template/tools/verify.mjs` 與 `template/tools/history.mjs` 一併白名單化 R042 的 `#otherApps` 連結（`https://peterkuo.github.io/webApps/`）。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- Local 測試清單（`catalog.local`）：將由收尾／發布步驟補登。
- GitHub 公開目錄（`webApps`）：將透過 `directory-queue.mjs` 投遞箱同步（待 GH 建倉與 Pages 部署完成）。

## 本機預覽、測試、建置及發布指令
```powershell
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
node ../webapp-kit/tools/stability-lint.mjs stage-cue --strict
node ../webapp-kit/tools/stability-smoke.mjs stage-cue
node ../webapp-kit/tools/publish-app.mjs stage-cue --publish --queue
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 目標儲存庫：`https://github.com/peterkuo/stage-cue`（公開、`main` 分支根目錄 Pages）
- 目標正式網址：`https://peterkuo.github.io/stage-cue/`
- 發布狀態：受 `gh-throttle` 全域次級限流冷卻管制（`2026-12-25T08:25:36.172Z` 前暫緩建倉），確認實作與本機提交後依冷卻時程續辦。

## 如何查核線上版本與本機待發布內容
- 正式版完成後以 `git rev-parse HEAD` 比對 `git ls-remote origin refs/heads/main`，並核對 `https://peterkuo.github.io/stage-cue/version.js` 與 `offline.html`。

## 統計、搜尋驗證及索引狀態
- GoatCounter：`site.js` 已配置 `/stage-cue/` 固定路徑與標題，本機與離線檔不送出；正式站後台入帳待發布後查證。
- Google Search Console：尚未設定（需逐案確認驗證標籤）。

## 已測項目與結果、實機待測項目
- `v002` 評審修繕（2026-12-26，依 `docs/REVIEW.md` Top 3 與 4 項邊界漏洞）：
  - 主介面減法：將 `#language` 移入 `#helpDialog` 頂部，移除手機直向頂列雙行折疊；將 `#settingsBtn` 與 `#settingsHeading` 18 語系文案改為直白的「時間與燈號（`Time & cues`）」。
  - 縮短改時長路徑：未鎖定且非進行中時，點擊 `#display`（讀數）或 `#thresholdSummary` 可直接開啟 `#settingsDialog`；彈窗底部補齊「完成（`Done`）」鈕並於關閉時自動套用未離焦的數字輸入。
  - 4 項狀態與 RTL 邊界修復：(1) 外部 `#t=&y=&r=` 分享連結啟動時強制重置 `cuePhase` 與已用時間，不再繼承舊存檔進度爆超時；(2) `.progress-shell` 加上 `dir="ltr"` 修正阿拉伯語 RTL 進度針反向問題；(3) 進行中修改門檻一律重算 `resetChimeArms()`，按 `Start` 或改門檻時清除殘留 `undoSnapshot` 與 `#toast`；(4) 分享連結僅隔離門檻預設，保留使用者調整 `chime`／`wakeLock`／`pulse`／`showElapsed` 偏好的儲存能力。
  - 落實 R098：`#toast` 升級為 `popover="manual"` Top Layer Toast。
  - 已重建 `offline.html`（`v002`）並通過全部自動化測試：`node --test tools/verify.mjs`（19/19 PASS）、`stability-lint.mjs stage-cue --strict`（0 error, 0 warn）、`stability-smoke.mjs stage-cue`（5/5 gates PASS）。
- 既有基線已測（`v001`）：
  - `node --test tools/verify.mjs`：19/19 PASS（18 語系、單檔離線、快取資源、GoatCounter 隔離、歷史版本封存安全性、preview 白名單、無孤兒控件）。
  - `stability-lint.mjs stage-cue --strict`：PASS（0 error, 0 warn）。
  - `stability-smoke.mjs stage-cue`：PASS（5/5 gates：clean-load、corrupt-storage、3 viewports overflow、offline-mode、rapid-clicks）。
  - 無頭 Edge CDP 核心互動 E2E：9/9 PASS（`zh-TW`、`v001 · Beta`、`by TaiOne`、門檻合法化、綠／黃／紅超時 `+00:14`、Reset+Undo、Lock+`Shift+L` Unlock、hash `#t=&y=&r=` 不覆寫預設、`de` & `ar` RTL 手機零溢位、`file://offline.html` 啟動、0 `console.error`、0 `pageerror`）並目視檢視桌面／橫向 `844×390`／手機直向 `390×844`／超時紅燈與 `app-192.png` 圖示。
- 實機待測：iPhone/iPad Safari 與 Android Chrome 之實際加入主畫面、多份安裝、實體靜音鍵對鈴聲影響、低電量模式對 Wake Lock 影響、頂端安全區與遠距強光可讀性。

## 已知限制與下一步
- 靜音／勿擾模式或切至背景可能使鈴聲無聲；Wake Lock 受省電模式與系統政策限制。
- 待 `gh-throttle` 冷卻解除後，完成 `gh repo create peterkuo/stage-cue --public`、啟用 Pages、推送 `main`、驗收正式網址與投遞 `directory-queue`。
- 轉正（移除 `Beta`）前建議依規範完成 5 角色黑盒假人驗貨（Persona QA）。
