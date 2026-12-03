import crypto from 'node:crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { db, extractIdempotencyKey, claimIdempotencyKey, saveIdempotencyKey } from '../db.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { computeSmartMatch, haversineKm } from '../services/smartMatch.js';
import { safeJsonArray } from '../services/matchNotifier.js';
import { getUserImpact } from '../services/impact.js';
import { acquireBoxLock, queryNearbyStoresGeo, releaseBoxLock } from '../services/synapseone.js';

export const rescuerRouter = Router();

function normalizeBoxImages(row) {
  const extra = safeJsonArray(row.imagesJson);
  const raw = [row.imageUrl, ...extra]
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter(Boolean);
  return [...new Set(raw)];
}

function formatBoxRow(row, profile, favSet = null) {
  const dietaryTags = safeJsonArray(row.dietaryTags);
  const images = normalizeBoxImages(row);
  const isSoldOut = row.status === 'sold_out' || Number(row.quantityLeft) <= 0;
  const isFavorited = favSet ? favSet.has(Number(row.id)) : Boolean(row.isFavorited);
  const parsed = {
    ...row,
    dietaryTags,
    images,
    isSoldOut,
    isFavorited,
    pickupMethod: row.pickupMethod || 'Nhận trực tiếp tại cửa hàng bằng mã QR LOOP'
  };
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

function hasValidCoords(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return false;
  if (lat === '' || lng === '') return false;
  const nLat = Number(lat);
  const nLng = Number(lng);
  return Number.isFinite(nLat) && Number.isFinite(nLng) && !(nLat === 0 && nLng === 0) && Math.abs(nLat) <= 90 && Math.abs(nLng) <= 180;
}

rescuerRouter.get('/stores', optionalAuth, (req, res) => {
  const lat = Number(req.query.lat || 16.0678);
  const lng = Number(req.query.lng || 108.2208);
  const { search, province, district, category } = req.query;
  const rows = db.prepare(`
    SELECT s.*,
      u.name AS ownerName,
      u.avatar AS ownerAvatar,
      (SELECT fb.imageUrl FROM food_boxes fb WHERE fb.storeId = s.id AND fb.status = 'active' AND fb.quantityLeft > 0 ORDER BY fb.id DESC LIMIT 1) AS previewImage,
      (SELECT COUNT(*) FROM food_boxes fb WHERE fb.storeId = s.id AND fb.status = 'active' AND fb.quantityLeft > 0) AS activeBoxCount,
      (SELECT COUNT(*) FROM orders o WHERE o.storeId = s.id AND o.status = 'picked_up') AS completedOrders
    FROM stores s
    LEFT JOIN users u ON u.id = s.ownerUserId
    WHERE s.verified = 1
    ORDER BY s.id ASC
  `).all();

  let stores = rows.map((s) => {
    const valid = hasValidCoords(s.lat, s.lng);
    return {
      ...s,
      province: s.province || 'TP. Đà Nẵng',
      hasChatChannel: Boolean(s.hasChatChannel && s.ownerUserId),
      hasCoordinates: valid,
      lat: valid ? Number(s.lat) : null,
      lng: valid ? Number(s.lng) : null,
      distanceKm: valid ? haversineKm(lat, lng, Number(s.lat), Number(s.lng)) : null
    };
  });

  if (province && province !== 'all') {
    const p = String(province).trim().toLowerCase();
    stores = stores.filter((s) => String(s.province || '').toLowerCase() === p);
  }
  if (district && district !== 'all') {
    const d = String(district).trim().toLowerCase();
    stores = stores.filter((s) => String(s.district || '').toLowerCase() === d);
  }
  if (category && category !== 'all') {
    const c = String(category).trim().toLowerCase();
    stores = stores.filter((s) => String(s.category || '').toLowerCase() === c);
  }
  if (search) {
    const q = String(search).toLowerCase().trim();
    stores = stores.filter((s) =>
      `${s.name} ${s.address} ${s.district} ${s.province || ''} ${s.ownerName || ''} ${s.description || ''}`.toLowerCase().includes(q)
    );
  }

  return res.json({ stores });
});

rescuerRouter.get('/stores/:id', optionalAuth, (req, res) => {
  const storeId = Number(req.params.id);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(404).json({ error: 'Không tìm thấy cửa hàng.' });
  }
  const lat = Number(req.query.lat || 16.0678);
  const lng = Number(req.query.lng || 108.2208);

  const row = db.prepare(`
    SELECT s.*,
      u.name AS ownerName,
      u.avatar AS ownerAvatar,
      (SELECT fb.imageUrl FROM food_boxes fb WHERE fb.storeId = s.id AND fb.status = 'active' AND fb.quantityLeft > 0 ORDER BY fb.id DESC LIMIT 1) AS previewImage,
      (SELECT COUNT(*) FROM food_boxes fb WHERE fb.storeId = s.id AND fb.status = 'active' AND fb.quantityLeft > 0) AS activeBoxCount,
      (SELECT COUNT(*) FROM orders o WHERE o.storeId = s.id AND o.status = 'picked_up') AS completedOrders
    FROM stores s
    LEFT JOIN users u ON u.id = s.ownerUserId
    WHERE s.id = ?
  `).get(storeId);

  if (!row) {
    return res.status(404).json({ error: 'Không tìm thấy cửa hàng.' });
  }
  if (!row.verified && req.user?.role !== 'admin' && req.user?.id !== row.ownerUserId) {
    return res.status(404).json({ error: 'Không tìm thấy cửa hàng.' });
  }

  const valid = hasValidCoords(row.lat, row.lng);
  const store = {
    ...row,
    province: row.province || 'TP. Đà Nẵng',
    hasChatChannel: Boolean(row.hasChatChannel && row.ownerUserId),
    hasCoordinates: valid,
    lat: valid ? Number(row.lat) : null,
    lng: valid ? Number(row.lng) : null,
    distanceKm: valid ? haversineKm(lat, lng, Number(row.lat), Number(row.lng)) : null
  };

  const boxRows = db.prepare(`
    SELECT fb.*, s.name AS storeName, s.district AS storeDistrict, s.address AS storeAddress,
      s.lat, s.lng, s.rating AS storeRating, s.category AS storeCategory,
      u.name AS ownerName, u.avatar AS ownerAvatar
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    LEFT JOIN users u ON u.id = s.ownerUserId
    WHERE fb.storeId = ? AND fb.status = 'active' AND fb.quantityLeft > 0
    ORDER BY fb.id DESC
  `).all(store.id);

  const profile = getProfileForRequest(req);
  const favSet = req.user
    ? new Set(db.prepare('SELECT boxId FROM favorites WHERE userId = ?').all(req.user.id).map((r) => Number(r.boxId)))
    : null;
  const boxes = boxRows.map((b) => formatBoxRow(b, profile, favSet));

  return res.json({ store, boxes });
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
      s.lat, s.lng, s.rating AS storeRating, s.category AS storeCategory,
      u.name AS ownerName, u.avatar AS ownerAvatar
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    LEFT JOIN users u ON u.id = s.ownerUserId
    WHERE fb.status = 'active' AND fb.quantityLeft > 0 AND s.verified = 1
  `).all();

  const favSet = req.user
    ? new Set(db.prepare('SELECT boxId FROM favorites WHERE userId = ?').all(req.user.id).map((r) => Number(r.boxId)))
    : null;

  let boxes = rows.map((r) => formatBoxRow(r, profile, favSet));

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
  } else if (sort === 'newest') {
    boxes.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || Number(b.id) - Number(a.id));
  } else {
    boxes.sort((a, b) => b.matchScore - a.matchScore || a.distanceKm - b.distanceKm);
  }

  return res.json({ boxes });
});

rescuerRouter.get('/boxes/:id', optionalAuth, (req, res) => {
  const boxId = Number(req.params.id);
  if (!Number.isInteger(boxId) || boxId <= 0) {
    return res.status(404).json({ error: 'Không tìm thấy gói thực phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }

  const row = db.prepare(`
    SELECT fb.*, s.name AS storeName, s.district AS storeDistrict, s.address AS storeAddress,
      s.lat, s.lng, s.rating AS storeRating, s.phone AS storePhone,
      s.description AS storeDescription, s.category AS storeCategory,
      s.verified AS storeVerified, s.ownerUserId AS storeOwnerUserId,
      (s.hasChatChannel = 1 AND s.ownerUserId IS NOT NULL) AS storeHasChatChannel,
      u.name AS ownerName, u.avatar AS ownerAvatar,
      (SELECT COUNT(*) FROM orders o WHERE o.storeId = s.id AND o.status = 'picked_up') AS storeCompletedOrders
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    LEFT JOIN users u ON u.id = s.ownerUserId
    WHERE fb.id = ?
  `).get(boxId);

  if (!row) {
    return res.status(404).json({ error: 'Không tìm thấy gói thực phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }
  if (row.status === 'removed') {
    return res.status(410).json({ error: 'Sản phẩm này đã bị xóa hoặc không còn tồn tại.', code: 'PRODUCT_REMOVED' });
  }
  if (!row.storeVerified && req.user?.role !== 'admin' && req.user?.id !== row.storeOwnerUserId) {
    return res.status(404).json({ error: 'Không tìm thấy gói thực phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }

  const favRow = req.user
    ? db.prepare('SELECT 1 FROM favorites WHERE userId = ? AND boxId = ?').get(req.user.id, row.id)
    : null;
  const profile = getProfileForRequest(req);
  if (req.query.lat && req.query.lng) {
    profile.lat = Number(req.query.lat);
    profile.lng = Number(req.query.lng);
  }
  return res.json({ box: formatBoxRow({ ...row, storeHasChatChannel: Boolean(row.storeHasChatChannel), isFavorited: Boolean(favRow) }, profile) });
});

rescuerRouter.post('/boxes/:id/contact', requireAuth, (req, res) => {
  const boxId = Number(req.params.id);
  if (!Number.isInteger(boxId) || boxId <= 0) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }
  const cleanMessage = String(req.body?.message || '').trim();
  if (cleanMessage.length < 3 || cleanMessage.length > 1000) {
    return res.status(400).json({ error: 'Vui lòng nhập nội dung tin nhắn từ 3 đến 1000 ký tự.' });
  }

  const box = db.prepare(`
    SELECT fb.id, fb.title, fb.status, fb.storeId,
      s.name AS storeName, s.phone AS storePhone, s.verified AS storeVerified, s.ownerUserId AS storeOwnerUserId
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    WHERE fb.id = ?
  `).get(boxId);

  if (!box) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }
  if (box.status === 'removed') {
    return res.status(410).json({ error: 'Sản phẩm đã bị xóa, không thể liên hệ.', code: 'PRODUCT_REMOVED' });
  }
  if (!box.storeVerified && req.user.role !== 'admin' && req.user.id !== box.storeOwnerUserId) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }

  const info = db.prepare(`
    INSERT INTO seller_messages (boxId, storeId, senderUserId, recipientUserId, message)
    VALUES (?, ?, ?, ?, ?)
  `).run(box.id, box.storeId, req.user.id, box.storeOwnerUserId || null, cleanMessage);

  if (box.storeOwnerUserId && box.storeOwnerUserId !== req.user.id) {
    db.prepare(`
      INSERT INTO notifications (userId, type, title, body, boxId)
      VALUES (?, 'message', ?, ?, ?)
    `).run(
      box.storeOwnerUserId,
      `Tin nhắn mới về ${box.title}`,
      `${req.user.name}: ${cleanMessage}`,
      box.id
    );
  }

  const contact = db.prepare('SELECT id, boxId, storeId, message, createdAt FROM seller_messages WHERE id = ?').get(info.lastInsertRowid);
  return res.status(201).json({
    ok: true,
    contact,
    storeName: box.storeName,
    storePhone: box.storePhone || '',
    message: 'Đã gửi tin nhắn tới người đăng sản phẩm!'
  });
});

rescuerRouter.get('/favorites', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT fb.*, s.name AS storeName, s.district AS storeDistrict, s.address AS storeAddress,
      s.lat, s.lng, s.rating AS storeRating, s.category AS storeCategory,
      u.name AS ownerName, u.avatar AS ownerAvatar
    FROM favorites f
    JOIN food_boxes fb ON fb.id = f.boxId
    JOIN stores s ON s.id = fb.storeId
    LEFT JOIN users u ON u.id = s.ownerUserId
    WHERE f.userId = ? AND fb.status != 'removed' AND s.verified = 1
    ORDER BY f.createdAt DESC, f.id DESC
  `).all(req.user.id);

  const profile = getProfileForRequest(req);
  const boxes = rows.map((r) => formatBoxRow({ ...r, isFavorited: true }, profile));
  return res.json({
    favoriteIds: boxes.map((b) => Number(b.id)),
    boxes
  });
});

