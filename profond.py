"""Note globale de chaque titre : tendance, élan (RSI, MACD…), marché (volumes, peur, positions), niveau de prix et actualités.

Les poids sont fixes et n'ont pas été réglés pour embellir les résultats. La part de gains par note, mesurée sur le passé
(hors actualités, dont l'historique n'est pas disponible), est dans reperes.json.
"""
import numpy as np
import pandas as pd

SEUILS = {"crypto": (-.20, -.05, .06, .23), "action": (-.23, .02, .23, .43), "etf": (-.12, .13, .33, .49)}
NEWS_MAX = 6  # les actualités déplacent la note de 6 points au plus : leur effet n'a pas pu être testé


def rsi(c, n=14):
    d = c.diff()
    a, b = d.clip(lower=0).ewm(alpha=1 / n).mean(), (-d.clip(upper=0)).ewm(alpha=1 / n).mean()
    return 100 - 100 / (1 + a / b)


def indicateurs(x, act=False):
    """x : colonnes h, l, c, v. act : titre de bourse (5 séances par semaine)."""
    c, h, l, v = x.c, x.h, x.l, x.v.replace(0, np.nan)
    r, f = np.log(c).diff(), pd.DataFrame(index=c.index)
    s, an, w = r.rolling(90).std(), 252 if act else 365, 5 if act else 7
    m50, m200 = c.rolling(50).mean(), c.rolling(200).mean()
    f["ma50"], f["ma200"], f["pente50"] = np.log(c / m50) / s, np.log(c / m200) / s, np.log(m50 / m50.shift(20)) / s
    f["cross"] = m50 / m200 - 1
    f["rsi"], f["rsiw"] = rsi(c), rsi(c, 14 * w)
    m = c.ewm(span=12).mean() - c.ewm(span=26).mean()
    f["macd"] = (m - m.ewm(span=9).mean()) / c / s
    m = c.ewm(span=12 * w).mean() - c.ewm(span=26 * w).mean()
    f["macdw"] = (m - m.ewm(span=9 * w).mean()) / c / s
    f["boll"] = (c - c.rolling(20).mean()) / (2 * c.rolling(20).std())
    f["donch"] = (c - l.rolling(60).min()) / (h.rolling(60).max() - l.rolling(60).min())
    f["r30"] = np.log(c / c.shift(30)) / s
    f["vol"] = np.log(v.rolling(5).mean() / v.rolling(50).mean())
    f["obv"] = (np.sign(r) * v).rolling(20).sum() / v.rolling(20).sum()
    f["niv"] = np.log(c / c.rolling(2 * an, min_periods=300).mean())
    return f


def piliers(f, act=False):
    """Chaque pilier va de -1 (défavorable) à +1 (favorable). f doit aussi contenir fg, fund et br30 pour les cryptos."""
    k = lambda v: np.clip(v, -1, 1)
    p = pd.DataFrame(index=f.index)
    p["ma200"], p["ma50"], p["pente50"], p["donch"] = k(f.ma200 / 12), k(f.ma50 / 6), k(f.pente50 / 5), k((f.donch - .5) * 2)
    p["rsi"] = np.select([f.rsi < 30, f.rsi < 45, f.rsi < 55, f.rsi < 70, f.rsi < 78], [.3, -.4, 0, .6, .1], -.6)
    p["rsiw"] = np.select([f.rsiw < 38, f.rsiw < 46, f.rsiw < 60], [.6, 0, .4], -.4)
    p["macd"], p["macdw"] = k(f.macd / .5), k(f.macdw / 2)
    p["boll"] = np.where(f.boll > 1.1, -.4, np.where(f.boll < -1.1, .3, k(f.boll) * .5))
    p["obv"] = k(f.obv * (2 if act else 3))
    if not act:
        p["fg"] = np.where(f.fg < 20, .5, np.where(f.fg > 75, -.7, 0))
        p["fund"], p["vol"], p["br30"] = k(-f.fund / 2) * .7, k(f.vol) * np.sign(f.ma50) * .5, k(f.br30 / 6) * .5
    p["niv"] = k(-f.niv / .5)
    p = p.fillna(0)
    g = pd.DataFrame({"tendance": p[["ma50", "ma200", "pente50", "donch"]].mean(axis=1), "elan": p[["rsi", "rsiw", "macd", "macdw", "boll"]].mean(axis=1)})
    if act:  # le niveau de prix n'a rien apporté sur les actions : il n'est pas utilisé
        g["marche"] = p.obv
        g["total"] = .4 * g.tendance + .4 * g.elan + .2 * g.marche
    else:
        g["marche"], g["niveau"] = p[["obv", "fg", "fund", "vol", "br30"]].sum(axis=1) / 3.2, p.niv
        g["total"] = .25 * g.tendance + .25 * g.elan + .2 * g.marche + .3 * g.niveau
    return p, g


