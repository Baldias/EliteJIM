import React, { Suspense, lazy, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useDesktopMode } from './desktop/useDesktopMode';
import { useWorkoutAutoFinish } from './hooks/useWorkoutAutoFinish';
import { hasCurrentThemeChoice } from './utils/theme';
import { BrowserRouter, Routes, Route, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { TabBar } from 'glisse';
import { Home as HomeIcon, TrendingUp, User, Dna, Utensils } from 'lucide-react';
import { initPersistentStorage } from './utils/backup';
import Home from './pages/home/Home';
import Workout from './pages/workout/Workout';
import ProgressOverload from './pages/progress/ProgressOverload';
import Science from './pages/science/Science';
import Profile from './pages/profile/Profile';
import Settings from './pages/settings/Settings';
import Exercises from './pages/settings/Exercises';
import TemplateBuilder from './pages/workout/TemplateBuilder';
import WorkoutRecap from './pages/workout/WorkoutRecap';
import MuscleLevels from './pages/profile/MuscleLevels';
import History from './pages/profile/History';
import EditWorkout from './pages/profile/EditWorkout';
import Activity from './pages/activity/Activity';
import FatigueMap from './pages/fatigue/FatigueMap';
import AiReport from './pages/report/AiReport';
import Monitoring from './pages/monitoring/Monitoring';
import MyMeals from './pages/monitoring/MyMeals';
import ReloadPrompt from './components/ReloadPrompt';
import WorkoutInactivityWarning from './components/WorkoutInactivityWarning';
import ReleaseNotes from './components/ReleaseNotes';
import { RELEASE_NOTES_VERSION } from './utils/releaseNotes';
import ScienceWeekPrompt from './components/ScienceWeekPrompt';
import GlobalWorkoutBanner from './components/GlobalWorkoutBanner';
import DemoBanner from './components/DemoBanner';
import { useStore } from './store/useStore';
import { ThemeOnboarding } from './components/ThemePicker';
import OptionalFeature from './components/OptionalFeature';
import { SpeedInsights } from '@vercel/speed-insights/react';
import './App.css';
import { tr } from './i18n';
import { SCROLL_MEMORY_PATHS } from './hooks/useScrollMemory';

const DesktopApp = lazy(() => import('./desktop/DesktopApp'));

const NAV_ITEMS = [
  { value: '/science', label: 'Scienza', icon: <Dna size={22} /> },
  { value: '/diario', label: 'Diario', icon: <Utensils size={22} /> },
  { value: '/', label: 'Home', icon: <HomeIcon size={22} /> },
  { value: '/progress', label: 'Progressi', icon: <TrendingUp size={22} /> },
  { value: '/profile', label: 'Profilo', icon: <User size={22} /> },
];

function Navigation() {
  const location = useLocation();
  const navigate = useNavigate();
  // Hide bottom nav on active workout session, template builder, settings, recap, history, levels, and activity
  if (['/workout', '/build', '/settings', '/recap', '/levels', '/settings/exercises', '/settings/pasti', '/history', '/activity', '/fatigue'].includes(location.pathname) || location.pathname.startsWith('/edit-workout')) return null;

  const active = NAV_ITEMS.find(item => item.value === location.pathname)?.value ?? null;

  // Liquid glass tab bar (glisse): the selection springs between tabs, follows a drag and lifts into a lens while held.
  // Rendered straight into <body>: iOS Safari can pin a fixed bar to the page
  // instead of the screen when an ancestor creates a containing block.
  return createPortal(
    <nav className="glass-nav" aria-label={tr('Navigazione')}>
      <TabBar
        aria-label={tr('Navigazione')}
        items={NAV_ITEMS.map(item => ({ ...item, label: tr(item.label) }))}
        value={active}
        onValueChange={value => { if (value !== location.pathname) navigate(value); }}
      />
    </nav>,
    document.body
  );
}

// Open every new page from the top: without this the browser keeps the previous
// page's scroll, so "Termina" at the end of a long workout opened the recap at the bottom.
// Back/forward (POP) keeps the browser's own scroll restoration.
// Pages in SCROLL_MEMORY_PATHS (the active workout) restore their own position instead.
function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType !== 'POP' && !SCROLL_MEMORY_PATHS.has(pathname)) window.scrollTo(0, 0);
  }, [pathname, navigationType]);
  return null;
}

function AppContent() {
  const isDesktop = useDesktopMode();
  useWorkoutAutoFinish();
  const themeChosen = useStore(hasCurrentThemeChoice);
  const releaseNotesSeen = useStore(state => state.releaseNotesSeen);
  const dismissReleaseNotes = useStore(state => state.dismissReleaseNotes);
  useEffect(() => {
    initPersistentStorage();
  }, []);

  if (isDesktop) {
    return (
      <Suspense fallback={<div style={{ display: 'grid', placeItems: 'center', height: '100dvh', background: '#07090C', color: '#8A94A3', fontFamily: 'Inter, system-ui, sans-serif' }}>EliteJIM Desktop…</div>}>
        <DesktopApp />
      </Suspense>
    );
  }

  if (!themeChosen) return <><DemoBanner /><ThemeOnboarding /></>;
  if (releaseNotesSeen !== RELEASE_NOTES_VERSION) return <><DemoBanner /><div className="ej-page release-background"><div className="ej-glow" aria-hidden="true" /></div><ReleaseNotes previousVersion={releaseNotesSeen} onClose={() => dismissReleaseNotes(RELEASE_NOTES_VERSION)} /></>;

  return (
    <BrowserRouter>
      <ScrollToTop />
      <div className="app-container">
        <DemoBanner />
        <ReloadPrompt />
        <WorkoutInactivityWarning />
        <GlobalWorkoutBanner />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/workout" element={<Workout />} />
          <Route path="/progress" element={<ProgressOverload />} />
          <Route path="/science" element={<OptionalFeature key="science" feature="science"><Science /></OptionalFeature>} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/settings/exercises" element={<Exercises />} />
          <Route path="/build" element={<TemplateBuilder />} />
          <Route path="/recap" element={<WorkoutRecap />} />
          <Route path="/levels" element={<MuscleLevels />} />
          <Route path="/history" element={<History />} />
          <Route path="/edit-workout/:workoutId" element={<EditWorkout />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="/fatigue" element={<FatigueMap />} />
          <Route path="/report-ai" element={<AiReport />} />
          <Route path="/diario" element={<OptionalFeature key="diary" feature="diary"><Monitoring /></OptionalFeature>} />
          <Route path="/settings/pasti" element={<OptionalFeature key="meals" feature="diary"><MyMeals /></OptionalFeature>} />
        </Routes>
        <Navigation />
        <ScienceWeekPrompt />
        <SpeedInsights />
      </div>
    </BrowserRouter>
  );
}

// Remount the whole UI when the language changes, so every label is rendered again.
function App() {
  const language = useStore(state => state.language);
  return <AppContent key={language ?? 'auto'} />;
}

export default App;
