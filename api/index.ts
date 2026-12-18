import express from 'express';
import {
  createApiRouter,
  safeJsonBodyMiddleware,
  jsonBodyErrorMiddleware,
} from '../server/apiRouter';

const app = express();

app.use(safeJsonBodyMiddleware);
app.use(jsonBodyErrorMiddleware);

// Mount all AI, health, and attendance geofencing routes under /api
app.use('/api', createApiRouter());

// Biometric direct TCP/IP endpoints require a persistent Node server with LAN/VPN/port-forwarding access
app.post('/api/biometric/test-device', (_req, res) => {
  return res.status(501).json({
    success: false,
    latencyMs: 0,
    message:
      'فحص جهاز البصمة عبر TCP المباشر يتطلب تشغيل الخادم المحلي (Node.js) ولا يعمل داخل دوال Vercel Serverless.',
  });
});

app.post('/api/biometric/sync-device', (_req, res) => {
  return res.status(501).json({
    success: false,
    logs: [],
    message:
      'المزامنة المباشرة مع جهاز البصمة عبر TCP تتطلب تشغيل الخادم المحلي (Node.js). يمكنك رفع ملفات الحضور (Excel / DAT) مباشرة.',
  });
});

// Always return clean JSON 404 for unknown API paths
app.all('/api/*', (req, res) => {
  return res.status(404).json({
    error: `مسار API غير موجود: ${req.method} ${req.originalUrl}`,
  });
});

export default app;
