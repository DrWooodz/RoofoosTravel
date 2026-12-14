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
const dIdx=(t,tz)=>Math.floor((t+tz*H)/D),L=(t,tz)=>new Date(t+tz*H);
const fT=(t,tz)=>{const d=L(t,tz);let h=d.getUTCHours();const ap=h<12?'am':'pm';h=h%12||12;return `${h}:${String(d.getUTCMinutes()).padStart(2,'0')} ${ap} ${TZ[tz]}`};
const fD=(t,tz)=>{const d=L(t,tz);return `${WD[d.getUTCDay()]} ${MO[d.getUTCMonth()]} ${d.getUTCDate()}`};
const fDur=m=>{m=Math.max(0,Math.round(m));return m<60?`${m} min`:`${Math.floor(m/60)}h ${String(m%60).padStart(2,'0')}m`};
const num=n=>Math.round(n).toLocaleString('en-US');
const zeroMiles=()=>Object.fromEntries(Object.keys(DATA).map(k=>[k,0]));
function fresh(){return{v:5,at:0,route:TRIP.default,mile:zeroMiles(),posAt:0,drv:false,gps:null,hrsSet:null,dayStart:null,np:{detour:3,range:'tomorrow',chains:'prefer'},speed:65,dayH:8,share:'town',names:{driver:'',copilot:''},seen:{},status:null,mood:null,pub:{},show:{reach:false,alts:true,poi:true,roads:false,trail:true},alt:-1,via:{}}}
function fix(o){o=o||{};const v=o.v||0;o=Object.assign(fresh(),o);o.show=Object.assign(fresh().show,o.show||{});o.mile=Object.assign(zeroMiles(),o.mile||{});
  if(v<3){for(const k in SC)o.mile[k]=(o.mile[k]||0)*SC[k];if(o.speed==60)o.speed=65}
  if(v<4){if(o.plan==='nonstop')o.dayH=0;for(const k of['plan','when','dep','startH','endH','brkEvery','brkMin'])delete o[k];o.v=4}
  if(v<5){o.show.reach=false;o.show.roads=false;o.v=5}
  delete o.hrs;o.np=Object.assign({detour:3,range:'tomorrow',chains:'prefer'},o.np||{});
  if(!DATA[o.route])o.route=TRIP.default;{const v={};for(const k in DATA)v[k]=validVia(TRIP,k,(o.via||{})[k]);o.via=v}return o}
let S;try{S=fix(JSON.parse(localStorage.getItem(K)))}catch(e){S=fresh()}
// the route being driven: the main route with any alternates she's taking spliced in (via.js)
let RC={k:null,r:null};const R=()=>{const v=S.via[S.route]||[],k=S.route+':'+v.join(',');if(k!==RC.k)RC={k,r:viaRoute(TRIP,S.route,v)};return RC.r},total=()=>{const c=R().cum;return c[c.length-1]};
// position helpers
function ptAt(m){const r=R(),c=r.cum;let i=1;while(i<c.length-1&&c[i]<m)i++;const a=r.line[i-1],b=r.line[i],t=c[i]-c[i-1]?(m-c[i-1])/(c[i]-c[i-1]):0;return[a[0]+(b[0]-a[0])*Math.max(0,Math.min(1,t)),a[1]+(b[1]-a[1])*Math.max(0,Math.min(1,t))]}
const townBefore=m=>{const ts=R().towns;let b=ts[0];for(const t of ts)if(t[2]<=m+0.5)b=t;return b};
const townNear=m=>R().towns.reduce((b,t)=>Math.abs(t[2]-m)<Math.abs(b[2]-m)?t:b);
// drive math: minutes of driving that fit in a budget incl. breaks, and the reverse
const driveFit=b=>b;
// two-lane alternates are slower: time-miles count each of their miles as 1/sf
const tmi=(a,b)=>{let d=b-a;for(const s of R().slow){const o=Math.min(b,s[1])-Math.max(a,s[0]);if(o>0)d+=o*(1/s[2]-1)}return d};
const mMin=(a,b)=>tmi(a,b)/S.speed*60,miToMin=mi=>{const m=S.mile[S.route];return mMin(m,m+mi)};
const reachMi=(m,bud)=>{if(!R().slow.length)return m+bud;let lo=m,hi=m+bud*2;for(let k=0;k<32;k++){const md=(lo+hi)/2;if(tmi(m,md)<bud)lo=md;else hi=md}return lo};

const isHigh=(a,b)=>R().hz.filter(h=>h[0]<b&&h[1]>a&&(h[2]==2||h[3]==2));
const spotsIn=(a,b)=>R().spots.filter(s=>s[1]>a&&s[1]<=b);
// choose a stop for a reach of `maxMi` from mile m
function pick(m,maxMi){const ts=R().towns.filter(t=>t[2]>m+5),end=total(),tgt=reachMi(m,maxMi);if(tgt>=end-3)return ts[ts.length-1];
  const tol=30/60*S.speed;let c=ts.filter(t=>t[2]<=tgt+tol&&t[2]>=tgt-1.5*tol&&t[5]>=2);if(c.length)return c.reduce((b,t)=>Math.abs(t[2]-tgt)<Math.abs(b[2]-tgt)?t:b);c=ts.filter(t=>t[2]<=tgt&&t[5]>=2);if(c.length)return c[c.length-1];c=ts.filter(t=>t[2]<=tgt);if(c.length)return c[c.length-1];return ts[0]}
// Stop suggestions from mile m with `hrs` of driving. t0 = departure time for arrival estimates (null = unknown).
function recs(m=S.mile[S.route],hrs=hrsLeft(),t0=Date.now(),when='today'){
  const budget=hrs*60,reach=budget*S.speed/60,ts=R().towns,end=total();
  const opt=(t,k,why)=>{const mi=t[2]-m,tot=mMin(m,t[2]);return{t,k,why,mi,tot,arr:t0?t0+tot*60e3:null,over:tot-budget}};
  const out=[];if(budget<15||m>=end-3)return{out,reach,t0,none:true};const best=pick(m,reach);if(!best)return{out,reach,t0};
  const fin=best[2]>=end-1;out.push(opt(best,fin?'Destination':'Best match',fin?`${R().towns[R().towns.length-1][0]} is within ${when}'s hours.`:best[5]>=2?`Town with lodging closest to ${when}'s hours.`:'Only small towns in range; book ahead.'));
  if(!fin){
    const late=spotsIn(m,best[2]).filter(s=>isHigh(s[1]-1,s[1]+1).length&&mMin(m,s[1])>budget-90);
    if(late.length){const s=late[0],ok=ts.filter(t=>t[2]>m+5&&t[2]<s[1]-3&&t[5]>=2);if(ok.length){const o=ok[ok.length-1];if(o!==best)out.push(opt(o,`Before ${s[0]}`,`Take ${s[0]}${s[4]?` (${num(s[4])} ft)`:''} at the start of a day, not the end.`))}}
    const nx=ts.find(t=>t[2]>best[2]&&t[5]>=2);if(nx){const o=opt(nx,'A bit further','');if(o.over<=60){o.why=`About ${fDur(o.over)} more${nx[5]==3?', bigger city':''}.`;out.push(o)}}
    if(best[5]<3){const big=ts.filter(t=>t[2]>m+5&&t[2]<best[2]&&t[5]==3).pop();if(big&&mMin(big[2],best[2])<=75&&!out.some(x=>x.t===big))out.push(opt(big,'Bigger city, earlier','Most lodging and services if weather turns.'))}}
  return{out,reach,t0};
}
// ---------- hours left today, worked out from where the day started ----------
// The day's start is noted on the first move of each local day (app check-ins and the server's auto check-ins).
const dayOf=t=>dIdx(t,townBefore(S.mile[S.route])[6]);
function todayLeft(pace=S.dayH||10){const m=S.mile[S.route],day=dayOf(Date.now());
  if(S.status&&S.status.k==='night'&&dayOf(S.status.t)===day)return{hrs:0,done:true,auto:true};
  if(S.hrsSet&&S.hrsSet.day===day)return{hrs:S.hrsSet.v,auto:false};
  const start=S.dayStart&&S.dayStart.day===day?S.dayStart.mile:m,driven=Math.max(0,tmi(start,m))/S.speed;
  return{hrs:Math.max(0,Math.round((pace-driven)*4)/4),auto:true,driven}}
const hrsLeft=()=>todayLeft().hrs;
function markDay(prev){const day=dayOf(Date.now());if(!S.dayStart||S.dayStart.day!==day)S.dayStart={day,mile:prev}}
const fH=h=>h%1?`${Math.floor(h)}h ${Math.round(h%1*60)}m`:`${h} h`;
// The whole plan: today's leg (hours left today), then h hours a day (0 = non-stop). Each day knows its offset.
function tripPlan(h){const end=total(),m0=S.mile[S.route],days=[];
  if(!h)return{days:[{off:0,from:townBefore(m0),to:R().towns[R().towns.length-1],mi:end-m0,tot:mMin(m0,end),hz:spotsIn(m0,end)}],ns:true};
  let m=m0,g=0;const th=todayLeft(h).hrs;
  if(th>=.25&&m0<end-3){const s=pick(m0,th*S.speed);if(s&&s[2]>m0+1){days.push({off:0,from:townBefore(m0),to:s,mi:s[2]-m0,tot:mMin(m0,s[2]),hz:spotsIn(m0,s[2])});m=s[2]}}
  let off=1;while(m<end-1&&g++<40){const s=pick(m,h*S.speed);if(!s||s[2]<=m+1)break;days.push({off,from:townBefore(m),to:s,mi:s[2]-m,tot:mMin(m,s[2]),hz:spotsIn(m,s[2])});m=s[2];off++}
  return{days}}
const dayLabel=off=>off===0?'Today':off===1?'Tomorrow':dayDate(off);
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
function base(){svg.innerHTML='<defs><filter id="sh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="1" stdDeviation="1.6" flood-color="#000" flood-opacity=".22"/></filter></defs>';G.st=el('g',{},svg);G.rd=el('g',{},svg);G.reach=el('g',{},svg);G.alt=el('g',{},svg);G.wx=el('g',{},svg);G.rt=el('g',{},svg);G.tr=el('g',{},svg);G.ov=el('g',{},svg);drawRoads();drawReach();drawAlts();drawTrail();drawWxMap();
  if(states)for(const s of states)el('path',{d:s.r.map(r=>pathOf(r)+'Z').join(''),fill:'var(--land)',stroke:'var(--border)','stroke-width':1,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'},G.st);
  const line=(d,st,w,x)=>el('path',Object.assign({d,fill:'none',stroke:st,'stroke-width':w,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'},x||{}),G.rt);
  for(const k in DATA){if(k===S.route)continue;line(pathOf(viaRoute(TRIP,k,S.via[k]).line),'var(--other)',2,{'stroke-dasharray':'0.5 5'})}
  const r=R(),d=pathOf(r.line);
  // steep or windy stretches glow red under the route
  for(const h of r.hz)if(h[2]==2||h[3]==2){const pts=r.line.filter((p,i)=>r.cum[i]>h[0]&&r.cum[i]<h[1]);line(pathOf([ptAt(h[0]),...pts,ptAt(h[1])]),'var(--haz)',13,{'stroke-opacity':.32})}
  line(d,'var(--route-case)',8.5);line(d,'var(--route)',5);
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
function bands(){const N=Math.min(10,Math.max(1,Math.ceil(hrsLeft())));return Array.from({length:N},(_,k)=>driveFit((k+1)*60))}
function computeReach(){if(!GN)return false;const m=S.mile[S.route],key=[S.route,Math.round(m),hrsLeft(),S.speed].join('|');if(key===rkey)return false;rkey=key;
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
// alternates of this main route, with turn-off/rejoin in the miles of the route being driven
const effM=mm=>{let d=0;for(const j of R().alts){const b=ALTS[j];if(b.m1<=mm+.01)d+=b.mi-(b.m1-b.m0)}return mm+d};
const clash=(a,b)=>a.m0<b.m1-.5&&b.m0<a.m1-.5;
const altsHere=()=>{const on=R().alts;return ALTS.map((a,i)=>{const t=on.includes(i),e0=effM(a.m0);return{...a,i,on:t,e0,e1:t?e0+a.mi:effM(a.m1),vs:on.filter(j=>j!==i&&clash(ALTS[j],a))}}).filter(a=>a.r===S.route)};
const altDt=a=>(a.mi/(a.sf||1)-a.main)/S.speed*60;
const mainSeg=a=>{const b=DATA[a.r],pts=[];for(let k=0;k<b.line.length;k++)if(b.cum[k]>=a.m0-1&&b.cum[k]<=a.m1+1)pts.push(b.line[k]);return pts};
const altTag=a=>a.n.split(' ')[0];
function drawAlts(){const g=G.alt;if(!g)return;g.innerHTML='';if(!S.show.alts)return;
  for(const a of altsHere()){const pts=a.on?mainSeg(a):a.line,hi=a.i===S.alt;
    if(hi)el('path',{d:pathOf(pts),fill:'none',stroke:'var(--alt-halo)','stroke-width':9,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'},g);
    el('path',{d:pathOf(pts),fill:'none',stroke:a.on?'var(--skip)':'var(--alt)','stroke-width':hi?4:2.6,'stroke-dasharray':'1 6','stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke',class:'altline'},g)}}
const hwyLbl=r=>r[1]==='I'?'I‑'+r[0]:'US '+r[0];
let REC=null,PN={k:null,s:null};
const poiNear=i=>{if(PN.k!==RC.k){PN={k:RC.k,s:new Set(POI.map((q,j)=>{const[x,y]=P([q[2],q[1]]),mi=snap(x,y),pp=ptAt(mi);return hv(q[2],q[1],pp[0],pp[1])<45?j:-1}).filter(j=>j>=0))}}return PN.s.has(i)};
function drawOverlay(){if(!G.ov||!vb)return;const W=svg.clientWidth||600,u=vb.w/W,o=G.ov;o.innerHTML='';const r=R(),m=S.mile[S.route];
  const recT=new Set((REC?REC.out:[]).map(x=>x.t[0]));const best=REC&&REC.out[0]?REC.out[0].t[0]:null;
  const zoom=1/u; // px per unit
  // miles already driven fade out
  if(m>0.5){const pts=r.line.filter((p,i)=>r.cum[i]<m);el('path',{d:pathOf([...pts,ptAt(m)]),fill:'none',stroke:'var(--done)','stroke-width':5,'stroke-linecap':'round','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'},o)}
  for(const s of r.spots){const p=P([s[3],s[2]]),c=s[5]==='w'?'var(--orange)':'var(--ink2s)';el('path',{d:`M${p[0]-5.5*u},${p[1]+4.5*u}L${p[0]},${p[1]-5.5*u}L${p[0]+5.5*u},${p[1]+4.5*u}Z`,fill:c,stroke:'var(--land)','stroke-width':1.5*u,'stroke-linejoin':'round'},o)}
  const boxes=[],fits=(x,y,w,h)=>{for(const b of boxes)if(x<b[0]+b[2]&&x+w>b[0]&&y<b[1]+b[3]&&y+h>b[1])return false;return true};
  const lab=(t,p,fs,wt,col,force)=>{const w=t[0].length*fs*.56*u,h=fs*1.1*u;for(const dy of[(fs+8)*u,-(fs*.4+9)*u]){const x=p[0]-w/2,y=p[1]+dy-h*.8;if(force&&dy<0||fits(x,y,w,h)){boxes.push([x,y,w,h]);const tx=el('text',{x:p[0],y:p[1]+dy,'text-anchor':'middle','font-size':fs*u,'font-weight':wt,fill:col,stroke:'var(--halo)','stroke-width':3*u,'paint-order':'stroke','stroke-linejoin':'round'},o);tx.textContent=t[0];return}}};
  const vp=P(ptAt(m));boxes.push([vp[0]-16*u,vp[1]-16*u,32*u,32*u]);
  for(const t of r.towns){const p=P([t[4],t[3]]),rec=recT.has(t[0]),isB=t[0]===best;
    if(isB)continue;el('circle',{cx:p[0],cy:p[1],r:(rec?5.5:t[5]==3?3.6:2.8)*u,fill:rec?'var(--stop)':'var(--land)',stroke:rec?'var(--land)':'var(--town)','stroke-width':(rec?2:1.4)*u},o)}
  // tonight's best stop: a pin
  {const bt=best&&r.towns.find(t=>t[0]===best);if(bt){const p=P([bt[4],bt[3]]),g=el('g',{transform:`translate(${p[0]},${p[1]}) scale(${u})`},o);
    el('ellipse',{cx:0,cy:1,rx:5,ry:2,fill:'rgba(0,0,0,.18)'},g);el('path',{d:'M0,0 C-3,-7 -11,-12 -11,-21 A11,11 0 1 1 11,-21 C11,-12 3,-7 0,0Z',fill:'var(--stop)',stroke:'var(--land)','stroke-width':2},g);el('circle',{cx:0,cy:-21,r:4.2,fill:'#fff'},g);boxes.push([p[0]-12*u,p[1]-34*u,24*u,34*u])}}
  const order=r.towns.filter(t=>recT.has(t[0])).sort((a,b)=>(b[0]===best)-(a[0]===best)).concat(r.towns.filter(t=>!recT.has(t[0])&&(t[5]==3||zoom>55&&t[5]==2||zoom>110)).sort((a,b)=>b[5]-a[5]));
  for(const t of order){const rec=recT.has(t[0]),isB=t[0]===best;lab(t,P([t[4],t[3]]),isB?14:rec?13:t[5]==3?12:11,isB?700:rec?650:t[5]==3?600:500,isB?'var(--stop-ink)':t[5]==3||rec?'var(--ink)':'var(--ink2s)',isB)}
  if(S.show.alts)for(const a of altsHere()){const ln=a.on?mainSeg(a):a.line,p=P(ln[Math.floor(ln.length/2)]);const tag=a.on?'Main road':altTag(a),fs=11,w=(tag.length*fs*.58+14)*u,h=fs*1.9*u,g=el('g',{'data-act':'alt','data-arg':a.i,style:'cursor:pointer'},o);boxes.push([p[0]-w/2,p[1]-h/2,w,h]);el('rect',{x:p[0]-w/2,y:p[1]-h/2,width:w,height:h,rx:h/2,fill:'var(--card)',stroke:a.on?'var(--other)':'var(--alt)','stroke-width':1.2*u,filter:'url(#sh)'},g);const tx=el('text',{x:p[0],y:p[1]+fs*.36*u,'text-anchor':'middle','font-size':fs*u,'font-weight':650,fill:a.on?'var(--ink2s)':'var(--alt)'},g);tx.textContent=tag}
  if(S.show.reach&&REACH){REACH.B.forEach((b,k)=>{const mm=reachMi(m,b*S.speed/60);if(mm>=total())return;const p=P(ptAt(mm)),tag=(k+1)+'h',fs=11,w=(tag.length*fs*.62+8)*u,h=fs*1.5*u;el('rect',{x:p[0]-w/2,y:p[1]-h/2,width:w,height:h,rx:h/2,fill:bc(k,REACH.B.length),stroke:'#fff','stroke-width':1.2*u},o);const tx=el('text',{x:p[0],y:p[1]+fs*.36*u,'text-anchor':'middle','font-size':fs*u,'font-weight':800,fill:'#fff'},o);tx.textContent=tag;boxes.push([p[0]-w/2,p[1]-h/2,w,h])})}
  if(NPCAT&&NP.list.length){const c=NPX[NPCAT];NP.list.forEach((x,i)=>{const p=P([x.lon,x.lat]),g=el('g',{transform:`translate(${p[0]},${p[1]}) scale(${u})`,'data-act':'npone','data-arg':i,style:'cursor:pointer'},o);el('circle',{r:13,fill:x.chain?'var(--card)':c[3],stroke:x.chain?c[3]:'#fff','stroke-width':2,filter:'url(#sh)'},g);const tx=el('text',{y:4.5,'text-anchor':'middle','font-size':13},g);tx.textContent=c[2];if(!x.chain&&zoom>90)lab([x.name],p,11,700,'var(--ink)',false)})}
  if(S.show.poi&&zoom>30)POI.forEach((q,i)=>{if(!poiNear(i))return;const p=P([q[2],q[1]]),dm=REACH&&GN?REACH.dist[GN.poi[i]]:Infinity,B=REACH?REACH.B:[],k=B.findIndex(b=>b>=dm),col=k<0?'var(--poi)':bc(k,B.length);
    el('circle',{cx:p[0],cy:p[1],r:4.5*u,fill:col,stroke:'var(--land)','stroke-width':1.6*u},o);if(k>=0||zoom>80)lab([q[0]],p,11,500,'var(--ink2s)',false)});
  if(S.show.roads&&LBL&&zoom>(W<600?75:45)){const x0=vb.x,x1=vb.x+vb.w,y0=vb.y,y1=vb.y+vb.h;const seen=new Set();for(const r of LBL){const t=hwyLbl(r);const p=P([r[2],r[3]]);if(p[0]<x0||p[0]>x1||p[1]<y0||p[1]>y1)continue;const fs=10,w=(t.length*fs*.6+8)*u,h=fs*1.5*u,pd=(W<600?26:14)*u;if(!fits(p[0]-w/2-pd,p[1]-h/2-pd,w+2*pd,h+2*pd))continue;boxes.push([p[0]-w/2,p[1]-h/2,w,h]);el('rect',{x:p[0]-w/2,y:p[1]-h/2,width:w,height:h,rx:3*u,fill:r[1]==='I'?'#1b4f9c':'var(--panel)',stroke:r[1]==='I'?'#fff':'var(--ink)','stroke-width':1*u},o);const tx=el('text',{x:p[0],y:p[1]+fs*.36*u,'text-anchor':'middle','font-size':fs*u,'font-weight':800,fill:r[1]==='I'?'#fff':'var(--ink)'},o);tx.textContent=t}}
  if(zoom>70)for(const s of r.spots)lab([s[0]+(s[4]?` · ${num(s[4])} ft`:'')],P([s[3],s[2]]),10.5,500,'var(--ink2s)',false);
  if(S.drv&&S.posAt){const em=estMile();if(em-m>3){const e=P(ptAt(em)),ge=el('g',{transform:`translate(${e[0]},${e[1]}) scale(${u})`,opacity:.75},o);el('circle',{r:12,fill:'var(--route)','fill-opacity':.12,stroke:'var(--route)','stroke-width':1.5,'stroke-dasharray':'3 3'},ge);el('circle',{r:3.5,fill:'var(--route)'},ge);lab(['est. now'],e,11,700,'var(--ink)',false)}}
  if(S.gps&&Date.now()-S.gps.t<6*H){const g=P([S.gps.lon,S.gps.lat]),fresh=Date.now()-S.gps.t<15*60e3,gg=el('g',{transform:`translate(${g[0]},${g[1]}) scale(${u})`},o);el('circle',{r:16,fill:'var(--blue)','fill-opacity':fresh?.16:.07},gg);el('circle',{r:6.5,fill:fresh?'var(--blue)':'var(--ink3)',stroke:'#fff','stroke-width':2.5,filter:'url(#sh)'},gg)}
  // van
  const v=P(ptAt(m)),g=el('g',{id:'van',transform:`translate(${v[0]},${v[1]}) scale(${u})`,style:'cursor:grab'},o);
  el('circle',{r:24,fill:'transparent'},g);el('circle',{r:17,fill:'#fff',filter:'url(#sh)'},g);el('circle',{r:14,fill:'var(--route)'},g);
  // simple van, side view
  el('path',{d:'M-8.5,3.5V-3.2Q-8.5,-5.5 -6.2,-5.5H3.2Q4.6,-5.5 5.4,-4.3L8.2,-0.6Q8.7,0 8.7,0.8V3.5Z',fill:'#fff'},g);el('path',{d:'M3.6,-4.1H4.9L6.9,-1.3H3.6Z',fill:'var(--route)'},g);
  el('circle',{cx:-4.6,cy:3.9,r:2.2,fill:'var(--route)',stroke:'#fff','stroke-width':1.3},g);el('circle',{cx:4.6,cy:3.9,r:2.2,fill:'var(--route)',stroke:'#fff','stroke-width':1.3},g);
}
function toMap(cx,cy){const b=svg.getBoundingClientRect();return[vb.x+(cx-b.left)/b.width*vb.w,vb.y+(cy-b.top)/b.height*vb.h]}
function snap(x,y){const r=R();let best=[1e18,0];for(let i=1;i<r.line.length;i++){const[ax,ay]=P(r.line[i-1]),[bx,by]=P(r.line[i]),dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy||1e-12,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l2)),qx=ax+dx*t-x,qy=ay+dy*t-y,d=qx*qx+qy*qy;if(d<best[0])best=[d,r.cum[i-1]+(r.cum[i]-r.cum[i-1])*t]}return best[1]}
// pointer: van drag, pan, pinch
const pts=new Map();let mode=null,last=null,pinch=null;
let tapEl=null,tap0=null;
svg.addEventListener('pointerdown',e=>{tapEl=e.target.closest('[data-act]');tap0=[e.clientX,e.clientY];svg.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);
  if(pts.size===1)mode=e.target.closest('#van')&&isDriver()?'van':'pan';else if(pts.size===2){mode='pinch';const[a,b]=[...pts.values()];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1]),vb:{...vb},c:toMap((a[0]+b[0])/2,(a[1]+b[1])/2)}}
  last=[e.clientX,e.clientY];svg.classList.add('drag')});
svg.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,[e.clientX,e.clientY]);
  if(mode==='van'){const[x,y]=toMap(e.clientX,e.clientY);S.mile[S.route]=Math.round(snap(x,y));update(false)}
  else if(mode==='pan'){FOLLOW=false;const b=svg.getBoundingClientRect();vb.x-=(e.clientX-last[0])/b.width*vb.w;vb.y-=(e.clientY-last[1])/b.height*vb.h;last=[e.clientX,e.clientY];apply()}
  else if(mode==='pinch'&&pts.size===2){FOLLOW=false;const[a,b]=[...pts.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),k=pinch.d/d;zoomTo(pinch.vb,k,pinch.c)}});
