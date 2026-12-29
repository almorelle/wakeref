import { Fragment, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigationType } from 'react-router-dom'
import { useT } from '../i18n/useT'
import { useLanguage } from '../contexts/language-context'
import {
  competitionState, competitionPath, countdown, dateSegmentsNoYear, nextEvents, todayISO,
} from '../lib/competitionDates'
import { coachesOf } from '../lib/coaches'
import { nameHasPark } from '../lib/parks'
import { reducedMotion } from '../hooks/useReducedMotion'
import CoachAvatar from './CoachAvatar'
import Icon from './Icon'
import RemoteLogo from './RemoteLogo'
import styles from './CompetitionRibbon.module.css'

// Vrai une fois le ruban monté au moins une fois dans cette session JS. Sert à
// distinguer les deux « POP » que React Router ne sépare pas : le tout premier
// rendu d'une URL ouverte directement (où il faut ancrer) et un retour arrière
// vers une page déjà visitée (où le navigateur restitue une position qu'on ne
// doit pas écraser).
let mountedOnce = false

/**
 * Le fil des compétitions : une ligne de temps verticale, le futur en haut.
 *
 * Les lignes arrivent DÉJÀ triées et filtrées — le composant ne requête rien.
 * C'est ce qui lui permet de servir aussi bien l'agenda complet qu'une page de
 * circuit restreinte à une année : la même apparence, deux jeux de données.
 *
 * `suggest` : la ligne d'appel à contribution, posée en tête. Elle n'existe que
 * sur l'agenda complet — proposer une compétition depuis la page d'un circuit
 * laisserait croire qu'on la rattache à ce circuit.
 *
 * `timeline` : les mécaniques de FRISE — défilement initial jusqu'à
 * « aujourd'hui », séparateurs de millésime, repère « aujourd'hui », forme
 * compacte du passé et des autres années. Elles servent un fil long, qui court
 * sur plusieurs saisons et qu'on parcourt. Sur une liste courte tenant dans une
 * seule saison — la page d'un circuit —, elles deviennent du bruit : le titre de
 * la page annonce déjà l'année, et tailler différemment quatre étapes d'un même
 * circuit se lirait comme un défaut de rendu. Le passé reste distingué, mais par
 * l'encre seulement, comme le fil le faisait avant d'avoir une forme compacte.
 *
 * Avec elles vient l'AFFICHE du prochain rendez-vous : la ligne s'ouvre à sa place
 * dans le fil, l'affiche tenue par un scotch qui porte le délai. C'est la seule
 * différence de taille parmi les lignes à venir, et l'affiche la justifie. Sans
 * affiche, la date en tient lieu.
 *
 * `label` : ce que le lecteur d'écran annonce en entrant dans la liste. Sur une
 * page de circuit, « Compétitions » serait vrai mais inutile — c'est le nom du
 * circuit qui situe.
 *
 * `copy`, `toPath`, `suggestTo` : le même fil sert aussi les camps. Le
 * vocabulaire (libellés), le chemin d'une fiche et la cible de la ligne « ? »
 * sont passés par l'appelant ; par défaut, ce sont ceux des compétitions.
 *
 * `compactAfterMonths` : au-delà de ce délai, un événement à venir passe en forme
 * compacte, ses coachs en toutes lettres. Pour un fil dense (camps internationaux).
 *
 * `parkLogoFirst` : le logo du park passe avant celui de l'événement (camps
 * internationaux) ; celui de l'événement reste le repli.
 *
 * `parkInName` : le nom de la ligne devient « nom — wakepark », et le wakepark
 * quitte la ligne de méta (il y serait en double). Déjà dans le nom, il n'est pas répété. Les camps l'activent : un
 * nom de camp seul (« Wake camp ») dit rarement où il a lieu.
 */
