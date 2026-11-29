export const FONCTIONS = [
  { id: 'conducteur', label: 'CONDUCTEUR', court: 'Conducteur', icone: '🚑' },
  { id: 'chef-agres', label: "CHEF D'AGRÈS", court: "Chef d'agrès", icone: '⛑️' },
  { id: 'equipier', label: 'ÉQUIPIER', court: 'Équipier', icone: '🩺' },
];
export const fonctionLabel = (id) => FONCTIONS.find((f) => f.id === id)?.court || id;

export const TYPE_ANOMALIE = { manquant: 'Manquant', casse: 'Cassé', defectueux: 'Défectueux' };
export const STATUTS = {
  a_traiter: { label: 'À traiter', cls: 'st-rouge' },
  pris_en_compte: { label: 'Pris en compte', cls: 'st-orange' },
  traite: { label: 'Traité', cls: 'st-vert' },
};

export function fmtDate(d) {
  if (!d) return '—';
  const x = typeof d === 'string' && d.length === 10 ? new Date(d + 'T00:00:00') : new Date(d);
  return x.toLocaleDateString('fr-FR');
}
export function fmtDateHeure(d) {
  if (!d) return '—';
  const x = new Date(d);
  return `${x.toLocaleDateString('fr-FR')} à ${x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
}
export function fmtMois(m) {
  const [y, mo] = m.split('-');
  return new Date(+y, +mo - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
}

export function niveauPeremption(date, seuil = 30) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(date + 'T00:00:00');
  const jours = Math.round((d - today) / 86400000);
  if (jours < 0) return { niveau: 'rouge', jours, label: `Périmé depuis ${-jours} j` };
  if (jours <= seuil) return { niveau: 'orange', jours, label: jours === 0 ? "Périme aujourd'hui" : `Périme dans ${jours} j` };
  return { niveau: 'vert', jours, label: 'Valide' };
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function moisCourant() {
  const d = new Date();
  const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const to = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
  return { from, to };
}

// Regroupe les matériels d'une fonction par feuille puis par rubrique (ordre des feuilles officielles)
export function grouper(items, fonction) {
  const feuilles = {};
  for (const it of items.filter((i) => i.fonction === fonction)) {
    const f = (feuilles[it.feuille] ||= { feuille: it.feuille, rubriques: [] });
    let r = f.rubriques.find((x) => x.rubrique === it.rubrique);
    if (!r) f.rubriques.push((r = { rubrique: it.rubrique, groupe: it.groupe, ordre: it.rubrique_ordre, items: [] }));
    r.items.push(it);
  }
  return Object.values(feuilles)
    .sort((a, b) => a.feuille - b.feuille)
    .map((f) => ({ ...f, rubriques: f.rubriques.sort((a, b) => a.ordre - b.ordre).map((r) => ({ ...r, items: r.items.sort((a, b) => a.ordre - b.ordre) })) }));
}

export function telecharger(nom, contenu, type = 'application/json') {
  const blob = new Blob([contenu], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
