-- ============================================================
-- WakeRef — Post-restore schema
-- À exécuter APRÈS avoir restauré le dump pg_dump
-- Recrée tout ce que pg_dump n'inclut pas :
-- extensions, fonctions, vue, policies RLS, grants, buckets
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- 1. EXTENSIONS
-- ────────────────────────────────────────────────────────────
create schema if not exists extensions;
create extension if not exists "unaccent" schema extensions;

-- ────────────────────────────────────────────────────────────
-- 2. FONCTIONS
-- ────────────────────────────────────────────────────────────
create or replace function public.immutable_unaccent(text)
returns text language sql immutable strict parallel safe
set search_path = public as $$
  select extensions.unaccent('extensions.unaccent', $1);
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql
set search_path = public as $$
begin new.updated_at = now(); return new; end;
$$;

-- Vue figures_full créée AVANT les fonctions qui retournent `setof figures_full`
-- (sinon le `drop view ... cascade` plus bas les supprimerait sans les recréer).
drop view if exists figures_full cascade;

create view figures_full as
select
  f.id, f.slug, f.name, f.sport, f.difficulty,
  f.description, f.description_en,
  f.tips, f.tips_en,
  f.is_switch, f.switch_of,
  f.built_on_id,
  f.contexts,
  f.approach,
  f.rotation,
  f.inverted,
  f.rewind,
  f.published, f.created_at, f.updated_at,
  c.name  as category_name,
  c.slug  as category_slug,
  c.color as category_color,
  case when f.switch_of is not null then
    (select json_build_object('id', o.id, 'name', o.name, 'slug', o.slug)
     from figures o where o.id = f.switch_of)
  end as switch_of_figure,
  -- Progression ancrée sur la figure de base (bf) : un switch hérite du « précédent ».
  case when bf.built_on_id is not null then
    (select json_build_object('id', b.id, 'name', b.name, 'slug', b.slug,
              'switch_names', (select string_agg(x.name, ', ' order by x.name)
                               from figures x where x.switch_of = b.id))
     from figures b where b.id = bf.built_on_id
       and b.switch_of is null)  -- pas de parent affiché si c'est lui-même un switch
  end as built_on_figure,
  coalesce(
    (select json_agg(json_build_object('id', s.id, 'name', s.name, 'slug', s.slug))
     from figures s where s.switch_of = f.id),
    '[]'
  ) as switch_versions,
  coalesce(
    (select json_agg(json_build_object('id', p.id, 'name', p.name, 'slug', p.slug))
     from prerequisites pr
     join figures p on p.id = pr.requires_id
     where pr.figure_id = bf.id),  -- prérequis de la base, hérités par le switch
    '[]'
  ) as prerequisites,
  coalesce(
    (select json_agg(
        json_build_object(
          'id', v.id, 'title', v.title, 'file_path', v.file_path,
          'source_type', v.source_type, 'source_url', v.source_url,
          'creator_name', v.creator_name, 'creator_url', v.creator_url,
          'caption', v.caption, 'performer_gender', v.performer_gender
        ) order by v.sort_order)
     from videos v
     where v.takedown_requested = false
       and v.figure_id in (
         -- figure courante + sa base/version switch (relation 1-à-1) :
         -- les vidéos sont partagées sur tout le groupe switch.
         select g.id from figures g
         where coalesce(g.switch_of, g.id) = coalesce(f.switch_of, f.id)
       )),
    '[]'
  ) as videos,
  -- Figures directement dérivées (built_on_id = figure de base) : le « +1 » de l'arbre.
  -- On exclut les switchs ; switch_names liste la/les version(s) switch de chaque nœud.
  coalesce(
    (select json_agg(json_build_object('id', n.id, 'name', n.name, 'slug', n.slug,
              'switch_names', (select string_agg(x.name, ', ' order by x.name)
                               from figures x where x.switch_of = n.id))
                     order by n.rotation, n.inverted, n.name)
     from figures n where n.built_on_id = bf.id
       and n.switch_of is null),
    '[]'
  ) as built_on_children,
  -- Champs de décomposition du trick (placés en fin de vue pour rester
  -- compatibles avec un CREATE OR REPLACE VIEW lors des migrations).
  f.spin,
  f.inverts,
  f.rewind_degs,
  f.rotation_type,
  -- Trick de base : racine de la chaîne built_on (le plus haut parent), depuis bf.
  (with recursive anc as (
     select b.id, b.name, b.slug, b.built_on_id
     from figures b where b.id = bf.built_on_id
     union all
     select p.id, p.name, p.slug, p.built_on_id
     from figures p join anc a on p.id = a.built_on_id
   )
   select json_build_object('id', a.id, 'name', a.name, 'slug', a.slug)
   from anc a where a.built_on_id is null
   limit 1
  ) as base_figure,
  -- Appartenance multi-discipline + tips override par discipline (appendées en
  -- fin de vue pour rester compatibles avec un CREATE OR REPLACE VIEW lors des
  -- migrations). `sports` ⊇ {sport} pilote le filtre catalogue ; `tips_<d>` =
  -- override des tips de la discipline (NULL/[] = hérite de `tips`).
  f.tips_seated, f.tips_seated_en,
  f.tips_wakeskate, f.tips_wakeskate_en,
  f.sports
from figures f
left join categories c on c.id = f.category_id
-- Figure de base du groupe switch (bf = f pour une figure normale).
left join figures bf on bf.id = coalesce(f.switch_of, f.id);

alter view figures_full set (security_invoker = true);

-- Vue légère pour les listes de cartes (home : most-viewed / vidéos récentes).
-- Strictement les colonnes affichées par FigureCard — aucun des agrégats JSON
-- coûteux de figures_full (videos, switch_versions, base_figure récursif…).
drop view if exists figures_card cascade;
create view figures_card as
select f.id, f.slug, f.name, f.sport, f.difficulty, f.contexts,
       c.name as category_name, c.slug as category_slug,
       f.sports,
       f.aliases
from figures f
left join categories c on c.id = f.category_id;

alter view figures_card set (security_invoker = true);

create or replace function public.search_figures(query text)
returns setof figures_full language sql stable
set search_path = public as $$
  with q as (
    select
      public.immutable_unaccent(lower(trim(query))) as raw,
      -- forme « compacte » : minuscule, sans accents, sans espaces ni ponctuation.
      -- Permet le match progressif au fil de la frappe ("backr" → Back Roll) et les
      -- noms tapés collés ("frontflip", "frontroll") malgré les espaces du nom en base.
      regexp_replace(public.immutable_unaccent(lower(trim(query))), '[^a-z0-9]', '', 'g') as compact
  )
  select f.* from figures_full f
  join figures fb on fb.id = f.id, q
  where
    to_tsvector('french', public.immutable_unaccent(
      coalesce(f.name,'') || ' ' || coalesce(f.description,'') || ' ' || array_to_string(fb.aliases, ' ')))
      @@ plainto_tsquery('french', q.raw)
    or (q.compact <> '' and regexp_replace(public.immutable_unaccent(lower(f.name)), '[^a-z0-9]', '', 'g')
          like '%' || q.compact || '%')
    -- Alias parlés (figures.aliases) : surnoms de figure absents du nom canonique,
    -- socle du matching dictée→trick (saisie de run à la voix).
    or (q.compact <> '' and exists (
          select 1 from unnest(fb.aliases) a
          where regexp_replace(public.immutable_unaccent(lower(a)), '[^a-z0-9]', '', 'g') like '%' || q.compact || '%'))
  order by
    -- Pertinence : nom exact, préfixe de nom, sous-chaîne de nom, préfixe d'alias,
    -- puis match uniquement par description (full-text). Départage par rang full-text.
    case
      when public.immutable_unaccent(lower(f.name)) = q.raw then 0
      when q.compact <> '' and regexp_replace(public.immutable_unaccent(lower(f.name)), '[^a-z0-9]', '', 'g') like q.compact || '%' then 1
      when q.compact <> '' and regexp_replace(public.immutable_unaccent(lower(f.name)), '[^a-z0-9]', '', 'g') like '%' || q.compact || '%' then 2
      when q.compact <> '' and exists (
        select 1 from unnest(fb.aliases) a
        where regexp_replace(public.immutable_unaccent(lower(a)), '[^a-z0-9]', '', 'g') like q.compact || '%') then 2
      else 3
    end,
    ts_rank(
      to_tsvector('french', public.immutable_unaccent(coalesce(f.name,'') || ' ' || coalesce(f.description,''))),
      plainto_tsquery('french', q.raw)
    ) desc,
    f.name;
$$;

create or replace function public.figures_without_videos()
returns setof figures_full language sql stable
set search_path = public as $$
  select * from figures_full
  where json_array_length(videos) = 0
  order by name;
$$;

-- Figures sans vidéo de type « upload direct ». Lit videos depuis figures_full,
-- donc partagé sur le groupe switch (une version switch compte comme pourvue si
-- sa figure de base a un upload).
create or replace function public.figures_without_uploaded_videos()
returns setof figures_full language sql stable
set search_path = public as $$
  select * from figures_full
  where not exists (
    select 1 from json_array_elements(videos) as v
    where v->>'source_type' = 'upload'
  )
  order by name;
$$;

-- Lecture publique d'un run sauvegardé par son id (sans exposer un SELECT
-- global de la table compositions aux visiteurs anonymes).
create or replace function public.get_composition(cid text)
returns table(name text, data jsonb)
language sql stable security definer
set search_path = public as $$
  select name, data from compositions where id = cid;
$$;

-- Module compétition — lecture publique d'un parcours par son short-code (le juge
-- charge un parcours partagé). Jumeau de get_composition : pas de SELECT global anon.
create or replace function public.get_parcours(code text)
returns table(id text, name text, data jsonb)
language sql stable security definer
set search_path = public as $$
  select id, name, data from parcours where id = code;
$$;

