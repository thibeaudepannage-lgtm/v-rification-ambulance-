# VSAV 082 – Décisions validées
- Centre : Sapeurs-Pompiers d'Épieds-en-Beauce (logo : assets/logo.png)
- Hébergement : Vercel + base Neon (Postgres), région Europe. Auth codée maison.
- Admin : Thibaud (gère agents + listes)
- Chefs de centre : Fabrice, Thibaud — code personnel chacun
- Responsables pharmacie : David, Clotilde — code personnel chacun
- Agents : scan QR → clic sur son nom (pas de code), liste gérée par l'admin, téléphones perso (nom mémorisé)
- Listes modifiables par : admin + pharmacie (QR codes inchangés)
- * = soumis à DLU (date de péremption) ; ** = vérifier le fonctionnement
- OPTC : date de mise en service, échéance +3 mois, alertes comme DLU
- Gants jetables : 1 boîte par taille (S, M, L, XL)
- Les 2 feuilles d'une fonction sont obligatoires pour valider
- Fréquence : hebdomadaire, alerte chefs de centre si fonction non vérifiée depuis 7 jours
- Alertes : dans l'application uniquement (badge), pas de push ni email
- Agents ne voient pas leur historique ; anomalie en cours affichée à l'agent suivant
- Pas de champ Équipe
- Péremption : vert / orange (<30 j) / rouge (dépassée)

## Qui reçoit quoi
- Chefs de centre (Fabrice, Thibaud) : TOUT — toutes les vérifications, stats, anomalies + leurs statuts, alertes péremption J-30 et dépassées, alertes OPTC, alerte « fonction non vérifiée depuis 7 jours ».
- Pharmacie (David, Clotilde) : UNIQUEMENT les alertes péremption (J-30, dépassée, OPTC) et les problèmes (manquant, cassé, défectueux). Ils passent les statuts À traiter → Pris en compte → Traité. Pas d'accès aux stats ni à l'historique des agents.
