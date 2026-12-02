import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { db } from '../db.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { checkContentPolicy } from '../services/contentFilter.js';
import { createRateLimiter } from '../services/rateLimiter.js';
import {
  SAFE_IMAGE_MIME_TO_EXT,
  allUploadedImagesValid,
  removeUploadByUrl,
  removeUploadedFiles
} from '../services/imageGuard.js';

export const communityRouter = Router();
export const communityAdminRouter = Router();

/* ==== HẰNG SỐ & TIỆN ÍCH ==== */

export const POST_STATUSES = ['draft', 'pending', 'approved', 'rejected', 'hidden'];
const AUTHOR_SUBMIT_STATUSES = ['draft', 'pending']; // user chỉ được lưu nháp hoặc gửi duyệt
const MAX_IMAGES_PER_POST = 6;
const IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5MB mỗi ảnh
const TITLE_MIN = 5;
const TITLE_MAX = 200;
const CONTENT_MIN = 20;
const CONTENT_MAX = 10000;
const REASON_MIN = 5;
const REASON_MAX = 500;
const PAGE_LIMIT_DEFAULT = 10;
const PAGE_LIMIT_MAX = 50;

// Làm sạch chữ người dùng nhập: bỏ ký tự điều khiển, khối script/style, thẻ HTML,
// vô hiệu `<` mở đầu thẻ còn sót. Frontend vẫn phải `esc()` khi render.
export function sanitizeText(value, maxLen) {
  if (value === undefined || value === null) return '';
  let s = String(value).replace(/\r\n?/g, '\n');
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  s = s.replace(/<\s*(script|style|iframe|object|embed|noscript|template)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  s = s.replace(/<\/?[a-zA-Z!?][^>]*>/g, '');
  s = s.replace(/<(?=[a-zA-Z/!?])/g, '‹');
  s = s.replace(/\n{3,}/g, '\n\n').trim();
  return maxLen ? s.slice(0, maxLen).trim() : s;
}

function sanitizeTitle(value) {
  return sanitizeText(value).replace(/\s*\n\s*/g, ' ');
}

function toPositiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function readPagination(query, defaultLimit = PAGE_LIMIT_DEFAULT) {
  const page = Math.max(1, toPositiveInt(query.page) || 1);
  const limit = Math.min(PAGE_LIMIT_MAX, toPositiveInt(query.limit) || defaultLimit);
  return { page, limit, offset: (page - 1) * limit };
}

function categoryExists(categoryId) {
  return Boolean(db.prepare('SELECT 1 FROM community_categories WHERE id = ?').get(categoryId));
}

// Danh sách id ảnh cần gỡ: nhận mảng, chuỗi JSON hoặc "1,2,3".
function parseIdList(raw) {
  if (raw === undefined || raw === null || raw === '') return [];
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      list = raw.split(',');
    }
  }
  if (!Array.isArray(list)) list = [list];
  return [...new Set(list.map(toPositiveInt).filter(Boolean))];
}

/* ==== UPLOAD ẢNH BÀI VIẾT ==== */

const postImageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadsDir),
  filename: (_req, file, cb) => {
    const ext = SAFE_IMAGE_MIME_TO_EXT[file.mimetype] || '.jpg';
    cb(null, `community-${Date.now()}-${crypto.randomUUID()}${ext}`);
  }
});

const postImageUpload = multer({
  storage: postImageStorage,
  limits: { fileSize: IMAGE_MAX_BYTES, files: MAX_IMAGES_PER_POST, fields: 20 },
  fileFilter: (_req, file, cb) => {
    if (!SAFE_IMAGE_MIME_TO_EXT[file.mimetype]) {
      const err = new Error('Chỉ hỗ trợ ảnh định dạng JPEG, PNG hoặc WebP.');
      err.status = 400;
      return cb(err);
    }
    return cb(null, true);
  }
});

// Nhận field `images` (1..6 file). Request JSON không có file vẫn đi qua bình thường.
function handlePostImages(req, res, next) {
  postImageUpload.array('images', MAX_IMAGES_PER_POST)(req, res, (err) => {
    if (!err) {
      if (!allUploadedImagesValid(req.files)) {
        removeUploadedFiles(req.files);
        return res.status(400).json({ error: 'Có file không phải ảnh JPEG, PNG hoặc WebP hợp lệ.' });
      }
      return next();
    }
    removeUploadedFiles(req.files);
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Mỗi ảnh tối đa 5MB.' });
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({ error: `Chỉ được đính kèm tối đa ${MAX_IMAGES_PER_POST} ảnh qua trường "images".` });
    }
    return res.status(err.status || 400).json({ error: err.message || 'Tải ảnh thất bại.' });
  });
}

/* ==== TRUY VẤN & ĐỊNH DẠNG BÀI VIẾT ==== */

// Bình luận được tính/hiển thị: còn `visible` và (là gốc hoặc bình luận gốc của nó cũng `visible`).
function visibleCommentSql(alias) {
  return `${alias}.status = 'visible' AND (${alias}.parentId IS NULL OR EXISTS(
    SELECT 1 FROM community_comments pc WHERE pc.id = ${alias}.parentId AND pc.status = 'visible'))`;
}

// 2 tham số đầu là viewerId (isLiked, isSaved); viewer khách truyền 0.
const POST_SELECT = `
  SELECT
    p.id, p.userId, p.title, p.content, p.categoryId, p.status, p.rejectionReason,
    p.approvedBy, p.approvedAt, p.createdAt, p.updatedAt,
    c.name AS categoryName,
    u.name AS authorName, u.email AS authorEmail, u.avatar AS authorAvatar, u.role AS authorRole,
    (SELECT COUNT(*) FROM community_likes l WHERE l.postId = p.id) AS likeCount,
    (SELECT COUNT(*) FROM community_comments cm WHERE cm.postId = p.id AND ${visibleCommentSql('cm')}) AS commentCount,
    EXISTS(SELECT 1 FROM community_likes l2 WHERE l2.postId = p.id AND l2.userId = ?) AS isLiked,
    EXISTS(SELECT 1 FROM community_bookmarks b WHERE b.postId = p.id AND b.userId = ?) AS isSaved
  FROM community_posts p
  JOIN users u ON u.id = p.userId
  LEFT JOIN community_categories c ON c.id = p.categoryId
`;

function loadImagesByPost(postIds) {
  const map = new Map(postIds.map((id) => [id, []]));
  if (!postIds.length) return map;
  const rows = db.prepare(`
    SELECT id, postId, imageUrl FROM community_post_images
    WHERE postId IN (${postIds.map(() => '?').join(',')})
    ORDER BY id ASC
  `).all(...postIds);
  for (const row of rows) map.get(row.postId)?.push({ id: row.id, imageUrl: row.imageUrl });
  return map;
}

