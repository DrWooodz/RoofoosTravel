// Roofoos Travel: shared road-trip companion. Plain JS, no build step.
(async()=>{
'use strict';
const qs=new URLSearchParams(location.search);
const IDX=await (await fetch('trips/index.json')).json();
const TRIP_ID=(qs.get('trip')||IDX.default).replace(/[^\w-]/g,'');
const TRIP=await (await fetch(`trips/${TRIP_ID}.json`)).json();
const DATA=TRIP.routes,ALTS=TRIP.alts,POI=TRIP.poi;
const H=3600e3,D=86400e3,TZ={'-8':'PT','-7':'MT','-6':'CT'},WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const S511={CA:['Caltrans QuickMap','https://quickmap.dot.ca.gov/'],NV:['NVroads','https://www.nvroads.com/'],UT:['UDOT Traffic','https://udottraffic.utah.gov/'],WY:['WYDOT 511','https://www.wyoroad.info/'],NE:['Nebraska 511','https://new.511.nebraska.gov/'],IA:['Iowa 511','https://511ia.org/'],SD:['SD511','https://www.sd511.org/'],AZ:['AZ 511','https://www.az511.gov/'],NM:['NMRoads','https://www.nmroads.com/'],TX:['DriveTexas','https://drivetexas.org/'],OK:['OKTraffic','https://oktraffic.org/'],KS:['KanDrive','https://www.kandrive.gov/'],MO:['MoDOT Traveler','https://traveler.modot.org/map/']};
const SZ={3:'City · plenty of lodging',2:'Town · several motels',1:'Small · limited services'};
const K=`roofoos:${TRIP_ID}:state`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hm=s=>{const[a,b]=String(s||'0:0').split(':').map(Number);return a*60+(b||0)};
const dIdx=(t,tz)=>Math.floor((t+tz*H)/D),mOf=(t,tz)=>(((t+tz*H)%D)+D)%D/60e3,at=(d,m,tz)=>d*D+m*60e3-tz*H,L=(t,tz)=>new Date(t+tz*H);
const fT=(t,tz)=>{const d=L(t,tz);let h=d.getUTCHours();const ap=h<12?'am':'pm';h=h%12||12;return `${h}:${String(d.getUTCMinutes()).padStart(2,'0')} ${ap} ${TZ[tz]}`};
const fD=(t,tz)=>{const d=L(t,tz);return `${WD[d.getUTCDay()]} ${MO[d.getUTCMonth()]} ${d.getUTCDate()}`};
const fDur=m=>{m=Math.max(0,Math.round(m));return m<60?`${m} min`:`${Math.floor(m/60)}h ${String(m%60).padStart(2,'0')}m`};
const num=n=>Math.round(n).toLocaleString('en-US');
const zeroMiles=()=>Object.fromEntries(Object.keys(DATA).map(k=>[k,0]));
function fresh(){return{v:4,at:0,route:TRIP.default,mile:zeroMiles(),posAt:0,drv:false,gps:null,hrs:8,speed:65,dayH:8,show:{reach:true,alts:true,poi:true,roads:false,trail:true},alt:-1}}
function fix(o){o=o||{};const v=o.v||0;o=Object.assign(fresh(),o);o.show=Object.assign(fresh().show,o.show||{});o.mile=Object.assign(zeroMiles(),o.mile||{});
  if(v<3){for(const k in SC)o.mile[k]=(o.mile[k]||0)*SC[k];if(o.speed==60)o.speed=65}
  if(v<4){if(o.plan==='nonstop')o.dayH=0;for(const k of['plan','when','dep','startH','endH','brkEvery','brkMin'])delete o[k];o.v=4}
  if(!DATA[o.route])o.route=TRIP.default;return o}
let S;try{S=fix(JSON.parse(localStorage.getItem(K)))}catch(e){S=fresh()}
const R=()=>DATA[S.route],total=()=>{const c=R().cum;return c[c.length-1]};
// position helpers
function ptAt(m){const r=R(),c=r.cum;let i=1;while(i<c.length-1&&c[i]<m)i++;const a=r.line[i-1],b=r.line[i],t=c[i]-c[i-1]?(m-c[i-1])/(c[i]-c[i-1]):0;return[a[0]+(b[0]-a[0])*Math.max(0,Math.min(1,t)),a[1]+(b[1]-a[1])*Math.max(0,Math.min(1,t))]}
const townBefore=m=>{const ts=R().towns;let b=ts[0];for(const t of ts)if(t[2]<=m+0.5)b=t;return b};
const townNear=m=>R().towns.reduce((b,t)=>Math.abs(t[2]-m)<Math.abs(b[2]-m)?t:b);
// drive math: minutes of driving that fit in a budget incl. breaks, and the reverse
const withBreaks=d=>d,driveFit=b=>b;
const miToMin=mi=>mi/S.speed*60;

const isHigh=(a,b)=>R().hz.filter(h=>h[0]<b&&h[1]>a&&(h[2]==2||h[3]==2));
const spotsIn=(a,b)=>R().spots.filter(s=>s[1]>a&&s[1]<=b);
// choose a stop for a reach of `maxMi` from mile m
function pick(m,maxMi){const ts=R().towns.filter(t=>t[2]>m+5),end=total();if(m+maxMi>=end-3)return ts[ts.length-1];
  const tol=30/60*S.speed,tgt=m+maxMi;let c=ts.filter(t=>t[2]<=tgt+tol&&t[2]>=tgt-1.5*tol&&t[5]>=2);if(c.length)return c.reduce((b,t)=>Math.abs(t[2]-tgt)<Math.abs(b[2]-tgt)?t:b);c=ts.filter(t=>t[2]<=tgt&&t[5]>=2);if(c.length)return c[c.length-1];c=ts.filter(t=>t[2]<=m+maxMi);if(c.length)return c[c.length-1];return ts[0]}
function recs(){
  const m=S.mile[S.route],t0=Date.now(),budget=S.hrs*60,reach=budget*S.speed/60,ts=R().towns,end=total();
  const opt=(t,k,why)=>{const mi=t[2]-m,tot=miToMin(mi);return{t,k,why,mi,tot,arr:t0+tot*60e3,over:tot-budget}};
  const out=[];const best=pick(m,reach);if(!best)return{out,reach,t0};
  const fin=best[2]>=end-1;out.push(opt(best,fin?'Destination':'Best match',fin?`${R().towns[R().towns.length-1][0]} is within today's hours.`:best[5]>=2?'Town with lodging closest to today\'s hours.':'Only small towns in range; book ahead.'));
  if(!fin){
    const late=spotsIn(m,best[2]).filter(s=>isHigh(s[1]-1,s[1]+1).length&&miToMin(s[1]-m)>budget-90);
    if(late.length){const s=late[0],ok=ts.filter(t=>t[2]>m+5&&t[2]<s[1]-3&&t[5]>=2);if(ok.length){const o=ok[ok.length-1];if(o!==best)out.push(opt(o,`Before ${s[0]}`,`Take ${s[0]}${s[4]?` (${num(s[4])} ft)`:''} at the start of a day, not the end.`))}}
    const nx=ts.find(t=>t[2]>best[2]&&t[5]>=2);if(nx){const o=opt(nx,'A bit further','');if(o.over<=60){o.why=`About ${fDur(o.over)} more${nx[5]==3?', bigger city':''}.`;out.push(o)}}
    if(best[5]<3){const big=ts.filter(t=>t[2]>m+5&&t[2]<best[2]&&t[5]==3).pop();if(big&&miToMin(best[2]-big[2])<=75&&!out.some(x=>x.t===big))out.push(opt(big,'Bigger city, earlier','Most lodging and services if weather turns.'))}}
  return{out,reach,t0};
}
// a whole plan from the van at h driving hours per day (0 = non-stop)
function plan(h){const end=total(),m0=S.mile[S.route],days=[];let m=m0,g=0;
  if(!h){return{days:[{from:townBefore(m0),to:R().towns[R().towns.length-1],mi:end-m0,tot:miToMin(end-m0),hz:spotsIn(m0,end)}],ns:true}}
  while(m<end-1&&g++<40){const s=pick(m,h*S.speed);if(!s||s[2]<=m+1)break;days.push({from:townBefore(m),to:s,mi:s[2]-m,tot:miToMin(s[2]-m),hz:spotsIn(m,s[2])});m=s[2]}
  return{days}}
// ---------- map ----------
const svg=document.getElementById('map'),NS='http://www.w3.org/2000/svg',KX=Math.cos(40*Math.PI/180);
const P=([lo,la])=>[(lo+105)*KX,-la];
let vb=null,states=null,G={},FOLLOW=true;
function keepVan(){if(!FOLLOW||!vb||mode)return;const[x,y]=P(ptAt(S.mile[S.route]));if(x<vb.x+vb.w*.2||x>vb.x+vb.w*.8||y<vb.y+vb.h*.2||y>vb.y+vb.h*.8){vb.x=x-vb.w*.35;vb.y=y-vb.h/2;apply()}}
function el(tag,attrs,parent){const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);parent&&parent.appendChild(e);return e}
const pathOf=pts=>'M'+pts.map(p=>P(p).map(v=>v.toFixed(3)).join(',')).join('L');
function fit(m0,m1){const r=R();let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;r.line.forEach((p,i)=>{if(r.cum[i]<m0||r.cum[i]>m1)return;const[x,y]=P(p);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)});
  const W=svg.clientWidth||600,Hh=svg.clientHeight||400,pw=(x1-x0)*1.15+.6,ph=(y1-y0)*1.25+.8,ar=W/Hh;let w=Math.max(pw,ph*ar),h=w/ar;vb={x:(x0+x1)/2-w/2,y:(y0+y1)/2-h/2+h*.04,w,h};apply()}
