import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { coachesOf } from '../../lib/coaches'
import { useListingForm } from '../../hooks/useListingForm'
import CoachPicker from './CoachPicker'
import ListingForm from './ListingForm'
import styles from './CompetitionForm.module.css'

// Enveloppe : champs communs et enregistrement vivent dans `ListingForm` et
// `useListingForm`, partagés avec les compétitions. Propre aux camps : les coachs.
const CONFIG = {
  table: 'camps',
  listPath: '/admin/camps',
  select: '*, park:parks(id, name, url, logo_path), camp_coaches(sort_order, coaches(id, name, instagram_url, photo_path))',
  empty: {
    name: '', date_start: '', date_end: '', date_precision: 'day',
    cancelled: false, info_url: '', entry_url: '', organiser_instagram_url: '',
    published: true,
  },
  links: [
    { key: 'info_url',                label: 'Page d’infos',         ph: 'https://…' },
    { key: 'entry_url',               label: 'Inscription',          ph: 'https://…' },
    { key: 'organiser_instagram_url', label: 'Instagram de l’orga',  ph: 'https://instagram.com/…' },
  ],
  copy: {
    titleNew: 'Nouveau camp',
    titleEdit: 'Modifier le camp',
    namePlaceholder: 'ex. Camp perfectionnement Sévrier',
    whereTitle: 'Où',
    published: 'Publié',
    cancelled: 'Annulé',
    nameMissing: 'Donne un nom au camp',
    notFound: 'Camp introuvable',
    unreadable: 'Ce camp est introuvable ou illisible.',
    created: 'Camp créé !',
    updated: 'Camp mis à jour !',
  },
  // Les fiches coach, dans l'ordre d'affichage (`camp_coaches`, 0035), arrivent
  // avec le camp ; elles sont remplacées d'un bloc par la RPC.
  loadItems: (camp) => ({ items: coachesOf(camp) }),
  saveItems: async (cid, coaches) => {
    const { error } = await supabase.rpc('set_camp_coaches', { cid, ids: coaches.map(c => c.id) })
    return error ? 'Camp enregistré, mais pas ses coachs : ' + error.message : null
  },
}

export default function CampForm() {
  const state = useListingForm(CONFIG)
  const [coachPending, setCoachPending] = useState(false)

  return (
    <ListingForm state={state} config={CONFIG}
      refus={coachPending ? 'Un coach est en cours de saisie : ajoute-le ou efface-le.' : null}>
      <p className={styles.groupTitle}>Coachs</p>
      <CoachPicker value={state.items} onChange={state.setItems} onPending={setCoachPending} toast={state.toast} />
    </ListingForm>
  )
}
