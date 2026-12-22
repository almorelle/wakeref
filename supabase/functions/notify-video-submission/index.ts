import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const NOTIFY_EMAIL   = Deno.env.get('NOTIFY_EMAIL')
// Secret partagé avec le webhook Supabase, le même que pour
// `notify-competition-submission`. `verify_jwt` ne protège rien ici : il est
// satisfait par la clé anon, qui est publique par construction. Sans ce
// contrôle, la fonction est un relais de mail ouvert — on poste directement le
// payload de son choix, sans passer par la table, donc sans le plafond de débit
// de `video_submissions`. Le webhook doit envoyer l'en-tête `x-wakeref-hook`.
const HOOK_SECRET = Deno.env.get('WAKEREF_HOOK_SECRET')

// Échappe le HTML : ces champs viennent d'un formulaire public, sans compte ni
// modération préalable. Sans ça, une soumission contenant du balisage
// arriverait interprétée dans la boîte mail de l'admin.
const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

// On re-valide plutôt que de faire confiance au payload : un lien qui n'est pas
// http(s) (`javascript:`…) n'est pas rendu cliquable.
const safeHref = (v: unknown) => {
  const s = String(v ?? '').trim()
  return /^https?:\/\//i.test(s) ? s : ''
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json' },
  })

serve(async (req) => {
  if (!RESEND_API_KEY || !NOTIFY_EMAIL || !HOOK_SECRET) {
    // Échec bruyant plutôt que silencieux : une clé absente ou tournée ferait
    // disparaître toutes les notifications sans laisser de trace.
    console.error('config manquante', {
      resend: !!RESEND_API_KEY, notify: !!NOTIFY_EMAIL, hook: !!HOOK_SECRET,
    })
    return json({ ok: false, reason: 'misconfigured' }, 500)
  }
  if (req.headers.get('x-wakeref-hook') !== HOOK_SECRET) {
    return json({ ok: false, reason: 'forbidden' }, 403)
  }

  let sub: Record<string, unknown>
  try {
    const payload = await req.json()
    sub = payload?.record
    if (!sub || typeof sub !== 'object') throw new Error('no record')
  } catch {
    // Corps illisible, ou événement autre qu'un INSERT (un DELETE n'envoie
    // qu'`old_record`) : rien à notifier, et surtout rien à faire échouer.
    return json({ ok: false, reason: 'bad payload' }, 400)
  }

  const n = Number(sub.figure_id)
  const figureId = sub.figure_id != null && Number.isInteger(n) ? n : null
  const href = safeHref(sub.source_url)
  const creatorHref = safeHref(sub.creator_url)

  const figureInfo = figureId != null ? `Trick ID: ${figureId}` : 'No trick specified'
  const creatorInfo = sub.creator_name
    ? `${esc(sub.creator_name)}${creatorHref ? ` — <a href="${esc(creatorHref)}">${esc(creatorHref)}</a>` : ''}`
    : 'Anonymous'

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'WakeRef <notifications@wakeref.app>',
      to: NOTIFY_EMAIL,
      subject: '📹 New video submission on WakeRef',
      html: `
        <h2>New video submission</h2>
        <table>
          <tr><td><strong>Trick</strong></td><td>${figureInfo}</td></tr>
          <tr><td><strong>URL</strong></td><td>${href ? `<a href="${esc(href)}">${esc(href)}</a>` : esc(sub.source_url)}</td></tr>
          ${sub.title ? `<tr><td><strong>Title</strong></td><td>${esc(sub.title)}</td></tr>` : ''}
          <tr><td><strong>Creator</strong></td><td>${creatorInfo}</td></tr>
          ${sub.caption ? `<tr><td><strong>Caption</strong></td><td style="white-space:pre-wrap">${esc(sub.caption)}</td></tr>` : ''}
        </table>
        <p><a href="https://wakeref.app/admin/a-traiter?open=videos">Review in admin →</a></p>
      `,
    }),
  })

  // Sans ça, un rejet de Resend (domaine non vérifié, quota) ne laisse aucune
  // trace exploitable dans les logs de la fonction.
  if (!res.ok) console.error('resend', res.status, await res.text())

  return json({ ok: res.ok }, res.ok ? 200 : 500)
})
