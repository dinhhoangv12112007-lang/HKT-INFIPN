import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { FOOD_STORES, FOOD_PRODUCTS } from './foodCatalog.js';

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
      avatar TEXT DEFAULT '',
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ownerUserId INTEGER REFERENCES users(id),
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'bakery',
      province TEXT NOT NULL DEFAULT 'TP. Đà Nẵng',
      district TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL,
      lng REAL,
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
      category TEXT NOT NULL CHECK(category IN ('Bakery Box', 'Lunch Box', 'Healthy Box', 'Mixed Box', 'Cafe Box', 'Noodle Box')),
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
      imagesJson TEXT NOT NULL DEFAULT '[]',
      pickupMethod TEXT NOT NULL DEFAULT 'Nhận trực tiếp tại cửa hàng bằng mã QR LOOP',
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
      status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved', 'picked_up', 'cancelled')),
      qrToken TEXT UNIQUE NOT NULL,
      pickupWindow TEXT NOT NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      pickedUpAt TEXT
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

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL,
      key TEXT NOT NULL,
      statusCode INTEGER NOT NULL DEFAULT 0,
      responseJson TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(userId, endpoint, key)
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      boxId INTEGER NOT NULL REFERENCES food_boxes(id) ON DELETE CASCADE,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(userId, boxId)
    );

    CREATE TABLE IF NOT EXISTS seller_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      boxId INTEGER NOT NULL REFERENCES food_boxes(id) ON DELETE CASCADE,
      storeId INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      senderUserId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipientUserId INTEGER REFERENCES users(id) ON DELETE SET NULL,
      message TEXT NOT NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  try {
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique
      ON users(phone)
      WHERE phone IS NOT NULL AND phone != '';
    `);
  } catch (err) {
    console.warn('[LOOP DB] Không thể tạo unique index cho users.phone:', err.message);
  }

  migrateFoodBoxCategoryCheck();
  migrateFoodBoxDetailColumns();
  migrateStoresColumns();
  initCommunitySchema();
}

export const COMMUNITY_DEFAULT_CATEGORIES = [
  ['Chia sẻ thực phẩm', 'Cho tặng, chia sẻ thực phẩm còn dùng tốt với hàng xóm và cộng đồng.'],
  ['Câu chuyện cộng đồng', 'Những câu chuyện truyền cảm hứng về giải cứu thực phẩm ở Đà Nẵng.'],
  ['Mẹo bảo quản thực phẩm', 'Cách bảo quản để thực phẩm tươi lâu, an toàn hơn.'],
  ['Công thức nấu ăn', 'Công thức tận dụng nguyên liệu thừa, món ngon từ đồ ăn dư.'],
  ['Chống lãng phí thực phẩm', 'Thói quen, sáng kiến giúp giảm lãng phí thực phẩm hằng ngày.'],
  ['Hoạt động thiện nguyện', 'Kêu gọi, kết nối các hoạt động thiện nguyện về thực phẩm.'],
  ['Kiến thức và kinh nghiệm', 'Kiến thức dinh dưỡng, an toàn thực phẩm và kinh nghiệm thực tế.']
];

// Phiên 1 Cộng đồng: bảng bài viết, ảnh, bình luận, thích, lưu, báo cáo. Idempotent.
function initCommunitySchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      categoryId INTEGER REFERENCES community_categories(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('draft', 'pending', 'approved', 'rejected', 'hidden')),
      rejectionReason TEXT,
      approvedBy INTEGER REFERENCES users(id) ON DELETE SET NULL,
      approvedAt TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_post_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      postId INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      imageUrl TEXT NOT NULL,
      createdAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      postId INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parentId INTEGER REFERENCES community_comments(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'visible' CHECK(status IN ('visible', 'hidden', 'deleted')),
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      postId INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(postId, userId)
    );

    CREATE TABLE IF NOT EXISTS community_bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      postId INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(postId, userId)
    );

    CREATE TABLE IF NOT EXISTS community_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reporterId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      postId INTEGER REFERENCES community_posts(id) ON DELETE CASCADE,
      commentId INTEGER REFERENCES community_comments(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'resolved', 'dismissed')),
      adminNote TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK(postId IS NOT NULL OR commentId IS NOT NULL)
    );

    CREATE INDEX IF NOT EXISTS idx_cposts_status_created ON community_posts(status, createdAt);
    CREATE INDEX IF NOT EXISTS idx_cposts_user ON community_posts(userId);
    CREATE INDEX IF NOT EXISTS idx_cposts_category ON community_posts(categoryId);
    CREATE INDEX IF NOT EXISTS idx_cimages_post ON community_post_images(postId);
    CREATE INDEX IF NOT EXISTS idx_ccomments_post ON community_comments(postId, status);
    CREATE INDEX IF NOT EXISTS idx_clikes_post ON community_likes(postId);
    CREATE INDEX IF NOT EXISTS idx_cbookmarks_user ON community_bookmarks(userId);
    CREATE INDEX IF NOT EXISTS idx_creports_status ON community_reports(status);
    -- Phiên 2: bình luận lồng nhau, chống spam, báo cáo
    CREATE INDEX IF NOT EXISTS idx_ccomments_parent ON community_comments(parentId);
    CREATE INDEX IF NOT EXISTS idx_ccomments_user ON community_comments(userId, createdAt);
    CREATE INDEX IF NOT EXISTS idx_creports_post ON community_reports(postId);
    CREATE INDEX IF NOT EXISTS idx_creports_comment ON community_reports(commentId);
    -- 1 user chỉ có 1 báo cáo đang chờ cho mỗi đối tượng (bài viết hoặc bình luận)
    CREATE UNIQUE INDEX IF NOT EXISTS uq_creports_pending_post
      ON community_reports(reporterId, postId) WHERE status = 'pending' AND commentId IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS uq_creports_pending_comment
      ON community_reports(reporterId, commentId) WHERE status = 'pending' AND commentId IS NOT NULL;
  `);

  // Thông báo cộng đồng trỏ tới bài viết (cột tùy chọn, không FK để xóa bài không vướng thông báo cũ).
  const notifCols = db.prepare('PRAGMA table_info(notifications)').all().map((c) => c.name);
  if (!notifCols.includes('postId')) {
    db.exec('ALTER TABLE notifications ADD COLUMN postId INTEGER');
  }

  // Phiên 2: ai xử lý báo cáo, lúc nào.
  const reportCols = db.prepare('PRAGMA table_info(community_reports)').all().map((c) => c.name);
  if (!reportCols.includes('handledBy')) {
    db.exec('ALTER TABLE community_reports ADD COLUMN handledBy INTEGER REFERENCES users(id) ON DELETE SET NULL');
  }
  if (!reportCols.includes('handledAt')) {
    db.exec('ALTER TABLE community_reports ADD COLUMN handledAt TEXT');
  }

  const insertCategory = db.prepare('INSERT OR IGNORE INTO community_categories (name, description) VALUES (?, ?)');
  for (const [name, description] of COMMUNITY_DEFAULT_CATEGORIES) {
    insertCategory.run(name, description);
  }
}

