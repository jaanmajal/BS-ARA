// Run from the repository root using node v30/review.test.cjs. No network calls.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(p,'utf8');
for(const path of ['index.html','marshal.html','register.html','rules.html','registration.html']){
  for(const m of read(path).matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(m[1],{filename:path});
}
for(const file of ['v30/review.js','v30/ui.js'])new vm.Script(read(file));
const props={ACCOUNTANT_UID:'reviewer',ACCOUNTANT_EVENTS:'demo','event:demo':'private',ADMIN_KEY:'organiser-test'};
const config={size:1,name:'Test',minutes:5,open:true,show:true,pay:'Both',fee:20};
const entry={id:'R1',name:'Demo',rev:2,method:'QR',status:'pending',receipt:'https://drive.google.com/file/d/picture/view',token:'private-pass'};
let state={config,entries:[entry,{...entry,id:'R2',method:'Cash',status:'approved',paid:false,receipt:''},
 {...entry,id:'R3',until:1},{...entry,id:'R4'},{id:'R5',status:'held',until:Date.now()+100000}]};
const claims={aud:'bs-ara-v28',iss:'https://securetoken.google.com/bs-ara-v28',email:'bsreg@gmail.com',sub:'reviewer',
 firebase:{sign_in_provider:'password'},exp:Date.now()/1000+900,auth_time:1};
const token='a.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.b';
const ctx=vm.createContext({
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props.setProperty(k,v)})},
  ContentService:{MimeType:{},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
  LockService:{getScriptLock:()=>({tryLock:()=>true,hasLock:()=>false})},
  UrlFetchApp:{fetch:(_,x)=>({getResponseCode:()=>JSON.parse(x.payload).idToken===token?200:401,
   getContentText:()=>JSON.stringify({users:[{localId:'reviewer',email:claims.email}]})})},
  Utilities:{newBlob:b=>({getDataAsString:()=>b.toString()}),base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),base64Encode:()=> 'preview'},
  DriveApp:{getFileById:id=>id==='private'?{getBlob:()=>({getDataAsString:()=>JSON.stringify(state)}),setContent:s=>state=JSON.parse(s)}:
    {getMimeType:()=> 'image/png',getSize:()=>10,getBlob:()=>({getBytes:()=>[]})}},window:{}
});
vm.runInContext(read('v30/Code.gs'),ctx);
vm.runInContext(read('v30/bridge.js'),ctx);
const call=(op,x={})=>ctx.doPost({postData:{length:100,contents:JSON.stringify({action:'accountant',idToken:token,
  event:'demo',id:'R1',rev:2,op,...x})}});
const deny=(op,x)=>assert.ok(call(op,x).error,op);
deny('list',{idToken:'x.y.z'});deny('list',{event:'other'});
props.ACCOUNTANT_UID='another';deny('list');props.ACCOUNTANT_UID='reviewer';
for(const action of ['desk','toggle','editSettings','finish','lock','unlock','paid','absentStart','walkStart']){
  deny(action);deny('list',{action});
}
const list=call('list').result;
assert.equal(list.rows.length,3);
assert.doesNotMatch(JSON.stringify(list),/private-pass|drive.google|ADMIN_KEY/);
assert.equal(call('receipt').result.data,'preview');
deny('receipt',{id:'R3'});deny('approve',{rev:1,verified:true});deny('approve');
assert.ok(call('approve',{verified:true}).result.saved);
assert.equal(state.entries[0].status,'syncing');deny('reject');deny('approve',{verified:true});
const race={drivers:{}};
for(let i=0;i<2;i++)ctx.window.BSARAImport(race,state.entries[0],config,()=>false);
assert.equal(Object.keys(race.drivers).length,1);
const admin={key:props.ADMIN_KEY};
assert.ok(call('',{...admin,action:'finish',num:race.drivers['online-R1'].num}).result);
assert.equal(state.entries[0].paid,true);
assert.ok(call('cash',{id:'R2'}).result.saved);deny('cash',{id:'R2'});
assert.ok(call('reject',{id:'R4'}).result.saved);deny('approve',{id:'R4',verified:true});
const edit={...admin,action:'editSettings',manualCount:0,revision:0,changes:{rules:'Bring a helmet'}};
assert.ok(call('',edit).result.saved);deny('',edit);
assert.equal(call('',{action:'view'}).result.c.rules,'Bring a helmet');
assert.ok(state.entries.some(r=>r.id==='R5'&&r.status==='held'));
let listener;
const nodes={},rules={URL,URLSearchParams,location:{href:'https://example.org/rules.html?event=demo',search:'?event=demo'},
 document:{getElementById:id=>nodes[id]??={}},window:{RC_FIREBASE_CONFIG:{apiKey:1,authDomain:1,databaseURL:1,projectId:1}},
 firebase:{initializeApp:()=>({database:()=>({ref:path=>{assert.equal(path,'events/demo');return {on:(type,fn)=>{assert.equal(type,'value');listener=fn}}}})})}};
