import { Component } from 'react'
import { useLocation } from 'react-router-dom'
import { useT } from '../i18n/useT'

// Dernier filet : sans lui, une erreur de rendu ou un chunk de route qui ne se
// charge pas (réseau coupé, déploiement entre-temps) laisse une page blanche.
class Boundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  // Changer de page efface l'erreur : le reste du site n'est pas en cause.
  componentDidUpdate(prev) {
    if (this.state.failed && prev.path !== this.props.path) this.setState({ failed: false })
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

// Recharger plutôt que réessayer sur place : `React.lazy` garde en mémoire
// l'échec d'un import, seul un rechargement le redemande.
function Fallback() {
  const tr = useT()
  return (
    <div className="page-container" role="alert" style={{ padding: '8rem 1.5rem', textAlign: 'center' }}>
      <p style={{ marginBottom: 14 }}>{tr.pageError}</p>
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
        {tr.reload}
      </button>
    </div>
  )
}

export default function ErrorBoundary({ children }) {
  const { pathname } = useLocation()
  return <Boundary path={pathname} fallback={<Fallback />}>{children}</Boundary>
}
