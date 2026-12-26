# Connecteur Claude

Permet à Claude (web et mobile) d'appeler WakeRef pendant une conversation. Un seul utilisateur : l'admin.

**État : essai minimal.** Un outil, `lister_parks`, en lecture.

```
Claude ──clé──▶ Edge Function `mcp` ──clé──▶ fonctions SQL `connector_*`
```

La base vérifie la clé et fixe les limites. L'Edge Function ne fait que transmettre, avec la clé publique du site : jamais de `service_role`.

## Installer

1. Appliquer `scripts/migrations/0043-connecteur-claude.sql` dans l'éditeur SQL.
2. Déployer la fonction :
   ```bash
   npx supabase functions deploy mcp --no-verify-jwt --project-ref <ref>
   ```
   Sans `--no-verify-jwt`, Supabase refuse toutes les requêtes (401).
3. Ouvrir dans Claude **Réglages → Connecteurs → Ajouter un connecteur personnalisé** :
   - nom : `WakeRef` ;
   - adresse : `https://<ref>.supabase.co/functions/v1/mcp` ;
   - connexion : **clé API**, envoyée en **Authorization: Bearer**.
4. Lancer `scripts/cle-connecteur.sh` : il donne le SQL à exécuter, puis la clé à coller dans Claude. Si Claude demande la valeur complète de l'en-tête, taper `Bearer ` devant la clé.
5. Demander à Claude : « liste mes parks WakeRef ».

## Couper l'accès

Effet immédiat, dans l'éditeur SQL :

```sql
delete from private.connector_keys;
```

## Changer la clé

Supprimer l'ancienne (ci-dessus), relancer le script, puis retirer et rajouter le connecteur dans Claude : une clé ne s'y modifie pas.

## Règles pour ajouter un outil

- Toute fonction `connector_*` commence par `perform private.require_connector();`. Elle est `security definer` : sans cette ligne, elle est ouverte à tout le monde.
- `revoke execute … from public, authenticated`, puis `grant … to anon`.
- La limite se pose dans le SQL, jamais seulement dans l'Edge Function.
- Aucun outil ne modifie, ne supprime ni ne publie.
