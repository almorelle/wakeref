// Parks : fiches communes aux camps et aux compétitions (migration 0038). Elles
// ne servent qu'à la saisie — ni page publique, ni liste (choix du propriétaire).

import { slugify } from './competitionDates.js'

// « Vanduo Marse » au park Vanduo Marse : l'écrire deux fois n'apprend rien. Comparé
// sans accents, espaces ni tirets : « Hipnotics Spring Camp » contient « Hip-Notics ».
const lettres = (s) => slugify(s).replace(/-/g, '')
export const nameHasPark = (event) => {
  const park = lettres(event.wakepark)
  return park.length > 2 && lettres(event.name).includes(park)
}

// À ajouter au select d'un événement : la fiche du park y est ramenée À PLAT,
// sous les noms que les pages publiques lisent. `null` partout sans park.
export const PARK_COLS = '...parks(wakepark:name, wakepark_url:url, park_logo_path:logo_path)'

// Mêmes règles que les CHECK de la table, pour un message lisible.
export function parkRefus({ name, url }) {
  if (!name) return 'Donne un nom au park'
  if (name.length > 160) return 'Nom de park trop long (160 max)'
  if (url && (url.length > 500 || !/^https?:\/\//i.test(url))) {
    return 'Lien du park invalide (doit commencer par https://)'
  }
  return null
}

// 23505 = index unique `parks_url_key`.
export const parkErreur = (error) => (error.code === '23505'
  ? 'Un park existe déjà avec ce lien.'
  : error.message)
