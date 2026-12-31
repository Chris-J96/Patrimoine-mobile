
/* ---------- habillage : icônes dessinées, réglages rangés, prix réels du catalogue ---------- */
const ICO={bolt:'M13 2.5 5 13.5h6l-1 8 8-11h-6z',plus:'M12 5v14M5 12h14',back:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',menu:'M4 7h16M4 12h16M4 17h10',maj:'M20 11a8 8 0 1 0-2.3 6.2M20 5v6h-6',x:'M6 6l12 12M18 6L6 18',
 plan:'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM4 10h16M8 3v4M16 3v4M8 14h3',actifs:'M12 3l8 4.5-8 4.5-8-4.5zM4 12l8 4.5 8-4.5M4 16.5L12 21l8-4.5',cloche:'M6 10a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20.5h4',
 impot:'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 14.5l5-6M9.5 9h.01M14.5 14h.01',look:'M12 3a9 9 0 1 0 0 18c1.6 0 2-1 1.6-2.200-.5-1.500.3-2.800 2-2.800H18a3 3 0 0 0 3-3.200C20.700 6.800 16.800 3 12 3M7.500 12h.01M9.500 7.800h.01M14.500 7.800h.01',donnees:'M12 3l7.500 3v5.500c0 4.700-3.100 8-7.500 9.500-4.400-1.500-7.500-4.800-7.500-9.500V6zM9 12l2.200 2.200L15.500 10',
 div:'M12 3v18M16.500 7.500C15.600 6 14 5.500 12 5.500c-2.500 0-4.300 1.200-4.300 3.200 0 4.300 9 2.300 9 6.700 0 2-1.900 3.200-4.700 3.200-2.300 0-4-.8-4.900-2.400',bilan:'M4 20V4M4 20h16M8 16v-4M12.500 16V8M17 16v-6',radar:'M12 12l5.500-5.500M12 21a9 9 0 1 1 9-9M12 16.500A4.500 4.500 0 1 1 16.500 12',journal:'M7 4h11a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M9 9h6M9 13h6'};
const ico=k=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICO[k]}"/></svg>`;
const GLYPHE={'‹':'back','☰':'menu','↻':'maj','＋':'plus','✕':'x','×':'x'};
function habille(el){
  const mid=$('#tabs .mid');if(mid&&!mid.querySelector('svg'))mid.innerHTML=ico('bolt');
  el.querySelectorAll('.ib').forEach(b=>{const k=GLYPHE[b.textContent.trim()];if(k)b.innerHTML=ico(k)});
  el.querySelectorAll('.btn').forEach(b=>{const t=b.firstChild;if(t?.nodeType!==3)return;const m=t.nodeValue.match(/^\s*(⚡|＋|\+)\s*/);if(m){t.nodeValue=t.nodeValue.slice(m[0].length);b.insertAdjacentHTML('afterbegin',ico(m[1]==='⚡'?'bolt':'plus'))}});
  el.querySelectorAll('.ic').forEach(i=>{if(i.textContent.trim()==='＋'){i.classList.add('pic');i.innerHTML=ico('plus')}const h=i.getAttribute('style')?.match(/background:(#[0-9a-f]{6})/i);if(h)i.style.color=onAcc(h[1])});
  el.querySelectorAll('.list>p.mute').forEach(p=>{p.className='vide';p.removeAttribute('style')});
  requestAnimationFrame(()=>el.querySelectorAll('.seg,.chipsr').forEach(g=>{const o=g.querySelector('.on');if(o&&g.scrollWidth>g.clientWidth)g.scrollLeft=Math.max(0,o.offsetLeft-g.offsetLeft-g.clientWidth/2+o.offsetWidth/2)}))}
const ligne=([g,i,t,s])=>`<div class="li tap" data-go="${g}"><span class="ic pic">${ico(i)}</span><div class="m"><b>${t}</b><small>${s}</small></div><span class="chev">${ico('next')}</span></div>`;
scr.settings={tab:'settings',html:()=>{const n=S.settings.notify,i=window.PATMOBILE?.info()||{},m=S.plan.reduce((s,l)=>s+l.amt,0);
  return `<div class="top rv"><span class="t" style="text-align:left">Réglages</span></div><h1 class="title rv">${lines('Réglages.')}</h1>
  ${compteLigne()}<h3 class="sec rv">Mes placements</h3><div class="list rv">${[['plan','plan','Plan mensuel',m?`${eur(m,0)} par mois`:'à définir'],['assets','actifs','Actifs suivis',`${Object.keys(S.assets).length} actifs`],['divs','div','Dividendes','Calendrier et prévisions'],['fisc','impot','Fiscalité et compteur PEA','Impôt estimé'],['journal','journal','Journal',`${S.tx.length} opération${S.tx.length>1?'s':''}`]].map(ligne).join('')}</div>
  <h3 class="sec rv">Marché et alertes</h3><div class="list rv">${[['analyse','radar','Analyse des cryptos','Quoi faire, crypto par crypto'],['bourse','actifs','Analyse des actions et ETF','Quoi faire dans ton PEA'],['bilan','bilan',"Bilan de l'indicateur",'A-t-il eu raison ?'],['notif','cloche','Notifications',n.ntfy_topic?`activées · indicateur à ${n.min}/8`:'à configurer']].map(ligne).join('')}</div>
  <h3 class="sec rv">Application</h3><div class="list rv">${[['look','look','Apparence','Couleur, 3D et style'],['net','donnees','Données et sauvegarde',`${i.tx||0} opérations sur ce téléphone`]].map(ligne).join('')}</div>
  <p class="hint rv" style="margin-top:20px">Cours : Yahoo Finance, CoinGecko et Crypto.com.</p>`}};
/* le catalogue affichait des prix figés : on met les cours publiés, ou rien */
CATALOG.forEach(c=>{c[3]=0});window.PATMOBILE?.cours?.().then(p=>CATALOG.forEach(c=>{c[3]=p[c[0]]?.price||0})).catch(()=>{});
