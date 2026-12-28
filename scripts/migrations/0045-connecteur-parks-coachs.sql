-- Migration 0045 — connecteur Claude : création d'un park ou d'un coach manquant.
-- Générée le 2026-12-28. À relire, puis appliquer dans l'éditeur SQL Supabase,
-- AVANT de redéployer l'Edge Function `mcp`.
--
-- Une fiche créée ici n'est pas publique : un park ou un coach ne se lit que par
-- un événement publié (0035, 0038), et le connecteur ne publie rien. Ni
-- modification ni suppression ; le logo et la photo s'ajoutent dans l'admin.
--
-- Rejouable. Mirroré dans scripts/wakeref_post_restore.sql.

begin;

-- La trace et le plafond deviennent communs à tout ce que Claude crée.
alter table private.connector_drafts drop constraint if exists connector_drafts_kind_check;
alter table private.connector_drafts add constraint connector_drafts_kind_check
  check (kind in ('competition', 'camp', 'park', 'coach'));

-- Même compte ou même site malgré http/https, `www.`, les paramètres et le slash
-- final. Plus large que les index uniques, qui distinguent `www.`.
create or replace function private.connector_cle_lien(u text)
returns text
language sql immutable
set search_path = '' as $$
  select regexp_replace(rtrim(split_part(split_part(lower(u), '?', 1), '#', 1), '/'), '^https?://(www\.)?', '');
$$;
revoke execute on function private.connector_cle_lien(text) from public, anon, authenticated;

-- PT422 : saisie refusée, message destiné à Claude. PT429 : plafond atteint.
create or replace function public.connector_creer_fiche(fiche jsonb)
returns jsonb
language plpgsql security definer
set search_path = '' as $$
declare
  genre    text := fiche ->> 'type';
  nom      text := btrim(regexp_replace(coalesce(fiche ->> 'nom', ''), '[[:space:]]+', ' ', 'g'));
  -- « hip notics » = « Hip-Notics »
  cle_nom  text := regexp_replace(lower(nom), '[^[:alnum:]]', '', 'g');
  lien     text;
  inconnu  text;
  existant record;
  minute   integer;
  jour     integer;
  nouveau  bigint;
begin
  perform private.require_connector();

  if jsonb_typeof(fiche) is distinct from 'object' or genre is null or genre not in ('park', 'coach') then
    raise exception 'type : « park » ou « coach » attendu.' using errcode = 'PT422';
  end if;
  select string_agg(k, ', ') into inconnu from jsonb_object_keys(fiche) k
   where k <> all (array['type', 'nom', 'lien']);
  if inconnu is not null then
    raise exception 'Champ non prévu : %.', left(inconnu, 200) using errcode = 'PT422';
  end if;
  if char_length(nom) > 160 or cle_nom = '' then
    raise exception 'nom : 1 à 160 caractères, dont une lettre ou un chiffre.' using errcode = 'PT422';
  end if;
  lien := private.connector_lien(fiche, 'lien');
  -- Un profil, pas une publication (/p/…, /reel/…).
  if genre = 'coach' and lien !~* '^https?://(www\.)?instagram\.com/[a-z0-9._]+/?([?#].*)?$' then
    raise exception 'lien : profil Instagram attendu pour un coach (https://www.instagram.com/<compte>/).' using errcode = 'PT422';
  end if;

  -- Même verrou que les brouillons : compteur commun, et deux appels simultanés ne
  -- créent pas deux fois la même fiche.
  perform pg_advisory_xact_lock(hashtext('connector_drafts'));

  -- Même lien = même fiche. Même nom : aussi, sauf deux coachs aux comptes
  -- Instagram différents, seuls homonymes qu'on sache distinguer.
  select f.id, f.name into existant
    from (select p.id, p.name, p.url from public.parks p where genre = 'park'
          union all
          select c.id, c.name, c.instagram_url from public.coaches c where genre = 'coach') f
   where private.connector_cle_lien(f.url) = private.connector_cle_lien(lien)
      or (regexp_replace(lower(f.name), '[^[:alnum:]]', '', 'g') = cle_nom
          and (genre = 'park' or f.url is null or lien is null))
   order by (private.connector_cle_lien(f.url) = private.connector_cle_lien(lien)) desc nulls last, f.id
   limit 1;
  if found then
    raise exception 'Fiche déjà existante : n° % (%). L''utiliser si c''est bien elle, sinon créer l''autre dans l''admin.',
      existant.id, existant.name using errcode = 'PT422';
  end if;

  select count(*) filter (where d.created_at > now() - interval '1 minute'), count(*)
    into minute, jour
    from private.connector_drafts d where d.created_at > now() - interval '1 day';
  if minute >= 10 or jour >= 40 then
    raise exception 'Plafond atteint (10 créations par minute, 40 par jour).' using errcode = 'PT429';
  end if;

  if genre = 'park' then
    insert into public.parks (name, url) values (nom, lien) returning id into nouveau;
  else
    insert into public.coaches (name, instagram_url) values (nom, lien) returning id into nouveau;
  end if;

  insert into private.connector_drafts (kind, listing_id) values (genre, nouveau);
  return jsonb_build_object('type', genre, 'id', nouveau, 'nom', nom);
end;
$$;
revoke execute on function public.connector_creer_fiche(jsonb) from public, authenticated;
grant  execute on function public.connector_creer_fiche(jsonb) to anon;

commit;

-- ── Contrôle ─────────────────────────────────────────────────────────────────
-- Avec la clé publique seule, la réponse doit être un 401 « Clé de connecteur refusée » :
--   curl -i -X POST "$SUPABASE_URL/rest/v1/rpc/connector_creer_fiche" \
--     -H "apikey: $ANON" -H "Content-Type: application/json" -d '{"fiche":{}}'
