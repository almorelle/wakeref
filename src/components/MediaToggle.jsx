import { useT } from '../i18n/useT'
import Icon from './Icon'

// Pause / lecture d'une vidéo qui part seule. `data-media-toggle` : le quiz
// s'en sert pour ne pas détourner la touche Entrée de ce bouton.
export default function MediaToggle({ paused, onToggle, className }) {
  const tr = useT()
  return (
    <button
      type="button"
      data-media-toggle=""
      className={className}
      onClick={onToggle}
      aria-label={paused ? tr.playVideo : tr.pauseVideo}
    >
      <Icon name={paused ? 'player-play' : 'player-pause'} size={18} />
    </button>
  )
}
