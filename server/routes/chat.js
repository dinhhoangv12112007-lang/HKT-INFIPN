// Chat 2 chiều Khách hàng ↔ Chủ quán (dữ liệu trong bộ nhớ server, mất khi khởi động lại).
// Phục vụ 2 nhóm API dùng chung một kho hội thoại:
// - `/api/chat/store-threads*`: API gọn theo cửa hàng (danh sách, lịch sử theo storeId, gửi tin có senderRole).
// - `/api/chat/conversations*`, `unread-count`, `heartbeat`, `stream`: hợp đồng mà khung "Tin nhắn" (#chatShell) ở frontend đã dùng sẵn.
// Mỗi hội thoại = 1 cặp (khách hàng, cửa hàng). Phía "quán" là chủ cửa hàng (`stores.ownerUserId`).
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

export const chatRouter = Router();

const MAX_TEXT = 2000;
const MAX_MESSAGES_PER_THREAD = 500;
const ONLINE_WINDOW_MS = 70 * 1000;
const MESSAGE_TYPES = new Set(['text', 'location', 'pickup_info', 'schedule_confirm']);

const threads = new Map(); // id -> thread
const threadIdByKey = new Map(); // `${customerUserId}:${storeId}` -> id
const lastSeen = new Map(); // userId -> ms
const streams = new Map(); // userId -> Set<res>
let nextThreadId = 1;
let nextMessageId = 1;

const nowIso = () => new Date().toISOString();

