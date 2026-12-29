const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
function setup(secret=crypto.randomBytes(32).toString('hex')){
 const event='DRILL-485',admin=crypto.randomBytes(16).toString('hex');
 const properties={PLAN_C_PAIRING_484:secret,ADMIN_KEY:admin,['event:'+event]:'file'};
 const props={getProperty:k=>properties[k],setProperty(k,v){properties[k]=v}};
 const cache=new Map(),lock={tryLock:()=>true,hasLock:()=>true,releaseLock(){}};
 const test={session:{activeSessionId:'organiser'},locks:{},
  race:{eventName:'Staging • 赛事',eventDate:'2026-12-29',entryChannel:'Online',registration:{mode:'solo',size:1},
    scoringFormat:'classic_bs',cutoffs:[600000,600000],gateTotals:[10,10],penaltyRules:[],
    drivers:{'online-R1':{name:'Driver One',num:'101'},'online-R2':{name:'Driver Two',num:'102'}}},
  state:{config:{size:1,pay:'Both',fee:30,open:true,gate:true},entries:[
   {id:'R1',name:'Driver One',num:'101',method:'Cash',paid:false,status:'approved',phone:'0000000001',rev:1},
   {id:'R2',name:'Driver Two',num:'102',method:'QR',paid:true,paymentAmountCents:3000,paymentVerifiedAt:123,
     paymentVerifiedBy:'reviewer',receipt:'private-url',token:'private-token',status:'approved',rev:2,
     paymentHistory:[{paymentId:'p2',status:'verified',reference:'private-bank',amountCents:3000}]},
   {id:'R3',status:'pending',name:'hidden participant',rev:1}]}
 };
 const file={getBlob:()=>({getDataAsString:()=>JSON.stringify(test.state)}),setContent:s=>{test.state=JSON.parse(s)}};
 const ctx={Utilities:{Charset:{UTF_8:'UTF-8'},DigestAlgorithm:{SHA_256:'sha256'},getUuid:()=>crypto.randomUUID(),
   computeDigest:(al,b)=>[...crypto.createHash(al).update(b).digest()],
   computeHmacSha256Signature:(s,k)=>[...crypto.createHmac('sha256',k).update(s).digest()]},
   PropertiesService:{getScriptProperties:()=>props},DriveApp:{getFileById:()=>file},
   LockService:{getScriptLock:()=>lock},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v)})},
   ContentService:{MimeType:{JSON:1},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(__dirname+'/Code.gs','utf8'),ctx);
 ctx.read484_=()=>[test.session,test.locks];
 ctx.policy484_=uid=>ctx.check(uid==='owner'&&!test.badPolicy,'Handover rules missing');
 ctx.reviewIdentity_=(id,p,owner)=>{ctx.check(owner&&id==='organiser-id','Denied');return 'owner'};
 ctx.rosterRead_=ctx.readRace484_=()=>({race:structuredClone(test.race),tag:'etag'});
 ctx.rosterRequest_=(id,o)=>{assert.equal(o.headers['If-Match'],'etag');test.race=JSON.parse(o.payload);return {getResponseCode:()=>200}};
 const send=p=>{const contents=JSON.stringify({event,...p});return ctx.doPost({postData:{contents,length:contents.length}})};
 const access={action:'access485',session:'organiser',idToken:'organiser-id',key:admin,enable:true};
 const release={...access,action:'handover',pairedFinal:true};
 const packet=(at=Date.now())=>{
  const request={schema:1,event,at,nonce:crypto.randomBytes(16).toString('hex')};
  return {action:'pullRegistration485',event,request,mac:ctx.mac484_(secret,'REGISTRATION-REQUEST-485',request)};
 };
 return Object.assign(test,{ctx,send,access,release,packet,event,properties,file});
}
module.exports=setup;
if(require.main===module){
 const t=setup(),{send,packet,access,release,event}=t;
 const denied=(p,pattern)=>assert.match(send(p).error,pattern);
 const pull=()=>{const out=send(packet());assert.ifError(out.error);return JSON.parse(out.result.payload)};
 denied(packet(),/Enable laptop/);
 denied({...access,key:'invalid'},/Organiser/);
 denied({...access,idToken:'accountant'},/Denied/);
 denied({...access,session:'stale'},/idle/);
 t.locks={SS1:true};denied(access,/idle/);t.locks={};
 assert.equal(send(access).result.enabled,true);
 denied({...packet(),mac:'a'.repeat(64)},/verify/);
 denied(packet(Date.now()-330000),/clock/);
 const p=packet(),before=JSON.stringify([t.state,t.race]),out=send(p);
 assert.ifError(out.error);
 denied(p,/already used/);
 assert(!/private-|hidden participant/.test(out.result.payload));
 const pkg=JSON.parse(out.result.payload);
 assert.equal(pkg.registrations.length,2);assert.equal(pkg.unresolved.length,1);
 assert.equal(pkg.registrations[1].paymentHistory[0].amountCents,3000);
 assert.equal(pkg.snapshotId,pull().snapshotId);
 assert.equal(before,JSON.stringify([t.state,t.race]));
 denied(release,/pending/);
 t.race.raceStarted46=true;denied(packet(),/started/);delete t.race.raceStarted46;
 t.race.planCFreeze484=true;denied(packet(),/Emergency/);delete t.race.planCFreeze484;
 t.state.entries[1].paymentAmountCents=100;denied(packet(),/full payment/);t.state.entries[1].paymentAmountCents=3000;
 t.race.registration={mode:'team',size:2,members:{'online-R1':{m1:'A',m2:'B'},'online-R2':{m1:'C',m2:'D'}}};
 t.state.config.size=2;
 assert.deepEqual(pull().registrations[1].members,['C','D']);
 delete t.race.registration.members['online-R2'].m2;denied(packet(),/Missing team/);
 t.race.registration.members['online-R2'].m2='D';
 assert.equal(send({...access,enable:false}).result.enabled,false);denied(packet(),/Enable/);
 send(access);
 t.state.entries.pop();
 denied({...release,session:'stale'},/idle/);
 t.badPolicy=true;denied(release,/rules/);t.badPolicy=false;
 assert.ifError(send(release).error);
 assert(t.race.planCPrimary47.active&&t.state.config.handoverClosed&&!t.state.config.open);
 denied({action:'paid',key:access.key,id:'R1',rev:1,cashReceived:true},/read-only/);
 const final=pull();assert(final.finalHandover&&!final.onlineRegistrationOpen);
 assert.deepEqual(pull(),final);
 denied(access,/Organiser/);
 t.properties.PLAN_C_PAIRING_484=crypto.randomBytes(32).toString('hex');denied(packet(),/verify/);
 const interrupted=setup();
 interrupted.send(interrupted.access);interrupted.state.entries.pop();
 const save=interrupted.file.setContent;
 interrupted.file.setContent=s=>{if(JSON.parse(s).finalRegistration485)throw Error('Lost Drive acknowledgement');save(s)};
 assert(interrupted.send(interrupted.release).error);
 assert(interrupted.state.release485&&interrupted.race.planCPrimary47.active);
 interrupted.file.setContent=save;
 const recovered=interrupted.send(interrupted.packet());
 assert(JSON.parse(recovered.result.payload).finalHandover&&interrupted.state.config.handoverClosed);
 const failed=setup();
 failed.send(failed.access);failed.state.entries.pop();
 failed.ctx.rosterRequest_=()=>({getResponseCode:()=>412});
 assert(failed.send(failed.release).error);assert(!failed.state.release485&&failed.state.config.open);
 console.log('PASS interrupted final release and stale conditional write');
 console.log('PASS paired online sync, signed requests, organiser grant, team data, approval filtering, ordinary reads and final release');
}
