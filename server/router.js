import crypto from 'node:crypto';
import { q, tx, ensureSchema } from './db.js';
import { signToken, verifyToken, hashCode, checkCode, safeEqual } from './auth.js';
import { envoyer, membresService, vapid } from './push.js';

const FONCTIONS = ['conducteur', 'chef-agres', 'equipier'];
const STATUT_RANG = { a_traiter: 0, pris_en_compte: 1, traite: 2 };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, msg) => {
  throw new HttpError(status, msg);
};

const str = (v, max = 2000) => (v == null ? null : String(v).slice(0, max));
const int = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(+v) ? Math.round(+v) : null);
const isoOr = (v, fallback) => {
  const d = v ? new Date(v) : null;
  return d && !isNaN(d) ? d.toISOString() : fallback;
};

// ─────────────────────────── Auth helpers ───────────────────────────
function getUser(req) {
  const h = req.headers['authorization'] || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : null;
  const u = verifyToken(tok);
  if (u && u.role === 'pharmacie') return { ...u, role: 'service', service_id: 'pharmacie' };
  return u;
}
function need(req, ...roles) {
  const u = getUser(req);
  if (!u) fail(401, 'Connexion requise');
  if (roles.length && !roles.some((r) => (r === 'admin' ? u.admin : u.role === r))) fail(403, 'Accès refusé');
  return u;
}
async function journal(user, action, details) {
  await q(`INSERT INTO journal (compte_id, compte_nom, action, details) VALUES ($1,$2,$3,$4)`, [
    user?.sub ?? null,
    user?.nom ?? null,
    action,
    details ? JSON.stringify(details) : null,
  ]);
}

// ─────────────────────────── Péremptions ───────────────────────────
function niveauPeremption(datePer, jours = 30) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(datePer + 'T00:00:00');
  const diff = Math.round((d - today) / 86400000);
  if (diff < 0) return { niveau: 'rouge', jours: diff };
  if (diff <= jours) return { niveau: 'orange', jours: diff };
  return { niveau: 'vert', jours: diff };
}
async function peremptionsActives() {
  const rows = await q(
    `SELECT p.*, i.actif AS item_actif FROM peremptions p LEFT JOIN items i ON i.id = p.item_id
     WHERE p.actif ORDER BY p.date_peremption ASC`
  );
  return rows.map((p) => ({ ...p, ...niveauPeremption(p.date_peremption) }));
}

