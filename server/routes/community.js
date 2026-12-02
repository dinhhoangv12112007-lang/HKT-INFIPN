import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { db } from '../db.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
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

function readPagination(query) {
  const page = Math.max(1, toPositiveInt(query.page) || 1);
  const limit = Math.min(PAGE_LIMIT_MAX, toPositiveInt(query.limit) || PAGE_LIMIT_DEFAULT);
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

// 2 tham số đầu là viewerId (isLiked, isSaved); viewer khách truyền 0.
const POST_SELECT = `
  SELECT
    p.id, p.userId, p.title, p.content, p.categoryId, p.status, p.rejectionReason,
    p.approvedBy, p.approvedAt, p.createdAt, p.updatedAt,
    c.name AS categoryName,
    u.name AS authorName, u.avatar AS authorAvatar, u.role AS authorRole,
    (SELECT COUNT(*) FROM community_likes l WHERE l.postId = p.id) AS likeCount,
    (SELECT COUNT(*) FROM community_comments cm WHERE cm.postId = p.id AND cm.status = 'visible') AS commentCount,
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
      role: row.authorRole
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

function notifyAuthor(post, title, body) {
  db.prepare(`
    INSERT INTO notifications (userId, type, title, body, postId)
    VALUES (?, 'community', ?, ?, ?)
  `).run(post.userId, title, body, post.id);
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
