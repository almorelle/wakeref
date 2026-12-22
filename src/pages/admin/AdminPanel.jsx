import Icon from '../../components/Icon'
import styles from './AdminPanel.module.css'

// Volet dépliable à compteur, partagé par « À compléter » et « À traiter ».
export default function AdminPanel({ icon, title, desc, count, open, onToggle, children }) {
  return (
    <div className={styles.panel}>
      <button className={styles.panelHead} onClick={onToggle} aria-expanded={open}>
        <Icon name={icon} />
        <span className={styles.panelTitle}>{title}</span>
        <span className={styles.panelDesc}>{desc}</span>
        <span className={styles.count}>{count}</span>
        <Icon name="chevron-right" className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} />
      </button>
      {open && children}
    </div>
  )
}