function formatPost(row, images, viewer) {
  const canSeeModeration = Boolean(viewer && (viewer.id === row.userId || viewer.role === 'admin'));
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    status: row.status,
    categoryId: row.categoryId,
    categoryName: row.categoryName || null,
    author: {
      id: row.userId,
      name: row.authorName,
      avatar: row.authorAvatar || '',
      role: row.authorRole,
      // Email người đăng chỉ trả cho admin (modal chi tiết kiểm duyệt)
      ...(viewer?.role === 'admin' ? { email: row.authorEmail || null } : {})
    },
    images: images || [],
    likeCount: Number(row.likeCount || 0),
    commentCount: Number(row.commentCount || 0),
    isLiked: Boolean(viewer && row.isLiked),
    isSaved: Boolean(viewer && row.isSaved),
    isOwner: Boolean(viewer && viewer.id === row.userId),
    rejectionReason: canSeeModeration ? row.rejectionReason || null : null,
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function hydratePosts(rows, viewer) {
  const images = loadImagesByPost(rows.map((r) => r.id));
  return rows.map((row) => formatPost(row, images.get(row.id), viewer));
}

function getPostRow(postId, viewer) {
  const vid = viewer?.id || 0;
  return db.prepare(`${POST_SELECT} WHERE p.id = ?`).get(vid, vid, postId);
}

// Truy vấn danh sách có lọc + phân trang. `where`/`params` là điều kiện đã dựng sẵn.
function listPosts({ where, params, viewer, page, limit, offset }) {
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const vid = viewer?.id || 0;
  const total = db.prepare(`SELECT COUNT(*) AS n FROM community_posts p ${whereSql}`).get(...params).n;
  const rows = db.prepare(`${POST_SELECT} ${whereSql} ORDER BY p.createdAt DESC, p.id DESC LIMIT ? OFFSET ?`)
    .all(vid, vid, ...params, limit, offset);
  return {
    posts: hydratePosts(rows, viewer),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
  };
}

// Lọc chung category_id + q cho cả danh sách công khai và admin.
function applyCommonFilters(query, where, params) {
  const rawCat = query.category_id ?? query.categoryId;
  if (rawCat !== undefined && rawCat !== '') {
    const categoryId = toPositiveInt(rawCat);
    if (!categoryId) return 'category_id không hợp lệ.';
    where.push('p.categoryId = ?');
    params.push(categoryId);
  }
  const q = sanitizeText(query.q, 100);
  if (q) {
    const like = `%${escapeLike(q)}%`;
    where.push("(p.title LIKE ? ESCAPE '\\' OR p.content LIKE ? ESCAPE '\\')");
    params.push(like, like);
  }
  return null;
}

// Kiểm tra nội dung theo trạng thái đích: nháp cho phép thiếu, gửi duyệt phải đủ.
function validatePostFields({ title, content, categoryId }, status) {
  if (!title) return 'Vui lòng nhập tiêu đề bài viết.';
  if (title.length > TITLE_MAX) return `Tiêu đề tối đa ${TITLE_MAX} ký tự.`;
  if (content.length > CONTENT_MAX) return `Nội dung tối đa ${CONTENT_MAX} ký tự.`;
  if (categoryId !== null && !categoryExists(categoryId)) return 'Danh mục không tồn tại.';
  if (status === 'pending') {
    if (title.length < TITLE_MIN) return `Tiêu đề cần ít nhất ${TITLE_MIN} ký tự.`;
    if (content.length < CONTENT_MIN) return `Nội dung cần ít nhất ${CONTENT_MIN} ký tự.`;
    if (categoryId === null) return 'Vui lòng chọn danh mục trước khi gửi duyệt.';
  }
  return null;
}

function readCategoryId(body) {
  const raw = body.category_id ?? body.categoryId;
  if (raw === undefined || raw === null || raw === '') return { categoryId: null };
  const categoryId = toPositiveInt(raw);
  return categoryId ? { categoryId } : { error: 'Danh mục không hợp lệ.' };
}

function readAuthorStatus(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return { status: fallback };
  const status = String(raw).trim().toLowerCase();
  if (!AUTHOR_SUBMIT_STATUSES.includes(status)) {
    return { error: 'Bạn chỉ có thể lưu nháp (draft) hoặc gửi duyệt (pending); trạng thái khác do Quản trị viên quyết định.' };
  }
  return { status };
}

function insertImages(postId, files) {
  const stmt = db.prepare('INSERT INTO community_post_images (postId, imageUrl) VALUES (?, ?)');
  for (const file of files) stmt.run(postId, `/uploads/${file.filename}`);
}

function notifyUser(userId, title, body, postId) {
  db.prepare(`
    INSERT INTO notifications (userId, type, title, body, postId)
    VALUES (?, 'community', ?, ?, ?)
  `).run(userId, title, body, postId ?? null);
}

function notifyAuthor(post, title, body) {
  notifyUser(post.userId, title, body, post.id);
}

// Trích ngắn 1 dòng để chèn vào thông báo.
function snippet(text, max = 80) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/* ==== API CÔNG KHAI / NGƯỜI DÙNG: /api/community ==== */

communityRouter.get('/categories', (_req, res) => {
  const categories = db.prepare(`
    SELECT c.id, c.name, c.description, c.createdAt,
      (SELECT COUNT(*) FROM community_posts p WHERE p.categoryId = c.id AND p.status = 'approved') AS postCount
    FROM community_categories c
    ORDER BY c.id ASC
  `).all();
  return res.json({ categories });
});

// Chỉ trả bài đã duyệt.
communityRouter.get('/posts', optionalAuth, (req, res) => {
  const where = ["p.status = 'approved'"];
  const params = [];
  const filterError = applyCommonFilters(req.query, where, params);
  if (filterError) return res.status(400).json({ error: filterError });
  return res.json(listPosts({ where, params, viewer: req.user, ...readPagination(req.query) }));
});

communityRouter.get('/posts/:id', optionalAuth, (req, res) => {
  const postId = toPositiveInt(req.params.id);
  const row = postId ? getPostRow(postId, req.user) : null;
  const canView = row && (
    row.status === 'approved' ||
    (req.user && (req.user.id === row.userId || req.user.role === 'admin'))
  );
  if (!canView) return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
  return res.json({ post: hydratePosts([row], req.user)[0] });
});

communityRouter.get('/my-posts', requireAuth, (req, res) => {
  const where = ['p.userId = ?'];
  const params = [req.user.id];
  const status = String(req.query.status || 'all').trim().toLowerCase();
  if (status !== 'all') {
    if (!POST_STATUSES.includes(status)) return res.status(400).json({ error: 'Trạng thái lọc không hợp lệ.' });
    where.push('p.status = ?');
    params.push(status);
  }
  const counts = db.prepare(`
    SELECT status, COUNT(*) AS n FROM community_posts WHERE userId = ? GROUP BY status
  `).all(req.user.id);
  const summary = Object.fromEntries(POST_STATUSES.map((s) => [s, 0]));
  for (const row of counts) summary[row.status] = row.n;
  summary.all = counts.reduce((sum, row) => sum + row.n, 0);
  return res.json({ ...listPosts({ where, params, viewer: req.user, ...readPagination(req.query) }), summary });
});

communityRouter.post('/posts', requireAuth, handlePostImages, (req, res) => {
  const files = req.files || [];
  const fail = (code, error) => {
    removeUploadedFiles(files);
    return res.status(code).json({ error });
  };
  const body = req.body || {};

  const { status, error: statusError } = readAuthorStatus(body.status, 'pending');
  if (statusError) return fail(400, statusError);
  const { categoryId, error: catError } = readCategoryId(body);
  if (catError) return fail(400, catError);

  const fields = {
    title: sanitizeTitle(body.title),
    content: sanitizeText(body.content),
    categoryId
  };
  const invalid = validatePostFields(fields, status);
  if (invalid) return fail(400, invalid);

  let postId;
  try {
    db.exec('BEGIN IMMEDIATE');
    const info = db.prepare(`
      INSERT INTO community_posts (userId, title, content, categoryId, status)
      VALUES (?, ?, ?, ?, ?)
    `).run(req.user.id, fields.title, fields.content, fields.categoryId, status);
    postId = Number(info.lastInsertRowid);
    insertImages(postId, files);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    removeUploadedFiles(files);
    throw err;
  }

  return res.status(201).json({
    post: hydratePosts([getPostRow(postId, req.user)], req.user)[0],
    message: status === 'draft' ? 'Đã lưu bản nháp.' : 'Đã gửi bài viết, vui lòng chờ Quản trị viên duyệt.'
  });
});

// Trạng thái mặc định khi tác giả sửa mà không gửi `status`.
const EDIT_DEFAULT_STATUS = {
  draft: 'draft',
  pending: 'pending',
  rejected: 'pending',
  approved: 'pending' // sửa bài đã duyệt phải duyệt lại, tránh tráo nội dung sau khi duyệt
};

communityRouter.put('/posts/:id', requireAuth, handlePostImages, (req, res) => {
  const files = req.files || [];
  const fail = (code, error) => {
    removeUploadedFiles(files);
    return res.status(code).json({ error });
  };
  const postId = toPositiveInt(req.params.id);
  const post = postId ? db.prepare('SELECT * FROM community_posts WHERE id = ?').get(postId) : null;
  // Anti-IDOR: không phải chủ bài thì không lộ bài chưa công khai.
  if (!post || (post.userId !== req.user.id && post.status !== 'approved')) {
    return fail(404, 'Không tìm thấy bài viết.');
  }
  if (post.userId !== req.user.id) return fail(403, 'Bạn chỉ được sửa bài viết của chính mình.');
  if (post.status === 'hidden') return fail(409, 'Bài viết đã bị ẩn do vi phạm, không thể chỉnh sửa.');

  const body = req.body || {};
  const { status, error: statusError } = readAuthorStatus(body.status, EDIT_DEFAULT_STATUS[post.status]);
  if (statusError) return fail(400, statusError);

  let categoryId = post.categoryId;
  if (body.category_id !== undefined || body.categoryId !== undefined) {
    const parsed = readCategoryId(body);
    if (parsed.error) return fail(400, parsed.error);
    categoryId = parsed.categoryId;
  }
  const fields = {
    title: body.title !== undefined ? sanitizeTitle(body.title) : post.title,
    content: body.content !== undefined ? sanitizeText(body.content) : post.content,
    categoryId
  };
  const invalid = validatePostFields(fields, status);
  if (invalid) return fail(400, invalid);

  const existingImages = db.prepare('SELECT id, imageUrl FROM community_post_images WHERE postId = ?').all(post.id);
  const removeIds = new Set(parseIdList(body.removeImageIds ?? body.remove_image_ids));
  const toRemove = existingImages.filter((img) => removeIds.has(img.id));
  if (existingImages.length - toRemove.length + files.length > MAX_IMAGES_PER_POST) {
    return fail(400, `Mỗi bài viết tối đa ${MAX_IMAGES_PER_POST} ảnh.`);
  }

  // Gửi lại (pending) thì xóa lý do từ chối cũ; lưu nháp thì giữ để tác giả còn xem.
  const rejectionReason = status === 'pending' ? null : post.rejectionReason;
  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(`
      UPDATE community_posts
      SET title = ?, content = ?, categoryId = ?, status = ?, rejectionReason = ?,
        approvedBy = NULL, approvedAt = NULL, updatedAt = datetime('now')
      WHERE id = ? AND userId = ?
    `).run(fields.title, fields.content, fields.categoryId, status, rejectionReason, post.id, req.user.id);
    const del = db.prepare('DELETE FROM community_post_images WHERE id = ? AND postId = ?');
    for (const img of toRemove) del.run(img.id, post.id);
    insertImages(post.id, files);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    removeUploadedFiles(files);
    throw err;
  }
  for (const img of toRemove) removeUploadByUrl(img.imageUrl);

  return res.json({
    post: hydratePosts([getPostRow(post.id, req.user)], req.user)[0],
    message: status === 'draft' ? 'Đã lưu bản nháp.' : 'Đã cập nhật, bài viết đang chờ duyệt lại.'
  });
});

