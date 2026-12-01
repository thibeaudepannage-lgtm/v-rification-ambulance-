import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiSend } from '../lib/api.js';
import { syncNow, useSync } from '../lib/sync.js';
import { TopBar } from '../components/ui.jsx';

// Première installation : définition des codes des 4 responsables.
// Clé d'installation demandée seulement si SETUP_KEY est définie sur Vercel.
export default function Installation() {
  const s = useSync();
  const nav = useNavigate();
  const [cle, setCle] = useState('');
  const [codes, setCodes] = useState({});
  const [msg, setMsg] = useState(null);
  const [sansCode, setSansCode] = useState(null);
  const [cleRequise, setCleRequise] = useState(false);

  useEffect(() => {
    apiSend('GET', '/api/setup').then((r) => (setSansCode(r.sansCode), setCleRequise(!!r.cleRequise))).catch((e) => setMsg(e.message));
  }, []);
  const comptes = (s.bootstrap?.comptes || []).filter((c) => sansCode?.includes(c.id));

  return (
    <div className="page">
      <TopBar titre="Installation" />
      <div className="card">
        {sansCode && !sansCode.length ? (
          <p>L'installation est terminée : tous les comptes ont un code.</p>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await apiSend('POST', '/api/setup', { cle, codes });
                await syncNow();
                setMsg('Codes enregistrés ✓');
                setTimeout(() => nav('/'), 1200);
              } catch (er) {
                setMsg(er.message);
              }
            }}
          >
            <h2>Codes des responsables</h2>
            <p className="muted">Choisissez un code de 4 à 8 chiffres pour chaque responsable. Chacun pourra ensuite le changer.</p>
            {cleRequise && (
              <label>
                Clé d'installation
                <input className="input" value={cle} onChange={(e) => setCle(e.target.value)} type="password" />
              </label>
            )}
            {comptes.map((c) => (
              <label key={c.id}>
                {c.nom} ({c.role === 'chef' ? 'Chef de centre' : 'Pharmacie'})
                <input className="input" inputMode="numeric" maxLength={8} value={codes[c.id] || ''} onChange={(e) => setCodes({ ...codes, [c.id]: e.target.value.replace(/\D/g, '') })} />
              </label>
            ))}
            {msg && <p className="error">{msg}</p>}
            <button className="btn btn-primary btn-big">Enregistrer</button>
          </form>
        )}
      </div>
    </div>
  );
}
