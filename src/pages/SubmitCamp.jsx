import { useT } from '../i18n/useT'
import { CAMPS_PATH, CAMPS_PROPOSE_PATH } from '../lib/camps'
import SubmitListing from './SubmitListing'

// Enveloppe : le formulaire et sa validation vivent dans `SubmitListing`,
// partagé avec les compétitions.
export default function SubmitCamp() {
  const tr = useT()
  return (
    <SubmitListing
      table="camp_submissions"
      path={CAMPS_PROPOSE_PATH}
      listPath={CAMPS_PATH}
      listLabel={tr.camps.title}
      copy={tr.submitCamp}
      seo={{
        titleFr: 'Proposer un camp',
        titleEn: 'Suggest a camp',
        descriptionFr: 'Un camp de wakeboard cable manque au calendrier ? Signale-le en trois champs.',
        descriptionEn: 'A cable wakeboard camp missing from the calendar? Tell us in three fields.',
      }}
    />
  )
}
