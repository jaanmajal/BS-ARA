// Financial categories use one fee per registration. A slip alone never counts as payment.
const RegistrationPayments=(()=>{
  const labels={all:'All',pending:'Review',approved:'Confirmed',sync:'Sync',received:'Received',
    qr:'QR received',cash:'Cash collected',due:'Cash due',revise:'Corrections',removing:'Removing',free:'Free',unpaid:'Check QR'};
  const moneyFormat=new Intl.NumberFormat('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2});
  const money=sen=>'RM '+moneyFormat.format(sen/100);
  const plural=n=>n+(n===1?' entry':' entries');
  const isSync=r=>r.status==='syncing'||r.status==='walkSync';
  function category(r){
    if(r.status!=='approved')return isSync(r)?'sync':r.status;
    if(r.method==='Free')return 'free';
    if(r.method==='Cash')return r.paid?'cash':'due';
    if(r.method==='QR')return r.paid?'qr':'unpaid';
    return 'unknown';
  }
  function matches(r,key){
    const kind=category(r);
    if(key==='all')return true;
    if(key==='received')return kind==='qr'||kind==='cash';
    return key===r.status||key===kind;
  }
  function calculate(rows,fee){
    const count=Object.fromEntries(Object.keys(labels).map(k=>[k,0]));
    const amount={qr:0,cash:0,due:0,received:0,expected:0,awaiting:0,unpaid:0};
    const unit=Math.round(Number(fee||0)*100);
    if(!Number.isSafeInteger(unit)||unit<0||!Number.isSafeInteger(unit*rows.length)||
      (!unit&&rows.some(r=>r.method!=='Free')))throw Error('Check the registration fee with the organiser before reviewing payments.');
    for(const r of rows){
      const kind=category(r);
      if(!Object.hasOwn(labels,kind)||!['Free','QR','Cash'].includes(r.method))throw Error('Unknown payment status. Contact the organiser.');
      count.all++;count[kind]++;
      if(r.status==='approved'){
        count.approved++;
        if(kind!=='free'){amount[kind]+=unit;amount.expected+=unit}
      }
      if(r.status==='syncing'&&r.method==='QR'&&r.reviewed)amount.awaiting+=unit;
    }
    amount.received=amount.qr+amount.cash;
    count.received=count.qr+count.cash;
    const percent=amount.expected?Math.min(count.received===count.approved-count.free?100:99.9,Math.round(amount.received/amount.expected*1000)/10):0;
    return {unit,count,amount,percent};
  }
  const idNum=r=>Number(String(r.id).replace(/^R/i,''))||0;
  const race=r=>Number(r.num)||Number.MAX_SAFE_INTEGER;
  const priority=r=>({pending:0,unpaid:1,due:2,sync:3,revise:4,removing:5}[category(r)]??6);
  const sorters={
    priority:(a,b)=>priority(a)-priority(b)||race(a)-race(b)||idNum(a)-idNum(b),
    name:(a,b)=>a.name.localeCompare(b.name,undefined,{sensitivity:'base'}),
    new:(a,b)=>idNum(b)-idNum(a),
    race:(a,b)=>race(a)-race(b)||idNum(a)-idNum(b)
  };
  const digits=v=>String(v||'').replace(/\D/g,'').replace(/^60(?=1)/,'0');
  function select(rows,key,query,sort){
    const term=query.toLowerCase().trim(),phone=/^[+\d() -]+$/.test(term)?digits(term):'';
    return rows.filter(r=>matches(r,key)&&(!term||
      [r.id,r.name,r.num?'#'+r.num:'',r.phone,...(r.members||[])].some(v=>String(v||'').toLowerCase().includes(term))||
      (phone.length>=4&&digits(r.phone).includes(phone)))).sort(sorters[sort]||sorters.priority);
  }
  function notes({amount,count}){
    const lines=[];
    if(amount.awaiting)lines.push('Verified QR awaiting roster sync · '+money(amount.awaiting)+' excluded from total received.');
    if(count.unpaid)lines.push('Check '+plural(count.unpaid)+' with unrecorded QR payments · '+money(amount.unpaid));
    return lines;
  }
  function summary(name,id,time,totals){
    const {unit,amount,count}=totals;
    return [name+' ('+id+')',time, money(unit)+' per entry',
      'Confirmed · '+count.approved+' of '+count.all,
      'Pending review · '+count.pending+'   |   Awaiting sync · '+count.sync,
      ...['revise','removing','free'].filter(k=>count[k]).map(k=>labels[k]+' · '+count[k]),'',
      ...['qr','cash','due'].map(k=>labels[k]+' · '+money(amount[k])+' ('+count[k]+')'),
      'Total received · '+money(amount.received),
      'Total fees for confirmed entries · '+money(amount.expected),...notes(totals)].join('\n');
  }
  return {money,plural,labels,category,calculate,select,notes,summary};
})();
