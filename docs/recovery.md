# Sauvegarde et restauration — WakeRef

> Seule procédure à suivre. Il faut Docker ; `psql` n'a pas besoin d'être installé.
> Les commandes se lancent depuis la racine du repo.

**Ne jamais charger un dump par-dessus la base de production.** Les tables existent déjà : `psql` enchaîne les erreurs, ne récupère rien, et sort quand même avec le code 0.

| Situation | Aller à |
|---|---|
| Des lignes supprimées ou abîmées, le reste va bien | [Reprendre des lignes](#reprendre-des-lignes) |
| Le projet Supabase est perdu ou inutilisable | [Repartir sur un projet neuf](#repartir-sur-un-projet-neuf) |
| La sauvegarde finit en `.sql.gz` | [Anciennes sauvegardes](#anciennes-sauvegardes) |

## Ce qui est sauvegardé

`.github/workflows/backup.yml`, chaque jour (prévu à 03:00 UTC, souvent quelques heures plus tard) et à la demande : `gh workflow run backup.yml`.

Fichier `backup_AAAA-MM-JJ.tar.gz`, dans le bucket privé `backups` :

- `public.sql` : tout le schéma `public`, données, policies **et droits** ;
- `auth.sql` : le compte admin (`auth.users`, `auth.identities`).

Conservation : 30 jours, au moins les 14 dernières, et la première de chaque mois sans limite.

**Pas dans la sauvegarde :**

- **les fichiers Storage** : vidéos, affiches, logos, photos de coachs, miniatures. `scripts/download-videos.mjs` n'exporte que les vidéos de figures, sous un autre nom ;
- les Edge Functions (code dans le repo) et leurs secrets ;
- les webhooks, retirés exprès : ils portent `WAKEREF_HOOK_SECRET` en clair ;
- les réglages du dashboard (Auth, clés API) ;
- ce qui vit dans le navigateur : heats des juges, corpus vocal.

⚠️ Le bucket `backups` est dans le projet qu'il sauvegarde. Si le projet disparaît, seules les copies faites ailleurs restent. Les sauvegardes contiennent des données privées : ne pas les mettre dans le repo, qui est public.

## Récupérer une sauvegarde

Supabase → **Storage → backups** → télécharger le fichier. Si le projet est perdu, prendre la copie externe.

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

## Repartir sur un projet neuf

**1. Créer le projet** Supabase, en Postgres 17, région UE. Ne rien exécuter dedans.

**2. Restaurer.** URL : **Connect → Session pooler** (la connexion directe est en IPv6).

```bash
read -rs TARGET_DB_URL && export TARGET_DB_URL
scripts/restore.sh neuf ~/Downloads/backup_AAAA-MM-JJ.tar.gz
unset TARGET_DB_URL
```

Le script refuse une base qui a déjà des tables et charge tout en une transaction : en cas d'erreur, la cible reste vide. Il recrée aussi les buckets, puis vérifie le nombre de lignes, la RLS, les vues et les droits d'`anon`. Ne pas mettre en ligne s'il signale un écart.

Si l'échec vient de `auth.sql`, relancer avec `--sans-auth` et créer le compte admin à la main (**Authentication → Users**).

Ne pas lancer `wakeref_post_restore.sql` ensuite : l'archive contient déjà tout.

### Finir la remise en service

- [ ] **Fermer les inscriptions** : Authentication → Sign In / Providers → désactiver « Allow new users to sign up ». À faire en premier : tout compte connecté a les droits d'écriture de l'admin. Vérifier que cette commande affiche `true` :
  ```bash
  curl -s "https://<ref>.supabase.co/auth/v1/settings?apikey=<clé anon>" | grep -o '"disable_signup":[a-z]*'
  ```
- [ ] Se connecter à `/admin/login`.
- [ ] **Fichiers Storage** : les redéposer dans `videos` **aux mêmes chemins** (ceux de `poster_path`, `logo_path`, `photo_path`, `file_path`, `video_path`).
- [ ] **Edge Functions et secrets** :
  ```bash
  for f in send-contact notify-video-submission notify-competition-submission notify-camp-submission; do
    npx supabase functions deploy "$f" --project-ref <ref>
  done
  npx supabase secrets set RESEND_API_KEY=… NOTIFY_EMAIL=… WAKEREF_HOOK_SECRET=<nouveau> --project-ref <ref>
  ```
- [ ] **Webhooks** (Database → Webhooks, INSERT, Edge Function), chacun avec l'en-tête `x-wakeref-hook: <WAKEREF_HOOK_SECRET>` :
  - `video_submissions` → `notify-video-submission`
  - `competition_submissions` → `notify-competition-submission`
  - `camp_submissions` → `notify-camp-submission`
- [ ] **Vercel** : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, puis redéployer. Mettre à jour `.env.local`.
- [ ] **GitHub** : secrets `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, puis `gh workflow run backup.yml` et vérifier qu'il passe.
- [ ] Contrôler le site : catalogue, une figure avec vidéo, agendas, envoi d'une proposition (e-mail reçu).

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
docker exec $C pg_dump -U postgres --no-owner --schema=public postgres \
  | sed -E -e '/^CREATE SCHEMA public;$/d' \
           -e '/^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin /d' \
           -e '/EXECUTE FUNCTION supabase_functions\.http_request\(/d' > public.sql
: > auth.sql
tar -czf converti.tar.gz public.sql auth.sql && rm public.sql auth.sql
docker rm -f $C
```

Puis `scripts/restore.sh neuf converti.tar.gz --sans-auth`. Avec ces dumps, `post_restore` échoue tant que les migrations manquantes ne sont pas passées.

## S'exercer

Une fois par trimestre, et après tout changement du workflow : `scripts/restore.sh local` sur la dernière sauvegarde. Il compare le nombre de lignes et contrôle les droits. GitHub suspend aussi les tâches planifiées d'un repo public après 60 jours sans activité : vérifier avec `gh run list --workflow backup.yml -L 3`.
