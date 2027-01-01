// Disposable RTDB emulator only. No credentials, file writes or deployment.
module.exports=function model(template){
 const rules=JSON.parse(JSON.stringify(template.rules).replaceAll('cs3Papt9wmcoTCD92Vggf0xcvX02','REPLACE_WITH_ORGANIZER_UID')),owner="(auth != null && auth.uid == 'REPLACE_WITH_ORGANIZER_UID')";
 const locks=rules.stageLocks.$eventId,stage=locks.$stage;
 const at=name=>"root.child('"+name+"').child($eventId)";
 const visits=at('marshalStageReservations'),visit=visits+'.child($stage)',session=at('marshalSessions')+'.child(auth.uid)',active=session+".child('activeLock')";
 const access=at('marshalAccessControl'),event=at('events'),driver="newData.child('driverId').val()";
 const live="auth != null && auth.token.firebase.sign_in_provider=='anonymous' && "+access+".child('enabled').val()==true && "+session+".child('enabled').val()==true && "+session+".child('token').val()=="+access+".child('token').val() && (!"+event+".child('marshalFinishedAt').exists() || now < "+event+".child('marshalFinishedAt').val()+86400000)";
 const mapped=(s,i)=>'('+Array.from({length:20},(_,n)=>"("+s+"=='SS"+(n+1)+"' && "+i+"=='"+n+"')").join(' || ')+')';
 const uid="newData.child('authUid').val()",who=at('marshalSessions')+'.child('+uid+')';
 // Only the organiser can transact on the registry. Browsers can read
 // stage assignments individually, never the full device registry.
 const unique="newData.parent().child('_users').child("+uid+").val()==$stage";
 rules.marshalStageReservations={$eventId:{'.read':owner,'.write':owner,
  _users:{'.validate':'newData.hasChildren()'},_drivers:{'.validate':'newData.hasChildren()'},
  $stage:{'.read':"$stage.matches(/^SS[0-9]+$/) && ("+locks['.read']+")",
   '.validate':"newData.hasChildren(['status','eventId','stageIndex','reservationId','authUid','sessionId','drivers','order']) && newData.child('eventId').val()==$eventId && newData.child('status').val()=='active' && "+unique+" && (data.exists() ? data.child('reservationId').val()==newData.child('reservationId').val() : (!"+at('stageLocks')+".child($stage).exists() && "+who+".child('enabled').val()==true && "+who+".child('marshalSessionId').val()==newData.child('sessionId').val() && "+who+".child('token').val()=="+access+".child('token').val()))",
   drivers:{$driver:{'.validate':"newData.val()==true && newData.parent().parent().parent().child('_drivers').child($driver).val()==$stage && "+event+".child('drivers').child($driver).exists()"}}
  }}};
 const assigned=visits+".child('_users').child(auth.uid)";
 const self=visits+'.child('+assigned+'.val())';
 rules.marshalFirstStarts={$eventId:{'.read':owner,$visit:{
  '.read':owner+" || ("+live+" && "+assigned+".exists() && "+self+".child('reservationId').val()==$visit)",
  '.write':"!data.exists() && newData.exists() && "+live+" && "+assigned+".exists() && "+self+".child('reservationId').val()==$visit && "+self+".child('sessionId').val()=="+session+".child('marshalSessionId').val() && "+self+".child('drivers').child("+driver+").val()==true && "+self+".child('groupId').val()==newData.child('groupId').val() && "+assigned+".val()==newData.child('stage').val() && newData.child('marshalUid').val()==auth.uid && newData.child('reservationId').val()==$visit",
  '.validate':"newData.child('queuePosition').isNumber() && newData.child('at').isNumber()"
 }}};
 rules.marshalSyncStatus={$eventId:{'.read':owner,$uid:{'.write':owner+" || ("+live+" && auth.uid==$uid && "+assigned+".exists() && "+self+".child('reservationId').val()==newData.child('reservationId').val() && "+session+".child('marshalSessionId').val()==newData.child('sessionId').val() && "+self+".child('sessionId').val()==newData.child('sessionId').val())"}}};
 const booked=visits+".child('_drivers').child("+driver+")";
 const epochOK=r=>"((!"+r+".child('epoch').exists() || "+r+".child('epoch').val()=='') ? !"+event+".child('raceResetId').exists() : "+r+".child('epoch').val()=="+event+".child('raceResetId').val())";
 const visitOK=epochOK(visit)+" && "+visit+".child('authUid').val()==auth.uid && "+visit+".child('sessionId').val()==newData.child('marshalSessionId').val() && "+visit+".child('drivers').child("+driver+").val()==true && "+visit+".child('reservationId').val()==newData.child('reservationId').val() && "+assigned+".val()==$stage && "+booked+".val()==$stage";
 const free="!"+assigned+".exists() && !"+booked+".exists() && !newData.child('reservationId').exists()";
 const immutable=['authUid','marshalSessionId','driverId','runId','reservationId'].map(k=>"data.child('"+k+"').val()==newData.child('"+k+"').val()").join(' && ');
 const claim="newData.child('authUid').val()==auth.uid && newData.child('stage').val()==$stage && newData.child('eventId').val()==$eventId && newData.child('status').val()=='running' && newData.child('runId').isString() && newData.child('marshalSessionId').val()=="+session+".child('marshalSessionId').val() && (!data.exists() || ("+immutable+")) && ("+visit+".exists()?("+visitOK+"):("+free+"))";
 stage['.write']=owner+" || ("+live+" && (newData.exists()?("+claim+"):data.child('authUid').val()==auth.uid))";
 const gate=rules.marshalSessions.$eventId.$uid;
 const gLock="newData.child('activeLock')",lock=at('stageLocks')+'.child('+gLock+".child('stageName').val())";
 gate['.validate']=owner+" || (newData.child('marshalSessionId').isString() && (!"+assigned+".exists() || "+self+".child('sessionId').val()==newData.child('marshalSessionId').val()) && (!"+gLock+".exists() || ("+mapped(gLock+".child('stageName').val()",gLock+".child('stageKey').val()")+" && "+['authUid','marshalSessionId','runId','driverId'].map(k=>lock+".child('"+k+"').val()=="+gLock+".child('"+k+"').val()").join(' && ')+" && "+lock+".child('authUid').val()==auth.uid)))";
 for(const key of ['results','penalties']){
  const entry=rules.events.$eventId[key].$driverId.$stage;
  const run=key==='results'?" && newData.child('runId').val()=="+active+".child('runId').val()":" && !"+event+".child('results').child($driverId).child($stage).exists()";
  entry['.write']="("+entry['.write']+") && ("+owner+" || (!data.exists() && newData.exists()"+run+" && (!"+assigned+".exists() || "+epochOK(self)+")))";
 }
 return {rules};
};
