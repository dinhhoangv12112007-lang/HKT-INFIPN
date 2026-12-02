import { db } from '../db.js';

export function getStoreMetrics(storeId) {
  const boxAgg = db.prepare(`
    SELECT
      COUNT(*) AS totalListings,
      COALESCE(SUM(quantityTotal), 0) AS totalPostedUnits,
      COALESCE(SUM(MIN(MAX(quantityLeft, 0), quantityTotal)), 0) AS totalUnsoldUnits
    FROM food_boxes
    WHERE storeId = ? AND status != 'removed'
  `).get(storeId);

  const orderAgg = db.prepare(`
    SELECT
      COUNT(*) AS totalOrders,
      COALESCE(SUM(CASE WHEN status = 'picked_up' THEN totalVnd ELSE 0 END), 0) AS recoveredVnd,
      COALESCE(SUM(CASE WHEN status = 'picked_up' THEN weightKg ELSE 0 END), 0) AS divertedKg,
      COALESCE(AVG(CASE WHEN status IN ('reserved','picked_up') THEN totalVnd * 1.0 / quantity END), 0) AS avgAcceptedPrice
    FROM orders
    WHERE storeId = ? AND status != 'cancelled'
  `).get(storeId);

  // Đã bán = tổng - còn lại (đơn hủy đã hoàn kho), kẹp trong [0, tổng]; không JOIN orders để tránh nhân đôi số lượng.
  const byCategory = db.prepare(`
    SELECT
      fb.category,
      COALESCE(SUM(fb.quantityTotal), 0) AS posted,
      COALESCE(SUM(fb.quantityTotal - MIN(MAX(fb.quantityLeft, 0), fb.quantityTotal)), 0) AS booked,
      COALESCE(SUM((SELECT SUM(o.totalVnd) FROM orders o WHERE o.boxId = fb.id AND o.status = 'picked_up')), 0) AS revenueVnd
    FROM food_boxes fb
    WHERE fb.storeId = ? AND fb.status != 'removed'
    GROUP BY fb.category
    ORDER BY booked DESC
  `).all(storeId);

  const byWindow = db.prepare(`
    SELECT
      pickupWindow,
      COUNT(*) AS orderCount,
      COALESCE(SUM(quantity), 0) AS units
    FROM orders
    WHERE storeId = ? AND status != 'cancelled'
    GROUP BY pickupWindow
    ORDER BY units DESC
  `).all(storeId);

  const totalPostedUnits = Number(boxAgg.totalPostedUnits || 0);
  const unsoldCount = Number(boxAgg.totalUnsoldUnits || 0);
  const soldUnits = Math.min(totalPostedUnits, Math.max(0, totalPostedUnits - unsoldCount));
  const sellThroughRate = totalPostedUnits > 0 ? Math.round((soldUnits / totalPostedUnits) * 100) : 0;

  return {
    totalListings: Number(boxAgg.totalListings || 0),
    totalPostedUnits,
    soldUnits,
    unsoldCount,
    sellThroughRate,
    recoveredVnd: Number(orderAgg.recoveredVnd || 0),
    divertedKg: Number(Number(orderAgg.divertedKg || 0).toFixed(2)),
    avgAcceptedPrice: Math.round(Number(orderAgg.avgAcceptedPrice || 0)),
    peakWindow: byWindow[0]?.pickupWindow || null,
    topCategory: byCategory[0]?.category || null,
    byCategory,
    byWindow
  };
}
