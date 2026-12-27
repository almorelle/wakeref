-- Migration 0044 — connecteur Claude : liste des coachs et création de brouillons.
-- Générée le 2026-12-27. À relire, puis appliquer dans l'éditeur SQL Supabase,
-- AVANT de redéployer l'Edge Function `mcp`.
--
-- `connector_creer_brouillon` est la seule fonction du connecteur qui écrit. Elle
-- n'insère que des fiches `published = false`, et rien d'autre ne lui est permis :
-- ni modifier, ni supprimer, ni publier, ni créer un park ou un coach.
--
-- N'ajoute que des objets. Rejouable. Mirroré dans scripts/wakeref_post_restore.sql.

begin;

-- ── 1. Coachs ────────────────────────────────────────────────────────────────
-- Tous, y compris ceux qu'aucun camp publié ne rend publics.
create or replace function public.connector_lister_coachs()
returns table(id bigint, name text, instagram_url text)
language plpgsql stable security definer
set search_path = '' as $$
begin
  perform private.require_connector();
  return query select c.id, c.name, c.instagram_url from public.coaches c order by c.name, c.id;
end;
$$;
revoke execute on function public.connector_lister_coachs() from public, authenticated;
grant  execute on function public.connector_lister_coachs() to anon;

-- ── 2. Trace des brouillons ──────────────────────────────────────────────────
-- Dit ce que Claude a créé, et sert de compteur au plafond : supprimer un
-- brouillon n'efface donc pas sa ligne.
create table if not exists private.connector_drafts (
  id          bigint      generated always as identity primary key,
  kind        text        not null check (kind in ('competition', 'camp')),
  listing_id  bigint      not null,
  created_at  timestamptz not null default now()
);
create index if not exists connector_drafts_created_idx on private.connector_drafts (created_at desc);
alter table private.connector_drafts enable row level security;
revoke all on private.connector_drafts from public, anon, authenticated;

-- ── 3. Lecture d'un lien ─────────────────────────────────────────────────────
create or replace function private.connector_lien(b jsonb, champ text)
returns text
language plpgsql immutable
set search_path = '' as $$
declare
  u text := nullif(btrim(b ->> champ), '');
begin
  if u is not null and (char_length(u) > 500 or u !~* '^https?://[^[:space:]<>"]+$') then
    raise exception '% : lien invalide (http(s) attendu, 500 caractères max).', champ using errcode = 'PT422';
  end if;
  return u;
end;
$$;
revoke execute on function private.connector_lien(jsonb, text) from public, anon, authenticated;

-- ── 4. Création ──────────────────────────────────────────────────────────────
-- PT422 : saisie refusée, message destiné à Claude. PT429 : plafond atteint.
create or replace function public.connector_creer_brouillon(brouillon jsonb)
returns jsonb
language plpgsql security definer
set search_path = '' as $$
declare
  communs  constant text[] := array['type', 'nom', 'date_debut', 'date_fin', 'annee', 'park_id',
                                    'info_url', 'entry_url', 'organiser_instagram_url'];
  compet   constant text[] := array['affiliation', 'tour_name', 'tour_url', 'live_video_url', 'live_scoring_url'];
  genre    text := brouillon ->> 'type';
  nom      text := btrim(regexp_replace(coalesce(brouillon ->> 'nom', ''), '[[:space:]]+', ' ', 'g'));
  circuit  text := nullif(btrim(brouillon ->> 'tour_name'), '');
  debut    date;
  fin      date;
  prec     text := 'day';
  park     bigint;
  coachs   bigint[] := '{}';
  inconnu  text;
  minute   integer;
  jour     integer;
  nouveau  bigint;
