import { useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { dejaVuAujourdhui } from '../lib/vuDuJour'

/**
 * Incrémente le compteur d'une fiche de camp, une fois par jour et par
 * navigateur — le jumeau de `useTrackCompetitionView`. Compté par ID, pas par
 * URL : le slug est décoratif. Passer `null` tant que la fiche n'est pas
 * chargée : une URL qui finit en 404 ne doit rien écrire.
 */
export function useTrackCampView(id) {
  useEffect(() => {
    if (!id) return
    if (dejaVuAujourdhui('wakeref_camps_vues', id)) return
    supabase.rpc('track_camp_view', { cid: id }).then(() => {}, () => {})
  }, [id])
}
