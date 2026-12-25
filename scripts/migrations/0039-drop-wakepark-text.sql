-- Migration 0039 — suppression des anciennes colonnes `wakepark` / `wakepark_url`.
-- À exécuter dans l'éditeur SQL Supabase quelques jours APRÈS le déploiement du
-- front de la 0038 : la PWA garde l'ancien front en cache chez les visiteurs, et
-- il demande encore ces colonnes (agenda et fiches tomberaient en erreur).
--
-- Supprimer une colonne emporte les CHECK qui la citent : `*_urls_http`, qui
-- protège aussi les AUTRES liens, est donc recréé sans elle.
--
-- Ensuite : retirer ces colonnes de scripts/wakeref_schema.sql.

begin;

alter table public.competitions drop constraint if exists competitions_urls_http;
alter table public.competitions drop column if exists wakepark, drop column if exists wakepark_url;
alter table public.competitions add constraint competitions_urls_http check (
  coalesce(tour_url, 'https://')                ~* '^https?://' and
  coalesce(info_url, 'https://')                ~* '^https?://' and
  coalesce(entry_url, 'https://')               ~* '^https?://' and
  coalesce(live_video_url, 'https://')          ~* '^https?://' and
  coalesce(live_scoring_url, 'https://')        ~* '^https?://' and
  coalesce(organiser_instagram_url, 'https://') ~* '^https?://'
);

alter table public.camps drop constraint if exists camps_urls_http;
alter table public.camps drop column if exists wakepark, drop column if exists wakepark_url;
alter table public.camps add constraint camps_urls_http check (
  coalesce(info_url, 'https://')                ~* '^https?://' and
  coalesce(entry_url, 'https://')               ~* '^https?://' and
  coalesce(organiser_instagram_url, 'https://') ~* '^https?://'
);

commit;
