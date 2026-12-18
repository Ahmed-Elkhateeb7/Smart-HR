import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
  Clock,
  Info,
} from 'lucide-react';
import { AttendanceAuditAnomaly, AttendanceAuditResult } from '../types';

interface AttendanceAiAuditPanelProps {
  result: AttendanceAuditResult | null;
  isLoading: boolean;
  error: string | null;
  appliedFixIds: string[];
  onRetry: () => void;
  onApplyFix: (anomaly: AttendanceAuditAnomaly) => void;
  compact?: boolean;
}

const CATEGORY_LABELS: Record<string, string> = {
  back_to_back: 'تبديل وردية متصل',
  cross_midnight: 'وردية عابرة لمنتصف الليل',
  duplicate_punches: 'بصمات مكررة',
  missing_punch: 'نقص بصمة',
  shift_mismatch: 'تعارض وردية',
  abnormal_hours: 'ساعات غير طبيعية',
  large_overtime: 'إضافي كبير',
  friday_rule: 'قاعدة الجمعة',
  other: 'ملاحظة تدقيق',
};

export const AttendanceAiAuditPanel: React.FC<AttendanceAiAuditPanelProps> = ({
  result,
  isLoading,
  error,
  appliedFixIds,
  onRetry,
  onApplyFix,
  compact = false,
}) => {
  return (
    <div
      className={`rounded-2xl border border-indigo-200 dark:border-indigo-900/70 bg-gradient-to-br from-indigo-50/80 via-white to-violet-50/70 dark:from-indigo-950/35 dark:via-slate-900 dark:to-violet-950/30 ${
        compact ? 'p-3.5 space-y-3' : 'p-4 space-y-4'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-xs">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>المراجعة الذكية لحركات البصمة</span>
              {result && !isLoading && (
                <>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      result.auditSource === 'local'
                        ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                        : 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
                    }`}
                  >
                    {result.auditSource === 'local' ? 'فحص محلي فوري' : 'مدقق Gemini الذكي'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      result.overall_health === 'clean'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                        : result.overall_health === 'issues_found'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {result.overall_health === 'clean'
                      ? 'سليم بالكامل'
                      : result.overall_health === 'issues_found'
                      ? 'توجد حالات تحتاج تصحيح'
                      : 'توجد ملاحظات للمراجعة'}
                  </span>
                </>
              )}
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              تدقيق تلقائي للورديات الليلية، التبديل المتصل (Back-to-Back)، التكرار، ونقص البصمات
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onRetry}
          disabled={isLoading}
          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>جارٍ التدقيق...</span>
            </>
          ) : (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{result ? 'إعادة التدقيق الذكي' : 'تشغيل التدقيق'}</span>
            </>
          )}
        </button>
      </div>

      {/* Loading state */}
      {isLoading && !result && (
        <div className="flex items-center gap-3 p-3.5 rounded-xl bg-white/80 dark:bg-slate-800/70 border border-indigo-100 dark:border-indigo-900/50 text-xs text-indigo-800 dark:text-indigo-200 font-bold">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
          <span>جارٍ فحص تسلسل بصمات الموظفين واكتشاف أي تعارضات أو ورديات متصلة أو أخطاء خفية...</span>
        </div>
      )}

      {isLoading && result && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-900/50 text-[11px] text-indigo-700 dark:text-indigo-300 font-semibold">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>تم عرض الفحص المحلي الفوري — جارٍ التحقق من توفر تدقيق Gemini الإضافي...</span>
        </div>
      )}

      {/* Error state */}
      {!isLoading && error && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">{error}</p>
            <p className="text-[11px] opacity-80">
              تم حفظ نتائج المحرك الحسابي الدقيق (شاملاً معالجة الورديات المتصلة والعابرة لمنتصف الليل).
            </p>
          </div>
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="space-y-3">
          {/* Summary */}
          <div className="p-3 rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 text-xs text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
            {result.audit_summary}
          </div>

          {/* Key insights */}
          {result.key_insights && result.key_insights.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {result.key_insights.map((insight, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-100/70 dark:bg-indigo-950/70 text-indigo-900 dark:text-indigo-200 text-[11px] font-semibold"
                >
                  <Info className="w-3 h-3 shrink-0" />
                  <span>{insight}</span>
                </span>
              ))}
            </div>
          )}

          {/* Anomalies list */}
          {result.anomalies.length === 0 ? (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>ممتاز! لم يُرصد أي خطأ منطقي أو تعارض خفي في حركات البصمة المفحوصة.</span>
            </div>
          ) : (
            <div className={`space-y-2.5 overflow-y-auto ${compact ? 'max-h-56' : 'max-h-96'} pl-1`}>
              {result.anomalies.map((item) => {
                const isApplied = appliedFixIds.includes(item.id);
                const severityStyle =
                  item.severity === 'critical'
                    ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30'
                    : item.severity === 'warning'
                    ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25'
                    : 'border-blue-200 dark:border-blue-900/70 bg-blue-50/60 dark:bg-blue-950/25';

                const badgeStyle =
                  item.severity === 'critical'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
                    : item.severity === 'warning'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                    : 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200';

                return (
                  <div
                    key={item.id}
                    className={`p-3 rounded-xl border text-xs space-y-2 ${severityStyle}`}
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-extrabold text-slate-900 dark:text-white">
                            {item.title}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeStyle}`}>
                            {CATEGORY_LABELS[item.category] || 'ملاحظة'}
                          </span>
                        </div>
                        <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {item.employee_name} (كود: {item.employee_code}) · {item.date}
                        </p>
                      </div>

                      {item.can_auto_fix && item.fix_patch && (
                        <button
                          type="button"
                          disabled={isApplied}
                          onClick={() => onApplyFix(item)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                            isApplied
                              ? 'bg-emerald-600 text-white cursor-default'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                          }`}
                        >
                          {isApplied ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>تم التصحيح</span>
                            </>
                          ) : (
                            <>
                              <Wrench className="w-3.5 h-3.5" />
                              <span>تطبيق التصحيح</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {item.raw_punches_summary && (
                      <div className="flex items-center gap-1.5 text-[11px] font-mono bg-white/80 dark:bg-slate-900/60 px-2.5 py-1 rounded-lg border border-slate-200/70 dark:border-slate-700/60 text-slate-700 dark:text-slate-300 overflow-x-auto">
                        <Clock className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span>{item.raw_punches_summary}</span>
                      </div>
                    )}

                    <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                      {item.explanation}
                    </p>

                    <div className="flex items-start gap-1.5 text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
                      <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                      <span>التوصية: {item.suggested_action}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
