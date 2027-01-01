// Build the v29 rules model from the last published v28 template.
// Used by emulator tests only; this does not deploy or access Firebase.
module.exports=function model(template){
 const rules=structuredClone(template.rules);
 const owner="(auth != null && auth.uid == 'cs3Papt9wmcoTCD92Vggf0xcvX02')";
 const at=name=>"root.child('"+name+"').child($eventId)";
 const visits=at('marshalStageReservations'),session=at('marshalSessions')+".child(auth.uid)";
 const access=at('marshalAccessControl'),event=at('events');
 const live="!"+event+".child('planCFreeze484').exists() && "+event+".child('planCPrimary47').child('active').val()!=true && auth != null && auth.token.firebase.sign_in_provider=='anonymous' && "+access+".child('enabled').val()==true && "+session+".child('enabled').val()==true && "+session+".child('token').val()=="+access+".child('token').val() && (!"+event+".child('marshalFinishedAt').exists() || now < "+event+".child('marshalFinishedAt').val()+86400000)";
  const idxForStage=(stageExpr)=>'('+Array.from({length:20},(_,n)=>stageExpr+"=='SS"+(n+1)+"' ? '"+n+"'").join(' : ') + " : '')";
 const uid="newData.child('authUid').val()",who=at('marshalSessions')+".child("+uid+")";
 const assigned=visits+".child('_users').child(auth.uid)";
 const self=visits+'.child('+assigned+'.val())';
 const booked=visits+".child('_drivers').child(newData.child('driverId').val())";
 const epochOK=r=>"((!"+r+".child('epoch').exists() || "+r+".child('epoch').val()=='') ? !"+event+".child('raceResetId').exists() : "+r+".child('epoch').val()=="+event+".child('raceResetId').val())";
 // B2 reservations are written by the trusted raceOperations function (Admin SDK).
 // Marshal clients can read only their own SS row; the organiser can inspect the registry.
 rules.marshalStageReservations={$eventId:{
  '.read':owner,'.write':"!"+event+".child('planCFreeze484').exists() && "+event+".child('planCPrimary47').child('active').val()!=true && "+owner+",
  _users:{'.validate':'newData.hasChildren()'},
  _drivers:{'.validate':'newData.hasChildren()'},
  $stage:{
   '.read':"$stage.matches(/^SS[0-9]+$/) && ("+rules.stageLocks.$eventId['.read']+")",
   '.validate':"newData.hasChildren(['status','eventId','stageIndex','reservationId','authUid','sessionId','drivers','order']) && newData.child('eventId').val()==$eventId && newData.child('status').val()=='active' && newData.child('authUid').isString() && newData.child('sessionId').isString() && newData.child('reservationId').isString() && newData.child('drivers').hasChildren() && newData.child('order').hasChildren() && newData.parent().child('_users').child(newData.child('authUid').val()).val()==$stage && (data.exists() ? data.child('reservationId').val()==newData.child('reservationId').val() : (!"+at('stageLocks')+".child($stage).exists() && "+who+".child('enabled').val()==true && "+who+".child('marshalSessionId').val()==newData.child('sessionId').val() && "+who+".child('token').val()=="+access+".child('token').val()))",
   drivers:{$driver:{'.validate':"newData.val()==true && newData.parent().parent().parent().child('_drivers').child($driver).val()==$stage && "+event+".child('drivers').child($driver).exists()"}}
  }
 }};
 rules.marshalFirstStarts={$eventId:{'.read':owner,$visit:{
  '.read':owner+" || ("+live+" && "+assigned+".exists() && "+self+".child('reservationId').val()==$visit)",
  '.write':"!data.exists() && newData.exists() && "+live+" && "+assigned+".exists() && "+self+".child('reservationId').val()==$visit && "+self+".child('sessionId').val()=="+session+".child('marshalSessionId').val() && "+self+".child('drivers').child(newData.child('driverId').val()).val()==true && "+self+".child('groupId').val()==newData.child('groupId').val() && "+assigned+".val()==newData.child('stage').val() && newData.child('marshalUid').val()==auth.uid && newData.child('reservationId').val()==$visit",
  '.validate':"newData.hasChildren(['driverId','stage','queuePosition','groupId','at','marshalUid','reservationId']) && newData.child('queuePosition').isNumber() && newData.child('queuePosition').val()>=1 && newData.child('queuePosition').val()<=999 && newData.child('at').isNumber()"
 }}};
 rules.marshalSyncStatus={$eventId:{'.read':owner,$uid:{
  '.write':owner+" || ("+live+" && auth.uid==$uid && "+assigned+".exists() && "+self+".child('reservationId').val()==newData.child('reservationId').val() && "+session+".child('marshalSessionId').val()==newData.child('sessionId').val() && "+self+".child('sessionId').val()==newData.child('sessionId').val())",
  '.validate':"newData.hasChildren(['at','sessionId','reservationId','pending','conflicts','proofs','runs']) && newData.child('at').isNumber() && newData.child('pending').isNumber() && newData.child('pending').val()>=0 && newData.child('conflicts').isNumber() && newData.child('conflicts').val()>=0"
 }}};
 // Marshal sessions may be self-created from a valid event link. Once created,
 // a Marshal cannot re-enable a disabled session, rotate its token or replace its session ID.
 const gate=rules.marshalSessions.$eventId.$uid;
 gate['.write']="!root.child('events').child($eventId).child('planCFreeze484').exists() && root.child('events').child($eventId).child('planCPrimary47').child('active').val()!=true && (auth != null && (auth.uid=='cs3Papt9wmcoTCD92Vggf0xcvX02' || (auth.token.firebase.sign_in_provider=='anonymous' && auth.uid==$uid && "+access+".child('enabled').val()==true && (!"+event+".child('marshalFinishedAt').exists() || now < "+event+".child('marshalFinishedAt').val()+86400000) && newData.child('enabled').val()==true && (!data.exists() || data.child('enabled').val()==true) && newData.child('token').val()=="+access+".child('token').val())))";
 const oldLock="data.child('activeLock')";
 const newLock="newData.child('activeLock')";
 const lockPath=at('stageLocks')+".child("+newLock+".child('stageName').val())";
 const activeStageMap="("+Array.from({length:20},(_,n)=>"("+newLock+".child('stageName').val()=='SS"+(n+1)+"' && "+newLock+".child('stageKey').val()=='"+n+"')").join(" || ")+")";
 const oldStageLock=at('stageLocks')+".child("+oldLock+".child('stageName').val())";
 gate['.validate']=owner+" || (newData.hasChildren(['enabled','token','marshalSessionId']) && newData.child('enabled').val()==true && newData.child('token').val()=="+access+".child('token').val() && (!data.exists() || (data.child('enabled').val()==true && data.child('token').val()==newData.child('token').val() && data.child('marshalSessionId').val()==newData.child('marshalSessionId').val())) && ("+newLock+".exists() ? ("+activeStageMap+" && "+lockPath+".child('status').val()=='running' && "+lockPath+".child('authUid').val()==auth.uid && "+lockPath+".child('marshalSessionId').val()=="+newLock+".child('marshalSessionId').val() && "+lockPath+".child('runId').val()=="+newLock+".child('runId').val() && "+lockPath+".child('driverId').val()=="+newLock+".child('driverId').val() && "+lockPath+".child('reservationId').val()=="+newLock+".child('stageReservationId').val()) : (!"+oldLock+".exists() || !"+oldStageLock+".exists())))";
 // A Marshal may create/update only its own immutable run lock. Deletion is
 // allowed only for the exact active session/run; B2 may also release after its reservation closes on verified sync. PIN reset is server-side.
 const stage=rules.stageLocks.$eventId.$stage;
 const visit=visits+".child($stage)";
 const userAssignment=visits+".child('_users').child(auth.uid)";
 const ownVisit=visits+".child("+userAssignment+".val())";
 const driverAssignment=visits+".child('_drivers').child(newData.child('driverId').val())";
 const reservationMatch="("+epochOK(visit)+" && "+visit+".child('authUid').val()==auth.uid && "+visit+".child('sessionId').val()==newData.child('marshalSessionId').val() && "+visit+".child('drivers').child(newData.child('driverId').val()).val()==true && "+visit+".child('reservationId').val()==newData.child('reservationId').val() && "+userAssignment+".val()==$stage && "+driverAssignment+".val()==$stage)";
 const noReservation="(!"+userAssignment+".exists() && !"+driverAssignment+".exists() && !newData.child('reservationId').exists())";
 const immutable=['authUid','marshalSessionId','driverId','runId','reservationId'].map(k=>"data.child('"+k+"').val()==newData.child('"+k+"').val()").join(' && ');
 const claim="newData.child('authUid').val()==auth.uid && newData.child('stage').val()==$stage && newData.child('eventId').val()==$eventId && newData.child('status').val()=='running' && newData.child('runId').isString() && newData.child('marshalSessionId').val()=="+session+".child('marshalSessionId').val() && (!data.exists() || ("+immutable+")) && ("+visit+".exists()?"+reservationMatch+":"+noReservation+")";
 const idx="("+Array.from({length:20},(_,n)=>"$stage=='SS"+(n+1)+"' ? '"+n+"'").join(" : ")+" : '')";
 const active=at('marshalSessions')+".child(auth.uid).child('activeLock')";
 const ownReservation=visits+".child($stage)";
 const saved=event+".child('results').child(data.child('driverId').val()).child("+idx+")";
 const savedRun="("+saved+".child('runId').val()==data.child('runId').val() && ("+saved+".child('status').val()=='finish' || "+saved+".child('status').val()=='dnf' || "+saved+".child('status').val()=='dns'))";
 const reservationOK="(!data.child('reservationId').exists() || ("+ownReservation+".child('reservationId').val()==data.child('reservationId').val() && "+ownReservation+".child('authUid').val()==auth.uid && "+ownReservation+".child('sessionId').val()==data.child('marshalSessionId').val() && "+ownReservation+".child('drivers').child(data.child('driverId').val()).val()==true) || "+savedRun+")";
 const safeDelete="(data.child('authUid').val()==auth.uid && data.child('marshalSessionId').val()=="+session+".child('marshalSessionId').val() && data.child('status').val()=='running' && data.child('runId').isString() && "+active+".child('stageName').val()==$stage && "+active+".child('stageKey').val()=="+idx+" && "+active+".child('runId').val()==data.child('runId').val() && "+active+".child('driverId').val()==data.child('driverId').val() && "+reservationOK+")";
 stage['.write']="!"+event+".child('planCFreeze484').exists() && "+event+".child('planCPrimary47').child('active').val()!=true && ("+owner+" || ("+live+" && (newData.exists()?("+claim+"):("+safeDelete+"))))";
 stage['.validate']="!newData.exists() || (newData.hasChildren(['status','eventId','stage','authUid','marshalSessionId','driverId','runId']) && newData.child('status').val()=='running' && newData.child('eventId').val()==$eventId && newData.child('stage').val()==$stage && newData.child('runId').isString())";
 // Result writes remain available to Plan A Marshals, but only once per run.
 // The active lock binds driver, stage and run ID; only the organiser can correct.
 for(const key of ['results','penalties']){
  const entry=rules.events.$eventId[key].$driverId.$stage;
  const run=key==='results'?" && newData.child('runId').val()=="+session+".child('activeLock').child('runId').val()":" && !"+event+".child('results').child($driverId).child($stage).exists()";
  entry['.write']="("+entry['.write']+") && ("+owner+" || (!data.exists() && newData.exists()"+run+" && (!"+userAssignment+".exists() || "+epochOK(ownVisit)+")))";
 }
 // DNF roster size is event configuration, not a Marshal scoring control.
 rules.events.$eventId.dnfRosterCount['.write']=owner+" && !root.child('events').child($eventId).child('planCFreeze484').exists() && root.child('events').child($eventId).child('planCPrimary47').child('active').val()!=true";
 // PIN hashes must not be stored in public RTDB Rules or writable by anonymous clients.
 // The trusted raceOperations function performs the PIN check and exact-lock deletion.
 rules.stageResetAuthorizations={$eventId:{$stage:{'.read':owner,'.write':'false'}}};
 return {rules};
};
