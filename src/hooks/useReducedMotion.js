import { useMediaQuery } from './useMediaQuery'

const QUERY = '(prefers-reduced-motion: reduce)'

// Lecture ponctuelle, pour un gestionnaire d'événement (survol, défilement).
export const reducedMotion = () => window.matchMedia(QUERY).matches

// Le bloc `prefers-reduced-motion` d'index.css coupe les animations CSS, pas les
// vidéos : leur lecture automatique se décide ici.
export const useReducedMotion = () => useMediaQuery(QUERY)
