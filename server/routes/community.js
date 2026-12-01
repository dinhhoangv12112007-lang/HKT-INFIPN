import { Router } from 'express';
import { db } from '../db.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { safeJsonArray } from '../services/matchNotifier.js';

export const communityRouter = Router();

function formatReviewRow(row) {
  return {
    ...row,
    tags: safeJsonArray(row.tags)
  };
}

function recalculateStoreRating(storeId) {
  const agg = db
    .prepare(
      `
      SELECT
        COUNT(*) AS total,
        AVG((providerRating + pickupRating) * 0.5) AS avgOverall
      FROM reviews
      WHERE storeId = ?
    `
    )
    .get(storeId);
  if (agg && agg.total > 0) {
    const rounded = Number(Number(agg.avgOverall).toFixed(2));
    db.prepare('UPDATE stores SET rating = ? WHERE id = ?').run(rounded, storeId);
  }
}

/* ==================== 1 & 2. REVIEWS (Đánh giá người cho & trải nghiệm nhận) ==================== */

communityRouter.get('/reviews', optionalAuth, (req, res) => {
  const { storeId, boxId, limit = 30 } = req.query;
  const where = [];
  const params = [];
  if (storeId) {
    where.push('r.storeId = ?');
    params.push(Number(storeId));
  }
  if (boxId) {
    where.push('r.boxId = ?');
    params.push(Number(boxId));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const maxRows = Math.min(100, Math.max(1, Number(limit || 30)));

  const rows = db
    .prepare(
      `
      SELECT r.*, u.name AS reviewerName, u.district AS reviewerDistrict,
        s.name AS storeName, s.district AS storeDistrict,
        fb.title AS boxTitle, fb.category AS boxCategory, o.orderCode
      FROM reviews r
      JOIN users u ON u.id = r.userId
      JOIN stores s ON s.id = r.storeId
      JOIN food_boxes fb ON fb.id = r.boxId
      LEFT JOIN orders o ON o.id = r.orderId
      ${whereSql}
      ORDER BY r.id DESC
      LIMIT ?
    `
    )
    .all(...params, maxRows);

  const summary = db
    .prepare(
      `
      SELECT
        COUNT(*) AS totalReviews,
        ROUND(COALESCE(AVG(r.providerRating), 0), 2) AS avgProviderRating,
        ROUND(COALESCE(AVG(r.pickupRating), 0), 2) AS avgPickupRating,
        ROUND(COALESCE(AVG((r.providerRating + r.pickupRating) * 0.5), 0), 2) AS avgOverallRating
      FROM reviews r
      ${whereSql}
    `
    )
    .get(...params);

  return res.json({
    reviews: rows.map(formatReviewRow),
    summary
  });
});

communityRouter.get('/reviews/mine', requireAuth, (req, res) => {
  const myReviews = db
    .prepare(
      `
      SELECT r.*, s.name AS storeName, s.district AS storeDistrict,
        fb.title AS boxTitle, fb.category AS boxCategory, o.orderCode
      FROM reviews r
      JOIN stores s ON s.id = r.storeId
      JOIN food_boxes fb ON fb.id = r.boxId
      LEFT JOIN orders o ON o.id = r.orderId
      WHERE r.userId = ?
      ORDER BY r.id DESC
    `
    )
    .all(req.user.id)
    .map(formatReviewRow);

  const pendingReviewOrders = db
    .prepare(
      `
      SELECT o.id, o.orderCode, o.boxId, o.storeId, o.pickupWindow, o.pickedUpAt, o.createdAt,
        fb.title AS boxTitle, fb.category AS boxCategory,
        s.name AS storeName, s.district AS storeDistrict
      FROM orders o
      JOIN food_boxes fb ON fb.id = o.boxId
      JOIN stores s ON s.id = o.storeId
      WHERE o.userId = ?
        AND o.status IN ('picked_up', 'completed')
        AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.orderId = o.id)
      ORDER BY o.id DESC
    `
    )
    .all(req.user.id);

  return res.json({ reviews: myReviews, pendingReviewOrders });
});

communityRouter.post('/reviews', requireAuth, (req, res) => {
  const { orderId, providerRating, pickupRating, tags = [], comment = '' } = req.body || {};
  const pScore = Number(providerRating);
  const eScore = Number(pickupRating);

  if (!orderId) {
    return res.status(400).json({ error: 'Vui lòng chọn đơn hàng đã hoàn thành để đánh giá.' });
  }
  if (!Number.isInteger(pScore) || pScore < 1 || pScore > 5 || !Number.isInteger(eScore) || eScore < 1 || eScore > 5) {
    return res.status(400).json({ error: 'Điểm đánh giá người cho và trải nghiệm nhận phải từ 1 đến 5 sao.' });
  }

  const order = db
    .prepare(
      `
      SELECT o.*, s.ownerUserId, s.name AS storeName, fb.title AS boxTitle
      FROM orders o
      JOIN stores s ON s.id = o.storeId
      JOIN food_boxes fb ON fb.id = o.boxId
      WHERE o.id = ?
    `
    )
    .get(Number(orderId));

  if (!order) {
    return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
  }
  if (order.userId !== req.user.id && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Bạn chỉ có thể đánh giá đơn hàng của chính mình.' });
  }
  if (!['picked_up', 'completed'].includes(order.status)) {
    return res.status(400).json({ error: 'Chỉ có thể đánh giá sau khi đơn hàng đã hoàn thành.' });
  }

  const existing = db.prepare('SELECT id FROM reviews WHERE orderId = ?').get(order.id);
  if (existing) {
    return res.status(409).json({ error: 'Bạn đã gửi đánh giá cho đơn hàng này trước đó.' });
  }

  const cleanTags = Array.isArray(tags) ? tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8) : [];
  const info = db
    .prepare(
      `
      INSERT INTO reviews (orderId, userId, storeId, boxId, providerRating, pickupRating, tags, comment)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `
    )
    .run(order.id, req.user.id, order.storeId, order.boxId, pScore, eScore, JSON.stringify(cleanTags), String(comment || '').trim());

  recalculateStoreRating(order.storeId);

  if (order.ownerUserId) {
    db.prepare(
      `
      INSERT INTO notifications (userId, type, title, body, boxId)
      VALUES (?, 'review', ?, ?, ?)
    `
    ).run(
      order.ownerUserId,
      `Đánh giá mới ${pScore}★ / ${eScore}★ cho ${order.storeName}`,
      `${req.user.name} vừa đánh giá đơn ${order.orderCode}: "${String(comment || 'Trải nghiệm tuyệt vời').slice(0, 100)}"`,
      order.boxId
    );
  }

  const created = db
    .prepare(
      `
      SELECT r.*, u.name AS reviewerName, s.name AS storeName, fb.title AS boxTitle, o.orderCode
      FROM reviews r
      JOIN users u ON u.id = r.userId
      JOIN stores s ON s.id = r.storeId
      JOIN food_boxes fb ON fb.id = r.boxId
      LEFT JOIN orders o ON o.id = r.orderId
      WHERE r.id = ?
    `
    )
    .get(info.lastInsertRowid);

  return res.status(201).json({ review: formatReviewRow(created) });
});

