'use strict';
const {timingSafeEqual}=require('node:crypto');
function stable(value){
 if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
 return JSON.stringify(value);
}
async function checkLimit(ref,now){
 const snap=await ref.get(),state=snap.val();
 if(state?.lockedUntil&&Number(state.lockedUntil)>now)throw Error('Too many incorrect PIN attempts. Stage unlock is temporarily rate-limited.');
}
async function recordFailure(ref,now,max,lockMs){
 const tx=await ref.transaction(current=>{
  const fresh=!current||!Number(current.windowStart)||now-Number(current.windowStart)>600000;
  const windowStart=fresh?now:Number(current.windowStart);
  const failures=(fresh?0:Number(current.failures)||0)+1;
  return {windowStart,failures,lockedUntil:failures>=max?now+lockMs:0};
 },undefined,false);
 if(!tx.committed)throw Error('Could not record PIN attempt. Retry after reconnecting.');
}
async function clearFailures(ref,now){
 await ref.set({windowStart:now,failures:0,lockedUntil:0});
}
module.exports=async function unlockStage(db,actor,body,pinSecret){
 const id=body?.event,stage=body?.stage,pin=body?.pin;
 if(typeof id!=='string'||!/^[A-Za-z0-9-]{1,80}$/.test(id)||typeof stage!=='string'||!/^SS(?:[1-9]|1[0-9]|20)$/.test(stage))throw Error('Invalid event or stage.');
 if(typeof pinSecret!=='string'||!/^\d{6}$/.test(pinSecret))throw Error('Stage unlock secret is not configured. Contact the organiser.');
 if(typeof pin!=='string'||!/^\d{6}$/.test(pin))throw Error('Enter the six-digit organiser PIN.');
 if(!actor?.admin&&!actor?.anonymous)throw Error('Authorised organiser or Marshal session required.');
 const base='events/'+id;
 const [eventSnap,accessSnap,sessionSnap]=await Promise.all([
  db.ref(base).get(),db.ref('marshalAccessControl/'+id).get(),
  actor.anonymous?db.ref('marshalSessions/'+id+'/'+actor.uid).get():Promise.resolve(null)
 ]);
 const event=eventSnap.val(),access=accessSnap.val(),session=sessionSnap?.val();
 if(!event)throw Error('Event unavailable.');
 if(event.planCFreeze484||event.planCPrimary47?.active===true)throw Error('Plan C handover is active. Online stage unlock is blocked.');
 if(actor.anonymous&&(!access?.enabled||!session?.enabled||!access.token||session.token!==access.token||
   !session.marshalSessionId||event.marshalFinishedAt&&Date.now()>=Number(event.marshalFinishedAt)+86400000))throw Error('Marshal access is closed or expired.');
 const now=Date.now(),globalRef=db.ref('stageUnlockAttempts/'+id+'/global');
 const userRef=db.ref('stageUnlockAttempts/'+id+'/'+actor.uid);
 await checkLimit(globalRef,now);
 if(actor.anonymous)await checkLimit(userRef,now);
 const a=Buffer.from(pin),b=Buffer.from(pinSecret);
 if(a.length!==b.length||!timingSafeEqual(a,b)){
  await recordFailure(globalRef,now,30,600000);
  if(actor.anonymous)await recordFailure(userRef,now,10,900000);
  throw Error('Incorrect organiser PIN. Stage remains locked.');
 }
 await clearFailures(globalRef,now);
 if(actor.anonymous)await clearFailures(userRef,now);
 const lockRef=db.ref('stageLocks/'+id+'/'+stage),lock=(await lockRef.get()).val();
 const expected=body.expectedLock;
 const clearPointer=async target=>{
  if(!target?.authUid)return;
  const activeRef=db.ref('marshalSessions/'+id+'/'+target.authUid+'/activeLock');
  await activeRef.transaction(current=>{
   if(current&&String(current.runId||'')===String(target.runId||'')&&
     String(current.stageName||'')===stage&&String(current.driverId||'')===String(target.driverId||'')&&
     String(current.marshalSessionId||'')===String(target.marshalSessionId||''))return null;
   return;
  },undefined,false);
 };
 if(!lock){
  if(expected)await clearPointer(expected);
  return {unlocked:true,alreadyUnlocked:true,resultPreserved:false};
 }
 if(!expected||stable(expected)!==stable(lock))throw Error('Stage lock changed. Refresh the stage owner and retry.');
 const stageIndex=Number(stage.slice(2))-1;
 const saved=event.results?.[String(lock.driverId)]?.[stageIndex];
 const resultPreserved=!!(saved&&['finish','dnf','dns'].includes(String(saved.status||'').toLowerCase())&&
   (!lock.runId||String(saved.runId||'')===String(lock.runId)));
 const tx=await lockRef.transaction(current=>stable(current)===stable(expected)?null:undefined,undefined,false);
 if(!tx.committed)throw Error('Stage lock changed during unlock. Nothing was deleted.');
 await clearPointer(lock);
 return {unlocked:true,alreadyUnlocked:false,resultPreserved};
};
