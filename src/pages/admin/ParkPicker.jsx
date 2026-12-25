import { parkErreur, parkRefus } from '../../lib/parks'
import EntityPicker from './EntityPicker'
import ParkLogo from './ParkLogo'

const PARK = {
  table: 'parks',
  urlField: 'url',
  editPath: '/admin/parks',
  refus: parkRefus,
  erreur: parkErreur,
  labels: {
    search: 'Wakepark',
    placeholder: 'Chercher ou créer un park…',
    newName: 'Nom du nouveau park',
    url: 'Site ou Instagram (optionnel)',
    created: 'Park créé. Le logo s’ajoute depuis sa fiche.',
    failed: 'Liste des parks illisible. Recharge la page.',
  },
}

const Thumb = ({ item, small }) => <ParkLogo park={item} small={small} />

// Un seul park par événement ; pour en changer, on retire le premier.
export default function ParkPicker({ value, onChange, ...props }) {
  return (
    <EntityPicker entity={PARK} Thumb={Thumb} single
      value={value ? [value] : []} onChange={list => onChange(list[0] || null)} {...props} />
  )
}
