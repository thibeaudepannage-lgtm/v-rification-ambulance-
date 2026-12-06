import pg from 'pg';
import { buildItems } from './referentiel.js';
import { QUESTIONS } from './questions-ssuap.js';

const { Pool } = pg;

// Les dates (type DATE) restent des chaînes 'YYYY-MM-DD' (pas de décalage de fuseau).
pg.types.setTypeParser(1082, (v) => v);
// COUNT(*) renvoie bigint -> nombre JS
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

let pool;
export function getPool() {
  if (!pool) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error('DATABASE_URL manquant');
    const local = /localhost|127\.0\.0\.1/.test(url);
    pool = new Pool({
      connectionString: url,
      ssl: local ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }
  return pool;
}

export async function q(text, params) {
  const r = await getPool().query(text, params);
  return r.rows;
}

export async function tx(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const res = await fn((text, params) => client.query(text, params).then((r) => r.rows));
    await client.query('COMMIT');
    return res;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS comptes (
  id text PRIMARY KEY,
  nom text NOT NULL,
  role text NOT NULL,
  admin boolean NOT NULL DEFAULT false,
  code_hash text,
  echecs int NOT NULL DEFAULT 0,
  bloque_jusqu_a timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS agents (
  id uuid PRIMARY KEY,
  nom text NOT NULL,
  prenom text NOT NULL,
  actif boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS items (
  id text PRIMARY KEY,
  fonction text NOT NULL,
  feuille int NOT NULL,
  groupe text,
  rubrique text NOT NULL,
  rubrique_ordre int NOT NULL DEFAULT 0,
  ordre int NOT NULL DEFAULT 0,
  libelle text NOT NULL,
  quantite int,
  dlu boolean NOT NULL DEFAULT false,
  fonctionnement boolean NOT NULL DEFAULT false,
  mise_en_service_mois int,
  actif boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS verifications (
  id uuid PRIMARY KEY,
  agent_id uuid,
  agent_nom text NOT NULL,
  fonction text NOT NULL,
  debut timestamptz,
  fin timestamptz NOT NULL,
  recu_at timestamptz NOT NULL DEFAULT now(),
  resultat text NOT NULL,
  nb_conformes int NOT NULL DEFAULT 0,
  nb_manquants int NOT NULL DEFAULT 0,
  nb_defectueux int NOT NULL DEFAULT 0,
  observations text,
  lignes jsonb NOT NULL,
  device_id text
);
CREATE INDEX IF NOT EXISTS verifications_fin_idx ON verifications (fin);
CREATE TABLE IF NOT EXISTS anomalies (
  id uuid PRIMARY KEY,
  verification_id uuid,
  item_id text,
  fonction text NOT NULL,
  rubrique text,
  libelle text NOT NULL,
  type text NOT NULL CHECK (type IN ('manquant','casse','defectueux')),
  quantite_attendue int,
  quantite_presente int,
  commentaire text,
  agent_id uuid,
  agent_nom text,
  signale_at timestamptz NOT NULL,
  recu_at timestamptz NOT NULL DEFAULT now(),
  statut text NOT NULL DEFAULT 'a_traiter' CHECK (statut IN ('a_traiter','pris_en_compte','traite')),
  statut_at timestamptz,
  statut_par text,
  confirmations int NOT NULL DEFAULT 0,
  derniere_confirmation_at timestamptz
);
CREATE INDEX IF NOT EXISTS anomalies_statut_idx ON anomalies (statut);
ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS quantite_remise int NOT NULL DEFAULT 0;
ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS rearme boolean NOT NULL DEFAULT false;
ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS precedent_agent text;
ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS precedent_at timestamptz;
ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS precedent_etat text;
ALTER TABLE verifications ADD COLUMN IF NOT EXISTS nb_rearmes int NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS anomalies_historique (
  id uuid PRIMARY KEY,
  anomalie_id uuid NOT NULL,
  compte_id text,
  compte_nom text,
  ancien_statut text,
  nouveau_statut text NOT NULL,
  at timestamptz NOT NULL,
  commentaire text,
  recu_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS peremptions (
  id uuid PRIMARY KEY,
  item_id text NOT NULL,
  libelle text NOT NULL,
  fonction text NOT NULL,
  rubrique text,
  type text NOT NULL DEFAULT 'dlu' CHECK (type IN ('dlu','mise_en_service')),
  date_peremption date NOT NULL,
  date_mise_en_service date,
  quantite int,
  agent_id uuid,
  agent_nom text,
  saisi_at timestamptz NOT NULL,
  verification_id uuid,
  actif boolean NOT NULL DEFAULT true,
  retire_at timestamptz,
  retire_par text,
  vu_orange_at timestamptz,
  vu_orange_par text,
  vu_rouge_at timestamptz,
  vu_rouge_par text
);
CREATE TABLE IF NOT EXISTS journal (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  compte_id text,
  compte_nom text,
  action text NOT NULL,
  details jsonb
);
CREATE TABLE IF NOT EXISTS sync_ops (
  id uuid PRIMARY KEY,
  type text NOT NULL,
  recu_at timestamptz NOT NULL DEFAULT now(),
  resultat text
);
CREATE TABLE IF NOT EXISTS quiz_questions (
  id uuid PRIMARY KEY,
  fonction text,
  question text NOT NULL,
  choix jsonb NOT NULL,
  bonne_reponse int NOT NULL,
  correction text,
  source text,
  actif boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE quiz_questions ADD COLUMN IF NOT EXISTS theme text;
CREATE UNIQUE INDEX IF NOT EXISTS quiz_questions_code_idx ON quiz_questions (code);
CREATE TABLE IF NOT EXISTS quiz_reponses (
  id uuid PRIMARY KEY,
  question_id uuid NOT NULL,
  agent_id uuid,
  verification_id uuid,
  reponse int,
  correct boolean,
  at timestamptz NOT NULL
);
ALTER TABLE quiz_reponses ADD COLUMN IF NOT EXISTS agent_nom text;
ALTER TABLE quiz_reponses ADD COLUMN IF NOT EXISTS fonction text;
CREATE TABLE IF NOT EXISTS services (
  id text PRIMARY KEY,
  nom text NOT NULL,
  actif boolean NOT NULL DEFAULT true,
  ordre int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE comptes DROP CONSTRAINT IF EXISTS comptes_role_check;
ALTER TABLE comptes ADD COLUMN IF NOT EXISTS service_id text;
ALTER TABLE comptes ADD COLUMN IF NOT EXISTS actif boolean NOT NULL DEFAULT true;
ALTER TABLE items ADD COLUMN IF NOT EXISTS service_id text;
ALTER TABLE anomalies ADD COLUMN IF NOT EXISTS service_id text;
ALTER TABLE peremptions ADD COLUMN IF NOT EXISTS notif_orange_at timestamptz;
ALTER TABLE peremptions ADD COLUMN IF NOT EXISTS notif_rouge_at timestamptz;
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint text PRIMARY KEY,
  compte_id text NOT NULL,
  sub jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
`;

const COMPTES = [
  ['thibaud', 'Thibaud', 'chef', true, null],
  ['fabrice', 'Fabrice', 'chef', false, null],
  ['david', 'David', 'service', false, 'pharmacie'],
  ['clotilde', 'Clotilde', 'service', false, 'pharmacie'],
];

let ready;
export function ensureSchema() {
  if (!ready) {
    ready = (async () => {
      await q(SCHEMA);
      // Services (Pharmacie, Remise…) : les membres reçoivent les signalements de leur service
      await q(`INSERT INTO services (id, nom, ordre) VALUES ('pharmacie','Pharmacie',1), ('remise','Remise',2) ON CONFLICT (id) DO NOTHING`);
      // Anciens comptes « pharmacie » → membres du service Pharmacie
      await q(`UPDATE comptes SET role = 'service', service_id = coalesce(service_id, 'pharmacie') WHERE role = 'pharmacie'`);
      for (const [id, nom, role, admin, serviceId] of COMPTES) {
        await q(
          `INSERT INTO comptes (id, nom, role, admin, service_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
          [id, nom, role, admin, serviceId]
        );
      }
      await q(
        `INSERT INTO settings (key, value) VALUES
          ('centre', '"Sapeurs-Pompiers d''Épieds-en-Beauce"'),
          ('vehicule', '"VSAV 082"'),
          ('module_questions', 'false'),
          ('alerte_jours_sans_verif', '7'),
          ('alerte_peremption_jours', '30')
         ON CONFLICT (key) DO NOTHING`
      );
      // Banque de QCM : ajoute seulement les nouvelles questions (jamais de modification des existantes)
      const vals = [];
      const params = [];
      QUESTIONS.forEach((x, i) => {
        const b = i * 8;
        const ph = Array.from({ length: 8 }, (_, k) => '$' + (b + k + 1)).join(',');
        vals.push('(gen_random_uuid(),' + ph + ')');
        params.push(x.code, x.fonction, x.theme, x.question, JSON.stringify(x.choix), x.bonne_reponse, x.correction, x.source);
      });
      if (vals.length)
        await q(
          'INSERT INTO quiz_questions (id, code, fonction, theme, question, choix, bonne_reponse, correction, source) VALUES ' +
            vals.join(',') + ' ON CONFLICT (code) DO NOTHING',
          params
        );
      const [{ n }] = await q(`SELECT count(*) AS n FROM items`);
      if (n === 0) {
        for (const it of buildItems()) {
          await q(
            `INSERT INTO items (id, fonction, feuille, groupe, rubrique, rubrique_ordre, ordre, libelle, quantite, dlu, fonctionnement, mise_en_service_mois)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
            [it.id, it.fonction, it.feuille, it.groupe, it.rubrique, it.rubrique_ordre, it.ordre, it.libelle, it.quantite, it.dlu, it.fonctionnement, it.mise_en_service_mois]
          );
        }
      }
      // Rattachement du matériel aux services : rubrique MÉCANIQUE → Remise, le reste → Pharmacie
      await q(`UPDATE items SET service_id = CASE WHEN rubrique = 'MÉCANIQUE' THEN 'remise' ELSE 'pharmacie' END WHERE service_id IS NULL`);
      await q(`UPDATE anomalies a SET service_id = i.service_id FROM items i WHERE a.item_id = i.id AND a.service_id IS NULL`);
      await q(`UPDATE anomalies SET service_id = 'pharmacie' WHERE service_id IS NULL`);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}
