"""Bilan de l'indicateur (extrait de server.py) : rejoue l'indicateur sur l'historique."""
import time

from moteur import analyse, http_json, verdict


def fear_history(limit=400):
    """Fear & Greed jour par jour : {date ISO: valeur}."""
    d = http_json(f"https://api.alternative.me/fng/?limit={limit}")
    return {time.strftime("%Y-%m-%d", time.gmtime(int(x["timestamp"]))): int(x["value"]) for x in d["data"]}


def bilan_crypto(prices, vols, fear_by_day, seuils=(8, 7, 6)):
    """Rejoue l'indicateur jour après jour sur l'historique disponible.

    Pour chaque seuil : jours où l'alerte « acheter » serait partie, prix moyen d'achat en suivant
    ces alertes, comparé à un achat régulier le même jour de chaque mois, et variation 30 jours après.
    Le RSI 4 h n'existe pas dans l'historique gratuit : il est remplacé par le RSI journalier.
    """
    daily = [p[1] for p in prices]
    dates = [time.strftime("%Y-%m-%d", time.gmtime(p[0] / 1000)) for p in prices]
    start = 130
    days = []
    for i in range(start, len(daily)):
        d = daily[:i + 1]
        r = analyse(d, vols[:i + 1], [], fear_by_day.get(dates[i], 50))
        days.append((i, r))
    if not days:
        return None
    hm = lambda xs: len(xs) / sum(1 / x for x in xs) if xs else None  # prix moyen pour un montant fixe à chaque achat
    monthly = [daily[i] for i, _ in days if dates[i][8:10] == dates[days[0][0]][8:10]] or [daily[days[0][0]]]
    dca = hm(monthly)
    out = {"debut": dates[days[0][0]], "fin": dates[-1], "jours": len(days), "prix_actuel": daily[-1],
           "achat_mensuel": {"n": len(monthly), "prix_moyen": dca}, "seuils": {}}
    for s in seuils:
        sig = [i for i, r in days if verdict(r, s)[1] == "buy"]
        episodes = sum(1 for k, i in enumerate(sig) if k == 0 or i - sig[k - 1] > 3)
        after = [(daily[i + 30] / daily[i] - 1) * 100 for i in sig if i + 30 < len(daily)]
        pm = hm([daily[i] for i in sig])
        out["seuils"][s] = {"jours": len(sig), "episodes": episodes, "prix_moyen": pm,
                            "vs_mensuel": (pm / dca - 1) * 100 if pm and dca else None,
                            "apres_30j": sorted(after)[len(after) // 2] if after else None, "n_30j": len(after)}
    return out

