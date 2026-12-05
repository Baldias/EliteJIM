import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { SyncProvider } from './sync/SyncContext';
import ArcShell from './shell/ArcShell';
import DesktopOverview from './pages/DesktopOverview';
import DiagnosticsPage from './pages/DiagnosticsPage';
import LoadForecastPage from './pages/LoadForecastPage';
import DesktopProgressPage from './pages/DesktopProgressPage';
import ScienceLabPage from './pages/ScienceLabPage';
import DesktopFatiguePage from './pages/DesktopFatiguePage';
import DesktopHistoryPage from './pages/DesktopHistoryPage';
import DesktopNutritionPage from './pages/DesktopNutritionPage';
import DesktopRoutinesPage from './pages/DesktopRoutinesPage';
import ReportStudioPage from './pages/ReportStudioPage';

export default function DesktopApp() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.layout = 'desktop';
    return () => {
      delete root.dataset.layout;
    };
  }, []);

  return (
    <SyncProvider>
      <BrowserRouter>
        <ArcShell>
          <Routes>
            <Route path="/" element={<DesktopOverview />} />
            <Route path="/diagnostics" element={<DiagnosticsPage />} />
            <Route path="/forecast" element={<LoadForecastPage />} />
            <Route path="/progress" element={<DesktopProgressPage />} />
            <Route path="/science" element={<ScienceLabPage />} />
            <Route path="/fatigue" element={<DesktopFatiguePage />} />
            <Route path="/history" element={<DesktopHistoryPage />} />
            <Route path="/nutrition" element={<DesktopNutritionPage />} />
            <Route path="/routines" element={<DesktopRoutinesPage />} />
            <Route path="/report-studio" element={<ReportStudioPage />} />
            {/* Map mobile routes gracefully to their desktop equivalents */}
            <Route path="/diario" element={<Navigate to="/nutrition" replace />} />
            <Route path="/activity" element={<Navigate to="/history" replace />} />
            <Route path="/report-ai" element={<Navigate to="/report-studio" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ArcShell>
        <SpeedInsights />
      </BrowserRouter>
    </SyncProvider>
  );
}
