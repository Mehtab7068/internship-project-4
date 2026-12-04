import { Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthProvider.jsx';
import { EffectsProvider } from './context/EffectsProvider.jsx';
import { Shell, Guard } from './components/Layout.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { PropertiesPage } from './pages/PropertiesPage.jsx';
import { PropertyDetailPage } from './pages/PropertyDetailPage.jsx';
import { AuthPage, ResetPasswordPage } from './pages/AuthPages.jsx';
import { FavoritesPage, EnquiriesPage } from './pages/UserPages.jsx';
import { OwnerDashboard, OwnerPropertyWizard, OwnerEditPropertyRoute } from './pages/OwnerPages.jsx';
import { AdminPage } from './pages/AdminPage.jsx';
import { LegalPage, Forbidden, NotFound } from './pages/StaticPages.jsx';

// Main application router: maps each URL path to its page and role guard
export default function App() {
  return (
    <EffectsProvider>
      <AuthProvider>
        <Routes>
          <Route
            path="/"
            element={
              <Shell>
                <HomePage />
              </Shell>
            }
          />
          <Route
            path="/properties"
            element={
              <Shell>
                <PropertiesPage />
              </Shell>
            }
          />
          <Route
            path="/properties/:idOrSlug"
            element={
              <Shell>
                <PropertyDetailPage />
              </Shell>
            }
          />
          <Route
            path="/login"
            element={
              <Shell>
                <AuthPage key="login" mode="login" />
              </Shell>
            }
          />
          <Route
            path="/register"
            element={
              <Shell>
                <AuthPage key="register" mode="register" />
              </Shell>
            }
          />
          <Route
            path="/forgot-password"
            element={
              <Shell>
                <AuthPage key="forgot" mode="forgot" />
              </Shell>
            }
          />
          <Route
            path="/reset-password"
            element={
              <Shell>
                <ResetPasswordPage />
              </Shell>
            }
          />
          <Route
            path="/favorites"
            element={
              <Shell>
                <Guard>
                  <FavoritesPage />
                </Guard>
              </Shell>
            }
          />
          <Route
            path="/enquiries"
            element={
              <Shell>
                <Guard>
                  <EnquiriesPage />
                </Guard>
              </Shell>
            }
          />
          <Route
            path="/owner/dashboard"
            element={
              <Shell>
                <Guard roles={['owner', 'admin']}>
                  <OwnerDashboard />
                </Guard>
              </Shell>
            }
          />
          <Route
            path="/owner/properties/new"
            element={
              <Shell>
                <Guard roles={['user', 'owner', 'admin']}>
                  <OwnerPropertyWizard key="new" />
                </Guard>
              </Shell>
            }
          />
          <Route
            path="/owner/properties/:id/edit"
            element={
              <Shell>
                <Guard roles={['owner', 'admin']}>
                  <OwnerEditPropertyRoute />
                </Guard>
              </Shell>
            }
          />
          <Route
            path="/admin"
            element={
              <Shell>
                <Guard roles={['admin']}>
                  <AdminPage />
                </Guard>
              </Shell>
            }
          />
          <Route
            path="/privacy"
            element={
              <Shell>
                <LegalPage kind="privacy" />
              </Shell>
            }
          />
          <Route
            path="/terms"
            element={
              <Shell>
                <LegalPage kind="terms" />
              </Shell>
            }
          />
          <Route
            path="/403"
            element={
              <Shell>
                <Forbidden />
              </Shell>
            }
          />
          <Route
            path="*"
            element={
              <Shell>
                <NotFound />
              </Shell>
            }
          />
        </Routes>
      </AuthProvider>
    </EffectsProvider>
  );
}
