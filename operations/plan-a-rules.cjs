// Expand path aliases at build time. The only shared write is a pointer to a
// fresh audit record. Every leaf must accompany that same validated transition.
const fs=require('node:fs');
const doc=require('../firebase_rules_v30.json'),event=doc.rules.events.$eventId,p=event.groupRotationV28;
const E="root.child('events').child($eventId)",P=E+".child('groupRotationV28')";
const session="root.child('marshalSessions').child($eventId).child(auth.uid)";
const access="root.child('marshalAccessControl').child($eventId)";
const val=(path,key)=>path+".child('"+key+"').val()";
const up=n=>'newData'+'.parent()'.repeat(n);
const and=(...args)=>args.join(' && ');
function permit(node,expr){
 // Preserve the separate PIN claim branch verbatim on regeneration.
 const old=node['.write']||'';
 const pin=old.startsWith('(auth ') ? old.slice(1,old.indexOf(') || (newData.parent()')) : old;
 node['.write']=pin.includes("root.child('pinAssignments')")?'('+pin+') || ('+expr+')':expr;
}
function leaf(node,depth,condition){
 const n=up(depth),id=val(n,'lastMarshalAction'),a=n+".child('audit').child("+id+")";
 permit(node,and(id+'!='+val(P,'lastMarshalAction'),a+'.exists()',condition(val(a,'groupId'),val(a,'stage'),val(a,'action'),id)));
}
p.lastMarshalAction={'.write':and("newData.isString()","newData.val().matches(/^marshal[a-z0-9]+$/)","!"+P+".child('audit').child(newData.val()).exists()",up(1)+".child('audit').child(newData.val()).exists()")};
const N=up(2),gid=val('newData','groupId'),ss=val('newData','stage'),action=val('newData','action');
const G=P+".child('groups').child("+gid+")",H=N+".child('groups').child("+gid+")";
const owner=x=>x+".child('stageOwners').child("+ss+")",order=x=>x+".child('orders').child("+gid+").child("+ss+")";
const stage=P+".child('stages').child("+ss+")";
const draw=and(action+"=='MARSHAL_SELECTED_SS'",val(G,'status')+"=='CHOOSING'","!"+G+".child('currentStage').exists()",val(G,'type')+"!='CATCHUP'",
 "!"+owner(P)+".exists()",owner(N)+".val()=="+gid,"!"+G+".child('completedStages').child("+ss+").exists()",
 val(H,'currentStage')+"=="+ss,val(H,'status')+"=='READY'","!"+order(P)+".exists()",order(N)+".child('order/0').isString()",
 val(order(N),'drawId')+"=="+gid+"+':'+ "+ss+"+':'+ "+val(G,'visitIndex'),
 "!"+P+".child('processedRequests').child($request).exists()",N+".child('processedRequests').child($request).child('status').val()=='accepted'");
const index=val('newData','index');
const remaining=Array.from({length:20},(_,i)=>{const s='SS'+(i+1);return "("+ss+"!='"+s+"' && "+P+".child('stages/"+s+"/included').val()==true && !"+G+".child('completedStages/"+s+"').exists())"}).join(' || ');
const ticket=N+".child('lateCatchup').child(newData.child('checks/0/driver').val()).child("+ss+")";
const release=and("("+val(G,'type')+"!='CATCHUP' || "+val(ticket,'status')+"=='DONE')",action+"=='GROUP_COMPLETED_SS'",val(G,'status')+"=='READY'",val(G,'currentStage')+"=="+ss,owner(P)+".val()=="+gid,
 "!"+owner(N)+".exists()","!"+H+".child('currentStage').exists()",val(H,'lastStage')+"=="+ss,val(H,'visitIndex')+"=="+val(G,'visitIndex')+"+1",
 H+".child('completedStages').child("+ss+").val()==true",ss+"=='SS'+("+index+"+1)","newData.child('index').isNumber()",index+">=0",
 "newData.child('checks/0').exists()",val(H,'status')+"==(("+val(G,'type')+"!='CATCHUP' && ("+remaining+"))?'CHOOSING':'FINISHED')");
const common=and("root.child('raceModes').child($eventId).child('paused').val()!=true",
 "newData.child('requestId').val()==$request","newData.child('at').isNumber()",
 "newData.child('stage').isString()","newData.child('groupId').isString()","!data.exists()","auth!=null","auth.token.firebase.sign_in_provider=='anonymous'",val(N,'lastMarshalAction')+"==$request",
 val('newData','authUid')+"==auth.uid",val('newData','sessionId')+"=="+val(session,'marshalSessionId'),"newData.child('sessionId').isString()",
 val(session,'enabled')+"==true",val(access,'enabled')+"==true",session+".child('token').isString()",val(session,'token')+"=="+val(access,'token'),
 "(!"+E+".child('marshalFinishedAt').exists() || now<"+val(E,'marshalFinishedAt')+"+86400000)",
 "!"+E+".child('planCFreeze484').exists()",E+".child('planCPrimary47/active').val()!=true",
 "(!root.child('raceModes').child($eventId).child('mode').exists() || root.child('raceModes').child($eventId).child('mode').val()=='A')",
 val('newData','epoch')+"==("+E+".child('raceResetId').exists()?"+val(E,'raceResetId')+":'')",
 val(P,'enabled')+"==true",val(P,'phase')+"=='RACING'",val(G,'visitIndex')+"=="+val('newData','visitIndex'),G+".child('visitIndex').isNumber()",
 val(stage,'open')+"==true",val(stage,'included')+"==true",val(stage,'cancelled')+"!=true",
 "!root.child('stageLocks').child($eventId).child("+ss+").exists()","!root.child('marshalStageReservations').child($eventId).child("+ss+").exists()",
 val(N,'revision')+"=="+val(P,'revision')+"+1","(("+draw+") || ("+release+"))");
