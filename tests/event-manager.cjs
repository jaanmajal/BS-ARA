'use strict'
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const uid='cs3Papt9wmcoTCD92Vggf0xcvX02',main=fs.readFileSync('index.html','utf8')
const script=fs.readFileSync('mobile/event-manager.js','utf8')
assert.ok(main.includes('Object.defineProperties(window,'),'Main exposes Event Manager bridge');
for(const name of ['auth','online','dbRef','app','authenticateOrganiser','loadedLocalEventId','activeEventId'])assert.ok(main.includes(name+':{configurable:true,get:'),'bridge exposes '+name);
assert.ok(!main.includes('MainDevice:{configurable:true,get:'),'MainDevice remains the separately loaded global object');
assert.ok(!main.includes('BS28_SCORING:{configurable:true,get:'),'BS28_SCORING remains the separately loaded global object');
const nodes={},mem={},saved=[],db={},race={eventName:'Sample',drivers:{a:{}},cutoffs:[1000],scoringFormat:'modified_bs'};
function node(){return {value:'',children:[],append(x){this.children.push(x)},replaceChildren(){this.children=[]},setAttribute(){},removeAttribute(){}}}
function ref(path){let start='';
return {key:path.split('/').pop(),orderByKey(){return this},startAt(id){start=id;return this},limitToFirst(){return this},
once:async()=>{if(db.deny)throw Error('Permission denied');return {forEach:f=>Object.keys(db).filter(k=>k.startsWith('events/')).sort().filter(k=>k>='events/'+start).slice(0,11).forEach(k=>f({key:k.slice(7),val:()=>db[k]}))}},
get:async()=>({val:()=>db[path]}),transaction:async fn=>{const x=fn(db[path]);if(x===undefined)return {committed:false};db[path]=x;return {committed:true}}}}
for(let n=101;n<=123;n++)db['events/'+n]={...race,eventName:'Trial '+n}
const ctx={window:null,document:{getElementById:id=>nodes[id]??=node(),createElement:node},setInterval(){},URL,auth:null,
BS28_SCORING:{formatLabel:String},navigator:{onLine:true},app:{database:()=>db},online:true,connectedToServer:true,dbRef:ref('events/101'),
localStorage:{getItem:k=>mem[k],setItem:(k,v)=>mem[k]=v},controlSessionOwner:true,activeEventId:()=>'101',loadedLocalEventId:()=>'101',
activeRunKey:'active',pendingRunKey:'waiting',key:'cache',eventStorageKey:'selected',dataEventKey:'stored',running:null,pendingRun:null,savingResult:false,flushing:false,controlRunPendingSave:false,pending:[],connectingMain:false,
download:n=>saved.push(n),confirm:()=>true,prompt:()=>'',normalizeData:x=>x,clone:structuredClone,stableStringify:JSON.stringify,controlSessionId:'test',safetySnapshot(){},detachMain(){},rememberMain(){},location:{href:'https://example.org/',replace(x){this.target=x}}}
ctx.window=ctx;db.ref=ref;vm.runInNewContext(script.replace(/\}\)\(\);\s*$/, 'globalThis.test={refresh,remember,open,erase};})();'),ctx)
;(async()=>{
const t=ctx.test;await assert.rejects(t.refresh,/Sign in/);ctx.auth={currentUser:{uid}}
await t.refresh();assert.equal(nodes.eventCards.children.length,23)
nodes.findEvent.value='trial 115';nodes.findEvent.oninput();assert.equal(nodes.eventCards.children.length,1)
nodes.findEvent.value='';t.remember('102',true);await t.refresh();assert.equal(nodes.eventCards.children.length,22)
nodes.eventArchive.onclick();assert.equal(nodes.eventCards.children.length,1);nodes.eventArchive.onclick()
ctx.running={};await assert.rejects(()=>t.open('102'),/timers/);ctx.running=null
ctx.pending.push(1);await assert.rejects(()=>t.open('102'),/timers/);ctx.pending=[]
for(const [k,v] of Object.entries({'stageLocks/101':{SS1:{}},'raceDesk/101':{registry:{SS2:{}}},'controlSessions/102':{runActive:true},'marshalSyncStatus/101':{p:{pending:1}}})){
 db[k]=v;await assert.rejects(()=>t.open('102'),/unresolved/);delete db[k]}
db['events/102'].planCPrimary47={active:true};await assert.rejects(()=>t.open('102'),/Plan C/);delete db['events/102'].planCPrimary47
await assert.rejects(()=>t.erase('101'));await t.erase('102');assert(db['events/102']);assert.equal(saved.length,1)
ctx.prompt=()=>'102';await t.erase('102');assert.equal(db['events/102'],null)
db.deny=true;await t.refresh();assert.equal(nodes.eventCards.children.length,1)
await t.open('103');assert.equal(mem.selected,'103');assert(ctx.location.target.endsWith('?event=103'))
ctx.auth={currentUser:{uid:'wrong-user',email:'other@example.com'}};
await nodes.eventBrowse.onclick();
assert.match(nodes.eventNotice.textContent,/not authorised to list My Events/);
ctx.auth={currentUser:{uid}};db.deny=false;
await nodes.eventBrowse.onclick();
assert.match(nodes.eventNotice.textContent,/My Events · Firebase/);
console.log('PASS Event Manager click feedback, organiser identity and authenticated refresh');
console.log('PASS event search, pagination, archive, typed delete, backup, offline guards and switching')
})().catch(e=>{console.error(e);process.exitCode=1})
