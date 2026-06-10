import { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, ThemeProvider, useAuth } from '@/contexts/AuthContext';
import { DataProvider } from '@/contexts/DataContext';
import AppLayout from '@/components/AppLayout';
import { Spinner } from '@/components/ui';

import LandingPage from '@/pages/Landing';
import LoginPage from '@/pages/Login';
import SignupPage from '@/pages/Signup';
import OnboardingPage from '@/pages/Onboarding';
import DashboardPage from '@/pages/Dashboard';
import ReorderPage from '@/pages/Reorder';
import OrdersPage from '@/pages/Orders';
import InventoryPage from '@/pages/Inventory';
import SuppliersPage from '@/pages/Suppliers';
import ForecastingPage from '@/pages/Forecasting';
import CostsPage from '@/pages/Costs';
import WhatIfPage from '@/pages/WhatIf';
import AlertsPage from '@/pages/Alerts';
import ImportPage from '@/pages/Import';
import SettingsPage from '@/pages/Settings';

function FullSpin() {
  return <div className="min-h-screen grid place-items-center"><Spinner className="w-7 h-7" /></div>;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, org, loading } = useAuth();
  if (loading) return <FullSpin />;
  if (!session) return <Navigate to="/login" replace />;
  if (!org) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

function RequireSession({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <FullSpin />;
  if (!session) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <DataProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/onboarding" element={<RequireSession><OnboardingPage /></RequireSession>} />
              <Route path="/app" element={<RequireAuth><AppLayout /></RequireAuth>}>
                <Route index element={<Navigate to="dashboard" replace />} />
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="reorder" element={<ReorderPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="suppliers" element={<SuppliersPage />} />
                <Route path="forecasting" element={<ForecastingPage />} />
                <Route path="costs" element={<CostsPage />} />
                <Route path="what-if" element={<WhatIfPage />} />
                <Route path="alerts" element={<AlertsPage />} />
                <Route path="import" element={<ImportPage />} />
                <Route path="settings" element={<SettingsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </DataProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
