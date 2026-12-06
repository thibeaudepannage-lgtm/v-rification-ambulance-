// Modification des listes de matériel (chefs de centre + services). Le service d'un matériel : chefs uniquement.
// Les QR codes ne changent jamais : ils ouvrent la fonction, pas une liste figée.
import { useState } from 'react';
import { useApi, apiSend, getSession } from '../lib/api.js';
import { syncNow, useSync } from '../lib/sync.js';
import { FONCTIONS, grouper } from '../lib/util.js';
import { Empty } from '../components/ui.jsx';

export default function EditeurListes() {
  const [fonction, setFonction] = useState('conducteur');
  const sync = useSync();
  const services = sync.bootstrap?.services || [];
  const estChef = getSession()?.compte?.role === 'chef';
  const nomSvc = (id) => services.find((x) => x.id === id)?.nom || '';
  const [voirInactifs, setVoirInactifs] = useState(false);
  const { data, error, reload, at } = useApi('/api/items');
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);
  const [ok, setOk] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async (fn, texteOk) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      await reload();
      syncNow();
      setEdit(null);
      setOk(texteOk || 'Enregistré ✓');
      setTimeout(() => setOk(null), 4000);
    } catch (e) {
      setMsg(e.message || 'Erreur inconnue');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="error">{error}</p>;
  if (!data) return null;
  const items = data.filter((i) => voirInactifs || i.actif);
  const feuilles = grouper(items, fonction);
  return (
    <div>
      {at && <div className="info-offline">Hors connexion : modification des listes impossible (lecture seule).</div>}
      <div className="filters">
        <select className="input" value={fonction} onChange={(e) => setFonction(e.target.value)}>
          {FONCTIONS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={voirInactifs} onChange={(e) => setVoirInactifs(e.target.checked)} /> Voir le matériel retiré
        </label>
      </div>
      <p className="muted small">Touchez un matériel pour le modifier. Un matériel retiré n'est jamais effacé : il reste dans l'historique.</p>
      {ok && <div className="toast-ok">{ok}</div>}
      {feuilles.map((fe) => (
        <div key={fe.feuille} className="card">
          <h3>Feuille {fe.feuille}</h3>
          {fe.rubriques.map((r) => (
            <div key={r.rubrique} className="ed-rub">
              <h4>{r.rubrique}</h4>
              {r.items.map((it) =>
                edit === it.id ? (
                  <ItemForm key={it.id} init={it} busy={busy} msg={msg} services={estChef ? services : null} onCancel={() => (setEdit(null), setMsg(null))} onSave={(v) => save(() => apiSend('PATCH', `/api/items/${it.id}`, v), v.actif === false && it.actif ? `« ${it.libelle} » retiré de la liste ✓` : 'Enregistré ✓')} />
                ) : (
                  <div key={it.id} className={`ed-item ${it.actif ? '' : 'inactif'}`} onClick={() => setEdit(it.id)}>
                    <span>{it.libelle}</span>
                    <span className="small muted">
                      {it.quantite != null ? `×${it.quantite}` : ''} {it.dlu ? '· DLU' : ''} {it.fonctionnement ? '· Fonct.' : ''} {it.mise_en_service_mois ? `· ${it.mise_en_service_mois} mois` : ''}{' '}
                      {!it.actif && '· RETIRÉ'}
                      <span className={`pill pill-svc svc-${it.service_id}`}>{nomSvc(it.service_id)}</span>
                    </span>
                  </div>
                )
              )}
              {edit === `new:${r.rubrique}` ? (
                <ItemForm
                  init={{ libelle: '', quantite: 1, dlu: false, fonctionnement: false, mise_en_service_mois: null, actif: true, service_id: r.items[0]?.service_id || 'pharmacie' }}
                  busy={busy}
                  msg={msg}
                  services={estChef ? services : null}
                  onCancel={() => (setEdit(null), setMsg(null))}
                  onSave={(v) => save(() => apiSend('POST', '/api/items', { ...v, fonction, feuille: fe.feuille, rubrique: r.rubrique, groupe: r.groupe }), 'Matériel ajouté ✓')}
                />
              ) : (
                <button className="link" onClick={() => setEdit(`new:${r.rubrique}`)}>
                  + Ajouter un matériel dans « {r.rubrique} »
                </button>
              )}
            </div>
          ))}
          {edit === `newrub:${fe.feuille}` ? (
            <NouvelleRubrique busy={busy} msg={msg} onCancel={() => (setEdit(null), setMsg(null))} onSave={(v) => save(() => apiSend('POST', '/api/items', { ...v, fonction, feuille: fe.feuille }), 'Rubrique ajoutée ✓')} />
          ) : (
            <button className="btn" onClick={() => setEdit(`newrub:${fe.feuille}`)}>
              + Nouvelle rubrique (feuille {fe.feuille})
            </button>
          )}
        </div>
      ))}
      {!feuilles.length && <Empty>Aucun matériel.</Empty>}
    </div>
  );
}

function ItemForm({ init, onSave, onCancel, busy, msg, services }) {
  const [v, setV] = useState({ ...init });
  return (
    <div className="ed-form">
      <label>
        Désignation
        <input className="input" value={v.libelle} onChange={(e) => setV({ ...v, libelle: e.target.value })} />
      </label>
      <label>
        Quantité attendue (vide = case à cocher sans quantité)
        <input className="input" type="number" min="0" value={v.quantite ?? ''} onChange={(e) => setV({ ...v, quantite: e.target.value === '' ? null : +e.target.value })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={v.dlu} onChange={(e) => setV({ ...v, dlu: e.target.checked })} /> Soumis à DLU (date de péremption) *
      </label>
      <label className="check">
        <input type="checkbox" checked={v.fonctionnement} onChange={(e) => setV({ ...v, fonctionnement: e.target.checked })} /> Vérifier le fonctionnement **
      </label>
      <label>
        Durée max après mise en service, en mois (ex. OPTC = 3, sinon vide)
        <input className="input" type="number" min="1" value={v.mise_en_service_mois ?? ''} onChange={(e) => setV({ ...v, mise_en_service_mois: e.target.value === '' ? null : +e.target.value })} />
      </label>
      {services && (
        <label>
          Service prévenu en cas de problème
          <select className="input" value={v.service_id || 'pharmacie'} onChange={(e) => setV({ ...v, service_id: e.target.value })} data-testid="item-service">
            {services.map((sv) => (
              <option key={sv.id} value={sv.id}>
                {sv.nom}
              </option>
            ))}
          </select>
        </label>
      )}
      {'id' in init && (
        <label className="check">
          <input type="checkbox" checked={v.actif} onChange={(e) => setV({ ...v, actif: e.target.checked })} /> Matériel présent dans la liste (décocher pour le retirer)
        </label>
      )}
      <div className="row">
        <button className="btn" onClick={onCancel}>
          Annuler
        </button>
        {msg && <p className="error">⚠ {msg}</p>}
        <button className="btn btn-primary" disabled={!v.libelle?.trim() || busy} onClick={() => onSave({ libelle: v.libelle, quantite: v.quantite, dlu: v.dlu, fonctionnement: v.fonctionnement, mise_en_service_mois: v.mise_en_service_mois, actif: v.actif, ...(services ? { service_id: v.service_id } : {}) })}>
          Enregistrer
        </button>
      </div>
    </div>
  );
}

function NouvelleRubrique({ onSave, onCancel, busy, msg }) {
  const [rubrique, setRubrique] = useState('');
  const [libelle, setLibelle] = useState('');
  const [quantite, setQuantite] = useState(1);
  return (
    <div className="ed-form">
      <label>
        Nom de la rubrique
        <input className="input" value={rubrique} onChange={(e) => setRubrique(e.target.value.toUpperCase())} />
      </label>
      <label>
        Premier matériel
        <input className="input" value={libelle} onChange={(e) => setLibelle(e.target.value)} />
      </label>
      <label>
        Quantité
        <input className="input" type="number" value={quantite} onChange={(e) => setQuantite(+e.target.value)} />
      </label>
      <div className="row">
        <button className="btn" onClick={onCancel}>
          Annuler
        </button>
        {msg && <p className="error">⚠ {msg}</p>}
        <button className="btn btn-primary" disabled={!rubrique || !libelle || busy} onClick={() => onSave({ rubrique, libelle, quantite })}>
          Créer
        </button>
      </div>
    </div>
  );
}
