# TaskTick — PWA 工作項目計時 App 規劃（含雲端同步）

## 一、為什麼走 PWA 路線

原生 iOS 用免費 Apple ID 每 7 天要回 Mac 重簽，太麻煩。改成 **PWA（Progressive Web App）**：

- ✅ 不用裝 Xcode、不用 Apple ID、不用 US$99/年
- ✅ 沒有 7 天過期問題
- ✅ iPhone Safari 開網址就能用，可「加入主畫面」變成 App 圖示、全螢幕開啟
- ✅ 同一套網頁在 **Mac 瀏覽器**也能開，看同一份資料
- ⚠️ 代價：不是原生 App，沒有 Widget／鎖屏 Live Activity／原生推播

## 二、這台 Mac 目前的狀況（已實際檢查）

| 項目 | 狀態 |
|---|---|
| Node / npm | ✅ v24.20.0 |
| git | ✅ |
| macOS | 27.2.1 ✅ |
| Xcode / iOS SDK | ❌ 不需要 |
| 磁碟空間 | ✅ 可用約 724 GB |

**結論：不用再裝 Xcode 之類的大東西；只需要免費的 GitHub（或 Netlify）＋免費的 Supabase 帳號。**

---

## 三、必備清單

### 1. 開發環境（已有）
- Node.js 24 + npm ✅
- git ✅
- 程式編輯器（若沒有，裝 VS Code／Cursor；非必需）

### 2. 網站空間（免費）
- **GitHub 免費帳號** → GitHub Pages（`https://<帳號>.github.io/tasktick/`，自帶 HTTPS）
- 或 **Netlify／Vercel 免費方案**

### 3. 雲端同步（免費）
- **Supabase 免費帳號** → 建立一個專案
  - 免費額度：資料庫 500 MB、每月流量足夠個人使用
  - 用途：存放工作紀錄，讓 iPhone 與 Mac 看到同一份資料
- 需要兩把金鑰放進 `.env`：
  ```
  VITE_SUPABASE_URL=...
  VITE_SUPABASE_ANON_KEY=...
  ```
  （anon key 是公開金鑰，安全性靠 RLS 規則）

### 4. npm 套件
- `@supabase/supabase-js`（資料庫 + 登入）
- `idb-keyval`（本機快取）
- `vite-plugin-pwa`（manifest + service worker）
- `chart.js` + `react-chartjs-2`（圓餅圖、長條圖）

---

## 四、已確認的需求決定

| 項目 | 決定 |
|---|---|
| 平台 | PWA 網頁 App（iPhone Safari 加入主畫面；Mac 用瀏覽器開同一網址） |
| 計時 | 一鍵開始 → 再按結束 → 輸入工作名稱 |
| 主管摘要 | 「當天 / 當週 / 當月 / 90 天」文字摘要，**按期間總時長由高到低排序** |
| 分類 | **單一分類欄位**（選填），可自訂名稱與選項 |
| Tag | **可多個 tag**（選填）；可選既有 tag，也可當下建立新 tag |
| 主題 | **Dark（預設）／Light** 兩套配色，可在設定切換 |
| 跨裝置 | **v1 就做雲端同步**（iPhone 記錄、Mac 看同一份資料） |
| 時區 | 一律 **GMT+8（Asia/Taipei）**，日／週／月／90 天歸屬與顯示都不隨裝置時區改變 |
| 介面語言 | **全英文**（UI、按鈕、標籤、摘要模板）；工作名稱／分類內容由使用者自行輸入，可中文 |
| 日期格式 | 一律 `YYYY-MM-DD HH:mm:ss`（GMT+8），例如 `2026-12-02 09:30:00` |
| 費用 | 全部免費（GitHub Pages + Supabase 免費方案） |

---

## 五、技術選型

- **Vite + React + TypeScript**
- **Supabase**：Postgres 資料表 + Email/密碼登入（手機與 Mac 登入同一帳號）
- **IndexedDB（idb-keyval）**：本機快取與離線暫存
- **Chart.js + react-chartjs-2**：圓餅圖、長條圖（行動端夠輕、API 簡單）
- **vite-plugin-pwa**：離線開啟、加入主畫面
- 零自架伺服器、零資料庫維運

