// Build from an existing policy, preserving every other event's access.
const model=require('./ownership-model.cjs');
module.exports=function scoped(template){
 const rules=structuredClone(template.rules),pilot=model(template).rules;
 const owner=rules.events.$eventId['.write'];
 const gate="$eventId == 'PLANB-TEST'";
 const adapt=s=>s.replaceAll("(auth != null && auth.uid == 'REPLACE_WITH_ORGANIZER_UID')","("+owner+")");
 function guard(o){
  for(const [k,v] of Object.entries(o)){
   if(k==='.read'||k==='.write') o[k]=gate+" && ("+adapt(v)+")";
   else if(typeof v==='object')guard(v);
  }
 }
 for(const k of ['marshalStageReservations','marshalFirstStarts','marshalSyncStatus']){
  if(rules[k])throw Error('Existing policy at '+k);
  rules[k]=pilot[k];guard(rules[k]);
 }
 const paths=['stageLocks/$eventId/$stage/.write','marshalSessions/$eventId/$uid/.validate','events/$eventId/results/$driverId/$stage/.write','events/$eventId/penalties/$driverId/$stage/.write'];
 for(const path of paths){
  const keys=path.split('/'),k=keys.pop(),get=o=>keys.reduce((x,y)=>x[y],o),node=get(rules);
  node[k]='('+gate+' ? ('+adapt(get(pilot)[k])+') : ('+(node[k]??true)+'))';
 }
 const rotation=rules.events.$eventId.groupRotationV28;
 const keep=Array.from({length:20},(_,i)=>{
  const stage='SS'+(i+1),r="root.child('marshalStageReservations').child($eventId).child('"+stage+"')",g=r+".child('groupId').val()";
  return "(!"+r+".exists() || (newData.child('stageOwners/"+stage+"').val()=="+g+" && newData.child('groups').child("+g+").child('currentStage').val()=='"+stage+"'))";
 }).join(' && ');
 rotation['.write']="("+rotation['.write']+") && ($eventId != 'PLANB-TEST' || ("+owner+") || ("+keep+"))";
 return {rules};
};
