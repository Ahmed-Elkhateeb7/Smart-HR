import express, { Request, Response, NextFunction, Router } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import mammoth from 'mammoth';

// Lazy initializer for Gemini client (re-checks env in case secret is injected after cold start)
let aiInstance: GoogleGenAI | null = null;
let lastApiKey = '';

function getGemini(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return null;
  }
  if (!aiInstance || lastApiKey !== apiKey) {
    lastApiKey = apiKey;
    aiInstance = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiInstance;
}

export function jsonBodyErrorMiddleware(
  err: any,
  _req: Request,
  res: Response,
  next: NextFunction
) {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return res.status(413).json({
      error: 'حجم البيانات المرسلة كبير جداً للمعالجة في طلب واحد (413).',
    });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({
      error: 'صيغة البيانات المرسلة إلى الخادم غير صالحة (JSON غير مكتمل).',
    });
  }
  return next(err);
}

// Safe JSON body parser compatible with both Node/Express and Vercel Serverless (where req.body may be pre-parsed)
export function safeJsonBodyMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
      try {
        req.body = JSON.parse(req.body);
      } catch {
        return res.status(400).json({
          error: 'صيغة البيانات المرسلة إلى الخادم غير صالحة (JSON غير مكتمل).',
        });
      }
    } else if (Buffer.isBuffer(req.body)) {
      try {
        req.body = JSON.parse(req.body.toString('utf-8') || '{}');
      } catch {
        return res.status(400).json({
          error: 'صيغة البيانات المرسلة إلى الخادم غير صالحة (JSON غير مكتمل).',
        });
      }
    }
    return next();
  }

  return express.json({ limit: '50mb' })(req, res, next);
}

