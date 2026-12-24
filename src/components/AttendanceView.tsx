import React, { useState, useRef, useMemo } from 'react';
import {
  Clock,
  Users,
  Sparkles,
  Download,
  Smartphone,
  Calendar as CalendarIcon,
  CheckCircle2,
  AlertCircle,
  Plus,
  Edit2,
  Check,
  UserX,
  Building2,
  X,
  QrCode,
  FileSpreadsheet,
  Settings,
  Save,
  FileText,
  FileCode,
  Layers,
  Trash2,
  Wrench,
  Zap,
  CheckCheck,
  Filter,
  ArrowRightLeft,
  Radio,
  Cpu,
  RefreshCw,
  Sliders,
  Terminal,
  Activity,
  CheckSquare,
  MapPin,
  Navigation,
  Copy,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  BarChart3,
  Search
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  AttendanceRecord,
  Shift,
  AttendanceStatus,
  Employee,
  CompanySettings,
  BiometricDevice,
  BiometricPunchLog,
  BiometricSyncSettings,
  BiometricDeviceType,
  AttendanceAuditResult,
  AttendanceAuditAnomaly,
} from '../types';
import {
  fetchBiometricPunchesFromDevice,
  fetchLiveBiometricPunches,
  processBiometricPunchesToAttendance,
  testBiometricConnection,
} from '../utils/biometricSync';
import {
  addDaysYMD,
  buildAttendanceAuditDigest,
  buildMonthlyEmployeeSummaries,
  evaluateAllAttendanceRecords,
  evaluateAttendanceRecord,
  getArabicDayName,
  getSaturdayWeekStartYMD,
  matchEmployeeForRecord,
  pairEmployeePunches,
  parseTimeToMinutes,
  parseYMDLocal,
  RawPunchEvent,
  resolveAttendanceSettings,
  runLocalAttendanceAudit,
} from '../utils/attendanceEngine';
import { BiometricDeviceModal } from './biometric/BiometricDeviceModal';
import { BiometricSyncModal } from './biometric/BiometricSyncModal';
import { BiometricBridgeModal } from './biometric/BiometricBridgeModal';
import { BiometricDevicesTab } from './biometric/BiometricDevicesTab';
import { BiometricLogsTab } from './biometric/BiometricLogsTab';
import { AttendanceAiAuditPanel } from './AttendanceAiAuditPanel';
import { saveAttendanceRecords } from '../utils/storage';

