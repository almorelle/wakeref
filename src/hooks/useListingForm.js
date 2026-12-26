import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams, useSearchParams, useOutletContext } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { MAX_IMAGE_MB, refusSiTropLourd } from '../lib/uploadLimits'

const IMAGE_KEYS = ['poster_path', 'logo_path']
const NO_IMAGES = { poster_path: null, logo_path: null }

// L'année seule est stockée sur le 31 décembre : artefact de stockage, jamais
// affiché. Le dernier jour et non le premier : une fiche annoncée « en 2027 »
// reste à venir tant que 2027 court, et se range après les fiches datées de la
// même année dans le fil chronologique (migration 0017).
const yearOf = (iso) => (iso ? String(iso).slice(0, 4) : '')
const decLast = (year) => `${String(year).padStart(4, '0')}-12-31`
const isValidYear = (y) => /^\d{4}$/.test(y) && +y >= 2000 && +y <= 2100

const retirerImages = async (paths) => {
  if (paths.length) await supabase.storage.from('videos').remove(paths)
}

/**
 * État, chargement et enregistrement d'une fiche d'agenda (compétition ou camp).
 * Le rendu commun est dans `pages/admin/ListingForm.jsx`.
 *
 * `config` doit être une constante de module : elle est une dépendance de l'effet
 * de chargement, un objet recréé à chaque rendu rechargerait la fiche en boucle.
 *
 * - `table` : table Supabase, et préfixe des images dans le bucket
 * - `select`, `empty` : colonnes lues, valeurs d'une fiche neuve (ses clés sont
 *   aussi celles du formulaire)
 * - `listPath`, `copy` : route de la liste, libellés
 * - `loadItems(data)` → `{ items, error }` et `saveItems(id, items)` → message
 *   d'erreur ou null : la liste liée à la fiche (vidéos d'une compétition,
 *   coachs d'un camp), qui vit dans une autre table
 */
