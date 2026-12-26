// Connecteur Claude (serveur MCP). Installation et coupure : docs/connecteur.md
//
// Ce n'est qu'un traducteur entre Claude et la base : la clé reçue est transmise
// telle quelle, et c'est la base qui la vérifie et borne ce qu'elle permet
// (migration 0043). Donc ici : clé PUBLIQUE seulement, jamais la clé secrète ni
// `service_role`, qui contourneraient ces contrôles.
//
// Se déploie avec `--no-verify-jwt` : la clé du connecteur n'est pas un JWT.
//
// Versions exactes à dessein : une dépendance s'exécute avec les secrets du projet
// dans son environnement. Ne pas les remplacer par des plages (`^`).
import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@2.5.0'

const URL_BASE = Deno.env.get('SUPABASE_URL')

// Nouveau format de clés d'abord ; l'ancienne clé anon peut avoir été désactivée.
function clePublique(): string | undefined {
  try {
    const cle = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default
    if (cle) return cle
  } catch { /* variable illisible : repli */ }
  return Deno.env.get('SUPABASE_ANON_KEY')
}
const CLE_PUBLIQUE = clePublique()

// Une demande d'outil tient en quelques lignes.
const MAX_OCTETS = 64 * 1024

const erreur = (status: number, message: string) =>
  new Response(JSON.stringify({ error: message }), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

class CleRefusee extends Error {}

// Les messages de la base vont dans les logs, pas à l'appelant. La clé n'est
// jamais journalisée.
async function rpc(cle: string, fonction: string): Promise<unknown> {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${fonction}`, {
    method: 'POST',
    headers: {
      apikey: CLE_PUBLIQUE!,
      'x-wakeref-connector': cle,
      'Content-Type': 'application/json',
    },
    body: '{}',
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    const detail = await res.text()
    // PT401 = refus de la base. Un autre 401 vient de la clé publique : c'est une
    // panne de configuration, à ne pas présenter comme une clé refusée.
    if (detail.includes('"PT401"')) throw new CleRefusee()
    console.error('rpc', fonction, res.status, detail)
    throw new Error('WakeRef ne répond pas correctement. Réessaie plus tard.')
  }
  return await res.json()
}

function serveur(cle: string) {
  const server = new McpServer({ name: 'wakeref', version: '0.1.0' })

  server.registerTool('lister_parks', {
    title: 'Lister les parks',
    description: 'Tous les wakeparks enregistrés dans WakeRef : numéro, nom, lien. '
      + 'Sert à retrouver le park écrit sur une affiche, même mal orthographié.',
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => ({
    content: [{ type: 'text' as const, text: JSON.stringify(await rpc(cle, 'connector_lister_parks')) }],
  }))

  return server
}

Deno.serve(async (req) => {
  if (!URL_BASE || !CLE_PUBLIQUE) {
    console.error('config manquante', { url: !!URL_BASE, cle: !!CLE_PUBLIQUE })
    return erreur(500, 'Configuration incomplète.')
  }
  if (req.method !== 'POST') return erreur(405, 'Méthode non autorisée.')

  // Le format d'abord : une clé mal formée ne coûte aucun appel à la base.
  const cle = req.headers.get('authorization')?.match(/^Bearer (wkr_[0-9a-f]{64})$/)?.[1]
  if (!cle) return erreur(401, 'Clé absente ou invalide.')

  // Lu ici, et borné en lisant : `content-length` peut manquer ou mentir.
  const morceaux: Uint8Array[] = []
  let taille = 0
  for await (const m of req.body ?? []) {
    taille += m.byteLength
    if (taille > MAX_OCTETS) return erreur(413, 'Requête trop volumineuse.')
    morceaux.push(m)
  }

  // Vérifiée à chaque requête : une clé fausse échoue dès l'ajout du connecteur,
  // et une clé supprimée ne voit même plus la liste des outils.
  try {
    await rpc(cle, 'connector_lister_parks')
  } catch (e) {
    if (e instanceof CleRefusee) return erreur(401, 'Clé absente ou invalide.')
    console.error('verification', e instanceof Error ? e.message : 'inconnue')
    return erreur(503, 'WakeRef est indisponible.')
  }

  const handler = createMcpHandler(() => serveur(cle))
  return handler.fetch(new Request(req.url, {
    method: 'POST', headers: req.headers, body: new Blob(morceaux as BlobPart[]),
  }))
})
