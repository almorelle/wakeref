-- Migration 0028 — compteurs de vues des camps, comme pour les compétitions.
-- À relire, puis exécuter UNE fois dans l'éditeur SQL Supabase, APRÈS la 0027.
--
-- Deux compteurs, exactement comme l'agenda des compétitions :
--
--   1. `camp_views` — une ligne par (camp, jour), comptée par ID. Le jumeau de
--      `competition_views` (migration 0024) : le slug d'URL est décoratif, l'id
--      est stable, renommer un camp ne rouvre pas un second compteur.
--   2. `page_routes` — les pages de LISTE (`/camps`, une saison, le formulaire)
--      rejoignent la liste blanche de `page_views` (migration 0023), comme
--      `/competitions` et `/competitions/proposer`. `/camps/:id` n'y figure PAS :
--      la fiche a son compteur par id ci-dessus, et deux chiffres du même nom qui
--      ne coïncident pas n'ont rien à faire sur l'écran de stats.
--
-- Toujours des VUES, pas des visiteurs : aucun identifiant, aucune IP, aucun
-- cookie ; un flag localStorage dédoublonne une fiche par jour et par navigateur.
--
-- Mirroré dans scripts/wakeref_post_restore.sql (section 9, et seed de
-- page_routes) et scripts/wakeref_schema.sql (la table — référence).

begin;

-- ── 1. camp_views ────────────────────────────────────────────────────────────
-- `on delete cascade` : supprimer un camp emporte son historique de vues.
create table if not exists public.camp_views (
  camp_id  bigint  not null references public.camps(id) on delete cascade,
  day      date    not null default current_date,
  views    integer not null default 0,
  primary key (camp_id, day)
);

create index if not exists camp_views_day_idx on public.camp_views (day);

-- RLS : rien pour anon, lecture pour l'admin.
alter table public.camp_views enable row level security;

drop policy if exists "Lecture admin camp_views" on public.camp_views;
create policy "Lecture admin camp_views" on public.camp_views
  for select using ((select auth.role()) = 'authenticated');

-- Une policy autorise des lignes, pas la table : sans ce grant, la RPC de
-- lecture (qui n'est pas security definer) échoue en « permission denied ».
grant select on public.camp_views to authenticated;

-- Écriture : security definer, et seulement pour un camp PUBLIÉ. Un id inventé
-- ou un brouillon ne font rien et ne disent rien.
create or replace function public.track_camp_view(cid bigint)
returns void
language sql security definer
set search_path = public as $$
  insert into camp_views (camp_id, day, views)
  select cid, current_date, 1
  where exists (select 1 from camps where id = cid and published)
  on conflict (camp_id, day) do update
    set views = camp_views.views + 1;
$$;

-- Lecture admin : une ligne par camp publié, vu ou non. `date_precision` est
-- renvoyée avec les dates, sinon un camp daté à l'année afficherait son
-- 31 décembre de stockage. Pas de security definer (cf. 0022).
create or replace function public.camp_view_stats()
returns table(
  camp_id        bigint,
  name           text,
  date_start     date,
  date_end       date,
  date_precision text,
  cancelled      boolean,
  views_30d      bigint,
  views_total    bigint
)
language sql stable
set search_path = public as $$
  select c.id, c.name, c.date_start, c.date_end, c.date_precision, c.cancelled,
         coalesce(sum(cv.views) filter (where cv.day > current_date - 30), 0)::bigint,
         coalesce(sum(cv.views), 0)::bigint
  from camps c
  left join camp_views cv on cv.camp_id = c.id
  where c.published
  group by c.id
  order by 8 desc, 7 desc, c.date_start;
$$;

grant execute on function public.track_camp_view(bigint) to anon, authenticated;
grant execute on function public.camp_view_stats()       to authenticated;

-- ── 2. Pages de liste dans page_views ────────────────────────────────────────
-- La liste vit aussi côté JS (`src/lib/pageViews.js`) ;
-- `node scripts/test-page-routes.mjs` échoue si les deux divergent.
insert into public.page_routes (path, label) values
  ('/camps',              'Camps — saison en cours'),
  ('/camps/saison/:year', 'Camps — autre saison'),
  ('/camps/proposer',     'Proposer un camp')
on conflict (path) do nothing;

commit;
