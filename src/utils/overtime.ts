import { AttendanceRecord, Employee, PayrollRecord, Shift } from '../types';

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

const SKIP_OVERTIME_STATUSES = new Set([
  'absent',
  'leave',
  'sick_leave',
  'casual_leave',
  'annual_leave',
  'work_injury',
]);

export function parseYMDLocal(dateStr?: string): Date | null {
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
  return dt;
}

export function isFridayDate(dateStr?: string): boolean {
  const dt = parseYMDLocal(dateStr);
  return dt !== null && dt.getDay() === 5;
}

export function getArabicDayName(dateStr?: string): string {
  const dt = parseYMDLocal(dateStr);
  if (!dt) return '';
  const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  return days[dt.getDay()];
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

function stripEmpPrefix(val?: string): string {
  return String(val || '')
    .replace(/[\uFFFD\?]/g, '')
    .trim()
    .replace(/^(emp-dat-|emp-xls-|emp-bio-|emp-|DAT-)/i, '');
}

export function findMatchingEmployee(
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
    const byIdOrCode = employees.find((e) => {
      if (!e) return false;
      const eId = (e.id || '').replace(/[\uFFFD\?]/g, '').trim();
      const eCode = (e.employeeCode || '').replace(/[\uFFFD\?]/g, '').trim();
      const eIqama = (e.iqamaOrIdNumber || '').replace(/[\uFFFD\?]/g, '').trim();

      if (
        eId === cleanId ||
        eCode === cleanId ||
        eIqama === cleanId ||
        (strippedId && (eCode === strippedId || eId === strippedId || eIqama === strippedId))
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

    if (byIdOrCode) return byIdOrCode;
  }

  const cleanName = (employeeName || '').replace(/[\uFFFD\?]/g, '').trim();
  if (cleanName.length >= 2 && !cleanName.startsWith('موظف بصمة رقم')) {
    return employees.find((e) => (e.name || '').trim() === cleanName);
  }

  return undefined;
}

function circularMinuteDistance(m1: number, m2: number): number {
  const diff = Math.abs(m1 - m2);
  return Math.min(diff, 1440 - diff);
}

export function findMatchingShiftForRecord(
  rec: AttendanceRecord,
  shifts: Shift[] = [],
  isFriday: boolean
): Shift | undefined {
  if (!shifts || shifts.length === 0) return undefined;

  const dayName = getArabicDayName(rec.date);
  let candidateShifts = shifts.filter((s) => {
    if (!s.activeDays || s.activeDays.length === 0) return !isFriday;
    if (dayName) return s.activeDays.includes(dayName);
    return isFriday ? s.activeDays.includes('الجمعة') : s.activeDays.some((d) => d !== 'الجمعة');
  });

  if (candidateShifts.length === 0) {
    candidateShifts = isFriday
      ? shifts.filter((s) => s.activeDays?.includes('الجمعة'))
      : shifts.filter((s) => !s.activeDays || s.activeDays.some((d) => d !== 'الجمعة'));
  }

  if (candidateShifts.length === 0) {
    candidateShifts = shifts;
  }

  if (rec.shiftName) {
    const exactMatch = candidateShifts.find(
      (s) => s.name === rec.shiftName || s.id === rec.shiftName
    );
    if (exactMatch) return exactMatch;
  }

  const checkInMins = parseTimeToMinutes(rec.checkIn);
  if (checkInMins !== null) {
    let best = candidateShifts[0];
    let minDist = Infinity;
    for (const s of candidateShifts) {
      const startMins = parseTimeToMinutes(s.startTime);
      if (startMins !== null) {
        const dist = circularMinuteDistance(checkInMins, startMins);
        if (dist < minDist) {
          minDist = dist;
          best = s;
        }
      }
    }
    return best;
  }

  return candidateShifts[0];
}

export function calculateRecordOvertime(
  rec: AttendanceRecord,
  shifts: Shift[] = [],
  options?: {
    minExtraMinutes?: number;
    nightStartHour?: number;
    nightEndHour?: number;
  }
): RecordOvertimeBreakdown {
  const minExtraMinutes = options?.minExtraMinutes ?? 20;
  const nightStartMins = (options?.nightStartHour ?? 20) * 60; // 20:00
  const nightEndMins = (options?.nightEndHour ?? 6) * 60;     // 06:00

  const isFriday = isFridayDate(rec.date);

  if (!rec || (rec.status && SKIP_OVERTIME_STATUSES.has(rec.status))) {
    return {
      isFriday,
      fridayWorked: false,
      fridayHours: 0,
      dayHours: 0,
      nightHours: 0,
      incompleteCheckout: false,
      workedHours: 0,
    };
  }

  const inMins = parseTimeToMinutes(rec.checkIn);
  const outMins = parseTimeToMinutes(rec.checkOut);

  if (inMins === null) {
    return {
      isFriday,
      fridayWorked: false,
      fridayHours: 0,
      dayHours: 0,
      nightHours: 0,
      incompleteCheckout: false,
      workedHours: 0,
    };
  }

  const workedMins =
    outMins !== null
      ? outMins >= inMins
        ? outMins - inMins
        : outMins + 1440 - inMins
      : 0;

  if (isFriday) {
    if (outMins === null || workedMins <= 0) {
      return {
        isFriday: true,
        fridayWorked: true,
        fridayHours: 0,
        dayHours: 0,
        nightHours: 0,
        incompleteCheckout: true,
        workedHours: 0,
      };
    }

    const validWorkedMins = workedMins <= 20 * 60 ? workedMins : 0;
    const fridayHours = Math.round((validWorkedMins / 60) * 100) / 100;

    return {
      isFriday: true,
      fridayWorked: true,
      fridayHours,
      dayHours: 0,
      nightHours: 0,
      incompleteCheckout: false,
      workedHours: fridayHours,
    };
  }

  // Regular day (Saturday - Thursday): calculate extra hours beyond shift workingHours
  if (outMins === null || workedMins <= 0 || workedMins > 20 * 60) {
    return {
      isFriday: false,
      fridayWorked: false,
      fridayHours: 0,
      dayHours: 0,
      nightHours: 0,
      incompleteCheckout: false,
      workedHours: 0,
    };
  }

  const matchedShift = findMatchingShiftForRecord(rec, shifts, false);
  const standardHours = matchedShift?.workingHours && matchedShift.workingHours > 0 ? matchedShift.workingHours : 8;
  const standardMins = Math.round(standardHours * 60);
  const extraMins = workedMins - standardMins;

  if (extraMins < minExtraMinutes) {
    return {
      isFriday: false,
      fridayWorked: false,
      fridayHours: 0,
      dayHours: 0,
      nightHours: 0,
      incompleteCheckout: false,
      workedHours: Math.round((workedMins / 60) * 100) / 100,
    };
  }

  const otStart = inMins + standardMins;
  const otEnd = inMins + workedMins;
  let dayMins = 0;
  let nightMins = 0;

  for (let m = otStart; m < otEnd; m++) {
    const mod = ((m % 1440) + 1440) % 1440;
    if (mod >= nightStartMins || mod < nightEndMins) {
      nightMins++;
    } else {
      dayMins++;
    }
  }

  return {
    isFriday: false,
    fridayWorked: false,
    fridayHours: 0,
    dayHours: Math.round((dayMins / 60) * 100) / 100,
    nightHours: Math.round((nightMins / 60) * 100) / 100,
    incompleteCheckout: false,
    workedHours: Math.round((workedMins / 60) * 100) / 100,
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
  month: string
): Map<string, AttendanceOvertimeSummary> {
  const result = new Map<string, AttendanceOvertimeSummary>();
  if (!month) return result;

  // Deduplicate attendance records per employee + date, keeping the record with more complete times
  const dedupedDayMap = new Map<string, { rec: AttendanceRecord; matchedEmp?: Employee; canonicalKey: string }>();

  for (const rec of attendanceRecords) {
    if (!rec || !rec.date || !rec.date.startsWith(month)) continue;

    const matchedEmp = findMatchingEmployee(rec.employeeId, rec.employeeName, employees);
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
    const breakdown = calculateRecordOvertime(rec, shifts);

    if (
      !breakdown.fridayWorked &&
      breakdown.dayHours <= 0 &&
      breakdown.nightHours <= 0
    ) {
      return;
    }

    let summary = result.get(canonicalKey);
    if (!summary) {
      const fallbackCode = stripEmpPrefix(rec.employeeId) || '-';
      summary = {
        canonicalKey,
        employeeId: matchedEmp?.id || rec.employeeId || canonicalKey,
        employeeCode: matchedEmp?.employeeCode || fallbackCode,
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
        matchedEmployee: matchedEmp,
      };
      result.set(canonicalKey, summary);
    }

    if (breakdown.fridayWorked) {
      summary.fridayDaysCount += 1;
      summary.fridayHours = Math.round((summary.fridayHours + breakdown.fridayHours) * 100) / 100;
      if (!summary.fridayDates.includes(rec.date)) {
        summary.fridayDates.push(rec.date);
      }
      if (breakdown.incompleteCheckout) {
        summary.incompleteFridayCount += 1;
      }
    }

    if (breakdown.dayHours > 0 || breakdown.nightHours > 0) {
      summary.dayHours = Math.round((summary.dayHours + breakdown.dayHours) * 100) / 100;
      summary.nightHours = Math.round((summary.nightHours + breakdown.nightHours) * 100) / 100;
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
  fridayHours: number
): PayrollRecord {
  const otRateDay = rec.overtimeRateDay !== undefined ? Number(rec.overtimeRateDay) : 1.5;
  const otRateNight = rec.overtimeRateNight !== undefined ? Number(rec.overtimeRateNight) : 2.0;
  const otRateFriday = rec.fridayOvertimeRate !== undefined ? Number(rec.fridayOvertimeRate) : 2.0;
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
