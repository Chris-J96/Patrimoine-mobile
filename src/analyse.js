
/* ---------- analyse poussée : 10 grosses cryptos, états par règles fixes, actions et prix ---------- */
const ETATS={attendre:['Attendre','var(--mute)'],proche:['Presque','var(--warn)'],repli:["Zone d'achat",'var(--up)'],reprise:['Reprise','var(--up)'],tendu:['Trop tard','var(--warn)'],casse:['Stop','var(--down)']};
let ANA=null;
const pr=v=>eur(v,v<1?4:v<100?2:0),anaCol=s=>Object.values(S.assets).find(a=>a.kind==='Crypto'&&a.s===s)?.col||({BTC:'#f7931a',ETH:'#8a8a90',SOL:'#9945ff',XRP:'#3b82c4',HYPE:'#2bb8a3',DOGE:'#c2a633',LINK:'#2a5ada',ADA:'#2f5fd0',XLM:'#6b7280',BCH:'#0ac18e'}[s]||'#555');
const jeune=x=>x.jours<365;
function anaLabel(x){return jeune(x)&&(x.etat==='reprise'||x.etat==='repli')?['Prudence','var(--warn)']:ETATS[x.etat]}
function anaCourt(x){const [a,b]=x.repli;return {attendre:`sous ${pr(b)} ou dès ${pr(x.mm50)}`,proche:`à confirmer au-dessus de ${pr(x.mm50)}`,repli:`zone ${pr(a)} à ${pr(b)}`,reprise:`tient au-dessus de ${pr(x.mm50)}`,tendu:`déjà ${x.ecart_mm50.toFixed(0)} % trop haut`,casse:`sous son creux de ${pr(a)}`}[x.etat]}
function anaAction(x){const [a,b]=x.repli,d=x.croise?` Si le prix reste stable, ce passage arriverait dans environ ${x.croise} jours.`:'';
  const t={attendre:["N'achète pas maintenant.",`Achète une première part seulement si le prix descend sous ${pr(b)}, ou s'il clôture 3 jours de suite au-dessus de ${pr(x.mm50)}.${d}`],
   proche:['Prépare-toi, sans acheter encore.',`Il manque 3 clôtures de suite au-dessus de ${pr(x.mm50)} (${x.clotures} sur les 3 derniers jours).${d}`],
   repli:['Une première part est possible.',`Le prix est dans la zone ${pr(a)} à ${pr(b)}, près de son creux. Garde le reste : il peut encore descendre vers ${pr(x.panique[1])}.`],
   reprise:['Une première part est possible.',`Le prix tient au-dessus de sa moyenne 50 jours. Le signal s'annule s'il clôture sous ${pr(x.mm50)}.`],
   tendu:["N'achète pas maintenant.",`Le prix est ${x.ecart_mm50.toFixed(0)} % au-dessus de sa moyenne 50 jours. Attends un retour vers ${pr(x.mm50)}.`],
   casse:["N'achète pas maintenant.",`Le prix vient de passer sous son creux de ${pr(a)}. Attends qu'il remonte au-dessus.`]}[x.etat];
  if(jeune(x)&&(x.etat==='reprise'||x.etat==='repli'))return ['Signal positif, mais peu fiable.',`Seulement ${x.jours} jours d'historique sur Crypto.com : trop court pour juger. ${t[1]}`];return t}
function anaVerdict(A){const ok=A.cryptos.filter(x=>!jeune(x)&&(x.etat==='repli'||x.etat==='reprise')),pq=A.cryptos.filter(x=>x.etat==='proche'),st=A.cryptos.filter(x=>x.etat==='casse'),n=l=>l.map(x=>x.s).join(', ');
  if(ok.length)return [ok.length>=5?'Acheter par parts':'Quelques-unes','var(--up)',`Règle d'achat remplie pour ${n(ok)}. Une première part seulement, le reste en réserve.`];
  if(pq.length)return ['Presque','var(--warn)',`${n(pq)} : proche d'une reprise, pas encore confirmée.`];
  if(st.length>=3)return ['Stop','var(--down)',`Nouveaux creux pour ${n(st)}. Attends que la baisse s'arrête.`];
  return ['Attendre','var(--mute)',"Aucune crypto ne remplit une règle d'achat fiable aujourd'hui."]}
