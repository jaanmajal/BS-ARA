// Shared phone workflow. Transport, authentication and scoring stay in each host.
(function(root){
'use strict';
function assess({roster=[],rows=[],flight='',current='',reserved=false,online=false}){
 const totals={pending:0,syncing:0,synced:0,conflict:0},seen=new Set(),runs=new Set();
 for(const r of rows){
  const id=String(r.driverId);
  if(r.runId&&runs.has(r.runId))continue;
  runs.add(r.runId);
  const key=r.status==='conflict'||!r.runId||(reserved&&seen.has(id))?'conflict':
   r.status==='synced'&&r.verified?'synced':flight===r.runId?'syncing':'pending';
  totals[key]++;seen.add(id);
 }
 const left=roster.map(String).filter(x=>!seen.has(x));
 const hint=totals.conflict?'Organiser review required':
 current?'Run in progress':left.length?'Select next driver':
 totals.pending||totals.syncing?(online?'Verify sync before moving':'Return to base to sync'):
 reserved?'All verified · await SS release':online?'Connected':'Offline';
 return {totals,left,hint};
}
function render(host,model){
 const {totals,left,hint}=assess(model);
 const fingerprint=JSON.stringify([totals,left.length,hint,model.plan,model.stage,model.group,model.online,model.reserved]);
 if(host.dataset.frame===fingerprint)return;
 host.dataset.frame=fingerprint;
 if(!document.getElementById('ara-flow-css')){
  const css=document.createElement('style');css.id='ara-flow-css';
  css.textContent=`
  .ara-flow{font:600 13px/1.35 system-ui;color:#f4f7ff;margin:10px 0;background:#0a1120;border:1px solid #354761;border-radius:14px;padding:12px;text-align:left}
  .ara-flow .af-head{display:flex;gap:8px;align-items:center;justify-content:space-between;overflow-wrap:anywhere}
  .ara-flow .af-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:10px 0}
  .ara-flow .af-cell{font-size:11px;color:#bdcce2;text-align:center;min-width:0;background:#152238;border-radius:7px;padding:6px 0}
  .ara-flow .af-cell strong{display:block;font-size:20px;font-variant-numeric:tabular-nums;color:var(--ink)}
  .ara-flow .af-note{font-size:12px;color:#cedbf1}
  .ara-flow .af-link{white-space:nowrap;font-size:11px}
  @media print{.ara-flow{display:none}}`;
  document.head.append(css);
 }
 host.replaceChildren();host.className='ara-flow';host.setAttribute('role','status');
 function add(p,c,t){const el=document.createElement('div');el.className='af-'+c;el.textContent=t;p.append(el);return el}
 const head=add(host,'head','');
 add(head,'title',['PLAN '+model.plan,'SS'+(Number(model.stage)+1),model.group].filter(Boolean).join('  /  '));
 add(head,'link',model.online?'● CONNECTED':'● OFFLINE').style.color=model.online?'#60deb2':'#ffbc65';
 const grid=add(host,'grid','');
 ['Pending','Syncing','Synced','Conflict'].forEach((name,i)=>{
  const el=add(grid,'cell',name),n=document.createElement('strong');
  n.textContent=totals[name.toLowerCase()];el.style.setProperty('--ink',['#ffc466','#94bdff','#68e7ba','#ff8f99'][i]);el.prepend(n);
 });
 add(host,'note',(model.reserved?left.length+' left · ':'')+hint);
}
root.BSARA_FLOW=Object.freeze({assess,render});
})(globalThis);