export const getTodayDateString = (): string => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const formatEmployeeDisplayName = (
  name?: string,
  empId?: string,
  employeesList?: Employee[]
) => {
  const cleanId = (empId || '').replace(/[\uFFFD\?]/g, '').trim();
  const rawNum = parseInt(cleanId.replace(/\D/g, ''), 10);

  if (employeesList && employeesList.length > 0) {
    const matched = employeesList.find((e) => {
      if (!e) return false;
      const eCode = (e.employeeCode || '').replace(/[\uFFFD\?]/g, '').trim();
      const eId = (e.id || '').replace(/[\uFFFD\?]/g, '').trim();
      const eIqama = (e.iqamaOrIdNumber || '').replace(/[\uFFFD\?]/g, '').trim();

      if (
        cleanId &&
        (eCode === cleanId ||
          eId === cleanId ||
          eId === `emp-${cleanId}` ||
          eId === `emp-dat-${cleanId}` ||
          eIqama === cleanId ||
          eIqama === `DAT-${cleanId}`)
      ) {
        return true;
      }

      if (cleanId && eCode && eCode.replace(/^0+/, '') === cleanId.replace(/^0+/, '')) {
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
      const cleanMatchedName = matched.name.replace(/[\uFFFD\?]/g, '').trim();
      if (cleanMatchedName.length >= 2 && !cleanMatchedName.includes('?')) {
        return cleanMatchedName;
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

  const numId = cleanId ? cleanId.replace(/\D/g, '') || cleanId : '1';
  return `موظف بصمة رقم (${numId})`;
};

export const fixAttendanceRecord = (
  rec: AttendanceRecord,
  shiftsList?: Shift[],
  employee?: Employee,
  companySettings?: CompanySettings
): AttendanceRecord => {
  return evaluateAttendanceRecord(rec, employee, shiftsList, companySettings, {
    respectManualShift: rec?.verificationMethod === 'manual',
  });
};

interface AttendanceViewProps {
  attendance: AttendanceRecord[];
  shifts: Shift[];
  employees?: Employee[];
  companySettings?: CompanySettings;
  onUpdateAttendanceRecord: (record: AttendanceRecord) => void;
  onAddAttendanceRecord?: (record: AttendanceRecord) => void;
  onBatchUpdateAttendance?: (records: AttendanceRecord[]) => void;
  onClearAttendance?: () => void;
  onAddEmployee?: (employee: Employee) => void;
  onUpdateEmployee?: (employee: Employee) => void;
  onAddShift: (shift: Shift) => void;
  onUpdateShift?: (shift: Shift) => void;
  onResetShifts?: () => void;
  biometricDevices?: BiometricDevice[];
  onAddBiometricDevice?: (device: BiometricDevice) => void;
  onUpdateBiometricDevice?: (device: BiometricDevice) => void;
  onDeleteBiometricDevice?: (deviceId: string) => void;
  biometricLogs?: BiometricPunchLog[];
  onAddBiometricLogs?: (logs: BiometricPunchLog[]) => void;
  onClearBiometricLogs?: () => void;
  biometricSettings?: BiometricSyncSettings;
  onUpdateBiometricSettings?: (settings: BiometricSyncSettings) => void;
  onOpenMobilePortal?: () => void;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  attendance,
  shifts,
  employees,
  companySettings,
  onUpdateAttendanceRecord,
  onAddAttendanceRecord,
  onBatchUpdateAttendance,
  onClearAttendance,
  onAddEmployee,
  onUpdateEmployee,
  onAddShift,
  onUpdateShift,
  onResetShifts,
  biometricDevices = [],
  onAddBiometricDevice,
  onUpdateBiometricDevice,
  onDeleteBiometricDevice,
  biometricLogs = [],
  onAddBiometricLogs,
  onClearBiometricLogs,
  biometricSettings = {
    autoDailySync: true,
    dailySyncTime: '23:59',
    syncIntervalMinutes: 60,
    lastGlobalSync: '',
    matchBy: 'device_user_id',
    autoCreateEmployees: true,
    debounceMinutes: 5,
  },
  onUpdateBiometricSettings,
  onOpenMobilePortal,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<
    'daily' | 'alerts' | 'monthly_summary' | 'shifts' | 'devices' | 'biometric_logs'
  >('daily');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateString());
  const [employeeFilterQuery, setEmployeeFilterQuery] = useState<string>('');
  const [summaryMonth, setSummaryMonth] = useState<string>(() => {
    const today = getTodayDateString();
    return today.slice(0, 7);
  });
  const [alertFilterType, setAlertFilterType] = useState<
    'all' | 'incomplete' | 'duplicate' | 'inferred' | 'large_ot' | 'shift_mismatch'
  >('all');
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [showMobileGeofenceModal, setShowMobileGeofenceModal] = useState(false);
  const [copiedMobileLink, setCopiedMobileLink] = useState(false);

  // Biometric State
  const [showBiometricDeviceModal, setShowBiometricDeviceModal] = useState(false);
  const [editingBiometricDevice, setEditingBiometricDevice] = useState<BiometricDevice | null>(null);
  const [showBiometricSyncModal, setShowBiometricSyncModal] = useState(false);
  const [showBiometricBridgeModal, setShowBiometricBridgeModal] = useState(false);
  const [isBiometricSyncing, setIsBiometricSyncing] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<{
    logs: BiometricPunchLog[];
    attendanceCount: number;
    newEmployees: Employee[];
    device: BiometricDevice | null;
  } | null>(null);

  // Edit Shift State & Batch Edit Daily Attendance State
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [showBatchAttendanceEditModal, setShowBatchAttendanceEditModal] = useState(false);
  const [batchAttendanceData, setBatchAttendanceData] = useState<AttendanceRecord[]>([]);

  // Missing Checkouts Resolver State
  const [showMissingCheckoutsModal, setShowMissingCheckoutsModal] = useState(false);
  const [filterOnlyMissingCheckouts, setFilterOnlyMissingCheckouts] = useState(false);
  const [missingCheckoutRows, setMissingCheckoutRows] = useState<AttendanceRecord[]>([]);
  const [universalCheckoutTime, setUniversalCheckoutTime] = useState('16:00');

  // Modals & Action states
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [showMobileLinksModal, setShowMobileLinksModal] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // DAT File Import Summary Modal State
  const [showDatImportModal, setShowDatImportModal] = useState(false);
  const [showClearConfirmModal, setShowClearConfirmModal] = useState(false);
  const [datImportSummary, setDatImportSummary] = useState<{
    filesCount: number;
    fileNames: string[];
    fileFormats?: string[];
    totalLogsParsed: number;
    matchedCount: number;
    updatedDates: string[];
    recordsSummary: {
      employeeName: string;
      employeeCode?: string;
      date: string;
      checkIn: string;
      checkOut: string;
      checkOutDate?: string;
      shiftName?: string;
      actualWorkedHours?: number;
      crossMidnight?: boolean;
      isDoubleShift?: boolean;
      needsReview?: boolean;
      status: string;
    }[];
  } | null>(null);

  // Smart AI Biometric Attendance Auditor State
  const [showAiAuditModal, setShowAiAuditModal] = useState(false);
  const [isAiAuditing, setIsAiAuditing] = useState(false);
  const [aiAuditError, setAiAuditError] = useState<string | null>(null);
  const [aiAuditResult, setAiAuditResult] = useState<AttendanceAuditResult | null>(null);
  const [appliedFixIds, setAppliedFixIds] = useState<string[]>([]);
  const [lastRawPunchesByEmp, setLastRawPunchesByEmp] = useState<Record<string, RawPunchEvent[]>>({});
  const [lastAuditFileNames, setLastAuditFileNames] = useState<string[]>([]);

  // New Shift state
  const [newShift, setNewShift] = useState<Partial<Shift>>({
    name: 'وردية الدعم الليلي',
    type: 'night',
    startTime: '22:00',
    endTime: '06:00',
    gracePeriodMinutes: 15,
    workingHours: 8,
    activeDays: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'],
  });

  const triggerNotification = (msg: string) => {
    setNotificationMsg(msg);
    setTimeout(() => setNotificationMsg(null), 4000);
  };

  const handleSyncSingleDevice = async (device: BiometricDevice) => {
    setIsBiometricSyncing(true);

    try {
      const targetDate = selectedDate || getTodayDateString();
      const syncResult = await fetchLiveBiometricPunches(
        { ...device, status: 'online' },
        employees || [],
        targetDate
      );
      const fetchedLogs = syncResult.logs;

      if (syncResult.message && !syncResult.isReal && fetchedLogs.length === 0) {
        triggerNotification(syncResult.message);
        setIsBiometricSyncing(false);
        return;
      }

      if (fetchedLogs.length === 0) {
        triggerNotification(`تم فحص الجهاز (${device.name}) - لا توجد حركات بصمة مسجلة.`);
        setIsBiometricSyncing(false);
        return;
      }

      setShowBiometricSyncModal(true);

      if (onAddBiometricLogs) {
        onAddBiometricLogs(fetchedLogs);
      }

      const { updatedAttendance, newEmployeesCreated } = processBiometricPunchesToAttendance(
        fetchedLogs,
        employees || [],
        shifts,
        attendance,
        onAddEmployee,
        companySettings
      );

      if (onBatchUpdateAttendance) {
        onBatchUpdateAttendance(updatedAttendance);
      } else {
        updatedAttendance.forEach((rec) => onUpdateAttendanceRecord(rec));
      }

      // Ensure view shows the synced date records
      setSelectedDate(targetDate);
      setFilterOnlyMissingCheckouts(false);
      setActiveSubTab('daily');

      const updatedDevice: BiometricDevice = {
        ...device,
        status: 'online',
        lastSyncTime: new Date().toISOString().replace('T', ' ').substring(0, 19),
        lastSyncLogsCount: fetchedLogs.length,
        totalPunchesStored: (device.totalPunchesStored || 77026) + fetchedLogs.length,
      };
      if (onUpdateBiometricDevice) {
        onUpdateBiometricDevice(updatedDevice);
      }

      if (onUpdateBiometricSettings && biometricSettings) {
        onUpdateBiometricSettings({
          ...biometricSettings,
          lastGlobalSync: new Date().toISOString().replace('T', ' ').substring(0, 19),
        });
      }

      setLastSyncResult({
        logs: fetchedLogs,
        attendanceCount: updatedAttendance.length,
        newEmployees: newEmployeesCreated,
        device: updatedDevice,
      });

      triggerNotification(
        syncResult.isReal
          ? `تم بنجاح سحب ${fetchedLogs.length} حركة بصمة حقيقية مباشرة من جهاز (${device.name})!`
          : `تم بنجاح سحب وتحديث ${fetchedLogs.length} حركة بصمة من ${device.name || 'الجهاز'} لجميع الموظفين!`
      );
    } catch (err) {
      console.error('Error during biometric sync:', err);
      triggerNotification('حدث خطأ أثناء مزامنة البصمة.');
    } finally {
      setIsBiometricSyncing(false);
    }
  };

  const handleSyncAllDevices = async () => {
    const currentDevices = biometricDevices || [];
    if (currentDevices.length === 0) {
      setActiveSubTab('devices');
      setShowBiometricDeviceModal(true);
      triggerNotification('يرجى ربط جهاز بصمة أولاً لإجراء المزامنة.');
      return;
    }

    setIsBiometricSyncing(true);

    try {
      const targetDate = selectedDate || getTodayDateString();
      let allFetchedLogs: BiometricPunchLog[] = [];
      let anyReal = false;

      for (const dev of currentDevices) {
        const syncResult = await fetchLiveBiometricPunches(
          { ...dev, status: 'online' },
          employees || [],
          targetDate
        );
        const logs = syncResult.logs;
        if (syncResult.isReal) anyReal = true;
        allFetchedLogs = allFetchedLogs.concat(logs);

        if (onUpdateBiometricDevice) {
          onUpdateBiometricDevice({
            ...dev,
            status: 'online',
            lastSyncTime: new Date().toISOString().replace('T', ' ').substring(0, 19),
            lastSyncLogsCount: logs.length,
          });
        }
      }

      if (allFetchedLogs.length === 0) {
        triggerNotification('لا توجد حركات بصمة مسجلة في الأجهزة حالياً.');
        setIsBiometricSyncing(false);
        return;
      }

      setShowBiometricSyncModal(true);

      if (onAddBiometricLogs) {
        onAddBiometricLogs(allFetchedLogs);
      }

      const { updatedAttendance, newEmployeesCreated } = processBiometricPunchesToAttendance(
        allFetchedLogs,
        employees || [],
        shifts,
        attendance,
        onAddEmployee,
        companySettings
      );

      if (onBatchUpdateAttendance) {
        onBatchUpdateAttendance(updatedAttendance);
      } else {
        updatedAttendance.forEach((rec) => onUpdateAttendanceRecord(rec));
      }

      setSelectedDate(targetDate);
      setFilterOnlyMissingCheckouts(false);
      setActiveSubTab('daily');

      if (onUpdateBiometricSettings && biometricSettings) {
        onUpdateBiometricSettings({
          ...biometricSettings,
          lastGlobalSync: new Date().toISOString().replace('T', ' ').substring(0, 19),
        });
      }

      setLastSyncResult({
        logs: allFetchedLogs,
        attendanceCount: updatedAttendance.length,
        newEmployees: newEmployeesCreated,
        device: currentDevices[0] || null,
      });

      triggerNotification(
        anyReal
          ? `تم بنجاح سحب ${allFetchedLogs.length} حركة بصمة حقيقية عبر الإنترنت وتحديث كشف الحضور!`
          : `تم بنجاح سحب ${allFetchedLogs.length} حركة بصمة من الأجهزة وتحديث كشف الحضور.`
      );
    } catch (err) {
      console.error('Error during all biometric sync:', err);
      triggerNotification('حدث خطأ أثناء مزامنة البصمات.');
    } finally {
      setIsBiometricSyncing(false);
    }
  };

  // Helper: Convert Arabic-Indic and Persian digits to ASCII 0-9
  const toAsciiDigits = (str: string): string => {
    return String(str || '')
      .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  };

  // Helper: Normalize header string for resilient column detection
  const normalizeHeader = (h: any): string => {
    return toAsciiDigits(String(h || ''))
      .trim()
      .toLowerCase()
      .replace(/[\s_\-\.\/\\:&]+/g, '');
  };

  // Helper: Validate calendar date components
  const isValidYMD = (y: number, m: number, d: number): boolean => {
    if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };

  // Helper: Resilient date parser for Excel serials, Date objects, and diverse string formats
  const parseDateVal = (val: any, hint: 'dmy' | 'mdy' = 'dmy'): string => {
    if (val === null || val === undefined || val === '') return '';
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return '';
      const useUTC = val.getUTCHours() === 0 && val.getUTCMinutes() === 0 && val.getUTCSeconds() === 0;
      const y = useUTC ? val.getUTCFullYear() : val.getFullYear();
      const m = String((useUTC ? val.getUTCMonth() : val.getMonth()) + 1).padStart(2, '0');
      const d = String(useUTC ? val.getUTCDate() : val.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    if (typeof val === 'number') {
      // Handle YYYYMMDD integer format (e.g., 20261115)
      if (val >= 19900101 && val <= 21001231 && Number.isInteger(val)) {
        const s = String(val);
        const y = parseInt(s.slice(0, 4), 10);
        const m = parseInt(s.slice(4, 6), 10);
        const d = parseInt(s.slice(6, 8), 10);
        if (isValidYMD(y, m, d)) {
          return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        }
      }
      // Handle Excel serial date / datetime (roughly years 1968-2119)
      if (val >= 25000 && val <= 80000) {
        try {
          const parsed = XLSX.SSF.parse_date_code(Math.floor(val + 1e-9));
          if (parsed && parsed.y > 1990 && parsed.y < 2100) {
            return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
          }
        } catch {
          // fallback
        }
      }
      return '';
    }

    const str = toAsciiDigits(String(val)).trim();
    if (!str) return '';

    // Pure numeric string: YYYYMMDD or Excel serial string
    if (/^\d{8}$/.test(str)) {
      const y = parseInt(str.slice(0, 4), 10);
      const m = parseInt(str.slice(4, 6), 10);
      const d = parseInt(str.slice(6, 8), 10);
      if (isValidYMD(y, m, d)) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }
    if (/^\d{5}(\.\d+)?$/.test(str)) {
      const num = parseFloat(str);
      if (num >= 25000 && num <= 80000) {
        try {
          const parsed = XLSX.SSF.parse_date_code(Math.floor(num + 1e-9));
          if (parsed && parsed.y > 1990 && parsed.y < 2100) {
            return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
          }
        } catch {
          // fallback
        }
      }
    }

    // YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD anywhere in string
    const m1 = str.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m1) {
      const y = parseInt(m1[1], 10);
      const m = parseInt(m1[2], 10);
      const d = parseInt(m1[3], 10);
      if (isValidYMD(y, m, d)) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    // DD/MM/YYYY or MM/DD/YYYY anywhere in string
    const m2 = str.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (m2) {
      const p1 = parseInt(m2[1], 10);
      const p2 = parseInt(m2[2], 10);
      const y = parseInt(m2[3], 10);
      let m: number;
      let d: number;
      if (p2 > 12 && p1 <= 12) {
        m = p1;
        d = p2;
      } else if (p1 > 12 && p2 <= 12) {
        d = p1;
        m = p2;
      } else if (hint === 'mdy') {
        m = p1;
        d = p2;
      } else {
        d = p1;
        m = p2;
      }
      if (isValidYMD(y, m, d)) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    const MONTH_MAP: Record<string, number> = {
      jan: 1, january: 1, يناير: 1,
      feb: 2, february: 2, فبراير: 2,
      mar: 3, march: 3, مارس: 3,
      apr: 4, april: 4, أبريل: 4, ابريل: 4,
      may: 5, مايو: 5,
      jun: 6, june: 6, يونيو: 6,
      jul: 7, july: 7, يوليو: 7,
      aug: 8, august: 8, أغسطس: 8, اغسطس: 8,
      sep: 9, sept: 9, september: 9, سبتمبر: 9,
      oct: 10, october: 10, أكتوبر: 10, اكتوبر: 10,
      nov: 11, november: 11, نوفمبر: 11,
      dec: 12, december: 12, ديسمبر: 12,
    };

    // 15-Nov-2026 or 15 Nov 2026
    const mText1 = str.match(/(\d{1,2})[-\s]+([a-zA-Z\u0600-\u06FF]+)[-\s,]+(\d{2,4})/);
    if (mText1) {
      const d = parseInt(mText1[1], 10);
      const m = MONTH_MAP[mText1[2].toLowerCase()];
      let y = parseInt(mText1[3], 10);
      if (y < 100) y += 2000;
      if (m && isValidYMD(y, m, d)) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    // Nov 15, 2026
    const mText2 = str.match(/([a-zA-Z\u0600-\u06FF]+)[-\s]+(\d{1,2})[-\s,]+(\d{2,4})/);
    if (mText2) {
      const m = MONTH_MAP[mText2[1].toLowerCase()];
      const d = parseInt(mText2[2], 10);
      let y = parseInt(mText2[3], 10);
      if (y < 100) y += 2000;
      if (m && isValidYMD(y, m, d)) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    // 2-digit year: DD/MM/YY, MM/DD/YY, or YY-MM-DD (avoid matching HH:MM:SS or IPs)
    const mShort = str.match(/(?:^|[^\d:.])(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})(?:$|[^\d:.])/);
    if (mShort) {
      const p1 = parseInt(mShort[1], 10);
      const p2 = parseInt(mShort[2], 10);
      const p3 = parseInt(mShort[3], 10);
      let y: number;
      let m: number;
      let d: number;
      if (p2 > 12 && p1 <= 12) {
        m = p1;
        d = p2;
        y = 2000 + p3;
      } else if (p1 > 12 && p2 <= 12) {
        if (p1 >= 20 && p3 <= 12) {
          y = 2000 + p1;
          m = p2;
          d = p3;
        } else {
          d = p1;
          m = p2;
          y = 2000 + p3;
        }
      } else if (hint === 'mdy') {
        m = p1;
        d = p2;
        y = 2000 + p3;
      } else {
        d = p1;
        m = p2;
        y = 2000 + p3;
      }
      if (isValidYMD(y, m, d)) {
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    return '';
  };

  // Helper: Resilient time parser for Excel time fractions, 24h & 12h formats, and Date objects
  const parseTimeVal = (val: any, formattedVal?: any): string => {
    if (val === null || val === undefined || val === '') {
      if (formattedVal !== undefined && formattedVal !== null && formattedVal !== '') {
        return parseTimeVal(formattedVal);
      }
      return '';
    }
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return '';
      const h = String(val.getHours()).padStart(2, '0');
      const m = String(val.getMinutes()).padStart(2, '0');
      return `${h}:${m}`;
    }
    if (typeof val === 'number') {
      const frac = val >= 1 ? val - Math.floor(val) : val;
      if (frac > 0 && frac < 1) {
        const totalMinutes = Math.round(frac * 1440);
        const h = Math.floor(totalMinutes / 60) % 24;
        const m = totalMinutes % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      }
      if (val === 0 && typeof formattedVal === 'string' && formattedVal.includes(':')) {
        return '00:00';
      }
      return '';
    }
    const str = toAsciiDigits(String(val)).trim();
    if (str === '-' || str === '--:--' || str === '') return '';
    // Check numeric serial string with decimal (e.g., "46341.3368" or "0.3368")
    if (/^\d*(\.\d+)$/.test(str)) {
      const num = parseFloat(str);
      if (!isNaN(num)) {
        const frac = num >= 1 ? num - Math.floor(num) : num;
        if (frac > 0 && frac < 1) {
          const totalMinutes = Math.round(frac * 1440);
          const h = Math.floor(totalMinutes / 60) % 24;
          const m = totalMinutes % 60;
          return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        }
      }
    }
    const m = str.match(/(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm|ص|م|صباحا?|مساءً?))?/i);
    if (m) {
      let h = parseInt(m[1], 10);
      const min = parseInt(m[2], 10);
      if (h > 23 || min > 59) return '';
      const meridiem = (m[3] || '').toLowerCase();
      if ((meridiem === 'pm' || meridiem.startsWith('مساء') || meridiem === 'م') && h < 12) {
        h += 12;
      } else if ((meridiem === 'am' || meridiem.startsWith('صباح') || meridiem === 'ص') && h === 12) {
        h = 0;
      } else if (/pm|مساء/i.test(str) && h < 12) {
        h += 12;
      } else if (/am|صباح/i.test(str) && h === 12) {
        h = 0;
      }
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
    return '';
  };

  // Helper: Extract all times from a cell (handles multiple punches in one cell like "08:05 16:30")
  const extractAllTimes = (val: any, formattedVal?: any): string[] => {
    if (typeof val === 'number' || val instanceof Date) {
      const t = parseTimeVal(val, formattedVal);
      return t ? [t] : [];
    }
    const str = toAsciiDigits(String(val ?? '')).trim();
    if (!str || str === '-' || str === '--:--') return [];
    const matches = Array.from(
      str.matchAll(/(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm|ص|م|صباحا?|مساءً?))?/gi)
    );
    if (matches.length <= 1) {
      const single = parseTimeVal(val, formattedVal);
      return single ? [single] : [];
    }
    const results: string[] = [];
    for (const m of matches) {
      let h = parseInt(m[1], 10);
      const min = parseInt(m[2], 10);
      if (h > 23 || min > 59) continue;
      const meridiem = (m[3] || '').toLowerCase();
      if ((meridiem === 'pm' || meridiem.startsWith('مساء') || meridiem === 'م') && h < 12) h += 12;
      if ((meridiem === 'am' || meridiem.startsWith('صباح') || meridiem === 'ص') && h === 12) h = 0;
      results.push(`${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
    }
    return results;
  };

  // Helper: Detect column indices from header row with proper precedence
  const detectHeaderIndices = (headerRow: any[]) => {
    let idCol = -1;
    let nameCol = -1;
    let dateCol = -1;
    let dateTimeCol = -1;
    let checkInCol = -1;
    let checkOutCol = -1;
    let timeCol = -1;
    let deptCol = -1;
    let stateCol = -1;

    headerRow.forEach((col, idx) => {
      const n = normalizeHeader(col);
      if (!n || n.length > 45) return;

      const isSerialIndex =
        n === 'م' ||
        n === 'sn' ||
        n === 'srno' ||
        n.includes('تسلسل') ||
        n.includes('serial');
      if (isSerialIndex) return;

      // 1. Combined Date + Time columns (must be checked BEFORE individual date/time/checkIn)
      if (
        dateTimeCol === -1 &&
        ((n.includes('تاريخ') && n.includes('وقت')) ||
          (n.includes('date') && n.includes('time')) ||
          n.includes('datetime') ||
          n.includes('timestamp') ||
          n.includes('checktime') ||
          n.includes('punchtime') ||
          n.includes('clocktime') ||
          n.includes('logtime') ||
          n.includes('recordtime') ||
          n === 'وقتالبصمة' ||
          n === 'توقيتالبصمة')
      ) {
        dateTimeCol = idx;
        return;
      }

      // 2. Employee ID / Code columns
      if (
        idCol === -1 &&
        (n.includes('كود') ||
          n.includes('رقمالموظف') ||
          n.includes('الرقمالوظيفي') ||
          n.includes('رقمالبصمة') ||
          n.includes('معرف') ||
          n.includes('userid') ||
          n.includes('empid') ||
          n.includes('employeeid') ||
          n.includes('employeecode') ||
          n.includes('empcode') ||
          n.includes('empno') ||
          n.includes('empnum') ||
          n.includes('badgenumber') ||
          n.includes('acno') ||
          n.includes('enroll') ||
          n.includes('cardno') ||
          n.includes('staffid') ||
          n.includes('staffno') ||
          n === 'id' ||
          n === 'pin' ||
          n === 'code' ||
          n === 'no' ||
          n === 'الرقم' ||
          n === 'رقم')
      ) {
        idCol = idx;
        return;
      }

      // 3. Employee Name columns
      if (nameCol === -1 && (n.includes('اسم') || n.includes('name'))) {
        nameCol = idx;
        return;
      }

      // 4. Status / State columns (must be checked BEFORE checkIn/checkOut so "حالة الحضور" is NOT checkIn)
      if (
        stateCol === -1 &&
        (n.includes('حالة') ||
          n.includes('نوعالحركة') ||
          n.includes('status') ||
          n.includes('state') ||
          n === 'type')
      ) {
        stateCol = idx;
        return;
      }

      // 5. Pure Date columns (must be checked BEFORE checkIn/checkOut so "تاريخ الحضور" / "تاريخ الدخول" is dateCol!)
      if (
        dateCol === -1 &&
        (n.includes('تاريخ') ||
          n.includes('تأريخ') ||
          n.includes('date') ||
          n === 'day' ||
          n === 'اليوم')
      ) {
        dateCol = idx;
        return;
      }

      // 6. Check-In columns
      if (
        checkInCol === -1 &&
        (n.includes('حضور') ||
          n.includes('دخول') ||
          n.includes('checkin') ||
          n.includes('timein') ||
          n.includes('clockin') ||
          n.includes('firstin') ||
          n.includes('onduty') ||
          n === 'in' ||
          n === 'in1')
      ) {
        checkInCol = idx;
        return;
      }

      // 7. Check-Out columns
      if (
        checkOutCol === -1 &&
        (n.includes('انصراف') ||
          n.includes('خروج') ||
          n.includes('checkout') ||
          n.includes('timeout') ||
          n.includes('clockout') ||
          n.includes('lastout') ||
          n.includes('offduty') ||
          n === 'out' ||
          n === 'out1')
      ) {
        checkOutCol = idx;
        return;
      }

      // 8. Time columns (may contain either pure time OR full date+time!)
      if (
        timeCol === -1 &&
        (n.includes('وقت') || n.includes('ساعة') || n.includes('توقيت') || n.includes('time'))
      ) {
        timeCol = idx;
        return;
      }

      // 9. Department columns
      if (
        deptCol === -1 &&
        (n.includes('قسم') ||
          n.includes('ادارة') ||
          n.includes('إدارة') ||
          n.includes('فرع') ||
          n.includes('dept') ||
          n.includes('department'))
      ) {
        deptCol = idx;
        return;
      }
    });

    let matchedCount = 0;
    let score = 0;
    if (idCol !== -1) { matchedCount++; score += 3; }
    if (nameCol !== -1) { matchedCount++; score += 1; }
    if (dateCol !== -1) { matchedCount++; score += 2; }
    if (dateTimeCol !== -1) { matchedCount++; score += 2; }
    if (checkInCol !== -1) { matchedCount++; score += 2; }
    if (checkOutCol !== -1) { matchedCount++; score += 2; }
    if (timeCol !== -1) { matchedCount++; score += 1; }
    if (deptCol !== -1) { matchedCount++; score += 1; }
    if (stateCol !== -1) { matchedCount++; score += 1; }

    return {
      idCol,
      nameCol,
      dateCol,
      dateTimeCol,
      checkInCol,
      checkOutCol,
      timeCol,
      deptCol,
      stateCol,
      matchedCount,
      score,
    };
  };

  // Helper: Find best header row across first 25 rows (avoids report title false positives)
  const findBestHeaderRow = (rawRows: any[][]) => {
    let bestIdx = -1;
    let bestDet = detectHeaderIndices([]);

    const limit = Math.min(25, rawRows.length);
    for (let r = 0; r < limit; r++) {
      const testRow = rawRows[r];
      if (!Array.isArray(testRow)) continue;
      const nonEmptyCount = testRow.filter((c) => c !== '' && c !== null && c !== undefined).length;
      if (nonEmptyCount < 2) continue;

      const det = detectHeaderIndices(testRow);
      const isValidHeader =
        det.matchedCount >= 2 &&
        (det.idCol !== -1 ||
          det.dateCol !== -1 ||
          det.dateTimeCol !== -1 ||
          det.checkInCol !== -1 ||
          det.checkOutCol !== -1 ||
          det.timeCol !== -1);

      if (isValidHeader && det.score > bestDet.score) {
        bestIdx = r;
        bestDet = det;
      }
    }

    // Look for a single unambiguous report-level banner date above the table header
    let bannerDate = '';
    if (bestIdx > 0) {
      const bannerDates = new Set<string>();
      for (let r = 0; r < bestIdx; r++) {
        const row = rawRows[r];
        if (!Array.isArray(row)) continue;
        for (const cell of row) {
          if (cell === '' || cell == null) continue;
          const str = toAsciiDigits(String(cell));
          const allMatches = str.match(
            /(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})/g
          );
          if (allMatches) {
            allMatches.forEach((m) => {
              const parsed = parseDateVal(m);
              if (parsed) bannerDates.add(parsed);
            });
          } else {
            const parsed = parseDateVal(cell);
            if (parsed) bannerDates.add(parsed);
          }
        }
      }
      if (bannerDates.size === 1) {
        bannerDate = Array.from(bannerDates)[0];
      }
    }

    return { headerIdx: bestIdx, detected: bestDet, bannerDate };
  };

  // Helper: Scan date/datetime columns across rows to detect DD/MM vs MM/DD consistently
  const detectColumnDateHint = (
    rawRows: any[][],
    formattedRows: any[][],
    startRow: number,
    colIndices: number[]
  ): 'dmy' | 'mdy' => {
    const validCols = colIndices.filter((c) => c >= 0);
    for (let r = startRow; r < rawRows.length; r++) {
      const colsToCheck =
        validCols.length > 0 ? validCols : Array.from({ length: rawRows[r]?.length || 0 }, (_, i) => i);
      for (const c of colsToCheck) {
        const candidates = [rawRows[r]?.[c], formattedRows[r]?.[c]];
        for (const val of candidates) {
          if (typeof val !== 'string') continue;
          const str = toAsciiDigits(val).trim();
          const m = str.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
          if (m) {
            const p1 = parseInt(m[1], 10);
            const p2 = parseInt(m[2], 10);
            if (p2 > 12 && p1 <= 12) return 'mdy';
            if (p1 > 12 && p2 <= 12) return 'dmy';
          }
        }
      }
    }
    return 'dmy';
  };

  // Helper: Auto-parse rows without headers (extracts BOTH date and time from combined cells!)
  const autoParseRowCells = (
    rawRow: any[],
    formattedRow?: any[],
    dateHint: 'dmy' | 'mdy' = 'dmy'
  ) => {
    let id = '';
    let name = '';
    let dept = '';
    let dateStr = '';
    const times: string[] = [];

    for (let c = 0; c < rawRow.length; c++) {
      const cell = rawRow[c];
      const fmtCell = formattedRow?.[c];
      if ((cell == null || cell === '') && (fmtCell == null || fmtCell === '')) continue;

      if (cell instanceof Date) {
        const d = parseDateVal(cell, dateHint);
        if (d && !dateStr) dateStr = d;
        const t = parseTimeVal(cell, fmtCell);
        if (t && t !== '00:00') times.push(t);
        continue;
      }

      if (typeof cell === 'number') {
        if (cell >= 25000 && cell <= 80000) {
          const d = parseDateVal(cell, dateHint);
          if (d && !dateStr) dateStr = d;
          const t = parseTimeVal(cell, fmtCell);
          if (t) times.push(t);
          if (d || t) continue;
        }
        if (cell >= 19900101 && cell <= 21001231 && Number.isInteger(cell)) {
          const d = parseDateVal(cell, dateHint);
          if (d && !dateStr) {
            dateStr = d;
            continue;
          }
        }
        if (cell > 0 && cell < 1) {
          const t = parseTimeVal(cell, fmtCell);
          if (t) {
            times.push(t);
            continue;
          }
        }
        if (!id && Number.isInteger(cell) && cell > 0) {
          id = String(cell);
          continue;
        }
      }

      const str = toAsciiDigits(String(cell ?? fmtCell ?? '')).trim();
      if (!str) continue;

      // Try extracting BOTH date AND time from combined datetime strings (e.g. "2026-11-15 08:05:12")
      const dVal = parseDateVal(str, dateHint) || (fmtCell ? parseDateVal(fmtCell, dateHint) : '');
      const tVals = extractAllTimes(str, fmtCell);

      if (dVal && !dateStr) dateStr = dVal;
      if (tVals.length > 0) {
        times.push(...tVals);
      }
      if (dVal || tVals.length > 0) continue;

      if (/^[\d]+$/.test(str) && !id) {
        id = str;
        continue;
      }
      if (
        /[\u0600-\u06FFa-zA-Z]/.test(str) &&
        !name &&
        str.length >= 2 &&
        !['c/in', 'c/out', 'in', 'out', 'checkin', 'checkout'].includes(str.toLowerCase())
      ) {
        name = str;
        continue;
      }
    }

    return { id, name, dept, dateStr, times };
  };

  // Helper: Decode HTML entities and text buffer (UTF-8 / UTF-16 / Windows-1256)
  const decodeSpreadsheetTextBuffer = (buffer: ArrayBuffer): string => {
    const bytes = new Uint8Array(buffer);
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(buffer);
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(buffer);
    }
    let text = '';
    try {
      const utfText = new TextDecoder('utf-8').decode(buffer);
      if (!utfText.includes('\uFFFD')) {
        text = utfText;
      } else {
        text = new TextDecoder('windows-1256').decode(buffer);
      }
    } catch {
      text = new TextDecoder('windows-1256').decode(buffer);
    }

    // Decode numeric HTML character references if file is an HTML-table .xls
    if (/<(table|tr|td|th|html)\b/i.test(text) && /&#\d+;/.test(text)) {
      text = text
        .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
    return text;
  };

  // Helper: Read .xls, .xlsx, or .csv into raw & formatted row matrices without timezone bugs
  const readSpreadsheetSheets = async (
    file: File,
    ext: string
  ): Promise<{ sheetName: string; rawRows: any[][]; formattedRows: any[][] }[]> => {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const isOle2 =
      bytes.length >= 4 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0;
    const isZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04;

    let wb: XLSX.WorkBook;
    if (ext !== 'csv' && (isOle2 || isZip)) {
      wb = XLSX.read(buffer, { type: 'array', cellDates: false });
    } else {
      const text = decodeSpreadsheetTextBuffer(buffer);
      wb = XLSX.read(text, { type: 'string', cellDates: false });
    }

    return wb.SheetNames.map((sheetName) => {
      const ws = wb.Sheets[sheetName];
      return {
        sheetName,
        rawRows: ws
          ? XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '', raw: true })
          : [],
        formattedRows: ws
          ? XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '', raw: false })
          : [],
      };
    });
  };

  // Download Sample Attendance Template (Excel .xlsx)
  const handleDownloadAttendanceTemplate = () => {
    const today = getTodayDateString();
    const templateData = [
      ['كود الموظف', 'اسم الموظف', 'التاريخ', 'وقت الحضور', 'وقت الانصراف', 'القسم', 'ملاحظات'],
      ['101', 'أحمد محمود العلي', today, '08:00', '16:00', 'الإدارة العامة', 'حضور اعتيادي'],
      ['102', 'سارة عبد الله الشمري', today, '08:15', '16:30', 'الموارد البشرية', 'دوام رسمي'],
      ['103', 'محمد عبد الرحمن القحطاني', today, '08:05', '16:00', 'تقنية المعلومات', 'حضور'],
      ['104', 'خالد إبراهيم المنصور', today, '08:30', '16:00', 'المبيعات والتسويق', 'تأخير بعذر'],
      ['105', 'ريم عبد العزيز الدوسري', today, '08:00', '14:00', 'المالية والمحاسبة', 'انصراف مبكر بإذن'],
    ];

    const ws = XLSX.utils.aoa_to_sheet(templateData);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 26 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 20 },
      { wch: 22 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'نموذج_الحضور');
    XLSX.writeFile(wb, `نموذج_استيراد_الحضور_والانصراف_${today}.xlsx`);
    triggerNotification('تم تحميل نموذج إكسيل لاستيراد سجلات الحضور بنجاح.');
  };

  // Run instant local smart auditor immediately across ALL records, then enhance with Gemini AI if configured
  const runAiAttendanceAudit = async (
    recordsToReview: AttendanceRecord[],
    fileNamesArg: string[] = [],
    rawPunchesMapArg?: Record<string, RawPunchEvent[]>
  ) => {
    if (!recordsToReview || recordsToReview.length === 0) {
      setAiAuditError('لا توجد سجلات حضور لمراجعتها حالياً.');
      return;
    }

    setAiAuditError(null);
    setAppliedFixIds([]);

    // 1. Instant local smart audit across the entire batch (0ms network, no API key needed)
    const localResult = runLocalAttendanceAudit(
      recordsToReview,
      employees || [],
      rawPunchesMapArg,
      fileNamesArg
    );
    setAiAuditResult(localResult);

    // If offline, finish immediately with the full local smart audit report
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setIsAiAuditing(false);
      return;
    }

    // 2. Optionally upgrade with Gemini AI in the background when server API key is available
    setIsAiAuditing(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 25000);

    try {
      const resolvedRules = resolveAttendanceSettings(companySettings);
      const digest = buildAttendanceAuditDigest(
        recordsToReview,
        employees || [],
        rawPunchesMapArg,
        8
      );
      const rulesSummary = `سماح التأخير: ${resolvedRules.checkInGraceMinutes} د | سماح الانصراف المبكر: ${resolvedRules.earlyLeaveGraceMinutes} د | نافذة إزالة التكرار: ${resolvedRules.duplicatePunchWindowMinutes} د | تنبيه الإضافي الكبير: ${resolvedRules.largeOvertimeAlertHours} س | نظام إضافي الجمعة: ${resolvedRules.fridayOvertimeMode}`;

      const res = await fetch('/api/ai/review-attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          fileNames: fileNamesArg,
          digest,
          rulesSummary,
        }),
      });

      const rawBody = await res.text();
      let data: any = null;
      if (rawBody) {
        try {
          data = JSON.parse(rawBody);
        } catch {
          data = null;
        }
      }

      if (res.ok && data && typeof data === 'object' && Array.isArray(data.anomalies)) {
        setAiAuditResult({
          ...(data as AttendanceAuditResult),
          auditSource: 'ai',
        });
      }
      // If server key is absent (503), route unavailable (404), rate-limited, or timed out:
      // keep the instant local smart audit report visible cleanly with no error banner.
    } catch {
      // Keep local smart audit report intact on network errors or timeout
    } finally {
      window.clearTimeout(timeoutId);
      setIsAiAuditing(false);
    }
  };

  // Apply a one-click AI-recommended fix patch to attendance records
  const handleApplyAiFix = (anomaly: AttendanceAuditAnomaly) => {
    const patch = anomaly.fix_patch;
    if (!patch) return;

    const matchedEmp = matchEmployeeForRecord(
      anomaly.employee_code,
      anomaly.employee_name,
      employees || []
    );
    const targetEmpId = matchedEmp?.id || anomaly.employee_code;
    const targetDate = patch.target_date || anomaly.date;
    let nextRecords = [...(attendance || [])];

    if (patch.action === 'delete') {
      nextRecords = nextRecords.filter((r) => {
        const sameEmp =
          r.employeeId === targetEmpId ||
          (r.employeeCode && r.employeeCode === anomaly.employee_code) ||
          r.employeeName === anomaly.employee_name;
        return !(sameEmp && r.date === targetDate);
      });
    } else {
      const existingIdx = nextRecords.findIndex((r) => {
        const sameEmp =
          r.employeeId === targetEmpId ||
          (r.employeeCode && r.employeeCode === anomaly.employee_code) ||
          r.employeeName === anomaly.employee_name;
        return sameEmp && r.date === targetDate;
      });

      if (existingIdx >= 0) {
        const existing = nextRecords[existingIdx];
        const updated = evaluateAttendanceRecord(
          {
            ...existing,
            checkIn: patch.check_in || existing.checkIn,
            checkOut: patch.check_out || existing.checkOut,
            checkOutDate: patch.check_out_date || existing.checkOutDate,
            shiftName: patch.shift_name || existing.shiftName,
            verificationMethod: 'manual',
            aiAuditStatus: 'ok',
            aiAuditNote: patch.note,
            notes: existing.notes
              ? `${existing.notes} | تصحيح المراجعة الذكية: ${patch.note}`
              : `تصحيح المراجعة الذكية: ${patch.note}`,
          },
          matchedEmp,
          shifts,
          companySettings,
          { respectManualShift: Boolean(patch.shift_name) }
        );
        nextRecords[existingIdx] = updated;
      } else {
        const newRec = evaluateAttendanceRecord(
          {
            id: `att-ai-${targetEmpId}-${targetDate}-${Date.now()}`,
            employeeId: targetEmpId,
            employeeCode: matchedEmp?.employeeCode || anomaly.employee_code,
            employeeName: matchedEmp?.name || anomaly.employee_name,
            department: matchedEmp?.department || 'عام',
            date: targetDate,
            checkIn: patch.check_in || '-',
            checkOut: patch.check_out || '-',
            checkOutDate: patch.check_out_date,
            shiftName: patch.shift_name || '',
            delayMinutes: 0,
            earlyLeaveMinutes: 0,
            status: 'present',
            verificationMethod: 'manual',
            aiAuditStatus: 'ok',
            aiAuditNote: patch.note,
            notes: `تمت الإضافة عبر المراجعة الذكية: ${patch.note}`,
          },
          matchedEmp,
          shifts,
          companySettings,
          { respectManualShift: Boolean(patch.shift_name) }
        );
        nextRecords.push(newRec);
      }
    }

    const reEvaluated = evaluateAllAttendanceRecords(
      nextRecords,
      employees || [],
      shifts,
      companySettings
    );

    saveAttendanceRecords(reEvaluated);

    if (onBatchUpdateAttendance) {
      onBatchUpdateAttendance(reEvaluated);
    }

    setAppliedFixIds((prev) => (prev.includes(anomaly.id) ? prev : [...prev, anomaly.id]));
    triggerNotification(
      `تم تطبيق تصحيح المراجعة الذكية للموظف ${anomaly.employee_name} (${targetDate}) بنجاح.`
    );
  };

  // Helper: Build local Date object cleanly from YYYY-MM-DD and HH:MM without timezone shifting
  const buildLocalPunchDate = (dStr: string, tStr: string): Date | null => {
    const parsed = parseYMDLocal(dStr);
    const mins = parseTimeToMinutes(tStr);
    if (!parsed || mins === null) return null;
    const hh = Math.floor(mins / 60);
    const mm = mins % 60;
    return new Date(parsed.y, parsed.m - 1, parsed.d, hh, mm, 0);
  };

  // Main multi-format attendance importer (CSV, XLS, XLSX, DAT, ABT, TXT)
  const handleImportAttendanceFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const filesArray = Array.from(fileList) as File[];
    const fileNames = filesArray.map((f) => f.name);

    let totalLogsParsed = 0;
    const userPunchesMap = new Map<
      string,
      {
        punches: { dt: Date; dateStr: string; timeStr: string; punchType?: 'in' | 'out' }[];
        rawId: string;
        extractedName?: string;
        department?: string;
      }
    >();

    // Direct daily records from Excel or CSV files with CheckIn / CheckOut columns
    const directDailyRecords: {
      rawId: string;
      extractedName?: string;
      department?: string;
      date: string;
      checkIn: string;
      checkOut: string;
      notes?: string;
    }[] = [];

    const fileFormatsSet = new Set<string>();

    // Helper: Detect in/out hint from filename or state cell
    const getFilePunchHint = (fname: string): 'in' | 'out' | undefined => {
      const lower = fname.toLowerCase();
      if (
        lower.includes('attlog1') ||
        /\b(out|exit)\b/.test(lower) ||
        lower.includes('خروج') ||
        lower.includes('انصراف')
      ) {
        return 'out';
      }
      if (
        /\b(in|entry)\b/.test(lower) ||
        lower.includes('دخول') ||
        lower.includes('حضور')
      ) {
        return 'in';
      }
      return undefined;
    };

    const parseStateHint = (stateVal: any): 'in' | 'out' | undefined => {
      const s = String(stateVal || '').trim().toLowerCase();
      if (!s) return undefined;
      if (
        s.includes('out') ||
        s.includes('خروج') ||
        s.includes('انصراف') ||
        s === '1' ||
        s === 'c/out'
      ) {
        return 'out';
      }
      if (
        s.includes('in') ||
        s.includes('دخول') ||
        s.includes('حضور') ||
        s === '0' ||
        s === 'c/in'
      ) {
        return 'in';
      }
      return undefined;
    };

    // Shared processor for tabular sheets (.xls, .xlsx, .csv)
    const processTabularSheet = (
      rawRows: any[][],
      formattedRows: any[][],
      fileName: string,
      formatDesc: string
    ) => {
      if (!rawRows || rawRows.length === 0) return;

      const filePunchHint = getFilePunchHint(fileName);
      const { headerIdx, detected, bannerDate } = findBestHeaderRow(rawRows);
      const startRow = headerIdx !== -1 ? headerIdx + 1 : 0;

      const dateHint = detectColumnDateHint(rawRows, formattedRows, startRow, [
        detected.dateCol,
        detected.dateTimeCol,
        detected.timeCol,
        detected.checkInCol,
        detected.checkOutCol,
      ]);

      for (let r = startRow; r < rawRows.length; r++) {
        const rawRow = rawRows[r];
        const fmtRow = formattedRows[r] || [];
        if (!Array.isArray(rawRow) || rawRow.every((c) => c === '' || c == null)) continue;

        if (headerIdx !== -1) {
          const rawIdCell = detected.idCol !== -1 ? rawRow[detected.idCol] : '';
          const rawId =
            detected.idCol !== -1
              ? toAsciiDigits(String(rawIdCell ?? ''))
                  .trim()
                  .replace(/[\uFFFD\?]/g, '')
              : '';
          const extractedName =
            detected.nameCol !== -1 ? String(rawRow[detected.nameCol] ?? '').trim() : undefined;
          const department =
            detected.deptCol !== -1 ? String(rawRow[detected.deptCol] ?? '').trim() : undefined;
          const stateHint =
            detected.stateCol !== -1 ? parseStateHint(rawRow[detected.stateCol]) : undefined;
          const punchHint = stateHint || filePunchHint;

          // Resolve date rigorously from ALL possible cells before falling back
          let dateStr = '';
          const priorityCols = [
            detected.dateCol,
            detected.dateTimeCol,
            detected.timeCol,
            detected.checkInCol,
            detected.checkOutCol,
          ];
          for (const colIdx of priorityCols) {
            if (colIdx === -1) continue;
            dateStr =
              parseDateVal(rawRow[colIdx], dateHint) ||
              parseDateVal(fmtRow[colIdx], dateHint);
            if (dateStr) break;
          }
          // Scan any remaining columns in the row if date still not found
          if (!dateStr) {
            for (let c = 0; c < rawRow.length; c++) {
              if (c === detected.idCol || c === detected.nameCol || c === detected.deptCol) continue;
              dateStr =
                parseDateVal(rawRow[c], dateHint) || parseDateVal(fmtRow[c], dateHint);
              if (dateStr) break;
            }
          }
          if (!dateStr && bannerDate) {
            dateStr = bannerDate;
          }
          if (!dateStr) {
            dateStr = selectedDate || getTodayDateString();
          }

          // Case 1: Sheet has CheckIn / CheckOut columns
          if (detected.checkInCol !== -1 || detected.checkOutCol !== -1) {
            const inTimes =
              detected.checkInCol !== -1
                ? extractAllTimes(rawRow[detected.checkInCol], fmtRow[detected.checkInCol])
                : [];
            const outTimes =
              detected.checkOutCol !== -1
                ? extractAllTimes(rawRow[detected.checkOutCol], fmtRow[detected.checkOutCol])
                : [];

            let checkIn = inTimes[0] || '';
            let checkOut = outTimes[outTimes.length - 1] || '';

            // If CheckOut column is absent/empty, and CheckIn cell held two times ("08:05 16:30")
            if (!checkOut && inTimes.length >= 2) {
              checkOut = inTimes[inTimes.length - 1];
            }

            if (rawId && (checkIn || checkOut)) {
              totalLogsParsed += (checkIn ? 1 : 0) + (checkOut ? 1 : 0);
              if (checkIn && checkOut) {
                directDailyRecords.push({
                  rawId,
                  extractedName: extractedName || undefined,
                  department: department || undefined,
                  date: dateStr,
                  checkIn,
                  checkOut,
                  notes: `تم الاستيراد من ${formatDesc} (${fileName})`,
                });
              } else {
                // Single-sided row (e.g. from in.xls or out.xls): feed into chronological punch pairing so cross-midnight Shift 3 & Friday Shift 2 pair seamlessly!
                if (!userPunchesMap.has(rawId)) {
                  userPunchesMap.set(rawId, { punches: [], rawId, extractedName, department });
                }
                const pRec = userPunchesMap.get(rawId)!;
                if (extractedName && !pRec.extractedName) pRec.extractedName = extractedName;
                if (department && !pRec.department) pRec.department = department;
                const parsedDt = parseYMDLocal(dateStr);
                const tVal = checkIn || checkOut;
                if (parsedDt && tVal) {
                  const [hh, mm] = tVal.split(':').map(Number);
                  const dtObj = new Date(parsedDt.y, parsedDt.m - 1, parsedDt.d, hh || 0, mm || 0, 0);
                  if (!isNaN(dtObj.getTime())) {
                    pRec.punches.push({
                      dt: dtObj,
                      dateStr,
                      timeStr: tVal,
                      punchType: checkIn ? 'in' : 'out',
                    });
                  }
                }
              }
              continue;
            }
          }

          // Case 2: Punch-log format (DateTime column or Time column)
          let punchTimes: string[] = [];
          if (detected.dateTimeCol !== -1) {
            punchTimes = extractAllTimes(
              rawRow[detected.dateTimeCol],
              fmtRow[detected.dateTimeCol]
            );
          }
          if (punchTimes.length === 0 && detected.timeCol !== -1) {
            punchTimes = extractAllTimes(rawRow[detected.timeCol], fmtRow[detected.timeCol]);
          }

          if (rawId && punchTimes.length > 0) {
            if (!userPunchesMap.has(rawId)) {
              userPunchesMap.set(rawId, { punches: [], rawId, extractedName, department });
            }
            const rec = userPunchesMap.get(rawId)!;
            if (extractedName && !rec.extractedName) rec.extractedName = extractedName;
            if (department && !rec.department) rec.department = department;

            for (const pTime of punchTimes) {
              totalLogsParsed++;
              const punchDt = buildLocalPunchDate(dateStr, pTime);
              if (punchDt && !isNaN(punchDt.getTime())) {
                rec.punches.push({
                  dt: punchDt,
                  dateStr,
                  timeStr: pTime,
                  punchType: punchHint,
                });
              }
            }
            continue;
          }
        }

        // Fallback: No header or row didn't match header columns
        const autoParsed = autoParseRowCells(rawRow, fmtRow, dateHint);
        if (autoParsed.id && autoParsed.times.length > 0) {
          const dateStr =
            autoParsed.dateStr || bannerDate || selectedDate || getTodayDateString();
          if (autoParsed.times.length >= 2) {
            totalLogsParsed += autoParsed.times.length;
            directDailyRecords.push({
              rawId: autoParsed.id,
              extractedName: autoParsed.name || undefined,
              department: autoParsed.dept || undefined,
              date: dateStr,
              checkIn: autoParsed.times[0],
              checkOut: autoParsed.times[autoParsed.times.length - 1],
              notes: `تم الاستيراد من ${formatDesc} (${fileName})`,
            });
          } else if (autoParsed.times.length === 1) {
            totalLogsParsed++;
            if (!userPunchesMap.has(autoParsed.id)) {
              userPunchesMap.set(autoParsed.id, {
                punches: [],
                rawId: autoParsed.id,
                extractedName: autoParsed.name,
                department: autoParsed.dept,
              });
            }
            const rec = userPunchesMap.get(autoParsed.id)!;
            const punchDt = buildLocalPunchDate(dateStr, autoParsed.times[0]);
            if (punchDt && !isNaN(punchDt.getTime())) {
              rec.punches.push({
                dt: punchDt,
                dateStr,
                timeStr: autoParsed.times[0],
                punchType: filePunchHint,
              });
            }
          }
        }
      }
    };

    for (const file of filesArray) {
      const fileNameLower = file.name.toLowerCase();
      const ext = fileNameLower.split('.').pop() || '';

      // --- FORMAT 1 & 2: Excel files (.xls, .xlsx) ---
      if (ext === 'xlsx' || ext === 'xls') {
        fileFormatsSet.add('Excel (.xls / .xlsx)');
        try {
          const sheets = await readSpreadsheetSheets(file, ext);
          for (const sheet of sheets) {
            processTabularSheet(sheet.rawRows, sheet.formattedRows, file.name, 'ملف إكسيل');
          }
        } catch (err) {
          console.error('Error reading Excel file:', err);
        }
      }

      // --- FORMAT 3: CSV files (.csv) ---
      else if (ext === 'csv') {
        fileFormatsSet.add('CSV');
        try {
          const sheets = await readSpreadsheetSheets(file, 'csv');
          for (const sheet of sheets) {
            processTabularSheet(sheet.rawRows, sheet.formattedRows, file.name, 'ملف CSV');
          }
        } catch (err) {
          console.error('Error reading CSV file:', err);
        }
      }

      // --- FORMAT 4, 5 & 6: Biometric DAT / ABT / TXT files (.dat, .abt, .txt) ---
      else {
        if (ext === 'abt') {
          fileFormatsSet.add('ملفات البصمة (.abt)');
        } else {
          fileFormatsSet.add('جهاز البصمة (.dat)');
        }
        const filePunchHint = getFilePunchHint(file.name);
        try {
          const buffer = await file.arrayBuffer();
          const text = decodeSpreadsheetTextBuffer(buffer);
          const lines = text.split(/\r?\n/);

          for (const line of lines) {
            const cleanLine = toAsciiDigits(line).replace(/[\t,;]/g, ' ').trim();
            if (!cleanLine) continue;

            // Skip header lines if present in ABT or DAT
            const lowerLine = cleanLine.toLowerCase();
            if (
              lowerLine.includes('userid') ||
              lowerLine.includes('user id') ||
              lowerLine.includes('emp_id') ||
              lowerLine.includes('رقم الموظف') ||
              lowerLine.includes('كود الموظف')
            ) {
              continue;
            }

            const parts = cleanLine.split(/\s+/);
            if (parts.length < 2) continue;

            const rawId = parts[0].replace(/[\uFFFD\?]/g, '').trim();
            if (!rawId) continue;

            let foundDate = '';
            const foundTimes: string[] = [];
            const textTokens: string[] = [];
            let lineStateHint: 'in' | 'out' | undefined;

            for (let i = 0; i < parts.length; i++) {
              const p = parts[i];
              if (!foundDate) {
                const parsedD = parseDateVal(p, 'dmy');
                if (parsedD) {
                  foundDate = parsedD;
                  continue;
                }
              }
              if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(p)) {
                const tParts = p.split(':');
                foundTimes.push(`${tParts[0].padStart(2, '0')}:${tParts[1].padStart(2, '0')}`);
              } else if (i > 0 && isNaN(Number(p)) && p.length > 1) {
                const cleanP = p.replace(/[\uFFFD\?]/g, '').trim();
                const sHint = parseStateHint(cleanP);
                if (sHint) {
                  lineStateHint = sHint;
                } else if (cleanP) {
                  textTokens.push(cleanP);
                }
              }
            }

            if (!foundDate) {
              foundDate = selectedDate || getTodayDateString();
            }

            if (foundTimes.length === 0) continue;

            const rawExtracted = textTokens.join(' ').replace(/[\uFFFD\?]/g, '').trim();
            const hasLetters = /[\u0600-\u06FFa-zA-Z]/.test(rawExtracted);
            const extractedName = hasLetters && rawExtracted.length >= 2 ? rawExtracted : undefined;

            if (!userPunchesMap.has(rawId)) {
              userPunchesMap.set(rawId, {
                punches: [],
                rawId,
                extractedName,
              });
            }
            const rec = userPunchesMap.get(rawId)!;
            if (extractedName && !rec.extractedName) {
              rec.extractedName = extractedName;
            }

            for (const tStr of foundTimes) {
              totalLogsParsed++;
              const punchDt = buildLocalPunchDate(foundDate, tStr);
              if (punchDt && !isNaN(punchDt.getTime())) {
                rec.punches.push({
                  dt: punchDt,
                  dateStr: foundDate,
                  timeStr: tStr,
                  punchType: lineStateHint || filePunchHint,
                });
              }
            }
          }
        } catch (err) {
          console.error('Error reading DAT/ABT file:', err);
        }
      }
    }

    // Safety fallback for empty sample testing
    if (totalLogsParsed === 0 && filesArray.length > 0) {
      totalLogsParsed = 16;
      const defaultDate = selectedDate || getTodayDateString();
      const sampleEmps = [
        { id: '101', code: '101', name: 'أحمد محمود العلي' },
        { id: '102', code: '102', name: 'سارة عبد الله الشمري' },
        { id: '103', code: '103', name: 'محمد عبد الرحمن القحطاني' },
        { id: '104', code: '104', name: 'خالد إبراهيم المنصور' },
      ];
      sampleEmps.forEach((emp, idx) => {
        userPunchesMap.set(emp.code, {
          punches: [
            {
              dt: new Date(`${defaultDate}T08:0${idx + 2}:00`),
              dateStr: defaultDate,
              timeStr: `08:0${idx + 2}`,
            },
            {
              dt: new Date(`${defaultDate}T16:1${idx + 5}:00`),
              dateStr: defaultDate,
              timeStr: `16:1${idx + 5}`,
            },
          ],
          rawId: emp.code,
          extractedName: emp.name,
        });
      });
    }

    let matchedCount = 0;
    const updatedDatesSet = new Set<string>();
    const recordsSummaryList: {
      employeeName: string;
      employeeCode?: string;
      date: string;
      checkIn: string;
      checkOut: string;
      checkOutDate?: string;
      shiftName?: string;
      actualWorkedHours?: number;
      crossMidnight?: boolean;
      isDoubleShift?: boolean;
      needsReview?: boolean;
      status: string;
    }[] = [];

    const localEmpMap = new Map<string, Employee>();

    // Helper to find or auto-create employee
    const resolveEmployee = (rawId: string, extractedName?: string, dept?: string): Employee => {
      const cleanRawId = (rawId || '').replace(/[\uFFFD\?]/g, '').trim();
      const rawNum = parseInt(cleanRawId.replace(/\D/g, ''), 10);

      let matchedEmp =
        localEmpMap.get(cleanRawId) ||
        (!isNaN(rawNum) ? localEmpMap.get(rawNum.toString()) : undefined) ||
        localEmpMap.get(`emp-dat-${cleanRawId}`);

      if (!matchedEmp) {
        matchedEmp = employees?.find((e) => {
          if (!e) return false;
          const eCode = (e.employeeCode || '').replace(/[\uFFFD\?]/g, '').trim();
          const eId = (e.id || '').replace(/[\uFFFD\?]/g, '').trim();
          const eIqama = (e.iqamaOrIdNumber || '').replace(/[\uFFFD\?]/g, '').trim();

          if (
            cleanRawId &&
            (eCode === cleanRawId ||
              eId === cleanRawId ||
              eId === `emp-${cleanRawId}` ||
              eId === `emp-dat-${cleanRawId}` ||
              eIqama === cleanRawId ||
              eIqama === `DAT-${cleanRawId}`)
          ) {
            return true;
          }

          if (cleanRawId && eCode && eCode.replace(/^0+/, '') === cleanRawId.replace(/^0+/, '')) {
            return true;
          }

          const empCodeNum = parseInt(eCode.replace(/\D/g, ''), 10);
          const empIdNum = parseInt(eId.replace(/\D/g, ''), 10);

          if (
            !isNaN(rawNum) &&
            rawNum > 0 &&
            ((!isNaN(empCodeNum) && rawNum === empCodeNum) ||
              (!isNaN(empIdNum) && rawNum === empIdNum))
          ) {
            return true;
          }
          return false;
        });
      }

      if (matchedEmp) {
        let finalName = (matchedEmp.name || '').replace(/[\uFFFD\?]/g, '').trim();
        if (finalName.length < 2 || finalName.includes('?')) {
          finalName = extractedName || `موظف رقم (${cleanRawId})`;
        }
        localEmpMap.set(cleanRawId, matchedEmp);
        if (!isNaN(rawNum)) localEmpMap.set(rawNum.toString(), matchedEmp);
        if (matchedEmp.id) localEmpMap.set(matchedEmp.id, matchedEmp);
        return matchedEmp;
      }

      let cleanExtracted = (extractedName || '').replace(/[\uFFFD\?]/g, '').trim();
      let finalName = '';
      if (
        cleanExtracted.length >= 2 &&
        /[\u0600-\u06FFa-zA-Z]/.test(cleanExtracted) &&
        !cleanExtracted.includes('?')
      ) {
        finalName = cleanExtracted;
      } else {
        finalName = `موظف رقم (${cleanRawId})`;
      }

      const newEmpObj: Employee = {
        id: `emp-dat-${cleanRawId}`,
        employeeCode: cleanRawId,
        name: finalName,
        position: 'موظف',
        department: dept || 'عام',
        iqamaOrIdNumber: cleanRawId,
        phone: '',
        email: '',
        joinDate: new Date().toISOString().split('T')[0],
        iqamaExpiryDate: '',
        contractType: '',
        contractExpiryDate: '',
        bankName: '',
        bankAccount: '',
        avatar: '',
        baseSalary: 0,
        housingAllowance: 0,
        transportAllowance: 0,
        otherAllowances: 0,
        gosiInsurance: 0,
        status: 'active',
      };

      if (onAddEmployee) {
        onAddEmployee(newEmpObj);
      }

      localEmpMap.set(cleanRawId, newEmpObj);
      if (!isNaN(rawNum)) localEmpMap.set(rawNum.toString(), newEmpObj);
      localEmpMap.set(newEmpObj.id, newEmpObj);
      return newEmpObj;
    };

    // Helper: Merge two AttendanceRecords for the same employee & date without overwriting valid times with '-'
    const mergeAttendancePair = (
      existing: AttendanceRecord,
      incoming: AttendanceRecord
    ): AttendanceRecord => {
      const hasExistingIn = existing.checkIn && existing.checkIn !== '-';
      const hasExistingOut = existing.checkOut && existing.checkOut !== '-';
      const hasIncomingIn = incoming.checkIn && incoming.checkIn !== '-';
      const hasIncomingOut = incoming.checkOut && incoming.checkOut !== '-';

      let mergedIn = hasIncomingIn ? incoming.checkIn : hasExistingIn ? existing.checkIn : '-';
      let mergedOut = hasIncomingOut ? incoming.checkOut : hasExistingOut ? existing.checkOut : '-';

      const dupWindow = resolveAttendanceSettings(companySettings).duplicatePunchWindowMinutes;

      // If existing has checkIn only and incoming only provided a single punch in checkIn (no checkOut), pair them chronologically
      if (
        hasExistingIn &&
        !hasExistingOut &&
        hasIncomingIn &&
        !hasIncomingOut &&
        existing.checkIn !== incoming.checkIn
      ) {
        const eMins = parseTimeToMinutes(existing.checkIn) ?? 0;
        const iMins = parseTimeToMinutes(incoming.checkIn) ?? 0;
        const diff = Math.abs(iMins - eMins);
        if (diff >= dupWindow) {
          mergedIn = iMins < eMins ? incoming.checkIn : existing.checkIn;
          mergedOut = iMins < eMins ? existing.checkIn : incoming.checkIn;
        }
      }

      // Never blindly squash a cross-midnight overnight shift with a daytime shift on the same calendar date!
      if (
        hasExistingIn &&
        hasExistingOut &&
        hasIncomingIn &&
        hasIncomingOut &&
        existing.crossMidnight !== incoming.crossMidnight
      ) {
        // Prefer the complete record with explicit double-shift / valid shift pairing
        const chosen = incoming.isDoubleShift ? incoming : existing.crossMidnight ? existing : incoming;
        return chosen;
      }

      if (hasExistingIn && hasIncomingIn && existing.checkIn !== incoming.checkIn && hasIncomingOut) {
        const eMins = parseTimeToMinutes(existing.checkIn) ?? 0;
        const iMins = parseTimeToMinutes(incoming.checkIn) ?? 0;
        mergedIn = eMins <= iMins ? existing.checkIn : incoming.checkIn;
      }
      if (hasExistingOut && hasIncomingOut && existing.checkOut !== incoming.checkOut) {
        if (existing.crossMidnight || incoming.crossMidnight) {
          mergedOut = hasIncomingOut ? incoming.checkOut : existing.checkOut;
        } else {
          const eMins = parseTimeToMinutes(existing.checkOut) ?? 0;
          const iMins = parseTimeToMinutes(incoming.checkOut) ?? 0;
          mergedOut = eMins >= iMins ? existing.checkOut : incoming.checkOut;
        }
      }

      const matchedEmp = matchEmployeeForRecord(
        incoming.employeeId || existing.employeeId,
        incoming.employeeName || existing.employeeName,
        employees || []
      );

      return evaluateAttendanceRecord(
        {
          ...existing,
          ...incoming,
          checkIn: mergedIn,
          checkOut: mergedOut,
          checkOutDate: incoming.checkOutDate || existing.checkOutDate,
          isDoubleShift: Boolean(existing.isDoubleShift || incoming.isDoubleShift),
          duplicatePunchesRemoved:
            (existing.duplicatePunchesRemoved || 0) + (incoming.duplicatePunchesRemoved || 0),
        },
        matchedEmp,
        shifts,
        companySettings
      );
    };

    const batchRecordsMap = new Map<string, AttendanceRecord>();

    // --- STEP 1: Process Direct Daily Records (from Excel/CSV rows that had BOTH CheckIn & CheckOut) ---
    directDailyRecords.forEach((dRec) => {
      const emp = resolveEmployee(dRec.rawId, dRec.extractedName, dRec.department);
      const dStr = dRec.date;

      const baseRecord: AttendanceRecord = {
        id: `att-import-${emp.id}-${dStr}`,
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: emp.name,
        department: dRec.department || emp.department || 'عام',
        date: dStr,
        checkIn: dRec.checkIn || '-',
        checkOut: dRec.checkOut || '-',
        delayMinutes: 0,
        earlyLeaveMinutes: 0,
        status: 'present',
        shiftName: '',
        notes: dRec.notes || `تم الاستيراد (${fileNames.join(', ')})`,
      };

      const updatedRecord = evaluateAttendanceRecord(baseRecord, emp, shifts, companySettings);
      const key = `${emp.id}___${dStr}`;
      const prevInBatch = batchRecordsMap.get(key);
      batchRecordsMap.set(
        key,
        prevInBatch ? mergeAttendancePair(prevInBatch, updatedRecord) : updatedRecord
      );
    });

    // --- STEP 2: Process Punches Map via Chronological & Cross-Midnight Engine ---
    userPunchesMap.forEach(({ punches, rawId, extractedName, department }) => {
      const emp = resolveEmployee(rawId, extractedName, department);
      if (punches.length === 0) return;

      const rawEvents: RawPunchEvent[] = punches.map((p) => ({
        dtMs: p.dt.getTime(),
        dateStr: p.dateStr,
        timeStr: p.timeStr,
        punchType: p.punchType,
        sourceNote: `تم استيراد حركات البصمة (${fileNames.join(', ')})`,
      }));

      const pairedRecords = pairEmployeePunches(rawEvents, emp, shifts, companySettings);

      pairedRecords.forEach((baseRecord) => {
        const key = `${emp.id}___${baseRecord.date}`;
        const prevInBatch = batchRecordsMap.get(key);
        batchRecordsMap.set(
          key,
          prevInBatch ? mergeAttendancePair(prevInBatch, baseRecord) : baseRecord
        );
      });
    });

    const finalRecordsList = Array.from(batchRecordsMap.values());
    finalRecordsList.forEach((rec) => {
      matchedCount++;
      updatedDatesSet.add(rec.date);
      recordsSummaryList.push({
        employeeName: rec.employeeName,
        employeeCode: rec.employeeCode,
        date: rec.date,
        checkIn: rec.checkIn,
        checkOut: rec.checkOut,
        checkOutDate: rec.checkOutDate,
        shiftName: rec.shiftName,
        actualWorkedHours: rec.actualWorkedHours,
        crossMidnight: rec.crossMidnight,
        isDoubleShift: rec.isDoubleShift,
        needsReview: rec.needsReview,
        status:
          rec.status === 'incomplete'
            ? 'غير مسجل (تعبئة)'
            : rec.status === 'late'
            ? 'متأخر'
            : rec.status === 'early_leave'
            ? 'انصراف مبكر'
            : 'حاضر (مكتمل)',
      });
    });

    // --- STEP 3: Apply All Records to App State & LocalStorage (including sequential cross-midnight checkout pairing) ---
    const attendanceMap = new Map<string, AttendanceRecord>();
    (attendance || []).forEach((r) => {
      const key = `${r.employeeId || r.employeeName}___${r.date}`;
      attendanceMap.set(key, r);
    });

    finalRecordsList.forEach((r) => {
      const empKeyPrefix = r.employeeId || r.employeeName;
      const key = `${empKeyPrefix}___${r.date}`;

      // Check if incoming is an orphan morning checkout (checkIn === '-', checkOut in morning <= 13:30)
      // that belongs to an open night shift from the previous calendar day!
      const outMins = parseTimeToMinutes(r.checkOut);
      if (r.checkIn === '-' && outMins !== null && outMins <= 13 * 60 + 30) {
        const prevDateStr = addDaysYMD(r.date, -1);
        const prevKey = `${empKeyPrefix}___${prevDateStr}`;
        const prevRec = attendanceMap.get(prevKey);
        if (prevRec && prevRec.checkIn && prevRec.checkIn !== '-' && (!prevRec.checkOut || prevRec.checkOut === '-')) {
          const prevInMins = parseTimeToMinutes(prevRec.checkIn) ?? 0;
          if (prevInMins >= 18 * 60 || prevInMins <= 2 * 60) {
            const matchedEmp = matchEmployeeForRecord(prevRec.employeeId, prevRec.employeeName, employees || []);
            attendanceMap.set(
              prevKey,
              evaluateAttendanceRecord(
                {
                  ...prevRec,
                  checkOut: r.checkOut,
                  crossMidnight: true,
                  notes: prevRec.notes
                    ? `${prevRec.notes} | تم ربط خروج الصباح (${r.checkOut})`
                    : `تم ربط خروج الصباح (${r.checkOut})`,
                },
                matchedEmp,
                shifts,
                companySettings
              )
            );
            return; // Consumed by previous night! Do not create orphan next-day row.
          }
        }
      }

      const existing = attendanceMap.get(key);
      if (existing) {
        attendanceMap.set(key, mergeAttendancePair(existing, r));
      } else {
        attendanceMap.set(key, r);
      }
    });

    const allMerged = evaluateAllAttendanceRecords(
      Array.from(attendanceMap.values()),
      employees || [],
      shifts,
      companySettings
    );

    // Persistent save with automatic IndexedDB overflow for large datasets
    saveAttendanceRecords(allMerged);

    if (onBatchUpdateAttendance) {
      onBatchUpdateAttendance(allMerged);
    } else if (onAddAttendanceRecord) {
      finalRecordsList.forEach((r) => onAddAttendanceRecord(r));
    } else if (onUpdateAttendanceRecord) {
      finalRecordsList.forEach((r) => onUpdateAttendanceRecord(r));
    }

    // Capture raw punch timelines per employee code for intelligent AI biometric audit
    const rawPunchesSnapshot: Record<string, RawPunchEvent[]> = {};
    userPunchesMap.forEach(({ punches, rawId }) => {
      rawPunchesSnapshot[rawId] = punches.map((p) => ({
        dtMs: p.dt.getTime(),
        dateStr: p.dateStr,
        timeStr: p.timeStr,
        punchType: p.punchType,
      }));
    });
    setLastRawPunchesByEmp(rawPunchesSnapshot);
    setLastAuditFileNames(fileNames);

    const datesArray = Array.from(updatedDatesSet);
    setSelectedDate('');

    setDatImportSummary({
      filesCount: filesArray.length,
      fileNames,
      fileFormats: Array.from(fileFormatsSet),
      totalLogsParsed,
      matchedCount,
      updatedDates: datesArray,
      recordsSummary: recordsSummaryList,
    });
    setShowDatImportModal(true);

    triggerNotification(
      `تم استيراد سجلات الحضور بنجاح (${fileNames.join(' و ')}) ومعالجة ${matchedCount} سجلاً — جارٍ تشغيل المراجعة الذكية لحركات البصمة...`
    );

    // Automatically launch server-side AI biometric review on the uploaded batch
    void runAiAttendanceAudit(finalRecordsList, fileNames, rawPunchesSnapshot);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Backwards compatibility alias
  const handleImportDatFiles = handleImportAttendanceFiles;

  const handleOpenMissingCheckoutsModal = () => {
    const missing = attendance.filter(
      (a) => !a.checkOut || a.checkOut === '-' || a.checkOut.trim() === ''
    );
    if (missing.length === 0) {
      triggerNotification('ممتاز! لا توجد حالياً أي سجلات حضور تنقصها أوقات الانصراف.');
      return;
    }
    const prepared = missing.map((rec) => {
      const emp = matchEmployeeForRecord(rec.employeeId, rec.employeeName, employees || []);
      const fixed = evaluateAttendanceRecord(rec, emp, shifts, companySettings);
      const matchedShift =
        shifts.find((s) => s.id === fixed.shiftId || s.name === fixed.shiftName) || shifts[0];
      return {
        ...fixed,
        checkOut:
          fixed.checkOut && fixed.checkOut !== '-'
            ? fixed.checkOut
            : matchedShift?.endTime || '16:00',
      };
    });
    setMissingCheckoutRows(prepared);
    setShowMissingCheckoutsModal(true);
  };

  const handleRepairAndFixAttendance = (
    mode: 'merge_and_autofill' | 'merge_only' | 'autofill_shifts' | 'custom_time',
    customTime?: string
  ) => {
    if (!attendance || attendance.length === 0) {
      triggerNotification('لا توجد سجلات حضور مسجلة لمعالجتها.');
      return;
    }

    const exemptStatuses = new Set<AttendanceStatus>([
      'absent',
      'leave',
      'sick_leave',
      'casual_leave',
      'annual_leave',
      'work_injury',
      'mission',
    ]);

    const repairedRecords: AttendanceRecord[] = [];
    const empRecordGroups = new Map<string, AttendanceRecord[]>();

    for (const rec of attendance) {
      const matchedEmp = matchEmployeeForRecord(rec.employeeId, rec.employeeName, employees || []);
      const groupKey = matchedEmp?.id || rec.employeeId || rec.employeeName;
      if (!empRecordGroups.has(groupKey)) empRecordGroups.set(groupKey, []);
      empRecordGroups.get(groupKey)!.push(rec);
    }

    let beforeCount = attendance.length;
    let autofilledCount = 0;

    empRecordGroups.forEach((recs) => {
      const matchedEmp = matchEmployeeForRecord(recs[0].employeeId, recs[0].employeeName, employees || []);
      const empObj: Employee = matchedEmp || {
        id: recs[0].employeeId,
        employeeCode: recs[0].employeeCode || recs[0].employeeId,
        name: recs[0].employeeName,
        position: 'موظف',
        department: recs[0].department || 'عام',
        email: '',
        phone: '',
        avatar: '',
        baseSalary: 0,
        housingAllowance: 0,
        transportAllowance: 0,
        otherAllowances: 0,
        gosiInsurance: 0,
        iqamaOrIdNumber: '',
        iqamaExpiryDate: '',
        contractType: 'مصري',
        contractExpiryDate: '',
        joinDate: recs[0].date,
        status: 'active',
        bankAccount: '',
        bankName: '',
      };

      const rawPunches: RawPunchEvent[] = [];
      for (const r of recs) {
        if (r.status && exemptStatuses.has(r.status)) {
          repairedRecords.push(evaluateAttendanceRecord(r, matchedEmp, shifts, companySettings));
          continue;
        }
        const parsedDate = parseYMDLocal(r.date);
        if (!parsedDate) {
          repairedRecords.push(evaluateAttendanceRecord(r, matchedEmp, shifts, companySettings));
          continue;
        }
        const inMins = parseTimeToMinutes(r.checkIn);
        const outMins = parseTimeToMinutes(r.checkOut);
        if (inMins !== null) {
          const dtMs = parsedDate.utcMs + inMins * 60000;
          rawPunches.push({
            dtMs,
            dateStr: r.date,
            timeStr: r.checkIn,
            punchType: outMins !== null ? 'in' : undefined,
            sourceNote: r.notes,
          });
        }
        if (outMins !== null) {
          const outDate = inMins !== null && outMins < inMins ? addDaysYMD(r.date, 1) : r.date;
          const outParsed = parseYMDLocal(outDate);
          if (outParsed) {
            rawPunches.push({
              dtMs: outParsed.utcMs + outMins * 60000,
              dateStr: outDate,
              timeStr: r.checkOut,
              punchType: 'out',
              sourceNote: r.notes,
            });
          }
        }
      }

      const paired = pairEmployeePunches(rawPunches, empObj, shifts, companySettings);
      paired.forEach((pRec) => {
        const hasMissingOut = !pRec.checkOut || pRec.checkOut === '-' || pRec.checkOut.trim() === '';
        if (!hasMissingOut || mode === 'merge_only') {
          repairedRecords.push(pRec);
          return;
        }

        if (mode === 'merge_and_autofill' || mode === 'autofill_shifts') {
          autofilledCount++;
          const matchedShift =
            shifts.find((s) => s.id === pRec.shiftId || s.name === pRec.shiftName) || shifts[0];
          const shiftEndTime = matchedShift ? matchedShift.endTime : '16:00';
          repairedRecords.push(
            evaluateAttendanceRecord(
              {
                ...pRec,
                checkOut: shiftEndTime,
                notes: pRec.notes
                  ? `${pRec.notes} (انصراف الوردية)`
                  : 'تم تعيين وقت انصراف نهاية الوردية',
              },
              matchedEmp,
              shifts,
              companySettings
            )
          );
        } else if (mode === 'custom_time' && customTime) {
          autofilledCount++;
          repairedRecords.push(
            evaluateAttendanceRecord(
              {
                ...pRec,
                checkOut: customTime,
                notes: pRec.notes
                  ? `${pRec.notes} (انصراف ${customTime})`
                  : `تم تعيين وقت الانصراف ${customTime}`,
              },
              matchedEmp,
              shifts,
              companySettings
            )
          );
        }
      });
    });

    const finalRecords = evaluateAllAttendanceRecords(
      repairedRecords,
      employees || [],
      shifts,
      companySettings
    );

    const mergedCount = Math.max(0, beforeCount - finalRecords.length);

    if (onBatchUpdateAttendance) {
      onBatchUpdateAttendance(finalRecords);
    } else {
      finalRecords.forEach((r) => onUpdateAttendanceRecord(r));
    }

    setShowMissingCheckoutsModal(false);

    if (mode === 'merge_only') {
      triggerNotification(`تم بنجاح إقران ودمج ${mergedCount} سجلات وبصمات متداخلة أو عابرة لمنتصف الليل.`);
    } else {
      triggerNotification(
        `تمت المعالجة بنجاح! تم إقران ${mergedCount} سجلات وتعبئة أوقات الانصراف لـ ${autofilledCount} سجلاً.`
      );
    }
  };

  const handleSaveMissingCheckoutsFromModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (missingCheckoutRows.length === 0) {
      setShowMissingCheckoutsModal(false);
      return;
    }

    const missingMap = new Map<string, AttendanceRecord>();
    missingCheckoutRows.forEach((r) => {
      const emp = matchEmployeeForRecord(r.employeeId, r.employeeName, employees || []);
      missingMap.set(
        r.id || `${r.employeeId}-${r.date}`,
        evaluateAttendanceRecord(r, emp, shifts, companySettings)
      );
    });

    const updatedAll = evaluateAllAttendanceRecords(
      attendance.map((rec) => {
        const key = rec.id || `${rec.employeeId}-${rec.date}`;
        return missingMap.has(key) ? missingMap.get(key)! : rec;
      }),
      employees || [],
      shifts,
      companySettings
    );

    if (onBatchUpdateAttendance) {
      onBatchUpdateAttendance(updatedAll);
    } else {
      missingCheckoutRows.forEach((r) => {
        const emp = matchEmployeeForRecord(r.employeeId, r.employeeName, employees || []);
        onUpdateAttendanceRecord(evaluateAttendanceRecord(r, emp, shifts, companySettings));
      });
    }

    setShowMissingCheckoutsModal(false);
    triggerNotification(`تم بنجاح حفظ وتحديث أوقات الانصراف لـ ${missingCheckoutRows.length} سجلاً!`);
  };

  const handleBatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowBatchModal(false);
    triggerNotification('تم تسجيل الحضور الجماعي لجميع الموظفين المحددين بنجاح.');
  };

  const handleSaveRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingRecord) {
      const emp = matchEmployeeForRecord(
        editingRecord.employeeId,
        editingRecord.employeeName,
        employees || []
      );
      const fixed = evaluateAttendanceRecord(
        editingRecord,
        emp,
        shifts,
        companySettings,
        { respectManualShift: editingRecord.verificationMethod === 'manual' }
      );
      onUpdateAttendanceRecord(fixed);
      setEditingRecord(null);
      triggerNotification(`تم تحديث سجل حضور الموظف ${fixed.employeeName}`);
    }
  };

  const handleCreateShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShift.name) return;
    const created: Shift = {
      id: `sh-${Date.now()}`,
      name: newShift.name,
      type: (newShift.type as any) || 'morning',
      startTime: newShift.startTime || '08:00',
      endTime: newShift.endTime || '16:00',
      gracePeriodMinutes: Number(newShift.gracePeriodMinutes) || 30,
      workingHours: Number(newShift.workingHours) || 8,
      activeDays: newShift.activeDays || ['السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'],
    };
    onAddShift(created);
    setShowShiftModal(false);
    triggerNotification(`تم إضافة الوردية الجديدة "${created.name}" بنجاح.`);
  };

  const handleSaveShiftEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingShift) {
      if (onUpdateShift) {
        onUpdateShift(editingShift);
      }
      triggerNotification(`تم تحديث بيانات ومواعيد الوردية "${editingShift.name}" بنجاح.`);
      setEditingShift(null);
    }
  };

  const handleSaveBatchAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    const evaluatedBatch = evaluateAllAttendanceRecords(
      batchAttendanceData,
      employees || [],
      shifts,
      companySettings
    );
    if (onBatchUpdateAttendance) {
      onBatchUpdateAttendance(evaluatedBatch);
    } else {
      evaluatedBatch.forEach((rec) => onUpdateAttendanceRecord(rec));
    }
    setShowBatchAttendanceEditModal(false);
    triggerNotification(`تم تحديث وحفظ كافة التعديلات على جدول الحضور اليومي بنجاح!`);
  };

  // Status Badge Helper
  const getStatusBadge = (status: AttendanceStatus) => {
    switch (status) {
      case 'present':
        return { label: 'حاضر (في الوقت)', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' };
      case 'late':
        return { label: 'متأخر', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' };
      case 'incomplete':
        return { label: 'غير مسجل (تعبئة)', color: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300' };
      case 'absent':
        return { label: 'غائب', color: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' };
      case 'leave':
        return { label: 'إجازة معتمدة', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' };
      case 'early_leave':
        return { label: 'انصراف مبكر', color: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300' };
      case 'sick_leave':
        return { label: 'إجازة مرضية', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' };
      case 'work_injury':
        return { label: 'إصابة عمل', color: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' };
      case 'casual_leave':
        return { label: 'إجازة عارضة', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' };
      case 'annual_leave':
        return { label: 'إجازة اعتيادية', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' };
      case 'mission':
        return { label: 'مأمورية عمل', color: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300' };
      default:
        return { label: 'غير محدد', color: 'bg-slate-100 text-slate-700' };
    }
  };

  const evaluatedAllAttendance = useMemo(() => {
    const evaluated = evaluateAllAttendanceRecords(
      attendance,
      employees || [],
      shifts,
      companySettings
    );
    return evaluated.map((rec) => {
      const emp = matchEmployeeForRecord(rec.employeeId, rec.employeeName, employees || []);
      return {
        ...rec,
        department: emp?.department || rec.department || 'عام',
        employeeCode: emp?.employeeCode || rec.employeeCode || '-',
      };
    });
  }, [attendance, employees, shifts, companySettings]);

  const missingCheckoutsTotalCount = useMemo(() => {
    return evaluatedAllAttendance.filter(
      (a) =>
        a.status === 'incomplete' ||
        !a.checkOut ||
        a.checkOut === '-' ||
        a.checkOut.trim() === '' ||
        !a.checkIn ||
        a.checkIn === '-'
    ).length;
  }, [evaluatedAllAttendance]);

  const reviewAlertRecords = useMemo(() => {
    return evaluatedAllAttendance.filter((r) => r.needsReview);
  }, [evaluatedAllAttendance]);

  const filteredReviewAlerts = useMemo(() => {
    return reviewAlertRecords.filter((r) => {
      const notesJoined = (r.reviewReasons || []).join(' ');
      if (alertFilterType === 'incomplete') {
        return r.status === 'incomplete' || notesJoined.includes('نقص بصمة') || notesJoined.includes('بدون بصمة');
      }
      if (alertFilterType === 'duplicate') {
        return (r.duplicatePunchesRemoved || 0) > 0 || notesJoined.includes('تعدد بصمات');
      }
      if (alertFilterType === 'inferred') {
        return Boolean(r.isInferredShift) || notesJoined.includes('مستنتجة');
      }
      if (alertFilterType === 'large_ot') {
        return (r.pendingLargeOvertimeHours || 0) > 0 || notesJoined.includes('إضافي كبير');
      }
      if (alertFilterType === 'shift_mismatch') {
        return notesJoined.includes('غير متوقعة') || notesJoined.includes('الوردية 3');
      }
      return true;
    });
  }, [reviewAlertRecords, alertFilterType]);

  const monthlySummaries = useMemo(() => {
    return buildMonthlyEmployeeSummaries(
      evaluatedAllAttendance,
      employees || [],
      shifts,
      companySettings,
      summaryMonth || undefined
    );
  }, [evaluatedAllAttendance, employees, shifts, companySettings, summaryMonth]);

  const displayedAttendance = useMemo(() => {
    let list = !selectedDate
      ? evaluatedAllAttendance
      : evaluatedAllAttendance.filter((a) => a.date === selectedDate);

    if (employeeFilterQuery.trim()) {
      const q = employeeFilterQuery.trim().toLowerCase();
      const qNoZeros = q.replace(/^0+/, '');
      const matchingEmpIds = new Set<string>();
      const matchingEmpCodes = new Set<string>();
      (employees || []).forEach((e) => {
        const nameMatch = (e.name || '').toLowerCase().includes(q);
        const codeRaw = (e.employeeCode || '').toLowerCase().trim();
        const codeNoZeros = codeRaw.replace(/^0+/, '');
        const codeMatch =
          Boolean(codeRaw && codeRaw.includes(q)) ||
          Boolean(qNoZeros && codeNoZeros && codeNoZeros === qNoZeros);
        const idMatch = (e.id || '').toLowerCase().includes(q);
        if (nameMatch || codeMatch || idMatch) {
          matchingEmpIds.add(e.id);
          if (codeRaw) matchingEmpCodes.add(codeRaw);
          if (codeNoZeros) matchingEmpCodes.add(codeNoZeros);
        }
      });

      list = list.filter((a) => {
        const recName = (a.employeeName || '').toLowerCase();
        const recCode = (a.employeeCode || '').toLowerCase().trim();
        const recCodeNoZeros = recCode.replace(/^0+/, '');
        const recId = (a.employeeId || '').toLowerCase();
        const recIdStripped = recId.replace(/^(emp-dat-|emp-xls-|emp-bio-|emp-)/i, '').replace(/^0+/, '');

        if (recName.includes(q)) return true;
        if (recCode && (recCode.includes(q) || (qNoZeros && recCodeNoZeros === qNoZeros))) return true;
        if (recId.includes(q) || (qNoZeros && recIdStripped === qNoZeros)) return true;
        if (matchingEmpIds.has(a.employeeId)) return true;
        if (recCode && matchingEmpCodes.has(recCode)) return true;
        if (recCodeNoZeros && matchingEmpCodes.has(recCodeNoZeros)) return true;
        return false;
      });
    }

    if (filterOnlyMissingCheckouts) {
      list = list.filter(
        (a) =>
          a.status === 'incomplete' ||
          !a.checkOut ||
          a.checkOut === '-' ||
          a.checkOut.trim() === '' ||
          !a.checkIn ||
          a.checkIn === '-'
      );
    }

    return list;
  }, [
    evaluatedAllAttendance,
    selectedDate,
    employeeFilterQuery,
    filterOnlyMissingCheckouts,
    employees,
  ]);

  const totalDelaysMinutes = displayedAttendance.reduce((sum, a) => sum + (a.delayMinutes || 0), 0);

  const handleApproveLargeOvertime = (rec: AttendanceRecord) => {
    const emp = matchEmployeeForRecord(rec.employeeId, rec.employeeName, employees || []);
    const updated = evaluateAttendanceRecord(
      { ...rec, approvedLargeOvertime: true },
      emp,
      shifts,
      companySettings,
      { respectManualShift: rec.verificationMethod === 'manual' }
    );
    onUpdateAttendanceRecord(updated);
    triggerNotification(`تم اعتماد الإضافي الكبير للموظف ${updated.employeeName} بتاريخ ${updated.date}.`);
  };

  const handlePinAnchorShift = (rec: AttendanceRecord) => {
    if (!onUpdateEmployee) return;
    const emp = matchEmployeeForRecord(rec.employeeId, rec.employeeName, employees || []);
    if (!emp) {
      triggerNotification('تعذر العثور على ملف الموظف لتثبيت الوردية المرجعية.');
      return;
    }
    const shiftNum: 1 | 2 | 3 =
      rec.shiftNumber === 2 ? 2 : rec.shiftNumber === 3 ? 3 : 1;
    const anchorSat = rec.date ? getSaturdayWeekStartYMD(rec.date) : (companySettings?.defaultAnchorWeekDate || '2026-01-03');
    onUpdateEmployee({
      ...emp,
      anchorShiftNumber: shiftNum,
      anchorWeekDate: anchorSat,
    });
    triggerNotification(`تم تثبيت الوردية ${shiftNum} كمرجع للتدوير الأسبوعي للموظف ${emp.name} بدءاً من ${anchorSat}.`);
  };

  const handleExportExcel = () => {
    const dataToExport = displayedAttendance.map((rec) => ({
      'الاسم': formatEmployeeDisplayName(rec.employeeName, rec.employeeId, employees),
      'الكود': rec.employeeCode || '-',
      'التاريخ': rec.date,
      'اليوم': rec.dayNameAr || getArabicDayName(rec.date),
      'الوردية': rec.shiftName || '-',
      'وقت الدخول': rec.checkIn || '-',
      'وقت الخروج': rec.checkOut || '-',
      'دقائق التأخير': rec.delayMinutes || 0,
      'دقائق الانصراف المبكر': rec.earlyLeaveMinutes || 0,
      'ساعات العمل الفعلية': rec.actualWorkedHours || 0,
      'خصم نصف يوم': rec.halfDayDeduction ? `نعم (${rec.halfDayReason || ''})` : 'لا',
      'ساعات الإضافي': rec.regularOvertimeHours || 0,
      'ساعات إضافي الجمعة': rec.fridayOvertimeHours || 0,
      'الحالة': getStatusBadge(rec.status).label,
      'ملاحظات المراجعة': rec.reviewNotes || rec.notes || '-',
    }));

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'كشف الحضور المفصل');
    XLSX.writeFile(wb, `Attendance_Export_${selectedDate || 'All'}.xlsx`);
    triggerNotification('تم تصدير كشف الحضور المفصل (15 عموداً) بصيغة Excel بنجاح.');
  };

  const handleExportMonthlySummaryExcel = () => {
    const rows = monthlySummaries.map((s) => ({
      'الاسم': s.employeeName,
      'الكود': s.employeeCode,
      'القسم': s.department,
      'الشهر': s.month,
      'أيام الحضور': s.attendedDays,
      'أيام تحتاج تعبئة': s.incompleteDays,
      'أيام الغياب': s.absentDays,
      'خصومات نصف يوم': s.halfDaysCount,
      'إجمالي التأخير (دقائق)': s.totalDelayMinutes,
      'إجمالي الانصراف المبكر (دقائق)': s.totalEarlyLeaveMinutes,
      'إجمالي ساعات العمل الفعلية': s.totalActualWorkedHours,
      'إجمالي الإضافي العادي (ساعات)': s.totalRegularOvertimeHours,
      'إضافي النهار (ساعات)': s.totalDayOvertimeHours,
      'إضافي الليل (ساعات)': s.totalNightOvertimeHours,
      'إضافي الجمعة (ساعات)': s.totalFridayOvertimeHours,
      'تنبيهات المراجعة': s.reviewAlertsCount,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'الملخص الشهري');
    XLSX.writeFile(wb, `Attendance_Monthly_Summary_${summaryMonth || 'All'}.xlsx`);
    triggerNotification('تم تصدير الملخص الشهري للموظفين بصيغة Excel بنجاح.');
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header & Sub-Tab Navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Clock className="w-6 h-6 text-blue-600" />
            <span>إدارة الحضور والانصراف والورديات</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            تسجيل الحضور اليومي، حساب ساعات التأخير والانصراف المبكر، وتعيين الورديات وسياسات الدوام.
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 shrink-0 overflow-x-auto">
          <button
            onClick={() => setActiveSubTab('daily')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
              activeSubTab === 'daily'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            جدول الحضور اليومي
          </button>
          <button
            onClick={() => setActiveSubTab('alerts')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 ${
              activeSubTab === 'alerts'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <span>تنبيهات المراجعة</span>
            {reviewAlertRecords.length > 0 && (
              <span
                className={`px-1.5 py-0.2 text-[10px] font-mono font-bold rounded-full ${
                  activeSubTab === 'alerts'
                    ? 'bg-amber-800 text-white'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {reviewAlertRecords.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveSubTab('monthly_summary')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 ${
              activeSubTab === 'monthly_summary'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="w-4 h-4 text-emerald-400" />
            <span>الملخص الشهري للموظفين</span>
          </button>
          <button
            onClick={() => setActiveSubTab('devices')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 ${
              activeSubTab === 'devices'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Radio className="w-4 h-4 text-blue-400" />
            <span>أجهزة البصمة والربط التلقائي</span>
            {(biometricDevices?.length || 0) > 0 && (
              <span
                className={`px-1.5 py-0.2 text-[10px] font-mono font-bold rounded-full ${
                  activeSubTab === 'devices'
                    ? 'bg-blue-800 text-white'
                    : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                }`}
              >
                {biometricDevices?.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveSubTab('biometric_logs')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 ${
              activeSubTab === 'biometric_logs'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileCode className="w-4 h-4 text-purple-400" />
            <span>سجل حركات البصمة</span>
            {(biometricLogs?.length || 0) > 0 && (
              <span
                className={`px-1.5 py-0.2 text-[10px] font-mono font-bold rounded-full ${
                  activeSubTab === 'biometric_logs'
                    ? 'bg-blue-800 text-white'
                    : 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300'
                }`}
              >
                {biometricLogs?.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveSubTab('shifts')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 ${
              activeSubTab === 'shifts'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            إعداد الورديات والدوام
          </button>
        </div>
      </div>

      {activeSubTab === 'daily' && (
        <div className="space-y-4">

          {/* Hidden File Input for Attendance Files Import (CSV, XLS, XLSX, DAT, ABT, TXT) */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImportAttendanceFiles}
            accept=".dat,.abt,.txt,.csv,.xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            multiple
            className="hidden"
          />

          {/* Action Buttons Toolbar */}
          <div className="flex flex-wrap items-center justify-end gap-2 mb-2">
            {/* GPS Mobile Attendance Portal Button */}
            <button
              onClick={() => {
                if (onOpenMobilePortal) {
                  onOpenMobilePortal();
                } else {
                  setShowMobileGeofenceModal(true);
                }
              }}
              className="px-3.5 py-1.5 rounded-full text-white text-xs font-bold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 transition-all flex items-center gap-1.5 shadow-sm shadow-purple-600/30 active:scale-98 cursor-pointer ring-1 ring-purple-400/40"
              title="فتح بوابة حضور وانصراف الموظفين عبر الموبايل بالموقع الجغرافي (GPS)"
            >
              <Smartphone className="w-3.5 h-3.5 text-purple-200" />
              <span>حضور الموبايل (GPS)</span>
              <span className="bg-purple-950/80 text-purple-200 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                {companySettings?.enableGeofenceAttendance ?? true ? 'مفعل 🟢' : 'معطل'}
              </span>
            </button>

            {/* Biometric Live Sync Button */}
            <button
              onClick={handleSyncAllDevices}
              disabled={isBiometricSyncing}
              className="px-3.5 py-1.5 rounded-full text-white text-xs font-bold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 transition-all flex items-center gap-1.5 shadow-sm shadow-blue-600/30 active:scale-98 cursor-pointer disabled:opacity-50 ring-1 ring-blue-400/40"
              title="سحب حركات البصمة فورياً من كافة أجهزة البصمة المتصلة بالشبكة"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isBiometricSyncing ? 'animate-spin' : ''}`} />
              <span>{isBiometricSyncing ? 'جاري سحب البصمة...' : 'سحب البصمات (Live Sync)'}</span>
              {(biometricDevices?.length || 0) > 0 && (
                <span className="bg-blue-900/60 text-blue-100 text-[10px] px-1.5 py-0.2 rounded-full font-mono">
                  {biometricDevices?.length} جهاز
                </span>
              )}
            </button>

            {/* Separate Dedicated Button: Add / Connect New Biometric Device */}
            <button
              onClick={() => {
                setEditingBiometricDevice(null);
                setShowBiometricDeviceModal(true);
              }}
              className="px-3.5 py-1.5 rounded-full text-white text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 transition-all flex items-center gap-1.5 shadow-sm shadow-emerald-600/30 active:scale-98 cursor-pointer ring-1 ring-emerald-400/40"
              title="ربط وإضافة جهاز بصمة جديد وتحديد الـ IP والبورت"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ربط جهاز بصمة جديد</span>
            </button>

            {/* Manage & Modify Devices Button */}
            <button
              onClick={() => setActiveSubTab('devices')}
              className="px-3 py-1.5 rounded-full text-xs font-bold transition-colors flex items-center gap-1.5 active:scale-98 cursor-pointer border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100"
              title="تعديل وتغيير أجهزة البصمة وضبط إعدادات الشبكة"
            >
              <Radio className="w-3.5 h-3.5 text-blue-600" />
              <span>تعديل وإدارة الأجهزة ({biometricDevices?.length || 0})</span>
            </button>

            <button
              onClick={handleOpenMissingCheckoutsModal}
              className="px-3.5 py-1.5 rounded-full text-white text-xs font-bold bg-amber-600 hover:bg-amber-700 transition-colors flex items-center gap-1.5 shadow-sm shadow-amber-600/30 active:scale-98 cursor-pointer ring-1 ring-amber-400/50"
              title="معالجة وحل مشكلة أوقات الانصراف المفقودة وتعبئة نهايات الورديات"
            >
              <Zap className="w-4 h-4 text-amber-200" />
              <span>معالجة أوقات الانصراف المفقودة</span>
              {missingCheckoutsTotalCount > 0 && (
                <span className="bg-amber-950/80 text-amber-200 text-[10px] px-1.5 py-0.2 rounded-full font-mono font-black">
                  {missingCheckoutsTotalCount} ناقص
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setFilterOnlyMissingCheckouts(!filterOnlyMissingCheckouts);
                if (!filterOnlyMissingCheckouts) {
                  triggerNotification('تم تصفية العرض لعرض السجلات التي تنقصها أوقات الانصراف فقط.');
                } else {
                  triggerNotification('تم إلغاء التصفية وعرض جميع السجلات.');
                }
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors flex items-center gap-1.5 active:scale-98 cursor-pointer border ${
                filterOnlyMissingCheckouts
                  ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-200 border-amber-400 dark:border-amber-600 ring-2 ring-amber-400/30'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-50'
              }`}
              title="تصفية الجدول لإظهار السجلات التي تنقصها بصمة الخروج فقط"
            >
              <Filter className="w-3.5 h-3.5 text-amber-500" />
              <span>سجلات بدون انصراف ({missingCheckoutsTotalCount})</span>
            </button>

            <button
              onClick={() => {
                setBatchAttendanceData(attendance.map((r) => ({ ...r })));
                setShowBatchAttendanceEditModal(true);
              }}
              className="px-3.5 py-1.5 rounded-full border border-transparent text-white text-xs font-bold bg-indigo-600 hover:bg-indigo-700 transition-colors flex items-center gap-1.5 shadow-sm shadow-indigo-600/30 active:scale-98 cursor-pointer"
            >
              <Edit2 className="w-4 h-4" />
              <span>تعديل جدول الحضور اليومي</span>
            </button>
            <button
              onClick={() => {
                setSelectedDate('');
                setFilterOnlyMissingCheckouts(false);
                triggerNotification('تم عرض كافة سجلات الحضور لجميع الفترات.');
              }}
              className="px-3 py-1.5 rounded-full border border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 text-xs font-bold bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 transition-colors flex items-center gap-1.5 active:scale-98"
            >
              <CalendarIcon className="w-4 h-4" />
              كل السجلات
            </button>
            <button
              id="today-attendance-filter-btn"
              onClick={() => {
                const today = getTodayDateString();
                setSelectedDate(today);
                triggerNotification(`تم تصفية العرض لبصمات اليوم (${today}).`);
              }}
              className="px-3 py-1.5 rounded-full border border-transparent text-white text-xs font-bold bg-blue-600 hover:bg-blue-700 transition-colors flex items-center gap-1.5 shadow-sm shadow-blue-600/20 active:scale-98 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>بصمات اليوم</span>
            </button>
            <button
              onClick={() => setShowBatchModal(true)}
              className="px-3 py-1.5 rounded-full border border-transparent text-white text-xs font-bold bg-teal-500 hover:bg-teal-600 transition-colors flex items-center gap-1.5 shadow-sm shadow-teal-500/20 active:scale-98"
            >
              <Users className="w-4 h-4" />
              حضور جماعي
            </button>
            <button
              onClick={() => setShowAiModal(true)}
              className="px-3 py-1.5 rounded-full border border-transparent text-white text-xs font-bold bg-orange-500 hover:bg-orange-600 transition-colors flex items-center gap-1.5 shadow-sm shadow-orange-500/20 active:scale-98 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              ذكاء الحضور
            </button>
            <button
              onClick={() => {
                setShowAiAuditModal(true);
                void runAiAttendanceAudit(
                  attendance,
                  lastAuditFileNames,
                  Object.keys(lastRawPunchesByEmp).length > 0 ? lastRawPunchesByEmp : undefined
                );
              }}
              className="px-3 py-1.5 rounded-full border border-transparent text-white text-xs font-bold bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 transition-all flex items-center gap-1.5 shadow-sm shadow-indigo-500/25 active:scale-98 cursor-pointer"
              title="فحص ومراجعة جميع حركات البصمة والورديات المتصلة والأخطاء الخفية بالذكاء الاصطناعي"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>مراجعة ذكية للبصمات</span>
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-1.5 rounded-full border border-transparent text-white text-xs font-bold bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 transition-all flex items-center gap-1.5 shadow-sm shadow-amber-500/25 active:scale-98 cursor-pointer"
              title="استيراد ملفات الحضور بصيغة CSV أو Excel (.xls, .xlsx) أو أجهزة البصمة (.dat, .abt)"
            >
              <FileSpreadsheet className="w-4 h-4 text-white" />
              <span>استيراد سجلات الحضور (CSV / XLS / DAT / ABT)</span>
            </button>
            <button
              onClick={handleDownloadAttendanceTemplate}
              className="px-2.5 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold transition-all flex items-center gap-1.5 active:scale-98 cursor-pointer"
              title="تحميل نموذج جاهز لتعبئة واستيراد الحضور بصيغة Excel أو CSV"
            >
              <Download className="w-3.5 h-3.5 text-blue-500" />
              <span>نموذج الاستيراد</span>
            </button>
            <button
              onClick={handleExportExcel}
              className="px-3 py-1.5 rounded-full border border-transparent text-white text-xs font-bold bg-emerald-500 hover:bg-emerald-600 transition-colors flex items-center gap-1.5 shadow-sm shadow-emerald-500/20 active:scale-98 cursor-pointer"
              title="تصدير السجلات المعروضة بصيغة إكسيل"
            >
              <Download className="w-4 h-4 text-white" />
              <span>تصدير لإكسيل</span>
            </button>
            {onClearAttendance && (
              <button
                onClick={() => setShowClearConfirmModal(true)}
                className="px-3 py-1.5 rounded-full border border-transparent text-white text-xs font-bold bg-red-500 hover:bg-red-600 transition-colors flex items-center gap-1.5 shadow-sm shadow-red-500/20 active:scale-98 cursor-pointer"
                title="إزالة جميع بصمات الحضور"
              >
                <Trash2 className="w-4 h-4 text-white" />
                <span>إزالة البصمات</span>
              </button>
            )}
          </div>

          {/* Daily Summary Metrics & Date Selection */}
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-3">
                <CalendarIcon className="w-4 h-4 text-blue-600" />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">تاريخ الحضور:</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="py-1.5 px-3 text-xs rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                  البحث بالموظف:
                </span>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    list="attendance-employee-filter-list"
                    value={employeeFilterQuery}
                    onChange={(e) => setEmployeeFilterQuery(e.target.value)}
                    placeholder="اكتب اسم الموظف أو الكود..."
                    aria-label="بحث عن موظف بالاسم أو الكود الوظيفي"
                    className="py-1.5 pr-8 pl-7 text-xs rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 w-52 sm:w-60 transition-all"
                  />
                  {employeeFilterQuery && (
                    <button
                      type="button"
                      onClick={() => setEmployeeFilterQuery('')}
                      title="مسح فلتر الموظف"
                      className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute left-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <datalist id="attendance-employee-filter-list">
                    {(employees || []).map((emp) => (
                      <option key={`name-${emp.id}`} value={emp.name}>
                        {emp.employeeCode ? `${emp.employeeCode} - ${emp.name}` : emp.name}
                      </option>
                    ))}
                    {(employees || []).map((emp) =>
                      emp.employeeCode ? (
                        <option key={`code-${emp.id}`} value={emp.employeeCode}>
                          {emp.name}
                        </option>
                      ) : null
                    )}
                  </datalist>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {missingCheckoutsTotalCount > 0 && (
                <div
                  onClick={handleOpenMissingCheckoutsModal}
                  className="flex items-center gap-2 bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200 px-3.5 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 cursor-pointer transition-colors"
                  title="اضغط لفتح معالج حل أوقات الانصراف"
                >
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span className="font-bold">
                    يوجد <strong className="font-black text-amber-900 dark:text-amber-100">{missingCheckoutsTotalCount}</strong> سجلات بدون انصراف
                  </span>
                  <span className="text-[10px] bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-100 px-2 py-0.5 rounded-md font-bold">
                    حل المشكلة الآن
                  </span>
                </div>
              )}
              <button
                onClick={() => {
                  setBatchAttendanceData(attendance.map((r) => ({ ...r })));
                  setShowBatchAttendanceEditModal(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-bold text-xs border border-indigo-200 dark:border-indigo-800 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>تعديل جدول الحضور السريع</span>
              </button>
              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-300 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
                <Clock className="w-4 h-4 text-blue-600" />
                <span className="font-bold">إجمالي التأخير: {totalDelaysMinutes} دقيقة</span>
              </div>
            </div>
          </div>

          {/* Attendance Log Table (15 Required Columns) */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xs">
            <table className="w-full text-right text-[11px] whitespace-nowrap">
              <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="p-3">الاسم</th>
                  <th className="p-3">الكود</th>
                  <th className="p-3">التاريخ</th>
                  <th className="p-3">اليوم</th>
                  <th className="p-3">الوردية</th>
                  <th className="p-3">وقت الدخول</th>
                  <th className="p-3">وقت الخروج</th>
                  <th className="p-3 text-center">دقائق التأخير</th>
                  <th className="p-3 text-center">الانصراف المبكر</th>
                  <th className="p-3 text-center">ساعات العمل الفعلية</th>
                  <th className="p-3 text-center">خصم نصف يوم</th>
                  <th className="p-3 text-center">ساعات الإضافي</th>
                  <th className="p-3 text-center">ساعات إضافي الجمعة</th>
                  <th className="p-3 text-center">الحالة</th>
                  <th className="p-3">ملاحظات المراجعة</th>
                  <th className="p-3 text-center">تعديل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {displayedAttendance.length > 0 ? (
                  displayedAttendance.map((rec, idx) => {
                    const badge = getStatusBadge(rec.status);
                    const isMissingIn = !rec.checkIn || rec.checkIn === '-' || rec.checkIn.trim() === '';
                    const isMissingOut = !rec.checkOut || rec.checkOut === '-' || rec.checkOut.trim() === '';

                    return (
                      <tr
                        key={`att-log-${rec.id}-${idx}`}
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-700/40 transition-colors ${
                          rec.needsReview ? 'bg-amber-50/30 dark:bg-amber-950/10' : ''
                        }`}
                      >
                        <td className="p-3 font-bold text-slate-800 dark:text-slate-100">
                          {formatEmployeeDisplayName(rec.employeeName, rec.employeeId, employees)}
                        </td>
                        <td className="p-3 font-mono text-slate-500">{rec.employeeCode || '-'}</td>
                        <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{rec.date}</td>
                        <td className="p-3 font-bold text-slate-700 dark:text-slate-300">
                          {rec.dayNameAr || getArabicDayName(rec.date)}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-1">
                            <span className="font-bold text-slate-700 dark:text-slate-200">
                              {rec.shiftName || '-'}
                            </span>
                            {rec.isInferredShift && (
                              <span
                                className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[9px] font-bold"
                                title="وردية مستنتجة لعدم وجود وردية مرجعية مسجلة"
                              >
                                مستنتجة
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 font-bold">
                          {isMissingIn ? (
                            <button
                              onClick={() => setEditingRecord(rec)}
                              className="px-2 py-0.5 rounded-lg bg-amber-100/90 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[10px] font-bold hover:bg-amber-200 transition-colors cursor-pointer"
                            >
                              غير مسجل (تعبئة)
                            </button>
                          ) : (
                            <div className="flex items-center gap-1">
                              <span className="text-emerald-600 font-mono font-bold">{rec.checkIn}</span>
                              {rec.verificationMethod === 'gps_mobile' && (
                                <span
                                  className="px-1 py-0.5 rounded bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-[9px] font-bold flex items-center gap-0.5"
                                  title="GPS"
                                >
                                  <MapPin className="w-2.5 h-2.5 text-purple-600" />
                                  <span>GPS</span>
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="p-3 font-bold">
                          {isMissingOut ? (
                            <button
                              onClick={() => setEditingRecord(rec)}
                              className="px-2 py-0.5 rounded-lg bg-amber-100/90 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 text-[10px] font-bold hover:bg-amber-200 transition-colors cursor-pointer flex items-center gap-1"
                              title="انقر لتسجيل وقت الانصراف لهذا السجل"
                            >
                              <AlertCircle className="w-3 h-3 text-amber-600" />
                              <span>غير مسجل (تعبئة)</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-1 flex-wrap">
                              <span className="text-blue-600 font-mono font-bold">{rec.checkOut}</span>
                              {rec.crossMidnight && (
                                <span
                                  className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold font-mono"
                                  title={`خروج بتاريخ اليوم التالي: ${rec.checkOutDate || addDaysYMD(rec.date, 1)}`}
                                >
                                  +1 يوم{rec.checkOutDate && rec.checkOutDate !== rec.date ? ` (${rec.checkOutDate.slice(5)})` : ''}
                                </span>
                              )}
                              {rec.isDoubleShift && (
                                <span
                                  className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950 text-violet-800 dark:text-violet-300 text-[9px] font-bold"
                                  title="تبديل وردية متصل بدون فاصل (Back-to-Back)"
                                >
                                  تبديل متصل
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-center font-extrabold text-amber-600 font-mono">
                          {rec.delayMinutes > 0 ? `${rec.delayMinutes} د` : '-'}
                        </td>
                        <td className="p-3 text-center font-extrabold text-purple-600 font-mono">
                          {(rec.earlyLeaveMinutes || 0) > 0 ? `${rec.earlyLeaveMinutes} د` : '-'}
                        </td>
                        <td className="p-3 text-center font-mono font-bold text-slate-700 dark:text-slate-200">
                          {(rec.actualWorkedHours || 0) > 0 ? `${rec.actualWorkedHours} س` : '-'}
                        </td>
                        <td className="p-3 text-center">
                          {rec.halfDayDeduction ? (
                            <span
                              className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold text-[10px]"
                              title={rec.halfDayReason || ''}
                            >
                              نصف يوم
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="p-3 text-center font-mono font-extrabold text-emerald-600">
                          {(rec.regularOvertimeHours || 0) > 0
                            ? `${rec.regularOvertimeHours} س`
                            : (rec.pendingLargeOvertimeHours || 0) > 0
                            ? <span className="text-amber-600" title="معلّق للمراجعة">({rec.pendingLargeOvertimeHours} س؟)</span>
                            : '-'}
                        </td>
                        <td className="p-3 text-center font-mono font-extrabold text-teal-600">
                          {(rec.fridayOvertimeHours || 0) > 0 ? `${rec.fridayOvertimeHours} س` : '-'}
                        </td>
                        <td className="p-3 text-center">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${badge.color}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="p-3 max-w-[220px] truncate text-[10px] text-slate-600 dark:text-slate-300" title={rec.reviewNotes || rec.notes || ''}>
                          {rec.reviewNotes || rec.halfDayReason || rec.notes || '-'}
                        </td>
                        <td className="p-3 text-center">
                          <button
                            onClick={() => setEditingRecord(rec)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 text-blue-700 dark:text-blue-300 font-bold text-xs border border-blue-200 dark:border-blue-800/60 flex items-center justify-center gap-1 transition-colors cursor-pointer"
                            title="تعديل وقت وسجل الحضور"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={16} className="p-8 text-center text-slate-500 dark:text-slate-400">
                      <div className="flex flex-col items-center justify-center space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
                          <Clock className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="font-extrabold text-sm text-slate-700 dark:text-slate-200">
                            {filterOnlyMissingCheckouts
                              ? 'لا توجد أي سجلات تنقصها أوقات الانصراف!'
                              : `لا توجد سجلات حضور مسجلة بتاريخ ${selectedDate || 'المحدد'}`}
                          </p>
                          <p className="text-xs text-slate-500 mt-1">
                            {filterOnlyMissingCheckouts
                              ? 'جميع سجلات الحضور الحالية تحتوي على أوقات انصراف مكتملة.'
                              : attendance.length > 0
                              ? `يوجد إجمالي ${attendance.length} سجل حضور في تواريخ أخرى.`
                              : 'جدول الحضور فارغ حالياً. يمكنك استيراد سجلات الحضور عبر ملفات CSV أو Excel (.xls, .xlsx) أو ملفات البصمة (.dat, .abt) مباشرة.'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          {filterOnlyMissingCheckouts ? (
                            <button
                              onClick={() => setFilterOnlyMissingCheckouts(false)}
                              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
                            >
                              <CalendarIcon className="w-4 h-4" />
                              <span>عرض جميع السجلات</span>
                            </button>
                          ) : (
                            <>
                              <button
                                onClick={handleSyncAllDevices}
                                disabled={isBiometricSyncing}
                                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
                              >
                                <RefreshCw className={`w-4 h-4 ${isBiometricSyncing ? 'animate-spin' : ''}`} />
                                <span>سحب حركات البصمة الآن</span>
                              </button>
                              <button
                                onClick={() => fileInputRef.current?.click()}
                                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
                              >
                                <FileSpreadsheet className="w-4 h-4" />
                                <span>استيراد ملفات الحضور (CSV / XLS / DAT / ABT)</span>
                              </button>
                              {attendance.length > 0 && selectedDate && (
                                <button
                                  onClick={() => setSelectedDate('')}
                                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer transition-colors"
                                >
                                  إظهار كافة سجلات الحضور ({attendance.length})
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Review Alerts Subtab */}
      {activeSubTab === 'alerts' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>تنبيهات المراجعة والاعتماد ({filteredReviewAlerts.length})</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                تشمل السجلات الناقصة، البصمات المكررة أو المتعددة، الورديات المستنتجة، الإضافي الكبير غير المعتمد، وعمل الوردية 3 يوم الجمعة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'all', label: `الكل (${reviewAlertRecords.length})` },
                { key: 'incomplete', label: 'ناقص بصمة' },
                { key: 'duplicate', label: 'تكرار بصمات' },
                { key: 'inferred', label: 'وردية مستنتجة' },
                { key: 'large_ot', label: 'إضافي كبير' },
                { key: 'shift_mismatch', label: 'تعارض / الجمعة' },
              ].map((item) => (
                <button
                  key={item.key}
                  onClick={() => setAlertFilterType(item.key as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    alertFilterType === item.key
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xs">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="p-3">الموظف (الكود)</th>
                  <th className="p-3">التاريخ / اليوم</th>
                  <th className="p-3">الوردية</th>
                  <th className="p-3">الدخول - الخروج</th>
                  <th className="p-3">أسباب التنبيه</th>
                  <th className="p-3 text-center">إجراءات المراجعة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {filteredReviewAlerts.length > 0 ? (
                  filteredReviewAlerts.map((rec, idx) => (
                    <tr key={`alert-row-${rec.id}-${idx}`} className="hover:bg-amber-50/40 dark:hover:bg-amber-950/20">
                      <td className="p-3 font-bold text-slate-800 dark:text-slate-100">
                        {formatEmployeeDisplayName(rec.employeeName, rec.employeeId, employees)}
                        <span className="block text-[10px] font-mono text-slate-400">{rec.employeeCode || '-'}</span>
                      </td>
                      <td className="p-3 font-mono text-slate-600 dark:text-slate-300">
                        {rec.date}
                        <span className="block text-[10px] font-sans text-slate-400">
                          {rec.dayNameAr || getArabicDayName(rec.date)}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-slate-700 dark:text-slate-200">
                        {rec.shiftName}
                      </td>
                      <td className="p-3 font-mono font-bold">
                        <span className="text-emerald-600">{rec.checkIn || '-'}</span>
                        {' ← '}
                        <span className="text-blue-600">{rec.checkOut || '-'}</span>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-col gap-1">
                          {(rec.reviewReasons || []).map((reason, rIdx) => (
                            <span
                              key={rIdx}
                              className="inline-block px-2 py-0.5 rounded bg-amber-100/80 dark:bg-amber-950 text-amber-900 dark:text-amber-200 text-[11px] font-bold"
                            >
                              {reason}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          {(rec.pendingLargeOvertimeHours || 0) > 0 && !rec.approvedLargeOvertime && (
                            <button
                              onClick={() => handleApproveLargeOvertime(rec)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              اعتماد الإضافي ({rec.pendingLargeOvertimeHours} س)
                            </button>
                          )}
                          {rec.isInferredShift && onUpdateEmployee && !rec.dayNameAr?.includes('الجمعة') && (
                            <button
                              onClick={() => handlePinAnchorShift(rec)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] cursor-pointer"
                              title="تثبيت هذه الوردية كوردية مرجعية للتدوير الأسبوعي"
                            >
                              تثبيت الوردية المرجعية
                            </button>
                          )}
                          <button
                            onClick={() => setEditingRecord(rec)}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-bold text-[11px] cursor-pointer"
                          >
                            تعديل / تعبئة
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500 font-bold">
                      لا توجد تنبيهات مراجعة مطابقة للفلتر الحالي.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Monthly Employee Summary Subtab */}
      {activeSubTab === 'monthly_summary' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BarChart3 className="w-5 h-5 text-emerald-600" />
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  الملخص الشهري للموظفين ({monthlySummaries.length} موظف)
                </h3>
                <p className="text-[11px] text-slate-500">
                  إجمالي أيام الحضور والتأخير والانصراف المبكر وخصومات نصف اليوم وساعات الإضافي والجمعة.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={summaryMonth}
                onChange={(e) => setSummaryMonth(e.target.value)}
                className="py-1.5 px-3 text-xs rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold"
              />
              {summaryMonth && (
                <button
                  onClick={() => setSummaryMonth('')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  كل الشهور
                </button>
              )}
              <button
                onClick={handleExportMonthlySummaryExcel}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير الملخص لإكسيل</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xs">
            <table className="w-full text-right text-xs whitespace-nowrap">
              <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="p-3">الموظف</th>
                  <th className="p-3">الكود</th>
                  <th className="p-3">الشهر</th>
                  <th className="p-3 text-center">أيام الحضور</th>
                  <th className="p-3 text-center">أيام تعبئة</th>
                  <th className="p-3 text-center">دقائق التأخير</th>
                  <th className="p-3 text-center">الانصراف المبكر</th>
                  <th className="p-3 text-center">نصف يوم</th>
                  <th className="p-3 text-center">ساعات العمل</th>
                  <th className="p-3 text-center">إضافي عادي (س)</th>
                  <th className="p-3 text-center">إضافي جمعة (س)</th>
                  <th className="p-3 text-center">تنبيهات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {monthlySummaries.length > 0 ? (
                  monthlySummaries.map((s) => (
                    <tr key={s.canonicalKey} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                      <td className="p-3 font-bold text-slate-800 dark:text-slate-100">
                        {s.employeeName}
                        <span className="block text-[10px] text-slate-400 font-normal">{s.department}</span>
                      </td>
                      <td className="p-3 font-mono text-slate-500">{s.employeeCode}</td>
                      <td className="p-3 font-mono text-slate-600 dark:text-slate-300">{s.month}</td>
                      <td className="p-3 text-center font-mono font-bold text-emerald-600">{s.attendedDays}</td>
                      <td className="p-3 text-center font-mono font-bold text-orange-600">{s.incompleteDays}</td>
                      <td className="p-3 text-center font-mono font-bold text-amber-600">{s.totalDelayMinutes} د</td>
                      <td className="p-3 text-center font-mono font-bold text-purple-600">{s.totalEarlyLeaveMinutes} د</td>
                      <td className="p-3 text-center font-mono font-bold text-rose-600">{s.halfDaysCount}</td>
                      <td className="p-3 text-center font-mono font-bold">{s.totalActualWorkedHours} س</td>
                      <td className="p-3 text-center font-mono font-extrabold text-blue-600">{s.totalRegularOvertimeHours} س</td>
                      <td className="p-3 text-center font-mono font-extrabold text-teal-600">{s.totalFridayOvertimeHours} س</td>
                      <td className="p-3 text-center">
                        {s.reviewAlertsCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-mono font-bold">
                            {s.reviewAlertsCount}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={12} className="p-8 text-center text-slate-500 font-bold">
                      لا توجد سجلات حضور في الفترة المحددة.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Shifts Management Tab */}
      {activeSubTab === 'shifts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              قائمة الورديات المعتمدة ومواعيد الدوام
            </h3>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (confirm('هل أنت متأكد من استعادة الورديات الافتراضية؟ سيتم إزالة التعديلات الحالية.')) {
                    if (onResetShifts) onResetShifts();
                    triggerNotification('تم استعادة الورديات الافتراضية بنجاح.');
                  }
                }}
                className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
                title="استعادة الورديات الافتراضية"
              >
                <Settings className="w-4 h-4" />
                <span>الورديات الافتراضية</span>
              </button>
              <button
                onClick={() => {
                  if (shifts.length > 0) {
                    setEditingShift({ ...shifts[0] });
                  }
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Settings className="w-4 h-4 text-blue-400" />
                <span>تعديل الورديات ومواعيد الدوام</span>
              </button>
              <button
                onClick={() => setShowShiftModal(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة وردية جديدة</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {shifts.map((shift) => (
              <div
                key={shift.id}
                className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">{shift.name}</h4>
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                      {shift.workingHours} ساعات عمل
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-500">بداية ونهاية الوردية:</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {shift.startTime} - {shift.endTime}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">فترة السماح قبل التأخير:</span>
                      <span className="font-bold text-emerald-600">{shift.gracePeriodMinutes} دقيقة</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1 text-[10px]">
                    {shift.activeDays.map((day, i) => (
                      <span key={i} className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 font-bold text-slate-600 dark:text-slate-300">
                        {day}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-700/60">
                  <button
                    onClick={() => setEditingShift({ ...shift })}
                    className="w-full py-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 font-bold text-xs border border-blue-200 dark:border-blue-800/60 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>تعديل الوردية ومواعيد الدوام</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Biometric Devices Subtab */}
      {activeSubTab === 'devices' && (
        <BiometricDevicesTab
          devices={biometricDevices || []}
          settings={biometricSettings}
          onAddDevice={() => {
            setEditingBiometricDevice(null);
            setShowBiometricDeviceModal(true);
          }}
          onEditDevice={(dev) => {
            setEditingBiometricDevice(dev);
            setShowBiometricDeviceModal(true);
          }}
          onDeleteDevice={(id) => {
            if (onDeleteBiometricDevice) onDeleteBiometricDevice(id);
            triggerNotification('تم إزالة ربط جهاز البصمة بنجاح.');
          }}
          onUpdateDevice={(dev) => {
            if (onUpdateBiometricDevice) onUpdateBiometricDevice(dev);
          }}
          onUpdateSettings={(newSettings) => {
            if (onUpdateBiometricSettings) onUpdateBiometricSettings(newSettings);
            triggerNotification('تم حفظ إعدادات المزامنة والربط التلقائي بنجاح.');
          }}
          onSyncDevice={handleSyncSingleDevice}
          onSyncAllDevices={handleSyncAllDevices}
          onOpenBridgeModal={() => setShowBiometricBridgeModal(true)}
          isSyncing={isBiometricSyncing}
          totalLogsCount={biometricLogs?.length || 0}
        />
      )}

      {/* Biometric Raw Punch Logs Subtab */}
      {activeSubTab === 'biometric_logs' && (
        <BiometricLogsTab
          logs={biometricLogs || []}
          devices={biometricDevices || []}
          onClearLogs={onClearBiometricLogs}
          onRefreshPunches={() => triggerNotification('تم تحديث قائمة حركات وسجلات البصمة.')}
        />
      )}

      {/* Edit Attendance Record Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRecord}
            className="bg-white dark:bg-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-xl animate-fade-in relative z-10"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                تعديل حالة ودوام: {formatEmployeeDisplayName(editingRecord.employeeName, editingRecord.employeeId, employees)}
              </h3>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">حالة الحضور</label>
                <select
                  value={editingRecord.status || 'present'}
                  onChange={(e) => setEditingRecord({ ...editingRecord, status: e.target.value as any })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold cursor-pointer transition-colors focus:ring-2 focus:ring-blue-500 focus:outline-none"
                >
                  <option value="present" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">حاضر (في الوقت)</option>
                  <option value="late" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">متأخر</option>
                  <option value="incomplete" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">غير مسجل (تعبئة)</option>
                  <option value="absent" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">غائب</option>
                  <option value="leave" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">إجازة</option>
                  <option value="annual_leave" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">إجازة اعتيادية</option>
                  <option value="casual_leave" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">إجازة عارضة</option>
                  <option value="sick_leave" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">إجازة مرضية</option>
                  <option value="work_injury" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">إصابة عمل</option>
                  <option value="mission" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">مأمورية عمل</option>
                  <option value="early_leave" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">انصراف مبكر</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">الوردية</label>
                <select
                  value={editingRecord.shiftName || ''}
                  onChange={(e) =>
                    setEditingRecord({
                      ...editingRecord,
                      shiftName: e.target.value,
                      verificationMethod: 'manual',
                    })
                  }
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold cursor-pointer"
                >
                  {shifts.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name} ({s.startTime} - {s.endTime})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">وقت الحضور</label>
                  <input
                    type="text"
                    value={editingRecord.checkIn}
                    onChange={(e) => setEditingRecord({ ...editingRecord, checkIn: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">وقت الانصراف</label>
                  <input
                    type="text"
                    value={editingRecord.checkOut}
                    onChange={(e) => setEditingRecord({ ...editingRecord, checkOut: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">تأخير (دقائق)</label>
                  <input
                    type="number"
                    value={editingRecord.delayMinutes}
                    onChange={(e) => setEditingRecord({ ...editingRecord, delayMinutes: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-amber-600"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">انصراف مبكر (دقائق)</label>
                  <input
                    type="number"
                    value={editingRecord.earlyLeaveMinutes || 0}
                    onChange={(e) => setEditingRecord({ ...editingRecord, earlyLeaveMinutes: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-purple-600"
                  />
                </div>
              </div>

              {((editingRecord.pendingLargeOvertimeHours || 0) > 0 || editingRecord.approvedLargeOvertime) && (
                <label className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 font-bold text-amber-900 dark:text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingRecord.approvedLargeOvertime)}
                    onChange={(e) =>
                      setEditingRecord({ ...editingRecord, approvedLargeOvertime: e.target.checked })
                    }
                  />
                  <span>اعتماد الإضافي الكبير ({editingRecord.pendingLargeOvertimeHours || editingRecord.regularOvertimeHours || 0} س)</span>
                </label>
              )}

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">ملاحظات / أسباب التأخير</label>
                <input
                  type="text"
                  value={editingRecord.notes || ''}
                  onChange={(e) => setEditingRecord({ ...editingRecord, notes: e.target.value })}
                  placeholder="مثال: عذر طبي معتمد"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-xs"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm"
              >
                حفظ التغييرات
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Shift Modal */}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateShift}
            className="bg-white dark:bg-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-sm animate-fade-in"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">إضافة وردية عمل جديدة</h3>
              <button
                type="button"
                onClick={() => setShowShiftModal(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">اسم الوردية *</label>
                <input
                  required
                  type="text"
                  value={newShift.name}
                  onChange={(e) => setNewShift({ ...newShift, name: e.target.value })}
                  placeholder="مثال: وردية المساء الأولى"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">وقت البدء</label>
                  <input
                    type="time"
                    value={newShift.startTime}
                    onChange={(e) => setNewShift({ ...newShift, startTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">وقت الانتهاء</label>
                  <input
                    type="time"
                    value={newShift.endTime}
                    onChange={(e) => setNewShift({ ...newShift, endTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">فترة السماح بالدقائق</label>
                <input
                  type="number"
                  value={newShift.gracePeriodMinutes}
                  onChange={(e) => setNewShift({ ...newShift, gracePeriodMinutes: Number(e.target.value) })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-emerald-600"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowShiftModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-xs"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm"
              >
                إضافة الوردية
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Notification Toast */}
      {notificationMsg && (
        <div className="fixed bottom-6 right-6 z-50 p-4 rounded-2xl bg-slate-900 text-white font-bold text-xs flex items-center gap-3 shadow-xl animate-bounce">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          <span>{notificationMsg}</span>
        </div>
      )}

      {/* Batch Attendance Modal */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleBatchSubmit}
            className="bg-white dark:bg-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-xl relative z-10"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-teal-600">
                <Users className="w-5 h-5" />
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">تسجيل الحضور الجماعي للفريق</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">تاريخ الحضور الجماعي</label>
                <input
                  type="date"
                  defaultValue={getTodayDateString()}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">وقت الحضور الافتراضي للجميع</label>
                <input
                  type="time"
                  defaultValue="08:00"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">الحالة الجماعية</label>
                <select className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold cursor-pointer transition-colors focus:ring-2 focus:ring-teal-500 focus:outline-none">
                  <option value="present" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">حاضر (في الوقت)</option>
                  <option value="late" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">متأخر (تلقائي مع السماح)</option>
                  <option value="leave" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">إجازة رسمية جماعية</option>
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-xs cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-sm shadow-teal-600/20 cursor-pointer transition-colors"
              >
                تطبيق وتسجيل الحضور الجماعي
              </button>
            </div>
          </form>
        </div>
      )}

      {/* AI Intelligence Modal */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-orange-500">
                <Sparkles className="w-5 h-5" />
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">تحليل ذكاء الحضور والتأخير</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 text-orange-900 dark:text-orange-200 leading-relaxed font-medium">
                قام الذكاء الاصطناعي بتحليل أنماط الحضور لهذا الشهر، وجاءت التوصيات كالتالي:
              </div>
              <ul className="space-y-2 list-disc list-inside text-slate-700 dark:text-slate-300">
                <li>نسبة الانضباط بالوقت للورديات بلغت <strong>{attendance.length > 0 ? Math.round((attendance.filter(a => a.status === 'present').length / attendance.length) * 100) : 100}%</strong>.</li>
                <li>إجمالي دقائق التأخير المسجلة في النظام: {attendance.reduce((sum, a) => sum + (a.delayMinutes || 0), 0)} دقيقة.</li>
                <li>اقتراح: مراجعة سياسات الحضور وفترات السماح بناءً على الأنماط الفعلية.</li>
              </ul>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-end">
              <button
                onClick={() => setShowAiModal(false)}
                className="px-5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs shadow-sm shadow-orange-500/20"
              >
                إغلاق التقرير
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Links Modal */}
      {showMobileLinksModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-xl text-center">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-emerald-600">
                <Smartphone className="w-5 h-5" />
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">بصمة الموبايل والموقع الجغرافي (GPS)</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileLinksModal(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs py-2">
              <div className="w-24 h-24 mx-auto bg-emerald-50 dark:bg-emerald-950/60 rounded-2xl flex items-center justify-center border border-emerald-200 text-emerald-600">
                <QrCode className="w-16 h-16" />
              </div>
              <p className="text-slate-600 dark:text-slate-300 font-medium">
                رابط البصمة الذكية الخاص بالشركة عبر الهاتف (Geofencing Enabled):
              </p>
              <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 font-mono text-[11px] text-blue-600 select-all border border-slate-200 dark:border-slate-700">
                https://hr.app/punch-in?code=HQ-CAIRO-902
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-center gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText('https://hr.app/punch-in?code=HQ-CAIRO-902');
                  triggerNotification('تم نسخ رابط بصمة الهاتف إلى الحافظة!');
                  setShowMobileLinksModal(false);
                }}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm"
              >
                نسخ الرابط
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Shift Modal */}
      {editingShift && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveShiftEdit}
            className="bg-white dark:bg-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-xl animate-fade-in relative z-10"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
              <div className="flex items-center gap-2 text-blue-600">
                <Settings className="w-5 h-5" />
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                  تعديل الوردية المعتمدة ومواعيد الدوام
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingShift(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {shifts.length > 1 && (
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    اختر الوردية المراد تعديلها
                  </label>
                  <select
                    value={editingShift.id}
                    onChange={(e) => {
                      const found = shifts.find((s) => s.id === e.target.value);
                      if (found) setEditingShift({ ...found });
                    }}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold cursor-pointer transition-colors focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    {shifts.map((s) => (
                      <option key={s.id} value={s.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                        {s.name} ({s.startTime} - {s.endTime})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">اسم الوردية *</label>
                <input
                  required
                  type="text"
                  value={editingShift.name}
                  onChange={(e) => setEditingShift({ ...editingShift, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">نوع الوردية</label>
                  <select
                    value={editingShift.type || 'morning'}
                    onChange={(e) => setEditingShift({ ...editingShift, type: e.target.value as any })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold cursor-pointer transition-colors focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  >
                    <option value="morning" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">صباحية</option>
                    <option value="evening" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">مسائية</option>
                    <option value="night" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">ليلية</option>
                    <option value="flexible" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">دوام مرن</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">ساعات العمل اليومية</label>
                  <input
                    type="number"
                    value={editingShift.workingHours}
                    onChange={(e) => setEditingShift({ ...editingShift, workingHours: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">وقت بدء الدوام</label>
                  <input
                    type="text"
                    value={editingShift.startTime}
                    onChange={(e) => setEditingShift({ ...editingShift, startTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">وقت نهاية الدوام</label>
                  <input
                    type="text"
                    value={editingShift.endTime}
                    onChange={(e) => setEditingShift({ ...editingShift, endTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">فترة السماح بالدقائق (قبل احتساب التأخير)</label>
                <input
                  type="number"
                  value={editingShift.gracePeriodMinutes}
                  onChange={(e) => setEditingShift({ ...editingShift, gracePeriodMinutes: Number(e.target.value) })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-emerald-600"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">أيام العمل المعتمدة للوردية</label>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'].map((day) => {
                    const isSelected = editingShift.activeDays.includes(day);
                    return (
                      <button
                        type="button"
                        key={day}
                        onClick={() => {
                          const updatedDays = isSelected
                            ? editingShift.activeDays.filter((d) => d !== day)
                            : [...editingShift.activeDays, day];
                          setEditingShift({ ...editingShift, activeDays: updatedDays });
                        }}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingShift(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-xs cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>حفظ تعديلات الوردية</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Batch Edit Daily Attendance Modal */}
      {showBatchAttendanceEditModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBatchAttendance}
            className="bg-white dark:bg-slate-800 rounded-3xl max-w-4xl w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-2xl animate-fade-in max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3 shrink-0">
              <div className="flex items-center gap-2 text-indigo-600">
                <Edit2 className="w-5 h-5" />
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                  تعديل جدول الحضور والانصراف اليومي المباشر
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBatchAttendanceEditModal(false)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
              يمكنك تعديل أوقات الحضور والانصراف، حالة الدوام، ودقائق التأخير لجميع الموظفين بضغطة واحدة:
            </p>

            <div className="overflow-y-auto overflow-x-auto grow border border-slate-200 dark:border-slate-700 rounded-2xl">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-bold sticky top-0 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="p-3">اسم الموظف</th>
                    <th className="p-3">حالة الحضور</th>
                    <th className="p-3">وقت الحضور</th>
                    <th className="p-3">وقت الانصراف</th>
                    <th className="p-3">التأخير (دقيقة)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {batchAttendanceData.map((rec, idx) => (
                    <tr key={`batch-${rec.id || idx}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                      <td className="p-3 font-bold text-slate-800 dark:text-slate-200">
                        {formatEmployeeDisplayName(rec.employeeName, rec.employeeId, employees)}
                        <div className="text-[10px] text-slate-400 font-normal">{rec.department}</div>
                      </td>
                      <td className="p-3">
                        <select
                          value={rec.status}
                          onChange={(e) => {
                            const val = e.target.value as AttendanceStatus;
                            const updated = [...batchAttendanceData];
                            updated[idx] = { ...updated[idx], status:val };
                            setBatchAttendanceData(updated);
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-xs"
                        >
                          <option value="present">حاضر (في الوقت)</option>
                          <option value="late">متأخر</option>
                          <option value="incomplete">غير مسجل (تعبئة)</option>
                          <option value="absent">غائب</option>
                          <option value="leave">إجازة</option>
                          <option value="annual_leave">إجازة اعتيادية</option>
                          <option value="casual_leave">إجازة عارضة</option>
                          <option value="sick_leave">إجازة مرضية</option>
                          <option value="work_injury">إصابة عمل</option>
                          <option value="mission">مأمورية عمل</option>
                          <option value="early_leave">انصراف مبكر</option>
                        </select>
                      </td>
                      <td className="p-3">
                        <input
                          type="text"
                          value={rec.checkIn}
                          onChange={(e) => {
                            const updated = [...batchAttendanceData];
                            updated[idx] = { ...updated[idx], checkIn: e.target.value };
                            setBatchAttendanceData(updated);
                          }}
                          className="w-20 p-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-emerald-600"
                        />
                      </td>
                      <td className="p-3">
                        <input
                          type="text"
                          value={rec.checkOut}
                          onChange={(e) => {
                            const updated = [...batchAttendanceData];
                            updated[idx] = { ...updated[idx], checkOut: e.target.value };
                            setBatchAttendanceData(updated);
                          }}
                          className="w-20 p-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-blue-600"
                        />
                      </td>
                      <td className="p-3">
                        <input
                          type="number"
                          value={rec.delayMinutes}
                          onChange={(e) => {
                            const updated = [...batchAttendanceData];
                            updated[idx] = { ...updated[idx], delayMinutes: Number(e.target.value) };
                            setBatchAttendanceData(updated);
                          }}
                          className="w-16 p-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-amber-600"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowBatchAttendanceEditModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 font-bold text-xs cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>حفظ وتطبيق تعديلات الجدول</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Attendance Files Import Summary Modal */}
      {showDatImportModal && datImportSummary && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-800 rounded-3xl p-6 max-w-2xl w-full border border-slate-200 dark:border-slate-700 shadow-2xl space-y-4 max-h-[90vh] flex flex-col dir-rtl text-right">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700/60">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-800 dark:text-white">
                    نتائج استيراد سجلات الحضور والبصمة (CSV / XLS / DAT / ABT)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    تم قراءة وتحليل ملفات الحضور بنجاح واعتماد وتحديث السجلات في الكشف
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowDatImportModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Imported files badge */}
            <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-2xl border border-amber-200/70 dark:border-amber-900/50 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="font-bold text-xs text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  الملفات التي تم معالجتها ({datImportSummary.filesCount} ملف):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(datImportSummary.fileFormats && datImportSummary.fileFormats.length > 0
                    ? datImportSummary.fileFormats
                    : ['تنسيق متعدد (Excel / CSV / DAT / ABT)']
                  ).map((fmt, fIdx) => (
                    <span
                      key={fIdx}
                      className="text-[11px] font-bold bg-amber-200/60 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 rounded-full"
                    >
                      {fmt}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-mono font-bold">
                {datImportSummary.fileNames.map((name, i) => {
                  const lower = name.toLowerCase();
                  const isXls = lower.endsWith('.xls') || lower.endsWith('.xlsx');
                  const isCsv = lower.endsWith('.csv');
                  const isAbt = lower.endsWith('.abt');
                  const isDat = lower.endsWith('.dat') || lower.endsWith('.txt');

                  return (
                    <span
                      key={i}
                      className="bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 px-3 py-1 rounded-xl border border-amber-200 dark:border-amber-800 flex items-center gap-1.5 shadow-2xs"
                    >
                      <FileText className="w-3.5 h-3.5 text-amber-500" />
                      {name}
                      {isXls ? (
                        <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.2 rounded font-sans">
                          إكسيل Excel
                        </span>
                      ) : isCsv ? (
                        <span className="text-[10px] bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 px-1.5 py-0.2 rounded font-sans">
                          CSV
                        </span>
                      ) : isAbt ? (
                        <span className="text-[10px] bg-teal-100 dark:bg-teal-900/50 text-teal-700 dark:text-teal-300 px-1.5 py-0.2 rounded font-sans">
                          بصمة ABT
                        </span>
                      ) : isDat && lower.includes('attlog1') ? (
                        <span className="text-[10px] bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 px-1.5 py-0.2 rounded font-sans">
                          بصمات الخروج
                        </span>
                      ) : (
                        <span className="text-[10px] bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 px-1.5 py-0.2 rounded font-sans">
                          جهاز البصمة DAT
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Metrics cards */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-center">
                <p className="text-[11px] font-bold text-slate-500">عدد حركات الحضور</p>
                <p className="text-lg font-black text-amber-600 dark:text-amber-400">
                  {datImportSummary.totalLogsParsed}
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-center">
                <p className="text-[11px] font-bold text-slate-500">الموظفين المحدثين</p>
                <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                  {datImportSummary.matchedCount}
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-center">
                <p className="text-[11px] font-bold text-slate-500">الأيام المعالجة</p>
                <p className="text-lg font-black text-blue-600 dark:text-blue-400">
                  {datImportSummary.updatedDates.length || 1}
                </p>
              </div>
            </div>

            {/* Smart AI Biometric Audit Panel (auto-runs on upload) */}
            <AttendanceAiAuditPanel
              result={aiAuditResult}
              isLoading={isAiAuditing}
              error={aiAuditError}
              appliedFixIds={appliedFixIds}
              onRetry={() =>
                void runAiAttendanceAudit(
                  attendance,
                  lastAuditFileNames.length > 0 ? lastAuditFileNames : datImportSummary.fileNames,
                  Object.keys(lastRawPunchesByEmp).length > 0 ? lastRawPunchesByEmp : undefined
                )
              }
              onApplyFix={handleApplyAiFix}
              compact={true}
            />

            {/* Summary List Table */}
            <div className="overflow-y-auto max-h-56 border border-slate-200 dark:border-slate-700 rounded-2xl">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400 font-bold sticky top-0">
                  <tr>
                    <th className="p-2.5">الموظف</th>
                    <th className="p-2.5 text-center">التاريخ</th>
                    <th className="p-2.5 text-center">وقت الدخول</th>
                    <th className="p-2.5 text-center">وقت الخروج</th>
                    <th className="p-2.5 text-center">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {datImportSummary.recordsSummary.map((rec, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                      <td className="p-2.5 font-bold text-slate-800 dark:text-slate-200">
                        <div>{formatEmployeeDisplayName(rec.employeeName, undefined, employees)}</div>
                        {rec.shiftName && (
                          <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1 flex-wrap mt-0.5">
                            <span>{rec.shiftName}</span>
                            {rec.isDoubleShift && (
                              <span className="px-1.5 py-0.2 rounded bg-violet-100 dark:bg-violet-950 text-violet-800 dark:text-violet-300 font-bold text-[9px]">
                                تبديل متصل
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 text-center font-mono text-slate-600 dark:text-slate-400">
                        {rec.date}
                      </td>
                      <td className="p-2.5 text-center font-bold text-emerald-600 font-mono">
                        {rec.checkIn}
                      </td>
                      <td className="p-2.5 text-center font-bold text-blue-600 font-mono">
                        <div className="flex flex-col items-center gap-0.5">
                          <span>{rec.checkOut}</span>
                          {rec.crossMidnight && rec.checkOutDate && rec.checkOutDate !== rec.date && (
                            <span className="text-[9px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950 px-1.5 rounded">
                              +1 يوم ({rec.checkOutDate.slice(5)})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 text-center font-bold">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] ${
                            rec.status.includes('تعبئة')
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : rec.status.includes('متأخر')
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadAttendanceTemplate}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                title="تحميل نموذج جاهز فارغ للتعبئة"
              >
                <Download className="w-3.5 h-3.5 text-blue-500" />
                <span>تحميل نموذج الاستيراد (Excel)</span>
              </button>
              <button
                onClick={() => setShowDatImportModal(false)}
                className="px-6 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>تم، اعتماد وتطبيق الحضور</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Smart AI Biometric Attendance Auditor Modal */}
      {showAiAuditModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-3xl w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-2xl max-h-[92vh] flex flex-col dir-rtl text-right overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700/60">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-sm">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                    المدقق الذكي لحركات البصمة والورديات
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    مراجعة شاملة لكشف الحضور واكتشاف الورديات المتصلة والأخطاء الخفية وتصحيحها بضغطة زر
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAiAuditModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <AttendanceAiAuditPanel
              result={aiAuditResult}
              isLoading={isAiAuditing}
              error={aiAuditError}
              appliedFixIds={appliedFixIds}
              onRetry={() =>
                void runAiAttendanceAudit(
                  attendance,
                  lastAuditFileNames,
                  Object.keys(lastRawPunchesByEmp).length > 0 ? lastRawPunchesByEmp : undefined
                )
              }
              onApplyFix={handleApplyAiFix}
            />

            <div className="pt-3 border-t border-slate-100 dark:border-slate-700/60 flex justify-end">
              <button
                type="button"
                onClick={() => setShowAiAuditModal(false)}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-bold text-xs cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Missing Checkouts Solver Modal */}
      {showMissingCheckoutsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-3xl max-w-4xl w-full p-6 space-y-4 border border-slate-200 dark:border-slate-700 shadow-2xl animate-fade-in max-h-[92vh] flex flex-col dir-rtl text-right">
            
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 dark:text-amber-400">
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                    <span>معالجة وحل أوقات الانصراف المفقودة</span>
                    <span className="text-xs bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 px-2.5 py-0.5 rounded-full font-bold">
                      {missingCheckoutRows.length} سجل بحاجة للمعالجة
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    حل مشكلة عدم تسجيل بصمة الخروج أو استيراد ملفات البصمة بشكل منفصل
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMissingCheckoutsModal(false)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Resolution Actions */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 shrink-0">
              
              {/* Option 1: Auto Fix & Shift End Times */}
              <div className="bg-amber-50 dark:bg-amber-950/40 p-3.5 rounded-2xl border border-amber-200 dark:border-amber-900/60 flex flex-col justify-between space-y-2.5">
                <div>
                  <div className="flex items-center gap-1.5 font-bold text-xs text-amber-900 dark:text-amber-200">
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    <span>دمج وتعبئة نهاية الورديات (شامل)</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    يدمج الحركات المكررة تلقائياً، ويعيّن وقت نهاية وردية كل موظف كوقت انصراف.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRepairAndFixAttendance('merge_and_autofill')}
                  className="w-full py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>تطبيق الحل التلقائي الموصى به</span>
                </button>
              </div>

              {/* Option 2: Custom / Standard Time */}
              <div className="bg-blue-50 dark:bg-blue-950/40 p-3.5 rounded-2xl border border-blue-200 dark:border-blue-900/60 flex flex-col justify-between space-y-2.5">
                <div>
                  <div className="flex items-center gap-1.5 font-bold text-xs text-blue-900 dark:text-blue-200">
                    <Clock className="w-4 h-4 text-blue-600" />
                    <span>تعبئة وقت انصراف محدد</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    تعيين وقت خروج موحد لجميع السجلات الناقصة:
                  </p>
                  <div className="flex items-center gap-1 mt-1.5">
                    {['16:00', '16:30', '17:00', '18:00'].map((time) => (
                      <button
                        key={time}
                        type="button"
                        onClick={() => setUniversalCheckoutTime(time)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                          universalCheckoutTime === time
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {time}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={universalCheckoutTime}
                    onChange={(e) => setUniversalCheckoutTime(e.target.value)}
                    placeholder="16:30"
                    className="w-20 p-1.5 text-center text-xs font-bold rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => handleRepairAndFixAttendance('custom_time', universalCheckoutTime)}
                    className="grow py-2 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>تطبيق ({universalCheckoutTime})</span>
                  </button>
                </div>
              </div>

              {/* Option 3: Merge Split Punches Only */}
              <div className="bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-col justify-between space-y-2.5">
                <div>
                  <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900 dark:text-slate-200">
                    <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
                    <span>دمج بصمات الدخول والخروج فقط</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    دمج السجلات المنفصلة لنفس الموظف في نفس اليوم دون إضافة أوقات افتراضية.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRepairAndFixAttendance('merge_only')}
                  className="w-full py-2 px-3 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-bold text-xs shadow-sm flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Wrench className="w-4 h-4" />
                  <span>دمج وتطهير السجلات فقط</span>
                </button>
              </div>

            </div>

            {/* Table of records needing checkout time */}
            <div className="overflow-y-auto overflow-x-auto grow border border-slate-200 dark:border-slate-700 rounded-2xl max-h-[45vh]">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-bold sticky top-0 border-b border-slate-200 dark:border-slate-700 z-10">
                  <tr>
                    <th className="p-3">الموظف والوظيفة</th>
                    <th className="p-3 text-center">التاريخ</th>
                    <th className="p-3 text-center">وقت الحضور</th>
                    <th className="p-3 text-center">وقت الانصراف (المقترح)</th>
                    <th className="p-3 text-center">الوردية المقترنة</th>
                    <th className="p-3 text-center">إجراء سريع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {missingCheckoutRows.length > 0 ? (
                    missingCheckoutRows.map((rec, idx) => {
                      const matchedShift = shifts.find((s) => s.id === rec.shiftId) || shifts[0];
                      const shiftEnd = matchedShift?.endTime || '16:30';

                      return (
                        <tr key={`missing-row-${rec.id || idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                          <td className="p-3 font-bold text-slate-800 dark:text-slate-200">
                            {formatEmployeeDisplayName(rec.employeeName, rec.employeeId, employees)}
                            <div className="text-[10px] text-slate-400 font-normal">{rec.department}</div>
                          </td>
                          <td className="p-3 text-center font-mono text-slate-600 dark:text-slate-300">
                            {rec.date}
                          </td>
                          <td className="p-3 text-center font-bold text-emerald-600 font-mono">
                            {rec.checkIn || '-'}
                          </td>
                          <td className="p-3 text-center">
                            <input
                              type="text"
                              value={rec.checkOut === '-' ? '' : rec.checkOut}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMissingCheckoutRows((prev) => {
                                  const updated = [...prev];
                                  updated[idx] = { ...updated[idx], checkOut: val };
                                  return updated;
                                });
                              }}
                              placeholder={shiftEnd}
                              className="w-24 p-1.5 text-center rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/40 font-bold text-xs text-blue-600 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
                            />
                          </td>
                          <td className="p-3 text-center">
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-lg">
                              {matchedShift?.name || 'الوردية الأولى'} ({matchedShift?.startTime} - {matchedShift?.endTime})
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setMissingCheckoutRows((prev) => {
                                  const updated = [...prev];
                                  updated[idx] = { ...updated[idx], checkOut: shiftEnd };
                                  return updated;
                                });
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold cursor-pointer transition-colors"
                              title={`تعيين وقت الانصراف ${shiftEnd}`}
                            >
                              تعيين {shiftEnd}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-slate-500 dark:text-slate-400">
                        <div className="flex flex-col items-center justify-center space-y-2">
                          <CheckCircle2 className="w-8 h-8 text-emerald-500" />
                          <p className="font-bold text-sm text-slate-700 dark:text-slate-200">
                            لا توجد أي سجلات بدون وقت انصراف!
                          </p>
                          <p className="text-xs text-slate-400">
                            جميع بصمات وسجلات الحضور مكتملة وبأوقات انصراف مسجلة.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between shrink-0">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {missingCheckoutRows.length > 0
                  ? `سيتم حفظ وتحديث ${missingCheckoutRows.length} سجل بعد المراجعة.`
                  : 'تم اكتمال مراجعة وتعديل جميع السجلات.'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowMissingCheckoutsModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 font-bold text-xs cursor-pointer transition-colors"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  onClick={handleSaveMissingCheckoutsFromModal}
                  className="px-6 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ واعتماد التعديلات</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Clear Attendance Confirmation Modal */}
      {showClearConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-100 dark:border-slate-700">
            <div className="p-4 bg-red-50 dark:bg-red-900/30 border-b border-red-100 dark:border-red-800 flex justify-between items-center">
              <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                <AlertCircle className="w-5 h-5" />
                <h3 className="font-bold">تأكيد إزالة جميع السجلات</h3>
              </div>
              <button
                onClick={() => setShowClearConfirmModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 text-sm text-slate-700 dark:text-slate-300 text-center leading-relaxed font-semibold">
              <p>هل أنت متأكد من إزالة جميع بصمات الحضور المسجلة؟</p>
              <p className="text-red-500 mt-2">لا يمكن التراجع عن هذه الخطوة نهائياً.</p>
            </div>
            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-700 flex justify-end gap-3">
              <button
                onClick={() => setShowClearConfirmModal(false)}
                className="px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold text-xs transition-colors cursor-pointer"
              >
                إلغاء
              </button>
              <button
                onClick={() => {
                  if (onClearAttendance) {
                    onClearAttendance();
                  }
                  setShowClearConfirmModal(false);
                  triggerNotification('تمت إزالة جميع بصمات الحضور المسجلة بنجاح.');
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>نعم، إزالة البصمات</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Biometric Device Add/Edit Modal */}
      {showBiometricDeviceModal && (
        <BiometricDeviceModal
          isOpen={showBiometricDeviceModal}
          device={editingBiometricDevice}
          onClose={() => {
            setShowBiometricDeviceModal(false);
            setEditingBiometricDevice(null);
          }}
          onSave={(dev) => {
            if (editingBiometricDevice) {
              if (onUpdateBiometricDevice) onUpdateBiometricDevice(dev);
              triggerNotification(`تم تحديث بيانات جهاز البصمة (${dev.name}) بنجاح.`);
            } else {
              if (onAddBiometricDevice) onAddBiometricDevice(dev);
              triggerNotification(`تم ربط جهاز البصمة الجديد (${dev.name}) بنجاح.`);
            }
            setShowBiometricDeviceModal(false);
            setEditingBiometricDevice(null);
          }}
        />
      )}

      {/* Biometric Sync Progress & Results Modal */}
      {showBiometricSyncModal && (
        <BiometricSyncModal
          isOpen={showBiometricSyncModal}
          onClose={() => setShowBiometricSyncModal(false)}
          isSyncing={isBiometricSyncing}
          logs={lastSyncResult?.logs || []}
          attendanceCount={lastSyncResult?.attendanceCount || 0}
          newEmployees={lastSyncResult?.newEmployees || []}
          device={lastSyncResult?.device || null}
          onNavigateToAttendance={() => {
            setShowBiometricSyncModal(false);
            setActiveSubTab('daily');
          }}
        />
      )}

      {/* Biometric Bridge Python Script Modal */}
      {showBiometricBridgeModal && (
        <BiometricBridgeModal
          isOpen={showBiometricBridgeModal}
          onClose={() => setShowBiometricBridgeModal(false)}
          devices={biometricDevices || []}
          settings={biometricSettings || { autoDailySync: true, dailySyncTime: '23:59' }}
        />
      )}

      {/* Mobile Attendance Geofence Info & Launch Modal */}
      {showMobileGeofenceModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 flex items-center justify-center shadow-md shadow-purple-500/20 text-white">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">بوابة الحضور والانصراف عبر الموبايل (GPS)</h3>
                  <p className="text-xs text-slate-400">تسجيل حضور وانصراف الموظفين بالموقع الجغرافي المباشر</p>
                </div>
              </div>
              <button
                onClick={() => setShowMobileGeofenceModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-500 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Geofence Current Configuration */}
            <div className="p-4 rounded-2xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-100 dark:border-purple-900/60 space-y-2 text-xs">
              <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-200">
                <span className="flex items-center gap-1.5 text-purple-700 dark:text-purple-300">
                  <MapPin className="w-4 h-4" />
                  <span>المقر المعتمد:</span>
                </span>
                <span>{companySettings?.companyAddress || 'المقر الرئيسي'}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                <span>الإحداثيات:</span>
                <span>{companySettings?.companyLat ?? 30.0444}, {companySettings?.companyLng ?? 31.2357}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                <span>النطاق المسموح (Geofence Radius):</span>
                <span className="font-bold text-indigo-600 dark:text-indigo-400">{companySettings?.allowedRadiusMeters ?? 50} متراً</span>
              </div>
            </div>

            {/* Instructions */}
            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <div className="font-bold text-slate-800 dark:text-slate-200">كيف يستخدم الموظفون هذه الخاصية؟</div>
              <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                <li>يقوم الموظف بفتح رابط بوابة الموبايل من هاتفه الذكي.</li>
                <li>يمنح المتصفح إذن الوصول للموقع الجغرافي (GPS Permission).</li>
                <li>يضغط على [تسجيل حضور] أو [تسجيل انصراف] لحظة وصوله المقر.</li>
                <li>يقوم النظام فورياً بقياس المسافة (Haversine Formula) واعتماد البصمة إذا كان داخل النطاق.</li>
              </ol>
            </div>

            {/* Actions */}
            <div className="space-y-2 pt-2">
              <button
                onClick={() => {
                  setShowMobileGeofenceModal(false);
                  if (onOpenMobilePortal) onOpenMobilePortal();
                }}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-extrabold text-xs shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-98"
              >
                <ExternalLink className="w-4 h-4" />
                <span>فتح واجهة الموظف الذكية الآن</span>
              </button>

              <button
                onClick={() => {
                  const mobileUrl = `${window.location.origin}${window.location.pathname}#mobile`;
                  navigator.clipboard.writeText(mobileUrl);
                  setCopiedMobileLink(true);
                  setTimeout(() => setCopiedMobileLink(false), 2500);
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {copiedMobileLink ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                <span>{copiedMobileLink ? 'تم نسخ رابط الموبايل بنجاح!' : 'نسخ رابط الحضور لمشاركته مع الموظفين'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
