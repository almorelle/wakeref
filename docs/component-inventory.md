# Component & Page Inventory — WakeRef

> Generated: 2026-06-11 · Updated: 2026-12-25 (camps, coaches, parks, backups)

WakeRef is a React 19 SPA. UI is plain function components with **CSS Modules** (`*.module.css`) per component/page, plus one global design system in `src/index.css`. No UI library, no Tailwind. Icons come from `@tabler/icons-react`, wrapped by a single `Icon` component.

## Design system — direction « papier »

Applied site-wide in August 2026 (source: `proto-assets/design.md` + mockup v7). A printed fanzine rather than an interface: ink on paper, dotted rules, sharp corners, **no shadows**, paper grain on `body`. Tokens in `src/index.css` are authoritative.

- **Ink + magenta only.** Category, sport and discipline colors are gone; the legacy aliases (`--c-wake`, `--c-ws`, `--c-seated`) now all resolve to ink. To tell families apart in a list, use the **accent shade scale** `--c-accent-s1…s5` — e.g. kicker / jib / air / off-course = s1 / s2 / s3 / s4 in the Compo, `ParcoursSetup`, `/juge` and the course minimap. A shade never carries text (s1 is pale in the dark theme, s4 in the light one): it goes on a thick left border or a frame.
- **State feedback keeps its color** (`--c-danger`, `--c-success`): success/error, judging corrections, quiz answers, judge ratings and falls. A state distinguished by its label alone is a regression.
- **Text on a solid fill** uses `--c-bg` (flips with the theme) for ink/state fills, `#fff` for magenta fills.
- **Type:** Bebas Neue (`--font-title`) for names and titles, Permanent Marker (`--font-hand`) for annotations and stamps only, Archivo (`--font-body`) for text and all UI chrome.
- **Themes:** light = paper `#dcd2de`, dark = "night edition" `#1a1420`; the toggle stays.
- `--r-sm…xl` are all `0`; `--r-round` is reserved for genuinely circular things (play button, quiz score, rating dots).
- **No duotone filter on videos** (tried, removed).

## State management

No Redux/Zustand. React-local state, two Contexts, and one `useReducer` store for the judge app:

| Context / store | File | Exposes | Persistence |
|-----------------|------|---------|-------------|
| `LanguageProvider` | `contexts/LanguageContext.jsx` (hooks in `language-context.js`) | `useLanguage()` → `{lang, setLang}`; `useLocalizedField()` → `_en` field with FR fallback | `wakeref_lang`; defaults to browser language, then `fr` |
| `ThemeProvider` | `contexts/ThemeContext.jsx` (hook in `theme-context.js`) | `useTheme()` → `{theme, setTheme, toggleTheme}` | `wakeref_theme`; defaults to `prefers-color-scheme`; sets `data-theme` + `theme-color` meta |
| `useHeatStore` | `lib/judge/heatStore.js` | heat state (riders, runs, scores, cursors) + `dispatch` | `wakeref_heat_<code>`, autosaved on every change |

> Import the hooks from the `-context.js` modules, not from the `.jsx`: provider files export only their Provider so they stay fast-refresh clean. Same reason `lib/videoSource.js` and `hooks/useInView.js` live outside the components that use them.

Provider order (`main.jsx`): `BrowserRouter` → `ThemeProvider` → `LanguageProvider` → `App`. Admin toasts: a single `useToast` lives in `AdminLayout` (which never unmounts between admin pages) and is handed to pages through `useOutletContext()`, so a toast survives a `navigate()`.

## Hooks

| Hook | File | Purpose |
|------|------|---------|
| `useAuth` | `hooks/useAuth.js` | `{session, loading, signIn, signOut}`; subscribes to `onAuthStateChange` |
| `useToast` | `hooks/useToast.js` | `{toasts, toast(message, type, opts), dismiss}`; auto-dismiss 3.5 s, optional action |
| `useScrollDrive` | `hooks/useScrollDrive.js` | Scroll-driven animation progress (home) |
| `useInView` | `hooks/useInView.js` | Mounts heavy content (video metadata, thumbnails) when near the viewport; mounts immediately without `IntersectionObserver` |
| `useTrackFigureView(id)` | `hooks/useTrackFigureView.js` | `track_figure_view` once per day per browser; sweeps legacy `wakeref_viewed_*` keys |
| `useTrackPageView()` | `hooks/useTrackPageView.js` | `track_page_view` for the current route **pattern**, called once in `PublicLayout`; unlisted routes send nothing |
| `useTrackCompetitionView(id)` | `hooks/useTrackCompetitionView.js` | `track_competition_view` by id; pass `null` until the comp is loaded (a 404 writes nothing) |
| `useTrackCampView(id)` · `useTrackCoachView(id)` | `hooks/useTrackCampView.js` · `useTrackCoachView.js` | Twins of the previous one, for camps and coaches |
| `useT` | `i18n/useT.js` | Current-language translation map |
| `useLanguage`, `useLocalizedField`, `useTheme` | `contexts/*-context.js` | (above) |
| `useHeatStore` | `lib/judge/heatStore.js` | Heat state + autosave for the judge app |
| `useJudgeVoice` | `lib/judge/voice.js` | Push-to-talk recorder + non-blocking transcription queue for the Run tab |

