import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { sortCompetitions } from '../lib/competitionDates'
import { PARK_COLS } from '../lib/parks'
import { useT } from '../i18n/useT'
import SEO from '../components/SEO'
import Spinner from '../components/Spinner'
import LoadError from '../components/LoadError'
import CompetitionRibbon from '../components/CompetitionRibbon'
import styles from './Competitions.module.css'

// `date_precision` doit rester dans le select : sans lui, le formateur laisserait
// remonter le 31 décembre fictif des compétitions connues à l'année seule.
const COLS = 'id, name, date_start, date_end, date_precision, affiliation, tour_name, cancelled, logo_path, poster_path, ' + PARK_COLS

export default function Competitions() {
  const tr = useT()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const retry = () => { setFailed(false); setLoading(true); setAttempt(n => n + 1) }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase
        .from('competitions')
        .select(COLS)
        .eq('published', true)
        // Le futur vers le haut, le passé en descendant : on lit d'abord ce qui
        // arrive, comme un fil d'actualité et non comme une frise scolaire.
        // L'ordre RENDU est celui de `sortCompetitions`, qui se range sur la fin
        // et non sur le début ; ce tri-ci reste parce que c'est lui qui décide
        // du côté par lequel le plafond ci-dessous coupe.
        .order('date_start', { ascending: false })
        .order('id', { ascending: false })
        // Plafond explicite : sans lui, la troncature par défaut de PostgREST
        // couperait par la fin, c'est-à-dire les compétitions à venir — celles
        // pour lesquelles on vient. Mieux vaut un plafond franc et lointain.
        .limit(2000)
      if (cancelled) return
      if (error) { setFailed(true); setLoading(false); return }
      setRows(sortCompetitions(data))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [attempt])

  return (
    <div className={styles.page}>
      <SEO
        titleFr="Compétitions"
        titleEn="Competitions"
        descriptionFr="Le calendrier des compétitions de wakeboard, wakeskate et wakeboard assis en cable : dates, lieux, live et vidéos."
        descriptionEn="The cable wakeboard, wakeskate and seated wakeboard competition calendar: dates, venues, live streams and videos."
        path="/competitions"
      />
      <header className={styles.masthead}>
        <h1 className={styles.title}>{tr.competitions.title}</h1>
        <p className={styles.subtitle}>{tr.competitions.subtitle}</p>
      </header>

      {loading && <Spinner />}
      {failed && <LoadError className={styles.empty} text={tr.competitions.loadError} onRetry={retry} />}
      {!loading && !failed && rows.length === 0 && (
        <p className={styles.empty}>{tr.competitions.none}</p>
      )}

      {!loading && !failed && (
        <CompetitionRibbon rows={rows} suggest />
      )}
    </div>
  )
}
