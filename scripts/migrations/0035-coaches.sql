-- Migration 0035 — les coachs deviennent des fiches.
-- À relire, puis exécuter UNE fois dans l'éditeur SQL Supabase, AVANT de
-- déployer le front qui va avec (il lit ces tables).
--
-- La colonne JSONB `camps.coaches` (0031) suffisait tant qu'un coach n'était
-- qu'un nom sur un camp. Avec une photo et une page à soi, la même personne doit
-- être la même ligne partout : table `coaches` + liaison `camp_coaches`.
--
-- La colonne `camps.coaches` est CONSERVÉE : le front en ligne la lit encore.
-- C'est la 0036 qui la supprime, une fois le nouveau front déployé. Ne pas
-- modifier les coachs d'un camp depuis l'ancien admin entre les deux.
--
-- Mirroré dans scripts/wakeref_post_restore.sql (section 9).

begin;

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
  on public.camp_coaches for all
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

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
  on public.coaches for all
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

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

-- ── Reprise des coachs saisis dans le JSONB ──────────────────────────────────
-- Regroupés par nom (sans casse). À liens Instagram différents, celui du camp le
-- plus récent l'emporte. Si deux noms partagent un même compte Instagram, l'index
-- unique fait échouer la migration ENTIÈRE, sans rien écrire : corriger le nom
-- dans l'admin puis relancer.
with src as (
  select c.date_start, btrim(e->>'name') as name,
         nullif(btrim(e->>'instagram_url'), '') as instagram_url
    from public.camps c
    cross join lateral jsonb_array_elements(c.coaches) as e
)
insert into public.coaches (name, instagram_url)
select distinct on (lower(s.name)) s.name, s.instagram_url
  from src s
 where not exists (select 1 from public.coaches k where lower(k.name) = lower(s.name))
 order by lower(s.name), (s.instagram_url is null), s.date_start desc;

insert into public.camp_coaches (camp_id, coach_id, sort_order)
select c.id, k.id, t.ord - 1
  from public.camps c
  cross join lateral jsonb_array_elements(c.coaches) with ordinality as t(e, ord)
  join public.coaches k on lower(k.name) = lower(btrim(t.e->>'name'))
on conflict (camp_id, coach_id) do nothing;

-- ── Pages comptées ───────────────────────────────────────────────────────────
-- La liste vit aussi côté JS (`src/lib/pageViews.js`). Les fiches coach sont
-- agrégées sous un seul motif : pas de compteur par personne, donc pas de
-- classement des coachs.
insert into public.page_routes (path, label) values
  ('/wake-camps/coachs',         'Wake camps par coach'),
  ('/wake-camps/coachs/:idSlug', 'Fiche coach')
on conflict (path) do nothing;

commit;

-- Contrôle : les deux nombres doivent être égaux.
select (select count(*) from public.camp_coaches) as liaisons,
       (select coalesce(sum(jsonb_array_length(coaches)), 0) from public.camps) as dans_le_jsonb;