function getStore(storeId) {
  const id = Number(storeId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const row = db.prepare(`
    SELECT s.id, s.ownerUserId, s.name, s.address, s.district, s.phone, s.lat, s.lng, s.verified, s.hasChatChannel,
      u.name AS ownerName, u.avatar AS ownerAvatar
    FROM stores s
    LEFT JOIN users u ON u.id = s.ownerUserId
    WHERE s.id = ?
  `).get(id);
  if (!row) return null;
  return { ...row, hasChatChannel: Boolean(row.hasChatChannel && row.ownerUserId) };
}

function getBox(boxId) {
  const id = Number(boxId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return db.prepare(`
    SELECT id, storeId, title, imageUrl, rescuePrice, quantityLeft, quantityTotal, pickupStart, pickupEnd,
      status, storageCondition, expiryNote
    FROM food_boxes WHERE id = ?
  `).get(id) || null;
}

function getUser(userId) {
  return db.prepare('SELECT id, name, avatar, role FROM users WHERE id = ?').get(Number(userId)) || null;
}

function isOnline(userId) {
  if (!userId) return false;
  if ((streams.get(Number(userId))?.size || 0) > 0) return true;
  return Date.now() - (lastSeen.get(Number(userId)) || 0) < ONLINE_WINDOW_MS;
}

function presenceLabel(userId, asStore) {
  if (isOnline(userId)) return 'Đang trực tuyến';
  const seen = lastSeen.get(Number(userId));
  if (seen) {
    const min = Math.max(1, Math.round((Date.now() - seen) / 60000));
    if (min < 60) return `Hoạt động ${min} phút trước`;
  }
  return asStore ? 'Thường phản hồi trong ~5 phút' : 'Ngoại tuyến';
}

// Bên của người xem trong hội thoại: 'store' (chủ quán) | 'customer' | null (không có quyền).
function viewerSide(user, thread, store) {
  if (!user || !thread) return null;
  if (store && Number(store.ownerUserId) === Number(user.id)) return 'store';
  if (Number(thread.customerUserId) === Number(user.id)) return 'customer';
  return null;
}

function unreadForSide(thread, side) {
  const from = side === 'store' ? 'customer' : 'store';
  return thread.messages.reduce((n, m) => n + (m.senderRole === from && !m.isRead ? 1 : 0), 0);
}

function threadsForUser(user) {
  const ownedStoreIds = new Set(
    db.prepare('SELECT id FROM stores WHERE ownerUserId = ?').all(user.id).map((r) => Number(r.id))
  );
  const list = [];
  for (const t of threads.values()) {
    if (ownedStoreIds.has(Number(t.storeId))) list.push({ thread: t, side: 'store' });
    else if (Number(t.customerUserId) === Number(user.id)) list.push({ thread: t, side: 'customer' });
  }
  return list;
}

function unreadSummary(user) {
  let storeUnread = 0;
  let customerUnread = 0;
  for (const { thread, side } of threadsForUser(user)) {
    const n = unreadForSide(thread, side);
    if (side === 'store') storeUnread += n;
    else customerUnread += n;
  }
  return { unreadTotal: storeUnread + customerUnread, storeUnread, customerUnread };
}

function productInfo(box) {
  if (!box) return null;
  const soldOut = box.status === 'sold_out' || Number(box.quantityLeft) <= 0;
  const statusLabel = box.status === 'removed'
    ? 'Ngừng bán'
    : box.status === 'paused'
      ? 'Tạm ẩn'
      : soldOut ? 'Hết hàng' : 'Đang mở';
  return {
    id: box.id,
    title: box.title,
    imageUrl: box.imageUrl,
    rescuePrice: box.rescuePrice,
    quantityLeft: box.quantityLeft,
    quantityTotal: box.quantityTotal,
    pickupStart: box.pickupStart,
    pickupEnd: box.pickupEnd,
    status: box.status,
    statusLabel,
    isUnavailable: statusLabel !== 'Đang mở',
    storageCondition: box.storageCondition,
    expiryNote: box.expiryNote
  };
}

function formatMessage(m) {
  return { ...m, text: m.content };
}

function formatThread(thread, viewer) {
  const store = getStore(thread.storeId);
  const side = viewerSide(viewer, thread, store) || 'customer';
  const customer = getUser(thread.customerUserId);
  const box = thread.boxId ? getBox(thread.boxId) : null;
  const last = thread.messages[thread.messages.length - 1] || null;
  const peer = side === 'store'
    ? {
        id: customer?.id || null,
        name: customer?.name || 'Khách hàng LOOP',
        avatar: customer?.avatar || '',
        phone: '',
        kind: 'customer',
        isVerified: false,
        isOnline: isOnline(customer?.id),
        presenceLabel: presenceLabel(customer?.id, false),
        accountStatus: customer ? 'active' : 'missing',
        isUnavailable: !customer
      }
    : {
        id: store?.ownerUserId || null,
        name: store?.name || 'Cửa hàng LOOP',
        avatar: '',
        phone: store?.phone || '',
        kind: 'store',
        isVerified: Boolean(store?.verified),
        isOnline: isOnline(store?.ownerUserId),
        presenceLabel: presenceLabel(store?.ownerUserId, true),
        accountStatus: store ? 'active' : 'missing',
        isUnavailable: !store || !store.hasChatChannel
      };
  return {
    id: thread.id,
    storeId: thread.storeId,
    customerUserId: thread.customerUserId,
    viewerSide: side,
    viewerRoleInChat: side === 'store' ? 'giver' : 'receiver',
    peer,
    store: store
      ? {
          id: store.id,
          name: store.name,
          address: store.address,
          district: store.district,
          phone: store.phone || '',
          lat: store.lat,
          lng: store.lng,
          verified: Boolean(store.verified),
          hasChatChannel: store.hasChatChannel
        }
      : {},
    product: productInfo(box) || {},
    contextBoxId: thread.boxId || null,
    contextBoxTitle: thread.boxTitle || '',
    unreadCount: unreadForSide(thread, side),
    lastMessageText: last ? (last.content || 'Đã gửi thông tin') : '',
    lastSenderUserId: last?.senderUserId || null,
    lastMessageAt: last?.createdAt || thread.createdAt,
    createdAt: thread.createdAt
  };
}

function sendEvent(res, event, data) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {}
}

function broadcast(userId, event, data) {
  const set = streams.get(Number(userId));
  if (!set) return;
  for (const res of set) sendEvent(res, event, data);
}

function pushMessage(thread, { senderUserId, senderRole, messageType = 'text', content, metadata = {}, boxTitle = '' }) {
  const msg = {
    id: nextMessageId++,
    conversationId: thread.id,
    storeId: thread.storeId,
    senderUserId: Number(senderUserId) || null,
    senderRole,
    messageType,
    content,
    metadata,
    boxTitle: boxTitle || thread.boxTitle || '',
    imageUrl: '',
    isRead: false,
    status: 'sent',
    readAt: null,
    createdAt: nowIso()
  };
  thread.messages.push(msg);
  if (thread.messages.length > MAX_MESSAGES_PER_THREAD) thread.messages.splice(0, thread.messages.length - MAX_MESSAGES_PER_THREAD);
  thread.updatedAt = msg.createdAt;
  return msg;
}

function notifyNewMessage(thread, msg) {
  const store = getStore(thread.storeId);
  const ownerId = store?.ownerUserId;
  const customerId = thread.customerUserId;
  const senderId = msg.senderRole === 'store' ? ownerId : customerId;
  const recipientId = msg.senderRole === 'store' ? customerId : ownerId;
  const payload = {
    conversationId: thread.id,
    message: formatMessage(msg),
    senderUnread: senderId ? unreadSummary({ id: senderId }).unreadTotal : 0,
    recipientUnread: recipientId ? unreadSummary({ id: recipientId }).unreadTotal : 0
  };
  if (senderId) broadcast(senderId, 'new_message', payload);
  if (recipientId && recipientId !== senderId) broadcast(recipientId, 'new_message', payload);
}

function markRead(thread, side) {
  const from = side === 'store' ? 'customer' : 'store';
  const readAt = nowIso();
  const ids = [];
  for (const m of thread.messages) {
    if (m.senderRole === from && !m.isRead) {
      m.isRead = true;
      m.status = 'read';
      m.readAt = readAt;
      ids.push(m.id);
    }
  }
  if (ids.length) {
    const store = getStore(thread.storeId);
    const otherId = side === 'store' ? thread.customerUserId : store?.ownerUserId;
    if (otherId) broadcast(otherId, 'messages_read', { conversationId: thread.id, messageIds: ids, readAt });
  }
  return ids;
}

function welcomeText(store, customer) {
  const who = customer?.name ? ` ${customer.name}` : '';
  return `Xin chào${who}! 👋 ${store.name} đã nhận được kết nối từ LOOP. Bạn cần hỏi gì về túi thực phẩm hôm nay cứ nhắn nhé, quán sẽ phản hồi sớm nhất ạ!`;
}

// Lấy hoặc tạo hội thoại (khách, quán). Lần đầu tạo: quán tự gửi 1 tin chào mừng.
function ensureThread(customer, store, box = null) {
  const key = `${customer.id}:${store.id}`;
  let thread = threads.get(threadIdByKey.get(key));
  if (!thread) {
    const createdAt = nowIso();
    thread = {
      id: nextThreadId++,
      customerUserId: Number(customer.id),
      storeId: Number(store.id),
      boxId: null,
      boxTitle: '',
      messages: [],
      createdAt,
      updatedAt: createdAt
    };
    threads.set(thread.id, thread);
    threadIdByKey.set(key, thread.id);
    if (box) {
      thread.boxId = box.id;
      thread.boxTitle = box.title;
    }
    pushMessage(thread, {
      senderUserId: store.ownerUserId,
      senderRole: 'store',
      content: welcomeText(store, customer),
      metadata: { auto: true }
    });
  } else if (box) {
    // Khách hỏi từ một túi khác của cùng quán: cập nhật ngữ cảnh "Đang hỏi về".
    thread.boxId = box.id;
    thread.boxTitle = box.title;
  }
  return thread;
}

function cleanText(value) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim();
}

function cleanMetadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  try {
    const json = JSON.stringify(value);
    return json.length <= 2000 ? JSON.parse(json) : {};
  } catch {
    return {};
  }
}

// Kiểm tra quán có thể nhận chat từ người dùng hiện tại; trả lỗi { status, body } nếu không.
function storeChatGuard(store, user) {
  if (!store || (!store.verified && user.role !== 'admin' && Number(user.id) !== Number(store.ownerUserId))) {
    return { status: 404, body: { error: 'Không tìm thấy cửa hàng.' } };
  }
  if (Number(store.ownerUserId) === Number(user.id)) {
    return { status: 400, body: { error: 'Đây là cửa hàng của bạn, không thể tự nhắn tin với chính mình. Hãy mở "Tin nhắn khách" để trả lời khách.' } };
  }
  if (!store.hasChatChannel) {
    return {
      status: 409,
      body: {
        error: 'Cửa hàng này hiện chưa kích hoạt kênh chat trực tuyến trên LOOP.',
        code: 'NO_CHAT_CHANNEL',
        storeId: store.id,
        storeName: store.name,
        phone: store.phone || ''
      }
    };
  }
  return null;
}

function validateOutgoing(body) {
  const messageType = MESSAGE_TYPES.has(body?.messageType) ? body.messageType : 'text';
  const content = cleanText(body?.content ?? body?.text);
  const metadata = cleanMetadata(body?.metadata);
  if (!content && messageType === 'text') {
    return { error: body && Object.keys(body).length === 0
      ? 'Kênh chat LOOP hiện chỉ hỗ trợ tin nhắn chữ và thẻ thông tin, chưa hỗ trợ gửi ảnh.'
      : 'Vui lòng nhập nội dung tin nhắn.' };
  }
  if (content.length > MAX_TEXT) return { error: `Tin nhắn tối đa ${MAX_TEXT} ký tự.` };
  const boxTitle = cleanText(body?.boxTitle).slice(0, 160);
  return { messageType, content, metadata, boxTitle };
}

