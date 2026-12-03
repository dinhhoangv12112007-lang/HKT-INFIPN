// Phiên 8A – Nền tảng dữ liệu Kinh tế Tuần hoàn 2 Tầng.
// Tầng 1: Surprise Box cho người mua (luồng cũ, không đổi).
// Tầng 2: hàng dư cuối ngày không bán được → gom theo cụm quận → bán ưu đãi cho hộ chăn nuôi đã KYB.
// Dữ liệu Tầng 2 nằm trong bộ nhớ tiến trình (seed demo Đà Nẵng mỗi lần khởi động, mất khi restart).
import { Router } from 'express';
import { db } from '../db.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';

export const tier2Router = Router();

export const TIER2_PRICING = Object.freeze({
  pricePerKg: 3800, // giá bán ưu đãi cho hộ chăn nuôi
  loopFeePct: 15, // phí điều phối trung gian LOOP (nằm trong giá bán)
  refundPerKg: 1500, // tiền hoàn vốn nguyên liệu cộng vào ví của quán
  batchTargetKg: 150, // lô đủ khối lượng thì chuyển "sẵn sàng giao"
  co2PerKg: 0.8 // ước tính kg CO2e tránh được cho mỗi kg không phải chôn lấp
});

export const TIER2_CATEGORIES = Object.freeze({
  starch: { label: 'Tinh bột năng lượng', icon: '🥖', field: 'starchKg' },
  veggie: { label: 'Rau củ vitamin', icon: '🥬', field: 'veggieKg' },
  organic: { label: 'Bã hữu cơ', icon: '🌱', field: 'organicKg' }
});

const DISPATCH_MODES = ['b2b_marketplace', 'internal_farm'];
const DISTRICT_CODES = {
  'Hải Châu': 'HC',
  'Sơn Trà': 'ST',
  'Liên Chiểu': 'LC',
  'Thanh Khê': 'TK',
  'Ngũ Hành Sơn': 'NHS',
  'Cẩm Lệ': 'CL',
  'Hòa Vang': 'HV'
};
const MAX_TRANSFER_KG = 200;

// Phiên 8B: Cổng KYB giới hạn vùng nông nghiệp ngoại thành + hạn mức theo quy mô đàn (chống đầu cơ gom hàng).
export const KYB_DISTRICTS = Object.freeze(['Hòa Vang', 'Điện Bàn', 'Đại Lộc']);
export const KYB_LIVESTOCK = Object.freeze({
  pig: { label: 'Heo thịt/nái', unit: 'con', kgPerUnit: 2.4 },
  poultry: { label: 'Gia cầm', unit: 'con', kgPerUnit: 0.12 },
  aqua: { label: 'Thủy sản', unit: 'con', kgPerUnit: 0.03 },
  bsf: { label: 'Ấu trùng ruồi lính đen', unit: 'khay nuôi', kgPerUnit: 1.5 }
});
const KYB_MIN_KG = 10;
const KYB_MAX_KG = 2000;
const KYB_DOC_MAX_CHARS = 700000;
export function kybDailyLimitKg(livestockKey, herdSize) {
  const rule = KYB_LIVESTOCK[livestockKey];
  const herd = Number(herdSize);
  if (!rule || !Number.isFinite(herd) || herd <= 0) return 0;
  return Math.min(KYB_MAX_KG, Math.round(herd * rule.kgPerUnit));
}

const round1 = (n) => Math.round(n * 10) / 10;
const nowIso = () => new Date().toISOString();

function makeBatch({ code, district, starchKg = 0, veggieKg = 0, organicKg = 0, dispatchMode = 'b2b_marketplace' }) {
  return {
    id: code,
    code: `#${code}`,
    district,
    clusterName: `Cụm ${district}`,
    starchKg,
    veggieKg,
    organicKg,
    totalKg: round1(starchKg + veggieKg + organicKg),
    targetKg: TIER2_PRICING.batchTargetKg,
    pricePerKg: TIER2_PRICING.pricePerKg,
    loopFeePct: TIER2_PRICING.loopFeePct,
    dispatchMode,
    status: 'collecting',
    contributions: 0,
    claimedBy: null,
    claimedAt: null,
    createdAt: nowIso(),
    updatedAt: nowIso()
  };
}

