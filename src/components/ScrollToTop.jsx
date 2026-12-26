import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

// Position et hauteur de page par entrée d'historique. En mémoire seulement : un
// rechargement repart de zéro, et le navigateur s'en charge.
const positions = new Map()

/* Remonte en haut à chaque changement de page, et retrouve la position au retour.
 *
 * Une application à navigation côté client ne recharge pas le document : sans
 * ça, React Router remplace le contenu mais laisse la fenêtre où elle était.
 * Un lien cliqué dans le pied de page ouvrait donc la page suivante à
 * mi-hauteur, ou en bas.
 *
 * Trois précautions :
 * — On ne dépend que de `pathname`, jamais de `search`. Les filtres du
 *   catalogue et la recherche vivent dans la query string ; remonter à chaque
 *   frappe serait insupportable.
 * — Lien ancré : remonter annulerait précisément le saut demandé.
 * — Retour arrière (`POP`) : le navigateur restitue la position AVANT que les
 *   données soient là, sur une page réduite au spinner et au pied de page. On
 *   finissait tout en haut sur desktop et, sur mobile, tout en bas : le contenu
 *   s'insérait au-dessus du pied de page affiché. On la rétablit donc nous-mêmes
 *   tant que la page n'a pas retrouvé sa hauteur, sauf si la personne prend la
 *   main entre-temps. */
export default function ScrollToTop() {
  const { pathname, hash, key } = useLocation()
  const navigationType = useNavigationType()
  const keyRef = useRef(key)
  // null : on enregistre. Sinon un retour est en cours, et les défilements qu'il
  // provoque ne doivent pas écraser la position à retrouver.
  const restoring = useRef(null)

  useEffect(() => {
    const onChange = () => {
      const target = restoring.current
      const height = document.documentElement.scrollHeight
      if (!target) {
        positions.set(keyRef.current, { y: window.scrollY, height })
      } else if (target.height) {
        window.scrollTo({ top: target.y, behavior: 'instant' })
        // 10 % de marge : la page a pu perdre une ligne depuis.
        if (height >= target.height * 0.9) restoring.current = null
      }
    }
    // Avant le rendu de la page retrouvée, on cesse seulement d'enregistrer. Ce
    // rendu peut aussi avoir DÉJÀ eu lieu (React traite un `popstate` de façon
    // synchrone) : la restauration est alors partie, on n'y touche pas.
    const onPop = () => {
      const arrived = (window.history.state?.key ?? 'default') === keyRef.current
      if (!arrived) restoring.current = {}
    }
    const release = () => { if (restoring.current?.height) restoring.current = null }
    const inputs = ['wheel', 'touchstart', 'mousedown', 'keydown']

    const observer = new ResizeObserver(onChange)
    observer.observe(document.body)
    window.addEventListener('scroll', onChange, { passive: true })
    window.addEventListener('popstate', onPop)
    inputs.forEach(e => window.addEventListener(e, release, { passive: true }))
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', onChange)
      window.removeEventListener('popstate', onPop)
      inputs.forEach(e => window.removeEventListener(e, release))
    }
  }, [])

  useLayoutEffect(() => {
    keyRef.current = key
    const saved = navigationType === 'POP' ? positions.get(key) : null
    restoring.current = saved ? { ...saved } : null
    if (!saved) return
    window.scrollTo({ top: saved.y, behavior: 'instant' })
    // Page restée plus courte (données changées, panne) : on rend la main.
    const timer = setTimeout(() => { restoring.current = null }, 10000)
    return () => clearTimeout(timer)
  }, [key, navigationType])

  useEffect(() => {
    if (navigationType === 'POP' || hash) return
    window.scrollTo(0, 0)
  }, [pathname, hash, navigationType])

  return null
}