const up=e=>{if(tapEl&&tap0&&Math.hypot(e.clientX-tap0[0],e.clientY-tap0[1])<8&&e.type==='pointerup'){const t=tapEl;tapEl=null;setTimeout(()=>t.dispatchEvent(new MouseEvent('click',{bubbles:true})),0)}tapEl=null;pts.delete(e.pointerId);if(mode==='van'&&!pts.size){checkIn(S.mile[S.route],'',null,'drag')}if(!pts.size){mode=null;svg.classList.remove('drag')}else if(pts.size===1){mode='pan';last=[...pts.values()][0]}};
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
function zoomTo(from,k,c){const w=Math.min(60,Math.max(1.2,from.w*k)),kk=w/from.w;vb={x:c[0]-(c[0]-from.x)*kk,y:c[1]-(c[1]-from.y)*kk,w,h:from.h*kk};apply()}
svg.addEventListener('wheel',e=>{e.preventDefault();FOLLOW=false;zoomTo({...vb},Math.exp(e.deltaY*.0015),toMap(e.clientX,e.clientY))},{passive:false});
const ctr=()=>[vb.x+vb.w/2,vb.y+vb.h/2];
document.getElementById('zin').onclick=()=>zoomTo({...vb},.6,ctr());document.getElementById('zout').onclick=()=>zoomTo({...vb},1/.6,ctr());
document.getElementById('zfit').onclick=()=>{FOLLOW=false;fit(0,total())};
document.getElementById('zvan').onclick=()=>{FOLLOW=true;focusVan()};
new ResizeObserver(()=>{if(vb){const W=svg.clientWidth,Hh=svg.clientHeight;if(W&&Hh){const c=ctr();vb.h=vb.w*Hh/W;vb.x=c[0]-vb.w/2;vb.y=c[1]-vb.h/2;apply()}}}).observe(svg);
// ---------- UI: tabs, screens, sheets ----------
const $=id=>document.getElementById(id);
const LS={get:(k,d)=>{try{const v=localStorage.getItem('roofoos:'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set:(k,v)=>{try{localStorage.setItem('roofoos:'+k,JSON.stringify(v))}catch(e){}},del:k=>{try{localStorage.removeItem('roofoos:'+k)}catch(e){}}};
const PACES=[5,6,7,8,9,10,12,0];
const ago=t=>{const m=Math.round((Date.now()-t)/60e3);return m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.floor(m/60)} h ${m%60} min ago`:`${Math.floor(m/1440)} days ago`};
const dayDate=i=>{const tz=townBefore(S.mile[S.route])[6];return fD(Date.now()+i*D,tz)};
let ROLE=LS.get('role',null),TAB=LS.get('tab','home'),PLANSEG='today',SH=null,mapShown=false;
const IC={
  bed:'<svg viewBox="0 0 24 24"><path d="M3 18v-8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="2"/></svg>',
  warn:'<svg viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17h.01"/></svg>',
  mtn:'<svg viewBox="0 0 24 24"><path d="m3 19 6-10 4 6 2-3 6 7H3Z"/></svg>',
  flag:'<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  route:'<svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/></svg>',
  star:'<svg viewBox="0 0 24 24"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z"/></svg>',
  cloud:'<svg viewBox="0 0 24 24"><path d="M7 18a4.5 4.5 0 1 1 .9-8.9A6 6 0 0 1 19.5 11 3.5 3.5 0 0 1 18 18H7Z"/></svg>',
  road:'<svg viewBox="0 0 24 24"><path d="M8 3 4 21M16 3l4 18M12 4v3M12 11v3M12 18v2"/></svg>',
  pin:'<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  day:'<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  note:'<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  photo:'<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4V8Z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  money:'<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5v5M17.5 9.5v5"/></svg>',
  chat:'<svg viewBox="0 0 24 24"><path d="M5 18.5 3.5 21l.6-4A8 8 0 1 1 7 19.4L5 18.5Z"/></svg>',
  share:'<svg viewBox="0 0 24 24"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 11v9h14v-9"/></svg>'};
const icn=(k,c)=>`<span class="icn" style="background:${c}">${IC[k]}</span>`;
const row=o=>`<${o.href?`a href="${o.href}" target="_blank" rel="noopener"`:'button'} class="row${o.icon?' ic':''}${o.chev===false?'':' chev'}"${o.act?` data-act="${o.act}"`:''}${o.arg!=null?` data-arg="${esc(o.arg)}"`:''}${o.go?` data-go="${o.go}"`:''}>${o.icon||''}<span class="rt"><b>${o.title}</b>${o.sub?`<small>${o.sub}</small>`:''}${o.extra||''}</span>${o.val!=null?`<span class="rv">${o.val}</span>`:''}</${o.href?'a':'button'}>`;
const sw=(act,on,arg)=>`<button class="sw" role="switch" aria-checked="${!!on}" data-act="${act}"${arg?` data-arg="${arg}"`:''}></button>`;
const segc=(act,opts,cur)=>`<div class="seg">${opts.map(([v,l])=>`<button data-act="${act}" data-arg="${v}" aria-pressed="${String(v)===String(cur)}">${l}</button>`).join('')}</div>`;
let toastT=null;function toast(m){const t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),3200)}

// --- shared bits
function posInfo(){const m=S.mile[S.route],nt=townNear(m),tb=townBefore(m),end=total();
  const place=Math.abs(nt[2]-m)<4?`${nt[0]}, ${nt[1]}`:`${num(m-tb[2])} mi past ${tb[0]}`;
  const g=S.gps&&Date.now()-S.gps.t<6*H?S.gps:null,live=!!(g&&g.live&&Date.now()-g.t<10*60e3),age=S.posAt?Date.now()-S.posAt:Infinity;
  const cls=live||age<20*60e3?'on':age<3*H?'':'old';
  const sub=!S.posAt?'No check-in yet':live?`Live GPS · ${ago(g.t)}${g.spd!=null?` · ${num(g.spd)} mph`:''}`:`${S.gps&&S.gps.src==='auto'&&Math.abs(S.gps.t-S.posAt)<5e3?'Auto check-in':'Checked in'} ${ago(S.posAt)}${S.drv?'':' · stopped'}`;
  const em=estMile(),est=S.drv&&!live&&em-m>8?`est. now near ${townNear(em)[0]}`:'';
  return{m,end,left:end-m,place,sub,est,cls,tz:tb[6]}}
function nextHazard(m){const r=R();const s=r.spots.find(s=>s[1]>m+1&&isHigh(s[1]-1,s[1]+1).length);if(s){const h=isHigh(s[1]-1,s[1]+1)[0];return{name:s[0],mi:s[1]-m,ft:s[4],kind:h[2]==2&&h[3]==2?'Steep & windy':h[2]==2?'Steep grade':'High wind'}}
  const h=r.hz.find(h=>h[1]>m&&(h[2]==2||h[3]==2));return h?{name:`${townNear(h[0])[0]} → ${townNear(h[1])[0]}`,mi:Math.max(0,h[0]-m),kind:h[2]==2?'Steep grade':'High wind'}:null}
const alertsAhead=()=>ALERTS&&ALERTS.ok?ALERTS:[];
const sevA=a=>a.sev==='Extreme'||a.sev==='Severe'||/blizzard|winter storm warning|high wind warning|ice storm/i.test(a.ev);
function rowTonight(best,driver){if(!best)return'';const t=best.t;return row({icon:icn('bed','var(--green)'),title:driver?'Tonight':'Tonight\'s stop',sub:`${esc(t[0])}, ${t[1]} · ${num(best.mi)} mi`,val:fDur(best.tot),act:'stop',arg:0})}
function rowAlerts(){const A=alertsAhead(),n=A.length,s=A.filter(sevA).length;
  return row({icon:icn('warn',n?(s?'var(--red)':'var(--orange)'):'var(--green)'),title:'Weather alerts',sub:ALERTS.ok===undefined?'Checking the next 600 miles…':ALERTS.ok?(n?esc(A[0].ev)+(n>1?` and ${n-1} more`:''):'None on the next 600 miles'):'Couldn\'t check right now',val:n?String(n):'',go:'wx'})}
function rowHazard(m){const h=nextHazard(m);return h?row({icon:icn('mtn','var(--orange)'),title:'Next hazard',sub:`${esc(h.name)}${h.ft?` · ${num(h.ft)} ft`:''} · ${h.kind}`,val:h.mi<3?'Now':`${num(h.mi)} mi`,act:'haz'}):''}
function rowArrive(){const p=tripPlan(S.dayH),n=p.days.length,last=p.days[n-1];if(!last)return'';const lbl=S.dayH?`${dayDate(last.off)}`:`~${fT(Date.now()+miToMin(total()-S.mile[S.route])*60e3,last.to[6])}`;
  return row({icon:icn('flag','var(--blue)'),title:`Arrive ${esc(last.to[0])}`,sub:S.dayH?`${n} day${n>1?'s':''} at ${S.dayH} hours a day`:'Driving straight through',val:lbl,act:'plantrip'})}

// --- screens
function renderHome(){const I=posInfo(),best=REC.out[0],driver=ROLE==='driver',pct=Math.min(100,I.m/I.end*100);
  if(I.left<3){$('v-home').innerHTML=`<header class="lt"><h1>${driver?'Drive':'Overview'}</h1></header><div class="card hero"><h2>Made it to ${esc(R().towns[R().towns.length-1][0])}</h2><p>${num(I.end)} miles. Nice driving.</p></div>`;return}
  const ts=R().towns,ix=ts.indexOf(townNear(I.m)),chips=ts.slice(Math.max(0,ix-1),Math.max(0,ix-1)+8).map(t=>`<button class="chip${t===townNear(I.m)&&Math.abs(t[2]-I.m)<4?' cur':''}" data-act="ci" data-arg="${ts.indexOf(t)}">${esc(t[0])}${t[2]>I.m+3?`<small>+${num(t[2]-I.m)}</small>`:''}</button>`).join('');
  const gear=`<div class="hbtns"><button class="fab gear" data-act="help" aria-label="How to use"><b style="font-size:18px">?</b></button><button class="fab gear" data-go="more" aria-label="Settings"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg></button></div>`;
  if(driver){$('v-home').innerHTML=`<header class="lt row0"><div><p>${esc(TRIP.title)}</p><h1>Drive</h1></div>${gear}</header>${bannerHTML()}
    <div class="card hero"><div class="lbl"><i class="live ${I.cls}"></i>You're near</div><h2>${esc(I.place)}</h2><p>${esc(I.sub)}</p>
      <button class="btn fill big" data-act="gpsNow" style="width:100%;margin-top:16px">Update location</button>
      ${LIVE?`<div class="row" style="padding:14px 0 2px"><span class="rt"><b>Live GPS is on</b><small>Updates every few minutes while the app is open</small></span>${sw('gpsLive',LIVE)}</div>`:''}
      <div class="sec" style="margin:16px 0 8px">Or tap the town you're in</div><div class="chips" style="margin:0 -16px;padding:0 16px">${chips}</div></div>
    ${statusCard()}
    <div class="sec">Ahead</div><div class="group">${rowTonight(best,true)}${rowAlerts()}${rowHazard(I.m)}${row({icon:icn('pin','#ff9500'),title:'Find gas, coffee, restrooms…',sub:'Along your route, local spots first',go:'map'})}</div>
    <div class="sec">Trip log</div><div class="group">${logRows('copilot')}</div>`;return}
  $('v-home').innerHTML=`<header class="lt row0"><div><p>${esc(TRIP.title)} · ${esc(R().name)}</p><h1>Overview</h1></div>${gear}</header>${bannerHTML()}
    <div class="card hero"><div class="lbl"><i class="live ${I.cls}"></i>The van</div><h2>${esc(I.place)}</h2><p>${esc(I.sub)}${I.est?` · ${esc(I.est)}`:''}</p>${driverLine()}
      <div class="prog"><i style="width:${pct.toFixed(1)}%"></i></div><div class="progl"><span>${num(I.m)} mi driven</span><span>${num(I.left)} mi · ${fDur(miToMin(I.left))} to go</span></div>
      <div class="btns"><button class="btn" data-go="map">Open map</button></div></div>
    <div class="sec">Today</div><div class="group">${rowTonight(best)}${rowAlerts()}${rowHazard(I.m)}${rowArrive()}</div>
    <div class="sec">Trip log</div><div class="group">${logRows('driver')}</div>`}
function renderMapBits(){const I=posInfo();$('where').innerHTML=`<b><i class="live ${I.cls}"></i>${esc(I.place)}</b><span>${esc(I.sub)}${I.est?` · ${esc(I.est)}`:''}</span>`;
  const n=placesList().length;if(isDriver())$('where').dataset.act='setloc';else $('where').removeAttribute('data-act');$('mbottom').innerHTML=`${isDriver()?'<button class="pill fill" data-act="gpsNow">Update location</button>':''}${S.show.poi&&n&&!NPCAT?`<button class="pill" data-act="places">${IC.star.replace('<svg','<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"')} ${n} nearby</button>`:''}`;
  $('npbar').innerHTML=NPC.map(c=>`<button class="chip${NPCAT===c[0]?' cur':''}" data-act="npcat" data-arg="${c[0]}">${c[2]} ${c[1]}</button>`).join('');
  if(NPCAT)$('mbottom').insertAdjacentHTML('afterbegin',`<button class="pill np" data-act="nplist">${NP.loading&&!NP.list.length?`Finding ${NPX[NPCAT][1].toLowerCase()}…${NP.of>1?` ${NP.done} of ${NP.of}`:''}`:NP.err?'Couldn\'t search · Retry':`${npTitle()} · ${NP.list.length} ahead${NP.loading?'…':''}`}</button>`);
  $('zvan').classList.toggle('on',FOLLOW)}
function stopRows(){return REC.out.map((o,i)=>{const t=o.t;return row({title:`${esc(t[0])}, ${t[1]} <span class="tag ${i?'':'green'}">${esc(o.k)}</span>`,sub:`${num(o.mi)} mi · ${fDur(o.tot)} · ~${fT(o.arr,t[6])} if leaving now`,extra:`<span class="fc" data-fc="${t[3]},${t[4]},${o.arr}">${fcText(t[3],t[4],o.arr)}</span>`,act:'stop',arg:i})}).join('')}
function hazRows(m,toMi){const hzs=R().hz.filter(h=>h[0]<toMi&&h[1]>m),hi=hzs.filter(h=>h[2]==2||h[3]==2||h[4]==2),lo=hzs.length-hi.length;
  return hi.map(h=>row({icon:`<span class="dot" style="background:var(${h[2]==2||h[3]==2?'--red':'--orange'});margin:0 10px"></span>`,title:[h[2]==2?'Steep grade':h[2]?'Moderate grade':'',h[3]==2?'high wind':h[3]?'some wind':'',h[4]==2?'snow risk':''].filter(Boolean).join(' · ').replace(/^./,c=>c.toUpperCase()),sub:esc(h[5].length>110?h[5].slice(0,107)+'…':h[5]),act:'haz'})).join('')+(lo?row({title:`${lo} easier stretch${lo>1?'es':''}`,act:'haz'}):'')}
function renderPlan(){const m=S.mile[S.route],best=REC.out[0],end=total();let body='';
  if(end-m<3){$('v-plan').innerHTML='<header class="lt"><h1>Plan</h1></header><p class="foot">Trip complete.</p>';return}
  if(PLANSEG==='today'){const tl=todayLeft();
    const hrsRow=`<div class="group"><div class="row"><span class="rt"><b>Driving left today</b><small>${tl.done?'Done for the night':tl.auto?`Automatic: ${S.dayH||10}-hour day${tl.driven>.1?`, ${fDur(tl.driven*60)} driven so far`:''}`:'Set by you for today'}</small></span><span class="rv">${fH(tl.hrs)}</span><span class="step"><button data-act="hrs" data-arg="-0.5" aria-label="Less">−</button><button data-act="hrs" data-arg="0.5" aria-label="More">+</button></span></div>${tl.auto?'':'<button class="row" data-act="hrsauto"><span class="rt blue">Back to automatic</span></button>'}</div>`;
    if(tl.done||REC.none)body=`${hrsRow}<div class="card"><div class="hero"><h2>${tl.done?'Done for today':'Today\'s hours are used up'}</h2><p>${tl.done?'Rest up. Tomorrow\'s plan is ready.':'Add time above if you\'re driving on, or look ahead.'}</p></div><div class="btns"><button class="btn fill" data-act="planseg" data-arg="tomorrow">See tomorrow</button></div></div>`;
    else body=`${hrsRow}<div class="sec">Where to stop</div><div class="group">${stopRows()}</div>
    ${best?`<div class="sec">On the way to ${esc(best.t[0])}</div><div class="group">${hazRows(m,best.t[2])||row({title:'Nothing notable',chev:false})}</div>`:''}`}
  else if(PLANSEG==='tomorrow'){const h=S.dayH||8,from=best?best.t:townNear(m),T=TREC,b=T.out[0],P=tripPlan(h),last=P.days[P.days.length-1];
    const al=b?alertsAhead().filter(a=>a.m1>=from[2]-5&&a.m0<=b.t[2]):[];
    body=`<p class="foot" style="margin-top:12px">Starting from <b style="color:var(--ink)">${esc(from[0])}</b>${best?', tonight\'s stop':''}.</p>
    <div class="group"><div class="row"><span class="rt"><b>Hours tomorrow</b><small>And each day after, unless you change it</small></span><span class="rv">${fH(h)}</span><span class="step"><button data-act="dayh" data-arg="-0.5" aria-label="Fewer hours">−</button><button data-act="dayh" data-arg="0.5" aria-label="More hours">+</button></span></div>
    ${last?row({icon:icn('flag','var(--blue)'),title:`Arrive ${esc(last.to[0])}`,sub:`${P.days.length} driving day${P.days.length>1?'s':''} at ${fH(h)} a day`,val:dayLabel(last.off),act:'planseg',arg:'trip'}):''}</div>
    ${b?`<div class="sec">Where to stop tomorrow</div><div class="group">${T.out.map((o,i)=>{const t=o.t;return row({title:`${esc(t[0])}, ${t[1]} <span class="tag ${i?'':'green'}">${esc(o.k)}</span>`,sub:`${num(o.mi)} mi · ${fDur(o.tot)}`,extra:`<span class="fcd" data-fd="${t[3]},${t[4]},1">${fdText(t[3],t[4],1)}</span>`,act:'tstop',arg:i})}).join('')}</div>
    ${al.length?`<div class="sec">Weather alerts on that stretch</div><div class="group">${al.map(a=>row({icon:`<span class="dot" style="background:var(${sevA(a)?'--red':'--orange'});margin:0 10px"></span>`,title:esc(a.ev),sub:`${esc(townNear(a.m0)[0])} → ${esc(townNear(a.m1)[0])}`,act:'alert',arg:a.id})).join('')}</div>`:''}
    <div class="sec">On the way to ${esc(b.t[0])}</div><div class="group">${hazRows(from[2],b.t[2])||row({title:'Nothing notable',chev:false})}</div>`:'<p class="foot">Tonight\'s stop is the destination.</p>'}`}
  else{const P0=tripPlan(S.dayH),left=end-m;
    body=`<div class="card"><div class="hero"><h2>${num(left)} mi to go</h2><p>${fDur(miToMin(left))} of driving at ${S.speed} mph</p></div></div>
    <div class="sec">Hours of driving per day</div><div class="group">${PACES.map(h=>{const p=tripPlan(h),n=p.days.length,last=p.days[n-1];const when=h?`${n} day${n>1?'s':''} · arrive ${dayLabel(last.off)}`:`about ${fDur(miToMin(left))} · arrive ~${fT(Date.now()+miToMin(left)*60e3,last.to[6])}`;
      return`<button class="row" data-act="pace" data-arg="${h}"><span class="rt"><b>${h?h+' hours a day':'Non-stop'}</b><small>${when}</small></span>${S.dayH===h?'<span class="check"></span>':''}</button>`}).join('')}</div>
    ${S.dayH?`<div class="sec">Day by day</div><div class="group">${P0.days.map((d,i)=>row({icon:icn('day','var(--blue)'),title:`${dayLabel(d.off)}${d.off>1?'':' · '+dayDate(d.off)}`,sub:`${esc(d.to[0])}, ${d.to[1]} · ${num(d.mi)} mi · ${fDur(d.tot)}`,extra:`<span class="fcd" data-fd="${d.to[3]},${d.to[4]},${d.off}">${fdText(d.to[3],d.to[4],d.off)}</span>`,act:'day',arg:i})).join('')}</div><p class="foot">Today uses the hours left today; every day after uses ${S.dayH} hours.</p>`:''}
    ${altRows()}`}
  $('v-plan').innerHTML=`<header class="lt"><h1>Plan</h1></header><div style="margin:6px 0 4px">${segc('planseg',[['today','Today'],['tomorrow','Tomorrow'],['trip','Whole trip']],PLANSEG)}</div>${body}`}
function altRows(){const m=S.mile[S.route],as=altsHere().filter(a=>a.e1>m+2).sort((a,b)=>a.e0-b.e0);if(!as.length)return'';
  return`<div class="sec">Alternate routes ahead</div><div class="group">${as.map(a=>{const dt=altDt(a);return row({icon:icn('route',a.on?'var(--accent)':'var(--alt)'),title:`${esc(a.n)}${a.on?' <span class="tag blue">Taking</span>':''}`,sub:`${a.e0>m+1?`Turn-off in ${num(a.e0-m)} mi`:a.e0>m-1&&!a.on?'Turn-off is here':a.on&&a.e1>m?'On it now':'Past the turn-off'} · ${Math.abs(dt)<20?'about the same time':`${dt<0?'saves':'adds'} ${fDur(Math.abs(dt))}`}`,act:'alt',arg:a.i})}).join('')}</div>`}
function renderWeather(){const m=S.mile[S.route],tz=townBefore(m)[6],A=alertsAhead(),best=REC.out[0],P0=tripPlan(S.dayH||8);
  const al=ALERTS.ok===undefined?row({title:'Checking…',chev:false}):!ALERTS.ok?row({title:'Couldn\'t reach the National Weather Service',sub:navigator.onLine?'Will retry automatically.':'No connection right now.',chev:false}):A.length?A.map(a=>{const f=townNear(a.m0),t=townNear(a.m1);return row({icon:`<span class="dot" style="background:var(${sevA(a)?'--red':'--orange'});margin:0 10px"></span>`,title:esc(a.ev),sub:`${f===t?`Near ${esc(f[0])}`:`${esc(f[0])} → ${esc(t[0])}`} · ${a.m0-m<5?'here now':`in ${num(a.m0-m)} mi`}${a.ends?` · until ${fD(Date.parse(a.ends),tz).slice(0,3)} ${fT(Date.parse(a.ends),tz)}`:''}`,act:'alert',arg:a.id})}).join(''):row({icon:icn('cloud','var(--green)'),title:'No active alerts',sub:`Along the route to ${esc(townNear(Math.min(total(),m+AHEAD))[0])}`,chev:false});
  const sts=[...new Set(R().towns.filter(t=>t[2]>=m-5).map(t=>t[1]))].filter(x=>S511[x]);
  $('v-wx').innerHTML=`<header class="lt"><h1>Weather</h1><p>National Weather Service${alAt?` · checked ${fT(alAt,tz)}`:''}</p></header>
    <div class="sec">Alerts on the next ${num(Math.min(AHEAD,total()-m))} miles</div><div class="group">${al}</div>
    ${best?`<div class="sec">${ROLE==='driver'?'Where you\'ll stop':'Where she\'ll stop'}</div><div class="group">${row({icon:icn('bed','var(--green)'),title:`Tonight · ${esc(best.t[0])}`,sub:`Arriving ~${fT(best.arr,best.t[6])}`,extra:`<span class="fc" data-fc="${best.t[3]},${best.t[4]},${best.arr}">${fcText(best.t[3],best.t[4],best.arr)}</span>`,act:'stop',arg:0})}${P0.days.map((d,i)=>[d,i]).filter(([d])=>d.off>=1&&d.off<=5).map(([d,i])=>row({icon:icn('day','var(--blue)'),title:`${dayLabel(d.off)} · ${esc(d.to[0])}`,extra:`<span class="fcd" data-fd="${d.to[3]},${d.to[4]},${d.off}">${fdText(d.to[3],d.to[4],d.off)||'Forecast…'}</span>`,act:'day',arg:i})).join('')}</div><p class="foot">Later nights follow the ${S.dayH||8}-hours-a-day plan.</p>`:''}
    <div class="sec">Road conditions ahead</div><div class="group">${sts.map(x=>row({icon:icn('road','#636366'),title:`${x} · ${S511[x][0]}`,href:S511[x][1]})).join('')}</div>`;
  const b=$('wxBadge'),n=A.filter(sevA).length||A.length;b.hidden=!n;b.textContent=n}
function renderMore(){if(document.activeElement&&document.activeElement.closest('#moreBody input'))return;$('moreBody').innerHTML=`<div class="sec">This phone</div><div class="group">
    <div class="row"><span class="rt"><b>Used by</b></span><div style="width:190px">${segc('role',[['driver','Driver'],['copilot','Co-pilot']],ROLE)}</div></div>
    <button class="row chev" data-act="auto"><span class="rt"><b>Automatic check-ins</b><small>Her iPhone sends its location when Maps opens, it charges, or it connects to the van</small></span><span class="rv">${S.gps&&S.gps.src==='auto'?ago(S.gps.t):'Set up'}</span></button>
    <button class="row chev" data-act="install"><span class="rt"><b>Add to Home Screen</b><small>Opens full screen, like an app</small></span><span class="rv">${installed()?'Installed':''}</span></button>
    <div class="row"><span class="rt"><b>Live GPS</b><small>Shares this phone's location while the app is open</small></span>${sw('gpsLive',LIVE)}</div></div>
  <div class="sec">Trip</div><div class="group">${Object.entries(DATA).map(([k,r0])=>{const r=viaRoute(TRIP,k,S.via[k]);return`<button class="row" data-act="route" data-arg="${k}"><span class="rt"><b>${esc(r.name)}</b><small>${esc(r.via)}${r.alts.length?` · via ${esc(r.viaNames.join(' + '))}`:''} · ${num(r.cum[r.cum.length-1])} mi</small></span>${k===S.route?'<span class="check"></span>':''}</button>`}).join('')}
    <div class="row"><span class="rt"><b>Average speed</b></span><span class="rv">${S.speed} mph</span><span class="step"><button data-act="spd" data-arg="-1" aria-label="Slower">−</button><button data-act="spd" data-arg="1" aria-label="Faster">+</button></span></div>
    ${isDriver()?'':`<button class="row chev" data-act="setloc"><span class="rt"><b>Correct the van's position</b><small>Only if her phone hasn't checked in. Asks before changing anything.</small></span></button>`}</div>
  <p class="foot">To take an alternate road, tap it on the map or under Plan › Whole trip. Hours per day are set in Plan.</p>
  <div class="sec">People</div><div class="group"><label class="row"><span class="rt"><b>Driver</b></span><input class="inl" data-name="driver" value="${esc((S.names||{}).driver||'')}" placeholder="Her name" autocomplete="off"></label><label class="row"><span class="rt"><b>Co-pilot</b></span><input class="inl" data-name="copilot" value="${esc((S.names||{}).copilot||'')}" placeholder="Your name" autocomplete="off"></label></div>
  <div class="sec">Family page</div><div class="group"><div class="row" style="display:block"><span class="rt" style="margin-bottom:8px"><b>What family sees</b><small>${({town:'The nearest town, not the exact spot.',exact:'Exact position and trail.',delayed:'Exact position from about 45 minutes ago.',hidden:'Location is paused. Notes, photos and milestones still show.'})[S.share||'town']}</small></span>${segc('share',[['town','Town'],['exact','Exact'],['delayed','Delayed'],['hidden','Hidden']],S.share||'town')}</div><button class="row chev" data-act="sharefam"><span class="rt blue">Share with family…</span></button></div>
  <p class="foot">Family can see statuses, notes, photos, milestones and cheers, never your messages to each other. The driver decides how precise the location is.</p>
  <div class="sec">Nearby places</div><div class="group">
    <div class="row" style="display:block"><span class="rt" style="margin-bottom:8px"><b>How far off the route</b></span>${segc('npdetour',[['1','1 mi'],['3','3 mi'],['5','5 mi'],['10','10 mi']],S.np.detour)}</div>
    <div class="row" style="display:block"><span class="rt" style="margin-bottom:8px"><b>How far ahead</b></span>${segc('nprange',[['tonight','Tonight'],['tomorrow','Tomorrow'],['300','300 mi']],S.np.range)}</div>
    <div class="row" style="display:block"><span class="rt" style="margin-bottom:8px"><b>Chains</b><small>${({local:'Only local, independent places.',prefer:'Local first. Chains only where there\'s no local option nearby, marked "Chain".',all:'Everything, chains marked.'})[S.np.chains]}</small></span>${segc('npchains',[['local','Local only'],['prefer','Prefer local'],['all','Everything']],S.np.chains)}</div></div>
  <p class="foot">Pick a category on the Map (gas, coffee, books, thrift, restrooms) to see places along the route.</p>
  <div class="sec">${esc(TRIP.vehicle.replace(/^\d{4}\s+/,''))} notes</div><div class="group">${(TRIP.tips||[]).map(t=>row({title:esc(t[0]),sub:esc(t[1]),chev:false})).join('')}</div>
  <div class="sec">About</div>`}
const LAYERS=[['trail','Trail','Where the van has been'],['reach','Reach rings','How far each hour of driving gets you'],['alts','Alternate routes','Other highways that rejoin the route'],['poi','Places to see','Detours worth a stop'],['roads','All highways','Every US and interstate highway']];
const layerRows=()=>LAYERS.map(([k,t,s])=>`<div class="row"><span class="rt"><b>${t}</b><small>${s}</small></span>${sw('layer',S.show[k],k)}</div>`).join('');
function placesList(){if(!REACH||!GN)return[];const B=REACH.B,lim=B[B.length-1];return POI.map((q,i)=>({q,i,dm:REACH.dist[GN.poi[i]]})).filter(x=>isFinite(x.dm)&&x.dm<=lim*1.15).sort((a,b)=>a.dm-b.dm)}

// --- sheets
function openSheet(title,html,fn){const same=!$('sheet').hidden&&$('shT').textContent===title,top=$('shB').scrollTop;SH=fn||null;$('shT').textContent=title;$('shB').innerHTML=html;$('sheet').hidden=false;$('shB').scrollTop=same?top:0;wxCards();wxDays()}
function closeSheet(){$('sheet').hidden=true;SH=null}
function refreshSheet(){if(SH&&!$('sheet').hidden&&!(document.activeElement&&document.activeElement.closest('#sheet input')))SH()}
{let y0=null,dy=0;const sh=document.querySelector('.sheet');for(const id of['grab','shT']){const e=id==='grab'?$('grab'):document.querySelector('.shead');e.addEventListener('pointerdown',ev=>{y0=ev.clientY;dy=0;sh.style.transition='none'});}
  window.addEventListener('pointermove',ev=>{if(y0==null)return;dy=Math.max(0,ev.clientY-y0);sh.style.transform=`translateY(${dy}px)`});
  window.addEventListener('pointerup',()=>{if(y0==null)return;y0=null;sh.style.transition='transform .2s';sh.style.transform='';if(dy>90)closeSheet()})}
function sheetStop(i,tmr){const RR=tmr?TREC:REC,o=RR.out[+i];if(!o)return;const t=o.t,q=encodeURIComponent(`${t[0]}, ${t[1]}`),m=tmr?(REC.out[0]?REC.out[0].t[2]:S.mile[S.route]):S.mile[S.route];
  openSheet(`${t[0]}, ${t[1]}`,`<p><span class="tag ${+i?'':'green'}">${esc(o.k)}</span> ${esc(SZ[t[5]])}. ${esc(o.why)}</p>
  <div class="group">${row({title:'Distance',val:`${num(o.mi)} mi`,chev:false})}${row({title:'Driving time',val:fDur(o.tot),chev:false})}${tmr?row({title:'Forecast tomorrow',extra:`<span class="fcd" data-fd="${t[3]},${t[4]},1">${fdText(t[3],t[4],1)||'Loading…'}</span>`,chev:false}):row({title:'If leaving now',val:`~${fT(o.arr,t[6])}`,chev:false})+row({title:'Forecast at arrival',extra:`<span class="fc" data-fc="${t[3]},${t[4]},${o.arr}">${fcText(t[3],t[4],o.arr)||'Loading…'}</span>`,chev:false})}</div>
  <div class="btns">${+i&&!tmr?`<button class="btn fill" data-act="pick" data-arg="${i}">Make this today's stop</button>`:''}</div>
  <div class="group" style="margin-top:12px">${row({icon:icn('bed','var(--blue)'),title:'Hotels nearby',href:`https://www.google.com/maps/search/hotels+near+${q}`})}${row({icon:icn('pin','var(--green)'),title:'RV parks nearby',href:`https://www.google.com/maps/search/rv+parks+near+${q}`})}${row({icon:icn('cloud','#5ac8fa'),title:'Full forecast',href:`https://forecast.weather.gov/MapClick.php?lat=${t[3]}&lon=${t[4]}`})}</div>
  <div class="sec">On the way</div><div class="group">${hazRows(m,t[2])||row({title:'Nothing notable',chev:false})}</div>`)}
function sheetHaz(){const m=S.mile[S.route],best=REC.out[0],to=best?best.t[2]:m+300,hzs=R().hz.filter(h=>h[0]<to&&h[1]>m),sp=spotsIn(m,to);
  openSheet('On the way',`${sp.length?`<p>Crosses ${sp.map(s=>esc(s[0])+(s[4]?` (${num(s[4])} ft)`:'')).join(', ')}.</p>`:''}<div class="group">${hzs.map(h=>`<div class="row"><span class="dot" style="background:var(${h[2]==2||h[3]==2?'--red':h[4]==2?'--orange':'--green'})"></span><span class="rt"><b>${esc(townNear(h[0])[0])} → ${esc(townNear(h[1])[0])}</b><small>${['Gentle','Moderate','Steep'][h[2]]} grade · ${['low','some','high'][h[3]]} wind · ${['low','some','high'][h[4]]} snow risk</small><small style="color:var(--ink)">${esc(h[5])}</small></span></div>`).join('')}</div>
  <div class="group" style="margin-top:12px">${[...new Set(R().towns.filter(t=>t[2]>=m-5&&t[2]<=to).map(t=>t[1]))].filter(x=>S511[x]).map(x=>row({icon:icn('road','#636366'),title:`${x} road conditions`,sub:S511[x][0],href:S511[x][1]})).join('')}</div>`)}
function sheetAlert(id){const a=alertsAhead().find(x=>x.id===id);if(!a)return;const tz=townBefore(S.mile[S.route])[6],f=townNear(a.m0),t=townNear(a.m1);
  openSheet(a.ev,`<div class="group">${row({title:'Where',val:f===t?esc(f[0]):`${esc(f[0])} → ${esc(t[0])}`,chev:false})}${row({title:'Starts',val:a.m0-S.mile[S.route]<5?'Here now':`in ${num(a.m0-S.mile[S.route])} mi`,chev:false})}${a.ends?row({title:'Until',val:`${fD(Date.parse(a.ends),tz)}, ${fT(Date.parse(a.ends),tz)}`,chev:false}):''}${row({title:'Severity',val:esc(a.sev||'—'),chev:false})}</div>
  ${a.hl?`<p><b>${esc(a.hl)}</b></p>`:''}<p class="pre">${esc(String(a.desc||'').slice(0,1600))}</p>${a.ins?`<p class="pre"><b>What to do</b>\n${esc(String(a.ins).slice(0,700))}</p>`:''}`)}
function sheetAlt(i){const a=altsHere().find(x=>x.i===+i);if(!a)return;const m=S.mile[S.route],dt=altDt(a),lv=(x,l)=>a.risk[x]?`<span class="tag ${a.risk[x]==2?'red':'orange'}">${a.risk[x]==2?'High':'Some'} ${l}</span> `:'';
  const before=m<a.e0-1,cur=S.via[S.route]||[],others=a.vs.map(j=>ALTS[j].n);
  const act=a.on?(before?`<button class="btn" data-act="via" data-arg="${a.i}">Back to the main road</button>`:''):before?`<button class="btn fill" data-act="via" data-arg="${a.i}">Take this route</button>`:'';
  const why=before?(a.vs.length&&!a.on?`<p class="foot">Replaces ${esc(others.join(', '))}.</p>`:''):`<p class="foot">${a.on&&a.e1>m?'She\'s on this route now.':'The turn-off is behind the van, so this can\'t be changed now.'}</p>`;
  openSheet(a.n,`${a.on?'<p><span class="tag blue">Taking this route</span></p>':''}<p>${lv(0,'grade')}${lv(1,'wind')}${lv(2,'snow')}</p><div class="group">${row({title:'Splits off',val:esc(townNear(a.e0)[0]),chev:false})}${row({title:'Rejoins',val:esc(townNear(a.e1)[0]),chev:false})}${row({title:'Turn-off',val:a.e0>m?`in ${num(a.e0-m)} mi`:'passed',chev:false})}${row({title:'Distance',val:`${num(a.mi)} mi vs ${num(a.main)}`,chev:false})}${row({title:'Time',val:Math.abs(dt)<20?'About the same':`${dt<0?'Saves':'Adds'} ${fDur(Math.abs(dt))}`,chev:false})}</div>
  <p>${esc(a.note)}</p><div class="btns">${act}<button class="btn${act?'':' fill'}" data-act="altmap" data-arg="${i}">${S.alt===+i?'Hide on map':'Show on map'}</button></div>${why}`)}
function sheetDay(i){i=+i;const d=tripPlan(S.dayH||8).days[i];if(!d)return;const o=d.off;const q=encodeURIComponent(`${d.to[0]}, ${d.to[1]}`);
  openSheet(`${dayLabel(o)}${o>1?'':' · '+dayDate(o)}`,`<div class="group">${row({title:'From',val:esc(d.from[0]),chev:false})}${row({title:'To',val:`${esc(d.to[0])}, ${d.to[1]}`,chev:false})}${row({title:'Distance',val:`${num(d.mi)} mi`,chev:false})}${row({title:'Driving',val:fDur(d.tot),chev:false})}${row({title:'Forecast',extra:`<span class="fcd" data-fd="${d.to[3]},${d.to[4]},${o}">${fdText(d.to[3],d.to[4],o)||(o>6?'Too far out to forecast':'Loading…')}</span>`,chev:false})}</div>
  ${d.hz.length?`<p>Crosses ${d.hz.map(s=>esc(s[0])+(s[4]?` (${num(s[4])} ft)`:'')).join(', ')}.</p>`:''}
  <div class="group" style="margin-top:12px">${row({icon:icn('bed','var(--blue)'),title:`Hotels in ${esc(d.to[0])}`,href:`https://www.google.com/maps/search/hotels+near+${q}`})}${row({icon:icn('pin','var(--green)'),title:'RV parks nearby',href:`https://www.google.com/maps/search/rv+parks+near+${q}`})}</div>`)}
function sheetPlaces(){const L=placesList(),B=REACH?REACH.B:[];openSheet('Places within reach',L.length?`<p>Drive times from the van, within the ${fH(hrsLeft())} left today.</p><div class="group">${L.map(x=>{const k=B.findIndex(b=>b>=x.dm);return row({icon:`<span class="icn" style="background:${k<0?'#8e8e93':bc(k,B.length)}">${k<0?'+':k+1}h</span>`,title:esc(x.q[0]),sub:`${esc(x.q[3])} · ${fDur(x.dm)} away`,href:`https://www.google.com/maps/dir/?api=1&destination=${x.q[1]},${x.q[2]}`})}).join('')}</div>`:'<p>Nothing on the list is within today\'s hours. Add hours or move the van.</p>')}
function sheetLayers(){openSheet('Map layers',`<div class="group">${layerRows()}</div><div class="legend"><span><i style="background:var(--route)"></i>Route ahead</span><span><i style="background:var(--done)"></i>Driven</span><span><i class="glow"></i>Steep or windy</span><span><i class="dots" style="color:var(--alt)"></i>Alternate road</span><span><i class="pin"></i>Tonight's stop</span><span><i style="background:var(--orange);opacity:.35;height:8px"></i>Weather alert</span><span><i style="background:linear-gradient(90deg,#5b21b6,#d946ef)"></i>Reach by hour</span></div>${placesList().length?`<div class="group">${row({icon:icn('star','var(--purple)'),title:'Places within reach',val:String(placesList().length),act:'places'})}</div>`:''}`,sheetLayers)}
function sheetSetLoc(){const I=posInfo(),ts=R().towns,ix=ts.indexOf(townNear(I.m));
  const drv=isDriver();openSheet(drv?'Where is the van?':'Correct the van\'s position',`<p style="margin-top:0">${esc(I.place)} · ${esc(I.sub)}</p>
  ${drv?`<button class="btn fill big" data-act="gpsNow" style="width:100%">Use this phone's location</button>`:'<p class="foot" style="margin:0 4px">Only needed if her phone hasn\'t checked in and you know where she is. Every change asks first.</p>'}
  <div class="sec">Tap a town</div><div class="chips">${ts.slice(Math.max(0,ix-2),Math.max(0,ix-2)+10).map(t=>`<button class="chip${t===townNear(I.m)&&Math.abs(t[2]-I.m)<4?' cur':''}" data-act="ci" data-arg="${ts.indexOf(t)}">${esc(t[0])}${t[2]>I.m+3?`<small>+${num(t[2]-I.m)}</small>`:''}</button>`).join('')}</div>
  <div class="sec">Paste coordinates or a map link</div><form id="geo" style="display:flex;gap:8px"><input class="field" id="geoIn" placeholder="35.19, -111.65" autocomplete="off" aria-label="Coordinates, map link or town"><button class="btn fill" style="flex:none" type="submit">Set</button></form>
  <div class="sec">Any town</div><select class="field" id="town">${ts.map((t,i)=>`<option value="${i}"${i===ix?' selected':''}>${esc(t[0])}, ${t[1]}</option>`).join('')}</select>
  ${drv?`  <div class="sec"><span>Exact mile</span><span id="mileLbl">mile ${num(I.m)} of ${num(I.end)}</span></div><input type="range" id="mile" min="0" max="${Math.round(I.end)}" step="1" value="${Math.round(I.m)}" aria-label="Mile along the route">
  <p class="foot">Dragging the van on the map works too.</p>`:''}`,sheetSetLoc)}

// --- tabs and rendering
function showTab(t){if(!$('v-'+t))t='home';TAB=t;LS.set('tab',t);for(const v of document.querySelectorAll('.view'))v.classList.toggle('on',v.dataset.tab===t);
  for(const b of document.querySelectorAll('.tabbar [data-go]'))b.toggleAttribute('aria-current',b.dataset.go===t),b.dataset.go===t&&b.setAttribute('aria-current','page');
  if(t==='map')requestAnimationFrame(()=>{const W=svg.clientWidth,Hh=svg.clientHeight;if(!mapShown&&W){mapShown=true;focusVan()}else if(vb&&W){const c=ctr();vb.h=vb.w*Hh/W;vb.y=c[1]-vb.h/2;apply();keepVan()}});
  wxCards();wxDays()}
let TREC={out:[]};
function update(full){REC=recs();{const b=REC.out[0];TREC=recs(b?b.t[2]:S.mile[S.route],S.dayH||8,null,'tomorrow')}if(NPCAT)setTimeout(()=>npLoad(),0);renderHome();renderPlan();renderWeather();renderMore();renderJournal();renderMapBits();updatePub();{const n=unreadMsgs().length+unreadCheers().length,b=$('jrBadge');b.hidden=!n;b.textContent=n}wxCards();wxDays();wxAlerts();scheduleReach();keepVan();drawOverlay()}
function header(){document.title=`${TRIP.title} · Roofoos Travel`;$('homeLbl').textContent=ROLE==='driver'?'Drive':'Home'}
function renderExtra(){renderMapBits();refreshSheet()}
function setVia(list){const p=ptAt(S.mile[S.route]);S.via={...S.via,[S.route]:validVia(TRIP,S.route,list)};S.alt=-1;
  // the van is before the change, so its mile stays; snap only if it somehow isn't
  {const m=S.mile[S.route],[x,y]=P(p),q=ptAt(m);if(hv(p[0],p[1],q[0],q[1])>1)S.mile[S.route]=snap(x,y)}
  rkey='';ALERTS=[];alAt=0;NP.key='';base();update(true);save();closeSheet();toast(R().alts.length?`Route: ${R().viaNames.join(' + ')}.`:'Back on the main road.')}
function setRoute(k){const old=S.route;if(k===old||!DATA[k])return;const t=townNear(S.mile[old]);S.route=k;S.alt=-1;const same=DATA[k].towns.find(x=>x[0]===t[0]);if(same&&!S.mile[k])S.mile[k]=same[2];rkey='';ALERTS=[];alAt=0;base();focusVan();update(true);save()}
const moved=()=>{S.posAt=Date.now()};
const estMile=()=>{const m=S.mile[S.route],dt=Date.now()-(S.posAt||0);if(!S.drv||!S.posAt||dt<20*60e3)return m;const cap=REC&&REC.out[0]&&REC.out[0].t[2]>m?REC.out[0].t[2]:total();return Math.min(cap,m+Math.min(10,dt/H)*S.speed)};
function checkIn(mile,msg,ll,src){const prev=S.mile[S.route];markDay(prev);S.mile[S.route]=Math.max(0,Math.min(total(),mile));milestones(prev,S.mile[S.route]);moved();const p=ll||ptAt(S.mile[S.route]);sendPos({t:Date.now(),lon:p[0],lat:p[1],mile:S.mile[S.route],src:src||'manual'});FOLLOW=true;save();update();refreshSheet();if(msg)toast(msg)}
function parseLoc(t){t=String(t||'');let m=t.match(/@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/)||t.match(/[?&](?:q|ll|query|destination|sll)=(-?\d{1,2}\.\d+)(?:,|%2C)\s*(-?\d{1,3}\.\d+)/i)||t.match(/(-?\d{1,2}\.\d{2,})\s*[, ]\s*(-?\d{1,3}\.\d{2,})/);
  if(m){let la=+m[1],lo=+m[2];if(lo>0&&lo<130)lo=-lo;if(la>24&&la<50&&lo<-66&&lo>-125)return[lo,la]}
  m=t.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*([\d.]+)?["″]?\s*N[\s,]+(\d{2,3})°\s*(\d{1,2})['′]\s*([\d.]+)?["″]?\s*W/i);
  if(m)return[-(+m[4]+m[5]/60+(+m[6]||0)/3600),+m[1]+m[2]/60+(+m[3]||0)/3600];return null}
document.addEventListener('submit',e=>{if(e.target.id!=='geo')return;e.preventDefault();const v=$('geoIn').value.trim(),q=parseLoc(v);
  if(!q){const t=R().towns.find(x=>v&&x[0].toLowerCase().startsWith(v.toLowerCase()));if(t){moveVan(`${t[0]}, ${t[1]}`,()=>checkIn(t[2],`Van set to ${t[0]}.`,[t[4],t[3]],'town'));return}toast('Couldn\'t read that. Try coordinates like 35.19, -111.65, a map link that contains them, or a town name.');return}
  const[x,y]=P(q),mi=snap(x,y),off=hv(q[0],q[1],...ptAt(mi));moveVan(`near ${townNear(mi)[0]} (mile ${num(mi)})`,()=>checkIn(mi,off>15?`That spot is ${num(off)} mi off the route, so the van is on the nearest point of it.`:'Van set from coordinates.',q,'paste'))});
document.addEventListener('input',e=>{if(e.target.id==='mile'){S.mile[S.route]=+e.target.value;$('mileLbl').textContent=`mile ${num(+e.target.value)} of ${num(total())}`;renderMapBits();drawOverlay()}});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset&&t.dataset.name){S.names={...(S.names||{}),[t.dataset.name]:t.value.trim().slice(0,40)};save();update();return}if(t.id==='mile')checkIn(S.mile[S.route],'Van moved.',null,'mile');else if(t.id==='town'){const x=R().towns[+t.value];moveVan(`${x[0]}, ${x[1]}`,()=>checkIn(x[2],`Van set to ${x[0]}.`,[x[4],x[3]],'town'))}});
function askRole(){if(!ROLE)$('role').hidden=false}
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g){e.preventDefault();showTab(g.dataset.go);if(!$('sheet').hidden&&g.closest('#sheet'))closeSheet();return}
  const b=e.target.closest('[data-act],[data-role]');if(!b)return;if(b.dataset.role){ROLE=b.dataset.role;LS.set('role',ROLE);$('role').hidden=true;header();update();if(!LS.get('helpSeen',false))sheetHelp();return}
  const a=b.dataset.act,v=b.dataset.arg;
  switch(a){
    case'close':closeSheet();break;
    case'setloc':sheetSetLoc();break;case'layers':sheetLayers();break;case'places':sheetPlaces();break;
    case'gpsNow':gpsNow();break;case'gpsLive':gpsLiveToggle();refreshSheet();break;
    case'drv':S.drv=v==='1';moved();save();update();refreshSheet();break;
    case'ci':{const t=R().towns[+v];moveVan(`${t[0]}, ${t[1]}`,()=>checkIn(t[2],`Checked in at ${t[0]}.`,[t[4],t[3]],'town'));break}
    case'confirm':{const f=CONFIRM;CONFIRM=null;closeSheet();if(f)f();break}
    case'hrs':S.hrsSet={day:dayOf(Date.now()),v:Math.min(16,Math.max(0,Math.round((hrsLeft()+ +v)*2)/2))};save();update();break;
    case'hrsauto':S.hrsSet=null;save();update();break;
    case'dayh':S.dayH=Math.min(14,Math.max(1,Math.round(((S.dayH||8)+ +v)*2)/2));save();update();break;
    case'tstop':sheetStop(v,true);break;
    case'spd':S.speed=Math.min(85,Math.max(30,S.speed+ +v));save();update();break;
    case'pace':S.dayH=+v;save();update();break;
    case'planseg':PLANSEG=v;renderPlan();wxDays();break;
    case'plantrip':PLANSEG='trip';showTab('plan');renderPlan();wxDays();break;
    case'stop':sheetStop(v);break;case'haz':sheetHaz();break;case'alert':sheetAlert(v);break;case'alt':sheetAlt(v);break;case'day':sheetDay(v);break;
    case'pick':{const o=REC.out[+v];if(o){S.hrsSet={day:dayOf(Date.now()),v:Math.max(.5,Math.ceil(o.tot/6+.01)/10)};save();update();closeSheet();toast(`Today's stop: ${o.t[0]}.`)}break}
    case'via':{const a=altsHere().find(x=>x.i===+v);if(!a)break;const cur=S.via[S.route]||[],nx=a.on?cur.filter(j=>j!==a.i):[...cur.filter(j=>!clash(ALTS[j],a)),a.i];
      const total0=total(),r1=viaRoute(TRIP,S.route,nx),d=r1.cum[r1.cum.length-1]-total0;
      confirmSheet(a.on?'Back to the main road?':`Take ${a.n}?`,`${a.on?`The trip goes back to the main road between ${esc(townNear(a.e0)[0])} and ${esc(townNear(a.e1)[0])}.`:`The trip follows ${esc(a.n)} from ${esc(townNear(a.e0)[0])} to ${esc(townNear(a.e1)[0])}.`} The trip becomes ${num(Math.abs(d))} mi ${d<0?'shorter':'longer'}. Stops, times, the map and the family page all change.`,a.on?'Use the main road':'Take this route',()=>setVia(nx));break}
    case'altmap':{const i=+v;S.alt=S.alt===i?-1:i;if(S.alt>=0)S.show.alts=true;drawAlts();save();closeSheet();if(S.alt>=0){const al=ALTS[i];let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const q of al.line){const[x,y]=P(q);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}showTab('map');requestAnimationFrame(()=>{const W=svg.clientWidth||400,Hh=svg.clientHeight||600,ar=W/Hh;let w=Math.max((x1-x0)*1.4+.5,((y1-y0)*1.4+.5)*ar);FOLLOW=false;vb={x:(x0+x1)/2-w/2,y:(y0+y1)/2-w/ar/2,w,h:w/ar};apply();renderMapBits()})}update();break}
    case'role':ROLE=v;LS.set('role',ROLE);header();update();break;
    case'status':{const st=STX[v];S.status={k:v,t:Date.now()};S.drv=v==='road';moved();save();update();addPost({kind:'status',text:v},true);if(v==='fuel')sheetExpense('gas','Gas / food stop','Skip');else if(v==='night')sheetExpense('lodging','Done for the night','Skip');else toast(st[1]);break}
    case'mood':case'energy':{const md={...(S.mood||{})};if(a==='mood')md.v=+v;else md.e=+v;const lastT=md.t||0;md.t=Date.now();S.mood=md;save();update();clearTimeout(window.__mt);window.__mt=setTimeout(()=>{if(Date.now()-lastT>15*60e3||a==='energy')addPost({kind:'mood',mood:md.v||3,energy:md.e||null},true)},2500);if(md.e===1&&a==='energy')toast('Noted. Your co-pilot will see you\'re tired.');break}
    case'compose':sheetCompose(v);break;case'ck':{if(v==='expense'){sheetExpense('gas');break}const keep=$('ctext')?$('ctext').value:'';CK=v;sheetCompose.draw();$('ctext').value=keep;break}
    case'quick':$('ctext').value=v;break;case'send':sendCompose();break;
    case'post':{const p=POSTS.find(x=>String(x.id)===String(v));if(p&&p.kind==='expense'&&!String(p.id).startsWith('local'))sheetExpense(null,null,null,v);else sheetPost(v);break}
    case'postdel':confirmSheet('Delete this?','It disappears for everyone, including the family page.','Delete',()=>(async()=>{try{await api('posts/delete',{method:'POST',body:JSON.stringify({id:+v})});POSTS=POSTS.filter(p=>String(p.id)!==String(v));closeSheet();renderPostsUI();toast('Deleted.')}catch(e){toast('Couldn\'t delete right now.')}})(),true);break;
    case'speak':{const p=POSTS.find(x=>String(x.id)===String(v));if(p)speak(`${p.kind==='msg'?'Message from '+roleName(p.role)+'. ':''}${p.text||''}`);break}
    case'seen':markSeen();break;
    case'jfilter':JFILTER=v;renderJournal();break;
    case'share':S.share=v;save();update();refreshSheet();toast(({town:'Family sees the nearest town.',exact:'Family sees the exact position.',delayed:'Family sees where you were about 45 minutes ago.',hidden:'Location hidden from family.'})[v]);break;
    case'sharefam':sheetShare();break;case'famcopy':famCopy();break;case'famshare':famShare();break;case'diag':copyDiag();break;
    case'help':sheetHelp();break;
    case'npcat':NPCAT=NPCAT===v?null:v;LS.set('npcat',NPCAT);NP={key:'',list:[],loading:false,err:false};renderMapBits();drawOverlay();npLoad();break;
    case'nplist':if(NP.err)npLoad(true);else sheetNP();break;case'npone':sheetNPOne(v);break;case'nprefresh':npLoad(true);break;
    case'npdetour':S.np={...S.np,detour:+v};save();update();break;case'nprange':S.np={...S.np,range:v};save();update();break;case'npchains':S.np={...S.np,chains:v};save();update();break;
    case'install':if(INSTALL&&b.closest('#sheet')){INSTALL.prompt();INSTALL.userChoice.finally(()=>{INSTALL=null;closeSheet();renderMore()})}else sheetInstall();break;
    case'auto':sheetAuto();break;case'autocopy':(async()=>{try{await navigator.clipboard.writeText($('autoUrl').value);toast('Link copied. Paste it into Get Contents of URL.')}catch(e){$('autoUrl').select();toast('Select the link and copy it.')}})();break;
    case'xk':XK=v;sheetExpense.draw();break;case'xsave':saveExpense();break;case'xadd':sheetExpense('gas');break;case'xedit':sheetExpense(null,null,null,v);break;case'xlist':JFILTER='spend';renderJournal();showTab('jr');break;
    case'route':if(v!==S.route)confirmSheet('Switch route?',`Switch the trip to <b>${esc(DATA[v].name)}</b> (${esc(DATA[v].via)})? The plan, map and family page all change to it.`,'Switch route',()=>setRoute(v));break;
    case'layer':S.show[v]=!S.show[v];save();({roads:drawRoads,reach:drawReach,alts:drawAlts,trail:drawTrail})[v]?.();update();refreshSheet();break;
  }});
