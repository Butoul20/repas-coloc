"use strict";
// Popote de la coloc : recettes, idées de la semaine, menu partagé, courses et suivi du panier Leclerc Drive.
// L'état partagé vit sur la branche "etat" du repo GitHub :
//   data/etat.json            menu, propositions, courses, suivi du panier
//   data/recettes-coloc.json  recettes ajoutées par la coloc (photos dans images-coloc/)
// Lecture publique ; écriture avec une clé GitHub (jeton à droits limités) reçue par lien #cle=...&ntfy=...

const DEPOT = "Butoul20/repas-coloc";
const BRANCHE = new URLSearchParams(location.search).get("branche") || "etat";   // ?branche=test pour essayer sans toucher au vrai menu
const LOCAL = location.hostname === "localhost";   // essais : outils/serveur-test.py imite l'API GitHub
const API = LOCAL ? "/api/contents/" : `https://api.github.com/repos/${DEPOT}/contents/`;
const BRUT = LOCAL ? "/api/brut/" : `https://raw.githubusercontent.com/${DEPOT}/${BRANCHE}/`;
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const STATUTS = [
  ["liste", "On compose le menu", "📝"],
  ["panier_demande", "Panier demandé", "📨"],
  ["en_cours", "Claude remplit le panier", "🤖"],
  ["panier_pret", "Panier prêt, à payer", "💳"],
  ["commande", "Commandé", "📦"],
  ["recupere", "Courses récupérées", "✅"],
];
const EXTRAS_RAPIDES = {
  "Petit-déj": ["Lait", "Pain de mie", "Céréales", "Café", "Beurre", "Confiture", "Jus d'orange", "Yaourts", "Œufs", "Bananes", "Pâte à tartiner"],
  "Maison": ["Papier toilette", "Essuie-tout", "Liquide vaisselle", "Éponges", "Sacs poubelle", "Lessive"],
};
const CATS_EXTRAS = ["Petit-déj", "Maison", "Autre"];

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lsGet = (k, d = null) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
const uid = () => Math.random().toString(36).slice(2, 9);
const F = window.PopoteFormat;

let RECETTES_BASE = [], RECETTES_COLOC = [], RECETTES = [];
let etat = null;
const shas = {};
let onglet = "recettes", filtre = "Tout", texte = "", ficheId = null, ficheUid = null, edition = null;

// ---------- Lien d'invitation : clé d'écriture et sujet des notifications ----------
(function lireLien() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("cle")) lsSet("popote-cle", h.get("cle"));
  if (h.get("ntfy")) lsSet("popote-ntfy", h.get("ntfy"));
  if (h.get("cle") || h.get("ntfy")) history.replaceState(null, "", location.pathname + location.search);
})();
const cle = () => lsGet("popote-cle");

// ---------- Accès GitHub ----------
const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
const b64enc = (s) => { const o = new TextEncoder().encode(s); let b = ""; o.forEach((x) => (b += String.fromCharCode(x))); return btoa(b); };
const entetes = () => {
  const h = { Accept: "application/vnd.github+json" };
  if (cle()) h.Authorization = `Bearer ${cle()}`;
  return h;
};

// Lit un fichier JSON de la branche d'état (null s'il n'existe pas encore).
async function lire(chemin) {
  const r = await fetch(`${API}${chemin}?ref=${BRANCHE}&t=${Date.now()}`, { headers: entetes(), cache: "no-store" });
  if (r.status === 401 && cle()) { lsSet("popote-cle", null); return lire(chemin); }
  if (r.status === 404) { shas[chemin] = undefined; return null; }
  if (!r.ok) throw new Error(`lecture ${r.status}`);
  const j = await r.json();
  shas[chemin] = j.sha;
  return JSON.parse(b64dec(j.content));
}

