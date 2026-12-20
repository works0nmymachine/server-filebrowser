'use strict'
const $=id=>document.getElementById(id),on=(id,fn)=>$(id).onclick=fn
const el=(tag,t,c)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;if(c)n.className=c;return n},btn=(t,f)=>Object.assign(el('button',t),{onclick:f,type:'button'})
const dialog=$('dialog'),panel=$('panel'),small=matchMedia('(max-width:850px)')
let me,path='',items=[],grid,write,sort='name',reverse=false,activeMenu,timer,selected
function message(t){$('toast').hidden=false;$('toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4200)}
function modal(t,...children){$('title').textContent=t;panel.replaceChildren(...children);if(!dialog.open)dialog.showModal()}
on('dismiss',()=>dialog.close())
window.onunhandledrejection=e=>message(e.reason.message)
async function api(action,data={},upload=false){
 const r=await fetch(upload?action:'/api/'+action,{method:'POST',headers:{'X-Matrix':'1'},body:upload?data:JSON.stringify(data)})
 if(r.status===401&&action!=='login'){$('shell').hidden=true;$('login').hidden=false;if(dialog.open)dialog.close();$('viewer').hidden=true;me=null}
 if(!r.ok){const j=await r.json().catch(()=>({}));throw Object.assign(Error(j.detail||'Verzoek mislukt'),{status:r.status})}
 return r.json()
}
$('login').onsubmit=async e=>{e.preventDefault();await api('login',Object.fromEntries(new FormData(e.target)));location.reload()}
on('exit',async()=>{if(dirty&&!confirm('Niet opgeslagen tekst achterlaten?'))return;await api('logout');localStorage.removeItem(cacheKey());dirty=false;location.reload()})
function size(n){let u=0;while(n>=1024&&u<4){n/=1024;u++}return n.toFixed(u?1:0)+' '+['B','KB','MB','GB','TB'][u]}
const date=n=>new Date(n*1000).toLocaleString('nl-NL',{dateStyle:'short',timeStyle:'short'}),join=(p,n)=>p?p+'/'+n:n
const isPhoto=f=>!f.folder&&/\.(jpe?g|png|gif|webp)$/i.test(f.name)
const url=(f,photo=false,p=path)=>'/file?'+new URLSearchParams({path:p,name:f.name,photo})
async function load(p=path){
 const data=await api('list',{path:p});if(path!==p)$('search').value='';path=p;items=data;selected=null
 $('crumb').replaceChildren(btn('⌂ Mijn cloud',()=>load('')))
 let a='';for(const s of p?p.split('/'):[]){const to=a=join(a,s);$('crumb').append('›',btn(s,()=>load(to)))}$('crumb').scrollLeft=99999;render()
}
function visible(){return items.filter(f=>f.name.toLowerCase().includes($('search').value.toLowerCase())).sort((a,b)=>b.folder-a.folder||(reverse?-1:1)*(sort==='name'?a.name.localeCompare(b.name,'nl',{numeric:true}):a[sort]-b[sort]))}
function order(k){reverse=sort===k?!reverse:false;sort=k;render()}
function render(){
 const rows=$('rows'),list=visible();observer.disconnect();rows.replaceChildren();rows.className=grid?'grid':'';$('view').textContent=grid?'☷':'▦'
 if(!grid){let h=el('div',null,'row head');for(const [k,t] of Object.entries({name:'Naam',modified:'Gewijzigd',size:'Grootte'}))h.append(btn(t+(sort===k?(reverse?' ↓':' ↑'):''),()=>order(k)));rows.append(h)}
 for(const f of list){
  const row=el('div',null,'row'),open=btn('',()=>{selected=f;return f.folder?load(join(path,f.name)):isPhoto(f)?view(f):actions(f)})
  const ico=el('div',f.folder?'📁':isPhoto(f)?'🌄':'📄','ico');open.append(ico,el('span',f.name));open.title=f.name
  if(isPhoto(f)&&me.prefs.thumbs)thumbnail(ico,f)
  const more=btn('⋮',()=>{selected=f;actions(f)});more.className='more';more.title='Acties'
  row.append(open,el('small',date(f.modified)),el('small',f.folder?'—':size(f.size)),more);rows.append(row)
 }
 $('count').textContent=list.length?list.length+' items':'Geen bestanden gevonden'
}
function actions(f){
 if(!f)return message('Kies een bestand via de drie puntjes')
 modal(f.name,el('p',date(f.modified)+(f.folder?'':' · '+size(f.size))))
 if(!f.folder){const a=el('a','↓ Downloaden');a.href=url(f);a.download=f.name;panel.append(a)
 if(isPhoto(f))panel.append(btn('Foto bekijken',()=>{dialog.close();view(f)}))}
 if(write)for(const [op,label] of Object.entries({rename:'Hernoemen',move:'Verplaatsen',copy:'Kopiëren',delete:'Verwijderen'})){
  if(op==='copy'&&f.folder)continue
  panel.append(btn(label,async()=>{
   let target=path,name=f.name
   if(op==='delete'&&!confirm('Definitief verwijderen: '+name+'?'))return
   if(op==='copy'||op==='move')target=prompt('Doelmap vanaf Mijn cloud (leeg voor hoofdmap)',path)
   if(target===null)return
   if(op==='rename'||op==='copy')name=prompt('Nieuwe naam',name)
   if(!name)return
   await api('change',{op:op==='rename'?'move':op,path,name:f.name,version:f.version,target,new:name})
   dialog.close();if(!$('viewer').hidden)closePhoto();await load()
  }))
 }
}
async function create(op){const name=prompt(op==='mkdir'?'Mapnaam':'Bestandsnaam');if(name){await api('change',{op,path,name});await load()}}
async function upload(files){
 const dest=path,dirs=new Set()
 try{for(const f of files){let p=dest
 for(const name of f.webkitRelativePath.split('/').slice(0,-1)){const key=join(p,name);if(!dirs.has(key)){await api('change',{op:'mkdir',path:p,name});dirs.add(key)}p=key}
 message('Uploaden · '+f.name);await api('/upload?'+new URLSearchParams({path:p,name:f.name}),f,true)
 }message('Upload klaar')}finally{await load()}
}
for(const k of ['picker','folder'])$(k).onchange=e=>{let files=[...e.target.files];e.target.value='';return upload(files)}
document.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()}
document.ondrop=e=>{if(e.dataTransfer.files.length){e.preventDefault();if(write&&me)return upload(e.dataTransfer.files)}}
on('add',()=>$('picker').click());on('mkdir',()=>create('mkdir'));on('refresh',()=>load());$('search').oninput=render;on('view',()=>{grid=!grid;render()})
function navigation(){
 if(!me)return
 const groups={'Bestanden':write?{'↑ Uploaden':()=>$('picker').click(),'Map uploaden':()=>$('folder').click(),'Nieuwe map':()=>create('mkdir'),'Nieuw bestand':()=>create('new'),'Vernieuwen':()=>load()}:{'Vernieuwen':()=>load()},'Bewerken':{'Bestandsacties':()=>actions(selected)},'Weergave':{'Lijst':()=>{grid=false;render()},'Raster':()=>{grid=true;render()},'Sorteren op naam':()=>order('name'),'Op datum':()=>order('modified'),'Op grootte':()=>order('size')}}
 if(me.role==='admin')groups.Beheer=Object.fromEntries(['Overzicht','Gebruikers','Opslag','NoteApp','Fotoweergave','Beveiliging'].map(k=>[k,()=>admin(k)]))
 $('nav').replaceChildren();$('menu').hidden=true
 for(const k of small.matches?['Menu']:Object.keys(groups)){
 const b=btn(k+' ▾',()=>{
  let m=$('menu');if(!m.hidden&&activeMenu===k){m.hidden=true;return}
  activeMenu=k;m.replaceChildren()
  for(const g of k==='Menu'?Object.keys(groups):[k]){m.append(el('small',g));for(const [label,fn] of Object.entries(groups[g]))m.append(btn(label,()=>{m.hidden=true;return fn()}))}
  m.hidden=false;m.style.left=Math.max(4,Math.min(innerWidth-m.offsetWidth-5,b.getBoundingClientRect().left))+'px'
 });$('nav').append(b)}
}
small.onchange=navigation;document.addEventListener('click',e=>{if(!e.target.closest('nav,#menu'))$('menu').hidden=true})
async function admin(section){
 const d=await api('admin'),p=d.prefs;modal(section)
 if(section==='Overzicht'||section==='Opslag')panel.append(el('p','Mijn cloud · '+size(d.free)+' vrij van '+size(d.total)),el('p',d.users.length+' accounts · uploadlimiet '+p.limit+' MB'))
 if(section==='Beveiliging'||section==='Overzicht')panel.append(el('h3','Beveiliging'),el('p','✓ Starten van programma’s geblokkeerd (seccomp)'),el('p','Geen opdrachtregel of uploadhooks'),el('p',d.noexec?'✓ Opslag met noexec':'Let op · opslag zonder noexec. Controleer ook andere diensten op de server.'))
 if(section==='Gebruikers'){
  const roles={read:'Lezen',edit:'Bewerken',admin:'Beheerder'}
  function edit(name='',role='read'){
   let n=el('input'),pass=el('input'),r=el('select');n.placeholder='Gebruikersnaam';n.value=name;n.disabled=!!name;pass.type='password';pass.placeholder=name?'Nieuw wachtwoord (optioneel)':'Minimaal 12 tekens'
   for(let k in roles)r.add(new Option(roles[k],k));r.value=role
   async function save(remove){if(remove&&!confirm('Account verwijderen?'))return;await api('user',{name:n.value,role:remove?'remove':r.value,password:pass.value});if(name===me.name)location.reload();else await admin(section)}
   modal(name||'Nieuw account',el('p','Alle accounts zien dezelfde bestanden en notitie.'),n,el('p'),pass,el('p'),r,btn('Opslaan',()=>save(false)))
   if(name&&name!==me.name)panel.append(btn('Verwijderen',()=>save(true)))
  }
  for(const [name,role] of d.users)panel.append(btn(name+' · '+roles[role],()=>edit(name,role)))
  panel.append(btn('＋ Nieuw account',()=>edit()))
 }
 const options={Opslag:{limit:'Maximale upload (1–10240 MB)'},NoteApp:{note:'Kladblok standaard open op desktop'},Fotoweergave:{thumbs:'Miniaturen tonen',preload:'Vorige en volgende foto vooraf laden',grid:'Raster als standaard',cache:'Fotocache per tabblad (0–256 MB)'}}[section]
 if(options){
 for(const [k,t] of Object.entries(options)){const l=el('label',t),i=el('input');i.type=typeof p[k]==='boolean'?'checkbox':'number';i.value=p[k];i.checked=!!p[k];i.oninput=()=>p[k]=i.type==='checkbox'?i.checked:Number(i.value);l.prepend(i);panel.append(l)}
 panel.append(btn('Opslaan',async()=>{await api('prefs',p);me.prefs=p;flush();render();dialog.close();message('Opgeslagen · standaardweergave na herladen')}))
 if(section==='Fotoweergave')panel.append(btn('Fotocache dit tabblad wissen',()=>{flush();message('Cache gewist')}))
 }
}
let current,dirty=false,saving=false,delay,conflict=false
const area=$('body'),cacheKey=()=>'matrix-note-'+me.name
function status(t){$('status').textContent=t}
function remember(){try{localStorage.setItem(cacheKey(),JSON.stringify(current))}catch{}}
function applyNote(n){current=n;area.value=n.body;dirty=false;conflict=false;remember();status('✓ '+n.author+' · '+date(n.stamp));area.readOnly=!write}
async function sync(){
 if(!me||saving||dirty||conflict)return
 try{let n=await api('note',{id:current?.id})
 if(me&&n&&!dirty&&!saving&&(!current||n.id>current.id))applyNote(n)
 else if(current&&!n&&!dirty)status('✓ '+current.author+' · '+date(current.stamp))
 }catch{status('Offline · laatste kopie')}
}
async function save(){
 if(!dirty||saving||conflict||!me||!current)return
 saving=true;const body=area.value
 try{const n=await api('note',{body,id:current.id});current=n;remember();if(area.value===body){dirty=false;status('✓ Opgeslagen · '+date(n.stamp))}}
 catch(e){
  if(e.status===409){conflict=true;status('Versieconflict · open Historie om te herstellen');const latest=await api('note')
   modal('Iemand anders heeft opgeslagen',el('p','Nieuwste tekst op de server'),el('pre',latest.body),btn('Mijn tekst kopiëren',()=>navigator.clipboard.writeText(area.value)),btn('Nieuwste versie laden',()=>{applyNote(latest);dialog.close()}),btn('Mijn tekst als nieuwe versie bewaren',()=>{current=latest;conflict=false;dialog.close();save()}))
  }else status('Niet opgeslagen · '+e.message)
 }finally{saving=false;if(dirty&&!conflict&&me)delay=setTimeout(save,3000)}
}
area.oninput=()=>{dirty=true;status(conflict?'Versieconflict · kies Historie':'Nog niet opgeslagen…');clearTimeout(delay);delay=setTimeout(save,500)}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
on('pad',()=>{$('note').hidden=!$('note').hidden;sync()});on('closeNote',()=>{$('note').hidden=true;$('note').classList.remove('full')});on('expand',()=>$('note').classList.toggle('full'))
on('copy',async()=>{await navigator.clipboard.writeText(area.value);message('Gekopieerd')})
on('paste',async()=>{if(!area.readOnly){area.setRangeText(await navigator.clipboard.readText(),area.selectionStart,area.selectionEnd,'end');area.oninput()}})
on('clear',()=>{if(!area.readOnly&&confirm('Voor iedereen leegmaken?')){area.value='';area.oninput()}})
on('txt',()=>{const a=el('a');a.href=URL.createObjectURL(new Blob([area.value],{type:'text/plain'}));a.download='notepad.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)})
on('history',async()=>{const entries=await api('history');modal('Laatste versies')
 for(const [id,body,author,stamp] of entries)panel.append(btn(date(stamp)+' · '+author,()=>{
 modal('Versie '+id,el('pre',body),btn('Kopiëren',()=>navigator.clipboard.writeText(body)))
 if(write)panel.append(btn('Herstellen',()=>{if(confirm('Huidige tekst vervangen?')){current={id:entries[0][0]};conflict=false;area.value=body;area.oninput();dialog.close()}}))
 }))})
const cache=new Map(),pending=new Map();let used=0
function flush(){cache.clear();used=0}
async function imageBlob(f){
 const u=url(f,true),k=u+f.version
 if(cache.has(k))return cache.get(k);if(pending.has(k))return pending.get(k)
 const promise=(async()=>{const r=await fetch(u);if(!r.ok)throw Error('Foto niet beschikbaar');const b=await r.blob(),limit=(me?.prefs.cache||0)*1048576
 if(b.size<=limit){while(used+b.size>limit&&cache.size){const key=cache.keys().next().value;used-=cache.get(key).size;cache.delete(key)}cache.set(k,b);used+=b.size}return b})()
 pending.set(k,promise);try{return await promise}finally{pending.delete(k)}
}
const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);e.target.start()}})
function thumbnail(node,f){
 node.start=async()=>{try{const blob=await imageBlob(f);if(!node.isConnected)return
 const bitmap=await createImageBitmap(blob,{resizeWidth:240});const canvas=el('canvas');canvas.width=240;canvas.height=Math.min(300,bitmap.height)
 canvas.getContext('2d').drawImage(bitmap,0,(canvas.height-bitmap.height)/2);bitmap.close()
 canvas.toBlob(b=>{if(!b||!node.isConnected)return;let img=node.tagName==='IMG'?node:el('img');img.alt=f.name;let src=URL.createObjectURL(b);img.onload=img.onerror=()=>URL.revokeObjectURL(src);img.src=src;if(img!==node)node.replaceWith(img)},'image/jpeg',.84)
 }catch{}};observer.observe(node)
}
const viewer=$('viewer'),stage=$('stage'),photo=$('photo'),points=new Map()
let photos=[],index=0,zoom=1,x=0,y=0,src,seq=0,start,prevDist,lastTap=0,tap
function scale(z,cx=0,cy=0){
 const next=Math.max(1,Math.min(8,z)),ratio=next/zoom;x=(x-cx)*ratio+cx;y=(y-cy)*ratio+cy;zoom=next
 const w=stage.clientWidth,h=stage.clientHeight,s=Math.min(w/(photo.naturalWidth||w),h/(photo.naturalHeight||h))
 const clamp=(n,m)=>Math.sign(n)*Math.min(Math.abs(n),Math.max(0,m/2))
 x=clamp(x,(photo.naturalWidth||w)*s*zoom-w);y=clamp(y,(photo.naturalHeight||h)*s*zoom-h)
 photo.style.transform='translate('+x+'px,'+y+'px) scale('+zoom+')';$('percent').textContent=Math.round(zoom*100)+'%'
}
function view(f){photos=visible().filter(isPhoto);viewer.hidden=false;viewer.classList.remove('clean');return show(photos.indexOf(f))}
async function show(i){
 if(!photos[i])return
 clearTimeout(tap);const id=++seq,f=photos[index=i];$('caption').textContent=f.name+' · '+(i+1)+' van '+photos.length
 $('download').href=url(f);$('prev').disabled=!i;$('next').disabled=i===photos.length-1
 $('strip').replaceChildren();$('strip').hidden=!me.prefs.thumbs
 if(me.prefs.thumbs)for(let j=Math.max(0,i-5);j<=Math.min(i+5,photos.length-1);j++){
 const img=el('img');img.alt=photos[j].name;img.onclick=()=>show(j);$('strip').append(img);thumbnail(img,photos[j]);if(i===j)img.className='active'}
 photo.hidden=true;scale(1)
 const b=await imageBlob(f);if(seq!==id)return
 if(src)URL.revokeObjectURL(src)
 photo.onload=()=>{photo.hidden=false;scale(1)};photo.onerror=()=>message('Ongeldige foto');photo.src=src=URL.createObjectURL(b)
 if(me.prefs.preload)for(const n of [i-1,i+1])if(photos[n])imageBlob(photos[n]).catch(()=>{})
}
function closePhoto(){seq++;viewer.hidden=true;clearTimeout(tap);points.clear();URL.revokeObjectURL(src);photo.removeAttribute('src');$('strip').replaceChildren();if(document.fullscreenElement)document.exitFullscreen()}
on('back',closePhoto);on('prev',()=>show(index-1));on('next',()=>show(index+1));on('plus',()=>scale(zoom*1.5));on('minus',()=>scale(zoom/1.5));on('percent',()=>scale(1))
on('details',()=>{actions(photos[index]);panel.prepend(el('p',photo.naturalWidth+' × '+photo.naturalHeight+' px'))})
on('fit',()=>document.fullscreenElement?document.exitFullscreen():viewer.requestFullscreen?viewer.requestFullscreen():viewer.classList.toggle('clean'))
stage.onwheel=e=>{e.preventDefault();const r=stage.getBoundingClientRect();scale(zoom*(e.deltaY<0?1.2:1/1.2),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)}
function distance(){let [a,b]=points.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)||1}
stage.onpointerdown=e=>{if(e.target!==stage)return;stage.setPointerCapture(e.pointerId);points.set(e.pointerId,e);if(points.size===1)start=e;else{start=null;prevDist=distance();clearTimeout(tap)}}
stage.onpointermove=e=>{const old=points.get(e.pointerId);if(!old)return;points.set(e.pointerId,e);if(points.size>=2){const dist=distance();scale(zoom*dist/prevDist);prevDist=dist}else if(zoom>1){x+=e.clientX-old.clientX;y+=e.clientY-old.clientY;scale(zoom)}}
stage.onpointercancel=()=>{points.clear();start=null}
stage.onpointerup=e=>{if(!points.delete(e.pointerId)||points.size||!start)return;const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY
 if(Math.hypot(dx,dy)<10){if(Date.now()-lastTap<300){clearTimeout(tap);scale(zoom>1?1:2);lastTap=0}else{lastTap=Date.now();tap=setTimeout(()=>viewer.classList.toggle('clean'),310)}}
 else if(zoom===1){if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy))return show(index+(dx<0?1:-1));if(dy>80)closePhoto()}}
document.onkeydown=e=>{if(dialog.open)return;if(e.key==='Escape')$('menu').hidden=true;if(viewer.hidden)return;if(e.key==='Escape')closePhoto();if(e.key==='ArrowRight')return show(index+1);if(e.key==='ArrowLeft')return show(index-1)}
async function boot(){
 try{me=await api('me')}catch(e){$('login').hidden=false;if(e.status!==401)message(e.message);return}
 write=me.role!=='read';grid=me.prefs.grid;$('shell').hidden=false;$('note').hidden=small.matches||!me.prefs.note
 for(const k of ['add','mkdir','paste','clear'])$(k).hidden=!write
 navigation();area.readOnly=true
 try{const c=JSON.parse(localStorage.getItem(cacheKey()));if(c){area.value=c.body;status('Lokale kopie · controleren…')}}catch{}
 await Promise.all([load(),sync()]);setInterval(sync,2000)
}
boot()