document.getElementById('zvan').onclick=()=>{FOLLOW=true;focusVan();renderMapBits()};
document.getElementById('zfit').onclick=()=>{FOLLOW=false;fit(0,total());renderMapBits()};
const focusVan=()=>{const m=S.mile[S.route];fit(Math.max(0,m-40),Math.min(total(),m+(REC&&REC.reach||400)+60))};
setInterval(()=>{if(!mode&&$('sheet').hidden)update()},60e3);

// ---------- journal: statuses, mood, notes, photos, messages, cheers, milestones ----------
const STATUSES=[['road','On the road','var(--blue)'],['fuel','Gas / food','var(--orange)'],['rest','Resting','#5ac8fa'],['night','Done for the night','var(--purple)'],['wx','Weather hold','var(--red)'],['ok','All good','var(--green)']];
const STX=Object.fromEntries(STATUSES.map(s=>[s[0],s]));
const MOODS=['😫','🙁','😐','🙂','😄'],ENERGY=[['3','Fresh'],['2','OK'],['1','Tired']];
const STN={CA:'California',NV:'Nevada',UT:'Utah',WY:'Wyoming',NE:'Nebraska',IA:'Iowa',SD:'South Dakota',AZ:'Arizona',NM:'New Mexico',TX:'Texas',OK:'Oklahoma',KS:'Kansas',MO:'Missouri'};
let POSTS=LS.get(TRIP_ID+':posts',[]),pBusy=false,JFILTER='all',PQ=LS.get(TRIP_ID+':pq',[]);
const myName=()=>((S.names||{})[ROLE]||(ROLE==='driver'?'Driver':'Co-pilot'));
const roleName=r=>r==='family'?'Family':((S.names||{})[r]||(r==='driver'?'Driver':'Co-pilot'));
async function pullPosts(){if(!KEY||pBusy)return;pBusy=true;try{POSTS=await (await api('posts')).json();LS.set(TRIP_ID+':posts',POSTS.slice(0,300));renderPostsUI()}catch(e){}finally{pBusy=false}}
setInterval(()=>{if(KEY&&document.visibilityState==='visible'){pullPosts();flushPQ()}},20e3);
async function addPost(p,quiet){const m=S.mile[S.route],pt=ptAt(m),g=S.gps&&Date.now()-S.gps.t<30*60e3?S.gps:null;
  const post={t:Date.now(),who:myName(),role:ROLE||'copilot',mile:Math.round(m*10)/10,lat:g?g.lat:pt[1],lon:g?g.lon:pt[0],...p};
  if(!post.photo){POSTS.unshift({...post,id:'local'+post.t,pending:true});renderPostsUI()}
  try{const r=await (await api('posts',{method:'POST',body:JSON.stringify(post)})).json();if(!quiet&&p.kind!=='milestone')toast(post.kind==='msg'?'Message sent.':post.kind==='photo'?'Photo posted.':'Posted.');pullPosts();return r}
  catch(e){if(e.message==='auth')return;if(post.photo){toast(e.detail||'Couldn\'t upload the photo. Try again with a connection.');throw e}PQ.push(post);LS.set(TRIP_ID+':pq',PQ);if(!quiet)toast('No signal. It will post when you\'re back online.')}}
