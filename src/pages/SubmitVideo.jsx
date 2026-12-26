import { useId, useRef, useState, useEffect } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useT } from '../i18n/useT'
import SEO from '../components/SEO'
import Icon from '../components/Icon'
import styles from './SubmitVideo.module.css'

export default function SubmitVideo() {
  const tr = useT()
  const id = useId()
  const [searchParams] = useSearchParams()
  const figureSlug = searchParams.get('figure')

  const [figures, setFigures] = useState([])
  const [form, setForm] = useState({
    figure_id: '',
    source_url: '',
    title: '',
    creator_name: '',
    creator_url: '',
    caption: '',
  })
  const [status, setStatus] = useState('idle') // idle | sending | success | flood | error
  // Le formulaire disparaît avec le bouton : le focus suit la confirmation.
  const successRef = useRef(null)
  useEffect(() => { if (status === 'success') successRef.current?.focus() }, [status])

  useEffect(() => {
    supabase.from('figures').select('id, name, slug').order('name').then(({ data }) => {
      setFigures(data || [])
      if (figureSlug && data) {
        const fig = data.find(f => f.slug === figureSlug)
        if (fig) setForm(f => ({ ...f, figure_id: fig.id }))
      }
    })
  }, [figureSlug])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    setStatus('sending')
    const { error, status: httpStatus } = await supabase.from('video_submissions').insert({
      figure_id: Number(form.figure_id),
      source_url: form.source_url,
      title: form.title || null,
      creator_name: form.creator_name || null,
      creator_url: form.creator_url || null,
      caption: form.caption || null,
    })
    if (!error) { setStatus('success'); return }
    // Le trigger de plafond lève un PT429, que PostgREST rend en HTTP 429.
    setStatus(httpStatus === 429 || error.code === 'PT429' ? 'flood' : 'error')
  }

  return (
    <div className="page-container">
      <SEO
        titleFr="Soumettre une vidéo"
        titleEn="Submit a video"
        descriptionFr="Soumets une vidéo de wakeboard, wakeskate ou wakeboard assis pour l'ajouter à WakeRef."
        descriptionEn="Submit a wakeboard, wakeskate or seated wakeboard video to add to WakeRef."
        path="/submit"
      />
      <div className={styles.page}>
        <div className={styles.header}>
          <h1 className={styles.title}>{tr.submitTitle}</h1>
          <p className={styles.sub}>{tr.submitSub}</p>
        </div>

        {status === 'success' ? (
          <div className={styles.success} role="status" tabIndex={-1} ref={successRef}>
            <Icon name="check" size={34} className={styles.successIcon} />
            <p>{tr.submitSuccess}</p>
            <Link to="/figures" className="btn btn-ghost">{tr.figures}</Link>
          </div>
        ) : (
          <form onSubmit={submit} className={styles.form}>
            <div className="field">
              <label htmlFor={`${id}-figure`}>{tr.submitFigure} *</label>
              <select
                id={`${id}-figure`}
                name="figure_id"
                className="input"
                required
                value={form.figure_id}
                onChange={e => set('figure_id', e.target.value)}
              >
                <option value="">{tr.submitFigurePh}</option>
                {figures.map(f => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor={`${id}-url`}>{tr.submitUrl} *</label>
              <input
                id={`${id}-url`}
                name="source_url"
                maxLength={500}
                autoComplete="off"
                className="input"
                type="url"
                required
                placeholder="https://www.youtube.com/watch?v=…"
                value={form.source_url}
                onChange={e => set('source_url', e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor={`${id}-title`}>{tr.submitVideoTitle}</label>
              <input
                id={`${id}-title`}
                name="title"
                maxLength={160}
                autoComplete="off"
                className="input"
                type="text"
                placeholder={tr.submitVideoTitlePh}
                value={form.title}
                onChange={e => set('title', e.target.value)}
              />
            </div>

            <div className={styles.row}>
              <div className="field">
                <label htmlFor={`${id}-creator`}>{tr.submitCreator}</label>
                <input
                  id={`${id}-creator`}
                  name="creator_name"
                  maxLength={120}
                  autoComplete="off"
                  className="input"
                  type="text"
                  placeholder={tr.submitCreatorPh}
                  value={form.creator_name}
                  onChange={e => set('creator_name', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor={`${id}-creator-url`}>{tr.submitCreatorUrl}</label>
                <input
                  id={`${id}-creator-url`}
                  name="creator_url"
                  maxLength={500}
                  autoComplete="off"
                  className="input"
                  type="url"
                  placeholder="https://instagram.com/…"
                  value={form.creator_url}
                  onChange={e => set('creator_url', e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor={`${id}-caption`}>{tr.submitCaption}</label>
              <textarea
                id={`${id}-caption`}
                name="caption"
                maxLength={2000}
                className={`input ${styles.textarea}`}
                rows={3}
                placeholder={tr.submitCaptionPh}
                value={form.caption}
                onChange={e => set('caption', e.target.value)}
              />
            </div>

            {/* Placée au ras du bouton, pas en tête de page : c'est au moment
                d'envoyer que la garantie est donnée, et c'est là qu'elle a une
                chance d'être lue. Le détail vit dans les CGU. */}
            <p className={styles.consent}>
              {tr.submitConsent}{' '}
              <Link to="/terms">{tr.submitConsentLink}</Link>
            </p>

            {status === 'flood' && (
              <p className={styles.error} role="alert">{tr.submitFlood}</p>
            )}
            {status === 'error' && (
              <p className={styles.error} role="alert">{tr.submitError}</p>
            )}

            <button
              type="submit"
              className={`btn btn-primary ${styles.submitBtn}`}
              disabled={status === 'sending'}
            >
              {status === 'sending'
                ? <><Icon name="loader-2" className="spin" /> {tr.submitSending}</>
                : <><Icon name="send" /> {tr.submitSend}</>
              }
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
