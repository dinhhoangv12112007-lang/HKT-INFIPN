import crypto from 'node:crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { db } from '../db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { computeSmartMatch, haversineKm } from '../services/smartMatch.js';
import { safeJsonArray } from '../services/matchNotifier.js';
import { getUserImpact } from '../services/impact.js';
import { enrichOrder, normalizeStatusKey, transitionOrderStatus } from '../services/orderTracking.js';
import { acquireBoxLock, queryNearbyStoresGeo, releaseBoxLock } from '../services/synapseone.js';

export const rescuerRouter = Router();

function formatBoxRow(row, profile) {
  const dietaryTags = safeJsonArray(row.dietaryTags);
  const parsed = { ...row, dietaryTags };
  if (profile) {
    const match = computeSmartMatch(parsed, profile);
    return {
      ...parsed,
      distanceKm: match.distanceKm,
      matchScore: match.score,
      matchBreakdown: match.breakdown,
      matchReasons: match.reasons,
      excludedHit: match.excludedHit
    };
  }
  return parsed;
}

function getProfileForRequest(req) {
  if (req.user) {
    const p = db.prepare('SELECT * FROM smart_match_profiles WHERE userId = ?').get(req.user.id);
    if (p) {
      return {
        ...p,
        preferredCategories: safeJsonArray(p.preferredCategories),
        excludedKeywords: safeJsonArray(p.excludedKeywords),
        dietaryTags: safeJsonArray(p.dietaryTags)
      };
    }
  }
  return {
    budgetVnd: Number(req.query.maxPrice || 50000),
    lat: Number(req.query.lat || 16.0678),
    lng: Number(req.query.lng || 108.2208),
    maxDistanceKm: Number(req.query.maxDistanceKm || 8),
    pickupStart: '16:30',
    pickupEnd: '21:00',
    preferredCategories: [],
    excludedKeywords: [],
    dietaryTags: []
  };
}