function apply(){svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);drawOverlay()}
function base(){svg.innerHTML='';G.st=el('g',{},svg);G.rd=el('g',{},svg);G.reach=el('g',{},svg);G.alt=el('g',{},svg);G.wx=el('g',{},svg);G.rt=el('g',{},svg);G.tr=el('g',{},svg);G.ov=el('g',{},svg);drawRoads();drawReach();drawAlts();drawTrail();drawWxMap();
  if(states)for(const s of states)el('path',{d:s.r.map(r=>pathOf(r)+'Z').join(''),fill:'var(--land)',stroke:'var(--mute)','stroke-opacity':.45,'stroke-width':1,'vector-effect':'non-scaling-stroke'},G.st);
  for(const k in DATA){if(k===S.route)continue;el('path',{d:pathOf(DATA[k].line),fill:'none',stroke:'var(--mute)','stroke-opacity':.5,'stroke-width':2.5,'stroke-dasharray':'5 5','vector-effect':'non-scaling-stroke'},G.rt)}
  const r=R();el('path',{d:pathOf(r.line),fill:'none',stroke:'#fff','stroke-width':8,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke','stroke-opacity':.8},G.rt);
  el('path',{d:pathOf(r.line),fill:'none',stroke:'#1b4f9c','stroke-width':4.5,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'},G.rt);
  for(const h of r.hz)if(h[2]==2||h[3]==2){const pts=r.line.filter((p,i)=>r.cum[i]>=h[0]&&r.cum[i]<=h[1]);el('path',{d:pathOf([ptAt(h[0]),...pts,ptAt(h[1])]),fill:'none',stroke:'#e0334c','stroke-width':4.5,'stroke-opacity':.85,'vector-effect':'non-scaling-stroke'},G.rt)}
}

// ---------- road network, reach, alternates ----------
let RD=null,LBL=null,GN=null,REACH=null,rkey='',rq=0;
const hv=(x1,y1,x2,y2)=>{const p=Math.PI/180,h=Math.sin((y2-y1)*p/2)**2+Math.cos(y1*p)*Math.cos(y2*p)*Math.sin((x2-x1)*p/2)**2;return 7917.6*Math.asin(Math.sqrt(h))};
function buildGraph(){const n=RD.n,e=RD.e,N=n.length/2,xs=new Float64Array(N),ys=new Float64Array(N),adj=Array.from({length:N},()=>[]),segs=[];for(let i=0;i<N;i++){xs[i]=n[2*i];ys[i]=n[2*i+1]}
  for(let j=0;j<e.length;j+=3){const a=e[j],b=e[j+1],x=e[j+2],mi=hv(xs[a],ys[a],xs[b],ys[b])*.95;adj[a].push(b,mi,x);adj[b].push(a,mi,x);segs.push(a,b)}
  GN={xs,ys,adj,segs};GN.poi=POI.map(q=>nearNode(q[2],q[1]))}
function nearNode(lon,lat){const{xs,ys}=GN;let s=0,bd=1e18;for(let i=0;i<xs.length;i++){const d=((xs[i]-lon)*KX)**2+(ys[i]-lat)**2;if(d<bd){bd=d;s=i}}return s}
function dijkstra(src,maxMin){const{adj}=GN,n=adj.length,dist=new Float64Array(n).fill(Infinity),hk=[],hv2=[];dist[src]=0;
  const push=(k,v)=>{hk.push(k);hv2.push(v);let i=hk.length-1;while(i){const p=(i-1)>>1;if(hk[p]<=hk[i])break;[hk[p],hk[i]]=[hk[i],hk[p]];[hv2[p],hv2[i]]=[hv2[i],hv2[p]];i=p}};
  const pop=()=>{const k=hk[0],v=hv2[0],lk=hk.pop(),lv=hv2.pop();if(hk.length){hk[0]=lk;hv2[0]=lv;let i=0;for(;;){let l=2*i+1,r=l+1,m=i;if(l<hk.length&&hk[l]<hk[m])m=l;if(r<hk.length&&hk[r]<hk[m])m=r;if(m===i)break;[hk[m],hk[i]]=[hk[i],hk[m]];[hv2[m],hv2[i]]=[hv2[i],hv2[m]];i=m}}return[k,v]};
  push(0,src);while(hk.length){const[d,u]=pop();if(d>dist[u])continue;if(d>maxMin)break;const a=adj[u];for(let j=0;j<a.length;j+=3){const v=a[j],nd=d+a[j+1]/(S.speed*(a[j+2]?1:.82))*60;if(nd<dist[v]){dist[v]=nd;push(nd,v)}}}
  return dist}
function bands(){const N=Math.min(10,Math.max(1,Math.ceil(S.hrs)));return Array.from({length:N},(_,k)=>driveFit((k+1)*60))}
function computeReach(){if(!GN)return false;const m=S.mile[S.route],key=[S.route,Math.round(m),S.hrs,S.speed,S.brkEvery,S.brkMin].join('|');if(key===rkey)return false;rkey=key;
  const p=ptAt(m),B=bands(),src=nearNode(p[0],p[1]);REACH={B,dist:dijkstra(src,B[B.length-1]*1.6)};return true}
function scheduleReach(){if(rq)return;rq=requestAnimationFrame(()=>{rq=0;if(computeReach()){drawReach();drawOverlay();renderExtra()}})}
const bc=(k,N)=>{const t=N>1?k/(N-1):0,a=[91,33,182],b=[217,70,239];return`rgb(${a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')})`};
function hull(P0){const p=P0.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lo=[],up=[];for(const q of p){while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],q)<=0)lo.pop();lo.push(q)}for(let i=p.length-1;i>=0;i--){const q=p[i];while(up.length>1&&cr(up[up.length-2],up[up.length-1],q)<=0)up.pop();up.push(q)}return lo.slice(0,-1).concat(up.slice(0,-1))}
function drawReach(){const g=G.reach;if(!g)return;g.innerHTML='';if(!S.show.reach||!REACH||!GN)return;const{dist,B}=REACH,{xs,ys,segs}=GN,N=B.length;
  for(let k=N-1;k>=0;k--){const pts=[];for(let i=0;i<xs.length;i++)if(dist[i]<=B[k])pts.push(P([xs[i],ys[i]]));if(pts.length<3)continue;const hl=hull(pts);
    el('path',{d:'M'+hl.map(q=>q[0].toFixed(3)+','+q[1].toFixed(3)).join('L')+'Z',fill:bc(k,N),'fill-opacity':.09,stroke:bc(k,N),'stroke-opacity':.6,'stroke-width':1.5,'stroke-dasharray':'5 4','vector-effect':'non-scaling-stroke'},g)}
  const ds=Array.from({length:N},()=>[]);for(let j=0;j<segs.length;j+=2){const a=segs[j],b=segs[j+1],t=Math.max(dist[a],dist[b]);if(!(t<=B[N-1]))continue;let k=0;while(B[k]<t)k++;const pa=P([xs[a],ys[a]]),pb=P([xs[b],ys[b]]);ds[k].push(`M${pa[0].toFixed(3)},${pa[1].toFixed(3)}L${pb[0].toFixed(3)},${pb[1].toFixed(3)}`)}
  for(let k=N-1;k>=0;k--)if(ds[k].length){const d=ds[k].join('');el('path',{d,stroke:bc(k,N),'stroke-width':10,'stroke-opacity':.22,'stroke-linecap':'round',fill:'none','vector-effect':'non-scaling-stroke'},g);el('path',{d,stroke:bc(k,N),'stroke-width':2,fill:'none','vector-effect':'non-scaling-stroke'},g)}}
function drawRoads(){const g=G.rd;if(!g)return;g.innerHTML='';if(!S.show.roads||!GN)return;const{xs,ys,segs}=GN;let d='';for(let j=0;j<segs.length;j+=2){const a=P([xs[segs[j]],ys[segs[j]]]),b=P([xs[segs[j+1]],ys[segs[j+1]]]);d+=`M${a[0].toFixed(3)},${a[1].toFixed(3)}L${b[0].toFixed(3)},${b[1].toFixed(3)}`}el('path',{d,fill:'none',stroke:'var(--mute)','stroke-opacity':.55,'stroke-width':1.2,'vector-effect':'non-scaling-stroke'},g)}
const altsHere=()=>ALTS.map((a,i)=>({...a,i})).filter(a=>a.r===S.route);
const altTag=a=>a.n.split(' ')[0];
function drawAlts(){const g=G.alt;if(!g)return;g.innerHTML='';if(!S.show.alts)return;for(const a of altsHere()){const on=a.i===S.alt;
  if(on)el('path',{d:pathOf(a.line),fill:'none',stroke:'#fff','stroke-width':8,'stroke-opacity':.8,'vector-effect':'non-scaling-stroke'},g);
  el('path',{d:pathOf(a.line),fill:'none',stroke:'#b45309','stroke-width':on?5:3.2,'stroke-dasharray':on?'':'7 5','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'},g)}}
const hwyLbl=r=>r[1]==='I'?'I‑'+r[0]:'US '+r[0];
function renderExtra(){const m=S.mile[S.route];
  // places within reach
  const nr=$('near');if(!S.show.poi||!REACH||!GN){nr.innerHTML='';}else{const B=REACH.B,N=B.length,lim=B[N-1];
    const list=POI.map((q,i)=>({q,dm:REACH.dist[GN.poi[i]]})).filter(x=>x.dm<=lim*1.25&&isFinite(x.dm)).sort((a,b)=>a.dm-b.dm);
    nr.innerHTML=`<h2>Places within reach</h2>${list.length?`<ul>${list.map(x=>{const t=withBreaks(x.dm),k=B.findIndex(b=>b>=x.dm),col=k<0?'var(--mute)':bc(k,N);return`<li><span><span class="hr" style="background:${col}">${k<0?'>'+N:(k+1)}h</span><b>${esc(x.q[0])}</b></span><span class="mute" style="font-size:14px">${esc(x.q[3])}</span><span style="font-size:14px">${fDur(t)} away · round trip ~${fDur(2*t)}</span><a style="font-size:14px" href="https://www.google.com/maps/dir/?api=1&destination=${x.q[1]},${x.q[2]}" target="_blank" rel="noopener">Directions</a></li>`}).join('')}</ul>`:`<p class="mute">Nothing on the list within ${N} hour${N>1?'s':''} of the van. Try more hours or move the pin.</p>`}`}
  // alternates ahead
  const al=$('alts');if(!S.show.alts){al.innerHTML='';return}const as=altsHere().filter(a=>a.m1>m+2).sort((a,b)=>Math.abs(a.m0-m)-Math.abs(b.m0-m));
  al.innerHTML=`<h2>Alternate routes ahead</h2>${as.length?`<ul>${as.map(a=>{const f=townNear(a.m0),t=townNear(a.m1),dmi=a.mi-a.main,dt=a.mi/(S.speed*a.sf)*60-a.main/S.speed*60,ahead=a.m0-m;
    const lv=(x,l)=>a.risk[x]?`<span class="b ${a.risk[x]==2?'h':'m'}">${a.risk[x]==2?'High':'Mod.'} ${l}</span>`:'';
    return`<li class="alt ${a.i===S.alt?'on':''}"><b>${esc(a.n)}</b><span style="font-size:14px">${esc(f[0])} → ${esc(t[0])} · ${ahead>0?`branches off in ${num(ahead)} mi`:'you are past the turn-off'}</span>
    <span style="font-size:14px">${num(a.mi)} mi vs ${num(a.main)} on the main route · <span class="dl ${dt<0?'g':'r'}">${Math.abs(dmi)<15&&Math.abs(dt)<20?'about the same':`${dmi<0?'':'+'}${num(dmi)} mi, ${dt<0?'saves':'adds'} ~${fDur(Math.abs(dt))}`}</span></span>
    <div class="bd">${lv(0,'grade')}${lv(1,'wind')}${lv(2,'snow')}</div><span class="mute" style="font-size:14px">${esc(a.note)}</span><button data-alt="${a.i}">${a.i===S.alt?'Hide highlight':'Show on map'}</button></li>`}).join('')}</ul>`:'<p class="mute">No alternates left ahead on this route.</p>'}`}
let REC=null;
function drawOverlay(){if(!G.ov||!vb)return;const W=svg.clientWidth||600,u=vb.w/W,o=G.ov;o.innerHTML='';const r=R(),m=S.mile[S.route];
  const recT=new Set((REC?REC.out:[]).map(x=>x.t[0]));const best=REC&&REC.out[0]?REC.out[0].t[0]:null;
  const zoom=1/u; // px per unit
  // reach ring
  if(REC&&REC.reach){const p=P(ptAt(Math.min(total(),m+REC.reach)));el('circle',{cx:p[0],cy:p[1],r:9*u,fill:'none',stroke:'var(--ink)','stroke-width':2*u,'stroke-dasharray':`${3*u} ${3*u}`},o)}
  for(const s of r.spots){const p=P([s[3],s[2]]);el('path',{d:`M${p[0]-6*u},${p[1]+5*u}L${p[0]},${p[1]-6*u}L${p[0]+6*u},${p[1]+5*u}Z`,fill:s[5]==='w'?'#f29a3f':'#e0334c',stroke:'#fff','stroke-width':1.2*u},o);
}
  const boxes=[],fits=(x,y,w,h)=>{for(const b of boxes)if(x<b[0]+b[2]&&x+w>b[0]&&y<b[1]+b[3]&&y+h>b[1])return false;return true};
  const lab=(t,p,fs,wt,col,force)=>{const w=t[0].length*fs*.56*u,h=fs*1.1*u;for(const dy of[(fs+8)*u,-(fs*.4+9)*u]){const x=p[0]-w/2,y=p[1]+dy-h*.8;if(force&&dy<0||fits(x,y,w,h)){boxes.push([x,y,w,h]);const tx=el('text',{x:p[0],y:p[1]+dy,'text-anchor':'middle','font-size':fs*u,'font-weight':wt,fill:col,stroke:'var(--bg)','stroke-width':3.5*u,'paint-order':'stroke','stroke-linejoin':'round'},o);tx.textContent=t[0];return}}};
  const vp=P(ptAt(m));boxes.push([vp[0]-16*u,vp[1]-16*u,32*u,32*u]);
  for(const t of r.towns){const p=P([t[4],t[3]]),rec=recT.has(t[0]),isB=t[0]===best;
    el('circle',{cx:p[0],cy:p[1],r:(isB?8:rec?6:t[5]==3?4:3)*u,fill:isB||rec?'#0d6b45':'var(--panel)',stroke:isB||rec?'#fff':'var(--ink)','stroke-width':(rec?2:1.2)*u},o)}
  const order=r.towns.filter(t=>recT.has(t[0])).sort((a,b)=>(b[0]===best)-(a[0]===best)).concat(r.towns.filter(t=>!recT.has(t[0])&&(t[5]==3||zoom>55&&t[5]==2||zoom>110)).sort((a,b)=>b[5]-a[5]));
  for(const t of order){const rec=recT.has(t[0]),isB=t[0]===best;lab(t,P([t[4],t[3]]),isB?14:rec?13:12,rec?800:600,rec?'#0d6b45':'var(--ink)',isB)}
  if(S.show.alts)for(const a of altsHere()){const p=P(a.line[Math.floor(a.line.length/2)]);const tag='Alt '+altTag(a),fs=12,w=tag.length*fs*.6*u,h=fs*1.5*u;boxes.push([p[0]-w/2,p[1]-h/2,w,h]);el('rect',{x:p[0]-w/2,y:p[1]-h/2,width:w,height:h,rx:h/2,fill:'#b45309'},o);const tx=el('text',{x:p[0],y:p[1]+fs*.36*u,'text-anchor':'middle','font-size':fs*u,'font-weight':800,fill:'#fff'},o);tx.textContent=tag}
  if(S.show.reach&&REACH){REACH.B.forEach((b,k)=>{const mm=m+b*S.speed/60;if(mm>=total())return;const p=P(ptAt(mm)),tag=(k+1)+'h',fs=11,w=(tag.length*fs*.62+8)*u,h=fs*1.5*u;el('rect',{x:p[0]-w/2,y:p[1]-h/2,width:w,height:h,rx:h/2,fill:bc(k,REACH.B.length),stroke:'#fff','stroke-width':1.2*u},o);const tx=el('text',{x:p[0],y:p[1]+fs*.36*u,'text-anchor':'middle','font-size':fs*u,'font-weight':800,fill:'#fff'},o);tx.textContent=tag;boxes.push([p[0]-w/2,p[1]-h/2,w,h])})}
  if(S.show.poi)POI.forEach((q,i)=>{const p=P([q[2],q[1]]),dm=REACH&&GN?REACH.dist[GN.poi[i]]:Infinity,B=REACH?REACH.B:[],k=B.findIndex(b=>b>=dm),col=k<0?'var(--ink)':bc(k,B.length);
    el('path',{d:`M${p[0]},${p[1]-7*u}L${p[0]+6*u},${p[1]}L${p[0]},${p[1]+7*u}L${p[0]-6*u},${p[1]}Z`,fill:col,stroke:'#fff','stroke-width':1.3*u},o);if(k>=0||zoom>80)lab([q[0]],p,11,600,k<0?'var(--mute)':col,false)});
  if(S.show.roads&&LBL&&zoom>(W<600?75:45)){const x0=vb.x,x1=vb.x+vb.w,y0=vb.y,y1=vb.y+vb.h;const seen=new Set();for(const r of LBL){const t=hwyLbl(r);const p=P([r[2],r[3]]);if(p[0]<x0||p[0]>x1||p[1]<y0||p[1]>y1)continue;const fs=10,w=(t.length*fs*.6+8)*u,h=fs*1.5*u,pd=(W<600?26:14)*u;if(!fits(p[0]-w/2-pd,p[1]-h/2-pd,w+2*pd,h+2*pd))continue;boxes.push([p[0]-w/2,p[1]-h/2,w,h]);el('rect',{x:p[0]-w/2,y:p[1]-h/2,width:w,height:h,rx:3*u,fill:r[1]==='I'?'#1b4f9c':'var(--panel)',stroke:r[1]==='I'?'#fff':'var(--ink)','stroke-width':1*u},o);const tx=el('text',{x:p[0],y:p[1]+fs*.36*u,'text-anchor':'middle','font-size':fs*u,'font-weight':800,fill:r[1]==='I'?'#fff':'var(--ink)'},o);tx.textContent=t}}
  if(zoom>70)for(const s of r.spots)lab([s[0]+(s[4]?` ${num(s[4])} ft`:'')],P([s[3],s[2]]),11,600,'#e0334c',false);
  if(S.drv&&S.posAt){const em=estMile();if(em-m>3){const e=P(ptAt(em)),ge=el('g',{transform:`translate(${e[0]},${e[1]}) scale(${u})`,opacity:.75},o);el('circle',{r:13,fill:'none',stroke:'#0d2b59','stroke-width':2.5,'stroke-dasharray':'4 3'},ge);el('circle',{r:4,fill:'#0d2b59'},ge);lab(['est. now'],e,11,700,'var(--ink)',false)}}
  if(S.gps&&Date.now()-S.gps.t<6*H){const g=P([S.gps.lon,S.gps.lat]),fresh=Date.now()-S.gps.t<15*60e3,gg=el('g',{transform:`translate(${g[0]},${g[1]}) scale(${u})`},o);el('circle',{r:16,fill:'#2f6cc4','fill-opacity':fresh?.18:.08},gg);el('circle',{r:6.5,fill:fresh?'#2f6cc4':'#8aa3c7',stroke:'#fff','stroke-width':2.5},gg)}
  // van
  const v=P(ptAt(m)),g=el('g',{id:'van',transform:`translate(${v[0]},${v[1]}) scale(${u})`,style:'cursor:grab'},o);
  el('circle',{r:22,fill:'transparent'},g);el('circle',{r:15,fill:'#ffd34d',stroke:'#0d2b59','stroke-width':2.5},g);
  el('path',{d:'M-9,4 L-9,-4 Q-9,-6 -7,-6 L4,-6 Q6,-6 7,-4 L9,0 L9,4 Z',fill:'#0d2b59'},g);el('circle',{cx:-5,cy:5,r:2.3,fill:'#0d2b59',stroke:'#ffd34d','stroke-width':1},g);el('circle',{cx:5,cy:5,r:2.3,fill:'#0d2b59',stroke:'#ffd34d','stroke-width':1},g);
  el('path',{d:'M2,-4.5 L6,-4.5 L7.5,-1 L2,-1 Z',fill:'#ffd34d'},g);
}
function toMap(cx,cy){const b=svg.getBoundingClientRect();return[vb.x+(cx-b.left)/b.width*vb.w,vb.y+(cy-b.top)/b.height*vb.h]}
function snap(x,y){const r=R();let best=[1e18,0];for(let i=1;i<r.line.length;i++){const[ax,ay]=P(r.line[i-1]),[bx,by]=P(r.line[i]),dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy||1e-12,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l2)),qx=ax+dx*t-x,qy=ay+dy*t-y,d=qx*qx+qy*qy;if(d<best[0])best=[d,r.cum[i-1]+(r.cum[i]-r.cum[i-1])*t]}return best[1]}
// pointer: van drag, pan, pinch
const pts=new Map();let mode=null,last=null,pinch=null;
svg.addEventListener('pointerdown',e=>{svg.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);
  if(pts.size===1)mode=e.target.closest('#van')?'van':'pan';else if(pts.size===2){mode='pinch';const[a,b]=[...pts.values()];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1]),vb:{...vb},c:toMap((a[0]+b[0])/2,(a[1]+b[1])/2)}}
  last=[e.clientX,e.clientY];svg.classList.add('drag')});
