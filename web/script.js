'use strict';
const video=document.getElementById('video'),box=document.getElementById('box'),playBtn=document.getElementById('playBtn'),fitBtn=document.getElementById('fitBtn'),fullIcon=document.getElementById('fullIcon'),overlay=document.getElementById('overlay'),loader=document.getElementById('loader'),placeholder=document.getElementById('placeholder'),chLabel=document.getElementById('chLabel');
let channels=[],favorites=JSON.parse(localStorage.getItem('favChannels')||'[]').filter(f=>typeof f==='string'&&f.startsWith('http')),currentIdx=parseInt(localStorage.getItem('savedChannelIdx'))||0,isFill=false,isFavOpen=false,activeTab='all',hls,controlTimer,isFullscreen=false,wakeLock=null;
async function reqWakeLock(){try{if('wakeLock' in navigator){wakeLock=await navigator.wakeLock.request('screen');}}catch(_){}}
function relWakeLock(){if(wakeLock){wakeLock.release();wakeLock=null;}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!video.paused)reqWakeLock();});

/* TOAST */
function toast(msg,type='info',ms=3000){
  const icons={success:'fa-circle-check',error:'fa-circle-xmark',info:'fa-circle-info'};
  const el=document.createElement('div');
  el.className=`toast ${type}`;
  el.innerHTML=`<i class="fas ${icons[type]||icons.info}"></i>${msg}`;
  document.getElementById('toastWrap').appendChild(el);
  setTimeout(()=>{el.classList.add('hide');el.addEventListener('animationend',()=>el.remove(),{once:true});},ms);
}

/* PLAYLIST MANAGER */
const DEFAULT_PL={id:'default',name:'Default',url:'https://iptv-org.github.io/iptv/index.m3u'};
let playlists=JSON.parse(localStorage.getItem('userPlaylists')||'null')||[DEFAULT_PL];
let activePlId=localStorage.getItem('activePlId')||'default';
let defaultPlId=localStorage.getItem('defaultPlId')||'default';
let cachedPl={};
/* FETCH PLAYLIST PAGE */
let fetchedChannels=[];       // all parsed channels from fetched m3u
let fetchedTree=[];           // [{name,flag,ids,cats:[{label,icon,ids}]}]
let picked=new Set();         // indexes into fetchedChannels

function openFetchPage(url,edit){
  ftMode=edit?'edit':'add';
  const el=document.getElementById('fetchOverlay');
  el.style.display='block'; el.classList.add('entering');
  el.addEventListener('animationend',()=>el.classList.remove('entering'),{once:true});
  el.scrollTop=0;
  document.body.style.overflow='hidden';
  document.getElementById('fetcherUrlIn').value=url||'';
  document.getElementById('ftUrlCard').style.display=edit?'none':'';
  document.getElementById('fetcherFetchBtn').style.visibility=edit?'hidden':'';
  document.getElementById('ftTitle').textContent=edit?'Edit picked channels':'Pick channels';
  document.getElementById('fetcherTreeSection').style.display='none';
  document.getElementById('fetcherTree').innerHTML='';
  document.getElementById('fetcherMsg').textContent='';
  document.getElementById('fetcherLoadBtn').disabled=true;
  document.getElementById('ftInfo').textContent='';
  picked=new Set();
  if(edit){
    fetchedChannels=cur().picks.map(c=>({...c}));
    buildFetcherTree(fetchedChannels); renderFetcherTree();
    document.getElementById('fetcherTreeSection').style.display='block';
  }else if(url) fetchPlaylistChannels();
}

function closeFetchPage(){
  document.getElementById('fetchOverlay').style.display='none';
  document.body.style.overflow='';
  fetchedChannels=[]; fetchedTree=[]; picked=new Set();
}

async function fetchPlaylistChannels(){
  const url=document.getElementById('fetcherUrlIn').value.trim();
  if(!url||!url.startsWith('http')){ toast('Please enter a valid M3U URL.','error'); return; }
  const btn=document.getElementById('fetcherFetchBtn');
  const loadBtn=document.getElementById('fetcherLoadBtn');
  const msg=document.getElementById('fetcherMsg');
  const treeSec=document.getElementById('fetcherTreeSection');
  const treeEl=document.getElementById('fetcherTree');
  btn.disabled=true; btn.innerHTML='<i class="fas fa-rotate-right fa-spin"></i>';
  loadBtn.disabled=true;
  msg.innerHTML='<i class="fas fa-circle-notch fa-spin"></i> Loading channels…';
  try{
    showProg('Fetching playlist…',10);
    const apiUrl=url?`/api/get-channels?url=${encodeURIComponent(url)}`:'/api/get-channels';
    const get=async()=>{const r=await fetch(apiUrl); if(!r.ok) throw new Error(r.status); return r.json();};
    const {channels:list}=await get().catch(get);
    showProg('Parsing channels…',50);
    const parsed=list.map((c,i)=>({...c,id:i+1,cat:getCat(c),src:url}));
    const again=fetchedChannels.length>0;   // refresh: keep what is ticked now
    const have=new Set(again?[...picked].map(i=>fetchedChannels[i].url):cur().picks.map(c=>c.url));
    fetchedChannels=parsed;
    buildFetcherTree(parsed);
    if(again||parsed.some(c=>have.has(c.url))) picked=new Set(parsed.flatMap((c,i)=>have.has(c.url)?[i]:[]));
    renderFetcherTree();
    treeSec.style.display='block';
    msg.textContent=`${parsed.length} channel${parsed.length!==1?'s':''} found`;
    toast(`${parsed.length} channel loaded from playlist`,'info');
  }catch(e){
    console.error(e);
    msg.textContent='Could not load channels. Tap refresh to try again.';
    toast('Failed to fetch playlist','error');
  }finally{
    showProg('',100);
    setTimeout(hideProg,400);
    btn.disabled=false; btn.innerHTML='<i class="fas fa-rotate-right"></i>';
    if(fetchedChannels.length) ftSync();
  }
}

/* Country: tvg-country / tvg-id suffix (iptv-org: "Name.af@SD"), else whole-word match */
let regionNames=null; try{regionNames=new Intl.DisplayNames(['en'],{type:'region'});}catch(_){}
const hasWord=(t,k)=>new RegExp('(^|[^a-z0-9])'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'($|[^a-z0-9])').test(t);
function countryOf(ch){
  let code=(ch.country||'').split(/[;,]/)[0].trim().toLowerCase()||((ch.tvgId||'').match(/\.([a-z]{2})(@|$)/i)||[])[1];
  if(code){
    code=code.toLowerCase(); if(code==='uk') code='gb';
    const c=COUNTRIES.find(x=>x.code===code); if(c) return c;
    let name=code.toUpperCase(); try{name=regionNames.of(name);}catch(_){}
    return {name,flag:'🌐'};
  }
  const t=(ch.name+' '+(ch.group||'')).toLowerCase();
  return COUNTRIES.find(c=>c.code!=='world'&&c.code!=='intl'&&hasWord(t,c.name.toLowerCase()))||{name:'Other',flag:'🌐'};
}

function buildFetcherTree(parsed){
  const map=new Map();
  parsed.forEach((ch,i)=>{
    const c=countryOf(ch);
    if(!map.has(c.name)) map.set(c.name,{name:c.name,flag:c.flag,ids:[],cats:new Map()});
    const n=map.get(c.name); n.ids.push(i);
    if(!n.cats.has(ch.cat)){
      const k=CATS.find(x=>x.id===ch.cat)||{label:'Other',icon:'fa-ellipsis'};
      n.cats.set(ch.cat,{id:ch.cat,label:k.label,icon:k.icon,ids:[]});
    }
    n.cats.get(ch.cat).ids.push(i);
  });
  fetchedTree=[...map.values()].map(n=>({...n,cats:[...n.cats.values()]}))
    .sort((a,b)=>(a.name==='Other')-(b.name==='Other')||a.name.localeCompare(b.name));
  picked=new Set(parsed.map((_,i)=>i));   // default: everything selected
}

function escHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function ftNode(key,icon,label,count){
  return `<div class="ft-node" data-key="${key}"><div class="ft-row" onclick="ftOpen(event,this)">
    <input type="checkbox" data-key="${key}" onchange="ftToggle(this)">${icon}<span class="ft-name">${escHtml(label)}</span>
    <span class="ft-num">${count}</span><i class="fas fa-chevron-down ft-chev"></i></div><div class="ft-body"></div></div>`;
}
function renderFetcherTree(){
  document.getElementById('fetcherTree').innerHTML=fetchedTree.length
    ?fetchedTree.map((n,i)=>ftNode(String(i),`<span>${n.flag}</span>`,n.name,n.ids.length)).join('')
    :'<div class="fetcher-empty">No channels found</div>';
  ftSync();
}
/* key: "" = all, "3" = country, "3.1" = category */
function ftIds(key){
  if(key==='') return fetchedChannels.map((_,i)=>i);
  const [c,k]=key.split('.');
  return k===undefined?fetchedTree[c].ids:fetchedTree[c].cats[k].ids;
}
function ftOpen(e,row){
  if(e.target.tagName==='INPUT') return;
  const node=row.parentElement,body=row.nextElementSibling,key=node.dataset.key;
  node.classList.toggle('open');
  if(body.childElementCount) return;   // render lazily, once
  if(key.includes('.')) ftMore(body,key,0);
  else body.innerHTML=fetchedTree[key].cats.map((c,j)=>ftNode(key+'.'+j,`<i class="fas ${c.icon}"></i>`,c.label,c.ids.length)).join('');
  ftSync();
}
function ftMore(body,key,from){
  const ids=ftIds(key);
  body.insertAdjacentHTML('beforeend',ids.slice(from,from+100).map(i=>`<label class="ft-row"><input type="checkbox" data-ch="${i}" onchange="ftToggle(this)"><span class="ft-name">${escHtml(fetchedChannels[i].name)}</span></label>`).join(''));
  if(ids.length>from+100){
    const b=document.createElement('button'); b.className='ft-more'; b.textContent=`Show more (${ids.length-from-100} left)`;
    b.onclick=()=>{b.remove();ftMore(body,key,from+100);ftSync();};
    body.appendChild(b);
  }
}
function ftToggle(box){
  const ids=box.dataset.ch!==undefined?[+box.dataset.ch]:ftIds(box.dataset.key||'');
  ids.forEach(i=>box.checked?picked.add(i):picked.delete(i));
  ftSync();
}
function ftSync(){
  const set=(box,ids)=>{ let n=0; ids.forEach(i=>{if(picked.has(i))n++;}); box.checked=n>0&&n===ids.length; box.indeterminate=n>0&&n<ids.length; };
  document.querySelectorAll('#fetcherTree input').forEach(b=>{
    if(b.dataset.ch!==undefined) b.checked=picked.has(+b.dataset.ch); else set(b,ftIds(b.dataset.key));
  });
  set(document.getElementById('ftAll'),ftIds(''));
  let countries=0; const cats=new Set();
  fetchedTree.forEach(n=>{
    let any=false;
    n.cats.forEach(c=>{ if(c.ids.some(i=>picked.has(i))){cats.add(c.id);any=true;} });
    if(any) countries++;
  });
  const pl=(n,one,many)=>`${n} ${n===1?one:many}`;
  document.getElementById('ftInfo').textContent=`${pl(countries,'country','countries')}, ${pl(cats.size,'category','categories')}, ${pl(picked.size,'channel','channels')}`;
  document.getElementById('fetcherLoadBtn').disabled=!picked.size&&ftMode!=='edit'&&!fetchedChannels.some(c=>cur().picks.some(m=>m.url===c.url));
}

async function loadSelectedChannels(){
  const p=cur(), sel=fetchedChannels.filter((_,i)=>picked.has(i));
  if(ftMode==='edit') p.picks=sel;
  else{
    const src=new Set(fetchedChannels.map(c=>c.url)), had=new Set(p.picks.map(c=>c.url)), keep=new Set(sel.map(c=>c.url));
    const fresh=new Map(sel.map(c=>[c.url,c]));
    p.picks=p.picks.filter(c=>!src.has(c.url)||keep.has(c.url)).map(c=>fresh.get(c.url)||c).concat(sel.filter(c=>!had.has(c.url)));
  }
  p.on=true; await save(); closeFetchPage(); renderPl(); await rebuild();
  toast(`${escHtml(p.name)}: ${p.picks.length} picked`,'success');
}

