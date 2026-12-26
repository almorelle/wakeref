// Vérifie que la CSP de `vercel.json` suit ce dont le site dépend. Deux valeurs y
// sont écrites en dur et dérivent en silence :
//   - la version d'onnxruntime-web, que transformers.js charge depuis jsDelivr
//     (une mise à jour de paquet la change, et la dictée vocale serait bloquée) ;
//   - l'hôte Supabase (il change si le projet est restauré ailleurs).
//
//   node scripts/test-csp.mjs

import { existsSync, readFileSync } from 'fs'

const lire = (chemin) => readFileSync(new URL(`../${chemin}`, import.meta.url), 'utf8')
let echecs = 0
const verifie = (nom, ok, detail) => {
  if (!ok) { echecs++; console.error(`✗ ${nom}\n    ${detail}`) }
}

const csp = JSON.parse(lire('vercel.json')).headers
  .flatMap(h => h.headers)
  .find(h => /^content-security-policy(-report-only)?$/i.test(h.key))?.value
if (!csp) { console.error('✗ Aucune CSP dans vercel.json'); process.exit(1) }

const directives = Object.fromEntries(csp.split(';').map(d => {
  const [nom, ...sources] = d.trim().split(/\s+/)
  return [nom, sources]
}))

const { version } = JSON.parse(lire('node_modules/onnxruntime-web/package.json'))
const ort = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${version}/dist/`
for (const d of ['script-src', 'connect-src']) {
  verifie(`onnxruntime-web dans ${d}`, directives[d]?.includes(ort), `attendu : ${ort}`)
}

// Absent en CI : la version d'onnxruntime reste vérifiée.
const env = existsSync(new URL('../.env.local', import.meta.url)) ? lire('.env.local') : ''
const url = process.env.VITE_SUPABASE_URL || env.match(/^VITE_SUPABASE_URL=["']?([^"'\s]+)/m)?.[1]
if (url) {
  const { origin } = new URL(url)
  for (const d of ['connect-src', 'img-src', 'media-src']) {
    verifie(`Supabase dans ${d}`, directives[d]?.includes(origin), `attendu : ${origin}`)
  }
}

if (echecs) { console.error(`\n${echecs} échec(s).`); process.exit(1) }
console.log('CSP à jour.')
