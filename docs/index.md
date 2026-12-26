# WakeRef — Project Documentation Index

> Primary entry point for AI-assisted development. Generated 2026-06-11 · Updated 2026-12-25.

## Project Overview

- **Type:** Monolith — client-rendered React SPA over a Backend-as-a-Service (Supabase)
- **Primary Language:** JavaScript / JSX (ESM, no TypeScript)
- **Architecture:** Layered SPA with **no API layer** — RLS + grants + `figures_full` / `figures_card` views + 28 RPCs are the contract
- **Hosting:** Vercel (static SPA) + Supabase free plan (Postgres / Auth / Storage / 4 Edge Functions)
- **Three product lines:** the public trick reference, the public agendas (competitions, wake camps), and a **local-first judging suite** (training, scoring sheets, voice capture, shared courses)

## Quick Reference

- **Tech Stack:** React 19.2 · Vite 8 (rolldown) · react-router-dom 7.15 · Supabase JS 2.106 · CSS Modules ("papier" tokens) · vite-plugin-pwa · @huggingface/transformers (dynamic import)
- **Entry Point:** `index.html` → `src/main.jsx` → `src/App.jsx`
- **Data client:** `src/lib/supabase.js` (singleton; components query Supabase directly)
- **Read models:** `figures_full` (detail) · `figures_card` (lists, home rows, offline voice catalogue) · **DB setup:** `scripts/restore.sh` from a backup ([recovery.md](./recovery.md)) · **schema changes:** `scripts/migrations/`
- **Single renderings:** `components/VideoCards.jsx` (every video link, no embed) · `components/CompetitionRibbon.jsx` (every competition and camp feed)
- **Domain engines (React-free):** `lib/compoGrids.js` (scoring /20) · `lib/judgeDiff.js` · `lib/judge/*` · `lib/competitionDates.js` · `lib/camps.js` · `lib/coaches.js` · `lib/voiceMatch.js` + `normalizeJib.js` + `whisperStt.js`
- **Routes:** public (`/`, `/figures[/:slug]`, `/quiz`, `/competitions` + `/proposer` · `/federales` · `/circuit/:slug` · `/:idSlug`, `/wake-camps` + `/proposer` · `/coachs[/:idSlug]` · `/:idSlug`, `/composition[/:id]`, `/grille-composition-old`, `/entrainement-juge[/voix]`, `/contact`, `/submit`, `/legal`, `/terms`, `/privacy`) · chromeless judging (`/grille-composition`, `/juge[/:code]`) · admin (`/admin/*`, auth-guarded, French-only, code-split). Legacy `/compo*`, `/judge*`, `/competition*` are 404s.
- **Checks:** `npm run lint` (ESLint 9, the only automated one) · `node scripts/test-page-routes.mjs` · `node scripts/test-normalize-jib.mjs`

## Generated Documentation

- [Project Overview](./project-overview.md)
- [Architecture](./architecture.md)
- [Data Models](./data-models.md)
- [API Contracts](./api-contracts.md)
- [Component & Page Inventory](./component-inventory.md)
- [Development Guide](./development-guide.md)
- [Deployment Guide](./deployment-guide.md)
- [Backup & recovery](./recovery.md) (FR, hand-written)
- [Claude connector](./connecteur.md) (FR, hand-written)

## Existing Documentation

- [README.md](../README.md) — setup, Supabase init, doc map (FR)
- [CLAUDE.md](../CLAUDE.md) — AI working instructions for this repo (normative)
- [_bmad-output/project-context.md](../_bmad-output/project-context.md) — condensed agent rules (stack pins, data layer, security, domain gotchas)
- [_bmad-output/BACKLOG.md](../_bmad-output/BACKLOG.md) — workstream status (source of truth) · [deferred-work.md](../_bmad-output/implementation-artifacts/deferred-work.md) — open technical debt from reviews
- `_bmad-output/brainstorming/brainstorming-session-2026-09-06-19-13.md` — frozen design of the competitions agenda
- `proto-assets/` — frozen prototypes & handoff docs (competition module, voice pipeline, `design.md` for the "papier" direction)
- `training/{tricks,jib}/README.md` — fine-tuning pipelines + model cards for the two house Whisper models
- `scripts/jib-atoms.md` — source vocabulary of the jib composer

## Getting Started

```bash
npm install
cp .env.example .env.local   # add VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
npm run dev                  # http://localhost:5173
npm run lint                 # ESLint 9
```
New database: restore a backup into an empty Supabase project with `scripts/restore.sh` — see [recovery.md](./recovery.md). No script rebuilds it without a backup (`wakeref_post_restore.sql` fails on an empty project). Everything else is in the [Development Guide](./development-guide.md).

## Notes & caveats

- **No test runner** — lint reports 9 errors / 7 warnings, **all in the judging module (WIP, accepted)**; everything else is clean.
- **Hand-managed schema** — live DB → migration (with its grants) → `post_restore` + `schema.sql`. Re-apply `security_invoker` after every `create view`.
- **Edge Functions:** the three webhook-invoked ones check the `x-wakeref-hook` shared secret — **all three DB webhooks must send that header**, or alerts stop (403). `send-contact` is browser-invoked: validated, escaped, and capped at 5 / min and 30 / day for everyone together — see [Architecture → watch-items](./architecture.md#architectural-risks--watch-items).
- **`Permissions-Policy` must keep `microphone=(self)`** — an empty allowlist silently breaks both voice surfaces in production while dev keeps working.
- **Judging state never reaches the server** — heats in `localStorage`, the voice dataset in IndexedDB. Only the course (`parcours`) travels, by short code.
- **Two grid implementations on purpose:** `lib/compoGrids.js` (app) and `France2026.jsx`'s `RAW_GRIDS` (official sheet).
- Targets the Supabase **free plan** — avoid paid-only features.