/* PLAYLISTS: {id,name,on,sources:[full links],picks:[channels]} */
let lists=[],openId=null,cache={},ftMode='add',playingUrl='';
const cur=()=>lists.find(p=>p.id===openId);
const newList=(name,o={})=>({id:'l'+Date.now()+Math.random().toString(36).slice(2,6),name,on:false,sources:[],picks:[],...o});
function idb(mode,fn){
  return new Promise((ok,no)=>{
    const o=indexedDB.open('stream',1);
    o.onupgradeneeded=()=>o.result.createObjectStore('kv');
    o.onerror=()=>no(o.error);
    o.onsuccess=()=>{ const t=o.result.transaction('kv',mode),r=fn(t.objectStore('kv')); t.oncomplete=()=>{o.result.close();ok(r.result);}; t.onerror=()=>no(t.error); };
  });
}
async function save(){ try{await idb('readwrite',s=>s.put(lists,'lists'));}catch(e){console.error(e);toast('Could not save','error');} }
function openPlaylists(){ openId=null; document.getElementById('plOverlay').style.display='block'; document.body.style.overflow='hidden'; renderPl(); }
function plBack(){ if(openId){openId=null;renderPl();return;} document.getElementById('plOverlay').style.display='none'; document.body.style.overflow=''; }
function openList(id){ openId=id; renderPl(); }
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const plMeta=l=>[l.sources.length?plural(l.sources.length,'link'):'',l.picks.length?`${l.picks.length} picked`:''].filter(Boolean).join(' · ')||'Empty';
const hostOf=u=>{try{return new URL(u).hostname;}catch(_){return u;}};
function renderPl(){
  const p=cur(), body=document.getElementById('plBody');
  document.getElementById('plTitle').textContent=p?p.name:'Playlists';
  if(!p){
    body.innerHTML=(lists.length?`<div class="pm-card">${lists.map((l,i)=>`<div class="pm-item">
        <button class="pm-open" onclick="openList('${l.id}')"><span class="pm-ico"><i class="fas fa-list"></i></span><span class="pm-text"><span class="pm-name">${escHtml(l.name)}</span><span class="pm-meta">${plMeta(l)}</span></span></button>
        ${i?`<button class="pm-icon-btn" aria-label="Move up" onclick="moveUp(${i})"><i class="fas fa-arrow-up"></i></button>`:''}
        <input type="checkbox" class="pm-switch" aria-label="Show ${escHtml(l.name)}" ${l.on?'checked':''} onchange="toggleList(${i},this.checked)">
      </div>`).join('')}</div>`:'<div class="pm-card pm-empty">No playlists yet. Create one below.</div>')
      +`<div class="pm-label">New playlist</div><div class="pm-row"><input class="pm-input" id="plNewIn" placeholder="Playlist name" onkeydown="if(event.key==='Enter')createList()"><button class="pm-btn primary" onclick="createList()">Create</button></div>`;
    return;
  }
  const fresh=p.name==='Default'&&!p.sources.length&&!p.picks.length;
  const rows=p.sources.map((u,i)=>`<div class="pm-item"><span class="pm-ico"><i class="fas fa-link"></i></span><span class="pm-text"><span class="pm-name">${escHtml(hostOf(u))}</span><span class="pm-meta">${cache[u]?plural(cache[u].length,'channel')+' · ':''}${escHtml(u)}</span></span><button class="pm-icon-btn" aria-label="Remove link" onclick="removeSource(${i})"><i class="fas fa-trash"></i></button></div>`).join('')
    +(p.picks.length?`<div class="pm-item"><span class="pm-ico"><i class="fas fa-check"></i></span><span class="pm-text"><span class="pm-name">Picked channels</span><span class="pm-meta">${plural(p.picks.length,'channel')}</span></span><button class="pm-btn" onclick="openFetchPage('',true)">Edit</button></div>`:'');
  body.innerHTML=`<div class="pm-label" style="margin-top:0">Add channels</div>
    <div class="pm-card pm-pad"><input class="pm-input" id="plUrlIn" type="url" placeholder="M3U link (https://...)" value="${fresh?escHtml(DEFAULT_PL.url):''}">
      <div class="pm-two"><button class="pm-btn primary" onclick="addAll()">Add all</button><button class="pm-btn" onclick="pickFrom()">Pick channels</button></div></div>
    <div class="pm-label">In this playlist</div>
    <div class="pm-card">${rows||'<div class="pm-empty">Nothing here yet. Paste a link above.</div>'}</div>
    <div class="pm-label">Name</div>
    <div class="pm-row"><input class="pm-input" id="plNameIn" value="${escHtml(p.name)}" onkeydown="if(event.key==='Enter')renameList()"><button class="pm-btn" onclick="renameList()">Rename</button></div>
    <button class="pm-btn danger" onclick="deleteList(this)">Delete playlist</button>`;
}
async function changed(){ await save(); renderPl(); await rebuild(); }
function toggleList(i,on){ lists[i].on=on; changed(); }
function moveUp(i){ [lists[i-1],lists[i]]=[lists[i],lists[i-1]]; changed(); }
function createList(){ const n=document.getElementById('plNewIn').value.trim(); if(!n){toast('Type a name first','info');return;} const l=newList(n); lists.push(l); openId=l.id; changed(); }
function renameList(){ const n=document.getElementById('plNameIn').value.trim(); if(n){cur().name=n;changed();} }
function deleteList(b){ if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to delete';return;} lists=lists.filter(l=>l.id!==openId); openId=null; changed(); }
function removeSource(i){ cur().sources.splice(i,1); changed(); }
function linkIn(){ const u=document.getElementById('plUrlIn').value.trim(); if(u.startsWith('http')) return u; toast('Enter a valid M3U link','error'); }
function addAll(){ const u=linkIn(); if(!u)return; const p=cur(); if(!p.sources.includes(u)) p.sources.push(u); p.on=true; changed(); }
function pickFrom(){ const u=linkIn(); if(u) openFetchPage(u); }

/* PROGRESS */
function showProg(txt,pct){ document.getElementById('progWrap').style.display='block'; document.getElementById('progFill').style.width=pct+'%'; document.getElementById('progTxt').textContent=txt; }
function hideProg(){ document.getElementById('progWrap').style.display='none'; }

/* LOAD */
let buildNo=0;
async function rebuild(){
  const no=++buildNo;
  for(const url of new Set(lists.filter(l=>l.on).flatMap(l=>l.sources))){
    if(cache[url]) continue;
    try{
      showProg('Loading channels…',30);
      const res=await fetch(`/api/get-channels?url=${encodeURIComponent(url)}`);
      if(!res.ok) throw new Error(res.status);
      cache[url]=(await res.json()).channels.map(c=>({...c,cat:getCat(c),src:url}));
    }catch(e){ console.error(e); toast('Could not load a link','error'); }
  }
  if(no!==buildNo) return;
  hideProg();
  const seen=new Set();     // playlist order = priority, no duplicates
  channels=lists.filter(l=>l.on).flatMap(l=>[l.picks,...l.sources.map(u=>cache[u]||[])].flat())
    .filter(c=>!seen.has(c.url)&&seen.add(c.url)).map((c,i)=>({...c,id:i+1,cat:c.cat||'other',origName:c.origName||c.name,name:nameOf(c)}));
  cachedPl={...cache,picks:lists.flatMap(l=>l.picks)};
  currentIdx=channels.findIndex(c=>c.url===playingUrl);
  renderAll();
}
async function loadActivePl(){ cache={}; await rebuild(); }
async function init(){
  try{ lists=(await idb('readonly',s=>s.get('lists')))||null; }catch(e){ console.error(e); lists=null; }
  if(!lists){
    let my=[],old=[];       // carry over the previous version
    try{ my=(await idb('readonly',s=>s.get('my')))||JSON.parse(localStorage.getItem('customSelectedChannels')).channels||[]; }catch(_){}
    try{ old=JSON.parse(localStorage.getItem('playlists2'))||[]; }catch(_){}
    lists=[newList('Default',{picks:my,on:my.length>0}),
      ...old.filter(p=>p.url!==DEFAULT_PL.url).map(p=>newList(p.name,{sources:[p.url],on:!!p.on}))];
    await save();
  }
  await rebuild();
  const i=parseInt(localStorage.getItem('savedChannelIdx'))||0;
  if(channels[i]) openChannel(i);
}

/* COUNTRY FILTER */
const COUNTRIES=[
  {code:'world',name:'World',flag:'🌍',keys:[]},
  {code:'af',name:'Afghanistan',flag:'🇦🇫',keys:['afghanistan','afghan','tolo','1tv afghanistan','ariana','lemar','shamshad']},
  {code:'al',name:'Albania',flag:'🇦🇱',keys:['albania','albanian','tvsh','top channel','vizion plus']},
  {code:'dz',name:'Algeria',flag:'🇩🇿',keys:['algeria','algerian','entv','dzair tv','chorouk']},
  {code:'ao',name:'Angola',flag:'🇦🇴',keys:['angola','angolan','tpa','record angola','tv zimbo']},
  {code:'ar',name:'Argentina',flag:'🇦🇷',keys:['argentina','argentine','telefe','canal 13 argentina','tn','el trece','crónica']},
  {code:'am',name:'Armenia',flag:'🇦🇲',keys:['armenia','armenian','1tv armenia','shant','armenia tv']},
  {code:'au',name:'Australia',flag:'🇦🇺',keys:['australia','australian','abc australia','sbs','nine network','seven network','ten network','foxtel']},
  {code:'at',name:'Austria',flag:'🇦🇹',keys:['austria','austrian','orf','puls 4']},
  {code:'az',name:'Azerbaijan',flag:'🇦🇿',keys:['azerbaijan','azerbaijani','ictimai','space tv','aztv']},
  {code:'bh',name:'Bahrain',flag:'🇧🇭',keys:['bahrain','bahraini','brtc']},
  {code:'bd',name:'Bangladesh',flag:'🇧🇩',keys:['bangladesh','bangla','বাংলা','btv','atn','channel i','maasranga','deepto','desh tv','bijoy','sa tv','my tv','nexus','rtv','ntv','ekattor','boishakhi','gtv','r plus','shomoy','somoy','jamuna','independent','dbc']},
  {code:'by',name:'Belarus',flag:'🇧🇾',keys:['belarus','belarusian','ont','belteleradio']},
  {code:'be',name:'Belgium',flag:'🇧🇪',keys:['belgium','belgian','vrt','rtbf','vtm']},
  {code:'bt',name:'Bhutan',flag:'🇧🇹',keys:['bhutan','bhutanese','bbs']},
  {code:'bo',name:'Bolivia',flag:'🇧🇴',keys:['bolivia','bolivian','bolivia tv','red uno','unitel']},
  {code:'ba',name:'Bosnia',flag:'🇧🇦',keys:['bosnia','bosnian','bhrt','fena','rtrs']},
  {code:'br',name:'Brazil',flag:'🇧🇷',keys:['brazil','globo','sbt','record','band tv','redetv','sportv','canal brasil']},
  {code:'bn',name:'Brunei',flag:'🇧🇳',keys:['brunei','rtb']},
  {code:'bg',name:'Bulgaria',flag:'🇧🇬',keys:['bulgaria','bulgarian','bnt','btv','nova tv bulgaria']},
  {code:'kh',name:'Cambodia',flag:'🇰🇭',keys:['cambodia','cambodian','tvk','bayon','cnc','ppctv']},
  {code:'cm',name:'Cameroon',flag:'🇨🇲',keys:['cameroon','cameroonian','crtv','canal 2 cameroon']},
  {code:'ca',name:'Canada',flag:'🇨🇦',keys:['canada','canadian','cbc canada','ctv','global tv','city tv','tsn','sportsnet']},
  {code:'cl',name:'Chile',flag:'🇨🇱',keys:['chile','chilean','canal 13 chile','mega','tvn','chilevisión','t13']},
  {code:'cn',name:'China',flag:'🇨🇳',keys:['china','chinese','cctv','phoenix','dragon','cgtn','iqiyi','mandarin']},
  {code:'co',name:'Colombia',flag:'🇨🇴',keys:['colombia','colombian','rcn','caracol','canal 1','canal institucional']},
  {code:'cr',name:'Costa Rica',flag:'🇨🇷',keys:['costa rica','costa rican','repretel','teletica']},
  {code:'ci',name:"Côte d'Ivoire",flag:'🇨🇮',keys:["cote d'ivoire","ivory coast","ivorian",'rti','la 1','la 2']},
  {code:'hr',name:'Croatia',flag:'🇭🇷',keys:['croatia','croatian','hrt','nova tv croatia','rtl croatia']},
  {code:'cu',name:'Cuba',flag:'🇨🇺',keys:['cuba','cuban','cubavision','canal habana']},
  {code:'cy',name:'Cyprus',flag:'🇨🇾',keys:['cyprus','cypriot','cybc','ant1 cyprus','sigma']},
  {code:'cz',name:'Czech Republic',flag:'🇨🇿',keys:['czech','ct1','nova czech','prima']},
  {code:'dk',name:'Denmark',flag:'🇩🇰',keys:['denmark','danish','dr','tv2 denmark']},
  {code:'do',name:'Dominican Republic',flag:'🇩🇴',keys:['dominican','telesistema','cdntv','color vision']},
  {code:'cd',name:'DR Congo',flag:'🇨🇩',keys:['congo','congolese','rtnc','canal kin','digital congo']},
  {code:'ec',name:'Ecuador',flag:'🇪🇨',keys:['ecuador','ecuadorian','tc television','ecuavisa','gamatv']},
  {code:'eg',name:'Egypt',flag:'🇪🇬',keys:['egypt','nile tv','cbc','ten tv','al nahar','al hayat','ott egypt','egyptian']},
  {code:'sv',name:'El Salvador',flag:'🇸🇻',keys:['el salvador','salvadoran','tdmax','canal 6 el salvador']},
  {code:'ee',name:'Estonia',flag:'🇪🇪',keys:['estonia','estonian','err','tv3 estonia']},
  {code:'et',name:'Ethiopia',flag:'🇪🇹',keys:['ethiopia','ethiopian','ebc','fana','amhara','oromia']},
  {code:'fj',name:'Fiji',flag:'🇫🇯',keys:['fiji','fijian','fiji tv','fiji one']},
  {code:'fi',name:'Finland',flag:'🇫🇮',keys:['finland','finnish','yle','mtv finland','nelonen']},
  {code:'fr',name:'France',flag:'🇫🇷',keys:['france','tf1','france 2','france 3','m6','canal+','bfm','france24','french']},
  {code:'ge',name:'Georgia',flag:'🇬🇪',keys:['georgia','georgian','gpb','imedi','rustavi 2']},
  {code:'de',name:'Germany',flag:'🇩🇪',keys:['germany','german','ard','zdf','rtl','sat1','pro7','dw','deutsch']},
  {code:'gh',name:'Ghana',flag:'🇬🇭',keys:['ghana','ghanaian','ghone','tv3 ghana','joy prime']},
  {code:'gr',name:'Greece',flag:'🇬🇷',keys:['greece','greek','ert','ant1','mega channel','star greece','alpha']},
  {code:'gt',name:'Guatemala',flag:'🇬🇹',keys:['guatemala','guatemalan','guatevision','canal antigua']},
  {code:'ht',name:'Haiti',flag:'🇭🇹',keys:['haiti','haitian','rnhtv','television nationale']},
  {code:'hn',name:'Honduras',flag:'🇭🇳',keys:['honduras','honduran','canal 5 honduras','tvc']},
  {code:'hk',name:'Hong Kong',flag:'🇭🇰',keys:['hong kong','tvb','now tv','viutv']},
  {code:'hu',name:'Hungary',flag:'🇭🇺',keys:['hungary','hungarian','mtv hungary','rtl klub','tv2 hungary']},
  {code:'is',name:'Iceland',flag:'🇮🇸',keys:['iceland','icelandic','ruv']},
  {code:'in',name:'India',flag:'🇮🇳',keys:['india','hindi','zee tv','sony','star plus','colors','&tv','sab tv','star bharat','dd national','aaj tak','india tv','zee news','republic','times now','ndtv','star gold','zee cinema','sony max','b4u','zee bollywood','star movies','sony six','sony ten','star sports','dsport','sun tv','vijay','tamil','telugu','kannada','malayalam','bengali','marathi','gujarati','punjabi']},
  {code:'id',name:'Indonesia',flag:'🇮🇩',keys:['indonesia','rcti','sctv','mnc','trans tv','metro tv','tvone','indosiar','indonesian']},
  {code:'ir',name:'Iran',flag:'🇮🇷',keys:['iran','iranian','irib','press tv','farsi','persian']},
  {code:'iq',name:'Iraq',flag:'🇮🇶',keys:['iraq','iraqi','al iraqiya','sharqiya','kurdistan','rudaw','nrt']},
  {code:'ie',name:'Ireland',flag:'🇮🇪',keys:['ireland','irish','rte','virgin media ireland','tg4']},
  {code:'intl',name:'International',flag:'🌐',keys:['international','world','global','dw','france24','al jazeera','cnn','bbc world','nhk world','cgtn','rt ','euronews','bloomberg','aljazeera']},
  {code:'jm',name:'Jamaica',flag:'🇯🇲',keys:['jamaica','jamaican','tvj','cvmtv','pbcj']},
  {code:'jp',name:'Japan',flag:'🇯🇵',keys:['japan','japanese','nhk','fuji tv','tv asahi','nippon']},
  {code:'jo',name:'Jordan',flag:'🇯🇴',keys:['jordan','jordanian','roya','jrtv']},
  {code:'kz',name:'Kazakhstan',flag:'🇰🇿',keys:['kazakhstan','kazakh','kazakh tv','haber','qazaqstan']},
  {code:'ke',name:'Kenya',flag:'🇰🇪',keys:['kenya','kenyan','kbc','citizen tv','ntv kenya','k24','swahili']},
  {code:'xk',name:'Kosovo',flag:'🇽🇰',keys:['kosovo','kosovar','rtk','klan kosova','kohavision']},
  {code:'kr',name:'South Korea',flag:'🇰🇷',keys:['korea','korean','kbs','mbc korea','sbs','tvn','arirang']},
  {code:'kw',name:'Kuwait',flag:'🇰🇼',keys:['kuwait','kuwaiti','al watan','scope tv']},
  {code:'kg',name:'Kyrgyzstan',flag:'🇰🇬',keys:['kyrgyzstan','kyrgyz','eltr','nts kyrgyzstan']},
  {code:'la',name:'Laos',flag:'🇱🇦',keys:['laos','lao','lntv']},
  {code:'lv',name:'Latvia',flag:'🇱🇻',keys:['latvia','latvian','ltv','tv3 latvia']},
  {code:'lb',name:'Lebanon',flag:'🇱🇧',keys:['lebanon','lebanese','lbc','mtv lebanon','al jadeed','otv']},
  {code:'ly',name:'Libya',flag:'🇱🇾',keys:['libya','libyan','al nabaa','allibiya']},
  {code:'lt',name:'Lithuania',flag:'🇱🇹',keys:['lithuania','lithuanian','lrt','tv3 lithuania']},
  {code:'lu',name:'Luxembourg',flag:'🇱🇺',keys:['luxembourg','luxembourgish','rtl luxembourg']},
  {code:'mk',name:'North Macedonia',flag:'🇲🇰',keys:['macedonia','macedonian','mrt','telma','sitel']},
  {code:'my',name:'Malaysia',flag:'🇲🇾',keys:['malaysia','rtm','tv3','astro','ntv7','8tv','tv9','malay']},
  {code:'mv',name:'Maldives',flag:'🇲🇻',keys:['maldives','maldivian','pstv','raajje']},
  {code:'mt',name:'Malta',flag:'🇲🇹',keys:['malta','maltese','pbs malta','tvm']},
  {code:'mu',name:'Mauritius',flag:'🇲🇺',keys:['mauritius','mauritian','mtc','mbc mauritius']},
  {code:'mx',name:'Mexico',flag:'🇲🇽',keys:['mexico','mexican','televisa','tv azteca','canal de las estrellas','foro tv','milenio']},
  {code:'md',name:'Moldova',flag:'🇲🇩',keys:['moldova','moldovan','prime tv','publika']},
  {code:'mn',name:'Mongolia',flag:'🇲🇳',keys:['mongolia','mongolian','mnb','eagle tv']},
  {code:'me',name:'Montenegro',flag:'🇲🇪',keys:['montenegro','montenegrin','rtcg']},
  {code:'ma',name:'Morocco',flag:'🇲🇦',keys:['morocco','moroccan','2m','arryadia','snrt','medi1']},
  {code:'mz',name:'Mozambique',flag:'🇲🇿',keys:['mozambique','mozambican','rtm','stv mozambique','sbm']},
  {code:'mm',name:'Myanmar',flag:'🇲🇲',keys:['myanmar','burma','mrtv','channel 7 myanmar','skynet','mntv']},
  {code:'np',name:'Nepal',flag:'🇳🇵',keys:['nepal','ntv nepal','kantipur','himalaya','avenues','abc nepal','nepali']},
  {code:'nl',name:'Netherlands',flag:'🇳🇱',keys:['netherlands','dutch','npo','rtl nederland','sbs6']},
  {code:'nz',name:'New Zealand',flag:'🇳🇿',keys:['new zealand','nz','tvnz','maori','three nz','sky sport nz']},
  {code:'ni',name:'Nicaragua',flag:'🇳🇮',keys:['nicaragua','nicaraguan','canal 2 nicaragua','tn8']},
  {code:'ng',name:'Nigeria',flag:'🇳🇬',keys:['nigeria','nigerian','nta','channels tv','arise tv','silverbird','africa magic','yoruba','igbo','hausa']},
  {code:'no',name:'Norway',flag:'🇳🇴',keys:['norway','norwegian','nrk','tv2 norway']},
  {code:'om',name:'Oman',flag:'🇴🇲',keys:['oman','omani','oman tv']},
  {code:'pk',name:'Pakistan',flag:'🇵🇰',keys:['pakistan','geo tv','ary','hum tv','express tv','samaa','bol news','abb takk','dawn news','ptv','dunya','urdu']},
  {code:'ps',name:'Palestine',flag:'🇵🇸',keys:['palestine','palestinian','al quds']},
  {code:'pa',name:'Panama',flag:'🇵🇦',keys:['panama','panamanian','telemetro','tvmax']},
  {code:'pg',name:'Papua New Guinea',flag:'🇵🇬',keys:['papua','png','nbc png']},
  {code:'py',name:'Paraguay',flag:'🇵🇾',keys:['paraguay','paraguayan','sntn','telefuturo','rpc paraguay']},
  {code:'pe',name:'Peru',flag:'🇵🇪',keys:['peru','peruvian','america tv','latina','canal n','panamericana']},
  {code:'ph',name:'Philippines',flag:'🇵🇭',keys:['philippines','abs-cbn','gma','tv5','philippine','filipino','kapamilya']},
  {code:'pl',name:'Poland',flag:'🇵🇱',keys:['poland','polish','tvp','polsat','tvn poland']},
  {code:'pt',name:'Portugal',flag:'🇵🇹',keys:['portugal','portuguese','rtp','sic','tvi']},
  {code:'qa',name:'Qatar',flag:'🇶🇦',keys:['qatar','al jazeera','beinsport','bein sport']},
  {code:'ro',name:'Romania',flag:'🇷🇴',keys:['romania','romanian','tvr','pro tv','antena 1','digi']},
  {code:'ru',name:'Russia',flag:'🇷🇺',keys:['russia','russian','russia 1','ntv russia','perviy','russia today','rt ']},
  {code:'rw',name:'Rwanda',flag:'🇷🇼',keys:['rwanda','rwandan','rbc','igihe']},
  {code:'sa',name:'Saudi Arabia',flag:'🇸🇦',keys:['saudi','ksa','mbc','rotana','saudi tv','sbc','al arabiya']},
  {code:'sn',name:'Senegal',flag:'🇸🇳',keys:['senegal','senegalese','rts senegal','2stv','rdv']},
  {code:'rs',name:'Serbia',flag:'🇷🇸',keys:['serbia','serbian','rts','pink tv','nova srbija']},
  {code:'sg',name:'Singapore',flag:'🇸🇬',keys:['singapore','mediacorp','channel 5','channel 8','channel u','channel news asia','cna']},
  {code:'sk',name:'Slovakia',flag:'🇸🇰',keys:['slovakia','slovak','rtvs','markiza','joj']},
  {code:'si',name:'Slovenia',flag:'🇸🇮',keys:['slovenia','slovenian','rtvslo','pop tv']},
  {code:'so',name:'Somalia',flag:'🇸🇴',keys:['somalia','somali','universal tv','horn cable','stv somalia']},
  {code:'za',name:'South Africa',flag:'🇿🇦',keys:['south africa','sabc','etv','dstv','mnet','supersport','afrikaans']},
  {code:'es',name:'Spain',flag:'🇪🇸',keys:['spain','spanish','rtve','antena 3','telecinco','cuatro','la sexta','tve']},
  {code:'lk',name:'Sri Lanka',flag:'🇱🇰',keys:['sri lanka','srilanka','sirasa','swarnawahini','rupavahini','derana','hiru','sinhala']},
  {code:'sd',name:'Sudan',flag:'🇸🇩',keys:['sudan','sudanese','sudan tv','aljazira']},
  {code:'se',name:'Sweden',flag:'🇸🇪',keys:['sweden','swedish','svt','tv4 sweden','kanal 5']},
  {code:'ch',name:'Switzerland',flag:'🇨🇭',keys:['switzerland','swiss','srf','rts','rsi','rtr']},
  {code:'sy',name:'Syria',flag:'🇸🇾',keys:['syria','syrian','orient tv','al manar','sana']},
  {code:'tw',name:'Taiwan',flag:'🇹🇼',keys:['taiwan','taiwanese','pts','ctv','tvbs','set tv']},
  {code:'tj',name:'Tajikistan',flag:'🇹🇯',keys:['tajikistan','tajik','trt tajikistan']},
  {code:'tz',name:'Tanzania',flag:'🇹🇿',keys:['tanzania','tanzanian','tbc','ict','channel ten tz']},
  {code:'th',name:'Thailand',flag:'🇹🇭',keys:['thailand','thai','ch3','ch7','one31','pptv','true vision']},
  {code:'tl',name:'Timor-Leste',flag:'🇹🇱',keys:['timor','timorese','tvtl']},
  {code:'tt',name:'Trinidad & Tobago',flag:'🇹🇹',keys:['trinidad','ttec','ccntv9']},
  {code:'tn',name:'Tunisia',flag:'🇹🇳',keys:['tunisia','tunisian','elhiwar','attessia','nessma']},
  {code:'tr',name:'Turkey',flag:'🇹🇷',keys:['turkey','turkish','trt','kanal d','show tv','star tv','atv turkey','fox turkey','tv8']},
  {code:'tm',name:'Turkmenistan',flag:'🇹🇲',keys:['turkmenistan','turkmen','altyn asyr']},
  {code:'ug',name:'Uganda',flag:'🇺🇬',keys:['uganda','ugandan','nbs tv','ntv uganda','bukedde']},
  {code:'ua',name:'Ukraine',flag:'🇺🇦',keys:['ukraine','ukrainian','ukraina','1+1','inter ukraine','stb']},
  {code:'ae',name:'UAE',flag:'🇦🇪',keys:['uae','dubai','abu dhabi','al aan','sama dubai','emirates']},
  {code:'gb',name:'UK',flag:'🇬🇧',keys:['uk','britain','bbc','itv','channel 4','channel 5','sky','bt sport','british']},
  {code:'us',name:'USA',flag:'🇺🇸',keys:['usa','american','nbc','cbs','abc','fox','hbo','cnn','espn','discovery','history channel','animal planet','tlc','bloomberg','msnbc','abc news','fox news','showtime','starz','pbs','univision','telemundo','pluto']},
  {code:'uy',name:'Uruguay',flag:'🇺🇾',keys:['uruguay','uruguayan','canal 10 uruguay','montecarlo tv','tcc']},
  {code:'uz',name:'Uzbekistan',flag:'🇺🇿',keys:['uzbekistan','uzbek','uzbek tv','yoshlar']},
  {code:'ve',name:'Venezuela',flag:'🇻🇪',keys:['venezuela','venezuelan','venevisión','televen','globovision','vtv']},
  {code:'vn',name:'Vietnam',flag:'🇻🇳',keys:['vietnam','vtv','htv','vietnamese']},
  {code:'ye',name:'Yemen',flag:'🇾🇪',keys:['yemen','yemeni','belqees']},
  {code:'zm',name:'Zambia',flag:'🇿🇲',keys:['zambia','zambian','znbc','muvi tv']},
  {code:'zw',name:'Zimbabwe',flag:'🇿🇼',keys:['zimbabwe','zimbabwean','zbctv','nunuriro']},
];

/* CATEGORIES */
const CATS=[
  {id:'news',label:'News',icon:'fa-newspaper',keys:['news','সংবাদ','খবর','নিউজ','channel24','somoy','jamuna','independent','dbc','atv','rtv','ntv','ekattor','boishakhi','news18','ndtv','aaj tak','zee news','republic','times now','wion','cnn','bbc','al jazeera','sky news','france24','dd news']},
  {id:'sports',label:'Sports',icon:'fa-futbol',keys:['sport','cricket','football','star sports','sony six','sony ten','espn','willow','t sports','gazi tv','btv sport','dsport','ten ']},
  {id:'movies',label:'Movies',icon:'fa-film',keys:['movie','cinema','film','flix','hbo','star movies','zee cinema','sony max','b4u','zee bollywood','star gold','atn movies']},
  {id:'music',label:'Music',icon:'fa-music',keys:['music','mtv','gaan','sangeet','melody','zee music','vh1','channel v']},
  {id:'kids',label:'Kids',icon:'fa-child',keys:['kids','cartoon','child','baby','junior','nick','nickelodeon','disney','pogo','hungama','toon','শিশু']},
  {id:'religious',label:'Religious',icon:'fa-mosque',keys:['islamic','islam','quran','কুরআন','দ্বীন','peace tv','qtv','madani','noor','নূর','নূরানী','zan tv','hidayat']},
  {id:'bangla',label:'বাংলা',icon:'fa-globe',keys:['bangla','বাংলা','btv','atn bangla','channel i','maasranga','deepto','desh tv','bijoy tv','sa tv','my tv','nexus','rtv','ntv','ekattor','boishakhi','gtv','r plus','shomoy','somoy']},
  {id:'hindi',label:'Hindi',icon:'fa-globe',keys:['hindi','zee tv','sony','star plus','colors','&tv','sab tv','star bharat','star vijay','dd national','aaj tak','india tv']},
  {id:'english',label:'English',icon:'fa-globe',keys:['english','uk','usa','hbo','discovery','national geo','history channel','animal planet','tlc','fox','cbs','nbc','bbc world','cnbc','bloomberg']},
];
function getCat(ch){ const h=(ch.name+' '+(ch.group||'')).toLowerCase(); for(const c of CATS) if(c.keys.some(k=>h.includes(k))) return c.id; return 'other'; }

/* VIRTUAL SCROLLER */
class VS{
  constructor(sc,ct,iH=44,buf=10){ this.sc=sc;this.ct=ct;this.iH=iH;this.buf=buf;this._l=[];this._fH=0;this._fHTML='';this._raf=null; this.sc.addEventListener('scroll',()=>this._s(),{passive:true}); }
  set(l){ this._l=l; }
  render(){ this._fHTML=''; this._fH=0; this._draw(); }
  _s(){ if(this._raf)return; this._raf=requestAnimationFrame(()=>{this._raf=null;this._draw();}); }
  _draw(){
    const l=this._l,n=l.length,vH=this.sc.clientHeight||window.innerHeight,st=this.sc.scrollTop||0;
    const off=this._fH+36,rel=Math.max(0,st-off);
    const s=Math.max(0,Math.floor(rel/this.iH)-this.buf),e=Math.min(n,Math.ceil((rel+vH)/this.iH)+this.buf);
    const tp=s*this.iH,bp=Math.max(0,(n-e)*this.iH);
    const lbl=activeTab==='all'?`All Channels (${channels.length})`:`${n} Channel${n!==1?'s':''}`;
    let h=this._fHTML+`<div class="all-lbl">${lbl}</div>`;
    if(!n) h+=!channels.length?'<div class="empty-full"><h3>No channels yet</h3><p>Add a link to a playlist.</p><div class="empty-action" onclick="openPlaylists()">Open Playlists</div></div>':'<div class="empty-full"><div class="empty-full-icon"><i class="fas fa-tv"></i></div><h3>No channels found</h3><p>Try a different category or search.</p></div>';
    else{ h+=`<div style="height:${tp}px"></div>`; for(let i=s;i<e;i++) h+=renderItem(l[i]); h+=`<div style="height:${bp}px"></div>`; }
    this.ct.innerHTML=h;
  }
  _fav(){
    if(activeTab!=='all') return '';
    const fl=getAllFavChannels(); if(!fl.length) return '';
    return `<div class="sec-head ${isFavOpen?'open':''}" onclick="toggleFavFolder()"><div class="sec-ico fav"><i class="fas fa-heart"></i></div><span class="sec-lbl">Favorites</span><span class="sec-cnt">${fl.length}</span><i class="fas fa-chevron-down sec-chev"></i></div><div class="sec-body ${isFavOpen?'show':''}">${fl.map(c=>renderFavItem(c)).join('')}</div>`;
  }
  scrollTo(){ const idx=this._l.findIndex(c=>channels.indexOf(c)===currentIdx); if(idx<0)return; this.sc.scrollTo({top:Math.max(0,this._fH+36+idx*this.iH-(this.sc.clientHeight/2)),behavior:'smooth'}); }
}

const winProxy={get scrollTop(){return window.scrollY||0;},set scrollTop(v){window.scrollTo(0,v);},get clientHeight(){return window.innerHeight;},scrollTo(o){window.scrollTo(o);},addEventListener(e,f,o){window.addEventListener(e,f,o);}};
const vsMain=new VS(winProxy,document.getElementById('mainContent'));
const vsOv=new VS(document.getElementById('overlayItems'),document.getElementById('overlayItems'));

let openGroup=null;   // 'pl' | 'cat' | null
const plUrls=l=>new Set([...l.picks,...l.sources.flatMap(u=>cache[u]||[])].map(c=>c.url));
const catList=()=>[...CATS,{id:'other',label:'Other',icon:'fa-ellipsis'}];
function buildTabs(){
  const counts={};channels.forEach(c=>{counts[c.cat]=(counts[c.cat]||0)+1;});
  const on=lists.filter(l=>l.on), cats=catList().filter(c=>counts[c.id]);
  const favN=getAllFavChannels().length;
  const isPl=activeTab.startsWith('pl:'), isCat=cats.some(c=>c.id===activeTab);
  if(activeTab!=='all'&&!(activeTab==='favs'&&favN)&&!isCat&&!on.some(l=>'pl:'+l.id===activeTab)) activeTab='all';
  let h=tab('all','All','fa-border-all',channels.length)+(favN?tab('favs','Favorites','fa-heart',favN):'');
  h+=group('pl','Playlists','fa-list',isPl);
  if(openGroup==='pl') h+=on.map(l=>{const u=plUrls(l);return tab('pl:'+l.id,escHtml(l.name),'',channels.filter(c=>u.has(c.url)).length,true);}).join('')||'<span class="cat-none">No playlist is on</span>';
  h+=group('cat','Categories','fa-shapes',isCat);
  if(openGroup==='cat') h+=cats.map(c=>tab(c.id,c.label,c.icon,counts[c.id],true)).join('')||'<span class="cat-none">No categories yet</span>';
  const row=document.getElementById('catTabs'), x=row.scrollLeft;
  row.innerHTML=h; row.scrollLeft=x;
}
function tab(id,lbl,icon,n,sub){return `<div class="cat-tab ${sub?'sub ':''}${activeTab===id?'active':''}" onclick="switchTab('${id}')">${icon?`<i class="fas ${icon}"></i>`:''}${lbl}<span class="cat-count">${n}</span></div>`;}
function group(key,lbl,icon,has){return `<div class="cat-tab ${has?'active':''}" data-group="${key}" aria-expanded="${openGroup===key}" onclick="toggleGroup('${key}')"><i class="fas ${icon}"></i>${lbl}<i class="fas fa-chevron-${openGroup===key?'left':'right'}"></i></div>`;}
function toggleGroup(key){
  openGroup=openGroup===key?null:key; buildTabs();
  const row=document.getElementById('catTabs'), el=row.querySelector(`[data-group="${key}"]`);
  if(openGroup) row.scrollTo({left:row.scrollLeft+el.getBoundingClientRect().left-row.getBoundingClientRect().left,behavior:'smooth'});
}
// ============ DEBOUNCED SEARCH OPTIMIZATION ============
let searchTimeout;
const debouncedSearch = (delay = 300) => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    renderAll();
  }, delay);
};

