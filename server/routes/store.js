import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { db } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getStoreMetrics } from '../services/bi.js';
import { dispatchSmartMatchAlertsForBox } from '../services/matchNotifier.js';
import {
  askBusinessAssistantWithAI,
  generateBoxWithAI,
  pushRescueAnalytics
} from '../services/synapseone.js';

export const storeRouter = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'].includes(ext) ? ext : '.jpg';
    cb(null, `loop-${Date.now()}-${Math.round(Math.random() * 1e6)}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }
});

function getOwnedStore(storeId, user) {
  const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId);
  if (!store) return null;
  if (user.role === 'admin' || store.ownerUserId === user.id) return store;
  return undefined;
}

storeRouter.get('/dashboard', requireRole('store', 'admin'), (req, res) => {
  const stores =
    req.user.role === 'admin'
      ? db.prepare('SELECT * FROM stores ORDER BY id ASC').all()
      : db.prepare('SELECT * FROM stores WHERE ownerUserId = ? ORDER BY id ASC').all(req.user.id);

  const selectedStoreId = Number(req.query.storeId || stores[0]?.id || 0);
  const activeStore = stores.find((s) => s.id === selectedStoreId) || stores[0] || null;

  if (!activeStore) {
    return res.json({ stores: [], activeStore: null, boxes: [], orders: [], metrics: null });
  }

  const boxes = db.prepare(`
    SELECT * FROM food_boxes
    WHERE storeId = ? AND status != 'removed'
    ORDER BY id DESC
  `).all(activeStore.id);

  const orders = db.prepare(`
    SELECT o.*, fb.title AS boxTitle, fb.imageUrl AS boxImageUrl, u.name AS customerName, u.phone AS customerPhone
    FROM orders o
    JOIN food_boxes fb ON fb.id = o.boxId
    JOIN users u ON u.id = o.userId
    WHERE o.storeId = ?
    ORDER BY o.id DESC
    LIMIT 40
  `).all(activeStore.id);

  const metrics = getStoreMetrics(activeStore.id);
  return res.json({ stores, activeStore, boxes, orders, metrics });
});

storeRouter.post('/register', requireAuth, (req, res) => {
  const {
    name,
    category = 'bakery',
    province = 'TP. Đà Nẵng',
    district = 'Hải Châu',
    address,
    lat,
    lng,
    phone = '',
    description = ''
  } = req.body || {};
  if (!name || !address) {
    return res.status(400).json({ error: 'Vui lòng nhập tên cửa hàng và địa chỉ.' });
  }
  const hasLatLng =
    lat !== undefined && lat !== null && lat !== '' &&
    lng !== undefined && lng !== null && lng !== '' &&
    Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const finalLat = hasLatLng ? Number(lat) : null;
  const finalLng = hasLatLng ? Number(lng) : null;

  const info = db.prepare(`
    INSERT INTO stores (ownerUserId, name, category, province, district, address, lat, lng, phone, description, verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `).run(
    req.user.id,
    String(name).trim(),
    String(category),
    String(province || 'TP. Đà Nẵng').trim(),
    String(district).trim(),
    String(address).trim(),
    finalLat,
    finalLng,
    String(phone),
    String(description)
  );

  if (req.user.role === 'rescuer') {
    db.prepare("UPDATE users SET role = 'store' WHERE id = ?").run(req.user.id);
  }
  const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(info.lastInsertRowid);
  return res.status(201).json({ store, message: 'Đã đăng ký cửa hàng, đang chờ Quản trị viên xác minh.' });
});

storeRouter.put('/stores/:storeId', requireRole('store', 'admin'), (req, res) => {
  const store = getOwnedStore(req.params.storeId, req.user);
  if (store === null) return res.status(404).json({ error: 'Không tìm thấy cửa hàng.' });
  if (store === undefined) return res.status(403).json({ error: 'Không có quyền chỉnh sửa cửa hàng này.' });

  const { name, province, district, address, phone, description, lat, lng } = req.body || {};
  const nextLat = lat === null ? null : (lat !== undefined && lat !== '' && Number.isFinite(Number(lat)) ? Number(lat) : store.lat);
  const nextLng = lng === null ? null : (lng !== undefined && lng !== '' && Number.isFinite(Number(lng)) ? Number(lng) : store.lng);
  db.prepare(`
    UPDATE stores SET name = ?, province = ?, district = ?, address = ?, phone = ?, description = ?, lat = ?, lng = ?
    WHERE id = ?
  `).run(
    String(name || store.name).trim(),
    String(province || store.province || 'TP. Đà Nẵng').trim(),
    String(district || store.district).trim(),
    String(address || store.address).trim(),
    String(phone ?? store.phone),
    String(description ?? store.description),
    nextLat,
    nextLng,
    store.id
  );
  return res.json({ store: db.prepare('SELECT * FROM stores WHERE id = ?').get(store.id) });
});

// Cơ chế 1 — LOOP AI: Photo + partial inputs -> AI drafts Surprise Box + flags missing safety fields
storeRouter.post('/ai-generate', requireRole('store', 'admin'), upload.single('photo'), async (req, res) => {
  const {
    storeId,
    hintText = '',
    originalPrice = 100000,
    quantity = 5,
    pickupEnd = '',
    storageNote = '',
    allergens = '',
    sampleImageUrl = ''
  } = req.body || {};

  const store = storeId ? db.prepare('SELECT * FROM stores WHERE id = ?').get(storeId) : null;
  const imageUrl = req.file ? `/uploads/${req.file.filename}` : sampleImageUrl || '/assets/bakery-box.svg';
  const imageFilename = req.file?.originalname || sampleImageUrl || 'food-surplus.jpg';

  const suggestion = await generateBoxWithAI({
    imageFilename,
    hintText,
    originalPrice,
    quantity,
    pickupEnd,
    storageNote,
    allergens,
    storeName: store?.name || 'Cửa hàng LOOP Đà Nẵng'
  });

  return res.json({
    imageUrl,
    suggestion
  });
});

storeRouter.post('/boxes', requireRole('store', 'admin'), (req, res) => {
  const {
    storeId,
    title,
    category = 'Bakery Box',
    description,
    originalPrice,
    rescuePrice,
    quantityTotal = 5,
    weightKg = 0.6,
    pickupStart = '17:30',
    pickupEnd = '20:30',
    expiryNote,
    storageCondition,
    allergens = '',
    dietaryTags = [],
    imageUrl = '/assets/bakery-box.svg',
    images = [],
    pickupMethod = 'Nhận trực tiếp tại cửa hàng bằng mã QR LOOP',
    aiGenerated = false
  } = req.body || {};

  const store = getOwnedStore(storeId, req.user);
  if (store === null) return res.status(404).json({ error: 'Không tìm thấy cửa hàng.' });
  if (store === undefined) return res.status(403).json({ error: 'Không có quyền đăng gói cho cửa hàng này.' });
  if (!store.verified) {
    return res.status(400).json({ error: 'Cửa hàng cần được Quản trị viên xác minh trước khi mở bán gói thực phẩm.' });
  }
  if (!title || !description || !originalPrice || !rescuePrice || !expiryNote || !storageCondition) {
    return res.status(400).json({
      error: 'Vui lòng xác nhận đầy đủ tên gói, mô tả, giá, hạn sử dụng khuyến nghị và điều kiện bảo quản.'
    });
  }

  const normalizedImages = Array.isArray(images)
    ? [...new Set(images.map((u) => String(u || '').trim()).filter(Boolean))]
    : [];
  const primaryImage = String(imageUrl || normalizedImages[0] || '/assets/bakery-box.svg');

  const info = db.prepare(`
    INSERT INTO food_boxes (
      storeId, title, category, description, originalPrice, rescuePrice,
      quantityTotal, quantityLeft, weightKg, pickupStart, pickupEnd,
      expiryNote, storageCondition, allergens, dietaryTags, imageUrl, imagesJson, pickupMethod, aiGenerated, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
  `).run(
    store.id,
    String(title).trim(),
    String(category),
    String(description).trim(),
    Number(originalPrice),
    Number(rescuePrice),
    Number(quantityTotal),
    Number(quantityTotal),
    Number(weightKg || 0.6),
    String(pickupStart),
    String(pickupEnd),
    String(expiryNote).trim(),
    String(storageCondition).trim(),
    String(allergens || 'Theo thành phần công bố tại quầy').trim(),
    JSON.stringify(Array.isArray(dietaryTags) ? dietaryTags : []),
    primaryImage,
    JSON.stringify(normalizedImages),
    String(pickupMethod || 'Nhận trực tiếp tại cửa hàng bằng mã QR LOOP').trim(),
    aiGenerated ? 1 : 0
  );

  const box = db.prepare('SELECT * FROM food_boxes WHERE id = ?').get(info.lastInsertRowid);
  const alerts = dispatchSmartMatchAlertsForBox(box.id);

  return res.status(201).json({
    box,
    matchedUsersCount: alerts.length,
    alerts
  });
});

storeRouter.patch('/boxes/:boxId', requireRole('store', 'admin'), (req, res) => {
  const box = db.prepare('SELECT * FROM food_boxes WHERE id = ?').get(req.params.boxId);
  if (!box) return res.status(404).json({ error: 'Không tìm thấy gói thực phẩm.' });
  const store = getOwnedStore(box.storeId, req.user);
  if (!store) return res.status(403).json({ error: 'Không có quyền cập nhật gói này.' });

  const { rescuePrice, quantityLeft, pickupStart, pickupEnd, status } = req.body || {};
  if (quantityLeft !== undefined && !Number.isFinite(Number(quantityLeft))) {
    return res.status(400).json({ error: 'Số lượng còn lại không hợp lệ.' });
  }
  if (status !== undefined && !['active', 'paused', 'sold_out', 'removed'].includes(status)) {
    return res.status(400).json({ error: 'Trạng thái gói không hợp lệ.' });
  }
  if (rescuePrice !== undefined && !(Number(rescuePrice) > 0)) {
    return res.status(400).json({ error: 'Giá cứu phải lớn hơn 0.' });
  }
  // Số còn lại luôn nằm trong [0, quantityTotal] để không bao giờ có đã bán > tổng.
  const nextQty = quantityLeft !== undefined
    ? Math.min(box.quantityTotal, Math.max(0, Math.floor(Number(quantityLeft))))
    : Math.min(box.quantityTotal, box.quantityLeft);
  const nextStatus = status || (nextQty === 0 ? 'sold_out' : box.status === 'sold_out' && nextQty > 0 ? 'active' : box.status);

  db.prepare(`
    UPDATE food_boxes
    SET rescuePrice = ?, quantityLeft = ?, pickupStart = ?, pickupEnd = ?, status = ?
    WHERE id = ?
  `).run(
    rescuePrice !== undefined ? Number(rescuePrice) : box.rescuePrice,
    nextQty,
    pickupStart || box.pickupStart,
    pickupEnd || box.pickupEnd,
    nextStatus,
    box.id
  );

  return res.json({ box: db.prepare('SELECT * FROM food_boxes WHERE id = ?').get(box.id) });
});

storeRouter.post('/orders/verify-qr', requireRole('store', 'admin'), async (req, res) => {
  const { code } = req.body || {};
  if (!code) {
    return res.status(400).json({ error: 'Vui lòng nhập mã đơn hàng hoặc mã QR.' });
  }
  let lookup = String(code).trim();
  try {
    const parsed = JSON.parse(lookup);
    if (parsed.qrToken) lookup = parsed.qrToken;
    else if (parsed.orderCode) lookup = parsed.orderCode;
  } catch {}

  const order = db.prepare(`
    SELECT o.*, s.district AS storeDistrict, s.ownerUserId, fb.title AS boxTitle
    FROM orders o
    JOIN stores s ON s.id = o.storeId
    JOIN food_boxes fb ON fb.id = o.boxId
    WHERE o.qrToken = ? OR o.orderCode = ?
  `).get(lookup, lookup);

  if (!order) {
    return res.status(404).json({ error: 'Không tìm thấy đơn hàng khớp mã QR này.' });
  }
  if (req.user.role !== 'admin' && order.ownerUserId !== req.user.id) {
    return res.status(403).json({ error: 'Đơn hàng này thuộc cửa hàng khác.' });
  }
  if (order.status === 'picked_up') {
    return res.status(409).json({ error: `Đơn ${order.orderCode} đã được xác nhận nhận hàng trước đó.` });
  }
  if (order.status === 'cancelled') {
    return res.status(400).json({ error: 'Đơn hàng này đã bị hủy.' });
  }

  db.prepare(`
    UPDATE orders
    SET status = 'picked_up', pickedUpAt = datetime('now')
    WHERE id = ?
  `).run(order.id);

  db.prepare(`
    INSERT INTO notifications (userId, type, title, body, boxId)
    VALUES (?, 'impact', ?, ?, ?)
  `).run(
    order.userId,
    `Cứu thành công ${order.boxTitle}!`,
    `Cảm ơn bạn đã nhận đơn ${order.orderCode}. Bạn vừa tiết kiệm ${order.savedVnd.toLocaleString('vi-VN')}đ và cứu ${order.weightKg} kg thực phẩm!`,
    order.boxId
  );

  // Sync completed rescue analytics to SynapseOne Warehouse (best-effort)
  const warehouseSync = await pushRescueAnalytics({
    orderCode: order.orderCode,
    district: order.storeDistrict,
    boxesRescued: order.quantity,
    savedVnd: order.savedVnd
  });

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
  return res.json({
    order: updated,
    warehouseSynced: Boolean(warehouseSync.ok)
  });
});

// Cơ chế 5 — LOOP Business Assistant
storeRouter.post('/bi/assistant', requireRole('store', 'admin'), async (req, res) => {
  const { storeId, question = '' } = req.body || {};
  const store = getOwnedStore(storeId, req.user);
  if (store === null) return res.status(404).json({ error: 'Không tìm thấy cửa hàng.' });
  if (store === undefined) return res.status(403).json({ error: 'Không có quyền truy cập phân tích cửa hàng này.' });

  const metrics = getStoreMetrics(store.id);
  const analysis = await askBusinessAssistantWithAI({ store, metrics, question });
  return res.json({ metrics, analysis });
});
