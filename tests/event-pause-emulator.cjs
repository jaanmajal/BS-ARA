'use strict';
const assert=require('node:assert/strict');
const {initializeTestEnvironment,assertFails}=require('@firebase/rules-unit-testing');
const rules=require('../firebase_rules_v30.json');
const uid=rules.rules.raceModes.$eventId['.write'].match(/auth.uid == '([^']+)'/)[1];
require('../mobile/ss-reset.js');
async function test(){
 const env=await initializeTestEnvironment({projectId:'demo-pause',database:{host:'127.0.0.1',port:9000,rules:JSON.stringify(rules)}});
 try{
 const db=env.authenticatedContext(uid).database();
 const phone=env.authenticatedContext('phone',{firebase:{sign_in_provider:'anonymous'}}).database();
 for(const mode of ['A','B']){
 const id='race'+mode,session='main',valid=()=>true;
 const opts={id,db,uid,session,valid},initial={mode,version:0};
 const lock={stage:'SS1',status:'running',driverId:'D1',authUid:'phone',marshalSessionId:'one',eventId:id,runId:'run-1700000000000-abc'};
 const fake={...lock,stage:'SS2',driverId:'D2',authUid:'other',marshalSessionId:'two',runId:'run-1700000000001-def'};
 const plan={enabled:true,phase:'RACING',stages:{SS1:{included:true,open:true}},groups:{G:{status:'RACING',currentStage:'SS1',visitIndex:1,members:{D1:true}}},stageOwners:{SS1:'G'},orders:{G:{SS1:{drawId:'original',order:['D1'],drivers:{D1:true}}}},processedRequests:{prior:{status:'accepted',groupId:'G',stage:'SS1'}}};
 const event={drivers:{D1:{name:'One'},D2:{name:'Two'},D3:{name:'Three'}},cutoffs:[60000,60000],results:{D3:[{ms:990}]},penalties:{D3:[[{count:1}]]},groupRotationV28:plan};
 const seed={events:event,raceModes:initial,controlSessions:{activeSessionId:session,runActive:false},marshalAccessControl:{enabled:true,token:'old'},marshalSessions:{phone:{enabled:true,token:'old',marshalSessionId:'one',activeLock:{...lock,stageKey:'0',stageName:'SS1'}},other:{enabled:true,token:'old',marshalSessionId:'two',activeLock:{...fake,stageKey:'1',stageName:'SS2'}}},stageLocks:{SS1:lock,SS2:fake},rotationRequests:{G:{requestId:'prior',groupId:'G',destination:'SS1',visitIndex:1,authUid:'phone',sessionId:'one',epoch:'',status:'accepted',requestedAt:100,decidedAt:110}}};
 await env.withSecurityRulesDisabled(c=>c.database().ref().update(Object.fromEntries(Object.entries(seed).map(([k,v])=>[k+'/'+id,v]))));
 const read=async k=>(await db.ref(k+'/'+id).get()).val();
 const modeRef=db.ref('raceModes/'+id);modeRef.on('value',()=>{});await modeRef.get();
 let expected=await SSReset.setPause({...opts,expected:initial,paused:true});
 console.log(mode,'paused');
 await assertFails(phone.ref('raceModes/'+id).set({...initial,paused:false}));
 await assertFails(db.ref('stageLocks/'+id+'/SS3').set({...lock,stage:'SS3'}));
 await assertFails(db.ref('controlSessions/'+id+'/runActive').set(true));
 await assert.rejects(SSReset.reset({...opts,switchToken:'new'}),/Waiting/);
 await assert.rejects(SSReset.reset({...opts,stage:'SS2',session:'wrong'}),/Main/);
 global.prompt=()=>null;
 assert.equal(await SSReset.reset({...opts,stage:'SS2'}),undefined);
 assert.deepEqual((await read('stageLocks')).SS2,fake);
 global.prompt=()=> 'SS2';
 await SSReset.reset({...opts,stage:'SS2'});
 assert.deepEqual(await read('stageLocks'),{SS1:lock});
 assert.deepEqual(await read('events'),event);
 assert.deepEqual(await read('rotationRequests'),seed.rotationRequests);
 assert.equal((await read('marshalSessions')).other.activeLock,undefined);
 assert.equal((await read('raceModes')).paused,true);
 console.log(mode,'only SS2 cleared');
 await phone.ref('stageLocks/'+id+'/SS1').set(lock);
 const result={runId:lock.runId,status:'finish',source:'timer',marshalName:'Test Marshal',at:1000,ms:1234};
 await phone.ref('events/'+id+'/results/D1/0').set(result);
 await phone.ref('stageLocks/'+id+'/SS1').remove();
 await phone.ref('marshalSessions/'+id+'/phone/activeLock').remove();
 await assertFails(phone.ref('stageLocks/'+id+'/SS1').set({...lock,runId:'run-1700000000002-new'}));
 console.log(mode,'finish saved; new start denied');
 if(mode==='A'){
 global.confirm=()=>true;
 const after=await SSReset.reset({...opts,switchToken:'new'});
 expected=after.raceModes;
 assert.ok(expected.paused&&expected.mode==='B');
 assert.equal((await read('marshalAccessControl')).token,'new');
 await assertFails(db.ref('stageLocks/'+id+'/SS2').set({...fake,resetId:after.ssResets.SS2.id,runId:'run-1700000000003-new'}));
 }
 const final=await SSReset.setPause({...opts,expected,paused:false});
 assert.equal(final.paused,false);
 const events=await read('events');
 assert.deepEqual(events,{...event,results:{...event.results,D1:[result]}});
 const mark=(await read('ssResets')).SS2.id;
 await db.ref('stageLocks/'+id+'/SS2').set({...fake,resetId:mark,runId:'run-1700000000003-new'});
 modeRef.off();console.log(mode,'Main resume and new START passed; event, saved results and order verified');
 }
 }finally{await env.cleanup()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
