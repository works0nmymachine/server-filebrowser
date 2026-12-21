// Test the frontend's actual handlers with a deterministic DOM/history double.
// Run: node test_navigation.cjs
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
function node(tag='div'){
 const classes=new Set()
 return {tagName:tag.toUpperCase(),hidden:true,open:false,childNodes:[],style:{setProperty(k,v){this[k]=v}},value:'',clientWidth:320,scrollTop:0,attributes:{},setAttribute(k,v){this.attributes[k]=v},classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle:k=>classes.has(k)?classes.delete(k):classes.add(k)},append(...n){this.childNodes.push(...n)},prepend(...n){this.childNodes.unshift(...n)},replaceChildren(...n){this.childNodes=n.flatMap(x=>x?.isFragment?x.childNodes:[x])},addEventListener(k,f){this[k]=f},showModal(){this.open=true},close(){this.open=false},getBoundingClientRect(){return {left:20}},removeAttribute(){},offsetWidth:220}
}
const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)}
const listeners={},states=[null],urls=[''];let pointer=0,nextPop
const location={origin:'http://192.168.2.24:3923',get hash(){return urls[pointer]}}
const history={get state(){return states[pointer]},replaceState(s,_,url){states[pointer]=s;if(url!==undefined)urls[pointer]=url},pushState(s,_,url){const previous=urls[pointer];states.splice(++pointer,Infinity,s);urls.splice(pointer,Infinity,url??previous)},go(n){assert.ok(pointer+n>=0);nextPop=()=>{const previous=location.hash;pointer+=n;listeners.popstate({state:states[pointer]});if(location.hash!==previous)listeners.hashchange()}},back(){this.go(-1)},forward(){this.go(1)}}
function nativeClick(anchor){
 assert.equal(anchor.tagName,'A')
 let prevented=false;anchor.onclick({button:0,preventDefault(){prevented=true}})
 if(!prevented){history.pushState(null,'',anchor.href);listeners.popstate({state:null});listeners.hashchange()}
}
const pop=()=>{assert.ok(nextPop);const f=nextPop;nextPop=null;f()}
const storage=new Map()
const context=vm.createContext({localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},document:{getElementById:get,createElement:node,createDocumentFragment(){return Object.assign(node(),{isFragment:true})},addEventListener(k,f){listeners[k]=f}},window:{addEventListener(k,f){listeners[k]=f}},history,location,matchMedia:()=>({matches:true}),IntersectionObserver:class{disconnect(){} observe(){}},innerWidth:390,URLSearchParams,URL:{revokeObjectURL(){}},console,setTimeout,clearTimeout})
vm.runInContext(fs.readFileSync(__dirname+'/static/app.js','utf8').replace(/\nboot\(\)\s*$/,'\n'),context)
const run=s=>vm.runInContext(s,context),click=id=>get(id).onclick()
run("me={role:'admin',prefs:{}};write=true;path='family/photos';sync=()=>{};navigation()")
run("initNoteDisplay()")
assert.equal(get('noteFont').value,'mono')
assert.equal(get('noteNumbers').attributes['aria-pressed'],'true')
assert.equal(get('noteLineMirror').childNodes.length,1)
assert.equal(get('noteEditor').style['--gutter'],'17px')
run("applyNote({id:1,body:'one\\n\\nthree\\n',stamp:0,author:'test'})")
assert.deepEqual(get('noteLineMirror').childNodes.map(n=>n.textContent),['one','','three',''])
get('body').scrollTop=64;get('body').onscroll()
assert.equal(get('noteLineMirror').style.transform,'translateY(-64px)')
assert.equal(get('noteLineMirror').style.width,'320px')
const before=get('body').value
get('noteFont').value='serif';get('noteFont').onchange()
assert.equal(get('noteEditor').attributes['data-font'],'serif')
assert.equal(get('body').value,before);assert.equal(run('dirty'),false)
click('noteNumbers');assert.equal(get('noteGutter').hidden,true);assert.equal(get('noteLineMirror').childNodes.length,0)
run("noteDisplay={font:'mono',numbers:true};initNoteDisplay()")
assert.equal(get('noteFont').value,'serif');assert.equal(get('noteGutter').hidden,true)
click('noteNumbers');assert.equal(get('noteLineMirror').childNodes.length,4)
get('body').value='edited';run('updateNoteLines()');assert.equal(get('noteLineMirror').childNodes[0].textContent,'edited')
assert.equal(JSON.parse(storage.get('matrix-note-display')).numbers,true)
get('body').value='x\n'.repeat(10);run('updateNoteLines()');assert.equal(get('noteEditor').style['--gutter'],'25px')
get('body').value='x\n'.repeat(100);run('updateNoteLines()');assert.equal(get('noteEditor').style['--gutter'],'33px')
get('body').value='x';run('updateNoteLines()');assert.equal(get('noteEditor').style['--gutter'],'17px')