svg.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,[e.clientX,e.clientY]);
  if(mode==='van'){const[x,y]=toMap(e.clientX,e.clientY);S.mile[S.route]=Math.round(snap(x,y));update(false)}
  else if(mode==='pan'){FOLLOW=false;const b=svg.getBoundingClientRect();vb.x-=(e.clientX-last[0])/b.width*vb.w;vb.y-=(e.clientY-last[1])/b.height*vb.h;last=[e.clientX,e.clientY];apply()}
  else if(mode==='pinch'&&pts.size===2){FOLLOW=false;const[a,b]=[...pts.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),k=pinch.d/d;zoomTo(pinch.vb,k,pinch.c)}});
const up=e=>{pts.delete(e.pointerId);if(mode==='van'&&!pts.size){checkIn(S.mile[S.route],'',null,'drag')}if(!pts.size){mode=null;svg.classList.remove('drag')}else if(pts.size===1){mode='pan';last=[...pts.values()][0]}};
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
function zoomTo(from,k,c){const w=Math.min(60,Math.max(1.2,from.w*k)),kk=w/from.w;vb={x:c[0]-(c[0]-from.x)*kk,y:c[1]-(c[1]-from.y)*kk,w,h:from.h*kk};apply()}
svg.addEventListener('wheel',e=>{e.preventDefault();FOLLOW=false;zoomTo({...vb},Math.exp(e.deltaY*.0015),toMap(e.clientX,e.clientY))},{passive:false});
const ctr=()=>[vb.x+vb.w/2,vb.y+vb.h/2];
document.getElementById('zin').onclick=()=>zoomTo({...vb},.6,ctr());document.getElementById('zout').onclick=()=>zoomTo({...vb},1/.6,ctr());
document.getElementById('zfit').onclick=()=>{FOLLOW=false;fit(0,total())};
document.getElementById('zvan').onclick=()=>{FOLLOW=true;focusVan()};
new ResizeObserver(()=>{if(vb){const W=svg.clientWidth,Hh=svg.clientHeight;if(W&&Hh){const c=ctr();vb.h=vb.w*Hh/W;vb.x=c[0]-vb.w/2;vb.y=c[1]-vb.h/2;apply()}}}).observe(svg);
// ---------- panels ----------
const $=id=>document.getElementById(id);
const PACES=[4,5,6,7,8,9,10,12,0];
const ago=t=>{const m=Math.round((Date.now()-t)/60e3);return m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.floor(m/60)}h ${m%60}m ago`:`${Math.floor(m/1440)} days ago`};
const dayDate=i=>{const tz=townBefore(S.mile[S.route])[6];return fD(Date.now()+i*D,tz)};
function update(full){const r=R(),m=S.mile[S.route],end=total();REC=recs();
  const nt=townNear(m),tb=townBefore(m);
  $('where').innerHTML=`<b>${Math.abs(nt[2]-m)<4?'At '+esc(nt[0]):(m-tb[2]<1?esc(tb[0]):`${num(m-tb[2])} mi past ${esc(tb[0])}`)}</b><br><span class="mute">${num(m)} of ${num(end)} mi · ${num(end-m)} to go</span>${S.gps&&Date.now()-S.gps.t<6*H?`<br><span class="mute">GPS ${ago(S.gps.t)}${S.gps.spd!=null&&Date.now()-S.gps.t<15*60e3?` · ${num(S.gps.spd)} mph`:''}</span>`:''}`;
  $('mile').max=Math.round(end);if(document.activeElement!==$('mile'))$('mile').value=Math.round(m);$('mileLbl').textContent=`mile ${num(m)}`;
  const tsel=$('town');if(full||tsel.options.length!==r.towns.length)tsel.innerHTML=r.towns.map((t,i)=>`<option value="${i}">${esc(t[0])}, ${t[1]}</option>`).join('');
  tsel.value=String(r.towns.indexOf(townNear(m)));
  const em=estMile();
  $('moved').innerHTML=S.posAt?`${S.gps&&S.gps.live&&Date.now()-S.gps.t<10*60e3?'<b>Live GPS on</b> · ':''}Checked in <b>${ago(S.posAt)}</b> · ${fT(S.posAt,tb[6])}${S.drv&&em-m>8?` · <b>est. now near ${esc(townNear(em)[0])}</b>`:S.drv?'':' · stopped'}`:'Tap the town she\'s at, paste a location, or drag the van on the map.';
  for(const b of document.querySelectorAll('[data-drv]'))b.setAttribute('aria-pressed',(b.dataset.drv==='1')===!!S.drv);
  {const ts=r.towns,ix=ts.indexOf(townNear(m)),lo=Math.max(0,ix-1),list=ts.slice(lo,lo+7);$('chips').innerHTML=list.map(t=>`<button data-ci="${ts.indexOf(t)}" class="${t===townNear(m)&&Math.abs(t[2]-m)<4?'cur':''}">${esc(t[0])}${t[2]>m+3?`<small>+${num(t[2]-m)}</small>`:''}</button>`).join('')}
  if(document.activeElement!==$('hrs'))$('hrs').value=S.hrs;if(document.activeElement!==$('speed'))$('speed').value=S.speed;
  $('reachTxt').textContent=`About ${num(REC.reach)} mi of road from here.`;
  for(const b of document.querySelectorAll('[data-route]'))b.setAttribute('aria-pressed',b.dataset.route===S.route);
  $('links').innerHTML=[...new Set(r.towns.map(t=>t[1]))].filter(x=>S511[x]).map(x=>`<a href="${S511[x][1]}" target="_blank" rel="noopener">${x}: ${S511[x][0]}</a>`).join('');
  for(const b of document.querySelectorAll('[data-tg]'))b.setAttribute('aria-pressed',!!S.show[b.dataset.tg]);
  if(end-m<3){$('recs').innerHTML=`<div class="empty"><b>Made it to ${esc(r.towns[r.towns.length-1][0])}.</b></div>`;for(const id of['hz','pace','days'])$(id).innerHTML='';$('left').textContent='Arrived';$('leftSub').textContent='';scheduleReach();renderExtra();drawOverlay();return}
  // today
  $('recs').innerHTML=REC.out.map((o,i)=>{const t=o.t,q=encodeURIComponent(`${t[0]}, ${t[1]}`);return `<div class="rec ${i?'oth':'best'}"><div class="k">${esc(o.k)}</div><h3>${esc(t[0])}, ${t[1]}</h3>
    <div class="t"><b>${num(o.mi)} mi · ${fDur(o.tot)}</b> · ~${fT(o.arr,t[6])} if leaving now</div><div class="why">${esc(SZ[t[5]])}. ${esc(o.why)}</div><div class="fc" data-fc="${t[3]},${t[4]},${o.arr}">${fcText(t[3],t[4],o.arr)||'Forecast at arrival…'}</div>
    <div class="lk"><a href="https://www.google.com/maps/search/hotels+near+${q}" target="_blank" rel="noopener">Hotels</a><a href="https://www.google.com/maps/search/rv+parks+near+${q}" target="_blank" rel="noopener">RV parks</a><a href="https://forecast.weather.gov/MapClick.php?lat=${t[3]}&lon=${t[4]}" target="_blank" rel="noopener">Forecast</a></div>
    ${i?`<button data-pick="${esc(t[0])}">Make this today's stop</button>`:''}</div>`}).join('');
  const best=REC.out[0];const hzs=r.hz.filter(h=>h[0]<best.t[2]&&h[1]>m),sp=spotsIn(m,best.t[2]);
  const sts=[...new Set(r.towns.filter(t=>t[2]>=tb[2]&&t[2]<=best.t[2]).map(t=>t[1]))].filter(x=>S511[x]);
  $('hz').innerHTML=`<h2 style="margin-top:6px">On the way to ${esc(best.t[0])}</h2>${sp.length?`<p style="margin:0 0 8px">Crosses: <b>${sp.map(s=>esc(s[0])+(s[4]?` (${num(s[4])} ft)`:'')).join(', ')}</b></p>`:''}<ul>${hzs.filter(h=>h[2]==2||h[3]==2||h[4]==2).map(h=>`<li class="${h[2]==2||h[3]==2?'h':''}"><b>${['','Moderate grade · ','Steep grade · '][h[2]]}${['Low wind','Some wind','High wind'][h[3]]} · ${['low','some','high'][h[4]]} snow risk</b>${esc(h[5])}</li>`).join('')}</ul>${(()=>{const lo=hzs.filter(h=>!(h[2]==2||h[3]==2||h[4]==2));return lo.length?`<details style="margin-top:8px;font-size:15px"><summary>${lo.length} easier stretch${lo.length>1?'es':''}</summary><ul style="margin-top:8px">${lo.map(h=>`<li>${esc(h[5])}</li>`).join('')}</ul></details>`:''})()}
    <p style="margin:10px 0 0;font-size:15px">Check before going: ${sts.map(x=>`<a href="${S511[x][1]}" target="_blank" rel="noopener">${S511[x][0]}</a>`).join(' · ')}</p>`;
  wxCards();wxAlerts();
  // rest of trip: pace comparison
  const left=end-m;$('left').textContent=`${num(left)} mi · ${fDur(miToMin(left))} of driving`;
  $('leftSub').textContent=`From the van at ${S.speed} mph. Each pace stops at the town with lodging nearest that many hours of driving. Tap a pace to see its days.`;
  $('pace').innerHTML=PACES.map(h=>{const p=plan(h),n=p.days.length,last=p.days[n-1];const arr=h?`Arrive ${dayDate(n-1)}`:`~${fT(Date.now()+miToMin(left)*60e3,last.to[6])} ${fD(Date.now()+miToMin(left)*60e3,last.to[6]).slice(0,3)}`;
    return`<button class="pr" data-pace="${h}" aria-pressed="${S.dayH===h}"><span class="h">${h?h+' h/day':'Non-stop'}</span><span class="n">${h?n+' day'+(n>1?'s':''):fDur(miToMin(left))}</span><span class="bar">${p.days.map(d=>`<i style="flex:${d.mi}"></i>`).join('')}</span><span class="a">${arr}</span></button>`}).join('');
  const P0=plan(S.dayH);
  $('days').innerHTML=P0.ns?(()=>{const big=r.towns.filter(t=>t[2]>m+20&&t[5]==3);return big.map(t=>`<div class="dy"><span class="d">+${fDur(miToMin(t[2]-m))}</span><span><b>${esc(t[0])}, ${t[1]}</b><br><span class="mute" style="font-size:14px">${num(t[2]-m)} mi from the van</span></span><span class="r">~${fT(Date.now()+miToMin(t[2]-m)*60e3,t[6])}</span></div>`).join('')})():
    P0.days.map((d,i)=>`<div class="dy"><span class="d">Day ${i+1}<br><span class="mute" style="font-weight:400;font-size:14px">${dayDate(i)}</span></span><span><b>${esc(d.to[0])}, ${d.to[1]}</b><br><span class="mute" style="font-size:14px">${num(d.mi)} mi${d.hz.length?' · '+d.hz.map(x=>esc(x[0])).join(', '):''}</span><span class="fcd" data-fd="${d.to[3]},${d.to[4]},${i}">${fdText(d.to[3],d.to[4],i)}</span></span><span class="r"><b>${fDur(d.tot)}</b></span></div>`).join('');
  wxDays();
  scheduleReach();renderExtra();keepVan();drawOverlay();
}
function header(){$('title').textContent=TRIP.title;document.title=`${TRIP.title} · Roofoos Travel`;$('tagline').textContent=`${TRIP.vehicle} · ${TRIP.tagline}`;$('routeSeg').innerHTML=Object.entries(DATA).map(([k,r])=>`<button data-route="${k}">${esc(r.short)}</button>`).join('');$('tipsH').textContent=`${TRIP.vehicle.replace(/^\d{4}\s+/,'')} notes`;$('tips').innerHTML=(TRIP.tips||[]).map(t=>`<p><b>${esc(t[0])}</b> ${esc(t[1])}</p>`).join('')}
function setRoute(k){const old=S.route;if(k===old)return;const t=townNear(S.mile[old]);S.route=k;S.alt=-1;const same=DATA[k].towns.find(x=>x[0]===t[0]);if(same&&!S.mile[k])S.mile[k]=same[2];rkey='';base();fit(0,total());update(true);save()}
const moved=()=>{S.posAt=Date.now()};
const estMile=()=>{const m=S.mile[S.route];if(!S.drv||!S.posAt)return m;return Math.min(total(),m+Math.min(S.hrs,(Date.now()-S.posAt)/H)*S.speed)};
function checkIn(mile,msg,ll,src){S.mile[S.route]=Math.max(0,Math.min(total(),mile));moved();const p=ll||ptAt(S.mile[S.route]);sendPos({t:Date.now(),lon:p[0],lat:p[1],mile:S.mile[S.route],src:src||'manual'});save();update();focusVan();$('geoMsg').textContent=msg||''}
function parseLoc(t){t=String(t||'');let m=t.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/)||t.match(/[?&](?:q|ll|query|destination|sll)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i)||t.match(/(-?\d{1,2}\.\d{2,})\s*[, ]\s*(-?\d{1,3}\.\d{2,})/);
  if(m){let la=+m[1],lo=+m[2];if(lo>0&&lo<130)lo=-lo;if(la>24&&la<50&&lo<-66&&lo>-125)return[lo,la]}
  m=t.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*([\d.]+)?["″]?\s*N[\s,]+(\d{2,3})°\s*(\d{1,2})['′]\s*([\d.]+)?["″]?\s*W/i);
  if(m)return[-(+m[4]+m[5]/60+(+m[6]||0)/3600),+m[1]+m[2]/60+(+m[3]||0)/3600];return null}
$('geo').addEventListener('submit',e=>{e.preventDefault();const v=$('geoIn').value.trim(),q=parseLoc(v);
  if(!q){const t=R().towns.find(x=>v&&x[0].toLowerCase().startsWith(v.toLowerCase()));if(t){checkIn(t[2],`Set to ${t[0]}.`);$('geoIn').value='';return}$('geoMsg').textContent='Couldn\'t read that. Paste coordinates like 35.19, -111.65, a Google or Apple Maps link that contains them, or a town name.';return}
  const[x,y]=P(q),mi=snap(x,y),off=hv(q[0],q[1],...ptAt(mi));checkIn(mi,off>15?`That spot is ${num(off)} mi off the route; the van is set to the nearest point on it.`:`Set from coordinates${off>2?`, ${num(off)} mi off the route`:''}.`,q,'paste');$('geoIn').value=''});
document.body.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.route)setRoute(b.dataset.route);
  else if(b.dataset.tg){const k=b.dataset.tg;S.show[k]=!S.show[k];save();if(k==='roads')drawRoads();if(k==='reach')drawReach();if(k==='alts')drawAlts();if(k==='trail')drawTrail();update()}
  else if(b.dataset.alt!=null){const i=+b.dataset.alt;S.alt=S.alt===i?-1:i;drawAlts();if(S.alt>=0){const a=ALTS[i];let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const q of a.line){const[x,y]=P(q);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}const W=svg.clientWidth,Hh=svg.clientHeight,ar=W/Hh;let w=Math.max((x1-x0)*1.3+.5,((y1-y0)*1.3+.5)*ar);vb={x:(x0+x1)/2-w/2,y:(y0+y1)/2-w/ar/2,w,h:w/ar};apply();$('box').scrollIntoView({behavior:'smooth',block:'start'})}save();update()}
  else if(b.dataset.pick){const o=REC.out.find(x=>x.t[0]===b.dataset.pick);if(o){S.hrs=Math.max(.5,Math.ceil(o.tot/6+.01)/10);save();update()}}
  else if(b.dataset.ci!=null){const t=R().towns[+b.dataset.ci];checkIn(t[2],'',[t[4],t[3]],'town');$('gpsMsg').textContent=`Checked in at ${t[0]}.`}
  else if(b.dataset.drv!=null){S.drv=b.dataset.drv==='1';moved();save();update()}
  else if(b.dataset.pace!=null){S.dayH=+b.dataset.pace;save();update()}
  else if(b.id==='hm'){S.hrs=Math.max(.5,Math.round((S.hrs-.5)*2)/2);save();update()}else if(b.id==='hp'){S.hrs=Math.min(16,Math.round((S.hrs+.5)*2)/2);save();update()}});
$('mile').addEventListener('input',e=>{S.mile[S.route]=+e.target.value;update()});$('mile').addEventListener('change',()=>checkIn(S.mile[S.route],'',null,'mile'));
const focusVan=()=>{const m=S.mile[S.route];fit(Math.max(0,m-40),Math.min(total(),m+(REC&&REC.reach||400)+60))};
$('town').addEventListener('change',e=>{const t=R().towns[+e.target.value];checkIn(t[2],'',[t[4],t[3]],'town')});
$('hrs').addEventListener('change',e=>{const v=+e.target.value;if(v>0){S.hrs=Math.min(16,v);save()}update()});
$('speed').addEventListener('change',e=>{const v=+e.target.value;if(v>=30&&v<=85){S.speed=v;save()}update()});
setInterval(()=>{if(!mode)update()},60e3);
// ---------- sign-in + API ----------
const LS={get:(k,d)=>{try{const v=localStorage.getItem('roofoos:'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set:(k,v)=>{try{localStorage.setItem('roofoos:'+k,JSON.stringify(v))}catch(e){}},del:k=>{try{localStorage.removeItem('roofoos:'+k)}catch(e){}}};
let KEY=LS.get('key','');
{const h=location.hash.match(/key=([^&]+)/);if(h){KEY=decodeURIComponent(h[1]);LS.set('key',KEY);history.replaceState(null,'',location.pathname+location.search)}}
const stat=m=>$('status').textContent=m;
function showLock(err){$('lock').hidden=false;$('lockErr').textContent=err||'';setTimeout(()=>$('lockIn').focus(),50)}
async function api(path,opt={}){
  const url=`api/${path}${path.includes('?')?'&':'?'}trip=${encodeURIComponent(TRIP_ID)}`;
  const r=await fetch(url,{...opt,headers:{authorization:'Bearer '+KEY,'content-type':'application/json'}});
  if(r.status===401){KEY='';LS.del('key');showLock('That passphrase didn\'t work.');throw new Error('auth')}
  if(!r.ok&&r.status!==204){let m='';try{m=(await r.clone().json()).error||''}catch(e){}const er=new Error('http '+r.status);er.detail=m||`HTTP ${r.status}`;throw er}
  return r}
$('lockForm').addEventListener('submit',async e=>{e.preventDefault();KEY=$('lockIn').value.trim();if(!KEY)return;$('lockErr').textContent='Checking…';
  try{await api('ping');LS.set('key',KEY);$('lock').hidden=true;$('lockIn').value='';startSync()}catch(err){if(err.message!=='auth')$('lockErr').textContent=err.detail?`Server problem: ${err.detail}.`:'Can\'t reach the server. Check the connection and try again.'}});
$('signOut').addEventListener('click',()=>{KEY='';LS.del('key');stopGps();showLock()});
$('copyLink').addEventListener('click',async()=>{const u=`${location.origin}${location.pathname}${location.search}#key=${encodeURIComponent(KEY)}`;try{await navigator.clipboard.writeText(u);stat('Sign-in link copied. Anyone with it can see the trip, so send it only to people on it.')}catch(e){stat(u)}});

