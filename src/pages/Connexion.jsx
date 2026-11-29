import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSync, syncNow } from '../lib/sync.js';
import { apiSend, setSession, getSession } from '../lib/api.js';
import { TopBar } from '../components/ui.jsx';

export default function Connexion() {
  const { role } = useParams();
  const s = useSync();
  const nav = useNavigate();
  const comptes = (s.bootstrap?.comptes || []).filter((c) => c.role === role);
  const [compte, setCompte] = useState(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const titre = role === 'chef' ? 'Chef de centre' : 'Responsable Pharmacie';
  const dest = role === 'chef' ? '/chef' : '/pharmacie';

  if (getSession()?.compte?.role === role) {
    setTimeout(() => nav(dest, { replace: true }));
    return null;
  }

  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await apiSend('POST', '/api/login', { compte_id: compte.id, code });
      await setSession(r);
      syncNow();
      nav(dest, { replace: true });
    } catch (e) {
      setErr(e.message);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <TopBar titre={titre} />
      <div className="card">
        {!s.bootstrap && <p>Connectez-vous à Internet pour la première connexion.</p>}
        {!compte ? (
          <>
            <h2>Qui êtes-vous ?</h2>
            <div className="agent-list">
              {comptes.map((c) => (
                <button key={c.id} className="agent-btn" onClick={() => setCompte(c)} data-testid={`compte-${c.id}`}>
                  {c.nom}
                </button>
              ))}
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <h2>{compte.nom}</h2>
            <p className="muted">Entrez votre code personnel</p>
            <input
              className="input code-input"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={8}
              value={code}
              autoFocus
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              data-testid="code"
            />
            {err && <p className="error">{err}</p>}
            <div className="row">
              <button type="button" className="btn" onClick={() => (setCompte(null), setCode(''), setErr(null))}>
                Retour
              </button>
              <button className="btn btn-primary" disabled={code.length < 4 || busy} data-testid="login">
                Se connecter
              </button>
            </div>
            <p className="muted small">Connexion requise une seule fois (internet nécessaire). Vous restez connecté ensuite, même hors connexion.</p>
          </form>
        )}
      </div>
    </div>
  );
}
