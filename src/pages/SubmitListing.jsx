import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { externalUrl } from '../lib/url'
import SEO from '../components/SEO'
import Icon from '../components/Icon'
import styles from './SubmitListing.module.css'

/* Le formulaire public « il manque un X » — une seule implémentation pour les
   compétitions (`SubmitCompetition`) et les camps (`SubmitCamp`), qui n'en sont
   que des enveloppes. Les deux boîtes ont la même forme en base (nom, date
   libre, lien optionnel, plafond PT429) ; ce qui diffère est passé en props :
   la table, les chemins, les textes. La validation reste donc UNIQUE — un
   correctif ne peut pas atterrir d'un côté seulement. */

const EMPTY = { name: '', date_text: '', url: '' }

// Valide la saisie BRUTE avant toute normalisation : `externalUrl` préfixe
// `https://` à n'importe quoi, si bien que « pas de lien » devenait
// « https://pas de lien » — accepté par le test de schéma comme par le CHECK en
// base, et stocké en lien mort cliquable. Avec un schéma, il doit être http(s) ;
// sans schéma, il faut au moins quelque chose qui ressemble à un domaine.
const looksLikeUrl = (raw) =>
  /^https?:\/\/\S+$/i.test(raw) ||
  (!/^[a-z][a-z0-9+.-]*:/i.test(raw) && /^[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(raw))

/**
 * @param table     table de soumission (`competition_submissions`, `camp_submissions`)
 * @param path      chemin de ce formulaire, pour le SEO
 * @param listPath  le fil où revenir après envoi
 * @param listLabel libellé de ce lien de retour
 * @param copy      textes du formulaire (`tr.submitComp`, `tr.submitCamp`)
 * @param seo       { titleFr, titleEn, descriptionFr, descriptionEn }
 */
export default function SubmitListing({ table, path, listPath, listLabel, copy, seo }) {
  const id = useId()
  const [form, setForm] = useState(EMPTY)
  const [status, setStatus] = useState('idle') // idle | sending | success | flood | error
  // Champ refusé à la validation : l'erreur s'affiche sous lui, et il prend le focus.
  const [bad, setBad] = useState(null) // null | 'name' | 'date_text' | 'url'
  // L'accusé de réception remplace le formulaire : sans ce focus, le clavier
  // repart du haut du document et le lecteur d'écran n'annonce rien.
  const successRef = useRef(null)
  useEffect(() => { if (status === 'success') successRef.current?.focus() }, [status])
  const set = (k) => (e) => {
    setForm(f => ({ ...f, [k]: e.target.value }))
    if (bad === k) setBad(null)
  }
  const invalid = (k) => (bad === k ? { 'aria-invalid': true, 'aria-describedby': `${id}-err` } : {})
  const fieldError = (k, text) => bad === k && (
    <p id={`${id}-err`} className={styles.error} role="alert">{text}</p>
  )

  const submit = async (e) => {
    e.preventDefault()
    const fields = e.currentTarget.elements
    const refuse = (k) => { setStatus('idle'); setBad(k); fields.namedItem(k)?.focus() }
    const name = form.name.trim()
    const dateText = form.date_text.trim()
    // Les CHECK comptent les caractères APRÈS trim ; `minLength` compte avant.
    // Sans ce garde, « ␣␣a␣␣ » partait vers la base et revenait en erreur SQL.
    if (name.length < 2) { refuse('name'); return }
    if (dateText.length < 2) { refuse('date_text'); return }
    // Le CHECK en base refuse tout ce qui n'est pas http(s) ; on le dit avant
    // l'aller-retour plutôt que de rendre une erreur Postgres brute.
    const rawUrl = form.url.trim()
    if (rawUrl && !looksLikeUrl(rawUrl)) { refuse('url'); return }
    const url = rawUrl ? externalUrl(rawUrl) : ''
    setStatus('sending')
    const { error, status: httpStatus } = await supabase.from(table).insert({
      name, date_text: dateText, url: url || null,
    })
    if (!error) { setStatus('success'); setForm(EMPTY); return }
    // Le trigger de plafond lève un PT429, que PostgREST rend en HTTP 429 :
    // c'est un « réessaie », pas une panne, et le visiteur doit pouvoir faire
    // la différence. Volontairement distinct des CHECK de la table (23514).
    setStatus(httpStatus === 429 || error.code === 'PT429' ? 'flood' : 'error')
  }

  return (
    <div className="page-container">
      <SEO {...seo} path={path} />
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>{copy.title}</h1>
          <p className={styles.sub}>{copy.sub}</p>
        </div>

        {status === 'success' ? (
          <div className={styles.success} role="status" tabIndex={-1} ref={successRef}>
            <Icon name="check" size={34} className={styles.successIcon} />
            <p>{copy.success}</p>
            <div className={styles.successActions}>
              <button type="button" className="btn btn-ghost" onClick={() => setStatus('idle')}>
                {copy.another}
              </button>
              <Link to={listPath} className="btn btn-ghost">{listLabel}</Link>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className={styles.form}>
            <div className="field">
              <label htmlFor={`${id}-name`}>{copy.name} *</label>
              <input id={`${id}-name`} name="name" autoComplete="off" {...invalid('name')} className="input" required minLength={2} maxLength={160}
                value={form.name} onChange={set('name')} placeholder={copy.namePlaceholder} />
              {fieldError('name', copy.tooShort)}
            </div>

            <div className="field">
              <label htmlFor={`${id}-date`}>{copy.date} *</label>
              <input id={`${id}-date`} name="date_text" autoComplete="off" {...invalid('date_text')} className="input" required minLength={2} maxLength={80}
                value={form.date_text} onChange={set('date_text')} placeholder={copy.datePlaceholder} />
              {fieldError('date_text', copy.tooShort)}
              {/* Champ libre, et c'est voulu : celui qui signale un événement ne
                  connaît pas toujours les dates exactes. */}
              <p className={styles.hint}>{copy.dateHint}</p>
            </div>

            <div className="field">
              <label htmlFor={`${id}-url`}>{copy.url}</label>
              <input id={`${id}-url`} name="url" autoComplete="off" {...invalid('url')} className="input" type="text" inputMode="url" maxLength={500}
                value={form.url} onChange={set('url')} placeholder="https://…" />
              {fieldError('url', copy.badUrl)}
              <p className={styles.hint}>{copy.urlHint}</p>
            </div>

            {/* Échecs d'envoi, annoncés : la réponse arrive après un aller-retour
                réseau, hors du champ de vision de qui utilise un lecteur d'écran. */}
            <div role="alert">
              {status === 'flood' && <p className={styles.error}>{copy.flood}</p>}
              {status === 'error' && <p className={styles.error}>{copy.error}</p>}
            </div>

            <button className="btn btn-primary" type="submit" disabled={status === 'sending'}>
              {status === 'sending' ? copy.sending : copy.send}
            </button>
            <p className={styles.note}>{copy.moderation}</p>
          </form>
        )}
      </div>
    </div>
  )
}
