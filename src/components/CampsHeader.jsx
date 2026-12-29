import { NavLink } from 'react-router-dom'
import { useT } from '../i18n/useT'
import { CAMPS_INTL_PATH, CAMPS_PATH } from '../lib/camps'
import { COACHES_PATH } from '../lib/coaches'
import pageStyles from '../pages/Competitions.module.css'
import styles from './CampsHeader.module.css'

// Titre de la section et onglets de ses trois vues. Trois URL et non un état :
// chaque vue se partage, et le bouton retour fonctionne.
//
// Les onglets sont COLLANTS, sous la barre de navigation (toute la largeur
// sur mobile, celle du contenu au-delà) : le
// calendrier défile tout seul jusqu'au prochain camp à l'ouverture, et le titre de
// la page est alors hors écran. Les trois restent affichés, mobile compris : c'est
// l'onglet plein qui dit où l'on est (choix du propriétaire, 2026-12-29).
export default function CampsHeader({ subtitle }) {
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
          <NavLink to={CAMPS_INTL_PATH} end className={cls}>{tr.camps.viewIntl}</NavLink>
        </nav>
      </div>
    </>
  )
}
