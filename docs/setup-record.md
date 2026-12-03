# TaskTick 建置紀錄

最後更新：2026-12-02

這份文件記錄「你給了我什麼」＋「我叫你做了什麼」＋「我在本機／雲端做了什麼」。
放在 repo 的 `docs/` 內；token 值不記錄（只寫「有 `sbp_` token」），因此可安全進 public repo。

---

## 1. 你提供的資訊

### GitHub
- Repo：`https://github.com/XanxusVerVR/tasktick`
- 權限：Public
- 狀態：已 push 首個 commit（`main`：README、docs、`.env.example`、`.gitignore`）
- 建立方式：`gh repo create XanxusVerVR/tasktick --public`

### Supabase
- Project URL：`https://tcxnhqorwstlrgyahsfb.supabase.co`
- Project Ref：`tcxnhqorwstlrgyahsfb`
- Publishable key（公開，可放進 App `.env`）：
  ```
  sb_publishable_Unpz-1WTxLo_vZ2ykD3Spg_uSY4WCC-
  ```

### Personal Access Token（短期、scoped）
- 存在形式：`sbp_...`（只記「有這個 token」，**不記值**）
- 名稱：`for-local-model`
- 到期：建立後 30 天（約 2027-01-01）
- 資源範圍：僅 `tasktick`
- 權限：
  - API keys → Read and write
  - API key secrets → Read only
  - Database → Read and write
  - **沒有 Auth 權限**
- 用途：讓我直接跑 SQL、取 key；**不是給 App 用的**
- 存放：**不存本機任何位置**（沒有檔案、沒有 env）；只存在本次對話中
- 處置：建置完成後撤銷（Dashboard → Account → Access Tokens）

### 其他
- Supabase 回傳 API keys 時，`service_role` / secret key 也出現在原始回應中。
- App 不使用 secret key；上線前可考慮輪替（rotate）一次。

---

## 2. 我叫你做的 Supabase 設定（你已完成）

| 項目 | 設定 | 狀態 |
|---|---|---|
| Email provider | 已啟用 | ✅ |
| Confirm email | **OFF**（註冊後可直接登入） | ✅ 你回報已關閉 |
| Site URL | `https://XanxusVerVR.github.io/tasktick/`（原為 `http://localhost:5173`） | ✅ 你於 2026-12-02 在 Dashboard 改好 |
| Redirect URLs | `http://localhost:5173/**` | ✅ |
| Redirect URLs | `https://XanxusVerVR.github.io/tasktick/**` | ✅ |
| Access Token | scoped 到 `tasktick`，30 天 | ✅ |

### 為什麼 Confirm email 關掉
- 開著時 `signUp` 不回 session，要點信才能登入
- Supabase 預設寄信服務每小時僅 2 封、best-effort
- 開發階段關掉可避免測試卡住；正式上線給外部使用者時再打開

### 部署後要改（已完成）
- Site URL → `https://XanxusVerVR.github.io/tasktick/`（2026-12-02 由使用者在 Dashboard 完成）

---

## 3. 我透過 Management API 做的事

### 3.1 取得 key
```
GET https://api.supabase.com/v1/projects/tcxnhqorwstlrgyahsfb/api-keys?reveal=true
```
結果取得 publishable key（見上方）。

`GET /v1/projects` 因 token 沒有 `projects_read` 權限而 403，改用已知 ref 直接操作。

### 3.2 連線測試
```
POST /v1/projects/tcxnhqorwstlrgyahsfb/database/query
{ "query": "select version(), current_user, now()" }
```
結果：
- PostgreSQL **17.12**
- 執行身分：`postgres`
- HTTP 201

### 3.3 建表 SQL（已執行，可重複執行）

