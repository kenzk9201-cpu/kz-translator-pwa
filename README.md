# KZ翻譯 PWA — 字首・字根・字尾彩色拆解翻譯與雙語閱讀

**KZ翻譯 PWA** 是獨立於 Chrome 擴充功能之外的漸進式網頁應用程式（Progressive Web App），可直接在桌面或手機瀏覽器開啟、安裝至主畫面並離線使用。打破「只能在網頁上反白選字翻譯」的限制，支援自由輸入單字、貼上整段文章點選或框選即譯，並以直覺的三色詞素視覺呈現英文單字結構：

- **紅底白字 (`#C8151B`)**：字首 Prefix
- **藍底白字 (`#069EDF`)**：字根 Root
- **綠底白字 (`#2CA637`)**：字尾 Suffix
- **記憶技巧標籤 (`#A59789`)**：重點詞素彩色提示與連字號記憶公式

---

## 線上使用（GitHub Pages）

- **線上網址**：`https://kenzk9201-cpu.github.io/kz-translator-pwa/`
- 支援 Chrome / Edge 桌面安裝為獨立 App，以及 iOS Safari「分享 → 加入主畫面」與 Android Chrome「安裝應用程式」。

---

## 核心功能特色

1. **三色字首・字根・字尾單字記憶卡**：
   - 精準還原字彙書排版：無縫紅／藍／綠拼接單字塊、音標、斜體詞性、中文釋義、`記憶技巧` 圓角標籤與彩色重點詞素解析。
   - 內建精選詞典（如 `incredible`、`indifferent`、`transportation`、`predictable` 等）＋ 65+ 字首／120+ 字根／60+ 字尾自動拆解引擎，亦支援 Gemini / OpenAI 進階精準拆解。
2. **文章閱讀器與「點字／框選即譯」**：
   - 可貼上任意英文新聞、筆記或匯入 `.txt` / `.md` 文字檔。
   - 點擊任意英文單字或反白選取文字即彈出 `[譯][讀]` 快捷條，立即呈現三色詞素拆解卡；另支援一鍵切換「整篇雙語對照翻譯」。
3. **本機雙欄單字本與 Gmail 草稿同步**：
   - 收藏的單字以左右雙欄印刷單字頁方式呈現，支援關鍵字搜尋、CSV / JSON 匯出，以及相容 KZ翻譯 Chrome 擴充功能的 Gmail 草稿 Apps Script 同步。
4. **Google 地端自然語音發音**：
   - 僅採用瀏覽器／系統內建 `window.speechSynthesis`，自動優先排序 `Google` 地端自然語音（`localService: true`），支援一般／0.7x 慢速與美／英／澳多口音依序朗讀。
5. **多元翻譯引擎與多語系支援**：
   - 支援 Google 免費端點（免金鑰）、Google Gemini API（預設 `gemini-2.5-flash-lite`，支援 Gemini 4.0、`gemini-3.8-flash-lite` 與自訂模型 ID）、OpenAI 相容 API（`gpt-4o-mini`、`gpt-4.1-nano` 與自訂 Base URL／模型 ID）。
   - API 金鑰僅儲存於使用者本機 `localStorage`，絕不上傳至第三方伺服器。

---

## 本機執行方式

Windows 使用者雙擊 `啟動_KZ翻譯_PWA.bat`（或執行 `python start_pwa.py 8765`），瀏覽器將自動開啟 `http://localhost:8765/index.html`。

---

## 啟用 GitHub Pages 步驟（設定一次即可）

1. 開啟本儲存庫頁面 **Settings → Pages**。
2. **Build and deployment → Source** 選擇 **`Deploy from a branch`**。
3. **Branch** 選擇 **`main`**、資料夾選擇 **`/ (root)`**，點擊 **Save**。
4. 等待約 1 分鐘完成部署，即可開啟 `https://kenzk9201-cpu.github.io/kz-translator-pwa/` 並安裝為 PWA App。
