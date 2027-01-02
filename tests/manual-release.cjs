'use strict';
const assert=require('node:assert/strict');
global.BS28=require('../bs28-core.js');require('../mobile/marshal-replay.js');require('../mobile/marshal-reservations.js');require('../mobile/spark-engine.js');
// The reservation flow only exists in the legacy server. Test that the
// production Spark client rejects it before exercising that server's logic.
const apply=require('../operations/engine.cjs').apply;
const admin={uid:'boss',admin:true},a={uid:'alpha',anonymous:true},b={uid:'beta',anonymous:true};
const session=u=>u.uid+'-session';
const id='OUTDOOR-79',stage='SS1';
let root={events:{[id]:{drivers:{d1:{},d2:{}},raceResetId:'race1',drawLocks:[true],drawOrders:[['d1','d2']],cutoffs:[60000],gateTotals:[10],penaltyRules:[{id:'p',points:15,name:'Pole'}]}},
 controlSessions:{[id]:{activeSessionId:session(admin)}},marshalAccessControl:{[id]:{enabled:true,token:'test'}},
 marshalSessions:{[id]:Object.fromEntries([a,b].map(u=>[u.uid,{enabled:true,token:'test',marshalSessionId:session(u)}]))}};
const spark=(action,eventState)=>global.BSARA_SPARK_APPLY(eventState,admin,
 {event:id,session:session(admin),action,mode:'B',version:0,stage});
const current=structuredClone(root);
assert.throws(()=>spark('mode',current),/Start Group Rotation/);
assert.equal(current.raceModes[id].mode,'A');
current.raceModes[id]={mode:'B',version:1};
for(const action of ['reserve','finish','sync'])assert.throws(()=>spark(action,current),/Legacy manual-reservation operations are disabled/);
assert.deepEqual(current.events,root.events);
console.log('PASS Spark refuses legacy reservation flow. Checking legacy server separately.');
function call(actor,action,p={}){
 const next=structuredClone(root);
 const answer=apply(next,actor,{action,conflictKey:p.row?.runId,event:id,session:session(actor),stage,version:1,...p});
 root=next;return structuredClone(answer);
}
const mode={mode:'B',version:0};
assert.throws(()=>call(a,'mode',mode));
assert.throws(()=>call(admin,'mode',{...mode,session:'stale'}));
root.controlSessions[id].runActive=true;
assert.throws(()=>call(admin,'mode',mode));root.controlSessions[id].runActive=false;
const lock={authUid:'old',eventId:id,stage,marshalSessionId:'s',runId:'r',driverId:'d1'};
root.stageLocks={[id]:{SS1:lock}};
root.marshalSessions[id].old={activeLock:{...lock,stageKey:'0',stageName:stage}};
assert.throws(()=>call(admin,'mode',mode));
const rescue={owner:'old',ownerSession:'s',reason:'battery',runId:'r'};
assert.throws(()=>call(admin,'recoverLock',{...rescue,runId:'wrong'}));
assert(call(admin,'recoverLock',rescue).recovered);
assert(!root.marshalSessions[id].old.activeLock);
assert.equal(call(admin,'mode',mode).state.mode,'B');
const assign={order:['d1','d2'],groupId:'',drawId:'',epoch:'race1'};
assert.throws(()=>call(a,'reserve',{...assign,order:['d2','d1']}));
const v=call(a,'reserve',assign).visit;
assert.throws(()=>call(b,'reserve',assign));
assert.throws(()=>call(admin,'mode',{mode:'A'}));
function upload(v,d,status='finish',runId='run-'+d){
 const result={runId,status,source:'manual',marshalName:'beta',at:44,ms:status==='dns'?0:status==='dnf'?60000:1234};
 if(status==='dnf')Object.assign(result,{gatesCleared:3,totalGates:10});
 return {reservationId:v.reservationId,row:{...v,driverId:d,runId,result,penalties:status==='dns'?[]:[{ruleId:'p',name:'Pole',at:42,points:15,count:1}]}};
}
const one=upload(v,'d1','dnf');
assert.throws(()=>call(b,'sync',one));
assert.throws(()=>call(a,'sync',{...one,row:{...one.row,driverId:'d3'}}));
assert(!call(a,'sync',one).closed);
assert(call(a,'sync',one).verified);
assert.deepEqual(call(admin,'status').visits[0].remaining,['d2']);
const copy=structuredClone(root);
assert(call(admin,'import',upload(v,'d2','dns')).closed);
assert(call(a,'sync',upload(v,'d2','dns')).verified);

for(const legacy of [false,true,'timer']){
 root=structuredClone(copy);
 const attempt=upload(v,'d2','finish');
 attempt.row.result.source='manual-main';
 assert.throws(()=>call(a,'sync',attempt),'phone must not impersonate Main');
 const official={...attempt.row.result,marshalName:'ADMIN',corrected:true};
 if(legacy)delete official.runId;
 if(legacy==='timer'){official.source='timer';delete official.marshalName;}
 root.events[id].results.d2={0:official};
 root.events[id].penalties.d2={0:attempt.row.penalties};
 // A penalty setup edit may never rewrite already recorded penalty values.
 root.events[id].penaltyRules[0].points=20;
 assert.throws(()=>call(a,'finish',{reservationId:v.reservationId}));
 assert(call(admin,'finish',{reservationId:v.reservationId}).closed);
 assert.deepEqual(root.events[id].results.d2[0],official);
}
console.log('PASS administrator verifies Main manual entries, including legacy run ID and correction, without relaxing phone sync');