async function flushPQ(){if(!PQ.length||!KEY)return;const q=PQ.slice();PQ=[];LS.set(TRIP_ID+':pq',PQ);for(const p of q){try{await api('posts',{method:'POST',body:JSON.stringify(p)})}catch(e){PQ.push(p)}}LS.set(TRIP_ID+':pq',PQ);pullPosts()}
window.addEventListener('online',()=>flushPQ());
const IMG={};
async function photoURL(id,thumb){const k=id+(thumb?'t':'f');if(IMG[k])return IMG[k];const r=await fetch(`api/photo?trip=${encodeURIComponent(TRIP_ID)}&id=${id}${thumb?'&s=thumb':''}`,{headers:{authorization:'Bearer '+KEY}});if(!r.ok)throw new Error('photo');return IMG[k]=URL.createObjectURL(await r.blob())}
function fillPhotos(root){for(const im of (root||document).querySelectorAll('img[data-photo]')){if(im.src)continue;photoURL(+im.dataset.photo,im.dataset.size!=='full').then(u=>{im.src=u}).catch(()=>{})}}
async function shrink(file,max,q){const bmp=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>null);let w,h,src;
  if(bmp){w=bmp.width;h=bmp.height;src=bmp}else{src=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=URL.createObjectURL(file)});w=src.naturalWidth;h=src.naturalHeight}
  const k=Math.min(1,max/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);c.getContext('2d').drawImage(src,0,0,c.width,c.height);
  for(let qq=q;qq>.35;qq-=.1){const d=c.toDataURL('image/jpeg',qq);if(d.length*.75<(max>800?700e3:60e3))return d}return c.toDataURL('image/jpeg',.35)}

