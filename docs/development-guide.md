# Development Guide — WakeRef

> Generated: 2026-06-11 · Updated: 2026-12-25 (camps, coaches, parks, backups)

## Prerequisites

- **Node.js** ≥ 20 (Vite 8 + React 19; ESM project — `"type": "module"`). Node 22 LTS or later recommended.
- **npm** (`package-lock.json` is committed).
- A **Supabase** project (PostgreSQL + Auth + Storage), free plan is enough.
- Optional: **Docker** for restores (`scripts/restore.sh`; no local `psql` needed), the **Supabase CLI** (`npx supabase`) for Edge Functions, **ffmpeg** for `scripts/hero-poster.mjs`.

## 1. Install

```bash
npm install
```

## 2. Environment

```bash
cp .env.example .env.local
```

```
VITE_SUPABASE_URL=https://<project-id>.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_xxxxxxxx
```

Values from Supabase Dashboard → Settings → API Keys. Only `VITE_`-prefixed vars reach the client; `src/lib/supabase.js` throws at startup if either is missing. The anon key is public by design — access is gated by RLS and grants, not by key secrecy. Node scripts that need the DB load `.env.local` through `dotenv`.

## 3. Database setup

No migration framework — the schema lives in SQL files run against Supabase.

**New database, or restore from a backup:** follow **[recovery.md](./recovery.md)**. `scripts/wakeref_post_restore.sql` alone does not work on an empty project: it creates neither the seven original tables nor the two enums.

`scripts/wakeref_schema.sql` is a reference dump only — never execute it. `scripts/migrations/0001…0039` trace every change applied by hand to the live DB — **the live DB is the source of truth**, `post_restore` its reconstruction.

## 4. Admin account

