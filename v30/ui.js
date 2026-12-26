(()=>{
'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,k=>'&#'+k.charCodeAt(0)+';');
const demo=typeof window.demoAPI==='function', params=new URLSearchParams(location.search);
const safeUrl=u=>/^https:\/\//.test(u)?esc(u):'';
const button=(a,t,primary=false)=>'<button type="button" data-do="'+a+'" class="'+(primary?'go':'')+'">'+esc(t)+'</button>';
const field=(n,t,v='',attrs='required')=>'<label>'+esc(t)+'<input name="'+n+'" value="'+esc(v)+'" '+attrs+'></label>';
const select=(n,t,options,v)=>'<label>'+t+'<select name="'+n+'">'+options.map(([k,l])=>'<option value="'+k+'" '+(v===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label>';
const box=(n,t,v)=>'<label><input type="checkbox" name="'+n+'" '+(v?'checked':'')+'>'+t+'</label>';
function start(root,event,control){
 let key='',c,info,pass,token,rows=[],busy=false;
 const storage=(demo?'demo-':'')+'bsara-pass-'+event;let memory='';
 let viewTime=0;
 const posterKey='bsara-public-header-1:'+event;
 function cachedPoster(){
   if(demo)return;
   try{const item=JSON.parse(sessionStorage.getItem(posterKey));if(item?.until>Date.now())return item}catch{}
 }
 async function loadView(){
   const cache=cachedPoster();
   const result=await api('view',cache?.version&&cache.ad?.banner?{bannerVersion:cache.version}:{});
   if(result.reuseBanner&&cache)result.c.banner=cache.ad.banner;
   const {name,date,venue,banner}=result.c;
   if(!demo)try{sessionStorage.setItem(posterKey,JSON.stringify({until:Date.now()+300000,version:result.version,ad:{name,date,venue,banner}}))}catch{}
   viewTime=Date.now();
   return result;
 }
 const base=new URL('register.html',location.href);base.searchParams.set('event',event);
 const share=gate=>base.href+'&v=308'+(gate?'&checkin=1':'');
 const query=q=>root.querySelector(q);
 const money=x=>'RM'+Number(x).toFixed(2);
 const fee=()=>c.pay==='Free'?'Free':money(c.fee)+' per '+(c.size>1?'team':'driver');
 const status=r=>r.status==='walkSync'?'Walk-in · Sync incomplete':r.status==='removing'?'No-show sync in progress':r.status==='held'?'Form started · Not submitted':r.status==='approved'?'Approved · #'+r.num:r.status==='revise'?'Corrections requested':r.status==='syncing'?'Approval in progress':'Awaiting review';
 const payment=r=>r.status==='walkSync'?'Payment recorded on completion · Do not collect twice':r.method==='Free'?'Free entry':r.paid?'Paid · '+money(c.fee):r.method==='Cash'?'Cash due · '+money(c.fee):'Receipt under review';
 let stopRules;
 function screen(html){
   if(stopRules){stopRules();stopRules=null;}
   root.innerHTML='<header><b>BS-ARA <em>///</em></b>'+button(control?'close':demo?'demoDesk':'home',control?'Close':demo?'Demo organiser':'Event')+'</header><article>'+(demo?'<small>LOCAL DEMO · Sample data only</small>':'')+html+'<p role="alert"></p></article>';
   root.parentElement.scrollTop=0;if(!control)window.scrollTo(0,0);
 }
 async function api(action,args={}){
   if(control&&!demo)control.assertAccess();
   const p={event,action,...args};if(key)p.key=key;
   if(demo)return window.demoAPI(p);
   if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(window.BSARA_ENDPOINT))throw Error('Online registration is not connected. Configure v30/config.js first.');
   const res=await fetch(window.BSARA_ENDPOINT,{method:'POST',body:JSON.stringify(p),credentials:'omit'});
   const out=await res.json();
   if(control&&!demo){
     control.assertAccess();
     if(!root.isConnected||root.parentElement?.open===false)throw Error('Registration centre closed.');
     if(['Check organiser key','Organiser only','Organiser key required'].includes(out.error)){
       control.rememberKey('');key='';login();
     }
   }
   if(out.error)throw Error(out.error);return out.result;
 }
 async function run(fn){
   if(busy)return;busy=true;
   const msg=query('[role=alert]');if(msg)msg.textContent='Working…';
   try{await fn();if(msg)msg.textContent=''}
   catch(e){if(!query('[role=alert]'))screen('');query('[role=alert]').textContent=e.message}
   finally{busy=false}
 }
 function savePass(){
   const code=pass.id+'-'+token;
   memory=code;try{localStorage.setItem(storage,code)}catch{}
   return code;
 }
 function saved(){try{return memory||localStorage.getItem(storage)||''}catch{return memory}}
 const imageData=u=>typeof u==='string'&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(u)?u:'';
 const rulesLink=()=>'<a href="rules.html?event='+encodeURIComponent(event)+'&amp;from=results" target="_blank" rel="noopener">View event rules ↗</a>';
 const ruleSummary=v=>'<b>'+esc(v.scoring)+'</b><pre>'+esc([v.stages,v.penalties,v.rules].filter(Boolean).join('\n'))+'</pre>'+rulesLink();
 const qrPage=base.href+'&paymentQR=1';
 let prepareSettings;
 async function compress(file,qr){
   if(!file||file.size>25000000)throw Error('Choose an image under 25 MB.');
   const img=new Image(),url=URL.createObjectURL(file);
   try{
     img.src=url;
     await img.decode().catch(()=>{throw Error('Cannot open this photo. Try a JPG or PNG screenshot.')});
     const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
     const w=img.naturalWidth,h=img.naturalHeight;
     if(!w||!h)throw Error('Invalid photo.');
     for(const limit of (qr?[1440,1200,1000,840]:[1440,1200,1040,860,640])){
       const scale=Math.min(1,limit/Math.max(w,h));
       canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
       ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
       ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,canvas.width,canvas.height);
       if(qr){const png=canvas.toDataURL('image/png');if(png.length<260000)return png}
       const jpg=canvas.toDataURL('image/jpeg',qr ? .94 : .78);
       if(jpg.length<(qr?280000:210000))return jpg;
     }
     throw Error(qr?'Crop the screenshot around the full QR and try again.':'Choose a smaller photo.');
   }finally{URL.revokeObjectURL(url)}
 }
 function photoField(id,title){
   return '<section id="'+id+'Box"><b>'+title+'</b><small>Public image · Choose a photo or screenshot. Never select a receipt.</small>'+
   '<input type="file" aria-label="'+title+'" accept="image/*" style="font-size:16px;padding:10px">'+
   '<small role="status"></small><img hidden alt="'+title+' preview" style="width:100%;max-height:300px;object-fit:contain;margin:8px 0">'+
   '<button type="button" hidden>Remove image</button><details><summary>Use an image link instead</summary><input aria-label="'+title+' URL" type="url" placeholder="https://" inputmode="url"></details></section>';
 }
 function attachPhoto(id,initial){
   const box=query('#'+id+'Box'),pick=box.querySelector('[type=file]'),link=box.querySelector('[type=url]'),preview=box.querySelector('img'),remove=box.querySelector('button'),msg=box.querySelector('[role=status]');
   let data=imageData(initial),loading=false,failed=false;
   if(!data&&safeUrl(initial))link.value=initial;
   const current=()=>data||link.value.trim();
   function draw(){
     const value=current();failed=false;
     preview.hidden=remove.hidden=!value;msg.textContent='';
     if(!value){preview.removeAttribute('src');return}
     if(!data&&!safeUrl(value)){failed=true;preview.hidden=true;msg.textContent='Use an HTTPS image link.';return}
     preview.referrerPolicy='no-referrer';
     preview.src=value;
     msg.textContent=id==='qr'?'Check the full code and recipient in your banking app before publishing.':'Check the preview before publishing.';
   }
   preview.onerror=()=>{if(current()){failed=true;msg.textContent='Image unavailable. Replace or remove it.'}};
   link.oninput=()=>{data='';pick.value='';draw()};
   remove.onclick=()=>{link.value=pick.value=data='';draw()};
   pick.onchange=async()=>{
     if(!pick.files.length)return;
     loading=pick.disabled=link.disabled=remove.disabled=true;msg.textContent='Preparing photo…';
     try{data=await compress(pick.files[0],id==='qr');link.value='';draw()}
     catch(e){failed=true;msg.textContent=e.message}
     finally{loading=pick.disabled=link.disabled=remove.disabled=false;pick.value=''}
   };
   draw();
   return ()=>{
     if(loading)throw Error('Wait for the photo preview.');
     if(failed||current()&&(!preview.complete||!preview.naturalWidth))throw Error('Check the '+id+' preview or remove the image.');
     return current();
   };
 }
 function publicRules(){
   const stages=String(c.stages||'').split('\n').filter(Boolean).map(line=>{
     const cells=line.split(' · ');
     return cells.length===3?'<tr>'+cells.map(t=>'<td style="padding:6px 0;border-bottom:1px solid #414248">'+esc(t)+'</td>').join('')+'</tr>':'<tr><td colspan="3">'+esc(line)+'</td></tr>';
   }).join('');
   return '<section id="eventRules"><h2>Event rules</h2>'+
     (stages?'<h3>Special stages</h3><table style="width:100%;border-collapse:collapse;text-align:left"><thead><tr><th>Stage</th><th>Gates</th><th>Time limit</th></tr></thead><tbody>'+stages+'</tbody></table>':'')+
     (c.rules?'<h3>Additional rules</h3><pre>'+esc(c.rules)+'</pre>':'')+
     '<div id="publishedRules"><small>Published summary · Open the rules link below if live rules are unavailable.</small><h3>'+esc(c.scoring)+'</h3><pre>'+esc(c.penalties)+'</pre></div>'+
     '<div id="liveRules"></div>'+rulesLink()+'</section>';
 }
 // Use the same event-specific rules document as Results, including live changes.
 function mountRules(){
   const host=query('#liveRules'),fallback=query('#publishedRules');
   if(!host||demo||!/^[A-Za-z0-9-]{1,80}$/.test(event)||!window.ResizeObserver)return;
   const frame=document.createElement('iframe');
   frame.title='Scoring, penalties and important rules';
   frame.style.cssText='width:100%;height:1px;display:block;border:0;position:absolute;visibility:hidden';
   let sizes,changes;
   stopRules=()=>{sizes?.disconnect();changes?.disconnect();frame.onload=null;frame.remove()};
   frame.onload=()=>{
     const doc=frame.contentDocument,main=doc?.querySelector('.shell'),status=doc?.getElementById('connectionStatus');
     if(!main||!status)return;
     const style=doc.createElement('style');
     style.textContent=':root{--bg:#181a1e;--panel:#22252a;--line:#414248;--yellow:#ff893d;--muted:#ccced1}body{min-height:0;background:var(--bg);overflow-wrap:anywhere}.shell{width:100%;padding:12px 0}.top,header,.actions,.footer{display:none}.card{margin:10px 0}table{width:100%;table-layout:fixed}';
     doc.head.append(style);
     const fit=()=>{
       const ready=!status.matches('.pending,.error');
       fallback.hidden=ready;
       frame.style.position=ready?'static':'absolute';
       frame.style.visibility=ready?'visible':'hidden';
       frame.style.height=ready?Math.ceil(main.getBoundingClientRect().height)+'px':'1px';
     };
     sizes=new ResizeObserver(fit);sizes.observe(main);
     changes=new MutationObserver(fit);changes.observe(status,{attributes:true,childList:true});fit();
   };
   frame.src='rules.html?event='+encodeURIComponent(event)+'&from=results';
   host.style.position='relative';host.append(frame);
 }
 function details(){
   return '<h1>'+esc(c.name)+'</h1><p>'+esc(c.date)+' · '+esc(c.venue)+'</p><section class="grid"><b>'+(c.size>1?'Team of '+c.size:'Solo driver')+'</b><b>'+fee()+'</b></section>'+publicRules();
 }
 async function home(){
   key='';
   if(!info&&!demo){
     const ad=cachedPoster()?.ad;
     const preview=ad&&!params.has('paymentQR')&&!params.has('checkin');
     screen((preview?'<h1>'+esc(ad.name)+'</h1>':'')+'<p role="status">Checking registration availability…</p>');
     if(preview&&imageData(ad.banner)){
       const img=document.createElement('img');img.className='hero';img.alt='Event banner';
       img.style.aspectRatio='auto';img.decoding='async';img.src=ad.banner;query('article').prepend(img);
     }
   }
   info=await loadView();c=info.c;
   if(params.has('paymentQR')&&imageData(c.qrPhoto)){
     screen('<h2>'+esc(c.name)+'</h2><p>'+fee()+'</p><img style="width:100%" alt="Payment QR" src="'+imageData(c.qrPhoto)+'"><small>Check the recipient before paying. Return to the registration tab to attach your receipt.</small>');return;
   }
   screen('<img alt="Event banner" class="hero" decoding="async" style="aspect-ratio:auto;object-fit:contain"><p class="flag">'+(info.open?'Registration open':'Registration closed')+'</p>'+details()+
   (c.max?'<progress value="'+info.used+'" max="'+c.max+'"></progress><small>'+info.used+' / '+c.max+' places taken or held</small>':'')+
   (c.deadline?'<small>Closes '+new Date(c.deadline).toLocaleString()+'</small>':'')+
   (info.open&&(!c.max||info.used<c.max)?button('begin','Register '+(c.size>1?'team':'driver'),true):'')+
   (c.show?'<details><summary>Confirmed entries ('+info.roster.length+')</summary>'+info.roster.map(r=>'<p>#'+esc(r.num)+' · '+esc(r.name)+'</p>').join('')+'</details>':'')+
   (params.has('checkin')?passFields('Event check-in'):''));
   query('img.hero').src=imageData(c.banner)||(/^https:\/\//.test(c.banner)?c.banner:'v30/crawler.jpg');
   if(params.has('checkin'))query('#passLookup').scrollIntoView();
   else if(!control&&!demo)query('header button').outerHTML=button('lookup','Entry pass');
   else query('article').insertAdjacentHTML('beforeend',button('lookup','Entry pass'));
   if(!params.has('checkin')){
     if(!window.IntersectionObserver)mountRules();
     else{
       const observer=new IntersectionObserver(entries=>{
         if(!entries.some(entry=>entry.isIntersecting&&entry.target.isConnected))return;
         observer.disconnect();mountRules();
       },{rootMargin:'350px'});
       stopRules=()=>observer.disconnect();
       observer.observe(query('#eventRules'));
     }
   }
 }
 function passFields(title){
   return '<section id="passLookup"><h2>'+title+'</h2>'+field('code','Private pass code',saved(),'autocomplete="off"')+button('track','Open my entry',true)+'</section>';
 }
 function form(){
   const methods=c.pay==='Both'?[['QR','Pay by QR'],['Cash','Cash at event']]:[[c.pay,c.pay]];
   screen('<h1>'+(c.size>1?'Team':'Driver')+' registration</h1><small>'+esc(c.name)+' · '+fee()+'</small>'+
   (pass.until?'<p class="warn">Reserved until '+new Date(pass.until).toLocaleString()+'</p>':'')+
   '<form>'+field('name',c.size>1?'Team name':'Driver name',pass.name,'required maxlength="80"')+
   (c.size>1?Array.from({length:c.size},(_,i)=>field('member',i?'Driver '+(i+1):'Captain (driver 1)',pass.members?.[i],'required maxlength="80"')).join(''):'')+
   field('phone','WhatsApp number',pass.phone,'type="tel" required maxlength="20"')+select('method','Payment method',methods,pass.method)+
   '<p style="white-space:pre-line">'+esc(c.instructions)+'</p><div id="proof">'+(safeUrl(c.qr)?'<a href="'+safeUrl(c.qr)+'" target="_blank" rel="noreferrer"><img class="payment" alt="Open payment QR" src="'+(imageData(c.qrPhoto)||safeUrl(c.qr))+'"></a>':'')+
   field('file',pass.hasReceipt&&pass.status==='pending'?'Replace receipt (optional)':'Attach receipt • JPG, PNG or PDF up to 3 MB','','type="file" accept="image/jpeg,image/png,application/pdf"')+'</div>'+
   '<p class="warn" id="due"></p><small>Names may appear in race results and the lucky draw. Contact details and receipts are for the organiser.</small>'+
   rulesLink()+box('accept','I agree to the event rules',false)+button('send','Submit registration',true)+'</form>');
   const method=query('select');
   method.onchange=()=>{query('#proof').hidden=method.value!=='QR';query('#due').textContent=method.value==='Cash'?money(c.fee)+' due at event':fee()};
   method.onchange();query('form').onsubmit=e=>e.preventDefault();
 }
 function showPass(){
   if(pass.status==='held')return form();
   screen('<h1>Entry pass</h1><small>'+esc(c.name)+'</small><h2>'+esc(pass.name)+'</h2><div class="num">'+(pass.num?'#'+esc(pass.num):'')+'</div><div class="flag">'+status(pass)+'</div><p class="warn">'+payment(pass)+'</p><section>'+pass.members.map(esc).join(' · ')+'</section>'+
   '<small>Private code · Save this to reopen your entry. Do not share it.</small><p>'+esc(savePass())+'</p>'+button('copy','Copy private code')+
   (['pending','revise'].includes(pass.status)?button('edit','Edit registration'):'')+
   (pass.arrived?'<p class="flag">Checked in</p>':c.gate&&pass.status==='approved'?button('arrive','Confirm attendance',true):'<p>Check-in unavailable</p>')+button('refresh','Refresh status')+button('print','Print / Save PDF'));
 }
 async function track(code){
   const [id,t]=code.trim().split('-');token=t;
   pass=await api('track',{id,token});
   if(!info||Date.now()-viewTime>30000||['revise','held','pending'].includes(pass.status)&&pass.version!==info.version){
     info=await loadView();c=info.c;
   }
   showPass();
 }
 async function send(){
   const f=query('form');if(!f.reportValidity())return;
   const d=new FormData(f),file=d.get('file');let raw='';
   if(d.get('method')==='QR'&&file.size){
     if(file.size>3145728)throw Error('Maximum receipt size is 3 MB');
     raw=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(Error('Cannot read receipt'));r.readAsDataURL(file)});
   }
   pass=await api('submit',{id:pass.id,token,name:d.get('name'),phone:d.get('phone'),version:info.version,members:d.getAll('member'),method:d.get('method'),file:raw,accepted:d.has('accept')});
   showPass();
 }
 function settings(){
   const x=c||{},dt=t=>t?new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
   const eventInfo=control.snapshot();
   screen('<h1>Publish event</h1><small>'+esc(event)+' · Public event details</small><form>'+
   field('venue','Venue & time',x.venue)+photoField('banner','Event banner (optional)')+
   '<section><h2>Event rules</h2><small>From New Event · Same rules page as Results</small>'+ruleSummary(eventInfo)+'</section>'+
   '<label>Additional rules (optional)<textarea name="rules" rows="2">'+esc(x.rules)+'</textarea></label>'+
   select('pay','Payment',[['Free','Free'],['Cash','Cash only'],['QR','QR only'],['Both','QR and cash']],x.pay)+
   field('fee','Fee in RM per '+(control.snapshot().size>1?'team':'driver'),x.fee||0,'type="number" min="0" step=".01"')+
   photoField('qr','Payment QR')+
   '<label>Payment instructions<textarea name="instructions" rows="6">'+esc(x.instructions)+'</textarea></label><button type="button" id="redraft">Use suggested instructions</button>'+
   field('max','Capacity (0 for unlimited)',x.max??0,'type="number" required min="0"')+
   field('minutes','Reservation minutes',x.minutes??30,'type="number" min="1" max="1440" required')+
   field('deadline','Close registration (local time)',dt(x.deadline),'type="datetime-local"')+
   field('cashUntil','Unapproved cash expiry (optional)',dt(x.cashUntil),'type="datetime-local"')+
   box('open','Open registration',x.open??true)+box('show','Show confirmed entries',x.show??true)+
   button('publish','Publish & lock registration settings',true)+button('desk','Refresh dashboard')+'</form>');
   const getBanner=attachPhoto('banner',x.banner),getQR=attachPhoto('qr',x.qrPhoto||x.qr);
   const f=query('form'),pay=f.elements.pay,amount=f.elements.fee,note=f.elements.instructions;
   const hasQR=()=>['QR','Both'].includes(pay.value);
   function draft(){
     const unit=eventInfo.size>1?'team':'driver';
     const feeText=Number(amount.value)>0?money(amount.value):'the registration fee';
     const cash='Pay '+feeText+' per '+unit+' in cash at check-in. Show your entry pass to the organiser.';
     const qr='Scan the QR or save it to Photos and select it in your banking app. Check the recipient and pay '+feeText+' per '+unit+'. Use your '+unit+' name as the reference. Attach your receipt below. Your entry is confirmed after the organiser verifies payment.';
     return {Free:'Entry is free. Submit your details and keep your private pass code to check approval.',Cash:cash,QR:qr,Both:'QR · '+qr+'\n\nCash · '+cash}[pay.value];
   }
   let custom=!!x.instructions&&!x.autoInstructions;
   function refresh(){
     query('#qrBox').hidden=!hasQR();
     query('#qrBox [type=url]').disabled=!hasQR();
     amount.closest('label').hidden=amount.disabled=pay.value==='Free';
     amount.required=!amount.disabled;amount.min='0.01';
     if(!custom)note.value=draft();
   }
   note.oninput=()=>{custom=true};
   query('#redraft').onclick=()=>{custom=false;refresh()};
   amount.oninput=pay.onchange=refresh;refresh();
   prepareSettings=values=>{
     values.banner=getBanner();values.autoInstructions=!custom;
     if(!custom)values.instructions=draft();
     if(pay.value==='Free')values.fee=0;
     const code=hasQR()?getQR():'';
     if(hasQR()&&!code)throw Error('Choose your payment QR image first.');
     values.qrPhoto=imageData(code);
     values.qr=values.qrPhoto?qrPage:code;
   };
   f.onsubmit=e=>e.preventDefault();
 }
 function drawQR(url){
   const qr=new RaceQR(0,0);qr.addData(url);qr.make();
   const canvas=query('canvas'),n=qr.getModuleCount(),ctx=canvas.getContext('2d');
   canvas.width=canvas.height=(n+8)*8;ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='black';
   for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*8,(y+4)*8,8,8);
   query('#download').href=canvas.toDataURL();
 }
 function walkInForm(){
   control.snapshot();
   if(!control.canRemove())throw Error('Walk-ins close before group setup or race activity.');
   if(c.max&&rows.length+control.snapshot().manual.length>=c.max)throw Error('All places taken or held. Check the roster before collecting payment.');
   const methods=(c.pay==='Both'?['Cash','QR']:[c.pay]).map(m=>[m,m==='QR'?'QR transfer':m]);
   screen('<h1>Register walk-in</h1><p>'+esc(c.name)+' · '+fee()+'</p><form>'+
     field('name',c.size>1?'Team name':'Driver name','','required maxlength="80"')+
     field('phone','WhatsApp number','','type="tel" required maxlength="20"')+
     (c.size>1?Array.from({length:c.size},(_,i)=>field('member','Member '+(i+1),'','required maxlength="80"')).join(''):'')+
     select('method','Payment method',methods,methods[0][0])+
     (c.pay==='Free'?'':box('received','I verified receipt of '+money(c.fee),false))+
     box('present','Present at the venue · Check in now',false)+
     '<small>Check the roster first. For an existing entry, use its payment and check-in controls.</small>'+
     button('walkSave','Register & check in',true)+button('desk','Back to dashboard')+'</form>');
   query('form').onsubmit=e=>e.preventDefault();
   query('[name=method]').onchange=()=>{const received=query('[name=received]');if(received)received.checked=false};
 }
 async function syncWalkIn(item){
   let num;
   try{num=await control.approve(item,c)}
   catch(err){
     if(err.beforeWrite)await api('walkCancel',{id:item.id});
     throw Error(err.message+' Refresh the dashboard before retrying. Do not collect payment again.');
   }
   try{await api('walkFinish',{id:item.id,num})}
   catch(err){throw Error('Refresh the dashboard and retry walk-in sync if shown. Do not register or charge again.')}
   await desk('Checked in · #'+num+' · '+item.name);
 }
 async function desk(message=''){
   const indicator=query('[data-do="desk"]')||query('[data-do="unlock"]');
   const label=indicator?.textContent;
   if(indicator){indicator.disabled=true;indicator.textContent='Loading registrations…'}
   let response;
   try{response=await api('desk',{part:'list'})}
   finally{if(indicator){indicator.disabled=false;indicator.textContent=label}}
   ({c,rows}=response);
   if(!demo)control.rememberKey(key);
   const capable=Array.isArray(response.noShows)&&!!control?.removeAbsent;
   const unlocked=capable&&control.canRemove();
   const history=response.noShows||[];
   const noShowInfo=history.length?'<details><summary>No-show history ('+history.length+')</summary>'+history.map(h=>'<p>'+esc(h.id)+' · #'+esc(h.num)+' · '+esc(h.name)+'<br><small>Unpaid cash · '+esc(new Date(h.at).toLocaleString())+'</small></p>').join('')+'</details>':'';
   function noShowButton(r){
     if(!capable||r.arrived||r.paid||r.method!=='Cash')return '';
     if(r.status==='removing')return button('retryAbsent:'+r.id,'Retry no-show sync');
     if(r.status!=='approved')return '';
     return unlocked?'<button type="button" style="color:#ffada7;border-color:#a64540" data-do="absent:'+esc(r.id)+'">Mark as No Show</button>':'<small>No-show removal locked after group setup or race activity.</small>';
   }
   const holds=rows.filter(r=>r.status==='held');
   const holdList=holds.length?'<details><summary>Unsubmitted reservations ('+holds.length+')</summary><small>These places are held while drivers complete the form. No review needed.</small>'+
     holds.map(r=>'<p>'+esc(r.id)+' · Expires '+esc(new Date(r.until).toLocaleString())+'</p>').join('')+'</details>':'';
   const pendingCount=rows.filter(r=>r.status==='pending').length;
   control?.reviewCount?.(pendingCount);
   const confirmed=rows.filter(r=>r.status==='approved');
   let walk='';
   if(!demo&&response.walkInEnabled&&control.canRemove()){
     const total=rows.length+Number(response.manualAtPublish||0);
     walk=total>=1000||(c.max&&total>=c.max)?'<p class="warn">All places are taken or held. Refresh before collecting payment.</p>':button('walk','+ Register walk-in',true);
   }
   screen('<h1>Registration centre</h1><p>'+esc(c.name)+'</p>'+(message?'<p role="status" class="flag">'+esc(message)+'</p>':'')+'<div class="grid"><b>'+confirmed.length+' approved</b><b style="'+(pendingCount?'background:#a62332;color:white;padding:8px;border-radius:8px':'')+'">'+pendingCount+' pending review</b><b>'+confirmed.filter(r=>r.arrived).length+' present</b><b>'+money(confirmed.filter(r=>r.paid).length*c.fee)+' received</b></div><small>Online + walk-ins · '+money(confirmed.filter(r=>r.method==='Cash'&&!r.paid).length*c.fee)+' cash due</small>'+
   walk+button('desk','Refresh')+'<details><summary>Registration controls & sharing</summary><small>Published settings locked · '+esc(c.size>1?'Team of '+c.size:'Solo driver')+' · '+fee()+'</small>'+button('open',c.open?'Pause registration':'Open registration')+button('gate',c.gate?'Close check-in':'Open check-in')+
   (demo?'':button('share','Share registration')+button('check','Share check-in'))+'<div id="share"></div></details>'+
   noShowInfo+holdList+rows.filter(r=>r.status!=='held').map(r=>'<section><small>'+esc(r.id)+(r.walkIn&&r.status==='approved'?' · Walk-in':'')+' · '+status(r)+'</small><h2>'+esc(r.name||'Temporary hold')+'</h2>'+
   (r.name?'<p>'+esc(r.phone)+' · '+esc(r.members.join(' / '))+'</p><p class="warn">'+payment(r)+'</p>':'')+
   (r.receipt&&safeUrl(r.receipt)?'<a href="'+safeUrl(r.receipt)+'" target="_blank" rel="noreferrer">Review receipt in Drive ↗</a>':'')+
   (r.status==='pending'?button('approve:'+r.id,r.method==='QR'?'Verify payment & approve':'Approve entry',true)+button('revise:'+r.id,'Request correction')+button('decline:'+r.id,'Decline and release slot'):'')+
   (r.status==='walkSync'?button('retryWalk:'+r.id,'Retry walk-in sync',true):'')+
   (r.status==='syncing'?button('resume:'+r.id,'Retry roster sync',true):'')+
   (r.status==='approved'&&r.method==='Cash'&&!r.paid?button('paid:'+r.id,'Record cash received'):'')+
   noShowButton(r)+(r.arrived?'<span class="flag">Checked in</span>':c.gate&&r.status==='approved'?button('checkin:'+r.id,'Manual check-in'):'')+'</section>').join(''));
 }
 root.onclick=e=>{
   const b=e.target.closest('[data-do]');if(!b)return;
   run(async()=>{
     const [action,id]=b.dataset.do.split(':'),r=rows.find(x=>x.id===id);
     switch(action){
       case 'home':return home();
       case 'lookup':return screen(passFields('Entry pass'));
       case 'demoDesk':key='demo';return desk();
       case 'begin':{
         if(saved()&&!confirm('Starting another entry replaces the saved pass on this device. Save your old private code first. Continue?'))return;
         token=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
         pass=await api('reserve',{token,version:info.version});savePass();return form();
       }
       case 'edit':return form();
       case 'send':return send();
       case 'track':return track(query('[name=code]').value);
       case 'refresh':return track(savePass());
       case 'copy':await navigator.clipboard.writeText(savePass());b.textContent='Copied';return;
       case 'print':return window.print();
       case 'arrive':pass=await api('checkin',{id:pass.id,token});return showPass();
       case 'close':if(demo)return home();return root.parentElement.close();
       case 'reenter':key='';control.rememberKey('');return login();
       case 'retryDesk':return openDashboard();
       case 'unlock':
         key=query('[name=key]').value;
         if(!key)throw Error('Enter the private organiser key.');
         return openDashboard();
       case 'setup':
         if(c)throw Error('Published settings are locked.');
         return settings();
       case 'publish':{
         const f=query('form');if(!f.reportValidity())return;
         if(c)throw Error('Published settings are locked.');
         if(!confirm('Publish this event? Registration settings will be locked for this Event ID.'))return;
         const x=Object.fromEntries(new FormData(f));prepareSettings(x);
         for(const n of ['fee','max','minutes'])x[n]=Number(x[n]);
         for(const n of ['deadline','cashUntil'])x[n]=x[n]?Date.parse(x[n]):0;
         await api('publish',{first:true,config:{...x,...control.snapshot(),show:!!x.show,open:!!x.open,gate:c?.gate||false}});
         try{sessionStorage.removeItem(posterKey)}catch{}
         return desk();
       }
       case 'desk':return desk();
       case 'gate':case 'open':await api('toggle',{field:action,value:!c[action]});return desk();
       case 'share':case 'check':{
         const url=share(action==='check');
         query('#share').innerHTML='<a target="_blank" rel="noopener" href="'+esc(url)+'">'+esc(url)+'</a><canvas></canvas><a id="download" download="BS-ARA-'+action+'.png">Save QR</a><a class="btn" href="https://wa.me/?text='+encodeURIComponent(c.name+' · '+(action==='check'?'Check-in':'Registration')+' '+url)+'" target="_blank" rel="noreferrer">Share to WhatsApp</a>';
         drawQR(url);return;
       }
       case 'walk':return walkInForm();
       case 'retryWalk':
         if(!r?.walkIn||r.status!=='walkSync')throw Error('Refresh the dashboard.');
         return syncWalkIn(r);
       case 'walkSave':{
         const f=query('form');if(!f.reportValidity())return;
         const d=new FormData(f),name=d.get('name').trim(),method=d.get('method');
         if(!d.has('present')||(method!=='Free'&&!d.has('received')))throw Error('Verify attendance and payment before registering.');
         const snap=control.snapshot();
         if(!control.canRemove())throw Error('Walk-ins are closed after group setup or race activity.');
         if(!confirm('Check in '+name+' · '+method+' · '+fee()+'?'))return;
         const item=await api('walkStart',{name,phone:d.get('phone'),members:d.getAll('member'),method,
           present:true,received:d.has('received'),manualCount:snap.manual.length});
         b.disabled=true;
         return syncWalkIn(item);
       }
       case 'absent':case 'retryAbsent':{
         if(!r||r.method!=='Cash'||r.paid||r.arrived)throw Error('Refresh and verify this entry.');
         control.snapshot();
         if(action==='absent'&&!control.canRemove())throw Error('Group setup or race activity has locked the roster.');
         if(!confirm((action==='absent'?'Mark as No Show':'Retry no-show sync')+' — #'+r.num+' '+r.name+'? This removes the race entry, releases the place and clears the unpaid balance.'))return;
         const args={id,num:r.num,rev:r.rev};
         const item=action==='absent'?await api('absentStart',args):r;
         args.removal=item.removal;
         try{
           await control.removeAbsent(item);
         }catch(err){
           if(err.beforeWrite)await api('absentCancel',args);
           throw Error(err.message+' Refresh the dashboard and check the entry.');
         }
         try{await api('absentFinish',args)}
         catch(err){throw Error('Refresh the dashboard. If removal is still pending, tap Retry no-show sync.')}
         return desk();
       }
       case 'approve':case 'resume':{
         if(!confirm('Approve '+r.name+'? '+(r.method==='QR'?'Confirm you verified the receipt and payment.':'')))return;
         control.snapshot();
         const locked=action==='resume'?r:await api('lock',{id,rev:r.rev});
         let num;
         try{num=await control.approve(locked,c)}
         catch(err){
           if(err.beforeWrite)await api('unlock',{id});
           throw Error(err.message+' Refresh dashboard before retrying.');
         }
         await api('finish',{id,num});return desk();
       }
       case 'decline':case 'paid':case 'revise':case 'checkin':
         if(!confirm(b.textContent+' for '+r.name+'?'))return;
         await api(action,{id,rev:r.rev});return desk();
     }
   });
 };
 function login(){
   screen('<h1>Registration centre</h1><p>'+esc(event)+'</p><small>Unlock once for this Main Control session.</small>'+field('key','Private organiser key','','type="password" autocomplete="off"')+button('unlock','Continue',true));
 }
 async function openDashboard(){
   try{await desk()}
   catch(err){
     if(err.message==='Event not published'&&!c){
       screen('<h1>First publication</h1><p>'+esc(event)+'</p><small>Check the Event ID and organiser key before setup. Publishing locks these settings.</small>'+button('setup','Set up registration',true)+button('reenter','Re-enter key'));
       return;
     }
     if(!query('[name=key]'))screen('<h1>Registration centre</h1>'+button('retryDesk','Retry dashboard',true)+button('reenter','Re-enter key'));
     throw err;
   }
 }
 if(control&&!demo){
   key=control.readKey();
   if(key){screen('<h1>Registration centre</h1><p>Loading registrations…</p>');run(openDashboard)}
   else login();
 }
 else run(home);
}
window.BSARARegistration=start;
if(document.getElementById('race'))start(document.getElementById('race'),demo?'DEMO':params.get('event'),window.demoControl);
})();
