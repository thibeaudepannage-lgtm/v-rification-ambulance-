import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSync, queue, peremptionsLocales, anomaliesOuvertesLocales } from '../lib/sync.js';
import { kvGet, kvSet, draftGet, draftSet, draftDel, deviceId } from '../lib/localdb.js';
import { FONCTIONS, grouper, niveauPeremption, fmtDate, todayISO, TYPE_ANOMALIE, STATUTS } from '../lib/util.js';
import { TopBar, Empty } from '../components/ui.jsx';
import Quiz from '../components/Quiz.jsx';

export default function Verification() {
  const { fonction } = useParams();
  const f = FONCTIONS.find((x) => x.id === fonction);
  const s = useSync();
  const nav = useNavigate();
  const [agent, setAgent] = useState(undefined);
  const [choixAgent, setChoixAgent] = useState(false);

  useEffect(() => {
    kvGet('agent').then((a) => setAgent(a || null));
  }, []);

  if (!f) return <Empty>QR code inconnu.</Empty>;
  if (!s.bootstrap)
    return (
      <div className="page">
        <TopBar titre={f.label} />
        <div className="card">
          <h3>Première ouverture</h3>
          <p>L'application doit être ouverte une première fois <b>avec Internet</b> pour télécharger les listes de matériel. Ensuite, elle fonctionne sans réseau.</p>
          {s.serverError && <p className="error">Le serveur ne répond pas correctement : l'installation n'est peut-être pas terminée (base de données). Prévenez l'administrateur.</p>}
        </div>
      </div>
    );
  if (agent === undefined) return null;
  if (!agent || choixAgent)
    return (
      <ChoixAgent
        agents={s.bootstrap.agents}
        titre={f.label}
        onChoix={async (a) => {
          await kvSet('agent', a);
          setAgent(a);
          setChoixAgent(false);
        }}
      />
    );
  return <Fiche key={fonction} f={f} s={s} agent={agent} onChangerAgent={() => setChoixAgent(true)} nav={nav} />;
}

function ChoixAgent({ agents, titre, onChoix }) {
  const [q, setQ] = useState('');
  const list = agents.filter((a) => `${a.nom} ${a.prenom}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page">
      <TopBar titre={titre} />
      <div className="card">
        <h2>Qui êtes-vous ?</h2>
        <p className="muted">Touchez votre nom. Le téléphone s'en souviendra.</p>
        {agents.length > 8 && <input className="input" placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />}
        {!agents.length && <Empty>Aucun agent enregistré. L'administrateur doit ajouter les agents (espace Chef de centre → Administration).</Empty>}
        <div className="agent-list">
          {list.map((a) => (
            <button key={a.id} className="agent-btn" onClick={() => onChoix(a)}>
              <b>{a.nom}</b> {a.prenom}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function nouveauDraft(fonction) {
  return { id: crypto.randomUUID(), fonction, debut: new Date().toISOString(), etats: {}, observations: '', feuille: 1 };
}

function Fiche({ f, s, agent, onChangerAgent, nav }) {
  const items = useMemo(() => s.bootstrap.items.filter((i) => i.fonction === f.id), [s.bootstrap, f.id]);
  const feuilles = useMemo(() => grouper(items, f.id), [items, f.id]);
  const [draft, setDraft] = useState(null);
  const [etape, setEtape] = useState('liste'); // liste | recap | fini
  const [fini, setFini] = useState(null);
  const saveTimer = useRef();

  useEffect(() => {
    draftGet(f.id).then((d) => setDraft(d || nouveauDraft(f.id)));
  }, [f.id]);

  const update = (fn) =>
    setDraft((d) => {
      const nd = fn(d);
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => draftSet(f.id, nd), 150);
      return nd;
    });

  const peremptions = peremptionsLocales(s);
  const anomalies = anomaliesOuvertesLocales(s);

  if (!draft) return null;
  const total = items.length;
  const faits = items.filter((i) => draft.etats[i.id]?.etat).length;
  const restants = items.filter((i) => !draft.etats[i.id]?.etat);

  if (etape === 'fini')
    return (
      <div className="page">
        <TopBar titre={f.label} />
        <div className="card center">
          <div className="big-ok">✓</div>
          <h2>Vérification enregistrée</h2>
          <p>
            {!fini.signalees && !fini.rearmes && 'Tout est conforme. Merci !'}
            {fini.rearmes > 0 && `${fini.rearmes} matériel(s) réarmé(s) avec l'armoire d'approche. `}
            {fini.signalees > 0 && `${fini.signalees} anomalie(s) signalée(s) à la pharmacie et aux chefs de centre.`}
          </p>
          <p className="muted">
            {s.online && s.pending === 0
              ? 'Envoyée au serveur.'
              : "Enregistrée sur ce téléphone. Elle sera envoyée automatiquement dès que le réseau revient – rien ne sera perdu."}
          </p>
          {!(s.bootstrap.questions || []).length && (
            <button className="btn btn-primary" onClick={() => nav('/')}>
              Retour à l'accueil
            </button>
          )}
        </div>
        {(s.bootstrap.questions || []).length > 0 && (
          <Quiz questions={s.bootstrap.questions} fonction={f.id} agent={agent} verificationId={fini.id} onFini={() => nav('/')} />
        )}
      </div>
    );

  if (etape === 'recap')
    return (
      <Recap
        f={f}
        items={items}
        draft={draft}
        agent={agent}
        peremptions={peremptions}
        onObs={(v) => update((d) => ({ ...d, observations: v }))}
        onRetour={() => setEtape('liste')}
        onValider={async () => {
          const lignes = items.map((i) => {
            const e = draft.etats[i.id];
            return {
              item_id: i.id,
              rubrique: i.rubrique,
              libelle: i.libelle,
              quantite_attendue: i.quantite,
              quantite_presente: e.etat === 'conforme' ? i.quantite : e.qte ?? null,
              etat: e.etat,
              sous_type: e.etat === 'defectueux' ? e.sous_type || 'defectueux' : null,
              commentaire: e.commentaire || null,
              anomalie_id: e.etat !== 'conforme' ? crypto.randomUUID() : null,
              complete: e.etat !== 'conforme' ? e.complete !== false : null,
              remis: e.etat === 'conforme' ? 0 : quantiteRemise(i, e),
            };
          });
          const payload = {
            fonction: f.id,
            agent_id: agent.id,
            agent_nom: `${agent.nom} ${agent.prenom}`,
            debut: draft.debut,
            fin: new Date().toISOString(),
            observations: draft.observations || null,
            device_id: await deviceId(),
            lignes,
          };
          clearTimeout(saveTimer.current); // évite qu'une sauvegarde tardive ne recrée le brouillon
          await queue('verification', payload, draft.id);
          await draftDel(f.id);
          setFini({
            id: draft.id,
            signalees: lignes.filter((l) => l.etat !== 'conforme' && !l.complete).length,
            rearmes: lignes.filter((l) => l.etat !== 'conforme' && l.complete).length,
          });
          setEtape('fini');
          window.scrollTo(0, 0);
        }}
      />
    );

  const feuille = feuilles.find((x) => x.feuille === draft.feuille) || feuilles[0];
  const compte = (fe) => {
    const its = fe.rubriques.flatMap((r) => r.items);
    return `${its.filter((i) => draft.etats[i.id]?.etat).length}/${its.length}`;
  };

  return (
    <div className="page fiche">
      <TopBar titre={f.label} />
      <div className="fiche-head">
        <div>
          <span className="muted">Agent :</span> <b>{agent.nom} {agent.prenom}</b>{' '}
          <button className="link" onClick={onChangerAgent}>
            changer
          </button>
        </div>
        <div className="progress">
          <div style={{ width: `${(faits / total) * 100}%` }} />
        </div>
        <div className="muted small">
          {faits} / {total} éléments vérifiés
        </div>
        <div className="seg">
          {feuilles.map((fe) => (
            <button
              key={fe.feuille}
              className={fe.feuille === feuille.feuille ? 'on' : ''}
              onClick={() => {
                update((d) => ({ ...d, feuille: fe.feuille }));
                window.scrollTo(0, 0);
              }}
            >
              Feuille {fe.feuille} <small>({compte(fe)})</small>
            </button>
          ))}
        </div>
      </div>

      {feuille.rubriques.map((r, idx) => (
        <section className="rubrique" key={r.rubrique}>
          {(idx === 0 || feuille.rubriques[idx - 1].groupe !== r.groupe) && r.groupe && <div className="groupe">{r.groupe}</div>}
          <h3>{r.rubrique}</h3>
          {r.items.map((it) => (
            <Ligne
              key={it.id}
              it={it}
              e={draft.etats[it.id] || {}}
              set={(patch) => update((d) => ({ ...d, etats: { ...d.etats, [it.id]: { ...(d.etats[it.id] || {}), ...patch } } }))}
              clear={() => update((d) => {
                const etats = { ...d.etats };
                delete etats[it.id];
                return { ...d, etats };
              })}
              perems={peremptions.filter((p) => p.item_id === it.id)}
              anomalies={anomalies.filter((a) => a.item_id === it.id)}
              agent={agent}
              verifId={draft.id}
            />
          ))}
        </section>
      ))}

      <div className="bottom-bar">
        {restants.length ? (
          <button
            className="btn btn-big"
            onClick={() => {
              const first = restants[0];
              if (first.feuille !== draft.feuille) update((d) => ({ ...d, feuille: first.feuille }));
              setTimeout(() => document.getElementById(`it-${first.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
            }}
          >
            Encore {restants.length} élément{restants.length > 1 ? 's' : ''} à vérifier ↓
          </button>
        ) : (
          <button className="btn btn-primary btn-big" onClick={() => (setEtape('recap'), window.scrollTo(0, 0))} data-testid="recap">
            Voir le récapitulatif
          </button>
        )}
      </div>
    </div>
  );
}

