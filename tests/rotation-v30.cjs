'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
const {ref,set,update,get,increment}=require('firebase/database');
const path='events/TEST/groupRotationV28';
const base={
 events:{TEST:{raceResetId:'race',cutoffs:[600000,600000,600000],groupRotationV28:{
  phase:'RACING',enabled:true,revision:4,stages:{SS1:{included:true,open:true},SS2:{included:true,open:true}},
  groups:Object.fromEntries(['A','B'].map(id=>[id,{status:'CHOOSING',visitIndex:1,memberCount:2,members:{a:true,b:true},lastStage:'SS0'}]))}}},
 marshalAccessControl:{TEST:{enabled:true,token:'link'}},
 marshalSessions:{TEST:{one:{token:'link',enabled:true,marshalSessionId:'s'},two:{token:'link',enabled:true,marshalSessionId:'s'}}}
};
function draw(uid='one',g='A',s='SS1'){
 const id='marshal'+uid;
 return {lastMarshalAction:id,revision:increment(1),
  ['audit/'+id]:{requestId:id,at:Date.now(),authUid:uid,sessionId:'s',epoch:'race',visitIndex:1,stage:s,groupId:g,action:'MARSHAL_SELECTED_SS'},
  ['groups/'+g+'/status']:'READY',['groups/'+g+'/currentStage']:s,['stageOwners/'+s]:g,
  ['orders/'+g+'/'+s]:{order:['a','b'],drawId:g+':'+s+':1',positions:{a:0,b:1}},
  ['processedRequests/'+id]:{status:'accepted',groupId:g,stage:s}};
}
async function main(){
 const env=await initializeTestEnvironment({projectId:'demo-rotation',database:{host:'127.0.0.1',port:9000,rules:fs.readFileSync('firebase_rules_v30.json','utf8')}});
 try{
 const client=uid=>env.authenticatedContext(uid,{firebase:{sign_in_provider:'anonymous'}}).database();
 const one=ref(client('one'),path),two=ref(client('two'),path);
 const reset=async(extra={})=>env.withSecurityRulesDisabled(async c=>set(ref(c.database()),{...base,...extra}));
 await reset();
 await assertFails(set(one,{enabled:true}));
 await assertFails(update(one,{revision:5}));
 for(const bad of [{epoch:'old'},{sessionId:'stale'},{authUid:'other'},{visitIndex:0}]){
  const v=draw();Object.assign(v['audit/marshalone'],bad);await assertFails(update(one,v));
 }
 for(const key of ['stageOwners/SS1','groups/A/status','groups/A/currentStage','orders/A/SS1','processedRequests/marshalone','audit/marshalone']){
  const v=draw();delete v[key];await assertFails(update(one,v));
 }
 for(const order of [['a'],['a','a'],['a','outsider']]){
  const v=draw();v['orders/A/SS1'].order=order;await assertFails(update(one,v));
 }
 for(const field of ['firstDriverCounts/a','members/b','firstDriverHistory/0']){
  await assertFails(update(one,{...draw(),['groups/A/'+field]:null}));
 }
 for(const extra of [{raceModes:{TEST:{mode:'B'}}},{raceModes:{TEST:{mode:'A',paused:true}}},{stageLocks:{TEST:{SS1:{runId:'r'}}}},{marshalStageReservations:{TEST:{SS1:{id:'r'}}}}]){
  await reset(extra);await assertFails(update(one,draw()));
 }
 for(const key of ['planCFreeze484','planCPrimary47','closed','occupied','finished','completed']){
  const v=structuredClone(base),p=v.events.TEST.groupRotationV28;
  if(key==='closed')p.stages.SS1.open=false;
  else if(key==='occupied')p.stageOwners={SS1:'B'};
  else if(key==='finished')p.groups.A.status='FINISHED';
  else if(key==='completed')p.groups.A.completedStages={SS1:true};
  else v.events.TEST[key]={active:true};
  await reset(v);await assertFails(update(one,draw()));
 }
 console.log('PASS stale UID, session, visit, epoch, malformed orders, partial writes, history, occupied, closed, paused, Plan B/C');
 for(const destination of ['SS2','SS1']){
  await reset();
  const results=await Promise.allSettled([update(one,draw()),update(two,draw('two','B',destination))]);
  const n=destination==='SS1'?1:2;
  assert.equal(results.filter(x=>x.status==='fulfilled').length,n);
  const saved=(await get(one)).val();
  assert.equal(saved.revision,4+n);
  assert.equal(Object.keys(saved.stageOwners).length,n);
  assert.equal(Object.keys(saved.processedRequests).length,n);
  console.log('PASS simultaneous updates',destination,n);
 }
 }finally{await env.cleanup()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
