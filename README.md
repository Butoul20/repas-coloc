# Popote de la coloc

Appli web (téléphone) pour la coloc : on choisit les repas de la semaine (ou on coche parmi 10 idées), la liste de courses se calcule toute seule, le Tiny PC remplit le panier Leclerc Drive dès qu'on le demande, chacun reçoit une notification quand il est prêt, puis on suit les recettes étape par étape.

Site : https://butoul20.github.io/repas-coloc/

## Parcours
1. **Idées** : « Proposer 10 recettes » (variées, sans ce qu'on a mangé ces 3 dernières semaines). Chacun coche ce qui lui fait envie, 🔄 pour en changer une, puis « Ajouter au menu les cochées ».
2. **Recettes** : tout le catalogue, `+` pour ajouter au menu, **+ Recette** pour en créer une (voir [FORMAT-RECETTE.md](FORMAT-RECETTE.md) ; avec l'aide de Claude, photo facultative).
3. **Semaine** : jour, nombre de personnes, ✅ fait.
4. **Courses** : cocher ce qu'on a déjà, ajouter des articles **en plus** (petit-déj, maison…), puis « Demander le panier Leclerc Drive ».
5. Le Tiny PC remplit le panier en quelques minutes ; notification « Panier prêt à payer » avec le total et les articles remplacés ou introuvables.
6. Matthieu paie sur Leclerc Drive, puis « C'est commandé » avec le créneau de retrait (notification), puis « Courses récupérées ».

## Fonctionnement
- `data/recettes.json` : le catalogue (ingrédients pour 1 personne, étapes, photo) ; `images/` : photos (Wikimedia Commons, crédit sur chaque fiche).
- État partagé sur la branche **`etat`** : `data/etat.json` (menu, idées, courses, suivi du panier), `data/recettes-coloc.json` et `images-coloc/` (recettes de la coloc). Chaque modification depuis l'appli est un commit sur cette branche.
- Lecture publique. Écriture : clé GitHub à droits limités (Contents en écriture sur ce repo seulement), transmise par lien `…/repas-coloc/#cle=…&ntfy=…` puis gardée dans le téléphone.
- Panier automatique : `outils/panier-auto.sh` en cron sur le Tiny PC (un appel GitHub toutes les 5 min ; Claude n'est lancé qu'une fois par demande).
- Notifications : GitHub Action → ntfy.sh (appli **ntfy**, s'abonner au sujet donné par Matthieu).
- Essais en local : `python3 outils/serveur-test.py <dossier> 8791`.
