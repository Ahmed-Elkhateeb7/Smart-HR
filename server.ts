import express from 'express';
import path from 'path';
import net from 'net';
import ZKLib from 'node-zklib';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import mammoth from 'mammoth';
import { createServer as createViteServer } from 'vite';

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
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
});

// Lazy initializer for Gemini client
let aiInstance: GoogleGenAI | null = null;
function getGemini(): GoogleGenAI | null {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      aiInstance = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
  }
  return aiInstance;
}

// AI Endpoint 1: Generate Job Description
app.post('/api/ai/job-description', async (req, res) => {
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
        'التنسيق والتكامل الفعال مع باقي الأقسام وفرق العمل ذات الصلة'
      ],
      requiredSkills: [
        'القدرة على التحليل السريع واتخاذ القرارات التشغيلية',
        'إتقان برامج الحاسوب والتطبيقات الحديثة ذات الصلة بالعمل',
        'العمل الجماعي والقدرة على تحمل ضغوط العمل',
        ...skillsList
      ],
      kpis: [
        'نسبة إنجاز المهام المطلوبة في المواعيد المحددة (Target: 95%)',
        'معدل انخفاض الأخطاء التشغيلية وجودة المخرجات (Target: < 2%)',
        'معدل رضا الإدارة والعملاء الداخليين/الخارجيين (Target: 90%)',
        'مدى الالتزام بسياسات ولائحة العمل والتعليمات المباشرة'
      ],
      suggestedSalaryRange: '15,000 - 28,000 جنيه مصري'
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

    // Fast generation using gemini-4-hydrogen with low thinking level & timeout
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

    // Fast fallback if timeout reached or empty result
    return res.json({ success: true, data: buildFastJobDescription() });
  } catch (error: any) {
    console.log('Fast fallback used for job description:', error?.message);
    return res.json({ success: true, data: buildFastJobDescription() });
  }
});

// AI Endpoint 2: Smart HR Assistant Chat
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { message, history } = req.body;
    const ai = getGemini();

    if (!ai) {
      return res.json({
        success: true,
        reply: `مرحباً بك! أنا مساعد Smart HR الذكي.
استجابة نموذجية: بالنسبة لسؤالك حول "${message}"، فإن سياسات الموارد البشرية ونظام العمل تدعو إلى مراجعة سجلات الحضور، واعتماد الساعات الإضافية وفق نسبة 1.5x للوقت الإضافي، والتأكد من توثيق العهد والمستندات قبل اعتماد مسير الرواتب.
(ملاحظة: يمكنك إضافة GEMINI_API_KEY للحصول على إجابات مخصصة ودقيقة لحظياً).`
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

    // Send history if provided
    if (history && Array.isArray(history)) {
      for (const item of history) {
        if (item.text) {
          await chat.sendMessage({ message: item.text });
        }
      }
    }

    const response = await chat.sendMessage({ message: message || 'مرحبا' });
    return res.json({ success: true, reply: response.text });
  } catch (error: any) {
    console.error('Error in HR Chat:', error);
    return res.status(500).json({ success: false, error: 'حدث خطأ أثناء التواصل مع المساعد الذكي' });
  }
});

