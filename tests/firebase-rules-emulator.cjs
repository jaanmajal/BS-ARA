'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, set, update, get } = require('firebase/database');

const PROJECT_ID = 'demo-bsara-plan-c';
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
      await set(ref(db,'ssPinConfig/UNLOCK-TEST'),{hash:'demo-only'});
      await set(ref(db, 'events/GROUP-BLOCK-TEST'), { groupRotationV28: { enabled: true, phase: 'RACING' } });
      await set(ref(db, 'raceModes/GROUP-BLOCK-TEST'), { mode: 'A', version: 0 });
      await set(ref(db, 'events/PLAN-B-GROUP-LOCK-TEST'), {
        drivers: { D1: { name: 'Test driver 1' }, D2: { name: 'Test driver 2' } }, cutoffs: [60000], results: {}, penalties: {}, raceResetId: 'epoch-1',
        groupRotationV28: {
          enabled: true, phase: 'RACING',
          stages: { SS1: { included: true, open: true } },
          groups: { G: { status: 'RACING', currentStage: 'SS1', visitIndex: 1, members: { D1: true }, completedStages: {} } },
          stageOwners: { SS1: 'G' },
          orders: { G: { SS1: { drawId: 'G:SS1:1', order: ['D1'], drivers: { D1: true } } } },
          processedRequests: { 'plan-b-request-1': { status: 'accepted', groupId: 'G', stage: 'SS1' } }
        }
      });
      await set(ref(db, 'marshalAccessControl/PLAN-B-GROUP-LOCK-TEST'), { enabled: true, token: 'test-token' });
      await set(ref(db, 'marshalSessions/PLAN-B-GROUP-LOCK-TEST/marshal-1'), { enabled: true, token: 'test-token', marshalSessionId: 'marshal-session-1' });
      await set(ref(db, 'marshalSessions/PLAN-B-GROUP-LOCK-TEST/marshal-2'), { enabled: true, token: 'test-token', marshalSessionId: 'marshal-session-2' });
      await set(ref(db, 'rotationRequests/PLAN-B-GROUP-LOCK-TEST/G'), {
        requestId: 'plan-b-request-1', groupId: 'G', destination: 'SS1', visitIndex: 1,
        authUid: 'marshal-1', sessionId: 'marshal-session-1', epoch: 'epoch-1',
        status: 'accepted', requestedAt: 1000, decidedAt: 1100
      });
      await set(ref(db, 'raceModes/PLAN-B-GROUP-LOCK-TEST'), { mode: 'B', version: 1 });
      await set(ref(db, 'events/PLAN-B-REQUEST-TEST'), {
        drivers: { D1: { name: 'Test driver' } }, raceResetId: 'epoch-1',
        groupRotationV28: {
          enabled: true, phase: 'RACING',
          stages: { SS2: { included: true, open: true }, SS3: { included: true, open: true } },
          groups: {
            G: { status: 'CHOOSING', currentStage: null, visitIndex: 1, members: { D1: true }, completedStages: {} },
            G2: { status: 'CHOOSING', currentStage: null, visitIndex: 1, members: { D1: true }, completedStages: {} }
          },
          stageOwners: {}, orders: {}
        }
      });
      await set(ref(db, 'marshalAccessControl/PLAN-B-REQUEST-TEST'), { enabled: true, token: 'test-token' });
      await set(ref(db, 'marshalSessions/PLAN-B-REQUEST-TEST/marshal-1'), { enabled: true, token: 'test-token', marshalSessionId: 'marshal-session-1' });
      await set(ref(db, 'raceModes/PLAN-B-REQUEST-TEST'), { mode: 'B', version: 1 });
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
    await set(ref(db, 'raceModes/PLAN-B-TEST'), { mode: 'B', version: 1 });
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
    await set(ref(organiserDb,'events/APP-MODE'),{cutoffs:[12000],drivers:{d:{name:'Driver'}},groupRotationV28:{enabled:true,phase:'RACING'}});
    await set(ref(organiserDb,'events/APP-GROUP'),{cutoffs:[12000],drivers:{d:{name:'Driver'}},groupRotationV28:{enabled:true,phase:'RACING'}});
    await set(ref(organiserDb,'events/APP-ASSIGNED'),{cutoffs:[12000],drivers:{d:{name:'Driver'}},groupRotationV28:{
      enabled:true,phase:'RACING',stages:{SS1:{included:true,open:true}},
      groups:{G:{status:'READY',currentStage:'SS1',visitIndex:0,members:['d']}},
      stageOwners:{SS1:'G'}
    }});
    await set(ref(organiserDb,'events/APP-NODRAW'),{cutoffs:[12000],drivers:{d:{name:'Driver'}}});
    await set(ref(organiserDb,'controlSessions/APP-GROUP'),{activeSessionId:'main',runActive:false});
    await set(ref(organiserDb,'controlSessions/APP-ASSIGNED'),{activeSessionId:'main',runActive:false});
    await set(ref(organiserDb,'controlSessions/APP-NODRAW'),{activeSessionId:'main',runActive:false});
    await set(ref(organiserDb,'controlSessions/APP-MODE'),{activeSessionId:'main',runActive:false});
    const mode=(m,version)=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},
      {action:'mode',event:'APP-MODE',session:'main',mode:m,version},()=>true);
    // Direct legacy switching must fail. Use the same paused transition as Main.
    require('../mobile/ss-reset.js');
    await assertFails(mode('B',0));
    async function switchFromPause(id){
      const opts={db:organiserDb,id,session:'main',uid:ORGANISER_UID,valid:()=>true};
      const ref=organiserDb.ref('raceModes/'+id);
      const listener=ref.on('value',()=>{});
      try {
        await ref.get();
        const paused=await SSReset.setPause({...opts,expected:{mode:'A',version:0},paused:true});
        global.confirm=()=>true;
        const after=await SSReset.reset({...opts,switchToken:'new-link'});
        assert.equal(after.raceModes.mode,'B');
        assert.equal(after.raceModes.pauseId,paused.pauseId);
        assert.equal(after.raceModes.paused,true);
        assert.equal(after.marshalAccessControl?.token??(await organiserDb.ref('marshalAccessControl/'+id).get()).val().token,'new-link');
        await SSReset.setPause({...opts,expected:after.raceModes,paused:false});
      } finally {ref.off('value',listener);delete global.confirm}
    }
    await switchFromPause('APP-MODE');
    assert.equal((await mode('B',1)).unchanged,true);
    await assert.rejects(mode('A',1),/permanent/);
    const unsupported=action=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},{action,event:'APP-MODE',session:'main',stage:'SS1'},()=>true);
    await assert.rejects(unsupported('reserve'),/Legacy manual-reservation operations are disabled|Autonomous operations are disabled/);
    await assert.rejects(unsupported('rotate'),/Legacy manual-reservation operations are disabled|Autonomous operations are disabled/);
    await assert.rejects(unsupported('sync'),/Legacy manual-reservation operations are disabled|Autonomous operations are disabled/);
    await switchFromPause('APP-GROUP');
    const assignedMode=()=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},{action:'mode',event:'APP-ASSIGNED',session:'main',mode:'B',version:0},()=>true);
    await assert.rejects(assignedMode(),/Complete or reset the current SS assignment before switching to Plan B/);
    const noDrawMode=()=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},{action:'mode',event:'APP-NODRAW',session:'main',mode:'B',version:0},()=>true);
    await assert.rejects(noDrawMode(),/Start Group Rotation before switching to Plan B/);
    await assertFails(get(ref(accountantDb,'raceDesk/APP-MODE')));
    await assertFails(set(ref(assignedMarshalDb,'raceDesk/APP-MODE/seq'),2));
    await assertFails(set(ref(organiserDb,'raceDesk/FREEZE-TEST/seq'),1));

    // Assigned Marshal can read only its own exact SS reservation.
    await assertSucceeds(get(ref(assignedMarshalDb,'marshalStageReservations/PLAN-B-TEST/SS1')));
    await assertFails(get(ref(unassignedMarshalDb,'marshalStageReservations/PLAN-B-TEST/SS1')));
    await assertFails(get(ref(assignedMarshalDb,'marshalStageReservations/PLAN-B-TEST/SS2')));

    // Plan B uses the same Plan A stage lock/result flow without a separate reservation.
    const planBGroupLock={status:'running',eventId:'PLAN-B-GROUP-LOCK-TEST',stage:'SS1',authUid:'marshal-1',marshalSessionId:'marshal-session-1',driverId:'D1',runId:'PLAN-B-GROUP-RUN'};
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/groupRotationV28'),{enabled:true,phase:'RACING'}),'Marshal cannot write the official Group Rotation plan directly');
    await assertFails(set(ref(unassignedMarshalDb,'rotationRequests/PLAN-B-GROUP-LOCK-TEST/G'),{
      requestId:'takeover-request',groupId:'G',destination:'SS1',visitIndex:1,authUid:'marshal-2',
      sessionId:'marshal-session-2',epoch:'epoch-1',status:'pending',requestedAt:1200
    }),'Another Marshal cannot replace an accepted request before the group completes');
    await assertFails(set(ref(unassignedMarshalDb,'stageLocks/PLAN-B-GROUP-LOCK-TEST/SS1'),{...planBGroupLock,authUid:'marshal-2',marshalSessionId:'marshal-session-2',runId:'UNAUTHORISED-RUN'}),'A different Marshal session cannot claim another Marshal\'s accepted SS request');
    await assertFails(set(ref(assignedMarshalDb,'stageLocks/PLAN-B-GROUP-LOCK-TEST/SS1'),{...planBGroupLock,driverId:'D2',runId:'OUTSIDE-DRAW'}),'A Marshal cannot claim a driver outside Main\'s official draw');
    await assertSucceeds(set(ref(assignedMarshalDb,'stageLocks/PLAN-B-GROUP-LOCK-TEST/SS1'),planBGroupLock));
    const planBResult={runId:'PLAN-B-GROUP-RUN',status:'finish',source:'timer',marshalName:'Test Marshal',at:1000,ms:1234};
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/results/D1/0'),planBResult),
      'A stage lock alone is not enough; the active Marshal session pointer is required');
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/penalties/D1/0'),[{name:'No active session',count:1}]),
      'Plan B penalties require the active Marshal session pointer');
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/PLAN-B-GROUP-LOCK-TEST/marshal-1/activeLock'),{authUid:'marshal-1',driverId:'D1',stageKey:'0',stageName:'SS1',runId:'PLAN-B-GROUP-RUN',marshalSessionId:'marshal-session-1'}));
    await assertFails(set(ref(unassignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/results/D1/0'),{...planBResult,runId:'WRONG-MARSHAL-RUN'}),
      'Another Marshal cannot write a result under the assigned Marshal stage lock');
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/results/D2/0'),{...planBResult,runId:'WRONG-DRIVER-RUN'}),
      'The active session cannot write a result for a driver outside its lock');
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/results/D1/0'),{...planBResult,runId:'WRONG-LOCK-RUN'}),
      'A Plan B result runId must match the active Firebase stage lock');
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/penalties/D2/0'),[{name:'Wrong driver',count:1}]),
      'The active session cannot write penalties for a driver outside its lock');
    await assertSucceeds(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/penalties/D1/0'),[{name:'Plan B penalty',count:1}]));
    await assertSucceeds(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/results/D1/0'),planBResult));
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/results/D1/0'),{...planBResult,runId:'OVERWRITE-RUN',at:1001,ms:2345}),
      'Plan B cannot overwrite an already saved result');
    await assertSucceeds(set(ref(assignedMarshalDb,'stageLocks/PLAN-B-GROUP-LOCK-TEST/SS1'),null));
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/PLAN-B-GROUP-LOCK-TEST/marshal-1/activeLock'),null));
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-GROUP-LOCK-TEST/results/D2/0'),{...planBResult,runId:'AFTER-RELEASE-RUN'}),
      'Plan B cannot write a new result after its stage lock and active session pointer are released');
    await assertSucceeds(set(ref(assignedMarshalDb,'marshalSessions/PLAN-B-GROUP-LOCK-TEST/marshal-1/activeLock'),null));
    await update(ref(organiserDb,'events/PLAN-B-GROUP-LOCK-TEST/groupRotationV28/groups/G'),{
      status:'CHOOSING',currentStage:null,visitIndex:2,completedStages:{SS1:true}
    });
    await set(ref(organiserDb,'events/PLAN-B-GROUP-LOCK-TEST/groupRotationV28/stageOwners'),{});
    await set(ref(organiserDb,'events/PLAN-B-GROUP-LOCK-TEST/groupRotationV28/stages/SS2'),{included:true,open:true});
    await assertSucceeds(set(ref(unassignedMarshalDb,'rotationRequests/PLAN-B-GROUP-LOCK-TEST/G'),{
      requestId:'plan-b-request-2',groupId:'G',destination:'SS2',visitIndex:2,authUid:'marshal-2',
      sessionId:'marshal-session-2',epoch:'epoch-1',status:'pending',requestedAt:2000
    }),'A new Marshal may request the next SS only after Main completes the previous visit');

    // Marshal submits only a session-bound request; Main owns the official draw transaction and acknowledgement.
    const rotationRequest={requestId:'b-request-1',groupId:'G',destination:'SS2',visitIndex:1,authUid:'marshal-1',sessionId:'marshal-session-1',epoch:'epoch-1',status:'pending',requestedAt:1000};
    await assertSucceeds(set(ref(assignedMarshalDb,'rotationRequests/PLAN-B-REQUEST-TEST/G'),rotationRequest));
    await assertFails(set(ref(assignedMarshalDb,'rotationRequests/PLAN-B-REQUEST-TEST/G2'),{...rotationRequest,requestId:'b-request-wrong-session',groupId:'G2',destination:'SS3',sessionId:'wrong-session'}));
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-REQUEST-TEST/groupRotationV28'),{enabled:true,phase:'RACING'}));
    await assertSucceeds(set(ref(organiserDb,'events/PLAN-B-REQUEST-TEST/groupRotationV28/groups/G/currentStage'),'SS2'));
    await assertSucceeds(set(ref(organiserDb,'rotationRequests/PLAN-B-REQUEST-TEST/G'),{...rotationRequest,status:'accepted',reason:'',decidedAt:1100}));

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

    // An existing assignment or event cannot skip the pause protocol.
    await assertFails(set(ref(organiserDb,'raceModes/GROUP-BLOCK-TEST'),{mode:'B',version:1}));
    await assertFails(set(ref(organiserDb,'raceModes/PLAN-B-TEST'),{mode:'A',version:2}));

    // Only an assigned, enabled Marshal session can read the mode.
    await assertSucceeds(get(ref(assignedMarshalDb, 'raceModes/PLAN-B-TEST')));
    await assertFails(get(ref(unassignedMarshalDb, 'raceModes/PLAN-B-TEST')));
    await assertFails(set(ref(assignedMarshalDb, 'raceModes/PLAN-B-TEST'), { mode: 'A', version: 2 }));

    // Plan A/B Marshal scoring remains available before Plan C takes primary control.
    await assertSucceeds(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/penalties/D1/0'), [{name:'Penalty',count:1}]));
    await assertSucceeds(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/penalties/D1/0'), [{name:'Penalty',count:2}])); // same editable penalty workflow as Plan A
    await assertSucceeds(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/results/D1/0'), {
      runId: 'RUN-1', status: 'finish', source: 'timer', marshalName: 'Test Marshal', at: 1000, ms: 1234
    }));
    await assertFails(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/results/D1/0'), {
      runId: 'RUN-1', status: 'finish', source: 'timer', marshalName: 'Test Marshal', at: 1001, ms: 2345
    }));

    const proof=ref(assignedMarshalDb,'stageResetAuthorizations/UNLOCK-TEST/SS1');
    const unlock={authUid:'marshal-1',runId:'RUN-1',pinHash:'demo-only',issuedAt:{'.sv':'timestamp'},session:'marshal-session-1',nonce:crypto.randomUUID()};
    await assertFails(set(proof,{...unlock,runId:'OTHER-RUN'}));
    await assertFails(set(proof,{...unlock,pinHash:'wrong'}));
    await assertFails(set(proof,{...unlock,session:'expired'}));
    global.confirm=()=>true;
    try {
      await SSReset.reset({db:assignedMarshalDb,id:'UNLOCK-TEST',phone:true,session:unlock.session,uid:unlock.authUid,stage:'SS1',digest:unlock.pinHash,valid:()=>true});
    }finally{delete global.confirm}
    assert.equal((await get(ref(assignedMarshalDb,'stageLocks/UNLOCK-TEST/SS1'))).exists(),false);
    assert.equal((await get(ref(assignedMarshalDb,'marshalSessions/UNLOCK-TEST/marshal-1/activeLock'))).exists(),false);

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
