#!/usr/bin/env python3
"""Lecture / écriture de l'état Popote sur GitHub (via `gh api`) et calcul de la liste de courses.

  etat.py statut                  → affiche courses.statut
  etat.py liste                   → liste de courses à commander (JSON) pour le panier Leclerc
  etat.py debut                   → passe la demande en « en_cours » (sortie 1 si rien à faire)
  etat.py resultat <fichier.json> → enregistre le panier rempli (statut panier_pret)
  etat.py erreur "<message>"      → remet la demande en attente avec un message d'erreur

Variables : POPOTE_DEPOT (Butoul20/repas-coloc), POPOTE_BRANCHE (etat).
"""
import base64, datetime, json, os, subprocess, sys

DEPOT = os.environ.get("POPOTE_DEPOT", "Butoul20/repas-coloc")
BRANCHE = os.environ.get("POPOTE_BRANCHE", "etat")
QUI = "Tiny PC"


def gh(*args, entree=None):
    r = subprocess.run(["gh", "api", *args], input=entree, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr.strip() or r.stdout.strip())
    return json.loads(r.stdout) if r.stdout.strip() else None


def lire(chemin, branche=BRANCHE):
    try:
        j = gh(f"repos/{DEPOT}/contents/{chemin}?ref={branche}")
    except RuntimeError as e:
        if "404" in str(e) or "Not Found" in str(e):
            return None, None
        raise
    return json.loads(base64.b64decode(j["content"])), j["sha"]


def modifier(action, message):
    """Relit, modifie, écrit ; réessaie si quelqu'un a écrit entre-temps."""
    for _ in range(5):
        e, sha = lire("data/etat.json")
        res = action(e)
        if res is False:
            return False
        e["maj"] = {"par": QUI, "le": maintenant()}
        corps = {"message": f"{QUI} : {message}", "branch": BRANCHE, "sha": sha,
                 "content": base64.b64encode((json.dumps(e, ensure_ascii=False, indent=1) + "\n").encode()).decode()}
        try:
            gh("-X", "PUT", f"repos/{DEPOT}/contents/data/etat.json", "--input", "-", entree=json.dumps(corps))
            return True
        except RuntimeError as err:
            if "409" in str(err) or "does not match" in str(err):
                continue
            raise
    raise RuntimeError("écriture impossible (conflits répétés)")


def maintenant():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def liste():
    e, _ = lire("data/etat.json")
    base, _ = lire("data/recettes.json", "main")
    coloc, _ = lire("data/recettes-coloc.json")
    recettes = {r["id"]: r for r in (coloc or []) + (base or [])}
    c = e.get("courses", {})
    coches = {k for k, v in c.get("coches", {}).items() if v}
    total = {}
    for rp in e.get("repas", []):
        r = recettes.get(rp["recette"])
        if not r:
            continue
        for i in r["ingredients"]:
            k = f'{i["n"]}|{i["u"]}'
            t = total.setdefault(k, {"nom": i["n"], "unite": i["u"], "quantite": 0, "placard": bool(i.get("placard")), "pour": []})
            t["quantite"] += i["q"] * rp["portions"]
            if r["titre"] not in t["pour"]:
                t["pour"].append(r["titre"])
    a_acheter, ignores = [], []
    for k, t in sorted(total.items()):
        t["quantite"] = round(t["quantite"], 2)
        if k in coches:
            ignores.append(f'{t["nom"]} (déjà à l\'appart)')
        elif t["placard"]:
            ignores.append(f'{t["nom"]} (placard)')
        else:
            del t["placard"]
            a_acheter.append(t)
    extras = [{"nom": x["n"], "quantite": x.get("q") or "1", "categorie": x.get("cat"), "demande_par": x.get("par")} for x in c.get("extras", [])]
    return {"recettes": a_acheter, "en_plus": extras, "non_commandes": ignores}


def debut():
    def action(e):
        c = e.setdefault("courses", {})
        if c.get("statut") != "panier_demande":
            return False
        c["statut"] = "en_cours"
        c.pop("erreur", None)
        c["en_cours"] = {"le": maintenant()}
    return modifier(action, "remplissage du panier Leclerc")


def resultat(fichier):
    p = json.load(open(fichier))

    def action(e):
        c = e.setdefault("courses", {})
        c["panier"] = {"le": maintenant(), "total": p.get("total", ""), "articles": p.get("articles", [])}
        c["note"] = p.get("note", "")
        if c.get("statut") == "en_cours":
            c["statut"] = "panier_pret"
        else:
            c["erreur"] = "Panier rempli alors que la demande avait été annulée : vérifie le panier Leclerc."
    return modifier(action, "panier prêt")


def erreur(msg):
    def action(e):
        c = e.setdefault("courses", {})
        if c.get("statut") == "en_cours":
            c["statut"] = "panier_demande"
        c["erreur"] = msg
        c["erreur_le"] = maintenant()
    return modifier(action, "échec du panier")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "statut":
        e, _ = lire("data/etat.json")
        c = e.get("courses", {})
        print(c.get("statut", "liste") + (" erreur" if c.get("erreur") else ""))
    elif cmd == "liste":
        print(json.dumps(liste(), ensure_ascii=False, indent=1))
    elif cmd == "debut":
        sys.exit(0 if debut() else 1)
    elif cmd == "resultat":
        resultat(sys.argv[2])
    elif cmd == "erreur":
        erreur(sys.argv[2])
    else:
        print(__doc__)
        sys.exit(2)