function handleSearchInput(value) {
  document.getElementById('mainSearch').value = value;
  debouncedSearch(300);
}

function filterChannels(q){ 
  document.querySelectorAll('.search-bar input').forEach(i=>{if(i!==document.activeElement)i.value=q;}); 
  debouncedSearch(300);
}

function switchTab(id){activeTab=id;window.scrollTo(0,0);document.querySelectorAll('.search-bar input').forEach(i=>i.value='');renderAll();}

function getList(){
  let l;
  if(activeTab==='all') l=channels;
  else if(activeTab==='favs') l=getAllFavChannels();
  else if(activeTab.startsWith('pl:')){ const p=lists.find(x=>'pl:'+x.id===activeTab), u=p?plUrls(p):new Set(); l=channels.filter(c=>u.has(c.url)); }
  else l=channels.filter(c=>c.cat===activeTab);
  const q=document.getElementById('mainSearch').value.trim().toLowerCase();
  if(q) l=l.filter(c=>c.name.toLowerCase().includes(q)||String(c.id).includes(q));
  return l;
}
function getAllFavChannels(){
  const fav=new Set(favorites),seen=new Set(),result=[];
  [channels,...Object.values(cachedPl)].forEach(list=>list.forEach(c=>{ if(fav.has(c.url)&&!seen.has(c.url)){seen.add(c.url);result.push(c);} }));
  return result;
}
function renderAll(){ buildTabs(); const l=getList(); vsMain.set(l);vsMain.render(); vsOv.set(l);vsOv.render(); recalcLayout(); }
function renderItem(c){
  const idx=channels.findIndex(ch=>ch.url===c.url),act=idx===currentIdx?'active-chan':'';
  const logo=c.logo?`<img class="ch-logo" src="${c.logo}" loading="lazy" decoding="async" onerror="this.style.display='none'">`:`<div class="ch-logo-ph"><i class="fas fa-tv"></i></div>`;
  return `<div class="channel-item ${act}" data-u="${encodeURIComponent(c.url)}" onclick="openChannel(${idx},event)"><span class="ch-num">${c.id}</span>${logo}<span class="ch-name">${escHtml(c.name)}</span></div>`;
}
function renderFavItem(ch){
  const inCur=channels.findIndex(c=>c.url===ch.url);
  const act=inCur===currentIdx?'active-chan':'';
  const logo=ch.logo?`<img class="ch-logo" src="${ch.logo}" loading="lazy" onerror="this.style.display='none'">`:`<div class="ch-logo-ph"><i class="fas fa-tv"></i></div>`;
  const onclick=inCur>=0?`openChannel(${inCur},event)`:`playFavDirect('${encodeURIComponent(ch.url)}','${encodeURIComponent(ch.name)}',event)`;
  return `<div class="channel-item ${act}" onclick="${onclick}"><span class="ch-num"><i class="fas fa-heart" style="color:var(--red);font-size:9px;"></i></span>${logo}<span class="ch-name">${escHtml(nameOf(ch))}</span></div>`;
}
function playFavDirect(urlEnc,nameEnc,e){
  if(e)e.stopPropagation();
  const url=decodeURIComponent(urlEnc),name=decodeURIComponent(nameEnc);
  placeholder.style.display='none';video.style.display='block';loader.style.display='block';
  if(hls)hls.destroy();
  if(Hls.isSupported()){ hls=new Hls({enableWorker:true,lowLatencyMode:true}); hls.loadSource(url); hls.attachMedia(video); hls.on(Hls.Events.MANIFEST_PARSED,()=>video.play().catch(()=>{})); hls.on(Hls.Events.ERROR,(_,d)=>{if(d.fatal)streamFail=true;}); }
  else{ video.src=url; video.play().catch(()=>{}); }
  document.getElementById('playBtn').innerHTML='<i class="fas fa-pause"></i>';
  // find channel for logo
  const allCh=[...channels];
  Object.values(cachedPl).forEach(pl=>pl.forEach(c=>{if(!allCh.find(ch=>ch.url===c.url))allCh.push(c);}));
  const ch=allCh.find(c=>c.url===url)||{name,url,logo:''};
  updateChInfoBar(ch);
}
function toggleFavFolder(){ isFavOpen=!isFavOpen; renderAll(); }
function toggleFav(urlEnc,e){ e.stopPropagation(); const url=decodeURIComponent(urlEnc); favorites=favorites.includes(url)?favorites.filter(f=>f!==url):[...favorites,url]; localStorage.setItem('favChannels',JSON.stringify(favorites)); renderAll(); }
function filterChannels(q){ document.querySelectorAll('.search-bar input').forEach(i=>{if(i!==document.activeElement)i.value=q;}); renderAll(); }

