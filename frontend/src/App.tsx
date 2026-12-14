import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { ForgotPasswordPage, LoginPage, ResetPasswordPage, SignUpPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { DigitalTwinPage } from './pages/DigitalTwinPage';
import { SimulationLabPage } from './pages/SimulationLabPage';
import { StressChainPage } from './pages/StressChainPage';
import { DecisionIntelligencePage } from './pages/DecisionIntelligencePage';
import { RecoveryPage } from './pages/RecoveryPage';
import { InsightsPage } from './pages/InsightsPage';
import { AssistantPage } from './pages/AssistantPage';
import { DatasetImportPage } from './pages/DatasetImportPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/signup" element={<SignUpPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/transactions" element={<TransactionsPage />} />
              <Route path="/digital-twin" element={<DigitalTwinPage />} />
              <Route path="/simulation" element={<SimulationLabPage />} />
              <Route path="/stress-chain" element={<StressChainPage />} />
              <Route path="/decisions" element={<DecisionIntelligencePage />} />
              <Route path="/recovery" element={<RecoveryPage />} />
              <Route path="/insights" element={<InsightsPage />} />
              <Route path="/assistant" element={<AssistantPage />} />
              <Route path="/import" element={<DatasetImportPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