// ─────────────────────────── Synchronisation ───────────────────────────
async function applyOp(op, user) {
  if (!op || !UUID_RE.test(op.id || '')) return { status: 'invalid', error: 'id invalide' };
  const p = op.payload || {};

  // Les opérations des responsables exigent un jeton valide
  if (op.type === 'statut' || op.type === 'peremption_vu') {
    if (!user || !['service', 'chef'].includes(user.role)) return { status: 'auth', error: 'Connexion chef de centre ou service requise' };
    if (op.type === 'peremption_vu' && user.role === 'service' && user.service_id !== 'pharmacie') return { status: 'invalid', error: 'Réservé à la pharmacie' };
  }

  return tx(async (t) => {
    const fresh = await t(`INSERT INTO sync_ops (id, type) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING RETURNING id`, [op.id, op.type]);
    if (!fresh.length) return { status: 'ok', dejaRecu: true };

    switch (op.type) {
      case 'verification': {
        if (!FONCTIONS.includes(p.fonction)) throw new HttpError(422, 'fonction invalide');
        if (!p.agent_nom) throw new HttpError(422, 'agent manquant');
        if (!Array.isArray(p.lignes) || !p.lignes.length) throw new HttpError(422, 'lignes manquantes');
        const fin = isoOr(p.fin, new Date().toISOString());
        const lignes = p.lignes.map((l) => ({
          item_id: str(l.item_id, 40),
          rubrique: str(l.rubrique, 200),
          libelle: str(l.libelle, 300),
          quantite_attendue: int(l.quantite_attendue),
          quantite_presente: int(l.quantite_presente),
          etat: ['conforme', 'manquant', 'defectueux'].includes(l.etat) ? l.etat : 'conforme',
          sous_type: l.sous_type === 'casse' ? 'casse' : l.etat === 'defectueux' ? 'defectueux' : null,
          commentaire: str(l.commentaire, 1000),
          anomalie_id: UUID_RE.test(l.anomalie_id || '') ? l.anomalie_id : null,
          // Réarmement par l'agent avec l'armoire d'approche
          complete: l.etat !== 'conforme' && l.complete === true,
          remis: Math.max(0, int(l.remis) || 0),
        }));
        const nbR = lignes.filter((l) => l.complete).length;
        const nbM = lignes.filter((l) => l.etat === 'manquant').length;
        const nbD = lignes.filter((l) => l.etat === 'defectueux').length;
        const agentId = UUID_RE.test(p.agent_id || '') ? p.agent_id : null;
        const ins = await t(
          `INSERT INTO verifications (id, agent_id, agent_nom, fonction, debut, fin, resultat, nb_conformes, nb_manquants, nb_defectueux, observations, lignes, device_id, nb_rearmes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT (id) DO NOTHING RETURNING id`,
          [op.id, agentId, str(p.agent_nom, 200), p.fonction, isoOr(p.debut, fin), fin, nbM + nbD ? 'anomalies' : 'conforme',
           lignes.length - nbM - nbD, nbM, nbD, str(p.observations, 4000), JSON.stringify(lignes), str(p.device_id, 100), nbR]
        );
        if (!ins.length) return { status: 'ok', dejaRecu: true };
        let nouvelles = 0;
        const agentNom = str(p.agent_nom, 200);
        // Vérification précédente de la même fonction : pour savoir qui avait déclaré le matériel conforme
        const [prec] = await t(
          `SELECT agent_nom, fin, lignes FROM verifications WHERE fonction = $1 AND fin < $2 AND id <> $3 ORDER BY fin DESC LIMIT 1`,
          [p.fonction, fin, op.id]
        );
        const hist = (anoId, ancien, nouveau, commentaire) =>
          t(
            `INSERT INTO anomalies_historique (id, anomalie_id, compte_id, compte_nom, ancien_statut, nouveau_statut, at, commentaire)
             VALUES ($1,$2,NULL,$3,$4,$5,$6,$7)`,
            [crypto.randomUUID(), anoId, agentNom, ancien, nouveau, fin, commentaire]
          );
        const notifs = [];
        for (const l of lignes) {
          if (l.etat === 'conforme') continue;
          const [svcRow] = await t(`SELECT service_id FROM items WHERE id = $1`, [l.item_id]);
          const serviceId = svcRow?.service_id || 'pharmacie';
          const type = l.etat === 'manquant' ? 'manquant' : l.sous_type === 'casse' ? 'casse' : 'defectueux';
          const txtRemis = l.etat === 'manquant' ? `complété${l.remis ? ` (+${l.remis})` : ''}` : 'remplacé';
          const open = await t(
            `SELECT id, statut FROM anomalies WHERE item_id = $1 AND type = $2 AND statut <> 'traite' ORDER BY signale_at LIMIT 1 FOR UPDATE`,
            [l.item_id, type]
          );
          if (open.length && !l.complete) {
            // Pas de doublon : même anomalie déjà ouverte → on ajoute une confirmation
            await t(
              `UPDATE anomalies SET confirmations = confirmations + 1, derniere_confirmation_at = $2, quantite_remise = quantite_remise + $3 WHERE id = $1`,
              [open[0].id, fin, l.remis]
            );
            continue;
          }
          if (open.length && l.complete) {
            // L'agent a réarmé : l'ancienne anomalie est résolue
            await t(`UPDATE anomalies SET statut = 'traite', statut_at = $2, statut_par = $3 WHERE id = $1`, [open[0].id, fin, agentNom]);
            await hist(open[0].id, open[0].statut, 'traite', `Réarmé par l'agent avec l'armoire d'approche : ${txtRemis}`);
          }
          const precLigne = prec?.lignes?.find?.((x) => x.item_id === l.item_id);
          const anoId = l.anomalie_id || crypto.randomUUID();
          const r = await t(
            `INSERT INTO anomalies (id, verification_id, item_id, fonction, rubrique, libelle, type, quantite_attendue, quantite_presente, commentaire, agent_id, agent_nom, signale_at,
               statut, statut_at, statut_par, quantite_remise, rearme, precedent_agent, precedent_at, precedent_etat, service_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$13,$15,$16,$17,$18,$19,$20,$21) ON CONFLICT (id) DO NOTHING RETURNING id`,
            [anoId, op.id, l.item_id, p.fonction, l.rubrique, l.libelle || '?', type, l.quantite_attendue, l.quantite_presente, l.commentaire, agentId, agentNom, fin,
             l.complete ? 'traite' : 'a_traiter', l.complete ? agentNom : null, l.remis, l.complete,
             prec?.agent_nom ?? null, prec?.fin ?? null, precLigne?.etat ?? null, serviceId]
          );
          if (r.length) {
            await hist(anoId, null, 'a_traiter', l.complete ? 'Constaté lors de la vérification' : `Signalement – plein non fait (armoire d'approche vide)${l.remis ? `, remis +${l.remis}` : ''}`);
            if (l.complete) await hist(anoId, 'a_traiter', 'traite', `Réarmé par l'agent avec l'armoire d'approche : ${txtRemis}`);
            else {
              nouvelles++;
              notifs.push({ service: serviceId, libelle: l.libelle, type, fonction: p.fonction, agent: agentNom });
            }
          }
        }
        await t(`UPDATE sync_ops SET resultat = $2 WHERE id = $1`, [op.id, `${nouvelles} anomalie(s)`]);
        return { status: 'ok', notifs };
      }

      case 'peremption_add': {
        const pid = UUID_RE.test(p.id || '') ? p.id : op.id;
        const [item] = await t(`SELECT * FROM items WHERE id = $1`, [p.item_id]);
        if (!item) throw new HttpError(422, 'matériel inconnu');
        let datePer = p.date_peremption;
        let dateMes = null;
        let type = 'dlu';
        if (item.mise_en_service_mois) {
          if (!DATE_RE.test(p.date_mise_en_service || '')) throw new HttpError(422, 'date de mise en service invalide');
          type = 'mise_en_service';
          dateMes = p.date_mise_en_service;
          const [{ d }] = await t(`SELECT to_char(($1::date + ($2 || ' months')::interval)::date, 'YYYY-MM-DD') AS d`, [dateMes, String(item.mise_en_service_mois)]);
          datePer = d;
        }
        if (!DATE_RE.test(datePer || '')) throw new HttpError(422, 'date invalide');
        await t(
          `INSERT INTO peremptions (id, item_id, libelle, fonction, rubrique, type, date_peremption, date_mise_en_service, quantite, agent_id, agent_nom, saisi_at, verification_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
          [pid, item.id, item.libelle, item.fonction, item.rubrique, type, datePer, dateMes, int(p.quantite),
           UUID_RE.test(p.agent_id || '') ? p.agent_id : null, str(p.agent_nom, 200), isoOr(p.saisi_at, new Date().toISOString()),
           UUID_RE.test(p.verification_id || '') ? p.verification_id : null]
        );
        return { status: 'ok' };
      }

      case 'peremption_retire': {
        const [per] = await t(`SELECT id, actif FROM peremptions WHERE id = $1`, [p.peremption_id]);
        if (!per) {
          // La date n'est peut-être pas encore arrivée (autre téléphone) : on réessaiera plus tard
          await t(`DELETE FROM sync_ops WHERE id = $1`, [op.id]);
          return { status: 'retry', error: 'date pas encore reçue' };
        }
        await t(`UPDATE peremptions SET actif = false, retire_at = $2, retire_par = $3 WHERE id = $1 AND actif`, [
          p.peremption_id, isoOr(p.at, new Date().toISOString()), str(p.agent_nom, 200),
        ]);
        return { status: 'ok' };
      }

      case 'statut': {
        const cible = p.nouveau_statut;
        if (!(cible in STATUT_RANG)) throw new HttpError(422, 'statut invalide');
        const [a] = await t(`SELECT id, statut, service_id FROM anomalies WHERE id = $1 FOR UPDATE`, [p.anomalie_id]);
        if (!a) {
          await t(`DELETE FROM sync_ops WHERE id = $1`, [op.id]);
          return { status: 'retry', error: 'anomalie pas encore reçue' };
        }
        if (user.role === 'service' && a.service_id !== user.service_id) throw new HttpError(422, 'Signalement d’un autre service');
        // Résolution des conflits : un statut ne peut qu'avancer (À traiter → Pris en compte → Traité).
        if (STATUT_RANG[cible] <= STATUT_RANG[a.statut]) {
          await t(`UPDATE sync_ops SET resultat = 'deja_a_jour' WHERE id = $1`, [op.id]);
          return { status: 'ok', ignore: true };
        }
        const at = isoOr(p.at, new Date().toISOString());
        await t(`UPDATE anomalies SET statut = $2, statut_at = $3, statut_par = $4 WHERE id = $1`, [a.id, cible, at, user.nom]);
        await t(
          `INSERT INTO anomalies_historique (id, anomalie_id, compte_id, compte_nom, ancien_statut, nouveau_statut, at, commentaire)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [op.id, a.id, user.sub, user.nom, a.statut, cible, at, str(p.commentaire, 1000)]
        );
        return { status: 'ok' };
      }

      case 'peremption_vu': {
        const niveau = p.niveau === 'rouge' ? 'rouge' : 'orange';
        await t(
          `UPDATE peremptions SET vu_${niveau}_at = $2, vu_${niveau}_par = $3 WHERE id = $1 AND vu_${niveau}_at IS NULL`,
          [p.peremption_id, isoOr(p.at, new Date().toISOString()), user.nom]
        );
        return { status: 'ok' };
      }

      case 'quiz': {
        const [qq] = await t(`SELECT id, bonne_reponse FROM quiz_questions WHERE id = $1`, [p.question_id]);
        if (!qq) throw new HttpError(422, 'question inconnue');
        const rep = int(p.reponse);
        await t(
          `INSERT INTO quiz_reponses (id, question_id, agent_id, agent_nom, fonction, verification_id, reponse, correct, at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
          [op.id, qq.id, UUID_RE.test(p.agent_id || '') ? p.agent_id : null, str(p.agent_nom, 200), FONCTIONS.includes(p.fonction) ? p.fonction : null,
           UUID_RE.test(p.verification_id || '') ? p.verification_id : null, rep, rep === qq.bonne_reponse, isoOr(p.at, new Date().toISOString())]
        );
        return { status: 'ok' };
      }

      default:
        throw new HttpError(422, 'type inconnu');
    }
  });
}

// ─────────────────────────── Notifications ───────────────────────────
const TYPE_TXT = { manquant: 'manquant', casse: 'cassé', defectueux: 'défectueux' };
const FCT_TXT = { conducteur: 'Conducteur', 'chef-agres': "Chef d'agrès", equipier: 'Équipier' };

async function notifierSignalements(liste) {
  if (!liste.length) return;
  const parService = {};
  for (const n of liste) (parService[n.service] ||= []).push(n);
  const noms = Object.fromEntries((await q(`SELECT id, nom FROM services`)).map((s) => [s.id, s.nom]));
  for (const [serviceId, ns] of Object.entries(parService)) {
    const membres = await membresService(serviceId);
    const titre = ns.length > 1 ? `${noms[serviceId] || 'Service'} – ${ns.length} nouveaux signalements` : `${noms[serviceId] || 'Service'} – nouveau signalement`;
    const corps =
      ns.length > 1
        ? ns.slice(0, 4).map((n) => `${n.libelle} (${TYPE_TXT[n.type]})`).join(' · ') + (ns.length > 4 ? '…' : '') + ` – VSAV 082, ${ns[0].agent}`
        : `${ns[0].libelle} : ${TYPE_TXT[ns[0].type]} – VSAV 082, ${FCT_TXT[ns[0].fonction] || ''}, ${ns[0].agent}`;
    await envoyer(membres, { title: titre, body: corps, url: '/service', tag: `sig-${serviceId}-${Date.now()}` });
  }
}

// Péremptions à J-30 et dépassées : une seule notification par produit et par niveau
async function controlePeremptions(force) {
  if (!force) {
    const [r] = await q(`SELECT value FROM settings WHERE key = 'controle_peremptions'`);
    if (r && Date.now() - new Date(r.value).getTime() < 6 * 3600000) return { ignore: true };
  }
  await q(
    `INSERT INTO settings (key, value) VALUES ('controle_peremptions', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [JSON.stringify(new Date().toISOString())]
  );
  const per = await peremptionsActives();
  const rouges = per.filter((p) => p.niveau === 'rouge' && !p.notif_rouge_at);
  const oranges = per.filter((p) => p.niveau === 'orange' && !p.notif_orange_at);
  if (!rouges.length && !oranges.length) return { rouges: 0, oranges: 0 };
  const membres = await membresService('pharmacie');
  const lignes = [...rouges.map((p) => `${p.libelle} : PÉRIMÉ`), ...oranges.map((p) => `${p.libelle} : périme dans ${p.jours} j`)];
  await envoyer(membres, {
    title: `Pharmacie – ${lignes.length} alerte(s) péremption`,
    body: lignes.slice(0, 4).join(' · ') + (lignes.length > 4 ? '…' : '') + ' – VSAV 082',
    url: '/service',
    tag: 'peremptions',
  });
  if (rouges.length) await q(`UPDATE peremptions SET notif_rouge_at = now() WHERE id = ANY($1)`, [rouges.map((p) => p.id)]);
  if (oranges.length) await q(`UPDATE peremptions SET notif_orange_at = now() WHERE id = ANY($1)`, [oranges.map((p) => p.id)]);
  return { rouges: rouges.length, oranges: oranges.length };
}

// ─────────────────────────── Routes ───────────────────────────
const routes = [];
const route = (method, pattern, fn) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, fn });
};

route('GET', '/api/health', async () => ({ ok: true, time: new Date().toISOString() }));

route('GET', '/api/bootstrap', async () => {
  const [items, agents, anomalies, peremptions, settings, comptes] = await Promise.all([
    q(`SELECT id, fonction, feuille, groupe, rubrique, rubrique_ordre, ordre, libelle, quantite, dlu, fonctionnement, mise_en_service_mois
       FROM items WHERE actif ORDER BY fonction, feuille, rubrique_ordre, ordre`),
    q(`SELECT id, nom, prenom FROM agents WHERE actif ORDER BY nom, prenom`),
    q(`SELECT id, item_id, type, statut, signale_at FROM anomalies WHERE statut <> 'traite'`),
    q(`SELECT id, item_id, type, date_peremption, date_mise_en_service, quantite FROM peremptions WHERE actif ORDER BY date_peremption`),
    q(`SELECT key, value FROM settings`),
    q(`SELECT id, nom, role, service_id, (code_hash IS NULL) AS sans_code FROM comptes WHERE actif ORDER BY role, nom`),
  ]);
  const services = await q(`SELECT id, nom FROM services WHERE actif ORDER BY ordre, nom`);
  let vapidPublic = null;
  try {
    vapidPublic = (await vapid()).publicKey;
  } catch {}
  await controlePeremptions(false).catch(() => {});
  const st = Object.fromEntries(settings.map((x) => [x.key, x.value]));
  const questions = st.module_questions
    ? await q(`SELECT id, fonction, theme, question, choix, bonne_reponse, correction, source FROM quiz_questions WHERE actif ORDER BY code`)
    : [];
  return {
    items,
    agents,
    questions,
    anomalies,
    peremptions,
    settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
    comptes: comptes.map(({ sans_code, ...c }) => c),
    services,
    vapidPublic,
    setupNeeded: comptes.some((c) => c.sans_code),
    serverTime: new Date().toISOString(),
  };
});

route('POST', '/api/sync', async (req) => {
  const ops = Array.isArray(req.body?.ops) ? req.body.ops.slice(0, 200) : [];
  const user = getUser(req);
  const results = [];
  const aNotifier = [];
  for (const op of ops) {
    try {
      const { notifs, ...r } = await applyOp(op, user);
      if (notifs?.length) aNotifier.push(...notifs);
      results.push({ id: op.id, ...r });
    } catch (e) {
      if (e instanceof HttpError) results.push({ id: op?.id, status: 'invalid', error: e.message });
      else {
        console.error('sync op error', e);
        results.push({ id: op?.id, status: 'error', error: 'erreur serveur' });
      }
    }
  }
  await notifierSignalements(aNotifier);
  return { results };
});

// ── Comptes / authentification
route('GET', '/api/setup', async () => {
  const rows = await q(`SELECT id FROM comptes WHERE code_hash IS NULL`);
  return { needed: rows.length > 0, sansCode: rows.map((r) => r.id), cleRequise: !!process.env.SETUP_KEY };
});

route('POST', '/api/setup', async (req) => {
  const { cle, codes } = req.body || {};
  // Clé d'installation facultative : exigée seulement si SETUP_KEY est définie sur le serveur
  if (process.env.SETUP_KEY && !safeEqual(cle, process.env.SETUP_KEY)) fail(403, "Clé d'installation incorrecte");
  const rows = await q(`SELECT id FROM comptes WHERE code_hash IS NULL`);
  let n = 0;
  for (const { id } of rows) {
    const code = codes?.[id];
    if (!/^\d{4,8}$/.test(code || '')) fail(422, `Code invalide pour ${id} (4 à 8 chiffres)`);
  }
  for (const { id } of rows) {
    await q(`UPDATE comptes SET code_hash = $2 WHERE id = $1 AND code_hash IS NULL`, [id, hashCode(codes[id])]);
    n++;
  }
  await journal(null, 'installation', { comptes: rows.map((r) => r.id) });
  return { ok: true, n };
});

route('POST', '/api/login', async (req) => {
  const { compte_id, code } = req.body || {};
  const [c] = await q(`SELECT * FROM comptes WHERE id = $1`, [compte_id]);
  if (!c || !c.code_hash || !c.actif) fail(401, 'Compte inconnu, désactivé ou non initialisé');
  if (c.bloque_jusqu_a && new Date(c.bloque_jusqu_a) > new Date()) {
    fail(429, 'Trop d\'essais. Réessayez dans quelques minutes.');
  }
  if (!checkCode(code, c.code_hash)) {
    const echecs = c.echecs + 1;
    await q(`UPDATE comptes SET echecs = $2, bloque_jusqu_a = $3 WHERE id = $1`, [
      c.id, echecs >= 5 ? 0 : echecs, echecs >= 5 ? new Date(Date.now() + 15 * 60000).toISOString() : null,
    ]);
    fail(401, echecs >= 5 ? 'Code incorrect. Compte bloqué 15 minutes.' : 'Code incorrect');
  }
  await q(`UPDATE comptes SET echecs = 0, bloque_jusqu_a = NULL WHERE id = $1`, [c.id]);
  const compte = { sub: c.id, nom: c.nom, role: c.role, admin: c.admin, service_id: c.service_id || null };
  return { token: signToken(compte), compte };
});

route('POST', '/api/me/code', async (req) => {
  const u = need(req);
  const { ancien, nouveau } = req.body || {};
  const [c] = await q(`SELECT * FROM comptes WHERE id = $1`, [u.sub]);
  if (!checkCode(ancien, c.code_hash)) fail(401, 'Ancien code incorrect');
  if (!/^\d{4,8}$/.test(nouveau || '')) fail(422, 'Le code doit contenir 4 à 8 chiffres');
  await q(`UPDATE comptes SET code_hash = $2 WHERE id = $1`, [u.sub, hashCode(nouveau)]);
  await journal(u, 'changement_code', { compte: u.sub });
  return { ok: true };
});

route('GET', '/api/comptes', async (req) => {
  need(req, 'admin');
  return q(`SELECT id, nom, role, admin, service_id, actif, (code_hash IS NOT NULL) AS a_code, bloque_jusqu_a FROM comptes ORDER BY role, nom`);
});

route('POST', '/api/comptes/:id/code', async (req, { id }) => {
  const u = need(req, 'admin');
  const { code } = req.body || {};
  if (!/^\d{4,8}$/.test(code || '')) fail(422, 'Le code doit contenir 4 à 8 chiffres');
  const r = await q(`UPDATE comptes SET code_hash = $2, echecs = 0, bloque_jusqu_a = NULL WHERE id = $1 RETURNING id`, [id, hashCode(code)]);
  if (!r.length) fail(404, 'Compte introuvable');
  await journal(u, 'reinitialisation_code', { compte: id });
  return { ok: true };
});

// ── Agents
route('GET', '/api/agents', async (req) => {
  need(req, 'chef', 'admin');
  return q(`
    SELECT a.id, a.nom, a.prenom, a.actif, a.created_at,
      (SELECT count(*) FROM verifications v WHERE v.agent_id = a.id) AS nb_verifications,
      (SELECT max(fin) FROM verifications v WHERE v.agent_id = a.id) AS derniere_verification,
      (SELECT count(*) FROM anomalies an WHERE an.agent_id = a.id) AS nb_anomalies
    FROM agents a ORDER BY a.actif DESC, a.nom, a.prenom`);
});

route('POST', '/api/agents', async (req) => {
  const u = need(req, 'admin');
  const nom = str(req.body?.nom, 100)?.trim();
  const prenom = str(req.body?.prenom, 100)?.trim();
  if (!nom || !prenom) fail(422, 'Nom et prénom obligatoires');
  const id = crypto.randomUUID();
  await q(`INSERT INTO agents (id, nom, prenom) VALUES ($1,$2,$3)`, [id, nom.toUpperCase(), prenom]);
  await journal(u, 'agent_ajout', { id, nom, prenom });
  return { id };
});

route('PATCH', '/api/agents/:id', async (req, { id }) => {
  const u = need(req, 'admin');
  const b = req.body || {};
  const [a] = await q(`SELECT * FROM agents WHERE id = $1`, [id]);
  if (!a) fail(404, 'Agent introuvable');
  const nom = b.nom != null ? String(b.nom).trim().toUpperCase() : a.nom;
  const prenom = b.prenom != null ? String(b.prenom).trim() : a.prenom;
  const actif = b.actif != null ? !!b.actif : a.actif;
  await q(`UPDATE agents SET nom = $2, prenom = $3, actif = $4 WHERE id = $1`, [id, nom, prenom, actif]);
  await journal(u, 'agent_modification', { id, avant: { nom: a.nom, prenom: a.prenom, actif: a.actif }, apres: { nom, prenom, actif } });
  return { ok: true };
});

route('GET', '/api/agents/:id/stats', async (req, { id }) => {
  need(req, 'chef');
  const [agent] = await q(`SELECT id, nom, prenom, actif FROM agents WHERE id = $1`, [id]);
  if (!agent) fail(404, 'Agent introuvable');
  const [parFonction, parMois, verifs, anomalies] = await Promise.all([
    q(`SELECT fonction, count(*) AS n FROM verifications WHERE agent_id = $1 GROUP BY fonction`, [id]),
    q(`SELECT to_char(date_trunc('month', fin AT TIME ZONE 'Europe/Paris'), 'YYYY-MM') AS mois, fonction, count(*) AS n
       FROM verifications WHERE agent_id = $1 AND fin > now() - interval '12 months' GROUP BY 1, 2 ORDER BY 1`, [id]),
    q(`SELECT id, fonction, fin, resultat, nb_manquants, nb_defectueux FROM verifications WHERE agent_id = $1 ORDER BY fin DESC LIMIT 100`, [id]),
    q(`SELECT id, libelle, type, statut, signale_at FROM anomalies WHERE agent_id = $1 ORDER BY signale_at DESC LIMIT 100`, [id]),
  ]);
  return { agent, parFonction, parMois, verifs, anomalies };
});

// ── Vérifications (chefs de centre)
function periode(query) {
  const from = DATE_RE.test(query.from || '') ? query.from : '2000-01-01';
  const to = DATE_RE.test(query.to || '') ? query.to : '2999-12-31';
  return { from, to };
}

route('GET', '/api/verifications', async (req, _p, query) => {
  need(req, 'chef');
  const { from, to } = periode(query);
  const params = [from, to];
  let where = `(fin AT TIME ZONE 'Europe/Paris')::date BETWEEN $1 AND $2`;
  if (UUID_RE.test(query.agent_id || '')) {
    params.push(query.agent_id);
    where += ` AND agent_id = $${params.length}`;
  }
  if (FONCTIONS.includes(query.fonction)) {
    params.push(query.fonction);
    where += ` AND fonction = $${params.length}`;
  }
  const limit = Math.min(int(query.limit) || 100, 500);
  const offset = int(query.offset) || 0;
  const rows = await q(
    `SELECT id, agent_id, agent_nom, fonction, debut, fin, recu_at, resultat, nb_conformes, nb_manquants, nb_defectueux, observations
     FROM verifications WHERE ${where} ORDER BY fin DESC LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  const [{ n }] = await q(`SELECT count(*) AS n FROM verifications WHERE ${where}`, params);
  return { rows, total: n };
});

route('GET', '/api/verifications/:id', async (req, { id }) => {
  need(req, 'chef');
  if (!UUID_RE.test(id)) fail(404, 'Introuvable');
  const [v] = await q(`SELECT * FROM verifications WHERE id = $1`, [id]);
  if (!v) fail(404, 'Introuvable');
  const anomalies = await q(`SELECT id, libelle, type, statut FROM anomalies WHERE verification_id = $1`, [id]);
  const peremptions = await q(`SELECT id, libelle, date_peremption, quantite, actif FROM peremptions WHERE verification_id = $1`, [id]);
  return { ...v, anomalies, peremptions };
});

// ── Statistiques (chefs de centre)
route('GET', '/api/stats', async (req, _p, query) => {
  need(req, 'chef');
  const { from, to } = periode(query);
  const P = [from, to];
  const inP = `(fin AT TIME ZONE 'Europe/Paris')::date BETWEEN $1 AND $2`;
  const inA = `(signale_at AT TIME ZONE 'Europe/Paris')::date BETWEEN $1 AND $2`;
  const [total, parFonction, parAgent, parMois, anoP, anoTraiteesP, anoGlobal, dernieres, settings] = await Promise.all([
    q(`SELECT count(*) AS n, count(*) FILTER (WHERE resultat = 'anomalies') AS avec_anomalies FROM verifications WHERE ${inP}`, P),
    q(`SELECT fonction, count(*) AS n FROM verifications WHERE ${inP} GROUP BY fonction`, P),
    q(`SELECT coalesce(agent_id::text, agent_nom) AS cle, max(agent_nom) AS agent_nom, max(agent_id::text) AS agent_id,
         count(*) AS n,
         count(*) FILTER (WHERE fonction = 'conducteur') AS conducteur,
         count(*) FILTER (WHERE fonction = 'chef-agres') AS chef_agres,
         count(*) FILTER (WHERE fonction = 'equipier') AS equipier,
         max(fin) AS derniere
       FROM verifications WHERE ${inP} GROUP BY 1 ORDER BY n DESC`, P),
    q(`SELECT to_char(date_trunc('month', fin AT TIME ZONE 'Europe/Paris'), 'YYYY-MM') AS mois,
         count(*) FILTER (WHERE fonction = 'conducteur') AS conducteur,
         count(*) FILTER (WHERE fonction = 'chef-agres') AS chef_agres,
         count(*) FILTER (WHERE fonction = 'equipier') AS equipier
       FROM verifications
       WHERE (fin AT TIME ZONE 'Europe/Paris')::date > ($1::date - interval '12 months') AND (fin AT TIME ZONE 'Europe/Paris')::date <= $1::date
       GROUP BY 1 ORDER BY 1`, [to > '2900' ? new Date().toISOString().slice(0, 10) : to]),
    q(`SELECT count(*) AS signalees,
         count(*) FILTER (WHERE statut = 'a_traiter') AS a_traiter,
         count(*) FILTER (WHERE statut = 'pris_en_compte') AS pris_en_compte,
         count(*) FILTER (WHERE statut = 'traite') AS traitees,
         count(*) FILTER (WHERE type = 'manquant') AS manquant,
         count(*) FILTER (WHERE type = 'casse') AS casse,
         count(*) FILTER (WHERE type = 'defectueux') AS defectueux,
         count(*) FILTER (WHERE rearme) AS rearmes,
         count(*) FILTER (WHERE NOT rearme) AS non_rearmes
       FROM anomalies WHERE ${inA}`, P),
    q(`SELECT count(*) AS n FROM anomalies WHERE statut = 'traite' AND (statut_at AT TIME ZONE 'Europe/Paris')::date BETWEEN $1 AND $2`, P),
    q(`SELECT count(*) FILTER (WHERE statut = 'a_traiter') AS a_traiter, count(*) FILTER (WHERE statut = 'pris_en_compte') AS pris_en_compte FROM anomalies`),
    q(`SELECT fonction, max(fin) AS derniere FROM verifications GROUP BY fonction`),
    q(`SELECT value FROM settings WHERE key = 'alerte_jours_sans_verif'`),
  ]);
  const jours = settings[0]?.value ?? 7;
  const retards = FONCTIONS.map((f) => {
    const d = dernieres.find((x) => x.fonction === f)?.derniere || null;
    const age = d ? Math.floor((Date.now() - new Date(d)) / 86400000) : null;
    return { fonction: f, derniere: d, jours: age, retard: age === null || age >= jours };
  });
  const per = await peremptionsActives();
  return {
    periode: { from, to },
    total: total[0].n,
    avecAnomalies: total[0].avec_anomalies,
    parFonction: Object.fromEntries(FONCTIONS.map((f) => [f, parFonction.find((x) => x.fonction === f)?.n || 0])),
    parAgent,
    parMois,
    anomalies: { ...anoP[0], traitees_dans_periode: anoTraiteesP[0].n },
    enAttente: anoGlobal[0],
    retards,
    seuilJours: jours,
    peremptions: {
      rouge: per.filter((p) => p.niveau === 'rouge').length,
      orange: per.filter((p) => p.niveau === 'orange').length,
    },
  };
});

// ── Anomalies (chefs + pharmacie)
route('GET', '/api/anomalies', async (req, _p, query) => {
  const u = need(req, 'chef', 'service');
  const params = [];
  const where = [];
  const svc = u.role === 'service' ? u.service_id : query.service;
  if (svc) {
    params.push(svc);
    where.push(`service_id = $${params.length}`);
  }
  if (['a_traiter', 'pris_en_compte', 'traite'].includes(query.statut)) {
    params.push(query.statut);
    where.push(`statut = $${params.length}`);
  } else if (query.statut === 'ouvertes') {
    where.push(`statut <> 'traite'`);
  } else if (query.statut === 'rearmes') {
    where.push(`rearme`);
  }
  if (DATE_RE.test(query.from || '')) {
    params.push(query.from);
    where.push(`(signale_at AT TIME ZONE 'Europe/Paris')::date >= $${params.length}`);
  }
  if (DATE_RE.test(query.to || '')) {
    params.push(query.to);
    where.push(`(signale_at AT TIME ZONE 'Europe/Paris')::date <= $${params.length}`);
  }
  if (query.q) {
    params.push(`%${String(query.q).slice(0, 100)}%`);
    where.push(`(libelle ILIKE $${params.length} OR agent_nom ILIKE $${params.length} OR rubrique ILIKE $${params.length})`);
  }
  const limit = Math.min(int(query.limit) || 300, 1000);
  return q(
    `SELECT * FROM anomalies ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY CASE statut WHEN 'a_traiter' THEN 0 WHEN 'pris_en_compte' THEN 1 ELSE 2 END, signale_at DESC LIMIT ${limit}`,
    params
  );
});

route('GET', '/api/anomalies/:id', async (req, { id }) => {
  const u = need(req, 'chef', 'service');
  if (!UUID_RE.test(id)) fail(404, 'Introuvable');
  const [a] = await q(`SELECT * FROM anomalies WHERE id = $1`, [id]);
  if (!a || (u.role === 'service' && a.service_id !== u.service_id)) fail(404, 'Introuvable');
  const historique = await q(`SELECT * FROM anomalies_historique WHERE anomalie_id = $1 ORDER BY at, recu_at`, [id]);
  return { ...a, historique };
});

// ── Sorties de l'armoire d'approche (information pour la pharmacie, pas de gestion de stock)
route('GET', '/api/sorties', async (req, _p, query) => {
  const u = need(req, 'chef', 'service');
  const { from, to } = periode(query);
  const svc = u.role === 'service' ? u.service_id : null;
  return q(
    `SELECT id, libelle, fonction, rubrique, type, quantite_remise, signale_at, rearme, service_id
     FROM anomalies WHERE quantite_remise > 0 AND (signale_at AT TIME ZONE 'Europe/Paris')::date BETWEEN $1 AND $2
       AND ($3::text IS NULL OR service_id = $3)
     ORDER BY signale_at DESC LIMIT 500`,
    [from, to, svc]
  );
});

// ── Péremptions
route('GET', '/api/peremptions', async (req) => {
  const u = need(req, 'chef', 'service');
  if (u.role === 'service' && u.service_id !== 'pharmacie') return [];
  return peremptionsActives();
});

// ── Alertes (centre d'alertes)
route('GET', '/api/alertes', async (req) => {
  const u = getUser(req);
  const voitPeremptions = !u || u.role === 'chef' || u.service_id === 'pharmacie';
  const per = voitPeremptions ? (await peremptionsActives()).filter((p) => p.niveau !== 'vert') : [];
  const ano = await q(
    `SELECT * FROM anomalies WHERE statut <> 'traite' AND ($1::text IS NULL OR service_id = $1) ORDER BY signale_at DESC`,
    [u?.role === 'service' ? u.service_id : null]
  );
  if (!u) {
    // Vue publique (accueil) : aucune donnée personnelle
    return {
      public: true,
      anomalies: ano.map(({ id, libelle, rubrique, fonction, type, statut, signale_at }) => ({ id, libelle, rubrique, fonction, type, statut, signale_at })),
      peremptions: per.map(({ id, libelle, rubrique, fonction, date_peremption, quantite, niveau, jours, type }) => ({ id, libelle, rubrique, fonction, date_peremption, quantite, niveau, jours, type })),
    };
  }
  let retards = [];
  if (u.role === 'chef') {
    const dernieres = await q(`SELECT fonction, max(fin) AS derniere FROM verifications GROUP BY fonction`);
    const [s] = await q(`SELECT value FROM settings WHERE key = 'alerte_jours_sans_verif'`);
    const jours = s?.value ?? 7;
    retards = FONCTIONS.map((f) => {
      const d = dernieres.find((x) => x.fonction === f)?.derniere || null;
      const age = d ? Math.floor((Date.now() - new Date(d)) / 86400000) : null;
      return { fonction: f, derniere: d, jours: age };
    }).filter((r) => r.jours === null || r.jours >= jours);
  }
  const nonVus = per.filter((p) => (p.niveau === 'rouge' ? !p.vu_rouge_at : !p.vu_orange_at));
  const badge =
    u.role === 'service'
      ? ano.filter((a) => a.statut === 'a_traiter').length + nonVus.length
      : ano.filter((a) => a.statut === 'a_traiter').length + nonVus.length + retards.length;
  return { anomalies: ano, peremptions: per, retards, badge };
});

// ── Matériel (listes) : admin + pharmacie
route('GET', '/api/items', async (req) => {
  need(req, 'chef', 'service');
  return q(`SELECT * FROM items ORDER BY fonction, feuille, rubrique_ordre, ordre`);
});

const ITEM_FIELDS = ['feuille', 'groupe', 'rubrique', 'libelle', 'quantite', 'dlu', 'fonctionnement', 'mise_en_service_mois', 'actif', 'ordre', 'rubrique_ordre'];
function cleanItem(b) {
  const o = {};
  for (const k of ITEM_FIELDS) {
    if (!(k in b)) continue;
    if (['dlu', 'fonctionnement', 'actif'].includes(k)) o[k] = !!b[k];
    else if (['feuille', 'quantite', 'mise_en_service_mois', 'ordre', 'rubrique_ordre'].includes(k)) o[k] = int(b[k]);
    else o[k] = str(b[k], 300)?.trim() || null;
  }
  return o;
}

route('POST', '/api/items', async (req) => {
  const u = need(req, 'chef', 'service');
  const b = req.body || {};
  if (!FONCTIONS.includes(b.fonction)) fail(422, 'Fonction invalide');
  const it = cleanItem(b);
  if (!it.libelle || !it.rubrique) fail(422, 'Désignation et rubrique obligatoires');
  if (![1, 2].includes(it.feuille)) fail(422, 'Feuille 1 ou 2');
  const prefix = { conducteur: 'COND', 'chef-agres': 'CA', equipier: 'EQ' }[b.fonction];
  return tx(async (t) => {
    const ids = await t(`SELECT id FROM items WHERE fonction = $1`, [b.fonction]);
    const max = ids.reduce((m, r) => Math.max(m, parseInt(r.id.split('-')[1], 10) || 0), 0);
    const id = `${prefix}-${String(max + 1).padStart(3, '0')}`;
    const [rub] = await t(`SELECT rubrique_ordre, max(ordre) AS o, max(groupe) AS g FROM items WHERE fonction = $1 AND rubrique = $2 GROUP BY rubrique_ordre`, [b.fonction, it.rubrique]);
    let rubriqueOrdre = rub?.rubrique_ordre;
    if (rubriqueOrdre == null) {
      const [{ m }] = await t(`SELECT coalesce(max(rubrique_ordre), 0) AS m FROM items WHERE fonction = $1`, [b.fonction]);
      rubriqueOrdre = m + 1;
    }
    const [svcRub] = await t(`SELECT service_id FROM items WHERE fonction = $1 AND rubrique = $2 AND service_id IS NOT NULL LIMIT 1`, [b.fonction, it.rubrique]);
    let serviceId = svcRub?.service_id || 'pharmacie';
    if (u.role === 'chef' && b.service_id) {
      const [sv] = await t(`SELECT id FROM services WHERE id = $1`, [b.service_id]);
      if (!sv) throw new HttpError(422, 'Service inconnu');
      serviceId = sv.id;
    }
    await t(
      `INSERT INTO items (id, fonction, feuille, groupe, rubrique, rubrique_ordre, ordre, libelle, quantite, dlu, fonctionnement, mise_en_service_mois, service_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [id, b.fonction, it.feuille, it.groupe ?? rub?.g ?? null, it.rubrique, rubriqueOrdre, (rub?.o ?? 0) + 1, it.libelle, it.quantite, !!it.dlu, !!it.fonctionnement, it.mise_en_service_mois, serviceId]
    );
    await t(`INSERT INTO journal (compte_id, compte_nom, action, details) VALUES ($1,$2,'materiel_ajout',$3)`, [u.sub, u.nom, JSON.stringify({ id, ...it, fonction: b.fonction })]);
    return { id };
  });
});

route('PATCH', '/api/items/:id', async (req, { id }) => {
  const u = need(req, 'chef', 'service');
  const [avant] = await q(`SELECT * FROM items WHERE id = $1`, [id]);
  if (!avant) fail(404, 'Matériel introuvable');
  const it = cleanItem(req.body || {});
  if (req.body?.service_id !== undefined && req.body.service_id !== avant.service_id) {
    if (u.role !== 'chef') fail(403, 'Seuls les chefs de centre peuvent changer le service');
    const [sv] = await q(`SELECT id FROM services WHERE id = $1`, [req.body.service_id]);
    if (!sv) fail(422, 'Service inconnu');
    it.service_id = sv.id;
  }
  const keys = Object.keys(it);
  if (!keys.length) return { ok: true };
  if ('libelle' in it && !it.libelle) fail(422, 'Désignation obligatoire');
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  await q(`UPDATE items SET ${sets}, updated_at = now() WHERE id = $1`, [id, ...keys.map((k) => it[k])]);
  const diff = Object.fromEntries(keys.filter((k) => avant[k] !== it[k]).map((k) => [k, { avant: avant[k], apres: it[k] }]));
  await journal(u, 'materiel_modification', { id, libelle: avant.libelle, diff });
  return { ok: true };
});

// ── Services (Pharmacie, Remise…) et leurs membres
const slug = (t) =>
  String(t || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30) || 'x';

route('GET', '/api/services', async (req) => {
  need(req, 'chef');
  const services = await q(`SELECT * FROM services ORDER BY ordre, nom`);
  const membres = await q(
    `SELECT c.id, c.nom, c.service_id, c.actif, (c.code_hash IS NOT NULL) AS a_code,
       (SELECT count(*) FROM push_subs ps WHERE ps.compte_id = c.id) AS telephones
     FROM comptes c WHERE c.role = 'service' ORDER BY c.nom`
  );
  const ouvertes = await q(`SELECT service_id, count(*) AS n FROM anomalies WHERE statut <> 'traite' GROUP BY service_id`);
  return services.map((sv) => ({
    ...sv,
    membres: membres.filter((m) => m.service_id === sv.id),
    ouvertes: ouvertes.find((o) => o.service_id === sv.id)?.n || 0,
  }));
});

route('POST', '/api/services', async (req) => {
  const u = need(req, 'admin');
  const nom = str(req.body?.nom, 60)?.trim();
  if (!nom) fail(422, 'Nom du service obligatoire');
  let id = slug(nom);
  const [ex] = await q(`SELECT id FROM services WHERE id = $1`, [id]);
  if (ex) id = `${id}-${crypto.randomUUID().slice(0, 4)}`;
  const [{ m }] = await q(`SELECT coalesce(max(ordre), 0) AS m FROM services`);
  await q(`INSERT INTO services (id, nom, ordre) VALUES ($1,$2,$3)`, [id, nom, m + 1]);
  await journal(u, 'service_ajout', { id, nom });
  return { id };
});

route('PATCH', '/api/services/:id', async (req, { id }) => {
  const u = need(req, 'admin');
  const [sv] = await q(`SELECT * FROM services WHERE id = $1`, [id]);
  if (!sv) fail(404, 'Service introuvable');
  const nom = req.body?.nom != null ? str(req.body.nom, 60).trim() || sv.nom : sv.nom;
  const actif = req.body?.actif != null ? !!req.body.actif : sv.actif;
  if (!actif && sv.actif) {
    const [{ n }] = await q(`SELECT count(*) AS n FROM items WHERE service_id = $1 AND actif`, [id]);
    if (n > 0) fail(422, `${n} matériel(s) sont encore rattachés à ce service : changez-les d’abord de service dans les listes`);
  }
  await q(`UPDATE services SET nom = $2, actif = $3 WHERE id = $1`, [id, nom, actif]);
  await journal(u, 'service_modification', { id, nom, actif });
  return { ok: true };
});

route('POST', '/api/comptes', async (req) => {
  const u = need(req, 'admin');
  const nom = str(req.body?.nom, 60)?.trim();
  const { service_id, code } = req.body || {};
  if (!nom) fail(422, 'Nom obligatoire');
  if (!/^\d{4,8}$/.test(code || '')) fail(422, 'Le code doit contenir 4 à 8 chiffres');
  const [sv] = await q(`SELECT id FROM services WHERE id = $1 AND actif`, [service_id]);
  if (!sv) fail(422, 'Service inconnu');
  let id = slug(nom);
  const [ex] = await q(`SELECT id FROM comptes WHERE id = $1`, [id]);
  if (ex) id = `${id}-${crypto.randomUUID().slice(0, 4)}`;
  await q(`INSERT INTO comptes (id, nom, role, admin, service_id, code_hash) VALUES ($1,$2,'service',false,$3,$4)`, [id, nom, sv.id, hashCode(code)]);
  await journal(u, 'membre_ajout', { id, nom, service_id: sv.id });
  return { id };
});

route('PATCH', '/api/comptes/:id', async (req, { id }) => {
  const u = need(req, 'admin');
  const [c] = await q(`SELECT * FROM comptes WHERE id = $1`, [id]);
  if (!c || c.role !== 'service') fail(404, 'Membre introuvable');
  const b = req.body || {};
  const nom = b.nom != null ? str(b.nom, 60).trim() || c.nom : c.nom;
  const actif = b.actif != null ? !!b.actif : c.actif;
  let serviceId = c.service_id;
  if (b.service_id != null && b.service_id !== c.service_id) {
    const [sv] = await q(`SELECT id FROM services WHERE id = $1 AND actif`, [b.service_id]);
    if (!sv) fail(422, 'Service inconnu');
    serviceId = sv.id;
  }
  await q(`UPDATE comptes SET nom = $2, actif = $3, service_id = $4 WHERE id = $1`, [id, nom, actif, serviceId]);
  if (!actif) await q(`DELETE FROM push_subs WHERE compte_id = $1`, [id]);
  await journal(u, 'membre_modification', { id, nom, actif, service_id: serviceId });
  return { ok: true };
});

// ── Notifications sur le téléphone
route('POST', '/api/push/abonner', async (req) => {
  const u = need(req);
  const sub = req.body?.subscription;
  if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) fail(422, 'Abonnement invalide');
  await q(
    `INSERT INTO push_subs (endpoint, compte_id, sub) VALUES ($1,$2,$3)
     ON CONFLICT (endpoint) DO UPDATE SET compte_id = EXCLUDED.compte_id, sub = EXCLUDED.sub`,
    [sub.endpoint, u.sub, JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } })]
  );
  return { ok: true };
});

