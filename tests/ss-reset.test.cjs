'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
global.BS28=require('../bs28-core.js');
require('../mobile/marshal-replay.js');
require('../mobile/plan-b-handover.js');
require('../mobile/ss-reset.js');
const rules=require('../firebase_rules_v30.json').rules;
const id='TEST',uid='main',session='control';
function fixture(mode){
 const draw={order:['x','y','z'],drawId:'draw',createdAt:5};
 const p={enabled:true,phase:'RACING',groups:{g:{currentStage:'SS1',members:draw.order,visitIndex:3,status:'READY',completedStages:{SS2:true}}},
  stageOwners:{SS1:'g'},stages:{SS1:{open:true,included:true}},orders:{g:{SS1:draw}},processedRequests:{old:{status:'accepted',groupId:'g',stage:'SS1'}}};
 const registry={SS1:{reservationId:'v'},SS2:{reservationId:'v2'},_drivers:{x:'SS1',q:'SS2'},_users:{a:'SS1',b:'SS2'}};
 return {events:{cutoffs:[60000,60000],groupRotationV28:p,drivers:{x:{},y:{},z:{}},results:{x:[{status:'finish',ms:1000}],y:[{status:'dnf'}]},penalties:{x:[[{points:3}]]}},
  stageLocks:{SS1:{runId:'first',authUid:'a'},SS2:{runId:'second',authUid:'b'}},
  marshalSessions:{a:{activeLock:{stageName:'SS1',runId:'first'},enabled:true},b:{activeLock:{stageName:'SS2',runId:'second'},enabled:true}},
  rotationRequests:{g:{destination:'SS1',requestId:'old',status:'accepted'},h:{destination:'SS2',requestId:'other',status:'pending'}},
  marshalAccessControl:{enabled:true,token:'old'},raceModes:{mode,version:2},controlSessions:{activeSessionId:session},
  marshalRecoveryInbox:{a:{t:{status:'pending'}}},marshalSyncStatus:{a:{pending:1}},
  marshalStageReservations:registry,raceDesk:{registry:structuredClone(registry)},ssResets:{}};
}
function database(s){
 const get=path=>path.split('/').filter(x=>x&&x!==id).reduce((v,k)=>v?.[k],s);
 function put(path,value){
  const keys=path.split('/').filter(x=>x!==id),last=keys.pop();
  const node=keys.reduce((v,k)=>v[k]??={},s);
  if(value===null)delete node[last];else node[last]=structuredClone(value);
 }
 return {ref:(path='')=>({get:async()=>({val:()=>structuredClone(get(path)??null)}),set:async v=>put(path,v),
  update:async patch=>{
   for(const k of Object.keys(patch))assert.ok(!k.startsWith('events/')&&!k.startsWith('marshalRecoveryInbox/'));
   for(const [k,v] of Object.entries(patch))put(k,v);
  }})};
}
function run(s,opts={},confirm=()=>true){
 global.confirm=confirm;
 return SSReset.reset({db:database(s),valid:()=>true,uid,session,id,...opts});
}
for(const mode of ['A','B']){
 test(mode+' single reset preserves race and unrelated SS',async()=>{
  const s=fixture(mode),before=structuredClone(s);await run(s,{stage:'SS1'});
  assert.deepEqual(s.events,before.events);
  assert.deepEqual(s.marshalRecoveryInbox,before.marshalRecoveryInbox);
  assert.deepEqual(s.stageLocks,{SS2:before.stageLocks.SS2});
  assert.deepEqual(s.rotationRequests,{h:before.rotationRequests.h});
  assert.deepEqual(s.marshalSessions.a,{enabled:true});assert.deepEqual(s.marshalSessions.b,before.marshalSessions.b);
  for(const reg of [s.marshalStageReservations,s.raceDesk.registry]){
   assert.deepEqual(reg._drivers,{q:'SS2'});assert.deepEqual(reg._users,{b:'SS2'});assert.equal(reg.SS1,undefined);
  }
  assert.equal(s.ssResets.SS1.run,'first');assert.equal(s.ssResets.SS2,undefined);
  assert.deepEqual(s.marshalAccessControl,before.marshalAccessControl);
 });
 test(mode+' emergency requires both confirmations and preserves links',async()=>{
  const s=fixture(mode),before=structuredClone(s);let count=0;
  await run(s,{},()=>++count<2);assert.deepEqual(s,before);
  await run(s);assert.deepEqual(s.stageLocks,{});assert.deepEqual(s.rotationRequests,{});
  assert.equal(s.marshalAccessControl.token,'old');assert.deepEqual(s.events,before.events);
  assert.deepEqual(s.marshalSessions,{a:{enabled:true},b:{enabled:true}});
 });
 test(mode+' phone reset with run and with only a stuck request',async()=>{
  for(const empty of [false,true]){
   const s=fixture(mode);if(empty)delete s.stageLocks.SS1;
   const before=structuredClone(s);
   await run(s,{stage:'SS1',phone:true,digest:'fixture',uid:'new',session:'new-phone'});
   assert.equal(s.rotationRequests.g,undefined);assert.equal(s.stageLocks.SS1,undefined);
   assert.deepEqual(s.events,before.events);assert.deepEqual(s.stageLocks.SS2,before.stageLocks.SS2);
   assert.equal(s.stageResetAuthorizations.SS1,undefined);
  }
 });
 test(mode+' changed owner cancels reset',async()=>{
  const s=fixture(mode);await assert.rejects(run(s,{stage:'SS1'},()=>{s.stageLocks.SS1.runId='replacement';return true}),/changed/);
  assert.equal(s.stageLocks.SS1.runId,'replacement');assert.deepEqual(s.ssResets,{});
 });
}
test('A to B revokes sessions, rotates link and resumes original queue',async()=>{
 const s=fixture('A'),before=structuredClone(s);await run(s,{switchToken:'fresh'});
 assert.equal(s.marshalSessions,undefined);assert.equal(s.marshalAccessControl.token,'fresh');
 assert.equal(s.raceModes.mode,'B');assert.equal(s.raceModes.version,3);
 assert.deepEqual(s.events,before.events);assert.deepEqual(s.rotationRequests,{});
 const p=s.events.groupRotationV28;
 const ticket={stage:'SS1',assignment:BSARA_HANDOVER.signature(p,'SS1'),previousId:''};
 const req={requestId:'freshVisit',status:'accepted',authUid:'new',sessionId:'new-phone',epoch:'',destination:'SS1',groupId:'g',visitIndex:3,eventId:id,decidedAt:40};
 const resumed=BSARA_HANDOVER.addReceipt(p,ticket,req);
 assert.ok(resumed);
 assert.deepEqual(resumed.groups,p.groups);
 assert.deepEqual(resumed.orders.g.SS1.order,p.orders.g.SS1.order);
 const visit=BSARA_REPLAY.sharedVisit(resumed,id,0,req,'new','new-phone','');
 assert.deepEqual(visit.order.filter(d=>!s.events.results[d]?.[0]),['z']);
 assert.equal(BSARA_REPLAY.sharedVisit(resumed,id,0,req,'old','old-phone',''),null);
 await assert.rejects(run(s,{switchToken:'again'}),/Plan A/);
});
test('Plan C, wrong controller and invalid stage rejected',async()=>{
 const s=fixture('A');await assert.rejects(run(s,{session:'other'}));await assert.rejects(run(s,{stage:'SS9'}));
 s.events.planCPrimary47={active:true};await assert.rejects(run(s),/Plan C/);
});
test('Reset generation prevents a stale queued run from reacquiring the stage',()=>{
 const expr=rules.stageLocks.$eventId.$stage['.validate'];
 assert.match(expr,/newData.child\('resetId'\).val\(\)==root.child\('ssResets'\)/);
 assert.match(rules.ssResets.$eventId.$stage['.write'],/issuedAt.*now-15000/);
});

