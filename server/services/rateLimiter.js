// Rate-limit cửa sổ trượt, lưu trong bộ nhớ tiến trình (đủ cho 1 instance Node).
// `check` chỉ xem, `record` ghi nhận 1 lượt, `hit` = check + record khi còn lượt.
export function createRateLimiter({ windowMs, max }) {
  const hits = new Map();

  function recent(key, now) {
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length) hits.set(key, list);
    else hits.delete(key);
    return list;
  }

  // Dọn key hết hạn khi Map phình to, tránh rò bộ nhớ.
  function prune(now) {
    if (hits.size < 5000) return;
    for (const key of [...hits.keys()]) recent(key, now);
  }

  function check(key) {
    const now = Date.now();
    const list = recent(key, now);
    if (list.length >= max) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000)) };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  function record(key) {
    const now = Date.now();
    prune(now);
    const list = recent(key, now);
    list.push(now);
    hits.set(key, list);
  }

  function hit(key) {
    const result = check(key);
    if (result.allowed) record(key);
    return result;
  }

  return { check, record, hit };
}
