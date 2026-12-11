<div align="center">
  <img src="./assets/og-image.svg" alt="KMU Exam Suite Banner" width="100%" />
  <h1>KMU Exam Suite</h1>
  <p>高雄醫學大學數位學習平台（KMU MOOCs）測驗輔助套件 — 支援 Chrome 擴充功能、書籤式嵌入腳本與 Tampermonkey</p>

  <p>
    <img src="https://img.shields.io/badge/Manifest-V3-4f46e5?style=flat-square" alt="Manifest V3" />
    <img src="https://img.shields.io/badge/UI-Material%20Design%203-7c3aed?style=flat-square" alt="Material Design 3" />
    <img src="https://img.shields.io/badge/AI-Gemini%20API-10b981?style=flat-square" alt="Gemini API" />
  </p>
</div>

---

## 核心功能

* **防護解除**：阻斷切窗偵測（`blur` / `visibilitychange`）、全螢幕狀態偽裝、解除複製與右鍵限制、阻斷 `/click/leave-exam` 離開紀錄上報。
* **說明頁即時 Diff 預覽**：在測驗說明頁自動以刪除線與 M3 圓角膠囊標籤對照「原始設定 → 覆寫數值」。
* **AI 輔助作答（Gemini）**：
  * 支援 **單選、多選、是非、填空、簡答、題組（克漏字）** 全題型。
  * **單題觸發**：點擊題目右上角「標記 1（三角形）」即可作答；成功後 3 秒自動清除標記，失敗則切換至「標記 2（圓形）」。
  * **一鍵批次作答**：支援自訂間隔秒數與即時強制中止。
* **半透明 Material Design 3 面板**：支援亮／深色自動切換、拖曳移動，按 `~` 鍵快速開關。

---

## 安裝方式

### 方式一：書籤安裝網站（拖曳即用）
1. 開啟本專案的靜態安裝頁（`index.html`）。
2. 按 `Ctrl + Shift + B`（Mac 為 `Cmd + Shift + B`）顯示瀏覽器書籤列。
3. 將頁面上的 **「KMU Exam Suite」** 按鈕直接拖曳至書籤列。
4. 在進入測驗說明頁或作答頁前點擊書籤啟用，按 `~` 開啟面板。

> **注意**：書籤版為手動觸發，無法攔截點擊前已完成的初始考卷 API 封包；建議優先使用 Chrome 擴充功能版。

### 方式二：Chrome 擴充功能（推薦）
1. 下載擴充功能壓縮檔：[**kmu-exam-suite-extension.zip**](./downloads/kmu-exam-suite-extension.zip) 並解壓縮。
2. 在 Chrome 開啟 `chrome://extensions/`，開啟右上角 **「開發人員模式」**。
3. 點選左上角 **「載入未封裝項目」**，選擇解壓縮後的 `kmu-exam-suite-extension` 資料夾即可。
> **說明**：Chrome 穩定版會強制停用非線上商店的 `.crx`（「無法驗證來源」），因此建議使用 `.zip` 載入未封裝項目；若使用 Edge 或支援離線 CRX 的瀏覽器，可下載 [**kmu-exam-suite-extension.crx**](./downloads/kmu-exam-suite-extension.crx)。

### 方式三：Tampermonkey（篡改猴）`推薦 • 穩定`
1. 在瀏覽器安裝 [Tampermonkey（Chrome 商店）](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)。
2. 前往 `chrome://extensions/` → 點開 Tampermonkey **「詳細資料」** → 開啟 **「允許使用者指令碼」**（新版 Chrome 必做，否則腳本不會執行）。
3. 匯入／安裝本專案的 [`kmu-moocs-exam-suite.user.js`](./kmu-moocs-exam-suite.user.js)，開啟 KMU MOOCs 測驗頁面即自動啟用，按 `~` 開關面板。

### 方式四：離線封裝包（`.crx`）`免解壓 • Edge 適用`
1. 下載 [**kmu-exam-suite-extension.crx**](./downloads/kmu-exam-suite-extension.crx) 並拖曳至擴充功能頁面安裝。
> **「無法驗證來源 / 不安全」原因與解法**：Chrome 穩定版基於安全政策，會強制停用所有非 Chrome Web Store 上架的 `.crx` 檔案。使用 `kmu-exam-suite-extension.zip` 解壓縮後，在 `chrome://extensions/`（開發人員模式）點選「載入未封裝項目」，即可正常啟用且不會出現停用警告。

---

## 取得 Gemini API 金鑰（AI 自動作答必備）

1. 前往 [**Google AI Studio API Keys**](https://aistudio.google.com/api-keys) 並登入 Google 帳號。
2. 點擊右上角 **「Create API key」**，選擇或建立專案後即可免費生成金鑰。
3. 複製 `AIzaSy...` 開頭的金鑰，在測驗頁面按 `~` 開啟面板 → 切換至 **「自動作答 (AI)」** 分頁貼上即可（金鑰僅儲存於您的瀏覽器本機 `localStorage`）。

---

## 快捷鍵與設定

| 操作 | 說明 |
| :--- | :--- |
| `~` 鍵 | 開啟／收起懸浮控制面板（在輸入框打字時自動忽略） |
| 單題 AI 作答 | 點擊題目右上角「標記 1（三角形）」 |
| 批次 AI 作答 | 於面板「自動作答 (AI)」分頁填入 Gemini API Key 後點擊開始 |

---

## 免責聲明
本專案僅供前端技術研究與無障礙／輔助工具開發交流使用，請遵守各校學習平台規範。
