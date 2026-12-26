# Deployment Guide — WakeRef

> Generated: 2026-06-11 · Updated: 2026-12-25 (camps, coaches, parks, backups)

WakeRef deploys as a **static SPA on Vercel**, backed by a **Supabase** project (PostgreSQL + Auth + Storage + Edge Functions) on the free plan. There is no server to operate — the only build artifact is `dist/`.

## Topology

```
Vercel (static hosting + CDN)        Supabase (managed, free plan)
└─ dist/ (Vite build)                ├─ PostgreSQL (RLS, 2 views, 28 RPCs, triggers)
   served at https://wakeref.app     ├─ Auth (single admin)
                                     ├─ Storage: `videos` (public, 25 MB/file, admin-only listing)
                                     └─ Edge Functions: send-contact, notify-{video,competition,camp}-submission
GitHub Actions ─ daily pg_dump + copy of `videos` ───► Google Cloud Storage (private bucket)
```

## Vercel configuration (`vercel.json`)

- **SPA routing:** a single rewrite `/(.*)` → `/index.html`. **No redirects** — the pre-2026-09-07 routes (`/compo*`, `/judge*`, `/competition*`) are plain 404s since 2026-09-13, by the owner's call; don't reintroduce them.
- **Caching:**
  - `/assets/(.*)` and `/fonts/(.*)` → `public, max-age=31536000, immutable`.
  - `/hero-poster.jpg` → `max-age=86400, stale-while-revalidate=2592000` (LCP image, also precached by the SW).
  - `sw.js`, `registerSW.js`, `manifest.webmanifest` → `max-age=0, must-revalidate`.
- **Security headers** on all routes: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, HSTS (2 y, preload), `Permissions-Policy: camera=(), microphone=(self), geolocation=()`.

- **Content Security Policy**, in `Content-Security-Policy-Report-Only` since 2026-12-26: it blocks nothing yet, violations only show in the browser console (no collector, on purpose). To enforce it, rename the header key to `Content-Security-Policy`.
  - Hosts allowed beyond the site itself: Supabase (API, images, videos), `i.ytimg.com` (YouTube thumbnails), and for voice dictation only `huggingface.co` / `*.hf.co` (model weights) and jsDelivr, **limited to the exact `onnxruntime-web` version** (allowing all of jsDelivr would let any npm package run). `'wasm-unsafe-eval'` and `blob:` scripts are also for dictation; `style-src-attr 'unsafe-inline'` is for the SVG of `CableMinimap`.
  - **Run `node scripts/test-csp.mjs` after updating dependencies or changing Supabase project**: both values are hard-coded in the header.
  - **One policy for the whole site**: in an SPA the policy of the first page loaded stays in force during navigation, so a looser one for the voice pages alone would not work.
  - **The service worker caches `index.html` with its headers**: returning visitors get a changed policy only once `index.html` itself changes, i.e. on a deploy that also changes the app code. Test in a private window.
  - Not applied by `npm run dev` nor `npm run preview`. On Vercel previews the toolbar (`vercel.live`) is reported: ignore it.

> **Keep `microphone=(self)`, never `microphone=()`.** An empty allowlist vetoes the feature for the site itself. Until 2026-09-02 the header shipped as `microphone=()`, which blocked `getUserMedia` in production on both voice surfaces (`/entrainement-juge/voix` and the `/juge` Run tab) while everything worked under `npm run dev`, where `vercel.json` isn't applied. `(self)` grants nothing by itself — the browser still asks the user.

## Build settings

