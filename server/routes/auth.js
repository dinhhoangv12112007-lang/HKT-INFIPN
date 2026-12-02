import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import multer from 'multer';
import { config } from '../config.js';
import { db } from '../db.js';
import { requireAuth, sanitizeUser, signToken } from '../middleware/auth.js';

export const authRouter = Router();

const AVATAR_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};
const AVATAR_MAX_BYTES = 2 * 1024 * 1024; // 2MB
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadsDir),
  filename: (_req, file, cb) => {
    const ext = AVATAR_MIME_TO_EXT[file.mimetype] || '.jpg';
    cb(null, `avatar-${Date.now()}-${crypto.randomUUID()}${ext}`);
  }
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: AVATAR_MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!AVATAR_MIME_TO_EXT[file.mimetype]) {
      const err = new Error('Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP.');
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  }
});

function detectImageTypeByMagicBytes(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      bytesRead >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function handleAvatarUpload(req, res, next) {
  avatarUpload.single('avatar')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Ảnh đại diện vượt quá dung lượng tối đa 2MB.' });
    }
    return res.status(err.status || 400).json({ error: err.message || 'Tải ảnh đại diện thất bại.' });
  });
}

const DANANG_AREAS = {
  'Liên Chiểu': { lat: 16.0738, lng: 108.1499, label: 'Khu vực ĐH Bách Khoa — Liên Chiểu' },
  'Hải Châu': { lat: 16.0678, lng: 108.2208, label: 'Trung tâm Hải Châu — Cầu Rồng' },
  'Thanh Khê': { lat: 16.0645, lng: 108.1879, label: 'Quận Thanh Khê — Điện Biên Phủ' },
  'Sơn Trà': { lat: 16.0752, lng: 108.2398, label: 'Quận Sơn Trà — Biển Mỹ Khê' },
  'Ngũ Hành Sơn': { lat: 16.0485, lng: 108.2412, label: 'Khu vực ĐH Kinh Tế — Ngũ Hành Sơn' },
  'Cẩm Lệ': { lat: 16.0188, lng: 108.2125, label: 'Khu đô thị Hòa Xuân — Cẩm Lệ' }
};

