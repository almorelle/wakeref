# Source Tree Analysis — WakeRef

> Generated: 2026-06-11 · Updated: 2026-09-30 (full rescan / deep) · Repository type: **monolith** (single React SPA + Supabase backend-as-a-service)

```
wakeref/
├── index.html                  # Vite entry HTML (mounts #root, loads /src/main.jsx)
├── vite.config.js              # Vite 8 (rolldown) + plugin-react + vite-plugin-pwa; vendor chunks; STT excluded from precache
├── eslint.config.js            # ESLint 9 flat config: src/ (browser+React), scripts/ + *.config.js (Node); `npm run lint` = `eslint .`
├── vercel.json                 # SPA rewrite-to-index + cache & security headers (no redirects — removed 2026-09-13)
├── package.json                # Scripts: dev / build (sitemap+vite) / preview / lint
├── .env.example                # VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
│
├── src/                        # ── Application source ──
│   ├── main.jsx                # ★ Entry: Router → ThemeProvider → LanguageProvider → App; PWA register; Vercel Analytics
│   ├── App.jsx                 # ★ Routing: PublicLayout / AdminLayout / chromeless judging routes; lazy() everywhere but /
│   ├── index.css               # Global design system — "papier" tokens (ink + magenta, accent shade scale s1–s5, sharp corners, no shadows)
│   │
│   ├── lib/                    # Data + domain logic (React-free unless noted)
│   │   ├── supabase.js         # ★ Singleton Supabase client (the only instance)
│   │   ├── searchFigures.js    # Query expansion → parallel RPC → id-intersection → natural sort
│   │   ├── searchExpand.js     # Tokenizer + abbreviation map (tb3 → ts/bs/3, backroll → back roll)
│   │   ├── trickDecomposition.js # Trick → rotation units (spin / rewinds / ole / handle-pass)
│   │   ├── compoGrids.js       # ★ Scoring engine: SCORING_SLUGS, jib helpers, 4 GRIDS, computeScore → /20
│   │   ├── judgeDiff.js        # LCS alignment by element type + binary correct/wrong verdict
│   │   ├── voiceMatch.js       # Dictation → figure matcher (alias index, phonetic normalization), 100% local
│   │   ├── normalizeJib.js     # Vocabulary-driven jib composer (add a trick = a VOCAB line)
│   │   ├── whisperStt.js       # Whisper registry (incl. 2 house fine-tunes), bias prompt, transcribe, audio→16 kHz
│   │   ├── voiceDataset.js     # IndexedDB sample store + .zip audiofolder export
│   │   ├── competitionDates.js # ★ Agenda: formatCompetitionDate, competitionState (past/live/upcoming), sort, slugify, competitionPath, idFromParam
│   │   ├── competitionAssets.js # Tour logo / tour page / federal page derived from the tour NAME (no entity)
│   │   ├── videoSource.js      # URL → platform (YouTube / Instagram / other) + ids; explicit host check
│   │   ├── pageViews.js        # PAGE_ROUTES whitelist (mirrors SQL `page_routes`) + routePattern(pathname)
│   │   ├── vuDuJour.js         # Once-per-day-per-browser dedup for the three view counters (one key per counter)
│   │   ├── uploadLimits.js     # refusSiTropLourd(): 25 MB video / 5 MB image, browser-side message only
│   │   ├── compressImage.js    # In-browser resize + JPEG re-encode (Instagram thumbnails)
│   │   ├── url.js              # externalUrl() / creatorHandle()
│   │   └── judge/              # ── Judging module domain (was lib/competition/ until 2026-09-13) ──
│   │       ├── api.js          # `parcours` CRUD: short-code, 23505 retry, DuplicateNameError, duplicate, getParcoursByCode
│   │       ├── model.js        # Course model: zones + pulleys, 2nd-pass twins, renumbering (pure/immutable)
│   │       ├── runModel.js     # Run rows, riders, run-2 drafts, /100 scoring (DNS / FRS) — mutates, reducer passes clones
│   │       ├── heatStore.js    # heatReducer + useHeatStore: heat state, cursors, autosave to wakeref_heat_<code>
│   │       └── voice.js        # useJudgeVoice: push-to-talk + non-blocking transcription queue (2 house models)
│   │
│   ├── contexts/               # Providers in .jsx, hooks in .js (keeps fast refresh clean)
│   │   ├── LanguageContext.jsx · language-context.js   # useLanguage / useLocalizedField
│   │   └── ThemeContext.jsx · theme-context.js         # useTheme
│   ├── hooks/
│   │   ├── useAuth.js          # supabase.auth wrapper (session/loading/signIn/signOut)
│   │   ├── useToast.js         # toast queue with auto-dismiss + optional action
│   │   ├── useScrollDrive.js   # scroll-driven animation driver (home)
│   │   ├── useInView.js        # deferred mounting near the viewport (video cards)
│   │   ├── useTrackFigureView.js · useTrackPageView.js · useTrackCompetitionView.js  # the three audience counters
│   │
│   ├── i18n/
│   │   ├── translations.js     # All public UI strings { fr, en } (~810 lines)
│   │   └── useT.js             # hook → current-language map
│   │
│   ├── data/                   # Static reference data mirrored from DB
│   │   ├── categories.js       # 14 categories (+ icons)
│   │   ├── contexts.js         # 4 trick contexts (kicker, feature, flat, air_trick)
│   │   └── heroClips.js        # Home cover clips (HERO_FIRST must match public/hero-poster.jpg)
│   │
│   ├── components/             # Shared UI (each with co-located *.module.css)
│   │   ├── Navbar.jsx          # Burger + title + theme/lang/search; everything else in a full-screen menu with live search
│   │   ├── Footer.jsx          # Site footer — entry point to legal pages and the two submission forms
│   │   ├── RunSaisie.jsx       # ★ Shared run-capture UI (Compo + /entrainement-juge), grid-driven add modes
│   │   ├── VideoCards.jsx      # ★ THE video card (figure + competition variants); never embeds, opens the host
│   │   ├── CompetitionRibbon.jsx # ★ THE competition feed (vertical timeline); queries nothing
│   │   ├── RemoteLogo.jsx      # Bucket image resolved by naming convention, fails silently to a fallback
│   │   ├── Icon.jsx            # Central @tabler/icons-react name map
│   │   ├── FigureCard.jsx · FilterDropdown.jsx · Badges.jsx · DifficultyDots.jsx
│   │   ├── LangSwitcher.jsx · SEO.jsx · Toast.jsx · ScrollToTop.jsx
│   │   └── judge/
│   │       └── CableMinimap.jsx # Course minimap SVG (pulleys / zones / current zone) — /juge + admin ParcoursSetup
│   │
│   └── pages/                  # Route components
│       ├── Home.jsx            # / — cover clips + home_stats, most-viewed and recent-video rows
│       ├── Figures.jsx         # /figures — search + filters over figures_card
│       ├── FigureDetail.jsx    # /figures/:slug — facets, VideoCards + in-place player for uploads, tree, breakdown
│       ├── Quiz.jsx            # /quiz
│       ├── Competitions.jsx    # /competitions — agenda feed (CompetitionRibbon, suggest row)
│       ├── CompetitionDetail.jsx # /competitions/:idSlug — standalone comp page (links, videos, affiliation)
│       ├── TourCompetitions.jsx # /competitions/circuit/:slug + named export FederalCompetitions (/competitions/federales)
│       ├── SubmitCompetition.jsx # /competitions/proposer — 3-field suggestion form
│       ├── Compo.jsx           # /composition, /composition/:id — state, persistence, share; scoring in lib/compoGrids
│       ├── CompositionSimple.jsx # /grille-composition-old — legacy, noindex
│       ├── France2026.jsx      # /grille-composition — chromeless France 2026 sheet (self-contained grids)
│       ├── JudgeTraining.jsx   # /entrainement-juge — judge a reference run, then diff against the solution
│       ├── JudgeVoice.jsx      # /entrainement-juge/voix — voice lab (FR-only, unlinked)
│       ├── Contact.jsx · SubmitVideo.jsx · Legal.jsx (3 named exports) · NotFound.jsx
│       ├── judge/              # ── Chromeless judge app (was pages/competition/) ──
│       │   ├── JudgeView.jsx   # /juge, /juge/:code — code gate, loads a course, hosts the 2 tabs
│       │   ├── HeatTab.jsx     # Riders, run count, run-2 order, scores (/100), ranking, voice preload
│       │   └── RunTab.jsx      # Zone-by-zone capture with push-to-talk dictation
│       └── admin/              # ★ Admin area — lazy-loaded, French-only, code-split out of the public bundle
│           ├── AdminLayout.jsx # Auth guard + sidebar/drawer nav + the single toast host (useOutletContext)
│           ├── Login.jsx · AdminDashboard.jsx
│           ├── AdminFigures.jsx · FigureForm.jsx          # figures CRUD (+ duplicate, rotation builder)
│           ├── AdminVideos.jsx · AdminNoVideos.jsx        # video CRUD/upload, coverage gaps
│           ├── VideoThumbField.jsx                        # drop/paste an Instagram thumbnail → thumbnails/<shortcode>.jpg
│           ├── AdminSubmissions.jsx · AdminTakedowns.jsx
│           ├── AdminCompositions.jsx                      # saved runs
│           ├── AdminJudgeRuns.jsx · JudgeRunForm.jsx      # /admin/runs-entrainement-juge
│           ├── AdminParcours.jsx · ParcoursSetup.jsx      # /admin/parcours — courses: build, share code, duplicate
│           ├── AdminCompetitions.jsx · CompetitionForm.jsx # /admin/competitions — agenda CRUD, cancel, publish
│           ├── AdminCompetitionSubmissions.jsx            # suggestion inbox
│           ├── AdminViews.jsx                             # /admin/vues — the three counters
│           └── AdminSpecial.jsx                           # /admin/special — hand-held directory of unlinked public pages
│
├── scripts/                    # ── Build & DB tooling ──
│   ├── generate-sitemap.js     # In `npm run build`: best-effort Supabase query → public/sitemap.xml (never fails the build)
│   ├── wakeref_post_restore.sql # ★ Executable: extensions, functions, views, tables, RLS, grants, triggers, bucket
│   ├── wakeref_schema.sql      # Reference dump of the 16 tables (context only — NOT executed)
│   ├── competition_parcours.sql # `parcours` table + get_parcours + policies
│   ├── migrations/             # 0001…0026, applied by hand in the Supabase editor (live DB = source of truth)
│   ├── jib-atoms.md            # ★ Source vocabulary for normalizeJib
│   ├── gen-aliases.mjs         # Spoken aliases for figures (voice matching)
│   ├── test-normalize-jib.mjs  # Harness for the jib composer
│   ├── test-page-routes.mjs    # Fails when src/lib/pageViews.js and the page_routes seed drift
│   ├── hero-poster.mjs         # Regenerates public/hero-poster.jpg from the first cover clip (ffmpeg)
│   └── download-videos.mjs     # Bulk video export helper
│
├── supabase/functions/         # ── Deno Edge Functions (email via Resend) ──
│   ├── send-contact/index.ts                  # browser-invoked (Contact form)
│   ├── notify-video-submission/index.ts       # DB webhook on video_submissions INSERT
│   └── notify-competition-submission/index.ts # DB webhook on competition_submissions INSERT (shared-secret header)
│
├── training/                   # Fine-tuning pipelines + model cards for the 2 house Whisper models (not shipped)
├── proto-assets/               # Frozen prototypes & handoff docs (competition module, voice, "papier" design)
├── _bmad/ · _bmad-output/      # BMAD config + planning/implementation artifacts (specs, reviews, BACKLOG.md, deferred-work.md)
├── .github/workflows/backup.yml # Daily pg_dump → Supabase `backups` bucket (03:00 UTC, 30-day retention)
├── public/                     # favicon, icons, og-image-2026.jpg, hero-poster.jpg, robots.txt, sitemap.xml (generated), fonts/
├── assets/                     # Logos (source assets)
├── docs/                       # This documentation (BMAD document-project)
└── dist/ · node_modules/       # Generated
```