All five trackers are best-effort: errors are swallowed, a failed measurement never shows.

## Shared components (`src/components/`)

| Component | Purpose |
|-----------|---------|
| `Navbar` | No inline items: burger + title + theme / language / search. Everything else sits in a **full-screen menu** with a live search (`searchFigures`, capped result count, then a link to the catalogue). No mobile bottom bar anymore |
| `Footer` | Site shortcuts + the entry points to `/submit`, `/competitions/proposer`, `/wake-camps/proposer`, `/legal`, `/terms`, `/privacy` |
| `RunSaisie` | **Shared run-capture UI** for `Compo` and `JudgeTraining`; add modes, approach axis, rewind toggle and jib lists are driven by the active grid (`lib/compoGrids.js`). Obstacle families shown with the accent shade scale |
| `VideoCards` | **The single video card**, used by figure and competition pages. Owns platform detection (`lib/videoSource.js`, URL first, `source_type` fallback), thumbnail resolution and its failure, deferred mounting (`useInView`) and the outbound link. **No embedded player anywhere** — YouTube/Instagram open on the host in a new tab. `variant="figure"` (thumbnail alone, title/credit below) or `variant="competition"` (title + CTA over the thumbnail). A YouTube row with no parsable id renders an inert placeholder |
| `CompetitionRibbon` | **The single feed**, for competitions and camps: vertical timeline, future at the top. Camps swap wording and targets through `copy`, `toPath`, `suggestTo` and `parkInName`. Queries nothing — rows arrive sorted/filtered. `suggest` adds the "?" contribution row (agenda only). `timeline` (default on) groups scroll-to-now on mount, year separators, the "aujourd'hui" tape and the compact form of past/other-year rows; tour pages turn it off (one size for every round, past rounds told apart by ink only) |
| `CampsHeader` | Title of the camps section + sticky Calendar / By coach switch |
| `CampList` | Plain list of camps (date, name, place), in the order received |
| `CoachAvatar` | A coach's photo, or initials without one |
| `RemoteLogo` | Bucket image resolved by naming convention; `getPublicUrl` never checks existence, so it falls back on the first error (to nothing, or to the provided `fallback`, e.g. initials). Reserves a min width equal to `height` so a lazy image of zero area still loads; `eager` for logos high on the page |
| `Icon` | String name → Tabler icon (the one import surface) |
| `FigureCard` | Trick card for lists/grids |
| `FilterDropdown` | Multi-select filter on `/figures` |
| `Badges`, `DifficultyDots` | Difficulty / sport / attribute badges; 1–5 dot indicator |
| `LangSwitcher` | FR/EN toggle |
| `SEO` | Imperatively sets title / meta / OG / canonical / `noindex` per page & language (no react-helmet) |
| `Toast` | Renders the `useToast` queue |
| `ScrollToTop` | Resets scroll on route change (except where a page restores its own position) |
| `judge/CableMinimap` | Course minimap SVG — pulleys, zones by type (accent shades), start/finish marks, current zone drawn thicker on top. Geometry ported verbatim from the prototype; used by `/juge` and `admin/ParcoursSetup` |

## Public pages (`PublicLayout`: Navbar + Footer, page views counted)

