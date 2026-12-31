"""Construit l'appli téléphone (site/) à partir de l'appli du Mac (index.html) : même écrans, sans serveur.
Usage : python build.py chemin/vers/index.html
"""
import hashlib, json, pathlib, re, shutil, sys

ICI = pathlib.Path(__file__).resolve().parent
SITE = ICI / "site"


def remplacer(html, ancien, nouveau, compte=1):
    n = html.count(ancien)
    if n != compte:
        raise SystemExit(f"Remplacement introuvable ({n} au lieu de {compte}) : {ancien[:70]!r}")
    return html.replace(ancien, nouveau)


NET = r"""scr.net={html:()=>{const i=window.PATMOBILE?.info()||{},k=window.COMPTE?.info();
  return `<div class="top rv">${back}<span class="t">Données et sauvegarde</span><span style="width:42px"></span></div><h1 class="title rv">${lines(k?'Tes données.\nTon compte.\nPersonne d\'autre.':'Ton téléphone.\nTes données.\nPersonne d\'autre.')}</h1>
  <p class="mute rv" style="font-size:14px">${k?'Tes positions, achats et réglages sont dans ce téléphone. Une copie chiffrée est gardée en ligne : seul ton mot de passe permet de la lire.':'Tes positions, achats et réglages sont enregistrés uniquement dans ce téléphone. Internet ne sert qu\'à récupérer les cours et l\'indicateur, qui sont des données publiques.'}</p>
  <div class="card rv sauve"><span class="ic pic">${ico('donnees')}</span><div><b>${i.tx||0} opérations</b><small>et ${i.assets||0} actifs, sur cet appareil</small></div></div>
  <h3 class="sec rv">${lines('Sauvegarde.')}</h3>
  <div class="card rv"><p style="margin:0 0 12px;font-size:14px">Garde une copie dans Fichiers ou iCloud Drive, par exemple une fois par mois. Si tu changes de téléphone ou effaces Safari, tu la réimportes ici.</p>
   <button class="btn acc full" id="mexp">Exporter une sauvegarde</button>
   <label class="btn full" style="margin-top:10px;display:flex;justify-content:center;cursor:pointer">Importer une sauvegarde<input type="file" id="mimp" accept=".json,application/json" style="display:none"></label>
   <p class="hint" style="margin:10px 0 0">L'import remplace les données actuelles${k?' de ton compte':' de ce téléphone'}.</p></div>
  <h3 class="sec rv">${lines('Protections.')}</h3><div class="list rv">${['Aucun identifiant bancaire stocké',k?'Copie en ligne chiffrée sur ton téléphone':'Aucune donnée perso envoyée sur Internet','Fonctionne sans le Mac','Sans réseau : dernières données gardées'].map(t=>`<div class="li"><div class="m"><b>${t}</b></div><span class="up">✓</span></div>`).join('')}</div>`},
  after:el=>{el.querySelector('#mexp').onclick=async()=>{try{toast('Sauvegarde '+await window.PATMOBILE.exporter())}catch(e){toast('Échec : '+e.message)}};
    el.querySelector('#mimp').onchange=async ev=>{const f=ev.target.files?.[0];if(!f)return;try{const r=window.PATMOBILE.importer(await f.text());toast(`Import réussi : ${r.assets} actifs, ${r.tx} opérations`);setTimeout(()=>location.reload(),900)}catch(e){toast('Import impossible : '+e.message)}}}};

"""

