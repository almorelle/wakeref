import ListingSubmissions from './ListingSubmissions'

// Enveloppe : la file vit dans `ListingSubmissions`, partagée avec les compétitions.
export default function AdminCampSubmissions() {
  return (
    <ListingSubmissions
      table="camp_submissions"
      title="Propositions de camps"
      newPath="/admin/camps/new"
    />
  )
}
