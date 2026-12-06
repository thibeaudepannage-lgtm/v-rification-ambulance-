import { Link, useNavigate } from 'react-router-dom';
import { useSync, peremptionsLocales, anomaliesOuvertesLocales } from '../lib/sync.js';
import { getSession } from '../lib/api.js';
import { kvGet } from '../lib/localdb.js';
import { useEffect, useState } from 'react';
import { SyncBadge } from '../components/ui.jsx';
import { FONCTIONS, niveauPeremption } from '../lib/util.js';
import { IcoVolant, IcoCasque, IcoSac, IcoScan, IcoChevron, IcoCloche, IcoBouclier, IcoServices, IcoCadenas, IcoPersonne } from '../components/Icones.jsx';

const ICONES = { conducteur: IcoVolant, 'chef-agres': IcoCasque, equipier: IcoSac };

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
  const role = session?.compte?.role;
  const nomService = s.bootstrap?.services?.find((x) => x.id === session?.compte?.service_id)?.nom || 'Service';

  return (
    <div className="page home">
      <header className="hero">
        <div className="hero-disque" aria-hidden="true" />
        <img src="/logo.png" alt="Logo Sapeurs-Pompiers d'Épieds-en-Beauce" className="logo" />
        <div className="hero-txt">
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
        <span className="tile tile-sombre">
          <IcoScan width="26" height="26" />
        </span>
        <span className="scan-txt">Scanner le QR code</span>
        <IcoChevron className="chev" width="20" height="20" />
      </button>

      <h2 className="section-title">Vérifications</h2>
      <div className="fonctions">
        {FONCTIONS.map((f) => {
          const Ico = ICONES[f.id];
          return (
            <Link key={f.id} to={`/v/${f.id}`} className="fonction-btn" data-testid={`f-${f.id}`}>
              <span className="tile tile-rouge">
                <Ico width="26" height="26" />
              </span>
              <span className="f-label">{f.label}</span>
              <IcoChevron className="chev" width="20" height="20" />
            </Link>
          );
        })}
      </div>
      {agent && (
        <p className="agent-memo">
          <IcoPersonne width="14" height="14" /> Agent mémorisé sur ce téléphone : {agent.nom} {agent.prenom}
        </p>
      )}

      <Link to="/alertes" className="alertes-btn">
        <span className="tile tile-ambre">
          <IcoCloche width="22" height="22" />
        </span>
        <span className="alertes-txt">Alertes en cours</span>
        {nbAlertes > 0 && <span className="badge">{nbAlertes}</span>}
        <IcoChevron className="chev" width="20" height="20" />
      </Link>

      <h2 className="section-title">Espaces responsables</h2>
      <div className="resp">
        <Link to={role === 'chef' ? '/chef' : '/connexion/chef'} className="resp-btn">
          <span className="tile tile-gris">
            <IcoBouclier width="22" height="22" />
          </span>
          <span className="resp-txt">
            {role === 'chef' ? 'Espace Chef de centre' : 'Chef de centre'}
            {role === 'chef' && <small>connecté : {session.compte.nom}</small>}
          </span>
          {role !== 'chef' && <IcoCadenas className="cadenas" width="16" height="16" aria-label="Accès protégé par code" />}
        </Link>
        <Link to={role === 'service' ? '/service' : '/connexion/service'} className="resp-btn" data-testid="espace-services">
          <span className="tile tile-gris">
            <IcoServices width="22" height="22" />
          </span>
          <span className="resp-txt">
            {role === 'service' ? `Espace ${nomService}` : 'Services'}
            {role === 'service' ? <small>connecté : {session.compte.nom}</small> : <small>Pharmacie, Remise…</small>}
          </span>
          {role !== 'service' && <IcoCadenas className="cadenas" width="16" height="16" aria-label="Accès protégé par code" />}
        </Link>
      </div>
      <footer className="foot">VSAV 082 · fonctionne hors connexion</footer>
    </div>
  );
}
