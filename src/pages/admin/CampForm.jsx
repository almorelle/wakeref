import { useState, useEffect } from 'react'
import { useNavigate, useParams, useSearchParams, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { externalUrl } from '../../lib/url'
import { MAX_IMAGE_MB, refusSiTropLourd } from '../../lib/uploadLimits'
import { coachesOf } from '../../lib/coaches'
import Icon from '../../components/Icon'
import CoachPicker from './CoachPicker'
import ParkPicker from './ParkPicker'
import styles from './CompetitionForm.module.css'

// Duplique CompetitionForm sans vidéos, circuit, affiliation ni live : un camp
// n'a que des liens d'inscription et d'information.
const LINKS = [
  { key: 'info_url',                label: 'Page d’infos',             ph: 'https://…' },
  { key: 'entry_url',               label: 'Inscription',              ph: 'https://…' },
  { key: 'organiser_instagram_url', label: 'Instagram de l’orga',      ph: 'https://instagram.com/…' },
]

const EMPTY = {
  name: '', date_start: '', date_end: '', date_precision: 'day',
  cancelled: false, info_url: '', entry_url: '', organiser_instagram_url: '',
  published: true,
}

// L'année seule se stocke au 31 décembre (cf. CompetitionForm, migration 0017).
const yearOf = (iso) => (iso ? String(iso).slice(0, 4) : '')
const decLast = (year) => `${String(year).padStart(4, '0')}-12-31`
const isValidYear = (y) => /^\d{4}$/.test(y) && +y >= 2000 && +y <= 2100

export default function CampForm() {
  const { id } = useParams()
  const isEdit = !!id
  const navigate = useNavigate()
  const { toast } = useOutletContext()
  // Une proposition reçue ouvre le formulaire avec le nom employé par
  // l'organisateur ; `quand` et `lien` s'affichent en bandeau (cf. CompetitionForm).
  const [search] = useSearchParams()
  const fromSubmission = !isEdit && (search.get('quand') || search.get('lien'))

  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving]   = useState(false)
  const [form, setForm]       = useState(() => (isEdit ? EMPTY : { ...EMPTY, name: [...(search.get('nom') || '')].slice(0, 160).join('') || EMPTY.name }))
  const [images, setImages] = useState({ poster_path: null, logo_path: null })
  // Chemins tels qu'enregistrés, figés au chargement : c'est contre eux qu'on
  // repère les objets devenus orphelins après écriture.
  const [stored, setStored] = useState({ poster_path: null, logo_path: null })
  const [files, setFiles] = useState({ poster_path: null, logo_path: null })
  const [year, setYear] = useState('')
  // Fiches coach du camp, dans l'ordre d'affichage (`camp_coaches`, 0035).
  const [coaches, setCoaches] = useState([])
  const [coachPending, setCoachPending] = useState(false)
  // Fiche du park (table `parks`, 0038), ou null.
  const [park, setPark] = useState(null)
  const [parkPending, setParkPending] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  const set = (key) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setForm(prev => ({ ...prev, [key]: v }))
  }

  useEffect(() => {
    if (!isEdit) return
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('camps')
        .select('*, park:parks(id, name, url, logo_path), camp_coaches(sort_order, coaches(id, name, instagram_url, photo_path))').eq('id', id).single()
      if (cancelled) return
      // Pas de formulaire vide et éditable sur une fiche illisible : l'enregistrer
      // écraserait la ligne réelle avec des valeurs par défaut.
      if (error || !data) { toast('Camp introuvable', 'error'); setLoadFailed(true); setLoading(false); return }
      setForm({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map(k => [k, data[k] ?? EMPTY[k]])) })
      const loaded = { poster_path: data.poster_path || null, logo_path: data.logo_path || null }
      setImages(loaded)
      setStored(loaded)
      setYear(yearOf(data.date_start))
      setPark(data.park)
      setCoaches(coachesOf(data))
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [id, isEdit, toast])

  const save = async (e) => {
    e.preventDefault()
    if (loadFailed) { toast('Chargement incomplet — recharge la page avant d’enregistrer.', 'error'); return }
    if (!form.name.trim()) { toast('Donne un nom au camp', 'error'); return }
    const isYearPrec = form.date_precision === 'year'
    if (isYearPrec && !isValidYear(year)) { toast('Année invalide (2000–2100)', 'error'); return }
    if (!isYearPrec && !form.date_start)  { toast('Une date de début est requise', 'error'); return }
    if (coachPending) { toast('Un coach est en cours de saisie : ajoute-le ou efface-le.', 'error'); return }
    if (parkPending) { toast('Un park est en cours de saisie : ajoute-le ou efface-le.', 'error'); return }
    setSaving(true)

    // Les deux images sont pesées AVANT le premier dépôt.
    for (const key of ['poster_path', 'logo_path']) {
      const refus = refusSiTropLourd(files[key], MAX_IMAGE_MB)
      if (refus) { toast(refus, 'error'); setSaving(false); return }
    }

    const paths = { ...images }
    const uploaded = []
    for (const key of ['poster_path', 'logo_path']) {
      const file = files[key]
      if (!file) continue
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'
      // Nom aléatoire : le bucket est public, l'URL d'un brouillon ne doit pas se deviner.
      const path = `camps/${crypto.randomUUID()}-${key === 'logo_path' ? 'logo' : 'affiche'}.${ext}`
      const { error: upErr } = await supabase.storage.from('videos')
        .upload(path, file, { contentType: file.type || undefined, upsert: false })
      if (upErr) {
        toast('Erreur upload : ' + upErr.message, 'error')
        if (uploaded.length) await supabase.storage.from('videos').remove(uploaded)
        setSaving(false); return
      }
      uploaded.push(path)
      paths[key] = path
    }

    // `date_start` normalisé ici aussi (cf. CompetitionForm) : basculer le
    // sélecteur ne déclenche aucun onChange sur la date.
    const payload = {
      ...Object.fromEntries(Object.entries(form).map(([k, v]) =>
        [k, typeof v === 'string' && !v.trim() ? null : (typeof v === 'string' ? v.trim() : v)])),
      name: form.name.trim(),
      date_start: isYearPrec ? decLast(year) : form.date_start,
      date_end: isYearPrec ? null : (form.date_end || null),
      ...paths,
      park_id: park?.id ?? null,
    }

    const { data: saved, error } = isEdit
      ? await supabase.from('camps').update(payload).eq('id', id).select('id').single()
      : await supabase.from('camps').insert(payload).select('id').single()
    if (error) {
      if (uploaded.length) await supabase.storage.from('videos').remove(uploaded)
      toast(error.message, 'error'); setSaving(false); return
    }
    // Remplacée OU retirée : dans les deux cas le chemin enregistré n'est plus
    // celui de la ligne. Comparer à `images` raterait le retrait.
    const orphans = ['poster_path', 'logo_path']
      .filter(k => stored[k] && stored[k] !== paths[k])
      .map(k => stored[k])
    if (orphans.length) await supabase.storage.from('videos').remove(orphans)

    // Seconde écriture : la liste des coachs, remplacée d'un bloc par la RPC.
    const { error: coachErr } = await supabase.rpc('set_camp_coaches', {
      cid: saved.id, ids: coaches.map(c => c.id),
    })
    setSaving(false)
    if (coachErr) {
      // Le camp, lui, est enregistré : on repart de cet état pour qu'un second
      // essai ne crée pas de doublon et ne redépose pas les images.
      setImages(paths)
      setStored(paths)
      setFiles({ poster_path: null, logo_path: null })
      toast('Camp enregistré, mais pas ses coachs : ' + coachErr.message, 'error')
      if (!isEdit) navigate(`/admin/camps/${saved.id}/edit`, { replace: true })
      return
    }
    toast(isEdit ? 'Camp mis à jour !' : 'Camp créé !', 'success')
    navigate('/admin/camps')
  }

  if (loading) return <span className="spinner" />

  if (loadFailed && isEdit && !form.name) {
    return (
      <div className={styles.page}>
        <p className={styles.empty}>Ce camp est introuvable ou illisible.</p>
        <button className="btn btn-primary" onClick={() => navigate('/admin/camps')}>
          ← Retour à la liste
        </button>
      </div>
    )
  }

  const isYear = form.date_precision === 'year'

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/camps')}>
          <Icon name="arrow-left" /> Retour
        </button>
        <h1 className={styles.title}>{isEdit ? 'Modifier le camp' : 'Nouveau camp'}</h1>
      </div>

      {fromSubmission && (
        <p className={styles.fromSubmission}>
          Proposition reçue — <strong>{search.get('quand')}</strong>
          {search.get('lien') && (
            <>{' · '}<a href={externalUrl(search.get('lien'))} target="_blank" rel="noopener noreferrer">
              {search.get('lien')}
            </a></>
          )}
        </p>
      )}

      <form onSubmit={save} className={styles.form}>
        <div className="field">
          <label htmlFor="c-name">Nom *</label>
          <input id="c-name" className="input" required maxLength={160} value={form.name}
            onChange={set('name')} placeholder="ex. Camp perfectionnement Sévrier" />
        </div>

        <p className={styles.groupTitle}>Quand</p>
        <div className="field">
          <label htmlFor="c-precision">Précision de la date</label>
          <select id="c-precision" className="input" value={form.date_precision} onChange={set('date_precision')}>
            <option value="day">Dates connues</option>
            <option value="year">Année seule (dates pas encore annoncées)</option>
          </select>
        </div>
        {isYear ? (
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

        <p className={styles.groupTitle}>Où</p>
        <ParkPicker value={park} onChange={setPark} onPending={setParkPending} toast={toast} />

        <p className={styles.groupTitle}>Liens</p>
        <div className={styles.links}>
          {LINKS.map(l => (
            <div className="field" key={l.key}>
              <label htmlFor={`c-${l.key}`}>{l.label}</label>
              <input id={`c-${l.key}`} className="input" type="url" maxLength={500} value={form[l.key] || ''}
                onChange={set(l.key)} placeholder={l.ph} />
            </div>
          ))}
        </div>

        <p className={styles.groupTitle}>Coachs</p>
        <CoachPicker value={coaches} onChange={setCoaches} onPending={setCoachPending} toast={toast} />

        <p className={styles.groupTitle}>Images</p>
        <div className={styles.row}>
          {[
            { key: 'poster_path', label: 'Affiche', hint: 'Affichée sur la fiche publique, dans son format d’origine.' },
            { key: 'logo_path',   label: 'Logo',    hint: 'Repère visuel dans le fil. Vide : celui du park est utilisé.' },
          ].map(img => (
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
            <input type="checkbox" checked={form.published} onChange={set('published')} /> Publié
          </label>
          <label className={styles.publishLabel}>
            <input type="checkbox" checked={form.cancelled} onChange={set('cancelled')} /> Annulé
          </label>
          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? 'Enregistrement…' : (isEdit ? 'Enregistrer' : 'Créer')}
          </button>
        </div>
      </form>
    </div>
  )
}
