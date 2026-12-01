# 本機安裝紀錄

最後更新：2026-12-02

> 規則：開發期間在本機安裝或升級的任何東西，都必須在此追加一列。

## 1. 紀錄表

| 日期 | 工具／套件 | 安裝指令 | 版本 | 用途 |
|---|---|---|---|---|
| 2026-12-02 | （尚無新安裝） | — | — | — |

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

## 4. 預計會用到的專案依賴（尚未安裝）

- `vite`、`react`、`react-dom`、`typescript`
- `chart.js`、`react-chartjs-2`
- `@supabase/supabase-js`
- `idb`（IndexedDB 封裝）
- `vite-plugin-pwa`
