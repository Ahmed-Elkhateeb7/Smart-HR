import {
  AttendanceAuditAnomaly,
  AttendanceAuditResult,
  AttendanceRecord,
  AttendanceStatus,
  CompanySettings,
  Employee,
  Shift,
} from '../types';
import { initialCompanySettings, initialShifts } from '../data/initialData';

export type ShiftKind = 1 | 2 | 3 | 'friday_1' | 'friday_2';

export interface ResolvedAttendanceSettings {
  checkInGraceMinutes: number;
  earlyLeaveGraceMinutes: number;
  delayCalculationMode: 'from_shift_start' | 'after_grace';
  duplicatePunchWindowMinutes: number;
  halfDayMode: 'less_than_half_shift' | 'delay_plus_early_threshold';
  halfDayDelayThresholdMinutes: number;
  overtimeMinMinutes: number;
  overtimeRoundingMinutes: 0 | 15 | 30;
  requireFullShiftForOvertime: boolean;
  largeOvertimeAlertHours: number;
  autoCreditUnreviewedLargeOvertime: boolean;
  fridayOvertimeMode: 'all_hours_friday_ot' | 'split_8h_plus_4h' | 'day_plus_ot';
  fridayBaseHours: number;
  fridayOvertimeRate: number;
  fridayFlatRate: number;
  fridayNightSplitAtMidnight: boolean;
  shift3FridayRule: 'review' | 'allow_friday_1' | 'allow_friday_2' | 'disallow';
  defaultAnchorWeekDate: string;
  nightStartHour: number;
  nightEndHour: number;
}

export interface RawPunchEvent {
  dtMs: number;
  dateStr: string;
  timeStr: string;
  punchType?: 'in' | 'out';
  sourceNote?: string;
}

export interface MonthlyEmployeeAttendanceSummary {
  canonicalKey: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  month: string;
  attendedDays: number;
  incompleteDays: number;
  absentDays: number;
  halfDaysCount: number;
  totalDelayMinutes: number;
  totalEarlyLeaveMinutes: number;
  totalActualWorkedHours: number;
  totalRegularOvertimeHours: number;
  totalDayOvertimeHours: number;
  totalNightOvertimeHours: number;
  totalFridayOvertimeHours: number;
  fridayDaysCount: number;
  reviewAlertsCount: number;
}

const ARABIC_DAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

const EXEMPT_STATUSES = new Set<AttendanceStatus>([
  'absent',
  'leave',
  'sick_leave',
  'casual_leave',
  'annual_leave',
  'work_injury',
  'mission',
]);

const CYCLE_ORDER: (1 | 2 | 3)[] = [3, 2, 1];

export function resolveAttendanceSettings(
  settings?: Partial<CompanySettings>
): ResolvedAttendanceSettings {
  const s = settings || {};
  const roundingRaw = Number(s.overtimeRoundingMinutes ?? initialCompanySettings.overtimeRoundingMinutes ?? 15);
  const rounding: 0 | 15 | 30 = roundingRaw === 30 ? 30 : roundingRaw === 0 ? 0 : 15;

  return {
    checkInGraceMinutes: Math.max(0, Number(s.checkInGraceMinutes ?? initialCompanySettings.checkInGraceMinutes ?? 30)),
    earlyLeaveGraceMinutes: Math.max(0, Number(s.earlyLeaveGraceMinutes ?? initialCompanySettings.earlyLeaveGraceMinutes ?? 5)),
    delayCalculationMode:
      s.delayCalculationMode === 'after_grace' ? 'after_grace' : 'from_shift_start',
    duplicatePunchWindowMinutes: Math.max(
      1,
      Number(s.duplicatePunchWindowMinutes ?? initialCompanySettings.duplicatePunchWindowMinutes ?? 5)
    ),
    halfDayMode:
      s.halfDayMode === 'delay_plus_early_threshold'
        ? 'delay_plus_early_threshold'
        : 'less_than_half_shift',
    halfDayDelayThresholdMinutes: Math.max(
      15,
      Number(s.halfDayDelayThresholdMinutes ?? initialCompanySettings.halfDayDelayThresholdMinutes ?? 120)
    ),
    overtimeMinMinutes: Math.max(
      0,
      Number(s.overtimeMinMinutes ?? initialCompanySettings.overtimeMinMinutes ?? 30)
    ),
    overtimeRoundingMinutes: rounding,
    requireFullShiftForOvertime:
      s.requireFullShiftForOvertime ?? initialCompanySettings.requireFullShiftForOvertime ?? true,
    largeOvertimeAlertHours: Math.max(
      1,
      Number(s.largeOvertimeAlertHours ?? initialCompanySettings.largeOvertimeAlertHours ?? 4)
    ),
    autoCreditUnreviewedLargeOvertime:
      s.autoCreditUnreviewedLargeOvertime ??
      initialCompanySettings.autoCreditUnreviewedLargeOvertime ??
      false,
    fridayOvertimeMode:
      s.fridayOvertimeMode === 'split_8h_plus_4h' || s.fridayOvertimeMode === 'day_plus_ot'
        ? s.fridayOvertimeMode
        : 'all_hours_friday_ot',
    fridayBaseHours: Math.max(0, Number(s.fridayBaseHours ?? initialCompanySettings.fridayBaseHours ?? 8)),
    fridayOvertimeRate: Math.max(
      0.5,
      Number(s.fridayOvertimeRate ?? initialCompanySettings.fridayOvertimeRate ?? 2.0)
    ),
    fridayFlatRate: Math.max(
      0,
      Number(s.fridayFlatRate ?? initialCompanySettings.fridayFlatRate ?? 0)
    ),
    fridayNightSplitAtMidnight:
      s.fridayNightSplitAtMidnight ?? initialCompanySettings.fridayNightSplitAtMidnight ?? false,
    shift3FridayRule:
      s.shift3FridayRule === 'allow_friday_1' ||
      s.shift3FridayRule === 'allow_friday_2' ||
      s.shift3FridayRule === 'disallow'
        ? s.shift3FridayRule
        : 'review',
    defaultAnchorWeekDate:
      s.defaultAnchorWeekDate || initialCompanySettings.defaultAnchorWeekDate || '2026-01-03',
    nightStartHour: Number(s.nightStartHour ?? initialCompanySettings.nightStartHour ?? 20),
    nightEndHour: Number(s.nightEndHour ?? initialCompanySettings.nightEndHour ?? 6),
  };
}

export function parseYMDLocal(dateStr?: string): { y: number; m: number; d: number; date: Date; utcMs: number } | null {
  if (!dateStr) return null;
  const match = String(dateStr).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return null;
  const y = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const d = parseInt(match[3], 10);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return { y, m, d, date: dt, utcMs: Date.UTC(y, m - 1, d) };
}

