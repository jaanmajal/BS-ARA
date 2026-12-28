// node v30/accounting.test.cjs — synthetic records only. No network or credentials.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=p=>fs.readFileSync(p,'utf8');
const script=file('v30/accounting.js');
const P=vm.runInNewContext(script+'\nRegistrationPayments');
const entry=(num,method,paid=false,status='approved')=>({
  id:'R'+num,name:'Driver '+num,method,paid,status,rev:1,
  num:status==='approved'?100+num:undefined
});
const qr=entry(2,'QR',true),due=entry(5,'Cash');
const sample=[qr,due];
const t=P.calculate(sample,50);
assert.equal(t.amount.received,5000);assert.equal(t.amount.qr,5000);
assert.equal(t.amount.cash,0);assert.equal(t.amount.due,5000);
assert.equal(t.amount.expected,10000);assert.equal(t.percent,50);
assert.equal(P.money(t.amount.received),'RM 50.00');
assert.equal(P.select(sample,'due','','priority')[0],due);
assert.equal(P.select(sample,'all','','priority')[0],due);
const pending={...entry(6,'QR',false,'pending'),hasReceipt:true};
const group={...entry(7,'Cash',true),members:['Member One','Member Two'],phone:'+6012 345-6789'};
const mixed=[...sample,group,pending,entry(8,'Cash',false,'pending'),entry(9,'Free'),entry(10,'Cash',true,'walkSync'),
  {...entry(11,'QR',false,'syncing'),reviewed:true},entry(12,'Cash',false,'removing'),entry(13,'QR',false,'revise')];
const totals=P.calculate(mixed,20.15);
assert.equal(totals.amount.received,4030);assert.equal(totals.amount.due,2015);
assert.equal(totals.amount.expected,6045);assert.equal(totals.amount.awaiting,2015);
assert.equal(totals.count.approved,4);assert.equal(totals.count.pending,2);assert.equal(totals.count.sync,2);
assert.equal(totals.count.free,1);assert.equal(totals.count.cash,1);assert.equal(totals.count.qr,1);
for(const key in totals.count)assert.equal(P.select(mixed,key,'','new').length,totals.count[key],key);
assert.equal(P.select(mixed,'cash','member Two','race')[0],group);
assert.equal(P.select(mixed,'all','0123456789','priority')[0],group);
assert.equal(P.select(mixed,'all','#107','priority')[0],group);
assert.equal(P.select(mixed,'qr','R2','name')[0],qr);
assert.equal(P.select(mixed,'pending','R2','name').length,0);
assert.equal(P.select(mixed,'all','','new')[0].id,'R13');
assert.equal(P.calculate([],null).percent,0);
assert.equal(P.calculate([entry(1,'Free')],0).amount.expected,0);
assert.throws(()=>P.calculate(sample,undefined));
assert.equal(P.calculate([entry(1,'QR',false)],50).amount.unpaid,5000);
assert.doesNotMatch(P.summary('Sample','test','today',totals),/Member|Driver|6789|R13/);
console.log('Counts, fee arithmetic, partial sync, free entries, team fees, search and private summary checks passed.');

// Exercise the production controls with a lightweight DOM substitute.
const html=file('registration.html');
assert.ok(html.indexOf('v30/accounting.js')<html.indexOf('v30/review.js'));
class Node{
  constructor(tag){this.tag=tag;this.children=[];this.value='';this.dataset={};this.style={};this.isConnected=true;
    this.classList={add(){},remove(){}};this.textContent='';this.labels={}}
  append(n){this.children.push(n)}
  replaceChildren(...a){this.children=a;this.textContent='';if(a[0])this.value=a[0].value}
  querySelector(t){return this.labels[t]??=new Node(t)}
  reset(){} setAttribute(name,value){this[name]=value} removeAttribute(name){delete this[name]}
  showModal(){this.open=true}close(){this.open=false}getBoundingClientRect(){return {bottom:40}}
}
const nodes={};
const get=id=>{assert.ok(html.includes('id="'+id+'"'),id);return nodes[id]??=new Node(id)};
const calls=[];let records=[...sample,pending].map(x=>({...x})),copied,deny=false,failRefresh=false;
const window={BSARA_ENDPOINT:'https://example.org/test',RC_FIREBASE_CONFIG:{apiKey:'testing'},addEventListener(){}};
const ctx=vm.createContext({window,URLSearchParams,URL,AbortController,Blob,atob,setTimeout,clearTimeout,setInterval,clearInterval,
  location:{search:'?event=test'},document:{getElementById:get,createElement:t=>new Node(t)},navigator:{clipboard:{writeText:v=>{copied=v}}},
  Option:class{constructor(v){this.value=v}},fetch:async(url,opts)=>{
    const p=JSON.parse(opts.body);calls.push(p.op||'login');
    if(!p.op)return {json:async()=>({idToken:'dummy'})};
    assert.equal(p.idToken,'dummy');assert.equal(p.key,undefined);
    if(deny)return {json:async()=>({error:'Event access denied'})};
    const r=records.find(x=>x.id===p.id);
    let result;
    switch(p.op){
      case 'events':
        result=p.watch?{ids:['test','second'],list:{name:'Test race',fee:50,rows:records.map(x=>({...x})),deskVersion:'v2'}}:['test','second'];break;
      case 'list':
        if(failRefresh)throw Error('Offline');
        result={name:'Test race',fee:50,rows:p.event==='test'?records.map(x=>({...x})):[]};break;
      case 'receipt':result={type:'image/png',data:'YQ=='};break;
      case 'approve':assert.equal(p.verified,true);r.status='syncing';r.reviewed=true;result={saved:true};break;
      case 'cash':assert.equal(r.paid,false);r.paid=true;result={saved:true};break;
      default:throw Error('Unexpected operation');
    }
    return {json:async()=>({result})};
  }});
