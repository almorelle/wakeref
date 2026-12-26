import { useT } from '../i18n/useT'

// Échec de chargement d'une liste : annoncé, et toujours avec de quoi réessayer.
export default function LoadError({ className, text, onRetry }) {
  const tr = useT()
  return (
    <div className={className} role="alert">
      <p style={{ marginBottom: 14 }}>{text}</p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>{tr.retry}</button>
    </div>
  )
}
