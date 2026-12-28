import { useEffect, useState } from 'react'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { externalUrl } from '../../lib/url'
import Icon from '../../components/Icon'
import AdminPanel from './AdminPanel'
import styles from './AdminTodo.module.css'

/* « À traiter » : tout ce que le public envoie et qui attend une décision —
   retraits, vidéos, compétitions, camps. Un volet par file ; chacun charge ses
   propres lignes, si bien qu'une file en panne ne masque pas les autres.
   `?open=<clé>` (tuiles du dashboard, e-mails d'alerte) n'ouvre que ce volet ;
   sans lui, s'ouvrent ceux où quelque chose attend. */

const formatDate = (d) =>
  new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })

function useQueue(table, select, dateColumn) {
  const [queue, setQueue] = useState({ rows: [], loading: true, failed: false })

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase
        .from(table).select(select).order(dateColumn, { ascending: false })
      if (!cancelled) setQueue({ rows: data || [], loading: false, failed: !!error })
    })()
    return () => { cancelled = true }
  }, [table, select, dateColumn])

  // `select('id')` : une mise à jour filtrée par la RLS ne renvoie pas d'erreur,
  // seulement zéro ligne. Renvoie `true` si la ligne a vraiment changé.
  const update = async (id, patch) => {
    const { data, error } = await supabase.from(table).update(patch).eq('id', id).select('id')
    if (error || !data?.length) return false
    setQueue(q => ({ ...q, rows: q.rows.map(r => (r.id === id ? { ...r, ...patch } : r)) }))
    return true
  }

  return { ...queue, update }
}

const isPendingStatus = (r) => r.status === 'pending'
const isUnhandled = (r) => !r.handled

function QueuePanel({ panelKey, icon, title, desc, queue, isPending = isPendingStatus, renderRow }) {
  const { rows, loading, failed } = queue
  const [searchParams] = useSearchParams()
  const [open, setOpen] = useState(null)

  const pending = rows.filter(isPending)
  const done = rows.filter(r => !isPending(r))

  // Figé une fois au chargement, pas dérivé du compteur : sinon le volet se
  // refermerait sous le curseur au moment de traiter la dernière ligne.
  if (!loading && open === null) {
    const wanted = searchParams.get('open')
    setOpen(failed || (wanted ? wanted === panelKey : pending.length > 0))
  }

  return (
    <AdminPanel
      icon={icon}
      title={title}
      desc={desc}
      count={loading ? '…' : failed ? '—' : pending.length}
      open={!!open}
      onToggle={() => setOpen(o => !o)}
    >
      {loading && <span className="spinner" role="status" aria-label="Chargement" />}
      {failed && <p className={styles.empty}>Chargement impossible pour le moment.</p>}
      {!loading && !failed && pending.length === 0 && (
        <p className={styles.empty}>Rien en attente.</p>
      )}
      {pending.map(r => <div key={r.id} className={styles.row}>{renderRow(r, true)}</div>)}
      {done.length > 0 && (
        <details className={styles.history}>
          <summary>Déjà traités ({done.length})</summary>
          {done.map(r => (
            <div key={r.id} className={`${styles.row} ${styles.done}`}>{renderRow(r, false)}</div>
          ))}
        </details>
      )}
    </AdminPanel>
  )
}

function OutLink({ href }) {
  return (
    <a className={styles.link} href={externalUrl(href)} target="_blank" rel="noopener noreferrer">
      {href} <Icon name="external-link" size={13} />
    </a>
  )
}

function TakedownsPanel() {
  const queue = useQueue('takedown_requests', '*, videos(title, figure_id, figures(name))', 'created_at')
  const { toast } = useOutletContext()

  const handle = async (req, hide) => {
    // Masquer d'abord : si ça échoue, la demande doit rester en attente.
    if (hide && req.video_id) {
      const { error } = await supabase.from('videos')
        .update({ takedown_requested: true }).eq('id', req.video_id)
      if (error) { toast('Échec : la vidéo n\'a pas été masquée.', 'error'); return }
    }
    if (!await queue.update(req.id, { handled: true })) {
      toast('Échec de la mise à jour de la demande.', 'error')
      return
    }
    toast(hide ? 'Vidéo masquée et demande traitée.' : 'Demande rejetée.', 'success')
  }

  return (
    <QueuePanel
      panelKey="retraits" icon="flag" title="Demandes de retrait" desc="vidéos à masquer"
      queue={queue} isPending={isUnhandled}
      renderRow={(r, pending) => (
        <>
          <div className={styles.meta}>
            <span className={styles.name}>{r.videos?.figures?.name || 'Figure inconnue'}</span>
            <span className={styles.detail}>{r.name || 'Anonyme'} — {r.email}</span>
            {r.message && <p className={styles.quote}>&quot;{r.message}&quot;</p>}
            <span className={styles.detail}>{formatDate(r.created_at)}</span>
          </div>
          {pending && (
            <div className={styles.actions}>
              <button className="btn btn-ghost btn-sm" onClick={() => handle(r, false)}>Rejeter</button>
              <button className="btn btn-danger btn-sm" onClick={() => handle(r, true)}>
                <Icon name="eye-off" /> Masquer la vidéo
              </button>
            </div>
          )}
        </>
      )}
    />
  )
}