```sql
create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text,
  tags text[] not null default '{}',
  start_at timestamptz not null,
  end_at timestamptz not null,
  note text,
  updated_at timestamptz not null default now(),
  deleted boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists entries_user_start_idx
  on public.entries (user_id, start_at desc);
create index if not exists entries_user_updated_idx
  on public.entries (user_id, updated_at desc);

create table if not exists public.settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists entries_touch_updated_at on public.entries;
create trigger entries_touch_updated_at
  before insert or update on public.entries
  for each row execute function public.touch_updated_at();

drop trigger if exists settings_touch_updated_at on public.settings;
create trigger settings_touch_updated_at
  before insert or update on public.settings
  for each row execute function public.touch_updated_at();

alter table public.entries enable row level security;
drop policy if exists entries_own_rows on public.entries;
create policy entries_own_rows on public.entries
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.settings enable row level security;
drop policy if exists settings_own_settings on public.settings;
create policy settings_own_settings on public.settings
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
grant select, insert, update, delete on public.settings to authenticated;

-- Realtime: broadcast this user's entries/settings changes to their other devices
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'entries'
  ) then
    alter publication supabase_realtime add table public.entries;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'settings'
  ) then
    alter publication supabase_realtime add table public.settings;
  end if;
end $$;
```

### 3.4 驗證結果

| 檢查 | 結果 |
|---|---|
| public schema 資料表 | `entries`、`settings` |
| RLS 啟用 | `entries` ✅、`settings` ✅ |
| Policy | `entries_own_rows`（ALL / authenticated）、`settings_own_settings`（ALL / authenticated） |
| Trigger | `entries_touch_updated_at`、`settings_touch_updated_at` |
| Index | `entries_pkey`、`entries_user_start_idx`、`entries_user_updated_idx`、`settings_pkey` |
| Realtime publication | `entries` ✅、`settings` ✅（已加入 `supabase_realtime`） |

### 3.5 設計決策
- `updated_at` 由 DB trigger 設為 `now()`，避免裝置時鐘誤差；跨裝置合併用伺服器時間 last-write-wins。
- `entries`／`settings` 已加入 `supabase_realtime` publication；App 訂閱自己 `user_id` 的變更，另一台裝置會即時更新（RLS 仍套用於 Realtime）。
- `deleted` 為軟刪除 tombstone，刪除也能同步。
- `tags` 用 `text[]`；`settings.data` 用 `jsonb` 存分類選項、theme、merge 開關等。
- RLS 只給 `authenticated`；`anon` 即使有 grant 也查不到 rows。

### 3.6 資料保留（2 年）SQL（已執行，可重複執行）

```sql
create extension if not exists pg_cron;

create or replace function public.prune_old_entries()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  removed integer;
begin
  delete from public.entries
  where start_at < (date_trunc('day', now() at time zone 'Asia/Taipei') - interval '2 years') at time zone 'Asia/Taipei';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke execute on function public.prune_old_entries() from public, anon, authenticated;

select cron.schedule(
  'tasktick-prune-old-entries',
  '15 3 * * *',
  'select public.prune_old_entries();'
);
```

- 保留起點：`today - 2 years 00:00:00`（GMT+8）。2026-12-03 時為 `2024-12-03 00:00:00`。
- `cron.schedule` 使用 UTC；`15 3 * * *` 等於 GMT+8 每日 `11:15`。
- App 同步時也會對自己的 `user_id` 執行相同條件的刪除，並在本機載入時過濾，因此即使排程未跑，UI 也不會顯示超過 2 年的資料。

**驗證（2026-12-03）**

| 檢查 | 結果 |
|---|---|
| `pg_cron` 擴充 | 已安裝（`installed = 1`） |
| Cron job | `tasktick-prune-old-entries`、`15 3 * * *`、`active = true` |
| 函式清理測試 | 插入 2024-01-01 測試列 → `prune_old_entries()` 回傳 `removed = 1`，該列已不存在 |
| 函式權限 | `anon`、`authenticated` 皆無 execute 權限 |

### 3.7 紀錄細項欄位 SQL（已執行 2026-12-04，可重複執行）

```sql
alter table public.entries
  add column if not exists details jsonb not null default '{}'::jsonb;
```

