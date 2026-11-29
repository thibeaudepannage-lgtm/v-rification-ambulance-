// Cœur de la synchronisation – utilisé par l'application ET par le service worker
// (synchronisation en arrière-plan sur Android).
// Règle d'or : une opération n'est supprimée du téléphone qu'après confirmation du serveur.
import { db } from './localdb.js';

// fetch avec délai maximum : un réseau faible ne doit jamais bloquer la synchronisation
export async function fetchTimeout(url, opts = {}, ms = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function pushOutbox() {
  const d = await db();
  const ops = (await d.getAll('outbox')).sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (!ops.length) return { envoyes: 0, restants: 0 };
  const session = await d.get('kv', 'session');
  const headers = { 'Content-Type': 'application/json' };
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;

  let envoyes = 0;
  let authRequise = false;
  for (let i = 0; i < ops.length; i += 25) {
    const lot = ops.slice(i, i + 25);
    const res = await fetchTimeout('/api/sync', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ops: lot.map(({ id, type, payload }) => ({ id, type, payload })) }),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Serveur ${res.status}`);
    const { results } = await res.json();
    for (const r of results || []) {
      const op = lot.find((o) => o.id === r.id);
      if (!op) continue;
      if (r.status === 'ok') {
        await d.delete('outbox', op.id); // confirmé par le serveur → on peut effacer
        envoyes++;
      } else if (r.status === 'invalid') {
        // Refus définitif : on conserve l'opération dans « rejets » (jamais perdue)
        await d.put('rejets', { ...op, erreur: r.error, rejete_at: new Date().toISOString() });
        await d.delete('outbox', op.id);
      } else {
        if (r.status === 'auth') authRequise = true;
        await d.put('outbox', { ...op, tentatives: (op.tentatives || 0) + 1, derniere_erreur: r.error });
      }
    }
  }
  return { envoyes, restants: await d.count('outbox'), authRequise };
}
