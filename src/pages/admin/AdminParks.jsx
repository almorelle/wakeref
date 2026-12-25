import { useState, useEffect } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import Icon from '../../components/Icon'
import ParkLogo from './ParkLogo'
import styles from './AdminCompetitions.module.css'
import entityStyles from './Entities.module.css'

export default function AdminParks() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const { toast } = useOutletContext()
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('parks')
        .select('id, name, url, logo_path, competitions(id), camps(id)')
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
    const { error } = await supabase.from('parks').delete().eq('id', c.id)
    if (error) {
      // 23503 (23001 depuis Postgres 18) : rattaché à un événement depuis le chargement de cette liste.
      toast(['23503', '23001'].includes(error.code) ? 'Ce park est lié à un événement : retire-le de l’événement d’abord.' : 'Échec de la suppression.', 'error')
      return
    }
    if (c.logo_path) await supabase.storage.from('videos').remove([c.logo_path])
    setRows(prev => prev.filter(x => x.id !== c.id))
    toast('Park supprimé.', 'success')
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Parks</h1>
          <p className={styles.sub}>À choisir ensuite dans les formulaires de camp et de compétition.</p>
        </div>
        <button className="btn btn-primary" onClick={() => navigate('/admin/parks/new')}>
          <Icon name="plus" /> Nouveau park
        </button>
      </div>

      {loading && <span className="spinner" />}
      {failed && <p className={styles.empty}>Chargement impossible. La migration 0038 est-elle passée ?</p>}
      {!loading && !failed && rows.length === 0 && (
        <p className={styles.empty}>{"Aucun park pour l'instant."}</p>
      )}

      <div className={styles.table}>
        {rows.map(c => {
          const nComps = c.competitions.length
          const nCamps = c.camps.length
          const n = nComps + nCamps
          return (
            <div key={c.id} className={styles.row}>
              <div className={entityStyles.identity}>
                <ParkLogo park={c} />
                <div className={styles.rowName}>
                  <span>{c.name}</span>
                  <div className={styles.badges}>
                    {nComps > 0 && <span className={styles.badge}>{`${nComps} compétition${nComps > 1 ? 's' : ''}`}</span>}
                    {nCamps > 0 && <span className={styles.badge}>{`${nCamps} camp${nCamps > 1 ? 's' : ''}`}</span>}
                    {n === 0 && <span className={styles.badge}>Aucun événement</span>}
                    {!c.logo_path && <span className={styles.badge}>Sans logo</span>}
                    {!c.url && <span className={styles.badge}>Sans lien</span>}
                  </div>
                </div>
              </div>
              <div className={styles.rowActions}>
                <button className="btn btn-ghost btn-sm btn-icon" title="Modifier" aria-label={`Modifier ${c.name}`}
                  onClick={() => navigate(`/admin/parks/${c.id}/edit`)}>
                  <Icon name="pencil" />
                </button>
                <button className="btn btn-ghost btn-sm btn-icon" disabled={n > 0}
                  title={n > 0 ? 'Lié à un événement : suppression impossible' : 'Supprimer'}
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
