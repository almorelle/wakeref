-- Migration 0038 — les parks deviennent des fiches, communes aux camps et aux
-- compétitions. À relire, puis exécuter UNE fois dans l'éditeur SQL Supabase,
-- AVANT de déployer le front qui va avec (il lit cette table).
--
-- But : la saisie. Le nom et le lien d'un park étaient retapés à chaque
-- événement ; on les choisit désormais. Pas de page publique par park, ni de
-- liste (choix du propriétaire).
--
-- Les colonnes `wakepark` et `wakepark_url` sont CONSERVÉES : le front en ligne
-- les lit encore. C'est la 0039 qui les supprime. Ne pas modifier de camp ni de
-- compétition depuis l'ancien admin entre cette migration et le déploiement.
--
-- Mirroré dans scripts/wakeref_post_restore.sql (sections 8 et 9).

begin;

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
  on public.parks for all
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

grant select on public.parks to anon, authenticated;
grant insert, update, delete on public.parks to authenticated;

-- ── Reprise des parks déjà saisis ────────────────────────────────────────────
-- `cle` identifie un park : son lien (normalisé comme l'index unique), sinon son
-- nom. Deux noms qui partagent un lien sont donc le MÊME park, sous le nom le
-- plus employé ; un nom qui a eu plusieurs liens garde le plus récent.
create temp table reprise on commit drop as
with src as (
  select 'competition' as type, id, date_start,
         nullif(btrim(wakepark), '') as nom, nullif(btrim(wakepark_url), '') as url
    from public.competitions where park_id is null
  union all
  select 'camp', id, date_start, nullif(btrim(wakepark), ''), nullif(btrim(wakepark_url), '')
    from public.camps where park_id is null
), lien_du_nom as (
  select distinct on (lower(nom)) lower(nom) as nom, url
    from src where nom is not null and url is not null
   order by lower(nom), date_start desc, id desc
)
select s.type, s.id, s.date_start, s.nom, coalesce(l.url, s.url) as url,
       coalesce('u:' || rtrim(split_part(lower(coalesce(l.url, s.url)), '?', 1), '/'),
                'n:' || lower(s.nom)) as cle
  from src s left join lien_du_nom l on l.nom = lower(s.nom)
 where s.nom is not null or s.url is not null;

insert into public.parks (name, url)
select mode() within group (order by r.nom),
       (array_agg(r.url order by r.date_start desc, r.id desc))[1]
  from reprise r
 where not exists (
   select 1 from public.parks p
    where r.cle = coalesce('u:' || rtrim(split_part(lower(p.url), '?', 1), '/'), 'n:' || lower(p.name)))
 group by r.cle
having count(r.nom) > 0;

update public.competitions c set park_id = p.id
  from reprise r join public.parks p
    on r.cle = coalesce('u:' || rtrim(split_part(lower(p.url), '?', 1), '/'), 'n:' || lower(p.name))
 where r.type = 'competition' and r.id = c.id;
update public.camps c set park_id = p.id
  from reprise r join public.parks p
    on r.cle = coalesce('u:' || rtrim(split_part(lower(p.url), '?', 1), '/'), 'n:' || lower(p.name))
 where r.type = 'camp' and r.id = c.id;

commit;

-- Contrôle.
--   sans_park : doit être à 0 (événements qui avaient un park, non rattachés).
--   fusions   : anciens noms rangés sous un autre, à relire. Vide = aucun.
with e as (
  select park_id, btrim(wakepark) as nom, btrim(wakepark_url) as url from public.competitions
  union all
  select park_id, btrim(wakepark), btrim(wakepark_url) from public.camps
)
select (select count(*) from public.parks) as parks,
       count(*) filter (where e.park_id is null
                          and coalesce(nullif(e.nom, ''), nullif(e.url, '')) is not null) as sans_park,
       string_agg(distinct e.nom || ' → ' || p.name, ' ; ')
         filter (where e.nom <> '' and lower(e.nom) <> lower(p.name)) as fusions
  from e left join public.parks p on p.id = e.park_id;
