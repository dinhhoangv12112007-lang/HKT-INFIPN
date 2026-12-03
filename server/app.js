import path from 'node:path';
import express from 'express';
import { config, ROOT_DIR } from './config.js';
import { db, initSchema, seedIfEmpty } from './db.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { rescuerRouter } from './routes/rescuer.js';
import { storeRouter } from './routes/store.js';
import { cartRouter } from './routes/cart.js';
import { communityAdminRouter, communityRouter } from './routes/community.js';
import { tier2Router } from './routes/tier2.js';
import { chatRouter } from './routes/chat.js';
import { getSynapseHealth } from './services/synapseone.js';

export function createApp() {
  initSchema();
  seedIfEmpty();

  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.use('/uploads', express.static(config.uploadsDir));
  app.use('/vendor/libphonenumber-js.min.js', express.static(path.join(ROOT_DIR, 'node_modules', 'libphonenumber-js', 'bundle', 'libphonenumber-js.min.js')));
  app.use('/vendor/flag-icons', express.static(path.join(ROOT_DIR, 'node_modules', 'flag-icons')));
  app.use(express.static(path.join(ROOT_DIR, 'public')));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'loop-danang',
      city: 'Đà Nẵng',
      demoAuthEnabled: config.demoAuthEnabled
    });
  });

  app.get('/api/synapse/status', async (_req, res) => {
    const health = await getSynapseHealth();
    res.json(health);
  });

  app.get('/api/public/stats', (_req, res) => {
    const raw = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM stores WHERE verified = 1) AS activeStores,
        (SELECT COUNT(*) FROM food_boxes WHERE status = 'active' AND quantityLeft > 0) AS activeBoxes,
        (SELECT COALESCE(SUM(quantityTotal), 0) FROM food_boxes WHERE status != 'removed') AS totalSharedUnits,
        (SELECT COALESCE(SUM(quantity), 0) FROM orders WHERE status = 'picked_up') AS rescuedBoxes,
        (SELECT COALESCE(SUM(quantity), 0) FROM orders WHERE status = 'reserved') AS reservedBoxes,
        (SELECT ROUND(COALESCE(SUM(weightKg), 0), 2) FROM orders WHERE status = 'picked_up') AS rescuedKg,
        (SELECT COALESCE(SUM(savedVnd), 0) FROM orders WHERE status = 'picked_up') AS savedVnd,
        (SELECT COUNT(*) FROM users) AS totalUsers,
        (SELECT COUNT(DISTINCT userId) FROM orders WHERE status != 'cancelled') AS connectedRescuers
    `).get();
    const rescuedKg = Number(raw?.rescuedKg || 0);
    const stats = {
      ...raw,
      rescuedKg,
      co2SavedKg: Number((rescuedKg * 2.5).toFixed(2))
    };
    const byCategory = db.prepare(`
      SELECT category, COUNT(*) AS boxCount, COALESCE(SUM(quantityLeft), 0) AS unitsLeft
      FROM food_boxes
      WHERE status = 'active' AND quantityLeft > 0
      GROUP BY category
      ORDER BY boxCount DESC
    `).all();
    const campaigns = db.prepare("SELECT * FROM campaigns WHERE status = 'active' ORDER BY id DESC").all();
    res.json({ stats, byCategory, campaigns });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/community', communityRouter);
  app.use('/api/admin/community', communityAdminRouter);
  // Chat 2 chiều Khách hàng ↔ Chủ quán (bộ nhớ server) — gắn trước các router '/api' dùng chung tiền tố
  app.use('/api/chat', chatRouter);
  // Phiên 8A: Tầng 2 (/api/tier2/*, /api/store/boxes/:id/transfer-tier2, /api/kyb/*, /api/admin/kyb*) — gắn trước /api, /api/store, /api/admin
  app.use('/api', tier2Router);
  app.use('/api', rescuerRouter);
  app.use('/api/store', storeRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/admin', adminRouter);

  app.use((err, _req, res, _next) => {
    console.error('[LOOP Error]', err);
    res.status(err.status || 500).json({ error: err.message || 'Lỗi máy chủ nội bộ.' });
  });

  // SPA fallback for client routes
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(ROOT_DIR, 'public', 'index.html'));
  });

  return app;
}
