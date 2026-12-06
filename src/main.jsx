import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import './styles.css';
import { initSync } from './lib/sync.js';
import { loadSession } from './lib/api.js';
import Home from './pages/Home.jsx';
import Verification from './pages/Verification.jsx';
import Alertes from './pages/Alertes.jsx';
import Connexion from './pages/Connexion.jsx';
import Installation from './pages/Installation.jsx';
import Scanner from './components/Scanner.jsx';

const Chef = lazy(() => import('./pages/Chef.jsx'));
const Service = lazy(() => import('./pages/Service.jsx'));

registerSW({ immediate: true });

(async () => {
  await loadSession();
  await initSync();
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <BrowserRouter>
        <Suspense fallback={<div className="page">Chargement…</div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/v/:fonction" element={<Verification />} />
            <Route path="/scanner" element={<Scanner />} />
            <Route path="/alertes" element={<Alertes />} />
            <Route path="/connexion/:role" element={<Connexion />} />
            <Route path="/installation" element={<Installation />} />
            <Route path="/chef" element={<Chef />} />
            <Route path="/service" element={<Service />} />
            <Route path="/pharmacie" element={<Navigate to="/service" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </StrictMode>
  );
})();
