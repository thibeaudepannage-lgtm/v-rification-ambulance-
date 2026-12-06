import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { getSession, useApi } from '../lib/api.js';
import { TopBar, Tabs, BarChart, HBar, Legend, Empty, HorsLigneInfo } from '../components/ui.jsx';
import { ListeAnomalies, ListePeremptions, ListeSorties, MonCompte } from './Partage.jsx';
import Admin from './Admin.jsx';
import QuizChef from './QuizChef.jsx';
import { FONCTIONS, fonctionLabel, fmtDate, fmtDateHeure, fmtMois, moisCourant, STATUTS, TYPE_ANOMALIE } from '../lib/util.js';

const COUL = { conducteur: '#c8102e', 'chef-agres': '#6b7280', equipier: '#1f2937' };

export default function Chef() {
  const session = getSession();
  const [tab, setTab] = useState('bord');
  const { data: alertes } = useApi('/api/alertes');
  if (session?.compte?.role !== 'chef') return <Navigate to="/connexion/chef" replace />;
  const tabs = [
    { id: 'bord', label: 'Tableau de bord' },
    { id: 'verifs', label: 'Vérifications' },
    { id: 'agents', label: 'Agents' },
    { id: 'anomalies', label: 'Anomalies', badge: alertes?.anomalies?.filter((a) => a.statut === 'a_traiter').length },
    { id: 'sorties', label: 'Sorties armoire' },
    { id: 'questions', label: 'Questions' },
    { id: 'peremptions', label: 'Péremptions', badge: alertes?.peremptions?.length },
  ];
  if (session.compte.admin) tabs.push({ id: 'admin', label: 'Administration' });
  tabs.push({ id: 'compte', label: 'Compte' });
  return (
    <div className="page wide">
      <TopBar titre={`Chef de centre · ${session.compte.nom}`} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="tab-body">
        {tab === 'bord' && <Tableau alertes={alertes} />}
        {tab === 'verifs' && <Verifications />}
        {tab === 'agents' && <Agents />}
        {tab === 'anomalies' && (
          <>
            <p className="muted small">Suivi de tous les signalements. Vous pouvez les passer en « Pris en compte » puis « Traité » (votre nom est enregistré dans l'historique).</p>
            <ListeAnomalies peutModifier statutInitial="toutes" />
          </>
        )}
        {tab === 'sorties' && <ListeSorties />}
        {tab === 'questions' && <QuizChef />}
        {tab === 'peremptions' && <ListePeremptions peutAcquitter />}
        {tab === 'admin' && <Admin />}
        {tab === 'compte' && <MonCompte />}
      </div>
    </div>
  );
}

function Periode({ value, onChange }) {
  const d = new Date();
  const mois = [];
  for (let i = 0; i < 12; i++) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    const last = new Date(x.getFullYear(), x.getMonth() + 1, 0);
    const iso = (y) => `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    mois.push({ from: iso(x), to: iso(last), label: x.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) });
  }
  const annee = { from: `${d.getFullYear()}-01-01`, to: `${d.getFullYear()}-12-31`, label: `Année ${d.getFullYear()}` };
  const opts = [...mois, annee, { from: '2000-01-01', to: '2999-12-31', label: 'Depuis le début' }];
  const sel = opts.findIndex((o) => o.from === value.from && o.to === value.to);
  return (
    <div className="filters">
      <select className="input" value={sel} onChange={(e) => e.target.value !== '-1' && onChange(opts[+e.target.value])}>
        {sel === -1 && <option value="-1">Période personnalisée</option>}
        {opts.map((o, i) => (
          <option key={i} value={i}>
            {o.label}
          </option>
        ))}
      </select>
      <input type="date" className="input" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} />
      <input type="date" className="input" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} />
    </div>
  );
}

function Tableau({ alertes }) {
  const [p, setP] = useState(moisCourant());
  const { data, error, at } = useApi(`/api/stats?from=${p.from}&to=${p.to}`);
  return (
    <div>
      <Periode value={p} onChange={setP} />
      <HorsLigneInfo at={at} />
      {error && <p className="error">{error}</p>}
      {data && (
        <>
          {data.retards.some((r) => r.retard) && (
            <div className="card warn">
              {data.retards.filter((r) => r.retard).map((r) => (
                <div key={r.fonction}>
                  ⏰ <b>{fonctionLabel(r.fonction)}</b> : {r.derniere ? `aucune vérification depuis ${r.jours} jours (dernière le ${fmtDate(r.derniere)})` : 'aucune vérification enregistrée'}
                </div>
              ))}
            </div>
          )}
          <div className="kpis">
            <div className="kpi">
              <b>{data.total}</b>
              <span>vérifications</span>
            </div>
            <div className="kpi">
              <b>{data.anomalies.signalees}</b>
              <span>anomalies signalées</span>
            </div>
            <div className="kpi kpi-vert">
              <b>{data.anomalies.traitees_dans_periode}</b>
              <span>anomalies traitées</span>
            </div>
            <div className="kpi kpi-rouge">
              <b>{data.enAttente.a_traiter + data.enAttente.pris_en_compte}</b>
              <span>en attente ({data.enAttente.a_traiter} à traiter, {data.enAttente.pris_en_compte} pris en compte)</span>
            </div>
            <div className="kpi kpi-vert">
              <b>{data.anomalies.rearmes}</b>
              <span>manques réarmés par les agents</span>
            </div>
            <div className="kpi kpi-rouge">
              <b>{data.anomalies.non_rearmes}</b>
              <span>plein non fait / sans remplacement</span>
            </div>
            <div className="kpi kpi-orange">
              <b>{data.peremptions.orange}</b>
              <span>péremptions à J-30</span>
            </div>
            <div className="kpi kpi-rouge">
              <b>{data.peremptions.rouge}</b>
              <span>produits périmés</span>
            </div>
          </div>

          <div className="card">
            <h3>Dernière vérification par fonction</h3>
            {data.retards.map((r) => (
              <div key={r.fonction} className="row-item">
                <b>{fonctionLabel(r.fonction)}</b> : {r.derniere ? `${fmtDateHeure(r.derniere)} (il y a ${r.jours} j)` : 'jamais'}{' '}
                {r.retard ? <span className="pill st-rouge">En retard</span> : <span className="pill st-vert">OK</span>}
              </div>
            ))}
          </div>

          <div className="grid2">
            <div className="card">
              <h3>Répartition par fonction</h3>
              <HBar rows={FONCTIONS.map((f) => ({ label: f.court, value: data.parFonction[f.id], color: COUL[f.id] }))} />
            </div>
            <div className="card">
              <h3>Anomalies de la période</h3>
              <HBar
                rows={[
                  { label: 'Signalées', value: +data.anomalies.signalees, color: '#c8102e' },
                  { label: 'Traitées', value: +data.anomalies.traitees, color: '#15803d' },
                  { label: 'Pris en compte', value: +data.anomalies.pris_en_compte, color: '#d97706' },
                  { label: 'À traiter', value: +data.anomalies.a_traiter, color: '#991b1b' },
                ]}
              />
              <p className="small muted">
                Manquant : {data.anomalies.manquant} · Cassé : {data.anomalies.casse} · Défectueux : {data.anomalies.defectueux}
              </p>
            </div>
          </div>

          <div className="card">
            <h3>Activité mensuelle (12 derniers mois)</h3>
            {data.parMois.length ? (
              <>
                <BarChart data={data.parMois.map((m) => ({ ...m, label: fmtMois(m.mois) }))} keys={['conducteur', 'chef_agres', 'equipier']} colors={[COUL.conducteur, COUL['chef-agres'], COUL.equipier]} />
                <Legend items={[[COUL.conducteur, 'Conducteur'], [COUL['chef-agres'], "Chef d'agrès"], [COUL.equipier, 'Équipier']]} />
              </>
            ) : (
              <Empty>Pas encore de données.</Empty>
            )}
          </div>

          <div className="card">
            <h3>Vérifications par agent</h3>
            {data.parAgent.length ? (
              <>
                <HBar rows={data.parAgent.map((a) => ({ label: a.agent_nom, value: a.n }))} />
                <table className="table">
                  <thead>
                    <tr>
                      <th>Agent</th>
                      <th>Total</th>
                      <th>Cond.</th>
                      <th>CA</th>
                      <th>Éq.</th>
                      <th>Dernière</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.parAgent.map((a) => (
                      <tr key={a.cle}>
                        <td>{a.agent_nom}</td>
                        <td>
                          <b>{a.n}</b>
                        </td>
                        <td>{a.conducteur}</td>
                        <td>{a.chef_agres}</td>
                        <td>{a.equipier}</td>
                        <td>{fmtDate(a.derniere)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <Empty>Aucune vérification sur la période.</Empty>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Verifications() {
  const [p, setP] = useState({ from: '2000-01-01', to: '2999-12-31' });
  const [fonction, setFonction] = useState('');
  const [detail, setDetail] = useState(null);
  const { data, error, at } = useApi(`/api/verifications?from=${p.from}&to=${p.to}&fonction=${fonction}&limit=300`);
  return (
    <div>
      <Periode value={p} onChange={setP} />
      <div className="filters">
        <select className="input" value={fonction} onChange={(e) => setFonction(e.target.value)}>
          <option value="">Toutes les fonctions</option>
          {FONCTIONS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.court}
            </option>
          ))}
        </select>
      </div>
      <HorsLigneInfo at={at} />
      {error && <p className="error">{error}</p>}
      {data && <p className="muted small">{data.total} vérification(s)</p>}
      {data?.rows.map((v) => (
        <div key={v.id} className="row-item clickable" onClick={() => setDetail(v.id)} data-testid="verif-row">
          <div>
            <b>{fonctionLabel(v.fonction)}</b> – {v.agent_nom}
          </div>
          <div className="small muted">
            {fmtDateHeure(v.fin)} ·{' '}
            {v.resultat === 'conforme' ? <span className="st-vert">Conforme</span> : <span className="st-rouge">{v.nb_manquants} manquant(s), {v.nb_defectueux} défectueux</span>}
          </div>
        </div>
      ))}
      {detail && <VerifDetail id={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function VerifDetail({ id, onClose }) {
  const { data, error } = useApi(`/api/verifications/${id}`);
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <button className="modal-x" onClick={onClose}>
          ×
        </button>
        {error && <p className="error">{error}</p>}
        {data && (
          <>
            <h3>
              {fonctionLabel(data.fonction)} – {data.agent_nom}
            </h3>
            <p className="small">
              Réalisée le {fmtDateHeure(data.fin)} (commencée {fmtDateHeure(data.debut)})
              <br />
              Reçue par le serveur le {fmtDateHeure(data.recu_at)}
              <br />
              Résultat : <b>{data.resultat === 'conforme' ? 'Conforme' : `${data.nb_manquants} manquant(s), ${data.nb_defectueux} défectueux`}</b> · {data.nb_conformes} éléments conformes
            </p>
            {data.observations && <p className="obs">Observations : « {data.observations} »</p>}
            <h4>Anomalies</h4>
            {!data.anomalies.length && <p className="muted small">Aucune.</p>}
            {data.lignes.filter((l) => l.etat !== 'conforme').map((l) => (
              <div key={l.item_id} className="row-item">
                <span className={`pill ${l.etat === 'manquant' ? 'pill-m' : 'pill-d'}`}>{l.etat === 'manquant' ? 'Manquant' : TYPE_ANOMALIE[l.sous_type || 'defectueux']}</span> {l.libelle}{' '}
                <span className="muted small">({l.rubrique})</span>
                {l.etat === 'manquant' && l.quantite_attendue != null && <span className="small"> – {l.quantite_presente ?? 0}/{l.quantite_attendue}</span>}
                {l.complete != null && (
                  <div className={`small ${l.complete ? 'st-vert' : 'st-rouge'}`}>
                    {l.complete ? `✓ Réarmé avec l'armoire${l.remis ? ` (+${l.remis})` : ''}` : `✗ Plein non fait${l.remis ? ` – remis +${l.remis}` : ''}`}
                  </div>
                )}
                {l.commentaire && <div className="small muted">« {l.commentaire} »</div>}
              </div>
            ))}
            {data.anomalies.length > 0 && (
              <p className="small muted">
                Suivi : {data.anomalies.map((a) => `${a.libelle} → ${STATUTS[a.statut].label}`).join(' · ')}
              </p>
            )}
            {data.peremptions.length > 0 && (
              <>
                <h4>Dates saisies</h4>
                {data.peremptions.map((p) => (
                  <div key={p.id} className="small">
                    {p.libelle} : {fmtDate(p.date_peremption)}
                    {p.quantite ? ` ×${p.quantite}` : ''}
                    {!p.actif && ' (remplacé depuis)'}
                  </div>
                ))}
              </>
            )}
            <details>
              <summary>Voir les {data.lignes.length} éléments contrôlés</summary>
              {data.lignes.map((l) => (
                <div key={l.item_id} className="small">
                  {l.etat === 'conforme' ? '✓' : '✗'} {l.libelle}
                </div>
              ))}
            </details>
          </>
        )}
      </div>
    </div>
  );
}

