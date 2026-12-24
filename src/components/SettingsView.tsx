import React, { useState, useEffect } from 'react';
import {
  Settings,
  Building2,
  DollarSign,
  Clock,
  ShieldCheck,
  Save,
  Check,
  Moon,
  Sun,
  Info,
  Upload,
  Trash2,
  MapPin,
  Navigation,
  Smartphone,
  ExternalLink,
  Copy,
  AlertTriangle,
  Radio,
  Sparkles
} from 'lucide-react';
import { CompanySettings } from '../types';
import { getCurrentUserLocation } from '../utils/geofence';
import { resolveAttendanceSettings } from '../utils/attendanceEngine';

interface SettingsViewProps {
  darkMode: boolean;
  setDarkMode: (val: boolean) => void;
  currencySymbol: string;
  setCurrencySymbol: (val: string) => void;
  companySettings?: CompanySettings;
  onUpdateCompanySettings?: (settings: CompanySettings) => void;
  onOpenMobilePortal?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  darkMode,
  setDarkMode,
  currencySymbol,
  setCurrencySymbol,
  companySettings,
  onUpdateCompanySettings,
  onOpenMobilePortal,
}) => {
  const [companyName, setCompanyName] = useState(companySettings?.companyName || 'شركة جديدة');
  const [taxNumber, setTaxNumber] = useState(companySettings?.taxNumber || '');
  const [crNumber, setCrNumber] = useState(companySettings?.commercialRecord || '');
  const [logoUrl, setLogoUrl] = useState(companySettings?.logoUrl || '');
  const [gosiRate, setGosiRate] = useState<number | string>(companySettings?.gosiEmployeePercent ?? 11);
  
  // Geofence & Location State
  const [companyLat, setCompanyLat] = useState<number | string>(companySettings?.companyLat ?? 30.0444);
  const [companyLng, setCompanyLng] = useState<number | string>(companySettings?.companyLng ?? 31.2357);
  const [allowedRadius, setAllowedRadius] = useState<number | string>(companySettings?.allowedRadiusMeters ?? 50);
  const [companyAddress, setCompanyAddress] = useState(companySettings?.companyAddress || 'المقر الرئيسي للشركة');
  const [enableGeofence, setEnableGeofence] = useState<boolean>(companySettings?.enableGeofenceAttendance ?? true);
  const [allowOutsideWarning, setAllowOutsideWarning] = useState<boolean>(companySettings?.allowOutsideGeofenceWithWarning ?? false);

  // Attendance, Shifts & Overtime Rules State (Configurable)
  const resolvedRules = resolveAttendanceSettings(companySettings);
  const [checkInGraceMinutes, setCheckInGraceMinutes] = useState<number>(resolvedRules.checkInGraceMinutes);
  const [earlyLeaveGraceMinutes, setEarlyLeaveGraceMinutes] = useState<number>(resolvedRules.earlyLeaveGraceMinutes);
  const [delayCalculationMode, setDelayCalculationMode] = useState<'from_shift_start' | 'after_grace'>(
    resolvedRules.delayCalculationMode
  );
  const [duplicatePunchWindowMinutes, setDuplicatePunchWindowMinutes] = useState<number>(
    resolvedRules.duplicatePunchWindowMinutes
  );
  const [halfDayMode, setHalfDayMode] = useState<'less_than_half_shift' | 'delay_plus_early_threshold'>(
    resolvedRules.halfDayMode
  );
  const [halfDayDelayThresholdMinutes, setHalfDayDelayThresholdMinutes] = useState<number>(
    resolvedRules.halfDayDelayThresholdMinutes
  );
  const [overtimeMinMinutes, setOvertimeMinMinutes] = useState<number>(resolvedRules.overtimeMinMinutes);
  const [overtimeRoundingMinutes, setOvertimeRoundingMinutes] = useState<0 | 15 | 30>(
    resolvedRules.overtimeRoundingMinutes
  );
  const [requireFullShiftForOvertime, setRequireFullShiftForOvertime] = useState<boolean>(
    resolvedRules.requireFullShiftForOvertime
  );
  const [largeOvertimeAlertHours, setLargeOvertimeAlertHours] = useState<number>(
    resolvedRules.largeOvertimeAlertHours
  );
  const [autoCreditUnreviewedLargeOvertime, setAutoCreditUnreviewedLargeOvertime] = useState<boolean>(
    resolvedRules.autoCreditUnreviewedLargeOvertime
  );
  const [fridayOvertimeMode, setFridayOvertimeMode] = useState<
    'all_hours_friday_ot' | 'split_8h_plus_4h' | 'day_plus_ot'
  >(resolvedRules.fridayOvertimeMode);
  const [fridayBaseHours, setFridayBaseHours] = useState<number>(resolvedRules.fridayBaseHours);
  const [fridayOvertimeRate, setFridayOvertimeRate] = useState<number>(resolvedRules.fridayOvertimeRate);
  const [fridayFlatRate, setFridayFlatRate] = useState<number>(resolvedRules.fridayFlatRate);
  const [fridayNightSplitAtMidnight, setFridayNightSplitAtMidnight] = useState<boolean>(
    resolvedRules.fridayNightSplitAtMidnight
  );
  const [shift3FridayRule, setShift3FridayRule] = useState<
    'review' | 'allow_friday_1' | 'allow_friday_2' | 'disallow'
  >(resolvedRules.shift3FridayRule);
  const [defaultAnchorWeekDate, setDefaultAnchorWeekDate] = useState<string>(
    resolvedRules.defaultAnchorWeekDate
  );
  const [nightStartHour, setNightStartHour] = useState<number>(resolvedRules.nightStartHour);
  const [nightEndHour, setNightEndHour] = useState<number>(resolvedRules.nightEndHour);

  const [isLocatingHQ, setIsLocatingHQ] = useState(false);
  const [locateSuccess, setLocateSuccess] = useState<string | null>(null);
  const [locateError, setLocateError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (companySettings) {
      setCompanyName(companySettings.companyName || '');
      setTaxNumber(companySettings.taxNumber || '');
      setCrNumber(companySettings.commercialRecord || '');
      setLogoUrl(companySettings.logoUrl || '');
      setGosiRate(companySettings.gosiEmployeePercent ?? 11);
      setCompanyLat(companySettings.companyLat ?? 30.0444);
      setCompanyLng(companySettings.companyLng ?? 31.2357);
      setAllowedRadius(companySettings.allowedRadiusMeters ?? 50);
      setCompanyAddress(companySettings.companyAddress || 'المقر الرئيسي للشركة');
      setEnableGeofence(companySettings.enableGeofenceAttendance ?? true);
      setAllowOutsideWarning(companySettings.allowOutsideGeofenceWithWarning ?? false);

      const nextRules = resolveAttendanceSettings(companySettings);
      setCheckInGraceMinutes(nextRules.checkInGraceMinutes);
      setEarlyLeaveGraceMinutes(nextRules.earlyLeaveGraceMinutes);
      setDelayCalculationMode(nextRules.delayCalculationMode);
      setDuplicatePunchWindowMinutes(nextRules.duplicatePunchWindowMinutes);
      setHalfDayMode(nextRules.halfDayMode);
      setHalfDayDelayThresholdMinutes(nextRules.halfDayDelayThresholdMinutes);
      setOvertimeMinMinutes(nextRules.overtimeMinMinutes);
      setOvertimeRoundingMinutes(nextRules.overtimeRoundingMinutes);
      setRequireFullShiftForOvertime(nextRules.requireFullShiftForOvertime);
      setLargeOvertimeAlertHours(nextRules.largeOvertimeAlertHours);
      setAutoCreditUnreviewedLargeOvertime(nextRules.autoCreditUnreviewedLargeOvertime);
      setFridayOvertimeMode(nextRules.fridayOvertimeMode);
      setFridayBaseHours(nextRules.fridayBaseHours);
      setFridayOvertimeRate(nextRules.fridayOvertimeRate);
      setFridayFlatRate(nextRules.fridayFlatRate);
      setFridayNightSplitAtMidnight(nextRules.fridayNightSplitAtMidnight);
      setShift3FridayRule(nextRules.shift3FridayRule);
      setDefaultAnchorWeekDate(nextRules.defaultAnchorWeekDate);
      setNightStartHour(nextRules.nightStartHour);
      setNightEndHour(nextRules.nightEndHour);
    }
  }, [companySettings]);

  const handleCaptureCurrentLocation = async () => {
    setIsLocatingHQ(true);
    setLocateError(null);
    setLocateSuccess(null);

    const res = await getCurrentUserLocation(15000);
    setIsLocatingHQ(false);

    if (res.success && res.location) {
      const lat = Math.round(res.location.latitude * 100000) / 100000;
      const lng = Math.round(res.location.longitude * 100000) / 100000;
      setCompanyLat(lat);
      setCompanyLng(lng);
      setLocateSuccess(`تم التقاط إحداثيات موقعك الحالي بنجاح (دقة: ±${res.location.accuracy} متر)!`);
      setTimeout(() => setLocateSuccess(null), 4000);
    } else {
      setLocateError(res.error || 'تعذر تحديد الموقع الجغرافي. يرجى تفعيل الـ GPS في المتصفح.');
      setTimeout(() => setLocateError(null), 6000);
    }
  };

  const handleCopyMobileLink = () => {
    const mobileUrl = `${window.location.origin}${window.location.pathname}#mobile`;
    navigator.clipboard.writeText(mobileUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 3 * 1024 * 1024) {
        alert('حجم الصورة كبير جداً، يرجى اختيار صورة أقل من 3 ميجابايت.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setLogoUrl(reader.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveLogo = (e: React.MouseEvent) => {
    e.stopPropagation();
    setLogoUrl('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedSettings: CompanySettings = {
      companyName: companyName || 'شركة جديدة',
      taxNumber: taxNumber || '',
      commercialRecord: crNumber || '',
      overtimeRateMultiplier: companySettings?.overtimeRateMultiplier || 1.5,
      gosiEmployeePercent: typeof gosiRate === 'number' ? gosiRate : Number(gosiRate) || 11,
      enableSmartGuard: companySettings?.enableSmartGuard ?? true,
      currencySymbol: currencySymbol || 'ج.م',
      workDaysPerMonth: companySettings?.workDaysPerMonth || 30,
      logoUrl: logoUrl || undefined,
      companyLat: typeof companyLat === 'number' ? companyLat : Number(companyLat) || 30.0444,
      companyLng: typeof companyLng === 'number' ? companyLng : Number(companyLng) || 31.2357,
      allowedRadiusMeters: typeof allowedRadius === 'number' ? allowedRadius : Number(allowedRadius) || 50,
      companyAddress: companyAddress || 'المقر الرئيسي للشركة',
      enableGeofenceAttendance: enableGeofence,
      allowOutsideGeofenceWithWarning: allowOutsideWarning,
      checkInGraceMinutes: Math.max(0, Number(checkInGraceMinutes) || 0),
      earlyLeaveGraceMinutes: Math.max(0, Number(earlyLeaveGraceMinutes) || 0),
      delayCalculationMode,
      duplicatePunchWindowMinutes: Math.max(1, Number(duplicatePunchWindowMinutes) || 5),
      halfDayMode,
      halfDayDelayThresholdMinutes: Math.max(15, Number(halfDayDelayThresholdMinutes) || 120),
      overtimeMinMinutes: Math.max(0, Number(overtimeMinMinutes) || 0),
      overtimeRoundingMinutes,
      requireFullShiftForOvertime,
      largeOvertimeAlertHours: Math.max(1, Number(largeOvertimeAlertHours) || 4),
      autoCreditUnreviewedLargeOvertime,
      fridayOvertimeMode,
      fridayBaseHours: Math.max(0, Number(fridayBaseHours) || 0),
      fridayOvertimeRate: Math.max(0.5, Number(fridayOvertimeRate) || 2),
      fridayFlatRate: Math.max(0, Number(fridayFlatRate) || 0),
      fridayNightSplitAtMidnight,
      shift3FridayRule,
      defaultAnchorWeekDate: defaultAnchorWeekDate || '2026-01-03',
      nightStartHour: Math.max(0, Math.min(23, Number(nightStartHour) || 20)),
      nightEndHour: Math.max(0, Math.min(23, Number(nightEndHour) || 6)),
    };

    if (onUpdateCompanySettings) {
      onUpdateCompanySettings(updatedSettings);
    }

    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-6 h-6 text-blue-600" />
            <span>إعدادات النظام والسياسات العامة</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            تهيئة بيانات المنشأة، عملة الحسابات، النطاق الجغرافي لحضور الموبايل (GPS)، والسياسات العامة.
          </p>
        </div>

        <button
          onClick={handleSave}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow-sm flex items-center gap-2 shadow-blue-500/20 cursor-pointer"
        >
          {savedSuccess ? (
            <>
              <Check className="w-4 h-4 text-emerald-300" />
              <span>تم حفظ الإعدادات بنجاح!</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>حفظ التعديلات والسياسات</span>
            </>
          )}
        </button>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        {/* Company Legal Information */}
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-700">
            <Building2 className="w-5 h-5 text-blue-600" />
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
              بيانات المنشأة والهوية الرسمية
            </h3>
          </div>

          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row items-center gap-4 py-4 border-b border-slate-100 dark:border-slate-700">
              <div className="w-24 h-24 rounded-2xl bg-slate-50 dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center overflow-hidden relative group">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="شعار الشركة"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-1.5"
                  />
                ) : (
                  <div className="text-center p-2 text-slate-400">
                    <Building2 className="w-8 h-8 mx-auto mb-1 opacity-50 text-blue-500" />
                    <span className="text-[9px] font-bold block">شعار الشركة</span>
                  </div>
                )}
                <input
                  type="file"
                  onChange={handleLogoUpload}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  accept="image/*"
                  title="اختر صورة شعار المنشأة"
                />
              </div>

              <div className="space-y-1.5 text-center sm:text-right flex-1">
                <div className="flex items-center gap-2 justify-center sm:justify-start">
                  <label className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 font-bold text-xs hover:bg-blue-100 cursor-pointer flex items-center gap-1.5 transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{logoUrl ? 'تغيير الشعار' : 'رفع شعار المنشأة'}</span>
                    <input
                      type="file"
                      onChange={handleLogoUpload}
                      className="hidden"
                      accept="image/*"
                    />
                  </label>

                  {logoUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 hover:bg-rose-100 font-bold text-xs flex items-center gap-1 cursor-pointer"
                      title="حذف الشعار"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-400">
                  يظهر الشعار في أعلى الشهادات التدريبية المعتمدة ومسيرات الرواتب والتقارير الرسمية (PNG / JPG / SVG).
                </p>
              </div>
            </div>
            
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">اسم المنشأة / الشركة</label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="أدخل اسم المنشأة أو الشركة..."
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">الرقم الضريبي (VAT Number)</label>
              <input
                type="text"
                value={taxNumber}
                onChange={(e) => setTaxNumber(e.target.value)}
                placeholder="أدخل الرقم الضريبي..."
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">رقم السجل التجاري (CR)</label>
              <input
                type="text"
                value={crNumber}
                onChange={(e) => setCrNumber(e.target.value)}
                placeholder="أدخل رقم السجل التجاري..."
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
          </div>
        </div>

        {/* GPS Geofencing & Mobile Attendance Settings (NEW HR ADMIN MODULE) */}
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700">
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-indigo-600" />
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                النطاق الجغرافي وحضور الموبايل (GPS Geofencing)
              </h3>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 font-bold text-[10px]">
              موبايل GPS
            </span>
          </div>

          <div className="space-y-3.5">
            <div className="flex items-center justify-between p-3 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">تفعيل الحضور الجغرافي عبر الموبايل</span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">السماح للموظفين بتسجيل الحضور والانصراف من هواتفهم داخل نطاق المقر</span>
              </div>
              <button
                type="button"
                onClick={() => setEnableGeofence(!enableGeofence)}
                className={`w-10 h-5 rounded-full transition-colors relative p-0.5 cursor-pointer ${
                  enableGeofence ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    enableGeofence ? 'translate-x-0' : '-translate-x-5'
                  }`}
                />
              </button>
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">اسم أو وصف المقر المعتمد</label>
              <input
                type="text"
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                placeholder="مثال: المقر الرئيسي - التجمع الخامس / مدينة نصر..."
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
              />
            </div>

            {/* Coordinates Inputs with Auto Capture Button */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-bold text-slate-700 dark:text-slate-300 block text-xs">إحداثيات المقر (Latitude / Longitude)</label>
                <button
                  type="button"
                  onClick={handleCaptureCurrentLocation}
                  disabled={isLocatingHQ}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10px] flex items-center gap-1 shadow-sm transition-all disabled:opacity-50 cursor-pointer active:scale-95"
                  title="التقاط الإحداثيات الجغرافية لموقعك الحالي الآن"
                >
                  <Navigation className={`w-3 h-3 ${isLocatingHQ ? 'animate-spin' : ''}`} />
                  <span>{isLocatingHQ ? 'جاري الالتقاط...' : '📍 تحديد موقعي الحالي كمقر للشركة'}</span>
                </button>
              </div>

              {locateSuccess && (
                <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>{locateSuccess}</span>
                </div>
              )}

              {locateError && (
                <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{locateError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5 font-bold">خط العرض (Latitude)</span>
                  <input
                    type="number"
                    step="0.000001"
                    value={companyLat}
                    onChange={(e) => setCompanyLat(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="30.0444"
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold text-xs"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block mb-0.5 font-bold">خط الطول (Longitude)</span>
                  <input
                    type="number"
                    step="0.000001"
                    value={companyLng}
                    onChange={(e) => setCompanyLng(e.target.value === '' ? '' : Number(e.target.value))}
                    placeholder="31.2357"
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Allowed Radius Settings & Presets */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700 dark:text-slate-300 block text-xs">
                  نصف القطر المسموح به (Geofence Radius): <span className="text-indigo-600 dark:text-indigo-400 font-mono font-extrabold">{allowedRadius} متراً</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min="20"
                  max="1000"
                  step="10"
                  value={Number(allowedRadius) || 50}
                  onChange={(e) => setAllowedRadius(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
                <input
                  type="number"
                  min="10"
                  max="5000"
                  value={allowedRadius}
                  onChange={(e) => setAllowedRadius(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-20 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono font-bold text-center text-xs"
                />
              </div>

              {/* Quick Presets */}
              <div className="flex items-center gap-1.5 mt-2">
                <span className="text-[10px] text-slate-400 font-bold">خيارات سريعة:</span>
                {[30, 50, 100, 200, 500].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAllowedRadius(r)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold font-mono transition-colors ${
                      Number(allowedRadius) === r
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {r}م
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Actions: Share Mobile Link & Launch Mobile Portal */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleCopyMobileLink}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'تم نسخ رابط الموبايل!' : 'نسخ رابط صفحة الموبايل للموظفين'}</span>
              </button>

              {onOpenMobilePortal && (
                <button
                  type="button"
                  onClick={onOpenMobilePortal}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer border border-indigo-200 dark:border-indigo-800"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>فتح واجهة الموظف للمعاينة</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Financial & Currency Settings */}
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-700">
            <DollarSign className="w-5 h-5 text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
              إعدادات العملات والخصومات والتأمينات
            </h3>
          </div>

          <div className="space-y-3">
            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">رمز العملة المستخدمة في الميزانية</label>
              <select
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold cursor-not-allowed"
                disabled
              >
                <option value="ج.م">جنيه مصري (ج.م)</option>
              </select>
            </div>

            <div>
              <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">نسبة خصم التأمينات الاجتماعية للموظف (%)</label>
              <input
                type="number"
                step="0.01"
                value={gosiRate}
                onChange={(e) => setGosiRate(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="أدخل نسبة خصم التأمينات..."
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-red-500"
              />
            </div>
          </div>
        </div>

        {/* Theme & Display Options */}
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-700">
            <Moon className="w-5 h-5 text-purple-600" />
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
              المظهر وتجربة المستخدم
            </h3>
          </div>

          <div className="flex items-center justify-between p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-3">
              {darkMode ? <Moon className="w-5 h-5 text-amber-400" /> : <Sun className="w-5 h-5 text-amber-500" />}
              <div>
                <span className="font-bold text-slate-900 dark:text-white block">وضع الرؤية الليلي (Dark Mode)</span>
                <span className="text-[11px] text-slate-400">تفعيل خلفية مظلمة ومريحة للعين أثناء الاستخدام في المساء</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className={`w-12 h-6 rounded-full transition-colors relative p-1 ${
                darkMode ? 'bg-blue-600' : 'bg-slate-300'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  darkMode ? 'translate-x-0' : '-translate-x-6'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Attendance, Shifts Rotation, Half-Day & Overtime Rules */}
        <div className="md:col-span-2 p-6 rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-700">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-blue-600" />
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                سياسات الحضور والتأخير والنصف يوم والإضافي والجمعة والتدوير
              </h3>
            </div>
            <span className="px-2.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold text-[10px]">
              قواعد مرنة بالكامل
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Grace & Delays */}
            <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-3">
              <h4 className="font-extrabold text-xs text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>السماحات وحساب التأخير وتكرار البصمة</span>
              </h4>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  فترة سماح الدخول (دقائق)
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={checkInGraceMinutes}
                  onChange={(e) => setCheckInGraceMinutes(Number(e.target.value))}
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  طريقة حساب التأخير بعد تجاوز السماح
                </label>
                <select
                  value={delayCalculationMode}
                  onChange={(e) =>
                    setDelayCalculationMode(e.target.value as 'from_shift_start' | 'after_grace')
                  }
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                >
                  <option value="from_shift_start">التأخير من بداية الوردية الأصلية (الافتراضي)</option>
                  <option value="after_grace">التأخير بعد انتهاء فترة السماح فقط</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  فترة سماح الخروج المبكر (دقائق)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={earlyLeaveGraceMinutes}
                  onChange={(e) => setEarlyLeaveGraceMinutes(Number(e.target.value))}
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  نافذة دمج البصمات المكررة (أقل من X دقيقة)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={duplicatePunchWindowMinutes}
                  onChange={(e) => setDuplicatePunchWindowMinutes(Number(e.target.value))}
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                />
              </div>
            </div>

            {/* Half-day & Regular Overtime */}
            <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-3">
              <h4 className="font-extrabold text-xs text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>النصف يوم والإضافي للأيام العادية</span>
              </h4>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  شرط احتساب خصم نصف يوم
                </label>
                <select
                  value={halfDayMode}
                  onChange={(e) =>
                    setHalfDayMode(
                      e.target.value as 'less_than_half_shift' | 'delay_plus_early_threshold'
                    )
                  }
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                >
                  <option value="less_than_half_shift">إذا قلّت ساعات العمل الفعلية عن نصف الوردية</option>
                  <option value="delay_plus_early_threshold">إذا بلغ (التأخير + الانصراف المبكر) حد الدقائق</option>
                </select>
              </div>

              {halfDayMode === 'delay_plus_early_threshold' && (
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    حد التأخير + الانصراف لخصم نصف يوم (دقائق)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={480}
                    value={halfDayDelayThresholdMinutes}
                    onChange={(e) => setHalfDayDelayThresholdMinutes(Number(e.target.value))}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    أقل مدة للإضافي (د)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={overtimeMinMinutes}
                    onChange={(e) => setOvertimeMinMinutes(Number(e.target.value))}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    تقريب الإضافي
                  </label>
                  <select
                    value={overtimeRoundingMinutes}
                    onChange={(e) =>
                      setOvertimeRoundingMinutes(Number(e.target.value) as 0 | 15 | 30)
                    }
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  >
                    <option value={0}>دقيق (بدون تقريب)</option>
                    <option value={15}>أقرب 15 دقيقة</option>
                    <option value={30}>أقرب 30 دقيقة</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  تنبيه الإضافي الكبير (أكثر من X ساعات)
                </label>
                <input
                  type="number"
                  min={1}
                  max={16}
                  step={0.5}
                  value={largeOvertimeAlertHours}
                  onChange={(e) => setLargeOvertimeAlertHours(Number(e.target.value))}
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                />
              </div>

              <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={requireFullShiftForOvertime}
                  onChange={(e) => setRequireFullShiftForOvertime(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>اشتراط إكمال ساعات الوردية لاحتساب الإضافي</span>
              </label>

              <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCreditUnreviewedLargeOvertime}
                  onChange={(e) => setAutoCreditUnreviewedLargeOvertime(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>ترحيل الإضافي الكبير تلقائياً قبل اعتماد HR</span>
              </label>
            </div>

            {/* Friday Rules & Weekly Rotation */}
            <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-3">
              <h4 className="font-extrabold text-xs text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Radio className="w-4 h-4 text-purple-600" />
                <span>قواعد يوم الجمعة والتدوير الأسبوعي</span>
              </h4>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  سياسة احتساب عمل يوم الجمعة
                </label>
                <select
                  value={fridayOvertimeMode}
                  onChange={(e) =>
                    setFridayOvertimeMode(
                      e.target.value as 'all_hours_friday_ot' | 'split_8h_plus_4h' | 'day_plus_ot'
                    )
                  }
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                >
                  <option value="all_hours_friday_ot">كل ساعات الجمعة = ساعات إضافي جمعة (12 س)</option>
                  <option value="split_8h_plus_4h">8 ساعات أساسي + ما زاد إضافي جمعة (4 س)</option>
                  <option value="day_plus_ot">يوم عمل + إضافي لما زاد عن الساعات الأساسية</option>
                </select>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1.5">
                <label className="font-extrabold text-emerald-900 dark:text-emerald-200 block">
                  تسعيرة إضافي الجمعة ({currencySymbol} / يوم)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={fridayFlatRate === 0 ? '' : fridayFlatRate}
                  onChange={(e) => setFridayFlatRate(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="0 (مثال: 300)"
                  className="w-full p-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 font-black text-emerald-700 dark:text-emerald-300"
                />
                <p className="text-[10px] text-emerald-700 dark:text-emerald-400 leading-relaxed">
                  مبلغ ثابت لكل يوم جمعة يعمل فيه الموظف (بدون حساب ساعات أو مضاعفات). يظهر في عمود مستقل بجدول المرتبات. إذا كانت القيمة 0 أو فارغة لا يُضاف شيء.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    أساس الجمعة (س)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={12}
                    value={fridayBaseHours}
                    onChange={(e) => setFridayBaseHours(Number(e.target.value))}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    مضاعف الجمعة (للمرجع)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    step={0.25}
                    value={fridayOvertimeRate}
                    onChange={(e) => setFridayOvertimeRate(Number(e.target.value))}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  حكم عمل موظف الوردية 3 يوم الجمعة
                </label>
                <select
                  value={shift3FridayRule}
                  onChange={(e) =>
                    setShift3FridayRule(
                      e.target.value as 'review' | 'allow_friday_1' | 'allow_friday_2' | 'disallow'
                    )
                  }
                  className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                >
                  <option value="review">احتساب جمعة + تنبيه مراجعة HR (الافتراضي)</option>
                  <option value="allow_friday_1">مصرّح له بوردية الجمعة 1 (08:00 - 20:00)</option>
                  <option value="allow_friday_2">مصرّح له بوردية الجمعة 2 (20:00 - 08:00)</option>
                  <option value="disallow">غير مصرّح (تسجيل مخالفة للمراجعة)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    تاريخ الأسبوع المرجعي
                  </label>
                  <input
                    type="date"
                    value={defaultAnchorWeekDate}
                    onChange={(e) => setDefaultAnchorWeekDate(e.target.value)}
                    className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      بداية الليل
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={nightStartHour}
                      onChange={(e) => setNightStartHour(Number(e.target.value))}
                      className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      نهاية الليل
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={nightEndHour}
                      onChange={(e) => setNightEndHour(Number(e.target.value))}
                      className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold"
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={fridayNightSplitAtMidnight}
                  onChange={(e) => setFridayNightSplitAtMidnight(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>تقسيم وردية جمعة 2 بعد منتصف الليل (00:00) على يوم السبت</span>
              </label>
            </div>
          </div>
        </div>
      </form>

      {/* System Creators / Credits */}
      <div className="mt-12 flex flex-col items-center justify-center p-6 bg-gradient-to-r from-blue-50/50 to-indigo-50/50 dark:from-slate-800/50 dark:to-slate-800/50 rounded-3xl border border-blue-100/50 dark:border-slate-700/50 shadow-sm text-center">
         <span className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-4 block tracking-wider">تم تصميم وتطوير النظام بواسطة</span>
         <div className="flex items-center justify-center gap-8 md:gap-16">
            <div className="flex flex-col items-center">
               <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-blue-500 to-indigo-600 p-[2px] shadow-md shadow-blue-500/20 mb-3">
                  <div className="w-full h-full rounded-full bg-white dark:bg-slate-900 flex items-center justify-center border-2 border-white dark:border-slate-800 overflow-hidden">
                     <span className="font-extrabold text-blue-600 dark:text-blue-400 text-lg">AB</span>
                  </div>
               </div>
               <span className="font-extrabold text-slate-800 dark:text-slate-200 text-sm">أحمد بيومي</span>
               <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-1">مؤسس ومهندس النظام</span>
            </div>
            
            <div className="flex flex-col items-center">
               <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-600 p-[2px] shadow-md shadow-emerald-500/20 mb-3">
                  <div className="w-full h-full rounded-full bg-white dark:bg-slate-900 flex items-center justify-center border-2 border-white dark:border-slate-800 overflow-hidden">
                     <span className="font-extrabold text-emerald-600 dark:text-emerald-400 text-lg">AK</span>
                  </div>
               </div>
               <span className="font-extrabold text-slate-800 dark:text-slate-200 text-sm">احمد الخطيب</span>
               <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-1">المطور ومهندس البرمجيات</span>
            </div>
         </div>
      </div>
    </div>
  );
};