// Bộ dữ liệu Tầng 2 (seed demo). `resetTier2Data` dựng lại về trạng thái gốc.
export const tier2Data = {
  kybProfiles: [],
  tier2Batches: [],
  dualLoopStats: null,
  storeWallets: new Map(), // storeId → { recycledKg, refundVnd, transferCount }
  recycledBoxes: new Map(), // boxId → bản ghi chuyển tầng (trạng thái hộp `tier2_recycled`)
  nextKybSeq: 1,
  nextTransferSeq: 1
};

export function resetTier2Data() {
  tier2Data.kybProfiles = [
    {
      id: 'KYB-001',
      userId: null,
      farmName: 'Trang trại Heo Sinh Học Hòa Vang',
      ownerName: 'Ông Nguyễn Văn Lộc',
      district: 'Hòa Vang',
      livestockType: 'Heo sinh học (đệm lót men vi sinh)',
      livestockKey: 'pig',
      herdSize: 104,
      herdUnit: 'con',
      docImage: null,
      commitmentAccepted: true,
      dailyCapacityKg: 250,
      phone: '0905 112 233',
      status: 'approved',
      reviewNote: 'Đã kiểm tra chuồng trại và giấy phép chăn nuôi.',
      submittedAt: '2026-11-20T02:00:00.000Z',
      reviewedAt: '2026-11-22T03:30:00.000Z'
    },
    {
      id: 'KYB-002',
      userId: null,
      farmName: 'Trại Gia Cầm & Ruồi Lính Đen Điện Bàn',
      ownerName: 'Bà Trần Thị Hạnh',
      district: 'Điện Bàn',
      livestockType: 'Gia cầm + nuôi ấu trùng ruồi lính đen (BSF)',
      livestockKey: 'poultry',
      herdSize: 1250,
      herdUnit: 'con',
      docImage: null,
      commitmentAccepted: true,
      dailyCapacityKg: 150,
      phone: '0935 445 667',
      status: 'pending',
      reviewNote: '',
      submittedAt: '2026-12-02T07:15:00.000Z',
      reviewedAt: null
    }
  ];
  tier2Data.tier2Batches = [
    makeBatch({ code: 'LP-HC04', district: 'Hải Châu', starchKg: 55, veggieKg: 35, organicKg: 25, dispatchMode: 'b2b_marketplace' }),
    makeBatch({ code: 'LP-ST02', district: 'Sơn Trà', starchKg: 30, veggieKg: 30, organicKg: 20, dispatchMode: 'internal_farm' }),
    makeBatch({ code: 'LP-LC05', district: 'Liên Chiểu', starchKg: 45, veggieKg: 20, organicKg: 30, dispatchMode: 'b2b_marketplace' })
  ];
  tier2Data.tier2Batches.forEach((b) => { b.contributions = Math.max(3, Math.round(b.totalKg / 12)); });
  tier2Data.dualLoopStats = { mealsRescuedTier1: 1420, feedRecycledKgTier2: 860, co2SavedKg: 1940 };
  tier2Data.storeWallets = new Map();
  tier2Data.recycledBoxes = new Map();
  tier2Data.nextKybSeq = 3;
  tier2Data.nextTransferSeq = 1;
}
resetTier2Data();

/* ---------- tiện ích ---------- */
function refreshBatchStatus(batch) {
  batch.totalKg = round1(batch.starchKg + batch.veggieKg + batch.organicKg);
  if (batch.status !== 'claimed') batch.status = batch.totalKg >= batch.targetKg ? 'ready' : 'collecting';
}

function publicBatch(batch) {
  const goodsVnd = Math.round(batch.totalKg * batch.pricePerKg);
  return {
    ...batch,
    progressPct: Math.min(100, Math.round((batch.totalKg / batch.targetKg) * 100)),
    goodsVnd,
    loopFeeVnd: Math.round((goodsVnd * batch.loopFeePct) / 100)
  };
}

