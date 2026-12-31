'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');

const html=fs.readFileSync('plan-c-marshal-451.html','utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert(i>=0&&j>i,a+' -> '+b);return html.slice(i,j)+'\n';};
const source=cut('function phoneGateC','function refreshReadyC')+
 cut('function manualTimePanelC','function startRun(dns)');

function parse(value){
 const raw=String(value??'').trim();
 const p=/^(\d+):([0-5]\d):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(raw)||/^(\d{2})([0-5]\d)([0-5]\d)$/.exec(raw);
 if(!p)return null;
 const ms=(Number(p[1])*3600+Number(p[2])*60+Number(p[3]))*1000+Number((p[4]||'').padEnd(3,'0'));
 return Number.isSafeInteger(ms)?ms:null;
}
function format(ms){
 const secs=Math.floor(ms/1000);
 return [Math.floor(secs/3600),Math.floor(secs/60)%60,secs%60].map(n=>String(n).padStart(2,'0')).join(':')+(ms%1000?'.'+String(ms%1000).padStart(3,'0'):'');
}
function fixture(){
 const v={id:'TEST12',phone:'local',token:'visit',s:0,group:'G1',marshal:'Alice',status:'active',drivers:['105','106']};
 const book={phone:v.phone,group:v.group,s:0,marshal:v.marshal,v,runs:[]};
 const e={drivers:{105:{name:'First',num:'105'},106:{name:'Next',num:'106'}},penaltyRules:[{},{}],cutoffs:[300000],gateTotals:[5]};
 const elements={manualTimeC:{value:'000137'},driver:{value:'105'}},store=new Map(),messages=[];
 let fail=false,seq=0,paintCount=0;
 const sandbox={
  book,state:{id:v.id,runs:[],jobs:[]},e,S:{parseManualDuration:parse,formatManualDuration:format},
  $:id=>elements[id]??(elements[id]={value:'',textContent:''}),
  allowedStage:()=>true,store:'phone',lastSaved:null,
  localStorage:{getItem:k=>store.get(k)??null,setItem:(k,val)=>{if(fail)throw Error('disk full');store.set(k,val)}},
  save(){if(fail)throw Error('Storage unavailable');const next=JSON.stringify(book);store.set('phone',next);sandbox.lastSaved=next;},
  uid:()=>String(++seq),say:m=>messages.push(m),paint:()=>paintCount++,btn:(label,fn)=>'<button>'+label+'</button>',
  tab:'Timer',chosen:'',Date,setTimeout:()=>{},document:{querySelector:()=>null},
 };
 const initial=JSON.stringify(book);store.set('phone',initial);sandbox.lastSaved=initial;
 const context=vm.createContext(sandbox);vm.runInContext(source,context);
 return {context,book,e,elements,store,messages,fail:v=>fail=v,paintCount:()=>paintCount};
}

{
 const f=fixture(),c=f.context;
 assert.match(c.manualTimePanelC(),/MANUAL TIME INPUT/);
 assert.match(c.manualTimePanelC(),/id="manualTimeC"/);
 c.formatManualTimeC();assert.equal(f.elements.manualTimeC.value,'00:01:37');
 f.elements.manualTimeC.value='00:01:37.250';c.prepareManualTimeC();
 assert.equal(f.book.active.ms,97250);
 assert.equal(f.book.active.status,'finish');
 assert.equal(f.book.active.source,'manual');
 assert.equal(f.book.active.manuallyAdjusted,true);
 assert.equal(f.book.active.gates,5);
 assert.deepEqual(Array.from(f.book.active.counts),[0,0]);
 assert.equal(f.book.active.d,'105');
 assert.equal(f.book.active.reservationId,'visit');
 assert.match(f.messages.at(-1),/Manual time prepared/);
 assert.equal(f.paintCount(),1);
}

{
 const f=fixture(),c=f.context;
 f.elements.manualTimeC.value='00:60:00';c.prepareManualTimeC();
 assert.equal(f.book.active,undefined);assert.match(f.messages.at(-1),/Enter HH:MM:SS/);
 f.elements.manualTimeC.value='00:05:00';c.prepareManualTimeC();
 assert.equal(f.book.active,undefined);assert.match(f.messages.at(-1),/below the SS cutoff/);
}

{
 const f=fixture(),c=f.context;
 const live={eventId:'TEST12',reservationId:'visit',s:0,d:'105',status:'',started:1000,counts:[2,1]};
 f.book.active=live;f.elements.manualTimeC.value='00:01:00';c.prepareManualTimeC();
 assert.equal(f.book.active,live);assert.equal(f.book.active.status,'');
 assert.match(f.messages.at(-1),/Stop the timer first/);
}

{
 const f=fixture(),c=f.context;
 const stopped={eventId:'TEST12',reservationId:'visit',runId:'timer-run',s:0,d:'105',status:'dnf',started:1000,ms:300000,gates:0,counts:[2,3],pointOut:{ms:80000},source:'timer'};
 f.book.active=stopped;f.elements.manualTimeC.value='000137';c.prepareManualTimeC();
 assert.notEqual(f.book.active,stopped);
 assert.equal(f.book.active.runId,'timer-run');
 assert.equal(f.book.active.status,'finish');assert.equal(f.book.active.ms,97000);
 assert.equal(f.book.active.gates,5);assert.deepEqual(Array.from(f.book.active.counts),[2,3]);
 assert.equal(f.book.active.source,'manual-override');assert.equal(f.book.active.manuallyAdjusted,true);
 assert.equal('pointOut' in f.book.active,false);
 assert.match(f.messages.at(-1),/Manual time updated/);
}

{
 const f=fixture(),c=f.context;
 const stopped={eventId:'TEST12',reservationId:'visit',runId:'timer-run',s:0,d:'105',status:'finish',started:1000,ms:20000,gates:5,counts:[1,2],source:'timer'};
 f.book.active=stopped;f.fail(true);f.elements.manualTimeC.value='000137';c.prepareManualTimeC();
 assert.equal(f.book.active,stopped);assert.equal(f.book.active.ms,20000);
 assert.match(f.messages.at(-1),/Storage unavailable/);
}

{
 const f=fixture(),c=f.context;
 f.fail(true);f.elements.manualTimeC.value='000137';c.prepareManualTimeC();
 assert.equal(f.book.active,undefined);
 assert.match(f.messages.at(-1),/Storage unavailable/);
}

console.log('PASS Plan C Marshal manual time: HHMMSS, HH:MM:SS.mmm, cutoff/invalid checks, no-start entry, stopped-run correction, penalty preservation and storage rollback.');