| Page | Route | Notes |
|------|-------|-------|
| `Home` | `/` | Cover clips (first clip hard-coded in `heroClips.js`, poster in `public/hero-poster.jpg`) + `home_stats`, **most-viewed** and **recent-video** rows |
| `Figures` | `/figures` | Searchable/filterable catalogue over `figures_card`; `?cat=` filter |
| `FigureDetail` | `/figures/:slug` | Description/tips per **discipline facet** (`wakeref_facet`), `VideoCards` + an in-place player for WakeRef-hosted uploads only, prerequisites, switch group, built-on tree, rotation breakdown, takedown form; counted via `useTrackFigureView` |
| `Quiz` | `/quiz` | Video guess-the-trick quiz with gender parity per session (`performer_gender`) |
| `Competitions` | `/competitions` | Agenda feed (`CompetitionRibbon` with `suggest`), anchored on today |
| `CompetitionDetail` | `/competitions/:idSlug` | Standalone comp page: `EventHeader` (shared with `CampDetail`: large date, name, park, taped poster; never the Dec-31 artefact), available live/entry links first, other links, missing ones last, `VideoCards variant="competition"`, affiliation block (tour logo + page link, or FFSNW logo + federal page link). Back link does `navigate(-1)` when arriving from the feed. Counted via `useTrackCompetitionView` |
| `TourCompetitions` | `/competitions/circuit/:slug` | Current year of one tour; loads all years so "no such tour" (404) differs from "no round this year" (stated) |
| `FederalCompetitions` | `/competitions/federales` | Named export of `TourCompetitions.jsx`, same view/hook; no 404, an empty year is stated |
| `Camps` | `/wake-camps` | Same feed as `/competitions` (`CompetitionRibbon`), every year in one ribbon |
| `CampDetail` | `/wake-camps/:idSlug` | Coaches take the primary slot, then the links; other camps of the year. Counted via `useTrackCampView` |
| `Coaches` | `/wake-camps/coachs` | Photo directory, sorted by next camp date — never by number of camps or views. Upcoming camps without a coach are listed at the bottom |
| `CoachDetail` | `/wake-camps/coachs/:idSlug` | One coach and their camps. Counted via `useTrackCoachView` |
| `SubmitCompetition` · `SubmitCamp` | `/competitions/proposer` · `/wake-camps/proposer` | Thin wrappers around `SubmitListing`. Name + free-text date + optional URL; validates the raw URL before `externalUrl` normalizes it; focus moves to the confirmation |
| `Compo` | `/composition`, `/composition/:id` | Run builder. Owns state, persistence, sharing; scoring in `lib/compoGrids.js`, capture in `RunSaisie`; canonical always `/composition` |
| `CompositionSimple` | `/grille-composition-old` | Legacy, `noindex`, unlinked (listed in `/admin/special`) |
| `JudgeTraining` | `/entrainement-juge` | Pick a published reference run → judge it with `RunSaisie` → `diffRuns` against the solution. Phases `select` → `judge` → `correct` |
| `JudgeVoice` | `/entrainement-juge/voix` | Voice lab (FR-only, unlinked): Web Speech vs local Whisper, the two house models, jib composer, IndexedDB dataset recorder + `.zip` export |
| `Contact` | `/contact` | → `send-contact` Edge Function |
| `SubmitVideo` | `/submit` | → `video_submissions`; shows the rate-limit/insert failure instead of claiming success |
| `Legal` | `/legal`, `/terms`, `/privacy` | Three named exports, split per route |
| `NotFound` | `*` | 404 — also what `/compo*`, `/judge*`, `/competition*` now return (legacy redirects removed 2026-09-13) |

`/competitions/proposer` and `/competitions/federales` are declared **before** `/competitions/:idSlug` in `App.jsx`, otherwise they would be read as competition ids. Same for `/wake-camps/proposer` and `/wake-camps/coachs`.

## Chromeless judging pages (no Navbar/Footer, French-only, not counted)

| Page | Route | Notes |
|------|-------|-------|
| `France2026` | `/grille-composition` | Full-screen France 2026 sheet. **Self-contained grids** (`RAW_GRIDS`) — independent of `compoGrids.js` on purpose so the official sheet doesn't move. State in `wakeref_france2026` |
| `judge/JudgeView` | `/juge`, `/juge/:code` | Code gate, loads a course (`get_parcours`), hosts two tabs over `useHeatStore` |
| `judge/HeatTab` | (tab) | Riders, run count, run-2 order, scores `/100` (`DNS` / `FRS`), live ranking, voice-model preload |
| `judge/RunTab` | (tab) | Zone-by-zone capture along the course (deck of upcoming zones, side rail int/ext, air bucket, ratings), push-to-talk through `useJudgeVoice` |

## Admin pages (`src/pages/admin/`, French-only by design)

All lazy-loaded and never bundled into the public chunk; guarded by `AdminLayout`. Labels are plain French literals, not `useT()` keys.