communityRouter.post('/reviews/:reviewId/reply', requireRole('store', 'admin'), (req, res) => {
  const { reply = '' } = req.body || {};
  const cleanReply = String(reply).trim();
  if (!cleanReply) {
    return res.status(400).json({ error: 'Vui lòng nhập nội dung phản hồi tới khách hàng.' });
  }

  const review = db
    .prepare(
      `
      SELECT r.*, s.ownerUserId, s.name AS storeName
      FROM reviews r
      JOIN stores s ON s.id = r.storeId
      WHERE r.id = ?
    `
    )
    .get(Number(req.params.reviewId));

  if (!review) return res.status(404).json({ error: 'Không tìm thấy đánh giá.' });
  if (req.user.role !== 'admin' && review.ownerUserId !== req.user.id) {
    return res.status(403).json({ error: 'Bạn không có quyền phản hồi đánh giá của cửa hàng khác.' });
  }

  db.prepare(
    `
    UPDATE reviews
    SET storeReply = ?, storeRepliedAt = datetime('now')
    WHERE id = ?
  `
  ).run(cleanReply, review.id);

  db.prepare(
    `
    INSERT INTO notifications (userId, type, title, body, boxId)
    VALUES (?, 'review_reply', ?, ?, ?)
  `
  ).run(review.userId, `${review.storeName} đã phản hồi đánh giá của bạn`, cleanReply.slice(0, 140), review.boxId);

  const updated = db
    .prepare(
      `
      SELECT r.*, u.name AS reviewerName, s.name AS storeName, fb.title AS boxTitle, o.orderCode
      FROM reviews r
      JOIN users u ON u.id = r.userId
      JOIN stores s ON s.id = r.storeId
      JOIN food_boxes fb ON fb.id = r.boxId
      LEFT JOIN orders o ON o.id = r.orderId
      WHERE r.id = ?
    `
    )
    .get(review.id);

  return res.json({ review: formatReviewRow(updated) });
});