---

## 六、資料設計

### 本機（TypeScript）
```ts
type WorkEntry = {
  id: string;              // uuid，本機產生
  title: string;
  category?: string;       // 單一分類，選填
  tags: string[];          // 多個 tag，選填（空陣列表示無）
  start: number;           // epoch ms
  end: number;             // epoch ms
  note?: string;
  updatedAt: number;       // 衝突解決用（last-write-wins）
  deleted?: boolean;       // 軟刪除，才能同步刪除
};

type Settings = {
  categoryName: string;    // 例：Project
  categoryOptions: string[];
  theme: "dark" | "light"; // 預設 "dark"
};

type Running = { startedAt: number };  // 只在手機本機，不上傳
```

### 時區與歸日（GMT+8）
- 儲存 `start`／`end` 用 **UTC epoch ms**；Supabase `timestamptz` 也存 UTC。
- 顯示與所有統計一律以 **GMT+8（Asia/Taipei）** 換算：
  ```ts
  const fmt = new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric", month: "2-digit", day: "2-digit",
  });
  ```
- 歸屬鍵一律在 GMT+8 產生：
  - `dayKey` = `YYYY-MM-DD`（+8）
  - `weekKey` = 該週週一日期（+8，週一為起點）
  - `monthKey` = `YYYY-MM`（+8）
- 跨午夜：以「開始時間在 GMT+8 的日期」歸日（例如 23:50 開始、00:20 結束 → 歸前一天）。
- 摘要標題與匯出**不顯示**「GMT+8」；時區只用在內部歸日／歸期間計算。
- 因為台灣沒有夏令時，固定 +8 也正確；但程式仍用 `Asia/Taipei` 較穩。

### Supabase 資料表（示意 SQL）
```sql
create table entries (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  title text not null,
  category text,
  tags text[] not null default '{}',
  start_at timestamptz not null,
  end_at timestamptz not null,
  note text,
  updated_at timestamptz not null,
  deleted boolean not null default false
);

alter table entries enable row level security;

create policy "own rows" on entries
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table settings (
  user_id uuid primary key references auth.users(id),
  data jsonb not null,
  updated_at timestamptz not null
);
alter table settings enable row level security;
create policy "own settings" on settings
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
```

### 同步策略（務實版）
- 本機 IndexedDB 是主要資料來源；每次新增／修改／刪除先寫本機，再嘗試上傳。
- 開 App／回到前景時拉取雲端資料，用 `updated_at` 做 last-write-wins 合併。
- 離線時先存本機，恢復連線後自動補傳（失敗項目留在佇列）。
- 「進行中計時」只存在手機本機，不同步（避免兩台裝置互相蓋掉）。
- Mac 端主要用途是**看報表**；仍可編輯，但衝突以最後更新為準。

---

## 七、核心功能

### 計時流程
1. 首頁大按鈕「**開始**」。
2. 按下 → 存 `startedAt`，按鈕變「**結束**」，每秒更新已累計時間。
3. 再按 → 停止，輸入面板：
   - 工作名稱（必填）
   - 最近 5–10 個名稱快選
   - 分類（選填，單一欄位）
   - **Tags（選填，可多個）**：點既有 tag 切換；也可按 `+ New tag` 當下建立
   - **備註（選填、多行）**：例如「跟客戶確認稿子」「順便處理發票」
   - 儲存 → 寫本機 + 上傳 Supabase
4. 重開頁面：讀 `startedAt` 恢復計時。

#### 工作名稱「選之前輸入過的」＋「打字跳出提示」
做一個自訂的 **Combobox（輸入框 + 下拉建議）**，不要用原生 `<datalist>`（iOS Safari 支援不穩）。

行為：
- 一打開輸入面板，先列出**最近用過**的工作名稱（最近 30 天，最多 10 個）。
- 開始打字時，即時過濾歷史名稱（不分大小寫、支援中文子字串），下方跳出建議清單。
- 排序規則：**完全符合 → 開頭符合 → 包含 → 常用程度**（近 30 天出現次數）。
- 點一下建議 → 填入名稱，並自動帶出該名稱**上次使用的分類**（可再改）。
- 可新增沒出現過的名稱（自由輸入），存檔後自動進入歷史池。
- 支援鍵盤：↑↓ 選擇、Enter 確認、Esc 關閉；手機上點擊即可。
- 建議清單最多顯示 8–10 筆，可捲動；字太小會讓 iOS 自動放大輸入框，所以輸入框字級要 ≥ 16px。
- 資料來源：本機 + 雲端已同步的歷史紀錄；不需另外建「常用清單」資料表（用統計算出即可）。
- 若之後要「釘選常用名稱」，可在設定頁加一個 favorites 陣列（v2）。