- **Build command:** `npm run build` → `scripts/generate-sitemap.js` (best-effort) then `vite build`.
- **Output directory:** `dist/`.
- **Env vars** (Vercel → Project Settings → Environment Variables, Production + Preview), baked into the client bundle:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`

The sitemap step never fails the build: on a DB outage or missing vars it keeps the previous `public/sitemap.xml`.

```bash
npm i -g vercel
vercel            # link & deploy a preview
vercel --prod     # promote to production
```

## PWA / Service Worker

`vite-plugin-pwa`: `registerType: 'autoUpdate'`, Workbox `skipWaiting` + `clientsClaim`, `injectRegister: null` (registered by hand in `main.jsx` via `virtual:pwa-register`). Precache = `**/*.{js,css,html,woff2}` + `hero-poster.jpg` (fonts and the first cover image are on the critical path of the first screen).

**Precache exclusions matter.** `workbox.globIgnores` drops the `transformers-*` chunk, every `.wasm`, `ort-*` and `jszip*`; Whisper weights come from the **Hugging Face CDN at runtime**. So:

- a regular visitor never downloads the (tens of MB) speech stack;
- the voice tools need network access to `huggingface.co` / `cdn-lfs*.hf.co` on first use;
- if a Content-Security-Policy is ever added, it must allow those hosts plus `wasm-unsafe-eval`.

Vendor chunking (`build.rolldownOptions.advancedChunks` — Vite 8 / rolldown, *not* `rollupOptions`) isolates `react`, `supabase` and `transformers`.

## Supabase deployment pieces

1. **Schema:** a new project is restored from a backup with `scripts/restore.sh` ([recovery.md](./recovery.md)) — `wakeref_post_restore.sql` fails on an empty project. On an existing database, apply new `scripts/migrations/NNNN-*.sql` files by hand, in order.
2. **Admin user:** comes with the backup; otherwise Authentication → Users. **Sign-ups must be disabled** (Authentication → Sign In / Providers): the admin policies no longer depend on it (`private.is_admin()`), but nobody else needs an account. An account created by hand must be added to `private.admins`: see `recovery.md`, « Inscrire l'admin ».
3. **Edge Functions + secrets:**
   ```bash
   npx supabase functions deploy send-contact --no-verify-jwt --project-ref <ref>
   npx supabase functions deploy notify-video-submission --no-verify-jwt --project-ref <ref>
   npx supabase functions deploy notify-competition-submission --no-verify-jwt --project-ref <ref>
   npx supabase functions deploy notify-camp-submission --no-verify-jwt --project-ref <ref>
   npx supabase secrets set RESEND_API_KEY=re_... NOTIFY_EMAIL=you@example.com WAKEREF_HOOK_SECRET=<random> --project-ref <ref>
   ```
4. **Webhooks** (Database → Webhooks, INSERT, *Supabase Edge Functions*):
   - `video_submissions` → `notify-video-submission`;
   - `competition_submissions` → `notify-competition-submission`;
   - `camp_submissions` → `notify-camp-submission`.

   **All three** send the header **`x-wakeref-hook: <WAKEREF_HOOK_SECRET>`** (403 without it; 500 if the secret isn't set — a loud failure on purpose). No `Authorization` header: the functions are deployed with `--no-verify-jwt` (since 2026-12-26), so forgetting that flag on a redeploy makes every webhook fail with a 401.
5. **Resend:** the `wakeref.app` sender domain must be verified for `contact@` and `notifications@`.
6. **Storage assets placed by hand:** tour logos at `competitions/tours/<slug>.png` (PNG only — the slug of `tour_name`), the federal logo at `competitions/ffsnw.png`. A missing file degrades to text, never to a broken image.

## Backups & disaster recovery

Backup contents, retention, restore steps and the relaunch checklist: **[recovery.md](./recovery.md)**, the only procedure. The daily job is `.github/workflows/backup.yml`; **GitHub secrets:** `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`; **variables:** `GCS_BUCKET`, `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `SUPABASE_S3_REGION`.

## Observability

- `@vercel/analytics` (`inject()` in `main.jsx`) and `@vercel/speed-insights` (`<SpeedInsights />` in `App.jsx`) — host-side, 30-day window.
- **Home-made audience counters** in the DB (`figure_views`, `page_views`, `competition_views`, `camp_views`, `coach_views`), read at `/admin/vues`, never purged: no identifier, no IP, no cookie, so no consent banner. They count views, not visitors, bots included — read them relatively. The 2026-08-14 → 09-11 rows of `page_views` and `competition_views` were reconstructed from a Vercel export (totals exact, daily split estimated).

## Operational notes

- Supabase **free plan** — no paid-only features (e.g. Storage image transforms; thumbnails are shrunk in the browser instead). 1 GB Storage is the ceiling that the 25 MB file cap protects.
- Custom domain `wakeref.app` (SEO, sitemap, canonical, Edge Function senders).
- **Judging data is not on the server.** A heat scored at `/juge/:code` lives only in that browser's `wakeref_heat_<code>`; clearing site data loses it. Only the course (`parcours`) is recoverable.
- **Deploy checklist for the judging tools:** `microphone=(self)`, HF CDN reachability, HTTPS (getUserMedia needs a secure context).
