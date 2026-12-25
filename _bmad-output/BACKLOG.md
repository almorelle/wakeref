# Backlog WakeRef

Source de vérité du suivi. Dérivé de la priorisation du brainstorming
(`brainstorming/brainstorming-session-2026-06-13-22-43.md`) — mais c'est **ce
fichier** qui fait foi pour le statut, pas la table du brainstorming.

Ce fichier ne suit que les **chantiers**. La dette technique repérée en revue
(petits correctifs, points laissés ouverts) vit dans
`implementation-artifacts/deferred-work.md` et n'est pas dupliquée ici.

Les `spec-*` citées ont été supprimées une fois livrées (2026-12-25) : les
retrouver dans l'historique Git.

Légende : ✅ clos · 🔨 à faire · 🌅 horizon · 🔧 optionnel · 🚫 hors scope.

## ✅ Clos
- **QW1 — Parité genre par session de quiz** (#25/#27) — `feat: quiz ratio` + flag `performer_gender` sur `videos`.
- **QW3 — Ordre par défaut des vidéos** (#24) — clos côté technique : `videos.sort_order` existe et `figures_full` trie déjà l'agrégat vidéo `order by v.sort_order`. Le reste = curation de contenu (remonter les rideuses via l'admin), pas du dev.
- **Chantier — Seated/handiwake = 3ᵉ discipline + facets localisées** (#26/#34/#30/#32) — `feat: seated as 3rd discipline`.
- **Most-viewed tricks (30 j)** + **home launchpad**.
- **Refonte home** (#23, délégué `bmad-ux`) — clos (2026-06-16). Design dans `planning-artifacts/ux-designs/`.
- **Compo discipline-aware** (#32/#33) — clos (2026-06-19). `GRIDS` indexé par grille (`wakeboard`, `wakeskate`, `seated_mp1` MP1→MP3, `seated_mp5` MP3→MP5), tests déclaratifs ; sélecteur de grille (verrou cross-discipline dès qu'une figure est saisie, switch de niveau intra-seated permis) ; modes d'ajout par grille (+ mode Flat) ; approche regular/fakie au jib seated ; toggle rewind (spin sur kicker) ; **scores normalisés /20** (`score20`) pour comparer les grilles ; `gridKey` persisté (localStorage + `compositions.data`). Slugs de scoring centralisés (`SCORING_SLUGS`) + garde-fou dev. Données figures (famille Ollie + reclassements wakeskate) tracées dans `implementation-artifacts/compo-figures-data.md`. Reste : adapter éventuellement le contenu du jib seated. *(Le moteur a depuis été extrait dans `src/lib/compoGrids.js`, module sans React partagé avec `<RunSaisie>` ; `Compo.jsx` ne porte plus que l'état, la persistance et le partage.)*
- **Chantier — Agenda des compétitions** (lots A/B/C) — clos (2026-09-12). Design figé le 2026-09-06 (`brainstorming/brainstorming-session-2026-09-06-19-13.md`), livré en cinq specs : `spec-competitions-admin` (table `competitions` + RLS/grants + CRUD admin + bouton « annuler »), `spec-competitions-public` (ruban ancré sur aujourd'hui, page détail autonome, absence déclarée en trois états), `spec-competitions-submission` (formulaire public + `competition_submissions` plafonné à 10 insertions/min + alerte e-mail par Edge Function), `spec-tour-page` (`/competitions/circuit/:slug`, circuit dérivé du slug — pas d'entité) et la page fédérale `/competitions/federales`. Préalable : `spec-rename-routes`, qui a libéré les chemins. Reste : la saisie de la saison 2026 — curation, pas du dev.
- **Unification des cartes vidéo** — clos (2026-09-12). `components/VideoCards.jsx` est la carte unique des pages figure et compétition (variants `figure` / `competition`, détection de plateforme dans `lib/videoSource.js`) ; `FigureDetail` ne garde en propre que le lecteur des fichiers hébergés par WakeRef. Commits `f0d6f04` puis `aef3b21`.
- **Page admin stats vues** — clos (2026-09-12). `/admin/vues` (`AdminViews`) : totaux 30 j / 12 mois / depuis le début avec la date de première mesure, courbe mensuelle sur 12 mois (mois en cours signalé comme partiel, mois antérieurs à la première mesure écartés — ils n'ont pas été mesurés, ce ne sont pas des zéros), top 30 j vs top 12 mois, et les figures publiées jamais ouvertes en 12 mois. Quatre RPC dans `scripts/migrations/0022-view-stats.sql`, dont le `never_viewed_figures(days)` qui manquait. L'écran ne touche pas à la collecte : il lit un historique déjà accumulé.
- **Mesure d'audience maison — pages du site** — clos (2026-09-12). `page_views` + sa liste blanche `page_routes` (migration 0023), écriture par `track_page_view` depuis `PublicLayout`, lecture dans `/admin/vues`. Compte des **routes**, pas des URLs. Les fiches de tricks et de compétitions ont chacune leur compteur par id (`figure_views`, et `competition_views` depuis la migration 0024). Les quatre semaines précédant la mise en service (14/08 → 11/09) sont une reprise de l'export Vercel : totaux exacts, découpe quotidienne estimée. Toujours sans identifiant, sans IP et sans cookie : rien à consentir, pas de bannière — la limite étant qu'on mesure des vues et non des visiteurs, et que compter des visiteurs uniques ferait basculer dans le RGPD.
- **`/juge` en direction « papier »** — clos (2026-09-30). Dernier écran resté sur l'ancienne palette après le redesign : `pages/judge/*.module.css` et `components/judge/CableMinimap.jsx` (partagé avec `ParcoursSetup`) passent en encre + magenta. Types de zone = nuances `s1`–`s4` (kicker, jib, air, hors parcours) ; notes et chute gardent leur couleur d'état, la note « mauvais » passant de l'ambre au `--c-danger`. Corrige au passage un texte illisible (`#001` sur aplat d'encre en thème clair) et deux tokens inexistants (`--cat-jib`, `--c-orange`).
- **Durcissement des deux anciennes Edge Functions** — clos (2026-09-30), déployé. `notify-video-submission` aligné sur `notify-competition-submission` : secret partagé `x-wakeref-hook` (même `WAKEREF_HOOK_SECRET`, en-tête ajouté au webhook de `video_submissions`), revalidation du payload, échappement HTML, échec bruyant si une clé manque. `send-contact`, appelée depuis le navigateur, ne peut pas porter de secret : validation de l'e-mail, bornes de longueur (120 / 254 / 5000, reprises en `maxLength` dans `Contact.jsx`), nom sans retour à la ligne, échappement HTML. Reste ouvert : pas de plafond de débit sur `send-contact` (voir `deferred-work.md`).
- **Chantier — Wake camps** — clos (2026-12-25). Agenda `/wake-camps` calqué sur les compétitions, trombinoscope et fiches coach (`/wake-camps/coachs`), fiches `parks` communes aux deux agendas (saisie seulement, pas de page publique), boîte publique `camp_submissions`, compteurs `camp_views` et `coach_views`. Migrations 0027 à 0039.

## 🔨 À développer
- **CF1 — Compo : capturer le run réel sans ralentir la saisie** — non démarré. La compo sert *deux* artefacts : la feuille de score (grille à 20 cases, volontairement grossière — anti-perf) et le run réel (séquence fidèle de ce que le rider a posé). Les saisies actuelles (boutons tout faits, « 180 ou + ») sont optimisées pour le score et écrasent la fidélité. Piste retenue : **fidélité progressive sur un seul objet** — tap par défaut = grossier + scoré tout de suite ; tap(s) en plus = précision optionnelle jamais requise (rotation `fs` → `fs 180` → `360`…) ; le score reste dérivé de la donnée riche (`spin`/`rotation`/`inverted`/`contexts`), donc précision et rapidité ne se gênent jamais. **Point dur = la passe jib** (micro-séquence in→slides→out, pas une figure unique) : garder la structure du formulaire mais la rendre incrémentale (rotations à degrés optionnels, slides choisis dans la liste réelle vs 4 boutons figés). **Garde-fou thèse** : le run fidèle = documentation/partage, jamais un classement ni une feuille officielle (gestion de notes = hors scope, outil de la fédé). Décision de direction à trancher (in-situ vs raffiner en review vs les deux).
- **QW2 — Parcours curatés** (#44/#45/#46) — non démarré. Schéma `collections` + `collection_figures`, page liste + page collection (réutilise les cartes), CRUD admin. Contenu de départ : « Tes premières figures », « Découvrir le wake adulte », « Essentiels sit-wake », « Belles figures propres » (rempli de rideuses, non labellisé).

## 🌅 Horizon
- **Mode juge complet** — capture vocale live (#35), jugement deux phases (#36), feuille de notation numérique (#39). Ambitieux (vocal + UX terrain).

## 🔧 Optionnel
_(vide)_

## 🚫 Hors scope (décidés)
- Gamification perf (#43), moteur pédagogique (#48), gestion de notes (#37), adoption fédé (#41), projet/figure cible perso (#42).
