import { useState, useEffect } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import Icon from '../../components/Icon'
import CoachAvatar from '../../components/CoachAvatar'
import styles from './AdminCompetitions.module.css'
import coachStyles from './Entities.module.css'

export default function AdminCoaches() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const { toast } = useOutletContext()
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('coaches')
        .select('id, name, instagram_url, photo_path, camp_coaches(camp_id)')
        .order('name')
      if (cancelled) return
      if (error) setFailed(true)
      else setRows(data || [])
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [])

  const remove = async (c) => {
    if (!confirm(`Supprimer "${c.name}" ? Cette action est irréversible.`)) return
    const { error } = await supabase.from('coaches').delete().eq('id', c.id)
    if (error) {
      // 23503 (23001 depuis Postgres 18) : rattaché à un camp depuis le chargement de cette liste.
      toast(['23503', '23001'].includes(error.code) ? 'Ce coach est lié à un camp : retire-le du camp d’abord.' : 'Échec de la suppression.', 'error')
      return
    }
    if (c.photo_path) await supabase.storage.from('videos').remove([c.photo_path])
    setRows(prev => prev.filter(x => x.id !== c.id))
    toast('Coach supprimé.', 'success')
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Coachs</h1>
          <p className={styles.sub}>Une fiche n’est publique que si la personne encadre un camp publié.</p>
        </div>
        <button className="btn btn-primary" onClick={() => navigate('/admin/coachs/new')}>
          <Icon name="plus" /> Nouveau coach
        </button>
      </div>

      {loading && <span className="spinner" />}
      {failed && <p className={styles.empty}>Chargement impossible. La migration 0035 est-elle passée ?</p>}
      {!loading && !failed && rows.length === 0 && (
        <p className={styles.empty}>{"Aucun coach pour l'instant."}</p>
      )}

      <div className={styles.table}>
        {rows.map(c => {
          const n = c.camp_coaches.length
          return (
            <div key={c.id} className={styles.row}>
              <div className={coachStyles.identity}>
                <CoachAvatar coach={c} />
                <div className={styles.rowName}>
                  <span>{c.name}</span>
                  <div className={styles.badges}>
                    <span className={styles.badge}>{n === 0 ? 'Aucun camp' : `${n} camp${n > 1 ? 's' : ''}`}</span>
                    {!c.photo_path && <span className={styles.badge}>Sans photo</span>}
                    {!c.instagram_url && <span className={styles.badge}>Sans Instagram</span>}
                  </div>
                </div>
              </div>
              <div className={styles.rowActions}>
                <button className="btn btn-ghost btn-sm btn-icon" title="Modifier" aria-label={`Modifier ${c.name}`}
                  onClick={() => navigate(`/admin/coachs/${c.id}/edit`)}>
                  <Icon name="pencil" />
                </button>
                <button className="btn btn-ghost btn-sm btn-icon" disabled={n > 0}
                  title={n > 0 ? 'Lié à un camp : suppression impossible' : 'Supprimer'}
                  aria-label={`Supprimer ${c.name}`}
                  style={n > 0 ? { opacity: .35, cursor: 'not-allowed' } : { color: 'var(--c-danger)' }}
                  onClick={() => remove(c)}>
                  <Icon name="trash" />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
