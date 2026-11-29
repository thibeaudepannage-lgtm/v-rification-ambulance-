import { Link, useNavigate } from 'react-router-dom';
import { useSync, peremptionsLocales, anomaliesOuvertesLocales } from '../lib/sync.js';
import { getSession } from '../lib/api.js';
import { kvGet } from '../lib/localdb.js';
import { useEffect, useState } from 'react';
import { SyncBadge } from '../components/ui.jsx';
import { FONCTIONS, niveauPeremption } from '../lib/util.js';

export default function Home() {
  const s = useSync();
  const nav = useNavigate();
  const session = getSession();
  const [agent, setAgent] = useState(null);
  useEffect(() => {
    kvGet('agent').then(setAgent);
  }, []);
  const centre = s.bootstrap?.settings?.centre || "Sapeurs-Pompiers d'Épieds-en-Beauce";
  const nbAlertes =
    anomaliesOuvertesLocales(s).length + peremptionsLocales(s).filter((p) => niveauPeremption(p.date_peremption).niveau !== 'vert').length;

  return (
    <div className="page home">
      <header className="hero">
        <img src="/logo.png" alt="Logo" className="logo" />
        <div>
          <h1>VSAV 082</h1>
          <div className="centre">{centre}</div>
        </div>
      </header>
      <div className="home-sync">
        <SyncBadge />
      </div>

      {!s.bootstrap && (
        <div className="card warn">
          Première ouverture : connectez-vous à Internet une fois pour télécharger les listes. Ensuite l'application fonctionne sans réseau.
        </div>
      )}
      {s.bootstrap?.setupNeeded && (
        <div className="card warn">
          Installation non terminée : les codes des responsables ne sont pas encore définis. <Link to="/installation">Terminer l'installation</Link>
        </div>
      )}

      <button className="scan-btn" onClick={() => nav('/scanner')} data-testid="scan">
        <span className="scan-ico">▣</span> Scanner le QR code
      </button>

      <h2 className="section-title">Vérifications</h2>
      <div className="fonctions">
        {FONCTIONS.map((f) => (
          <Link key={f.id} to={`/v/${f.id}`} className="fonction-btn" data-testid={`f-${f.id}`}>
            <span className="f-ico">{f.icone}</span>
            <span>{f.label}</span>
          </Link>
        ))}
      </div>
      {agent && <p className="muted center small">Agent mémorisé sur ce téléphone : {agent.nom} {agent.prenom}</p>}

      <Link to="/alertes" className="alertes-btn">
        <span>⚠ Alertes en cours</span>
        {nbAlertes > 0 && <span className="badge">{nbAlertes}</span>}
      </Link>

      <h2 className="section-title">Espaces responsables</h2>
      <div className="resp">
        {session?.compte?.role === 'chef' ? (
          <Link to="/chef" className="resp-btn">Espace Chef de centre<br /><small>connecté : {session.compte.nom}</small></Link>
        ) : (
          <Link to="/connexion/chef" className="resp-btn">🔒 Chef de centre</Link>
        )}
        {session?.compte?.role === 'pharmacie' ? (
          <Link to="/pharmacie" className="resp-btn">Espace Pharmacie<br /><small>connecté : {session.compte.nom}</small></Link>
        ) : (
          <Link to="/connexion/pharmacie" className="resp-btn">🔒 Responsable Pharmacie</Link>
        )}
      </div>
      <footer className="foot muted small">VSAV 082 · fonctionne hors connexion</footer>
    </div>
  );
}
