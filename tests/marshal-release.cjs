'use strict';
// Run the real START/STOP/release handlers against isolated stage and session records.
const vm=require('node:vm'),assert=require('node:assert/strict');
const html=require('node:fs').readFileSync('marshal.html','utf8');
const part=(a,b)=>{
 const i=html.indexOf(a),j=html.indexOf(b,i+1);
 assert(i>=0&&j>i,a);return html.slice(i,j)+'\n';
};
const src=part('async function acquireFirebaseStageLock','// A pre-v20')+
 part('async function acquireStageLock','async function releaseStageLockAfterConfirmedSave')+
 part('async function restartFaultedAttempt','function applySorrcaPointOutIfNeeded')+
 part('function marshalStartState','function bs28RenderMarshal')+
 part('let bs28FirstStartError=', 'async function bs28SelectSS')+
 part("$('start').onclick=async", "$('resumeRun').onclick=");
require('../bs28-scoring.js');
const core=require('../bs28-core.js'),nodes={},messages=[],prompts=[];
const $=id=>nodes[id]??={dataset:{},textContent:''},noop=()=>{};
const eid='TEST12',ss='SS1',ids=['d105','d106'];
const plan={enabled:true,phase:'RACING',stageOwners:{SS1:'G1'},groups:{G1:{members:ids,currentStage:ss,status:'READY'}},
 stages:{SS1:{included:true,open:true}},orders:{G1:{SS1:{drawId:'d',order:ids}}}};
const data={drivers:{d105:{num:'105'},d106:{num:'106'}},cutoffs:[300000],penalties:{},results:{},scoringFormat:'pure_time_attack',groupRotationV28:plan};
const locks={},gate={enabled:true,marshalSessionId:'s',token:'demo'},root={events:{TEST12:data},stageLocks:{TEST12:locks},marshalAccessControl:{TEST12:{enabled:true}},gate};
const read=k=>k.split('/').reduce((o,i)=>o?.[i],root)??null;
const snapshot=k=>({val:()=>structuredClone(read(k)),exists:()=>read(k)!=null});
function ref(path){return {get:async()=>snapshot(path),once:async()=>snapshot(path),child:p=>ref(path+'/'+p),transaction:async cb=>{
 const v=cb(structuredClone(read(path)));
 if(v===undefined)return {committed:false,snapshot:snapshot(path)};
 const keys=path.split('/'),key=keys.pop(),parent=keys.reduce((o,i)=>o[i]??={},root);
 if(v===null)delete parent[key];else parent[key]=structuredClone(v);
 return {committed:true,snapshot:snapshot(path)};
}}}
let driver='d105',agree=true;
const c=vm.createContext({$,data,bs28Core:core,bs28Plan:()=>plan,bs28IsActive:()=>true,bs28IsFirebaseLive:()=>true,
 bs28LiveLocksReady:true,bs28LivePlanReady:true,bs28LivePlanEvent:eid,bs28LockEventId:eid,bs28ResultsEvent:eid,
 bs28Locks:locks,stage:0,activeEventId:()=>eid,selected:()=>driver,startOutboxEvent:eid,startPendingRows:[],
 pinClaimBusy:false,selectAfterReset:false,resetSeen:{},bs28Requests:{},bs28Starting:false,bs28Submitting:false,bs28Switching:false,replaying:false,flushing:false,connecting:false,disconnecting:false,
 running:null,pendingRun:null,localStageLock:null,tick:null,releasing:false,faultReleaseBusy:false,savingResult:false,
 online:true,connectedToServer:true,navigator:{onLine:true},marshalSessionId:'s',marshalName:'Marshal',marshalLinkMode:true,
 marshalAccessRevoked:false,marshalSessionVerified:true,marshalLinkToken:"demo",startSession:gate,expiredMarshal:()=>false,auth:{currentUser:{uid:'phone'}},
 app:{database:()=>({ref})},marshalGateRef:ref('gate'),dbRef:ref('events/TEST12'),
 window:{BS28_MARSHAL_READY:true},BS28_SCORING:globalThis.BS28_SCORING,ensureMarshalNameForAction:()=>true,
 result:(id,i)=>data.results[id]?.[i],marshalStageSaved:id=>!!data.results[id],localVisit:async()=>null,
 BSARA_OFFLINE_STORE:{listAll:async()=>[]},drawOrderState:()=>({exists:true,current:true,locked:true,order:ids}),
 localStorage:{setItem:noop,removeItem:noop},selectedDriverKey:'sel',lastClockKey:'last',stageLockLocalKey:()=>eid,
 activeRunKey:'run',pendingRunKey:'pending',runEventId:()=>eid,alert:m=>messages.push(m),confirm:m=>{prompts.push(m);return agree},
 usesSorrca2024Preset:()=>false,applySingleGateDnf:noop,syncManualOverrideInputs:noop,fmt:String,setMsg:noop,persist:noop,
 render:noop,setInterval:noop,setTimeout:noop,clearInterval:noop,updateClock:noop,acquireWake:noop,releaseWake:noop,
 recordHistory:noop,clone:structuredClone,soundActionCue:noop,console});
