import RemoteLogo from '../../components/RemoteLogo'
import styles from './Entities.module.css'

// Logo d'un park : contenu dans un carré, jamais recadré (contrairement à la
// photo d'un coach). Initiales à défaut.
export default function ParkLogo({ park, small = false }) {
  return (
    <RemoteLogo
      path={park.logo_path}
      className={`${styles.logoBox} ${small ? styles.optionPhoto : ''}`}
      imgClassName={styles.logoImg}
      emptyClassName={styles.logoEmpty}
      fallback={<span aria-hidden="true">{[...park.name].slice(0, 2).join('')}</span>}
    />
  )
}
