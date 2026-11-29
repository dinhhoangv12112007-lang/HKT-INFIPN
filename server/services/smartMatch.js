function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((v) => v === null || v === undefined || Number.isNaN(Number(v)))) {
    return 99;
  }
  const R = 6371;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(Number(lat1))) * Math.cos(toRad(Number(lat2))) * Math.sin(dLng / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

function parseTimeToMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function computeTimeOverlapScore(userStart, userEnd, boxStart, boxEnd) {
  const u1 = parseTimeToMinutes(userStart);
  const u2 = parseTimeToMinutes(userEnd);
  const b1 = parseTimeToMinutes(boxStart);
  const b2 = parseTimeToMinutes(boxEnd);
  if (u1 === null || u2 === null || b1 === null || b2 === null) return 0.6;
  const overlapStart = Math.max(u1, b1);
  const overlapEnd = Math.min(u2, b2);
  if (overlapEnd <= overlapStart) return 0;
  const overlapMinutes = overlapEnd - overlapStart;
  const boxDuration = Math.max(30, b2 - b1);
  return Math.min(1, overlapMinutes / Math.min(boxDuration, 120));
}

export function computeSmartMatch(box, profile) {
  const distanceKm = haversineKm(profile.lat, profile.lng, box.lat, box.lng);
  const maxDist = Math.max(0.5, Number(profile.maxDistanceKm || 5));

  // Check hard exclusions first (excluded keywords or allergens)
  const excluded = (profile.excludedKeywords || []).map((s) => s.toLowerCase().trim()).filter(Boolean);
  const boxText = `${box.title} ${box.description} ${box.allergens || ''}`.toLowerCase();
  const hitExcluded = excluded.find((kw) => boxText.includes(kw));

  // 1. Distance (25%)
  let distFactor = 0;
  if (distanceKm <= maxDist) {
    distFactor = Math.max(0.2, 1 - (distanceKm / maxDist) * 0.7);
  } else if (distanceKm <= maxDist * 1.4) {
    distFactor = 0.15;
  }

  // 2. Price (25%)
  const budget = Math.max(10000, Number(profile.budgetVnd || 50000));
  const price = Number(box.rescuePrice);
  let priceFactor = 0;
  if (price <= budget) {
    priceFactor = 1;
  } else if (price <= budget * 1.25) {
    priceFactor = 0.45;
  }

  // 3. Pickup Window (20%)
  const timeFactor = computeTimeOverlapScore(
    profile.pickupStart,
    profile.pickupEnd,
    box.pickupStart,
    box.pickupEnd
  );

  // 4. Food Category (20%)
  const preferredCats = (profile.preferredCategories || []).map((c) => c.toLowerCase());
  let catFactor = 0.35;
  if (preferredCats.length === 0) {
    catFactor = 0.8;
  } else if (preferredCats.includes(String(box.category || '').toLowerCase())) {
    catFactor = 1;
  }

  // 5. Dietary / Preference Fit (10%)
  const desiredDiet = (profile.dietaryTags || []).map((t) => t.toLowerCase());
  const boxDiet = (box.dietaryTags || []).map((t) => t.toLowerCase());
  let prefFactor = 0.7;
  if (hitExcluded) {
    prefFactor = 0;
    catFactor = 0;
  } else if (desiredDiet.length > 0) {
    const matched = desiredDiet.filter((d) => boxDiet.includes(d));
    prefFactor = matched.length > 0 ? 1 : 0.25;
  }

  const breakdown = {
    distance: Math.round(distFactor * 25),
    price: Math.round(priceFactor * 25),
    timeWindow: Math.round(timeFactor * 20),
    category: Math.round(catFactor * 20),
    preference: Math.round(prefFactor * 10)
  };

  let score =
    breakdown.distance +
    breakdown.price +
    breakdown.timeWindow +
    breakdown.category +
    breakdown.preference;

  if (hitExcluded) {
    score = Math.min(score, 25);
  }

  const reasons = [];
  if (distanceKm <= maxDist) reasons.push(`Cách ${distanceKm} km (trong bán kính ${maxDist} km)`);
  if (price <= budget) reasons.push(`Giá ${price.toLocaleString('vi-VN')}đ phù hợp ngân sách`);
  if (timeFactor >= 0.5) reasons.push(`Nhận vừa khung ${box.pickupStart}–${box.pickupEnd}`);
  if (preferredCats.includes(String(box.category || '').toLowerCase())) {
    reasons.push(`Đúng loại yêu thích (${box.category})`);
  }
  if (hitExcluded) {
    reasons.push(`Cảnh báo: chứa từ khóa loại trừ "${hitExcluded}"`);
  }

  return {
    score,
    distanceKm,
    breakdown,
    excludedHit: hitExcluded || null,
    reasons
  };
}