route('POST', '/api/push/desabonner', async (req) => {
  const u = need(req);
  await q(`DELETE FROM push_subs WHERE endpoint = $1 AND compte_id = $2`, [str(req.body?.endpoint, 2000), u.sub]);
  return { ok: true };
});

route('POST', '/api/push/test', async (req) => {
  const u = need(req);
  const n = await envoyer([u.sub], { title: 'VSAV 082', body: `Notifications actives pour ${u.nom} ✓`, url: '/' });
  return { envoyes: n };
});

// Contrôle quotidien des péremptions (cron Vercel + au fil des connexions)
route('GET', '/api/cron/peremptions', async () => controlePeremptions(true));

// ── Questions pompier (QCM)
route('GET', '/api/quiz/questions', async (req) => {
  need(req, 'chef');
  return q(`
    SELECT qq.id, qq.code, qq.fonction, qq.theme, qq.question, qq.choix, qq.bonne_reponse, qq.correction, qq.source, qq.actif,
      count(r.id) AS reponses, count(r.id) FILTER (WHERE r.correct) AS justes
    FROM quiz_questions qq LEFT JOIN quiz_reponses r ON r.question_id = qq.id
    GROUP BY qq.id ORDER BY qq.code`);
});

route('PATCH', '/api/quiz/questions/:id', async (req, { id }) => {
  const u = need(req, 'admin');
  if (!UUID_RE.test(id)) fail(404, 'Introuvable');
  const actif = !!req.body?.actif;
  const r = await q(`UPDATE quiz_questions SET actif = $2 WHERE id = $1 RETURNING code`, [id, actif]);
  if (!r.length) fail(404, 'Introuvable');
  await journal(u, 'question_' + (actif ? 'activee' : 'desactivee'), { code: r[0].code });
  return { ok: true };
});

