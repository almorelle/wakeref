// Coachs des wake camps : routes, regroupement, tri. Module React-free (le
// script du sitemap l'importe aussi).
//
// Un coach n'est public que par ses camps publiés (cf. migration 0035) : on
// charge donc les CAMPS avec leurs coachs, et on regroupe ici.
import { competitionState, slugify } from './competitionDates.js'

export const COACHES_PATH = '/wake-camps/coachs'

// Id en tête, slug décoratif : même règle que les camps.
export const coachPath = (coach) => {
  const slug = slugify(coach.name)
  return `${COACHES_PATH}/${coach.id}${slug ? `-${slug}` : ''}`
}

// Les coachs d'un camp, dans l'ordre choisi dans l'admin.
export const coachesOf = (camp) => [...(camp?.camp_coaches || [])]
  .sort((a, b) => a.sort_order - b.sort_order)
  .map(l => l.coaches)
  .filter(Boolean)

// Camps → un coach par personne, avec la liste de ses camps.
export function coachesFromCamps(camps) {
  const byId = new Map()
  for (const camp of camps || []) {
    for (const coach of coachesOf(camp)) {
      if (!byId.has(coach.id)) byId.set(coach.id, { ...coach, camps: [] })
      byId.get(coach.id).camps.push(camp)
    }
  }
  return [...byId.values()]
}

// Un seul camp dans le calendrier principal suffit à y ranger le coach.
export const isIntlCoach = (coach) => coach.camps.every(c => c.international)

const start = (c) => String(c.date_start)
const end = (c) => String(c.date_end || c.date_start)

// `ahead` : en cours et à venir, le plus proche d'abord. `past` : le plus récent
// d'abord. Un camp annulé reste listé à sa date.
export function splitCamps(camps, now = new Date()) {
  const isPast = (c) => competitionState(c, now) === 'past'
  return {
    ahead: camps.filter(c => !isPast(c)).sort((a, b) => start(a).localeCompare(start(b)) || a.id - b.id),
    past: camps.filter(isPast).sort((a, b) => end(b).localeCompare(end(a)) || b.id - a.id),
  }
}

// Ordre du trombinoscope : la date du prochain camp, jamais un nombre de camps
// ni de vues (on inclut, on ne classe pas). `total` : camps passés, en cours et à
// venir, annulés exclus — affiché, jamais trié. `next` : le prochain. Sans camp annoncé : à la suite, par
// ordre alphabétique.
export function sortCoaches(coaches, now = new Date()) {
  return coaches
    .map(c => {
      const held = c.camps.filter(k => !k.cancelled)
      return { ...c, total: held.length, next: splitCamps(held, now).ahead[0] || null }
    })
    .sort((a, b) => {
      if (!!a.next !== !!b.next) return a.next ? -1 : 1
      return (a.next ? start(a.next).localeCompare(start(b.next)) : 0) || a.name.localeCompare(b.name, 'fr')
    })
}

// « Alexis "100K" Manios » → AM : premier et dernier mot, surnom ignoré.
export function coachInitials(name) {
  const words = String(name || '').replace(/["«“][^"»”]*["»”]/g, ' ').split(/\s+/).filter(Boolean)
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return picked.map(w => [...w][0]).join('').toUpperCase()
}

// Mêmes règles que les CHECK de la table, pour un message lisible (admin).
export function coachRefus({ name, instagram_url: url }) {
  if (!name) return 'Donne un nom au coach'
  if (name.length > 160) return 'Nom de coach trop long (160 max)'
  if (url && (url.length > 500 || !/^https?:\/\//i.test(url))) {
    return 'Lien Instagram invalide (doit commencer par https://)'
  }
  return null
}

// 23505 = index unique `coaches_instagram_key`.
export const coachErreur = (error) => (error.code === '23505'
  ? 'Un coach existe déjà avec ce compte Instagram.'
  : error.message)
