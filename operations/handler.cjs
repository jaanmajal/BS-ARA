'use strict';
const {apply}=require('./engine.cjs');
// Keep data and access checks in the same optimistic transaction. Do not log payloads.
module.exports=async function handler(db,actor,body){
 if(!body||!(/^[a-zA-Z0-9-]{1,80}$/).test(body.event)||typeof body.event!=='string'||JSON.stringify(body).length>60000)throw Error('Invalid request');
 if(body.action==='status'){
  const names=['controlSessions','marshalSessions','marshalAccessControl','raceOperations','raceModes','marshalStageReservations','stageLocks','events'];
  const root={};
  await Promise.all(names.map(async k=>{root[k]={[body.event]:(await db.ref(k+'/'+body.event).get()).val()}}));
  return apply(root,actor,body);
 }
 const ref=db.ref(),keep=()=>{};
 ref.on('value',keep);
 try{
  await ref.get();
  let outcome,error;
  const tx=await ref.transaction(root=>{
   try{error=null;outcome=apply(root,actor,body);return root}
   catch(e){error=e;return}
  },undefined,false);
  if(!tx.committed)throw error||Error('Operation not committed. Retry.');
  return outcome;
 }finally{ref.off('value',keep)}
};
