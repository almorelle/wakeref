import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n/useT'
import { useLanguage } from '../contexts/language-context'
import { competitionState, formatCompetitionDate, idFromParam, dateSegments } from '../lib/competitionDates'
import { CAMP_DETAIL_COLS, CAMP_LIST_COLS, CAMPS_PATH, campPath, campYear } from '../lib/camps'
import { coachPath, coachesOf } from '../lib/coaches'
import { useTrackCampView } from '../hooks/useTrackCampView'
import SEO from '../components/SEO'
import Icon from '../components/Icon'
import NotFound from './NotFound'
import RemoteLogo from '../components/RemoteLogo'
import CoachAvatar from '../components/CoachAvatar'
// Mêmes styles que la fiche compétition : un seul fichier, aucune dérive possible.
import styles from './CompetitionDetail.module.css'
import coachStyles from './Coaches.module.css'

// Deux groupes, comme pour une compétition. En grand, les COACHS : c'est ce
// qui distingue un camp d'un autre, et ils prennent la place que le live
// occupe sur une compétition. Dessous, tous les liens — inscription comprise.
const LINKS = [
  { key: 'entry_url',               labelKey: 'entry',        icon: 'send'        },
  { key: 'info_url',                labelKey: 'info',         icon: 'info-circle' },
  { key: 'organiser_instagram_url', labelKey: 'organiser',    icon: 'home'        },
  { key: 'wakepark_url',            labelKey: 'wakeparkLink', icon: 'link', tape: 'wakepark' },
]

// Le composant est re-monté à chaque changement d'URL (`key`) : passer d'une
// fiche suggérée à une autre repart d'un état propre, sans setState synchrone.
export default function CampDetailRoute() {
  const { idSlug } = useParams()
  return <CampDetail key={idSlug} idSlug={idSlug} />
}

