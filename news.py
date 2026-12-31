"""Actualités récentes de chaque titre (Google Actualités, presse en français) et leur effet probable.

Le ton est donné par les mots du titre de l'article. C'est approximatif : son poids dans la note reste donc limité.
"""
import html, re, time, unicodedata, urllib.parse, urllib.request
from email.utils import parsedate_to_datetime

import numpy as np

MARCHES = {"crypto": ("marché crypto", ["crypto", "bitcoin", "btc"]), "bourse": ("Bourse CAC 40", ["cac", "bourse", "wall street", "marches"])}
# ni une actualité, ni une information : pages de cotation, conversions, conseils génériques
BRUIT = re.compile(r"cotation|convertisseur|cours (de l.)?action|en temps réel|prédiction|prévision du prix|price prediction|graphique|comment acheter|où acheter|meilleures? crypto|prévente|presale|casino|horoscope|dividende : dates|\bavis\b.*20\d\d|robinhood|turbo|warrant|barriere|actions à suivre|oubliez |meilleur choix|scénarios de notre ia|prix .*\bà \d+ ?h", re.I)
GRAVE = re.compile(r"\bpirat\w+|\bhack\w*|\bfraude|\bfaillite|\bescroquer\w+|\bdétourn\w+|avertissement sur (les )?résultats|profit warning|\brappel massif|\bsuspend\w* (la )?cotation", re.I)
# mots testés sur le titre sans accents ; poids 2 = information forte, 1 = simple mouvement de prix ou d'humeur
BON = [(2, r"accord|partenariat|approuv\w+|autoris\w+|feu vert|adopt\w+|contrat|commande\w*|acquisition|relev\w+ (ses|son|sa|l)|benefices? en hausse|resultats? (record|solides?|superieurs?)|depass\w+ les attentes|entrees nettes|rachats? d.actions|baisse des taux|lancement|victoire|remport\w+|investi\w* (massivement|\d)|achet\w+ (pour|encore|davantage)|accumul\w+|adoption"),
       (1, r"hausses?|bondi\w*|rebondi\w*|rebond|progress\w+|grimp\w+|envol\w+|repren\w+|redress\w+|gagn\w+|repass\w+ au.dessus|au.dessus|optimis\w+|surperform\w+|record|soulagement|soutien|rallye|flamb\w+")]
MAUVAIS = [(2, r"pirat\w+|hack\w*|vols? de|fraude\w*|enquete\w*|amende\w*|sanction\w*|proces|plainte\w*|poursui\w+|faillite|licenci\w+|suppressions? d.emplois|avertissement|abaiss\w+|degrad\w+|sorties nettes|ont quitte|ferme\w* (ses|son)|interdi\w+|rappel\w*|retard\w*|suspend\w*|hausse des taux|hausses des taux|hausse des couts|droits de douane|echec|echou\w+|benefices? en baisse|faille|bug"),
           (1, r"baiss\w+|chut\w+|recul\w*|plong\w+|repli\w*|perd\w*|pertes?|pire|decroch\w+|effondr\w+|craint\w*|menac\w+|risques?|pression|en dessous|sous les|dans le rouge|reflu\w+|declin|essouffl\w+|vend\w* (davantage|massivement)|correction|crise|incertitude\w*")]


def ton(titre):
    """Entre -1 (mauvaise nouvelle) et +1 (bonne nouvelle)."""
    t = plat(titre)
    n = lambda l: sum(w * len(re.findall(rf"\b(?:{m})\b", t)) for w, m in l)
    # « hausse des taux » ou « des coûts » est une mauvaise nouvelle : on ne compte pas aussi le mot « hausse »
    b, m = n(BON) - len(re.findall(r"hausses? des (taux|couts)", t)), n(MAUVAIS) - len(re.findall(r"baisses? des taux", t))
    return 0.0 if b == m else round((b - m) / (b + m + 1), 2)


def plat(t):
    return "".join(c for c in unicodedata.normalize("NFD", t.lower()) if not unicodedata.combining(c))


