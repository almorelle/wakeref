-- Migration 0041 — vidéos d'une compétition en une transaction, textes publics bornés.
-- Générée le 2026-12-26. À relire, puis appliquer dans l'éditeur SQL Supabase.
--
-- ⚠️ À appliquer AVANT de déployer le front : `CompetitionForm` appelle la
--    nouvelle fonction. L'ancien front, lui, continue de marcher après.
--
-- Rejouable. Mirroré dans scripts/wakeref_post_restore.sql.
--
-- Si une ligne existante dépasse une borne, tout est annulé et l'erreur nomme la
-- contrainte. Pour trouver la ligne :
--   select id, length(source_url), length(title), length(creator_name),
--          length(creator_url), length(caption), source_url, creator_url
--     from public.video_submissions;
--   select id, length(name), length(email), length(message)
--     from public.takedown_requests;

begin;

-- ── 1. set_competition_videos ────────────────────────────────────────────────
-- Remplace les vidéos d'une compétition en UNE transaction (jumelle de
-- set_camp_coaches, 0035) : un « supprimer puis réinsérer » depuis le navigateur
-- pouvait s'arrêter au milieu et vider la liste. `vids` = [{ url, title }], dans
-- l'ordre d'affichage. `security invoker` : la RLS s'applique.
create or replace function public.set_competition_videos(cid bigint, vids jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Un null passerait pour une liste vide, donc pour « tout supprimer ».
  if jsonb_typeof(vids) is distinct from 'array' then
    raise exception 'vids doit être un tableau' using errcode = '22023';
  end if;
  delete from public.competition_videos where competition_id = cid;
  insert into public.competition_videos (competition_id, url, title, sort_order)
  select cid, t.v->>'url', nullif(btrim(t.v->>'title'), ''), t.ord - 1
    from jsonb_array_elements(vids) with ordinality as t(v, ord);
end;
$$;
revoke execute on function public.set_competition_videos(bigint, jsonb) from public, anon;
grant  execute on function public.set_competition_videos(bigint, jsonb) to authenticated;

-- ── 2. Bornes des deux boîtes publiques qui n'en avaient pas ─────────────────
-- Les `maxLength` des formulaires (SubmitVideo, modale de retrait) reprennent ces
-- valeurs ; ils se contournent en appelant l'API, la base est la seule frontière.
alter table public.video_submissions drop constraint if exists video_submissions_bornes;
alter table public.video_submissions add constraint video_submissions_bornes check (
  char_length(source_url) <= 500 and source_url ~* '^https?://' and
  (creator_url is null or (char_length(creator_url) <= 500 and creator_url ~* '^https?://')) and
  coalesce(char_length(title), 0)        <= 160 and
  coalesce(char_length(creator_name), 0) <= 120 and
  coalesce(char_length(caption), 0)      <= 2000
);

alter table public.takedown_requests drop constraint if exists takedown_requests_bornes;
alter table public.takedown_requests add constraint takedown_requests_bornes check (
  char_length(email) between 3 and 254 and
  coalesce(char_length(name), 0)    <= 120 and
  coalesce(char_length(message), 0) <= 5000
);

commit;

-- Contrôle : doit renvoyer deux lignes, puis `false` et `true`.
--   select conname from pg_constraint where conname like '%\_bornes';
--   select has_function_privilege('anon', 'public.set_competition_videos(bigint, jsonb)', 'execute'),
--          has_function_privilege('authenticated', 'public.set_competition_videos(bigint, jsonb)', 'execute');