/* ---------- SSE (xác thực bằng ?token= vì EventSource không gửi header) ---------- */
chatRouter.get('/stream', (req, res) => {
  let user = null;
  try {
    const payload = jwt.verify(String(req.query.token || ''), config.jwtSecret);
    user = getUser(payload.sub);
  } catch {
    user = null;
  }
  if (!user) return res.status(401).json({ error: 'Vui lòng đăng nhập để nhận tin nhắn.' });

  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders?.();
  res.write('retry: 5000\n\n');

  const uid = Number(user.id);
  if (!streams.has(uid)) streams.set(uid, new Set());
  streams.get(uid).add(res);
  lastSeen.set(uid, Date.now());
  sendEvent(res, 'connected', { ...unreadSummary(user) });

  const ping = setInterval(() => {
    lastSeen.set(uid, Date.now());
    try { res.write(': ping\n\n'); } catch {}
  }, 25000);
  ping.unref?.();

  req.on('close', () => {
    clearInterval(ping);
    const set = streams.get(uid);
    if (set) {
      set.delete(res);
      if (set.size === 0) streams.delete(uid);
    }
    lastSeen.set(uid, Date.now());
  });
  return undefined;
});

chatRouter.use(requireAuth, (req, _res, next) => {
  lastSeen.set(Number(req.user.id), Date.now());
  next();
});

/* ---------- Số tin chưa đọc + hiện diện ---------- */
chatRouter.get('/unread-count', (req, res) => res.json(unreadSummary(req.user)));
chatRouter.post('/heartbeat', (req, res) => res.json({ ok: true, ...unreadSummary(req.user) }));

/* ---------- API theo cửa hàng ---------- */
// Danh sách hội thoại khách – quán của người dùng hiện tại (khách: các quán đã nhắn; chủ quán: các khách đang nhắn).
chatRouter.get('/store-threads', (req, res) => {
  const list = threadsForUser(req.user)
    .map(({ thread }) => formatThread(thread, req.user))
    .sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)));
  return res.json({ threads: list, ...unreadSummary(req.user) });
});

// Lịch sử với cửa hàng storeId. Khách: tự tạo hội thoại (kèm tin chào) nếu là lần đầu, `?boxId=` đặt ngữ cảnh túi.
// Chủ quán: cần `?customerId=` để chọn khách.
chatRouter.get('/store-threads/:storeId', (req, res) => {
  const store = getStore(req.params.storeId);
  if (store && Number(store.ownerUserId) === Number(req.user.id)) {
    const thread = threads.get(threadIdByKey.get(`${Number(req.query.customerId)}:${store.id}`));
    if (!thread) return res.status(404).json({ error: 'Chưa có cuộc trò chuyện với khách này.' });
    if (req.query.markRead !== '0') markRead(thread, 'store');
    return res.json({
      thread: formatThread(thread, req.user),
      messages: thread.messages.map(formatMessage),
      ...unreadSummary(req.user)
    });
  }
  const blocked = storeChatGuard(store, req.user);
  if (blocked) return res.status(blocked.status).json(blocked.body);
  const box = getBox(req.query.boxId);
  const thread = ensureThread(req.user, store, box && Number(box.storeId) === Number(store.id) ? box : null);
  if (req.query.markRead !== '0') markRead(thread, 'customer');
  return res.json({
    thread: formatThread(thread, req.user),
    messages: thread.messages.map(formatMessage),
    ...unreadSummary(req.user)
  });
});

