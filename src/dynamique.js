
/* ---------- scène 3D : lie chaque écran aux données (portefeuille, marché, crypto ouverte) ---------- */
const m3d=()=>{try{return localStorage.getItem('patrimoine-3d')||'oui'}catch{return 'oui'}};
let der3d=null;
function scene3D(el,name,params){try{habille(el)}catch(e){console.warn(e)}der3d=[el,name,params];const mt=$('#minitot');mt.classList.toggle('on',name==='home'&&el.scrollTop>230);mt.innerHTML=`<span class="num">${eur(C.total)}</span><small class="num ${cls(C.day)}">${se(C.day)}</small>`;const p=window.P3D,app=$('#app');app.classList.toggle('sur-home',name==='home');if(!p)return;
  const tot=C.rows.reduce((s,r)=>s+r.value,0)||1,accent=ACCS[acc]?.[1]||'#8b5cf6',rows=C.rows.slice(0,6).map(r=>({s:r.a.s,c:/^#(8a8a90|3a3a40)$/i.test(r.a.col)?'#c9c9d6':r.a.col,w:r.value/tot,chg:r.a.chg||0}));
  const orb=name==='home'?el.querySelector('.orb'):null,pos=()=>{const dn=el.querySelector('.done svg');if(dn){const a=dn.getBoundingClientRect(),b=$('#view').getBoundingClientRect();return a.top-b.top+a.height/2}const o=el.querySelector('.orb');return o?o.offsetTop+o.offsetHeight/2-15:180};
  const seul=name==='asset'?S.assets[params?.id]?.s:name==='signal'?S.assets[params?.k]?.s:name==='coin'?params?.id:null;
  const col=name==='coin'?anaCol(params?.id):name==='asset'?S.assets[params?.id]?.col||accent:accent,gris=/^#(8a8a90|3a3a40|555)$/i.test(col);
  const ok=ANA?ANA.cryptos.filter(x=>x.etat==='repli'||x.etat==='reprise').length/ANA.cryptos.length:0;
  app.classList.toggle('sans3d',m3d()==='non'||(name==='home'&&!orb));
  p.figer(m3d()==='fige');p.ecran(name,{rows,accent,couleur:gris?accent:col,seul,ouvert:ok,taille:Math.max(.85,Math.min(1.12,1+(C.gain/(C.inv||1))/2)),y:pos(),mesure:pos},el)}
addEventListener('p3d',()=>{if(der3d&&der3d[0].isConnected)scene3D(...der3d)});
/* le total reste visible quand on descend, et le texte du héros s'efface avec la planète */
document.addEventListener('scroll',e=>{const el=e.target;if(!el.classList?.contains('screen'))return;const h=el.querySelector('.orb .hcore'),s=el.scrollTop;if(!h)return;
  h.style.opacity=Math.max(0,1-s/150);h.style.translate=`0 ${s*.3}px`;$('#minitot').classList.toggle('on',s>230)},true);
document.addEventListener('click',e=>{const b=e.target.closest('[data-m3d]');if(!b)return;try{localStorage.setItem('patrimoine-3d',b.dataset.m3d)}catch{}go('look',null,'swap')});
document.addEventListener('click',e=>{if(e.target.closest('#minitot'))document.querySelector('#view .screen')?.scrollTo({top:0,behavior:'smooth'})});
