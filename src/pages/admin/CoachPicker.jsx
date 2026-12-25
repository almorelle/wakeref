import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { slugify } from '../../lib/competitionDates'
import { coachErreur, coachRefus } from '../../lib/coaches'
import Icon from '../../components/Icon'
import CoachAvatar from '../../components/CoachAvatar'
import styles from './Coaches.module.css'

// Les coachs d'un camp : on cherche parmi les fiches existantes, et on en crée
// une sur place si la personne n'y est pas. La création est immédiate, pas
// différée à l'enregistrement du camp : une fiche sans camp publié est
// invisible du public, un camp abandonné ne laisse donc rien paraître.
export default function CoachPicker({ value, onChange, onPending, toast }) {
  const [all, setAll] = useState(null) // null = en chargement
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState(null) // { name, instagram_url } en création
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('coaches')
        .select('id, name, instagram_url, photo_path').order('name')
      if (cancelled) return
      if (error) setFailed(true)
      else setAll(data || [])
    })()
    return () => { cancelled = true }
  }, [])

  // `slugify` ignore accents, casse et ponctuation : « zoe » trouve « Zoé ».
  const q = slugify(query)
  const matches = q
    ? (all || []).filter(c => slugify(c.name).includes(q) && !value.some(v => v.id === c.id))
    : []
  const typed = query.trim()

  // Une saisie en cours n'est pas encore un coach du camp : le formulaire le
  // signale à l'enregistrement plutôt que de la perdre en silence.
  const pending = !!draft || !!typed
  useEffect(() => { onPending(pending) }, [pending, onPending])

  const add = (coach) => { onChange([...value, coach]); setQuery('') }

  const create = async () => {
    const row = { name: draft.name.trim(), instagram_url: draft.instagram_url.trim() || null }
    const refus = coachRefus(row)
    if (refus) { toast(refus, 'error'); return }
    setCreating(true)
    const { data, error } = await supabase.from('coaches').insert(row)
      .select('id, name, instagram_url, photo_path').single()
    setCreating(false)
    if (error) { toast(coachErreur(error), 'error'); return }
    setAll(prev => [...prev, data])
    add(data)
    setDraft(null)
    toast('Coach créé. La photo s’ajoute depuis sa fiche.', 'success')
  }

  // Entrée dans ces champs ne doit pas enregistrer le camp.
  const onEnter = (action) => (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    action()
  }

  return (
    <div>
      {value.length > 0 && (
        <ul className={styles.picked}>
          {value.map(c => (
            <li key={c.id}>
              <CoachAvatar coach={c} />
              <span className={styles.pickedName}>{c.name}</span>
              {/* Nouvel onglet : le camp en cours de saisie n'est pas enregistré. */}
              <a className="btn btn-ghost btn-sm btn-icon" href={`/admin/coachs/${c.id}/edit`}
                target="_blank" rel="noopener noreferrer" title="Ouvrir la fiche"
                aria-label={`Ouvrir la fiche de ${c.name}`}>
                <Icon name="pencil" />
              </a>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" title="Retirer du camp"
                aria-label={`Retirer ${c.name} du camp`}
                onClick={() => onChange(value.filter(v => v.id !== c.id))}>
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {failed && <p>Liste des coachs illisible. Recharge la page.</p>}

      {!failed && !draft && (
        <div className="field" style={{ marginTop: 14 }}>
          <label htmlFor="coach-search">Ajouter un coach</label>
          <input id="coach-search" className="input" autoComplete="off" maxLength={160} value={query}
            disabled={!all} placeholder="Chercher ou créer un coach…"
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onEnter(() => { if (matches.length === 1) add(matches[0]) })} />
          {typed && (
            <ul className={styles.options}>
              {matches.map(c => (
                <li key={c.id}>
                  <button type="button" onClick={() => add(c)}>
                    <CoachAvatar coach={c} className={styles.optionPhoto} /> {c.name}
                  </button>
                </li>
              ))}
              <li>
                <button type="button" onClick={() => setDraft({ name: typed, instagram_url: '' })}>
                  <Icon name="plus" /> Créer « {typed} »
                </button>
              </li>
            </ul>
          )}
        </div>
      )}

      {draft && (
        <div className={styles.create}>
          <div className="field">
            <label htmlFor="new-coach-name">Nom du nouveau coach</label>
            <input id="new-coach-name" className="input" maxLength={160} value={draft.name} autoFocus
              onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} onKeyDown={onEnter(create)} />
          </div>
          <div className="field">
            <label htmlFor="new-coach-ig">Instagram (optionnel)</label>
            <input id="new-coach-ig" className="input" maxLength={500} value={draft.instagram_url}
              placeholder="https://instagram.com/…"
              onChange={e => setDraft(d => ({ ...d, instagram_url: e.target.value }))} onKeyDown={onEnter(create)} />
          </div>
          <div className={styles.createActions}>
            <button type="button" className="btn btn-primary btn-sm" disabled={creating} onClick={create}>
              {creating ? 'Création…' : 'Créer et ajouter'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft(null)}>Annuler</button>
          </div>
        </div>
      )}
    </div>
  )
}
