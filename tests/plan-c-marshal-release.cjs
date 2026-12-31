'use strict';
// Synthetic approved visit, no laptop, remote mailbox or real event.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const local=path.join(__dirname,'../System/Web');
const laptop=fs.existsSync(path.join(local,'phone.js'));
const read=f=>fs.readFileSync(path.join(local,f),'utf8');
const code=laptop?read('race.html').replace('/*PHONE*/',()=>read('phone.js')):fs.readFileSync(path.join(__dirname,'../plan-c-marshal-451.html'),'utf8');
const slice=(a,b)=>{const i=code.indexOf(a),j=code.indexOf(b,i+1);assert(i>=0&&j>i,a);return code.slice(i,j)+'\n'};
const source=slice('function save(){try{',laptop?'async function holdVisit':'\nconst uid=')+
 slice('function manualTimePanelC','function startRun(dns)')+
 slice('function phoneGateC','statusCard();if(r&&')+'}\n'+slice('function startRun(dns)','function tap(')+
 slice('function elapsed(r)','function dnf()')+slice('function finish()','\n}');
const elements={driver:{value:'105'}},root={scrollTop:0},store=new Map();
const v={id:'TEST12',phone:'local',token:'visit',s:0,group:'G1',marshal:'Alice',status:'active',drivers:['105','106']};
const book={phone:v.phone,group:v.group,s:0,marshal:v.marshal,v,runs:[]};
const event={drivers:{105:{name:'First',num:'105'},106:{name:'Next',num:'106'}},penaltyRules:[{}],cutoffs:[300000],gateTotals:[1]};
let consent=true,fail=false,seq=0,now=100000;
const noop=()=>{},context=vm.createContext({
 window:{addEventListener:noop},document:{querySelectorAll:()=>[],querySelector:()=>null},root,book,state:{id:v.id,runs:[],jobs:[]},e:event,
 admin:false,$:id=>id==='group'||id==='clock'?null:elements[id]??={},say:noop,tab:'Timer',chosen:'',remoteLink:null,btn:(s,fn)=>s+' '+fn,opt:String,
 esc:String,identity:noop,memberSlots:()=>[],currentPaper:()=>'',tapsLabel:noop,statusCard:noop,clockFace:noop,allowedStage:()=>true,
 localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>{if(fail)throw Error('storage unavailable');store.set(k,v)}},
 store:'phone',lastSaved:null,confirm:()=>consent,uid:()=>String(++seq),Date:{now:()=>now},setTimeout:noop,setInterval:noop,
 timerText:String,wakeBase:noop});
vm.runInContext(source+'\n}',context);
context.save();context.paint();
assert.match(root.innerHTML,/startCheckedC\(false\)/);
assert.match(root.innerHTML,/manualTimeC/,'Plan C Timer shows manual time entry');
assert.equal(elements.startReadyC.textContent,'START · READY');
context.startCheckedC(false);now+=500;context.stopRun();
assert.match(root.innerHTML,/False start\?/);assert.match(root.innerHTML,/Release lock/);book.active.counts=[2];context.save();
consent=false;context.changeDriverC();assert.equal(book.active.d,'105');consent=true;
fail=true;context.changeDriverC();assert.equal(book.active.counts[0],2);fail=false;
const original=store.get('phone');
store.set('phone','changed by another tab');context.changeDriverC();assert.ok(book.active);store.set('phone',original);
context.changeDriverC();assert.ok(!book.active);assert.equal(elements.driver.value,'106');assert.equal(book.runs.length,0);
assert.equal(book.v.token,'visit');assert.equal(book.v.status,'active');
context.startCheckedC(false);assert.equal(book.active.d,'106');now+=1000;context.stopRun();context.finish();
assert.equal(book.runs[0].ms,1000);assert.ok(!book.active);
elements.driver.value='106';context.refreshReadyC();assert.ok(elements.startReadyC.disabled);context.startCheckedC(false);assert.ok(!book.active);
elements.driver.value='105';v.status='closed';context.refreshReadyC();assert.ok(elements.startReadyC.disabled);
v.status='active';book.park452=true;context.startCheckedC(false);assert.ok(!book.active);delete book.park452;
context.startCheckedC(false);now+=1000;context.stopRun();now+=61000;context.changeDriverC();assert.equal(book.active.d,'105');
assert.equal(book.runs.length,1);
const stopped=book.active;
stopped.counts=[3];context.save();
assert.match(root.innerHTML,/RESUME RUN/);
fail=true;context.resumeRunC();fail=false;assert.equal(book.active,stopped);
context.resumeRunC();assert.equal(book.active.status,'');assert.equal(book.active.started,stopped.started);
assert.equal(book.active.runId,stopped.runId);assert.equal(book.active.counts[0],3);
now+=2000;context.stopRun();assert.equal(book.active.ms,64000);
now=stopped.started+event.cutoffs[0];context.resumeRunC();assert.equal(book.active.status,'finish');
for(const status of ['dnf','dns']){book.active.status=status;context.resumeRunC();assert.equal(book.active.status,status)}
delete book.active;context.resumeRunC();assert.equal(book.runs.length,1);
console.log('PASS original start, review time, penalties, cutoff, DNF/DNS and storage rollback');
console.log('PASS Plan C '+(laptop?'laptop':'Internet QR')+' READY, switch, saved results, storage failure, stale tab, cancellation and expiry');