// Gửi tin: senderRole 'customer' (khách) hoặc 'store' (chủ quán, cần customerId).
chatRouter.post('/store-threads/:storeId/messages', (req, res) => {
  const store = getStore(req.params.storeId);
  const senderRole = req.body?.senderRole === 'store' ? 'store' : 'customer';
  const out = validateOutgoing(req.body);
  if (out.error) return res.status(400).json({ error: out.error });

  let thread;
  if (senderRole === 'store') {
    if (!store || Number(store.ownerUserId) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Chỉ chủ cửa hàng mới được trả lời với vai trò quán.' });
    }
    thread = threads.get(threadIdByKey.get(`${Number(req.body?.customerId)}:${store.id}`));
    if (!thread) return res.status(404).json({ error: 'Chưa có cuộc trò chuyện với khách này.' });
    markRead(thread, 'store');
  } else {
    const blocked = storeChatGuard(store, req.user);
    if (blocked) return res.status(blocked.status).json(blocked.body);
    const box = getBox(req.body?.boxId);
    thread = ensureThread(req.user, store, box && Number(box.storeId) === Number(store.id) ? box : null);
    markRead(thread, 'customer');
  }

  const msg = pushMessage(thread, { senderUserId: req.user.id, senderRole, ...out });
  notifyNewMessage(thread, msg);
  return res.status(201).json({ message: formatMessage(msg), thread: formatThread(thread, req.user) });
});

/* ---------- Hợp đồng của khung "Tin nhắn" (#chatShell) ---------- */
chatRouter.get('/conversations', (req, res) => {
  const q = cleanText(req.query.q).toLowerCase();
  let list = threadsForUser(req.user).map(({ thread }) => formatThread(thread, req.user));
  if (q) {
    list = list.filter((c) => `${c.peer.name} ${c.store.name || ''} ${c.contextBoxTitle} ${c.product.title || ''} ${c.lastMessageText}`
      .toLowerCase().includes(q));
  }
  list.sort((a, b) => String(b.lastMessageAt).localeCompare(String(a.lastMessageAt)));
  return res.json({ conversations: list, ...unreadSummary(req.user) });
});

chatRouter.post('/conversations/start', (req, res) => {
  const box = getBox(req.body?.boxId);
  if (req.body?.boxId && (!box || box.status === 'removed') && !req.body?.storeId) {
    return res.status(404).json({ error: 'Không tìm thấy sản phẩm để liên hệ.' });
  }
  const store = getStore(box?.storeId || req.body?.storeId);
  const blocked = storeChatGuard(store, req.user);
  if (blocked) return res.status(blocked.status).json(blocked.body);
  const thread = ensureThread(req.user, store, box && Number(box.storeId) === Number(store.id) ? box : null);
  return res.status(201).json({ conversation: formatThread(thread, req.user), ...unreadSummary(req.user) });
});

function loadThreadForUser(req, res) {
  const thread = threads.get(Number(req.params.id));
  const store = thread ? getStore(thread.storeId) : null;
  const side = viewerSide(req.user, thread, store);
  if (!thread || !side) {
    res.status(404).json({ error: 'Không tìm thấy cuộc trò chuyện.' });
    return null;
  }
  return { thread, side, store };
}

chatRouter.get('/conversations/:id/messages', (req, res) => {
  const found = loadThreadForUser(req, res);
  if (!found) return undefined;
  const { thread, side } = found;
  if (req.query.markRead === '1') markRead(thread, side);
  const afterId = Number(req.query.afterId || 0);
  const messages = thread.messages.filter((m) => !afterId || m.id > afterId).map(formatMessage);
  return res.json({ conversation: formatThread(thread, req.user), messages, ...unreadSummary(req.user) });
});

chatRouter.post('/conversations/:id/messages', (req, res) => {
  const found = loadThreadForUser(req, res);
  if (!found) return undefined;
  const { thread, side, store } = found;
  if (side === 'customer' && !store?.hasChatChannel) {
    return res.status(409).json({ error: 'Cửa hàng này hiện chưa kích hoạt kênh chat trực tuyến trên LOOP.', code: 'NO_CHAT_CHANNEL', phone: store?.phone || '' });
  }
  const out = validateOutgoing(req.body);
  if (out.error) return res.status(400).json({ error: out.error });
  markRead(thread, side);
  const msg = pushMessage(thread, { senderUserId: req.user.id, senderRole: side, ...out });
  notifyNewMessage(thread, msg);
  return res.status(201).json({ message: formatMessage(msg), conversation: formatThread(thread, req.user), ...unreadSummary(req.user) });
});

chatRouter.post('/conversations/:id/read', (req, res) => {
  const found = loadThreadForUser(req, res);
  if (!found) return undefined;
  const ids = markRead(found.thread, found.side);
  return res.json({ ok: true, messageIds: ids, ...unreadSummary(req.user) });
});
