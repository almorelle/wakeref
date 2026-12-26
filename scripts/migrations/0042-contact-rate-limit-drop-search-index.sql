-- Migration 0042 — plafond du formulaire de contact, index de recherche inutile.
-- Générée le 2026-12-26. À relire, puis appliquer dans l'éditeur SQL Supabase.
--
-- ⚠️ À appliquer AVANT de redéployer l'Edge Function `send-contact`, qui appelle
--    la nouvelle fonction : dans l'autre ordre, tout message est refusé (500).
--
-- Rejouable. Mirroré dans scripts/wakeref_post_restore.sql.

begin;

-- ── 1. Plafond du formulaire de contact ──────────────────────────────────────
-- Les messages partent par courriel et ne sont JAMAIS stockés (politique de
-- confidentialité). On ne retient que l'heure des envois : ni nom, ni adresse, ni
-- contenu, et chaque ligne est effacée au bout d'un jour.
create table if not exists private.contact_sends (
  sent_at timestamptz not null default now()
);
-- Ni policy ni grant : on n'y touche que par la fonction ci-dessous.
alter table private.contact_sends enable row level security;
revoke all on private.contact_sends from public, anon, authenticated;

-- Réserve un envoi : true = envoyer, false = plafond atteint (5 par minute, 30 par
-- jour, GLOBAL). Plus bas que les boîtes de propositions : Resend a un quota
-- quotidien, partagé avec leurs alertes.
create or replace function public.claim_contact_send()
returns boolean
language plpgsql security definer
set search_path = '' as $$
declare
  last_minute integer;
  last_day    integer;
begin
  -- Un appel à la fois : sinon une rafale simultanée compterait toute avant
  -- d'écrire, et passerait entière.
  perform pg_advisory_xact_lock(hashtext('claim_contact_send'));
  delete from private.contact_sends where sent_at <= now() - interval '1 day';
  select count(*) filter (where sent_at > now() - interval '1 minute'), count(*)
    into last_minute, last_day
  from private.contact_sends;
  if last_minute >= 5 or last_day >= 30 then
    return false;
  end if;
  insert into private.contact_sends default values;
  return true;
end;
$$;
-- L'Edge Function seule (clé secrète) : ouverte à anon, elle permettrait d'épuiser
-- le plafond sans même envoyer de message.
revoke execute on function public.claim_contact_send() from public, anon, authenticated;
grant  execute on function public.claim_contact_send() to service_role;
-- Sur cette base, service_role n'avait pas accès au schéma : l'appel échouait en
-- « permission denied for schema public ».
grant  usage   on schema public to service_role;

-- ── 2. Index de recherche ────────────────────────────────────────────────────
-- `search_figures` cherche aussi dans les alias : son expression n'est plus celle
-- de l'index, qui ne peut donc pas servir. Il coûtait à chaque écriture de figure.
drop index if exists public.figures_search_idx;

commit;

-- Contrôle : doit renvoyer false, false, true, puis null.
--   select has_function_privilege('anon',          'public.claim_contact_send()', 'execute'),
--          has_function_privilege('authenticated', 'public.claim_contact_send()', 'execute'),
--          has_function_privilege('service_role',  'public.claim_contact_send()', 'execute'),
--          to_regclass('public.figures_search_idx');
