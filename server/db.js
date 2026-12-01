import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import { config } from './config.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
fs.mkdirSync(config.uploadsDir, { recursive: true });

export const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA foreign_keys = ON;');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      passwordHash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('rescuer', 'store', 'admin')),
      district TEXT NOT NULL DEFAULT 'Hải Châu',
      lat REAL NOT NULL DEFAULT 16.0678,
      lng REAL NOT NULL DEFAULT 108.2208,
      phone TEXT DEFAULT '',
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ownerUserId INTEGER REFERENCES users(id),
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'bakery',
      district TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      phone TEXT DEFAULT '',
      description TEXT DEFAULT '',
      verified INTEGER NOT NULL DEFAULT 0,
      rating REAL NOT NULL DEFAULT 4.8,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS food_boxes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      storeId INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('Bakery Box', 'Lunch Box', 'Healthy Box', 'Mixed Box')),
      description TEXT NOT NULL,
      originalPrice INTEGER NOT NULL,
      rescuePrice INTEGER NOT NULL,
      quantityTotal INTEGER NOT NULL,
      quantityLeft INTEGER NOT NULL,
      weightKg REAL NOT NULL DEFAULT 0.6,
      pickupStart TEXT NOT NULL,
      pickupEnd TEXT NOT NULL,
      expiryNote TEXT NOT NULL,
      storageCondition TEXT NOT NULL,
      allergens TEXT NOT NULL DEFAULT '',
      dietaryTags TEXT NOT NULL DEFAULT '[]',
      imageUrl TEXT NOT NULL DEFAULT '',
      aiGenerated INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'sold_out', 'removed')),
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS smart_match_profiles (
      userId INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      budgetVnd INTEGER NOT NULL DEFAULT 45000,
      areaName TEXT NOT NULL DEFAULT 'Khu vực ĐH Bách Khoa — Liên Chiểu',
      lat REAL NOT NULL DEFAULT 16.0738,
      lng REAL NOT NULL DEFAULT 108.1499,
      maxDistanceKm REAL NOT NULL DEFAULT 3.0,
      pickupStart TEXT NOT NULL DEFAULT '17:00',
      pickupEnd TEXT NOT NULL DEFAULT '20:30',
      preferredCategories TEXT NOT NULL DEFAULT '["Bakery Box","Lunch Box"]',
      excludedKeywords TEXT NOT NULL DEFAULT '[]',
      dietaryTags TEXT NOT NULL DEFAULT '[]',
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      orderCode TEXT UNIQUE NOT NULL,
      boxId INTEGER NOT NULL REFERENCES food_boxes(id),
      storeId INTEGER NOT NULL REFERENCES stores(id),
      userId INTEGER NOT NULL REFERENCES users(id),
      quantity INTEGER NOT NULL DEFAULT 1,
      totalVnd INTEGER NOT NULL,
      savedVnd INTEGER NOT NULL,
      weightKg REAL NOT NULL DEFAULT 0.6,
      paymentMethod TEXT NOT NULL DEFAULT 'momo',
      paymentStatus TEXT NOT NULL DEFAULT 'paid',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'reserved', 'confirmed', 'preparing', 'handed_over', 'picked_up', 'completed', 'cancelled')),
      qrToken TEXT UNIQUE NOT NULL,
      pickupWindow TEXT NOT NULL,
      cancelReason TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      confirmedAt TEXT,
      preparingAt TEXT,
      handedOverAt TEXT,
      pickedUpAt TEXT,
      cancelledAt TEXT,
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      orderId INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      actorRole TEXT NOT NULL DEFAULT 'system',
      actorName TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'smart_match',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      boxId INTEGER,
      matchScore INTEGER,
      isRead INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      district TEXT NOT NULL,
      description TEXT NOT NULL,
      targetBoxes INTEGER NOT NULL DEFAULT 100,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'ended')),
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      orderId INTEGER UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      storeId INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      boxId INTEGER NOT NULL REFERENCES food_boxes(id) ON DELETE CASCADE,
      providerRating INTEGER NOT NULL CHECK(providerRating BETWEEN 1 AND 5),
      pickupRating INTEGER NOT NULL CHECK(pickupRating BETWEEN 1 AND 5),
      tags TEXT NOT NULL DEFAULT '[]',
      comment TEXT NOT NULL DEFAULT '',
      storeReply TEXT NOT NULL DEFAULT '',
      storeRepliedAt TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS feedbacks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      storeId INTEGER REFERENCES stores(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'experience' CHECK(category IN ('experience', 'feature', 'store_service', 'community')),
      mood TEXT NOT NULL DEFAULT 'happy' CHECK(mood IN ('love', 'happy', 'improve')),
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'received' CHECK(status IN ('received', 'reviewing', 'responded')),
      adminReply TEXT NOT NULL DEFAULT '',
      respondedAt TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporterUserId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      targetType TEXT NOT NULL CHECK(targetType IN ('box', 'store', 'user')),
      targetId INTEGER NOT NULL,
      targetLabel TEXT NOT NULL DEFAULT '',
      orderId INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      reason TEXT NOT NULL,
      description TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'medium' CHECK(severity IN ('low', 'medium', 'high', 'urgent')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'reviewing', 'resolved', 'dismissed')),
      resolutionNote TEXT NOT NULL DEFAULT '',
      resolvedByUserId INTEGER REFERENCES users(id),
      resolvedAt TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  migrateOrdersSchemaIfNeeded();
  seedCommunityIfEmpty();
}

