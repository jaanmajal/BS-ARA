'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const main=fs.readFileSync('index.html','utf8');
const marshal=fs.readFileSync('marshal.html','utf8');
const ops=fs.readFileSync('mobile/race-operations.js','utf8');
const spark=fs.readFileSync('mobile/spark-engine.js','utf8');
const sw=fs.readFileSync('marshal-sw.js','utf8');
const replaySource=fs.readFileSync('mobile/marshal-replay.js','utf8');
require('../mobile/marshal-replay.js');
const replay=globalThis.BSARA_REPLAY;
const rules=JSON.parse(fs.readFileSync('firebase_rules_v30.json','utf8')).rules;
const oldRules=JSON.parse(fs.readFileSync('firebase_rules_v29.json','utf8')).rules;
const config=JSON.parse(fs.readFileSync('firebase.json','utf8'));

assert.equal(config.database.rules,'firebase_rules_v30.json');
const planBStageLockWrite=rules.stageLocks.$eventId.$stage['.write'];
assert.match(planBStageLockWrite,/rotationRequests/);
assert.match(planBStageLockWrite,/child\('drivers'\)/);
assert.match(planBStageLockWrite,/child\('authUid'\)\.val\(\)==auth\.uid/);
const oldResultWrite=oldRules.events.$eventId.results.$driverId.$stage['.write'];
const newResultWrite=rules.events.$eventId.results.$driverId.$stage['.write'];
assert.match(newResultWrite,/newData\.child\('runId'\)\.val\(\)==root\.child\('marshalSessions'\).*child\('activeLock'\).*child\('runId'\)/);
const resultPlanBGuard="&& (!(root.child('raceModes').child($eventId).child('mode').val() == 'B')";
const resultPlanBGuardAt=oldResultWrite.indexOf(resultPlanBGuard);
assert.ok(resultPlanBGuardAt>0,'v29 result rule has a distinct Plan B branch');
assert.equal(newResultWrite.slice(0,resultPlanBGuardAt),oldResultWrite.slice(0,resultPlanBGuardAt),
 'Plan A result authorization prefix remains unchanged');
const oldPenaltyWrite=oldRules.events.$eventId.penalties.$driverId.$stage['.write'];
const newPenaltyWrite=rules.events.$eventId.penalties.$driverId.$stage['.write'];
assert.equal(newPenaltyWrite,oldPenaltyWrite.slice(0,newPenaltyWrite.length),
 'Plan A penalty authorization prefix remains unchanged');
