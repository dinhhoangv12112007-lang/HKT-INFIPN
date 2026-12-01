/**
 * LOOP Giỏ Hàng (Cart) Routes
 * Endpoints:
 *   GET    /api/cart              - Lấy giỏ hàng hiện tại
 *   POST   /api/cart/add          - Thêm sản phẩm vào giỏ
 *   PATCH  /api/cart/:itemId      - Cập nhật số lượng
 *   DELETE /api/cart/:itemId      - Xóa 1 sản phẩm
 *   DELETE /api/cart              - Xóa toàn bộ giỏ hàng
 *   POST   /api/cart/checkout     - Mua các sản phẩm đã chọn trong giỏ
 */

import crypto from 'node:crypto';
import { Router } from 'express';
import { db, extractIdempotencyKey, claimIdempotencyKey, saveIdempotencyKey } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

export const cartRouter = Router();

// ─── Helper: đảm bảo bảng cart tồn tại ───────────────────────────────────────
function ensureCartTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS cart_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      userId      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      boxId       INTEGER NOT NULL REFERENCES food_boxes(id) ON DELETE CASCADE,
      quantity    INTEGER NOT NULL DEFAULT 1 CHECK(quantity >= 1),
      selected    INTEGER NOT NULL DEFAULT 1,
      addedAt     TEXT    NOT NULL DEFAULT (datetime('now')),
      UNIQUE(userId, boxId)
    );
  `);
}
ensureCartTable();

// ─── GET /api/cart ─────────────────────────────────────────────────────────────
cartRouter.get('/', requireAuth, (req, res) => {
  const items = db.prepare(`
    SELECT
      ci.id,
      ci.boxId,
      ci.quantity,
      ci.selected,
      ci.addedAt,
      fb.title,
      fb.category,
      fb.rescuePrice,
      fb.originalPrice,
      fb.quantityLeft,
      fb.pickupStart,
      fb.pickupEnd,
      fb.imageUrl,
      fb.status,
      fb.weightKg,
      s.name   AS storeName,
      s.district AS storeDistrict,
      s.address  AS storeAddress,
      s.id       AS storeId
    FROM cart_items ci
    JOIN food_boxes fb ON fb.id = ci.boxId
    JOIN stores     s  ON s.id  = fb.storeId
    WHERE ci.userId = ?
    ORDER BY ci.addedAt DESC
  `).all(req.user.id);

  // Tổng tiền các item đang được chọn
  const selectedTotal = items
    .filter(i => i.selected && i.status === 'active')
    .reduce((sum, i) => sum + i.rescuePrice * i.quantity, 0);

  const selectedSaved = items
    .filter(i => i.selected && i.status === 'active')
    .reduce((sum, i) => sum + (i.originalPrice - i.rescuePrice) * i.quantity, 0);

  return res.json({ items, selectedTotal, selectedSaved, count: items.length });
});

// ─── POST /api/cart/add ────────────────────────────────────────────────────────
cartRouter.post('/add', requireAuth, (req, res) => {
  const { boxId, quantity = 1 } = req.body || {};
  if (!boxId) return res.status(400).json({ error: 'Thiếu boxId.' });

  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1) {
    return res.status(400).json({ error: 'Số lượng phải là số nguyên dương.' });
  }

  const box = db.prepare(`SELECT * FROM food_boxes WHERE id = ? AND status = 'active'`).get(boxId);
  if (!box) return res.status(404).json({ error: 'Sản phẩm không tồn tại hoặc đã ngừng bán.' });
  if (box.quantityLeft <= 0) {
    return res.status(409).json({ error: 'Sản phẩm đã hết hàng.' });
  }
  if (qty > box.quantityLeft) {
    return res.status(409).json({ error: `Chỉ còn ${box.quantityLeft} gói tại cửa hàng.` });
  }

  // Nếu đã có trong giỏ → cộng thêm số lượng (không vượt quá tồn kho)
  const existing = db.prepare('SELECT * FROM cart_items WHERE userId = ? AND boxId = ?').get(req.user.id, box.id);
  if (existing) {
    if (existing.quantity >= box.quantityLeft) {
      return res.status(409).json({ error: `Giỏ hàng đã đạt tối đa ${box.quantityLeft} gói còn lại.` });
    }
    const newQty = Math.min(existing.quantity + qty, box.quantityLeft);
    db.prepare('UPDATE cart_items SET quantity = ?, selected = 1 WHERE id = ?').run(newQty, existing.id);
    const updated = db.prepare('SELECT * FROM cart_items WHERE id = ?').get(existing.id);
    return res.json({ item: updated, message: 'Đã cập nhật số lượng trong giỏ hàng.' });
  }

  const info = db.prepare(`
    INSERT INTO cart_items (userId, boxId, quantity, selected)
    VALUES (?, ?, ?, 1)
  `).run(req.user.id, box.id, qty);

  const item = db.prepare('SELECT * FROM cart_items WHERE id = ?').get(info.lastInsertRowid);
  return res.status(201).json({ item, message: 'Đã thêm vào giỏ hàng!' });
});

// ─── PATCH /api/cart/:itemId ───────────────────────────────────────────────────
cartRouter.patch('/:itemId', requireAuth, (req, res) => {
  const item = db.prepare('SELECT * FROM cart_items WHERE id = ? AND userId = ?').get(req.params.itemId, req.user.id);
  if (!item) return res.status(404).json({ error: 'Không tìm thấy sản phẩm trong giỏ hàng.' });

  const { quantity, selected } = req.body || {};
  let newQty = item.quantity;
  if (quantity !== undefined) {
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: 'Số lượng phải là số nguyên dương.' });
    }
    const box = db.prepare('SELECT quantityLeft, status FROM food_boxes WHERE id = ?').get(item.boxId);
    if (!box || box.status !== 'active' || box.quantityLeft <= 0) {
      return res.status(409).json({ error: 'Sản phẩm đã hết hàng hoặc ngừng bán.' });
    }
    if (qty > box.quantityLeft) {
      return res.status(409).json({ error: `Chỉ còn ${box.quantityLeft} gói tại cửa hàng.` });
    }
    newQty = qty;
  }

  const newSelected = selected !== undefined ? (selected ? 1 : 0) : item.selected;

  db.prepare('UPDATE cart_items SET quantity = ?, selected = ? WHERE id = ? AND userId = ?')
    .run(newQty, newSelected, item.id, req.user.id);

  const updated = db.prepare('SELECT * FROM cart_items WHERE id = ?').get(item.id);
  return res.json({ item: updated });
});

// ─── DELETE /api/cart/:itemId ──────────────────────────────────────────────────
cartRouter.delete('/:itemId', requireAuth, (req, res) => {
  // Guard: nếu itemId là "all" thì redirect sang xóa toàn bộ
  if (req.params.itemId === 'all') {
    db.prepare('DELETE FROM cart_items WHERE userId = ?').run(req.user.id);
    return res.json({ message: 'Đã xóa toàn bộ giỏ hàng.' });
  }
  const item = db.prepare('SELECT * FROM cart_items WHERE id = ? AND userId = ?').get(req.params.itemId, req.user.id);
  if (!item) return res.status(404).json({ error: 'Không tìm thấy sản phẩm trong giỏ hàng.' });
  db.prepare('DELETE FROM cart_items WHERE id = ?').run(item.id);
  return res.json({ message: 'Đã xóa sản phẩm khỏi giỏ hàng.' });
});

// ─── DELETE /api/cart ──────────────────────────────────────────────────────────
cartRouter.delete('/', requireAuth, (req, res) => {
  db.prepare('DELETE FROM cart_items WHERE userId = ?').run(req.user.id);
  return res.json({ message: 'Đã xóa toàn bộ giỏ hàng.' });
});

// ─── POST /api/cart/checkout ───────────────────────────────────────────────────
cartRouter.post('/checkout', requireAuth, (req, res) => {
  const { paymentMethod = 'momo', itemIds } = req.body || {};
  if (!['momo', 'vnpay', 'cash'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'Phương thức thanh toán không hợp lệ.' });
  }

  const idemKey = extractIdempotencyKey(req);
  const endpoint = 'POST /api/cart/checkout';

  db.exec('BEGIN IMMEDIATE');
  try {
    const idem = claimIdempotencyKey(req.user.id, endpoint, idemKey);
    if (idem.status === 'duplicate') {
      db.exec('ROLLBACK');
      if (idem.existing?.statusCode > 0 && idem.existing.responseJson) {
        return res.status(idem.existing.statusCode).json(JSON.parse(idem.existing.responseJson));
      }
      return res.status(409).json({ error: 'Yêu cầu thanh toán đang được xử lý hoặc bị trùng lặp.' });
    }

    // Lấy các item đang được chọn (hoặc theo itemIds nếu truyền vào) của chính user
    let items;
    if (Array.isArray(itemIds) && itemIds.length > 0) {
      const placeholders = itemIds.map(() => '?').join(',');
      items = db.prepare(`
        SELECT ci.*, fb.rescuePrice, fb.originalPrice, fb.quantityLeft, fb.weightKg,
               fb.pickupStart, fb.pickupEnd, fb.title, fb.status,
               s.id AS storeId
        FROM cart_items ci
        JOIN food_boxes fb ON fb.id = ci.boxId
        JOIN stores     s  ON s.id  = fb.storeId
        WHERE ci.id IN (${placeholders}) AND ci.userId = ?
      `).all(...itemIds, req.user.id);
    } else {
      items = db.prepare(`
        SELECT ci.*, fb.rescuePrice, fb.originalPrice, fb.quantityLeft, fb.weightKg,
               fb.pickupStart, fb.pickupEnd, fb.title, fb.status,
               s.id AS storeId
        FROM cart_items ci
        JOIN food_boxes fb ON fb.id = ci.boxId
        JOIN stores     s  ON s.id  = fb.storeId
        WHERE ci.userId = ? AND ci.selected = 1
      `).all(req.user.id);
    }

    if (items.length === 0) {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Không có sản phẩm nào được chọn để thanh toán.' });
    }

    const orders = [];
    for (const item of items) {
      if (item.status !== 'active') {
        db.exec('ROLLBACK');
        return res.status(409).json({ error: `Sản phẩm "${item.title}" đã ngừng bán.` });
      }

      const updateRes = db.prepare(`
        UPDATE food_boxes
        SET quantityLeft = quantityLeft - ?,
            status = CASE WHEN quantityLeft - ? = 0 THEN 'sold_out' ELSE status END
        WHERE id = ? AND status = 'active' AND quantityLeft >= ?
      `).run(item.quantity, item.quantity, item.boxId, item.quantity);

      if (updateRes.changes === 0) {
        db.exec('ROLLBACK');
        return res.status(409).json({
          error: `Sản phẩm "${item.title}" đã hết hàng hoặc chỉ còn ${item.quantityLeft} gói.`
        });
      }

      const ts = Date.now();
      const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
      const orderCode = `LP-CART-${ts}-${rand}`;
      const qrToken = `QR-CART-${ts}-${rand}`;

      const totalVnd = item.rescuePrice * item.quantity;
      const savedVnd = Math.max(0, (item.originalPrice - item.rescuePrice) * item.quantity);
      const weightKg = Number((item.weightKg * item.quantity).toFixed(2));
      const pickupWindow = `${item.pickupStart}–${item.pickupEnd}`;

      db.prepare(`
        INSERT INTO orders (
          orderCode, boxId, storeId, userId, quantity,
          totalVnd, savedVnd, weightKg,
          paymentMethod, paymentStatus, status, qrToken, pickupWindow
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'reserved', ?, ?)
      `).run(
        orderCode, item.boxId, item.storeId, req.user.id,
        item.quantity, totalVnd, savedVnd, weightKg,
        paymentMethod, qrToken, pickupWindow
      );

      db.prepare('DELETE FROM cart_items WHERE id = ? AND userId = ?').run(item.id, req.user.id);

      const order = db.prepare(`
        SELECT o.*, fb.title AS boxTitle, fb.imageUrl AS boxImageUrl, s.name AS storeName, s.district AS storeDistrict
        FROM orders o
        JOIN food_boxes fb ON fb.id = o.boxId
        JOIN stores     s  ON s.id  = o.storeId
        WHERE o.orderCode = ?
      `).get(orderCode);

      orders.push(order);
    }

    const payload = {
      orders,
      count: orders.length,
      message: `Đặt hàng thành công ${orders.length} sản phẩm từ giỏ hàng!`
    };
    saveIdempotencyKey(req.user.id, endpoint, idemKey, 201, payload);
    db.exec('COMMIT');

    return res.status(201).json(payload);
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
});
