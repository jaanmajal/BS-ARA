// Experimental. Only Main issues a visit. A driver's run lock cannot release it.
(function(root){
 'use strict';
 const pathFor=(event,s)=>'marshalStageReservations/'+event+'/SS'+(Number(s)+1);
 function valid(row,event,s,uid,session,d,v){
  return !!(row&&row.status==='active'&&row.reservationId&&row.eventId===event&&row.stageIndex===s&&row.authUid===uid&&row.sessionId===session&&row.drivers?.[d]===true&&root.BSARA_REPLAY.sameVisit({...row,driverId:d},v));
 }
 async function refresh({db,eventId,stageIndex,authUid,sessionId,driverId}){
  const store=root.BSARA_OFFLINE_STORE,local=await store.getReservation(eventId,stageIndex);
  const remote=(await db.ref(pathFor(eventId,stageIndex)).get()).val();
  if(local&&local.reservationId!==remote?.reservationId)await store.clearReservation(eventId,stageIndex,local.reservationId);
  if(!remote)return null;
  const v=(await db.ref('events/'+eventId).get()).val();
  if(!valid(remote,eventId,stageIndex,authUid,sessionId,driverId,v))throw Error('SS reserved for a different assignment or session.');
  await store.saveReservation(remote);
  return remote;
 }
 function issue(current,candidate){
  if(current||!candidate?.order?.length||!candidate.sessionId||!candidate.authUid||!candidate.reservationId)return;
  if(!Object.keys(candidate.drivers||{}).length||Object.keys(candidate.drivers).some(d=>!candidate.order.includes(d)))return;
  return candidate;
 }
 function complete(v,row,summary){
  return !!(summary&&summary.reservationId===row.reservationId&&summary.sessionId===row.sessionId&&!summary.pending&&!summary.conflicts&&
   Object.keys(row.drivers).every(d=>{
    const r=v.results?.[d]?.[row.stageIndex];
    return r&&r.runId===summary.runs?.[d]&&['finish','dns','dnf'].includes(r.status)&&root.BSARA_REPLAY.sameVisit({...row,driverId:d},v)
   }));
 }
 root.BSARA_MARSHAL_RESERVATIONS=Object.freeze({valid,refresh,issue,complete,pathFor});
})(globalThis);
