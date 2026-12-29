// Routes et colonnes des camps de wakeboard. Module React-free.
//
// La mise en forme des dates, l'état temporel, le tri et l'id-slug viennent de
// `competitionDates.js` : la logique est la même, seul le contenu diffère. Ce
// module ne porte que ce qui est propre aux camps.
import { slugify } from './competitionDates.js'
import { PARK_COLS } from './parks.js'

export const CAMPS_PATH = '/wake-camps'
// Camps que l'admin range hors du calendrier principal (`camps.international`,
// 0046) : un choix éditorial au cas par cas, pas une règle de lieu ni de nationalité.
export const CAMPS_INTL_PATH = '/wake-camps/international'
export const CAMPS_PROPOSE_PATH = '/wake-camps/proposer'

// Id en tête, slug décoratif : même règle que les compétitions (seul l'id est lu).
export const campPath = (camp) => {
  if (camp?.id == null) return CAMPS_PATH
  const slug = slugify(camp.name)
  return `${CAMPS_PATH}/${camp.id}${slug ? `-${slug}` : ''}`
}

// Colonnes explicites, jamais `*` côté public : une colonne ajoutée à la table
// ne doit pas atteindre le navigateur sans décision.
export const CAMP_LIST_COLS =
  'id, name, date_start, date_end, date_precision, cancelled, logo_path, ' + PARK_COLS

export const CAMP_DETAIL_COLS = `id, name, date_start, date_end, date_precision,
  cancelled, international, info_url, entry_url, organiser_instagram_url, poster_path, ${PARK_COLS},
  camp_coaches(sort_order, coaches(id, name, instagram_url, photo_path))`

// L'année de rattachement d'un camp : celle de la FIN, comme dans le fil (où
// elle décide du millésime). Sert au bloc « Autres camps {année} » de la fiche.
export const campYear = (camp) => String(camp?.date_end || camp?.date_start || '').slice(0, 4)
