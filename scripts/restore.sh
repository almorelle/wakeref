#!/usr/bin/env bash
# Restaure une sauvegarde WakeRef. Procédure complète : docs/recovery.md
#
#   scripts/restore.sh local <sauvegarde>
#       Charge la sauvegarde dans un Postgres jetable sur cette machine, pour la
#       consulter ou y reprendre des lignes perdues. Ne touche pas à Supabase.
#
#   TARGET_DB_URL=postgresql://… scripts/restore.sh neuf <sauvegarde> [--sans-auth]
#       Restaure dans un projet Supabase NEUF. Refuse une base qui a déjà des
#       tables : par-dessus l'existant, un dump ne récupère rien.
#
# <sauvegarde> : backup_AAAA-MM-JJ.tar.gz, ou .sql.gz (ancien format, `local` seul).
# Seul Docker est requis : psql vient de l'image.
set -euo pipefail

IMAGE=supabase/postgres:17.12.0.012
CONTENEUR=wakeref-restauration
PORT=54329
RACINE=$(cd "$(dirname "$0")/.." && pwd)

stop() { echo "✗ $*" >&2; exit 1; }
usage() { sed -n '2,14s/^# \{0,1\}//p' "$0" >&2; exit 2; }

MODE=${1:-}; SAUVEGARDE=${2:-}; OPTION=${3:-}
case "$MODE" in local|neuf) ;; *) usage ;; esac
[ -n "$SAUVEGARDE" ] || usage
[ -z "$OPTION" ] || { [ "$MODE" = neuf ] && [ "$OPTION" = --sans-auth ]; } || usage
[ -f "$SAUVEGARDE" ] || stop "Fichier introuvable : $SAUVEGARDE"
docker info >/dev/null 2>&1 || stop "Docker n'est pas démarré."

# Contient des données privées le temps du chargement : effacé à la sortie.
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

case "$SAUVEGARDE" in
  *.tar.gz)
    FORMAT=archive
    tar -xzf "$SAUVEGARDE" -C "$TMP" public.sql auth.sql ;;
  *.sql.gz)
    FORMAT=ancien
    [ "$MODE" = local ] || stop "Ancien format : à convertir d'abord (docs/recovery.md, « Anciennes sauvegardes »)."
    gunzip -c "$SAUVEGARDE" > "$TMP/public.sql" ;;
  *) stop "Format inconnu : $SAUVEGARDE" ;;
esac

# ── SQL préparé ──────────────────────────────────────────────────────────────

# Un projet neuf donne tous les droits à anon sur chaque nouvelle table. Le dump
# ne fait qu'ajouter des droits : sans ce retrait préalable, anon garderait ceux
# que la prod lui refuse. Le dump repose ensuite les réglages de la prod.
cat > "$TMP/avant.sql" <<'SQL'
set client_min_messages = warning;
create schema if not exists extensions;
create extension if not exists unaccent schema extensions;
alter default privileges in schema public revoke all on tables    from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
SQL

# Lignes attendues par table, comptées dans le dump lui-même.
awk '/^COPY (public|private)\./ {t=$2; n=0; c=1; next}
     c && /^\\\.$/    {print t, n; c=0; next}
     c                {n++}' "$TMP/public.sql" > "$TMP/attendu.txt"
[ -s "$TMP/attendu.txt" ] || stop "Aucune table du schéma public dans cette sauvegarde."
{
  echo "select t as \"table\", attendu, trouve from ("
  awk 'NR>1 {print "union all"}
       {printf "select '\''%s'\'' t, %d attendu, count(*) trouve from %s\n", $1, $2, $1}' "$TMP/attendu.txt"
  echo ") x where attendu <> trouve;"
} > "$TMP/comptes.sql"

# Toute ligne renvoyée est une anomalie.
cat > "$TMP/droits.sql" <<'SQL'
select 'RLS désactivée : ' || relname from pg_class
 where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity
union all
select 'vue sans security_invoker : ' || relname from pg_class
 where relnamespace = 'public'::regnamespace and relkind = 'v'
   and not coalesce(reloptions && array['security_invoker=true', 'security_invoker=on'], false)
union all
select format('anon peut écrire %s.%s', table_name, column_name) from information_schema.columns
 where table_schema = 'public'
   and table_name in ('compositions', 'video_submissions', 'takedown_requests',
                      'competition_submissions', 'camp_submissions')
   and column_name in ('created_at', 'submitted_at', 'status', 'handled')
   and has_column_privilege('anon', format('public.%I', table_name)::regclass, column_name, 'insert')
union all
select 'anon ne peut pas lire ' || v from unnest(array['figures_full', 'figures_card']) v
 where not has_table_privilege('anon', 'public.' || v, 'select')
union all
-- Migration 0040. Une archive plus ancienne, chargée en local, n'a pas is_admin().
select format('policy ouverte à tout compte connecté : %s « %s »', tablename, policyname) from pg_policies
 where to_regprocedure('private.is_admin()') is not null
   and schemaname in ('public', 'storage')
   and concat(qual, with_check) like '%''authenticated''%';
SQL

# ── Connexion ────────────────────────────────────────────────────────────────
# L'URL passe par l'environnement : en argument, le mot de passe se lirait dans `ps`.
if [ "$MODE" = neuf ]; then
  [ -n "${TARGET_DB_URL:-}" ] || stop "TARGET_DB_URL manquante (Supabase → Connect → Session pooler)."
  export TARGET_DB_URL
  sql() { docker run --rm -i -e TARGET_DB_URL -v "$TMP:/r:ro" --entrypoint sh "$IMAGE" \
            -c 'exec psql "$TARGET_DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"' psql "$@"; }
