const test=require('node:test'),assert=require('node:assert/strict');
require('../mobile/ss-reset.js');
const run={driverId:'d',runId:'run-1700000000000-old',authUid:'m'};
function fixture(){
 return {events:{cutoffs:[60000,60000],groupRotationV28:{enabled:true,phase:'RACING'},results:{}},
  raceModes:{mode:'A',version:0,paused:true,pauseId:'hold',finishing:{SS1:{...run}}},
  stageLocks:{SS1:{...run}},marshalSessions:{m:{activeLock:{stageName:'SS1',...run}}},controlSessions:{activeSessionId:'owner'}};
}
const args={session:'owner',uid:'organiser',id:'race',stage:'SS1',valid:()=>true};
function fake(s){
 return {ref:path=>({get:async()=>({val:()=>structuredClone(s[path.split('/')[0]]||null)}),update:async()=>assert.fail('Unexpected write')})}
}
for(const change of ['lock','saved','pending','owner','resumed']){
 test('Main cancels review when '+change+' changes',async()=>{
  const s=fixture();
  global.prompt=()=>{
   if(change==='lock')s.stageLocks.SS1.runId='run-1700000000001-new';
   if(change==='saved')s.events.results.d=[{runId:run.runId}];
   if(change==='pending')s.marshalSyncStatus={m:{pending:1}};
   if(change==='owner')s.controlSessions.activeSessionId='another';
   if(change==='resumed')s.raceModes.paused=false;
   return 'SS1';
  };
  await assert.rejects(SSReset.reset({...args,db:fake(s)}),/changed|Pending|active Main|Verify Main/);
 });
}
test('Orphaned pointer can be cleared with no stage lock',()=>{
 const s=fixture();delete s.stageLocks.SS1;
 const {patch}=SSReset.prepare(s,args);
 assert.deepEqual(Object.keys(patch).sort(),['marshalSessions/race/m/activeLock','ssResets/race/SS1']);
 delete s.marshalSessions.m.activeLock;
 assert.ok(SSReset.waiting(s).length);
 s.ssResets={SS1:patch['ssResets/race/SS1']};
 assert.deepEqual(SSReset.waiting(s),[]);
 s.raceModes.pauseId='changed';
 assert.ok(SSReset.waiting(s).length);
});
test('new reported sync during switch confirmation aborts switch',async()=>{
 const s=fixture();s.marshalSessions={};s.stageLocks={};s.events.results.d=[{runId:run.runId}];
 global.confirm=()=>{s.marshalSyncStatus={m:{pending:1}};return true};
 await assert.rejects(SSReset.reset({...args,stage:null,switchToken:'new',db:fake(s)}),/pending marshal sync/);
});
test('no reset of running drivers from phones or emergency reset while paused',()=>{
 for(const change of [{phone:true},{stage:null}])assert.throws(()=>SSReset.prepare(fixture(),{...args,...change}),/Paused/);
});
test('80 drivers, 10 groups, 20 SS keep results, penalties and official order across the paused switch',()=>{
 const s=fixture();s.events.cutoffs=Array(20).fill(60000);
 const e=s.events,p=e.groupRotationV28;e.drivers={};e.penalties={};p.orders={};p.groups={};p.stageOwners={};s.raceModes.finishing={};s.stageLocks={};s.marshalSessions={};
 for(let i=0;i<10;i++){
  const g='G'+i,ss='SS'+(i+1),order=Array.from({length:8},(_,j)=>'D'+(i*8+j));
  p.groups[g]={currentStage:ss,status:'RACING',members:order};p.stageOwners[ss]=g;
  p.orders[g]={[ss]:{order,drawId:g+'first'}};
  order.forEach((d,j)=>{e.drivers[d]={name:d};if(j<3){e.results[d]={[i]:{status:'finish',ms:555}};e.penalties[d]={[i]:[{count:1}]}}});
  const driverId=order[3],runId='run-1700000000000-'+i;
  s.raceModes.finishing[ss]={driverId,runId};
  s.stageLocks[ss]={driverId,runId};
 }
 const opts={...args,stage:null,switchToken:'new'};
 assert.throws(()=>SSReset.prepare(s,opts),/Waiting/);
 for(const [ss,l] of Object.entries(s.stageLocks)){
  delete s.stageLocks[ss];assert.throws(()=>SSReset.prepare(s,opts),/result unconfirmed/);
  e.results[l.driverId]={[Number(ss.slice(2))-1]:{runId:l.runId,status:'finish',ms:456}};
 }
 const saved=structuredClone(e),{patch}=SSReset.prepare(s,opts);
 assert.equal(patch['raceModes/race'].paused,true);assert.equal(patch['raceModes/race'].mode,'B');
 assert.equal(Object.keys(patch).some(k=>k.startsWith('events/')),false);
 assert.deepEqual(s.events,saved);
});
