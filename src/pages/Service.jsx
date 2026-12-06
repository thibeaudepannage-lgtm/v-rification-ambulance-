// Espace d'un service (Pharmacie, Remise…) : uniquement les signalements de ce service.
import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { getSession, useApi } from '../lib/api.js';
import { useSync } from '../lib/sync.js';
import { TopBar, Tabs } from '../components/ui.jsx';
import { ListeAnomalies, ListePeremptions, ListeSorties, MonCompte } from './Partage.jsx';
import EditeurListes from './EditeurListes.jsx';
import Notifs from '../components/Notifs.jsx';

export default function Service() {
  const session = getSession();
  const s = useSync();
  const [tab, setTab] = useState('alertes');
  const { data } = useApi('/api/alertes');
  if (session?.compte?.role !== 'service') return <Navigate to="/connexion/service" replace />;
  const serviceId = session.compte.service_id;
  const pharmacie = serviceId === 'pharmacie';
  const nomService = s.bootstrap?.services?.find((x) => x.id === serviceId)?.nom || 'Service';
  const nbAno = data?.anomalies?.filter((a) => a.statut === 'a_traiter').length || 0;
  const nbPer = data?.peremptions?.filter((p) => (p.niveau === 'rouge' ? !p.vu_rouge_at : !p.vu_orange_at)).length || 0;
  const tabs = [
    { id: 'alertes', label: 'Signalements', badge: nbAno },
    { id: 'sorties', label: 'Sorties armoire' },
    ...(pharmacie ? [{ id: 'peremptions', label: 'Péremptions', badge: nbPer }] : []),
    { id: 'historique', label: 'Historique' },
    { id: 'listes', label: 'Listes' },
    { id: 'compte', label: 'Compte' },
  ];
  return (
    <div className="page">
      <TopBar titre={`${nomService} · ${session.compte.nom}`} />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      <div className="tab-body">
        {tab === 'alertes' && (
          <>
            <Notifs />
            <p className="muted small">
              Problèmes signalés sur le matériel rattaché au service {nomService}. Indiquez « Pris en compte » puis « Traité » : les chefs de centre le voient aussitôt.
            </p>
            <ListeAnomalies peutModifier statutInitial="ouvertes" />
          </>
        )}
        {tab === 'sorties' && (
          <>
            <p className="muted small">Matériel pris dans l'armoire d'approche par les agents pour réarmer le VSAV. Pour information : aucune action à faire ici.</p>
            <ListeSorties />
          </>
        )}
        {tab === 'peremptions' && pharmacie && (
          <>
            <p className="muted small">Produits périmés (rouge) ou arrivant à péremption dans 30 jours (orange). Vérifiez l'armoire d'approvisionnement et anticipez.</p>
            <ListePeremptions peutAcquitter />
          </>
        )}
        {tab === 'historique' && <ListeAnomalies peutModifier statutInitial="toutes" />}
        {tab === 'listes' && <EditeurListes />}
        {tab === 'compte' && (
          <>
            <Notifs />
            <MonCompte />
          </>
        )}
      </div>
    </div>
  );
}
