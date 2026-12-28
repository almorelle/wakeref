import { supabase } from '../../lib/supabase'
import { useListingForm } from '../../hooks/useListingForm'
import Icon from '../../components/Icon'
import { FoldSection, LinkFields, Section } from './ListingFields'
import ListingForm from './ListingForm'
import VideoThumbField from './VideoThumbField'
import styles from './CompetitionForm.module.css'

// Enveloppe : champs communs et enregistrement vivent dans `ListingForm` et
// `useListingForm`, partagés avec les camps. Propres aux compétitions :
// l'affiliation, le circuit, le live et les vidéos.
//
// Une fiche n'est qu'un carrefour de liens : rien n'est obligatoire hormis le
// nom, la date et l'affiliation. Une coquille vide est un état final valide,
// c'est même le principe du squelette de saison.
const CONFIG = {
  table: 'competitions',
  listPath: '/admin/competitions',
  select: '*, park:parks(id, name, url, logo_path)',
  empty: {
    name: '', date_start: '', date_end: '', date_precision: 'day',
    affiliation: 'independent', tour_name: '', tour_url: '', cancelled: false,
    info_url: '', entry_url: '', live_video_url: '', live_scoring_url: '',
    organiser_instagram_url: '', published: true,
  },
  links: [
    { key: 'info_url',                label: 'Page d’infos',         ph: 'https://…' },
    { key: 'entry_url',               label: 'Inscription',          ph: 'https://…' },
    { key: 'organiser_instagram_url', label: 'Instagram de l’orga',  ph: 'https://instagram.com/…' },
  ],
  copy: {
    titleNew: 'Nouvelle compétition',
    titleEdit: 'Modifier la compétition',
    namePlaceholder: 'ex. Coupe de la Ligue AURA',
    published: 'Publiée',
    cancelled: 'Annulée',
    nameMissing: 'Donne un nom à la compétition',
    notFound: 'Compétition introuvable',
    unreadable: 'Cette compétition est introuvable ou illisible.',
    created: 'Compétition créée !',
    updated: 'Compétition mise à jour !',
  },
  loadItems: async (comp) => {
    const { data, error } = await supabase.from('competition_videos')
      .select('id, url, title, sort_order').eq('competition_id', comp.id).order('sort_order')
    return { items: data || [], error: error ? 'Vidéos illisibles — enregistrement bloqué.' : null }
  },
  // Le jeu complet est remplacé d'un bloc par la RPC (migration 0041).
  saveItems: async (cid, videos) => {
    const vids = videos.filter(v => v.url.trim())
      .map(v => ({ url: v.url.trim(), title: v.title?.trim() || null }))
    const { error } = await supabase.rpc('set_competition_videos', { cid, vids })
    return error ? 'Compétition enregistrée, mais les vidéos ont échoué : ' + error.message : null
  },
}

// À part des autres liens : ils n'existent qu'à l'approche de l'événement.
const LIVE_LINKS = [
  { key: 'live_video_url',   label: 'Live vidéo',   ph: 'https://youtube.com/…' },
  { key: 'live_scoring_url', label: 'Live scoring', ph: 'https://…' },
]

// Le CHECK de `competition_videos` refuserait tout le lot, une fois la fiche déjà
// enregistrée : on le dit avant.
const lienInvalide = ({ url }) => {
  const u = url.trim()
  return u && (u.length > 500 || !/^https?:\/\//i.test(u))
}

export default function CompetitionForm() {
  const state = useListingForm(CONFIG)
  const { form, set, items: videos, setItems: setVideos } = state

  // Clé stable : sans elle, retirer une ligne du milieu déplace le focus et le
  // curseur sur la ligne suivante (React réconcilie par position).
  const addVideo    = () => setVideos(prev => [...prev, { id: null, uid: `new-${Date.now()}-${prev.length}`, url: '', title: '', sort_order: prev.length }])
  const removeVideo = (i) => setVideos(prev => prev.filter((_, n) => n !== i))
  const setVideo    = (i, key) => (e) =>
    setVideos(prev => prev.map((v, n) => (n === i ? { ...v, [key]: e.target.value } : v)))

  const filled = LIVE_LINKS.filter(l => form[l.key]?.trim()).length + videos.filter(v => v.url.trim()).length

  const about = (
    <Section title="Affiliation et circuit">
      <div className="field">
        <label htmlFor="c-affiliation">Affiliation</label>
        <select id="c-affiliation" className="input" value={form.affiliation} onChange={set('affiliation')}>
          <option value="independent">Indépendante</option>
          <option value="federal">Fédérale</option>
        </select>
      </div>
      <div className={styles.row}>
        <div className="field">
          <label htmlFor="c-tour">Circuit (optionnel)</label>
          <input id="c-tour" className="input" maxLength={160} value={form.tour_name || ''} onChange={set('tour_name')}
            placeholder="ex. Pro Tour" />
        </div>
        <div className="field">
          <label htmlFor="c-tour-url">Lien du circuit</label>
          <input id="c-tour-url" className="input" type="url" maxLength={500} value={form.tour_url || ''}
            onChange={set('tour_url')} placeholder="https://…" />
        </div>
      </div>
    </Section>
  )

  return (
    <ListingForm state={state} config={CONFIG} about={about}
      refus={videos.some(lienInvalide) ? 'Lien vidéo invalide (http(s) attendu, 500 caractères max).' : null}>
      <FoldSection title="Live et vidéos" filled={filled}>
        <LinkFields links={LIVE_LINKS} form={form} set={set} />
        {videos.map((v, i) => (
          <div className={styles.video} key={v.id ?? v.uid}>
            <div className={styles.row}>
              <div className="field">
                <label htmlFor={`c-vurl-${i}`}>Lien {i + 1}</label>
                <input id={`c-vurl-${i}`} className="input" type="url" maxLength={500} value={v.url}
                  onChange={setVideo(i, 'url')} placeholder="https://youtube.com/… ou instagram.com/…" />
              </div>
              <div className="field">
                <label htmlFor={`c-vtitle-${i}`}>Titre (optionnel)</label>
                <div className={styles.videoRow}>
                  <input id={`c-vtitle-${i}`} className="input" maxLength={160} value={v.title || ''}
                    onChange={setVideo(i, 'title')} placeholder="ex. Finale open" />
                  <button type="button" className="btn btn-ghost btn-sm btn-icon" title="Retirer"
                    aria-label={`Retirer la vidéo ${i + 1}`} style={{ color: 'var(--c-danger)' }}
                    onClick={() => removeVideo(i)}>
                    <Icon name="trash" />
                  </button>
                </div>
              </div>
            </div>
            <VideoThumbField url={v.url} />
          </div>
        ))}
        <button type="button" className={`btn btn-ghost btn-sm ${styles.inlineBtn}`} onClick={addVideo}>
          <Icon name="plus" /> Ajouter un lien vidéo
        </button>
      </FoldSection>
    </ListingForm>
  )
}