vm.runInNewContext(read('rules.html').split('<script>').pop().split('</script>')[0],rules);
for(const scoringFormat of ['classic_bs','modified_bs','gate_bs','pure_time_attack','sorr_ca_class_1','sorr_ca_class_2','sorr_ca_class_3']){
  for(const points of [17,29]){
    listener({exists:()=>true,val:()=>({scoringFormat,penaltyTimeUnit:'minutes',penaltyRules:[{name:'Pole',points}]})});
    const value=(scoringFormat.startsWith('sorr')||scoringFormat==='pure_time_attack'?'+':'-')+points+(scoringFormat==='pure_time_attack'?' min':' pts');
    assert.ok(nodes.penaltySettings.innerHTML.includes(value),scoringFormat);
  }
}
console.log('Syntax, review permissions, receipts, payment, roster retry, expiry, rules and 7 live format simulations passed.');
props['event:other']='private2';
props.setProperty=(key,value)=>{props[key]=value};
const access=(enabled,extra={})=>call('',{...admin,action:'reviewAccess',enabled,previous:!enabled,...extra});
const desk=()=>call('',{...admin,action:'desk',part:'list'}).result;
const snapshot=JSON.stringify(state);
assert.equal(desk().reviewEnabled,true);
assert.ok(access(false,{key:''}).error);
assert.ok(access('false').error);
assert.ok(access(true,{event:'other'}).result.reviewEnabled);
assert.equal(access(false).result.reviewEnabled,false);
assert.equal(desk().reviewEnabled,false);
assert.deepEqual(call('events').result,['other']);
for(const op of ['list','receipt','approve','reject','cash'])deny(op);
assert.ok(access(false).error);
assert.equal(access(true).result.reviewEnabled,true);
assert.equal(desk().reviewEnabled,true);
assert.equal(call('list').result.name,'Test');
assert.equal(JSON.stringify(state),snapshot);
assert.equal(call('',{action:'view'}).result.reviewEnabled,undefined);
console.log('Organiser-only switch, stale request, revocation, event isolation and public registration checks passed.');
const ui=read('v30/ui.js');
const casing=vm.runInNewContext(ui.slice(ui.indexOf('const capitalName='),ui.indexOf('const demo='))+'uppercaseInput');
const input={value:'Zaidie panjang',selectionStart:3,selectionEnd:3,setSelectionRange(a,b){assert.equal(a,3);assert.equal(b,3)}};
casing(input);assert.equal(input.value,'ZAIDIE PANJANG');
assert.ok(ui.includes('<section class="confirmed"><h2>Registered Driver ('));
assert.ok(!ui.includes('<details class="confirmed">'));
assert.ok(ui.includes('esc(capitalName(r.name))'));
assert.equal(ui.match(/members:d.getAll\('member'\).map\(capitalName\)/g).length,2);
console.log('Uppercase entry, cursor, team names and non-collapsible roster checks passed.');
// In-memory private Drive, with a distinct event file and no public sharing.
const docs=new Map();
const eventFolder={createFile:(blob,content)=>{
  if(typeof blob==='string'){state=JSON.parse(content);return {getId:()=> 'private'}}
  const id='document-'+docs.size;docs.set(id,blob);
  return {getId:()=>id};
}};
const getExisting=ctx.DriveApp.getFileById;
ctx.DriveApp.Access={PRIVATE:'private'};
ctx.DriveApp.getFolderById=()=>({getSharingAccess:()=> 'private',getFoldersByName:()=>({hasNext:()=>true,next:()=>eventFolder})});
ctx.DriveApp.getFileById=id=>docs.has(id)?{getSize:()=>docs.get(id).bytes.length,getMimeType:()=>docs.get(id).mime,
  getBlob:()=>({getBytes:()=>docs.get(id).bytes})}:getExisting(id);
ctx.MimeType={PLAIN_TEXT:'text/plain'};
Object.assign(ctx.Utilities,{base64Decode:x=>Buffer.from(x,'base64'),base64Encode:x=>x.toString('base64'),
  newBlob:(bytes,mime)=>({bytes,mime,getDataAsString:()=>bytes.toString()})});
const one={name:'Race guide.pdf',data:Buffer.from('%PDF-1.4\nsample\n%%EOF').toString('base64')};
const two={name:'Revised.pdf',data:Buffer.from('%PDF-1.7\nrevision\n%%EOF').toString('base64')};
const docCall=(args={})=>call('',{event:'pdf-test',action:'view',part:'eventPdf',...args});
const setDoc=(eventPdf,revision,extras={})=>docCall({...admin,action:'editSettings',manualCount:0,revision,changes:{eventPdf},...extras});
const publish={...admin,action:'publish',config:{...config,pay:'Free',size:1,max:50,minutes:30,eventPdf:one}};
assert.ok(docCall({...publish,key:''}).error);assert.equal(docs.size,0);
assert.ok(docCall(publish).result);
assert.deepEqual(docCall({fileId:'picture'}).result,one);
const summary=docCall({part:'summary31'}).result;
assert.equal(summary.c.eventPdf.name,one.name);
assert.ok(!JSON.stringify(summary).includes('document-0')&&!JSON.stringify(summary).includes(one.data));
assert.ok(setDoc(two,0,{key:''}).error);
assert.ok(setDoc({...two,data:'YWJj'},0).error);
assert.ok(setDoc({...two,data:'A'.repeat(2796208)},0).error);
assert.ok(setDoc({name:'receipt.pdf',id:'picture'},0).error);
assert.equal(docs.size,1);
assert.ok(setDoc(two,0).result.saved);
assert.deepEqual(docCall().result,two);
assert.ok(setDoc(null,0).error);
assert.ok(setDoc(null,1).result.saved);
assert.ok(docCall({fileId:'document-0'}).error);
assert.ok(setDoc(one,2).result.saved);
assert.deepEqual(docCall().result,one);
assert.equal(state.version,1);
console.log('Event PDF publish, read, replace, remove, later upload, stale edit, size and privacy checks passed.');
