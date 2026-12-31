"""Analyse poussée des 10 plus grosses cryptos cotées en dollars sur Crypto.com (données publiques uniquement).

Le niveau de prix compare le cours à sa moyenne des 2 dernières années : testé sur 9 cryptos, sans utiliser le record.
reperes.json contient la fiabilité mesurée de chaque niveau.
"""
import calendar, json, os, time

import numpy as np

from moteur import cg, http_json

CDC = "https://api.crypto.com/exchange/v1/public/"
STABLES = {"USDT", "USDC", "USDS", "USDE", "DAI", "RLUSD", "PYUSD", "USD1", "FDUSD", "XAUT", "PAXG", "FIGR_HELOC", "WBTC", "WETH", "STETH", "WSTETH", "CBBTC"}
SECOURS = [("bitcoin", "BTC", "Bitcoin"), ("ethereum", "ETH", "Ethereum"), ("ripple", "XRP", "XRP"), ("solana", "SOL", "Solana"),
           ("hyperliquid", "HYPE", "Hyperliquid"), ("dogecoin", "DOGE", "Dogecoin"), ("chainlink", "LINK", "Chainlink"),
           ("cardano", "ADA", "Cardano"), ("stellar", "XLM", "Stellar"), ("bitcoin-cash", "BCH", "Bitcoin Cash")]
SOMMET_BTC = "2025-10-06"
FOURCHETTE = .05  # testé : le prix reste dans la fourchette à 30 jours 78 % du temps


def bougies(sym, pages=1):
    """Bougies journalières : liste triée [ts, haut, bas, clôture, volume]."""
    out, fin = {}, None
    for _ in range(pages):
        d = http_json(f"{CDC}get-candlestick?instrument_name={sym}_USD&timeframe=1D&count=300" + (f"&end_ts={fin}" if fin else ""))["result"]["data"]
        for x in d:
            out[x["t"]] = [x["t"] / 1000, float(x["h"]), float(x["l"]), float(x["c"]), float(x["v"])]
        if len(d) < 250 or fin == d[0]["t"]:
            break
        fin = d[0]["t"]
        time.sleep(.3)
    return [out[k] for k in sorted(out)]


def classement():
    cotes = {x["i"] for x in http_json(CDC + "get-tickers")["result"]["data"]}
    try:
        m = cg("/coins/markets", {"vs_currency": "usd", "order": "market_cap_desc", "per_page": 50, "page": 1})
        l = [(c["id"], c["symbol"].upper(), c["name"], c.get("ath_date")) for c in m
             if c["symbol"].upper() not in STABLES and c["symbol"].upper() + "_USD" in cotes]
        if len(l) >= 10:
            return l[:10]
    except Exception:
        pass
    return [(*c, None) for c in SECOURS]


def niveau(c, fenetre=730):
    """Écart au prix moyen des 2 dernières années, et sa place sur la jauge (0 = très bas, 100 = très cher)."""
    m = float(np.mean(c[-fenetre:]))
    r = float(c[-1]) / m
    return m, r, round(float(np.interp(r, [.3, .7, 1, 1.2, 2.5], [3, 28, 52, 68, 97])))


