// Notifications sur le téléphone (Web Push). Les clés VAPID sont générées une fois et gardées en base.
import webpush from 'web-push';
import { q } from './db.js';

let cfg;
export async function vapid() {
  if (cfg) return cfg;
  let [r] = await q(`SELECT value FROM settings WHERE key = 'vapid'`);
  if (!r) {
    const k = webpush.generateVAPIDKeys();
    await q(`INSERT INTO settings (key, value) VALUES ('vapid', $1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(k)]);
    [r] = await q(`SELECT value FROM settings WHERE key = 'vapid'`);
  }
  cfg = r.value;
  webpush.setVapidDetails('mailto:vsav082@sapeurs-pompiers.invalid', cfg.publicKey, cfg.privateKey);
  return cfg;
}

export async function membresService(serviceId) {
  const rows = await q(`SELECT id FROM comptes WHERE role = 'service' AND service_id = $1 AND actif`, [serviceId]);
  return rows.map((r) => r.id);
}

// Envoie une notification à tous les téléphones abonnés de ces comptes. Ne lève jamais d'erreur.
export async function envoyer(compteIds, payload) {
  try {
    if (!compteIds?.length) return 0;
    await vapid();
    const subs = await q(`SELECT endpoint, sub FROM push_subs WHERE compte_id = ANY($1)`, [compteIds]);
    let n = 0;
    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: 86400, timeout: 8000 });
          n++;
        } catch (e) {
          // Abonnement expiré ou supprimé : on le retire
          if (e?.statusCode === 404 || e?.statusCode === 410) await q(`DELETE FROM push_subs WHERE endpoint = $1`, [s.endpoint]);
        }
      })
    );
    return n;
  } catch (e) {
    console.error('push', e?.message || e);
    return 0;
  }
}