// --- unread messages and cheers for this phone
const lastSeen=()=>((S.seen||{})[ROLE]||0);
const unreadMsgs=()=>POSTS.filter(p=>p.kind==='msg'&&p.role!==ROLE&&p.t>lastSeen()&&!p.pending);
const unreadCheers=()=>ROLE==='driver'?POSTS.filter(p=>p.kind==='cheer'&&p.t>lastSeen()):[];
function markSeen(){S.seen={...(S.seen||{}),[ROLE]:Date.now()};save();update()}
function speak(t){try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.rate=1;speechSynthesis.speak(u)}catch(e){toast('Read-aloud isn\'t available here.')}}
function bannerHTML(){const m=unreadMsgs(),c=unreadCheers();if(!m.length&&!c.length)return'';const moving=S.gps&&S.gps.spd>8&&Date.now()-S.gps.t<5*60e3&&ROLE==='driver';
  const last=m[0];return`<div class="card banner">${last?`<div class="lbl">Message from ${esc(roleName(last.role))} · ${ago(last.t)}</div><p class="msgbig">${moving?'New message: read it when you\'re stopped, or tap Read aloud.':esc(last.text)}</p>`:''}
  ${c.length?`<p class="cheers">${c.slice(0,6).map(x=>esc(x.emoji||'❤️')).join(' ')} ${c.length} new cheer${c.length>1?'s':''} from ${esc([...new Set(c.map(x=>x.who||'Family'))].slice(0,3).join(', '))}</p>`:''}
  <div class="btns">${last?`<button class="btn" data-act="speak" data-arg="${last.id}">Read aloud</button><button class="btn" data-act="compose" data-arg="msg">Reply</button>`:'<button class="btn" data-go="jr">See them</button>'}<button class="btn fill" data-act="seen">Got it</button></div></div>`}

// --- driver status + mood card
function statusCard(){const st=S.status||{},md=S.mood||{};return`<div class="sec">How's it going?</div><div class="card">
  <div class="stgrid">${STATUSES.map(([k,l,c])=>`<button class="stbtn${st.k===k?' on':''}" data-act="status" data-arg="${k}" style="--c:${c}">${l}</button>`).join('')}</div>
  <div class="moods">${MOODS.map((e,i)=>`<button class="mood${md.v===i+1?' on':''}" data-act="mood" data-arg="${i+1}" aria-label="Mood ${i+1} of 5">${e}</button>`).join('')}</div>
  <div style="margin-top:10px">${segc('energy',ENERGY,String(md.e||''))}</div>
  <div class="qact"><button data-act="compose" data-arg="note">${IC.note||''}<span>Note</span></button><button data-act="compose" data-arg="photo">${IC.photo||''}<span>Photo</span></button><button data-act="xadd">${IC.money||''}<span>Expense</span></button></div></div>`}
function driverLine(){const st=S.status,md=S.mood;if(!st&&!md)return'';const parts=[];if(st&&STX[st.k])parts.push(`${STX[st.k][1]} · ${ago(st.t)}`);if(md&&md.v)parts.push(MOODS[md.v-1]);if(md&&md.e)parts.push(`energy ${ENERGY.find(x=>+x[0]===md.e)[1].toLowerCase()}`);
  return`<p class="dline${md&&md.e===1?' tired':''}">${esc(roleName('driver'))}: ${esc(parts.join(' · '))}${md&&md.e===1&&Date.now()-md.t<3*H?' · <b>consider an earlier stop</b>':''}</p>`}

// --- journal tab
function postHTML(p){const tz=townBefore(p.mile||S.mile[S.route])[6],where=p.mile!=null?` · near ${esc(townNear(p.mile)[0])}`:'',time=`${fT(p.t,tz)}${where}`,who=esc(p.who||roleName(p.role));
  const k=p.kind;let body='';
  if(k==='status'){const s=STX[p.text]||['',p.text,'var(--blue)'];body=`<div class="pi"><span class="dot" style="background:${s[2]}"></span><span><b>${esc(s[1])}</b><small>${who} · ${time}</small></span></div>`}
  else if(k==='mood')body=`<div class="pi"><span class="emo">${MOODS[(p.mood||3)-1]}</span><span><b>${who} feels ${['rough','meh','okay','good','great'][(p.mood||3)-1]}${p.energy?` · energy ${ENERGY.find(x=>+x[0]===p.energy)[1].toLowerCase()}`:''}</b><small>${time}</small></span></div>`;
  else if(k==='expense'){const c=XC[p.cat]||XC.other;body=`<div class="pi"><span class="emo">${c[2]}</span><span><b>${money(p.amount||0)} · ${c[1]}${p.qty?` · ${p.qty} gal`:''}</b><small>${who} · ${time} · only you two${p.text?` · ${esc(p.text)}`:''}</small></span></div>`}
  else if(k==='milestone')body=`<div class="pi"><span class="emo">🏁</span><span><b>${esc(p.text)}</b><small>${time}</small></span></div>`;
  else if(k==='cheer')body=`<div class="pi"><span class="emo">${esc(p.emoji||'❤️')}</span><span><b>${who}${p.text?`: ${esc(p.text)}`:' sent a cheer'}</b><small>${fT(p.t,tz)}</small></span></div>`;
  else if(k==='msg')body=`<div class="bub ${p.role===ROLE?'me':''}"><small>${who} · ${fT(p.t,tz)} · only you two</small>${esc(p.text)}</div>`;
  else body=`${p.photo?`<img data-photo="${p.photo}" data-size="thumb" alt="Photo from ${who}" class="ph">`:''}${p.text?`<p class="nt">${esc(p.text)}</p>`:''}<small class="pm">${who} · ${time}</small>`;
  return`<button class="post k-${k}${p.pending?' pend':''}" data-act="post" data-arg="${p.id}">${body}</button>`}
