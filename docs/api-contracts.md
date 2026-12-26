# API Contracts — WakeRef

> Generated: 2026-06-11 · Updated: 2026-12-25 (camps, coaches, parks, backups)

WakeRef has **no custom HTTP/REST API layer of its own**. The browser talks straight to Supabase:

1. **PostgREST** — auto-generated REST over the `public` schema, through `@supabase/supabase-js` (`.from(...)`, `.rpc(...)`). What a client may do is governed entirely by **RLS policies + grants** (see `data-models.md`).
2. **Postgres RPC functions** — the explicit, hand-written contract for anything that shouldn't be a raw table query.
3. **Supabase Storage** — the public `videos` bucket.
4. **Supabase Edge Functions** (Deno) — four server-side endpoints for transactional email.

The singleton client lives at `src/lib/supabase.js`, created from `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (it throws at startup if either is missing).

---

## 1. RPC functions (the explicit contract)

26 callable functions (trigger functions aside), all defined in `scripts/wakeref_post_restore.sql`. Every `security definer` one pins `set search_path = public`.

### Public (`anon` + `authenticated`)

| Function | Returns | Security | Used by |
|----------|---------|----------|---------|
| `search_figures(query text)` | `setof figures_full` | invoker | `lib/searchFigures.js` → Navbar menu search, `Home`, `Figures`, `RunSaisie` (Compo / training) |
| `home_stats()` | `(total_figures, figures_with_video)` | invoker | `Home`, `AdminDashboard` |
| `most_viewed_figures(days = 30, lim = 5)` | `setof figures_card` | **definer** | `Home` |
| `recent_video_figures(lim = 5)` | `setof figures_card` | invoker — relies on `figures_card`'s `security_invoker` to hide unpublished rows | `Home` |
| `track_figure_view(fig_id int)` | `void` | **definer** | `hooks/useTrackFigureView` (in `FigureDetail`) |
| `track_page_view(p text)` | `void` | **definer**, bounded by the `page_routes` whitelist | `hooks/useTrackPageView` (in `PublicLayout`) |
| `track_competition_view(cid bigint)` | `void` | **definer**, published comps only | `hooks/useTrackCompetitionView` (in `CompetitionDetail`) |
| `track_camp_view(cid bigint)` | `void` | **definer**, published camps only | `hooks/useTrackCampView` (in `CampDetail`) |
| `track_coach_view(cid bigint)` | `void` | **definer**, coaches linked to a published camp only | `hooks/useTrackCoachView` (in `CoachDetail`) |
| `get_composition(cid text)` | `table(name, data jsonb)` | **definer** | `Compo` (`/composition/:id`) |
| `get_parcours(code text)` | `table(id, name, data jsonb)` | **definer** | `lib/judge/api.js` → `JudgeView` (`/juge/:code`) |
| `list_judge_runs(p_discipline = null, p_difficulty = null)` | run metadata — **no `solution`** | **definer** | `JudgeTraining` |
| `get_judge_run_solution(p_id bigint)` | `table(grid_key, solution jsonb)` | **definer** | `JudgeTraining` (on "Évaluer") |
| `immutable_unaccent(text)` | `text` | immutable | internal (index + search) |

The definer functions exist for one reason: they are the **only** public path into tables that grant `anon` nothing (`compositions`, `parcours`, `judge_runs`) or into write-only counters (`figure_views`, `page_views`, `competition_views`, `camp_views`, `coach_views`). Each write RPC silently ignores an unknown target (`where exists …`) rather than raising.

### Admin only (`authenticated`)

| Function | Returns | Used by |
|----------|---------|---------|
| `figures_without_videos()` | `setof figures_full` | `AdminNoVideos`, `AdminDashboard` |
| `figures_without_uploaded_videos()` | `setof figures_full` | `AdminNoVideos`, `AdminDashboard` |
| `view_stats_totals()` | `(views_30d, views_365d, views_total, first_day, last_day, figures_tracked)` | `AdminViews`, `AdminDashboard` |
| `views_by_month(months = 12)` | `(month, views)` — empty months included via `generate_series` | `AdminViews` |
| `top_viewed_figures(days = 30, lim = 10)` | `(figure_id, name, slug, sport, published, views)` — **includes unpublished** | `AdminViews` |
| `never_viewed_figures(days = 365)` | published figures with no view in the window | `AdminViews` |
| `page_view_stats()` | per `page_routes` row: `views_30d, views_365d, views_total` (never-viewed pages at 0) | `AdminViews` |
| `page_view_span()` | `(first_day, last_day, views_total)` | `AdminViews` |
| `competition_view_stats()` | every published comp with `date_precision`, `tour_name`, `cancelled`, `views_30d`, `views_total` | `AdminViews` |
| `camp_view_stats()` | every published camp with `date_precision`, `cancelled`, `views_30d`, `views_total` | `AdminViews` |
| `coach_view_stats()` | every public coach with `views_30d`, `views_total` — **never to be shown or sorted by on a public page** | `AdminViews` |
| `set_competition_videos(cid bigint, vids jsonb)` | `void` — replaces a competition's video list (`[{url, title}]`) in one transaction, array order = display order | `CompetitionForm` |
| `claim_contact_send()` | `boolean` — books one contact send, `false` past the cap; `service_role` only | Edge Function `send-contact` |
| `set_camp_coaches(cid bigint, ids bigint[])` | `void` — replaces a camp's coach list in one transaction, array order = display order | `CampForm` |

The nine stats functions are **deliberately not `security definer`**: they read with the caller's rights, so the admin-only RLS on the counter tables still applies. They count views, not visitors — `/admin/vues` says so on screen and must keep doing so.

### Notes on specific functions

- **`search_figures(query)`** — matches when the French `tsvector` over `name + description` matches `plainto_tsquery('french', raw)`, **or** the compacted name contains the compacted query (`backr` → "Back Roll"). Ranked exact name → prefix → substring → description-only, then `ts_rank`, then name. Client side, `lib/searchExpand.js` tokenizes and expands the query (`tb3` → `ts`,`bs`,`3`; `backroll` → `back roll`); `lib/searchFigures.js` issues **one RPC per term in parallel**, intersects by id, and sorts naturally (`180 < 360 < 1080`).
- **`home_stats()` / `figures_without_*()`** — switch-group aware: a figure "has a video" if any member of its group has a non-takedown one.
- **`list_judge_runs()` / `get_judge_run_solution(id)`** — split on purpose so a trainee judges before revealing the answer. A *soft* no-peek: the second RPC is callable early by anyone who wants to, but the solution is never embedded in a listing.
- **`most_viewed_figures` / `recent_video_figures`** — return display-ready `figures_card` rows; the home needs no second round-trip.

---

## 2. PostgREST table access (per role)

| Table / View | `anon` | `authenticated` (admin) |
|--------------|--------|--------------------------|
| `figures_full`, `figures_card` (views) | SELECT (RLS of `figures` applies) | SELECT |
| `figures` | SELECT (`published`) | full |
| `categories`, `prerequisites` | SELECT | full |
| `videos` | SELECT (non-takedown) | full |
| `competitions` | SELECT (`published`) | full |
| `competition_videos` | SELECT (published parent) | full |
| `camps` | SELECT (`published`) | full |
| `camp_coaches` | SELECT (published camp) | full |
| `coaches` | SELECT (linked to a published camp) | full |
| `parks` | SELECT (linked to a published competition or camp) | full |
| `video_submissions` | INSERT (6 content columns) | SELECT, UPDATE |
| `takedown_requests` | INSERT (`video_id, name, email, message`) | SELECT |
| `competition_submissions`, `camp_submissions` | INSERT (`name, date_text, url`) | SELECT, UPDATE |
| `compositions` | INSERT (`id, name, score, data`) | SELECT, DELETE |
| `page_routes` | SELECT | SELECT |
| `figure_views`, `page_views`, `competition_views`, `camp_views`, `coach_views` | — (RPC only) | SELECT |
| `judge_runs` | — (RPC only) | full |
| `parcours` | — (RPC only) | full |

Public inserts into the four inboxes and `compositions` are rate-limited by triggers and fail with `errcode PT429` + a French message that the forms surface (see `data-models.md` → *Rate limits*).

### Page → data-access map

| Page / module | Tables · RPC · Storage |
|---------------|------------------------|
| `PublicLayout` (`App.jsx`) | rpc `track_page_view` (via `useTrackPageView`) |
| `Home` | `figures_card`, `videos`, rpc `home_stats`, `most_viewed_figures`, `recent_video_figures` (+ `search_figures` via lib), Storage `getPublicUrl` |
| `Figures` | `figures_card` (+ `search_figures` via lib) |
| `FigureDetail` | `figures_full`, `takedown_requests` (insert), rpc `track_figure_view`; video cards via `VideoCards` (Storage `getPublicUrl`) |
| `Quiz` | `figures_full`, Storage `getPublicUrl` |
| `Competitions` | `competitions` (explicit column list, published, `.limit(2000)`) |
| `CompetitionDetail` | `competitions`, `competition_videos`, rpc `track_competition_view`; `VideoCards`, `RemoteLogo` |
| `TourCompetitions` / `FederalCompetitions` | `competitions` — all years; federal page filters `affiliation = 'federal'` in the query, tour page matches `slugify(tour_name)` client-side (no column carries the slug) |
| `Camps` · `Coaches` | `camps` with their coaches and park (explicit column lists; coaches are grouped client-side by `lib/coaches.js`) |
| `CampDetail` | `camps`, rpc `track_camp_view`; `RemoteLogo`, `CoachAvatar` |
| `CoachDetail` | `coaches`, rpc `track_coach_view` |
| `SubmitCompetition` · `SubmitCamp` | `competition_submissions` · `camp_submissions` (insert, through the shared `SubmitListing`) |
| `Compo` | `figures` (dev-only slug-drift guard), `compositions` (insert), rpc `get_composition` |
| `CompositionSimple` (`/grille-composition-old`) · `France2026` (`/grille-composition`) | none — fully local |
| `JudgeTraining` (`/entrainement-juge`) | rpc `list_judge_runs`, `get_judge_run_solution`, Storage `getPublicUrl` |
| `JudgeVoice` (`/entrainement-juge/voix`) | `figures_card` (cached locally); HF CDN models; IndexedDB dataset |
| `judge/JudgeView` (`/juge/:code`) | rpc `get_parcours` once — everything after is local; `figures_card` for the voice matcher (`lib/judge/voice.js`) |
| `Contact` | Edge Function `send-contact` |
| `SubmitVideo` | `figures`, `video_submissions` (insert) |
| `Legal` | none — static |
| `admin/AdminDashboard` | `figures`, `videos`, `video_submissions`, `takedown_requests`, `compositions`, `competitions`, `competition_submissions`, `camps`, `camp_submissions`, rpc `home_stats`, `figures_without_*`, `view_stats_totals`, Storage `list` |
| `admin/AdminFigures` · `FigureForm` | `figures`, `figures_full`, `categories`, `prerequisites` |
| `admin/AdminVideos` | `figures`, `videos`, Storage `upload`/`remove`; `VideoThumbField` |
| `admin/AdminNoVideos` | `videos`, rpc `figures_without_*`, Storage `list` |
| `admin/AdminTodo` | `takedown_requests`, `videos`, `video_submissions`, `competition_submissions`, `camp_submissions` |
| `admin/AdminCompositions` | `compositions` |
| `admin/AdminJudgeRuns` · `JudgeRunForm` | `judge_runs`, Storage `upload`/`remove`/`list` |
| `admin/AdminParcours` · `ParcoursSetup` | `parcours` (via `lib/judge/api.js`) |
| `admin/AdminCompetitions` · `CompetitionForm` | `competitions`, `competition_videos`, rpc `set_competition_videos`, Storage `upload`/`remove`; `VideoThumbField` |
| `admin/AdminCamps` · `CampForm` | `camps`, rpc `set_camp_coaches`, Storage `upload`/`remove`; `CoachPicker`, `ParkPicker` |
| `admin/AdminCoaches` · `CoachForm` | `coaches`, Storage `upload`/`remove` |
| `admin/AdminParks` · `ParkForm` | `parks`, Storage `upload`/`remove` |
| `admin/EntityPicker` (behind `CoachPicker` and `ParkPicker`) | `coaches` or `parks` (search, create in place) |
| `admin/AdminViews` | the nine admin stats RPCs |
| `admin/AdminSpecial` | none — a hand-held list of unlinked public pages |

---

## 3. Storage — `videos` bucket (public, 25 MB per file)

Accessed via `supabase.storage.from('videos')`:
- `getPublicUrl(path)` — builds a URL from a string **without checking the file exists**; `RemoteLogo` and `VideoCards` fall back gracefully on the first load error.
- `list(prefix)` — **admin only** since migration 0025 (used to detect existing thumbnails).
- `upload` / `remove` — admin only. No UPDATE policy: replace = `remove` + `upload`, never `upsert`.
- Every upload form must call `refusSiTropLourd()` (`lib/uploadLimits.js`: 25 MB video, 5 MB image) before uploading.

Naming conventions (resolved by name, not by a stored reference): `thumbnails/<shortcode>.jpg` (YouTube/Instagram thumbnails, shared by figure and competition videos), `competitions/tours/<slug>.png` (tour logo from `slugify(tour_name)` — PNG only), `competitions/ffsnw.png` (federal logo). Posters, logos and photos are stored by path instead: `competitions/`, `camps/`, `coachs/`, `parks/`, with UUID names.

Backups live outside Supabase, in a private Google Cloud Storage bucket the app never touches (see `recovery.md`).

---

## 4. Edge Functions (Deno · Resend)

Source under `supabase/functions/`. All read `RESEND_API_KEY` and `NOTIFY_EMAIL`, and always send **to** `NOTIFY_EMAIL`.

| Function | Invoked by | Guard | Sends |
|----------|-----------|-------|-------|
| `send-contact` | browser — `supabase.functions.invoke('send-contact', { body })` in `Contact.jsx` | CORS preflight; POST only (405); validates the email format and caps `name` ≤ 120, `email` ≤ 254, `message` ≤ 5000 (400 otherwise, same bounds as the form's `maxLength`); strips line breaks from the name (it goes into the subject); **HTML-escapes** every field; 500 if a secret is unset; **429** past 5 sends / min or 30 / day (global), counted by rpc `claim_contact_send` with the project's secret key (`SUPABASE_SECRET_KEYS`, injected). **No shared secret** — see below | from `contact@wakeref.app`, `reply_to` = sender |
| `notify-video-submission` | DB webhook on `video_submissions` INSERT | **shared secret** `x-wakeref-hook` = `WAKEREF_HOOK_SECRET` (403 / 500 if unset); re-validates the payload (400 on bad shape; integer `figure_id`; links rendered only if `^https?://`); **HTML-escapes** every field | from `notifications@wakeref.app` |
| `notify-competition-submission` | DB webhook on `competition_submissions` INSERT | **shared secret**: header `x-wakeref-hook` must equal `WAKEREF_HOOK_SECRET` (403 otherwise, 500 if unset); re-validates the payload (400 on bad shape, `^https?://` on the URL); **HTML-escapes** every field | from `notifications@wakeref.app` |
| `notify-camp-submission` | DB webhook on `camp_submissions` INSERT | same code as `notify-competition-submission` (`_shared/notifySubmission.ts`), so the same guards; editing it means redeploying both | from `notifications@wakeref.app` |

