/* Comptes : un identifiant et un mot de passe par personne.
   Le mot de passe ne quitte jamais le téléphone. Il sert à fabriquer deux clés différentes : une pour se connecter,
   une pour chiffrer les données. Le serveur ne garde que des données illisibles sans ce mot de passe. */
(() => {
  const C = window.PATCLOUD || {}, LIVE = window.fetch.bind(window), P = 'patrimoine-', SES = P + 'session', KEY = P + 'mobile', BASEK = P + 'base', NET = P + 'nettoyer';
  const actif = !!(C.url && C.key), te = new TextEncoder(), td = new TextDecoder();
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const de64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const VOLATILE = ['prices', 'signals', 'notified'];
  let verrou = false, pousse = null, enCours = null;

  /* ---------- données propres à une personne sur ce téléphone ---------- */
  const PERSO = [KEY, BASEK, P + 'copie', P + 'attente', P + 'budgets', P + 'resume', P + 'mobile-avant-import', P + 'avant-connexion'];
  function vider() { for (const k of PERSO) localStorage.removeItem(k); localStorage.removeItem(P + 'sans'); }
  if (localStorage.getItem(NET)) { vider(); localStorage.removeItem(NET); }

  /* ---------- clé gardée dans le téléphone, impossible à extraire ---------- */
  const idb = (mode, f) => new Promise((ok, ko) => { const o = indexedDB.open('patrimoine', 1); o.onupgradeneeded = () => o.result.createObjectStore('cles'); o.onerror = () => ko(o.error);
    o.onsuccess = () => { const t = o.result.transaction('cles', mode), r = f(t.objectStore('cles')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = () => ko(t.error); }; });
  const lireCle = () => idb('readonly', s => s.get('dk')), garderCle = k => idb('readwrite', s => s.put(k, 'dk')), oublierCle = () => idb('readwrite', s => s.delete('dk'));

  /* ---------- chiffrement ---------- */
  async function cles(id, mdp) {
    const sel = await crypto.subtle.digest('SHA-256', te.encode('patrimoine:v1:' + id));
    const m = await crypto.subtle.importKey('raw', te.encode(mdp.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations: 600000 }, m, 256);
    const h = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveBits', 'deriveKey']);
    const p = info => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: te.encode(info) });
    return { passe: b64(new Uint8Array(await crypto.subtle.deriveBits(p('connexion'), h, 256))), kek: await crypto.subtle.deriveKey(p('chiffrement'), h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) };
  }
  async function chiffrer(k, octets, uid) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(uid) }, k, octets)), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return b64(o); }
  async function dechiffrer(k, s, uid) { const o = de64(s); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: o.subarray(0, 12), additionalData: te.encode(uid) }, k, o.subarray(12))); }
  const importer = (raw, ex = false) => crypto.subtle.importKey('raw', raw, 'AES-GCM', ex, ['encrypt', 'decrypt']);

  /* ---------- serveur ---------- */
  class Err extends Error { constructor(m, st) { super(m); this.st = st; } }
  async function appel(chemin, { methode = 'POST', corps, jeton, entetes = {}, ms = 12000, keepalive } = {}) {
    const a = new AbortController(), t = setTimeout(() => a.abort(), ms); let r;
    try { r = await LIVE(C.url + chemin, { method: methode, signal: a.signal, keepalive, cache: 'no-store', headers: { apikey: C.key, 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}), ...entetes }, body: corps ? JSON.stringify(corps) : undefined }); }
    catch { throw new Err('Serveur injoignable. Vérifie ta connexion.', 0); } finally { clearTimeout(t); }
    const x = await r.text(); let j = null; try { j = x ? JSON.parse(x) : null; } catch {}
    if (!r.ok) throw new Err(j?.msg || j?.message || j?.error_description || 'HTTP ' + r.status, r.status);
    return j;
  }
  const mail = id => id + '@' + C.domaine;
  const garderSession = (j, id) => { const s = { id, uid: j.user.id, a: j.access_token, r: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }; set(SES, s); return s; };
  let renouv = null;
  async function jeton() {
    const s = get(SES); if (!s) throw new Err('Reconnecte-toi.', 401);
    if (s.exp - Date.now() > 60000) return s;
    /* un seul renouvellement à la fois, même avec plusieurs fenêtres ouvertes : sinon elles se déconnectent entre elles */
    const seul = f => navigator.locks ? navigator.locks.request('patrimoine-session', f) : f();
    renouv ||= seul(async () => {
      const x = get(SES); if (!x) throw new Err('Reconnecte-toi.', 401);
      if (x.exp - Date.now() > 60000) return x;  // une autre fenêtre vient de le faire
      try { return garderSession(await appel('/auth/v1/token?grant_type=refresh_token', { corps: { refresh_token: x.r } }), x.id); }
      catch (e) { const y = get(SES); if (y && y.r !== x.r) return y; if ([400, 401, 403].includes(e.st)) throw new Err('Ta session a expiré.', 401); throw e; }
    }).finally(() => { renouv = null; });
    return renouv;
  }
  const lire = async s => (await appel('/rest/v1/coffre?select=cle,data,v&user_id=eq.' + s.uid, { methode: 'GET', jeton: s.a }))[0];

  /* ---------- contenu du coffre ---------- */
  const net = s => { const o = { ...s }; for (const k of VOLATILE) delete o[k]; return o; };
  const local = () => { const s = get(KEY); return s && { etat: net(s), budgets: get(P + 'budgets') || {} }; };
  function poser(c) { const s = get(KEY) || {}; const o = { ...c.etat }; for (const k of VOLATILE) o[k] = s[k] || {}; set(KEY, o); set(P + 'budgets', c.budgets || {}); }
  const eg = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /* deux téléphones ont changé des choses : on garde les ajouts, changements et suppressions des deux */
  function fusion(base, ici, la) {
    const objet = (b = {}, i = {}, l = {}) => { const o = {}; for (const k of new Set([...Object.keys(l), ...Object.keys(i)])) { const v = eg(i[k], b[k]) ? l[k] : i[k]; if (v !== undefined) o[k] = v; } return o; };
    const liste = (cle, tri) => (b, i, l) => { const m = x => Object.fromEntries((x || []).map(t => [cle(t), t])); const r = Object.values(objet(m(b), m(i), m(l))); return tri ? r.sort(tri) : r; };
    const B = base?.etat || {}, I = ici.etat, L = la.etat, o = {};
    for (const k of new Set([...Object.keys(L), ...Object.keys(I)])) {
      if (k === 'assets') o[k] = objet(B[k], I[k], L[k]);
      else if (k === 'settings') o[k] = objet(B[k], I[k], L[k]);
      else if (k === 'tx') o[k] = liste(t => t.id ?? JSON.stringify(t), (a, b) => String(a.date || '').localeCompare(String(b.date || '')))(B[k], I[k], L[k]);
      else if (k === 'history') o[k] = liste(t => t.date, (a, b) => a.date < b.date ? -1 : 1)(B[k], I[k], L[k]);
      else o[k] = eg(I[k], B[k]) ? L[k] : I[k];
      if (o[k] === undefined) delete o[k];
    }
    return { etat: o, budgets: objet(base?.budgets, ici.budgets, la.budgets) };
  }

  /* ---------- synchronisation ---------- */
  const statut = { ts: 0, erreur: '' };
  async function synchro() {
    if (enCours) return enCours;
    return enCours = (async () => {
      let change = false;
      try {
        for (let essai = 0; essai < 4; essai++) {
          const s = await jeton(), dk = await lireCle(); if (!dk) throw new Err('Reconnecte-toi.', 401);
          const b = get(BASEK) || { v: 0, c: null }, r = await lire(s); if (!r) throw new Err('Coffre introuvable.', 404);
          let ici = local();
          if (r.v !== b.v) {
            const la = JSON.parse(td.decode(await dechiffrer(dk, r.data, s.uid)));
            ici = local(); const m = ici ? fusion(b.c, ici, la) : la;
            if (!eg(m, ici)) { poser(m); change = true; }
            set(BASEK, { v: r.v, c: la }); ici = m;
          }
          if (eg(ici, get(BASEK).c)) break;
          const w = await appel(`/rest/v1/coffre?user_id=eq.${s.uid}&v=eq.${r.v}&select=v`, { methode: 'PATCH', jeton: s.a, entetes: { Prefer: 'return=representation' }, corps: { data: await chiffrer(dk, te.encode(JSON.stringify(ici)), s.uid), v: r.v + 1, maj: new Date().toISOString() } });
          if (w?.length) { set(BASEK, { v: r.v + 1, c: ici }); if (eg(local(), ici)) break; }  // sinon : un autre téléphone a enregistré entre-temps, on recommence
        }
        statut.ts = Date.now(); statut.erreur = '';
      } catch (e) { statut.erreur = e.message; statut.st = e.st; if (e.st === 401) expiree(); }
      return change;
    })().finally(() => { enCours = null; });
  }
  function change() { if (!actif || verrou || !get(SES)) return; if (eg(local(), get(BASEK)?.c)) return; clearTimeout(pousse); pousse = setTimeout(async () => { if (await synchro()) location.reload(); }, 1200); }
  function recharger() { verrou = true; location.reload(); }

  /* ---------- actions ---------- */
  const ID = /^[a-z0-9][a-z0-9._-]{2,29}$/;
  const nettoieId = id => { const i = String(id || '').trim().toLowerCase(); if (!ID.test(i) || /\.\.|\.$/.test(i)) throw new Err('Identifiant : 3 à 30 lettres sans accent, chiffres, point ou tiret.'); return i; };
  const traduis = e => /invitation/i.test(e.message) ? 'Code d\'invitation incorrect ou épuisé.' : /already registered|already been/i.test(e.message) ? 'Cet identifiant est déjà pris.' : /invalid login/i.test(e.message) ? 'Identifiant ou mot de passe incorrect.' : e.st === 429 ? 'Trop d\'essais. Attends quelques minutes.'  : e.message;
  async function ouvrirCoffre(cle, kek, uid, ex) { for (const w of JSON.parse(cle)) try { return await importer(await dechiffrer(kek, w, uid), ex); } catch {} throw new Err('Impossible de lire tes données avec ce mot de passe.'); }
  async function creerCoffre(s, kek, contenu) {
    const raw = crypto.getRandomValues(new Uint8Array(32)), dk = await importer(raw);
    await appel('/rest/v1/coffre', { jeton: s.a, entetes: { Prefer: 'return=minimal' }, corps: { user_id: s.uid, cle: JSON.stringify([await chiffrer(kek, raw, s.uid)]), data: await chiffrer(dk, te.encode(JSON.stringify(contenu)), s.uid), v: 1 } });
    vider(); await garderCle(dk); poser(contenu); set(BASEK, { v: 1, c: contenu });
  }
  const neuf = () => ({ etat: net(window.PATMOBILE.neuf()), budgets: {} });
  async function inscrire({ id, mdp, code, reprendre }) {
    id = nettoieId(id); if (mdp.length < 10) throw new Err('Mot de passe : 10 caractères au moins.'); if (mdp.toLowerCase().includes(id)) throw new Err('Le mot de passe ne doit pas contenir ton identifiant.');
    const k = await cles(id, mdp), contenu = reprendre && local() || neuf(); verrou = true;
    try { await appel('/functions/v1/inscription', { corps: { id, passe: k.passe, code: String(code || '').trim() }, ms: 20000 });
      const s = garderSession(await appel('/auth/v1/token?grant_type=password', { corps: { email: mail(id), password: k.passe } }), id); await creerCoffre(s, k.kek, contenu); }
    catch (e) { verrou = false; if (!get(BASEK)) localStorage.removeItem(SES); throw new Err(traduis(e), e.st); }
  }
  /* choisir(nbIci, nbCompte) : 'compte' ou 'telephone', demandé seulement si les deux contiennent des opérations */
  async function connecter({ id, mdp, choisir }) {
    id = nettoieId(id); const k = await cles(id, mdp), avant = get(SES), memeId = avant?.id === id; verrou = true;
    try {
      const s = garderSession(await appel('/auth/v1/token?grant_type=password', { corps: { email: mail(id), password: k.passe } }), id), r = await lire(s), ici = local();
      if (!r) return await creerCoffre(s, k.kek, ici?.etat.tx?.length && !get(BASEK) && await choisir(ici.etat.tx.length, 0) === 'telephone' ? ici : neuf());
      const dk = await ouvrirCoffre(r.cle, k.kek, s.uid), la = JSON.parse(td.decode(await dechiffrer(dk, r.data, s.uid)));
      if (memeId && get(BASEK)) { await garderCle(dk); verrou = false; await synchro(); verrou = true; return; }  // session expirée : on garde ce qui n'était pas encore envoyé
      const garder = !get(BASEK) && ici?.etat.tx?.length ? await choisir(ici.etat.tx.length, la.etat.tx?.length || 0) : 'compte';
      vider(); await garderCle(dk); set(BASEK, { v: r.v, c: la });
      if (garder === 'telephone') { poser(ici); set(P + 'avant-connexion', la); verrou = false; await synchro(); verrou = true; }
      else { poser(la); if (ici?.etat.tx?.length && !avant) set(P + 'avant-connexion', ici); }
    } catch (e) { verrou = false; if (!memeId || !get(BASEK)) avant ? set(SES, avant) : localStorage.removeItem(SES); throw new Err(traduis(e), e.st); }
  }
  async function changerMdp(ancien, nouveau) {
    if (nouveau.length < 10) throw new Err('Mot de passe : 10 caractères au moins.');
    const { id } = get(SES), a = await cles(id, ancien), n = await cles(id, nouveau);
    try {
      let s = garderSession(await appel('/auth/v1/token?grant_type=password', { corps: { email: mail(id), password: a.passe } }), id); const r = await lire(s);
      const dk = await ouvrirCoffre(r.cle, a.kek, s.uid, true), raw = new Uint8Array(await crypto.subtle.exportKey('raw', dk)), w = await chiffrer(n.kek, raw, s.uid);
      const ecrire = l => appel('/rest/v1/coffre?user_id=eq.' + s.uid, { methode: 'PATCH', jeton: s.a, entetes: { Prefer: 'return=minimal' }, corps: { cle: JSON.stringify(l) } });
      const vieux = JSON.parse(r.cle); await ecrire([w, ...vieux].slice(0, 3));  // les deux mots de passe ouvrent le coffre, le temps du changement
      try { await appel('/auth/v1/user', { methode: 'PUT', jeton: s.a, corps: { password: n.passe, current_password: a.passe } }); } catch (e) { if (e.st) await ecrire(vieux); throw e; }
      s = garderSession(await appel('/auth/v1/token?grant_type=password', { corps: { email: mail(id), password: n.passe } }), id); await ecrire([w]);
    } catch (e) { throw new Err(traduis(e), e.st); }
  }
  async function deconnecter(force) {
    if (!force) { await synchro(); if (!eg(local(), get(BASEK)?.c)) throw new Err('Des changements ne sont pas encore envoyés. Réessaie avec du réseau.', 'attente'); }
    verrou = true; try { const s = await jeton(); await appel('/auth/v1/logout?scope=local', { jeton: s.a, ms: 4000 }); } catch {}
    await oublierCle().catch(() => {}); vider(); localStorage.removeItem(SES); localStorage.setItem(NET, '1'); location.reload();
  }
  async function supprimer(mdp) {
    const { id } = get(SES), k = await cles(id, mdp);
    try { const s = garderSession(await appel('/auth/v1/token?grant_type=password', { corps: { email: mail(id), password: k.passe } }), id); await appel('/rest/v1/rpc/supprimer_compte', { jeton: s.a, corps: {} }); } catch (e) { throw new Err(traduis(e), e.st); }
    await deconnecter(true);
  }

  /* ---------- écran de connexion ---------- */
  const E = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  function porte({ mode = 'entrer', id = '', info = '', tard = false } = {}) {
    document.getElementById('porte')?.remove();
    const d = document.createElement('div'), n = !get(BASEK) && !get(SES) && local()?.etat.tx?.length || 0; d.id = 'porte'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Connexion');
    const cr = mode === 'creer';
    d.innerHTML = `<div class="po"><div class="astre" aria-hidden="true"></div><h1>${cr ? 'Crée ton<br>compte.' : 'Connecte-<br>toi.'}</h1>${info ? `<p class="inf">${E(info)}</p>` : ''}
     <form novalidate><label>Identifiant<input name="id" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" value="${E(id)}" placeholder="Ex. marie.d"></label>
     <label>Mot de passe<span class="oeil"><input name="mdp" type="password" autocomplete="${cr ? 'new-password' : 'current-password'}" placeholder="${cr ? '10 caractères au moins' : ''}"><button type="button">Voir</button></span></label>
     ${cr ? `<label>Code d'invitation<input name="code" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Donné par la personne qui t'invite"></label>
     ${n ? `<label class="rep"><input name="rep" type="checkbox" checked><span>Reprendre les ${n} opérations déjà sur ce téléphone</span></label>` : ''}
     <p class="av"><b>Note bien ton mot de passe.</b> Personne ne peut le retrouver, et sans lui tes données en ligne sont perdues.</p>` : ''}
     <p class="er" role="alert"></p><button class="btn acc full" type="submit">${cr ? 'Créer mon compte' : 'Me connecter'}</button></form>
     <button type="button" class="ch">${cr ? 'J\'ai déjà un compte' : 'Créer un compte'}</button>${tard ? '<button type="button" class="sans">Plus tard</button>' : n ? '<button type="button" class="sans">Continuer sans compte pour l\'instant</button>' : ''}
     <p class="pi">Tes données sont chiffrées avec ton mot de passe avant de quitter le téléphone.</p></div>`;
    document.body.appendChild(d); document.documentElement.classList.add('ferme');
    const f = d.querySelector('form'), er = d.querySelector('.er'), b = f.querySelector('[type=submit]'), t0 = b.textContent;
    d.querySelector('.oeil button').onclick = e => { const i = f.mdp, v = i.type === 'password'; i.type = v ? 'text' : 'password'; e.target.textContent = v ? 'Cacher' : 'Voir'; };
    d.querySelector('.ch').onclick = () => porte({ mode: cr ? 'entrer' : 'creer', id: f.id.value });
    const sa = d.querySelector('.sans'); if (sa) sa.onclick = () => { (tard ? sessionStorage : localStorage).setItem(P + 'sans', '1'); fermer(); };  // « sans compte » est retenu pour de bon, « plus tard » jusqu'à la prochaine ouverture
    const choisir = (ici, la) => new Promise(ok => { const q = document.createElement('div'); q.className = 'qu';
      q.innerHTML = `<div class="card"><b>Quelles données garder ?</b><p>Ce téléphone contient ${ici} opérations. Ton compte en contient ${la}.</p><button class="btn acc full" data-c="${la ? 'compte' : 'telephone'}">${la ? 'Celles du compte' : 'Celles du téléphone'}</button><button class="btn full" data-c="${la ? 'telephone' : 'compte'}">${la ? 'Celles du téléphone' : 'Commencer à zéro'}</button></div>`;
      d.appendChild(q); q.onclick = e => { const c = e.target.dataset.c; if (c) { q.remove(); ok(c); } }; });
    f.onsubmit = async e => { e.preventDefault(); if (b.disabled) return; er.textContent = ''; b.disabled = true; b.textContent = 'Un instant…';
      try { const a = { id: f.id.value, mdp: f.mdp.value }; if (!a.mdp) throw new Err('Entre ton mot de passe.');
        if (cr) await inscrire({ ...a, code: f.code.value, reprendre: !!f.rep?.checked }); else await connecter({ ...a, choisir });
        recharger(); }
      catch (x) { er.textContent = x.message; b.disabled = false; b.textContent = t0; } };
  }
  function fermer() { document.getElementById('porte')?.remove(); document.documentElement.classList.remove('ferme'); }
  function expiree() { const s = get(SES); if (s && !document.getElementById('porte') && !sessionStorage.getItem(P + 'sans')) porte({ id: s.id, tard: true, info: 'Ta session a expiré. Rien n\'est perdu : reconnecte-toi.' }); }

  window.COMPTE = { actif, fusion, get verrou() { return verrou; }, change, synchro, changerMdp, deconnecter, supprimer, porte, statut, info: () => actif && get(SES) ? { id: get(SES).id, attente: !eg(local(), get(BASEK)?.c) } : null, _t: { fusion } };
  if (!actif) return;
  document.addEventListener('DOMContentLoaded', () => {
    if (!get(SES)) { if (!localStorage.getItem(P + 'sans')) porte(); return; }
    navigator.storage?.persist?.().catch(() => {});  // demande au téléphone de ne pas effacer la session pour gagner de la place
    let vu = 0; const passe = async () => { if (Date.now() - vu < 20000) return; vu = Date.now(); if (await synchro()) location.reload(); };
    passe(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') passe(); else if (!eg(local(), get(BASEK)?.c)) { clearTimeout(pousse); synchro(); } });
    addEventListener('online', () => { vu = 0; passe(); });
  });
})();