元件：`src/features/Timer/TitleCombobox.tsx`

#### 備註（記錄時可寫，事後也能補／改）
- 結束輸入面板有一個**選填的多行備註**欄位，可直接打字。
- 事後補寫：在「今天」或「歷史」點任一筆 → 編輯面板 → 修改備註、名稱、分類、時間。
- 列表上以「📝」或小圖示標示**有備註**的項目；點開可看全文。
- 備註不影響計時與統計；摘要預設**不包含**備註，但可勾選「附上備註」再分享。
- 資料欄位已有 `note`（本機與 Supabase 都存），同步照常。

#### Tags（標籤，可多個、選填）
- 一筆可掛**多個 tag**，也可以完全不帶。
- **選既有**：面板列出最近使用／最常用的 tag chips；點一下加入，再點一下移除。
- **當下建立新 tag**：按 `+ New tag` → 輸入名稱 → `Add`／Enter，立即套用到本筆並加入 tag 池。
- 事後編輯（今天／歷史點開）也能改 tag。
- Tag 池來源：歷史紀錄出現過的 tag（本機＋雲端）自動彙整，不需另建資料表；新 tag 一建立就進池。
- 名稱正規化：建立時去頭尾空白；比較**不分大小寫**（避免 `Client`／`client` 重複），顯示保留第一次建立的寫法。
- 顯示：今天／歷史列最多顯示 3 個 tag chips，超過顯示 `+N`；點開明細看全部。
- 摘要：**預設不顯示** tag；勾 `Include tags` 後在每列末尾加 `[tag1, tag2]`。
- Tag **不參與**分組合併（`Merge by category` 只看分類）。
- Supabase 欄位 `tags text[]`，同步照常。

> 用開始時間戳算差值，鎖屏／切 App 都不會失準。

### 畫面
1. **今天**：今日總時數 + 明細（名稱、時段、時長、分類、備註圖示），可編輯／刪除／**事後補備註**。
2. **歷史**：依日期分組，每天總計，點進去明細；明細可檢視與編輯備註。
3. **摘要／圖表**：可切換**日／週／月／90 天**，並用 `‹` `›` 往前／往後選期間
   - 快捷鈕依類型變化：日 →「Yesterday／Today」；週 →「Last week／This week」；月 →「Last month／This month」；90 天 →「Previous 90 days／Last 90 days」
   - 範圍標題會顯示實際日期（例：`2026-11-24 – 2026-11-30`「Last week」、`2026-11`「Last month」、`2026-09-04 – 2026-12-02`「Last 90 days」）
   - 已在當前期間時，`›` 變灰不可按
   - 所有圖表與文字摘要都依所選期間重算
   - **圓餅圖（Doughnut）**：各工作項目的時長占比（同名合併，Top N + 其他）
   - **長條圖（Bar）**：日／週／月用每日總時長；**90 天改用每週總計**（約 13 根，週一為起點）。**所有期間的長條圖都加一條趨勢線**（同一批資料的 line overlay）
   - **90 天同樣有圓餅圖（期間占比）與工作項目排行**，只有長條圖改成每週粒度
   - **工作項目排行（橫向長條）**：期間內時長前 10 名，由長到短
   - （選配）分類占比圓餅圖
   - 圖表下方：文字摘要（同名合併、按總時長排序，**每列附分類**）→ 複製／分享
   - 摘要頁有一個「**☐ 附上備註**」勾選項，**預設關閉**；需要時再勾，勾了才把備註放進分享文字
   - 另一個「**☐ Include tags**」勾選項，**預設關閉**；勾了才在每列末尾加 tags
   - 另有一個 `Merge by category` 開關（預設 OFF），ON 時同分類不同名稱也合併；群組列可點一下展開／收合
