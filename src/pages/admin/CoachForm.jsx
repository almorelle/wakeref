import { useState, useEffect } from 'react'
import { useNavigate, useParams, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { compressImage } from '../../lib/compressImage'
import { coachErreur, coachRefus } from '../../lib/coaches'
import Icon from '../../components/Icon'
import { ImageField } from './ListingFields'
import styles from './CompetitionForm.module.css'

const reduire = (file) => compressImage(file, { maxSide: 800 })

export default function CoachForm() {
  const { id } = useParams()
  const isEdit = !!id
  const navigate = useNavigate()
  const { toast } = useOutletContext()
  const [loading, setLoading] = useState(isEdit)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [instagram, setInstagram] = useState('')
  const [photo, setPhoto] = useState(null)   // chemin conservé (null = retirée)
  const [stored, setStored] = useState(null) // chemin en base, pour l'orphelin
  const [picked, setPicked] = useState(null) // image choisie, déjà réduite

  useEffect(() => {
    if (!isEdit) return
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('coaches')
        .select('name, instagram_url, photo_path').eq('id', id).single()
      if (cancelled) return
      if (error || !data) { setLoadFailed(true); setLoading(false); return }
      setName(data.name)
      setInstagram(data.instagram_url || '')
      setPhoto(data.photo_path)
      setStored(data.photo_path)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [id, isEdit])

  const save = async (e) => {
    e.preventDefault()
    const row = { name: name.trim(), instagram_url: instagram.trim() || null, photo_path: photo }
    const refus = coachRefus(row)
    if (refus) { toast(refus, 'error'); return }
    setSaving(true)

    if (picked) {
      row.photo_path = `coachs/${crypto.randomUUID()}.jpg`
      const { error: upErr } = await supabase.storage.from('videos')
        .upload(row.photo_path, picked, { contentType: 'image/jpeg', upsert: false })
      if (upErr) { toast('Erreur upload : ' + upErr.message, 'error'); setSaving(false); return }
    }

    // `.select` : une mise à jour qui ne touche aucune ligne ne lève pas d'erreur.
    const { data, error } = isEdit
      ? await supabase.from('coaches').update(row).eq('id', id).select('id')
      : await supabase.from('coaches').insert(row).select('id')
    if (error || !data?.length) {
      if (picked) await supabase.storage.from('videos').remove([row.photo_path])
      toast(error ? coachErreur(error) : 'Rien n’a été enregistré.', 'error')
      setSaving(false)
      return
    }
    if (stored && stored !== row.photo_path) await supabase.storage.from('videos').remove([stored])

    toast(isEdit ? 'Coach mis à jour !' : 'Coach créé !', 'success')
    navigate('/admin/coachs')
  }

  if (loading) return <span className="spinner" />
  if (loadFailed) {
    return (
      <div className={styles.page}>
        <p className={styles.empty}>Ce coach est introuvable ou illisible.</p>
        <button className="btn btn-primary" onClick={() => navigate('/admin/coachs')}>← Retour à la liste</button>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/coachs')}>
          <Icon name="arrow-left" /> Retour
        </button>
        <h1 className={styles.title}>{isEdit ? 'Modifier le coach' : 'Nouveau coach'}</h1>
      </div>

      <form onSubmit={save} className={styles.form}>
        <div className="field">
          <label htmlFor="coach-name">Nom *</label>
          <input id="coach-name" className="input" required maxLength={160} value={name}
            onChange={e => setName(e.target.value)} placeholder="ex. Prénom Nom" />
        </div>
        <div className="field">
          <label htmlFor="coach-ig">Instagram (optionnel)</label>
          <input id="coach-ig" className="input" type="url" maxLength={500} value={instagram}
            onChange={e => setInstagram(e.target.value)} placeholder="https://instagram.com/…" />
        </div>

        <ImageField label="Photo" square toast={toast} prepare={reduire}
          hint="Affichée en carré, réduite automatiquement. À publier avec l’accord de la personne. Sans photo, le site montre ses initiales."
          path={photo} file={picked} onFile={setPicked} onRemove={() => setPhoto(null)} />

        <div className={styles.actions}>
          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? 'Enregistrement…' : (isEdit ? 'Enregistrer' : 'Créer')}
          </button>
        </div>
      </form>
    </div>
  )
}
