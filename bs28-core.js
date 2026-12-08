/* BS-STYLE RC v28.8.6 - shared draw helpers, validated manual external assignment and performance-based subsequent draws.
   State-changing transactions belong to the authorized Main Control browser. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.BS28=api;
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const ss=i=>'SS'+(Number(i)+1);
  const stageIndex=name=>/^SS([1-9]\d*)$/.test(String(name))?Number(String(name).slice(2))-1:-1;
  const entries=v=>v&&typeof v==='object'?Object.entries(v):[];
  const memberIds=members=>Array.isArray(members)?members.map(String):entries(members).filter(([,v])=>!!v).map(([k])=>String(k));
  const stageNames=(v)=>Object.keys(v?.stages||{}).filter(k=>stageIndex(k)>=0).sort((a,b)=>stageIndex(a)-stageIndex(b));
  const includedStages=v=>stageNames(v).filter(k=>v.stages[k]?.included===true&&v.stages[k]?.cancelled!==true);
  const shuffle=(ids,random)=>{const arr=[...ids].map(String);const rand=random||secureRandom;for(let i=arr.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]]}return arr};
  function secureRandom(){if(typeof crypto==='undefined'||!crypto.getRandomValues)throw Error('Secure random source unavailable (use HTTPS).');const b=new Uint32Array(1);crypto.getRandomValues(b);return b[0]/4294967296}
  function getFirstDriverCounts(state){
    const raw=state?.firstDriverCounts&&typeof state.firstDriverCounts==='object'&&!Array.isArray(state.firstDriverCounts)?state.firstDriverCounts:{};
    const counts={};
    for(const id of Object.keys(raw).sort()){
      const n=Math.floor(Number(raw[id]));
      if(Number.isFinite(n)&&n>0)counts[String(id)]=n;
    }
    if(!Object.keys(counts).length){
      const history=Array.isArray(state?.firstDriverHistory)?state.firstDriverHistory:Array.isArray(state?.history)?state.history:[];
      for(const item of history){const id=String(item?.driverId||'');if(id)counts[id]=(counts[id]||0)+1;}
    }
    return counts;
  }
  // Every member keeps a non-zero chance at queue position 1. Lower actual first-start counts receive higher weight.
  function fairShuffle(ids,counts={},random){
    const members=[...new Set((Array.isArray(ids)?ids:[]).map(String))];
    if(!members.length)return {order:[],firstDriverId:null,firstDriverWeight:0,weights:{},countsAtDraw:{}};
    const rand=random||secureRandom,history=getFirstDriverCounts({firstDriverCounts:counts});
    const countsAtDraw={},weights={};let maxCount=0;
    for(const id of members){const n=Math.max(0,Number(history[id])||0);countsAtDraw[id]=n;if(n>maxCount)maxCount=n;}
    let total=0;
    for(const id of members){weights[id]=maxCount-countsAtDraw[id]+1;total+=weights[id];}
    let pick=Math.min(Math.max(0,rand()),0.9999999999999999)*total,first=members[members.length-1];
    for(const id of members){if(pick<weights[id]){first=id;break;}pick-=weights[id];}
    const rest=shuffle(members.filter(id=>id!==first),rand);
    return {order:[first,...rest],firstDriverId:first,firstDriverWeight:weights[first],weights,countsAtDraw};
  }
  // Call only after the driver actually presses START and the stage lock is secured.
  function recordFirstStart(state,stage,driverId,queueOrder=[],at=Date.now(),historyKey='history'){
    if(!state||typeof state!=='object')return {ok:false,reason:'Fairness history is unavailable.'};
    const stageKey=String(stage),id=String(driverId||'');
    if(!stageKey||!id)return {ok:false,reason:'Stage or driver ID is missing.'};
    state.firstStartByStage=state.firstStartByStage&&typeof state.firstStartByStage==='object'&&!Array.isArray(state.firstStartByStage)?state.firstStartByStage:{};
    const existing=state.firstStartByStage[stageKey];
    if(existing){const existingId=String(typeof existing==='object'?(existing.driverId||''):existing);return {ok:true,recorded:false,existingId};}
    const counts=getFirstDriverCounts(state);
    counts[id]=(counts[id]||0)+1;
    state.firstDriverCounts=counts;
    state.firstStartByStage[stageKey]=id;
    const history=Array.isArray(state[historyKey])?state[historyKey].slice():[];
    const order=Array.isArray(queueOrder)?queueOrder.map(String):[];
    history.push({stage:stageKey,driverId:id,at:Number(at)||Date.now(),queuePosition:order.indexOf(id)>=0?order.indexOf(id)+1:null,queueFirstDriverId:order[0]||null});
    state[historyKey]=history;
    return {ok:true,recorded:true,count:counts[id]};
  }
  function balancedGroups(ids,n,random){if(!Number.isInteger(n)||n<1||n>9)throw Error('Choose 1 to 9 groups.');if(!Array.isArray(ids)||ids.length<n)throw Error('Register at least one driver per group.');const shuffled=shuffle(ids,random),groups={};for(let i=0;i<n;i++)groups[String.fromCharCode(65+i)]=[];shuffled.forEach((id,i)=>groups[String.fromCharCode(65+i%n)].push(id));return groups}
  const statusFor=v=>v?.status==='finish'||v?.status==='dnf'||v?.status==='dns';
  const allResultsConfirmed=(group,event,stage)=>memberIds(group?.members).length>0&&memberIds(group.members).every(id=>statusFor(event?.results?.[id]?.[stageIndex(stage)]));
  const completeForDriver=(plan,driverId,results)=>includedStages(plan).every(s=>statusFor(results?.[driverId]?.[stageIndex(s)]));
  const groupForStage=(plan,stage)=>{const id=plan?.stageOwners?.[stage];return id&&plan.groups?.[id]?{id,group:plan.groups[id]}:null};
  function availability(plan,groupId,stage,locks={}){
    const g=plan?.groups?.[groupId],info=plan?.stages?.[stage],owner=plan?.stageOwners?.[stage];
    if(!g||!info||!info.included||info.cancelled)return 'CANCELLED';
    if(g.completedStages?.[stage])return 'COMPLETED';
    if(!info.open)return 'CLOSED';
    if(owner)return 'BUSY';
    if(locks?.[stage])return 'LOCKED';
    return 'AVAILABLE';
  }
  function canChoose(plan,groupId,stage,locks={}){return plan?.enabled===true&&plan?.groups?.[groupId]?.status==='CHOOSING'&&availability(plan,groupId,stage,locks)==='AVAILABLE'}
  function nextDriver(plan,groupId,stage,event,exclude=''){
    const order=plan?.orders?.[groupId]?.[stage]?.order||[];
    return order.find(id=>String(id)!==String(exclude)&&!statusFor(event?.results?.[id]?.[stageIndex(stage)]))||null;
  }
  const clone=x=>JSON.parse(JSON.stringify(x));
  function makeDraw(plan,groupId,stage,random){const group=plan?.groups?.[groupId];if(!group)throw Error('Unknown group.');const old=plan?.orders?.[groupId]?.[stage];if(old)return clone(old);const fair=fairShuffle(memberIds(group.members),getFirstDriverCounts(group),random);return {drawId:`${groupId}:${stage}:${group.visitIndex||0}`,order:fair.order,createdAt:Date.now(),drawMethod:'FAIR_RANDOM_WEIGHTED',queueFirstDriverId:fair.firstDriverId,firstDriverWeight:fair.firstDriverWeight,fairnessCountsAtDraw:fair.countsAtDraw}}
  // v28.7.12: one shared starting-order algorithm for Main and every Marshal.
  // The ranking is based only on the group's PREVIOUS saved SS, never the
  // destination SS or cumulative event leaderboard. Ties use the old order.
  function nextStartingOrder(plan,groupId,event,scoring,random){
    const group=plan?.groups?.[groupId];
    if(!group)throw Error('Cannot draw: group does not exist.');
    const members=memberIds(group.members),mode=plan?.startOrderMode==='performance'?'performance':'random';
    if(!members.length)throw Error('Cannot draw: group has no drivers.');
    const current=group.currentStage;
    const previousStage=current&&allResultsConfirmed(group,event,current)?current:
      (group.lastStage&&group.completedStages?.[group.lastStage]===true?group.lastStage:null);
    // A draw without a completed previous SS (including catch-up) uses the existing
    // fair-random algorithm. Manual initial queues are pre-saved by Main Control
    // and do not call this subsequent-stage draw function.
    if(mode!=='performance'||!previousStage||group.type==='CATCHUP'){
      const fair=fairShuffle(members,getFirstDriverCounts(group),random);
      return {order:fair.order,firstDriverId:fair.firstDriverId,
        firstDriverWeight:fair.firstDriverWeight,fairnessCountsAtDraw:fair.countsAtDraw,
        drawMethod:'FAIR_RANDOM_WEIGHTED',sourceStage:null,sourceMetric:null};
    }
    if(!scoring?.normalizeFormat||!scoring?.isSorrca||!scoring?.scoreStage||!scoring?.isBonusGateItem){
      throw Error('Scoring engine unavailable. Official performance draw was NOT saved.');
    }
    const format=scoring.normalizeFormat(event?.scoringFormat);
    if(!format)throw Error('The event scoring format is missing. Official draw was NOT saved.');
    const sorrca=scoring.isSorrca(format),si=stageIndex(previousStage);
    if(si<0)throw Error('Invalid previous SS for performance order.');
    const asArray=value=>Array.isArray(value)?value:value&&typeof value==='object'?Object.values(value):[];
    const rules=asArray(event?.penaltyRules);
    const preset2024=sorrca&&rules.some(rule=>String(rule?.id||'')==='sorrcca-progress');
    const rulesById=new Map(rules.map(r=>[String(r?.id||''),r]));
    function itemPoints(item){
      const direct=Number(item?.points);
      if(item?.points!==undefined&&item?.points!==null&&Number.isFinite(direct))return direct;
      const rule=rulesById.get(String(item?.ruleId||''))||rules.find(r=>
        String(r?.name||'').toLowerCase()===String(item?.name||'').toLowerCase());
      if(rule&&Number.isFinite(Number(rule.points)))return Number(rule.points);
      const name=String(item?.name||'').toLowerCase();
      if(/touch/.test(name))return 15;
      if(/outrack|out.?track/.test(name))return 10;
      if(/gate|roll.?over/.test(name))return 5;
      return 0;
    }
    function scoreFor(id,record){
      const items=asArray(event?.penalties?.[id]?.[si]);
      let penaltyValue=0,bonusPenaltyValue=0,progressPoints=0,bonusGates=0;
      for(const item of items){
        const count=Number(item?.count)||1,p=itemPoints(item);
        if(scoring.isBonusGateItem(item)){
          const fallback=preset2024?Math.abs(Number(event?.sorrCaBonusPoints??-5)):10;
          const value=item?.points!==undefined&&Number.isFinite(Number(item.points))?Math.abs(Number(item.points)):fallback;
          bonusPenaltyValue+=value*Math.max(0,count);bonusGates+=Math.max(0,count);
        }else{
          penaltyValue+=(preset2024?p:Math.max(0,p))*count;
          if(String(item?.ruleId||'')==='sorrcca-progress'||String(item?.name||'').toLowerCase()==='progress'){
            progressPoints+=Math.min(0,p)*count;
          }
        }
      }
      const total=Number(event?.gateTotals?.[si]),totalGates=Number.isInteger(total)&&total>0?total:10;
      const elapsed=Number(record?.ms);
      const score=scoring.scoreStage({format,status:'finish',elapsedMs:Number.isFinite(elapsed)?elapsed:0,
        cutoffMs:event?.cutoffs?.[si],totalGates,gatesCleared:record?.gatesCleared,
        penaltyValue,bonusGates,bonusPenaltyValue,sorrCa2024:preset2024,progressPoints});
      return Number.isFinite(Number(score))?Number(score):Infinity;
    }
    const oldOrder=asArray(plan?.orders?.[groupId]?.[previousStage]?.order).map(String);
    const oldPositions=new Map(oldOrder.map((id,i)=>[id,i]));
    const rows=members.map(id=>{
      const r=event?.results?.[id]?.[si],status=String(r?.status||'').toLowerCase();
      const priority=status==='finish'?0:status==='dnf'?1:status==='dns'?2:3;
      const n=Number(r?.ms),time=status==='finish'&&Number.isFinite(n)&&n>=0?n:Infinity;
      return {id,priority,time,metric:priority===0?(sorrca?scoreFor(id,r):time):Infinity,
        prior:oldPositions.has(id)?oldPositions.get(id):Infinity};
    });
    rows.sort((a,b)=>a.priority-b.priority||a.metric-b.metric||
      (sorrca?a.time-b.time:0)||a.prior-b.prior||a.id.localeCompare(b.id));
    const order=rows.map(row=>row.id);
    return {order,firstDriverId:order[0],drawMethod:sorrca?'BEST_SORRCA_SCORE':'FASTEST_RAW_TIME',
      sourceStage:previousStage,sourceMetric:sorrca?'NET_POINTS':'RAW_STOPWATCH_MS'};
  }
  function reserveForRequest(plan,request,proposedOrder,locks={},now=Date.now()){
    if(!plan?.enabled||!request?.requestId||!request?.groupId||!request?.destination)return null;
    const {groupId,destination,visitIndex,requestId}=request;
    const group=plan.groups?.[groupId];
    if(plan.processedRequests?.[requestId]?.status==='accepted')return clone(plan);
    if(!group||Number(group.visitIndex)!==Number(visitIndex)||!canChoose(plan,groupId,destination,locks))return null;
    const members=memberIds(group.members),incoming=[...proposedOrder].map(String);
    if(incoming.length!==members.length||new Set(incoming).size!==members.length||members.some(id=>!incoming.includes(id)))return null;
    const updated=clone(plan);
    updated.stageOwners=updated.stageOwners||{};
    if(updated.stageOwners[destination])return null;
    updated.stageOwners[destination]=groupId;
    updated.groups[groupId].currentStage=destination;
    updated.groups[groupId].status='READY';
    updated.orders=updated.orders||{};updated.orders[groupId]=updated.orders[groupId]||{};
    if(updated.orders[groupId][destination])return null;
    updated.orders[groupId][destination]={drawId:groupId+':'+destination+':'+visitIndex,order:incoming,createdAt:now};
    updated.processedRequests=updated.processedRequests||{};
    updated.processedRequests[requestId]={status:'accepted',groupId,stage:destination,at:now};
    updated.audit=updated.audit||{};
    updated.audit['assign-'+requestId]={action:'MARSHAL_SELECTED_SS',groupId,stage:destination,requestId,at:now};
    updated.revision=(updated.revision||0)+1;
    return updated;
  }
  function normaliseRaceNumber(value){
    const raw=String(value??'').trim().replace(/^#/,'');
    return /^\d+$/.test(raw)?String(Number(raw)):raw.toUpperCase();
  }
  function parseManualAssignments(groupIds,groupInputs,leaderInputs,drivers){
    const groups=Array.isArray(groupIds)?groupIds.map(String):[];
    const roster=drivers&&typeof drivers==='object'?Object.entries(drivers):[];
    if(!groups.length)throw Error('Choose at least one group.');
    if(roster.length<groups.length)throw Error('Register at least one driver for every group.');
    const byNumber=new Map();
    for(const [id,driver] of roster){
      const key=normaliseRaceNumber(driver?.num);
      if(!key)throw Error('A registered driver is missing a race number.');
      if(byNumber.has(key))throw Error('Race number '+String(driver.num)+' is duplicated in the registered roster.');
      byNumber.set(key,String(id));
    }
    const preparedGroups={},leaderSelections={},assigned=new Map();
    for(const groupId of groups){
      const raw=String(groupInputs?.[groupId]??'');
      const tokens=raw.split(/[\s,;|]+/).map(x=>x.trim()).filter(Boolean);
      if(!tokens.length)throw Error('Enter the driver order for Group '+groupId+'.');
      const members=[];
      for(const tokenValue of tokens){
        const token=tokenValue.replace(/^#/,'');
        const id=byNumber.get(normaliseRaceNumber(token));
        if(!id)throw Error('Race number '+tokenValue+' in Group '+groupId+' is not registered.');
        if(assigned.has(id))throw Error('Driver #'+String(drivers[id]?.num||token)+' appears more than once (Groups '+assigned.get(id)+' and '+groupId+').');
        assigned.set(id,groupId);
        members.push(id);
      }
      const leader=String(leaderInputs?.[groupId]??'');
      if(!leader)throw Error('Select a group leader for Group '+groupId+'.');
      if(!members.includes(leader))throw Error('The selected leader for Group '+groupId+' must belong to that group.');
      preparedGroups[groupId]=members;
      leaderSelections[groupId]=leader;
    }
    const missing=roster.filter(([id])=>!assigned.has(String(id))).map(([,driver])=>'#'+String(driver?.num||'?'));
    if(missing.length)throw Error('These registered drivers have not been assigned: '+missing.join(', ')+'.');
    if(assigned.size!==roster.length)throw Error('Every registered driver must be assigned exactly once.');
    return {preparedGroups,leaderSelections};
  }
  function initialStartingOrder(mode,members,counts={},random){
    const ids=Array.isArray(members)?members.map(String):[];
    if(!ids.length)throw Error('A group must contain at least one driver.');
    if(mode==='manual')return {order:ids.slice(),firstDriverId:ids[0],drawMethod:'MANUAL_EXTERNAL_ORDER'};
    const fair=fairShuffle(ids,counts,random);
    return {...fair,drawMethod:'FAIR_RANDOM_WEIGHTED'};
  }
  function planStatus(plan){return plan?.enabled===true?'RACING':plan?.phase==='SETUP'?'SETUP':'NOT CONFIGURED'}
  function validatePlan(plan){
    if(!plan||!plan.enabled)return [];
    const errors=[],owners=plan.stageOwners||{},groups=plan.groups||{},seen=new Set();
    for(const [st,id] of Object.entries(owners)){
      if(!groups[id])errors.push(`Owner ${id} missing on ${st}`);
      if(groups[id]?.currentStage!==st)errors.push(`Owner ${id} has wrong current stage`);
      if(!plan.stages?.[st]?.included||plan.stages?.[st]?.cancelled)errors.push(`Owned stage ${st} cancelled`);
    }
    for(const [id,g] of Object.entries(groups)){
      if(g.currentStage&&owners[g.currentStage]!==id)errors.push(`Group ${id} has no matching reservation`);
      if(g.currentStage&&!plan.orders?.[id]?.[g.currentStage])errors.push(`Group ${id} has no draw`);
      if(g.type!=='CATCHUP')for(const driver of memberIds(g.members)){if(seen.has(driver))errors.push(`Driver ${driver} belongs to multiple groups`);seen.add(driver)}
    }
    return errors;
  }
  return {ss,stageIndex,memberIds,stageNames,includedStages,shuffle,secureRandom,getFirstDriverCounts,fairShuffle,recordFirstStart,balancedGroups,parseManualAssignments,initialStartingOrder,statusFor,allResultsConfirmed,completeForDriver,groupForStage,availability,canChoose,nextDriver,makeDraw,nextStartingOrder,reserveForRequest,planStatus,validatePlan};
});