export function formatYMDFromUTC(utcMs: number): string {
  const dt = new Date(utcMs);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysYMD(dateStr: string, days: number): string {
  const parsed = parseYMDLocal(dateStr);
  if (!parsed) return dateStr;
  return formatYMDFromUTC(parsed.utcMs + days * 86400000);
}

export function getArabicDayName(dateStr?: string): string {
  const parsed = parseYMDLocal(dateStr);
  if (!parsed) return '';
  return ARABIC_DAYS[parsed.date.getDay()];
}

export function isFridayDate(dateStr?: string): boolean {
  const parsed = parseYMDLocal(dateStr);
  return parsed !== null && parsed.date.getDay() === 5;
}

export function isSaturdayDate(dateStr?: string): boolean {
  const parsed = parseYMDLocal(dateStr);
  return parsed !== null && parsed.date.getDay() === 6;
}

/**
 * Returns the YYYY-MM-DD of the Saturday that starts the Saturday->Friday workweek containing `dateStr`.
 */
export function getSaturdayWeekStartYMD(dateStr: string): string {
  const parsed = parseYMDLocal(dateStr);
  if (!parsed) return dateStr;
  const dow = parsed.date.getDay(); // 0=Sun..5=Fri, 6=Sat
  const daysSinceSaturday = (dow + 1) % 7;
  return formatYMDFromUTC(parsed.utcMs - daysSinceSaturday * 86400000);
}

/**
 * Weekly cyclic rotation:
 * Shift 3 -> Shift 2 -> Shift 1 -> Shift 3 ...
 * Weeks run accurately from Saturday through Friday across months and years.
 */
export function calculateRotatedShiftNumber(
  anchorShiftNumber: 1 | 2 | 3,
  anchorWeekDate: string,
  targetDate: string
): 1 | 2 | 3 {
  const anchorSat = parseYMDLocal(getSaturdayWeekStartYMD(anchorWeekDate));
  const targetSat = parseYMDLocal(getSaturdayWeekStartYMD(targetDate));
  if (!anchorSat || !targetSat) return anchorShiftNumber;

  const elapsedWeeks = Math.round((targetSat.utcMs - anchorSat.utcMs) / (7 * 86400000));
  const startIndex = CYCLE_ORDER.indexOf(anchorShiftNumber);
  const idx = startIndex === -1 ? 0 : startIndex;
  const rotatedIndex = (((idx + elapsedWeeks) % 3) + 3) % 3;
  return CYCLE_ORDER[rotatedIndex];
}

export function parseTimeToMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const trimmed = String(timeStr).trim();
  if (!trimmed || trimmed === '-') return null;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function circularMinuteDistance(m1: number, m2: number): number {
  const diff = Math.abs(m1 - m2);
  return Math.min(diff, 1440 - diff);
}

export function roundToQuarterOrHalf(minutes: number, step: 0 | 15 | 30): number {
  if (minutes <= 0) return 0;
  if (step === 0) return Math.round(minutes);
  return Math.round(minutes / step) * step;
}

export function classifyShift(shift?: Shift): ShiftKind | 'other' {
  if (!shift) return 'other';
  const id = (shift.id || '').toLowerCase();
  const name = (shift.name || '').trim();
  const start = parseTimeToMinutes(shift.startTime);
  const isFridayOnly =
    Array.isArray(shift.activeDays) &&
    shift.activeDays.includes('الجمعة') &&
    shift.activeDays.length <= 2;

  if (isFridayOnly || name.includes('جمعة') || name.includes('الجمعة') || id === 'sh-4' || id === 'sh-5') {
    if (id === 'sh-5' || name.includes('صباح') || (start !== null && start >= 5 * 60 && start <= 13 * 60)) {
      return 'friday_1';
    }
    return 'friday_2';
  }

  if (id === 'sh-1' || name.includes('الأولى') || name.includes('الصباحية') || shift.type === 'morning') {
    return 1;
  }
  if (
    id === 'sh-2' ||
    name.includes('التانية') ||
    name.includes('الثانية') ||
    name.includes('المسائية') ||
    shift.type === 'evening'
  ) {
    return 2;
  }
  if (
    id === 'sh-3' ||
    name.includes('التالتة') ||
    name.includes('الثالثة') ||
    name.includes('الليل') ||
    shift.type === 'night'
  ) {
    return 3;
  }

  if (start !== null) {
    if (start >= 5 * 60 && start < 12 * 60) return 1;
    if (start >= 12 * 60 && start < 20 * 60) return 2;
    return 3;
  }
  return 'other';
}

const FALLBACK_SHIFTS_BY_KIND: Record<ShiftKind, Shift> = {
  1: {
    id: 'sh-1',
    name: 'الوردية الصباحية الأساسية',
    type: 'morning',
    startTime: '08:00',
    endTime: '16:00',
    gracePeriodMinutes: 30,
    workingHours: 8,
    activeDays: ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'],
  },
  2: {
    id: 'sh-2',
    name: 'الوردية التانية',
    type: 'evening',
    startTime: '16:00',
    endTime: '23:00',
    gracePeriodMinutes: 30,
    workingHours: 7,
    activeDays: ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'],
  },
  3: {
    id: 'sh-3',
    name: 'الوردية التالتة',
    type: 'night',
    startTime: '23:00',
    endTime: '08:00',
    gracePeriodMinutes: 30,
    workingHours: 9,
    activeDays: ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'],
  },
  friday_1: {
    id: 'sh-5',
    name: 'وردية جمعة صباحية',
    type: 'morning',
    startTime: '08:00',
    endTime: '20:00',
    gracePeriodMinutes: 30,
    workingHours: 12,
    activeDays: ['الجمعة'],
  },
  friday_2: {
    id: 'sh-4',
    name: 'وردية جمعة مسائية',
    type: 'night',
    startTime: '20:00',
    endTime: '08:00',
    gracePeriodMinutes: 30,
    workingHours: 12,
    activeDays: ['الجمعة'],
  },
};

export function findShiftByKind(shifts: Shift[] = [], kind: ShiftKind): Shift {
  const source = shifts.length > 0 ? shifts : initialShifts;
  const matched = source.find((s) => classifyShift(s) === kind);
  return matched || FALLBACK_SHIFTS_BY_KIND[kind];
}

export function getRegularShifts(shifts: Shift[] = []): Shift[] {
  return [1, 2, 3].map((k) => findShiftByKind(shifts, k as 1 | 2 | 3));
}

export function getFridayShifts(shifts: Shift[] = []): Shift[] {
  return [
    findShiftByKind(shifts, 'friday_1'),
    findShiftByKind(shifts, 'friday_2'),
  ];
}

export function findClosestShiftByTime(timeStr: string, candidateShifts: Shift[]): Shift {
  const mins = parseTimeToMinutes(timeStr);
  if (mins === null || candidateShifts.length === 0) {
    return candidateShifts[0] || FALLBACK_SHIFTS_BY_KIND[1];
  }
  let best = candidateShifts[0];
  let bestDist = Infinity;
  for (const s of candidateShifts) {
    const startMins = parseTimeToMinutes(s.startTime);
    if (startMins === null) continue;
    const dist = circularMinuteDistance(mins, startMins);
    if (dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }
  return best;
}

function stripEmpPrefix(val?: string): string {
  return String(val || '')
    .replace(/[\uFFFD\?]/g, '')
    .trim()
    .replace(/^(emp-dat-|emp-xls-|emp-bio-|emp-|DAT-)/i, '');
}

export function matchEmployeeForRecord(
  employeeId?: string,
  employeeName?: string,
  employees: Employee[] = []
): Employee | undefined {
  if (!employees || employees.length === 0) return undefined;
  const cleanId = (employeeId || '').replace(/[\uFFFD\?]/g, '').trim();
  const strippedId = stripEmpPrefix(cleanId);
  const strippedNoZero = strippedId.replace(/^0+/, '');
  const rawNum = parseInt(strippedId.replace(/\D/g, ''), 10);

  if (cleanId) {
    const found = employees.find((e) => {
      if (!e) return false;
      const eId = (e.id || '').trim();
      const eCode = (e.employeeCode || '').trim();
      const eIqama = (e.iqamaOrIdNumber || '').trim();
      if (
        eId === cleanId ||
        eCode === cleanId ||
        eIqama === cleanId ||
        (strippedId && (eId === strippedId || eCode === strippedId || eIqama === strippedId))
      ) {
        return true;
      }
      const eCodeNoZero = stripEmpPrefix(eCode).replace(/^0+/, '');
      if (strippedNoZero && eCodeNoZero && strippedNoZero === eCodeNoZero) {
        return true;
      }
      const eCodeNum = parseInt(eCode.replace(/\D/g, ''), 10);
      const eIdNum = parseInt(eId.replace(/\D/g, ''), 10);
      if (
        !isNaN(rawNum) &&
        rawNum > 0 &&
        ((!isNaN(eCodeNum) && rawNum === eCodeNum) || (!isNaN(eIdNum) && rawNum === eIdNum))
      ) {
        return true;
      }
      return false;
    });
    if (found) return found;
  }

  const cleanName = (employeeName || '').replace(/[\uFFFD\?]/g, '').trim();
  if (cleanName.length >= 2 && !cleanName.startsWith('موظف بصمة رقم')) {
    return employees.find((e) => (e.name || '').trim() === cleanName);
  }
  return undefined;
}

export function getExpectedRegularShiftForEmployeeDate(
  employee: Employee | undefined,
  dateStr: string,
  settings: ResolvedAttendanceSettings,
  inferredWeekShiftMap?: Map<string, 1 | 2 | 3>
): { shiftNum: 1 | 2 | 3 | null; isInferred: boolean } {
  if (employee?.anchorShiftNumber) {
    const anchorDate = employee.anchorWeekDate || settings.defaultAnchorWeekDate;
    return {
      shiftNum: calculateRotatedShiftNumber(employee.anchorShiftNumber, anchorDate, dateStr),
      isInferred: false,
    };
  }
  if (inferredWeekShiftMap) {
    const weekSat = getSaturdayWeekStartYMD(dateStr);
    const inferred = inferredWeekShiftMap.get(weekSat);
    if (inferred) {
      return { shiftNum: inferred, isInferred: true };
    }
  }
  return { shiftNum: null, isInferred: true };
}

/**
 * Deduplicate rapid punches (< duplicatePunchWindowMinutes, default 5 mins).
 * Critical rules:
 * 1. Deterministic tie-breaker: at the exact same timestamp, sort 'out' BEFORE 'in'
 *    so a back-to-back shift handoff (e.g. Friday night 08:00 OUT + Saturday morning 08:00 IN)
 *    closes the previous shift before opening the next one.
 * 2. NEVER deduplicate opposite punch types ('out' vs 'in') within the burst window —
 *    they represent a legitimate shift turnaround, not a double-tap.
 */
export function deduplicatePunches(
  punches: RawPunchEvent[],
  windowMinutes: number = 5
): { punches: (RawPunchEvent & { duplicatesRemovedHere: number })[]; totalRemoved: number } {
  if (!punches || punches.length === 0) return { punches: [], totalRemoved: 0 };

  const typePriority = (t?: 'in' | 'out') => (t === 'out' ? 0 : t === 'in' ? 2 : 1);
  const sorted = [...punches].sort((a, b) => {
    if (a.dtMs !== b.dtMs) return a.dtMs - b.dtMs;
    return typePriority(a.punchType) - typePriority(b.punchType);
  });

  const kept: (RawPunchEvent & { duplicatesRemovedHere: number })[] = [];
  let totalRemoved = 0;

  for (const p of sorted) {
    if (kept.length === 0) {
      kept.push({ ...p, duplicatesRemovedHere: 0 });
      continue;
    }
    const last = kept[kept.length - 1];
    const diffMins = (p.dtMs - last.dtMs) / 60000;
    const isOppositeType =
      last.punchType !== undefined &&
      p.punchType !== undefined &&
      last.punchType !== p.punchType;

    if (diffMins < windowMinutes && !isOppositeType) {
      last.duplicatesRemovedHere += 1;
      totalRemoved += 1;
      // Preserve explicit punchType hint if first lacked it
      if (!last.punchType && p.punchType) {
        last.punchType = p.punchType;
      }
    } else {
      kept.push({ ...p, duplicatesRemovedHere: 0 });
    }
  }

  return { punches: kept, totalRemoved };
}

/**
 * Infer regular weekly shift (1 | 2 | 3) per Saturday-Friday week when employee has no Anchor Shift.
 * Uses the earliest regular-day punch in the week (or Friday if no regular days exist).
 */
export function buildInferredWeekShiftsFromPunches(
  punches: RawPunchEvent[],
  shifts: Shift[]
): Map<string, 1 | 2 | 3> {
  const result = new Map<string, 1 | 2 | 3>();
  const regShifts = getRegularShifts(shifts);
  const byWeek = new Map<string, RawPunchEvent[]>();

  for (const p of punches) {
    if (p.punchType === 'out') continue;
    const sat = getSaturdayWeekStartYMD(p.dateStr);
    if (!byWeek.has(sat)) byWeek.set(sat, []);
    byWeek.get(sat)!.push(p);
  }

  byWeek.forEach((weekPunches, sat) => {
    const sorted = [...weekPunches].sort((a, b) => a.dtMs - b.dtMs);
    const firstRegular = sorted.find((p) => !isFridayDate(p.dateStr));
    if (firstRegular) {
      // Skip early Saturday morning (< 11:00) if it could be Friday Shift 2 checkout when there's also a later Saturday punch
      const regularCandidates = sorted.filter((p) => !isFridayDate(p.dateStr));
      let samplePunch = regularCandidates[0];
      if (
        isSaturdayDate(samplePunch.dateStr) &&
        (parseTimeToMinutes(samplePunch.timeStr) ?? 0) < 11 * 60 &&
        regularCandidates.length > 1 &&
        regularCandidates[1].dateStr === samplePunch.dateStr
      ) {
        // Likely 08:00 was prev Friday checkout and second punch is Saturday check-in
        samplePunch = regularCandidates[1];
      }
      const closest = findClosestShiftByTime(samplePunch.timeStr, regShifts);
      const kind = classifyShift(closest);
      if (kind === 1 || kind === 2 || kind === 3) {
        result.set(sat, kind);
      }
    } else if (sorted.length > 0) {
      // Only Friday punches present in this week: Friday 1 (08:00) implies Shift 2 week; Friday 2 (20:00) implies Shift 1 week
      const friClosest = findClosestShiftByTime(sorted[0].timeStr, getFridayShifts(shifts));
      const fKind = classifyShift(friClosest);
      result.set(sat, fKind === 'friday_1' ? 2 : 1);
    }
  });

  return result;
}

/**
 * Determine whether a punch at `p` starts a cross-midnight shift (Shift 3 or Friday Shift 2).
 */
function isCrossMidnightStartPunch(
  p: RawPunchEvent,
  expectedWeekShift: 1 | 2 | 3 | null,
  shifts: Shift[]
): boolean {
  const mins = parseTimeToMinutes(p.timeStr);
  if (mins === null) return false;
  const isFri = isFridayDate(p.dateStr);

  if (isFri) {
    // Friday Shift 2 starts at 20:00 (so evening >= 17:00, or expected Week Shift 1 -> Friday Shift 2)
    if (expectedWeekShift === 1 && mins >= 15 * 60) return true;
    const friShift = findClosestShiftByTime(p.timeStr, getFridayShifts(shifts));
    return classifyShift(friShift) === 'friday_2' && mins >= 16 * 60;
  }

  // Regular day (Sat-Thu): Shift 3 starts at 23:00 (arrival 19:30..23:59 or 00:00..02:00)
  if (expectedWeekShift === 3 && (mins >= 19 * 60 || mins <= 2 * 60)) return true;
  if (mins >= 20 * 60 + 30) return true; // Any arrival >= 20:30 on a regular day is night shift range
  const regShift = findClosestShiftByTime(p.timeStr, getRegularShifts(shifts));
  return classifyShift(regShift) === 3 && (mins >= 19 * 60 + 30 || mins <= 2 * 60);
}

/**
 * Pair deduplicated punches chronologically into daily/overnight shift AttendanceRecords.
 * Accurately handles cross-midnight Shift 3 (22:44 -> 08:02 next day) and Friday Shift 2 (19:55 Fri -> 08:00 Sat),
 * Saturday 08:00 standalone orphan checkouts, missing punches, and multiple punches in a day.
 */
export function pairEmployeePunches(
  rawPunches: RawPunchEvent[],
  employee: Employee,
  shifts: Shift[],
  rawSettings?: Partial<CompanySettings>
): AttendanceRecord[] {
  if (!rawPunches || rawPunches.length === 0) return [];
  const settings = resolveAttendanceSettings(rawSettings);

  // 1. Deduplicate rapid punches (< duplicatePunchWindowMinutes)
  const { punches: cleanPunches } = deduplicatePunches(
    rawPunches,
    settings.duplicatePunchWindowMinutes
  );

  // 2. Build inferred week shift map if employee lacks an Anchor Shift
  const inferredWeekMap = employee.anchorShiftNumber
    ? undefined
    : buildInferredWeekShiftsFromPunches(cleanPunches, shifts);

  const consumed = new Array<boolean>(cleanPunches.length).fill(false);
  const generatedRecords: AttendanceRecord[] = [];

  for (let i = 0; i < cleanPunches.length; i++) {
    if (consumed[i]) continue;
    const p = cleanPunches[i];
    const pMins = parseTimeToMinutes(p.timeStr) ?? 0;
    const pIsFriday = isFridayDate(p.dateStr);
    const pIsSaturday = isSaturdayDate(p.dateStr);
    const nextDayStr = addDaysYMD(p.dateStr, 1);

    const { shiftNum: weekShiftNum } = getExpectedRegularShiftForEmployeeDate(
      employee,
      p.dateStr,
      settings,
      inferredWeekMap
    );

    // Edge check A: Explicit 'out' punch with no preceding open check-in
    if (p.punchType === 'out') {
      consumed[i] = true;
      // Check if this explicit 'out' is early morning (<= 11:30) and belongs to previous day's Shift 3 / Friday Shift 2
      // Wait: since punches are sorted chronologically, if there HAD been a check-in yesterday night, that check-in at i'<i
      // would have ALREADY paired & consumed `p`! Reaching here means yesterday night had NO check-in!
      // Still, if it's Saturday morning ~08:00 (05:00..11:30) and Friday had Friday Shift 2 expected (prev week Shift 1),
      // attribute orphan checkout to Friday!
      let targetDate = p.dateStr;
      const extraReviewReasons: string[] = [];
      if (pIsSaturday && pMins >= 5 * 60 && pMins <= 11 * 60 + 30) {
        const fridayStr = addDaysYMD(p.dateStr, -1);
        const { shiftNum: friWeekShift } = getExpectedRegularShiftForEmployeeDate(
          employee,
          fridayStr,
          settings,
          inferredWeekMap
        );
        if (friWeekShift === 1) {
          targetDate = fridayStr;
          extraReviewReasons.push(
            'خروج صباح السبت (' + p.timeStr + ') لوردية الجمعة 2 بدون بصمة دخول ليلة الجمعة'
          );
        }
      }
      const rec = evaluateAttendanceRecord(
        {
          id: `att-dat-${employee.id}-${targetDate}`,
          employeeId: employee.id,
          employeeCode: employee.employeeCode,
          employeeName: employee.name,
          department: employee.department || 'عام',
          date: targetDate,
          checkIn: '-',
          checkOut: p.timeStr,
          delayMinutes: 0,
          earlyLeaveMinutes: 0,
          status: 'incomplete',
          shiftName: '',
          duplicatePunchesRemoved: p.duplicatesRemovedHere,
          reviewReasons: extraReviewReasons,
          notes: p.sourceNote || 'بصمة خروج بدون بصمة دخول',
        },
        employee,
        shifts,
        settings,
        { inferredWeekShiftMap: inferredWeekMap }
      );
      generatedRecords.push(rec);
      continue;
    }

    // Edge check B: Standalone Saturday morning ~08:00 punch (no punchType hint) when Friday Shift 2 checkout is expected
    // AND Saturday's expected shift is NOT Shift 1 (it is Shift 2 or Shift 3), and there's no afternoon checkout on Saturday
    if (pIsSaturday && pMins >= 5 * 60 + 30 && pMins <= 10 * 60 + 30) {
      const fridayStr = addDaysYMD(p.dateStr, -1);
      const { shiftNum: friWeekShift } = getExpectedRegularShiftForEmployeeDate(
        employee,
        fridayStr,
        settings,
        inferredWeekMap
      );
      const satEndShiftCheck = cleanPunches.some(
        (q, qIdx) =>
          qIdx > i &&
          !consumed[qIdx] &&
          q.dateStr === p.dateStr &&
          (parseTimeToMinutes(q.timeStr) ?? 0) >= 13 * 60 &&
          (parseTimeToMinutes(q.timeStr) ?? 0) <= 19 * 60
      );
      // If prev week was Shift 1 (eligible Fri Shift 2 ending Sat 08:00), and Sat expected shift is Shift 2 or Shift 3 (NOT Shift 1),
      // and there is no Saturday daytime checkout at 13:00..19:00 -> Sat 08:00 is orphan Friday Shift 2 checkout!
      if (friWeekShift === 1 && weekShiftNum && weekShiftNum !== 1 && !satEndShiftCheck) {
        consumed[i] = true;
        const rec = evaluateAttendanceRecord(
          {
            id: `att-dat-${employee.id}-${fridayStr}`,
            employeeId: employee.id,
            employeeCode: employee.employeeCode,
            employeeName: employee.name,
            department: employee.department || 'عام',
            date: fridayStr,
            checkIn: '-',
            checkOut: p.timeStr,
            delayMinutes: 0,
            earlyLeaveMinutes: 0,
            status: 'incomplete',
            shiftName: findShiftByKind(shifts, 'friday_2').name,
            shiftNumber: 'friday_2',
            duplicatePunchesRemoved: p.duplicatesRemovedHere,
            reviewReasons: [
              `بصمة صباح السبت (${p.timeStr}) تم تفسيرها كخروج لوردية الجمعة 2 بدون بصمة دخول مسجلة`,
            ],
            notes: p.sourceNote || 'خروج صباح السبت لوردية الجمعة 2 (دخول غير مسجل)',
          },
          employee,
          shifts,
          settings,
          { inferredWeekShiftMap: inferredWeekMap }
        );
        generatedRecords.push(rec);
        continue;
      }
    }

    // Normal start of shift on p.dateStr
    consumed[i] = true;
    const isOvernight = isCrossMidnightStartPunch(p, weekShiftNum, shifts);

    if (isOvernight) {
      // Look forward for checkout in tonight's remaining hours OR next morning (<= 13:30 on nextDayStr)
      let matchedOutIdx = -1;
      let dupCount = p.duplicatesRemovedHere;
      const extraReview: string[] = [];

      // Expected end around 08:00 (480m) on nextDay
      const expectedMorningOutMins = 8 * 60;
      let bestScore = Infinity;

      for (let j = i + 1; j < cleanPunches.length; j++) {
        if (consumed[j]) continue;
        const q = cleanPunches[j];
        const hoursDiff = (q.dtMs - p.dtMs) / 3600000;
        if (hoursDiff > 18) break;

        const qMins = parseTimeToMinutes(q.timeStr) ?? 0;

        if (q.dateStr === p.dateStr) {
          // Same night punch (after p, e.g., early leave before midnight)
          if (hoursDiff >= 0.25) {
            if (q.punchType === 'in') continue;
            // Only pick same-night punch as checkout if there isn't a morning checkout next day
            if (matchedOutIdx === -1) {
              matchedOutIdx = j;
              bestScore = 1000; // Lower priority than true morning checkout
            }
          }
        } else if (q.dateStr === nextDayStr) {
          // Next morning punch before 13:30 is the natural checkout of Shift 3 / Friday Shift 2
          if (qMins <= 13 * 60 + 30 && q.punchType !== 'in') {
            const distFrom08 = Math.abs(qMins - expectedMorningOutMins);
            if (distFrom08 < bestScore) {
              bestScore = distFrom08;
              matchedOutIdx = j;
            }
          } else if (q.punchType === 'out' && hoursDiff <= 18) {
            matchedOutIdx = j;
            break;
          } else {
            // Later afternoon/evening punch on D+1 belongs to D+1's own shift! Stop scanning.
            break;
          }
        } else {
          break;
        }
      }

      let checkOutStr = '-';
      let matchedOutPunch: (RawPunchEvent & { duplicatesRemovedHere: number }) | null = null;
      let matchedOutDateStr: string | undefined;
      if (matchedOutIdx !== -1) {
        consumed[matchedOutIdx] = true;
        matchedOutPunch = cleanPunches[matchedOutIdx];
        checkOutStr = matchedOutPunch.timeStr;
        matchedOutDateStr = matchedOutPunch.dateStr;
        dupCount += matchedOutPunch.duplicatesRemovedHere;
      }

      const assignedShift = pIsFriday
        ? findShiftByKind(shifts, 'friday_2')
        : findShiftByKind(shifts, 3);

      // Check if this overnight shift ends on nextDayStr morning with a back-to-back handoff:
      // Scenario A: Explicit next-day 'in' punch closely follows checkout (e.g. Emp 191: Fri 20:00 -> Sat 08:00 out -> Sat 08:00 in -> Sat 16:00 out)
      // Scenario B: Single turnaround punch at Sat ~08:00 followed by an unconsumed afternoon punch (~16:00) on nextDayStr with NO separate morning 'in'
      let handoffDualShiftEndIdx = -1;
      let hasExplicitFollowupIn = false;

      if (matchedOutPunch && matchedOutPunch.dateStr === nextDayStr) {
        const outMinsVal = parseTimeToMinutes(matchedOutPunch.timeStr) ?? 0;
        if (outMinsVal >= 5 * 60 && outMinsVal <= 10 * 60 + 30) {
          for (let k = matchedOutIdx + 1; k < cleanPunches.length; k++) {
            if (consumed[k]) continue;
            const np = cleanPunches[k];
            if (np.dateStr !== nextDayStr) break;
            const npMins = parseTimeToMinutes(np.timeStr) ?? 0;
            const gapMins = (np.dtMs - matchedOutPunch.dtMs) / 60000;
            if (np.punchType === 'in' && gapMins >= 0 && gapMins <= 120) {
              hasExplicitFollowupIn = true;
              break;
            }
            // No explicit morning 'in': check if next punch is around daytime shift end (12:30..20:30)
            if (
              np.punchType !== 'in' &&
              gapMins >= 4 * 60 &&
              npMins >= 12 * 60 + 30 &&
              npMins <= 20 * 60 + 30
            ) {
              handoffDualShiftEndIdx = k;
              break;
            }
            if (gapMins > 0 && gapMins < 120) {
              // Another unconsumed morning punch (e.g. unlabeled 08:08) will open its own shift naturally!
              hasExplicitFollowupIn = true;
              break;
            }
            break;
          }
        }
      }

      if (hasExplicitFollowupIn && matchedOutPunch) {
        extraReview.push(
          `تبديل وردية متصل (Back-to-Back): انتهت هذه الوردية الساعة ${matchedOutPunch.timeStr} يوم ${nextDayStr} وتلتها مباشرة وردية صباحية جديدة لنفس الموظف`
        );
      }

      const rec = evaluateAttendanceRecord(
        {
          id: `att-dat-${employee.id}-${p.dateStr}`,
          employeeId: employee.id,
          employeeCode: employee.employeeCode,
          employeeName: employee.name,
          department: employee.department || 'عام',
          date: p.dateStr,
          checkIn: p.timeStr,
          checkOut: checkOutStr,
          checkOutDate: matchedOutDateStr,
          delayMinutes: 0,
          earlyLeaveMinutes: 0,
          status: checkOutStr === '-' ? 'incomplete' : 'present',
          shiftName: assignedShift.name,
          shiftId: assignedShift.id,
          shiftNumber: pIsFriday ? 'friday_2' : 3,
          crossMidnight: true,
          isDoubleShift: hasExplicitFollowupIn || handoffDualShiftEndIdx !== -1,
          duplicatePunchesRemoved: dupCount,
          reviewReasons: extraReview,
          notes: p.sourceNote || 'تمت المعالجة المنطقية للبصمات',
        },
        employee,
        shifts,
        settings,
        { inferredWeekShiftMap: inferredWeekMap }
      );
      generatedRecords.push(rec);

      // Scenario B: Synthesize the back-to-back morning shift on nextDayStr sharing the single turnaround punch!
      if (handoffDualShiftEndIdx !== -1 && matchedOutPunch) {
        const endPunch = cleanPunches[handoffDualShiftEndIdx];
        consumed[handoffDualShiftEndIdx] = true;
        const morningShift = isFridayDate(nextDayStr)
          ? findShiftByKind(shifts, 'friday_1')
          : findShiftByKind(shifts, 1);

        const dualRec = evaluateAttendanceRecord(
          {
            id: `att-dat-${employee.id}-${nextDayStr}`,
            employeeId: employee.id,
            employeeCode: employee.employeeCode,
            employeeName: employee.name,
            department: employee.department || 'عام',
            date: nextDayStr,
            checkIn: matchedOutPunch.timeStr,
            checkOut: endPunch.timeStr,
            checkOutDate: endPunch.dateStr,
            delayMinutes: 0,
            earlyLeaveMinutes: 0,
            status: 'present',
            shiftName: morningShift.name,
            shiftId: morningShift.id,
            shiftNumber: isFridayDate(nextDayStr) ? 'friday_1' : 1,
            crossMidnight: false,
            isDoubleShift: true,
            duplicatePunchesRemoved: endPunch.duplicatesRemovedHere,
            reviewReasons: [
              `بصمة مزدوجة (تبديل وردية متصل بدون فاصل): استُخدمت بصمة (${matchedOutPunch.timeStr}) كخروج لوردية ${p.dateStr} الليلية وكدخول لوردية ${nextDayStr} الصباحية (← ${endPunch.timeStr}) — يرجى التحقق`,
            ],
            notes: p.sourceNote || 'تبديل وردية متصل (بصمة مزدوجة)',
          },
          employee,
          shifts,
          settings,
          { inferredWeekShiftMap: inferredWeekMap, respectManualShift: true }
        );
        generatedRecords.push(dualRec);
      }
    } else {
      // Check if this daytime shift immediately follows an overnight shift ending today
      const prevRec = generatedRecords[generatedRecords.length - 1];
      const isBackToBackFromPrevNight = Boolean(
        prevRec &&
          prevRec.crossMidnight &&
          prevRec.checkOutDate === p.dateStr &&
          prevRec.checkOut !== '-'
      );

      // Daytime / Evening shift starting on p.dateStr
      // Collect remaining unconsumed punches belonging to THIS shift (same day, or next day < 05:00 if explicit out or no next-day in)
      const sessionIndices: number[] = [];
      let dupCount = p.duplicatesRemovedHere;

      for (let j = i + 1; j < cleanPunches.length; j++) {
        if (consumed[j]) continue;
        const q = cleanPunches[j];
        const hoursDiff = (q.dtMs - p.dtMs) / 3600000;
        const qMins = parseTimeToMinutes(q.timeStr) ?? 0;

        if (q.dateStr === p.dateStr) {
          // Stop if we already have at least one checkout punch AND hit a new 'in' punch or a night shift start
          const qLooksNextShiftStart =
            (sessionIndices.length >= 1 && q.punchType === 'in') ||
            (sessionIndices.length >= 1 && qMins >= 21 * 60 + 30 && weekShiftNum !== 2);
          if (qLooksNextShiftStart) {
            break;
          }
          // Stop if we see an explicit 'out' that completes Shift 1 and q is >= 15:00 followed by another punch later
          sessionIndices.push(j);
          if (q.punchType === 'out' && hoursDiff >= 4) {
            // Check if next punch is an 'in' (back-to-back daytime->evening or evening->night)
            const nextP = cleanPunches[j + 1];
            if (nextP && nextP.dateStr === p.dateStr && nextP.punchType === 'in') {
              break;
            }
          }
        } else if (q.dateStr === nextDayStr && qMins <= 4 * 60 + 30 && hoursDiff <= 16) {
          // Post-midnight checkout for Shift 2 (16:00->23:00+OT) or Friday Shift 1 (08:00->20:00+OT)
          if (q.punchType !== 'in') {
            sessionIndices.push(j);
          }
          break;
        } else {
          break;
        }
      }

      const extraReview: string[] = [];
      if (isBackToBackFromPrevNight && prevRec) {
        extraReview.push(
          `تبديل وردية متصل (Back-to-Back): دخول هذه الوردية (${p.timeStr}) جاء مباشرة بعد انتهاء وردية ${prevRec.date} الليلية (${prevRec.checkIn}←${prevRec.checkOut})`
        );
      }
      let checkOutStr = '-';
      let checkOutDateStr: string | undefined;

      if (sessionIndices.length > 0) {
        const lastIdx = sessionIndices[sessionIndices.length - 1];
        for (const sIdx of sessionIndices) {
          consumed[sIdx] = true;
          dupCount += cleanPunches[sIdx].duplicatesRemovedHere;
        }
        checkOutStr = cleanPunches[lastIdx].timeStr;
        checkOutDateStr = cleanPunches[lastIdx].dateStr;
        if (sessionIndices.length > 1) {
          extraReview.push(
            `تعدد بصمات في نفس اليوم (${sessionIndices.length + 1} بصمات بعد التصفية) - يرجى المراجعة`
          );
        }
      }

      const rec = evaluateAttendanceRecord(
        {
          id: `att-dat-${employee.id}-${p.dateStr}`,
          employeeId: employee.id,
          employeeCode: employee.employeeCode,
          employeeName: employee.name,
          department: employee.department || 'عام',
          date: p.dateStr,
          checkIn: p.timeStr,
          checkOut: checkOutStr,
          checkOutDate: checkOutDateStr,
          delayMinutes: 0,
          earlyLeaveMinutes: 0,
          status: checkOutStr === '-' ? 'incomplete' : 'present',
          shiftName: '',
          isDoubleShift: isBackToBackFromPrevNight,
          duplicatePunchesRemoved: dupCount,
          reviewReasons: extraReview,
          notes: p.sourceNote || 'تمت المعالجة المنطقية للبصمات',
        },
        employee,
        shifts,
        settings,
        { inferredWeekShiftMap: inferredWeekMap }
      );
      generatedRecords.push(rec);
    }
  }

  return generatedRecords;
}

/**
 * Evaluate a single AttendanceRecord according to ALL configurable rules:
 * - Weekly cyclic rotation (3 -> 2 -> 1 -> 3) & inferred shift fallback with review tag
 * - Friday eligibility (1 -> Fri 2, 2 -> Fri 1, 3 -> configurable/review)
 * - Missing punches ("غير مسجل (تعبئة)", no blind deductions or overtime)
 * - Check-in grace (30m) + delay mode (from shift start vs after grace)
 * - Early leave grace (5m)
 * - Actual worked hours (crossing midnight accurately)
 * - Half-day deduction + explicit reason
 * - Regular overtime (min 30m after shift end, rounding 15/30m, full-shift check, large OT alert > 4h)
 * - Friday overtime (all_hours_friday_ot / split_8h_plus_4h / day_plus_ot + midnight split option)
 */
export function evaluateAttendanceRecord(
  rec: AttendanceRecord,
  employee?: Employee,
  shiftsList?: Shift[],
  rawSettings?: Partial<CompanySettings>,
  context?: {
    inferredWeekShiftMap?: Map<string, 1 | 2 | 3>;
    respectManualShift?: boolean;
  }
): AttendanceRecord {
  if (!rec) return rec;
  const shifts = shiftsList && shiftsList.length > 0 ? shiftsList : initialShifts;
  const settings = resolveAttendanceSettings(rawSettings);

  const dateStr = rec.date || '';
  const dayNameAr = getArabicDayName(dateStr) || rec.dayNameAr || '';
  const isFriday = isFridayDate(dateStr);

  const checkIn = rec.checkIn && rec.checkIn.trim() !== '' ? rec.checkIn.trim() : '-';
  const checkOut = rec.checkOut && rec.checkOut.trim() !== '' ? rec.checkOut.trim() : '-';

  const inMins = parseTimeToMinutes(checkIn);
  const outMins = parseTimeToMinutes(checkOut);

  const reviewSet = new Set<string>(
    Array.isArray(rec.reviewReasons) ? rec.reviewReasons.filter(Boolean) : []
  );

  if ((rec.duplicatePunchesRemoved || 0) > 0) {
    reviewSet.add(
      `تمت تصفية ${rec.duplicatePunchesRemoved} بصمة مكررة (خلال أقل من ${settings.duplicatePunchWindowMinutes} دقائق)`
    );
  }

  // Determine Shift (via Weekly Rotation / Friday Eligibility / Inferred / Closest Time)
  const expectedInfo = getExpectedRegularShiftForEmployeeDate(
    employee,
    dateStr,
    settings,
    context?.inferredWeekShiftMap
  );

  let assignedShift: Shift | undefined;
  let isInferredShift = false;
  let isAuthorizedFriday = false;

  // Respect explicit manual shift choice if HR edited it
  if (context?.respectManualShift && rec.shiftName) {
    assignedShift = shifts.find((s) => s.name === rec.shiftName || s.id === rec.shiftName);
  }

  if (!assignedShift) {
    if (isFriday) {
      isAuthorizedFriday = true;
      const friShifts = getFridayShifts(shifts);
      const timeSample = checkIn !== '-' ? checkIn : checkOut !== '-' ? checkOut : '';
      const closestFri = timeSample ? findClosestShiftByTime(timeSample, friShifts) : undefined;

      if (expectedInfo.shiftNum === 1) {
        // Shift 1 week -> Eligible for Friday Shift 2 (20:00 -> 08:00)
        const eligibleFri = findShiftByKind(shifts, 'friday_2');
        if (closestFri && classifyShift(closestFri) !== 'friday_2') {
          assignedShift = closestFri;
          reviewSet.add(
            `وردية جمعة غير متوقعة: المصرّح للموظف (${eligibleFri.name}) بينما البصمة أقرب لـ (${closestFri.name})`
          );
        } else {
          assignedShift = eligibleFri;
        }
        isInferredShift = expectedInfo.isInferred;
      } else if (expectedInfo.shiftNum === 2) {
        // Shift 2 week -> Eligible for Friday Shift 1 (08:00 -> 20:00)
        const eligibleFri = findShiftByKind(shifts, 'friday_1');
        if (closestFri && classifyShift(closestFri) !== 'friday_1') {
          assignedShift = closestFri;
          reviewSet.add(
            `وردية جمعة غير متوقعة: المصرّح للموظف (${eligibleFri.name}) بينما البصمة أقرب لـ (${closestFri.name})`
          );
        } else {
          assignedShift = eligibleFri;
        }
        isInferredShift = expectedInfo.isInferred;
      } else if (expectedInfo.shiftNum === 3) {
        // Shift 3 week on Friday -> follow configurable shift3FridayRule
        if (settings.shift3FridayRule === 'allow_friday_1') {
          const targetFri = findShiftByKind(shifts, 'friday_1');
          assignedShift = closestFri && classifyShift(closestFri) !== 'friday_1' ? closestFri : targetFri;
          if (closestFri && classifyShift(closestFri) !== 'friday_1') {
            reviewSet.add('وردية جمعة غير متوقعة لموظف الوردية 3');
          }
        } else if (settings.shift3FridayRule === 'allow_friday_2') {
          const targetFri = findShiftByKind(shifts, 'friday_2');
          assignedShift = closestFri && classifyShift(closestFri) !== 'friday_2' ? closestFri : targetFri;
          if (closestFri && classifyShift(closestFri) !== 'friday_2') {
            reviewSet.add('وردية جمعة غير متوقعة لموظف الوردية 3');
          }
        } else if (settings.shift3FridayRule === 'disallow') {
          assignedShift = closestFri || findShiftByKind(shifts, 'friday_1');
          isAuthorizedFriday = false;
          reviewSet.add('عمل يوم الجمعة لموظف الوردية 3 غير مصرح به حسب إعدادات النظام');
        } else {
          // Default 'review': allow and compute as Friday work, and flag for HR review
          assignedShift = closestFri || findShiftByKind(shifts, 'friday_2');
          reviewSet.add('عمل يوم الجمعة لموظف الوردية 3 — يتطلب مراجعة القاعدة');
        }
        isInferredShift = expectedInfo.isInferred;
      } else {
        // Completely unknown weekly shift -> infer from punch time & flag
        assignedShift = closestFri || friShifts[0];
        isInferredShift = true;
        reviewSet.add('وردية مستنتجة (لا توجد وردية مرجعية مسجلة للموظف)');
      }
    } else {
      // Regular day (Saturday - Thursday)
      const regShifts = getRegularShifts(shifts);
      const sampleTime = checkIn !== '-' ? checkIn : '';

      if (expectedInfo.shiftNum) {
        const expectedShift = findShiftByKind(shifts, expectedInfo.shiftNum);
        assignedShift = expectedShift;
        isInferredShift = expectedInfo.isInferred;

        if (sampleTime) {
          const expectedStartMins = parseTimeToMinutes(expectedShift.startTime) ?? 480;
          const sampleMins = parseTimeToMinutes(sampleTime) ?? 480;
          const distToExpected = circularMinuteDistance(sampleMins, expectedStartMins);

          const closestReg = findClosestShiftByTime(sampleTime, regShifts);
          const closestStartMins = parseTimeToMinutes(closestReg.startTime) ?? 480;
          const distToClosest = circularMinuteDistance(sampleMins, closestStartMins);

          // Only switch & flag as unexpected shift swap if >3 hours away from expected AND close to another shift
          if (
            classifyShift(closestReg) !== expectedInfo.shiftNum &&
            distToExpected > 180 &&
            distToClosest <= 120
          ) {
            assignedShift = closestReg;
            reviewSet.add(
              `وردية غير متوقعة: المتوقع بالتدوير (${expectedShift.name}) والفعلي الأقرب (${closestReg.name})`
            );
          }
        }

        if (expectedInfo.isInferred) {
          reviewSet.add('وردية مستنتجة من نمط البصمات (يرجى مراجعة وتثبيت الوردية المرجعية)');
        }
      } else {
        // No anchor & no inferred map -> infer from this record's checkIn time
        isInferredShift = true;
        if (sampleTime) {
          assignedShift = findClosestShiftByTime(sampleTime, regShifts);
        } else if (rec.shiftName) {
          assignedShift =
            shifts.find((s) => s.name === rec.shiftName || s.id === rec.shiftName) || regShifts[0];
        } else {
          assignedShift = regShifts[0];
        }
        reviewSet.add('وردية مستنتجة (لا توجد وردية مرجعية مسجلة للموظف)');
      }
    }
  }

  const finalShift = assignedShift || FALLBACK_SHIFTS_BY_KIND[isFriday ? 'friday_1' : 1];
  const shiftKind = classifyShift(finalShift);
  const shiftNumber = shiftKind === 'other' ? (isFriday ? 'friday_1' : 1) : shiftKind;
  const shiftStartMins = parseTimeToMinutes(finalShift.startTime) ?? 480;
  const shiftEndMins = parseTimeToMinutes(finalShift.endTime) ?? 960;
  const shiftStandardHours =
    finalShift.workingHours && finalShift.workingHours > 0
      ? finalShift.workingHours
      : isFriday
      ? 12
      : 8;
  const shiftStandardMins = Math.round(shiftStandardHours * 60);
  const shiftEndAbs = shiftEndMins > shiftStartMins ? shiftEndMins : shiftEndMins + 1440;
  const crossesMidnight = shiftEndMins <= shiftStartMins;

  // Handle exempt statuses (absent, leave, sick_leave, etc.)
  if (rec.status && EXEMPT_STATUSES.has(rec.status)) {
    const reasons = Array.from(reviewSet);
    return {
      ...rec,
      employeeCode: employee?.employeeCode || rec.employeeCode || stripEmpPrefix(rec.employeeId),
      dayNameAr,
      checkIn,
      checkOut,
      shiftId: finalShift.id,
      shiftName: finalShift.name,
      shiftNumber,
      isInferredShift,
      isAuthorizedFriday: isFriday && isAuthorizedFriday,
      delayMinutes: 0,
      earlyLeaveMinutes: 0,
      actualWorkedMinutes: 0,
      actualWorkedHours: 0,
      halfDayDeduction: false,
      halfDayReason: undefined,
      regularOvertimeHours: 0,
      dayOvertimeHours: 0,
      nightOvertimeHours: 0,
      fridayOvertimeHours: 0,
      pendingLargeOvertimeHours: 0,
      needsReview: reasons.length > 0,
      reviewReasons: reasons,
      reviewNotes: reasons.join(' | '),
      crossMidnight: crossesMidnight,
    };
  }

  // Missing CheckIn or CheckOut -> "غير مسجل (تعبئة)", NO auto deduction or overtime
  if (inMins === null || outMins === null) {
    if (inMins === null && outMins !== null) {
      reviewSet.add('نقص بصمة الدخول - غير مسجل (تعبئة)');
    } else if (inMins !== null && outMins === null) {
      reviewSet.add('نقص بصمة الخروج - غير مسجل (تعبئة)');
    } else {
      reviewSet.add('نقص بصمتي الدخول والخروج - غير مسجل (تعبئة)');
    }

    const reasons = Array.from(reviewSet);
    return {
      ...rec,
      employeeCode: employee?.employeeCode || rec.employeeCode || stripEmpPrefix(rec.employeeId),
      dayNameAr,
      checkIn,
      checkOut,
      status: 'incomplete',
      shiftId: finalShift.id,
      shiftName: finalShift.name,
      shiftNumber,
      isInferredShift,
      isAuthorizedFriday: isFriday && isAuthorizedFriday,
      delayMinutes: 0,
      earlyLeaveMinutes: 0,
      actualWorkedMinutes: 0,
      actualWorkedHours: 0,
      halfDayDeduction: false,
      halfDayReason: undefined,
      regularOvertimeHours: 0,
      dayOvertimeHours: 0,
      nightOvertimeHours: 0,
      fridayOvertimeHours: 0,
      pendingLargeOvertimeHours: 0,
      needsReview: true,
      reviewReasons: reasons,
      reviewNotes: reasons.join(' | '),
      crossMidnight: crossesMidnight,
    };
  }

  // Timeline alignment across midnight for checkIn and checkOut
  let diffStart = inMins - shiftStartMins;
  if (diffStart < -12 * 60) diffStart += 24 * 60;
  if (diffStart > 12 * 60) diffStart -= 24 * 60;

  let checkInAbs = inMins;
  if (inMins - shiftStartMins < -12 * 60) {
    checkInAbs = inMins + 1440;
  } else if (inMins - shiftStartMins > 12 * 60) {
    checkInAbs = inMins - 1440;
  }

  let checkOutAbs = outMins + (checkInAbs >= 1440 ? 1440 : 0);
  if (checkOutAbs < checkInAbs) {
    checkOutAbs += 1440;
  }

  const actualWorkedMinutes = Math.max(0, checkOutAbs - checkInAbs);
  const actualWorkedHours = Math.round((actualWorkedMinutes / 60) * 100) / 100;

  // Delay calculation (with configurable checkInGraceMinutes & delayCalculationMode)
  let delayMinutes = 0;
  if (diffStart > settings.checkInGraceMinutes) {
    delayMinutes =
      settings.delayCalculationMode === 'after_grace'
        ? diffStart - settings.checkInGraceMinutes
        : diffStart;
  }

  // Early leave calculation (with configurable earlyLeaveGraceMinutes, default 5m)
  let earlyLeaveMinutes = 0;
  const earlyDiff = shiftEndAbs - checkOutAbs;
  if (earlyDiff > settings.earlyLeaveGraceMinutes) {
    earlyLeaveMinutes = earlyDiff;
  }

  // Half-Day Deduction (Regular days only, NOT Friday)
  let halfDayDeduction = false;
  let halfDayReason: string | undefined;

  if (!isFriday) {
    if (settings.halfDayMode === 'delay_plus_early_threshold') {
      const combined = delayMinutes + earlyLeaveMinutes;
      if (combined >= settings.halfDayDelayThresholdMinutes) {
        halfDayDeduction = true;
        halfDayReason = `مجموع التأخير والانصراف المبكر (${combined} د) بلغ الحد (${settings.halfDayDelayThresholdMinutes} د)`;
      }
    } else {
      const halfShiftMins = shiftStandardMins / 2;
      if (actualWorkedMinutes < halfShiftMins) {
        halfDayDeduction = true;
        halfDayReason = `ساعات العمل الفعلية (${actualWorkedHours} س) أقل من نصف الوردية (${Math.round((halfShiftMins / 60) * 100) / 100} س)`;
      }
    }
  }

  // Overtime Calculation
  let regularOvertimeHours = 0;
  let dayOvertimeHours = 0;
  let nightOvertimeHours = 0;
  let fridayOvertimeHours = 0;
  let pendingLargeOvertimeHours = 0;

  const nightStartMins = settings.nightStartHour * 60;
  const nightEndMins = settings.nightEndHour * 60;

  const splitOvertimeDayNight = (startAbsMins: number, durationMins: number) => {
    let dMins = 0;
    let nMins = 0;
    for (let m = startAbsMins; m < startAbsMins + durationMins; m++) {
      const mod = ((m % 1440) + 1440) % 1440;
      if (mod >= nightStartMins || mod < nightEndMins) {
        nMins++;
      } else {
        dMins++;
      }
    }
    return {
      dayH: Math.round((dMins / 60) * 100) / 100,
      nightH: Math.round((nMins / 60) * 100) / 100,
    };
  };

  if (isFriday) {
    // Friday Work Rules
    if (actualWorkedMinutes > 20 * 60) {
      reviewSet.add(
        `ساعات عمل يوم الجمعة غير طبيعية (${actualWorkedHours} س) — تحتاج مراجعة`
      );
      pendingLargeOvertimeHours = actualWorkedHours;
    } else if (actualWorkedMinutes > 0) {
      const preMidnightMins = Math.max(0, Math.min(checkOutAbs, 1440) - checkInAbs);
      const postMidnightMins = Math.max(0, checkOutAbs - Math.max(checkInAbs, 1440));

      const applyFridayMode = (friWorkedMins: number) => {
        if (settings.fridayOvertimeMode === 'split_8h_plus_4h' || settings.fridayOvertimeMode === 'day_plus_ot') {
          const baseMins = Math.round(settings.fridayBaseHours * 60);
          const extraFriMins = Math.max(0, friWorkedMins - baseMins);
          const roundedExtra =
            extraFriMins >= settings.overtimeMinMinutes
              ? roundToQuarterOrHalf(extraFriMins, settings.overtimeRoundingMinutes)
              : 0;
          return Math.round((roundedExtra / 60) * 100) / 100;
        }
        // 'all_hours_friday_ot' (default): all Friday worked hours count as Friday OT
        const roundedFri = roundToQuarterOrHalf(friWorkedMins, settings.overtimeRoundingMinutes);
        return Math.round((roundedFri / 60) * 100) / 100;
      };

      if (settings.fridayNightSplitAtMidnight && postMidnightMins > 0) {
        // Optional split: before 00:00 -> Friday OT, after 00:00 -> Regular (night/day) OT
        fridayOvertimeHours = applyFridayMode(preMidnightMins);
        const roundedPost =
          postMidnightMins >= settings.overtimeMinMinutes
            ? roundToQuarterOrHalf(postMidnightMins, settings.overtimeRoundingMinutes)
            : 0;
        if (roundedPost > 0) {
          const split = splitOvertimeDayNight(1440, roundedPost);
          dayOvertimeHours = split.dayH;
          nightOvertimeHours = split.nightH;
          regularOvertimeHours = Math.round((roundedPost / 60) * 100) / 100;
        }
      } else {
        // Default: All hours of Friday Shift 2 (including 00:00-08:00 Sat) belong completely to Friday
        fridayOvertimeHours = applyFridayMode(actualWorkedMinutes);
      }

      // Flag excessively long Friday shift (> standard 12h + largeOvertimeAlertHours)
      const excessOverFriday = (actualWorkedMinutes - shiftStandardMins) / 60;
      if (excessOverFriday > settings.largeOvertimeAlertHours && !rec.approvedLargeOvertime) {
        reviewSet.add(
          `إضافي جمعة كبير يحتاج مراجعة (${actualWorkedHours} س عمل يوم الجمعة)`
        );
      }
    }
  } else {
    // Regular Day (Saturday - Thursday) Overtime:
    // Overtime = (Actual Checkout - Shift End) if >= min threshold AND full shift hours completed
    const afterEndMins = Math.max(0, checkOutAbs - shiftEndAbs);
    const completedBasicHours =
      !settings.requireFullShiftForOvertime || actualWorkedMinutes >= shiftStandardMins;

    if (completedBasicHours && afterEndMins >= settings.overtimeMinMinutes) {
      const roundedOtMins = roundToQuarterOrHalf(afterEndMins, settings.overtimeRoundingMinutes);
      const rawOtHours = Math.round((roundedOtMins / 60) * 100) / 100;

      if (rawOtHours > settings.largeOvertimeAlertHours && !rec.approvedLargeOvertime) {
        pendingLargeOvertimeHours = rawOtHours;
        reviewSet.add(
          `إضافي كبير يحتاج مراجعة (${rawOtHours} س إضافي، إجمالي الدوام ${actualWorkedHours} س > الحد ${settings.largeOvertimeAlertHours} س)`
        );
        if (settings.autoCreditUnreviewedLargeOvertime) {
          const split = splitOvertimeDayNight(shiftEndAbs, roundedOtMins);
          dayOvertimeHours = split.dayH;
          nightOvertimeHours = split.nightH;
          regularOvertimeHours = rawOtHours;
        }
      } else if (roundedOtMins > 0) {
        const split = splitOvertimeDayNight(shiftEndAbs, roundedOtMins);
        dayOvertimeHours = split.dayH;
        nightOvertimeHours = split.nightH;
        regularOvertimeHours = rawOtHours;
      }
    }
  }

  // Final Status Determination (non-exempt)
  let nextStatus: AttendanceStatus = 'present';
  if (delayMinutes > 0) {
    nextStatus = 'late';
  } else if (earlyLeaveMinutes > 0) {
    nextStatus = 'early_leave';
  }

  const reasons = Array.from(reviewSet);

  const isCrossMidnightResult = crossesMidnight || checkOutAbs >= 1440 || outMins < inMins;
  const computedCheckOutDate =
    rec.checkOutDate && parseYMDLocal(rec.checkOutDate)
      ? rec.checkOutDate
      : dateStr && isCrossMidnightResult
      ? addDaysYMD(dateStr, 1)
      : dateStr;

  return {
    ...rec,
    employeeCode: employee?.employeeCode || rec.employeeCode || stripEmpPrefix(rec.employeeId),
    dayNameAr,
    checkIn,
    checkOut,
    checkOutDate: computedCheckOutDate,
    delayMinutes,
    earlyLeaveMinutes,
    status: nextStatus,
    shiftId: finalShift.id,
    shiftName: finalShift.name,
    shiftNumber,
    isInferredShift,
    isAuthorizedFriday: isFriday && isAuthorizedFriday,
    actualWorkedMinutes,
    actualWorkedHours,
    halfDayDeduction,
    halfDayReason,
    regularOvertimeHours,
    dayOvertimeHours,
    nightOvertimeHours,
    fridayOvertimeHours,
    pendingLargeOvertimeHours,
    needsReview: reasons.length > 0,
    reviewReasons: reasons,
    reviewNotes: reasons.join(' | '),
    crossMidnight: isCrossMidnightResult,
  };
}

/**
 * Batch evaluate an entire array of AttendanceRecords, inferring weekly shifts per employee when anchor is missing.
 */
export function evaluateAllAttendanceRecords(
  records: AttendanceRecord[],
  employees: Employee[] = [],
  shifts: Shift[] = initialShifts,
  rawSettings?: Partial<CompanySettings>
): AttendanceRecord[] {
  if (!records || records.length === 0) return [];
  const settings = resolveAttendanceSettings(rawSettings);
  const regShifts = getRegularShifts(shifts);

  // Build inferred week map per employee canonical id when anchorShiftNumber is missing
  const empWeekMaps = new Map<string, Map<string, 1 | 2 | 3>>();
  const empMap = new Map<string, Employee | undefined>();

  for (const r of records) {
    const empKey = r.employeeId || r.employeeName;
    if (!empMap.has(empKey)) {
      empMap.set(empKey, matchEmployeeForRecord(r.employeeId, r.employeeName, employees));
    }
    const emp = empMap.get(empKey);
    if (emp?.anchorShiftNumber) continue;

    if (!r.date || !r.checkIn || r.checkIn === '-') continue;
    if (!empWeekMaps.has(empKey)) empWeekMaps.set(empKey, new Map());
    const weekMap = empWeekMaps.get(empKey)!;
    const sat = getSaturdayWeekStartYMD(r.date);
    if (!weekMap.has(sat) && !isFridayDate(r.date)) {
      const closest = findClosestShiftByTime(r.checkIn, regShifts);
      const kind = classifyShift(closest);
      if (kind === 1 || kind === 2 || kind === 3) {
        weekMap.set(sat, kind);
      }
    }
  }

  return records.map((r) => {
    const empKey = r.employeeId || r.employeeName;
    const emp = empMap.get(empKey);
    const weekMap = empWeekMaps.get(empKey);
    return evaluateAttendanceRecord(r, emp, shifts, settings, {
      inferredWeekShiftMap: weekMap,
      respectManualShift: r.verificationMethod === 'manual',
    });
  });
}

/**
 * Per-employee monthly attendance & overtime summary.
 */
export function buildMonthlyEmployeeSummaries(
  records: AttendanceRecord[],
  employees: Employee[] = [],
  shifts: Shift[] = initialShifts,
  rawSettings?: Partial<CompanySettings>,
  month?: string
): MonthlyEmployeeAttendanceSummary[] {
  const evaluated = evaluateAllAttendanceRecords(records, employees, shifts, rawSettings);
  const summaryMap = new Map<string, MonthlyEmployeeAttendanceSummary>();

  for (const r of evaluated) {
    if (!r.date) continue;
    const recMonth = r.date.slice(0, 7);
    if (month && recMonth !== month) continue;

    const matchedEmp = matchEmployeeForRecord(r.employeeId, r.employeeName, employees);
    const canonicalKey = matchedEmp
      ? `${matchedEmp.id}___${recMonth}`
      : `${stripEmpPrefix(r.employeeId) || r.employeeName}___${recMonth}`;

    let item = summaryMap.get(canonicalKey);
    if (!item) {
      item = {
        canonicalKey,
        employeeId: matchedEmp?.id || r.employeeId,
        employeeCode: matchedEmp?.employeeCode || r.employeeCode || stripEmpPrefix(r.employeeId) || '-',
        employeeName: matchedEmp?.name || r.employeeName,
        department: matchedEmp?.department || r.department || 'عام',
        month: recMonth,
        attendedDays: 0,
        incompleteDays: 0,
        absentDays: 0,
        halfDaysCount: 0,
        totalDelayMinutes: 0,
        totalEarlyLeaveMinutes: 0,
        totalActualWorkedHours: 0,
        totalRegularOvertimeHours: 0,
        totalDayOvertimeHours: 0,
        totalNightOvertimeHours: 0,
        totalFridayOvertimeHours: 0,
        fridayDaysCount: 0,
        reviewAlertsCount: 0,
      };
      summaryMap.set(canonicalKey, item);
    }

    if (r.status === 'absent') {
      item.absentDays += 1;
    } else if (r.status === 'incomplete') {
      item.incompleteDays += 1;
    } else if (!EXEMPT_STATUSES.has(r.status)) {
      item.attendedDays += 1;
    }

    if (r.halfDayDeduction) item.halfDaysCount += 1;
    item.totalDelayMinutes += r.delayMinutes || 0;
    item.totalEarlyLeaveMinutes += r.earlyLeaveMinutes || 0;
    item.totalActualWorkedHours =
      Math.round((item.totalActualWorkedHours + (r.actualWorkedHours || 0)) * 100) / 100;
    item.totalRegularOvertimeHours =
      Math.round((item.totalRegularOvertimeHours + (r.regularOvertimeHours || 0)) * 100) / 100;
    item.totalDayOvertimeHours =
      Math.round((item.totalDayOvertimeHours + (r.dayOvertimeHours || 0)) * 100) / 100;
    item.totalNightOvertimeHours =
      Math.round((item.totalNightOvertimeHours + (r.nightOvertimeHours || 0)) * 100) / 100;
    item.totalFridayOvertimeHours =
      Math.round((item.totalFridayOvertimeHours + (r.fridayOvertimeHours || 0)) * 100) / 100;

    if (isFridayDate(r.date) && r.checkIn !== '-' && r.checkOut !== '-') {
      item.fridayDaysCount += 1;
    }
    if (r.needsReview) {
      item.reviewAlertsCount += 1;
    }
  }

  return Array.from(summaryMap.values()).sort((a, b) =>
    a.employeeName.localeCompare(b.employeeName, 'ar')
  );
}

export interface AuditEmployeeCase {
  employeeCode: string;
  employeeName: string;
  anchorShiftNumber?: 1 | 2 | 3;
  anchorWeekDate?: string;
  rawPunches: string[];
  computedRecords: {
    date: string;
    dayNameAr: string;
    checkIn: string;
    checkOut: string;
    checkOutDate?: string;
    shiftName: string;
    actualWorkedHours: number;
    status: string;
    crossMidnight: boolean;
    isDoubleShift: boolean;
    delayMinutes: number;
    earlyLeaveMinutes: number;
    regularOvertimeHours: number;
    fridayOvertimeHours: number;
    pendingLargeOvertimeHours: number;
    duplicatePunchesRemoved: number;
    reviewReasons: string[];
  }[];
  flags: string[];
}

export interface AttendanceAuditDigest {
  totalRecords: number;
  totalEmployees: number;
  totalRawPunches: number;
  totalDuplicatesRemoved: number;
  incompleteCount: number;
  doubleShiftCount: number;
  crossMidnightCount: number;
  largeOvertimeCount: number;
  abnormalHoursCount: number;
  flaggedEmployeesCount: number;
  cases: AuditEmployeeCase[];
}

/**
 * Compresses an entire attendance batch + optional raw punch timelines into
 * a compact, prioritized set of anomalous/interesting cases (~10-20KB) for fast
 * server-side Gemini AI review without hitting payload or proxy timeout limits.
 */
export function buildAttendanceAuditDigest(
  records: AttendanceRecord[],
  employees: Employee[] = [],
  rawPunchesByEmpCode?: Record<string, RawPunchEvent[]>,
  maxCases: number = 8
): AttendanceAuditDigest {
  const safeRecords = Array.isArray(records) ? records : [];
  let incompleteCount = 0;
  let doubleShiftCount = 0;
  let crossMidnightCount = 0;
  let largeOvertimeCount = 0;
  let abnormalHoursCount = 0;
  let totalDuplicatesRemoved = 0;

  const byEmp = new Map<
    string,
    {
      employeeCode: string;
      employeeName: string;
      emp?: Employee;
      records: AttendanceRecord[];
      flaggedDates: Set<string>;
      flags: Set<string>;
      priorityScore: number;
    }
  >();

  for (const r of safeRecords) {
    const matched = matchEmployeeForRecord(r.employeeId, r.employeeName, employees);
    const code = matched?.employeeCode || r.employeeCode || stripEmpPrefix(r.employeeId) || r.employeeName;
    if (!byEmp.has(code)) {
      byEmp.set(code, {
        employeeCode: code,
        employeeName: matched?.name || r.employeeName,
        emp: matched,
        records: [],
        flaggedDates: new Set(),
        flags: new Set(),
        priorityScore: 0,
      });
    }
    const bucket = byEmp.get(code)!;
    bucket.records.push(r);

    let recFlagged = false;
    if (r.status === 'incomplete' || r.checkIn === '-' || r.checkOut === '-') {
      incompleteCount++;
      bucket.flags.add('missing_punch');
      bucket.priorityScore += 4;
      recFlagged = true;
    }
    if (r.isDoubleShift) {
      doubleShiftCount++;
      bucket.flags.add('back_to_back');
      bucket.priorityScore += 8;
      recFlagged = true;
    }
    if (r.crossMidnight) {
      crossMidnightCount++;
      bucket.flags.add('cross_midnight');
      bucket.priorityScore += 1;
      recFlagged = true;
    }
    if ((r.pendingLargeOvertimeHours || 0) > 0) {
      largeOvertimeCount++;
      bucket.flags.add('large_overtime');
      bucket.priorityScore += 4;
      recFlagged = true;
    }
    if ((r.actualWorkedHours || 0) > 13 || ((r.actualWorkedHours || 0) > 0 && (r.actualWorkedHours || 0) < 3)) {
      abnormalHoursCount++;
      bucket.flags.add('abnormal_hours');
      bucket.priorityScore += 6;
      recFlagged = true;
    }
    if ((r.duplicatePunchesRemoved || 0) > 0) {
      totalDuplicatesRemoved += r.duplicatePunchesRemoved || 0;
      bucket.flags.add('duplicate_punches');
      bucket.priorityScore += 2;
      recFlagged = true;
    }
    if (r.needsReview) {
      bucket.flags.add('needs_review');
      bucket.priorityScore += 2;
      recFlagged = true;
    }

    if (recFlagged && r.date) {
      bucket.flaggedDates.add(r.date);
      if (r.checkOutDate && r.checkOutDate !== r.date) {
        bucket.flaggedDates.add(r.checkOutDate);
      }
    }
  }

  let totalRawPunches = 0;
  if (rawPunchesByEmpCode) {
    Object.values(rawPunchesByEmpCode).forEach((arr) => {
      totalRawPunches += arr?.length || 0;
    });
  }

  const allBuckets = Array.from(byEmp.values());

  // Also detect consecutive-day tight turnarounds (< 2 hours between prev checkOutDate/checkOut and next checkIn)
  for (const bucket of allBuckets) {
    bucket.records.sort((a, b) => a.date.localeCompare(b.date) || a.checkIn.localeCompare(b.checkIn));
    for (let i = 1; i < bucket.records.length; i++) {
      const prev = bucket.records[i - 1];
      const curr = bucket.records[i];
      if (prev.checkOut && prev.checkOut !== '-' && curr.checkIn && curr.checkIn !== '-') {
        const prevEndDate = prev.checkOutDate || (prev.crossMidnight ? addDaysYMD(prev.date, 1) : prev.date);
        const pd = parseYMDLocal(prevEndDate);
        const cd = parseYMDLocal(curr.date);
        const pm = parseTimeToMinutes(prev.checkOut);
        const cm = parseTimeToMinutes(curr.checkIn);
        if (pd && cd && pm !== null && cm !== null) {
          const gapMins = (cd.utcMs + cm * 60000 - (pd.utcMs + pm * 60000)) / 60000;
          if (gapMins >= -60 && gapMins <= 120) {
            bucket.flags.add('back_to_back');
            bucket.priorityScore += 8;
            bucket.flaggedDates.add(prev.date);
            bucket.flaggedDates.add(curr.date);
          }
        }
      }
    }
  }

  const flaggedBuckets = allBuckets
    .filter((b) => b.priorityScore > 0)
    .sort((a, b) => b.priorityScore - a.priorityScore);

  const selected = (flaggedBuckets.length > 0 ? flaggedBuckets : allBuckets).slice(0, maxCases);

  const cases: AuditEmployeeCase[] = selected.map((b) => {
    // Keep only flagged records + immediate neighbors (max 10 per employee)
    const contextDates = new Set<string>();
    b.flaggedDates.forEach((d) => {
      contextDates.add(d);
      contextDates.add(addDaysYMD(d, -1));
      contextDates.add(addDaysYMD(d, 1));
    });

    const prioritizedRecords = b.records
      .filter((r) => b.flaggedDates.size === 0 || b.flaggedDates.has(r.date) || contextDates.has(r.date))
      .sort((a, bRec) => {
        const aScore = (a.isDoubleShift ? 4 : 0) + (a.status === 'incomplete' ? 3 : 0) + (a.needsReview ? 2 : 0);
        const bScore = (bRec.isDoubleShift ? 4 : 0) + (bRec.status === 'incomplete' ? 3 : 0) + (bRec.needsReview ? 2 : 0);
        if (bScore !== aScore) return bScore - aScore;
        return a.date.localeCompare(bRec.date);
      })
      .slice(0, 6)
      .sort((a, bRec) => a.date.localeCompare(bRec.date));

    const keptDates = new Set<string>();
    prioritizedRecords.forEach((r) => {
      keptDates.add(r.date);
      if (r.checkOutDate) keptDates.add(r.checkOutDate);
      keptDates.add(addDaysYMD(r.date, 1));
    });

    const rawList =
      rawPunchesByEmpCode?.[b.employeeCode] ||
      (b.emp?.id ? rawPunchesByEmpCode?.[b.emp.id] : undefined) ||
      [];

    const sortedRaw = [...rawList].sort((x, y) => x.dtMs - y.dtMs);
    const filteredRaw = sortedRaw.filter((p) => keptDates.size === 0 || keptDates.has(p.dateStr));
    const finalRaw = (filteredRaw.length > 0 ? filteredRaw : sortedRaw)
      .slice(0, 16)
      .map((p) => `${p.dateStr} ${p.timeStr} ${p.punchType || 'auto'}`);

    return {
      employeeCode: b.employeeCode,
      employeeName: b.employeeName,
      anchorShiftNumber: b.emp?.anchorShiftNumber,
      anchorWeekDate: b.emp?.anchorWeekDate,
      rawPunches: finalRaw,
      computedRecords: prioritizedRecords.map((r) => ({
        date: r.date,
        dayNameAr: r.dayNameAr || getArabicDayName(r.date),
        checkIn: r.checkIn,
        checkOut: r.checkOut,
        checkOutDate: r.checkOutDate,
        shiftName: r.shiftName || '',
        actualWorkedHours: r.actualWorkedHours || 0,
        status: r.status,
        crossMidnight: Boolean(r.crossMidnight),
        isDoubleShift: Boolean(r.isDoubleShift),
        delayMinutes: r.delayMinutes || 0,
        earlyLeaveMinutes: r.earlyLeaveMinutes || 0,
        regularOvertimeHours: r.regularOvertimeHours || 0,
        fridayOvertimeHours: r.fridayOvertimeHours || 0,
        pendingLargeOvertimeHours: r.pendingLargeOvertimeHours || 0,
        duplicatePunchesRemoved: r.duplicatePunchesRemoved || 0,
        reviewReasons: (r.reviewReasons || []).slice(0, 3),
      })),
      flags: Array.from(b.flags),
    };
  });

  return {
    totalRecords: safeRecords.length,
    totalEmployees: allBuckets.length,
    totalRawPunches,
    totalDuplicatesRemoved,
    incompleteCount,
    doubleShiftCount,
    crossMidnightCount,
    largeOvertimeCount,
    abnormalHoursCount,
    flaggedEmployeesCount: flaggedBuckets.length,
    cases,
  };
}

/**
 * Instant, offline, zero-API-key smart biometric auditor.
 * Scans ALL records in memory (handles 9,000+ records in < 50ms) and produces
 * a structured Arabic AttendanceAuditResult matching the AI auditor format.
 */
export function runLocalAttendanceAudit(
  records: AttendanceRecord[],
  employees: Employee[] = [],
  rawPunchesByEmpCode?: Record<string, RawPunchEvent[]>,
  fileNames: string[] = []
): AttendanceAuditResult {
  const safeRecords = Array.isArray(records) ? records : [];
  const anomalies: AttendanceAuditAnomaly[] = [];

  let incompleteCount = 0;
  let doubleShiftCount = 0;
  let crossMidnightCount = 0;
  let largeOvertimeCount = 0;
  let abnormalHoursCount = 0;
  let totalDuplicatesRemoved = 0;
  let fridayCount = 0;
  let fridayNonStandardCount = 0;

  const byEmp = new Map<
    string,
    { code: string; name: string; emp?: Employee; records: AttendanceRecord[] }
  >();

  for (const r of safeRecords) {
    const matched = matchEmployeeForRecord(r.employeeId, r.employeeName, employees);
    const code =
      matched?.employeeCode || r.employeeCode || stripEmpPrefix(r.employeeId) || r.employeeName;
    if (!byEmp.has(code)) {
      byEmp.set(code, {
        code,
        name: matched?.name || r.employeeName || `موظف ${code}`,
        emp: matched,
        records: [],
      });
    }
    byEmp.get(code)!.records.push(r);
  }

  const getRawSummary = (code: string, empId: string | undefined, targetDate: string, nextDate?: string) => {
    const list =
      rawPunchesByEmpCode?.[code] || (empId ? rawPunchesByEmpCode?.[empId] : undefined) || [];
    if (!list.length) return '';
    const dates = new Set([targetDate, addDaysYMD(targetDate, 1)]);
    if (nextDate) dates.add(nextDate);
    const near = list
      .filter((p) => dates.has(p.dateStr))
      .sort((a, b) => a.dtMs - b.dtMs)
      .slice(0, 6)
      .map((p) => `${p.dateStr} ${p.timeStr} (${p.punchType || 'auto'})`);
    return near.join(' | ');
  };

  let seq = 1;
  const pushAnomaly = (item: Omit<AttendanceAuditAnomaly, 'id'>) => {
    anomalies.push({
      id: `local-${seq++}`,
      ...item,
    });
  };

  const trackedBackToBack = new Set<string>();

  for (const bucket of byEmp.values()) {
    bucket.records.sort((a, b) => a.date.localeCompare(b.date) || a.checkIn.localeCompare(b.checkIn));

    for (let i = 0; i < bucket.records.length; i++) {
      const r = bucket.records[i];
      const isFriday = (r.dayNameAr || getArabicDayName(r.date)) === 'الجمعة';
      const rawHint = getRawSummary(bucket.code, bucket.emp?.id, r.date, r.checkOutDate);

      if (r.crossMidnight) crossMidnightCount++;
      if (r.isDoubleShift) doubleShiftCount++;
      if ((r.duplicatePunchesRemoved || 0) > 0) {
        totalDuplicatesRemoved += r.duplicatePunchesRemoved || 0;
      }

      // 1. Consecutive back-to-back shifts (e.g., Emp 191 Fri 20:00->08:00 Sat + Sat 08:00->16:00)
      if (i > 0) {
        const prev = bucket.records[i - 1];
        if (prev.checkOut && prev.checkOut !== '-' && r.checkIn && r.checkIn !== '-') {
          const prevEndDate =
            prev.checkOutDate || (prev.crossMidnight ? addDaysYMD(prev.date, 1) : prev.date);
          const pd = parseYMDLocal(prevEndDate);
          const cd = parseYMDLocal(r.date);
          const pm = parseTimeToMinutes(prev.checkOut);
          const cm = parseTimeToMinutes(r.checkIn);
          if (pd && cd && pm !== null && cm !== null) {
            const gapMins = (cd.utcMs + cm * 60000 - (pd.utcMs + pm * 60000)) / 60000;
            if (gapMins >= -60 && gapMins <= 120) {
              const pairKey = `${bucket.code}|${prev.date}|${r.date}`;
              if (!trackedBackToBack.has(pairKey)) {
                trackedBackToBack.add(pairKey);
                const dualPunch = (r.reviewReasons || []).some((reason) =>
                  reason.includes('مزدوجة') || reason.includes('موحدة') || reason.includes('تأكيد')
                );
                pushAnomaly({
                  employee_code: bucket.code,
                  employee_name: bucket.name,
                  date: `${prev.date} ← ${r.date}`,
                  severity: dualPunch || gapMins < 0 ? 'critical' : 'warning',
                  category: 'back_to_back',
                  title:
                    gapMins < 0
                      ? 'تداخل زمني بين ورديتين متتاليتين'
                      : dualPunch
                      ? 'بصمة مزدوجة لفصل ورديتين متصلتين'
                      : 'تبديل وردية متصل بدون فاصل (Back-to-Back)',
                  explanation: `انتهت الوردية السابقة (${prev.checkIn}←${prev.checkOut} يوم ${prevEndDate}) ثم بدأت الوردية التالية (${r.checkIn}←${r.checkOut} يوم ${r.date}) بفاصل ${Math.round(gapMins)} دقيقة. تم فصل السجلين دون دمج خاطئ.`,
                  raw_punches_summary:
                    rawHint || `${prev.date} ${prev.checkIn}→${prev.checkOut} | ${r.date} ${r.checkIn}→${r.checkOut}`,
                  suggested_action:
                    dualPunch || gapMins < 0
                      ? 'يُرجى تأكيد مشرف الموارد البشرية بأن الموظف عمل الورديتين المتتاليتين فعلياً.'
                      : 'السجلان مفصولان بشكل سليم؛ يكفي التحقق السريع من اعتماد الإضافي إن وجد.',
                  can_auto_fix: false,
                });
              }
            }
          }
        }
      }

      // 2. Abnormal hours (> 13h or 0 < h < 3h)
      const hrs = r.actualWorkedHours || 0;
      if (hrs > 13 || (hrs > 0 && hrs < 3)) {
        abnormalHoursCount++;
        pushAnomaly({
          employee_code: bucket.code,
          employee_name: bucket.name,
          date: r.date,
          severity: 'critical',
          category: 'abnormal_hours',
          title: hrs > 13 ? `ساعات عمل مرتفعة (${hrs} ساعة)` : `ساعات عمل قصيرة جداً (${hrs} ساعة)`,
          explanation: `سجل النظام دخول ${r.checkIn} وخروج ${r.checkOut}${
            r.checkOutDate && r.checkOutDate !== r.date ? ` (${r.checkOutDate})` : ''
          } بإجمالي ${hrs} ساعة عمل فعلية.`,
          raw_punches_summary: rawHint || `${r.date} ${r.checkIn} → ${r.checkOut}`,
          suggested_action:
            hrs > 13
              ? 'راجع احتمال دمج ورديتين أو نسيان بصمة خروج لوردية سابقة.'
              : 'تأكد من أن البصمتين ليستا بصمة دخول مكررة مع غياب بصمة الانصراف.',
          can_auto_fix: false,
        });
      }

      // 3. Missing check-in or check-out
      if (r.status === 'incomplete' || r.checkIn === '-' || r.checkOut === '-') {
        incompleteCount++;
        const missingType =
          r.checkIn === '-' && r.checkOut !== '-' ? 'دخول' : r.checkOut === '-' && r.checkIn !== '-' ? 'انصراف' : 'دخول/انصراف';
        pushAnomaly({
          employee_code: bucket.code,
          employee_name: bucket.name,
          date: r.date,
          severity: 'warning',
          category: 'missing_punch',
          title: `نقص بصمة ${missingType}`,
          explanation: `تم تعليق السجل (${r.checkIn} → ${r.checkOut}) دون احتساب خصم أو إضافي لحين استكمال البصمة الناقصة.`,
          raw_punches_summary: rawHint || `${r.date} ${r.checkIn} → ${r.checkOut}`,
          suggested_action: `أضف وقت الـ${missingType} الفعلي بعد مراجعة المشرف أو جهاز البصمة.`,
          can_auto_fix: false,
        });
      }

      // 4. Large pending overtime (> threshold)
      if ((r.pendingLargeOvertimeHours || 0) > 0) {
        largeOvertimeCount++;
        pushAnomaly({
          employee_code: bucket.code,
          employee_name: bucket.name,
          date: r.date,
          severity: 'warning',
          category: 'large_overtime',
          title: `إضافي كبير معلّق (${r.pendingLargeOvertimeHours} ساعة)`,
          explanation: `تم رصد إضافي كبير يتجاوز حد التنبيه التلقائي للوردية (${r.shiftName || 'غير محددة'})، لذا بقي معلّقاً قبل الاعتماد المالي.`,
          raw_punches_summary: rawHint || `${r.date} ${r.checkIn} → ${r.checkOut} (${hrs}س)`,
          suggested_action: 'راجع تكليف العمل الإضافي واعتمد الساعات من جدول الحضور إن كانت صحيحة.',
          can_auto_fix: false,
        });
      }

      // 5. Duplicate punches filtered
      if ((r.duplicatePunchesRemoved || 0) > 0) {
        pushAnomaly({
          employee_code: bucket.code,
          employee_name: bucket.name,
          date: r.date,
          severity: 'info',
          category: 'duplicate_punches',
          title: `تصفية ${r.duplicatePunchesRemoved} بصمة مكررة`,
          explanation: `تم حذف بصمات مكررة قريبة زمنياً مع الإبقاء على البصمات المتعاكسة (خروج ثم دخول).`,
          raw_punches_summary: rawHint || `${r.date} ${r.checkIn} → ${r.checkOut}`,
          suggested_action: 'إجراء تلقائي سليم؛ لا يلزم تعديل إلا إذا اختلف وقت الدخول أو الخروج الفعلي.',
          can_auto_fix: false,
        });
      }

      // 6. Friday rule check
      if (isFriday && r.checkIn !== '-' && r.checkOut !== '-') {
        fridayCount++;
        const inMin = parseTimeToMinutes(r.checkIn);
        const fitsFriShift1 = inMin !== null && inMin >= 6 * 60 && inMin <= 10 * 60;
        const fitsFriShift2 = inMin !== null && inMin >= 18 * 60 && inMin <= 22 * 60;
        if (!fitsFriShift1 && !fitsFriShift2) {
          fridayNonStandardCount++;
          pushAnomaly({
            employee_code: bucket.code,
            employee_name: bucket.name,
            date: r.date,
            severity: 'info',
            category: 'friday_rule',
            title: 'دوام جمعة خارج المواعيد القياسية',
            explanation: `بصمة الدخول يوم الجمعة (${r.checkIn}) لا تقع ضمن نافذة وردية الجمعة 1 (08:00-20:00) أو 2 (20:00-08:00).`,
            raw_punches_summary: rawHint || `${r.date} ${r.checkIn} → ${r.checkOut}`,
            suggested_action: 'تحقق من نوع تكليف يوم الجمعة وطريقة احتساب الإضافي له.',
            can_auto_fix: false,
          });
        }
      }
    }
  }

  const severityRank: Record<string, number> = { critical: 0, warning: 1, info: 2 };
  const categoryRank: Record<string, number> = {
    back_to_back: 0,
    abnormal_hours: 1,
    missing_punch: 2,
    large_overtime: 3,
    friday_rule: 4,
    duplicate_punches: 5,
    cross_midnight: 6,
    shift_mismatch: 7,
    other: 8,
  };

  anomalies.sort((a, b) => {
    const s = (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9);
    if (s !== 0) return s;
    return (categoryRank[a.category] ?? 9) - (categoryRank[b.category] ?? 9);
  });

  // Cap displayed cards at top 25 most important while keeping exact global counts in summary
  const displayedAnomalies = anomalies.slice(0, 25);

  const hasCritical = anomalies.some((a) => a.severity === 'critical');
  const hasWarning = anomalies.some((a) => a.severity === 'warning');
  const overallHealth: AttendanceAuditResult['overall_health'] = hasCritical
    ? 'issues_found'
    : hasWarning || anomalies.length > 0
    ? 'warnings'
    : 'clean';

  const keyInsights: string[] = [
    `فحص محلي شامل لـ ${safeRecords.length} سجل و${byEmp.size} موظف`,
  ];
  if (trackedBackToBack.size > 0) {
    keyInsights.push(`ورديات متصلة مفحوصة: ${trackedBackToBack.size}`);
  }
  if (crossMidnightCount > 0) {
    keyInsights.push(`ورديات عابرة لمنتصف الليل: ${crossMidnightCount}`);
  }
  if (incompleteCount > 0) {
    keyInsights.push(`بصمات ناقصة معلّقة: ${incompleteCount}`);
  }
  if (largeOvertimeCount > 0) {
    keyInsights.push(`إضافي كبير للمراجعة: ${largeOvertimeCount}`);
  }
  if (abnormalHoursCount > 0) {
    keyInsights.push(`ساعات غير طبيعية: ${abnormalHoursCount}`);
  }
  if (totalDuplicatesRemoved > 0) {
    keyInsights.push(`بصمات مكررة مصفّاة: ${totalDuplicatesRemoved}`);
  }
  if (fridayCount > 0) {
    keyInsights.push(
      `دوام جمعة: ${fridayCount}${fridayNonStandardCount > 0 ? ` (${fridayNonStandardCount} خارج النافذة)` : ''}`
    );
  }

  const fileLabel =
    Array.isArray(fileNames) && fileNames.length > 0 ? ` (${fileNames.join('، ')})` : '';
  const summaryParts: string[] = [
    `تم إجراء فحص محلي فوري بالكامل${fileLabel} لـ ${safeRecords.length} سجل يخص ${byEmp.size} موظفاً دون الحاجة لمفتاح API أو إنترنت.`,
  ];
  if (anomalies.length === 0) {
    summaryParts.push('لم تُرصد أي أخطاء منطقية أو نقص بصمات أو تعارضات بين الورديات.');
  } else {
    summaryParts.push(
      `تم رصد ${anomalies.length} ملاحظة (معروض أهم ${displayedAnomalies.length} منها مرتبة حسب الأهمية).`
    );
  }

  return {
    overall_health: overallHealth,
    audit_summary: summaryParts.join(' '),
    analyzed_employees_count: byEmp.size,
    analyzed_records_count: safeRecords.length,
    key_insights: keyInsights,
    anomalies: displayedAnomalies,
    reviewed_at: new Date().toISOString(),
    auditSource: 'local',
  };
}

