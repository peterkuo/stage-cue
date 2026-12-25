# stage-cue 專案規則

此為獨立的 GitHub Pages 純靜態 Web App（演講提示燈牌）。開工前先讀相鄰 `../webapp-kit/AGENTS.md` 及其相關規範，無法存取時讀 [完整規則快照](docs/WEBAPP-RULES.md)。依序閱讀 `README.md` → `docs/HANDOFF.md` → `docs/KNOWLEDGE.md`（必先讀完第一層與第二層，不擅改真人原話與憲法）→ `docs/RIGHTS.md`。使用繁體中文（台灣）溝通。

## 本專案特有需求與例外

- **版本標記**：目前為 `v001 · Beta`（`version.js` 維持標準三位數 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta by TaiOne` 純文字、不可點擊）。
- **視覺與無障礙**：全螢幕高對比三段燈色（待命深炭灰／綠燈正常／黃燈快到點配深炭黑字／紅燈到點與超時柔和微閃）；三燈搭配圓形／三角／方形 SVG 幾何記號，兼顧遠距與色覺差異。
- **防休眠與音效底線**：嚴禁使用無聲／循環音訊防休眠。僅使用瀏覽器 Screen Wake Lock API（僅計時進行時請求，暫停／重設／隱藏時釋放），輕柔鈴聲預設關閉，播放後自動 suspend 並於 pagehide close。
- **分享按鈕位置（R053）**：歸類為純個人即時工具，分享目前時間設定按鈕置於「？」說明頁頂端，不增加主頁按鈕。
- **外部白名單**：`tools/verify.mjs` 與 `tools/history.mjs` 僅精確放行 `https://peterkuo.github.io/webApps/`（`#otherApps`）與 `https://peterkuo.github.io/webApps/feedback/?...`（`#feedback`）。
- **公開目錄與發布**：公開目錄同步優先走投遞箱 `directory-queue.mjs`，GitHub 建倉前必先遵守 `gh-throttle.mjs` 節流閘道。
