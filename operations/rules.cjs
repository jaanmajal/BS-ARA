// Transform an organiser-provided copy of current RTDB rules. Never publish automatically.
module.exports=function build(snapshot,admin){
 if(!/^auth != null && /.test(admin)||admin.includes('REPLACE_WITH'))throw Error('Supply verified organiser predicate');
 const out=structuredClone(snapshot),r=out.rules;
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
 // Registry paths from the old trial are now server-owned. Remove pilot-specific client permissions.
 r.marshalStageReservations={$eventId:{'.read':admin,'.write':false}};
 r.marshalSyncStatus={$eventId:{'.read':admin,'.write':false}};
 r.marshalFirstStarts={$eventId:{'.read':admin,'.write':false}};
 for(const path of ['stageLocks/$eventId/$stage','events/$eventId/groupRotationV28','events/$eventId/results/$driverId/$stage','events/$eventId/penalties/$driverId/$stage','events/$eventId/dnfRosterCount','rotationRequests/$eventId/$groupId']){
  const n=path.split('/').reduce((o,k)=>o[k],r);
  if(typeof n?.['.write']!=='string')throw Error('Review '+path);
  n['.write']='('+n['.write']+') && (('+free+' && ('+admin+')) || (auth != null && '+ok+' && '+a+'))';
 }
 return out;
};
