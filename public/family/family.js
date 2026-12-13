// Roofoos Travel family page: read-only view of the trip plus cheers. Uses the FAMILY_KEY passphrase.
(async()=>{
'use strict';
const $=id=>document.getElementById(id);
const LS={get:(k,d)=>{try{const v=localStorage.getItem('roofoos:'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set:(k,v)=>{try{localStorage.setItem('roofoos:'+k,JSON.stringify(v))}catch(e){}},del:k=>{try{localStorage.removeItem('roofoos:'+k)}catch(e){}}};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const H=3600e3,D=86400e3,TZ={'-8':'PT','-7':'MT','-6':'CT'},WD=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const L=(t,tz)=>new Date(t+tz*H);
const fT=(t,tz)=>{const d=L(t,tz);let h=d.getUTCHours();const ap=h<12?'am':'pm';h=h%12||12;return`${h}:${String(d.getUTCMinutes()).padStart(2,'0')} ${ap} ${TZ[tz]}`};
const fD=(t,tz)=>{const d=L(t,tz);return`${WD[d.getUTCDay()]} ${MO[d.getUTCMonth()]} ${d.getUTCDate()}`};
const num=n=>Math.round(n).toLocaleString('en-US');
const ago=t=>{const m=Math.round((Date.now()-t)/60e3);return m<1?'just now':m<60?`${m} min ago`:m<1440?`${Math.floor(m/60)} h ${m%60} min ago`:`${Math.floor(m/1440)} days ago`};
let toastT;const toast=m=>{const t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),3000)};
const STATUS={road:'On the road',fuel:'Stopped for gas or food',rest:'Taking a rest',night:'Done driving for the night',wx:'Waiting out the weather',ok:'All good'};
const MOODS=['😫','🙁','😐','🙂','😄'],CHEERS=['❤️','👏','☕','🚐','🙌'];

const qs=new URLSearchParams(location.search);
const IDX=await (await fetch('../trips/index.json')).json();
const TRIP_ID=(qs.get('trip')||IDX.default).replace(/[^\w-]/g,'');
const TRIP=await (await fetch(`../trips/${TRIP_ID}.json`)).json();
let STATES=null;fetch('../data/states.json').then(r=>r.json()).then(j=>{STATES=j;draw()}).catch(()=>{});

let KEY=LS.get('famkey','');
{const h=location.hash.match(/key=([^&]+)/);if(h){KEY=decodeURIComponent(h[1]);LS.set('famkey',KEY);history.replaceState(null,'',location.pathname+location.search)}}
async function api(path,opt={}){const r=await fetch(`../api/${path}${path.includes('?')?'&':'?'}trip=${encodeURIComponent(TRIP_ID)}`,{...opt,headers:{authorization:'Bearer '+KEY,'content-type':'application/json'}});
  if(r.status===401){KEY='';LS.del('famkey');showLock('That passphrase didn\'t work.');throw new Error('auth')}
  if(!r.ok){let m='';try{m=(await r.json()).error}catch(e){}const er=new Error('http');er.detail=m;throw er}return r}
function showLock(e){$('lock').hidden=false;$('lockErr').textContent=e||''}
$('lockForm').addEventListener('submit',async e=>{e.preventDefault();KEY=$('lockIn').value.trim();$('lockErr').textContent='Checking…';try{await api('family');LS.set('famkey',KEY);$('lock').hidden=true;load()}catch(err){if(err.message!=='auth')$('lockErr').textContent=err.detail||'Can\'t reach the server right now.'}});

// route geometry
let F=null,pick=null;
const RT=()=>{const k=F&&TRIP.routes[F.route]?F.route:TRIP.default;return viaRoute(TRIP,k,F&&F.via?F.via[k]:[])};
const total=()=>{const c=RT().cum;return c[c.length-1]};
function ptAt(m){const r=RT(),c=r.cum;let i=1;while(i<c.length-1&&c[i]<m)i++;const a=r.line[i-1],b=r.line[i],t=c[i]-c[i-1]?Math.max(0,Math.min(1,(m-c[i-1])/(c[i]-c[i-1]))):0;return[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]}
const townNear=m=>RT().towns.reduce((b,t)=>Math.abs(t[2]-m)<Math.abs(b[2]-m)?t:b);
const KX=Math.cos(40*Math.PI/180),P=([lo,la])=>[(lo+105)*KX,-la];

function where(){if(!F||F.mile==null)return null;const t=townNear(F.mile);
  if(F.share==='exact'&&F.gps&&Date.now()-F.gps.t<6*H)return{ll:[F.gps.lon,F.gps.lat],place:`near ${t[0]}, ${t[1]}`,t:F.gps.t,tz:t[6]};
  if(F.share==='town')return{ll:[t[4],t[3]],place:`near ${t[0]}, ${t[1]}`,t:F.posAt,tz:t[6]};
  return{ll:ptAt(F.mile),place:`near ${t[0]}, ${t[1]}`,t:F.posAt,tz:t[6]}}

function draw(){const svg=document.querySelector('.fmap svg');if(!svg||!F)return;const r=RT();
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const p of r.line){const[x,y]=P(p);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  const W=x1-x0,Hh=y1-y0,ar=4/3;let w=Math.max(W*1.12,Hh*1.2*ar),h=w/ar;const vb=[(x0+x1)/2-w/2,(y0+y1)/2-h/2,w,h];svg.setAttribute('viewBox',vb.join(' '));
  const u=w/(svg.clientWidth||600),path=pts=>'M'+pts.map(p=>P(p).map(v=>v.toFixed(3)).join(',')).join('L');
  let o='';if(STATES)for(const s of STATES)o+=`<path d="${s.r.map(q=>path(q)+'Z').join('')}" fill="var(--land)" stroke="var(--border)" stroke-width="1" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  o+=`<path d="${path(r.line)}" fill="none" stroke="var(--route-case)" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><path d="${path(r.line)}" fill="none" stroke="var(--route)" stroke-width="4.5" stroke-linecap="round" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  if(F.trail&&F.trail.length>1)o+=`<path d="${path(F.trail.map(t=>[t[2],t[1]]))}" fill="none" stroke="var(--trail)" stroke-width="2" stroke-dasharray="0.5 4.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
  const a=r.towns[0],b=r.towns[r.towns.length-1];for(const t of[a,b]){const p=P([t[4],t[3]]);o+=`<circle cx="${p[0]}" cy="${p[1]}" r="${5*u}" fill="var(--land)" stroke="var(--route)" stroke-width="${2.5*u}"/><text x="${p[0]}" y="${p[1]+20*u}" text-anchor="middle" font-size="${13*u}" font-weight="650" fill="var(--ink)" stroke="var(--halo)" stroke-width="${3*u}" stroke-linejoin="round" paint-order="stroke" font-family="inherit">${esc(t[0])}</text>`}
  const W0=where();if(W0){const p=P(W0.ll);o+=`<g transform="translate(${p[0]},${p[1]}) scale(${u})"><circle r="26" fill="var(--route)" fill-opacity=".14"/><circle r="17" fill="#fff" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.25))"/><circle r="14" fill="var(--route)"/><path d="M-8.5,3.5V-3.2Q-8.5,-5.5 -6.2,-5.5H3.2Q4.6,-5.5 5.4,-4.3L8.2,-0.6Q8.7,0 8.7,0.8V3.5Z" fill="#fff"/><path d="M3.6,-4.1H4.9L6.9,-1.3H3.6Z" fill="var(--route)"/><circle cx="-4.6" cy="3.9" r="2.2" fill="var(--route)" stroke="#fff" stroke-width="1.3"/><circle cx="4.6" cy="3.9" r="2.2" fill="var(--route)" stroke="#fff" stroke-width="1.3"/></g>`}
  svg.innerHTML=o}

const IMG={};
async function photo(id,thumb){const k=id+(thumb?'t':'f');if(IMG[k])return IMG[k];const r=await fetch(`../api/photo?trip=${encodeURIComponent(TRIP_ID)}&id=${id}${thumb?'&s=thumb':''}`,{headers:{authorization:'Bearer '+KEY}});if(!r.ok)throw 0;return IMG[k]=URL.createObjectURL(await r.blob())}

function render(){const names=F.names||{},drv=names.driver||'',W0=where(),end=total(),m=F.mile,tz=W0?W0.tz:RT().towns[0][6],pub=F.pub||{};
  const posts=F.posts||[],st=posts.find(p=>p.kind==='status'),md=posts.find(p=>p.kind==='mood');
  const title=drv?`${drv}'s road trip`:'The road trip';document.title=`${title} · ${TRIP.title}`;
  const feed=posts.map(p=>{const t=p.mile!=null?townNear(p.mile):null,ptz=t?t[6]:tz,w=t?` · near ${esc(t[0])}`:'',who=esc(p.who||(p.role==='driver'?drv||'Driver':'Co-pilot'));
    let b;if(p.kind==='status')b=`<div class="pi"><span class="emo">📍</span><span><b>${esc(STATUS[p.text]||p.text)}</b><small>${fT(p.t,ptz)}${w}</small></span></div>`;
    else if(p.kind==='mood')b=`<div class="pi"><span class="emo">${MOODS[(p.mood||3)-1]}</span><span><b>${who} is feeling ${['rough','meh','okay','good','great'][(p.mood||3)-1]}</b><small>${fT(p.t,ptz)}</small></span></div>`;
    else if(p.kind==='milestone')b=`<div class="pi"><span class="emo">🏁</span><span><b>${esc(p.text)}</b><small>${fT(p.t,ptz)}</small></span></div>`;
    else if(p.kind==='cheer')b=`<div class="pi"><span class="emo">${esc(p.emoji||'❤️')}</span><span><b>${who}${p.text?`: ${esc(p.text)}`:''}</b><small>${fT(p.t,ptz)}</small></span></div>`;
    else b=`${p.photo?`<img data-photo="${p.photo}" class="ph" alt="Photo">`:''}${p.text?`<p class="nt">${esc(p.text)}</p>`:''}<small class="pm">${who} · ${fT(p.t,ptz)}${w}</small>`;
    return{d:fD(p.t,ptz),h:`<div class="post k-${p.kind}"${p.photo?` data-big="${p.photo}"`:''}>${b}</div>`}});
  let fh='',day='';for(const x of feed){if(x.d!==day){day=x.d;fh+=`<div class="sec">${x.d===fD(Date.now(),tz)?'Today':x.d}</div>`}fh+=x.h}
  const done=m!=null&&m>=end-3;
  const intro=!LS.get('famHelp',false)||showHelp;
  $('fam').innerHTML=`<header class="lt row0"><div><p>${esc(TRIP.title)}</p><h1>${esc(title)}</h1></div><button class="fab gear" id="helpBtn" aria-label="What you can do here"><b style="font-size:18px">?</b></button></header>
  ${intro?`<div class="card"><h3 style="margin:0 0 8px;font-size:17px">What you can do here</h3><div class="hl"><span>📍</span><p>See roughly where ${esc(drv||'they')} ${drv?'is':'are'} and how far along. ${esc(drv||'The driver')} decides how exact the location is.</p></div><div class="hl"><span>❤️</span><p>Send a cheer or a short message. It pops up on ${esc(drv?drv+'\'s':'their')} phone.</p></div><div class="hl"><span>📷</span><p>Follow notes, photos and milestones. Tap a photo to see it full size.</p></div><div class="hl"><span>🔄</span><p>This page updates itself every minute. Add it to your Home Screen to check in easily.</p></div><button class="btn" id="helpOk" style="width:100%;margin-top:6px">Got it</button></div>`:''}
  <div class="card hero"><div class="lbl"><i class="live ${W0&&Date.now()-W0.t<30*60e3?'on':''}"></i>${F.share==='hidden'?'Location paused':F.share==='delayed'?'About 45 minutes ago':'Last seen'}</div>
    <h2>${done?`Arrived in ${esc(RT().towns[RT().towns.length-1][0])}`:W0?esc(W0.place.replace(/^near /,'Near ')):'Somewhere on the road'}</h2>
    <p>${W0&&W0.t?`Updated ${ago(W0.t)}`:F.share==='hidden'?'The driver has paused location sharing.':''}${st?` · ${esc(STATUS[st.text]||st.text)}`:''}${md?` · feeling ${MOODS[(md.mood||3)-1]}`:''}</p>
    ${m!=null?`<div class="prog"><i style="width:${Math.min(100,m/end*100).toFixed(1)}%"></i></div><div class="progl"><span>${num(m)} of ${num(end)} mi</span><span>${Math.round(m/end*100)}%</span></div>`:''}
    ${!done&&pub.arrive?`<p class="line">Arrives about <b>${esc(pub.arrive)}</b></p>`:''}${!done&&pub.tonight?`<p class="line">Tonight: <b>${esc(pub.tonight)}</b></p>`:''}${pub.wx?`<p class="line warn">Weather on the way: ${esc(pub.wx)}</p>`:''}</div>
  <div class="fmap"><svg role="img" aria-label="Map of the route and where the van is"></svg></div>
  <div class="sec">Send ${esc(drv||'them')} a cheer</div><div class="card">
    <div class="cheerrow">${CHEERS.map(e=>`<button data-emo="${e}" class="${pick===e?'on':''}" aria-label="Cheer ${e}">${e}</button>`).join('')}</div>
    <input class="field" id="cText" maxlength="280" placeholder="Add a short message (optional)" autocomplete="off">
    <input class="field" id="cWho" maxlength="40" placeholder="Your name" value="${esc(LS.get('famname',''))}" autocomplete="name">
    <button class="btn fill big" id="cSend" style="width:100%;margin-top:12px">Send</button></div>
  ${fh||'<p class="foot">Notes, photos and milestones will show up here as the trip goes.</p>'}
  <p class="foot">Updates every minute. Shared from Roofoos Travel ${esc(self.APP_VERSION||'')}.</p>`;
  draw();for(const im of document.querySelectorAll('img[data-photo]'))photo(+im.dataset.photo,true).then(u=>im.src=u).catch(()=>{})}

let showHelp=false;
document.addEventListener('click',async e=>{if(e.target.closest('#helpBtn')){showHelp=true;render();return}if(e.target.id==='helpOk'){showHelp=false;LS.set('famHelp',true);render();return}const em=e.target.closest('[data-emo]');if(em){pick=pick===em.dataset.emo?null:em.dataset.emo;for(const b of document.querySelectorAll('[data-emo]'))b.classList.toggle('on',b.dataset.emo===pick);return}
  const big=e.target.closest('[data-big]');if(big){try{window.open(await photo(+big.dataset.big,false),'_blank')}catch(err){}return}
  if(e.target.id==='cSend'){const text=$('cText').value.trim(),who=$('cWho').value.trim();if(!text&&!pick)return toast('Pick an emoji or write a message.');LS.set('famname',who);
    e.target.disabled=true;try{await api('cheer',{method:'POST',body:JSON.stringify({text,emoji:pick||'❤️',who:who||'Family'})});pick=null;toast('Sent!');load()}catch(err){if(err.message!=='auth')toast(err.detail||'Couldn\'t send right now.')}finally{e.target.disabled=false}}});

let busy=false;
async function load(){if(!KEY||busy)return;if(document.activeElement&&document.activeElement.matches('#cText,#cWho'))return;busy=true;try{F=await (await api('family')).json();render()}catch(e){if(e.message!=='auth'&&!F)$('fam').innerHTML=`<div class="card"><p>${esc(e.detail||'Can\'t reach the trip right now. It will retry.')}</p></div>`}finally{busy=false}}
if(KEY)load();else showLock();
setInterval(()=>{if(document.visibilityState==='visible')load()},60e3);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')load()});
window.addEventListener('resize',draw);
})();
