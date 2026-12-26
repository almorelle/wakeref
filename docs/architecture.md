# Architecture — WakeRef

> Generated: 2026-06-11 · Updated: 2026-12-25 (camps, coaches, parks, backups) · Type: `web` · Repository: **monolith**

## Executive summary

**WakeRef** is a cable wakeboard / wakeskate / seated **tricks reference**, public **agendas of cable competitions and wake camps**, and a set of **judging tools** — one installable PWA. It is a **client-rendered React SPA** with **no backend of its own**: the browser talks directly to **Supabase** (PostgreSQL + Auth + Storage + Edge Functions). Business logic and authorization live in the database (RLS, grants, denormalizing views, RPCs, triggers) plus four Deno Edge Functions for transactional email. The public app is bilingual (FR default / EN) and themeable (paper / night edition); it deploys as a static bundle on Vercel.

Three decisions define the shape:

1. **Thick database, thin client, no API layer.** The deploy artifact stays a static `dist/`; correctness and security are pushed into Postgres. **RLS + grants + the `figures_full` / `figures_card` views + 26 RPCs are the de-facto API contract.**
2. **The judging tools are local-first.** Heat state, run capture, speech models and the training dataset never leave the judge's device. Only the **parcours** (course) travels, via a short code and a `security definer` RPC. No multi-judge sync, no server-side scoring.
3. **Point, don't host.** Videos render as outbound thumbnails — no embedded player anywhere; only files WakeRef hosts itself play in place. Traffic goes to the author who agreed to be referenced.

## Technology stack

| Category | Technology | Version | Role |
|----------|-----------|---------|------|
| Language | JavaScript (ESM, JSX) | — | `"type": "module"`; no TypeScript |
| UI | React | ^19.2 | Function components + hooks |
| Routing | react-router-dom | ^7.15 | SPA routing, `lazy()` code-splitting |
| Build | Vite | ^8.0 | **rolldown** (`build.rolldownOptions`, not `rollupOptions`) |
| | @vitejs/plugin-react | ^6.0 | fast refresh / JSX |
| PWA | vite-plugin-pwa | ^1.3 | autoUpdate SW, manifest, selective precache |
| Backend (BaaS) | @supabase/supabase-js | ^2.106 | Postgres, Auth, Storage, Edge Functions |
| Speech-to-text | @huggingface/transformers | ^4.2 | Whisper ONNX in-browser; **dynamic import only** |
| Packaging | jszip | ^3.10 | voice-dataset export |
| Icons | @tabler/icons-react | ^3.44 | via the central `Icon` wrapper |
| Analytics | @vercel/analytics, @vercel/speed-insights | ^2 | host-side RUM; home-made view counters in the DB |
| Email | Resend (from Edge Functions) | — | contact form + three inbox alerts |
| Styling | CSS Modules + global `index.css` | — | "papier" design tokens, `[data-theme]` theming |
| Lint | ESLint 9 (flat) | ^9.39 | `npm run lint` (`eslint .`); strict React-Compiler `react-hooks` rules |
| Hosting | Vercel | — | static SPA + CDN + headers |
| CI | GitHub Actions | — | daily DB backup only |

## Architecture pattern

**Layered client-side SPA over a Backend-as-a-Service.**

1. **Presentation** — `src/pages/*` + `src/components/*`, CSS Modules. Two components are deliberately the *single rendering* of their concept: `VideoCards` (every video link) and `CompetitionRibbon` (every competition and camp feed).
2. **App state** — React Context (`LanguageContext`, `ThemeContext`) + local state; no global store. The judge app adds a **`useReducer` store** (`lib/judge/heatStore.js`) autosaved to `localStorage` per course code.
3. **Data access** — `src/lib/*` + hooks. No repository layer — components call `supabase.*` directly, with **explicit column lists** on public reads. Exceptions: `lib/judge/api.js` (short-code/retry/duplicate-name semantics around `parcours`), `lib/searchFigures.js` (query expansion), and the five `useTrack*View` hooks.
4. **Backend (Supabase)** — RLS + grants as the authorization boundary, views as read models, RPCs as the explicit contract, triggers for invariants and rate limits, Storage for media, Edge Functions for email.

### Routing & code-splitting (`src/App.jsx`)

Every route except `/` is `lazy()`-loaded. Three groups:

