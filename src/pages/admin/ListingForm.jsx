import { useNavigate } from 'react-router-dom'
import { externalUrl } from '../../lib/url'
import Icon from '../../components/Icon'
import ParkPicker from './ParkPicker'
import styles from './CompetitionForm.module.css'

const IMAGES = [
  { key: 'poster_path', label: 'Affiche', hint: 'Affichée sur la fiche publique, dans son format d’origine.' },
  { key: 'logo_path',   label: 'Logo',    hint: 'Repère visuel dans le fil. Vide : celui du park est utilisé.' },
]

// Rendu commun des formulaires compétition et camp ; l'état vient de
// `useListingForm`. Ce qui n'existe que d'un côté passe par les deux
// emplacements, jamais par un `if (camp)` ici : `where` (sous le park) et
// `children` (entre les liens et les images).
export default function ListingForm({ state, config, refus, where, children }) {
  const { listPath, copy, links } = config
  const {
    isEdit, submission, loading, saving, toast, unreadable,
    form, set, year, setYear, park, setPark, setParkPending,
    images, setImages, files, setFiles, save,
  } = state
  const navigate = useNavigate()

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

      <form onSubmit={e => save(e, refus)} className={styles.form}>
        <div className="field">
          <label htmlFor="c-name">Nom *</label>
          <input id="c-name" className="input" required maxLength={160} value={form.name}
            onChange={set('name')} placeholder={copy.namePlaceholder} />
        </div>

        <p className={styles.groupTitle}>Quand</p>
        <div className="field">
          <label htmlFor="c-precision">Précision de la date</label>
          <select id="c-precision" className="input" value={form.date_precision} onChange={set('date_precision')}>
            <option value="day">Dates connues</option>
            <option value="year">Année seule (dates pas encore annoncées)</option>
          </select>
        </div>
        {form.date_precision === 'year' ? (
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

        <p className={styles.groupTitle}>{copy.whereTitle}</p>
        <ParkPicker value={park} onChange={setPark} onPending={setParkPending} toast={toast} />
        {where}

        <p className={styles.groupTitle}>Liens</p>
        <div className={styles.links}>
          {links.map(l => (
            <div className="field" key={l.key}>
              <label htmlFor={`c-${l.key}`}>{l.label}</label>
              <input id={`c-${l.key}`} className="input" type="url" maxLength={500} value={form[l.key] || ''}
                onChange={set(l.key)} placeholder={l.ph} />
            </div>
          ))}
        </div>

        {children}

        <p className={styles.groupTitle}>Images</p>
        <div className={styles.row}>
          {IMAGES.map(img => (
            <div className="field" key={img.key}>
              <label htmlFor={`c-${img.key}`}>{img.label}</label>
              <input id={`c-${img.key}`} className="input" type="file" accept="image/*"
                onChange={e => setFiles(prev => ({ ...prev, [img.key]: e.target.files?.[0] || null }))} />
              <p className={styles.fileInfo}>{img.hint}</p>
              {images[img.key] && !files[img.key] && (
                <p className={styles.fileInfo}>
                  Actuel : {images[img.key].split('/').pop()}{' '}
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => setImages(prev => ({ ...prev, [img.key]: null }))}>
                    Retirer
                  </button>
                </p>
              )}
              {files[img.key] && <p className={styles.fileInfo}>Remplacera l’image actuelle à l’enregistrement.</p>}
            </div>
          ))}
        </div>

        <div className={styles.actions}>
          <label className={styles.publishLabel}>
            <input type="checkbox" checked={form.published} onChange={set('published')} /> {copy.published}
          </label>
          <label className={styles.publishLabel}>
            <input type="checkbox" checked={form.cancelled} onChange={set('cancelled')} /> {copy.cancelled}
          </label>
          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? 'Enregistrement…' : (isEdit ? 'Enregistrer' : 'Créer')}
          </button>
        </div>
      </form>
    </div>
  )
}
