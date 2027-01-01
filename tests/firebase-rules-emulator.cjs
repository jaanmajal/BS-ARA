'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { ref, set, update, get } = require('firebase/database');

const PROJECT_ID = 'demo-bsara-plan-c';
const ORGANISER_UID = 'cs3Papt9wmcoTCD92Vggf0xcvX02';
const RULES = fs.readFileSync('firebase_rules_v29.json', 'utf8');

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
      const seedEvent = async (eventId, planCActive) => {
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
            runId: 'RUN-1'
          }
        });
        await set(ref(db, 'stageLocks/' + eventId + '/SS1'), {
          status: 'running',
          authUid: 'marshal-1',
          driverId: 'D1',
          runId: 'RUN-1'
        });
      };
      await seedEvent('PLAN-B-TEST', false);
      await seedEvent('PLAN-C-LOCK-TEST', true);
      await seedEvent('HANDOVER-TEST', false);
      await seedEvent('FREEZE-TEST', false);
      await set(ref(db, 'events/FREEZE-TEST/planCFreeze484'), { takeoverId: 'example' });
      await set(ref(db, 'controlSessions/HANDOVER-TEST'), { activeSessionId: 'old-device', runActive: false });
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
    await set(ref(organiserDb,'events/APP-MODE'),{cutoffs:[12000],drivers:{d:{name:'Driver'}}});
    await set(ref(organiserDb,'controlSessions/APP-MODE'),{activeSessionId:'main',runActive:false});
    const mode=(m,version)=>globalThis.BSARA_SPARK(asBrowser,{admin:true,uid:ORGANISER_UID},
      {action:'mode',event:'APP-MODE',session:'main',mode:m,version},()=>true);
    assert.equal((await mode('B',0)).state.mode,'B');
    assert.equal((await mode('B',1)).unchanged,true);
    await assert.rejects(mode('A',1),/permanent/);
    assert.equal((await get(ref(organiserDb,'raceDesk/APP-MODE/seq'))).val(),1);
    await assertFails(get(ref(accountantDb,'raceDesk/APP-MODE')));
    await assertFails(set(ref(assignedMarshalDb,'raceDesk/APP-MODE/seq'),2));
    await assertFails(set(ref(organiserDb,'raceDesk/FREEZE-TEST/seq'),1));

    // A Marshal cannot re-enable a session that the organiser disabled.
    await env.withSecurityRulesDisabled(async context => {
      await set(ref(context.database(),'marshalSessions/PLAN-B-TEST/marshal-disabled'), {
        enabled:false,token:'test-token',marshalSessionId:'disabled-session'
      });
    });
    const disabledMarshalDb=env.authenticatedContext('marshal-disabled',{
      firebase:{sign_in_provider:'anonymous'}
    }).database();
    await assertFails(set(ref(disabledMarshalDb,'marshalSessions/PLAN-B-TEST/marshal-disabled/enabled'),true));

    // A Marshal cannot unlock another Marshal's stage lock.
    await env.withSecurityRulesDisabled(async context => {
      await set(ref(context.database(),'stageLocks/PLAN-B-TEST/SS2'), {
        status:'running',eventId:'PLAN-B-TEST',stage:'SS2',authUid:'marshal-other',
        marshalSessionId:'other-session',driverId:'D1',runId:'OTHER-RUN'
      });
    });
    await assertFails(set(ref(assignedMarshalDb,'stageLocks/PLAN-B-TEST/SS2'),null));
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-TEST/results/D1/0'),{
      runId:'WRONG-RUN',status:'finish',source:'timer',marshalName:'Test Marshal',at:1000,ms:1234
    }));
    await assertFails(set(ref(assignedMarshalDb,'events/PLAN-B-TEST/dnfRosterCount'),2));
    // Plan B cannot fall back to the unreserved Plan A lock path.
    await assertFails(set(ref(assignedMarshalDb,'stageLocks/PLAN-B-TEST/SS2'),{
      status:'running',eventId:'PLAN-B-TEST',stage:'SS2',authUid:'marshal-1',
      marshalSessionId:'marshal-session-1',driverId:'D1',runId:'UNRESERVED-RUN'
    }));
    await assertFails(set(ref(assignedMarshalDb,'stageResetAuthorizations/PLAN-B-TEST/SS1'),{
      authUid:'marshal-1',runId:'RUN-1',pinHash:'guess',issuedAt:Date.now()
    }));

    // Plan A -> Plan B is permitted for the organiser.
    await assertSucceeds(set(ref(organiserDb, 'raceModes/PLAN-B-TEST'), { mode: 'B', version: 1 }));

    // Repeating Plan B is idempotent; reverting B -> A is forbidden.
    await assertSucceeds(set(ref(organiserDb, 'raceModes/PLAN-B-TEST'), { mode: 'B', version: 1 }));
    await assertFails(set(ref(organiserDb, 'raceModes/PLAN-B-TEST'), { mode: 'A', version: 2 }));

    // Only an assigned, enabled Marshal session can read the mode.
    await assertSucceeds(get(ref(assignedMarshalDb, 'raceModes/PLAN-B-TEST')));
    await assertFails(get(ref(unassignedMarshalDb, 'raceModes/PLAN-B-TEST')));
    await assertFails(set(ref(assignedMarshalDb, 'raceModes/PLAN-B-TEST'), { mode: 'A', version: 2 }));

    // Marshal result schema rejects out-of-cutoff times and unrecognised sources.
    await assertFails(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/results/D1/0'), {
      runId:'RUN-1',status:'finish',source:'timer',marshalName:'Test Marshal',at:1000,ms:70000
    }));
    await assertFails(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/results/D1/0'), {
      runId:'RUN-1',status:'finish',source:'arbitrary',marshalName:'Test Marshal',at:1000,ms:1234
    }));

    // Plan A/B Marshal scoring remains available before Plan C takes primary control.
    await assertSucceeds(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/results/D1/0'), {
      runId: 'RUN-1',
      status: 'finish',
      source: 'timer',
      marshalName: 'Test Marshal',
      at: 1000,
      ms: 1234
    }));
    await assertFails(set(ref(assignedMarshalDb, 'events/PLAN-B-TEST/results/D1/0'), {
      runId:'RUN-1',status:'finish',source:'timer',marshalName:'Test Marshal',at:1001,ms:2345
    })); // Marshal cannot overwrite an official run result.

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
