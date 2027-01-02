// Regression for a stale per-phone pointer after the stage lock has gone.
const assert=require('node:assert/strict');
global.BS28=require('../bs28-core.js');
require('../mobile/marshal-replay.js');
require('../mobile/marshal-reservations.js');
require('../mobile/spark-engine.js');
const marker={authUid:'u',stageKey:'0',stageName:'SS1',runId:'old',driverId:'a'};
const root={events:{test:{cutoffs:[60000],groupRotationV28:{enabled:true,phase:'RACING'}}},controlSessions:{test:{activeSessionId:'main'}},
 marshalSessions:{test:{u:{activeLock:marker}}},stageLocks:{test:{}}};
function change(checkedMarkers){
 return global.BSARA_SPARK_APPLY(root,{uid:'admin',admin:true},{event:'test',action:'mode',mode:'B',session:'main',version:0,checkedMarkers});
}
const first=change();
assert(first.needsCheck);
assert.equal(root.raceModes.test.mode,'A');
marker.runId='changed';
assert(change(first.token).needsCheck);
const next=change().token;
root.stageLocks.test.SS1=marker;
assert.throws(()=>change(next),/Stage locked: SS1/);
delete root.stageLocks.test.SS1;
root.controlSessions.test.runActive=true;
assert.throws(()=>change(next),/Main timer/);
root.controlSessions.test.runActive=false;
root.events.test.penalties={a:[[{count:1}]]};
assert.throws(()=>change(next),/penalties without a result/);
delete root.events.test.penalties;
assert.equal(change(next).state.mode,'B');
assert.equal(root.marshalSessions.test.u.activeLock.runId,'changed');
assert(!root.events.test.results);
console.log('PASS stale session confirmation, changed marker, concurrent lock, timer and partial penalty guards');
