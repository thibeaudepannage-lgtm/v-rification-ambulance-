// Une question pompier après chaque vérification (module activable dans Administration → Paramètres).
// Fonctionne hors connexion : questions stockées sur le téléphone, réponse envoyée à la synchronisation.
import { useEffect, useMemo, useState } from 'react';
import { queue } from '../lib/sync.js';
import { kvGet, kvSet } from '../lib/localdb.js';

const JOURS_SANS_REPETER = 30;

function melanger(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default function Quiz({ questions, fonction, agent, verificationId, onFini }) {
  const [hist, setHist] = useState(null);
  const [rep, setRep] = useState(null); // index d'origine choisi

  useEffect(() => {
    kvGet('quizHist').then((h) => setHist(h || {}));
  }, []);

  const q = useMemo(() => {
    if (!hist) return null;
    const pool = questions.filter((x) => x.fonction === fonction || x.fonction === 'tous');
    const limite = Date.now() - JOURS_SANS_REPETER * 86400000;
    // On évite de reposer une question déjà réussie récemment sur ce téléphone
    const frais = pool.filter((x) => !(hist[x.id] && hist[x.id] > limite));
    const liste = frais.length ? frais : pool;
    if (!liste.length) return null;
    const choisie = liste[Math.floor(Math.random() * liste.length)];
    return { ...choisie, ordre: melanger(choisie.choix.map((_, i) => i)) };
  }, [hist, questions, fonction]);

  if (!hist) return null;
  if (!q) return null;

  const repondu = rep !== null;
  const juste = rep === q.bonne_reponse;

  const repondre = async (i) => {
    if (repondu) return;
    setRep(i);
    await queue('quiz', {
      question_id: q.id,
      reponse: i,
      agent_id: agent.id,
      agent_nom: `${agent.nom} ${agent.prenom}`,
      fonction,
      verification_id: verificationId,
      at: new Date().toISOString(),
    });
    if (i === q.bonne_reponse) {
      const h = { ...hist, [q.id]: Date.now() };
      await kvSet('quizHist', h);
    }
  };

  return (
    <div className="card quiz" data-testid="quiz">
      <div className="quiz-head">
        <span className="quiz-badge">❓ Question pompier</span>
        <span className="small muted">{q.theme}</span>
      </div>
      <h3 className="quiz-q">{q.question}</h3>
      <div className="quiz-choix">
        {q.ordre.map((i) => {
          let cls = 'quiz-c';
          if (repondu && i === q.bonne_reponse) cls += ' ok';
          else if (repondu && i === rep) cls += ' ko';
          return (
            <button key={i} className={cls} onClick={() => repondre(i)} disabled={repondu} data-testid={`quiz-c-${i}`}>
              {q.choix[i]}
            </button>
          );
        })}
      </div>
      {repondu ? (
        <div className={`quiz-corr ${juste ? 'ok' : 'ko'}`}>
          <b>{juste ? '✓ Bonne réponse !' : '✗ Pas tout à fait.'}</b>
          <p>{q.correction}</p>
          <p className="small muted">Source : {q.source}</p>
          <button className="btn btn-primary full" onClick={onFini}>
            Terminer
          </button>
        </div>
      ) : (
        <button className="link quiz-passer" onClick={onFini} data-testid="quiz-passer">
          Passer la question
        </button>
      )}
    </div>
  );
}