| Page | Route | Notes |
|------|-------|-------|
| `Login` | `/admin/login` | Outside the guard |
| `AdminLayout` | `/admin/*` wrapper | Auth guard, sidebar + mobile drawer (Esc closes), single toast host |
| `AdminDashboard` | `/admin` | Counts across tables (incl. competitions, camps and their submissions), thumbnail/video coverage, view totals |
| `AdminFigures` · `FigureForm` | `/admin/figures`, `/new`, `/:id/edit` | Figure CRUD + duplicate: bilingual fields, `sports[]` + per-discipline tips, discipline-aware `approach[]`, built-on parent, rotation builder |
| `AdminVideos` | `/admin/videos` | Upload/remove videos; `VideoThumbField` under the source link when no file is attached |
| `AdminNoVideos` | `/admin/no-videos` | Figures missing (uploaded) videos |
| `AdminTodo` | `/admin/a-traiter` | Single inbox: takedowns, video, competition and camp submissions, one `AdminPanel` each. `?open=retraits\|videos\|competitions\|camps` opens one panel; the dashboard and the alert e-mails link to it |
| `AdminCompositions` | `/admin/compositions` | List/delete saved runs |
| `AdminJudgeRuns` · `JudgeRunForm` | `/admin/runs-entrainement-juge`, `/new`, `/:id/edit` | Reference runs: metadata, video (upload or URL), `solution`, publish flag |
| `AdminParcours` · `ParcoursSetup` | `/admin/parcours`, `/new`, `/:id/edit` | Courses: cable direction, pulley count/start, zones (modules / air blocks), 2nd-pass twins, share code, duplicate |
| `AdminCompetitions` · `CompetitionForm` | `/admin/competitions`, `/new`, `/:id/edit` | Agenda CRUD, one-click cancel, publish flag, poster/logo upload (UUID names), ordered video links with `VideoThumbField` per row (validated, then saved by wholesale replace) |
| `AdminCamps` · `CampForm` | `/admin/camps`, `/new`, `/:id/edit` | Camps CRUD: poster, logo, links, coaches (`CoachPicker`), park (`ParkPicker`) |
| `AdminCoaches` · `CoachForm` | `/admin/coachs`, `/new`, `/:id/edit` | Coach sheets: name, Instagram, photo |
| `AdminParks` · `ParkForm` | `/admin/parks`, `/new`, `/:id/edit` | Park sheets: name, link, logo |
| `EntityPicker` | (control) | Search-or-create behind `ParkPicker` (single) and `CoachPicker` (multiple) |
| `AdminViews` | `/admin/vues` | The five counters: 30 d / 12 m / all-time totals with first-measure date, monthly curve (current month flagged partial, pre-measure months dropped), top 30 d vs 12 m, never-viewed figures, "Pages du site", competitions, camps, coaches. States on screen that it counts **views, not visitors** |
| `AdminSpecial` | `/admin/special` | Directory of public pages no menu leads to (`/grille-composition`, `/juge`, `/entrainement-juge/voix`, `/grille-composition-old`) plus the footer-linked ones kept out of the sitemap. **Hand-held on purpose — adding a public route means adding a line here** |

## i18n

`fr` (default) + `en`. Public UI strings in `src/i18n/translations.js` (`{ fr, en }`, ~920 lines). DB content bilingual via `field` / `field_en`, resolved by `useLocalizedField()` (FR fallback). **French-only by design:** the whole `/admin/*` back-office, and the judging surfaces (`/entrainement-juge/voix`, `/grille-composition`, `/juge/*`). The competitions and camps tables carry no translatable prose, so no `_en` columns.

## Static reference data (`src/data/`)

- `categories.js` — 14 categories `{id, name, slug, icon, color}` (color kept for data parity, not rendered).
- `heroClips.js` — cover clips; changing `HERO_FIRST` means re-running `node scripts/hero-poster.mjs`.

## Conventions for new UI

- One component per file with a co-located `*.module.css`; reuse the tokens and global classes of `index.css` (`.btn-icon`, `.spinner`…) before adding any.
- Before adding a hue, check it can't be a shade of the accent. State colors are the only exception.
- Icons through `Icon`. New public strings in both `fr` and `en`; new DB text in `field` + `field_en` pairs.
- Keep domain logic out of components (`src/lib/`, React-free).
- Video → `VideoCards`; competition or camp feed → `CompetitionRibbon`. Don't fork either.
- A new public route → a line in `AdminSpecial` if unlinked, and in `pageViews.js` + `page_routes` if it should be counted.
- `npm run lint` enforces the strict React-Compiler `react-hooks` rules — no synchronous `setState` in an effect body, no component declared during render, no ref access during render.
