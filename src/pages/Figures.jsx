import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { searchFigures } from '../lib/searchFigures'
import FigureCard from '../components/FigureCard'
import Spinner from '../components/Spinner'
import LoadError from '../components/LoadError'
import FilterDropdown from '../components/FilterDropdown'
import { useT } from '../i18n/useT'
import { CATEGORIES } from '../data/categories'
import styles from './Figures.module.css'
import SEO from '../components/SEO'
import Icon from '../components/Icon'

export default function Figures() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [figures, setFigures] = useState([])
  const [loadedKey, setLoadedKey] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // La recherche est amorçable par l'URL (?q=…) : c'est ce que soumet le champ
  // du menu plein écran, et ça rend une recherche partageable.
  const [query, setQuery] = useState(() => searchParams.get('q') || '')
  const [searchResults, setSearchResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)
  const [searchAttempt, setSearchAttempt] = useState(0)
  const urlQuery      = searchParams.get('q')     || ''
  const activeFilter  = searchParams.get('cat')   || 'tous'
  const activeContext = searchParams.get('ctx')   || ''
  const activeSport   = searchParams.get('sport') || ''
  const filterKey = `${activeFilter}|${activeContext}|${activeSport}`
  const tr = useT()

  // Soumettre une recherche depuis le menu alors qu'on est déjà sur le
  // catalogue ne remonte pas le composant : on suit le paramètre d'URL.
  // Ajustement pendant le rendu plutôt que dans un effet — pas de rendu en
  // cascade, et l'affichage n'est jamais désynchronisé le temps d'une frame.
  const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery)
  if (seenUrlQuery !== urlQuery) {
    setSeenUrlQuery(urlQuery)
    setQuery(urlQuery)
  }

  useEffect(() => {
    // Une réponse lente ne doit pas écraser celle d'un filtre choisi depuis.
    let perimee = false
    // Liste : vue légère dédiée aux cartes — aucune des sous-requêtes lourdes
    // de figures_full (videos, prerequisites, switch_versions…) n'est calculée.
    let q = supabase
      .from('figures_card')
      .select('*')
    if (activeFilter !== 'tous') q = q.eq('category_slug', activeFilter)
    if (activeContext) q = q.contains('contexts', [activeContext])
    // Appartenance multi-discipline : une figure praticable en seated (sports
    // contient 'seated') apparaît sous le filtre Seated, même si sport ≠ seated.
    if (activeSport)  q = q.contains('sports', [activeSport])
    q.then(({ data, error }) => {
      if (perimee) return
      // Tri naturel : les chiffres sont comparés numériquement (180 < 360 < 1080),
      // les noms textuels restent alphabétiques.
      const sorted = (data || []).sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true })
      )
      setFigures(sorted)
      setFailed(!!error)
      setLoadedKey(`${activeFilter}|${activeContext}|${activeSport}`)
    })
    return () => { perimee = true }
  }, [activeFilter, activeContext, activeSport, attempt])

  // Loading while the fetched list doesn't match the current filters yet.
  const loading = loadedKey !== filterKey
  const retry = () => { setLoadedKey(null); setAttempt(n => n + 1) }

  const buildParams = () => {
    const base = {}
    if (urlQuery) base.q = urlQuery
    if (activeFilter !== 'tous') base.cat = activeFilter
    if (activeContext) base.ctx = activeContext
    if (activeSport)  base.sport = activeSport
    return base
  }

  const setFilter = (slug) => {
    const p = buildParams()
    delete p.cat
    if (slug !== 'tous') p.cat = slug
    setSearchParams(p)
  }

  const setContext = (ctx) => {
    const p = buildParams()
    if (ctx) p.ctx = ctx
    else delete p.ctx
    setSearchParams(p)
  }

  useEffect(() => {
    const q = query.trim()
    // Une réponse lente ne doit pas écraser celle d'une frappe plus récente.
    let perimee = false
    const timer = setTimeout(async () => {
      // La saisie se reporte dans l'URL (sans empiler d'historique) : une
      // recherche reste partageable et le champ ne diverge jamais de `?q=`.
      if (q !== urlQuery) {
        const p = buildParams()
        if (q) p.q = q
        setSearchParams(p, { replace: true })
      }
      if (!q) { setSearchResults(null); setSearching(false); setSearchFailed(false); return }
      setSearching(true)
      const data = await searchFigures(q).catch(() => null)
      if (perimee) return
      setSearchResults(data)
      setSearchFailed(!data)
      setSearching(false)
    }, q ? 250 : 0)
    return () => { perimee = true; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, searchAttempt])

  const setSport = (sport) => {
    const p = buildParams()
    if (sport) p.sport = sport
    else delete p.sport
    setSearchParams(p)
  }

  const enRecherche = query.trim().length > 0
  const liste = enRecherche ? (searching ? null : searchResults) : (loading || failed ? null : figures)
  const annonce = !liste ? ''
    : liste.length ? tr.figureCount(liste.length)
      : enRecherche ? tr.noResults(query) : tr.noFiguresInCat

  return (
    <div className={styles.page}>
      <SEO
        titleFr="Figures"
        titleEn="Tricks"
        descriptionFr="Liste complète des figures de wakeboard, wakeskate et wakeboard assis, par catégorie."
        descriptionEn="Complete list of wakeboard, wakeskate and seated wakeboard tricks, by category."
        path="/figures"
      />
      <header className={styles.masthead}>
        <h1 className={styles.title}>{tr.figures}</h1>
        <p className={styles.subtitle}>{tr.tileCatalogSub}</p>
      </header>

      <div className={styles.controls}>
        <div className={styles.searchWrap}>
          <Icon name="search" size={19} />
          <input
            className={styles.searchInput}
            type="text"
            aria-label={tr.searchPlaceholder}
            placeholder={tr.searchPlaceholder}
            value={query}
            onChange={e => setQuery(e.target.value)}
            autoComplete="off"
          />
          {query && (
            <button onClick={() => setQuery('')} className={styles.clearBtn} aria-label={tr.clearSearch}>
              <Icon name="x" size={17} />
            </button>
          )}
        </div>

        {/* Trois axes en menus déroulants mono-select */}
        <div className={styles.filterBtns}>
          <FilterDropdown
            axisLabel={tr.filterLabels.category}
            value={activeFilter}
            allValue="tous"
            columns={2}
            onChange={setFilter}
            options={[
              { value: 'tous', label: tr.all },
              ...CATEGORIES.map(c => ({ value: c.slug, label: tr.catNames[c.slug] || c.name })),
            ]}
          />
          <FilterDropdown
            axisLabel={tr.filterLabels.sport}
            value={activeSport}
            onChange={setSport}
            options={[
              { value: '',          label: tr.all },
              { value: 'wakeboard', label: 'Wakeboard' },
              { value: 'wakeskate', label: 'Wakeskate' },
              { value: 'seated',    label: tr.sportNames?.seated || 'Seated' },
            ]}
          />
          <FilterDropdown
            axisLabel={tr.filterLabels.obstacle}
            value={activeContext}
            onChange={setContext}
            align="right"
            options={[
              { value: '',          label: tr.all },
              { value: 'kicker',    label: tr.ctxNames?.kicker    || 'Kicker'    },
              { value: 'air_trick', label: tr.ctxNames?.air_trick || 'Air Trick' },
              { value: 'feature',   label: tr.ctxNames?.feature   || 'Feature'   },
              { value: 'flat',      label: tr.ctxNames?.flat      || 'Flat'      },
            ]}
          />
        </div>
      </div>

      <div className="page-container">
        {/* Toujours montée : une zone insérée avec son texte n'est pas annoncée. */}
        <p className="sr-only" role="status">{annonce}</p>
        {query.trim() ? (
          <>
            {searching && <Spinner />}
            {!searching && searchFailed && (
              <LoadError className={styles.empty} text={tr.loadError} onRetry={() => setSearchAttempt(n => n + 1)} />
            )}
            {!searching && searchResults?.length === 0 && (
              <p className={styles.empty}>{tr.noResults(query)}</p>
            )}
            {!searching && searchResults?.length > 0 && (
              <p className={styles.count}>{tr.figureCount(searchResults.length)}</p>
            )}
            <div className={styles.list}>
              {!searching && searchResults?.map((f, i) => <FigureCard key={f.id} figure={f} index={i} />)}
            </div>
          </>
        ) : (
          <>
            {loading && <Spinner />}
            {!loading && failed && (
              <LoadError className={styles.empty} text={tr.loadError} onRetry={retry} />
            )}
            {!loading && !failed && figures.length === 0 && (
              <p className={styles.empty}>{tr.noFiguresInCat}</p>
            )}
            {!loading && figures.length > 0 && (
              <p className={styles.count}>{tr.figureCount(figures.length)}</p>
            )}
            <div className={styles.list}>
              {figures.map((f, i) => <FigureCard key={f.id} figure={f} index={i} />)}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