communityRouter.delete('/posts/:id', requireAuth, (req, res) => {
  const postId = toPositiveInt(req.params.id);
  const post = postId ? db.prepare('SELECT id, userId, status FROM community_posts WHERE id = ?').get(postId) : null;
  const isAdmin = req.user.role === 'admin';
  if (!post || (post.userId !== req.user.id && !isAdmin && post.status !== 'approved')) {
    return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
  }
  if (post.userId !== req.user.id && !isAdmin) {
    return res.status(403).json({ error: 'Bạn chỉ được xóa bài viết của chính mình.' });
  }
  const images = db.prepare('SELECT imageUrl FROM community_post_images WHERE postId = ?').all(post.id);
  db.prepare('DELETE FROM community_posts WHERE id = ?').run(post.id); // CASCADE ảnh/bình luận/thích/lưu/báo cáo
  for (const img of images) removeUploadByUrl(img.imageUrl);
  return res.json({ ok: true, deletedId: post.id });
});

/* ==== PHIÊN 2: TIỆN ÍCH TƯƠNG TÁC ==== */

const COMMENT_MAX = 1000;
const COMMENT_PAGE_DEFAULT = 20;
const DUPLICATE_WINDOW_SECONDS = 120; // cùng user gửi lại y hệt nội dung trong 2 phút = spam
const REPORT_DESCRIPTION_MAX = 1000;
const ADMIN_NOTE_MIN = 5;
const ADMIN_NOTE_MAX = 1000;
export const COMMENT_STATUSES = ['visible', 'hidden', 'deleted'];
export const REPORT_STATUSES = ['pending', 'resolved', 'dismissed'];

export const REPORT_REASONS = [
  { code: 'spam', label: 'Nội dung spam hoặc quảng cáo' },
  { code: 'misinformation', label: 'Thông tin sai lệch' },
  { code: 'off_topic', label: 'Nội dung không liên quan đến cộng đồng' },
  { code: 'offensive', label: 'Ngôn từ xúc phạm' },
  { code: 'scam', label: 'Nội dung có dấu hiệu lừa đảo' },
  { code: 'inappropriate_image', label: 'Hình ảnh không phù hợp' },
  { code: 'other', label: 'Lý do khác' }
];
const REPORT_REASON_LABEL = new Map(REPORT_REASONS.map((r) => [r.code, r.label]));

// Chống bấm liên tục / gửi dồn dập (theo tiến trình, đủ cho 1 instance).
const likeLimiter = createRateLimiter({ windowMs: 30_000, max: 8 }); // theo user + bài
const bookmarkLimiter = createRateLimiter({ windowMs: 30_000, max: 8 }); // theo user + bài
const commentLimiter = createRateLimiter({ windowMs: 60_000, max: 5 }); // theo user, chỉ tính bình luận tạo thành công
const commentEditLimiter = createRateLimiter({ windowMs: 60_000, max: 10 });
const reportLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: 10 });

function sendRateLimited(res, retryAfterSec, message) {
  res.set('Retry-After', String(retryAfterSec));
  return res.status(429).json({
    error: message || `Bạn thao tác quá nhanh, vui lòng thử lại sau ${retryAfterSec} giây.`,
    retryAfter: retryAfterSec
  });
}

function isPresent(value) {
  return value !== undefined && value !== null && value !== '';
}

// Bài cho phép tương tác: phải `approved`. Bài chưa công khai của người khác → 404 (không lộ tồn tại);
// tác giả/admin đụng vào bài chưa duyệt → 400 kèm `blockedMessage`.
function loadApprovedPost(req, res, blockedMessage) {
  const postId = toPositiveInt(req.params.id);
  const post = postId ? db.prepare('SELECT id, userId, title, status FROM community_posts WHERE id = ?').get(postId) : null;
  const privileged = Boolean(post && req.user && (req.user.id === post.userId || req.user.role === 'admin'));
  if (!post || (post.status !== 'approved' && !privileged)) {
    res.status(404).json({ error: 'Không tìm thấy bài viết.' });
    return null;
  }
  if (post.status !== 'approved') {
    res.status(400).json({ error: blockedMessage });
    return null;
  }
  return post;
}

/* ==== THÍCH & LƯU BÀI ==== */

communityRouter.post('/posts/:id/like', requireAuth, (req, res) => {
  const post = loadApprovedPost(req, res, 'Chỉ có thể thích bài viết đã được duyệt.');
  if (!post) return undefined;
  const limit = likeLimiter.hit(`${req.user.id}:${post.id}`);
  if (!limit.allowed) return sendRateLimited(res, limit.retryAfterSec);

  // UNIQUE(postId, userId): chèn được = thích; đã có = bỏ thích.
  const liked = db.prepare('INSERT OR IGNORE INTO community_likes (postId, userId) VALUES (?, ?)')
    .run(post.id, req.user.id).changes > 0;
  if (!liked) db.prepare('DELETE FROM community_likes WHERE postId = ? AND userId = ?').run(post.id, req.user.id);
  const likesCount = db.prepare('SELECT COUNT(*) AS n FROM community_likes WHERE postId = ?').get(post.id).n;
  return res.json({ postId: post.id, liked, likesCount });
});

