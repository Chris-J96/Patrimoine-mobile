// Scène 3D de Patrimoine : un seul objet, présent derrière tous les écrans.
// La planète (7 anneaux de métal autour d'un cœur lumineux) porte le portefeuille : une orbite par actif.
// Unités = pixels de l'écran, pour coller aux textes de la page.
import {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight,
  Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PMREMGenerator, Points, PointsMaterial,
  Scene, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, Vector2, WebGLRenderer
} from 'three';

const borne = (a, b, v) => Math.max(0, Math.min(1, (v - a) / (b - a))), doux = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
const vers = (a, b, dt, v) => a + (b - a) * (1 - Math.exp(-dt * v));
const R = 74, N = 7;

export function creer(zone) {
  const cv = document.createElement('canvas'); cv.id = 'p3d'; cv.setAttribute('aria-hidden', 'true');
  const rendu = new WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'low-power' });
  rendu.toneMapping = ACESFilmicToneMapping; rendu.toneMappingExposure = 1.15;
  zone.before(cv);
  const sc = new Scene(), cam = new PerspectiveCamera(32, 1, 10, 6000), tout = new Group(), systeme = new Group(), planete = new Group();
  sc.add(tout); tout.add(planete, systeme);
  const lum = new DirectionalLight('#fff', 1.6); lum.position.set(-200, 300, 400); sc.add(lum);
  const pm = new PMREMGenerator(rendu); let env = null;
  const accent = new Color('#8b5cf6'), accCible = new Color('#8b5cf6'); let accEnv = '';

  function studio(c) { // reflets : deux boîtes à lumière blanches et deux bandes de la couleur choisie
    if (accEnv === c) return; accEnv = c;
    const s = new Scene(); s.add(new Mesh(new BoxGeometry(20, 20, 20), new MeshBasicMaterial({ color: '#08080b', side: BackSide })));
    const b = (col, f, w, h, x, y, z) => { const m = new Mesh(new BoxGeometry(w, h, .1), new MeshBasicMaterial({ color: new Color(col).multiplyScalar(f) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    b('#ffffff', 9, 5, 1.6, -4, 7, 4); b('#ffffff', 3, 1, 7, 7, 1, 3); b(c, 16, 2.6, 9, -8, -1, 2); b(c, 12, 9, 2.4, 2, -8, 3); b(c, 7, 2, 8, 8, -3, 1); b('#8fa0ff', 1.5, 8, 2, 0, 3, -9);
    const t = pm.fromScene(s, .035); env?.dispose(); env = t; sc.environment = t.texture;
  }
  const halo = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), d = g.createRadialGradient(64, 64, 0, 64, 64, 64); d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(.25, 'rgba(255,255,255,.38)'); d.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = d; g.fillRect(0, 0, 128, 128); return new CanvasTexture(c); })();
  const lueur = (c, t, o) => { const s = new Sprite(new SpriteMaterial({ map: halo, color: c, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: o })); s.scale.setScalar(t); return s; };

  // planète : 7 bandes découpées dans une sphère creuse
  const metal = new MeshStandardMaterial({ color: '#8b8b9e', metalness: 1, roughness: .3, envMapIntensity: 1.25 }), bandes = [], lisere = new MeshBasicMaterial({ color: accent });
  for (let i = 0; i < N; i++) {
    const a = -Math.PI / 2 + Math.PI * i / N + .017, b = -Math.PI / 2 + Math.PI * (i + 1) / N - .017, p = [], k = 12;
    for (let j = 0; j <= k; j++) { const t = mix(a, b, j / k); p.push(new Vector2(Math.max(.01, Math.cos(t) * R), Math.sin(t) * R)); }
    for (let j = k; j >= 0; j--) { const t = mix(a, b, j / k); p.push(new Vector2(Math.max(.01, Math.cos(t) * R * .8), Math.sin(t) * R * .8)); }
    p.push(p[0].clone());
    const g = new Group(), m = new Mesh(new LatheGeometry(p, 72), metal); g.add(m);
    if (i < N - 1) { const l = new Mesh(new TorusGeometry(Math.cos(b) * R * .93, .9, 6, 72), lisere); l.rotation.x = Math.PI / 2; l.position.y = Math.sin(b) * R * .93 + 1.2; g.add(l); }
    planete.add(g); bandes.push(g);
  }
  const coeurM = new MeshBasicMaterial({ color: accent }), coeur = new Mesh(new SphereGeometry(R * .42, 32, 24), coeurM), hc = lueur('#fff', R * 4.2, .5), hf = lueur('#fff', R * 7, .3);
  planete.add(coeur); hc.position.z = 1; tout.add(hc); hf.position.z = -140; tout.add(hf);

  // poussière
  const pg = new BufferGeometry(), pn = 170, pp = new Float32Array(pn * 3); for (let i = 0; i < pn * 3; i++) pp[i] = (Math.random() - .5) * [900, 1500, 700][i % 3];
  pg.setAttribute('position', new BufferAttribute(pp, 3));
  const poussM = new PointsMaterial({ map: halo, size: 7, color: accent, transparent: true, opacity: .55, depthWrite: false, blending: AdditiveBlending }), pouss = new Points(pg, poussM); sc.add(pouss);

  // orbites : une par actif, avec traînée
  let orb = [];
  const VS = 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
  const FS = 'varying vec2 v;uniform vec3 c;uniform float h,s,o;void main(){float d=fract((h-v.x)*s);float t=pow(1.-d,7.);gl_FragColor=vec4(mix(vec3(.62,.62,.72),c,min(1.,t*1.6)),(.15+.85*t)*o);}';
  function orbites(rows) {
    const cle = rows.map(r => r.s + r.c + r.w.toFixed(3)).join(); if (cle === orbites.cle) return; orbites.cle = cle;
    orb.forEach(o => { systeme.remove(o.g); o.g.traverse(x => { x.geometry?.dispose(); x.material?.dispose(); }); });
    orb = rows.slice(0, 6).map((r, i) => {
      const g = new Group(), ray = 112 + i * 15, u = { c: { value: new Color(r.c) }, h: { value: 0 }, s: { value: r.chg < 0 ? -1 : 1 }, o: { value: 1 } };
      const t = new Mesh(new TorusGeometry(ray, 1.1, 6, 140), new ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: u, transparent: true, depthWrite: false })); g.add(t);
      const sz = 4.5 + 11 * Math.sqrt(r.w), b = new Mesh(new SphereGeometry(sz, 28, 20), new MeshStandardMaterial({ color: r.c, metalness: .55, roughness: .22, emissive: r.c, emissiveIntensity: .35 }));
      const l = lueur(r.c, sz * 6.5, .6); b.add(l); g.add(b);
      g.rotation.set([-1.18, -1.28, -1.08, -1.34, -1.2, -1.1][i], [-.3, .38, -.62, .2, -.45, .55][i], 0); systeme.add(g);
      return { g, b, u, ray, s: r.s, base: g.rotation.clone(), a: i * 2.3, v: (.28 + Math.min(.7, Math.abs(r.chg) * .07)) * (r.chg < 0 ? -1 : 1), op: 1 };
    });
  }

  // une pose par écran : place, taille, présence, ouverture de la planète
  let W = 1, H = 1, ecran = 'home', D = { rows: [], ouvert: 0 }, defil = null, y0 = 0, vdef = 0, elan = 0, onde = -1, geste = 0, t = 0, vis = true, fige = false, d = 2, som = 0, cpt = 0;
  const P = { x: 0, y: 0, e: 1, o: 0, ouv: 0, inc: 0, op: 0, aplat: 0 };
  function cible(s) {
    const q = borne(0, H * .55, s), haut = { x: W * .73, y: 92 - s * .35, e: .62, o: .95 - .75 * borne(0, 260, s), ouv: .1 + q * .5, inc: .1, op: 1, aplat: 0 };
    if (ecran === 'home') return { x: W / 2, y: D.y - s * .86, e: D.taille * mix(1, 1.35, doux(q)), o: mix(1, .3, borne(.45, 1, q)), ouv: doux(q), inc: .12 + q * .5, op: 1, aplat: q * .5 };
    if (ecran === 'wallet') return { ...haut, x: W * .82, y: 74 - s * .35, e: .4, ouv: 0, inc: .55, aplat: .8 };
    if (ecran === 'market' || ecran === 'analyse' || ecran === 'bourse') return { ...haut, ouv: Math.max(D.ouvert, q * .6) };
    if (ecran === 'coin' || ecran === 'titre' || ecran === 'asset') return { ...haut, x: W * .78, y: 100 - s * .35, e: .58, ouv: .25 + q * .6, inc: .3 };
    if (ecran === 'buy' || ecran === 'op' || ecran === 'hold') return { x: W / 2, y: H + 10, e: 1.7, o: .55, ouv: .12, inc: .5, op: .8, aplat: .3 };
    if (ecran === 'done') return { x: W / 2, y: D.y || 116, e: .84, o: 1, ouv: .5, inc: .3, op: 1, aplat: .2 };
    if (ecran === 'evo') return { ...haut, x: W * .82, y: 88 - s * .35, e: .56, inc: .6 };
    if (ecran === 'signal') return { ...haut, x: W * .735, y: 42 - s * .5, e: .27, inc: .4 };
    return { x: W * .88, y: 50 - s * .5, e: .46, o: .95 - .7 * borne(0, 200, s), ouv: .06, inc: .4, op: .75, aplat: .35 };
  }
  function mesure() { const r = zone.getBoundingClientRect(); W = r.width || 1; H = r.height || 1; cv.style.cssText = `position:absolute;left:${zone.offsetLeft}px;top:0;width:${W}px;height:${H}px;pointer-events:none`; rendu.setPixelRatio(Math.min(devicePixelRatio || 1, d)); rendu.setSize(W, H, false); cam.aspect = W / H; cam.position.z = H / 2 / Math.tan(cam.fov * Math.PI / 360); cam.far = cam.position.z + 1500; cam.updateProjectionMatrix(); }

  function pas(dt) {
    const s = Math.max(0, defil?.isConnected ? defil.scrollTop : 0); vdef = vers(vdef, dt ? (s - y0) / dt : 0, dt, 9); y0 = s;
    const c = cible(s), lie = ecran === 'home' ? 14 : 4.5, k = Math.max(0, elan);
    elan = vers(elan, 0, dt, 1.8); geste = vers(geste, 0, dt, 1.4); t += dt * (fige ? 0 : 1);
    P.pret = vers(P.pret ?? 0, 1, dt, 2); const l = mix(4.5, lie, borne(.75, 1, P.pret));
    for (const n of ['x', 'y', 'e']) P[n] = vers(P[n], c[n], dt, l); for (const n of ['o', 'ouv', 'inc', 'op', 'aplat']) P[n] = vers(P[n], c[n], dt, 5);
    accent.lerp(accCible, 1 - Math.exp(-dt * 4)); for (const m of [lisere, poussM, hc.material, hf.material]) m.color.copy(accent); coeurM.color.copy(accent).lerp(new Color('#fff'), .35);
    tout.position.set(P.x - W / 2, H / 2 - P.y, 0); tout.scale.setScalar(P.e * (1 + .012 * Math.sin(t * 1.3))); cv.style.opacity = P.o.toFixed(3);
    const tour = dt * ((fige ? 0 : .22) + k * 5 + geste) + vdef * dt * .004;
    planete.rotation.x = P.inc + .1 * Math.sin(t * .5); planete.rotation.z = -.22;
    bandes.forEach((b, i) => { const q = i - (N - 1) / 2; b.position.y = q * (P.ouv * 17 + .6 * Math.sin(t * 1.4 + i)); b.rotation.y += tour * (i % 2 ? 1 : -1) * (.5 + P.ouv * 1.2 + .12 * i); const e = 1 + P.ouv * .07 * (i % 2 ? 1 : -1); b.scale.set(e, 1, e); });
    coeur.scale.setScalar(1 + .05 * Math.sin(t * 2.2) + k * .15); hc.material.opacity = .1 + P.ouv * .55 + k * .3; hf.material.opacity = .2 + .06 * Math.sin(t) + k * .2;
    orb.forEach((o, i) => {
      o.a += o.v * dt * ((fige ? 0 : 1) + k * 5) + geste * dt * .5 + vdef * dt * .0016 * Math.sign(o.v);
      let r = 1; if (onde >= 0) r = 1 - .75 * Math.sin(Math.min(1, onde * 1.1) * Math.PI) * (i % 2 ? .5 : 1);
      const vise = !D.seul || D.seul === o.s ? 1 : .12; o.op = vers(o.op, vise * P.op, dt, 5);
      o.g.scale.setScalar(r); o.g.rotation.x = mix(o.base.x, -1.36, P.aplat) + .05 * Math.sin(t * .6 + i); o.g.rotation.y = mix(o.base.y, .1 * (i - 2), P.aplat);
      o.b.position.set(Math.cos(o.a) * o.ray, Math.sin(o.a) * o.ray, 0); o.u.h.value = o.a / (Math.PI * 2); o.u.o.value = o.op; o.b.scale.setScalar(.35 + .65 * o.op);
    });
    if (onde >= 0) { onde += dt * .8; if (onde > 1) onde = -1; }
    pouss.position.y = (s * .25) % 300; pouss.rotation.y += dt * (fige ? 0 : .012) + vdef * dt * .0002;
    rendu.render(sc, cam);
  }
  let t0 = 0; const essai = location.hash === '#essai3d';
  function boucle(n) {
    if (!vis) return; requestAnimationFrame(boucle);
    const dt = Math.min(.05, (n - t0) / 1000); cpt++;
    if (ecran !== 'home' && elan < .02 && Math.abs(vdef) < 5 && P.pret > .97 && cpt % 2) return; // 30 images/s au repos, pour la batterie
    t0 = n; pas(dt); som += dt; if (cpt % 50 === 0) { if (som > 0 && ecran === 'home' && som / 50 > .024 && d > 1) { d = Math.max(1, d * .75); mesure(); } som = 0; }
  }
  document.addEventListener('visibilitychange', () => { const v = !document.hidden; if (v && !vis) { vis = true; t0 = performance.now(); if (!essai) requestAnimationFrame(boucle); } else vis = v; });
  addEventListener('resize', () => { mesure(); if (ecran === 'home' && D.mesure) D.y = D.mesure(); });
  let px = null; zone.addEventListener('pointerdown', e => { px = e.target.closest('.orb') ? e.clientX : null; }); // le doigt fait tourner la planète
  zone.addEventListener('pointermove', e => { if (px != null) { geste = Math.max(-9, Math.min(9, geste + (e.clientX - px) * .09)); px = e.clientX; } });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { px = null; });
  cv.addEventListener('webglcontextlost', () => { vis = false; cv.remove(); document.querySelector('#app').classList.remove('g3d'); });

  mesure(); studio('#8b5cf6');
  let premier = true;
  return {
    pas, get etat() { return { ecran, ...P }; },
    figer(v) { fige = v; },
    ecran(nom, donnees, el) {
      const change = nom !== ecran; ecran = nom; D = { ...D, ouvert: 0, seul: null, ...donnees }; defil = el; y0 = el?.scrollTop || 0; orbites(D.rows); accCible.set(D.couleur); studio(D.accent);
      if (change) { P.pret = 0; elan = fige ? 0 : .55; } if (nom === 'done') { onde = 0; elan = 1.3; }
      if (premier) { premier = false; const c = cible(0); Object.assign(P, c, { e: c.e * .3, o: 0, ouv: 1, pret: 0 }); elan = 1.2; accent.copy(accCible); if (!essai) { t0 = performance.now(); requestAnimationFrame(boucle); } }
    }
  };
}
window.P3D = null;
try { window.P3D = creer(document.querySelector('#view')); document.querySelector('#app').classList.add('g3d'); window.dispatchEvent(new Event('p3d')); } catch (e) { console.warn('3D indisponible', e); }
