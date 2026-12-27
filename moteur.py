"""Moteur de calcul de Patrimoine (extrait de server.py) : indicateur crypto, CoinGecko, ntfy."""
import json, math, os, time, urllib.error, urllib.parse, urllib.request

UA = {"User-Agent": "Mozilla/5.0 (Patrimoine; suivi local)", "Accept": "application/json"}

def http_json(url, data=None, headers=None, timeout=15):
    h = dict(UA)
    h.update(headers or {})
    body = None
    if data is not None:
        body = json.dumps(data).encode("utf-8")
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, headers=h)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read().decode("utf-8")
        return json.loads(raw) if raw.strip().startswith(("{", "[")) else raw


def cg(path, params):
    key = os.environ.get("COINGECKO_API_KEY", "").strip()
    headers = {"x-cg-demo-api-key": key} if key else {}
    url = "https://api.coingecko.com/api/v3" + path + "?" + urllib.parse.urlencode(params)
    # La version gratuite limite le nombre d'appels par minute : en cas de refus (429), on attend puis on réessaie
    for attempt, pause in enumerate((20, 40, 70, None)):
        try:
            return http_json(url, headers=headers)
        except urllib.error.HTTPError as e:
            if e.code != 429 or pause is None:
                raise
            try:
                pause = max(pause, min(120, int(e.headers.get("Retry-After") or 0)))
            except ValueError:
                pass
            print(f"CoinGecko limite les appels, nouvel essai dans {pause} s", flush=True)
            time.sleep(pause)


def sma(x, n):
    return sum(x[-n:]) / n if len(x) >= n else None


def ema_series(x, n):
    if not x:
        return []
    k, out = 2 / (n + 1), [x[0]]
    for v in x[1:]:
        out.append(v * k + out[-1] * (1 - k))
    return out


def rsi(x, n=14):
    if len(x) <= n:
        return None
    gains = [max(0, x[i] - x[i - 1]) for i in range(1, len(x))]
    losses = [max(0, x[i - 1] - x[i]) for i in range(1, len(x))]
    ag, al = sum(gains[:n]) / n, sum(losses[:n]) / n
    for g, l in zip(gains[n:], losses[n:]):
        ag, al = (ag * (n - 1) + g) / n, (al * (n - 1) + l) / n
    return 100.0 if al == 0 else 100 - 100 / (1 + ag / al)


def clamp(v):
    return max(0.0, min(100.0, v))


def analyse(daily, vols, hourly, fear):
    """Retourne les 8 signaux, chacun noté de 0 à 100, avec son seuil « positif »."""
    p = daily[-1]
    comps = []

    def add(key, name, val, shown, score, pos, weight, why):
        comps.append({"k": key, "n": name, "v": val, "shown": shown, "s": round(score, 1), "pos": bool(pos), "w": weight, "ex": why})

    r = rsi(daily, 14)
    add("rsi_d", "RSI 14 jours", r, f"{r:.0f}", clamp((70 - r) / 40 * 100), r < 40, .15,
        "Positif sous 40 : le prix a beaucoup baissé récemment (survente).")

    four_h = hourly[::-1][::4][::-1]
    r4 = rsi(four_h, 14)
    if r4 is None:
        r4 = r
    add("rsi_4h", "RSI 4 heures", r4, f"{r4:.0f}", clamp((70 - r4) / 40 * 100), r4 < 35, .10,
        "Positif sous 35 : survente à court terme, sur les dernières 48 h.")

    ma200 = sma(daily, 200) or sma(daily, len(daily))
    mayer = p / ma200
    add("mayer", "Prix / moyenne 200 j", mayer, f"{mayer:.2f}".replace(".", ","), clamp((1.4 - mayer) / .8 * 100), mayer < 1.0, .18,
        "Positif sous 1 : le prix est sous sa tendance de long terme.")

    hi90 = max(daily[-90:])
    dd = (p / hi90 - 1) * 100
    add("dd", "Recul depuis le plus haut 90 j", dd, f"{dd:.0f} %", clamp(-dd / 50 * 100), dd <= -20, .12,
        "Positif à partir de −20 % : correction marquée.")

    w = daily[-20:]
    m, sd = sum(w) / len(w), math.sqrt(sum((v - sum(w) / len(w)) ** 2 for v in w) / len(w))
    pb = (p - (m - 2 * sd)) / (4 * sd) if sd else .5
    add("bb", "Bandes de Bollinger (%B)", pb, f"{pb:.2f}".replace(".", ","), clamp((1 - pb) * 100), pb < .2, .12,
        "Positif sous 0,2 : le prix touche le bas de son couloir habituel.")

    macd = [a - b for a, b in zip(ema_series(daily, 12), ema_series(daily, 26))]
    hist = [a - b for a, b in zip(macd, ema_series(macd, 9))]
    h1, h0 = hist[-1], hist[-2]
    if h1 < 0 and h1 > h0:
        ms, txt = 85, "baisse qui ralentit"
    elif h1 >= 0 and h1 > h0:
        ms, txt = 60, "hausse qui accélère"
    elif h1 >= 0:
        ms, txt = 35, "hausse qui ralentit"
    else:
        ms, txt = 20, "baisse qui accélère"
    add("macd", "Momentum MACD", h1, txt, ms, h1 < 0 and h1 > h0, .10,
        "Positif quand la baisse ralentit : premier signe de retournement.")

    add("fg", "Fear & Greed", fear, f"{fear} / 100", 100 - fear, fear <= 35, .15,
        "Positif à 35 ou moins : le marché a peur.")

    if len(vols) >= 31:
        ratio = vols[-1] / (sum(vols[-31:-1]) / 30)
        down = daily[-1] < daily[-2]
        vs = clamp((ratio - .8) / 1.2 * 100) if down else 30
        add("vol", "Volume de capitulation", ratio, f"×{ratio:.1f}".replace(".", ","), vs, down and ratio >= 1.5, .08,
            "Positif si un jour de baisse s'accompagne d'un volume 1,5 fois supérieur à la normale.")

    tw = sum(c["w"] for c in comps)
    score = round(sum(c["s"] * c["w"] for c in comps) / tw)
    return {"score": score, "pos": sum(c["pos"] for c in comps), "count": len(comps), "comps": comps, "price": p, "timing": timing(daily)}


