import { useState, useEffect, useEffectEvent, useMemo, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n/useT'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useToast } from '../hooks/useToast'
import ToastContainer from '../components/Toast'
import Icon from '../components/Icon'
import SEO from '../components/SEO'
import RunSaisie from '../components/RunSaisie'
import { GRIDS, GRID_OPTIONS, SCORING_SLUGS, computeScore, serializeEntry } from '../lib/compoGrids'
import { writeStorage } from '../lib/storage'
import styles from './Compo.module.css'

const STORAGE_KEY = 'wakeref_compo'

const loadStored = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    return {
      name: data.name || '',
      entries: data.entries || [],
      jibPasses: data.jibPasses || [],
      otherEntries: data.otherEntries || [],
      gridKey: data.gridKey || 'wakeboard',
    }
  } catch {
    return null
  }
}

// Short id for shareable run links (8 chars, base36).
const shortId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, b => (b % 36).toString(36)).join('')
}

const EMPTY_RUN = { entries: [], jibPasses: [], otherEntries: [] }

const countItems = (r) => r.entries.length + r.jibPasses.length + r.otherEntries.length

const signature = (name, run, gridKey) => JSON.stringify({
  name, entries: run.entries, jibPasses: run.jibPasses, otherEntries: run.otherEntries, gridKey,
})

// ── Main ─────────────────────────────────────────────────────
// Remontage par `key` : passer d'un run partagé à `/composition` doit relire le
// brouillon, pas hériter du run affiché.
export default function CompoRoute() {
  const { id } = useParams()
  return <Compo key={id ?? 'draft'} id={id} />
}

