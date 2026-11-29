// Référentiel initial du matériel – VSAV 082
// Retranscrit fidèlement des 6 feuilles officielles (photos dans referentiel/photos).
// Drapeaux : '*' = soumis à DLU (date de péremption), '**' = vérifier le fonctionnement,
//            'mes3' = date de mise en service, échéance 3 mois (boîtes OPTC).
// Les identifiants (id) sont PERMANENTS : ne jamais les renommer une fois en production.

const FONCTIONS = {
  conducteur: 'CONDUCTEUR',
  'chef-agres': "CHEF D'AGRÈS",
  equipier: 'ÉQUIPIER',
};

const SHEETS = [
  // ───────────── CONDUCTEUR ─────────────
  { f: 'conducteur', feuille: 1, groupe: 'CONTRÔLE DU VÉHICULE', rubriques: [
    ['MÉCANIQUE', [
      ['Niveau huile moteur'],
      ['Niveau liquide de refroidissement'],
      ['Niveau de lave glace'],
      ['Niveau carburant > 3/4'],
      ['Projecteur AV/AR'],
      ['Éclairage AV/AR/LAT'],
      ['Éclairage cellule'],
      ['Éclairage zones D/G'],
      ['Gyrophare'],
      ['Klaxon et 2 tons'],
      ['Avertisseur sonore de marche arrière'],
      ['État général de la carrosserie'],
      ['État des pneumatiques'],
    ]],
    ['CABINE', [
      ['Coupe ceinture', 1],
      ['GHV', 3],
      ['Projecteur portatif', 1],
      ['GPS', 1],
      ['Gel hydroalcoolique', 1],
      ['OFD (Porte passager)', 1],
    ]],
    ['BOÎTE À GANTS', [
      ['Pochette Docs. Admin. du véhicule', 1],
      ['Carnet de désinfection', 1],
      ['Fiches TANIT (Rangement du haut)', 6],
      ['Holdster radio', 1],
      ['Carnet fiches bilans', 1],
    ]],
    ['LUTIN ADMINISTRATIF', [
      ['Fiches de refus de transport'],
      ["Fiches de signalement d'un logement potentiellement indigne"],
      ['Fiches individuelles de signalement des incidents et agressions'],
      ['Mémento Radio'],
    ]],
    ['PORTE LATÉRALE GAUCHE', [
      ['Cônes de LUBEC', 5],
      ['Cales de roues en PVC', 2],
      ['Extincteur 6kg', 1],
      ['Triangles de pré signalisation', 2],
      ['Trousse à outil', 1],
      ['Valise stop airbag (2 protections)', 1],
      ["Bouteille d'eau", 1],
      ['Harnais Brancard Pédiatrique', 1],
      ['Jeu de chaînes à neige', 1],
      ['Paire de gants isolants', 1],
      ['Paire de gants de déblais', 2],
      ['Flacons 1553/1556', 1],
      ['Casque F2', 1],
    ]],
  ]},
  { f: 'conducteur', feuille: 2, groupe: 'CELLULE', rubriques: [
    ['CELLULE', [
      ['Brancard avec son matelas', 1],
      ['Support brancard', 1],
      ['Plan dur', 1],
      ['Brancard cuillère', 1],
      ["Pompe à vide d'air", 1],
      ['Chaise de transport', 1],
      ['Sac de colliers cervicaux (3 multi-tailles adulte, 2 multi-tailles enfant, 1 immobilisateur de tête, 2 bloqueurs de tête)', 1],
      ['Valise "Section de membres"', 1, '*'],
      ['Valise "brûlures" Burnshield', 1, '*'],
      ['Sac d\'attelles "Aluform"', 1],
      ['Attelle à traction', 1],
      ['A.C.T', 1],
      ['M.I.D', 1],
      ['GHV Observateur', 1],
      ['L.S.U + sonde adulte et pédia', 1, '*+**'],
      ['Bouteille O2 15L', 1, '**'],
      ['Bouteille O2 5L', 2, '**'],
    ]],
  ]},

  // ───────────── CHEF D'AGRÈS ─────────────
  { f: 'chef-agres', feuille: 1, groupe: 'CELLULE', rubriques: [
    ['ÉTAGÈRE ARRIÈRE GAUCHE', [
      ['Sangles rouges', 3],
      ['Harnais de chaise', 1],
      ['Sangles noires', 3],
    ]],
    ['ÉTAGÈRE ARRIÈRE DROITE', [
      ['BAVU Pédia/Nourrisson', 1],
      ['BAVU Préma <2.5kg', 1],
    ]],
    ['ÉTAGÈRE MILIEU GAUCHE 1', [
      ['Tenue COVID', 4],
      ['Masque FFP2', 9],
    ]],
    ['ÉTAGÈRE MILIEU DROITE', [
      ['BAVU Adulte', 1],
    ]],
    ['ÉTAGÈRE MILIEU GAUCHE 2', [
      ['Twin pump', 1],
      ['Tenue papier', 4],
    ]],
    ['ÉTAGÈRE AVANT DROITE', [
      ['Vomix', 3],
      ['Haricot jetable', 3],
      ['Haricot plastique', 1],
    ]],
    ['ÉTAGÈRE AVANT GAUCHE', [
      ['Chlorure de sodium 0,9% 500 ml', 6, '*'],
    ]],
    ['CAPUCINE', [
      ['Portoire souple', 1],
      ["Housse d'ensevelissement", 2],
      ['Couverture bactériostatique', 1],
      ['Urinoir', 1],
      ['Bassin', 1],
    ]],
  ]},
  { f: 'chef-agres', feuille: 2, groupe: 'CELLULE (suite)', rubriques: [
    ['COMPARTIMENT VITRÉ CÔTÉ GAUCHE', [
      ['Gel hydroalcoolique', 1],
      ['Boîte de gants jetables – taille S', 1],
      ['Boîte de gants jetables – taille M', 1],
      ['Boîte de gants jetables – taille L', 1],
      ['Boîte de gants jetables – taille XL', 1],
      ['Draps à usage unique', 3],
      ['Rouleau Essuie tout', 1],
    ]],
    ['COFFRES DÉCHETS', [
      ['Boîte OPTC 1L (max 3 mois)', 1, 'mes3'],
      ['Poubelle DASRI', 1],
      ['Poubelle divers', 1],
    ]],
    ['BUREAU', [
      ['Tablette numérique', 1],
      ['Téléphone', 1],
      ["Feuilles dans l'imprimante"],
    ]],
  ]},

  // ───────────── ÉQUIPIER ─────────────
  { f: 'equipier', feuille: 1, groupe: 'SACOCHES', rubriques: [
    ['SACOCHE NOIRE', [
      ['Pochette glycémie', 1],
      ['Lecteur de glycémie + piles', 1, '**'],
      ['Auto-piqueur', 10],
      ['Bandelette', 10, '*'],
      ['Ampoule de glucose 3g 10ml', 2, '*'],
      ['Biseptine', 1, '*'],
      ['Compresses stériles', 1, '*'],
      ['Saturomètre + piles', 1, '**'],
      ['Tensiomètre', 1, '**'],
      ['Stéthoscope', 1, '**'],
      ['Brassard', 4],
      ['Thermomètre électronique', 1, '**'],
      ['Thermomètre manuel', 1, '**'],
      ['Protection sonde thermo.man', 8],
    ]],
    ['SACOCHE VERTE', [
      ['Biseptine', 1, '*'],
      ['Bétadine', 10, '*'],
      ['Chlorure de sodium 45ml', 2, '*'],
      ['Dacryoserum', 5, '*'],
      ['Compresses stériles', 5, '*'],
      ['Clamp ombilical', 2, '*'],
      ['Bande de gaze 5cm', 2, '*'],
      ['Bande de gaze 10cm', 2, '*'],
      ['Compresse oculaire', 4, '*'],
      ['Ciseaux JESCO', 1],
      ['Sparadrap', 1],
      ['Tubulaire tête', 5],
      ['Tubulaire doigt', 5],
    ]],
    ['SACOCHE BLEUE', [
      ['Masque O2 Adulte', 2, '*'],
      ['Masque O2 Pédia', 2, '*'],
      ['Lunette O2 Adulte', 1, '*'],
      ["Réceptacle d'aspiration LSU", 1, '*'],
      ['Canule YANKAUER Adulte', 1, '*'],
      ['Sac D.A.S.R.I', 2],
      ['Masque antiprojection', 2],
      ['Masque chirurgicaux', 5],
      ['Masque FFP2', 3],
    ]],
    ['SACOCHE JAUNE (noir2)', [
      ['Écharpes', 2],
      ['Couverture de survie', 1],
      ['Pansement absorbant stérile 15x20cm', 1, '*'],
      ['Pansement absorbant stérile 20x25cm', 1, '*'],
      ['Pansement absorbant non stérile 15x20cm', 5],
      ['Pansement absorbant non stérile 20x25cm', 5],
      ['Champ stérile 45x75cm', 1, '*'],
      ['Champ stérile 75x90cm', 1, '*'],
    ]],
    ['SACOCHE ROUGE', [
      ['CHUT', 1, '*'],
      ['Garrot tourniquet', 4],
    ]],
  ]},
  { f: 'equipier', feuille: 2, groupe: 'TIROIRS CELLULE', rubriques: [
    ['TIROIR 1 (haut)', [
      ['Boîte de masque chirurgicaux', 1],
      ['Paire de surbottes', 3],
      ['Tenue grippe', 1],
      ['Paire de lunettes', 3],
      ['Masque FFP', 6],
    ]],
    ['TIROIR 2', [
      ['Dacryoserum', 5, '*'],
      ['Biseptine', 2, '*'],
      ['Bétadine', 10, '*'],
      ['Miniversol Nacl 0,9%', 2, '*'],
      ['Bande de gaze 10cm', 3, '*'],
      ['Bande de gaze 5cm', 3, '*'],
      ['Paire de ciseau JESCO', 1],
      ['Compresse oculaire', 2, '*'],
      ['Sparadrap', 2],
      ['Boîte de filet tubulaire Tête et doigt', 2],
      ['Paquet de compresses', 10, '*'],
      ['Champ stérile 45x75 cm', 2, '*'],
      ['Champ stérile 75x90 cm', 2, '*'],
      ['Pansement absorbant 20x25 cm', 1, '*'],
      ['Pansement absorbant 15x20 cm', 1, '*'],
    ]],
    ['TIROIR 3', [
      ['Sac D.A.S.R.I', 3],
      ['Masque O2 Adulte', 2, '*'],
      ['Masque O2 Pédia', 2, '*'],
      ['Lunette O2 Adulte', 1],
      ['Masque à visière', 4],
      ['Receptal LSU', 1],
      ['Canule Yankauer Adulte', 1],
    ]],
    ['TIROIR 4', [
      ['CHUT', 1, '*'],
      ['Garrot', 2],
    ]],
    ['TIROIR 5', [
      ['Pansement non stérile 20x25cm', 5],
      ['Pansement non stérile 15x20cm', 6],
      ['Couverture de survie', 2],
      ['Écharpes', 4],
    ]],
    ['TIROIR DSA', [
      ['DSA', 1],
      ["Jeu d'électrodes adulte", 1],
      ["Jeu d'électrodes Pédia", 1],
      ['Rasoir manuel', 1],
      ['Compresse', 1],
    ]],
  ]},
  { f: 'equipier', feuille: 2, groupe: 'SAC PROMPT SECOURS', rubriques: [
    ['SAC PROMPT SECOURS – RANGEMENT LAT. DROITE', [
      ['Poche de chlorure de sodium 0,9% 500ml', 2, '*'],
      ['BAVU Adulte', 1],
    ]],
    ['SAC PROMPT SECOURS – RANGEMENT LAT. GAUCHE', [
      ['BAVU Préma < 2,5kg', 1],
      ['BAVU Pédia/Nourrisson', 1],
      ['Masque enfant T2', 1],
      ['Canules de Guedel', 4],
      ['Détecteur de CO (accroché au sac)', 1],
    ]],
    ['SAC PROMPT SECOURS – RANGEMENT HAUT', [
      ['Collecteur OPTC 0,4L (3 mois max)', 1, 'mes3'],
      ['Sac D.A.S.R.I', 2],
      ['Couverture de survie', 1],
      ['Bâche noire', 1],
    ]],
  ]},
];

const PREFIX = { conducteur: 'COND', 'chef-agres': 'CA', equipier: 'EQ' };

export function buildItems() {
  const items = [];
  const counters = {};
  let ordreRubrique = {};
  for (const sheet of SHEETS) {
    for (const [rubrique, lignes] of sheet.rubriques) {
      const key = sheet.f;
      ordreRubrique[key] = (ordreRubrique[key] || 0) + 1;
      for (const [libelle, qte, flags = ''] of lignes) {
        counters[key] = (counters[key] || 0) + 1;
        const n = counters[key];
        items.push({
          id: `${PREFIX[key]}-${String(n).padStart(3, '0')}`,
          fonction: key,
          feuille: sheet.feuille,
          groupe: sheet.groupe,
          rubrique,
          rubrique_ordre: ordreRubrique[key],
          ordre: n,
          libelle,
          quantite: qte ?? null,
          dlu: flags.includes('*') && !/^\*\*$/.test(flags),
          fonctionnement: flags.includes('**'),
          mise_en_service_mois: flags === 'mes3' ? 3 : null,
        });
      }
    }
  }
  return items;
}

export { FONCTIONS };
