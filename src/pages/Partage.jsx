// Composants partagés entre l'espace Chef de centre et les espaces des services.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi, apiSend, getSession, setSession } from '../lib/api.js';
import { useSync, queue } from '../lib/sync.js';
import { STATUTS, TYPE_ANOMALIE, fmtDate, fmtDateHeure, fonctionLabel } from '../lib/util.js';
import { Empty, HorsLigneInfo } from '../components/ui.jsx';

// Statuts modifiés hors connexion, pas encore confirmés par le serveur
export function useStatutsEnAttente() {
  const s = useSync();
  const m = {};
  for (const o of s.outbox.filter((o) => o.type === 'statut')) {
    const cur = m[o.payload.anomalie_id];
    if (!cur || order(o.payload.nouveau_statut) > order(cur)) m[o.payload.anomalie_id] = o.payload.nouveau_statut;
  }
  const vus = new Set(s.outbox.filter((o) => o.type === 'peremption_vu').map((o) => `${o.payload.peremption_id}:${o.payload.niveau}`));
  return { statuts: m, vus };
}
const order = (st) => ({ a_traiter: 0, pris_en_compte: 1, traite: 2 })[st] ?? 0;

export function appliquerStatut(a, attente) {
  const p = attente.statuts[a.id];
  return p && order(p) > order(a.statut) ? { ...a, statut: p, enAttente: true } : a;
}

export function StatutPill({ statut, enAttente }) {
  const s = STATUTS[statut];
  return (
    <span className={`pill ${s.cls}`}>
      {s.label}
      {enAttente ? ' ⏳' : ''}
    </span>
  );
}

export function AnomalieCarte({ a, peutModifier, onOuvrir }) {
  const s = useSync();
  const estChef = getSession()?.compte?.role === 'chef';
  const nomService = s.bootstrap?.services?.find((x) => x.id === a.service_id)?.nom;
  const suivant = a.statut === 'a_traiter' ? 'pris_en_compte' : a.statut === 'pris_en_compte' ? 'traite' : null;
  return (
    <div className={`ano-card ano-${a.statut}`}>
      <div className="ano-top" onClick={onOuvrir}>
        <span>
          <span className={`pill ${a.type === 'manquant' ? 'pill-m' : 'pill-d'}`}>{TYPE_ANOMALIE[a.type]}</span>
          {estChef && nomService && <span className="pill pill-svc">{nomService}</span>}
        </span>
        <StatutPill statut={a.statut} enAttente={a.enAttente} />
      </div>
      <div onClick={onOuvrir} className="clickable">
        <div className="ano-lib">{a.libelle}</div>
        <div className="small muted">
          VSAV 082 · {fonctionLabel(a.fonction)} · {a.rubrique}
          {a.quantite_attendue != null && a.type === 'manquant' && ` · ${a.quantite_presente ?? 0}/${a.quantite_attendue} présent(s)`}
        </div>
        <div className="small">
          Signalé par <b>{a.agent_nom}</b> le {fmtDateHeure(a.signale_at)}
          {a.confirmations > 0 && <span className="muted"> · re-signalé {a.confirmations} fois</span>}
        </div>
        {a.rearme ? (
          <div className="small st-vert">✓ Réarmé par l'agent avec l'armoire d'approche{a.quantite_remise ? ` (+${a.quantite_remise})` : ''}</div>
        ) : a.type === 'manquant' ? (
          <div className="small st-rouge">✗ Plein non fait (armoire vide){a.quantite_remise ? ` – remis +${a.quantite_remise}` : ''}</div>
        ) : (
          <div className="small st-rouge">✗ Pas de remplacement disponible</div>
        )}
        {a.precedent_agent && (
          <div className="small precedent">
            Vérification précédente : <b>{a.precedent_agent}</b> le {fmtDateHeure(a.precedent_at)}
            {a.precedent_etat === 'conforme' ? ' – déclaré conforme' : a.precedent_etat ? ' – déjà signalé' : ''}
          </div>
        )}
        {a.commentaire && <div className="small obs">« {a.commentaire} »</div>}
        {a.statut !== 'a_traiter' && a.statut_par && (
          <div className="small muted">
            {STATUTS[a.statut].label} par {a.statut_par} le {fmtDateHeure(a.statut_at)}
          </div>
        )}
      </div>
      {peutModifier && suivant && (
        <button
          className={`btn ${suivant === 'traite' ? 'btn-vert' : 'btn-orange'} full`}
          onClick={async () => {
            await queue('statut', { anomalie_id: a.id, nouveau_statut: suivant, at: new Date().toISOString() });
          }}
          data-testid={`statut-${a.id}`}
        >
          {suivant === 'pris_en_compte' ? '👁 Marquer « Pris en compte »' : '✓ Marquer « Traité »'}
        </button>
      )}
    </div>
  );
}

