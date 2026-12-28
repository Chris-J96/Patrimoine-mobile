"""Analyse poussée des 10 plus grosses cryptos cotées en dollars sur Crypto.com (données publiques uniquement).

Pour chaque crypto : tendance, creux récent, zones d'achat, probabilités simulées et état selon des règles fixes.
reperes.json contient les résultats historiques (cycles du bitcoin, fiabilité des règles), calculés une fois.
"""
import json, os, time

import numpy as np

from moteur import cg, http_json

CDC = "https://api.crypto.com/exchange/v1/public/"
STABLES = {"USDT", "USDC", "USDS", "USDE", "DAI", "RLUSD", "PYUSD", "USD1", "FDUSD", "XAUT", "PAXG", "FIGR_HELOC", "WBTC", "WETH", "STETH", "WSTETH", "CBBTC"}
SECOURS = [("bitcoin", "BTC", "Bitcoin"), ("ethereum", "ETH", "Ethereum"), ("ripple", "XRP", "XRP"), ("solana", "SOL", "Solana"),
           ("hyperliquid", "HYPE", "Hyperliquid"), ("dogecoin", "DOGE", "Dogecoin"), ("chainlink", "LINK", "Chainlink"),
           ("cardano", "ADA", "Cardano"), ("stellar", "XLM", "Stellar"), ("bitcoin-cash", "BCH", "Bitcoin Cash")]
SOMMET_BTC = "2025-10-06"


def bougies(sym, pages=1):
    """Bougies journalières : liste triée [ts, haut, bas, clôture]."""
    out, fin = {}, None
    for _ in range(pages):
        d = http_json(f"{CDC}get-candlestick?instrument_name={sym}_USD&timeframe=1D&count=300" + (f"&end_ts={fin}" if fin else ""))["result"]["data"]
        for x in d:
            out[x["t"]] = [x["t"] / 1000, float(x["h"]), float(x["l"]), float(x["c"])]
        if len(d) < 250 or fin == d[0]["t"]:
            break
        fin = d[0]["t"]
        time.sleep(.3)
    return [out[k] for k in sorted(out)]


def classement():
    cotes = {x["i"] for x in http_json(CDC + "get-tickers")["result"]["data"]}
    try:
        m = cg("/coins/markets", {"vs_currency": "usd", "order": "market_cap_desc", "per_page": 50, "page": 1})
        l = [(c["id"], c["symbol"].upper(), c["name"], c.get("ath_change_percentage")) for c in m
             if c["symbol"].upper() not in STABLES and c["symbol"].upper() + "_USD" in cotes]
        if len(l) >= 10:
            return l[:10]
    except Exception:
        pass
    return [(*c, None) for c in SECOURS]


def rsi(c, n=14):
    d = np.diff(c)
    up = dn = 0.0
    for v in d:
        up += (max(v, 0) - up) / n
        dn += (max(-v, 0) - dn) / n
    return 100 - 100 / (1 + up / dn) if dn else 100.0


def simuler(c, jours, n=8000, bloc=10):
    """Simulation par blocs de 10 jours tirés des 24 derniers mois (au plus), sans tendance."""
    r = np.diff(np.log(c))[-730:]
    r = r - r.mean()
    g = np.random.default_rng(7)
    deb = g.integers(0, len(r) - bloc + 1, (n, jours // bloc))
    chemins = np.cumsum(r[deb[:, :, None] + np.arange(bloc)].reshape(n, -1), axis=1)
    return np.exp(chemins.min(axis=1)), np.exp(chemins.max(axis=1))


def fiche(b, taux):
    h, l, c = (np.array([x[i] for x in b]) for i in (1, 2, 3))
    p = c[-1]
    mm = np.convolve(c, np.ones(50) / 50, "valid")  # mm[-1] = moyenne 50 jours actuelle
    creux = l[-63:-3].min()  # plus bas des 60 jours, hors 3 derniers
    ab = c[-3:] > mm[-3:]
    if p < creux:
        etat = "casse"
    elif ab.all():
        etat = "tendu" if p > mm[-1] * 1.25 else "reprise"
    elif p <= creux * 1.10:
        etat = "repli"
    elif p > mm[-1] * .97:
        etat = "proche"
    else:
        etat = "attendre"
    croise = None  # date de passage si le prix reste stable
    if p < mm[-1]:
        s = list(c[-50:])
        for j in range(1, 61):
            s.append(p)
            if np.mean(s[-50:]) <= p:
                croise = j
                break
    proba = {}
    for j in (30, 90):
        mi, mx = simuler(c, j)
        proba[str(j)] = {"repli": round(float((p * mi <= creux * 1.10).mean()) * 100), "creux": round(float((p * mi <= creux).mean()) * 100),
                         "panique": round(float((p * mi <= creux * .93).mean()) * 100), "mm50": round(float((p * mx >= mm[-1]).mean()) * 100)}
    e = lambda v: float(f"{v * taux:.6g}")
    return {"etat": etat, "prix": e(p), "mm50": e(mm[-1]), "creux": e(creux), "repli": [e(creux), e(creux * 1.10)],
            "panique": [e(creux * .855), e(creux * .93)], "rebond": round((p / creux - 1) * 100, 1), "ecart_mm50": round((p / mm[-1] - 1) * 100, 1),
            "var90": round((p / c[-91] - 1) * 100, 1), "rsi": round(rsi(c[-250:])), "clotures": int(ab.sum()), "croise": croise, "proba": proba, "jours": len(c),
            "courbe": [e(v) for v in c[-180:]], "moyenne": [e(v) for v in mm[-180:]] if len(mm) >= 180 else [None] * (min(180, len(c)) - len(mm)) + [e(v) for v in mm]}


def analyser(taux):
    """taux : valeur d'un dollar en euros."""
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "reperes.json"), encoding="utf-8") as f:
        rep = json.load(f)
    out = {"ts": int(time.time()), "cryptos": [], "erreurs": {}, "regles": rep["regles"], "ensemble": rep["ensemble"], "cycles": rep["cycles"]}
    for i, s, nom, ath in classement():
        try:
            b = bougies(s, 3)
            if len(b) < 120:
                raise ValueError("historique trop court")
            x = {"id": i, "s": s, "nom": nom, "sommet": None if ath is None else round(ath), **fiche(b, taux)}
            if s in rep["par_crypto"]:
                x["passe"] = rep["par_crypto"][s]
            out["cryptos"].append(x)
            if s == "BTC":
                t0 = time.mktime(time.strptime(SOMMET_BTC, "%Y-%m-%d"))
                z = [k for k in b if k[0] >= t0 - 43200]
                out["cycle"] = {"jour": len(z) - 1, "jour_creux": int(np.argmin([k[2] for k in z])),
                                "pts": [round(k[3] / z[0][3] * 100, 1) for k in z[::7]]}
        except Exception as e:
            out["erreurs"][s] = str(e)
    if len(out["cryptos"]) < 5:
        raise RuntimeError(f"analyse incomplète : {out['erreurs']}")
    return out


if __name__ == "__main__":
    r = analyser(1 / 1.0706)
    for x in r["cryptos"]:
        print(x["s"], x["etat"], x["prix"], x["mm50"], x["repli"], x["ecart_mm50"], x["croise"], x["proba"]["90"], x["jours"])
    print(r["cycle"]["jour"], r["cycle"]["jour_creux"], r["erreurs"], len(json.dumps(r)))
