import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { sortCompetitions, todayISO } from '../lib/competitionDates'
import { CAMP_LIST_COLS, CAMPS_PROPOSE_PATH, campPath, campSeasonHref, campYear } from '../lib/camps'
import { useT } from '../i18n/useT'
import SEO from '../components/SEO'
import CompetitionRibbon from '../components/CompetitionRibbon'
import NotFound from './NotFound'
// La mise en page est celle de l'agenda ; seul le sélecteur de saisons est propre aux camps.
import styles from './Competitions.module.css'
import seasonStyles from './Camps.module.css'

// Une saison à la fois. `/camps` affiche l'année en cours (celle du lieu, pas
// celle du navigateur) ; `/camps/saison/:year` une autre. Les données arrivent
// en une fois — c'est le filtre par année qui sépare les saisons.
export default function Camps() {
  const tr = useT()
  const { year: yearParam } = useParams()
  const thisYear = todayISO().slice(0, 4)
  const year = yearParam || thisYear
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase
        .from('camps')
        .select(CAMP_LIST_COLS)
        .eq('published', true)
        .order('date_start', { ascending: false })
        .order('id', { ascending: false })
        .limit(2000)
      if (cancelled) return
      if (error) { setFailed(true); setLoading(false); return }
      setRows(sortCompetitions(data))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [])

  if (!/^\d{4}$/.test(year)) return <NotFound />

  const seasonRows = rows.filter(c => campYear(c) === year)
  // Les saisons proposées : celles qui ont des camps, plus l'année en cours et
  // celle demandée — une saison vide reste une page valide, qui le dit.
  const seasons = [...new Set([thisYear, year, ...rows.map(campYear)])].filter(Boolean).sort()
  // Canonique : la saison en cours vit sur `/camps`, même atteinte par
  // `/camps/saison/<année en cours>`.
  const path = campSeasonHref(year)

  return (
    <div className={styles.page}>
      <SEO
        titleFr={`Camps ${year}`}
        titleEn={`Camps ${year}`}
        descriptionFr={`Le calendrier des camps de wakeboard cable en ${year} : dates, lieux, inscriptions et infos.`}
        descriptionEn={`The cable wakeboard camp calendar for ${year}: dates, venues, sign-ups and info.`}
        path={path}
      />
      <header className={styles.masthead}>
        <h1 className={styles.title}>{tr.camps.title} {year}</h1>
        <p className={styles.subtitle}>{tr.camps.subtitle}</p>
        <nav className={seasonStyles.seasons} aria-label={tr.camps.seasons}>
          <ul role="list">
            {seasons.map(y => (
              <li key={y}>
                <Link
                  to={campSeasonHref(y)}
                  className={y === year ? seasonStyles.seasonCurrent : seasonStyles.season}
                  aria-current={y === year ? 'page' : undefined}
                >
                  {y}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {loading && <span className="spinner" />}
      {failed && <p className={styles.empty}>{tr.camps.loadError}</p>}

      {!loading && !failed && seasonRows.length === 0 && (
        <p className={styles.empty}>{tr.camps.none.replace('{year}', year)}</p>
      )}

      {/* Une saison tient dans une seule page : pas de repères de frise ni de
          séparateurs de millésime (cf. CompetitionRibbon, `timeline`). La ligne
          « ? » reste, même vide : c'est précisément là qu'on signale un camp
          qui manque. */}
      {!loading && !failed && (
        <CompetitionRibbon
          rows={seasonRows}
          suggest
          timeline={false}
          copy={tr.camps}
          toPath={campPath}
          suggestTo={CAMPS_PROPOSE_PATH}
          label={tr.camps.title}
        />
      )}
    </div>
  )
}
