-- Migration 0030 — la section camps s'appelle « Wake camps », URL comprise.
-- À relire, puis exécuter UNE fois dans l'éditeur SQL Supabase, après la 0029.
--
-- Le 2026-12-21, `/camps` devient `/wake-camps` (et `/camps/proposer`,
-- `/wake-camps/proposer`). La liste blanche de `page_views` stocke des motifs de
-- route : les deux motifs changent de nom. La FK `page_views.path` n'a pas de
-- `on update cascade` — on crée donc les nouveaux motifs, on y rattache
-- l'historique déjà compté, puis on supprime les anciens (plus rien ne pointe
-- dessus, la cascade n'efface rien).
--
-- Rejouable : chaque étape est sans effet si elle a déjà eu lieu.
-- Mirroré dans scripts/wakeref_post_restore.sql (seed de page_routes, section 9).

begin;

insert into public.page_routes (path, label) values
  ('/wake-camps',          'Agenda des wake camps'),
  ('/wake-camps/proposer', 'Proposer un wake camp')
on conflict (path) do update set label = excluded.label;

-- Une même journée peut déjà exister sous l'ancien ET le nouveau motif (visites
-- arrivées entre le déploiement et cette migration) : on additionne d'abord.
update public.page_views n
   set views = n.views + o.views
  from public.page_views o
 where o.day = n.day
   and (o.path, n.path) in (('/camps', '/wake-camps'),
                            ('/camps/proposer', '/wake-camps/proposer'));

delete from public.page_views o
 using public.page_views n
 where n.day = o.day
   and (o.path, n.path) in (('/camps', '/wake-camps'),
                            ('/camps/proposer', '/wake-camps/proposer'));

update public.page_views set path = '/wake-camps'          where path = '/camps';
update public.page_views set path = '/wake-camps/proposer' where path = '/camps/proposer';

delete from public.page_routes where path in ('/camps', '/camps/proposer');

commit;
