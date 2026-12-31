'use strict';
const assert=require('node:assert/strict');
const {apply}=require('../operations/engine.cjs');
const admin={uid:'boss',admin:true},a={uid:'alpha',anonymous:true},b={uid:'beta',anonymous:true};
const session=u=>u.uid+'-session';
const id='OUTDOOR-79',stage='SS1';
let root={events:{[id]:{drivers:{d1:{},d2:{}},raceResetId:'race1',drawLocks:[true],drawOrders:[['d1','d2']],cutoffs:[60000],gateTotals:[10],penaltyRules:[{id:'p',points:15,name:'Pole'}]}},
 controlSessions:{[id]:{activeSessionId:session(admin)}},marshalAccessControl:{[id]:{enabled:true,token:'test'}},
 marshalSessions:{[id]:Object.fromEntries([a,b].map(u=>[u.uid,{enabled:true,token:'test',marshalSessionId:session(u)}]))}};
function call(actor,action,p={}){
 const next=structuredClone(root);
 const answer=apply(next,actor,{action,event:id,session:session(actor),stage,version:1,...p});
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
root=structuredClone(copy);
root.events[id].raceResetId='race2';
assert(call(a,'sync',upload(v,'d2')).conflict);
assert(!root.events[id].results.d2);
root=copy;
const replace={reservationId:v.reservationId,target:b.uid,targetSession:session(b)};
assert.throws(()=>call(a,'replace',replace));
const next=call(admin,'replace',replace).visit;
assert.deepEqual(next.drivers,{d2:true});
assert.throws(()=>call(admin,'replace',replace));
assert.throws(()=>call(a,'reserve',assign));
const bad=upload(v,'d2');
assert(call(a,'sync',bad).conflict);
assert(call(a,'sync',bad).conflict);
assert.equal(call(admin,'status').review.length,1);
assert(!root.events[id].results.d2);
const ok=upload(next,'d2','dns','verified-dns');
assert(!call(admin,'manual',ok).closed);
assert.throws(()=>call(admin,'finish',ok));
const review=call(admin,'status').review[0];
call(admin,'resolve',{key:review.key,reason:'verified paper record'});
assert(call(admin,'finish',ok).closed);
assert(call(b,'sync',ok).verified);
assert.equal(root.events[id].results.d2[0].status,'dns');
assert.equal(root.events[id].penalties.d1[0][0].count,1);
assert.equal(call(admin,'mode',{mode:'B',version:1}).unchanged,true);
assert.equal(call(admin,'mode',{mode:'B',version:1}).state.version,1);
assert.throws(()=>call(admin,'mode',{mode:'A',version:1}),/Plan B is permanent for this event/);
assert.equal(root.raceOperations[id].review[review.key].status,'archived');
console.log('PASS mode guards, lock recovery, exclusive assignment, DNF, DNS, retry, reset, transfer, retired phone, conflict, manual verification, import and audit');

require('./plan-b2-autonomous.cjs');