function findBatch(rawId) {
  const id = String(rawId || '').replace(/^#/, '').toUpperCase();
  return tier2Data.tier2Batches.find((b) => b.id === id) || null;
}

// Lô đang gom (chưa chốt) của quận; chưa có thì mở lô mới với số thứ tự kế tiếp.
function openBatchForDistrict(district) {
  const current = tier2Data.tier2Batches.find((b) => b.district === district && b.status !== 'claimed');
  if (current) return current;
  const prefix = DISTRICT_CODES[district] || 'DN';
  const used = tier2Data.tier2Batches
    .filter((b) => b.id.startsWith(`LP-${prefix}`))
    .map((b) => Number(b.id.slice(`LP-${prefix}`.length)) || 0);
  const seq = String((used.length ? Math.max(...used) : 0) + 1).padStart(2, '0');
  const batch = makeBatch({ code: `LP-${prefix}${seq}`, district });
  tier2Data.tier2Batches.push(batch);
  return batch;
}

function getWallet(storeId) {
  if (!tier2Data.storeWallets.has(storeId)) {
    tier2Data.storeWallets.set(storeId, { recycledKg: 0, refundVnd: 0, transferCount: 0 });
  }
  return tier2Data.storeWallets.get(storeId);
}

function storeWalletView(storeId) {
  const w = getWallet(storeId);
  const recycledBoxIds = [...tier2Data.recycledBoxes.values()].filter((r) => r.storeId === storeId).map((r) => r.boxId);
  return {
    storeId,
    recycledKg: round1(w.recycledKg),
    refundVnd: w.refundVnd,
    transferCount: w.transferCount,
    refundPerKg: TIER2_PRICING.refundPerKg,
    zeroWastePartner: w.transferCount > 0,
    recycledBoxIds
  };
}

function kybOfUser(userId) {
  if (!userId) return null;
  const mine = tier2Data.kybProfiles.filter((p) => p.userId === userId);
  return mine.find((p) => p.status === 'approved') || mine.find((p) => p.status === 'pending') || mine[mine.length - 1] || null;
}

function claimedTodayKg(profileId) {
  const today = nowIso().slice(0, 10);
  return tier2Data.tier2Batches
    .filter((b) => b.claimedBy?.profileId === profileId && String(b.claimedAt || '').startsWith(today))
    .reduce((sum, b) => sum + b.totalKg, 0);
}

/* ---------- GET /api/tier2/overview ---------- */
tier2Router.get('/tier2/overview', optionalAuth, (req, res) => {
  const user = req.user;
  let storeWallet = null;
  if (user && (user.role === 'store' || user.role === 'admin')) {
    const requested = Number(req.query.storeId || 0);
    const store = requested
      ? db.prepare('SELECT * FROM stores WHERE id = ?').get(requested)
      : db.prepare('SELECT * FROM stores WHERE ownerUserId = ? ORDER BY id ASC').get(user.id);
    if (store && (user.role === 'admin' || store.ownerUserId === user.id)) {
      storeWallet = { ...storeWalletView(store.id), district: store.district };
    }
  }
  const profile = kybOfUser(user?.id);
  res.json({
    batches: tier2Data.tier2Batches.map(publicBatch),
    stats: { ...tier2Data.dualLoopStats, co2SavedKg: Math.round(tier2Data.dualLoopStats.co2SavedKg) },
    pricing: TIER2_PRICING,
    categories: TIER2_CATEGORIES,
    kyb: { status: profile ? profile.status : 'none', profile },
    storeWallet
  });
});

/* ---------- POST /api/store/boxes/:id/transfer-tier2 ---------- */
tier2Router.post('/store/boxes/:id/transfer-tier2', requireRole('store', 'admin'), (req, res) => {
  const box = db.prepare('SELECT * FROM food_boxes WHERE id = ?').get(req.params.id);
  if (!box) return res.status(404).json({ error: 'Không tìm thấy gói thực phẩm.' });
  const store = db.prepare('SELECT * FROM stores WHERE id = ?').get(box.storeId);
  if (!store || (req.user.role !== 'admin' && store.ownerUserId !== req.user.id)) {
    return res.status(403).json({ error: 'Không có quyền chuyển gói này sang Tầng 2.' });
  }
  if (tier2Data.recycledBoxes.has(box.id)) {
    return res.status(409).json({ error: 'Gói này đã được chuyển sang kho chăn nuôi (Tầng 2).' });
  }
  if (box.status === 'removed') {
    return res.status(409).json({ error: 'Gói đã bị gỡ, không thể chuyển Tầng 2.' });
  }

  const { weightKg, category, bioSafeChecked, brandRemovedChecked } = req.body || {};
  const kg = Number(weightKg);
  if (!Number.isFinite(kg) || kg < 0.1 || kg > MAX_TRANSFER_KG) {
    return res.status(400).json({ error: `Khối lượng phải từ 0,1 đến ${MAX_TRANSFER_KG} kg.` });
  }
  const cat = TIER2_CATEGORIES[category];
  if (!cat) return res.status(400).json({ error: 'Vui lòng chọn 1 trong 3 nhóm dinh dưỡng: tinh bột, rau củ hoặc bã hữu cơ.' });
  if (bioSafeChecked !== true) {
    return res.status(400).json({ error: 'Cần xác nhận checklist an toàn sinh học "3 Không".' });
  }
  if (brandRemovedChecked !== true) {
    return res.status(400).json({ error: 'Cần cam kết đã gỡ bao bì in tên quán và đóng bao niêm phong tem QR LOOP.' });
  }

  const weight = round1(kg);
  const refundVnd = Math.round(weight * TIER2_PRICING.refundPerKg);

  // Tầng 1 ngừng bán gói này cho người mua (CHECK của DB không có `tier2_recycled`,
  // nên DB giữ `sold_out` + quantityLeft 0; trạng thái Tầng 2 nằm trong `recycledBoxes`).
  db.prepare("UPDATE food_boxes SET quantityLeft = 0, status = 'sold_out' WHERE id = ?").run(box.id);

  const batch = openBatchForDistrict(store.district);
  batch[cat.field] = round1(batch[cat.field] + weight);
  batch.contributions += 1;
  batch.updatedAt = nowIso();
  refreshBatchStatus(batch);

  const wallet = getWallet(store.id);
  wallet.recycledKg = round1(wallet.recycledKg + weight);
  wallet.refundVnd += refundVnd;
  wallet.transferCount += 1;

  tier2Data.dualLoopStats.feedRecycledKgTier2 = round1(tier2Data.dualLoopStats.feedRecycledKgTier2 + weight);
  tier2Data.dualLoopStats.co2SavedKg = round1(tier2Data.dualLoopStats.co2SavedKg + weight * TIER2_PRICING.co2PerKg);

  const transfer = {
    id: `TR-${String(tier2Data.nextTransferSeq++).padStart(4, '0')}`,
    boxId: box.id,
    storeId: store.id,
    batchId: batch.id,
    weightKg: weight,
    category,
    refundVnd,
    createdAt: nowIso()
  };
  tier2Data.recycledBoxes.set(box.id, transfer);

  const updated = db.prepare('SELECT * FROM food_boxes WHERE id = ?').get(box.id);
  return res.json({
    box: { ...updated, status: 'tier2_recycled', dbStatus: updated.status },
    transfer,
    batch: publicBatch(batch),
    wallet: { ...storeWalletView(store.id), district: store.district },
    stats: { ...tier2Data.dualLoopStats, co2SavedKg: Math.round(tier2Data.dualLoopStats.co2SavedKg) },
    refundVnd,
    message: `Đã chuyển ${weight} kg sang lô ${batch.code}. Ví hoàn vốn +${refundVnd.toLocaleString('vi-VN')}đ.`
  });
});

/* ---------- KYB hộ chăn nuôi ---------- */
tier2Router.post('/kyb/apply', requireAuth, (req, res) => {
  const existing = tier2Data.kybProfiles.find((p) => p.userId === req.user.id && ['pending', 'approved'].includes(p.status));
  if (existing) {
    return res.status(409).json({ error: existing.status === 'approved' ? 'Hồ sơ của bạn đã được duyệt.' : 'Hồ sơ của bạn đang chờ duyệt.', profile: existing });
  }
  const b = req.body || {};
  const farmName = String(b.farmName || '').trim().slice(0, 120);
  const district = String(b.district || '').trim().slice(0, 60);
  let livestockType = String(b.livestockType || '').trim().slice(0, 120);
  let capacity = Number(b.dailyCapacityKg);
  if (farmName.length < 3) return res.status(400).json({ error: 'Tên trang trại/hộ chăn nuôi phải có ít nhất 3 ký tự.' });
  if (!district) return res.status(400).json({ error: 'Vui lòng nhập địa bàn chăn nuôi.' });

  // Cổng KYB Phiên 8B (có `livestockKey`): kiểm tra chặt + hạn mức do server tự tính theo quy mô đàn.
  const strict = b.livestockKey !== undefined;
  let extra = {};
  if (strict) {
    const rule = KYB_LIVESTOCK[b.livestockKey];
    const herd = Number(b.herdSize);
    const ownerName = String(b.ownerName || '').trim();
    if (ownerName.length < 2) return res.status(400).json({ error: 'Vui lòng nhập họ tên người đại diện.' });
    if (!KYB_DISTRICTS.includes(district)) {
      return res.status(400).json({ error: 'Chỉ tiếp nhận trang trại ở vùng nông nghiệp ngoại thành: Hòa Vang, Điện Bàn, Đại Lộc.' });
    }
    if (!rule) return res.status(400).json({ error: 'Vui lòng chọn loại vật nuôi chính.' });
    if (!Number.isInteger(herd) || herd < 1 || herd > 1000000) {
      return res.status(400).json({ error: 'Quy mô đàn phải là số nguyên dương.' });
    }
    capacity = kybDailyLimitKg(b.livestockKey, herd);
    if (capacity < KYB_MIN_KG) {
      return res.status(400).json({ error: `Quy mô đàn quá nhỏ: hạn mức tối thiểu để mua lô là ${KYB_MIN_KG} kg/ngày.` });
    }
    if (b.commitmentAccepted !== true) {
      return res.status(400).json({ error: 'Cần ký cam kết điện tử chỉ dùng nguyên liệu làm thức ăn chăn nuôi.' });
    }
    const docImage = b.docImage == null ? null : String(b.docImage);
    if (docImage && (!/^data:image\/(png|jpeg|webp|svg\+xml)[;,]/.test(docImage) || docImage.length > KYB_DOC_MAX_CHARS)) {
      return res.status(400).json({ error: 'Ảnh chứng từ không hợp lệ hoặc quá lớn.' });
    }
    livestockType = rule.label;
    extra = {
      livestockKey: b.livestockKey,
      herdSize: herd,
      herdUnit: rule.unit,
      docImage,
      commitmentAccepted: true,
      commitmentAt: nowIso()
    };
  }
  if (!livestockType) return res.status(400).json({ error: 'Vui lòng nhập loại vật nuôi.' });
  if (!Number.isFinite(capacity) || capacity < KYB_MIN_KG || capacity > KYB_MAX_KG) {
    return res.status(400).json({ error: 'Hạn mức tiếp nhận phải từ 10 đến 2000 kg/ngày.' });
  }
  const profile = {
    id: `KYB-${String(tier2Data.nextKybSeq++).padStart(3, '0')}`,
    userId: req.user.id,
    farmName,
    ownerName: String(b.ownerName || req.user.name || '').trim().slice(0, 80),
    district,
    livestockType,
    ...extra,
    dailyCapacityKg: Math.round(capacity),
    phone: String(b.phone || '').trim().slice(0, 20),
    status: 'pending',
    reviewNote: '',
    submittedAt: nowIso(),
    reviewedAt: null
  };
  tier2Data.kybProfiles.push(profile);
  return res.status(201).json({ profile, message: 'Đã gửi hồ sơ KYB, chờ Admin LOOP thẩm định.' });
});

tier2Router.get('/admin/kyb', requireRole('admin'), (req, res) => {
  const status = String(req.query.status || 'all');
  const list = status === 'all' ? tier2Data.kybProfiles : tier2Data.kybProfiles.filter((p) => p.status === status);
  const stats = { total: tier2Data.kybProfiles.length, pending: 0, approved: 0, rejected: 0 };
  tier2Data.kybProfiles.forEach((p) => { stats[p.status] = (stats[p.status] || 0) + 1; });
  res.json({ profiles: [...list].reverse(), stats });
});

tier2Router.post('/admin/kyb/:id/review', requireRole('admin'), (req, res) => {
  const profile = tier2Data.kybProfiles.find((p) => p.id === String(req.params.id).toUpperCase());
  if (!profile) return res.status(404).json({ error: 'Không tìm thấy hồ sơ KYB.' });
  const { decision } = req.body || {};
  const note = String(req.body?.note || '').trim().slice(0, 500);
  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ error: 'Quyết định phải là approved hoặc rejected.' });
  }
  if (decision === 'rejected' && note.length < 5) {
    return res.status(400).json({ error: 'Từ chối hồ sơ cần ghi lý do ít nhất 5 ký tự.' });
  }
  if (profile.status !== 'pending') {
    return res.status(409).json({ error: 'Hồ sơ này đã được xử lý.' });
  }
  profile.status = decision;
  profile.reviewNote = note;
  profile.reviewedAt = nowIso();
  profile.reviewedBy = req.user.id;
  return res.json({ profile, message: decision === 'approved' ? 'Đã duyệt hồ sơ KYB.' : 'Đã từ chối hồ sơ KYB.' });
});

