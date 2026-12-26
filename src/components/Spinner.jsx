import { useT } from '../i18n/useT'

export default function Spinner() {
  const tr = useT()
  return <span className="spinner" role="status" aria-label={tr.loading} />
}