communityRouter.get('/store/reviews', requireRole('store', 'admin'), (req, res) => {
  const stores =
    req.user.role === 'admin'
      ? db.prepare('SELECT id FROM stores ORDER BY id ASC').all()
      : db.prepare('SELECT id FROM stores WHERE ownerUserId = ? ORDER BY id ASC').all(req.user.id);
  const storeId = Number(req.query.storeId || stores[0]?.id || 0);
  if (!storeId) {
    return res.json({ reviews: [], summary: { totalReviews: 0, avgProviderRating: 0, avgPickupRating: 0 } });
  }

  const rows = db
    .prepare(
      `
      SELECT r.*, u.name AS reviewerName, u.district AS reviewerDistrict,
        s.name AS storeName, fb.title AS boxTitle, o.orderCode
      FROM reviews r
      JOIN users u ON u.id = r.userId
      JOIN stores s ON s.id = r.storeId
      JOIN food_boxes fb ON fb.id = r.boxId
      LEFT JOIN orders o ON o.id = r.orderId
      WHERE r.storeId = ?
      ORDER BY r.id DESC
    `
    )
    .all(storeId);

  const summary = db
    .prepare(
      `
      SELECT
        COUNT(*) AS totalReviews,
        ROUND(COALESCE(AVG(providerRating), 0), 2) AS avgProviderRating,
        ROUND(COALESCE(AVG(pickupRating), 0), 2) AS avgPickupRating
      FROM reviews
      WHERE storeId = ?
    `
    )
    .get(storeId);

  return res.json({ reviews: rows.map(formatReviewRow), summary });
});

/* ==================== 3. FEEDBACKS (Gửi phản hồi) ==================== */

communityRouter.get('/feedbacks/mine', requireAuth, (req, res) => {
  const feedbacks = db
    .prepare(
      `
      SELECT f.*, s.name AS storeName
      FROM feedbacks f
      LEFT JOIN stores s ON s.id = f.storeId
      WHERE f.userId = ?
      ORDER BY f.id DESC
    `
    )
    .all(req.user.id);
  return res.json({ feedbacks });
});

communityRouter.post('/feedbacks', requireAuth, (req, res) => {
  const { category = 'experience', mood = 'happy', subject, message, storeId = null } = req.body || {};
  if (!['experience', 'feature', 'store_service', 'community'].includes(category)) {
    return res.status(400).json({ error: 'Danh mục phản hồi không hợp lệ.' });
  }
  if (!['love', 'happy', 'improve'].includes(mood)) {
    return res.status(400).json({ error: 'Mức độ cảm nhận không hợp lệ.' });
  }
  if (!subject || !String(subject).trim() || !message || !String(message).trim()) {
    return res.status(400).json({ error: 'Vui lòng nhập tiêu đề và nội dung phản hồi.' });
  }

  const parsedStoreId = storeId ? Number(storeId) : null;
  if (parsedStoreId) {
    const store = db.prepare('SELECT id FROM stores WHERE id = ?').get(parsedStoreId);
    if (!store) return res.status(404).json({ error: 'Không tìm thấy cửa hàng được chọn.' });
  }

  const info = db
    .prepare(
      `
      INSERT INTO feedbacks (userId, storeId, category, mood, subject, message, status)
      VALUES (?, ?, ?, ?, ?, ?, 'received')
    `
    )
    .run(req.user.id, parsedStoreId, category, mood, String(subject).trim(), String(message).trim());

  const feedback = db
    .prepare(
      `
      SELECT f.*, s.name AS storeName
      FROM feedbacks f
      LEFT JOIN stores s ON s.id = f.storeId
      WHERE f.id = ?
    `
    )
    .get(info.lastInsertRowid);

  return res.status(201).json({ feedback });
});

/* ==================== 4. REPORTS (Báo cáo tài khoản hoặc sản phẩm) ==================== */

