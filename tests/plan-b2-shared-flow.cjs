'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const main=fs.readFileSync('index.html','utf8');
const marshal=fs.readFileSync('marshal.html','utf8');
const ops=fs.readFileSync('mobile/race-operations.js','utf8');
const spark=fs.readFileSync('mobile/spark-engine.js','utf8');
const sw=fs.readFileSync('marshal-sw.js','utf8');
const rules=JSON.parse(fs.readFileSync('firebase_rules_v30.json','utf8')).rules;
const oldRules=JSON.parse(fs.readFileSync('firebase_rules_v29.json','utf8')).rules;
const config=JSON.parse(fs.readFileSync('firebase.json','utf8'));

assert.equal(config.database.rules,'firebase_rules_v30.json');
assert.match(main,/async function bs28Pulse\(\)\{\s*\/\/ Plan B uses the same Plan A coordinator/);
assert.doesNotMatch(main,/async function bs28Pulse\(\)\{\s*if\(window\.RaceOps\?\.modeB\(\)\)return;/);
assert.ok(main.includes("rotationRequests/'+eid"),'Main watches the shared Marshal rotation request path');
assert.match(main,/bs28Core\.nextStartingOrder\(p,groupId,snapshot,BS28_SCORING\)/);
assert.match(main,/bs28Core\.reserveForRequest\(old,/);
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
assert.match(marshal,/MARSHAL v23\.0/);
assert.match(marshal,/planb-shared-20270101/);

assert.match(ops,/PLAN B  \/  STARLINK SMART SYNC/);
assert.match(ops,/Plan B · Starlink/);
assert.match(ops,/get:\(\)=>pilot\(\)/);
assert.doesNotMatch(ops,/get:\(\)=>pilot\(\)\|\|modeB\(\)/);

assert.match(spark,/const activeRotation=plan\?\.enabled===true&&plan\.phase==='RACING'/);
assert.match(spark,/const sessionBusy=u=>!!sessions\[u\]\?\.activeLock/);

assert.match(rules.rotationRequests.$eventId.$groupId['.validate'],/sessionId/);
assert.match(rules.rotationRequests.$eventId.$groupId['.validate'],/epoch/);
assert.doesNotMatch(rules.raceModes.$eventId['.write'],/groupRotationV28/);
assert.doesNotMatch(rules.events.$eventId.results.$driverId.$stage['.write'],/marshalStageReservations/);
assert.doesNotMatch(rules.events.$eventId.penalties.$driverId.$stage['.write'],/marshalStageReservations/);
assert.deepEqual(rules.events.$eventId.planCPrimary47,oldRules.events.$eventId.planCPrimary47);
assert.equal(rules.events.$eventId['.write'],oldRules.events.$eventId['.write']);
assert.match(sw,/v23\.0/);

console.log('PASS Plan B shares Plan A rotation, Main approval, stage locks and result sync; Plan C guards unchanged.');
