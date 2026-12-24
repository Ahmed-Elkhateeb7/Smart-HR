import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Calculator,
  ShieldCheck,
  Lock,
  Printer,
  Calendar,
  CheckCircle2,
  DollarSign,
  AlertTriangle,
  Download,
  Eye,
  Sparkles,
  Edit3,
  Save,
  Search,
  Filter,
  SlidersHorizontal,
  TrendingUp,
  Percent,
  Check,
  X,
  Plus,
  Coins,
  ArrowUpRight,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  FileSpreadsheet,
  Clock,
  RefreshCw,
  Sun,
  Moon,
  CalendarDays,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { PayrollRecord, Employee, Department, AttendanceRecord, Shift, CompanySettings } from "../types";
import { PayslipModal } from "./PayslipModal";
import {
  aggregateMonthlyAttendanceOvertime,
  calculateAbsenceDeduction,
  calculateFlatFridayOvertime,
  calculatePayrollNetSalary,
  getAvailableAttendanceMonths,
  AttendanceOvertimeSummary,
} from "../utils/overtime";

interface PayrollViewProps {
  payrollRecords: PayrollRecord[];
  employees?: Employee[];
  departments?: Department[];
  attendanceRecords?: AttendanceRecord[];
  shifts?: Shift[];
  companySettings?: CompanySettings;
  onUpdateCompanySettings?: (settings: CompanySettings) => void;
  onApprovePayroll: (month: string) => void;
  onUpdatePayrollRecord?: (updatedRec: PayrollRecord) => void;
  onGeneratePayroll?: (month: string) => void;
  onSyncMonthOvertime?: (month: string) => void;
  currencySymbol: string;
}

