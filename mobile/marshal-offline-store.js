/* BS-ARA Marshal Offline Store v1
   Durable IndexedDB outbox. No Firebase access and no race/scoring logic.
   Acknowledgement is explicit: only a verified server receipt may mark a result synced.
*/
(function(root){
 'use strict';
 const DB_NAME='bsara-marshal-offline-v1';
 const DB_VERSION=2;
 const RESULT_STORE='results';
 const META_STORE='meta';
 const RESERVATION_STORE='reservations';
 let opening=null;

 function requestResult(request){
  return new Promise((resolve,reject)=>{
   request.onsuccess=()=>resolve(request.result);
   request.onerror=()=>reject(request.error||new Error('IndexedDB request failed'));
  });
 }
 function transactionDone(tx){
  return new Promise((resolve,reject)=>{
   tx.oncomplete=()=>resolve();
   tx.onerror=()=>reject(tx.error||new Error('IndexedDB transaction failed'));
   tx.onabort=()=>reject(tx.error||new Error('IndexedDB transaction aborted'));
  });
 }
 function open(){
  if(!('indexedDB' in root))return Promise.reject(new Error('IndexedDB is unavailable in this browser.'));
  if(opening)return opening;
  opening=new Promise((resolve,reject)=>{
   const req=root.indexedDB.open(DB_NAME,DB_VERSION);
   req.onupgradeneeded=()=>{
    const db=req.result;
    if(!db.objectStoreNames.contains(RESULT_STORE)){
     const store=db.createObjectStore(RESULT_STORE,{keyPath:'id'});
     store.createIndex('byEventStatus',['eventId','status'],{unique:false});
     store.createIndex('byEventStage',['eventId','stageIndex'],{unique:false});
    }
    if(!db.objectStoreNames.contains(META_STORE))db.createObjectStore(META_STORE,{keyPath:'key'});
    if(!db.objectStoreNames.contains(RESERVATION_STORE))db.createObjectStore(RESERVATION_STORE,{keyPath:'id'});
   };
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{opening=null;db.close()};resolve(db)};
   req.onerror=()=>reject(req.error||new Error('Could not open local result storage.'));
   req.onblocked=()=>reject(new Error('Local result storage upgrade is blocked by another open Marshal tab.'));
  }).catch(error=>{opening=null;throw error});
  return opening;
 }
 function validate(record){
  if(!record||typeof record!=='object')throw new Error('A result record is required.');
  const eventId=String(record.eventId||'').trim();
  const driverId=String(record.driverId||'').trim();
  const stageIndex=Number(record.stageIndex);
  const runId=String(record.runId||'').trim();
  if(!/^[a-zA-Z0-9-]{1,80}$/.test(eventId))throw new Error('Invalid Event ID.');
  if(!driverId||driverId.length>120)throw new Error('Invalid driver ID.');
  if(!Number.isInteger(stageIndex)||stageIndex<0||stageIndex>19)throw new Error('Invalid SS index.');
  if(!runId||runId.length>160)throw new Error('A unique run ID is required.');
  if(!record.result||!['finish','dnf','dns'].includes(String(record.result.status||'')))throw new Error('Invalid result status.');
  if(!Number.isFinite(Number(record.result.at)))throw new Error('Result timestamp is missing.');
  return {eventId,driverId,stageIndex,runId};
 }
 function clone(value){return value==null?value:JSON.parse(JSON.stringify(value))}
 async function putPending(record){
  const fields=validate(record),id=[fields.eventId,fields.stageIndex,fields.driverId,fields.runId].join('|');
  const db=await open(),tx=db.transaction(RESULT_STORE,'readwrite'),done=transactionDone(tx),store=tx.objectStore(RESULT_STORE);
  const existing=await requestResult(store.get(id));
  const payload=clone(record.result);
  const extra={schema:3,...(record.sharedRequestId?{sharedRequestId:record.sharedRequestId,offlineStart:record.offlineStart||0}:{}),...(record.resetId?{resetId:record.resetId}:{}),order:clone(record.order||[]),penalties:clone(record.penalties||[]),authUid:record.authUid,sessionId:record.sessionId,
   reservationId:record.reservationId||'',groupId:record.groupId||'',drawId:record.drawId||'',epoch:record.epoch||'',
   marshalName:payload.marshalName||'',savedAt:payload.at};
  if(!extra.authUid||!extra.sessionId||payload.runId!==fields.runId||!Array.isArray(extra.penalties)){
   await done;throw Error('Missing run identity, session or penalties.');
  }
  if(existing){
   if(JSON.stringify(existing.result)!==JSON.stringify(payload)||Object.keys(extra).some(k=>JSON.stringify(extra[k])!==JSON.stringify(existing[k]))){
    await done;
    throw new Error('A different result already exists for this run. Preserve it for organiser review.');
   }
   await done;
   return {id,created:false,record:existing};
  }
  const now=Date.now(),saved={
   id,...fields,...extra,result:payload,status:'pending',
   createdAt:now,updatedAt:now,attempts:0
  };
  store.add(saved);
  await done;
  return {id,created:true,record:saved};
 }
 async function listPending(eventId){
  const db=await open(),tx=db.transaction(RESULT_STORE,'readonly'),done=transactionDone(tx),store=tx.objectStore(RESULT_STORE);
  const index=store.index('byEventStatus');
  const rows=await requestResult(index.getAll(IDBKeyRange.bound([String(eventId),'pending'],[String(eventId),'pending'])));
  await done;
  return rows.sort((a,b)=>a.createdAt-b.createdAt);
 }
 async function listAll(eventId){
  const db=await open(),tx=db.transaction(RESULT_STORE,'readonly'),done=transactionDone(tx),store=tx.objectStore(RESULT_STORE);
  const rows=await requestResult(store.index('byEventStage').getAll(IDBKeyRange.bound([String(eventId),0],[String(eventId),19])));
  await done;
  return rows.sort((a,b)=>a.stageIndex-b.stageIndex||a.createdAt-b.createdAt);
 }
 async function markAcknowledged(id,receipt){
  if(!receipt||receipt.verified!==true||!receipt.serverPath||!receipt.serverAt){
   throw new Error('A verified server receipt is required before acknowledging a result.');
  }
  const db=await open(),tx=db.transaction(RESULT_STORE,'readwrite'),done=transactionDone(tx),store=tx.objectStore(RESULT_STORE);
  const row=await requestResult(store.get(String(id)));
  if(!row){await done;throw new Error('Pending result was not found.');}
  if(row.status==='conflict'&&!receipt.director45){await done;throw new Error('A conflicted result cannot be acknowledged automatically.');}
  row.status='synced';row.updatedAt=Date.now();row.receipt={director45:receipt.director45||null,serverPath:String(receipt.serverPath),serverAt:Number(receipt.serverAt),verified:true};
  store.put(row);await done;return row;
 }
 // Preserve the full original row and the exact official comparison for export.
 async function keepFirebase(expected,official){
  const db=await open(),tx=db.transaction(RESULT_STORE,'readwrite'),done=transactionDone(tx),store=tx.objectStore(RESULT_STORE);
  const row=await requestResult(store.get(expected.id));
  if(row?.status!=='conflict'||JSON.stringify(row)!==JSON.stringify(expected)||!official?.result){
   await done;throw Error('Conflict changed. Nothing was archived.');
  }
  const at=Date.now();
  row.resolution={choice:'keep-firebase',official:clone(official),at};
  row.receipt={verified:true,serverPath:'events/'+row.eventId+'/results/'+row.driverId+'/'+row.stageIndex,
   serverAt:at,keptOfficial:true};
  row.status='synced';row.updatedAt=at;store.put(row);await done;
 }
 async function markConflict(id,reason){
  const db=await open(),tx=db.transaction(RESULT_STORE,'readwrite'),done=transactionDone(tx),store=tx.objectStore(RESULT_STORE);
  const row=await requestResult(store.get(String(id)));
  if(!row){tx.abort();try{await done}catch(_){}throw new Error('Result record was not found.');}
  row.status='conflict';row.conflictReason=String(reason||'Requires review').slice(0,500);row.updatedAt=Date.now();
  store.put(row);await done;return row;
 }
 async function getSummary(eventId){
  const rows=await listAll(eventId);
  return {total:rows.length,pending:rows.filter(x=>x.status==='pending').length,synced:rows.filter(x=>x.status==='synced').length,conflicts:rows.filter(x=>x.status==='conflict').length};
 }

 function validateReservation(record){
  if(!record||typeof record!=='object')throw new Error('A stage reservation is required.');
  const eventId=String(record.eventId||'').trim(),stageIndex=Number(record.stageIndex);
  const reservationId=String(record.reservationId||'').trim(),authUid=String(record.authUid||'').trim();
  const drivers=record.drivers&&typeof record.drivers==='object'&&!Array.isArray(record.drivers)?record.drivers:null;
  if(!/^[a-zA-Z0-9-]{1,80}$/.test(eventId))throw new Error('Invalid reservation Event ID.');
  if(!Number.isInteger(stageIndex)||stageIndex<0||stageIndex>19)throw new Error('Invalid reservation SS index.');
  if(!reservationId||reservationId.length>180)throw new Error('A reservation ID is required.');
  if(!authUid||authUid.length>160)throw new Error('A verified Marshal UID is required.');
  if(!drivers||!Object.keys(drivers).length)throw new Error('The assigned driver roster is empty.');
  for(const [driverId,allowed] of Object.entries(drivers)){
   if(!driverId||driverId.length>120||allowed!==true)throw new Error('Invalid driver reservation roster.');
  }
  return {eventId,stageIndex,reservationId,authUid,drivers};
 }
 async function saveReservation(record){
  const fields=validateReservation(record),id=fields.eventId+'|'+fields.stageIndex;
  const db=await open(),tx=db.transaction(RESERVATION_STORE,'readwrite'),done=transactionDone(tx),store=tx.objectStore(RESERVATION_STORE);
  const existing=await requestResult(store.get(id));
  if(existing&&existing.status==='active'&&existing.reservationId!==fields.reservationId){
   tx.abort();try{await done}catch(_){}throw new Error('A different active SS reservation already exists on this device.');
  }
  const saved={...clone(record),...fields,id,status:'active',updatedAt:Date.now()};
  store.put(saved);await done;return saved;
 }
 async function getReservation(eventId,stageIndex){
  const db=await open(),tx=db.transaction(RESERVATION_STORE,'readonly'),done=transactionDone(tx);
  const row=await requestResult(tx.objectStore(RESERVATION_STORE).get(String(eventId)+'|'+Number(stageIndex)));
  await done;return row?clone(row):null;
 }
 async function listReservations(eventId){
  const db=await open(),tx=db.transaction(RESERVATION_STORE,'readonly'),done=transactionDone(tx);
  const rows=await requestResult(tx.objectStore(RESERVATION_STORE).getAll());
  await done;return rows.filter(row=>row.eventId===String(eventId)).map(clone);
 }
 async function clearReservation(eventId,stageIndex,reservationId,serverClosed=false){
  const id=String(eventId)+'|'+Number(stageIndex),db=await open();
  const tx=db.transaction([RESERVATION_STORE,RESULT_STORE],'readwrite'),done=transactionDone(tx);
  const reservations=tx.objectStore(RESERVATION_STORE),row=await requestResult(reservations.get(id));
  if(!row){await done;return {cleared:false,reason:'not-found'};}
  if(row.reservationId!==String(reservationId)){tx.abort();try{await done}catch(_){}throw new Error('Reservation ID mismatch; reservation retained.');}
  const results=tx.objectStore(RESULT_STORE),all=await requestResult(results.index('byEventStage').getAll(IDBKeyRange.bound([String(eventId),Number(stageIndex)],[String(eventId),Number(stageIndex)])));
  const missing=Object.keys(row.drivers||{}).filter(driverId=>!all.some(item=>item.driverId===driverId&&item.status==='synced'&&item.reservationId===reservationId&&item.sessionId===row.sessionId&&item.authUid===row.authUid));
  if(all.some(x=>x.reservationId===reservationId&&x.status!=='synced')||(!serverClosed&&missing.length)){tx.abort();try{await done}catch(_){}throw new Error('Cannot clear SS reservation. '+missing.length+' assigned driver result(s) are not server-verified.');}
  reservations.delete(id);await done;return {cleared:true};
 }

 async function setMeta(key,value){
  const db=await open(),tx=db.transaction(META_STORE,'readwrite'),done=transactionDone(tx);
  tx.objectStore(META_STORE).put({key:String(key),value:clone(value),updatedAt:Date.now()});
  await done;
 }
 async function getMeta(key){
  const db=await open(),tx=db.transaction(META_STORE,'readonly'),done=transactionDone(tx);
  const row=await requestResult(tx.objectStore(META_STORE).get(String(key)));
  await done;return row?clone(row.value):null;
 }
 root.BSARA_OFFLINE_STORE=Object.freeze({sharedVisits:true,open,putPending,listPending,listAll,keepFirebase,markAcknowledged,markConflict,getSummary,saveReservation,getReservation,listReservations,clearReservation,setMeta,getMeta});
})(window);
