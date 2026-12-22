// Alerte e-mail d'un camp proposé. Toute la logique (secret `x-wakeref-hook`,
// revalidation, échappement, Resend) est partagée avec les compétitions dans
// `../_shared/notifySubmission.ts` : ce fichier n'en fixe que les textes.
import { serveSubmissionNotification } from '../_shared/notifySubmission.ts'

serveSubmissionNotification({
  subject: '🏁 Nouveau camp proposé sur WakeRef',
  heading: 'Nouveau camp proposé',
  adminPath: '/admin/a-traiter?open=camps',
})
