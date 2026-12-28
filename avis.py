"""Notification ntfy quand une crypto passe en « Zone d'achat » ou « Reprise », même appli fermée.

Le sujet ntfy est lu dans le secret GitHub NTFY_TOPIC : il n'est jamais écrit dans le dépôt ni publié.
"""
import json, os, urllib.request

SERVEUR, REPOS = "https://ntfy.sh/", 5 * 86400  # pas deux fois le même avis pour une crypto en 5 jours
TITRES = {"repli": "{nom} : zone d'achat atteinte", "reprise": "{nom} : reprise confirmée"}


def euros(v):
    t = f"{v:,.4f}" if v < 1 else f"{v:,.2f}" if v < 100 else f"{v:,.0f}"
    return t.replace(",", " ").replace(".", ",") + " €"


def envoyer(sujet, titre, message, etiquette):
    corps = json.dumps({"topic": sujet, "title": titre, "message": message, "priority": 4, "tags": [etiquette]}).encode()
    urllib.request.urlopen(urllib.request.Request(SERVEUR, data=corps, headers={"Content-Type": "application/json"}), timeout=15).read()


def prevenir(analyse, avis, maintenant, envoi=envoyer):
    """avis : ce qui a déjà été envoyé. Renvoie la version à jour."""
    sujet = os.environ.get("NTFY_TOPIC", "").strip()
    avis = {"etats": {}, "envois": {}, "actif": False, **(avis or {})}
    if not sujet:
        return avis
    if not avis["actif"]:
        envoi(sujet, "Patrimoine : alertes activées", "Tu seras prévenu quand une crypto passe en zone d'achat ou en reprise.", "white_check_mark")
        avis["actif"] = True
    for x in analyse["cryptos"]:
        s, e = x["s"], x["etat"]
        if e in TITRES and x["jours"] >= 365 and avis["etats"].get(s) != e and maintenant - avis["envois"].get(f"{s}:{e}", 0) > REPOS:
            suite = f"Plus bas possible : {euros(x['panique'][1])}" if e == "repli" else f"Annulé sous {euros(x['mm50'])}"
            envoi(sujet, TITRES[e].format(nom=x["nom"]), f"Une première part est possible · Prix : {euros(x['prix'])}\n{suite}", "bell")
            avis["envois"][f"{s}:{e}"] = maintenant
        avis["etats"][s] = e
    return avis
