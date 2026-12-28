const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const props={ORGANISER_ALERT_EMAIL:'owner@example.org',ACCOUNTANT_EVENTS:'demo','event:demo':'file'};
const store={getProperty:k=>props[k],getProperties:()=>({...props}),setProperty:(k,v)=>props[k]=v};
let time='2026-12-28 20:58',sent=[],reads=0,quota=40;
const entry={id:'R1',status:'held',until:Date.now()+60000,token:'pass',version:1};
const state={version:1,config:{name:'Race',size:1,fee:50,pay:'Both',open:true},entries:[entry]};
const ctx=vm.createContext({PropertiesService:{getScriptProperties:()=>store},
 Utilities:{formatDate:(_,zone)=>{assert.equal(zone,'Asia/Kuching');return time},getUuid:()=>String(Math.random())},
 LockService:{getUserLock:()=>({tryLock:()=>true,releaseLock(){}}),getScriptLock:()=>({tryLock:()=>true,hasLock:()=>true,releaseLock(){}})},
 ContentService:{MimeType:{},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
 MailApp:{sendEmail:m=>sent.push(m),getRemainingDailyQuota:()=>quota},
 DriveApp:{getFileById:()=>({getBlob:()=>({getDataAsString:()=>{reads++;return JSON.stringify(state)}}),setContent:s=>Object.assign(state,JSON.parse(s))})},console});
vm.runInContext(fs.readFileSync('v30/Code.gs','utf8'),ctx);
const tick=()=>ctx.registrationNotifications();
const submit=()=>ctx.doPost({postData:{length:250,contents:JSON.stringify({event:'demo',action:'submit',token:'pass',id:'R1',version:1,
 accepted:true,name:'PRIVATE DRIVER',members:[],phone:'0123456789',method:'Cash'})}});
tick();assert.equal(sent.length,0);assert.equal(submit().result.status,'pending');assert.equal(sent.length,0);
tick();assert.equal(sent.length,1);assert.match(sent[0].body,/New registration/);
const n=reads;tick();assert.equal(reads,n);assert.equal(sent.length,1);
state.entries[0].status='revise';submit();quota=0;tick();assert.equal(sent.length,1);
quota=99;tick();tick();assert.equal(sent.length,2);assert.match(sent[1].body,/Resubmission/);
const r=state.entries[0];r.status='syncing';r.accountantApproved=true;ctx.enqueueReview_(state,r.id,'Roster sync');ctx.signalDesk_(store,'demo');
tick();assert.equal(sent.length,2);state.alerts.R1.at-=96000;tick();assert.equal(sent.length,3);
state.entries.push(...['Cash','QR','Cash'].map((method,i)=>({id:'R'+(i+2),method,status:'approved',paid:i!==2})));
time='2026-12-28 21:00';tick();tick();assert.equal(sent.length,4);assert.match(sent[3].body,/Total received · RM 100.00/);
assert.match(sent[3].body,/Cash due · RM 50.00/);
for(const m of sent){assert.equal(m.to,'owner@example.org');assert.doesNotMatch(m.body,/PRIVATE DRIVER|0123456789|pass/)}
props.ORGANISER_ALERT_EMAIL='bsreg@gmail.com';time='2026-12-29 21:00';tick();assert.equal(sent.length,4);
console.log('Queued reviews, quota retry, delayed sync, MYT summary, deduplication and recipient privacy passed');