export function seedCommunityIfEmpty() {
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount === 0) return;

  const revCount = db.prepare('SELECT COUNT(*) AS cnt FROM reviews').get().cnt;
  const fbCount = db.prepare('SELECT COUNT(*) AS cnt FROM feedbacks').get().cnt;
  const repCount = db.prepare('SELECT COUNT(*) AS cnt FROM reports').get().cnt;
  if (revCount > 0 || fbCount > 0 || repCount > 0) return;

  const sampleOrders = db
    .prepare(
      `SELECT id, userId, storeId, boxId FROM orders WHERE status IN ('picked_up', 'completed') ORDER BY id ASC LIMIT 2`
    )
    .all();

  if (sampleOrders.length > 0) {
    const insRev = db.prepare(`
      INSERT INTO reviews (orderId, userId, storeId, boxId, providerRating, pickupRating, tags, comment, storeReply, storeRepliedAt, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    const o1 = sampleOrders[0];
    insRev.run(
      o1.id,
      o1.userId,
      o1.storeId,
      o1.boxId,
      5,
      5,
      JSON.stringify(['Thân thiện', 'Đóng gói sạch đẹp', 'Đúng mô tả']),
      'Bánh croissant và bánh mì bơ tỏi vẫn còn ấm giòn. Anh chị chủ quán nhiệt tình, quét QR nhận trong chưa tới 1 phút!',
      'Tiệm Bánh Mây cảm ơn Minh Anh nhiều nhé! Rất vui được đồng hành cùng bạn giảm lãng phí thực phẩm tại Liên Chiểu.',
      new Date().toISOString().slice(0, 19).replace('T', ' '),
      '-2 days'
    );
    if (sampleOrders[1]) {
      const o2 = sampleOrders[1];
      insRev.run(
        o2.id,
        o2.userId,
        o2.storeId,
        o2.boxId,
        5,
        4,
        JSON.stringify(['Đúng giờ', 'Giá tiết kiệm']),
        'Phần bánh ngọt đa dạng, vừa đủ cho bữa xế của sinh viên. Mong quán mở thêm khung 18h30.',
        '',
        null,
        '-1 days'
      );
    }
  }

  const rescuer = db.prepare("SELECT id FROM users WHERE role = 'rescuer' ORDER BY id ASC LIMIT 1").get();
  const store = db.prepare('SELECT id, name FROM stores ORDER BY id ASC LIMIT 1').get();
  const box = db.prepare('SELECT id, title FROM food_boxes ORDER BY id ASC LIMIT 1').get();

  if (rescuer) {
    db.prepare(`
      INSERT INTO feedbacks (userId, storeId, category, mood, subject, message, status, adminReply, respondedAt, createdAt)
      VALUES (?, ?, 'experience', 'love', ?, ?, 'responded', ?, datetime('now', '-12 hours'), datetime('now', '-1 days'))
    `).run(
      rescuer.id,
      store?.id || null,
      'Giao diện theo dõi đơn & Smart Match rất trực quan',
      'Mình rất thích tính năng báo gói gần ĐH Bách Khoa và theo dõi trạng thái nhận hàng từng bước. Hy vọng có thêm nhiều quán ăn tối quanh khu Hòa Khánh!',
      'Cảm ơn góp ý tuyệt vời của bạn! Đội ngũ LOOP Đà Nẵng đang kết nối thêm 5 quán ăn khu vực Hòa Khánh trong tháng này.'
    );

    if (box) {
      db.prepare(`
        INSERT INTO reports (reporterUserId, targetType, targetId, targetLabel, reason, description, severity, status, createdAt)
        VALUES (?, 'box', ?, ?, ?, ?, 'low', 'reviewing', datetime('now', '-6 hours'))
      `).run(
        rescuer.id,
        box.id,
        box.title,
        'Cần bổ sung chi tiết thành phần dị ứng',
        'Đề xuất cửa hàng ghi rõ hơn loại hạt/bơ sử dụng trong bánh để người dị ứng hạt dễ kiểm tra trước khi đặt.',
      );
    }
  }
}

function migrateOrdersSchemaIfNeeded() {
  const tableMeta = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='orders'").get();
  if (tableMeta?.sql && !tableMeta.sql.includes("'preparing'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec('BEGIN IMMEDIATE');
      db.exec(`
        CREATE TABLE orders_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          orderCode TEXT UNIQUE NOT NULL,
          boxId INTEGER NOT NULL REFERENCES food_boxes(id),
          storeId INTEGER NOT NULL REFERENCES stores(id),
          userId INTEGER NOT NULL REFERENCES users(id),
          quantity INTEGER NOT NULL DEFAULT 1,
          totalVnd INTEGER NOT NULL,
          savedVnd INTEGER NOT NULL,
          weightKg REAL NOT NULL DEFAULT 0.6,
          paymentMethod TEXT NOT NULL DEFAULT 'momo',
          paymentStatus TEXT NOT NULL DEFAULT 'paid',
          status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'reserved', 'confirmed', 'preparing', 'handed_over', 'picked_up', 'completed', 'cancelled')),
          qrToken TEXT UNIQUE NOT NULL,
          pickupWindow TEXT NOT NULL,
          cancelReason TEXT NOT NULL DEFAULT '',
          createdAt TEXT NOT NULL DEFAULT (datetime('now')),
          confirmedAt TEXT,
          preparingAt TEXT,
          handedOverAt TEXT,
          pickedUpAt TEXT,
          cancelledAt TEXT,
          updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO orders_new (
          id, orderCode, boxId, storeId, userId, quantity, totalVnd, savedVnd, weightKg,
          paymentMethod, paymentStatus, status, qrToken, pickupWindow, createdAt, pickedUpAt, updatedAt
        )
        SELECT
          id, orderCode, boxId, storeId, userId, quantity, totalVnd, savedVnd, weightKg,
          paymentMethod, paymentStatus,
          CASE WHEN status = 'reserved' THEN 'pending' ELSE status END,
          qrToken, pickupWindow, createdAt, pickedUpAt, COALESCE(pickedUpAt, createdAt)
        FROM orders;

        DROP TABLE orders;
        ALTER TABLE orders_new RENAME TO orders;
      `);
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch {}
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Backfill initial status history for existing orders missing history
  const ordersWithoutHistory = db.prepare(`
    SELECT o.id, o.status, o.createdAt, o.pickedUpAt
    FROM orders o
    WHERE NOT EXISTS (SELECT 1 FROM order_status_history h WHERE h.orderId = o.id)
  `).all();

  if (ordersWithoutHistory.length > 0) {
    const insertHist = db.prepare(`
      INSERT INTO order_status_history (orderId, status, note, actorRole, actorName, createdAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const o of ordersWithoutHistory) {
      insertHist.run(o.id, 'pending', 'Đơn hàng đã được tạo trên hệ thống LOOP.', 'rescuer', 'Khách hàng', o.createdAt);
      if (o.status === 'picked_up' || o.status === 'completed') {
        insertHist.run(o.id, 'confirmed', 'Cửa hàng đã xác nhận giữ gói thực phẩm.', 'store', 'Cửa hàng', o.createdAt);
        insertHist.run(o.id, 'preparing', 'Cửa hàng đã chuẩn bị xong Surprise Box.', 'store', 'Cửa hàng', o.createdAt);
        insertHist.run(o.id, 'handed_over', 'Đã bàn giao gói thực phẩm tại quầy.', 'store', 'Cửa hàng', o.pickedUpAt || o.createdAt);
        insertHist.run(o.id, o.status, 'Đơn hàng đã hoàn thành & ghi nhận LOOP Impact.', 'store', 'Hệ thống QR', o.pickedUpAt || o.createdAt);
      } else if (o.status === 'cancelled') {
        insertHist.run(o.id, 'cancelled', 'Đơn hàng đã bị hủy.', 'system', 'Hệ thống', o.createdAt);
      }
    }
  }
}