**Disable sign-ups first** (Authentication → Sign In / Providers): nobody but the admin needs an account. Then create the single admin in Supabase → **Authentication → Users → Add user**. Then add it to `private.admins` (`recovery.md`, « Inscrire l'admin »): without that row it signs in but cannot write.

## 5. Run, build, preview

```bash
npm run dev      # http://localhost:5173
npm run build    # node scripts/generate-sitemap.js && vite build → dist/
npm run preview  # serve the production build
npm run lint     # eslint . (flat config: src/ as browser+React, scripts/ + *.config.js as Node)
```

`npm run build` first runs `scripts/generate-sitemap.js`, which queries Supabase for published figures, categories, competitions, tours, camps and coaches and writes `public/sitemap.xml`. It is **best-effort**: an unreachable DB or missing env vars log a warning and the build proceeds (keeping the previous sitemap). Each query carries an explicit `.limit(MAX_ROWS)` and warns when the cap is reached — PostgREST would otherwise truncate silently. Which routes are deliberately left out of the sitemap, and why, is documented at the top of the script.

> `vercel.json` headers (notably `Permissions-Policy: microphone=(self)`) are **not applied by `npm run dev`**. A voice feature that works locally can still be blocked in production by a header — see the Deployment Guide.

## Scripts reference

| Script | What it does |
|--------|--------------|
| `scripts/restore.sh` | Restores a backup, locally (`local`) or into an empty project (`neuf`) — see [recovery.md](./recovery.md) |
| `scripts/generate-sitemap.js` | Called by `npm run build`; best-effort sitemap |
| `scripts/test-page-routes.mjs` | Fails when `src/lib/pageViews.js` and the SQL `page_routes` seed drift — run it after touching either |
| `scripts/test-normalize-jib.mjs` | Harness for the jib composer — run it after touching `lib/normalizeJib.js` |
| `scripts/gen-aliases.mjs` | Generates spoken aliases for figures (`figures.aliases`, voice matcher) |
| `scripts/hero-poster.mjs` | Regenerates `public/hero-poster.jpg` from the first cover clip — run it whenever `HERO_FIRST` changes in `src/data/heroClips.js` (needs ffmpeg) |
| `scripts/download-videos.mjs` | Bulk-exports videos from Storage |

## 6. Verifying a change

There is **no test runner**. Verification is:

1. **`npm run lint`.** Current state: **9 errors / 7 warnings, all inside the judging module and its legacy siblings** — `admin/ParcoursSetup.jsx` (6 errors), `admin/AdminParcours.jsx`, `judge/JudgeView.jsx` and `JudgeVoice.jsx` (1 each), plus warnings in `judge/HeatTab.jsx`, `CompositionSimple.jsx`, `France2026.jsx`. That module is still WIP and the noise is accepted; **everything else is clean — keep it that way.** Two patterns dominate and are worth fixing on purpose rather than silencing:
   - `react-hooks/set-state-in-effect` — the "reset state when a prop changes" shape. Moving the `setState` into the async IIFE silences the rule without fixing anything; the real fixes are re-keying the component (`<JudgeView key={code}/>`) or deriving the flag.
   - `react-hooks/immutability` — `ParcoursSetup.jsx` reassigns a variable during render to find the first pulley; computing it before the `.map()` removes the mutation.
2. **`npm run dev`** and exercise the flow.
3. For DB-visible changes, check the page **as `anon`** (private window) — RLS hides unpublished figures, competitions and camps, takedown videos, and every counter table.
4. Domain harnesses as relevant: `node scripts/test-normalize-jib.mjs`, `node scripts/test-page-routes.mjs`.
5. Scoring grids: after renaming a figure slug, check the console — the dev-only `SCORING_SLUGS` guard in `Compo` warns when a referenced slug is missing.

## Working on the voice stack

The two house models are published on Hugging Face and loaded at runtime:

- `almorelle/whisper-wakeref-onnx` — isolated tricks (whisper-base, fp32), **with** vocabulary bias.
- `almorelle/whisper-wakeref-jib-onnx` — jib passes (whisper-small, q8), **without** bias, then `normalizeJib`.

`/entrainement-juge/voix` is the lab: compare engines, record (clip, confirmed label) pairs into IndexedDB, export an audiofolder `.zip`. Pipelines and model cards: `training/tricks/` and `training/jib/`. The first transcription downloads the model from the HF CDN (then browser-cached); a pass on the small model takes ~8–15 s, which is why `lib/judge/voice.js` queues transcription in the background — **never make the judge wait on the model**. `@huggingface/transformers` must stay a **dynamic import**, and its chunk plus `.wasm`/`ort-*` must stay in `workbox.globIgnores`.

## Edge Functions (email)

```bash
npx supabase functions deploy send-contact --no-verify-jwt --project-ref <ref>
npx supabase functions deploy notify-video-submission --no-verify-jwt --project-ref <ref>
npx supabase functions deploy notify-competition-submission --no-verify-jwt --project-ref <ref>
npx supabase functions deploy notify-camp-submission --no-verify-jwt --project-ref <ref>
npx supabase secrets set RESEND_API_KEY=re_... NOTIFY_EMAIL=you@example.com WAKEREF_HOOK_SECRET=<random> --project-ref <ref>
```

Then three **Database Webhooks** (Dashboard → Database → Webhooks), type *Supabase Edge Functions*, event `INSERT`:
- `video_submissions` → `notify-video-submission`;
- `competition_submissions` → `notify-competition-submission`;
- `camp_submissions` → `notify-camp-submission`.

**All three webhooks must send the HTTP header `x-wakeref-hook: <WAKEREF_HOOK_SECRET>`** — without it the function answers 403 and no mail is sent.

## Working conventions

- **Scope is cable-only.** Wakeboard, wakeskate and seated all target cable riding; never introduce boat/wave vocabulary ("wake-to-wake", "transfert", "passages de vague"). The cable words are kickers / modules / features / poulies.
- **Components:** one per file + co-located `*.module.css`; tokens from `src/index.css` ("papier": ink + magenta, accent shade scale for families, state colors kept for feedback). Icons through `Icon.jsx`.
- **i18n:** new public strings in both `fr` and `en` of `translations.js`; new DB text as `field` + `field_en`, read with `useLocalizedField()`. Admin and judging surfaces are French-only — plain literals there.
- **Data access:** always through `src/lib/supabase.js`, no API layer. Explicit column lists on public reads (a column added later must not reach the browser by default). Prefer RPCs over raw table queries for anything counted, rate-limited or restricted.
- **Schema changes:** migration file (with its grants) → apply on the live DB → mirror into `post_restore` + `schema.sql` → re-apply `security_invoker` after any `create view`. Update `CLAUDE.md` if an architecture-level fact changes.
- **Uploads:** every upload form calls `refusSiTropLourd()`; replace a Storage file with `remove` + `upload`, never `upsert`; Instagram thumbnails go through `VideoThumbField` + `compressImage`.
- **Videos:** render through `VideoCards`; no embedded player — only WakeRef-hosted uploads play in place.
- **Competitions:** no status, no discipline, no `_en` columns; a tour is derived from `tour_name`'s slug (logo, page), never an entity; never display the Dec-31 artefact of a year-only date (`formatCompetitionDate`).
- **Camps:** same date rules; order coaches by next camp date, never by popularity; no public park page; always "camps", never "stages". Camp pages reuse the competition CSS modules and `SubmitListing` — don't copy them back.
- **Counted pages:** a new counted public page = a line in `src/lib/pageViews.js` + a row in the `page_routes` seed and on the live DB; `node scripts/test-page-routes.mjs` must pass. A new unlinked public page = a line in `admin/AdminSpecial.jsx`.
- **Switch groups & takedowns:** videos and prerequisites are shared across `coalesce(switch_of, id)`; `built_on_id` must target a base, never a switch; `takedown_requested = true` hides a video everywhere.
- **Domain logic stays out of components.** `compoGrids.js` must stay React-free (imported by `Compo` and `RunSaisie`). Adding a grid = one `GRIDS` entry + translations; scoring is binary and normalized to /20. `France2026.jsx` keeps its own grids on purpose.
- **Jib vocabulary:** a new jib trick = a `VOCAB` line in `lib/normalizeJib.js` (from `scripts/jib-atoms.md`), never a regex.
- **Approach axis:** `hs`/`ts` standing, `regular`/`fakie` seated; no DB CHECK — add a value in both `admin/FigureForm.jsx` and `FigureDetail.jsx`.
- **Judging state is device-local.** Heats in `wakeref_heat_<code>`, the voice dataset in IndexedDB; renaming a key discards a judge's work. Don't add multi-judge sync assumptions.
- **Git:** changes stay in the working tree; the owner commits and pushes.
