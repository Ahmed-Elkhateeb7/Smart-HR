import { AttendanceRecord, CompanySettings, Employee, PayrollRecord, Shift } from '../types';
import { initialCompanySettings } from '../data/initialData';
import {
  evaluateAllAttendanceRecords,
  evaluateAttendanceRecord,
  findShiftByKind,
  getArabicDayName,
  isFridayDate,
  matchEmployeeForRecord,
  parseTimeToMinutes,
  parseYMDLocal,
  resolveAttendanceSettings,
} from './attendanceEngine';

export interface AttendanceOvertimeSummary {
  canonicalKey: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  position: string;
  department: string;
  baseSalary: number;
  allowances: number;
  socialInsurance: number;
  fridayHours: number;
  fridayDaysCount: number;
  fridayDates: string[];
  incompleteFridayCount: number;
  dayHours: number;
  nightHours: number;
  extraHoursDates: string[];
  halfDaysCount: number;
  totalDelayMinutes: number;
  absenceDays: number;
  absentDates: string[];
  presentDays: number;
  leaveDays: number;
  matchedEmployee?: Employee;
}

export interface RecordOvertimeBreakdown {
  isFriday: boolean;
  fridayWorked: boolean;
  fridayHours: number;
  dayHours: number;
  nightHours: number;
  incompleteCheckout: boolean;
  workedHours: number;
}

export { parseYMDLocal, isFridayDate, getArabicDayName, parseTimeToMinutes };
export const findMatchingEmployee = matchEmployeeForRecord;

const EXEMPT_ABSENCE_STATUSES = new Set<string>([
  'leave',
  'on_leave',
  'sick_leave',
  'casual_leave',
  'annual_leave',
  'mission',
  'work_injury',
  'holiday',
  'official_holiday',
]);

function stripEmpPrefix(val?: string): string {
  return String(val || '')
    .replace(/[\uFFFD\?]/g, '')
    .trim()
    .replace(/^(emp-dat-|emp-xls-|emp-bio-|emp-|DAT-)/i, '');
}

/**
 * Returns YYYY-MM-DD strings for all working days (non-Friday) in the given YYYY-MM month.
 * If the month is the current month, stops at referenceDate (today) so future days aren't counted absent.
 * If the month is in the future, returns an empty array.
 */