export default function CompetitionRibbon({
  rows, suggest = false, timeline = true, label,
  copy, toPath = competitionPath, suggestTo = '/competitions/proposer',
  parkInName = false, compactAfterMonths = null, parkLogoFirst = false,
}) {
  const tr = useT()
  const t = copy || tr.competitions
  const { lang } = useLanguage()
  const anchorRef = useRef(null)
  const aheadRef = useRef(null)
  const navType = useNavigationType()
  // Transmis à la fiche : elle sait ainsi qu'on vient de CE fil, et son lien
  // « ← Compétitions » peut revenir en arrière au lieu d'ouvrir une page neuve.
  const { pathname } = useLocation()

  const now = new Date()
  const states = rows.map(c => competitionState(c, now))
  // L'année du LIEU, pas celle du navigateur : autour du Nouvel An les deux
  // divergent pendant plusieurs heures, et toute la saison en cours basculait
  // alors en forme compacte pour un visiteur à l'étranger.
  const thisYear = todayISO(now).slice(0, 4)
  // L'année affichée en pleine forme : l'année en cours tant qu'il lui reste un
  // événement à venir (annulés exclus, ils n'auront pas lieu) ; sinon l'année
  // suivante. Sans ce relais, un fil consulté en fin d'année passait entièrement
  // en compact, y compris la saison suivante — celle qu'on vient chercher
  // (choix du propriétaire, 2026-12-21).
  const yearOf = (r) => String(r.date_end || r.date_start).slice(0, 4)
  const currentHasAhead = rows.some((r, i) => states[i] !== 'past' && !r.cancelled && yearOf(r) === thisYear)
  const fullYear = currentHasAhead ? thisYear : String(Number(thisYear) + 1)
  let farFrom = null
  if (compactAfterMonths != null) {
    const limit = new Date(`${todayISO(now)}T00:00:00Z`)
    limit.setUTCMonth(limit.getUTCMonth() + compactAfterMonths)
    farFrom = limit.toISOString().slice(0, 10)
  }
  // Ancre : la compétition en cours, sinon la plus PROCHE à venir. Le tri étant
  // décroissant, celle-ci est la dernière du bloc à venir, juste avant le passé —
  // d'où les `lastIndexOf` plutôt que `indexOf`.
  // `competitionState` exclut déjà les annulées de l'état 'live', donc l'ancre ne
  // peut pas se poser sur un événement qui n'a pas lieu.
  const next = new Set(timeline ? nextEvents(rows, now) : [])
  let anchorIdx = next.size ? rows.findIndex(r => next.has(r)) : states.indexOf('live')
  if (anchorIdx === -1) {
    for (let i = states.length - 1; i >= 0; i--) {
      if (states[i] === 'upcoming' && !rows[i].cancelled) { anchorIdx = i; break }
    }
  }
  if (anchorIdx === -1) anchorIdx = states.lastIndexOf('upcoming')
  if (anchorIdx === -1) anchorIdx = 0
  // Ce que le défilement initial laisse AU-DESSUS de l'écran : sans l'annoncer, on
  // arrive sur un événement puis le passé, et on croit la saison finie après lui.
  const aheadCount = timeline
    ? rows.filter((r, i) => i < anchorIdx && states[i] !== 'past' && !r.cancelled).length
    : 0
  // Un écran vers le haut, et non le sommet : les dates suivantes sont juste là.
  const showAhead = () => window.scrollBy({
    top: -window.innerHeight * 0.75, behavior: reducedMotion() ? 'instant' : 'smooth',
  })

  // Le fil est chronologique et continu ; c'est le défilement initial qui place
  // le visiteur sur « maintenant ». Sans ça il atterrirait sur la plus ancienne
  // compétition de l'historique.
  //
  // Deux abstentions. Sur un retour arrière (POP), le navigateur restitue la
  // position et `ScrollToTop` s'efface volontairement pour la préserver : on
  // ferait exactement ce que ce composant existe pour éviter. Et si l'ancre est
  // déjà la première ligne, défiler ne ferait que pousser le titre hors écran.
  useEffect(() => {
    // Posé AVANT toute sortie : le drapeau décrit « le ruban a déjà été monté
    // dans cette session », un fait indépendant de la décision d'ancrer.
    const dejaMonte = mountedOnce
    mountedOnce = true
    if (!timeline) return
    if (dejaMonte && navType === 'POP') return
    const el = anchorRef.current
    // « Première ligne » = première entrée qui EST une ligne (`data-row`) : les
    // titres d'année et le repère du jour sont aussi des <li> du ruban.
    if (!el || el === el.parentElement?.querySelector(':scope > [data-row]')) return
    // Une ligne ouverte peut dépasser l'écran : on la cale par le HAUT (marge dans
    // le CSS), la centrer cacherait sa date. Le repère « n autres à venir », posé
    // juste au-dessus d'elle, doit rester à l'écran : c'est lui qu'on cale.
    if (el.hasAttribute('data-next')) (aheadRef.current || el).scrollIntoView({ block: 'start', behavior: 'instant' })
    else el.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [timeline, navType])

  return (
    /* `role="list"` : sous `list-style: none`, Safari/VoiceOver retire la
       sémantique de liste et n'annonce plus le nombre d'entrées. */
    <ol className={styles.ribbon} role="list" aria-label={label || t.title}>
      {suggest && (
        /* Première entrée du fil, au-dessus du premier millésime : on vient
           signaler une compétition à VENIR, et le futur est en haut. Même
           gabarit qu'une compétition — pastille au centre, carte sur le côté —
           pour qu'elle se lise comme une ligne du calendrier et non comme un
           encart. `right` : la première vraie entrée est à gauche, le zigzag
           continue. Ni date ni méta, seul le libellé. */
        <li data-row="" className={[styles.item, styles.right].filter(Boolean).join(' ')}>
          {/* Un SEUL lien par ligne, ici comme plus bas : logo, texte et affiche
              sont des poignées de la même destination, et plusieurs <a> vers la
              même cible s'annoncent en double au lecteur d'écran. C'est donc le
              lien qui porte la grille — et il ne reçoit les clics que sur ses
              cellules pleines, jamais sur la colonne vide du desktop. */}
          <Link to={suggestTo} className={styles.row}>
            <span className={`${styles.node} ${styles.nodeEmpty} ${styles.suggestNode}`}>
              <span className={styles.suggestMark} aria-hidden="true">?</span>
            </span>
            <span className={styles.card}>
              <span className={styles.name}>{t.suggest}</span>
            </span>
          </Link>
        </li>
      )}
      {rows.map((c, i) => {
        const state = states[i]
        const isYear = c.date_precision === 'year'
        // L'année de rattachement est celle de la FIN : une compétition du 28
        // décembre au 2 janvier se déroule pour l'essentiel dans l'année qui
        // commence, et c'est là qu'un lecteur la cherchera.
        const year = String(c.date_end || c.date_start).slice(0, 4)
        // Ruptures : le millésime quand l'année change en descendant, et le
        // repère « nous sommes ici » juste avant la première compétition passée.
        const newYear = i === 0 || year !== String(rows[i - 1].date_end || rows[i - 1].date_start).slice(0, 4)
        const firstPast = timeline && state === 'past' && (i === 0 || states[i - 1] !== 'past')
        // Sans compétition passée (saison fraîche), le repère n'apparaissait
        // nulle part : on le pose alors sous la dernière ligne à venir.
        const lastAhead = timeline && state !== 'past' && i === rows.length - 1 && !states.includes('past')

        // Annulée : traitée comme le passé, elle n'aura pas lieu.
        const tone = c.cancelled ? 'past' : state
        // Une compétition annulée n'est jamais « en live », même le jour dit.
        const isLive = state === 'live' && !c.cancelled
        // Forme compacte pour tout ce qui n'est pas imminent : le passé, et les
        // années autres que `fullYear` (cf. plus haut). Le fil reste
        // parcourable quand l'archive et les saisons lointaines grossissent.
        const isNext = next.has(c)
        const far = farFrom !== null && state === 'upcoming' && String(c.date_start) > farFrom
        const compact = timeline && !isNext && (state === 'past' || year !== fullYear || far)
        // Vide pour une compétition : seuls les camps chargent leurs coachs.
        const coaches = compact ? [] : coachesOf(c)
        const farCoaches = compact && far ? coachesOf(c).map(p => p.name).join(', ') : ''
        const when = (
          <span className={styles.when}>
            {isYear ? <span className={styles.fuzzy}>{t.dateTbd}</span> : (
              <>
                {dateSegmentsNoYear(c, lang).map((seg, n) => (
                  <span key={n} className={seg.isMonth ? styles.month : undefined}>{seg.text}</span>
                ))}
                {/* L'année n'est plus écrite sur la ligne, le titre collant la
                    porte ; au lecteur d'écran, elle reste dite. */}
                <span className="sr-only"> {year}</span>
              </>
            )}
          </span>
        )
        // Le logo du park, en petit tirage à côté de son nom. Seulement s'il n'est
        // pas déjà sur la ligne de temps, faute de logo propre à l'événement ; et
        // seulement dans l'agenda, les pages de circuit gardent leur ligne sobre.
        const parkPrint = timeline && !compact && !parkInName && c.wakepark && c.logo_path && c.park_logo_path
        const parkInMeta = !compact && !parkInName && c.wakepark && !parkPrint
        // Le scotch « en live » ferme la méta plutôt que d'occuper une ligne à lui.
        // La forme compacte n'y garde que l'état (annulée, en cours). Rendue
        // seulement si elle a un contenu, sinon elle laisse une ligne vide.
        const meta = (c.cancelled || (isLive && !isNext) || parkInMeta || farCoaches
          || (!compact && (c.tour_name || c.affiliation === 'federal'))) && (
          <span className={styles.meta}>
            {c.cancelled && <span className={styles.cancelledTag}>{t.cancelled}</span>}
            {parkInMeta && <span>{c.wakepark}</span>}
            {farCoaches && <span className={styles.farCoaches}><span className="sr-only">{t.withCoaches} </span>{farCoaches}</span>}
            {!compact && c.tour_name && <span>{c.tour_name}</span>}
            {!compact && c.affiliation === 'federal' && <span>{t.federal}</span>}
            {isLive && !isNext && (
              <span className={styles.liveTape}>
                <span className={styles.liveDot} aria-hidden="true" />{t.live}
              </span>
            )}
          </span>
        )
        const delay = isNext && !isLive ? countdown(c, now) : null
        // L'affiche, ou le panneau de date qui en tient lieu. Sans affiche, il passe
        // AVANT le texte (ici et à l'écran sur mobile) : la date ouvre chaque ligne.
        const panel = isNext && (
          <span className={styles.poster}>
            {/* Le scotch tient l'affiche ET porte le délai : un seul objet. */}
            <span className={styles.tape}>
              <span>
                {isLive
                  ? <><span className={styles.liveDot} aria-hidden="true" />{t.live}</>
                  : t.countdown[delay.unit].replace('{n}', delay.n)}
              </span>
            </span>
            <RemoteLogo
              path={c.poster_path}
              className={styles.sheet}
              imgClassName={styles.sheetImg}
              emptyClassName={styles.blank}
              eager
              fallback={when}
            />
          </span>
        )
        // Le titre d'année coiffe ses lignes : « 2027 » au-dessus des lignes de
        // 2027. Le repère « aujourd'hui » appartient à l'année en cours : posé
        // SOUS son titre quand la première ligne passée est de cette année-là,
        // au-dessus du titre suivant sinon (la ligne passée est plus ancienne).
        // L'erreur d'origine le posait toujours avant le titre, donc dans le
        // bloc de l'année d'au-dessus.
        const todayInYear = year >= thisYear
        // L'année en cours n'a aucune ligne (du futur au-dessus, du passé plus
        // ancien en dessous) : son titre n'existerait nulle part, et le repère se
        // lirait dans l'année d'au-dessus. On le pose seul, juste avant lui.
        const prevYear = i > 0 ? String(rows[i - 1].date_end || rows[i - 1].date_start).slice(0, 4) : null
        const gapYearMark = firstPast && year < thisYear && (prevYear === null || prevYear > thisYear)
        // Sans passé, le repère ferme le fil. Si la dernière ligne est d'une
        // année future, il tombait dans son bloc : titre de l'année en cours d'abord.
        const tailYearMark = lastAhead && year > thisYear
        const todayItem = (tail) => (
          <li className={tail && !tailYearMark ? `${styles.todayMark} ${styles.todayMarkTail}` : styles.todayMark}>
            <span>{t.todayMark}</span>
          </li>
        )
        return (
          <Fragment key={c.id}>
          {gapYearMark && yearItem(thisYear)}
          {firstPast && !todayInYear && todayItem(false)}
          {timeline && newYear && yearItem(year)}
          {firstPast && todayInYear && todayItem(false)}
          {i === anchorIdx && aheadCount > 0 && (
            <li className={styles.ahead} ref={aheadRef}>
              <button type="button" onClick={showAhead}>
                <Icon name="arrow-up" size={14} />
                {aheadCount > 1 ? t.aheadMany.replace('{n}', aheadCount) : t.aheadOne}
              </button>
            </li>
          )}
          <li
            data-row=""
            data-next={isNext ? '' : undefined}
            ref={i === anchorIdx ? anchorRef : undefined}
            // Les classes absentes sont filtrées : `styles.upcoming` n'existe pas
            // (l'état par défaut n'a pas de style propre) et interpolait la
            // chaîne « undefined » dans le DOM.
            className={[
              styles.item,
              styles[tone],
              i % 2 ? styles.right : styles.left,
              c.cancelled && styles.cancelled,
              compact && styles.compact,
              compact && far && styles.far,
              isNext && styles.next,
              isNext && !c.poster_path && styles.noPoster,
            ].filter(Boolean).join(' ')}
          >
            <Link to={toPath(c)} state={{ from: pathname }} className={styles.row}>
            {/* Sans logo propre à l'événement, celui du park.
                `RemoteLogo` retombe sur les initiales quand le fichier a disparu du
                bucket : un `<img>` brut laissait une case vide, et la ligne perdait
                son seul repère visuel. */}
            <RemoteLogo
              path={parkLogoFirst ? (c.park_logo_path || c.logo_path) : (c.logo_path || c.park_logo_path)}
              className={styles.node}
              imgClassName={styles.logo}
              emptyClassName={styles.nodeEmpty}
              fallback={<span className={styles.logoFallback} aria-hidden="true">{[...c.name].slice(0, 2).join('')}</span>}
            />
            {!c.poster_path && panel}
            <span className={styles.card}>
              {/* Prochain rendez-vous sans affiche : la date est sur le panneau. */}
              {(!isNext || c.poster_path) && when}
              <span className={styles.name}>
                {c.name}
                {/* Le park passe à la ligne d'un bloc : « Hip-Notics » se coupait au tiret. */}
                {parkInName && c.wakepark && !nameHasPark(c) && <> — <span className={styles.park}>{c.wakepark}</span></>}
              </span>
              {parkPrint ? (
                <span className={styles.withPrints}>
                  <span className={styles.prints}>
                    <RemoteLogo path={c.park_logo_path} className={`${styles.print} ${styles.parkPrint}`} imgClassName={styles.logo} />
                  </span>
                  <span className={styles.who}>{c.wakepark}{meta}</span>
                </span>
              ) : meta}
              {/* Les noms sont toujours écrits : un visage seul ne dit rien à qui ne
                  le connaît pas. Au-delà de deux, les prénoms suffisent. */}
              {coaches.length > 0 && (
                <span className={styles.withPrints}>
                  <span className={styles.prints}>
                    {coaches.map(p => <CoachAvatar key={p.id} coach={p} className={styles.print} />)}
                  </span>
                  <span className={styles.who}>
                    <span className="sr-only">{t.withCoaches} </span>
                    {coaches.map(p => (coaches.length > 2 ? p.name.split(' ')[0] : p.name)).join(', ')}
                  </span>
                </span>
              )}
            </span>
            {c.poster_path && panel}
            </Link>
          </li>
          {tailYearMark && yearItem(thisYear)}
          {lastAhead && todayItem(true)}
          </Fragment>
        )
      })}
    </ol>
  )
}

// Le titre d'une année : une entrée à part entière de la liste, enfant direct
// du ruban — c'est ce qui lui permet de rester COLLÉ sous la barre de navigation
// pendant tout le défilement (un `sticky` ne colle que dans son parent, et
// l'entrée d'une ligne ne fait qu'une ligne de haut). Le titre suivant, plus
// bas dans le DOM, se pose par-dessus en arrivant : on lit toujours l'année
// que l'on parcourt. Un vrai titre : au lecteur d'écran, il permet de sauter d'une
// année à l'autre.
const yearItem = (year) => (
  <li className={styles.year}><h2>{year}</h2></li>
)