communityRouter.get('/reports/targets', requireAuth, (_req, res) => {
  const boxes = db
    .prepare(
      `
      SELECT fb.id, fb.title, fb.category, s.name AS storeName
      FROM food_boxes fb
      JOIN stores s ON s.id = fb.storeId
      WHERE fb.status != 'removed'
      ORDER BY fb.id DESC
    `
    )
    .all();

  const stores = db
    .prepare('SELECT id, name, district, category, verified FROM stores ORDER BY id ASC')
    .all();

  const users = db
    .prepare("SELECT id, name, role, district FROM users WHERE role != 'admin' ORDER BY id ASC")
    .all();

  return res.json({ boxes, stores, users });
});

communityRouter.get('/reports/mine', requireAuth, (req, res) => {
  const reports = db
    .prepare(
      `
      SELECT r.*, o.orderCode
      FROM reports r
      LEFT JOIN orders o ON o.id = r.orderId
      WHERE r.reporterUserId = ?
      ORDER BY r.id DESC
    `
    )
    .all(req.user.id);
  return res.json({ reports });
});

communityRouter.post('/reports', requireAuth, (req, res) => {
  const {
    targetType,
    targetId,
    reason,
    description,
    severity = 'medium',
    orderId = null
  } = req.body || {};

  if (!['box', 'store', 'user'].includes(targetType)) {
    return res.status(400).json({ error: 'Loại đối tượng báo cáo phải là sản phẩm (box), cửa hàng (store) hoặc tài khoản (user).' });
  }
  if (!['low', 'medium', 'high', 'urgent'].includes(severity)) {
    return res.status(400).json({ error: 'Mức độ nghiêm trọng không hợp lệ.' });
  }
  if (!targetId || !reason || !String(reason).trim() || !description || !String(description).trim()) {
    return res.status(400).json({ error: 'Vui lòng chọn đối tượng, lý do và mô tả chi tiết báo cáo.' });
  }

  const numTargetId = Number(targetId);
  let targetLabel = '';
  if (targetType === 'box') {
    const b = db
      .prepare('SELECT fb.title, s.name AS storeName FROM food_boxes fb JOIN stores s ON s.id = fb.storeId WHERE fb.id = ?')
      .get(numTargetId);
    if (!b) return res.status(404).json({ error: 'Không tìm thấy gói thực phẩm cần báo cáo.' });
    targetLabel = `${b.title} (${b.storeName})`;
  } else if (targetType === 'store') {
    const s = db.prepare('SELECT name, district FROM stores WHERE id = ?').get(numTargetId);
    if (!s) return res.status(404).json({ error: 'Không tìm thấy cửa hàng cần báo cáo.' });
    targetLabel = `${s.name} · ${s.district}`;
  } else {
    const u = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(numTargetId);
    if (!u) return res.status(404).json({ error: 'Không tìm thấy tài khoản cần báo cáo.' });
    if (u.id === req.user.id) return res.status(400).json({ error: 'Không thể tự báo cáo tài khoản của chính mình.' });
    targetLabel = `${u.name} (${u.role})`;
  }

  const info = db
    .prepare(
      `
      INSERT INTO reports (reporterUserId, targetType, targetId, targetLabel, orderId, reason, description, severity, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `
    )
    .run(
      req.user.id,
      targetType,
      numTargetId,
      targetLabel,
      orderId ? Number(orderId) : null,
      String(reason).trim(),
      String(description).trim(),
      severity
    );

  // Notify admins
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
  for (const adm of admins) {
    db.prepare(
      `
      INSERT INTO notifications (userId, type, title, body)
      VALUES (?, 'report', ?, ?)
    `
    ).run(adm.id, `Báo cáo mới (${severity}): ${targetLabel}`, `${reason} — ${String(description).slice(0, 120)}`);
  }

  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(info.lastInsertRowid);
  return res.status(201).json({ report });
});

/* ==================== ADMIN MODERATION (Báo cáo & Phản hồi) ==================== */

