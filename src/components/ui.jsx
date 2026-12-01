import { Link, useNavigate } from 'react-router-dom';
import { useSync, syncNow } from '../lib/sync.js';
import { fmtDateHeure } from '../lib/util.js';

export function SyncBadge() {
  const s = useSync();
  const map = {
    offline: { cls: 'sync-off', txt: 'Hors connexion' },
    server: { cls: 'sync-off', txt: `Serveur indisponible${s.pending ? ` · ${s.pending} en attente` : ''}` },
    pending: { cls: 'sync-pending', txt: `Synchronisation en attente (${s.pending})` },
    syncing: { cls: 'sync-run', txt: 'Synchronisation en cours…' },
    synced: { cls: 'sync-ok', txt: 'Synchronisé' },
    idle: { cls: 'sync-ok', txt: 'Synchronisé' },
  };
  let m = map[s.status] || map.synced;
  if (s.status === 'offline' && s.pending) m = { cls: 'sync-off', txt: `Hors connexion · ${s.pending} en attente` };
  return (
    <button className={`sync ${m.cls}`} onClick={() => syncNow()} title={s.lastSync ? `Dernière synchro : ${fmtDateHeure(s.lastSync)}` : 'Jamais synchronisé'} data-testid="sync-badge">
      <span className="dot" />
      {m.txt}
    </button>
  );
}

export function TopBar({ titre, retour = '/', droite }) {
  const nav = useNavigate();
  return (
    <header className="topbar">
      <button className="back" onClick={() => (retour === -1 ? nav(-1) : nav(retour))} aria-label="Retour">
        ‹
      </button>
      <div className="topbar-title">{titre}</div>
      <div className="topbar-right">{droite ?? <SyncBadge />}</div>
    </header>
  );
}

export function BarChart({ data, keys, colors, height = 180, labelKey = 'label' }) {
  // data: [{label, k1, k2...}] — barres empilées
  const max = Math.max(1, ...data.map((d) => keys.reduce((s, k) => s + (+d[k] || 0), 0)));
  const w = Math.max(data.length * 44, 280);
  const bw = 26;
  return (
    <div className="chart-scroll">
      <svg width={w} height={height + 40} role="img">
        {data.map((d, i) => {
          let y = height;
          const x = i * 44 + 10;
          const tot = keys.reduce((s, k) => s + (+d[k] || 0), 0);
          return (
            <g key={i}>
              {keys.map((k, j) => {
                const h = ((+d[k] || 0) / max) * (height - 20);
                y -= h;
                return h > 0 ? <rect key={k} x={x} y={y} width={bw} height={h} fill={colors[j]} rx="3" /> : null;
              })}
              <text x={x + bw / 2} y={y - 4} textAnchor="middle" className="chart-val">
                {tot || ''}
              </text>
              <text x={x + bw / 2} y={height + 16} textAnchor="middle" className="chart-lbl">
                {String(d[labelKey]).slice(0, 8)}
              </text>
            </g>
          );
        })}
        <line x1="0" x2={w} y1={height} y2={height} className="chart-axis" />
      </svg>
    </div>
  );
}

export function HBar({ rows, color = 'var(--rouge)' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div className="hbar" key={r.label}>
          <div className="hbar-lbl">{r.label}</div>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(r.value / max) * 100}%`, background: r.color || color }} />
          </div>
          <div className="hbar-val">{r.value}</div>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map(([c, l]) => (
        <span key={l}>
          <i style={{ background: c }} /> {l}
        </span>
      ))}
    </div>
  );
}

export function HorsLigneInfo({ at }) {
  if (!at) return null;
  return <div className="info-offline">Hors connexion – données du {fmtDateHeure(at)}</div>;
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <nav className="tabs">
      {tabs.map((t) => (
        <button key={t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}>
          {t.label}
          {t.badge ? <span className="badge">{t.badge}</span> : null}
        </button>
      ))}
    </nav>
  );
}

export { Link };