function renderJournal(){const L=JFILTER==='spend'?[]:POSTS.filter(p=>JFILTER==='all'||(JFILTER==='msg'?p.kind==='msg':p.kind==='photo'||p.kind==='note'));let html='',day='';
  for(const p of L){const tz=townBefore(p.mile||S.mile[S.route])[6],d=fD(p.t,tz);if(d!==day){day=d;html+=`<div class="sec">${d===fD(Date.now(),tz)?'Today':d}</div>`}html+=postHTML(p)}
  $('v-jr').innerHTML=`<header class="lt row0"><h1>Journal</h1><button class="fab plus" ${JFILTER==='spend'?'data-act="xadd" aria-label="Add an expense"':`data-act="compose" data-arg="${JFILTER==='msg'?'msg':'note'}" aria-label="New post"`}><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></header>
  <div style="margin:6px 0 4px">${segc('jfilter',[['all','All'],['notes','Notes'],['msg','Messages'],['spend','Spending']],JFILTER)}</div>
  ${JFILTER==='spend'?spendView():html||`<div class="card empty"><p>Nothing yet. ${ROLE==='driver'?'Tap a status on the Drive screen, or add a note or photo.':'Statuses, notes, photos and cheers show up here as they come in.'}</p></div>`}`;fillPhotos($('v-jr'))}
function renderPostsUI(){renderJournal();renderHome();if(PLANSEG==='trip')renderPlan();const n=unreadMsgs().length+unreadCheers().length,b=$('jrBadge');b.hidden=!n;b.textContent=n}

// --- compose sheet
let CK='note',PHOTO=null;
function sheetCompose(kind){CK=kind||'note';PHOTO=null;const draw=()=>{const isMsg=CK==='msg';$('shT').textContent=isMsg?`Message ${ROLE==='driver'?roleName('copilot'):roleName('driver')}`:CK==='photo'?'Add a photo':'Write a note';
  $('shB').innerHTML=`${segc('ck',[['note','Note'],['photo','Photo'],['msg','Message'],['expense','Expense']],CK)}
  ${CK==='photo'?`<label class="pick"><input type="file" accept="image/*" id="phIn" hidden><span id="phPrev">${PHOTO?`<img src="${PHOTO.full}" alt="Selected photo">`:'Choose or take a photo'}</span></label>`:''}
  <textarea class="field area" id="ctext" maxlength="2000" placeholder="${isMsg?'Only the two of you can see messages':CK==='photo'?'Add a caption (optional)':'What\'s happening? Family can see notes.'}"></textarea>
  ${isMsg?`<div class="chips">${(ROLE==='driver'?['All good','Stopping for gas','Taking a break','Done for tonight','Call me when you can']:['Storm ahead — stay put tonight','How are you feeling?','Take a break soon','Call me when you can','Drive safe'])
    .map(t=>`<button class="chip" data-act="quick" data-arg="${esc(t)}">${esc(t)}</button>`).join('')}</div>`:''}
  <button class="btn fill big" data-act="send" style="width:100%;margin-top:12px">${isMsg?'Send':'Post'}</button><p class="foot">${isMsg?'Messages stay between driver and co-pilot.':'Shows on the family page with an approximate place.'}</p>`};
  openSheet('',' ');draw();SH=null;sheetCompose.draw=draw}
document.addEventListener('change',async e=>{if(e.target.id!=='phIn'||!e.target.files[0])return;const f=e.target.files[0];$('phPrev').textContent='Preparing…';
  try{const keep=$('ctext').value;PHOTO={full:await shrink(f,1600,.8),thumb:await shrink(f,480,.7)};sheetCompose.draw();$('ctext').value=keep}catch(err){$('phPrev').textContent='Couldn\'t read that photo. Try another.'}});
async function sendCompose(){const text=$('ctext').value.trim();
  if(CK==='photo'&&!PHOTO)return toast('Choose a photo first.');if(CK!=='photo'&&!text)return toast('Write something first.');
  const btn=document.querySelector('#shB [data-act=send]');btn.disabled=true;btn.textContent='Sending…';
  try{await addPost({kind:CK,text,photo:CK==='photo'?PHOTO:undefined});closeSheet()}catch(e){btn.disabled=false;btn.textContent='Try again'}}
function sheetPost(id){const p=POSTS.find(x=>String(x.id)===String(id));if(!p)return;const tz=townBefore(p.mile||S.mile[S.route])[6];
  openSheet(p.kind==='expense'?'Expense':p.kind==='msg'?'Message':p.kind==='photo'?'Photo':p.kind==='cheer'?'Cheer':p.kind==='milestone'?'Milestone':'Journal entry',
  `${p.photo?`<img data-photo="${p.photo}" data-size="full" class="phfull" alt="Photo">`:''}<div class="card" style="margin-top:8px">${postHTML(p).replace(/^<button[^>]*>|<\/button>$/g,'')}</div>
  <div class="group" style="margin-top:12px">${row({title:'When',val:`${fD(p.t,tz)}, ${fT(p.t,tz)}`,chev:false})}${p.mile!=null?row({title:'Where',val:`Mile ${num(p.mile)} · near ${esc(townNear(p.mile)[0])}`,chev:false}):''}</div>
  ${p.text&&p.kind!=='status'?`<div class="btns"><button class="btn" data-act="speak" data-arg="${p.id}">Read aloud</button></div>`:''}
  ${String(p.id).startsWith('local')?'':`<div class="group" style="margin-top:12px"><button class="row" data-act="postdel" data-arg="${p.id}"><span class="rt red">Delete</span></button></div>`}`);fillPhotos($('shB'))}

// --- milestones (deduped on the server by key, so both phones can report them)
function milestones(prev,next){if(next-prev<=0||next-prev>400)return;const r=R(),k=S.route,out=[];
  const s0=townBefore(prev)[1],s1=townBefore(next)[1];if(s0!==s1)out.push([`state:${k}:${s1}`,`Crossed into ${STN[s1]||s1}`]);
  const half=total()/2;if(prev<half&&next>=half)out.push([`half:${k}`,'Halfway there']);
  for(const s of r.spots)if(s[1]>prev&&s[1]<=next&&s[4]>=6000)out.push([`spot:${k}:${s[0]}`,`Over ${s[0]}, ${num(s[4])} ft`]);
  if(prev<total()-3&&next>=total()-3)out.push([`arrive:${k}`,`Made it to ${r.towns[r.towns.length-1][0]}`]);
  for(const[mkey,text]of out)addPost({kind:'milestone',text,mkey},true)}

// --- what the family page reads from the shared state
function updatePub(){if(!REC||!REC.out[0])return;const p=tripPlan(S.dayH||8),n=p.days.length,A=alertsAhead();
  const pub={tonight:REC.out[0].t[0],arrive:n?dayDate(p.days[n-1].off):'',wx:A.length?`${A[0].ev} ${townNear(A[0].m0)===townNear(A[0].m1)?'near '+townNear(A[0].m0)[0]:`${townNear(A[0].m0)[0]} → ${townNear(A[0].m1)[0]}`}`:''};
  if(!same(pub,S.pub||{})){S.pub=pub;save()}}

// ---------- expenses: private journal entries with an amount ----------
const XCAT=[['gas','Gas','⛽'],['food','Food','🍔'],['lodging','Lodging','🛏️'],['other','Other','🧾']],XC=Object.fromEntries(XCAT.map(c=>[c[0],c]));
const money=n=>'$'+(Math.round(n*100)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const dec=v=>{const n=parseFloat(String(v||'').replace(/[$,\s]/g,''));return isFinite(n)?n:NaN};
let XK='gas',XE=null;   // XE: the expense being edited (null when adding)
const dtVal=t=>{const d=new Date(t);return new Date(t-d.getTimezoneOffset()*6e4).toISOString().slice(0,16)};
// where the van was at a past time: nearest trail point, else the nearest post with a mile
function mileAt(t){let best=null,bd=3*H;for(const p of TRAIL){const d=Math.abs(p[0]-t);if(d<bd&&p[3]!=null){bd=d;best=p[3]}}if(best!=null)return best;
  bd=6*H;for(const p of POSTS){if(p.mile==null||p.kind==='expense'||String(p.id).startsWith('local'))continue;const d=Math.abs(p.t-t);if(d<bd){bd=d;best=p.mile}}return best}
function sheetExpense(cat,title,skip,id){XE=id!=null?POSTS.find(p=>String(p.id)===String(id))||null:null;XK=XE?(XC[XE.cat]?XE.cat:'other'):XC[cat]?cat:'gas';let first=true;
  const draw=()=>{const keep=['xAmt','xQty','xNote','xWhen'].map(k=>$(k)?$(k).value:null);$('shT').textContent=XE?'Edit expense':title||'Add an expense';
  $('shB').innerHTML=`${segc('xk',XCAT.map(c=>[c[0],c[1]]),XK)}<div class="group" style="margin-top:12px">
    <label class="row"><span class="rt"><b>Amount</b></span><input class="inl" id="xAmt" inputmode="decimal" placeholder="$0.00" autocomplete="off"></label>
    ${XK==='gas'?'<label class="row"><span class="rt"><b>Gallons</b><small>Optional, for price per gallon and mpg</small></span><input class="inl" id="xQty" inputmode="decimal" placeholder="0.0" autocomplete="off"></label>':''}
    <label class="row"><span class="rt"><b>Note</b></span><input class="inl" id="xNote" maxlength="80" placeholder="Optional" autocomplete="off"></label>
    <label class="row"><span class="rt"><b>When</b><small>${XE?'Change it if it was logged at the wrong time':'Leave as is, or set it for one you forgot'}</small></span><input class="inl dt" id="xWhen" type="datetime-local"></label></div>
  <button class="btn fill big" data-act="xsave" style="width:100%;margin-top:12px">${XE?'Save changes':'Save'}</button>${skip?`<button class="btn" data-act="close" style="width:100%;margin-top:8px">${skip}</button>`:''}
  ${XE&&!String(XE.id).startsWith('local')?`<div class="group" style="margin-top:16px"><button class="row" data-act="postdel" data-arg="${XE.id}"><span class="rt red">Delete expense</span></button></div>`:''}
  <p class="foot">Only the two of you can see expenses.${XE?` Logged by ${esc(XE.who||roleName(XE.role))}.`:''}</p>`;
  const v=first&&XE?[String(XE.amount),XE.qty?String(XE.qty):'',XE.text||'',dtVal(XE.t)]:keep;first=false;
  ['xAmt','xQty','xNote','xWhen'].forEach((k,i)=>{if($(k)&&v[i]!=null)$(k).value=v[i]});if(!$('xWhen').value)$('xWhen').value=dtVal(Date.now());$('xWhen').max=dtVal(Date.now()+60e3)};
  openSheet('',' ');draw();SH=null;sheetExpense.draw=draw}
async function saveExpense(){const amount=dec($('xAmt').value),qty=$('xQty')?dec($('xQty').value):NaN,note=$('xNote').value.trim(),w=$('xWhen').value?new Date($('xWhen').value).getTime():Date.now();
  if(!(amount>0&&amount<10000))return toast('Enter the amount, like 48.20.');if($('xQty')&&$('xQty').value&&!(qty>0&&qty<100))return toast('Gallons should be a number like 14.2.');
  if(!(w>0))return toast('Pick a date and time.');if(w>Date.now()+5*60e3)return toast('That time is in the future.');
  const cat=XK,q=qty>0?Math.round(qty*1000)/1000:null,amt=Math.round(amount*100)/100,mm=mileAt(w);
  if(XE){const body={id:XE.id,amount:amt,qty:q,cat,text:note,t:w};if(Math.abs(w-XE.t)>20*60e3&&mm!=null)body.mile=Math.round(mm*10)/10;
    try{await api('posts/update',{method:'POST',body:JSON.stringify(body)});Object.assign(XE,body);closeSheet();renderPostsUI();pullPosts();toast('Expense updated.')}
    catch(e){if(e.message!=='auth')toast(e.detail?`Couldn't save: ${e.detail}.`:'Couldn\'t save right now. Try again with a connection.')}return}
  closeSheet();const past=Math.abs(w-Date.now())>20*60e3,extra={};if(past){extra.t=w;if(mm!=null){const pt=ptAt(mm);Object.assign(extra,{mile:Math.round(mm*10)/10,lat:pt[1],lon:pt[0]})}}
  await addPost({kind:'expense',amount:amt,qty:q,cat,text:note,...extra},true);toast(`Logged ${money(amount)} for ${XC[cat][1].toLowerCase()}${past?` on ${fD(w,townBefore(mm||S.mile[S.route])[6])}`:''}.`)}
function spend(){const X=POSTS.filter(p=>p.kind==='expense'&&p.amount>0),by={};let tot=0;for(const p of X){const c=XC[p.cat]?p.cat:'other';by[c]=(by[c]||0)+p.amount;tot+=p.amount}
  const gas=X.filter(p=>p.cat==='gas'&&p.qty>0).sort((a,b)=>a.t-b.t).filter((p,i,A)=>!A.slice(0,i).some(q=>(q.mile||0)>(p.mile||0)+1)),gal=gas.reduce((a,p)=>a+p.qty,0),gasAmt=gas.reduce((a,p)=>a+p.amount,0);
  let mpg=null;if(gas.length>=2){const used=gas.slice(1).reduce((a,p)=>a+p.qty,0),mi=(gas[gas.length-1].mile||0)-(gas[0].mile||0);if(used>0&&mi>30){const v=mi/used;if(v>5&&v<40)mpg=v}}
  return{X,by,tot,gal,ppg:gal?gasAmt/gal:null,mpg,n:X.length}}
// Journal › Spending: totals, gas stats, and every expense (tap to edit)
function spendView(){const s=spend(),left=total()-S.mile[S.route],est=s.ppg&&left>50?left/(s.mpg||15)*s.ppg:null;let list='',day='';
  for(const p of s.X.slice().sort((a,b)=>b.t-a.t)){const tz=townBefore(p.mile||S.mile[S.route])[6],d=fD(p.t,tz),c=XC[p.cat]||XC.other;if(d!==day){if(list)list+='</div>';day=d;list+=`<div class="sec">${d===fD(Date.now(),tz)?'Today':d}</div><div class="group">`}
    list+=row({icon:`<span class="emo">${c[2]}</span>`,title:c[1]+(p.qty?` · ${p.qty} gal`:''),sub:`${fT(p.t,tz)}${p.mile!=null?` · near ${esc(townNear(p.mile)[0])}`:''}${p.text?` · ${esc(p.text)}`:''}${p.pending?' · sending…':''}`,val:money(p.amount),act:'xedit',arg:p.id})}
  if(list)list+='</div>';
  return`<div class="card"><div class="hero"><div class="lbl">Spent so far</div><h2>${money(s.tot)}</h2><p>${s.n?`${s.n} expense${s.n>1?'s':''}`:'Nothing logged yet'}${est?` · gas to finish about ${money(est)}`:''}</p></div>
    ${s.n?`<div class="xsum">${XCAT.filter(c=>s.by[c[0]]).map(c=>`<div><span>${c[2]} ${c[1]}</span><b>${money(s.by[c[0]])}</b></div>`).join('')}</div>`:''}
    ${s.gal?`<p class="xgas">${s.gal.toFixed(1)} gal · ${money(s.ppg)}/gal${s.mpg?` · ${s.mpg.toFixed(1)} mpg`:''}</p>`:''}
    <button class="btn fill" data-act="xadd" style="width:100%;margin-top:14px">Add an expense</button></div>
  ${list||''}<p class="foot">Tap an expense to change or delete it. Forgot one? Add it and set when it happened.${est?` Gas estimate uses ${s.mpg?s.mpg.toFixed(1)+' mpg':'an assumed 15 mpg'} and ${money(s.ppg)}/gal.`:''}</p>`}

// ---------- how-to guide (one sheet, written for this phone's role) ----------
const HELP={
 driver:[
  ['pin','var(--blue)','Update location','Tap it at stops. Live GPS keeps sending while the app is open.','home'],
  ['route','var(--green)','Automatic check-ins','Set it up once in Settings and your phone checks in on its own when you open Maps or plug in.','more'],
  ['flag','var(--green)','Set your status','Gas / food and Done for the night also let you log what you spent.','home'],
  ['star','var(--purple)','Say how you feel','Pick a face and your energy. "Tired" lets your co-pilot know.','home'],
  ['bed','var(--orange)','Where to stop tonight','Plan › Today works out the hours you have left by itself. Tomorrow lets you try different hours for the next day.','plan'],
  ['pin','#ff2d55','Find coffee, books, gas…','On the Map, tap a category to see places along the route. Local spots first.','map'],
  ['warn','var(--red)','Weather and hazards','The Weather badge counts alerts ahead. Next hazard is on your Drive screen.','wx'],
  ['day','#5ac8fa','Notes, photos, messages','Family sees notes and photos. Messages go only to your co-pilot.','jr'],
  ['money','#34c759','Spending','Journal › Spending has every expense. Tap one to fix it. Forgot one? Add it and set when it happened.','jr'],
  ['road','#636366','Share with family','Drive › Share with family gives you one link to send. You choose how exact the location is.','home']],
 copilot:[
  ['pin','var(--blue)','Where she is','The dot on Overview: green is live or recent, grey older, orange stale.','home'],
  ['route','var(--green)','Her position updates itself','From her phone and its automatic check-ins. If it\'s wrong, Settings › Correct the van\'s position.','more'],
  ['bed','var(--orange)','Plan her stops','Plan › Today (hours left work themselves out), Tomorrow to try different hours, Whole trip for arrival and alternates.','plan'],
  ['warn','var(--red)','Weather ahead','Alerts on the next 600 miles and forecasts where she\'ll stop.','wx'],
  ['day','var(--purple)','Messages and journal','Her statuses, mood, photos and spending. Message her from Overview.','jr'],
  ['money','#34c759','Spending','Journal › Spending: totals, gas mileage and every expense. Tap one to fix it, or add one she missed.','jr'],
  ['road','#636366','Share with family','Overview › Share with family: one link for everyone, view-only.','home']]};
function sheetHelp(){const L=HELP[ROLE==='driver'?'driver':'copilot'];
  openSheet(ROLE==='driver'?'What you can do':'How it works',`<div class="group">${L.map(([ic,c,t,d,go])=>row({icon:icn(ic,c),title:t,sub:d,go})).join('')}</div>
  <p class="foot">${ROLE==='driver'?'No signal? Check-ins, statuses and notes are saved and sent when you\'re back online. Settings › Add to Home Screen puts it on your Home Screen like an app.':'Everything you change here shows up on her phone within about 10 seconds.'}</p>`);LS.set('helpSeen',true)}

// ---------- share with family ----------
let FAMKEY=null;
async function famLink(){if(FAMKEY==null){try{FAMKEY=(await (await api('familykey')).json()).key||''}catch(e){return null}}return FAMKEY?`${location.origin}/family/${TRIP_ID!==IDX.default?`?trip=${TRIP_ID}`:''}#key=${encodeURIComponent(FAMKEY)}`:''}
// the people side of the trip, same rows for both phones
const logRows=other=>{const sp=spend();return row({icon:icn('chat','var(--purple)'),title:`Message ${esc(roleName(other))}`,act:'compose',arg:'msg'})+row({icon:icn('money','var(--green)'),title:'Spending',sub:sp.n?`${sp.n} expense${sp.n>1?'s':''}${sp.gal?` · ${money(sp.ppg)}/gal`:''}`:'Gas, food, lodging',val:sp.n?money(sp.tot):'',act:'xlist'})+row({icon:icn('share','var(--pink,#ff2d55)'),title:'Share with family',sub:`They see ${SHARE_TXT[S.share||'town']}`,act:'sharefam'})};
const SHARE_TXT={town:'the nearest town, not the exact spot',exact:'the exact position and trail',delayed:'where the van was about 45 minutes ago',hidden:'no location (paused)'};
async function sheetShare(){const draw=async()=>{const u=await famLink();$('shT').textContent='Share with family';
  $('shB').innerHTML=u==null?'<p>Couldn\'t reach the server. Try again with a connection.</p>':!u?'<p>The family page is off. In Cloudflare, add a Runtime secret named <b>FAMILY_KEY</b> (the family\'s passphrase), then come back here.</p>':
  `<p style="margin-top:0">One link for the whole family. Opening it signs them in to a view-only page with notes, photos, milestones and cheers.</p>
  <input class="field" id="famUrl" readonly value="${esc(u)}" aria-label="Family link" style="font-size:14px">
  <div class="btns"><button class="btn fill" data-act="famcopy">Copy link</button>${navigator.share?'<button class="btn" data-act="famshare">Share…</button>':''}</div>
  <div class="sec">Location family sees</div>${segc('share',[['town','Town'],['exact','Exact'],['delayed','Delayed'],['hidden','Hidden']],S.share||'town')}
  <p class="foot">Right now: ${SHARE_TXT[S.share||'town']}. Messages and expenses are never shared.</p>`};openSheet('Share with family','<p>Loading…</p>',draw);draw()}
async function famCopy(){const u=$('famUrl')&&$('famUrl').value;if(!u)return;try{await navigator.clipboard.writeText(u);toast('Family link copied.')}catch(e){$('famUrl').select();toast('Select the link and copy it.')}}
async function famShare(){const u=$('famUrl')&&$('famUrl').value;if(!u)return;try{await navigator.share({title:`${TRIP.title} road trip`,text:`Follow the trip${(S.names||{}).driver?` with ${S.names.driver}`:''}:`,url:u})}catch(e){}}
// ---------- version + troubleshooting ----------
const VERSION=self.APP_VERSION||'dev';
async function copyDiag(){const d=[`Roofoos Travel ${VERSION}`,`trip ${TRIP_ID} · route ${S.route} · mile ${Math.round(S.mile[S.route])}`,`role ${ROLE||'none'} · live GPS ${LIVE?'on':'off'} · ${navigator.onLine?'online':'offline'}`,`last sync ${SY.at?new Date(SY.at).toISOString():'never'} · queued ${Q.length} positions, ${PQ.length} posts`,`GPS ${S.gps?ago(S.gps.t)+' ±'+S.gps.acc+' m':'none'}`,navigator.userAgent].join('\n');
  try{await navigator.clipboard.writeText(d);toast('Version details copied. Paste them wherever you report the problem.')}catch(e){openSheet('Version details',`<p class="pre">${esc(d)}</p>`)}}

// ---------- automatic check-ins (iPhone Shortcuts) ----------
const AUTO_RES={ok:['Worked','var(--green)'],'too-soon':['Ignored: under 2 minutes since the last one. That\'s fine.','var(--ink2)'],parked:['Ignored: parked for the night. That\'s fine.','var(--ink2)'],'no-location':['Arrived without a location. Redo step 4 (LAT and LON), and check Settings › Privacy › Location Services › Shortcuts is set to While Using.','var(--red)']};
function autoTryRow(){const a=S.autoTry;if(!a)return row({title:'Last attempt',sub:'Nothing has reached the server yet. Tap ▶ on the shortcut to test it.',chev:false});const r=AUTO_RES[a.res]||[a.res,'var(--ink2)'];return row({title:'Last attempt',val:ago(a.t),sub:`<span style="color:${r[1]}">${esc(r[0])}</span>`,chev:false})}
function autoHistory(){const L=TRAIL.filter(r=>r[4]==='auto').slice(-8).reverse();if(!L.length)return'';return`<div class="sec">Recent automatic check-ins</div><div class="group">${L.map(r=>{const t=r[3]!=null?townNear(r[3]):null,tz=t?t[6]:-8;return row({title:t?`Near ${esc(t[0])}, ${t[1]}`:`${r[1].toFixed(3)}, ${r[2].toFixed(3)}`,val:`${fD(r[0],tz).slice(0,3)} ${fT(r[0],tz)}`,chev:false})}).join('')}</div>`}
const autoURL=()=>`${location.origin}/api/checkin?trip=${encodeURIComponent(TRIP_ID)}&key=${encodeURIComponent(KEY)}&lat=LAT&lon=LON`;
function sheetAuto(){const g=S.gps&&S.gps.src==='auto'?S.gps:null;
  openSheet('Automatic check-ins',`<p style="margin-top:0">Her iPhone can send its location on its own, whenever Maps opens or closes, it plugs in, or it connects to the van. No need to open this app.</p>
  <div class="group">${row({title:'Last automatic check-in',val:g?ago(g.t):'None yet',chev:false})}${autoTryRow()}</div>${autoHistory()}
  <div class="sec">1 · Make the shortcut (once, about 2 minutes)</div>
  <ol class="steps"><li>Open the <b>Shortcuts</b> app, go to the <b>Shortcuts</b> tab and tap <b>+</b>.</li>
  <li>Tap <b>Add Action</b>, search <b>Get Current Location</b> and tap it.</li>
  <li>Search <b>Get Contents of URL</b> and tap it. Tap the blue <b>URL</b> and paste this link:</li></ol>
  <input class="field" id="autoUrl" readonly value="${esc(autoURL())}" aria-label="Check-in link" style="font-size:13px"><div class="btns" style="margin-top:8px"><button class="btn fill" data-act="autocopy">Copy link</button></div>
  <ol class="steps" start="4"><li>In the link, select <b>LAT</b> and delete it. Tap <b>Current Location</b> in the bar above the keyboard, tap the new bubble and choose <b>Latitude</b>. Do the same for <b>LON</b> with <b>Longitude</b>.</li>
  <li>Tap the name at the top, choose <b>Rename</b>, and call it <b>Roofoos check-in</b>.</li>
  <li>Tap <b>▶</b> to test. Allow location and the connection when asked. "Last automatic check-in" above should say <b>just now</b>.</li></ol>
  <div class="sec">2 · Add the triggers (about 30 seconds each)</div>
  <p style="margin-top:0">In Shortcuts, open <b>Automation</b> and tap <b>+</b>. For each one, choose <b>Run Immediately</b>, turn off <b>Notify When Run</b>, then pick <b>Roofoos check-in</b>.</p>
  <ol class="steps"><li><b>App</b>: choose <b>Google Maps</b> and <b>Maps</b>, and tick both <b>Is Opened</b> and <b>Is Closed</b>.</li>
  <li><b>Charger</b>: tick <b>Is Connected</b> and <b>Is Disconnected</b>.</li>
  <li><b>Bluetooth</b> (pick the van's stereo) or <b>CarPlay</b>: tick <b>Connects</b> and <b>Disconnects</b>.</li>
  <li>Optional backup, <b>Time of Day</b>: 9 AM, <b>Daily</b>. Repeat for noon, 3 PM and 6 PM.</li></ol>
  <p class="foot">This screen refreshes on its own. The server ignores check-ins less than 2 minutes apart, and while she's "Done for the night" it ignores ones that haven't moved for 3 hours, so extra triggers never cause trouble. The link includes the trip passphrase, so keep it on her phone only.</p>`,sheetAuto)}

// ---------- add to Home Screen ----------
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const isIOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let INSTALL=null;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();INSTALL=e;if(TAB==='more')renderMore()});
function sheetInstall(){const iosSteps=`<ol class="steps"><li>Open this page in <b>Safari</b>.</li><li>Tap <b>Share</b> (the square with an arrow, at the bottom or next to the address).</li><li>Scroll down and tap <b>Add to Home Screen</b>. If you see <b>Open as Web App</b>, leave it on.</li><li>Tap <b>Add</b>. The yellow van icon appears on your Home Screen.</li></ol>`;
  const andSteps=`<ol class="steps"><li>Open this page in <b>Chrome</b>.</li><li>Tap <b>⋮</b> at the top right.</li><li>Tap <b>Add to Home screen</b> or <b>Install app</b>, then <b>Install</b>.</li></ol>`;
  openSheet('Add to Home Screen',installed()?'<p style="margin-top:0">You\'re using the Home Screen app already. Nothing to do.</p>':`<p style="margin-top:0">Put Roofoos on your Home Screen so it opens full screen like an app, without the browser bars.</p>
  ${INSTALL?'<button class="btn fill big" data-act="install" style="width:100%">Install</button>':isIOS?iosSteps:andSteps}
  <div class="sec">The first time you open it from the icon</div><ol class="steps"><li>Enter the trip passphrase again. The Home Screen app keeps its own sign-in, separate from the browser.</li><li>Pick driver or co-pilot again, and allow location when asked.</li><li>From then on, use the icon instead of the browser tab.</li></ol>
  ${INSTALL?'':`<details class="fine"><summary>${isIOS?'Steps for Android':'Steps for iPhone'}</summary>${isIOS?andSteps:iosSteps}</details>`}`)}