/* PLAYBACK */
function openChannel(i,e){
  if(e)e.stopPropagation(); if(!channels[i])return;
  currentIdx=i; playingUrl=channels[i].url; localStorage.setItem('savedChannelIdx',i);
  placeholder.style.display='none';video.style.display='block';loader.style.display='block';
  if(hls)hls.destroy();
  if(Hls.isSupported()){ hls=new Hls({enableWorker:true,lowLatencyMode:true}); hls.loadSource(channels[i].url); hls.attachMedia(video); hls.on(Hls.Events.MANIFEST_PARSED,()=>video.play().catch(()=>{})); hls.on(Hls.Events.ERROR,(_,d)=>{if(d.fatal)streamFail=true;}); }
  else{ video.src=channels[i].url; video.play().catch(()=>{}); }
  playBtn.innerHTML='<i class="fas fa-pause"></i>'; renderAll(); showCtrl();
  updateChInfoBar(channels[i]);
  setTimeout(()=>vsMain.scrollTo(),80);
}

function updateChInfoBar(ch){
  if(!ch)return;
  if(!barCh||barCh.url!==ch.url) streamFail=false;
  barCh=ch;
  const bar=document.getElementById('chInfoBar');
  const nameEl=document.getElementById('chiName');
  const numEl=document.getElementById('chiNum');
  const logoImg=document.getElementById('chiLogoImg');
  const logoPh=document.getElementById('chiLogoPh');
  const favBtn=document.getElementById('chiFavBtn');
  const favLbl=document.getElementById('chiFavLabel');
  setBarName(ch);
  if(numEl) numEl.textContent='#'+(ch.id||'');
  if(ch.logo){logoImg.src=ch.logo;logoImg.style.display='block';logoPh.style.display='none';}
  else{logoImg.style.display='none';logoPh.style.display='flex';logoPh.innerHTML='<i class="fas fa-tv"></i>';}
  const isFav=favorites.includes(ch.url);
  favBtn.className='chi-fav-btn'+(isFav?' on':'');
  favLbl.textContent=isFav?'Favorited':'Favorite';
  bar.classList.add('show');
  if(!document.getElementById('chPanel').hidden) renderChPanel();
  recalcLayout();
}

