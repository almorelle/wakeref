import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useLanguage } from '../contexts/language-context'

// Surfaces rédigées en français seulement : elles le restent pour un lecteur
// d'écran, même quand le visiteur a choisi l'anglais ailleurs.
const FR_ONLY = /^\/(admin|juge|grille-composition|entrainement-juge\/voix)(\/|$)/

// Aligne <html lang> sur la langue affichée : c'est lui qui choisit la voix du
// lecteur d'écran.
export default function DocumentLang() {
  const { lang } = useLanguage()
  const { pathname } = useLocation()
  const docLang = FR_ONLY.test(pathname) ? 'fr' : lang
  useEffect(() => { document.documentElement.lang = docLang }, [docLang])
  return null
}
