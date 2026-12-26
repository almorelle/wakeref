import { useState, useEffect, useRef, useLayoutEffect } from 'react'
import { flushSync } from 'react-dom'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import LangSwitcher from './LangSwitcher'
import FigureCard from './FigureCard'
import LoadError from './LoadError'
import Spinner from './Spinner'
import { searchFigures } from '../lib/searchFigures'
import { useT } from '../i18n/useT'
import { useTheme } from '../contexts/theme-context'
import styles from './Navbar.module.css'
import Icon from './Icon'

// Nombre de résultats montrés dans le menu avant de renvoyer au catalogue.
const MENU_RESULTS_MAX = 8

export default function Navbar() {
  const tr = useT()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()

  const [open, setOpen] = useState(false)
  // Où porter le focus à l'ouverture : le champ de recherche quand on entre
  // par la loupe, le bouton « Fermer » quand on entre par le burger — pour ne
  // pas déclencher le clavier mobile de quelqu'un qui veut juste naviguer.
  const [focusTarget, setFocusTarget] = useState('close')
  const [menuQuery, setMenuQuery] = useState('')
  const [results, setResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)
  const [searchAttempt, setSearchAttempt] = useState(0)
  const searchRef = useRef(null)
  const closeRef = useRef(null)
  const burgerRef = useRef(null)
  const menuRef = useRef(null)

  // Menu ouvert, tout ce qui l'entoure devient inerte : sans ça, Tab partait
  // dans la page cachée dessous. Effet de layout, pour que l'inertie soit levée
  // avant qu'on rende le focus au burger.
  useLayoutEffect(() => {
    if (!open) return
    const around = [...menuRef.current.parentElement.children].filter(el => el !== menuRef.current)
    around.forEach(el => { el.inert = true })
    return () => around.forEach(el => { el.inert = false })
  }, [open])

  // Barre transparente en haut de page (la couverture démarre sous elle), puis
  // fond papier translucide dès qu'on défile.
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Le menu se referme à chaque changement de page. Ajusté pendant le rendu
  // plutôt que dans un effet : le panneau ne survit pas à la navigation, même
  // le temps d'une frame.
  const [seenPath, setSeenPath] = useState(location.pathname)
  if (seenPath !== location.pathname) {
    setSeenPath(location.pathname)
    if (open) setOpen(false)
  }

  // Menu ouvert : on bloque le défilement de la page et on écoute Échap.
  useEffect(() => {
    if (!open) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = e => {
      if (e.key !== 'Escape') return
      flushSync(() => setOpen(false))
      burgerRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    // Filet de sécurité : le focus posé pendant le geste (openMenu) peut être
    // repris par le bouton cliqué selon l'ordre mousedown/click du navigateur.
    // On le repose à la frame suivante, une fois le panneau réellement peint.
    const raf = requestAnimationFrame(() => {
      const el = focusTarget === 'search' ? searchRef.current : closeRef.current
      if (el && document.activeElement !== el) el.focus()
    })
    return () => {
      cancelAnimationFrame(raf)
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open, focusTarget])

  // Recherche vivante dans le menu, même moteur que la home et le catalogue.
  useEffect(() => {
    const q = menuQuery.trim()
    // Une réponse lente ne doit pas écraser celle d'une frappe plus récente.
    let perimee = false
    const timer = setTimeout(async () => {
      if (!q) { setResults(null); setSearching(false); setSearchFailed(false); return }
      setSearching(true)
      const data = await searchFigures(q).catch(() => null)
      if (perimee) return
      setResults(data)
      setSearchFailed(!data)
      setSearching(false)
    }, q ? 250 : 0)
    return () => { perimee = true; clearTimeout(timer) }
  }, [menuQuery, searchAttempt])

  // À la fermeture, le focus revient sur le bouton qui a ouvert le menu.
  const closeMenu = () => {
    // Rendu immédiat : tant que l'en-tête est `inert`, le burger refuse le focus.
    flushSync(() => setOpen(false))
    burgerRef.current?.focus()
  }

  // `flushSync` applique l'ouverture avant la fin du gestionnaire de clic : le
  // focus reste dans la tâche du geste utilisateur, condition pour que iOS
  // ouvre le clavier. Un focus différé (effet, rAF) ne le déclencherait pas.
  const openMenu = (target = 'close') => {
    flushSync(() => {
      setFocusTarget(target)
      setOpen(true)
    })
    const el = target === 'search' ? searchRef.current : closeRef.current
    // La lecture d'une propriété de mise en page force le recalcul de style :
    // un élément encore `visibility: hidden` pour le moteur n'est pas focusable.
    void el?.offsetWidth
    el?.focus()
  }

  const submitSearch = e => {
    e.preventDefault()
    const q = menuQuery.trim()
    setOpen(false)
    navigate(q ? `/figures?q=${encodeURIComponent(q)}` : '/figures')
  }

  const links = [
    { to: '/',        label: tr.home       },
    { to: '/figures', label: tr.figures    },
    { to: '/quiz',    label: tr.quiz       },
    { to: '/competitions',      label: tr.competitions.title },
    { to: '/wake-camps',             label: tr.camps.title },
    { to: '/composition',       label: tr.compo      },
    { to: '/entrainement-juge', label: tr.judge.nav  },
    { to: '/contact', label: tr.contact    },
  ]

  const searchingNow = menuQuery.trim().length > 0

  return (
    <>
      {/* Bandeau de tête : burger — titre — réglages et loupe. Aucun item de
          navigation n'occupe la page, tout vit dans le menu plein écran. */}
      {/* `overCover` : la barre survole la couverture vidéo, tout son contenu
          passe en clair. Uniquement sur l'accueil, et seulement tant qu'on n'a
          pas défilé — au-delà, le papier se pose dessous. */}
      <header
        className={`${styles.topbar} ${scrolled ? styles.scrolled : ''} ${
          location.pathname === '/' && !scrolled ? styles.overCover : ''
        }`}
      >
        <button
          type="button"
          ref={burgerRef}
          className={styles.burger}
          onClick={() => openMenu('close')}
          aria-label={tr.menu}
          aria-expanded={open}
          aria-controls="wr-menu"
        >
          <span /><span />
        </button>

        <NavLink to="/" className={styles.logo}>
          <span className={styles.logoMark} aria-hidden="true" />
          WakeRef
        </NavLink>

        <div className={styles.tools}>
          <button
            className={styles.toolBtn}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? tr.themeLight : tr.themeDark}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
          </button>
          <LangSwitcher />
          <button
            className={styles.toolBtn}
            onClick={() => openMenu('search')}
            aria-label={tr.searchPlaceholder}
          >
            <Icon name="search" size={18} />
          </button>
        </div>
      </header>

      {/* Menu plein écran : entre par la gauche, occupe tout le papier. */}
      <div
        ref={menuRef}
        id="wr-menu"
        className={`${styles.menu} ${open ? styles.menuOpen : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={tr.menu}
        /* Booléen, pas chaîne vide : React 19 traite `inert=""` comme false,
           le menu fermé restait donc navigable au clavier et exposé aux
           lecteurs d'écran. */
        inert={!open}
      >
        <div className={styles.menuTop}>
          <span className={`wordmark ${styles.menuWordmark}`}>WakeRef</span>
          <button
            ref={closeRef}
            className={styles.menuClose}
            onClick={closeMenu}
            aria-label={tr.close}
          >
            <Icon name="x" size={22} />
          </button>
        </div>

        <form className={styles.menuSearch} onSubmit={submitSearch} role="search">
          <Icon name="search" size={19} />
          <input
            ref={searchRef}
            type="search"
            className={styles.menuSearchInput}
            placeholder={tr.searchPlaceholder}
            aria-label={tr.searchPlaceholder}
            value={menuQuery}
            onChange={e => setMenuQuery(e.target.value)}
            autoComplete="off"
          />
          {menuQuery && (
            <button
              type="button"
              className={styles.menuClear}
              onClick={() => { setMenuQuery(''); searchRef.current?.focus() }}
              aria-label={tr.clearSearch}
            >
              <Icon name="x" size={17} />
            </button>
          )}
        </form>

        {/* Dès qu'on tape, les rubriques cèdent la place aux résultats : sinon
            six titres pleine page les repousseraient sous la ligne de flottaison. */}
        {/* Un résultat déjà ouvert ne change pas d'URL : la fermeture par
            changement de route ne suffit pas, on ferme sur le clic du lien. */}
        <p className="sr-only" role="status">
          {searchingNow && !searching && results
            ? (results.length ? tr.figureCount(results.length) : tr.noResults(menuQuery.trim()))
            : ''}
        </p>
        {searchingNow ? (
          <div
            className={styles.menuResults}
            onClick={e => { if (e.target.closest('a')) setOpen(false) }}
          >
            {searching && <Spinner />}
            {!searching && searchFailed && (
              <LoadError className={styles.menuEmpty} text={tr.loadError} onRetry={() => setSearchAttempt(n => n + 1)} />
            )}
            {!searching && results?.length === 0 && (
              <p className={styles.menuEmpty}>{tr.noResults(menuQuery.trim())}</p>
            )}
            {!searching && results?.slice(0, MENU_RESULTS_MAX).map((f, i) => (
              <FigureCard key={f.id} figure={f} index={i} />
            ))}
            {!searching && results?.length > MENU_RESULTS_MAX && (
              <button type="button" className={styles.menuMore} onClick={submitSearch}>
                {tr.seeAllResults(results.length)}
                <Icon name="arrow-right" size={15} />
              </button>
            )}
          </div>
        ) : (
          <nav className={styles.menuNav}>
            {links.map((l, i) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.to === '/'}
                className={({ isActive }) => `${styles.menuItem} ${isActive ? styles.menuItemActive : ''}`}
                style={{ '--i': i }}
                /* Fermeture explicite, et pas seulement via le changement de
                   page : cliquer l'item de la page courante ne change aucune
                   route, le menu serait resté ouvert sans réaction. Passer par
                   `closeMenu` remet aussi le focus sur le burger — sans quoi il
                   resterait sur un lien devenu `inert`. */
                onClick={closeMenu}
              >
                {l.label}
                {location.pathname === l.to && (
                  <span className={styles.menuHere}>— {tr.youAreHere}</span>
                )}
              </NavLink>
            ))}
          </nav>
        )}
      </div>
    </>
  )
}
