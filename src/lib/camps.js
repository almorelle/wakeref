// Routes et colonnes des camps de wakeboard. Module React-free.
//
// La mise en forme des dates, l'état temporel, le tri et l'id-slug viennent de
// `competitionDates.js` : la logique est la même, seul le contenu diffère. Ce
// module ne porte que ce qui est propre aux camps.
import { slugify, todayISO } from './competitionDates.js'

export const CAMPS_PATH = '/camps'
export const CAMPS_PROPOSE_PATH = '/camps/proposer'

// Une saison (= une année). `/camps/saison/2027` plutôt que `/camps/2027` :
// `/camps/:idSlug` lit un id, et « 2027 » seul serait lu comme la fiche n°2027.
export const campSeasonPath = (year) => `${CAMPS_PATH}/saison/${year}`

// L'adresse CANONIQUE d'une saison : la saison en cours vit sur `/camps`, pas
// sur `/camps/saison/<année en cours>` — deux URLs pour la même page seraient
// un doublon pour les moteurs. Les liens internes passent tous par ici.
export const campSeasonHref = (year, now = new Date()) =>
  String(year) === todayISO(now).slice(0, 4) ? CAMPS_PATH : campSeasonPath(year)

// Id en tête, slug décoratif : même règle que les compétitions (seul l'id est lu).
export const campPath = (camp) => {
  if (camp?.id == null) return CAMPS_PATH
  const slug = slugify(camp.name)
  return `${CAMPS_PATH}/${camp.id}${slug ? `-${slug}` : ''}`
}

// Colonnes explicites, jamais `*` côté public : une colonne ajoutée à la table
// ne doit pas atteindre le navigateur sans décision.
export const CAMP_LIST_COLS =
  'id, name, date_start, date_end, date_precision, wakepark, cancelled, logo_path'

export const CAMP_DETAIL_COLS = `id, name, date_start, date_end, date_precision, wakepark,
  cancelled, info_url, entry_url, organiser_instagram_url, wakepark_url, poster_path`

// L'année de rattachement d'un camp : celle de la FIN, comme dans le fil.
export const campYear = (camp) => String(camp?.date_end || camp?.date_start || '').slice(0, 4)