4. **設定**：分類名稱與選項、Tag 池、**Theme（Dark／Light，預設 Dark）**、登入狀態、同步狀態（最後同步時間／待上傳筆數）、匯出備份。

#### 圖表細節
- 點圓餅圖的區塊 → 顯示該工作項目在期間內的總時長與筆數。
- 點長條圖的某一天 → 顯示當天明細；90 天檢視時每根長條是一週 → 顯示該週明細。
- **工作項目排行**用**橫向長條**（項目名稱在左、長條向右），比圓餅圖更容易看出「哪個最花時間」；點某一條 → 顯示該項目在期間內的明細。
- 排行只列前 10 名；第 11 名以後合併成「其他」或在表格完整列出。
- 手機螢幕小：圓餅圖用「甜甜圈 + 圖例（項目＋時長）」呈現，不把標籤硬塞進扇區。
- 顏色用固定色盤（例如 8 色循環），同名項目顏色一致。
- 沒有資料時顯示「此期間尚無紀錄」，不要畫出空圖。
- 圖表旁附一個純文字表格（項目／時長／筆數），方便視障或想直接抄數字。
- 資料量：個人紀錄通常幾百筆，前端聚合即可，不需後端計算。
- 圖表與排行會依摘要頁的 `Merge by category` 開關重算：OFF 以「名稱＋分類」分組，ON 以「分類」分組。
- 90 天檢視：圓餅圖、排行與文字摘要照常；長條圖標題改為 `Weekly total`，每根長條代表一週（週一為起點，首尾週可能不滿 7 天），點長條看該週明細。
- 90 天長條上方顯示每週小時（一位小數，例 `12.5`）；點擊 tooltip 顯示完整 `Xh YYm` 與筆數。
- 所有長條圖用 Chart.js **mixed chart**：bar dataset（日／週／月用每日工時；90 天用每週工時）＋ line dataset（同一批數字，`tension: 0.3`、`pointRadius: 2`）；線色 `#F59E0B`，和藍色長條區隔，深／淺主題都清楚。
- 趨勢線只是把同一批數字連起來，不另外做平滑預測或移動平均（v1）。
- 圖表副標：`Bars: daily hours · Line: trend`（日／週／月）與 `Bars: weekly hours · Line: trend`（90 天）。

### 分享給主管（Web Share API）
```ts
await navigator.share({ title: "本週工作時間摘要", text: summaryText });
```
- iPhone Safari／加入主畫面的 PWA 會跳系統分享面板 → 訊息、郵件、AirDrop。
- 不支援時退回 `navigator.clipboard.writeText()`。
- 可加「用郵件寄」：`mailto:?subject=...&body=...`。
- 需要 HTTPS，且由使用者點擊觸發。
- 分享的是文字；要 Excel 才另外做 CSV 下載。
- **Slack**：走同一個系統分享面板。若 iPhone 已安裝並登入 Slack，面板會出現 Slack，可直接選頻道／DM 送出；沒有 Slack 或面板不支援純文字時，用 `Copy` 貼到 Slack。**不內建 Slack webhook**（v1 不需要）。

### 摘要範例（英文模板）
```
Weekly summary (2026-11-24 – 2026-11-30)
Total: 38h 20m (42 entries)

1. Consulting | Deck design | 12h 05m | 8 entries
2. Internal | Requirements interview | 9h 40m | 6 entries
3. Internal | Internal meetings | 7h 15m | 11 entries
4. Project B | Development | 6h 30m | 9 entries
5. Internal | Admin tasks | 2h 50m | 8 entries
```

若勾 `Include tags`，名稱後多一欄：
```
1. Consulting | Deck design | client, deck | 12h 05m | 8 entries
```

### 摘要怎麼整理（演算法）
1. **決定期間**（GMT+8）：
   - Day：`YYYY-MM-DD 00:00:00` 到隔天 `00:00:00`
   - Week：該週週一 `00:00:00` 到下週一 `00:00:00`
   - Month：`YYYY-MM-01 00:00:00` 到下月 1 日 `00:00:00`
   - 90 days（滾動）：以 GMT+8 今天為終點，往回取 **90 個日曆日（含今天）**：
     - 起 = `today - 89 days` 的 `00:00:00`
     - 迄 = 明天 `00:00:00`（不含）
     - `‹`／`›` 每次移動 90 天；`›` 在「Last 90 days」時變灰
     - 例：今天 `2026-12-02` → `2026-09-04 00:00:00` 至 `2026-12-03 00:00:00`
