// Local handover only. No score import, queue edits or Firebase operations.
window.addEventListener('load',()=>{
 const target=document.querySelector('.mHub')||document.getElementById('marshalConnectionPanel')
 if(!target)return
 const start=document.createElement('button')
 start.type='button';start.textContent='Switch to Plan C';start.id='planCSwitch'
 start.style.cssText='width:100%;margin:12px 0;background:#173456;color:#ecf5ff;border:1px solid #4977a4;border-radius:12px;font-weight:750;min-height:48px'
 target.append(start)
 start.onclick=()=>{
  const {event,idle}=window.bsaraHandoverState()
  if(!idle)return alert('Finish and save this run before switching.')
  if(!event)return alert('Select the event first.')
  const check=()=>{const state=window.bsaraHandoverState();return state.idle&&state.event===event}
  const box=document.createElement('dialog')
  box.style.cssText='border:1px solid #405570;background:#101d30;border-radius:18px;padding:18px;color:white;width:min(92vw,440px);max-height:88dvh;overflow:auto;font:16px/1.45 system-ui'
  box.innerHTML='<strong>Switch to Plan C</strong><p id=cEvent></p><p>1. Stop new starts. Transfer the backup to Main. Keep the original on this phone.</p><button type=button id=cBackup>Export emergency backup</button><button type=button id=cWifi>Transfer backup via local Wi-Fi</button><div hidden id=cGuide>Join base Wi-Fi. Stay connected without internet. Use your phone camera to scan the transfer QR under Continue Existing Event. Select the downloaded JSON and send. Match the receipt with Main. If unavailable, give Main a manual copy.<label>Or photograph the transfer QR here<input type=file capture=environment accept="image/*" id=cPhoto></label><button type=button hidden id=cSend>Open local upload page</button></div><p>2. Wait for Main to verify all backups and activate local takeover. Join the laptop Wi-Fi.</p><label style="display:flex;gap:10px;align-items:center"><input style="width:22px;height:22px;flex:none" type=checkbox id=cReady>Admin confirmed this backup and takeover</label><div id=cSteps hidden><p>3. Photograph the Marshal QR. No scores are sent by QR. Stop using A/B until the event ends.</p><label>Scan QR with camera<input type=file accept="image/*" capture=environment></label><label>Or paste the station QR link<input type=url autocomplete=off placeholder="Private #join link"></label><button type=button id=cOpen>Open Plan C</button></div><p role=status style="color:#ffd67a"></p><button type=button id=cCancel>Cancel</button>'
  document.body.append(box)
  const find=s=>box.querySelector(s),note=find('[role=status]'),link=find('input[type=url]'),ready=find('#cReady')
  for(const node of box.querySelectorAll('button,input:not([type=checkbox])'))node.style.cssText='display:block;width:100%;margin:9px 0;padding:12px;background:#1d3754;border:1px solid #476583;border-radius:10px;color:white;font-size:16px'
  find('#cEvent').textContent=event
  find('#cCancel').onclick=()=>box.close()
  box.onclose=()=>box.remove()
  find('#cBackup').onclick=async()=>{
   try{
    if(!check())throw Error('Check event and finish the active run first.')
    await window.RaceOps.backup()
    note.textContent='Check the downloaded JSON file before handing it to Main.'
   }catch(e){note.textContent=e.message}
  }
  find('#cWifi').onclick=async()=>{
   if(!check()){note.textContent='Finish the run and check your event.';return}
   find('#cGuide').hidden=false
   try{
    await window.RaceOps.backup()
    note.textContent='Select the newest '+event+'-marshal-backup.json on the transfer page.'
   }catch{note.textContent='Export failed. Check storage and try manual export.'}
  }
  ready.onchange=()=>{find('#cSteps').hidden=!ready.checked}
  let upload=''
  const openUpload=find('#cSend')
  openUpload.style.display='none'
  openUpload.onclick=()=>{
   if(upload&&check()&&confirm('Open transfer page on '+new URL(upload).host+'? Verify this is your laptop.'))window.open(upload,'_blank','noopener,noreferrer')
  }
  find('#cPhoto').onchange=find('#cSteps input[type=file]').onchange=async ev=>{
   const transfer=ev.target.id==='cPhoto'
   upload='';openUpload.style.display='none'
   const file=ev.target.files[0];link.value=''
   if(!file)return
   const url=URL.createObjectURL(file)
   try{
    note.textContent='Reading QR…'
    if(!window.jsQR)await new Promise((ok,no)=>{
     const script=document.createElement('script');script.src='mobile/plan-c-qr.js';script.onload=ok;script.onerror=no;document.head.append(script)
    })
    const image=new Image();image.src=url;await image.decode()
    const canvas=document.createElement('canvas'),scale=Math.min(1,1400/Math.max(image.width,image.height))
    canvas.width=image.width*scale;canvas.height=image.height*scale
    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height)
    const hit=window.jsQR(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)
    if(!hit)throw Error()
    if(transfer){
     const u=new URL(hit.data)
     if(!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)||!/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)||
       !['http:8765','https:8766'].includes(u.protocol+u.port)||u.username||u.password||u.pathname!=='/transfer'||u.search||!/^#[A-Za-z0-9_-]{32}$/.test(u.hash))throw Error()
     upload=u.href;openUpload.hidden=false;openUpload.style.display='block'
     note.textContent='Check laptop address '+u.host+' before uploading.';return
    }
    link.value=hit.data;note.textContent='QR read. Check the station address before opening.'
   }catch{note.textContent=transfer?'Use the transfer QR or your phone camera.':'Try a closer photo or paste the full Marshal QR link.'}
   finally{URL.revokeObjectURL(url);ev.target.value=''}
  }
  find('#cOpen').onclick=()=>{
   if(!ready.checked||!check()){note.textContent='Confirm takeover and finish any active run.';return}
   try{
    const u=new URL(link.value.trim())
    if(!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)||!/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)||
      !['http:8765','https:8766'].includes(u.protocol+u.port)||u.username||u.password||u.pathname!=='/'||u.search||!/^#join=[A-Za-z0-9_-]{27}$/.test(u.hash))throw Error()
    if(!confirm('Switch '+event+' to laptop '+u.host+'? Keep using Plan C until the event ends.'))return
    u.hash+='&expected='+encodeURIComponent(event)
    const a=document.createElement('a');a.href=u.href;a.referrerPolicy='no-referrer';a.target='_self';a.click()
   }catch{note.textContent='Use the private Marshal QR from the laptop. Admin links and bare IPs cannot be used.'}
  }
  box.showModal()
 }
})

