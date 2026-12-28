import { useNavigate } from 'react-router-dom'
import { externalUrl } from '../../lib/url'
import Icon from '../../components/Icon'
import { ImageField, LinkFields, Section } from './ListingFields'
import ParkPicker from './ParkPicker'
import styles from './CompetitionForm.module.css'

const IMAGES = [
  { key: 'poster_path', label: 'Affiche', hint: 'Affichée sur la fiche publique, dans son format d’origine.' },
  { key: 'logo_path',   label: 'Logo',    hint: 'Repère visuel dans le fil. Vide : celui du park est utilisé.' },
]

// Rendu commun des formulaires compétition et camp ; l'état vient de
// `useListingForm`. Ce qui n'existe que d'un côté passe par les deux
// emplacements, jamais par un `if (camp)` ici : `about` (après l'essentiel) et
// `children` (en fin de formulaire).
export default function ListingForm({ state, config, refus, about, children }) {
  const { listPath, copy, links } = config
  const {
    isEdit, submission, loading, saving, toast, unreadable,
    form, set, year, setYear, park, setPark, setParkPending,
    images, setImages, files, setFiles, save,
  } = state
  const navigate = useNavigate()
  const yearOnly = form.date_precision === 'year'

  if (loading) return <span className="spinner" />

  // Fiche illisible : on n'affiche pas un formulaire vide qui, enregistré,
  // écraserait la ligne réelle avec des valeurs par défaut.
  if (unreadable) {
    return (
      <div className={styles.page}>
        <p className={styles.empty}>{copy.unreadable}</p>
        <button className="btn btn-primary" onClick={() => navigate(listPath)}>
          ← Retour à la liste
        </button>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <button className="btn btn-ghost btn-sm" onClick={() => navigate(listPath)}>
          <Icon name="arrow-left" /> Retour
        </button>
        <h1 className={styles.title}>{isEdit ? copy.titleEdit : copy.titleNew}</h1>
      </div>

      {submission && (
        <p className={styles.fromSubmission}>
          Proposition reçue — <strong>{submission.quand}</strong>
          {submission.lien && (
            <>{' · '}<a href={externalUrl(submission.lien)} target="_blank" rel="noopener noreferrer">
              {submission.lien}
            </a></>
          )}
        </p>
      )}

      <form onSubmit={e => save(e, refus)} className={`${styles.form} ${styles.sections}`}>
        <Section title="L’essentiel">
          <div className="field">
            <label htmlFor="c-name">Nom *</label>
            <input id="c-name" className="input" required maxLength={160} value={form.name}
              onChange={set('name')} placeholder={copy.namePlaceholder} />
          </div>

          {yearOnly ? (
            <div className="field">
              <label htmlFor="c-year">Année *</label>
              <input id="c-year" className="input" type="number" required min="2000" max="2100"
                value={year} onChange={e => setYear(e.target.value)} placeholder="2027" />
            </div>
          ) : (
            <div className={styles.row}>
              <div className="field">
                <label htmlFor="c-start">Début *</label>
                <input id="c-start" className="input" type="date" required value={form.date_start} onChange={set('date_start')} />
              </div>
              <div className="field">
                <label htmlFor="c-end">Fin (vide si un seul jour)</label>
                <input id="c-end" className="input" type="date" value={form.date_end || ''}
                  min={form.date_start || undefined} onChange={set('date_end')} />
              </div>
            </div>
          )}
          <label className={styles.publishLabel}>
            <input type="checkbox" checked={yearOnly}
              onChange={e => set('date_precision')({ target: { value: e.target.checked ? 'year' : 'day' } })} />
            Seule l’année est connue
          </label>

          <ParkPicker value={park} onChange={setPark} onPending={setParkPending} toast={toast} />
        </Section>

        {about}

        <Section title="Images">
          <div className={styles.row}>
            {IMAGES.map(img => (
              <ImageField key={img.key} label={img.label} hint={img.hint} toast={toast}
                path={images[img.key]} file={files[img.key]}
                onFile={file => setFiles(prev => ({ ...prev, [img.key]: file }))}
                onRemove={() => setImages(prev => ({ ...prev, [img.key]: null }))} />
            ))}
          </div>
        </Section>

        <Section title="Liens">
          <LinkFields links={links} form={form} set={set} />
        </Section>

        {children}

        <div className={styles.bar}>
          <div className={styles.barInner}>
            <span className={styles.barName}>{form.name.trim() || copy.titleNew}</span>
            <label className={styles.publishLabel}>
              <input type="checkbox" checked={form.published} onChange={set('published')} /> {copy.published}
            </label>
            {/* Une fiche qu'on crée n'a pas encore pu être annulée. */}
            {isEdit && (
              <label className={styles.publishLabel}>
                <input type="checkbox" checked={form.cancelled} onChange={set('cancelled')} /> {copy.cancelled}
              </label>
            )}
            <button className={`btn btn-primary ${styles.barSubmit}`} type="submit" disabled={saving}>
              {saving ? 'Enregistrement…'
                : isEdit ? 'Enregistrer'
                : form.published ? 'Créer et publier' : 'Créer le brouillon'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