/* Boutons communs aux propositions (vidéos, compétitions, camps). Ajouter est
   l'action utile : la proposition n'est qu'un signalement, elle ne devient
   jamais une fiche toute seule. `doneStatus` : « traitée » s'écrit `approved`
   pour les vidéos, `handled` ailleurs (CHECK en base). */
function SubmissionActions({ queue, row, addLabel, addTo, doneStatus = 'handled' }) {
  const { toast } = useOutletContext()
  const navigate = useNavigate()

  const setStatus = async (status) => {
    if (!await queue.update(row.id, { status })) { toast('Échec de la mise à jour.', 'error'); return }
    toast({ [doneStatus]: 'Proposition classée traitée.', rejected: 'Proposition écartée.',
            pending: 'Proposition remise à traiter.' }[status], 'success')
  }

  // Classée AVANT la navigation : sinon la proposition reste « à traiter » et la
  // même fiche se recrée au passage suivant. Réversible par « Rouvrir ».
  const add = async () => {
    if (row.status === 'pending') await setStatus(doneStatus)
    navigate(addTo)
  }

  return (
    <div className={styles.actions}>
      <button className="btn btn-primary btn-sm" onClick={add}>
        <Icon name="plus" /> {addLabel}
      </button>
      {row.status === 'pending' ? (
        <>
          <button className="btn btn-ghost btn-sm" onClick={() => setStatus(doneStatus)}>
            <Icon name="check" /> Traitée
          </button>
          <button className="btn btn-ghost btn-sm" style={{ color: 'var(--c-danger)' }}
            onClick={() => setStatus('rejected')}>
            <Icon name="x" /> Écarter
          </button>
        </>
      ) : (
        <button className="btn btn-ghost btn-sm" onClick={() => setStatus('pending')}>
          <Icon name="arrow-left" /> Rouvrir
        </button>
      )}
    </div>
  )
}

// Paramètres lus par `AdminVideos` ; les champs vides ne voyagent pas.
const newVideoPath = (s) => '/admin/videos?' + new URLSearchParams(
  Object.entries({
    figure: s.figure_id, lien: s.source_url, titre: s.title,
    auteur: s.creator_name, profil: s.creator_url, legende: s.caption,
  }).filter(([, v]) => v))

function VideosPanel() {
  const queue = useQueue('video_submissions', '*, figures(name, slug)', 'submitted_at')

  return (
    <QueuePanel
      panelKey="videos" icon="video" title="Vidéos" desc="proposées pour une figure" queue={queue}
      renderRow={(s, pending) => (
        <>
          <div className={styles.meta}>
            <span className={styles.name}>{s.figures?.name || 'Figure inconnue'}</span>
            <OutLink href={s.source_url} />
            {s.title && <span className={styles.detail}><strong>Titre :</strong> {s.title}</span>}
            {s.creator_name && (
              <span className={styles.detail}>
                <strong>Auteur·ice :</strong>{' '}
                {s.creator_url
                  ? <a href={externalUrl(s.creator_url)} target="_blank" rel="noopener noreferrer">{s.creator_name}</a>
                  : s.creator_name}
              </span>
            )}
            {s.caption && <p className={styles.quote}>&quot;{s.caption}&quot;</p>}
            <span className={styles.detail}>
              {formatDate(s.submitted_at)}
              {!pending && <> · <span className={styles.status}>{s.status === 'approved' ? 'Traitée' : 'Écartée'}</span></>}
            </span>
          </div>
          <SubmissionActions queue={queue} row={s} doneStatus="approved"
            addLabel="Ajouter la vidéo" addTo={newVideoPath(s)} />
        </>
      )}
    />
  )
}

/* Compétitions et camps : même forme en base, seuls la table et le formulaire
   de création (pré-rempli par « Créer la fiche ») diffèrent. */
function ListingPanel({ table, newPath, ...panel }) {
  const queue = useQueue(table, 'id, name, date_text, url, status, created_at', 'created_at')

  const createPath = (row) => `${newPath}?` + new URLSearchParams({
    nom: row.name, quand: row.date_text, ...(row.url ? { lien: row.url } : {}),
  })

  return (
    <QueuePanel
      {...panel} queue={queue}
      renderRow={(r, pending) => (
        <>
          <div className={styles.meta}>
            <span className={styles.name}>{r.name}</span>
            <span className={styles.detail}>
              {r.date_text} · proposé le {formatDate(r.created_at)}
              {!pending && <> · <span className={styles.status}>{r.status === 'handled' ? 'Traitée' : 'Écartée'}</span></>}
            </span>
            {r.url && <OutLink href={r.url} />}
          </div>
          <SubmissionActions queue={queue} row={r}
            addLabel="Créer la fiche" addTo={createPath(r)} />
        </>
      )}
    />
  )
}

export default function AdminTodo() {
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>À traiter</h1>
      <TakedownsPanel />
      <VideosPanel />
      <ListingPanel
        panelKey="competitions" icon="calendar-event" title="Compétitions" desc="absentes de l'agenda"
        table="competition_submissions" newPath="/admin/competitions/new"
      />
      <ListingPanel
        panelKey="camps" icon="sun" title="Wake camps" desc="absents de l'agenda"
        table="camp_submissions" newPath="/admin/camps/new"
      />
    </div>
  )
}
