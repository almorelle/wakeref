-- Migration 0033 — retire l'index en double créé par la 0032 sur `compositions`.
-- Générée le 2026-12-22. À appliquer dans l'éditeur SQL Supabase.
--
-- La prod avait déjà `compositions_created_at_idx`, identique, mais absent du
-- repo : la 0032 l'a recréé sous un autre nom. On garde l'original, désormais
-- inscrit dans scripts/wakeref_post_restore.sql.

begin;

-- Sans effet en prod ; garantit qu'il reste un index si la base vient d'ailleurs.
create index if not exists compositions_created_at_idx
  on public.compositions (created_at desc);

drop index if exists public.compositions_created_idx;

commit;
