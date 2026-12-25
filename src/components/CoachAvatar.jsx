import { coachInitials } from '../lib/coaches'
import RemoteLogo from './RemoteLogo'
import styles from './CoachAvatar.module.css'

// La photo d'un coach, ou ses initiales tant qu'il n'y en a pas (ou plus).
// Décorative : le nom est toujours écrit à côté, d'où l'`alt` vide. La taille
// vient de l'appelant (`className`) ; la photo remplit le carré, recadrée.
export default function CoachAvatar({ coach, className, eager = false }) {
  return (
    <RemoteLogo
      path={coach.photo_path}
      className={[styles.avatar, className].filter(Boolean).join(' ')}
      imgClassName={styles.img}
      emptyClassName={styles.empty}
      eager={eager}
      fallback={<span aria-hidden="true">{coachInitials(coach.name)}</span>}
    />
  )
}
