import React, { useState, useRef } from 'react';
import {
  FileSearch,
  Sparkles,
  Upload,
  FileText,
  Trash2,
  Plus,
  X,
  Briefcase,
  Building2,
  Clock,
  GraduationCap,
  CheckCircle2,
  AlertTriangle,
  Mail,
  Phone,
  Award,
  Code2,
  Copy,
  Check,
  Download,
  FileSpreadsheet,
  Loader2,
  Users,
  TrendingUp
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { CvAnalysisResult } from '../types';

interface UploadedCvFile {
  id: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
  extension: 'PDF' | 'DOCX' | 'TXT';
  base64Data: string;
}

const MAX_FILES_PER_BATCH = 50;
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(`تعذر قراءة الملف: ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const CvAnalyzerView: React.FC = () => {
  // Job Description Builder State
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [requirementInput, setRequirementInput] = useState('');
  const [requirements, setRequirements] = useState<string[]>([]);

  // CV Files State
  const [uploadedFiles, setUploadedFiles] = useState<UploadedCvFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Analysis & Result State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<CvAnalysisResult | null>(null);
  const [resultViewMode, setResultViewMode] = useState<'cards' | 'json'>('cards');
  const [copiedJson, setCopiedJson] = useState(false);

  const handleAddRequirement = () => {
    const trimmed = requirementInput.trim();
    if (!trimmed) return;
    if (requirements.includes(trimmed)) {
      setRequirementInput('');
      return;
    }
    setRequirements((prev) => [...prev, trimmed]);
    setRequirementInput('');
  };

  const handleRemoveRequirement = (index: number) => {
    setRequirements((prev) => prev.filter((_, idx) => idx !== index));
  };

  const processSelectedFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorMessage(null);

    const incoming = Array.from(fileList);
    const errors: string[] = [];
    const added: UploadedCvFile[] = [];

    for (const file of incoming) {
      if (uploadedFiles.length + added.length >= MAX_FILES_PER_BATCH) {
        errors.push(`الحد الأقصى للدفعة الواحدة هو ${MAX_FILES_PER_BATCH} سيرة ذاتية.`);
        break;
      }

      const lower = file.name.toLowerCase();
      let ext: 'PDF' | 'DOCX' | 'TXT' | null = null;
      if (lower.endsWith('.pdf') || file.type === 'application/pdf') ext = 'PDF';
      else if (
        lower.endsWith('.docx') ||
        file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ) {
        ext = 'DOCX';
      } else if (lower.endsWith('.txt') || file.type === 'text/plain') {
        ext = 'TXT';
      }

      if (!ext) {
        errors.push(`تم تجاهل "${file.name}": الصيغ المدعومة فقط هي PDF و DOCX و TXT.`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        errors.push(`الملف "${file.name}" يتجاوز الحجم الأقصى المسموح (15 MB).`);
        continue;
      }

      const duplicate = uploadedFiles.some(
        (existing) => existing.fileName === file.name && existing.sizeBytes === file.size
      );
      if (duplicate) {
        continue;
      }

      try {
        const base64Data = await readFileAsBase64(file);
        added.push({
          id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          sizeBytes: file.size,
          mimeType:
            file.type ||
            (ext === 'PDF'
              ? 'application/pdf'
              : ext === 'DOCX'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'text/plain'),
          extension: ext,
          base64Data,
        });
      } catch {
        errors.push(`تعذر قراءة الملف "${file.name}".`);
      }
    }

    if (added.length > 0) {
      setUploadedFiles((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setErrorMessage(errors.join(' '));
    }
  };

  const handleRemoveFile = (id: string) => {
    setUploadedFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleClearFiles = () => {
    setUploadedFiles([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleStartAnalysis = async () => {
    setErrorMessage(null);

    if (!jobTitle.trim() && !jobDescription.trim() && requirements.length === 0) {
      setErrorMessage('يرجى إدخال المسمى الوظيفي أو الوصف الوظيفي أو إضافة متطلبات أساسية قبل البدء.');
      return;
    }

    if (uploadedFiles.length === 0) {
      setErrorMessage('يرجى رفع ملف سيرة ذاتية واحد على الأقل (PDF أو DOCX أو TXT).');
      return;
    }

    setIsAnalyzing(true);
    try {
      const response = await fetch('/api/ai/analyze-cvs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobTitle: jobTitle.trim(),
          department: department.trim(),
          experienceYears: experienceYears.trim(),
          jobDescription: jobDescription.trim(),
          requirements,
          files: uploadedFiles.map((f) => ({
            candidateId: f.fileName,
            fileName: f.fileName,
            mimeType: f.mimeType,
            base64Data: f.base64Data,
          })),
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          data?.error || `فشل الخادم في معالجة الطلب (رمز الحالة ${response.status}).`
        );
      }

      if (!data || !Array.isArray(data.top_candidates)) {
        throw new Error('استجابة غير متوقعة من خدمة تحليل السير الذاتية.');
      }

      setAnalysisResult(data as CvAnalysisResult);
      setResultViewMode('cards');
    } catch (err: any) {
      setErrorMessage(err?.message || 'حدث خطأ أثناء فحص السير الذاتية. يرجى المحاولة مجدداً.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCopyJson = async () => {
    if (!analysisResult) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(analysisResult, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      setErrorMessage('تعذر نسخ JSON تلقائياً. يمكنك تحديد النص ونسخه من تبويب مخرجات JSON.');
    }
  };

  const handleDownloadJson = () => {
    if (!analysisResult) return;
    const blob = new Blob([JSON.stringify(analysisResult, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ats-top-candidates-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = () => {
    if (!analysisResult) return;
    const rows = analysisResult.top_candidates.map((c) => ({
      الترتيب: c.rank,
      'معرف الملف': c.candidate_id,
      'اسم المرشح': c.full_name,
      'البريد الإلكتروني': c.email,
      'رقم الهاتف': c.phone,
      'نسبة التوافق (%)': c.match_percentage,
      'أبرز نقاط القوة': c.key_strengths.join(' | '),
      'الفجوات / نقاط الضعف': c.gaps_or_weaknesses.join(' | '),
      'الملخص التنفيذي': c.ai_summary,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'أفضل المرشحين ATS');
    XLSX.writeFile(wb, `ats-top-candidates-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const getScoreTone = (score: number) => {
    if (score >= 85) {
      return {
        text: 'text-emerald-700 dark:text-emerald-400',
        bar: 'bg-emerald-600 dark:bg-emerald-500',
        surface: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60',
      };
    }
    if (score >= 70) {
      return {
        text: 'text-blue-700 dark:text-blue-400',
        bar: 'bg-blue-600 dark:bg-blue-500',
        surface: 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800/60',
      };
    }
    return {
      text: 'text-amber-700 dark:text-amber-400',
      bar: 'bg-amber-500',
      surface: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60',
    };
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Top Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-l from-indigo-700 via-blue-700 to-indigo-800 text-white p-6 md:p-7 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-100">
              <span>Senior Technical Recruiter &amp; ATS AI</span>
              <span aria-hidden="true">·</span>
              <span>تحليل ملفات PDF المباشر</span>
              <span aria-hidden="true">·</span>
              <span>فرز واختيار أفضل 10 مرشحين</span>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                <FileSearch className="w-5 h-5 text-white" />
              </div>
              <h1 className="text-xl md:text-2xl font-extrabold tracking-tight">
                نظام فرز وتحليل السير الذاتية (CVs ATS)
              </h1>
            </div>

            <p className="text-xs md:text-sm text-blue-100/95 leading-relaxed">
              قم بإدخال بيانات الوصف الوظيفي والمتطلبات بحرية تامة، ثم ارفع ملفات السير الذاتية (PDF)
              للمتقدمين؛ وسيقوم النظام بإجراء فحص موضوعي ومطابقة دقيقة لاختيار وترتيب أفضل 10 مرشحين
              وفق معايير ATS الاحترافية.
            </p>
          </div>

          <div className="shrink-0">
            <button
              id="start-ats-analysis-btn"
              type="button"
              onClick={handleStartAnalysis}
              disabled={isAnalyzing}
              className="w-full lg:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:bg-emerald-500/60 text-white font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري فحص وترتيب السير الذاتية...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>بدء الفرز واختيار أفضل 10 مرشحين</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Validation / API Error Banner */}
      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3.5 flex items-start justify-between gap-3 text-red-800 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5 text-sm">
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed font-medium">{errorMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="p-1 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-300 shrink-0"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Two-Column Input Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Card 1: Job Description & Requirements */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 shadow-xs space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 font-bold text-sm flex items-center justify-center shrink-0 tabular-nums">
              1
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                الوصف الوظيفي ومتطلبات العمل (إضافة حرة)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                حدد متطلباتك ومسؤوليات الوظيفة بحرية تامة لمطابقتها مع السير الذاتية
              </p>
            </div>
          </div>

          {/* 3-Column Job Metadata Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="ats-job-title"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                المسمى الوظيفي <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Briefcase className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="ats-job-title"
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="مثال: مهندس برمجيات"
                  className="w-full pr-9 pl-3 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ats-department"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                القسم / الإدارة
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="ats-department"
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="مثال: التقنية، المالية..."
                  className="w-full pr-9 pl-3 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ats-exp-years"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                سنوات الخبرة المطلوبة
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="ats-exp-years"
                  type="text"
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                  placeholder="مثال: 3-5 سنوات"
                  className="w-full pr-9 pl-3 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Job Description Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="ats-job-desc"
                className="text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                الوصف الوظيفي والمهام والمسؤوليات
              </label>
              <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                {jobDescription.length} حرف
              </span>
            </div>
            <textarea
              id="ats-job-desc"
              rows={5}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="اكتب أو الصق المهام والمسؤوليات اليومية المطلوبة من شاغل الوظيفة بالتفصيل..."
              className="w-full p-3.5 text-xs md:text-sm rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 resize-y leading-relaxed"
            />
          </div>

          {/* Free-add Requirements Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="ats-req-input"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>المتطلبات والمهارات الأساسية (إضافة حرة للبنود):</span>
              </label>
              <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                {requirements.length} متطلب مضاف
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                id="ats-req-input"
                type="text"
                value={requirementInput}
                onChange={(e) => setRequirementInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddRequirement();
                  }
                }}
                placeholder="أضف مهارة أو متطلب (مثال: إتقان React، شهادة PMP، لغة إنجليزية...)"
                className="flex-1 px-3.5 py-2.5 text-xs rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
              <button
                id="ats-add-req-btn"
                type="button"
                onClick={handleAddRequirement}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة</span>
              </button>
            </div>

            {requirements.length === 0 ? (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70 px-4 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                لم تقم بإضافة متطلبات محددة بعد. يمكنك إضافة أي مهارات تقنية أو لغات أو شهادات أعلاه.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 pt-1">
                {requirements.map((reqItem, idx) => (
                  <div
                    key={`${reqItem}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 text-xs font-medium"
                  >
                    <span>{reqItem}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRequirement(idx)}
                      className="p-0.5 rounded hover:bg-blue-200/70 dark:hover:bg-blue-800 text-blue-600 dark:text-blue-300"
                      aria-label={`حذف ${reqItem}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Card 2: Uploaded CV Files (PDF / DOCX / TXT) */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 shadow-xs space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 font-bold text-sm flex items-center justify-center shrink-0 tabular-nums">
                2
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  ملفات السير الذاتية المرفوعة (PDF)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {uploadedFiles.length} سيرة ذاتية مرفوعة وجاهزة للفرز
                </p>
              </div>
            </div>

            {uploadedFiles.length > 0 && (
              <button
                type="button"
                onClick={handleClearFiles}
                className="text-xs font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                مسح الكل
              </button>
            )}
          </div>

          {/* Drag & Drop Upload Zone */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              processSelectedFiles(e.dataTransfer.files);
            }}
            className={`rounded-2xl border-2 border-dashed p-7 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-blue-400 dark:hover:border-blue-500'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
              className="hidden"
              onChange={(e) => processSelectedFiles(e.target.files)}
            />

            <div className="w-12 h-12 rounded-2xl bg-blue-100/80 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-3">
              <Upload className="w-6 h-6" />
            </div>

            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              اضغط لاختيار أو سحب وإفلات ملفات السير الذاتية (PDF / DOCX)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed max-w-md mx-auto">
              يمكنك تحديد ملف واحد أو عشرات الملفات دفعة واحدة؛ سيقوم المحرك بقراءتها وفحصها آلياً.
            </p>
            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mt-3">
              يدعم صيغ PDF · DOCX · TXT (بحد أقصى 50 ملف)
            </p>
          </div>

          {/* Uploaded Files List OR Clean Empty State */}
          {uploadedFiles.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 p-7 text-center">
              <div className="w-11 h-11 rounded-xl bg-slate-200/70 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <FileText className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                لم يتم رفع أي ملفات حتى الآن.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                ارفع السير الذاتية الخاصة بالمتقدمين لشغل الوظيفة لبدء المقارنة والتحليل الفوري.
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {uploadedFiles.map((file, index) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-blue-600/10 text-blue-700 dark:text-blue-400 text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                        {file.fileName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {file.extension} · {formatFileSize(file.sizeBytes)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveFile(file.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors shrink-0 cursor-pointer"
                    aria-label={`حذف ${file.fileName}`}
                    title="إزالة الملف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Loading Progress State */}
      {isAnalyzing && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <Loader2 className="w-9 h-9 text-blue-600 dark:text-blue-400 animate-spin mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            جاري قراءة وتحليل {uploadedFiles.length} سيرة ذاتية ومطابقتها مع معايير ATS...
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            يتم الآن تقييم المهارات التقنية والشخصية، الخبرة العملية، والمؤهلات العلمية لكل متقدم
            ترتيباً تنازلياً لاستخلاص أفضل 10 مرشحين.
          </p>
        </section>
      )}

      {/* Results Section */}
      {analysisResult && !isAnalyzing && (
        <section className="space-y-5">
          {/* Summary Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  إجمالي السير الذاتية المحللة
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {analysisResult.total_analyzed}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  أفضل المرشحين المختارين
                </p>
                <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {analysisResult.top_candidates.length}
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Award className="w-5 h-5" />
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  أعلى نسبة توافق
                </p>
                <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                  {analysisResult.top_candidates[0]?.match_percentage ?? 0}%
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Toolbar: View Switcher & Exports */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start">
              <button
                type="button"
                onClick={() => setResultViewMode('cards')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  resultViewMode === 'cards'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                بطاقات الترتيب والتقييم ({analysisResult.top_candidates.length})
              </button>
              <button
                type="button"
                onClick={() => setResultViewMode('json')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  resultViewMode === 'json'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>مخرجات JSON القياسية</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                {copiedJson ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>تم نسخ JSON</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ JSON</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تنزيل JSON</span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>تصدير Excel</span>
              </button>
            </div>
          </div>

          {/* Ranked Candidates Cards View */}
          {resultViewMode === 'cards' ? (
            analysisResult.top_candidates.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                لم يتم العثور على مرشحين مطابقين في النتائج المُرجعة.
              </div>
            ) : (
              <div className="space-y-4">
                {analysisResult.top_candidates.map((candidate) => {
                  const tone = getScoreTone(candidate.match_percentage);
                  return (
                    <article
                      key={`${candidate.rank}-${candidate.candidate_id}`}
                      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-4"
                    >
                      {/* Header Row */}
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div className="w-11 h-11 rounded-xl bg-slate-900 dark:bg-slate-800 text-white font-extrabold text-sm flex items-center justify-center shrink-0 font-mono tabular-nums">
                            #{candidate.rank}
                          </div>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                                {candidate.full_name}
                              </h3>
                              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                                ({candidate.candidate_id})
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                              <span className="inline-flex items-center gap-1">
                                <Mail className="w-3.5 h-3.5 text-slate-400" />
                                <span dir="ltr">{candidate.email || 'غير متوفر'}</span>
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Phone className="w-3.5 h-3.5 text-slate-400" />
                                <span dir="ltr" className="tabular-nums">
                                  {candidate.phone || 'غير متوفر'}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Match Score Box */}
                        <div
                          className={`rounded-xl border px-4 py-2.5 min-w-[165px] shrink-0 ${tone.surface}`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              نسبة التوافق
                            </span>
                            <span className={`text-xl font-extrabold tabular-nums ${tone.text}`}>
                              {candidate.match_percentage}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-700 mt-1.5 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${tone.bar}`}
                              style={{ width: `${candidate.match_percentage}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* AI Summary */}
                      {candidate.ai_summary && (
                        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 px-4 py-3 text-xs md:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                          <span className="font-bold text-slate-900 dark:text-white ml-1.5">
                            ملخص التقييم:
                          </span>
                          {candidate.ai_summary}
                        </div>
                      )}

                      {/* Strengths vs Gaps */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-2">
                          <h4 className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                            أبرز نقاط القوة
                          </h4>
                          {candidate.key_strengths.length > 0 ? (
                            <ul className="space-y-1.5">
                              {candidate.key_strengths.map((strength, sIdx) => (
                                <li
                                  key={sIdx}
                                  className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                  <span>{strength}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              لا توجد نقاط قوة مسجلة.
                            </p>
                          )}
                        </div>

                        <div className="rounded-xl border border-amber-200/70 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 p-4 space-y-2">
                          <h4 className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
                            النقاط أو المهارات المفقودة
                          </h4>
                          {candidate.gaps_or_weaknesses.length > 0 ? (
                            <ul className="space-y-1.5">
                              {candidate.gaps_or_weaknesses.map((gap, gIdx) => (
                                <li
                                  key={gIdx}
                                  className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
                                >
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                  <span>{gap}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              لا توجد فجوات جوهرية مقارنة بالوصف الوظيفي.
                            </p>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : (
            /* Exact JSON Output View */
            <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4 md:p-5 overflow-x-auto">
              <pre
                dir="ltr"
                className="text-xs font-mono text-emerald-300 leading-relaxed whitespace-pre-wrap"
              >
                {JSON.stringify(analysisResult, null, 2)}
              </pre>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
