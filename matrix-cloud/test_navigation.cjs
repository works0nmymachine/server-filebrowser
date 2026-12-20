// Test the frontend's actual handlers with a deterministic DOM/history double.
// Run: node test_navigation.cjs
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
function node(tag='div'){
 const classes=new Set()
 return {tagName:tag.toUpperCase(),hidden:true,open:false,childNodes:[],style:{},value:'',classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle:k=>classes.has(k)?classes.delete(k):classes.add(k)},append(...n){this.childNodes.push(...n)},prepend(...n){this.childNodes.unshift(...n)},replaceChildren(...n){this.childNodes=n},addEventListener(k,f){this[k]=f},showModal(){this.open=true},close(){this.open=false},getBoundingClientRect(){return {left:20}},removeAttribute(){},offsetWidth:220}
}
const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)}
const listeners={},states=[null];let pointer=0,nextPop
const history={get state(){return states[pointer]},replaceState(s){states[pointer]=s},pushState(s){states.splice(++pointer,Infinity,s)},go(n){assert.ok(pointer+n>=0);nextPop=()=>{pointer+=n;listeners.popstate({state:states[pointer]})}},back(){this.go(-1)},forward(){this.go(1)}}
const pop=()=>{assert.ok(nextPop);const f=nextPop;nextPop=null;f()}
const context=vm.createContext({document:{getElementById:get,createElement:node,addEventListener(k,f){listeners[k]=f}},window:{addEventListener(k,f){listeners[k]=f}},history,matchMedia:()=>({matches:true}),IntersectionObserver:class{disconnect(){} observe(){}},innerWidth:390,URLSearchParams,URL:{revokeObjectURL(){}},console,setTimeout,clearTimeout})
vm.runInContext(fs.readFileSync(__dirname+'/static/app.js','utf8').replace(/\nboot\(\)\s*$/,'\n'),context)
const run=s=>vm.runInContext(s,context),click=id=>get(id).onclick()
run("me={role:'admin',prefs:{}};write=true;path='family/photos';sync=()=>{};navigation()")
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
 get('rows').childNodes[1].childNodes[0].onclick();await settle()
 assert.equal(run('path'),'family');assert.equal(pointer,1)
 get('rows').childNodes[1].childNodes[0].onclick();await settle()
 assert.equal(run('path'),'family/photos');assert.equal(pointer,2)
 click('pad');history.back();pop();assert.equal(run('path'),'family/photos');assert.equal(pointer,2);assert.equal(get('note').hidden,true)
 get('nav').childNodes[0].onclick();history.back();pop();assert.equal(run('path'),'family/photos');assert.equal(pointer,2)
 history.back();pop();await settle();assert.equal(run('path'),'family');assert.equal(pointer,1)
 history.forward();pop();await settle();assert.equal(run('path'),'family/photos');assert.equal(pointer,2)
 get('crumb').childNodes[0].onclick();pop();await settle();assert.equal(run('path'),'');assert.equal(pointer,0)
 get('rows').childNodes[1].childNodes[0].onclick();await settle()
 get('rows').childNodes[1].childNodes[0].onclick();await settle()
 get('crumb').childNodes[2].onclick();pop();await settle();assert.equal(run('path'),'family');assert.equal(pointer,1)
 // A slower, obsolete response must not overwrite the parent listing.
 run("api=(action,{path})=>path==='family/photos'?new Promise(resolve=>globalThis.finishChild=resolve):Promise.resolve([{name:'photos',folder:true,modified:0,size:0}])")
 get('rows').childNodes[1].childNodes[0].onclick()
 history.back();pop();await settle();run("finishChild([{name:'wrong',folder:true,modified:0,size:0}])");await settle()
 assert.equal(run('path'),'family');assert.equal(run('items[0].name'),'photos')
 console.log('Navigation tests passed: folders, breadcrumbs, forward, stale responses, note, menu, photo and dialogs')
})().catch(err=>{console.error(err);process.exitCode=1})
