// Transform an organiser-provided copy of current RTDB rules. Never publish automatically.
module.exports=function build(snapshot,admin){
 const match=/^auth != null && auth\\.uid == '([A-Za-z0-9_-]{10,128})'$/.exec(String(admin||''));
 if(!match)throw Error('Supply the exact verified organiser UID predicate.');
 const uid=match[1];
 const out=structuredClone(snapshot);
 if(!out||!out.rules||!out.rules.events?.$eventId)throw Error('Supply the current complete Firebase Rules JSON.');
 const substitute=value=>{
  if(Array.isArray(value)){for(let i=0;i<value.length;i++)value[i]=substitute(value[i]);return value;}
  if(value&&typeof value==='object'){for(const k of Object.keys(value))value[k]=substitute(value[k]);return value;}
  return typeof value==='string'?value.replaceAll('REPLACE_WITH_ORGANIZER_UID',uid):value;
 };
 substitute(out);
 const r=out.rules;
 if(r.raceModes||r.raceOperations||r['.write']||r.events['.write'])throw Error('Unexpected inherited policy');
 const a="root.child('raceModes').child($eventId).child('mode').val() != 'B'";
 // Admin SDK transactions are the only official writes while a B visit is in progress.
 const free="("+a+" || !root.child('marshalStageReservations').child($eventId).exists())";
 for(const parent of [r.events,r.stageLocks,r.controlSessions]){
  const node=parent.$eventId;
  if(parent['.write']||!node?.['.write'])throw Error('Check inherited permissions');
  const condition=parent===r.controlSessions?"("+free+" || newData.child('runActive').val() != true)":free;
  node['.write']='('+node['.write']+') && '+condition;
 }
 const ok="!root.child('raceOperations').child($eventId).child('retired').child(auth.uid).exists()";
 r.raceModes={$eventId:{'.read':'auth != null','.write':false}};
 r.raceOperations={'.read':false,'.write':false};
 // The trusted service is the only writer for reservations and reconciliation records.
 // A Marshal may read only the one active SS assigned to its current authenticated session.
 const registry="root.child('marshalStageReservations').child($eventId)";
 const session="root.child('marshalSessions').child($eventId).child(auth.uid)";
 const access="root.child('marshalAccessControl').child($eventId)";
 const finished="(!root.child('events').child($eventId).child('marshalFinishedAt').exists() || now < root.child('events').child($eventId).child('marshalFinishedAt').val()+86400000)";
 const anonymous="auth != null && auth.token.firebase.sign_in_provider == 'anonymous'";
 const assignedRead="$stage.matches(/^SS([1-9]|1[0-9]|20)$/) && ("+admin+" || ("+anonymous+" && "+access+".child('enabled').val()==true && "+session+".child('enabled').val()==true && "+session+".child('token').val()=="+access+".child('token').val() && "+session+".child('marshalSessionId').val()==data.child('sessionId').val() && auth.uid==data.child('authUid').val() && data.child('status').val()=='active' && "+registry+".child('_users').child(auth.uid).val()==$stage && "+finished+"))";
 r.marshalStageReservations={$eventId:{
  '.read':admin,'.write':false,
  _users:{'.read':false,'.write':false},
  _drivers:{'.read':false,'.write':false},
  $stage:{'.read':assignedRead,'.write':false}
 }};
 r.marshalSyncStatus={$eventId:{'.read':admin,'.write':false}};
 r.marshalFirstStarts={$eventId:{'.read':admin,'.write':false}};
 for(const path of ['stageLocks/$eventId/$stage','events/$eventId/groupRotationV28','events/$eventId/results/$driverId/$stage','events/$eventId/penalties/$driverId/$stage','events/$eventId/dnfRosterCount','rotationRequests/$eventId/$groupId']){
  const n=path.split('/').reduce((o,k)=>o[k],r);
  if(typeof n?.['.write']!=='string')throw Error('Review '+path);
  n['.write']='('+n['.write']+') && (('+free+' && ('+admin+')) || (auth != null && '+ok+' && '+a+'))';
 }
 const serialized=JSON.stringify(out);
 if(serialized.includes('REPLACE_WITH_ORGANIZER_UID'))throw Error('Unresolved organiser UID placeholder remains in generated rules.');
 return out;
};
