import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n/useT'
import { CAMP_LIST_COLS } from '../lib/camps'
import { COACHES_PATH, coachPath, coachesFromCamps, coachesOf, isIntlCoach, sortCoaches, splitCamps } from '../lib/coaches'
import SEO from '../components/SEO'
import CampsHeader from '../components/CampsHeader'
import CoachAvatar from '../components/CoachAvatar'
import CampList from '../components/CampList'
import pageStyles from './Competitions.module.css'
import styles from './Coaches.module.css'

// L'autre vue des wake camps : le trombinoscope des coachs. Une carte par
// personne et non une liste de camps regroupés — un camp encadré à plusieurs y
// serait répété sous chaque nom.
export default function Coaches() {
  const tr = useT()
  const [camps, setCamps] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase
        .from('camps')
        .select(`${CAMP_LIST_COLS}, international, camp_coaches(sort_order, coaches(id, name, photo_path))`)
        .eq('published', true)
        .order('date_start', { ascending: false })
        .limit(2000)
      if (cancelled) return
      if (error) { setFailed(true); setLoading(false); return }
      setCamps(data || [])
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [])

  const coaches = sortCoaches(coachesFromCamps(camps))
  const french = coaches.filter(c => !isIntlCoach(c))
  const intl = coaches.filter(isIntlCoach)
  // Sans coach annoncé, un camp à venir serait invisible de cette vue.
  const orphans = splitCamps(camps).ahead.filter(c => !c.cancelled && coachesOf(c).length === 0)

  return (
    <div className={pageStyles.page}>
      <SEO
        titleFr="Wake camps par coach"
        titleEn="Wake camps by coach"
        descriptionFr="Les coachs des camps de wakeboard cable, et leurs prochains camps."
        descriptionEn="The coaches behind cable wakeboard camps, and their upcoming camps."
        path={COACHES_PATH}
      />
      <CampsHeader subtitle={tr.camps.coachesSubtitle} />

      {loading && <span className="spinner" role="status" aria-label={tr.camps.loading} />}
      {failed && <p className={pageStyles.empty}>{tr.camps.loadError}</p>}

      {!loading && !failed && (
        <div className={styles.wrap}>
          {coaches.length === 0 && <p className={styles.none}>{tr.camps.noCoaches}</p>}
          {french.length > 0 && (
            <section className={styles.group}>
              {/* Seul groupe de la page : le titre n'aurait rien à distinguer. */}
              {intl.length > 0 && <h2 className={styles.groupTitle}>{tr.camps.coachesFrench}</h2>}
              <CoachGrid coaches={french} />
            </section>
          )}

          {intl.length > 0 && (
            <section className={styles.group}>
              <h2 className={styles.groupTitle}>{tr.camps.coachesIntl}</h2>
              <CoachGrid coaches={intl} />
            </section>
          )}

          {/* En dernier : entre les deux groupes, cette liste coupait la page. */}
          {orphans.length > 0 && (
            <section className={styles.orphans}>
              <h2 className={styles.h2}>{tr.camps.coachesTbd}</h2>
              <CampList camps={orphans} />
            </section>
          )}
        </div>
      )}
    </div>
  )
}

function CoachGrid({ coaches }) {
  const tr = useT()
  return (
    <ul className={styles.grid} role="list">
      {coaches.map(c => (
        <li key={c.id}>
          <Link to={coachPath(c)} className={styles.card}>
            <CoachAvatar coach={c} className={styles.photo} />
            <span className={styles.name}>{c.name}</span>
            <span className={styles.count}>
              {(c.total > 1 ? tr.camps.countMany : tr.camps.countOne).replace('{n}', c.total)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
