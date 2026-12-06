// Icônes dessinées (trait), à la place des émojis.
const base = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };

export const IcoVolant = (p) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M3.5 10.5l6 1" />
    <path d="M20.5 10.5l-6 1" />
    <path d="M12 14.5V21" />
  </svg>
);
export const IcoCasque = (p) => (
  <svg {...base} {...p}>
    <path d="M4 16a8 8 0 0 1 16 0" />
    <path d="M2 16h20v2H2z" />
    <path d="M12 8V5" />
    <path d="M9 8.6l-1-2.6" />
    <path d="M15 8.6l1-2.6" />
  </svg>
);
export const IcoSac = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="7" width="18" height="13" rx="2.5" />
    <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
    <path d="M12 10.5v6" />
    <path d="M9 13.5h6" />
  </svg>
);
export const IcoScan = (p) => (
  <svg {...base} {...p}>
    <path d="M3 8V5a2 2 0 0 1 2-2h3" />
    <path d="M16 3h3a2 2 0 0 1 2 2v3" />
    <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
    <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
    <rect x="7" y="7" width="4" height="4" rx="0.5" />
    <rect x="13" y="13" width="4" height="4" rx="0.5" />
    <path d="M13 7h4v4" />
    <path d="M7 13v4h4" />
  </svg>
);
export const IcoChevron = (p) => (
  <svg {...base} strokeWidth={2.2} {...p}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);
export const IcoCloche = (p) => (
  <svg {...base} {...p}>
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
    <path d="M10.3 20a2 2 0 0 0 3.4 0" />
  </svg>
);
export const IcoBouclier = (p) => (
  <svg {...base} {...p}>
    <path d="M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" />
    <circle cx="12" cy="10" r="2.5" />
    <path d="M8 16.5a4.5 4.5 0 0 1 8 0" />
  </svg>
);
export const IcoServices = (p) => (
  <svg {...base} {...p}>
    <rect x="3" y="9" width="18" height="12" rx="2" />
    <path d="M7 9V5h10v4" />
    <path d="M12 12.5v5" />
    <path d="M9.5 15h5" />
  </svg>
);
export const IcoCadenas = (p) => (
  <svg {...base} {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);
export const IcoPersonne = (p) => (
  <svg {...base} {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </svg>
);