route('GET', '/api/quiz/stats', async (req, _p, query) => {
  need(req, 'chef');
  const { from, to } = periode(query);
  const P = [from, to];
  const inP = `(r.at AT TIME ZONE 'Europe/Paris')::date BETWEEN $1 AND $2`;
  const [global, parAgent, parTheme, ratees] = await Promise.all([
    q(`SELECT count(*) AS n, count(*) FILTER (WHERE correct) AS justes FROM quiz_reponses r WHERE ${inP}`, P),
    q(`SELECT coalesce(agent_id::text, agent_nom) AS cle, max(agent_nom) AS agent_nom, count(*) AS n, count(*) FILTER (WHERE correct) AS justes
       FROM quiz_reponses r WHERE ${inP} GROUP BY 1 ORDER BY 2`, P),
    q(`SELECT qq.theme, count(*) AS n, count(*) FILTER (WHERE r.correct) AS justes
       FROM quiz_reponses r JOIN quiz_questions qq ON qq.id = r.question_id WHERE ${inP} GROUP BY 1 ORDER BY 1`, P),
    q(`SELECT qq.code, qq.question, qq.theme, count(*) AS n, count(*) FILTER (WHERE r.correct) AS justes
       FROM quiz_reponses r JOIN quiz_questions qq ON qq.id = r.question_id WHERE ${inP}
       GROUP BY qq.id HAVING count(*) FILTER (WHERE NOT r.correct) > 0
       ORDER BY (count(*) FILTER (WHERE r.correct))::float / count(*) ASC, count(*) DESC LIMIT 10`, P),
  ]);
  return { global: global[0], parAgent, parTheme, ratees };
});

