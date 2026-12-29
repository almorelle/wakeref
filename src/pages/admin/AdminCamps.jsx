import ListingAdmin from './ListingAdmin'

const COPY = {
  title: 'Wake camps',
  count: (n) => `${n} camp${n > 1 ? 's' : ''} référencé${n > 1 ? 's' : ''}`,
  add: 'Nouveau camp',
  empty: "Aucun camp pour l'instant.",
  cancelled: 'Annulé',
  unpublished: 'Non publié',
  markCancelled: 'Marquer annulé',
  markedCancelled: 'Camp marqué annulé.',
  markedPublished: 'Camp publié.',
  markedUnpublished: 'Camp dépublié.',
  deleted: 'Camp supprimé.',
}

export default function AdminCamps() {
  return (
    <ListingAdmin table="camps" path="/admin/camps" copy={COPY}
      extraCols="international" badge={c => c.international && 'International'} />
  )
}
