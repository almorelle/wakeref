import { coachErreur, coachRefus } from '../../lib/coaches'
import CoachAvatar from '../../components/CoachAvatar'
import EntityPicker from './EntityPicker'
import styles from './Entities.module.css'

const COACH = {
  table: 'coaches',
  urlField: 'instagram_url',
  editPath: '/admin/coachs',
  refus: coachRefus,
  erreur: coachErreur,
  labels: {
    search: 'Ajouter un coach',
    placeholder: 'Chercher ou créer un coach…',
    newName: 'Nom du nouveau coach',
    url: 'Instagram (optionnel)',
    created: 'Coach créé. La photo s’ajoute depuis sa fiche.',
    failed: 'Liste des coachs illisible. Recharge la page.',
  },
}

const Thumb = ({ item, small }) => (
  <CoachAvatar coach={item} className={small ? styles.optionPhoto : undefined} />
)

export default function CoachPicker(props) {
  return <EntityPicker entity={COACH} Thumb={Thumb} {...props} />
}