/* CHANNEL INFO BOX */
let barCh=null;
let chNames={}; try{chNames=JSON.parse(localStorage.getItem('chNames'))||{};}catch(_){}
function nameOf(c){ return chNames[c.url]||c.origName||c.name; }
function toggleChPanel(){
  const p=document.getElementById('chPanel');
  p.hidden=!p.hidden;
  document.querySelector('.chi-logo-wrap').setAttribute('aria-expanded',!p.hidden);
  if(!p.hidden) renderChPanel();
}
function renderChPanel(){
  if(!barCh)return;
  const url=barCh.url, all=[...channels,...Object.values(cachedPl).flat()].filter(c=>c.url===url);
  const c=all[0]||barCh, get=k=>(all.find(x=>x[k])||barCh)[k];
  const raw={...c,name:c.origName||c.name};
  const pl=lists.filter(l=>l.on&&plUrls(l).has(url)).map(l=>l.name).join(', ')||'No playlist';
  const country=countryOf(raw), k=CATS.find(x=>x.id===(c.cat||getCat(raw))), cat=k?k.label:'Other';
  const row=(t,v)=>v?`<div class="chp-row"><div class="chp-k">${t}</div><div class="chp-v">${escHtml(v)}</div></div>`:'';
  const head=t=>`<div class="chp-h">${t}</div>`;
  document.getElementById('chPanel').innerHTML=
     head('Channel')
    +`<div class="chp-row"><div class="chp-k">Name</div><div class="chp-line" id="chpName"><div class="chp-v">${escHtml(nameOf(c))}${hdTag(c)}</div><button class="chp-btn" aria-label="Edit name" onclick="editChName()"><i class="fas fa-pen"></i></button></div></div>`
    +row('Channel number',c.id?'#'+c.id:'')
    +row('Country',country.flag+' '+country.name)
    +row('Category',cat)
    +row('Group',get('group'))
    +row('Language',get('language'))
    +row('TVG ID',get('tvgId'))
    +head('Stream')+'<div id="chpLive"></div>'
    +head('Source')
    +row('Playlist',pl)
    +row('Directory',[pl,country.name,cat].join(' / '))
    +row('Parent M3U',get('src')||'Not saved. Add this channel again from Pick channels to record it.')
    +`<div class="chp-row"><div class="chp-k">Channel URL</div><div class="chp-line"><div class="chp-v">${escHtml(url)}</div><button class="chp-btn" aria-label="Copy channel URL" onclick="copyChUrl()"><i class="fas fa-copy"></i></button></div></div>`;
  renderStream();
}
/* only this part refreshes every second, so the name editor is left alone */
function renderStream(){
  const el=document.getElementById('chpLive'); if(!el||!barCh)return;
  const lv=hls&&hls.levels&&hls.levels[hls.currentLevel];
  const w=video.videoWidth, h=video.videoHeight;
  const status=streamFail||video.error?'Not loading':video.paused?'Paused':video.readyState<3?'Buffering':'Playing';
  const row=(t,v)=>`<div class="chp-row"><div class="chp-k">${t}</div><div class="chp-v">${escHtml(v)}</div></div>`;
  el.innerHTML=row('Status',status)
    +row('Resolution',w?`${w}×${h}`:'Unknown')
    +row('Bitrate',lv&&lv.bitrate?(lv.bitrate/1e6).toFixed(2)+' Mbps':'Unknown')
    +row('Codec',[lv&&lv.videoCodec,lv&&lv.audioCodec].filter(Boolean).join(', ')||'Unknown')
    +row('Format',/\.m3u8($|\?)/i.test(barCh.url)?'HLS':/\.mpd($|\?)/i.test(barCh.url)?'DASH':'Unknown');
}
setInterval(()=>{ if(!document.getElementById('chPanel').hidden) renderStream(); },1000);
function copyChUrl(){
  navigator.clipboard.writeText(barCh.url).then(()=>toast('Link copied','success'),()=>toast('Could not copy','error'));
}

