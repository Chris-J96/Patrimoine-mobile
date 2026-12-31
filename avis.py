"""Notification ntfy quand une crypto devient favorable ou touche un palier d'achat, même appli fermée.

Le sujet ntfy est lu dans le secret GitHub NTFY_TOPIC : il n'est jamais écrit dans le dépôt ni publié.
"""
import json, os, urllib.request

SERVEUR, REPOS = "https://ntfy.sh/", 5 * 86400  # pas deux fois le même avis pour une crypto en 5 jours
BON_PRIX = ("bas", "plutot")


def euros(v):
    t = f"{v:,.4f}" if v < 1 else f"{v:,.2f}" if v < 100 else f"{v:,.0f}"
    return t.replace(",", " ").replace(".", ",") + " €"


def envoyer(sujet, titre, message, etiquette):
    corps = json.dumps({"topic": sujet, "title": titre, "message": message, "priority": 4, "tags": [etiquette]}).encode()
    urllib.request.urlopen(urllib.request.Request(SERVEUR, data=corps, headers={"Content-Type": "application/json"}), timeout=15).read()


def prevenir(analyse, avis, maintenant, prix=None, envoi=envoyer):
    """avis : ce qui a déjà été envoyé. prix : cours du moment, vérifiés toutes les 30 minutes. Renvoie la version à jour."""
    sujet = os.environ.get("NTFY_TOPIC", "").strip()
    avis = {"etats": {}, "envois": {}, "actif": False, **(avis or {})}
    if not sujet:
        return avis
    if not avis["actif"]:
        envoi(sujet, "Patrimoine : alertes activées", "Tu seras prévenu quand une crypto devient favorable ou touche un palier d'achat.", "white_check_mark")
        avis["actif"] = True

    def une_fois(cle, titre, message):
        if maintenant - avis["envois"].get(cle, 0) > REPOS:
            envoi(sujet, titre, message, "bell")
            avis["envois"][cle] = maintenant

    for x in analyse["cryptos"]:
        s, e = x["s"], x["etat"]
        if s in ("BTC", "ETH") and x.get("elan") == "depart":
            une_fois(f"{s}:depart", f"{x['nom']} : départ de hausse", f"Prix : {euros(x['prix'])} · Volume {x['volume']} fois la normale\nDans le passé, encore en hausse un mois après dans 65 % des cas (55 % en temps normal).")
        if x["fragile"] or e not in BON_PRIX + ("moyen",):
            avis["etats"][s] = e
            continue
        p = (prix or {}).get(x["id"], {}).get("price") or x["prix"]
        a, b = x["paliers"]
        if e in BON_PRIX and avis["etats"].get(s) in ("moyen", "cher"):
            une_fois(f"{s}:bas", f"{x['nom']} : signaux favorables", f"Note {x['note']} sur 100. Une première part est possible · Prix : {euros(p)}\nOrdres suivants : {euros(a)} et {euros(b)}")
        if p <= b:
            une_fois(f"{s}:2:{x['paliers_ts']}", f"{x['nom']} : 2e palier touché", f"Prix : {euros(p)} · Ordre prévu à {euros(b)}")
            avis["envois"][f"{s}:1:{x['paliers_ts']}"] = maintenant
        elif p <= a:
            une_fois(f"{s}:1:{x['paliers_ts']}", f"{x['nom']} : 1er palier touché", f"Prix : {euros(p)} · Ordre prévu à {euros(a)}\nPalier suivant : {euros(b)}")
        avis["etats"][s] = e
    avis["envois"] = {k: t for k, t in avis["envois"].items() if maintenant - t < 60 * 86400}
    return avis
