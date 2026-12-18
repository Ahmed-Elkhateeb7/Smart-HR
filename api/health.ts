export default function handler(_req: any, res: any) {
  const payload = {
    ok: true,
    service: 'smart-hr-api',
    runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-esm',
    geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    timestamp: new Date().toISOString(),
  };
  res.statusCode = 200;
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
  }
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(200).json(payload);
  }
  res.end(JSON.stringify(payload));
}