// ---------- shared state sync (merge patches; poll every 10 s while visible) ----------
let SY=LS.get(TRIP_ID+':sync',{at:0,base:null}),busy=false,again=false,tm=null,online=true;
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function diff(a,b){const p={};for(const k in b){if(k==='at')continue;const x=a?a[k]:undefined,y=b[k];if(same(x,y))continue;if(isObj(x)&&isObj(y)){const q={};for(const j in y)if(!same(x[j],y[j]))q[j]=y[j];p[k]=q}else p[k]=y}return p}
function merge(a,p){const o={...a};for(const k in p)o[k]=isObj(o[k])&&isObj(p[k])?{...o[k],...p[k]}:p[k];return o}
const persist=()=>{try{localStorage.setItem(K,JSON.stringify(S))}catch(e){}LS.set(TRIP_ID+':sync',SY)};
function syncStat(){stat(!KEY?'Signed out.':online?`Live · synced ${fT(Date.now(),townBefore(S.mile[S.route])[6])}. Changes show up on every phone with this trip open.`:'Offline. Changes are saved here and will sync when the connection is back.')}
function save(){S.at=Date.now();persist();clearTimeout(tm);tm=setTimeout(push,400)}
async function push(){if(!KEY)return;if(busy){again=true;return}const p=diff(SY.base,S);if(!Object.keys(p).length)return;busy=true;
  try{const d=await (await api('state',{method:'POST',body:JSON.stringify({patch:p})})).json();SY={at:d.at,base:d.json};online=true}catch(e){online=false}
  finally{busy=false;persist();syncStat();if(again){again=false;push()}}}
