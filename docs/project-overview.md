# Project Overview — WakeRef

> Generated: 2026-06-11 · Updated: 2026-12-25 (camps, coaches, parks, backups)

## What it is

**WakeRef** (https://wakeref.app) is a complete **cable wakeboard, wakeskate & seated-wakeboard tricks reference** — an installable PWA where riders browse tricks, watch videos, follow prerequisites, take a quiz and build/share runs. It has grown two more product lines: public **agendas of cable competitions and wake camps**, and **judging tools** for cable competitions (training, scoring sheets, voice-driven run capture, shareable courses). The public app is bilingual (French default, English) with a paper / night-edition theme.

**Scope: cable only.** All three disciplines target cable / téléski-nautique riding, never boat. The vocabulary is kickers / modules / features / poulies and the cable itself — never "wake-to-wake", "transfert" or wave concepts.

## Purpose & scope

- **Trick catalogue** (`figures`) by category, difficulty and discipline (wakeboard / wakeskate / seated), with bilingual descriptions and tips, per-discipline tip overrides, prerequisites, switch variants, attached videos, a **built-on tree** and a **rotation breakdown**.
- **Engagement:** a video **Quiz** (gender parity per session) and the **Compo** run builder — binary, discipline-specific scoring grids normalized to /20, shareable links.
- **Competitions agenda** (`/competitions`): a vertical timeline anchored on today, a standalone page per competition (live / entry links, videos, affiliation), a page per **tour** (`/competitions/circuit/:slug`) and for **federal** competitions (`/competitions/federales`), and a public "a competition is missing" form. Absence is stated rather than hidden (a year with no round says so).
- **Wake camps agenda** (`/wake-camps`): the same timeline, a page per camp, a coach directory (`/wake-camps/coachs`) with a page per coach, and a public "a camp is missing" form.
- **Judging tools:**
  - `/entrainement-juge` — judge a reference run from video, then diff your entry against the official solution.
  - `/entrainement-juge/voix` — voice lab: local Whisper STT (two fine-tuned house models), trick matcher, jib composer, on-device dataset recorder.
  - `/grille-composition` — France 2026 scoring sheet (standalone, self-contained grids).
  - `/juge/:code` — a judge loads a shared **parcours** by short code and scores a heat on-device.
- **Community inboxes:** suggest a video, request a takedown, suggest a competition or a camp — all rate-limited — plus a contact form, which is not.
- **Legal surface:** `/legal`, `/terms`, `/privacy`, linked from the footer.
- **Private admin** (single account, French-only): figures, videos and thumbnails, one inbox for all public submissions (`/admin/a-traiter`), saved runs, judge runs, courses, competitions, camps, coaches, parks, **audience stats** (`/admin/vues`), and a directory of unlinked public pages (`/admin/special`).

## Tech stack (summary)

| Area | Choice |
|------|--------|
| Frontend | React 19.2 + Vite 8 (rolldown), react-router-dom 7.15, CSS Modules, "papier" design tokens |
| PWA | vite-plugin-pwa (autoUpdate); STT assets excluded from precache |
| Backend | Supabase — PostgreSQL + Auth + Storage + Edge Functions (no custom API server), free plan |
| Auth | Supabase email/password, admin-only |
| Speech-to-text | `@huggingface/transformers` (Whisper ONNX) — dynamic import, weights from the HF CDN at runtime |
| Email | Resend via four Deno Edge Functions |
| Hosting | Vercel (static SPA) |
| Analytics | Vercel Analytics + Speed Insights, plus home-made per-day view counters in the DB (no identifier, no cookie) |
| CI | GitHub Actions (daily `pg_dump` backup) |
| Lint | ESLint 9 flat config — the only automated check; no test runner |
| Language | JavaScript/JSX (no TypeScript) |

## Architecture type

**Monolith** repository → a single client-rendered React SPA over a Backend-as-a-Service. **No API layer**: the browser queries Supabase directly, and **RLS + grants + the `figures_full` / `figures_card` views + 26 RPC functions are the API contract**. Business rules and authorization live in the database.

**The judging tools are local-first**: heats, run entries, voice models and the training dataset stay on the judge's device; only the course travels, by short code.

## Repository structure

```
src/            React app (pages/, components/, lib/, lib/judge/, contexts/, hooks/, i18n/, data/)
scripts/        sitemap generator, restore script, schema SQL, migrations 0001–0039, consistency harnesses, voice tooling
supabase/       Deno Edge Functions (4, email)
training/       fine-tuning pipelines + model cards for the two house Whisper models
proto-assets/   frozen prototypes and handoff docs (competition module, voice, design)
_bmad/          BMAD config · _bmad-output/  planning & implementation artifacts, BACKLOG.md
.github/        daily backup workflow
public/ assets/ static assets
docs/           this documentation
```

## Key facts to know before working here

- **Singleton client** at `src/lib/supabase.js`; components query Supabase directly, with explicit column lists on public reads.
- **Two read views**, both `security_invoker` with no `published` filter — re-apply the option after every `create view` or unpublished rows leak.
- **Switch groups** (`coalesce(switch_of, id)`) share videos and prerequisites; `built_on_id` targets a base, never a switch; `takedown_requested = true` hides a video everywhere.
- **Competitions**: no status, no discipline, no `_en` columns; year-only dates are stored on Dec 31st and never displayed; **a tour is derived from `tour_name`'s slug**, never an entity.
- **Camps**: same date rules as competitions; a coach is public only through a published camp; parks have no public page; always "camps", never "stages".
- **Videos**: one card component (`VideoCards`), no embedded player; Instagram thumbnails are dropped in the admin (`VideoThumbField`).
- **Audience counters** (`figure_views`, `page_views` + `page_routes` whitelist, `competition_views`, `camp_views`, `coach_views`) count views, not visitors. The route whitelist lives in JS and SQL — `node scripts/test-page-routes.mjs` catches drift.
- **Compo scoring lives in `src/lib/compoGrids.js`** (React-free, shared with `RunSaisie`); binary, normalized to /20. `France2026.jsx` keeps its own grids on purpose.
- **Bilingual** public surfaces (`field` / `field_en`, `translations.js`); admin and judging surfaces are **French-only by design**.
- **Design**: ink + magenta only, accent shade scale for families, state colors kept for feedback.
- **Routes are French since 2026-09-07; legacy paths are 404s** (no redirects).
- **`npm run lint` is the only automated check**; verification is otherwise manual (`npm run dev`, check as `anon`).
- **Schema is hand-managed**: live DB → numbered migration (with grants) → `post_restore` + `schema.sql`.
- Supabase **free plan** — avoid paid-only features.

## Documentation map

- [Architecture](./architecture.md)
- [Data Models](./data-models.md)
- [API Contracts](./api-contracts.md)
- [Component & Page Inventory](./component-inventory.md)
- [Development Guide](./development-guide.md)
- [Deployment Guide](./deployment-guide.md)
- [Backup & recovery](./recovery.md) (FR)
- Project-level AI instructions: [`../CLAUDE.md`](../CLAUDE.md) · Agent rules: [`../_bmad-output/project-context.md`](../_bmad-output/project-context.md) · Backlog: [`../_bmad-output/BACKLOG.md`](../_bmad-output/BACKLOG.md) · Setup: [`../README.md`](../README.md)