function CampDetail({ idSlug }) {
  const id = idFromParam(idSlug)
  const tr = useT()
  const { lang } = useLanguage()
  const navigate = useNavigate()
  // Venu du fil, « ← Camps » revient en arrière au lieu d'ouvrir une page neuve,
  // et retrouve la position de défilement (cf. CompetitionDetail).
  const fromAgenda = useLocation().state?.from === CAMPS_PATH
  const [camp, setCamp] = useState(null)
  const [siblings, setSiblings] = useState([])
  const [loading, setLoading] = useState(!!id)
  // Distingué de « introuvable » : un incident réseau ne doit pas afficher un 404
  // (avec son noindex) sur une URL bien vivante.
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!id) return
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('camps')
        .select(CAMP_DETAIL_COLS).eq('id', id).eq('published', true).single()
      if (cancelled) return
      // PGRST116 = aucune ligne : seul cas qui est vraiment un 404.
      if (error && error.code !== 'PGRST116') { setFailed(true); setLoading(false); return }
      if (!data) { setLoading(false); return }
      setCamp(data)
      setLoading(false)

      // Suggestions : même SAISON que la liste — l'année de fin (`campYear`).
      // Un camp du 28 décembre au 2 janvier commence l'année d'avant : la
      // requête ouvre donc sa fenêtre un an plus tôt, et le filtre tranche.
      const year = campYear(data)
      const { data: sib, error: sErr } = await supabase.from('camps')
        .select(CAMP_LIST_COLS)
        .eq('published', true)
        .gte('date_start', `${Number(year) - 1}-01-01`).lte('date_start', `${year}-12-31`)
        .neq('id', id).order('date_start').order('id')
      if (cancelled) return
      if (!sErr) setSiblings((sib || []).filter(s => campYear(s) === year))
    })()
    return () => { cancelled = true }
  }, [id])

  // Compté une fois la fiche trouvée, jamais sur un 404 ni pendant le
  // chargement. Avant les retours anticipés : règle des hooks.
  useTrackCampView(camp?.id ?? null)

  if (loading) return <span className="spinner" role="status" aria-label={tr.camps.loading} />
  if (failed) return <p className={styles.loadError}>{tr.camps.loadError}</p>
  if (!camp) return <NotFound />

  const state = competitionState(camp)
  const isYear = camp.date_precision === 'year'
  const when = formatCompetitionDate(camp, lang)
  // Chaque description porte la date dans SA langue (cf. CompetitionDetail).
  const suffixFr = formatCompetitionDate(camp, 'fr') + (camp.wakepark ? ` — ${camp.wakepark}` : '')
  const suffixEn = formatCompetitionDate(camp, 'en') + (camp.wakepark ? ` — ${camp.wakepark}` : '')
  const missing = state === 'past' ? tr.camps.notAvailable : tr.camps.tbd
  const coaches = coachesOf(camp)

  return (
    <div className={styles.page}>
      <SEO
        titleFr={camp.name}
        titleEn={camp.name}
        descriptionFr={`${suffixFr}. Infos et inscription du camp.`}
        descriptionEn={`${suffixEn}. Info and sign-up for the camp.`}
        path={campPath(camp)}
      />

      <div className={styles.back}>
        {/* Venu du fil, c'est un retour arrière : un navigate(-1) retrouve la
            position, là où un PUSH relancerait l'ancrage sur « aujourd'hui ».
            Le href reste celui du fil pour le clic milieu. */}
        <Link
          to={CAMPS_PATH}
          className="btn btn-ghost btn-sm"
          onClick={(e) => {
            if (!fromAgenda || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
            e.preventDefault()
            navigate(-1)
          }}
        >
          <Icon name="arrow-left" /> {tr.camps.title}
        </Link>
      </div>

      <header className={styles.masthead}>
        {camp.poster_path && (
          <div className={styles.posterWrap}>
            {/* `eager` : l'affiche est en tête de page, la différer la retarderait. */}
            <RemoteLogo path={camp.poster_path} alt={tr.posterAlt(camp.name)} imgClassName={styles.poster} eager />
          </div>
        )}
        <p className={styles.when}>
          {dateSegments(when, lang).map((seg, n) => (
            <span key={n} className={seg.isMonth ? styles.month : undefined}>{seg.text}</span>
          ))}
          {isYear && <span className={styles.fuzzy}>{tr.camps.dateTbd}</span>}
        </p>
        <h1 className={`${styles.title} ${camp.cancelled ? styles.struck : ''}`}>{camp.name}</h1>
        {(state === 'live' || camp.cancelled) && (
          <p className={styles.meta}>
            {state === 'live' && !isYear && (
              <span className={styles.liveTag}><span className={styles.dot} aria-hidden="true" />{tr.camps.live}</span>
            )}
            {camp.cancelled && <span className={styles.cancelledTag}>{tr.camps.cancelled}</span>}
          </p>
        )}
      </header>

      {/* Un lien absent s'affiche « à venir » plutôt que de disparaître : le vide
          annoncé donne rendez-vous, le vide muet fait partir. */}
      <section className={styles.section}>
        <h2 className={styles.h2}>{tr.camps.linksTitle}</h2>
        {coaches.length === 0 ? (
          <ul className={`${styles.primary} ${styles.primaryPairs}`} role="list">
            <li className={styles.offNow}>
              <span>
                <Icon name="star" size={20} />
                <span>{tr.camps.coaches}</span>
                <span className={styles.tbd}>{missing}</span>
              </span>
            </li>
          </ul>
        ) : (
          <ul className={coachStyles.tiles} role="list">
            {coaches.map(c => (
              <li key={c.id} className={coachStyles.tile}>
                <Link to={coachPath(c)} className={coachStyles.tileMain}>
                  <CoachAvatar coach={c} className={coachStyles.tilePhoto} />
                  <span>{c.name}</span>
                </Link>
                {c.instagram_url && (
                  <a href={c.instagram_url} target="_blank" rel="noopener noreferrer"
                    className={coachStyles.tileInsta} aria-label={`Instagram — ${c.name}`}>
                    <Icon name="brand-instagram" size={20} />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}

        <ul className={styles.links} role="list">
          {LINKS.map(l => {
            const url = camp[l.key]
            return (
              <li key={l.key} className={url ? styles.linkOn : styles.linkOff}>
                {url ? (
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    <Icon name={l.icon} size={17} />
                    <span>{tr.camps.links[l.labelKey]}</span>
                    {l.tape && camp[l.tape] && <span className={styles.tape}>{camp[l.tape]}</span>}
                    <Icon name="external-link" size={14} className={styles.ext} />
                  </a>
                ) : (
                  <span>
                    <Icon name={l.icon} size={17} />
                    <span>{tr.camps.links[l.labelKey]}</span>
                    {/* Le nom du parc porte l'étiquette du lien : sans lui, il
                        disparaîtrait de la page alors qu'il figure en méta. */}
                    {l.tape && camp[l.tape] && <span className={styles.tape}>{camp[l.tape]}</span>}
                    {/* Pas de lien d'inscription : on s'inscrit en écrivant à
                        l'organisateur — le dire plutôt que « à venir ». Camps
                        passés compris (choix du propriétaire, 2026-12-22). */}
                    <span className={styles.tbd}>
                      {l.key === 'entry_url' ? tr.camps.contactOrganiser : missing}
                    </span>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {siblings.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.h2}>{tr.camps.alsoTitle.replace('{year}', campYear(camp))}</h2>
          <ul className={styles.siblings} role="list">
            {siblings.map(s => (
              <li key={s.id}>
                <Link to={campPath(s)}>
                  <span className={styles.sibWhen}>{formatCompetitionDate(s, lang)}</span>
                  <span className={s.cancelled ? styles.struck : undefined}>{s.name}</span>
                  {s.cancelled && <span className={styles.cancelledTag}>{tr.camps.cancelled}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