2. **篩選**：只取 `start` 落在期間內、且未刪除的紀錄；跨午夜者整筆歸給「開始時間」所屬期間（例如 23:50 開始、00:20 結束 → 算前一天，整筆 30 分鐘都算前一天）。
3. **合併規則（預設）**：名稱先正規化（去頭尾空白、合併多個空白、英文轉小寫），**名稱＋分類兩者都相同**才合併成一組。
   - 名稱同、分類不同 → 分成不同組
   - 名稱不同、分類相同 → 預設不合併（要靠開關，見下）
4. **加總**：每組 `sum(end - start)`（用毫秒精算），並算筆數；全部相加得 `Total`。
5. **排序**：依每組總時長**由高到低**。
6. **輸出**：列前 10 名；第 11 名以後合併成 `Other` 並加總（若勾「Include notes」則改列完整明細）。
   - 每列格式：`分類 | 名稱 | 時長 | 筆數`；沒分類寫 `No category`，沒名稱寫 `-`
   - 若勾 `Include tags`：`分類 | 名稱 | tag1, tag2 | 時長 | 筆數`；沒標籤寫 `-`
   - 開關 ON（以分類分組）時，列本身是分類名稱，格式為 `分類  時長 (筆數)`，展開後才顯示各工作名稱
7. **時間格式**：`Xh YYm`（未滿 1 小時只顯示 `Ym`）；總計也用同格式。顯示時以「四捨五入到分鐘」為準，但**總計從原始毫秒算**，避免逐項四捨五入造成總和偏差。
8. **附備註（選用）**：勾選後在摘要末尾加 `Notes:` 區塊，逐筆列
   `2026-12-02 09:30:00–10:12:00 | Consulting | Deck design | <備註>`；不勾則完全不出現。
9. **空期間**：顯示 `No records for this period.`，不產生排序清單。
10. **標題**：`Daily / Weekly / Monthly / 90-day summary (起 – 迄)`，讓主管一看就知道範圍；不顯示 GMT+8。
    - 90 天例：`90-day summary (2026-09-04 – 2026-12-02)`

### 合併模式開關（Merge by category）
- 摘要頁有一個開關 **`Merge by category`**，**預設 OFF**。
- **OFF（預設）**：分組鍵 = 名稱＋分類（兩者全同才合併）。
- **ON**：分組鍵 = 分類（**同分類、不同名稱也合併**成一組）。
- 群組列**點一下展開／再點收合**：
  - 展開後列出該組內的工作名稱、筆數、時長與逐筆明細
  - 有備註的項目顯示 `📝`（是否顯示備註文字仍由 `Include notes` 控制）
- 圖表（圓餅、排行）與文字摘要都依目前開關狀態重算；長條圖（每日趨勢）不受影響。
- 開關狀態存本機設定（同步到雲端 settings），Mac 端也沿用。
- 分享文字在 ON 時以「分類」為列；OFF 時以「名稱＋分類」為列。

### 主題與配色（Dark 預設 / Light 可選）
- 兩套主題，**預設 Dark（黑色系）**；使用者在 Settings 的 `Theme` 切換 `Dark`／`Light`。
- v1 **不跟隨系統** `prefers-color-scheme`，只用手動選擇；這樣預設一定是黑色系。
- 套用方式：`<html data-theme="dark|light">` + CSS variables，不把顏色硬寫在元件裡。
- 變數（示意）：
  ```css
  :root[data-theme="dark"] {
    --bg: #0B0F17;
    --card: #151A23;
    --ink: #E5E7EB;
    --muted: #9CA3AF;
    --line: #262C36;
    --accent: #3B82F6;
    --green: #22C55E;
    --red: #EF4444;
  }
  :root[data-theme="light"] {
    --bg: #EEF1F6;
    --card: #FFFFFF;
    --ink: #111827;
    --muted: #6B7280;
    --line: #E5E7EB;
    --accent: #2563EB;
    --green: #16A34A;
    --red: #DC2626;
  }
  ```