// ---------- guards: the co-pilot can't move the van or switch routes by accident ----------
const isDriver=()=>ROLE==='driver';
let CONFIRM=null;
function confirmSheet(title,text,ok,fn,danger){CONFIRM=fn;openSheet(title,`<p style="margin-top:0">${text}</p><button class="btn fill big${danger?' danger':''}" data-act="confirm" style="width:100%">${ok}</button><button class="btn" data-act="close" style="width:100%;margin-top:8px">Cancel</button>`)}
function moveVan(desc,fn){if(isDriver())return fn();confirmSheet('Move the van?',`This puts the van at <b>${esc(desc)}</b> for everyone, including the family page. Her phone normally does this on its own.`,'Move the van',fn)}

// ---------- places along the route (OpenStreetMap), local spots first ----------
const NPC=[['gas','Gas','⛽','#ff9500',['["amenity"="fuel"]']],['coffee','Coffee','☕','#a2845e',['["amenity"="cafe"]']],['books','Books','📚','#5856d6',['["shop"="books"]']],
  ['thrift','Thrift','👕','#34c759',['["shop"~"^(second_hand|charity)$"]']],['rest','Restrooms','🚻','#007aff',['["highway"~"^(rest_area|services)$"]','["amenity"="toilets"]']]];
const NPX=Object.fromEntries(NPC.map(c=>[c[0],c]));
// OpenStreetMap tags most chains with a brand; this list catches the ones that aren't tagged.
const CHAINS=/^(starbucks|dunkin|dutch bros|peet'?s|tim hortons|caribou|scooter'?s|biggby|black rifle|mcdonald'?s|barnes ?(&|and) ?noble|books-a-million|half price books|goodwill|salvation army|savers|value village|deseret industries|america'?s thrift|love'?s|pilot|flying j|ta\b|ta travel|petro|chevron|shell|arco|maverik|sinclair|conoco|phillips 66|exxon|mobil|valero|76\b|kum ?& ?go|casey'?s|quiktrip|circle k|speedway|sapp bros|kwik trip|buc-?ee'?s|7-eleven|bp\b|marathon|sunoco|murphy usa|costco|walmart|sam'?s club|safeway|kroger|loaf ?'?n'? ?jug|allsup'?s|holiday stationstores?)/i;
const isChain=t=>!!(t.brand||t['brand:wikidata'])||CHAINS.test(t.name||'')||CHAINS.test(t.operator||'');
const OVERPASS=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'],NPCHUNK=100,npMem={};
try{for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&(k.startsWith('roofoos:np:')||k.startsWith('roofoos:np2:')))localStorage.removeItem(k)}}catch(e){}
let NPCAT=LS.get('npcat',null),NP={key:'',list:[],loading:false,err:false},NPERR='',NPRAW=0,NPGEN=0;
const keepTags=t=>{const o={};for(const k of['name','brand','brand:wikidata','operator','opening_hours','website','contact:website','phone','contact:phone','addr:city','highway','amenity','shop','access'])if(t[k])o[k]=String(t[k]).slice(0,160);return o};
function npRange(){const m=S.mile[S.route],end=total(),b0=REC.out[0],b1=TREC.out[0];const to=S.np.range==='tonight'?(b0?b0.t[2]:m+150):S.np.range==='tomorrow'?(b1?b1.t[2]:b0?b0.t[2]:m+300):m+300;return[Math.max(0,m-3),Math.min(end,Math.max(to,m+40))]}
// fetch with a hard time limit, so a stuck server can never leave the search spinning
async function getJSON(u,o,ms){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);
  try{const r=await fetch(u,{...o,signal:c.signal});let j=null;try{j=await r.json()}catch(e){}return{r,j}}
  catch(e){throw new Error(e&&e.name==='AbortError'?'timed out':String(e&&e.message||e))}finally{clearTimeout(t)}}
async function npChunk(cat,ci,rad){const k=`${TRIP_ID}:${S.route}:${cat}:${ci}:${rad}`;if(npMem[k])return npMem[k];const c=LS.get('np3:'+k,null);if(c&&Date.now()-c.t<(c.els.length?7*D:H))return npMem[k]=c.els;
  const pts=[];for(let x=ci*NPCHUNK;x<=(ci+1)*NPCHUNK+2;x+=3)pts.push(ptAt(Math.min(x,total())));
  const line=pts.map(p=>`${p[1].toFixed(4)},${p[0].toFixed(4)}`).join(','),r=Math.round(rad*1609);
  const q=`[out:json][timeout:25];(${NPX[cat][4].map(f=>`nwr(around:${r},${line})${f};`).join('')});out tags center 300;`,errs=[];let j=null;
  // 1) through our own server (shared cache for both phones, logged in Cloudflare)
  try{const x=await getJSON(`api/places?trip=${encodeURIComponent(TRIP_ID)}`,{method:'POST',body:JSON.stringify({q}),headers:{authorization:'Bearer '+KEY,'content-type':'application/json'}},40e3);
    if(x.r.ok&&x.j&&Array.isArray(x.j.elements))j=x.j;else errs.push('server: '+((x.j&&x.j.error)||'HTTP '+x.r.status))}catch(e){errs.push('server: '+e.message)}
  // 2) straight from the phone, as a backup
  if(!j)for(const u of OVERPASS){const h=new URL(u).host;try{const x=await getJSON(u,{method:'POST',body:'data='+encodeURIComponent(q),headers:{'content-type':'application/x-www-form-urlencoded'}},15e3);
      if(!x.r.ok){errs.push(`${h} ${x.r.status}`);continue}if(!x.j){errs.push(h+' sent no data');continue}
      if(x.j.remark&&/error|timed out|out of memory/i.test(x.j.remark)){errs.push(h+': '+x.j.remark.slice(0,80));continue}j=x.j;break}catch(e){errs.push(h+' '+e.message)}}
  if(!j)throw new Error(errs.join('; '));
  const els=(j.elements||[]).map(e=>({id:e.type[0]+e.id,lat:e.lat!=null?e.lat:e.center&&e.center.lat,lon:e.lon!=null?e.lon:e.center&&e.center.lon,tg:keepTags(e.tags||{})})).filter(e=>e.lat!=null);
  LS.set('np3:'+k,{t:Date.now(),els});return npMem[k]=els}
// Pre-downloaded places along the routes (tools/places.py). If present, no live search is needed.
let NPSTATIC;async function npStatic(){if(NPSTATIC!==undefined)return NPSTATIC;try{const r=await fetch(`data/places-${TRIP_ID}.json`);NPSTATIC=r.ok?await r.json():null}catch(e){NPSTATIC=null}return NPSTATIC}
function npBuild(els,cat,a,b,rad){const seen=new Set(),out=[];
  for(const e of els){if(seen.has(e.id))continue;seen.add(e.id);const t=e.tg;if(t.access==='private')continue;
    const name=t.name||(cat==='rest'?(t.highway==='rest_area'?'Rest area':t.highway==='services'?'Service plaza':'Public restroom'):'');if(!name)continue;
    const[x,y]=P([e.lon,e.lat]),mi=snap(x,y),off=hv(e.lon,e.lat,...ptAt(mi));if(off>rad+.25||mi<a||mi>b)continue;
    out.push({id:e.id,name,chain:isChain(t),mile:mi,off,lat:e.lat,lon:e.lon,tg:t})}
  const seg=x=>Math.floor(x.mile/25),local=new Set(out.filter(x=>!x.chain).map(seg));
  return out.filter(x=>!x.chain||S.np.chains==='all'||(S.np.chains==='prefer'&&!local.has(seg(x)))).sort((p,q)=>p.mile-q.mile)}