vm.runInContext(src,c);
const tap=id=>$(id).onclick(),state=()=>{c.updateMarshalStart();return $('start').dataset.gate};
(async()=>{
 assert.equal(state(),'ready');
 locks.SS1={runId:'busy',driverId:'d106'};assert.equal(state(),'locked');delete locks.SS1;
 locks.SS2={driverId:driver,status:'running'};assert.equal(state(),'waiting');delete locks.SS2;
 gate.activeLock={marshalSessionId:'different'};assert.equal(state(),'waiting');delete gate.activeLock;
 c.connectedToServer=false;assert.equal(state(),'waiting');c.connectedToServer=true;
 c.startPendingRows=[{stageIndex:0,driverId:driver}];assert.equal(state(),'waiting');c.startPendingRows=[];
 plan.stages.SS1.open=false;assert.equal(state(),'waiting');plan.stages.SS1.open=true;
 await tap('start');assert.ok(c.running,messages.join());tap('stop');
 assert.ok(c.running&&c.pendingRun&&!c.pendingRun.confirmed);
 const first=structuredClone(plan.groups.G1.firstStartByStage);
 data.penalties.d105=[[{count:1}]];
 agree=false;await tap('faultReleaseButton');assert.equal(prompts.length,1);
 assert.ok(locks.SS1&&gate.activeLock&&c.pendingRun);
 agree=true;
 c.connectedToServer=false;await tap('faultReleaseButton');assert.match(messages.pop(),/Reconnect/);c.connectedToServer=true;
 const expiry=c.pendingRun.restartExpiresAt;
 c.pendingRun.restartExpiresAt=1;await tap('faultReleaseButton');assert.match(messages.pop(),/60-second/);
 c.pendingRun.restartExpiresAt=expiry;
 const actual=locks.SS1.runId;
 locks.SS1.runId='other';await tap('faultReleaseButton');
 assert.match(messages.pop(),/no longer matches/);assert.equal(locks.SS1.runId,'other');locks.SS1.runId=actual;
 await Promise.all([tap('faultReleaseButton'),tap('faultReleaseButton')]);
 assert.equal(prompts.length,3);assert.ok(!locks.SS1&&!gate.activeLock&&!c.pendingRun&&!c.running&&!c.localStageLock,messages.join());
 assert.equal(data.penalties.d105[0],undefined);assert.deepEqual(data.results,{});
 driver='d106';assert.equal(state(),'ready');await tap('start');
 assert.equal(c.running?.id,driver,messages.join());assert.equal(locks.SS1.driverId,driver);
 assert.deepEqual(plan.groups.G1.firstStartByStage,first);
 tap('stop');await tap('faultRestartButton');assert.equal(state(),'reserved');
 await tap('start');tap('stop');tap('confirmStop');await tap('faultReleaseButton');
 assert.ok(!locks.SS1&&!gate.activeLock&&!c.pendingRun&&!c.running,messages.join());
 assert.deepEqual(messages,[]);
 console.log('PASS Marshal READY, lock conflicts, cancel, double tap, change driver, reset and confirmed release');

 // Plan B uses an approved offline assignment and never needs a Firebase run lock.
 const memory=new Map(),rows=[];
 let audit=null,seq=0,failAudit=false;
 c.window.RaceOps=c.RaceOps={modeB:()=>true,blocked:()=>false,pilot:()=>false};
 c.window.BSARA_MARSHAL_RESERVATIONS_ENABLED=true;
 c.navigator.onLine=c.connectedToServer=c.online=false;
 c.app=c.dbRef=c.marshalGateRef=null;
 c.crypto={randomUUID:()=>String(++seq)};
 c.localStorage={getItem:k=>memory.get(k)??null,removeItem:k=>memory.delete(k),setItem:(k,v)=>memory.set(k,v)};
 c.pending=[];c.history=[];
 c.BS28=core;
 for(const file of ['marshal-replay','marshal-reservations'])
  vm.runInContext(require('node:fs').readFileSync('mobile/'+file+'.js','utf8'),c);
 vm.runInContext(part('async function localVisit(', 'async function ensureMarshalStageReservation')+
  part('function planBReady()', 'let faultReleaseBusy=')+
  part('async function recoverOldFalseStart(', 'async function acquireStageLock('),c);
 driver='d105';plan.groups.G1.firstStartByStage={SS1:driver};
 data.groupRotationV28=plan;c.bs28Plan=()=>data.groupRotationV28;
 const v={reservationId:'v',eventId:eid,stageIndex:0,authUid:'phone',sessionId:'s',status:'active',
  drivers:{d105:true,d106:true},...c.BSARA_REPLAY.assignment(data,0)};
 c.checkedVisit=v;c.verifyingVisit=false;c.checkedAudit=null;
 c.BSARA_OFFLINE_STORE=c.window.BSARA_OFFLINE_STORE={
  listReservations:async()=>[v],getReservation:async()=>v,listAll:async()=>rows,getMeta:async()=>audit,
  setMeta:async(k,val)=>{if(failAudit)throw Error('storage unavailable');audit=val}
 };
 assert.equal(state(),'ready');assert.equal($('start').textContent,'START · READY');
 v.status='closed';assert.equal(state(),'waiting');v.status='active';
 v.drawId='old';assert.equal(state(),'waiting');v.drawId='d';
 c.checkedAudit={status:'conflict'};assert.equal(state(),'waiting');c.checkedAudit=null;
 memory.set(eid,'{}');assert.equal(state(),'waiting');memory.delete(eid);
 await tap('start');assert.equal(c.running?.id,driver,messages.join());tap('stop');
 const local=memory.get(eid);assert.ok(c.localStageLock.offline);
 data.penalties.d105=[[{count:1}]];
 agree=false;await tap('faultReleaseButton');assert.ok(c.pendingRun);agree=true;
 memory.set(eid,JSON.stringify({...c.localStageLock,runId:'other'}));await tap('faultReleaseButton');
 assert.match(messages.pop(),/No attempt was discarded/);assert.ok(c.pendingRun);memory.set(eid,local);
 rows.push({stageIndex:0,driverId:driver});await tap('faultReleaseButton');
 assert.match(messages.pop(),/No attempt was discarded/);assert.ok(c.pendingRun);rows.pop();
 await tap('faultReleaseButton');assert.ok(!c.running&&!c.pendingRun&&!c.localStageLock&&!memory.has(eid),messages.join());
 assert.equal(data.penalties.d105[0],undefined);assert.equal(v.status,'active');
 driver='d106';assert.equal(state(),'ready');await tap('start');
 assert.equal(c.running?.id,driver,messages.join());assert.equal(audit,null);
 assert.equal(plan.groups.G1.firstStartByStage.SS1,'d105');
 tap('stop');await tap('faultRestartButton');assert.equal(state(),'reserved');
 await tap('start');tap('stop');tap('confirmStop');await tap('faultReleaseButton');
 assert.ok(!c.localStageLock&&!c.pendingRun,messages.join());
 const old={...JSON.parse(local),driverId:driver};c.localStageLock=old;memory.set(eid,JSON.stringify(old));
 assert.equal(state(),'recover');await tap('start');assert.match(messages.pop(),/saved lock/);
 assert.ok(!c.running&&memory.has(eid));memory.delete(eid);c.localStageLock=null;
 // Fail between acquiring the local lock and recording the first start. Retry safely.
 plan.groups.G1={members:ids,currentStage:ss,status:'READY'};failAudit=true;
 assert.equal(state(),'ready');await tap('start');assert.match(messages.pop(),/storage unavailable/);
 assert.ok(!memory.has(eid)&&!c.localStageLock&&!c.running);failAudit=false;
 await tap('start');assert.equal(audit?.driverId,driver,messages.join());tap('stop');await tap('faultReleaseButton');
 driver='d105';assert.equal(state(),'ready');await tap('start');assert.equal(c.running?.id,driver,messages.join());
 assert.equal(audit.driverId,'d106');assert.equal(v.status,'active');
 assert.deepEqual(messages,[]);
 console.log('PASS Plan B offline READY, verified draw, legacy starter, release, conflicts, retries and retained assignment');
})().catch(e=>{console.error(e);process.exitCode=1});