Why the secret: `verify_jwt` is satisfied by the anon key, which is public by construction — without it the function is a mail relay anyone can post to directly, bypassing the table's CHECKs and rate limit. The three webhook-invoked functions share the same secret. `send-contact` can't use one: it is called from the browser, so any secret would ship in the bundle. It is limited to what works without storing the message (the privacy policy promises contact messages only transit by e-mail): validation, bounds, escaping, and a global cap that stores only send times (see *Watch-items* in `architecture.md`).

Responses: `{ ok: boolean }` (200 / 500), plus `{ ok: false, reason }` on the guarded function's rejections.

---

## 5. Device-local contracts (no server involved)

These keys are as much a contract as the SQL ones — renaming one silently drops a judge's heat or a visitor's draft.

| Store | Key | Written by | Holds |
|-------|-----|------------|-------|
| localStorage | `wakeref_lang` | `LanguageContext` | `fr` \| `en` |
| localStorage | `wakeref_theme` | `ThemeContext` | `dark` \| `light` |
| localStorage | `wakeref_facet` | `FigureDetail` | last-selected discipline facet for tips |
| localStorage | `wakeref_compo` | `Compo` | current run draft (incl. `gridKey`) |
| localStorage | `wakeref_composition_simple` | `CompositionSimple` | legacy composition draft |
| localStorage | `wakeref_france2026` | `France2026` | France 2026 sheet state |
| localStorage | `wakeref_figures_vues` · `wakeref_pages_vues` · `wakeref_competitions_vues` · `wakeref_camps_vues` · `wakeref_coachs_vues` | `useTrack*View` via `lib/vuDuJour.js` | today's already-counted ids/patterns — **one key per counter**, replaced on the next day's first visit. `useTrackFigureView` also sweeps the legacy `wakeref_viewed_<id>_<date>` keys |
| localStorage | `wakeref_voice_figures` | `JudgeVoice`, `lib/judge/voice.js` | cached `figures_card` catalogue so the matcher works offline |
| localStorage | `wakeref_heat_<code>` | `lib/judge/heatStore.js` | **the whole heat**: riders, runs, scores, cursors — autosaved per course code |
| IndexedDB | `wakeref_voice_dataset` / `samples` | `lib/voiceDataset.js` | (audio blob, label) pairs; leaves the device only via explicit `.zip` export |

External runtime dependency: Whisper weights are fetched from the **Hugging Face CDN** on first use (`almorelle/whisper-wakeref-onnx`, `almorelle/whisper-wakeref-jib-onnx`, plus stock `onnx-community/whisper-*` for comparison) — never bundled, never precached.

---

## Auth

Email/password, admin-only, via Supabase Auth (`signInWithPassword`). Sign-ups are disabled in the Supabase dashboard — a setting nothing in the repo enforces. The single account is created there and listed in `private.admins`, which the admin policies check through `private.is_admin()`. Session handling in `src/hooks/useAuth.js`; route guarding in `src/pages/admin/AdminLayout.jsx`, which is **UX only** — authorization is enforced server-side by the `is_admin()` policies and the grants.
