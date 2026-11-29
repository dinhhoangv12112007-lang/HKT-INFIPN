import { db } from '../db.js';
import { computeSmartMatch } from './smartMatch.js';
import { sendSynapseNotification } from './synapseone.js';

export function dispatchSmartMatchAlertsForBox(boxId) {
  const box = db.prepare(`
    SELECT fb.*, s.name AS storeName, s.district AS storeDistrict, s.lat, s.lng
    FROM food_boxes fb
    JOIN stores s ON s.id = fb.storeId
    WHERE fb.id = ?
  `).get(boxId);
  if (!box || box.status !== 'active' || box.quantityLeft <= 0) return [];

  const parsedBox = {
    ...box,
    dietaryTags: safeJsonArray(box.dietaryTags)
  };

  const profiles = db.prepare(`
    SELECT smp.*, u.email, u.name
    FROM smart_match_profiles smp
    JOIN users u ON u.id = smp.userId
    WHERE u.role = 'rescuer'
  `).all();

  const insertNotif = db.prepare(`
    INSERT INTO notifications (userId, type, title, body, boxId, matchScore)
    VALUES (?, 'smart_match', ?, ?, ?, ?)
  `);

  const alerts = [];
  for (const p of profiles) {
    const profile = {
      ...p,
      preferredCategories: safeJsonArray(p.preferredCategories),
      excludedKeywords: safeJsonArray(p.excludedKeywords),
      dietaryTags: safeJsonArray(p.dietaryTags)
    };
    const match = computeSmartMatch(parsedBox, profile);
    if (match.score >= 60 && !match.excludedHit) {
      const title = `LOOP Match! ${box.title} (${match.score}% phù hợp)`;
      const body = `${box.storeName} (${match.distanceKm} km) · ${box.rescuePrice.toLocaleString('vi-VN')}đ · Nhận ${box.pickupStart}–${box.pickupEnd}.`;
      insertNotif.run(p.userId, title, body, box.id, match.score);
      alerts.push({ userId: p.userId, score: match.score, distanceKm: match.distanceKm });
      // Best-effort sync to SynapseOne Notifications
      sendSynapseNotification({ recipient: p.email, subject: title, body }).catch(() => {});
    }
  }
  return alerts;
}

export function safeJsonArray(val) {
  if (Array.isArray(val)) return val;
  try {
    const parsed = JSON.parse(val || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