-- Module compétition — maj automatique de parcours.updated_at.
create or replace function public.parcours_touch()
returns trigger
language plpgsql
set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Module juge — catalogue public : runs PUBLIÉS filtrés par discipline/niveau,
-- métadonnées SEULES (jamais la colonne solution). security definer pour lire
-- sans grant table anon. Comparaison discipline en texte → pas d'erreur de cast
-- enum si le paramètre est libre ; paramètre null = pas de filtre sur cet axe.
create or replace function public.list_judge_runs(p_discipline text default null, p_difficulty text default null)
returns table(
  id bigint, name text, discipline public.sport_type, grid_key text,
  difficulty text, category text, source_type public.video_source,
  video_path text, video_url text
)
language sql stable security definer
set search_path = public as $$
  select id, name, discipline, grid_key, difficulty, category, source_type, video_path, video_url
  from judge_runs
  where published = true
    and (p_discipline is null or discipline::text = p_discipline)
    and (p_difficulty is null or difficulty = p_difficulty)
  order by created_at desc;
$$;

-- Module juge — récupération de la solution d'UN run publié, à la demande (au
-- clic « Évaluer »). C'est le seul chemin vers la colonne solution. No-peek soft
-- assumé (AD-1) : appelable tôt, mais la solution n'est jamais embarquée ni listée.
create or replace function public.get_judge_run_solution(p_id bigint)
returns table(grid_key text, solution jsonb)
language sql stable security definer
set search_path = public as $$
  select grid_key, solution from judge_runs where id = p_id and published = true;
$$;

-- Anti-spam : plafond global d'insertions de runs, par minute et par jour
-- (migration 0032). security definer
-- pour compter les lignes récentes malgré l'absence de policy SELECT pour anon.
create or replace function public.compositions_rate_limit()
returns trigger
language plpgsql security definer
set search_path = public as $$
declare
  last_minute integer;
  last_day    integer;
begin
  select count(*) filter (where created_at > now() - interval '1 minute'),
         count(*) filter (where created_at > now() - interval '1 day')
    into last_minute, last_day
  from compositions;

  if last_minute > 20 or last_day > 200 then
    raise exception 'Trop de runs créés récemment. Réessaie plus tard.'
      using errcode = 'PT429';
  end if;

  return null;
end;
$$;

-- Anti-spam : même plafond pour les propositions de compétitions. La boîte est
-- publique, sans compte ni captcha, et chaque ligne déclenche un e-mail.
create or replace function public.competition_submissions_rate_limit()
returns trigger
language plpgsql security definer
set search_path = public as $$
declare
  last_minute integer;
  last_day    integer;
begin
  select count(*) filter (where created_at > now() - interval '1 minute'),
         count(*) filter (where created_at > now() - interval '1 day')
    into last_minute, last_day
  from competition_submissions;

  if last_minute > 10 or last_day > 60 then
    raise exception 'Trop de propositions envoyées récemment. Réessaie plus tard.'
      using errcode = 'PT429';
  end if;

  return null;
end;
$$;

-- Anti-spam : même plafond sur les deux autres boîtes publiques (migration 0026).
-- `video_submissions` déclenche un e-mail par ligne ; `takedown_requests` n'en
-- déclenche pas, mais une file noyée masquerait une vraie demande de retrait.
create or replace function public.video_submissions_rate_limit()
returns trigger
language plpgsql security definer
set search_path = public as $$
declare
  last_minute integer;
  last_day    integer;
begin
  select count(*) filter (where submitted_at > now() - interval '1 minute'),
         count(*) filter (where submitted_at > now() - interval '1 day')
    into last_minute, last_day
  from video_submissions;

  if last_minute > 10 or last_day > 60 then
    raise exception 'Trop de vidéos soumises récemment. Réessaie plus tard.'
      using errcode = 'PT429';
  end if;

  return null;
end;
$$;

create or replace function public.takedown_requests_rate_limit()
returns trigger
language plpgsql security definer
set search_path = public as $$
declare
  last_minute integer;
  last_day    integer;
begin
  select count(*) filter (where created_at > now() - interval '1 minute'),
         count(*) filter (where created_at > now() - interval '1 day')
    into last_minute, last_day
  from takedown_requests;

  if last_minute > 10 or last_day > 60 then
    raise exception 'Trop de demandes de retrait reçues récemment. Réessaie plus tard.'
      using errcode = 'PT429';
  end if;

  return null;
end;
$$;


-- Stats publiques de la home : total de figures + nb de figures ayant
-- au moins une vidéo (hors retraits). Évite de transférer toutes les lignes.
create or replace function public.home_stats()
returns table(total_figures bigint, figures_with_video bigint)
language sql stable
set search_path = public as $$
  -- Une figure compte comme « avec vidéo » si une vidéo existe dans son
  -- groupe switch (la figure de base et sa version switch partagent les vidéos).
  -- Clé de groupe : coalesce(switch_of, id).
  select
    (select count(*) from figures),
    (select count(*) from figures f
     where exists (
       select 1 from videos v
       join figures b on b.id = v.figure_id
       where v.takedown_requested = false
         and coalesce(b.switch_of, b.id) = coalesce(f.switch_of, f.id)
     ));
$$;

-- Vues de figures : incrémente le bucket du jour. security definer pour écrire
-- malgré l'absence de grant direct anon (cf. compositions_rate_limit).
create or replace function public.track_figure_view(fig_id integer)
returns void
language sql security definer
set search_path = public as $$
  insert into figure_views (figure_id, day, views)
  select fig_id, current_date, 1
  where exists (select 1 from figures where id = fig_id)
  on conflict (figure_id, day) do update
    set views = figure_views.views + 1;
$$;

-- Top figures sur une fenêtre glissante (défaut 30j), prêtes à afficher.
-- Renvoie directement les colonnes de carte, ordonnées par vues desc : la home
-- n'a plus besoin d'un second aller-retour pour réhydrater les ids.
drop function if exists public.most_viewed_figures(integer, integer);
create function public.most_viewed_figures(days integer default 30, lim integer default 5)
returns setof figures_card
language sql stable security definer
set search_path = public as $$
  with top as (
    select fv.figure_id, sum(fv.views) as v
    from figure_views fv
    join figures f on f.id = fv.figure_id
    where f.published
      and fv.day > current_date - days
    group by fv.figure_id
    order by v desc
    limit lim
  )
  select c.* from top
  join figures_card c on c.id = top.figure_id
  order by top.v desc;
$$;

-- ── Lecture longue de figure_views : les RPC de /admin/vues (migration 0022) ──
-- Contrairement aux RPC publiques ci-dessus, aucune n'est `security definer` :
-- elles s'exécutent avec les droits de l'appelant, donc la policy « Lecture
-- admin figure_views » s'applique et un `anon` lirait une table vide. Le grant
-- ne va qu'à `authenticated`. Ne pas les passer en definer : ce sont des
-- données de fréquentation, pas du contenu public.

drop function if exists public.view_stats_totals();
create function public.view_stats_totals()
returns table(
  views_30d       bigint,
  views_365d      bigint,
  views_total     bigint,
  first_day       date,
  last_day        date,
  figures_tracked bigint
)
language sql stable
set search_path = public as $$
  select
    coalesce(sum(views) filter (where day > current_date - 30),  0)::bigint,
    coalesce(sum(views) filter (where day > current_date - 365), 0)::bigint,
    coalesce(sum(views), 0)::bigint,
    min(day),
    max(day),
    count(distinct figure_id)::bigint
  from figure_views;
$$;

-- `generate_series` produit les mois vides : un trou dans la courbe est une
-- information, une barre absente serait un mensonge par omission.
drop function if exists public.views_by_month(integer);
create function public.views_by_month(months integer default 12)
returns table(month date, views bigint)
language sql stable
set search_path = public as $$
  select m.month::date,
         coalesce(sum(fv.views), 0)::bigint
  from generate_series(
         date_trunc('month', current_date) - ((greatest(months, 1) - 1) || ' months')::interval,
         date_trunc('month', current_date),
         interval '1 month'
       ) as m(month)
  left join figure_views fv on date_trunc('month', fv.day) = m.month
  group by m.month
  order by m.month;
$$;

-- Distinct de `most_viewed_figures`, qui sert la home : ici on veut le total et
-- AUSSI les figures non publiées — une page dépubliée encore visitée est
-- précisément ce qu'un admin doit voir.
drop function if exists public.top_viewed_figures(integer, integer);
create function public.top_viewed_figures(days integer default 30, lim integer default 10)
returns table(
  figure_id integer,
  name      text,
  slug      text,
  sport     text,
  published boolean,
  views     bigint
)
language sql stable
set search_path = public as $$
  select f.id, f.name, f.slug, f.sport::text, f.published, sum(fv.views)::bigint
  from figure_views fv
  join figures f on f.id = fv.figure_id
  where fv.day > current_date - greatest(days, 1)
  group by f.id, f.name, f.slug, f.sport, f.published
  order by sum(fv.views) desc, f.name
  limit greatest(lim, 1);
$$;

drop function if exists public.never_viewed_figures(integer);
create function public.never_viewed_figures(days integer default 365)
returns table(
  figure_id integer,
  name      text,
  slug      text,
  sport     text
)
language sql stable
set search_path = public as $$
  select f.id, f.name, f.slug, f.sport::text
  from figures f
  where f.published
    and not exists (
      select 1 from figure_views fv
      where fv.figure_id = f.id
        and fv.day > current_date - greatest(days, 1)
    )
  order by f.name;
$$;

-- ── page_views (migration 0023) ──
-- Écriture : security definer comme track_figure_view, mais bornée à la liste
-- blanche — un chemin inconnu ne fait rien et ne dit rien.
drop function if exists public.track_page_view(text);
create function public.track_page_view(p text)
returns void
language sql security definer
set search_path = public as $$
  insert into page_views (path, day, views)
  select p, current_date, 1
  where exists (select 1 from page_routes where path = p)
  on conflict (path, day) do update
    set views = page_views.views + 1;
$$;

-- Lecture admin : `left join` depuis page_routes pour qu'une page jamais vue
-- apparaisse à zéro plutôt que de disparaître.
drop function if exists public.page_view_stats();
create function public.page_view_stats()
returns table(
  path        text,
  label       text,
  views_30d   bigint,
  views_365d  bigint,
  views_total bigint
)
language sql stable
set search_path = public as $$
  select r.path,
         r.label,
         coalesce(sum(pv.views) filter (where pv.day > current_date - 30),  0)::bigint,
         coalesce(sum(pv.views) filter (where pv.day > current_date - 365), 0)::bigint,
         coalesce(sum(pv.views), 0)::bigint
  from page_routes r
  left join page_views pv on pv.path = r.path
  group by r.path, r.label
  order by 3 desc, r.path;
