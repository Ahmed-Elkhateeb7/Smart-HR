import { GoogleGenAI } from '@google/genai';

function sendJson(res: any, status: number, payload: Record<string, unknown>) {
  res.statusCode = status;
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
  }
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(payload);
  }
  res.end(JSON.stringify(payload));
}

async function parseRequestBody(req: any): Promise<any> {
  if (req?.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    if (Buffer.isBuffer(req.body)) {
      const text = req.body.toString('utf-8').trim();
      return text ? JSON.parse(text) : {};
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }

  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

let aiInstance: GoogleGenAI | null = null;
let lastApiKey = '';

function getGemini(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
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

export default async function handler(req: any, res: any) {
  try {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, {
        error: 'طريقة الطلب غير مدعومة. استخدم POST.',
      });
    }

    let body: any;
    try {
      body = await parseRequestBody(req);
    } catch {
      return sendJson(res, 400, {
        error: 'صيغة البيانات المرسلة إلى الخادم غير صالحة (JSON غير مكتمل).',
      });
    }

    const { fileNames = [], digest, rulesSummary = '' } = body || {};

    if (!digest || typeof digest !== 'object') {
      return sendJson(res, 400, {
        error: 'لم يتم إرسال ملخص حركات البصمة للمراجعة.',
      });
    }

    const ai = getGemini();
    if (!ai) {
      return sendJson(res, 503, {
        error:
          'مفتاح GEMINI_API_KEY غير مُعرّف على خادم Vercel. يرجى إضافته في إعدادات المشروع (Environment Variables) ثم إعادة النشر.',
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
            if (Array.isArray(r.reviewReasons) && r.reviewReasons.length) {
              tags.push(r.reviewReasons.slice(0, 2).join('/'));
            }
            return `${r.date}(${r.dayNameAr || ''}) ${r.checkIn}->${r.checkOut}${
              r.checkOutDate && r.checkOutDate !== r.date ? `(${r.checkOutDate})` : ''
            } ${r.actualWorkedHours || 0}س [${r.status}]${tags.length ? ' ' + tags.join(' ') : ''}`;
          });
        return `موظف ${c.employeeCode} (${c.employeeName}) أعلام:[${(c.flags || []).join(',')}]\n  خام: ${
          (c.rawPunches || []).slice(0, 16).join(' | ') || 'غير مرفق'
        }\n  سجلات: ${recs.join(' || ')}`;
      })
      .join('\n');

    const systemInstruction = `أنت مدقق موارد بشرية وأنظمة بصمة خبير.
قواعد الورديات:
- السبت-الخميس: وردية1 (08:00-16:00)، وردية2 (16:00-23:00)، وردية3 (23:00-08:00 اليوم التالي).
- الجمعة: وردية1 (08:00-20:00)، وردية2 (20:00-08:00 السبت).
- التدوير الأسبوعي: 3 ← 2 ← 1 ← 3.
ركّز على الحالات الحرجة فقط: تبديل متصل بدون فاصل (Back-to-Back مثل الجمعة 20:00←08:00 السبت ثم 08:00←16:00)، البصمة المزدوجة 08:00، نقص البصمات، التكرار، الساعات غير الطبيعية (>13س أو <3س)، والإضافي الكبير المعلّق.
اكتب بالعربية المختصرة جداً والمهنية (بحد أقصى 8 حالات مرتبة من الأهم للأقل، وجملة أو جملتين لكل شرح). اجعل can_auto_fix=true فقط عند وجود تصحيح مؤكد مباشرة من البصمات الخام.`;

    const payloadText = `ملفات: ${
      Array.isArray(fileNames) && fileNames.length > 0 ? fileNames.join('، ') : 'الجدول الحالي'
    }
${rulesSummary ? `إعدادات: ${rulesSummary}\n` : ''}إحصائيات: ${digest.totalRecords ?? 0} سجل | ${
      digest.totalEmployees ?? 0
    } موظف | ${digest.totalRawPunches ?? 0} بصمة خام | مكرر محذوف:${
      digest.totalDuplicatesRemoved ?? 0
    } | ناقص:${digest.incompleteCount ?? 0} | متصل:${digest.doubleShiftCount ?? 0} | عابر ليل:${
      digest.crossMidnightCount ?? 0
    } | إضافي معلق:${digest.largeOvertimeCount ?? 0} | غير طبيعي:${
      digest.abnormalHoursCount ?? 0
    } | موظفون مرصودون:${digest.flaggedEmployeesCount ?? 0}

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

    const rawText = interaction?.output_text?.trim() || '';
    if (!rawText) {
      return sendJson(res, 502, {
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
        return sendJson(res, 502, {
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

    return sendJson(res, 200, {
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
    console.error('Error in Vercel /api/ai/review-attendance:', error);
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
      return sendJson(res, 401, {
        error:
          'تعذر التحقق من مفتاح خدمة الذكاء الاصطناعي (GEMINI_API_KEY) على Vercel. يرجى مراجعة المفتاح في Environment Variables.',
      });
    }

    if (
      statusCode === 429 ||
      lowerMsg.includes('quota') ||
      lowerMsg.includes('rate limit') ||
      lowerMsg.includes('resource exhausted')
    ) {
      return sendJson(res, 429, {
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
      return sendJson(res, 504, {
        error:
          'انتهت مهلة انتظار استجابة خدمة الذكاء الاصطناعي. يرجى الضغط على "تشغيل التدقيق" للمحاولة مرة أخرى.',
      });
    }

    return sendJson(res, 500, {
      error: rawMsg
        ? `تعذر إتمام المراجعة الذكية لحركات البصمة: ${rawMsg}`
        : 'حدث خطأ أثناء المراجعة الذكية لحركات البصمة.',
    });
  }
}