function Compo({ id }) {
  const tr = useT()
  const navigate = useNavigate()
  const { toasts, toast, dismiss } = useToast()
  const [draft] = useState(loadStored)
  const hasDraft = !!draft && countItems(draft) > 0
  // Un run partagé ne part pas du brouillon, il s'affiche à côté de lui.
  const stored = id ? null : draft
  const [name, setName]               = useState(stored?.name || '')
  // Données du run regroupées : <RunSaisie> est contrôlé via value/onChange ;
  // un objet unique permet des mises à jour fonctionnelles correctes (undo).
  const [run, setRun] = useState(() => ({
    entries: stored?.entries || [],
    jibPasses: stored?.jibPasses || [],
    otherEntries: stored?.otherEntries || [],
  }))
  const [gridKey, setGridKey]         = useState(stored?.gridKey || 'wakeboard')
  const [saving, setSaving]           = useState(false)
  const [savedId, setSavedId]         = useState(null) // id of the run once saved → share link
  const [savedSig, setSavedSig]       = useState(null) // content signature the saved link belongs to
  const [showSave, setShowSave]       = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false) // score breakdown fold (mobile only)
  // Bumpé par resetCompo pour remonter <RunSaisie> et purger sa saisie en cours.
  const [resetNonce, setResetNonce]   = useState(0)
  // Contenu du run partagé tel que reçu : sert à savoir s'il a été modifié.
  const [sharedSig, setSharedSig]     = useState(() => signature('', EMPTY_RUN, 'wakeboard'))
  // Même seuil que Compo.module.css : le détail ne se replie que sous 700px.
  const foldable = useMediaQuery('(max-width: 700px)')
  const undoResetRef = useRef(null) // toast « Annuler » de l'effacement en cours

  // Grille active : pilote la couleur de discipline et le verrouillage du
  // sélecteur (le changement de discipline est bloqué dès qu'un item existe).
  const activeGrid = GRIDS[gridKey] || GRIDS.wakeboard

  const itemCount = countItems(run)

  // Minimal snapshot of the run — persisted to localStorage and used to tell
  // whether a previously generated share link still matches the current content.
  const snapshot = useMemo(() => signature(name, run, gridKey), [name, run, gridKey])

  // Persist the composition so an accidental refresh doesn't lose it.
  // Un run partagé n'écrase jamais un brouillon existant ; sans brouillon, il ne
  // le devient qu'une fois modifié.
  const persist = !id || (!hasDraft && snapshot !== sharedSig)
  useEffect(() => {
    if (persist) writeStorage(STORAGE_KEY, snapshot)
  }, [snapshot, persist])

  // The share link is stale as soon as the content drifts from what was saved,
  // so it's derived (not reset via an effect).
  const linkValid = savedId !== null && savedSig === snapshot

  // Hors des dépendances du chargement ci-dessous : avec `tr` dedans, changer de
  // langue rechargeait le run partagé et écrasait les modifications en cours.
  const onSharedRun = useEffectEvent(({ data, error }) => {
    if (error || !data) { toast(tr.compoLoadError, 'error'); return }
    const d = data.data || {}
    const shared = {
      entries: d.entries || [],
      jibPasses: d.jibPasses || [],
      otherEntries: d.otherEntries || [],
    }
    const sharedName = data.name || ''
    const sharedGrid = d.gridKey || 'wakeboard'
    setName(sharedName)
    setRun(shared)
    setGridKey(sharedGrid)
    setSharedSig(signature(sharedName, shared, sharedGrid))
    if (hasDraft) {
      toast(tr.compoDraftKept, 'info', {
        actionLabel: tr.compoDraftResume,
        onAction: () => navigate('/composition'),
        duration: 8000,
      })
    }
  })

  // Load a saved run when the URL carries an id (/composition/:id)
  useEffect(() => {
    if (!id) return
    let cancelled = false
    ;(async () => {
      const res = await supabase
        .rpc('get_composition', { cid: id })
        .single()
      if (!cancelled) onSharedRun(res)
    })()
    return () => { cancelled = true }
  }, [id])

  // Garde-fou dev : alerte si un slug référencé par la grille a dérivé en base
  // (renommage admin) — l'item de score deviendrait sinon muet sans erreur.
  // Réservé au dev : ne rentre pas dans le bundle de prod.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const slugs = Object.values(SCORING_SLUGS)
    ;(async () => {
      const { data } = await supabase.from('figures').select('slug').in('slug', slugs)
      const present = new Set((data || []).map(f => f.slug))
      const missing = slugs.filter(s => !present.has(s))
      if (missing.length) console.warn('[compo] slugs de scoring absents en base:', missing)
    })()
  }, [])

  const resetCompo = () => {
    const before = { name, run, gridKey, savedId }
    setName('')
    setRun(EMPTY_RUN)
    setShowSave(false)
    setSavedId(null)
    setResetNonce(n => n + 1)
    undoResetRef.current = toast(tr.compoCleared, 'info', {
      actionLabel: tr.undo,
      onAction: () => {
        setName(before.name)
        setRun(before.run)
        setGridKey(before.gridKey)
        setSavedId(before.savedId)
      },
      duration: 6000,
    })
  }

  // Dès qu'un nouveau run commence, « Annuler » l'écraserait : on le retire.
  const editRun = (update) => {
    if (undoResetRef.current !== null) {
      dismiss(undoResetRef.current)
      undoResetRef.current = null
    }
    setRun(update)
  }

  // Changement de grille : on garde les figures saisies (donnée agnostique) mais
  // la saisie en cours est purgée par le remount de <RunSaisie> (key=gridKey).
  // Garde-fou : on n'autorise pas de changer de discipline avec des figures déjà
  // saisies (un run ne mélange pas les disciplines) ; le switch de niveau au sein
  // d'une même discipline (seated MP1↔MP5) reste permis.
  const changeGrid = (key) => {
    if (itemCount && (GRIDS[key]?.discipline || 'wakeboard') !== activeGrid.discipline) return
    setGridKey(key)
  }

  const { scored, score20, grid } = computeScore(run.entries, run.jibPasses, gridKey)

  const saveRun = async () => {
    setSaving(true)
    const newId = shortId()
    const { error } = await supabase.from('compositions').insert({
      id: newId,
      name: name.trim() || null,
      score: score20,
      data: {
        entries: run.entries.map(serializeEntry),
        jibPasses: run.jibPasses,
        otherEntries: run.otherEntries,
        gridKey,
      },
    })
    setSaving(false)
    if (error) { toast(tr.compoSaveError, 'error'); return }
    setSavedId(newId)
    setSavedSig(snapshot)
    setShowSave(false)
  }

  const shareUrl = savedId ? `${window.location.origin}/composition/${savedId}` : ''
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl)
      toast(tr.copied, 'success')
    } catch { /* ignore */ }
  }

  // Glow the save button once the run is worth keeping (3+ tricks), but not when
  // it's already saved/unchanged or the save panel is already open.
  const ScoreHeader = foldable ? 'button' : 'div'
  const showSaveHint = itemCount >= 3 && !linkValid && !showSave

  return (
    <div className={styles.page}>
      <SEO
        titleFr="Composition de run"
        titleEn="Run composition"
        descriptionFr="Compose ton run (wakeboard, wakeskate, wakeboard assis) et calcule ton score."
        descriptionEn="Build your run (wakeboard, wakeskate, seated) and compute your score."
        path="/composition"
      />
      <ToastContainer toasts={toasts} />
      <div className={styles.layout}>

        <div className={styles.left}>
          <div className={styles.headerRow}>
            <h1 className={styles.title}>{tr.compoTitle}</h1>
            {itemCount > 0 && (
              <div className={styles.headerActions}>
                <button
                  className={`btn btn-primary btn-sm ${showSaveHint ? styles.savePulse : ''}`}
                  onClick={() => { setShowSave(true); setSavedId(null) }}
                >
                  {tr.compoSave}
                </button>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={resetCompo}
                >
                  {tr.compoReset}
                </button>
              </div>
            )}
          </div>

          {/* Sélecteur de grille (discipline / niveau) — les autres disciplines
              sont verrouillées dès qu'une figure est saisie. */}
          <div className={styles.gridSelect}>
            {GRID_OPTIONS.map(key => {
              const locked = itemCount > 0 && GRIDS[key].discipline !== activeGrid.discipline
              return (
                <button
                  key={key}
                  className={`${styles.gridTab} ${gridKey === key ? styles.gridTabActive : ''}`}
                  aria-pressed={gridKey === key}
                  onClick={() => changeGrid(key)}
                  disabled={locked}
                  title={locked ? tr.compoGridLocked : undefined}
                >
                  {tr.compoGrids?.[key] || key}
                </button>
              )
            })}
          </div>

          {showSaveHint && (
            <p className={styles.saveHintLine}>{tr.compoSaveHint}</p>
          )}

          {/* Panneau de sauvegarde */}
          {showSave && (
            <div className={styles.savePanel}>
              <label className={styles.saveLabel} htmlFor="compo-name">{tr.compoNameLabel}</label>
              <input
                id="compo-name"
                className="input"
                type="text"
                maxLength={80}
                placeholder={tr.compoNamePlaceholder}
                value={name}
                onChange={e => setName(e.target.value)}
                autoComplete="off"
                autoFocus
                onKeyDown={e => { if (e.key === 'Enter' && !saving) saveRun() }}
              />
              <div className={styles.saveActions}>
                <button className="btn btn-ghost btn-sm" onClick={() => setShowSave(false)}>{tr.cancel}</button>
                <button className="btn btn-primary btn-sm" disabled={saving} onClick={saveRun}>
                  {saving ? tr.compoSaving : tr.compoSaveConfirm}
                </button>
              </div>
            </div>
          )}

          {/* Lien de partage après sauvegarde */}
          {linkValid && (
            <div className={styles.sharePanel} role="status">
              <p className={styles.shareTitle}>{tr.compoSavedTitle}</p>
              <div className={styles.shareRow}>
                <input className="input" type="text" aria-label={tr.compoShareLabel} value={shareUrl} readOnly onFocus={e => e.target.select()} />
                <button className="btn btn-primary btn-sm" onClick={copyLink}>{tr.compoCopyLink}</button>
              </div>
            </div>
          )}

          {/* Saisie du run (réutilisable, sans calcul de score) */}
          <RunSaisie
            key={`${gridKey}-${resetNonce}`}
            gridKey={gridKey}
            value={run}
            onChange={editRun}
            toast={toast}
          />
        </div>

        {/* Score */}
        <div className={styles.right}>
          {/* En-tête de discipline : signe le run dans la couleur de la grille. */}
          <span className={styles.disciplineTag}>{tr.compoGrids?.[gridKey] || gridKey}</span>
          <ScoreHeader
            className={styles.scoreHeader}
            {...(foldable && {
              type: 'button',
              onClick: () => setDetailsOpen(o => !o),
              'aria-expanded': detailsOpen,
            })}
          >
            <span className={styles.scoreTotal}>{score20}</span>
            <span className={styles.scoreMax}>/20</span>
            <Icon
              name="chevron-right"
              className={`${styles.scoreToggle} ${detailsOpen ? styles.scoreToggleOpen : ''}`}
            />
          </ScoreHeader>
          <div className={`${styles.scoreDetails} ${detailsOpen ? '' : styles.scoreDetailsCollapsed}`}>
            {grid.map(({ section, items }) => (
              <div key={section} className={styles.scoreSection}>
                <p className={styles.scoreSectionTitle}>{tr[section]}</p>
                {items.map(({ key }) => (
                  <div key={key} className={`${styles.scoreItem} ${scored[key] ? styles.scoreItemOn : ''}`}>
                    <span className={styles.scoreItemDot} />
                    <span className={styles.scoreItemLabel}>{tr.compoItems?.[key] || key}</span>
                    <span className={styles.scoreItemPt}>{scored[key] ? '1' : '0'}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  )
}