let deferred=false;
async function pull(){if(!KEY||busy)return;
  try{const r=await api(`state?since=${SY.at||0}`);online=true;if(r.status===204){syncStat();return}const d=await r.json();
    if(!d.json){SY={at:0,base:{}};push();return}
    const local=diff(SY.base,S);SY={at:d.at,base:d.json};const nx=fix(merge(d.json,local));
    if(!same(nx,S)){if(mode||document.activeElement&&document.activeElement.matches('input')){deferred=true;SY.at=0}else{const old=S.route;S=nx;rkey='';if(S.route!==old){base();focusVan()}else{drawAlts()}update(true)}}
    persist();if(Object.keys(local).length)push()}catch(e){if(e.message!=='auth')online=false}
  syncStat()}
let pollT=null;
function startSync(){clearInterval(pollT);pull();flushQ();pullTrail();pollT=setInterval(()=>{if(document.visibilityState==='visible'){pull();flushQ()}},10e3)}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&KEY){pull();flushQ();pullTrail();if(LIVE)wake()}});
window.addEventListener('online',()=>{if(KEY){pull();flushQ()}});
setInterval(()=>{if(deferred&&!mode){deferred=false;pull()}},2e3);

// ---------- position log + trail ----------
let Q=LS.get(TRIP_ID+':queue',[]),TRAIL=LS.get(TRIP_ID+':trail',[]),qBusy=false;
function sendPos(p){Q.push(p);LS.set(TRIP_ID+':queue',Q.slice(-2000));addTrail([[p.t,p.lat,p.lon,p.mile]]);flushQ()}
async function flushQ(){if(!KEY||qBusy||!Q.length)return;qBusy=true;const b=Q.slice(0,300);
  try{await api('pos',{method:'POST',body:JSON.stringify(b)});Q=Q.slice(b.length);LS.set(TRIP_ID+':queue',Q)}catch(e){}finally{qBusy=false}}