// Follow the previous official queue from slot zero, checking each result.
// Each slot requires its successor until the end of the trusted queue.
const A=up(2),oldQueue=P+".child('orders').child("+val(A,'groupId')+").child("+val(A,'stage')+").child('order')";
const result=E+".child('results').child("+val('newData','driver')+").child("+val(A,'index')+"+'').child('status')";
p.audit={$request:{'.write':common,checks:{$slot:{'.validate':and(
 "newData.child('i').isNumber()",val('newData','i')+"+''==$slot","newData.child('driver').isString()",val('newData','driver')+"=="+oldQueue+".child($slot).val()",
 result+".isString()",result+".val().matches(/^(finish|dns|dnf)$/)",
 "(!"+oldQueue+".child(("+val('newData','i')+"+1)+'').exists() || newData.parent().child(("+val('newData','i')+"+1)+'').exists())")}}}};
p.revision={};leaf(p.revision,1,()=> "newData.isNumber()");
const group=p.groups.$groupId;
for(const key of ['status','currentStage','lastStage','visitIndex']){
 group[key]??={};leaf(group[key],3,(g,s,a)=>g+"==$groupId"+(['status','currentStage'].includes(key)?'':" && "+a+"=='GROUP_COMPLETED_SS'"));
}
group.completedStages={$stage:{}};
leaf(group.completedStages.$stage,4,(g,s,a)=>g+"==$groupId && "+s+"==$stage && "+a+"=='GROUP_COMPLETED_SS'");
leaf(p.stageOwners.$stage,2,(g,s)=>s+"==$stage");
leaf(p.processedRequests.$request,2,(g,s,a,id)=>and(id+"==$request",a+"=='MARSHAL_SELECTED_SS'",val('newData','groupId')+"=="+g,val('newData','stage')+"=="+s));
const fields={};
p.lateCatchup={$driver:{$stage:fields}};
for(const key of ['status','completedAt']){
 fields[key]={};
 leaf(fields[key],4,(g,s,a)=>and(a+"=='GROUP_COMPLETED_SS'",s+"==$stage",g+"=='C'+$driver",
   P+".child('groups').child("+g+").child('type').val()=='CATCHUP'",
   "data.parent().child('status').val()=='IN_PROGRESS'",key==='status'?"newData.val()=='DONE'":"newData.isNumber()"));
}
const d=p.orders.$groupId.$stage;
leaf(d,3,(g,s,a)=>and(g+"==$groupId",s+"==$stage",a+"=='MARSHAL_SELECTED_SS'","!data.exists()"));
// A reverse position prevents duplicates. Require contiguous slots of the
// organiser's roster size, falling back to the last official order on old races.
const g=P+".child('groups').child($groupId)",pos=up(2)+".child('positions').child(newData.val()).val()";
const prev=P+".child('orders').child($groupId).child("+val(g,'lastStage')+").child('order')";
const size=val(g,'memberCount'),more="("+g+".child('memberCount').exists()?"+pos+"+1<"+size+":"+prev+".child(("+pos+"+1)+'').exists())";
const slot=d.order.$slot;
const marker=') && ('+up(5)+".child('lastMarshalAction')";
if(slot['.validate'].includes(marker))slot['.validate']=slot['.validate'].slice(1,slot['.validate'].indexOf(marker));
slot['.validate']="("+slot['.validate']+") && ("+up(5)+".child('lastMarshalAction').val()=="+val(P,'lastMarshalAction')+" || ("+
 and(up(2)+".child('positions').child(newData.val()).isNumber()",pos+"+''==$slot","("+g+".child('memberCount').exists()?"+pos+"<"+size+":"+prev+".child($slot).exists())",
 "newData.parent().child(("+pos+"+1)+'').exists()=="+more)+"))";
// Lock and reservation live outside the event transaction. Recheck at commit.
event.cutoffs={'.validate':Array.from({length:20},(_,i)=>{
 const suffix=".child($eventId).child('SS"+(i+1)+"').exists()";
 return "(!data.child('"+i+"').exists() || newData.child('"+i+"').exists() || (!root.child('stageLocks')"+suffix+" && !root.child('marshalStageReservations')"+suffix+"))";
}).join(' && ')};
for(const f of ['firebase_rules_v30.json','firebase_rules_v30_copy_paste.txt'])fs.writeFileSync(f,JSON.stringify(doc,null,2)+'\n');
