-- Migration 0036 — suppression de l'ancienne colonne `camps.coaches`.
-- À exécuter dans l'éditeur SQL Supabase quelques jours APRÈS le déploiement du
-- front de la 0035 : la PWA garde l'ancien front en cache chez les visiteurs, et
-- celui-ci demande encore cette colonne (sa fiche camp tomberait en erreur).
--
-- Ensuite : retirer la colonne et sa contrainte de scripts/wakeref_schema.sql.

begin;

alter table public.camps drop constraint if exists camps_coaches_valid;
alter table public.camps drop column if exists coaches;
drop function if exists public.camp_coaches_valid(jsonb);

commit;
