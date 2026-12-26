-- Migration 0043 — connecteur Claude, essai minimal : une clé, un outil en lecture.
-- Générée le 2026-12-27. À relire, puis appliquer dans l'éditeur SQL Supabase.
--
-- Claude appelle l'Edge Function `mcp`, qui transmet la clé reçue à la base dans
-- l'en-tête `x-wakeref-connector`. C'est la BASE qui vérifie la clé et borne ce
-- qu'elle permet : l'Edge Function n'a aucun droit de plus qu'un visiteur, et
-- l'appeler ou la contourner revient au même.
--
-- N'ajoute que des objets : aucune table, donnée ou policy existante n'est touchée.
-- La clé se crée à part (docs/connecteur.md), jamais dans ce fichier.
-- Rejouable. Mirroré dans scripts/wakeref_post_restore.sql.

begin;

create schema if not exists private;

-- Seule l'empreinte est gardée. La clé fait 256 bits aléatoires : un SHA-256
-- simple suffit, il n'y a rien à deviner. Supprimer la ligne coupe l'accès.
create table if not exists private.connector_keys (
  id          bigint      generated always as identity primary key,
  name        text        not null check (char_length(name) between 1 and 80),
  key_hash    bytea       not null unique check (octet_length(key_hash) = 32),
  created_at  timestamptz not null default now()
);
alter table private.connector_keys enable row level security;
revoke all on private.connector_keys from public, anon, authenticated;

-- Lève une erreur 401 si la requête ne porte pas une clé connue. Appelée par
-- chaque fonction du connecteur, jamais directement : pas de grant.
create or replace function private.require_connector()
returns void
language plpgsql stable security definer
set search_path = '' as $$
declare
  cle text := nullif(current_setting('request.headers', true), '')::json ->> 'x-wakeref-connector';
begin
  if cle is null or not exists (
    select 1 from private.connector_keys
     where key_hash = pg_catalog.sha256(pg_catalog.convert_to(cle, 'UTF8'))
  ) then
    raise exception 'Clé de connecteur refusée.' using errcode = 'PT401';
  end if;
end;
$$;
revoke execute on function private.require_connector() from public, anon, authenticated;

-- Tous les parks, y compris ceux qu'aucun événement publié ne rend publics :
-- c'est pour eux qu'il faut `security definer`.
create or replace function public.connector_lister_parks()
returns table(id bigint, name text, url text)
language plpgsql stable security definer
set search_path = '' as $$
begin
  perform private.require_connector();
  return query select p.id, p.name, p.url from public.parks p order by p.name, p.id;
end;
$$;
revoke execute on function public.connector_lister_parks() from public, authenticated;
grant  execute on function public.connector_lister_parks() to anon;

commit;

-- ── Contrôle ─────────────────────────────────────────────────────────────────
-- Avec la clé publique seule, la réponse doit être un 401 « Clé de connecteur refusée » :
--   curl -i -X POST "$SUPABASE_URL/rest/v1/rpc/connector_lister_parks" -H "apikey: $ANON"
