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
  root.BS28_SCORING = Object.freeze({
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
