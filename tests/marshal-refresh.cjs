'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('marshal.html','utf8');
const src=html.slice(html.indexOf("$('refreshMarshal').onclick="),html.indexOf('window.BS28_MARSHAL_READY=true;window.BS28_MARSHAL_VERSION'));
async function run(opts={},accept=true,midflight=false){
 const button={},store=new Map(),alerts=[];
 let refreshes=0,prompts=0;
 const ctx={navigator:{onLine:true},location:{reload:()=>refreshes++},activeEventId:()=>'TEST12',
  $:id=>id==='manualTime'?{value:opts.manual||''}:button,alert:m=>alerts.push(m),confirm:()=>{prompts++;return accept},
  running:null,pendingRun:null,savingResult:false,bs28Starting:false,bs28Submitting:false,bs28Switching:false,
  pinClaimBusy:false,transferBusy:false,releasing:false,faultReleaseBusy:false,disconnecting:false,flushing:false,replaying:'',busy:0,
  localStageLock:null,stageLockLocalKey:id=>id,pending:[],queueKey:'q',localStorage:{getItem:k=>store.get(k)},
  sameValue:(a,b)=>JSON.stringify(a)===JSON.stringify(b),visitTarget:{},verifyingVisit:true,
  BSARA_OFFLINE_STORE:{listAll:async()=>{if(midflight)ctx.running={};return opts.rows||[]}},...opts};
 store.set('q',JSON.stringify(opts.disk||ctx.pending));
 store.set('TEST12',JSON.stringify(ctx.localStageLock));
 const before=[...store];
 vm.runInNewContext(src,ctx);await button.onclick();
 assert.deepEqual([...store],before);assert.equal(button.disabled,false);
 return [refreshes,prompts,alerts.length];
}
(async()=>{
 const pending=[{eventId:'TEST12',path:'results/105/1'}];
 for(const opts of [{pending},{pending:[{eventId:'prior'}]},{rows:[{status:'conflict'}]},{localStageLock:{runId:'saved'}},{rows:[{status:'pending'}]}]){
  assert.deepEqual(await run(opts),[1,1,0]);assert.deepEqual(await run(opts,false),[0,1,0]);
 }
 assert.deepEqual(await run(),[1,0,0]);
 for(const opts of [{pending,disk:[]},{running:{}},{pendingRun:{}},{bs28Starting:true},{manual:'01:20'},{flushing:true},{savingResult:true},{replaying:'x'},{pinClaimBusy:true}]){
  assert.deepEqual(await run(opts),[0,0,1]);
 }
 assert.deepEqual(await run({},true,true),[0,0,1]);
 console.log('PASS idle refresh, saved queue and locks retained, cancellation, active timer, mid-update START, manual time, write protection');
})().catch(e=>{console.error(e);process.exitCode=1});
