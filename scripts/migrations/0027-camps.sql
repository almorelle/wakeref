-- WakeRef — camps de wakeboard : socle de données (duplication de l'agenda des compétitions)
-- À relire, puis appliquer dans l'éditeur SQL Supabase.
--
-- Même système que `competitions` (migrations 0016–0019, 0026), allégé :
--   * pas d'affiliation, de circuit, de live scoring ni de live vidéo ;
--   * pas de vidéos (table `competition_videos` non dupliquée) ;
--   * pas de compteur de vues (`camp_views` non créé).
-- Conservés : affiche, logo (repère dans le fil), inscription, infos, page de
-- l'organisateur, wakepark, annulation, publication, propositions.
--
-- Mêmes partis pris que pour les compétitions :
--   * aucune colonne de statut (passé / en cours / à venir se calculent) ;
--   * aucune colonne de discipline ;
--   * l'année seule se stocke au 31 décembre (cf. migration 0017).
--
-- Les RLS et grants sont portés par CETTE migration (pas seulement par
-- wakeref_post_restore.sql) : une policy sans grant ne fonctionne que sur une
-- base restaurée.

begin;

-- ── camps ────────────────────────────────────────────────────────────────────
create table public.camps (
  id                       bigint generated always as identity primary key,
  name                     text        not null check (char_length(name) between 1 and 160),
  date_start               date        not null,
  date_end                 date,                 -- null = camp d'un seul jour
  date_precision           text        not null default 'day'
                             check (date_precision in ('day', 'year')),
  wakepark                 text        check (char_length(wakepark) <= 160),
  cancelled                boolean     not null default false,
  info_url                 text        check (char_length(info_url) <= 500),
  entry_url                text        check (char_length(entry_url) <= 500),
  organiser_instagram_url  text        check (char_length(organiser_instagram_url) <= 500),
  wakepark_url             text        check (char_length(wakepark_url) <= 500),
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
    coalesce(organiser_instagram_url, 'https://') ~* '^https?://' and
    coalesce(wakepark_url, 'https://')            ~* '^https?://'
  )
);

create index if not exists camps_date_start_idx on public.camps (date_start desc);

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
  on public.camps for all
  using ((select auth.role()) = 'authenticated')
  with check ((select auth.role()) = 'authenticated');

grant select on public.camps to anon, authenticated;
grant insert, update, delete on public.camps to authenticated;

-- ── camp_submissions ─────────────────────────────────────────────────────────
-- Boîte publique « il me manque un camp ». Même forme que competition_submissions
-- (cf. 0019) : rien n'est publié automatiquement, la ligne atterrit dans la file
-- admin. Trois champs, `date_text` libre.
create table public.camp_submissions (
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
  on public.camp_submissions for select using ((select auth.role()) = 'authenticated');
create policy "Maj admin camp_submissions"
  on public.camp_submissions for update using ((select auth.role()) = 'authenticated');

-- Grant PAR COLONNE pour l'anon (cf. 0019 et 0026) : il ne pose que les trois
-- champs du formulaire, jamais created_at ni status.
grant insert (name, date_text, url) on public.camp_submissions to anon;
grant insert on public.camp_submissions to authenticated;
grant select, update on public.camp_submissions to authenticated;

commit;
