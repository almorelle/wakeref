import { useState, useEffect, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { searchFigures } from '../lib/searchFigures'
import FigureCard from '../components/FigureCard'
import Spinner from '../components/Spinner'
import LoadError from '../components/LoadError'
import { useT } from '../i18n/useT'
import { useLanguage } from '../contexts/language-context'
import { externalUrl } from '../lib/url'
import { HERO_CLIP_IDS, HERO_FIRST, MODULE_IMAGE_DIR } from '../data/heroClips'
import useScrollDrive from '../hooks/useScrollDrive'
import { reducedMotion, useReducedMotion } from '../hooks/useReducedMotion'
import styles from './Home.module.css'
import SEO from '../components/SEO'
import Icon from '../components/Icon'
import MediaToggle from '../components/MediaToggle'

// Garde-fou de rotation : si un clip n'émet jamais `ended` (métadonnées non
// chargées, fichier illisible), on passe au suivant au bout de ce délai. Ce
// n'est pas la durée d'affichage — chaque clip joue sa longueur propre.
const CLIP_MAX_MS = 20000

// Enchaînement des clips de couverture. Ces trois durées sont solidaires du CSS
// (`.heroVid` / `.heroVidOn`) : le clip entrant se révèle en FADE_IN_MS, le
// sortant reste opaque HOLD_MS sous lui, et la bascule est déclenchée LEAD_MS
// avant la fin du clip pour que le fondu se joue sur deux images ANIMÉES.
// LEAD_MS dépasse HOLD_MS d'environ 250 ms : c'est la latence maximale de
// `timeupdate`, sans quoi la fin du fondu retomberait sur une image figée.
const FADE_IN_MS = 900
const HOLD_MS = 1000
const LEAD_MS = 1250

// Vignettes affichées par rangée, et taille du vivier demandé aux RPC pour
// pouvoir compléter après filtrage sur « a un clip jouable ».
const ROW_MAX = 10
const ROW_POOL = 30

const storageUrl = path => supabase.storage.from('videos').getPublicUrl(path).data.publicUrl

// Le premier clip est figé en dur dans `heroClips` pour partir dès le premier
// rendu. Les deux déclarations doivent rester d'accord, sinon la couverture
// ouvre sur un clip puis saute sur un autre à l'arrivée de la requête.
if (import.meta.env.DEV && HERO_FIRST.id !== HERO_CLIP_IDS[0]) {
  console.warn(
    `[Home] HERO_FIRST.id (${HERO_FIRST.id}) ≠ HERO_CLIP_IDS[0] (${HERO_CLIP_IDS[0]}). ` +
    'Corriger src/data/heroClips.js puis relancer `node scripts/hero-poster.mjs`.',
  )
}

// Vignette d'attente : les mêmes boîtes qu'une vignette pleine, pour que la
// rangée occupe sa place définitive avant l'arrivée des données.
function SkeletonCard() {
  return (
    <span className={styles.card} aria-hidden="true">
      <span className={styles.cardMedia} />
      <span className={styles.skelName} />
      <span className={styles.skelSub} />
    </span>
  )
}

// Vignette d'une figure : le clip tourne en muet au survol (desktop) ou dès
// que la carte est franchement à l'écran (tactile). Le poster n'est demandé que
// lorsque la carte approche : sans ça, une rangée déclenche dix téléchargements.
function PreviewCard({ figure, clip }) {
  const ref = useRef(null)
  const vidRef = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el || !clip) return
    const tactile = window.matchMedia('(hover: none)').matches
    const io = new IntersectionObserver(([e]) => {
      const v = vidRef.current
      if (!v) return
      if (e.isIntersecting) {
        if (v.preload === 'none') { v.preload = 'metadata'; v.load() }
        if (tactile && !reducedMotion()) { v.preload = 'auto'; v.play().catch(() => {}) }
      } else if (tactile && !v.paused) {
        v.pause()
      }
    }, { rootMargin: '300px', threshold: tactile ? 0.6 : 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [clip])

  const hoverPlay = () => {
    const v = vidRef.current
    if (!v || reducedMotion()) return
    v.preload = 'auto'
    v.play().catch(() => {})
  }
  const hoverStop = () => {
    const v = vidRef.current
    if (!v) return
    v.pause()
    try { v.currentTime = 0.1 } catch { /* pas encore seekable */ }
  }

  return (
    <Link
      to={`/figures/${figure.slug}`}
      className={styles.card}
      ref={ref}
      onMouseEnter={hoverPlay}
      onMouseLeave={hoverStop}
    >
      <span className={styles.cardMedia}>
        {clip ? (
          <video
            ref={vidRef}
            src={`${clip.url}#t=0.1`}
            muted loop playsInline preload="none"
            aria-hidden="true"
          />
        ) : (
          <span className={styles.cardNoClip}>{'\u2014'}</span>
        )}
      </span>
      <span className={styles.cardName}>{figure.name}</span>
      <span className={styles.cardSub}>
        {[figure.category_name, clip?.creator].filter(Boolean).join(' · ')}
      </span>
    </Link>
  )
}

// Bandeau vers un site ami, en bas de page.
function PartnerBanner({ href, logo, title, text, button }) {
  return (
    <a
      href={externalUrl(href, { ref: true })}
      target="_blank"
      rel="noopener noreferrer"
      className={styles.partnerBanner}
    >
      {logo}
      <div className={styles.partnerBody}>
        <p className={styles.partnerTitle}>{title}</p>
        <p className={styles.partnerText}>{text}</p>
      </div>
      <span className={styles.partnerBtn}>
        {button} <Icon name="arrow-right" size={15} />
      </span>
    </a>
  )
}

export default function Home() {
  const [query, setQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)
  const [searchAttempt, setSearchAttempt] = useState(0)
  const [mostViewed, setMostViewed] = useState([])
  const [videos, setVideos] = useState([])
  const [stats, setStats] = useState(null)
  // La couverture démarre sur le clip figé dans `heroClips`, sans attendre la
  // requête : c'est le plus grand élément de la page, donc son LCP. La requête
  // ne fait ensuite qu'y ajouter la légende et la suite de la rotation.
  const [hero, setHero] = useState(() => [{
    id: HERO_FIRST.id,
    url: storageUrl(HERO_FIRST.path),
    poster: HERO_FIRST.poster,
    creator: null,
    creatorUrl: null,
    figure: null,
  }])
  const [heroIdx, setHeroIdx] = useState(0)
  // clip d'illustration par figure, pour les vignettes des deux rangées
  const [clips, setClips] = useState({})
  // Les deux rangées gardent leur place en aplat tant qu'on ne sait pas si
  // elles auront du contenu (cf. SkeletonCard).
  const [rowsLoading, setRowsLoading] = useState(true)
  const heroRefs = useRef([])
  // Garde-fou de dev : le poster doit avoir EXACTEMENT le format d'affichage du
  // clip qu'il précède, sinon `object-fit: cover` les recadre différemment et la
  // vidéo « saute » en prenant le relais. Le piège est qu'un clip peut être codé
  // avec des pixels non carrés (SAR) — celui d'ouverture est codé 720×720 mais
  // s'affiche en 720×960 —, donc la trame codée ne dit pas le format à l'œil.
  // Le contrôle porte sur le rendu, pas sur les fichiers.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const el = heroRefs.current[0]
    if (!el) return
    const verifier = () => {
      if (!el.videoWidth) return
      const img = new Image()
      img.onload = () => {
        const clip = el.videoWidth / el.videoHeight
        const poster = img.naturalWidth / img.naturalHeight
        if (Math.abs(clip - poster) > 0.01) {
          console.warn(
            `[Home] Le poster (${img.naturalWidth}×${img.naturalHeight}, ${poster.toFixed(3)}) ` +
            `n'a pas le format du clip d'ouverture (${el.videoWidth}×${el.videoHeight}, ${clip.toFixed(3)}). ` +
            'Relancer `node scripts/hero-poster.mjs`.',
          )
        }
      }
      img.src = HERO_FIRST.poster
    }
    el.addEventListener('loadedmetadata', verifier)
    verifier()
    return () => el.removeEventListener('loadedmetadata', verifier)
  }, [])
  // Dernier clip effectivement lancé, pour ne rembobiner que sur un vrai
  // changement — l'effet de lecture se rejoue aussi quand la liste s'allonge.
  const dernierIdx = useRef(-1)
  const modulesRef = useRef(null)
  const tr = useT()

  // Dès la première frappe, la page bascule en mode recherche : la couverture
  // se replie en bandeau et les résultats prennent la place du sommaire.
  const hasQuery = query.trim().length > 0

  // Couverture à l'arrêt : choix du visiteur s'il en a fait un, sinon le réglage
  // système « réduire les animations ».
  const { lang } = useLanguage()
  const sobre = useReducedMotion()
  const [pauseChoisie, setPauseChoisie] = useState(null)
  const heroPaused = pauseChoisie ?? sobre
  const heroStopped = hasQuery || heroPaused

  // Les blocs de rubrique s'animent au défilement. Sur Chrome et Safari c'est
  // du CSS pur (`animation-timeline: view()`, cf. Home.module.css) ; ce hook ne
  // fait quelque chose que sur les moteurs qui ne l'ont pas encore, Firefox
  // aujourd'hui. La `<nav>` n'est montée qu'en dehors d'une recherche.
  useScrollDrive(modulesRef, !hasQuery)

  // La couverture se replie sous la navbar : on revient en haut pour que la
  // barre de recherche et ses résultats soient dans le champ de vision. Un
  // repositionnement instantané, pas `smooth` : la couverture qui change de
  // hauteur sous l'animation la ferait annuler par le navigateur.
  useEffect(() => {
    if (hasQuery && window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'auto' })
  }, [hasQuery])

  useEffect(() => {
    supabase.rpc('home_stats').then(({ data }) => {
      const row = data?.[0]
      if (!row) return
      const total = row.total_figures
      const pct = total > 0 ? Math.round((row.figures_with_video / total) * 100) : 0
      setStats({ total, pct })
    })

    // Les deux rangées. On demande aux RPC bien plus de figures que les ROW_MAX
    // affichées : les vignettes ont besoin d'un fichier uploadé, or une figure
    // peut n'avoir que des vidéos YouTube ou Instagram. On filtre ensuite sur
    // celles qui ont un clip jouable et on complète avec les suivantes, dans
    // l'ordre rendu par la RPC.
    ;(async () => {
      try {
        const [mv, rv] = await Promise.all([
          supabase.rpc('most_viewed_figures', { days: 30, lim: ROW_POOL }),
          supabase.rpc('recent_video_figures', { lim: ROW_POOL }),
        ])
        const most = mv.data || []
        const recent = rv.data || []

        const ids = [...new Set([...most, ...recent].map(f => f.id))]
        if (!ids.length) return
        const { data: vids } = await supabase
          .from('videos')
          .select('figure_id, file_path, creator_name, sort_order')
          .in('figure_id', ids)
          .not('file_path', 'is', null)
          .eq('takedown_requested', false)
          .order('sort_order')
        const map = {}
        for (const v of vids || []) {
          if (!map[v.figure_id]) map[v.figure_id] = { url: storageUrl(v.file_path), creator: v.creator_name }
        }
        setClips(map)
        const jouables = list => list.filter(f => map[f.id]).slice(0, ROW_MAX)
        setMostViewed(jouables(most))
        setVideos(jouables(recent))
      } finally {
        // Quoi qu'il arrive les rangées cessent d'être en attente : sinon les
        // vignettes en aplat resteraient à l'écran indéfiniment.
        setRowsLoading(false)
      }
    })()

    // Couverture : une requête groupée sur les ids de `heroClips`. Elle rapporte
    // le chemin du fichier ET de quoi légender (auteur·ice + figure liée), ce
    // qu'un dossier Storage ne permettrait pas.
    ;(async () => {
      const { data: vids } = await supabase
        .from('videos')
        .select('id, figure_id, file_path, creator_name, creator_url')
        .in('id', HERO_CLIP_IDS)
        .eq('takedown_requested', false)
      if (!vids?.length) return
      const { data: figs } = await supabase
        .from('figures_card')
        .select('id, name, slug')
        .in('id', [...new Set(vids.map(v => v.figure_id))])
      const byFig = new Map((figs || []).map(f => [f.id, f]))
      // On restitue l'ordre déclaré dans heroClips, que le `in()` ne garantit pas.
      const ordered = HERO_CLIP_IDS
        .map(id => vids.find(v => v.id === id))
        .filter(v => v && v.file_path)
        .map(v => ({
          id: v.id,
          url: storageUrl(v.file_path),
          // Seul le clip d'ouverture a un poster : les suivants se révèlent en
          // fondu par-dessus le précédent, il n'y a jamais de fond à couvrir.
          poster: v.id === HERO_FIRST.id ? HERO_FIRST.poster : null,
          creator: v.creator_name,
          creatorUrl: v.creator_url,
          figure: byFig.get(v.figure_id) || null,
        }))
      setHero(ordered)
    })()
  }, [])

  // Rotation de la couverture : chaque clip est joué en entier, on passe au
  // suivant sur `ended`. D'où l'absence de `loop` dès qu'il y en a plusieurs —
  // un clip bouclé ne déclencherait jamais l'événement.
  const nextClip = useCallback(() => {
    setHeroIdx(i => (hero.length ? (i + 1) % hero.length : 0))
  }, [hero.length])

  // Le clip courant repart de zéro et joue. Le sortant, lui, N'EST PAS mis en
  // pause tout de suite : il continue de tourner sous le fondu, sans quoi on
  // verrait son image figée pendant toute la transition — c'était le défaut.
  // Il n'est arrêté qu'une fois hors de vue, pour libérer le décodage.
  //
  // En mode recherche, la couverture n'est plus qu'un bandeau derrière la barre
  // et la rotation est en veille : on arrête tout plutôt que de laisser des
  // vidéos se décoder sous les résultats.
  useEffect(() => {
    if (!hero.length) return
    if (heroStopped) {
      heroRefs.current.forEach(el => { if (el && !el.paused) el.pause() })
      return
    }
    const actif = heroRefs.current[heroIdx]
    if (actif) {
      // Rembobinage sur un VRAI changement de clip seulement. L'effet se rejoue
      // aussi quand la requête complète la liste (`hero.length` passe de 1 à N,
      // le clip d'ouverture étant monté d'avance) : rembobiner là couperait la
      // lecture en cours sous les yeux du visiteur.
      if (dernierIdx.current !== heroIdx) {
        try { actif.currentTime = 0 } catch { /* pas encore seekable */ }
      }
      actif.play().catch(() => {})
    }
    dernierIdx.current = heroIdx
    const t = setTimeout(() => {
      heroRefs.current.forEach((el, i) => {
        if (el && i !== heroIdx && !el.paused) el.pause()
      })
    }, HOLD_MS + 150)
    return () => clearTimeout(t)
  }, [heroIdx, hero.length, heroStopped])

  // Bascule anticipée. On n'attend pas `ended` : à ce moment-là le clip est
  // déjà arrêté sur sa dernière image, et le fondu se jouerait sur un arrêt sur
  // image. On surveille donc la position de lecture. `timeupdate` plutôt qu'un
  // minuteur calculé sur la durée : il suit la lecture réelle et ne dérive pas
  // si le clip se met à bufferiser.
  useEffect(() => {
    if (hero.length < 2 || heroStopped) return
    const el = heroRefs.current[heroIdx]
    if (!el) return
    let bascule = false
    const surveille = () => {
      if (bascule) return
      const { duration, currentTime } = el
      if (!Number.isFinite(duration) || duration <= 0) return
      // Clip trop court pour une anticipation d'une seconde : on la réduit
      // plutôt que de basculer dès les premières images.
      const avance = Math.min(LEAD_MS / 1000, duration / 3)
      if (duration - currentTime <= avance) {
        bascule = true
        nextClip()
      }
    }
    el.addEventListener('timeupdate', surveille)
    return () => el.removeEventListener('timeupdate', surveille)
  }, [heroIdx, hero.length, heroStopped, nextClip])

  // Filet de sécurité : un clip dont les métadonnées ne chargent pas n'émettrait
  // jamais `ended` et figerait la rotation. Le minuteur est suspendu quand
  // l'onglet passe en arrière-plan — le navigateur y met déjà les vidéos en
  // pause, la rotation défilerait donc dans le vide.
  useEffect(() => {
    if (hero.length < 2 || heroStopped) return
    let t
    const arm = () => {
      clearTimeout(t)
      if (!document.hidden) t = setTimeout(nextClip, CLIP_MAX_MS)
    }
    // Au retour au premier plan, on relance le clip courant : le navigateur
    // l'a mis en pause, il ne repartirait pas seul.
    const onVisible = () => {
      arm()
      if (!document.hidden) heroRefs.current[heroIdx]?.play().catch(() => {})
    }
    arm()
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [heroIdx, hero.length, heroStopped, nextClip])

  useEffect(() => {
    const q = query.trim()
    // Une réponse lente ne doit pas écraser celle d'une frappe plus récente.
    let perimee = false
    const timer = setTimeout(async () => {
      if (!q) { setSearchResults(null); setSearching(false); setSearchFailed(false); return }
      setSearching(true)
      const data = await searchFigures(q).catch(() => null)
      if (perimee) return
      setSearchResults(data)
      setSearchFailed(!data)
      setSearching(false)
    }, q ? 250 : 0)
    return () => { perimee = true; clearTimeout(timer) }
  }, [query, searchAttempt])


  const modules = [
    { to: '/figures', img: 'Catalogue', title: tr.tileCatalogTitle, sub: tr.tileCatalogSub },
    { to: '/quiz',    img: 'Quiz',      title: tr.tileQuizTitle,    sub: tr.tileQuizSub    },
    { to: '/competitions',      img: 'Competitions', title: tr.tileCompetitionsTitle, sub: tr.tileCompetitionsSub },
    // `fallbackImg` : tant que `Camps.jpg` n'est pas déposé dans le bucket, la
    // tuile reprend l'image des compétitions plutôt que d'afficher une image cassée.
    { to: '/wake-camps',             img: 'Camps', fallbackImg: 'Competitions', title: tr.tileCampsTitle, sub: tr.tileCampsSub },
    { to: '/composition',       img: 'Compo',     title: tr.tileCompoTitle,   sub: tr.tileCompoSub   },
    { to: '/entrainement-juge', img: 'Juge',      title: tr.tileJudgeTitle,   sub: tr.tileJudgeSub   },
  ]

  const current = hero[heroIdx]

  return (
    <div className={styles.page}>
      <SEO
        titleFr="WakeRef"
        titleEn="WakeRef"
        descriptionFr="Référentiel complet des figures de wakeboard, wakeskate et wakeboard assis."
        descriptionEn="Complete wakeboard, wakeskate and seated wakeboard tricks reference."
        path="/"
      />

      {/* ── Couverture plein écran ── */}
      <header className={`${styles.hero} ${hasQuery ? styles.heroSearching : ''}`}>
        {hero.map((c, i) => (
          <video
            key={c.id}
            ref={el => { heroRefs.current[i] = el }}
            className={`${styles.heroVid} ${i === heroIdx ? styles.heroVidOn : ''}`}
            src={c.url}
            /* Première image du clip d'ouverture, servie depuis public/ et
               préchargée dans index.html : elle couvre l'écran le temps que la
               vidéo ait de quoi afficher, au lieu de l'aplat sombre du hero. */
            poster={c.poster || undefined}
            muted playsInline
            /* `autoPlay` en plus de l'appel à play() dans l'effet : selon l'état
               de l'onglet, la lecture programmatique peut être refusée alors que
               la lecture déclarative passe. Les deux se complètent. */
            autoPlay={i === heroIdx && !heroPaused}
            loop={hero.length < 2}
            /* Filet seulement : la bascule normale a lieu avant la fin. La
               garde sur `heroIdx` empêche le clip SORTANT — qui finit sa
               lecture sous le fondu — de faire avancer une seconde fois. */
            onEnded={hero.length > 1 && i === heroIdx ? nextClip : undefined}
            /* seuls le clip courant et le suivant sont chargés */
            preload={i === heroIdx || i === (heroIdx + 1) % hero.length ? 'auto' : 'none'}
            aria-hidden="true"
          />
        ))}
        <div className={styles.grade} aria-hidden="true" />

        <div className={styles.heroInner}>
          {/* Le wordmark a été retiré d'ici : la navbar l'affiche déjà, centré,
              à 200 px au-dessus. Il ne restait que la répétition — et la mesure
              a montré que c'était en plus la seule moitié lisible, la partie
              informative sortant du voile d'encre latéral. */}
          <p className={styles.kicker}>{tr.heroEyebrow}</p>
          <h1 className={styles.title}>{tr.heroTitle}</h1>

          <div className={styles.searchWrap}>
            <Icon name="search" size={19} />
            <input
              className={styles.searchInput}
              type="text"
              aria-label={tr.searchPlaceholder}
              placeholder={tr.searchPlaceholder}
              value={query}
              onChange={e => setQuery(e.target.value)}
              autoComplete="off"
            />
            {query && (
              <button onClick={() => setQuery('')} className={styles.clearBtn} aria-label={tr.clearSearch}>
                <Icon name="x" size={17} />
              </button>
            )}
          </div>

          {/* Légende du clip en cours : le trick, et qui l'a filmé. Elle vit
              dans le bloc de copie et non en bas d'écran — plus bas, elle
              tomberait dans le fondu vers le papier et deviendrait illisible.
              Sa case, elle, est toujours montée et de hauteur fixe : la légende
              n'arrive qu'après la requête et change à chaque clip, or le bloc
              qui la contient est ancré par le bas — sans case, la colonne
              sautait à l'arrivée des données puis à chaque rotation. */}
          <div className={styles.creditSlot}>
            {current?.figure && !hasQuery && (
              <p className={styles.credit} key={current.id}>
                <Link
                  to={`/figures/${current.figure.slug}`}
                  className={`${styles.tape} ${styles.creditTrick}`}
                >
                  {current.figure.name}
                </Link>
                {current.creator && (
                  <>
                    {current.creatorUrl ? (
                      <a
                        href={externalUrl(current.creatorUrl, { ref: true })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${styles.tape} ${styles.creditBy}`}
                      >{current.creator}</a>
                    ) : (
                      <span className={`${styles.tape} ${styles.creditBy}`}>{current.creator}</span>
                    )}
                  </>
                )}
              </p>
            )}
          </div>
        </div>


        {/* L'invite à défiler n'a plus de sens quand la couverture est repliée
            en bandeau : sous elle il n'y a plus une page, mais des résultats. */}
        {!hasQuery && (
          <div className={styles.down} aria-hidden="true">
            <span>Scroll</span><i />
          </div>
        )}
        {!hasQuery && (
          <MediaToggle
            paused={heroPaused}
            onToggle={() => setPauseChoisie(!heroPaused)}
            className={styles.heroToggle}
          />
        )}
      </header>

      <div className="page-container">
        <p className="sr-only" role="status">
          {hasQuery && !searching && searchResults
            ? (searchResults.length ? tr.figureCount(searchResults.length) : tr.noResults(query))
            : ''}
        </p>
        {hasQuery && (
          <div className={styles.results}>
            {searching && <Spinner />}
            {!searching && searchFailed && (
              <LoadError className={styles.empty} text={tr.loadError} onRetry={() => setSearchAttempt(n => n + 1)} />
            )}
            {!searching && searchResults?.length === 0 && (
              <p className={styles.empty}>{tr.noResults(query)}</p>
            )}
            {!searching && searchResults?.length > 0 && (
              <div className={styles.list}>
                {searchResults.map((f, i) => <FigureCard key={f.id} figure={f} index={i} />)}
              </div>
            )}
          </div>
        )}

        {!hasQuery && (
          <>
            {/* ── Les modules, en blocs empilés qui alternent ── */}
            <nav ref={modulesRef} className={styles.modules} aria-label={tr.summary}>
              {modules.map((m, i) => (
                <Link key={m.to} to={m.to} className={styles.mod}>
                  <span className={styles.modImg}>
                    <img
                      src={storageUrl(`${MODULE_IMAGE_DIR}/${m.img}.jpg`)}
                      alt=""
                      loading="lazy"
                      // Un seul repli, marqué sur l'élément : `onerror = null` ne
                      // retire pas le gestionnaire de React, et une image de repli
                      // absente elle aussi bouclerait sans ce garde.
                      onError={m.fallbackImg ? (e) => {
                        const img = e.currentTarget
                        if (img.dataset.fallback) return
                        img.dataset.fallback = '1'
                        img.src = storageUrl(`${MODULE_IMAGE_DIR}/${m.fallbackImg}.jpg`)
                      } : undefined}
                    />
                  </span>
                  <span className={styles.modBody}>
                    <span className={styles.modNum}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={styles.modTitle}>{m.title}</span>
                    <span className={styles.modText}>{m.sub}</span>
                    <span className={styles.modGo}>{tr.open} <Icon name="arrow-right" size={15} /></span>
                  </span>
                </Link>
              ))}
            </nav>

            {(rowsLoading || mostViewed.length > 0) && (
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h2 className={styles.sectionTitle}>{tr.mostViewedFigures}</h2>
                  <Link to="/figures" className={styles.seeAll}>{tr.seeAll} <Icon name="arrow-right" size={14} /></Link>
                </div>
                <div className={styles.rail}>
                  {rowsLoading
                    ? Array.from({ length: ROW_MAX }, (_, i) => <SkeletonCard key={i} />)
                    : mostViewed.map(f => <PreviewCard key={f.id} figure={f} clip={clips[f.id]} />)}
                </div>
              </section>
            )}

            {(rowsLoading || videos.length > 0) && (
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h2 className={styles.sectionTitle}>{tr.recentVideos}</h2>
                  <Link to="/figures" className={styles.seeAll}>{tr.seeAll} <Icon name="arrow-right" size={14} /></Link>
                </div>
                <div className={styles.rail}>
                  {rowsLoading
                    ? Array.from({ length: ROW_MAX }, (_, i) => <SkeletonCard key={i} />)
                    : videos.map(f => <PreviewCard key={f.id} figure={f} clip={clips[f.id]} />)}
                </div>
              </section>
            )}

            <section className={styles.cta}>
              <div className={styles.ctaBody}>
                <h2 className={styles.ctaTitle}>{tr.ctaTitle}</h2>
                <p className={styles.ctaText}>{tr.ctaText}</p>
                <Link to="/submit" className={`btn btn-submit ${styles.ctaBtn}`}>
                  <Icon name="upload" size={16} /> {tr.ctaButton}
                </Link>
              </div>
              {}
              <div className={styles.ctaStats}>
                <div className={styles.ctaStat}>
                  <span className={styles.ctaNum}>{stats ? stats.total : '\u00a0'}</span>
                  <span className={styles.ctaLabel}>{tr.ctaFiguresLabel}</span>
                </div>
                <div className={styles.ctaStat}>
                  <span className={styles.ctaNum}>{stats ? new Intl.NumberFormat(lang, { style: 'percent' }).format(stats.pct / 100) : '\u00a0'}</span>
                  <span className={styles.ctaLabel}>{tr.ctaVideosLabel}</span>
                </div>
              </div>
            </section>

            <PartnerBanner
              href="https://www.worldcabletricks.com/"
              logo={<img src="/wct-logo.png" alt="World Cable Tricks" width={48} height={48} loading="lazy" className={styles.partnerLogo} />}
              title={tr.wctTitle}
              text={tr.wctText}
              button={tr.wctButton}
            />
            <PartnerBanner
              href={lang === 'en' ? 'https://wakeon.fr/en/wakeon-game' : 'https://wakeon.fr/wakeon-game'}
              logo={<img src="/wakeon-logo.svg" alt="Wakeon" width={48} height={48} loading="lazy" className={styles.partnerLogo} />}
              title={tr.wakeonTitle}
              text={tr.wakeonText}
              button={tr.wakeonButton}
            />
            <PartnerBanner
              href="https://getplaque.app/"
              logo={<img src="/plaque-logo.svg" alt="PLAQUÉ" width={64} height={64} loading="lazy" className={`${styles.partnerLogo} ${styles.partnerLogoWide}`} />}
              title={tr.plaqueTitle}
              text={tr.plaqueText}
              button={tr.plaqueButton}
            />
          </>
        )}
      </div>
    </div>
  )
}
