'use strict';
// Use the actual timer handlers and replay code. No Firebase connection or real events.
// Evaluate write predicates against synthetic snapshots, as in plan-b-pin.test.cjs.
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('marshal.html','utf8');
const part=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert(i>=0&&j>i,a);return html.slice(i,j)+'\n'};
const src=part('function queuedOwner','async function ensureMarshalStageReservation')+
 part('async function acquireFirebaseStageLock','// A pre-v20')+
 part('async function acquireStageLock','async function releaseStageLockAfterConfirmedSave')+
 part('async function restartFaultedAttempt','function applySorrcaPointOutIfNeeded')+
 part('function marshalStartState','function bs28RenderMarshal')+
 part('let bs28FirstStartError=', 'async function bs28SelectSS')+
 part("$('start').onclick=async", "$('resumeRun').onclick=")+
 part('function planBReady()', 'let faultReleaseBusy=')+
 part('function bs28ReadSharedVisit','const bs28CurrentStage=')+
 part('async function commitPendingRun()', 'function formatManualDuration')+
 part('async function reconcileRuns(', "window.addEventListener('load',()=>{if(!marshalLinkMode)return;")+
 part('function stableStringify','// Discard old-race work')+
 part('function queueDurable','let checkedVisit=')+
 part('function normalizePenaltyList','function normalizePenaltyPathValue');
