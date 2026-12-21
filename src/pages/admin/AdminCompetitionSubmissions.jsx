import ListingSubmissions from './ListingSubmissions'

// Enveloppe : la file vit dans `ListingSubmissions`, partagée avec les camps.
export default function AdminCompetitionSubmissions() {
  return (
    <ListingSubmissions
      table="competition_submissions"
      title="Propositions"
      newPath="/admin/competitions/new"
    />
  )
}
