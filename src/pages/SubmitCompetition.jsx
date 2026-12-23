import { useT } from '../i18n/useT'
import SubmitListing from './SubmitListing'

// Enveloppe : le formulaire et sa validation vivent dans `SubmitListing`,
// partagé avec les camps.
export default function SubmitCompetition() {
  const tr = useT()
  return (
    <SubmitListing
      table="competition_submissions"
      path="/competitions/proposer"
      listPath="/competitions"
      listLabel={tr.competitions.title}
      copy={tr.submitComp}
      seo={{
        titleFr: 'Proposer une compétition',
        titleEn: 'Suggest a competition',
        descriptionFr: 'Une compétition de wakeboard, wakeskate ou wakeboard assis en cable manque au calendrier ? Signale-la en trois champs.',
        descriptionEn: 'A cable wakeboard, wakeskate or seated wakeboard competition missing from the calendar? Tell us in three fields.',
      }}
    />
  )
}
