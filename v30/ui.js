(()=>{
'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,k=>'&#'+k.charCodeAt(0)+';');
const capitalName=value=>String(value??'').toUpperCase();
function uppercaseInput(el){
 const raw=el.value,value=capitalName(raw);
 if(value===raw)return;
 const start=el.selectionStart,end=el.selectionEnd;
 el.value=value;
 if(start!==null)el.setSelectionRange(capitalName(raw.slice(0,start)).length,capitalName(raw.slice(0,end)).length);
}
const demo=typeof window.demoAPI==='function', params=new URLSearchParams(location.search);
const safeUrl=u=>/^https:\/\//.test(u)?esc(u):'';
const button=(a,t,primary=false)=>'<button type="button" data-do="'+a+'" class="'+(primary?'go':'')+'">'+esc(t)+'</button>';
const field=(n,t,v='',attrs='required')=>'<label>'+esc(t)+(attrs.includes('maxlength="80"')?' · max 80 characters':'')+'<input name="'+n+'" value="'+esc(v)+'" '+attrs+'></label>';
const select=(n,t,options,v)=>'<label>'+t+'<select name="'+n+'">'+options.map(([k,l])=>'<option value="'+k+'" '+(v===k?'selected':'')+'>'+l+'</option>').join('')+'</select></label>';
const box=(n,t,v)=>'<label><input type="checkbox" name="'+n+'" '+(v?'checked':'')+'>'+t+'</label>';
const summaries31=new WeakMap();
function start(root,event,control){
 const scope=control?.summaryScope;
 let posterFetch,returnedDesk;
 function preview31(){
   const prev=scope&&summaries31.get(scope);
   if(!prev||prev.event!==event||Date.now()-prev.at>300000)return '';
   return '<small>Last loaded '+esc(new Date(prev.at).toLocaleTimeString())+' · Checking for updates…</small><div class="stats">'+metric('Pending review',prev.pending)+metric('Approved',prev.approved)+'</div>';
 }
 let key='',c,info,pass,token,rows=[],busy=false;
 const storage=(demo?'demo-':'')+'bsara-pass-'+event;let memory='';
 let viewTime=0,lastList,reading,writing=false;
 const posterKey='bsara-public-header-1:'+event;
 function cachedPoster(){
   if(demo)return;
   try{const item=JSON.parse(localStorage.getItem(posterKey));if(item?.until>Date.now())return item}catch{}
 }
 function cache31(result){
   const {name,date,venue,banner}=result.c;
   if(!demo)try{localStorage.setItem(posterKey,JSON.stringify({until:Date.now()+300000,version:result.version,posterRevision:result.c.posterRevision||0,ad:{name,date,venue,banner}}))}catch{}
 }
 async function media31(part,controller){
   const timer=setTimeout(()=>controller.abort(),20000);
   try{
     const r=await fetch(window.BSARA_ENDPOINT,{method:'POST',body:JSON.stringify({action:'view',event,part}),credentials:'omit',signal:controller.signal});
     if(!r.ok)throw Error();
     const out=await r.json();
     if(!out.result)throw Error();
     return out.result;
   }finally{clearTimeout(timer)}
 }
 async function drawPoster31(img,data){
   const use=url=>{img.src=imageData(url)||(/^https:\/\//.test(url)?url:'v30/crawler.jpg');img.hidden=false};
   if(data.c.banner||!data.media31?.poster)return use(data.c.banner);
   img.hidden=true;
   const ctrl=posterFetch=new AbortController();
   try{
     const a=await media31('poster',ctrl);
     if(!img.isConnected||a.version!==data.version||(a.posterRevision||0)!==(data.c.posterRevision||0))return;
     data.c.banner=a.c.banner;cache31(data);use(a.c.banner);
   }catch{if(img.isConnected&&!ctrl.signal.aborted)use('')}
 }
 async function loadView(){
   const cache=cachedPoster();
   const result=await api('view',demo||params.has('paymentQR')?{}:{part:'summary31',includePoster:!cache?.ad?.banner});
   if(result.media31?.poster&&cache?.version===result.version&&(cache.posterRevision||0)===(result.c.posterRevision||0))result.c.banner=cache.ad.banner;
   if(result.c.banner||!result.media31?.poster)cache31(result);
   viewTime=Date.now();
   return result;
 }
 const base=new URL('register.html',location.href);base.searchParams.set('event',event);
 const share=gate=>base.href+'&v=312'+(gate?'&checkin=1':'');
 const query=q=>root.querySelector(q);
 const money=x=>'RM'+Number(x).toFixed(2);
 const fee=()=>c.pay==='Free'?'Free':money(c.fee)+' per '+(c.size>1?'team':'driver');
 const status=r=>r.status==='walkSync'?'Walk-in · Sync incomplete':r.status==='removing'?'No-show sync in progress':r.status==='held'?'Form started · Not submitted':r.status==='approved'?'Approved · #'+r.num:r.status==='revise'?'Corrections requested':r.status==='syncing'?'Approval in progress':'Awaiting review';
 const payment=r=>r.needsQRReview?'QR marked paid · Bank verification needed':r.status==='walkSync'?'Payment recorded on completion · Do not collect twice':r.method==='Free'?'Free entry':r.paid?'Paid · '+money(c.fee):r.method==='Cash'?'Cash due · '+money(c.fee):'Receipt under review';
 let stopRules,clock,deskQuery='',deskFilter='all',deskPoll,organiserAlertPending=false;
 const dateTime=t=>new Date(t).toLocaleString('en-MY',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});
 const unit=()=>c.size>1?'team':'driver';
 const title=()=>c.size>1?'Team of '+c.size:'Solo driver';
 const metric=(a,b)=>'<div><small>'+esc(a)+'</small><b>'+esc(b)+'</b></div>';
 function screen(html){
   posterFetch?.abort();clearInterval(clock);clearInterval(deskPoll);deskPoll=null;if(stopRules){stopRules();stopRules=null;}
   root.innerHTML='<header class="regTop"><div class="regBrand"><img src="v30/reg-badge.webp" width="38" height="38" alt=""><b>BS-ARA<small>RC CRAWLER · REGISTRATION</small></b></div>'+button(control?'close':demo?'demoDesk':'home',control?'Close':demo?'Demo organiser':'Event')+'</header><article>'+(demo?'<small>LOCAL DEMO · Sample data only</small>':'')+html+'<p role="alert"></p></article>';
   for(const input of root.querySelectorAll('input[name="name"],input[name="member"]')){
     input.setAttribute('autocapitalize','characters');
     input.spellcheck=false;
     uppercaseInput(input);
     input.addEventListener('input',e=>{if(!e.isComposing)uppercaseInput(input)});
     input.addEventListener('compositionend',()=>uppercaseInput(input));
   }
   root.parentElement.scrollTop=0;if(!control)window.scrollTo(0,0);
 }
 async function api(action,args={},quiet=false){
   if(control&&!demo&&!['handover','handoverExport'].includes(action))control.assertAccess();
   const p={event,action,...args};if(key){p.key=key;p.returnDesk=true}
   if(demo)return window.demoAPI(p);
   if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(window.BSARA_ENDPOINT))throw Error('Online registration is not connected. Configure v30/config.js first.');
   const read=['view','desk','track'].includes(action);
   if(!read){if(scope)summaries31.delete(scope);lastList=null;writing=true}
   const abort=new AbortController();
   if(read&&!writing){reading=abort;root.dataset.reading='1'}
   const timeout=setTimeout(()=>abort.abort(),read?20000:60000);
   const status=query('[role=alert]');if(status&&!quiet)status.textContent='Working…';
   let out;
   try{
     const res=await fetch(window.BSARA_ENDPOINT,{method:'POST',body:JSON.stringify(p),credentials:'omit',signal:abort.signal});
     if(!res.ok)throw Error();
     out=await res.json();
   }catch(err){
     if(!read)throw Error('Save not confirmed. Check the entry or dashboard before trying again. Do not pay twice.');
     const issue=abort.signal.aborted?'No response after 20 seconds.':'Could not reach registration.';
     throw Error((writing?'Check whether the change was saved before repeating it. ':'')+issue+' Check your connection and retry.');
   }finally{
     clearTimeout(timeout);
     reading=null;delete root.dataset.reading;
   }
   if(control&&!demo){
     if(!['handover','handoverExport'].includes(action))control.assertAccess();
     if(!root.isConnected||root.parentElement?.open===false)throw Error('Registration centre closed.');
     if(['Check organiser key','Organiser only','Organiser key required'].includes(out.error)){
       if(scope)summaries31.delete(scope);control.rememberKey('');key='';login();
     }
   }
   if(out.error)throw Error(out.error);returnedDesk=out.desk;return out.result;
 }
 async function run(fn){
   if(busy)return;busy=true;root.setAttribute('aria-busy','true');
   returnedDesk=null;writing=false;const msg=query('[role=alert]');if(msg)msg.textContent='Working…';
   try{await fn();const notice=query('[role=alert]');if(notice?.textContent==='Working…')notice.textContent=''}
   catch(e){
     if(control&&!demo&&(!root.isConnected||root.parentElement?.open===false))return;
     if(!query('[role=alert]'))screen('');
     const error=query('[role=alert]');error.textContent=e.message;
     if(!control&&query('article > [role=status]'))query('article > [role=status]').innerHTML=button('home','Retry');
     error.scrollIntoView({block:'nearest'});
   }
   finally{busy=false;writing=false;root.removeAttribute('aria-busy')}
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
     for(const limit of (qr?[1440,1200,1000,840]:[1440,1200,1040,860,720,640,512,400,320])){
       const scale=Math.min(1,limit/Math.max(w,h));
       canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
       ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
       ctx.imageSmoothingQuality='high';ctx.drawImage(img,0,0,canvas.width,canvas.height);
       if(qr){const png=canvas.toDataURL('image/png');if(png.length<260000)return png}
       // Keep QR quality unchanged. Check the encoded size, including the data URI.
       for(const quality of (qr?[.94]:limit>=1040?[.82,.75]:[.82,.73,.64,.54,.44])){
         const jpg=canvas.toDataURL('image/jpeg',quality);
         if(jpg.startsWith('data:image/jpeg;base64,')&&jpg.length<(qr?280000:210000))return jpg;
       }
     }
     throw Error(qr?'Crop the screenshot around the full QR and try again.':'Could not prepare the banner. Try a JPG or PNG screenshot.');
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
     catch(e){failed=!current();msg.textContent=e.message+(current()?' Previous image kept.':'');remove.hidden=false}
     finally{loading=pick.disabled=link.disabled=remove.disabled=false;pick.value=''}
   };
   draw();
   return ()=>{
     if(loading)throw Error('Wait for the photo preview.');
     if(failed||current()&&(!preview.complete||!preview.naturalWidth))throw Error('Check the '+id+' preview or remove the image.');
     return current();
   };
 }
 function pdfLink(doc){
   if(!doc)return '';
   const url=new URL(base.href);url.searchParams.set('document','pdf');
   return '<p style="overflow-wrap:anywhere"><a target="_blank" rel="noopener noreferrer" href="'+esc(url.href)+'">View event PDF ↗</a><br><small>'+esc(doc.name)+' · '+Math.ceil(doc.size/1024)+' KB</small></p>';
 }
 function pdfField(doc){
   if(demo)return '';
   return '<section class="cardBox"><h2>Event PDF</h2>'+pdfLink(doc)+
     '<label>'+(doc?'Replace PDF':'Upload PDF (optional)')+'<input id="eventPdf" type="file" accept=".pdf,application/pdf" style="padding:10px;font-size:16px"></label>'+
     '<small>One PDF up to 2 MB. Public on registration. Never attach payment receipts or private information.</small>'+
     (doc?'<label><input type="checkbox" id="removePdf"> Remove current PDF on save</label>':'')+'</section>';
 }
 async function selectedPdf(){
   const file=query('#eventPdf')?.files[0];
   if(query('#removePdf')?.checked){
     if(file)throw Error('Choose either Replace PDF or Remove current PDF.');
     return null;
   }
   if(!file)return undefined;
   if(!/\.pdf$/i.test(file.name)||file.size>2097152||file.size<5)throw Error('Choose a PDF up to 2 MB.');
   const raw=await new Promise((ok,no)=>{
     const reader=new FileReader();
     reader.onload=()=>ok(reader.result);reader.onerror=reader.onabort=()=>no(Error('Cannot read PDF.'));
     reader.readAsDataURL(file);
   });
   const data=raw.slice(raw.indexOf(',')+1);
   if(!atob(data.slice(0,8)).startsWith('%PDF-'))throw Error('Choose a valid PDF.');
   return {name:file.name,data};
 }
 async function showDocument(){
   screen('<h1>Event PDF</h1><p role="status">Loading document…</p>');
   const doc=await api('view',{part:'eventPdf'});
   if(!doc?.data)throw Error('PDF unavailable. Refresh the registration page.');
   const bytes=Uint8Array.from(atob(doc.data),ch=>ch.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
   screen('<h2 style="overflow-wrap:anywhere">'+esc(doc.name)+'</h2>'+
     '<p><a id="openDocument">Open full PDF</a> · <a id="downloadDocument">Download</a></p>'+
     '<iframe title="Event PDF" id="eventPreview" style="width:100%;height:68vh;border:0;background:white"></iframe>');
   query('#openDocument').href=query('#downloadDocument').href=query('#eventPreview').src=url;
   query('#downloadDocument').download=doc.name;
   window.addEventListener('pagehide',e=>{if(!e.persisted)URL.revokeObjectURL(url)},{once:true});
 }
 function publicRules(){
   const stages=String(c.stages||'').split('\n').filter(Boolean).map(line=>{
     const cells=line.split(' · ');
     return cells.length===3?'<tr>'+cells.map(t=>'<td style="padding:6px 0;border-bottom:1px solid #414248">'+esc(t)+'</td>').join('')+'</tr>':'<tr><td colspan="3">'+esc(line)+'</td></tr>';
   }).join('');
   return '<section id="eventRules"><h2>Event rules</h2>'+pdfLink(c.eventPdf)+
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
     style.textContent=':root{--bg:#101a2a;--panel:#172438;--line:#314259;--yellow:#ff9963;--muted:#bfcede}body{min-height:0;background:var(--bg);overflow-wrap:anywhere}.shell{width:100%;padding:12px 0}.top,header,.actions,.footer{display:none}.card{margin:10px 0}table{width:100%;table-layout:fixed}';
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
 function eventCard(){
   const full=!!(c.max&&info.used>=c.max)||info.used>=1000;
   const open=info.open&&!full;
   const capacity=c.max?Math.max(0,c.max-info.used):null;
   const action=button('begin','Register '+unit()+' →',true);
   return '<div class="eventCard"><span class="tag '+(open?'live':'')+'">'+(!info.open?'Registration closed':full?'Fully booked':'Registration open')+'</span>'+
    '<h1>'+esc(c.name)+'</h1><p class="place">'+[c.date,c.venue].filter(Boolean).map(esc).join(' · ')+'</p>'+
    '<div class="stats">'+metric('Format',title())+metric('Entry fee',c.pay==='Free'?'Free':money(c.fee)+' / '+unit())+'</div>'+
    (capacity!==null?'<div class="space"><b>'+capacity+' of '+c.max+' available</b><small>'+info.used+' taken or held</small></div><progress aria-label="Places taken or held" max="'+c.max+'" value="'+info.used+'"></progress>':'')+
    (c.deadline?'<small>Registration deadline · '+esc(dateTime(c.deadline))+'</small>':'')+
    (!params.has('checkin')&&open?action:'')+
    (saved()&&!params.has('checkin')?button('resumePass','Open saved entry'):'')+'</div>';
 }
 async function home(){
   key='';
   if(!demo&&!/^[a-zA-Z0-9-]{1,80}$/.test(event||'')){screen('<h1>Event link needed</h1><p>Open the full registration link from the organiser.</p>');return}
   if(!demo&&params.get('document')==='pdf')return showDocument();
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
   screen((params.has('checkin')?passFields('Event check-in'):'')+
     '<img alt="Event banner" class="hero" decoding="async">'+eventCard()+
     (c.show?'<section class="confirmed"><h2>Registered Driver ('+info.roster.length+')</h2>'+(info.roster.length?info.roster.map(r=>'<p><b>#'+esc(r.num)+'</b> '+esc(capitalName(r.name))+'</p>').join(''):'<small>No registered drivers yet.</small>')+'</section>':'')+
     publicRules()+(info.open&&info.used<1000&&(!c.max||info.used<c.max)&&!params.has('checkin')?button('begin','Register '+unit()+' →',true):''));
   const banner=query('img.hero');banner.onerror=()=>banner.hidden=true;
   if(params.has('checkin'))banner.hidden=true;else drawPoster31(banner,info);
   if(params.has('checkin'))query('#passLookup').scrollIntoView();
   else if(!control&&!demo)query('header button').outerHTML=button('lookup','Entry pass');
   else query('article').insertAdjacentHTML('beforeend',button('lookup','Entry pass'));
   {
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
   const methods=(c.pay==='Both'?['QR','Cash']:[c.pay]).map(m=>[m,({QR:'QR transfer',Cash:'Cash at event',Free:'Free entry'})[m]]);
   const deferred=info.media31?.payment&&!c.qrPhoto;
   const team=c.size>1,qr=deferred?'':imageData(c.qrPhoto)||safeUrl(c.qr);
   const hold=pass.until&&['held','revise'].includes(pass.status);
   screen('<small class="eyebrow">'+esc(c.name)+'</small><h1>'+ (team?'Team':'Driver')+' registration</h1>'+
     '<div class="steps"><span>1 &nbsp; Details</span><span>2 &nbsp; Review &amp; submit</span></div>'+
     (hold?'<p class="hold" id="hold"></p>':'')+
     '<form id="entryForm"><div id="identity" class="cardBox">'+field('name',team?'Team name':'Driver name',pass.name,'required maxlength="80" autocomplete="'+(team?'organization':'name')+'"')+
     (team?Array.from({length:c.size},(_,i)=>field('member',i?'Driver '+(i+1):'Captain (driver 1)',pass.members?.[i],'required maxlength="80"')).join(''):'')+
     field('phone','WhatsApp number',pass.phone,'type="tel" autocomplete="tel" placeholder="+60 12 345 6789" required maxlength="20"')+
     '<small>Names may appear in results and the lucky draw. Only the organiser sees your phone number and receipt.</small></div>'+
     '<button type="button" class="go" id="nextStep">Continue to review →</button>'+
     '<div id="review" hidden><div class="cardBox"><small class="eyebrow">Your entry</small><div id="recap"></div><button id="editDetails" type="button">Edit details</button></div>'+
     '<div class="cardBox"><div class="space"><h2>Payment</h2><b>'+fee()+'</b></div>'+select('method','Payment method',methods,pass.method)+
     '<p id="instructions"></p><div id="proof">'+(qr?'<a href="'+(safeUrl(c.qr)||esc(qrPage))+'" target="_blank" rel="noreferrer"><img class="payment" alt="Open payment QR" src="'+qr+'"></a>':'')+
     field('file',pass.hasReceipt&&pass.status==='pending'?'Replace receipt (optional)':'Attach receipt · JPG, PNG or PDF up to 3 MB','','type="file" accept="image/jpeg,image/png,application/pdf"')+'</div><strong id="due"></strong></div>'+
     '<div class="cardBox">'+rulesLink()+box('accept','I agree to the event rules',false)+'</div>'+button('send','Submit registration',true)+'</div></form>');
   const f=query('#entryForm'),method=f.elements.method,receipt=f.elements.file;
   const submit=query('[data-do=send]'),next=query('#nextStep');
   const details=[...query('#identity').querySelectorAll('input')];
   f.elements.accept.required=true;
   if(deferred){
     const slot=document.createElement('div');query('#proof').prepend(slot);
     let loading=false;
     async function getQR(){
       if(loading||slot.querySelector('img'))return;
       slot.textContent='Loading payment QR…';loading=true;
       try{
         const data=await media31('payment31',new AbortController());
         if(!slot.isConnected)return;
         const src=imageData(data.qrPhoto);
         if(!src||data.revision!==info.media31.revision)throw Error();
         slot.innerHTML='<a target="_blank" rel="noreferrer" href="'+esc(qrPage)+'"><img class="payment" alt="Open payment QR" src="'+src+'"></a>';
       }catch{
         slot.innerHTML='<a target="_blank" rel="noreferrer" href="'+esc(qrPage)+'">Open current payment QR ↗</a>';
       }finally{loading=false}
     }
     method.addEventListener('change',()=>{if(method.value==='QR')getQR()});
     method.load31=getQR;
   }
   method.onchange=()=>{
     const qr=method.value==='QR';
     query('#proof').hidden=receipt.disabled=!qr;
     receipt.required=qr&&!(pass.hasReceipt&&pass.status==='pending');
     const note=String(c.instructions||'');
     query('#instructions').textContent=c.autoInstructions&&c.pay==='Both'?(note.split('\n\n').find(s=>s.startsWith(method.value+' · '))||note):note;
     query('#due').textContent=method.value==='Cash'?money(c.fee)+' due at check-in':qr?'Attach proof of payment for organiser review.':'No payment required.';
   };
   function view(review){
     query('#identity').hidden=next.hidden=review;query('#review').hidden=!review;
     query('.steps').classList.toggle('second',review);
     query('[role=alert]').textContent='';
     if(review)query('#recap').innerHTML=details.map(el=>'<div class="space"><small>'+esc(el.parentNode.firstChild.textContent)+'</small><b>'+esc(el.value)+'</b></div>').join('');
     if(review){method.onchange();if(method.value==='QR')method.load31?.()}
     root.parentElement.scrollTop=0;if(!control)window.scrollTo(0,0);
   }
   next.onclick=()=>{
     if(busy)return;
     for(const el of details){
       if(el.name==='name'||el.name==='member')uppercaseInput(el);
       el.value=el.value.trim();
       el.setCustomValidity(el.name==='phone'?(!/^\+?[\d -]+$/.test(el.value)||!/^\d{8,15}$/.test(el.value.replace(/\D/g,''))?'Enter a WhatsApp number with 8 to 15 digits.':''):/[<>]/.test(el.value)?'Remove < and > from the name.':'');
       el.oninput=()=>el.setCustomValidity('');
       if(!el.reportValidity())return;
     }
     view(true);
   };
   query('#editDetails').onclick=()=>{if(!busy)view(false)};
   f.onsubmit=e=>{e.preventDefault();if(!next.hidden)next.click()};
   if(hold){
     function tick(){
       if(!root.isConnected){clearInterval(clock);return}
       const sec=Math.ceil((pass.until-Date.now())/1000);
       if(sec<=0){
         clearInterval(clock);submit.disabled=next.disabled=true;
         query('#hold').textContent='Reservation expired. Return to Event to check availability.';return;
       }
       query('#hold').textContent=(pass.status==='revise'?'Correction time':'Place held')+' · '+[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(v=>String(v).padStart(2,'0')).join(':')+' left';
     }
     clock=setInterval(tick,1000);tick();
   }
 }
 function showPass(){
   if(pass.status==='held')return form();
   const approved=pass.status==='approved';
   screen('<small class="eyebrow">Entry pass</small><h1>'+esc(c.name)+'</h1><div class="ticket"><span class="tag '+(approved?'live':'')+'">'+status(pass)+'</span><h2>'+esc(pass.name)+'</h2>'+
     (pass.members?.length?'<p>'+pass.members.map(esc).join(' · ')+'</p>':'')+
     '<b>'+esc(payment(pass))+'</b><p>'+(pass.arrived?'Checked in':pass.status==='pending'?'Submitted. The organiser will review your entry.':pass.status==='revise'?'Update your registration and submit it again.':approved?'Show this pass at check-in.':'Refresh to check your status.')+'</p>'+
     '<div class="secret"><small>Private code · Keep this to reopen your entry. Do not share it.</small><code>'+esc(savePass())+'</code>'+button('copy','Copy private code')+'</div></div>'+
     (['pending','revise'].includes(pass.status)?button('edit','Edit registration'):'')+
     (!pass.arrived&&c.gate&&approved?button('arrive','Confirm attendance',true):'')+button('refresh','Refresh status',true)+button('print','Print / Save PDF'));
 }
 async function track(code){
   const [id,t]=code.trim().split('-');if(!id||!t)throw Error('Enter the full private pass code.');token=t;
   const found=await api('track',{id,token,...(demo?{}:{part:'pass31'})});
   if(found.view31&&found.entry31){
     pass=found.entry31;info=found.view31;c=info.c;viewTime=Date.now();return showPass();
   }
   pass=found;
   if(!info||Date.now()-viewTime>30000||['revise','held','pending'].includes(pass.status)&&pass.version!==info.version){
     info=await loadView();c=info.c;
   }
   showPass();
 }
 async function send(){
   const f=query('form');if(!query('#identity').hidden)return;
   if(!f.reportValidity())return;
   const d=new FormData(f),file=d.get('file');let raw='';
   if(d.get('method')==='QR'&&file.size){
     if(file.size>3145728)throw Error('Maximum receipt size is 3 MB');
     raw=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(Error('Cannot read receipt'));r.readAsDataURL(file)});
   }
   pass=await api('submit',{id:pass.id,token,name:capitalName(d.get('name')),phone:d.get('phone'),version:info.version,members:d.getAll('member').map(capitalName),method:d.get('method'),file:raw,accepted:d.has('accept')});
   showPass();
 }
 function settings(){
   const x=c||{},dt=t=>t?new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
   const eventInfo=control.snapshot();
   screen('<h1>Publish event</h1><small>'+esc(event)+' · Public event details</small><form>'+
   field('venue','Venue & time',x.venue)+photoField('banner','Event banner (optional)')+pdfField(x.eventPdf)+
   '<section><h2>Event rules</h2><small>From New Event · Same rules page as Results</small>'+ruleSummary(eventInfo)+'</section>'+
   '<label>Additional rules<textarea name="rules" maxlength="4000" rows="2">'+esc(x.rules)+'</textarea></label>'+
   select('pay','Payment',[['Free','Free'],['Cash','Cash only'],['QR','QR only'],['Both','QR and cash']],x.pay)+
   field('fee','Fee in RM per '+(control.snapshot().size>1?'team':'driver'),x.fee||0,'type="number" min="0" step=".01"')+
   photoField('qr','Payment QR')+
   '<label>Payment instructions<textarea name="instructions" rows="6">'+esc(x.instructions)+'</textarea></label><button type="button" id="redraft">Use suggested instructions</button>'+
   field('max','Capacity (0 for unlimited)',x.max??0,'type="number" required min="0"')+
   field('minutes','Reservation minutes',x.minutes??30,'type="number" min="1" max="1440" required')+
   field('deadline','Close registration (local time)',dt(x.deadline),'type="datetime-local"')+
   field('cashUntil','Unapproved cash expiry (optional)',dt(x.cashUntil),'type="datetime-local"')+
   box('open','Open registration',x.open??true)+box('show','Show Registered Driver list',x.show??true)+
   button('publish','Publish registration',true)+button('desk','Refresh dashboard')+'</form>');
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
     (c.pay==='Free'?'':box('received','I confirm the full '+money(c.fee)+' entry fee was received. For QR, I independently verified the bank transaction.',false))+
     box('present','Present at the venue · Check in now',false)+
     '<small>For QR, check the incoming bank payment before confirming the full fee.</small>'+
     '<small>Check the roster first. For an existing entry, use its payment and check-in controls.</small>'+
     button('walkSave','Register & check in',true)+button('backDesk','Back to dashboard')+'</form>');
   query('form').onsubmit=e=>e.preventDefault();
   query('[name=method]').onchange=()=>{const received=query('[name=received]');if(received)received.checked=false};
 }
 async function syncWalkIn(item){
   let num;
   try{num=await control.approve(item,c)}
   catch(err){
     const paymentRecorded=(item.paymentHistory||[]).some(x=>x&&['received','verified'].includes(x.status));
     if(err.beforeWrite&&!paymentRecorded)await api('walkCancel',{id:item.id});
     throw Error(err.message+' Refresh the dashboard before retrying. Do not collect payment again.');
   }
   try{await api('walkFinish',{id:item.id,num})}
   catch(err){throw Error('Refresh the dashboard and retry walk-in sync if shown. Do not register or charge again.')}
   await desk('Checked in · #'+num+' · '+item.name);
 }
 let saveSettings;
 async function editSettings(){
   control.snapshot();
   const res=await api('desk',{part:'settings'});
   if(!Number.isInteger(res.revision))throw Error('Registration service update required. No changes saved.');
   const x=res.c,local=t=>t?new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
   const used=res.used+Math.max(0,control.snapshot().manual.length-res.manual);
   const qr=['QR','Both'].includes(x.pay),canPay=!res.paymentLocked;
   screen('<small class="eyebrow">'+esc(event)+'</small><h1>Edit settings</h1><form>'+
     '<div class="cardBox"><div class="space"><h2>Capacity</h2><b>'+used+' taken or held</b></div>'+
     field('max',x.size>1?'Maximum teams':'Maximum drivers',x.max,'type="number" min="0" max="1000" required inputmode="numeric"')+
     '<small id="places" role="status"></small></div><div class="cardBox"><h2>Registration window</h2>'+
     field('deadline','Close registration · device local time',local(x.deadline),'type="datetime-local"')+
     field('minutes','Reservation minutes for new entries',x.minutes,'type="number" min="1" max="1440" required inputmode="numeric"')+
     '<small>Existing reservations keep their original expiry.</small></div>'+
     '<div class="cardBox"><h2>Event display</h2>'+field('venue','Venue & time',x.venue,'maxlength="300"')+box('show','Show Registered Driver list',x.show)+
     '<label>Additional rules<textarea name="rules" maxlength="4000" rows="5">'+esc(x.rules)+'</textarea></label>'+
     '<details><summary>Change event banner</summary>'+photoField('banner','Event banner')+'</details></div>'+pdfField(x.eventPdf)+
     '<div class="cardBox"><h2>Payment</h2><small>'+esc(x.pay)+' · '+fee()+' · Locked</small>'+
     (canPay?'<details><summary>Payment instructions'+(qr?' & QR':'')+'</summary><label>Instructions<textarea name="instructions" maxlength="4000" rows="6">'+esc(x.instructions)+'</textarea></label>'+(qr?photoField('qr','Payment QR'):'')+'</details>':'<small>QR and instructions are locked while entries are on hold, under review or syncing.</small>')+'</div>'+
     '<small>Event ID, '+esc(title())+', fee, payment methods and scoring format stay unchanged.</small>'+
     button('saveSettings','Save changes',true)+button('backDesk','Cancel')+'</form>');
   const f=query('form'),el=f.elements;
   f.onsubmit=e=>e.preventDefault();
   const initial=new FormData(f);
   const changedPhoto=(id,src)=>{
     const get=attachPhoto(id,src);let dirty=false;
     const group=query('#'+id+'Box');
     group.addEventListener('input',()=>dirty=true);
     group.addEventListener('change',()=>dirty=true);
     group.querySelector('button').addEventListener('click',()=>dirty=true);
     return ()=>dirty?get():src;
   };
   const banner=changedPhoto('banner',x.banner||'');
   const initialQr=x.qrPhoto||x.qr||'';
   const getQR=canPay&&qr?changedPhoto('qr',initialQr):null;
   el.max.oninput=()=>{
     const n=Number(el.max.value);
     el.max.setCustomValidity(n&&n<used?'Minimum capacity is '+used+'.':'');
     query('#places').textContent=!n?'0 removes the custom limit. System limit is 1,000.':n<used?'Minimum capacity is '+used+'.':(n-used)+' places available after saving.';
   };el.max.oninput();
   saveSettings=async()=>{
     if(!f.reportValidity())return;
     const patch={},names=[];
     const pdf=await selectedPdf();
     if(pdf!==undefined){
       patch.eventPdf=pdf;
       names.push(pdf?'Publish event PDF · '+pdf.name:'Remove public event PDF');
     }
     for(const [k,label] of Object.entries({max:'Capacity',minutes:'Reservation minutes',deadline:'Registration deadline',venue:'Venue & time',rules:'Additional rules',instructions:'Payment instructions'})){
       if(!el[k]||initial.get(k)===el[k].value)continue;
       patch[k]=k==='deadline'?(el[k].value?Date.parse(el[k].value):0):['max','minutes'].includes(k)?Number(el[k].value):el[k].value.trim();
       names.push(label+(k==='max'?' · '+x.max+' → '+patch.max:''));
     }
     if(el.show.checked!==!!x.show){patch.show=el.show.checked;names.push('Registered Driver list visibility')}
     const image=banner();
     if(image!==(x.banner||'')){patch.banner=image;names.push('Event banner')}
     if(getQR){
       const code=getQR();
       if(!code)throw Error('Choose a payment QR first.');
       if(code!==initialQr){patch.qrPhoto=imageData(code);patch.qr=patch.qrPhoto?qrPage:code;names.push('Payment QR · verify the recipient before saving')}
     }
     if(!names.length)throw Error('No changes to save.');
     if(!confirm('Save changes for '+event+'?\n\n'+names.join('\n')))return;
     const result=await api('editSettings',{revision:res.revision,manualCount:control.snapshot().manual.length,changes:patch});
     if(!result?.saved)throw Error('Refresh to verify the event settings.');
     try{localStorage.removeItem(posterKey)}catch{}
     return desk('Settings saved');
   };
 }

 function downloadPlanC47(finalHandover,sourceOverride=null){
   if(!sourceOverride){control.assertAccess();control.snapshot()}
   const raw=sourceOverride?structuredClone(sourceOverride):structuredClone(control.exportRaceSnapshot47());
   if(!raw||!raw.drivers)throw Error('Refresh Main Control before exporting.');
   // Registration Centre is the payment-settings authority. Include the same
   // validated values at package root and inside the event snapshot so both
   // laptop import paths receive an identical fee/method pair.
   const paymentCandidates=[
     {fee:c?.fee,paymentMethods:c?.pay},
     raw.registrationInfo47,
     raw.registrationInfo
   ].filter(x=>x&&typeof x==='object').map(x=>{
     const fee=x.fee!==undefined&&x.fee!==null&&x.fee!==''?Number(x.fee):
       x.feeCents!==undefined&&x.feeCents!==null&&x.feeCents!==''?Number(x.feeCents)/100:NaN;
     const method=String(x.paymentMethods??x.pay??'').trim();
     const valid=Number.isFinite(fee)&&fee>=0&&
       ((method==='Free'&&fee===0)||(['Cash','QR','Both'].includes(method)&&fee>0));
     return {fee,method,valid};
   });
   const paymentSettings=paymentCandidates.find(x=>x.valid);
   if(!paymentSettings)throw Error('Event payment settings are missing or invalid. Open Main Registration Centre and check the full entry fee and payment method before exporting to Plan C.');
   const entryFee=Number(paymentSettings.fee.toFixed(2));
   const paymentMethod=paymentSettings.method;
   const registrationInfo={fee:entryFee,feeCents:Math.round(entryFee*100),pay:paymentMethod,
     paymentMethods:paymentMethod,allowFree:paymentMethod==='Free',size:Number(c?.size||raw.registration?.size||1),currency:'MYR'};
   if(raw.groupRotationV28?.enabled||Object.values(raw.results||{}).some(v=>Object.keys(v||{}).length)||Object.values(raw.penalties||{}).some(v=>Object.keys(v||{}).length))
     throw Error('Export to Plan C before Main group draw or race activity. Use laptop for the official draw.');
   // Whitelist event/setup data only. Never export Main device, marshal-session,
   // director-review, authentication or private control fields to the laptop.
   const activeDrivers=Object.fromEntries(Object.entries(raw.drivers||{}).filter(([driverId])=>!raw.withdrawn43?.[driverId]));
   const source={
     eventId:event,eventName:String(raw.eventName||c.name||''),eventDate:String(raw.eventDate||c.date||''),
     venue:String(raw.venue||c.venue||''),banner:String(raw.banner||c.banner||''),
     registration:{mode:raw.registration?.mode|| (Number(c.size)>1?'team':'solo'),
       size:Number(raw.registration?.size||c.size||1),members:Object.fromEntries(Object.entries(raw.registration?.members||{}).filter(([driverId])=>Object.hasOwn(activeDrivers,driverId)))},
     drivers:activeDrivers,raceResetId:String(raw.raceResetId||''),scoringFormat:raw.scoringFormat,
     cutoffs:structuredClone(raw.cutoffs||[]),gateTotals:structuredClone(raw.gateTotals||[]),
     penaltyRules:structuredClone(raw.penaltyRules||[]),dnfUnclearedGateMinutes:raw.dnfUnclearedGateMinutes,
     penaltyTimeUnit:raw.penaltyTimeUnit,sorrCaBonusPoints:raw.sorrCaBonusPoints,
     publicResultsEnabled:raw.publicResultsEnabled!==false,results:{},penalties:{},
     registrationInfo47:{fee:entryFee,paymentMethods:paymentMethod,currency:'MYR'},
     registrationInfo:{...registrationInfo},
     groupRotationV28:{enabled:false},drawOrders:{},drawLocks:{}
   };
   const exportedAt=finalHandover?Number(c.handoverExportedAt):Date.now();
   source._syncBackup={eventId:event,exportedAt,pendingChanges:[],activeStages:[],mainBusy:false,mode:'Main registration export'};
   const regs=[],unresolved=[],seen=new Set();
   for(const r of rows){
     if(r.status!=='approved'){unresolved.push({registrationId:r.id,name:r.name||'',status:r.status});continue;}
     let driverId='online-'+r.id;
     if(!source.drivers[driverId]){
       const match=Object.entries(source.drivers).find(([id,d])=>String(d.num)===String(r.num)&&String(d.name||'').trim().toUpperCase()===String(r.name||'').trim().toUpperCase());
       if(!match)throw Error('Approved registration '+r.id+' is missing from the Main race roster. Refresh and retry.');
       driverId=match[0];
     }
     seen.add(driverId);
     regs.push({driverId,registrationId:r.id,raceNumber:String(r.num),name:String(r.name||''),phone:String(r.phone||''),members:Array.isArray(r.members)?r.members:[],method:String(r.method||'Unknown'),paid:!!r.paid,paymentStatus:r.paid?'paid':r.method==='Free'?'free':r.method==='Cash'?'due':r.method==='QR'?'pending':'unknown',amountCents:Number(r.paymentAmountCents||0),entryFeeCents:r.method==='Free'?0:Math.round(entryFee*100),paymentVerifiedAt:Number(r.paymentVerifiedAt||0),paymentVerifiedBy:String(r.paymentVerifiedBy||''),cashReceivedAt:Number(r.cashReceivedAt||0),cashReceivedBy:String(r.cashReceivedBy||''),receiptStatus:r.hasReceipt?'uploaded':'none',paymentHistory:Array.isArray(r.paymentHistory)?r.paymentHistory:[],legacyPaymentReview:r.paid&&r.method==='QR'&&(!r.paymentVerifiedAt||!r.paymentVerifiedBy)?'qr-legacy-reverify':r.paid&&r.method==='Cash'&&(!r.cashReceivedAt||!r.cashReceivedBy)?'cash-legacy-paid-no-audit':'',revision:Number(r.rev||0),status:r.status,source:'Registration Centre'});
   }
   for(const [driverId,d] of Object.entries(source.drivers)){
     if(seen.has(driverId))continue;
     regs.push({driverId,registrationId:null,raceNumber:String(d.num||''),name:String(d.name||''),phone:'',members:source.registration?.members?.[driverId]?Object.values(source.registration.members[driverId]):[],method:'Unknown',paid:false,amountCents:0,revision:0,status:'approved',source:'Main roster'});
   }
   const pkg={format:'BSARA-PLAN-C-REGISTRATION',schema:1,eventId:event,snapshotId:finalHandover?String(c.handoverSnapshotId||''):crypto.randomUUID().replace(/-/g,''),exportedAt,
     finalHandover:!!finalHandover,onlineRegistrationOpen:!!c.open,handoverClosed:c.handoverClosed===true,
     registrationInfo,event:source,registrations:regs,unresolved};
   if(finalHandover&&(!pkg.handoverClosed||pkg.onlineRegistrationOpen))throw Error('Final handover is not closed. Close registration first.');
   const blob=new Blob([JSON.stringify(pkg,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download='BS-ARA-'+event+'-'+(finalHandover?'FINAL-HANDOVER':'REGISTRATION-UPDATE')+'-'+Date.now()+'.json';a.click();
   setTimeout(()=>URL.revokeObjectURL(url),2500);
   return pkg;
 }
 async function exportPlanCUpdate47(){await desk();downloadPlanC47(false)}
 async function finalHandoverPlanC47(){
   // First recover a previously committed handover. This covers a lost browser
   // response after Main/Firebase already locked the event.
   let saved=null;
   try{saved=await api('handoverExport')}catch(_){}
   if(saved?.closed&&saved.snapshot){
     c=saved.c||c;
     downloadPlanC47(true,saved.snapshot);
     return;
   }
   control.assertAccess();
   const raceSnapshot=structuredClone(control.exportRaceSnapshot47());
   if(raceSnapshot.groupRotationV28?.enabled||Object.values(raceSnapshot.results||{}).some(v=>Object.keys(v||{}).length)||Object.values(raceSnapshot.penalties||{}).some(v=>Object.keys(v||{}).length))
     throw Error('Main group draw or race activity has started. Use Plan C emergency takeover instead.');
   if(!confirm('Close public online registration permanently for '+event+' and prepare the final laptop handover? Resolve all pending approvals first.'))return;
   const result=await api('handover',control.identity485?await control.identity485():{});
   if(!result?.closed)throw Error('Main did not confirm final handover. Refresh and retry.');
   if(returnedDesk){
     const closedDesk=returnedDesk;returnedDesk=null;c=closedDesk.c;rows=closedDesk.rows;
     lastList={at:Date.now(),response:closedDesk};
     renderDesk(closedDesk,'Online registration closed · final laptop package exported');
   }
   downloadPlanC47(true,raceSnapshot);
   return;
 }
 async function importPlanCReconciliation47(){
   control.assertAccess();
   const file=query('#planCReconcileFile')?.files?.[0];if(!file)throw Error('Choose a laptop reconciliation JSON file.');
   const pkg=JSON.parse(await file.text());
   if(pkg.format!=='BSARA-PLAN-C-RECONCILIATION'||pkg.schema!==1||pkg.eventId!==event)throw Error('This reconciliation package does not match '+event+'.');
   if(!confirm('Import Plan C event-day reconciliation?\n\nLocal walk-ins: '+(pkg.localWalkins||[]).length+'\nPayments: '+(pkg.payments||[]).length+'\nAttendance records: '+(pkg.attendance||[]).length+'\n\nDuplicate packages are safely ignored.'))return;
   const result=await api('reconcile',{package:pkg});
   return desk(result?.alreadyImported?'Reconciliation was already imported':'Plan C reconciliation imported');
 }

 async function desk(message=''){
   lastList=null;
   const indicator=query('[data-do="desk"]')||query('[data-do="unlock"]');
   if(indicator)indicator.disabled=true;
   let response;
   try{response=returnedDesk||await api('desk',{part:'list'});returnedDesk=null}
   finally{if(indicator)indicator.disabled=false}
   if(!demo)await control.rememberKey(key);
   lastList={at:Date.now(),response};
   organiserAlertPending=false;
   renderDesk(response,message);
 }
 function startDeskPolling(){
   clearInterval(deskPoll);
   if(demo||!control)return;
   const poll=async()=>{
     if(!root.isConnected||root.parentElement?.open===false||!query('#organiserAlerts')){
       clearInterval(deskPoll);deskPoll=null;return;
     }
     if(busy||writing||reading||document.hidden)return;
     const previous=lastList?.response?.rows||rows;
     try{
       const fresh=await api('desk',{part:'list'},true);
       if(!root.isConnected||!query('#organiserAlerts'))return;
       const freshRows=fresh.rows||[];
       const pending=freshRows.filter(r=>r.status==='pending').length;
       const syncing=freshRows.filter(r=>['syncing','walkSync'].includes(r.status)).length;
       const newPending=freshRows.filter(r=>r.status==='pending'&&
         !previous.some(old=>old.id===r.id&&old.rev===r.rev)).length;
       if(newPending)organiserAlertPending=true;
       const alert=query('#organiserAlerts');
       alert.textContent=(organiserAlertPending?'New registration received · ':'Live status · ')+
         pending+' pending review · '+syncing+' awaiting sync. '+
         (organiserAlertPending?'Tap Refresh to review.':'Auto-check every 60 seconds.');
       alert.classList.toggle('new',organiserAlertPending);
       control.reviewCount?.(pending+syncing);
       lastList={at:Date.now(),response:fresh};
     }catch(_){
       const alert=query('#organiserAlerts');
       if(alert)alert.textContent='Live update check unavailable. Use Refresh to check the latest entries.';
     }
   };
   deskPoll=setInterval(poll,60000);
 }
 function renderDesk(response,message){
   ({c,rows}=response);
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
   const needsReview=r=>r.status==='pending'||r.status==='syncing';
   const pendingCount=rows.filter(needsReview).length;
   control?.reviewCount?.(pendingCount);
   const confirmed=rows.filter(r=>r.status==='approved');
   const qrReviews=confirmed.filter(r=>r.needsQRReview);
   function qrReview(r){
     if(!r.needsQRReview||demo||!control?.identity485)return '';
     return '<details><summary>Re-verify QR payment</summary>'+
       '<p>Match the original receipt to a separate incoming '+money(c.fee)+' credit in your bank for #'+esc(r.num)+'. Do not collect again.</p>'+
       '<label>Amount credited (RM)<input data-qr-amount type="number" inputmode="decimal" min="0.01" step="0.01" autocomplete="off" required></label>'+
       '<label><input type="checkbox" data-qr-checked> I checked the receipt and confirmed this credit in the bank account for #'+esc(r.num)+'.</label>'+
       button('reverifyQR485:'+r.id,'Save verification',true)+'</details>';
   }
   if(scope)summaries31.set(scope,{event,at:lastList.at,pending:pendingCount,approved:confirmed.length});
   let walk='';
   if(!demo&&response.walkInEnabled&&control.canRemove()){
     const total=rows.length+Number(response.manualAtPublish||0);
     walk=total>=1000||(c.max&&total>=c.max)?'<p class="warn">All places are taken or held. Refresh before collecting payment.</p>':button('walk','+ Walk-in',true);
   }
   function groupField(r){
     if(!['pending','syncing'].includes(r.status))return '';
     const groups=control?.approvalGroups?.(r)||[];
     return groups.length?'<label>Late entry · Assign group<select data-late><option value="">Choose group</option>'+groups.map(id=>'<option value="'+esc(id)+'">Group '+esc(id)+'</option>').join('')+'</select></label><small>Joins the end of the current queue. Completed stages require catch-up.</small>':'';
   }
   const enabled=response.reviewEnabled;
   const access=demo||typeof enabled!=='boolean'?'':
     '<section class="cardBox"><div class="space"><h2>Accountant access</h2><b style="color:'+(enabled?'#58e4ae':'#ffce65')+'">'+(enabled?'OPEN':'CLOSED')+'</b></div>'+
     '<small>BS-ARA Registration · '+esc(event)+'<br>Review entries and payments only. Public registration stays unchanged.</small>'+
     '<div class="grid"><button type="button" role="switch" aria-label="Accountant access" aria-checked="'+enabled+'" data-do="reviewAccess:'+(enabled?'close':'allow')+'">'+
     '<span aria-hidden="true" style="display:inline-block;vertical-align:middle;width:34px;padding:3px;border-radius:15px;background:'+(enabled?'#32bb86':'#607083')+'"><span style="display:block;width:14px;height:14px;background:white;border-radius:50%;margin-left:'+(enabled?14:0)+'px"></span></span> '+
     (enabled?'Close access':'Allow access')+'</button>'+button('copyReview','Copy link')+'</div><small id="accessNote" role="status"></small></section>';
   const entries=rows.filter(r=>r.status!=='held').sort((a,b)=>Number(needsReview(b))-Number(needsReview(a)));
   screen('<small class="eyebrow">'+esc(c.name)+'</small><h1>Registration centre</h1>'+(message?'<p role="status" class="flag">'+esc(message)+'</p>':'')+
   '<section id="organiserAlerts" class="cardBox" role="status" aria-live="polite">Live status · '+pendingCount+' pending review · '+rows.filter(r=>['syncing','walkSync'].includes(r.status)).length+' awaiting sync. Auto-check every 60 seconds.</section>'+
   '<div class="stats">'+metric('Pending review',pendingCount)+metric('Approved',confirmed.length)+metric('Checked in',confirmed.filter(r=>r.arrived).length)+metric('Received',money(confirmed.filter(r=>r.paid&&!r.needsQRReview).length*c.fee))+'</div><small>Online + walk-ins · '+money(confirmed.filter(r=>r.method==='Cash'&&!r.paid).length*c.fee)+' cash due</small>'+
   (qrReviews.length?'<p class="warn">Excluded from Received until checked · '+qrReviews.map(r=>'#'+esc(r.num)).join(', ')+'. Open each entry below and choose Re-verify QR payment before syncing.</p>':'')+
   (demo?'':'<div class="cardBox"><div class="space"><b>Capacity</b><span>'+esc(c.max||'No custom limit')+' '+(c.size>1?'teams':'drivers')+'</span></div>'+button('editSettings','Edit settings')+'</div>')+
   '<div class="'+(walk?'grid':'')+'">'+walk+button('desk','Refresh')+'</div><details><summary>Registration controls & sharing</summary><small>Format & fee locked · '+esc(title())+' · '+fee()+'</small>'+(c.handoverClosed?'<p class="flag">ONLINE REGISTRATION CLOSED · LAPTOP IS EVENT-DAY AUTHORITY</p>':button('open',c.open?'Pause registration':'Open registration')+button('gate',c.gate?'Close check-in':'Open check-in')+(demo?'':button('share','Share registration')+button('check','Share check-in')))+'<div id="share"></div></details>'+
   (demo?'':'<details id="laptopHandover"><summary>Laptop handover · Plan C</summary><h2>Registration files</h2>'+(demo?'':(c.handoverClosed?button('exportFinal','Download final laptop package'):button('exportLaptop','Export update for Plan C')+button('finalHandover','Close online registration & export final'))))+
   (demo||!control?.identity485?'':'<section class="cardBox"><h2>Online sync</h2>'+
    '<p>Use the paired laptop to preview approved entries and payments before Start Race.</p>'+
    (c.handoverClosed?(response.paired485?'<p>Main is closed. Retrieve the final update on the paired laptop.</p>':'<p>Main is closed. Use the final registration file.</p>'):
     button('enable485',response.paired485?'Show laptop connection':'Enable laptop sync')+
     (response.paired485?button('disable485','Disable laptop sync')+button('release485','Close registration & release to Plan C'):'')+
     '<div id="connection485" role="status"></div>')+'</section>')+
   (demo?'':'<details><summary>Offline reconciliation</summary><label>Reconciliation JSON<input id="planCReconcileFile" type="file" accept=".json,application/json"></label>'+button('reconcileLaptop','Import laptop reconciliation')+'</details></details>')+access+noShowInfo+holdList+'<h2>Entries</h2><input id="entrySearch" type="search" aria-label="Search entries" placeholder="Name, race number or phone">'+
   '<div class="filters">'+[['all','All'],['pending','Review'],['approved','Approved'],['due','Cash due']].map(([id,label])=>'<button type="button" data-filter="'+id+'">'+label+'</button>').join('')+'</div>'+
   entries.map(r=>'<section class="entryRow"><small>'+esc(r.id)+(r.walkIn&&r.status==='approved'?' · Walk-in':'')+' · '+status(r)+'</small><h2>'+esc(r.name||'Registration')+'</h2>'+
   (r.name?'<p>'+[r.phone,...(r.members||[])].filter(Boolean).map(esc).join(' · ')+'</p><p class="warn">'+payment(r)+'</p>':'')+
   (r.receipt&&safeUrl(r.receipt)?'<a href="'+safeUrl(r.receipt)+'" target="_blank" rel="noreferrer">Review receipt in Drive ↗</a>':'')+
   qrReview(r)+groupField(r)+(r.status==='pending'?button('approve:'+r.id,r.method==='QR'?'Verify payment & approve':'Approve entry',true)+button('revise:'+r.id,'Request correction')+button('decline:'+r.id,'Decline and release slot'):'')+
   (r.status==='walkSync'?button('retryWalk:'+r.id,'Retry walk-in sync',true):'')+
   (r.status==='syncing'?button('resume:'+r.id,r.accountantApproved?'Accountant approved · Sync to roster':'Retry roster sync',true):'')+
   (r.status==='approved'&&r.method==='Cash'&&!r.paid?button('paid:'+r.id,'Record cash received'):'')+
   noShowButton(r)+(r.arrived?'<span class="flag">Checked in</span>':c.gate&&r.status==='approved'?button('checkin:'+r.id,'Manual check-in'):'')+'</section>').join('')+'<p id="noMatches" hidden>No matching entries.</p>');
   const search=query('#entrySearch'),cards=root.querySelectorAll('.entryRow');
   search.value=deskQuery;
   function filter(){
     deskQuery=search.value;
     const q=deskQuery.trim().toLowerCase();let count=0;
     root.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===deskFilter)));
     entries.forEach((r,i)=>{
       const match=deskFilter==='all'||r.status===deskFilter||deskFilter==='pending'&&needsReview(r)||deskFilter==='due'&&r.status==='approved'&&r.method==='Cash'&&!r.paid;
       cards[i].hidden=!(match&&[r.id,r.name,r.phone,r.num?'#'+r.num:'',...(r.members||[])].join(' ').toLowerCase().includes(q));
       if(!cards[i].hidden)count++;
     });
     query('#noMatches').hidden=count>0;
   }
   search.oninput=filter;
   root.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{deskFilter=b.dataset.filter;filter()});
   filter();
   startDeskPolling();

 }
 root.onclick=e=>{
   const b=e.target.closest('[data-do]');if(!b)return;
   if(b.dataset.do==='close'&&reading&&!writing){reading.abort();root.parentElement.close();return}
   run(async()=>{
     const [action,id]=b.dataset.do.split(':'),r=rows.find(x=>x.id===id);
     switch(action){
       case 'home':if(params.get('document')==='pdf'){location.replace(base.href);return}if(query('#entryForm')&&!confirm('Leave registration? Unsent details will be lost.'))return;return home();
       case 'resumePass':return track(saved());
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
         const pdf=await selectedPdf();
         if(!confirm('Publish this event? Format, fee and payment methods will be locked.'+(pdf?'\nPublic PDF · '+pdf.name:'')))return;
         const x=Object.fromEntries(new FormData(f));prepareSettings(x);if(pdf)x.eventPdf=pdf;
         for(const n of ['fee','max','minutes'])x[n]=Number(x[n]);
         for(const n of ['deadline','cashUntil'])x[n]=x[n]?Date.parse(x[n]):0;
         await api('publish',{first:true,config:{...x,...control.snapshot(),show:!!x.show,open:!!x.open,gate:c?.gate||false}});
         try{localStorage.removeItem(posterKey)}catch{}
         return desk();
       }
       case 'editSettings':return editSettings();
       case 'saveSettings':return saveSettings();
       case 'backDesk':
         if(lastList&&Date.now()-lastList.at<30000){
           if(!demo)control.assertAccess();
           return renderDesk(lastList.response,'Last loaded '+new Date(lastList.at).toLocaleTimeString()+' · Refresh for updates');
         }
         return desk();
       case 'copyReview':{
         control.assertAccess();
         const url=new URL('registration.html',location.href);
         url.searchParams.set('event',event);
         const note=query('#accessNote');
         try{
           await navigator.clipboard.writeText(url.href);
           note.textContent='Accountant link copied. Access settings unchanged.';
         }catch{
           note.textContent='Select and copy the accountant link';
           const input=document.createElement('input');
           input.readOnly=true;input.value=url.href;note.append(input);input.focus();input.select();
         }
         return;
       }
       case 'reviewAccess':{
         control.assertAccess();
         const enabled=id==='allow';
         if(!confirm((enabled?'Allow bsreg@gmail.com to review entries, receipts and payments for ':'Close accountant access for ')+event+'? Public registration stays unchanged.'))return;
         const result=await api('reviewAccess',{enabled,previous:!enabled});
         if(result?.reviewEnabled!==enabled)throw Error('Refresh to verify accountant access.');
         return desk(enabled?'Accountant access opened':'Accountant access closed');
       }
       case 'desk':return desk();
       case 'gate':case 'open':await api('toggle',{field:action,value:!c[action]});return desk();
       case 'share':case 'check':{
         const url=share(action==='check');
         query('#share').innerHTML='<a target="_blank" rel="noopener" href="'+esc(url)+'">'+esc(url)+'</a><canvas></canvas><a id="download" download="BS-ARA-'+action+'.png">Save QR</a><a class="btn" href="https://wa.me/?text='+encodeURIComponent(c.name+' · '+(action==='check'?'Check-in':'Registration')+' '+url)+'" target="_blank" rel="noreferrer">Share to WhatsApp</a>';
         drawQR(url);return;
       }
       case 'reverifyQR485':{
         if(!r?.needsQRReview||!control?.identity485||demo)throw Error('Refresh the registration centre in Main.');
         const card=b.closest('.entryRow'),field=card.querySelector('[data-qr-amount]');
         const amountCents=Math.round(field.valueAsNumber*100);
         if(!field.reportValidity())return;
         if(!/^\d+(?:\.\d{1,2})?$/.test(field.value)||amountCents!==Math.round(c.fee*100))
           throw Error('Only the full '+money(c.fee)+' credit can be verified. Leave this entry unchanged if the amount differs.');
         if(!card.querySelector('[data-qr-checked]').checked)throw Error('Check the receipt and bank credit first, then tick the box.');
         if(!confirm('Save verification of the existing '+money(c.fee)+' credit for #'+r.num+' · '+r.name+'? No new payment will be collected.'))return;
         await api('reverifyQR485',{...await control.identity485(),id,rev:r.rev,num:String(r.num),amountCents,receiptReviewed:true,bankVerified:true});
         return desk('QR verification saved for #'+r.num+'. No new payment collected.');
       }
       case 'enable485':case 'disable485':{
         const enable=action==='enable485';
         if(!confirm((enable?'Allow the paired laptop to fetch approved entries for ':'Stop paired laptop updates for ')+event+'?'))return;
         await api('access485',{...await control.identity485(),enable});
         await desk();
         const panel=query('#connection485');
         if(enable&&panel){
           const value=window.BSARA_ENDPOINT+'#'+event;
           panel.innerHTML='<label>Paste this connection into the laptop once<input readonly></label><button type="button">Copy connection</button><small>Keep your pairing key on the laptop.</small>';
           const input=panel.querySelector('input');input.value=value;
           panel.querySelector('button').onclick=async ev=>{
             const button=ev.currentTarget;
             try{await navigator.clipboard.writeText(value);button.textContent='Copied'}
             catch{input.select();button.textContent='Select and copy the connection above'}
           };
         }
         return;
       }
       case 'release485':{
         if(!confirm('Permanently close registration and online scoring for '+event+'? Verify the latest laptop preview first. Then fetch the final sync on that laptop.'))return;
         await api('handover',{...await control.identity485(),pairedFinal:true});
         return desk();
       }
       case 'exportLaptop':return exportPlanCUpdate47();
       case 'finalHandover':return finalHandoverPlanC47();
       case 'exportFinal':await desk();downloadPlanC47(true);return;
       case 'reconcileLaptop':return importPlanCReconciliation47();
       case 'walk':return walkInForm();
       case 'retryWalk':
         if(!r?.walkIn||r.status!=='walkSync')throw Error('Refresh the dashboard.');
         return syncWalkIn(r);
       case 'walkSave':{
         const f=query('form');if(!f.reportValidity())return;
         const d=new FormData(f),name=capitalName(d.get('name')).trim(),method=d.get('method');
         if(!d.has('present')||(method!=='Free'&&!d.has('received')))throw Error('Verify attendance and full payment before registering.');
         const snap=control.snapshot();
         if(!control.canRemove())throw Error('Walk-ins are closed after group setup or race activity.');
         const paymentNote=method==='QR'?'the full QR transfer was checked in the bank and received':
           method==='Cash'?'the full '+money(c.fee)+' cash fee was physically received':'this Free entry has zero amount received';
         if(!confirm('Register '+name+' and check in? Confirm that '+paymentNote+'.'))return;
         const item=await api('walkStart',{name,phone:d.get('phone'),members:d.getAll('member').map(capitalName),method,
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
         const resume=action==='resume';
         const field=b.closest('.entryRow').querySelector('[data-late]');
         const group=field?.value,groups=control?.approvalGroups?.(r)||[];
         if(groups.length&&!group){field?.focus();throw Error(field?'Choose a late-entry group first.':'Race started. Refresh to choose a group.')}
         if(group&&!groups.includes(group))throw Error('Group changed. Refresh the dashboard.');
         const question=resume?'Resume roster sync for '+r.name+'? Do not collect payment again.':
           'Approve '+r.name+'? '+(r.method==='QR'?'Confirm you verified the receipt and payment.':'');
         if(!confirm(question+(group?' Late entry in Group '+group+'. Completed stages require catch-up.':'')))return;
         control.snapshot();
         let step='Registration check',num,finished=false;
         b.disabled=true;
         try{
           const locked=resume?r:await api('lock',{id,rev:r.rev});
           step='Main roster';
           try{num=await control.approve(locked,c,group)}
           catch(err){
             // On resume a prior write may have succeeded even if its reply was lost.
             if(!resume&&err.beforeWrite)await api('unlock',{id});
             throw err;
           }
           step='Registration confirmation';
           await api('finish',{id,num});
           finished=true;
           step='Dashboard refresh';
           return await desk(id+' approved · #'+num);
         }catch(err){
           // Re-read status only. Never repeat an approval on a lost response.
           if(!key&&!demo)throw err;
           try{await desk()}catch{
             throw Error((finished?id+' approved · #'+num:step+' · '+err.message)+' · Refresh before continuing. Do not collect payment again.');
           }
           const current=rows.find(x=>x.id===id);
           if(current?.status==='approved'&&(!num||String(current.num)===String(num))){
             const note=query('[role=alert]');
             note.textContent=id+' approved · #'+current.num;
             note.scrollIntoView({block:'nearest'});
             return;
           }
           throw Error(id+' · '+step+' · '+err.message+(current?.status==='syncing'?
             ' Open Review → Retry roster sync. Do not register again.':current?.status==='pending'?' Still pending. Review the latest entry.':' Check the latest entry.'));
         }
       }
       case 'decline':case 'paid':case 'revise':case 'checkin':
         const question=action==='paid'?'Confirm the full '+money(c.fee)+' cash entry fee was physically received from '+r.name+'?':b.textContent+' for '+r.name+'?';
         if(!confirm(question))return;
         await api(action,{id,rev:r.rev,cashReceived:action==='paid'});return desk();
     }
   });
 };
 function login(){
   screen('<h1>Registration centre</h1><p>'+esc(event)+'</p><small>'+(control?.trusted?.()?'Unlock once on this private device. Disconnect in Main to forget access.':'Unlock once for this Main Control session.')+'</small>'+field('key','Private organiser key','','type="password" autocomplete="off"')+button('unlock','Continue',true));
 }
 async function openDashboard(){
   try{await desk()}
   catch(err){
     if(err.message==='Event not published'&&!c){
       screen('<h1>First publication</h1><p>'+esc(event)+'</p><small>Check the Event ID and organiser key before setup. Publishing locks the format, fee and payment methods.</small>'+button('setup','Set up registration',true)+button('reenter','Re-enter key'));
       return;
     }
     if(!query('[name=key]'))screen('<h1>Registration centre</h1>'+button('retryDesk','Retry dashboard',true)+button('reenter','Re-enter key'));
     throw err;
   }
 }
 if(control&&!demo){
   key=control.readKey();
   if(key){screen('<h1>Registration centre</h1><p>'+esc(event)+'</p>'+preview31());run(openDashboard)}
   else login();
 }
 else run(home);
}
window.BSARARegistration=start;
if(document.getElementById('race'))start(document.getElementById('race'),demo?'DEMO':params.get('event'),window.demoControl);
})();
