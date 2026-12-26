import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const NOTIFY_EMAIL   = Deno.env.get('NOTIFY_EMAIL')
// Injectées par Supabase. `SUPABASE_SECRET_KEYS` est un objet JSON { nom: clé }.
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')
const SECRET_KEYS: Record<string, string> = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')
const SECRET_KEY     = SECRET_KEYS.default ?? Object.values(SECRET_KEYS)[0]

// Contrairement aux deux notifications, cette fonction est appelée DEPUIS LE
// NAVIGATEUR (Contact.jsx). Un secret partagé n'y protégerait rien : il serait
// dans le bundle, lisible par tous. Ce qu'on peut faire sans stocker le message
// (la politique de confidentialité promet qu'il ne transite que par courriel) :
// refuser ce qui n'est pas un message plausible, ne jamais interpréter le
// contenu, et plafonner les envois. Le plafond vit en base (migration 0042), qui
// ne retient que l'heure des envois.

// Bornes alignées sur les `maxLength` du formulaire : un visiteur de bonne foi
// ne peut pas les dépasser, seul un appel direct le peut.
const MAX = { name: 120, email: 254, message: 5000 }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Échappe le HTML : le message vient d'un formulaire public, sans compte. Sans
// ça, du balisage arriverait interprété dans la boîte mail de l'admin.
const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

// Le nom finit dans l'objet du mail : pas de retour à la ligne dans un en-tête.
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ')

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

// true = envoi permis, false = plafond atteint, null = base injoignable.
const claimSend = async (): Promise<boolean | null> => {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_contact_send`, {
      method: 'POST',
      // `apikey` seul : la clé secrète n'est pas un JWT, `Authorization` la refuserait.
      headers: { apikey: SECRET_KEY, 'Content-Type': 'application/json' },
      body: '{}',
    })
    if (res.ok) return (await res.json()) === true
    console.error('plafond', res.status, await res.text())
  } catch (e) {
    console.error('plafond', e)
  }
  return null
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }
  if (req.method !== 'POST') return json({ ok: false, reason: 'method' }, 405)

  if (!RESEND_API_KEY || !NOTIFY_EMAIL || !SUPABASE_URL || !SECRET_KEY) {
    // Échec bruyant plutôt que silencieux : le formulaire affiche une erreur au
    // lieu d'annoncer un envoi qui n'a pas eu lieu.
    console.error('config manquante', {
      resend: !!RESEND_API_KEY, notify: !!NOTIFY_EMAIL, url: !!SUPABASE_URL, secretKey: !!SECRET_KEY,
    })
    return json({ ok: false, reason: 'misconfigured' }, 500)
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
    if (!body || typeof body !== 'object') throw new Error('no body')
  } catch {
    return json({ ok: false, reason: 'bad payload' }, 400)
  }

  const name    = typeof body.name    === 'string' ? oneLine(body.name.trim())  : ''
  const email   = typeof body.email   === 'string' ? body.email.trim()          : ''
  const message = typeof body.message === 'string' ? body.message.trim()        : ''

  if (!EMAIL_RE.test(email) || !message
      || name.length > MAX.name || email.length > MAX.email || message.length > MAX.message) {
    return json({ ok: false, reason: 'invalid fields' }, 400)
  }

  // Après la validation : un message refusé ne consomme pas le plafond.
  const permis = await claimSend()
  if (permis === null) return json({ ok: false, reason: 'unavailable' }, 500)
  if (!permis) return json({ ok: false, reason: 'rate limited' }, 429)

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'WakeRef <contact@wakeref.app>',
      to: NOTIFY_EMAIL,
      reply_to: email,
      subject: `Message from ${name || email}`,
      html: `
        <h2>New contact message</h2>
        <table>
          ${name ? `<tr><td><strong>Name</strong></td><td>${esc(name)}</td></tr>` : ''}
          <tr><td><strong>Email</strong></td><td><a href="mailto:${esc(email)}">${esc(email)}</a></td></tr>
          <tr><td><strong>Message</strong></td><td style="white-space:pre-wrap">${esc(message)}</td></tr>
        </table>
      `,
    }),
  })

  // Sans ça, un rejet de Resend (domaine non vérifié, quota) ne laisse aucune
  // trace exploitable dans les logs de la fonction.
  if (!res.ok) console.error('resend', res.status, await res.text())

  return json({ ok: res.ok }, res.ok ? 200 : 500)
})
