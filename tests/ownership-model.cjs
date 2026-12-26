// Offline policy fixture. No filesystem writes, deployment or Firebase connection.
// Compose with the existing template ONLY in a disposable Rules emulator.
module.exports=function model(template){
 const rules=structuredClone(template.rules),owner="auth != null && auth.uid == 'REPLACE_WITH_ORGANIZER_UID'";
 const stage=rules.stageLocks.$eventId,visit="root.child('marshalStageReservations').child($eventId).child($stage)";
 const session="root.child('marshalSessions').child($eventId).child(auth.uid)";
 const access="root.child('marshalAccessControl').child($eventId)";
 rules.marshalStageReservations={$eventId:{'.read':owner,$stage:{
  '.read':stage['.read'],
  '.write':owner+" && !root.child('stageLocks').child($eventId).child($stage).exists() && (!data.exists() || !newData.exists())",
  '.validate':"newData.hasChildren(['status','eventId','stageIndex','reservationId','authUid','sessionId','drivers','order']) && newData.child('eventId').val()==$eventId && newData.child('status').val()=='active' && root.child('marshalSessions').child($eventId).child(newData.child('authUid').val()).child('marshalSessionId').val()==newData.child('sessionId').val()",
  drivers:{$driver:{'.validate':"newData.val()==true && root.child('events').child($eventId).child('drivers').child($driver).exists()"}}
 }}};
 rules.marshalSyncStatus={$eventId:{'.read':owner,$uid:{'.write':owner+' || (auth != null && auth.uid==$uid && '+access+".child('enabled').val()==true && "+session+".child('enabled').val()==true && "+session+".child('token').val()=="+access+".child('token').val() && "+session+".child('marshalSessionId').val()==newData.child('sessionId').val())"}}};
 const guard="(!"+visit+".exists() || ("+visit+".child('authUid').val()==auth.uid && "+visit+".child('sessionId').val()==newData.child('marshalSessionId').val() && "+visit+".child('drivers').child(newData.child('driverId').val()).val()==true))";
 stage.$stage['.write']="("+stage.$stage['.write']+") && ("+owner+" || (!newData.exists() && data.child('authUid').val()==auth.uid) || (newData.exists() && "+guard+" && (!data.exists() || data.child('runId').val()==newData.child('runId').val())))";
 for(const key of ['results','penalties']){
  const entry=rules.events.$eventId[key].$driverId.$stage;
  const run=key==='results'?" && newData.child('runId').val()=="+session+".child('activeLock').child('runId').val()":'';
  entry['.write']="("+entry['.write']+") && ("+owner+" || (!data.exists() && newData.exists()"+run+"))";
 }
 return {rules};
};
