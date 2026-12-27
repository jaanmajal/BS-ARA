"""Local UI integration. Pass Main backup and two Save Results exports (provisional and complete) from the DRILL-C3 demo."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse
import sys,json,os
live,day,final=[Path(x) for x in sys.argv[1:]]
raw=json.loads(live.read_text())
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox'])
 errors=[]
 def page(url):
  t=b.new_page(service_workers='block',viewport={'width':390,'height':850})
  t.on('pageerror',lambda e:errors.append(e.stack))
  t.on('dialog',lambda d:d.accept())
  def route(r):
   u=urlparse(r.request.url);p=Path(u.path.lstrip('/'))
   if u.hostname=='localhost' and p.is_file():
    if p.name=='index.html':
     # Inject only the simulated network/session state, leaving publisher hooks intact.
     src=p.read_text().replace("if(window.OfflinePublisher)window.OfflinePublisher.install({","""window.testInit=()=>{
       online=true; connectedToServer=true;controlSessionOwner=true;auth={currentUser:{isAnonymous:false}};
       dbRef=ctx.ref;dbRef.key=ctx.id;dbRef.toString=()=>'http://localhost/events/DRILL-C3';data=ctx.data;$('eventId').value=ctx.id;localStorage.setItem(dataEventKey,ctx.id);
       app={database:()=>({ref:()=>({root:{},on(){},off(){},get:async()=>({val:()=>controlSessionId})})})};
     };if(window.OfflinePublisher)window.OfflinePublisher.install({""")
     r.fulfill(body=src,content_type='text/html')
    elif p.name=='firebase-config.js':
     r.fulfill(content_type='application/javascript',body="""window.RC_FIREBASE_CONFIG={apiKey:'x',authDomain:'x',databaseURL:'https://demo.invalid',projectId:'demo'};window.listeners={};window.firebase={database:{ServerValue:{TIMESTAMP:1234567890000}},initializeApp:()=>({database:()=>({goOnline(){},goOffline(){},ref:p=>({on:(k,f)=>listeners[p]=f,off(){}})})})};""")
    else:r.fulfill(path=p)
   else:r.fulfill(body='',content_type='application/javascript')
  t.route('**/*',route);t.goto('http://localhost/'+url+'?event=DRILL-C3')
  return t
 t=page('index.html');p=page('results.html')
 t.evaluate("""raw=>{window.ctx={ready:true,id:'DRILL-C3',data:raw,ref:{get:async()=>({val:()=>structuredClone(ctx.data)}),child:k=>{if(k!=='offlinePublication')throw Error('Invalid path');return {transaction:async fn=>{const v=fn(ctx.data[k]??null);if(v===undefined)return {committed:false};if(v===null)delete ctx.data[k];else ctx.data[k]=v;return {committed:true}}}}}};testInit();document.querySelectorAll('#mainLeaderboardPanel details').forEach(x=>x.open=true)}""",raw)
 def click(k):
  t.evaluate("k=>document.getElementById('pub'+k).click()",k);t.wait_for_timeout(120)
  print(k,t.inner_text('#pubNote'))
 def show():
  data=t.evaluate('ctx.data')
  p.evaluate("v=>listeners['events/DRILL-C3']({val:()=>v,exists:()=>true})",data);p.wait_for_timeout(130)
  return p.inner_text('#publication')
 def load(f):
  t.set_input_files('#pubFile',f);click('Preview')
 load(day);assert t.is_disabled('#pubFinal') and not t.is_disabled('#pubProvisional')
 click('Provisional');assert 'DAY 1' in show()
 assert not p.is_visible('.stage-status-panel') and not p.is_visible('[aria-label="Group rotation overview"]')
 assert p.locator('#board tr').count()==3 and p.locator('#tabs button:enabled').count()==3
 assert not any(x in t.evaluate('JSON.stringify(ctx.data.offlinePublication)') for x in ['paperRef','paperHistory','marshalName','reservationId','Sheet A1','token','stageOwners'])
 before=p.inner_text('#mobileBoard')
 t.evaluate('ctx.data.results.a[0].ms=55000');show();assert before==p.inner_text('#mobileBoard')
 t.evaluate('ctx.data.results.a[0].ms=11000')
 load(final);assert not t.is_disabled('#pubFinal')
 click('Final');assert 'FINAL' in show() and p.inner_text('#completeCount')=='3'
 t.evaluate('ctx.data.publicResultsEnabled=false');show();assert not p.is_visible('#publication') and not p.inner_text('#board')
 t.evaluate('delete ctx.data.publicResultsEnabled')
 click('Restore');assert 'DAY 1' in show()
 t.evaluate("ctx.data.raceResetId='new'");assert not show()
 t.evaluate("delete ctx.data.raceResetId");click('Live');assert not show()
 assert t.evaluate('ctx.data')==raw
 for edit in ["f.event.eventId='wrong'","f.runs.push(f.runs[0])","f.event.raceResetId='x'","f.runs[0].ms=-1","f.event.scoringFormat='gate_bs'"]:
  assert t.evaluate("f=>{"+edit+";try{OfflinePublisher.project(f,ctx.id,ctx.data);return false}catch(e){return true}}",json.loads(day.read_text()))
 assert not errors,errors
 print('PASS station JSON to Main to public, stage tabs, no rotation, late sync, final, hidden results, restore, reset, identity and A/B preservation')
 b.close()
