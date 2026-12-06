// Appels API pour les espaces responsables.
// Lecture : réseau d'abord, puis dernière copie enregistrée sur le téléphone si hors connexion.
import { useCallback, useEffect, useState } from 'react';
import { kvGet, kvSet, kvDel } from './localdb.js';

let session = null;
export async function loadSession() {
  session = (await kvGet('session')) || null;
  // Anciens comptes « pharmacie » → membres du service Pharmacie
  if (session?.compte?.role === 'pharmacie') session = { ...session, compte: { ...session.compte, role: 'service', service_id: 'pharmacie' } };
  return session;
}
export const getSession = () => session;
export async function setSession(s) {
  session = s;
  if (s) await kvSet('session', s);
  else await kvDel('session');
}

function headers() {
  const h = { 'Content-Type': 'application/json' };
  if (session?.token) h.Authorization = `Bearer ${session.token}`;
  return h;
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function apiSend(method, url, body) {
  let res;
  try {
    res = await fetch(url, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  } catch {
    throw new ApiError(0, 'Pas de connexion Internet. Réessayez quand le réseau est disponible.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && session && url !== '/api/login' && url !== '/api/me/code') await setSession(null);
    throw new ApiError(res.status, data.error || `Erreur ${res.status}`);
  }
  return data;
}

export async function apiGet(url) {
  const key = `cache:${session?.compte?.sub || 'public'}:${url}`;
  try {
    const res = await fetch(url, { headers: headers(), cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && session) await setSession(null);
      throw new ApiError(res.status, data.error || `Erreur ${res.status}`);
    }
    await kvSet(key, { data, at: new Date().toISOString() });
    return { data, at: null };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const cached = await kvGet(key);
    if (cached) return { data: cached.data, at: cached.at, horsLigne: true };
    throw new ApiError(0, 'Hors connexion : aucune donnée enregistrée pour cet écran.');
  }
}

// Hook : charge une URL, recharge à la demande et à chaque retour du réseau.
export function useApi(url, deps = []) {
  const [st, setSt] = useState({ loading: true, data: null, error: null, at: null });
  const load = useCallback(async () => {
    if (!url) return;
    setSt((s) => ({ ...s, loading: true }));
    try {
      const r = await apiGet(url);
      setSt({ loading: false, data: r.data, error: null, at: r.at });
    } catch (e) {
      setSt({ loading: false, data: null, error: e.message, at: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ...deps]);
  useEffect(() => {
    load();
    const on = () => load();
    window.addEventListener('online', on);
    window.addEventListener('vsav-synced', on);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('vsav-synced', on);
    };
  }, [load]);
  return { ...st, reload: load };
}