function addTrail(rows){const seen=new Set(TRAIL.map(r=>r[0]));let add=0;for(const r of rows)if(!seen.has(r[0])){TRAIL.push(r);add++}if(add){TRAIL.sort((a,b)=>a[0]-b[0]);if(TRAIL.length>6000)TRAIL=TRAIL.slice(-6000);LS.set(TRIP_ID+':trail',TRAIL);drawTrail()}}
async function pullTrail(){if(!KEY)return;try{const last=TRAIL.length?TRAIL[TRAIL.length-1][0]:0;const rows=await (await api(`trail?since=${Math.max(0,last-6*H)}`)).json();addTrail(rows)}catch(e){}}
setInterval(()=>{if(KEY&&document.visibilityState==='visible')pullTrail()},60e3);
function drawTrail(){const g=G.tr;if(!g)return;g.innerHTML='';if(!S.show.trail||TRAIL.length<2)return;
  el('path',{d:pathOf(TRAIL.map(r=>[r[2],r[1]])),fill:'none',stroke:'#0d2b59','stroke-width':2.5,'stroke-dasharray':'2 4','stroke-linecap':'round','vector-effect':'non-scaling-stroke',opacity:.8},g)}

// ---------- GPS ----------
let LIVE=LS.get('live',false),watchId=null,lock=null,lastSent=null;
const gmsg=m=>$('gpsMsg').textContent=m;
async function wake(){try{if('wakeLock' in navigator&&LIVE&&document.visibilityState==='visible'){lock=await navigator.wakeLock.request('screen')}}catch(e){lock=null}}
function nearestRoute(lon,lat){let best=null;for(const k in DATA){const prev=S.route;S.route=k;const[x,y]=P([lon,lat]),mi=snap(x,y),off=hv(lon,lat,...ptAt(mi));S.route=prev;if(!best||off<best.off)best={k,mi,off}}return best}
function onFix(pos,force){const c=pos.coords,t=pos.timestamp||Date.now(),lat=c.latitude,lon=c.longitude,spd=c.speed!=null&&c.speed>=0?c.speed*2.23694:null;
  const cur=(()=>{const[x,y]=P([lon,lat]),mi=snap(x,y);return{k:S.route,mi,off:hv(lon,lat,...ptAt(mi))}})();
  let use=cur,note='';if(cur.off>20){const nr=nearestRoute(lon,lat);if(nr.k!==S.route&&nr.off<8){use=nr;note=` Switched to ${DATA[nr.k].name}.`}}
  if(use.k!==S.route){S.route=use.k;S.alt=-1;rkey='';base()}
  S.mile[S.route]=Math.max(0,Math.min(total(),use.mi));S.posAt=t;S.gps={t,lat,lon,acc:Math.round(c.accuracy||0),spd:spd==null?null:Math.round(spd),live:LIVE};
  if(spd!=null)S.drv=spd>4;
  const moved=lastSent?hv(lon,lat,lastSent.lon,lastSent.lat):1e9;
  if(force||!lastSent||t-lastSent.t>120e3||moved>1){lastSent={t,lat,lon};sendPos({t,lat,lon,acc:c.accuracy,spd,mile:S.mile[S.route],src:'gps'});save()}else persist();
  gmsg(`${use.off>3?`${num(use.off)} mi from the route; van set to the nearest point.`:'Location updated.'}${note}${c.accuracy>500?' Low accuracy.':''}`);update()}