HEBDO = r"""
/* résumé du dimanche, envoyé par le téléphone à la première ouverture dimanche soir ou lundi matin */
async function weeklyPhone(){try{const n=S.settings.notify||{};if(S.settings.weekly===false||!n.ntfy_topic)return;const d=new Date(),wd=d.getDay(),h=d.getHours();if(!((wd===0&&h>=19)||(wd===1&&h<12)))return;
  const sun=new Date(d);if(wd===1)sun.setDate(d.getDate()-1);const key=sun.toLocaleDateString('fr-CA');if(localStorage.getItem('patrimoine-resume')===key)return;
  const c=compute(),e=v=>(Math.abs(v)<100?v.toFixed(2):Math.round(v).toString()).replace(/\B(?=(\d{3})+(?!\d))/g,' ').replace('.',',')+' €';
  const ago=new Date(Date.now()-7*864e5).toLocaleDateString('fr-CA'),past=(S.history||[]).filter(x=>x.date<=ago).pop();
  const L=[past?.value?`Total : ${e(c.total)} (${((c.total/past.value-1)*100).toFixed(1).replace('.',',').replace('-','−')} % sur 7 j)`:`Total : ${e(c.total)}`,`Plus-value : ${c.gain>=0?'+':'−'}${e(Math.abs(c.gain))} pour ${e(c.inv)} versés`];
  const per={};for(const r of c.rows)per[r.a.plat]=(per[r.a.plat]||0)+r.value;for(const k in c.plat)per[k]=(per[k]||0)+c.plat[k].cash;for(const k in per)if(Math.abs(per[k])>.005)L.push(`${k} : ${e(per[k])}`);
  const lab={buy:"moment d'acheter",soon:'bientôt',watch:'à surveiller'},cr=Object.entries(S.signals||{}).filter(([k])=>k!=='_meta'&&S.assets[k]).map(([k,s])=>`${S.assets[k].s} ${s.score} % (${lab[s.verdict]||'—'})`);if(cr.length)L.push('Indicateur : '+cr.join(' · '));
  const r=await fetch((n.ntfy_server||'https://ntfy.sh').replace(/\/+$/,'')+'/',{method:'POST',body:JSON.stringify({topic:n.ntfy_topic.trim(),title:'Patrimoine : ta semaine',message:L.join('\n'),priority:3,tags:['bar_chart']})});
  if(r.ok)localStorage.setItem('patrimoine-resume',key)}catch{}}
setTimeout(weeklyPhone,6000);
"""


