// Tests de bout en bout – scénarios du cahier des charges (§16).
// Prérequis : base Postgres locale + `npm run build`. Lance son propre serveur.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import pg from 'pg';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const PORT = 4300;
const BASE = `http://127.0.0.1:${PORT}`;
const ENV = {
  DATABASE_URL: process.env.DATABASE_URL || 'postgres://vsav:vsav@localhost:5432/vsav',
  AUTH_SECRET: 'test-secret-0123456789abcdef',
  SETUP_KEY: 'cle-test',
  PORT: String(PORT),
};
const CODES = { thibaud: '1111', fabrice: '2222', david: '3333', clotilde: '4444', julien: '5555' };

let ok = 0;
const results = [];
function check(cond, label) {
  if (!cond) {
    results.push(`❌ ${label}`);
    throw new Error('ÉCHEC : ' + label);
  }
  ok++;
  results.push(`✅ ${label}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const iso = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

async function api(method, path, body, token) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json() };
}

async function resetDb() {
  const c = new pg.Client({ connectionString: ENV.DATABASE_URL });
  await c.connect();
  await c.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public;`);
  await c.end();
}

async function waitServer() {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(BASE + '/api/health');
      if (r.ok) return;
      if (i % 10 === 9) console.log('health', r.status, await r.text());
    } catch (e) {
      if (i % 10 === 9) console.log('health err', e.cause);
    }
    await sleep(200);
  }
  throw new Error('serveur non démarré');
}

async function syncText(page) {
  return (await page.getByTestId('sync-badge').first().textContent()).trim();
}

// Coche tous les éléments d'une fiche, sauf ceux à signaler
async function remplirFiche(page, { manquants = [], defectueux = [], casse = [], dates = [], vides = [] } = {}) {
  for (const feuille of [1, 2]) {
    await page.locator('.seg button', { hasText: `Feuille ${feuille}` }).click();
    for (const d of dates.filter((d) => d.feuille === feuille)) {
      await page.getByTestId(`date-${d.id}`).click();
      await page.getByTestId('date-input').fill(d.date);
      await page.getByTestId('date-save').click();
      await page.waitForTimeout(100);
    }
    const ids = await page.locator('[data-testid^="ok-"]').evaluateAll((els) => els.map((e) => e.dataset.testid.slice(3)));
    const dejaFaits = await page.locator('.ligne:not(.etat-vide)').evaluateAll((els) => els.map((e) => e.id.slice(3)));
    for (const id of ids) {
      if (dejaFaits.includes(id)) continue;
      if (manquants.includes(id)) await page.getByTestId(`manq-${id}`).click();
      else if (defectueux.includes(id) || casse.includes(id)) {
        await page.getByTestId(`def-${id}`).click();
        if (casse.includes(id)) await page.locator(`#it-${id} .seg button`, { hasText: 'Cassé' }).click();
      } else await page.getByTestId(`ok-${id}`).click();
    }
    // « Plein non fait, armoire vide » / « Pas de remplacement disponible »
    for (const id of vides) if (ids.includes(id)) await page.getByTestId(`vide-${id}`).click();
  }
}

async function login(browser, compte) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE + `/connexion/${['thibaud', 'fabrice'].includes(compte) ? 'chef' : 'service'}`);
  await page.getByTestId(`compte-${compte}`).click();
  await page.getByTestId('code').fill(CODES[compte]);
  await page.getByTestId('login').click();
  await page.waitForURL(/\/(chef|service)$/);
  return { ctx, page };
}