- 圖表沿用固定 8 色盤（同名同色）；Dark 只調整格線 `#262C36`、刻度文字 `#9CA3AF`、圖例文字 `--ink`，扇區／長條顏色不變。
- 儲存與同步：
  - `Settings.theme` 存本機並同步到 Supabase `settings.data`；Mac 端沿用同一設定。
  - 另外在 `localStorage["tasktick-theme"]` 存一份鏡像，`index.html` 用一段 inline script 在載入 CSS／React 前先設定 `data-theme`，避免淺色閃一下。
  - 無設定時預設 `dark`。
- `theme-color` meta 跟著切換：Dark `#0B0F17`、Light `#EEF1F6`（iPhone PWA 上方狀態區顏色一致）。
- 對比檢查：Dark 的次要文字、禁用箭頭 `›`、圖表刻度都要清楚可見；按鈕與 chip 不靠純黑／純白邊框辨識。

### UI 文字（全英文，供實作對照）
- App／標題：`TaskTick`
- Tabs：`Today` / `History` / `Summary` / `Settings`
- 計時：`Start` / `Stop` / `Started at` / `Elapsed`
- 結束面板：`What were you working on?` / `Work name` / `Last used` / `Category (optional)` / `Tags (optional)` / `+ New tag` / `Note (optional)` / `Save`
- 今天：`Today total` / `entries` / `Recent` / `Add note` / `Edit` / `Delete`
- 摘要：`Day` / `Week` / `Month` / `90 days`；`Yesterday` / `Today` / `Last week` / `This week` / `Last month` / `This month` / `Previous 90 days` / `Last 90 days`
- 圖表：`Work item share` / `Daily total`（90 天為 `Weekly total`）/ `Top work items` / `Merge by category` / `Tap to expand` / `Tap to collapse`
- 分享區：`Total` / `entries` / `Include notes` / `Include tags` / `Copy` / `Share`
- 歷史：`By date`
- 設定：`Category: Project` / `Category options` / `Tags` / `Theme` / `Dark` / `Light` / `Account` / `Sync` / `Last synced` / `Pending uploads` / `Backup` / `Export JSON` / `Export CSV`
- 狀態：`Still tracking?` / `No records for this period` / `Syncing…` / `Logged in`
- 日期格式：一律 `YYYY-MM-DD HH:mm:ss`（GMT+8）
  - 完整時間：`2026-12-02 09:30:00`
  - 日期：`2026-12-02`
  - 範圍：`2026-11-24 – 2026-11-30`
  - 清單內同日可只顯示時段 `09:30:00–10:12:00`，日期由頁首帶出
  - 摘要標題**不顯示** `GMT+8`（僅內部計算用）

### 邊界情況
- **恢復計時**：啟動時讀 `startedAt`。
- **忘記停止**：滿 8 小時自動停止、開啟命名視窗（結束時間預設為開始＋8 小時，可修正）。
- **手動補登**：自訂開始／結束。
- **跨午夜**：依「開始時間」歸日。
- **時區**：一律以 **GMT+8（Asia/Taipei）** 計算日／週／月／90 天邊界與顯示。資料存 UTC epoch，UI 轉 GMT+8；台灣無夏令時，固定 +8 也安全。即使手機時區被改或出差，仍以 GMT+8 歸日。
- **Safari 清資料**：雲端有備份，Mac 端也能看到；另提供 JSON／CSV 匯出。
- **資料保留**：只保留最近 2 個日曆年（GMT+8，`today - 2 years 00:00:00` 起）；較舊紀錄在同步時與資料庫每日排程中刪除。本機載入時也會過濾。
- **離線**：service worker + 本機佇列，上線後補同步。

