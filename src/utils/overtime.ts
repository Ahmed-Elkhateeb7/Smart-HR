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

function stripEmpPrefix(val?: string): string {
  return String(val || '')
    .replace(/[\uFFFD\?]/g, '')
    .trim()
    .replace(/^(emp-dat-|emp-xls-|emp-bio-|emp-|DAT-)/i, '');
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
  companySettings?: CompanySettings
): Map<string, AttendanceOvertimeSummary> {
  const result = new Map<string, AttendanceOvertimeSummary>();
  if (!month) return result;

  // Evaluate all attendance records first so weekly rotation / inferred shifts / cross-midnight / settings apply uniformly
  const monthRecordsRaw = attendanceRecords.filter((rec) => rec?.date && rec.date.startsWith(month));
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

  dedupedDayMap.forEach(({ rec, matchedEmp, canonicalKey }) => {
    const isFriday = isFridayDate(rec.date);
    const hasValidIn = Boolean(rec.checkIn && rec.checkIn !== '-');
    const hasValidOut = Boolean(rec.checkOut && rec.checkOut !== '-');
    const fridayWorked = isFriday && hasValidIn && hasValidOut;
    const incompleteFriday = isFriday && hasValidIn && !hasValidOut;
    const fridayHours = rec.fridayOvertimeHours || 0;
    const dayHours = rec.dayOvertimeHours || 0;
    const nightHours = rec.nightOvertimeHours || 0;

    if (!fridayWorked && !incompleteFriday && dayHours <= 0 && nightHours <= 0) {
      return;
    }

    let summary = result.get(canonicalKey);
    if (!summary) {
      const fallbackCode = stripEmpPrefix(rec.employeeId) || '-';
      summary = {
        canonicalKey,
        employeeId: matchedEmp?.id || rec.employeeId || canonicalKey,
        employeeCode: matchedEmp?.employeeCode || rec.employeeCode || fallbackCode,
        employeeName: matchedEmp?.name || rec.employeeName || `موظف (${fallbackCode})`,
        position: matchedEmp?.position || 'موظف',
        department: matchedEmp?.department || rec.department || 'عام',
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
        matchedEmployee: matchedEmp,
      };
      result.set(canonicalKey, summary);
    }

    if (rec.halfDayDeduction) summary.halfDaysCount += 1;
    summary.totalDelayMinutes += rec.delayMinutes || 0;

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

    if (dayHours > 0 || nightHours > 0) {
      summary.dayHours = Math.round((summary.dayHours + dayHours) * 100) / 100;
      summary.nightHours = Math.round((summary.nightHours + nightHours) * 100) / 100;
      if (!summary.extraHoursDates.includes(rec.date)) {
        summary.extraHoursDates.push(rec.date);
      }
    }
  });

  result.forEach((s) => {
    s.fridayDates.sort();
    s.extraHoursDates.sort();
  });

  return result;
}

export function applyOvertimeToPayrollRecord(
  rec: PayrollRecord,
  dayHours: number,
  nightHours: number,
  fridayHours: number,
  companySettings?: CompanySettings
): PayrollRecord {
  const settings = resolveAttendanceSettings(companySettings);
  const otRateDay = rec.overtimeRateDay !== undefined ? Number(rec.overtimeRateDay) : 1.5;
  const otRateNight = rec.overtimeRateNight !== undefined ? Number(rec.overtimeRateNight) : 2.0;
  const otRateFriday =
    rec.fridayOvertimeRate !== undefined ? Number(rec.fridayOvertimeRate) : settings.fridayOvertimeRate;
  const baseSalary = Number(rec.baseSalary) >= 0 ? Number(rec.baseSalary) : 0;
  const hourlyRate = baseSalary / 240;

  const otPayDay = dayHours * hourlyRate * otRateDay;
  const otPayNight = nightHours * hourlyRate * otRateNight;
  const otPayFriday = fridayHours * hourlyRate * otRateFriday;

  return {
    ...rec,
    overtimeHoursDay: dayHours,
    overtimeHoursNight: nightHours,
    overtimeRateDay: otRateDay,
    overtimeRateNight: otRateNight,
    fridayOvertimeHours: fridayHours,
    fridayOvertimeRate: otRateFriday,
    fridayOvertimePay: Math.round(otPayFriday),
    overtimeHours: Math.round((dayHours + nightHours + fridayHours) * 100) / 100,
    overtimePay: Math.round(otPayDay + otPayNight + otPayFriday),
  };
}
