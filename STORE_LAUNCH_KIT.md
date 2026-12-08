# SnapList — Chrome Web Store & Lemon Squeezy 上架指南

這份文件整理好所有上架時需要的英文 SEO 文案、Chrome 商店權限審查理由與 Lemon Squeezy 設定步驟，直接複製貼上即可。

---

## 一、Chrome Web Store 商店資訊（Store Listing）

### 1. Extension Name（外掛名稱，建議保留搜尋關鍵字）
```text
SnapList — Web List, Table & Review Exporter to CSV/Sheets
```

### 2. Summary（簡短說明，限 132 字元內）
```text
Extract any web table, product list, or review section into clean CSV, JSON, or Google Sheets in one click. 100% local & private.
```

### 3. Detailed Description（完整介紹）
```text
Turn any messy webpage list, product catalog, directory, or customer review section into a clean, structured spreadsheet in seconds — right inside your Chrome Side Panel.

✨ KEY FEATURES
• Auto-Detect Lists & Tables: Automatically scans the current page for HTML tables and repeating card lists, and lets you cycle through multiple detected lists.
• Point & Click Picker: Hover over any item or review card on a webpage and click once to capture the entire repeating list.
• Smart Cleaning & Filtering: Hide unwanted columns, rename column headers inline, and filter extracted rows by keyword before exporting.
• Auto-Pagination & Infinite Scroll (Pro): Automatically click "Next Page" or scroll down to collect multi-page lists and reviews into one deduplicated table.
• One-Click Export:
  - Excel-ready CSV (with UTF-8 BOM so Chinese, Japanese, Korean & special characters never garble)
  - Copy directly for Google Sheets & Notion (TSV clipboard)
  - Clean JSON export

🔒 PRIVACY FIRST
All DOM extraction, filtering, and file generation run 100% locally inside your browser. SnapList does not collect, track, or upload your browsing history or extracted webpage data to any server.

💡 FREE VS PRO
• Free Plan: Unlimited Auto-Detect, Point & Click Picker, inline editing, and exports up to 20 rows per extraction.
• Pro Plan: Unlimited rows per export + Auto-Pagination & Infinite Scroll multi-page collector.
```

### 4. Category（分類）
* **Productivity**（生產力工具）或 **Workflow & Planning**

---

## 二、Privacy Practices（權限審查填寫範本 — 審核最關鍵）

Chrome Web Store 審查員會要求解釋為什麼需要每一項權限，請直接複製以下英文說明：

### Single Purpose Description（單一用途說明）
```text
SnapList allows users to extract structured tables, lists, and review sections from the currently viewed webpage into clean CSV, JSON, or clipboard spreadsheet formats inside the Chrome Side Panel.
```

### Permission Justifications（權限理由）
* **`activeTab`**:
  ```text
  Used to identify the currently active browser tab when the user interacts with the SnapList Side Panel.
  ```
* **`sidePanel`**:
  ```text
  Used to display the SnapList extraction preview, column editor, and export controls alongside the active webpage without blocking page content.
  ```
* **`scripting`**:
  ```text
  Used to inject the local DOM extractor script on demand only when the user clicks "Auto-Detect", "Pick on Page", or "Collect" in the Side Panel.
  ```
* **`storage`**:
  ```text
  Used to store the user's Pro license activation state locally in chrome.storage.local.
  ```
* **`host_permissions` (`http://*/*`, `https://*/*`)**:
  ```text
  Users need to extract tables and lists from any public website they visit (such as e-commerce stores, directories, or Wikipedia) directly from the persistent Side Panel, including after page navigation or pagination. Scripts are only injected when explicitly triggered by the user.
  ```

### Data Usage（資料使用聲明）
* 勾選 **「We do not collect or use any user data」**（或僅聲明未收集個人識別資訊與瀏覽紀錄）。
* **Privacy Policy URL**：將本資料夾中的 `PRIVACY_POLICY.md` 放到免費的公開頁面（如 GitHub Pages、Notion 公開頁或 Google Sites），把網址貼上即可。

---

## 三、Polar (polar.sh) 金流設定步驟（替代 Lemon Squeezy，台灣開發者可用）

1. 註冊並登入 [Polar.sh](https://polar.sh/)，建立一個 Organization（個人開發者即可，支援透過 Stripe Express 匯款至台灣）。
2. 在左側 **Settings** 複製你的 **`Organization ID`（UUID）**。
3. 點擊 **Products → + New Product**：
   * **Name**: `SnapList Pro`
   * **Pricing**: 建議設定 Recurring（`$9 / month`）或 One-time（`$29` 終身買斷）。
   * **Benefits（關鍵設定）**：點 **+ Add Benefit**，選擇 **`License Keys`**（啟用授權序號自動發放）。
4. 建立後複製該產品的 **Checkout Link**（例如 `https://buy.polar.sh/xxxxxxxx`）。
5. 回到專案中的 `shared/license.ts`，填入第 5–6 行的 `POLAR_ORGANIZATION_ID` 與 `PRO_CHECKOUT_URL`。
6. 在專案目錄執行以下指令重新打包：
   ```bash
   npm run build
   npm run zip
   ```
7. 將 `.output/snaplist-exporter-1.0.0-chrome.zip` 上傳至 [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) 並送審！