function gpsErr(e){gmsg(e.code===1?'Location is blocked. On iPhone: Settings › Privacy & Security › Location Services › Safari Websites (or this app) › While Using.':e.code===3?'GPS timed out. Try again with a clear view of the sky.':'Couldn\'t get a location right now.')}
$('gpsNow').addEventListener('click',()=>{if(!navigator.geolocation)return gmsg('This browser has no GPS access.');gmsg('Finding location…');navigator.geolocation.getCurrentPosition(p=>onFix(p,true),gpsErr,{enableHighAccuracy:true,timeout:30e3,maximumAge:15e3})});
function startGps(){if(!navigator.geolocation){gmsg('This browser has no GPS access.');return}LIVE=true;LS.set('live',true);$('gpsLive').setAttribute('aria-pressed','true');
  if(watchId==null)watchId=navigator.geolocation.watchPosition(p=>onFix(p,false),gpsErr,{enableHighAccuracy:true,timeout:60e3,maximumAge:30e3});wake();
  if(S.gps){S.gps={...S.gps,live:true};save()}
  gmsg('Live GPS on. It sends her position every couple of minutes while this app is open; iPhone pauses it when the screen locks or another app is in front.')}
function stopGps(){LIVE=false;LS.set('live',false);$('gpsLive').setAttribute('aria-pressed','false');if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchId=null;try{lock&&lock.release()}catch(e){}lock=null;if(S.gps){S.gps={...S.gps,live:false};save()}}
$('gpsLive').addEventListener('click',()=>{LIVE?(stopGps(),gmsg('Live GPS off.')):startGps()});

// ---------- weather (National Weather Service) ----------
const NWS='https://api.weather.gov',WXC={pt:LS.get('nwspt',{}),hr:{},dy:{},al:{}};
const wfetch=async u=>{const r=await fetch(u,{headers:{accept:'application/geo+json'}});if(!r.ok)throw new Error(r.status);return r.json()};
async function nwsPoint(lat,lon){const k=lat.toFixed(2)+','+lon.toFixed(2),c=WXC.pt[k];if(c&&Date.now()-c.t<14*D)return c;
  const j=await wfetch(`${NWS}/points/${lat.toFixed(4)},${lon.toFixed(4)}`);const v={fc:j.properties.forecast,fh:j.properties.forecastHourly,t:Date.now()};WXC.pt[k]=v;LS.set('nwspt',WXC.pt);return v}