/* HD: measured resolution once played, otherwise the name */
let streamFail=false, hdSeen={}; try{hdSeen=JSON.parse(localStorage.getItem('hdSeen'))||{};}catch(_){}
function isHD(c){ return c.url in hdSeen?hdSeen[c.url]:/\b(f?hd|uhd|4k|720p|1080[pi]|2160p)\b/i.test(c.origName||c.name); }
function hdTag(c){ return isHD(c)?'<span class="hd">HD</span>':''; }
function setBarName(c){ document.getElementById('chiName').innerHTML=escHtml(nameOf(c)||'Unknown')+hdTag(c); }
function noteQuality(){
  if(!barCh||!video.videoHeight)return;
  const top=Math.max(video.videoHeight,...((hls&&hls.levels)||[]).map(l=>l.height||0)), hd=top>=720, was=isHD(barCh);
  hdSeen[barCh.url]=hd;
  try{localStorage.setItem('hdSeen',JSON.stringify(hdSeen));}catch(_){}
  if(was!==hd){ setBarName(barCh); }
}
video.addEventListener('loadedmetadata',noteQuality);
video.addEventListener('resize',noteQuality);
video.addEventListener('emptied',()=>streamFail=false);

function editChName(){
  const url=barCh.url, line=document.getElementById('chpName');
  line.innerHTML=`<input class="pm-input" id="chpIn" aria-label="Channel name" value="${escHtml(nameOf(barCh))}"><button class="chp-btn" aria-label="Save name"><i class="fas fa-check"></i></button>`;
  const input=line.querySelector('input'), done=()=>saveChName(url,input.value.trim());
  line.querySelector('button').onclick=done;
  input.onkeydown=e=>{ if(e.key==='Enter') done(); };
  input.focus();
}
/* empty name restores the original */
function saveChName(url,name){
  if(name) chNames[url]=name; else delete chNames[url];
  try{localStorage.setItem('chNames',JSON.stringify(chNames));}catch(_){toast('Could not save','error');}
  channels.forEach(c=>{ if(c.url===url) c.name=nameOf(c); });
  if(barCh.url===url) setBarName(barCh);
  renderAll(); renderChPanel();
}