def lire(requete, mots, jours, maxi=12):
    u = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": f"{requete} when:{jours}d", "hl": "fr", "gl": "FR", "ceid": "FR:fr"})
    x = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read().decode("utf-8", "replace")
    out, vus = [], []
    for it in re.findall(r"<item>(.*?)</item>", x, re.S):
        g = lambda b: html.unescape((re.search(rf"<{b}[^>]*>(.*?)</{b}>", it, re.S) or [0, ""])[1]).strip()
        titre, src, lien = g("title"), g("source"), g("link")
        if src and titre.endswith(" - " + src):
            titre = titre[:-len(src) - 3].strip()
        if BRUIT.search(titre) or len(titre) < 25 or not lien.startswith("https://news.google.com/") or not any(re.search(rf"\b{re.escape(m)}\b", plat(titre)) for m in mots):
            continue
        s = {w for w in re.findall(r"\w{4,}", plat(titre))}
        if any(len(s & v) >= .5 * min(len(s), len(v)) for v in vus if v and s):  # même histoire
            continue
        vus.append(s)
        try:
            ts = int(parsedate_to_datetime(g("pubDate")).timestamp())
        except Exception:
            continue
        out.append({"t": titre, "src": src, "url": lien, "ts": ts})
    return sorted(out, key=lambda n: -n["ts"])[:maxi]


def noter(l, maintenant):
    for n in l:
        n["s"] = ton(n["t"])
        n["grave"] = bool(GRAVE.search(n["t"])) and n["s"] < .2
    if not l:
        return None
    w = np.array([.5 ** ((maintenant - n["ts"]) / 86400 / 2) for n in l])
    # avec peu d'articles, la moyenne est ramenée vers zéro
    return round(float((w * [n["s"] for n in l]).sum() / (w.sum() + 1.5)), 2)


def actualites(titres, marches=("crypto", "bourse"), avant=None):
    """titres : [(clé, requête, [mots à trouver], 'crypto'|'bourse')]. Renvoie {par: {clé: {score, liste}}}."""
    now = int(time.time())
    out = {"v": 1, "ts": now, "par": {}, "erreurs": {}}
    titres = [("_" + m, *MARCHES[m], m) for m in marches] + titres
    for cle, q, mots, _ in titres:
        vieux = (avant or {}).get(cle)
        if vieux and now - vieux.get("lu", 0) < 3 * 3600 - 600:
            out["par"][cle] = vieux
            continue
        try:
            l = lire(q, mots, 3 if _ == "crypto" else 7)
            s = noter(l, now)
            g = (out["par"].get("_" + _) or {}).get("score")  # le climat général compte pour 30 %
            if not cle.startswith("_") and g is not None:
                s = round(.7 * (s or 0) + .3 * g, 2)
            nb = len(l)
            l.sort(key=lambda n: (-n["grave"], n["s"] == 0, -n["ts"]))
            out["par"][cle] = {"lu": now, "score": s, "nb": nb, "bon": sum(n["s"] > 0 for n in l), "mauvais": sum(n["s"] < 0 for n in l), "liste": l[:4]}
        except Exception as e:
            if vieux and now - vieux.get("lu", 0) < 2 * 86400:
                out["par"][cle] = vieux
            out["erreurs"][cle] = type(e).__name__ + " " + str(e)[:80]
        time.sleep(1.5)
    return out


if __name__ == "__main__":
    t = time.time()
    r = actualites([("BTC", "bitcoin", ["bitcoin", "btc"], "crypto"), ("XRP", "XRP Ripple", ["xrp", "ripple"], "crypto"), ("SOL", "Solana crypto", ["solana"], "crypto"), ("MC.PA", "LVMH", ["lvmh"], "bourse"), ("NOVO-B.CO", "Novo Nordisk", ["novo nordisk", "novo"], "bourse"), ("TTE.PA", "TotalEnergies", ["totalenergies"], "bourse")])
    for k, v in r["par"].items():
        print("##", k, v["score"], v["nb"])
        for n in v["liste"]:
            print(f"  {n['s']:+.2f} {'GRAVE ' if n['grave'] else ''}{n['t']} [{n['src']}]")
    print(r["erreurs"], round(time.time() - t), "s")
