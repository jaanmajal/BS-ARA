'use strict';
const assert=require('node:assert/strict');
require("../bs28-scoring.js");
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

const backup=structuredClone(root);
function special(format,rules,item,accept){
 root=structuredClone(backup);
 Object.assign(root.events[id],{scoringFormat:format,penaltyRules:rules,sorrCaBonusPoints:-7});
 const payload=upload(v,'d1');
 payload.row.penalties=[{count:1,at:42,...item}];
 if(accept)assert(call(a,'sync',payload).verified);
 else assert.throws(()=>call(a,'sync',payload),/Unknown penalty|Invalid penalty/);
}
const bonus={ruleId:'sorrcca-bonus-gate',name:'Bonuses',points:-7},rules=[{id:'sorrcca-progress',name:'Progress',points:-2}];
special('sorr_ca_class_1',rules,bonus,true);
special('sorr_ca_class_1',rules,{...bonus,points:-99},false);
special('sorr_ca_class_3',[],{...bonus,name:'Bonus Gate',points:10},true);
special('classic_bs',rules,bonus,false);
special('classic_bs',rules,{...bonus,ruleId:'x'},false);
console.log('PASS bonus gate, preset, mismatched bonus, wrong format')

const legacy=[{id:'p',name:'Pole',points:60}];
special('pure_time_attack',legacy,{ruleId:'p',name:'Pole',unit:'minutes',points:1},true);
special('pure_time_attack',legacy,{ruleId:'p',name:'Pole',unit:'minutes',points:60},false);
console.log('PASS seconds to minutes, reject mismatched units')