- **`PublicLayout`** (Navbar + `<Outlet/>` + Footer, and the page-view counter): `/`, `/figures`, `/figures/:slug`, `/quiz`, `/competitions`, `/competitions/proposer`, `/competitions/federales`, `/competitions/circuit/:slug`, `/competitions/:idSlug`, `/wake-camps`, `/wake-camps/proposer`, `/wake-camps/coachs`, `/wake-camps/coachs/:idSlug`, `/wake-camps/:idSlug`, `/composition`, `/composition/:id`, `/grille-composition-old`, `/entrainement-juge`, `/entrainement-juge/voix`, `/contact`, `/submit`, `/legal`, `/terms`, `/privacy`. `proposer`, `federales` and `coachs` are declared before `:idSlug` so they aren't read as ids.
- **`AdminLayout`** (auth-guarded, French-only): dashboard, `figures`, `videos`, `no-videos`, `a-traiter` (the single inbox), `compositions`, `runs-entrainement-juge`, `parcours`, `competitions`, `camps`, `coachs`, `parks`, `vues`, `special`; `/admin/login` outside the guard.
- **Chromeless public** (full-screen judging surfaces, French-only, not counted): `/grille-composition` (France 2026 sheet), `/juge`, `/juge/:code`.

Routes were renamed to French on 2026-09-07; the legacy redirects were removed on 2026-09-13 (old paths are 404s). Near-collision to keep in mind: `/competitions` (agenda) vs the dead `/competition` (old judge alias).

Provider order (`main.jsx`): `BrowserRouter → ThemeProvider → LanguageProvider → App`.

### Bundle strategy (`vite.config.js`)

Vendor groups isolate `supabase`, `react` and **`transformers`**. The STT stack is quarantined: `@huggingface/transformers` is dynamically imported at first use, its chunk plus `.wasm` / `ort-*` / `jszip*` are excluded from precache, and Whisper weights come from the HF CDN — a regular visitor never downloads them. The precache adds `woff2` fonts and `hero-poster.jpg` (first-screen critical path).

## Data architecture

See `data-models.md`. Key ideas:

- **Trick reference.** `figures` with self-referential **switch groups** (`switch_of`) and **built-on tree** (`built_on_id`, acyclic by trigger, anchored on the base of a switch group), many-to-many **prerequisites**, multi-discipline reach (`sports[]` + `tips_<discipline>[]` overrides).
- **Two read views**, both `security_invoker` and without a `published` filter — the option *is* the protection, and must be re-applied after every `create view`. `figures_full` (detail, JSON aggregates) and `figures_card` (lists, home rows, offline voice catalogue).
- **Competitions agenda.** `competitions` has no status (derived from dates), no discipline, no `_en` columns; `date_precision = 'year'` stores Dec 31st, never displayed. **A tour is not an entity**: logo and page are derived from `slugify(tour_name)`. `competition_videos` (ordered links) and `competition_submissions` (raw suggestions, never a draft comp).
- **Wake camps agenda.** `camps` is a trimmed duplicate of `competitions` (no tour, affiliation, live links or videos). `coaches` are entities linked through `camp_coaches`, public only through a published camp. `parks` are shared by both agendas: data entry only, no public page.
- **Public inboxes** (`video_submissions`, `takedown_requests`, `competition_submissions`, `camp_submissions`, `compositions`): insert-only for `anon`, column-scoped grants, **rate-limited by statement-level triggers** (10/min + 60/day; 20/min + 200/day for compositions).
- **Audience counters** (`figure_views`, `page_views` + its `page_routes` whitelist, `competition_views`, `camp_views`, `coach_views`): per-day buckets written only through `security definer` RPCs, deduped once per browser per day client-side, read by admin-only invoker RPCs. No identifier, no IP, no cookie.
- **Judging content:** `judge_runs` (reference run + `solution`, public through two RPCs) and `parcours` (course, public by short code).
- **French full-text search** via a GIN index over `unaccent`-normalized text + client-side abbreviation expansion.

## Domain engines (React-free modules)

