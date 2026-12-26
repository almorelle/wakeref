import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { CategoryBadge } from '../components/Badges'
import { useT } from '../i18n/useT'
import { useLocalizedField } from '../contexts/language-context'
import { creatorHandle, externalUrl } from '../lib/url'
import styles from './Quiz.module.css'
import SEO from '../components/SEO'
import Icon from '../components/Icon'
import Spinner from '../components/Spinner'
import MediaToggle from '../components/MediaToggle'
import { useReducedMotion } from '../hooks/useReducedMotion'

// Colonnes explicites : la fiche entière (conseils, arbre de progression…) pèse
// près de quatre fois plus.
const COLS = 'id,name,sport,sports,description,description_en,category_slug,category_name,switch_versions,videos'

// Disciplines d'une figure : `sports[]` (⊇ native) avec repli sur `sport` seul.
function figureSports(f) {
  return (Array.isArray(f.sports) && f.sports.length) ? f.sports : (f.sport ? [f.sport] : [])
}

// Deux figures partagent-elles au moins une discipline ? Garde-fou anti-ambiguïté
// inter-discipline : un extrait de spin wakeboard « HS FS 360 » ne doit pas
// proposer le « FS 360 » propre au wakeboard assis comme distracteur.
function shareDiscipline(a, b) {
  const sa = new Set(figureSports(a))
  return figureSports(b).some(s => sa.has(s))
}

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Vidéo « principale » d'une figure = 1re vidéo uploadée (file_path), dans
// l'ordre sort_order renvoyé par figures_full. C'est celle que le quiz montre.
function mainVideo(figure) {
  const vids = typeof figure.videos === 'string' ? JSON.parse(figure.videos) : figure.videos || []
  return vids.find(v => v.file_path) || null
}

// Cible d'équilibrage de l'échantillonnage par session (#24/#25). 0.5 = parité.
const BALANCE_RATIO = 0.6

// Probabilité de présenter une figure via le nom de sa version switch (quand elle
// en a une). Un extrait ne permet pas de distinguer switch / normal : on réutilise
// donc la vidéo de la figure normale et on relabelise seulement la bonne réponse.
// Voir buildQuiz : la version normale (= figure sélectionnée) reste exclue du pool
// de distracteurs, donc « X » et « Switch X » ne cohabitent jamais dans les options.
const SWITCH_LABEL_PROB = 0.35

// Renvoie soit la figure telle quelle, soit — occasionnellement et si elle a au
// moins une version switch — une copie présentée sous le nom/id de cette version
// switch (vidéo, catégorie et description de la normale conservées).
function maybeSwitchLabel(figure) {
  const switches = typeof figure.switch_versions === 'string'
    ? JSON.parse(figure.switch_versions) : figure.switch_versions || []
  if (!switches.length || Math.random() > SWITCH_LABEL_PROB) return figure
  const sw = switches[Math.floor(Math.random() * switches.length)]
  return { ...figure, id: sw.id, name: sw.name }
}

// Échantillonnage équilibré par session (#25) : on remplit d'abord le groupe
// primaire jusqu'à la cible (BALANCE_RATIO), puis on complète avec le groupe
// secondaire, puis avec les vidéos sans genre renseigné. Best-effort : si un
// pool est trop petit pour la cible, on prend ce qu'on a et on complète. Le
// genre considéré est celui de la vidéo effectivement montrée (mainVideo).
function balancedSample(figures, total) {
  const primary = [], secondary = [], rest = []
  for (const f of figures) {
    const g = mainVideo(f)?.performer_gender
    if (g === 'woman') primary.push(f)
    else if (g === 'man') secondary.push(f)
    else rest.push(f)
  }
  const P = shuffle(primary), S = shuffle(secondary), R = shuffle(rest)
  const out = []
  const quota = Math.round(total * BALANCE_RATIO)
  while (out.length < quota && P.length) out.push(P.pop())
  while (out.length < total && S.length) out.push(S.pop())
  for (const f of [...R, ...P, ...S]) {
    if (out.length >= total) break
    out.push(f)
  }
  return out
}

// Extrait à deviner. Il part seul, sauf si le visiteur l'a mis en pause ou si
// son système demande de réduire les animations.
function QuizVideo({ url, label, paused, onToggle }) {
  const ref = useRef(null)
  useEffect(() => {
    if (paused) ref.current.pause()
    else ref.current.play().catch(() => {})
  }, [paused, url])
  return (
    <>
      <video ref={ref} src={url} autoPlay={!paused} preload="auto" loop muted playsInline className={styles.video} aria-label={label} />
      <MediaToggle paused={paused} onToggle={onToggle} className={styles.videoToggle} />
    </>
  )
}

