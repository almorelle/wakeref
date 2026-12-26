import { useId, useState } from 'react'
import { useT } from '../i18n/useT'
import styles from './Contact.module.css'
import SEO from '../components/SEO'
import Icon from '../components/Icon'
import { supabase } from '../lib/supabase'

export default function Contact() {
  const tr = useT()
  const id = useId()
  const [form, setForm] = useState({ name: '', email: '', message: '' })
  const [status, setStatus] = useState('idle') // idle | sending | success | error

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    setStatus('sending')
    try {
      const { error } = await supabase.functions.invoke('send-contact', { body: form })
      if (!error) {
        setStatus('success')
        setForm({ name: '', email: '', message: '' })
      } else {
        setStatus('error')
      }
    } catch {
      setStatus('error')
    }
  }

  return (
    <div className="page-container">
      <div className={styles.page}>
      <SEO
        titleFr="Contact"
        titleEn="Contact"
        descriptionFr="Une question ou une suggestion ? Contacte-moi."
        descriptionEn="A question or suggestion? Get in touch."
        path="/contact"
      />
        <div className={styles.header}>
          <h1 className={styles.title}>{tr.contactTitle}</h1>
          <p className={styles.sub}>{tr.contactSub}</p>
        </div>

        {status === 'success' ? (
          <div className={styles.success}>
            <Icon name="check" size={34} className={styles.successIcon} />
            <p>{tr.contactSuccess}</p>
          </div>
        ) : (
          <form onSubmit={submit} className={styles.form}>
            <div className="field">
              <label htmlFor={`${id}-name`}>{tr.contactName}</label>
              <input
                id={`${id}-name`}
                className="input"
                type="text"
                maxLength={120}
                placeholder={tr.contactNamePh}
                value={form.name}
                onChange={e => set('name', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-email`}>{tr.contactEmail} *</label>
              <input
                id={`${id}-email`}
                className="input"
                type="email"
                required
                maxLength={254}
                placeholder="votre@email.com"
                value={form.email}
                onChange={e => set('email', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-message`}>{tr.contactMessage} *</label>
              <textarea
                id={`${id}-message`}
                className={`input ${styles.textarea}`}
                rows={5}
                required
                maxLength={5000}
                placeholder={tr.contactMessagePh}
                value={form.message}
                onChange={e => set('message', e.target.value)}
              />
            </div>
            {status === 'error' && (
              <p className={styles.error}>{tr.contactError}</p>
            )}
            <button
              type="submit"
              className={`btn btn-primary ${styles.submitBtn}`}
              disabled={status === 'sending'}
            >
              {status === 'sending'
                ? <><Icon name="loader-2" className="spin" /> {tr.contactSending}</>
                : <><Icon name="send" /> {tr.contactSend}</>
              }
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
