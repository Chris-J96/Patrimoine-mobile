
/* ---------- analyse poussée : niveau de prix de 10 grosses cryptos, plan d'achat en parts et prévisions vérifiées ---------- */
const ETATS={bas:['Prix bas','var(--up)'],plutot:['Plutôt bas','var(--up)'],moyen:['Prix moyen','var(--warn)'],cher:['Cher','var(--down)'],court:['Inconnu','var(--mute)']};
const PARTS={bas:[.5,.25,.25],plutot:[1/3,1/3,1/3],moyen:[0,.5,.5],cher:[0,0,0],court:[0,0,0]};
let ANA=null;try{const a=JSON.parse(localStorage.getItem('patrimoine-marche'))?.analyse;if(a?.v===2)ANA=a}catch{}
const niv=k=>ANA?.cryptos.find(x=>x.id===S.assets[k]?.sym);

const pr=v=>eur(v,v<1?4:v<100?2:0),anaCol=s=>Object.values(S.assets).find(a=>a.kind==='Crypto'&&a.s===s)?.col||({BTC:'#f7931a',ETH:'#8a8a90',SOL:'#9945ff',XRP:'#3b82c4',HYPE:'#2bb8a3',DOGE:'#c2a633',LINK:'#2a5ada',ADA:'#2f5fd0',XLM:'#6b7280',BCH:'#0ac18e'}[s]||'#555');
const bonPrix=x=>x.etat==='bas'||x.etat==='plutot';
function anaLabel(x){return x.fragile&&bonPrix(x)?['Bas, risqué','var(--warn)']:ETATS[x.etat]}
function anaCourt(x){return x.etat==='court'?'historique trop court':x.etat==='cher'?'attends une vraie baisse':(PARTS[x.etat][0]?'une part maintenant, puis ':'ordres à ')+`${pr(x.paliers[0])} et ${pr(x.paliers[1])}`}
function anaAction(x){const [a,b]=x.paliers;
  if(x.etat==='court')return ['Pas d\'avis.',`Seulement ${x.jours} jours d'historique sur Crypto.com : impossible de dire si le prix est bas.`];
  if(x.etat==='cher')return ["N'achète pas maintenant.",'Le prix est dans le quart le plus cher de son histoire. C\'est là que les achats ont le plus souvent perdu.'];
  if(x.etat==='moyen')return ['Attends moins cher.',`Prix ni bas ni cher. Pose plutôt des ordres d'achat à ${pr(a)} et ${pr(b)}.`];
  const t=x.etat==='bas'?'la moitié':'un tiers',f=x.fragile?` Mais elle n'a pas dépassé son record depuis ${x.record} : limite-toi à une petite somme.`:'';
  return [x.fragile?'Petite part possible.':'Achète une part maintenant.',`Place ${t} de ton budget, puis deux ordres d'achat plus bas : ${pr(a)} et ${pr(b)}.${f}`]}
function anaVerdict(A){const n=l=>l.length>1?l.slice(0,-1).map(x=>x.s).join(', ')+' et '+l[l.length-1].s:l[0]?.s,ok=A.cryptos.filter(x=>bonPrix(x)&&!x.fragile),ch=A.cryptos.filter(x=>x.etat==='cher');
  if(ok.length)return ['Acheter par parts','var(--up)',`${n(ok)} : prix bas par rapport à ${ok.length>1?'leur':'son'} histoire. Une part maintenant, le reste en ordres plus bas.`];
  if(ch.length>=4)return ['Trop cher','var(--down)','La plupart des grosses cryptos sont proches de leurs records. Garde ton argent.'];
  return ['Attendre moins cher','var(--warn)','Aucune grosse crypto solide n\'est à un prix bas. Pose des ordres plus bas.']}
