import { Link } from 'react-router-dom'
import { useT } from '../i18n/useT'
import { useLanguage } from '../contexts/language-context'
import { formatCompetitionDate } from '../lib/competitionDates'
import { campPath } from '../lib/camps'
import { nameHasPark } from '../lib/parks'
import styles from '../pages/CompetitionDetail.module.css'

// Liste simple de camps : date, nom, lieu. L'ordre est celui reçu.
export default function CampList({ camps }) {
  const tr = useT()
  const { lang } = useLanguage()
  return (
    <ul className={styles.siblings} role="list">
      {camps.map(c => (
        <li key={c.id}>
          <Link to={campPath(c)}>
            <span className={styles.sibWhen}>{formatCompetitionDate(c, lang)}</span>
            <span className={c.cancelled ? styles.struck : undefined}>
              {c.wakepark && !nameHasPark(c) ? `${c.name} — ${c.wakepark}` : c.name}
            </span>
            {c.cancelled && <span className={styles.cancelledTag}>{tr.camps.cancelled}</span>}
          </Link>
        </li>
      ))}
    </ul>
  )
}
