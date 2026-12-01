const state = {
  token: localStorage.getItem('loop_token') || '',
  user: null,
  activeView: 'rescuer',
  rescuerTab: 'explore',
  boxes: [],
  stores: [],
  orders: [],
  orderCounts: {},
  orderFilter: 'all',
  orderSearch: '',
  expandedOrders: new Set(),
  storeOrders: [],
  storeOrderFilter: 'all',
  commPanel: 'review',
  pendingReviewOrders: [],
  reportTargets: { boxes: [], stores: [], users: [] },
  notifications: [],
  smartProfile: null,
  selectedSampleImg: '/assets/bakery-box.svg',
  aiImageUrl: '/assets/bakery-box.svg',
  aiGeneratedUsed: false,
  map: null,
  mapLayerGroup: null
};

const ORDER_STATUS_UI = {
  pending: { key: 'pending', label: 'Chờ xác nhận', icon: '🕒', step: 1, hint: 'Đang chờ cửa hàng tiếp nhận đơn của bạn' },
  reserved: { key: 'pending', label: 'Chờ xác nhận', icon: '🕒', step: 1, hint: 'Đang chờ cửa hàng tiếp nhận đơn của bạn' },
  confirmed: { key: 'confirmed', label: 'Đã xác nhận', icon: '✓', step: 2, hint: 'Cửa hàng đã xác nhận giữ suất thực phẩm cho bạn' },
  preparing: { key: 'preparing', label: 'Đang chuẩn bị', icon: '🥣', step: 3, hint: 'Cửa hàng đang đóng gói cẩn thận Surprise Box' },
  handed_over: { key: 'handed_over', label: 'Đã bàn giao', icon: '🤝', step: 4, hint: 'Đã bàn giao — nhấn xác nhận nhận hàng để hoàn tất' },
  picked_up: { key: 'completed', label: 'Đã hoàn thành', icon: '🎉', step: 5, hint: 'Đơn hoàn tất & đã cộng điểm LOOP Impact' },
  completed: { key: 'completed', label: 'Đã hoàn thành', icon: '🎉', step: 5, hint: 'Đơn hoàn tất & đã cộng điểm LOOP Impact' },
  cancelled: { key: 'cancelled', label: 'Đã hủy', icon: '✕', step: 0, hint: 'Đơn hàng đã được hủy và hoàn trả số lượng gói' }
};

const ORDER_PIPELINE_STEPS = [
  { key: 'pending', label: 'Chờ xác nhận', icon: '🕒', timeKey: 'createdAt' },
  { key: 'confirmed', label: 'Đã xác nhận', icon: '✓', timeKey: 'confirmedAt' },
  { key: 'preparing', label: 'Đang chuẩn bị', icon: '🥣', timeKey: 'preparingAt' },
  { key: 'handed_over', label: 'Đã bàn giao', icon: '🤝', timeKey: 'handedOverAt' },
  { key: 'completed', label: 'Đã hoàn thành', icon: '🌿', timeKey: 'pickedUpAt' }
];

function getOrderUi(status) {
  return ORDER_STATUS_UI[status] || ORDER_STATUS_UI.pending;
}

function fmtDateTime(raw) {
  if (!raw) return '';
  const iso = String(raw).includes('T') ? raw : String(raw).replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit'
  });
}

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtVnd(n) {
  return `${Number(n || 0).toLocaleString('vi-VN')}đ`;
}

