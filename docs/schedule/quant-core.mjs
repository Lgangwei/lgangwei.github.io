import {dayDistance, hkToday, plusDays, safeHubURL, weekday} from './schedule-core.mjs';

const recordFields = {
  focus: ['title'],
  log: ['output', 'blocker'],
  attempt: ['course', 'attemptKind', 'correct', 'total'],
  experiment: [
    'question', 'version', 'samples', 'budget', 'budgetUnit', 'sampleSet', 'conclusion', 'region',
    'graspCorrect', 'graspTotal', 'contactCorrect', 'contactTotal', 'steps',
  ],
  opportunity: ['track', 'title', 'match', 'stage', 'next', 'followUp'],
  finance: ['kind', 'currency', 'amount', 'title', 'monthlyExpense', 'paid'],
  energy: ['kind', 'minutes', 'start', 'end'],
  review: ['increase', 'maintain', 'pause'],
};
const sharedFields = ['id', 'type', 'date', 'eventId', 'evidence'];
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function isObject(value) {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isDay(value) {
  if (typeof value !== 'string' || !dayPattern.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const requiredText = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const optionalText = (value, limit) => value == null || typeof value === 'string' && value.length <= limit;
const count = (value, min = 0, max = 1e12) => Number.isSafeInteger(value) && value >= min && value <= max;
const nonNegativeNumber = value => Number.isFinite(value) && value >= 0 && value <= 1e12;
const cents = value => Math.round(value * 100);
const money = value => nonNegativeNumber(value) && value <= 1e9 && Math.abs(cents(value) / 100 - value) < 1e-9;
const ratioPair = (correct, total) => correct == null && total == null || count(total, 1) && count(correct, 0, total);

export function safeEvidenceURL(value) {
  return typeof value === 'string' && value.length <= 2000 ? safeHubURL(value.trim()) : '';
}

function validEnergy(record) {
  const hasClock = record.start != null && record.start !== '' || record.end != null && record.end !== '';
  if (record.kind === 'deep') {
    if (hasClock) {
      return typeof record.start === 'string' && timePattern.test(record.start)
        && typeof record.end === 'string' && timePattern.test(record.end)
        && record.end > record.start && (record.minutes == null || count(record.minutes, 1, 1440));
    }
    return count(record.minutes, 1, 1440);
  }
  if (hasClock) return false;
  if (record.kind === 'sleep') return count(record.minutes, 0, 1440);
  return record.kind === 'exercise' && (record.minutes == null || count(record.minutes, 1, 1440));
}

export function validateQuantRecord(record) {
  if (!isObject(record)
    || typeof record.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,159}$/.test(record.id)
    || ['constructor', 'prototype'].includes(record.id)
    || typeof record.type !== 'string' || !Object.hasOwn(recordFields, record.type) || !isDay(record.date)
    || !optionalText(record.eventId, 180)
    || record.evidence != null && record.evidence !== '' && !safeEvidenceURL(record.evidence)) return false;
  const fields = new Set([...sharedFields, ...recordFields[record.type]]);
  if (Object.keys(record).some(key => !fields.has(key))) return false;

  switch (record.type) {
    case 'focus':
      return requiredText(record.title, 160);
    case 'log':
      return optionalText(record.output, 1200) && optionalText(record.blocker, 1200)
        && (requiredText(record.output, 1200) || requiredText(record.blocker, 1200));
    case 'attempt':
      return requiredText(record.course, 80) && ['first', 'retest'].includes(record.attemptKind)
        && count(record.total, 1, 100000) && count(record.correct, 0, record.total);
    case 'experiment':
      return requiredText(record.question, 300) && requiredText(record.version, 120)
        && count(record.samples) && nonNegativeNumber(record.budget) && requiredText(record.budgetUnit, 60)
        && optionalText(record.sampleSet, 200) && optionalText(record.conclusion, 1800)
        && optionalText(record.region, 140) && (record.steps == null || count(record.steps))
        && ratioPair(record.graspCorrect, record.graspTotal) && ratioPair(record.contactCorrect, record.contactTotal);
    case 'opportunity':
      return ['ra', 'phd', 'job'].includes(record.track) && requiredText(record.title, 160)
        && requiredText(record.match, 1200) && requiredText(record.stage, 80) && requiredText(record.next, 1200)
        && (record.followUp == null || record.followUp === '' || isDay(record.followUp));
    case 'finance':
      return ['income', 'expense', 'balance', 'repayment'].includes(record.kind)
        && ['HKD', 'RMB'].includes(record.currency) && money(record.amount) && optionalText(record.title, 160)
        && (record.monthlyExpense == null || record.kind === 'balance' && money(record.monthlyExpense))
        && (record.paid == null || record.kind === 'repayment' && typeof record.paid === 'boolean');
    case 'energy':
      return validEnergy(record);
    case 'review':
      return ['increase', 'maintain', 'pause'].every(key => optionalText(record[key], 1200));
    default:
      return false;
  }
}

export function normalizeQuant(value) {
  if (value === undefined) return {version: 1, records: {}};
  if (!isObject(value) || value.version !== 1 || !isObject(value.records)
    || Object.keys(value).some(key => key !== 'version' && key !== 'records')
    || Object.entries(value.records).some(([id, record]) => id !== record?.id || !validateQuantRecord(record))) {
    throw Error('看板数据格式不正确。');
  }
  return structuredClone(value);
}

export function compareExperiments(a, b) {
  const reasons = [];
  if (!count(a?.samples, 1) || !count(b?.samples, 1)) reasons.push('样本数未确认');
  else if (a.samples !== b.samples) reasons.push('样本数不同');
  const firstSet = typeof a?.sampleSet === 'string' ? a.sampleSet.trim() : '';
  const secondSet = typeof b?.sampleSet === 'string' ? b.sampleSet.trim() : '';
  if (!firstSet || !secondSet) reasons.push('样本集未确认');
  else if (firstSet !== secondSet) reasons.push('样本集不同');
  const firstBudgetUnit = typeof a?.budgetUnit === 'string' ? a.budgetUnit.trim() : '';
  const secondBudgetUnit = typeof b?.budgetUnit === 'string' ? b.budgetUnit.trim() : '';
  if (!nonNegativeNumber(a?.budget) || !nonNegativeNumber(b?.budget) || !firstBudgetUnit || !secondBudgetUnit) {
    reasons.push('预算或单位未确认');
  } else if (a.budget !== b.budget || firstBudgetUnit !== secondBudgetUnit) {
    reasons.push('预算或单位不同');
  }
  const comparable = reasons.length === 0;
  const firstRegion = typeof a?.region === 'string' ? a.region.trim() : '';
  const secondRegion = typeof b?.region === 'string' ? b.region.trim() : '';
  const contactReason = !firstRegion || !secondRegion ? '接触区域未确认'
    : firstRegion !== secondRegion ? '指定接触区域不同' : null;
  return {comparable, reasons, contactComparable: comparable && !contactReason, contactReason};
}

function sumAttempts(records, kind) {
  const results = records.filter(record => record.attemptKind === kind);
  if (!results.length) return null;
  return results.reduce((ratio, record) => ({
    correct: ratio.correct + record.correct,
    total: ratio.total + record.total,
  }), {correct: 0, total: 0});
}

function attemptStats(records) {
  return {first: sumAttempts(records, 'first'), retest: sumAttempts(records, 'retest')};
}

function sumMoney(rows) {
  if (!rows.length) return null;
  return rows.reduce((sum, row) => sum + cents(row.amount), 0) / 100;
}

function cashFlow(records) {
  const income = sumMoney(records.filter(record => record.kind === 'income'));
  const expense = sumMoney(records.filter(record => record.kind === 'expense'));
  return {income, expense, net: income == null || expense == null ? null : (cents(income) - cents(expense)) / 100};
}

function summarizeFinance(records, today, resolveDate) {
  const recorded = records.filter(record => record.date <= today);
  const month = today.slice(0, 7);
  const previousMonth = plusDays(month + '-01', -1).slice(0, 7);
  const cash = recorded.find(record => record.kind === 'balance');
  const previousExpenses = sumMoney(recorded.filter(record => record.kind === 'expense' && record.date.startsWith(previousMonth)));
  const runwayExpense = cash?.monthlyExpense ?? previousExpenses;
  const runwayBasis = cash?.monthlyExpense != null ? 'explicit' : previousExpenses != null ? 'previous-month' : null;
  const allRepayments = records.filter(record => record.kind === 'repayment');
  const repayments = allRepayments.filter(record => !record.paid)
    .map(record => ({...record, scheduledDate: resolveDate(record, record.date)}))
    .sort((a, b) => (a.scheduledDate || '').localeCompare(b.scheduledDate || '') || a.id.localeCompare(b.id));
  return {
    ...cashFlow(recorded.filter(record => record.date.startsWith(month))),
    cash: cash?.amount ?? null,
    runway: cash && runwayExpense > 0 ? cash.amount / runwayExpense : null,
    runwayExpense,
    runwayBasis,
    due: allRepayments.length ? sumMoney(repayments) ?? 0 : null,
    repayments,
  };
}

function minuteOfDay(value) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function summarizeEnergy(records) {
  const sleep = records.filter(record => record.kind === 'sleep');
  const sleepByDay = new Map();
  for (const record of sleep) sleepByDay.set(record.date, (sleepByDay.get(record.date) || 0) + record.minutes);
  const days = [...sleepByDay.values()];
  const exercise = records.filter(record => record.kind === 'exercise');
  const deepSessions = records.filter(record => record.kind === 'deep').map(record => ({
    ...record,
    minutes: record.start && record.end ? minuteOfDay(record.end) - minuteOfDay(record.start) : record.minutes,
  }));
  return {
    sleepAverageMinutes: days.length ? days.reduce((sum, minutes) => sum + minutes, 0) / days.length : null,
    sleepDays: days.length || null,
    exerciseCount: exercise.length || null,
    deepSessions: deepSessions.length ? deepSessions : null,
  };
}

function completionDay(value) {
  if (isDay(value)) return value;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const timestamp = new Date(value);
  return Number.isFinite(timestamp.getTime()) ? hkToday(timestamp) : null;
}

function collectEvidence(records, events) {
  const links = new Map();
  for (const record of records) {
    const url = safeEvidenceURL(record.evidence);
    if (url) links.set(url, {url, label: record.title || record.question || record.course || '看板记录'});
  }
  for (const event of events) {
    const url = safeEvidenceURL(event.source?.url);
    if (url && !links.has(url)) links.set(url, {url, label: event.title || '日程来源'});
  }
  return [...links.values()];
}

export function summarizeQuant(recordsObject, events, today = hkToday()) {
  if (!isDay(today)) throw Error('统计日期无效。');
  const weekStart = plusDays(today, -((weekday(today) + 6) % 7));
  const weekEnd = plusDays(weekStart, 6);
  const rollingStart = plusDays(today, -6);
  const followingWeekEnd = plusDays(today, 6);
  const orderedRecords = Object.values(recordsObject || {})
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const recordsByType = type => orderedRecords.filter(record => record.type === type);
  const scheduledEvents = events.filter(event => !event.deleted)
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')
      || (a.start || '99:99').localeCompare(b.start || '99:99'));
  const eventsById = new Map(scheduledEvents.map(event => [event.id, event]));
  const resolveDate = (record, fallback) => {
    const event = eventsById.get(record.eventId);
    return event ? event.date || null : fallback || null;
  };
  const todayEvents = scheduledEvents.filter(event => event.date === today);
  const upcoming = scheduledEvents.filter(event => !event.completed && !event.optional);
  const deadlines = upcoming.filter(event => (event.category === 'exam' || event.isDeadline)
    && event.date >= today && event.date <= followingWeekEnd);
  const exams = upcoming.filter(event => event.category === 'exam' && (!event.date || event.date >= today))
    .map(event => ({...event, daysUntil: event.date ? dayDistance(today, event.date) : null}));
  const attempts = recordsByType('attempt').filter(record => record.date <= today);
  const experiments = recordsByType('experiment').filter(record => record.date <= today);
  const opportunities = recordsByType('opportunity').map(record => ({
    ...record,
    scheduledDate: resolveDate(record, record.followUp),
  }));
  const moneyRecords = recordsByType('finance');
  const energyRecords = recordsByType('energy');
  const inThisWeek = date => !!date && date >= weekStart && date <= weekEnd;
  const inWeekSoFar = date => inThisWeek(date) && date <= today;
  const actualWeekRecords = orderedRecords.filter(record => inWeekSoFar(record.date));
  const weeklyScheduled = upcoming.filter(event => inThisWeek(event.date));
  const weeklyCompleted = scheduledEvents.filter(event => event.completed && inWeekSoFar(completionDay(event.completedAt)));
  const weekAttempts = attempts.filter(record => inWeekSoFar(record.date));

  return {
    today, weekStart, weekEnd, todayEvents, deadlines, exams,
    focus: recordsByType('focus').find(record => record.date === today) || null,
    logs: recordsByType('log').filter(record => record.date === today),
    attempts: attemptStats(attempts), experiments, opportunities,
    finance: {
      HKD: summarizeFinance(moneyRecords.filter(record => record.currency === 'HKD'), today, resolveDate),
      RMB: summarizeFinance(moneyRecords.filter(record => record.currency === 'RMB'), today, resolveDate),
    },
    energy: summarizeEnergy(energyRecords.filter(record => record.date >= rollingStart && record.date <= today)),
    review: recordsByType('review').find(record => record.date === weekStart) || null,
    weekly: {
      logs: recordsByType('log').filter(record => inWeekSoFar(record.date)),
      attempts: weekAttempts,
      attemptStats: attemptStats(weekAttempts),
      experiments: experiments.filter(record => inWeekSoFar(record.date)),
      opportunities: opportunities.filter(record => inWeekSoFar(record.date) || inThisWeek(record.scheduledDate)),
      finance: {
        HKD: cashFlow(moneyRecords.filter(record => record.currency === 'HKD' && inWeekSoFar(record.date))),
        RMB: cashFlow(moneyRecords.filter(record => record.currency === 'RMB' && inWeekSoFar(record.date))),
      },
      energy: summarizeEnergy(energyRecords.filter(record => inWeekSoFar(record.date))),
      evidence: collectEvidence(actualWeekRecords, [...weeklyScheduled, ...weeklyCompleted]),
      scheduled: weeklyScheduled,
      completed: weeklyCompleted,
    },
  };
}
