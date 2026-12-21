'use strict'
const $=id=>document.getElementById(id),on=(id,fn)=>$(id).onclick=fn
const el=(tag,t,c)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;if(c)n.className=c;return n},btn=(t,f)=>Object.assign(el('button',t),{onclick:f,type:'button'})
const dialog=$('dialog'),panel=$('panel'),small=matchMedia('(max-width:850px)')
let me,path='',items=[],grid,write,sort='name',reverse=false,activeMenu,timer,selected
function message(t){$('toast').hidden=false;$('toast').textContent=t;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4200)}
// Every transient screen gets its own browser-history entry. Native Back and
// the in-app close buttons use the same path, without reloading the file list.
const historySession=Math.random().toString(36).slice(2),layers=new Map()
let layerIds=[],nextLayerId=0,backPending=false,afterBack,historyDepth=0,pendingFolderLink=null
const topLayer=()=>layers.get(layerIds.at(-1))
const folderPath=ids=>{for(let i=ids.length-1;i>=0;i--){const l=layers.get(ids[i]);if(l.kind==='folder')return l.folder}return ''}
const folderHref=p=>'#'+new URLSearchParams({map:p})
const routeFolder=()=>new URLSearchParams(location.hash.slice(1)).get('map')||''
const savedRoute=history.state,initialFolder=routeFolder()
const knownDepth=(state,p)=>state?.matrixFolder===p&&Number.isSafeInteger(state.matrixDepth)&&state.matrixDepth>=0?state.matrixDepth:0
function routeState(ids){return {matrixSession:historySession,matrixLayers:[...ids],matrixFolder:folderPath(ids),matrixDepth:historyDepth}}
function folderIds(p){
 // Rebuild the parent chain from the URL, including after reload or old history entries.
 const ids=[];let prefix=''
 for(const part of p?p.split('/'):[]){
  prefix=prefix?prefix+'/'+part:part
  const existing=layerIds.find(id=>layers.get(id)?.kind==='folder'&&layers.get(id).folder===prefix)
  if(existing){ids.push(existing);continue}
  const id=++nextLayerId;layers.set(id,{kind:'folder',folder:prefix,show:()=>{},hide:()=>{}});ids.push(id)
 }
 return ids
}
function applyLayers(ids){
 const oldFolder=folderPath(layerIds),newFolder=folderPath(ids)
 let shared=0;while(shared<layerIds.length&&shared<ids.length&&layerIds[shared]===ids[shared])shared++
 while(layerIds.length>shared)layers.get(layerIds.pop()).hide()
 if(oldFolder!==newFolder)load(newFolder).catch(e=>message(e.message))
 for(const id of ids.slice(shared)){layerIds.push(id);layers.get(id).show()}
}
function replaceFolder(p,depth=0){
 const ids=folderIds(p);historyDepth=depth
 history.replaceState(routeState(ids),'',folderHref(p));applyLayers(ids)
}
function openLayer(kind,show,hide,replace=topLayer()?.kind==='menu',folder){
 if(backPending)return
 const id=++nextLayerId,ids=layerIds.slice(0,replace?-1:undefined)
 layers.set(id,{kind,show,hide,folder})
 ids.push(id);if(!replace)historyDepth++
 history[replace?'replaceState':'pushState'](routeState(ids),'',folderHref(folderPath(ids)))
 applyLayers(ids)
 // A new entry discards the forward branch, so release obsolete DOM snapshots.
 for(const key of layers.keys())if(!ids.includes(key))layers.delete(key)
}
function backLayers(count=1,after){
 if(backPending||!layerIds.length)return
 count=Math.min(count,layerIds.length)
 if(count>historyDepth){
  // A directly opened folder has no guaranteed preceding browser entry.
  // Never send the Up button outside Matrix Cloud in that case.
  replaceFolder(folderPath(layerIds.slice(0,-count)));if(after)after();return
 }
 backPending=true;afterBack=after;history.go(-count)
}
function closeLayer(kind,after){if(topLayer()?.kind===kind)backLayers(1,after)}
function restoreRoute(state){
 const p=routeFolder()
 const valid=state?.matrixSession===historySession&&state.matrixFolder===p&&Array.isArray(state.matrixLayers)&&state.matrixLayers.every(id=>layers.has(id))
 if(valid){
  historyDepth=knownDepth(state,p);applyLayers(state.matrixLayers)
 }else{
  const depth=pendingFolderLink?.target===p?pendingFolderLink.depth:knownDepth(state,p)
  replaceFolder(p,depth)
 }
 pendingFolderLink=null
 const callback=afterBack;backPending=false;afterBack=null;if(callback)callback()
}
window.addEventListener('popstate',e=>restoreRoute(e.state))
window.addEventListener('hashchange',()=>restoreRoute(history.state))
// The first entry may be a reloaded folder. Restore its URL without adding
// artificial history entries on startup.
historyDepth=knownDepth(savedRoute,initialFolder)
layerIds=folderIds(initialFolder)
history.replaceState(routeState(layerIds),'',folderHref(initialFolder))
function modal(t,...children){
 let previous,content=children
 openLayer('dialog',()=>{
  previous=dialog.open?{title:$('title').textContent,nodes:[...panel.childNodes]}:null
  $('title').textContent=t;panel.replaceChildren(...content);if(!dialog.open)dialog.showModal()
 },()=>{
  content=[...panel.childNodes]
  if(previous){$('title').textContent=previous.title;panel.replaceChildren(...previous.nodes)}
  else{dialog.close();panel.replaceChildren()}
 })
}
function closeDialog(after){closeLayer('dialog',after)}
on('dismiss',()=>closeDialog())
dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog()})
window.onunhandledrejection=e=>message(e.reason.message)
async function api(action,data={},upload=false){
 const r=await fetch(upload?action:'/api/'+action,{method:'POST',headers:{'X-Matrix':'1'},body:upload?data:JSON.stringify(data)})
 if(!r.ok){const j=await r.json().catch(()=>({}));throw Object.assign(Error(j.detail||'Verzoek mislukt'),{status:r.status})}
 return r.json()
}
async function copyText(value){
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(value);message('Gekopieerd');return}catch{}}
 const field=el('textarea');field.value=value;field.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0'
 const parent=dialog.open?dialog:document.body;parent.append(field);field.focus();field.select();field.setSelectionRange(0,value.length)
 let ok=false;try{ok=document.execCommand('copy')}catch{}field.remove()
 if(ok)message('Gekopieerd');else{area.focus();area.select();message('Selecteer en kopieer met je apparaat')}
}
function size(n){let u=0;while(n>=1024&&u<4){n/=1024;u++}return n.toFixed(u?1:0)+' '+['B','KB','MB','GB','TB'][u]}
const date=n=>new Date(n*1000).toLocaleString('nl-NL',{dateStyle:'short',timeStyle:'short'}),join=(p,n)=>p?p+'/'+n:n
const isPhoto=f=>!f.folder&&/\.(jpe?g|png|gif|webp)$/i.test(f.name)
const url=(f,photo=false,p=path)=>'/file?'+new URLSearchParams({path:p,name:f.name,photo})
let listSequence=0,selectMode=false
const selection=new Set()
function selectionUI(){
 $('selectionBar').hidden=!selectMode;$('selectFiles').setAttribute('aria-pressed',String(selectMode))
 $('selectionCount').textContent=selection.size+' geselecteerd';$('downloadSelected').disabled=!selection.size
 $('selectAll').textContent=visible().length&&visible().every(f=>selection.has(f.name))?'Deselecteer alles':'Alles'
}
function stopSelection(){selectMode=false;selection.clear();render()}
function toggleFile(f){if(selection.has(f.name))selection.delete(f.name);else selection.add(f.name);render()}
on('selectFiles',()=>{selectMode=!selectMode;if(!selectMode)selection.clear();render()})
on('clearSelection',stopSelection)
on('selectAll',()=>{const list=visible(),all=list.length&&list.every(f=>selection.has(f.name));for(const f of list)all?selection.delete(f.name):selection.add(f.name);render()})
on('downloadSelected',()=>chooseDownload(items.filter(f=>selection.has(f.name))))
on('up',()=>navigateFolder(path.split('/').slice(0,-1).join('/')))
function navigateFolder(p){
 if(p===path||backPending)return
 if(p===''||path.startsWith(p+'/')){
  const index=p===''?-1:layerIds.findLastIndex(id=>{const layer=layers.get(id);return layer.kind==='folder'&&layer.folder===p})
  backLayers(layerIds.length-index-1);return
 }
 // Folder rows always lead to a direct child; each child gets one Back step.
 openLayer('folder',()=>{},()=>{},topLayer()?.kind==='menu',p)
}
async function load(p=path){
 const request=++listSequence
 if(path!==p){$('search').value='';path=p;items=[];selected=null;selectMode=false;selection.clear();render()}
 $('up').hidden=!p
 $('crumb').replaceChildren(btn('⌂ Mijn cloud',()=>navigateFolder('')))
 let a='';for(const s of p?p.split('/'):[]){const to=a=join(a,s);$('crumb').append('›',btn(s,()=>navigateFolder(to)))}$('crumb').scrollLeft=99999
 let data
 try{data=await api('list',{path:p})}catch(e){if(request!==listSequence)return;throw e}
 if(request!==listSequence)return
 items=data;selected=null;for(const name of selection)if(!data.some(f=>f.name===name))selection.delete(name);render()
}
function visible(){return items.filter(f=>f.name.toLowerCase().includes($('search').value.toLowerCase())).sort((a,b)=>b.folder-a.folder||(reverse?-1:1)*(sort==='name'?a.name.localeCompare(b.name,'nl',{numeric:true}):a[sort]-b[sort]))}
function order(k){reverse=sort===k?!reverse:false;sort=k;render()}
function dragDownload(e,f){
 const chosen=selectMode&&selection.has(f.name)?items.filter(item=>selection.has(item.name)):[f]
 const zip=chosen.length!==1||chosen[0].folder
 let href,name,mime
 if(zip){
  const q=new URLSearchParams({path});for(const item of chosen)q.append('names',item.name)
  href='/archive?'+q;name=(chosen.length===1?chosen[0].name:'Matrix-bestanden')+'.zip';mime='application/zip'
  if(chosen.length>500||href.length>7000){e.preventDefault();message('Selectie te groot om te slepen. Gebruik Downloaden.');return}
 }else{href=url(chosen[0]);name=chosen[0].name;mime='application/octet-stream'}
 if(!e.dataTransfer)return
 e.dataTransfer.effectAllowed='copy'
 e.dataTransfer.clearData()
 // Chromium's native drag-out protocol accepts one download URL. Never
 // pass text/uri-list here: unsupported browsers might create a shortcut.
 e.dataTransfer.setData('DownloadURL',mime+':'+name.replace(/[:\\/]/g,'_')+':'+location.origin+href)
}
function render(){
 const rows=$('rows'),list=visible();observer.disconnect();rows.replaceChildren();rows.className=(grid?'grid':'')+(selectMode?' selecting':'');$('view').textContent=grid?'☷':'▦'
 if(!grid){let h=el('div',null,'row head');for(const [k,t] of Object.entries({name:'Naam',modified:'Gewijzigd',size:'Grootte'}))h.append(btn(t+(sort===k?(reverse?' ↓':' ↑'):''),()=>order(k)));rows.append(h)}
 for(const f of list){
  const row=el('div',null,'row');row.draggable=true;row.ondragstart=e=>dragDownload(e,f)
  const target=join(path,f.name),open=f.folder?el('a'):btn('',()=>{if(selectMode)return toggleFile(f);selected=f;return isPhoto(f)?view(f):actions(f)})
  if(f.folder){
   open.href=folderHref(target)
   open.onclick=e=>{
    if(e&&(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button>0))return
    if(selectMode){e?.preventDefault();toggleFile(f);return}
    if(backPending){e?.preventDefault();return}
    if(!e||topLayer()?.kind==='menu'){e?.preventDefault();navigateFolder(target);return}
    // Ordinary folder clicks use real, native anchor navigation with a
    // distinct URL. The browser itself adds the history entry.
    pendingFolderLink={target,depth:historyDepth+1}
   }
  }
  open.draggable=true
  const ico=el('div',f.folder?'📁':isPhoto(f)?'🌄':'📄','ico');open.append(ico,el('span',f.name));open.title=f.name
  if(isPhoto(f)&&me.prefs.thumbs)thumbnail(ico,f)
  const more=btn('⋮',()=>{selected=f;actions(f)});more.className='more';more.title='Acties'
  if(selectMode){
   const check=el('input',null,'choose-item');check.type='checkbox';check.checked=selection.has(f.name);check.setAttribute('aria-label','Selecteer '+f.name);check.onchange=()=>toggleFile(f)
   if(check.checked)row.classList.add('chosen');row.append(check)
  }
  row.append(open,el('small',date(f.modified)),el('small',f.folder?'—':size(f.size)),more);rows.append(row)
 }
 $('count').textContent=list.length?list.length+' items':'Geen bestanden gevonden';selectionUI()
}
function actions(f){
 if(!f)return message('Kies een bestand via de drie puntjes')
 modal(f.name,el('p',date(f.modified)+(f.folder?'':' · '+size(f.size))))
 if(f.folder)panel.append(btn('↓ Downloaden',()=>chooseDownload([f])))
 if(!f.folder){const a=el('a','↓ Downloaden');a.href=url(f);a.download=f.name;panel.append(a)
 if(isPhoto(f))panel.append(btn('Foto bekijken',()=>{if(!viewer.hidden)closeDialog();else view(f,true)}))}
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
   closeDialog(()=>{if(!viewer.hidden)closePhoto()});await load()
  }))
 }
}
function chooseDownload(files){
 if(!files.length)return message('Selecteer eerst bestanden of mappen')
 if(files.length>500)return message('Selecteer maximaal 500 items per download')
 const base=path,names=files.map(f=>f.name),result=el('div',null,'download-result')
 let busy=false
 const prepare=async mode=>{
  if(busy)return
  busy=true;result.replaceChildren(el('p','Download voorbereiden…'))
  try{
   const plan=await api('download-plan',{path:base,names,mode})
   result.replaceChildren(el('p',plan.count+' bestanden'+(plan.skipped?' · '+plan.skipped+' geblokkeerde items overgeslagen':'')))
   if(mode==='zip'){
    const a=el('a','↓ '+plan.name);a.href='/archive?'+new URLSearchParams({token:plan.token});a.download=plan.name;result.append(a)
    if(result.isConnected)a.click()
   }else{
    if(!plan.files.length){result.append(el('p','Geen bestanden om los te downloaden. Gebruik ZIP voor lege mappen.'));return}
    const links=el('div',null,'download-links'),anchors=[]
    for(const f of plan.files){
     const a=el('a','↓ '+f.relative);a.href=url(f,false,f.path);a.download=f.name;links.append(a);anchors.push(a)
    }
    result.append(el('p','Losse downloads maken geen mappen aan. Sta meerdere downloads toe als je browser daarom vraagt.'),btn('↓ Download alles ('+anchors.length+')',()=>{for(const a of anchors)a.click()}),links)
   }
  }catch(e){result.replaceChildren(el('p',e.message))}
  finally{busy=false}
 }
 modal('Downloaden · '+files.length+' geselecteerd',btn('↓ Als ZIP (met mappen)',()=>prepare('zip')),btn('↓ Als losse bestanden',()=>prepare('files')),result)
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
 if(me.role==='admin')groups.Beheer=Object.fromEntries(['Overzicht','Opslag','NoteApp','Fotoweergave','Beveiliging'].map(k=>[k,()=>admin(k)]))
 $('nav').replaceChildren();if(topLayer()?.kind==='menu')closeLayer('menu')
 for(const k of small.matches?['Menu']:Object.keys(groups)){
 const b=btn(k+' ▾',()=>{
  let m=$('menu');if(!m.hidden&&activeMenu===k){closeLayer('menu');return}
  const showMenu=()=>{
   activeMenu=k;m.replaceChildren()
   for(const g of k==='Menu'?Object.keys(groups):[k]){m.append(el('small',g));for(const [label,fn] of Object.entries(groups[g]))m.append(btn(label,()=>{
    // File pickers need the original click's user activation.
    if(label==='↑ Uploaden'||label==='Map uploaden'){fn();closeLayer('menu')}
    else closeLayer('menu',fn)
   }))}
   m.hidden=false;m.style.left=Math.max(4,Math.min(innerWidth-m.offsetWidth-5,b.getBoundingClientRect().left))+'px'
  }
  openLayer('menu',showMenu,()=>{m.hidden=true;activeMenu=null},topLayer()?.kind==='menu')
 });$('nav').append(b)}
}
small.onchange=()=>{if(small.matches&&!layerIds.some(id=>layers.get(id).kind==='note'||layers.get(id).kind==='expandedNote'))$('note').hidden=true;navigation()};document.addEventListener('click',e=>{if(!e.target.closest('nav,#menu')&&topLayer()?.kind==='menu')closeLayer('menu')})
async function admin(section){
 const d=await api('admin'),p=d.prefs;modal(section)
 if(section==='Overzicht'||section==='Opslag')panel.append(el('p','Mijn cloud · '+size(d.free)+' vrij van '+size(d.total)),el('p','Open toegang · '+d.lan+' · uploadlimiet '+p.limit+' MB'))
 if(section==='Beveiliging'||section==='Overzicht')panel.append(el('h3','Beveiliging'),el('p',d.locked?'✓ Starten van programma’s geblokkeerd (execve en execveat)':'Uitvoercontrole mislukt'),el('p',d.controls?.no_new_privs?'✓ Privilegeverhoging geblokkeerd':'Privilegecontrole onbekend'),el('p',d.controls?.landlock?'✓ Aanvullende Landlock-blokkade':'Landlock niet beschikbaar; seccomp actief'),el('p','Geen opdrachtregel of uploadhooks'),el('p',d.noexec?'✓ Opslag met noexec':'Docker-mount zonder noexec. Andere diensten op de host kunnen bestanden mogelijk uitvoeren.'))
 const options={Opslag:{limit:'Maximale upload (1–10240 MB)'},NoteApp:{note:'Kladblok standaard open op desktop'},Fotoweergave:{thumbs:'Miniaturen tonen',preload:'Vorige en volgende foto vooraf laden',grid:'Raster als standaard',cache:'Fotocache per tabblad (0–256 MB)'}}[section]
 if(options){
 for(const [k,t] of Object.entries(options)){const l=el('label',t),i=el('input');i.type=typeof p[k]==='boolean'?'checkbox':'number';i.value=p[k];i.checked=!!p[k];i.oninput=()=>p[k]=i.type==='checkbox'?i.checked:Number(i.value);l.prepend(i);panel.append(l)}
 panel.append(btn('Opslaan',async()=>{await api('prefs',p);me.prefs=p;flush();render();closeDialog();message('Opgeslagen · standaardweergave na herladen')}))
 if(section==='Fotoweergave')panel.append(btn('Fotocache dit tabblad wissen',()=>{flush();message('Cache gewist')}))
 }
}
let current,dirty=false,saving=false,delay,conflict=false
const area=$('body'),cacheKey=()=>'matrix-note-'+me.name
const noteFonts=new Set(['system','sans','serif','mono','humanist','classic']),noteDisplayKey='matrix-note-display'
let noteDisplay={font:'mono',numbers:true},mirroredText=null
function syncNoteGutter(){
 if(!noteDisplay.numbers)return
 const mirror=$('noteLineMirror')
 mirror.style.width=area.clientWidth+'px'
 mirror.style.transform='translateY('+(-area.scrollTop||0)+'px)'
}
function updateNoteLines(){
 const mirror=$('noteLineMirror')
 if(!noteDisplay.numbers){if(mirroredText!==null){mirror.replaceChildren();mirroredText=null}return}
 if(mirroredText!==area.value){
  // The invisible text uses the textarea's width and font. Each logical line
  // occupies the same number of wrapped rows; only its first row is numbered.
  const fragment=document.createDocumentFragment()
  const lines=area.value.split('\n')
  $('noteEditor').style.setProperty('--gutter',(String(lines.length).length*8+9)+'px')
  for(const line of lines)fragment.append(el('div',line))
  mirror.replaceChildren(fragment);mirroredText=area.value
 }
 syncNoteGutter()
}
function applyNoteDisplay(){
 $('noteFont').value=noteDisplay.font;$('noteEditor').setAttribute('data-font',noteDisplay.font)
 $('noteNumbers').setAttribute('aria-pressed',String(noteDisplay.numbers));$('noteGutter').hidden=!noteDisplay.numbers
 updateNoteLines()
}
function saveNoteDisplay(){try{localStorage.setItem(noteDisplayKey,JSON.stringify(noteDisplay))}catch{}applyNoteDisplay()}
function initNoteDisplay(){
 try{const p=JSON.parse(localStorage.getItem(noteDisplayKey));if(p&&noteFonts.has(p.font))noteDisplay.font=p.font;if(typeof p?.numbers==='boolean')noteDisplay.numbers=p.numbers}catch{}
 applyNoteDisplay()
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(syncNoteGutter).observe(area)
}
$('noteFont').onchange=()=>{if(noteFonts.has($('noteFont').value)){noteDisplay.font=$('noteFont').value;saveNoteDisplay()}}
on('noteNumbers',()=>{noteDisplay.numbers=!noteDisplay.numbers;saveNoteDisplay()})
area.onscroll=syncNoteGutter
function status(t){$('status').textContent=t}
function remember(){try{localStorage.setItem(cacheKey(),JSON.stringify(current))}catch{}}
function applyNote(n){current=n;area.value=n.body;updateNoteLines();dirty=false;conflict=false;remember();status('✓ '+n.author+' · '+date(n.stamp));area.readOnly=!write}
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
   modal('Iemand anders heeft opgeslagen',el('p','Nieuwste tekst op de server'),el('pre',latest.body),btn('Mijn tekst kopiëren',()=>copyText(area.value)),btn('Nieuwste versie laden',()=>{applyNote(latest);closeDialog()}),btn('Mijn tekst als nieuwe versie bewaren',()=>{current=latest;conflict=false;closeDialog();save()}))
  }else status('Niet opgeslagen · '+e.message)
 }finally{saving=false;if(dirty&&!conflict&&me)delay=setTimeout(save,3000)}
}
area.oninput=()=>{updateNoteLines();dirty=true;status(conflict?'Versieconflict · kies Historie':'Nog niet opgeslagen…');clearTimeout(delay);delay=setTimeout(save,500)}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
function openNote(){if(!small.matches){$('note').hidden=false;syncNoteGutter();sync();return}openLayer('note',()=>{$('note').hidden=false;syncNoteGutter();sync()},()=>{$('note').hidden=true;$('note').classList.remove('full')})}
function closeNote(){
 const kinds=layerIds.map(id=>layers.get(id).kind)
 if(kinds.at(-1)==='expandedNote'){
  if(kinds.at(-2)==='note')backLayers(2)
  else backLayers(1,()=>{$('note').hidden=true})
 }else if(topLayer()?.kind==='note')closeLayer('note')
 else{$('note').hidden=true;$('note').classList.remove('full')}
}
on('pad',()=>{$('note').hidden?openNote():closeNote()});on('closeNote',closeNote)
on('expand',()=>{
 if(topLayer()?.kind==='expandedNote')closeLayer('expandedNote')
 else openLayer('expandedNote',()=>{$('note').hidden=false;$('note').classList.add('full')},()=>$('note').classList.remove('full'))
})
on('copy',()=>copyText(area.value))
on('paste',async()=>{if(!area.readOnly){if(navigator.clipboard?.readText){try{area.setRangeText(await navigator.clipboard.readText(),area.selectionStart,area.selectionEnd,'end');area.oninput();return}catch{}}area.focus();message('Plak via lang indrukken of Ctrl+V')}})
on('clear',()=>{if(!area.readOnly&&confirm('Voor iedereen leegmaken?')){area.value='';area.oninput()}})
on('txt',()=>{const a=el('a');a.href=URL.createObjectURL(new Blob([area.value],{type:'text/plain'}));a.download='notepad.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)})
on('history',async()=>{const entries=await api('history');modal('Laatste versies')
 for(const [id,body,author,stamp] of entries)panel.append(btn(date(stamp)+' · '+author,()=>{
 modal('Versie '+id,el('pre',body),btn('Kopiëren',()=>copyText(body)))
 if(write)panel.append(btn('Herstellen',()=>{if(confirm('Huidige tekst vervangen?')){current={id:entries[0][0]};conflict=false;area.value=body;area.oninput();closeDialog()}}))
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
function view(f,replace=topLayer()?.kind==='menu'){
 const list=visible().filter(isPhoto);let position=list.indexOf(f)
 if(position<0)return
 openLayer('photo',()=>{photos=list;viewer.hidden=false;viewer.classList.remove('clean');show(position)},()=>{position=index;hidePhoto()},replace)
}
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
function hidePhoto(){seq++;viewer.hidden=true;clearTimeout(tap);points.clear();URL.revokeObjectURL(src);photo.removeAttribute('src');$('strip').replaceChildren();if(document.fullscreenElement)document.exitFullscreen()}
function closePhoto(){closeLayer('photo')}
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
document.onkeydown=e=>{if(dialog.open)return;if(e.key==='Escape'&&topLayer()){backLayers();return}if(viewer.hidden)return;if(e.key==='ArrowRight')return show(index+1);if(e.key==='ArrowLeft')return show(index-1)}
async function boot(){
 try{me=await api('me')}catch(e){message(e.message);return}
 write=me.role!=='read';grid=me.prefs.grid;$('shell').hidden=false;$('note').hidden=small.matches||!me.prefs.note
 for(const k of ['add','mkdir','paste','clear'])$(k).hidden=!write
 navigation();area.readOnly=true;initNoteDisplay()
 try{const c=JSON.parse(localStorage.getItem(cacheKey()));if(c){area.value=c.body;updateNoteLines();status('Lokale kopie · controleren…')}}catch{}
 await Promise.all([load(initialFolder),sync()]);setInterval(sync,2000)
}
boot()
