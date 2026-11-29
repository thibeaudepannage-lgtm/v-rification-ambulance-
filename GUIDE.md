# VSAV 082 – Guide de mise en ligne et d'utilisation

## 1. Mise en ligne (une seule fois, ~30 min)

1. **GitHub** : créer un dépôt privé `vsav082` et y envoyer ce dossier.
2. **Vercel** → *Add New… → Project* → importer le dépôt `vsav082` (Vercel détecte Vite tout seul).
3. **Base de données** : dans le projet Vercel → onglet *Storage* → *Create Database* → **Neon (Postgres)**,
   région **Europe (Frankfurt)** → *Connect*. Vercel ajoute automatiquement `DATABASE_URL`.
4. **Variables d'environnement** (*Settings → Environment Variables*) :
   | Nom | Valeur |
   |---|---|
   | `AUTH_SECRET` | une longue phrase secrète au hasard (40 caractères ou plus) |
   | `SETUP_KEY` | une clé d'installation choisie par vous (sert une seule fois) |
5. *Deployments* → **Redeploy**. Les tables et les 185 matériels se créent automatiquement au premier accès.
6. Ouvrir l'adresse du site → bandeau « Installation non terminée » → saisir `SETUP_KEY`
   puis les codes (4 à 8 chiffres) de **Thibaud, Fabrice, David, Clotilde**.
7. Se connecter en **Chef de centre → Thibaud** → *Administration* :
   - *Agents* : ajouter tous les agents (NOM + Prénom) ;
   - *QR codes* : télécharger / imprimer les 3 QR codes et les coller dans le VSAV.

> ⚠️ Les QR codes contiennent l'adresse du site. Gardez la même adresse Vercel
> (ou ajoutez votre propre nom de domaine **avant** d'imprimer les QR codes).

## 2. Installation sur les téléphones (chaque agent, avec Internet)

- **Android (Chrome)** : ouvrir le site → menu ⋮ → *Installer l'application*.
- **iPhone (Safari)** : ouvrir le site → bouton Partager → *Sur l'écran d'accueil*.
- Ouvrir une fois l'application avec Internet : les listes sont téléchargées. Ensuite tout marche **sans réseau**.

## 3. Utilisation au quotidien

- **Agents** : ouvrir l'appli → *Scanner le QR code* (ou toucher la fonction) → choisir son nom (1ʳᵉ fois)
  → 1 touche par matériel conforme, *Manquant* / *Défectueux* (+ Cassé) si besoin, dates de péremption
  pour les produits DLU → *Récapitulatif* → *Valider*.
  Sans réseau : la vérification reste sur le téléphone et part toute seule au retour du réseau
  (sur iPhone : à la prochaine ouverture de l'appli avec du réseau).
- **Pharmacie (David, Clotilde)** : onglet *Signalements* → « Pris en compte » puis « Traité » ;
  onglet *Péremptions* : produits périmés (rouge) et J-30 (orange).
- **Chefs de centre (Thibaud, Fabrice)** : tableau de bord, statistiques par mois/agent, historique,
  suivi de toutes les anomalies (consultation seule).

## 4. Règles de fiabilité (déjà en place)

- Rien n'est effacé du téléphone tant que le serveur n'a pas confirmé la réception.
- Chaque envoi a un identifiant unique → aucun doublon, même si un envoi est répété.
- Une vérification n'est jamais modifiée ni remplacée ; une anomalie traitée reste consultable.
- Conflits de statut : un statut ne peut qu'avancer (À traiter → Pris en compte → Traité).
- Un matériel déjà signalé et non traité n'est pas re-signalé en double (compteur « re-signalé »).
- Sauvegarde : automatique chez Neon + export JSON/CSV dans *Administration → Sauvegarde*.

## 5. Développement / tests

```bash
npm install
npm run build
DATABASE_URL=postgres://… AUTH_SECRET=… SETUP_KEY=… npm start      # http://localhost:4173
node tests/e2e.mjs                                                  # 49 contrôles automatiques
```

Module « Questions pompier » : tables `quiz_questions` / `quiz_reponses` prêtes, interrupteur dans
*Administration → Paramètres*. Les questions seront créées à partir des documents officiels transmis.