function toast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = msg;
  $('#toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

async function api(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  if (!(opts.body instanceof FormData) && opts.body && typeof opts.body === 'object') {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  const res = await fetch(url, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Lỗi ${res.status}`);
  }
  return data;
}

/* ==================== AUTH & ROLE SWITCHING ==================== */
async function ensureSession() {
  if (state.token) {
    try {
      const data = await api('/api/auth/me');
      state.user = data.user;
      updateUserHeader();
      return;
    } catch {
      state.token = '';
      localStorage.removeItem('loop_token');
    }
  }
  // Default into demo student rescuer session for seamless first-visit experience
  await demoLogin('rescuer', false);
}

async function demoLogin(role, switchTab = true) {
  const data = await api('/api/auth/demo-login', {
    method: 'POST',
    body: { role }
  });
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem('loop_token', state.token);
  updateUserHeader();
  if (switchTab) {
    await switchView(role);
    toast(`Đã chuyển sang tài khoản: ${data.user.name}`);
  }
}

function updateUserHeader() {
  if (!state.user) return;
  const roleLabel = { rescuer: 'Người mua', store: 'Cửa hàng', admin: 'Admin' }[state.user.role] || state.user.role;
  $('#userNameLabel').textContent = `${state.user.name} (${roleLabel})`;
}

async function switchView(view) {
  state.activeView = view;
  $$('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $$('.view-section').forEach((s) => s.classList.toggle('hidden', s.id !== `view-${view}`));

  // If user switches to a view requiring higher/different role, auto demo-login cleanly when using demo accounts
  if (view === 'store' && state.user?.role === 'rescuer') {
    await demoLogin('store', false);
  } else if (view === 'admin' && state.user?.role !== 'admin') {
    await demoLogin('admin', false);
  }

  if (view === 'rescuer') await loadRescuerWorkspace();
  if (view === 'store') await loadStoreWorkspace();
  if (view === 'admin') await loadAdminWorkspace();
}

/* ==================== PUBLIC STATS & NOTIFICATIONS ==================== */
async function loadPublicStats() {
  try {
    const { stats } = await api('/api/public/stats');
    $('#statRescuedBoxes').textContent = stats.rescuedBoxes;
    $('#statRescuedKg').textContent = `${stats.rescuedKg} kg`;
    $('#statSavedVnd').textContent = fmtVnd(stats.savedVnd);
    $('#statActiveStores').textContent = stats.activeStores;
  } catch {}
}

async function loadNotifications() {
  if (!state.token) return;
  try {
    const { notifications } = await api('/api/notifications');
    state.notifications = notifications;
    const unread = notifications.filter((n) => !n.isRead).length;
    const badge = $('#notifBadge');
    badge.textContent = unread;
    badge.classList.toggle('hidden', unread === 0);

    const list = $('#notifList');
    if (notifications.length === 0) {
      list.innerHTML = '<p class="muted small-note">Chưa có thông báo nào.</p>';
      return;
    }
    list.innerHTML = notifications
      .map(
        (n) => `
      <div class="notif-item ${n.isRead ? '' : 'unread'}" data-notif-id="${n.id}" data-box-id="${n.boxId || ''}">
        <strong>${esc(n.title)}</strong>
        <div>${esc(n.body)}</div>
        <div class="muted small-note">${esc(n.createdAt)}</div>
      </div>`
      )
      .join('');

    $$('.notif-item').forEach((item) => {
      item.addEventListener('click', async () => {
        const nid = item.dataset.notifId;
        const bid = item.dataset.boxId;
        await api(`/api/notifications/${nid}/read`, { method: 'POST' }).catch(() => {});
        await loadNotifications();
        if (bid && state.activeView === 'rescuer') {
          $('#notifDrawer').classList.add('hidden');
          openBoxModal(Number(bid));
        }
      });
    });
  } catch {}
}

/* ==================== VIEW 1: RESCUER ==================== */
async function loadRescuerWorkspace() {
  await Promise.all([
    loadPublicStats(),
    loadSmartMatchProfile(),
    loadStoresAndBoxes(),
    loadMyOrders(),
    loadNotifications(),
    refreshPendingReviewCount()
  ]);
  if (state.rescuerTab === 'impact') {
    await loadMyImpact();
  }
  if (state.rescuerTab === 'reviews') {
    await loadReviewsWorkspace();
  }
}

async function refreshPendingReviewCount() {
  if (!state.token) return;
  try {
    const data = await api('/api/reviews/mine');
    state.pendingReviewOrders = data.pendingReviewOrders || [];
    const el = $('#pendingReviewCount');
    if (el) el.textContent = state.pendingReviewOrders.length;
  } catch {}
}

async function loadSmartMatchProfile() {
  if (!state.token) return;
  try {
    const { profile } = await api('/api/smart-match/profile');
    state.smartProfile = profile;
    $('#smBudget').value = profile.budgetVnd;
    $('#smMaxDist').value = profile.maxDistanceKm;
    $('#smPickupStart').value = profile.pickupStart;
    $('#smPickupEnd').value = profile.pickupEnd;
    $('#smExcluded').value = (profile.excludedKeywords || []).join(', ');
    const presetMatch = Array.from($('#smAreaPreset').options).find((o) => o.value.includes(profile.areaName));
    if (presetMatch) $('#smAreaPreset').value = presetMatch.value;

    $$('#smCategoriesGroup input').forEach((chk) => {
      chk.checked = (profile.preferredCategories || []).includes(chk.value);
    });
    $$('#smDietaryGroup input').forEach((chk) => {
      chk.checked = (profile.dietaryTags || []).includes(chk.value);
    });
  } catch {}
}

async function loadStoresAndBoxes() {
  const params = new URLSearchParams();
  const q = $('#filterSearch').value.trim();
  const cat = $('#filterCategory').value;
  const dist = $('#filterDistrict').value;
  const maxPrice = $('#filterMaxPrice').value;
  const sort = $('#filterSort').value;
  if (q) params.set('search', q);
  if (cat !== 'all') params.set('category', cat);
  if (dist !== 'all') params.set('district', dist);
  if (maxPrice) params.set('maxPrice', maxPrice);
  params.set('sort', sort);

  const [boxesRes, storesRes] = await Promise.all([
    api(`/api/boxes?${params.toString()}`),
    api(`/api/stores?lat=${state.smartProfile?.lat || 16.0738}&lng=${state.smartProfile?.lng || 108.1499}`)
  ]);
  state.boxes = boxesRes.boxes;
  state.stores = storesRes.stores;
  renderBoxes();
  renderDanangMap();
}

function renderBoxes() {
  const grid = $('#boxesGrid');
  if (state.boxes.length === 0) {
    grid.innerHTML = '<div class="card full-span"><p class="muted">Không có Surprise Box nào khớp bộ lọc hiện tại. Hãy thử mở rộng khoảng cách hoặc mức giá.</p></div>';
    return;
  }
  grid.innerHTML = state.boxes
    .map((b) => {
      const pct = Math.round((1 - b.rescuePrice / b.originalPrice) * 100);
      return `
      <article class="box-card">
        <div class="box-img-wrap">
          <img src="${esc(b.imageUrl || '/assets/bakery-box.svg')}" alt="${esc(b.title)}" />
          <span class="badge-match">⚡ ${b.matchScore ?? 85}% Match</span>
          <span class="badge-cat">${esc(b.category)}</span>
          <span class="badge-stock">Còn ${b.quantityLeft} gói</span>
        </div>
        <div class="box-body">
          <div class="box-store">🏪 ${esc(b.storeName)} · ${esc(b.storeDistrict)}</div>
          <h4 class="box-title">${esc(b.title)}</h4>
          <div class="box-meta-row">
            <span>📍 ${b.distanceKm ?? '--'} km</span>
            <span>🕒 ${esc(b.pickupStart)}–${esc(b.pickupEnd)}</span>
          </div>
          <div class="small-note muted">Dị ứng: ${esc(b.allergens || 'Xem tại quầy')}</div>
          <div class="price-row">
            <span class="price-now">${fmtVnd(b.rescuePrice)}</span>
            <span class="price-orig">${fmtVnd(b.originalPrice)}</span>
            <span class="discount-tag">-${pct}%</span>
          </div>
          <button class="btn btn-primary btn-sm" data-open-box="${b.id}">Xem &amp; Đặt giữ gói</button>
        </div>
      </article>`;
    })
    .join('');

  $$('[data-open-box]').forEach((btn) => {
    btn.addEventListener('click', () => openBoxModal(Number(btn.dataset.openBox)));
  });
}

function renderDanangMap() {
  const el = $('#danangMap');
  if (!window.L) {
    el.innerHTML = '<div style="padding:16px"><strong>Bản đồ Đà Nẵng:</strong><br>' +
      state.stores.map((s) => `• ${esc(s.name)} (${esc(s.district)}) — ${s.distanceKm} km`).join('<br>') +
      '</div>';
    return;
  }

  const userLat = state.smartProfile?.lat || 16.0738;
  const userLng = state.smartProfile?.lng || 108.1499;
  const radiusM = Number(state.smartProfile?.maxDistanceKm || 3.5) * 1000;

  if (!state.map) {
    state.map = L.map('danangMap').setView([16.062, 108.205], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap'
    }).addTo(state.map);
    state.mapLayerGroup = L.layerGroup().addTo(state.map);
  }
  state.mapLayerGroup.clearLayers();

  // User position & Smart Match radius
  L.circleMarker([userLat, userLng], {
    radius: 8,
    color: '#0f766e',
    fillColor: '#10b981',
    fillOpacity: 0.9
  })
    .bindPopup(`<strong>Vị trí của bạn</strong><br>${esc(state.smartProfile?.areaName || 'TP. Đà Nẵng')}`)
    .addTo(state.mapLayerGroup);

  L.circle([userLat, userLng], {
    radius: radiusM,
    color: '#10b981',
    fillColor: '#10b981',
    fillOpacity: 0.08,
    weight: 1.5
  }).addTo(state.mapLayerGroup);

  for (const s of state.stores) {
    L.marker([s.lat, s.lng])
      .bindPopup(
        `<strong>${esc(s.name)}</strong><br>${esc(s.address)}<br>Đang mở: <b>${s.activeBoxCount}</b> Surprise Box · Cách ${s.distanceKm} km`
      )
      .addTo(state.mapLayerGroup);
  }
  setTimeout(() => state.map.invalidateSize(), 150);
}

async function openBoxModal(boxId) {
  try {
    const [{ box }, revRes] = await Promise.all([
      api(`/api/boxes/${boxId}`),
      api(`/api/reviews?storeId=&boxId=${boxId}&limit=2`).catch(() => ({ reviews: [], summary: {} }))
    ]);
    const storeRevRes = await api(`/api/reviews?storeId=${box.storeId}&limit=2`).catch(() => ({ reviews: [], summary: {} }));
    const revSummary = storeRevRes.summary || revRes.summary || {};
    const sampleReviews = storeRevRes.reviews || [];
    const breakdown = box.matchBreakdown || {};
    const body = $('#boxModalBody');
    body.innerHTML = `
      <img src="${esc(box.imageUrl || '/assets/bakery-box.svg')}" alt="${esc(box.title)}" style="width:100%;height:190px;object-fit:cover;border-radius:12px" />
      <div style="margin-top:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="pill-green">${esc(box.category)} · ${box.matchScore ?? 85}% Smart Match</span>
          <span class="score-chip">★ ${Number(revSummary.avgOverallRating || box.storeRating || 4.8).toFixed(1)} (${revSummary.totalReviews || 0} đánh giá)</span>
        </div>
        <h2 style="margin:4px 0">${esc(box.title)}</h2>
        <p class="muted" style="margin:0 0 10px">🏪 ${esc(box.storeName)} — ${esc(box.storeAddress)} (${box.distanceKm} km)</p>
        <p>${esc(box.description)}</p>
        <div class="safety-banner">
          <div><strong>🕒 Khung giờ nhận:</strong> ${esc(box.pickupStart)} – ${esc(box.pickupEnd)}</div>
          <div><strong>⏳ Khuyến nghị dùng:</strong> ${esc(box.expiryNote)}</div>
          <div><strong>❄️ Bảo quản:</strong> ${esc(box.storageCondition)}</div>
          <div><strong>⚠️ Thành phần dị ứng:</strong> ${esc(box.allergens || 'Công bố tại cửa hàng')}</div>
        </div>
        <div class="card" style="padding:12px;background:#f8fbf9;box-shadow:none">
          <strong style="font-size:0.84rem">Chi tiết điểm Smart Match (${box.matchScore ?? 0}/100):</strong>
          <div class="small-note muted">
            Khoảng cách: ${breakdown.distance ?? 0}/25 · Giá: ${breakdown.price ?? 0}/25 · Khung giờ: ${breakdown.timeWindow ?? 0}/20 · Loại: ${breakdown.category ?? 0}/20 · Sở thích: ${breakdown.preference ?? 0}/10
          </div>
        </div>
        ${
          sampleReviews.length
            ? `<div class="card" style="padding:12px;background:#fffdf6;box-shadow:none;margin-bottom:10px">
                <strong style="font-size:0.84rem">⭐ Đánh giá gần đây về ${esc(box.storeName)}:</strong>
                ${sampleReviews
                  .map(
                    (r) => `<div class="small-note" style="margin-top:6px">
                      <strong>${esc(r.reviewerName)}</strong> (Người cho: ${r.providerRating}★ · Trải nghiệm: ${r.pickupRating}★) — <em>"${esc(r.comment || 'Rất hài lòng')}"</em>
                    </div>`
                  )
                  .join('')}
              </div>`
            : ''
        }
        <form id="checkoutForm" class="form-grid" style="margin-top:12px">
          <label>Số lượng gói (còn ${box.quantityLeft})
            <input type="number" id="orderQty" min="1" max="${box.quantityLeft}" value="1" />
          </label>
          <label>Thanh toán
            <select id="orderPay">
              <option value="momo">Ví MoMo (Mô phỏng)</option>
              <option value="vnpay">VNPay QR (Mô phỏng)</option>
              <option value="cash">Thanh toán khi nhận tại quầy</option>
            </select>
          </label>
          <div class="full-span" style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:10px;flex-wrap:wrap">
            <div>
              <div class="price-now">${fmtVnd(box.rescuePrice)} / gói</div>
              <div class="small-note muted">Tiết kiệm ${fmtVnd(box.originalPrice - box.rescuePrice)} mỗi gói</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <button type="button" class="btn btn-danger-soft btn-sm" id="modalReportBoxBtn">🚩 Báo cáo sản phẩm</button>
              <button type="submit" class="btn btn-primary">Xác nhận đặt &amp; Nhận mã QR</button>
            </div>
          </div>
        </form>
      </div>`;

    $('#boxModal').classList.remove('hidden');
    $('#modalReportBoxBtn')?.addEventListener('click', () => {
      $('#boxModal').classList.add('hidden');
      openReportForTarget('box', box.id);
    });
    $('#checkoutForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const qty = Number($('#orderQty').value || 1);
        const paymentMethod = $('#orderPay').value;
        const { order } = await api('/api/orders', {
          method: 'POST',
          body: { boxId: box.id, quantity: qty, paymentMethod }
        });
        $('#boxModal').classList.add('hidden');
        toast(`Đặt thành công ${order.orderCode}! Mã QR đã sẵn sàng.`);
        await loadRescuerWorkspace();
        switchRescuerTab('orders');
      } catch (err) {
        toast(err.message, true);
      }
    });
  } catch (err) {
    toast(err.message, true);
  }
}

async function loadMyOrders() {
  if (!state.token) return;
  try {
    const { orders, counts } = await api('/api/orders/mine');
    state.orders = orders;
    state.orderCounts = counts || {};
    $('#myOrdersCount').textContent = orders.length;
    updateOrderFilterBadges();
    renderMyOrders();
  } catch {}
}

function updateOrderFilterBadges() {
  const counts = state.orderCounts || {};
  $$('[data-count-for]').forEach((el) => {
    const key = el.dataset.countFor;
    el.textContent = counts[key] ?? 0;
  });
}

function renderOrderStepper(order) {
  const ui = getOrderUi(order.status);
  if (ui.key === 'cancelled') {
    const reachedBefore = (order.history || [])
      .filter((h) => h.normalizedStatus !== 'cancelled')
      .map((h) => h.statusLabel);
    const lastStage = reachedBefore.length ? reachedBefore[reachedBefore.length - 1] : 'Chờ xác nhận';
    return `
      <div class="order-cancelled-banner" role="status">
        <div class="cancelled-badge-icon" aria-hidden="true">✕</div>
        <div>
          <strong>Đơn hàng đã hủy</strong>
          ${order.cancelledAt ? `<span class="muted"> · lúc ${esc(fmtDateTime(order.cancelledAt))}</span>` : ''}
          <div class="small-note" style="margin:2px 0 0">
            ${order.cancelReason ? `Lý do: ${esc(order.cancelReason)}` : 'Đơn hàng đã được hủy theo yêu cầu và hoàn lại gói vào kho.'}
            <span class="muted"> (Chặng cuối trước khi hủy: ${esc(lastStage)})</span>
          </div>
        </div>
      </div>`;
  }

  const activeStep = ui.step;
  const pct = Math.max(0, Math.min(100, ((activeStep - 1) / (ORDER_PIPELINE_STEPS.length - 1)) * 100));

  return `
    <div class="order-stepper" role="list" aria-label="Tiến độ xử lý đơn hàng ${esc(order.orderCode)}">
      <div class="stepper-track" aria-hidden="true">
        <div class="stepper-fill" style="width:${pct}%"></div>
      </div>
      ${ORDER_PIPELINE_STEPS.map((step, idx) => {
        const num = idx + 1;
        const isDone = num < activeStep || (num === activeStep && activeStep === 5);
        const isCurrent = num === activeStep && activeStep < 5;
        const stateCls = isDone ? 'done' : isCurrent ? 'current' : 'upcoming';
        const ts = order[step.timeKey];
        return `
          <div class="stepper-node ${stateCls}" role="listitem" aria-current="${isCurrent ? 'step' : 'false'}">
            <div class="stepper-dot">${isDone ? '✓' : step.icon}</div>
            <div class="stepper-label">${esc(step.label)}</div>
            <div class="stepper-time">${ts ? esc(fmtDateTime(ts)) : isCurrent ? 'Hiện tại' : '—'}</div>
          </div>`;
      }).join('')}
    </div>`;
}

function renderOrderTimelineList(order) {
  const history = order.history || [];
  if (history.length === 0) {
    return '<p class="muted small-note">Chưa có nhật ký thay đổi trạng thái.</p>';
  }
  return `
    <ol class="order-timeline">
      ${[...history]
        .reverse()
        .map((h) => {
          const ui = getOrderUi(h.status);
          return `
            <li class="timeline-entry timeline-${esc(ui.key)}">
              <div class="timeline-marker" aria-hidden="true"></div>
              <div class="timeline-content">
                <div class="timeline-head">
                  <strong>${esc(h.statusLabel || ui.label)}</strong>
                  <span class="timeline-time">${esc(fmtDateTime(h.createdAt))}</span>
                </div>
                <div class="timeline-note">${esc(h.note)}</div>
                ${h.actorName ? `<div class="timeline-actor">Bởi: ${esc(h.actorName)}</div>` : ''}
              </div>
            </li>`;
        })
        .join('')}
    </ol>`;
}

function openOrderDetailModal(orderId) {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) return;
  const ui = getOrderUi(order.status);
  const body = $('#boxModalBody');
  body.innerHTML = `
    <div class="order-detail-modal">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-right:28px">
        <div>
          <span class="status-pill status-${esc(ui.key)}">${ui.icon} ${esc(ui.label)}</span>
          <h2 style="margin:6px 0 2px">${esc(order.boxTitle)}</h2>
          <div class="small-note muted">Mã đơn <code>${esc(order.orderCode)}</code> · Đặt lúc ${esc(fmtDateTime(order.createdAt))}</div>
        </div>
      </div>

      ${renderOrderStepper(order)}

      <div class="order-modal-grid">
        <div class="order-modal-qr-box">
          <img src="${order.qrDataUrl}" alt="QR nhận hàng ${esc(order.orderCode)}" />
          <code>${esc(order.qrToken)}</code>
          <p class="small-note muted">Đưa mã QR này tại quầy để xác nhận nhận gói</p>
        </div>
        <div class="order-modal-info">
          <div><strong>🏪 Cửa hàng:</strong> ${esc(order.storeName)} (${esc(order.storeDistrict)})</div>
          <div><strong>📍 Địa chỉ:</strong> ${esc(order.storeAddress || 'TP. Đà Nẵng')}</div>
          <div><strong>🕒 Khung giờ nhận:</strong> ${esc(order.pickupWindow)}</div>
          <div><strong>📦 Số lượng:</strong> ${order.quantity} gói (${order.weightKg} kg)</div>
          <div><strong>💳 Thanh toán:</strong> ${esc(String(order.paymentMethod || 'momo').toUpperCase())} · <b>${fmtVnd(order.totalVnd)}</b> (Tiết kiệm ${fmtVnd(order.savedVnd)})</div>
          ${order.storageCondition ? `<div><strong>❄️ Bảo quản:</strong> ${esc(order.storageCondition)}</div>` : ''}
          ${order.allergens ? `<div><strong>⚠️ Dị ứng:</strong> ${esc(order.allergens)}</div>` : ''}
        </div>
      </div>

      <div style="margin-top:16px">
        <h3 style="margin:0 0 8px;font-size:0.98rem">📜 Nhật ký trạng thái đơn hàng</h3>
        ${renderOrderTimelineList(order)}
      </div>
    </div>`;
  $('#boxModal').classList.remove('hidden');
}

function renderMyOrders() {
  const list = $('#myOrdersList');
  if (!list) return;

  const q = state.orderSearch.trim().toLowerCase();
  const filtered = state.orders.filter((o) => {
    const norm = getOrderUi(o.status).key;
    if (state.orderFilter !== 'all' && norm !== state.orderFilter) return false;
    if (q) {
      const hay = `${o.orderCode} ${o.boxTitle} ${o.storeName} ${o.storeDistrict}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (state.orders.length === 0) {
    list.innerHTML = '<div class="card"><p class="muted">Bạn chưa đặt gói thực phẩm nào. Hãy chọn một Surprise Box ở tab Khám phá!</p></div>';
    return;
  }

  if (filtered.length === 0) {
    list.innerHTML = '<div class="card"><p class="muted">Không có đơn hàng nào khớp trạng thái hoặc từ khóa tìm kiếm hiện tại.</p></div>';
    return;
  }

  list.innerHTML = filtered
    .map((o) => {
      const ui = getOrderUi(o.status);
      const isExpanded = state.expandedOrders.has(o.id);
      const canCancel = Boolean(o.canCancelByRescuer);
      const canConfirm = Boolean(o.canConfirmByRescuer);
      return `
      <article class="tracking-order-card status-border-${esc(ui.key)}">
        <div class="tracking-card-head">
          <div class="tracking-head-left">
            <span class="status-pill status-${esc(ui.key)}">${ui.icon} ${esc(ui.label)}</span>
            <code class="order-code-chip">${esc(o.orderCode)}</code>
            <span class="muted small-note" style="margin:0">Đặt lúc ${esc(fmtDateTime(o.createdAt))}</span>
          </div>
          <div class="tracking-head-right">
            <span class="price-saved-pill">Tiết kiệm ${fmtVnd(o.savedVnd)}</span>
          </div>
        </div>

        ${renderOrderStepper(o)}

        <div class="tracking-card-body">
          <button type="button" class="order-qr-btn" data-open-order-detail="${o.id}" title="Nhấn để phóng to mã QR & xem chi tiết">
            <img class="order-qr" src="${o.qrDataUrl}" alt="QR ${esc(o.orderCode)}" />
            <span class="qr-zoom-hint">🔍 Phóng to QR</span>
          </button>

          <div class="tracking-info-col">
            <h4 class="tracking-box-title">${esc(o.boxTitle)}</h4>
            <div class="tracking-meta-grid">
              <span>🏪 <strong>${esc(o.storeName)}</strong> · ${esc(o.storeDistrict)}</span>
              <span>🕒 Nhận: <strong>${esc(o.pickupWindow)}</strong></span>
              <span>📦 SL: <strong>${o.quantity}</strong> gói (${o.weightKg} kg)</span>
              <span>💳 Tổng: <strong>${fmtVnd(o.totalVnd)}</strong> (${esc(String(o.paymentMethod || '').toUpperCase())})</span>
            </div>
            <div class="tracking-status-hint muted">${ui.hint}</div>

            <div class="tracking-actions-row">
              <button type="button" class="btn btn-outline btn-sm" data-toggle-timeline="${o.id}" aria-expanded="${isExpanded}">
                ${isExpanded ? '▲ Thu gọn nhật ký' : `📜 Lịch sử trạng thái (${(o.history || []).length})`}
              </button>
              <button type="button" class="btn btn-outline btn-sm" data-open-order-detail="${o.id}">
                Chi tiết &amp; QR
              </button>
              ${
                canConfirm
                  ? `<button type="button" class="btn btn-secondary btn-sm" data-confirm-received="${o.id}">🎉 Đã nhận hàng</button>`
                  : ''
              }
              ${
                ui.key === 'completed' && !o.hasReviewed
                  ? `<button type="button" class="btn btn-primary btn-sm" data-review-order="${o.id}">⭐ Đánh giá đơn này</button>`
                  : ui.key === 'completed' && o.hasReviewed
                  ? `<span class="score-chip">✅ Đã đánh giá (${o.reviewProviderRating || 5}★ / ${o.reviewPickupRating || 5}★)</span>`
                  : ''
              }
              <button type="button" class="btn btn-outline btn-sm" data-report-order-box="${o.boxId}" data-report-order-id="${o.id}">🚩 Báo cáo</button>
              ${
                canCancel
                  ? `<button type="button" class="btn btn-danger-soft btn-sm" data-cancel-order="${o.id}">Hủy đơn</button>`
                  : ''
              }
            </div>
          </div>
        </div>

        <div class="tracking-timeline-drawer ${isExpanded ? '' : 'hidden'}">
          ${renderOrderTimelineList(o)}
        </div>
      </article>`;
    })
    .join('');

  $$('[data-toggle-timeline]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.toggleTimeline);
      if (state.expandedOrders.has(id)) state.expandedOrders.delete(id);
      else state.expandedOrders.add(id);
      renderMyOrders();
    });
  });

  $$('[data-open-order-detail]').forEach((btn) => {
    btn.addEventListener('click', () => openOrderDetailModal(Number(btn.dataset.openOrderDetail)));
  });

  $$('[data-confirm-received]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.confirmReceived);
      try {
        const res = await api(`/api/orders/${id}/confirm-received`, { method: 'POST', body: {} });
        toast(`Đơn ${res.order.orderCode} đã hoàn thành! Bạn có thể đánh giá ngay.`);
        await Promise.all([loadMyOrders(), loadPublicStats(), refreshPendingReviewCount()]);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  $$('[data-review-order]').forEach((btn) => {
    btn.addEventListener('click', () => openReviewForOrder(Number(btn.dataset.reviewOrder)));
  });

  $$('[data-report-order-box]').forEach((btn) => {
    btn.addEventListener('click', () =>
      openReportForTarget('box', Number(btn.dataset.reportOrderBox), Number(btn.dataset.reportOrderId))
    );
  });

  $$('[data-cancel-order]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.cancelOrder);
      const reason = window.prompt('Nhập lý do hủy đơn (không bắt buộc):', 'Thay đổi lịch nhận hàng');
      if (reason === null) return;
      try {
        const res = await api(`/api/orders/${id}/cancel`, { method: 'POST', body: { reason } });
        toast(`Đã hủy đơn ${res.order.orderCode} và hoàn lại số lượng gói.`);
        await Promise.all([loadMyOrders(), loadStoresAndBoxes()]);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

async function loadMyImpact() {
  if (!state.token) return;
  const { impact } = await api('/api/impact/me');
  const container = $('#impactContainer');
  container.innerHTML = `
    <div class="impact-grid">
      <div class="stat-tile"><div class="stat-val">${impact.boxesRescued}</div><div class="stat-lbl">Gói thực phẩm đã cứu</div></div>
      <div class="stat-tile"><div class="stat-val">${fmtVnd(impact.savedVnd)}</div><div class="stat-lbl">Tiết kiệm ước tính</div></div>
      <div class="stat-tile"><div class="stat-val">${impact.weightKg} kg</div><div class="stat-lbl">Thực phẩm chuyển hướng (~${impact.co2SavedKg} kg CO₂e)</div></div>
      <div class="stat-tile"><div class="stat-val">${impact.storesExplored} / ${impact.unlockedBadges}</div><div class="stat-lbl">Cửa hàng khám phá / Huy hiệu</div></div>
    </div>

    <div class="card">
      <h3>🎯 ${esc(impact.monthlyChallenge.title)}</h3>
      <div class="progress-bar"><div class="progress-fill" style="width:${impact.monthlyChallenge.percent}%"></div></div>
      <div class="small-note muted">Tiến độ: <strong>${impact.monthlyChallenge.current}/${impact.monthlyChallenge.target} gói</strong> (${impact.monthlyChallenge.percent}%)</div>
    </div>

    <div class="card">
      <h3>🏅 Huy hiệu LOOP Impact</h3>
      <div class="badges-grid">
        ${impact.badges
          .map(
            (b) => `
          <div class="badge-card ${b.unlocked ? '' : 'locked'}">
            <div style="font-size:1.6rem">${b.icon}</div>
            <strong>${esc(b.name)}</strong>
            <div class="small-note muted">${esc(b.description)}</div>
            <div class="small-note">${b.unlocked ? '✅ Đã đạt' : '🔒 Chưa mở khóa'}</div>
          </div>`
          )
          .join('')}
      </div>
    </div>

    <div class="admin-grid">
      <div class="card">
        <h3>🏙️ Bảng xếp hạng theo Quận (Đà Nẵng)</h3>
        <table>
          <thead><tr><th>Quận</th><th>Gói đã cứu</th><th>Kg</th><th>Tiết kiệm</th></tr></thead>
          <tbody>
            ${impact.districtLeaderboard
              .map((d) => `<tr><td><strong>${esc(d.district)}</strong></td><td>${d.boxesRescued}</td><td>${d.weightKg} kg</td><td>${fmtVnd(d.savedVnd)}</td></tr>`)
              .join('')}
          </tbody>
        </table>
      </div>
      <div class="card">
        <h3>🌟 Top Food Rescuer Đà Nẵng</h3>
        <table>
          <thead><tr><th>Thành viên</th><th>Quận</th><th>Gói cứu</th><th>Tiết kiệm</th></tr></thead>
          <tbody>
            ${impact.userLeaderboard
              .map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.district)}</td><td>${u.boxesRescued}</td><td>${fmtVnd(u.savedVnd)}</td></tr>`)
              .join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

function switchRescuerTab(tab) {
  state.rescuerTab = tab;
  $$('[data-rescuer-tab]').forEach((b) => b.classList.toggle('active', b.dataset.rescuerTab === tab));
  $('#rescuer-tab-explore').classList.toggle('hidden', tab !== 'explore');
  $('#rescuer-tab-orders').classList.toggle('hidden', tab !== 'orders');
  $('#rescuer-tab-reviews').classList.toggle('hidden', tab !== 'reviews');
  $('#rescuer-tab-impact').classList.toggle('hidden', tab !== 'impact');
  if (tab === 'explore' && state.map) setTimeout(() => state.map.invalidateSize(), 100);
  if (tab === 'orders') loadMyOrders();
  if (tab === 'reviews') loadReviewsWorkspace();
  if (tab === 'impact') loadMyImpact();
}

/* ==================== REVIEWS, FEEDBACK & REPORTING ==================== */
const STAR_WORDS = { 1: '1/5 · Rất tệ', 2: '2/5 · Chưa tốt', 3: '3/5 · Bình thường', 4: '4/5 · Hài lòng', 5: '5/5 · Tuyệt vời' };
const REPORT_STATUS_VI = { pending: 'Chờ xử lý', reviewing: 'Đang kiểm tra', resolved: 'Đã xử lý', dismissed: 'Đã đóng' };
const REPORT_SEV_VI = { low: 'Thấp', medium: 'Trung bình', high: 'Cao', urgent: 'Khẩn cấp' };
const FEEDBACK_STATUS_VI = { received: 'Đã tiếp nhận', reviewing: 'Đang xem xét', responded: 'Đã phản hồi' };
const FEEDBACK_CAT_VI = {
  experience: 'Trải nghiệm ứng dụng',
  feature: 'Đề xuất tính năng',
  store_service: 'Dịch vụ cửa hàng',
  community: 'Cộng đồng Đà Nẵng'
};

function switchCommunityPanel(panel) {
  state.commPanel = panel;
  $$('[data-comm-panel]').forEach((b) => {
    const active = b.dataset.commPanel === panel;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  $('#comm-panel-review').classList.toggle('hidden', panel !== 'review');
  $('#comm-panel-feedback').classList.toggle('hidden', panel !== 'feedback');
  $('#comm-panel-report').classList.toggle('hidden', panel !== 'report');
}

function setStarRating(groupId, valInputId, textId, score) {
  const val = Math.max(1, Math.min(5, Number(score || 5)));
  const hidden = document.getElementById(valInputId);
  const word = document.getElementById(textId);
  if (hidden) hidden.value = String(val);
  if (word) word.textContent = STAR_WORDS[val] || `${val}/5`;
  document.querySelectorAll(`#${groupId} .star-btn`).forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.star) <= val);
  });
}

function populateReportTargets(type, preselectId = null) {
  const sel = $('#repTargetId');
  if (!sel) return;
  const list =
    type === 'box'
      ? state.reportTargets.boxes || []
      : type === 'store'
      ? state.reportTargets.stores || []
      : state.reportTargets.users || [];

  if (list.length === 0) {
    sel.innerHTML = '<option value="">Không có dữ liệu đối tượng</option>';
    return;
  }

  sel.innerHTML = list
    .map((item) => {
      const label =
        type === 'box'
          ? `${item.title} (${item.storeName})`
          : type === 'store'
          ? `${item.name} · ${item.district}`
          : `${item.name} (${item.role === 'store' ? 'Cửa hàng' : 'Người mua'} · ${item.district})`;
      return `<option value="${item.id}" ${preselectId && Number(preselectId) === item.id ? 'selected' : ''}>${esc(label)}</option>`;
    })
    .join('');
}

async function openReviewForOrder(orderId) {
  await switchRescuerTab('reviews');
  switchCommunityPanel('review');
  const sel = $('#revOrderId');
  if (sel) sel.value = String(orderId);
  $$('.pending-order-chip').forEach((c) => c.classList.toggle('active', Number(c.dataset.pickReviewOrder) === orderId));
  $('#revComment')?.focus();
}

async function openReportForTarget(targetType, targetId, orderId = '') {
  if (state.activeView !== 'rescuer') {
    await switchView('rescuer');
  }
  await switchRescuerTab('reviews');
  switchCommunityPanel('report');
  $('#repTargetType').value = targetType;
  $$('[data-rep-type]').forEach((b) => b.classList.toggle('active', b.dataset.repType === targetType));
  populateReportTargets(targetType, targetId);
  $('#repOrderId').value = orderId ? String(orderId) : '';
  $('#repDescription')?.focus();
}

function renderReviewCardHtml(r, { allowReply = false } = {}) {
  const tags = Array.isArray(r.tags) ? r.tags : [];
  return `
    <article class="review-card">
      <div class="review-card-head">
        <div>
          <strong>${esc(r.reviewerName || 'Người mua')}</strong>
          <span class="muted small-note"> · ${esc(r.storeName || '')}</span>
          <div class="small-note muted" style="margin:2px 0 0">${esc(r.boxTitle || '')} ${r.orderCode ? `· <code>${esc(r.orderCode)}</code>` : ''}</div>
        </div>
        <span class="muted small-note" style="margin:0">${esc(fmtDateTime(r.createdAt))}</span>
      </div>
      <div class="review-stars-pair">
        <span class="score-chip">🤝 Người cho: ${'★'.repeat(r.providerRating)}${'☆'.repeat(5 - r.providerRating)} (${r.providerRating}/5)</span>
        <span class="score-chip">✨ Trải nghiệm nhận: ${'★'.repeat(r.pickupRating)}${'☆'.repeat(5 - r.pickupRating)} (${r.pickupRating}/5)</span>
      </div>
      ${
        tags.length
          ? `<div class="review-tags-row">${tags.map((t) => `<span class="mini-tag">${esc(t)}</span>`).join('')}</div>`
          : ''
      }
      ${r.comment ? `<p class="review-comment">${esc(r.comment)}</p>` : ''}
      ${
        r.storeReply
          ? `<div class="reply-bubble"><strong>💬 Phản hồi từ ${esc(r.storeName || 'Cửa hàng')}:</strong> ${esc(r.storeReply)}</div>`
          : allowReply
          ? `<form class="inline-form store-reply-form" data-reply-review="${r.id}" style="margin-top:10px">
              <input type="text" placeholder="Gửi lời cảm ơn hoặc phản hồi tới khách hàng..." required />
              <button type="submit" class="btn btn-outline btn-sm">Gửi phản hồi</button>
            </form>`
          : ''
      }
    </article>`;
}

async function loadReviewsWorkspace() {
  if (!state.token) return;
  try {
    const [mineRes, allRes, fbRes, repRes, targetsRes] = await Promise.all([
      api('/api/reviews/mine'),
      api('/api/reviews?limit=15'),
      api('/api/feedbacks/mine'),
      api('/api/reports/mine'),
      api('/api/reports/targets')
    ]);

    state.pendingReviewOrders = mineRes.pendingReviewOrders || [];
    state.reportTargets = targetsRes;
    $('#pendingReviewCount').textContent = state.pendingReviewOrders.length;

    const sum = allRes.summary || {};
    $('#commAvgProvider').textContent = sum.totalReviews ? `${Number(sum.avgProviderRating || 0).toFixed(1)}★` : '5.0★';
    $('#commAvgPickup').textContent = sum.totalReviews ? `${Number(sum.avgPickupRating || 0).toFixed(1)}★` : '5.0★';
    $('#commTotalReviews').textContent = sum.totalReviews || 0;

    // Pending orders selector + quick chips
    const pendingChips = $('#pendingOrdersReviewChips');
    const revOrderSel = $('#revOrderId');
    if (state.pendingReviewOrders.length === 0) {
      pendingChips.innerHTML = '<span class="muted small-note">Bạn đã đánh giá tất cả đơn hoàn thành! Hãy đặt & nhận thêm gói mới để đánh giá.</span>';
      revOrderSel.innerHTML = '<option value="">Chưa có đơn hoàn thành chờ đánh giá</option>';
    } else {
      pendingChips.innerHTML = state.pendingReviewOrders
        .map(
          (o, idx) =>
            `<button type="button" class="pending-order-chip ${idx === 0 ? 'active' : ''}" data-pick-review-order="${o.id}">⭐ ${esc(o.orderCode)} · ${esc(o.storeName)}</button>`
        )
        .join('');
      revOrderSel.innerHTML = state.pendingReviewOrders
        .map((o) => `<option value="${o.id}">${esc(o.orderCode)} — ${esc(o.boxTitle)} (${esc(o.storeName)})</option>`)
        .join('');

      $$('[data-pick-review-order]').forEach((chip) => {
        chip.addEventListener('click', () => {
          revOrderSel.value = chip.dataset.pickReviewOrder;
          $$('[data-pick-review-order]').forEach((c) => c.classList.toggle('active', c === chip));
        });
      });
    }

    // My reviews & community reviews
    const myReviews = mineRes.reviews || [];
    $('#myReviewsList').innerHTML = myReviews.length
      ? myReviews.map((r) => renderReviewCardHtml(r)).join('')
      : '<p class="muted small-note">Bạn chưa gửi đánh giá nào.</p>';

    const commReviews = allRes.reviews || [];
    $('#communityReviewsList').innerHTML = commReviews.length
      ? commReviews.map((r) => renderReviewCardHtml(r)).join('')
      : '<p class="muted small-note">Chưa có đánh giá cộng đồng.</p>';

    // Feedback store dropdown + my feedbacks
    const fbStoreSel = $('#fbStoreId');
    if (fbStoreSel) {
      const currentVal = fbStoreSel.value;
      fbStoreSel.innerHTML =
        '<option value="">— Phản hồi chung cho nền tảng LOOP —</option>' +
        (targetsRes.stores || []).map((s) => `<option value="${s.id}">${esc(s.name)} (${esc(s.district)})</option>`).join('');
      if (currentVal) fbStoreSel.value = currentVal;
    }

    const feedbacks = fbRes.feedbacks || [];
    $('#myFeedbacksList').innerHTML = feedbacks.length
      ? feedbacks
          .map((f) => {
            const moodIcon = { love: '😍', happy: '🙂', improve: '🤔' }[f.mood] || '💬';
            return `
              <article class="review-card">
                <div class="review-card-head">
                  <div>
                    <strong>${moodIcon} ${esc(f.subject)}</strong>
                    <div class="small-note muted" style="margin:2px 0 0">
                      ${esc(FEEDBACK_CAT_VI[f.category] || f.category)} ${f.storeName ? `· 🏪 ${esc(f.storeName)}` : '· Nền tảng LOOP'}
                    </div>
                  </div>
                  <span class="status-pill fb-status-${esc(f.status)}">${esc(FEEDBACK_STATUS_VI[f.status] || f.status)}</span>
                </div>
                <p class="review-comment">${esc(f.message)}</p>
                ${
                  f.adminReply
                    ? `<div class="reply-bubble admin-reply"><strong>🛡️ Phản hồi từ LOOP Đà Nẵng:</strong> ${esc(f.adminReply)}</div>`
                    : ''
                }
              </article>`;
          })
          .join('')
      : '<p class="muted small-note">Bạn chưa gửi phản hồi nào.</p>';

    // Reports target dropdown + my reports
    const curType = $('#repTargetType')?.value || 'box';
    const curTarget = $('#repTargetId')?.value;
    populateReportTargets(curType, curTarget);

    const reports = repRes.reports || [];
    $('#myReportsList').innerHTML = reports.length
      ? reports
          .map(
            (r) => `
          <article class="review-card">
            <div class="review-card-head">
              <div>
                <strong>${r.targetType === 'box' ? '📦' : r.targetType === 'store' ? '🏪' : '👤'} ${esc(r.targetLabel)}</strong>
                <div class="small-note muted" style="margin:2px 0 0">${esc(r.reason)} · ${esc(fmtDateTime(r.createdAt))}</div>
              </div>
              <div style="display:flex;gap:6px;align-items:center">
                <span class="status-pill sev-${esc(r.severity)}">${esc(REPORT_SEV_VI[r.severity] || r.severity)}</span>
                <span class="status-pill rep-status-${esc(r.status)}">${esc(REPORT_STATUS_VI[r.status] || r.status)}</span>
              </div>
            </div>
            <p class="review-comment">${esc(r.description)}</p>
            ${
              r.resolutionNote
                ? `<div class="reply-bubble admin-reply"><strong>🛡️ Kết quả xử lý:</strong> ${esc(r.resolutionNote)}</div>`
                : ''
            }
          </article>`
          )
          .join('')
      : '<p class="muted small-note">Bạn chưa gửi báo cáo vi phạm nào.</p>';
  } catch (err) {
    toast(err.message, true);
  }
}

/* ==================== VIEW 2: STORE ==================== */
async function loadStoreWorkspace(selectedId) {
  const url = selectedId ? `/api/store/dashboard?storeId=${selectedId}` : '/api/store/dashboard';
  const data = await api(url);
  const sel = $('#storeSelector');
  sel.innerHTML = data.stores.map((s) => `<option value="${s.id}" ${s.id === data.activeStore?.id ? 'selected' : ''}>${esc(s.name)} (${s.verified ? 'Đã duyệt' : 'Chờ duyệt'})</option>`).join('');

  if (!data.activeStore) {
    $('#activeStoreTitle').textContent = 'Bạn chưa có cửa hàng nào';
    $('#activeStoreMeta').textContent = 'Nhấn "+ Đăng ký cửa hàng mới" để bắt đầu.';
    return;
  }

  $('#activeStoreTitle').textContent = data.activeStore.name;
  $('#activeStoreMeta').textContent = `${data.activeStore.address} · ${data.activeStore.verified ? '✅ Đã xác minh' : '⏳ Chờ Admin duyệt'}`;

  // Store Orders Pipeline
  state.storeOrders = data.orders || [];
  renderStoreOrders();
  await loadStoreReviews(data.activeStore.id);

  // Store Boxes
  const boxesEl = $('#storeBoxesList');
  boxesEl.innerHTML =
    data.boxes.length === 0
      ? '<p class="muted small-note">Chưa đăng gói thực phẩm nào.</p>'
      : data.boxes
          .map(
            (b) => `
          <div class="compact-item">
            <div>
              <strong>${esc(b.title)}</strong><br>
              <span class="muted">${esc(b.category)} · ${fmtVnd(b.rescuePrice)} · Còn ${b.quantityLeft}/${b.quantityTotal} · ${esc(b.pickupStart)}–${esc(b.pickupEnd)}</span>
            </div>
            <button class="btn btn-outline btn-sm" data-toggle-box="${b.id}" data-next-status="${b.status === 'active' ? 'paused' : 'active'}">
              ${b.status === 'active' ? 'Tạm ẩn' : 'Mở lại'}
            </button>
          </div>`
          )
          .join('');

  $$('[data-toggle-box]').forEach((b) => {
    b.addEventListener('click', async () => {
      await api(`/api/store/boxes/${b.dataset.toggleBox}`, {
        method: 'PATCH',
        body: { status: b.dataset.nextStatus }
      });
      toast('Đã cập nhật trạng thái gói.');
      loadStoreWorkspace($('#storeSelector').value);
    });
  });

  // Business Intelligence
  const m = data.metrics;
  $('#storeBiMetrics').innerHTML = `
    <div class="stat-tile"><div class="stat-val">${m.soldUnits}/${m.totalPostedUnits}</div><div class="stat-lbl">Đã bán (${m.sellThroughRate}%)</div></div>
    <div class="stat-tile"><div class="stat-val">${fmtVnd(m.recoveredVnd)}</div><div class="stat-lbl">Doanh thu thu hồi</div></div>
    <div class="stat-tile"><div class="stat-val">${m.divertedKg} kg</div><div class="stat-lbl">Thực phẩm cứu được</div></div>
  `;

  const maxBooked = Math.max(1, ...m.byCategory.map((c) => c.booked));
  $('#storeBiCharts').innerHTML = `
    <strong style="font-size:0.84rem">Hiệu quả theo loại gói &amp; khung giờ cao điểm (${esc(m.peakWindow || 'Chưa có')})</strong>
    <div style="margin-top:8px">
      ${m.byCategory
        .map(
          (c) => `
        <div class="bar-row">
          <span>${esc(c.category)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.booked / maxBooked) * 100)}%"></div></div>
          <span>${c.booked}/${c.posted}</span>
        </div>`
        )
        .join('')}
    </div>`;
}

async function verifyQrCode(code) {
  try {
    const res = await api('/api/store/orders/verify-qr', {
      method: 'POST',
      body: { code }
    });
    toast(`Đã xác nhận giao đơn ${res.order.orderCode}! ${res.warehouseSynced ? '(Đã đồng bộ Synapse Warehouse)' : ''}`);
    $('#verifyQrInput').value = '';
    await loadStoreWorkspace($('#storeSelector').value);
  } catch (err) {
    toast(err.message, true);
  }
}

function renderStoreOrders() {
  const ordersEl = $('#storeOrdersList');
  if (!ordersEl) return;
  const filtered = state.storeOrders.filter((o) => {
    if (state.storeOrderFilter === 'all') return true;
    return getOrderUi(o.status).key === state.storeOrderFilter;
  });

  if (state.storeOrders.length === 0) {
    ordersEl.innerHTML = '<p class="muted small-note">Chưa có đơn hàng nào.</p>';
    return;
  }
  if (filtered.length === 0) {
    ordersEl.innerHTML = '<p class="muted small-note">Không có đơn hàng nào ở trạng thái này.</p>';
    return;
  }

  const nextStepByKey = {
    pending: { status: 'confirmed', label: '✓ Xác nhận', cls: 'btn-primary' },
    confirmed: { status: 'preparing', label: '🥣 Chuẩn bị', cls: 'btn-primary' },
    preparing: { status: 'handed_over', label: '🤝 Bàn giao', cls: 'btn-secondary' },
    handed_over: { status: 'completed', label: '🎉 Hoàn thành', cls: 'btn-secondary' }
  };

  ordersEl.innerHTML = filtered
    .map((o) => {
      const ui = getOrderUi(o.status);
      const nextStep = nextStepByKey[ui.key];
      const canCancel = ['pending', 'confirmed', 'preparing'].includes(ui.key);
      return `
        <div class="store-order-item">
          <div class="store-order-main">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <code>${esc(o.orderCode)}</code>
              <span class="status-pill status-${esc(ui.key)}">${ui.icon} ${esc(ui.label)}</span>
              <span class="muted small-note" style="margin:0">${esc(fmtDateTime(o.createdAt))}</span>
            </div>
            <div style="font-weight:700;margin-top:4px">${esc(o.boxTitle)}</div>
            <div class="muted small-note" style="margin:2px 0 0">
              👤 ${esc(o.customerName)} · SL: ${o.quantity} · ${fmtVnd(o.totalVnd)} · 🕒 ${esc(o.pickupWindow)}
            </div>
          </div>
          <div class="store-order-actions">
            ${
              nextStep
                ? `<button type="button" class="btn ${nextStep.cls} btn-sm" data-store-order-id="${o.id}" data-next-order-status="${nextStep.status}">${nextStep.label}</button>`
                : ''
            }
            ${
              canCancel
                ? `<button type="button" class="btn btn-danger-soft btn-sm" data-store-cancel-id="${o.id}">Hủy</button>`
                : ''
            }
          </div>
        </div>`;
    })
    .join('');

  $$('[data-store-order-id]').forEach((btn) => {
    btn.addEventListener('click', () =>
      updateStoreOrderStatus(Number(btn.dataset.storeOrderId), btn.dataset.nextOrderStatus)
    );
  });

  $$('[data-store-cancel-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const reason = window.prompt('Lý do cửa hàng hủy đơn:', 'Hết nguyên liệu / cửa hàng đóng cửa sớm');
      if (reason === null) return;
      updateStoreOrderStatus(Number(btn.dataset.storeCancelId), 'cancelled', reason);
    });
  });
}