async function periods(url,store){const c=store[url];if(c&&Date.now()-c.t<45*60e3)return c.p;if(c&&c.wait)return c.wait;
  const wait=wfetch(url).then(j=>{store[url]={t:Date.now(),p:j.properties.periods};return j.properties.periods}).catch(e=>{delete store[url];throw e});store[url]={...(c||{}),wait};return wait}
const BAD=/snow|ice|freezing|blizzard|sleet|thunder|fog|wintry/i;
const windMax=w=>Math.max(0,...String(w||'').match(/\d+/g)?.map(Number)||[0]);
const fcKey=(la,lo,x)=>`${(+la).toFixed(2)},${(+lo).toFixed(2)},${x}`;
const FCT={},FDT={};
function fcText(la,lo,t){const v=FCT[fcKey(la,lo,Math.floor(t/H))];return v?v.h:''}
function fdText(la,lo,i){const v=FDT[fcKey(la,lo,i)];return v?v.h:''}
async function hourAt(la,lo,t){const k=fcKey(la,lo,Math.floor(t/H));if(FCT[k])return FCT[k];const pt=await nwsPoint(+la,+lo),ps=await periods(pt.fh,WXC.hr);
  const p=ps.find(p=>Date.parse(p.startTime)<=t&&Date.parse(p.endTime)>t);if(!p)return FCT[k]={h:'Forecast not out yet for arrival time.',bad:false};
  const w=windMax(p.windSpeed),pop=p.probabilityOfPrecipitation&&p.probabilityOfPrecipitation.value,bad=BAD.test(p.shortForecast)||w>=30;
  return FCT[k]={h:`At arrival: ${p.temperature}°${p.temperatureUnit} · ${p.shortForecast} · wind ${p.windSpeed}${pop?` · ${pop}% precip`:''}`,bad}}
async function dayAt(la,lo,i){const k=fcKey(la,lo,i);if(FDT[k])return FDT[k];const pt=await nwsPoint(+la,+lo),ps=await periods(pt.fc,WXC.dy);
  const tz=townBefore(S.mile[S.route])[6],day=dIdx(Date.now(),tz)+i;const p=ps.find(p=>p.isDaytime&&dIdx(Date.parse(p.startTime),tz)===day)||ps.find(p=>dIdx(Date.parse(p.startTime),tz)===day);
  if(!p)return FDT[k]={h:'',bad:false};const bad=BAD.test(p.shortForecast)||windMax(p.windSpeed)>=30;return FDT[k]={h:`${p.name}: ${p.shortForecast}, ${p.temperature}°, wind ${p.windSpeed}`,bad}}
function wxCards(){for(const e of document.querySelectorAll('[data-fc]')){const[la,lo,t]=e.dataset.fc.split(',').map(Number);if(t-Date.now()>6.5*D){e.textContent='';continue}
  hourAt(la,lo,t).then(v=>{if(e.isConnected){e.textContent=v.h;e.classList.toggle('bad',v.bad)}}).catch(()=>{if(e.isConnected)e.textContent=navigator.onLine?'Forecast unavailable right now.':'Forecast needs a connection.'})}}
function wxDays(){for(const e of document.querySelectorAll('[data-fd]')){const[la,lo,i]=e.dataset.fd.split(',').map(Number);if(i>6){e.textContent='';continue}
  dayAt(la,lo,i).then(v=>{if(e.isConnected){e.textContent=v.h;e.classList.toggle('bad',v.bad)}}).catch(()=>{})}}
// alerts along the next stretch of route, sampled every ~45 mi
let ALERTS=[],alAt=0,alMile=-1e9,alBusy=false;const AHEAD=600;
async function wxAlerts(force){const m=S.mile[S.route],key=S.route;if(alBusy||(!force&&Date.now()-alAt<10*60e3&&Math.abs(m-alMile)<30&&ALERTS.key===key))return;alBusy=true;
  const end=Math.min(total(),m+AHEAD),pts=[];for(let x=m;x<=end+1;x+=45)pts.push(Math.min(x,end));
  try{const res=await Promise.all(pts.map(x=>{const[lo,la]=ptAt(x);return wfetch(`${NWS}/alerts/active?point=${la.toFixed(4)},${lo.toFixed(4)}`).then(j=>({x,f:j.features||[]})).catch(()=>({x,f:null}))}));
    const by={};let fails=0;for(const r of res){if(!r.f){fails++;continue}for(const f of r.f){const p=f.properties,id=p.id||f.id;const a=by[id]||(by[id]={id,ev:p.event,sev:p.severity,hl:p.headline,desc:p.description,ins:p.instruction,ends:p.ends||p.expires,area:p.areaDesc,m0:r.x,m1:r.x});a.m0=Math.min(a.m0,r.x);a.m1=Math.max(a.m1,r.x)}}
    if(fails===res.length)throw new Error('offline');
    const rank={Extreme:0,Severe:1,Moderate:2,Minor:3,Unknown:4};ALERTS=Object.values(by).sort((a,b)=>a.m0-b.m0||rank[a.sev]-rank[b.sev]);ALERTS.key=key;ALERTS.ok=true;alAt=Date.now();alMile=m}
  catch(e){ALERTS=[];ALERTS.key=key;ALERTS.ok=false;alAt=Date.now()-8*60e3}
  alBusy=false;renderWx();drawWxMap()}
function renderWx(){const m=S.mile[S.route],end=Math.min(total(),m+AHEAD),tz=townBefore(m)[6];
  if(ALERTS.ok===undefined){$('wx').innerHTML='';return}
  if(!ALERTS.ok){$('wx').innerHTML=`<h2>Weather alerts ahead</h2><div class="ok" style="border-left-color:var(--mute)">Couldn't reach the National Weather Service${navigator.onLine?'':' (offline)'}. Will retry automatically.</div>`;return}
  const head=`<h2>Weather alerts ahead <small>next ${num(end-m)} mi · checked ${fT(alAt,tz)}</small></h2>`;
  if(!ALERTS.length){$('wx').innerHTML=head+`<div class="ok">No active National Weather Service alerts along the route to ${esc(townNear(end)[0])}.</div>`;return}
  $('wx').innerHTML=head+`<ul>${ALERTS.map(a=>{const f=townNear(a.m0),t=townNear(a.m1),where=f===t?`near ${esc(f[0])}`:`${esc(f[0])} → ${esc(t[0])}`;const sev=a.sev==='Extreme'||a.sev==='Severe'||/blizzard|winter storm warning|high wind warning|ice storm/i.test(a.ev);
    return`<li class="${sev?'sev':''}"><b>${esc(a.ev)}</b><span class="w">${where} · ${a.m0-m<5?'here now':`starts ~${num(a.m0-m)} mi ahead`}${a.ends?` · until ${fD(Date.parse(a.ends),tz)} ${fT(Date.parse(a.ends),tz)}`:''}</span><details><summary>Details</summary><p>${esc((a.hl?a.hl+'\n\n':'')+String(a.desc||'').slice(0,900))}${a.ins?esc('\n\n'+String(a.ins).slice(0,400)):''}</p></details></li>`}).join('')}</ul>`}
function drawWxMap(){const g=G.wx;if(!g)return;g.innerHTML='';if(!ALERTS.ok)return;const r=R();for(const a of ALERTS){const m0=Math.max(0,a.m0-22),m1=Math.min(total(),a.m1+22),pts=r.line.filter((p,i)=>r.cum[i]>=m0&&r.cum[i]<=m1);
  const sev=a.sev==='Extreme'||a.sev==='Severe';el('path',{d:pathOf([ptAt(m0),...pts,ptAt(m1)]),fill:'none',stroke:sev?'#e0334c':'#f29a3f','stroke-opacity':.35,'stroke-width':18,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'},g)}}
setInterval(()=>{if(document.visibilityState==='visible')wxAlerts()},5*60e3);

// ---------- start ----------
header();base();fit(0,total());update(true);focusVan();
$('gpsLive').setAttribute('aria-pressed',String(!!LIVE));if(LIVE)startGps();
fetch('data/roads.json').then(r=>r.ok?r.json():null).then(j=>{if(j){RD=j;LBL=j.l.sort((a,b)=>b[4]-a[4]);buildGraph();rkey='';drawRoads();scheduleReach()}}).catch(()=>{});
fetch('data/states.json').then(r=>r.ok?r.json():null).then(j=>{if(j){states=j;base();apply()}}).catch(()=>{});
if(KEY)startSync();else showLock();
syncStat();
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
