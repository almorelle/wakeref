import { Fragment, useState, useEffect, useLayoutEffect, useRef, useCallback, useId } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useTrackFigureView } from '../hooks/useTrackFigureView'
import { externalUrl } from '../lib/url'
import { SportBadge, CategoryBadge, ContextBadge } from '../components/Badges'
import { useT } from '../i18n/useT'
import { useLocalizedField } from '../contexts/language-context'
import SEO from '../components/SEO'
import VideoCard from '../components/VideoCards'
import Spinner from '../components/Spinner'
import LoadError from '../components/LoadError'
import { useInView } from '../hooks/useInView'
import { readStorage, writeStorage } from '../lib/storage'
import { reducedMotion } from '../hooks/useReducedMotion'
import styles from './FigureDetail.module.css'
// Le lecteur de fichier hébergé partage son cadre et son bouton avec les cartes
// sorties dans `VideoCards` : deux modules CSS ici valent mieux que d'y recopier
// `mediaWrap`, `mediaScrim` et `instaPlay`.
import videoStyles from '../components/VideoCards.module.css'
import Icon from '../components/Icon'
import { decomposeTrick, rotationIcon } from '../lib/trickDecomposition'

// Vidéo uploadée : poster (1re frame), aperçu muet en boucle au survol, et
// lecture pleine (son + contrôles) au clic. Metadata chargée seulement en vue.
function UploadVideo({ url }) {
  const tr = useT()
  const [ref, inView] = useInView()
  const videoRef = useRef(null)
  const [active, setActive] = useState(false)

  const activate = () => {
    const vid = videoRef.current
    setActive(true)
    if (vid) { vid.muted = false; vid.currentTime = 0; vid.play().catch(() => {}) }
  }
  const hoverPlay = () => { if (!active && !reducedMotion()) { const v = videoRef.current; if (v) { v.muted = true; v.play().catch(() => {}) } } }
  const hoverStop = () => { if (!active) { const v = videoRef.current; if (v) { v.pause(); try { v.currentTime = 0.1 } catch { /* not seekable yet */ } } } }

  return (
    <div
      ref={ref}
      className={videoStyles.mediaWrap}
      onMouseEnter={hoverPlay}
      onMouseLeave={hoverStop}
    >
      {inView && (
        <video
          ref={videoRef}
          src={`${url}#t=0.1`}
          className={styles.video}
          preload="metadata"
          playsInline
          muted={!active}
          loop={!active}
          controls={active}
        />
      )}
      {!active && (
        <button type="button" className={videoStyles.mediaScrim} onClick={activate} aria-label={tr.playVideo}>
          <span className={videoStyles.instaPlay}><Icon name="player-play" /></span>
        </button>
      )}
    </div>
  )
}

// Sans profil connu, l'auteur·ice reste crédité·e, sans lien mort.
function Creator({ video }) {
  const url = externalUrl(video.creator_url, { ref: true })
  const credit = (
    <>
      <Icon name={video.source_type === 'instagram' ? 'brand-instagram' : video.source_type === 'youtube' ? 'brand-youtube' : 'video'} />
      {video.creator_name}
    </>
  )
  return url
    ? <a href={url} target="_blank" rel="noopener noreferrer" className={styles.creator}>{credit}</a>
    : <span className={styles.creator}>{credit}</span>
}