// ── Administration
route('GET', '/api/journal', async (req) => {
  need(req, 'admin');
  return q(`SELECT * FROM journal ORDER BY at DESC LIMIT 300`);
});

route('PATCH', '/api/settings', async (req) => {
  const u = need(req, 'admin');
  const allowed = ['centre', 'module_questions', 'alerte_jours_sans_verif'];
  for (const [k, v] of Object.entries(req.body || {})) {
    if (!allowed.includes(k)) continue;
    await q(`INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [k, JSON.stringify(v)]);
  }
  await journal(u, 'parametres', req.body);
  return { ok: true };
});

route('GET', '/api/export', async (req) => {
  const u = need(req, 'admin');
  const tables = ['agents', 'items', 'verifications', 'anomalies', 'anomalies_historique', 'peremptions', 'journal', 'settings', 'quiz_questions', 'quiz_reponses'];
  const out = { exporte_le: new Date().toISOString(), par: u.nom };
  for (const t of tables) out[t] = await q(`SELECT * FROM ${t}`);
  out.comptes = await q(`SELECT id, nom, role, admin FROM comptes`);
  await journal(u, 'export', null);
  return out;
});

// ─────────────────────────── Dispatcher ───────────────────────────
async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString();
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req, res) {
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(data));
  };
  try {
    const url = new URL(req.url, 'http://x');
    // Sur Vercel, toutes les routes arrivent sur /api/main?__path=… (voir vercel.json)
    const viaRewrite = url.searchParams.get('__path');
    url.searchParams.delete('__path');
    const path = (url.pathname === '/api/main' && viaRewrite != null ? '/api/' + viaRewrite : url.pathname).replace(/\/+$/, '');
    const query = Object.fromEntries(url.searchParams);
    const r = routes.find((r) => r.method === req.method && r.re.test(path));
    if (!r) return send(404, { error: 'Route inconnue' });
    if (req.method !== 'GET') req.body = await readBody(req);
    await ensureSchema();
    const m = path.match(r.re);
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const data = await r.fn(req, params, query);
    send(200, data);
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message });
    if (e instanceof SyntaxError) return send(400, { error: 'JSON invalide' });
    console.error(e);
    send(500, { error: 'Erreur serveur' });
  }
}
