import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { sortCompetitions } from '../lib/competitionDates'
import { CAMP_LIST_COLS, CAMPS_INTL_PATH, CAMPS_PATH, CAMPS_PROPOSE_PATH, campPath } from '../lib/camps'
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
//
// `international` : la page annexe, même rendu, avec les seuls camps cochés dans
// l'admin. Sans la ligne « ? » : c'est une sélection, on n'appelle pas à la compléter.

export default function Camps({ international = false }) {
  const tr = useT()
  const [all, setAll] = useState([])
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
        .select(`${CAMP_LIST_COLS}, international, poster_path, camp_coaches(sort_order, coaches(id, name, photo_path))`)
        .eq('published', true)
        // Même double tri que l'agenda : le SQL décide de ce que le plafond coupe
        // (les plus anciens), `sortCompetitions` de l'ordre rendu (sur la fin).
        .order('date_start', { ascending: false })
        .order('id', { ascending: false })
        .limit(2000)
      if (cancelled) return
      if (error) { setFailed(true); setLoading(false); return }
      setAll(sortCompetitions(data))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [attempt])

  const rows = all.filter(c => c.international === international)

  return (
    <div className={styles.page}>
      <SEO
        titleFr={international ? 'Wake camps internationaux' : 'Wake camps'}
        titleEn={international ? 'International wake camps' : 'Wake camps'}
        descriptionFr={international
          ? 'Une sélection de camps de wakeboard cable avec des coachs d’ailleurs : dates, lieux et inscriptions.'
          : 'Le calendrier des camps de wakeboard cable : dates, lieux, inscriptions et infos.'}
        descriptionEn={international
          ? 'A selection of cable wakeboard camps with coaches from outside France: dates, venues and sign-ups.'
          : 'The cable wakeboard camp calendar: dates, venues, sign-ups and info.'}
        path={international ? CAMPS_INTL_PATH : CAMPS_PATH}
      />
      <CampsHeader subtitle={international ? tr.camps.intlSubtitle : tr.camps.subtitle} />

      {loading && <Spinner />}
      {failed && <LoadError className={styles.empty} text={tr.camps.loadError} onRetry={retry} />}
      {!loading && !failed && rows.length === 0 && (
        <p className={styles.empty}>{tr.camps.none}</p>
      )}

      {!loading && !failed && (
        <CompetitionRibbon
          rows={rows}
          suggest={!international}
          copy={tr.camps}
          toPath={campPath}
          suggestTo={CAMPS_PROPOSE_PATH}
          parkInName
          // Peu d'organisateurs, beaucoup de parks : le logo du park distingue mieux les
          // lignes. L'inverse du calendrier principal, presque tout à Hip-Notics.
          parkLogoFirst={international}
          // Une trentaine de camps par saison : tous en grand, le fil était interminable.
          compactAfterMonths={international ? 5 : null}
        />
      )}
    </div>
  )
}
