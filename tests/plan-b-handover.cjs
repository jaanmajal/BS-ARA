'use strict';
const assert=require('node:assert/strict');
global.BS28=require('../bs28-core.js');
require('../mobile/marshal-replay.js');
require('../mobile/plan-b-handover.js');
const H=BSARA_HANDOVER,now=123456;
const group={members:{a:true,b:true},status:'READY',currentStage:'SS1',visitIndex:0,firstStartByStage:{SS1:{driverId:'a'}}};
const draw={order:['a','b'],drawId:'A:SS1:0',createdAt:12};
const p={enabled:true,phase:'RACING',groups:{A:group},stageOwners:{SS1:'A'},orders:{A:{SS1:draw}},
 stages:{SS1:{included:true,open:true},SS2:{open:false},SS3:{cancelled:true}}};
const ticket={id:'test-replace-1111',stage:'SS1',assignment:H.signature(p,'SS1'),sessionId:'s2',epoch:'R1',previousId:'',at:now};
const s={event:{groupRotationV28:p,raceResetId:'R1',drivers:{a:{num:1},b:{num:2}},results:{a:{0:{ms:35}}}},
 controlSessions:{activeSessionId:'main'},raceModes:{mode:'B'},marshalAccessControl:{enabled:true,token:'example'},
 marshalSessions:{u2:{enabled:true,token:'example',marshalSessionId:'s2',planBHandover:ticket}}};
const validate=x=>H.validate(x,'u2',ticket,now,'main');
assert.equal(validate(s).prior,null);
for(const [key,change] of Object.entries({
 running:x=>x.stageLocks={SS1:{authUid:'other'}},other:x=>x.stageLocks={SS2:{authUid:'u2'}},
 occupied:x=>x.marshalSessions.u1={activeLock:{stageName:'SS1'}},
 revocation:x=>x.marshalSessions.u2.enabled=false,token:x=>x.marshalAccessControl.token='rotated',
 wrongsession:x=>x.marshalSessions.u2.marshalSessionId='s3',stale:x=>x.event.raceResetId='R2',
 finished:x=>x.event.results.b={0:{ms:40}},roster:x=>delete x.event.drivers.b,
 reordered:x=>x.event.groupRotationV28.orders.A.SS1.order.reverse(),
 closed:x=>x.event.groupRotationV28.stages.SS1.open=false,
 moved:x=>x.event.groupRotationV28.groups.A.visitIndex++,reservation:x=>x.marshalStageReservations={SS1:{}},
 freeze:x=>x.event.planCFreeze484=true,planC:x=>x.event.planCPrimary47={active:true},planA:x=>x.raceModes.mode='A',
 conflict:x=>x.marshalSyncStatus={u2:{conflicts:1}},pending:x=>x.marshalRecoveryInbox={u1:{issue:{stageIndex:0,status:'pending'}}},
 owner:x=>x.controlSessions.activeSessionId='other',newer:x=>x.rotationRequests={A:{requestId:'other'}}
})){
 const bad=structuredClone(s);change(bad);assert.throws(()=>validate(bad),key);
}
assert.throws(()=>H.validate(s,'u2',ticket,now+300001,'main'));
const request={groupId:'A',destination:'SS1',eventId:'E',requestId:'unique',authUid:'u2',sessionId:'s2',status:'accepted',epoch:'R1',visitIndex:0,decidedAt:now};
const next=H.addReceipt(p,ticket,request);
assert.deepEqual(next.groups,p.groups);assert.deepEqual(next.stageOwners,p.stageOwners);
assert.deepEqual(next.orders.A.SS1,{...draw,drivers:{a:true,b:true}});
assert.ok(!draw.drivers);
assert.equal(H.addReceipt(next,ticket,request),undefined);
assert.equal(BSARA_REPLAY.sharedVisit(next,'E',0,request,'u1','s1','R1'),null);
assert.ok(BSARA_REPLAY.sharedVisit(next,'E',0,request,'u2','s2','R1'));
console.log('PASS legacy draw handover, current owner, stale session, locks, pending results, epoch, order, one-use receipt and Plan A/C exclusion');

// Exercise compare-and-swap boundaries, including a lock created concurrently.
async function simulate({race=false,changed=false}={}){
 const state=structuredClone(s);
 state.rotationRequests={A:{authUid:'old',sessionId:'s1',requestId:'old',status:'accepted',destination:'SS1'}};
 const t=state.marshalSessions.u2.planBHandover;
 t.previousId='old';t.at=Date.now();
 const before=structuredClone(state.rotationRequests.A);
 const db={ref:path=>({once:async()=>({val:()=>0}),get:async()=>({val:()=>structuredClone(path==='.info/serverTimeOffset'?0:
  path==='events/E'?state.event:state[path.split('/')[0]]??null)}),child:key=>key})};
 global.BSARA_MARSHAL_RESERVATIONS={transact:async(key,update)=>{
  const target=key==='A'?state.rotationRequests:state.event;
  const value=update(structuredClone(target[key]));
  if(value===undefined)return {committed:false};
  target[key]=value;
  if(key==='A'&&value.authUid==='u2'){
   if(race)state.stageLocks={SS1:{authUid:'old'}};
   if(changed)state.event.groupRotationV28.orders.A.SS1.order.reverse();
  }
  return {committed:true};
 }};
 const result=H.approve({db,eid:'E',uid:'u2',ticket:t,controlId:'main',valid:()=>true});
 if(race||changed){
  await assert.rejects(result);
  assert.deepEqual(state.rotationRequests.A,before);
  assert.equal(state.event.groupRotationV28.processedRequests,undefined);
 }else{
  const approved=await result;
  assert.ok(BSARA_REPLAY.sharedVisit(state.event.groupRotationV28,'E',0,approved,'u2','s2','R1'));
  assert.deepEqual(state.event.results,s.event.results);
  assert.equal(state.rotationRequests.A.authUid,'u2');
  await assert.rejects(H.approve({db,eid:'E',uid:'u2',ticket:t,controlId:'main',valid:()=>true}));
 }
}
(async()=>{
 await simulate();await simulate({race:true});await simulate({changed:true});
 console.log('PASS handover approval and rollback on racing START or draw change');
})().catch(err=>{console.error(err);process.exitCode=1});
