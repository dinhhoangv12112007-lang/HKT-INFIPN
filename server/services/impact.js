import { db } from '../db.js';

export function getUserImpact(userId) {
  const summary = db.prepare(`
    SELECT
      COALESCE(SUM(quantity), 0) AS boxesRescued,
      COUNT(*) AS completedOrders,
      COALESCE(SUM(savedVnd), 0) AS savedVnd,
      COALESCE(SUM(totalVnd), 0) AS spentVnd,
      COALESCE(SUM(weightKg), 0) AS weightKg,
      COUNT(DISTINCT storeId) AS storesExplored
    FROM orders
    WHERE userId = ? AND status IN ('picked_up', 'completed')
  `).get(userId);

  const monthly = db.prepare(`
    SELECT COALESCE(SUM(quantity), 0) AS boxesThisMonth
    FROM orders
    WHERE userId = ? AND status IN ('picked_up', 'completed')
      AND strftime('%Y-%m', COALESCE(pickedUpAt, createdAt)) = strftime('%Y-%m', 'now')
  `).get(userId);

  const boxesRescued = Number(summary.boxesRescued || 0);
  const storesExplored = Number(summary.storesExplored || 0);
  const weightKg = Number(Number(summary.weightKg || 0).toFixed(2));
  const co2SavedKg = Number((weightKg * 2.5).toFixed(2));
  const boxesThisMonth = Number(monthly.boxesThisMonth || 0);

  const badges = [
    {
      id: 'food_rescuer',
      name: 'Food Rescuer',
      description: 'Hoàn thành giao dịch cứu thực phẩm đầu tiên',
      unlocked: boxesRescued >= 1,
      icon: '🌱'
    },
    {
      id: 'local_explorer',
      name: 'Local Explorer',
      description: 'Khám phá ít nhất 3 cửa hàng địa phương tại Đà Nẵng',
      unlocked: storesExplored >= 3,
      icon: '🧭'
    },
    {
      id: 'green_streak',
      name: 'Green Streak',
      description: 'Cứu từ 5 gói thực phẩm trở lên trong hành trình xanh',
      unlocked: boxesRescued >= 5,
      icon: '🔥'
    },
    {
      id: 'danang_guardian',
      name: 'Đà Nẵng Eco Guardian',
      description: 'Chuyển hướng trên 3 kg thực phẩm khỏi lãng phí',
      unlocked: weightKg >= 3,
      icon: '🏆'
    }
  ];

  const unlockedCount = badges.filter((b) => b.unlocked).length;

  const districtLeaderboard = db.prepare(`
    SELECT
      s.district AS district,
      COALESCE(SUM(o.quantity), 0) AS boxesRescued,
      COALESCE(SUM(o.savedVnd), 0) AS savedVnd,
      ROUND(COALESCE(SUM(o.weightKg), 0), 2) AS weightKg
    FROM orders o
    JOIN stores s ON s.id = o.storeId
    WHERE o.status IN ('picked_up', 'completed')
    GROUP BY s.district
    ORDER BY boxesRescued DESC, weightKg DESC
  `).all();

  const userLeaderboard = db.prepare(`
    SELECT
      u.id,
      u.name,
      u.district,
      COALESCE(SUM(o.quantity), 0) AS boxesRescued,
      COALESCE(SUM(o.savedVnd), 0) AS savedVnd,
      ROUND(COALESCE(SUM(o.weightKg), 0), 2) AS weightKg
    FROM users u
    LEFT JOIN orders o ON o.userId = u.id AND o.status IN ('picked_up', 'completed')
    WHERE u.role = 'rescuer'
    GROUP BY u.id
    ORDER BY boxesRescued DESC, savedVnd DESC
    LIMIT 10
  `).all();

  return {
    boxesRescued,
    completedOrders: Number(summary.completedOrders || 0),
    savedVnd: Number(summary.savedVnd || 0),
    spentVnd: Number(summary.spentVnd || 0),
    weightKg,
    co2SavedKg,
    storesExplored,
    unlockedBadges: unlockedCount,
    badges,
    monthlyChallenge: {
      title: 'Thử thách tháng: Cứu 5 gói thực phẩm tại Đà Nẵng',
      current: boxesThisMonth,
      target: 5,
      percent: Math.min(100, Math.round((boxesThisMonth / 5) * 100))
    },
    districtLeaderboard,
    userLeaderboard
  };
}