### 版本範圍
**v1**
- 一鍵開始／結束、名稱快選、**打字即時建議（Combobox）**、單一選填分類
- 今天／歷史／日／週／月／90 天摘要（排序、複製、分享），**可切換到昨天／上週／上月／前 90 天**
- 分組合併：預設「名稱＋分類」；`Merge by category` 開關；群組可展開／收合
- 摘要每列顯示分類（例：`Consulting | Deck design | 12h 05m | 8 entries`）
- **圖表：圓餅圖（項目占比）＋長條圖（每日趨勢；90 天為每週趨勢；皆含橘色趨勢線）＋工作項目排行（橫向長條）**
- 恢復計時、補登、編輯
- **備註：記錄時輸入、事後補寫／修改**
- **主題：Dark（預設）／Light，可切換並同步到 Mac**
- **Supabase 登入 + 雲端同步 + Mac 端可看同一份資料**
- 匯出備份

**v2**
- ✅ 忘記結束防護：計時滿 8 小時自動停止並開啟命名視窗（取代 Web Push 通知）
- ✅ 分類統計圖表（Category share 圓餅圖，依分類佔比）
- ✅ 每日自動摘要（Today 頁自動產生當日摘要，可複製／分享）
- ✅ Mac 唯讀檢視模式（Settings → Device → Read-only，只存本機、不跨裝置同步）
- ✅ 即時同步（Realtime，已提前納入 v1）
- ✅ 資料保留 2 年：只保留最近 2 個日曆年（GMT+8）的紀錄；同步時清除較舊資料，資料庫另有每日 `pg_cron` 清理排程

**狀態**：v1 已於 2026-12-02 完成並上線；v2 已於 2026-12-03 全部完成（Web Push 改為 8 小時自動停止，並加入 2 年資料保留）。

---

## 八、建議檔案結構
```
tasktick/
  index.html
  package.json
  vite.config.ts
  .env                  # VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
  public/
    manifest.webmanifest
    icons/
  src/
    main.tsx
    App.tsx
    styles.css
    lib/
      supabase.ts       # client + auth
      storage.ts        # IndexedDB 本機資料
      sync.ts           # 上傳/拉取/合併/佇列
      timer.ts
      summary.ts
      export.ts
    features/
      Timer/TimerView.tsx
      Timer/TitleCombobox.tsx   # 名稱歷史 + 打字建議
      Today/TodayView.tsx
      History/HistoryView.tsx
      Summary/SummaryView.tsx
      Summary/PieChart.tsx      # 項目占比
      Summary/DailyBarChart.tsx # 每日總時長
      Summary/ItemRankingBar.tsx # 項目排行（橫向長條）
      Settings/SettingsView.tsx
      Auth/LoginView.tsx
```

## 九、開發與部署步驟

1. 建專案：
   ```bash
   cd /Users/xanxus/tasktick
   npm create vite@latest . -- --template react-ts
   npm install
   npm install @supabase/supabase-js idb-keyval
   npm install -D vite-plugin-pwa
   ```
2. 建 Supabase 專案 → 執行上面的 SQL（entries、settings、RLS）→ 取得 URL 與 anon key → 寫入 `.env`。
3. 本機開發：`npm run dev`
4. iPhone 同 Wi-Fi 測試：`npm run dev -- --host` → Safari 開 `http://<Mac IP>:5173`（開發階段不支援離線安裝，正式驗收用 HTTPS）。
5. 打包：`npm run build`（產出 `dist/`）。
6. 部署：GitHub Pages（Actions）或 Netlify Drop。
7. iPhone 驗收：Safari 開 HTTPS 網址 → 加入主畫面 → 登入 → 計時 → 確認資料出現在 Supabase 與 Mac。
8. Mac 驗收：瀏覽器開同一網址 → 登入同一帳號 → 看到相同紀錄與報表。
9. 連續用一週，確認摘要格式主管能接受。

**時間估計**：熟悉前端＋Supabase 約 2–3 天；初學約 4–6 天。

## 十、注意事項
- 資料會離開手機（存 Supabase）；若在意隱私，可在設定頁提供「只存本機」開關。
- Supabase 免費方案有額度；個人計時資料量很小，不會接近上限。
- 登入用 Email/密碼；手機與 Mac 必須登入**同一帳號**才會看到同一份資料。
- 摘要排序以「同名工作合併後的總時長」為準；若要「單筆最久」需再調。
- 主題切換要先套用再顯示，避免淺色閃爍；`theme-color` 也要同步更新，否則 iPhone PWA 上方會殘留舊色。
- 沒有原生 Widget／鎖屏計時；若之後很在意，再考慮原生 iOS + US$99。