def main(src):
    html = pathlib.Path(src).read_text(encoding="utf-8")
    # adresse et clé publique du service de comptes (vides : pas de comptes). La clé publique est faite pour être visible.
    cloud = json.dumps(json.loads((ICI / "comptes.json").read_text(encoding="utf-8")))
    html = remplacer(html, '<meta charset="utf-8">', '<meta charset="utf-8">\n<script>window.PATCLOUD=' + cloud + '</script>\n<script src="compte.js"></script>\n<script src="mobile.js"></script>')
    for a in ("manifest.webmanifest", "icon-192.png", "icon-180.png"):
        html = remplacer(html, f'href="/{a}"', f'href="{a}"')
    html = remplacer(html, "register('/sw.js')", "register('sw.js')")
    debut, fin = html.index("scr.net={html:"), html.index("/* ---------- bilan de l'indicateur ---------- */")
    html = html[:debut] + NET + html[fin:]
    html = remplacer(html, "Vérifié toutes les 10 min quand ton Mac est allumé.", "Vérifié à chaque actualisation des cours, quand l'appli est ouverte.")
    html = remplacer(html, "(envoyé par le Mac, ou lundi matin s'il dormait)", "(envoyé à ta première ouverture de l'appli dimanche soir ou lundi matin)")
    html = remplacer(html, "Mac injoignable : mode hors-ligne", "Pas de réseau : dernières données affichées")
    html = remplacer(html, " · Mac en veille · ", " · pas de réseau · ")
    html = remplacer(html, "Mac injoignable.</h1>", "Pas de réseau.</h1>")
    html = remplacer(html, "Le Mac est peut-être en veille, ou Tailscale est désactivé. ", "")
    i = html.rindex("\n}\n</script>")  # dans le bloc principal, pour accéder à S, compute, scr…
    html = html[:i] + (ICI / "src" / "analyse.js").read_text(encoding="utf-8") + (ICI / "src" / "habillage.js").read_text(encoding="utf-8") + (ICI / "src" / "dynamique.js").read_text(encoding="utf-8") + (ICI / "src" / "compte-ecran.js").read_text(encoding="utf-8") + HEBDO + html[i:]
    # accès à l'analyse poussée depuis l'onglet Marché
    ancre = "<h1 class=\"title rv\">${lines('Le bon\\nmoment.')}</h1>\n"
    html = remplacer(html, ancre, ancre + '  <div class="card tap rv mini" id="anaCard" data-go="analyse" style="margin-bottom:14px">${anaCard()}</div>\n  ${carteBourse()}\n')
    html = remplacer(html, "</head>", "<style>.abar{display:grid;grid-template-columns:minmax(0,1.25fr) 1fr 46px;gap:10px;align-items:center;font-size:13.5px;padding:6px 0}.abar i{height:8px;border-radius:8px;background:var(--s2);overflow:hidden;display:block}.abar u{display:block;height:100%;border-radius:8px}.abar b{text-align:right}</style>\n</head>")
    # corrections d'écrans : dividendes sans l'actif, prix réels, textes de l'ancienne version Mac
    # un nouveau compte n'a encore rien au PEA : les deux enveloppes existent toujours, vides
    html = remplacer(html, "function compute(){const pos={},plat={};", "function compute(){const pos={},plat={'PEA Boursorama':{cash:0,dep:0},'Crypto.com':{cash:0,dep:0}};")
    html = remplacer(html, "${esc(S.assets[next.a].n)}", "${esc(S.assets[next.a]?.n||'')}")
    html = remplacer(html, "s+d.per*C.pos[d.a].qty", "s+d.per*(C.pos[d.a]?.qty||0)")
    html = remplacer(html, "DIVCAL.map(d=>{const a=S.assets[d.a]", "DIVCAL.filter(d=>S.assets[d.a]&&d.d>=today()).map(d=>{const a=S.assets[d.a]")
    html = remplacer(html, "${d.per.toLocaleString('fr-FR')} €/action", "${eur(d.per)} par action")
    html = remplacer(html, "function nextDiv(){const n=DIVCAL.find(d=>d.d>=today())", "function nextDiv(){const n=DIVCAL.find(d=>d.d>=today()&&S.assets[d.a])||DIVCAL.find(d=>d.d>=today())")
    html = remplacer(html, "const short=s=>s", "const short=s=>({bitcoin:'BTC',ethereum:'ETH',solana:'SOL',ripple:'XRP',binancecoin:'BNB',cardano:'ADA',dogecoin:'DOGE',chainlink:'LINK','avalanche-2':'AVAX',polkadot:'DOT'})[s]||s")
    d = html.index('   <div class="li" style="margin-top:12px;padding:12px 0 0;border-top:1px solid var(--line);background:none"><div class="m"><b>Alertes envoyées par le cloud')
    f = html.index("</div>`},", html.index("Sur cet ordinateur.", d))
    html = html[:d] + "</div>" + html[f + 6:]
    d = html.index("L'alerte part seulement quand deux conditions"); f = html.index("</p>", d)
    html = html[:d] + "Tu es prévenu quand une crypto atteint ton seuil, ou devient favorable, ou touche un palier d'achat, ou quand le bitcoin ou l'Ethereum démarre une hausse. Même appli fermée, une seule fois par épisode." + html[f:]
    html = remplacer(html, "${lines('Seuil d\\'alerte.')}", "${lines('Seuil de l\\'indicateur.')}")
    html = remplacer(html, 'class="tog" data-act="weeklytog"', 'class="tog ${S.settings.weekly!==false?\'actif\':\'\'}" data-act="weeklytog"')
    html = remplacer(html, "<small>Attendre ?</small>", "<small>Baisse proche ?</small>")
    html = remplacer(html, "＋ J'en possède déjà", "＋ Ma position")
    html = remplacer(html, "Le cadran actuel, pour comparer", "Un cadran de montre")
    html = remplacer(html, "Anneaux en 3D, un satellite par actif", "La planète 3D, un satellite par actif")
    html = remplacer(html, "Noir et orange, ton style actuel", "Noir simple, sans effets")
    html = re.sub(r"\.slice\(0,3\)\)(\.slice\(0,3\))?\}</span>", ".slice(0,4))}</span>", html)
    html = html.replace("esc(short(c[0])).slice(0,3)", "esc(c[5]||short(c[0])).slice(0,4)")
    # un seul avis partout : le niveau de prix
    d = html.index('<div class="li tap" data-go="signal" data-k="${k}">${icon(S.assets[k])}'); f = html.index("`).join('')||'<p class=\"mute\">Premier calcul en cours…", d)
    html = html[:d - 1] + "ligneMarche(k,s)" + html[f + 1:]
    d = html.index("${b?tile('signal','Le bon moment'"); f = html.index("\n", d)
    html = html[:d] + "${tuileQuoi()}" + html[f:]
    html = remplacer(html, "${tile('bilan','Fiable ?',B?pc0(B.avg):'Voir',B?`à ${B.s}/8 vs mensuel`:'bilan 8 mois',B&&B.avg<0?'var(--up)':'')}", "${tuileBas()}", 2)
    html = remplacer(html, "${S.signals?.[id]?`<div class=\"card tap rv mini", "${carteNiveau(id)}${carteTitre(id)}${S.signals?.[id]?`<div class=\"card tap rv mini")
    html = remplacer(html, "Indicateur d'opportunité", "Signaux court terme")
    d = html.index("head=v==='buy'?'<b style="); f = html.index(";", html.index("'Indicateur crypto · '", d))
    html = html[:d] + "head='Signaux court terme · '" + html[f:]
    html = remplacer(html, '<span class="t">Le bon moment</span>', '<span class="t">Signaux court terme</span>')
    html = remplacer(html, "const V=v0==='buy'?['Acheter','var(--up)','hot']:v0==='soon'?[`Dans ≈ ${r.timing.wait} j`,'var(--warn)','warm']:['Attendre','var(--mute)',''];", "const V=r.pos>=6?['Favorables','var(--up)','hot']:r.pos>=4?['Partagés','var(--warn)','']:['Faibles','var(--mute)',''];")
    html = remplacer(html, "vr(s)==='buy'?' <span style=\"color:var(--up)\">●</span>':vr(s)==='soon'?' <span style=\"color:var(--warn)\">●</span>':''", "''")
    d = html.index('<div class="duo rv" style="margin-top:12px">\n   <div class="card"><small>Baisse proche ?'); f = html.index("</div>\n", d + 60)
    html = html[:d] + "${carteNiveau(k)}<div class=\"duo rv\" style=\"margin-top:12px;grid-template-columns:1fr\">\n" + html[f + 7:]
    # scène 3D et mouvements liés au défilement
    css = "".join((ICI / "src" / f).read_text(encoding="utf-8") for f in ("dynamique.css", "habillage.css", "compte.css"))
    i = html.index("</head>")
    html = html[:i] + "<style>\n" + css + "</style>\n" + html[i:]
    html = remplacer(html, '<div id="view"></div>', '<div id="view"></div>\n    <button id="minitot" type="button" aria-label="Revenir en haut"></button>')
    ancre = "function enter(el,name,params,anim){const v=$('#view');v.replaceChildren(el);"
    html = remplacer(html, ancre, ancre + "try{scene3D(el,name,params)}catch(e){console.warn(e)}")
    ancre = "setTimeout(()=>{$('#view').replaceChildren(el);scr[cur.name].after?.(el,cur.params);el.scrollTop=top;"
    html = remplacer(html, ancre, ancre + "try{scene3D(el,cur.name,cur.params)}catch(e){console.warn(e)}")
    ancre = "<h3 class=\"sec rv\">${lines('Image principale.')}</h3>"
    html = remplacer(html, ancre, "<h3 class=\"sec rv\">${lines('Mouvements 3D.')}</h3><div class=\"m3d rv\">${[['oui','Animés'],['fige','Calmes'],['non','Sans 3D']].map(([k,t])=>`<button data-m3d=\"${k}\" class=\"${m3d()===k?'on':''}\">${t}</button>`).join('')}</div>\n  " + ancre)
    html = remplacer(html, "</body>", '<script src="scene3d.js" defer></script>\n</body>')
    html = re.sub(r"'Accès et sécurité'", "'Données et sauvegarde'", html)
    html = re.sub(r"eur\(c\[3\]\)", "(c[3]?eur(c[3]):'—')", html)
    restes = [m.start() for m in re.finditer(r"\bMac\b", html)]
    SITE.mkdir(exist_ok=True)
    (SITE / "index.html").write_text(html, encoding="utf-8")
    for f in ("mobile.js", "compte.js", "sw.js"):
        shutil.copy(ICI / "src" / f, SITE / f)
    h = hashlib.sha256()
    for f in ("index.html", "mobile.js", "compte.js", "sw.js", "scene3d.js"):
        h.update((SITE / f).read_bytes())
    (SITE / "version.json").write_text('{"v":"%s"}' % h.hexdigest()[:12], encoding="utf-8")
    print("Appli construite.", f"Mentions du Mac restantes : {len(restes)}")
    for p in restes:
        print("  …" + html[max(0, p - 60):p + 40].replace("\n", " ") + "…")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "../patrimoine/static/index.html")
