import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { sortCompetitions } from '../lib/competitionDates'
import { CAMP_LIST_COLS, CAMPS_PATH, CAMPS_PROPOSE_PATH, campPath } from '../lib/camps'
import { useT } from '../i18n/useT'
import SEO from '../components/SEO'
import Spinner from '../components/Spinner'
import LoadError from '../components/LoadError'
import CampsHeader from '../components/CampsHeader'
import CompetitionRibbon from '../components/CompetitionRibbon'
// Même mise en page que l'agenda des compétitions : un seul fichier de styles.
import styles from './Competitions.module.css'

// Le jumeau de `Competitions.jsx` : un seul fil, toutes années confondues, avec
// exactement le même rendu (millésimes, repère « aujourd'hui » et centrage sur
// lui, passé et autres années en compact, ligne « ? »). Pas de page par saison —
// choix du propriétaire le 2026-12-21, pour que les deux agendas se lisent pareil.
// L'autre vue, par coach, est `Coaches.jsx`.

export default function Camps() {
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
        .from('camps')
        // L'affiche et les coachs ne servent qu'au fil : hors de CAMP_LIST_COLS.
        .select(`${CAMP_LIST_COLS}, poster_path, camp_coaches(sort_order, coaches(id, name, photo_path))`)
        .eq('published', true)
        // Même double tri que l'agenda : le SQL décide de ce que le plafond coupe
        // (les plus anciens), `sortCompetitions` de l'ordre rendu (sur la fin).
        .order('date_start', { ascending: false })
        .order('id', { ascending: false })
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
        titleFr="Wake camps"
        titleEn="Wake camps"
        descriptionFr="Le calendrier des camps de wakeboard cable : dates, lieux, inscriptions et infos."
        descriptionEn="The cable wakeboard camp calendar: dates, venues, sign-ups and info."
        path={CAMPS_PATH}
      />
      <CampsHeader subtitle={tr.camps.subtitle} />

      {loading && <Spinner />}
      {failed && <LoadError className={styles.empty} text={tr.camps.loadError} onRetry={retry} />}
      {!loading && !failed && rows.length === 0 && (
        <p className={styles.empty}>{tr.camps.none}</p>
      )}

      {!loading && !failed && (
        <CompetitionRibbon
          rows={rows}
          suggest
          copy={tr.camps}
          toPath={campPath}
          suggestTo={CAMPS_PROPOSE_PATH}
          parkInName
        />
      )}
    </div>
  )
}