★ = primary entry point / critical file.

## Critical directories

| Path | Role | Entry point? |
|------|------|--------------|
| `src/` | All application code | `src/main.jsx` → `src/App.jsx` |
| `src/lib/` | The only Supabase client + every domain engine | `src/lib/supabase.js` |
| `src/lib/judge/` | Judging module domain (course, run, heat, voice) | `heatStore.js` (state), `api.js` (I/O) |
| `src/components/` | Shared UI, incl. the two "single rendering" components (`VideoCards`, `CompetitionRibbon`) | — |
| `src/pages/` | One component per route | mapped in `App.jsx` |
| `src/pages/judge/` | Chromeless judge app | `JudgeView.jsx` |
| `src/pages/admin/` | Auth-guarded admin, code-split | `AdminLayout.jsx` |
| `scripts/` | Sitemap + executable DB setup + migrations + consistency harnesses | `wakeref_post_restore.sql` |
| `supabase/functions/` | Server-side email endpoints | per-function `index.ts` |
| `training/` | Model fine-tuning pipelines (not shipped) | per-model `README.md` |

## Data & control flow (high level)

```
Browser (React SPA on Vercel)
   │  @supabase/supabase-js (src/lib/supabase.js)
   ▼
Supabase
   ├─ PostgREST ──► figures_full / figures_card / competitions / … (authorized by RLS + grants)
   ├─ RPC       ──► search_figures · home_stats · most_viewed_figures · recent_video_figures
   │                track_figure_view · track_page_view · track_competition_view
   │                get_composition · get_parcours · list_judge_runs · get_judge_run_solution
   │                admin: figures_without_* · view/page/competition stats (not definer)
   ├─ Storage   ──► `videos` bucket (public read, admin-only list/write, 25 MB cap)
   ├─ Auth      ──► email/password (single admin)
   └─ Edge Fns  ──► send-contact (browser) · notify-video-submission · notify-competition-submission (DB webhooks → Resend)

Device-local (never leaves the browser)
   ├─ localStorage ──► wakeref_lang · wakeref_theme · wakeref_facet · wakeref_compo · wakeref_france2026 …
   │                   wakeref_*_vues (daily view dedup) · wakeref_voice_figures · wakeref_heat_<code>
   ├─ IndexedDB    ──► wakeref_voice_dataset (audio clips + labels, exported as .zip on demand)
   └─ HF CDN       ──► Whisper ONNX weights, fetched at runtime on first use only
```

There is **no intermediate API server**: the SPA is a static bundle, and all backend logic lives in Postgres (RLS, views, RPC, triggers) plus three Edge Functions. The judging tools add a purely client-side tier — a course is fetched once by code, everything after that is local.