def simuler(c, jours=90, n=8000, bloc=10):
    """Trajectoires possibles, sans supposer de hausse ni de baisse.

    Mouvements des 24 derniers mois, remis à l'échelle de l'agitation actuelle, qui revient peu à peu vers la normale.
    """
    r = np.diff(np.log(c))[-730:]
    r = r - r.mean()
    v, x = np.empty(len(r)), float((r[:30] ** 2).mean())
    for i, y in enumerate(r):  # agitation estimée avec le passé seulement
        v[i] = x
        x += (y * y - x) * 2 / 46
    v = np.maximum(np.sqrt(v), .3 * r.std())
    z = r / v
    z /= z.std()
    w = np.exp(-np.arange(jours) / 60)
    ech = np.sqrt(w * x + (1 - w) * r.var())
    deb = np.random.default_rng(7).integers(0, len(z) - bloc + 1, (n, jours // bloc))
    return np.exp(np.cumsum(z[deb[:, :, None] + np.arange(bloc)].reshape(n, -1) * ech, axis=1))


def fiche(b, taux, rep, record, ancien, maintenant):
    """État d'une crypto. rep : son passé (reperes.json) ; record : date du record absolu ; ancien : fiche précédente."""
    h, l, c, vo = (np.array([x[i] for x in b]) for i in (1, 2, 3, 4))
    p = float(c[-1])
    e = lambda v: float(f"{float(v) * taux:.6g}")
    mm = np.convolve(c, np.ones(50) / 50, "valid")
    ch = simuler(c)
    bas, haut = ch.min(axis=1), ch.max(axis=1)
    b30, h30 = ch[:, :30].min(axis=1), ch[:, :30].max(axis=1)
    x = {"prix": e(p), "var90": round((p / c[-91] - 1) * 100, 1), "tendance": "hausse" if (c[-3:] > mm[-3:]).all() else "baisse" if (c[-3:] < mm[-3:]).all() else "hésite",
         "mm50": e(mm[-1]), "jours": len(c), "courbe": [e(v) for v in c[-180:]],
         "fourchette": [e(p * np.quantile(b30, FOURCHETTE)), e(p * np.quantile(h30, 1 - FOURCHETTE))],
         "prev": {"bas50": e(p * np.quantile(bas, .5)), "bas25": e(p * np.quantile(bas, .25)), "haut50": e(p * np.quantile(haut, .5)), "haut25": e(p * np.quantile(haut, .75))}}
    # paliers d'achat : gardés 7 jours pour qu'un ordre posé reste valable, refaits s'ils sont dépassés
    a = ancien or {}
    if a.get("paliers") and maintenant - a.get("paliers_ts", 0) < 7 * 86400 and x["prix"] > a["paliers"][1] and x["prix"] < a["paliers"][0] * 1.35:
        x["paliers"], x["paliers_ts"] = a["paliers"], a["paliers_ts"]
    else:
        x["paliers"], x["paliers_ts"] = [x["prev"]["bas50"], x["prev"]["bas25"]], maintenant
    x["chances"] = [round(float((e(p) * bas <= v).mean()) * 100) for v in x["paliers"]]
    # élan : une hausse portée par de gros volumes a plus souvent continué (testé sur BTC et ETH seulement)
    fort, h3 = float(vo[-3:].mean() / vo[-30:].mean()), p / c[-4] - 1
    x["volume"], x["hausse3"] = round(fort, 1), round(h3 * 100, 1)
    x["elan"] = "depart" if fort > 2 and p > c[-20:].mean() else "faible" if h3 > .04 and fort < 1.2 else "calme"
    if not rep or len(c) < 365:
        return {**x, "etat": "court", "fragile": False}
    m, r, jauge = niveau(c)
    etat = "bas" if r < .7 else "plutot" if r < 1 else "moyen" if r < 1.2 else "cher"
    record = (record or rep["record"] + "-06-01")[:10]
    age = (maintenant - calendar.timegm(time.strptime(record, "%Y-%m-%d"))) / 31557600
    return {**x, "etat": etat, "jauge": jauge, "moyenne": e(m), "ecart": round((r - 1) * 100), "fragile": age > 3, "record": record[:4],
            "passe": {k: rep[k] for k in ("gagnants", "med", "depuis", "semaines")}}


def suivre(suivi, cryptos, bougies_par, maintenant):
    """Note la fourchette à 30 jours une fois par semaine, puis vérifie si le prix y est resté."""
    suivi = {"attente": [], "ok": 0, "total": 0, **(suivi or {})}
    reste = []
    for t, s, bas, haut in suivi["attente"]:
        if maintenant - t < 30 * 86400:
            reste.append([t, s, bas, haut])
        elif s in bougies_par:
            f = [k for k in bougies_par[s] if t + 86400 <= k[0] <= t + 30 * 86400]
            if f:
                suivi["total"] += 1
                suivi["ok"] += int(min(k[2] for k in f) >= bas and max(k[1] for k in f) <= haut)
    if not reste or maintenant - max(k[0] for k in reste) > 7 * 86400 - 3600:
        reste += [[maintenant, x["s"], *x["fourchette_usd"]] for x in cryptos if x["etat"] != "court"]
    return {**suivi, "attente": reste}


def analyser(taux, ancien=None):
    """taux : valeur d'un dollar en euros. ancien : analyse précédente (paliers en cours, suivi des prévisions)."""
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "reperes.json"), encoding="utf-8") as f:
        rep = json.load(f)
    ancien = ancien if (ancien or {}).get("v") in (2, 3) else {}
    avant, now, bg = {x["s"]: x for x in ancien.get("cryptos", [])}, int(time.time()), {}
    out = {"v": 3, "ts": now, "cryptos": [], "erreurs": {}, "niveaux": rep["niveaux"], "depart": rep["depart"], "cycles": rep["cycles"]}
    for i, s, nom, record in classement():
        try:
            b = bg[s] = bougies(s, 3)
            if len(b) < 120:
                raise ValueError("historique trop court")
            x = {"id": i, "s": s, "nom": nom, **fiche(b, taux, rep["par_crypto"].get(s), record, avant.get(s), now)}
            x["fourchette_usd"] = [v / taux for v in x["fourchette"]]
            out["cryptos"].append(x)
            if s == "BTC":
                t0 = calendar.timegm(time.strptime(SOMMET_BTC, "%Y-%m-%d"))
                z = [k for k in b if k[0] >= t0]
                out["cycle"] = {"jour": len(z) - 1, "jour_creux": int(np.argmin([k[2] for k in z])), "pts": [round(k[3] / z[0][3] * 100, 1) for k in z[::7]]}
        except Exception as e:
            out["erreurs"][s] = str(e)
    if len(out["cryptos"]) < 5:
        raise RuntimeError(f"analyse incomplète : {out['erreurs']}")
    out["suivi"] = suivre(ancien.get("suivi"), out["cryptos"], bg, now)
    for x in out["cryptos"]:
        del x["fourchette_usd"]
    out["cryptos"].sort(key=lambda x: (x["etat"] == "court", x["fragile"]))  # solides d'abord, sinon par taille
    return out


if __name__ == "__main__":
    r = analyser(1 / 1.0642)
    for x in r["cryptos"]:
        print(x["s"], x["etat"], "FRAGILE" if x["fragile"] else "", x.get("jauge"), x.get("ecart"), x["elan"], x["volume"], x["hausse3"], x["prix"], "paliers", x["paliers"], x["chances"], "30j", x["fourchette"], x["prev"], x["tendance"], x.get("record"))
    print(r["cycle"]["jour"], r["cycle"]["jour_creux"], r["erreurs"], len(json.dumps(r)), r["suivi"]["attente"][:1])
