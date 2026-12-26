# Sauvegarde et restauration — WakeRef

> Seule procédure à suivre. Il faut Docker ; `psql` n'a pas besoin d'être installé.
> Les commandes se lancent depuis la racine du repo. Dans zsh, lancer d'abord
> `setopt interactivecomments`, sinon les `#` des exemples sont lus comme des arguments.

**Ne jamais charger un dump par-dessus la base de production.** Les tables existent déjà : `psql` enchaîne les erreurs, ne récupère rien, et sort quand même avec le code 0.

| Situation | Aller à |
|---|---|
| Des lignes supprimées ou abîmées, le reste va bien | [Reprendre des lignes](#reprendre-des-lignes) |
| Le projet Supabase est perdu ou inutilisable | [Repartir sur un projet neuf](#repartir-sur-un-projet-neuf) |
| Des fichiers Storage effacés ou écrasés | [Reprendre des fichiers](#reprendre-des-fichiers) |
| La sauvegarde finit en `.sql.gz` | [Anciennes sauvegardes](#anciennes-sauvegardes) |

## Ce qui est sauvegardé

`.github/workflows/backup.yml`, chaque jour (prévu à 03:00 UTC, souvent quelques heures plus tard) et à la demande : `gh workflow run backup.yml`.

Tout va dans un bucket Google Cloud Storage privé, à Paris. Rien n'est gardé dans Supabase, qui disparaîtrait avec le projet à sauver.

**La base**, dans `gs://<bucket>/backups/backup_AAAA-MM-JJ.tar.gz`, effacée au bout d'un an :

- `public.sql` : les schémas `public` et `private` (la liste des admins), données, policies **et droits** ;
- `auth.sql` : le compte admin (`auth.users`, `auth.identities`).

**Les fichiers** du bucket Supabase `videos` (vidéos, affiches, logos, photos, miniatures), dans `gs://<bucket>/videos/…`, aux mêmes chemins. Seuls les fichiers nouveaux ou de taille différente sont transférés, et un fichier effacé sur Supabase **reste** dans la copie.

L'ancienne version d'un fichier remplacé est gardée 90 jours. Mise en place : [Installer la sauvegarde](#installer-la-sauvegarde).

⚠️ Si le job échoue, il n'y a **plus aucun nouveau dump** : ne pas ignorer l'e-mail d'échec de GitHub.

**Pas dans la sauvegarde :**

- les Edge Functions (code dans le repo) et leurs secrets ;
- les webhooks, retirés exprès : ils portent `WAKEREF_HOOK_SECRET` en clair ;
- les réglages du dashboard (Auth, clés API) ;
- ce qui vit dans le navigateur : heats des juges, corpus vocal.

Les sauvegardes contiennent des données privées : ne pas les mettre dans le repo, qui est public.

**Vidéo retirée à la demande de son auteur :** la supprimer aussi de la copie, anciennes versions comprises. Google la garde encore 7 jours (*soft delete*), puis l'efface.

```bash
gcloud storage rm --all-versions "gs://<bucket>/videos/<chemin>"
```

## Récupérer une sauvegarde

```bash
gcloud storage ls "gs://<bucket>/backups/"
gcloud storage cp "gs://<bucket>/backups/backup_AAAA-MM-JJ.tar.gz" ~/Downloads/
```

## Reprendre des lignes

Exemple : les figures 12 et 15 ont été supprimées.

**1. Charger la sauvegarde en local.** Rien ne touche Supabase.

```bash
scripts/restore.sh local ~/Downloads/backup_AAAA-MM-JJ.tar.gz
docker exec -it wakeref-restauration psql -U postgres    # pour regarder
```

**2. Exporter les lignes perdues.** Une suppression emporte parfois des lignes liées : pour une figure, voir aussi `videos`, `prerequisites` et `figure_views`.

```bash
docker exec wakeref-restauration psql -U postgres \
  -c "copy (select * from figures where id in (12, 15)) to stdout" > figures.tsv
```

**3. Les remettre en production**, la table parente d'abord. URL : Supabase → **Connect → Session pooler**.

```bash
read -rs PROD_DB_URL && export PROD_DB_URL    # coller l'URL, puis Entrée
prod() { docker run --rm -i -e PROD_DB_URL --entrypoint sh supabase/postgres:17.12.0.012 \
  -c 'exec psql "$PROD_DB_URL" -X -v ON_ERROR_STOP=1 "$@"' psql "$@"; }

prod -c "copy public.figures from stdin" < figures.tsv
```

`copy` est tout ou rien : si une ligne existe déjà, rien n'est écrit. Il suppose les mêmes colonnes des deux côtés ; si une migration est passée depuis, les nommer dans les deux commandes.

**Lignes modifiées à tort :** elles existent encore, donc `copy` les refuse. Lire l'ancienne valeur en local (étape 1), puis la corriger dans l'admin.

**4. Nettoyer.**

```bash
docker rm -f wakeref-restauration && rm figures.tsv && unset PROD_DB_URL
```

## Reprendre des fichiers

**Un seul fichier :** le télécharger, puis le redéposer au même chemin dans Supabase → **Storage → videos**.

```bash
gcloud storage cp "gs://<bucket>/videos/<chemin>" .
```

S'il a été écrasé, `gcloud storage ls --all-versions "gs://<bucket>/videos/<chemin>"` donne les anciennes versions ; copier celle voulue avec son suffixe `#…`.

**Tous les fichiers**, vers un projet neuf ou vidé. Il faut `rclone` (`brew install rclone`) et une paire de clés S3 du projet cible (**Storage → Configuration → S3**, qui affiche aussi la région).

```bash
export RCLONE_CONFIG_GCS_TYPE="google cloud storage" RCLONE_CONFIG_GCS_BUCKET_POLICY_ONLY=true
export RCLONE_CONFIG_GCS_ACCESS_TOKEN="$(gcloud auth print-access-token)"
export RCLONE_CONFIG_SUPABASE_TYPE=s3 RCLONE_CONFIG_SUPABASE_PROVIDER=Other
export RCLONE_CONFIG_SUPABASE_ENDPOINT="https://<ref>.supabase.co/storage/v1/s3"
export RCLONE_CONFIG_SUPABASE_REGION="<région>"
read -rs RCLONE_CONFIG_SUPABASE_ACCESS_KEY_ID && export RCLONE_CONFIG_SUPABASE_ACCESS_KEY_ID
read -rs RCLONE_CONFIG_SUPABASE_SECRET_ACCESS_KEY && export RCLONE_CONFIG_SUPABASE_SECRET_ACCESS_KEY

rclone copy "gcs:<bucket>/videos" supabase:videos --size-only --progress
rclone check "gcs:<bucket>/videos" supabase:videos --size-only --one-way
```

La copie contient aussi les fichiers supprimés volontairement au fil du temps : ils reviennent avec le reste, sans être affichés sur le site. Fermer le terminal ensuite, il garde les clés en mémoire.

## Repartir sur un projet neuf

**1. Créer le projet** Supabase, en Postgres 17, région UE. Ne rien exécuter dedans.

**2. Restaurer.** URL : **Connect → Session pooler** (la connexion directe est en IPv6).

```bash
read -rs TARGET_DB_URL && export TARGET_DB_URL
scripts/restore.sh neuf ~/Downloads/backup_AAAA-MM-JJ.tar.gz
unset TARGET_DB_URL
```

Le script refuse une base qui a déjà des tables et charge tout en une transaction : en cas d'erreur, la cible reste vide. Il recrée aussi le bucket `videos`, puis vérifie le nombre de lignes, la RLS, les vues et les droits d'`anon`. Ne pas mettre en ligne s'il signale un écart.

Si l'échec vient de `auth.sql`, relancer avec `--sans-auth` et créer le compte admin à la main (**Authentication → Users**), puis [l'inscrire](#inscrire-ladmin).

Ne pas lancer `wakeref_post_restore.sql` ensuite : l'archive contient déjà tout.

### Finir la remise en service

- [ ] **Fermer les inscriptions** : Authentication → Sign In / Providers → désactiver « Allow new users to sign up ». Personne d'autre que l'admin n'a besoin d'un compte. Vérifier que cette commande affiche `true` :
  ```bash
  curl -s "https://<ref>.supabase.co/auth/v1/settings?apikey=<clé anon>" | grep -o '"disable_signup":[a-z]*'
  ```
- [ ] Se connecter à `/admin/login` et enregistrer une fiche. Si l'écriture est refusée : [Inscrire l'admin](#inscrire-ladmin).
- [ ] **Fichiers Storage** : les recopier dans `videos`, voir [Reprendre des fichiers](#reprendre-des-fichiers).
- [ ] **Edge Functions et secrets** :
  ```bash
  for f in send-contact notify-video-submission notify-competition-submission notify-camp-submission mcp; do
    npx supabase functions deploy "$f" --no-verify-jwt --project-ref <ref>
  done
  npx supabase secrets set RESEND_API_KEY=… NOTIFY_EMAIL=… WAKEREF_HOOK_SECRET=<nouveau> --project-ref <ref>
  ```
- [ ] **Webhooks** (Database → Webhooks, INSERT, Edge Function), chacun avec l'en-tête `x-wakeref-hook: <WAKEREF_HOOK_SECRET>` :
  - `video_submissions` → `notify-video-submission`
  - `competition_submissions` → `notify-competition-submission`
  - `camp_submissions` → `notify-camp-submission`
- [ ] **Vercel** : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, puis redéployer. Mettre à jour `.env.local`, et remplacer l'hôte Supabase dans la CSP de `vercel.json` (`node scripts/test-csp.mjs` vérifie).
- [ ] **GitHub** : secrets `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY` et variable `SUPABASE_S3_REGION`, puis `gh workflow run backup.yml` et vérifier qu'il passe.
- [ ] Contrôler le site : catalogue, une figure avec vidéo, agendas, envoi d'une proposition (e-mail reçu).

### Inscrire l'admin

Être connecté ne suffit pas : le compte doit figurer dans `private.admins`. La sauvegarde contient cette ligne ; elle ne manque, ou ne pointe vers un ancien identifiant, que si le compte a été créé à la main. Dans l'éditeur SQL :

```sql
delete from private.admins;
insert into private.admins (user_id) select id from auth.users where email = '<e-mail admin>';
select count(*) from private.admins;  -- doit afficher 1
```

## Anciennes sauvegardes

Les `.sql.gz` (avant le changement de format du 2026-12-25) sont des dumps complets, sans les droits. `restore.sh local` les lit directement, ce qui suffit pour reprendre des lignes. Pour un projet neuf, les convertir :

```bash
scripts/restore.sh local backup_AAAA-MM-JJ.sql.gz
C=wakeref-restauration

# 1. Seulement si des migrations sont postérieures au dump : les rejouer dans l'ordre.
#    docker exec -i $C psql -U postgres -v ON_ERROR_STOP=1 < scripts/migrations/NNNN-….sql

# 2. Reposer les droits.
docker exec -i $C psql -U postgres -q -v ON_ERROR_STOP=1 < scripts/wakeref_post_restore.sql

# 3. Refaire une archive au format actuel, sans le compte admin.
docker exec $C pg_dump -U postgres --no-owner --schema=public --schema=private postgres \
  | sed -E -e '/^CREATE SCHEMA public;$/d' \
           -e '/^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin /d' \
           -e '/EXECUTE FUNCTION supabase_functions\.http_request\(/d' > public.sql
: > auth.sql
tar -czf converti.tar.gz public.sql auth.sql && rm public.sql auth.sql
docker rm -f $C
```

Puis `scripts/restore.sh neuf converti.tar.gz --sans-auth`, et [inscrire l'admin](#inscrire-ladmin). Avec ces dumps, `post_restore` échoue tant que les migrations manquantes ne sont pas passées.

## Installer la sauvegarde

À faire une fois. Aucune clé Google n'est créée : GitHub prouve son identité à Google à chaque exécution, et seule la branche `main` de ce repo est acceptée. Prérequis : `gcloud auth login`, et la facturation active sur le projet GCP.

**1. Variables.** Le nom du bucket doit être unique au monde.

```bash
export PROJECT_ID="<projet-gcp>"
export BUCKET="<nom-du-bucket>"
export REPO_ID="$(gh api repos/{owner}/{repo} -q .id)"
export SA="wakeref-backup@${PROJECT_ID}.iam.gserviceaccount.com"
export NUM="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
gcloud services enable storage.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project="$PROJECT_ID"
```

**2. Bucket** privé, à Paris, versionné. Ne pas réutiliser un bucket existant : les règles d'effacement s'appliqueraient à son contenu.

```bash
cat > /tmp/wakeref-lifecycle.json <<'JSON'
{"rule": [
  {"action": {"type": "Delete"}, "condition": {"daysSinceNoncurrentTime": 90}},
  {"action": {"type": "Delete"}, "condition": {"age": 365, "isLive": true, "matchesPrefix": ["backups/"]}}
]}
JSON
gcloud storage buckets create "gs://$BUCKET" --project="$PROJECT_ID" --location=europe-west9 \
  --default-storage-class=STANDARD --uniform-bucket-level-access --public-access-prevention
gcloud storage buckets update "gs://$BUCKET" --versioning
gcloud storage buckets update "gs://$BUCKET" --lifecycle-file=/tmp/wakeref-lifecycle.json
```

**3. Compte de service**, limité à ce bucket.

```bash
gcloud iam service-accounts create wakeref-backup --project="$PROJECT_ID" --display-name="WakeRef backup"
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" \
  --member="serviceAccount:$SA" --role=roles/storage.objectUser
```

Si la deuxième commande répond que le compte n'existe pas, attendre une minute et la relancer.

**4. Lien avec GitHub.**

```bash
gcloud iam workload-identity-pools create wakeref-github --project="$PROJECT_ID" --location=global
gcloud iam workload-identity-pools providers create-oidc wakeref --project="$PROJECT_ID" --location=global \
  --workload-identity-pool=wakeref-github --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id" \
  --attribute-condition="assertion.repository_id == '${REPO_ID}' && assertion.ref == 'refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding "$SA" --project="$PROJECT_ID" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${NUM}/locations/global/workloadIdentityPools/wakeref-github/attribute.repository_id/${REPO_ID}"
```

**5. Clés Supabase et réglages GitHub.** Supabase → **Storage → Configuration → S3** : activer le protocole, créer une paire de clés, noter la région. Ces clés donnent accès à tout le stockage ; `gh secret set` les demande sans les afficher.

```bash
gh secret set SUPABASE_S3_ACCESS_KEY_ID
gh secret set SUPABASE_S3_SECRET_ACCESS_KEY
gh variable set SUPABASE_S3_REGION --body "<région>"
gh variable set GCP_SERVICE_ACCOUNT --body "$SA"
gh variable set GCP_WIF_PROVIDER --body "projects/${NUM}/locations/global/workloadIdentityPools/wakeref-github/providers/wakeref"
gh variable set GCS_BUCKET --body "$BUCKET"
```

**6. Vérifier**, une fois le workflow poussé sur `main`. Google peut mettre 5 minutes à prendre en compte l'étape 4.

```bash
gh workflow run backup.yml
gh run watch
gcloud storage du --summarize "gs://$BUCKET"
```

## S'exercer

Une fois par trimestre, et après tout changement du workflow : `scripts/restore.sh local` sur la dernière sauvegarde. Il compare le nombre de lignes et contrôle les droits. GitHub suspend aussi les tâches planifiées d'un repo public après 60 jours sans activité : vérifier avec `gh run list --workflow backup.yml -L 3`.
