"""Isolated Main and Marshal browser integration. Use a fresh localhost emulator only."""
import os,subprocess,json,urllib.request as http
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
sdk=Path(os.environ['NODE_PATH'])/'firebase'
rules=subprocess.check_output(['node','tests/rotation-fixture.cjs'])
def seed(path,body):
 url='http://127.0.0.1:9902/'+path+'.json?ns=demo-bsara'
 http.urlopen(http.Request(url,method='PUT',data=body,headers={'Authorization':'Bearer owner'})).read()
if json.load(http.urlopen('http://127.0.0.1:9902/.json?ns=demo-bsara')) is not None:
 raise RuntimeError('Use a fresh disposable emulator only')
seed('.settings/rules',rules)
event=dict(eventName='Circuit',scoringFormat='classic_bs',raceResetId='demo',cutoffs=[600000]*2,gateTotals=[10]*2,penaltyRules=[dict(id='p',points=15,name='Pole')],drivers={d:dict(name='Driver '+d,num=str(101+i)) for i,d in enumerate('abcd')})
plan=dict(enabled=True,phase='RACING',version=28,revision=1,assignmentMode='manual',startOrderMode='random',groupCount=2,groups={},orders={},stageOwners={},stages={})
for i,drivers in enumerate(['ab','cd'],1):
 g,ss='G'+str(i),'SS'+str(i)
 plan['groups'][g]=dict(members=list(drivers),status='READY',currentStage=ss,visitIndex=0)
 plan['orders'][g]={ss:dict(order=list(drivers),drawId='seed'+g,drawMethod='MANUAL_EXTERNAL_ORDER')}
 plan['stageOwners'][ss]=g
 plan['stages'][ss]=dict(open=True,included=True)
online_only=os.getenv('ONLINE_ONLY')=='1'
contest=os.getenv('CONTEST')=='1'
if contest:
 plan['stages']['SS3']=dict(open=True,included=True)
 event['cutoffs'].append(600000)
 event['gateTotals'].append(10)