async function ecrire(chemin, contenuB64, message, sha) {
  const corps = { message, content: contenuB64, branch: BRANCHE };
  if (sha) corps.sha = sha;
  const r = await fetch(API + chemin, { method: "PUT", headers: { ...entetes(), "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  if (r.status === 409 || r.status === 422) return null;   // quelqu'un a écrit entre-temps
  if (!r.ok) throw new Error(`écriture ${r.status}`);
  return (await r.json()).content.sha;
}

// Relit la dernière version, applique l'action, enregistre ; réessaie si quelqu'un a écrit entre-temps.
async function modifierFichier(chemin, defaut, action, message) {
  if (!cle()) { toast("Lecture seule : ouvre le lien avec la clé envoyé par Matthieu."); return false; }
  for (let essai = 0; essai < 4; essai++) {
    try {
      const obj = (await lire(chemin)) ?? defaut();
      const res = action(obj);
      if (res === false) return false;
      const sha = await ecrire(chemin, b64enc(JSON.stringify(obj, null, 1) + "\n"), `${moi()} : ${message}`, shas[chemin]);
      if (!sha) continue;
      shas[chemin] = sha;
      return obj;
    } catch (err) {
      if (essai === 3) toast("Pas pu enregistrer (" + err.message + "). Réessaie.");
    }
  }
  return false;
}

async function modifier(action, message) {
  const obj = await modifierFichier("data/etat.json", () => ({}), (e) => { normaliser(e); const r = action(e); e.maj = { par: moi(), le: new Date().toISOString() }; return r; }, message);
  if (obj) etat = normaliser(obj);
  afficher();
  return !!obj;
}

async function modifierRecettesColoc(action, message) {
  const obj = await modifierFichier("data/recettes-coloc.json", () => [], action, message);
  if (obj) { RECETTES_COLOC = obj; fusionnerRecettes(); }
  afficher();
  return !!obj;
}

function normaliser(e) {
  e.repas ??= []; e.historique ??= [];
  e.courses ??= {}; e.courses.coches ??= {}; e.courses.statut ??= "liste"; e.courses.extras ??= [];
  return e;
}

function fusionnerRecettes() {
  RECETTES = [...RECETTES_COLOC.map((r) => ({ ...r, coloc: true })), ...RECETTES_BASE];
}

// ---------- Identité ----------
const moi = () => lsGet("popote-moi") || "Quelqu'un";
function demanderPrenom(force) {
  if (lsGet("popote-moi") && !force) return;
  const d = $("#fenetre");
  d.innerHTML = `<form method="dialog"><h2 style="margin-top:0">Tu es qui ?</h2>
    <p class="doux petit">Pour savoir qui a ajouté quoi au menu.</p>
    <input id="prenom" placeholder="Ton prénom" value="${esc(lsGet("popote-moi") || "")}" autocomplete="given-name" required>
    <button class="bouton">C'est moi</button></form>`;
  d.querySelector("form").onsubmit = () => { const v = $("#prenom").value.trim(); if (v) { lsSet("popote-moi", v); afficher(); } };
  d.showModal();
}

// ---------- Utilitaires ----------
const recette = (id) => RECETTES.find((r) => r.id === id);
function toast(t) {
  const el = document.createElement("div"); el.className = "toast"; el.textContent = t;
  document.body.append(el); setTimeout(() => el.remove(), 2800);
}
function fmtQte(q, u) {
  if (u === "g" && q >= 1000) return `${(Math.round(q / 100) / 10).toLocaleString("fr-FR")} kg`;
  if (u === "ml" && q >= 1000) return `${(Math.round(q / 100) / 10).toLocaleString("fr-FR")} L`;
  let v;
  if (u === "g" || u === "ml") v = q >= 100 ? Math.round(q / 10) * 10 : Math.round(q);
  else v = Math.round(q * 4) / 4;
  const s = v.toLocaleString("fr-FR");
  const pl = v > 1 && ["pièce", "gousse", "tranche", "cube", "bouquet", "pincée", "branche", "feuille", "boîte", "sachet", "pot", "botte"].includes(u) ? "s" : "";
  return `${s} ${u}${pl}`;
}
const joursDepuis = (d) => (Date.now() - new Date(d).getTime()) / 864e5;
const dateCourte = (d) => new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const heureCourte = (d) => new Date(d).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const EMOJI = [["Dessert", "🍰"], ["Pâtes", "🍝"], ["Soupe", "🥣"], ["Poisson", "🐟"], ["Poulet", "🍗"], ["Bœuf", "🥩"], ["Porc", "🥓"], ["Asiatique", "🥢"], ["Mexicain", "🌮"], ["Salade", "🥗"], ["Brunch", "🍳"], ["Végétarien", "🥦"]];
function photo(r, attrs = "") {
  if (r.photo?.url) return `<img src="${esc(r.photo.url)}" alt="" loading="lazy" ${attrs}>`;
  const e = (EMOJI.find(([t]) => r.tags.includes(t)) || [0, "🍲"])[1];
  const teinte = [...r.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return `<div class="sans-photo" style="--teinte:${teinte}" ${attrs}><span>${e}</span></div>`;
}

function listeCourses() {
  const t = new Map();
  for (const rp of etat.repas) {
    const r = recette(rp.recette); if (!r) continue;
    for (const i of r.ingredients) {
      const k = `${i.n}|${i.u}`;
      const e = t.get(k) || { n: i.n, u: i.u, q: 0, placard: !!i.placard, pour: new Set() };
      e.q += i.q * rp.portions; e.pour.add(r.titre); t.set(k, e);
    }
  }
  return [...t.values()].sort((a, b) => a.placard - b.placard || a.n.localeCompare(b.n, "fr"));
}

// ---------- Vues ----------
function afficher() {
  document.querySelectorAll(".onglets button").forEach((b) => b.classList.toggle("actif", b.dataset.onglet === onglet && !ficheId && !edition));
  $("#moi").textContent = "👤 " + moi();
  const nb = etat ? etat.repas.length : 0;
  $("#nb-semaine").hidden = !nb; $("#nb-semaine").textContent = nb;
  const s = etat?.courses.statut;
  $("#pastille-courses").hidden = !["panier_pret", "commande"].includes(s);
  const band = $("#bandeau");
  band.hidden = !!cle() || !etat;
  band.innerHTML = "👀 Lecture seule. Pour modifier, ouvre le lien d'invitation envoyé par Matthieu.";
  const v = $("#vue");
  if (!etat) { v.innerHTML = `<p class="vide">Chargement…</p>`; return; }
  if (edition) return vueEdition(v);
  if (ficheId) return vueFiche(v);
  ({ recettes: vueRecettes, idees: vueIdees, semaine: vueSemaine, courses: vueCourses })[onglet](v);
}

function vueRecettes(v) {
  const tags = ["Tout", "De la coloc", ...new Set(["Italien", ...RECETTES.flatMap((r) => r.tags)])];
  if (!RECETTES_COLOC.length) tags.splice(1, 1);
  const dans = new Set(etat.repas.map((x) => x.recette));
  const liste = RECETTES.filter((r) => (filtre === "Tout" || (filtre === "De la coloc" ? r.coloc : r.tags.includes(filtre))) &&
    (!texte || (r.titre + " " + r.ingredients.map((i) => i.n).join(" ")).toLowerCase().includes(texte.toLowerCase())));
  v.innerHTML = `<div class="titre-ligne"><h1>Qu'est-ce qu'on mange ?</h1><button class="mini" data-nouvelle-recette>+ Recette</button></div>
    <input class="recherche" type="search" placeholder="${RECETTES.length} recettes : chercher un plat, un ingrédient" value="${esc(texte)}">
    <div class="filtres">${tags.map((t) => `<button class="puce ${t === filtre ? "actif" : ""}" data-tag="${esc(t)}">${esc(t)}</button>`).join("")}</div>
    <div class="grille">${liste.map((r) => `
      <div class="carte recette" data-ouvrir="${esc(r.id)}" role="button" tabindex="0">
        ${photo(r)}
        <button class="ajout ${dans.has(r.id) ? "dedans" : ""}" data-ajout="${esc(r.id)}" aria-label="Ajouter au menu">${dans.has(r.id) ? "✓" : "+"}</button>
        <div class="corps"><div class="titre">${esc(r.titre)}</div><div class="meta">⏱ ${r.temps} min · ${esc(r.difficulte)}${r.coloc ? ` · par ${esc(r.auteur)}` : ""}</div></div>
      </div>`).join("") || `<p class="vide">Rien trouvé.</p>`}</div>`;
  const champ = $(".recherche", v);
  champ.oninput = (e) => { texte = e.target.value; const pos = champ.selectionStart; vueRecettes(v); const c = $(".recherche", v); c.focus(); c.setSelectionRange(pos, pos); };
}

function ajouterAuMenu(id) {
  const r = recette(id);
  const deja = etat.repas.filter((x) => x.recette === id).length;
  if (deja && !confirm(`${r.titre} est déjà au menu. L'ajouter une deuxième fois ?`)) return;
  modifier((e) => { e.repas.push(nouveauRepas(id, moi())); }, `ajoute ${r.titre}`).then((ok) => ok && toast(`Ajouté au menu : ${r.titre}`));
}
const nouveauRepas = (id, par) => ({ uid: uid(), recette: id, portions: 3, par, jour: "", faite: false, ajoute: new Date().toISOString() });

// ---------- Idées : 10 propositions, chacun coche ----------
const famille = (r) => ["Dessert", "Pâtes", "Soupe", "Poisson", "Poulet", "Bœuf", "Porc"].find((t) => r.tags.includes(t)) || (r.tags.includes("Végétarien") ? "Végé" : "Autre");

function tirerRecettes(n, garder = [], exclure = []) {
  const recents = new Set(etat.historique.filter((h) => joursDepuis(h.le) < 21).map((h) => h.recette));
  const dejaFaites = new Set(etat.historique.map((h) => h.recette));
  const pris = new Set([...garder, ...exclure, ...etat.repas.map((x) => x.recette)]);
  const pool = RECETTES.filter((r) => !pris.has(r.id))
    .map((r) => ({ r, s: Math.random() - (recents.has(r.id) ? 0.8 : 0) - (r.tags.includes("Dessert") ? 0.4 : 0) + (dejaFaites.has(r.id) ? 0 : 0.15) + (r.coloc ? 0.1 : 0) }))
    .sort((a, b) => b.s - a.s).map((x) => x.r);
  const choix = [...garder], compte = {};
  for (const id of garder) { const r = recette(id); if (r) compte[famille(r)] = (compte[famille(r)] || 0) + 1; }
  const max = { Dessert: 1, Végé: 3 };
  for (const r of pool) {
    if (choix.length >= n) break;
    const f = famille(r);
    if ((compte[f] || 0) >= (max[f] || 2)) continue;
    compte[f] = (compte[f] || 0) + 1; choix.push(r.id);
  }
  for (const r of pool) { if (choix.length >= n) break; if (!choix.includes(r.id)) choix.push(r.id); }
  return choix;
}

function vueIdees(v) {
  const p = etat.propositions;
  const ids = (p?.ids || []).filter(recette);
  const auMenu = new Set(etat.repas.map((x) => x.recette));
  const cochees = ids.filter((id) => (p.choix?.[id] || []).length && !auMenu.has(id));
  v.innerHTML = `<h1>Idées pour la semaine</h1>
    ${!ids.length ? `<div class="vide"><p>Pas encore de propositions.<br>Popote tire 10 recettes variées (en évitant ce qu'on a mangé ces 3 dernières semaines), puis chacun coche ce qui lui fait envie.</p>
      <button class="bouton" data-proposer>💡 Proposer 10 recettes</button></div>` : `
    <p class="doux petit">Proposées par ${esc(p.par)} · ${heureCourte(p.le)}. Coche celles qui te font envie, 🔄 pour en changer une.</p>
    ${ids.map((id) => { const r = recette(id), qui = p.choix?.[id] || [], moiDedans = qui.includes(moi()); return `
      <div class="carte idee ${moiDedans ? "voulue" : ""}">
        ${photo(r, `data-ouvrir="${esc(id)}"`)}
        <div class="infos" data-ouvrir="${esc(id)}">
          <div class="titre">${esc(r.titre)}</div>
          <div class="doux petit">⏱ ${r.temps} min · ${esc(r.tags.slice(0, 2).join(" · "))}</div>
          ${auMenu.has(id) ? `<div class="petit vert">✓ au menu</div>` : qui.length ? `<div class="petit">👍 ${esc(qui.join(", "))}</div>` : ""}
        </div>
        <div class="actions-idee">
          <button class="case ${moiDedans ? "ok" : ""}" data-voter="${esc(id)}" aria-label="Ça me tente">${moiDedans ? "✓" : ""}</button>
          ${qui.length || auMenu.has(id) ? "" : `<button class="mini" data-changer="${esc(id)}" aria-label="Changer">🔄</button>`}
        </div>
      </div>`; }).join("")}
    <button class="bouton" data-valider-idees ${cochees.length ? "" : "disabled"}>Ajouter au menu les ${cochees.length || ""} cochée${cochees.length > 1 ? "s" : ""}</button>
    <button class="bouton second" data-proposer>💡 Nouvelles propositions</button>`}`;
}

// ---------- Semaine ----------
function vueSemaine(v) {
  const repas = [...etat.repas].sort((a, b) => (JOURS.indexOf(a.jour) + 1 || 9) - (JOURS.indexOf(b.jour) + 1 || 9));
  const faites = repas.filter((x) => x.faite).length;
  v.innerHTML = `<h1>Le menu de la semaine</h1>
    ${repas.length ? `<p class="doux petit">${repas.length} repas · ${faites} fait${faites > 1 ? "s" : ""}</p>` : ""}
    ${repas.map((x) => { const r = recette(x.recette); if (!r) return ""; return `
      <div class="carte repas ${x.faite ? "faite" : ""}">
        ${photo(r, `data-ouvrir="${esc(r.id)}" data-uid="${x.uid}"`)}
        <div class="infos">
          <div class="titre" data-ouvrir="${esc(r.id)}" data-uid="${x.uid}">${esc(r.titre)}</div>
          <div class="doux petit">Proposé par ${esc(x.par)}${x.faite ? ` · ✅ fait${x.faitePar ? " par " + esc(x.faitePar) : ""}` : ""}</div>
          <div class="ligne-actions">
            <select class="mini" data-jour="${x.uid}"><option value="">Jour ?</option>${JOURS.map((j) => `<option ${j === x.jour ? "selected" : ""}>${j}</option>`).join("")}</select>
            <span class="compteur"><button data-moins="${x.uid}">−</button><span>${x.portions} pers.</span><button data-plus="${x.uid}">+</button></span>
            <button class="mini" data-faite="${x.uid}">${x.faite ? "↩︎" : "✅ Fait"}</button>
            <button class="mini" data-retirer="${x.uid}" aria-label="Retirer">🗑</button>
          </div>
        </div>
      </div>`; }).join("") || `<div class="vide"><p>Le menu est vide.</p><button class="bouton" data-aller="idees">💡 Voir des idées</button> <button class="bouton second" data-aller="recettes">Toutes les recettes</button></div>`}
    ${repas.length ? `<button class="bouton" data-aller="courses">Voir la liste de courses</button>
      <button class="bouton second" data-nouvelle>Nouvelle semaine (vider le menu)</button>` : ""}`;
}

// ---------- Courses et suivi du panier ----------
function vueCourses(v) {
  const l = listeCourses();
  const c = etat.courses;
  const iStatut = Math.max(0, STATUTS.findIndex((s) => s[0] === c.statut));
  const modifiable = c.statut === "liste";
  const achat = l.filter((i) => !i.placard), placard = l.filter((i) => i.placard);
  const ligne = (i) => { const k = `${i.n}|${i.u}`; return `<label class="article ${c.coches[k] ? "coche" : ""}">
      <input type="checkbox" data-coche="${esc(k)}" ${c.coches[k] ? "checked" : ""} ${modifiable ? "" : "disabled"}>
      <span class="nom">${esc(i.n)}<br><span class="doux petit">${esc([...i.pour].join(", "))}</span></span>
      <span class="qte">${fmtQte(i.q, i.u)}</span></label>`; };
  const topic = lsGet("popote-ntfy");
  const vide = !l.length && !c.extras.length;

  v.innerHTML = `<h1>Les courses</h1>
    ${suivi(c, iStatut)}
    ${actionsStatut(c, vide)}
    ${c.panier?.articles?.length && iStatut >= 3 ? detailPanier(c.panier) : ""}
    ${vide ? `<p class="vide">Ajoute des repas au menu ou des articles en plus pour générer la liste.</p>` : ""}
    <h2>En plus <span class="doux petit">petit-déj, maison…</span></h2>
    ${extras(c, modifiable)}
    ${achat.length ? `<h2>Pour les recettes (${achat.length})</h2>
      ${modifiable ? `<p class="doux petit">Coche ce qu'on a déjà à l'appart : ce ne sera pas commandé.</p>` : ""}
      <div class="carte">${achat.map(ligne).join("")}</div>` : ""}
    ${placard.length ? `<h2>Placard <span class="doux petit">(pas commandé automatiquement)</span></h2><div class="carte">${placard.map(ligne).join("")}</div>` : ""}
    ${c.statut !== "liste" && iStatut < 4 ? `<button class="bouton second" data-statut="liste">Annuler la demande et modifier la liste</button>` : ""}
    ${topic ? `<p class="petit centre"><a href="https://ntfy.sh/${esc(topic)}" target="_blank" rel="noopener">🔔 Recevoir les notifications du panier (appli ntfy)</a></p>` : ""}`;
}

function suivi(c, i) {
  let detail = "";
  if (c.demande && i >= 1 && i <= 2) detail = `Demandé par ${esc(c.demande.par)} · ${heureCourte(c.demande.le)}`;
  if (i === 3 && c.panier) detail = `${c.panier.total ? `Total ${esc(c.panier.total)} · ` : ""}rempli ${heureCourte(c.panier.le)}`;
  if (i === 4) detail = c.retrait?.le ? `Retrait ${dateCourte(c.retrait.le)}${c.retrait.heure ? " · " + esc(c.retrait.heure) : ""}` : "Créneau de retrait non renseigné";
  if (i === 5 && c.recupere) detail = `Par ${esc(c.recupere.par)} · ${heureCourte(c.recupere.le)}`;
  return `<div class="carte statut">
    <div class="statut-titre"><span>${STATUTS[i][2]}</span><b>${esc(STATUTS[i][1])}</b></div>
    ${detail ? `<div class="petit doux">${detail}</div>` : ""}
    ${c.erreur ? `<div class="petit erreur">⚠️ ${esc(c.erreur)}</div>` : ""}
    ${c.note && i >= 3 ? `<div class="petit" style="margin-top:6px;white-space:pre-line">${esc(c.note)}</div>` : ""}
    <div class="etapes-statut">${STATUTS.map((s, k) => `<i class="${k <= i ? "ok" : ""}" title="${esc(s[1])}"></i>`).join("")}</div>
  </div>`;
}

function actionsStatut(c, vide) {
  switch (c.statut) {
    case "liste": return vide ? "" : `<button class="bouton orange" data-statut="panier_demande">🛒 Demander le panier Leclerc Drive</button>
      <p class="doux petit">Le Tiny PC de Matthieu remplit le panier tout seul dans les minutes qui suivent, puis Matthieu paie.</p>`;
    case "panier_demande": return c.erreur ? `<button class="bouton orange" data-statut="panier_demande">🔁 Relancer le remplissage du panier</button>`
      : `<p class="doux petit">Le Tiny PC va remplir le panier d'ici quelques minutes. Liste figée en attendant.</p>`;
    case "en_cours": return `<p class="doux petit">Claude remplit le panier Leclerc Drive en ce moment…</p>`;
    case "panier_pret": return `<a class="bouton orange" href="https://www.leclercdrive.fr/" target="_blank" rel="noopener">💳 Payer sur Leclerc Drive</a>
      <button class="bouton" data-commande>📦 C'est commandé (indiquer le créneau)</button>`;
    case "commande": return `<button class="bouton" data-recupere>✅ Courses récupérées</button>
      <button class="bouton second" data-commande>Modifier le créneau</button>`;
    case "recupere": return `<button class="bouton" data-nouvelle>Nouvelle semaine (vider menu et courses)</button>`;
  }
  return "";
}

function detailPanier(p) {
  const ordre = { introuvable: 0, indispo: 1, remplace: 2, ok: 3 };
  const lib = { introuvable: "Introuvable", indispo: "Indisponible", remplace: "Remplacé", ok: "" };
  const a = [...p.articles].sort((x, y) => (ordre[x.etat] ?? 3) - (ordre[y.etat] ?? 3));
  const pb = a.filter((x) => x.etat && x.etat !== "ok").length;
  return `<details class="carte panier" ${pb ? "open" : ""}><summary><b>Détail du panier</b> <span class="doux petit">${a.length} articles${pb ? ` · ${pb} à vérifier` : ""}</span></summary>
    ${a.map((x) => `<div class="article ${x.etat && x.etat !== "ok" ? "a-verifier" : ""}">
      <span class="nom">${esc(x.produit || x.pour)}${x.etat && x.etat !== "ok" ? ` <span class="etiquette">${lib[x.etat] || esc(x.etat)}</span>` : ""}
        ${x.produit && x.pour ? `<br><span class="doux petit">pour : ${esc(x.pour)}</span>` : ""}</span>
      <span class="qte">${x.qte ? "×" + esc(x.qte) : ""}${x.prix ? `<br><span class="doux petit">${esc(x.prix)}</span>` : ""}</span></div>`).join("")}
  </details>`;
}

function extras(c, modifiable) {
  const liste = c.extras.map((x) => `<div class="article">
      <span class="nom">${esc(x.n)}${x.q ? ` <span class="doux">· ${esc(x.q)}</span>` : ""}<br><span class="doux petit">${esc(x.cat)} · ${esc(x.par)}</span></span>
      ${modifiable ? `<button class="mini" data-retirer-extra="${esc(x.id)}" aria-label="Retirer">✕</button>` : ""}</div>`).join("");
  if (!modifiable) return liste ? `<div class="carte">${liste}</div>` : `<p class="doux petit">Rien en plus.</p>`;
  const deja = new Set(c.extras.map((x) => x.n.toLowerCase()));
  return `${liste ? `<div class="carte">${liste}</div>` : ""}
    <form class="ajout-extra" data-form-extra>
      <input name="n" placeholder="Article (ex. lait d'avoine)" required autocomplete="off">
      <input name="q" placeholder="Qté (facultatif)" autocomplete="off" class="qte-extra">
      <select name="cat">${CATS_EXTRAS.map((k) => `<option>${k}</option>`).join("")}</select>
      <button class="mini">Ajouter</button>
    </form>
    <div class="filtres rapides">${Object.entries(EXTRAS_RAPIDES).flatMap(([cat, xs]) => xs.filter((x) => !deja.has(x.toLowerCase()))
      .map((x) => `<button class="puce" data-extra-rapide="${esc(x)}" data-cat="${cat}">+ ${esc(x)}</button>`)).join("")}</div>`;
}

function dialogueCommande() {
  const r = etat.courses.retrait || {};
  const demain = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const d = $("#fenetre");
  d.innerHTML = `<form method="dialog"><h2 style="margin-top:0">Créneau de retrait</h2>
    <label class="petit">Jour<input type="date" id="retrait-le" value="${esc(r.le || demain)}"></label>
    <label class="petit">Heure<input id="retrait-heure" placeholder="ex. 18h30–19h" value="${esc(r.heure || "")}"></label>
    <div class="ligne-actions"><button class="bouton" value="ok">Enregistrer</button><button class="bouton second" value="annuler" formnovalidate>Annuler</button></div></form>`;
  d.querySelector("form").onsubmit = (ev) => {
    if (ev.submitter?.value !== "ok") return;
    const le = $("#retrait-le").value, heure = $("#retrait-heure").value.trim();
    modifier((e) => { e.courses.statut = "commande"; e.courses.retrait = { le, heure, par: moi() }; }, `commandé, retrait ${le} ${heure}`);
  };
  d.showModal();
}

// ---------- Fiche recette ----------
function vueFiche(v) {
  const r = recette(ficheId);
  if (!r) { ficheId = null; return afficher(); }
  const rp = etat.repas.find((x) => x.uid === ficheUid) || etat.repas.find((x) => x.recette === r.id && !x.faite);
  const portions = rp ? rp.portions : Number(lsGet("popote-portions", 3));
  const fait = JSON.parse(lsGet("popote-etapes-" + r.id, "[]"));
  const credit = r.photo?.credit ? (r.photo.page ? `<a class="credit" href="${esc(r.photo.page)}" target="_blank" rel="noopener">📷 ${esc(r.photo.credit)}</a>` : `<span class="credit">📷 ${esc(r.photo.credit)}</span>`) : "";
  v.innerHTML = `
    <div class="fiche-photo">${photo(r, `alt="${esc(r.titre)}"`)}
      <button class="retour" data-retour>← Retour</button>${credit}</div>
    <h1 style="margin-top:14px">${esc(r.titre)}</h1>
    <div class="badges"><span class="badge">⏱ ${r.temps} min</span><span class="badge">${esc(r.difficulte)}</span>${r.tags.map((t) => `<span class="badge">${esc(t)}</span>`).join("")}
      ${r.coloc ? `<span class="badge">✍️ ${esc(r.auteur)}</span>` : ""}</div>
    ${rp ? `<button class="bouton ${rp.faite ? "second" : ""}" data-faite="${rp.uid}">${rp.faite ? "↩︎ Pas encore faite" : "✅ Marquer comme faite"}</button>`
         : `<button class="bouton" data-ajout="${esc(r.id)}">+ Ajouter au menu</button>`}
    <h2>Ingrédients <span class="doux petit">pour ${portions} pers.</span></h2>
    <div class="carte ingr">${r.ingredients.map((i) => `<div class="article"><span class="nom">${esc(i.n)}${i.placard ? ' <span class="doux petit">(placard)</span>' : ""}</span><span class="qte">${fmtQte(i.q * portions, i.u)}</span></div>`).join("")}</div>
    <h2>Étapes <span class="doux petit">touche une étape quand elle est faite</span></h2>
    ${r.etapes.map((e, n) => `<button class="carte etape ${fait.includes(n) ? "ok" : ""}" data-etape="${n}"><b>${n + 1}</b><span>${esc(e)}</span></button>`).join("")}
    ${fait.length ? `<button class="bouton second" data-raz-etapes>Remettre les étapes à zéro</button>` : ""}
    ${r.coloc ? `<div class="ligne-actions" style="margin-top:18px"><button class="mini" data-modifier-recette="${esc(r.id)}">✏️ Modifier</button><button class="mini" data-supprimer-recette="${esc(r.id)}">🗑 Supprimer</button></div>` : ""}`;
  window.scrollTo(0, 0);
}

// ---------- Nouvelle recette (format texte, aidé par Claude) ----------
const EXEMPLE = `Titre : Curry de pois chiches
Pour : 4
Temps : 25
Difficulté : Facile
Tags : Végétarien, Épicé, Rapide
Ingrédients :
- 2 boîtes de pois chiches
- 400 ml lait de coco
- 1 oignon
- 2 gousses d'ail
- 1 c.à.s pâte de curry
- 1 c.à.s huile d'olive (placard)
Étapes :
1. Fais revenir l'oignon et l'ail émincés dans l'huile.
2. Ajoute la pâte de curry, puis les pois chiches égouttés et le lait de coco.
3. Laisse mijoter 15 min et sers avec du riz.`;

function vueEdition(v) {
  const ex = edition.id ? recette(edition.id) : null;
  edition.texte ??= ex ? F.ecrireRecette(ex, 4) : lsGet("popote-brouillon", "");
  v.innerHTML = `<button class="mini" data-annuler-edition>← Retour</button>
    <h1 style="margin-top:12px">${ex ? "Modifier la recette" : "Nouvelle recette"}</h1>
    <ol class="petit aide">
      <li><button class="lien" data-copier-consigne>📋 Copie la consigne pour Claude</button>, colle-la dans Claude avec ta recette (texte, lien ou photo du livre).</li>
      <li>Colle ici la réponse de Claude (ou écris-la toi-même au même format).</li>
    </ol>
    <textarea id="texte-recette" rows="14" placeholder="${esc(EXEMPLE)}">${esc(edition.texte)}</textarea>
    <label class="petit">Photo (facultatif, n'importe quelle photo) <input type="file" id="photo-recette" accept="image/*"></label>
    ${ex?.photo?.url ? `<p class="petit doux">Photo actuelle gardée si tu n'en choisis pas d'autre.</p>` : ""}
    <div id="apercu"></div>
    <button class="bouton" data-enregistrer-recette>Enregistrer la recette</button>`;
  const zone = $("#texte-recette");
  zone.oninput = () => { edition.texte = zone.value; if (!ex) lsSet("popote-brouillon", zone.value); apercu(); };
  apercu();
}

function analyser() {
  const connus = [...new Set(RECETTES_BASE.flatMap((r) => r.ingredients.map((i) => i.n)))];
  return F.lireRecette(edition.texte || "", connus);
}

function apercu() {
  const el = $("#apercu"); if (!el) return;
  if (!edition.texte?.trim()) { el.innerHTML = ""; return; }
  const { recette: r, erreurs } = analyser();
  el.innerHTML = erreurs.length ? `<div class="carte erreur petit">${erreurs.map(esc).join("<br>")}</div>`
    : `<div class="carte petit"><b>${esc(r.titre)}</b> · ${r.temps} min · ${esc(r.tags.join(", "))}<br>
      ${r.ingredients.length} ingrédients · ${r.etapes.length} étapes<br>
      <span class="doux">Pour 3 : ${r.ingredients.map((i) => `${esc(i.n)} ${fmtQte(i.q * 3, i.u)}`).join(" · ")}</span></div>`;
}

async function enregistrerRecette() {
  const { recette: r, erreurs } = analyser();
  if (erreurs.length) return toast(erreurs[0]);
  if (!cle()) return toast("Lecture seule : ouvre le lien avec la clé envoyé par Matthieu.");
  const ancien = edition.id ? recette(edition.id) : null;
  if (ancien) r.id = ancien.id;
  else { let base = r.id || "recette", n = 2; while (recette(r.id)) r.id = `${base}-${n++}`; }
  const bouton = $("[data-enregistrer-recette]"); bouton.disabled = true; bouton.textContent = "Enregistrement…";
  try {
    const fichier = $("#photo-recette").files[0];
    if (fichier) r.photo = { url: await envoyerPhoto(fichier, r.id), credit: `Photo de ${moi()}` };
    else if (!r.photo && ancien?.photo) r.photo = ancien.photo;
    if (!r.photo) delete r.photo;
    r.auteur = ancien?.auteur || moi();
    r.ajoute = ancien?.ajoute || new Date().toISOString();
    const ok = await modifierRecettesColoc((liste) => {
      const i = liste.findIndex((x) => x.id === r.id);
      i >= 0 ? (liste[i] = r) : liste.unshift(r);
    }, `${ancien ? "modifie" : "ajoute"} la recette ${r.titre}`);
    if (ok) { if (!ancien) lsSet("popote-brouillon", null); edition = null; ficheId = r.id; toast("Recette enregistrée 🎉"); afficher(); }
  } catch (e) { toast("Pas pu enregistrer : " + e.message); }
  const b = $("[data-enregistrer-recette]"); if (b) { b.disabled = false; b.textContent = "Enregistrer la recette"; }
}

// Réduit la photo (1000 px max, JPEG) et la dépose dans images-coloc/ sur la branche d'état.
async function envoyerPhoto(fichier, id) {
  const img = await createImageBitmap(fichier);
  const k = Math.min(1, 1000 / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const b64 = c.toDataURL("image/jpeg", 0.82).split(",")[1];
  const chemin = `images-coloc/${id}-${Date.now().toString(36)}.jpg`;
  const sha = await ecrire(chemin, b64, `${moi()} : photo ${id}`);
  if (!sha) throw new Error("photo refusée");
  return BRUT + chemin;
}

// ---------- Événements ----------
document.addEventListener("click", async (ev) => {
  const t = ev.target.closest("button, [data-ouvrir], [data-aller]");
  if (!t) return;
  const d = t.dataset;
  if (t.closest(".onglets")) { onglet = d.onglet; ficheId = null; edition = null; afficher(); window.scrollTo(0, 0); return; }
  if (t.id === "moi") return demanderPrenom(true);
  if (d.ajout) { ev.stopPropagation(); return ajouterAuMenu(d.ajout); }
  if (d.tag) { filtre = d.tag; return afficher(); }
  if (d.aller) { onglet = d.aller; ficheId = null; return afficher(); }
  if (d.ouvrir) { ficheId = d.ouvrir; ficheUid = d.uid || null; return afficher(); }
  if ("retour" in d) { ficheId = null; return afficher(); }
  if (d.etape) {
    const k = "popote-etapes-" + ficheId, f = new Set(JSON.parse(lsGet(k, "[]"))), n = Number(d.etape);
    f.has(n) ? f.delete(n) : f.add(n); lsSet(k, JSON.stringify([...f])); return afficher();
  }
  if ("razEtapes" in d) { lsSet("popote-etapes-" + ficheId, null); return afficher(); }

  // Recettes de la coloc
  if ("nouvelleRecette" in d) { edition = { id: null }; ficheId = null; afficher(); return window.scrollTo(0, 0); }
  if (d.modifierRecette) { edition = { id: d.modifierRecette }; return afficher(); }
  if ("annulerEdition" in d) { const id = edition.id; edition = null; ficheId = id; return afficher(); }
  if ("copierConsigne" in d) {
    try { await navigator.clipboard.writeText(F.CONSIGNE_CLAUDE); toast("Consigne copiée : colle-la dans Claude avec ta recette"); }
    catch { prompt("Copie cette consigne :", F.CONSIGNE_CLAUDE); }
    return;
  }
  if ("enregistrerRecette" in d) return enregistrerRecette();
  if (d.supprimerRecette) {
    const r = recette(d.supprimerRecette);
    if (!confirm(`Supprimer la recette « ${r.titre} » ?`)) return;
    const ok = await modifierRecettesColoc((l) => { const i = l.findIndex((x) => x.id === r.id); if (i < 0) return false; l.splice(i, 1); }, `supprime la recette ${r.titre}`);
    if (ok) { ficheId = null; afficher(); }
    return;
  }

  // Idées
  if ("proposer" in d) {
    if (etat.propositions?.ids?.some((id) => etat.propositions.choix?.[id]?.length) && !confirm("Remplacer les propositions actuelles (et les coches) ?")) return;
    const ids = tirerRecettes(10);
    return modifier((e) => { e.propositions = { le: new Date().toISOString(), par: moi(), ids, choix: {} }; }, "propose 10 recettes");
  }
  if (d.voter) return modifier((e) => {
    const c = (e.propositions.choix ??= {}), l = (c[d.voter] ??= []);
    const i = l.indexOf(moi()); i >= 0 ? l.splice(i, 1) : l.push(moi());
    if (!l.length) delete c[d.voter];
  }, `${etat.propositions.choix?.[d.voter]?.includes(moi()) ? "décoche" : "coche"} ${recette(d.voter)?.titre}`);
  if (d.changer) {
    const p = etat.propositions, [nouveau] = tirerRecettes(1, [], p.ids);
    if (!nouveau) return toast("Plus d'autre recette à proposer.");
    return modifier((e) => { const i = e.propositions.ids.indexOf(d.changer); if (i >= 0) e.propositions.ids[i] = nouveau; }, `change ${recette(d.changer)?.titre}`);
  }
  if ("validerIdees" in d) {
    return modifier((e) => {
      const auMenu = new Set(e.repas.map((x) => x.recette)); let n = 0;
      for (const id of e.propositions.ids) {
        const qui = e.propositions.choix?.[id] || [];
        if (qui.length && !auMenu.has(id) && recette(id)) { e.repas.push(nouveauRepas(id, qui.join(", "))); n++; }
      }
      if (!n) return false;
    }, "ajoute les idées cochées au menu").then((ok) => { if (ok) { toast("Ajoutées au menu"); onglet = "semaine"; afficher(); } });
  }

  // Semaine
  const repas = (u, fn) => (e) => { const x = e.repas.find((y) => y.uid === u); if (x) fn(x, e); };
  const nomRepas = (u) => recette(etat.repas.find((y) => y.uid === u)?.recette)?.titre || "repas";
  if (d.plus) return modifier(repas(d.plus, (x) => (x.portions = Math.min(12, x.portions + 1))), `portions ${nomRepas(d.plus)}`);
  if (d.moins) return modifier(repas(d.moins, (x) => (x.portions = Math.max(1, x.portions - 1))), `portions ${nomRepas(d.moins)}`);
  if (d.faite) return modifier(repas(d.faite, (x, e) => {
    x.faite = !x.faite; x.faitePar = x.faite ? moi() : undefined;
    if (x.faite) e.historique.push({ recette: x.recette, le: new Date().toISOString().slice(0, 10), par: moi() });
  }), `${nomRepas(d.faite)} faite`);
  if (d.retirer) { if (!confirm(`Retirer « ${nomRepas(d.retirer)} » du menu ?`)) return;
    return modifier((e) => (e.repas = e.repas.filter((y) => y.uid !== d.retirer)), `retire ${nomRepas(d.retirer)}`); }

  // Courses
  if (d.statut) {
    if (d.statut === "panier_demande" && etat.courses.statut === "liste" && !confirm("Demander le panier Leclerc Drive ? La liste sera figée et le Tiny PC remplira le panier automatiquement.")) return;
    if (d.statut === "liste" && !confirm("Annuler la demande de panier et revenir à la liste ?")) return;
    return modifier((e) => {
      e.courses.statut = d.statut; delete e.courses.erreur;
      if (d.statut === "panier_demande") e.courses.demande = { par: moi(), le: new Date().toISOString(), id: uid() };
      if (d.statut === "liste") { e.courses.note = ""; delete e.courses.panier; }
    }, `statut ${d.statut}`);
  }
  if ("commande" in d) return dialogueCommande();
  if ("recupere" in d) return modifier((e) => { e.courses.statut = "recupere"; e.courses.recupere = { par: moi(), le: new Date().toISOString() }; }, "courses récupérées");
  if (d.retirerExtra) return modifier((e) => { e.courses.extras = e.courses.extras.filter((x) => x.id !== d.retirerExtra); }, "retire un article en plus");
  if (d.extraRapide) return ajouterExtra(d.extraRapide, "", d.cat);
  if ("nouvelle" in d) { if (!confirm("Vider le menu et la liste pour une nouvelle semaine ?")) return;
    return modifier((e) => { e.repas = []; e.courses = { coches: {}, statut: "liste", extras: [] }; delete e.propositions; }, "nouvelle semaine"); }
});

function ajouterExtra(n, q, cat) {
  n = n.trim(); if (!n) return;
  return modifier((e) => { e.courses.extras.push({ id: uid(), n: n.charAt(0).toUpperCase() + n.slice(1), q: q.trim(), cat, par: moi() }); }, `ajoute ${n} aux courses`);
}

document.addEventListener("submit", (ev) => {
  if (!ev.target.matches("[data-form-extra]")) return;
  ev.preventDefault();
  const f = new FormData(ev.target);
  ajouterExtra(f.get("n"), f.get("q") || "", f.get("cat"));
});
document.addEventListener("change", (ev) => {
  const d = ev.target.dataset;
  if (d.jour) modifier((e) => { const x = e.repas.find((y) => y.uid === d.jour); if (x) x.jour = ev.target.value; }, `jour ${ev.target.value}`);
  if (d.coche) modifier((e) => { e.courses.coches[d.coche] = ev.target.checked || undefined; }, `coche ${d.coche.split("|")[0]}`);
});
document.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.dataset?.ouvrir) ev.target.click(); });

// ---------- Démarrage ----------
let tours = 0;
async function rafraichir(tout) {
  if (document.hidden || edition) return;
  try {
    const avant = shas["data/etat.json"], avantR = shas["data/recettes-coloc.json"];
    etat = normaliser(await lire("data/etat.json"));
    if (tout === true || ++tours % 6 === 0) { RECETTES_COLOC = (await lire("data/recettes-coloc.json")) || []; fusionnerRecettes(); }
    if (shas["data/etat.json"] !== avant || shas["data/recettes-coloc.json"] !== avantR) afficher();
  } catch {}
}
(async () => {
  afficher();
  RECETTES_BASE = await (await fetch("data/recettes.json")).json();
  try {
    const [e, rc] = await Promise.all([lire("data/etat.json"), lire("data/recettes-coloc.json")]);
    etat = normaliser(e || {}); RECETTES_COLOC = rc || []; fusionnerRecettes();
  } catch (e) { $("#vue").innerHTML = `<p class="vide">Impossible de charger le menu (${esc(e.message)}). Réessaie dans un instant.</p>`; return; }
  afficher();
  demanderPrenom(false);
  setInterval(rafraichir, cle() ? 20000 : 90000);
  document.addEventListener("visibilitychange", () => rafraichir(true));
})();
