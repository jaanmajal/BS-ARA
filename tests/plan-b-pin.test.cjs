const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
global.BS28=require('../bs28-core.js');
for(const name of ['marshal-replay','plan-b-handover','ss-reset','plan-b-pin'])require('../mobile/'+name+'.js');
const rules=require('../firebase_rules_v30.json').rules;
const id='race',uid='phone',session='device',now=1000000;
function snap(s,path=[]){
 const v=path.reduce((x,k)=>x?.[k],s)??null;
 return {child:k=>snap(s,[...path,k]),parent:()=>snap(s,path.slice(0,-1)),val:()=>v,
  exists:()=>v!==null,isString:()=>typeof v==='string',isNumber:()=>typeof v==='number',
  hasChildren:keys=>keys.every(k=>v?.[k]!=null)};
}
function allow(before,after,path,key='.write'){
 const keys=path.split('/'),ctx={auth:{uid,token:{firebase:{sign_in_provider:'anonymous'}}},now,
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
const key='pinAssignments/race/phone',req='rotationRequests/race/g',base='events/race/groupRotationV28/';
function setup(resume){
 const g={type:'GROUP',members:{x:true,y:true},visitIndex:1,status:resume?'READY':'CHOOSING'};
 const p={enabled:true,phase:'RACING',groups:{g},stages:{SS1:{open:true,included:true},SS2:{open:true,included:true}}};
 if(resume){
  g.currentStage='SS1';p.stageOwners={SS1:'g'};
  p.orders={g:{SS1:{drawId:'original',order:['y','x']}}};
 }
 const event={groupRotationV28:p,cutoffs:[1,1],drivers:{x:{},y:{}},results:resume?{y:[{status:'finish'}]}:{}};
 const raw={events:event,raceModes:{mode:'B'},marshalAccessControl:{enabled:true,token:'t'},
  marshalSessions:{phone:{token:'t',enabled:true,marshalSessionId:session}}};
 const before=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,{race:v}]));
 const {patch}=SSReset.prepare(raw,{id,stage:'SS1',phone:true,uid,session,at:now,nonce:'nonce'});
 const s=apply(before,patch);
 assert.equal(allow(before,s,key),true);
 assert.equal(allow(s,s,key),false);
 const args={grant:{id:'nonce',uid,sessionId:session,eventId:id,epoch:''},groupId:'g',ss:resume?'SS1':'SS2',
  resume:resume?BSARA_HANDOVER.signature(p,'SS1'):false,valid:()=>true};
 return {s,args};
}
for(const resume of [true,false]){
 const type=resume?'resume saved SS':'assign new SS';
 test(type+' without Main, including atomic Firebase predicates and START',async()=>{
  const {s,args}=setup(resume);let dbState=s;
  const db={ref:path=>({get:async()=>snap(dbState,path.split('/')),update:async patch=>{
   const next=apply(s,patch);
   for(const k of Object.keys(patch))assert.equal(allow(s,next,k),true,k);
   assert.equal(allow(s,next,req,'.validate'),true);
   const row=base+'orders/g/'+args.ss;
   for(const d of ['x','y'])assert.equal(allow(s,next,row+'/drivers/'+d,'.validate'),true);
   assert.equal(allow(s,next,row+'/order/0','.validate'),true);
   assert.equal(allow(next,next,key),false);
   assert.equal(allow(next,next,req),false);
   assert.equal(allow(s,apply(s,{[req]:patch[req]}),req),false);
   assert.equal(allow(s,apply(s,{[key]:patch[key]}),key),false);
   dbState=next;
  }})};
  const out=await PlanBPin.claim({...args,db});
  assert.equal(out.request.status,'accepted');assert.equal(out.visit.sessionId,session);
  assert.deepEqual(dbState.events.race.results,s.events.race.results);
  if(resume)assert.deepEqual(out.visit.order,['y','x']);
  const path='stageLocks/race/'+args.ss,lock={status:'running',eventId:id,stage:args.ss,driverId:'x',authUid:uid,marshalSessionId:session,runId:'run-1700000000000-test'};
  if(resume)lock.resetId='nonce';
  const next=apply(dbState,{[path]:lock});
  assert.equal(allow(dbState,next,path),true);assert.equal(allow(dbState,next,path,'.validate'),true);
 });
 test(type+' rejects invalid or stale grants and concurrent claims',()=>{
  const {s,args}=setup(resume),event=s.events.race;
  const patch=PlanBPin.build({...args,event,now});
  for(const [path,v] of [['events/race/raceResetId','changed'],['raceModes/race/mode','A'],['marshalSessions/race/phone/marshalSessionId','other'],
   ['ssResets/race/SS1/at',1],['ssResets/race/SS1/id','changed'],['stageLocks/race/'+args.ss,{driverId:'x'}],
   [req,{status:'pending'}],[base+'stages/'+args.ss+'/open',false],[base+'groups/g/completedStages/'+args.ss,true],
   [base+'stageOwners/'+args.ss,'other'],['events/race/planCFreeze484',true],[key,null]]){
   const changed=apply(s,{[path]:v});
   assert.equal(allow(changed,apply(changed,patch),key),false,path);
  }
  assert.throws(()=>PlanBPin.build({...args,event,now,locks:{SS3:{driverId:'x'}}}));
 });
}

