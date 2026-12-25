import { useState, useEffect } from 'react'
import { useNavigate, useParams, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { MAX_IMAGE_MB, refusSiTropLourd } from '../../lib/uploadLimits'
import { parkErreur, parkRefus } from '../../lib/parks'
import Icon from '../../components/Icon'
import RemoteLogo from '../../components/RemoteLogo'
import styles from './CompetitionForm.module.css'
import entityStyles from './Entities.module.css'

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
  const [picked, setPicked] = useState(null) // { file, url }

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

  // L'URL d'aperçu retient l'image en mémoire tant qu'on ne la libère pas.
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.url) }, [picked])

  // Déposé tel quel, pas réduit comme une photo de coach : `compressImage`
  // réencode en JPEG et poserait un fond blanc sous un logo transparent.
  const pick = (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // re-choisir le même fichier doit redéclencher onChange
    if (!file) return
    const refus = refusSiTropLourd(file, MAX_IMAGE_MB)
    if (refus) { toast(refus, 'error'); return }
    setPicked({ file, url: URL.createObjectURL(file) })
  }

  const save = async (e) => {
    e.preventDefault()
    const row = { name: name.trim(), url: url.trim() || null, logo_path: logo }
    const refus = parkRefus(row)
    if (refus) { toast(refus, 'error'); return }
    setSaving(true)

    if (picked) {
      const ext = (picked.file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'
      row.logo_path = `parks/${crypto.randomUUID()}.${ext}`
      const { error: upErr } = await supabase.storage.from('videos')
        .upload(row.logo_path, picked.file, { contentType: picked.file.type || undefined, upsert: false })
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
        <div className="field">
          <label htmlFor="park-logo">Logo</label>
          {picked
            ? <img src={picked.url} alt="Aperçu du nouveau logo" className={entityStyles.logoPreview} />
            : <RemoteLogo path={logo} imgClassName={entityStyles.logoPreview} eager />}
          <input id="park-logo" className="input" type="file" accept="image/*" onChange={pick} />
          <p className={styles.fileInfo}>
            Sert de repère dans le fil quand l’événement n’a pas son propre logo.
          </p>
          {(picked || logo) && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }}
              onClick={() => (picked ? setPicked(null) : setLogo(null))}>
              {picked ? 'Annuler ce choix' : 'Retirer le logo'}
            </button>
          )}
        </div>

        <div className={styles.actions}>
          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? 'Enregistrement…' : (isEdit ? 'Enregistrer' : 'Créer')}
          </button>
        </div>
      </form>
    </div>
  )
}
