import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

// Bảng MIME ảnh được phép → đuôi file lưu trên đĩa (không nhận SVG/GIF để tránh XSS).
export const SAFE_IMAGE_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

// Đọc 12 byte đầu để xác định loại ảnh thật, không tin MIME do client gửi.
export function detectImageTypeByMagicBytes(filePath) {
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

// true khi mọi file multer đã lưu có magic bytes khớp đúng MIME khai báo.
export function allUploadedImagesValid(files) {
  return (files || []).every((file) => {
    try {
      return detectImageTypeByMagicBytes(file.path) === file.mimetype;
    } catch {
      return false;
    }
  });
}

// Xóa các file multer vừa lưu (dọn rác khi lỗi validate/DB).
export function removeUploadedFiles(files) {
  for (const file of files || []) {
    try {
      if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
    } catch {}
  }
}

// Xóa file theo URL công khai `/uploads/<tên>`; chỉ xóa trong thư mục uploads (chặn path traversal).
export function removeUploadByUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return;
  const filename = path.basename(url);
  if (!filename || filename === '.' || filename === '..') return;
  const filePath = path.join(config.uploadsDir, filename);
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
}
