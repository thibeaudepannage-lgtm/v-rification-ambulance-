// Espace de consultation des alertes (accueil) – lecture seule, sans données personnelles.
import { useSync, peremptionsLocales, anomaliesOuvertesLocales } from '../lib/sync.js';
import { TopBar, Empty } from '../components/ui.jsx';
import { niveauPeremption, fmtDate, fonctionLabel, TYPE_ANOMALIE, STATUTS } from '../lib/util.js';

export default function Alertes() {
  const s = useSync();
  const items = new Map((s.bootstrap?.items || []).map((i) => [i.id, i]));
  const per = peremptionsLocales(s)
    .map((p) => ({ ...p, n: niveauPeremption(p.date_peremption), it: items.get(p.item_id) }))
    .filter((p) => p.n.niveau !== 'vert')
    .sort((a, b) => a.n.jours - b.n.jours);
  const ano = anomaliesOuvertesLocales(s).map((a) => ({ ...a, it: items.get(a.item_id) }));
  return (
    <div className="page">
      <TopBar titre="Alertes en cours" />
      <div className="card">
        <h3>Péremptions</h3>
        {!per.length && <Empty>Aucun produit périmé ou proche de la péremption.</Empty>}
        {per.map((p) => (
          <div key={p.id} className={`dlu-chip dlu-${p.n.niveau}`}>
            <span>
              <b>{p.it?.libelle || 'Matériel retiré'}</b> <span className="muted">({fonctionLabel(p.it?.fonction)} · {p.it?.rubrique})</span>
              <br />
              {fmtDate(p.date_peremption)}{p.quantite ? ` ×${p.quantite}` : ''} – {p.n.label}
            </span>
          </div>
        ))}
      </div>
      <div className="card">
        <h3>Matériel signalé (non traité)</h3>
        {!ano.length && <Empty>Aucune anomalie en cours.</Empty>}
        {ano.map((a) => (
          <div key={a.id} className="row-item">
            <span className={`pill ${a.type === 'manquant' ? 'pill-m' : 'pill-d'}`}>{TYPE_ANOMALIE[a.type]}</span>
            <b>{a.it?.libelle}</b> <span className="muted">({fonctionLabel(a.it?.fonction)})</span>
            <div className="small muted">
              Signalé le {fmtDate(a.signale_at)} · <span className={STATUTS[a.statut].cls}>{STATUTS[a.statut].label}</span>
              {a.enAttente && ' · en attente d’envoi'}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
