import { lazy, Suspense, useRef } from 'react'
import { Routes, Route, Outlet } from 'react-router-dom'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import ScrollToTop from './components/ScrollToTop'
import DocumentLang from './components/DocumentLang'
import ErrorBoundary from './components/ErrorBoundary'
import { useTrackPageView } from './hooks/useTrackPageView'
import { useT } from './i18n/useT'
import Home from './pages/Home'
import { SpeedInsights } from '@vercel/speed-insights/react'

// Seule la home est embarquée dans le chunk initial (premier écran).
// Toutes les autres routes publiques sont chargées à la demande.
const Figures = lazy(() => import('./pages/Figures'))
const FigureDetail = lazy(() => import('./pages/FigureDetail'))
const Contact = lazy(() => import('./pages/Contact'))
const NotFound = lazy(() => import('./pages/NotFound'))
const SubmitVideo = lazy(() => import('./pages/SubmitVideo'))
const LegalNotice = lazy(() => import('./pages/Legal').then(m => ({ default: m.LegalNotice })))
const Terms = lazy(() => import('./pages/Legal').then(m => ({ default: m.Terms })))
const Privacy = lazy(() => import('./pages/Legal').then(m => ({ default: m.Privacy })))
const Quiz = lazy(() => import('./pages/Quiz'))
const Compo = lazy(() => import('./pages/Compo'))
const CompositionSimple = lazy(() => import('./pages/CompositionSimple'))
const France2026 = lazy(() => import('./pages/France2026'))
const Competitions = lazy(() => import('./pages/Competitions'))
const CompetitionDetail = lazy(() => import('./pages/CompetitionDetail'))
const SubmitCompetition = lazy(() => import('./pages/SubmitCompetition'))
const TourCompetitions = lazy(() => import('./pages/TourCompetitions'))
const FederalCompetitions = lazy(() => import('./pages/TourCompetitions').then(m => ({ default: m.FederalCompetitions })))
const Camps = lazy(() => import('./pages/Camps'))
const CampDetail = lazy(() => import('./pages/CampDetail'))
const Coaches = lazy(() => import('./pages/Coaches'))
const CoachDetail = lazy(() => import('./pages/CoachDetail'))
const SubmitCamp = lazy(() => import('./pages/SubmitCamp'))
const JudgeTraining = lazy(() => import('./pages/JudgeTraining'))
// Saisie de run à la voix (outil juge) : route NON listée dans la Navbar,
// chunk isolé → un visiteur lambda ne charge jamais ce code.
const JudgeVoice = lazy(() => import('./pages/JudgeVoice'))

// Admin : jamais embarqué dans le bundle public
const Login = lazy(() => import('./pages/admin/Login'))
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'))
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'))
const AdminFigures = lazy(() => import('./pages/admin/AdminFigures'))
const FigureForm = lazy(() => import('./pages/admin/FigureForm'))
const AdminVideos = lazy(() => import('./pages/admin/AdminVideos'))
const AdminNoVideos = lazy(() => import('./pages/admin/AdminNoVideos'))
const AdminTodo = lazy(() => import('./pages/admin/AdminTodo'))
const AdminCompositions = lazy(() => import('./pages/admin/AdminCompositions'))
const AdminJudgeRuns = lazy(() => import('./pages/admin/AdminJudgeRuns'))
const JudgeRunForm = lazy(() => import('./pages/admin/JudgeRunForm'))
const AdminCompetitions = lazy(() => import('./pages/admin/AdminCompetitions'))
const AdminSpecial = lazy(() => import('./pages/admin/AdminSpecial'))
const AdminViews = lazy(() => import('./pages/admin/AdminViews'))
const CompetitionForm = lazy(() => import('./pages/admin/CompetitionForm'))
const AdminCamps = lazy(() => import('./pages/admin/AdminCamps'))
const AdminCoaches = lazy(() => import('./pages/admin/AdminCoaches'))
const CoachForm = lazy(() => import('./pages/admin/CoachForm'))
const AdminParks = lazy(() => import('./pages/admin/AdminParks'))
const ParkForm = lazy(() => import('./pages/admin/ParkForm'))
const CampForm = lazy(() => import('./pages/admin/CampForm'))
const AdminParcours = lazy(() => import('./pages/admin/AdminParcours'))
const ParcoursSetup = lazy(() => import('./pages/admin/ParcoursSetup'))
// Consommateur public d'un parcours partagé (hors Navbar, lazy) — comme le labo juge.
const JudgeView = lazy(() => import('./pages/judge/JudgeView'))

