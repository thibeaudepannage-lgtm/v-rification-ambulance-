// Espace chefs de centre : résultats des questions pompier + relecture/activation des questions (admin).
import { useState } from 'react';
import { useApi, apiSend, getSession } from '../lib/api.js';
import { useSync, syncNow } from '../lib/sync.js';
import { HBar, Empty, HorsLigneInfo } from '../components/ui.jsx';
import { fonctionLabel, moisCourant } from '../lib/util.js';

const pct = (j, n) => (n ? Math.round((j / n) * 100) : 0);
const couleur = (p) => (p >= 80 ? '#15803d' : p >= 50 ? '#d97706' : '#c8102e');

export default function QuizChef() {
  const s = useSync();
  const admin = getSession()?.compte?.admin;
  const actif = !!s.bootstrap?.settings?.module_questions;
  const [vue, setVue] = useState('resultats');
  const [msg, setMsg] = useState(null);

  return (
    <div>
      <div className={`card ${actif ? '' : 'warn'}`}>
        <b>Module « Questions pompier » : {actif ? 'activé ✓' : 'désactivé'}</b>
        <p className="small muted">
          {actif
            ? "Une question est proposée à l'agent à la fin de chaque vérification (il peut la passer)."
            : 'Relisez les questions ci-dessous, désactivez celles qui ne conviennent pas, puis activez le module.'}
        </p>
        {admin && (
          <button
            className={`btn ${actif ? '' : 'btn-primary'}`}
            onClick={async () => {
              try {
                await apiSend('PATCH', '/api/settings', { module_questions: !actif });
                await syncNow();
                setMsg(null);
              } catch (e) {
                setMsg(e.message);
              }
            }}
            data-testid="quiz-toggle"
          >
            {actif ? 'Désactiver le module' : 'Activer le module'}
          </button>
        )}
        {msg && <p className="error">{msg}</p>}
      </div>
      <div className="seg" style={{ marginBottom: 12 }}>
        <button className={vue === 'resultats' ? 'on' : ''} onClick={() => setVue('resultats')}>
          Résultats
        </button>
        <button className={vue === 'questions' ? 'on' : ''} onClick={() => setVue('questions')}>
          Les questions
        </button>
      </div>
      {vue === 'resultats' ? <Resultats /> : <ListeQuestions admin={admin} />}
    </div>
  );
}

function Resultats() {
  const [p, setP] = useState(moisCourant());
  const { data, error, at } = useApi(`/api/quiz/stats?from=${p.from}&to=${p.to}`);
  return (
    <div>
      <div className="filters">
        <input type="date" className="input" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} />
        <input type="date" className="input" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} />
      </div>
      <HorsLigneInfo at={at} />
      {error && <p className="error">{error}</p>}
      {data && !data.global.n && <Empty>Aucune réponse sur la période.</Empty>}
      {data && data.global.n > 0 && (
        <>
          <div className="kpis">
            <div className="kpi">
              <b>{data.global.n}</b>
              <span>réponses</span>
            </div>
            <div className="kpi kpi-vert">
              <b>{pct(data.global.justes, data.global.n)} %</b>
              <span>de bonnes réponses</span>
            </div>
          </div>
          <div className="card">
            <h3>Réussite par agent</h3>
            <HBar rows={data.parAgent.map((a) => ({ label: `${a.agent_nom} (${a.justes}/${a.n})`, value: pct(a.justes, a.n), color: couleur(pct(a.justes, a.n)) }))} />
          </div>
          <div className="card">
            <h3>Réussite par thème</h3>
            <HBar rows={data.parTheme.map((t) => ({ label: `${t.theme} (${t.n})`, value: pct(t.justes, t.n), color: couleur(pct(t.justes, t.n)) }))} />
          </div>
          {data.ratees.length > 0 && (
            <div className="card">
              <h3>Questions les plus ratées (à revoir en formation)</h3>
              {data.ratees.map((r) => (
                <div key={r.code} className="row-item small">
                  <span className="pct" style={{ color: couleur(pct(r.justes, r.n)) }}>{pct(r.justes, r.n)} %</span> – {r.question}{' '}
                  <span className="muted">({r.theme}, {r.n} réponses)</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ListeQuestions({ admin }) {
  const { data, error, reload } = useApi('/api/quiz/questions');
  const [theme, setTheme] = useState('');
  if (error) return <p className="error">{error}</p>;
  if (!data) return null;
  const themes = [...new Set(data.map((q) => q.theme))];
  const rows = data.filter((q) => !theme || q.theme === theme);
  return (
    <div>
      <div className="filters">
        <select className="input" value={theme} onChange={(e) => setTheme(e.target.value)}>
          <option value="">Tous les thèmes ({data.length} questions)</option>
          {themes.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      {rows.map((q) => (
        <div key={q.id} className={`card ${q.actif ? '' : 'inactif-q'}`}>
          <div className="small muted">
            {q.code} · {q.theme} · {q.fonction === 'tous' ? 'Toutes fonctions' : fonctionLabel(q.fonction)}
            {q.reponses > 0 && ` · ${pct(q.justes, q.reponses)} % de réussite (${q.reponses})`}
          </div>
          <b>{q.question}</b>
          <ol type="A" className="small">
            {q.choix.map((c, i) => (
              <li key={i} className={i === q.bonne_reponse ? 'st-vert' : ''}>
                {c} {i === q.bonne_reponse && '✓'}
              </li>
            ))}
          </ol>
          <div className="small">{q.correction}</div>
          <div className="small muted">Source : {q.source}</div>
          {admin && (
            <button
              className="btn"
              style={{ marginTop: 8 }}
              onClick={async () => {
                await apiSend('PATCH', `/api/quiz/questions/${q.id}`, { actif: !q.actif });
                reload();
                syncNow();
              }}
            >
              {q.actif ? 'Retirer cette question' : 'Remettre cette question'}
            </button>
          )}
          {!q.actif && <div className="small st-rouge">Question retirée</div>}
        </div>
      ))}
    </div>
  );
}
