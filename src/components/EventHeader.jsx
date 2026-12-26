import { useT } from '../i18n/useT'
import { useLanguage } from '../contexts/language-context'
import { competitionState, countdown, dateSegments, formatCompetitionDate } from '../lib/competitionDates'
import RemoteLogo from './RemoteLogo'
import styles from './EventHeader.module.css'

/**
 * L'en-tête d'une fiche, compétition ou camp : la date en grand, le nom, le park,
 * puis l'affiche scotchée — le vocabulaire du fil, pour qu'on reconnaisse en
 * arrivant ce qu'on vient de toucher.
 *
 * Rend DEUX blocs frères (texte, affiche) et non un seul : la page les pose dans
 * sa grille `.layout`, où l'affiche longe aussi les liens sur grand écran.
 *
 * Le scotch porte le délai, le direct ou « terminé ». Sans affiche, il se pose au-dessus de la
 * date. Rien à annoncer (annulé, année seule) : pas de scotch, un ruban vide se
 * lisait comme un oubli (choix du propriétaire, 2026-12-26).
 *
 * `copy` : le vocabulaire de l'appelant (`tr.competitions` ou `tr.camps`).
 * `children` : ce que seule une compétition a sous le park (affiliation, circuit).
 */
export default function EventHeader({ event, copy, children }) {
  const tr = useT()
  const { lang } = useLanguage()
  const state = competitionState(event)
  const isYear = event.date_precision === 'year'
  const isLive = state === 'live'

  let tape = null
  if (isLive) {
    tape = <><span className={styles.dot} aria-hidden="true" />{copy.live}</>
  } else if (state === 'upcoming' && !isYear && !event.cancelled) {
    const { unit, n } = countdown(event)
    tape = copy.countdown[unit].replace('{n}', n)
  } else if (state === 'past' && !event.cancelled) {
    tape = copy.ended
  }

  const when = isYear ? formatCompetitionDate(event, lang) : bigDate(event, lang)

  return (
    <>
      <header className={state === 'past' || event.cancelled ? styles.faded : undefined}>
        {tape && !event.poster_path && (
          <p className={`${styles.tape} ${styles.tapeAlone}`}><span>{tape}</span></p>
        )}
        <p className={styles.when}>
          {when}
          {isYear && <span className={styles.fuzzy}> {copy.dateTbd}</span>}
        </p>
        <h1 className={`${styles.title} ${event.cancelled ? styles.struck : ''}`}>{event.name}</h1>
        {event.cancelled && <p className={styles.cancelled}>{copy.cancelled}</p>}
        {event.wakepark && (
          <p className={styles.park}>
            <RemoteLogo path={event.park_logo_path} className={styles.print} imgClassName={styles.logo} eager />
            <span>{event.wakepark}</span>
          </p>
        )}
        {children}
      </header>

      {event.poster_path && (
        <div className={styles.poster}>
          {tape && <span className={`${styles.tape} ${state === 'past' ? styles.tapeHigh : ''}`}><span>{tape}</span></span>}
          {/* `eager` : l'affiche est en tête de page, la différer la retarderait.
              Fichier disparu du bucket : la date en tient lieu, comme dans le fil. */}
          <RemoteLogo
            path={event.poster_path}
            alt={tr.posterAlt(event.name)}
            className={styles.sheet}
            imgClassName={styles.sheetImg}
            emptyClassName={styles.blank}
            eager
            fallback={<span aria-hidden="true">{when}</span>}
          />
        </div>
      )}
    </>
  )
}

// Le quantième en grand, le mois en accent, l'année en retrait mais écrite : une
// fiche s'ouvre par lien direct, sans le titre d'année du fil. Espace insécable
// avant un mois, pour qu'une date longue ne se coupe pas entre « 1 » et « mai ».
const bigDate = (event, lang) => dateSegments(formatCompetitionDate(event, lang), lang)
  .flatMap((seg, i, all) => {
    if (seg.isMonth) return [<span key={i} className={styles.month}>{seg.text}</span>]
    const text = all[i + 1]?.isMonth ? seg.text.replace(/ $/, '\u00a0') : seg.text
    return text.split(/(\d{4})/).map((part, n) => (
      n % 2 ? <span key={`${i}-${n}`} className={styles.year}>{part}</span> : part
    ))
  })