export default function FigureDetail() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const tr = useT()
  const localize = useLocalizedField()

  const [figure, setFigure] = useState(null)
  const [loadedSlug, setLoadedSlug] = useState(null)
  // Distingué de « introuvable » : une panne ne dit rien de l'existence du trick.
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [takedownVideo, setTakedownVideo] = useState(null)
  const [takedownForm, setTakedownForm] = useState({ name: '', email: '', message: '' })
  const [takedownSent, setTakedownSent] = useState(false)
  // null | 'flood' | 'error' — l'envoi n'était jamais vérifié : la modale
  // affichait « demande envoyée » même quand l'insertion avait échoué.
  const [takedownError, setTakedownError] = useState(null)
  const [takedownSending, setTakedownSending] = useState(false)
  const [copied, setCopied] = useState(false)
  // Discipline d'onglet tips préférée, mémorisée comme la langue (wakeref_lang).
  const [tipFacet, setTipFacet] = useState(() => readStorage('wakeref_facet') || '')

  // Arbre de progression : refs + fondu de bord pour gérer le débordement.
  const treeRef = useRef(null)
  const currentNodeRef = useRef(null)
  const [treeFade, setTreeFade] = useState({ left: false, right: false })
  const updateTreeFade = useCallback(() => {
    const el = treeRef.current
    if (!el) return
    const left = el.scrollLeft > 1
    const right = el.scrollLeft < el.scrollWidth - el.clientWidth - 1
    setTreeFade(prev => (prev.left === left && prev.right === right) ? prev : { left, right })
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data, error } = await supabase.from('figures_full').select('*').eq('slug', slug).single()
      if (!active) return
      setFigure(data)
      // PGRST116 = aucune ligne : seul cas qui est vraiment un « introuvable ».
      setFailed(!!error && error.code !== 'PGRST116')
      setLoadedSlug(slug)
    })()
    return () => { active = false }
  }, [slug, attempt])

  // Compteur de vues : une vue par figure / jour / navigateur.
  useTrackFigureView(figure?.id ?? null)

  // Centre le nœud courant dans l'arbre au chargement : sinon, sur mobile,
  // l'arbre déborde ancré à gauche et le nœud courant + ses « étapes suivantes »
  // (enfants) restent hors-écran et invisibles.
  useEffect(() => {
    const tree = treeRef.current, cur = currentNodeRef.current
    if (!tree || !cur || tree.scrollWidth <= tree.clientWidth) { updateTreeFade(); return }
    const tr = tree.getBoundingClientRect(), cr = cur.getBoundingClientRect()
    const center = (cr.left - tr.left) + tree.scrollLeft + cr.width / 2
    tree.scrollLeft = center - tree.clientWidth / 2
    updateTreeFade()
  }, [figure, updateTreeFade])

  // Loading while the fetched figure doesn't match the current slug yet.
  const loading = loadedSlug !== slug

  const shareTrick = async () => {
    const url = window.location.href
    const text = figure.name
    if (navigator.share) {
      // Fermer la feuille de partage rejette la promesse : ce n'est pas une erreur.
      try { await navigator.share({ title: text, url }) } catch { /* annulé */ }
    } else {
      try { await navigator.clipboard.writeText(url) } catch { return }
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const submitTakedown = async (e) => {
    e.preventDefault()
    if (!takedownForm.email) return
    setTakedownSending(true); setTakedownError(null)
    const { error, status } = await supabase.from('takedown_requests')
      .insert({ video_id: takedownVideo.id, ...takedownForm })
    setTakedownSending(false)
    if (!error) { setTakedownSent(true); return }
    // PT429 = plafond d'envois atteint (HTTP 429 côté PostgREST).
    setTakedownError(status === 429 || error.code === 'PT429' ? 'flood' : 'error')
  }

  const getVideoUrl = (video) => {
    if (video.file_path) {
      const { data } = supabase.storage.from('videos').getPublicUrl(video.file_path)
      return data.publicUrl
    }
    return null
  }

  const renderVideoMedia = (v) => {
    const url = getVideoUrl(v)

    // Upload direct : le seul cas qui se lit sur place — poster, aperçu au
    // survol, lecture pleine au clic. Ce n'est pas une vignette, d'où sa place ici.
    if (v.source_type === 'upload' && url) {
      return <UploadVideo url={url} />
    }

    // Tout le reste part chez l'hébergeur. La plateforme est déduite de l'URL
    // par `VideoCard` ; `sourceType` ne sert que de repli quand elle ne se
    // laisse pas lire.
    //
    // `source_type` reste dans le test : une ligne `upload` dont le fichier a
    // disparu garde une `source_url`, mais c'est une ATTRIBUTION — déjà rendue
    // sous la carte en « voir la source originale ». En faire la vignette
    // principale la doublerait.
    if (v.source_type !== 'upload' && v.source_url) {
      return (
        <VideoCard
          variant="figure"
          url={v.source_url}
          sourceType={v.source_type}
          title={v.title}
          creatorName={v.creator_name}
          labels={{ instagram: tr.viewOnInstagram, youtube: tr.viewOnYoutube }}
        />
      )
    }

    // Ni fichier ni lien exploitable : rien à montrer.
    return <div className={videoStyles.videoPlaceholder}><Icon name="player-play" /></div>
  }

  if (loading) return <Spinner />
  if (failed) return (
    <div className={styles.page}>
      <div className="page-container">
        <LoadError
          className={styles.notFound}
          text={tr.loadError}
          onRetry={() => { setLoadedSlug(null); setAttempt(n => n + 1) }}
        />
      </div>
    </div>
  )
  if (!figure) return (
    <div className={styles.page}>
      <div className={styles.header}>
        <button className={styles.backBtn} onClick={() => navigate(-1)}>
          <Icon name="arrow-left" /> {tr.back}
        </button>
      </div>
      <div className="page-container">
        <div className={styles.notFound}>
          <span className={styles.notFoundIcon}>🤷</span>
          <h1 className={styles.notFoundTitle}>{tr.notFound}</h1>
          <p className={styles.notFoundText}>{tr.notFoundSub}</p>
          <div className={styles.notFoundActions}>
            <Link to="/figures" className="btn btn-primary">
              <Icon name="list" /> {tr.figures}
            </Link>
            <button className="btn btn-ghost" onClick={() => navigate(-1)}>
              <Icon name="arrow-left" /> {tr.back}
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  const prereqs         = typeof figure.prerequisites === 'string' ? JSON.parse(figure.prerequisites) : figure.prerequisites || []
  const builtOn         = figure.built_on_figure ? (typeof figure.built_on_figure === 'string' ? JSON.parse(figure.built_on_figure) : figure.built_on_figure) : null
  const builtOnChildren = typeof figure.built_on_children === 'string' ? JSON.parse(figure.built_on_children) : figure.built_on_children || []
  const switchOf        = figure.switch_of_figure ? (typeof figure.switch_of_figure === 'string' ? JSON.parse(figure.switch_of_figure) : figure.switch_of_figure) : null
  const switchVersions  = typeof figure.switch_versions === 'string' ? JSON.parse(figure.switch_versions) : figure.switch_versions || []
  const videos          = typeof figure.videos === 'string'       ? JSON.parse(figure.videos)       : figure.videos  || []
  const baseFigure      = figure.base_figure ? (typeof figure.base_figure === 'string' ? JSON.parse(figure.base_figure) : figure.base_figure) : null

  const desc            = localize(figure, 'description')

  // Tips facettés par discipline. `tips` (localisé) = jeu par défaut de la
  // discipline native ; `tips_<d>` = override rempli seulement s'il diverge.
  // Un onglet par discipline de `sports` qui est native OU a un override non
  // vide ; onglets affichés uniquement s'il y a ≥2 jeux distincts à montrer.
  const defaultTips = localize(figure, 'tips') || []
  const figSports   = Array.isArray(figure.sports) && figure.sports.length
    ? figure.sports : (figure.sport ? [figure.sport] : [])
  // La native utilise TOUJOURS `tips` : on ignore un éventuel override résiduel
  // sur elle (donnée orpheline d'une bascule de discipline côté admin).
  const tipsOverride = (d) =>
    d === figure.sport  ? []
    : d === 'seated'    ? (localize(figure, 'tips_seated')    || [])
    : d === 'wakeskate' ? (localize(figure, 'tips_wakeskate') || [])
    : []
  const tipTabs = figSports
    .map(d => {
      const ov = tipsOverride(d)
      return { sport: d, tips: ov.length ? ov : defaultTips, hasOwn: ov.length > 0, isNative: d === figure.sport }
    })
    .filter(t => (t.isNative || t.hasOwn) && t.tips.length > 0)
  // Onglets dès qu'il y a ≥2 jeux, OU un unique jeu non-natif (à étiqueter pour
  // ne pas faire passer des conseils spécifiques pour les conseils par défaut).
  const showTipTabs    = tipTabs.length > 1 || (tipTabs.length === 1 && !tipTabs[0].isNative)
  const activeTipSport = tipTabs.some(t => t.sport === tipFacet)
    ? tipFacet
    : (tipTabs.some(t => t.sport === figure.sport) ? figure.sport : tipTabs[0]?.sport)
  const activeTips     = (tipTabs.find(t => t.sport === activeTipSport) || tipTabs[0])?.tips || defaultTips
  const tipsToShow     = showTipTabs ? activeTips : (tipTabs[0]?.tips || defaultTips)

  // Décomposition du trick en composantes élémentaires (base → inverts → rotations).
  const decomp     = decomposeTrick(figure)
  // Section masquée pour les tricks sans invert ni spin (rien à décomposer).
  const hasDecomp  = decomp.inverts > 0 || (figure.spin || 0) > 0
  const approachLabels = { ts: tr.approachTs, hs: tr.approachHs, regular: tr.approachRegular, fakie: tr.approachFakie }
  const approachLabel = decomp.approach.map(a => approachLabels[a] || a).join(' / ')
  const dirLabel   = (dir, long) =>
    dir === 'fs' ? (long ? tr.dirFsLong : tr.dirFsShort)
    : dir === 'bs' ? (long ? tr.dirBsLong : tr.dirBsShort)
    : ''
  const typeLabel  = type => (type === 'ole' ? tr.rotTypeOle : type === 'handle_pass' ? tr.rotTypeHandlePass : '')

  // Couleur d'identité selon l'approche : ambre (Heelside) / violet (Toeside)
  // côté standing, cyan (Regular) / rose (Fakie) côté seated.
  const approachSide  = decomp.approach[0]
  const approachClass = approachSide === 'hs' ? styles.decompHs
    : approachSide === 'ts' ? styles.decompTs
    : approachSide === 'regular' ? styles.decompRegular
    : approachSide === 'fakie' ? styles.decompFakie : ''

  const DecompChip = ({ icon, label, sub }) => (
    <div className={styles.decompChip}>
      {icon && <Icon name={icon} size={22} className={styles.decompIcon} />}
      <span className={styles.decompLabel}>{label}</span>
      {sub && <span className={styles.decompSub}>{sub}</span>}
    </div>
  )

  // Composantes affichées, dans l'ordre : base → inverts → rotations.
  // 1re boîte = trick de base + approche en sous-label. Quand il y a un invert,
  // le 1er est absorbé dans la boîte de base (qui prend alors l'icône d'invert).
  // La catégorie Spin n'affiche pas le trick de base.
  const decompChips = []
  const hasBase = decomp.approach.length > 0 && figure.category_slug !== 'spin'
  const baseAbsorbsInvert = hasBase && decomp.inverts > 0
  if (hasBase) {
    decompChips.push({
      key: 'base',
      icon: baseAbsorbsInvert ? 'rotate-360' : undefined,
      label: baseFigure?.name || figure.name,
      sub: approachLabel,
    })
  }
  for (let i = baseAbsorbsInvert ? 1 : 0; i < decomp.inverts; i++) {
    decompChips.push({ key: `inv-${i}`, icon: 'rotate-360', label: tr.decompInvert })
  }
  decomp.rotations.forEach((u, i) => {
    const label = `${u.degs}° ${dirLabel(u.dir, true)}`
    const sub = [u.rewind && tr.decompRewind, typeLabel(u.type)].filter(Boolean).join(' · ')
    decompChips.push({ key: `rot-${i}`, icon: rotationIcon(u.degs, u.cw), label, sub })
  })

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <nav className={styles.breadcrumb}>
          <Link to="/" className={styles.breadcrumbLink} aria-label={tr.home}>
            <Icon name="home" />
          </Link>
          <Icon name="chevron-right" className={styles.breadcrumbSep} />
          <Link to="/figures" className={styles.breadcrumbLink}>
            {tr.figures}
          </Link>
          <Icon name="chevron-right" className={styles.breadcrumbSep} />
          <Link to={`/figures?cat=${figure.category_slug}`} className={styles.breadcrumbLink}>
            {tr.catNames[figure.category_slug] || figure.category_name}
          </Link>
          <Icon name="chevron-right" className={styles.breadcrumbSep} />
          <span className={styles.breadcrumbCurrent}>{figure.name}</span>
        </nav>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{figure.name}</h1>
        </div>
        <div className={styles.metaRow}>
          <div className={styles.meta}>
            <CategoryBadge slug={figure.category_slug} name={figure.category_name} />
            <SportBadge sport={figure.sport} />
            {figure.contexts?.map(ctx => <ContextBadge key={ctx} context={ctx} />)}
          </div>
          <button className={styles.shareBtn} onClick={shareTrick} title={tr.share}>
            <Icon name={copied ? 'check' : 'share-3'} size={15} />
            <span>{copied ? tr.copied : tr.share}</span>
          </button>
          <span className="sr-only" role="status">{copied ? tr.copied : ''}</span>
        </div>
      </div>

      <SEO
        titleFr={figure.name}
        titleEn={figure.name}
        descriptionFr={figure.description?.substring(0, 160)}
        descriptionEn={figure.description_en?.substring(0, 160) || figure.description?.substring(0, 160)}
        path={'/figures/' + figure.slug}
      />
      <div className="page-container">
        {(builtOn || builtOnChildren.length > 0) && (
          <section className={styles.section}>
            <h2 className="section-title"><Icon name="binary-tree" /> {tr.progression}</h2>
            <div
              ref={treeRef}
              className={`${styles.tree} ${builtOn ? styles.treeHorizontal : styles.treeVertical}`}
              data-fade-left={treeFade.left || undefined}
              data-fade-right={treeFade.right || undefined}
              onScroll={updateTreeFade}
            >
              {builtOn && (
                <>
                  <Link to={'/figures/' + builtOn.slug} className={styles.treeNode}>
                    {builtOn.name}
                    {builtOn.switch_names && <span className={styles.hasSwitch}>+ {builtOn.switch_names}</span>}
                  </Link>
                  <div className={styles.treeConnector} aria-hidden="true" />
                </>
              )}
              <span ref={currentNodeRef} className={`${styles.treeNode} ${styles.treeNodeCurrent}`}>
                {figure.name}
                {switchVersions.length > 0 && <span className={styles.hasSwitch}>+ {switchVersions.map(s => s.name).join(', ')}</span>}
              </span>
              {builtOnChildren.length > 0 && (
                <>
                  <div className={styles.treeConnector} aria-hidden="true" />
                  <div className={styles.treeChildren}>
                    {builtOnChildren.map(n => (
                      <Link key={n.id} to={'/figures/' + n.slug} className={styles.treeNode}>
                        {n.name}
                        {n.switch_names && <span className={styles.hasSwitch}>+ {n.switch_names}</span>}
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        <section className={styles.section}>
          <h2 className="section-title"><Icon name="file-description" /> {tr.description}</h2>
          <p className={styles.desc}>{desc}</p>
        </section>

        {hasDecomp && (
          <section className={styles.section}>
            <h2 className="section-title"><Icon name="binary-tree" /> {tr.decomposition}</h2>
            <div className={`${styles.decomp} ${approachClass}`}>
              {decompChips.map((c, i) => (
                <Fragment key={c.key}>
                  {i > 0 && <span className={styles.decompPlus} aria-hidden="true">+</span>}
                  <DecompChip icon={c.icon} label={c.label} sub={c.sub} />
                </Fragment>
              ))}
            </div>
          </section>
        )}

        {tipsToShow.length > 0 && (
          <section className={styles.section}>
            <h2 className="section-title"><Icon name="bulb" /> {tr.tips}</h2>
            {showTipTabs && (
              <div className={styles.tipTabs} role="group" aria-label={tr.tips}>
                {tipTabs.map(t => (
                  <button
                    key={t.sport}
                    type="button"
                    aria-pressed={t.sport === activeTipSport}
                    className={`${styles.tipTab} ${t.sport === activeTipSport ? styles.tipTabActive : ''}`}
                    onClick={() => { setTipFacet(t.sport); writeStorage('wakeref_facet', t.sport) }}
                  >{tr.sportNames?.[t.sport] || t.sport}</button>
                ))}
              </div>
            )}
            <ul className={styles.tips}>
              {tipsToShow.map((tip, i) => <li key={i}>{tip}</li>)}
            </ul>
          </section>
        )}

        <section className={styles.section}>
          <h2 className="section-title"><Icon name="lock" /> {tr.prerequisites}</h2>
          {prereqs.length === 0
            ? <p className={styles.empty}>{tr.noPrereqs}</p>
            : (
              <div className={styles.prereqs}>
                {prereqs.map(p => (
                  <Link key={p.id} to={`/figures/${p.slug}`} className={styles.prereqChip}>{p.name}</Link>
                ))}
              </div>
            )
          }
        </section>

        {(switchOf || switchVersions.length > 0) && (
          <section className={styles.section}>
            <h2 className="section-title"><Icon name="arrows-exchange" /> {switchOf ? tr.switchOf : tr.switchVersions}</h2>
            <div className={styles.prereqs}>
              {switchOf && (
                <Link to={'/figures/' + switchOf.slug} className={styles.prereqChip}>
                  {switchOf.name}
                </Link>
              )}
              {switchVersions.map(s => (
                <Link key={s.id} to={'/figures/' + s.slug} className={styles.prereqChip}>
                  {s.name}
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={`section-title ${styles.videosTitle}`}><Icon name="video" /> {tr.videos}</h2>
            <Link to={`/submit?figure=${figure.slug}`} className="btn btn-submit btn-sm">
              <Icon name="upload" /> {tr.submitCta}
            </Link>
          </div>
          {videos.length === 0
            ? <p className={styles.empty}>{tr.noVideos}</p>
            : (
              <div className={styles.videosGrid}>
                {videos.map(v => (
                  <div key={v.id} className={styles.videoCard}>
                    {renderVideoMedia(v)}
                    <div className={styles.videoMeta}>
                      {v.title && <p className={styles.videoTitle}>{v.title}</p>}
                      {v.creator_name && <Creator video={v} />}
                      {v.source_type === 'upload' && v.source_url && (
                        <a href={externalUrl(v.source_url, { ref: true })} target="_blank" rel="noopener noreferrer" className={styles.sourceLink}>
                          {tr.originalSource} <Icon name="external-link" />
                        </a>
                      )}
                      {v.caption && <p className={styles.caption}>{v.caption}</p>}
                      <div className={styles.creditNote}>
                        <Icon name="info-circle" />
                        {tr.pedagogicNote}{' '}
                        <button className={styles.takedownBtn} onClick={() => { setTakedownVideo(v); setTakedownSent(false); setTakedownError(null) }}>
                          {tr.takedownCta}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          }
        </section>
      </div>

      {takedownVideo && (
        <TakedownDialog
          form={takedownForm}
          setForm={setTakedownForm}
          sent={takedownSent}
          error={takedownError}
          sending={takedownSending}
          onSubmit={submitTakedown}
          onClose={() => setTakedownVideo(null)}
        />
      )}
    </div>
  )
}

// <dialog> natif : `showModal()` rend le reste de la page inerte, garde le focus
// à l'intérieur et ferme sur Échap ; `close()` le rend au bouton d'origine.
function TakedownDialog({ form, setForm, sent, error, sending, onSubmit, onClose }) {
  const tr = useT()
  const id = useId()
  const dialogRef = useRef(null)
  const successRef = useRef(null)

  // Effet de layout : son nettoyage passe AVANT le retrait du DOM, condition
  // pour que `close()` puisse encore rendre le focus.
  useLayoutEffect(() => {
    const el = dialogRef.current
    el.showModal()
    return () => el.close()
  }, [])

  // Le formulaire disparaît avec le bouton qui portait le focus.
  useEffect(() => { if (sent) successRef.current?.focus() }, [sent])

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  return (
    <dialog
      ref={dialogRef}
      className={styles.modalOverlay}
      aria-labelledby={`${id}-title`}
      onCancel={onClose}
      onClick={onClose}
    >
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <div className={styles.modalHeader}>
          <h2 id={`${id}-title`}>{tr.takedownTitle}</h2>
          <button type="button" onClick={onClose} className="btn-icon" aria-label={tr.close}><Icon name="x" /></button>
        </div>
        {sent
          ? (
            <div className={styles.takedownSuccess} role="status" tabIndex={-1} ref={successRef}>
              <Icon name="check" size={32} className={styles.takedownSuccessIcon} />
              <p>{tr.takedownSuccessMsg}</p>
              <button type="button" className="btn btn-ghost" onClick={onClose}>{tr.close}</button>
            </div>
          )
          : (
            <form onSubmit={onSubmit} className={styles.takedownForm}>
              <p className={styles.takedownInfo}>{tr.takedownInfo}</p>
              <div className="field">
                <label htmlFor={`${id}-name`}>{tr.takedownName}</label>
                <input id={`${id}-name`} name="name" maxLength={120} autoComplete="name" className="input" type="text" placeholder={tr.takedownNamePh}
                  value={form.name} onChange={set('name')} />
              </div>
              <div className="field">
                <label htmlFor={`${id}-email`}>{tr.takedownEmail} *</label>
                <input id={`${id}-email`} name="email" maxLength={254} autoComplete="email" spellCheck={false} className="input" type="email" required placeholder="email@example.com"
                  value={form.email} onChange={set('email')} />
              </div>
              <div className="field">
                <label htmlFor={`${id}-message`}>{tr.takedownMessage}</label>
                <textarea id={`${id}-message`} name="message" maxLength={5000} className={`input ${styles.takedownTextarea}`} rows={3} placeholder={tr.takedownMsgPh}
                  value={form.message} onChange={set('message')} />
              </div>
              {error && (
                <p className={styles.takedownError} role="alert">
                  {error === 'flood' ? tr.takedownFlood : tr.takedownError}{' '}
                  <Link to="/contact">{tr.takedownContactLink}</Link>
                </p>
              )}
              <div className={styles.modalActions}>
                <button type="button" className="btn btn-ghost" onClick={onClose}>{tr.cancel}</button>
                <button type="submit" className="btn btn-primary" disabled={sending}>{tr.takedownSend}</button>
              </div>
            </form>
          )
        }
      </div>
    </dialog>
  )
}