communityRouter.post('/posts/:id/bookmark', requireAuth, (req, res) => {
  const post = loadApprovedPost(req, res, 'Chỉ có thể lưu bài viết đã được duyệt.');
  if (!post) return undefined;
  const limit = bookmarkLimiter.hit(`${req.user.id}:${post.id}`);
  if (!limit.allowed) return sendRateLimited(res, limit.retryAfterSec);

  const bookmarked = db.prepare('INSERT OR IGNORE INTO community_bookmarks (postId, userId) VALUES (?, ?)')
    .run(post.id, req.user.id).changes > 0;
  if (!bookmarked) db.prepare('DELETE FROM community_bookmarks WHERE postId = ? AND userId = ?').run(post.id, req.user.id);
  return res.json({
    postId: post.id,
    bookmarked,
    message: bookmarked ? 'Đã lưu bài viết.' : 'Đã bỏ lưu bài viết.'
  });
});

// Bài đã lưu (chỉ bài còn `approved`), mới lưu trước.
communityRouter.get('/bookmarks', requireAuth, (req, res) => {
  const { page, limit, offset } = readPagination(req.query);
  const uid = req.user.id;
  const total = db.prepare(`
    SELECT COUNT(*) AS n FROM community_bookmarks bk
    JOIN community_posts p ON p.id = bk.postId
    WHERE bk.userId = ? AND p.status = 'approved'
  `).get(uid).n;
  const marks = db.prepare(`
    SELECT bk.postId, bk.createdAt AS savedAt FROM community_bookmarks bk
    JOIN community_posts p ON p.id = bk.postId
    WHERE bk.userId = ? AND p.status = 'approved'
    ORDER BY bk.createdAt DESC, bk.id DESC
    LIMIT ? OFFSET ?
  `).all(uid, limit, offset);

  let posts = [];
  if (marks.length) {
    const rows = db.prepare(`${POST_SELECT} WHERE p.id IN (${marks.map(() => '?').join(',')})`)
      .all(uid, uid, ...marks.map((m) => m.postId));
    const byId = new Map(hydratePosts(rows, req.user).map((p) => [p.id, p]));
    posts = marks.filter((m) => byId.has(m.postId)).map((m) => ({ ...byId.get(m.postId), savedAt: m.savedAt }));
  }
  return res.json({ posts, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

/* ==== BÌNH LUẬN (2 CẤP) ==== */

const COMMENT_SELECT = `
  SELECT cm.id, cm.postId, cm.userId, cm.parentId, cm.content, cm.status, cm.createdAt, cm.updatedAt,
    u.name AS authorName, u.avatar AS authorAvatar, u.role AS authorRole
  FROM community_comments cm
  JOIN users u ON u.id = cm.userId
`;

function formatComment(row, viewer) {
  const isOwner = Boolean(viewer && viewer.id === row.userId);
  return {
    id: row.id,
    postId: row.postId,
    parentId: row.parentId ?? null,
    content: row.content,
    status: row.status,
    author: { id: row.userId, name: row.authorName, avatar: row.authorAvatar || '', role: row.authorRole },
    isOwner,
    canEdit: isOwner || viewer?.role === 'admin',
    isEdited: row.updatedAt !== row.createdAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function getCommentRow(commentId) {
  return db.prepare(`${COMMENT_SELECT} WHERE cm.id = ?`).get(commentId);
}

// Làm sạch + kiểm tra độ dài + bộ lọc từ ngữ/link. Trả { content } hoặc { error }.
function readCommentContent(raw) {
  const content = sanitizeText(raw);
  if (!content) return { error: 'Vui lòng nhập nội dung bình luận.' };
  if (content.length > COMMENT_MAX) return { error: `Bình luận tối đa ${COMMENT_MAX} ký tự.` };
  const policyError = checkContentPolicy(content);
  if (policyError) return { error: policyError };
  return { content };
}

function normalizeForDuplicate(text) {
  return String(text).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function isDuplicateComment(userId, content) {
  const recent = db.prepare(`
    SELECT content FROM community_comments
    WHERE userId = ? AND createdAt >= datetime('now', ?)
    ORDER BY id DESC LIMIT 20
  `).all(userId, `-${DUPLICATE_WINDOW_SECONDS} seconds`);
  const target = normalizeForDuplicate(content);
  return recent.some((r) => normalizeForDuplicate(r.content) === target);
}

// Cây 2 cấp: bình luận gốc (mới trước, có phân trang) + toàn bộ trả lời (cũ trước).
communityRouter.get('/posts/:id/comments', optionalAuth, (req, res) => {
  const post = loadApprovedPost(req, res, 'Bài viết chưa được duyệt nên chưa có bình luận.');
  if (!post) return undefined;
  const { page, limit, offset } = readPagination(req.query, COMMENT_PAGE_DEFAULT);

  const totalRoots = db.prepare(`
    SELECT COUNT(*) AS n FROM community_comments
    WHERE postId = ? AND parentId IS NULL AND status = 'visible'
  `).get(post.id).n;
  const totalComments = db.prepare(`
    SELECT COUNT(*) AS n FROM community_comments cm WHERE cm.postId = ? AND ${visibleCommentSql('cm')}
  `).get(post.id).n;
  const roots = db.prepare(`
    ${COMMENT_SELECT}
    WHERE cm.postId = ? AND cm.parentId IS NULL AND cm.status = 'visible'
    ORDER BY cm.createdAt DESC, cm.id DESC
    LIMIT ? OFFSET ?
  `).all(post.id, limit, offset);

  const repliesByRoot = new Map(roots.map((r) => [r.id, []]));
  if (roots.length) {
    const replies = db.prepare(`
      ${COMMENT_SELECT}
      WHERE cm.parentId IN (${roots.map(() => '?').join(',')}) AND cm.status = 'visible'
      ORDER BY cm.createdAt ASC, cm.id ASC
    `).all(...roots.map((r) => r.id));
    for (const reply of replies) repliesByRoot.get(reply.parentId)?.push(formatComment(reply, req.user));
  }

  const comments = roots.map((root) => {
    const replies = repliesByRoot.get(root.id) || [];
    return { ...formatComment(root, req.user), replies, replyCount: replies.length };
  });
  return res.json({
    postId: post.id,
    comments,
    totalComments,
    pagination: { page, limit, total: totalRoots, totalPages: Math.max(1, Math.ceil(totalRoots / limit)) }
  });
});

communityRouter.post('/posts/:id/comments', requireAuth, (req, res) => {
  const post = loadApprovedPost(req, res, 'Bài viết chưa được duyệt, chưa thể bình luận.');
  if (!post) return undefined;
  const body = req.body || {};

  const { content, error } = readCommentContent(body.content);
  if (error) return res.status(400).json({ error });

  // parent_id tùy chọn; trả lời một câu trả lời thì gắn vào bình luận gốc để cây luôn 2 cấp.
  let parent = null;
  let rootId = null;
  const rawParent = body.parent_id ?? body.parentId;
  if (isPresent(rawParent)) {
    const parentId = toPositiveInt(rawParent);
    if (!parentId) return res.status(400).json({ error: 'parent_id không hợp lệ.' });
    parent = db.prepare('SELECT id, postId, userId, parentId, status FROM community_comments WHERE id = ?').get(parentId);
    let root = parent;
    if (parent?.parentId) {
      root = db.prepare('SELECT id, status FROM community_comments WHERE id = ?').get(parent.parentId);
    }
    if (!parent || parent.postId !== post.id || parent.status !== 'visible' || root?.status !== 'visible') {
      return res.status(404).json({ error: 'Bình luận cần trả lời không tồn tại hoặc đã bị ẩn.' });
    }
    rootId = root.id;
  }

  if (isDuplicateComment(req.user.id, content)) {
    return res.status(409).json({ error: 'Bạn vừa gửi nội dung này rồi, vui lòng không gửi lặp lại.' });
  }
  const key = String(req.user.id);
  const limit = commentLimiter.check(key);
  if (!limit.allowed) {
    return sendRateLimited(res, limit.retryAfterSec, `Bạn bình luận quá nhanh, vui lòng thử lại sau ${limit.retryAfterSec} giây.`);
  }

  const info = db.prepare(`
    INSERT INTO community_comments (postId, userId, parentId, content) VALUES (?, ?, ?, ?)
  `).run(post.id, req.user.id, rootId, content);
  commentLimiter.record(key);
  const commentId = Number(info.lastInsertRowid);

  // Thông báo: chủ bình luận được trả lời, và chủ bài (không báo cho chính mình, không báo 2 lần).
  const actor = req.user.name || 'Một thành viên';
  const notified = new Set([req.user.id]);
  if (parent && !notified.has(parent.userId)) {
    notifyUser(parent.userId, 'Có người trả lời bình luận của bạn',
      `${actor} đã trả lời bình luận của bạn trong bài viết "${snippet(post.title, 60)}": "${snippet(content)}"`, post.id);
    notified.add(parent.userId);
  }
  if (!notified.has(post.userId)) {
    notifyUser(post.userId, 'Bình luận mới trên bài viết của bạn',
      `${actor} đã bình luận về bài viết "${snippet(post.title, 60)}": "${snippet(content)}"`, post.id);
  }

  return res.status(201).json({
    comment: formatComment(getCommentRow(commentId), req.user),
    message: parent ? 'Đã gửi trả lời.' : 'Đã gửi bình luận.'
  });
});

// Anti-IDOR: bình luận không công khai của người khác → 404; công khai nhưng không phải chủ → 403.
function loadCommentForOwner(req, res, verb) {
  const commentId = toPositiveInt(req.params.id);
  const comment = commentId ? db.prepare(`
    SELECT cm.*, p.status AS postStatus, p.title AS postTitle
    FROM community_comments cm JOIN community_posts p ON p.id = cm.postId
    WHERE cm.id = ?
  `).get(commentId) : null;
  const isAdmin = req.user.role === 'admin';
  const isOwner = Boolean(comment && comment.userId === req.user.id);
  const isPublic = Boolean(comment && comment.status === 'visible' && comment.postStatus === 'approved');
  if (!comment || comment.status === 'deleted' || (!isOwner && !isAdmin && !isPublic)) {
    res.status(404).json({ error: 'Không tìm thấy bình luận.' });
    return null;
  }
  if (!isOwner && !isAdmin) {
    res.status(403).json({ error: `Bạn chỉ được ${verb} bình luận của chính mình.` });
    return null;
  }
  return { comment, isOwner, isAdmin };
}

communityRouter.put('/comments/:id', requireAuth, (req, res) => {
  const loaded = loadCommentForOwner(req, res, 'sửa');
  if (!loaded) return undefined;
  const { comment, isAdmin } = loaded;
  if (!isAdmin && comment.status === 'hidden') {
    return res.status(409).json({ error: 'Bình luận đã bị ẩn do vi phạm, không thể chỉnh sửa.' });
  }
  if (!isAdmin && comment.postStatus !== 'approved') {
    return res.status(409).json({ error: 'Bài viết không còn công khai, không thể chỉnh sửa bình luận.' });
  }
  const { content, error } = readCommentContent((req.body || {}).content);
  if (error) return res.status(400).json({ error });
  const limit = commentEditLimiter.hit(String(req.user.id));
  if (!limit.allowed) return sendRateLimited(res, limit.retryAfterSec);

  const info = db.prepare(`
    UPDATE community_comments SET content = ?, updatedAt = datetime('now')
    WHERE id = ? AND status = ?
  `).run(content, comment.id, comment.status);
  if (!info.changes) return res.status(409).json({ error: 'Bình luận vừa được xử lý, vui lòng tải lại.' });
  return res.json({ comment: formatComment(getCommentRow(comment.id), req.user), message: 'Đã cập nhật bình luận.' });
});

// Xóa mềm (status = 'deleted') để giữ lịch sử báo cáo; trả lời của bình luận gốc bị ẩn theo.
communityRouter.delete('/comments/:id', requireAuth, (req, res) => {
  const loaded = loadCommentForOwner(req, res, 'xóa');
  if (!loaded) return undefined;
  const { comment, isOwner } = loaded;
  const info = db.prepare(`
    UPDATE community_comments SET status = 'deleted', updatedAt = datetime('now')
    WHERE id = ? AND status = ?
  `).run(comment.id, comment.status);
  if (!info.changes) return res.status(409).json({ error: 'Bình luận vừa được xử lý, vui lòng tải lại.' });
  if (!isOwner) {
    notifyUser(comment.userId, 'Bình luận đã bị xóa',
      `Bình luận "${snippet(comment.content)}" của bạn trong bài viết "${snippet(comment.postTitle, 60)}" đã bị Quản trị viên xóa.`,
      comment.postId);
  }
  return res.json({ ok: true, deletedId: comment.id });
});

/* ==== BÁO CÁO VI PHẠM ==== */

// Nhận mã (`spam`) hoặc nhãn tiếng Việt ("Nội dung spam hoặc quảng cáo").
function resolveReportReason(raw) {
  const value = String(raw ?? '').normalize('NFC').trim().toLowerCase();
  if (!value) return null;
  const match = REPORT_REASONS.find((r) => r.code === value || r.label.toLowerCase() === value);
  return match ? match.code : null;
}

communityRouter.get('/report-reasons', (_req, res) => res.json({ reasons: REPORT_REASONS }));

communityRouter.post('/reports', requireAuth, (req, res) => {
  const body = req.body || {};
  const rawPost = body.post_id ?? body.postId;
  const rawComment = body.comment_id ?? body.commentId;
  if (isPresent(rawPost) === isPresent(rawComment)) {
    return res.status(400).json({ error: 'Vui lòng chọn đúng một đối tượng cần báo cáo: post_id hoặc comment_id.' });
  }
  const reason = resolveReportReason(body.reason);
  if (!reason) {
    return res.status(400).json({ error: `Lý do báo cáo không hợp lệ. Chọn một trong: ${REPORT_REASONS.map((r) => r.label).join('; ')}.` });
  }
  const description = sanitizeText(body.description);
  if (description.length > REPORT_DESCRIPTION_MAX) {
    return res.status(400).json({ error: `Mô tả tối đa ${REPORT_DESCRIPTION_MAX} ký tự.` });
  }
  if (reason === 'other' && description.length < REASON_MIN) {
    return res.status(400).json({ error: `Vui lòng mô tả cụ thể với "Lý do khác" (ít nhất ${REASON_MIN} ký tự).` });
  }

  // Chỉ báo cáo được nội dung đang công khai; không lộ nội dung ẩn.
  let postId;
  let commentId = null;
  let ownerId;
  if (isPresent(rawComment)) {
    const id = toPositiveInt(rawComment);
    const comment = id ? db.prepare(`
      SELECT cm.id, cm.postId, cm.userId, cm.status, p.status AS postStatus
      FROM community_comments cm JOIN community_posts p ON p.id = cm.postId WHERE cm.id = ?
    `).get(id) : null;
    if (!comment || comment.status !== 'visible' || comment.postStatus !== 'approved') {
      return res.status(404).json({ error: 'Không tìm thấy bình luận.' });
    }
    if (reason === 'inappropriate_image') {
      return res.status(400).json({ error: 'Bình luận không có hình ảnh, vui lòng chọn lý do khác.' });
    }
    postId = comment.postId;
    commentId = comment.id;
    ownerId = comment.userId;
  } else {
    const id = toPositiveInt(rawPost);
    const post = id ? db.prepare('SELECT id, userId, status FROM community_posts WHERE id = ?').get(id) : null;
    if (!post || post.status !== 'approved') return res.status(404).json({ error: 'Không tìm thấy bài viết.' });
    postId = post.id;
    ownerId = post.userId;
  }
  if (ownerId === req.user.id) {
    return res.status(400).json({ error: 'Bạn không thể báo cáo nội dung của chính mình.' });
  }

  const duplicateMsg = 'Bạn đã báo cáo nội dung này, Quản trị viên đang xem xét.';
  const existing = commentId
    ? db.prepare("SELECT 1 FROM community_reports WHERE reporterId = ? AND commentId = ? AND status = 'pending'").get(req.user.id, commentId)
    : db.prepare("SELECT 1 FROM community_reports WHERE reporterId = ? AND postId = ? AND commentId IS NULL AND status = 'pending'").get(req.user.id, postId);
  if (existing) return res.status(409).json({ error: duplicateMsg });

  const limit = reportLimiter.hit(String(req.user.id));
  if (!limit.allowed) return sendRateLimited(res, limit.retryAfterSec, 'Bạn gửi quá nhiều báo cáo, vui lòng thử lại sau.');

  let reportId;
  try {
    reportId = Number(db.prepare(`
      INSERT INTO community_reports (reporterId, postId, commentId, reason, description) VALUES (?, ?, ?, ?, ?)
    `).run(req.user.id, postId, commentId, reason, description).lastInsertRowid);
  } catch (err) {
    // Unique index một phần (uq_creports_pending_*) chặn gửi trùng đồng thời.
    if (/UNIQUE/i.test(String(err?.message))) return res.status(409).json({ error: duplicateMsg });
    throw err;
  }
  const row = db.prepare('SELECT * FROM community_reports WHERE id = ?').get(reportId);
  return res.status(201).json({
    report: {
      id: row.id,
      targetType: row.commentId ? 'comment' : 'post',
      postId: row.postId,
      commentId: row.commentId,
      reason: row.reason,
      reasonLabel: REPORT_REASON_LABEL.get(row.reason),
      description: row.description,
      status: row.status,
      createdAt: row.createdAt
    },
    message: 'Cảm ơn bạn đã báo cáo, Quản trị viên sẽ xem xét sớm.'
  });
});

/* ==== API QUẢN TRỊ: /api/admin/community ==== */

communityAdminRouter.use(requireRole('admin'));

communityAdminRouter.get('/posts', (req, res) => {
  const where = [];
  const params = [];
  const status = String(req.query.status || 'all').trim().toLowerCase();
  if (status !== 'all') {
    if (!POST_STATUSES.includes(status)) return res.status(400).json({ error: 'Trạng thái lọc không hợp lệ.' });
    where.push('p.status = ?');
    params.push(status);
  }
  const filterError = applyCommonFilters(req.query, where, params);
  if (filterError) return res.status(400).json({ error: filterError });

  const stats = db.prepare(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(status = 'pending'), 0) AS pending,
      COALESCE(SUM(status = 'approved'), 0) AS approved,
      COALESCE(SUM(status = 'rejected'), 0) AS rejected,
      COALESCE(SUM(status = 'hidden'), 0) AS hidden,
      COALESCE(SUM(status = 'draft'), 0) AS draft,
      (SELECT COUNT(*) FROM community_reports WHERE status = 'pending') AS pendingReports
    FROM community_posts
  `).get();
  return res.json({ ...listPosts({ where, params, viewer: req.user, ...readPagination(req.query) }), stats });
});

function loadPostForModeration(req, res) {
  const postId = toPositiveInt(req.params.id);
  const post = postId ? db.prepare('SELECT * FROM community_posts WHERE id = ?').get(postId) : null;
  if (!post) {
    res.status(404).json({ error: 'Không tìm thấy bài viết.' });
    return null;
  }
  if (post.status === 'draft') {
    res.status(409).json({ error: 'Bài viết còn là bản nháp, tác giả chưa gửi duyệt.' });
    return null;
  }
  return post;
}

function moderationResponse(res, req, postId, message) {
  return res.json({ post: hydratePosts([getPostRow(postId, req.user)], req.user)[0], message });
}

communityAdminRouter.patch('/posts/:id/approve', (req, res) => {
  const post = loadPostForModeration(req, res);
  if (!post) return undefined;
  if (post.status === 'approved') return res.status(409).json({ error: 'Bài viết đã được duyệt trước đó.' });

  // Điều kiện status trong WHERE chống 2 admin duyệt trùng.
  const info = db.prepare(`
    UPDATE community_posts
    SET status = 'approved', rejectionReason = NULL, approvedBy = ?, approvedAt = datetime('now'), updatedAt = datetime('now')
    WHERE id = ? AND status = ?
  `).run(req.user.id, post.id, post.status);
  if (!info.changes) return res.status(409).json({ error: 'Bài viết vừa được xử lý, vui lòng tải lại.' });

  notifyAuthor(post, 'Bài viết đã được duyệt', `Bài viết "${post.title}" của bạn đã được duyệt và hiển thị trên Cộng đồng LOOP.`);
  return moderationResponse(res, req, post.id, 'Đã duyệt bài viết.');
});

communityAdminRouter.patch('/posts/:id/reject', (req, res) => {
  const body = req.body || {};
  const reason = sanitizeText(body.rejection_reason ?? body.rejectionReason ?? body.reason, REASON_MAX);
  if (reason.length < REASON_MIN) {
    return res.status(400).json({ error: `Vui lòng nhập lý do từ chối (ít nhất ${REASON_MIN} ký tự).` });
  }
  const post = loadPostForModeration(req, res);
  if (!post) return undefined;
  if (post.status === 'rejected') return res.status(409).json({ error: 'Bài viết đã bị từ chối trước đó.' });

  const info = db.prepare(`
    UPDATE community_posts
    SET status = 'rejected', rejectionReason = ?, approvedBy = NULL, approvedAt = NULL, updatedAt = datetime('now')
    WHERE id = ? AND status = ?
  `).run(reason, post.id, post.status);
  if (!info.changes) return res.status(409).json({ error: 'Bài viết vừa được xử lý, vui lòng tải lại.' });

  notifyAuthor(post, 'Bài viết bị từ chối', `Bài viết "${post.title}" chưa được duyệt. Lý do: ${reason}. Bạn có thể chỉnh sửa và gửi lại.`);
  return moderationResponse(res, req, post.id, 'Đã từ chối bài viết.');
});

communityAdminRouter.patch('/posts/:id/hide', (req, res) => {
  const body = req.body || {};
  const reason = sanitizeText(body.reason ?? body.rejection_reason ?? body.rejectionReason, REASON_MAX);
  const post = loadPostForModeration(req, res);
  if (!post) return undefined;
  if (post.status === 'hidden') return res.status(409).json({ error: 'Bài viết đã bị ẩn trước đó.' });

  const info = db.prepare(`
    UPDATE community_posts
    SET status = 'hidden', rejectionReason = ?, updatedAt = datetime('now')
    WHERE id = ? AND status = ?
  `).run(reason || null, post.id, post.status);
  if (!info.changes) return res.status(409).json({ error: 'Bài viết vừa được xử lý, vui lòng tải lại.' });

  const suffix = reason ? ` Lý do: ${reason}.` : '';
  notifyAuthor(post, 'Bài viết đã bị ẩn', `Bài viết "${post.title}" đã bị ẩn do vi phạm quy định Cộng đồng LOOP.${suffix}`);
  return moderationResponse(res, req, post.id, 'Đã ẩn bài viết.');
});

/* ==== QUẢN TRỊ BÌNH LUẬN ==== */

const ADMIN_COMMENT_FROM = `
  FROM community_comments cm
  JOIN users u ON u.id = cm.userId
  JOIN community_posts p ON p.id = cm.postId
`;
const ADMIN_COMMENT_SELECT = `
  SELECT cm.id, cm.postId, cm.userId, cm.parentId, cm.content, cm.status, cm.createdAt, cm.updatedAt,
    u.name AS authorName, u.email AS authorEmail, u.avatar AS authorAvatar, u.role AS authorRole,
    p.title AS postTitle, p.status AS postStatus,
    (SELECT COUNT(*) FROM community_reports r WHERE r.commentId = cm.id) AS reportCount,
    (SELECT COUNT(*) FROM community_reports r WHERE r.commentId = cm.id AND r.status = 'pending') AS pendingReportCount
  ${ADMIN_COMMENT_FROM}
`;

function formatAdminComment(row) {
  return {
    id: row.id,
    postId: row.postId,
    postTitle: row.postTitle,
    postStatus: row.postStatus,
    parentId: row.parentId ?? null,
    content: row.content,
    status: row.status,
    author: { id: row.userId, name: row.authorName, email: row.authorEmail, avatar: row.authorAvatar || '', role: row.authorRole },
    reportCount: Number(row.reportCount || 0),
    pendingReportCount: Number(row.pendingReportCount || 0),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

const COMMENT_STATUS_NOTICE = {
  hidden: ['Bình luận đã bị ẩn', 'đã bị ẩn do vi phạm quy định Cộng đồng LOOP'],
  deleted: ['Bình luận đã bị xóa', 'đã bị xóa do vi phạm quy định Cộng đồng LOOP'],
  visible: ['Bình luận đã được khôi phục', 'đã được Quản trị viên khôi phục hiển thị']
};

// Đổi trạng thái có điều kiện (chống xử lý trùng) + thông báo người đăng. Trả true nếu đổi được.
function setCommentStatusByAdmin(comment, status, reason, postTitle) {
  const info = db.prepare(`
    UPDATE community_comments SET status = ?, updatedAt = datetime('now') WHERE id = ? AND status = ?
  `).run(status, comment.id, comment.status);
  if (!info.changes) return false;
  const [title, verb] = COMMENT_STATUS_NOTICE[status];
  const suffix = reason ? ` Lý do: ${reason}.` : '';
  notifyUser(comment.userId, title,
    `Bình luận "${snippet(comment.content)}" của bạn trong bài viết "${snippet(postTitle, 60)}" ${verb}.${suffix}`,
    comment.postId);
  return true;
}

// Lọc: status=all|visible|hidden|deleted, reported=true (có báo cáo đang chờ) | any (từng bị báo cáo),
// q (nội dung, tên hoặc email người đăng), post_id, user_id; phân trang.
communityAdminRouter.get('/comments', (req, res) => {
  const where = [];
  const params = [];
  const status = String(req.query.status || 'all').trim().toLowerCase();
  if (status !== 'all') {
    if (!COMMENT_STATUSES.includes(status)) return res.status(400).json({ error: 'Trạng thái lọc không hợp lệ.' });
    where.push('cm.status = ?');
    params.push(status);
  }
  const reported = String(req.query.reported || '').trim().toLowerCase();
  if (['true', '1', 'pending'].includes(reported)) {
    where.push("EXISTS(SELECT 1 FROM community_reports r WHERE r.commentId = cm.id AND r.status = 'pending')");
  } else if (reported === 'any') {
    where.push('EXISTS(SELECT 1 FROM community_reports r WHERE r.commentId = cm.id)');
  }
  for (const [param, column] of [['post_id', 'cm.postId'], ['user_id', 'cm.userId']]) {
    const raw = req.query[param] ?? req.query[param.replace('_id', 'Id')];
    if (isPresent(raw)) {
      const id = toPositiveInt(raw);
      if (!id) return res.status(400).json({ error: `${param} không hợp lệ.` });
      where.push(`${column} = ?`);
      params.push(id);
    }
  }
  const q = sanitizeText(req.query.q, 100);
  if (q) {
    const like = `%${escapeLike(q)}%`;
    where.push("(cm.content LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')");
    params.push(like, like, like);
  }

  const { page, limit, offset } = readPagination(req.query, COMMENT_PAGE_DEFAULT);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n ${ADMIN_COMMENT_FROM} ${whereSql}`).get(...params).n;
  const rows = db.prepare(`${ADMIN_COMMENT_SELECT} ${whereSql} ORDER BY cm.createdAt DESC, cm.id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  const stats = db.prepare(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(status = 'visible'), 0) AS visible,
      COALESCE(SUM(status = 'hidden'), 0) AS hidden,
      COALESCE(SUM(status = 'deleted'), 0) AS deleted,
      (SELECT COUNT(DISTINCT commentId) FROM community_reports WHERE status = 'pending' AND commentId IS NOT NULL) AS reported
    FROM community_comments
  `).get();
  return res.json({
    comments: rows.map(formatAdminComment),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    stats
  });
});

// status: hidden | deleted | visible (khôi phục); reason tùy chọn, gửi kèm thông báo.
communityAdminRouter.patch('/comments/:id/status', (req, res) => {
  const body = req.body || {};
  const status = String(body.status || '').trim().toLowerCase();
  if (!COMMENT_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Trạng thái phải là hidden, deleted hoặc visible.' });
  }
  const reason = sanitizeText(body.reason, REASON_MAX);
  const commentId = toPositiveInt(req.params.id);
  const comment = commentId ? db.prepare(`
    SELECT cm.*, p.title AS postTitle FROM community_comments cm
    JOIN community_posts p ON p.id = cm.postId WHERE cm.id = ?
  `).get(commentId) : null;
  if (!comment) return res.status(404).json({ error: 'Không tìm thấy bình luận.' });
  if (comment.status === status) return res.status(409).json({ error: 'Bình luận đã ở trạng thái này.' });

  if (!setCommentStatusByAdmin(comment, status, reason, comment.postTitle)) {
    return res.status(409).json({ error: 'Bình luận vừa được xử lý, vui lòng tải lại.' });
  }
  const row = db.prepare(`${ADMIN_COMMENT_SELECT} WHERE cm.id = ?`).get(comment.id);
  const messages = { hidden: 'Đã ẩn bình luận.', deleted: 'Đã xóa bình luận.', visible: 'Đã khôi phục bình luận.' };
  return res.json({ comment: formatAdminComment(row), message: messages[status] });
});

/* ==== QUẢN TRỊ BÁO CÁO ==== */

const REPORT_SELECT = `
  SELECT r.*,
    ru.name AS reporterName, ru.email AS reporterEmail, ru.avatar AS reporterAvatar,
    p.title AS postTitle, p.content AS postContent, p.status AS postStatus,
    p.userId AS postAuthorId, pu.name AS postAuthorName,
    c.content AS commentContent, c.status AS commentStatus, c.parentId AS commentParentId,
    c.userId AS commentAuthorId, cu.name AS commentAuthorName,
    hu.name AS handledByName
  FROM community_reports r
  JOIN users ru ON ru.id = r.reporterId
  LEFT JOIN community_posts p ON p.id = r.postId
  LEFT JOIN users pu ON pu.id = p.userId
  LEFT JOIN community_comments c ON c.id = r.commentId
  LEFT JOIN users cu ON cu.id = c.userId
  LEFT JOIN users hu ON hu.id = r.handledBy
`;

function formatReports(rows) {
  const images = loadImagesByPost([...new Set(rows.filter((r) => r.postId).map((r) => r.postId))]);
  return rows.map((row) => ({
    id: row.id,
    targetType: row.commentId ? 'comment' : 'post',
    reason: row.reason,
    reasonLabel: REPORT_REASON_LABEL.get(row.reason) || row.reason,
    description: row.description,
    status: row.status,
    adminNote: row.adminNote || null,
    reporter: { id: row.reporterId, name: row.reporterName, email: row.reporterEmail, avatar: row.reporterAvatar || '' },
    post: row.postId ? {
      id: row.postId,
      title: row.postTitle,
      content: row.postContent,
      status: row.postStatus,
      author: { id: row.postAuthorId, name: row.postAuthorName },
      images: images.get(row.postId) || []
    } : null,
    comment: row.commentId ? {
      id: row.commentId,
      content: row.commentContent,
      status: row.commentStatus,
      parentId: row.commentParentId ?? null,
      author: { id: row.commentAuthorId, name: row.commentAuthorName }
    } : null,
    handledBy: row.handledBy ? { id: row.handledBy, name: row.handledByName } : null,
    handledAt: row.handledAt || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }));
}

// Lọc: status=all|pending|resolved|dismissed, type=post|comment, reason (mã hoặc nhãn); phân trang.
communityAdminRouter.get('/reports', (req, res) => {
  const where = [];
  const params = [];
  const status = String(req.query.status || 'all').trim().toLowerCase();
  if (status !== 'all') {
    if (!REPORT_STATUSES.includes(status)) return res.status(400).json({ error: 'Trạng thái lọc không hợp lệ.' });
    where.push('r.status = ?');
    params.push(status);
  }
  const type = String(req.query.type || '').trim().toLowerCase();
  if (type === 'post') where.push('r.commentId IS NULL');
  else if (type === 'comment') where.push('r.commentId IS NOT NULL');
  else if (type) return res.status(400).json({ error: 'type phải là post hoặc comment.' });
  if (isPresent(req.query.reason)) {
    const reason = resolveReportReason(req.query.reason);
    if (!reason) return res.status(400).json({ error: 'Lý do lọc không hợp lệ.' });
    where.push('r.reason = ?');
    params.push(reason);
  }

  const { page, limit, offset } = readPagination(req.query, COMMENT_PAGE_DEFAULT);
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM community_reports r ${whereSql}`).get(...params).n;
  const rows = db.prepare(`${REPORT_SELECT} ${whereSql} ORDER BY r.createdAt DESC, r.id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  const stats = db.prepare(`
    SELECT
      COUNT(*) AS total,
      COALESCE(SUM(status = 'pending'), 0) AS pending,
      COALESCE(SUM(status = 'resolved'), 0) AS resolved,
      COALESCE(SUM(status = 'dismissed'), 0) AS dismissed
    FROM community_reports
  `).get();
  return res.json({
    reports: formatReports(rows),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    stats,
    reasons: REPORT_REASONS
  });
});

// body: admin_note (bắt buộc), status resolved (mặc định) | dismissed,
// action none (mặc định) | hide | delete — áp lên đối tượng bị báo cáo khi resolved.
// Bài viết chỉ ẩn (hide) để giữ lịch sử báo cáo; xóa vĩnh viễn dùng DELETE /api/community/posts/:id.
communityAdminRouter.patch('/reports/:id', (req, res) => {
  const body = req.body || {};
  const status = String(body.status || 'resolved').trim().toLowerCase();
  if (!['resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'Trạng thái xử lý phải là resolved hoặc dismissed.' });
  }
  const adminNote = sanitizeText(body.admin_note ?? body.adminNote ?? body.note);
  if (adminNote.length < ADMIN_NOTE_MIN || adminNote.length > ADMIN_NOTE_MAX) {
    return res.status(400).json({ error: `Vui lòng nhập ghi chú kết quả xử lý (${ADMIN_NOTE_MIN}–${ADMIN_NOTE_MAX} ký tự).` });
  }
  const action = String(body.action || 'none').trim().toLowerCase();
  if (!['none', 'hide', 'delete'].includes(action)) {
    return res.status(400).json({ error: 'action phải là none, hide hoặc delete.' });
  }
  if (status === 'dismissed' && action !== 'none') {
    return res.status(400).json({ error: 'Báo cáo bị bác bỏ thì không áp dụng ẩn/xóa nội dung.' });
  }

  const reportId = toPositiveInt(req.params.id);
  const report = reportId ? db.prepare(`${REPORT_SELECT} WHERE r.id = ?`).get(reportId) : null;
  if (!report) return res.status(404).json({ error: 'Không tìm thấy báo cáo.' });
  if (report.status !== 'pending') return res.status(409).json({ error: 'Báo cáo đã được xử lý trước đó.' });
  const isComment = Boolean(report.commentId);
  if (!isComment && action === 'delete') {
    return res.status(400).json({
      error: 'Bài viết vi phạm được xử lý bằng cách ẩn (action = "hide"); muốn xóa vĩnh viễn hãy dùng chức năng xóa bài viết.'
    });
  }

  const reasonLabel = REPORT_REASON_LABEL.get(report.reason) || report.reason;
  const targetStatus = action === 'delete' ? 'deleted' : 'hidden';
  let actionApplied = false;
  let siblings = [];
  let commentForNotice = null;
  try {
    db.exec('BEGIN IMMEDIATE');
    const info = db.prepare(`
      UPDATE community_reports
      SET status = ?, adminNote = ?, handledBy = ?, handledAt = datetime('now'), updatedAt = datetime('now')
      WHERE id = ? AND status = 'pending'
    `).run(status, adminNote, req.user.id, report.id);
    if (!info.changes) {
      db.exec('ROLLBACK');
      return res.status(409).json({ error: 'Báo cáo vừa được xử lý, vui lòng tải lại.' });
    }

    if (action !== 'none') {
      if (isComment) {
        const current = db.prepare('SELECT * FROM community_comments WHERE id = ?').get(report.commentId);
        // Chỉ "nặng thêm": visible → hidden/deleted, hidden → deleted.
        if (current && (current.status === 'visible' || (current.status === 'hidden' && targetStatus === 'deleted'))) {
          actionApplied = db.prepare(`
            UPDATE community_comments SET status = ?, updatedAt = datetime('now') WHERE id = ? AND status = ?
          `).run(targetStatus, current.id, current.status).changes > 0;
          commentForNotice = current;
        }
      } else if (!['hidden', 'draft'].includes(report.postStatus)) {
        actionApplied = db.prepare(`
          UPDATE community_posts SET status = 'hidden', rejectionReason = ?, updatedAt = datetime('now')
          WHERE id = ? AND status = ?
        `).run(reasonLabel, report.postId, report.postStatus).changes > 0;
      }

      // Đã gỡ nội dung thì các báo cáo đang chờ khác về cùng đối tượng cũng coi như đã xử lý.
      const siblingWhere = isComment ? 'commentId = ?' : 'postId = ? AND commentId IS NULL';
      siblings = db.prepare(`
        SELECT id, reporterId FROM community_reports WHERE status = 'pending' AND id <> ? AND ${siblingWhere}
      `).all(report.id, isComment ? report.commentId : report.postId);
      const markSibling = db.prepare(`
        UPDATE community_reports
        SET status = 'resolved', adminNote = ?, handledBy = ?, handledAt = datetime('now'), updatedAt = datetime('now')
        WHERE id = ? AND status = 'pending'
      `);
      for (const s of siblings) markSibling.run(adminNote, req.user.id, s.id);
    }
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }

  // Thông báo người báo cáo (kể cả báo cáo trùng đối tượng vừa được xử lý theo).
  const targetText = isComment
    ? `bình luận "${snippet(report.commentContent, 60)}"`
    : `bài viết "${snippet(report.postTitle, 60)}"`;
  const reporterIds = new Set([report.reporterId, ...siblings.map((s) => s.reporterId)]);
  for (const reporterId of reporterIds) {
    if (status === 'resolved') {
      notifyUser(reporterId, 'Báo cáo của bạn đã được xử lý',
        `Báo cáo về ${targetText} (lý do: ${reasonLabel}) đã được xử lý. Kết quả: ${adminNote}`, report.postId);
    } else {
      notifyUser(reporterId, 'Báo cáo của bạn đã được xem xét',
        `Quản trị viên đã xem xét báo cáo về ${targetText} và chưa phát hiện vi phạm. Ghi chú: ${adminNote}`, report.postId);
    }
  }
  // Thông báo người đăng nội dung bị gỡ.
  if (actionApplied) {
    if (isComment) {
      const [title, verb] = COMMENT_STATUS_NOTICE[targetStatus];
      notifyUser(commentForNotice.userId, title,
        `Bình luận "${snippet(commentForNotice.content)}" của bạn trong bài viết "${snippet(report.postTitle, 60)}" ${verb}. Lý do: ${reasonLabel}.`,
        report.postId);
    } else {
      notifyUser(report.postAuthorId, 'Bài viết đã bị ẩn',
        `Bài viết "${report.postTitle}" đã bị ẩn do vi phạm quy định Cộng đồng LOOP. Lý do: ${reasonLabel}.`, report.postId);
    }
  }

  const updated = formatReports([db.prepare(`${REPORT_SELECT} WHERE r.id = ?`).get(report.id)])[0];
  return res.json({
    report: updated,
    actionApplied,
    alsoResolved: siblings.length,
    message: status === 'resolved' ? 'Đã xử lý báo cáo.' : 'Đã bác bỏ báo cáo.'
  });
});