export function AnomalieDetail({ id, onClose }) {
  const { data, error, at } = useApi(`/api/anomalies/${id}`);
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <button className="modal-x" onClick={onClose}>
          ×
        </button>
        {error && <p className="error">{error}</p>}
        {data && (
          <>
            <HorsLigneInfo at={at} />
            <h3>{data.libelle}</h3>
            <p className="small">
              {TYPE_ANOMALIE[data.type]} · VSAV 082 · {fonctionLabel(data.fonction)} · {data.rubrique}
              <br />
              Signalé par <b>{data.agent_nom}</b> le {fmtDateHeure(data.signale_at)}
              {data.commentaire && (
                <>
                  <br />« {data.commentaire} »
                </>
              )}
            </p>
            <h4>Historique</h4>
            <ol className="histo">
              {data.historique.map((h) => (
                <li key={h.id}>
                  <b>{fmtDateHeure(h.at)}</b> – {h.compte_nom} : {h.ancien_statut ? `${STATUTS[h.ancien_statut]?.label} → ` : ''}
                  {STATUTS[h.nouveau_statut]?.label}
                  {h.commentaire && <span className="muted"> ({h.commentaire})</span>}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>
  );
}

export function ListeAnomalies({ peutModifier, statutInitial = 'ouvertes' }) {
  const [statut, setStatut] = useState(statutInitial);
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState(null);
  const url = `/api/anomalies?statut=${statut}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
  const { data, error, at } = useApi(url);
  const attente = useStatutsEnAttente();
  const rows = (data || []).map((a) => appliquerStatut(a, attente));
  return (
    <div>
      <div className="filters">
        <select className="input" value={statut} onChange={(e) => setStatut(e.target.value)}>
          <option value="ouvertes">En cours (à traiter + pris en compte)</option>
          <option value="a_traiter">À traiter</option>
          <option value="pris_en_compte">Pris en compte</option>
          <option value="traite">Traitées</option>
          <option value="rearmes">Réarmés par les agents</option>
          <option value="toutes">Toutes</option>
        </select>
        <input className="input" placeholder="Rechercher (matériel, agent…)" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <HorsLigneInfo at={at} />
      {error && <p className="error">{error}</p>}
      {data && !rows.length && <Empty>Aucune anomalie.</Empty>}
      {rows.map((a) => (
        <AnomalieCarte key={a.id} a={a} peutModifier={peutModifier} onOuvrir={() => setDetail(a.id)} />
      ))}
      {detail && <AnomalieDetail id={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

export function ListePeremptions({ peutAcquitter, filtre = 'alertes' }) {
  const { data, error, at } = useApi('/api/peremptions');
  const [f, setF] = useState(filtre);
  const attente = useStatutsEnAttente();
  const rows = (data || []).filter((p) => (f === 'alertes' ? p.niveau !== 'vert' : true));
  return (
    <div>
      <div className="filters">
        <select className="input" value={f} onChange={(e) => setF(e.target.value)}>
          <option value="alertes">Périmés et J-30</option>
          <option value="toutes">Toutes les dates suivies</option>
        </select>
      </div>
      <HorsLigneInfo at={at} />
      {error && <p className="error">{error}</p>}
      {data && !rows.length && <Empty>Aucun produit périmé ou à J-30.</Empty>}
      {rows.map((p) => {
        const vuAt = p.niveau === 'rouge' ? p.vu_rouge_at : p.vu_orange_at;
        const vuPar = p.niveau === 'rouge' ? p.vu_rouge_par : p.vu_orange_par;
        const vuLocal = attente.vus.has(`${p.id}:${p.niveau}`);
        return (
          <div key={p.id} className={`dlu-card dlu-${p.niveau}`}>
            <div className="ano-lib">{p.libelle}</div>
            <div className="small">
              {p.type === 'mise_en_service' ? `Mise en service le ${fmtDate(p.date_mise_en_service)} · échéance ` : 'Péremption '}
              <b>{fmtDate(p.date_peremption)}</b>
              {p.quantite ? ` · quantité ${p.quantite}` : ''} ·{' '}
              <b>{p.niveau === 'rouge' ? `PÉRIMÉ depuis ${-p.jours} j` : p.niveau === 'orange' ? `dans ${p.jours} j` : 'valide'}</b>
            </div>
            <div className="small muted">
              VSAV 082 · {fonctionLabel(p.fonction)} · {p.rubrique}
              {p.agent_nom && ` · date saisie par ${p.agent_nom} le ${fmtDate(p.saisi_at)}`}
            </div>
            {p.niveau !== 'vert' && (vuAt || vuLocal ? (
              <div className="small vu">✓ Pris en compte{vuPar ? ` par ${vuPar} le ${fmtDateHeure(vuAt)}` : ' (en attente d’envoi)'}</div>
            ) : peutAcquitter ? (
              <button className="btn btn-orange full" onClick={() => queue('peremption_vu', { peremption_id: p.id, niveau: p.niveau, at: new Date().toISOString() })} data-testid={`vu-${p.id}`}>
                👁 Marquer « Pris en compte »
              </button>
            ) : (
              <div className="small st-rouge">Pas encore pris en compte par la pharmacie</div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function MonCompte() {
  const nav = useNavigate();
  const session = getSession();
  const [a, setA] = useState('');
  const [n, setN] = useState('');
  const [msg, setMsg] = useState(null);
  return (
    <div className="card">
      <h3>Mon compte : {session?.compte?.nom}</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await apiSend('POST', '/api/me/code', { ancien: a, nouveau: n });
            setMsg('Code modifié ✓');
            setA('');
            setN('');
          } catch (er) {
            setMsg(er.message);
          }
        }}
      >
        <label>
          Code actuel
          <input className="input" type="password" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label>
          Nouveau code (4 à 8 chiffres)
          <input className="input" type="password" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} />
        </label>
        {msg && <p className="error">{msg}</p>}
        <button className="btn btn-primary">Changer mon code</button>
      </form>
      <hr />
      <button
        className="btn full"
        onClick={async () => {
          await setSession(null);
          nav('/');
        }}
      >
        Se déconnecter
      </button>
    </div>
  );
}

export function useAlertesBadge() {
  const { data } = useApi('/api/alertes');
  return data?.badge || 0;
}

// Sorties de l'armoire d'approche : simple information (la gestion du stock se fera dans une autre application)
export function ListeSorties() {
  const [jours, setJours] = useState(30);
  const d = new Date();
  d.setDate(d.getDate() - jours);
  const from = d.toISOString().slice(0, 10);
  const { data, error, at } = useApi(`/api/sorties?from=${from}`);
  const total = {};
  for (const r of data || []) total[r.libelle] = (total[r.libelle] || 0) + r.quantite_remise;
  return (
    <div>
      <div className="filters">
        <select className="input" value={jours} onChange={(e) => setJours(+e.target.value)}>
          <option value={7}>7 derniers jours</option>
          <option value={30}>30 derniers jours</option>
          <option value={90}>3 derniers mois</option>
          <option value={365}>12 derniers mois</option>
        </select>
      </div>
      <HorsLigneInfo at={at} />
      {error && <p className="error">{error}</p>}
      {data && !data.length && <Empty>Aucune sortie de l'armoire d'approche sur la période.</Empty>}
      {data?.length > 0 && (
        <div className="card">
          <h3>Total sorti sur la période</h3>
          {Object.entries(total)
            .sort((a, b) => b[1] - a[1])
            .map(([lib, n]) => (
              <div key={lib} className="row-item" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{lib}</span>
                <b className="st-rouge">−{n}</b>
              </div>
            ))}
        </div>
      )}
      {data?.map((r) => (
        <div key={r.id} className="sortie">
          <div>
            <b>{r.libelle}</b>
            <div className="small muted">
              {fmtDateHeure(r.signale_at)} · {fonctionLabel(r.fonction)} · {r.rubrique}
            </div>
          </div>
          <span className="sortie-q">−{r.quantite_remise}</span>
        </div>
      ))}
    </div>
  );
}
