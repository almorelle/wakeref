import { useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { dejaVuAujourdhui } from '../lib/vuDuJour'

/**
 * Incrémente le compteur d'une fiche coach, une fois par jour et par navigateur
 * — le jumeau de `useTrackCampView`. Passer `null` tant que la fiche n'est pas
 * chargée : une URL qui finit en 404 ne doit rien écrire.
 */
export function useTrackCoachView(id) {
  useEffect(() => {
    if (!id) return
    if (dejaVuAujourdhui('wakeref_coachs_vues', id)) return
    supabase.rpc('track_coach_view', { cid: id }).then(() => {}, () => {})
  }, [id])
}
