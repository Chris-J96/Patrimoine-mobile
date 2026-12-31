"""Analyse des actions et ETF suivis (cours publics Yahoo Finance, dividendes compris).

Les catégories viennent de tests sur 60 titres et indices européens et américains : reperes.json donne la part de gains à un an.
"""
import json, os, time, urllib.parse

import numpy as np

from analyse import niveau, simuler
from moteur import http_json

ETF = {"WPEA.PA", "CW8.PA", "DCAM.PA", "ESE.PA", "PUST.PA", "PAEEM.PA"}
MONDE = "CW8.PA"


def serie(sym):
    r = http_json("https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(sym) + "?range=5y&interval=1d&events=div")["chart"]["result"][0]
    q = r["indicators"]["quote"][0]
    aj = (r["indicators"].get("adjclose") or [{}])[0].get("adjclose") or q["close"]
    l = [(t, c, a) for t, c, a in zip(r["timestamp"], q["close"], aj) if c and a]
    div = [d["amount"] for d in (r.get("events", {}).get("dividends") or {}).values() if d["date"] > time.time() - 365 * 86400]
    return {"cur": r["meta"]["currency"], "c": np.array([x[1] for x in l], float), "a": np.array([x[2] for x in l], float), "div": sum(div)}


def an(a):
    return (a[-1] / a[-253] - 1) * 100 if len(a) > 252 else None


def fiche(sym, d, taux, monde):
    a, p, t = d["a"], float(d["c"][-1]), taux
    e = lambda v: float(f"{float(v) * t:.6g}")
    m, r, jauge = niveau(a, 504)
    etf = sym in ETF
    etat = "surchauffe" if r > 1.6 else "etf" if etf else "solide" if r >= 1 else "pression" if r >= .85 else "chute"
    ch = simuler(d["c"], 60)
    mois, bas, haut = ch[:, :21], ch.min(axis=1), ch.max(axis=1)
    rr = np.diff(np.log(a[-253:]))
    pire = float((a / np.maximum.accumulate(a) - 1).min() * 100)
    p1 = an(a)
    return {"sym": sym, "etf": etf, "etat": etat, "prix": e(p), "jauge": round(float(np.interp(r, [.6, .85, 1, 1.2, 1.6, 2], [3, 25, 45, 62, 85, 97]))),
            "ecart": round((r - 1) * 100), "moyenne": e(p / r), "an1": None if p1 is None else round(p1, 1),
            "monde": None if p1 is None or monde is None else round(p1 - monde, 1), "agitation": round(float(rr.std() * 252 ** .5 * 100)), "pire": round(pire), "annees": round(len(a) / 252),
            "dividende": round(d["div"] / p * 100, 1) if d["div"] else 0, "tendance": "hausse" if p > d["c"][-50:].mean() else "baisse",
            "fourchette": [e(p * np.quantile(mois.min(axis=1), .06)), e(p * np.quantile(mois.max(axis=1), .94))],
            "prev": {"bas50": e(p * np.quantile(bas, .5)), "bas25": e(p * np.quantile(bas, .25)), "haut50": e(p * np.quantile(haut, .5)), "haut25": e(p * np.quantile(haut, .75))},
            "courbe": [e(v) for v in d["c"][-126:]]}


def analyser_actions(symboles, taux):
    """taux : fonction devise -> valeur en euros."""
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "reperes.json"), encoding="utf-8") as f:
        fiab = json.load(f)["actions"]
    out, s = {"v": 1, "ts": int(time.time()), "titres": [], "erreurs": {}, "fiabilite": fiab}, {}
    for y in symboles:
        try:
            s[y] = serie(y)
        except Exception as e:
            out["erreurs"][y] = str(e)
        time.sleep(.3)
    monde = an(s[MONDE]["a"]) if MONDE in s else None
    for y, d in s.items():
        try:
            if len(d["a"]) < 300:
                raise ValueError("historique trop court")
            out["titres"].append(fiche(y, d, taux(d["cur"]), monde))
        except Exception as e:
            out["erreurs"][y] = str(e)
    if not out["titres"]:
        raise RuntimeError(str(out["erreurs"]))
    ordre = ["etf", "solide", "surchauffe", "pression", "chute"]
    out["titres"].sort(key=lambda x: (not x["etf"], ordre.index(x["etat"])))
    return out
