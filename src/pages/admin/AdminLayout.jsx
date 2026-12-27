import { Suspense, useEffect, useState } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import ToastContainer from '../../components/Toast'
import styles from './AdminLayout.module.css'
import Icon from '../../components/Icon'

export default function AdminLayout() {
  const { session, loading, signOut } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [prevPath, setPrevPath] = useState(location.pathname)
  // Un seul hôte de toasts pour tout l'admin, porté par le layout qui, lui, ne se
  // démonte pas d'une page à l'autre : un « Compétition créée ! » suivi d'un
  // navigate() survit ainsi au changement d'écran. Les pages le lisent par
  // `useOutletContext()`.
  const { toasts, toast } = useToast()
  const logo = <><span className={styles.logoMark} aria-hidden="true" />WakeRef</>

  useEffect(() => {
    // La page demandée suit dans l'état du routeur, pas dans l'URL : personne ne
    // peut fabriquer un lien de connexion qui renvoie ailleurs.
    if (!loading && !session) navigate('/admin/login', { replace: true, state: { from: location } })
  }, [session, loading, navigate, location])

  // Échap ferme le drawer mobile (le clic sur le backdrop le fait déjà).
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  // Close the mobile menu on navigation (adjust state during render rather than
  // in an effect, which avoids an extra render pass).
  if (prevPath !== location.pathname) {
    setPrevPath(location.pathname)
    setMenuOpen(false)
  }

  if (loading) return <span className="spinner" style={{ marginTop: '3rem' }} />
  if (!session) return null

  const links = [
    { to: '/admin',               icon: 'layout-dashboard', label: 'Dashboard',   end: true },
    { to: '/admin/figures',       icon: 'list',              label: 'Figures'               },
    { to: '/admin/videos',        icon: 'video',             label: 'Vidéos'                },
    { to: '/admin/compositions',  icon: 'list',              label: 'Runs visiteurs'        },
    { to: '/admin/runs-entrainement-juge', icon: 'star',       label: 'Runs exam'             },
    { to: '/admin/parcours',      icon: 'arrow-zig-zag',     label: 'Cable setups'          },
    { to: '/admin/competitions',  icon: 'calendar-event',    label: 'Compétitions'          },
    { to: '/admin/camps',         icon: 'sun',               label: 'Wake camps'           },
    { to: '/admin/coachs',        icon: 'users',             label: 'Coachs'                },
    { to: '/admin/parks',         icon: 'map-pin',           label: 'Parks'                 },
    { to: '/admin/no-videos',     icon: 'video-off',         label: 'À compléter'           },
    { to: '/admin/a-traiter',     icon: 'inbox',             label: 'À traiter'             },
    { to: '/admin/vues',          icon: 'eye',               label: 'Vues'                  },
    { to: '/admin/special',       icon: 'eye-off',           label: 'Spécial'               },
  ]

  const sidebarContent = (
    <>
      <NavLink to="/" className={styles.logo}>
        {logo}
      </NavLink>
      <span className={styles.adminLabel}>Admin</span>
      <nav className={styles.nav}>
        {links.map(l => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}
          >
            <Icon name={l.icon} />
            {l.label}
          </NavLink>
        ))}
      </nav>
      <button className={styles.signout} onClick={() => { signOut(); navigate('/') }}>
        <Icon name="logout" /> Déconnexion
      </button>
    </>
  )

  return (
    <div className={styles.layout}>
      <aside className={styles.sidebar}>{sidebarContent}</aside>

      {/* Mobile topbar */}
      <header className={styles.mobileTopbar}>
        <NavLink to="/" className={styles.logo}>
          {logo}
        </NavLink>
        <button className="btn-icon" onClick={() => setMenuOpen(o => !o)} aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'} aria-expanded={menuOpen}>
          <Icon name={menuOpen ? 'x' : 'menu-2'} />
        </button>
      </header>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className={styles.backdrop} onClick={() => setMenuOpen(false)}>
          <aside className={styles.drawer} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Menu de navigation">
            {sidebarContent}
          </aside>
        </div>
      )}

      <ToastContainer toasts={toasts} />
      <main className={styles.main}>
        {/* Boundary locale : le chargement d'une page paresseuse ne remplace que
            le contenu, jamais le layout — sinon les toasts en cours partiraient avec. */}
        <Suspense fallback={<span className="spinner" />}>
          <Outlet context={{ toast }} />
        </Suspense>
      </main>
    </div>
  )
}
