import { useState, useEffect } from 'react'
import { useNavigate, useParams, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { parkErreur, parkRefus } from '../../lib/parks'
import Icon from '../../components/Icon'
import { ImageField } from './ListingFields'
import styles from './CompetitionForm.module.css'

export default function ParkForm() {
  const { id } = useParams()
  const isEdit = !!id
  const navigate = useNavigate()
  const { toast } = useOutletContext()
  const [loading, setLoading] = useState(isEdit)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [logo, setLogo] = useState(null)     // chemin conservé (null = retiré)
  const [stored, setStored] = useState(null) // chemin en base, pour l'orphelin
  const [picked, setPicked] = useState(null) // fichier choisi

  useEffect(() => {
    if (!isEdit) return
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from('parks')
        .select('name, url, logo_path').eq('id', id).single()
      if (cancelled) return
      if (error || !data) { setLoadFailed(true); setLoading(false); return }
      setName(data.name)
      setUrl(data.url || '')
      setLogo(data.logo_path)
      setStored(data.logo_path)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [id, isEdit])

  const save = async (e) => {
    e.preventDefault()
    const row = { name: name.trim(), url: url.trim() || null, logo_path: logo }
    const refus = parkRefus(row)
    if (refus) { toast(refus, 'error'); return }
    setSaving(true)

    if (picked) {
      const ext = (picked.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'
      row.logo_path = `parks/${crypto.randomUUID()}.${ext}`
      const { error: upErr } = await supabase.storage.from('videos')
        .upload(row.logo_path, picked, { contentType: picked.type || undefined, upsert: false })
      if (upErr) { toast('Erreur upload : ' + upErr.message, 'error'); setSaving(false); return }
    }

    // `.select` : une mise à jour qui ne touche aucune ligne ne lève pas d'erreur.
    const { data, error } = isEdit
      ? await supabase.from('parks').update(row).eq('id', id).select('id')
      : await supabase.from('parks').insert(row).select('id')
    if (error || !data?.length) {
      if (picked) await supabase.storage.from('videos').remove([row.logo_path])
      toast(error ? parkErreur(error) : 'Rien n’a été enregistré.', 'error')
      setSaving(false)
      return
    }
    if (stored && stored !== row.logo_path) await supabase.storage.from('videos').remove([stored])

    toast(isEdit ? 'Park mis à jour !' : 'Park créé !', 'success')
    navigate('/admin/parks')
  }

  if (loading) return <span className="spinner" />
  if (loadFailed) {
    return (
      <div className={styles.page}>
        <p className={styles.empty}>Ce park est introuvable ou illisible.</p>
        <button className="btn btn-primary" onClick={() => navigate('/admin/parks')}>← Retour à la liste</button>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/parks')}>
          <Icon name="arrow-left" /> Retour
        </button>
        <h1 className={styles.title}>{isEdit ? 'Modifier le park' : 'Nouveau park'}</h1>
      </div>

      <form onSubmit={save} className={styles.form}>
        <div className="field">
          <label htmlFor="park-name">Nom *</label>
          <input id="park-name" className="input" required maxLength={160} value={name}
            onChange={e => setName(e.target.value)} placeholder="ex. Hip-Notics" />
        </div>
        <div className="field">
          <label htmlFor="park-url">Site ou Instagram (optionnel)</label>
          <input id="park-url" className="input" type="url" maxLength={500} value={url}
            onChange={e => setUrl(e.target.value)} placeholder="https://…" />
        </div>
        {/* Déposé tel quel, pas réduit comme une photo de coach : `compressImage`
            réencode en JPEG et poserait un fond blanc sous un logo transparent. */}
        <ImageField label="Logo" toast={toast}
          hint="Sert de repère dans le fil quand l’événement n’a pas son propre logo."
          path={logo} file={picked} onFile={setPicked} onRemove={() => setLogo(null)} />

        <div className={styles.actions}>
          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? 'Enregistrement…' : (isEdit ? 'Enregistrer' : 'Créer')}
          </button>
        </div>
      </form>
    </div>
  )
}
