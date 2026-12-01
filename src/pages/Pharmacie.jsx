import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { getSession, useApi } from '../lib/api.js';
import { TopBar, Tabs } from '../components/ui.jsx';
import { ListeAnomalies, ListePeremptions, ListeSorties, MonCompte } from './Partage.jsx';
import EditeurListes from './EditeurListes.jsx';

export default function Pharmacie() {
  const session = getSession();
  const [tab, setTab] = useState('alertes');
  const { data } = useApi('/api/alertes');
  if (session?.compte?.role !== 'pharmacie') return <Navigate to="/connexion/pharmacie" replace />;
  const nbAno = data?.anomalies?.filter((a) => a.statut === 'a_traiter').length || 0;
  const nbPer = data?.peremptions?.filter((p) => (p.niveau === 'rouge' ? !p.vu_rouge_at : !p.vu_orange_at)).length || 0;
  return (
    <div className="page">
      <TopBar titre={`Pharmacie · ${session.compte.nom}`} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'alertes', label: 'Signalements', badge: nbAno },
          { id: 'sorties', label: 'Sorties armoire' },
          { id: 'peremptions', label: 'Péremptions', badge: nbPer },
          { id: 'historique', label: 'Historique' },
          { id: 'listes', label: 'Listes' },
          { id: 'compte', label: 'Compte' },
        ]}
      />
      <div className="tab-body">
        {tab === 'alertes' && (
          <>
            <p className="muted small">Matériel qui n'a pas pu être remis (armoire d'approche vide) ou défectueux sans remplacement. Indiquez « Pris en compte » puis « Traité » : les chefs de centre le voient aussitôt.</p>
            <ListeAnomalies peutModifier statutInitial="ouvertes" />
          </>
        )}
        {tab === 'sorties' && (
          <>
            <p className="muted small">Matériel pris dans l'armoire d'approche par les agents pour réarmer le VSAV. Pour information : aucune action à faire ici.</p>
            <ListeSorties />
          </>
        )}
        {tab === 'peremptions' && (
          <>
            <p className="muted small">Produits périmés (rouge) ou arrivant à péremption dans 30 jours (orange). Vérifiez l'armoire d'approvisionnement et anticipez.</p>
            <ListePeremptions peutAcquitter />
          </>
        )}
        {tab === 'historique' && <ListeAnomalies peutModifier statutInitial="toutes" />}
        {tab === 'listes' && <EditeurListes />}
        {tab === 'compte' && <MonCompte />}
      </div>
    </div>
  );
}
