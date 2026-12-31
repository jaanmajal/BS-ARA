'use strict';
const assert=require('node:assert/strict');
const {apply:serverApply}=require('../operations/engine.cjs');
require('../mobile/spark-engine.js');
const clientApply=globalThis.BSARA_SPARK_APPLY;
const id='PLANB2-AUTONOMOUS',admin={uid:'organiser',admin:true},marshal={uid:'marshal-1',anonymous:true};
const adminSession='organiser-session',marshalSession='marshal-session';
function fixture(){
 return {
  events:{[id]:{
   drivers:{d1:{name:'Driver One'},d2:{name:'Driver Two'}},
   raceResetId:'epoch-1',cutoffs:[60000,60000],gateTotals:[0,0],
   drawLocks:[true,true],drawOrders:[['d1','d2'],['d1','d2']],penaltyRules:[]
  }},
  controlSessions:{[id]:{activeSessionId:adminSession,runActive:false}},
  marshalAccessControl:{[id]:{enabled:true,token:'approved-token'}},
  marshalSessions:{[id]:{[marshal.uid]:{enabled:true,token:'approved-token',marshalSessionId:marshalSession}}}
 };
}
function call(apply,root,actor,action,extra={}){
 return apply(root,actor,{action,event:id,session:actor===admin?adminSession:marshalSession,version:1,...extra});
}
function upload(visit,driverId){
 const runId='run-'+driverId+'-'+visit.stageIndex;
 const result={runId,status:'finish',source:'timer',marshalName:'Marshal One',at:1000+visit.stageIndex,ms:12000+visit.stageIndex};
 return {reservationId:visit.reservationId,row:{...visit,driverId,runId,result,penalties:[]}};
}
function exercise(label,apply){
 const root=fixture();
 const switched=apply(root,admin,{action:'mode',event:id,session:adminSession,mode:'B',version:0});
 assert.equal(switched.state.mode,'B',label+' activates Plan B');
 // Simulate the organiser closing Main Control or losing its session after activation.
 delete root.controlSessions[id];
 const e=root.events[id],assign=i=>globalThis.BSARA_REPLAY.assignment(e,i);
 const first=assign(0);
 const reserved=call(apply,root,marshal,'reserve',{...first,stage:'SS1',epoch:e.raceResetId});
 const visit=reserved.visit;
 assert.ok(visit?.reservationId,label+' Marshal reserves SS1 without a Main session');
 assert.deepEqual(visit.order,['d1','d2']);
 assert.equal(call(apply,root,marshal,'sync',{stage:'SS1',reservationId:visit.reservationId,row:upload(visit,'d1').row}).verified,true,
  label+' first result syncs without Main');
 const second=upload(visit,'d2');
 const final=call(apply,root,marshal,'sync',{stage:'SS1',reservationId:visit.reservationId,row:second.row});
 assert.equal(final.verified,true,label+' second result syncs without Main');
 assert.equal(final.closed,true,label+' backend closes completed SS without Main');
 assert.equal(root.events[id].results.d1[0].status,'finish');
 assert.equal(root.events[id].results.d2[0].status,'finish');
 assert.equal(root.marshalStageReservations[id].SS1,undefined,label+' releases completed SS');
 const next=assign(1);
 const nextVisit=call(apply,root,marshal,'reserve',{...next,stage:'SS2',epoch:e.raceResetId}).visit;
 assert.ok(nextVisit?.reservationId,label+' Marshal selects next SS without Main');
 assert.equal(call(apply,root,marshal,'sync',{stage:'SS2',reservationId:nextVisit.reservationId,row:upload(nextVisit,'d1').row}).verified,true);
 assert.equal(call(apply,root,marshal,'sync',{stage:'SS2',reservationId:nextVisit.reservationId,row:upload(nextVisit,'d2').row}).closed,true);
 assert.equal(root.events[id].results.d2[1].status,'finish');
}
exercise('trusted server engine',serverApply);
exercise('shared browser engine',clientApply);
// Safety boundary: Main being absent is allowed; a positively recorded active Main run is not.
{
 const root=fixture();
 serverApply(root,admin,{action:'mode',event:id,session:adminSession,mode:'B',version:0});
 root.controlSessions[id].runActive=true;
 const a=globalThis.BSARA_REPLAY.assignment(root.events[id],0);
 assert.throws(()=>serverApply(root,marshal,{action:'reserve',event:id,session:marshalSession,version:1,stage:'SS1',epoch:'epoch-1',...a}),/Device or stage unavailable/);
}
console.log('PASS Plan B2: Main session absent; Marshal reserves SS1, records and syncs results, releases it, selects SS2 and continues. Active Main timer remains a safety block.');