// Exercise the predicates against local RTDB-shaped snapshots. This small
// adapter does not emulate Firebase networking, rule inheritance or transactions.
const vm=require('node:vm');
function snap(root,path=[]){
 const value=path.reduce((v,k)=>v?.[k],root)??null;
 return {child:k=>snap(root,[...path,k]),parent:()=>snap(root,path.slice(0,-1)),val:()=>value,
  exists:()=>value!==null,isString:()=>typeof value==='string',isNumber:()=>typeof value==='number',
  hasChildren:ks=>ks.every(k=>value?.[k]!=null)};
}
function evaluate(rule,root,next,path,who='new'){
 return vm.runInNewContext("String.prototype.matches=function(re){return re.test(this)};("+rule.replace('$stage.matches(', 'pattern(')+")",{
  auth:{uid:who,token:{firebase:{sign_in_provider:'anonymous'}}},now:100000,root:snap(root),
  data:snap(root,path),newData:snap(next,path),$uid:'a',$stage:'SS1',$groupId:'g',$eventId:id,
  pattern:regex=>regex.test('SS1')},{timeout:500});
}
const wrap=s=>Object.fromEntries(Object.entries(s).map(([k,x])=>[k,{[id]:x}]));
for(const mode of ['A','B'])test(mode+' PIN proof, stale attempt, paired delete and next START predicates',()=>{
 const s=fixture(mode);
 s.marshalSessions.new={enabled:true,token:'old',marshalSessionId:'phone'};
 s.ssPinConfig={hash:'configured'};s.stageResetAuthorizations={SS1:{session:'phone',pinHash:'configured',nonce:'unique',authUid:'new',issuedAt:99999,runId:'first'}};
 const before=structuredClone(wrap(s));
 const args={id,phone:true,uid:'new',session:'phone',stage:'SS1',nonce:'unique',at:100000};
 const {patch}=SSReset.prepare(s,args);
 delete s.stageResetAuthorizations.SS1;delete s.marshalSessions.a.activeLock;
 delete s.rotationRequests.g;delete s.stageLocks.SS1;s.ssResets.SS1=patch['ssResets/TEST/SS1'];
 const after=wrap(s);
 const rule=rules.ssResets.$eventId.$stage['.write'],path=['ssResets',id,'SS1'];
 assert.equal(evaluate(rule,before,after,path),true);
 for(const [group,field] of [['stageLocks','runId'],['stageResetAuthorizations','nonce'],['stageResetAuthorizations','authUid']]){
  const other=structuredClone(before);other[group][id].SS1[field]='changed';
  assert.equal(evaluate(rule,other,after,path),false);
 }
 assert.equal(evaluate(rules.stageLocks.$eventId.$stage['.write'],before,after,['stageLocks',id,'SS1']),true);
 assert.equal(evaluate(rules.rotationRequests.$eventId.$groupId['.write'],before,after,['rotationRequests',id,'g']),true);
 assert.equal(evaluate(rules.marshalSessions.$eventId.$uid.activeLock['.write'],before,after,['marshalSessions',id,'a','activeLock']),true);
 assert.equal(evaluate(rules.marshalSessions.$eventId.$uid['.validate'],before,after,['marshalSessions',id,'a']),true);
 const attempt=structuredClone(after);
 const lock=attempt.stageLocks[id].SS1={stage:'SS1',eventId:id,authUid:'new',marshalSessionId:'phone',status:'running',driverId:'z',runId:'two'};
 const valid=()=>evaluate(rules.stageLocks.$eventId.$stage['.validate'],after,attempt,['stageLocks',id,'SS1']);
 assert.equal(valid(),false);lock.resetId='old';assert.equal(valid(),false);lock.resetId='unique';assert.equal(valid(),true);
 if(mode==='B'){
  attempt.rotationRequests[id].g={resume:true,resetId:'unique',groupId:'g',status:'pending',destination:'SS1',authUid:'new',sessionId:'phone',requestId:'resume',epoch:'',visitIndex:3,requestedAt:100000};
  const req=rules.rotationRequests.$eventId.$groupId;
  for(const k of ['.write','.validate'])assert.equal(evaluate(req[k],after,attempt,['rotationRequests',id,'g']),true);
 }
});
for(const mode of ['A','B']){
 test(mode+' organiser PIN releases current, selected and unstarted groups while preserving independent runs',async()=>{
  const s=fixture(mode),p=s.events.groupRotationV28;
  s.events.cutoffs.push(60000,60000,60000,60000);
  s.stageLocks.SS1.marshalSessionId='here';
  s.stageLocks.SS3={authUid:'third',runId:'thirdRun'};
  s.marshalSessions.third={activeLock:{stageName:'SS3',runId:'thirdRun'}};
  p.groups.idle={visitIndex:1,currentStage:'SS4',status:'READY',members:['z']};
  p.stages.SS4={open:true,included:true};
  p.stageOwners.SS4='idle';p.orders.idle={SS4:{order:['z'],drawId:'saved'}};
  p.groups.wait={status:'CHOOSING'};
  p.groups.started={currentStage:'SS6',status:'READY',members:['x'],firstStartByStage:{SS6:{at:999}}};
  p.stages.SS6={open:true,included:true};p.stageOwners.SS6='started';p.orders.started={SS6:{order:['x']}};
  Object.assign(s.rotationRequests,{idle:{destination:'SS4',status:'accepted'},wait:{destination:'SS5',status:'pending'},
    started:{destination:'SS6',status:'accepted',authUid:'other'}});
  const before=structuredClone(s);
  await run(s,{stage:'SS2',uid:'a',session:'here',phone:true,digest:'test'});
  assert.deepEqual(Object.keys(s.ssResets).sort(),['SS1','SS2','SS4','SS5']);
  assert.deepEqual(s.rotationRequests,{started:before.rotationRequests.started});
  assert.deepEqual(s.stageLocks,{SS3:before.stageLocks.SS3});
  assert.deepEqual(s.marshalSessions.third,before.marshalSessions.third);
  assert.deepEqual(s.events,before.events);
  assert.deepEqual(s.marshalAccessControl,before.marshalAccessControl);
 });
 test(mode+' PIN verification is private, session bound and event specific',async()=>{
  const s=fixture(mode),pin=String(845391);
  const digest=await SSReset.pinDigest(id,pin);
  s.marshalSessions.new={enabled:true,token:'old',marshalSessionId:'phone'};
  const after=wrap(structuredClone(s));
  const proof={issuedAt:100000,authUid:'new',session:'phone',nonce:'n',runId:'first',pinHash:digest};
  after.stageResetAuthorizations={[id]:{SS1:proof}};
  const validate=()=>evaluate(rules.stageResetAuthorizations.$eventId.$stage['.write'],wrap(s),after,['stageResetAuthorizations',id,'SS1']);
  assert.equal(validate(),false);
  s.ssPinConfig={hash:digest};assert.equal(validate(),true);
  proof.pinHash=await SSReset.pinDigest(id,'953582');assert.equal(validate(),false);
  proof.pinHash=await SSReset.pinDigest('Other',pin);assert.equal(validate(),false);
  proof.pinHash=digest;proof.session='other';assert.equal(validate(),false);
  assert.equal(evaluate(rules.ssPinConfig.$eventId['.read'],wrap(s),after,['ssPinConfig',id]),false);
 });
 test(mode+' legacy START allowed, retired legacy attempt denied across repeated resets',async()=>{
  const s=fixture(mode),runId='run-1700000000000-abc123';
  s.stageLocks.SS1.runId=runId;
  await run(s,{stage:'SS1'});await run(s,{stage:'SS1'});
  s.ssResets.SS1.at=95000;
  const root=wrap(s),next=structuredClone(root);
  const lock=next.stageLocks[id].SS1={stage:'SS1',eventId:id,authUid:'new',marshalSessionId:'phone',status:'running',driverId:'z',runId,startedAt:99000};
  const valid=()=>evaluate(rules.stageLocks.$eventId.$stage['.validate'],root,next,['stageLocks',id,'SS1']);
  assert.equal(valid(),false);
  lock.runId='run-1700000001111-fresh';assert.equal(valid(),true);
  lock.startedAt=93000;assert.equal(valid(),false);
  lock.startedAt=99000;lock.resetId='stale';assert.equal(valid(),false);
 });
}
for(const mode of ['A','B']){
 test(mode+' rejected PIN and cancelled second confirmation leave race and all locks intact',async()=>{
  const s=fixture(mode),before=structuredClone(s),db=database(s),ref=db.ref;
  const opts={stage:'SS2',phone:true,uid:'a',session:'here',digest:'bad'};
  db.ref=path=>({...ref(path),update:async patch=>{
   assert.ok(Object.keys(patch).every(k=>k.startsWith('stageResetAuthorizations/')));
   throw Error('permission denied');
  }});
  global.confirm=()=>true;
  await assert.rejects(SSReset.reset({...opts,db,id,valid:()=>true}),/PIN or assignment/);
  assert.deepEqual(s,before);
  let n=0;await run(s,opts,()=>++n<2);assert.deepEqual(s,before);
 });
 test(mode+' only the authorised event controller can set the PIN, and rotation invalidates outstanding proof',async()=>{
  const s=fixture(mode),p=['ssPinConfig',id],admin=rules.controlSessions.$eventId['.read'].split("'")[1];
  const config=rules.ssPinConfig.$eventId,root=wrap(s),next=structuredClone(root);
  next.ssPinConfig={[id]:{session,hash:'x'.repeat(64)}};
  assert.equal(evaluate(config['.write'],root,next,p,admin),true);
  assert.equal(evaluate(config['.write'],root,next,p,'phone'),false);
  next.ssPinConfig[id].session='old';
  assert.equal(evaluate(config['.write'],root,next,p,admin),false);
  s.ssPinConfig={hash:'rotated'};s.marshalSessions.new={enabled:true,token:'old',marshalSessionId:'phone'};
  s.stageResetAuthorizations={SS1:{session:'phone',pinHash:'old',authUid:'new',issuedAt:99999,nonce:'unique',runId:'first'}};
  const before=structuredClone(wrap(s));
  const {patch}=SSReset.prepare(s,{id,phone:true,uid:'new',session:'phone',stage:'SS1',nonce:'unique',at:100000});
  delete s.stageResetAuthorizations.SS1;delete s.stageLocks.SS1;s.ssResets.SS1=patch['ssResets/TEST/SS1'];
  assert.equal(evaluate(rules.ssResets.$eventId.$stage['.write'],before,wrap(s),['ssResets',id,'SS1']),false);
 });
}