function calculateHaversineDistanceServer(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  if (isNaN(lat1) || isNaN(lon1) || isNaN(lat2) || isNaN(lon2)) return Infinity;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const radLat1 = toRad(lat1);
  const radLat2 = toRad(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(radLat1) * Math.cos(radLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(6371000 * c * 10) / 10;
}

interface UploadedCvPayload {
  candidateId?: string;
  fileName: string;
  mimeType?: string;
  base64Data: string;
}

export function createApiRouter(): Router {
  const router = Router();

  // Health Check Endpoint (never exposes secret values)
  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'smart-hr-api',
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-express',
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      timestamp: new Date().toISOString(),
    });
  });

  // AI Endpoint 1: Generate Job Description
  router.post('/ai/job-description', async (req, res) => {
    const { jobTitle = '', department = '', seniorityLevel = '', keySkills = '' } = req.body || {};

    const buildFastJobDescription = () => {
      const titleStr = jobTitle || 'مسمى وظيفي';
      const deptStr = department || 'الموارد البشرية والتطوير';
      const levelStr = seniorityLevel || 'متوسط الخبرة';
      const skillsList = keySkills
        ? keySkills.split(',').map((s: string) => s.trim()).filter(Boolean)
        : ['حل المشكلات', 'إدارة الوقت والأولويات', 'التواصل الفعال'];

      return {
        title: titleStr,
        summary: `توصيف وظيفي متكامل لمسمى ${titleStr} في قسم ${deptStr}. يختص هذا الدور بتنفيذ الخطط التشغيلية، ومتابعة الأداء اليومي، وتحقيق أعلى معايير الجودة والإنتاجية وفقاً لمتطلبات مستوى الخبرة (${levelStr}).`,
        responsibilities: [
          `التخطيط والتنفيذ المباشر لكافة الأعمال اليومية المتعلقة بـ ${titleStr}`,
          `المشاركة في وضع الخطط التشغيلية وتطوير آليات العمل بـ ${deptStr}`,
          'متابعة وتطبيق أعلى معايير الجودة والسلامة المهنية بالشركة',
          'إعداد والرفع بالتقارير الدورية والإحصائيات للإدارة المباشرة',
          'التنسيق والتكامل الفعال مع باقي الأقسام وفرق العمل ذات الصلة',
        ],
        requiredSkills: [
          'القدرة على التحليل السريع واتخاذ القرارات التشغيلية',
          'إتقان برامج الحاسوب والتطبيقات الحديثة ذات الصلة بالعمل',
          'العمل الجماعي والقدرة على تحمل ضغوط العمل',
          ...skillsList,
        ],
        kpis: [
          'نسبة إنجاز المهام المطلوبة في المواعيد المحددة (Target: 95%)',
          'معدل انخفاض الأخطاء التشغيلية وجودة المخرجات (Target: < 2%)',
          'معدل رضا الإدارة والعملاء الداخليين/الخارجيين (Target: 90%)',
          'مدى الالتزام بسياسات ولائحة العمل والتعليمات المباشرة',
        ],
        suggestedSalaryRange: '15,000 - 28,000 جنيه مصري',
      };
    };

    try {
      const ai = getGemini();

      if (!ai) {
        return res.json({ success: true, data: buildFastJobDescription() });
      }

      const prompt = `أنت خبير موارد بشرية متميز في إعداد التوصيف الوظيفي ومؤشرات الأداء KPI's باللغة العربية لسوق العمل المصري.
يرجى إنتاج توصيف وظيفي موجز ومباشر ومؤشرات أداء دقيقة بصيغة JSON حصرية للمسمى:
- المسمى الوظيفي: ${jobTitle}
- القسم: ${department || 'عام'}
- مستوى الخبرة: ${seniorityLevel || 'متوسط'}
- المهارات: ${keySkills || 'مهارات مهنية متميزة'}

أرجع JSON حصري بالهيكل التالي:
{
  "title": "${jobTitle || 'اسم الوظيفة'}",
  "summary": "ملخص الوظيفة في 2-3 جمل",
  "responsibilities": ["مهام 1", "مهام 2", "مهام 3", "مهام 4", "مهام 5"],
  "requiredSkills": ["مهارة 1", "مهارة 2", "مهارة 3", "مهارة 4"],
  "kpis": ["مؤشر أداء 1", "مؤشر أداء 2", "مؤشر أداء 3", "مؤشر أداء 4"],
  "suggestedSalaryRange": "نطاق الراتب بالجنيه المصري EGP (مثال: 18,000 - 30,000 جنيه مصري)"
}`;

      const fetchAiPromise = ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000));
      const result = await Promise.race([fetchAiPromise, timeoutPromise]);

      if (result && result.text) {
        const parsed = JSON.parse(result.text);
        return res.json({ success: true, data: parsed });
      }

      return res.json({ success: true, data: buildFastJobDescription() });
    } catch (error: any) {
      console.log('Fast fallback used for job description:', error?.message);
      return res.json({ success: true, data: buildFastJobDescription() });
    }
  });

  // AI Endpoint 2: Smart HR Assistant Chat
  router.post('/ai/chat', async (req, res) => {
    try {
      const { message, history } = req.body || {};
      const ai = getGemini();

      if (!ai) {
        return res.json({
          success: true,
          reply: `مرحباً بك! أنا مساعد Smart HR الذكي.
استجابة نموذجية: بالنسبة لسؤالك حول "${message}"، فإن سياسات الموارد البشرية ونظام العمل تدعو إلى مراجعة سجلات الحضور، واعتماد الساعات الإضافية وفق نسبة 1.5x للوقت الإضافي، والتأكد من توثيق العهد والمستندات قبل اعتماد مسير الرواتب.
(ملاحظة: يمكنك إضافة GEMINI_API_KEY للحصول على إجابات مخصصة ودقيقة لحظياً).`,
        });
      }

      const systemInstruction = `أنت "Smart HR Bot" المساعد الذكي لنظام Smart HR لإدارة الموارد البشرية.
تحدث باللغة العربية بأسلوب مهني وأنيق وواضح.
قم بمساعدة مدراء HR والأجوبة على استفسارات نظام العمل، الإجازات، مكافأة نهاية الخدمة، التأمينات الاجتماعية، وتدقيق ملفات الموظفين والرواتب.
حافظ على الإجابات منظمة باستخدام النقاط والرموز التعبيرية الخفيفة المناسبة.`;

      const chat = ai.chats.create({
        model: 'gemini-4-hydrogen',
        config: {
          systemInstruction,
        },
      });

      if (history && Array.isArray(history)) {
        for (const item of history) {
          if (item?.text) {
            await chat.sendMessage({ message: item.text });
          }
        }
      }

      const response = await chat.sendMessage({ message: message || 'مرحبا' });
      return res.json({ success: true, reply: response.text });
    } catch (error: any) {
      console.error('Error in HR Chat:', error);
      return res
        .status(500)
        .json({ success: false, error: 'حدث خطأ أثناء التواصل مع المساعد الذكي' });
    }
  });

  // AI Endpoint 3: Payroll Guard Smart Audit
  router.post('/ai/audit-payroll', async (req, res) => {
    try {
      const { employees = [], loans = [] } = req.body || {};
      const ai = getGemini();

      if (!ai) {
        const empCount = Array.isArray(employees) ? employees.length : 0;
        const loanCount = Array.isArray(loans) ? loans.length : 0;
        return res.json({
          success: true,
          auditSummary:
            empCount === 0
              ? 'لا يوجد بيانات للموظفين لفحصها حالياً.'
              : `تم فحص بيانات ${empCount} موظف بنجاح (وضع التجربة - بدون مفتاح API).`,
          alerts:
            empCount === 0
              ? []
              : [
                  {
                    id: 'al-1',
                    type: 'info',
                    title: 'إشعار فحص أولي',
                    description: `النظام يعمل في وضع التجربة. تم رصد ${loanCount} سلف قائمة ستعالج تلقائياً.`,
                    actionNeeded: 'مراجعة عامة',
                  },
                ],
        });
      }

      const prompt = `أنت خبير تدقيق رواتب وموارد بشرية (حارس المرتبات - Payroll Guard).
لديك قائمة الموظفين التالية وسجلاتهم:
الموظفون: ${JSON.stringify(Array.isArray(employees) ? employees.slice(0, 5) : [])}
السلف: ${JSON.stringify(loans)}

قم بتحليل هذه البيانات واكتشاف أي أخطاء أو مخاطر قبل اعتماد المرتبات (مثال: مستندات منتهية، سلف لم تُخصم، رواتب غير متوازنة).
أرجِع النتيجة بصيغة JSON باللغة العربية كالتالي:
{
  "auditSummary": "ملخص الفحص الذكي للرواتب",
  "alerts": [
    {
      "id": "معرف فريد",
      "type": "warning | danger | info",
      "title": "عنوان التنبيه",
      "description": "تفاصيل التنبيه",
      "actionNeeded": "الإجراء المطلوب"
    }
  ]
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const parsed = JSON.parse(response.text || '{}');
      return res.json({ success: true, ...parsed });
    } catch (error: any) {
      return res.status(500).json({ success: false, error: error.message });
    }
  });

  // AI Endpoint 4: Senior Technical Recruiter & ATS CV Analyzer (PDF / DOCX / TXT)
  router.post('/ai/analyze-cvs', async (req, res) => {
    try {
      const {
        jobTitle = '',
        department = '',
        experienceYears = '',
        jobDescription = '',
        requirements = [],
        files = [],
      } = req.body || {};

      if (!Array.isArray(files) || files.length === 0) {
        return res.status(400).json({
          error: 'يرجى رفع ملف سيرة ذاتية واحد على الأقل (PDF أو DOCX أو TXT) قبل بدء الفرز.',
        });
      }

      const reqList = Array.isArray(requirements)
        ? requirements.map((r: unknown) => String(r).trim()).filter(Boolean)
        : [];

      if (!String(jobTitle).trim() && !String(jobDescription).trim() && reqList.length === 0) {
        return res.status(400).json({
          error: 'يرجى إدخال المسمى الوظيفي أو الوصف الوظيفي أو المتطلبات الأساسية للمقارنة.',
        });
      }

      const ai = getGemini();
      if (!ai) {
        return res.status(503).json({
          error:
            'مفتاح GEMINI_API_KEY غير مُعرّف على الخادم. يرجى إضافته في إعدادات البيئة (Settings / Secrets أو Vercel Environment Variables) لتشغيل محرك فرز السير الذاتية.',
        });
      }

      const jobDescriptionText = [
        `المسمى الوظيفي: ${String(jobTitle).trim() || 'غير محدد'}`,
        department ? `القسم / الإدارة: ${String(department).trim()}` : null,
        experienceYears ? `سنوات الخبرة المطلوبة: ${String(experienceYears).trim()}` : null,
        jobDescription
          ? `الوصف الوظيفي والمهام والمسؤوليات:\n${String(jobDescription).trim()}`
          : null,
        reqList.length > 0
          ? `المتطلبات والمهارات الأساسية:\n${reqList.map((r, i) => `${i + 1}. ${r}`).join('\n')}`
          : null,
      ]
        .filter(Boolean)
        .join('\n\n');

      const promptHeader = `أنت مسؤول توظيف أول (Senior Technical Recruiter) وخبير في أنظمة تتبع المتقدمين (ATS). مهمتك هي إجراء تحليل دقيق للسير الذاتية المرفوعة، ومقارنتها بالوصف الوظيفي، ثم اختيار وتحديد أفضل 10 مرشحين بناءً على تقييم موضوعي وشامل.

1. البيانات المدخلة:
الوصف الوظيفي ومتطلبات العمل:
${jobDescriptionText}

بيانات السير الذاتية للمتقدمين مرفقة أدناه بالترتيب (مع معرف الملف candidate_id لكل مرشح):

2. معايير التقييم والفرز:
- مطابقة المهارات (Skills Match): تقييم مدى توافق المهارات التقنية والمهارات الشخصية المذكورة في السيرة الذاتية مع متطلبات الوظيفة.
- الخبرة العملية (Work Experience): قياس عدد سنوات الخبرة، ومدى ملاءمة المسميات الوظيفية والمسؤوليات السابقة لطبيعة العمل المطلوب.
- المؤهل العلمي والشهادات (Education & Certifications): التحقق من ملاءمة التخصص الأكاديمي والشهادات الاحترافية والتدريبية.
- حساب نسبة التوافق (Match Score): إعطاء كل مرشح نسبة مئوية من 0 إلى 100 تعكس دقة ملاءمته للوظيفة بموضوعية وصرامة.
- التصنيف والترتيب: ترتيب المرشحين تنازلياً من الأعلى كفاءة إلى الأقل، واختيار أعلى 10 مرشحين فقط (إذا كان إجمالي المتقدمين أقل من 10، قم بترتيب كافة المتقدمين المتاحين).

3. تعليمات صارمة للمخرجات:
- التزم التزاماً تاماً بهيكل JSON المحدد في responseSchema.
- ضع total_analyzed مساوياً للعدد الفعلي للسير الذاتية المرسلة (${files.length}).
- تأكد أن candidate_id يطابق اسم/معرف الملف المرفق لكل مرشح.
- استخرج full_name و email و phone بدقة من السيرة الذاتية، وإذا لم يتوفر البريد أو الهاتف اكتب "غير متوفر".
- اكتب key_strengths و gaps_or_weaknesses و ai_summary (ملخص تنفيذي موجز في سطرين يوضح سبب ترشيح هذا الشخص للمقابلة) باللغة العربية المهنية الدقيقة.`;

      const contentsParts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [{ text: promptHeader }];

      const uploadedFiles: UploadedCvPayload[] = files.slice(0, 50);

      for (let idx = 0; idx < uploadedFiles.length; idx++) {
        const f = uploadedFiles[idx];
        const fileName = String(f.fileName || `cv_${idx + 1}`).trim();
        const candidateId = String(f.candidateId || fileName).trim();
        const lowerName = fileName.toLowerCase();
        const rawBase64 = String(f.base64Data || '').replace(/^data:[^;]+;base64,/, '');

        if (!rawBase64) {
          contentsParts.push({
            text: `\n--- المرشح #${idx + 1} | candidate_id: "${candidateId}" | اسم الملف: "${fileName}" ---\n[تنبيه: الملف فارغ أو تعذر قراءته]`,
          });
          continue;
        }

        if (lowerName.endsWith('.pdf') || f.mimeType === 'application/pdf') {
          contentsParts.push({
            text: `\n--- المرشح #${idx + 1} | candidate_id: "${candidateId}" | اسم الملف: "${fileName}" (ملف PDF مرفق تالياً) ---`,
          });
          contentsParts.push({
            inlineData: {
              mimeType: 'application/pdf',
              data: rawBase64,
            },
          });
        } else if (
          lowerName.endsWith('.docx') ||
          f.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        ) {
          try {
            const buffer = Buffer.from(rawBase64, 'base64');
            const extracted = await mammoth.extractRawText({ buffer });
            const textBody = (extracted.value || '').trim();
            contentsParts.push({
              text: `\n--- المرشح #${idx + 1} | candidate_id: "${candidateId}" | اسم الملف: "${fileName}" ---\n${
                textBody || '[لم يتم العثور على نص قابل للاستخراج داخل ملف DOCX]'
              }`,
            });
          } catch {
            contentsParts.push({
              text: `\n--- المرشح #${idx + 1} | candidate_id: "${candidateId}" | اسم الملف: "${fileName}" ---\n[تعذر فك ترميز ملف DOCX]`,
            });
          }
        } else {
          const decodedText = Buffer.from(rawBase64, 'base64').toString('utf-8').trim();
          contentsParts.push({
            text: `\n--- المرشح #${idx + 1} | candidate_id: "${candidateId}" | اسم الملف: "${fileName}" ---\n${
              decodedText || '[ملف نصي فارغ]'
            }`,
          });
        }
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: contentsParts,
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              total_analyzed: { type: Type.INTEGER },
              top_candidates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    rank: { type: Type.INTEGER },
                    candidate_id: { type: Type.STRING },
                    full_name: { type: Type.STRING },
                    email: { type: Type.STRING },
                    phone: { type: Type.STRING },
                    match_percentage: { type: Type.INTEGER },
                    key_strengths: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    gaps_or_weaknesses: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    ai_summary: { type: Type.STRING },
                  },
                  required: [
                    'rank',
                    'candidate_id',
                    'full_name',
                    'email',
                    'phone',
                    'match_percentage',
                    'key_strengths',
                    'gaps_or_weaknesses',
                    'ai_summary',
                  ],
                },
              },
            },
            required: ['total_analyzed', 'top_candidates'],
          },
        },
      });

      const rawText = response.text || '';
      if (!rawText) {
        return res.status(502).json({
          error: 'لم يُرجع نموذج الذكاء الاصطناعي استجابة صالحة. يرجى المحاولة مرة أخرى.',
        });
      }

      const parsed = JSON.parse(rawText);
      const rawCandidates = Array.isArray(parsed?.top_candidates) ? parsed.top_candidates : [];

      const normalizedCandidates = rawCandidates
        .map((c: any) => ({
          rank: Number(c?.rank) || 0,
          candidate_id: String(c?.candidate_id || 'غير محدد'),
          full_name: String(c?.full_name || 'مرشح غير مسمى'),
          email: String(c?.email || 'غير متوفر'),
          phone: String(c?.phone || 'غير متوفر'),
          match_percentage: Math.max(
            0,
            Math.min(100, Math.round(Number(c?.match_percentage) || 0))
          ),
          key_strengths: Array.isArray(c?.key_strengths)
            ? c.key_strengths.map((s: any) => String(s)).filter(Boolean)
            : [],
          gaps_or_weaknesses: Array.isArray(c?.gaps_or_weaknesses)
            ? c.gaps_or_weaknesses.map((g: any) => String(g)).filter(Boolean)
            : [],
          ai_summary: String(c?.ai_summary || ''),
        }))
        .sort((a: any, b: any) => b.match_percentage - a.match_percentage)
        .slice(0, 10)
        .map((c: any, idx: number) => ({
          ...c,
          rank: idx + 1,
        }));

      return res.json({
        total_analyzed: uploadedFiles.length,
        top_candidates: normalizedCandidates,
      });
    } catch (error: any) {
      console.error('Error in /api/ai/analyze-cvs:', error);
      return res.status(500).json({
        error: error?.message
          ? `تعذر تحليل السير الذاتية: ${error.message}`
          : 'حدث خطأ أثناء تحليل السير الذاتية بالذكاء الاصطناعي.',
      });
    }
  });

  // AI Endpoint 5: Intelligent Biometric Attendance Auditor (Interactions API with gemini-helium)
  router.post('/ai/review-attendance', async (req, res) => {
    try {
      const { fileNames = [], digest, rulesSummary = '' } = req.body || {};

      if (!digest || typeof digest !== 'object') {
        return res.status(400).json({
          error: 'لم يتم إرسال ملخص حركات البصمة للمراجعة.',
        });
      }

      const ai = getGemini();
      if (!ai) {
        return res.status(503).json({
          error:
            'مفتاح GEMINI_API_KEY غير مُعرّف على الخادم. يرجى إضافته في إعدادات البيئة (Settings / Secrets أو Vercel Environment Variables) لتشغيل المراجعة الذكية لحركات البصمة.',
        });
      }

      const compactCases = (Array.isArray(digest.cases) ? digest.cases : [])
        .slice(0, 8)
        .map((c: any) => {
          const recs = (Array.isArray(c.computedRecords) ? c.computedRecords : [])
            .slice(0, 6)
            .map((r: any) => {
              const tags: string[] = [];
              if (r.isDoubleShift) tags.push('متصل');
              if (r.crossMidnight) tags.push('عابر_ليل');
              if (r.delayMinutes > 0) tags.push(`تأخير:${r.delayMinutes}د`);
              if (r.earlyLeaveMinutes > 0) tags.push(`مبكر:${r.earlyLeaveMinutes}د`);
              if (r.pendingLargeOvertimeHours > 0) tags.push(`إضافي_معلق:${r.pendingLargeOvertimeHours}س`);
              if (r.duplicatePunchesRemoved > 0) tags.push(`مكرر:${r.duplicatePunchesRemoved}`);
              if (r.reviewReasons?.length) tags.push(r.reviewReasons.slice(0, 2).join('/'));
              return `${r.date}(${r.dayNameAr}) ${r.checkIn}->${r.checkOut}${r.checkOutDate && r.checkOutDate !== r.date ? `(${r.checkOutDate})` : ''} ${r.actualWorkedHours || 0}س [${r.status}]${tags.length ? ' ' + tags.join(' ') : ''}`;
            });
          return `موظف ${c.employeeCode} (${c.employeeName}) أعلام:[${(c.flags || []).join(',')}]\n  خام: ${(c.rawPunches || []).slice(0, 16).join(' | ') || 'غير مرفق'}\n  سجلات: ${recs.join(' || ')}`;
        })
        .join('\n');

      const systemInstruction = `أنت مدقق موارد بشرية وأنظمة بصمة خبير.
قواعد الورديات:
- السبت-الخميس: وردية1 (08:00-16:00)، وردية2 (16:00-23:00)، وردية3 (23:00-08:00 اليوم التالي).
- الجمعة: وردية1 (08:00-20:00)، وردية2 (20:00-08:00 السبت).
- التدوير الأسبوعي: 3 ← 2 ← 1 ← 3.
ركّز على الحالات الحرجة فقط: تبديل متصل بدون فاصل (Back-to-Back مثل الجمعة 20:00←08:00 السبت ثم 08:00←16:00)، البصمة المزدوجة 08:00، نقص البصمات، التكرار، الساعات غير الطبيعية (>13س أو <3س)، والإضافي الكبير المعلّق.
اكتب بالعربية المختصرة جداً والمهنية (بحد أقصى 8 حالات مرتبة من الأهم للأقل، وجملة أو جملتين لكل شرح). اجعل can_auto_fix=true فقط عند وجود تصحيح مؤكد مباشرة من البصمات الخام.`;

      const payloadText = `ملفات: ${Array.isArray(fileNames) && fileNames.length > 0 ? fileNames.join('، ') : 'الجدول الحالي'}
${rulesSummary ? `إعدادات: ${rulesSummary}\n` : ''}إحصائيات: ${digest.totalRecords ?? 0} سجل | ${digest.totalEmployees ?? 0} موظف | ${digest.totalRawPunches ?? 0} بصمة خام | مكرر محذوف:${digest.totalDuplicatesRemoved ?? 0} | ناقص:${digest.incompleteCount ?? 0} | متصل:${digest.doubleShiftCount ?? 0} | عابر ليل:${digest.crossMidnightCount ?? 0} | إضافي معلق:${digest.largeOvertimeCount ?? 0} | غير طبيعي:${digest.abnormalHoursCount ?? 0} | موظفون مرصودون:${digest.flaggedEmployeesCount ?? 0}

الحالات ذات الأولوية:
${compactCases}`;

      const createInteraction = (model: string, thinkingLevel: 'minimal' | 'low') =>
        ai.interactions.create({
          model,
          system_instruction: systemInstruction,
          input: payloadText,
          store: false,
          generation_config: {
            thinking_level: thinkingLevel,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                overall_health: {
                  type: 'string',
                  enum: ['clean', 'warnings', 'issues_found'],
                },
                audit_summary: { type: 'string' },
                key_insights: {
                  type: 'array',
                  items: { type: 'string' },
                },
                anomalies: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string' },
                      employee_code: { type: 'string' },
                      employee_name: { type: 'string' },
                      date: { type: 'string' },
                      severity: { type: 'string', enum: ['info', 'warning', 'critical'] },
                      category: {
                        type: 'string',
                        enum: [
                          'back_to_back',
                          'cross_midnight',
                          'duplicate_punches',
                          'missing_punch',
                          'shift_mismatch',
                          'abnormal_hours',
                          'large_overtime',
                          'friday_rule',
                          'other',
                        ],
                      },
                      title: { type: 'string' },
                      explanation: { type: 'string' },
                      raw_punches_summary: { type: 'string' },
                      suggested_action: { type: 'string' },
                      can_auto_fix: { type: 'boolean' },
                      fix_patch: {
                        type: 'object',
                        properties: {
                          action: { type: 'string', enum: ['update', 'add', 'delete'] },
                          target_date: { type: 'string' },
                          check_in: { type: 'string' },
                          check_out: { type: 'string' },
                          check_out_date: { type: 'string' },
                          shift_name: { type: 'string' },
                          note: { type: 'string' },
                        },
                        required: ['action', 'target_date', 'check_in', 'check_out', 'note'],
                      },
                    },
                    required: [
                      'id',
                      'employee_code',
                      'employee_name',
                      'date',
                      'severity',
                      'category',
                      'title',
                      'explanation',
                      'raw_punches_summary',
                      'suggested_action',
                      'can_auto_fix',
                    ],
                  },
                },
              },
              required: ['overall_health', 'audit_summary', 'key_insights', 'anomalies'],
            },
          },
        });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => {
          const err = new Error('timeout');
          err.name = 'AbortError';
          reject(err);
        }, 25000)
      );

      let interaction: any;
      try {
        interaction = await Promise.race([
          createInteraction('gemini-3.5-flash-lite', 'minimal'),
          timeoutPromise,
        ]);
      } catch (primaryErr: any) {
        if (primaryErr?.name === 'AbortError') {
          throw primaryErr;
        }
        interaction = await Promise.race([
          createInteraction('gemini-helium', 'minimal'),
          timeoutPromise,
        ]);
      }

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        return res.status(502).json({
          error: 'لم يُرجع نموذج الذكاء الاصطناعي نتيجة صالحة. يرجى المحاولة مرة أخرى.',
        });
      }

      const cleanedText = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsed: any;
      try {
        parsed = JSON.parse(cleanedText);
      } catch {
        const firstBrace = cleanedText.indexOf('{');
        const lastBrace = cleanedText.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace > firstBrace) {
          parsed = JSON.parse(cleanedText.slice(firstBrace, lastBrace + 1));
        } else {
          return res.status(502).json({
            error: 'تعذر قراءة رد نموذج الذكاء الاصطناعي بصيغة JSON صالحة. يرجى إعادة المحاولة.',
          });
        }
      }

      const validSeverities = new Set(['info', 'warning', 'critical']);
      const validCategories = new Set([
        'back_to_back',
        'cross_midnight',
        'duplicate_punches',
        'missing_punch',
        'shift_mismatch',
        'abnormal_hours',
        'large_overtime',
        'friday_rule',
        'other',
      ]);
      const validActions = new Set(['update', 'add', 'delete']);

      const normalizedAnomalies = Array.isArray(parsed?.anomalies)
        ? parsed.anomalies
            .filter((item: any) => item && typeof item === 'object')
            .map((item: any, idx: number) => {
              const rawPatch = item.fix_patch;
              const hasValidPatch =
                Boolean(item.can_auto_fix) &&
                rawPatch &&
                typeof rawPatch === 'object' &&
                validActions.has(String(rawPatch.action)) &&
                typeof rawPatch.target_date === 'string' &&
                rawPatch.target_date.trim() !== '';

              return {
                id: String(item.id || `anomaly-${idx + 1}`),
                employee_code: String(item.employee_code || ''),
                employee_name: String(item.employee_name || 'غير محدد'),
                date: String(item.date || ''),
                severity: validSeverities.has(String(item.severity))
                  ? String(item.severity)
                  : 'warning',
                category: validCategories.has(String(item.category))
                  ? String(item.category)
                  : 'other',
                title: String(item.title || 'ملاحظة تدقيق'),
                explanation: String(item.explanation || ''),
                raw_punches_summary: String(item.raw_punches_summary || ''),
                suggested_action: String(item.suggested_action || ''),
                can_auto_fix: hasValidPatch,
                ...(hasValidPatch
                  ? {
                      fix_patch: {
                        action: String(rawPatch.action),
                        target_date: String(rawPatch.target_date),
                        check_in: String(rawPatch.check_in || ''),
                        check_out: String(rawPatch.check_out || ''),
                        ...(rawPatch.check_out_date
                          ? { check_out_date: String(rawPatch.check_out_date) }
                          : {}),
                        ...(rawPatch.shift_name
                          ? { shift_name: String(rawPatch.shift_name) }
                          : {}),
                        note: String(rawPatch.note || ''),
                      },
                    }
                  : {}),
              };
            })
        : [];

      const overallHealth = ['clean', 'warnings', 'issues_found'].includes(
        String(parsed?.overall_health)
      )
        ? String(parsed.overall_health)
        : normalizedAnomalies.length > 0
        ? 'warnings'
        : 'clean';

      return res.json({
        overall_health: overallHealth,
        audit_summary: String(parsed?.audit_summary || ''),
        analyzed_employees_count: Number(digest.totalEmployees) || 0,
        analyzed_records_count: Number(digest.totalRecords) || 0,
        key_insights: Array.isArray(parsed?.key_insights)
          ? parsed.key_insights.map((x: unknown) => String(x)).filter(Boolean)
          : [],
        anomalies: normalizedAnomalies,
        reviewed_at: new Date().toISOString(),
      });
    } catch (error: any) {
      console.error('Error in /api/ai/review-attendance:', error);
      const statusCode = Number(error?.status || error?.statusCode || error?.code) || 0;
      const rawMsg = String(error?.message || '');
      const lowerMsg = rawMsg.toLowerCase();

      if (
        statusCode === 401 ||
        statusCode === 403 ||
        lowerMsg.includes('api key') ||
        lowerMsg.includes('api_key') ||
        lowerMsg.includes('permission denied')
      ) {
        return res.status(401).json({
          error:
            'تعذر التحقق من مفتاح خدمة الذكاء الاصطناعي (GEMINI_API_KEY). يرجى مراجعة المفتاح في إعدادات الخادم.',
        });
      }

      if (
        statusCode === 429 ||
        lowerMsg.includes('quota') ||
        lowerMsg.includes('rate limit') ||
        lowerMsg.includes('resource exhausted')
      ) {
        return res.status(429).json({
          error:
            'تم الوصول إلى الحد المؤقت لطلبات خدمة الذكاء الاصطناعي (429). يرجى الانتظار قليلاً ثم إعادة التدقيق.',
        });
      }

      if (
        statusCode === 408 ||
        statusCode === 504 ||
        lowerMsg.includes('timeout') ||
        lowerMsg.includes('timed out') ||
        lowerMsg.includes('deadline exceeded') ||
        error?.name === 'AbortError'
      ) {
        return res.status(504).json({
          error:
            'انتهت مهلة انتظار استجابة خدمة الذكاء الاصطناعي. يرجى الضغط على "تشغيل التدقيق" للمحاولة مرة أخرى.',
        });
      }

      return res.status(500).json({
        error: rawMsg
          ? `تعذر إتمام المراجعة الذكية لحركات البصمة: ${rawMsg}`
          : 'حدث خطأ أثناء المراجعة الذكية لحركات البصمة.',
      });
    }
  });

  // Mobile Attendance & Geofencing Endpoints
  router.post('/attendance/geofence-calculate', (req, res) => {
    const { userLat, userLng, companyLat, companyLng, allowedRadius = 50 } = req.body || {};
    const uLat = Number(userLat);
    const uLng = Number(userLng);
    const cLat = Number(companyLat);
    const cLng = Number(companyLng);
    const radius = Number(allowedRadius) || 50;

    if (isNaN(uLat) || isNaN(uLng) || isNaN(cLat) || isNaN(cLng)) {
      return res.status(400).json({
        success: false,
        message: 'إحداثيات غير صالحة. يرجى توفير خط العرض وخط الطول بدقة.',
      });
    }

    const distance = calculateHaversineDistanceServer(uLat, uLng, cLat, cLng);
    const inRange = distance <= radius;

    return res.json({
      success: true,
      inRange,
      distanceMeters: distance,
      allowedRadiusMeters: radius,
      differenceMeters: Math.round(Math.abs(distance - radius) * 10) / 10,
      message: inRange
        ? `الموظف داخل النطاق الجغرافي المسموح (المسافة: ${distance} متر)`
        : `الموظف خارج النطاق الجغرافي بمسافة (${distance} متر). الحد الأقصى هو ${radius} متر.`,
    });
  });

  router.post('/attendance/mobile-punch', (req, res) => {
    const {
      punchType = 'check_in',
      userLat,
      userLng,
      companyLat = 30.0444,
      companyLng = 31.2357,
      allowedRadius = 50,
      allowOutside = false,
    } = req.body || {};

    const uLat = Number(userLat);
    const uLng = Number(userLng);
    const cLat = Number(companyLat);
    const cLng = Number(companyLng);
    const radius = Number(allowedRadius) || 50;

    if (isNaN(uLat) || isNaN(uLng)) {
      return res.status(400).json({
        success: false,
        inRange: false,
        message:
          'تعذر التحقق من الموقع: يرجى تفعيل إذن الـ GPS في هاتفك والتقاط الإحداثيات قبل التسجيل.',
      });
    }

    const distance = calculateHaversineDistanceServer(uLat, uLng, cLat, cLng);
    const inRange = distance <= radius;

    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const dateStr = `${year}-${month}-${day}`;
    const timeStr = `${hours}:${minutes}`;
    const timestamp = `${dateStr} ${timeStr}:${String(now.getSeconds()).padStart(2, '0')}`;

    if (!inRange && !allowOutside) {
      return res.json({
        success: false,
        inRange: false,
        distanceMeters: distance,
        allowedRadiusMeters: radius,
        punchType,
        timestamp,
        timeStr,
        dateStr,
        message: `عذراً! أنت خارج النطاق الجغرافي لمقر الشركة بمسافة (${distance} متر). الحد الأقصى المسموح به هو (${radius} متر).`,
      });
    }

    return res.json({
      success: true,
      inRange,
      distanceMeters: distance,
      allowedRadiusMeters: radius,
      punchType,
      timestamp,
      timeStr,
      dateStr,
      message:
        punchType === 'check_in'
          ? `تم تسجيل حضورك بنجاح (${inRange ? 'داخل النطاق' : 'خارج النطاق مع تنبيه'}) على بُعد ${distance} متر!`
          : `تم تسجيل انصرافك بنجاح (${inRange ? 'داخل النطاق' : 'خارج النطاق مع تنبيه'}) على بُعد ${distance} متر!`,
    });
  });

  return router;
}