event['groupRotationV28']=plan
seed('',json.dumps(dict(events={'CAMP-77':event},controlSessions={'CAMP-77':dict(activeSessionId='control')},marshalAccessControl={'CAMP-77':dict(enabled=True,token='training')})).encode())
# All hooks are injected in memory into pages served only by Playwright.
bridge=subprocess.Popen(['node','tests/operations-bridge.cjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
setup="""window.connectFixture=async(uid,si)=>{
 $('eventId').value='CAMP-77';localStorage.setItem('bs28-test-event-id','CAMP-77');
 app=firebase.initializeApp({databaseURL:'http://127.0.0.1:9902?ns=demo-bsara',projectId:'demo-bsara',apiKey:'demo'});
 const db=app.database();window.db=db;
 db.useEmulator('127.0.0.1',9902,{mockUserToken:{sub:uid,user_id:uid,firebase:{sign_in_provider:si<0?'password':'anonymous'}}});
 auth={currentUser:{uid,getIdToken:async()=>uid,isAnonymous:si>=0}};dbRef=db.ref('events/CAMP-77');
 data=normalizeData((await dbRef.get()).val());online=true;connectedToServer=true;
 window.snapshot=async(path='events/CAMP-77')=>(await db.ref(path).get()).val();
 db.ref('.info/connected').on('value',s=>{connectedToServer=s.val()===true});
 window.connected=()=>connectedToServer;
 """
main=setup+"""
 controlSessionOwner=true;
 window.pulse=bs28Pulse;
 window.diag=()=>({bs28CoordinatorWarning,controlSessionId,controlSessionOwner,bs28PulseBusy,online,connectedToServer});
 dbRef.on('value',s=>{data=normalizeData(s.val());bs28WatchInbox();bs28RenderMain()});
 bs28WatchInbox();bs28RenderMain();
}"""
phone=setup+"""
 stage=si;marshalName=uid;localStorage.setItem(marshalNameKey,uid);$('marshalNameInput').value=uid;
 marshalGateRef=db.ref('marshalSessions/CAMP-77/'+uid);
 await marshalGateRef.set({marshalName:uid,token:'training',enabled:true,marshalSessionId});
 await verifyMarshalSessionOnline();
 bs28StartListeners();render();bs28RenderMarshal();
 window.phone=()=>({busy:bs28Submitting,owners:bs28Plan()?.stageOwners,msg:$('bs28SwitchStatus').textContent,live:bs28IsFirebaseLive(),stage,driver:selected(),ready:!$('start').disabled,running:!!running,pending:!!pendingRun,saving:savingResult,info:$('runInfo').textContent,group:$('bs28NextGroup').value});
 window.flush=flushPending;
 window.store=()=>BSARA_OFFLINE_STORE.listAll('CAMP-77');
}"""
errors=[]
def tab(uid,i):
 t=browser.new_page(viewport={'width':1300 if i<0 else 390,'height':850},service_workers='block')
 t.set_default_timeout(10000)
 t.on('pageerror',lambda e:errors.append((uid,e.stack[:320])))
 t.on('console',lambda msg:print(uid,msg.text[:180]) if msg.type in ('warning','error') else None)
 def dialog(d):
  print(uid,d.type,d.message[:105])
  if d.type=='prompt':d.accept(str(prompt[0]))
  else:d.accept()
 t.on('dialog',dialog)
 file='index.html' if i<0 else 'marshal.html'
 html=Path(file).read_text().replace('<script src="mobile/race-operations.js">','<script>window.BSARA_OPERATIONS_READY=true</script><script src="mobile/race-operations.js">')
 mark='async function bs28Pulse()' if i<0 else 'async function bs28SelectSS()'
 html=html.replace(mark,(main if i<0 else phone)+';\n'+mark)
 def route(r):
  path=urlparse(r.request.url).path.lstrip('/')
  if path=='raceOperations':
   if r.request.method=='OPTIONS':return r.fulfill(status=204,headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST','access-control-allow-headers':'authorization,content-type'})
   bridge.stdin.write(json.dumps([uid,r.request.post_data_json])+'\n');bridge.stdin.flush()
   out=json.loads(bridge.stdout.readline())
   print('service',uid,r.request.post_data_json['action'],out.get('error','ok'))
   return r.fulfill(status=409 if 'error' in out else 200,json=out,headers={'access-control-allow-origin':'*'})
  f=Path(path)
  if path==file:r.fulfill(body=html,content_type='text/html')
  elif f.name in ('firebase-app-compat.js','firebase-database-compat.js'):r.fulfill(path=sdk/f.name)
  elif f.name=='device.js':r.fulfill(body='window.MainDevice={id:"control",ready:Promise.resolve(false)}',content_type='application/javascript')
  elif path in ('bs28-core.js','bs28-sync.js','bs28-scoring.js') or (path.startswith('mobile/') and f.is_file()):r.fulfill(path=f)
  else:r.fulfill(body='',content_type='application/javascript')
 t.route('**/*',route)
 t.on('pageerror',lambda e:print('pageerror',e))
 t.goto('http://localhost/'+file+('' if i<0 else '?event=CAMP-77&marshal=1&token=training'))
 t.evaluate('a=>connectFixture(...a)',[uid,i])
 t.evaluate('RaceOps.observe()')
 if i>=0:t.wait_for_function('phone().live');print(t.evaluate('phone()'))
 return t
prompt=[1]
with sync_playwright() as w:
 browser=w.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox'])
 m=tab('test-organiser',-1);a=tab('alpha',0);b=tab('beta',1)
 def until(check):
  for _ in range(180):
   if check():return
   m.wait_for_timeout(125)
  print(m.evaluate("diag()"),a.evaluate("phone()"),b.evaluate("phone()"))
  raise AssertionError("Timeout")
 def press(t,selector):
  t.wait_for_function("s=>document.querySelector(s)&&!document.querySelector(s).disabled",arg=selector)
  t.eval_on_selector(selector,'e=>e.click()')
 def link(t,on):
  t.evaluate('v=>v?db.goOnline():db.goOffline()',on)
  t.wait_for_function('v=>connected()===v',arg=on)
 def reserve(t,name,n):
  t.evaluate('RaceOps.downloadVisit()')
  t.wait_for_function("n=>BSARA_OFFLINE_STORE.getReservation('CAMP-77',n-1).then(v=>!!v)",arg=n)
 def start(t,d):
  t.wait_for_function('d=>phone().driver===d',arg=d)
  press(t,'#start')
  try:t.wait_for_function('phone().running',timeout=4500)
  except Exception:
   print('START failure',errors,t.evaluate('phone()'),t.evaluate('document.getElementById("syncMsg").textContent'),t.evaluate('document.querySelector(".race-modal")?.innerText'),t.evaluate('store().then(l=>l.map(r=>[r.status,r.conflictReason]))'));raise
 def save(t,d):
  press(t,'#stop');press(t,'#confirmStop');press(t,'#saveResult');press(t,'.race-modal-confirm')
  press(t,'.race-modal-ok');t.wait_for_function('!phone().saving')
  if online_only:until(lambda:t.evaluate("d=>store().then(l=>l.some(r=>r.driverId===d&&r.stageIndex===phone().stage&&r.status==='synced'))",d))
  print('saved',d,t.evaluate('phone()'))
 if online_only:
  link(m,False)
  start(a,'a');start(b,'c')
  press(a,'[data-add-penalty]');save(a,'a');save(b,'c')
  start(a,'b');start(b,'d');save(a,'b');save(b,'d')
 else:
  m.wait_for_function("document.querySelector('#raceOperations p').textContent.includes('Connected')")
  assert m.is_visible('[data-mode="B"]')
  m.set_viewport_size(dict(width=390,height=840))
  m.wait_for_selector('#araHome [data-mode="B"]')
  assert m.eval_on_selector('#raceOperations','e=>e.getBoundingClientRect().right<=innerWidth')
  m.click('[data-tab="Race"]')
  m.click('[data-panel="marshalStageManagement"]')
  m.wait_for_selector('#marshalStageManagement [data-mode="B"]')
  m.set_viewport_size(dict(width=1300,height=850))
  m.wait_for_selector('body > #raceOperations')
  press(m,'[data-mode="B"]')
  for t in (a,b):t.wait_for_function("RaceOps.modeB()")
  reserve(a,'alpha',1)
  for client,path in [(m,'events/CAMP-77/results/a/0'),(a,'events/CAMP-77/groupRotationV28'),(b,'raceModes/CAMP-77')]:
   assert client.evaluate("path=>db.ref(path).set({invalid:true}).then(()=>false,e=>e.code==='PERMISSION_DENIED')",path)
  print('PASS direct writes denied during reservation')
  if os.getenv('RECOVERY')=='1':
   link(a,False)
   m.get_by_text('Emergency Marshal Recovery',exact=True).first.click()
   m.wait_for_selector('#raceOperations article select')
   m.select_option('#raceOperations article select','beta')
   m.get_by_text('Replace device & resume remaining drivers').click()
   until(lambda:m.evaluate("snapshot('marshalStageReservations/CAMP-77/SS1/authUid')")== 'beta')
   assert m.evaluate("snapshot('events/CAMP-77/results')") is None
   assert not errors,errors
   print('PASS Main desktop and phone selector, offline device transfer via Emergency Marshal Recovery')
   browser.close()
   raise SystemExit(0)
  reserve(b,'beta',2)
  start(a,'a');link(a,False);link(b,False);start(b,'c')
  press(a,'[data-add-penalty]');save(a,'a');save(b,'c')
  start(a,'b');start(b,'d');save(a,'b');save(b,'d')
  assert not m.evaluate("snapshot('events/CAMP-77/results')")
  link(m,False)
  print('PASS two concurrent groups, disconnect before and during timing')
  link(a,True);link(b,True)
 for t in (a,b):
  until(lambda:t.evaluate("store().then(l=>l.length===2&&l.every(r=>r.status==='synced'))"))
 def official():return a.evaluate("snapshot('events/CAMP-77/groupRotationV28')")
 def move(t,g,dest,submit=True):
  t.wait_for_function("g=>Array.from(document.querySelector('#bs28NextGroup').options).some(x=>x.value===g)",arg=g)
  t.eval_on_selector('#bs28NextGroup',"(el,g)=>{el.value=g;el.dispatchEvent(new Event('change'))}",g)
  press(t,'[data-bs28-pick-stage="'+dest+'"]');print('choice',t.evaluate("[phone(),document.querySelector('#bs28SwitchStatus').textContent]"))
  if submit:press(t,'#bs28SwitchButton')
 if not online_only:
  until(lambda:not official().get('stageOwners'))
 for t in (a,b):t.wait_for_function("document.querySelector('#bs28NextGroup').options.length>=3")
 if contest:
  move(a,'G1','SS3',False);move(b,'G2','SS3',False)
  for t in (a,b):t.eval_on_selector('#bs28SwitchButton','el=>el.click()')
 else:
  move(a,'G1','SS2');move(b,'G2','SS1')
 def remote():return a.evaluate("snapshot('events/CAMP-77/groupRotationV28')")
 if contest:
  until(lambda:'SS3' in remote().get('stageOwners',{}))
  winner=remote()['stageOwners']['SS3']
  loser='G1' if winner=='G2' else 'G2'
  until(lambda:remote()['groups'][loser]['status']=='CHOOSING')
  assert 'SS3' not in remote()['orders'][loser]
  alt='SS2' if loser=='G1' else 'SS1'
  move(a if loser=='G1' else b,loser,alt)
  until(lambda:remote().get('stageOwners')=={'SS3':winner,alt:loser})
  assert not errors and not m.evaluate("connected()"),errors
  print('PASS concurrent SS3 selection and alternative with Main offline')
  if not online_only:
   for t in (a,b):until(lambda:t.evaluate("BSARA_OFFLINE_STORE.listReservations('CAMP-77').then(v=>v.length===1)"))
  browser.close()
  raise SystemExit(0)
 until(lambda:remote().get("stageOwners")=={"SS1":"G2","SS2":"G1"})
 for t,i in [(a,1),(b,0)]:
  t.wait_for_function('i=>phone().stage===i&&phone().live',arg=i)
 assert not m.evaluate("connected()")
 print('PASS SS swap with Main offline')
 if not online_only:
  for t,i in [(a,1),(b,0)]:until(lambda:t.evaluate("i=>BSARA_OFFLINE_STORE.getReservation('CAMP-77',i).then(v=>!!v)",i))
 orders=official()['orders']
 aa=orders['G1']['SS2']['order'];bb=orders['G2']['SS1']['order']
 print(aa,bb)
 if not online_only:link(a,False);link(b,False)
 start(a,aa[0]);start(b,bb[0]);save(a,aa[0]);save(b,bb[0])
 start(a,aa[1]);start(b,bb[1])
 link(a,True);link(b,True)
 for t in (a,b):assert t.evaluate("phone().running")
 save(a,aa[1]);save(b,bb[1])
 for t in (a,b):
  t.evaluate('flush()')
  until(lambda:t.evaluate("store().then(l=>l.length===4&&l.every(r=>r.status==='synced'))"))
  t.evaluate('flush()')
 print('PASS second round and retry')
 link(m,True)
 until(lambda:m.evaluate("snapshot('events/CAMP-77/results')")==a.evaluate("snapshot('events/CAMP-77/results')"))
 results=m.evaluate("snapshot('events/CAMP-77/results')")
 records=a.evaluate('store()')+b.evaluate('store()')
 assert len({r['runId'] for r in records})==8
 assert set(results)==set('abcd') and all(len(v)==2 for v in results.values())
 for r in records:
  saved=results[r['driverId']][r['stageIndex']]
  assert saved['runId']==r['runId'] and saved==r['result'],(saved,r['result'])
 assert m.evaluate("snapshot('events/CAMP-77/penalties/a/0')")[0]['count']==1
 until(lambda:not official().get('stageOwners'))
 final=official()
 assert not final.get('stageOwners')
 for group in final['groups'].values():
  assert group['status']=='FINISHED' and group['visitIndex']==2
  assert group['completedStages']=={'SS1':True,'SS2':True}
  assert sum(group['firstDriverCounts'].values())==2 and len(group['firstDriverHistory'])==2
 assert not m.evaluate("snapshot('stageLocks/CAMP-77')")
 assert not m.evaluate("snapshot('marshalStageReservations/CAMP-77')")
 if not online_only:
  press(m,'[data-mode="A"]')
  for t in (a,b):t.wait_for_function("!RaceOps.modeB()")
  m.wait_for_function("!document.querySelector('[data-mode=A]').disabled")
  print('PASS Plan A restored after all visits verified')
 assert not errors,errors
 print('PASS 8 distinct matching results, both groups finished, no residual owners, reservations or run locks')
