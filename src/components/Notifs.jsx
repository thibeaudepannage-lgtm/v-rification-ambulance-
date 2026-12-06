// Activer les notifications sur ce téléphone (alertes du service, même application fermée).
import { useEffect, useState } from 'react';
import { apiSend } from '../lib/api.js';
import { useSync } from '../lib/sync.js';

function cleVapid(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function Notifs() {
  const s = useSync();
  const [etat, setEtat] = useState('chargement'); // chargement | indispo | ios | refuse | off | on
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const verifier = async () => {
    const supporte = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const installee = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
    if (!supporte) return setEtat(ios && !installee ? 'ios' : 'indispo');
    if (Notification.permission === 'denied') return setEtat('refuse');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    setEtat(sub ? 'on' : 'off');
  };
  useEffect(() => {
    verifier().catch(() => setEtat('indispo'));
  }, []);

  const activer = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setEtat(perm === 'denied' ? 'refuse' : 'off');
        return;
      }
      const cle = s.bootstrap?.vapidPublic;
      if (!cle) throw new Error('Connexion Internet nécessaire pour activer les notifications.');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleVapid(cle) });
      await apiSend('POST', '/api/push/abonner', { subscription: sub.toJSON() });
      await apiSend('POST', '/api/push/test');
      setEtat('on');
      setMsg('Notifications activées ✓ Une notification de test vient d’être envoyée.');
    } catch (e) {
      setMsg(e.message || 'Activation impossible');
    } finally {
      setBusy(false);
    }
  };

  const desactiver = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await apiSend('POST', '/api/push/desabonner', { endpoint: sub.endpoint }).catch(() => {});
        await sub.unsubscribe();
      }
      setEtat('off');
      setMsg(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`card notif-card ${etat === 'on' ? 'notif-on' : ''}`}>
      <div className="notif-head">
        <span className="ico-tile ico-gris">
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
            <path d="M10.3 20a2 2 0 0 0 3.4 0" />
          </svg>
        </span>
        <div>
          <b>Notifications sur ce téléphone</b>
          <div className="small muted">
            {etat === 'on' && 'Activées : vous êtes prévenu dès qu’un problème concerne votre service.'}
            {etat === 'off' && 'Soyez prévenu tout de suite, même application fermée.'}
            {etat === 'refuse' && 'Bloquées : autorisez les notifications pour ce site dans les réglages du téléphone.'}
            {etat === 'ios' && 'Sur iPhone : installez d’abord l’application (Partager → « Sur l’écran d’accueil »), puis ouvrez-la depuis l’icône.'}
            {etat === 'indispo' && 'Ce navigateur ne permet pas les notifications.'}
          </div>
        </div>
      </div>
      {etat === 'off' && (
        <button className="btn btn-primary full" disabled={busy} onClick={activer} data-testid="notif-on">
          Activer les notifications
        </button>
      )}
      {etat === 'on' && (
        <button className="btn full" disabled={busy} onClick={desactiver}>
          Désactiver sur ce téléphone
        </button>
      )}
      {msg && <p className="small">{msg}</p>}
    </div>
  );
}