function migrateStoresColumns() {
  const info = db.prepare('PRAGMA table_info(stores)').all();
  const cols = info.map((c) => c.name);
  if (!cols.includes('province')) {
    db.exec("ALTER TABLE stores ADD COLUMN province TEXT NOT NULL DEFAULT 'TP. Đà Nẵng'");
  }
  const latCol = info.find((c) => c.name === 'lat');
  const lngCol = info.find((c) => c.name === 'lng');
  if (latCol?.notnull === 1 || lngCol?.notnull === 1) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec('BEGIN;');
      db.exec(`
        CREATE TABLE stores__new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ownerUserId INTEGER REFERENCES users(id),
          name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'bakery',
          province TEXT NOT NULL DEFAULT 'TP. Đà Nẵng',
          district TEXT NOT NULL,
          address TEXT NOT NULL,
          lat REAL,
          lng REAL,
          phone TEXT DEFAULT '',
          description TEXT DEFAULT '',
          verified INTEGER NOT NULL DEFAULT 0,
          rating REAL NOT NULL DEFAULT 4.8,
          createdAt TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      const colList = db.prepare('PRAGMA table_info(stores)').all().map((c) => `"${c.name}"`).join(', ');
      db.exec(`INSERT INTO stores__new (${colList}) SELECT ${colList} FROM stores;`);
      db.exec('DROP TABLE stores;');
      db.exec('ALTER TABLE stores__new RENAME TO stores;');
      db.exec('COMMIT;');
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch {}
      console.warn('[LOOP DB] Migration stores nullable lat/lng thất bại:', err.message);
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
  // Kênh chat khách – quán: 1 = quán đã liên kết tài khoản và nhận tin nhắn trên LOOP, 0 = chỉ liên hệ qua điện thoại.
  // Thêm sau bước dựng lại bảng ở trên để danh sách cột khi chép dữ liệu luôn khớp.
  const chatCols = db.prepare('PRAGMA table_info(stores)').all().map((c) => c.name);
  if (!chatCols.includes('hasChatChannel')) {
    db.exec('ALTER TABLE stores ADD COLUMN hasChatChannel INTEGER NOT NULL DEFAULT 1');
  }
}

// Quán chưa kích hoạt kênh chat (seed demo nhánh "chỉ hiện số điện thoại"). Chỉ áp 1 lần cho mỗi quán:
// điều kiện `hasChatChannel = 1` giúp không ghi đè lại sau khi đã chuyển sang 0.
const STORES_WITHOUT_CHAT = [
  { name: 'Hòa Xuân Artisan Bread — Cẩm Lệ', phone: '0905 412 889' },
  { name: 'Lan Box Bakery — Nguyễn Tri Phương', phone: '0935 268 147' }
];

function syncStoreChatChannels() {
  const stmt = db.prepare('UPDATE stores SET hasChatChannel = 0, phone = ? WHERE name = ? AND hasChatChannel = 1');
  for (const s of STORES_WITHOUT_CHAT) stmt.run(s.phone, s.name);
}

function migrateFoodBoxDetailColumns() {
  const cols = db.prepare('PRAGMA table_info(food_boxes)').all().map((c) => c.name);
  if (!cols.includes('imagesJson')) {
    db.exec("ALTER TABLE food_boxes ADD COLUMN imagesJson TEXT NOT NULL DEFAULT '[]'");
  }
  if (!cols.includes('pickupMethod')) {
    db.exec("ALTER TABLE food_boxes ADD COLUMN pickupMethod TEXT NOT NULL DEFAULT 'Nhận trực tiếp tại cửa hàng bằng mã QR LOOP'");
  }
}

// CSDL cũ có CHECK(category) thiếu 'Noodle Box': dựng lại bảng food_boxes (SQLite không sửa được CHECK).
function migrateFoodBoxCategoryCheck() {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'food_boxes'").get();
  if (!row || row.sql.includes('Noodle Box')) return;

  const newSql = row.sql
    .replace(/CREATE TABLE\s+(IF NOT EXISTS\s+)?"?food_boxes"?/i, 'CREATE TABLE food_boxes__new')
    .replace(/CHECK\s*\(\s*category\s+IN\s*\(([^)]*)\)\s*\)/i, (_m, list) => `CHECK(category IN (${list.trim()}, 'Cafe Box', 'Noodle Box'))`);
  if (!newSql.includes('Noodle Box')) {
    console.warn('[LOOP DB] Không nhận diện được CHECK(category) của food_boxes, bỏ qua migration.');
    return;
  }
  // Nếu list cũ đã có 'Cafe Box' thì loại bản trùng.
  const fixedSql = newSql.replace(/'Cafe Box',\s*('Cafe Box')/, '$1');

  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec('BEGIN;');
    db.exec(fixedSql);
    const cols = db.prepare('PRAGMA table_info(food_boxes)').all().map((c) => `"${c.name}"`).join(', ');
    db.exec(`INSERT INTO food_boxes__new (${cols}) SELECT ${cols} FROM food_boxes;`);
    db.exec('DROP TABLE food_boxes;');
    db.exec('ALTER TABLE food_boxes__new RENAME TO food_boxes;');
    db.exec('COMMIT;');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch {}
    console.warn('[LOOP DB] Migration food_boxes.category thất bại:', err.message);
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

export function extractIdempotencyKey(req) {
  const raw = req.get('Idempotency-Key') || req.body?.idempotencyKey;
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 128);
}

export function claimIdempotencyKey(userId, endpoint, key) {
  if (!key) return { status: 'none' };
  try {
    db.prepare(`
      INSERT INTO idempotency_keys (userId, endpoint, key, statusCode, responseJson)
      VALUES (?, ?, ?, 0, '')
    `).run(userId, endpoint, key);
    return { status: 'claimed' };
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) {
      const existing = db.prepare(`
        SELECT statusCode, responseJson
        FROM idempotency_keys
        WHERE userId = ? AND endpoint = ? AND key = ?
      `).get(userId, endpoint, key);
      return { status: 'duplicate', existing };
    }
    throw err;
  }
}

export function saveIdempotencyKey(userId, endpoint, key, statusCode, payload) {
  if (!key) return;
  db.prepare(`
    UPDATE idempotency_keys
    SET statusCode = ?, responseJson = ?
    WHERE userId = ? AND endpoint = ? AND key = ?
  `).run(statusCode, JSON.stringify(payload), userId, endpoint, key);
}

export function seedIfEmpty() {
  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount === 0) seedBaseData();
  // Chạy cả với DB cũ: bổ sung cửa hàng/sản phẩm từ foodCatalog nếu còn thiếu.
  syncFoodCatalog();
  syncStoreChatChannels();
}

// Đồng bộ bộ sản phẩm ảnh thật (server/foodCatalog.js) vào DB. Idempotent, nhận diện sản phẩm theo imageUrl:
// - Có sẵn (cùng imageUrl): không đụng tới (giữ tồn kho đã bán), trừ bước điều chỉnh giá 2026-12-02 bên dưới.
// - Có gói seed cũ trùng `legacyTitle`: cập nhật tại chỗ (giữ id và lịch sử đơn).
// - Chưa có: thêm mới.
export function syncFoodCatalog() {
  const ownerId = (email) => db.prepare('SELECT id FROM users WHERE email = ?').get(email)?.id ?? null;
  const storeIds = {};
  for (const s of FOOD_STORES) {
    let row = db.prepare('SELECT id FROM stores WHERE name = ?').get(s.name);
    if (!row) {
      const info = db.prepare(`
        INSERT INTO stores (ownerUserId, name, category, district, address, lat, lng, phone, description, verified, rating)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(ownerId(s.owner), s.name, s.category, s.district, s.address, s.lat, s.lng, s.phone, s.description, s.rating);
      row = { id: Number(info.lastInsertRowid) };
    }
    storeIds[s.key] = row.id;
  }

  const fields = [
    'title', 'category', 'description', 'originalPrice', 'rescuePrice', 'quantityTotal', 'quantityLeft', 'weightKg',
    'pickupStart', 'pickupEnd', 'expiryNote', 'storageCondition', 'allergens', 'dietaryTags', 'imageUrl', 'aiGenerated', 'status'
  ];
  const values = (p) => [
    p.title, p.category, p.description, p.originalPrice, p.rescuePrice, p.quantityTotal, p.quantityLeft, p.weightKg,
    p.pickup[0], p.pickup[1], p.expiryNote, p.storageCondition, p.allergens, JSON.stringify(p.dietaryTags), p.img, 0, 'active'
  ];
  const insertBox = db.prepare(`INSERT INTO food_boxes (storeId, ${fields.join(', ')}) VALUES (?, ${fields.map(() => '?').join(', ')})`);
  const updateBox = db.prepare(`UPDATE food_boxes SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`);
  const updatePrice = db.prepare('UPDATE food_boxes SET originalPrice = ?, rescuePrice = ? WHERE id = ?');
  // Điều chỉnh giá 2026-12-02: gói có giá bán > 30.000đ giảm 10% cả giá bán lẫn giá gốc (làm tròn nghìn).
  // DB cũ còn đúng giá seed trước điều chỉnh (giảm 10% rồi làm tròn ra đúng giá catalog mới) thì cập nhật;
  // giá cửa hàng đã tự sửa thì giữ nguyên. Idempotent vì giá mới giảm tiếp 10% không còn khớp catalog.
  const cut10 = (v) => Math.round((v * 0.9) / 1000) * 1000;

  for (const p of FOOD_PRODUCTS) {
    const existing = db.prepare('SELECT id, originalPrice, rescuePrice FROM food_boxes WHERE imageUrl = ?').get(p.img);
    if (existing) {
      if (existing.rescuePrice > 30000 && cut10(existing.rescuePrice) === p.rescuePrice && cut10(existing.originalPrice) === p.originalPrice) {
        updatePrice.run(p.originalPrice, p.rescuePrice, existing.id);
      }
      continue;
    }
    const legacy = p.legacyTitle ? db.prepare('SELECT id FROM food_boxes WHERE title = ? ORDER BY id LIMIT 1').get(p.legacyTitle) : null;
    if (legacy) {
      updateBox.run(...values(p), legacy.id);
      continue;
    }
    const storeId = typeof p.store === 'number' ? p.store : storeIds[p.store];
    if (!storeId || !db.prepare('SELECT id FROM stores WHERE id = ?').get(storeId)) continue;
    insertBox.run(storeId, ...values(p));
  }
}

