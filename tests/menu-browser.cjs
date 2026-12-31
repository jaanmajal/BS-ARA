'use strict';
// Use the runner's installed Chrome with disposable storage, local assets and no
// Firebase config or SDK. No event links, live data, timing writes or credentials.
const fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
const chrome=['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'].find(f=>fs.existsSync(f)&&(!f.endsWith('/chromium')||fs.existsSync('/usr/lib/chromium/chromium')));
function probe(){
 const errors=[];
 const report=s=>{new Image().src='/report?msg='+encodeURIComponent(s)};
 const check=(ok,reason)=>{if(!ok)throw Error(reason)};
 for(const frame of document.querySelectorAll('iframe')){
  report('Checking '+frame.dataset.role+' '+frame.width);
  const doc=frame.contentDocument,one=s=>doc.querySelector(s);
  const visible=s=>one(s)?.getClientRects().length&&one(s).offsetHeight>0;
  const tap=s=>{check(visible(s),'not visible '+s);one(s).click()};
  const tab=name=>tap('[data-tab="'+name+'"]');
  try{
   if(frame.dataset.role==='main'){
    check(visible('#araHome'),'Home missing');
    check(!one('[data-main-section]'),'main accordion wrapper remains');
    check(!one('#main-section-accordion'),'old accordion controller remains');
    const ops=one('#raceOperations');
    check(ops&&ops.parentElement.id==='planArea','race plan missing');
    const menus={
     Drivers:['mainDriverRegistration','lateDriverRegistrationPanel'],
     Race:['bs28Panel','manualInputPanel','marshalStageManagement','stageGateSetup','penaltyPanel','orderCard'],
     Results:['mainLeaderboardPanel','eventRecoveryPanel','publishArea','a4Reports'],
     Control:['eventSettingsPanel','planArea','eventUtilitiesPanel','handoverArea','luckyDrawPanel']
    };
    for(const [name,keys] of Object.entries(menus)){
     tab(name);
     for(const key of keys){
      const button=one('[data-panel="'+key+'"]');
      check(button?.offsetWidth>=Math.min(285,frame.clientWidth-60),key+' narrow menu');
      tap('[data-panel="'+key+'"]');
      check(visible('#'+key),key+' hidden');
      if(!['orderCard','publishArea','a4Reports'].includes(key))check(visible('#'+key+' .main-section-content'),key+' page content missing');
      check(!one('#'+key+' details[data-main-section]'),key+' still collapsible');
      check(one('#raceOperations')===ops,'moved race controls');
      if(key==='planArea')check(visible('#raceOperations [data-mode=A]')&&visible('#raceOperations [data-mode=B]'),'plan buttons missing');
      if(key==='handoverArea')check(visible('#c3Backups')&&visible('#takeCommit'),'handover controls missing');
      if(key==='mainDriverRegistration')check(visible('#rosterBar'),'driver roster controls missing');
      if(key==='lateDriverRegistrationPanel')check(visible('#bs28LateName')&&visible('#bs28LateGroup'),'late registration missing');
      if(key==='bs28Panel')check(visible('#bs28LiveGroups'),'group rotation controls missing');
      if(key==='marshalStageManagement')check(one('#marshalLink')?.closest('#marshalStageManagement'),'Marshal link misplaced');
      if(key==='mainLeaderboardPanel'){
       check(one('#publicResultsLink')?.closest('#mainLeaderboardPanel'),'Results link misplaced');
       check(one('#copyResultsLink')?.closest('#mainLeaderboardPanel'),'Copy Results missing');
       check(one('#pubPanel'),'advanced publisher missing');
      }
      if(key==='publishArea'){
       check(visible('#pubPanel'),'advanced publisher page missing');
       one('#pubPanel').open=true;
       check(one('#pubPanel').open&&visible('#pubPanel'),'advanced publisher accordion unavailable');
      }
      if(key==='eventUtilitiesPanel')check(one('#eventUtilitiesPanel details[name="utilities-subsections"]'),'internal advanced accordions missing');
      tap('#araHeading button');
     }
    }
    tab('Home');
    check(!visible('#takeCommit')&&!visible('#raceOperations'),'controls leaked onto Home');
    check(one('#bs28HomeCatchup')?.hidden===true,'empty catch-up panel should be hidden');
   }else if(frame.clientWidth>800){
    check(visible('#refreshMarshal'),'desktop refresh missing');
    check(!visible('#planCSwitch'),'desktop handover exposed');
    tap('#phoneBackupArea summary');
    check(visible('#planCSwitch'),'desktop handover missing');
    tap('#phoneBackupArea summary');
    check(!visible('#planCSwitch'),'desktop handover failed to close');
   }else{
    tab('Event');check(visible('#refreshMarshal'),'refresh missing');
    check(one('#phoneBackupArea > #planCSwitch')&&!visible('#planCSwitch'),'handover exposed');tap('#phoneBackupArea summary');
    check(visible('#planCSwitch'),'handover missing');
    tab('Timer');check(!visible('#planCSwitch')&&!visible('#refreshMarshal'),'switch on Timer');
    check(one('#faultRestartRow details #faultReleaseButton')&&one('#faultRestartRow details #faultRestartButton'),'false start options missing');
    // Visual state only. The actual lock and timer callbacks are tested in marshal-release.
    one('#faultRestartRow').classList.remove('hidden');
    tap('#faultRestartRow summary');
    check(visible('#faultReleaseButton')&&visible('#faultRestartButton'),'hidden false-start controls');
    tab('Groups');check(one('#bs28RotationDetails').open,'group selection');
    tab('Penalties');check(!visible('#planCSwitch'),'switch on Penalties');
   }
   check(doc.documentElement.scrollWidth<=frame.clientWidth+2,'overflow '+doc.documentElement.scrollWidth);
  }catch(e){errors.push(frame.dataset.role+' '+frame.width+' '+e.message)}
 }
 report(errors.length?'FAIL '+errors.join(', '):'PASS browser menus');
}
async function run(){
 if(!chrome){
  if(process.env.GITHUB_ACTIONS==='true')throw Error('Chrome required on CI runner');
  console.log('Browser menu checks require Chrome and run on the Linux CI runner.');return;
 }
 let done;
 const finished=new Promise(resolve=>done=resolve);
 const server=http.createServer((req,res)=>{
  const file=new URL(req.url,'http://localhost').pathname.slice(1);
  if(!file||file.endsWith('.html'))console.log('Loading',file||'test frames');
  if(file==='report'){
   const msg=new URL(req.url,'http://localhost').searchParams.get('msg');
   console.log(msg);res.writeHead(204);res.end();
   if(/^(PASS|FAIL)/.test(msg))done(msg);
   return;
  }
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; worker-src 'none'; connect-src 'none'");
  if(!file){
   res.setHeader('Content-Type','text/html');
   return res.end('<!doctype html><body><script>window.addEventListener("message",e=>{if(e.origin===location.origin)new Image().src="/report?msg="+encodeURIComponent(e.data)})</script><iframe width="390" height="844" data-role="main" src="/index.html"></iframe><iframe width="1240" height="850" data-role="main" src="/index.html"></iframe><iframe width="390" height="844" data-role="marshal" src="/marshal.html"></iframe><iframe width="1240" height="844" data-role="marshal" src="/marshal.html"></iframe><script>window.onload=()=>setTimeout('+probe.toString()+',1500)</script>');
  }
  if(!/^(?:(?:mobile|v30)\/)?[\w.-]+\.(?:js|css|png|html)$/.test(file)||file==='firebase-config.js'||!fs.existsSync(file)){
   res.writeHead(404);return res.end();
  }
  const type={js:'text/javascript',html:'text/html',css:'text/css',png:'image/png'}[file.split('.').pop()];
  res.setHeader('Content-Type',type);
  if(type==='text/html')return res.end(fs.readFileSync(file,'utf8').replace(/<head>/i,'<head><script>window.alert=()=>{};window.confirm=()=>false;window.prompt=()=>null;window.addEventListener("error",e=>parent.postMessage(location.pathname+" "+e.lineno+" "+e.message,location.origin));window.addEventListener("load",()=>parent.postMessage(location.pathname+" ready",location.origin));</script>').replace(/<script [^>]*src="(?:https:|firebase-config)[^"]*"[^>]*><\/script>/g,''));
  res.end(fs.readFileSync(file));
 });
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'bsara-menu-'));
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const flags=['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+profile];
  if(process.env.GITHUB_ACTIONS==='true')flags.push('--no-sandbox');
  const child=spawn(chrome,[...flags,'http://127.0.0.1:'+server.address().port+'/'],{timeout:30000});
  let err='';
  child.stdout.resume();child.stderr.on('data',b=>err+=b);
  const exit=new Promise((resolve,reject)=>{child.on('exit',resolve);child.on('error',reject)});
  const result=await Promise.race([finished,exit]);
  if(child.exitCode===null){child.kill();await exit}
  if(result!== 'PASS browser menus') console.error('Browser probe result:',result);
  if(result!=='PASS browser menus')throw Error(String(result)+' '+err.slice(-350));
  console.log('PASS browser menus on phone and desktop, Plan C handover isolation and Marshal tabs');
 }finally{server.close();await fs.promises.rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:200})}
}
run().catch(e=>{console.error(e);process.exitCode=1});