vm.runInContext(script,ctx);
vm.runInContext(file('v30/review.js'),ctx);
const wait=()=>new Promise(resolve=>setImmediate(resolve));
const find=(n,title)=>n.textContent===title?n:n.children.map(x=>find(x,title)).find(Boolean);
const tap=async el=>{assert.ok(el);assert.ok(!el.disabled);el.onclick();await wait()};
(async()=>{
  get('login').onsubmit({preventDefault(){}});await wait();
  assert.equal(get('totalValue').textContent,'RM 50.00');
  const oldCount=Number(get('alertCount').textContent);
  get('search').value='xyz';records.push({...entry(200,'Cash'),status:'pending'});
  await ctx.document.onvisibilitychange();
  assert.equal(Number(get('alertCount').textContent),oldCount+1);assert.equal(get('search').value,'xyz');
  await tap(get('bell'));assert.equal(get('search').value,'');assert.match(get('count').textContent,/Review/);
  records.pop();await tap(get('refresh'));
  await tap(get('due'));assert.equal(get('rows').children.length,1);
  await tap(find(get('rows'),'Record cash received'));assert.ok(get('confirmDialog').open);
  assert.match(get('confirmText').textContent,/50\.00/);
  await tap(get('cancelAction'));assert.ok(!calls.includes('cash'));
  await tap(find(get('rows'),'Record cash received'));await tap(get('commitAction'));
  assert.equal(get('totalValue').textContent,'RM 100.00');
  assert.equal(get('cash').querySelector('strong').textContent,'RM 50.00');
  assert.equal(get('due').querySelector('strong').textContent,'RM 0.00');
  await tap(find(get('filters'),'Review'));
  assert.ok(find(get('rows'),'Verify & approve').disabled);
  await tap(find(get('rows'),'View receipt'));
  await tap(find(get('rows'),'Verify & approve'));await tap(get('commitAction'));
  assert.match(get('exceptions').textContent,/50\.00/);
  assert.equal(get('totalValue').textContent,'RM 100.00');
  records.find(x=>x.id==='R6').status='approved';records.find(x=>x.id==='R6').paid=true;
  await tap(get('refresh'));assert.equal(get('totalValue').textContent,'RM 150.00');
  await tap(get('copy'));assert.match(copied,/Total received · RM 150.00/);assert.doesNotMatch(copied,/Driver/);
  records.push(entry(20,'Cash'));
  await tap(get('refresh'));await tap(get('due'));
  await tap(find(get('rows'),'Record cash received'));failRefresh=true;
  await tap(get('commitAction'));
  assert.equal(get('results').hidden,true);assert.equal(get('rows').children.length,0);
  assert.match(get('notice').textContent,/cash recorded/);
  failRefresh=false;await tap(get('refresh'));assert.equal(get('totalValue').textContent,'RM 200.00');
  assert.equal(calls.filter(x=>x==='cash').length,2);
  get('events').value='second';failRefresh=true;get('events').onchange();await wait();
  assert.equal(get('results').hidden,true);assert.equal(get('rows').children.length,0);
  failRefresh=false;await tap(get('refresh'));assert.equal(get('totalValue').textContent,'RM 0.00');
  deny=true;await tap(get('refresh'));assert.equal(get('desk').hidden,true);
  assert.equal(get('rows').children.length,0);assert.equal(get('totalValue').textContent,'');
  console.log('Login, tabs, cancel, receipt gate, collection, roster sync, copying, event isolation and access closure passed.');
})().catch(e=>{console.error(e,get('notice').textContent);process.exit(1)});