async function loadAna(){return ANA=await api('/api/analyse')}
const anaHead=t=>`<div class="top rv">${back}<span class="t">${t}</span><span style="width:42px"></span></div>`;
const barre=(l,v,c='var(--acc)')=>`<div class="abar"><span>${l}</span><i><u style="width:${Math.max(2,Math.min(100,v))}%;background:${c}"></u></i><b class="num">${v} %</b></div>`;
function svgCycles(A){const W=340,H=190,X=j=>j/700*(W-46),Y=v=>10+(Math.log(110)-Math.log(Math.max(12,v)))/(Math.log(110)-Math.log(12))*(H-34);
  const p=(pts,c,w)=>`<path d="${pts.map((v,i)=>(i?'L':'M')+X(i*7).toFixed(1)+','+Y(v).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`;
  const C={2013:'#55555c',2017:'#77777f',2021:'#a5a5ad'},ends=A.cycles.map(c=>[c.nom,Y(c.pts[c.pts.length-1])]).sort((a,b)=>a[1]-b[1]);ends.forEach((e,i)=>{if(i&&e[1]-ends[i-1][1]<13)e[1]=ends[i-1][1]+13});
  const j0=Math.min(...A.cycles.map(c=>c.jours_creux)),j1=Math.max(...A.cycles.map(c=>c.jours_creux));
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block" role="img" aria-label="Bitcoin après chaque sommet"><rect x="${X(j0)}" y="0" width="${X(j1)-X(j0)}" height="${H-22}" fill="var(--up)" opacity=".16"/>
  ${[100,50,25].map(v=>`<line x1="0" x2="${W-46}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="0" y="${Y(v)-3}" font-size="9" fill="var(--mute)">${v}</text>`).join('')}
  ${A.cycles.map(c=>p(c.pts,C[c.nom],1.4)).join('')}${p(A.cycle.pts,'var(--acc)',2.6)}
  ${ends.map(e=>`<text x="${W-42}" y="${e[1]+4}" font-size="11" fill="var(--mute)">${e[0]}</text>`).join('')}
  ${[0,365,700].map((j,i)=>`<text x="${X(j)}" y="${H-6}" font-size="10" fill="var(--mute)" text-anchor="${['start','middle','end'][i]}">${['Sommet','1 an','700 j'][i]}</text>`).join('')}</svg>`}
function svgPrix(x){const W=340,H=210,all=[...x.courbe,...x.moyenne.filter(v=>v!=null),x.panique[0]],a=Math.min(...all)*.97,b=Math.max(...all)*1.02,n=x.courbe.length,X=i=>i/(n-1)*W,Y=v=>8+(b-v)/(b-a)*(H-16);
  const p=d=>{let s='',on=false;d.forEach((v,i)=>{if(v==null){on=false;return}s+=(on?'L':'M')+X(i).toFixed(1)+','+Y(v).toFixed(1);on=true});return s},z=(r,c,t)=>`<rect x="0" y="${Y(r[1])}" width="${W}" height="${Y(r[0])-Y(r[1])}" fill="${c}" opacity=".17"/><text x="4" y="${(Y(r[0])+Y(r[1]))/2+3.5}" font-size="10" fill="${c}">${t}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block" role="img" aria-label="Prix, moyenne 50 jours et zones">${z(x.repli,'var(--up)','Repli')}${z(x.panique,'var(--warn)','Panique')}<path d="${p(x.moyenne)}" fill="none" stroke="var(--mute)" stroke-width="1.5" stroke-dasharray="4 4"/><path d="${p(x.courbe)}" fill="none" stroke="var(--acc)" stroke-width="2.2" stroke-linejoin="round"/><circle cx="${W-3}" cy="${Y(x.courbe[n-1])}" r="4" fill="var(--acc)"/></svg>`}

function anaHTML(A){const V=anaVerdict(A),R=A.regles,cr=A.cycles.map(c=>c.jours_creux),reb=A.cryptos[0].rebond;
  return `<div class="card" style="text-align:center;padding:22px 18px"><small class="mute">Aujourd'hui, dans l'ensemble</small><div class="num" style="font:800 40px/1.05 var(--fh);letter-spacing:-.03em;color:${V[1]};margin:8px 0">${V[0]}</div><p style="margin:0;font-size:15px">${V[2]}</p></div>
  <h3 class="sec">À faire, crypto par crypto.</h3>
  <div class="list">${A.cryptos.map(x=>{const L=anaLabel(x);return `<div class="li tap" data-go="coin" data-id="${esc(x.s)}"><span class="ic" style="background:${anaCol(x.s)}">${esc(x.s.slice(0,4))}</span><div class="m"><b>${esc(x.nom)} <span class="num mute" style="font-weight:500">${pr(x.prix)}</span></b><small class="num" style="white-space:normal">${anaCourt(x)}</small></div><div class="r"><span class="vpill" style="--c:${L[1]}">${L[0]}</span></div></div>`}).join('')}</div>
  ${A.cycle?`<h3 class="sec">Où en est le bitcoin.</h3><div class="card">${svgCycles(A)}<p style="margin:12px 0 0;font-size:14px">Les 3 derniers grands creux sont arrivés ${Math.min(...cr)} à ${Math.max(...cr)} jours après le sommet (zone verte). Cette fois, le plus bas date du jour <b>${A.cycle.jour_creux}</b>, et on en est au jour <b>${A.cycle.jour}</b>.</p><p class="hint">Prix ramené à 100 au sommet. Courbe colorée : cycle actuel. Trois cycles, c'est peu pour conclure.</p></div>`:''}
  <h3 class="sec">Les règles sont-elles fiables ?</h3>
  <div class="card"><p style="margin:0 0 10px;font-size:14px">Part des cas en gain un an plus tard, après une baisse de plus de 50 % :</p>${barre('Reprise',R.reprise.gagnants,'var(--up)')}${barre("Zone d'achat",R.repli.gagnants,'var(--up)')}${barre('Presque',R.proche.gagnants,'var(--warn)')}${barre('Trop tard',R.tendu.gagnants,'var(--warn)')}${barre('Attendre',R.attendre.gagnants,'var(--mute)')}${barre('Stop',R.casse.gagnants,'var(--down)')}
   <p class="hint">9 cryptos testées, surtout sur un ou deux cycles. Sur 3 mois, les règles ne font presque pas mieux que le hasard.</p></div>
  <p class="hint">Calculé il y a ${ago(A.ts)}, puis toutes les 4 h. Cours Crypto.com convertis en euros. Ce sont des règles automatiques, pas un conseil financier.</p>`}
scr.analyse={tab:null,html:()=>`${anaHead('Analyse poussée')}<h1 class="title rv">${lines('Quoi faire,\nmaintenant.')}</h1><div id="ana" class="rv">${ANA?anaHTML(ANA):'<div class="card"><p style="margin:0">Chargement…</p></div>'}</div>`,
  after:el=>{if(ANA&&Date.now()/1000-ANA.ts<4*3600)return;const b=el.querySelector('#ana');loadAna().then(A=>{b.innerHTML=anaHTML(A)}).catch(e=>{if(!ANA)b.innerHTML=`<div class="card"><p style="margin:0">${esc(e.message)}</p></div>`})}};

function planHTML(x,B){if(!(B>0))return '<p class="hint">Entre un montant pour voir les parts.</p>';const w=x.etat==='attendre'||x.etat==='proche'||x.etat==='casse'||x.etat==='tendu';
  return [[.4,w?'Au premier signal d\'achat':'Maintenant, le signal est là',w?`sous ${pr(x.repli[1])}, ou 3 clôtures au-dessus de ${pr(x.mm50)}`:`autour de ${pr(x.prix)}`],[.3,'Si le prix retouche son creux',`à ${pr(x.repli[0])}`],[.3,'En cas de panique',`à ${pr(x.panique[1])} ou moins`]].map(l=>`<div class="li"><div class="m"><b>${l[1]}</b><small class="num" style="white-space:normal">${l[2]}</small></div><div class="r"><b class="num">${eur(B*l[0],0)}</b></div></div>`).join('')}
function coinHTML(x){const L=anaLabel(x),T=anaAction(x),P=x.proba['90'],p=x.passe,bas=x.etat==='reprise'||x.etat==='tendu';
  return `<div class="card" style="padding:20px 18px"><div class="row" style="justify-content:space-between;align-items:center"><b class="num" style="font:800 30px var(--fh)">${pr(x.prix)}</b><span class="vpill" style="--c:${L[1]};font-size:14px">${L[0]}</span></div>
   <p style="margin:14px 0 0;font-size:16px"><b>${T[0]}</b></p><p style="margin:4px 0 0;font-size:15px">${T[1]}</p></div>
  <h3 class="sec">6 derniers mois.</h3><div class="card">${svgPrix(x)}<p class="hint">Pointillés : moyenne 50 jours (${pr(x.mm50)}). Rebond de ${x.rebond.toFixed(0)} % depuis le creux de ${pr(x.creux)}.</p></div>
  <h3 class="sec">Chances d'ici 3 mois.</h3><div class="card">${barre(`Sous ${pr(x.repli[1])}`,P.repli,'var(--up)')}${barre(`Au creux, ${pr(x.repli[0])}`,P.creux,'var(--up)')}${barre(`Panique, ${pr(x.panique[1])}`,P.panique,'var(--warn)')}${bas?'':barre(`Remonter à ${pr(x.mm50)}`,P.mm50)}<p class="hint">8 000 simulations à partir des mouvements passés, sans supposer de hausse ni de baisse. Plusieurs peuvent arriver : le total dépasse 100 %.</p></div>
  ${p&&p.jours>=365?`<h3 class="sec">Et dans le passé ?</h3><div class="card"><p style="margin:0;font-size:15px">Achetée après une baisse de plus de 50 %, elle était en gain un an plus tard dans <b>${p.gagnants} %</b> des cas. Résultat médian : <b class="${p.med>0?'up':'down'}">${pc0(p.med)}</b>.</p><p class="hint">Depuis ${p.depuis}.${p.gagnants<60?' Historique faible : même un bon signal est risqué ici.':''}</p></div>`:`<p class="hint" style="margin-top:14px">Pas assez d'historique pour un bilan passé fiable.</p>`}
  <h3 class="sec">Ton plan en 3 parts.</h3><label class="field">Budget pour ${esc(x.nom)} (€)<input id="anaB" inputmode="decimal" placeholder="Ex. 500" value="${esc(anaBudget(x.s)||'')}"></label><div class="list" id="anaP">${planHTML(x,num(anaBudget(x.s)))}</div>
  <p class="hint">Exemple de répartition 40/30/30. Ce qui n'est pas acheté au bout de 6 mois l'est au prix du jour. Testé sur le passé, ce plan réduit un peu les grosses pertes par rapport à un achat unique, sans les éviter.</p>
  <button class="btn acc full" style="margin-top:16px" data-act="anaalert" data-id="${esc(x.s)}">Me prévenir à ces prix</button><p class="hint">Fixe tes alertes ${bas?`sous ${pr(x.mm50)}`:x.etat==='casse'?`au-dessus de ${pr(x.repli[0])}`:x.etat==='repli'?`sous ${pr(x.panique[1])} et au-dessus de ${pr(x.mm50)}`:`sous ${pr(x.repli[1])} et au-dessus de ${pr(x.mm50)}`}. Elles se déclenchent quand l'appli est ouverte.</p>`}
function anaBudget(s,v){try{const o=JSON.parse(localStorage.getItem('patrimoine-budgets')||'{}');if(v===undefined)return o[s];o[s]=v;localStorage.setItem('patrimoine-budgets',JSON.stringify(o))}catch{}}
scr.coin={html:p=>{const x=ANA?.cryptos.find(c=>c.s===p?.id);return `${anaHead(esc(x?.nom||p?.id||''))}<h1 class="title rv">${esc(x?.nom||'Analyse')}</h1><div id="coin" class="rv">${x?coinHTML(x):'<p class="mute">Chargement…</p>'}</div>`},
  after:(el,p)=>{const lie=()=>{const x=ANA?.cryptos.find(c=>c.s===p?.id),i=el.querySelector('#anaB');if(x&&i)i.oninput=()=>{anaBudget(x.s,i.value);el.querySelector('#anaP').innerHTML=planHTML(x,num(i.value))}};
    if(ANA)lie();else loadAna().then(A=>{const x=A.cryptos.find(c=>c.s===p?.id);if(x){el.querySelector('#coin').innerHTML=coinHTML(x);lie()}}).catch(()=>{})}};
function anaAlertes(s){const x=ANA?.cryptos.find(c=>c.s===s);if(!x)return;let k=Object.keys(S.assets).find(i=>S.assets[i].sym===x.id);
  if(!k){k=x.s.toLowerCase();if(S.assets[k])k=x.id;S.assets[k]={n:x.nom,s:x.s,sym:x.id,plat:'Crypto.com',kind:'Crypto',col:anaCol(x.s)}}
  const r=v=>+v.toPrecision(5),al={attendre:[x.repli[1],x.mm50],proche:[x.repli[1],x.mm50],repli:[x.panique[1],x.mm50],reprise:[x.mm50,null],tendu:[x.mm50,null],casse:[null,x.repli[0]]}[x.etat];
  S.assets[k].alerts={below:al[0]?r(al[0]):null,above:al[1]?r(al[1]):null};save();toast(S.settings.notify?.ntfy_topic?`Alertes ${x.nom} enregistrées`:'Enregistrées. Active ntfy dans Réglages pour les recevoir')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-act="anaalert"]');if(b)anaAlertes(b.dataset.id)});
setTimeout(()=>loadAna().then(A=>{const c=document.querySelector('#anaCard');if(c)c.innerHTML=anaCard()}).catch(()=>{}),1500);
function anaCard(){const V=ANA&&anaVerdict(ANA);return `<div style="flex:1"><small class="mute" style="font-size:12px">Analyse poussée · 10 cryptos</small><div style="font:800 22px var(--fh);color:${V?V[1]:'var(--ink)'}">${V?V[0]:'Voir quoi faire'}</div><small class="mute">${V?V[2]:'Actions et prix, crypto par crypto'}</small></div><span class="mute">›</span>`}