export function useListingForm(config) {
  const { table, select, empty, listPath, copy, loadItems, saveItems } = config
  const { id } = useParams()
  const isEdit = !!id
  const navigate = useNavigate()
  const { toast } = useOutletContext()
  // Une proposition reçue ouvre le formulaire avec le nom exact employé par
  // l'organisateur. `quand` et `lien` n'ont pas de champ où atterrir (la date est
  // libre, le lien n'est pas typé), donc ils s'affichent en bandeau plutôt que de
  // forcer un aller-retour vers la file.
  const [search] = useSearchParams()
  const quand = search.get('quand')
  const lien = search.get('lien')
  const submission = !isEdit && (quand || lien) ? { quand, lien } : null

  const [loading, setLoading] = useState(isEdit)
  const [saving, setSaving] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [form, setForm] = useState(() => (
    isEdit ? empty : { ...empty, name: [...(search.get('nom') || '')].slice(0, 160).join('') }
  ))
  // Deux images de nature différente : l'affiche (sur la fiche) et le logo
  // (repère dans le fil public). Aucun ratio n'est imposé : le rendu les contient
  // sans recadrer ni déformer.
  const [images, setImages] = useState(NO_IMAGES)
  // Les chemins tels qu'ENREGISTRÉS en base. `images` suit le formulaire
  // (« Retirer » le vide) : c'est donc contre `stored` qu'on repère l'objet qui
  // n'est plus référencé une fois la ligne écrite.
  const [stored, setStored] = useState(NO_IMAGES)
  const [files, setFiles] = useState(NO_IMAGES)
  // L'année vit dans son propre état : la faire transiter par `date_start` à
  // chaque frappe la repassait par padStart(4,'0'), et taper « 2 » affichait « 0002 ».
  const [year, setYear] = useState('')
  // Fiche du park (table `parks`, 0038), ou null.
  const [park, setPark] = useState(null)
  const [parkPending, setParkPending] = useState(false)
  const [items, setItems] = useState([])
  // Id d'une fiche créée ici même, dont la liste liée n'a pas pu s'enregistrer.
  const createdId = useRef(null)

  const set = (key) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setForm(prev => ({ ...prev, [key]: v }))
  }

  useEffect(() => {
    // Passage de /new à /:id/edit après une création incomplète : l'état à l'écran
    // est le bon, le relire effacerait la liste liée qu'il reste à enregistrer.
    if (!id || id === createdId.current) return
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase.from(table).select(select).eq('id', id).single()
      if (cancelled) return
      // On ne laisse pas un formulaire vide et éditable sur une fiche illisible :
      // l'enregistrer écraserait la ligne réelle avec des valeurs par défaut.
      if (error || !data) { toast(copy.notFound, 'error'); setLoadFailed(true); setLoading(false); return }
      setForm(Object.fromEntries(Object.keys(empty).map(k => [k, data[k] ?? empty[k]])))
      const loaded = { poster_path: data.poster_path || null, logo_path: data.logo_path || null }
      setImages(loaded)
      setStored(loaded)
      setYear(yearOf(data.date_start))
      setPark(data.park)
      const linked = await loadItems(data)
      if (cancelled) return
      // Sans ce garde-fou, un chargement raté afficherait une liste vide et la
      // sauvegarde suivante effacerait pour de bon les lignes existantes.
      if (linked.error) { toast(linked.error, 'error'); setLoadFailed(true) }
      setItems(linked.items)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [id, table, select, empty, copy, loadItems, toast])

  // `refus` : motif de blocage propre à l'appelant (lien vidéo invalide, coach en
  // cours de saisie), vérifié avant toute écriture.
  const save = async (e, refus) => {
    e.preventDefault()
    const isYear = form.date_precision === 'year'
    const blocage =
      (loadFailed && 'Chargement incomplet — recharge la page avant d’enregistrer.') ||
      (!form.name.trim() && copy.nameMissing) ||
      (isYear && !isValidYear(year) && 'Année invalide (2000–2100)') ||
      (!isYear && !form.date_start && 'Une date de début est requise') ||
      refus ||
      (parkPending && 'Un park est en cours de saisie : ajoute-le ou efface-le.')
    if (blocage) { toast(blocage, 'error'); return }

    // Les deux images sont pesées AVANT le premier dépôt : sinon une affiche
    // acceptée serait déjà dans le bucket quand le logo est refusé, et il
    // faudrait la rattraper.
    for (const key of IMAGE_KEYS) {
      const tropLourd = refusSiTropLourd(files[key], MAX_IMAGE_MB)
      if (tropLourd) { toast(tropLourd, 'error'); return }
    }
    setSaving(true)

    // Upload des images changées. Les nouveaux objets sont retenus pour être
    // retirés si l'écriture de la ligne échoue ensuite.
    const paths = { ...images }
    const uploaded = []
    for (const key of IMAGE_KEYS) {
      const file = files[key]
      if (!file) continue
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin'
      // Nom aléatoire, pas un horodatage : le bucket est public, et l'URL d'une
      // image de brouillon ne doit pas pouvoir se deviner.
      const path = `${table}/${crypto.randomUUID()}-${key === 'logo_path' ? 'logo' : 'affiche'}.${ext}`
      const { error: upErr } = await supabase.storage.from('videos')
        .upload(path, file, { contentType: file.type || undefined, upsert: false })
      if (upErr) {
        toast('Erreur upload : ' + upErr.message, 'error')
        await retirerImages(uploaded)
        setSaving(false); return
      }
      uploaded.push(path)
      paths[key] = path
    }

    // `date_start` est normalisé ici et pas seulement dans le champ année : basculer
    // le sélecteur sur « année seule » ne déclenche aucun onChange, et laisserait
    // une vraie date de juin étiquetée `year`, invisible à l'écran et fausse en base.
    const payload = {
      ...Object.fromEntries(Object.entries(form).map(([k, v]) =>
        [k, typeof v === 'string' ? (v.trim() || null) : v])),
      date_start: isYear ? decLast(year) : form.date_start,
      date_end: isYear ? null : (form.date_end || null),
      ...paths,
      park_id: park?.id ?? null,
    }

    const { data: saved, error } = isEdit
      ? await supabase.from(table).update(payload).eq('id', id).select('id').single()
      : await supabase.from(table).insert(payload).select('id').single()
    if (error) {
      // Les objets uploadés ne sont référencés par rien : on les retire plutôt
      // que de les laisser grossir un bucket qu'aucun écran ne liste.
      await retirerImages(uploaded)
      toast(error.message, 'error'); setSaving(false); return
    }
    // Les anciennes images ne sont supprimées qu'une fois la ligne écrite :
    // l'inverse détruisait l'objet même quand l'enregistrement échouait.
    // Remplacée OU retirée : dans les deux cas le chemin enregistré n'est plus
    // celui de la ligne. Comparer à `images` ratait le retrait, puisque
    // « Retirer » vide justement `images` : l'objet restait dans le bucket.
    await retirerImages(IMAGE_KEYS.filter(k => stored[k] && stored[k] !== paths[k]).map(k => stored[k]))

    const itemsError = await saveItems(saved.id, items)
    setSaving(false)
    if (itemsError) {
      // La fiche, elle, est enregistrée : on repart de cet état pour qu'un second
      // essai ne crée pas de doublon et ne redépose pas les images.
      setImages(paths)
      setStored(paths)
      setFiles(NO_IMAGES)
      toast(itemsError, 'error')
      if (!isEdit) {
        createdId.current = String(saved.id)
        navigate(`${listPath}/${saved.id}/edit`, { replace: true })
      }
      return
    }
    toast(isEdit ? copy.updated : copy.created, 'success')
    navigate(listPath)
  }

  return {
    isEdit, submission, loading, saving, toast,
    unreadable: loadFailed && isEdit && !form.name,
    form, set, year, setYear, park, setPark, setParkPending,
    images, setImages, files, setFiles, items, setItems, save,
  }
}