def en_note(total, genre):
    return np.interp(total, [-.7, *SEUILS[genre], .75], [0, 20, 40, 60, 80, 100])


def zones(x, n=250, pas=5):
    """Supports et résistances : prix où le cours a déjà rebondi ou buté, les plus proches d'abord."""
    x = x.iloc[-n:]
    h, l, p = x.h.values, x.l.values, float(x.c.iloc[-1])
    tol = max(.015, .8 * float(np.log(x.c).diff().std()))
    pts = [h[i] for i in range(pas, len(h) - pas) if h[i] == h[i - pas:i + pas + 1].max()] + [l[i] for i in range(pas, len(l) - pas) if l[i] == l[i - pas:i + pas + 1].min()]
    g = []
    for v in sorted(pts):
        if g and v / g[-1][0] - 1 < tol:
            g[-1].append(v)
        else:
            g.append([v])
    z = [(float(np.mean(k)), len(k)) for k in g if len(k) > 1]
    bas, haut = [k for k in z if k[0] < p * .995], [k for k in z if k[0] > p * 1.005]
    return {"supports": bas[::-1][:2], "resistances": haut[:2]}


def structure(x):
    """Sommets et creux du graphique sur les 6 derniers mois."""
    x = x.iloc[-180:]
    h, l, n = x.h.values, x.l.values, 8
    ph = [h[i] for i in range(n, len(h) - n) if h[i] == h[i - n:i + n + 1].max()]
    pl = [l[i] for i in range(n, len(l) - n) if l[i] == l[i - n:i + n + 1].min()]
    if len(ph) < 2 or len(pl) < 2:
        return "indécis"
    a, b = ph[-1] > ph[-2], pl[-1] > pl[-2]
    return "montant" if a and b else "descendant" if not a and not b else "indécis"


def verdict(x, genre, extra=None, news=None):
    """Dernière séance : note de 0 à 100, piliers et détail chiffré de chaque critère."""
    act = genre != "crypto"
    f = indicateurs(x, act)
    for k, v in (extra or {}).items():
        f[k] = v
    p, g = piliers(f, act)
    d, q, t = f.iloc[-1], p.iloc[-1], g.iloc[-1]
    base = float(en_note(t.total, genre))
    s = (news or {}).get("score")
    note = round(float(np.clip(base + (s or 0) * 2 * NEWS_MAX if abs(s or 0) < .5 else base + np.sign(s) * NEWS_MAX, 0, 100)))
    r = lambda v, n=1: None if v is None or not np.isfinite(v) else round(float(v), n)
    det = {"rsi": r(d.rsi, 0), "rsiw": r(d.rsiw, 0), "macd": r(d.macd, 2), "macdw": r(d.macdw, 2), "boll": r(d.boll, 2), "donch": r(d.donch * 100, 0),
           "obv": r(d.obv * 100, 0), "croix": r(d["cross"] * 100), "mm50": r((x.c.iloc[-1] / x.c.iloc[-50:].mean() - 1) * 100), "mm200": r((x.c.iloc[-1] / x.c.iloc[-200:].mean() - 1) * 100),
           "structure": structure(x)}
    if not act:
        det.update(fg=r(d.fg, 0), fund=r(d.fund, 1), niv=r((np.exp(d.niv) - 1) * 100, 0))
    pil = {k: round(float(v) * 100) for k, v in t.items() if k != "total"}
    if s is not None:
        pil["news"] = round(s * 100)
    return {"note": note, "base": round(base), "piliers": pil, "signes": {k: r(v, 2) for k, v in q.items()}, "detail": det, **zones(x)}
