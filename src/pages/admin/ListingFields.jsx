import { useEffect, useRef, useState } from 'react'
import { MAX_IMAGE_MB, refusSiTropLourd } from '../../lib/uploadLimits'
import Icon from '../../components/Icon'
import RemoteLogo from '../../components/RemoteLogo'
import styles from './CompetitionForm.module.css'

// Briques des formulaires compétition et camp, utilisées par `ListingForm` et
// par les emplacements que chaque enveloppe remplit. `ImageField` sert aussi aux
// fiches coach et park.

export function Section({ title, children }) {
  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {children}
    </section>
  )
}

/* Section repliée, pour ce qui se remplit rarement à la création. `filled` :
   nombre de champs remplis, affiché pour qu'un contenu replié ne passe pas
   inaperçu ; la section s'ouvre d'elle-même s'il y en a au chargement. */
export function FoldSection({ title, filled, children }) {
  const [initiallyOpen] = useState(filled > 0)
  return (
    // Un champ invalide dans un volet fermé bloquerait l'envoi sans rien
    // montrer : on rouvre avant que le navigateur cherche à y poser le focus.
    <details className={styles.section} open={initiallyOpen}
      onInvalidCapture={e => { e.currentTarget.open = true }}>
      <summary className={styles.foldHead}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        <span className={styles.foldInfo}>{filled > 0 ? `${filled} rempli${filled > 1 ? 's' : ''}` : 'Facultatif'}</span>
        <Icon name="chevron-right" className={styles.foldChevron} />
      </summary>
      <div className={styles.foldBody}>{children}</div>
    </details>
  )
}

export function LinkFields({ links, form, set }) {
  return (
    <div className={styles.row}>
      {links.map(l => (
        <div className="field" key={l.key}>
          <label htmlFor={`c-${l.key}`}>{l.label}</label>
          <input id={`c-${l.key}`} className="input" type="url" maxLength={500} value={form[l.key] || ''}
            onChange={set(l.key)} placeholder={l.ph} />
        </div>
      ))}
    </div>
  )
}

/* Une image et son aperçu. Rien n'est déposé ici : `file` part à
   l'enregistrement, `path` est l'image déjà en base (null = aucune ou retirée).
   `prepare` : transformation dès le choix (réduction d'une photo), pour que
   l'aperçu montre l'image qui sera déposée. `square` : recadrée comme la photo
   d'un coach sur le site, au lieu d'être contenue. */
export function ImageField({ label, hint, path, file, onFile, onRemove, toast, prepare, square = false }) {
  const [preview, setPreview] = useState(null)
  const inputRef = useRef(null)

  // L'URL d'aperçu retient l'image en mémoire tant qu'on ne la libère pas.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const pick = async (e) => {
    let picked = e.target.files?.[0]
    e.target.value = '' // re-choisir le même fichier doit redéclencher onChange
    if (!picked) return
    if (prepare) {
      try { picked = await prepare(picked) } catch {
        toast('Image illisible par le navigateur (essaie un JPEG ou un PNG).', 'error')
        return
      }
    }
    const refus = refusSiTropLourd(picked, MAX_IMAGE_MB)
    if (refus) { toast(refus, 'error'); return }
    setPreview(URL.createObjectURL(picked))
    onFile(picked)
  }

  const nom = label.toLowerCase()
  const imgClass = square ? styles.imageSquare : styles.imagePreview
  return (
    <div className={styles.image}>
      <div className={`${styles.imageBox} ${square ? styles.imageBoxSquare : ''}`}>
        {file && preview
          ? <img src={preview} alt={`Aperçu : ${nom}`} className={imgClass} />
          : <RemoteLogo path={path} alt={`Image actuelle : ${nom}`} className={styles.imageFrame}
              imgClassName={imgClass} fallback="Aucune image" eager />}
      </div>
      <div className={styles.imageBody}>
        <p className={styles.imageLabel}>{label}</p>
        <p className={styles.fileInfo}>{hint}</p>
        <div className={styles.imageActions}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => inputRef.current?.click()}
            aria-label={`${file || path ? 'Remplacer' : 'Choisir'} : ${nom}`}>
            <Icon name="upload" /> {file || path ? 'Remplacer' : 'Choisir'}
          </button>
          {(file || path) && (
            <button type="button" className="btn btn-ghost btn-sm"
              aria-label={`${file ? 'Annuler ce choix' : 'Retirer'} : ${nom}`}
              onClick={() => (file ? onFile(null) : onRemove())}>
              {file ? 'Annuler ce choix' : 'Retirer'}
            </button>
          )}
        </div>
        {file && (
          <p className={styles.fileInfo}>
            {path ? 'Remplacera l’image actuelle à l’enregistrement.' : 'Sera déposée à l’enregistrement.'}
          </p>
        )}
        <input ref={inputRef} type="file" accept="image/*" hidden onChange={pick} />
      </div>
    </div>
  )
}
