-- Migration 0029 — les camps passent à un fil unique, comme les compétitions.
-- À relire, puis exécuter UNE fois dans l'éditeur SQL Supabase, après la 0028.
--
-- Le 2026-12-21, les pages par saison (`/camps/saison/:year`) sont supprimées :
-- `/camps` devient un seul fil toutes années confondues, au même rendu que
-- `/competitions`. Le motif de saison quitte donc la liste blanche de
-- `page_views`, et `/camps` perd son libellé « saison en cours ».
--
-- La cascade de `page_views.path` efface les lignes déjà comptées sous le motif
-- de saison : elles décrivaient une page qui n'existe plus (quelques heures de
-- mesure au plus).
--
-- Mirroré dans scripts/wakeref_post_restore.sql (seed de page_routes, section 9).

begin;

delete from public.page_routes where path = '/camps/saison/:year';

update public.page_routes set label = 'Agenda des camps' where path = '/camps';

commit;
