# Popote de la coloc : consignes pour Claude

## État partagé (branche `etat`)
- `data/etat.json` : `repas` (menu), `propositions` (idées : `ids`, `choix` {id: [prénoms]}), `historique`, `courses` :
  `statut` (liste → panier_demande → en_cours → panier_pret → commande → recupere), `coches` (déjà à l'appart),
  `extras` (articles en plus : `n`, `q`, `cat`, `par`), `demande`, `panier` (`total`, `articles` : pour, produit, qte, prix, etat ok|remplace|introuvable|indispo), `note`, `erreur`, `retrait` (`le`, `heure`), `recupere`.
- `data/recettes-coloc.json` : recettes ajoutées depuis l'appli (même schéma que `data/recettes.json`, plus `auteur`, `ajoute`) ; photos dans `images-coloc/`.
- Lire / écrire : `outils/etat.py` (via `gh api`, relit et réessaie en cas de conflit). Ne jamais réécrire tout le fichier à la main sans relire juste avant.

## Remplir le panier Leclerc Drive
Automatique : `outils/panier-auto.sh` (cron du Tiny PC, toutes les 5 min) voit `statut = panier_demande`, passe en `en_cours`,
lance `claude -p` avec `outils/PROMPT-PANIER.md` et la liste de `outils/etat.py liste`, puis enregistre le résultat (`panier_pret`) ou une `erreur`.
Une demande en erreur n'est pas relancée : la coloc clique « Relancer » dans l'appli.
Journaux : `~/logs/popote/`.

À la main (« fais le panier ») : même méthode que `outils/PROMPT-PANIER.md`, puis `python3 outils/etat.py resultat <fichier.json>`.
Ne jamais payer ni retirer d'article du panier : Matthieu valide et paie lui-même.

## Notifications
GitHub Action `.github/workflows/notifier.yml` (sur la branche `etat`) → `outils/notifier.py` → ntfy.sh, sujet dans le secret `NTFY_TOPIC`.
Ne jamais écrire le sujet ntfy dans le repo (public).

## Ajouter des recettes
- Par la coloc : bouton « + Recette » de l'appli (format texte ci-dessous, photo facultative et libre).
- Par Claude au catalogue : écrire les recettes au format texte dans `outils/nouvelles-recettes-*.txt` (blocs séparés par `---`, ligne `Photo cherchée : …` pour la photo),
  `bun outils/importer.js` pour vérifier, puis les ajouter à `data/recettes.json` avec leur photo dans `images/<id>.jpg` (n'importe quelle source, crédit si connu).
- Format texte : voir `FORMAT-RECETTE.md` (lu par `format.js`). Quantités pour « Pour : N » personnes, ramenées à 1 personne dans le JSON.
- Noms d'ingrédients : reprendre ceux qui existent déjà (« Oignon », « Blanc de poulet »…) pour que la liste de courses se regroupe.

## Propositions
« Propose des recettes » : écrire `propositions = {le, par: "Claude", ids: [10 ids], choix: {}}` dans `etat.json` (variées, pas mangées depuis 3 semaines, voir `historique`). L'appli le fait aussi toute seule (onglet Idées).

## Essais
`python3 outils/serveur-test.py <dossier> 8791` puis http://localhost:8791/#cle=test : l'appli parle à une fausse API GitHub, le vrai menu n'est pas touché.
