import ListingAdmin from './ListingAdmin'

const AFFILIATION_LABELS = { federal: 'Fédérale', independent: 'Indépendante' }

const COPY = {
  title: 'Compétitions',
  count: (n) => `${n} compétition${n > 1 ? 's' : ''} référencée${n > 1 ? 's' : ''}`,
  add: 'Nouvelle compétition',
  empty: "Aucune compétition pour l'instant.",
  cancelled: 'Annulée',
  unpublished: 'Non publiée',
  markCancelled: 'Marquer annulée',
  markedCancelled: 'Compétition marquée annulée.',
  markedPublished: 'Compétition publiée.',
  markedUnpublished: 'Compétition dépubliée.',
  deleted: 'Compétition supprimée.',
}

export default function AdminCompetitions() {
  return (
    <ListingAdmin table="competitions" path="/admin/competitions" copy={COPY}
      extraCols="affiliation" badge={c => AFFILIATION_LABELS[c.affiliation] || c.affiliation} />
  )
}