async function npLoad(force){if(!NPCAT){NPGEN++;NP={key:'',list:[],loading:false,err:false};return}
  const cat=NPCAT,[a,b]=npRange(),rad=S.np.detour,key=[S.route,cat,Math.floor(a/20),Math.round(b/20),rad,S.np.chains].join('|');
  if(!force&&key===NP.key&&!NP.err)return;
  // the stretch ahead drifts as the day goes on; let a running search finish instead of restarting it
  if(NP.loading&&!force&&NP.cat===cat&&NP.rad===rad&&NP.route===S.route)return;
  const gen=++NPGEN,live=()=>gen===NPGEN&&NPCAT===cat,cis=[];for(let ci=Math.floor(a/NPCHUNK);ci<=Math.floor(b/NPCHUNK);ci++)cis.push(ci);
  if(force)for(const ci of cis){const k=`${TRIP_ID}:${S.route}:${cat}:${ci}:${rad}`;delete npMem[k];LS.del('np3:'+k)}
  NP={key,list:NP.list&&NP.cat===cat?NP.list:[],cat,rad,route:S.route,loading:true,err:false,done:0,of:cis.length,fails:0};renderMapBits();
  const st=await npStatic();if(!live())return;
  if(st&&st.cats&&st.cats[cat]&&rad<=st.corridor&&(st.alts||!R().alts.length)){const got=st.cats[cat].map(p=>({id:p[0],lat:p[1],lon:p[2],tg:p[3]}));NPRAW=got.length;NPERR='';
    NP={...NP,list:npBuild(got,cat,a,b,rad),loading:false,err:false,done:cis.length,fails:0,static:st.made};renderMapBits();drawOverlay();refreshSheet();return}
  const got=[],fails=[],failed=[];let next=0,ok=0,queue=cis.slice();
  const one=async ci=>{try{got.push(...await npChunk(cat,ci,rad));ok++;return true}catch(e){fails.push(e.message);return false}};
  const work=async()=>{while(queue.length&&live()&&!(failed.length>=2&&!ok)){const ci=queue.shift();if(!await one(ci))failed.push(ci);
    if(!live())return;NP.done=ok+failed.length;NP.fails=failed.length;NP.list=npBuild(got,cat,a,b,rad);renderMapBits();drawOverlay();refreshSheet()}};
  await Promise.all([work(),work()]);if(!live())return;
  // one more try for stretches that failed, after a pause (busy servers usually recover)
  if(failed.length&&ok){await new Promise(r=>setTimeout(r,15e3));if(!live())return;const again=failed.splice(0);for(const ci of again){if(!live())return;if(!await one(ci))failed.push(ci);NP.fails=failed.length;NP.list=npBuild(got,cat,a,b,rad);refreshSheet();renderMapBits()}}
  NPRAW=got.length;NPERR=fails[fails.length-1]||'';const allFailed=!ok;NP.fails=failed.length;
  NP={...NP,key:allFailed?'':key,loading:false,err:allFailed};
  renderMapBits();drawOverlay();refreshSheet();if(!allFailed)setTimeout(()=>npLoad(),0)}
function npTitle(){const c=NPX[NPCAT];return c?`${c[2]} ${c[1]}`:''}
const RANGE_TXT={tonight:'through tonight\'s stop',tomorrow:'through tomorrow\'s stop','300':'for the next 300 miles'};
function sheetNP(){const c=NPX[NPCAT];if(!c)return;const m=S.mile[S.route];
  openSheet(`${c[2]} ${c[1]} along the way`,`<p style="margin-top:0">Within ${S.np.detour} mi of the route, ${RANGE_TXT[S.np.range]||''}. ${S.np.chains==='local'?'Local places only.':S.np.chains==='prefer'?'Local places first; chains only where there\'s nothing local nearby.':'Local places and chains.'}</p>
  ${NP.loading&&!NP.list.length?`<p>Searching… ${NP.of>1?`${NP.done} of ${NP.of} stretches done.`:''}</p>`:NP.err?`<p>Couldn't reach OpenStreetMap right now. Try Refresh in a moment.</p><p class="foot">Details: ${esc(NPERR||'no connection')}</p>`:NP.list.length?`<div class="group">${NP.list.map((x,i)=>row({icon:`<span class="emo" style="font-size:22px">${c[2]}</span>`,title:`${esc(x.name)}${NPCAT==='rest'?'':` <span class="tag ${x.chain?'':'green'}">${x.chain?'Chain':'Local'}</span>`}`,sub:`${x.mile-m<1?'Here':`In ${num(x.mile-m)} mi`} · ${x.off<.3?'right on the route':`${x.off.toFixed(1)} mi off`} · near ${esc(townNear(x.mile)[0])}${x.tg.opening_hours?` · ${esc(x.tg.opening_hours.slice(0,40))}`:''}`,act:'npone',arg:i})).join('')}</div>`:`<p>Nothing found. Try a wider distance in the options.</p><p class="foot">OpenStreetMap returned ${NPRAW} place${NPRAW===1?'':'s'} near the route before filtering.</p>`}${NP.loading&&NP.list.length?`<p class="foot">Still searching further ahead (${NP.done} of ${NP.of})…</p>`:''}${!NP.loading&&!NP.err&&NP.fails?`<p class="foot">${NP.fails} of ${NP.of} stretches couldn't be searched: ${esc(NPERR)}</p>`:''}${NP.static&&!NP.loading?`<p class="foot">From the saved OpenStreetMap list (${esc(NP.static)}). No signal needed.</p>`:''}
  <div class="btns"><button class="btn" data-act="nprefresh">Refresh</button><button class="btn" data-go="more">Search options</button></div><p class="foot">From OpenStreetMap. Small or new places can be missing, and hours aren't always listed.</p>`,sheetNP)}
function sheetNPOne(i){const x=NP.list[+i];if(!x)return;const c=NPX[NPCAT],m=S.mile[S.route],t=x.tg,web=t.website||t['contact:website'],ph=t.phone||t['contact:phone'];
  openSheet(x.name,`<p style="margin-top:0"><span class="tag ${x.chain?'':'green'}">${x.chain?'Chain':'Local'}</span> ${c[1]}${t['addr:city']?` in ${esc(t['addr:city'])}`:` near ${esc(townNear(x.mile)[0])}`}</p>
  <div class="group">${row({title:'Ahead',val:x.mile-m<1?'Here':`${num(x.mile-m)} mi · ${fDur(miToMin(x.mile-m))}`,chev:false})}${row({title:'Off the route',val:x.off<.3?'Right on it':`${x.off.toFixed(1)} mi`,chev:false})}${t.opening_hours?row({title:'Hours',sub:esc(t.opening_hours),chev:false}):''}${ph?row({title:'Phone',val:esc(ph),chev:false}):''}${web&&/^https?:\/\//.test(web)?row({title:'Website',href:web}):''}</div>
  <div class="btns"><a class="btn fill" href="https://maps.apple.com/?daddr=${x.lat},${x.lon}&dirflg=d" target="_blank" rel="noopener">Apple Maps</a><a class="btn fill" href="https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lon}" target="_blank" rel="noopener">Google Maps</a></div>
  <p class="foot">Opening directions starts a new route in your map app. To keep your current route, add it as a stop there instead.</p>`)}

// ---------- sign-in + API ----------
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
  try{await api('ping');LS.set('key',KEY);$('lock').hidden=true;$('lockIn').value='';startSync();askRole()}catch(err){if(err.message!=='auth')$('lockErr').textContent=err.detail?`Server problem: ${err.detail}.`:'Can\'t reach the server. Check the connection and try again.'}});
$('signOut').addEventListener('click',()=>{KEY='';LS.del('key');stopGps();LS.del('role');ROLE=null;showLock()});
$('copyLink').addEventListener('click',async()=>{const u=`${location.origin}${location.pathname}${location.search}#key=${encodeURIComponent(KEY)}`;try{await navigator.clipboard.writeText(u);stat('Sign-in link copied. Anyone with it can see the trip, so send it only to people on it.')}catch(e){stat(u)}});

// ---------- shared state sync (merge patches; poll every 10 s while visible) ----------
let SY=LS.get(TRIP_ID+':sync',{at:0,base:null}),busy=false,again=false,tm=null,online=true;
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function diff(a,b){const p={};for(const k in b){if(k==='at')continue;const x=a?a[k]:undefined,y=b[k];if(same(x,y))continue;if(isObj(x)&&isObj(y)){const q={};for(const j in y)if(!same(x[j],y[j]))q[j]=y[j];p[k]=q}else p[k]=y}return p}
function merge(a,p){const o={...a};for(const k in p)o[k]=isObj(o[k])&&isObj(p[k])?{...o[k],...p[k]}:p[k];return o}
const persist=()=>{try{localStorage.setItem(K,JSON.stringify(S))}catch(e){}LS.set(TRIP_ID+':sync',SY)};
function syncStat(){stat(!KEY?'Signed out.':online?`Live · synced ${fT(Date.now(),townBefore(S.mile[S.route])[6])}. Changes show up on every phone with this trip open.`:'Offline. Changes are saved here and will sync when the connection is back.')}
function save(){S.at=Date.now();persist();clearTimeout(tm);tm=setTimeout(push,400)}
async function push(){if(!KEY)return;if(busy||SY.base==null){again=true;return}const p=diff(SY.base,S);if(!Object.keys(p).length)return;busy=true;
  try{const d=await (await api('state',{method:'POST',body:JSON.stringify({patch:p})})).json();SY={at:d.at,base:d.json};online=true}catch(e){online=false}
  finally{busy=false;persist();syncStat();if(again){again=false;push()}}}
let deferred=false;
async function pull(){if(!KEY||busy)return;
  try{const r=await api(`state?since=${SY.at||0}`);online=true;if(r.status===204){syncStat();return}const d=await r.json();
    if(!d.json){SY={at:0,base:{}};push();return}
    const local=SY.base==null?{}:diff(SY.base,S),prevSY=SY;SY={at:d.at,base:d.json};const nx=fix(merge(d.json,local));
    if(!same(nx,S)){if(mode||document.activeElement&&document.activeElement.matches('input')){deferred=true;SY={...prevSY,at:0};return}else{const old=S.route,ov=(S.via[S.route]||[]).join();S=nx;rkey='';if(S.route!==old){base();focusVan()}else if((S.via[S.route]||[]).join()!==ov){NP.key='';base()}else{drawAlts()}update(true);refreshSheet()}}
    persist();if(Object.keys(local).length||again){again=false;push()}}catch(e){if(e.message!=='auth')online=false}
  syncStat()}
let pollT=null;
function startSync(){clearInterval(pollT);pull();flushQ();pullTrail();pullPosts();flushPQ();pollT=setInterval(()=>{if(document.visibilityState==='visible'){pull();flushQ()}},10e3)}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&KEY){pull();flushQ();pullTrail();if(LIVE)wake()}});
window.addEventListener('online',()=>{if(KEY){pull();flushQ()}});
setInterval(()=>{if(deferred&&!mode){deferred=false;pull()}},2e3);

// ---------- position log + trail ----------
let Q=LS.get(TRIP_ID+':queue',[]),TRAIL=LS.get(TRIP_ID+':trail',[]),qBusy=false;
function sendPos(p){Q.push(p);LS.set(TRIP_ID+':queue',Q.slice(-2000));addTrail([[p.t,p.lat,p.lon,p.mile]]);flushQ()}
async function flushQ(){if(!KEY||qBusy||!Q.length)return;qBusy=true;const b=Q.slice(0,300);
  try{await api('pos',{method:'POST',body:JSON.stringify(b)});Q=Q.slice(b.length);LS.set(TRIP_ID+':queue',Q)}catch(e){}finally{qBusy=false}}
function addTrail(rows){const idx=new Map(TRAIL.map((r,i)=>[r[0],i]));let add=0;for(const r of rows){const i=idx.get(r[0]);if(i==null){TRAIL.push(r);add++}else if(r[4]&&!TRAIL[i][4]){TRAIL[i]=r;add++}}if(add){TRAIL.sort((a,b)=>a[0]-b[0]);if(TRAIL.length>6000)TRAIL=TRAIL.slice(-6000);LS.set(TRIP_ID+':trail',TRAIL);drawTrail();refreshSheet()}}
async function pullTrail(){if(!KEY)return;try{const last=TRAIL.length?TRAIL[TRAIL.length-1][0]:0;const rows=await (await api(`trail?since=${Math.max(0,last-6*H)}`)).json();addTrail(rows)}catch(e){}}
setInterval(()=>{if(KEY&&document.visibilityState==='visible')pullTrail()},60e3);
function drawTrail(){const g=G.tr;if(!g)return;g.innerHTML='';if(!S.show.trail||TRAIL.length<2)return;
  el('path',{d:pathOf(TRAIL.map(r=>[r[2],r[1]])),fill:'none',stroke:'var(--trail)','stroke-width':2,'stroke-dasharray':'0.5 4.5','stroke-linecap':'round','vector-effect':'non-scaling-stroke'},g)}

// ---------- GPS ----------
let LIVE=LS.get('live',false),watchId=null,lock=null,lastSent=null;
const gmsg=m=>toast(m);
async function wake(){try{if('wakeLock' in navigator&&LIVE&&document.visibilityState==='visible'){lock=await navigator.wakeLock.request('screen')}}catch(e){lock=null}}
function viaOptions(k){const cur=S.via[k]||[],out=[cur];ALTS.forEach((a,i)=>{if(a.r!==k)return;out.push(cur.includes(i)?cur.filter(j=>j!==i):[...cur.filter(j=>!clash(ALTS[j],a)),i])});return out}
function nearestRoute(lon,lat){let best=null;const pr=S.route,pv=S.via;for(const k in DATA)for(const v of viaOptions(k)){S.route=k;S.via={...pv,[k]:v};const[x,y]=P([lon,lat]),mi=snap(x,y),off=hv(lon,lat,...ptAt(mi));if(!best||off<best.off-.05)best={k,v,mi,off}}S.route=pr;S.via=pv;return best}
function onFix(pos,force){const c=pos.coords,t=pos.timestamp||Date.now(),lat=c.latitude,lon=c.longitude,spd=c.speed!=null&&c.speed>=0?c.speed*2.23694:null;
  const cur=(()=>{const[x,y]=P([lon,lat]),mi=snap(x,y);return{k:S.route,mi,off:hv(lon,lat,...ptAt(mi))}})();
  let use=cur,note='';if(cur.off>5){const nr=nearestRoute(lon,lat);if(nr.off<Math.min(8,cur.off/2)&&(nr.k!==S.route||nr.v.join()!==(S.via[S.route]||[]).join())){use=nr;note=nr.k!==S.route?` Switched to ${DATA[nr.k].name}.`:' Route updated to the road she\'s on.'}}
  if(use!==cur){S.route=use.k;S.via={...S.via,[use.k]:use.v};S.alt=-1;rkey='';base()}
  {const prev=S.mile[S.route],nx=Math.max(0,Math.min(total(),use.mi));markDay(prev);S.mile[S.route]=nx;if(use===cur)milestones(prev,nx)}S.posAt=t;S.gps={t,lat,lon,acc:Math.round(c.accuracy||0),spd:spd==null?null:Math.round(spd),live:LIVE};
  if(spd!=null)S.drv=spd>4;
  const moved=lastSent?hv(lon,lat,lastSent.lon,lastSent.lat):1e9;
  if(force||!lastSent||t-lastSent.t>120e3||moved>1){lastSent={t,lat,lon};sendPos({t,lat,lon,acc:c.accuracy,spd,mile:S.mile[S.route],src:'gps'});save()}else persist();
  if(force||note)gmsg(`${use.off>3?`${num(use.off)} mi from the route; van set to the nearest point.`:'Location updated.'}${note}${c.accuracy>500?' Low accuracy.':''}`);update()}
function gpsErr(e){gmsg(e.code===1?'Location is blocked. On iPhone: Settings › Privacy & Security › Location Services › Safari Websites (or this app) › While Using.':e.code===3?'GPS timed out. Try again with a clear view of the sky.':'Couldn\'t get a location right now.')}
function gpsNow(){if(!navigator.geolocation)return gmsg('This browser has no GPS access.');gmsg('Finding location…');navigator.geolocation.getCurrentPosition(p=>onFix(p,true),gpsErr,{enableHighAccuracy:true,timeout:30e3,maximumAge:15e3})}
function startGps(){if(!navigator.geolocation){gmsg('This browser has no GPS access.');return}LIVE=true;LS.set('live',true);
  if(watchId==null)watchId=navigator.geolocation.watchPosition(p=>onFix(p,false),gpsErr,{enableHighAccuracy:true,timeout:60e3,maximumAge:30e3});wake();
  if(S.gps){S.gps={...S.gps,live:true};save()}
  gmsg('Live GPS on. Keep the app open: iPhone pauses it when the screen locks or another app is in front.')}
function stopGps(){LIVE=false;LS.set('live',false);if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchId=null;try{lock&&lock.release()}catch(e){}lock=null;if(S.gps){S.gps={...S.gps,live:false};save()}}
function gpsLiveToggle(){LIVE?(stopGps(),gmsg('Live GPS off.')):startGps();update()}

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
function renderWx(){update()}
function drawWxMap(){const g=G.wx;if(!g)return;g.innerHTML='';if(!ALERTS.ok)return;const r=R();for(const a of ALERTS){const m0=Math.max(0,a.m0-22),m1=Math.min(total(),a.m1+22),pts=r.line.filter((p,i)=>r.cum[i]>=m0&&r.cum[i]<=m1);
  const sev=a.sev==='Extreme'||a.sev==='Severe';el('path',{d:pathOf([ptAt(m0),...pts,ptAt(m1)]),fill:'none',stroke:sev?'var(--red)':'var(--orange)','stroke-opacity':.2,'stroke-width':20,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'},g)}}
setInterval(()=>{if(document.visibilityState==='visible')wxAlerts()},5*60e3);

// ---------- start ----------
header();base();fit(0,total());update(true);focusVan();
if(LIVE&&navigator.geolocation){LIVE=false;startGps()}
fetch('data/roads.json').then(r=>r.ok?r.json():null).then(j=>{if(j){RD=j;LBL=j.l.sort((a,b)=>b[4]-a[4]);buildGraph();rkey='';drawRoads();scheduleReach()}}).catch(()=>{});
fetch('data/states.json').then(r=>r.ok?r.json():null).then(j=>{if(j){states=j;base();apply()}}).catch(()=>{});
$('ver').textContent=VERSION;showTab(TAB);if(KEY){startSync();askRole()}else showLock();
syncStat();
// Offline cache. When a new version finishes installing, reload once so nobody has to open the app twice.
if('serviceWorker' in navigator&&location.protocol==='https:'){const had=!!navigator.serviceWorker.controller;let done=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!done&&!(document.activeElement&&document.activeElement.matches('input,textarea'))){done=true;location.reload()}});
  navigator.serviceWorker.register('sw.js').then(r=>{document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')r.update().catch(()=>{})})}).catch(()=>{})}
})();
