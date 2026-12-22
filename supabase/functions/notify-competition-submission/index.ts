// Alerte e-mail d'une compétition proposée. Toute la logique (secret
// `x-wakeref-hook`, revalidation, échappement, Resend) est partagée avec les
// camps dans `../_shared/notifySubmission.ts` : ce fichier n'en fixe que les textes.
import { serveSubmissionNotification } from '../_shared/notifySubmission.ts'

serveSubmissionNotification({
  subject: '🏁 Nouvelle compétition proposée sur WakeRef',
  heading: 'Nouvelle compétition proposée',
  adminPath: '/admin/a-traiter?open=competitions',
})
