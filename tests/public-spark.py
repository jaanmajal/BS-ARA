"""No Firebase calls. Exercise the actual public page and named-app lifecycle."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse
import os
mock="""
window.RC_FIREBASE_CONFIG={apiKey:'x',authDomain:'x',databaseURL:'https://demo.invalid',projectId:'demo'};
window.listeners={};window.connections=0;
const db={goOnline(){connections++},goOffline(){connections--},ref(p){
 return {on(k,f){listeners[p]=f},off(k,f){if(listeners[p]===f)delete listeners[p]}};
}};
window.firebase={initializeApp:()=>({database:()=>db})};
window.send=v=>listeners['events/Q']({val:()=>v,exists:()=>!!v});
window.hide=v=>{Object.defineProperty(document,'hidden',{value:v,configurable:true});document.dispatchEvent(new Event('visibilitychange'))};
"""
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('CHROME'),args=['--no-sandbox'])
 t=b.new_page()
 errors=[]
 t.on('pageerror',lambda e:errors.append(e.message))
 def route(r):
  f=Path(urlparse(r.request.url).path.lstrip('/'))
  if f.name=='firebase-config.js':r.fulfill(body=mock,content_type='application/javascript')
  elif str(f) in ('results.html','bs28-core.js','bs28-scoring.js'):r.fulfill(path=f)
  else:r.fulfill(body='',content_type='application/javascript')
 t.route('**/*',route)
 t.goto('http://localhost/results.html?event=Q')
 assert not errors,errors
 t.evaluate("send({drivers:{x:{name:'Test'}}})")
 t.wait_for_function("document.getElementById('driverCount').textContent==='1'",timeout=3000)
 t.evaluate("hide(true);hide(true)")
 assert t.evaluate("connections===0&&!Object.keys(listeners).length")
 t.evaluate("hide(false);hide(false);send({drivers:{x:{},y:{}}});send({publicResultsEnabled:false})")
 assert t.evaluate("connections===1&&Object.keys(listeners).length===2")
 t.wait_for_timeout(100)
 assert t.text_content('#driverCount')=='0' and not errors,errors
 print('PASS Public Results initial load, suspend, reconnect, disabled publication')
 b.close()
