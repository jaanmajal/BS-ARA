'use strict';
const assert=require('node:assert/strict');
const unlock=require('../operations/unlock.cjs');
function fakeDb(seed){
 const root=structuredClone(seed);
 const ref=path=>({
  get:async()=>({val:()=>path.split('/').reduce((x,k)=>x?.[k],root)??null}),
  transaction:async fn=>{
   const keys=path.split('/'),last=keys.pop(),parent=keys.reduce((x,k)=>x?.[k],root);
   const old=parent?.[last],next=fn(structuredClone(old??null));
   if(next===undefined)return {committed:false};
   if(parent)parent[last]=next;
   return {committed:true};
  }
 });
 return {ref,root};
}
(async()=>{
 const id='E',stage='SS1',uid='marshal-1',sessionId='session-1';
 const lock={status:'running',eventId:id,stage,authUid:uid,marshalSessionId:sessionId,driverId:'D1',runId:'RUN-1'};
 const active={stageName:stage,stageKey:'0',authUid:uid,marshalSessionId:sessionId,driverId:'D1',runId:'RUN-1'};
 const seed={events:{E:{drivers:{D1:{}},cutoffs:[60000],results:{D1:{0:{runId:'RUN-1',status:'finish'}}}}},marshalAccessControl:{E:{enabled:true,token:'t'}},marshalSessions:{E:{[uid]:{enabled:true,token:'t',marshalSessionId:sessionId,activeLock:active}}},stageLocks:{E:{SS1:lock}}};
 const actor={uid,anonymous:true};
 const body={event:id,stage,pin:'654321',expectedLock:lock};
 {
  const db=fakeDb(seed);
  await assert.rejects(unlock(db,actor,body,'123456'),/Incorrect organiser PIN/);
  assert.deepEqual(db.root.stageLocks.E.SS1,lock);
 }
 {
  const db=fakeDb(seed);
  const out=await unlock(db,actor,body,'654321');
  assert.equal(out.unlocked,true);assert.equal(out.resultPreserved,true);
  assert.equal(db.root.stageLocks.E.SS1,null);
  assert.equal(db.root.marshalSessions.E[uid].activeLock,null);
  assert.equal(db.root.events.E.results.D1[0].runId,'RUN-1');
 }
 {
  const db=fakeDb({...seed,events:{E:{...seed.events.E,planCPrimary47:{active:true}}}});
  await assert.rejects(unlock(db,actor,body,'654321'),/Plan C handover/);
  assert.deepEqual(db.root.stageLocks.E.SS1,lock);
 }
 {
  const db=fakeDb({...seed,marshalAccessControl:{E:{enabled:false,token:'t'}}});
  await assert.rejects(unlock(db,actor,body,'654321'),/closed or expired/);
  assert.deepEqual(db.root.stageLocks.E.SS1,lock);
 }
 {
  const db=fakeDb(seed);
  await assert.rejects(unlock(db,actor,{...body,expectedLock:{...lock,runId:'OTHER'}},'654321'),/Stage lock changed/);
  assert.deepEqual(db.root.stageLocks.E.SS1,lock);
 }
 console.log('PASS trusted stage unlock: wrong PIN, exact-run deletion, saved-result preservation, Plan C freeze and disabled Marshal guard');
})().catch(e=>{console.error(e);process.exitCode=1});
