import { Router } from 'express';
import { db } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { enrichOrder } from '../services/orderTracking.js';
import { getSynapseHealth, syncStoreGeo } from '../services/synapseone.js';

export const adminRouter = Router();

adminRouter.use(requireRole('admin'));

adminRouter.get('/overview', async (_req, res) => {
  const totals = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM users) AS totalUsers,
      (SELECT COUNT(*) FROM stores WHERE verified = 1) AS verifiedStores,
      (SELECT COUNT(*) FROM stores WHERE verified = 0) AS pendingStores,
      (SELECT COUNT(*) FROM food_boxes WHERE status = 'active') AS activeBoxes,
      (SELECT COALESCE(SUM(quantity), 0) FROM orders WHERE status IN ('picked_up', 'completed')) AS totalBoxesRescued,
      (SELECT COALESCE(SUM(savedVnd), 0) FROM orders WHERE status IN ('picked_up', 'completed')) AS totalSavedVnd,
      (SELECT ROUND(COALESCE(SUM(weightKg), 0), 2) FROM orders WHERE status IN ('picked_up', 'completed')) AS totalWeightKg
  `).get();

  const byDistrict = db.prepare(`
    SELECT
      s.district,
      COUNT(DISTINCT s.id) AS storeCount,
      COALESCE(SUM(CASE WHEN o.status IN ('picked_up', 'completed') THEN o.quantity ELSE 0 END), 0) AS boxesRescued,
      ROUND(COALESCE(SUM(CASE WHEN o.status IN ('picked_up', 'completed') THEN o.weightKg ELSE 0 END), 0), 2) AS weightKg
    FROM stores s
    LEFT JOIN orders o ON o.storeId = s.id
    WHERE s.verified = 1
    GROUP BY s.district
    ORDER BY boxesRescued DESC
  `).all();

  const campaigns = db.prepare('SELECT * FROM campaigns ORDER BY id DESC').all();
  const synapse = await getSynapseHealth();

  return res.json({ totals, byDistrict, campaigns, synapse });
});

adminRouter.get('/stores', (_req, res) => {
  const stores = db.prepare(`
    SELECT s.*, u.name AS ownerName, u.email AS ownerEmail,
      (SELECT COUNT(*) FROM food_boxes fb WHERE fb.storeId = s.id AND fb.status != 'removed') AS boxCount
    FROM stores s
    LEFT JOIN users u ON u.id = s.ownerUserId
    ORDER BY s.verified ASC, s.id DESC
  `).all();
  return res.json({ stores });
});

adminRouter.patch('/stores/:storeId/verify', async (req, res) => {
  const { verified } = req.body || {};
  const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(req.params.storeId);
  if (!store) return res.status(404).json({ error: 'Không tìm thấy cửa hàng.' });

  const nextVerified = verified ? 1 : 0;
  db.prepare('UPDATE stores SET verified = ? WHERE id = ?').run(nextVerified, store.id);
  const updated = db.prepare('SELECT * FROM stores WHERE id = ?').get(store.id);

  let geoSynced = false;
  if (nextVerified === 1) {
    const sync = await syncStoreGeo(updated);
    geoSynced = Boolean(sync.ok);
  }
  return res.json({ store: updated, geoSynced });
});

adminRouter.get('/users', (_req, res) => {
  const users = db.prepare(`
    SELECT id, email, name, role, district, phone, createdAt
    FROM users
    ORDER BY id DESC
  `).all();
  return res.json({ users });
});

adminRouter.get('/boxes', (_req, res) => {
  const boxes = db.prepare(`
    SELECT fb.*, s.name AS storeName, s.district AS storeDistrict
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    ORDER BY fb.id DESC
  `).all();
  return res.json({ boxes });
});

adminRouter.patch('/boxes/:boxId/status', (req, res) => {
  const { status } = req.body || {};
  if (!['active', 'paused', 'removed'].includes(status)) {
    return res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
  }
  db.prepare('UPDATE food_boxes SET status = ? WHERE id = ?').run(status, req.params.boxId);
  return res.json({ box: db.prepare('SELECT * FROM food_boxes WHERE id = ?').get(req.params.boxId) });
});

adminRouter.get('/orders', (_req, res) => {
  const rows = db.prepare(`
    SELECT o.*, fb.title AS boxTitle, s.name AS storeName, s.district AS storeDistrict, u.name AS customerName
    FROM orders o
    JOIN food_boxes fb ON fb.id = o.boxId
    JOIN stores s ON s.id = o.storeId
    JOIN users u ON u.id = o.userId
    ORDER BY o.id DESC
    LIMIT 50
  `).all();
  return res.json({ orders: rows.map(enrichOrder) });
});

adminRouter.post('/campaigns', (req, res) => {
  const { title, district = 'Hải Châu', description, targetBoxes = 100 } = req.body || {};
  if (!title || !description) {
    return res.status(400).json({ error: 'Vui lòng nhập tên và mô tả chiến dịch.' });
  }
  const info = db.prepare(`
    INSERT INTO campaigns (title, district, description, targetBoxes, status)
    VALUES (?, ?, ?, ?, 'active')
  `).run(String(title).trim(), String(district), String(description).trim(), Number(targetBoxes));
  return res.status(201).json({ campaign: db.prepare('SELECT * FROM campaigns WHERE id = ?').get(info.lastInsertRowid) });
});

adminRouter.patch('/campaigns/:id', (req, res) => {
  const { status } = req.body || {};
  if (!['active', 'ended'].includes(status)) {
    return res.status(400).json({ error: 'Trạng thái chiến dịch không hợp lệ.' });
  }
  db.prepare('UPDATE campaigns SET status = ? WHERE id = ?').run(status, req.params.id);
  return res.json({ campaign: db.prepare('SELECT * FROM campaigns WHERE id = ?').get(req.params.id) });
});
