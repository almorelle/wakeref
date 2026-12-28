import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { slugify } from '../../lib/competitionDates'
import Icon from '../../components/Icon'
import styles from './Entities.module.css'

// Choisir des fiches existantes (coachs d'un camp, park d'un événement) ou en
// créer une sur place. La création est immédiate, pas différée à l'enregistrement
// du formulaire : une fiche sans événement publié est invisible du public, un
// formulaire abandonné ne laisse donc rien paraître.
//
// `value` est toujours un tableau ; `single` le limite à une entrée. `entity`
// décrit la table et ses libellés (constante de module), `Thumb` sa vignette.
export default function EntityPicker({
  entity, value, onChange, onPending, toast, Thumb, single = false,
}) {
  const { table, urlField, editPath, labels, refus: refusDe, erreur } = entity
  const [all, setAll] = useState(null) // null = en chargement
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState(null) // { name, url } en création
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from(table).select('*').order('name')
      if (cancelled) return
      if (error) setFailed(true)
      else setAll(data || [])
    })()
    return () => { cancelled = true }
  }, [table])

  // `slugify` ignore accents, casse et ponctuation : « zoe » trouve « Zoé ».
  const q = slugify(query)
  const matches = q
    ? (all || []).filter(c => slugify(c.name).includes(q) && !value.some(v => v.id === c.id))
    : []
  const typed = query.trim()

  // Une saisie en cours n'est pas encore rattachée : le formulaire le signale
  // à l'enregistrement plutôt que de la perdre en silence.
  const pending = !!draft || !!typed
  useEffect(() => { onPending(pending) }, [pending, onPending])

  const add = (item) => { onChange([...value, item]); setQuery('') }

  const create = async () => {
    const row = { name: draft.name.trim(), [urlField]: draft.url.trim() || null }
    const refus = refusDe(row)
    if (refus) { toast(refus, 'error'); return }
    setCreating(true)
    const { data, error } = await supabase.from(table).insert(row).select('*').single()
    setCreating(false)
    if (error) { toast(erreur(error), 'error'); return }
    setAll(prev => [...prev, data])
    add(data)
    setDraft(null)
    toast(labels.created, 'success')
  }

  // Entrée dans ces champs ne doit pas enregistrer le formulaire.
  const onEnter = (action) => (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    action()
  }

  return (
    <div>
      {/* La recherche, et son libellé avec elle, disparaît une fois la fiche choisie. */}
      {single && value.length > 0 && <p className={styles.pickedLabel}>{labels.search}</p>}
      {value.length > 0 && (
        <ul className={styles.picked}>
          {value.map(c => (
            <li key={c.id}>
              <Thumb item={c} />
              <span className={styles.pickedName}>{c.name}</span>
              {/* Nouvel onglet : le formulaire en cours n'est pas enregistré. */}
              <a className="btn btn-ghost btn-sm btn-icon" href={`${editPath}/${c.id}/edit`}
                target="_blank" rel="noopener noreferrer" title="Ouvrir la fiche"
                aria-label={`Ouvrir la fiche de ${c.name}`}>
                <Icon name="pencil" />
              </a>
              <button type="button" className="btn btn-ghost btn-sm btn-icon" title="Retirer"
                aria-label={`Retirer ${c.name}`}
                onClick={() => onChange(value.filter(v => v.id !== c.id))}>
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {failed && <p>{labels.failed}</p>}

      {!failed && !draft && !(single && value.length > 0) && (
        <div className="field" style={value.length > 0 ? { marginTop: 14 } : undefined}>
          <label htmlFor={`${table}-search`}>{labels.search}</label>
          <input id={`${table}-search`} className="input" autoComplete="off" maxLength={160} value={query}
            disabled={!all} placeholder={labels.placeholder}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onEnter(() => { if (matches.length === 1) add(matches[0]) })} />
          {typed && (
            <ul className={styles.options}>
              {matches.map(c => (
                <li key={c.id}>
                  <button type="button" onClick={() => add(c)}>
                    <Thumb item={c} small /> {c.name}
                  </button>
                </li>
              ))}
              <li>
                <button type="button" onClick={() => setDraft({ name: typed, url: '' })}>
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
            <label htmlFor={`${table}-new-name`}>{labels.newName}</label>
            <input id={`${table}-new-name`} className="input" maxLength={160} value={draft.name} autoFocus
              onChange={e => setDraft(d => ({ ...d, name: e.target.value }))} onKeyDown={onEnter(create)} />
          </div>
          <div className="field">
            <label htmlFor={`${table}-new-url`}>{labels.url}</label>
            <input id={`${table}-new-url`} className="input" maxLength={500} value={draft.url}
              placeholder="https://…"
              onChange={e => setDraft(d => ({ ...d, url: e.target.value }))} onKeyDown={onEnter(create)} />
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
