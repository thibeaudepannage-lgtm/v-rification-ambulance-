// Gestion de l'état de connexion / synchronisation + données de référence locales.
import { useEffect, useState } from 'react';
import { kvGet, kvSet, outboxAll, outboxCount, enqueue } from './localdb.js';
import { pushOutbox, fetchTimeout } from './syncCore.js';

const state = {
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  status: 'synced', // offline | pending | syncing | synced | error
  pending: 0,
  lastSync: null,
  bootstrap: null,
  outbox: [],
  authRequise: false,
};
const listeners = new Set();
const emit = () => listeners.forEach((l) => l({ ...state }));

export function useSync() {
  const [s, set] = useState({ ...state });
  useEffect(() => {
    listeners.add(set);
    set({ ...state });
    return () => listeners.delete(set);
  }, []);
  return s;
}
export const getState = () => state;

async function refreshLocal() {
  state.outbox = await outboxAll();
  state.pending = state.outbox.length;
}
function computeStatus() {
  if (state.status === 'syncing') return;
  if (!state.online) state.status = 'offline';
  else if (state.serverError) state.status = 'server';
  else if (state.pending > 0) state.status = 'pending';
  else state.status = 'synced';
}

let running = null;
export function syncNow() {
  if (running) return running;
  running = (async () => {
    await refreshLocal();
    if (!navigator.onLine) {
      state.online = false;
      computeStatus();
      emit();
      running = null;
      return;
    }
    state.status = 'syncing';
    emit();
    try {
      const r = await pushOutbox();
      state.authRequise = !!r.authRequise;
      const res = await fetchTimeout('/api/bootstrap', { cache: 'no-store' }, 15000);
      if (!res.ok) throw Object.assign(new Error('bootstrap ' + res.status), { serveur: true });
      const boot = await res.json();
      await kvSet('bootstrap', boot);
      state.bootstrap = boot;
      state.online = true;
      state.serverError = false;
      state.lastSync = new Date().toISOString();
      await kvSet('lastSync', state.lastSync);
      state.status = 'idle';
      if (r.envoyes > 0 || state.pendingAvant !== 0) window.dispatchEvent(new Event('vsav-synced'));
      state.pendingAvant = r.restants;
    } catch (e) {
      console.warn('[sync] échec', e?.message || e);
      // Pas de réseau réel (ou serveur en erreur) : rien n'est perdu, on réessaiera
      state.serverError = !!e?.serveur || /^Serveur \d/.test(e?.message || '');
      state.online = state.serverError;
      state.status = 'idle';
    } finally {
      await refreshLocal();
      state.status = 'idle';
      computeStatus();
      emit();
      running = null;
    }
  })();
  return running;
}

export async function initSync() {
  state.bootstrap = (await kvGet('bootstrap')) || null;
  state.lastSync = (await kvGet('lastSync')) || null;
  await refreshLocal();
  computeStatus();
  emit();
  try {
    await navigator.storage?.persist?.();
  } catch {}
  window.addEventListener('online', () => {
    state.online = true;
    syncNow();
  });
  window.addEventListener('offline', () => {
    state.online = false;
    computeStatus();
    emit();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow();
  });
  setInterval(() => {
    if (navigator.onLine) syncNow();
  }, 30000);
  syncNow();
}

// Ajoute une opération à la file d'envoi, puis tente l'envoi immédiatement.
export async function queue(type, payload, id) {
  const op = await enqueue(type, payload, id);
  await refreshLocal();
  computeStatus();
  emit();
  try {
    const reg = await navigator.serviceWorker?.ready;
    await reg?.sync?.register('vsav-sync'); // Android : envoi même application fermée
  } catch {}
  syncNow();
  return op;
}

// ── Vues locales (données serveur + opérations encore en attente)
export function peremptionsLocales(s) {
  const base = s.bootstrap?.peremptions || [];
  const items = new Map((s.bootstrap?.items || []).map((i) => [i.id, i]));
  const ajouts = s.outbox
    .filter((o) => o.type === 'peremption_add')
    .map((o) => {
      const p = o.payload;
      const item = items.get(p.item_id);
      let date = p.date_peremption;
      if (item?.mise_en_service_mois && p.date_mise_en_service) {
        const d = new Date(p.date_mise_en_service + 'T00:00:00');
        d.setMonth(d.getMonth() + item.mise_en_service_mois);
        date = toISODate(d);
      }
      return { id: p.id, item_id: p.item_id, date_peremption: date, date_mise_en_service: p.date_mise_en_service || null, quantite: p.quantite, enAttente: true };
    });
  const retires = new Set(s.outbox.filter((o) => o.type === 'peremption_retire').map((o) => o.payload.peremption_id));
  return [...base.filter((p) => !ajouts.find((a) => a.id === p.id)), ...ajouts].filter((p) => !retires.has(p.id));
}

export function anomaliesOuvertesLocales(s) {
  const base = s.bootstrap?.anomalies || [];
  const locales = [];
  for (const o of s.outbox.filter((o) => o.type === 'verification')) {
    for (const l of o.payload.lignes) {
      if (l.etat === 'conforme' || l.complete) continue;
      const type = l.etat === 'manquant' ? 'manquant' : l.sous_type === 'casse' ? 'casse' : 'defectueux';
      locales.push({ id: l.anomalie_id, item_id: l.item_id, type, statut: 'a_traiter', signale_at: o.payload.fin, enAttente: true });
    }
  }
  return [...base, ...locales];
}

export function toISODate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export { outboxCount };
