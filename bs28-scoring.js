/* RC CRAWLER shared scoring engine. Used by Main Control, Marshal and Public Results. */
(function (root) {
  'use strict';

  const FORMATS = Object.freeze([
    { id: 'classic_bs', label: 'Classic BS', family: 'bs' },
    { id: 'modified_bs', label: 'Modified BS', family: 'bs' },
    { id: 'gate_bs', label: 'Gate BS', family: 'bs' },
    { id: 'pure_time_attack', label: 'Pure Time Attack', family: 'time' },
    { id: 'sorr_ca_class_1', label: 'SORRCA Class 1', family: 'sorr_ca' },
    { id: 'sorr_ca_class_2', label: 'SORRCA Class 2', family: 'sorr_ca' },
    { id: 'sorr_ca_class_3', label: 'SORRCA Class 3', family: 'sorr_ca' }
  ]);

  const POSITION_POINTS = Object.freeze([
    100, 95, 90, 87, 84, 81, 78, 75, 72, 69,
    66, 63, 60, 58, 56, 54, 52, 50, 48, 46,
    45, 44, 43, 42, 41, 40, 39, 38, 37, 36,
    35, 34, 33, 32, 31, 30, 29, 28, 27, 26,
    25, 24, 23, 22, 21
  ]);

  const BONUS_GATE_RULE_ID = 'sorrcca-bonus-gate';
  const POINT_OUT_THRESHOLD = 60;
  const formatById = new Map(FORMATS.map(item => [item.id, item]));

  function normalizeFormat(value) {
    const id = String(value || '').trim().toLowerCase();
    if (formatById.has(id)) return id;
    const aliases = {
      'classic bs': 'classic_bs',
      'modified bs': 'modified_bs',
      'gate bs': 'gate_bs',
      'pure time attack': 'pure_time_attack',
      'sorrcca class 1': 'sorr_ca_class_1',
      'sorrcca class 2': 'sorr_ca_class_2',
      'sorrcca class 3': 'sorr_ca_class_3',
      'sorr_ca_class1': 'sorr_ca_class_1',
      'sorr_ca_class2': 'sorr_ca_class_2',
      'sorr_ca_class3': 'sorr_ca_class_3'
    };
    return aliases[id] || null;
  }

  function formatLabel(value) {
    const id = normalizeFormat(value);
    return id ? formatById.get(id).label : 'Not selected';
  }

  function isSorrca(value) {
    const id = normalizeFormat(value);
    return !!id && formatById.get(id).family === 'sorr_ca';
  }

  function isPureTimeAttack(value) {
    return normalizeFormat(value) === 'pure_time_attack';
  }

  function pointsForPlace(place) {
    const p = Math.max(1, Math.floor(Number(place) || 1));
    return POSITION_POINTS[p - 1] ?? 21;
  }

  function modifiedDnfBase(rosterCount) {
    const n = Math.max(0, Math.floor(Number(rosterCount) || 0));
    if (n >= 45) return 20;
    const referencePlace = Math.ceil((25 * n) / 44);
    return Math.max(20, pointsForPlace(referencePlace) - 20);
  }

  function isBonusGateItem(item) {
    const name = String(item?.name || '').trim().toLowerCase();
    return String(item?.ruleId || '') === BONUS_GATE_RULE_ID || name === 'bonus gate' || name === 'bonuses';
  }

  function bonusGateCount(items) {
    return (Array.isArray(items) ? items : []).reduce((sum, item) => {
      if (!isBonusGateItem(item)) return sum;
      return sum + Math.max(0, Number(item?.count) || 1);
    }, 0);
  }

  function pointOutReached(penaltyValue) {
    return Math.max(0, Number(penaltyValue) || 0) >= POINT_OUT_THRESHOLD;
  }

  function scoreStage(options) {
    const o = options || {};
    const format = normalizeFormat(o.format);
    const status = String(o.status || '').trim().toLowerCase();
    if (!format || !['finish', 'dnf', 'dns'].includes(status)) return null;

    const penaltyValue = o.sorrCa2024 ? (Number(o.penaltyValue) || 0) : Math.max(0, Number(o.penaltyValue) || 0);
    const totalGates = Math.max(1, Math.floor(Number(o.totalGates) || 1));
    const rawCleared = o.gatesCleared === undefined || o.gatesCleared === null || o.gatesCleared === ''
      ? (status === 'finish' ? totalGates : 0)
      : Math.floor(Number(o.gatesCleared) || 0);
    const gatesCleared = Math.min(totalGates, Math.max(0, rawCleared));
    const bonusGates = Math.max(0, Math.floor(Number(o.bonusGates) || 0));
    const rosterCount = Math.max(0, Math.floor(Number(o.rosterCount) || 0));
    const dnfBase = modifiedDnfBase(rosterCount);

    if (format === 'classic_bs') {
      if (status === 'dns') return 0;
      if (status === 'dnf') return 20;
      return Math.max(21, pointsForPlace(o.place) - penaltyValue);
    }

    if (format === 'modified_bs') {
      if (status === 'dns') return 0;
      if (status === 'dnf') return dnfBase;
      return Math.max(dnfBase + 1, pointsForPlace(o.place) - penaltyValue);
    }

    if (format === 'gate_bs') {
      if (status === 'dns') return 0;
      if (status === 'dnf') return Math.max(20, Math.round(dnfBase * gatesCleared / totalGates));
      return Math.max(dnfBase + 1, pointsForPlace(o.place) - penaltyValue);
    }

    if (format === 'pure_time_attack') {
      if (status === 'dns') return null;
      const cutoffMs = Math.max(0, Number(o.cutoffMs) || 0);
      const uncleared = Math.max(0, totalGates - gatesCleared);
      const minutesPerGate = Math.max(0, Number(o.unclearedGateMinutes) || 0);
      const baseTime = status === 'dnf'
        ? cutoffMs + uncleared * minutesPerGate * 60000
        : Math.max(0, Number(o.elapsedMs) || 0);
      return baseTime + penaltyValue * 60000;
    }

    if (isSorrca(format)) {
      if (o.sorrCa2024) {
        const progressPoints = Math.min(0, Number(o.progressPoints) || 0);
        if (status === 'dnf') return POINT_OUT_THRESHOLD + 20 + progressPoints;
        if (status === 'dns') return POINT_OUT_THRESHOLD + 50;
        const bonusDeduction = Number.isFinite(Number(o.bonusPenaltyValue)) ? Math.max(0, Number(o.bonusPenaltyValue)) : (5 * bonusGates);
        return penaltyValue - bonusDeduction;
      }
      if (status === 'dnf') return 120;
      if (status === 'dns') return 140;
      return penaltyValue - (2 * gatesCleared) - (10 * bonusGates);
    }

    return null;
  }

  function statusPriority(status) {
    const s = String(status || '').toLowerCase();
    return s === 'finish' ? 3 : s === 'dnf' ? 2 : s === 'dns' ? 1 : 0;
  }

  function compareNumber(a, b) {
    const av = Number.isFinite(Number(a)) ? Number(a) : Infinity;
    const bv = Number.isFinite(Number(b)) ? Number(b) : Infinity;
    return av - bv;
  }

  function isComplete(row) {
    if (typeof row?.complete === 'boolean') return row.complete;
    return String(row?.status || '').toUpperCase() !== 'PENDING';
  }

  function compareOverall(a, b, formatValue) {
    const format = normalizeFormat(formatValue);
    const byNumber = () => String(a?.number ?? a?.d?.num ?? '').localeCompare(
      String(b?.number ?? b?.d?.num ?? ''), undefined, { numeric: true }
    );
    if (isPureTimeAttack(format)) {
      return Number(isComplete(b)) - Number(isComplete(a)) ||
        (Number(b?.finishes) || 0) - (Number(a?.finishes) || 0) ||
        (Number(b?.dnfs) || 0) - (Number(a?.dnfs) || 0) ||
        compareNumber(a?.total, b?.total) ||
        compareNumber(b?.gates, a?.gates) ||
        compareNumber(a?.penalties, b?.penalties) || byNumber();
    }
    if (isSorrca(format)) return compareNumber(a?.total, b?.total) || byNumber();
    return compareNumber(b?.total, a?.total) ||
      (Number(b?.finishes) || 0) - (Number(a?.finishes) || 0) ||
      compareNumber(a?.time, b?.time) || byNumber();
  }

  function compareStage(a, b, formatValue) {
    const format = normalizeFormat(formatValue);
    if (!a?.status) return b?.status ? 1 : 0;
    if (!b?.status) return -1;
    const statusOrder = statusPriority(b?.status) - statusPriority(a?.status);
    const byTime = compareNumber(a?.time, b?.time);
    const byNumber = String(a?.number ?? '').localeCompare(String(b?.number ?? ''), undefined, { numeric: true });
    if (isPureTimeAttack(format)) return statusOrder ||
      compareNumber(a?.score, b?.score) || compareNumber(b?.gates, a?.gates) ||
      compareNumber(a?.penalties, b?.penalties) || byTime || byNumber;
    if (isSorrca(format)) return compareNumber(a?.score, b?.score) || statusOrder || byTime || byNumber;
    return compareNumber(b?.score, a?.score) || statusOrder || byTime || byNumber;
  }

  function sameOverallTie(a, b, formatValue) {
    const format = normalizeFormat(formatValue);
    if (isPureTimeAttack(format)) return isComplete(a) && isComplete(b) &&
      Number(a?.finishes || 0) === Number(b?.finishes || 0) &&
      Number(a?.dnfs || 0) === Number(b?.dnfs || 0) &&
      Number(a?.dns || 0) === Number(b?.dns || 0) &&
      Number(a?.total || 0) === Number(b?.total || 0) &&
      Number(a?.gates || 0) === Number(b?.gates || 0) &&
      Number(a?.penalties || 0) === Number(b?.penalties || 0) &&
      String(a?.number ?? a?.d?.num ?? '').localeCompare(String(b?.number ?? b?.d?.num ?? ''), undefined, { numeric: true }) === 0;
    if (isSorrca(format)) return Number(a?.total || 0) === Number(b?.total || 0);
    return Number(a?.total || 0) === Number(b?.total || 0) &&
      Number(a?.finishes || 0) === Number(b?.finishes || 0) &&
      Number(a?.time || 0) === Number(b?.time || 0);
  }

  function overallRank(rows, index, formatValue) {
    if (!Array.isArray(rows) || index < 0 || !rows[index]) return null;
    if (isPureTimeAttack(formatValue) && !isComplete(rows[index])) return null;
    let rank = index + 1;
    for (let i = index - 1; i >= 0; i--) {
      if (isPureTimeAttack(formatValue) && !isComplete(rows[i])) break;
      if (!sameOverallTie(rows[i], rows[index], formatValue)) break;
      rank = i + 1;
    }
    return rank;
  }

function pureTimeAttackItemMinutes(item){
 const hasPoints=item?.points!==undefined&&item?.points!==null&&Number.isFinite(Number(item.points)),raw=hasPoints?Math.max(0,Number(item.points)):Math.max(0,Number(item?.seconds)||0);
 const count=Math.max(0,Number(item?.count)||1);
 const unit=String(item?.unit||item?.timeUnit||'').toLowerCase();
 return (unit==='minute'||unit==='minutes'||unit==='min'?raw:raw/60)*count;
}

  // Same manual-entry precision on Main, Marshal and offline paper entry.
  function parseManualDuration(value){
    const raw=String(value??'').trim();
    const p=/^(\d+):([0-5]\d):([0-5]\d)(?:\.(\d{1,3}))?$/.exec(raw)||/^(\d{2})([0-5]\d)([0-5]\d)$/.exec(raw);
    if(!p)return null;
    const ms=(Number(p[1])*3600+Number(p[2])*60+Number(p[3]))*1000+Number((p[4]||'').padEnd(3,'0'));
    return Number.isSafeInteger(ms)?ms:null;
  }
  function formatManualDuration(ms){
    const secs=Math.floor(ms/1000);
    return [Math.floor(secs/3600),Math.floor(secs/60)%60,secs%60].map(n=>String(n).padStart(2,'0')).join(':')+(ms%1000?'.'+String(ms%1000).padStart(3,'0'):'');
  }
  function singleGateDnf(formatValue,total){
    const format=normalizeFormat(formatValue);
    return !!(format&&format!=='gate_bs'&&!isSorrca(format)&&total===1);
  }
  function pointsAgainst(items){
    return (items||[]).reduce((sum,p)=>sum+(isBonusGateItem(p)?0:Math.max(0,Number(p.points??p.seconds)||0)*(Number(p.count)||1)),0);
  }
  function manualResultError(format,status,ms,cutoff,items){
    if(status==='finish'&&(!Number.isSafeInteger(ms)||ms<=0||ms>=cutoff))return 'Finish time must be greater than zero and below the SS cutoff.';
    if(status==='dns'&&items.length)return 'DNS cannot have penalties. Set all counts to zero.';
    if(status==='finish'&&isSorrca(format)&&pointOutReached(pointsAgainst(items)))return 'SORRCA point-out: select DNF.';
    return '';
  }

function legacyPenaltyPoints(name,legacyValue){const n=String(name||'').trim().toLowerCase();if(/jump\s*gate/.test(n))return 0;if(/touch/.test(n))return 15;if(/outrack|out\s*track|off[\s-]*track/.test(n))return 10;if(/gate/.test(n)||/roll[\s-]?over|rollover/.test(n))return 5;return Math.max(0,Math.round(Math.abs(Number(legacyValue)||0)))}
function normalizePenaltyList(value){if(value===null||value===undefined)return null;let items;if(Array.isArray(value))items=value;else if(typeof value==='object'){const entries=Object.entries(value);if(!entries.length)return null;if(entries.every(([k])=>/^\d+$/.test(k)))items=entries.sort((a,b)=>Number(a[0])-Number(b[0])).map(([,v])=>v);else if('ruleId' in value||'name' in value)items=[value];else items=entries.sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})).map(([,v])=>v)}else return value;const clean=items.filter(v=>v!==null&&v!==undefined);return clean.length?clean:null}
function normalizeScoringData(value){const v=value||{}, d=JSON.parse(JSON.stringify({scoringFormat:v.scoringFormat,dnfUnclearedGateMinutes:v.dnfUnclearedGateMinutes,penaltyTimeUnit:v.penaltyTimeUnit,sorrCaBonusPoints:v.sorrCaBonusPoints,penaltyRules:v.penaltyRules,penalties:v.penalties})); d.scoringFormat=normalizeFormat(d.scoringFormat); const gp=Number(d.dnfUnclearedGateMinutes);d.dnfUnclearedGateMinutes=d.dnfUnclearedGateMinutes!=null&&Number.isFinite(gp)&&gp>=0&&gp<=999?gp:8;let rawRules=d.penaltyRules;if(!Array.isArray(rawRules))rawRules=rawRules&&typeof rawRules==='object'?Object.values(rawRules):[];const flatRules=[];const flattenRule=item=>{if(Array.isArray(item)){item.forEach(flattenRule);return}if(item&&typeof item==='object'){if(typeof item.name==='string'){flatRules.push(item);return}Object.values(item).forEach(flattenRule)}};rawRules.forEach(flattenRule);const signedSorrcaRules=isSorrca(d.scoringFormat)&&flatRules.some(r=>String(r?.id||'')==='sorrcca-progress');const cleanRules=[],seenNames=new Set(),seenIds=new Set();let legacyIndex=0;for(const r of flatRules){const name=String(r.name||'').trim();if(!name)continue;const id=String(r.id||('legacy-rule-'+(++legacyIndex)));const nameKey=name.toLowerCase(),idKey=id.toLowerCase();if(seenNames.has(nameKey)||seenIds.has(idKey))continue;seenNames.add(nameKey);seenIds.add(idKey);const clean={...r,id,name,points:Number.isFinite(Number(r.points))?(signedSorrcaRules?Number(r.points):Math.max(0,Number(r.points))):legacyPenaltyPoints(name,r.seconds)};delete clean.seconds;cleanRules.push(clean)}d.penaltyRules=cleanRules;const bonusConfig=Number(d.sorrCaBonusPoints);d.sorrCaBonusPoints=Number.isInteger(bonusConfig)&&bonusConfig>=-9999&&bonusConfig<=0?bonusConfig:-5;if(!d.penalties||typeof d.penalties!=='object')d.penalties={};for(const driverId of Object.keys(d.penalties)){const byStage=d.penalties[driverId];if(!byStage||typeof byStage!=='object'){delete d.penalties[driverId];continue}for(const stageKey of Object.keys(byStage)){const items=byStage[stageKey];byStage[stageKey]=(normalizePenaltyList(items)||[]).filter(p=>p&&typeof p==='object').map(p=>{
 if(isPureTimeAttack(d.scoringFormat)&&p.points==null&&p.seconds!=null)return {...p,points:Number(p.seconds),unit:'seconds'};
 const matched=cleanRules.find(rule=>String(rule.id)===String(p.ruleId)||String(rule.name||'').trim().toLowerCase()===String(p.name||'').trim().toLowerCase());const standardLegacy=/^(touch|special gate|outrack|roll over|rollover|jump gate)$/i.test(String(p.name||'').trim());const points=Number.isFinite(Number(p.points))?(signedSorrcaRules?Number(p.points):Math.max(0,Number(p.points))):(standardLegacy?legacyPenaltyPoints(p.name,p.seconds):(matched?Number(matched.points)||0:legacyPenaltyPoints(p.name,p.seconds)));const migrated={...p,points};delete migrated.seconds;return migrated})}}return {scoringFormat:d.scoringFormat,dnfUnclearedGateMinutes:d.dnfUnclearedGateMinutes,penaltyTimeUnit:String(d.penaltyTimeUnit||""),sorrCaBonusPoints:d.sorrCaBonusPoints,penaltyRules:d.penaltyRules,penalties:d.penalties}}
  root.BS28_SCORING = Object.freeze({
    parseManualDuration,formatManualDuration,singleGateDnf,pointsAgainst,manualResultError,normalizeScoringData,
    pureTimeAttackItemMinutes,
    formats: FORMATS,
    positionPoints: POSITION_POINTS,
    bonusGateRuleId: BONUS_GATE_RULE_ID,
    normalizeFormat,
    formatLabel,
    isSorrca,
    isPureTimeAttack,
    pointsForPlace,
    modifiedDnfBase,
    isBonusGateItem,
    bonusGateCount,
    pointOutThreshold: POINT_OUT_THRESHOLD,
    pointOutReached,
    scoreStage,
    statusPriority,
    compareOverall,
    compareStage,
    sameOverallTie,
    overallRank
  });
})(typeof window !== 'undefined' ? window : globalThis);
