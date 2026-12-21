-- Migration 0031 — les coachs d'un camp.
-- À relire, puis exécuter UNE fois dans l'éditeur SQL Supabase, après la 0030.
--
-- Un camp a zéro, un ou plusieurs coachs : un nom, et un lien Instagram
-- facultatif. Colonne JSONB plutôt que table dédiée (contrairement à
-- `competition_videos`) : la liste est courte, n'a ni vignette ni compteur, et
-- s'enregistre avec la fiche en UNE écriture — pas de « supprimer puis
-- réinsérer » qui peut échouer à moitié. Elle hérite des policies et grants de
-- `camps` (grants au niveau de la table, cf. 0027) : rien à accorder.
--
-- Forme : [{ "name": "…", "instagram_url": "https://…" | null }, …], dans
-- l'ordre d'affichage. Le CHECK passe par une fonction (un CHECK ne peut pas
-- contenir de sous-requête) ; le formulaire admin valide la même chose avant
-- d'écrire, pour un message lisible.
--
-- Mirroré dans scripts/wakeref_post_restore.sql (section 9).

begin;

create or replace function public.camp_coaches_valid(c jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(c) = 'array'
     and jsonb_array_length(c) <= 30
     and not exists (
       select 1 from jsonb_array_elements(c) e
        where jsonb_typeof(e) <> 'object'
           or coalesce(char_length(btrim(e->>'name')), 0) = 0
           or char_length(e->>'name') > 160
           or (e->>'instagram_url' is not null
               and (e->>'instagram_url' !~* '^https?://'
                    or char_length(e->>'instagram_url') > 500))
     )
$$;

alter table public.camps
  add column if not exists coaches jsonb not null default '[]'::jsonb;

alter table public.camps drop constraint if exists camps_coaches_valid;
alter table public.camps
  add constraint camps_coaches_valid check (public.camp_coaches_valid(coaches));

commit;
