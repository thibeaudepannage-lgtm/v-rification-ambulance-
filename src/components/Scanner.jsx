import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import { TopBar } from './ui.jsx';

// Scanner intégré : fonctionne hors connexion. Reconnaît les QR codes du VSAV
// quel que soit le nom de domaine (on ne lit que la fin de l'adresse : /v/<fonction>).
export function cibleDepuisQR(text) {
  const m = String(text).match(/\/v\/(conducteur|chef-agres|equipier)\b/);
  return m ? `/v/${m[1]}` : null;
}

export default function Scanner() {
  const nav = useNavigate();
  const video = useRef(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState('Visez le QR code collé dans le VSAV');

  useEffect(() => {
    let stream;
    let raf;
    let stop = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;

    async function tick() {
      if (stop) return;
      const v = video.current;
      if (v && v.readyState >= 2) {
        let text = null;
        try {
          if (detector) {
            const codes = await detector.detect(v);
            text = codes[0]?.rawValue || null;
          } else {
            const w = Math.min(v.videoWidth, 640);
            const h = Math.round((v.videoHeight / v.videoWidth) * w);
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(v, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            text = jsQR(img.data, w, h)?.data || null;
          }
        } catch {}
        if (text) {
          const cible = cibleDepuisQR(text);
          if (cible) {
            stop = true;
            nav(cible, { replace: true });
            return;
          }
          setMsg("Ce QR code n'est pas un QR code VSAV 082");
        }
      }
      raf = requestAnimationFrame(tick);
    }

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stop) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play();
        tick();
      } catch (e) {
        setErr("Impossible d'accéder à la caméra. Autorisez la caméra pour l'application, ou choisissez la vérification à la main.");
      }
    })();
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [nav]);

  return (
    <div className="page scanner-page">
      <TopBar titre="Scanner un QR code" />
      {err ? (
        <div className="card">
          <p>{err}</p>
          <button className="btn" onClick={() => nav('/')}>
            Retour à l'accueil
          </button>
        </div>
      ) : (
        <div className="scanner">
          <video ref={video} playsInline muted />
          <div className="scanner-frame" />
          <p className="scanner-msg">{msg}</p>
        </div>
      )}
    </div>
  );
}