communityRouter.get('/admin/community', requireRole('admin'), (_req, res) => {
  const reports = db
    .prepare(
      `
      SELECT r.*, u.name AS reporterName, u.email AS reporterEmail, o.orderCode
      FROM reports r
      JOIN users u ON u.id = r.reporterUserId
      LEFT JOIN orders o ON o.id = r.orderId
      ORDER BY CASE r.status WHEN 'pending' THEN 1 WHEN 'reviewing' THEN 2 ELSE 3 END, r.id DESC
    `
    )
    .all();

  const feedbacks = db
    .prepare(
      `
      SELECT f.*, u.name AS authorName, u.role AS authorRole, s.name AS storeName
      FROM feedbacks f
      JOIN users u ON u.id = f.userId
      LEFT JOIN stores s ON s.id = f.storeId
      ORDER BY CASE f.status WHEN 'received' THEN 1 WHEN 'reviewing' THEN 2 ELSE 3 END, f.id DESC
    `
    )
    .all();

  const reviews = db
    .prepare(
      `
      SELECT r.*, u.name AS reviewerName, s.name AS storeName, fb.title AS boxTitle, o.orderCode
      FROM reviews r
      JOIN users u ON u.id = r.userId
      JOIN stores s ON s.id = r.storeId
      JOIN food_boxes fb ON fb.id = r.boxId
      LEFT JOIN orders o ON o.id = r.orderId
      ORDER BY r.id DESC
      LIMIT 30
    `
    )
    .all()
    .map(formatReviewRow);

  const summary = {
    pendingReports: reports.filter((r) => ['pending', 'reviewing'].includes(r.status)).length,
    openFeedbacks: feedbacks.filter((f) => f.status !== 'responded').length,
    totalReviews: reviews.length
  };

  return res.json({ reports, feedbacks, reviews, summary });
});

communityRouter.patch('/admin/reports/:reportId', requireRole('admin'), (req, res) => {
  const { status, resolutionNote = '', moderationAction = 'none' } = req.body || {};
  if (!['pending', 'reviewing', 'resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'Trạng thái xử lý báo cáo không hợp lệ.' });
  }

  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(Number(req.params.reportId));
  if (!report) return res.status(404).json({ error: 'Không tìm thấy báo cáo.' });

  if (moderationAction === 'pause_box' && report.targetType === 'box') {
    db.prepare("UPDATE food_boxes SET status = 'paused' WHERE id = ?").run(report.targetId);
  } else if (moderationAction === 'unverify_store' && report.targetType === 'store') {
    db.prepare('UPDATE stores SET verified = 0 WHERE id = ?').run(report.targetId);
  }

  const isClosed = ['resolved', 'dismissed'].includes(status);
  db.prepare(
    `
    UPDATE reports
    SET status = ?,
        resolutionNote = ?,
        resolvedByUserId = ?,
        resolvedAt = CASE WHEN ? THEN datetime('now') ELSE resolvedAt END
    WHERE id = ?
  `
  ).run(status, String(resolutionNote || '').trim(), req.user.id, isClosed ? 1 : 0, report.id);

  db.prepare(
    `
    INSERT INTO notifications (userId, type, title, body)
    VALUES (?, 'report_update', ?, ?)
  `
  ).run(
    report.reporterUserId,
    `Cập nhật báo cáo #${report.id} (${report.targetLabel})`,
    resolutionNote ? `Kết quả (${status}): ${resolutionNote}` : `Trạng thái báo cáo đã chuyển sang: ${status}`
  );

  return res.json({ report: db.prepare('SELECT * FROM reports WHERE id = ?').get(report.id) });
});

communityRouter.patch('/admin/feedbacks/:feedbackId', requireRole('admin'), (req, res) => {
  const { status = 'responded', adminReply = '' } = req.body || {};
  if (!['received', 'reviewing', 'responded'].includes(status)) {
    return res.status(400).json({ error: 'Trạng thái phản hồi không hợp lệ.' });
  }
  const fb = db.prepare('SELECT * FROM feedbacks WHERE id = ?').get(Number(req.params.feedbackId));
  if (!fb) return res.status(404).json({ error: 'Không tìm thấy phản hồi.' });

  db.prepare(
    `
    UPDATE feedbacks
    SET status = ?,
        adminReply = ?,
        respondedAt = CASE WHEN ? != '' THEN datetime('now') ELSE respondedAt END
    WHERE id = ?
  `
  ).run(status, String(adminReply || '').trim(), String(adminReply || '').trim(), fb.id);

  if (String(adminReply || '').trim()) {
    db.prepare(
      `
      INSERT INTO notifications (userId, type, title, body)
      VALUES (?, 'feedback_reply', ?, ?)
    `
    ).run(fb.userId, `LOOP đã phản hồi góp ý "${fb.subject}"`, String(adminReply).trim().slice(0, 140));
  }

  return res.json({ feedback: db.prepare('SELECT * FROM feedbacks WHERE id = ?').get(fb.id) });
});
