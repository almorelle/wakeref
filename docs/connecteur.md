# Connecteur Claude

Permet à Claude (web et mobile) d'appeler WakeRef pendant une conversation. Un seul utilisateur : l'admin.

| Outil | Effet |
|---|---|
| `lister_parks`, `lister_coachs` | Numéro, nom et lien de chaque fiche |
| `creer_fiche` | Crée un park ou un coach manquant (nom et lien). Refuse un doublon et donne le numéro existant |
| `creer_brouillon` | Crée une compétition ou un camp **non publié** |

Plafond commun aux créations : 10 par minute, 40 par jour. Un park ou un coach créé n'apparaît sur le site qu'une fois lié à un événement publié.

La façon de lire une affiche et l'accord à demander avant de créer sont dans le skill : `docs/skill-connecteur/wakeref-evenement/SKILL.md`.

```
Claude ──clé──▶ Edge Function `mcp` ──clé──▶ fonctions SQL `connector_*`
```

La base vérifie la clé et fixe les limites. L'Edge Function ne fait que transmettre, avec la clé publique du site : jamais de `service_role`.

## Installer

1. Appliquer `scripts/migrations/0043-connecteur-claude.sql`, `0044-connecteur-brouillons.sql`, `0045-connecteur-parks-coachs.sql`, puis `0046-camps-international.sql`, dans l'éditeur SQL.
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
5. Dans les permissions du connecteur, régler `creer_fiche` et `creer_brouillon` sur **Toujours demander** (ou « Demander une approbation »).
6. Importer le skill dans les réglages de Claude, en zip :
   ```bash
   cd docs/skill-connecteur && zip -r ~/Downloads/wakeref-evenement.zip wakeref-evenement
   ```
7. Demander à Claude : « liste mes parks WakeRef ».

Après un changement d'outil : redéployer la fonction, puis actualiser le connecteur dans Claude. Après un changement du skill : le réimporter.

## Voir ce que Claude a créé

```sql
select * from private.connector_drafts order by id desc;
```

Une fiche supprimée dans l'admin y reste : cette table sert aussi à compter pour le plafond.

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