$$;

drop function if exists public.page_view_span();
create function public.page_view_span()
returns table(first_day date, last_day date, views_total bigint)
language sql stable
set search_path = public as $$
  select min(day), max(day), coalesce(sum(views), 0)::bigint from page_views;
$$;

-- ── competition_views (migration 0024) ──
-- Écriture : security definer, compétitions publiées seulement.
drop function if exists public.track_competition_view(bigint);
create function public.track_competition_view(cid bigint)
returns void
language sql security definer
set search_path = public as $$
  insert into competition_views (competition_id, day, views)
  select cid, current_date, 1
  where exists (select 1 from competitions where id = cid and published)
  on conflict (competition_id, day) do update
    set views = competition_views.views + 1;
$$;

-- Lecture admin : chaque compétition publiée, vue ou non. `date_precision`
-- renvoyée avec les dates, sinon une compète datée à l'année afficherait son
-- 31 décembre de stockage.
drop function if exists public.competition_view_stats();
create function public.competition_view_stats()
returns table(
  competition_id bigint,
  name           text,
  date_start     date,
  date_end       date,
  date_precision text,
  tour_name      text,
  cancelled      boolean,
  views_30d      bigint,
  views_total    bigint
)
language sql stable
set search_path = public as $$
  select c.id, c.name, c.date_start, c.date_end, c.date_precision, c.tour_name, c.cancelled,
         coalesce(sum(cv.views) filter (where cv.day > current_date - 30), 0)::bigint,
         coalesce(sum(cv.views), 0)::bigint
  from competitions c
  left join competition_views cv on cv.competition_id = c.id
  where c.published
  group by c.id
  order by 9 desc, 8 desc, c.date_start;
$$;

-- Figures dont la vidéo (hors retrait) est la plus récente, prêtes à afficher.
-- Remplace l'ancien waterfall « videos → figures_full.in(ids) » de la home.
create or replace function public.recent_video_figures(lim integer default 5)
returns setof figures_card
language sql stable
set search_path = public as $$
  with recent as (
    select v.figure_id, max(v.uploaded_at) as last_up
    from videos v
    where v.takedown_requested = false
    group by v.figure_id
    order by last_up desc
    limit lim
  )
  select c.* from recent
  join figures_card c on c.id = recent.figure_id
  order by recent.last_up desc;
$$;

-- Arbre de dépendance built_on : interdit les cycles (A→B→…→A) et l'auto-référence.
-- Remonte la chaîne des parents depuis le nouveau built_on_id ; si elle repasse
-- par la figure courante, c'est un cycle.
create or replace function public.check_built_on_acyclic()
returns trigger language plpgsql
set search_path = public as $$
declare
  cur  integer := new.built_on_id;
  hops integer := 0;
begin
  while cur is not null loop
    if cur = new.id then
      raise exception 'Dépendance circulaire détectée sur built_on_id (figure %)', new.id
        using errcode = 'check_violation';
    end if;
    hops := hops + 1;
    if hops > 1000 then
      raise exception 'Chaîne built_on trop longue (cycle probable)'
        using errcode = 'check_violation';
    end if;
    select built_on_id into cur from figures where id = cur;
  end loop;
  return new;
end;
$$;

-- ────────────────────────────────────────────────────────────
-- 3. INDEX
-- ────────────────────────────────────────────────────────────
-- Clés étrangères sollicitées par la vue figures_full et le groupe switch.
-- Agrégation des vidéos (filtre figure_id + takedown_requested).
create index if not exists videos_figure_id_idx
  on videos (figure_id) where takedown_requested = false;
