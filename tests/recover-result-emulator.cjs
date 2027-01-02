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
 const second=env.authenticatedContext('other',{firebase:{sign_in_provider:'anonymous'}}).database();
require('../bs28-sync.js');require('../mobile/marshal-replay.js');
require('../bs28-scoring.js');global.BS28=require('../bs28-core.js');
require('../mobile/recover-result.js');
for(const assignment of ['manual','random'])for(const timing of ['before','after','priorRecord'])for(const partial of [false,true]){
const mode='A',hold=assignment+timing+partial;

 const id='race'+mode+hold,session='main',valid=()=>true;
 const opts={id,db,uid,session,valid},initial={mode,version:0};
 const lock={stage:'SS1',status:'running',driverId:'D1',authUid:'phone',marshalSessionId:'one',eventId:id,runId:'run-1700000000000-abc'};
 const fake={...lock,stage:'SS2',driverId:'D2',authUid:'other',marshalSessionId:'two',runId:'run-1700000000001-def'};
 const plan={enabled:true,phase:'RACING',stages:{SS1:{included:true,open:true}},groups:{G:{status:'RACING',currentStage:'SS1',visitIndex:1,members:{D1:true}}},stageOwners:{SS1:'G'},orders:{G:{SS1:{drawId:'original',order:['D1'],drivers:{D1:true}}}},processedRequests:{prior:{status:'accepted',groupId:'G',stage:'SS1'}}};
 const event={drivers:{D1:{name:'One'},D2:{name:'Two'},D3:{name:'Three'}},cutoffs:[60000,60000],results:{D3:[{ms:990}]},penalties:{D3:[[{count:1}]]},groupRotationV28:plan};
 const seed={events:event,raceModes:initial,controlSessions:{activeSessionId:session,runActive:false},marshalAccessControl:{enabled:true,token:'old'},marshalSessions:{phone:{enabled:true,token:'old',marshalSessionId:'one',activeLock:{...lock,stageKey:'0',stageName:'SS1'}},other:{enabled:true,token:'old',marshalSessionId:'two',activeLock:{...fake,stageKey:'1',stageName:'SS2'}}},stageLocks:{SS1:lock,SS2:fake},rotationRequests:{G:{requestId:'prior',groupId:'G',destination:'SS1',visitIndex:1,authUid:'phone',sessionId:'one',epoch:'',status:'accepted',requestedAt:100,decidedAt:110}}};
 const label=mode+(hold?' paused':' racing');
 plan.groups.G.members.D3=true;plan.orders.G.SS1.order=['D3','D1'];plan.orders.G.SS1.drivers.D3=true;
 plan.stages.SS2={included:true,open:true};plan.stageOwners.SS2='H';
 plan.groups.H={...plan.groups.G,currentStage:'SS2',members:{D2:true,D4:true}};
 plan.orders.H={SS2:{drawId:'drawH',order:['D2','D4'],drivers:{D2:true,D4:true}}};
 event.drivers.D4={name:'Four'};
 plan.processedRequests.second={status:'accepted',groupId:'H',stage:'SS2'};
 seed.rotationRequests.H={...seed.rotationRequests.G,groupId:'H',destination:'SS2',authUid:'other',sessionId:'two',requestId:'second'};
 plan.assignmentMode=assignment;event.scoringFormat='classic_bs';
if(partial)event.penalties.D2=[null,[{ruleId:'touch',name:'Touch',count:1,points:15,id:'original',at:10}]];
delete seed.stageLocks;delete seed.marshalSessions.phone.activeLock;delete seed.marshalSessions.other.activeLock;
 await env.withSecurityRulesDisabled(c=>c.database().ref().update(Object.fromEntries(Object.entries(seed).map(([k,v])=>[k+'/'+id,v]))));
 const read=async k=>(await db.ref(k+'/'+id).get()).val();
 const modeRef=db.ref('raceModes/'+id);modeRef.on('value',()=>{});await modeRef.get();
 const link=(client,yes)=>new Promise(resolve=>{const r=client.ref('.info/connected');function cb(s){if(s.val()===yes){r.off('value',cb);resolve()}}r.on('value',cb)});
global.confirm=()=>true;
async function change(){
 await SSReset.setPause({...opts,expected:initial,paused:true});
 const out=await SSReset.reset({...opts,switchToken:'new'});
 assert.ok(out.raceModes.paused&&out.raceModes.mode==='B');
 return out;
}
if(timing==='after'){
 const out=await change();
 await env.withSecurityRulesDisabled(c=>c.database().ref().update({
  ['marshalSessions/'+id+'/other']:{token:'new',enabled:true,marshalSessionId:'two'},
  ['rotationRequests/'+id+'/H']:seed.rotationRequests.H}));
 await SSReset.setPause({...opts,expected:out.raceModes,paused:false});
 fake.resetId=out.ssResets.SS2.id;
}
second.goOnline();await link(second,true);
await second.ref('stageLocks/'+id+'/SS2').set(fake);
await second.ref('marshalSessions/'+id+'/other/activeLock').set({stageName:'SS2',stageKey:'1',driverId:'D2',runId:fake.runId,authUid:'other',marshalSessionId:'two',updatedAt:Date.now()});
second.goOffline();await link(second,false);
const dbRef=db.ref('events/'+id);dbRef.on('value',()=>{});await dbRef.get();
if(timing==='priorRecord'){
 // Simulate a historical, already released attempt with a phone-only record.
 await env.withSecurityRulesDisabled(c=>c.database().ref().update({['stageLocks/'+id+'/SS2']:null,['marshalSessions/'+id+'/other/activeLock']:null}));
 await change();await submit();
 const done=await read('events');
 assert.deepEqual(done.groupRotationV28,plan);assert.deepEqual(done.results.D3,event.results.D3);
 assert.equal(done.results.D2[1].ms,12345);assert.equal(done.results.D2[1].recoveryLocked,false);
 assert.equal(done.penalties.D2[1].reduce((n,p)=>n+p.count,0),2);
 if(partial)assert.deepEqual(done.penalties.D2[1][0],event.penalties.D2[1][0]);
 assert.equal(await read('stageLocks'),null);
 second.goOnline();await link(second,true);
 await assertFails(second.ref('events/'+id+'/results/D2/1').set({runId:fake.runId,ms:456}));
 assert.deepEqual(await read('events'),done);
 modeRef.off();dbRef.off();console.log(assignment,timing,partial?'partial':'empty','PASS');continue;
}
if(timing==='before')await SSReset.setPause({...opts,expected:initial,paused:true});
const lockStill=async()=>assert.deepEqual((await read('stageLocks')).SS2,fake);
const equal=(a,b)=>require('util').isDeepStrictEqual(a,b);
const args={...opts,i:1,d:'D2',record:{ms:12345,status:'finish',at:1,runId:'manual-1'},items:[{ruleId:'touch',name:'Touch',count:2,points:15,id:'m',at:11}],equal,reviewed:()=>true,approve:()=>true};
const recover=extra=>MarshalRecovery.recover({...args,...extra});
assert.equal(await recover({approve:()=>false}),false);await lockStill();
await assert.rejects(recover({d:'D4'}),/Different driver/);
if(partial)await assert.rejects(recover({items:[]}),/saved penalties/);
const failing=(phase)=>({ref:path=>{
 const r=db.ref(path);
 if(!path&&phase==='unlock')return {update:async()=>{throw Error('offline')}};
 if(path==='events/'+id){
 let committed=false;
 return {get:async()=>{if(committed&&phase==='read')throw Error('read interrupted');return r.get()},
 transaction:async(...args)=>{if(phase==='save')throw Error('save interrupted');const tx=await r.transaction(...args);committed=true;return tx}};
 }
 return r;
}});
await assert.rejects(recover({db:failing('save')}),/save interrupted/);
await lockStill();assert.equal((await read('events')).results.D2,undefined);
async function submit(){
const noop=()=>{},yes=()=>true,els={},$=k=>k==='raceModalBackdrop'?null:els[k]??={value:k==='manualStatus'?'finish':''};
let msg='',data=await read('events');
const ctx={MarshalRecovery,manualReviewBusy:false,controlSessionId:session,auth:{currentUser:{uid}},clearRaceBusy:false,emergencyResetInProgress:false,confirm:()=>true,$,data,BS28_SCORING,window:{BS28},BS28_SYNC,app:{database:()=>db},dbRef,online:true,connectedToServer:true,navigator:{onLine:true},controlSessionOwner:true,requireAdmin:yes,bs28OfficialScoreStage:yes,manualSelectedStage:()=>1,manualSelectedDriver:()=>'D2',manualPenaltyDraft:{touch:2},pending:[],running:null,pendingRun:null,gateTotalForStage:()=>10,readManualDuration:()=>12345,stageRules:()=>[{id:'touch',name:'Touch',points:15}],result:(d,i)=>data.results?.[d]?.[i]||null,appliedPenalties:(d,i)=>data.penalties?.[d]?.[i]||[],clone:structuredClone,activeEventId:()=>id,correctionSnapshotHTML:noop,showRaceModal:yes,normalizeData:x=>x,recordHistory:noop,persist:noop,clearSavedManualEntry:noop,bs28Schedule:noop,renderManualInputPanel:noop,alert:x=>msg=x,queueEventId:p=>p.eventId,savePendingQueue:yes,updateSafetyStatus:noop,serial:f=>f(),sameEvent:yes,checkRaceRestartBeforeSync:yes,refreshFromServerIfSafe:noop,removePendingIfMatches:noop,showConnectionToast:noop,setMsg:x=>msg=x};
const html=require('fs').readFileSync(__dirname+'/../index.html','utf8');
const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const line=a=>html.split('\n').find(l=>l.startsWith(a));
await require('vm').runInNewContext([line('function stableStringify('),line('const sameValue='),section('function manualStageRoster(', 'function drawOrderState('),section('async function runRecovery(', '// Team registration'),"$('recoverResult').onclick()"].join('\n'),ctx);
assert.match($('recoveryStatus').textContent,/Firebase confirmed/,msg||$('recoveryStatus').textContent);
}
if(assignment==='manual'){
 await assert.rejects(recover({db:failing(partial?'read':'unlock')}),/read interrupted|Release unconfirmed/);
 await lockStill();assert.equal((await read('events')).results.D2[1].runId,fake.runId);
 // Reconnect with pending writes while the recovery is saved but SS2 is still locked.
 const snapshot=await read('events');
 const target=second.ref('events/'+id);
 const stale={source:'timer',ms:9999,status:'finish',at:22,runId:fake.runId,marshalName:'Two'};
 const extras=[{...args.items[0],count:3}];
 const queued=[
  assertFails(target.child('penalties/D2/1').set(extras)),
  assertFails(target.child('results/D2/1').set(stale)),
  assertFails(target.update({'results/D2/1':stale,'penalties/D2/1':extras})),
  assertFails(target.child('penalties/D2/1').remove()),
  assertFails(target.child('results/D2/1').remove())
 ];
 second.goOnline();await link(second,true);await Promise.all(queued);
 assert.deepEqual(await read('events'),snapshot);await lockStill();
 await recover({retry:true});
}else await submit();
const saved=await read('events');
assert.deepEqual(saved.groupRotationV28,plan);assert.deepEqual(saved.results.D3,event.results.D3);
assert.deepEqual(saved.penalties.D3,event.penalties.D3);
const row={driverId:'D2',stageIndex:1,epoch:'',runId:fake.runId,result:{runId:fake.runId,ms:12345,status:'finish'},penalties:args.items};
assert.ok(BSARA_REPLAY.matchesRecovery(row,saved));
assert.ok(!BSARA_REPLAY.matchesRecovery({...row,penalties:[]},saved));
assert.ok(!BSARA_REPLAY.matchesRecovery({...row,result:{...row.result,ms:9999}},saved));
assert.equal(saved.results.D2[1].ms,12345);assert.equal(saved.results.D2[1].runId,fake.runId);
assert.equal(saved.penalties.D2[1].reduce((a,p)=>a+p.count,0),2);
if(partial)assert.deepEqual(saved.penalties.D2[1][0],event.penalties.D2[1][0]);
assert.equal(await read('stageLocks'),null);assert.equal((await read('marshalSessions')).other.activeLock,undefined);
await assert.rejects(recover({}),/already exists/);
second.goOnline();await link(second,true);
await assertFails(second.ref('events/'+id+'/results/D2/1').set({status:'finish',ms:14567,runId:fake.runId,source:'timer',at:1,marshalName:'Two'}));
if(timing==='before')await SSReset.reset({...opts,switchToken:'new'});
assert.deepEqual(await read('events'),saved);
 // Check Main's correction authority on this disposable event.
 await dbRef.update({'results/D2/1/corrected':true,'results/D2/1/ms':12346,'penalties/D2/1/0/count':4});
 const corrected=await read('events');
 assert.equal(corrected.results.D2[1].ms,12346);
 assert.equal(corrected.penalties.D2[1][0].count,4);
 assert.deepEqual(corrected.groupRotationV28,plan);
 console.log(assignment,timing,partial?'partial':'empty','PASS');
modeRef.off();dbRef.off();
}
}finally{await env.cleanup()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