export default function Quiz() {
  const [allFigures, setAllFigures] = useState([])
  const [questions, setQuestions] = useState([])
  const [idx, setIdx] = useState(0)
  const [score, setScore] = useState(0)
  const [answered, setAnswered] = useState(null)
  const [chosen, setChosen] = useState(null)
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(true)
  const [noVideos, setNoVideos] = useState(false)
  const tr = useT()
  const localize = useLocalizedField()
  const TOTAL = 10
  const sobre = useReducedMotion()
  const [pauseChoisie, setPauseChoisie] = useState(null)
  const videoPaused = pauseChoisie ?? sobre

  useEffect(() => {
    supabase.from('figures_full').select(COLS).eq('is_switch', false).then(({ data }) => {
      if (data) setAllFigures(data)
      setLoading(false)
    })
  }, [])

  const buildQuiz = useCallback(() => {
    const withVideos = allFigures.filter(f => mainVideo(f)) // upload direct uniquement

    if (withVideos.length === 0) {
      setNoVideos(true)
      return
    }
    setNoVideos(false)

    // Sélection à parité garantie, puis mélange de l'ordre d'apparition.
    const selected = shuffle(balancedSample(withVideos, Math.min(TOTAL, withVideos.length)))
    const selectedIds = new Set(selected.map(f => f.id))

    const qs = selected.map(correctRaw => {
      // Distracteurs tirés sur la figure normale, puis la bonne réponse est
      // éventuellement relabelisée en version switch.
      // Contrainte DURE : même discipline que la bonne réponse (anti-ambiguïté
      // inter-discipline). Préférence SOUPLE : même catégorie, repli sinon.
      const sameDisc = allFigures.filter(f => !selectedIds.has(f.id) && shareDiscipline(f, correctRaw))
      const sameCat = sameDisc.filter(f => f.category_slug === correctRaw.category_slug)
      const wrongPool = sameCat.length >= 3 ? sameCat : sameDisc
      const wrongs = shuffle(wrongPool).slice(0, 3)
      const correct = maybeSwitchLabel(correctRaw)
      return { correct, options: shuffle([correct, ...wrongs]) }
    })
    setQuestions(qs); setIdx(0); setScore(0); setAnswered(null); setChosen(null); setDone(false)
  }, [allFigures])

  // Build the initial quiz once figures are loaded. Deferred a tick so the
  // setState isn't synchronous within the effect (avoids a cascading render).
  useEffect(() => {
    if (!allFigures.length) return
    const t = setTimeout(buildQuiz, 0)
    return () => clearTimeout(t)
  }, [allFigures, buildQuiz])

  const answer = (fig) => {
    if (answered) return
    setChosen(fig.id)
    const correct = fig.id === questions[idx].correct.id
    setAnswered(correct ? 'correct' : 'wrong')
    if (correct) setScore(s => s + 1)
  }

  const next = () => {
    if (idx + 1 >= questions.length) { setDone(true); return }
    setIdx(i => i + 1); setAnswered(null); setChosen(null)
  }

  // Raccourcis clavier (desktop) : 1–4 pour répondre, Entrée pour enchaîner.
  useEffect(() => {
    if (done || !questions.length) return
    const onKey = (e) => {
      const tag = e.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (!answered) {
        const n = parseInt(e.key, 10)
        const opt = n >= 1 && n <= 4 ? questions[idx]?.options[n - 1] : null
        if (opt) { e.preventDefault(); answer(opt) }
      } else if (e.key === 'Enter') {
        // Le crédit et le bouton pause gardent leur propre Entrée.
        if (e.target.closest?.('a, [data-media-toggle]')) return
        e.preventDefault(); next()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, questions, idx, answered])

  const getVideoUrl = (figure) => {
    const v = mainVideo(figure)
    if (!v) return null
    const { data } = supabase.storage.from('videos').getPublicUrl(v.file_path)
    return data.publicUrl
  }

  const getCreator = (figure) => {
    const v = mainVideo(figure)
    if (!v) return null
    const handle = creatorHandle(v.creator_url)
    return handle ? { handle, url: v.creator_url } : null
  }

  if (loading) return <Spinner />

  if (noVideos) return (
    <div className="page-container">
      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}>
          <Icon name="video-off" aria-hidden="true" />
        </div>
        <h1 className={styles.emptyTitle}>{tr.quizNoVideosTitle}</h1>
        <p className={styles.emptyText}>{tr.quizNoVideos}</p>
      </div>
    </div>
  )

  if (done) {
    const msgs = tr.quizScoreMsgs
    return (
      <div className="page-container">
        <div className={styles.scorePage}>
          <h1 className="sr-only">{tr.quiz}</h1>
          <div className={styles.scoreCircle}>
            <div className={styles.scoreValue}>
              <span className={styles.scoreNum}>{score}</span>
              <span className={styles.scoreTotal}>/ {questions.length}</span>
            </div>
          </div>
          <p className={styles.scoreMsg}>{msgs[score]}</p>
          <div className={styles.scoreBreakdown}>
            {questions.map((q, i) => (
              <div key={i} className={styles.scoreRow}>
                <span className={styles.scoreFig}>{q.correct.name}</span>
                <CategoryBadge slug={q.correct.category_slug} name={q.correct.category_name} />
              </div>
            ))}
          </div>
          <button className="btn btn-primary" onClick={buildQuiz}>
            <Icon name="refresh" /> {tr.quizReplay}
          </button>
        </div>
      </div>
    )
  }

  if (!questions.length) return <Spinner />

  const q = questions[idx]
  const videoUrl = getVideoUrl(q.correct)
  const creator = getCreator(q.correct)
  const desc = localize(q.correct, 'description') || ''
  const extrait = desc.length > 80 ? `${desc.slice(0, 80).trimEnd()}…` : desc

  return (
    <div className="page-container">
      <SEO
        titleFr="Quiz"
        titleEn="Quiz"
        descriptionFr="Teste tes connaissances sur les figures de wakeboard, wakeskate et wakeboard assis."
        descriptionEn="Test your knowledge of wakeboard, wakeskate and seated wakeboard tricks."
        path="/quiz"
      />
      <div className={styles.quiz}>
        <h1 className={styles.kicker}>{tr.quiz}</h1>
        <div className={styles.progress}>
          {Array.from({ length: questions.length }, (_, i) => (
            <div key={i} className={`${styles.progBar} ${i < idx ? styles.done : i === idx ? styles.current : ''}`} />
          ))}
        </div>
        <div className={styles.counterRow}>
          <CategoryBadge slug={q.correct.category_slug} name={q.correct.category_name} />
          <p className={styles.counter}>{idx + 1} / {questions.length}</p>
        </div>

        <div className={styles.videoWrap}>
          {videoUrl
            ? (
              <div className={styles.videoInner}>
                <QuizVideo
                  url={videoUrl}
                  label={tr.quizVideoAlt}
                  paused={videoPaused}
                  onToggle={() => setPauseChoisie(!videoPaused)}
                />
                {creator && (
                  <a
                    href={externalUrl(creator.url, { ref: true })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.watermark}
                  >
                    @{creator.handle}
                  </a>
                )}
              </div>
            )
            : (
              <div className={styles.videoPlaceholder}>
                <Icon name="player-play" />
                <span>{q.correct.category_name}</span>
              </div>
            )
          }
          {answered && (
            <div className={`${styles.videoOverlay} ${answered === 'correct' ? styles.correct : styles.wrong}`}>
              <Icon name={answered === 'correct' ? 'check' : 'x'} />
            </div>
          )}
        </div>

        <p className={styles.question}>{tr.quizQuestion}</p>

        <div className={styles.options}>
          {q.options.map((opt, i) => {
            let cls = styles.opt
            if (answered) {
              if (opt.id === q.correct.id) cls += ` ${styles.optCorrect}`
              else if (opt.id === chosen) cls += ` ${styles.optWrong}`
              else cls += ` ${styles.optDim}`
            }
            return (
              <button key={opt.id} className={cls} onClick={() => answer(opt)}>
                <span className={styles.optNum} aria-hidden="true">{i + 1}</span>{opt.name}
              </button>
            )
          })}
        </div>

        <p className="sr-only" role="status">
          {answered ? (answered === 'correct' ? tr.quizCorrect : tr.quizWrong)(q.correct.name) : ''}
        </p>
        {answered && (
          <div className={`${styles.feedback} ${answered === 'correct' ? styles.feedbackOk : styles.feedbackKo}`}>
            {answered === 'correct'
              ? <><Icon name="check" /> {tr.quizCorrect(q.correct.name)}</>
              : <><Icon name="x" /> {tr.quizWrong(q.correct.name)}{extrait && ` — ${extrait}`}</>
            }
          </div>
        )}

        {answered && (
          <button className={`btn btn-primary ${styles.nextBtn}`} onClick={next}>
            {idx + 1 < questions.length ? tr.quizNext : tr.quizResult}
          </button>
        )}
      </div>
    </div>
  )
}
