# 本機安裝紀錄

最後更新：2026-12-03

> 規則：開發期間在本機安裝或升級的任何東西，都必須在此追加一列。

## 1. 紀錄表

| 日期 | 工具／套件 | 安裝指令 | 版本 | 用途 |
|---|---|---|---|---|
| 2026-12-02 | 專案 npm 依賴（見 §4） | `npm install <packages>` | 見 `package-lock.json` | 建置 App |
| 2026-12-02 | `playwright-core` | `npm install -D playwright-core` | 1.65.2 | 本機 smoke test（使用系統 Chrome，未下載瀏覽器） |
| 2026-12-02 | `oxlint` | `npm install -D oxlint` | 1.96.0 | `npm run lint` |
| 2026-12-02 | PWA icons | `qlmanage -t` ＋ `sips` | — | 由 `public/icons/icon.svg` 產生 PNG；未安裝新工具 |

2026-12-03 未新增本機安裝；資料保留使用的 `pg_cron` 是 Supabase 資料庫端擴充，不是本機工具。

## 2. 既有環境（非本次安裝）

| 項目 | 版本／狀態 | 備註 |
|---|---|---|
| macOS | 27.2.1 | 已檢查 |
| Node.js | v24.20.0 | 既有 |
| npm | 已安裝 | 既有 |
| git | 已安裝 | 既有 |
| Homebrew | 已安裝 | 既有 |
| GitHub CLI `gh` | 已登入 `XanxusVerVR` | 既有 |
| Xcode | 未安裝 | PWA 路線不需要 |
| `psql` | 未安裝 | 改用 Supabase Management API |
| Supabase CLI | 未安裝 | 不需要 |

## 3. 紀錄規則

1. **系統級工具**（Homebrew、CLI、全域 npm）：裝完立刻記「指令＋版本＋用途」。
2. **專案 npm 套件**：記在 `package.json` ＋ `package-lock.json`；本文件記「新增了哪些依賴、為什麼」。
3. 版本一律用實際輸出（`node -v`、`brew list --versions`、`npm ls`），不憑印象。
4. 移除或升級也要記（避免日後不知道為什麼少了某個工具）。

## 4. 已安裝的專案依賴（2026-12-02）

實際版本取自 `npm ls --depth=0`：

| 套件 | 版本 | 類型 | 用途 |
|---|---|---|---|
| `react` / `react-dom` | 19.3.1 | dependency | UI |
| `vite` | 8.4.0 | devDependency | dev server／build |
| `typescript` | 7.0.2 | devDependency | 型別檢查（`tsc -b`） |
| `@vitejs/plugin-react` | 6.3.0 | devDependency | React transform |
| `@types/node` | 26.6.11 | devDependency | Node 型別（vite config） |
| `@types/react` / `@types/react-dom` | 19.3.3 / 19.3.0 | devDependency | React 型別 |
| `@supabase/supabase-js` | 2.120.0 | dependency | Auth＋Postgres 同步 |
| `idb-keyval` | 6.3.0 | dependency | IndexedDB 快取／離線佇列 |
| `chart.js` | 4.6.2 | dependency | 圖表 |
| `react-chartjs-2` | 6.0.0 | dependency | Chart.js React 包裝 |
| `vite-plugin-pwa` | 2.0.0 | devDependency | manifest／service worker |
| `oxlint` | 1.96.0 | devDependency | lint |
| `playwright-core` | 1.65.2 | devDependency | smoke test（`scripts/smoke.mjs`） |

`package-lock.json` 已產生，CI 用 `npm ci`。`playwright-core` 只操作系統既有的 Chrome，未下載 Playwright 瀏覽器。
