"""Analyse poussée des 10 plus grosses cryptos cotées en dollars sur Crypto.com (données publiques uniquement).

Chaque crypto reçoit une note de 0 à 100 (profond.py) qui croise graphiques, indicateurs, marché, niveau de prix et actualités.
reperes.json contient la part d'achats en gain un an plus tard pour chaque note.
"""
import calendar, json, os, time

import numpy as np
import pandas as pd

from moteur import cg, fear_greed, http_json
from news import actualites
from profond import verdict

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


def tableau(b):
    x = pd.DataFrame(b, columns=["t", "h", "l", "c", "v"])
    x.index = pd.to_datetime(x.t, unit="s").dt.normalize()
    return x[~x.index.duplicated()]


def positions(m):
    """Coût payé par les parieurs à la hausse (Deribit) : élevé = trop de monde parie déjà sur la hausse."""
    j, fin = {}, int(time.time() * 1000)
    for k in range(7):
        t = fin - (k + 1) * 30 * 86400000
        for z in http_json(f"https://www.deribit.com/api/v2/public/get_funding_rate_history?instrument_name={m}-PERPETUAL&start_timestamp={t}&end_timestamp={t + 30 * 86400000}")["result"]:
            d = time.strftime("%Y-%m-%d", time.gmtime(z["timestamp"] / 1000))
            j[d] = j.get(d, 0) + z["interest_1h"]
        time.sleep(.2)
    s = pd.Series(j).sort_index()
    return float((s[-7:].mean() - s[-180:].mean()) / s[-180:].std())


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


def fiche(b, taux, rep, record, ancien, maintenant, extra, news):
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
    if len(c) < 365:
        return {**x, "etat": "court", "fragile": False}
    v = verdict(tableau(b), "crypto", extra, news)
    n = v["note"]
    v["niveaux"] = {k: [[e(z), nb] for z, nb in v.pop(k)] for k in ("supports", "resistances")}
    record = (record or (rep["record"] if rep else "2025-01") + "-06-01")[:10]
    age = (maintenant - calendar.timegm(time.strptime(record, "%Y-%m-%d"))) / 31557600
    return {**x, **v, "etat": "bas" if n >= 80 else "plutot" if n >= 60 else "moyen" if n >= 40 else "cher", "fragile": age > 3, "record": record[:4]}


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
    ancien = ancien if (ancien or {}).get("v") in (2, 3, 4) else {}
    avant, now, bg = {x["s"]: x for x in ancien.get("cryptos", [])}, int(time.time()), {}
    out = {"v": 4, "ts": now, "cryptos": [], "erreurs": {}, "notes": rep["notes"], "depart": rep["depart"], "cycles": rep["cycles"]}
    liste = classement()
    fg, pos = np.nan, {}
    try:
        fg = float(fear_greed())
    except Exception as e:
        out["erreurs"]["peur"] = str(e)
    for m in ("BTC", "ETH"):
        try:
            pos[m] = positions(m)
        except Exception as e:
            out["erreurs"]["positions " + m] = str(e)
    act = actualites([(s, nom if len(nom) > 4 and nom not in ("Solana", "Cardano", "Stellar", "Canton") else f"{nom} crypto", [nom.lower(), s.lower()] if len(s) > 2 else [nom.lower()], "crypto") for _, s, nom, _ in liste], ["crypto"], {"_crypto": ancien.get("news"), **{k: v.get("news") for k, v in avant.items()}})
    out["erreurs"].update({"news " + k: v for k, v in act["erreurs"].items()})
    out["news"] = act["par"].get("_crypto")
    try:
        bt = pd.Series({pd.to_datetime(k[0], unit="s").normalize(): k[3] for k in bougies("BTC", 1)})
        br30 = np.log(bt / bt.shift(30)) / np.log(bt).diff().rolling(90).std()
    except Exception:
        br30 = None
    for i, s, nom, record in liste:
        try:
            b = bg[s] = bougies(s, 3)
            if len(b) < 120:
                raise ValueError("historique trop court")
            x = {"id": i, "s": s, "nom": nom, **fiche(b, taux, rep["par_crypto"].get(s), record, avant.get(s), now,
                                                   {"fg": fg, "fund": pos.get(s, pos.get("BTC", np.nan)), "br30": br30 if br30 is not None else np.nan}, act["par"].get(s))}
            x["news"] = act["par"].get(s)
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
    out["cryptos"].sort(key=lambda x: (x["etat"] == "court", x["fragile"], -x.get("note", 0)))
    return out


if __name__ == "__main__":
    r = analyser(1 / 1.0642)
    for x in r["cryptos"]:
        print(x["s"], x.get("note"), x.get("base"), x["etat"], "FRAGILE" if x["fragile"] else "", x.get("piliers"), x.get("detail"), x.get("niveaux"), x["paliers"])
    print(r["erreurs"], len(json.dumps(r)))
