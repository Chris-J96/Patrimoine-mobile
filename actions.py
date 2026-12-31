"""Analyse des actions et ETF suivis (cours publics Yahoo Finance, dividendes compris).

Note de 0 à 100 (profond.py) : graphiques, indicateurs, volumes et actualités. Tests sur 60 titres et indices : reperes.json.
"""
import json, os, time, urllib.parse

import numpy as np
import pandas as pd

from analyse import simuler
from moteur import http_json
from news import actualites
from profond import verdict

ETF = {"WPEA.PA", "CW8.PA", "DCAM.PA", "ESE.PA", "PUST.PA", "PAEEM.PA"}
MONDE = "CW8.PA"
SUJETS = {"MC.PA": ("LVMH", ["lvmh"]), "AI.PA": ("Air Liquide", ["air liquide"]), "SU.PA": ("Schneider Electric", ["schneider"]), "CS.PA": ("AXA assurance", ["axa"]),
          "SAN.PA": ("Sanofi", ["sanofi"]), "RMS.PA": ("Hermès luxe", ["hermes"]), "ASML.AS": ("ASML", ["asml"]), "TTE.PA": ("TotalEnergies", ["totalenergies"]),
          "NOVO-B.CO": ("Novo Nordisk", ["novo nordisk", "novo"]), "OR.PA": ("L'Oréal", ["l'oreal", "loreal", "l’oreal"]), "BNP.PA": ("BNP Paribas", ["bnp"]), "AIR.PA": ("Airbus", ["airbus"]),
          "ESE.PA": ("S&P 500 Wall Street", ["s&p 500", "wall street"]), "PUST.PA": ("Nasdaq", ["nasdaq"]), "PAEEM.PA": ("marchés émergents bourse", ["emergents", "emergent"])}


def serie(sym):
    r = http_json("https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(sym) + "?range=5y&interval=1d&events=div")["chart"]["result"][0]
    q = r["indicators"]["quote"][0]
    aj = (r["indicators"].get("adjclose") or [{}])[0].get("adjclose") or q["close"]
    l = [(t, c, a, h or c, b or c, v or 0) for t, c, a, h, b, v in zip(r["timestamp"], q["close"], aj, q["high"], q["low"], q["volume"]) if c and a]
    k = np.array([x[2] / x[1] for x in l])  # dividendes compris
    x = pd.DataFrame({"h": [z[3] for z in l] * k, "l": [z[4] for z in l] * k, "c": [z[2] for z in l], "v": [float(z[5]) for z in l]}, index=pd.to_datetime([z[0] for z in l], unit="s"))
    div = [d["amount"] for d in (r.get("events", {}).get("dividends") or {}).values() if d["date"] > time.time() - 365 * 86400]
    return {"cur": r["meta"]["currency"], "c": np.array([x[1] for x in l], float), "a": np.array([x[2] for x in l], float), "div": sum(div), "x": x}


def an(a):
    return (a[-1] / a[-253] - 1) * 100 if len(a) > 252 else None


def fiche(sym, d, taux, monde, news):
    a, p, t = d["a"], float(d["c"][-1]), taux
    e = lambda v: float(f"{float(v) * t:.6g}")
    etf = sym in ETF
    v = verdict(d["x"], "etf" if etf else "action", None, news)
    v["niveaux"] = {k: [[e(z), nb] for z, nb in v.pop(k)] for k in ("supports", "resistances")}
    n = v["note"]
    etat = "etf" if etf else "favorable" if n >= 60 else "neutre" if n >= 40 else "defavorable"
    ch = simuler(d["c"], 60)
    mois, bas, haut = ch[:, :21], ch.min(axis=1), ch.max(axis=1)
    rr = np.diff(np.log(a[-253:]))
    pire = float((a / np.maximum.accumulate(a) - 1).min() * 100)
    p1 = an(a)
    return {"sym": sym, "etf": etf, "etat": etat, "prix": e(p), **v, "news": news, "an1": None if p1 is None else round(p1, 1),
            "monde": None if p1 is None or monde is None else round(p1 - monde, 1), "agitation": round(float(rr.std() * 252 ** .5 * 100)), "pire": round(pire), "annees": round(len(a) / 252),
            "dividende": round(d["div"] / p * 100, 1) if d["div"] else 0, "tendance": "hausse" if p > d["c"][-50:].mean() else "baisse",
            "fourchette": [e(p * np.quantile(mois.min(axis=1), .06)), e(p * np.quantile(mois.max(axis=1), .94))],
            "prev": {"bas50": e(p * np.quantile(bas, .5)), "bas25": e(p * np.quantile(bas, .25)), "haut50": e(p * np.quantile(haut, .5)), "haut25": e(p * np.quantile(haut, .75))},
            "courbe": [e(v) for v in d["c"][-126:]]}


def analyser_actions(symboles, taux, ancien=None):
    """taux : fonction devise -> valeur en euros."""
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "reperes.json"), encoding="utf-8") as f:
        fiab = json.load(f)["notes"]
    out, s = {"v": 2, "ts": int(time.time()), "titres": [], "erreurs": {}, "fiabilite": fiab}, {}
    for y in symboles:
        try:
            s[y] = serie(y)
        except Exception as e:
            out["erreurs"][y] = str(e)
        time.sleep(.3)
    act = actualites([(y, *SUJETS[y], "bourse") for y in s if y in SUJETS], ["bourse"], {"_bourse": (ancien or {}).get("news"), **{t["sym"]: t.get("news") for t in (ancien or {}).get("titres", []) if t["sym"] in SUJETS}})
    out["news"] = act["par"].get("_bourse")
    out["erreurs"].update({"news " + k: v for k, v in act["erreurs"].items()})
    monde = an(s[MONDE]["a"]) if MONDE in s else None
    for y, d in s.items():
        try:
            if len(d["a"]) < 300:
                raise ValueError("historique trop court")
            out["titres"].append(fiche(y, d, taux(d["cur"]), monde, act["par"].get(y) or act["par"].get("_bourse")))
        except Exception as e:
            out["erreurs"][y] = str(e)
    if not out["titres"]:
        raise RuntimeError(str(out["erreurs"]))
    out["titres"].sort(key=lambda x: (not x["etf"], -x["note"]))
    return out
