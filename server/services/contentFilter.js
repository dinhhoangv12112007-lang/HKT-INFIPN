// Bộ lọc nội dung cơ bản cho Cộng đồng: từ ngữ thô tục, cụm từ quảng cáo/cờ bạc, link rác.
// Khớp theo nguyên từ (không bỏ dấu) để tránh bắt nhầm chữ tiếng Việt bình thường.

const PROFANITY = [
  'địt', 'đụ', 'đéo', 'lồn', 'buồi', 'cặc', 'đĩ', 'đm', 'đmm', 'dmm', 'đcm', 'dcm', 'đkm', 'vcl', 'vkl', 'vcc',
  'clgt', 'óc chó', 'mẹ mày', 'thằng chó', 'đồ ngu', 'ngu như bò', 'súc vật', 'fuck', 'shit', 'bitch'
];

const SPAM_PHRASES = [
  'casino', 'cá cược', 'cá độ', 'nhà cái', 'lô đề', 'soi cầu', 'tài xỉu', 'nổ hũ', 'bắn cá đổi thưởng',
  'game bài đổi thưởng', 'vay tiền nhanh', 'vay nóng', 'vay online', 'kiếm tiền online', 'việc nhẹ lương cao',
  'thu nhập khủng', 'đầu tư sinh lời', 'nhận quà miễn phí', 'click vào link', 'bấm vào link', 'khiêu dâm'
];

// Link rút gọn / kênh dụ dỗ hay dùng để spam, và đuôi miền rác phổ biến.
const BLOCKED_HOSTS = [
  'bit.ly', 'tinyurl.com', 't.me', 'cutt.ly', 'shorturl.at', 'rb.gy', 'is.gd', 'goo.gl', 's.id', 'tiny.cc', 'ow.ly'
];
const BLOCKED_TLDS = ['bet', 'casino', 'xyz', 'top', 'click', 'vip'];
const MAX_LINKS = 2;

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"']+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|vn|info|xyz|top|club|site|online|shop|bet|vip|link|ly|me|io|co|cc|click|casino)\b(?:\/[^\s<>"']*)?/gi;

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wordPattern(terms) {
  const body = terms.map(escapeRegex).join('|');
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${body})(?![\\p{L}\\p{N}])`, 'u');
}

const PROFANITY_RE = wordPattern(PROFANITY);
const SPAM_RE = wordPattern(SPAM_PHRASES);

function hostOf(link) {
  const withProto = /^https?:\/\//i.test(link) ? link : `http://${link}`;
  try {
    return new URL(withProto).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function extractLinks(text) {
  return [...new Set(String(text).match(URL_RE) || [])];
}

// Trả về thông báo lỗi tiếng Việt nếu vi phạm, ngược lại null.
export function checkContentPolicy(text) {
  const normalized = String(text || '').normalize('NFC').toLowerCase();
  if (PROFANITY_RE.test(normalized)) {
    return 'Nội dung chứa từ ngữ không phù hợp với tiêu chuẩn Cộng đồng LOOP.';
  }
  if (SPAM_RE.test(normalized)) {
    return 'Nội dung có dấu hiệu quảng cáo/spam, vui lòng điều chỉnh lại.';
  }
  const links = extractLinks(normalized);
  if (links.length > MAX_LINKS) {
    return `Nội dung chỉ được chứa tối đa ${MAX_LINKS} đường dẫn.`;
  }
  for (const link of links) {
    const host = hostOf(link);
    const tld = host.split('.').pop();
    if (BLOCKED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) || BLOCKED_TLDS.includes(tld)) {
      return 'Nội dung chứa đường dẫn không được phép (link rút gọn hoặc trang quảng cáo).';
    }
  }
  if (/(.)\1{14,}/u.test(normalized)) {
    return 'Nội dung lặp ký tự bất thường, vui lòng viết lại.';
  }
  return null;
}
