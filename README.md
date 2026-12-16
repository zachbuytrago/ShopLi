# ShopLi

A shared, real-time store app for a family-run convenience store: an Android app at the counter
and a web dashboard for back-office work, both built from one Expo (React Native) codebase on
top of Supabase. See `ShopLi product brief.md` in the project files for the full spec.

## Stack

- **App:** Expo + Expo Router + TypeScript (Android `.apk` via EAS Build, web via `expo export`)
- **Backend:** Supabase (Postgres with Row-Level Security, Auth, Storage, Realtime)
- **Web hosting:** Cloudflare Pages (static export)

## Getting started (Windows, macOS or Linux)

1. Install Node.js 22 LTS or newer.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your env file and fill in the publishable key from the Supabase dashboard
   (Project Settings > API Keys):
   ```bash
   cp .env.example .env
   ```
   On Windows PowerShell use `Copy-Item .env.example .env`.
4. Start the dev server:
   ```bash
   npm run web       # web dashboard in the browser
   npm run android   # Android device or emulator
   ```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run web` / `npm run android` | Start Expo for that platform |
| `npm run lint` | ESLint (Expo config + Prettier) |
| `npm run typecheck` | TypeScript with no output |
| `npm run format` | Prettier, writes changes |
| `npm run db:types` | Regenerate `src/types/database.ts` from the live Supabase schema (needs `npx supabase login` once) |

## Project layout

```
src/app/          Screens and layouts (Expo Router: every file is a route)
src/constants/    Brand colors and layout tokens
assets/images/    Logo, app icon, splash and favicon
supabase/         SQL migrations and database tests
```

## Database

Every schema change is a SQL file in `supabase/migrations/`, applied to the Supabase project in
the same step so the repo and the database always match. Money and stock changes happen only
inside Postgres functions such as `checkout`; the apps never send prices or totals.

## Security

- Only the **publishable** (anon) key goes in `.env`. The secret / service_role key stays in the
  Supabase dashboard and never enters this repo.
- `.env` is gitignored. This repository is public.