begin
  perform private.require_connector();

  if jsonb_typeof(brouillon) is distinct from 'object' or genre is null or genre not in ('competition', 'camp') then
    raise exception 'type : « competition » ou « camp » attendu.' using errcode = 'PT422';
  end if;

  -- Tout champ imprévu est refusé, `published` compris, plutôt qu'ignoré.
  select string_agg(k, ', ') into inconnu from jsonb_object_keys(brouillon) k
   where k <> all (communs || case genre when 'competition' then compet else array['coach_ids'] end);
  if inconnu is not null then
    raise exception 'Champ non prévu pour ce type : %.', left(inconnu, 200) using errcode = 'PT422';
  end if;

  if char_length(nom) not between 1 and 160 then
    raise exception 'nom : 1 à 160 caractères.' using errcode = 'PT422';
  end if;
  if char_length(circuit) > 160 then
    raise exception 'tour_name : 160 caractères max.' using errcode = 'PT422';
  end if;
  if coalesce(brouillon ->> 'affiliation', 'independent') not in ('independent', 'federal') then
    raise exception 'affiliation : « independent » ou « federal ».' using errcode = 'PT422';
  end if;

  -- Dates : un jour exact, ou l'année seule (stockée au 31 décembre, cf. 0017).
  begin
    if brouillon ->> 'annee' is not null then
      if brouillon ->> 'date_debut' is not null or brouillon ->> 'date_fin' is not null then
        raise exception 'Donner soit annee, soit date_debut, pas les deux.' using errcode = 'PT422';
      end if;
      debut := make_date((brouillon ->> 'annee')::integer, 12, 31);
      prec  := 'year';
    else
      if coalesce(brouillon ->> 'date_debut', '') !~ '^\d{4}-\d{2}-\d{2}$'
         or coalesce(brouillon ->> 'date_fin', '2000-01-01') !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'Dates attendues au format AAAA-MM-JJ, ou annee seule.' using errcode = 'PT422';
      end if;
      debut := (brouillon ->> 'date_debut')::date;
      fin   := nullif((brouillon ->> 'date_fin')::date, debut);
    end if;
  exception when data_exception then
    raise exception 'Date inexistante ou illisible.' using errcode = 'PT422';
  end;
  if extract(year from debut) not between 2000 and 2100 then
    raise exception 'Année hors limites (2000 à 2100).' using errcode = 'PT422';
  end if;
  if fin < debut or fin > debut + 60 then
    raise exception 'date_fin : après date_debut, et 60 jours au plus.' using errcode = 'PT422';
  end if;

  begin
    park := (brouillon ->> 'park_id')::bigint;
    if jsonb_typeof(brouillon -> 'coach_ids') = 'array' then
      select coalesce(array_agg(v::bigint order by o), '{}') into coachs
        from jsonb_array_elements_text(brouillon -> 'coach_ids') with ordinality as t(v, o);
    elsif jsonb_typeof(brouillon -> 'coach_ids') <> 'null' then
      raise exception 'coach_ids : liste de numéros attendue.' using errcode = 'PT422';
    end if;
  exception when data_exception then
    raise exception 'park_id et coach_ids : numéros attendus.' using errcode = 'PT422';
  end;
  if park is not null and not exists (select 1 from public.parks p where p.id = park) then
    raise exception 'park_id % inconnu : le prendre dans lister_parks.', park using errcode = 'PT422';
  end if;
  if cardinality(coachs) > 20
     or exists (select 1 from unnest(coachs) u where not exists (select 1 from public.coaches c where c.id = u)) then
    raise exception 'coach_ids : numéro inconnu, le prendre dans lister_coachs (20 au plus).' using errcode = 'PT422';
  end if;

  -- Plafond. Le verrou fait passer les appels simultanés un par un : sans lui,
  -- ils se compteraient tous avant d'écrire.
  perform pg_advisory_xact_lock(hashtext('connector_drafts'));
  select count(*) filter (where d.created_at > now() - interval '1 minute'), count(*)
    into minute, jour
    from private.connector_drafts d where d.created_at > now() - interval '1 day';
  if minute >= 10 or jour >= 40 then
    raise exception 'Plafond atteint (10 brouillons par minute, 40 par jour).' using errcode = 'PT429';
  end if;

  if genre = 'competition' then
    insert into public.competitions (
      name, date_start, date_end, date_precision, park_id, affiliation, tour_name, tour_url,
      info_url, entry_url, live_video_url, live_scoring_url, organiser_instagram_url, published
    ) values (
      nom, debut, fin, prec, park, coalesce(brouillon ->> 'affiliation', 'independent'), circuit,
      private.connector_lien(brouillon, 'tour_url'),
      private.connector_lien(brouillon, 'info_url'),
      private.connector_lien(brouillon, 'entry_url'),
      private.connector_lien(brouillon, 'live_video_url'),
      private.connector_lien(brouillon, 'live_scoring_url'),
      private.connector_lien(brouillon, 'organiser_instagram_url'),
      false
    ) returning id into nouveau;
  else
    insert into public.camps (
      name, date_start, date_end, date_precision, park_id,
      info_url, entry_url, organiser_instagram_url, published
    ) values (
      nom, debut, fin, prec, park,
      private.connector_lien(brouillon, 'info_url'),
      private.connector_lien(brouillon, 'entry_url'),
      private.connector_lien(brouillon, 'organiser_instagram_url'),
      false
    ) returning id into nouveau;
    insert into public.camp_coaches (camp_id, coach_id, sort_order)
    select nouveau, u.id, min(u.ord) - 1
      from unnest(coachs) with ordinality as u(id, ord) group by u.id;
  end if;

  insert into private.connector_drafts (kind, listing_id) values (genre, nouveau);
  return jsonb_build_object('type', genre, 'id', nouveau);
end;
$$;
revoke execute on function public.connector_creer_brouillon(jsonb) from public, authenticated;
grant  execute on function public.connector_creer_brouillon(jsonb) to anon;

commit;

-- ── Contrôle ─────────────────────────────────────────────────────────────────
-- Avec la clé publique seule, la réponse doit être un 401 « Clé de connecteur refusée » :
--   curl -i -X POST "$SUPABASE_URL/rest/v1/rpc/connector_creer_brouillon" \
--     -H "apikey: $ANON" -H "Content-Type: application/json" -d '{"brouillon":{}}'
-- Ce que Claude a créé :
--   select * from private.connector_drafts order by id desc;