export default function App() {
  return (
    <>
      <ScrollToTop />
      <DocumentLang />
      <ErrorBoundary>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Pages publiques */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/figures" element={<Figures />} />
            <Route path="/figures/:slug" element={<FigureDetail />} />
            <Route path="/quiz" element={<Quiz />} />
            <Route path="/composition" element={<Compo />} />
            <Route path="/composition/:id" element={<Compo />} />
            <Route path="/grille-composition-old" element={<CompositionSimple />} />
            <Route path="/competitions" element={<Competitions />} />
            {/* Avant `/competitions/:idSlug` : sans ça, « proposer » serait lu
                comme un identifiant de compétition. */}
            <Route path="/competitions/proposer" element={<SubmitCompetition />} />
            {/* Même raison : « federales » ne doit pas être lu comme un id. */}
            <Route path="/competitions/federales" element={<FederalCompetitions />} />
            {/* Deux segments : aucune collision possible avec `:idSlug`, qui
                n'en prend qu'un. Groupée ici pour rester lisible avec les autres. */}
            <Route path="/competitions/circuit/:slug" element={<TourCompetitions />} />
            <Route path="/competitions/:idSlug" element={<CompetitionDetail />} />
            {/* Camps : même ordre de déclaration. `proposer`, `international` et `coachs` avant
                `/wake-camps/:idSlug`, sinon ils seraient lus comme un id. */}
            <Route path="/wake-camps" element={<Camps />} />
            <Route path="/wake-camps/proposer" element={<SubmitCamp />} />
            {/* `key` : sans elle, passer d'un calendrier à l'autre garderait le fil
                monté, et il ne se recalerait pas sur « aujourd'hui ». */}
            <Route path="/wake-camps/international" element={<Camps key="international" international />} />
            <Route path="/wake-camps/coachs" element={<Coaches />} />
            <Route path="/wake-camps/coachs/:idSlug" element={<CoachDetail />} />
            <Route path="/wake-camps/:idSlug" element={<CampDetail />} />
            <Route path="/entrainement-juge" element={<JudgeTraining />} />
            <Route path="/entrainement-juge/voix" element={<JudgeVoice />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/submit" element={<SubmitVideo />} />
            <Route path="/legal" element={<LegalNotice />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
          </Route>

          {/* Admin */}
          <Route path="/admin/login" element={<Login />} />
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="figures" element={<AdminFigures />} />
            <Route path="figures/new" element={<FigureForm />} />
            <Route path="figures/:id/edit" element={<FigureForm />} />
            <Route path="videos" element={<AdminVideos />} />
            <Route path="no-videos" element={<AdminNoVideos />} />
            <Route path="a-traiter" element={<AdminTodo />} />
            <Route path="compositions" element={<AdminCompositions />} />
            <Route path="runs-entrainement-juge" element={<AdminJudgeRuns />} />
            <Route path="runs-entrainement-juge/new" element={<JudgeRunForm />} />
            <Route path="runs-entrainement-juge/:id/edit" element={<JudgeRunForm />} />
            <Route path="parcours" element={<AdminParcours />} />
            <Route path="parcours/new" element={<ParcoursSetup />} />
            <Route path="parcours/:id/edit" element={<ParcoursSetup />} />
            <Route path="competitions" element={<AdminCompetitions />} />
            <Route path="competitions/new" element={<CompetitionForm />} />
            <Route path="competitions/:id/edit" element={<CompetitionForm />} />
            <Route path="camps" element={<AdminCamps />} />
            <Route path="camps/new" element={<CampForm />} />
            <Route path="camps/:id/edit" element={<CampForm />} />
            <Route path="coachs" element={<AdminCoaches />} />
            <Route path="coachs/new" element={<CoachForm />} />
            <Route path="coachs/:id/edit" element={<CoachForm />} />
            <Route path="parks" element={<AdminParks />} />
            <Route path="parks/new" element={<ParkForm />} />
            <Route path="parks/:id/edit" element={<ParkForm />} />
            <Route path="vues" element={<AdminViews />} />
            <Route path="special" element={<AdminSpecial />} />
          </Route>

          {/* Feuille de note (public, hors Navbar) : plein écran, grilles France 2026 */}
          <Route path="/grille-composition" element={<France2026 />} />

          {/* Juge (public, hors Navbar) : le juge charge un parcours par son code */}
          <Route path="/juge" element={<JudgeView />} />
          <Route path="/juge/:code" element={<JudgeView />} />

          <Route path='*' element={<NotFound />} />
        </Routes>
      </Suspense>
      </ErrorBoundary>
      <SpeedInsights />
    </>
  )
}

// Fallback affiché pendant le chargement d'un chunk de route
function RouteFallback() {
  return <div style={{ minHeight: '60vh' }} aria-busy="true" />
}

// Layout public : Navbar + contenu
function PublicLayout() {
  // Comptage des pages publiques (hors fiches de tricks, déjà couvertes par
  // `figure_views`). Ici plutôt que dans chaque page : une route ajoutée au
  // groupe public est comptée sans que personne ait à y penser — il reste à
  // déclarer son motif dans `src/lib/pageViews.js` et dans `page_routes`.
  useTrackPageView()
  const tr = useT()
  const mainRef = useRef(null)
  return (
    <>
      {/* Focus posé à la main : suivre l'ancre ajouterait une entrée d'historique. */}
      <a
        href="#contenu"
        className="skip-link"
        onClick={e => { e.preventDefault(); mainRef.current?.focus() }}
      >
        {tr.skipToContent}
      </a>
      <Navbar />
      <main id="contenu" ref={mainRef} tabIndex={-1} className="app-main">
        {/* Ici en plus de la racine : la navigation reste utilisable. */}
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </main>
      <Footer />
    </>
  )
}
