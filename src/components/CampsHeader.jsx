import { NavLink } from 'react-router-dom'
import { useT } from '../i18n/useT'
import { CAMPS_INTL_PATH, CAMPS_PATH } from '../lib/camps'
import { COACHES_PATH } from '../lib/coaches'
import pageStyles from '../pages/Competitions.module.css'
import styles from './CampsHeader.module.css'

// Titre de la section et bascule entre ses deux vues. Deux URL et non un état :
// chaque vue se partage, et le bouton retour fonctionne.
//
// La bascule est COLLANTE : le calendrier défile tout seul jusqu'à
// « aujourd'hui » à l'ouverture, elle serait hors écran si elle restait sous le
// titre — et la vue par coach, introuvable.
//
// `intl` : l'entrée « International » n'apparaît que s'il y a un camp à y voir.
export default function CampsHeader({ subtitle, intl }) {
  const tr = useT()
  const cls = ({ isActive }) => (isActive ? styles.on : undefined)
  return (
    <>
      <header className={pageStyles.masthead}>
        <h1 className={pageStyles.title}>{tr.camps.title}</h1>
        <p className={pageStyles.subtitle}>{subtitle}</p>
      </header>
      <div className={styles.bar}>
        <nav className={styles.views} aria-label={tr.camps.viewsLabel}>
          <NavLink to={CAMPS_PATH} end className={cls}>{tr.camps.viewCalendar}</NavLink>
          <NavLink to={COACHES_PATH} end className={cls}>{tr.camps.viewCoaches}</NavLink>
          {intl && <NavLink to={CAMPS_INTL_PATH} end className={cls}>{tr.camps.viewIntl}</NavLink>}
        </nav>
      </div>
    </>
  )
}