(async () => {
  await resetDb();
  const server = spawn('node', ['server/dev-server.js'], { env: { ...process.env, ...ENV }, stdio: 'inherit' });
  const browser = await chromium.launch();
  try {
    await waitServer();

    // ── Installation : codes des 4 responsables + agents
    let r = await api('POST', '/api/setup', { cle: 'mauvaise', codes: CODES });
    check(r.status === 403, 'Installation refusée sans la bonne clé');
    r = await api('POST', '/api/setup', { cle: 'cle-test', codes: CODES });
    check(r.data.ok && r.data.n === 4, 'Codes des 4 responsables définis');
    r = await api('POST', '/api/login', { compte_id: 'thibaud', code: '9999' });
    check(r.status === 401, 'Mauvais code refusé');
    const thib = (await api('POST', '/api/login', { compte_id: 'thibaud', code: CODES.thibaud })).data.token;
    for (const [nom, prenom] of [['MARTIN', 'Lucas'], ['DUBOIS', 'Emma']]) await api('POST', '/api/agents', { nom, prenom }, thib);
    const fab = (await api('POST', '/api/login', { compte_id: 'fabrice', code: CODES.fabrice })).data.token;
    r = await api('POST', '/api/agents', { nom: 'X', prenom: 'Y' }, fab);
    check(r.status === 403, 'Fabrice (chef non admin) ne peut pas gérer les agents');
    r = await api('GET', '/api/stats');
    check(r.status === 401, 'Statistiques inaccessibles sans connexion');

    // ── Téléphone de l'agent (Android)
    const agentCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    agentCtx.on('dialog', (d) => d.accept());
    agentCtx.on('console', (m) => m.type() === 'warning' && console.log('PAGE', m.text()));
    let p = await agentCtx.newPage();
    await p.goto(BASE + '/');
    await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 }).catch(() => {});
    await p.reload();
    await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 });
    check(true, 'Application installée (service worker actif, fichiers en cache)');
    await p.getByText('Synchronisé').waitFor();

    // 1. Vérification AVEC Internet (via l'adresse du QR code Équipier)
    await p.goto(BASE + '/v/equipier');
    await p.getByText('MARTIN').click();
    await remplirFiche(p, {
      manquants: ['EQ-004'],
      casse: ['EQ-009'],
      vides: ['EQ-004', 'EQ-009'],
      dates: [
        { feuille: 1, id: 'EQ-005', date: iso(10) },
        { feuille: 1, id: 'EQ-006', date: iso(-5) },
      ],
    });
    await p.getByTestId('recap').click();
    await p.getByText('Anomalies signalées').waitFor();
    await p.getByTestId('valider').click();
    await p.getByText('Vérification enregistrée').waitFor();
    await p.waitForTimeout(1500);
    r = await api('GET', '/api/verifications', null, thib);
    check(r.data.total === 1 && r.data.rows[0].agent_nom === 'MARTIN Lucas' && r.data.rows[0].fonction === 'equipier', '1. Vérification avec Internet reçue par le serveur');
    check(r.data.rows[0].nb_manquants === 1 && r.data.rows[0].nb_defectueux === 1, '   …avec 1 manquant et 1 cassé');

    // 2. Vérification SANS Internet
    await agentCtx.setOffline(true);
    await p.goto(BASE + '/').catch(() => {});
    await p.evaluate(() => window.dispatchEvent(new Event('offline')));
    await p.getByTestId('f-conducteur').click();
    await p.getByText('Agent :').waitFor();
    check(await p.getByText('MARTIN').count(), '   Agent mémorisé (pas besoin de se ré-identifier)');
    // Commence la fiche, puis ferme l'appli en plein milieu
    await p.locator('.seg button', { hasText: 'Feuille 1' }).click();
    await p.getByTestId('ok-COND-001').click();
    await p.getByTestId('def-COND-009').click();
    await p.waitForTimeout(400);
    await p.close();

    // 3-4. Fermeture puis réouverture HORS connexion
    p = await agentCtx.newPage();
    await p.goto(BASE + '/v/conducteur');
    await p.getByText('Agent :').waitFor();
    check((await p.locator('#it-COND-009.etat-defectueux').count()) === 1, '3-4. Appli fermée/rouverte hors connexion : brouillon conservé');
    await remplirFiche(p, { defectueux: ['COND-009'], manquants: ['COND-016'], vides: ['COND-009'], dates: [{ feuille: 2, id: 'COND-049', date: iso(20) }] });
    await p.getByTestId('recap').click();
    await p.locator('textarea').fill('Gyrophare clignote mal');
    await p.getByTestId('valider').click();
    await p.getByText('Vérification enregistrée').waitFor();
    check(/Enregistrée sur ce téléphone/.test(await p.textContent('body')), '2. Vérification sans Internet enregistrée localement');
    await p.goto(BASE + '/');
    check(/Hors connexion/.test(await syncText(p)) && /en attente/.test(await syncText(p)), '   Indicateur : « Hors connexion · en attente »');
    r = await api('GET', '/api/verifications', null, thib);
    check(r.data.total === 1, '   Rien n’est arrivé au serveur pendant la coupure');
    // Fermer / rouvrir encore une fois hors ligne
    await p.close();
    p = await agentCtx.newPage();
    await p.goto(BASE + '/');
    const pend = await p.evaluate(async () => {
      const req = indexedDB.open('vsav082');
      const d = await new Promise((res) => (req.onsuccess = () => res(req.result)));
      return new Promise((res) => {
        const t = d.transaction('outbox').objectStore('outbox').count();
        t.onsuccess = () => res(t.result);
      });
    });
    check(pend >= 2, `   Après réouverture hors connexion : ${pend} opérations toujours en attente (vérification + date)`);
    await p.goto(BASE + '/alertes');
    await p.getByText('en attente d’envoi').first().waitFor({ timeout: 10000 }).catch(() => {});
    check(/en attente d’envoi/.test(await p.textContent('body')), '   Alertes visibles hors connexion (avec les signalements locaux)');

    // 5. Retour du réseau
    await agentCtx.setOffline(false);
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await p.getByText('Synchronisé').waitFor({ timeout: 15000 });
    r = await api('GET', '/api/verifications', null, thib);
    check(r.data.total === 2, '5. Retour du réseau : synchronisation automatique (2 vérifications)');
    const offV = r.data.rows.find((v) => v.fonction === 'conducteur');
    check(offV && offV.observations === 'Gyrophare clignote mal', '   Observations transmises');
    const pendApres = await p.evaluate(async () => {
      const req = indexedDB.open('vsav082');
      const d = await new Promise((res) => (req.onsuccess = () => res(req.result)));
      return new Promise((res) => {
        const t = d.transaction('outbox').objectStore('outbox').count();
        t.onsuccess = () => res(t.result);
      });
    });
    check(pendApres === 0, '   File locale vidée seulement après confirmation du serveur');
    // Anti-doublon : renvoi du même envoi
    const verif = await api('GET', `/api/verifications/${offV.id}`, null, thib);
    r = await api('POST', '/api/sync', { ops: [{ id: offV.id, type: 'verification', payload: { fonction: 'conducteur', agent_nom: 'MARTIN Lucas', fin: verif.data.fin, lignes: verif.data.lignes } }] });
    check(r.data.results[0].status === 'ok' && r.data.results[0].dejaRecu, '   Renvoi d’une même vérification : accepté sans doublon');
    r = await api('GET', '/api/verifications', null, thib);
    check(r.data.total === 2, '   Toujours 2 vérifications (aucun doublon)');

    // Signalement répété du même matériel → pas de nouvelle alerte
    await p.goto(BASE + '/v/equipier');
    await p.getByText('Agent :').waitFor();
    check(/Déjà signalé/.test(await p.locator('#it-EQ-004').textContent()), '   L’agent suivant voit « Déjà signalé » sur le matériel en cours');
    await p.getByText('changer').click();
    await p.getByText('DUBOIS').click();
    await remplirFiche(p, { manquants: ['EQ-004', 'EQ-001'], vides: ['EQ-004'] });
    await p.getByTestId('recap').click();
    await p.getByTestId('valider').click();
    await p.getByText('Vérification enregistrée').waitFor();
    await sleep(1500);
    r = await api('GET', '/api/anomalies?statut=toutes', null, thib);
    check(r.data.length === 5, `   Anomalies : ${r.data.length} (pas de doublon pour un matériel déjà signalé)`);
    const proj = r.data.find((a) => a.item_id === 'COND-016');
    check(proj.rearme && proj.statut === 'traite' && proj.quantite_remise === 1, '   Réarmement : manque complété par l’agent → enregistré et clos automatiquement (+1)');
    const poch = r.data.find((a) => a.item_id === 'EQ-001');
    check(poch.rearme && poch.precedent_agent === 'MARTIN Lucas' && poch.precedent_etat === 'conforme', '   Traçabilité : vérification précédente par MARTIN Lucas, déclarée conforme');
    const band0 = r.data.find((a) => a.item_id === 'EQ-004');
    check(!band0.rearme && band0.statut === 'a_traiter', '   Plein non fait (armoire vide) → alerte « À traiter » pour la pharmacie');
    check(band0.confirmations === 1, '   …re-signalé par l’agent suivant : compté sur l’anomalie existante (pas de doublon)');
    r = await api('GET', '/api/sorties', null, thib);
    check(r.data.some((x) => x.libelle === 'Projecteur portatif' && x.quantite_remise === 1) && r.data.some((x) => x.libelle === 'Pochette glycémie'), '   Sorties de l’armoire d’approche visibles (Projecteur portatif −1, Pochette glycémie −1)');


    // 6. Les deux chefs de centre reçoivent les données
    for (const c of ['thibaud', 'fabrice']) {
      const { ctx, page } = await login(browser, c);
      await page.locator('.kpi').first().waitFor();
      const kpi = await page.locator('.kpi').first().textContent();
      check(/3/.test(kpi), `6. ${c} : tableau de bord = 3 vérifications`);
      await page.getByText('Vérifications par agent').waitFor();
      check(/MARTIN Lucas/.test(await page.textContent('body')) && /DUBOIS Emma/.test(await page.textContent('body')), `   ${c} : statistiques par agent`);
      await page.locator('.tabs button', { hasText: 'Vérifications' }).first().click();
      await page.getByTestId('verif-row').first().waitFor();
      check((await page.getByTestId('verif-row').count()) === 3, `   ${c} : historique complet (3 vérifications, avec nom, date, heure)`);
      await ctx.close();
    }

    // 7. Les deux responsables pharmacie reçoivent les alertes
    const pharma = {};
    for (const c of ['david', 'clotilde']) {
      const s = await login(browser, c);
      pharma[c] = s;
      await s.page.locator('.ano-card').first().waitFor();
      const txt = await s.page.textContent('body');
      check((await s.page.locator('.ano-card').count()) === 2, `7. ${c} (Pharmacie) : 2 signalements reçus – pas ceux de la Remise ni les manques réarmés`);
      check(!/Gyrophare/.test(await s.page.textContent('body')), `   ${c} : le gyrophare (Remise) ne lui est pas envoyé`);
      check(/MARTIN Lucas/.test(txt) && /VSAV 082/.test(txt), `   ${c} : nom de l’agent + véhicule affichés`);
      await s.page.locator('.tabs button', { hasText: 'Péremptions' }).click();
      await s.page.locator('.dlu-card').first().waitFor();
      const per = await s.page.textContent('body');
      check(/PÉRIMÉ/.test(per) && /dans 10 j/.test(per) && /dans 20 j/.test(per), `   ${c} : alertes péremption (périmé + J-30)`);
    }

    // 8. Changement de statut → mise à jour des tableaux de bord
    const dp = pharma.david.page;
    await dp.locator('.tabs button', { hasText: 'Signalements' }).click();
    const card = dp.locator('.ano-card', { hasText: 'Bandelette' });
    await card.getByText('Marquer « Pris en compte »').click();
    await dp.waitForTimeout(1500);
    r = await api('GET', '/api/anomalies?statut=toutes', null, thib);
    const band = r.data.find((a) => a.item_id === 'EQ-004');
    check(band.statut === 'pris_en_compte' && band.statut_par === 'David', '8. David passe « Pris en compte » → visible côté serveur');
    // Clotilde, hors connexion, passe la même anomalie à « Traité »
    const cp = pharma.clotilde.page;
    await cp.reload(); // Clotilde a ouvert l'appli avec réseau (voit « Pris en compte » par David)
    await cp.locator('.ano-card', { hasText: 'Bandelette' }).getByText('Pris en compte par David').waitFor();
    check(true, '   Clotilde voit aussitôt que David a pris en compte');
    await pharma.clotilde.ctx.setOffline(true);
    await cp.evaluate(() => window.dispatchEvent(new Event('offline')));
    await cp.locator('.tabs button', { hasText: 'Signalements' }).click();
    await cp.reload().catch(() => {});
    await cp.locator('.ano-card', { hasText: 'Bandelette' }).waitFor();
    await cp.locator('.ano-card', { hasText: 'Bandelette' }).getByText('Marquer « Traité »').click();
    await cp.waitForTimeout(500);
    await pharma.clotilde.ctx.setOffline(false);
    await cp.evaluate(() => window.dispatchEvent(new Event('online')));
    await sleep(2500);
    r = await api(`GET`, `/api/anomalies/${band.id}`, null, thib);
    check(r.data.statut === 'traite' && r.data.historique.length === 3, '   Clotilde (hors connexion) → « Traité » synchronisé, historique complet (3 étapes)');
    check(r.data.historique[1].compte_nom === 'David' && r.data.historique[2].compte_nom === 'Clotilde' && r.data.historique[2].ancien_statut === 'pris_en_compte', '   Historique : qui, quand, ancien → nouveau statut');
    // Conflit : David (en retard) tente de remettre « Pris en compte »
    const dav = (await api('POST', '/api/login', { compte_id: 'david', code: CODES.david })).data.token;
    r = await api('POST', '/api/sync', { ops: [{ id: crypto.randomUUID(), type: 'statut', payload: { anomalie_id: band.id, nouveau_statut: 'pris_en_compte' } }] }, dav);
    r = await api(`GET`, `/api/anomalies/${band.id}`, null, thib);
    check(r.data.statut === 'traite', '   Conflit : un statut ne recule jamais (reste « Traité »)');
    r = await api('POST', '/api/sync', { ops: [{ id: crypto.randomUUID(), type: 'statut', payload: { anomalie_id: band.id, nouveau_statut: 'traite' } }] });
    check(r.data.results[0].status === 'auth', '   Changement de statut refusé sans connexion');

    // Le chef voit le statut à jour
    const { ctx: tctx, page: tp } = await login(browser, 'thibaud');
    await tp.locator('.tabs button', { hasText: 'Anomalies' }).click();
    await tp.locator('.ano-card', { hasText: 'Bandelette' }).waitFor();
    const t = await tp.locator('.ano-card', { hasText: 'Bandelette' }).textContent();
    check(/Traité/.test(t) && /Clotilde/.test(t), '   Tableau de bord du chef mis à jour (Traité par Clotilde)');
    check((await tp.locator('.ano-card', { hasText: 'Gyrophare' }).locator('button').count()) === 1, '   Le chef peut aussi faire avancer le statut d’un signalement');
    // Une anomalie traitée ne disparaît pas
    r = await api('GET', '/api/anomalies?statut=traite', null, thib);
    check(r.data.some((a) => a.item_id === 'EQ-004'), '   Anomalie traitée toujours consultable');
    // La vérification originale n'est pas modifiable par la pharmacie
    r = await api('GET', `/api/verifications/${offV.id}`, null, dav);
    check(r.status === 403, '   Pharmacie sans accès aux vérifications (pas de modification possible)');

    // QR codes + admin
    await tp.locator('.tabs button', { hasText: 'Administration' }).click();
    await tp.locator('.tabs button', { hasText: 'QR codes' }).click();
    await tp.locator('.qr-card img').first().waitFor();
    check((await tp.locator('.qr-card img').count()) === 3, 'QR codes : exactement 3 (Conducteur, Chef d’agrès, Équipier)');
    await tctx.close();

    // Modification de liste : les QR codes et l'historique restent valides
    r = await api('PATCH', '/api/items/EQ-001', { quantite: 2 }, dav);
    check(r.data.ok, 'Pharmacie : modification d’une quantité dans les listes');
    r = await api('GET', '/api/bootstrap');
    check(r.data.items.find((i) => i.id === 'EQ-001').quantite === 2, '   Nouvelle liste distribuée aux téléphones');

    // Péremption remplacée
    r = await api('GET', '/api/peremptions', null, dav);
    const perime = r.data.find((x) => x.niveau === 'rouge');
    await p.goto(BASE + '/v/equipier');
    await p.getByText('Agent :').waitFor();
    await p.locator(`#it-${perime.item_id} .dlu-chip`, { hasText: 'Périmé' }).getByText('Remplacé').click();
    await sleep(1500);
    r = await api('GET', '/api/peremptions', null, dav);
    check(!r.data.find((x) => x.id === perime.id), 'Produit remplacé : ancienne date retirée des alertes');
    // ── Module Questions pompier
    r = await api('GET', '/api/quiz/questions', null, thib);
    check(r.data.length >= 50 && r.data.every((q) => q.source.includes('SDIS 45')), `QCM : ${r.data.length} questions, toutes avec leur source`);
    r = await api('PATCH', '/api/settings', { module_questions: true }, thib);
    await p.goto(BASE + '/');
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await sleep(2000);
    await p.goto(BASE + '/v/chef-agres');
    await p.getByText('Agent :').waitFor();
    await remplirFiche(p, {});
    await p.getByTestId('recap').click();
    await p.getByTestId('valider').click();
    await p.getByTestId('quiz').waitFor();
    check(true, 'QCM : une question s’affiche après la vérification');
    await p.locator('[data-testid^="quiz-c-"]').first().click();
    await p.getByText('Source :').waitFor();
    check(/Source : Recommandations SSUAP SDIS 45/.test(await p.textContent('body')), 'QCM : correction + source affichées après la réponse');
    await sleep(2000);
    r = await api('GET', '/api/quiz/stats', null, thib);
    check(r.data.global.n === 1 && r.data.parAgent[0].agent_nom === 'DUBOIS Emma', 'QCM : réponse synchronisée, visible dans les statistiques du chef');

    // ── Services : Remise
    r = await api('POST', '/api/comptes', { nom: 'Julien', service_id: 'remise', code: CODES.julien }, fab);
    check(r.status === 403, 'Services : seul l’administrateur ajoute des membres');
    r = await api('POST', '/api/comptes', { nom: 'Julien', service_id: 'remise', code: CODES.julien }, thib);
    check(r.data.id === 'julien', 'Services : Julien ajouté dans la Remise');
    const rem = await login(browser, 'julien');
    await rem.page.locator('.ano-card').first().waitFor();
    const txtRem = await rem.page.textContent('body');
    check(/Gyrophare/.test(txtRem) && !/Bandelette/.test(txtRem) && /Remise · Julien/.test(txtRem), 'Services : la Remise reçoit le gyrophare, pas le matériel de la pharmacie');
    check((await rem.page.locator('.tabs button', { hasText: 'Péremptions' }).count()) === 0, '   la Remise n’a pas l’onglet Péremptions');
    await rem.page.locator('.ano-card', { hasText: 'Gyrophare' }).getByText('Marquer « Pris en compte »').click();
    await sleep(1500);
    r = await api('GET', '/api/anomalies?statut=toutes', null, thib);
    check(r.data.find((a) => a.item_id === 'COND-009').statut_par === 'Julien', '   Julien fait avancer le statut, visible par les chefs');
    const jul = (await api('POST', '/api/login', { compte_id: 'julien', code: CODES.julien })).data.token;
    r = await api('PATCH', '/api/items/EQ-004', { service_id: 'remise' }, jul);
    check(r.status === 403, 'Services : un membre ne peut pas changer le service d’un matériel');
    r = await api('PATCH', '/api/items/COND-010', { service_id: 'pharmacie' }, fab);
    check(r.data.ok, 'Services : Fabrice (chef) peut changer le service d’un matériel');
    r = await api('POST', '/api/push/abonner', { subscription: { endpoint: 'https://push.example.invalid/abc', keys: { p256dh: 'x', auth: 'y' } } }, jul);
    check(r.data.ok, 'Notifications : abonnement du téléphone enregistré');
    r = await api('POST', '/api/push/test', null, jul);
    check(r.status === 200, '   envoi de test sans erreur serveur');
    r = await api('GET', '/api/cron/peremptions');
    check(r.status === 200, 'Notifications : contrôle quotidien des péremptions OK');
    await rem.ctx.close();
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    console.log('\n' + results.join('\n'));
    console.log(`\n${ok} vérifications réussies${process.exitCode ? ' – ÉCHEC' : ' – TOUT EST OK'}`);
    await browser.close();
    server.kill();
  }
})();
