import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AdminApp } from './admin/AdminApp.tsx';
import { AgenciesApp } from './apps/AgenciesApp.tsx';
import { FinancesApp } from './apps/FinancesApp.tsx';
import { HubApp } from './apps/HubApp.tsx';
import { ProfileApp } from './apps/ProfileApp.tsx';
import { SettingsApp } from './apps/SettingsApp.tsx';
import { StockApp } from './apps/StockApp.tsx';
import { SecurityProvider } from './components/SecurityProvider.tsx';
import { loadCachedAccent, loadCachedTheme } from './utils/hiveDb.ts';
import { applyDocumentTheme } from './utils/unifiedTheme.ts';
import './index.css';

type ActiveAppRoute =
  | 'hub'
  | 'services'
  | 'budget'
  | 'agences'
  | 'stock'
  | 'finances'
  | 'parametres'
  | 'profile'
  | 'admin';

function resolveAppRoute(): ActiveAppRoute {
  if (typeof window === 'undefined') return 'hub';
  const path = window.location.pathname;
  const search = window.location.search;
  if (path === '/admin' || path.startsWith('/admin/')) return 'admin';
  if (path === '/services' || path.startsWith('/services/')) return 'services';
  if (path === '/budget' || path.startsWith('/budget/')) return 'budget';
  if (path === '/agences' || path.startsWith('/agences/')) return 'agences';
  if (path === '/stock' || path.startsWith('/stock/')) return 'stock';
  if (path === '/finances' || path.startsWith('/finances/')) return 'finances';
  if (path === '/parametres' || path.startsWith('/parametres/')) return 'parametres';
  if (path === '/profile' || path.startsWith('/profile/')) return 'profile';
  if (search && new URLSearchParams(search).has('tab')) return 'budget';
  return 'hub';
}

function RootRouter() {
  const [route, setRoute] = useState<ActiveAppRoute>(() => resolveAppRoute());

  useEffect(() => {
    const syncRoute = () => setRoute(resolveAppRoute());
    window.addEventListener('popstate', syncRoute);
    return () => window.removeEventListener('popstate', syncRoute);
  }, []);

  useEffect(() => {
    applyDocumentTheme(loadCachedTheme(), loadCachedAccent());
  }, [route]);

  const handleExitToHub = () => {
    window.history.pushState({}, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  if (route === 'admin') {
    return <AdminApp onExitToApp={handleExitToHub} />;
  }

  return (
    <SecurityProvider>
      {route === 'services' ? (
        <HubApp initialView="services" />
      ) : route === 'budget' ? (
        <App />
      ) : route === 'agences' ? (
        <AgenciesApp />
      ) : route === 'stock' ? (
        <StockApp />
      ) : route === 'finances' ? (
        <FinancesApp />
      ) : route === 'parametres' ? (
        <SettingsApp />
      ) : route === 'profile' ? (
        <ProfileApp />
      ) : (
        <HubApp initialView="dashboard" />
      )}
    </SecurityProvider>
  );
}

createRoot(document.getElementById('root')!).render(<RootRouter />);