assert.match(main,/async function bs28Pulse\(\)\{\s*\/\/ Plan B uses the same Plan A coordinator/);
assert.doesNotMatch(main,/async function bs28Pulse\(\)\{\s*if\(window\.RaceOps\?\.modeB\(\)\)return;/);
assert.ok(main.includes("rotationRequests/'+eid"),'Main watches the shared Marshal rotation request path');
assert.match(main,/bs28Core\.nextStartingOrder\(p,groupId,snapshot,BS28_SCORING\)/);
assert.match(main,/bs28Core\.reserveForRequest\(old,/);
assert.match(main,/row\.drivers=Object\.fromEntries\(\(draw\.order\|\|\[\]\)\.map/);
assert.match(main,/raceMode==='B'.*req\.sessionId/);
assert.match(main,/const liveLocks=\(await db\.ref\('stageLocks\/\'\+eid\)\.get\(\)\)\.val\(\)\|\|\{\}/);
assert.match(main,/event\.planCFreeze484\|\|event\.planCPrimary47\?\.active/);

assert.ok(marshal.includes("rotationRequests/'+eid+'/'+groupId"),'Marshal submits the selected SS to the Main request queue');
assert.match(marshal,/sessionId,epoch,status:'pending',requestedAt:now/);
assert.doesNotMatch(marshal,/RaceOps\.rotate\(groupId,dest\)/);
assert.match(marshal,/WAITING FOR MAIN CONTROL TO SAVE THE OFFICIAL DRAW/);
assert.match(marshal,/remoteRequest\?\.status!=='accepted'/);
assert.match(marshal,/flushPending/);
assert.match(marshal,/directResume/);
assert.match(marshal,/BSARA_REPLAY\.sharedVisit\(livePlan,eid,si,liveRequest,uid,marshalSessionId,epoch\)/);
assert.match(marshal,/else if\(window\.RaceOps\?\.modeB\(\)\)\{\s*const eid=activeEventId\(\)/,'Plan A must not enter the shared Plan B visit verifier');
assert.match(marshal,/bs28ReadSharedVisit\(eid,si\)/);
assert.match(marshal,/if\(pendingRun\)return wait\('SAVE RESULT'\)/);
assert.match(marshal,/modeB&&!window\.BSARA_MARSHAL_RESERVATIONS_ENABLED&&!planBReady\(\)/);
assert.match(marshal,/!background&&!\(window\.RaceOps\?\.modeB\(\)&&!window\.BSARA_MARSHAL_RESERVATIONS_ENABLED\)&&window\.BS28_MARSHAL_READY/);
assert.match(marshal,/OFFLINE · RECONNECT TO START/);
assert.match(replaySource,/function sharedVisit\(plan,eventId,stageIndex,request,uid,sessionId,epoch\)/);
assert.equal(typeof replay.sharedVisit,'function');

const sharedPlan={
 enabled:true,phase:'RACING',stageOwners:{SS1:'G1'},
 stages:{SS1:{included:true,open:true,cancelled:false}},
 groups:{G1:{members:['D1','D2'],currentStage:'SS1',status:'READY',visitIndex:2}},
 orders:{G1:{SS1:{drawId:'G1:SS1:2',order:['D2','D1'],drivers:{D1:true,D2:true}}}},
 processedRequests:{REQ1:{status:'accepted',groupId:'G1',stage:'SS1'}}
};
const acceptedRequest={requestId:'REQ1',groupId:'G1',destination:'SS1',visitIndex:2,
 authUid:'marshal-uid',sessionId:'marshal-session',epoch:'reset-7',status:'accepted'};
const sharedVisit=replay.sharedVisit(sharedPlan,'EVENT1',0,acceptedRequest,
 'marshal-uid','marshal-session','reset-7');
assert.ok(sharedVisit,'Main-accepted request creates a shared Plan B visit');
assert.equal(sharedVisit.reservationId,'','Shared Plan B does not require a manual reservation');
assert.deepEqual(sharedVisit.order,['D2','D1']);
assert.equal(replay.sameVisit({...sharedVisit,driverId:'D2'},
 {raceResetId:'reset-7',groupRotationV28:sharedPlan}),true);
assert.equal(replay.sharedVisit(sharedPlan,'EVENT1',0,acceptedRequest,
 'other-uid','marshal-session','reset-7'),null,'another Marshal cannot reuse the accepted request');
assert.equal(replay.sharedVisit(sharedPlan,'EVENT1',0,acceptedRequest,
 'marshal-uid','other-session','reset-7'),null,'another session cannot reuse the accepted request');
assert.equal(replay.sharedVisit(sharedPlan,'EVENT1',0,{...acceptedRequest,status:'pending'},
 'marshal-uid','marshal-session','reset-7'),null,'pending request is not an assignment');
assert.equal(replay.sharedVisit(sharedPlan,'EVENT1',0,{...acceptedRequest,epoch:'old-reset'},
 'marshal-uid','marshal-session','reset-7'),null,'old race epoch is rejected');
assert.equal(replay.sharedVisit(sharedPlan,'EVENT1',0,{...acceptedRequest,destination:'SS2'},
 'marshal-uid','marshal-session','reset-7'),null,'wrong SS is rejected');
assert.equal(replay.sharedVisit({...sharedPlan,orders:{G1:{SS1:{drawId:'G1:SS1:2',order:['D2','D1'],drivers:{D1:true}}}}},
 'EVENT1',0,acceptedRequest,'marshal-uid','marshal-session','reset-7'),null,'draw allowlist must include every official driver');
assert.match(marshal,/MARSHAL v23\.1/);
assert.match(marshal,/planb-shared-20270101/);

assert.match(ops,/PLAN B  \/  STARLINK SMART SYNC/);
assert.match(ops,/Plan B · Starlink/);
assert.match(ops,/get:\(\)=>pilot\(\)/);
assert.doesNotMatch(ops,/get:\(\)=>pilot\(\)\|\|modeB\(\)/);

assert.match(spark,/const activeRotation=plan\?\.enabled===true&&plan\.phase==='RACING'/);
assert.match(spark,/check\(activeRotation,'Start Group Rotation before switching to Plan B\.'/);
assert.doesNotMatch(spark,/lockedManualDraw/);
assert.match(spark,/const assignedStage=Object\.keys\(plan\?\.stageOwners\|\|\{\}\)\.length>0/);
assert.match(spark,/check\(!assignedStage,'Complete or reset the current SS assignment before switching to Plan B\.'/);
assert.match(spark,/const sessionBusy=u=>!!sessions\[u\]\?\.activeLock/);

assert.match(rules.rotationRequests.$eventId.$groupId['.validate'],/sessionId/);
assert.match(rules.rotationRequests.$eventId.$groupId['.validate'],/epoch/);
assert.doesNotMatch(rules.raceModes.$eventId['.write'],/groupRotationV28/);
assert.doesNotMatch(rules.events.$eventId.results.$driverId.$stage['.write'],/marshalStageReservations/);
assert.doesNotMatch(rules.events.$eventId.penalties.$driverId.$stage['.write'],/marshalStageReservations/);
assert.deepEqual(rules.events.$eventId.planCPrimary47,oldRules.events.$eventId.planCPrimary47);
assert.equal(rules.events.$eventId['.write'],oldRules.events.$eventId['.write']);
assert.match(sw,/v23\.1/);

console.log('PASS Plan B shares Plan A rotation, Main approval, stage locks and result sync; Plan C guards unchanged.');
require('./plan-b-handover.cjs');