click('pad');assert.equal(get('note').hidden,false);assert.equal(pointer,1)
get('body').value='Unsaved text';run('dirty=true')
history.back();pop();assert.equal(get('note').hidden,true);assert.equal(run('path'),'family/photos');assert.equal(get('body').value,'Unsaved text');assert.equal(run('dirty'),true)
history.forward();pop();assert.equal(get('note').hidden,false)
click('closeNote');pop();assert.equal(pointer,0);assert.equal(get('note').hidden,true)
get('nav').childNodes[0].onclick();assert.equal(get('menu').hidden,false)
history.back();pop();assert.equal(get('menu').hidden,true);assert.equal(pointer,0)
get('nav').childNodes[0].onclick();get('nav').childNodes[0].onclick();pop();assert.equal(pointer,0)
click('pad');run("modal('History',el('p','List'));modal('Version',el('p','Content'))")
assert.equal(pointer,3);history.back();pop();assert.equal(get('title').textContent,'History');assert.equal(get('panel').childNodes[0].textContent,'List')
click('dismiss');pop();assert.equal(get('dialog').open,false);assert.equal(get('note').hidden,false)
history.back();pop();assert.equal(pointer,0);assert.equal(get('note').hidden,true)
run("openLayer('photo',()=>{viewer.hidden=false},()=>{viewer.hidden=true});modal('Actions')")
history.back();pop();assert.equal(get('viewer').hidden,false);assert.equal(get('dialog').open,false)
history.back();pop();assert.equal(get('viewer').hidden,true);assert.equal(pointer,0)
get('nav').childNodes[0].onclick();run("modal('Actions')");assert.equal(pointer,1);assert.equal(get('menu').hidden,true)
history.back();pop();assert.equal(pointer,0);assert.equal(get('dialog').open,false)
run("selected={name:'test.txt',folder:false,modified:0,size:10};write=false")
get('nav').childNodes[0].onclick()
get('menu').childNodes.find(n=>n.textContent==='Bestandsacties').onclick();pop()
assert.equal(pointer,1);assert.equal(get('menu').hidden,true);assert.equal(get('title').textContent,'test.txt')
history.back();pop();assert.equal(pointer,0);assert.equal(get('dialog').open,false)
// Exercise actual folder row/crumb handlers and asynchronous listing.
;(async()=>{
 const settle=()=>new Promise(resolve=>setImmediate(resolve))
 run("path='';dirty=false;grid=false;api=async(action,{path}={})=>path==='family/photos'?[]:[{name:path?'photos':'family',folder:true,modified:0,size:0}];load()")
 await settle()
 nativeClick(get('rows').childNodes[1].childNodes[0]);await settle()
 assert.equal(run('path'),'family');assert.equal(pointer,1);assert.equal(location.hash,'#map=family')
 nativeClick(get('rows').childNodes[1].childNodes[0]);await settle()
 assert.equal(run('path'),'family/photos');assert.equal(pointer,2);assert.equal(location.hash,'#map=family%2Fphotos')
 click('pad');history.back();pop();assert.equal(run('path'),'family/photos');assert.equal(pointer,2);assert.equal(location.hash,'#map=family%2Fphotos');assert.equal(get('note').hidden,true)
 get('nav').childNodes[0].onclick();history.back();pop();assert.equal(run('path'),'family/photos');assert.equal(pointer,2);assert.equal(location.hash,'#map=family%2Fphotos')
 history.back();pop();await settle();assert.equal(run('path'),'family');assert.equal(pointer,1);assert.equal(location.hash,'#map=family')
 history.forward();pop();await settle();assert.equal(run('path'),'family/photos');assert.equal(pointer,2);assert.equal(location.hash,'#map=family%2Fphotos')
 get('crumb').childNodes[0].onclick();pop();await settle();assert.equal(run('path'),'');assert.equal(pointer,0)
 nativeClick(get('rows').childNodes[1].childNodes[0]);await settle()
 nativeClick(get('rows').childNodes[1].childNodes[0]);await settle()
 get('crumb').childNodes[2].onclick();pop();await settle();assert.equal(run('path'),'family');assert.equal(pointer,1);assert.equal(location.hash,'#map=family')
 // A slower, obsolete response must not overwrite the parent listing.
 run("api=(action,{path})=>path==='family/photos'?new Promise(resolve=>globalThis.finishChild=resolve):Promise.resolve([{name:'photos',folder:true,modified:0,size:0}])")
 nativeClick(get('rows').childNodes[1].childNodes[0])
 history.back();pop();await settle();run("finishChild([{name:'wrong',folder:true,modified:0,size:0}])");await settle()
 assert.equal(run('path'),'family');assert.equal(run('items[0].name'),'photos')
 // An old browser history state (e.g. after a page refresh) restores the path.
 history.pushState({matrixSession:'old',matrixFolder:'family/photos',matrixDepth:2},'','#map=family%2Fphotos')
 listeners.popstate({state:history.state})
 assert.equal(run('path'),'family/photos');assert.equal(run('historyDepth'),2)
 history.back();pop();await settle();assert.equal(run('path'),'family')
 // A bookmarked deep path must not use browser Back for the explicit Up button.
 history.pushState(null,'','#map=family%2Fphotos');listeners.hashchange()
 assert.equal(run('historyDepth'),0)
 click('up');await settle();assert.equal(run('path'),'family');assert.equal(location.hash,'#map=family')
 // Multiselect and ZIP / loose download options, including drag-out payload.
 run("items=[{name:'folder',folder:true,modified:0,size:0},{name:'test.txt',folder:false,modified:0,size:1}];render()")
 click('selectFiles');assert.equal(get('selectionBar').hidden,false)
 const folderRow=get('rows').childNodes[1]
 nativeClick(folderRow.childNodes[1]);assert.equal(run('selection.size'),1);assert.equal(run('path'),'family')
 click('selectAll');assert.equal(run('selection.size'),2)
 let transfer={}
 const drag={dataTransfer:{clearData(){},setData(k,v){transfer[k]=v}},preventDefault(){throw Error('unexpected cancelled drag')}}
 get('rows').childNodes[1].ondragstart(drag)
 assert.match(transfer.DownloadURL,/^application\/zip:Matrix-bestanden\.zip:http:\/\/192\.168\.2\.24:3923\/archive\?/)
 assert.match(transfer.DownloadURL,/names=folder/);assert.match(transfer.DownloadURL,/names=test.txt/)
 run("api=async(action,data)=>{if(action!=='download-plan')return [];globalThis.lastDownload=data;return data.mode==='zip'?{count:2,skipped:0,name:'Matrix-bestanden.zip',token:'abc'}:{count:1,skipped:0,files:[{path:'family/folder',name:'test.txt',relative:'folder/test.txt'}]}}")
 click('downloadSelected');assert.equal(get('title').textContent,'Downloaden · 2 geselecteerd')
 await get('panel').childNodes[0].onclick()
 assert.equal(run('lastDownload.mode'),'zip');assert.equal(get('panel').childNodes[2].childNodes[1].href,'/archive?token=abc')
 await get('panel').childNodes[1].onclick()
 assert.equal(run('lastDownload.mode'),'files');assert.match(get('panel').childNodes[2].childNodes[3].childNodes[0].href,/path=family%2Ffolder/)
 click('dismiss');pop();click('clearSelection');assert.equal(run('selection.size'),0)
 transfer={};get('rows').childNodes[2].ondragstart(drag);assert.match(transfer.DownloadURL,/^application\/octet-stream:test\.txt:http:/)
 console.log('Navigation tests passed: folders, breadcrumbs, forward, stale responses, note, menu, photo and dialogs')
})().catch(err=>{console.error(err);process.exitCode=1})