function toggleFavFromBar(){
  const ch=channels[currentIdx];
  if(!ch){ toast('No channel selected','info'); return; }
  const url=ch.url;
  favorites=favorites.includes(url)?favorites.filter(f=>f!==url):[...favorites,url];
  localStorage.setItem('favChannels',JSON.stringify(favorites));
  const isFav=favorites.includes(url);
  const favBtn=document.getElementById('chiFavBtn');
  const favLbl=document.getElementById('chiFavLabel');
  favBtn.className='chi-fav-btn'+(isFav?' on':'');
  favLbl.textContent=isFav?'Favorited':'Favorite';
  toast(isFav?'Added to Favorites ❤️':'Removed from Favorites',isFav?'success':'info');
  renderAll();
}
video.onplaying=()=>{loader.style.display='none';reqWakeLock();};
video.onwaiting=()=>loader.style.display='block';
video.onpause=()=>{playBtn.innerHTML='<i class="fas fa-play"></i>';relWakeLock();};
video.onplay=()=>playBtn.innerHTML='<i class="fas fa-pause"></i>';
function showCtrl(){ box.classList.add('active'); clearTimeout(controlTimer); controlTimer=setTimeout(()=>box.classList.remove('active'),3200); }
function togglePlay(e){ e.stopPropagation(); video.paused?video.play():video.pause(); }
function nextCh(e){ if(e)e.stopPropagation(); openChannel((currentIdx+1)%channels.length); }
function prevCh(e){ if(e)e.stopPropagation(); openChannel((currentIdx-1+channels.length)%channels.length); }
function toggleOverlay(e){ e.stopPropagation(); overlay.classList.toggle('active'); }
function toggleFit(e){ e.stopPropagation(); isFill=!isFill; video.style.objectFit=isFill?'cover':'contain'; fitBtn.innerHTML=isFill?'<i class="fas fa-compress-arrows-alt"></i>':'<i class="fas fa-expand-arrows-alt"></i>'; }
box.addEventListener('click',()=>{ if(overlay.classList.contains('active')){overlay.classList.remove('active');return;} box.classList.contains('active')?box.classList.remove('active'):showCtrl(); });

/* FULLSCREEN */
async function goFull(e){ e.stopPropagation(); isFullscreen?await exitFS():await enterFS(); }
async function enterFS(){ try{ if(box.requestFullscreen)await box.requestFullscreen(); else if(box.webkitRequestFullscreen)box.webkitRequestFullscreen(); try{if(screen.orientation?.lock)await screen.orientation.lock('landscape');}catch(_){} }catch(_){cssFallback(true);} }
async function exitFS(){ if(box.classList.contains('force-landscape')){cssFallback(false);return;} try{if(document.exitFullscreen)await document.exitFullscreen();else if(document.webkitExitFullscreen)document.webkitExitFullscreen();try{if(screen.orientation?.unlock)screen.orientation.unlock();}catch(_){}}catch(_){} }
function cssFallback(on){ if(on){if(!document.getElementById('fsStyle')){const s=document.createElement('style');s.id='fsStyle';s.textContent='.player-wrapper.force-landscape{position:fixed!important;top:50%!important;left:50%!important;width:100vh!important;height:100vw!important;transform:translate(-50%,-50%) rotate(90deg)!important;z-index:9999!important;aspect-ratio:unset!important;}';document.head.appendChild(s);}box.classList.add('force-landscape');onEnterFS();}else{box.classList.remove('force-landscape');overlay.classList.remove('active');onExitFS();} }
function onEnterFS(){isFullscreen=true;box.classList.add('is-fullscreen');fullIcon.innerHTML='<i class="fas fa-compress"></i>';}
function onExitFS(){isFullscreen=false;box.classList.remove('is-fullscreen');overlay.classList.remove('active');fullIcon.innerHTML='<i class="fas fa-expand"></i>';}
['fullscreenchange','webkitfullscreenchange','mozfullscreenchange'].forEach(ev=>document.addEventListener(ev,()=>{const f=document.fullscreenElement||document.webkitFullscreenElement;if(f===box)onEnterFS();else if(!f&&isFullscreen)onExitFS();}));
window.addEventListener('orientationchange',()=>setTimeout(()=>{const a=screen.orientation?.angle??window.orientation;if(isFullscreen&&(a===0||a===180))exitFS().then(onExitFS);},350));

/* INTERNET */
function recalcLayout(){
  const ft=document.querySelector('.fixed-top');
  if(!ft)return;
  const h=ft.offsetHeight;
  const sp=document.querySelector('.spacer-top');
  const catWrap=document.querySelector('.cat-tabs-wrap');
  const tabH=catWrap?catWrap.offsetHeight:44;
  if(sp) sp.style.height=(h+tabH)+'px';
  if(catWrap) catWrap.style.top=h+'px';
}
window.addEventListener('resize',recalcLayout);
window.addEventListener('load',recalcLayout);

/* PULL TO REFRESH */
(function(){
  const ind=document.getElementById('ptr'),icon=document.getElementById('ptrIcon'),txt=document.getElementById('ptrText');
  const THR=72,MAX=100;
  let sY=0,sX=0,cY=0,pulling=false,armed=false,refreshing=false;
  function sTop(){return window.scrollY||0;}
  function setRot(r){icon.style.transform=`rotate(${Math.min(r,1)*180}deg)`;}
  document.addEventListener('touchstart',e=>{
    armed=false;if(refreshing)return;if(sTop()>2)return;
    sY=e.touches[0].clientY;sX=e.touches[0].clientX;pulling=false;armed=true;
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(refreshing||!armed)return;if(sTop()>2)return;
    cY=e.touches[0].clientY;
    const dY=cY-sY,dX=Math.abs(e.touches[0].clientX-sX);
    if(dX>dY*.6){armed=false;pulling=false;return;}
    if(dY<=0){pulling=false;return;}
    pulling=true;
    const pull=Math.min(dY*.45,MAX),ratio=pull/THR;
    ind.classList.add('show');
    ind.style.transform=`translateX(-50%) translateY(${Math.min(pull-30,18)}px)`;
    ratio>=1?(txt.textContent='Release to refresh',ind.classList.add('active')):(txt.textContent='Pull to refresh',ind.classList.remove('active'));
    setRot(ratio);
  },{passive:true});
  document.addEventListener('touchend',async()=>{
    if(!pulling||refreshing){pulling=false;ind.classList.remove('show','active');return;}
    const pull=Math.min((cY-sY)*.45,MAX);
    if(pull>=THR){
      refreshing=true;icon.innerHTML='<i class="fas fa-sync-alt"></i>';icon.classList.add('spin');icon.style.transform='';txt.textContent='Refreshing…';ind.classList.add('show','active');ind.style.transform='translateX(-50%) translateY(0)';
      try{await loadActivePl();}catch(_){}
      await new Promise(r=>setTimeout(r,600));
      icon.classList.remove('spin');icon.innerHTML='<i class="fas fa-check"></i>';icon.style.color='var(--green)';txt.textContent='Updated!';
      await new Promise(r=>setTimeout(r,700));
      ind.classList.remove('show','active');icon.innerHTML='<i class="fas fa-arrow-down"></i>';icon.style.color='';refreshing=false;
    }else{ind.classList.remove('show','active');setRot(0);}
    pulling=false;
  });
})();


/* JUMP TO TOP */
(function(){
  let vis=false;
  function onScroll(){
    const st=window.scrollY||0;
    const threshold=window.innerHeight*0.6;
    const should=st>threshold;
    if(should!==vis){vis=should;document.getElementById('jumpTop').classList.toggle('show',vis);}
  }
  window.addEventListener('scroll',onScroll,{passive:true});
})();
function jumpToTop(){
  window.scrollTo({top:0,behavior:'smooth'});
}
/* LIVE EDGE TRACKING & GO LIVE */
const LIVE_TOLERANCE=10; // ১০ সেকেন্ডের ভেতর থাকলে LIVE ধরবে

function getLiveEdge(){
  if(hls&&Number.isFinite(hls.liveSyncPosition)){
    return hls.liveSyncPosition;
  }
  if(video.seekable&&video.seekable.length>0){
    return video.seekable.end(video.seekable.length-1);
  }
  return null;
}

function formatLag(sec){
  const s=Math.max(0,Math.floor(sec));
  const h=Math.floor(s/3600);
  const m=Math.floor((s%3600)/60);
  const r=s%60;
  const pad=n=>String(n).padStart(2,'0');
  return h>0?`-${h}:${pad(m)}:${pad(r)}`:`-${pad(m)}:${pad(r)}`;
}

function setLiveBadge(isBehind,label){
  const btn=document.getElementById('ctrlLiveBtn');
  const txt=document.getElementById('ctrlLiveTxt');
  if(btn)btn.classList.toggle('behind',isBehind);
  if(txt)txt.textContent=label;
}

function updateLiveUI(){
  const liveEdge=getLiveEdge();
  if(liveEdge===null||(!video.src&&!hls)){
    setLiveBadge(false,'LIVE');
    return;
  }
  const lag=Math.max(0,liveEdge-video.currentTime);
  const isBehind=lag>LIVE_TOLERANCE;
  setLiveBadge(isBehind,isBehind?`${formatLag(lag)} · Go Live`:'LIVE');
}

function goLive(e){
  if(e)e.stopPropagation();
  const liveEdge=getLiveEdge();
  if(liveEdge!==null){
    video.currentTime=Math.max(0,liveEdge-1);
    if(hls)hls.startLoad(-1);
    video.play().catch(()=>{});
    updateLiveUI();
    return;
  }
  if(currentIdx>=0&&channels[currentIdx]){
    openChannel(currentIdx);
  }else if(barCh&&barCh.url){
    playFavDirect(encodeURIComponent(barCh.url),encodeURIComponent(barCh.name||''));
  }
}

setInterval(()=>{
  if(video.style.display!=='none')updateLiveUI();
},1000);

video.addEventListener('timeupdate',updateLiveUI);
video.addEventListener('seeked',updateLiveUI);
video.addEventListener('emptied',()=>setLiveBadge(false,'LIVE'));

/* INIT */
init(); setTimeout(recalcLayout,300);
