import { db } from '../db.js';

export function getStoreMetrics(storeId) {
  const boxAgg = db.prepare(`
    SELECT
      COUNT(*) AS totalListings,
      COALESCE(SUM(quantityTotal), 0) AS totalPostedUnits,
      COALESCE(SUM(quantityLeft), 0) AS totalUnsoldUnits
    FROM food_boxes
    WHERE storeId = ? AND status != 'removed'
  `).get(storeId);

  const orderAgg = db.prepare(`
    SELECT
      COUNT(*) AS totalOrders,
      COALESCE(SUM(CASE WHEN status != 'cancelled' THEN quantity ELSE 0 END), 0) AS soldUnits,
      COALESCE(SUM(CASE WHEN status IN ('picked_up', 'completed') THEN totalVnd ELSE 0 END), 0) AS recoveredVnd,
      COALESCE(SUM(CASE WHEN status IN ('picked_up', 'completed') THEN weightKg ELSE 0 END), 0) AS divertedKg,
      COALESCE(AVG(CASE WHEN status != 'cancelled' THEN totalVnd * 1.0 / quantity END), 0) AS avgAcceptedPrice
    FROM orders
    WHERE storeId = ? AND status != 'cancelled'
  `).get(storeId);

  const byCategory = db.prepare(`
    SELECT
      fb.category,
      COALESCE(SUM(fb.quantityTotal), 0) AS posted,
      COALESCE(SUM(fb.quantityTotal - fb.quantityLeft), 0) AS booked,
      COALESCE(SUM(CASE WHEN o.status IN ('picked_up', 'completed') THEN o.totalVnd ELSE 0 END), 0) AS revenueVnd
    FROM food_boxes fb
    LEFT JOIN orders o ON o.boxId = fb.id AND o.status != 'cancelled'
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
  const soldUnits = Number(orderAgg.soldUnits || 0);
  const unsoldCount = Number(boxAgg.totalUnsoldUnits || 0);
  const sellThroughRate = totalPostedUnits > 0 ? Math.min(100, Math.round((soldUnits / totalPostedUnits) * 100)) : 0;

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