function seedBaseData() {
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

  // Seed Surprise Boxes: bộ sản phẩm thật từ public/assets/food (xem server/foodCatalog.js)
  syncFoodCatalog();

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

  // Seed historical completed orders so LOOP Impact & Business Intelligence have meaningful data
  // Tổng tiền / tiết kiệm / kg tính từ đúng gói trong catalog (7 gói đầu = id 1..7).
  const boxAt = (i) => db.prepare('SELECT * FROM food_boxes WHERE imageUrl = ?').get(FOOD_PRODUCTS[i].img);
  const historical = [
    ['LP-DN-2601', 0, uRescuer, 2, 'momo', 'picked_up', 'QR-DN-2601-A1', '-6 days', "datetime('now', '-6 days', '+2 hours')"],
    ['LP-DN-2602', 1, uRescuer, 1, 'vnpay', 'picked_up', 'QR-DN-2602-B2', '-5 days', "datetime('now', '-5 days', '+1 hours')"],
    ['LP-DN-2603', 2, uRescuer, 1, 'momo', 'picked_up', 'QR-DN-2603-C3', '-4 days', "datetime('now', '-4 days', '+1 hours')"],
    ['LP-DN-2604', 3, uRescuer, 1, 'cash', 'picked_up', 'QR-DN-2604-D4', '-3 days', "datetime('now', '-3 days', '+1 hours')"],
    ['LP-DN-2605', 4, uRescuer, 1, 'momo', 'picked_up', 'QR-DN-2605-E5', '-2 days', "datetime('now', '-2 days', '+1 hours')"],
    ['LP-DN-2606', 5, uRescuer, 1, 'vnpay', 'picked_up', 'QR-DN-2606-F6', '-1 days', "datetime('now', '-1 days', '+2 hours')"],
    ['LP-DN-2607', 0, uRescuer2, 2, 'momo', 'picked_up', 'QR-DN-2607-G7', '-2 days', "datetime('now', '-2 days', '+1 hours')"],
    ['LP-DN-2608', 2, uRescuer2, 1, 'vnpay', 'picked_up', 'QR-DN-2608-H8', '-1 days', "datetime('now', '-1 days', '+1 hours')"],
    ['LP-DN-2609', 0, uRescuer, 1, 'momo', 'reserved', 'QR-DN-2609-J9', '-1 hours', null]
  ].map(([code, idx, userId, qty, method, status, qr, createdOffset, pickedExpr]) => {
    const b = boxAt(idx);
    return [
      code, b.id, b.storeId, userId, qty, b.rescuePrice * qty, (b.originalPrice - b.rescuePrice) * qty,
      Math.round(b.weightKg * qty * 100) / 100, method, status, qr, `${b.pickupStart}–${b.pickupEnd}`, createdOffset, pickedExpr
    ];
  });

  for (const row of historical) {
    db.prepare(`
      INSERT INTO orders (
        orderCode, boxId, storeId, userId, quantity, totalVnd, savedVnd, weightKg,
        paymentMethod, paymentStatus, status, qrToken, pickupWindow, createdAt, pickedUpAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?, datetime('now', ?), ${row[13] ? row[13] : 'NULL'})
    `).run(row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10], row[11], row[12]);
  }

  // Seed initial Smart Match notifications
  db.prepare(`
    INSERT INTO notifications (userId, type, title, body, boxId, matchScore)
    VALUES (?, 'smart_match', ?, ?, ?, ?)
  `).run(
    uRescuer,
    'LOOP Match! Bento Cơm Chiên & Gà Teriyaki phù hợp 96%',
    'Seoul Bento — Hòa Khánh (cách ~0.3 km) vừa mở bán gói 32.000đ, nhận 19:00–21:00 — đúng ngân sách 40.000đ của bạn!',
    db.prepare('SELECT id FROM food_boxes WHERE imageUrl = ?').get(FOOD_PRODUCTS.find((p) => p.img.includes('com-chien-3-ngan')).img).id,
    96
  );

  db.prepare(`
    INSERT INTO notifications (userId, type, title, body, boxId, matchScore)
    VALUES (?, 'smart_match', ?, ?, ?, ?)
  `).run(
    uRescuer,
    'LOOP Match! Hộp Sandwich & Canapé 69.000đ',
    'Gói Box Tổng hợp tại Tiệm Bánh Mây (Liên Chiểu) phù hợp khung giờ 18:00–21:00, giảm 54%.',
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
}
