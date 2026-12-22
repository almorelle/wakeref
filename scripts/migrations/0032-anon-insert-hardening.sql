-- Migration 0032 — insertions anonymes : colonnes fermées, plafond des runs, triggers hors RPC.
-- Générée le 2026-12-22. À relire, puis appliquer dans l'éditeur SQL Supabase.
--
-- 1. `compositions` était la dernière table publique au plafond contournable :
--    le grant portait sur toutes les colonnes, donc l'anon pouvait poser
--    `created_at` dans le passé et sortir sa ligne de la fenêtre de comptage. Elle
--    n'avait pas non plus de plafond quotidien : à 50 Ko par run, un script
--    pouvait remplir la base (500 Mo sur l'offre gratuite).
--
-- 2. `competition_submissions` (0019) et `camp_submissions` (0027) ont bien un
--    grant par colonne, mais sans le `revoke` qui doit le précéder (cf. 0026).
--    Les privilèges par défaut d'un projet Supabase peuvent donner à l'anon
--    l'INSERT sur toute la table ; le grant par colonne s'y ajoute alors sans
--    rien restreindre.
--
-- 3. Les fonctions `*_rate_limit()` sont des triggers, jamais appelées par nom.
--    Leur retirer EXECUTE ne désarme pas les triggers (Postgres ne vérifie ce
--    droit qu'à leur création) et fait taire dix avertissements de l'advisor.
--
-- Mirroré dans scripts/wakeref_post_restore.sql (fonction, trigger, grants).

begin;

-- ── 1. compositions ──────────────────────────────────────────────────────────
create index if not exists compositions_created_idx
  on public.compositions (created_at desc);

-- Vingt par minute (inchangé), deux cents par jour : environ 10 Mo par jour au
-- pire. Le plafond est GLOBAL, Postgres ne voit pas l'IP : une fois atteint,
-- plus personne n'enregistre de run avant que la fenêtre glisse.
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

-- AFTER ... FOR EACH STATEMENT, comme les autres boîtes publiques : un insert en
-- lot est compté une fois, en entier.
drop trigger if exists compositions_rate_limit on public.compositions;
create trigger compositions_rate_limit
  after insert on public.compositions
  for each statement execute function public.compositions_rate_limit();

-- Les quatre champs que pose `Compo.jsx` ; `created_at` reste au défaut.
revoke insert on public.compositions from anon;
grant insert (id, name, score, data) on public.compositions to anon;

-- ── 2. Propositions de compétitions et de camps ──────────────────────────────
revoke insert on public.competition_submissions from anon;
grant insert (name, date_text, url) on public.competition_submissions to anon;

revoke insert on public.camp_submissions from anon;
grant insert (name, date_text, url) on public.camp_submissions to anon;

-- ── 3. Fonctions trigger ─────────────────────────────────────────────────────
revoke execute on function
  public.compositions_rate_limit(),
  public.competition_submissions_rate_limit(),
  public.camp_submissions_rate_limit(),
  public.video_submissions_rate_limit(),
  public.takedown_requests_rate_limit()
from public, anon, authenticated;

commit;

-- Contrôle : les deux colonnes doivent valoir `false` partout.
--   select t as table_name,
--          has_column_privilege('anon', 'public.' || t, 'created_at', 'INSERT') as antidatage,
--          has_function_privilege('anon', 'public.' || t || '_rate_limit()', 'EXECUTE') as rpc
--   from unnest(array['compositions', 'competition_submissions',
--                     'camp_submissions', 'takedown_requests']) t;
-- Puis, sur le site : enregistrer un run depuis /composition et ouvrir son lien.
