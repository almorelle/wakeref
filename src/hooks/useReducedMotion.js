import { useSyncExternalStore } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

// Lecture ponctuelle, pour un gestionnaire d'événement (survol, défilement).
export const reducedMotion = () => window.matchMedia(QUERY).matches

const subscribe = (cb) => {
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}

// Le bloc `prefers-reduced-motion` d'index.css coupe les animations CSS, pas les
// vidéos : leur lecture automatique se décide ici.
export const useReducedMotion = () => useSyncExternalStore(subscribe, reducedMotion)
