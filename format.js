"use strict";
// Format texte des recettes Popote : lecture (texte → recette) et écriture (recette → texte).
// Utilisé par l'appli (navigateur) et par outils/importer.js (bun).
//
// Exemple :
//   Titre : Curry de poulet au lait de coco
//   Pour : 4
//   Temps : 30
//   Difficulté : Facile
//   Tags : Poulet, Épicé
//   Photo : https://exemple.fr/photo.jpg        (facultatif)
//   Ingrédients :
//   - 600 g blanc de poulet
//   - 400 ml lait de coco
//   - 2 oignons
//   - 1 c.à.s huile d'olive (placard)
//   - sel (placard)
//   Étapes :
//   1. Émince l'oignon…
//   2. …

(function (racine) {
  const UNITES = [
    // [unité affichée, variantes acceptées (minuscules), facteur]
    ["g", ["g", "gr", "gramme", "grammes"], 1],
    ["g", ["kg", "kilo", "kilos", "kilogramme", "kilogrammes"], 1000],
    ["ml", ["ml", "millilitre", "millilitres"], 1],
    ["ml", ["cl", "centilitre", "centilitres"], 10],
    ["ml", ["dl", "décilitre", "décilitres"], 100],
    ["ml", ["l", "litre", "litres"], 1000],
    ["c.à.s", ["c.à.s", "c.a.s", "cas", "c. à s.", "càs", "cs", "cuillère à soupe", "cuillères à soupe", "cuil. à soupe", "c à s", "c.s"], 1],
    ["c.à.c", ["c.à.c", "c.a.c", "cac", "c. à c.", "càc", "cc", "cuillère à café", "cuillères à café", "cuil. à café", "c à c", "c.c"], 1],
    ["gousse", ["gousse", "gousses"], 1],
    ["tranche", ["tranche", "tranches"], 1],
    ["cube", ["cube", "cubes"], 1],
    ["bouquet", ["bouquet", "bouquets"], 1],
    ["pincée", ["pincée", "pincées"], 1],
    ["branche", ["branche", "branches"], 1],
    ["feuille", ["feuille", "feuilles"], 1],
    ["boîte", ["boîte", "boîtes", "boite", "boites", "conserve", "conserves"], 1],
    ["sachet", ["sachet", "sachets"], 1],
    ["pot", ["pot", "pots"], 1],
    ["botte", ["botte", "bottes"], 1],
    ["pièce", ["pièce", "pièces", "piece", "pieces", "pc", "pcs"], 1],
  ];
  const variantes = UNITES.flatMap(([u, vs, f]) => vs.map((v) => [v, u, f])).sort((a, b) => b[0].length - a[0].length);
  const PLURIEL = ["pièce", "gousse", "tranche", "cube", "bouquet", "pincée", "branche", "feuille", "boîte", "sachet", "pot", "botte"];

  const sansAccent = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
  const cleChamp = (s) => sansAccent(s).toLowerCase().replace(/[^a-z]/g, "");
  const majuscule = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const slug = (s) => sansAccent(s).toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);

  function nombre(s) {
    s = s.replace(",", ".").trim();
    const frac = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };
    if (frac[s] != null) return frac[s];
    let m = s.match(/^(\d+)\s*([½¼¾⅓⅔])$/); if (m) return Number(m[1]) + frac[m[2]];
    m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/); if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
    m = s.match(/^(\d+)\/(\d+)$/); if (m) return Number(m[1]) / Number(m[2]);
    return Number(s);
  }

  // « 600 g blanc de poulet », « 2 oignons », « 1/2 c.à.c cumin (placard) », « sel (placard) »
  function lireIngredient(ligne, pour, connus) {
    let t = ligne.replace(/^\s*[-*•·]\s*/, "").trim();
    if (!t) return null;
    let placard = false;
    t = t.replace(/\((?:placard|déjà à l'appart|on en a)\)/i, () => { placard = true; return ""; }).trim();
    if (/\bplacard\s*$/i.test(t)) { placard = true; t = t.replace(/[,;]?\s*placard\s*$/i, "").trim(); }
    let q = null, u = "pièce", reste = t;
    const m = t.match(/^(\d+(?:[.,]\d+)?(?:\s+\d+\/\d+|\/\d+)?\s*[½¼¾⅓⅔]?|[½¼¾⅓⅔])\s*(.*)$/);
    if (m) {
      q = nombre(m[1]); reste = m[2];
      const bas = reste.toLowerCase();
      for (const [v, unite, f] of variantes) {
        if (bas.startsWith(v) && (bas.length === v.length || /[\s.']/.test(bas[v.length]) || v.endsWith("."))) {
          u = unite; q *= f; reste = reste.slice(v.length).replace(/^\.?\s*(?:de\s+|d['’]\s*)?/i, ""); break;
        }
      }
    }
    reste = reste.replace(/^(?:de\s+|d['’]\s*)/i, "").trim();
    if (!reste) return null;
    if (q == null) { q = 1; u = "pincée"; placard = true; }   // « sel », « poivre » : assaisonnement
    let n = majuscule(reste);
    // Raccroche au nom d'un ingrédient déjà connu (oignons → Oignon) pour bien regrouper la liste de courses.
    if (connus) {
      const k = (x) => sansAccent(x).toLowerCase().replace(/(?<=\w\w)[sx]\b/g, "").replace(/\s+/g, " ").trim();
      const trouve = connus.find((c) => k(c) === k(n));
      if (trouve) n = trouve;
    }
    const ing = { n, q: Math.round((q / pour) * 1000) / 1000, u };
    if (placard) ing.placard = true;
    return ing;
  }

  function lireRecette(texte, connus = []) {
    const erreurs = [];
    const r = { titre: "", temps: 30, difficulte: "Facile", tags: [], ingredients: [], etapes: [], photo: null };
    let pour = 1, section = null;
    const lignes = String(texte).replace(/\r/g, "").split("\n");
    for (const brute of lignes) {
      const l = brute.trim();
      if (!l || /^```/.test(l)) continue;
      const m = l.match(/^#*\s*([A-Za-zÀ-ÿ ]{3,20})\s*:\s*(.*)$/);
      const champ = m ? cleChamp(m[1]) : "";
      const val = m ? m[2].trim() : "";
      if (champ === "titre" || champ === "nom") { r.titre = val; section = null; continue; }
      if (champ === "pour" || champ === "portions" || champ === "personnes") { pour = Math.max(1, parseInt(val) || 1); section = null; continue; }
      if (champ === "temps" || champ === "duree") { r.temps = parseInt(val) || 30; section = null; continue; }
      if (champ === "difficulte") { r.difficulte = majuscule(val.toLowerCase()) || "Facile"; section = null; continue; }
      if (champ === "tags" || champ === "categories" || champ === "etiquettes") { r.tags = val.split(/[,;]/).map((x) => majuscule(x.trim())).filter(Boolean); section = null; continue; }
      if (champ === "photo" || champ === "image") { if (/^https?:\/\//.test(val)) r.photo = { url: val }; section = null; continue; }
      if (champ === "ingredients") { section = "ing"; if (val) lignes.push(val); continue; }
      if (champ === "etapes" || champ === "preparation" || champ === "recette") { section = "etapes"; continue; }
      if (section === "ing") r.ingredients.push(l);
      else if (section === "etapes") {
        const e = l.replace(/^\s*(?:\d+[.)-]|[-*•])\s*/, "").trim();
        if (e) r.etapes.push(e);
      }
    }
    r.ingredients = r.ingredients.map((x) => lireIngredient(x, pour, connus)).filter(Boolean);
    if (!r.titre) erreurs.push("Il manque la ligne « Titre : … ».");
    if (!r.ingredients.length) erreurs.push("Aucun ingrédient trouvé (une ligne « Ingrédients : » puis un ingrédient par ligne).");
    if (!r.etapes.length) erreurs.push("Aucune étape trouvée (une ligne « Étapes : » puis une étape par ligne).");
    r.id = slug(r.titre);
    return { recette: r, erreurs, pour };
  }

  function qteTexte(q, u) {
    const v = Math.round(q * 100) / 100;
    const s = String(v).replace(".", ",");
    if (u === "pièce") return s;
    return `${s} ${u}${v > 1 && PLURIEL.includes(u) ? "s" : ""}`;
  }

  function ecrireRecette(r, pour = 4) {
    const l = [`Titre : ${r.titre}`, `Pour : ${pour}`, `Temps : ${r.temps}`, `Difficulté : ${r.difficulte}`, `Tags : ${r.tags.join(", ")}`];
    if (r.photo && r.photo.url && /^https?:/.test(r.photo.url)) l.push(`Photo : ${r.photo.url}`);
    l.push("Ingrédients :");
    for (const i of r.ingredients) l.push(`- ${qteTexte(i.q * pour, i.u)} ${i.n.charAt(0).toLowerCase() + i.n.slice(1)}${i.placard ? " (placard)" : ""}`);
    l.push("Étapes :");
    r.etapes.forEach((e, n) => l.push(`${n + 1}. ${e}`));
    return l.join("\n");
  }

  const CONSIGNE_CLAUDE = `Mets cette recette au format Popote. Réponds uniquement avec le texte ci-dessous, dans un bloc de code, sans rien ajouter.

Titre : <nom du plat>
Pour : <nombre de personnes de la recette>
Temps : <minutes au total, un nombre>
Difficulté : <Facile, Moyen ou Difficile>
Tags : <2 à 4 parmi : Italien, Végétarien, Rapide, Four, Pâtes, Batch cooking, Poulet, Bœuf, Porc, Poisson, Healthy, Épicé, Économique, Dessert, Soupe, Asiatique, Mexicain, Français, Oriental, Salade, Brunch>
Photo : <lien https d'une photo du plat si j'en ai donné une, sinon supprime cette ligne>
Ingrédients :
- <quantité> <unité> <ingrédient>
Étapes :
1. <étape>

Règles :
- Une ligne par ingrédient. Unités possibles : g, kg, ml, cl, l, c.à.s, c.à.c, gousse, tranche, cube, bouquet, pincée, branche, feuille, boîte, sachet, pot ; sans unité pour un nombre de pièces (« 2 oignons »).
- Nom d'ingrédient simple, au singulier, comme on le chercherait au supermarché (« oignon », « blanc de poulet », « tomates concassées »).
- Ajoute (placard) après ce qu'on a en général à l'appart : huile, sel, poivre, sucre, farine, épices, vinaigre, moutarde.
- Étapes courtes, à la 2e personne (« Fais revenir… »), numérotées, 4 à 8 étapes.

La recette :
`;

  const api = { lireRecette, ecrireRecette, lireIngredient, slug, CONSIGNE_CLAUDE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else racine.PopoteFormat = api;
})(typeof window !== "undefined" ? window : globalThis);