- 存放地點、環境、客戶、人、應用、方式，格式 `{"location": ["Office"], "people": ["Amy", "Bob"]}`；只有有值的欄位才會出現。
- 新版同步的讀取與上傳都會帶 `details`，欄位不存在時同步會失敗，所以要先執行這段 SQL 再部署。
- 設計見 `docs/superpowers/specs/2026-12-04-entry-details-design.md`。
- 驗證（2026-12-04）：用 publishable key 查 `select=id,details`，回應是權限錯誤（`42501`）而不是欄位不存在（`42703`，對照不存在的欄位），表示欄位已建立。

---

## 4. 本機環境現況（已存在，沒有新安裝）

| 項目 | 版本／狀態 | 備註 |
|---|---|---|
| macOS | 27.2.1 | 已檢查 |
| Node.js | v24.20.0 | 已安裝 |
| npm | 已安裝 |  |
| git | 已安裝 |  |
| Homebrew | 已安裝 |  |
| GitHub CLI `gh` | 已登入 `XanxusVerVR` | token scopes 含 `repo` |
| SSH to GitHub | 成功 | `ssh -T git@github.com` |
| Xcode | **未安裝** | PWA 路線不需要 |
| `psql` | 未安裝 | 本次改用 Management API，不需要 |
| Supabase CLI | 未安裝 | 本次不需要 |

---

## 5. 本機安裝紀錄

> 使用者要求：開發時在本機安裝的任何東西，都要寫進文件。

完整紀錄（日期／指令／版本／用途）集中在 **`docs/local-installs.md`**；每次安裝或升級都在那裡追加一列。
截至 2026-12-02：已安裝專案 npm 依賴（含 `playwright-core`、`oxlint`）與產生 PWA icons；無系統級新安裝。

---

## 6. 安全與待辦

- [x] 把 Site URL 改成 GitHub Pages 網址（2026-12-02 由使用者在 Dashboard → Authentication → URL Configuration 完成；`sbp_` token 缺 `auth_config_read`／`auth_config_write`，API 無法讀寫此設定）
- [x] 建置完成後撤銷 `sbp_...` token（2026-12-03 由使用者在 Dashboard → Access Tokens → Delete 刪除；以舊 token 呼叫 Management API 回 `401 Invalid access token`）
- [x] 輪替 secret key（它曾在 API 回應中出現）：2026-12-03 由使用者在 Dashboard → API Keys 刪除舊 secret key；App 只用 publishable key，功能不受影響
- [x] **token 值不寫入任何本機檔案**（含本文件、`~/.tasktick/`、`.env`）
- [x] secret key 不進 repo；只有 publishable key 可進 `.env`
- [x] `.env` 要列入 `.gitignore`

---

## 7. 目前進度

- GitHub repo：已 push `main`（docs 初版 ＋ App 實作 commit）
- Supabase 專案：已建；Auth（Email 啟用、Confirm email 關閉）、DB schema／RLS／trigger／index／Realtime publication／2 年資料保留完成並驗證
- App：auth、timer（重整後恢復、滿 8 小時自動停止）、entry editor、補登、today/history（可搜尋）、摘要（日／週／月／90 天）＋Category share、Today digest、settings／theme、per-device read-only、IndexedDB 快取＋離線佇列、雲端同步＋Realtime、2 年資料保留清理
- PWA：manifest、icons、service worker 已產生
- 本機驗證：`npm run lint`、`npm run build`、`scripts/smoke.mjs`（Playwright，390 px）全通過；live-check 驗證 Category share 與 canvases 3
- 部署：GitHub Pages 已啟用（`build_type: workflow`）；`https://xanxusvervr.github.io/tasktick/` 部署成功
- **v1 已完成（2026-12-02）**：需求清單全部到位；**v2 已完成（2026-12-03）**：分類統計圖表、每日自動摘要、Mac 唯讀、忘記結束防護（改為 8 小時自動停止，不做 Web Push）、2 年資料保留
- 待辦：無。`sbp_` token 與 secret key 皆已於 2026-12-03 撤銷／刪除；`tasktick-ui-*`／`tasktick-live-*` 測試帳號已於同日清除。撤銷後 Auth health 仍回 `200`，App 使用 publishable key 不受影響。
