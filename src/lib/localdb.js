// Base de données locale du téléphone (IndexedDB) – persiste même application fermée.
import { openDB } from 'idb';

let dbp;
export function db() {
  if (!dbp) {
    dbp = openDB('vsav082', 1, {
      upgrade(d) {
        d.createObjectStore('kv'); // bootstrap, agent courant, session responsable, caches
        d.createObjectStore('outbox', { keyPath: 'id' }); // opérations en attente d'envoi
        d.createObjectStore('drafts'); // brouillons de vérification (par fonction)
        d.createObjectStore('rejets', { keyPath: 'id' }); // opérations refusées par le serveur (conservées)
      },
    });
  }
  return dbp;
}

export const kvGet = async (k) => (await db()).get('kv', k);
export const kvSet = async (k, v) => (await db()).put('kv', v, k);
export const kvDel = async (k) => (await db()).delete('kv', k);

export async function enqueue(type, payload, id = crypto.randomUUID()) {
  const op = { id, type, payload, created_at: new Date().toISOString(), tentatives: 0 };
  await (await db()).put('outbox', op);
  return op;
}
export const outboxAll = async () => (await db()).getAll('outbox');
export const outboxCount = async () => (await db()).count('outbox');

export const draftGet = async (k) => (await db()).get('drafts', k);
export const draftSet = async (k, v) => (await db()).put('drafts', v, k);
export const draftDel = async (k) => (await db()).delete('drafts', k);

export async function deviceId() {
  let id = await kvGet('deviceId');
  if (!id) {
    id = crypto.randomUUID();
    await kvSet('deviceId', id);
  }
  return id;
}
