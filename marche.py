"""Données de marché pour l'appli Patrimoine sur téléphone.

Tourne sur GitHub Actions et écrit site/marche.json : cours, historiques, indicateur crypto et bilan.
Ce fichier ne contient que des données de marché publiques : aucune quantité, aucun montant, aucune donnée perso.
Usage : python marche.py [--force]
"""
import json, os, sys, time, urllib.parse

from moteur import analyse, cg, fear_greed, http_json
from analyse import analyser
from actions import analyser_actions
from avis import prevenir
from bilan import bilan_crypto, fear_history

SORTIE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "site", "marche.json")
SIGNAUX_H, COURBES_H, BILAN_H = 4, 6, 24


def yahoo(symbol, rng="5d", interval="1d"):
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/" + urllib.parse.quote(symbol)
           + "?" + urllib.parse.urlencode({"range": rng, "interval": interval}))
    return http_json(url)["chart"]["result"][0]


def taux_eur(cur, cache):
    if cur == "EUR":
        return 1.0
    if cur not in cache:
        cache[cur] = float(yahoo(f"{cur}EUR=X")["meta"]["regularMarketPrice"])
    return cache[cur]


def precedent():
    """Reprend le dernier fichier publié (historique de l'indicateur, calculs encore récents)."""
    url = os.environ.get("MARCHE_URL", "").strip()
    if not url:
        repo = os.environ.get("GITHUB_REPOSITORY", "")
        if "/" in repo:
            owner, name = repo.split("/", 1)
            url = f"https://{owner.lower()}.github.io/{name}/marche.json"
    for source in (url, None):
        try:
            if source:
                return http_json(source + "?t=" + str(int(time.time())))
            with open(SORTIE, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            continue
    return {}


def main(force=False):
    liste = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "liste.json"), encoding="utf-8"))
    old = precedent()
    now = int(time.time())
    out = {"ts": now, "prix": {}, "courbes": old.get("courbes", {}), "courbes_ts": old.get("courbes_ts", 0),
           "signaux": old.get("signaux", {}), "signaux_ts": old.get("signaux_ts", 0),
           "bilan": old.get("bilan"), "fear": old.get("fear"), "analyse": old.get("analyse"), "actions": old.get("actions"), "avis": old.get("avis"), "erreurs": {}}
    cryptos, actions = liste["cryptos"], liste["actions"]

    # 1. Cours
    try:
        d = cg("/simple/price", {"ids": ",".join(c["sym"] for c in cryptos), "vs_currencies": "eur", "include_24hr_change": "true"})
        for c in cryptos:
            v = d.get(c["sym"]) or {}
            if "eur" in v:
                out["prix"][c["sym"]] = {"price": v["eur"], "chg": v.get("eur_24h_change") or 0, "src": "CoinGecko", "ts": now}
    except Exception as e:
        out["erreurs"]["cryptos"] = str(e)
    fx = {}
    courbes = force or now - out["courbes_ts"] > COURBES_H * 3600
    for a in actions:
        s = a["sym"]
        try:
            r = yahoo(s, "1y" if courbes else "5d", "1d")
            m = r["meta"]
            price, prev, cur = m.get("regularMarketPrice"), m.get("chartPreviousClose") or m.get("previousClose"), m.get("currency") or "EUR"
            div = 100 if cur == "GBp" else 1
            cur = "GBP" if cur == "GBp" else cur
            rate = taux_eur(cur, fx)
            closes = [c for c in r["indicators"]["quote"][0]["close"] if c is not None]
            if len(closes) > 1:
                prev = closes[-2]  # veille de la dernière séance
            if courbes:
                out["courbes"][s] = [round(c / div * rate, 6) for c in closes]
            out["prix"][s] = {"price": price / div * rate, "chg": ((price - prev) / prev * 100) if prev else 0,
                              "src": "Yahoo Finance", "ts": now}
        except Exception as e:
            out["erreurs"][s] = f"Yahoo Finance : {e}"
    if courbes:
        out["courbes_ts"] = now

    # 2. Indicateur crypto (toutes les 4 h) et bilan (une fois par jour)
    signaux = force or now - out["signaux_ts"] > SIGNAUX_H * 3600 - 600
    bilan = force or not out["bilan"] or now - out["bilan"].get("ts", 0) > BILAN_H * 3600
    if signaux or bilan:
        try:
            out["fear"] = fear_greed()
        except Exception as e:
            out["erreurs"]["fear"] = str(e)
        fear_jours = {}
        if bilan:
            try:
                fear_jours = fear_history()
            except Exception:
                pass
        nb = {"ts": now, "cryptos": {}, "errors": {}}
        for c in cryptos:
            s = c["sym"]
            try:
                d = cg(f"/coins/{urllib.parse.quote(s)}/market_chart", {"vs_currency": "eur", "days": 365, "interval": "daily"})
                daily = [p[1] for p in d["prices"]]
                vols = [v[1] for v in d["total_volumes"]]
                out["courbes"][s] = [round(x, 6) for x in daily]
                time.sleep(3)
                if signaux:
                    hd = cg(f"/coins/{urllib.parse.quote(s)}/market_chart", {"vs_currency": "eur", "days": 10})
                    hourly = [p[1] for p in hd["prices"]]
                    time.sleep(3)
                    r = analyse(daily, vols, hourly, out["fear"] if out["fear"] is not None else 50)
                    prev = out["signaux"].get(s, {})
                    hist = (prev.get("hist") or [])[-89:] + [{"ts": now, "score": r["score"], "pos": r["pos"]}]
                    out["signaux"][s] = {**r, "ts": now, "fear": out["fear"], "hist": hist}
                if bilan:
                    b = bilan_crypto(d["prices"], vols, fear_jours)
                    if b:
                        b["nom"] = c["nom"]
                        nb["cryptos"][s] = b
            except Exception as e:
                out["erreurs"][s] = str(e)
                if bilan:
                    nb["errors"][s] = str(e)
        if signaux:
            out["signaux_ts"] = now
        if bilan and nb["cryptos"]:
            out["bilan"] = nb

    # 3. Analyse poussée des 10 grosses cryptos de Crypto.com
    if (out["analyse"] or {}).get("v") != 4 or now - out["analyse"]["ts"] > 50 * 60:
        try:
            out["analyse"] = analyser(taux_eur("USD", fx), old.get("analyse"))
        except Exception as e:
            out["erreurs"]["analyse"] = str(e)
    if signaux or (out["actions"] or {}).get("v") != 2 or now - out["actions"]["ts"] > 3 * 3600:
        try:
            out["actions"] = analyser_actions([a["sym"] for a in actions], lambda d: taux_eur(d, fx), old.get("actions"))
        except Exception as e:
            out["erreurs"]["actions"] = str(e)
    if out["analyse"]:
        try:
            out["avis"] = prevenir(out["analyse"], out["avis"], now, out["prix"])
        except Exception as e:
            out["erreurs"]["avis"] = type(e).__name__  # jamais le détail : il pourrait contenir le sujet

    os.makedirs(os.path.dirname(SORTIE), exist_ok=True)
    with open(SORTIE, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(out['prix'])} cours, {len(out['signaux'])} analyses, erreurs : {out['erreurs'] or 'aucune'}")


if __name__ == "__main__":
    main("--force" in sys.argv)