export function getWorkingDatesInMonth(month: string, referenceDate?: Date): string[] {
  const match = String(month || '').trim().match(/^(\d{4})-(\d{2})$/);
  if (!match) return [];
  const year = parseInt(match[1], 10);
  const monthIdx = parseInt(match[2], 10) - 1;
  if (isNaN(year) || isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return [];

  const now = referenceDate || new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  if (month > currentMonthKey) return [];

  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const maxDay = month === currentMonthKey ? Math.min(daysInMonth, now.getDate()) : daysInMonth;

  const dates: string[] = [];
  for (let d = 1; d <= maxDay; d++) {
    const dt = new Date(year, monthIdx, d);
    // Friday is weekly off (getDay() === 5)
    if (dt.getDay() === 5) continue;
    dates.push(`${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return dates;
}

export function calculateAbsenceDeduction(baseSalary: number, absenceDays: number): number {
  const salary = Math.max(0, Number(baseSalary) || 0);
  const days = Math.max(0, Number(absenceDays) || 0);
  if (salary <= 0 || days <= 0) return 0;
  return Math.round((salary / 30) * days);
}

export function calculateFlatFridayOvertime(
  fridayDaysWorked: number,
  fridayFlatRate: number
): number {
  const days = Math.max(0, Number(fridayDaysWorked) || 0);
  const rate = Math.max(0, Number(fridayFlatRate) || 0);
  if (days <= 0 || rate <= 0) return 0;
  return Math.round(days * rate);
}

export function calculatePayrollNetSalary(rec: Partial<PayrollRecord>): number {
  const baseSalary = Math.max(0, Number(rec.baseSalary) || 0);
  const allowances = Math.max(0, Number(rec.allowances) || 0);
  const otherAllowances = Math.max(0, Number(rec.otherAllowances) || 0);
  const bonus = Math.max(0, Number(rec.bonus) || 0);
  const overtimePay = Math.max(0, Number(rec.overtimePay) || 0);
  const fridayOvertime = Math.max(0, Number(rec.fridayOvertime) || 0);

  const deductions = Math.max(0, Number(rec.deductions) || 0);
  const latePenaltyDeduction = Math.max(0, Number(rec.latePenaltyDeduction) || 0);
  const absenceDeduction = Math.max(0, Number(rec.absenceDeduction) || 0);
  const loanInstallment = Math.max(0, Number(rec.loanInstallment) || 0);
  const socialInsurance = Math.max(0, Number(rec.socialInsurance) || 0);

  return Math.round(
    baseSalary +
      allowances +
      otherAllowances +
      bonus +
      overtimePay +
      fridayOvertime -
      (deductions + latePenaltyDeduction + absenceDeduction + loanInstallment + socialInsurance)
  );
}

export function findMatchingShiftForRecord(
  rec: AttendanceRecord,
  shifts: Shift[] = [],
  isFriday: boolean
): Shift | undefined {
  const evaluated = evaluateAttendanceRecord(rec, undefined, shifts, initialCompanySettings);
  return shifts.find((s) => s.id === evaluated.shiftId || s.name === evaluated.shiftName) ||
    findShiftByKind(shifts, isFriday ? 'friday_1' : 1);
}

export function calculateRecordOvertime(
  rec: AttendanceRecord,
  shifts: Shift[] = [],
  options?: {
    minExtraMinutes?: number;
    nightStartHour?: number;
    nightEndHour?: number;
    companySettings?: CompanySettings;
    employee?: Employee;
  }
): RecordOvertimeBreakdown {
  const settingsOverride: Partial<CompanySettings> = {
    ...(options?.companySettings || {}),
    ...(options?.minExtraMinutes !== undefined ? { overtimeMinMinutes: options.minExtraMinutes } : {}),
    ...(options?.nightStartHour !== undefined ? { nightStartHour: options.nightStartHour } : {}),
    ...(options?.nightEndHour !== undefined ? { nightEndHour: options.nightEndHour } : {}),
  };

  const evaluated = evaluateAttendanceRecord(rec, options?.employee, shifts, settingsOverride);
  const isFriday = isFridayDate(rec.date);
  const hasValidIn = Boolean(evaluated.checkIn && evaluated.checkIn !== '-');
  const hasValidOut = Boolean(evaluated.checkOut && evaluated.checkOut !== '-');

  return {
    isFriday,
    fridayWorked: isFriday && hasValidIn,
    fridayHours: evaluated.fridayOvertimeHours || 0,
    dayHours: evaluated.dayOvertimeHours || 0,
    nightHours: evaluated.nightOvertimeHours || 0,
    incompleteCheckout: isFriday && hasValidIn && !hasValidOut,
    workedHours: evaluated.actualWorkedHours || 0,
  };
}

export function getAvailableAttendanceMonths(attendanceRecords: AttendanceRecord[] = []): string[] {
  const months = new Set<string>();
  for (const rec of attendanceRecords) {
    if (rec?.date && /^\d{4}-\d{2}/.test(rec.date)) {
      months.add(rec.date.slice(0, 7));
    }
  }
  return Array.from(months).sort().reverse();
}

export function aggregateMonthlyAttendanceOvertime(
  attendanceRecords: AttendanceRecord[] = [],
  shifts: Shift[] = [],
  employees: Employee[] = [],
  month: string,
  companySettings?: CompanySettings,
  referenceDate?: Date
): Map<string, AttendanceOvertimeSummary> {
  const result = new Map<string, AttendanceOvertimeSummary>();
  if (!month) return result;

  // Evaluate all attendance records first so weekly rotation / inferred shifts / cross-midnight / settings apply uniformly
  const monthRecordsRaw = attendanceRecords.filter((rec) => rec?.date && rec.date.startsWith(month));
  const hasMonthAttendance = monthRecordsRaw.length > 0;
  const evaluatedMonthRecords = evaluateAllAttendanceRecords(
    monthRecordsRaw,
    employees,
    shifts,
    companySettings
  );

  // Deduplicate by canonical employee + date
  const dedupedDayMap = new Map<
    string,
    { rec: AttendanceRecord; matchedEmp?: Employee; canonicalKey: string }
  >();

  for (const rec of evaluatedMonthRecords) {
    const matchedEmp = matchEmployeeForRecord(rec.employeeId, rec.employeeName, employees);
    const canonicalKey = matchedEmp
      ? matchedEmp.id
      : stripEmpPrefix(rec.employeeId) || (rec.employeeName || '').trim() || rec.id;

    const dayKey = `${canonicalKey}___${rec.date}`;
    const existing = dedupedDayMap.get(dayKey);

    if (!existing) {
      dedupedDayMap.set(dayKey, { rec, matchedEmp, canonicalKey });
    } else {
      const existingHasOut = Boolean(existing.rec.checkOut && existing.rec.checkOut !== '-');
      const currentHasOut = Boolean(rec.checkOut && rec.checkOut !== '-');
      const existingHasIn = Boolean(existing.rec.checkIn && existing.rec.checkIn !== '-');
      const currentHasIn = Boolean(rec.checkIn && rec.checkIn !== '-');
      if ((!existingHasOut && currentHasOut) || (!existingHasIn && currentHasIn)) {
        dedupedDayMap.set(dayKey, { rec, matchedEmp: matchedEmp || existing.matchedEmp, canonicalKey });
      }
    }
  }

  const ensureSummary = (
    canonicalKey: string,
    matchedEmp?: Employee,
    rec?: AttendanceRecord
  ): AttendanceOvertimeSummary => {
    let summary = result.get(canonicalKey);
    if (!summary) {
      const fallbackCode = stripEmpPrefix(rec?.employeeId) || '-';
      summary = {
        canonicalKey,
        employeeId: matchedEmp?.id || rec?.employeeId || canonicalKey,
        employeeCode: matchedEmp?.employeeCode || rec?.employeeCode || fallbackCode,
        employeeName: matchedEmp?.name || rec?.employeeName || `موظف (${fallbackCode})`,
        position: matchedEmp?.position || 'موظف',
        department: matchedEmp?.department || rec?.department || 'عام',
        baseSalary: matchedEmp?.baseSalary || 0,
        allowances: matchedEmp
          ? (matchedEmp.housingAllowance || 0) +
            (matchedEmp.transportAllowance || 0) +
            (matchedEmp.otherAllowances || 0)
          : 0,
        socialInsurance: matchedEmp?.gosiInsurance || 0,
        fridayHours: 0,
        fridayDaysCount: 0,
        fridayDates: [],
        incompleteFridayCount: 0,
        dayHours: 0,
        nightHours: 0,
        extraHoursDates: [],
        halfDaysCount: 0,
        totalDelayMinutes: 0,
        absenceDays: 0,
        absentDates: [],
        presentDays: 0,
        leaveDays: 0,
        matchedEmployee: matchedEmp,
      };
      result.set(canonicalKey, summary);
    }
    return summary;
  };

  // Seed all known employees so absence days are computed even if an employee has zero punches in the month
  for (const emp of employees) {
    if (!emp?.id) continue;
    ensureSummary(emp.id, emp);
  }

  // Track which non-Friday dates have an attendance/leave/absent record per employee
  const empDateStatusMap = new Map<string, Map<string, AttendanceRecord>>();

  dedupedDayMap.forEach(({ rec, matchedEmp, canonicalKey }) => {
    const summary = ensureSummary(canonicalKey, matchedEmp, rec);

    let dateMap = empDateStatusMap.get(canonicalKey);
    if (!dateMap) {
      dateMap = new Map<string, AttendanceRecord>();
      empDateStatusMap.set(canonicalKey, dateMap);
    }
    dateMap.set(rec.date, rec);

    const statusStr = String(rec.status || '').toLowerCase();
    const isExemptLeave = EXEMPT_ABSENCE_STATUSES.has(statusStr);
    const isAbsent = statusStr === 'absent';
    const isFriday = isFridayDate(rec.date);
    const hasValidIn = Boolean(rec.checkIn && rec.checkIn !== '-');
    const hasValidOut = Boolean(rec.checkOut && rec.checkOut !== '-');
    const fridayWorked = isFriday && !isAbsent && !isExemptLeave && hasValidIn && hasValidOut;
    const incompleteFriday = isFriday && !isAbsent && !isExemptLeave && hasValidIn && !hasValidOut;
    const fridayHours = rec.fridayOvertimeHours || 0;
    const dayHours = rec.dayOvertimeHours || 0;
    const nightHours = rec.nightOvertimeHours || 0;

    if (rec.halfDayDeduction) summary.halfDaysCount += 1;
    summary.totalDelayMinutes += rec.delayMinutes || 0;

    if (isExemptLeave) {
      summary.leaveDays += 1;
    } else if (!isAbsent && hasValidIn && !isFriday) {
      summary.presentDays += 1;
    }

    if (fridayWorked || incompleteFriday) {
      summary.fridayDaysCount += 1;
      summary.fridayHours = Math.round((summary.fridayHours + fridayHours) * 100) / 100;
      if (!summary.fridayDates.includes(rec.date)) {
        summary.fridayDates.push(rec.date);
      }
      if (incompleteFriday) {
        summary.incompleteFridayCount += 1;
      }
    }

    if (!isFriday && (dayHours > 0 || nightHours > 0)) {
      summary.dayHours = Math.round((summary.dayHours + dayHours) * 100) / 100;
      summary.nightHours = Math.round((summary.nightHours + nightHours) * 100) / 100;
      if (!summary.extraHoursDates.includes(rec.date)) {
        summary.extraHoursDates.push(rec.date);
      }
    }
  });

  // Calculate absence days for every tracked employee:
  // 1) Any non-Friday date explicitly marked 'absent'
  // 2) If attendance data exists for the month: any working day (non-Friday, up to today) with no record at all
  // Excludes: Fridays, official holidays, approved leaves, pre-joinDate days, and future days
  const workingDates = getWorkingDatesInMonth(month, referenceDate);

  result.forEach((summary, canonicalKey) => {
    const dateMap = empDateStatusMap.get(canonicalKey);
    const absentSet = new Set<string>();
    const joinDate = summary.matchedEmployee?.joinDate?.trim();
    const hasValidJoinDate = Boolean(joinDate && /^\d{4}-\d{2}-\d{2}$/.test(joinDate));

    // Explicit 'absent' records on non-Friday days (always counted even if month is partially imported)
    if (dateMap) {
      dateMap.forEach((rec, dateStr) => {
        if (isFridayDate(dateStr)) return;
        const statusStr = String(rec.status || '').toLowerCase();
        if (statusStr === 'absent') {
          absentSet.add(dateStr);
        }
      });
    }

    // Missing working days (only when the month actually has attendance records loaded)
    if (hasMonthAttendance) {
      for (const workDate of workingDates) {
        if (hasValidJoinDate && workDate < (joinDate as string)) continue;
        const rec = dateMap?.get(workDate);
        if (!rec) {
          absentSet.add(workDate);
        }
      }
    }

    summary.absentDates = Array.from(absentSet).sort();
    summary.absenceDays = summary.absentDates.length;
    summary.fridayDates.sort();
    summary.extraHoursDates.sort();
  });

  return result;
}

export function applyOvertimeToPayrollRecord(
  rec: PayrollRecord,
  dayHours: number,
  nightHours: number,
  fridayHours: number,
  companySettings?: CompanySettings,
  options?: {
    fridayDaysWorked?: number;
    absenceDays?: number;
    preserveExistingAbsence?: boolean;
  }
): PayrollRecord {
  const settings = resolveAttendanceSettings(companySettings);
  const otRateDay = rec.overtimeRateDay !== undefined ? Number(rec.overtimeRateDay) : 1.5;
  const otRateNight = rec.overtimeRateNight !== undefined ? Number(rec.overtimeRateNight) : 2.0;
  const otRateFriday =
    rec.fridayOvertimeRate !== undefined ? Number(rec.fridayOvertimeRate) : settings.fridayOvertimeRate;
  const baseSalary = Number(rec.baseSalary) >= 0 ? Number(rec.baseSalary) : 0;
  const hourlyRate = baseSalary / 240;

  // Regular overtime (day & night ONLY — Friday overtime is strictly flat-rate per day, never hourly)
  const otPayDay = dayHours * hourlyRate * otRateDay;
  const otPayNight = nightHours * hourlyRate * otRateNight;
  const regularOvertimeHours = Math.round((dayHours + nightHours) * 100) / 100;
  const regularOvertimePay = Math.round(otPayDay + otPayNight);

  // Flat-rate Friday overtime (separate column & field — never merged with allowances/bonus/regular OT)
  const fridayDaysWorked =
    options?.fridayDaysWorked !== undefined
      ? Math.max(0, Number(options.fridayDaysWorked) || 0)
      : Math.max(0, Number(rec.fridayDaysWorked) || 0);
  const fridayOvertime = calculateFlatFridayOvertime(fridayDaysWorked, settings.fridayFlatRate);

  // Absence days deduction: (baseSalary / 30) * absenceDays
  const absenceDays = options?.preserveExistingAbsence
    ? Math.max(0, Number(rec.absenceDays) || 0)
    : options?.absenceDays !== undefined
      ? Math.max(0, Number(options.absenceDays) || 0)
      : Math.max(0, Number(rec.absenceDays) || 0);
  const absenceDeduction = calculateAbsenceDeduction(baseSalary, absenceDays);

  const nextRec: PayrollRecord = {
    ...rec,
    overtimeHoursDay: dayHours,
    overtimeHoursNight: nightHours,
    overtimeRateDay: otRateDay,
    overtimeRateNight: otRateNight,
    fridayOvertimeHours: fridayHours,
    fridayOvertimeRate: otRateFriday,
    fridayOvertimePay: fridayOvertime,
    fridayDaysWorked,
    fridayOvertime,
    overtimeHours: regularOvertimeHours,
    overtimePay: regularOvertimePay,
    absenceDays,
    absenceDeduction,
  };

  nextRec.netSalary = calculatePayrollNetSalary(nextRec);
  return nextRec;
}