/* ---------- Van điều tiết & chốt mua lô ---------- */
tier2Router.post('/tier2/batches/:id/dispatch-mode', requireRole('admin'), (req, res) => {
  const batch = findBatch(req.params.id);
  if (!batch) return res.status(404).json({ error: 'Không tìm thấy lô nguyên liệu.' });
  const mode = req.body?.mode || req.body?.dispatchMode;
  if (!DISPATCH_MODES.includes(mode)) {
    return res.status(400).json({ error: 'Chế độ điều phối phải là b2b_marketplace hoặc internal_farm.' });
  }
  if (batch.status === 'claimed') return res.status(409).json({ error: 'Lô đã được chốt, không đổi được chế độ điều phối.' });
  batch.dispatchMode = mode;
  batch.updatedAt = nowIso();
  return res.json({
    batch: publicBatch(batch),
    message: mode === 'b2b_marketplace' ? `Đã mở sàn B2B cho lô ${batch.code}.` : `Đã chuyển lô ${batch.code} về điều phối nội bộ.`
  });
});

tier2Router.post('/tier2/batches/:id/claim', requireAuth, (req, res) => {
  const batch = findBatch(req.params.id);
  if (!batch) return res.status(404).json({ error: 'Không tìm thấy lô nguyên liệu.' });
  if (batch.status === 'claimed') return res.status(409).json({ error: 'Lô này đã có hộ chăn nuôi chốt mua.' });
  if (batch.totalKg <= 0) return res.status(409).json({ error: 'Lô chưa có nguyên liệu.' });

  const isAdmin = req.user.role === 'admin';
  let profile = null;
  if (isAdmin) {
    // Admin điều phối nội bộ: giao cho trang trại đã duyệt được chỉ định (mặc định trang trại đầu tiên).
    const pid = req.body?.profileId;
    profile = tier2Data.kybProfiles.find((p) => p.status === 'approved' && (!pid || p.id === pid)) || null;
    if (!profile) return res.status(400).json({ error: 'Chưa có trang trại đã duyệt KYB để giao lô.' });
  } else {
    if (batch.dispatchMode !== 'b2b_marketplace') {
      return res.status(409).json({ error: 'Lô đang ở chế độ điều phối nội bộ, chưa mở sàn B2B.' });
    }
    profile = kybOfUser(req.user.id);
    if (!profile || profile.status !== 'approved') {
      return res.status(403).json({ error: 'Cần hồ sơ KYB hộ chăn nuôi đã được duyệt để chốt mua lô.' });
    }
  }
  const usedToday = claimedTodayKg(profile.id);
  if (usedToday + batch.totalKg > profile.dailyCapacityKg) {
    return res.status(400).json({
      error: `Vượt hạn mức ${profile.dailyCapacityKg} kg/ngày của ${profile.farmName} (đã nhận ${round1(usedToday)} kg hôm nay).`
    });
  }

  batch.status = 'claimed';
  batch.claimedAt = nowIso();
  batch.updatedAt = batch.claimedAt;
  batch.claimedBy = { profileId: profile.id, farmName: profile.farmName, userId: profile.userId };
  const view = publicBatch(batch);
  return res.json({
    batch: view,
    invoice: {
      batchCode: batch.code,
      weightKg: batch.totalKg,
      pricePerKg: batch.pricePerKg,
      totalVnd: view.goodsVnd,
      loopFeeVnd: view.loopFeeVnd
    },
    message: `${profile.farmName} đã chốt lô ${batch.code} (${batch.totalKg} kg).`
  });
});