rescuerRouter.get('/stores', optionalAuth, (req, res) => {
  const lat = Number(req.query.lat || 16.0678);
  const lng = Number(req.query.lng || 108.2208);
  const rows = db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM food_boxes fb WHERE fb.storeId = s.id AND fb.status = 'active' AND fb.quantityLeft > 0) AS activeBoxCount
    FROM stores s
    WHERE s.verified = 1
    ORDER BY s.id ASC
  `).all();

  const stores = rows.map((s) => ({
    ...s,
    distanceKm: haversineKm(lat, lng, s.lat, s.lng)
  }));
  return res.json({ stores });
});

rescuerRouter.get('/stores/nearby-synapse', async (req, res) => {
  const lat = Number(req.query.lat || 16.0738);
  const lng = Number(req.query.lng || 108.1499);
  const radiusMeters = Number(req.query.radiusMeters || 5000);
  const geo = await queryNearbyStoresGeo(lng, lat, radiusMeters);
  return res.json({
    source: geo.ok ? 'synapseone-postgis' : 'local-fallback',
    data: geo.data || null
  });
});

rescuerRouter.get('/boxes', optionalAuth, (req, res) => {
  const { category, maxPrice, district, maxDistanceKm, search, pickupBefore, sort = 'smart' } = req.query;
  const profile = getProfileForRequest(req);
  if (req.query.lat && req.query.lng) {
    profile.lat = Number(req.query.lat);
    profile.lng = Number(req.query.lng);
  }

  const rows = db.prepare(`
    SELECT fb.*, s.name AS storeName, s.district AS storeDistrict, s.address AS storeAddress,
      s.lat, s.lng, s.rating AS storeRating, s.category AS storeCategory
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    WHERE fb.status = 'active' AND fb.quantityLeft > 0 AND s.verified = 1
  `).all();

  let boxes = rows.map((r) => formatBoxRow(r, profile));

  if (category && category !== 'all') {
    boxes = boxes.filter((b) => b.category === category);
  }
  if (district && district !== 'all') {
    boxes = boxes.filter((b) => b.storeDistrict === district);
  }
  if (maxPrice) {
    boxes = boxes.filter((b) => b.rescuePrice <= Number(maxPrice));
  }
  if (maxDistanceKm) {
    boxes = boxes.filter((b) => b.distanceKm <= Number(maxDistanceKm));
  }
  if (pickupBefore) {
    boxes = boxes.filter((b) => b.pickupEnd <= String(pickupBefore));
  }
  if (search) {
    const q = String(search).toLowerCase().trim();
    boxes = boxes.filter((b) =>
      `${b.title} ${b.description} ${b.storeName} ${b.storeDistrict}`.toLowerCase().includes(q)
    );
  }

  if (sort === 'distance') {
    boxes.sort((a, b) => a.distanceKm - b.distanceKm);
  } else if (sort === 'price') {
    boxes.sort((a, b) => a.rescuePrice - b.rescuePrice);
  } else {
    boxes.sort((a, b) => b.matchScore - a.matchScore || a.distanceKm - b.distanceKm);
  }

  return res.json({ boxes });
});

rescuerRouter.get('/boxes/:id', optionalAuth, (req, res) => {
  const row = db.prepare(`
    SELECT fb.*, s.name AS storeName, s.district AS storeDistrict, s.address AS storeAddress,
      s.lat, s.lng, s.rating AS storeRating, s.phone AS storePhone
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    WHERE fb.id = ?
  `).get(req.params.id);

  if (!row) {
    return res.status(404).json({ error: 'Không tìm thấy gói thực phẩm.' });
  }
  const profile = getProfileForRequest(req);
  return res.json({ box: formatBoxRow(row, profile) });
});

rescuerRouter.get('/smart-match/profile', requireAuth, (req, res) => {
  let p = db.prepare('SELECT * FROM smart_match_profiles WHERE userId = ?').get(req.user.id);
  if (!p) {
    db.prepare(`
      INSERT INTO smart_match_profiles (userId, budgetVnd, areaName, lat, lng)
      VALUES (?, 45000, 'Trung tâm Hải Châu — Cầu Rồng', ?, ?)
    `).run(req.user.id, req.user.lat || 16.0678, req.user.lng || 108.2208);
    p = db.prepare('SELECT * FROM smart_match_profiles WHERE userId = ?').get(req.user.id);
  }
  return res.json({
    profile: {
      ...p,
      preferredCategories: safeJsonArray(p.preferredCategories),
      excludedKeywords: safeJsonArray(p.excludedKeywords),
      dietaryTags: safeJsonArray(p.dietaryTags)
    }
  });
});

rescuerRouter.put('/smart-match/profile', requireAuth, (req, res) => {
  const {
    budgetVnd = 45000,
    areaName = 'TP. Đà Nẵng',
    lat = 16.0678,
    lng = 108.2208,
    maxDistanceKm = 3.5,
    pickupStart = '17:00',
    pickupEnd = '20:30',
    preferredCategories = [],
    excludedKeywords = [],
    dietaryTags = []
  } = req.body || {};

  db.prepare(`
    INSERT INTO smart_match_profiles (
      userId, budgetVnd, areaName, lat, lng, maxDistanceKm,
      pickupStart, pickupEnd, preferredCategories, excludedKeywords, dietaryTags, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(userId) DO UPDATE SET
      budgetVnd = excluded.budgetVnd,
      areaName = excluded.areaName,
      lat = excluded.lat,
      lng = excluded.lng,
      maxDistanceKm = excluded.maxDistanceKm,
      pickupStart = excluded.pickupStart,
      pickupEnd = excluded.pickupEnd,
      preferredCategories = excluded.preferredCategories,
      excludedKeywords = excluded.excludedKeywords,
      dietaryTags = excluded.dietaryTags,
      updatedAt = datetime('now')
  `).run(
    req.user.id,
    Number(budgetVnd),
    String(areaName),
    Number(lat),
    Number(lng),
    Number(maxDistanceKm),
    String(pickupStart),
    String(pickupEnd),
    JSON.stringify(Array.isArray(preferredCategories) ? preferredCategories : []),
    JSON.stringify(Array.isArray(excludedKeywords) ? excludedKeywords : []),
    JSON.stringify(Array.isArray(dietaryTags) ? dietaryTags : [])
  );

  const updated = db.prepare('SELECT * FROM smart_match_profiles WHERE userId = ?').get(req.user.id);
  const profile = {
    ...updated,
    preferredCategories: safeJsonArray(updated.preferredCategories),
    excludedKeywords: safeJsonArray(updated.excludedKeywords),
    dietaryTags: safeJsonArray(updated.dietaryTags)
  };

  const rows = db.prepare(`
    SELECT fb.*, s.name AS storeName, s.district AS storeDistrict, s.address AS storeAddress, s.lat, s.lng, s.rating AS storeRating
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    WHERE fb.status = 'active' AND fb.quantityLeft > 0 AND s.verified = 1
  `).all();

  const recommendations = rows
    .map((r) => formatBoxRow(r, profile))
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 5);

  return res.json({ profile, recommendations });
});

rescuerRouter.post('/orders', requireAuth, async (req, res) => {
  const { boxId, quantity = 1, paymentMethod = 'momo' } = req.body || {};
  const qty = Math.max(1, Math.min(5, Number(quantity || 1)));
  if (!boxId) {
    return res.status(400).json({ error: 'Thiếu mã gói thực phẩm (boxId).' });
  }
  if (!['momo', 'vnpay', 'cash'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'Phương thức thanh toán không hợp lệ.' });
  }

  const lock = await acquireBoxLock(boxId, `user-${req.user.id}`);
  try {
    const box = db.prepare('SELECT * FROM food_boxes WHERE id = ?').get(boxId);
    if (!box || box.status !== 'active') {
      return res.status(404).json({ error: 'Gói thực phẩm không còn mở bán.' });
    }
    if (box.quantityLeft < qty) {
      return res.status(409).json({ error: `Chỉ còn ${box.quantityLeft} gói tại cửa hàng.` });
    }

    const totalVnd = box.rescuePrice * qty;
    const savedVnd = Math.max(0, (box.originalPrice - box.rescuePrice) * qty);
    const weightKg = Number((box.weightKg * qty).toFixed(2));
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const orderCode = `LP-DN-${Date.now().toString().slice(-4)}-${suffix}`;
    const qrToken = `QR-${orderCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const pickupWindow = `${box.pickupStart}–${box.pickupEnd}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      const freshBox = db.prepare('SELECT quantityLeft FROM food_boxes WHERE id = ?').get(boxId);
      if (!freshBox || freshBox.quantityLeft < qty) {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: 'Gói vừa được đặt hết, vui lòng chọn gói khác.' });
      }
      const nextLeft = freshBox.quantityLeft - qty;
      db.prepare(`
        UPDATE food_boxes
        SET quantityLeft = ?, status = CASE WHEN ? = 0 THEN 'sold_out' ELSE status END
        WHERE id = ?
      `).run(nextLeft, nextLeft, boxId);

      const info = db.prepare(`
        INSERT INTO orders (
          orderCode, boxId, storeId, userId, quantity, totalVnd, savedVnd, weightKg,
          paymentMethod, paymentStatus, status, qrToken, pickupWindow
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'pending', ?, ?)
      `).run(orderCode, box.id, box.storeId, req.user.id, qty, totalVnd, savedVnd, weightKg, paymentMethod, qrToken, pickupWindow);

      db.prepare(`
        INSERT INTO order_status_history (orderId, status, note, actorRole, actorName)
        VALUES (?, 'pending', ?, 'rescuer', ?)
      `).run(
        info.lastInsertRowid,
        `Đặt giữ ${qty} gói qua ${paymentMethod.toUpperCase()}, đang chờ cửa hàng xác nhận.`,
        req.user.name || 'Người mua'
      );

      db.prepare(`
        INSERT INTO notifications (userId, type, title, body, boxId)
        VALUES (?, 'order', ?, ?, ?)
      `).run(
        req.user.id,
        `Đặt thành công ${orderCode}`,
        `Đơn đang chờ cửa hàng xác nhận. Bạn có thể theo dõi tiến độ & lấy mã QR cho khung ${pickupWindow}.`,
        box.id
      );
      db.exec('COMMIT');

      const order = db.prepare(`
        SELECT o.*, fb.title AS boxTitle, fb.category AS boxCategory, s.name AS storeName, s.address AS storeAddress, s.district AS storeDistrict
        FROM orders o
        JOIN food_boxes fb ON fb.id = o.boxId
        JOIN stores s ON s.id = o.storeId
        WHERE o.id = ?
      `).get(info.lastInsertRowid);

      const qrDataUrl = await QRCode.toDataURL(
        JSON.stringify({ orderCode: order.orderCode, qrToken: order.qrToken }),
        { width: 220, margin: 1 }
      );

      return res.status(201).json({ order: { ...enrichOrder(order), qrDataUrl } });
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw err;
    }
  } finally {
    await releaseBoxLock(boxId, lock.token);
  }
});

rescuerRouter.get('/orders/mine', requireAuth, async (req, res) => {
  const rows = db.prepare(`
    SELECT o.*, fb.title AS boxTitle, fb.category AS boxCategory, fb.allergens, fb.storageCondition,
      s.name AS storeName, s.address AS storeAddress, s.district AS storeDistrict,
      r.id AS reviewId, r.providerRating AS reviewProviderRating, r.pickupRating AS reviewPickupRating
    FROM orders o
    JOIN food_boxes fb ON fb.id = o.boxId
    JOIN stores s ON s.id = o.storeId
    LEFT JOIN reviews r ON r.orderId = o.id
    WHERE o.userId = ?
    ORDER BY o.createdAt DESC, o.id DESC
  `).all(req.user.id);

  const enrichedAll = await Promise.all(
    rows.map(async (o) => ({
      ...enrichOrder(o),
      hasReviewed: Boolean(o.reviewId),
      qrDataUrl: await QRCode.toDataURL(
        JSON.stringify({ orderCode: o.orderCode, qrToken: o.qrToken }),
        { width: 180, margin: 1 }
      )
    }))
  );

  const counts = {
    all: enrichedAll.length,
    pending: 0,
    confirmed: 0,
    preparing: 0,
    handed_over: 0,
    completed: 0,
    cancelled: 0
  };
  for (const ord of enrichedAll) {
    if (counts[ord.normalizedStatus] !== undefined) counts[ord.normalizedStatus] += 1;
  }

  const statusFilter = req.query.status;
  const orders =
    statusFilter && statusFilter !== 'all'
      ? enrichedAll.filter((o) => o.normalizedStatus === normalizeStatusKey(String(statusFilter)))
      : enrichedAll;

  return res.json({ orders, counts });
});

rescuerRouter.get('/orders/:orderId', requireAuth, async (req, res) => {
  const row = db.prepare(`
    SELECT o.*, fb.title AS boxTitle, fb.category AS boxCategory, fb.allergens, fb.storageCondition,
      s.name AS storeName, s.address AS storeAddress, s.district AS storeDistrict, s.ownerUserId,
      u.name AS customerName
    FROM orders o
    JOIN food_boxes fb ON fb.id = o.boxId
    JOIN stores s ON s.id = o.storeId
    JOIN users u ON u.id = o.userId
    WHERE o.id = ?
  `).get(req.params.orderId);

  if (!row) {
    return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
  }
  const allowed = req.user.role === 'admin' || row.userId === req.user.id || row.ownerUserId === req.user.id;
  if (!allowed) {
    return res.status(403).json({ error: 'Bạn không có quyền xem đơn hàng này.' });
  }

  const qrDataUrl = await QRCode.toDataURL(
    JSON.stringify({ orderCode: row.orderCode, qrToken: row.qrToken }),
    { width: 220, margin: 1 }
  );
  return res.json({ order: { ...enrichOrder(row), qrDataUrl } });
});

rescuerRouter.post('/orders/:orderId/cancel', requireAuth, async (req, res, next) => {
  try {
    const { reason = '' } = req.body || {};
    const result = await transitionOrderStatus({
      orderId: Number(req.params.orderId),
      nextStatus: 'cancelled',
      actor: req.user,
      cancelReason: reason
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

rescuerRouter.post('/orders/:orderId/confirm-received', requireAuth, async (req, res, next) => {
  try {
    const result = await transitionOrderStatus({
      orderId: Number(req.params.orderId),
      nextStatus: 'completed',
      actor: req.user,
      note: 'Người mua xác nhận đã nhận đủ gói thực phẩm.'
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

rescuerRouter.get('/impact/me', requireAuth, (req, res) => {
  return res.json({ impact: getUserImpact(req.user.id) });
});

rescuerRouter.get('/notifications', requireAuth, (req, res) => {
  const notifications = db.prepare(`
    SELECT * FROM notifications
    WHERE userId = ?
    ORDER BY id DESC
    LIMIT 30
  `).all(req.user.id);
  return res.json({ notifications });
});

rescuerRouter.post('/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET isRead = 1 WHERE id = ? AND userId = ?').run(req.params.id, req.user.id);
  return res.json({ ok: true });
});
