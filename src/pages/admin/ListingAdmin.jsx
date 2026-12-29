import { useState, useEffect } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { formatCompetitionDate } from '../../lib/competitionDates'
import { PARK_COLS } from '../../lib/parks'
import Icon from '../../components/Icon'
import styles from './AdminCompetitions.module.css'

// Liste admin des compétitions et des camps : annulation et publication
// réversibles, suppression définitive. `AdminCompetitions` et `AdminCamps` n'en
// sont que des enveloppes (table, route, libellés).
//
// `extraCols` : colonnes propres à la table, en plus des communes.
// `badge(row)` : étiquette supplémentaire d'une ligne, ou rien.
export default function ListingAdmin({ table, path, copy, extraCols, badge }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const { toast } = useOutletContext()
  const navigate = useNavigate()

  // Chargement inline plutôt qu'une fonction `load` externe : non mémoïsée, elle
  // serait recréée à chaque rendu et manquerait au tableau de dépendances.
  // `toast` y figure et est stable (useCallback), donc pas de boucle. Les
  // mutations ci-dessous mettent l'état à jour localement, sans rechargement.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase
        .from(table)
        .select(['id, name, date_start, date_end, date_precision, cancelled, published, logo_path, poster_path', extraCols, PARK_COLS]
          .filter(Boolean).join(', '))
        .order('date_start', { ascending: false })
        .order('id', { ascending: false })
      if (cancelled) return
      // Sur erreur on ne remplace pas par [] : une liste vide et un
      // chargement raté seraient indistinguables une fois le toast disparu.
      if (error) { toast('Chargement impossible.', 'error'); setLoading(false); return }
      setRows(data || [])
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [table, extraCols, toast])

  // Annulation réversible : la fiche reste, elle est seulement barrée. On ne
  // supprime que ce dont la suppression ne fait rien perdre (cf. bouton poubelle).
  const toggleCancelled = async (c) => {
    const next = !c.cancelled
    const { data, error } = await supabase.from(table)
      .update({ cancelled: next }).eq('id', c.id).select('id')
    // Sans `.select()`, un update qui ne touche aucune ligne (fiche supprimée
    // ailleurs, RLS) ne renvoie pas d'erreur et l'écran mentirait.
    if (error || !data?.length) { toast('Échec de la mise à jour.', 'error'); return }
    setRows(prev => prev.map(x => (x.id === c.id ? { ...x, cancelled: next } : x)))
    toast(next ? copy.markedCancelled : 'Annulation levée.', 'success')
  }

  // Publication réversible, même mécanique que l'annulation — et même précaution
  // avec `.select()`. Dépublier ne détruit rien : la fiche sort du fil public et
  // du sitemap, elle reste entière ici.
  const togglePublished = async (c) => {
    const next = !c.published
    const { data, error } = await supabase.from(table)
      .update({ published: next }).eq('id', c.id).select('id')
    if (error || !data?.length) { toast('Échec de la mise à jour.', 'error'); return }
    setRows(prev => prev.map(x => (x.id === c.id ? { ...x, published: next } : x)))
    toast(next ? copy.markedPublished : copy.markedUnpublished, 'success')
  }

  const remove = async (c) => {
    if (!confirm(`Supprimer "${c.name}" ? Cette action est irréversible.`)) return
    // La ligne d'abord : l'inverse détruisait le logo même quand la suppression
    // échouait, laissant une fiche listée avec une image morte.
    const { error } = await supabase.from(table).delete().eq('id', c.id)
    if (error) { toast('Échec de la suppression.', 'error'); return }
    const images = [c.poster_path, c.logo_path].filter(Boolean)
    if (images.length) await supabase.storage.from('videos').remove(images)
    setRows(prev => prev.filter(x => x.id !== c.id))
    toast(copy.deleted, 'success')
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{copy.title}</h1>
          <p className={styles.sub} aria-live="polite">
            {copy.count(rows.length)}
          </p>
        </div>
        <button className="btn btn-primary" onClick={() => navigate(`${path}/new`)}>
          <Icon name="plus" /> {copy.add}
        </button>
      </div>

      {loading && <span className="spinner" />}

      {!loading && rows.length === 0 && (
        <p className={styles.empty}>{copy.empty}</p>
      )}

      <div className={styles.table}>
        {rows.map(c => (
          <div key={c.id} className={styles.row}>
            <div className={styles.rowName}>
              <span className={c.cancelled ? styles.struck : undefined}>{c.name}</span>
              <div className={styles.badges}>
                <span className={styles.badge}>{formatCompetitionDate(c)}</span>
                {c.wakepark && <span className={styles.badge}>{c.wakepark}</span>}
                {badge?.(c) && <span className={styles.badge}>{badge(c)}</span>}
                {c.cancelled && <span className={styles.cancelled}>{copy.cancelled}</span>}
                {!c.published && <span className={styles.unpub}>{copy.unpublished}</span>}
              </div>
            </div>
            <div className={styles.rowActions}>
              <button className="btn btn-ghost btn-sm btn-icon" title="Modifier" aria-label={`Modifier ${c.name}`}
                onClick={() => navigate(`${path}/${c.id}/edit`)}>
                <Icon name="pencil" />
              </button>
              {/* Ici l'icône dit l'ÉTAT, pas l'action : œil ouvert et accentué
                  = en ligne, œil barré = hors ligne. C'est un choix délibéré
                  d'Alexis, et donc une divergence assumée avec le bouton
                  d'annulation juste à côté, dont l'icône dit l'action — ne pas
                  « harmoniser » les deux sans le lui redemander. L'action reste
                  portée par l'infobulle et l'`aria-label`, que le lecteur
                  d'écran annonce. */}
              <button className="btn btn-ghost btn-sm btn-icon"
                title={c.published ? 'Dépublier' : 'Publier'}
                aria-label={`${c.published ? 'Dépublier' : 'Publier'} ${c.name}`}
                style={c.published ? { color: 'var(--c-accent)' } : undefined}
                onClick={() => togglePublished(c)}>
                <Icon name={c.published ? 'eye' : 'eye-off'} />
              </button>
              <button className="btn btn-ghost btn-sm btn-icon"
                title={c.cancelled ? 'Lever l’annulation' : copy.markCancelled}
                aria-label={`${c.cancelled ? 'Lever l’annulation de' : copy.markCancelled} ${c.name}`}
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
