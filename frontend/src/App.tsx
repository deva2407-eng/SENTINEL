import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AppShell } from './components/layout/AppShell';
import { Button } from './components/ui/Button';
import { EmptyState } from './components/ui/EmptyState';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { SoundProvider } from './context/SoundContext';
import { AIAnalysisPage } from './pages/app/AIAnalysisPage';
import { AdminOversightPage } from './pages/app/AdminOversightPage';
import { AlertCentrePage } from './pages/app/AlertCentrePage';
import { AlertInvestigationPage } from './pages/app/AlertInvestigationPage';
import { AnalystReviewPage } from './pages/app/AnalystReviewPage';
import { AssetIntelligencePage } from './pages/app/AssetIntelligencePage';
import { AssetProfilePage } from './pages/app/AssetProfilePage';
import { OverviewPage } from './pages/app/OverviewPage';
import { PromptLabPage } from './pages/app/PromptLabPage';
import { ReportsPage } from './pages/app/ReportsPage';
import { SettingsPage } from './pages/app/SettingsPage';
import { LandingPage } from './pages/public/LandingPage';
import { SignInPage } from './pages/public/SignInPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-navy-900 flex items-center justify-center">
        <div className="text-center space-y-3">
          <span className="inline-block w-3 h-3 rounded-full bg-cyan-electric animate-sentinel-pulse" />
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-ink-secondary">
            Verifying SENTINEL session...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/sign-in" replace />;
  }

  return <AppShell>{children}</AppShell>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto py-10 animate-sentinel-fade-up">
        <EmptyState
          Icon={Lock}
          title="Administrator Permission Required"
          description="This section is restricted to SENTINEL Administrators. Analysts can investigate, enrich, and review alerts assigned to their account."
          action={
            <Link to="/app/overview">
              <Button variant="primary" size="sm">
                Return to Overview
              </Button>
            </Link>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <NotificationProvider>
          <SoundProvider>
            <Routes>
              {/* Public Experience (Phase 1 preserved) */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/sign-in" element={<SignInPage />} />

              {/* Authenticated Application (Complete SENTINEL Platform) */}
              <Route
                path="/app/overview"
                element={
                  <RequireAuth>
                    <OverviewPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/alerts"
                element={
                  <RequireAuth>
                    <AlertCentrePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/alerts/:id"
                element={
                  <RequireAuth>
                    <AlertInvestigationPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/alerts/:id/analysis"
                element={
                  <RequireAuth>
                    <AIAnalysisPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/analyses"
                element={
                  <RequireAuth>
                    <AIAnalysisPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/prompt-lab"
                element={
                  <RequireAuth>
                    <RequireAdmin>
                      <PromptLabPage />
                    </RequireAdmin>
                  </RequireAuth>
                }
              />
              <Route
                path="/app/oversight"
                element={
                  <RequireAuth>
                    <RequireAdmin>
                      <AdminOversightPage />
                    </RequireAdmin>
                  </RequireAuth>
                }
              />
              <Route
                path="/app/assets"
                element={
                  <RequireAuth>
                    <AssetIntelligencePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/assets/:id"
                element={
                  <RequireAuth>
                    <AssetProfilePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/reviews"
                element={
                  <RequireAuth>
                    <AnalystReviewPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/reports"
                element={
                  <RequireAuth>
                    <ReportsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/app/settings"
                element={
                  <RequireAuth>
                    <RequireAdmin>
                      <SettingsPage />
                    </RequireAdmin>
                  </RequireAuth>
                }
              />

              <Route path="/app" element={<Navigate to="/app/overview" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </SoundProvider>
        </NotificationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
