import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n/useT'
import { idFromParam } from '../lib/competitionDates'
import { CAMP_LIST_COLS } from '../lib/camps'
import { COACHES_PATH, coachPath, splitCamps } from '../lib/coaches'
import { useTrackCoachView } from '../hooks/useTrackCoachView'
import SEO from '../components/SEO'
import Icon from '../components/Icon'
import CoachAvatar from '../components/CoachAvatar'
import CampList from '../components/CampList'
import NotFound from './NotFound'
import pageStyles from './CompetitionDetail.module.css'
import styles from './Coaches.module.css'

export default function CoachDetailRoute() {
  const { idSlug } = useParams()
  return <CoachDetail key={idSlug} id={idFromParam(idSlug)} />
}

function CoachDetail({ id }) {
  const tr = useT()
  const [coach, setCoach] = useState(null)
  const [loading, setLoading] = useState(!!id)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('coaches')
        .select(`id, name, instagram_url, photo_path, camps(${CAMP_LIST_COLS})`)
        // Filtre explicite en plus de la RLS : connecté, l'admin verrait ses brouillons.
        .eq('id', id).eq('camps.published', true).single()
      if (cancelled) return
      // PGRST116 = aucune ligne : seul cas qui est vraiment un 404.
      if (error && error.code !== 'PGRST116') setFailed(true)
      else if (data?.camps?.length) setCoach(data)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [id])

  // Compté une fois la fiche trouvée. Avant les retours anticipés : règle des hooks.
  useTrackCoachView(coach?.id ?? null)

  if (loading) return <span className="spinner" role="status" aria-label={tr.camps.loading} />
  if (failed) return <p className={pageStyles.loadError}>{tr.camps.loadError}</p>
  if (!coach) return <NotFound />

  const { ahead, past } = splitCamps(coach.camps)

  return (
    <div className={pageStyles.page}>
      <SEO
        titleFr={`${coach.name} — wake camps`}
        titleEn={`${coach.name} — wake camps`}
        descriptionFr={`Les camps de wakeboard cable de ${coach.name} : prochaines dates, lieux et inscriptions.`}
        descriptionEn={`Cable wakeboard camps with ${coach.name}: upcoming dates, venues and sign-ups.`}
        path={coachPath(coach)}
      />

      <div className={pageStyles.back}>
        <Link to={COACHES_PATH} className="btn btn-ghost btn-sm">
          <Icon name="arrow-left" /> {tr.camps.coaches}
        </Link>
      </div>

      <header className={`${pageStyles.masthead} ${styles.head}`}>
        <CoachAvatar coach={coach} className={styles.portrait} eager />
        <div className={styles.headText}>
          <h1 className={pageStyles.title}>{coach.name}</h1>
          {coach.instagram_url && (
            <a className={styles.insta} href={coach.instagram_url} target="_blank" rel="noopener noreferrer">
              <Icon name="brand-instagram" size={18} /> Instagram <Icon name="external-link" size={13} />
            </a>
          )}
        </div>
      </header>

      <section className={pageStyles.section}>
        <h2 className={pageStyles.h2}>{tr.camps.aheadTitle}</h2>
        {ahead.length > 0
          ? <CampList camps={ahead} />
          : <p className={pageStyles.note}>{tr.camps.noNextCamp}</p>}
      </section>

      {past.length > 0 && (
        <section className={pageStyles.section}>
          <h2 className={pageStyles.h2}>{tr.camps.pastTitle}</h2>
          <CampList camps={past} />
        </section>
      )}
    </div>
  )
}
