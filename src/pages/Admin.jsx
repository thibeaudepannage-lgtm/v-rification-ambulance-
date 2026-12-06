import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useApi, apiSend, getSession } from '../lib/api.js';
import { syncNow, useSync } from '../lib/sync.js';
import { FONCTIONS, fmtDateHeure, telecharger } from '../lib/util.js';
import { Tabs } from '../components/ui.jsx';
import EditeurListes from './EditeurListes.jsx';

export default function Admin() {
  const admin = !!getSession()?.compte?.admin;
  const [tab, setTab] = useState(admin ? 'agents' : 'listes');
  // Fabrice (chef de centre) : listes, services (consultation) et QR codes ; Thibaud (admin) : tout
  const tabs = [
    ...(admin ? [{ id: 'agents', label: 'Agents' }] : []),
    { id: 'listes', label: 'Listes' },
    { id: 'services', label: 'Services' },
    { id: 'qr', label: 'QR codes' },
    ...(admin
      ? [
          { id: 'comptes', label: 'Codes' },
          { id: 'params', label: 'Paramètres' },
          { id: 'sauvegarde', label: 'Sauvegarde' },
          { id: 'journal', label: 'Journal' },
        ]
      : []),
  ];
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'agents' && admin && <GestionAgents />}
      {tab === 'services' && <GestionServices admin={admin} />}
      {tab === 'listes' && <EditeurListes />}
      {tab === 'qr' && <QrCodes />}
      {tab === 'comptes' && <Comptes />}
      {tab === 'params' && <Parametres />}
      {tab === 'sauvegarde' && <Sauvegarde />}
      {tab === 'journal' && <Journal />}
    </div>
  );
}

function GestionAgents() {
  const { data, reload, error } = useApi('/api/agents');
  const [nom, setNom] = useState('');
  const [prenom, setPrenom] = useState('');
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null);
  const act = async (fn) => {
    try {
      setMsg(null);
      await fn();
      await reload();
      syncNow();
    } catch (e) {
      setMsg(e.message);
    }
  };
  return (
    <div>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          act(async () => {
            await apiSend('POST', '/api/agents', { nom, prenom });
            setNom('');
            setPrenom('');
          });
        }}
      >
        <h3>Ajouter un agent</h3>
        <div className="row">
          <input className="input" placeholder="NOM" value={nom} onChange={(e) => setNom(e.target.value)} data-testid="agent-nom" />
          <input className="input" placeholder="Prénom" value={prenom} onChange={(e) => setPrenom(e.target.value)} data-testid="agent-prenom" />
          <button className="btn btn-primary" disabled={!nom || !prenom} data-testid="agent-add">
            Ajouter
          </button>
        </div>
        {msg && <p className="error">{msg}</p>}
      </form>
      {error && <p className="error">{error}</p>}
      <div className="card">
        <h3>Agents ({data?.length || 0})</h3>
        {data?.map((a) =>
          edit?.id === a.id ? (
            <div key={a.id} className="row">
              <input className="input" value={edit.nom} onChange={(e) => setEdit({ ...edit, nom: e.target.value })} />
              <input className="input" value={edit.prenom} onChange={(e) => setEdit({ ...edit, prenom: e.target.value })} />
              <button className="btn btn-primary" onClick={() => act(async () => (await apiSend('PATCH', `/api/agents/${a.id}`, { nom: edit.nom, prenom: edit.prenom }), setEdit(null)))}>
                OK
              </button>
            </div>
          ) : (
            <div key={a.id} className={`ed-item ${a.actif ? '' : 'inactif'}`}>
              <span>
                <b>{a.nom}</b> {a.prenom} {!a.actif && '(désactivé)'}
              </span>
              <span>
                <button className="link" onClick={() => setEdit({ id: a.id, nom: a.nom, prenom: a.prenom })}>
                  Modifier
                </button>{' '}
                <button className="link" onClick={() => act(() => apiSend('PATCH', `/api/agents/${a.id}`, { actif: !a.actif }))}>
                  {a.actif ? 'Désactiver' : 'Réactiver'}
                </button>
              </span>
            </div>
          )
        )}
        <p className="muted small">Un agent désactivé n'apparaît plus dans la liste de choix, mais ses vérifications restent dans l'historique.</p>
      </div>
    </div>
  );
}

