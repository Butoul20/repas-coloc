// Convertit outils/nouvelles-recettes-*.txt (format Popote, blocs séparés par ---) en JSON.
// bun outils/importer.js > /tmp/x.json
const F = require("../format.js");
const fs = require("fs");
const base = JSON.parse(fs.readFileSync(__dirname + "/../data/recettes.json", "utf8"));
const connus = [...new Set(base.flatMap((r) => r.ingredients.map((i) => i.n)))];
const ids = new Set(base.map((r) => r.id));
const sortie = [];
for (const f of fs.readdirSync(__dirname).filter((x) => /^nouvelles-recettes-.*\.txt$/.test(x)).sort()) {
  for (const bloc of fs.readFileSync(__dirname + "/" + f, "utf8").split(/^---$/m)) {
    if (!bloc.trim()) continue;
    const { recette: r, erreurs } = F.lireRecette(bloc, connus);
    if (erreurs.length) { console.error(f, r.titre, erreurs); continue; }
    if (ids.has(r.id)) { console.error("doublon", r.id); continue; }
    ids.add(r.id);
    for (const i of r.ingredients) if (!connus.includes(i.n)) connus.push(i.n);
    r.recherchePhoto = (bloc.match(/^Photo cherchée\s*:\s*(.+)$/m) || [])[1] || r.titre;
    delete r.photo;
    sortie.push(r);
  }
}
console.log(JSON.stringify(sortie, null, 1));
