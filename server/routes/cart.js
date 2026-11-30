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

import { Router } from 'express';
import { db } from '../db.js';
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

  const box = db.prepare(`SELECT * FROM food_boxes WHERE id = ? AND status = 'active'`).get(boxId);
  if (!box) return res.status(404).json({ error: 'Sản phẩm không tồn tại hoặc đã ngừng bán.' });

  const qty = Math.max(1, Math.min(Number(quantity), box.quantityLeft));

  // Nếu đã có trong giỏ → cộng thêm số lượng (không vượt quá tồn kho)
  const existing = db.prepare('SELECT * FROM cart_items WHERE userId = ? AND boxId = ?').get(req.user.id, box.id);
  if (existing) {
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
  const box = db.prepare('SELECT quantityLeft FROM food_boxes WHERE id = ?').get(item.boxId);

  const newQty = quantity !== undefined
    ? Math.max(1, Math.min(Number(quantity), box?.quantityLeft || item.quantity))
    : item.quantity;

  const newSelected = selected !== undefined ? (selected ? 1 : 0) : item.selected;

  db.prepare('UPDATE cart_items SET quantity = ?, selected = ? WHERE id = ?')
    .run(newQty, newSelected, item.id);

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

  // Lấy các item đang được chọn (hoặc theo itemIds nếu truyền vào)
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
    return res.status(400).json({ error: 'Không có sản phẩm nào được chọn để thanh toán.' });
  }

  // Validate tồn kho
  for (const item of items) {
    if (item.status !== 'active') {
      return res.status(409).json({ error: `Sản phẩm "${item.title}" đã ngừng bán.` });
    }
    if (item.quantity > item.quantityLeft) {
      return res.status(409).json({
        error: `Sản phẩm "${item.title}" chỉ còn ${item.quantityLeft} gói, bạn chọn ${item.quantity}.`
      });
    }
  }

  const orders = [];

  // Transaction: tạo đơn hàng cho từng sản phẩm
  const createOrders = db.transaction(() => {
    for (const item of items) {
      const ts = Date.now();
      const rand = Math.floor(Math.random() * 9000 + 1000);
      const orderCode = `LP-CART-${ts}-${rand}`;
      const qrToken   = `QR-CART-${ts}-${rand}`;

      const totalVnd = item.rescuePrice * item.quantity;
      const savedVnd = (item.originalPrice - item.rescuePrice) * item.quantity;
      const weightKg = item.weightKg * item.quantity;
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

      // Giảm tồn kho
      const newQty = item.quantityLeft - item.quantity;
      db.prepare(`
        UPDATE food_boxes
        SET quantityLeft = ?, status = ?
        WHERE id = ?
      `).run(
        newQty,
        newQty === 0 ? 'sold_out' : 'active',
        item.boxId
      );

      // Xóa item khỏi giỏ hàng sau khi đặt thành công
      db.prepare('DELETE FROM cart_items WHERE id = ?').run(item.id);

      const order = db.prepare(`
        SELECT o.*, fb.title AS boxTitle, s.name AS storeName, s.district AS storeDistrict
        FROM orders o
        JOIN food_boxes fb ON fb.id = o.boxId
        JOIN stores     s  ON s.id  = o.storeId
        WHERE o.orderCode = ?
      `).get(orderCode);

      orders.push(order);
    }
  });

  createOrders();

  return res.status(201).json({
    orders,
    count: orders.length,
    message: `Đặt hàng thành công ${orders.length} sản phẩm từ giỏ hàng!`
  });
});
