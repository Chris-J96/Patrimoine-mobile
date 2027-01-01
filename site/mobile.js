/* Patrimoine sur téléphone : remplace le serveur du Mac.
   Tes données (positions, achats, réglages) sont dans ce téléphone ; avec un compte, une copie chiffrée est gardée en ligne (compte.js).
   Seules les données de marché publiques viennent d'Internet : marche.json (calculé par GitHub) et CoinGecko. */
(() => {
  const KEY = 'patrimoine-mobile', MKEY = 'patrimoine-marche', SERVER_KEYS = ['prices', 'signals', 'notified'];
  const LIVE = window.fetch.bind(window);
  const CG = 'https://api.coingecko.com/api/v3';
  const DEFAULT = {
    version: 2,
    assets: {
      wpea: { n: 'iShares MSCI World PEA', s: 'WPEA', sym: 'WPEA.PA', plat: 'PEA Boursorama', kind: 'ETF', col: '#ff6a1a' },
      tte: { n: 'TotalEnergies', s: 'TTE', sym: 'TTE.PA', plat: 'PEA Boursorama', kind: 'Action', col: '#d9b38c' },
      btc: { n: 'Bitcoin', s: 'BTC', sym: 'bitcoin', plat: 'Crypto.com', kind: 'Crypto', col: '#f7931a' },
      eth: { n: 'Ethereum', s: 'ETH', sym: 'ethereum', plat: 'Crypto.com', kind: 'Crypto', col: '#8a8a90' },
      sol: { n: 'Solana', s: 'SOL', sym: 'solana', plat: 'Crypto.com', kind: 'Crypto', col: '#9945ff' }
    },
    tx: [], plan: [], history: [], prices: {}, signals: {}, notified: {},
    settings: { acc: 6, autoDep: true, notify: { min: 8, ntfy_server: 'https://ntfy.sh', ntfy_topic: '', cloud: true } }
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const valid = s => s && typeof s === 'object' && s.assets && typeof s.assets === 'object' && Array.isArray(s.tx) && Array.isArray(s.plan);

  function fill(s) {
    for (const [k, v] of Object.entries(DEFAULT)) if (!(k in s)) s[k] = clone(v);
    s.settings.notify = { ...DEFAULT.settings.notify, ...(s.settings.notify || {}) };
    return s;
  }
  let vu = null;  // dernière version connue de l'écran
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (valid(s)) return fill(s); } catch {}
    return window.COMPTE?.actif ? neuf() : clone(DEFAULT);
  }
  function neuf() { const s = clone(DEFAULT); delete s.assets.wpea; delete s.assets.tte; delete s.assets.sol; return s; }
  function store(s) { if (window.COMPTE?.verrou) return; localStorage.setItem(KEY, JSON.stringify(s)); window.COMPTE?.change(); }
  try { navigator.storage?.persist?.(); } catch {}

  const reply = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
  async function getJSON(url, ms = 8000) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    try { const r = await LIVE(url, { signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(t); }
  }

  /* données de marché publiées par GitHub toutes les 30 min */
  let M = null, Mt = 0;
  async function marche(fresh) {
    if (M && !fresh && Date.now() - Mt < 5 * 60e3) return M;
    try { M = await getJSON('./marche.json?t=' + Date.now(), 10000); Mt = Date.now(); try { localStorage.setItem(MKEY, JSON.stringify(M)); } catch {} }
    catch { if (!M) try { M = JSON.parse(localStorage.getItem(MKEY)); } catch {} }
    return M || { prix: {}, courbes: {}, signaux: {} };
  }

  function verdict(r, need) {
    const aligned = r.pos >= Math.min(need, r.count), wait = (r.timing || {}).wait;
    return [aligned, aligned && !wait ? 'buy' : aligned ? 'soon' : 'watch'];
  }
  function signals(s, m) {
    const out = {}, need = +(s.settings?.notify?.min ?? 8);
    for (const [k, a] of Object.entries(s.assets)) {
      const r = a.kind === 'Crypto' && m.signaux?.[a.sym];
      if (!r) continue;
      const [aligned, v] = verdict(r, need);
      out[k] = { ...r, aligned, verdict: v };
    }
    const ts = m.signaux_ts || 0;
    out._meta = { ts, next: ts + 4 * 3600, errors: {} };
    return out;
  }

  const euros = v => (Math.abs(v) < 100 ? v.toFixed(2) : Math.round(v).toString()).replace(/\B(?=(\d{3})+(?!\d))/g, ' ').replace('.', ',') + ' €';
  async function ntfy(s, title, message, tags) {
    const n = s.settings.notify, topic = (n.ntfy_topic || '').trim();
    if (!topic) return 'aucun sujet ntfy configuré';
    const r = await LIVE((n.ntfy_server || 'https://ntfy.sh').replace(/\/+$/, '') + '/', {
      method: 'POST', body: JSON.stringify({ topic, title, message, priority: 4, tags: [tags || 'chart_with_upwards_trend'] })
    });
    if (!r.ok) throw new Error('ntfy ' + r.status);
    return 'envoyée';
  }
  async function priceAlerts(s) {
    const done = (s.notified.price ||= {});
    for (const [k, a] of Object.entries(s.assets)) {
      const al = a.alerts || {}, price = s.prices[k]?.price;
      if (!price) continue;
      for (const side of ['below', 'above']) {
        const lim = al[side], key = k + ':' + side;
        if (!lim) continue;
        const hit = side === 'below' ? price <= lim : price >= lim;
        const back = side === 'below' ? price > lim * 1.01 : price < lim * 0.99;
        if (hit && !done[key]) {
          try { await ntfy(s, `${a.n} est passé ${side === 'below' ? 'sous' : 'au-dessus de'} ${euros(lim)}`, `Prix actuel : ${euros(price)}`, 'bell'); done[key] = true; } catch {}
        } else if (back && done[key]) delete done[key];
      }
    }
  }

  const routes = {
    'GET /api/state': async () => { const m = await marche(), s = load(); vu ||= clone(s); s.signals = signals(s, m); return reply(s); },
    'PUT /api/state': async (q, body) => {
      const n = JSON.parse(body || '{}');
      if (!valid(n)) return reply({ error: 'structure invalide' }, 400);
      /* l'écran n'enregistre que ce qu'il a changé lui-même : ce qui est arrivé d'un autre téléphone ou d'une autre fenêtre est gardé */
      const s = load(), base = vu || s, m = window.COMPTE ? COMPTE.fusion({ etat: base }, { etat: n }, { etat: s }).etat : n;
      for (const [k, v] of Object.entries(m)) if (!SERVER_KEYS.includes(k)) s[k] = v;
      vu = clone(n); store(s);
      return reply({ ok: true });
    },
    'GET /api/prices': async () => {
      const s = load(), m = await marche(), out = {}, errors = {}, now = Math.floor(Date.now() / 1000);
      const cryptos = Object.entries(s.assets).filter(([, a]) => a.kind === 'Crypto' && a.sym);
      let live = {};
      if (cryptos.length) try {
        live = await getJSON(`${CG}/simple/price?ids=${encodeURIComponent([...new Set(cryptos.map(([, a]) => a.sym))].join(','))}&vs_currencies=eur&include_24hr_change=true`, 7000);
      } catch {}
      for (const [k, a] of Object.entries(s.assets)) {
        if (!a.sym) continue;
        const v = live[a.sym];
        if (a.kind === 'Crypto' && v?.eur != null) out[k] = { price: v.eur, chg: v.eur_24h_change || 0, src: 'CoinGecko', ts: now };
        else if (m.prix?.[a.sym]) out[k] = m.prix[a.sym];
        else errors[k] = a.kind === 'Crypto' ? 'CoinGecko injoignable' : 'pas encore suivi par la mise à jour automatique';
      }
      s.prices = { ...s.prices, ...out };
      await priceAlerts(s);
      const frais = load();  // relu : un achat a pu être noté pendant l'attente des cours
      frais.prices = { ...frais.prices, ...out }; frais.notified = s.notified; store(frais);
      return reply({ prices: frais.prices, errors });
    },
    'POST /api/signals/refresh': async () => { const m = await marche(true); return reply({ signals: signals(load(), m) }); },
    'GET /api/bilan': async () => {
      const s = load(), b = (await marche()).bilan;
      if (!b) return reply({ error: 'bilan pas encore calculé' }, 502);
      const cryptos = {};
      for (const [k, a] of Object.entries(s.assets)) if (a.kind === 'Crypto' && b.cryptos?.[a.sym]) cryptos[k] = { ...b.cryptos[a.sym], nom: a.n };
      return reply({ ts: b.ts, cryptos, errors: {} });
    },
    'GET /api/analyse': async () => { const a = (await marche()).analyse; return a ? reply(a) : reply({ error: 'Premier calcul en cours. Reviens dans quelques minutes.' }, 502); },
    'GET /api/actions': async () => { const a = (await marche()).actions; return a ? reply(a) : reply({ error: 'Premier calcul en cours. Reviens dans quelques minutes.' }, 502); },
    'GET /api/chart': async q => {
      const s = load(), a = s.assets[q.get('id')], days = +(q.get('days') || 90);
      if (!a) return reply({ error: 'actif inconnu' }, 404);
      if (a.kind === 'Crypto') try {
        const d = await getJSON(`${CG}/coins/${encodeURIComponent(a.sym)}/market_chart?vs_currency=eur&days=${days}&interval=daily`, 8000);
        return reply({ data: d.prices.map(p => +p[1].toFixed(6)) });
      } catch {}
      const c = (await marche()).courbes?.[a.sym];
      if (!c?.length) return reply({ error: 'historique indisponible' }, 502);
      return reply({ data: c.slice(-(a.kind === 'Crypto' ? days + 1 : Math.ceil(days * 5 / 7) + 1)) });
    },
    'GET /api/search': async q => {
      const term = (q.get('q') || '').trim().slice(0, 40);
      if (term.length < 2) return reply({ coins: [] });
      const d = await getJSON(`${CG}/search?query=${encodeURIComponent(term)}`);
      return reply({ coins: (d.coins || []).slice(0, 12).map(c => ({ id: c.id, name: c.name, symbol: (c.symbol || '').toUpperCase(), rank: c.market_cap_rank })) });
    },
    'POST /api/notify/test': async () => reply({ result: await ntfy(load(), 'Patrimoine : test', 'Les notifications fonctionnent.', 'white_check_mark') }),
    'GET /api/version': async () => { try { return reply(await getJSON('./version.json?t=' + Date.now(), 5000)); } catch { return reply({ v: null }); } }
  };

  window.fetch = async (input, opt = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const i = url.pathname.indexOf('/api/');
    if (i < 0 || url.origin !== location.origin) return LIVE(input, opt);
    const route = routes[(opt.method || 'GET').toUpperCase() + ' ' + url.pathname.slice(i)];
    if (!route) return reply({ error: 'pas disponible sur le téléphone' }, 404);
    try { return await route(url.searchParams, opt.body); }
    catch (e) { return reply({ error: e.message || String(e) }, 502); }
  };

  /* sauvegarde : un fichier .json à garder (Fichiers, iCloud…) et à réimporter si besoin */
  window.PATMOBILE = {
    neuf,
    async cours() { return (await marche()).prix || {}; },
    async exporter() {
      const s = load(); delete s.signals;
      const name = `Patrimoine-sauvegarde-${new Date().toLocaleDateString('fr-CA')}.json`;
      const file = new File([JSON.stringify(s, null, 1)], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Sauvegarde Patrimoine' }); return 'partagée'; } catch (e) { if (e.name === 'AbortError') return 'annulée'; } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      return 'téléchargée';
    },
    importer(text) {
      const s = JSON.parse(text);
      if (!valid(s)) throw new Error('ce fichier n\'est pas une sauvegarde Patrimoine');
      const old = localStorage.getItem(KEY);
      if (old) try { localStorage.setItem(KEY + '-avant-import', old); } catch {}
      delete s.signals;
      store(fill(s));
      return { assets: Object.keys(s.assets).length, tx: s.tx.length };
    },
    info() { const s = load(); return { assets: Object.keys(s.assets).length, tx: s.tx.length, taille: (localStorage.getItem(KEY) || '').length }; }
  };
})();
