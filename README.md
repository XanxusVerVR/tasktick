# TaskTick

Personal work-time tracker PWA. One tap to start, one tap to stop, then name the entry. Generates daily / weekly / monthly / 90-day summaries for sharing with a manager.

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
- GitHub Pages deployment

## Environment

Copy `.env.example` to `.env` and fill in:

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

`.env` is gitignored. Only the publishable key belongs here — never a secret key or personal access token.

## Status

Database schema, RLS, triggers and indexes are set up and verified. App code not started yet.
