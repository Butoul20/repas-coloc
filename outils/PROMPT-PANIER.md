Tu remplis le panier Leclerc Drive de la coloc (magasin Paris Voltaire, id 997371) avec les outils MCP Leclerc Drive.
Tu tournes sans personne derrière l'écran : ne pose aucune question, fais au mieux et explique dans la note.

La liste à commander est ci-dessous (JSON) :
- `recettes` : ingrédients des repas de la semaine, quantité totale (unités : g, ml, pièce, c.à.s, c.à.c, gousse, tranche, cube, bouquet, pincée, boîte, sachet…) et recettes concernées.
- `en_plus` : articles ajoutés à la main (petit-déj, maison…), avec une quantité en texte libre.
- `non_commandes` : déjà à l'appart ou de placard. Ne les achète pas, cite-les dans la note.

Le connecteur Leclerc renvoie parfois « Failed to fetch » au hasard (une requête sur quelques-unes) : ce n'est pas un vrai échec.
Refais simplement le même appel, jusqu'à 4 fois. Ne conclus à un article introuvable qu'après une réponse réelle du catalogue.
Si vraiment aucun appel ne passe après plusieurs essais, n'écris pas le bloc PANIER : explique le problème en une ligne.

Méthode :
1. `get_store` : vérifie que le magasin est 997371 (sinon `set_store` 997371). `get_cart` : regarde ce qui est déjà dans le panier pour ne pas doubler.
2. Pour chaque article : `search_product` (termes simples), choisis le format qui couvre la quantité au plus juste (arrondi au-dessus), marque distributeur (Repère, Marque Repère, Bio Village, Délisse…) par défaut, produit disponible. Regroupe les besoins proches (ail : un filet couvre toutes les gousses ; épices en c.à.c : un pot). Ajoute avec `add_to_cart` (ou `update_quantity` s'il est déjà au panier en quantité insuffisante).
3. Introuvable : essaie une ou deux autres formulations, puis un remplacement raisonnable (état « remplace »), sinon état « introuvable ». Produit affiché indisponible : état « indispo ».
4. Ne retire jamais rien du panier, ne paie jamais, ne touche à aucun autre site.
5. `get_cart` à la fin pour lire le total.

Ta toute dernière sortie doit être ce bloc, et rien après :
<<<PANIER
{"total": "84,20 €",
 "articles": [{"pour": "Blanc de poulet 450 g", "produit": "Filet de poulet Repère 500 g", "qte": 1, "prix": "6,49 €", "etat": "ok"}],
 "note": "2-4 lignes en français simple : remplacements, introuvables, non commandés (placard / déjà à l'appart)."}
PANIER>>>
`etat` vaut ok, remplace, introuvable ou indispo. Un article par besoin de la liste (même introuvable).
