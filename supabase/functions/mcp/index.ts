// Connecteur Claude (serveur MCP). Installation et coupure : docs/connecteur.md
//
// Ce n'est qu'un traducteur entre Claude et la base : la clé reçue est transmise
// telle quelle, et c'est la base qui la vérifie et borne ce qu'elle permet
// (migrations 0043 à 0046). Donc ici : clé PUBLIQUE seulement, jamais la clé secrète ni
// `service_role`, qui contourneraient ces contrôles.
//
// Se déploie avec `--no-verify-jwt` : la clé du connecteur n'est pas un JWT.
//
// Versions exactes à dessein : une dépendance s'exécute avec les secrets du projet
// dans son environnement. Ne pas les remplacer par des plages (`^`).
import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@2.5.0'
import { z } from 'npm:zod@4.6.7'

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
// Refus motivé par la base : son message est écrit pour être lu par Claude.
class Refus extends Error {}

// Hors refus motivés, les messages de la base vont dans les logs. La clé n'est
// jamais journalisée.
async function rpc(cle: string, fonction: string, corps: unknown = {}): Promise<unknown> {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${fonction}`, {
    method: 'POST',
    headers: {
      apikey: CLE_PUBLIQUE!,
      'x-wakeref-connector': cle,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(corps),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) {
    const detail = await res.text()
    // PT401 = refus de la base. Un autre 401 vient de la clé publique : c'est une
    // panne de configuration, à ne pas présenter comme une clé refusée.
    if (detail.includes('"PT401"')) throw new CleRefusee()
    if (/"PT4(22|29)"/.test(detail)) throw new Refus(JSON.parse(detail).message)
    console.error('rpc', fonction, res.status, detail)
    throw new Error('WakeRef ne répond pas correctement. Réessaie plus tard.')
  }
  return await res.json()
}

const lien = (quoi: string) => z.string().max(500).optional().describe(`${quoi} (https://…)`)

// `strictObject` : un champ inventé est refusé au lieu d'être ignoré en silence.
// La base revérifie tout ; ce schéma sert surtout à guider Claude.
const BROUILLON = z.strictObject({
  type: z.enum(['competition', 'camp']),
  nom: z.string().min(1).max(160).describe('Nom officiel, tel que sur la source, sans la date ni le park'),
  date_debut: z.string().optional().describe('AAAA-MM-JJ. Seulement si le jour exact est connu'),
  date_fin: z.string().optional().describe('AAAA-MM-JJ. Omettre pour un seul jour'),
  annee: z.number().int().optional().describe('À la place des dates, quand seule l’année est sûre'),
  park_id: z.number().int().optional().describe('Numéro venant de lister_parks ou de creer_fiche. Omettre si inconnu'),
  coach_ids: z.array(z.number().int()).max(20).optional().describe('Camps seulement. Numéros venant de lister_coachs ou de creer_fiche, dans l’ordre d’affichage'),
  international: z.boolean().optional().describe('Camps seulement. true = page « International », hors du calendrier principal. Pour les camps de coachs étrangers non francophones ; le lieu ne compte pas. Omettre en cas de doute'),
  affiliation: z.enum(['independent', 'federal']).optional().describe('Compétitions seulement. federal = organisée par une fédération'),
  tour_name: z.string().max(160).optional().describe('Compétitions seulement. Nom du circuit, orthographe identique aux autres étapes'),
  tour_url: lien('Compétitions seulement. Site du circuit'),
  info_url: lien('Page d’infos, ou publication d’origine'),
  entry_url: lien('Inscription'),
  organiser_instagram_url: lien('Compte Instagram de l’organisateur'),
  live_video_url: lien('Compétitions seulement. Live vidéo'),
  live_scoring_url: lien('Compétitions seulement. Live scoring'),
})

const FICHE = z.strictObject({
  type: z.enum(['park', 'coach']),
  nom: z.string().min(1).max(160).describe('Nom du park, ou prénom et nom du coach, tel que sur la source'),
  lien: lien('Park : site ou Instagram. Coach : profil Instagram. Omettre si inconnu'),
})

const texte = (t: string, isError = false) => ({ content: [{ type: 'text' as const, text: t }], isError })

function serveur(cle: string) {
  const server = new McpServer({ name: 'wakeref', version: '0.4.0' })

  server.registerTool('lister_parks', {
    title: 'Lister les parks',
    description: 'Tous les wakeparks enregistrés dans WakeRef : numéro, nom, lien. '
      + 'Sert à retrouver le park écrit sur une affiche, même mal orthographié.',
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => ({
    content: [{ type: 'text' as const, text: JSON.stringify(await rpc(cle, 'connector_lister_parks')) }],
  }))

  server.registerTool('lister_coachs', {
    title: 'Lister les coachs',
    description: 'Tous les coachs de wake camps enregistrés dans WakeRef : numéro, nom, Instagram. '
      + 'Sert à retrouver les coachs cités ou identifiés dans une publication.',
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => texte(JSON.stringify(await rpc(cle, 'connector_lister_coachs'))))

  server.registerTool('creer_fiche', {
    title: 'Créer un park ou un coach',
    description: 'Crée la fiche d’un park ou d’un coach absent de WakeRef et renvoie son numéro, à donner ensuite à creer_brouillon. '
      + 'À n’appeler qu’après avoir cherché dans lister_parks ou lister_coachs, montré la fiche à l’utilisateur et reçu son accord explicite. '
      + 'Ne rien inventer : omettre un lien inconnu.',
    inputSchema: FICHE,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (fiche) => {
    try {
      const { type, id, nom } = await rpc(cle, 'connector_creer_fiche', { fiche }) as { type: string; id: number; nom: string }
      const chemin = type === 'coach' ? 'coachs' : 'parks'
      return texte(`Fiche ${type} créée : n° ${id} (${nom}). https://wakeref.app/admin/${chemin}/${id}/edit`)
    } catch (e) {
      if (e instanceof Refus) return texte(`Refusé, rien n'a été créé. ${e.message}`, true)
      if (e instanceof CleRefusee) return texte("Clé refusée, rien n'a été créé.", true)
      // Contrairement à un brouillon, la fiche se retrouve par lister_*.
      console.error('creer_fiche', e instanceof Error ? e.message : 'inconnue')
      return texte('Réponse perdue : la fiche a peut-être été créée. Vérifier avec lister_parks ou lister_coachs avant de recommencer.', true)
    }
  })

  server.registerTool('creer_brouillon', {
    title: 'Créer un brouillon',
    description: 'Crée une compétition ou un wake camp NON PUBLIÉ dans WakeRef et renvoie son lien d’édition. '
      + 'À n’appeler qu’après avoir montré la fiche à l’utilisateur et reçu son accord explicite. '
      + 'Ne rien inventer : omettre un champ inconnu.',
    inputSchema: BROUILLON,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async (brouillon) => {
    try {
      const { type, id } = await rpc(cle, 'connector_creer_brouillon', { brouillon }) as { type: string; id: number }
      const chemin = type === 'camp' ? 'camps' : 'competitions'
      return texte(`Brouillon créé, non publié : https://wakeref.app/admin/${chemin}/${id}/edit`)
    } catch (e) {
      if (e instanceof Refus) return texte(`Refusé, rien n'a été créé. ${e.message}`, true)
      if (e instanceof CleRefusee) return texte("Clé refusée, rien n'a été créé.", true)
      // Réponse perdue : la fiche a pu être écrite. Recommencer ferait un doublon.
      console.error('creer_brouillon', e instanceof Error ? e.message : 'inconnue')
      return texte("Réponse perdue : le brouillon a peut-être été créé. Ne pas recommencer sans que l'utilisateur ait vérifié la liste dans l'admin.", true)
    }
  })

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