// AI Endpoint 3: Payroll Guard Smart Audit
app.post('/api/ai/audit-payroll', async (req, res) => {
  try {
    const { employees, attendance, loans } = req.body;
    const ai = getGemini();

    if (!ai) {
      const empCount = employees ? employees.length : 0;
      const loanCount = loans ? loans.length : 0;
      return res.json({
        success: true,
        auditSummary: empCount === 0 ? "لا يوجد بيانات للموظفين لفحصها حالياً." : `تم فحص بيانات ${empCount} موظف بنجاح (وضع التجربة - بدون مفتاح API).`,
        alerts: empCount === 0 ? [] : [
          {
            id: 'al-1',
            type: 'info',
            title: 'إشعار فحص أولي',
            description: `النظام يعمل في وضع التجربة. تم رصد ${loanCount} سلف قائمة ستعالج تلقائياً.`,
            actionNeeded: 'مراجعة عامة'
          }
        ]
      });
    }

    const prompt = `أنت خبير تدقيق رواتب وموارد بشرية (حارس المرتبات - Payroll Guard).
لديك قائمة الموظفين التالية وسجلاتهم:
الموظفون: ${JSON.stringify(employees.slice(0, 5))}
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
        responseMimeType: 'application/json'
      }
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json({ success: true, ...parsed });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// AI Endpoint 4: Senior Technical Recruiter & ATS CV Analyzer (PDF / DOCX / TXT)
interface UploadedCvPayload {
  candidateId?: string;
  fileName: string;
  mimeType?: string;
  base64Data: string;
}

app.post('/api/ai/analyze-cvs', async (req, res) => {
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
          'مفتاح GEMINI_API_KEY غير مُعرّف على الخادم. يرجى إضافته في إعدادات البيئة (Settings > Secrets) لتشغيل محرك فرز السير الذاتية.',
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
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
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
        match_percentage: Math.max(0, Math.min(100, Math.round(Number(c?.match_percentage) || 0))),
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
app.post('/api/ai/review-attendance', async (req, res) => {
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
          'مفتاح GEMINI_API_KEY غير مُعرّف على الخادم. يرجى إضافته في Settings / Secrets لتشغيل المراجعة الذكية لحركات البصمة.',
      });
    }

    const systemInstruction = `أنت مدقق موارد بشرية وأنظمة بصمة خبير جداً (Senior HR Biometric Attendance Auditor).
مهمتك: مراجعة حركات البصمة الخام (in/out/auto) ومقارنتها بالسجلات التي حسبها النظام، واكتشاف أي أخطاء منطقية خفية أو حالات معقدة أو غير طبيعية وتقديم شرح عربي واضح وحل عملي دقيق لكل حالة (مثل المراجعة الدقيقة للخبير البشري).

قواعد العمل والورديات الرسمية في الشركة:
1. الأيام العادية (السبت إلى الخميس):
   - الوردية 1: 08:00 إلى 16:00 (8 ساعات)
   - الوردية 2: 16:00 إلى 23:00 (7 ساعات)
   - الوردية 3: 23:00 إلى 08:00 صباح اليوم التالي (9 ساعات، عابرة لمنتصف الليل وتُسجَّل بتاريخ يوم الدخول مع checkOutDate في اليوم التالي)
2. يوم الجمعة (نظام خاص، ورديتان × 12 ساعة):
   - وردية الجمعة 1: 08:00 إلى 20:00
   - وردية الجمعة 2: 20:00 إلى 08:00 صباح السبت (عابرة لمنتصف الليل وتُسجَّل بتاريخ الجمعة مع checkOutDate يوم السبت)
3. التدوير الأسبوعي (الأسبوع يبدأ السبت وينتهي الجمعة):
   - الوردية 3 ← الوردية 2 ← الوردية 1 ← الوردية 3
   - أهلية الجمعة: موظف الوردية 1 يعمل جمعة 2 (20:00-08:00)، موظف الوردية 2 يعمل جمعة 1 (08:00-20:00).
4. حالات حرجة يجب الانتباه لها بدقة:
   - تبديل الوردية المتصل بدون فاصل (Back-to-Back / Double Shift): مثال شهير جداً هو موظف اشتغل الجمعة وردية 2 (20:00←08:00 السبت) ثم عمل مباشرة وردية السبت 1 (08:00←16:00). تأكد أن الخروج الساعة 08:00 أُغلق به سجل الجمعة، وأن الدخول 08:00 فُتح به سجل السبت حتى 16:00 دون حذف أو دمج خاطئ.
   - البصمة المزدوجة (Single turnaround punch): عندما لا يحتوي الملف الخام على عمود in/out فتُستخدم بصمة 08:00 لإغلاق وردية الليل وفتح وردية الصباح معاً — يجب توضيحها بوضوح وطلب تأكيد HR.
   - البصمات المكررة خلال دقائق (double tap) vs بصمتين متعاكستين (out ثم in) لا يجوز حذفهما.
   - نقص بصمة دخول أو خروج ("غير مسجل تعبئة") وساعات غير طبيعية (> 13 ساعة أو < 3 ساعات) أو إضافي كبير معلّق للمراجعة.

تعليمات المخرجات:
- التزم التزاماً تاماً بالهيكل JSON المطلوب.
- اكتب كل الشروحات والملخصات باللغة العربية المهنية المختصرة والواضحة جداً.
- اجعل can_auto_fix = true فقط عندما يكون لديك تصحيح زمني مؤكد ومباشر من حركات البصمة الخام (مع تعبئة fix_patch بدقة بصيغة YYYY-MM-DD و HH:MM). وإلا اجعل can_auto_fix = false.
- لا تكرر الحالات السليمة بلا داعي؛ ركّز على الحالات ذات القيمة الفعلية للمراجع (بحد أقصى 20 حالة مرتبة من الأهم إلى الأقل أهمية).
- إذا كانت البيانات سليمة تماماً ولا توجد أخطاء منطقية، اجعل overall_health = "clean" و anomalies = [].`;

    const payloadText = `ملفات الحضور المرفوعة: ${Array.isArray(fileNames) && fileNames.length > 0 ? fileNames.join('، ') : 'بيانات الجدول الحالي'}
${rulesSummary ? `إعدادات إضافية:\n${rulesSummary}\n` : ''}
الإحصائيات العامة:
- إجمالي السجلات المحسوبة: ${digest.totalRecords ?? 0}
- إجمالي الموظفين: ${digest.totalEmployees ?? 0}
- إجمالي حركات البصمة الخام: ${digest.totalRawPunches ?? 0}
- البصمات المكررة المصفّاة: ${digest.totalDuplicatesRemoved ?? 0}
- سجلات ناقصة البصمة: ${digest.incompleteCount ?? 0}
- ورديات متصلة / مزدوجة (Back-to-Back): ${digest.doubleShiftCount ?? 0}
- ورديات عابرة لمنتصف الليل: ${digest.crossMidnightCount ?? 0}
- إضافي كبير معلّق للمراجعة: ${digest.largeOvertimeCount ?? 0}
- ساعات غير طبيعية (>13 أو <3 س): ${digest.abnormalHoursCount ?? 0}
- عدد الموظفين المحددين للمراجعة: ${digest.flaggedEmployeesCount ?? 0}

الحالات التفصيلية (بصمات خام + السجلات الناتجة):
${JSON.stringify(digest.cases || [])}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: payloadText,
      store: false,
      generation_config: {
        thinking_level: 'low',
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
function calculateHaversineDistanceServer(lat1: number, lon1: number, lat2: number, lon2: number): number {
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

app.post('/api/attendance/geofence-calculate', (req, res) => {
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

app.post('/api/attendance/mobile-punch', (req, res) => {
  const {
    employeeId,
    employeeCode,
    employeeName,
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
      message: 'تعذر التحقق من الموقع: يرجى تفعيل إذن الـ GPS في هاتفك والتقاط الإحداثيات قبل التسجيل.',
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

// Biometric Endpoint 1: Real TCP/IP Network Connection Diagnostic
app.post('/api/biometric/test-device', async (req, res) => {
  const { ip = '', port = 4370, timeout = 3500 } = req.body || {};
  const cleanIp = String(ip).trim();
  const cleanPort = Number(port) || 4370;

  if (!cleanIp) {
    return res.json({
      success: false,
      message: 'يرجى إدخال عنوان IP الخاص بجهاز البصمة.',
      latencyMs: 0,
    });
  }

  // Check if IP is private local LAN (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
  const isPrivate = /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(cleanIp);

  if (isPrivate) {
    return res.json({
      success: false,
      isPrivateIp: true,
      latencyMs: 0,
      message: `تنبيه هام: العنوان (${cleanIp}) هو عنوان داخلي (Local LAN IP) على شبكة الراوتر لديك ولا يمكن للسيرفر السحابي الوصول إليه مباشرة. بما أنك قمت بفتح Port Forwarding في الراوتر للمنفذ ${cleanPort}، يرجى كتابة الـ Public IP الخارجي للراوتر (مثل 156.xxx.xxx.xxx) أو عنوان الـ DDNS في خانة عنوان IP الجهاز.`,
    });
  }

  // Real connection test via socket & ZKLib
  const startTime = Date.now();
  try {
    const ZKClient = (ZKLib as any).default || ZKLib;
    const zk = new ZKClient(cleanIp, cleanPort, Math.min(Number(timeout) || 3500, 6000), 5200);
    await zk.createSocket();
    const latency = Date.now() - startTime;
    await zk.disconnect().catch(() => {});

    return res.json({
      success: true,
      latencyMs: latency,
      message: `تم الاتصال الحقيقي بجهاز البصمة بنجاح عبر الإنترنت (${cleanIp}:${cleanPort})! زمن الاستجابة: ${latency}ms.`,
    });
  } catch (err: any) {
    // If ZKLib socket had an error, try basic TCP socket probe as fallback
    const socket = new net.Socket();
    let isHandled = false;

    const timer = setTimeout(() => {
      if (!isHandled) {
        isHandled = true;
        socket.destroy();
        return res.json({
          success: false,
          latencyMs: 0,
          message: `انتهت مهلة الاتصال بالـ Public IP (${cleanIp}:${cleanPort}). تأكد من أن منفذ ${cleanPort} مفتوح في الراوتر وموجه إلى 192.168.2.254 وأن جدار حماية الراوتر يسمح بحزم TCP/UDP.`,
        });
      }
    }, Math.min(Number(timeout) || 3500, 6000));

    socket.connect(cleanPort, cleanIp, () => {
      if (!isHandled) {
        isHandled = true;
        clearTimeout(timer);
        const latency = Date.now() - startTime;
        socket.destroy();
        return res.json({
          success: true,
          latencyMs: latency,
          message: `تم الوصول للمنفذ ${cleanPort} على الـ IP (${cleanIp}) بنجاح! زمن الاستجابة: ${latency}ms.`,
        });
      }
    });

    socket.on('error', (sockErr: any) => {
      if (!isHandled) {
        isHandled = true;
        clearTimeout(timer);
        socket.destroy();
        return res.json({
          success: false,
          latencyMs: 0,
          errorCode: sockErr.code || 'ERR_CONNECTION',
          message: `فشل الاتصال بالـ IP (${cleanIp}:${cleanPort}): تأكد من كتابة الـ Public IP الحقيقي أو اسم DDNS وتوجيه بورت ${cleanPort} في الراوتر.`,
        });
      }
    });
  }
});

// Biometric Endpoint 2: Real live sync logs fetching from public IP / device
app.post('/api/biometric/sync-device', async (req, res) => {
  const { device } = req.body || {};
  const ip = String(device?.ip || '').trim();
  const port = Number(device?.port) || 4370;

  if (!ip) {
    return res.json({
      success: false,
      logs: [],
      message: 'بيانات الجهاز غير مكتملة (يرجى تحديد عنوان IP).',
    });
  }

  const isPrivate = /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(ip);
  if (isPrivate) {
    return res.json({
      success: false,
      isPrivateIp: true,
      logs: [],
      message: `لا يمكن الاتصال المباشر بعنوان محلي (${ip}) من السحابة. بما أنك قمت بعمل Port Forwarding، يرجى كتابة الـ Public IP الخاص بالراوتر في إعدادات الجهاز بدلاً من ${ip}.`,
    });
  }

  try {
    const ZKClient = (ZKLib as any).default || ZKLib;
    const zk = new ZKClient(ip, port, 10000, 5200);
    await zk.createSocket();
    const users = await zk.getUsers().catch(() => ({ data: [] }));
    const attendances = await zk.getAttendances().catch(() => ({ data: [] }));
    await zk.disconnect().catch(() => {});

    const rawLogs = Array.isArray(attendances?.data) ? attendances.data : [];
    const formattedLogs = rawLogs.map((item: any, idx: number) => ({
      id: `live-zk-${Date.now()}-${idx}`,
      deviceIp: ip,
      devicePort: port,
      employeeCode: String(item.deviceUserId || item.uid || item.user_id || idx + 1),
      timestamp: item.recordTime ? new Date(item.recordTime).toISOString().replace('T', ' ').substring(0, 19) : new Date().toISOString().replace('T', ' ').substring(0, 19),
      punchType: item.punch === 0 ? 'check_in' : 'check_out',
      verifyType: 'fingerprint',
      rawText: `${item.deviceUserId || item.uid}\t${item.recordTime}\t1\t0\t1\t0`,
    }));

    return res.json({
      success: true,
      logs: formattedLogs,
      usersCount: users?.data?.length || 0,
      totalLogs: formattedLogs.length,
      message: `تم سحب ${formattedLogs.length} حركة حضور وانصراف حقيقية من جهاز البصمة بنجاح!`,
    });
  } catch (err: any) {
    return res.json({
      success: false,
      logs: [],
      message: `تعذر سحب البيانات من الجهاز (${ip}:${port}): ${err.message || 'انتهت المهلة'}. يرجى التحقق من توجيه المنفذ في الراوتر.`,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart HR Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
