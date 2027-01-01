// Run only with a disposable local database emulator. No production SDK configuration.
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
const assert=require('node:assert/strict');
const rules=require('./ownership-model.cjs')(require('../firebase_rules_v28.json'));
require('../mobile/marshal-replay.js');require('../mobile/marshal-reservations.js');
const R=BSARA_MARSHAL_RESERVATIONS;
async function test(){
 const env=await initializeTestEnvironment({projectId:'demo-bsara',database:{host:'127.0.0.1',port:9000,rules:JSON.stringify(rules)}});
 try{
 const client=(uid,provider='anonymous')=>env.authenticatedContext(uid,{firebase:{sign_in_provider:provider}}).database();
 const organizer=()=>client('REPLACE_WITH_ORGANIZER_UID','password');
 const main=organizer(),other=organizer(),a=client('alpha'),b=client('beta');
 const ref='marshalStageReservations/E',sess='marshalSessions/E/',ss='stageLocks/E/SS1',path='events/E';
 const identity=u=>({enabled:true,token:'training',marshalSessionId:'session-'+u});
 await main.ref(path).set({drivers:{d:true,e:true,f:true},drawOrders:[['d','e'],['d','f']],raceResetId:'one'});
 await main.ref('marshalAccessControl/E').set({enabled:true,token:'training'});
 for(const [db,u] of [[a,'alpha'],[b,'beta']])await db.ref(sess+u).set(identity(u));
 const visit=(u,n,drivers)=>({eventId:'E',status:'active',stageIndex:n,groupId:'',drawId:'',order:drivers,drivers:Object.fromEntries(drivers.map(d=>[d,true])),epoch:'one',sessionId:'session-'+u,authUid:u,reservationId:'visit-'+u});
 const row=visit('alpha',0,['d','e']),overlap=visit('beta',1,['d','f']);
 await assertFails(b.ref(ref+'/SS1').set(row));
 const book=(db,r)=>db.ref(ref).transaction(x=>R.book(x,r),undefined,false);
 const both=await Promise.all([book(main,row),book(other,overlap)]);
 assert.equal(both.filter(x=>x.committed).length,1);
 console.log('PASS overlapping rosters');
 await main.ref(ref).remove();
 const same=await Promise.all([book(main,row),book(other,visit('beta',0,['f']))]);
 assert.equal(same.filter(x=>x.committed).length,1);
 await main.ref(ref).remove();
 assert.ok((await book(main,row)).committed);
 const lock={status:'running',eventId:'E',stage:'SS1',marshalSessionId:row.sessionId,authUid:'alpha',driverId:'d',runId:'r1',reservationId:row.reservationId};
 const active={stageName:'SS1',stageKey:'0',driverId:'d',runId:'r1',authUid:'alpha',marshalSessionId:row.sessionId,stageReservationId:row.reservationId};
 const gate=sess+'alpha/activeLock';
 await assertFails(b.ref(ss).set({...lock,authUid:'beta',marshalSessionId:'session-beta'}));
 await assertFails(a.ref(ss).set({...lock,driverId:'f'}));
 await assertFails(a.ref(ss).set({...lock,reservationId:'stale'}));
 await assertFails(a.ref(sess+'alpha').update({marshalSessionId:'other'}));
 await assertFails(b.ref('stageLocks/E/SS2').set({...lock,stage:'SS2',authUid:'beta',marshalSessionId:'session-beta',reservationId:null}));
 await a.ref(ss).set(lock);
 await assertFails(b.ref(ss).remove());
 await assertFails(a.ref(ss).update({runId:'r2'}));
 await assertFails(a.ref(gate).set({...active,stageKey:'1'}));
 await a.ref(gate).set(active);
 console.log('PASS same stage, wrong owner, wrong driver, stale session, cross-stage and wrong run denied');
 const record={...row,driverId:'d',schema:3,runId:'r1',groupId:'',drawId:'',result:{status:'finish',ms:1200,at:24,runId:'r1'},penalties:[{name:'marker',count:1}]};
 const read=async()=> (await a.ref(path).get()).val();
 const resultPath=path+'/results/d/0',penaltyPath=path+'/penalties/d/0';
 await assertFails(a.ref(resultPath).set({...record.result,runId:'wrong'}));
 let ack=0,writes=0,lost=false;
 const context={event:'E',session:row.sessionId,uid:'alpha',ready:()=>!lost,read,
  normalize:x=>x??null,equal:require('node:util').isDeepStrictEqual,claim:async()=>{await a.ref(ss).set(lock)},
  createPair:async patch=>{writes++;await a.ref(path).update(patch);lost=true;throw Error('lost response')},
  release:async()=>{for(const p of [ss,gate])await R.releaseRun(a.ref(p),record)},ack:async()=>ack++};
 await assert.rejects(BSARA_REPLAY.replay(record,context),/Waiting/);
 assert.equal(ack,0);lost=false;
 await a.goOffline();await a.goOnline();
 await BSARA_REPLAY.replay(record,context);await BSARA_REPLAY.replay(record,context);
 assert.equal(writes,1);assert.equal(ack,2);
 const saved=await read();assert.deepEqual(saved.penalties.d[0],record.penalties);
 assert.equal((await a.ref(ref+'/SS1').get()).val().reservationId,row.reservationId);
 await assert.rejects(BSARA_REPLAY.replay({...record,penalties:[]},context),err=>err.review);
 await assert.rejects(BSARA_REPLAY.replay({...record,result:{...record.result,ms:88}},context),err=>err.review);
 const summary={proofs:{d:R.proof(record.result,record.penalties)},sessionId:row.sessionId,reservationId:row.reservationId,runs:{d:'r1'},pending:0,conflicts:0};
 assert.ok(!R.complete(saved,row,summary));
 assert.equal((await main.ref(ss).get()).val(),null);assert.equal((await main.ref(gate).get()).val(),null);
 console.log('PASS atomic timing + penalties, lost receipt, reconnect, duplicate, conflict, SS remains reserved');
 await a.ref(ss).set({...lock,driverId:'e',runId:'r2'});
 await a.ref(gate).set({...active,driverId:'e',runId:'r2'});
 const dns={status:'dns',ms:0,at:62,runId:'r2'};
 await main.ref(path+'/raceResetId').set('replacement');
 await assertFails(a.ref(path+'/results/e/0').set(dns));
 await main.ref(path+'/raceResetId').set('one');
 await a.ref(path+'/results/e/0').set(dns);
 await assertFails(a.ref(path+'/results/e/0').set({...dns,status:'finish',ms:1}));
 await assertFails(a.ref(path+'/penalties/e/0').set([{count:1}]));
 await a.ref(ss).remove();await a.ref(gate).remove();
 summary.runs.e='r2';summary.proofs.e=R.proof(dns,[]);
 await a.ref('marshalSyncStatus/E/alpha').set(summary);
 await assertFails(b.ref('marshalSyncStatus/E/alpha').set(summary));
 assert.ok(R.complete(await read(),row,summary));
 const changed=await read();changed.penalties.d[0][0].count=99;
 assert.ok(!R.complete(changed,row,summary));
 assert.ok(!R.complete(await read(),row,{...summary,pending:1}));
 await assertFails(a.ref(ref+'/_drivers').get());
 await assertFails(a.ref(ref+'/SS1').remove());
 await main.ref(ref).get();
 assert.ok(!(await R.transact(main.ref(ref),x=>R.release(x,{...row,reservationId:'older'}))).committed);
 assert.ok((await R.transact(main.ref(ref),x=>R.release(x,row))).committed);
 assert.equal((await main.ref(ref).get()).val(),null);
 await assertFails(a.ref(ss).set(lock));
 await a.ref(ss).set({...lock,reservationId:null,driverId:'f',runId:'online'});
 await a.ref(ss).remove();
 console.log('PASS next driver, DNS, immutable writes, organiser release and unreserved Plan A');
 global.BS28=require('../bs28-core.js');
 const plan={enabled:true,phase:'RACING',revision:1,stageOwners:{SS2:'G'},stages:{SS2:{included:true,open:true}},orders:{G:{SS2:{drawId:'round2',order:['f']}}},groups:{G:{currentStage:'SS2',members:['f'],status:'READY'}}};
 await main.ref(path+'/groupRotationV28').set(plan);
 const group={...visit('alpha',1,['f']),reservationId:'group-visit',groupId:'G',drawId:'round2'};
 assert.ok((await book(main,group)).committed);
 const first={driverId:'f',stage:'SS2',queuePosition:1,groupId:'G',at:12345,marshalUid:'alpha',reservationId:group.reservationId};
 const auditPath='marshalFirstStarts/E/group-visit';
 await assertFails(b.ref(auditPath).set(first));
 await assertFails(a.ref(path+'/groupRotationV28/revision').set(2));
 await a.ref(auditPath).set(first);
 await assertFails(a.ref(auditPath).set({...first,at:999}));
 assert.equal(R.firstState(await read(),group,first),'review');
 assert.equal(R.approveFirst(await read(),group,first),undefined);
 await main.ref(path+'/results/f/1').set({runId:'rf',status:'dnf',ms:600000});
 // Exercise the pure Plan A approval calculation without changing its production Rules.
 // Current v28 Rules validate firstStartByStage entries as audit objects, while
 // BS28.recordFirstStart stores the approved driver ID string. That pre-existing
 // schema mismatch is intentionally not changed in this Plan B2-only release.
 const approved=R.approveFirst(await read(),group,first);
 assert.ok(approved);
 assert.equal(approved.groupRotationV28.groups.G.firstStartByStage.SS2,'f');
 assert.equal(approved.groupRotationV28.groups.G.firstDriverCounts.f,1);
 assert.equal(R.firstState(approved,group,first),'verified');
 assert.equal(R.firstState(approved,group,{...first,driverId:'d'}),'conflict');
 console.log('PASS Plan A first-start audit and pure approval calculation; existing v28 DB schema mismatch isolated');
 }finally{await env.cleanup()}
}
test().catch(e=>{console.error(e);process.exitCode=1});
