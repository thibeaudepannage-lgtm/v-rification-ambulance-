import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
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
const Pharmacie = lazy(() => import('./pages/Pharmacie.jsx'));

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
            <Route path="/pharmacie" element={<Pharmacie />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </StrictMode>
  );
})();