async function updateStoreOrderStatus(orderId, status, cancelReason = '') {
  try {
    const res = await api(`/api/store/orders/${orderId}/status`, {
      method: 'PATCH',
      body: { status, cancelReason }
    });
    const ui = getOrderUi(res.order.status);
    toast(`Đơn ${res.order.orderCode} → ${ui.label}`);
    await loadStoreWorkspace($('#storeSelector').value);
  } catch (err) {
    toast(err.message, true);
  }
}

async function loadStoreReviews(storeId) {
  try {
    const { reviews, summary } = await api(`/api/store/reviews?storeId=${storeId}`);
    const badge = $('#storeReviewScoreBadge');
    if (badge) {
      badge.textContent = summary.totalReviews
        ? `Người cho ${summary.avgProviderRating}★ · Trải nghiệm ${summary.avgPickupRating}★ (${summary.totalReviews})`
        : 'Chưa có đánh giá';
    }
    const list = $('#storeReviewsList');
    if (!list) return;
    list.innerHTML = reviews.length
      ? reviews.map((r) => renderReviewCardHtml(r, { allowReply: true })).join('')
      : '<p class="muted small-note">Chưa có đánh giá nào từ khách hàng cho cửa hàng này.</p>';

    $$('.store-reply-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const revId = Number(form.dataset.replyReview);
        const reply = form.querySelector('input')?.value || '';
        try {
          await api(`/api/reviews/${revId}/reply`, { method: 'POST', body: { reply } });
          toast('Đã gửi lời phản hồi tới khách hàng!');
          await loadStoreReviews(storeId);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  } catch {}
}

/* ==================== VIEW 3: ADMIN ==================== */
async function loadAdminWorkspace() {
  const [overview, storesRes, ordersRes] = await Promise.all([
    api('/api/admin/overview'),
    api('/api/admin/stores'),
    api('/api/admin/orders')
  ]);

  const t = overview.totals;
  $('#adminTotalsGrid').innerHTML = `
    <div class="stat-tile"><div class="stat-val">${t.verifiedStores} <small class="muted">(+${t.pendingStores} chờ)</small></div><div class="stat-lbl">Cửa hàng Đà Nẵng</div></div>
    <div class="stat-tile"><div class="stat-val">${t.totalBoxesRescued}</div><div class="stat-lbl">Tổng gói đã cứu</div></div>
    <div class="stat-tile"><div class="stat-val">${t.totalWeightKg} kg</div><div class="stat-lbl">Thực phẩm không bị bỏ đi</div></div>
    <div class="stat-tile"><div class="stat-val">${fmtVnd(t.totalSavedVnd)}</div><div class="stat-lbl">Giá trị tiết kiệm</div></div>
  `;

  // SynapseOne status
  const sv = overview.synapse.services || {};
  $('#synapseStatusGrid').innerHTML = Object.entries(sv)
    .map(
      ([k, v]) => `
    <div class="synapse-item">
      <strong>${esc(k)}</strong>: ${v.ok ? '🟢 Hoạt động' : '🟡 Fallback'} <span class="muted">(${v.latencyMs ?? 0}ms)</span>
    </div>`
    )
    .join('') || '<div class="synapse-item">Chưa cấu hình API Key</div>';

  // District bars
  const maxD = Math.max(1, ...overview.byDistrict.map((d) => d.boxesRescued));
  $('#adminDistrictChart').innerHTML = overview.byDistrict
    .map(
      (d) => `
    <div class="bar-row">
      <span>${esc(d.district)}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.round((d.boxesRescued / maxD) * 100)}%"></div></div>
      <span>${d.boxesRescued} gói</span>
    </div>`
    )
    .join('');

  // Stores verification table
  $('#adminStoresTable').innerHTML = `
    <table>
      <thead><tr><th>Cửa hàng</th><th>Quận</th><th>Loại</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>
        ${storesRes.stores
          .map(
            (s) => `
          <tr>
            <td><strong>${esc(s.name)}</strong><br><span class="muted small-note">${esc(s.address)}</span></td>
            <td>${esc(s.district)}</td>
            <td>${esc(s.category)}</td>
            <td>${s.verified ? '<span class="status-pill status-picked_up">Đã xác minh</span>' : '<span class="status-pill status-reserved">Chờ duyệt</span>'}</td>
            <td>
              <button class="btn ${s.verified ? 'btn-outline' : 'btn-primary'} btn-sm" data-verify-store="${s.id}" data-next-val="${s.verified ? 0 : 1}">
                ${s.verified ? 'Hủy duyệt' : 'Duyệt & Đồng bộ GIS'}
              </button>
            </td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;

  $$('[data-verify-store]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const r = await api(`/api/admin/stores/${btn.dataset.verifyStore}/verify`, {
        method: 'PATCH',
        body: { verified: btn.dataset.nextVal === '1' }
      });
      toast(`Đã cập nhật cửa hàng. ${r.geoSynced ? '(Đã đồng bộ SynapseBase PostGIS)' : ''}`);
      loadAdminWorkspace();
    });
  });

  // Campaigns
  $('#adminCampaignsList').innerHTML = overview.campaigns
    .map(
      (c) => `
    <div class="compact-item">
      <div><strong>${esc(c.title)}</strong> (${esc(c.district)})<br><span class="muted">${esc(c.description)} · Mục tiêu ${c.targetBoxes} gói</span></div>
      <span class="status-pill ${c.status === 'active' ? 'status-picked_up' : 'status-cancelled'}">${c.status}</span>
    </div>`
    )
    .join('');

  // Orders table
  $('#adminOrdersTable').innerHTML = `
    <table>
      <thead><tr><th>Mã đơn</th><th>Cửa hàng</th><th>Người mua</th><th>Giá trị</th><th>Trạng thái</th></tr></thead>
      <tbody>
        ${ordersRes.orders
          .slice(0, 15)
          .map((o) => {
            const ui = getOrderUi(o.status);
            return `
          <tr>
            <td><code>${esc(o.orderCode)}</code></td>
            <td>${esc(o.storeName)}</td>
            <td>${esc(o.customerName)}</td>
            <td>${fmtVnd(o.totalVnd)}</td>
            <td><span class="status-pill status-${esc(ui.key)}">${ui.icon} ${esc(ui.label)}</span></td>
          </tr>`;
          })
          .join('')}
      </tbody>
    </table>`;

  await loadAdminCommunity();
}