else
  sql() { docker exec -i -e PGPASSWORD=local "$CONTENEUR" \
            psql -h 127.0.0.1 -U postgres -X -q -v ON_ERROR_STOP=1 "$@"; }
fi

verifier() {
  local ecarts anomalies
  ecarts=$(sql -f /r/comptes.sql -A -t)
  [ -z "$ecarts" ] || stop "Lignes manquantes (table|attendu|trouvé) :
$ecarts"
  echo "✓ $(awk '{n+=$2} END {print NR " tables, " n " lignes"}' "$TMP/attendu.txt"), conformes à la sauvegarde"
  if [ "$FORMAT" = ancien ]; then
    echo "! Ancien format : les droits ne sont pas dans la sauvegarde (docs/recovery.md)."
    return
  fi
  anomalies=$(sql -f /r/droits.sql -A -t)
  [ -z "$anomalies" ] || stop "Droits incorrects, ne pas mettre en ligne :
$anomalies"
  echo "✓ droits, RLS et vues"
}

# ── local ────────────────────────────────────────────────────────────────────
if [ "$MODE" = local ]; then
  if docker container inspect "$CONTENEUR" >/dev/null 2>&1; then
    stop "Une restauration locale existe déjà. La supprimer : docker rm -f $CONTENEUR"
  fi
  docker run -d --name "$CONTENEUR" -e POSTGRES_PASSWORD=local \
    -p "127.0.0.1:$PORT:5432" "$IMAGE" >/dev/null
  echo "… démarrage de Postgres"
  essais=0
  # En TCP : pendant son initialisation, le serveur n'écoute que sur le socket.
  until docker exec "$CONTENEUR" pg_isready -q -h 127.0.0.1 -U postgres; do
    essais=$((essais + 1))
    [ "$essais" -lt 60 ] || stop "Postgres ne démarre pas : docker logs $CONTENEUR"
    sleep 1
  done
  docker exec "$CONTENEUR" mkdir /r
  docker cp -q "$TMP/." "$CONTENEUR:/r"
  docker exec "$CONTENEUR" chmod -R a+rX /r

  if [ "$FORMAT" = archive ]; then
    sql --single-transaction -f /r/avant.sql -f /r/public.sql >/dev/null
  else
    # Dump complet : les erreurs sur les schémas de Supabase sont attendues, le
    # décompte des lignes fait foi. Les tables Storage sont factices : l'image ne
    # les a pas et wakeref_post_restore.sql en a besoin.
    docker exec -i -e PGPASSWORD=local "$CONTENEUR" \
      psql -h 127.0.0.1 -U supabase_admin -d postgres -X -q -v ON_ERROR_STOP=1 <<'SQL'
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.buckets owner to postgres;
alter table storage.objects owner to postgres;
SQL
    sql -c 'create extension if not exists unaccent schema extensions'
    sql -v ON_ERROR_STOP=0 -f /r/public.sql >/dev/null 2>&1 || true
  fi
  verifier
  # Le dump contient des données privées : inutile de le laisser dans le conteneur.
  docker exec "$CONTENEUR" rm -rf /r
  cat <<FIN

Base chargée. L'ouvrir :
  docker exec -it $CONTENEUR psql -U postgres
  ou postgresql://postgres:local@127.0.0.1:$PORT/postgres
La supprimer ensuite :
  docker rm -f $CONTENEUR
FIN
  exit 0
fi

# ── neuf ─────────────────────────────────────────────────────────────────────
TABLES=$(sql -A -t -c "select count(*) from pg_tables where schemaname = 'public'") \
  || stop "Connexion impossible (l'URL directe est en IPv6 : prendre le Session pooler)."
[ "$TABLES" = 0 ] || stop "La cible a déjà $TABLES tables : ce n'est pas un projet neuf. Rien n'a été modifié."

# Section Storage de post_restore, reprise telle quelle : une seule définition.
awk '/^-- 7\. STORAGE BUCKET/ {c=1} /^-- 8\. GRANTS/ {c=0} c' \
  "$RACINE/scripts/wakeref_post_restore.sql" > "$TMP/storage.sql"
[ "$(grep -c '^create policy' "$TMP/storage.sql")" = 3 ] \
  || stop "Section Storage introuvable ou modifiée dans wakeref_post_restore.sql."

set -- --single-transaction -f /r/avant.sql -f /r/public.sql
[ "$OPTION" = --sans-auth ] || set -- "$@" -f /r/auth.sql
# Archive antérieure à la migration 0040 : ses policies donnent l'écriture à tout
# compte connecté, et la section Storage appelle is_admin(). La migration passe
# donc ici, après les comptes (elle inscrit l'admin), dans la même transaction.
if ! grep -q '^CREATE TABLE private\.admins ' "$TMP/public.sql"; then
  sed -E '/^(begin|commit);$/d' "$RACINE/scripts/migrations/0040-is-admin.sql" > "$TMP/is-admin.sql"
  set -- "$@" -f /r/is-admin.sql
fi
set -- "$@" -f /r/storage.sql
echo "… chargement"
sql "$@" >/dev/null || stop "Échec : tout a été annulé, la cible est restée vide."
verifier
ADMINS=$(sql -A -t -c "select count(*) from private.admins a join auth.users u on u.id = a.user_id")
[ "$ADMINS" != 0 ] || echo "! Aucun compte admin : docs/recovery.md, « Inscrire l'admin »."
echo
echo "Base restaurée. Le reste se fait à la main : docs/recovery.md, « Finir la remise en service »."