| Module | Owns |
|--------|------|
| `compoGrids.js` | `SCORING_SLUGS`, jib helpers, the four `GRIDS`, `computeScore` (binary tests → /20). Shared by `Compo` and `RunSaisie`; React-free to avoid an import cycle |
| `trickDecomposition.js` | Rotation units, fs/bs rules, rewind labels |
| `judgeDiff.js` | LCS alignment by element type, binary correct/wrong verdict; no score |
| `competitionDates.js` | Date formatting (never the Dec-31 artefact), `competitionState` (past/live/upcoming), sort by end date, `slugify`, `competitionPath`, `idFromParam` |
| `competitionAssets.js` | Tour logo path, tour page path, federal page/logo — all from the tour name |
| `camps.js`, `coaches.js`, `parks.js` | Camp and coach paths, public column lists, grouping camps by coach, coach order (next camp date, never popularity), form rules mirroring the CHECKs |
| `videoSource.js` | URL → platform + id, with an explicit host check (a lookalike URL once reached an iframe) |
| `pageViews.js` | `PAGE_ROUTES` whitelist + `routePattern(pathname)`; mirrors the SQL seed |
| `vuDuJour.js` | Once-per-day dedup, one `localStorage` key per counter |
| `uploadLimits.js`, `compressImage.js` | Upload caps with a usable message; in-browser thumbnail shrinking |
| `judge/model.js` | Course: zones + pulleys, 2nd-pass twins, renumbering, snapshot/restore (pure, immutable) |
| `judge/runModel.js` | Run rows, riders, run-2 drafts, `/100` scoring with `DNS`/`FRS`. **Mutates** the rows it is handed — the reducer always passes a deep clone |
| `judge/heatStore.js` | `heatReducer` + `useHeatStore`, autosave per course code |
| `voiceMatch.js` | Dictation → figure (normalization, alias index, tiered confidence), 100 % local |
| `normalizeJib.js` | Vocabulary-driven jib composer; a trick = a `VOCAB` line (source `scripts/jib-atoms.md`) |
| `whisperStt.js` | Model registry (incl. 2 house fine-tunes), bias prompting, `transcribe`, audio → mono 16 kHz |
| `voiceDataset.js` | IndexedDB sample store + `.zip` audiofolder export |

## Voice pipeline

Two house models on Hugging Face, loaded at runtime: `almorelle/whisper-wakeref-onnx` (tricks, whisper-base fp32, **with** vocabulary bias) and `almorelle/whisper-wakeref-jib-onnx` (jib passes, whisper-small q8, **without** bias, then `normalizeJib`). `/entrainement-juge/voix` is the lab (Web Speech, stock Whisper sizes, dataset recorder). `lib/judge/voice.js` (`useJudgeVoice`) is the production consumer: a **non-blocking queue** — the judge dictates, the entry goes pending, a background worker transcribes (8–15 s per pass) and fills it in; the judge validates after the run. Training pipelines in `training/{tricks,jib}/`.

## Authorization model

No app server, so **PostgreSQL RLS + grants are the security boundary** — and both are needed (a policy decides rows, a grant decides the table; `figure_views` once had the first without the second on the live DB).

- `anon` reads published content (`figures`, `competitions`, `camps`; competition videos, coaches and parks through a published event; non-takedown `videos`, `categories`, `prerequisites`, `page_routes`) and inserts into the four inboxes and `compositions` (column-scoped, rate-limited). It may execute the public RPCs: search, home rows, five view trackers, `get_composition`, `get_parcours`, `list_judge_runs`, `get_judge_run_solution`.
- `authenticated` (the single admin) gets full CRUD on content, via policies `to authenticated using ((select private.is_admin()))` (sub-select = evaluated once per query). `is_admin()` looks the account up in `private.admins`, a schema the API does not expose; being signed in is not enough (migration 0040).
- **`judge_runs` and `parcours` have no `anon` policy** — public access only through `security definer` RPCs.
- **Stats RPCs are invoker + `authenticated`-only**, so the counters' admin-only RLS still applies.
- **Storage:** public bucket reads, but listing (`storage.objects` SELECT), upload and delete are admin-only; 25 MB per file at the bucket.
- **Edge Functions** are reachable with the public anon key. The three webhook-invoked ones require a shared-secret header (`x-wakeref-hook`); all four HTML-escape what they receive. `send-contact`, called from the browser, can only validate and bound its input — a secret there would ship in the bundle.
- The client-side `AdminLayout` guard is UX only.

## API design

No REST API is authored. The contract surface: **PostgREST** over tables and the two views; **26 RPCs** (10 `security definer`); **Storage** (`videos` bucket, name conventions `thumbnails/<shortcode>.jpg`, `competitions/tours/<slug>.png`); **Edge Functions** `send-contact` (browser) and three DB-webhook alerts. Details in `api-contracts.md`.

## Source tree

Top-level folders: `project-overview.md`; pages, components and hooks: `component-inventory.md`. Entry points: `index.html` → `src/main.jsx` → `src/App.jsx`; the only Supabase client is `src/lib/supabase.js`.