function QrCodes() {
  const [imgs, setImgs] = useState({});
  const s = useSync();
  const base = window.location.origin;
  useEffect(() => {
    (async () => {
      const out = {};
      for (const f of FONCTIONS) out[f.id] = await QRCode.toDataURL(`${base}/v/${f.id}`, { width: 800, margin: 2, errorCorrectionLevel: 'M' });
      setImgs(out);
    })();
  }, [base]);

  const affiche = async (f) => {
    // Affiche imprimable : logo + titre + QR code, en PNG haute définition
    const c = document.createElement('canvas');
    c.width = 1240;
    c.height = 1754;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(0, 0, c.width, 260);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 96px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VSAV 082', c.width / 2, 130);
    ctx.font = '48px sans-serif';
    ctx.fillText(s.bootstrap?.settings?.centre || '', c.width / 2, 210);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 110px sans-serif';
    ctx.fillText(`QR CODE ${f.label}`, c.width / 2, 420);
    const qr = new Image();
    qr.src = imgs[f.id];
    await qr.decode();
    ctx.drawImage(qr, 220, 480, 800, 800);
    ctx.font = '44px sans-serif';
    ctx.fillStyle = '#444';
    ctx.fillText("Ouvrez l'application VSAV 082 → « Scanner le QR code »", c.width / 2, 1380);
    ctx.fillText('Fonctionne sans connexion Internet', c.width / 2, 1440);
    const logo = new Image();
    logo.src = '/logo.png';
    try {
      await logo.decode();
      ctx.drawImage(logo, c.width / 2 - 110, 1500, 220, 220);
    } catch {}
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `QR-VSAV082-${f.id}.png`;
    a.click();
  };

  return (
    <div>
      <p className="muted small">
        Ces 3 QR codes sont permanents : ils ne changent jamais, même si les listes de matériel sont modifiées. Ils pointent vers <code>{base}/v/…</code>. Gardez la même adresse web
        (domaine Vercel) pour qu'ils restent valables.
      </p>
      <button className="btn" onClick={() => window.print()}>
        🖨 Imprimer les 3 QR codes
      </button>
      <div className="qr-grid print-area">
        {FONCTIONS.map((f) => (
          <div key={f.id} className="qr-card">
            <div className="qr-title">VSAV 082</div>
            <div className="qr-f">QR CODE {f.label}</div>
            {imgs[f.id] && <img src={imgs[f.id]} alt={`QR ${f.label}`} />}
            <div className="small muted">{`${base}/v/${f.id}`}</div>
            <button className="btn no-print" onClick={() => affiche(f)}>
              ⬇ Télécharger (PNG A4)
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Comptes() {
  const { data, reload, error } = useApi('/api/comptes');
  const [codes, setCodes] = useState({});
  const [msg, setMsg] = useState(null);
  return (
    <div className="card">
      <h3>Codes des responsables</h3>
      <p className="muted small">Chaque responsable peut changer son code dans « Compte ». Ici, vous pouvez réinitialiser un code oublié.</p>
      {error && <p className="error">{error}</p>}
      {data?.map((c) => (
        <div key={c.id} className="row">
          <span style={{ minWidth: 150 }}>
            <b>{c.nom}</b> <span className="small muted">{c.role === 'chef' ? 'Chef de centre' : `Service ${c.service_id || ''}`}</span>
          </span>
          <input className="input" placeholder="Nouveau code" inputMode="numeric" value={codes[c.id] || ''} onChange={(e) => setCodes({ ...codes, [c.id]: e.target.value.replace(/\D/g, '') })} />
          <button
            className="btn"
            disabled={(codes[c.id] || '').length < 4}
            onClick={async () => {
              try {
                await apiSend('POST', `/api/comptes/${c.id}/code`, { code: codes[c.id] });
                setMsg(`Code de ${c.nom} modifié ✓`);
                setCodes({ ...codes, [c.id]: '' });
                reload();
              } catch (e) {
                setMsg(e.message);
              }
            }}
          >
            Définir
          </button>
        </div>
      ))}
      {msg && <p className="error">{msg}</p>}
    </div>
  );
}

function Parametres() {
  const s = useSync();
  const st = s.bootstrap?.settings || {};
  const [centre, setCentre] = useState(st.centre || '');
  const [jours, setJours] = useState(st.alerte_jours_sans_verif ?? 7);
  const [quiz, setQuiz] = useState(!!st.module_questions);
  const [msg, setMsg] = useState(null);
  return (
    <div className="card">
      <h3>Paramètres</h3>
      <label>
        Nom du centre
        <input className="input" value={centre} onChange={(e) => setCentre(e.target.value)} />
      </label>
      <label>
        Alerte si une fonction n'est pas vérifiée depuis (jours)
        <input className="input" type="number" min="1" value={jours} onChange={(e) => setJours(+e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={quiz} onChange={(e) => setQuiz(e.target.checked)} /> Module « Questions pompier » (à activer quand les questions auront été créées à partir des documents officiels)
      </label>
      <button
        className="btn btn-primary"
        onClick={async () => {
          try {
            await apiSend('PATCH', '/api/settings', { centre, alerte_jours_sans_verif: jours, module_questions: quiz });
            await syncNow();
            setMsg('Enregistré ✓');
          } catch (e) {
            setMsg(e.message);
          }
        }}
      >
        Enregistrer
      </button>
      {msg && <p className="error">{msg}</p>}
    </div>
  );
}

function Sauvegarde() {
  const [msg, setMsg] = useState(null);
  const csv = (rows, cols) => [cols.join(';'), ...rows.map((r) => cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n');
  return (
    <div className="card">
      <h3>Sauvegarde des données</h3>
      <p className="muted small">
        La base Neon est sauvegardée automatiquement (restauration possible dans la console Neon). Vous pouvez en plus télécharger une copie complète.
      </p>
      <button
        className="btn"
        onClick={async () => {
          try {
            const d = await apiSend('GET', '/api/export');
            telecharger(`vsav082-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d, null, 1));
          } catch (e) {
            setMsg(e.message);
          }
        }}
      >
        ⬇ Sauvegarde complète (JSON)
      </button>{' '}
      <button
        className="btn"
        onClick={async () => {
          try {
            const d = await apiSend('GET', '/api/export');
            const rows = d.verifications.map((v) => ({ ...v, date: fmtDateHeure(v.fin) }));
            telecharger('vsav082-verifications.csv', '﻿' + csv(rows, ['date', 'agent_nom', 'fonction', 'resultat', 'nb_conformes', 'nb_manquants', 'nb_defectueux', 'observations']), 'text/csv');
            const an = d.anomalies.map((a) => ({ ...a, date: fmtDateHeure(a.signale_at) }));
            telecharger('vsav082-anomalies.csv', '﻿' + csv(an, ['date', 'libelle', 'fonction', 'rubrique', 'type', 'agent_nom', 'statut', 'statut_par', 'commentaire']), 'text/csv');
          } catch (e) {
            setMsg(e.message);
          }
        }}
      >
        ⬇ Export Excel (CSV)
      </button>
      {msg && <p className="error">{msg}</p>}
    </div>
  );
}

function Journal() {
  const { data, error } = useApi('/api/journal');
  return (
    <div className="card">
      <h3>Journal des modifications</h3>
      {error && <p className="error">{error}</p>}
      {data?.map((j) => (
        <div key={j.id} className="row-item small">
          <b>{fmtDateHeure(j.at)}</b> – {j.compte_nom || 'système'} – {j.action.replace(/_/g, ' ')}
          {j.details && <div className="muted">{JSON.stringify(j.details).slice(0, 200)}</div>}
        </div>
      ))}
    </div>
  );
}

function GestionServices({ admin }) {
  const sync = useSync();
  const { data, reload, error } = useApi('/api/services');
  const [nomService, setNomService] = useState('');
  const [nouveau, setNouveau] = useState({ nom: '', service_id: '', code: '' });
  const [msg, setMsg] = useState(null);
  const [ok, setOk] = useState(null);
  const act = async (fn, texte) => {
    try {
      setMsg(null);
      await fn();
      await reload();
      syncNow();
      if (texte) {
        setOk(texte);
        setTimeout(() => setOk(null), 4000);
      }
    } catch (e) {
      setMsg(e.message);
    }
  };
  if (error) return <p className="error">{error}</p>;
  if (!data) return null;
  const actifs = data.filter((sv) => sv.actif);
  // Agents proposés : ceux qui ne sont pas déjà membres d'un service
  const dejaMembres = new Set(data.flatMap((sv) => sv.membres.filter((m) => m.actif).map((m) => m.nom.toLowerCase())));
  const recherche = nouveau.nom.trim().toLowerCase();
  const agentsProposes = (sync.bootstrap?.agents || [])
    .map((a) => ({ id: a.id, nom: `${a.prenom} ${a.nom}` }))
    .filter((a) => !dejaMembres.has(a.nom.toLowerCase()))
    .filter((a) => !recherche || a.nom.toLowerCase() === recherche || a.nom.toLowerCase().includes(recherche));
  const agentsAffiches = agentsProposes.some((a) => a.nom.toLowerCase() === recherche)
    ? (sync.bootstrap?.agents || []).map((a) => ({ id: a.id, nom: `${a.prenom} ${a.nom}` })).filter((a) => !dejaMembres.has(a.nom.toLowerCase()))
    : agentsProposes;
  return (
    <div>
      <p className="muted small">
        Chaque matériel est rattaché à un service (Administration → Listes). Quand un agent signale un problème, seuls les membres de ce service sont prévenus. Les chefs de centre voient tout.
      </p>
      {ok && <div className="toast-ok">{ok}</div>}
      {msg && <p className="error">⚠ {msg}</p>}
      {data.map((sv) => (
        <div key={sv.id} className={`card ${sv.actif ? '' : 'inactif-q'}`}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>
              {sv.nom} {!sv.actif && <span className="small muted">(désactivé)</span>}
            </h3>
            <span className="small muted">{sv.ouvertes} signalement(s) en cours</span>
          </div>
          {!sv.membres.length && <p className="small muted">Aucun membre pour l’instant : personne n’est prévenu pour ce service.</p>}
          {sv.membres.map((m) => (
            <div key={m.id} className={`membre ${m.actif ? '' : 'inactif'}`}>
              <span>
                <b>{m.nom}</b>{' '}
                <span className="small muted">
                  {m.actif ? '' : '(désactivé) '}
                  {m.telephones > 0 ? `· 🔔 notifications actives (${m.telephones})` : '· notifications non activées'}
                </span>
              </span>
              {admin && (
                <span className="row">
                  <select
                    className="input"
                    style={{ minWidth: 0, width: 'auto' }}
                    value={m.service_id}
                    onChange={(e) => act(() => apiSend('PATCH', `/api/comptes/${m.id}`, { service_id: e.target.value }), `${m.nom} déplacé ✓`)}
                    aria-label={`Service de ${m.nom}`}
                  >
                    {actifs.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nom}
                      </option>
                    ))}
                  </select>
                  <button className="link" onClick={() => act(() => apiSend('PATCH', `/api/comptes/${m.id}`, { actif: !m.actif }), m.actif ? `${m.nom} désactivé ✓` : `${m.nom} réactivé ✓`)}>
                    {m.actif ? 'Retirer' : 'Réactiver'}
                  </button>
                </span>
              )}
            </div>
          ))}
          {admin && (
            <div className="row" style={{ marginTop: 8 }}>
              {sv.actif ? (
                <button className="link" onClick={() => act(() => apiSend('PATCH', `/api/services/${sv.id}`, { actif: false }), `Service ${sv.nom} désactivé ✓`)}>
                  Désactiver ce service
                </button>
              ) : (
                <button className="link" onClick={() => act(() => apiSend('PATCH', `/api/services/${sv.id}`, { actif: true }), `Service ${sv.nom} réactivé ✓`)}>
                  Réactiver ce service
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {admin && (
        <>
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                await apiSend('POST', '/api/comptes', { ...nouveau, service_id: nouveau.service_id || actifs[0]?.id });
                setNouveau({ nom: '', service_id: nouveau.service_id, code: '' });
              }, `${nouveau.nom} ajouté ✓`);
            }}
          >
            <h3>Ajouter une personne dans un service</h3>
            <p className="small muted">Touchez un agent, ou tapez un nom s’il n’est pas dans la liste.</p>
            {agentsAffiches.length > 0 && (
              <div className="agent-chips">
                {agentsAffiches.slice(0, 40).map((a) => (
                  <button
                    type="button"
                    key={a.id}
                    className={`chip ${nouveau.nom === a.nom ? 'on' : ''}`}
                    onClick={() => setNouveau({ ...nouveau, nom: a.nom })}
                    data-testid={`chip-${a.id}`}
                  >
                    {a.nom}
                  </button>
                ))}
              </div>
            )}
            <div className="row">
              <input className="input" placeholder="Rechercher un agent ou taper un nom" value={nouveau.nom} onChange={(e) => setNouveau({ ...nouveau, nom: e.target.value })} data-testid="membre-nom" />
              <select className="input" value={nouveau.service_id || actifs[0]?.id || ''} onChange={(e) => setNouveau({ ...nouveau, service_id: e.target.value })} data-testid="membre-service">
                {actifs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nom}
                  </option>
                ))}
              </select>
              <input className="input" placeholder="Code (4 à 8 chiffres)" inputMode="numeric" value={nouveau.code} onChange={(e) => setNouveau({ ...nouveau, code: e.target.value.replace(/\D/g, '') })} data-testid="membre-code" />
              <button className="btn btn-primary" disabled={!nouveau.nom || nouveau.code.length < 4} data-testid="membre-add">
                Ajouter
              </button>
            </div>
            <p className="small muted">Donnez-lui son code. Il se connecte par « Services » sur l’accueil, puis active les notifications sur son téléphone.</p>
          </form>
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                await apiSend('POST', '/api/services', { nom: nomService });
                setNomService('');
              }, `Service ${nomService} créé ✓`);
            }}
          >
            <h3>Créer un service</h3>
            <div className="row">
              <input className="input" placeholder="Nom du service (ex. Habillement)" value={nomService} onChange={(e) => setNomService(e.target.value)} />
              <button className="btn" disabled={!nomService.trim()}>
                Créer
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
