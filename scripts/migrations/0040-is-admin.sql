-- Migration 0040 — les droits d'admin tiennent à un compte, plus à « être connecté ».
-- Générée le 2026-12-26. À relire, puis appliquer dans l'éditeur SQL Supabase.
--
-- ⚠️ Pousser d'abord `.github/workflows/backup.yml` (dump du schéma `private`) :
--    sinon la sauvegarde suivante appelle une fonction qu'elle ne contient pas,
--    et ne se restaure plus.
--
-- Avant : les policies admin testaient `auth.role() = 'authenticated'`. Rouvrir
-- les inscriptions dans le dashboard aurait donné l'écriture à tout nouveau compte.
-- Après : elles testent `private.is_admin()`, c'est-à-dire la présence du compte
-- dans `private.admins`. Le schéma `private` n'est pas exposé par l'API.
--
-- Les policies sont réécrites à partir de celles RÉELLEMENT en place. Si l'une
-- d'elles ne ressemble à rien de connu, tout est annulé et l'erreur la nomme.
--
-- Rejouable. Mirroré dans scripts/wakeref_post_restore.sql (section 6).

begin;

-- ── 1. Table et fonction ─────────────────────────────────────────────────────
create schema if not exists private;
revoke all on schema private from public, anon;

-- Pas de clé étrangère vers auth.users : à la restauration, `private` est chargé
-- avant les comptes. Un identifiant orphelin ne donne aucun droit.
create table if not exists private.admins (
  user_id     uuid        primary key,
  created_at  timestamptz not null default now()
);
-- Ni policy ni grant : on n'ajoute un admin que depuis l'éditeur SQL.
alter table private.admins enable row level security;
revoke all on private.admins from public, anon, authenticated;

-- `security definer` : l'appelant n'a aucun droit sur la table.
create or replace function private.is_admin()
returns boolean
language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from private.admins where user_id = (select auth.uid()));
$$;
revoke execute on function private.is_admin() from public, anon;
grant usage   on schema private              to authenticated;
grant execute on function private.is_admin() to authenticated;

-- ── 2. Le compte existant ────────────────────────────────────────────────────
do $$
declare
  n integer;
begin
  if exists (select 1 from private.admins) then
    return;  -- déjà fait
  end if;
  select count(*) into n from auth.users;
  if n > 1 then
    raise exception '% comptes dans auth.users, un seul attendu. Supprimer les autres (Authentication → Users), puis relancer.', n;
  end if;
  insert into private.admins (user_id) select id from auth.users;
  if n = 0 then
    raise warning 'Aucun compte : private.admins est vide, personne ne peut écrire.';
  end if;
end;
$$;

-- ── 3. Réécriture des policies ───────────────────────────────────────────────
-- Le sous-select est gardé : évalué une fois par requête, pas une fois par ligne.
do $$
declare
  ancien  constant text := '( SELECT auth.role() AS role) = ''authenticated''::text';
  nouveau constant text := '( SELECT private.is_admin())';
  p       record;
  restes  text;
begin
  for p in
    select * from pg_policies
     where schemaname in ('public', 'storage')
       and strpos(concat(qual, ' ', with_check), ancien) > 0
  loop
    execute format('alter policy %I on %I.%I to authenticated', p.policyname, p.schemaname, p.tablename)
      || coalesce(' using ('      || replace(p.qual,       ancien, nouveau) || ')', '')
      || coalesce(' with check (' || replace(p.with_check, ancien, nouveau) || ')', '');
  end loop;

  -- Tout ce qui n'est pas admin doit être un accès public connu.
  select string_agg(format('%s.%s « %s »', schemaname, tablename, policyname), ', ')
    into restes
    from pg_policies
   where schemaname in ('public', 'storage')
     and (concat(qual, ' ', with_check) ~ 'auth\.|''authenticated'''
          or (strpos(concat(qual, ' ', with_check), 'private.is_admin()') = 0
              and not (schemaname = 'public' and cmd = 'SELECT' and policyname like 'Lecture publique %')
              and not (schemaname = 'public' and cmd = 'INSERT' and policyname in (
                'Insertion publique compositions', 'Insertion publique takedown',
                'Soumission publique', 'Soumission publique camps',
                'Soumission publique competitions'))));
  if restes is not null then
    raise exception 'Policies inattendues, rien n''a été modifié : %', restes;
  end if;
end;
$$;

commit;

-- ── Contrôle ─────────────────────────────────────────────────────────────────
-- 1. Un seul admin, et c'est le bon :
--      select u.email from private.admins a join auth.users u on u.id = a.user_id;
-- 2. 32 policies admin : 29 dans public, 3 dans storage :
--      select schemaname, count(*) from pg_policies
--       where concat(qual, with_check) like '%private.is_admin()%' group by 1;
-- 3. Dans l'app : /admin affiche les brouillons, une fiche s'enregistre, un
--    fichier s'envoie et se supprime.
