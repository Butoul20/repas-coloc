#!/usr/bin/env python3
"""Appelé par la GitHub Action : compare data/etat.json avant/après le push et envoie une notification ntfy."""
import datetime, json, os, subprocess, urllib.request

SITE = "https://butoul20.github.io/repas-coloc/"


def etat(ref):
    try:
        return json.loads(subprocess.run(["git", "show", f"{ref}:data/etat.json"], capture_output=True, text=True, check=True).stdout)
    except Exception:
        return {}


def jour(d):
    try:
        x = datetime.date.fromisoformat(d)
    except Exception:
        return d
    j = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"][x.weekday()]
    m = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"][x.month - 1]
    return f"{j} {x.day} {m}"


def message(a, b):
    ca, cb = a.get("courses", {}), b.get("courses", {})
    sa, sb = ca.get("statut"), cb.get("statut")
    if cb.get("erreur") and cb.get("erreur") != ca.get("erreur"):
        return "⚠️ Panier Leclerc", cb["erreur"], "high", SITE
    if sa == sb:
        return None
    if sb == "panier_demande":
        qui = cb.get("demande", {}).get("par", "Quelqu'un")
        return "🛒 Panier demandé", f"{qui} a demandé le panier Leclerc Drive. Le Tiny PC le remplit dans les minutes qui viennent.", "default", SITE
    if sb == "panier_pret":
        p = cb.get("panier", {})
        pb = [x for x in p.get("articles", []) if x.get("etat") not in (None, "ok")]
        txt = f"Total {p.get('total', '?')}. " + (f"{len(pb)} article(s) à vérifier. " if pb else "") + "À valider et payer sur Leclerc Drive, puis « C'est commandé » dans Popote."
        return "💳 Panier prêt à payer", txt, "high", "https://www.leclercdrive.fr/"
    if sb == "commande":
        r = cb.get("retrait", {})
        quand = (jour(r.get("le", "")) + (" " + r["heure"] if r.get("heure") else "")).strip()
        return "📦 Courses commandées", f"Retrait {quand}." if quand else "Commande passée.", "default", SITE
    if sb == "recupere":
        return "✅ Courses récupérées", f"Par {cb.get('recupere', {}).get('par', '?')}. Bon appétit !", "low", SITE
    return None


def main():
    topic = os.environ.get("NTFY_TOPIC")
    avant = os.environ.get("AVANT", "")
    a = etat(avant) if avant and set(avant) != {"0"} else {}
    m = message(a, etat("HEAD"))
    print("message :", m)
    if not m or not topic:
        return
    titre, corps, prio, clic = m
    prio = {"low": 2, "default": 3, "high": 4}[prio]
    data = json.dumps({"topic": topic, "title": titre, "message": corps, "priority": prio, "click": clic}).encode()
    req = urllib.request.Request("https://ntfy.sh/", data=data, method="POST", headers={"Content-Type": "application/json"})
    urllib.request.urlopen(req, timeout=20)


if __name__ == "__main__":
    main()
