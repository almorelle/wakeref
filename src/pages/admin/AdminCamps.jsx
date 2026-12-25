import { useState, useEffect } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatCompetitionDate } from '../../lib/competitionDates'
import { PARK_COLS } from '../../lib/parks'
import Icon from '../../components/Icon'
import styles from './AdminCompetitions.module.css'

// Duplique AdminCompetitions : même mécanique (annulation et publication
// réversibles, suppression qui ne touche aux images qu'après la ligne).
export default function AdminCamps() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const { toast } = useOutletContext()
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase
        .from('camps')
        .select('id, name, date_start, date_end, date_precision, cancelled, published, logo_path, poster_path, ' + PARK_COLS)
        .order('date_start', { ascending: false })
        .order('id', { ascending: false })
      if (cancelled) return
      // Sur erreur on ne remplace pas par [] : « Aucun camp » et un chargement
      // raté seraient indistinguables une fois le toast disparu.
      if (error) { toast('Chargement impossible.', 'error'); setLoading(false); return }
      setRows(data || [])
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [toast])

  const toggleCancelled = async (c) => {
    const next = !c.cancelled
    const { data, error } = await supabase.from('camps')
      .update({ cancelled: next }).eq('id', c.id).select('id')
    if (error || !data?.length) { toast('Échec de la mise à jour.', 'error'); return }
    setRows(prev => prev.map(x => (x.id === c.id ? { ...x, cancelled: next } : x)))
    toast(next ? 'Camp marqué annulé.' : 'Annulation levée.', 'success')
  }

  // Dépublier ne détruit rien : le camp sort du fil public et du sitemap.
  const togglePublished = async (c) => {
    const next = !c.published
    const { data, error } = await supabase.from('camps')
      .update({ published: next }).eq('id', c.id).select('id')
    if (error || !data?.length) { toast('Échec de la mise à jour.', 'error'); return }
    setRows(prev => prev.map(x => (x.id === c.id ? { ...x, published: next } : x)))
    toast(next ? 'Camp publié.' : 'Camp dépublié.', 'success')
  }

  const remove = async (c) => {
    if (!confirm(`Supprimer "${c.name}" ? Cette action est irréversible.`)) return
    // La ligne d'abord : l'inverse détruisait les images même si la suppression échouait.
    const { error } = await supabase.from('camps').delete().eq('id', c.id)
    if (error) { toast('Échec de la suppression.', 'error'); return }
    const images = [c.poster_path, c.logo_path].filter(Boolean)
    if (images.length) await supabase.storage.from('videos').remove(images)
    setRows(prev => prev.filter(x => x.id !== c.id))
    toast('Camp supprimé.', 'success')
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Wake camps</h1>
          <p className={styles.sub} aria-live="polite">
            {rows.length} camp{rows.length > 1 ? 's' : ''} référencé{rows.length > 1 ? 's' : ''}
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => navigate('/admin/camps/new')}>
          <Icon name="plus" /> Nouveau camp
        </button>
      </div>

      {loading && <span className="spinner" />}

      {!loading && rows.length === 0 && (
        <p className={styles.empty}>{"Aucun camp pour l'instant."}</p>
      )}

      <div className={styles.table}>
        {rows.map(c => (
          <div key={c.id} className={styles.row}>
            <div className={styles.rowName}>
              <span className={c.cancelled ? styles.struck : undefined}>{c.name}</span>
              <div className={styles.badges}>
                <span className={styles.badge}>{formatCompetitionDate(c)}</span>
                {c.wakepark && <span className={styles.badge}>{c.wakepark}</span>}
                {c.cancelled && <span className={styles.cancelled}>Annulé</span>}
                {!c.published && <span className={styles.unpub}>Non publié</span>}
              </div>
            </div>
            <div className={styles.rowActions}>
              <button className="btn btn-ghost btn-sm btn-icon" title="Modifier" aria-label={`Modifier ${c.name}`}
                onClick={() => navigate(`/admin/camps/${c.id}/edit`)}>
                <Icon name="pencil" />
              </button>
              {/* Icône d'ÉTAT, pas d'action (même choix que les compétitions) :
                  l'action est portée par l'infobulle et l'aria-label. */}
              <button className="btn btn-ghost btn-sm btn-icon"
                title={c.published ? 'Dépublier' : 'Publier'}
                aria-label={`${c.published ? 'Dépublier' : 'Publier'} ${c.name}`}
                style={c.published ? { color: 'var(--c-accent)' } : undefined}
                onClick={() => togglePublished(c)}>
                <Icon name={c.published ? 'eye' : 'eye-off'} />
              </button>
              <button className="btn btn-ghost btn-sm btn-icon"
                title={c.cancelled ? 'Lever l’annulation' : 'Marquer annulé'}
                aria-label={`${c.cancelled ? 'Lever l’annulation de' : 'Marquer annulé'} ${c.name}`}
                onClick={() => toggleCancelled(c)}>
                <Icon name={c.cancelled ? 'refresh' : 'x'} />
              </button>
              <button className="btn btn-ghost btn-sm btn-icon" title="Supprimer" aria-label={`Supprimer ${c.name}`}
                style={{ color: 'var(--c-danger)' }} onClick={() => remove(c)}>
                <Icon name="trash" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