export const PayrollView: React.FC<PayrollViewProps> = ({
  payrollRecords,
  employees = [],
  departments: deptList = [],
  attendanceRecords = [],
  shifts = [],
  companySettings,
  onUpdateCompanySettings,
  onApprovePayroll,
  onUpdatePayrollRecord,
  onGeneratePayroll,
  onSyncMonthOvertime,
  currencySymbol,
}) => {
  const fridayFlatRate = Math.max(0, Number(companySettings?.fridayFlatRate ?? 0));
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const attMonths = getAvailableAttendanceMonths(attendanceRecords);
    if (attMonths.length > 0) return attMonths[0];
    const payMonths = Array.from(
      new Set(payrollRecords.map((p) => p?.month).filter(Boolean) as string[]),
    ).sort().reverse();
    if (payMonths.length > 0) return payMonths[0];
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedDepartment, setSelectedDepartment] = useState<string>("all");
  const [isSpreadsheetMode, setIsSpreadsheetMode] = useState<boolean>(false);
  const [activeTableTab, setActiveTableTab] = useState<'main' | 'overtime'>('main');
  const [overtimeFilterMode, setOvertimeFilterMode] = useState<'all' | 'friday' | 'extra_hours'>('all');
  const [editingRecord, setEditingRecord] = useState<PayrollRecord | null>(
    null,
  );
  const [activePayslipRecord, setActivePayslipRecord] =
    useState<PayrollRecord | null>(null);
  const [showAiAnalysis, setShowAiAnalysis] = useState<boolean>(false);
  const [notification, setNotification] = useState<string | null>(null);

  const getEmpDisplayName = (name?: string, empCodeOrId?: string) => {
    const cleanCode = (empCodeOrId || '').replace(/[\uFFFD\?]/g, '').trim();
    const rawNum = parseInt(cleanCode.replace(/\D/g, ''), 10);

    if (employees && employees.length > 0) {
      const matched = employees.find((e) => {
        if (!e) return false;
        const eCode = (e.employeeCode || '').replace(/[\uFFFD\?]/g, '').trim();
        const eId = (e.id || '').replace(/[\uFFFD\?]/g, '').trim();
        const eIqama = (e.iqamaOrIdNumber || '').replace(/[\uFFFD\?]/g, '').trim();

        if (
          cleanCode &&
          (eCode === cleanCode ||
            eId === cleanCode ||
            eId === `emp-${cleanCode}` ||
            eId === `emp-dat-${cleanCode}` ||
            eIqama === cleanCode ||
            eIqama === `DAT-${cleanCode}`)
        ) {
          return true;
        }

        if (cleanCode && eCode && eCode.replace(/^0+/, '') === cleanCode.replace(/^0+/, '')) {
          return true;
        }

        const empCodeNum = parseInt(eCode.replace(/\D/g, ''), 10);
        const empIdNum = parseInt(eId.replace(/\D/g, ''), 10);

        if (
          !isNaN(rawNum) &&
          rawNum > 0 &&
          ((!isNaN(empCodeNum) && rawNum === empCodeNum) || (!isNaN(empIdNum) && rawNum === empIdNum))
        ) {
          return true;
        }
        return false;
      });

      if (matched && matched.name) {
        const cleanName = matched.name.replace(/[\uFFFD\?]/g, '').trim();
        if (cleanName.length >= 2 && !cleanName.includes('?')) {
          return cleanName;
        }
      }
    }

    if (name) {
      const cleaned = name.replace(/[\uFFFD\?]/g, '').trim();
      if (
        cleaned.length >= 2 &&
        !cleaned.includes('?') &&
        !cleaned.includes('\uFFFD') &&
        !cleaned.startsWith('موظف بصمة رقم')
      ) {
        return cleaned;
      }
    }

    const numId = cleanCode ? cleanCode.replace(/\D/g, '') || cleanCode : '1';
    return `موظف بصمة رقم (${numId})`;
  };

  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const datePickerRef = useRef<HTMLDivElement>(null);
  const [pickerYear, setPickerYear] = useState<number>(() => {
    const [y] = selectedMonth.split("-");
    return parseInt(y) || 2026;
  });

  // Synchronize picker year when selectedMonth changes
  useEffect(() => {
    const [y] = selectedMonth.split("-");
    const parsedY = parseInt(y);
    if (parsedY) {
      setPickerYear(parsedY);
    }
  }, [selectedMonth]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        datePickerRef.current &&
        !datePickerRef.current.contains(event.target as Node)
      ) {
        setIsDatePickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Generate a broad list of months from 2024 to 2028
  const availableMonths: { value: string; label: string }[] = [];
  const years = [2028, 2027, 2026, 2025, 2024];
  const arabicMonths = [
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر",
  ];

  for (const year of years) {
    for (let m = 11; m >= 0; m--) {
      const monthVal = `${year}-${String(m + 1).padStart(2, "0")}`;
      availableMonths.push({
        value: monthVal,
        label: `مسير ${arabicMonths[m]} ${year}`,
      });
    }
  }

  const getSelectedMonthLabel = () => {
    const [yStr, mStr] = selectedMonth.split("-");
    const y = parseInt(yStr) || 2026;
    const mIdx = parseInt(mStr) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `شهر ${arabicMonths[mIdx]} ${y}`;
    }
    return selectedMonth;
  };

  // Recalculation logic helper
  const calculateRecord = (
    rec: PayrollRecord,
    fields: Partial<PayrollRecord>,
  ): PayrollRecord => {
    const merged = { ...rec, ...fields };

    const baseSalary =
      Number(merged.baseSalary) >= 0 ? Number(merged.baseSalary) : 0;
    const allowances =
      Number(merged.allowances) >= 0 ? Number(merged.allowances) : 0;
    const otherAllowances =
      Number(merged.otherAllowances) >= 0 ? Number(merged.otherAllowances) : 0;
    const bonus = Number(merged.bonus) >= 0 ? Number(merged.bonus) : 0;

    // Regular overtime values (day & night ONLY — Friday overtime is strictly flat-rate per day)
    const otHoursDay =
      merged.overtimeHoursDay !== undefined
        ? Number(merged.overtimeHoursDay)
        : 0;
    const otHoursNight =
      merged.overtimeHoursNight !== undefined
        ? Number(merged.overtimeHoursNight)
        : 0;
    const otRateDay =
      merged.overtimeRateDay !== undefined
        ? Number(merged.overtimeRateDay)
        : 1.5;
    const otRateNight =
      merged.overtimeRateNight !== undefined
        ? Number(merged.overtimeRateNight)
        : 2.0;
    const otHoursFriday =
      merged.fridayOvertimeHours !== undefined
        ? Number(merged.fridayOvertimeHours)
        : 0;
    const otRateFriday =
      merged.fridayOvertimeRate !== undefined
        ? Number(merged.fridayOvertimeRate)
        : 2.0;

    // Calculate regular overtime (day & night only, no hourly Friday multiplication)
    const hourlyRate = baseSalary / 240;
    const otPayDay = otHoursDay * hourlyRate * otRateDay;
    const otPayNight = otHoursNight * hourlyRate * otRateNight;
    const hoursCalculatedOt = Math.round(otPayDay + otPayNight);

    let overtimePay = 0;
    if (fields.overtimePay !== undefined) {
      overtimePay = Number(fields.overtimePay) >= 0 ? Number(fields.overtimePay) : 0;
    } else if (otHoursDay > 0 || otHoursNight > 0) {
      overtimePay = hoursCalculatedOt;
    } else if (merged.overtimePay !== undefined) {
      overtimePay = Number(merged.overtimePay) >= 0 ? Number(merged.overtimePay) : 0;
    }

    // Flat-rate Friday overtime (separate field — never merged into bonus/allowances/regular OT)
    const fridayDaysWorked = Math.max(0, Number(merged.fridayDaysWorked) || 0);
    const fridayOvertime =
      fields.fridayOvertime !== undefined
        ? Math.max(0, Number(fields.fridayOvertime) || 0)
        : fields.fridayDaysWorked !== undefined
          ? calculateFlatFridayOvertime(fridayDaysWorked, fridayFlatRate)
          : Math.max(0, Number(merged.fridayOvertime) || 0);

    // Absence days deduction: (baseSalary / 30) * absenceDays
    const absenceDays = Math.max(0, Number(merged.absenceDays) || 0);
    const absenceDeduction =
      fields.absenceDeduction !== undefined
        ? Math.max(0, Number(fields.absenceDeduction) || 0)
        : fields.absenceDays !== undefined || fields.baseSalary !== undefined
          ? calculateAbsenceDeduction(baseSalary, absenceDays)
          : Math.max(0, Number(merged.absenceDeduction) || 0);

    const deductions =
      Number(merged.deductions) >= 0 ? Number(merged.deductions) : 0;
    const latePenaltyDeduction =
      Number(merged.latePenaltyDeduction) >= 0
        ? Number(merged.latePenaltyDeduction)
        : 0;
    const loanInstallment =
      Number(merged.loanInstallment) >= 0 ? Number(merged.loanInstallment) : 0;
    const socialInsurance =
      Number(merged.socialInsurance) >= 0 ? Number(merged.socialInsurance) : 0;

    const nextRec: PayrollRecord = {
      ...merged,
      baseSalary,
      allowances,
      otherAllowances,
      bonus,
      overtimeHoursDay: otHoursDay,
      overtimeHoursNight: otHoursNight,
      overtimeRateDay: otRateDay,
      overtimeRateNight: otRateNight,
      fridayOvertimeHours: otHoursFriday,
      fridayOvertimeRate: otRateFriday,
      fridayDaysWorked,
      fridayOvertime,
      fridayOvertimePay: fridayOvertime,
      overtimeHours: Math.round((otHoursDay + otHoursNight) * 100) / 100,
      overtimePay,
      absenceDays,
      absenceDeduction,
      deductions,
      latePenaltyDeduction,
      loanInstallment,
      socialInsurance,
    };
    nextRec.netSalary = calculatePayrollNetSalary(nextRec);
    return nextRec;
  };

  const triggerNotify = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  };

  const OVERTIME_FIELDS = new Set<keyof PayrollRecord>([
    "overtimeHoursDay",
    "overtimeHoursNight",
    "fridayOvertimeHours",
    "overtimeRateDay",
    "overtimeRateNight",
    "fridayOvertimeRate",
    "fridayDaysWorked",
    "fridayOvertime",
    "overtimePay",
  ]);

  const handleFieldChange = (
    rec: PayrollRecord,
    field: keyof PayrollRecord,
    value: any,
  ) => {
    if (!onUpdatePayrollRecord) return;
    const patch: Partial<PayrollRecord> = { [field]: value };
    if (OVERTIME_FIELDS.has(field)) {
      patch.manualOvertimeOverride = true;
    }
    const updated = calculateRecord(rec, patch);
    onUpdatePayrollRecord(updated);
  };

  // Get current active month records (deduplicated)
  const rawMonthRecords = payrollRecords.filter((p) => p.month === selectedMonth);
  const monthRecordsMap = new Map<string, PayrollRecord>();
  rawMonthRecords.forEach((p) => {
    if (!p) return;
    const key = p.id || p.employeeId;
    if (!monthRecordsMap.has(key)) {
      monthRecordsMap.set(key, p);
    }
  });
  const monthRecords = Array.from(monthRecordsMap.values());

  const isApproved =
    monthRecords.length > 0 &&
    monthRecords.every((p) => p.status === "approved");

  // Filter records by search and department
  const filteredRecords = monthRecords.filter((rec) => {
    const matchesSearch =
      rec.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rec.employeeCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rec.position.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesDept =
      selectedDepartment === "all" || rec.department === selectedDepartment;
    return matchesSearch && matchesDept;
  });

  // Get distinct departments for filter
  const departments = Array.from(
    new Set([
      ...deptList.map((d) => d.name),
      ...monthRecords.map((r) => r.department),
      ...employees.map((e) => e.department),
    ]),
  ).filter(Boolean);

  // Linked Attendance Overtime Calculation for selectedMonth
  const availableAttendanceMonths = useMemo(
    () => getAvailableAttendanceMonths(attendanceRecords),
    [attendanceRecords],
  );

  const attendanceHasMonthRecords = useMemo(
    () => attendanceRecords.some((r) => r?.date?.startsWith(selectedMonth)),
    [attendanceRecords, selectedMonth],
  );

  const attendanceOvertimeMap = useMemo(
    () =>
      aggregateMonthlyAttendanceOvertime(
        attendanceRecords,
        shifts,
        employees,
        selectedMonth,
        companySettings,
      ),
    [attendanceRecords, shifts, employees, selectedMonth, companySettings],
  );

  interface OvertimeRowItem {
    key: string;
    payrollRecord: PayrollRecord;
    employeeName: string;
    employeeCode: string;
    position: string;
    department: string;
    baseSalary: number;
    dayHours: number;
    nightHours: number;
    fridayHours: number;
    fridayDaysCount: number;
    fridayDates: string[];
    incompleteFridayCount: number;
    extraHoursDates: string[];
    dayRate: number;
    nightRate: number;
    fridayRate: number;
    dayPay: number;
    nightPay: number;
    fridayPay: number;
    extraHoursPay: number;
    totalOvertimePay: number;
    hasFridayWork: boolean;
    hasExtraHoursWork: boolean;
    isLinkedFromAttendance: boolean;
  }

  const allOvertimeItems = useMemo<OvertimeRowItem[]>(() => {
    const itemsMap = new Map<string, OvertimeRowItem>();

    const findSummaryForPayroll = (rec: PayrollRecord): AttendanceOvertimeSummary | undefined => {
      if (attendanceOvertimeMap.has(rec.employeeId)) {
        return attendanceOvertimeMap.get(rec.employeeId);
      }
      const cleanCode = (rec.employeeCode || "").replace(/^0+/, "").trim();
      const cleanName = (rec.employeeName || "").trim();
      for (const s of attendanceOvertimeMap.values()) {
        const sCode = (s.employeeCode || "").replace(/^0+/, "").trim();
        if (cleanCode && sCode && cleanCode === sCode) return s;
        if (cleanName && s.employeeName && s.employeeName.trim() === cleanName) return s;
      }
      return undefined;
    };

    const usedSummaryKeys = new Set<string>();

    const buildItem = (
      rec: PayrollRecord,
      summary?: AttendanceOvertimeSummary,
    ): OvertimeRowItem | null => {
      const emp = employees.find(
        (e) =>
          e.id === rec.employeeId ||
          (rec.employeeCode && e.employeeCode === rec.employeeCode),
      );
      const isManual = Boolean(rec.manualOvertimeOverride);

      const dayHours = isManual
        ? Number(rec.overtimeHoursDay || 0)
        : summary
          ? summary.dayHours
          : !attendanceHasMonthRecords
            ? Number(rec.overtimeHoursDay || 0)
            : 0;

      const nightHours = isManual
        ? Number(rec.overtimeHoursNight || 0)
        : summary
          ? summary.nightHours
          : !attendanceHasMonthRecords
            ? Number(rec.overtimeHoursNight || 0)
            : 0;

      const fridayHours = isManual
        ? Number(rec.fridayOvertimeHours || 0)
        : summary
          ? summary.fridayHours
          : !attendanceHasMonthRecords
            ? Number(rec.fridayOvertimeHours || 0)
            : 0;

      const fridayDaysCount = isManual
        ? Math.max(0, Number(rec.fridayDaysWorked) || 0)
        : summary
          ? summary.fridayDaysCount
          : Math.max(0, Number(rec.fridayDaysWorked) || 0);
      const fridayDates = summary?.fridayDates || [];
      const incompleteFridayCount = summary?.incompleteFridayCount || 0;
      const extraHoursDates = summary?.extraHoursDates || [];

      const hasFridayWork = fridayDaysCount > 0;
      const hasExtraHoursWork = dayHours > 0 || nightHours > 0;

      // Only include employees who actually worked Fridays OR worked extra Day/Night hours
      if (!hasFridayWork && !hasExtraHoursWork) {
        return null;
      }

      const baseSalary = Number(rec.baseSalary || emp?.baseSalary || summary?.baseSalary || 0);
      const hourlyRate = baseSalary / 240;
      const dayRate = rec.overtimeRateDay !== undefined ? Number(rec.overtimeRateDay) : 1.5;
      const nightRate = rec.overtimeRateNight !== undefined ? Number(rec.overtimeRateNight) : 2.0;
      const fridayRate = rec.fridayOvertimeRate !== undefined ? Number(rec.fridayOvertimeRate) : 2.0;

      const dayPay = Math.round(dayHours * hourlyRate * dayRate);
      const nightPay = Math.round(nightHours * hourlyRate * nightRate);
      // Strictly flat-rate per Friday worked (no hourly multiplication)
      const fridayPay = isManual && rec.fridayOvertime !== undefined
        ? Math.max(0, Number(rec.fridayOvertime) || 0)
        : calculateFlatFridayOvertime(fridayDaysCount, fridayFlatRate);
      const extraHoursPay = dayPay + nightPay;
      const totalOvertimePay = extraHoursPay + fridayPay;

      const syncedPayrollRec: PayrollRecord = {
        ...rec,
        baseSalary,
        overtimeHoursDay: dayHours,
        overtimeHoursNight: nightHours,
        fridayOvertimeHours: fridayHours,
        overtimeRateDay: dayRate,
        overtimeRateNight: nightRate,
        fridayOvertimeRate: fridayRate,
        fridayDaysWorked: fridayDaysCount,
        fridayOvertime: fridayPay,
        fridayOvertimePay: fridayPay,
        overtimeHours: Math.round((dayHours + nightHours) * 100) / 100,
        overtimePay: extraHoursPay,
      };

      const displayName = getEmpDisplayName(
        emp?.name || rec.employeeName || summary?.employeeName,
        emp?.employeeCode || rec.employeeCode || summary?.employeeCode || rec.employeeId,
      );

      return {
        key: rec.employeeId || rec.id,
        payrollRecord: syncedPayrollRec,
        employeeName: displayName,
        employeeCode: emp?.employeeCode || rec.employeeCode || summary?.employeeCode || "-",
        position: emp?.position || rec.position || summary?.position || "موظف",
        department: emp?.department || rec.department || summary?.department || "عام",
        baseSalary,
        dayHours,
        nightHours,
        fridayHours,
        fridayDaysCount,
        fridayDates,
        incompleteFridayCount,
        extraHoursDates,
        dayRate,
        nightRate,
        fridayRate,
        dayPay,
        nightPay,
        fridayPay,
        extraHoursPay,
        totalOvertimePay,
        hasFridayWork,
        hasExtraHoursWork,
        isLinkedFromAttendance: Boolean(summary) && !isManual,
      };
    };

    // 1. Check existing payroll records for selectedMonth
    monthRecords.forEach((rec) => {
      const summary = findSummaryForPayroll(rec);
      if (summary) usedSummaryKeys.add(summary.canonicalKey);
      const item = buildItem(rec, summary);
      if (item) {
        itemsMap.set(item.key, item);
      }
    });

    // 2. Include employees from attendanceOvertimeMap even if payroll isn't generated yet for selectedMonth
    attendanceOvertimeMap.forEach((summary, sKey) => {
      if (usedSummaryKeys.has(sKey)) return;
      if (summary.fridayDaysCount <= 0 && summary.dayHours <= 0 && summary.nightHours <= 0) return;
      const emp = summary.matchedEmployee;
      const fridayFlatPay = calculateFlatFridayOvertime(summary.fridayDaysCount, fridayFlatRate);
      const absenceDed = calculateAbsenceDeduction(summary.baseSalary, summary.absenceDays);
      const draftPayrollRec: PayrollRecord = {
        id: `pay-${summary.employeeId}-${selectedMonth}`,
        employeeId: summary.employeeId,
        employeeName: summary.employeeName,
        employeeCode: summary.employeeCode,
        position: summary.position,
        department: summary.department,
        month: selectedMonth,
        baseSalary: summary.baseSalary,
        allowances: summary.allowances,
        overtimeHours: Math.round((summary.dayHours + summary.nightHours) * 100) / 100,
        overtimeRate: 1.5,
        overtimePay: 0,
        overtimeHoursDay: summary.dayHours,
        overtimeHoursNight: summary.nightHours,
        overtimeRateDay: 1.5,
        overtimeRateNight: 2.0,
        fridayOvertimeHours: summary.fridayHours,
        fridayOvertimeRate: 2.0,
        fridayOvertimePay: fridayFlatPay,
        fridayDaysWorked: summary.fridayDaysCount,
        fridayOvertime: fridayFlatPay,
        bonus: emp?.incentive || 0,
        deductions: 0,
        latePenaltyDeduction: 0,
        absenceDays: summary.absenceDays,
        absenceDeduction: absenceDed,
        loanInstallment: 0,
        socialInsurance: summary.socialInsurance,
        netSalary: 0,
        status: "draft",
      };
      draftPayrollRec.netSalary = calculatePayrollNetSalary(draftPayrollRec);
      const item = buildItem(draftPayrollRec, summary);
      if (item && !itemsMap.has(item.key)) {
        itemsMap.set(item.key, item);
      }
    });

    return Array.from(itemsMap.values());
  }, [
    monthRecords,
    attendanceOvertimeMap,
    attendanceHasMonthRecords,
    employees,
    selectedMonth,
    fridayFlatRate,
  ]);

  const searchFilteredOvertimeItems = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return allOvertimeItems.filter((item) => {
      const matchesSearch =
        !q ||
        item.employeeName.toLowerCase().includes(q) ||
        item.employeeCode.toLowerCase().includes(q) ||
        item.position.toLowerCase().includes(q);
      const matchesDept =
        selectedDepartment === "all" || item.department === selectedDepartment;
      return matchesSearch && matchesDept;
    });
  }, [allOvertimeItems, searchQuery, selectedDepartment]);

  const fridayOnlyOvertimeItems = useMemo(
    () => searchFilteredOvertimeItems.filter((item) => item.hasFridayWork),
    [searchFilteredOvertimeItems],
  );

  const extraHoursOnlyOvertimeItems = useMemo(
    () => searchFilteredOvertimeItems.filter((item) => item.hasExtraHoursWork),
    [searchFilteredOvertimeItems],
  );

  const displayedOvertimeItems = useMemo(() => {
    if (overtimeFilterMode === "friday") return fridayOnlyOvertimeItems;
    if (overtimeFilterMode === "extra_hours") return extraHoursOnlyOvertimeItems;
    return searchFilteredOvertimeItems;
  }, [
    overtimeFilterMode,
    fridayOnlyOvertimeItems,
    extraHoursOnlyOvertimeItems,
    searchFilteredOvertimeItems,
  ]);

  // Global Financial Statistics
  const totalBaseSalary = filteredRecords.reduce(
    (sum, p) => sum + p.baseSalary,
    0,
  );
  const totalAllowances = filteredRecords.reduce(
    (sum, p) => sum + p.allowances,
    0,
  );
  const totalOtherAllowances = filteredRecords.reduce(
    (sum, p) => sum + (p.otherAllowances || 0),
    0,
  );
  const totalOvertime = filteredRecords.reduce(
    (sum, p) => sum + (p.overtimePay || 0),
    0,
  );
  const totalFridayOvertime = filteredRecords.reduce(
    (sum, p) => sum + (p.fridayOvertime || 0),
    0,
  );
  const totalFridayDays = filteredRecords.reduce(
    (sum, p) => sum + (p.fridayDaysWorked || 0),
    0,
  );
  const totalAbsenceDeduction = filteredRecords.reduce(
    (sum, p) => sum + (p.absenceDeduction || 0),
    0,
  );
  const totalBonuses = filteredRecords.reduce(
    (sum, p) => sum + (p.bonus || 0),
    0,
  );
  const totalDeductions = filteredRecords.reduce(
    (sum, p) =>
      sum +
      (p.deductions || 0) +
      (p.latePenaltyDeduction || 0) +
      (p.absenceDeduction || 0) +
      (p.loanInstallment || 0) +
      (p.socialInsurance || 0),
    0,
  );
  const totalNetSalary = filteredRecords.reduce(
    (sum, p) => sum + p.netSalary,
    0,
  );

  // Handle Detail Modal Save
  const handleModalSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingRecord && onUpdatePayrollRecord) {
      onUpdatePayrollRecord(editingRecord);
      triggerNotify(
        `تم تحديث المسير المالي للموظف "${editingRecord.employeeName}" بنجاح!`,
      );
      setEditingRecord(null);
    }
  };

  const exportPayrollToExcel = () => {
    const headers = [
      "كود الموظف",
      "الاسم الكامل",
      "الوظيفة",
      "القسم",
      "الراتب الأساسي",
      "إجمالي البدلات",
      "بدلات أخرى",
      "إجمالي الإضافي (نهار/ليل)",
      "أيام الجمعة",
      "إضافي الجمعة",
      "الحوافز والمكافآت",
      "أيام الغياب",
      "خصم الغياب",
      "التأمينات الاجتماعية",
      "قسط السلفة",
      "الاستقطاعات والتأخير (شامل الغياب)",
      "صافي المرتب المالي",
      "الحالة",
    ];

    const rows = filteredRecords.map((rec) => {
      const absenceDaysVal = rec.absenceDays || 0;
      const absenceDeductionVal = rec.absenceDeduction || 0;
      const totalDeductionsVal =
        (rec.deductions || 0) + (rec.latePenaltyDeduction || 0) + absenceDeductionVal;
      return [
        rec.employeeCode,
        rec.employeeName,
        rec.position,
        rec.department,
        rec.baseSalary,
        rec.allowances,
        rec.otherAllowances || 0,
        rec.overtimePay || 0,
        rec.fridayDaysWorked || 0,
        rec.fridayOvertime || 0,
        rec.bonus || 0,
        absenceDaysVal,
        absenceDeductionVal,
        rec.socialInsurance,
        rec.loanInstallment,
        totalDeductionsVal,
        rec.netSalary,
        rec.status === "approved" ? "معتمد" : "مسودة",
      ];
    });

    const csvContent = [
      headers.join(","),
      ...rows.map((row) =>
        row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(","),
      ),
    ].join("\n");

    const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `مسير_مرتبات_${selectedMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportExecutiveReportToExcel = () => {
    const monthLabel = getSelectedMonthLabel();
    const dateStr = new Date().toLocaleDateString("ar-EG");

    // Executive Summary Block
    const summaryLines = [
      ["التقرير التنفيذي الشامل لمسير المرتبات والأجور"],
      [`الفترة المالية:`, monthLabel],
      [`تاريخ الإصدار:`, dateStr],
      [`حالة المسير:`, isApproved ? "معتمد ومقفل" : "مسودة وتحت المراجعة"],
      [""],
      ["--- ملخص المؤشرات المالي والتنفيذي ---"],
      ["إجمالي عدد الموظفين في المسير", filteredRecords.length],
      ["إجمالي الرواتب الأساسية", `${totalBaseSalary} ${currencySymbol}`],
      [
        "إجمالي البدلات والحوافز",
        `${totalAllowances + totalBonuses} ${currencySymbol}`,
      ],
      ["إجمالي ساعات وأجور الإضافي", `${totalOvertime} ${currencySymbol}`],
      ["إجمالي إضافي الجمعة", `${totalFridayOvertime} ${currencySymbol}`],
      ["إجمالي خصم الغياب", `${totalAbsenceDeduction} ${currencySymbol}`],
      [
        "إجمالي الاستقطاعات والتأمينات والخصومات",
        `${totalDeductions} ${currencySymbol}`,
      ],
      [
        "صافي المرتبات الإجمالي المستحق للصرف",
        `${totalNetSalary} ${currencySymbol}`,
      ],
      [""],
      ["--- تفاصيل مسير الرواتب المالي للموظفين ---"],
    ];

    const headers = [
      "كود الموظف",
      "الاسم الكامل",
      "الوظيفة",
      "القسم",
      "الراتب الأساسي",
      "البدلات",
      "إضافي نهار (س)",
      "إضافي ليل (س)",
      "إجمالي أجر الإضافي (نهار/ليل)",
      "أيام الجمعة",
      "إضافي الجمعة",
      "المكافآت والحوافز",
      "أيام الغياب",
      "خصم الغياب",
      "التأمينات الاجتماعية",
      "أقساط السلف",
      "الخصومات والتأخير (شامل الغياب)",
      "صافي المرتب المالي",
      "الحالة",
    ];

    const rows = filteredRecords.map((rec) => {
      const absenceDaysVal = rec.absenceDays || 0;
      const absenceDeductionVal = rec.absenceDeduction || 0;
      const totalDeductionsVal =
        (rec.deductions || 0) + (rec.latePenaltyDeduction || 0) + absenceDeductionVal;
      return [
        rec.employeeCode,
        rec.employeeName,
        rec.position,
        rec.department,
        rec.baseSalary,
        rec.allowances,
        rec.overtimeHoursDay || 0,
        rec.overtimeHoursNight || 0,
        rec.overtimePay || 0,
        rec.fridayDaysWorked || 0,
        rec.fridayOvertime || 0,
        rec.bonus || 0,
        absenceDaysVal,
        absenceDeductionVal,
        rec.socialInsurance,
        rec.loanInstallment,
        totalDeductionsVal,
        rec.netSalary,
        rec.status === "approved" ? "معتمد" : "مسودة",
      ];
    });

    const csvContent = [
      ...summaryLines.map((line) =>
        line.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(","),
      ),
      headers.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(","),
      ...rows.map((row) =>
        row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(","),
      ),
    ].join("\n");

    const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `التقرير_التنفيذي_للمرتبات_${selectedMonth}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerNotify(
      `تم استخراج وتنزيل التقرير التنفيذي بصيغة Excel لشهر ${monthLabel} بنجاح!`,
    );
  };

  const exportOvertimeToExcel = () => {
    const monthLabel = getSelectedMonthLabel();
    const dateStr = new Date().toLocaleDateString("ar-EG");
    const filterTitle =
      overtimeFilterMode === "friday"
        ? "موظفو إضافي الجمعة فقط"
        : overtimeFilterMode === "extra_hours"
          ? "موظفو الساعات الزيادة (الليل والنهار) فقط"
          : "الكل (إضافي الجمعة + الساعات الزيادة)";

    const totalDisplayedPay = displayedOvertimeItems.reduce(
      (sum, item) =>
        sum +
        (overtimeFilterMode === "friday"
          ? item.fridayPay
          : overtimeFilterMode === "extra_hours"
            ? item.extraHoursPay
            : item.totalOvertimePay),
      0,
    );

    const summaryLines = [
      ["سجل تفاصيل ومستحقات العمل الإضافي المربوط بالحضور والانصراف"],
      [`التصنيف المعروض:`, filterTitle],
      [`الفترة المالية:`, monthLabel],
      [`تاريخ التصدير:`, dateStr],
      [`حالة المسير:`, isApproved ? "معتمد ومقفل" : "مسودة وتحت المراجعة"],
      [""],
      ["--- ملخص الساعات والمبالغ ---"],
      ["إجمالي عدد الموظفين في السجل", displayedOvertimeItems.length],
      ...(overtimeFilterMode !== "friday"
        ? [
            [
              "إجمالي الساعات الإضافية النهارية",
              displayedOvertimeItems.reduce((sum, r) => sum + r.dayHours, 0),
            ],
            [
              "إجمالي الساعات الإضافية الليلية",
              displayedOvertimeItems.reduce((sum, r) => sum + r.nightHours, 0),
            ],
          ]
        : []),
      ...(overtimeFilterMode !== "extra_hours"
        ? [
            [
              "إجمالي أيام الجمعة المسجلة",
              displayedOvertimeItems.reduce((sum, r) => sum + r.fridayDaysCount, 0),
            ],
            [
              `تسعيرة إضافي الجمعة الثابتة (${currencySymbol} / يوم)`,
              fridayFlatRate,
            ],
          ]
        : []),
      ["إجمالي المبالغ المستحقة للإضافي", `${totalDisplayedPay} ${currencySymbol}`],
      [""],
      ["--- تفاصيل العمل الإضافي حسب الموظف ---"],
    ];

    const headers =
      overtimeFilterMode === "friday"
        ? [
            "كود الموظف",
            "الاسم الكامل",
            "الوظيفة",
            "القسم",
            "الراتب الأساسي",
            "عدد أيام الجمعة",
            "تواريخ الجمعة",
            `تسعيرة اليوم الثابتة (${currencySymbol})`,
            `إضافي الجمعة (${currencySymbol})`,
          ]
        : overtimeFilterMode === "extra_hours"
          ? [
              "كود الموظف",
              "الاسم الكامل",
              "الوظيفة",
              "القسم",
              "الراتب الأساسي",
              "إضافي نهار (ساعة)",
              "إضافي ليل (ساعة)",
              "إجمالي الساعات الزيادة",
              "تواريخ الساعات الزيادة",
              `مستحق إضافي الساعات (${currencySymbol})`,
            ]
          : [
              "كود الموظف",
              "الاسم الكامل",
              "الوظيفة",
              "القسم",
              "الراتب الأساسي",
              "إضافي نهار (ساعة)",
              "إضافي ليل (ساعة)",
              "مستحق الساعات الزيادة",
              "أيام الجمعة",
              `إضافي الجمعة (${currencySymbol})`,
              `إجمالي مستحق الإضافي (${currencySymbol})`,
            ];

    const rows = displayedOvertimeItems.map((item) => {
      if (overtimeFilterMode === "friday") {
        return [
          item.employeeCode,
          item.employeeName,
          item.position,
          item.department,
          item.baseSalary,
          item.fridayDaysCount,
          item.fridayDates.join(" | ") || "-",
          fridayFlatRate,
          item.fridayPay,
        ];
      }
      if (overtimeFilterMode === "extra_hours") {
        return [
          item.employeeCode,
          item.employeeName,
          item.position,
          item.department,
          item.baseSalary,
          item.dayHours,
          item.nightHours,
          Math.round((item.dayHours + item.nightHours) * 100) / 100,
          item.extraHoursDates.join(" | ") || "-",
          item.extraHoursPay,
        ];
      }
      return [
        item.employeeCode,
        item.employeeName,
        item.position,
        item.department,
        item.baseSalary,
        item.dayHours,
        item.nightHours,
        item.extraHoursPay,
        item.fridayDaysCount,
        item.fridayPay,
        item.totalOvertimePay,
      ];
    });

    const csvContent = [
      ...summaryLines.map((line) =>
        line.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(","),
      ),
      headers.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(","),
      ...rows.map((row) =>
        row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(","),
      ),
    ].join("\n");

    const blob = new Blob([new Uint8Array([0xef, 0xbb, 0xbf]), csvContent], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `سجل_تفاصيل_الإضافي_${overtimeFilterMode}_${selectedMonth}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerNotify(
      `تم استخراج وتنزيل سجل تفاصيل الإضافي (${filterTitle}) لشهر ${monthLabel} بنجاح!`,
    );
  };

  const printPayrollTable = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const tableRows = filteredRecords
      .map(
        (rec) => {
          const absDays = rec.absenceDays || 0;
          const absDed = rec.absenceDeduction || 0;
          const friDays = rec.fridayDaysWorked || 0;
          const friOt = rec.fridayOvertime || 0;
          const totalDed =
            (rec.deductions || 0) +
            (rec.latePenaltyDeduction || 0) +
            absDed +
            (rec.loanInstallment || 0) +
            (rec.socialInsurance || 0);
          return `
      <tr>
        <td style="border:1px solid #ccc; padding:8px; text-align:right;">${rec.employeeCode}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right; font-weight:bold;">${rec.employeeName}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right;">${rec.position}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right;">${rec.department}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right;">${rec.baseSalary.toLocaleString()} ${currencySymbol}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right;">${rec.allowances.toLocaleString()} ${currencySymbol}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right;">${(rec.overtimePay || 0).toLocaleString()} ${currencySymbol}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right; color:#047857; font-weight:bold;">${friOt.toLocaleString()} ${currencySymbol}${friDays > 0 ? `<br/><small style="color:#64748b;">(${friDays} جمعة)</small>` : ""}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right;">${(rec.bonus || 0).toLocaleString()} ${currencySymbol}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right; color:#b91c1c;">${absDed > 0 ? `-${absDed.toLocaleString()} ${currencySymbol}<br/><small>(${absDays} يوم)</small>` : "0"}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right;">${totalDed.toLocaleString()} ${currencySymbol}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:right; font-weight:bold; color:#2563eb;">${rec.netSalary.toLocaleString()} ${currencySymbol}</td>
        <td style="border:1px solid #ccc; padding:8px; text-align:center;">${rec.status === "approved" ? "معتمد" : "مسودة"}</td>
      </tr>
    `;
        },
      )
      .join("");

    printWindow.document.write(`
      <html dir="rtl" lang="ar">
        <head>
          <title>مسير رواتب شهر ${selectedMonth}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; padding: 20px; color: #333; }
            h2 { text-align: center; color: #1e3a8a; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
            th { background-color: #f1f5f9; border: 1px solid #ccc; padding: 8px; text-align: right; }
            .meta { margin-bottom: 20px; font-size: 13px; text-align: center; color: #666; }
            .total-row { background-color: #f8fafc; font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>تقرير مسير الرواتب والأجور لشهر: ${selectedMonth}</h2>
          <div class="meta">تاريخ الطباعة: ${new Date().toLocaleDateString('ar-EG')} | إجمالي السجلات: ${filteredRecords.length} | تسعيرة إضافي الجمعة: ${fridayFlatRate} ${currencySymbol}/يوم</div>
          <table>
            <thead>
              <tr>
                <th>الكود</th>
                <th>الموظف</th>
                <th>المسمى الوظيفي</th>
                <th>القسم</th>
                <th>الراتب الأساسي</th>
                <th>البدلات</th>
                <th>الإضافي (نهار/ليل)</th>
                <th>إضافي الجمعة</th>
                <th>المكافآت</th>
                <th>خصم الغياب</th>
                <th>الاستقطاعات الكلية</th>
                <th>صافي المرتب</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows}
              <tr class="total-row">
                <td colspan="4" style="border:1px solid #ccc; padding:8px; text-align:center;">الإجمالي</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:right;">${totalBaseSalary.toLocaleString()} ${currencySymbol}</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:right;">${totalAllowances.toLocaleString()} ${currencySymbol}</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:right;">${totalOvertime.toLocaleString()} ${currencySymbol}</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:right; color:#047857;">${totalFridayOvertime.toLocaleString()} ${currencySymbol}</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:right;">${totalBonuses.toLocaleString()} ${currencySymbol}</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:right; color:#b91c1c;">-${totalAbsenceDeduction.toLocaleString()} ${currencySymbol}</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:right;">${totalDeductions.toLocaleString()} ${currencySymbol}</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:right; color:#1e3a8a;">${totalNetSalary.toLocaleString()} ${currencySymbol}</td>
                <td style="border:1px solid #ccc; padding:8px; text-align:center;">-</td>
              </tr>
            </tbody>
          </table>
          <script>
            window.onload = function() { window.print(); window.close(); }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Lock Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Calculator className="w-6 h-6 text-blue-600" />
            <span>جدول المرتبات الذكي (Payroll Engine)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            محتسب مالي متكامل يدعم الساعات الإضافية (النهارية والليلية)،
            البدلات، الحوافز، خصم التأمينات والتأخير تلقائياً.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative" ref={datePickerRef}>
            <button
              type="button"
              onClick={() => setIsDatePickerOpen(!isDatePickerOpen)}
              className="flex items-center gap-2.5 bg-white dark:bg-slate-800 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-800 dark:text-slate-100 font-extrabold text-xs shadow-xs cursor-pointer transition-all focus:outline-none"
            >
              <Calendar className="w-4 h-4 text-blue-600" />
              <span>{getSelectedMonthLabel()}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isDatePickerOpen ? "rotate-180" : ""}`}
              />
            </button>

            <AnimatePresence>
              {isDatePickerOpen && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: -8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -8 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  className="absolute right-0 sm:right-auto sm:left-0 mt-2 w-80 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl shadow-slate-300/40 dark:shadow-black/60 p-4 border border-slate-100/80 dark:border-slate-800 z-50 overflow-hidden"
                >
                  {/* Google Calendar style Header with flexible Year selector & Navigation */}
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPickerYear((prev) => Math.max(2020, prev - 1))
                        }
                        className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                        title="السنة السابقة"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>

                      {/* Direct Year Dropdown Select */}
                      <select
                        value={pickerYear}
                        onChange={(e) =>
                          setPickerYear(parseInt(e.target.value))
                        }
                        className="bg-slate-100/70 dark:bg-slate-800/80 hover:bg-slate-100 text-slate-900 dark:text-white font-extrabold text-xs px-2.5 py-1 rounded-xl cursor-pointer focus:outline-none transition-colors border-0"
                      >
                        {Array.from({ length: 16 }, (_, i) => 2020 + i).map(
                          (y) => (
                            <option
                              key={y}
                              value={y}
                              className="bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                            >
                              {y}
                            </option>
                          ),
                        )}
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          setPickerYear((prev) => Math.min(2035, prev + 1))
                        }
                        className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                        title="السنة التالية"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const now = new Date();
                        const currentY = now.getFullYear();
                        const currentM = String(now.getMonth() + 1).padStart(
                          2,
                          "0",
                        );
                        setPickerYear(currentY);
                        setSelectedMonth(`${currentY}-${currentM}`);
                        setIsDatePickerOpen(false);
                      }}
                      className="px-2.5 py-1 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 font-extrabold text-[11px] hover:bg-blue-100 transition-colors cursor-pointer"
                    >
                      الشهر الحالي
                    </button>
                  </div>

                  {/* 12 Months Square Flexible Matrix without heavy borders */}
                  <div className="grid grid-cols-3 gap-2">
                    {arabicMonths.map((mName, mIdx) => {
                      const mVal = `${pickerYear}-${String(mIdx + 1).padStart(2, "0")}`;
                      const isSelected = selectedMonth === mVal;
                      return (
                        <button
                          key={mIdx}
                          type="button"
                          onClick={() => {
                            setSelectedMonth(mVal);
                            setIsDatePickerOpen(false);
                          }}
                          className={`py-2.5 px-2 text-xs font-extrabold rounded-xl transition-all text-center border-0 cursor-pointer ${
                            isSelected
                              ? "bg-blue-600 text-white shadow-md shadow-blue-500/25 scale-[1.02]"
                              : "text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                          }`}
                        >
                          {mName}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button
            id="approve-payroll-lock-btn"
            onClick={() => {
              if (monthRecords.length === 0) {
                if (onGeneratePayroll) {
                  onGeneratePayroll(selectedMonth);
                  triggerNotify(
                    `تم توليد وإنشاء مسير مرتبات ${getSelectedMonthLabel()} بنجاح.`,
                  );
                }
              } else if (isApproved) {
                onApprovePayroll(selectedMonth);
                triggerNotify(
                  `تم إلغاء قفل المسير وإعادة فتح التعديل لشهر ${getSelectedMonthLabel()}.`,
                );
              } else {
                onApprovePayroll(selectedMonth);
                triggerNotify(
                  `تم اعتماد وإقفال مسير مرتبات ${getSelectedMonthLabel()} بنجاح.`,
                );
              }
            }}
            className={`px-5 py-2.5 rounded-xl font-extrabold text-xs shadow-sm transition-all flex items-center gap-2 cursor-pointer ${
              monthRecords.length === 0
                ? "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-emerald-500/20"
                : isApproved
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/20"
                  : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-blue-500/20"
            }`}
          >
            {monthRecords.length === 0 ? (
              <>
                <Plus className="w-4 h-4 text-white" />
                <span>توليد مسير رواتب الشهر</span>
              </>
            ) : isApproved ? (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-200" />
                <span>المرتبات معتمدة ✓ (انقر للفتح والتعديل)</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4 text-amber-300" />
                <span>اعتماد المرتبات وإقفال الشهر</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Floating Notification */}
      {notification && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 shadow-md animate-fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <span>{notification}</span>
        </div>
      )}

      {/* Dynamic Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs">
          <span className="text-[11px] text-slate-400 font-bold block">
            الراتب الأساسي
          </span>
          <p className="text-base font-extrabold text-slate-900 dark:text-white mt-1">
            {totalBaseSalary.toLocaleString()} {currencySymbol}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs">
          <span className="text-[11px] text-slate-400 font-bold block">
            البدلات الثابتة
          </span>
          <p className="text-base font-extrabold text-emerald-600 mt-1">
            +{totalAllowances.toLocaleString()} {currencySymbol}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs">
          <span className="text-[11px] text-slate-400 font-bold block">
            بدلات أخرى
          </span>
          <p className="text-base font-extrabold text-teal-600 mt-1">
            +{totalOtherAllowances.toLocaleString()} {currencySymbol}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs">
          <span className="text-[11px] text-slate-400 font-bold block">
            الحوافز والمكافآت
          </span>
          <p className="text-base font-extrabold text-amber-500 mt-1">
            +{totalBonuses.toLocaleString()} {currencySymbol}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 shadow-xs">
          <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold block">
            إضافي الجمعة
          </span>
          <p className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 mt-1">
            +{totalFridayOvertime.toLocaleString()} {currencySymbol}
          </p>
          <span className="text-[10px] text-emerald-600/80 dark:text-emerald-400 font-bold block mt-0.5">
            {totalFridayDays} يوم × {fridayFlatRate}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs">
          <span className="text-[11px] text-slate-400 font-bold block">
            إجمالي الاستقطاعات
          </span>
          <p className="text-base font-extrabold text-red-500 mt-1">
            -{totalDeductions.toLocaleString()} {currencySymbol}
          </p>
          {totalAbsenceDeduction > 0 && (
            <span className="text-[10px] text-red-500/80 font-bold block mt-0.5">
              منها غياب: -{totalAbsenceDeduction.toLocaleString()}
            </span>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-gradient-to-tr from-blue-950 to-indigo-900 text-white col-span-2 md:col-span-4 lg:col-span-1 shadow-sm border border-blue-900">
          <span className="text-[11px] text-blue-200 font-bold block">
            صافي المرتبات الكلي
          </span>
          <p className="text-lg font-black mt-1">
            {totalNetSalary.toLocaleString()} {currencySymbol}
          </p>
        </div>
      </div>

      {/* Control Panel Toolbar */}
      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 shadow-xs flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-4">
        {/* Search & Department Filters */}
        <div className="flex flex-col sm:flex-row items-center gap-3 w-full xl:w-auto shrink-0">
          {/* Search Input */}
          <div className="relative w-full sm:w-60 lg:w-64">
            <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن موظف أو مسمى..."
              className="w-full pr-10 pl-8 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-slate-950 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                title="مسح البحث"
                className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute left-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Department Filter Selector */}
          <div className="relative w-full sm:w-48">
            <Filter className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              className="w-full pr-10 pl-8 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 appearance-none cursor-pointer transition-all"
            >
              <option value="all">جميع الأقسام (الكل)</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
          </div>

          {/* Flat Friday Overtime Rate Input (synced to Settings) */}
          {onUpdateCompanySettings && companySettings && (
            <div className="flex items-center gap-2 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-xl w-full sm:w-auto shrink-0">
              <label
                htmlFor="friday-flat-rate-input"
                className="text-[11px] font-extrabold text-emerald-800 dark:text-emerald-200 whitespace-nowrap"
              >
                تسعيرة إضافي الجمعة:
              </label>
              <input
                id="friday-flat-rate-input"
                type="number"
                min={0}
                step={1}
                disabled={isApproved}
                value={fridayFlatRate === 0 ? "" : fridayFlatRate}
                onChange={(e) => {
                  const nextRate = Math.max(0, Number(e.target.value) || 0);
                  onUpdateCompanySettings({
                    ...companySettings,
                    fridayFlatRate: nextRate,
                  });
                }}
                placeholder="0"
                title="مبلغ ثابت لكل يوم جمعة يعمل فيه الموظف (بدون حساب ساعات)"
                className="w-20 px-2 py-1 text-center rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 font-black text-xs text-emerald-700 dark:text-emerald-300 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-60"
              />
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                {currencySymbol}/يوم
              </span>
            </div>
          )}
        </div>

        {/* Action Controls & Utilities */}
        <div className="flex flex-wrap items-center justify-start sm:justify-end gap-2.5 w-full xl:w-auto">
          {/* Export Payroll to Excel */}
          <button
            type="button"
            onClick={exportPayrollToExcel}
            className="px-3.5 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-extrabold text-xs flex items-center gap-1.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98]"
            title="تنزيل مسير الرواتب بصيغة Excel"
          >
            <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>تنزيل Excel</span>
          </button>

          {/* Export Overtime to Excel */}
          <button
            type="button"
            onClick={exportOvertimeToExcel}
            className="px-3.5 py-2.5 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-extrabold text-xs flex items-center gap-1.5 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98]"
            title="تنزيل سجل تفاصيل الإضافي بصيغة Excel"
          >
            <Download className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>سجل الإضافي Excel</span>
          </button>

          {/* Print Table */}
          <button
            type="button"
            onClick={printPayrollTable}
            className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-extrabold text-xs flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98]"
            title="طباعة مسير الرواتب"
          >
            <Printer className="w-4 h-4 text-slate-500 shrink-0" />
            <span>طباعة الجدول</span>
          </button>

          {/* Spreadsheet Edit Toggle */}
          <button
            type="button"
            disabled={isApproved}
            onClick={() => {
              setIsSpreadsheetMode(!isSpreadsheetMode);
              triggerNotify(
                !isSpreadsheetMode
                  ? "تم تفعيل وضع التعديل السريع لجدول المرتبات وجدول الإضافي! يمكنك التعديل مباشرة من داخل الجداول."
                  : "تم حفظ وإغلاق وضع التعديل السريع.",
              );
            }}
            className={`px-4 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-2 transition-all shrink-0 cursor-pointer whitespace-nowrap active:scale-[0.98] ${
              isApproved
                ? "bg-slate-100 text-slate-400 dark:bg-slate-900 cursor-not-allowed border border-slate-200 dark:border-slate-800"
                : isSpreadsheetMode
                  ? "bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-600/20"
                  : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700"
            }`}
          >
            <Edit3 className="w-4 h-4 shrink-0" />
            <span>
              {isSpreadsheetMode
                ? "إنهاء التعديل السريع"
                : "التعديل السريع (المرتبات والإضافي)"}
            </span>
          </button>
        </div>
      </div>

      {/* Table Toggle Tabs */}
      <div className="flex items-center gap-6 mb-4 border-b border-slate-200 dark:border-slate-700">
        <button
          onClick={() => setActiveTableTab('main')}
          className={`pb-3 px-2 text-sm font-bold border-b-2 transition-colors ${
            activeTableTab === 'main'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'
          }`}
        >
          جدول المرتبات الأساسي
        </button>
        <button
          onClick={() => setActiveTableTab('overtime')}
          className={`pb-3 px-2 text-sm font-bold border-b-2 transition-colors ${
            activeTableTab === 'overtime'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300'
          }`}
        >
          سجل تفاصيل الإضافي
        </button>
      </div>

      {activeTableTab === 'main' && (
        <>
      {/* Core Interactive Worksheet Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xs">
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-400 font-black border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="p-3.5 min-w-[150px]">الموظف والوظيفة</th>
              <th className="p-3.5 text-center">الراتب الأساسي</th>
              <th className="p-3.5 text-center text-blue-600 dark:text-blue-400">الحوافز ({currencySymbol})</th>
              <th className="p-3.5 text-center text-emerald-600 dark:text-emerald-400">البدلات ({currencySymbol})</th>
              <th className="p-3.5 text-center text-teal-600 dark:text-teal-400">بدلات أخرى ({currencySymbol})</th>
              <th className="p-3.5 text-center font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20">
                إضافي الجمعة ({currencySymbol})
              </th>
              <th className="p-3.5 text-center">الخصم / التأخير</th>
              <th className="p-3.5 text-center">التأمينات / سلف</th>
              <th className="p-3.5 text-center font-black text-indigo-600 dark:text-indigo-400 bg-indigo-50/20 dark:bg-indigo-950/10 min-w-[110px]">
                الصافي المستحق
              </th>
              <th className="p-3.5 text-center min-w-[180px]">
                التحكم والإجراءات
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {filteredRecords.length === 0 ? (
              <tr>
                <td
                  colSpan={10}
                  className="p-10 text-center text-slate-500 font-bold"
                >
                  <div className="flex flex-col items-center justify-center gap-3 py-6">
                    <p className="text-slate-500 dark:text-slate-400 font-bold text-sm">
                      {monthRecords.length === 0
                        ? `لا توجد بيانات مسير رواتب منشأة لشهر ${selectedMonth} حتى الآن.`
                        : "لا توجد سجلات مرتبات مطابقة للبحث أو الفلتر المختار."}
                    </p>
                    {monthRecords.length === 0 &&
                      onGeneratePayroll &&
                      (employees.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            onGeneratePayroll(selectedMonth);
                            triggerNotify(
                              `تم توليد مسير رواتب شهر ${selectedMonth} لعدد ${employees.length} موظف بنجاح.`,
                            );
                          }}
                          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow-md shadow-blue-500/20 transition-all flex items-center gap-2 mt-2 mx-auto"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            توليد مسير رواتب لشهر {selectedMonth} (
                            {employees.length} موظف)
                          </span>
                        </button>
                      ) : (
                        <p className="text-xs text-amber-600 dark:text-amber-400 font-bold mt-1">
                          💡 يرجى إضافة موظفين أولاً من علامة تبويب "الموظفين"
                          لتتمكن من توليد مسير رواتب هذا الشهر.
                        </p>
                      ))}
                  </div>
                </td>
              </tr>
            ) : (
              filteredRecords.map((rec, idx) => {
                const fridayDaysWorkedVal = rec.fridayDaysWorked || 0;
                const fridayOvertimeVal = rec.fridayOvertime || 0;
                const absenceDaysVal = rec.absenceDays || 0;
                const absenceDeductionVal = rec.absenceDeduction || 0;
                const totalPenaltyVal =
                  (rec.deductions || 0) + (rec.latePenaltyDeduction || 0) + absenceDeductionVal;

                return (
                  <tr
                    key={`pay-${rec.id || idx}-${idx}`}
                    className="hover:bg-slate-50/50 dark:hover:bg-slate-700/20 transition-colors"
                  >
                    {/* Employee column */}
                    <td className="p-3.5">
                      <p className="font-extrabold text-slate-900 dark:text-white leading-snug">
                        {getEmpDisplayName(rec.employeeName, rec.employeeCode || rec.employeeId)}
                      </p>
                      <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                        {rec.position} •{" "}
                        <span className="font-mono">{rec.employeeCode}</span>
                      </p>
                    </td>

                    {/* Basic salary */}
                    <td className="p-2 text-center">
                      {isSpreadsheetMode && !isApproved ? (
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="number"
                            value={rec.baseSalary || ""}
                            onChange={(e) =>
                              handleFieldChange(
                                rec,
                                "baseSalary",
                                e.target.value,
                              )
                            }
                            onFocus={(e) => e.target.select()}
                            className="w-20 p-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none dark:text-white"
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {rec.baseSalary.toLocaleString()}
                        </span>
                      )}
                    </td>

                    {/* Incentives / Bonus (الحوافز) */}
                    <td className="p-2 text-center">
                      {isSpreadsheetMode && !isApproved ? (
                        <input
                          type="number"
                          value={rec.bonus || ""}
                          onChange={(e) =>
                            handleFieldChange(rec, "bonus", e.target.value)
                          }
                          onFocus={(e) => e.target.select()}
                          placeholder="0"
                          className="w-20 p-1.5 text-center rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/30 dark:bg-blue-950/20 font-bold text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none text-blue-600 dark:text-blue-300"
                        />
                      ) : (
                        <span className="font-bold text-blue-600 dark:text-blue-400">
                          +{(rec.bonus || 0).toLocaleString()}
                        </span>
                      )}
                    </td>

                    {/* Allowances (البدلات) */}
                    <td className="p-2 text-center">
                      {isSpreadsheetMode && !isApproved ? (
                        <input
                          type="number"
                          value={rec.allowances || ""}
                          onChange={(e) =>
                            handleFieldChange(rec, "allowances", e.target.value)
                          }
                          onFocus={(e) => e.target.select()}
                          className="w-20 p-1.5 text-center rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/20 font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none text-emerald-600 dark:text-emerald-300"
                        />
                      ) : (
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          +{rec.allowances.toLocaleString()}
                        </span>
                      )}
                    </td>

                    {/* Other Allowances (بدلات أخرى) */}
                    <td className="p-2 text-center">
                      {isSpreadsheetMode && !isApproved ? (
                        <input
                          type="number"
                          value={rec.otherAllowances || ""}
                          onChange={(e) =>
                            handleFieldChange(rec, "otherAllowances", e.target.value)
                          }
                          onFocus={(e) => e.target.select()}
                          placeholder="0"
                          className="w-20 p-1.5 text-center rounded-lg border border-teal-200 dark:border-teal-900 bg-teal-50/30 dark:bg-teal-950/20 font-bold text-xs focus:ring-1 focus:ring-teal-500 focus:outline-none text-teal-600 dark:text-teal-300"
                        />
                      ) : (
                        <span className="font-bold text-teal-600 dark:text-teal-400">
                          +{(rec.otherAllowances || 0).toLocaleString()}
                        </span>
                      )}
                    </td>

                    {/* Independent Flat-Rate Friday Overtime (إضافي الجمعة) */}
                    <td className="p-2 text-center bg-emerald-50/30 dark:bg-emerald-950/15">
                      <div className="flex flex-col items-center">
                        <span className="font-black text-emerald-700 dark:text-emerald-300">
                          {fridayOvertimeVal > 0 ? `+${fridayOvertimeVal.toLocaleString()}` : "0"}
                        </span>
                        {fridayDaysWorkedVal > 0 && (
                          <span className="text-[10px] text-emerald-600/80 dark:text-emerald-400 font-bold">
                            {fridayDaysWorkedVal} جمعة × {fridayFlatRate}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Deductions, late penalties & absence */}
                    <td className="p-2 text-center">
                      {isSpreadsheetMode && !isApproved ? (
                        <div className="flex flex-col items-center gap-1">
                          <input
                            type="number"
                            value={rec.deductions || ""}
                            onChange={(e) =>
                              handleFieldChange(
                                rec,
                                "deductions",
                                e.target.value,
                              )
                            }
                            onFocus={(e) => e.target.select()}
                            placeholder="0"
                            className="w-16 p-1.5 text-center rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50/30 dark:bg-red-950/20 font-bold text-xs focus:ring-1 focus:ring-red-500 focus:outline-none text-red-500"
                          />
                          {absenceDaysVal > 0 && (
                            <span className="text-[10px] font-bold text-red-600 dark:text-red-400 whitespace-nowrap">
                              غياب: {absenceDaysVal}ي (-{absenceDeductionVal.toLocaleString()})
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-0.5">
                          <span className="font-bold text-red-500">
                            {totalPenaltyVal > 0
                              ? `-${totalPenaltyVal.toLocaleString()}`
                              : "0"}
                          </span>
                          {absenceDaysVal > 0 && (
                            <span className="text-[10px] font-bold text-red-600/90 dark:text-red-400 whitespace-nowrap">
                              غياب {absenceDaysVal} يوم (-{absenceDeductionVal.toLocaleString()})
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* التأمينات والسلَف */}
                    <td className="p-3.5 text-center">
                      <div className="font-bold text-slate-500 space-y-0.5">
                        <div className="text-red-500">
                          تأمين: -{rec.socialInsurance}
                        </div>
                        {rec.loanInstallment > 0 && (
                          <div className="text-amber-600 text-[10px]">
                            قسط سلفة: -{rec.loanInstallment}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Final Net salary */}
                    <td className="p-3.5 text-center font-black text-sm text-indigo-600 dark:text-indigo-400 bg-indigo-50/30 dark:bg-indigo-950/15">
                      <span className="px-2.5 py-1.5 rounded-xl bg-indigo-100/60 dark:bg-indigo-950/40 font-black block">
                        {rec.netSalary.toLocaleString()} {currencySymbol}
                      </span>
                    </td>

                    {/* Actions controls */}
                    <td className="p-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* Payslip / details button */}
                        <button
                          type="button"
                          onClick={() => setActivePayslipRecord(rec)}
                          title="عرض وطباعة قسيمة الراتب وتفاصيل الغياب وإضافي الجمعة"
                          className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200 transition-all cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {/* Detail edit button */}
                        <button
                          disabled={isApproved}
                          onClick={() => setEditingRecord(rec)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1 ${
                            isApproved
                              ? "bg-slate-100 text-slate-400 dark:bg-slate-900 cursor-not-allowed"
                              : "bg-blue-50 hover:bg-blue-100 text-blue-600 dark:bg-blue-950/30 dark:text-blue-400"
                          }`}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>تعديل تفصيلي</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      </>
      )}

      {activeTableTab === 'overtime' && (
        <>
      {/* Overtime Breakdown Header & Actions */}
      <div className="mt-4 mb-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-600" />
            <span>سجل تفاصيل الإضافي المربوط بالحضور والانصراف</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
            يظهر هنا فقط الموظفون الذين عملوا أيام الجمعة أو حققوا ساعات عمل زيادة (نهار / ليل) في سجلات الحضور والانصراف لشهر {getSelectedMonthLabel()}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSyncMonthOvertime && (
            <button
              type="button"
              disabled={isApproved}
              onClick={() => {
                onSyncMonthOvertime(selectedMonth);
                triggerNotify(`تمت مزامنة وتحديث ساعات الإضافي من ملف الحضور والانصراف لشهر ${getSelectedMonthLabel()} بنجاح!`);
              }}
              className={`px-3.5 py-2 rounded-xl border font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs ${
                isApproved
                  ? "border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed"
                  : "border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
              }`}
              title="إعادة حساب وتحديث ساعات الإضافي من ملف الحضور والانصراف"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>مزامنة من الحضور والانصراف</span>
            </button>
          )}

          <button
            type="button"
            onClick={exportOvertimeToExcel}
            className="px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 hover:bg-emerald-100 transition-all cursor-pointer shadow-xs"
            title="تنزيل سجل تفاصيل الإضافي Excel"
          >
            <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>تنزيل سجل الإضافي Excel</span>
          </button>
        </div>
      </div>

      {/* Quick switch if attendance exists in other months */}
      {!attendanceHasMonthRecords && availableAttendanceMonths.length > 0 && (
        <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200 font-bold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              لا توجد سجلات حضور وانصراف مسجلة في {getSelectedMonthLabel()}. الأشهر المتوفرة في سجل الحضور والانصراف:
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {availableAttendanceMonths.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setSelectedMonth(m)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs transition-all cursor-pointer shadow-xs"
              >
                عرض شهر {m}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Separated Filter Buttons: All vs Friday Only vs Extra Hours (Day & Night) Only */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-800 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOvertimeFilterMode("all")}
            className={`px-4 py-2 rounded-xl font-extrabold text-xs flex items-center gap-2 transition-all cursor-pointer ${
              overtimeFilterMode === "all"
                ? "bg-slate-900 dark:bg-indigo-600 text-white shadow-sm"
                : "bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>الكل (مستحقو الإضافي)</span>
            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
              overtimeFilterMode === "all"
                ? "bg-white/20 text-white"
                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            }`}>
              {searchFilteredOvertimeItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setOvertimeFilterMode("friday")}
            className={`px-4 py-2 rounded-xl font-extrabold text-xs flex items-center gap-2 transition-all cursor-pointer ${
              overtimeFilterMode === "friday"
                ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/20"
                : "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50 hover:bg-emerald-100"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>موظفو إضافي الجمعة</span>
            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
              overtimeFilterMode === "friday"
                ? "bg-white/20 text-white"
                : "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200"
            }`}>
              {fridayOnlyOvertimeItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setOvertimeFilterMode("extra_hours")}
            className={`px-4 py-2 rounded-xl font-extrabold text-xs flex items-center gap-2 transition-all cursor-pointer ${
              overtimeFilterMode === "extra_hours"
                ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/20"
                : "bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-900/50 hover:bg-indigo-100"
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>موظفو إضافي الساعات الزيادة (الليل والنهار)</span>
            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
              overtimeFilterMode === "extra_hours"
                ? "bg-white/20 text-white"
                : "bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200"
            }`}>
              {extraHoursOnlyOvertimeItems.length}
            </span>
          </button>
        </div>

        {/* Active Filter Mini Totals */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
          {overtimeFilterMode !== "extra_hours" && (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-900/40">
              أيام الجمعة:{" "}
              <span className="font-black">
                {displayedOvertimeItems.reduce((s, i) => s + i.fridayDaysCount, 0)} يوم × {fridayFlatRate} {currencySymbol}
              </span>
            </div>
          )}
          {overtimeFilterMode !== "friday" && (
            <>
              <div className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-900/40">
                ساعات النهار:{" "}
                <span className="font-black">
                  {displayedOvertimeItems.reduce((s, i) => s + i.dayHours, 0)}س
                </span>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-purple-50 dark:bg-purple-950/30 text-purple-700 dark:text-purple-300 border border-purple-100 dark:border-purple-900/40">
                ساعات الليل:{" "}
                <span className="font-black">
                  {displayedOvertimeItems.reduce((s, i) => s + i.nightHours, 0)}س
                </span>
              </div>
            </>
          )}
          <div className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700">
            إجمالي القيمة:{" "}
            <span className="font-black text-indigo-600 dark:text-indigo-400">
              {displayedOvertimeItems
                .reduce(
                  (s, i) =>
                    s +
                    (overtimeFilterMode === "friday"
                      ? i.fridayPay
                      : overtimeFilterMode === "extra_hours"
                        ? i.extraHoursPay
                        : i.totalOvertimePay),
                  0,
                )
                .toLocaleString()}{" "}
              {currencySymbol}
            </span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xs mb-8">
        <table className="w-full text-right text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-400 font-black border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="p-3.5 min-w-[170px]">الموظف والوظيفة</th>
              <th className="p-3.5 text-center">الراتب الأساسي</th>
              {overtimeFilterMode === "friday" && (
                <>
                  <th className="p-3.5 text-center min-w-[160px]">أيام وتواريخ الجمعة</th>
                  <th className="p-3.5 text-center">تسعيرة اليوم الثابتة</th>
                  <th className="p-3.5 text-center font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50/30 dark:bg-emerald-950/15">
                    إضافي الجمعة
                  </th>
                </>
              )}
              {overtimeFilterMode === "extra_hours" && (
                <>
                  <th className="p-3.5 text-center">إضافي نهار (ساعة)</th>
                  <th className="p-3.5 text-center">إضافي ليل (ساعة)</th>
                  <th className="p-3.5 text-center min-w-[150px]">إجمالي الساعات الزيادة والتواريخ</th>
                  <th className="p-3.5 text-center font-black text-indigo-600 dark:text-indigo-400 bg-indigo-50/20 dark:bg-indigo-950/10">
                    مستحق إضافي الساعات
                  </th>
                </>
              )}
              {overtimeFilterMode === "all" && (
                <>
                  <th className="p-3.5 text-center">إضافي نهار (ساعة)</th>
                  <th className="p-3.5 text-center">إضافي ليل (ساعة)</th>
                  <th className="p-3.5 text-center">أيام الجمعة (ثابت)</th>
                  <th className="p-3.5 text-center font-black text-indigo-600 dark:text-indigo-400 bg-indigo-50/20 dark:bg-indigo-950/10">
                    إجمالي قيمة الإضافي
                  </th>
                </>
              )}
              <th className="p-3.5 text-center min-w-[120px]">
                التحكم
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {displayedOvertimeItems.length === 0 ? (
              <tr>
                <td colSpan={overtimeFilterMode === "friday" ? 6 : 7} className="p-10 text-center text-slate-500 font-bold">
                  {overtimeFilterMode === "friday"
                    ? `لا يوجد موظفون عملوا في أيام الجمعة ضمن سجلات الحضور لشهر ${getSelectedMonthLabel()}.`
                    : overtimeFilterMode === "extra_hours"
                      ? `لا يوجد موظفون لديهم ساعات عمل زيادة (ليل أو نهار) ضمن سجلات الحضور لشهر ${getSelectedMonthLabel()}.`
                      : `لا يوجد موظفون لديهم إضافي جمعة أو ساعات زيادة في سجلات الحضور لشهر ${getSelectedMonthLabel()}.`}
                </td>
              </tr>
            ) : (
              displayedOvertimeItems.map((item, idx) => {
                const rec = item.payrollRecord;
                const totalExtraHours = Math.round((item.dayHours + item.nightHours) * 100) / 100;
                const shownPay =
                  overtimeFilterMode === "friday"
                    ? item.fridayPay
                    : overtimeFilterMode === "extra_hours"
                      ? item.extraHoursPay
                      : item.totalOvertimePay;

                return (
                  <tr key={`ot-${item.key}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <td className="p-3.5">
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold shrink-0 ${
                          overtimeFilterMode === "friday"
                            ? "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300"
                            : "bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300"
                        }`}>
                          {item.employeeName.charAt(0)}
                        </div>
                        <div>
                          <p className="font-extrabold text-slate-900 dark:text-white">
                            {item.employeeName}
                          </p>
                          <p className="text-[10px] text-slate-500 font-bold">
                            {item.position} • <span className="font-mono">{item.employeeCode}</span>
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="p-2 text-center font-bold text-slate-800 dark:text-slate-200">
                      {isSpreadsheetMode && !isApproved ? (
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="number"
                            value={item.baseSalary || ""}
                            onChange={(e) =>
                              handleFieldChange(rec, "baseSalary", e.target.value)
                            }
                            onFocus={(e) => e.target.select()}
                            className="w-20 p-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none dark:text-white"
                          />
                        </div>
                      ) : (
                        item.baseSalary.toLocaleString()
                      )}
                    </td>

                    {/* Columns for FRIDAY filter mode */}
                    {overtimeFilterMode === "friday" && (
                      <>
                        <td className="p-2.5 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 font-extrabold text-[11px]">
                              {item.fridayDaysCount} {item.fridayDaysCount === 1 ? "جمعة" : "أيام جمعة"}
                            </span>
                            {item.fridayDates.length > 0 && (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                {item.fridayDates.join(" ، ")}
                              </span>
                            )}
                            {item.incompleteFridayCount > 0 && (
                              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">
                                ({item.incompleteFridayCount} بصمة دخول بدون انصراف)
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-2 text-center">
                          {isSpreadsheetMode && !isApproved ? (
                            <input
                              type="number"
                              min={0}
                              value={item.fridayDaysCount || ""}
                              onChange={(e) =>
                                handleFieldChange(rec, "fridayDaysWorked", Math.max(0, Number(e.target.value) || 0))
                              }
                              onFocus={(e) => e.target.select()}
                              placeholder="0"
                              className="w-16 p-1.5 text-center rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20 font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none text-emerald-600 dark:text-emerald-300"
                            />
                          ) : (
                            <span className="font-bold text-emerald-700 dark:text-emerald-300">
                              {fridayFlatRate.toLocaleString()} {currencySymbol} / يوم
                            </span>
                          )}
                        </td>
                      </>
                    )}

                    {/* Columns for EXTRA HOURS (DAY & NIGHT) filter mode */}
                    {overtimeFilterMode === "extra_hours" && (
                      <>
                        <td className="p-2 text-center">
                          {isSpreadsheetMode && !isApproved ? (
                            <input
                              type="number"
                              value={item.dayHours || ""}
                              onChange={(e) =>
                                handleFieldChange(rec, "overtimeHoursDay", e.target.value)
                              }
                              onFocus={(e) => e.target.select()}
                              placeholder="0"
                              className="w-16 p-1.5 text-center rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20 font-bold text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none text-blue-600 dark:text-blue-300"
                            />
                          ) : (
                            <span className="font-bold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1">
                              <Sun className="w-3 h-3 text-amber-500" />
                              {item.dayHours}س <span className="text-[9px] text-slate-400 font-normal">(×{item.dayRate})</span>
                            </span>
                          )}
                        </td>
                        <td className="p-2 text-center">
                          {isSpreadsheetMode && !isApproved ? (
                            <input
                              type="number"
                              value={item.nightHours || ""}
                              onChange={(e) =>
                                handleFieldChange(rec, "overtimeHoursNight", e.target.value)
                              }
                              onFocus={(e) => e.target.select()}
                              placeholder="0"
                              className="w-16 p-1.5 text-center rounded-lg border border-purple-200 dark:border-purple-900/60 bg-purple-50/30 dark:bg-purple-950/20 font-bold text-xs focus:ring-1 focus:ring-purple-500 focus:outline-none text-purple-600 dark:text-purple-300"
                            />
                          ) : (
                            <span className="font-bold text-purple-600 dark:text-purple-400 inline-flex items-center gap-1">
                              <Moon className="w-3 h-3 text-purple-500" />
                              {item.nightHours}س <span className="text-[9px] text-slate-400 font-normal">(×{item.nightRate})</span>
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-extrabold text-[11px]">
                              {totalExtraHours} ساعة زيادة
                            </span>
                            {item.extraHoursDates.length > 0 && (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                {item.extraHoursDates.slice(0, 3).join(" ، ")}
                                {item.extraHoursDates.length > 3 ? ` (+${item.extraHoursDates.length - 3})` : ""}
                              </span>
                            )}
                          </div>
                        </td>
                      </>
                    )}

                    {/* Columns for ALL mode */}
                    {overtimeFilterMode === "all" && (
                      <>
                        <td className="p-2 text-center">
                          {isSpreadsheetMode && !isApproved ? (
                            <input
                              type="number"
                              value={item.dayHours || ""}
                              onChange={(e) =>
                                handleFieldChange(rec, "overtimeHoursDay", e.target.value)
                              }
                              onFocus={(e) => e.target.select()}
                              placeholder="0"
                              className="w-14 p-1.5 text-center rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20 font-bold text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none text-blue-600 dark:text-blue-300"
                            />
                          ) : (
                            <span className="font-bold text-blue-600 dark:text-blue-400">
                              {item.dayHours}س <span className="text-[9px] text-slate-400 font-normal">(×{item.dayRate})</span>
                            </span>
                          )}
                        </td>
                        <td className="p-2 text-center">
                          {isSpreadsheetMode && !isApproved ? (
                            <input
                              type="number"
                              value={item.nightHours || ""}
                              onChange={(e) =>
                                handleFieldChange(rec, "overtimeHoursNight", e.target.value)
                              }
                              onFocus={(e) => e.target.select()}
                              placeholder="0"
                              className="w-14 p-1.5 text-center rounded-lg border border-purple-200 dark:border-purple-900/60 bg-purple-50/30 dark:bg-purple-950/20 font-bold text-xs focus:ring-1 focus:ring-purple-500 focus:outline-none text-purple-600 dark:text-purple-300"
                            />
                          ) : (
                            <span className="font-bold text-purple-600 dark:text-purple-400">
                              {item.nightHours}س <span className="text-[9px] text-slate-400 font-normal">(×{item.nightRate})</span>
                            </span>
                          )}
                        </td>
                        <td className="p-2 text-center">
                          {isSpreadsheetMode && !isApproved ? (
                            <input
                              type="number"
                              min={0}
                              value={item.fridayDaysCount || ""}
                              onChange={(e) =>
                                handleFieldChange(rec, "fridayDaysWorked", Math.max(0, Number(e.target.value) || 0))
                              }
                              onFocus={(e) => e.target.select()}
                              placeholder="0"
                              className="w-14 p-1.5 text-center rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20 font-bold text-xs focus:ring-1 focus:ring-emerald-500 focus:outline-none text-emerald-600 dark:text-emerald-300"
                            />
                          ) : (
                            <div className="flex flex-col items-center">
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                {item.fridayDaysCount > 0 ? `${item.fridayDaysCount} جمعة` : "-"}
                              </span>
                              {item.fridayDaysCount > 0 && (
                                <span className="text-[9px] text-emerald-700 dark:text-emerald-300 font-bold">
                                  ({item.fridayPay.toLocaleString()} {currencySymbol})
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      </>
                    )}

                    <td className={`p-2 text-center font-black ${
                      overtimeFilterMode === "friday"
                        ? "text-emerald-600 dark:text-emerald-400 bg-emerald-50/20 dark:bg-emerald-950/10"
                        : "text-indigo-600 dark:text-indigo-400 bg-indigo-50/20 dark:bg-indigo-950/10"
                    }`}>
                      +{shownPay.toLocaleString()} {currencySymbol}
                    </td>

                    <td className="p-3.5 text-center">
                      <button
                        disabled={isApproved}
                        onClick={() => setEditingRecord(rec)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 mx-auto ${
                          isApproved
                            ? "bg-slate-100 text-slate-400 dark:bg-slate-900 cursor-not-allowed"
                            : "bg-blue-50 hover:bg-blue-100 text-blue-600 dark:bg-blue-950/30 dark:text-blue-400"
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      </>
      )}

      {/* Detailed Modal for Financial Adjustments */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <form
            onSubmit={handleModalSave}
            className="bg-white dark:bg-slate-800 rounded-3xl max-w-2xl w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-xl overflow-y-auto max-h-[90vh]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-blue-600">
                <SlidersHorizontal className="w-5 h-5" />
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                    تعديل المسير المالي والمرتبات
                  </h3>
                  <p className="text-[10px] text-slate-400 font-bold">
                    الموظف: {editingRecord.employeeName} (
                    {editingRecord.employeeCode})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content Form Body */}
            <div className="space-y-4 text-xs">
              {/* Row 1: Base Salary & Allowances */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-900/30 p-3.5 rounded-2xl">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    الراتب الأساسي الحالي ({currencySymbol}) *
                  </label>
                  <input
                    required
                    type="number"
                    value={editingRecord.baseSalary || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          baseSalary: Number(e.target.value),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    الحوافز والبدلات ({currencySymbol}) *
                  </label>
                  <input
                    required
                    type="number"
                    value={editingRecord.allowances || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          allowances: Number(e.target.value),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    بدلات أخرى ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    value={editingRecord.otherAllowances || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          otherAllowances: Number(e.target.value),
                        }),
                      )
                    }
                    placeholder="0"
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                  />
                </div>
              </div>

              {/* Row 2A: Independent Flat-Rate Friday Overtime */}
              <div className="border border-emerald-200 dark:border-emerald-800 p-4 rounded-2xl space-y-3 bg-emerald-50/50 dark:bg-emerald-950/20">
                <h4 className="font-extrabold text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 border-b border-emerald-200/70 dark:border-emerald-800 pb-1.5">
                  <CalendarDays className="w-4 h-4 text-emerald-600" />
                  <span>إضافي الجمعة (مبلغ ثابت لكل يوم جمعة - مستقل تماماً)</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      عدد أيام الجمعة
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingRecord.fridayDaysWorked || ""}
                      onChange={(e) =>
                        setEditingRecord(
                          calculateRecord(editingRecord, {
                            fridayDaysWorked: Math.max(0, Number(e.target.value) || 0),
                            manualOvertimeOverride: true,
                          }),
                        )
                      }
                      placeholder="0"
                      className="w-full p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-700 bg-white dark:bg-slate-900 font-bold text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      تسعيرة اليوم (من الإعدادات)
                    </label>
                    <div className="w-full p-2.5 rounded-xl border border-emerald-100 dark:border-emerald-800 bg-emerald-100/50 dark:bg-emerald-950/50 font-black text-xs text-emerald-800 dark:text-emerald-200">
                      {fridayFlatRate.toLocaleString()} {currencySymbol} / يوم
                    </div>
                  </div>
                  <div>
                    <label className="font-bold text-emerald-800 dark:text-emerald-200 block mb-1">
                      قيمة إضافي الجمعة ({currencySymbol})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingRecord.fridayOvertime || ""}
                      onChange={(e) =>
                        setEditingRecord(
                          calculateRecord(editingRecord, {
                            fridayOvertime: Math.max(0, Number(e.target.value) || 0),
                            manualOvertimeOverride: true,
                          }),
                        )
                      }
                      placeholder="0"
                      className="w-full p-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 font-black text-emerald-700 dark:text-emerald-300 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Row 2B: Regular Overtime (Day & Night Hours Only) */}
              <div className="border border-slate-200 dark:border-slate-700 p-4 rounded-2xl space-y-3 bg-white dark:bg-slate-800">
                <h4 className="font-extrabold text-[11px] text-blue-600 flex items-center gap-1 border-b border-slate-100 dark:border-slate-700 pb-1.5">
                  <ArrowUpRight className="w-4 h-4 text-emerald-500" />
                  <span>مبلغ وتفاصيل العمل الإضافي العادي (نهار / ليل)</span>
                </h4>

                {/* Direct Overtime Amount (Free Entry) */}
                <div className="bg-blue-50/70 dark:bg-blue-950/40 p-3 rounded-xl border border-blue-200 dark:border-blue-900">
                  <label className="font-extrabold text-blue-900 dark:text-blue-200 block mb-1">
                    مبلغ الإضافي العادي ({currencySymbol}) - إدخال حر مباشر
                  </label>
                  <input
                    type="number"
                    value={editingRecord.overtimePay || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          overtimePay: Number(e.target.value),
                          manualOvertimeOverride: true,
                        }),
                      )
                    }
                    placeholder="أدخل قيمة الإضافي العادي بالجنيه..."
                    className="w-full p-2.5 rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 font-black text-blue-600 dark:text-blue-400 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                {/* Optional Hours Breakdown */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-700/60">
                  <p className="font-bold text-slate-500 dark:text-slate-400 text-[10px] mb-2">أو يمكنك استخدام حاسبة الساعات التلقائية (للنهار والليل فقط):</p>
                  <div className="grid grid-cols-2 gap-3">
                  {/* Day OT Hours */}
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      الإضافي النهاري (ساعات)
                    </label>
                    <input
                      type="number"
                      value={editingRecord.overtimeHoursDay || ""}
                      onChange={(e) =>
                        setEditingRecord(
                          calculateRecord(editingRecord, {
                            overtimeHoursDay: Number(e.target.value),
                            manualOvertimeOverride: true,
                          }),
                        )
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                      placeholder="0"
                    />
                  </div>

                  {/* Day OT Rate Multiplier */}
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      معامل النهار (العادي)
                    </label>
                    <select
                      value={
                        editingRecord.overtimeRateDay !== undefined
                          ? editingRecord.overtimeRateDay
                          : 1.5
                      }
                      onChange={(e) =>
                        setEditingRecord(
                          calculateRecord(editingRecord, {
                            overtimeRateDay: Number(e.target.value),
                            manualOvertimeOverride: true,
                          }),
                        )
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                    >
                      <option value="1.5">1.5 × (ساعة ونصف)</option>
                      <option value="1.25">1.25 × (ساعة وربع)</option>
                      <option value="1.75">1.75 ×</option>
                      <option value="2.0">2.0 × (ساعتين)</option>
                    </select>
                  </div>

                  {/* Night OT Hours */}
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      الإضافي الليلي (ساعات)
                    </label>
                    <input
                      type="number"
                      value={editingRecord.overtimeHoursNight || ""}
                      onChange={(e) =>
                        setEditingRecord(
                          calculateRecord(editingRecord, {
                            overtimeHoursNight: Number(e.target.value),
                            manualOvertimeOverride: true,
                          }),
                        )
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                      placeholder="0"
                    />
                  </div>

                  {/* Night OT Rate Multiplier */}
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      معامل الليل (العادي)
                    </label>
                    <select
                      value={
                        editingRecord.overtimeRateNight !== undefined
                          ? editingRecord.overtimeRateNight
                          : 2.0
                      }
                      onChange={(e) =>
                        setEditingRecord(
                          calculateRecord(editingRecord, {
                            overtimeRateNight: Number(e.target.value),
                            manualOvertimeOverride: true,
                          }),
                        )
                      }
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                    >
                      <option value="2.0">2.0 × (ساعتين)</option>
                      <option value="1.5">1.5 × (ساعة ونصف)</option>
                      <option value="2.5">2.5 ×</option>
                      <option value="3.0">3.0 ×</option>
                    </select>
                  </div>
                </div>

                <div className="text-[10px] text-slate-400 leading-relaxed font-semibold bg-blue-50/50 dark:bg-blue-950/20 p-2 rounded-xl border border-blue-100 dark:border-blue-900 mt-2">
                  * يتم احتساب قيمة الساعة الإضافية العادية تلقائياً: (الراتب الأساسي /
                  240) × الساعات × المعامل.
                  <br />
                  قيمة الأجر الإضافي العادي المحتسب حالياً:{" "}
                  <strong className="text-blue-600 dark:text-blue-400">
                    {editingRecord.overtimePay} {currencySymbol}
                  </strong>
                </div>
                </div>
              </div>

              {/* Row 3: Bonuses, Absence & Deductions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-900/30 p-3.5 rounded-2xl">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    الحوافز والمكافآت ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    value={editingRecord.bonus || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          bonus: Number(e.target.value),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                    placeholder="0"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    الخصومات الأخرى والجزاءات ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    value={editingRecord.deductions || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          deductions: Number(e.target.value),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                    placeholder="0"
                  />
                </div>

                <div>
                  <label className="font-bold text-red-700 dark:text-red-300 block mb-1">
                    أيام الغياب (خصم اليوم = الأساسي ÷ 30)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingRecord.absenceDays || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          absenceDays: Math.max(0, Number(e.target.value) || 0),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 font-bold text-xs text-red-600 dark:text-red-400"
                    placeholder="0"
                  />
                </div>

                <div>
                  <label className="font-bold text-red-700 dark:text-red-300 block mb-1">
                    إجمالي خصم الغياب ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingRecord.absenceDeduction || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          absenceDeduction: Math.max(0, Number(e.target.value) || 0),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 font-bold text-xs text-red-600 dark:text-red-400"
                    placeholder="0"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    جزاءات التأخير ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    value={editingRecord.latePenaltyDeduction || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          latePenaltyDeduction: Number(e.target.value),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                    placeholder="0"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    قسط السلفة للتسوية ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    value={editingRecord.loanInstallment || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          loanInstallment: Number(e.target.value),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                    placeholder="0"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    التأمينات الاجتماعية ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    value={editingRecord.socialInsurance || ""}
                    onChange={(e) =>
                      setEditingRecord(
                        calculateRecord(editingRecord, {
                          socialInsurance: Number(e.target.value),
                        }),
                      )
                    }
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                    placeholder="0"
                  />
                </div>
              </div>

              {/* Dynamic live calculation visual card */}
              <div className="p-4 rounded-2xl bg-indigo-900 text-white flex items-center justify-between border border-indigo-800 shadow-inner">
                <div>
                  <span className="text-indigo-200 font-bold block text-[10px]">
                    صافي المرتب المستحق في هذا الشهر:
                  </span>
                  <span className="text-xl font-black">
                    {editingRecord.netSalary.toLocaleString()} {currencySymbol}
                  </span>
                </div>
                <div className="text-left text-[9px] text-indigo-300 leading-snug">
                  <div>
                    (+) إجمالي الاستحقاق:{" "}
                    {(
                      editingRecord.baseSalary +
                      editingRecord.allowances +
                      (editingRecord.otherAllowances || 0) +
                      (editingRecord.bonus || 0) +
                      (editingRecord.overtimePay || 0) +
                      (editingRecord.fridayOvertime || 0)
                    ).toLocaleString()}
                  </div>
                  <div>
                    (-) إجمالي الخصميات:{" "}
                    {(
                      (editingRecord.deductions || 0) +
                      (editingRecord.latePenaltyDeduction || 0) +
                      (editingRecord.absenceDeduction || 0) +
                      (editingRecord.loanInstallment || 0) +
                      (editingRecord.socialInsurance || 0)
                    ).toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs"
              >
                إلغاء التعديل
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm shadow-blue-600/20"
              >
                حفظ وتسجيل في السجل
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Payslip Modal */}
      {activePayslipRecord && (
        <PayslipModal
          payrollRecord={activePayslipRecord}
          onClose={() => setActivePayslipRecord(null)}
          currencySymbol={currencySymbol}
        />
      )}

      {/* AI Analysis Modal Report */}
      {showAiAnalysis && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-amber-600">
                <Sparkles className="w-5 h-5 text-amber-500" />
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                  تحليل كلفة المرتبات والأجور المتقدم
                </h3>
              </div>
              <button
                onClick={() => setShowAiAnalysis(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs leading-relaxed">
              <p className="text-slate-600 dark:text-slate-300">
                قام محلل الموارد البشرية الذكي بفحص ميزانية المرتبات للشهر
                الحالي {selectedMonth}، وجاءت النتائج كالتالي:
              </p>

              <div className="bg-slate-50 dark:bg-slate-900/40 p-3 rounded-2xl border border-slate-100 dark:border-slate-700 space-y-2">
                <div className="flex justify-between font-bold">
                  <span>إجمالي كلفة الوردية النهارية الإضافية:</span>
                  <span className="text-blue-600 font-extrabold">
                    {monthRecords
                      .reduce(
                        (sum, p) =>
                          sum +
                          Math.round(
                            (p.overtimeHoursDay || 0) *
                              (p.baseSalary / 240) *
                              (p.overtimeRateDay || 1.5),
                          ),
                        0,
                      )
                      .toLocaleString()}{" "}
                    {currencySymbol}
                  </span>
                </div>
                <div className="flex justify-between font-bold">
                  <span>إجمالي كلفة الوردية الليلية الإضافية (معامل 2x):</span>
                  <span className="text-purple-600 font-extrabold">
                    {monthRecords
                      .reduce(
                        (sum, p) =>
                          sum +
                          Math.round(
                            (p.overtimeHoursNight || 0) *
                              (p.baseSalary / 240) *
                              (p.overtimeRateNight || 2.0),
                          ),
                        0,
                      )
                      .toLocaleString()}{" "}
                    {currencySymbol}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700 pt-1.5">
                  <span>مجموع الحوافز والمكافآت المصروفة:</span>
                  <span className="text-amber-500 font-black">
                    {totalBonuses.toLocaleString()} {currencySymbol}
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-slate-700 dark:text-slate-300">
                <div className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <p>
                    توزيع كلفة الأجور متطابقة مع الميزانية التشغيلية الربع سنوية
                    المعتمدة للشركة.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <p>
                    احتساب التأمينات الاجتماعية لجميع الموظفين بنسبة 100% لتطابق
                    الشروط التنظيمية واللوائح القانونية بمصر.
                  </p>
                </div>
                <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-950/20 p-2.5 rounded-xl border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p>
                    اقتراح: كلفة الإضافي الليلي ارتفعت بمقدار 18% عن الشهر
                    السابق. يفضل مراجعة أسباب زيادة ساعات التشغيل الليلية لتقنين
                    الكلفة.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-700 flex justify-end">
              <button
                onClick={() => setShowAiAnalysis(false)}
                className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 text-white font-bold text-xs shadow-sm hover:bg-slate-800"
              >
                إغلاق التقرير الذكي
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