def rsi_series(x, n=14):
    out = [None] * len(x)
    if len(x) <= n:
        return out
    gains = [max(0, x[i] - x[i - 1]) for i in range(1, len(x))]
    losses = [max(0, x[i - 1] - x[i]) for i in range(1, len(x))]
    ag, al = sum(gains[:n]) / n, sum(losses[:n]) / n
    out[n] = 100.0 if al == 0 else 100 - 100 / (1 + ag / al)
    for i in range(n, len(gains)):
        ag, al = (ag * (n - 1) + gains[i]) / n, (al * (n - 1) + losses[i]) / n
        out[i + 1] = 100.0 if al == 0 else 100 - 100 / (1 + ag / al)
    return out


def timing(daily, horizon=10):
    """Estime s'il valait mieux attendre, d'après les situations passées les plus proches.

    Situation proche : RSI 14 jours à ±6 points et recul depuis le plus haut 90 jours à ±8 points.
    Pour chacune, on regarde si un prix au moins 1 % plus bas est apparu dans les jours suivants.
    """
    if len(daily) < 120:
        return None
    rs = rsi_series(daily)
    dd = [None] * len(daily)
    for i in range(89, len(daily)):
        dd[i] = (daily[i] / max(daily[i - 89:i + 1]) - 1) * 100
    rc, dc = rs[-1], dd[-1]
    for tol_r, tol_d in ((6, 8), (9, 12), (12, 16)):  # élargit la recherche si trop peu de cas
        analogs = []
        for i in range(90, len(daily) - horizon - 1):
            if rs[i] is None or dd[i] is None or abs(rs[i] - rc) > tol_r or abs(dd[i] - dc) > tol_d:
                continue
            if analogs and i - analogs[-1]["i"] < 3:  # évite de compter plusieurs fois le même épisode
                continue
            fut = daily[i + 1:i + 1 + horizon]
            lo = min(fut)
            first = next((d + 1 for d, v in enumerate(fut) if v <= daily[i] * 0.99), None)
            analogs.append({"i": i, "gain": (lo / daily[i] - 1) * 100, "day_min": fut.index(lo) + 1, "first": first})
        if len(analogs) >= 8:
            break
    n = len(analogs)
    if n < 4:
        return {"n": n, "confidence": "insuffisante", "wait": None, "text": "Situation rare : pas assez de cas comparables sur un an pour estimer."}
    by_day = [round(100 * sum(1 for a in analogs if a["first"] and a["first"] <= d) / n) for d in range(1, horizon + 1)]
    better = [a for a in analogs if a["first"]]
    p5 = by_day[4]
    gains = sorted(a["gain"] for a in better) or [0]
    med_gain = gains[len(gains) // 2]
    days = sorted(a["day_min"] for a in better) or [0]
    med_day = days[len(days) // 2]
    conf = "faible" if n < 8 else "moyenne" if n < 20 else "bonne"
    pct = f"{abs(med_gain):.1f}".replace(".", ",")
    if n < 8:
        wait, text = 0, f"Seulement {n} situations proches sur un an : pas assez pour justifier d'attendre."
    elif p5 < 55 or med_gain > -1.5:
        wait = 0
        text = (f"Dans {100 - p5} % des {n} situations proches, le prix n'a pas baissé de plus de 1 % dans les 5 jours suivants."
                if p5 < 55 else f"Un prix un peu plus bas est souvent apparu ensuite, mais de seulement {pct} % en médiane : pas de quoi attendre.")
    else:
        wait = med_day
        text = (f"Dans {p5} % des {n} situations proches, un prix plus bas est apparu dans les 5 jours. "
                f"Le point bas est arrivé en médiane après {med_day} jour{'s' if med_day > 1 else ''}, environ {pct} % plus bas.")
    return {"n": n, "confidence": conf, "wait": wait, "p5": p5, "by_day": by_day, "med_gain": round(med_gain, 2), "med_day": med_day, "text": text}


def verdict(r, need):
    """Une seule logique : vert seulement si les signaux sont alignés ET qu'attendre n'est pas plus intéressant."""
    aligned = r["pos"] >= min(need, r["count"])
    wait = (r.get("timing") or {}).get("wait")
    if aligned and not wait:
        return aligned, "buy"
    if aligned:
        return aligned, "soon"
    return aligned, "watch"


def fear_greed():
    d = http_json("https://api.alternative.me/fng/?limit=1")
    return int(d["data"][0]["value"])


def notify(state, title, message, tags="chart_with_upwards_trend"):
    n = state.get("settings", {}).get("notify", {})
    topic = (n.get("ntfy_topic") or "").strip()
    if not topic:
        return "aucun sujet ntfy configuré"
    server = (n.get("ntfy_server") or "https://ntfy.sh").rstrip("/")
    http_json(server + "/", data={"topic": topic, "title": title, "message": message, "priority": 4, "tags": [tags]})
    return "envoyée"