for(const active of [false,true])test('Yellow PIN takeover without Main, active timer = '+active,async()=>{
 const {s,args}=setup(true);
 delete s.pinAssignments;
 delete s.ssResets;
 const run='run-1700000000000-abc';
 s.rotationRequests={race:{g:{requestId:'old',authUid:'old',status:'accepted',sessionId:'old',destination:'SS1'}}};
 s.stageLocks={race:{SS2:{runId:'other',driverId:'z',authUid:'other'}}};
 if(active){
  s.stageLocks.race.SS1={status:'running',runId:run,driverId:'x',authUid:'old',stage:'SS1'};
  s.marshalSessions.race.old={activeLock:{stageName:'SS1',runId:run}};
 }
 const prior=structuredClone(s);
 let state=s;
 const server=v=>JSON.parse(JSON.stringify(v),(_,x)=>x?.['.sv']==='timestamp'?now:x);
 const db={ref:path=>({get:async()=>snap(state,path.split('/')),set:async v=>{
  const next=apply(state,{[path]:server(v)});
  if(!allow(state,next,path))throw Error('denied');
  state=next;
 },update:async raw=>{
  const patch=server(raw),next=apply(state,patch);
  for(const k of Object.keys(patch))assert.equal(allow(state,next,k),true,k);
  assert.equal(allow(state,next,req,'.validate'),true);
  assert.equal(allow(state,apply(state,{[key]:patch[key]}),key),false);
  for(const [k,v] of [[key+'/session','changed'],[key+'/at',now-16000],[req+'/requestId','newowner'],['stageLocks/race/SS1/runId','different']]){
   const changed=apply(state,{[k]:v}),after=apply(changed,patch);
   assert.equal(allow(changed,after,key)&&allow(changed,after,'ssResets/race/SS1'),false,k);
  }
  state=next;
 }})};
 const opts={...args,db,expectedRequest:'old',expectedRun:active?run:''};
 await assert.rejects(PlanBPin.takeOver({...opts,defaultHash:'wrong'}),/PIN not verified/);
 assert.deepEqual(state,prior);
 const out=await PlanBPin.takeOver({...opts,defaultHash:rules.stageResetAuthorizations.$eventId.$stage['.write'].match(/defaultHash'\).val\(\)=='([a-f0-9]{64})'/)[1]});
 assert.equal(out.driver,'x');assert.equal(out.accepted.authUid,uid);
 assert.deepEqual(out.visit.order,['y','x']);
 assert.deepEqual(state.events.race.results,prior.events.race.results);
 assert.deepEqual(state.stageLocks.race,{SS2:prior.stageLocks.race.SS2});
 if(active){
  assert.equal(state.ssRetiredRuns.race.SS1[run],'nonce');
  assert.equal(state.marshalSessions.race.old.activeLock,undefined);
 }
 const lockPath='stageLocks/race/SS1';
 const lock={status:'running',eventId:id,stage:'SS1',driverId:'x',authUid:uid,marshalSessionId:session,runId:'run-1700000000001-new',resetId:'nonce'};
 assert.equal(allow(state,apply(state,{[lockPath]:lock}),lockPath),true);
 assert.equal(allow(state,apply(state,{[lockPath]:lock}),lockPath,'.validate'),true);
 if(active)assert.equal(allow(state,apply(state,{[lockPath]:{...lock,runId:run}}),lockPath,'.validate'),false);
});
