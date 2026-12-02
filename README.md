# TaskTick

Personal work-time tracker PWA. One tap to start, one tap to stop, then name the entry. Generates daily / weekly / monthly / 90-day summaries for sharing with a manager.

Live app: `https://XanxusVerVR.github.io/tasktick/`

## Docs

- [Plan](docs/plan.md)
- [Setup record](docs/setup-record.md)
- [Local installs](docs/local-installs.md)
- [UI mockup](docs/mockup.html)

## Stack

- Vite + React + TypeScript
- Supabase (Auth + Postgres, RLS)
- Chart.js via react-chartjs-2
- IndexedDB cache + offline queue
- GitHub Pages deployment via Actions

## Architecture

No custom backend server. The PWA is static on GitHub Pages and talks directly to Supabase:

- **Auth** (`supabase.auth`) for email/password sign-in
- **PostgREST** for `entries` / `settings` reads and writes
- **Realtime** (`postgres_changes` filtered by `user_id`) pushes other-device edits live
- **RLS** (`auth.uid() = user_id`) enforces per-user access
- **Retention**: only the last 2 calendar years (GMT+8) are kept; sync prunes older rows and a daily `pg_cron` job deletes them in the database
- Server-side `updated_at` trigger drives last-write-wins sync

So there is no API layer of our own to deploy or maintain; Supabase is the backend-as-a-service.

## Environment

Local dev: copy `.env.example` to `.env` and fill in:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

`.env` is gitignored. Only the publishable key belongs here — never a secret key or personal access token.

Production build reads `.env.production` (committed; contains only the publishable key).

## Development

```bash
npm install
npm run dev     # http://localhost:5173
npm run lint    # oxlint
npm test        # vitest unit tests
npm run build   # tsc -b && vite build
```

Unit tests live next to the code (`src/**/*.test.ts`) and run in CI before every deploy. `npm run test:watch` re-runs them on change.

UI check (requires local Chrome; also runs in CI after the build):

```bash
npm run build && npm run test:ui                       # the production build, via vite preview
node scripts/ui-check.mjs --url http://127.0.0.1:5173/ # or a running dev server
```

It signs in with a fake session and answers every Supabase request from memory, so it needs no account and never touches the real project; any request leaving the machine fails the check. Use the smoke and live checks below when you need the real backend.

Smoke test (requires local Chrome, run `npm run dev` first):

```bash
node scripts/smoke.mjs
```

Live check against the deployed site (creates a throwaway account, verifies Realtime sync and charts):

```bash
node scripts/live-check.mjs
```

## Deploy

Pushing to `main` triggers `.github/workflows/deploy.yml`: `npm ci` → `npm run build` → upload `dist` → deploy to GitHub Pages. Build base path is `/tasktick/`.

## Install on iPhone

1. Open `https://XanxusVerVR.github.io/tasktick/` in Safari.
2. Share → **Add to Home Screen**.
3. Sign in with the same email/password used on the Mac.

The app runs standalone (no Safari chrome), keeps working offline, and syncs via Supabase when back online.

## Status

- **v1 complete (2026-12-02); v2 complete (2026-12-03).** Forget-to-stop protection is an 8-hour auto-stop instead of Web Push. Data retention keeps the last 2 years.
- Database schema, RLS, triggers, indexes, Realtime publication and 2-year retention are set up and verified.
- App implemented: auth, timer (restores after reload, auto-stops at 8 hours), entry editor, add-past-entry, today/history with search and per-day summary links, summaries (day/week/month/90-day) with category-share chart, auto-generated today's digest, settings, theme, per-device read-only mode, offline queue, cloud sync with live Realtime updates, JSON/CSV export, JSON import and 2-year retention cleanup.
- PWA manifest, icons, service worker generated.
- Lint and build pass; Playwright smoke test passes (timer restore, 8-hour auto-stop, backfill, editor, history search, day-summary jump, JSON import, retention prune, today's digest, category chart, read-only mode, live cross-device updates, charts, 90-day navigation, merge-by-category expansion, offline queue, 390 px no horizontal overflow).
- Deploy workflow runs on push to `main`; app is live at `https://XanxusVerVR.github.io/tasktick/`.