authRouter.post('/register', (req, res) => {
  const {
    email,
    password,
    name,
    role = 'rescuer',
    district = 'Hải Châu',
    phone = '',
    phoneCountry = 'VN'
  } = req.body || {};
  if (!email || !password || !name) {
    return res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
  }
  if (!['rescuer', 'store'].includes(role)) {
    return res.status(400).json({ error: 'Vai trò đăng ký chỉ hỗ trợ Người mua (rescuer) hoặc Cửa hàng (store).' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'Email này đã được đăng ký.' });
  }

  let normalizedPhone = null;
  const rawPhone = phone === null || phone === undefined ? '' : String(phone).trim();
  if (rawPhone) {
    const country = String(phoneCountry || 'VN').trim().toUpperCase();
    const parsed = parsePhoneNumberFromString(rawPhone, country);
    if (!parsed || !parsed.isValid()) {
      return res.status(400).json({ error: 'Số điện thoại không hợp lệ theo quốc gia đã chọn.' });
    }
    normalizedPhone = parsed.number;
    const dupPhone = db.prepare('SELECT id FROM users WHERE phone = ?').get(normalizedPhone);
    if (dupPhone) {
      return res.status(409).json({ error: 'Số điện thoại này đã được sử dụng.' });
    }
  }

  const area = DANANG_AREAS[district] || DANANG_AREAS['Hải Châu'];
  const passwordHash = bcrypt.hashSync(String(password), 8);
  let result;
  try {
    result = db.prepare(`
      INSERT INTO users (email, passwordHash, name, role, district, lat, lng, phone)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      normalizedEmail,
      passwordHash,
      String(name).trim(),
      role,
      district,
      area.lat,
      area.lng,
      normalizedPhone
    );
  } catch (err) {
    if (String(err.message || '').includes('UNIQUE')) {
      return res.status(409).json({ error: 'Email hoặc số điện thoại này đã tồn tại.' });
    }
    throw err;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
  if (role === 'rescuer') {
    db.prepare(`
      INSERT INTO smart_match_profiles (userId, budgetVnd, areaName, lat, lng)
      VALUES (?, 45000, ?, ?, ?)
    `).run(user.id, area.label, area.lat, area.lng);
  }

  return res.status(201).json({
    token: signToken(user),
    user: sanitizeUser(user)
  });
});

// Cổng đăng nhập (tùy chọn): mỗi cổng chỉ nhận đúng loại tài khoản của nó
const PORTAL_ROLE = { buyer: 'rescuer', provider: 'store', admin: 'admin' };
const PORTAL_NAME = { buyer: 'Người mua', provider: 'Đối tác Cửa hàng', admin: 'Quản trị viên' };
const ROLE_PORTAL = { rescuer: 'buyer', store: 'provider', admin: 'admin' };

authRouter.post('/login', (req, res) => {
  const { email, password, portal } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Vui lòng nhập email và mật khẩu.' });
  }
  if (portal !== undefined && !PORTAL_ROLE[portal]) {
    return res.status(400).json({ error: 'Cổng đăng nhập không hợp lệ.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
  if (!user || !bcrypt.compareSync(String(password), user.passwordHash)) {
    return res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
  }
  // Chỉ kiểm tra sau khi đúng mật khẩu để không lộ email nào thuộc vai trò nào
  if (portal && user.role !== PORTAL_ROLE[portal]) {
    const actual = PORTAL_NAME[ROLE_PORTAL[user.role]] || user.role;
    return res.status(403).json({
      error: `Đây là tài khoản ${actual}, không đăng nhập được ở cổng ${PORTAL_NAME[portal]}. Vui lòng chọn đúng cổng đăng nhập.`
    });
  }
  return res.json({
    token: signToken(user),
    user: sanitizeUser(user)
  });
});

// Quick demo-account switcher for pitching / testing 3 roles
authRouter.post('/demo-login', (req, res) => {
  if (!config.demoAuthEnabled) {
    return res.status(403).json({ error: 'Chức năng đăng nhập demo đã tắt ở môi trường này.' });
  }
  const { role = 'rescuer' } = req.body || {};
  if (role === 'admin') {
    return res.status(403).json({ error: 'Không hỗ trợ đăng nhập nhanh cho vai trò Quản trị viên' });
  }
  const emailByRole = {
    rescuer: 'rescuer@loop.dn',
    store: 'store@loop.dn'
  };
  const email = emailByRole[role];
  if (!email) {
    return res.status(400).json({ error: 'Vai trò demo không hợp lệ.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản demo.' });
  }
  return res.json({
    token: signToken(user),
    user: sanitizeUser(user)
  });
});

authRouter.get('/me', requireAuth, (req, res) => {
  const stores =
    req.user.role === 'store'
      ? db.prepare('SELECT * FROM stores WHERE ownerUserId = ? ORDER BY id ASC').all(req.user.id)
      : [];
  return res.json({ user: req.user, stores });
});

authRouter.get('/profile', requireAuth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) {
    return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
  }
  return res.json({ user: sanitizeUser(user) });
});

authRouter.patch('/profile', requireAuth, (req, res) => {
  const body = req.body || {};
  const updates = [];
  const params = [];

  if (body.name !== undefined) {
    const cleanName = String(body.name).trim();
    if (!cleanName || cleanName.length > 100) {
      return res.status(400).json({ error: 'Họ tên không hợp lệ (1–100 ký tự).' });
    }
    updates.push('name = ?');
    params.push(cleanName);
  }

  if (body.email !== undefined) {
    const cleanEmail = String(body.email).trim().toLowerCase();
    if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
      return res.status(400).json({ error: 'Địa chỉ email không hợp lệ.' });
    }
    const duplicate = db
      .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
      .get(cleanEmail, req.user.id);
    if (duplicate) {
      return res.status(409).json({ error: 'Email này đã được sử dụng bởi tài khoản khác.' });
    }
    updates.push('email = ?');
    params.push(cleanEmail);
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'Không có trường hợp lệ nào được cập nhật (chỉ hỗ trợ họ tên và email).' });
  }

  params.push(req.user.id);
  try {
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  } catch (err) {
    if (String(err.message || '').includes('UNIQUE')) {
      return res.status(409).json({ error: 'Email này đã được sử dụng bởi tài khoản khác.' });
    }
    throw err;
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ user: sanitizeUser(updated) });
});

authRouter.post('/profile/avatar', requireAuth, handleAvatarUpload, (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Vui lòng chọn file ảnh đại diện.' });
  }

  let detectedMime = null;
  try {
    detectedMime = detectImageTypeByMagicBytes(req.file.path);
  } catch {
    detectedMime = null;
  }

  if (!detectedMime || detectedMime !== req.file.mimetype) {
    try {
      fs.unlinkSync(req.file.path);
    } catch {}
    return res.status(400).json({ error: 'File không phải ảnh JPEG, PNG hoặc WebP hợp lệ.' });
  }

  const currentUser = db.prepare('SELECT avatar FROM users WHERE id = ?').get(req.user.id);
  const newAvatarUrl = `/uploads/${req.file.filename}`;

  db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(newAvatarUrl, req.user.id);

  if (currentUser?.avatar && currentUser.avatar.startsWith('/uploads/')) {
    const oldFilename = path.basename(currentUser.avatar);
    if (oldFilename && oldFilename !== req.file.filename) {
      const oldPath = path.join(config.uploadsDir, oldFilename);
      try {
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      } catch {}
    }
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ user: sanitizeUser(updated), avatar: updated.avatar });
});
