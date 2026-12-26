/* BS-ARA Marshal SS Reservation Service v1
   A marshal reserves one complete SS while online at base, then may record
   only the pre-authorised driver roster offline. Firebase remains the
   authoritative reservation owner; local IndexedDB is a durable cache.
*/
(function(root){
 'use strict';
 const pathFor=(eventId,stageIndex)=>'marshalStageReservations/'+eventId+'/'+Number(stageIndex);
 const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
 function randomId(){
  return root.crypto?.randomUUID?root.crypto.randomUUID():
   'ssr-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
 }
 function validate(eventId,stageIndex,drivers,authUid,sessionId){
  if(!/^[a-zA-Z0-9-]{1,80}$/.test(String(eventId||'')))throw new Error('Invalid Event ID for SS reservation.');
  if(!Number.isInteger(Number(stageIndex))||Number(stageIndex)<0||Number(stageIndex)>19)throw new Error('Invalid SS reservation index.');
  if(!authUid||!sessionId)throw new Error('Verified Marshal identity is required before reserving an SS.');
  const allowed={};
  for(const id of [...new Set((drivers||[]).map(String))]){
   if(!id||id.length>120)throw new Error('Invalid driver in SS reservation roster.');
   allowed[id]=true;
  }
  if(!Object.keys(allowed).length)throw new Error('Cannot reserve an SS without an assigned driver roster.');
  return allowed;
 }
 async function reserve(args){
  const {db,eventId,stageIndex,authUid,sessionId,marshalName}=args||{};
  if(!db||typeof db.ref!=='function')throw new Error('Firebase database is unavailable.');
  const drivers=validate(eventId,stageIndex,args.driverIds,authUid,sessionId);
  const ref=db.ref(pathFor(eventId,stageIndex));
  const existing=(await ref.get()).val();
  if(existing){
   if(existing.status!=='active'||existing.authUid!==authUid||existing.sessionId!==sessionId)
    throw new Error('This SS is already reserved by another Marshal or is awaiting organiser release.');
   const existingIds=Object.keys(existing.drivers||{}).filter(id=>existing.drivers[id]===true).sort();
   const requested=Object.keys(drivers).sort();
   if(JSON.stringify(existingIds)!==JSON.stringify(requested))
    throw new Error('The assigned SS roster changed after reservation. Ask Main Control to reconcile it.');
   await root.BSARA_OFFLINE_STORE.saveReservation(existing);
   return existing;
  }
  const reservationId=randomId(),now=Date.now();
  const proposed={
   eventId:String(eventId),stageIndex:Number(stageIndex),stageName:'SS'+(Number(stageIndex)+1),
   reservationId,authUid:String(authUid),sessionId:String(sessionId),
   marshalName:String(marshalName||'').slice(0,60),drivers,
   status:'active',createdAt:now,updatedAt:now,version:1
  };
  const tx=await ref.transaction(current=>{
   if(current==null)return proposed;
   if(current.status==='active'&&current.authUid===authUid&&current.sessionId===sessionId&&current.reservationId===reservationId)return current;
   return;
  },undefined,false);
  const saved=tx.snapshot?.val();
  if(!tx.committed||!saved||saved.reservationId!==reservationId){
   throw new Error('Another Marshal reserved this SS first. No local reservation was created.');
  }
  await root.BSARA_OFFLINE_STORE.saveReservation(saved);
  return saved;
 }
 async function refresh(args){
  const {db,eventId,stageIndex,authUid,sessionId}=args||{};
  const local=await root.BSARA_OFFLINE_STORE.getReservation(eventId,stageIndex);
  if(!db||typeof db.ref!=='function')return local;
  const remote=(await db.ref(pathFor(eventId,stageIndex)).get()).val();
  if(!remote||remote.status!=='active'||remote.authUid!==authUid||remote.sessionId!==sessionId)
   throw new Error('The online SS reservation is missing, closed or belongs to another Marshal.');
  if(local&&local.reservationId!==remote.reservationId)
   throw new Error('Local and Firebase SS reservations do not match. Stop and contact Main Control.');
  await root.BSARA_OFFLINE_STORE.saveReservation(remote);
  return remote;
 }
 async function getLocal(eventId,stageIndex,authUid,sessionId,driverId){
  const row=await root.BSARA_OFFLINE_STORE.getReservation(eventId,stageIndex);
  if(!row||row.status!=='active'||row.authUid!==authUid||row.sessionId!==sessionId||row.drivers?.[String(driverId)]!==true)return null;
  return row;
 }
 async function canRelease(eventId,stageIndex,reservationId){
  const row=await root.BSARA_OFFLINE_STORE.getReservation(eventId,stageIndex);
  if(!row||row.reservationId!==reservationId||row.status!=='active')return false;
  const results=await root.BSARA_OFFLINE_STORE.listAll(eventId);
  return Object.keys(row.drivers||{}).every(id=>results.some(item=>item.driverId===id&&item.stageIndex===Number(stageIndex)&&item.status==='synced'));
 }
 root.BSARA_MARSHAL_RESERVATIONS=Object.freeze({reserve,refresh,getLocal,canRelease,pathFor});
})(window);
