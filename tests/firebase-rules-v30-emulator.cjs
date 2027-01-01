'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, set, update, get, runTransaction } = require('firebase/database');

const PROJECT_ID = 'demo-bsara-plan-b2-v30';
const ORGANISER_UID = 'cs3Papt9wmcoTCD92Vggf0xcvX02';
const RULES = fs.readFileSync('firebase_rules_v30.json', 'utf8');
globalThis.BS28=require('../bs28-core.js');
require('../mobile/marshal-reservations.js');
require('../mobile/marshal-replay.js');

async function main() {
  const env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    database: {
      host: '127.0.0.1',
      port: 9000,
      rules: RULES
    }
  });

  try {
    await env.withSecurityRulesDisabled(async context => {
      const db = context.database();
      const seedEvent = async (eventId, planCActive, withReservation=false) => {
        const reservationId = withReservation ? 'reservation-1' : null;
        await set(ref(db, 'events/' + eventId), {
          drivers: { D1: { name: 'Test driver' } },
          cutoffs: [60000],
          gateTotals: [10],
          results: {},
          penalties: {},
          ...(planCActive ? { planCPrimary47: { active: true, eventId } } : {})
        });
        await set(ref(db, 'marshalAccessControl/' + eventId), { enabled: true, token: 'test-token' });
        await set(ref(db, 'marshalSessions/' + eventId + '/marshal-1'), {
          enabled: true,
          token: 'test-token',
          marshalSessionId: 'marshal-session-1',
          activeLock: {
            authUid: 'marshal-1',
            driverId: 'D1',
            stageKey: '0',
            stageName: 'SS1',
            runId: 'RUN-1',
            marshalSessionId: 'marshal-session-1',
            ...(reservationId ? { stageReservationId: reservationId } : {})
          }
        });
        await set(ref(db, 'stageLocks/' + eventId + '/SS1'), {
          status: 'running',
          eventId,
          stage: 'SS1',
          authUid: 'marshal-1',
          marshalSessionId: 'marshal-session-1',
          driverId: 'D1',
          runId: 'RUN-1',
          ...(reservationId ? { reservationId } : {})
        });
        if (reservationId) {
          await set(ref(db, 'marshalStageReservations/' + eventId), {
            _users: { 'marshal-1': 'SS1' },
            _drivers: { D1: 'SS1' },
            SS1: {
              status: 'active', eventId, stageIndex: 0, reservationId,
              authUid: 'marshal-1', sessionId: 'marshal-session-1',
              drivers: { D1: true }, order: ['D1'], groupId: '', drawId: '', epoch: ''
            }
          });
        }
      };
      await seedEvent('PLAN-A-TEST', false);
      await set(ref(db,'events/PLAN-A-LOCK-TEST'),{drivers:{D1:{name:'Test driver'}},cutoffs:[60000],results:{},penalties:{}});
      await set(ref(db,'marshalAccessControl/PLAN-A-LOCK-TEST'),{enabled:true,token:'test-token'});
      await set(ref(db,'marshalSessions/PLAN-A-LOCK-TEST/marshal-1'),{enabled:true,token:'test-token',marshalSessionId:'marshal-session-1'});
      await set(ref(db,'raceModes/PLAN-A-LOCK-TEST'),{mode:'A',version:0});
      await seedEvent('PLAN-B-TEST', false, true);
      await seedEvent('PLAN-C-LOCK-TEST', true);
      await seedEvent('HANDOVER-TEST', false);
      await seedEvent('FREEZE-TEST', false);
      await seedEvent('UNLOCK-TEST', false);
      await set(ref(db, 'events/GROUP-BLOCK-TEST'), {
        raceResetId:'epoch-1',
        groupRotationV28:{
          enabled:true,phase:'RACING',
          groups:{G1:{status:'CHOOSING',visitIndex:0},G2:{status:'CHOOSING',visitIndex:0}},
          stages:{SS1:{open:true,included:true},SS2:{open:true,included:true}},
          stageOwners:{}
        }
      });
      await set(ref(db, 'marshalAccessControl/GROUP-BLOCK-TEST'), {enabled:true,token:'test-token'});
      await set(ref(db, 'marshalSessions/GROUP-BLOCK-TEST/marshal-1'), {enabled:true,token:'test-token',marshalSessionId:'marshal-session-1'});
      await set(ref(db, 'raceModes/GROUP-BLOCK-TEST'), { mode: 'A', version: 0 });
      await set(ref(db, 'events/ROTATION-COLLISION-TEST'), {
        raceResetId:'epoch-1',
        drivers:{D1:{name:'Driver 1'},D2:{name:'Driver 2'}},
        cutoffs:[60000],gateTotals:[10],results:{},penalties:{},
        groupRotationV28:{
          enabled:true,phase:'RACING',revision:1,startOrderMode:'random',
          stages:{SS1:{included:true,open:true,cancelled:false}},
          stageOwners:{},orders:{},processedRequests:{},audit:{},
          groups:{
            G1:{members:['D1'],status:'CHOOSING',visitIndex:0,completedStages:{}},
            G2:{members:['D2'],status:'CHOOSING',visitIndex:0,completedStages:{}}
          }
        }
      });
      await set(ref(db, 'marshalAccessControl/ROTATION-COLLISION-TEST'), {enabled:true,token:'test-token'});
      await set(ref(db, 'marshalSessions/ROTATION-COLLISION-TEST/marshal-1'), {enabled:true,token:'test-token',marshalSessionId:'marshal-session-1'});
      await set(ref(db, 'marshalSessions/ROTATION-COLLISION-TEST/marshal-2'), {enabled:true,token:'test-token',marshalSessionId:'marshal-session-2'});
      await set(ref(db, 'raceModes/ROTATION-COLLISION-TEST'), {mode:'A',version:0});
      await set(ref(db, 'events/BOOK-UNRESERVED-B-TEST'), {
        drivers:{D1:{name:'Test driver'}},cutoffs:[60000],drawLocks:[true],
        drawOrders:[['D1']],raceResetId:'one',results:{},penalties:{}
      });
      await set(ref(db,'marshalAccessControl/BOOK-UNRESERVED-B-TEST'),{enabled:true,token:'test-token'});
      await set(ref(db,'marshalSessions/BOOK-UNRESERVED-B-TEST/marshal-1'),{enabled:true,token:'test-token',marshalSessionId:'marshal-session-1'});
      await set(ref(db,'raceModes/BOOK-UNRESERVED-B-TEST'),{mode:'B',version:1});
      for (const [eventId, mode] of [['BOOK-TEST','B'],['BOOK-A-TEST','A'],['BOOK-UNLOCKED-TEST','B'],['BOOK-STALE-LOCK-TEST','B']]) {
        await set(ref(db,'events/'+eventId),{drivers:{D1:{name:'Test driver'}},cutoffs:[60000],drawLocks:[eventId==='BOOK-UNLOCKED-TEST'?false:true],drawOrders:[['D1']],raceResetId:'one',results:{},penalties:{}});
        await set(ref(db,'marshalAccessControl/'+eventId),{enabled:true,token:'test-token'});
        await set(ref(db,'marshalSessions/'+eventId+'/marshal-1'),{enabled:true,token:'test-token',marshalSessionId:'marshal-session-1'});
        if(eventId==='BOOK-STALE-LOCK-TEST')await set(ref(db,'marshalSessions/'+eventId+'/marshal-1/activeLock'),{authUid:'marshal-1',driverId:'D1',stageKey:'0',stageName:'SS1',runId:'STALE-RUN',marshalSessionId:'marshal-session-1'});
        await set(ref(db,'marshalSessions/'+eventId+'/marshal-2'),{enabled:true,token:'test-token',marshalSessionId:'marshal-session-2'});
        await set(ref(db,'raceModes/'+eventId),{mode,version:1});
      }
      await set(ref(db, 'events/FREEZE-TEST/planCFreeze484'), { takeoverId: 'example' });
      await set(ref(db, 'controlSessions/HANDOVER-TEST'), { activeSessionId: 'old-device', runActive: false });
      await set(ref(db, 'raceModes/PLAN-A-TEST'), { mode: 'A', version: 0 });
    await set(ref(db, 'raceModes/PLAN-B-TEST'), { mode: 'A', version: 0 });
      await set(ref(db, 'raceModes/PLAN-C-LOCK-TEST'), { mode: 'A', version: 0 });
    });

    const organiserDb = env.authenticatedContext(ORGANISER_UID).database();
    const assignedMarshalDb = env.authenticatedContext('marshal-1', {
      firebase: { sign_in_provider: 'anonymous' }
    }).database();
    const unassignedMarshalDb = env.authenticatedContext('marshal-2', {
      firebase: { sign_in_provider: 'anonymous' }
    }).database();
    const accountantDb = env.authenticatedContext('accountant-test', {
      email: 'bsreg@gmail.com',
      firebase: { sign_in_provider: 'password' }
    }).database();

    // Exercise the actual browser adapter including the atomic audit fields, not just a mode set.
    require('../mobile/spark-engine.js');
    require('../mobile/spark-db.js');
    const asBrowser={ref:path=>({get:()=>get(ref(organiserDb,path)),update:values=>update(ref(organiserDb,path),values)})};
    await set(ref(organiserDb,'events/APP-MODE'),{cutoffs:[12000],drivers:{d:{name:'Driver'}},drawLocks:[true],drawOrders:[['d']]});
    await set(ref(organiserDb,'events/APP-GROUP'),{cutoffs:[12000],drivers:{d:{name:'Driver'}},groupRotationV28:{enabled:true}});
    await set(ref(organiserDb,'events/APP-NODRAW'),{cutoffs:[12000],drivers:{d:{name:'Driver'}}});
    await set(ref(organiserDb,'controlSessions/APP-GROUP'),{activeSessionId:'main',runActive:false});
    await set(ref(organiserDb,'controlSessions/APP-NODRAW'),{activeSessionId:'main',runActive:false});
    await set(ref(organiserDb,'controlSessions/APP-MODE'),{activeSessionId:'main',runActive:false});
    const mode=(m,version)=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},
      {action:'mode',event:'APP-MODE',session:'main',mode:m,version},()=>true);
    assert.equal((await mode('B',0)).state.mode,'B');
    assert.equal((await mode('B',1)).unchanged,true);
    await assert.rejects(mode('A',1),/permanent/);
    assert.equal((await get(ref(organiserDb,'raceDesk/APP-MODE/seq'))).val(),1);
    const unsupported=action=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},{action,event:'APP-MODE',session:'main',stage:'SS1'},()=>true);
    await assert.rejects(unsupported('reserve'),/direct Spark reservation mutations are disabled/);
    await assert.rejects(unsupported('rotate'),/Plan A stage-lock and Main-coordinated rotation workflow/);
    await assert.rejects(unsupported('sync'),/Plan A stage-lock and Main-coordinated rotation workflow/);
    const groupMode=()=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},{action:'mode',event:'APP-GROUP',session:'main',mode:'B',version:0},()=>true);
    assert.equal((await groupMode()).state.mode,'B','Plan B mode accepts an event with Group Rotation enabled');
    const noDrawMode=()=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},{action:'mode',event:'APP-NODRAW',session:'main',mode:'B',version:0},()=>true);
    assert.equal((await noDrawMode()).state.mode,'B','Plan B mode does not require a separate manual SS assignment');
    await assertFails(get(ref(accountantDb,'raceDesk/APP-MODE')));
    await assertFails(set(ref(assignedMarshalDb,'raceDesk/APP-MODE/seq'),2));
    await assertFails(set(ref(organiserDb,'raceDesk/FREEZE-TEST/seq'),1));

    // Assigned Marshal can read only its own exact SS reservation.
    await assertSucceeds(get(ref(assignedMarshalDb,'marshalStageReservations/PLAN-B-TEST/SS1')));
    await assertFails(get(ref(unassignedMarshalDb,'marshalStageReservations/PLAN-B-TEST/SS1')));
    await assertFails(get(ref(assignedMarshalDb,'marshalStageReservations/PLAN-B-TEST/SS2')));

    // Plan A penalty edits and DNF roster freeze retain their v28 behavior.
    await assertSucceeds(set(ref(assignedMarshalDb,'events/PLAN-A-TEST/penalties/D1/0'),[{name:'Penalty',count:1}]));
    await assertSucceeds(set(ref(assignedMarshalDb,'events/PLAN-A-TEST/penalties/D1/0'),[{name:'Penalty',count:2}]));
    await assertSucceeds(set(ref(assignedMarshalDb,'events/PLAN-A-TEST/dnfRosterCount'),1));

    // Plan A retains its original live lock -> result -> release workflow.
    const planALock={status:'running',eventId:'PLAN-A-LOCK-TEST',stage:'SS1',authUid:'marshal-1',marshalSessionId:'marshal-session-1',driverId:'D1',runId:'PLAN-A-RUN'};
    await assertSucceeds(set(ref(assignedMarshalDb,'stageLocks/PLAN-A-LOCK-TEST/SS1'),planALock));
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/PLAN-A-LOCK-TEST/marshal-1/activeLock'),{authUid:'marshal-1',driverId:'D1',stageKey:'0',stageName:'SS1',runId:'PLAN-A-RUN',marshalSessionId:'marshal-session-1'}));
    await assertSucceeds(set(ref(assignedMarshalDb,'events/PLAN-A-LOCK-TEST/results/D1/0'),{runId:'PLAN-A-RUN',status:'finish',source:'timer',marshalName:'Test Marshal',at:1000,ms:1234}));
    await assertSucceeds(set(ref(assignedMarshalDb,'stageLocks/PLAN-A-LOCK-TEST/SS1'),null));
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/PLAN-A-LOCK-TEST/marshal-1/activeLock'),null));

    // Main books the whole reservation registry atomically; only the assigned Marshal can read its SS.
    require('../mobile/marshal-reservations.js');
    const reservations=globalThis.BSARA_MARSHAL_RESERVATIONS;
    const manualVisit={status:'active',eventId:'BOOK-TEST',stageIndex:0,reservationId:'manual-visit-1',authUid:'marshal-1',sessionId:'marshal-session-1',drivers:{D1:true},order:['D1'],groupId:'',drawId:'',epoch:'one'};
    const bookRef=organiserDb.ref('marshalStageReservations/BOOK-TEST');
    const booked=await reservations.transact(bookRef,current=>reservations.book(current,manualVisit));
    assert.equal(booked.committed,true);
    await assertFails(set(ref(organiserDb,'events/BOOK-TEST/drawLocks/0'),false));
    const unassignedVisit={...manualVisit,eventId:'BOOK-UNLOCKED-TEST',reservationId:'unlocked-visit'};
    await assertFails(set(ref(organiserDb,'marshalStageReservations/BOOK-UNLOCKED-TEST'),{_users:{'marshal-1':'SS1'},_drivers:{D1:'SS1'},SS1:unassignedVisit}));
    await assertFails(set(ref(organiserDb,'marshalStageReservations/BOOK-STALE-LOCK-TEST'),{_users:{'marshal-1':'SS1'},_drivers:{D1:'SS1'},SS1:{...manualVisit,eventId:'BOOK-STALE-LOCK-TEST',reservationId:'stale-lock-visit'}}));
    await assertSucceeds(get(ref(assignedMarshalDb,'marshalStageReservations/BOOK-TEST/SS1')));
    await assertFails(get(ref(unassignedMarshalDb,'marshalStageReservations/BOOK-TEST/SS1')));
    await assertFails(set(ref(assignedMarshalDb,'marshalStageReservations/BOOK-TEST/SS2'),manualVisit));
    // Assigned Marshal creates the exact reserved stage lock, writes penalties/result once, then releases it.
    const bookLock={status:'running',eventId:'BOOK-TEST',stage:'SS1',authUid:'marshal-1',marshalSessionId:'marshal-session-1',driverId:'D1',runId:'BOOK-RUN',reservationId:manualVisit.reservationId};
    await assertSucceeds(set(ref(assignedMarshalDb,'stageLocks/BOOK-TEST/SS1'),bookLock));
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/BOOK-TEST/marshal-1/activeLock'),{authUid:'marshal-1',driverId:'D1',stageKey:'0',stageName:'SS1',runId:'BOOK-RUN',marshalSessionId:'marshal-session-1',stageReservationId:manualVisit.reservationId}));
    const bookPenalty=[{ruleId:'manual-test',name:'Manual test',points:1,count:1,at:1000}];
    const bookResult={runId:'BOOK-RUN',status:'finish',source:'timer',marshalName:'Test Marshal',at:1000,ms:1234};
    await assertSucceeds(set(ref(assignedMarshalDb,'events/BOOK-TEST/penalties/D1/0'),bookPenalty));
    await assertSucceeds(set(ref(assignedMarshalDb,'events/BOOK-TEST/results/D1/0'),bookResult));
    await assertSucceeds(set(ref(assignedMarshalDb,'stageLocks/BOOK-TEST/SS1'),null));
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/BOOK-TEST/marshal-1/activeLock'),null));
    const bookEvent=(await get(ref(organiserDb,'events/BOOK-TEST'))).val();
    const syncSummary={at:1000,sessionId:'marshal-session-1',reservationId:manualVisit.reservationId,pending:0,conflicts:0,proofs:{D1:reservations.proof(bookResult,bookPenalty)},runs:{D1:'BOOK-RUN'}};
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSyncStatus/BOOK-TEST/marshal-1'),syncSummary));
    await assertSucceeds(get(ref(organiserDb,'marshalSyncStatus/BOOK-TEST/marshal-1')));
    assert.equal(reservations.complete(bookEvent,manualVisit,syncSummary),true);
    await assertFails(set(ref(assignedMarshalDb,'marshalStageReservations/BOOK-A-TEST/SS1'),{...manualVisit,eventId:'BOOK-A-TEST'}));
    const beforeRelease=(await get(ref(organiserDb,'marshalStageReservations/BOOK-TEST'))).val();
    assert.equal(beforeRelease?._users?.['marshal-1'],'SS1','Main reservation index should point to the active SS');
    assert.equal(beforeRelease?._drivers?.D1,'SS1','Driver reservation index should point to the active SS');
    assert.ok(reservations.release(beforeRelease,manualVisit),'Release helper should produce a registry without the completed visit');
    const released=await reservations.transact(bookRef,current=>reservations.release(current,manualVisit));
    assert.equal(released.committed,true);
    await assertSucceeds(set(ref(organiserDb,'events/BOOK-TEST/drawLocks/0'),false));
    await assertFails(get(ref(assignedMarshalDb,'marshalStageReservations/BOOK-TEST/SS1')));

    // Plan B is a connectivity mode and remains available to Group Rotation events.
    await assertSucceeds(set(ref(organiserDb,'raceModes/GROUP-BLOCK-TEST'),{mode:'B',version:1}));

    // A Marshal can submit a scoped Group Rotation request; Main remains the
    // only actor that writes the authoritative groupRotationV28 plan/order.
    await assertSucceeds(set(ref(assignedMarshalDb,'rotationRequests/GROUP-BLOCK-TEST/G1'),{
      status:'pending',authUid:'marshal-1',sessionId:'marshal-session-1',epoch:'epoch-1',
      groupId:'G1',destination:'SS1',visitIndex:0,requestId:'req-valid-a',at:Date.now()
    }));
    await assertSucceeds(set(ref(organiserDb,'rotationRequests/GROUP-BLOCK-TEST/G1/status'),'accepted'));
    await assertSucceeds(set(ref(organiserDb,'raceModes/GROUP-BLOCK-TEST'),{mode:'B',version:1}));
    // Plan B requires the exact live Marshal session and race-reset epoch on every request.
    await assertSucceeds(set(ref(assignedMarshalDb,'rotationRequests/GROUP-BLOCK-TEST/G2'),{
      status:'pending',authUid:'marshal-1',sessionId:'marshal-session-1',epoch:'epoch-1',
      groupId:'G2',destination:'SS2',visitIndex:0,requestId:'req-valid-b',at:Date.now()
    }));
    await assertFails(set(ref(assignedMarshalDb,'rotationRequests/GROUP-BLOCK-TEST/G1'),{
      status:'pending',authUid:'marshal-1',sessionId:'wrong-session',epoch:'epoch-1',
      groupId:'G1',destination:'SS2',visitIndex:0,requestId:'req-wrong-session',at:Date.now()
    }));

    // Two enabled Marshals may request the same free SS, but Main's atomic
    // event transaction must award it to exactly one group and one official draw.
    const collisionEvent='ROTATION-COLLISION-TEST';
    await assertSucceeds(set(ref(organiserDb,'raceModes/'+collisionEvent),{mode:'B',version:1}));
    const requestA={status:'pending',authUid:'marshal-1',sessionId:'marshal-session-1',epoch:'epoch-1',
      groupId:'G1',destination:'SS1',visitIndex:0,requestId:'collision-req-a',at:Date.now()};
    const requestB={status:'pending',authUid:'marshal-2',sessionId:'marshal-session-2',epoch:'epoch-1',
      groupId:'G2',destination:'SS1',visitIndex:0,requestId:'collision-req-b',at:Date.now()};
    await assertSucceeds(set(ref(assignedMarshalDb,'rotationRequests/'+collisionEvent+'/G1'),requestA));
    await assertSucceeds(set(ref(unassignedMarshalDb,'rotationRequests/'+collisionEvent+'/G2'),requestB));
    const collisionRef=ref(organiserDb,'events/'+collisionEvent);
    const collisionSnapshot=(await get(collisionRef)).val();
    const previewGroup=collisionSnapshot.groupRotationV28.groups.G1;
    const previewDraw=BS28.nextStartingOrder(collisionSnapshot.groupRotationV28,'G1',collisionSnapshot,null);
    const preview=BS28.reserveForRequest(collisionSnapshot.groupRotationV28,{
      requestId:'collision-preview',groupId:'G1',destination:'SS1',visitIndex:previewGroup.visitIndex
    },previewDraw.order,{},Date.now());
    assert.ok(preview,'Shared Plan A rotation engine should produce a reservation for the available SS1');
    assert.equal(preview.stageOwners.SS1,'G1');
    // Main's production coordinator transacts the Group Rotation node itself,
    // not the whole event record. This mirrors the real single-writer path and
    // makes both concurrent requests contend on the same atomic plan.
    const collisionPlanRef=ref(organiserDb,'events/'+collisionEvent+'/groupRotationV28');
    const transactionTrace=[];
    const reserveForMain=(groupId,requestId)=>runTransaction(collisionPlanRef,plan=>{
      const group=plan?.groups?.[groupId];
      if(!plan||!group){transactionTrace.push({groupId,reason:'missing-plan-or-group',planType:typeof plan});return;}
      const draw=BS28.nextStartingOrder(plan,groupId,collisionSnapshot,null);
      if(!Array.isArray(draw?.order)||!draw.order.length){transactionTrace.push({groupId,reason:'missing-draw-order',draw});return;}
      const next=BS28.reserveForRequest(plan,{
        requestId,groupId,destination:'SS1',visitIndex:group.visitIndex
      },draw.order,{},Date.now());
      transactionTrace.push({groupId,reason:next?'candidate':'not-available',status:group.status,visitIndex:group.visitIndex,owners:plan.stageOwners,draw:draw.order});
      return next||undefined;
    });
    // Main is the single writer and processes its inbox sequentially. The
    // second pending Marshal request must observe the first reservation.
    const first=await reserveForMain('G1','collision-req-a');
    const second=await reserveForMain('G2','collision-req-b');
    assert.equal(first.committed,true,'Main must reserve the first valid SS1 request; trace='+JSON.stringify(transactionTrace)+'; first='+JSON.stringify({committed:first.committed,value:first.snapshot.val()}));
    assert.equal(second.committed,false,'A second pending request cannot take an already-owned SS1');
    const collisionPlan=(await get(collisionPlanRef)).val();
    const winner=collisionPlan.stageOwners.SS1,loser=winner==='G1'?'G2':'G1';
    assert.ok(winner==='G1'||winner==='G2');
    assert.equal(Object.keys(collisionPlan.stageOwners).length,1);
    assert.equal(collisionPlan.groups[winner].status,'READY');
    assert.equal(collisionPlan.groups[loser].status,'CHOOSING');
    assert.equal(collisionPlan.orders[winner].SS1.order[0],winner==='G1'?'D1':'D2');
    console.log('PASS concurrent Marshal SS requests: Main transaction grants SS1 to exactly one group and publishes one driver order');

    // Plan A -> Plan B is permitted for the organiser.
    await assertSucceeds(set(ref(organiserDb, 'raceModes/PLAN-B-TEST'), { mode: 'B', version: 1 }));

    // Repeating Plan B is idempotent; reverting B -> A is forbidden.
    await assertSucceeds(set(ref(organiserDb, 'raceModes/PLAN-B-TEST'), { mode: 'B', version: 1 }));
    await assertFails(set(ref(organiserDb, 'raceModes/PLAN-B-TEST'), { mode: 'A', version: 2 }));

    // Only an assigned, enabled Marshal session can read the mode.
    await assertSucceeds(get(ref(assignedMarshalDb, 'raceModes/PLAN-B-TEST')));
    await assertFails(get(ref(unassignedMarshalDb, 'raceModes/PLAN-B-TEST')));
    await assertFails(set(ref(assignedMarshalDb, 'raceModes/PLAN-B-TEST'), { mode: 'A', version: 2 }));

    // Plan A/B Marshal scoring remains available before Plan C takes primary control.
    await assertSucceeds(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/penalties/D1/0'), [{name:'Penalty',count:1}]));
    await assertFails(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/penalties/D1/0'), [{name:'Penalty',count:2}]));
    await assertSucceeds(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/results/D1/0'), {
      runId: 'RUN-1', status: 'finish', source: 'timer', marshalName: 'Test Marshal', at: 1000, ms: 1234
    }));
    await assertFails(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/results/D1/0'), {
      runId: 'RUN-1', status: 'finish', source: 'timer', marshalName: 'Test Marshal', at: 1001, ms: 2345
    }));

    // Plan B without a legacy SS reservation uses the same stage-lock,
    // active-session and result/penalty paths as Plan A.
    await assertSucceeds(set(ref(assignedMarshalDb,'stageLocks/BOOK-UNRESERVED-B-TEST/SS1'),{
      status:'running',eventId:'BOOK-UNRESERVED-B-TEST',stage:'SS1',
      authUid:'marshal-1',marshalSessionId:'marshal-session-1',
      driverId:'D1',runId:'RUN-UNRESERVED'
    }));
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/BOOK-UNRESERVED-B-TEST/marshal-1/activeLock'),{
      authUid:'marshal-1',driverId:'D1',stageKey:'0',stageName:'SS1',
      runId:'RUN-UNRESERVED',marshalSessionId:'marshal-session-1'
    }));
    await assertSucceeds(set(ref(assignedMarshalDb,'events/BOOK-UNRESERVED-B-TEST/penalties/D1/0'),[{name:'Penalty',count:1}]));
    await assertSucceeds(set(ref(assignedMarshalDb,'events/BOOK-UNRESERVED-B-TEST/results/D1/0'),{
      runId:'RUN-UNRESERVED',status:'finish',source:'timer',marshalName:'Test Marshal',at:1001,ms:1234
    }));
    await assertFails(set(ref(assignedMarshalDb,'events/BOOK-UNRESERVED-B-TEST/penalties/D1/0'),[{name:'Changed penalty',count:2}]));
    await assertFails(set(ref(assignedMarshalDb,'events/BOOK-UNRESERVED-B-TEST/results/D1/0'),{
      runId:'RUN-UNRESERVED-2',status:'finish',source:'timer',marshalName:'Test Marshal',at:1002,ms:1500
    }));

    // Preserve the existing six-digit stage unlock proof, bound to the exact live run.
    const unlockHash='8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92';
    await assertFails(set(ref(assignedMarshalDb,'stageResetAuthorizations/UNLOCK-TEST/SS1'),{authUid:'marshal-1',runId:'OTHER-RUN',pinHash:unlockHash,issuedAt:Date.now()}));
    await assertFails(set(ref(assignedMarshalDb,'stageResetAuthorizations/UNLOCK-TEST/SS1'),{authUid:'marshal-1',runId:'RUN-1',pinHash:'wrong',issuedAt:Date.now()}));
    await assertSucceeds(set(ref(assignedMarshalDb,'stageResetAuthorizations/UNLOCK-TEST/SS1'),{authUid:'marshal-1',runId:'RUN-1',pinHash:unlockHash,issuedAt:Date.now()}));
    await assertSucceeds(set(ref(assignedMarshalDb,'stageLocks/UNLOCK-TEST/SS1'),null));
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/UNLOCK-TEST/marshal-1/activeLock'),null));

    // Once Plan C is primary, mode changes and online race writes are blocked.
    await assertFails(set(ref(organiserDb, 'raceModes/PLAN-C-LOCK-TEST'), { mode: 'B', version: 1 }));
    await assertFails(update(ref(organiserDb, 'events/PLAN-C-LOCK-TEST'), { revision43: 2 }));
    await assertFails(set(ref(assignedMarshalDb, 'events/PLAN-C-LOCK-TEST/results/D1/0'), {
      runId: 'RUN-1',
      status: 'finish',
      source: 'marshal',
      at: 1000,
      ms: 1234
    }));
    await assertFails(set(ref(organiserDb, 'marshalAccessControl/PLAN-C-LOCK-TEST'), {
      enabled: false,
      token: 'new-token'
    }));

    // Only the organiser may reclaim Main Control; accountant and Marshal roles cannot.
    await assertSucceeds(set(ref(organiserDb, 'controlSessions/HANDOVER-TEST'), {
      activeSessionId: 'organiser-device', runActive: false
    }));
    await assertFails(set(ref(accountantDb, 'controlSessions/HANDOVER-TEST'), {
      activeSessionId: 'accountant-device', runActive: false
    }));
    await assertFails(set(ref(assignedMarshalDb, 'controlSessions/HANDOVER-TEST'), {
      activeSessionId: 'marshal-device', runActive: false
    }));

    // Accountant and Marshal roles cannot activate Plan C primary control either.
    await assertFails(set(ref(accountantDb, 'events/HANDOVER-TEST/planCPrimary47'), {
      active: true, eventId: 'HANDOVER-TEST'
    }));
    await assertFails(set(ref(assignedMarshalDb, 'events/HANDOVER-TEST/planCPrimary47'), {
      active: true, eventId: 'HANDOVER-TEST'
    }));

    // Neither a browser nor a stale phone can remove or bypass the temporary server barrier.
    await assertFails(set(ref(organiserDb,'events/HANDOVER-TEST/planCFreeze484'),{takeoverId:'client'}));
    await assertFails(set(ref(organiserDb,'events/HANDOVER-TEST/planCPrimary47'),{active:true,eventId:'HANDOVER-TEST',takeoverId:'client'}));
    for(const path of ['events/FREEZE-TEST/planCFreeze484','events/FREEZE-TEST','stageLocks/FREEZE-TEST/SS1',
      'marshalSessions/FREEZE-TEST','controlSessions/FREEZE-TEST','rotationRequests/FREEZE-TEST']){
      await assertFails(set(ref(organiserDb,path),null));
    }
    await assertFails(set(ref(organiserDb,'raceModes/FREEZE-TEST'),{mode:'B',version:1}));
    await assertFails(set(ref(assignedMarshalDb,'events/FREEZE-TEST/results/D1/0'),
      {runId:'RUN-1',status:'finish',source:'marshal',at:1234,ms:1234}));
    await assertSucceeds(get(ref(organiserDb,'events/FREEZE-TEST')));

    // Organiser can commit the final handover marker once; subsequent Main writes are denied.
    await assertSucceeds(set(ref(organiserDb, 'events/HANDOVER-TEST/planCPrimary47'), {
      active: true,
      eventId: 'HANDOVER-TEST'
    }));
    await assertFails(update(ref(organiserDb, 'events/HANDOVER-TEST'), { revision43: 2 }));
    await assertFails(set(ref(organiserDb, 'controlSessions/HANDOVER-TEST'), {
      activeSessionId: 'late-main-device', runActive: false
    }));

    console.log('PASS Firebase RTDB emulator: organiser-only Main Control reclaim and Plan C activation; accountant/Marshal denied; one-way Plan B; assigned Marshal reads; Plan A/B scoring; Plan C primary and final handover locks.');
  } finally {
    await env.cleanup();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