function Agents() {
  const { data, error, at } = useApi('/api/agents');
  const [sel, setSel] = useState(null);
  if (sel) return <AgentStats id={sel} onBack={() => setSel(null)} />;
  return (
    <div>
      <HorsLigneInfo at={at} />
      {error && <p className="error">{error}</p>}
      {data && !data.length && <Empty>Aucun agent. Ajoutez-les dans Administration.</Empty>}
      <table className="table">
        <thead>
          <tr>
            <th>Agent</th>
            <th>Vérifs</th>
            <th>Anomalies signalées</th>
            <th>Dernière vérif.</th>
          </tr>
        </thead>
        <tbody>
          {data?.map((a) => (
            <tr key={a.id} className="clickable" onClick={() => setSel(a.id)}>
              <td>
                <b>{a.nom}</b> {a.prenom} {!a.actif && <span className="muted">(inactif)</span>}
              </td>
              <td>{a.nb_verifications}</td>
              <td>{a.nb_anomalies}</td>
              <td>{fmtDate(a.derniere_verification)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AgentStats({ id, onBack }) {
  const { data, error } = useApi(`/api/agents/${id}/stats`);
  if (error) return <p className="error">{error}</p>;
  if (!data) return null;
  const mois = {};
  for (const r of data.parMois) {
    const m = (mois[r.mois] ||= { label: fmtMois(r.mois), conducteur: 0, chef_agres: 0, equipier: 0 });
    m[r.fonction === 'chef-agres' ? 'chef_agres' : r.fonction] = r.n;
  }
  return (
    <div>
      <button className="link" onClick={onBack}>
        ‹ Tous les agents
      </button>
      <div className="card">
        <h2>
          {data.agent.nom} {data.agent.prenom}
        </h2>
        <HBar rows={FONCTIONS.map((f) => ({ label: f.court, value: data.parFonction.find((x) => x.fonction === f.id)?.n || 0, color: COUL[f.id] }))} />
      </div>
      <div className="card">
        <h3>Activité mensuelle</h3>
        {Object.keys(mois).length ? (
          <BarChart data={Object.values(mois)} keys={['conducteur', 'chef_agres', 'equipier']} colors={[COUL.conducteur, COUL['chef-agres'], COUL.equipier]} />
        ) : (
          <Empty>Aucune vérification sur 12 mois.</Empty>
        )}
      </div>
      <div className="card">
        <h3>Historique ({data.verifs.length})</h3>
        {data.verifs.map((v) => (
          <div key={v.id} className="row-item small">
            {fmtDateHeure(v.fin)} – <b>{fonctionLabel(v.fonction)}</b> –{' '}
            {v.resultat === 'conforme' ? <span className="st-vert">Conforme</span> : <span className="st-rouge">{v.nb_manquants + v.nb_defectueux} anomalie(s)</span>}
          </div>
        ))}
      </div>
      <div className="card">
        <h3>Anomalies signalées ({data.anomalies.length})</h3>
        {data.anomalies.map((a) => (
          <div key={a.id} className="row-item small">
            {fmtDate(a.signale_at)} – {a.libelle} ({TYPE_ANOMALIE[a.type]}) – <span className={STATUTS[a.statut].cls}>{STATUTS[a.statut].label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