rescuerRouter.post('/favorites/:boxId', requireAuth, (req, res) => {
  const boxId = Number(req.params.boxId);
  if (!Number.isInteger(boxId) || boxId <= 0) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }
  const box = db.prepare(`
    SELECT fb.id, fb.status, s.verified AS storeVerified, s.ownerUserId AS storeOwnerUserId
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    WHERE fb.id = ?
  `).get(boxId);

  if (!box) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }
  if (box.status === 'removed') {
    return res.status(410).json({ error: 'Sản phẩm đã bị xóa.', code: 'PRODUCT_REMOVED' });
  }
  if (!box.storeVerified && req.user.role !== 'admin' && req.user.id !== box.storeOwnerUserId) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }

  db.prepare('INSERT OR IGNORE INTO favorites (userId, boxId) VALUES (?, ?)').run(req.user.id, box.id);
  return res.status(201).json({ ok: true, boxId: box.id, isFavorited: true, message: 'Đã lưu vào danh sách yêu thích!' });
});

rescuerRouter.delete('/favorites/:boxId', requireAuth, (req, res) => {
  const boxId = Number(req.params.boxId);
  if (!Number.isInteger(boxId) || boxId <= 0) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm.', code: 'PRODUCT_NOT_FOUND' });
  }
  db.prepare('DELETE FROM favorites WHERE userId = ? AND boxId = ?').run(req.user.id, boxId);
  return res.json({ ok: true, boxId, isFavorited: false, message: 'Đã bỏ khỏi danh sách yêu thích.' });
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
  const qty = Number(quantity);
  if (!boxId) {
    return res.status(400).json({ error: 'Thiếu mã gói thực phẩm (boxId).' });
  }
  if (!Number.isInteger(qty) || qty < 1 || qty > 5) {
    return res.status(400).json({ error: 'Số lượng đặt phải là số nguyên từ 1 đến 5.' });
  }
  if (!['momo', 'vnpay', 'cash'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'Phương thức thanh toán không hợp lệ.' });
  }

  const idemKey = extractIdempotencyKey(req);
  const endpoint = 'POST /api/orders';
  const lock = await acquireBoxLock(boxId, `user-${req.user.id}`);
  try {
    let resultOrder = null;
    let replayBody = null;
    let replayStatus = 201;

    db.exec('BEGIN IMMEDIATE');
    try {
      const idem = claimIdempotencyKey(req.user.id, endpoint, idemKey);
      if (idem.status === 'duplicate') {
        db.exec('ROLLBACK');
        if (idem.existing?.statusCode > 0 && idem.existing.responseJson) {
          replayStatus = idem.existing.statusCode;
          replayBody = JSON.parse(idem.existing.responseJson);
        } else {
          return res.status(409).json({ error: 'Yêu cầu đặt hàng đang được xử lý hoặc bị trùng lặp.' });
        }
      } else {
        const box = db.prepare('SELECT * FROM food_boxes WHERE id = ?').get(boxId);
        if (!box || (box.status !== 'active' && box.status !== 'sold_out')) {
          db.exec('ROLLBACK');
          return res.status(404).json({ error: 'Gói thực phẩm không còn mở bán.' });
        }
        if (box.status === 'sold_out') {
          db.exec('ROLLBACK');
          return res.status(409).json({ error: 'Gói vừa được đặt hết, vui lòng chọn gói khác.' });
        }

        const updateRes = db.prepare(`
          UPDATE food_boxes
          SET quantityLeft = quantityLeft - ?,
              status = CASE WHEN quantityLeft - ? = 0 THEN 'sold_out' ELSE status END
          WHERE id = ? AND status = 'active' AND quantityLeft >= ?
        `).run(qty, qty, boxId, qty);

        if (updateRes.changes === 0) {
          db.exec('ROLLBACK');
          return res.status(409).json({
            error: box.quantityLeft > 0
              ? `Chỉ còn ${box.quantityLeft} gói tại cửa hàng.`
              : 'Gói vừa được đặt hết, vui lòng chọn gói khác.'
          });
        }

        const totalVnd = box.rescuePrice * qty;
        const savedVnd = Math.max(0, (box.originalPrice - box.rescuePrice) * qty);
        const weightKg = Number((box.weightKg * qty).toFixed(2));
        const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
        const orderCode = `LP-DN-${Date.now().toString().slice(-4)}-${suffix}`;
        const qrToken = `QR-${orderCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const pickupWindow = `${box.pickupStart}–${box.pickupEnd}`;

        const info = db.prepare(`
          INSERT INTO orders (
            orderCode, boxId, storeId, userId, quantity, totalVnd, savedVnd, weightKg,
            paymentMethod, paymentStatus, status, qrToken, pickupWindow
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'reserved', ?, ?)
        `).run(orderCode, box.id, box.storeId, req.user.id, qty, totalVnd, savedVnd, weightKg, paymentMethod, qrToken, pickupWindow);

        db.prepare(`
          INSERT INTO notifications (userId, type, title, body, boxId)
          VALUES (?, 'order', ?, ?, ?)
        `).run(
          req.user.id,
          `Đặt thành công ${orderCode}`,
          `Hãy mang mã QR đến cửa hàng trong khung ${pickupWindow} để nhận gói thực phẩm của bạn.`,
          box.id
        );

        resultOrder = db.prepare(`
          SELECT o.*, fb.title AS boxTitle, fb.imageUrl AS boxImageUrl, fb.category AS boxCategory, s.name AS storeName, s.address AS storeAddress, s.district AS storeDistrict
          FROM orders o
          JOIN food_boxes fb ON fb.id = o.boxId
          JOIN stores s ON s.id = o.storeId
          WHERE o.id = ?
        `).get(info.lastInsertRowid);

        saveIdempotencyKey(req.user.id, endpoint, idemKey, 201, { order: resultOrder });
        db.exec('COMMIT');
      }
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw err;
    }

    const finalOrder = replayBody?.order || resultOrder;
    const qrDataUrl = await QRCode.toDataURL(
      JSON.stringify({ orderCode: finalOrder.orderCode, qrToken: finalOrder.qrToken }),
      { width: 220, margin: 1 }
    );

    return res.status(replayBody ? replayStatus : 201).json({ order: { ...finalOrder, qrDataUrl } });
  } finally {
    await releaseBoxLock(boxId, lock.token);
  }
});

const CANCEL_WINDOW_MIN = 60;

// Số phút còn lại để hủy; 0 nếu đơn không đủ điều kiện (reserved + cash + <= 60 phút).
function cancelMinutesLeft(order) {
  if (order.status !== 'reserved' || order.paymentMethod !== 'cash') return 0;
  const createdMs = Date.parse(`${String(order.createdAt).replace(' ', 'T')}Z`);
  if (Number.isNaN(createdMs)) return 0;
  const leftMs = CANCEL_WINDOW_MIN * 60000 - (Date.now() - createdMs);
  return leftMs > 0 ? Math.ceil(leftMs / 60000) : 0;
}

rescuerRouter.post('/orders/:id/cancel', requireAuth, (req, res) => {
  db.exec('BEGIN IMMEDIATE');
  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ? AND userId = ?').get(req.params.id, req.user.id);
    if (!order) {
      db.exec('ROLLBACK');
      return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
    }
    if (order.status !== 'reserved') {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'Chỉ hủy được đơn đang chờ nhận.' });
    }
    if (order.paymentMethod !== 'cash') {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Chỉ hủy được đơn thanh toán tại quầy.' });
    }
    if (cancelMinutesLeft(order) <= 0) {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Đã quá 60 phút, không thể hủy đơn.' });
    }
    // Điều kiện status='reserved' chặn hủy hai lần.
    const upd = db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ? AND status = 'reserved'").run(order.id);
    if (upd.changes === 0) {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'Đơn đã được xử lý.' });
    }
    db.prepare(`
      UPDATE food_boxes
      SET quantityLeft = quantityLeft + ?,
          status = CASE WHEN status = 'sold_out' THEN 'active' ELSE status END
      WHERE id = ?
    `).run(order.quantity, order.boxId);
    db.exec('COMMIT');
    return res.json({ ok: true, message: 'Đã hủy đơn hàng.' });
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
});

// Người mua tự xác nhận đã nhận hàng (đơn reserved -> picked_up).
rescuerRouter.post('/orders/:id/receive', requireAuth, (req, res) => {
  const order = db.prepare('SELECT id, status FROM orders WHERE id = ? AND userId = ?').get(req.params.id, req.user.id);
  if (!order) return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
  if (order.status !== 'reserved') {
    return res.status(409).json({ error: 'Chỉ xác nhận được đơn đang chờ nhận.' });
  }
  const upd = db.prepare("UPDATE orders SET status = 'picked_up', pickedUpAt = datetime('now') WHERE id = ? AND status = 'reserved'").run(order.id);
  if (upd.changes === 0) return res.status(409).json({ error: 'Đơn đã được xử lý.' });
  return res.json({ ok: true, message: 'Đã xác nhận nhận hàng.' });
});

rescuerRouter.get('/orders/mine', requireAuth, async (req, res) => {
  const rows = db.prepare(`
    SELECT o.*, fb.title AS boxTitle, fb.imageUrl AS boxImageUrl, fb.category AS boxCategory, fb.allergens, fb.storageCondition,
      s.name AS storeName, s.address AS storeAddress, s.district AS storeDistrict
    FROM orders o
    JOIN food_boxes fb ON fb.id = o.boxId
    JOIN stores s ON s.id = o.storeId
    WHERE o.userId = ?
    ORDER BY o.createdAt DESC, o.id DESC
  `).all(req.user.id);

  const orders = await Promise.all(
    rows.map(async (o) => ({
      ...o,
      cancelMinutesLeft: cancelMinutesLeft(o),
      qrDataUrl: await QRCode.toDataURL(
        JSON.stringify({ orderCode: o.orderCode, qrToken: o.qrToken }),
        { width: 180, margin: 1 }
      )
    }))
  );
  return res.json({ orders });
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