## Development & deployment

- `npm run dev` / `npm run build` (generates `public/sitemap.xml` best-effort) / `npm run lint`. See `development-guide.md`.
- Static `dist/` on Vercel with two `VITE_*` env vars; schema restored from a backup with `scripts/restore.sh`, then numbered migrations; Edge Functions, secrets and three webhooks configured separately. See `deployment-guide.md`.
- Daily GitHub Action: `pg_dump` and a copy of the `videos` bucket, to a private Google Cloud Storage bucket; restore procedure in `recovery.md`.

## Testing strategy

**No test runner.** `npm run lint` is the only automated check (currently 9 errors / 7 warnings, all in the judging module — accepted WIP; the rest is clean). Two Node harnesses act as targeted checks: `scripts/test-normalize-jib.mjs` (jib composer) and `scripts/test-page-routes.mjs` (JS ↔ SQL whitelist drift). Everything else is manual verification, including checking pages as `anon`.

## Notable cross-cutting concerns

- **i18n:** public UI in `translations.js` (`{fr,en}`), DB content in `_en` columns. Admin and judging surfaces are French-only by design.
- **Design system:** "papier" — ink + magenta, accent shade scale for families, state colors kept for feedback, Bebas / Permanent Marker / Archivo, no shadows, sharp corners (`src/index.css`).
- **SEO:** `SEO.jsx` sets title/meta/OG/canonical/`noindex` imperatively; sitemap generated at build with a documented list of deliberate omissions (forms, legal pages, unlinked tools, shared runs).
- **PWA:** autoUpdate SW; fonts + hero poster precached; STT excluded.
- **Privacy:** audio never leaves the device; view counters carry no identifier.
- **Abuse control:** rate-limit triggers on the four inboxes and `compositions`; 50 KB caps on `compositions.data`, `parcours.data`, `judge_runs.solution`; `^https?://` CHECKs on every competition, camp, coach and park link; column-scoped anon grants.
- **In-DB invariants:** acyclic built-on tree; `rotation_type ⊆ {ole, handle_pass}`; `judge_runs.difficulty`; competition and camp dates ordered and year-only = Dec 31.

## Architectural risks / watch-items

1. **No automated tests.** Lint is the only guard; the judging module's 16 lint findings are accepted WIP noise.
2. **Hand-managed schema.** Live DB → migrations → `post_restore` + `schema.sql`, all kept in sync by hand. Two known failure modes: a view recreated without `security_invoker` (leaks unpublished rows) and a table created with a policy but no grant.
3. **`send-contact` has no rate limit.** Since 2026-09-30 it validates, bounds and escapes its input, but any caller with the (public) anon key can still send well-formed messages to `NOTIFY_EMAIL` as fast as they like. A real cap needs server-side state — e.g. routing the form through a rate-limited table + webhook like the other inboxes, which would contradict the privacy policy's "transmitted by e-mail, then deleted" unless it is rewritten. Impact bounded: mail only goes to the admin.
4. **Rate limits are global, not per submitter** — ten posts in a minute close a form for everyone. Per-IP limiting would need an Edge Function or a captcha.
5. **Judging state is device-local and unbacked.** Clearing a judge's site data loses a heat.
6. **Values referenced by name, not by key.** Scoring grids reference figure slugs (`SCORING_SLUGS`, dev-only guard); tour logos and pages hang on `slugify(tour_name)` — renaming a tour detaches its logo until the file is renamed.
7. **`competition_videos` saved by delete-then-insert without a transaction** — a network cut in between empties the list. Accepted while one admin edits; the fix is an RPC like `set_camp_coaches`, which already does it for camps.
8. **Uploaded file type is not verified** (no magic-byte check); bounded by admin-only writes.
9. **Admin rights rest on one row in `private.admins`** (migration 0040). An account missing from it signs in but can neither write nor read private data. New admin policies must call `private.is_admin()`, never test `authenticated`. Sign-ups stay disabled anyway: `authenticated` keeps table-wide INSERT on the public inboxes, without anon's column restrictions.
10. **The database cannot be rebuilt without a backup.** The daily job is the only source of dumps, so a failing run must not be ignored. See `recovery.md`.
11. **Two parallel grid implementations** (`compoGrids.js` and `France2026.jsx`'s `RAW_GRIDS`) — intentional, but a rules change must be applied twice.