export function seedIfEmpty() {
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount > 0) return;

  const passwordHash = bcrypt.hashSync('loop2026', 8);

  const insertUser = db.prepare(`
    INSERT INTO users (email, passwordHash, name, role, district, lat, lng, phone)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const uRescuer = insertUser.run(
    'rescuer@loop.dn',
    passwordHash,
    'Nguyễn Minh Anh (SV ĐH Bách Khoa)',
    'rescuer',
    'Liên Chiểu',
    16.0738,
    108.1499,
    '0905123456'
  ).lastInsertRowid;

  const uRescuer2 = insertUser.run(
    'rescuer2@loop.dn',
    passwordHash,
    'Trần Quốc Bảo (Hải Châu)',
    'rescuer',
    'Hải Châu',
    16.0678,
    108.2208,
    '0905222333'
  ).lastInsertRowid;

  const uStore1 = insertUser.run(
    'store@loop.dn',
    passwordHash,
    'Chị Lan — Tiệm Bánh Mây',
    'store',
    'Liên Chiểu',
    16.0762,
    108.1518,
    '0914555666'
  ).lastInsertRowid;

  const uStore2 = insertUser.run(
    'store2@loop.dn',
    passwordHash,
    'Anh Huy — Sông Hàn Pastry',
    'store',
    'Hải Châu',
    16.0678,
    108.2245,
    '0914777888'
  ).lastInsertRowid;

  insertUser.run(
    'admin@loop.dn',
    passwordHash,
    'Điều phối viên LOOP Đà Nẵng',
    'admin',
    'Hải Châu',
    16.0678,
    108.2208,
    '02363888999'
  );

  // Align stores 1..6 directly with SynapseBase loop_stores_geo coordinates
  const insertStore = db.prepare(`
    INSERT INTO stores (id, ownerUserId, name, category, district, address, lat, lng, phone, description, verified, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertStore.run(
    1,
    uStore1,
    'Tiệm Bánh Mây — Hòa Khánh',
    'bakery',
    'Liên Chiểu',
    '54 Ngô Sĩ Liên, P. Hòa Khánh Bắc, Q. Liên Chiểu, Đà Nẵng',
    16.0762,
    108.1518,
    '0914555666',
    'Tiệm bánh thủ công gần ĐH Bách Khoa, chuyên bánh mì hoa cúc, croissant và bánh ngọt cuối ngày.',
    1,
    4.9
  );
  insertStore.run(
    2,
    uStore2,
    'Sông Hàn Pastry & Cafe',
    'cafe',
    'Hải Châu',
    '128 Bạch Đằng, P. Hải Châu 1, Q. Hải Châu, Đà Nẵng',
    16.0678,
    108.2245,
    '0914777888',
    'Quán cà phê & bánh ngọt ven sông Hàn với các hộp pastry và sandwich tươi mỗi chiều.',
    1,
    4.8
  );
  insertStore.run(
    3,
    uStore1,
    'Lúa Mạch Bakery — Thanh Khê',
    'bakery',
    'Thanh Khê',
    '215 Điện Biên Phủ, P. Chính Gián, Q. Thanh Khê, Đà Nẵng',
    16.0645,
    108.1879,
    '0905334455',
    'Bánh mì ngũ cốc nguyên cám, bánh bông lan trứng muối và bánh mặn tươi mỗi ngày.',
    1,
    4.7
  );
  insertStore.run(
    4,
    uStore2,
    'Biển Xanh Bakehouse — Sơn Trà',
    'cafe',
    'Sơn Trà',
    '68 Phạm Văn Đồng, P. An Hải Bắc, Q. Sơn Trà, Đà Nẵng',
    16.0752,
    108.2398,
    '0905667788',
    'Cafe brunch & salad bowl gần biển Mỹ Khê, gói Healthy Box & Mixed Box vào buổi chiều.',
    1,
    4.8
  );
  insertStore.run(
    5,
    uStore2,
    'Nắng Mai Cake Studio — Ngũ Hành Sơn',
    'bakery',
    'Ngũ Hành Sơn',
    '92 Ngũ Hành Sơn, P. Mỹ An, Q. Ngũ Hành Sơn, Đà Nẵng',
    16.0485,
    108.2412,
    '0905889900',
    'Gần ĐH Kinh Tế Đà Nẵng, chuyên bánh ngọt Pháp, tart trái cây và bento cake cuối ngày.',
    1,
    4.9
  );
  insertStore.run(
    6,
    uStore1,
    'Hòa Xuân Artisan Bread — Cẩm Lệ',
    'bakery',
    'Cẩm Lệ',
    '45 Nguyễn Phước Lan, P. Hòa Xuân, Q. Cẩm Lệ, Đà Nẵng',
    16.0188,
    108.2125,
    '0905991122',
    'Bánh mì sourdough, bagel và bánh mì que nướng lò củi tại khu đô thị Hòa Xuân.',
    1,
    4.7
  );
  insertStore.run(
    7,
    uStore2,
    'Bếp Nhà Xanh — Hải Châu',
    'restaurant',
    'Hải Châu',
    '33 Phan Châu Trinh, Q. Hải Châu, Đà Nẵng',
    16.0622,
    108.2186,
    '0905445566',
    'Cơm văn phòng thực dưỡng & món chay thanh đạm (đang chờ duyệt tham gia LOOP).',
    0,
    4.6
  );

  // Seed Surprise Boxes
  const insertBox = db.prepare(`
    INSERT INTO food_boxes (
      storeId, title, category, description, originalPrice, rescuePrice,
      quantityTotal, quantityLeft, weightKg, pickupStart, pickupEnd,
      expiryNote, storageCondition, allergens, dietaryTags, imageUrl, aiGenerated, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
  `);

  insertBox.run(
    1,
    'Bakery Surprise Box — Bánh Ngọt & Croissant Cuối Ngày',
    'Bakery Box',
    'Gói bất ngờ gồm 3–4 chiếc bánh nướng trong ngày (croissant bơ Pháp, bánh mì bơ tỏi hoặc su kem). Đóng gói kín, phù hợp ăn tối hoặc bữa sáng hôm sau.',
    100000,
    35000,
    8,
    5,
    0.65,
    '17:30',
    '20:30',
    'Nên sử dụng trong vòng 18 giờ kể từ khi nhận',
    'Nhiệt độ phòng thoáng mát hoặc ngăn mát tủ lạnh',
    'Bột mì (Gluten), Trứng, Sữa/Bơ',
    JSON.stringify(['sweet', 'pastry']),
    '/assets/bakery-box.svg',
    1
  );
  insertBox.run(
    1,
    'Combo Bánh Mì Ngũ Cốc & Sandwich Sinh Viên',
    'Mixed Box',
    'Tuyển chọn 2 bánh mì kẹp nguội + 1 bánh mì hoa cúc mini còn mới cuối buổi chiều, tiết kiệm cho sinh viên khu vực Hòa Khánh.',
    80000,
    29000,
    6,
    4,
    0.55,
    '18:00',
    '21:00',
    'Tiêu thụ tốt nhất trong tối nay',
    'Ngăn mát 4–8°C nếu để qua đêm',
    'Bột mì, Mè, Trứng',
    JSON.stringify(['quick-meal']),
    '/assets/mixed-box.svg',
    1
  );
  insertBox.run(
    2,
    'Sông Hàn Pastry & Muffin Mystery Box',
    'Bakery Box',
    'Hộp 3 món bánh ngọt Âu (muffin việt quất, tart trứng, bánh chuối óc chó) còn dư sau khung giờ chiều tại quán cafe Bạch Đằng.',
    120000,
    45000,
    6,
    3,
    0.6,
    '17:00',
    '20:00',
    'Sử dụng trong vòng 24 giờ',
    'Ngăn mát tủ lạnh',
    'Bột mì, Trứng, Sữa, Có thể chứa hạt óc chó',
    JSON.stringify(['pastry', 'cafe']),
    '/assets/bakery-box.svg',
    1
  );
  insertBox.run(
    3,
    'Lunch Box Cơm Văn Phòng & Bánh Mặn Thanh Khê',
    'Lunch Box',
    'Gồm 2 phần ăn trưa chế biến mới trong ngày hoặc bánh mì chà bông + súp kem nấm còn dư sau giờ cao điểm trưa.',
    95000,
    39000,
    10,
    6,
    0.8,
    '13:30',
    '15:30',
    'Sử dụng ngay trong ngày trước 19:00',
    'Giữ nóng hoặc làm nóng lại bằng lò vi sóng',
    'Bột mì, Đậu nành, Gia vị',
    JSON.stringify(['hot-meal']),
    '/assets/lunch-box.svg',
    0
  );
  insertBox.run(
    4,
    'Healthy Salad & Granola Bowl Box',
    'Healthy Box',
    '1–2 phần salad rau hữu cơ Đà Lạt kèm sốt mè rang, trái cây cắt sẵn và granola ít đường còn dư trong ngày.',
    130000,
    49000,
    5,
    4,
    0.55,
    '16:30',
    '19:30',
    'Sử dụng trong tối hôm nay để giữ độ giòn tươi',
    'Bảo quản ngăn mát 2–6°C',
    'Mè rang, Yến mạch, Có thể chứa đậu phộng',
    JSON.stringify(['vegetarian', 'low-sugar', 'healthy']),
    '/assets/healthy-box.svg',
    1
  );
  insertBox.run(
    5,
    'Mỹ An Sweet Treat Box (Gần ĐH Kinh Tế)',
    'Bakery Box',
    'Hộp bất ngờ gồm tiramisu mini, choux cream và bánh bông lan cuộn trà xanh còn nguyên vẹn cuối ngày.',
    110000,
    38000,
    7,
    5,
    0.5,
    '18:00',
    '21:00',
    'Sử dụng trong vòng 24 giờ',
    'Bắt buộc giữ lạnh 2–6°C',
    'Sữa, Trứng, Bột mì, Gelatin',
    JSON.stringify(['pastry', 'vegetarian']),
    '/assets/bakery-box.svg',
    1
  );
  insertBox.run(
    6,
    'Hòa Xuân Sourdough & Bagel Rescue Box',
    'Mixed Box',
    '1 ổ bánh mì men tự nhiên sourdough + 2 chiếc bagel mè đen nướng sáng nay, thích hợp cho gia đình.',
    140000,
    52000,
    5,
    3,
    0.9,
    '17:00',
    '20:00',
    'Dùng trong 2 ngày nếu bảo quản kín',
    'Nhiệt độ phòng hoặc ngăn đông nếu bảo quản lâu',
    'Bột mì (Gluten), Mè',
    JSON.stringify(['vegetarian', 'artisan']),
    '/assets/mixed-box.svg',
    0
  );

  // Smart Match profile for student rescuer near ĐH Bách Khoa
  db.prepare(`
    INSERT INTO smart_match_profiles (
      userId, budgetVnd, areaName, lat, lng, maxDistanceKm,
      pickupStart, pickupEnd, preferredCategories, excludedKeywords, dietaryTags
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uRescuer,
    40000,
    'Gần ĐH Bách Khoa — Q. Liên Chiểu',
    16.0738,
    108.1499,
    3.5,
    '17:00',
    '20:30',
    JSON.stringify(['Bakery Box', 'Mixed Box', 'Lunch Box']),
    JSON.stringify(['hải sản']),
    JSON.stringify([])
  );

  db.prepare(`
    INSERT INTO smart_match_profiles (
      userId, budgetVnd, areaName, lat, lng, maxDistanceKm,
      pickupStart, pickupEnd, preferredCategories, excludedKeywords, dietaryTags
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    uRescuer2,
    55000,
    'Trung tâm Hải Châu — Cầu Rồng',
    16.0678,
    108.2208,
    4.0,
    '16:30',
    '20:30',
    JSON.stringify(['Bakery Box', 'Healthy Box']),
    JSON.stringify([]),
    JSON.stringify(['vegetarian'])
  );

  // Seed historical completed orders + active tracking pipeline across all 6 statuses
  const historical = [
    ['LP-DN-2601', 1, 1, uRescuer, 2, 70000, 130000, 1.3, 'momo', 'picked_up', 'QR-DN-2601-A1', '17:30–20:30', '-6 days', "datetime('now', '-6 days', '+2 hours')", ''],
    ['LP-DN-2602', 2, 1, uRescuer, 1, 29000, 51000, 0.55, 'vnpay', 'picked_up', 'QR-DN-2602-B2', '18:00–21:00', '-5 days', "datetime('now', '-5 days', '+1 hours')", ''],
    ['LP-DN-2603', 3, 2, uRescuer, 1, 45000, 75000, 0.6, 'momo', 'picked_up', 'QR-DN-2603-C3', '17:00–20:00', '-4 days', "datetime('now', '-4 days', '+1 hours')", ''],
    ['LP-DN-2604', 4, 3, uRescuer, 1, 39000, 56000, 0.8, 'cash', 'picked_up', 'QR-DN-2604-D4', '13:30–15:30', '-3 days', "datetime('now', '-3 days', '+1 hours')", ''],
    ['LP-DN-2605', 5, 4, uRescuer, 1, 49000, 81000, 0.55, 'momo', 'picked_up', 'QR-DN-2605-E5', '16:30–19:30', '-2 days', "datetime('now', '-2 days', '+1 hours')", ''],
    ['LP-DN-2606', 6, 5, uRescuer, 1, 38000, 72000, 0.5, 'vnpay', 'picked_up', 'QR-DN-2606-F6', '18:00–21:00', '-1 days', "datetime('now', '-1 days', '+2 hours')", ''],
    ['LP-DN-2607', 1, 1, uRescuer2, 2, 70000, 130000, 1.3, 'momo', 'picked_up', 'QR-DN-2607-G7', '17:30–20:30', '-2 days', "datetime('now', '-2 days', '+1 hours')", ''],
    ['LP-DN-2608', 3, 2, uRescuer2, 1, 45000, 75000, 0.6, 'vnpay', 'picked_up', 'QR-DN-2608-H8', '17:00–20:00', '-1 days', "datetime('now', '-1 days', '+1 hours')", ''],
    ['LP-DN-2609', 1, 1, uRescuer, 1, 35000, 65000, 0.65, 'momo', 'pending', 'QR-DN-2609-J9', '17:30–20:30', '-25 minutes', null, ''],
    ['LP-DN-2610', 2, 1, uRescuer, 1, 29000, 51000, 0.55, 'vnpay', 'confirmed', 'QR-DN-2610-K1', '18:00–21:00', '-40 minutes', null, ''],
    ['LP-DN-2611', 3, 2, uRescuer, 1, 45000, 75000, 0.6, 'momo', 'preparing', 'QR-DN-2611-L2', '17:00–20:00', '-55 minutes', null, ''],
    ['LP-DN-2612', 5, 4, uRescuer, 1, 49000, 81000, 0.55, 'momo', 'handed_over', 'QR-DN-2612-M3', '16:30–19:30', '-90 minutes', null, ''],
    ['LP-DN-2613', 6, 5, uRescuer, 1, 38000, 72000, 0.5, 'cash', 'cancelled', 'QR-DN-2613-N4', '18:00–21:00', '-3 hours', null, 'Thay đổi lịch học tối nên hủy trước giờ nhận']
  ];

  const insertOrderStmt = db.prepare(`
    INSERT INTO orders (
      orderCode, boxId, storeId, userId, quantity, totalVnd, savedVnd, weightKg,
      paymentMethod, paymentStatus, status, qrToken, pickupWindow, cancelReason,
      createdAt, confirmedAt, preparingAt, handedOverAt, pickedUpAt, cancelledAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?, ?, datetime('now', ?), ?, ?, ?, ?, ?, datetime('now', ?))
  `);
  const insertHistStmt = db.prepare(`
    INSERT INTO order_status_history (orderId, status, note, actorRole, actorName, createdAt)
    VALUES (?, ?, ?, ?, ?, datetime('now', ?))
  `);

  for (const row of historical) {
    const st = row[9];
    const offset = row[12];
    const isCompleted = st === 'picked_up';
    const isCancelled = st === 'cancelled';
    const hasConfirmed = ['confirmed', 'preparing', 'handed_over', 'picked_up'].includes(st);
    const hasPreparing = ['preparing', 'handed_over', 'picked_up'].includes(st);
    const hasHandedOver = ['handed_over', 'picked_up'].includes(st);

    const nowOffsetSql = (extra = '') =>
      db.prepare(`SELECT datetime('now', ?${extra ? ', ?' : ''}) AS ts`).get(...(extra ? [offset, extra] : [offset])).ts;

    const info = insertOrderStmt.run(
      row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7], row[8],
      st, row[10], row[11], row[14] || '', offset,
      hasConfirmed ? nowOffsetSql('+5 minutes') : null,
      hasPreparing ? nowOffsetSql('+15 minutes') : null,
      hasHandedOver ? nowOffsetSql('+30 minutes') : null,
      isCompleted ? nowOffsetSql('+45 minutes') : null,
      isCancelled ? nowOffsetSql('+10 minutes') : null,
      offset
    );

    const orderId = info.lastInsertRowid;
    insertHistStmt.run(orderId, 'pending', 'Đơn hàng được tạo, đang chờ cửa hàng xác nhận.', 'rescuer', 'Người mua', offset);
    if (hasConfirmed) insertHistStmt.run(orderId, 'confirmed', 'Cửa hàng đã xác nhận giữ gói thực phẩm.', 'store', 'Cửa hàng', offset);
    if (hasPreparing) insertHistStmt.run(orderId, 'preparing', 'Cửa hàng đang đóng gói Surprise Box đảm bảo điều kiện bảo quản.', 'store', 'Cửa hàng', offset);
    if (hasHandedOver) insertHistStmt.run(orderId, 'handed_over', 'Đã bàn giao Surprise Box cho khách nhận.', 'store', 'Cửa hàng', offset);
    if (isCompleted) insertHistStmt.run(orderId, 'picked_up', 'Hoàn tất đơn hàng & ghi nhận LOOP Impact.', 'store', 'Hệ thống QR', offset);
    if (isCancelled) insertHistStmt.run(orderId, 'cancelled', row[14] || 'Đơn hàng đã bị hủy.', 'rescuer', 'Người mua', offset);
  }

  // Seed initial Smart Match notifications
  db.prepare(`
    INSERT INTO notifications (userId, type, title, body, boxId, matchScore)
    VALUES (?, 'smart_match', ?, ?, ?, ?)
  `).run(
    uRescuer,
    'LOOP Match! Bakery Surprise Box phù hợp 96%',
    'Tiệm Bánh Mây — Hòa Khánh (cách ~0.3 km) vừa mở bán gói 35.000đ, nhận 17:30–20:30 — đúng ngân sách 40.000đ của bạn!',
    1,
    96
  );

  db.prepare(`
    INSERT INTO notifications (userId, type, title, body, boxId, matchScore)
    VALUES (?, 'smart_match', ?, ?, ?, ?)
  `).run(
    uRescuer,
    'LOOP Match! Combo Bánh Mì Sinh Viên 29.000đ',
    'Gói Mixed Box tại Liên Chiểu phù hợp khung giờ 18:00–21:00 và mức giá tiết kiệm.',
    2,
    91
  );

  // Seed Da Nang campaigns
  db.prepare(`
    INSERT INTO campaigns (title, district, description, targetBoxes, status)
    VALUES (?, ?, ?, ?, 'active')
  `).run(
    'Sinh Viên ĐH Đà Nẵng — Giải Cứu Bánh Cuối Ngày',
    'Liên Chiểu',
    'Kết nối các tiệm bánh quanh ĐH Bách Khoa & ĐH Sư Phạm để giảm lãng phí sau 17:30.',
    200
  );

  db.prepare(`
    INSERT INTO campaigns (title, district, description, targetBoxes, status)
    VALUES (?, ?, ?, ?, 'active')
  `).run(
    'Tuần Lễ Sông Hàn Không Lãng Phí',
    'Hải Châu',
    'Ưu đãi Surprise Box từ các quán cafe và tiệm bánh dọc đường Bạch Đằng – Trần Phú.',
    150
  );

  seedCommunityIfEmpty();
}