async function loadAdminCommunity() {
  try {
    const data = await api('/api/admin/community');
    $('#adminCommunityCounts').textContent = `${data.summary.pendingReports} báo cáo cần xử lý · ${data.summary.openFeedbacks} phản hồi mở`;

    $('#adminReportsList').innerHTML = data.reports.length
      ? data.reports
          .map(
            (r) => `
          <article class="review-card">
            <div class="review-card-head">
              <div>
                <strong>${r.targetType === 'box' ? '📦' : r.targetType === 'store' ? '🏪' : '👤'} ${esc(r.targetLabel)}</strong>
                <div class="small-note muted" style="margin:2px 0 0">Báo cáo bởi: ${esc(r.reporterName)} · ${esc(fmtDateTime(r.createdAt))}</div>
              </div>
              <div style="display:flex;gap:6px">
                <span class="status-pill sev-${esc(r.severity)}">${esc(REPORT_SEV_VI[r.severity] || r.severity)}</span>
                <span class="status-pill rep-status-${esc(r.status)}">${esc(REPORT_STATUS_VI[r.status] || r.status)}</span>
              </div>
            </div>
            <div class="small-note" style="margin-top:6px"><strong>Lý do:</strong> ${esc(r.reason)}</div>
            <p class="review-comment">${esc(r.description)}</p>
            ${r.resolutionNote ? `<div class="reply-bubble admin-reply"><strong>Ghi chú xử lý:</strong> ${esc(r.resolutionNote)}</div>` : ''}
            <div class="mod-actions-row">
              ${
                ['pending', 'reviewing'].includes(r.status)
                  ? `
                    <button type="button" class="btn btn-outline btn-sm" data-mod-report="${r.id}" data-mod-status="reviewing" data-mod-action="none">Đang kiểm tra</button>
                    <button type="button" class="btn btn-primary btn-sm" data-mod-report="${r.id}" data-mod-status="resolved" data-mod-action="${r.targetType === 'box' ? 'pause_box' : r.targetType === 'store' ? 'unverify_store' : 'none'}">
                      ${r.targetType === 'box' ? 'Xử lý & Tạm ẩn gói' : r.targetType === 'store' ? 'Xử lý & Gỡ xác minh' : 'Đánh dấu đã xử lý'}
                    </button>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-mod-report="${r.id}" data-mod-status="dismissed" data-mod-action="none">Bỏ qua</button>
                  `
                  : ''
              }
            </div>
          </article>`
          )
          .join('')
      : '<p class="muted small-note">Chưa có báo cáo nào.</p>';

    $$('[data-mod-report]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.modReport);
        const status = btn.dataset.modStatus;
        const moderationAction = btn.dataset.modAction;
        const note = window.prompt('Nhập ghi chú kết quả xử lý (gửi thông báo tới người báo cáo):', 'Admin đã kiểm tra và cập nhật trạng thái xử lý.');
        if (note === null) return;
        try {
          await api(`/api/admin/reports/${id}`, {
            method: 'PATCH',
            body: { status, resolutionNote: note, moderationAction }
          });
          toast('Đã cập nhật trạng thái xử lý báo cáo!');
          await loadAdminWorkspace();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });

    $('#adminFeedbacksList').innerHTML = data.feedbacks.length
      ? data.feedbacks
          .map(
            (f) => `
          <article class="review-card">
            <div class="review-card-head">
              <div>
                <strong>${esc(f.subject)}</strong>
                <div class="small-note muted" style="margin:2px 0 0">${esc(f.authorName)} (${esc(f.authorRole)}) · ${esc(FEEDBACK_CAT_VI[f.category] || f.category)}</div>
              </div>
              <span class="status-pill fb-status-${esc(f.status)}">${esc(FEEDBACK_STATUS_VI[f.status] || f.status)}</span>
            </div>
            <p class="review-comment">${esc(f.message)}</p>
            ${
              f.adminReply
                ? `<div class="reply-bubble admin-reply"><strong>Đã phản hồi:</strong> ${esc(f.adminReply)}</div>`
                : `<form class="inline-form admin-fb-reply-form" data-reply-fb="${f.id}" style="margin-top:10px">
                    <input type="text" placeholder="Nhập phản hồi gửi lại người dùng..." required />
                    <button type="submit" class="btn btn-primary btn-sm">Trả lời</button>
                  </form>`
            }
          </article>`
          )
          .join('')
      : '<p class="muted small-note">Chưa có phản hồi cộng đồng.</p>';

    $$('.admin-fb-reply-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fbId = Number(form.dataset.replyFb);
        const adminReply = form.querySelector('input')?.value || '';
        try {
          await api(`/api/admin/feedbacks/${fbId}`, {
            method: 'PATCH',
            body: { status: 'responded', adminReply }
          });
          toast('Đã gửi phản hồi tới người dùng!');
          await loadAdminCommunity();
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  } catch {}
}

/* ==================== EVENT WIRING ==================== */
function bindEvents() {
  $$('.tab-btn').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  $$('[data-demo-role]').forEach((btn) => btn.addEventListener('click', () => demoLogin(btn.dataset.demoRole, true)));
  $$('[data-rescuer-tab]').forEach((btn) => btn.addEventListener('click', () => switchRescuerTab(btn.dataset.rescuerTab)));

  $('#openSmartMatchBtn').addEventListener('click', () => $('#smartMatchPanel').classList.remove('hidden'));
  $('#closeSmartMatchBtn').addEventListener('click', () => $('#smartMatchPanel').classList.add('hidden'));
  $('#scrollToImpactBtn').addEventListener('click', () => switchRescuerTab('impact'));

  // Smart Match form submit
  $('#smartMatchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const [coords, areaName] = $('#smAreaPreset').value.split('|');
    const [lat, lng] = coords.split(',').map(Number);
    const preferredCategories = $$('#smCategoriesGroup input:checked').map((i) => i.value);
    const dietaryTags = $$('#smDietaryGroup input:checked').map((i) => i.value);
    const excludedKeywords = $('#smExcluded').value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      await api('/api/smart-match/profile', {
        method: 'PUT',
        body: {
          areaName,
          lat,
          lng,
          budgetVnd: Number($('#smBudget').value),
          maxDistanceKm: Number($('#smMaxDist').value),
          pickupStart: $('#smPickupStart').value,
          pickupEnd: $('#smPickupEnd').value,
          preferredCategories,
          excludedKeywords,
          dietaryTags
        }
      });
      toast('Đã cập nhật hồ sơ LOOP Smart Match!');
      await loadSmartMatchProfile();
      await loadStoresAndBoxes();
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Filters
  ['#filterSearch', '#filterCategory', '#filterDistrict', '#filterMaxPrice', '#filterSort'].forEach((id) => {
    $(id).addEventListener('input', loadStoresAndBoxes);
    $(id).addEventListener('change', loadStoresAndBoxes);
  });

  // Order Tracking Filters & Search
  $$('[data-order-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.orderFilter = btn.dataset.orderFilter;
      $$('[data-order-filter]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      renderMyOrders();
    });
  });
  $('#orderSearchInput')?.addEventListener('input', (e) => {
    state.orderSearch = e.target.value || '';
    renderMyOrders();
  });
  $('#refreshOrdersBtn')?.addEventListener('click', async () => {
    await loadMyOrders();
    toast('Đã cập nhật trạng thái đơn hàng mới nhất.');
  });

  // Store Order Filters
  $$('[data-store-order-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.storeOrderFilter = btn.dataset.storeOrderFilter;
      $$('[data-store-order-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderStoreOrders();
    });
  });

  // Reviews, Feedback & Reports Controls
  $$('[data-comm-panel]').forEach((btn) => {
    btn.addEventListener('click', () => switchCommunityPanel(btn.dataset.commPanel));
  });

  $$('#revProviderStars .star-btn').forEach((btn) => {
    btn.addEventListener('click', () => setStarRating('revProviderStars', 'revProviderVal', 'revProviderText', btn.dataset.star));
  });
  $$('#revPickupStars .star-btn').forEach((btn) => {
    btn.addEventListener('click', () => setStarRating('revPickupStars', 'revPickupVal', 'revPickupText', btn.dataset.star));
  });
  $$('#revTagPicker .tag-chip').forEach((chip) => {
    chip.addEventListener('click', () => chip.classList.toggle('active'));
  });
  $$('#fbMoodPicker .mood-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('#fbMoodVal').value = btn.dataset.mood;
      $$('#fbMoodPicker .mood-btn').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });
  $$('[data-rep-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.dataset.repType;
      $('#repTargetType').value = t;
      $$('[data-rep-type]').forEach((b) => b.classList.toggle('active', b === btn));
      populateReportTargets(t);
    });
  });
  $('#repReasonPreset')?.addEventListener('change', (e) => {
    $('#repCustomReasonWrap').classList.toggle('hidden', e.target.value !== 'other');
  });

  $('#reviewSubmitForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const orderId = Number($('#revOrderId').value);
    if (!orderId) {
      toast('Chưa có đơn hàng hoàn thành để đánh giá.', true);
      return;
    }
    const tags = $$('#revTagPicker .tag-chip.active').map((c) => c.dataset.tag);
    try {
      await api('/api/reviews', {
        method: 'POST',
        body: {
          orderId,
          providerRating: Number($('#revProviderVal').value),
          pickupRating: Number($('#revPickupVal').value),
          tags,
          comment: $('#revComment').value
        }
      });
      toast('Cảm ơn bạn đã gửi đánh giá! Uy tín cửa hàng đã được cập nhật.');
      $('#revComment').value = '';
      $$('#revTagPicker .tag-chip').forEach((c) => c.classList.remove('active'));
      setStarRating('revProviderStars', 'revProviderVal', 'revProviderText', 5);
      setStarRating('revPickupStars', 'revPickupVal', 'revPickupText', 5);
      await Promise.all([loadReviewsWorkspace(), loadMyOrders(), loadStoresAndBoxes()]);
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#feedbackSubmitForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/feedbacks', {
        method: 'POST',
        body: {
          category: $('#fbCategory').value,
          mood: $('#fbMoodVal').value,
          storeId: $('#fbStoreId').value ? Number($('#fbStoreId').value) : null,
          subject: $('#fbSubject').value,
          message: $('#fbMessage').value
        }
      });
      toast('Đã gửi phản hồi thành công! Đội ngũ LOOP sẽ xem xét sớm nhất.');
      $('#fbSubject').value = '';
      $('#fbMessage').value = '';
      await loadReviewsWorkspace();
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#reportSubmitForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const preset = $('#repReasonPreset').value;
    const reason = preset === 'other' ? $('#repCustomReason').value.trim() : preset;
    if (!reason) {
      toast('Vui lòng nhập lý do báo cáo cụ thể.', true);
      return;
    }
    try {
      await api('/api/reports', {
        method: 'POST',
        body: {
          targetType: $('#repTargetType').value,
          targetId: Number($('#repTargetId').value),
          severity: $('#repSeverity').value,
          reason,
          description: $('#repDescription').value,
          orderId: $('#repOrderId').value ? Number($('#repOrderId').value) : null
        }
      });
      toast('Đã gửi báo cáo kiểm duyệt! Quản trị viên đã nhận được thông báo.');
      $('#repDescription').value = '';
      $('#repCustomReason').value = '';
      $('#repOrderId').value = '';
      await loadReviewsWorkspace();
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Notifications drawer
  $('#notifToggleBtn').addEventListener('click', () => $('#notifDrawer').classList.toggle('hidden'));
  $('#closeNotifBtn').addEventListener('click', () => $('#notifDrawer').classList.add('hidden'));

  // Modals
  $('#closeBoxModalBtn').addEventListener('click', () => $('#boxModal').classList.add('hidden'));
  $('#authModalBtn').addEventListener('click', () => $('#authModal').classList.remove('hidden'));
  $('#closeAuthModalBtn').addEventListener('click', () => $('#authModal').classList.add('hidden'));

  $$('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.authTab;
      $$('[data-auth-tab]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      $('#loginForm').classList.toggle('hidden', mode !== 'login');
      $('#registerForm').classList.toggle('hidden', mode !== 'register');
    });
  });

  $$('[data-toggle-pwd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById(btn.dataset.togglePwd);
      if (!inp) return;
      const isPwd = inp.type === 'password';
      inp.type = isPwd ? 'text' : 'password';
      btn.textContent = isPwd ? '🙈' : '👁️';
    });
  });

  $$('[data-quick-email]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const loginTab = document.querySelector('[data-auth-tab="login"]');
      if (loginTab) loginTab.click();
      $('#loginEmail').value = btn.dataset.quickEmail;
      $('#loginPassword').value = 'loop2026';
      toast(`Đã điền tài khoản mẫu: ${btn.dataset.quickEmail}`);
    });
  });

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: { email: $('#loginEmail').value, password: $('#loginPassword').value }
      });
      state.token = data.token;
      state.user = data.user;
      localStorage.setItem('loop_token', state.token);
      updateUserHeader();
      $('#authModal').classList.add('hidden');
      toast(`Xin chào ${data.user.name}!`);
      await switchView(data.user.role);
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: {
          name: $('#regName').value,
          email: $('#regEmail').value,
          password: $('#regPassword').value,
          role: $('#regRole').value,
          district: $('#regDistrict').value
        }
      });
      state.token = data.token;
      state.user = data.user;
      localStorage.setItem('loop_token', state.token);
      updateUserHeader();
      $('#authModal').classList.add('hidden');
      toast('Đăng ký thành công!');
      await switchView(data.user.role);
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Store selector & registration
  $('#storeSelector').addEventListener('change', () => loadStoreWorkspace($('#storeSelector').value));
  $('#registerStoreToggleBtn').addEventListener('click', () => $('#registerStoreCard').classList.toggle('hidden'));
  $('#registerStoreForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/store/register', {
        method: 'POST',
        body: {
          name: $('#regStoreName').value,
          category: $('#regStoreCat').value,
          district: $('#regStoreDistrict').value,
          address: $('#regStoreAddress').value,
          phone: $('#regStorePhone').value,
          description: $('#regStoreDesc').value
        }
      });
      toast(res.message);
      $('#registerStoreCard').classList.add('hidden');
      await loadStoreWorkspace();
    } catch (err) {
      toast(err.message, true);
    }
  });

  // LOOP AI sample chips & photo preview
  $$('[data-sample-img]').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.selectedSampleImg = chip.dataset.sampleImg;
      state.aiImageUrl = chip.dataset.sampleImg;
      $('#aiPreviewImg').src = chip.dataset.sampleImg;
      $('#aiHintText').value = chip.dataset.sampleHint;
      $('#aiPhotoInput').value = '';
    });
  });

  $('#aiPhotoInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) {
      $('#aiPreviewImg').src = URL.createObjectURL(file);
    }
  });

  // Step 2: LOOP AI Analyze
  $('#aiAnalyzeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#aiRunBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Đang gọi LOOP AI (SynapseOne)...';
    try {
      const fd = new FormData();
      const file = $('#aiPhotoInput').files?.[0];
      if (file) fd.append('photo', file);
      fd.append('storeId', $('#storeSelector').value || '');
      fd.append('hintText', $('#aiHintText').value);
      fd.append('originalPrice', $('#aiOriginalPrice').value);
      fd.append('quantity', $('#aiQuantity').value);
      fd.append('pickupEnd', $('#pubPickupEnd').value);
      fd.append('storageNote', $('#pubStorage').value);
      fd.append('allergens', $('#pubAllergens').value);
      fd.append('sampleImageUrl', state.selectedSampleImg);

      const { imageUrl, suggestion } = await api('/api/store/ai-generate', {
        method: 'POST',
        body: fd
      });

      state.aiImageUrl = imageUrl;
      state.aiGeneratedUsed = true;
      $('#pubTitle').value = suggestion.title;
      $('#pubCategory').value = suggestion.category;
      $('#pubDescription').value = suggestion.description;
      $('#pubOriginalPrice').value = suggestion.suggestedOriginalPrice;
      $('#pubRescuePrice').value = suggestion.suggestedPrice;
      $('#pubQuantity').value = $('#aiQuantity').value;
      if (suggestion.suggestedAllergens?.length) {
        $('#pubAllergens').value = suggestion.suggestedAllergens.join(', ');
      }

      const missingEl = $('#aiMissingAlert');
      if (suggestion.missingFields?.length) {
        missingEl.innerHTML = `<strong>Trường cần cửa hàng kiểm tra/bổ sung:</strong> ${esc(suggestion.missingFields.join(' · '))}`;
        missingEl.classList.remove('hidden');
      } else {
        missingEl.classList.add('hidden');
      }
      toast(`LOOP AI đã gợi ý gói (${suggestion.aiSource === 'synapseone-llm' ? 'SynapseOne LLM' : 'Rule Engine'})!`);
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '✨ Bước 2: LOOP AI phân tích & gợi ý gói';
    }
  });

  // Step 4: Publish Surprise Box
  $('#publishBoxForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/store/boxes', {
        method: 'POST',
        body: {
          storeId: Number($('#storeSelector').value),
          title: $('#pubTitle').value,
          category: $('#pubCategory').value,
          description: $('#pubDescription').value,
          originalPrice: Number($('#pubOriginalPrice').value),
          rescuePrice: Number($('#pubRescuePrice').value),
          quantityTotal: Number($('#pubQuantity').value),
          weightKg: Number($('#pubWeightKg').value),
          pickupStart: $('#pubPickupStart').value,
          pickupEnd: $('#pubPickupEnd').value,
          expiryNote: $('#pubExpiryNote').value,
          storageCondition: $('#pubStorage').value,
          allergens: $('#pubAllergens').value,
          imageUrl: state.aiImageUrl,
          aiGenerated: state.aiGeneratedUsed
        }
      });
      toast(`Đã đăng bán thành công! Gửi LOOP Match! đến ${res.matchedUsersCount} người dùng phù hợp.`);
      await loadStoreWorkspace($('#storeSelector').value);
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#verifyQrForm').addEventListener('submit', (e) => {
    e.preventDefault();
    verifyQrCode($('#verifyQrInput').value);
  });

  $('#biAssistantForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ansEl = $('#biAssistantAnswer');
    ansEl.classList.remove('hidden');
    ansEl.innerHTML = '⏳ Trợ lý LOOP BI đang phân tích dữ liệu giao dịch...';
    try {
      const { analysis } = await api('/api/store/bi/assistant', {
        method: 'POST',
        body: {
          storeId: Number($('#storeSelector').value),
          question: $('#biQuestionInput').value
        }
      });
      ansEl.innerHTML = `
        <div><strong>Phân tích (${esc(analysis.aiSource)}):</strong> ${esc(analysis.answer)}</div>
        <ul style="margin:8px 0 0;padding-left:18px">
          ${(analysis.insights || []).map((i) => `<li>${esc(i)}</li>`).join('')}
        </ul>`;
    } catch (err) {
      ansEl.textContent = err.message;
    }
  });

  $('#refreshSynapseBtn').addEventListener('click', loadAdminWorkspace);
  $('#adminCampaignForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/campaigns', {
        method: 'POST',
        body: {
          title: $('#campTitle').value,
          district: $('#campDistrict').value,
          targetBoxes: Number($('#campTarget').value),
          description: $('#campDesc').value
        }
      });
      toast('Đã tạo chiến dịch mới tại Đà Nẵng!');
      $('#campTitle').value = '';
      $('#campDesc').value = '';
      loadAdminWorkspace();
    } catch (err) {
      toast(err.message, true);
    }
  });
}

/* ==================== BOOT ==================== */
(async function boot() {
  bindEvents();
  await ensureSession();
  await loadRescuerWorkspace();
})();