function Ligne({ it, e, set, clear, perems, anomalies, agent, verifId }) {
  const etat = e.etat;
  const [ajoutDate, setAjoutDate] = useState(false);
  const toggleConforme = () => (etat === 'conforme' ? clear() : set({ etat: 'conforme', qte: undefined, sous_type: undefined }));
  return (
    <div className={`ligne etat-${etat || 'vide'}`} id={`it-${it.id}`}>
      <div className="ligne-main">
        <button className="ligne-check" onClick={toggleConforme} aria-label={`${it.libelle} conforme`} data-testid={`ok-${it.id}`}>
          <span className="box">{etat === 'conforme' ? '✓' : etat === 'manquant' ? '✗' : etat === 'defectueux' ? '!' : ''}</span>
          <span className="ligne-txt">
            <span className="lib">{it.libelle}</span>
            <span className="tags">
              {it.quantite != null && <span className="qte">Qté : {it.quantite}</span>}
              {it.fonctionnement && <span className="tag tag-fct">Vérifier le fonctionnement</span>}
              {it.dlu && <span className="tag tag-dlu">DLU</span>}
              {it.mise_en_service_mois && <span className="tag tag-dlu">{it.mise_en_service_mois} mois max</span>}
            </span>
          </span>
        </button>
        <div className="ligne-actions">
          <button className={`mini ${etat === 'manquant' ? 'on-m' : ''}`} onClick={() => (etat === 'manquant' ? clear() : set({ etat: 'manquant', qte: it.quantite ? it.quantite - 1 : 0, complete: true, remis: 0 }))} data-testid={`manq-${it.id}`}>
            Manquant
          </button>
          <button className={`mini ${etat === 'defectueux' ? 'on-d' : ''}`} onClick={() => (etat === 'defectueux' ? clear() : set({ etat: 'defectueux', sous_type: 'defectueux', qte: undefined, complete: true, remis: 0 }))} data-testid={`def-${it.id}`}>
            Défectueux
          </button>
        </div>
      </div>

      {anomalies.length > 0 && (
        <div className="deja">
          ⚠ Déjà signalé : {anomalies.map((a) => `${TYPE_ANOMALIE[a.type]} le ${fmtDate(a.signale_at)} (${STATUTS[a.statut]?.label})`).join(' · ')}
        </div>
      )}

      {(etat === 'manquant' || etat === 'defectueux') && (
        <div className="ligne-detail">
          {etat === 'defectueux' && (
            <div className="seg small">
              <button className={e.sous_type !== 'casse' ? 'on' : ''} onClick={() => set({ sous_type: 'defectueux' })}>
                Défectueux
              </button>
              <button className={e.sous_type === 'casse' ? 'on' : ''} onClick={() => set({ sous_type: 'casse' })}>
                Cassé
              </button>
            </div>
          )}
          {etat === 'manquant' && it.quantite != null && (
            <div className="qte-row">
              <span>Il y en avait :</span>
              <button className="step" onClick={() => set({ qte: Math.max(0, (e.qte ?? 0) - 1) })}>
                −
              </button>
              <b>{e.qte ?? 0}</b>
              <button className="step" onClick={() => set({ qte: Math.min(it.quantite - 1, (e.qte ?? 0) + 1), remis: Math.max(0, Math.min(e.remis || 0, it.quantite - 2 - (e.qte ?? 0))) })}>
                +
              </button>
              <span className="muted">/ {it.quantite}</span>
            </div>
          )}
          <Rearmement it={it} e={e} set={set} />
          <input className="input" placeholder="Commentaire (facultatif)" value={e.commentaire || ''} onChange={(ev) => set({ commentaire: ev.target.value })} />
        </div>
      )}

      {(it.dlu || it.mise_en_service_mois) && (
        <div className="dlu">
          {perems.map((p) => {
            const n = niveauPeremption(p.date_peremption);
            return (
              <div key={p.id} className={`dlu-chip dlu-${n.niveau}`}>
                <span>
                  {it.mise_en_service_mois ? `Mis en service le ${fmtDate(p.date_mise_en_service)} → ` : ''}
                  <b>{fmtDate(p.date_peremption)}</b>
                  {p.quantite ? ` ×${p.quantite}` : ''} · {n.label}
                  {p.enAttente ? ' · en attente d’envoi' : ''}
                </span>
                <button
                  className="link"
                  onClick={async () => {
                    if (!confirm('Ce produit a été remplacé : retirer cette date ?')) return;
                    await queue('peremption_retire', { peremption_id: p.id, agent_nom: `${agent.nom} ${agent.prenom}`, at: new Date().toISOString() });
                  }}
                >
                  Remplacé
                </button>
              </div>
            );
          })}
          {ajoutDate ? (
            <DateForm it={it} onCancel={() => setAjoutDate(false)} onSave={async (v) => {
              await queue('peremption_add', {
                id: crypto.randomUUID(),
                item_id: it.id,
                ...v,
                agent_id: agent.id,
                agent_nom: `${agent.nom} ${agent.prenom}`,
                saisi_at: new Date().toISOString(),
                verification_id: verifId,
              });
              setAjoutDate(false);
            }} />
          ) : (
            <button className="link add-date" onClick={() => setAjoutDate(true)} data-testid={`date-${it.id}`}>
              + {it.mise_en_service_mois ? 'Date de mise en service' : 'Ajouter une date de péremption'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function DateForm({ it, onSave, onCancel }) {
  const mes = !!it.mise_en_service_mois;
  const [date, setDate] = useState(mes ? todayISO() : '');
  const [qte, setQte] = useState('');
  return (
    <div className="date-form">
      <label>
        {mes ? 'Mise en service le' : 'Périme le'}
        <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} data-testid="date-input" />
      </label>
      {!mes && (
        <label>
          Quantité concernée
          <input type="number" min="1" className="input" placeholder={it.quantite ? `ex. ${it.quantite}` : ''} value={qte} onChange={(e) => setQte(e.target.value)} />
        </label>
      )}
      <div className="row">
        <button className="btn" onClick={onCancel}>
          Annuler
        </button>
        <button
          className="btn btn-primary"
          disabled={!date}
          onClick={() => onSave(mes ? { date_mise_en_service: date } : { date_peremption: date, quantite: qte ? +qte : null })}
          data-testid="date-save"
        >
          Enregistrer
        </button>
      </div>
    </div>
  );
}

function Recap({ f, items, draft, agent, peremptions, onObs, onRetour, onValider }) {
  const [envoi, setEnvoi] = useState(false);
  const anomalies = items.filter((i) => ['manquant', 'defectueux'].includes(draft.etats[i.id]?.etat));
  const conformes = items.length - anomalies.length;
  const ids = new Set(items.map((i) => i.id));
  const alertesDlu = peremptions.filter((p) => ids.has(p.item_id)).map((p) => ({ ...p, n: niveauPeremption(p.date_peremption), it: items.find((i) => i.id === p.item_id) })).filter((p) => p.n.niveau !== 'vert');
  return (
    <div className="page">
      <TopBar titre="Récapitulatif" droite={<button className="link light" onClick={onRetour}>Modifier</button>} />
      <div className="card">
        <h2>{f.label}</h2>
        <p>
          Agent : <b>{agent.nom} {agent.prenom}</b>
          <br />
          {new Date().toLocaleDateString('fr-FR')} à {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        </p>
        <div className="recap-stats">
          <div className="st st-vert">
            <b>{conformes}</b> conformes
          </div>
          <div className={`st ${anomalies.length ? 'st-rouge' : ''}`}>
            <b>{anomalies.length}</b> anomalies
          </div>
        </div>
      </div>
      {anomalies.length > 0 && (
        <div className="card">
          <h3>Anomalies signalées</h3>
          {anomalies.map((i) => {
            const e = draft.etats[i.id];
            return (
              <div key={i.id} className="recap-ano">
                <span className={`pill ${e.etat === 'manquant' ? 'pill-m' : 'pill-d'}`}>{e.etat === 'manquant' ? 'Manquant' : e.sous_type === 'casse' ? 'Cassé' : 'Défectueux'}</span>
                <b>{i.libelle}</b> <span className="muted">({i.rubrique})</span>
                {e.etat === 'manquant' && i.quantite != null && <span> – il y en avait {e.qte ?? 0}/{i.quantite}</span>}
                <div className={e.complete !== false ? 'st-vert small' : 'st-rouge small'}>{texteRearmement(i, e)}</div>
                {e.commentaire && <div className="muted">« {e.commentaire} »</div>}
              </div>
            );
          })}
        </div>
      )}
      {alertesDlu.length > 0 && (
        <div className="card">
          <h3>Dates de péremption à surveiller</h3>
          {alertesDlu.map((p) => (
            <div key={p.id} className={`dlu-chip dlu-${p.n.niveau}`}>
              {p.it?.libelle} – {fmtDate(p.date_peremption)} · {p.n.label}
            </div>
          ))}
        </div>
      )}
      <div className="card">
        <h3>Observations</h3>
        <textarea className="input" rows="3" placeholder="Observations éventuelles…" value={draft.observations} onChange={(e) => onObs(e.target.value)} />
      </div>
      <div className="bottom-bar">
        <button
          className="btn btn-primary btn-big"
          disabled={envoi}
          onClick={async () => {
            setEnvoi(true);
            await onValider();
          }}
          data-testid="valider"
        >
          ✓ Valider la vérification
        </button>
      </div>
    </div>
  );
}

// ───── Réarmement avec l'armoire d'approche ─────
function manque(it, e) {
  return it.quantite != null ? Math.max(0, it.quantite - (e.qte ?? 0)) : null;
}
export function quantiteRemise(it, e) {
  if (e.etat === 'manquant') return e.complete !== false ? manque(it, e) ?? 0 : e.remis || 0;
  return e.complete !== false ? 1 : 0;
}
function texteRearmement(it, e) {
  const m = manque(it, e);
  if (e.etat === 'manquant') {
    if (e.complete !== false) return m != null ? `✓ Complété à ${it.quantite} avec l'armoire (+${m})` : "✓ Remis en place avec l'armoire";
    return m != null ? `✗ Plein non fait (armoire vide) – remis +${e.remis || 0}, il en manque encore ${m - (e.remis || 0)}` : '✗ Plein non fait (armoire vide)';
  }
  return e.complete !== false ? "✓ Remplacé avec l'armoire d'approche" : '✗ Pas de remplacement disponible';
}

function Rearmement({ it, e, set }) {
  const m = manque(it, e);
  const ok = e.complete !== false;
  const manquant = e.etat === 'manquant';
  return (
    <div className="rearm">
      <button className={`choix v ${ok ? 'on' : ''}`} onClick={() => set({ complete: true })} data-testid={`complet-${it.id}`}>
        {manquant
          ? m != null
            ? `✓ J'ai complété à ${it.quantite} avec l'armoire d'approche`
            : "✓ J'ai remis en place avec l'armoire d'approche"
          : "✓ Remplacé avec l'armoire d'approche"}
      </button>
      <button className={`choix r ${!ok ? 'on' : ''}`} onClick={() => set({ complete: false, remis: 0 })} data-testid={`vide-${it.id}`}>
        {manquant ? '✗ Plein non fait, armoire vide' : '✗ Pas de remplacement disponible'}
      </button>
      {manquant && !ok && m > 1 && (
        <div className="qte-row">
          <span>J'ai pu en remettre :</span>
          <button className="step" onClick={() => set({ remis: Math.max(0, (e.remis || 0) - 1) })}>−</button>
          <b>{e.remis || 0}</b>
          <button className="step" onClick={() => set({ remis: Math.min(m - 1, (e.remis || 0) + 1) })} data-testid={`remis-plus-${it.id}`}>+</button>
        </div>
      )}
    </div>
  );
}