-- Groupe switch : coalesce(switch_of, id) + sous-requête switch_versions.
create index if not exists figures_switch_of_idx on figures (switch_of);
-- Arbre de dépendance : sous-requête built_on_figure + parcours des enfants.
create index if not exists figures_built_on_id_idx on figures (built_on_id);
-- Jointure figures → categories.
create index if not exists figures_category_id_idx on figures (category_id);
-- Sous-requête prerequisites (jointure par requires_id ; la PK couvre figure_id en tête).
create index if not exists prerequisites_requires_id_idx on prerequisites (requires_id);
-- Compteur de vues par figure (buckets journaliers). Créée ici (avant l'index/RLS)
-- pour que le chemin restore « from scratch » fonctionne sans la migration 0001.
create table if not exists public.figure_views (
  figure_id integer not null references figures(id) on delete cascade,
  day       date    not null default current_date,
  views     integer not null default 0,
  primary key (figure_id, day)
);
-- Fenêtre glissante de most_viewed_figures (filtre sur day).
create index if not exists figure_views_day_idx on figure_views (day);

-- page_views : le compteur des pages qui ne sont pas des figures (migration 0023).
-- `page_routes` est la liste blanche : sans elle, `track_page_view` accepterait
-- n'importe quelle chaîne d'un appelant anonyme.
create table if not exists public.page_routes (
  path  text primary key,
  label text not null
);

insert into public.page_routes (path, label) values
  ('/',                           'Accueil'),
  ('/figures',                    'Catalogue'),
  ('/quiz',                       'Quiz'),
  ('/competitions',               'Agenda des compétitions'),
  ('/competitions/proposer',      'Proposer une compétition'),
  ('/competitions/federales',     'Compétitions fédérales'),
  ('/competitions/circuit/:slug', 'Page de circuit'),
  ('/composition',                'Compo'),
  ('/composition/:id',            'Run partagé'),
  ('/entrainement-juge',          'Entraînement juge'),
  ('/entrainement-juge/voix',     'Saisie vocale'),
  ('/grille-composition-old',     'Grille de composition (héritée)'),
  ('/contact',                    'Contact'),
  ('/submit',                     'Proposer une vidéo'),
  ('/legal',                      'Mentions légales'),
  ('/terms',                      'Conditions d''utilisation'),
  ('/privacy',                    'Confidentialité')
on conflict (path) do update set label = excluded.label;

create table if not exists public.page_views (
  path  text not null references page_routes(path) on delete cascade,
  day   date not null default current_date,
  views integer not null default 0,
  primary key (path, day)
);

create index if not exists page_views_day_idx on page_views (day);

-- competition_views : compteur par fiche de compétition, par id (migration 0024).
create table if not exists public.competition_views (
  competition_id bigint  not null references competitions(id) on delete cascade,
  day            date    not null default current_date,
  views          integer not null default 0,
  primary key (competition_id, day)
);

create index if not exists competition_views_day_idx on competition_views (day);

-- Parcours de compétition : édité dans l'admin, chargé par son code à /juge/<code>.
create table if not exists public.parcours (
  id          text        primary key,  -- code partageable
  name        text        not null unique check (char_length(name) between 1 and 80),
  data        jsonb       not null check (pg_column_size(data) <= 51200),  -- { cableSpin, nbPoulies, poulieStart, parcours }
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Runs de référence du module d'entraînement juge. Une vidéo de run = une
-- solution fixe (snapshot Compo : entries + jibPasses + otherEntries + gridKey).
-- Authoré en admin, taggé par niveau (easy/medium/hard) ; l'anon n'y accède
-- JAMAIS en direct (pas de grant) — seulement via les RPC de lecture (story 2.2).
create table if not exists public.judge_runs (
  id           bigint generated always as identity primary key,
  name         text not null check (char_length(name) <= 120),
  discipline   public.sport_type not null,
  grid_key     text not null,
  difficulty   text not null check (difficulty in ('easy','medium','hard')),
  category     text,
  source_type  public.video_source not null default 'upload',
  video_path   text,
  video_url    text,
  solution     jsonb not null check (pg_column_size(solution) <= 51200),
  published    boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Agenda public des compétitions cable (sans rapport avec /juge). Pas de colonne
-- de statut (passé/en cours/à venir se calculent depuis la date), pas de
-- discipline (le défaut implicite est « toutes »), aucun texte libre donc aucune
-- colonne _en : la fiche n'est qu'un carrefour de liens sortants.
-- date_precision='year' → date_start porte le 31 décembre, jamais affiché : la
-- compétition reste à venir tant que l'année court, et se range après les
-- compétitions datées de la même année.
create table if not exists public.competitions (
  id                       bigint generated always as identity primary key,
  name                     text        not null check (char_length(name) between 1 and 160),
  date_start               date        not null,
  date_end                 date,                 -- null = compétition d'un seul jour
  date_precision           text        not null default 'day'
                             check (date_precision in ('day', 'year')),
  affiliation              text        not null default 'independent'
                             check (affiliation in ('federal', 'independent')),
  tour_name                text        check (char_length(tour_name) <= 160),
  tour_url                 text        check (char_length(tour_url) <= 500),
  cancelled                boolean     not null default false,
  info_url                 text        check (char_length(info_url) <= 500),
  entry_url                text        check (char_length(entry_url) <= 500),
  live_video_url           text        check (char_length(live_video_url) <= 500),
  live_scoring_url         text        check (char_length(live_scoring_url) <= 500),
  organiser_instagram_url  text        check (char_length(organiser_instagram_url) <= 500),
  poster_path              text        check (char_length(poster_path) <= 500), -- affiche, sur la fiche (ratio libre)
  logo_path                text        check (char_length(logo_path) <= 500),    -- logo, repère dans le fil (ratio libre)
  published                boolean     not null default true,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint competitions_dates_ordered check (date_end is null or date_end >= date_start),
  -- L'année seule est stockée sur le 31 décembre. Le formulaire le garantit, mais
  -- la base est la seule frontière : sans ça, la dérive est invisible (l'écran
  -- n'affiche que l'année) et casserait le calcul d'état du lot B.
  constraint competitions_year_is_dec31 check (
    date_precision <> 'year'
    or (extract(month from date_start) = 12 and extract(day from date_start) = 31 and date_end is null)
  ),
  -- Six colonnes de liens rendues en href par le lot B. `javascript:` passe la
  -- validation HTML type="url" : le schéma est le seul endroit où l'exclure.
  constraint competitions_urls_http check (
    coalesce(tour_url, 'https://')               ~* '^https?://' and
    coalesce(info_url, 'https://')               ~* '^https?://' and
    coalesce(entry_url, 'https://')              ~* '^https?://' and
    coalesce(live_video_url, 'https://')         ~* '^https?://' and
    coalesce(live_scoring_url, 'https://')       ~* '^https?://' and
    coalesce(organiser_instagram_url, 'https://') ~* '^https?://'
  )
);

-- Liens vidéo d'une compétition. Table dédiée et non JSONB : lignes ordonnées et
-- éditées une par une. `videos` n'est pas réutilisable (figure_id NOT NULL).
create table if not exists public.competition_videos (
  id              bigint generated always as identity primary key,
  competition_id  bigint  not null references public.competitions(id) on delete cascade,
  url             text    not null check (char_length(url) between 1 and 500 and url ~* '^https?://'),
  title           text    check (char_length(title) <= 160),
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now()
);

create index if not exists competitions_date_start_idx on competitions (date_start desc);
create index if not exists competition_videos_competition_idx on competition_videos (competition_id, sort_order);

-- Boîte de soumission publique : un visiteur signale une compétition absente.
-- Rien n'est publié automatiquement — à l'écran, une compétition soumise ne se
-- distingue pas d'une compétition saisie, donc tout ce qui s'affiche engage
-- l'éditeur. `date_text` est du texte libre : celui qui signale ne connaît pas
-- toujours les dates (« en juin », « été 2027 »).
create table if not exists public.competition_submissions (
  id          bigint      generated always as identity primary key,
  name        text        not null check (char_length(name) between 2 and 160),
  date_text   text        not null check (char_length(date_text) between 2 and 80),
  url         text        check (url is null or (char_length(url) <= 500 and url ~* '^https?://')),
  status      text        not null default 'pending'
                            check (status in ('pending', 'handled', 'rejected')),
  created_at  timestamptz not null default now()
);

create index if not exists competition_submissions_created_idx
  on competition_submissions (created_at desc);

-- ────────────────────────────────────────────────────────────
-- 4. TRIGGER
-- ────────────────────────────────────────────────────────────
drop trigger if exists figures_updated_at on figures;
create trigger figures_updated_at
  before update on figures
  for each row execute procedure set_updated_at();

drop trigger if exists figures_built_on_acyclic on figures;
create trigger figures_built_on_acyclic
  before insert or update of built_on_id on figures
  for each row when (new.built_on_id is not null)
  execute function check_built_on_acyclic();

create index if not exists compositions_created_at_idx on compositions (created_at desc);

drop trigger if exists compositions_rate_limit on compositions;
create trigger compositions_rate_limit
  after insert on compositions
  for each statement execute function compositions_rate_limit();

-- AFTER ... FOR EACH STATEMENT : un trigger ligne ne voit pas les lignes
-- insérées par la même commande, donc un insert en lot passait sans plafond.
drop trigger if exists competition_submissions_rate_limit on competition_submissions;
create trigger competition_submissions_rate_limit
  after insert on competition_submissions
  for each statement execute function competition_submissions_rate_limit();

create index if not exists video_submissions_submitted_idx on video_submissions (submitted_at desc);
create index if not exists takedown_requests_created_idx   on takedown_requests (created_at desc);

drop trigger if exists video_submissions_rate_limit on video_submissions;
create trigger video_submissions_rate_limit
  after insert on video_submissions
  for each statement execute function video_submissions_rate_limit();

drop trigger if exists takedown_requests_rate_limit on takedown_requests;
create trigger takedown_requests_rate_limit
  after insert on takedown_requests
  for each statement execute function takedown_requests_rate_limit();

drop trigger if exists parcours_touch on parcours;
create trigger parcours_touch
  before update on parcours
  for each row execute function parcours_touch();

drop trigger if exists judge_runs_updated_at on judge_runs;
create trigger judge_runs_updated_at
  before update on judge_runs
  for each row execute procedure set_updated_at();

drop trigger if exists competitions_updated_at on competitions;
create trigger competitions_updated_at
  before update on competitions
  for each row execute procedure set_updated_at();

-- ────────────────────────────────────────────────────────────
-- 5. VUE figures_full → déplacée en section 2 (avant les fonctions
--    qui retournent `setof figures_full`, pour survivre au drop cascade).
-- ────────────────────────────────────────────────────────────

-- ────────────────────────────────────────────────────────────
-- 6. ROW LEVEL SECURITY
-- ────────────────────────────────────────────────────────────
alter table categories        enable row level security;
alter table figures           enable row level security;
alter table prerequisites     enable row level security;
alter table videos            enable row level security;
alter table takedown_requests enable row level security;
alter table video_submissions enable row level security;
alter table compositions      enable row level security;
alter table figure_views      enable row level security;
alter table page_views        enable row level security;
alter table page_routes       enable row level security;
alter table competition_views enable row level security;
alter table judge_runs        enable row level security;
alter table parcours          enable row level security;
alter table competitions        enable row level security;
alter table competition_videos  enable row level security;
alter table competition_submissions enable row level security;

-- ── Qui est admin (migration 0040) ───────────────────────────────────────────
-- Avant les policies, qui appellent is_admin(). Le compte lui-même n'est PAS
-- inscrit ici : docs/recovery.md, « Inscrire l'admin ».
create schema if not exists private;
revoke all on schema private from public, anon;
create table if not exists private.admins (
  user_id     uuid        primary key,
  created_at  timestamptz not null default now()
);
alter table private.admins enable row level security;
revoke all on private.admins from public, anon, authenticated;
create or replace function private.is_admin()
returns boolean
language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = (select auth.uid()));
$$;
revoke execute on function private.is_admin() from public, anon;
grant usage   on schema private              to authenticated;
grant execute on function private.is_admin() to authenticated;

-- Supprime les policies existantes avant de les recréer
drop policy if exists "Lecture publique categories"    on categories;
drop policy if exists "Lecture publique figures"       on figures;
drop policy if exists "Lecture publique prerequisites" on prerequisites;
drop policy if exists "Lecture publique videos"        on videos;
drop policy if exists "Ecriture admin figures"         on figures;
drop policy if exists "Ecriture admin categories"      on categories;
drop policy if exists "Ecriture admin prerequisites"   on prerequisites;
drop policy if exists "Ecriture admin videos"          on videos;
drop policy if exists "Insertion publique takedown"    on takedown_requests;
drop policy if exists "Lecture admin takedown"         on takedown_requests;
drop policy if exists "Soumission publique"            on video_submissions;
drop policy if exists "Lecture admin soumissions"      on video_submissions;
drop policy if exists "Mise à jour admin soumissions"  on video_submissions;
drop policy if exists "Insertion publique compositions" on compositions;
drop policy if exists "Lecture admin compositions"      on compositions;
drop policy if exists "Suppression admin compositions"  on compositions;
drop policy if exists "Lecture admin figure_views"      on figure_views;

create policy "Lecture publique categories"    on categories    for select using (true);
create policy "Lecture publique figures"       on figures       for select using (published = true);
create policy "Lecture publique prerequisites" on prerequisites for select using (true);
create policy "Lecture publique videos"        on videos        for select using (takedown_requested = false);
-- is_admin() encapsulé dans un sous-select : évalué une seule fois par
-- requête (initplan) au lieu d'une fois par ligne.
create policy "Ecriture admin figures"         on figures       for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Ecriture admin categories"      on categories    for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Ecriture admin prerequisites"   on prerequisites for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Ecriture admin videos"          on videos        for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Insertion publique takedown"    on takedown_requests for insert with check (true);
create policy "Lecture admin takedown"         on takedown_requests for select to authenticated using ((select private.is_admin()));
create policy "Soumission publique"            on video_submissions for insert with check (true);
create policy "Lecture admin soumissions"      on video_submissions for select to authenticated using ((select private.is_admin()));
create policy "Mise à jour admin soumissions"  on video_submissions for update to authenticated using ((select private.is_admin()));
create policy "Insertion publique compositions" on compositions for insert with check (true);
create policy "Lecture admin compositions"      on compositions for select to authenticated using ((select private.is_admin()));
create policy "Suppression admin compositions"  on compositions for delete to authenticated using ((select private.is_admin()));
-- figure_views : pas d'accès direct anon (écritures/top via RPC security definer) ; lecture admin seule.
create policy "Lecture admin figure_views"      on figure_views  for select to authenticated using ((select private.is_admin()));
-- page_views : même règle que figure_views. page_routes est une nomenclature,
-- lisible par tous — la RPC d'écriture s'en sert.
drop policy if exists "Lecture admin page_views" on page_views;
create policy "Lecture admin page_views"        on page_views    for select to authenticated using ((select private.is_admin()));
drop policy if exists "Lecture publique page_routes" on page_routes;
create policy "Lecture publique page_routes"    on page_routes   for select using (true);
drop policy if exists "Lecture admin competition_views" on competition_views;
create policy "Lecture admin competition_views" on competition_views for select to authenticated using ((select private.is_admin()));
-- judge_runs : accès admin total ; pas de policy anon (l'anon lit via les RPC story 2.2).
drop policy if exists "Ecriture admin judge_runs" on judge_runs;
create policy "Ecriture admin judge_runs"       on judge_runs    for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
-- parcours : écriture + liste admin ; l'anon lit un parcours par son code via get_parcours().
drop policy if exists "Lecture admin parcours"     on parcours;
drop policy if exists "Insertion admin parcours"   on parcours;
drop policy if exists "Maj admin parcours"         on parcours;
drop policy if exists "Suppression admin parcours" on parcours;
create policy "Lecture admin parcours"     on parcours for select to authenticated using ((select private.is_admin()));
create policy "Insertion admin parcours"   on parcours for insert to authenticated with check ((select private.is_admin()));
create policy "Maj admin parcours"         on parcours for update to authenticated using ((select private.is_admin()));
create policy "Suppression admin parcours" on parcours for delete to authenticated using ((select private.is_admin()));
-- competitions : lecture publique des seules fiches publiées ; écriture admin.
drop policy if exists "Lecture publique competitions"       on competitions;
drop policy if exists "Ecriture admin competitions"         on competitions;
drop policy if exists "Lecture publique competition_videos" on competition_videos;
drop policy if exists "Ecriture admin competition_videos"   on competition_videos;
create policy "Lecture publique competitions" on competitions for select using (published = true);
create policy "Ecriture admin competitions"   on competitions for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
-- Une vidéo n'est lisible que si sa compétition l'est : sans ce garde-fou, les
-- liens d'une fiche non publiée resteraient exposés à l'anon.
create policy "Lecture publique competition_videos" on competition_videos for select
  using (exists (select 1 from competitions c where c.id = competition_videos.competition_id and c.published = true));
create policy "Ecriture admin competition_videos" on competition_videos for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
-- competition_submissions : l'anon écrit et ne lit rien — une boîte publique
-- lisible deviendrait un mur d'affichage pour le premier spammeur venu.
drop policy if exists "Soumission publique competitions"      on competition_submissions;
drop policy if exists "Lecture admin competition_submissions" on competition_submissions;
drop policy if exists "Maj admin competition_submissions"     on competition_submissions;
create policy "Soumission publique competitions"      on competition_submissions for insert with check (true);
create policy "Lecture admin competition_submissions" on competition_submissions for select to authenticated using ((select private.is_admin()));
create policy "Maj admin competition_submissions"     on competition_submissions for update to authenticated using ((select private.is_admin()));


-- ────────────────────────────────────────────────────────────
-- 7. STORAGE BUCKET
-- ────────────────────────────────────────────────────────────
-- `file_size_limit` : la borne réelle des dépôts. Les formulaires d'admin
-- refusent déjà un fichier trop lourd (`src/lib/uploadLimits.js`), mais ce
-- contrôle vit dans le navigateur et se contourne. 25 Mo = le plus large des
-- deux plafonds applicatifs, le bucket ne distinguant pas une affiche d'un clip.
insert into storage.buckets (id, name, public, file_size_limit)
values ('videos', 'videos', true, 25 * 1024 * 1024)
on conflict do nothing;
-- `on conflict do nothing` laisserait un bucket préexistant sans plafond :
-- on le repose explicitement, pour que le script vaille aussi sur une base déjà
-- en place et pas seulement à blanc.
update storage.buckets set file_size_limit = 25 * 1024 * 1024 where id = 'videos';

drop policy if exists "Videos publiques"        on storage.objects;
drop policy if exists "Lecture admin seulement" on storage.objects;
drop policy if exists "Upload admin seulement"  on storage.objects;
drop policy if exists "Delete admin seulement"  on storage.objects;

-- Le SELECT sur storage.objects ne sert pas à télécharger (un bucket public sert
-- `/object/public/…` sans policy) : il sert à LISTER. Ouvert à anon, il livrait
-- le nom de chaque fichier, brouillons compris. Réservé à l'admin (migration 0025).
create policy "Lecture admin seulement"
  on storage.objects for select to authenticated
  using (bucket_id = 'videos' and (select private.is_admin()));

create policy "Upload admin seulement"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and (select private.is_admin()));

create policy "Delete admin seulement"
  on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and (select private.is_admin()));

-- ────────────────────────────────────────────────────────────
-- 8. GRANTS
-- ────────────────────────────────────────────────────────────
grant usage on schema public to anon, authenticated;
grant select on categories, figures, prerequisites, videos, figures_full, figures_card to anon, authenticated;
grant select on takedown_requests to authenticated;
grant insert, update, delete on public.videos          to authenticated;
grant insert, update, delete on public.categories      to authenticated;
grant insert, update, delete on public.figures         to authenticated;
grant insert, update, delete on public.prerequisites   to authenticated;
grant insert, update, delete on public.takedown_requests to authenticated;
grant usage, select on all sequences in schema public  to authenticated;
grant execute on function public.search_figures(text)      to anon, authenticated;
grant execute on function public.figures_without_videos() to authenticated;
grant execute on function public.figures_without_uploaded_videos() to authenticated;
grant execute on function public.home_stats()             to anon, authenticated;
grant execute on function public.get_composition(text)    to anon, authenticated;
grant execute on function public.list_judge_runs(text, text)        to anon, authenticated;
grant execute on function public.get_judge_run_solution(bigint)     to anon, authenticated;
grant execute on function public.immutable_unaccent(text)  to anon, authenticated;
-- Grants par COLONNE pour anon (migration 0026) : sinon l'anon pose lui-même la
-- date (la ligne échappe au plafond) ou le statut (elle naît classée).
revoke insert on public.video_submissions from anon;
grant insert (figure_id, source_url, title, creator_name, creator_url, caption) on public.video_submissions to anon;
grant insert on public.video_submissions to authenticated;
revoke insert on public.takedown_requests from anon;
grant insert (video_id, name, email, message) on public.takedown_requests to anon;
grant usage, select on sequence takedown_requests_id_seq to anon, authenticated;
grant select, update on public.video_submissions to authenticated;
grant usage, select on sequence video_submissions_id_seq to anon, authenticated;
revoke insert on public.compositions from anon;
grant insert (id, name, score, data) on public.compositions to anon;
grant insert on public.compositions to authenticated;
grant select, delete on public.compositions to authenticated;
grant select, insert, update, delete on public.parcours to authenticated;
grant execute on function public.get_parcours(text)       to anon, authenticated;
-- judge_runs : admin uniquement (l'anon passe par les RPC de lecture, story 2.2).
grant select, insert, update, delete on public.judge_runs to authenticated;
grant select on public.figure_views to authenticated;
grant select on public.page_views  to authenticated;
grant select on public.page_routes to anon, authenticated;
grant select on public.competition_views to authenticated;
grant select on public.competitions, public.competition_videos to anon, authenticated;
grant insert, update, delete on public.competitions       to authenticated;
grant insert, update, delete on public.competition_videos to authenticated;
-- Grant par COLONNE : sinon l'anon pose lui-même `created_at` (la ligne échappe
-- à la fenêtre du plafond) ou `status` (elle naît classée, invisible dans la file).
revoke insert on public.competition_submissions from anon;
grant insert (name, date_text, url) on public.competition_submissions to anon;
grant insert on public.competition_submissions to authenticated;
grant select, update on public.competition_submissions to authenticated;
grant execute on function public.track_figure_view(integer)            to anon, authenticated;
grant execute on function public.most_viewed_figures(integer, integer)  to anon, authenticated;
-- Stats de vues : l'admin seul (cf. le commentaire au-dessus des fonctions).
grant execute on function public.view_stats_totals()                    to authenticated;
grant execute on function public.views_by_month(integer)                to authenticated;
grant execute on function public.top_viewed_figures(integer, integer)   to authenticated;
grant execute on function public.never_viewed_figures(integer)          to authenticated;
grant execute on function public.track_page_view(text)                  to anon, authenticated;
grant execute on function public.page_view_stats()                      to authenticated;
grant execute on function public.page_view_span()                       to authenticated;
grant execute on function public.track_competition_view(bigint)         to anon, authenticated;
grant execute on function public.competition_view_stats()               to authenticated;
grant execute on function public.recent_video_figures(integer)          to anon, authenticated;

-- ────────────────────────────────────────────────────────────
-- 9. CAMPS (migration 0027) — camps de wakeboard
-- ────────────────────────────────────────────────────────────
-- Recopie de scripts/migrations/0027-camps.sql (tables, RLS, grants, trigger).
-- Idempotent : rejouable sur une base restaurée.

-- ── camps ────────────────────────────────────────────────────────────────────
create table if not exists public.camps (
  id                       bigint generated always as identity primary key,
  name                     text        not null check (char_length(name) between 1 and 160),
  date_start               date        not null,
  date_end                 date,                 -- null = camp d'un seul jour
  date_precision           text        not null default 'day'
                             check (date_precision in ('day', 'year')),
  cancelled                boolean     not null default false,
  info_url                 text        check (char_length(info_url) <= 500),
  entry_url                text        check (char_length(entry_url) <= 500),
  organiser_instagram_url  text        check (char_length(organiser_instagram_url) <= 500),
  poster_path              text        check (char_length(poster_path) <= 500),  -- bucket `videos`, préfixe camps/
  logo_path                text        check (char_length(logo_path) <= 500),    -- idem, repère dans le fil
  published                boolean     not null default true,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint camps_dates_ordered check (date_end is null or date_end >= date_start),
  constraint camps_year_is_dec31 check (
    date_precision <> 'year'
    or (extract(month from date_start) = 12 and extract(day from date_start) = 31 and date_end is null)
  ),
  constraint camps_urls_http check (
    coalesce(info_url, 'https://')                ~* '^https?://' and
    coalesce(entry_url, 'https://')               ~* '^https?://' and
    coalesce(organiser_instagram_url, 'https://') ~* '^https?://'
  )
);

create index if not exists camps_date_start_idx on public.camps (date_start desc);

-- Migration 0046 : camp rangé sur /wake-camps/international, hors du calendrier principal.
alter table public.camps add column if not exists international boolean not null default false;

drop trigger if exists camps_updated_at on public.camps;
create trigger camps_updated_at
  before update on public.camps
  for each row execute procedure public.set_updated_at();

alter table public.camps enable row level security;

drop policy if exists "Lecture publique camps" on public.camps;
drop policy if exists "Ecriture admin camps"   on public.camps;

create policy "Lecture publique camps"
  on public.camps for select using (published = true);
create policy "Ecriture admin camps"
  on public.camps for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

grant select on public.camps to anon, authenticated;
grant insert, update, delete on public.camps to authenticated;

-- ── coachs (migration 0035) ──────────────────────────────────────────────────
-- Une sauvegarde antérieure à la 0035 porte encore les coachs dans le JSONB
-- `camps.coaches` : rejouer alors 0035-coaches.sql, qui les reprend.
create table if not exists public.coaches (
  id             bigint generated always as identity primary key,
  name           text        not null check (char_length(btrim(name)) between 1 and 160),
  instagram_url  text        check (char_length(instagram_url) <= 500 and instagram_url ~* '^https?://'),
  photo_path     text        check (char_length(photo_path) <= 500),  -- bucket `videos`, préfixe coachs/
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Un compte Instagram = un coach. Comparé sans casse, sans paramètres de partage
-- (`?igsh=…`) ni slash final : c'est sous ces variantes que le doublon arrive.
-- Le nom, lui, n'est pas unique : deux homonymes peuvent exister.
create unique index if not exists coaches_instagram_key
  on public.coaches (rtrim(split_part(lower(instagram_url), '?', 1), '/'));

drop trigger if exists coaches_updated_at on public.coaches;
create trigger coaches_updated_at
  before update on public.coaches
  for each row execute procedure public.set_updated_at();

-- `restrict` côté coach : supprimer une personne ne doit pas la faire
-- disparaître en silence des camps où elle a encadré.
create table if not exists public.camp_coaches (
  camp_id     bigint   not null references public.camps(id)   on delete cascade,
  coach_id    bigint   not null references public.coaches(id) on delete restrict,
  sort_order  smallint not null default 0,
  primary key (camp_id, coach_id)
);
create index if not exists camp_coaches_coach_idx on public.camp_coaches (coach_id);

alter table public.coaches      enable row level security;
alter table public.camp_coaches enable row level security;

drop policy if exists "Lecture publique camp_coaches" on public.camp_coaches;
drop policy if exists "Ecriture admin camp_coaches"   on public.camp_coaches;
drop policy if exists "Lecture publique coaches"      on public.coaches;
drop policy if exists "Ecriture admin coaches"        on public.coaches;

create policy "Lecture publique camp_coaches"
  on public.camp_coaches for select
  using (exists (select 1 from public.camps c where c.id = camp_id and c.published));
create policy "Ecriture admin camp_coaches"
  on public.camp_coaches for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- Un coach n'est public que par un camp publié : une fiche préparée d'avance,
-- ou liée à un brouillon, reste invisible.
create policy "Lecture publique coaches"
  on public.coaches for select
  using (exists (
    select 1 from public.camp_coaches cc
      join public.camps c on c.id = cc.camp_id
     where cc.coach_id = coaches.id and c.published
  ));
create policy "Ecriture admin coaches"
  on public.coaches for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

grant select on public.coaches, public.camp_coaches to anon, authenticated;
grant insert, update, delete on public.coaches, public.camp_coaches to authenticated;

-- Remplace la liste des coachs d'un camp en UNE transaction : un « supprimer
-- puis réinsérer » depuis le navigateur pourrait s'arrêter au milieu. L'ordre du
-- tableau est l'ordre d'affichage. `security invoker` : la RLS s'applique.
create or replace function public.set_camp_coaches(cid bigint, ids bigint[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.camp_coaches where camp_id = cid;
  insert into public.camp_coaches (camp_id, coach_id, sort_order)
  select cid, u.id, min(u.ord) - 1
    from unnest(ids) with ordinality as u(id, ord)
   group by u.id;
end;
$$;
revoke execute on function public.set_camp_coaches(bigint, bigint[]) from public, anon;
grant  execute on function public.set_camp_coaches(bigint, bigint[]) to authenticated;

-- ── parks (migration 0038) ───────────────────────────────────────────────────
-- Ici et non avec `competitions` : les deux tables d'événements doivent exister.
-- Une sauvegarde antérieure à la 0038 porte encore le park en texte (`wakepark`,
-- `wakepark_url`) : rejouer alors 0038-parks.sql, qui les reprend.
create table if not exists public.parks (
  id          bigint generated always as identity primary key,
  name        text        not null check (char_length(btrim(name)) between 1 and 160),
  url         text        check (char_length(url) <= 500 and url ~* '^https?://'),  -- site ou Instagram
  logo_path   text        check (char_length(logo_path) <= 500),  -- bucket `videos`, préfixe parks/
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Un lien = un park, comparé comme pour les coachs (casse, `?igsh=…`, slash final).
create unique index if not exists parks_url_key
  on public.parks (rtrim(split_part(lower(url), '?', 1), '/'));

drop trigger if exists parks_updated_at on public.parks;
create trigger parks_updated_at
  before update on public.parks
  for each row execute procedure public.set_updated_at();

-- `restrict` : supprimer un park ne doit pas effacer en silence le lieu d'un
-- événement.
alter table public.competitions
  add column if not exists park_id bigint references public.parks(id) on delete restrict;
alter table public.camps
  add column if not exists park_id bigint references public.parks(id) on delete restrict;
create index if not exists competitions_park_idx on public.competitions (park_id);
create index if not exists camps_park_idx        on public.camps (park_id);

alter table public.parks enable row level security;
drop policy if exists "Lecture publique parks" on public.parks;
drop policy if exists "Ecriture admin parks"   on public.parks;

-- Un park n'est public que par un événement publié : le lieu d'un brouillon ne
-- doit pas se lire.
create policy "Lecture publique parks"
  on public.parks for select
  using (
    exists (select 1 from public.competitions c where c.park_id = parks.id and c.published)
    or exists (select 1 from public.camps c where c.park_id = parks.id and c.published)
  );
create policy "Ecriture admin parks"
  on public.parks for all to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

grant select on public.parks to anon, authenticated;
grant insert, update, delete on public.parks to authenticated;

-- ── camp_submissions ─────────────────────────────────────────────────────────
-- Boîte publique « il me manque un camp ». Même forme que competition_submissions
-- (cf. 0019) : rien n'est publié automatiquement, la ligne atterrit dans la file
-- admin. Trois champs, `date_text` libre.
create table if not exists public.camp_submissions (
  id          bigint      generated always as identity primary key,
  name        text        not null check (char_length(name) between 2 and 160),
  date_text   text        not null check (char_length(date_text) between 2 and 80),
  url         text        check (url is null or (char_length(url) <= 500 and url ~* '^https?://')),
  status      text        not null default 'pending'
                            check (status in ('pending', 'handled', 'rejected')),
  created_at  timestamptz not null default now()
);

create index if not exists camp_submissions_created_idx
  on public.camp_submissions (created_at desc);

-- Plafond d'insertions, calqué sur competition_submissions (0019) : dix par
-- minute, soixante par jour, GLOBAL (Postgres ne voit pas l'IP). AFTER ...
-- FOR EACH STATEMENT pour qu'un insert en lot soit compté en entier.
create or replace function public.camp_submissions_rate_limit()
returns trigger
language plpgsql security definer
set search_path = public as $$
declare
  last_minute integer;
  last_day    integer;
begin
  select count(*) filter (where created_at > now() - interval '1 minute'),
         count(*) filter (where created_at > now() - interval '1 day')
    into last_minute, last_day
  from camp_submissions;

  if last_minute > 10 or last_day > 60 then
    raise exception 'Trop de propositions envoyées récemment. Réessaie plus tard.'
      using errcode = 'PT429';
  end if;

  return null;
end;
$$;

drop trigger if exists camp_submissions_rate_limit on public.camp_submissions;
create trigger camp_submissions_rate_limit
  after insert on public.camp_submissions
  for each statement execute function public.camp_submissions_rate_limit();

alter table public.camp_submissions enable row level security;

drop policy if exists "Soumission publique camps"          on public.camp_submissions;
drop policy if exists "Lecture admin camp_submissions"     on public.camp_submissions;
drop policy if exists "Maj admin camp_submissions"         on public.camp_submissions;

-- L'anon écrit et ne lit rien (même principe que competition_submissions).
create policy "Soumission publique camps"
  on public.camp_submissions for insert with check (true);
create policy "Lecture admin camp_submissions"
  on public.camp_submissions for select to authenticated using ((select private.is_admin()));
create policy "Maj admin camp_submissions"
  on public.camp_submissions for update to authenticated using ((select private.is_admin()));

-- Grant PAR COLONNE pour l'anon (cf. 0019 et 0026) : il ne pose que les trois
-- champs du formulaire, jamais created_at ni status.
revoke insert on public.camp_submissions from anon;
grant insert (name, date_text, url) on public.camp_submissions to anon;
grant insert on public.camp_submissions to authenticated;
grant select, update on public.camp_submissions to authenticated;


-- ── camp_views + pages de liste (migration 0028) ──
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
  for select to authenticated using ((select private.is_admin()));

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

-- ── coach_views (migration 0037) ─────────────────────────────────────────────
create table if not exists public.coach_views (
  coach_id  bigint  not null references public.coaches(id) on delete cascade,
  day       date    not null default current_date,
  views     integer not null default 0,
  primary key (coach_id, day)
);
create index if not exists coach_views_day_idx on public.coach_views (day);

-- Rien pour anon : ces chiffres ne sortent pas de l'admin.
alter table public.coach_views enable row level security;
drop policy if exists "Lecture admin coach_views" on public.coach_views;
create policy "Lecture admin coach_views" on public.coach_views
  for select to authenticated using ((select private.is_admin()));
revoke all on public.coach_views from anon;
grant select on public.coach_views to authenticated;

-- Écriture : seulement pour un coach PUBLIC, c'est-à-dire lié à un camp publié.
create or replace function public.track_coach_view(cid bigint)
returns void
language sql security definer
set search_path = public as $$
  insert into coach_views (coach_id, day, views)
  select cid, current_date, 1
  where exists (
    select 1 from camp_coaches cc join camps c on c.id = cc.camp_id
     where cc.coach_id = cid and c.published
  )
  on conflict (coach_id, day) do update
    set views = coach_views.views + 1;
$$;

-- Lecture admin : une ligne par coach public, vu ou non. Pas de security
-- definer (cf. 0022) : la RLS de `coach_views` s'applique.
create or replace function public.coach_view_stats()
returns table(coach_id bigint, name text, views_30d bigint, views_total bigint)
language sql stable
set search_path = public as $$
  select k.id, k.name,
         coalesce(sum(v.views) filter (where v.day > current_date - 30), 0)::bigint,
         coalesce(sum(v.views), 0)::bigint
  from coaches k
  left join coach_views v on v.coach_id = k.id
  where exists (
    select 1 from camp_coaches cc join camps c on c.id = cc.camp_id
     where cc.coach_id = k.id and c.published
  )
  group by k.id
  order by 4 desc, 3 desc, k.name;
$$;

revoke execute on function public.coach_view_stats() from public, anon;
grant execute on function public.track_coach_view(bigint) to anon, authenticated;
grant execute on function public.coach_view_stats()       to authenticated;

-- ── 2. Pages de liste dans page_views ────────────────────────────────────────
-- La liste vit aussi côté JS (`src/lib/pageViews.js`) ;
-- `node scripts/test-page-routes.mjs` échoue si les deux divergent.
insert into public.page_routes (path, label) values
  ('/wake-camps',          'Agenda des wake camps'),
  ('/wake-camps/proposer', 'Proposer un wake camp'),
  ('/wake-camps/coachs',   'Wake camps par coach'),
  ('/wake-camps/international', 'Wake camps internationaux')
on conflict (path) do nothing;

-- ── set_competition_videos (migration 0041) ────────────────────────────────────────────────
-- Remplace les vidéos d'une compétition en UNE transaction (jumelle de
-- set_camp_coaches, 0035) : un « supprimer puis réinsérer » depuis le navigateur
-- pouvait s'arrêter au milieu et vider la liste. `vids` = [{ url, title }], dans
-- l'ordre d'affichage. `security invoker` : la RLS s'applique.
create or replace function public.set_competition_videos(cid bigint, vids jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Un null passerait pour une liste vide, donc pour « tout supprimer ».
  if jsonb_typeof(vids) is distinct from 'array' then
    raise exception 'vids doit être un tableau' using errcode = '22023';
  end if;
  delete from public.competition_videos where competition_id = cid;
  insert into public.competition_videos (competition_id, url, title, sort_order)
  select cid, t.v->>'url', nullif(btrim(t.v->>'title'), ''), t.ord - 1
    from jsonb_array_elements(vids) with ordinality as t(v, ord);
end;
$$;
revoke execute on function public.set_competition_videos(bigint, jsonb) from public, anon;
grant  execute on function public.set_competition_videos(bigint, jsonb) to authenticated;

-- ── Bornes de deux boîtes publiques (migration 0041) ─────────────────
-- Les `maxLength` des formulaires (SubmitVideo, modale de retrait) reprennent ces
-- valeurs ; ils se contournent en appelant l'API, la base est la seule frontière.
alter table public.video_submissions drop constraint if exists video_submissions_bornes;
alter table public.video_submissions add constraint video_submissions_bornes check (
  char_length(source_url) <= 500 and source_url ~* '^https?://' and
  (creator_url is null or (char_length(creator_url) <= 500 and creator_url ~* '^https?://')) and
  coalesce(char_length(title), 0)        <= 160 and
  coalesce(char_length(creator_name), 0) <= 120 and
  coalesce(char_length(caption), 0)      <= 2000
);

alter table public.takedown_requests drop constraint if exists takedown_requests_bornes;
alter table public.takedown_requests add constraint takedown_requests_bornes check (
  char_length(email) between 3 and 254 and
  coalesce(char_length(name), 0)    <= 120 and
  coalesce(char_length(message), 0) <= 5000
);

-- ── Plafond du formulaire de contact (migration 0042) ──────────────────────────────────────
-- Les messages partent par courriel et ne sont JAMAIS stockés (politique de
-- confidentialité). On ne retient que l'heure des envois : ni nom, ni adresse, ni
-- contenu, et chaque ligne est effacée au bout d'un jour.
create table if not exists private.contact_sends (
  sent_at timestamptz not null default now()
);
-- Ni policy ni grant : on n'y touche que par la fonction ci-dessous.
alter table private.contact_sends enable row level security;
revoke all on private.contact_sends from public, anon, authenticated;

-- Réserve un envoi : true = envoyer, false = plafond atteint (5 par minute, 30 par
-- jour, GLOBAL). Plus bas que les boîtes de propositions : Resend a un quota
-- quotidien, partagé avec leurs alertes.
create or replace function public.claim_contact_send()
returns boolean
language plpgsql security definer
set search_path = '' as $$
declare
  last_minute integer;
  last_day    integer;
begin
  -- Un appel à la fois : sinon une rafale simultanée compterait toute avant
  -- d'écrire, et passerait entière.
  perform pg_advisory_xact_lock(hashtext('claim_contact_send'));
  delete from private.contact_sends where sent_at <= now() - interval '1 day';
  select count(*) filter (where sent_at > now() - interval '1 minute'), count(*)
    into last_minute, last_day
  from private.contact_sends;
  if last_minute >= 5 or last_day >= 30 then
    return false;
  end if;
  insert into private.contact_sends default values;
  return true;
end;
$$;
-- L'Edge Function seule (clé secrète) : ouverte à anon, elle permettrait d'épuiser
-- le plafond sans même envoyer de message.
revoke execute on function public.claim_contact_send() from public, anon, authenticated;
grant  execute on function public.claim_contact_send() to service_role;
-- Sur cette base, service_role n'avait pas accès au schéma : l'appel échouait en
-- « permission denied for schema public ».
grant  usage   on schema public to service_role;

-- ── Connecteur Claude (migration 0043) ───────────────────────────────────────
create schema if not exists private;

-- Seule l'empreinte est gardée. La clé fait 256 bits aléatoires : un SHA-256
-- simple suffit, il n'y a rien à deviner. Supprimer la ligne coupe l'accès.
create table if not exists private.connector_keys (
  id          bigint      generated always as identity primary key,
  name        text        not null check (char_length(name) between 1 and 80),
  key_hash    bytea       not null unique check (octet_length(key_hash) = 32),
  created_at  timestamptz not null default now()
);
alter table private.connector_keys enable row level security;
revoke all on private.connector_keys from public, anon, authenticated;

-- Lève une erreur 401 si la requête ne porte pas une clé connue. Appelée par
-- chaque fonction du connecteur, jamais directement : pas de grant.
create or replace function private.require_connector()
returns void
language plpgsql stable security definer
set search_path = '' as $$
declare
  cle text := nullif(current_setting('request.headers', true), '')::json ->> 'x-wakeref-connector';
begin
  if cle is null or not exists (
    select 1 from private.connector_keys
     where key_hash = pg_catalog.sha256(pg_catalog.convert_to(cle, 'UTF8'))
  ) then
    raise exception 'Clé de connecteur refusée.' using errcode = 'PT401';
  end if;
end;
$$;
revoke execute on function private.require_connector() from public, anon, authenticated;

-- Tous les parks, y compris ceux qu'aucun événement publié ne rend publics :
-- c'est pour eux qu'il faut `security definer`.
create or replace function public.connector_lister_parks()
returns table(id bigint, name text, url text)
language plpgsql stable security definer
set search_path = '' as $$
begin
  perform private.require_connector();
  return query select p.id, p.name, p.url from public.parks p order by p.name, p.id;
end;
$$;
revoke execute on function public.connector_lister_parks() from public, authenticated;
grant  execute on function public.connector_lister_parks() to anon;

-- ── Connecteur Claude : brouillons (migration 0044) ──────────────────────────
-- ── 1. Coachs ────────────────────────────────────────────────────────────────
-- Tous, y compris ceux qu'aucun camp publié ne rend publics.
create or replace function public.connector_lister_coachs()
returns table(id bigint, name text, instagram_url text)
language plpgsql stable security definer
set search_path = '' as $$
begin
  perform private.require_connector();
  return query select c.id, c.name, c.instagram_url from public.coaches c order by c.name, c.id;
end;
$$;
revoke execute on function public.connector_lister_coachs() from public, authenticated;
grant  execute on function public.connector_lister_coachs() to anon;

-- ── 2. Trace des brouillons ──────────────────────────────────────────────────
-- Dit ce que Claude a créé, et sert de compteur au plafond : supprimer un
-- brouillon n'efface donc pas sa ligne.
create table if not exists private.connector_drafts (
  id          bigint      generated always as identity primary key,
  kind        text        not null check (kind in ('competition', 'camp')),
  listing_id  bigint      not null,
  created_at  timestamptz not null default now()
);
create index if not exists connector_drafts_created_idx on private.connector_drafts (created_at desc);
alter table private.connector_drafts enable row level security;
revoke all on private.connector_drafts from public, anon, authenticated;

-- ── 3. Lecture d'un lien ─────────────────────────────────────────────────────
create or replace function private.connector_lien(b jsonb, champ text)
returns text
language plpgsql immutable
set search_path = '' as $$
declare
  u text := nullif(btrim(b ->> champ), '');
begin
  if u is not null and (char_length(u) > 500 or u !~* '^https?://[^[:space:]<>"]+$') then
    raise exception '% : lien invalide (http(s) attendu, 500 caractères max).', champ using errcode = 'PT422';
  end if;
  return u;
end;
$$;
revoke execute on function private.connector_lien(jsonb, text) from public, anon, authenticated;

-- ── 4. Création ──────────────────────────────────────────────────────────────
-- PT422 : saisie refusée, message destiné à Claude. PT429 : plafond atteint.
create or replace function public.connector_creer_brouillon(brouillon jsonb)
returns jsonb
language plpgsql security definer
set search_path = '' as $$
declare
  communs  constant text[] := array['type', 'nom', 'date_debut', 'date_fin', 'annee', 'park_id',
                                    'info_url', 'entry_url', 'organiser_instagram_url'];
  compet   constant text[] := array['affiliation', 'tour_name', 'tour_url', 'live_video_url', 'live_scoring_url'];
  genre    text := brouillon ->> 'type';
  nom      text := btrim(regexp_replace(coalesce(brouillon ->> 'nom', ''), '[[:space:]]+', ' ', 'g'));
  circuit  text := nullif(btrim(brouillon ->> 'tour_name'), '');
  debut    date;
  fin      date;
  prec     text := 'day';
  park     bigint;
  coachs   bigint[] := '{}';
  inconnu  text;
  minute   integer;
  jour     integer;
  nouveau  bigint;
begin
  perform private.require_connector();

  if jsonb_typeof(brouillon) is distinct from 'object' or genre is null or genre not in ('competition', 'camp') then
    raise exception 'type : « competition » ou « camp » attendu.' using errcode = 'PT422';
  end if;

  -- Tout champ imprévu est refusé, `published` compris, plutôt qu'ignoré.
  select string_agg(k, ', ') into inconnu from jsonb_object_keys(brouillon) k
   where k <> all (communs || case genre when 'competition' then compet else array['coach_ids', 'international'] end);
  if inconnu is not null then
    raise exception 'Champ non prévu pour ce type : %.', left(inconnu, 200) using errcode = 'PT422';
  end if;

  if char_length(nom) not between 1 and 160 then
    raise exception 'nom : 1 à 160 caractères.' using errcode = 'PT422';
  end if;
  if char_length(circuit) > 160 then
    raise exception 'tour_name : 160 caractères max.' using errcode = 'PT422';
  end if;
  if coalesce(brouillon ->> 'affiliation', 'independent') not in ('independent', 'federal') then
    raise exception 'affiliation : « independent » ou « federal ».' using errcode = 'PT422';
  end if;

  if jsonb_typeof(brouillon -> 'international') not in ('boolean', 'null') then
    raise exception 'international : true ou false attendu.' using errcode = 'PT422';
  end if;

  -- Dates : un jour exact, ou l'année seule (stockée au 31 décembre, cf. 0017).
  begin
    if brouillon ->> 'annee' is not null then
      if brouillon ->> 'date_debut' is not null or brouillon ->> 'date_fin' is not null then
        raise exception 'Donner soit annee, soit date_debut, pas les deux.' using errcode = 'PT422';
      end if;
      debut := make_date((brouillon ->> 'annee')::integer, 12, 31);
      prec  := 'year';
    else
      if coalesce(brouillon ->> 'date_debut', '') !~ '^\d{4}-\d{2}-\d{2}$'
         or coalesce(brouillon ->> 'date_fin', '2000-01-01') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'Dates attendues au format AAAA-MM-JJ, ou annee seule.' using errcode = 'PT422';
      end if;
      debut := (brouillon ->> 'date_debut')::date;
      fin   := nullif((brouillon ->> 'date_fin')::date, debut);
    end if;
  exception when data_exception then
    raise exception 'Date inexistante ou illisible.' using errcode = 'PT422';
  end;
  if extract(year from debut) not between 2000 and 2100 then
    raise exception 'Année hors limites (2000 à 2100).' using errcode = 'PT422';
  end if;
  if fin < debut or fin > debut + 60 then
    raise exception 'date_fin : après date_debut, et 60 jours au plus.' using errcode = 'PT422';
  end if;

  begin
    park := (brouillon ->> 'park_id')::bigint;
    if jsonb_typeof(brouillon -> 'coach_ids') = 'array' then
      select coalesce(array_agg(v::bigint order by o), '{}') into coachs
        from jsonb_array_elements_text(brouillon -> 'coach_ids') with ordinality as t(v, o);
    elsif jsonb_typeof(brouillon -> 'coach_ids') <> 'null' then
      raise exception 'coach_ids : liste de numéros attendue.' using errcode = 'PT422';
    end if;
  exception when data_exception then
    raise exception 'park_id et coach_ids : numéros attendus.' using errcode = 'PT422';
  end;
  if park is not null and not exists (select 1 from public.parks p where p.id = park) then
    raise exception 'park_id % inconnu : le prendre dans lister_parks.', park using errcode = 'PT422';
  end if;
  if cardinality(coachs) > 20
     or exists (select 1 from unnest(coachs) u where not exists (select 1 from public.coaches c where c.id = u)) then
    raise exception 'coach_ids : numéro inconnu, le prendre dans lister_coachs (20 au plus).' using errcode = 'PT422';
  end if;

  -- Plafond. Le verrou fait passer les appels simultanés un par un : sans lui,
  -- ils se compteraient tous avant d'écrire.
  perform pg_advisory_xact_lock(hashtext('connector_drafts'));
  select count(*) filter (where d.created_at > now() - interval '1 minute'), count(*)
    into minute, jour
    from private.connector_drafts d where d.created_at > now() - interval '1 day';
  if minute >= 10 or jour >= 40 then
    raise exception 'Plafond atteint (10 brouillons par minute, 40 par jour).' using errcode = 'PT429';
  end if;

  if genre = 'competition' then
    insert into public.competitions (
      name, date_start, date_end, date_precision, park_id, affiliation, tour_name, tour_url,
      info_url, entry_url, live_video_url, live_scoring_url, organiser_instagram_url, published
    ) values (
      nom, debut, fin, prec, park, coalesce(brouillon ->> 'affiliation', 'independent'), circuit,
      private.connector_lien(brouillon, 'tour_url'),
      private.connector_lien(brouillon, 'info_url'),
      private.connector_lien(brouillon, 'entry_url'),
      private.connector_lien(brouillon, 'live_video_url'),
      private.connector_lien(brouillon, 'live_scoring_url'),
      private.connector_lien(brouillon, 'organiser_instagram_url'),
      false
    ) returning id into nouveau;
  else
    insert into public.camps (
      name, date_start, date_end, date_precision, park_id, international,
      info_url, entry_url, organiser_instagram_url, published
    ) values (
      nom, debut, fin, prec, park, coalesce((brouillon ->> 'international')::boolean, false),
      private.connector_lien(brouillon, 'info_url'),
      private.connector_lien(brouillon, 'entry_url'),
      private.connector_lien(brouillon, 'organiser_instagram_url'),
      false
    ) returning id into nouveau;
    insert into public.camp_coaches (camp_id, coach_id, sort_order)
    select nouveau, u.id, min(u.ord) - 1
      from unnest(coachs) with ordinality as u(id, ord) group by u.id;
  end if;

  insert into private.connector_drafts (kind, listing_id) values (genre, nouveau);
  return jsonb_build_object('type', genre, 'id', nouveau);
end;
$$;
revoke execute on function public.connector_creer_brouillon(jsonb) from public, authenticated;
grant  execute on function public.connector_creer_brouillon(jsonb) to anon;

-- ── Connecteur Claude : parks et coachs (migration 0045) ─────────────────────
-- La trace et le plafond deviennent communs à tout ce que Claude crée.
alter table private.connector_drafts drop constraint if exists connector_drafts_kind_check;
alter table private.connector_drafts add constraint connector_drafts_kind_check
  check (kind in ('competition', 'camp', 'park', 'coach'));

-- Même compte ou même site malgré http/https, `www.`, les paramètres et le slash
-- final. Plus large que les index uniques, qui distinguent `www.`.
create or replace function private.connector_cle_lien(u text)
returns text
language sql immutable
set search_path = '' as $$
  select regexp_replace(rtrim(split_part(split_part(lower(u), '?', 1), '#', 1), '/'), '^https?://(www\.)?', '');
$$;
revoke execute on function private.connector_cle_lien(text) from public, anon, authenticated;

-- PT422 : saisie refusée, message destiné à Claude. PT429 : plafond atteint.
create or replace function public.connector_creer_fiche(fiche jsonb)
returns jsonb
language plpgsql security definer
set search_path = '' as $$
declare
  genre    text := fiche ->> 'type';
  nom      text := btrim(regexp_replace(coalesce(fiche ->> 'nom', ''), '[[:space:]]+', ' ', 'g'));
  -- « hip notics » = « Hip-Notics »
  cle_nom  text := regexp_replace(lower(nom), '[^[:alnum:]]', '', 'g');
  lien     text;
  inconnu  text;
  existant record;
  minute   integer;
  jour     integer;
  nouveau  bigint;
begin
  perform private.require_connector();

  if jsonb_typeof(fiche) is distinct from 'object' or genre is null or genre not in ('park', 'coach') then
    raise exception 'type : « park » ou « coach » attendu.' using errcode = 'PT422';
  end if;
  select string_agg(k, ', ') into inconnu from jsonb_object_keys(fiche) k
   where k <> all (array['type', 'nom', 'lien']);
  if inconnu is not null then
    raise exception 'Champ non prévu : %.', left(inconnu, 200) using errcode = 'PT422';
  end if;
  if char_length(nom) > 160 or cle_nom = '' then
    raise exception 'nom : 1 à 160 caractères, dont une lettre ou un chiffre.' using errcode = 'PT422';
  end if;
  lien := private.connector_lien(fiche, 'lien');
  -- Un profil, pas une publication (/p/…, /reel/…).
  if genre = 'coach' and lien !~* '^https?://(www\.)?instagram\.com/[a-z0-9._]+/?([?#].*)?$' then
    raise exception 'lien : profil Instagram attendu pour un coach (https://www.instagram.com/<compte>/).' using errcode = 'PT422';
  end if;

  -- Même verrou que les brouillons : compteur commun, et deux appels simultanés ne
  -- créent pas deux fois la même fiche.
  perform pg_advisory_xact_lock(hashtext('connector_drafts'));

  -- Même lien = même fiche. Même nom : aussi, sauf deux coachs aux comptes
  -- Instagram différents, seuls homonymes qu'on sache distinguer.
  select f.id, f.name into existant
    from (select p.id, p.name, p.url from public.parks p where genre = 'park'
          union all
          select c.id, c.name, c.instagram_url from public.coaches c where genre = 'coach') f
   where private.connector_cle_lien(f.url) = private.connector_cle_lien(lien)
      or (regexp_replace(lower(f.name), '[^[:alnum:]]', '', 'g') = cle_nom
          and (genre = 'park' or f.url is null or lien is null))
   order by (private.connector_cle_lien(f.url) = private.connector_cle_lien(lien)) desc nulls last, f.id
   limit 1;
  if found then
    raise exception 'Fiche déjà existante : n° % (%). L''utiliser si c''est bien elle, sinon créer l''autre dans l''admin.',
      existant.id, existant.name using errcode = 'PT422';
  end if;

  select count(*) filter (where d.created_at > now() - interval '1 minute'), count(*)
    into minute, jour
    from private.connector_drafts d where d.created_at > now() - interval '1 day';
  if minute >= 10 or jour >= 40 then
    raise exception 'Plafond atteint (10 créations par minute, 40 par jour).' using errcode = 'PT429';
  end if;

  if genre = 'park' then
    insert into public.parks (name, url) values (nom, lien) returning id into nouveau;
  else
    insert into public.coaches (name, instagram_url) values (nom, lien) returning id into nouveau;
  end if;

  insert into private.connector_drafts (kind, listing_id) values (genre, nouveau);
  return jsonb_build_object('type', genre, 'id', nouveau, 'nom', nom);
end;
$$;
revoke execute on function public.connector_creer_fiche(jsonb) from public, authenticated;
grant  execute on function public.connector_creer_fiche(jsonb) to anon;

-- ── Fonctions trigger hors RPC (migration 0032) ──────────────────────────────
-- En fin de fichier : les cinq fonctions doivent exister. Les triggers n'ont pas
-- besoin d'EXECUTE pour se déclencher.
revoke execute on function
  public.compositions_rate_limit(),
  public.competition_submissions_rate_limit(),
  public.camp_submissions_rate_limit(),
  public.video_submissions_rate_limit(),
  public.takedown_requests_rate_limit()
from public, anon, authenticated;