const core=require('../bs28-core.js'),rules=require('../firebase_rules_v30.json').rules;
const uid='phone',now=Date.now();
function snap(s,path=[]){
 const v=path.reduce((x,k)=>x?.[k],s)??null;
 return {child:k=>snap(s,[...path,k]),parent:()=>snap(s,path.slice(0,-1)),val:()=>v,
  exists:()=>v!==null,isString:()=>typeof v==='string',isNumber:()=>typeof v==='number',
  hasChildren:keys=>keys.every(k=>v?.[k]!=null)};
}
function allow(before,after,path,key='.write',actor=uid){
 const keys=path.split('/'),ctx={auth:{uid:actor,token:{firebase:{sign_in_provider:'anonymous'}}},now,
  root:snap(before),data:snap(before,keys),newData:snap(after,keys)};
 let r=rules;
 for(const k of keys){
  if(r[k])r=r[k];else{const wild=Object.keys(r).find(x=>x.startsWith('$'));ctx[wild]=k;r=r[wild]}
 }
 return vm.runInNewContext('String.prototype.matches=function(re){return re.test(this)};('+r[key]+')',ctx);
}
function apply(s,patch){
 const next=structuredClone(s);
 for(const [path,value] of Object.entries(patch)){
  const keys=path.split('/'),end=keys.pop(),o=keys.reduce((a,k)=>a[k]??={},next);
  if(value===null)delete o[end];else o[end]=value;
 }
 return next;
}
async function test(firstOffline,mode='B',change='',si=1){
 const eid='TEST12',ss='SS'+(si+1),ids=[si===2?'d101':'d105','d108','d111'],nodes={},memory=new Map(),rows=[],messages=[],writes=[];
 const $=id=>nodes[id]??={setAttribute(){},dataset:{},textContent:''},noop=()=>{};
 const plan={enabled:true,phase:'RACING',assignmentMode:'manual',stageOwners:{[ss]:'G'},
  groups:{G:{members:ids,currentStage:ss,visitIndex:1,status:'READY'}},stages:{[ss]:{included:true,open:true}},
  processedRequests:{req:{status:'accepted',groupId:'G',stage:ss}},
  orders:{G:{[ss]:{drawId:'draw',order:ids,drivers:Object.fromEntries(ids.map(id=>[id,true]))}}}};
 const data={drivers:Object.fromEntries(ids.map(d=>[d,{num:d.slice(1),name:d}])),raceResetId:'epoch',
  cutoffs:[300000,300000,300000],gateTotals:[1,1,1],penalties:{},results:{},scoringFormat:'pure_time_attack',groupRotationV28:plan};
 const gate={enabled:true,token:'training',marshalSessionId:'s'};
 const req={requestId:'req',authUid:uid,sessionId:'s',groupId:'G',destination:ss,visitIndex:1,status:'accepted',epoch:'epoch'};
 const reset=firstOffline?{[ss]:{id:'prior-reset'}}:{};
 let root={events:{TEST12:structuredClone(data)},stageLocks:{TEST12:{}},marshalSessions:{TEST12:{phone:gate}},
  marshalAccessControl:{TEST12:{enabled:true,token:'training'}},raceModes:{TEST12:{mode}},rotationRequests:{TEST12:{G:req}},
  ssResets:{TEST12:reset}};
 let fail='',driver=ids[0],denied=0;
 // A previous stage may still have an unsynced run belonging to an older phone session.
 const old={eventId:eid,id:'old',runId:'old',stageIndex:1,driverId:'d105',authUid:uid,sessionId:'previous',status:'pending',
  schema:3,result:{runId:'old'},penalties:[]};
 const all=()=>si===2?[old,...rows]:rows;
 const refresh=()=>{c.bs28Locks=structuredClone(root.stageLocks.TEST12);c.startSession=structuredClone(root.marshalSessions.TEST12.phone)};
 const get=k=>snap(root,k.split('/'));
 function ref(path){return {key:path.split('/').at(-1),get:async()=>get(path),once:async()=>get(path),on:noop,off:noop,
  child:p=>ref(path+'/'+p),transaction:async cb=>{
   assert(c.connectedToServer);
   const v=cb(structuredClone(get(path).val()));
   if(v===undefined)return {committed:false,snapshot:get(path)};
   if(fail&&path.includes(fail)){denied++;throw Error('permission_denied')}
   const next=apply(root,{[path]:structuredClone(v)});
   assert(allow(root,next,path),path+' write');
   if(path.includes('/activeLock'))assert(allow(root,next,'marshalSessions/TEST12/phone','.validate'),path+' session');
   if(v!=null&&(!path.includes('/activeLock')&&!path.includes('/penalties/')))assert(allow(root,next,path,'.validate'),path+' validation');
   writes.push([path,v]);root=next;refresh();return {committed:true,snapshot:get(path)};
  }}}
 const RaceOps={modeB:()=>mode==='B',modeLoaded:()=>true,paused:()=>false,blocked:()=>false,pilot:()=>false};
 const c=vm.createContext({$,data,bs28Core:core,BS28:core,bs28Plan:()=>data.groupRotationV28,bs28IsActive:()=>true,
  bs28IsFirebaseLive:()=>c.connectedToServer,bs28LiveLocksReady:true,bs28LivePlanReady:true,bs28LivePlanEvent:eid,
  bs28LockEventId:eid,bs28ResultsEvent:eid,bs28LiveResultsReady:true,bs28RequestEventId:eid,bs28RequestLoaded:true,
  bs28Requests:{G:structuredClone(req)},resetFeed:{},resetSeen:{...reset,ready:true},selectAfterReset:false,pinClaimBusy:false,
  stage:si,activeEventId:()=>eid,selected:()=>driver,startOutboxEvent:eid,startPendingRows:[],checkedAudit:null,checkedVisit:null,
  bs28Starting:false,bs28Submitting:false,bs28Switching:false,replaying:'',flushing:false,connecting:false,disconnecting:false,
  running:null,pendingRun:null,localStageLock:null,tick:null,releasing:false,faultReleaseBusy:false,savingResult:false,
  online:true,connectedToServer:true,navigator:{onLine:true},marshalSessionId:'s',marshalName:'ADMIN',marshalLinkMode:true,
  marshalAccessRevoked:false,marshalSessionVerified:true,marshalLinkToken:'training',expiredMarshal:()=>false,auth:{currentUser:{uid}},
  app:{database:()=>({ref})},marshalGateRef:ref('marshalSessions/TEST12/phone'),dbRef:ref('events/TEST12'),RaceOps,
  BS28_MARSHAL_READY:true,BSARA_MARSHAL_RESERVATIONS_ENABLED:false,ensureMarshalNameForAction:()=>true,
  result:(id,i)=>data.results[id]?.[i]||null,marshalStageSaved:id=>!!data.results[id],drawOrderState:()=>({exists:true,current:true,locked:true,order:ids}),
  localStorage:{getItem:k=>memory.get(k)??null,removeItem:k=>memory.delete(k),setItem:(k,v)=>memory.set(k,v)},
  selectedDriverKey:'sel',lastClockKey:'last',stageLockLocalKey:()=>eid,activeRunKey:'run',pendingRunKey:'pending',runEventId:()=>eid,
  alert:m=>messages.push(m),confirm:()=>true,usesSorrca2024Preset:()=>false,applySingleGateDnf:x=>x,
  syncManualOverrideInputs:noop,fmt:String,setMsg:m=>c.msg=m,persist:noop,render:noop,setInterval:noop,setTimeout:noop,
  clearInterval:noop,updateClock:noop,acquireWake:noop,releaseWake:noop,recordHistory:noop,clone:structuredClone,soundActionCue:noop,
  sameEvent:()=>true,pending:[],queueEventId:r=>r.eventId,enqueue:(path,value)=>c.pending.push({eventId:eid,path,value}),
  removePendingIfMatches:path=>{c.pending=c.pending.filter(r=>r.path!==path)},flushPending:noop,
  sameValue:(a,b)=>c.stableStringify(a)===c.stableStringify(b),applySorrcaPointOutIfNeeded:noop,appliedPenalties:id=>data.penalties[id]?.[si]||[],
  showSaveResultFeedback:noop,notifyNextDriver:noop,updateSafetyStatus:noop,outboxStatus:async()=>{c.startPendingRows=all().filter(r=>r.status!=='synced')},
  BSARA_OFFLINE_STORE:{sharedVisits:true,listAll:async()=>all(),listReservations:async()=>[],putPending:async r=>rows.push({...structuredClone(r),id:r.runId,status:'pending',schema:3}),
   markAcknowledged:async(id,receipt)=>Object.assign(rows.find(r=>r.id===id),{status:'synced',receipt}),
   markConflict:async(id,reason)=>Object.assign(rows.find(r=>r.id===id),{status:'conflict',reason})},console});
 c.window=c;refresh();
 for(const f of ['bs28-scoring','bs28-sync','mobile/marshal-replay','mobile/marshal-reservations'])vm.runInContext(fs.readFileSync(f+'.js','utf8'),c);
 vm.runInContext(src,c);
 const state=()=>c.marshalStartState(driver,si),tap=id=>$(id).onclick();
 const link=on=>c.navigator.onLine=c.connectedToServer=on;
 const sync=()=>c.reconcileRuns(eid,c.dbRef);
 await c.outboxStatus();
 if(mode==='A'){link(false);assert.equal(state().state,'waiting');console.log('PASS Plan A offline gate');return}
 for(const [i,d] of ids.entries()){
  driver=d;
  if(firstOffline||i)link(false);
  if(i===1){
   for(const [obj,k,value] of [[c.bs28Requests.G,'sessionId','other'],[c.bs28Locks,ss,{authUid:'other'}],[c.resetSeen,ss,{id:'after'}],
    [c,'marshalAccessRevoked',true],[RaceOps,'paused',()=>true],[RaceOps,'blocked',()=>true],[c,'resetFeed',null],
    [data.groupRotationV28.stages[ss],'open',false],[data.groupRotationV28.orders.G[ss],'drawId','other']]){
    const prior=obj[k];obj[k]=value;assert.equal(state().state,'waiting',k);obj[k]=prior;
   }
  }
  if(state().state!=="ready")console.log(i,Array.from(memory.keys()),c.localStageLock,c.msg)
  assert.equal(state().state,'ready',state().label);
  await tap('start');assert.equal(c.running?.id,d,messages.join()||c.msg);
  if(i===1)data.penalties[d]={[si]:[{ruleId:'tap',count:1,points:15,name:'Touch'}]};
  link(false);c.running.startAt-=4020;tap('stop');tap('confirmStop');await c.commitPendingRun();await c.outboxStatus();
  assert.equal(rows.length,i+1,JSON.stringify(messages));assert.equal(state().state,'waiting');
 }
 assert.equal(Object.keys(root.events.TEST12.results).length,0);
 assert.equal(rows[0].sharedRequestId,firstOffline?'req':undefined);
 assert(rows.every(r=>r.status==='pending'&&!r.reservationId));
 link(true);
 if(change){
  if(change==='reset')root.ssResets.TEST12[ss]={id:'after'};
  if(change==='handover')root.rotationRequests.TEST12.G.sessionId='other';
  if(change==='busy')root.stageLocks.TEST12[ss]={status:'running',authUid:'other',runId:'busy'};
  await sync();assert(rows.every(r=>r.status!=='synced'));assert.equal(writes.length,0);
  console.log('PASS preserved local runs after '+change);return;
 }
 fail=firstOffline?'stageLocks/':'results/'+ids[0];await sync();
 assert.equal(denied,1,c.msg);assert(rows.every(r=>r.status==='pending'));assert.deepEqual(messages,[]);
 fail='';await sync();assert(rows.every(r=>r.receipt?.verified&&r.status==='synced'),c.msg||JSON.stringify(rows));
 assert.equal(old.status,'pending');
 const count=writes.length;await sync();assert.equal(writes.length,count);
 assert.equal(writes.filter(([p,v])=>p.startsWith('stageLocks/')&&v).length,3);
 assert.equal(root.events.TEST12.groupRotationV28.groups.G.firstStartByStage[ss].driverId,ids[0]);
 assert.deepEqual(root.events.TEST12.penalties.d108[si],rows[1].penalties);
 assert(!root.stageLocks.TEST12[ss]&&!root.marshalSessions.TEST12.phone.activeLock);
 for(const r of rows)assert.deepEqual(root.events.TEST12.results[r.driverId][si],r.result);
 console.log('PASS '+ss+' three drivers, penalty, denial, retry, verified receipts, locks, first offline =',firstOffline);
}
(async()=>{await test(true,'A');await test(true,'B','',2);await test(false,'B','',2);await test(false);await test(true);for(const x of ['reset','handover','busy'])await test(true,'B',x)})().catch(e=>{console.error(e);process.exitCode=1});
