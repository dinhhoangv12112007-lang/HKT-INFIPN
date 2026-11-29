import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../db.js';
import { requireAuth, sanitizeUser, signToken } from '../middleware/auth.js';

export const authRouter = Router();

const DANANG_AREAS = {
  'Liên Chiểu': { lat: 16.0738, lng: 108.1499, label: 'Khu vực ĐH Bách Khoa — Liên Chiểu' },
  'Hải Châu': { lat: 16.0678, lng: 108.2208, label: 'Trung tâm Hải Châu — Cầu Rồng' },
  'Thanh Khê': { lat: 16.0645, lng: 108.1879, label: 'Quận Thanh Khê — Điện Biên Phủ' },
  'Sơn Trà': { lat: 16.0752, lng: 108.2398, label: 'Quận Sơn Trà — Biển Mỹ Khê' },
  'Ngũ Hành Sơn': { lat: 16.0485, lng: 108.2412, label: 'Khu vực ĐH Kinh Tế — Ngũ Hành Sơn' },
  'Cẩm Lệ': { lat: 16.0188, lng: 108.2125, label: 'Khu đô thị Hòa Xuân — Cẩm Lệ' }
};

authRouter.post('/register', (req, res) => {
  const { email, password, name, role = 'rescuer', district = 'Hải Châu', phone = '' } = req.body || {};
  if (!email || !password || !name) {
    return res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.' });
  }
  if (!['rescuer', 'store'].includes(role)) {
    return res.status(400).json({ error: 'Vai trò đăng ký chỉ hỗ trợ Người mua (rescuer) hoặc Cửa hàng (store).' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'Email này đã được đăng ký.' });
  }
  const area = DANANG_AREAS[district] || DANANG_AREAS['Hải Châu'];
  const passwordHash = bcrypt.hashSync(String(password), 8);
  const result = db.prepare(`
    INSERT INTO users (email, passwordHash, name, role, district, lat, lng, phone)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(email).trim().toLowerCase(),
    passwordHash,
    String(name).trim(),
    role,
    district,
    area.lat,
    area.lng,
    String(phone || '')
  );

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

authRouter.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Vui lòng nhập email và mật khẩu.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
  if (!user || !bcrypt.compareSync(String(password), user.passwordHash)) {
    return res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
  }
  return res.json({
    token: signToken(user),
    user: sanitizeUser(user)
  });
});

// Quick demo-account switcher for pitching / testing 3 roles
authRouter.post('/demo-login', (req, res) => {
  const { role = 'rescuer' } = req.body || {};
  const emailByRole = {
    rescuer: 'rescuer@loop.dn',
    store: 'store@loop.dn',
    admin: 'admin@loop.dn'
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