async function loadAna(){const A=await api('/api/analyse');if(A.v!==2)throw new Error('La nouvelle analyse est en cours de calcul. Reviens dans quelques minutes.');return ANA=A}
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
function svgPrix(x){const W=340,H=216,P=x.prev,all=[...x.courbe,P.bas25,P.haut25,...x.paliers],a=Math.min(...all)*.96,b=Math.max(...all)*1.02,n=x.courbe.length,F=262,X=i=>i/(n-1)*F,Y=v=>8+(b-v)/(b-a)*(H-16),l=x.courbe[n-1];
  const cone=(h,g,o)=>`<path d="M${F},${Y(l)}C${F+30},${Y(l+(h-l)*.75)} ${F+50},${Y(h)} ${W},${Y(h)}L${W},${Y(g)}C${F+50},${Y(g)} ${F+30},${Y(l+(g-l)*.75)} ${F},${Y(l)}Z" fill="var(--acc)" opacity="${o}"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block" role="img" aria-label="Prix sur 6 mois, paliers d'achat et prévision à 3 mois">${cone(P.haut25,P.bas25,.16)}${cone(P.haut50,P.bas50,.24)}
  ${x.etat==='cher'||x.etat==='court'?'':x.paliers.map((v,i)=>`<line x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--up)" stroke-dasharray="4 4"/><text x="0" y="${Y(v)-5}" font-size="11" fill="var(--up)">Ordre ${i+1} : ${pr(v)}</text>`).join('')}
  <path d="${x.courbe.map((v,i)=>(i?'L':'M')+X(i).toFixed(1)+','+Y(v).toFixed(1)).join('')}" fill="none" stroke="var(--acc)" stroke-width="2.2" stroke-linejoin="round"/><circle cx="${F}" cy="${Y(l)}" r="4.5" fill="var(--acc)"/></svg>`}
const jauge=r=>`<div class="jau"><i><u style="left:${Math.max(2,Math.min(98,r))}%"></u></i><div><span>Très bas</span><span>Moyen</span><span>Cher</span></div></div>`;

function anaHTML(A){const V=anaVerdict(A),R=A.niveaux,cr=A.cycles.map(c=>c.jours_creux),v=A.suivi||{};
  return `<div class="card" style="text-align:center;padding:22px 18px"><small class="mute">Aujourd'hui, dans l'ensemble</small><div class="num" style="font:800 34px/1.08 var(--fh);letter-spacing:-.03em;color:${V[1]};margin:8px 0">${V[0]}</div><p style="margin:0;font-size:15px">${V[2]}</p></div>
  <h3 class="sec">À faire, crypto par crypto.</h3>
  <div class="list">${A.cryptos.map(x=>{const L=anaLabel(x);return `<div class="li tap" data-go="coin" data-id="${esc(x.s)}"><span class="ic" style="background:${anaCol(x.s)}">${esc(x.s.slice(0,4))}</span><div class="m"><b>${esc(x.nom)} <span class="num mute" style="font-weight:500">${pr(x.prix)}</span></b><small class="num" style="white-space:normal">${anaCourt(x)}</small></div><div class="r"><span class="vpill" style="--c:${L[1]}">${L[0]}</span></div></div>`}).join('')}</div>
  <p class="hint">« Risqué » : la crypto n'a pas battu son record depuis plus de 3 ans.</p>
  <h3 class="sec">Acheter bas, ça paie ?</h3>
  <div class="card"><p style="margin:0 0 10px;font-size:14px">Part des achats en gain un an plus tard, selon le niveau de prix :</p>${barre('Prix bas',R.bas.gagnants,'var(--up)')}${barre('Plutôt bas',R.plutot.gagnants,'var(--up)')}${barre('Moyen',R.moyen.gagnants,'var(--warn)')}${barre('Cher',R.cher.gagnants,'var(--down)')}
   <p class="hint">9 cryptos testées, vrai avant et après 2022. Même à prix bas, le cours a encore baissé d'environ ${-R.bas.creux} % en cours de route dans la moitié des cas.</p></div>
  ${A.cycle?`<h3 class="sec">Où en est le bitcoin.</h3><div class="card">${svgCycles(A)}<p style="margin:12px 0 0;font-size:14px">Les 3 derniers grands creux sont arrivés ${Math.min(...cr)} à ${Math.max(...cr)} jours après le sommet (zone verte). Cette fois, le plus bas date du jour <b>${A.cycle.jour_creux}</b>, et on en est au jour <b>${A.cycle.jour}</b>.</p><p class="hint">Prix ramené à 100 au sommet. Trois cycles, c'est peu pour conclure.</p></div>`:''}
  <h3 class="sec">Prévisions vérifiées.</h3><div class="card"><p style="margin:0;font-size:15px">${v.total?`<b>${v.ok} fourchettes sur ${v.total}</b> ont tenu depuis le lancement.`:'Chaque semaine, l\'appli note ses fourchettes à 30 jours, puis vérifie si elles ont tenu. Premier résultat dans un mois.'}</p><p class="hint">Dans les tests sur le passé, elles ont tenu 78 % du temps.</p></div>
  <p class="hint">Calculé il y a ${ago(A.ts)}, puis toutes les 4 h. Cours Crypto.com convertis en euros. Ce sont des règles automatiques, pas un conseil financier.</p>`}
scr.analyse={tab:null,html:()=>`${anaHead('Analyse poussée')}<h1 class="title rv">${lines('Quoi faire,\nmaintenant.')}</h1><div id="ana" class="rv">${ANA?anaHTML(ANA):'<div class="card"><p style="margin:0">Chargement…</p></div>'}</div>`,
  after:el=>{if(ANA&&Date.now()/1000-ANA.ts<4*3600)return;const b=el.querySelector('#ana');loadAna().then(A=>{b.innerHTML=anaHTML(A)}).catch(e=>{if(!ANA)b.innerHTML=`<div class="card"><p style="margin:0">${esc(e.message)}</p></div>`})}};

function planHTML(x,B){const k=PARTS[x.etat];if(!k[0]&&!k[1])return '<p class="vide">Pas d\'achat prévu à ce niveau.</p>';if(!(B>0))return '<p class="vide">Entre un montant pour voir les parts.</p>';if(x.fragile)B/=2;
  return [[k[0],'Maintenant',`autour de ${pr(x.prix)}`],[k[1],'Ordre d\'achat 1',`à ${pr(x.paliers[0])} · ${x.chances[0]} % de chances en 3 mois`],[k[2],'Ordre d\'achat 2',`à ${pr(x.paliers[1])} · ${x.chances[1]} % de chances en 3 mois`]].filter(l=>l[0]).map(l=>`<div class="li"><div class="m"><b>${l[1]}</b><small class="num" style="white-space:normal">${l[2]}</small></div><div class="r"><b class="num">${eur(B*l[0],0)}</b></div></div>`).join('')+(x.fragile?'<p class="vide">Crypto risquée : la moitié de ton budget seulement est utilisée.</p>':'')}
function coinHTML(x){const L=anaLabel(x),T=anaAction(x),p=x.passe,P=x.prev,ach=PARTS[x.etat][1]>0;
  return `<div class="card" style="padding:20px 18px"><div class="row" style="justify-content:space-between;align-items:center"><b class="num" style="font:800 30px var(--fh)">${pr(x.prix)}</b><span class="vpill" style="--c:${L[1]};font-size:14px">${L[0]}</span></div>
   ${x.rang!=null?jauge(x.rang)+`<p class="hint" style="margin:8px 0 0">${-x.baisse} % sous son record. Elle a été moins chère que ça ${x.rang<1?'presque jamais':x.rang+' % du temps'} depuis ${p.depuis}.</p>`:''}
   <p style="margin:14px 0 0;font-size:16px"><b>${T[0]}</b></p><p style="margin:4px 0 0;font-size:15px">${T[1]}</p></div>
  ${ach?`<h3 class="sec">Ton plan d'achat.</h3><label class="field">Budget pour ${esc(x.nom)} (€)<input id="anaB" inputmode="decimal" placeholder="Ex. 500" value="${esc(anaBudget(x.s)||'')}"></label><div class="list" id="anaP">${planHTML(x,num(anaBudget(x.s)))}</div>
  <p class="hint">Sur Crypto.com, choisis un ordre « limite » avec ces prix. Ils restent fixes 7 jours. Au bout de 3 mois, ce qui n'est pas acheté se place au prix du jour.</p>
  <button class="btn acc full" style="margin-top:14px" data-act="anaalert" data-id="${esc(x.s)}">Me prévenir au premier palier</button>`:''}
  <h3 class="sec">Prévision.</h3><div class="card">${svgPrix(x)}
   <p style="margin:14px 0 0;font-size:15px">D'ici 30 jours, le prix devrait rester entre <b class="num">${pr(x.fourchette[0])}</b> et <b class="num">${pr(x.fourchette[1])}</b>.</p><p class="hint">Cette fourchette a tenu 78 % du temps dans les tests. Zone violette : 3 mois à venir. Personne ne peut annoncer le jour exact d'un creux.</p></div>
  <h3 class="sec">Chances d'ici 3 mois.</h3><div class="card">${barre(`Descendre à ${pr(P.bas50)}`,50,'var(--up)')}${barre(`Descendre à ${pr(P.bas25)}`,25,'var(--up)')}${barre(`Monter à ${pr(P.haut50)}`,50)}${barre(`Monter à ${pr(P.haut25)}`,25)}<p class="hint">Les deux peuvent arriver dans les 3 mois. Tendance récente : ${x.tendance}.</p></div>
  ${p&&p.gagnants!=null?`<h3 class="sec">Et dans le passé ?</h3><div class="card"><p style="margin:0;font-size:15px">Achetée quand son prix était dans sa moitié basse, elle était en gain un an plus tard dans <b>${p.gagnants} %</b> des cas. Résultat médian : <b class="${p.med>0?'up':'down'}">${pc0(p.med)}</b>.</p><p class="hint">${p.semaines} semaines testées depuis ${p.depuis}, sur peu de cycles. Le passé ne garantit rien.</p></div>`:''}`}
function anaBudget(s,v){try{const o=JSON.parse(localStorage.getItem('patrimoine-budgets')||'{}');if(v===undefined)return o[s];o[s]=v;localStorage.setItem('patrimoine-budgets',JSON.stringify(o))}catch{}}
scr.coin={html:p=>{const x=ANA?.cryptos.find(c=>c.s===p?.id);return `${anaHead(esc(x?.nom||p?.id||''))}<h1 class="title rv">${esc(x?.nom||'Analyse')}</h1><div id="coin" class="rv">${x?coinHTML(x):'<p class="mute">Chargement…</p>'}</div>`},
  after:(el,p)=>{const lie=()=>{const x=ANA?.cryptos.find(c=>c.s===p?.id),i=el.querySelector('#anaB');if(x&&i)i.oninput=()=>{anaBudget(x.s,i.value);el.querySelector('#anaP').innerHTML=planHTML(x,num(i.value))}};
    if(ANA)lie();else loadAna().then(A=>{const x=A.cryptos.find(c=>c.s===p?.id);if(x){el.querySelector('#coin').innerHTML=coinHTML(x);lie()}}).catch(()=>{})}};
function anaAlertes(s){const x=ANA?.cryptos.find(c=>c.s===s);if(!x)return;let k=Object.keys(S.assets).find(i=>S.assets[i].sym===x.id);
  if(!k){k=x.s.toLowerCase();if(S.assets[k])k=x.id;S.assets[k]={n:x.nom,s:x.s,sym:x.id,plat:'Crypto.com',kind:'Crypto',col:anaCol(x.s)}}
  S.assets[k].alerts={...(S.assets[k].alerts||{}),below:x.paliers[0]};save();toast(S.settings.notify?.ntfy_topic?`Alerte ${x.nom} à ${pr(x.paliers[0])} enregistrée`:'Enregistrée. Active ntfy dans Réglages pour la recevoir')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-act="anaalert"]');if(b)anaAlertes(b.dataset.id)});
{const vide=!ANA;setTimeout(()=>loadAna().then(()=>{if(vide&&(cur.name==='home'||cur.name==='market'))go(cur.name,cur.params,'swap')}).catch(()=>{}),1500)}
function anaCard(){const V=ANA&&anaVerdict(ANA);return `<div style="flex:1"><small class="mute" style="font-size:12px">Analyse poussée · 10 cryptos</small><div style="font:800 22px var(--fh);color:${V?V[1]:'var(--ink)'}">${V?V[0]:'Voir quoi faire'}</div><small class="mute">${V?V[2]:'Actions et prix, crypto par crypto'}</small></div><span class="mute">›</span>`}

/* un seul avis partout : le niveau de prix ; les 8 signaux ne décrivent que le court terme */
function ligneMarche(k,s){const a=S.assets[k],x=niv(k),L=x&&anaLabel(x);return x?`<div class="li tap" data-go="coin" data-id="${esc(x.s)}">${icon(a)}<div class="m"><b>${esc(a.n)} <span class="num mute" style="font-weight:500">${pr(a.price||x.prix)}</span></b><small class="num" style="white-space:normal">${anaCourt(x)}</small></div><div class="r"><span class="vpill" style="--c:${L[1]}">${L[0]}</span></div></div>`
  :`<div class="li tap" data-go="signal" data-k="${k}">${icon(a)}<div class="m"><b>${esc(a.n)} <span class="num mute" style="font-weight:500">${pr(a.price)}</span></b><small>hors des 10 plus grosses</small></div><div class="r"><small class="num mute">${s.pos}/${s.count} signaux</small></div></div>`}
function tuileQuoi(){const V=ANA&&anaVerdict(ANA),n=ANA?ANA.cryptos.filter(x=>bonPrix(x)&&!x.fragile).length:0;return tile('analyse','Crypto : quoi faire',V?({'Acheter par parts':'Acheter','Attendre moins cher':'Attendre'}[V[0]]||V[0]):'Voir',V?(n?`${n} solide${n>1?'s':''} à prix bas`:'prix pas assez bas'):'crypto par crypto',V?V[1]:'')}
function tuileBas(){const r=ANA?.niveaux?.bas?.gagnants;return tile('analyse','Achats à prix bas',r?r+' %':'Voir',r?'en gain un an après':'fiabilité',r?'var(--up)':'')}
function carteNiveau(k){const x=niv(k);if(!x)return '';const L=anaLabel(x);return `<div class="card tap rv" data-go="coin" data-id="${esc(x.s)}" style="margin-top:14px"><div class="row" style="justify-content:space-between;align-items:center"><small class="mute">Niveau de prix</small><span class="vpill" style="--c:${L[1]}">${L[0]}</span></div>${x.rang!=null?jauge(x.rang):''}<p style="margin:12px 0 0;font-size:14px"><b>${anaAction(x)[0]}</b> <span class="mute">Voir le plan ›</span></p></div>`}
