-- Migration 0037 — compteur de vues par coach, lu dans /admin/vues seulement.
-- À relire, puis exécuter UNE fois dans l'éditeur SQL Supabase, avant de
-- déployer le front qui va avec.
--
-- Le jumeau de `camp_views` (0028) : une ligne par (coach, jour), comptée par id.
-- Usage interne : l'ordre public du trombinoscope reste la date du prochain camp.
--
-- Mirroré dans scripts/wakeref_post_restore.sql (section 9).

begin;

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
  for select using ((select auth.role()) = 'authenticated');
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

-- Le motif agrégé de la 0035 disparaît, comme `/competitions/:id` en 0024 : deux
-- chiffres pour les mêmes pages ne coïncideraient jamais. La cascade efface les
-- vues déjà comptées sous ce motif — elles ne disent pas de quel coach il s'agit.
delete from public.page_routes where path = '/wake-camps/coachs/:idSlug';

commit;
