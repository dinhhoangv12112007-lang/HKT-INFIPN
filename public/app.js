const DANANG_FIXED_LOCATION = {
  lat: 16.0678,
  lng: 108.2208,
  label: 'TP. Đà Nẵng (Vị trí cố định)'
};

const state = {
  token: localStorage.getItem('loop_token') || '',
  user: null,
  demoAuthEnabled: true,
  regPhoneCountry: 'VN',
  activeView: 'home',
  activeNav: 'home',
  rescuerTab: 'explore',
  boxes: [],
  stores: [],
  orders: [],
  notifications: [],
  smartProfile: null,
  pendingPurchaseAction: null,
  selectedSampleImg: '/assets/bakery-box.svg',
  aiImageUrl: '/assets/bakery-box.svg',
  aiGeneratedUsed: false,
  map: null,
  mapLayerGroup: null,
  pdMap: null,
  userLocation: { ...DANANG_FIXED_LOCATION },
  vnGeoPromise: null,
  vnMapLayers: null,
  vnProvincesLayer: null,
  mapResizeObserver: null,
  storeMarkersById: new Map(),
  mapLabels: [],
  mapStreetLayer: null,
  mapInitialFitDone: false,
  homeBoxes: null,
  favorites: new Set(), // Set boxId được đồng bộ từ database
  favOnly: false,
  spinning: false,
  currentDetailBox: null,
  detailReturnView: 'rescuer',
  detailReturnTab: 'explore',
  detailReturnScrollY: 0,
  pushedDetailInSession: false,
  chatConversations: [],
  chatUnreadTotal: 0,
  activeChatId: null,
  chatMessagesByConv: new Map(),
  chatRealtimeUid: null,
  chatOptimisticMsgsByConv: new Map(),
  chatSse: null,
  chatPollTimer: null,
  chatPresenceTimer: null,
  chatPendingImageFile: null,
  chatPendingImagePreviewUrl: '',
  chatShowQuickReplies: true,
  chatSearchQuery: '',
  chatNetworkError: false,
  chatLoadingMsgs: false,
  chatFirstUnreadMsgId: null,
  chatDockOpen: false,
  chatTab: 'help',
  chatAdminActive: true,
  chatAdminPrefill: '',
  helpFilter: '',
  helpActiveId: null
};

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

/* ==================== HIỆU ỨNG TƯƠNG TÁC ==================== */
function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

// Chạy lại 1 class animation (gỡ, ép reflow, gắn lại; tự gỡ khi xong)
function replayAnimation(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

// Phiên 7B: bong bóng chat trồi 6px → 0 một lần khi mở cuộc trò chuyện (CSS `#chatMessagesList.chat-rise`).
// Gỡ class bằng hẹn giờ vì animationend của từng bong bóng nổi bọt lên list; polling vẽ lại sau đó không chạy lại hiệu ứng.
function riseChatMessages(listEl) {
  if (!listEl || prefersReducedMotion()) return;
  clearTimeout(listEl._riseTimer);
  listEl.classList.remove('chat-rise');
  void listEl.offsetWidth;
  listEl.classList.add('chat-rise');
  listEl._riseTimer = setTimeout(() => listEl.classList.remove('chat-rise'), 800);
}

// Chuyển cảnh tab/view: Phiên 7A dùng loopViewPopIn (trượt 12px + scale .992, 280ms, CSS cuối styles.css)
function animatePanel(el) {
  replayAnimation(el, 'panel-enter');
}

function bumpCartIcon() {
  replayAnimation($('#cartToggleBtn'), 'cart-bump');
}

// Đếm số tăng mượt từ giá trị đang hiển thị (lần đầu là 0) lên `to`
function animateCount(el, to, format, duration = 800) {
  if (!el) return;
  const target = Number(to) || 0;
  const from = Number(el.dataset.countVal) || 0;
  el.dataset.countVal = String(target);
  if (from === target || prefersReducedMotion()) {
    el.textContent = format(target);
    return;
  }
  const decimals = Math.min(2, (String(target).split('.')[1] || '').length);
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    const val = from + (target - from) * eased;
    el.textContent = format(p < 1 ? Number(val.toFixed(decimals)) : target);
    if (p < 1 && el.dataset.countVal === String(target)) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Pháo giấy ~35 mảnh xanh rừng / xanh lime / cam hoàng hôn, rơi trong 2s rồi tự dọn
function launchEcoConfetti(count = 35) {
  if (prefersReducedMotion()) return;
  const colors = ['#0F5132', '#84CC16', '#FF6B35', '#157347', '#A3E635', '#F97316'];
  const layer = document.createElement('div');
  layer.className = 'eco-confetti';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('i');
    const size = 6 + Math.random() * 6;
    const isStrip = Math.random() < 0.5;
    piece.style.left = `${Math.random() * 100}vw`;
    piece.style.width = `${size}px`;
    piece.style.height = `${isStrip ? size * 0.45 : size}px`;
    piece.style.background = colors[i % colors.length];
    piece.style.borderRadius = !isStrip && Math.random() < 0.4 ? '50%' : '2px';
    piece.style.setProperty('--dx', `${Math.round((Math.random() * 2 - 1) * 90)}px`);
    piece.style.setProperty('--rot', `${Math.round((Math.random() * 2 - 1) * 540)}deg`);
    piece.style.animationDelay = `${(Math.random() * 0.35).toFixed(2)}s`;
    piece.style.animationDuration = `${(1.3 + Math.random() * 0.35).toFixed(2)}s`;
    layer.appendChild(piece);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 2050);
}

/* ==================== YÊU THÍCH (Database API) ==================== */
function updateFavChip() {
  const chip = $('#favFilterChip');
  if (!chip) return;
  chip.setAttribute('aria-pressed', String(state.favOnly));
  $('#favChipCount').textContent = state.favorites.size;
}

function syncFavoriteButtonsUI(boxId, isFav) {
  const idStr = String(boxId);
  $$(`[data-fav-box="${idStr}"]`).forEach((btn) => {
    btn.classList.toggle('is-fav', isFav);
    btn.setAttribute('aria-pressed', String(isFav));
    btn.setAttribute('aria-label', isFav ? 'Bỏ thích Box này' : 'Lưu yêu thích Box này');
  });
  const pdFavBtn = $('#pdFavBtn');
  if (pdFavBtn && Number(pdFavBtn.dataset.boxId) === Number(boxId)) {
    pdFavBtn.classList.toggle('is-fav', isFav);
    pdFavBtn.setAttribute('aria-pressed', String(isFav));
    pdFavBtn.innerHTML = isFav ? '❤️ Đã yêu thích' : '🤍 Lưu yêu thích';
  }
}

async function loadFavoritesFromServer() {
  if (!state.token || !state.user) {
    state.favorites = new Set();
    updateFavChip();
    return;
  }
  try {
    const data = await api('/api/favorites');
    state.favorites = new Set((data.favoriteIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0));
    updateFavChip();
    state.favorites.forEach((id) => syncFavoriteButtonsUI(id, true));
  } catch (err) {
    if (err.status === 401) {
      state.favorites = new Set();
      updateFavChip();
    }
  }
}

async function toggleFavorite(boxId, btn) {
  const id = Number(boxId);
  if (!requireLoginForAction(id, 1, 'toggle_favorite')) return;
  const isFav = !state.favorites.has(id);
  try {
    if (isFav) {
      await api(`/api/favorites/${id}`, { method: 'POST' });
      state.favorites.add(id);
      toast('❤️ Đã lưu vào danh sách yêu thích!');
    } else {
      await api(`/api/favorites/${id}`, { method: 'DELETE' });
      state.favorites.delete(id);
      toast('Đã bỏ khỏi danh sách yêu thích.');
    }
    updateFavChip();
    syncFavoriteButtonsUI(id, isFav);
    if (isFav && btn) replayAnimation(btn, 'pop');
    if (state.currentDetailBox && Number(state.currentDetailBox.id) === id) {
      state.currentDetailBox.isFavorited = isFav;
    }
    if (state.favOnly && !isFav) {
      applyClientBoxFilters();
      renderBoxes();
    }
  } catch (err) {
    if (err.status === 401) {
      handleUnauthorizedSession('toggle_favorite', id, 1);
      return;
    }
    toast(err.message || 'Không thể cập nhật yêu thích.', true);
  }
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
    const err = new Error(data.error || `Lỗi ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* ==================== AUTH & ROLE SWITCHING ==================== */
function applyDemoAuthVisibility() {
  const show = Boolean(state.demoAuthEnabled);
  $$('.demo-strip, .auth-art-bottom, .auth-fill-row').forEach((el) => {
    el.classList.toggle('hidden', !show);
  });
}

function setDemoFabOpen(open) {
  const menu = $('#demoFabMenu');
  const toggle = $('#demoFabToggle');
  if (!menu || !toggle) return;
  menu.classList.toggle('hidden', !open);
  toggle.setAttribute('aria-expanded', String(open));
}

async function ensureSession() {
  try {
    const health = await api('/api/health');
    state.demoAuthEnabled = health.demoAuthEnabled !== false;
  } catch {
    state.demoAuthEnabled = true;
  }
  applyDemoAuthVisibility();

  if (state.token) {
    try {
      const data = await api('/api/auth/me');
      state.user = data.user;
      setFixedDanangLocation(false);
      updateUserHeader();
    } catch (err) {
      if (err.status === 401) {
        // Token hết hạn/không hợp lệ: về trạng thái khách
        state.token = '';
        state.user = null;
        localStorage.removeItem('loop_token');
        setFixedDanangLocation(false);
        updateUserHeader();
      }
      // Lỗi mạng/máy chủ tạm thời: giữ nguyên token, không đăng xuất
    }
    return;
  }
  // Chưa có token: hiển thị trạng thái khách để người dùng thấy rõ nút Đăng nhập / Đăng ký trên góc phải
  state.user = null;
  setFixedDanangLocation(false);
  updateUserHeader();
}

/* ---- Không gian theo vai trò: buyer (rescuer/khách) | provider (store) | admin ---- */
const SPACE_HOME_VIEW = { buyer: 'home', provider: 'store', admin: 'admin' };
// View mà mỗi không gian được phép mở (profile dùng chung)
const SPACE_VIEWS = {
  buyer: ['home', 'rescuer', 'product-detail', 'community', 'tier2-market'],
  provider: ['store'],
  admin: ['admin']
};
const SPACE_LABEL = { buyer: 'Không gian Người mua', provider: 'Kênh Đối tác Cửa hàng', admin: 'Trung tâm Quản trị' };
const ROLE_LABEL = { rescuer: 'Người mua', store: 'Đối tác Cửa hàng', admin: 'Quản trị viên' };

function roleToSpace(role) {
  if (role === 'store') return 'provider';
  if (role === 'admin') return 'admin';
  return 'buyer';
}

function currentSpace() {
  return roleToSpace(state.user?.role);
}

// Gắn body[data-space]; CSS ẩn mọi phần tử [data-spaces] không thuộc không gian hiện tại
function applyRoleSpace() {
  const space = currentSpace();
  document.body.dataset.space = space;
  if (space !== 'buyer') $('#cartDrawer')?.classList.add('hidden');
  $$('[data-demo-role]').forEach((b) => {
    b.classList.toggle('active', Boolean(state.user) && roleToSpace(b.dataset.demoRole) === space);
  });
}

// Đồng bộ trạng thái active của menu topbar theo view/tab đang mở
function syncSpaceNav() {
  const v = state.activeView;
  const setActive = (b, on) => {
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  };
  $$('[data-buyer-tab]').forEach((b) => setActive(b, v === 'rescuer' && b.dataset.buyerTab === (state.rescuerTab || 'explore')));
  $$('[data-provider-tab]').forEach((b) => setActive(b, v === 'store' && b.dataset.providerTab === (state.providerTab || 'boxes')));
  const adminTab = state.adminTab || 'overview';
  $$('[data-admin-home]').forEach((b) => setActive(b, v === 'admin' && adminTab === 'overview'));
  $$('[data-admin-tab]').forEach((b) => setActive(b, v === 'admin' && b.dataset.adminTab === adminTab));
}

// Panel trong Trung tâm Quản trị: overview (điều phối) | community (kiểm duyệt Cộng đồng)
const ADMIN_TAB_PATHS = { overview: '/admin', community: '/admin/cong-dong', livestock: '/admin/chan-nuoi' };
function switchAdminTab(tab, opts = {}) {
  state.adminTab = ADMIN_TAB_PATHS[tab] ? tab : 'overview';
  $$('[data-admin-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.adminPanel !== state.adminTab));
  syncSpaceNav();
  centerActiveNavTab($('[data-admin-tab]')?.closest('.role-tabs'));
  if (state.activeView === 'admin' && !opts.keepUrl) {
    const path = ADMIN_TAB_PATHS[state.adminTab];
    if (window.location.pathname !== path) {
      try { window.history.pushState({ view: 'admin', adminTab: state.adminTab }, '', path); } catch {}
    }
  }
  animatePanel($(`#admin-panel-${state.adminTab}`));
  if (state.adminTab === 'community') loadCmAdmin();
  if (state.adminTab === 'livestock') loadKybAdmin();
}

async function goAdminTab(tab) {
  state.adminTab = tab;
  if (state.activeView !== 'admin') {
    await switchView('admin');
    if (state.activeView !== 'admin') return;
  } else {
    switchAdminTab(tab);
  }
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

function switchProviderTab(tab) {
  state.providerTab = tab;
  $$('[data-provider-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.providerPanel !== tab));
  syncSpaceNav();
  animatePanel($(`#provider-panel-${tab}`));
}

async function goProviderTab(tab) {
  state.providerTab = tab;
  if (state.activeView !== 'store') {
    await switchView('store');
    if (state.activeView !== 'store') return;
  } else {
    switchProviderTab(tab);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function goBuyerTab(tab) {
  if (tab === 'explore') {
    await goHome();
    return;
  }
  if (state.activeView !== 'rescuer') await switchView('rescuer');
  if (state.activeView === 'rescuer') switchRescuerTab(tab);
}

/* ---- Cổng đăng nhập / đăng ký theo vai trò ---- */
const AUTH_PORTAL_NAME = { buyer: 'Người mua', provider: 'Đối tác Cửa hàng', admin: 'Quản trị viên' };
const AUTH_PORTAL_COPY = {
  buyer: {
    title: 'Chào mừng trở lại LOOP',
    sub: 'Đăng nhập để giải cứu Surprise Box và nhận hàng bằng mã QR tại Đà Nẵng.',
    submit: 'Đăng nhập Người mua',
    register: 'Đăng ký miễn phí ngay',
    regRole: 'rescuer'
  },
  provider: {
    title: 'Kênh Đối tác Cửa hàng',
    sub: 'Quản lý Surprise Box, đăng Box bằng AI và quét QR giao hàng cho khách.',
    submit: 'Vào Kênh Đối tác Cửa hàng',
    register: 'Đăng ký trở thành Đối tác',
    regRole: 'store'
  },
  admin: {
    title: 'Trung tâm Quản trị LOOP',
    sub: 'Chỉ dành cho tài khoản Quản trị viên hệ thống.',
    submit: 'Đăng nhập Quản trị',
    register: null,
    regRole: null
  }
};

function setRegisterRole(role) {
  const r = role === 'store' ? 'store' : 'rescuer';
  $('#regRole').value = r;
  $$('input[name="regRoleRadio"]').forEach((radio) => {
    radio.checked = radio.value === r;
    radio.closest('.role-choice-card')?.classList.toggle('selected', radio.checked);
  });
  const label = $('#registerSubmitLabel');
  if (label) label.textContent = r === 'store' ? 'Tạo tài khoản Đối tác Cửa hàng' : 'Tạo tài khoản Người mua';
  const note = $('#regRoleNote');
  if (note) {
    note.textContent =
      r === 'store'
        ? 'Sau khi tạo tài khoản, bạn vào Kênh Đối tác Cửa hàng để khai báo thông tin quán (chờ Admin duyệt) rồi đăng Surprise Box.'
        : 'Sau khi tạo tài khoản, bạn vào thẳng không gian mua sắm & giải cứu thực phẩm.';
  }
}

function setAuthPortal(portal) {
  const p = AUTH_PORTAL_COPY[portal] ? portal : 'buyer';
  const copy = AUTH_PORTAL_COPY[p];
  state.authPortal = p;
  $$('[data-auth-portal]').forEach((b) => {
    const on = b.dataset.authPortal === p;
    b.classList.toggle('active', on);
    b.setAttribute('aria-checked', String(on));
  });
  $('#loginPortalTitle').textContent = copy.title;
  $('#loginPortalSub').textContent = copy.sub;
  $('#loginSubmitLabel').textContent = copy.submit;
  $$('.fill-chip[data-portal]').forEach((c) => c.classList.toggle('hidden', c.dataset.portal !== p));
  $('#loginRegisterHint')?.classList.toggle('hidden', !copy.register);
  if (copy.register) $('#loginRegisterLink').textContent = copy.register;
  $('#authModal .auth-shell')?.setAttribute('data-portal', p);
  if (copy.regRole) setRegisterRole(copy.regRole);
}

// Nhận 'login' | 'register' hoặc { tab, portal }. Không truyền portal → theo không gian hiện tại (khách = buyer)
function openAuthModal(arg = 'login') {
  const opts = typeof arg === 'string' ? { tab: arg } : arg || {};
  const tab = opts.tab || 'login';
  setAuthPortal(opts.portal || currentSpace());
  setAuthTab(tab);
  showAuthError('');
  $('#authModal')?.classList.remove('hidden');
  requestAnimationFrame(() => {
    const focusEl = tab === 'register' ? $('#regName') : $('#loginEmail');
    focusEl?.focus();
  });
}

function requireAdminLogin() {
  toast('Chỉ tài khoản Quản trị viên mới có quyền truy cập khu vực này. Vui lòng đăng nhập bằng tài khoản Admin.', true);
  openAuthModal({ tab: 'login', portal: 'admin' });
}

function setFixedDanangLocation(focusMap = false) {
  state.userLocation = { ...DANANG_FIXED_LOCATION };
  if (focusMap && state.map) {
    applyMapPreset('danang', false);
    renderStoreMarkersOnMap(getFilteredMapStores());
  }
}

// Sau khi đăng nhập/đăng ký: đưa người dùng vào đúng không gian theo role thật của tài khoản
async function enterSpaceAfterAuth(user, greeting) {
  setFixedDanangLocation(true);
  const space = roleToSpace(user.role);
  toast(`${greeting} Chào mừng vào ${SPACE_LABEL[space]}.`);
  if (space !== 'buyer') {
    // Tài khoản Cửa hàng/Quản trị không mua hàng: bỏ thao tác mua dở của khách, vào thẳng không gian của mình
    state.pendingPurchaseAction = null;
    await switchView(SPACE_HOME_VIEW[space]);
    return;
  }
  await loadFavoritesFromServer();
  await loadCart();
  if (state.pendingPurchaseAction) {
    if (state.activeView !== 'product-detail') await switchView('rescuer');
    await restorePendingPurchaseAction();
  } else if (state.activeView === 'rescuer') {
    await loadRescuerWorkspace();
  } else if (state.activeView === 'community') {
    await loadCommunityView();
    runPendingCommunityAction();
  } else {
    await loadPublicStats();
  }
}

async function demoLogin(role, switchTab = true) {
  if (!state.demoAuthEnabled) return;
  const data = await api('/api/auth/demo-login', {
    method: 'POST',
    body: { role }
  });
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem('loop_token', state.token);
  setFixedDanangLocation(true);
  updateUserHeader();
  await loadFavoritesFromServer();
  if (switchTab) {
    const space = roleToSpace(data.user.role);
    await switchView(SPACE_HOME_VIEW[space]);
    await loadCart();
    toast(`Đã chuyển sang ${SPACE_LABEL[space]}: ${data.user.name}`);
    await restorePendingPurchaseAction();
  }
}

function createIdempotencyKey() {
  return (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function handleUnauthorizedSession(action, productId, quantity = 1) {
  state.token = '';
  state.user = null;
  localStorage.removeItem('loop_token');
  updateUserHeader();
  requireLoginForAction(productId, quantity, action);
}

function requireLoginForAction(productId, quantity, action) {
  if (state.token && state.user) return true;
  state.pendingPurchaseAction = { productId, quantity, action };
  $('#boxModal')?.classList.add('hidden');
  openAuthModal('login');
  const actionLabel = {
    toggle_favorite: 'lưu sản phẩm yêu thích',
    contact_seller: 'nhắn tin trao đổi với người bán',
    contact_store: 'nhắn tin trao đổi với người bán',
    open_chat_inbox: 'mở hộp thư tin nhắn',
    add_to_cart: 'thêm vào giỏ hàng',
    buy_now: 'nhận sản phẩm'
  }[action] || 'thực hiện thao tác này';
  toast(`Vui lòng đăng nhập để ${actionLabel}.`);
  return false;
}

async function restorePendingPurchaseAction() {
  const pending = state.pendingPurchaseAction;
  if (!pending || !state.token || !state.user) return;
  state.pendingPurchaseAction = null;
  if (currentSpace() !== 'buyer') {
    toast('Tài khoản Cửa hàng/Quản trị không mua hàng. Hãy đăng nhập tài khoản Người mua để tiếp tục đặt Box.', true);
    return;
  }
  const { productId, quantity, action } = pending;
  try {
    if (action === 'open_chat_inbox') {
      await openChatDock();
      return;
    }
    if (action === 'contact_store') {
      await contactSeller({ storeId: pending.storeId });
      return;
    }
    const { box } = await api(`/api/boxes/${productId}`);
    if (action === 'toggle_favorite') {
      await api(`/api/favorites/${box.id}`, { method: 'POST' });
      state.favorites.add(Number(box.id));
      updateFavChip();
      syncFavoriteButtonsUI(box.id, true);
      toast(`❤️ Đã lưu "${box.title}" vào danh sách yêu thích!`);
      return;
    }
    if (action === 'contact_seller') {
      await startProductChat(box);
      return;
    }
    if (!box || box.status !== 'active' || box.quantityLeft <= 0) {
      toast(`Sản phẩm "${box?.title || '#' + productId}" đã hết hàng hoặc ngừng bán.`, true);
      return;
    }
    if (box.quantityLeft < quantity) {
      toast(`Sản phẩm "${box.title}" chỉ còn ${box.quantityLeft} gói, không đủ ${quantity} gói bạn chọn.`, true);
      return;
    }
    if (action === 'add_to_cart') {
      await api('/api/cart/add', { method: 'POST', body: { boxId: box.id, quantity } });
      toast(`🛒 Đã thêm "${box.title}" vào giỏ hàng!`);
      bumpCartIcon();
      await loadCart();
    } else if (action === 'buy_now') {
      await openProductDetail(box.id, {
        initialQty: quantity,
        showBuyNow: true,
        skipHistory: state.activeView === 'product-detail'
      });
      toast('Đã khôi phục thao tác nhận sản phẩm. Vui lòng kiểm tra và xác nhận.');
    }
  } catch (err) {
    toast(err.message || 'Không thể khôi phục thao tác trước đó.', true);
  }
}

function renderAvatarEl(el, user, fallbackChar = '?') {
  if (!el) return;
  const initial = user ? (user.name || 'L').trim().charAt(0).toUpperCase() || 'L' : fallbackChar;
  el.textContent = '';
  if (user?.avatar) {
    const img = document.createElement('img');
    img.src = user.avatar;
    img.alt = user.name || 'Avatar';
    img.addEventListener('error', () => {
      el.textContent = initial;
    });
    el.appendChild(img);
    return;
  }
  el.textContent = initial;
}

function updateUserHeader() {
  applyRoleSpace();
  const avatarEl = $('#userAvatar');
  const caretEl = $('#userPillCaret');
  const userMenuWrap = $('#userMenuWrap');
  const guestBtns = $('#authGuestBtns');
  const dropdownEl = $('#userDropdown');
  const currentBar = $('#authCurrentBar');
  const currentText = $('#authCurrentUserText');
  if (!state.user) {
    if (userMenuWrap) userMenuWrap.classList.add('hidden');
    if (guestBtns) guestBtns.classList.remove('hidden');
    if (caretEl) caretEl.classList.add('hidden');
    if (dropdownEl) dropdownEl.classList.add('hidden');
    if (currentBar) currentBar.classList.add('hidden');
    syncChatDockAuthState();
    return;
  }
  const roleLabel = ROLE_LABEL[state.user.role] || state.user.role;
  const shortName = String(state.user.name || '').split('(')[0].trim() || state.user.name;
  $('#userNameLabel').textContent = shortName;
  renderAvatarEl(avatarEl, state.user, 'L');
  if (userMenuWrap) userMenuWrap.classList.remove('hidden');
  if (guestBtns) guestBtns.classList.add('hidden');
  if (caretEl) caretEl.classList.remove('hidden');
  if ($('#userDropdownName')) $('#userDropdownName').textContent = state.user.name;
  if ($('#userDropdownEmail')) $('#userDropdownEmail').textContent = state.user.email;
  if ($('#userDropdownRole')) $('#userDropdownRole').textContent = roleLabel;
  if (currentBar && currentText) {
    currentBar.classList.remove('hidden');
    currentText.textContent = `${state.user.name} · ${state.user.email} (${roleLabel})`;
  }
  syncChatDockAuthState();
  startChatRealtime();
}

function logoutUser() {
  closeChatRealtime();
  state.token = '';
  state.user = null;
  state.notifications = [];
  state.pendingPurchaseAction = null;
  state.favorites = new Set();
  state.favOnly = false;
  state.cart = { items: [], selectedTotal: 0, selectedSaved: 0, count: 0 };
  state.chatConversations = [];
  state.chatUnreadTotal = 0;
  state.activeChatId = null;
  state.chatMessagesByConv = new Map();
  state.chatOptimisticMsgsByConv = new Map();
  updateChatUnreadBadge(0);
  localStorage.removeItem('loop_token');
  setFixedDanangLocation(true);
  updateFavChip();
  $$('[data-fav-box]').forEach((btn) => {
    btn.classList.remove('is-fav');
    btn.setAttribute('aria-pressed', 'false');
  });
  if ($('#pdFavBtn')) {
    $('#pdFavBtn').classList.remove('is-fav');
    $('#pdFavBtn').setAttribute('aria-pressed', 'false');
    $('#pdFavBtn').innerHTML = '🤍 Lưu yêu thích';
  }
  const notifBadge = $('#notifBadge');
  if (notifBadge) {
    notifBadge.textContent = '0';
    notifBadge.classList.add('hidden');
  }
  const cartBadge = $('#cartBadge');
  if (cartBadge) {
    cartBadge.textContent = '0';
    cartBadge.classList.add('hidden');
  }
  const userDropdown = $('#userDropdown');
  if (userDropdown) userDropdown.classList.add('hidden');
  const userPill = $('#userPill');
  if (userPill) userPill.setAttribute('aria-expanded', 'false');
  updateUserHeader();
  // Xóa thông tin đăng nhập cũ (vd. admin) để không kẹt khi vào lại tài khoản khách/đối tác
  ['#loginEmail', '#loginPassword'].forEach((sel) => { const el = $(sel); if (el) el.value = ''; });
  setAuthPortal('buyer');
  setAuthTab('login');
  if (['profile', 'store', 'admin'].includes(state.activeView)) {
    navigateMainNav('home');
  } else if (state.activeView === 'community') {
    closeAllCommunityModals();
    loadCommunityView({ scope: 'feed' });
  }
  toast('Đã đăng xuất. Bạn có thể đăng nhập hoặc đăng ký tài khoản mới.');
}

function setAuthTab(mode) {
  $$('[data-auth-tab]').forEach((b) => {
    if (b.classList.contains('auth-seg-btn')) {
      b.classList.toggle('active', b.dataset.authTab === mode);
    }
  });
  $('#loginForm').classList.toggle('hidden', mode !== 'login');
  $('#registerForm').classList.toggle('hidden', mode !== 'register');
  showAuthError('');
}

function showAuthError(msg) {
  const banner = $('#authErrorBanner');
  if (!banner) return;
  if (!msg) {
    banner.classList.add('hidden');
    banner.textContent = '';
  } else {
    banner.textContent = msg;
    banner.classList.remove('hidden');
  }
}

function evaluatePasswordStrength(pw) {
  let score = 0;
  if (pw.length >= 6) score++;
  if (/[A-Z]/.test(pw) || /[0-9]/.test(pw)) score++;
  if (/[a-z]/.test(pw) && /[0-9]/.test(pw)) score++;
  if (pw.length >= 10 || /[^A-Za-z0-9]/.test(pw)) score++;
  if (pw.length > 0 && score === 0) score = 1;
  const labels = ['Chưa nhập', 'Yếu (nên ≥ 6 ký tự)', 'Trung bình', 'Tốt', 'Rất mạnh'];
  const bars = $('#pwStrengthBars');
  const txt = $('#pwStrengthText');
  if (bars && txt) {
    bars.className = `pw-strength-bars ${score > 0 ? `lvl-${score}` : ''}`;
    txt.textContent = `Độ mạnh mật khẩu: ${labels[score]}`;
  }
}

function initPhoneCountrySelector() {
  const lib = window.libphonenumber;
  const listEl = $('#phoneCountryList');
  const btnEl = $('#phoneCountryBtn');
  const menuEl = $('#phoneCountryMenu');
  const searchEl = $('#phoneCountrySearch');
  if (!lib || !listEl || !btnEl || !menuEl) return;

  let displayNames = null;
  try {
    displayNames = new Intl.DisplayNames(['vi'], { type: 'region' });
  } catch {
    displayNames = null;
  }

  const countries = lib.getCountries().map((code) => {
    let name = code;
    try {
      name = displayNames?.of(code) || code;
    } catch {
      name = code;
    }
    return {
      code,
      name,
      callingCode: `+${lib.getCountryCallingCode(code)}`
    };
  });

  countries.sort((a, b) => {
    if (a.code === 'VN') return -1;
    if (b.code === 'VN') return 1;
    return a.name.localeCompare(b.name, 'vi');
  });

  function selectCountry(c) {
    state.regPhoneCountry = c.code;
    const flagEl = $('#phoneCountryFlag');
    if (flagEl) flagEl.className = `fi fi-${c.code.toLowerCase()}`;
    const codeEl = $('#phoneCountryCode');
    if (codeEl) codeEl.textContent = c.callingCode;
    menuEl.classList.add('hidden');
    btnEl.setAttribute('aria-expanded', 'false');
    validateRegisterPhoneInstant(false);
  }

  function renderList(filter = '') {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? countries.filter((c) =>
          c.name.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          c.callingCode.includes(q)
        )
      : countries;

    listEl.innerHTML = filtered
      .map(
        (c) => `
        <button type="button" class="phone-country-item ${c.code === state.regPhoneCountry ? 'active' : ''}" data-country="${esc(c.code)}">
          <span class="fi fi-${esc(c.code.toLowerCase())}"></span>
          <span class="cname">${esc(c.name)}</span>
          <span class="ccode">${esc(c.callingCode)}</span>
        </button>`
      )
      .join('');

    listEl.querySelectorAll('.phone-country-item').forEach((item) => {
      item.addEventListener('click', () => {
        const found = countries.find((c) => c.code === item.dataset.country);
        if (found) selectCountry(found);
      });
    });
  }

  renderList('');

  btnEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const hidden = menuEl.classList.toggle('hidden');
    btnEl.setAttribute('aria-expanded', String(!hidden));
    if (!hidden && searchEl) {
      searchEl.value = '';
      renderList('');
      searchEl.focus();
    }
  });

  searchEl?.addEventListener('input', (e) => renderList(e.target.value));
}

function validateRegisterPhoneInstant(strict = false) {
  const input = $('#regPhone');
  const hint = $('#regPhoneHint');
  if (!input || !hint) return true;
  const raw = input.value.trim();
  if (!raw) {
    hint.className = 'small-note muted';
    hint.textContent = 'Không bắt buộc · Chuẩn quốc tế E.164 (mặc định Việt Nam +84)';
    return true;
  }
  const lib = window.libphonenumber;
  if (!lib || !lib.parsePhoneNumberFromString) return true;
  const parsed = lib.parsePhoneNumberFromString(raw, state.regPhoneCountry || 'VN');
  if (parsed && parsed.isValid()) {
    hint.className = 'small-note muted';
    hint.textContent = `Hợp lệ: ${parsed.number}`;
    return true;
  }
  if (strict || raw.length >= 6) {
    hint.className = 'small-note error-text';
    hint.textContent = 'Số điện thoại chưa hợp lệ theo quốc gia đã chọn.';
  } else {
    hint.className = 'small-note muted';
    hint.textContent = 'Đang nhập theo chuẩn E.164...';
  }
  return false;
}

function setMainNavActive(navKey) {
  state.activeNav = navKey;
  // Phiên 7A: CSS đổi tông họa tiết lề ngoài theo mục đang chọn (home | how-it-works | about ...)
  document.body.dataset.loopNav = navKey || '';
  $$('#mainNav [data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === navKey));
  centerActiveNavTab($('#mainNav'));
}

// Màn hình hẹp: thanh nav cuộn ngang → đưa mục đang chọn vào giữa
function centerActiveNavTab(nav) {
  const act = nav?.querySelector('.tab-btn.active');
  if (!nav || !act || nav.scrollWidth <= nav.clientWidth) return;
  const n = nav.getBoundingClientRect();
  const a = act.getBoundingClientRect();
  nav.scrollTo({ left: nav.scrollLeft + (a.left - n.left) - (n.width - a.width) / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

async function navigateMainNav(navKey, opts = {}) {
  // Điều hướng công khai (Trang chủ/Cửa hàng/Giới thiệu) chỉ thuộc không gian Người mua
  if (currentSpace() !== 'buyer') {
    await goHome();
    return;
  }
  ['#cartDrawer', '#notifDrawer', '#smartMatchPanel', '#boxModal', '#storeDetailModal', '#contactSellerModal', '#sellerPhoneModal', '#legalModal', '#authModal', '#tier2TransferModal', '#kybPortalModal'].forEach((sel) => {
    const el = $(sel);
    if (el) el.classList.add('hidden');
  });
  closeAllCommunityModals();

  if (navKey === 'community') {
    if (!opts.skipHistory) {
      try { window.history.pushState({ view: 'community', nav: 'community' }, '', '/cong-dong'); } catch {}
    }
    await switchView('community', { keepUrl: true });
    if (!opts.noScroll) window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    return;
  }

  if (navKey === 'shop') {
    if (!opts.skipHistory) {
      try { window.history.pushState({ view: 'rescuer', nav: 'shop' }, '', '/cua-hang'); } catch {}
    }
    setMainNavActive('shop');
    await switchView('rescuer', { keepUrl: true });
    switchRescuerTab('explore');
    if (!opts.noScroll) window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    return;
  }

  const pathByNav = { home: '/', 'how-it-works': '/cach-hoat-dong', about: '/ve-chung-toi' };
  if (!opts.skipHistory && pathByNav[navKey]) {
    try { window.history.pushState({ view: 'home', nav: navKey }, '', pathByNav[navKey]); } catch {}
  }
  await switchView('home', { keepUrl: true });
  setMainNavActive(navKey);

  if (navKey === 'how-it-works' || navKey === 'about') {
    const target = $(navKey === 'about' ? '#homeAbout' : '#homeHowItWorks');
    requestAnimationFrame(() => {
      target?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      // Phiên 7A: phân khu đích "pop in" như một view riêng (CSS chỉ chạy khi không giảm chuyển động)
      replayAnimation(target, 'loop-sec-enter');
    });
  } else if (!opts.noScroll) {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
}

async function switchView(view, opts = {}) {
  if (view === 'chat') {
    const visibleSection = $$('.view-section').find((s) => !s.classList.contains('hidden'));
    if (!visibleSection) {
      await navigateMainNav('home', { skipHistory: true, noScroll: true });
    }
    await openChatDock(opts);
    return;
  }
  applyRoleSpace();
  const space = currentSpace();
  // Mỗi vai trò chỉ vào được không gian của mình (+ hồ sơ cá nhân), không tự đổi tài khoản hộ người dùng
  if (view !== 'profile' && !SPACE_VIEWS[space].includes(view)) {
    if (view === 'admin') {
      requireAdminLogin();
      return;
    }
    if (view === 'store' && space === 'buyer') {
      toast('Kênh Đối tác Cửa hàng chỉ dành cho tài khoản Cửa hàng. Vui lòng đăng nhập hoặc đăng ký tài khoản Đối tác.');
      openAuthModal({ tab: 'login', portal: 'provider' });
      return;
    }
    view = SPACE_HOME_VIEW[space];
  }
  if (view === 'admin' && state.user?.role !== 'admin') {
    requireAdminLogin();
    return;
  }
  if (view !== 'product-detail' && window.location.pathname.startsWith('/product/') && !opts.keepUrl) {
    try {
      const fallbackUrl = view === 'rescuer' ? '/cua-hang' : '/';
      window.history.replaceState({ view }, '', fallbackUrl);
    } catch {}
    state.pushedDetailInSession = false;
  }
  state.activeView = view;
  if (view === 'home') setMainNavActive(opts.nav || 'home');
  else if (view === 'rescuer' || view === 'product-detail') setMainNavActive('shop');
  else if (view === 'community') setMainNavActive('community');
  else setMainNavActive('');

  $$('.view-section').forEach((s) => s.classList.toggle('hidden', s.id !== `view-${view}`));
  if (view === 'store') switchProviderTab(state.providerTab || 'boxes');
  if (view === 'admin') switchAdminTab(state.adminTab || 'overview', { keepUrl: opts.keepUrl });
  syncSpaceNav();
  animatePanel($(`#view-${view}`));

  if (view === 'home') {
    await Promise.all([loadPublicStats(), loadHomeShowcase(), loadDualLoopStats()]);
  }
  if (view === 'tier2-market') await loadTier2Market();
  if (view === 'rescuer') {
    if (!opts.preserveList) await loadRescuerWorkspace();
    setTimeout(() => {
      state.map?.invalidateSize();
      updateMapLabelsVisibility();
    }, 160);
  }
  if (view === 'store') await loadStoreWorkspace();
  if (view === 'admin') {
    refreshCmAdminStats();
    refreshKybNavBadge();
    await loadAdminWorkspace();
  }
  if (view === 'profile') await loadProfileWorkspace();
  if (view === 'community') await loadCommunityView();
}

function renderProfileView(user) {
  if (!user) return;
  const roleLabel = { rescuer: 'Người mua', store: 'Cửa hàng', admin: 'Quản trị viên' }[user.role] || user.role;
  renderAvatarEl($('#profileAvatarPreview'), user, 'L');
  if ($('#profileDisplayName')) $('#profileDisplayName').textContent = user.name || '--';
  if ($('#profileDisplayEmail')) $('#profileDisplayEmail').textContent = user.email || '--';
  if ($('#profileRoleBadge')) $('#profileRoleBadge').textContent = roleLabel;
  if ($('#profilePhoneText')) $('#profilePhoneText').textContent = user.phone || 'Chưa cập nhật';
  if ($('#profilePhoneStatus')) $('#profilePhoneStatus').textContent = 'Chưa xác minh';
  if ($('#profileRoleText')) $('#profileRoleText').textContent = roleLabel;
  if ($('#profileDistrictText')) $('#profileDistrictText').textContent = user.district || 'Đà Nẵng';
  if ($('#profileCreatedAt')) {
    const dt = user.createdAt ? new Date(user.createdAt.replace(' ', 'T') + 'Z') : null;
    $('#profileCreatedAt').textContent = dt && !Number.isNaN(dt.getTime()) ? dt.toLocaleDateString('vi-VN') : (user.createdAt || '--');
  }
  if ($('#profileNameInput')) $('#profileNameInput').value = user.name || '';
  if ($('#profileEmailInput')) $('#profileEmailInput').value = user.email || '';
}

async function loadProfileWorkspace() {
  const feedback = $('#profileFeedback');
  if (feedback) {
    feedback.classList.add('hidden');
    feedback.textContent = '';
  }
  if (!state.token) {
    toast('Vui lòng đăng nhập để xem hồ sơ cá nhân.', true);
    await switchView('rescuer');
    openAuthModal({ tab: 'login' });
    return;
  }
  try {
    const { user } = await api('/api/auth/profile');
    state.user = user;
    updateUserHeader();
    renderProfileView(user);
  } catch (err) {
    toast(err.message || 'Không thể tải hồ sơ cá nhân.', true);
  }
}

/* ==================== PUBLIC STATS & NOTIFICATIONS ==================== */
async function loadPublicStats() {
  const sourceBadge = $('#lpImpactSourceBadge');
  try {
    const { stats, byCategory = [] } = await api('/api/public/stats');
    // Shop view stats
    animateCount($('#statRescuedBoxes'), stats.rescuedBoxes, (v) => String(v));
    animateCount($('#statRescuedKg'), stats.rescuedKg, (v) => `${v} kg`);
    animateCount($('#statSavedVnd'), stats.savedVnd, (v) => fmtVnd(Math.round(v)));
    animateCount($('#statActiveStores'), stats.activeStores, (v) => String(v));

    // Home Landing Page stats (dữ liệu thực tế từ DB)
    animateCount($('#lpStatShared'), stats.totalSharedUnits ?? 0, (v) => String(v));
    animateCount($('#lpStatRescued'), stats.rescuedBoxes ?? 0, (v) => String(v));
    animateCount($('#lpStatStores'), stats.activeStores ?? 0, (v) => String(v));
    animateCount($('#lpStatUsers'), stats.totalUsers ?? 0, (v) => String(v));
    animateCount($('#lpStatKg'), stats.rescuedKg ?? 0, (v) => `${v} kg`);

    if ($('#lpStatKgNote')) {
      const co2 = Number(stats.co2SavedKg || 0);
      $('#lpStatKgNote').textContent = co2 > 0
        ? `Thực phẩm giảm lãng phí (~${co2} kg CO₂e)`
        : 'Thực phẩm ước tính giảm lãng phí';
    }
    if ($('#lpSavedVndNote')) {
      const saved = Number(stats.savedVnd || 0);
      $('#lpSavedVndNote').textContent = saved > 0
        ? `Cộng đồng tiết kiệm ước tính: ${fmtVnd(saved)}`
        : 'Chưa có giao dịch hoàn tất để tính tiết kiệm';
    }
    if (sourceBadge) {
      const hasData = Number(stats.totalSharedUnits || 0) > 0 || Number(stats.activeStores || 0) > 0;
      sourceBadge.textContent = hasData ? '✅ Số liệu thực tế từ hệ thống LOOP' : 'ℹ️ Chưa có dữ liệu hoạt động';
    }

    const chartEl = $('#lpCategoryChart');
    if (chartEl) {
      if (!byCategory.length) {
        chartEl.innerHTML = '<p class="muted small-note">Chưa có gói thực phẩm nào đang mở chia sẻ trong cơ sở dữ liệu.</p>';
      } else {
        const maxUnits = Math.max(1, ...byCategory.map((c) => Number(c.unitsLeft || 0)));
        chartEl.innerHTML = byCategory
          .map((c) => {
            const units = Number(c.unitsLeft || 0);
            const boxes = Number(c.boxCount || 0);
            const pct = Math.round((units / maxUnits) * 100);
            return `
            <div class="bar-row lp-chart-row">
              <span>${esc(catLabel(c.category))}</span>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
              <span>${units} phần (${boxes} gói)</span>
            </div>`;
          })
          .join('');
      }
    }
  } catch {
    if (sourceBadge) sourceBadge.textContent = '⚠️ Chưa kết nối được dữ liệu máy chủ';
  }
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
      <div class="notif-item ${n.isRead ? '' : 'unread'}" data-notif-id="${n.id}" data-box-id="${n.boxId || ''}" data-post-id="${n.postId || ''}">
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
        const pid = item.dataset.postId;
        await api(`/api/notifications/${nid}/read`, { method: 'POST' }).catch(() => {});
        await loadNotifications();
        if (pid && currentSpace() === 'buyer') {
          $('#notifDrawer').classList.add('hidden');
          await openCommunityFromNotification(Number(pid));
        } else if (bid) {
          $('#notifDrawer').classList.add('hidden');
          openProductDetail(Number(bid));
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
    loadFavoritesFromServer(),
    loadStoresAndBoxes(),
    loadMyOrders(),
    loadNotifications(),
    loadHomeShowcase()
  ]);
  if (state.rescuerTab === 'impact') {
    await loadMyImpact();
  }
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

/* ---- Wide Category Showcase Panel ---- */
// value = mã danh mục lưu trong DB / server; label = nhãn hiển thị cho người dùng.
const BOX_CATEGORIES = [
  { value: 'all', label: 'Tất cả Box', desc: 'Mọi gói đang mở bán gần bạn', tone: 'all' },
  { value: 'Noodle Box', label: 'Mỳ', desc: 'Mỳ trộn, bún, phở, hủ tiếu', tone: 'noodle' },
  { value: 'Lunch Box', label: 'Cơm', desc: 'Cơm văn phòng, bento, kimbap', tone: 'rice' },
  { value: 'Cafe Box', label: 'Nước uống', desc: 'Trà sữa, cà phê, nước ép', tone: 'drink' },
  { value: 'Bakery Box', label: 'Bánh ngọt', desc: 'Croissant, bánh mì, bánh kem', tone: 'bakery' },
  { value: 'Mixed Box', label: 'Box Tổng hợp', desc: 'Combo nhiều món bất ngờ', tone: 'mixed' },
  { value: 'Healthy Box', label: 'Healthy', desc: 'Salad, trái cây, món thanh đạm', tone: 'healthy' }
];
// Icon minh họa danh mục: SVG inline (không tải file ngoài nên không bao giờ vỡ ảnh).
// Nét mực #0F291E, stroke 2, bo tròn; khung viewBox 48x48, kích thước do CSS quyết định.
const CAT_ICON_SVG = {
  // Túi giấy LOOP đựng bánh mì, rau xanh + hộp quà bất ngờ
  all: `<path d="M6 6l.9 2.1 2.1.9-2.1.9L6 12l-.9-2.1L3 9l2.1-.9z" fill="#FACC15" stroke-width="1.5"/>
    <g transform="rotate(-20 16 11.5)"><rect x="13" y="3" width="6" height="17" rx="3" fill="#F5B041"/><path d="M14.5 7.5l3-1.5M14.5 11.5l3-1.5" stroke-width="1.5"/></g>
    <path d="M24 17c-2-6 1-11 6-12 1 5-1 10-6 12z" fill="#4ADE80"/><path d="M28 18c1-5 6-8 11-7-1 5-5 8-11 7z" fill="#22C55E"/>
    <path d="M24.5 16l4-8M29 17.5l6-4" stroke-width="1.5"/>
    <path d="M8 17h32l-2.6 25.2a2 2 0 0 1-2 1.8H12.6a2 2 0 0 1-2-1.8z" fill="#84CC16"/><path d="M8.5 21.5h31"/>
    <path d="M14 32c0-1.8 1.3-3 3-3 3 0 3 6 6 6 1.7 0 3-1.2 3-3s-1.3-3-3-3c-3 0-3 6-6 6-1.7 0-3-1.2-3-3z" stroke="#FFFFFF" stroke-width="3.5"/>
    <path d="M14 32c0-1.8 1.3-3 3-3 3 0 3 6 6 6 1.7 0 3-1.2 3-3s-1.3-3-3-3c-3 0-3 6-6 6-1.7 0-3-1.2-3-3z"/>
    <rect x="30" y="31" width="13" height="12" rx="2" fill="#F472B6"/><path d="M36.5 31v12M30 36h13"/>
    <path d="M36.5 31c-1-3-4.5-3.6-4.5-1.4 0 1.4 2.5 1.4 4.5 1.4zm0 0c1-3 4.5-3.6 4.5-1.4 0 1.4-2.5 1.4-4.5 1.4z" fill="#FACC15"/>`,
  // Tô mỳ nóng có đũa, trứng lòng đào, hành lá
  noodle: `<path d="M14 4c-2 2 2 3.5 0 6M20 3c-2 2 2 3.5 0 6" opacity=".45"/>
    <path d="M33 3L22 23M39 5L26 24"/>
    <path d="M7 25c1-4 5-6 9-4 2-3 7-4 10-1 3-2 9-2 12 1 2-.4 3.6 1 3.6 4z" fill="#FDE68A"/>
    <path d="M10 23.5c2-1.5 4-1.5 6 0" stroke-width="1.5"/>
    <ellipse cx="32" cy="22" rx="5" ry="3.8" fill="#FFFFFF"/><circle cx="32" cy="22.4" r="2" fill="#FB923C" stroke="none"/>
    <path d="M17.5 21l1.6-1.4M21.5 21.4l2 .2" stroke="#16A34A"/>
    <path d="M5 25h38c0 9-8.5 15-19 15S5 34 5 25z" fill="#FB7185"/>
    <path d="M10 31c4.5 1.6 9.5 1.6 14 0s9.5-1.6 14 0" stroke="#FFE4E6"/>
    <path d="M17 39.5h14l-1.5 4h-11z" fill="#E11D48"/>`,
  // Hộp cơm bento: cơm trắng mè đen, mơ muối, trứng cuộn, bông cải, cà rốt
  rice: `<path d="M7 9.5l33-2.5M8 12.5l32-1"/>
    <rect x="5" y="13" width="38" height="29" rx="5" fill="#2F8F6B"/>
    <rect x="8.5" y="16.5" width="31" height="22" rx="3" fill="#FFF7E6"/><path d="M25 16.5v22M25 27h14.5"/>
    <path d="M10.5 36.5v-8c0-4 2.8-7 6.8-7s6.2 3 6.2 7v8z" fill="#FFFFFF"/>
    <circle cx="17" cy="25.5" r="2.2" fill="#EF4444"/>
    <g fill="#0F291E" stroke="none"><ellipse cx="13.5" cy="30" rx="1" ry=".6"/><ellipse cx="19" cy="31.5" rx="1" ry=".6"/><ellipse cx="15.5" cy="34" rx="1" ry=".6"/><ellipse cx="20.5" cy="28" rx="1" ry=".6"/></g>
    <rect x="27.5" y="19" width="10" height="5.5" rx="2" fill="#FACC15"/><path d="M31 19v5.5M34.5 19v5.5" stroke-width="1.5"/>
    <circle cx="30.5" cy="32" r="3" fill="#4ADE80"/><circle cx="36.5" cy="32" r="2.6" fill="#FB923C"/>`,
  // Ly trà sữa đá có ống hút, trân châu và lát cam
  drink: `<g transform="rotate(14 27 11)"><rect x="25" y="1.5" width="4" height="19" rx="1.5" fill="#F472B6"/></g>
    <path d="M12 18c0-5.5 5.4-9 12-9s12 3.5 12 9z" fill="#E0F2FE"/>
    <path d="M12.5 21h23l-3 20.8a2.4 2.4 0 0 1-2.4 2.2H17.9a2.4 2.4 0 0 1-2.4-2.2z" fill="#F5C98B"/>
    <rect x="10" y="17" width="28" height="4.5" rx="2.2" fill="#FFFFFF"/>
    <rect x="17" y="27.5" width="5.5" height="5.5" rx="1.2" transform="rotate(-12 19.75 30.25)" fill="#FFFFFF"/>
    <rect x="25.5" y="28" width="5" height="5" rx="1.2" transform="rotate(10 28 30.5)" fill="#FFFFFF"/>
    <g fill="#0F291E" stroke="none"><circle cx="19.5" cy="40" r="1.6"/><circle cx="24" cy="40.8" r="1.6"/><circle cx="28.5" cy="40" r="1.6"/><circle cx="21.8" cy="37" r="1.6"/><circle cx="26.2" cy="37" r="1.6"/></g>
    <circle cx="37.5" cy="22" r="6.5" fill="#FB923C"/><circle cx="37.5" cy="22" r="4.2" fill="#FED7AA" stroke-width="1.2"/>
    <path d="M37.5 18.2v7.6M33.7 22h7.6M34.8 19.3l5.4 5.4M40.2 19.3l-5.4 5.4" stroke="#FB923C" stroke-width="1.2"/>`,
  // Bánh sừng bò vàng giòn + bánh kem dâu
  bakery: `<path d="M8 12l.9 2.1 2.1.9-2.1.9L8 18l-.9-2.1L5 15l2.1-.9z" fill="#FACC15" stroke-width="1.5"/>
    <path d="M24 26.5h18V40a2 2 0 0 1-2 2H26a2 2 0 0 1-2-2z" fill="#FBCFE8"/><path d="M24 34h18" stroke="#F472B6"/>
    <path d="M24 26.5c0-3 1.8-5 4.2-5h9.6c2.4 0 4.2 2 4.2 5 0 1.6-1.2 2.6-2.4 2.6-1.4 0-1.9-1.4-2.9-1.4s-1.5 1.4-2.9 1.4-1.9-1.4-2.9-1.4-1.5 1.4-2.9 1.4c-1.2 0-2.4-1-2.4-2.6z" fill="#FFFFFF"/>
    <path d="M33 21.5c-2.8 0-4.2-2.6-3.3-4.8.8-1.7 5.8-1.7 6.6 0 .9 2.2-.5 4.8-3.3 4.8z" fill="#EF4444"/><path d="M31 15.8l2 1.2 2-1.2" stroke="#16A34A"/>
    <g fill="#FEF08A" stroke="none"><circle cx="32" cy="18.2" r=".55"/><circle cx="34" cy="18.5" r=".55"/><circle cx="33" cy="20" r=".55"/></g>
    <path d="M9 30c-4 0-6.5 4.5-5 9 2.4 1 5.4 0 7.4-2.4z" fill="#F59E0B"/><path d="M25 30c4 0 6.5 4.5 5 9-2.4 1-5.4 0-7.4-2.4z" fill="#F59E0B"/>
    <ellipse cx="17" cy="33.5" rx="8.5" ry="7.5" fill="#FBBF24"/><path d="M12.5 27.5c1.2 3.5 1.2 8.5 0 12M21.5 27.5c-1.2 3.5-1.2 8.5 0 12"/>`,
  // Hộp combo mở nắp tỏa sao, chứa bánh mì, táo, nước
  mixed: `<path d="M42 3l1 2.4 2.4 1-2.4 1L42 9.8l-1-2.4-2.4-1 2.4-1z" fill="#FACC15" stroke-width="1.5"/>
    <path d="M44 28l.7 1.7 1.7.7-1.7.7-.7 1.7-.7-1.7-1.7-.7 1.7-.7z" fill="#FDE047" stroke-width="1.5"/>
    <path d="M4 30l.7 1.7 1.7.7-1.7.7L4 34.8l-.7-1.7-1.7-.7 1.7-.7z" fill="#FDE047" stroke-width="1.5"/>
    <path d="M5.5 15.5l23.5-8 2.3 6.6-23.6 8z" fill="#F472B6"/>
    <ellipse cx="17" cy="23" rx="6.5" ry="4" fill="#FBBF24"/><path d="M14 21.5l1.5 2.5M18 20.5l1.5 2.5" stroke-width="1.5"/>
    <rect x="32" y="12" width="5.5" height="12" rx="1.6" fill="#38BDF8"/><path d="M33 12V9.5h3.5V12" fill="#FFFFFF"/>
    <circle cx="27.5" cy="21.5" r="4.5" fill="#EF4444"/><path d="M27.5 17c.4-1.8 1.8-3 3.6-3"/>
    <rect x="7" y="23.5" width="34" height="5" rx="1.6" fill="#84CC16"/>
    <path d="M9 28.5h30V40a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2z" fill="#A3E635"/>
    <rect x="21.5" y="23.5" width="5" height="18.5" fill="#FACC15"/>`,
  // Tô salad rau xanh, cà chua bi, bơ, cam, việt quất
  healthy: `<path d="M42 5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1L39 8l2.1-.9z" fill="#FACC15" stroke-width="1.5"/>
    <path d="M7 24c-1.5-6 2.5-10.5 8-11 .5 5.5-2.5 9.5-8 11z" fill="#4ADE80"/>
    <path d="M15 23c-.5-7 4.5-11.5 10-12 .5 6.5-3.5 10.5-10 12z" fill="#22C55E"/>
    <path d="M31 23c.5-5.5 5.5-9 11-8.5-.5 5.5-4.5 8.5-11 8.5z" fill="#86EFAC"/>
    <path d="M26.5 23.5c-3 0-5-2.2-5-5 0-4 2.8-8 5-8s5 4 5 8c0 2.8-2 5-5 5z" fill="#BEF264"/><circle cx="26.5" cy="18.8" r="2.3" fill="#A16207"/>
    <circle cx="13.5" cy="22" r="3.2" fill="#EF4444"/><path d="M12.5 19.2l1-1.2 1 1.2" stroke="#16A34A" stroke-width="1.5"/>
    <circle cx="36" cy="22" r="3" fill="#EF4444"/><circle cx="20" cy="22.6" r="2.2" fill="#FB923C"/><circle cx="32" cy="23.2" r="1.8" fill="#6366F1"/>
    <path d="M4 24h40c0 10-9 17-20 17S4 34 4 24z" fill="#5EEAD4"/>
    <path d="M10 30c4.5 1.6 9.5 1.6 14 0s9.5-1.6 14 0" stroke="#F0FDFA"/><path d="M17 41h14"/>`
};
const catIconSvg = (c) => `<svg class="cat-ico" viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="#0F291E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" shape-rendering="geometricPrecision" aria-hidden="true" focusable="false">${CAT_ICON_SVG[c?.tone] || CAT_ICON_SVG.all}</svg>`;
const CAT_FALLBACK_IMG = {
  'Noodle Box': '/assets/box-cat-noodle.svg',
  'Lunch Box': '/assets/lunch-box.svg',
  'Cafe Box': '/assets/cafe-box.svg',
  'Bakery Box': '/assets/bakery-box.svg',
  'Mixed Box': '/assets/mixed-box.svg',
  'Healthy Box': '/assets/healthy-box.svg'
};
// Thẻ <img> cho ảnh món ăn: lazy-load + fallback SVG theo loại nếu ảnh lỗi.
function foodImg(src, category, alt, cls = '') {
  const fb = CAT_FALLBACK_IMG[category] || '/assets/mixed-box.svg';
  return `<img class="${cls}" src="${esc(src || fb)}" alt="${esc(alt || '')}" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='${esc(fb)}'" />`;
}
const catInfo = (value) => BOX_CATEGORIES.find((c) => c.value === value);
const catLabel = (value) => catInfo(value)?.label || value;
let catPanelOpener = null;

function categoryCount(value) {
  const list = state.allBoxes || [];
  return value === 'all' ? list.length : list.filter((b) => b.category === value).length;
}

function updateCategoryUI() {
  const cur = catInfo($('#filterCategory').value) || BOX_CATEGORIES[0];
  const triggerIcon = $('#catTriggerIcon');
  if (triggerIcon.dataset.tone !== cur.tone) {
    triggerIcon.dataset.tone = cur.tone;
    triggerIcon.innerHTML = catIconSvg(cur);
  }
  $('#catTriggerLabel').textContent = cur.label;
  $('#catTriggerCount').textContent = categoryCount(cur.value);
  $$('#catGrid .cat-card').forEach((card) => {
    card.querySelector('.cat-badge').textContent = `${categoryCount(card.dataset.cat)} gói`;
  });
}

function renderCategoryGrid() {
  const selected = $('#filterCategory').value;
  $('#catGrid').innerHTML = BOX_CATEGORIES.map((c) => `
    <button type="button" class="cat-card${c.value === 'all' ? ' cat-card--all' : ''}${c.value === selected ? ' is-selected' : ''}"
      role="option" aria-selected="${c.value === selected}" data-cat="${esc(c.value)}" data-tone="${c.tone}">
      <span class="cat-art">${catIconSvg(c)}</span>
      <span class="cat-card-text">
        <span class="cat-card-name">${esc(c.label)}</span>
        <span class="cat-card-desc">${esc(c.desc)}</span>
      </span>
      <span class="cat-badge">${categoryCount(c.value)} gói</span>
      <span class="cat-check" aria-hidden="true">✓</span>
    </button>`).join('');
}

function openCategoryPanel() {
  catPanelOpener = document.activeElement;
  renderCategoryGrid();
  const overlay = $('#catPanel');
  overlay.classList.remove('hidden', 'is-closing');
  overlay.setAttribute('aria-hidden', 'false');
  $('#catTrigger').setAttribute('aria-expanded', 'true');
  ($('#catGrid .is-selected') || $('#catGrid .cat-card')).focus();
}

function closeCategoryPanel() {
  const overlay = $('#catPanel');
  if (overlay.classList.contains('hidden')) return;
  $('#catTrigger').setAttribute('aria-expanded', 'false');
  overlay.setAttribute('aria-hidden', 'true');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finish = () => {
    overlay.classList.add('hidden');
    overlay.classList.remove('is-closing');
    if (catPanelOpener && document.contains(catPanelOpener)) catPanelOpener.focus();
  };
  if (reduce) return finish();
  overlay.classList.add('is-closing');
  setTimeout(finish, 200);
}

function selectCategory(card) {
  if (card.dataset.picking) return;
  card.dataset.picking = '1';
  $$('#catGrid .cat-card').forEach((c) => {
    c.classList.toggle('is-selected', c === card);
    c.setAttribute('aria-selected', String(c === card));
  });
  // Giữ ~180ms cho người dùng thấy rõ thẻ vừa được chọn, rồi đóng và lọc.
  setTimeout(() => {
    delete card.dataset.picking;
    const sel = $('#filterCategory');
    sel.value = card.dataset.cat;
    sel.dispatchEvent(new Event('change'));
    closeCategoryPanel();
  }, 180);
}

function bindCategoryPanel() {
  $('#catTrigger').addEventListener('click', openCategoryPanel);
  $('#catPanelClose').addEventListener('click', closeCategoryPanel);
  $('#catPanel').addEventListener('click', (e) => {
    if (e.target === $('#catPanel')) return closeCategoryPanel();
    const card = e.target.closest('.cat-card');
    if (card) selectCategory(card);
  });
  document.addEventListener('keydown', (e) => {
    if ($('#catPanel').classList.contains('hidden')) return;
    if (e.key === 'Escape') return closeCategoryPanel();
    if (e.key === 'Tab') {
      const items = $$('#catPanel button');
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    } else if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
      const cards = $$('#catGrid .cat-card');
      const i = cards.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      // Thẻ 0 ("Tất cả Box") chiếm nguyên 1 hàng; các thẻ còn lại xếp theo số cột thực tế (3 cột laptop, 2 cột điện thoại).
      const cols = getComputedStyle($('#catGrid')).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
      let next = i;
      if (e.key === 'ArrowRight') next = i + 1;
      else if (e.key === 'ArrowLeft') next = i - 1;
      else if (e.key === 'ArrowDown') next = i === 0 ? 1 : i + cols;
      else if (e.key === 'ArrowUp') next = i - cols < 1 ? 0 : i - cols;
      cards[Math.min(cards.length - 1, Math.max(0, next))].focus();
    }
  });
}

async function loadStoresAndBoxes() {
  const params = new URLSearchParams();
  const q = $('#filterSearch').value.trim();
  const cat = $('#filterCategory').value;
  const dist = $('#filterDistrict').value;
  const maxPrice = $('#filterMaxPrice').value;
  const sort = $('#filterSort').value;
  if (q) params.set('search', q);
  // Không gửi category lên server: lấy đủ gói để đếm số lượng từng loại, rồi lọc phía client.
  if (dist !== 'all') params.set('district', dist);
  if (maxPrice) params.set('maxPrice', maxPrice);
  params.set('sort', sort);

  const userLat = state.userLocation?.lat || state.smartProfile?.lat || 16.0738;
  const userLng = state.userLocation?.lng || state.smartProfile?.lng || 108.1499;
  if (userLat && userLng) {
    params.set('lat', userLat);
    params.set('lng', userLng);
  }
  const [boxesRes, storesRes] = await Promise.all([
    api(`/api/boxes?${params.toString()}`),
    api(`/api/stores?lat=${userLat}&lng=${userLng}`)
  ]);
  state.allBoxes = boxesRes.boxes;
  applyClientBoxFilters(cat);
  state.stores = storesRes.stores;
  updateCategoryUI();
  renderHomeCategories();
  renderBoxes();
  renderDanangMap();
}

const BOX_STATUS_LABEL = {
  active: 'Đang mở bán',
  paused: 'Tạm ngưng',
  sold_out: 'Hết hàng',
  removed: 'Đã gỡ'
};

function boxPostedMs(box) {
  const raw = String(box?.createdAt || '').trim();
  if (!raw) return 0;
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function fmtPostedAt(createdAt) {
  const ms = boxPostedMs({ createdAt });
  if (!ms) return '';
  const diff = Date.now() - ms;
  const min = Math.round(diff / 60000);
  if (min < 1) return 'Vừa đăng';
  if (min < 60) return `${min} phút trước`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const day = Math.round(hr / 24);
  if (day < 7) return `${day} ngày trước`;
  return new Date(ms).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function fmtPostedFull(createdAt) {
  const ms = boxPostedMs({ createdAt });
  if (!ms) return '';
  const exact = new Date(ms).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  const rel = fmtPostedAt(createdAt);
  return rel && !rel.includes('/') ? `${exact} (${rel})` : exact;
}

function sortBoxesByNewest(list) {
  return [...(list || [])].sort((a, b) => boxPostedMs(b) - boxPostedMs(a) || Number(b.id) - Number(a.id));
}

function productStatus(box) {
  const qty = Number(box?.quantityLeft) || 0;
  if (box?.status === 'sold_out' || qty <= 0) return { text: 'Hết hàng', tone: 'sold' };
  if (box?.status === 'paused') return { text: BOX_STATUS_LABEL.paused, tone: 'paused' };
  if (box?.status === 'removed') return { text: BOX_STATUS_LABEL.removed, tone: 'paused' };
  if (qty <= 2) return { text: 'Sắp hết', tone: 'low' };
  return { text: BOX_STATUS_LABEL[box?.status] || 'Đang mở bán', tone: 'open' };
}

function homeCategoryCount(value) {
  const list = state.homeBoxes || state.allBoxes || [];
  return list.filter((b) => b.category === value).length;
}

function renderHomeCategories() {
  const grid = $('#homeCatGrid');
  if (!grid) return;
  const selected = $('#filterCategory')?.value;
  grid.innerHTML = BOX_CATEGORIES.filter((c) => c.value !== 'all')
    .map((c) => {
      const count = homeCategoryCount(c.value);
      const countLabel = state.homeBoxes ? `${count} sản phẩm` : 'Đang đếm...';
      return `
      <button type="button" class="home-cat${c.value === selected ? ' is-selected' : ''}" role="listitem" data-home-cat="${esc(c.value)}" data-tone="${c.tone}" aria-pressed="${c.value === selected}">
        <span class="home-cat-art">${catIconSvg(c)}</span>
        <span class="home-cat-name">${esc(c.label)}</span>
        <span class="home-cat-desc">${esc(c.desc)}</span>
        <span class="home-cat-count">${countLabel}</span>
      </button>`;
    })
    .join('');
}

function homeProductCard(b) {
  const status = productStatus(b);
  const qty = Number(b.quantityLeft) || 0;
  const total = Number(b.quantityTotal) || 0;
  const place = [b.storeName, b.storeDistrict].filter(Boolean).join(' · ');
  const posted = fmtPostedAt(b.createdAt);
  const pct = b.originalPrice > 0 ? Math.max(0, Math.round((1 - b.rescuePrice / b.originalPrice) * 100)) : 0;
  const fav = state.favorites.has(Number(b.id)) || Boolean(b.isFavorited);
  return `
    <article class="home-product is-clickable" data-open-box="${Number(b.id)}" tabindex="0" role="link" aria-label="${esc(b.title)}">
      <div class="home-product-media">
        ${foodImg(b.imageUrl, b.category, b.title)}
        <button type="button" class="fav-btn home-fav-btn${fav ? ' is-fav' : ''}" data-fav-box="${Number(b.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Bỏ thích Box này' : 'Lưu yêu thích Box này'}">♥</button>
        ${pct > 0 ? `<span class="home-discount">-${pct}%</span>` : ''}
        <span class="home-status is-${status.tone}">${esc(status.text)}</span>
      </div>
      <div class="home-product-body">
        <span class="home-product-cat">${esc(catLabel(b.category))}</span>
        <h3>${esc(b.title)}</h3>
        <p class="home-product-meta"><span>Số lượng</span> Còn ${qty}${total ? `/${total}` : ''}</p>
        <p class="home-product-meta"><span>Địa điểm</span> ${esc(place || b.storeAddress || 'Đà Nẵng')}</p>
        ${b.storeAddress ? `<p class="home-product-addr">${esc(b.storeAddress)}</p>` : ''}
        ${posted ? `<p class="home-product-meta"><span>Đăng</span> ${esc(posted)}</p>` : ''}
        <div class="home-product-foot">
          <div class="price-row">
            <span class="price-now">${b.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(b.rescuePrice)}</span>
            ${b.originalPrice > b.rescuePrice ? `<span class="price-orig">${fmtVnd(b.originalPrice)}</span>` : ''}
          </div>
          <span class="home-product-arrow" aria-hidden="true">→</span>
        </div>
      </div>
    </article>`;
}

function renderHomeFeaturedProducts(boxes) {
  const grid = $('#homeFeaturedGrid');
  if (!grid) return;
  const featured = sortBoxesByNewest(boxes).slice(0, 6);
  if (featured.length === 0) {
    grid.innerHTML = `<div class="home-state">Hiện chưa có thực phẩm nào đang mở chia sẻ. Khi cửa hàng đăng thực phẩm mới, sản phẩm sẽ hiển thị tại đây.</div>`;
    return;
  }
  grid.innerHTML = featured.map(homeProductCard).join('');
}

let homeShowcaseReq = 0;
async function loadHomeShowcase() {
  const req = ++homeShowcaseReq;
  const featuredGrid = $('#homeFeaturedGrid');
  if (featuredGrid) featuredGrid.innerHTML = `<div class="home-state" role="status">Đang tải thực phẩm mới được chia sẻ...</div>`;
  renderHomeCategories();
  try {
    const data = await api('/api/boxes');
    if (req !== homeShowcaseReq) return;
    state.homeBoxes = Array.isArray(data?.boxes) ? data.boxes : [];
    renderHomeCategories();
    renderHomeFeaturedProducts(state.homeBoxes);
  } catch (err) {
    if (req !== homeShowcaseReq) return;
    const message = err?.message || 'Không kết nối được máy chủ.';
    if (featuredGrid) {
      featuredGrid.innerHTML = `<div class="home-state is-error" role="alert"><p>Không tải được danh sách thực phẩm nổi bật. ${esc(message)}</p><button type="button" class="btn btn-outline btn-sm" data-home-retry>Thử lại</button></div>`;
    }
  }
}

async function goToFoodList({ category } = {}) {
  if (state.activeView !== 'rescuer') await navigateMainNav('shop', { noScroll: true });
  switchRescuerTab('explore');
  if (category) {
    const sel = $('#filterCategory');
    if (sel && sel.value !== category) {
      sel.value = category;
      sel.dispatchEvent(new Event('change'));
    } else {
      renderHomeCategories();
    }
  }
  const target = $('#foodListing');
  const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
  requestAnimationFrame(() => target?.scrollIntoView({ behavior, block: 'start' }));
}

// Lọc phía client: loại Box, trạng thái còn hàng và chip "❤️ Đã thích"
function applyClientBoxFilters(cat = $('#filterCategory').value) {
  let list = state.allBoxes || [];
  if (cat !== 'all') list = list.filter((b) => b.category === cat);
  const statusVal = $('#filterStatus')?.value || 'all';
  if (statusVal === 'available') list = list.filter((b) => Number(b.quantityLeft) > 2);
  else if (statusVal === 'low') list = list.filter((b) => Number(b.quantityLeft) > 0 && Number(b.quantityLeft) <= 2);
  if (state.favOnly) list = list.filter((b) => state.favorites.has(Number(b.id)));
  state.boxes = list;
}

function renderListingHeader() {
  const count = $('#listingCount');
  if (!count) return;
  count.textContent = state.boxes.length;
  updateFavChip();
  const chips = [];
  if (state.favOnly) chips.push('❤️ Đã thích');
  const cat = $('#filterCategory').value;
  const q = $('#filterSearch').value.trim();
  const dist = $('#filterDistrict').value;
  const maxPrice = $('#filterMaxPrice').value;
  const statusVal = $('#filterStatus')?.value || 'all';
  if (cat !== 'all') chips.push(catLabel(cat));
  if (dist !== 'all') chips.push(`Q. ${dist}`);
  if (maxPrice) chips.push(`≤ ${fmtVnd(Number(maxPrice))}`);
  if (statusVal === 'available') chips.push('Còn nhiều');
  if (statusVal === 'low') chips.push('Sắp hết');
  if (q) chips.push(`“${q}”`);
  const sortSel = $('#filterSort');
  chips.push(sortSel.options[sortSel.selectedIndex]?.text || '');
  $('#listingFilters').innerHTML = chips.filter(Boolean).map((c) => `<span class="listing-chip">${esc(c)}</span>`).join('');
}

// So khớp tên quận không phân biệt hoa thường/dấu, bỏ tiền tố "Quận"/"Huyện"
function normalizeViText(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

// Tên cửa hàng đã chứa tên quận thì không nối thêm "· Quận" ở dòng phụ đề
function storeDistrictSuffix(storeName, district) {
  const d = normalizeViText(district).replace(/^(quan|huyen)\s+/, '');
  if (!d || normalizeViText(storeName).includes(d)) return '';
  return ` · ${esc(district)}`;
}

function parseHm(hm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function fmtDuration(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}g ${String(m).padStart(2, '0')}p` : `${m}p`;
}

// Badge trạng thái: 🔥 Sắp hết (≤ 2 gói) hoặc thời gian còn lại tới hết khung nhận hôm nay
function boxStatusBadge(b, now = new Date()) {
  if (b.quantityLeft <= 2) return '<span class="box-time-badge is-urgent">🔥 Sắp hết</span>';
  const start = parseHm(b.pickupStart);
  let end = parseHm(b.pickupEnd);
  if (start == null || end == null) return '';
  if (end <= start) end += 24 * 60; // khung nhận qua nửa đêm
  let cur = now.getHours() * 60 + now.getMinutes();
  if (end > 24 * 60 && cur < start && cur + 24 * 60 < end) cur += 24 * 60;
  if (cur < start) return `<span class="box-time-badge is-soon">⏰ Mở nhận sau ${fmtDuration(start - cur)}</span>`;
  if (cur >= end) return '<span class="box-time-badge is-over">⌛ Hết giờ nhận hôm nay</span>';
  const left = end - cur;
  return `<span class="box-time-badge${left <= 60 ? ' is-urgent' : ''}">⏱ Còn ${fmtDuration(left)}</span>`;
}

function renderBoxes() {
  const grid = $('#boxesGrid');
  renderListingHeader();
  if (state.boxes.length === 0) {
    const msg = state.favOnly
      ? 'Chưa có Box yêu thích nào đang mở bán khớp bộ lọc. Bấm ♥ trên thẻ để lưu Box bạn thích nhé!'
      : 'Không có Surprise Box nào khớp bộ lọc hiện tại. Hãy thử mở rộng khoảng cách hoặc mức giá.';
    grid.innerHTML = `<div class="card full-span listing-empty"><p class="muted">${esc(msg)}</p></div>`;
    return;
  }
  const now = new Date();
  grid.innerHTML = state.boxes
    .map((b) => {
      const pct = Math.round((1 - b.rescuePrice / b.originalPrice) * 100);
      const total = Math.max(b.quantityTotal || b.quantityLeft, b.quantityLeft, 1);
      const stockPct = Math.round((b.quantityLeft / total) * 100);
      const low = b.quantityLeft <= 2;
      const fav = state.favorites.has(Number(b.id)) || Boolean(b.isFavorited);
      return `
      <article class="box-card is-clickable${low ? ' is-low' : ''}" data-box-id="${b.id}" data-open-box="${b.id}" tabindex="0" role="link" aria-label="${esc(b.title)}">
        <div class="box-img-wrap">
          ${foodImg(b.imageUrl, b.category, b.title)}
          <div class="box-badges">
            <button type="button" class="fav-btn${fav ? ' is-fav' : ''}" data-fav-box="${b.id}" aria-pressed="${fav}" aria-label="${fav ? 'Bỏ thích Box này' : 'Lưu yêu thích Box này'}">♥</button>
            <span class="badge-cat">${esc(catLabel(b.category))}</span>
          </div>
          <span class="discount-tag">-${pct}%</span>
          <span class="badge-match">⚡ ${b.matchScore ?? 85}% Match</span>
        </div>
        <div class="box-body">
          <div class="box-store">
            <span class="box-store-name">🏪 ${esc(b.storeName)}</span>
            <span class="box-store-dist">📍 <span class="mono">${b.distanceKm ?? '--'} km</span>${storeDistrictSuffix(b.storeName, b.storeDistrict)}</span>
          </div>
          <h4 class="box-title">${esc(b.title)}</h4>
          <div class="box-meta-row">
            <span class="box-pickup">🕒 Nhận ${esc(b.pickupStart)}–${esc(b.pickupEnd)}</span>
            ${boxStatusBadge(b, now)}
          </div>
          <div class="small-note muted box-allergen">Dị ứng: ${esc(b.allergens || 'Xem tại quầy')}</div>
          <div class="stock-meter" aria-label="Còn ${b.quantityLeft} trên ${total} gói">
            <div class="stock-head">
              <span>Còn <b>${b.quantityLeft}</b>/${total} gói</span>
            </div>
            <div class="stock-track"><div class="stock-fill" style="width:${stockPct}%"></div></div>
          </div>
        </div>
        <footer class="box-foot">
          <div class="price-row">
            <span class="price-now">${b.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(b.rescuePrice)}</span>
            <span class="price-orig">${fmtVnd(b.originalPrice)}</span>
          </div>
          <span class="btn btn-primary btn-sm btn-pill box-cta-cue" aria-hidden="true">Nhận ngay →</span>
        </footer>
      </article>`;
    })
    .join('');

  $$('#boxesGrid [data-fav-box]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleFavorite(Number(btn.dataset.favBox), btn);
    });
  });
  $$('#boxesGrid .box-card[data-open-box]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-fav-box]')) return;
      openProductDetail(Number(card.dataset.openBox));
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest('[data-fav-box]')) return;
        e.preventDefault();
        openProductDetail(Number(card.dataset.openBox));
      }
    });
  });
}

// 🎲 Hôm nay cứu gì?: viền sáng nhảy ngẫu nhiên qua 4–5 thẻ trong 1.1s rồi mở gói được chọn
async function mysterySpin() {
  if (state.spinning) return;
  const candidates = state.boxes.filter((b) => b.quantityLeft > 0 && b.status === 'active');
  if (candidates.length === 0) {
    toast('Hiện chưa có Box nào còn hàng khớp bộ lọc. Thử bỏ bớt bộ lọc nhé!', true);
    return;
  }
  const selectedBox = candidates[Math.floor(Math.random() * candidates.length)];
  const cards = $$('#boxesGrid .box-card[data-box-id]');
  const winnerCard = cards.find((c) => Number(c.dataset.boxId) === Number(selectedBox.id));
  const btn = $('#mysterySpinBtn');

  state.spinning = true;
  btn.disabled = true;
  btn.classList.add('is-spinning');
  toast('🎲 Đang tung xúc xắc tìm Box chân ái cho bạn...');

  const duration = 1100;
  const hops = 4 + Math.floor(Math.random() * 2); // 4–5 bước nhảy, bước cuối là thẻ trúng
  const clear = () => cards.forEach((c) => c.classList.remove('spin-highlight', 'spin-winner'));
  if (!prefersReducedMotion() && cards.length > 1) {
    $('#boxesGrid').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    let prev = null;
    for (let i = 0; i < hops; i++) {
      const isLast = i === hops - 1;
      let card = isLast ? winnerCard : null;
      if (!card) {
        const pool = cards.filter((c) => c !== prev && c !== winnerCard);
        card = (pool.length ? pool : cards)[Math.floor(Math.random() * (pool.length || cards.length))];
      }
      clear();
      if (card) card.classList.add(isLast ? 'spin-winner' : 'spin-highlight');
      prev = card;
      await new Promise((r) => setTimeout(r, duration / hops));
    }
  } else {
    winnerCard?.classList.add('spin-winner');
    await new Promise((r) => setTimeout(r, duration));
  }

  clear();
  btn.classList.remove('is-spinning');
  btn.disabled = false;
  state.spinning = false;
  await openProductDetail(selectedBox.id);
}

/* ==================== BẢN ĐỒ VIỆT NAM & CỬA HÀNG LOOP ==================== */
const VIETNAM_BOUNDS = [[6.8, 101.8], [23.6, 117.4]];

const MAP_PRESETS = {
  world: { center: [15.5, 108.5], zoom: 3 },
  vietnam: { bounds: VIETNAM_BOUNDS },
  danang: { center: [16.062, 108.205], zoom: 12 },
  hoang_sa: { center: [16.45, 111.95], zoom: 8 },
  truong_sa: { center: [9.95, 113.85], zoom: 7 },
  phu_quoc: { center: [10.25, 103.98], zoom: 10 },
  con_dao: { center: [8.69, 106.60], zoom: 11 },
  cat_ba: { center: [20.78, 107.03], zoom: 11 },
  ly_son: { center: [15.38, 109.12], zoom: 12 }
};

const WORLD_MAP_TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
const WORLD_MAP_FALLBACK_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function createWorldStreetTileLayer(options = {}) {
  const layer = L.tileLayer(WORLD_MAP_TILE_URL, {
    attribution: '&copy; Esri &mdash; World Street Map &middot; ĐVHC Việt Nam (Hoàng Sa, Trường Sa)',
    maxZoom: 18,
    crossOrigin: true,
    ...options
  });
  let switchedToFallback = false;
  layer.on('tileerror', () => {
    if (switchedToFallback) return;
    switchedToFallback = true;
    layer.setUrl(WORLD_MAP_FALLBACK_URL);
  });
  return layer;
}

const VIETNAM_GEO_LABELS = [
  // Quần đảo & Đảo trọng điểm (ưu tiên cao)
  { id: 'hoang_sa', name: 'Quần đảo Hoàng Sa', sub: 'TP. Đà Nẵng (Việt Nam)', lat: 16.50, lng: 111.95, kind: 'archipelago', priority: 1, minZoom: 2, maxZoom: 11 },
  { id: 'truong_sa', name: 'Quần đảo Trường Sa', sub: 'Tỉnh Khánh Hòa (Việt Nam)', lat: 10.05, lng: 114.15, kind: 'archipelago', priority: 1, minZoom: 2, maxZoom: 11 },
  { id: 'phu_quoc', name: 'Đảo Phú Quốc', sub: 'Kiên Giang', lat: 10.29, lng: 103.98, kind: 'island', priority: 2, minZoom: 5, maxZoom: 13 },
  { id: 'con_dao', name: 'Côn Đảo', sub: 'Bà Rịa - Vũng Tàu', lat: 8.68, lng: 106.60, kind: 'island', priority: 2, minZoom: 5, maxZoom: 13 },
  { id: 'cat_ba', name: 'Đảo Cát Bà', sub: 'TP. Hải Phòng', lat: 20.80, lng: 107.02, kind: 'island', priority: 2, minZoom: 5, maxZoom: 13 },
  { id: 'ly_son', name: 'Đảo Lý Sơn', sub: 'Quảng Ngãi', lat: 15.38, lng: 109.12, kind: 'island', priority: 2, minZoom: 5, maxZoom: 13 },
  // Các đảo ven bờ quan trọng khác (hiện rõ khi phóng to)
  { id: 'bach_long_vi', name: 'Đảo Bạch Long Vĩ', sub: 'TP. Hải Phòng', lat: 20.133, lng: 107.733, kind: 'island', priority: 3, minZoom: 6, maxZoom: 13 },
  { id: 'co_to', name: 'Đảo Cô Tô', sub: 'Quảng Ninh', lat: 20.975, lng: 107.767, kind: 'island', priority: 3, minZoom: 7, maxZoom: 13 },
  { id: 'cu_lao_cham', name: 'Cù Lao Chàm', sub: 'Quảng Nam', lat: 15.957, lng: 108.513, kind: 'island', priority: 3, minZoom: 8, maxZoom: 13 },
  { id: 'phu_quy', name: 'Đảo Phú Quý', sub: 'Bình Thuận', lat: 10.525, lng: 108.944, kind: 'island', priority: 3, minZoom: 6, maxZoom: 13 },
  { id: 'tho_chu', name: 'Đảo Thổ Chu', sub: 'Kiên Giang', lat: 9.297, lng: 103.470, kind: 'island', priority: 3, minZoom: 6, maxZoom: 13 },
  { id: 'hon_khoai', name: 'Đảo Hòn Khoai', sub: 'Cà Mau', lat: 8.434, lng: 104.835, kind: 'island', priority: 3, minZoom: 7, maxZoom: 13 },
  // Các đảo chi tiết thuộc QĐ Hoàng Sa (hiện khi zoom >= 8)
  { id: 'hs_hoang_sa', name: 'Đảo Hoàng Sa', sub: 'QĐ. Hoàng Sa (Đà Nẵng)', lat: 16.535, lng: 111.610, kind: 'island_detail', priority: 2, minZoom: 8, maxZoom: 15 },
  { id: 'hs_phu_lam', name: 'Đảo Phú Lâm', sub: 'QĐ. Hoàng Sa (Đà Nẵng)', lat: 16.835, lng: 112.339, kind: 'island_detail', priority: 2, minZoom: 8, maxZoom: 15 },
  { id: 'hs_tri_ton', name: 'Đảo Tri Tôn', sub: 'QĐ. Hoàng Sa (Đà Nẵng)', lat: 15.784, lng: 111.203, kind: 'island_detail', priority: 3, minZoom: 8, maxZoom: 15 },
  { id: 'hs_lin_con', name: 'Đảo Lin Côn', sub: 'QĐ. Hoàng Sa (Đà Nẵng)', lat: 16.666, lng: 112.732, kind: 'island_detail', priority: 3, minZoom: 8, maxZoom: 15 },
  { id: 'hs_quang_anh', name: 'Đảo Quang Ảnh', sub: 'QĐ. Hoàng Sa (Đà Nẵng)', lat: 16.453, lng: 111.711, kind: 'island_detail', priority: 4, minZoom: 9, maxZoom: 15 },
  { id: 'hs_huu_nhat', name: 'Đảo Hữu Nhật', sub: 'QĐ. Hoàng Sa (Đà Nẵng)', lat: 16.508, lng: 111.584, kind: 'island_detail', priority: 4, minZoom: 9, maxZoom: 15 },
  // Các đảo chi tiết thuộc QĐ Trường Sa (hiện khi zoom >= 7)
  { id: 'ts_lon', name: 'Đảo Trường Sa Lớn', sub: 'QĐ. Trường Sa (Khánh Hòa)', lat: 8.644, lng: 111.919, kind: 'island_detail', priority: 2, minZoom: 7, maxZoom: 15 },
  { id: 'ts_song_tu_tay', name: 'Đảo Song Tử Tây', sub: 'QĐ. Trường Sa (Khánh Hòa)', lat: 11.429, lng: 114.331, kind: 'island_detail', priority: 2, minZoom: 7, maxZoom: 15 },
  { id: 'ts_nam_yet', name: 'Đảo Nam Yết', sub: 'QĐ. Trường Sa (Khánh Hòa)', lat: 10.180, lng: 114.366, kind: 'island_detail', priority: 2, minZoom: 8, maxZoom: 15 },
  { id: 'ts_sinh_ton', name: 'Đảo Sinh Tồn', sub: 'QĐ. Trường Sa (Khánh Hòa)', lat: 9.886, lng: 114.329, kind: 'island_detail', priority: 3, minZoom: 8, maxZoom: 15 },
  { id: 'ts_son_ca', name: 'Đảo Sơn Ca', sub: 'QĐ. Trường Sa (Khánh Hòa)', lat: 10.376, lng: 114.477, kind: 'island_detail', priority: 3, minZoom: 8, maxZoom: 15 },
  { id: 'ts_phan_vinh', name: 'Đảo Phan Vinh', sub: 'QĐ. Trường Sa (Khánh Hòa)', lat: 8.973, lng: 113.686, kind: 'island_detail', priority: 3, minZoom: 8, maxZoom: 15 },
  { id: 'ts_an_bang', name: 'Đảo An Bang', sub: 'QĐ. Trường Sa (Khánh Hòa)', lat: 7.891, lng: 112.921, kind: 'island_detail', priority: 3, minZoom: 8, maxZoom: 15 },
  // Biển Đông
  { id: 'sea_east', name: 'BIỂN ĐÔNG', sub: '', lat: 13.8, lng: 112.6, kind: 'sea', priority: 1, minZoom: 3, maxZoom: 8 }
];

async function fetchGeoJsonSafe(url) {
  try {
    const r = await fetch(url);
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !ct.includes('json')) return null;
    const data = await r.json();
    return data && data.type === 'FeatureCollection' ? data : null;
  } catch {
    return null;
  }
}

function loadVietnamGeoData() {
  if (!state.vnGeoPromise) {
    state.vnGeoPromise = Promise.all([
      fetchGeoJsonSafe('/data/vietnam-provinces.geojson'),
      fetchGeoJsonSafe('/data/vietnam-borders.geojson')
    ]).then(([provinces, borders]) => (provinces || borders ? { provinces, borders } : null));
  }
  return state.vnGeoPromise;
}

function getProvinceStyle(feature, zoom) {
  const isIslandGroup = Boolean(feature.properties?.isArchipelago);
  if (isIslandGroup) {
    return {
      color: '#b45309',
      weight: zoom >= 10 ? 1.6 : 2,
      opacity: 0.95,
      fillColor: '#fde68a',
      fillOpacity: zoom >= 10 ? 0.55 : 0.88
    };
  }
  if (zoom >= 10) {
    return {
      color: '#0f766e',
      weight: 0.7,
      opacity: 0.35,
      dashArray: '3 4',
      fillColor: '#dcfce7',
      fillOpacity: 0
    };
  }
  return {
    color: '#0f766e',
    weight: 0.9,
    opacity: 0.78,
    dashArray: '2 3',
    fillColor: '#dcfce7',
    fillOpacity: 0.24
  };
}

function syncStreetUnderlayVisibility() {
  if (!state.map) return;
  const z = state.map.getZoom();
  if (state.mapStreetLayer) {
    const toggle = $('#mapStreetLayerToggle');
    const wantBasemap = toggle ? toggle.checked : true;
    if (wantBasemap && !state.map.hasLayer(state.mapStreetLayer)) {
      state.mapStreetLayer.addTo(state.map);
    } else if (!wantBasemap && state.map.hasLayer(state.mapStreetLayer)) {
      state.map.removeLayer(state.mapStreetLayer);
    }
  }
  if (state.vnProvincesLayer) {
    state.vnProvincesLayer.setStyle((feature) => getProvinceStyle(feature, z));
  }
}

function updateMapLabelsVisibility() {
  if (!state.map || !state.mapLabels?.length) return;
  const z = state.map.getZoom();
  const placedBoxes = [];
  const sorted = [...state.mapLabels].sort((a, b) => a.cfg.priority - b.cfg.priority);

  for (const item of sorted) {
    const { cfg, marker } = item;
    const el = marker.getElement();
    if (!el) continue;
    if (z < cfg.minZoom || z > cfg.maxZoom) {
      el.classList.add('is-label-hidden');
      continue;
    }
    const pt = state.map.latLngToContainerPoint([cfg.lat, cfg.lng]);
    const w = Math.max(76, cfg.name.length * 7.2 + 20);
    const h = cfg.sub ? 34 : 22;
    const box = { x1: pt.x - w / 2, y1: pt.y - h / 2, x2: pt.x + w / 2, y2: pt.y + h / 2 };
    const overlaps = placedBoxes.some(
      (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
    );
    if (overlaps) {
      el.classList.add('is-label-hidden');
    } else {
      el.classList.remove('is-label-hidden');
      placedBoxes.push(box);
    }
  }
}

function populateMapFilters(allStores) {
  const distSel = $('#mapDistrictFilter');
  if (!distSel) return;

  const curDist = distSel.value || 'all';
  const danangStores = (allStores || []).filter((s) => (s.province || 'TP. Đà Nẵng') === 'TP. Đà Nẵng');
  const districts = [...new Set(danangStores.map((s) => s.district).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
  distSel.innerHTML = '<option value="all">Tất cả quận Đà Nẵng</option>' +
    districts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
  distSel.value = districts.includes(curDist) ? curDist : 'all';
}

function getFilteredMapStores() {
  const q = normalizeViText($('#mapStoreSearch')?.value || '');
  const dist = $('#mapDistrictFilter')?.value || 'all';
  return (state.stores || []).filter((s) => {
    const sProv = s.province || 'TP. Đà Nẵng';
    if (sProv !== 'TP. Đà Nẵng') return false;
    if (dist !== 'all' && s.district !== dist) return false;
    if (q) {
      const hay = normalizeViText(`${s.name} ${s.address} ${s.district} ${sProv} ${s.ownerName || ''} ${s.category || ''}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function storeCategoryEmoji(cat) {
  return { bakery: '🥐', cafe: '☕', restaurant: '🍱', healthy: '🥗', grocery: '🧺', convenience: '🏪' }[cat] || '🏪';
}

function buildStoreAvatarMarkup(s, extraCls = '') {
  const avatarSrc = s.ownerAvatar || s.previewImage || '';
  const initial = (s.name || 'L').trim().charAt(0).toUpperCase() || 'L';
  if (avatarSrc) {
    return `<div class="vn-store-avatar ${extraCls}"><img src="${esc(avatarSrc)}" alt="${esc(s.name)}" onerror="this.remove();this.parentNode.textContent='${esc(initial)}'" /></div>`;
  }
  return `<div class="vn-store-avatar ${extraCls}">${esc(initial)}</div>`;
}

function buildStorePopupHtml(s) {
  const distTxt = s.distanceKm != null ? `Cách bạn <b>${s.distanceKm} km</b>` : '';
  const ratingVal = Number(s.rating || 0).toFixed(1);
  return `
    <div class="vn-popup-card">
      <div class="vn-popup-head">
        ${buildStoreAvatarMarkup(s)}
        <div class="vn-popup-title-wrap">
          <strong>${esc(s.name)}</strong>
          <div class="vn-popup-meta">★ ${ratingVal} · ${s.verified ? '✅ Đã xác minh' : 'Cửa hàng'}</div>
        </div>
      </div>
      <div class="vn-popup-info">
        <div>📍 ${esc(s.address)}</div>
        <div>🏙️ ${esc(s.district)}${s.province ? `, ${esc(s.province)}` : ''}</div>
        <div>📦 Đang mở: <b>${Number(s.activeBoxCount || 0)}</b> gói${distTxt ? ` · ${distTxt}` : ''}</div>
      </div>
      <button type="button" class="btn btn-primary btn-sm vn-popup-btn" data-open-store="${Number(s.id)}">Xem chi tiết cửa hàng →</button>
    </div>`;
}

function renderMapStoreSidebar(filteredStores) {
  const listEl = $('#mapStoreList');
  const missingBanner = $('#mapMissingCoordBanner');
  const countBadge = $('#mapStoreCountBadge');
  const visibleNote = $('#mapVisibleStoresNote');
  if (!listEl) return;

  const validStores = filteredStores.filter((s) => s.hasCoordinates);
  const missingStores = filteredStores.filter((s) => !s.hasCoordinates);

  if (countBadge) countBadge.textContent = `${filteredStores.length} quán`;
  if (visibleNote) visibleNote.textContent = `${validStores.length}/${filteredStores.length} quán tại Đà Nẵng trên bản đồ`;

  if (missingBanner) {
    if (missingStores.length > 0) {
      missingBanner.classList.remove('hidden');
      missingBanner.innerHTML = `
        <strong>⚠️ ${missingStores.length} cửa hàng chưa có tọa độ bản đồ</strong>
        <p class="small-note" style="margin:4px 0 6px">Hệ thống không tự gắn tọa độ giả. Bạn vẫn có thể xem thông tin chi tiết bên dưới:</p>
        <div class="vn-missing-items">
          ${missingStores.map((s) => `<button type="button" class="vn-missing-link" data-open-store="${Number(s.id)}">• ${esc(s.name)} (${esc(s.district)})</button>`).join('')}
        </div>`;
    } else {
      missingBanner.classList.add('hidden');
      missingBanner.innerHTML = '';
    }
  }

  if (filteredStores.length === 0) {
    listEl.innerHTML = '<div class="vn-store-empty">Không tìm thấy cửa hàng nào khớp từ khóa hoặc khu vực đã chọn.</div>';
    return;
  }

  listEl.innerHTML = filteredStores
    .map((s) => {
      const distLabel = s.hasCoordinates && s.distanceKm != null ? `${s.distanceKm} km` : 'Chưa có tọa độ';
      return `
      <div class="vn-store-item ${s.hasCoordinates ? '' : 'is-no-coord'}" data-focus-store="${Number(s.id)}">
        ${buildStoreAvatarMarkup(s, 'vn-store-avatar--sm')}
        <div class="vn-store-item-body">
          <div class="vn-store-item-title">${esc(s.name)}</div>
          <div class="vn-store-item-sub">📍 ${esc(s.address)}</div>
          <div class="vn-store-item-tags">
            <span class="vn-tag ${Number(s.activeBoxCount || 0) > 0 ? 'is-open' : 'is-empty'}">${Number(s.activeBoxCount || 0)} gói</span>
            <span class="vn-tag">${esc(distLabel)}</span>
          </div>
        </div>
        <button type="button" class="btn btn-outline btn-sm vn-store-detail-btn" data-open-store="${Number(s.id)}">Chi tiết</button>
      </div>`;
    })
    .join('');

  listEl.querySelectorAll('[data-focus-store]').forEach((item) => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('[data-open-store]')) return;
      const sid = Number(item.dataset.focusStore);
      const marker = state.storeMarkersById.get(sid);
      if (marker && state.map) {
        state.map.setView(marker.getLatLng(), Math.max(state.map.getZoom(), 14), { animate: !prefersReducedMotion() });
        marker.openPopup();
      } else {
        openStoreDetailModal(sid);
      }
    });
  });

  listEl.querySelectorAll('[data-open-store]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openStoreDetailModal(Number(btn.dataset.openStore));
    });
  });
  missingBanner?.querySelectorAll('[data-open-store]').forEach((btn) => {
    btn.addEventListener('click', () => openStoreDetailModal(Number(btn.dataset.openStore)));
  });
}

function renderStoreMarkersOnMap(filteredStores) {
  if (!state.map || !state.mapLayerGroup) return;
  state.mapLayerGroup.clearLayers();
  state.storeMarkersById.clear();

  const userLat = state.userLocation?.lat ?? DANANG_FIXED_LOCATION.lat;
  const userLng = state.userLocation?.lng ?? DANANG_FIXED_LOCATION.lng;
  const userLabel = state.userLocation?.label || DANANG_FIXED_LOCATION.label;
  const radiusM = Number(state.smartProfile?.maxDistanceKm || 3.5) * 1000;

  if (Number.isFinite(Number(userLat)) && Number.isFinite(Number(userLng))) {
    L.circleMarker([Number(userLat), Number(userLng)], {
      pane: 'pane-stores',
      radius: 8,
      color: '#1d4ed8',
      weight: 2.5,
      fillColor: '#3b82f6',
      fillOpacity: 0.95
    })
      .bindPopup(`<strong>📍 ${esc(userLabel)}</strong><br>Bán kính tìm kiếm: ${(radiusM / 1000).toFixed(1)} km`)
      .addTo(state.mapLayerGroup);

    L.circle([Number(userLat), Number(userLng)], {
      pane: 'pane-stores',
      radius: radiusM,
      color: '#2563eb',
      fillColor: '#3b82f6',
      fillOpacity: 0.08,
      weight: 1.5,
      dashArray: '4 4'
    }).addTo(state.mapLayerGroup);
  }

  for (const s of filteredStores) {
    if (!s.hasCoordinates) continue;
    const isOpen = Number(s.activeBoxCount || 0) > 0;
    const markerIcon = L.divIcon({
      className: 'vn-store-pin-wrap',
      iconSize: [38, 42],
      iconAnchor: [19, 40],
      popupAnchor: [0, -34],
      html: `
        <div class="vn-store-pin ${isOpen ? 'is-open' : 'is-empty'}">
          <span class="vn-pin-ico">${storeCategoryEmoji(s.category)}</span>
          <span class="vn-pin-count">${Number(s.activeBoxCount || 0)}</span>
        </div>`
    });
    const marker = L.marker([s.lat, s.lng], { icon: markerIcon, pane: 'pane-stores' })
      .bindPopup(buildStorePopupHtml(s), { maxWidth: 290, className: 'vn-store-popup' })
      .addTo(state.mapLayerGroup);
    state.storeMarkersById.set(Number(s.id), marker);
  }
}

function applyMapPreset(presetKey, autoFitStores = false) {
  if (!state.map) return;
  $$('[data-map-preset]').forEach((b) => b.classList.toggle('is-active', b.dataset.mapPreset === presetKey));
  if (presetKey === 'danang' && autoFitStores) {
    const valid = getFilteredMapStores().filter((s) => s.hasCoordinates);
    if (valid.length > 0) {
      const bounds = L.latLngBounds(valid.map((s) => [s.lat, s.lng]));
      state.map.fitBounds(bounds.pad(0.25), { maxZoom: 13 });
      return;
    }
  }
  const p = MAP_PRESETS[presetKey] || MAP_PRESETS.vietnam;
  if (p.bounds) {
    state.map.fitBounds(p.bounds, { padding: [16, 16] });
  } else if (p.center) {
    state.map.setView(p.center, p.zoom, { animate: !prefersReducedMotion() });
  }
}

function refreshStoreMapFilterView(panToFiltered = false) {
  const filtered = getFilteredMapStores();
  renderMapStoreSidebar(filtered);
  renderStoreMarkersOnMap(filtered);
  if (panToFiltered && state.map) {
    const valid = filtered.filter((s) => s.hasCoordinates);
    if (valid.length === 1) {
      state.map.setView([valid[0].lat, valid[0].lng], 14, { animate: !prefersReducedMotion() });
    } else if (valid.length > 1) {
      const bounds = L.latLngBounds(valid.map((s) => [s.lat, s.lng]));
      state.map.fitBounds(bounds.pad(0.22), { maxZoom: 13 });
    }
  }
}

async function openStoreDetailModal(storeId) {
  const body = $('#storeDetailBody');
  const modal = $('#storeDetailModal');
  if (!body || !modal) return;
  body.innerHTML = '<div class="home-state" role="status">Đang tải thông tin cửa hàng...</div>';
  modal.classList.remove('hidden');
  try {
    const lat = state.userLocation?.lat || state.smartProfile?.lat || 16.0738;
    const lng = state.userLocation?.lng || state.smartProfile?.lng || 108.1499;
    const { store, boxes = [] } = await api(`/api/stores/${storeId}?lat=${lat}&lng=${lng}`);
    const ratingVal = Number(store.rating || 0).toFixed(1);
    const mapsLink = store.hasCoordinates
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${store.lat},${store.lng}`)}`
      : null;

    body.innerHTML = `
      <div class="vn-sd-header">
        ${buildStoreAvatarMarkup(store, 'vn-store-avatar--lg')}
        <div class="vn-sd-head-info">
          <div class="pd-seller-title-row">
            <h2 style="margin:0">${esc(store.name)}</h2>
            ${store.verified ? '<span class="pill-green">✅ Đã xác minh</span>' : ''}
          </div>
          ${store.ownerName ? `<div class="small-note muted">Chủ gian hàng: <strong>${esc(store.ownerName)}</strong></div>` : ''}
          <div class="pd-seller-stats">
            <span class="pd-rating-badge">★ ${ratingVal} / 5.0</span>
            <span>· ${Number(store.completedOrders || 0)} đơn đã giao</span>
            <span>· ${esc(store.province || 'TP. Đà Nẵng')}</span>
          </div>
        </div>
      </div>

      <div class="vn-sd-info">
        <div><strong>📍 Địa chỉ:</strong> ${esc(store.address)} (${esc(store.district)}, ${esc(store.province || 'TP. Đà Nẵng')})</div>
        <div><strong>🧭 Tọa độ GPS:</strong> ${store.hasCoordinates ? `${store.lat.toFixed(5)}, ${store.lng.toFixed(5)}${store.distanceKm != null ? ` · Cách bạn ${store.distanceKm} km` : ''}` : '<span class="error-text">Cửa hàng chưa cập nhật tọa độ trên bản đồ</span>'}</div>
        ${store.phone ? `<div><strong>📞 Điện thoại:</strong> <a href="tel:${esc(store.phone)}" class="pd-phone-link">${esc(store.phone)}</a></div>` : ''}
        ${store.description ? `<p class="muted small-note" style="margin-top:6px">${esc(store.description)}</p>` : ''}
      </div>

      <div class="vn-sd-actions">
        <button type="button" class="btn btn-sm contact-seller-btn" id="sdContactSellerBtn">💬 Liên hệ với người bán</button>
        ${mapsLink ? `<a href="${mapsLink}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Chỉ đường Google Maps ↗</a>` : ''}
        ${store.hasCoordinates ? `<button type="button" class="btn btn-secondary btn-sm" id="sdFocusOnMapBtn">📍 Xem vị trí trên bản đồ</button>` : ''}
      </div>

      <div class="vn-sd-boxes">
        <h4>🛍️ Gói thực phẩm đang mở bán (${boxes.length})</h4>
        ${boxes.length === 0
          ? '<p class="muted small-note">Hiện cửa hàng chưa có gói thực phẩm nào đang mở bán.</p>'
          : `<div class="vn-sd-box-list">
              ${boxes.map((b) => `
                <button type="button" class="vn-sd-box-item" data-sd-open-box="${Number(b.id)}">
                  ${foodImg(b.imageUrl, b.category, b.title, 'compact-thumb')}
                  <div style="flex:1;min-width:0;text-align:left">
                    <strong>${esc(b.title)}</strong>
                    <div class="small-note muted" style="margin:2px 0 0">Còn ${Math.min(b.quantityLeft, b.quantityTotal)}/${b.quantityTotal} · Nhận ${esc(b.pickupStart)}–${esc(b.pickupEnd)}</div>
                  </div>
                  <div class="price-now">${b.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(b.rescuePrice)}</div>
                </button>`).join('')}
            </div>`}
      </div>`;

    $('#sdContactSellerBtn')?.addEventListener('click', () => contactSeller({ storeId: store.id, store }));

    $('#sdFocusOnMapBtn')?.addEventListener('click', () => {
      modal.classList.add('hidden');
      const marker = state.storeMarkersById.get(Number(store.id));
      if (marker && state.map) {
        state.map.setView(marker.getLatLng(), 15, { animate: !prefersReducedMotion() });
        marker.openPopup();
        $('#storeMapSection')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
      }
    });

    body.querySelectorAll('[data-sd-open-box]').forEach((btn) => {
      btn.addEventListener('click', () => {
        modal.classList.add('hidden');
        openProductDetail(Number(btn.dataset.sdOpenBox));
      });
    });
  } catch (err) {
    body.innerHTML = `<div class="home-state is-error" role="alert">${esc(err.message || 'Không tải được thông tin cửa hàng.')}</div>`;
  }
}

function resetLocateButton(btn) {
  if (!btn) return;
  btn.disabled = false;
  btn.textContent = '📍 Vị trí tôi';
}

function getCurrentPositionWithFallback() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        if (err && err.code !== 1) {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 12000,
            maximumAge: 300000
          });
        } else {
          reject(err);
        }
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 }
    );
  });
}

async function locateCurrentUser() {
  if (!navigator.geolocation) {
    toast('Trình duyệt của bạn không hỗ trợ định vị GPS.', true);
    return;
  }
  const host = window.location.hostname;
  if (!window.isSecureContext && host !== 'localhost' && host !== '127.0.0.1') {
    toast('Định vị GPS yêu cầu kết nối HTTPS (hoặc localhost).', true);
    return;
  }
  const btn = $('#mapLocateMeBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Đang định vị...';
  }
  try {
    const pos = await getCurrentPositionWithFallback();
    state.userLocation = {
      lat: Number(pos.coords.latitude.toFixed(6)),
      lng: Number(pos.coords.longitude.toFixed(6)),
      label: 'Vị trí hiện tại của bạn (GPS)'
    };
    resetLocateButton(btn);
    toast('Đã xác định vị trí hiện tại của bạn!');
    await loadStoresAndBoxes();
    if (state.map) {
      state.map.invalidateSize({ pan: false });
      state.map.setView([state.userLocation.lat, state.userLocation.lng], 14, { animate: !prefersReducedMotion() });
    }
  } catch (err) {
    resetLocateButton(btn);
    let msg = 'Không thể lấy vị trí hiện tại. Vui lòng thử lại sau.';
    if (err?.code === 1) {
      msg = 'Bạn chưa cấp quyền truy cập vị trí. Hãy cho phép định vị để xem cửa hàng gần bạn.';
    } else if (err?.code === 2) {
      msg = 'Thiết bị chưa xác định được vị trí mạng/GPS. Hãy bật Dịch vụ vị trí và thử lại.';
    } else if (err?.code === 3) {
      msg = 'Quá thời gian chờ định vị GPS. Vui lòng thử lại.';
    }
    toast(msg, true);
  }
}

async function renderDanangMap() {
  const el = $('#danangMap');
  if (!el) return;
  populateMapFilters(state.stores || []);
  const filtered = getFilteredMapStores();
  renderMapStoreSidebar(filtered);

  if (!window.L) {
    el.innerHTML = '<div style="padding:16px"><strong>Bản đồ Việt Nam &amp; Cửa hàng LOOP:</strong><br>' +
      filtered.map((s) => `• ${esc(s.name)} (${esc(s.district)}, ${esc(s.province || 'Đà Nẵng')})`).join('<br>') +
      '</div>';
    return;
  }

  if (!state.map) {
    state.map = L.map('danangMap', {
      minZoom: 2,
      maxZoom: 18,
      zoomControl: true,
      worldCopyJump: true,
      maxBounds: [[-85, -180], [85, 180]],
      maxBoundsViscosity: 0.6
    });

    state.map.createPane('pane-tiles').style.zIndex = 150;
    state.map.createPane('pane-vietnam').style.zIndex = 230;
    state.map.createPane('pane-borders').style.zIndex = 270;
    state.map.createPane('pane-labels').style.zIndex = 450;
    state.map.createPane('pane-stores').style.zIndex = 620;

    state.mapStreetLayer = createWorldStreetTileLayer({
      pane: 'pane-tiles',
      opacity: 0.96
    }).addTo(state.map);

    state.mapLayerGroup = L.layerGroup().addTo(state.map);

    state.map.on('popupopen', (e) => {
      const popupEl = e.popup.getElement();
      popupEl?.querySelectorAll('[data-open-store]').forEach((btn) => {
        btn.addEventListener('click', () => openStoreDetailModal(Number(btn.dataset.openStore)));
      });
    });

    state.map.on('zoomend moveend', () => {
      syncStreetUnderlayVisibility();
      updateMapLabelsVisibility();
    });

    if (typeof ResizeObserver === 'function' && !state.mapResizeObserver) {
      state.mapResizeObserver = new ResizeObserver(() => {
        state.map?.invalidateSize({ pan: false });
        updateMapLabelsVisibility();
      });
      state.mapResizeObserver.observe(el);
    }

    // Mặc định hiển thị TP. Đà Nẵng, đồng thời hỗ trợ thu nhỏ ra toàn Việt Nam & bản đồ thế giới
    state.map.setView([16.062, 108.205], 12);
    state.mapInitialFitDone = true;

    // Vùng chủ quyền Quần đảo Hoàng Sa & Trường Sa (luôn hiển thị rõ kể cả ở góc nhìn thế giới)
    const archZones = [
      { lat: 16.45, lng: 111.95, radius: 115000, title: 'Quần đảo Hoàng Sa (TP. Đà Nẵng, Việt Nam)' },
      { lat: 9.55, lng: 114.25, radius: 270000, title: 'Quần đảo Trường Sa (Tỉnh Khánh Hòa, Việt Nam)' }
    ];
    for (const z of archZones) {
      L.circle([z.lat, z.lng], {
        pane: 'pane-borders',
        radius: z.radius,
        color: '#b45309',
        weight: 1.5,
        dashArray: '5 4',
        fillColor: '#fde68a',
        fillOpacity: 0.14
      })
        .bindTooltip(z.title, { sticky: true, className: 'vn-map-tooltip' })
        .addTo(state.map);
    }

    // Nhãn địa danh biển và đảo/quần đảo Việt Nam
    state.mapLabels = VIETNAM_GEO_LABELS.map((cfg) => {
      const isIsland = cfg.kind === 'archipelago' || cfg.kind === 'island' || cfg.kind === 'island_detail';
      const cls = `vn-geo-label is-${cfg.kind}`;
      const icon = L.divIcon({
        className: 'vn-geo-label-wrap',
        iconSize: [0, 0],
        iconAnchor: [0, 0],
        html: `<div class="${cls}">${isIsland ? '<span class="vn-island-dot"></span>' : ''}<span class="vn-lbl-name">${esc(cfg.name)}</span>${cfg.sub ? `<span class="vn-lbl-sub">${esc(cfg.sub)}</span>` : ''}</div>`
      });
      const marker = L.marker([cfg.lat, cfg.lng], {
        icon,
        pane: 'pane-labels',
        interactive: isIsland || cfg.kind === 'city'
      }).addTo(state.map);

      if (isIsland) {
        marker.bindPopup(
          `<strong>🏝️ ${esc(cfg.name)}</strong>${cfg.sub ? `<br>Thuộc: ${esc(cfg.sub)}` : ''}<br><span class="small-note muted">Tọa độ: ${cfg.lat.toFixed(3)}°N, ${cfg.lng.toFixed(3)}°E</span>`
        );
      }
      return { cfg, marker };
    });

    syncStreetUnderlayVisibility();
    updateMapLabelsVisibility();

    const geo = await loadVietnamGeoData();
    if (geo?.provinces && state.map) {
      state.vnProvincesLayer = L.geoJSON(geo.provinces, {
        pane: 'pane-vietnam',
        style: (feature) => getProvinceStyle(feature, state.map.getZoom()),
        onEachFeature: (feature, layer) => {
          const label = feature.properties?.nameVi || feature.properties?.name;
          if (label) {
            layer.bindTooltip(label, { sticky: true, direction: 'top', className: 'vn-map-tooltip' });
            layer.on('tooltipopen', () => {
              if (state.map && state.map.getZoom() >= 10 && !feature.properties?.isArchipelago) {
                layer.closeTooltip();
              }
            });
          }
          if (!feature.properties?.isArchipelago) {
            layer.on({
              mouseover: (ev) => {
                if (state.map && state.map.getZoom() < 10) {
                  ev.target.setStyle({ fillOpacity: 0.42, weight: 1.4 });
                }
              },
              mouseout: (ev) => {
                if (state.map) {
                  ev.target.setStyle(getProvinceStyle(feature, state.map.getZoom()));
                }
              }
            });
          }
        }
      }).addTo(state.map);
      syncStreetUnderlayVisibility();
    }
    if (geo?.borders && state.map) {
      L.geoJSON(geo.borders, {
        pane: 'pane-borders',
        interactive: false,
        style: { color: '#fff1f2', weight: 3.6, opacity: 0.85 }
      }).addTo(state.map);
      L.geoJSON(geo.borders, {
        pane: 'pane-borders',
        style: { color: '#9f1239', weight: 2, dashArray: '7 4', opacity: 0.92 },
        onEachFeature: (feature, layer) => {
          if (feature.properties?.labelVi) {
            layer.bindTooltip(feature.properties.labelVi, { sticky: true, className: 'vn-map-tooltip' });
          }
        }
      }).addTo(state.map);
    }
  }

  renderStoreMarkersOnMap(filtered);
  setTimeout(() => {
    state.map?.invalidateSize({ pan: false });
    updateMapLabelsVisibility();
  }, 160);
}

/* ==================== PRODUCT DETAIL VIEW ==================== */
let productDetailReqSeq = 0;

function renderProductDetailSkeleton() {
  return `
    <div class="pd-topbar">
      <button type="button" class="btn btn-outline btn-sm" id="pdBackBtn">← Quay lại</button>
      <div class="pd-skeleton-line" style="width:220px;height:18px"></div>
    </div>
    <div class="pd-main-grid pd-skeleton" aria-busy="true" aria-label="Đang tải chi tiết sản phẩm">
      <div class="card pd-gallery-card">
        <div class="pd-skeleton-box" style="aspect-ratio:16/10;border-radius:16px"></div>
        <div class="pd-skeleton-thumbs">
          <div class="pd-skeleton-box"></div>
          <div class="pd-skeleton-box"></div>
          <div class="pd-skeleton-box"></div>
        </div>
      </div>
      <div class="card pd-summary-card">
        <div class="pd-skeleton-line" style="width:45%;height:22px"></div>
        <div class="pd-skeleton-line" style="width:90%;height:32px;margin-top:12px"></div>
        <div class="pd-skeleton-line" style="width:55%;height:28px;margin-top:14px"></div>
        <div class="pd-skeleton-box" style="height:110px;border-radius:14px;margin-top:16px"></div>
        <div class="pd-skeleton-box" style="height:82px;border-radius:14px;margin-top:14px"></div>
        <div class="pd-skeleton-line" style="width:100%;height:46px;margin-top:16px"></div>
      </div>
    </div>`;
}

function renderProductDetailError({ title, message, canRetry = false }) {
  return `
    <div class="pd-topbar">
      <button type="button" class="btn btn-outline btn-sm" id="pdBackBtn">← Quay lại</button>
    </div>
    <div class="card pd-error-card" role="alert">
      <div class="pd-error-icon" aria-hidden="true">📦</div>
      <h2>${esc(title)}</h2>
      <p class="muted">${esc(message)}</p>
      <div class="pd-error-actions">
        <button type="button" class="btn btn-primary" id="pdErrorBackBtn">← Quay lại trang trước</button>
        ${canRetry ? '<button type="button" class="btn btn-secondary" id="pdRetryBtn">↻ Thử lại</button>' : ''}
        <button type="button" class="btn btn-outline" id="pdExploreBtn">Khám phá sản phẩm khác</button>
      </div>
    </div>`;
}

async function shareProduct(box) {
  const url = `${window.location.origin}/product/${box.id}`;
  const shareData = {
    title: `${box.title} · LOOP Đà Nẵng`,
    text: `${box.title} tại ${box.storeName} (${box.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(box.rescuePrice)})`,
    url
  };
  if (navigator.share) {
    try {
      await navigator.share(shareData);
      toast('Đã mở chia sẻ sản phẩm!');
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
    } else {
      const tmp = document.createElement('input');
      tmp.value = url;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      tmp.remove();
    }
    toast('🔗 Đã sao chép đường dẫn sản phẩm!');
  } catch {
    toast(`Đường dẫn sản phẩm: ${url}`);
  }
}

function openContactSellerModal(box) {
  if (!requireLoginForAction(box.id, 1, 'contact_seller')) return;
  const body = $('#contactSellerBody');
  if (!body) return;
  const sellerName = box.storeName || box.ownerName || 'Người đăng sản phẩm';
  const phone = box.storePhone ? String(box.storePhone).trim() : '';
  const ratingVal = Number(box.storeRating || 0).toFixed(1);

  body.innerHTML = `
    <h2 style="margin:0 0 6px">💬 Liên hệ người đăng</h2>
    <p class="muted small-note" style="margin:0 0 14px">Gửi câu hỏi về thành phần, giờ nhận hoặc tình trạng gói thực phẩm.</p>
    <div class="pd-seller-mini">
      <div class="pd-seller-avatar" id="contactSellerAvatar"></div>
      <div class="pd-seller-meta">
        <strong>${esc(sellerName)}</strong>
        ${box.ownerName && box.ownerName !== sellerName ? `<div class="small-note muted" style="margin:2px 0 0">Người phụ trách: ${esc(box.ownerName)}</div>` : ''}
        <div class="small-note muted" style="margin:2px 0 0">★ ${ratingVal} · 📍 ${esc(box.storeDistrict || 'Đà Nẵng')}</div>
      </div>
    </div>
    ${phone ? `
      <div class="pd-contact-phone">
        <span>📞 Điện thoại cửa hàng:</span>
        <a href="tel:${esc(phone)}" class="pd-phone-link">${esc(phone)}</a>
      </div>` : ''}
    <form id="contactSellerForm" class="form-stack">
      <label>
        Nội dung tin nhắn cho người đăng
        <textarea id="contactMsgInput" rows="4" minlength="3" maxlength="1000" required placeholder="Xin chào, tôi muốn hỏi thêm về gói '${esc(box.title)}'..."></textarea>
      </label>
      <div id="contactFormFeedback" class="auth-error hidden" role="alert"></div>
      <div class="modal-action-btns">
        <button type="button" class="btn btn-outline btn-action" id="contactCancelBtn">Đóng</button>
        <button type="submit" class="btn btn-primary btn-action" id="contactSubmitBtn">Gửi tin nhắn</button>
      </div>
    </form>`;

  renderAvatarEl(
    $('#contactSellerAvatar'),
    { name: box.ownerName || sellerName, avatar: box.ownerAvatar || '' },
    sellerName.charAt(0).toUpperCase() || 'L'
  );

  $('#contactCancelBtn').addEventListener('click', () => $('#contactSellerModal').classList.add('hidden'));
  $('#contactSellerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#contactMsgInput').value.trim();
    const fb = $('#contactFormFeedback');
    fb.classList.add('hidden');
    if (msg.length < 3) {
      fb.textContent = 'Vui lòng nhập nội dung tối thiểu 3 ký tự.';
      fb.classList.remove('hidden');
      return;
    }
    const submitBtn = $('#contactSubmitBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang gửi...';
    try {
      const res = await api(`/api/boxes/${box.id}/contact`, {
        method: 'POST',
        body: { message: msg }
      });
      $('#contactSellerModal').classList.add('hidden');
      toast(res.message || 'Đã gửi tin nhắn tới người đăng!');
    } catch (err) {
      if (err.status === 401) {
        $('#contactSellerModal').classList.add('hidden');
        handleUnauthorizedSession('contact_seller', box.id, 1);
        return;
      }
      fb.textContent = err.message || 'Không thể gửi tin nhắn.';
      fb.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Gửi tin nhắn';
    }
  });
  $('#contactSellerModal').classList.remove('hidden');
  setTimeout(() => $('#contactMsgInput')?.focus(), 50);
}

function renderProductDetailLocationMap(box) {
  const mapEl = $('#pdLocationMap');
  if (!mapEl) return;
  const hasCoords = box.lat !== null && box.lng !== null && Number.isFinite(Number(box.lat)) && Number.isFinite(Number(box.lng)) && !(Number(box.lat) === 0 && Number(box.lng) === 0);
  const lat = Number(box.lat);
  const lng = Number(box.lng);
  if (!window.L || !hasCoords) {
    mapEl.innerHTML = `<div class="pd-map-fallback">📍 ${esc(box.storeAddress || 'Đang cập nhật địa điểm')}${!hasCoords ? '<br><small class="muted">Cửa hàng chưa cập nhật tọa độ GPS.</small>' : ''}</div>`;
    return;
  }
  try {
    if (state.pdMap) {
      state.pdMap.remove();
      state.pdMap = null;
    }
    const m = L.map('pdLocationMap', { scrollWheelZoom: false }).setView([lat, lng], 15);
    createWorldStreetTileLayer().addTo(m);
    L.marker([lat, lng])
      .bindPopup(`<strong>${esc(box.storeName)}</strong><br>${esc(box.storeAddress)}`)
      .addTo(m)
      .openPopup();
    state.pdMap = m;
    setTimeout(() => m.invalidateSize(), 180);
  } catch {
    mapEl.innerHTML = `<div class="pd-map-fallback">📍 ${esc(box.storeAddress || 'TP. Đà Nẵng')}</div>`;
  }
}

function renderProductDetail(box, opts = {}) {
  const root = $('#productDetailRoot');
  const images = Array.isArray(box.images) && box.images.length > 0
    ? box.images
    : [box.imageUrl || CAT_FALLBACK_IMG[box.category] || '/assets/mixed-box.svg'];
  const fbImg = CAT_FALLBACK_IMG[box.category] || '/assets/mixed-box.svg';
  const pct = box.originalPrice > 0 ? Math.max(0, Math.round((1 - box.rescuePrice / box.originalPrice) * 100)) : 0;
  const savedPerUnit = Math.max(0, Number(box.originalPrice || 0) - Number(box.rescuePrice || 0));
  const status = productStatus(box);
  const qtyLeft = Number(box.quantityLeft) || 0;
  const qtyTotal = Math.max(Number(box.quantityTotal) || qtyLeft, qtyLeft, 1);
  const stockPct = Math.round((qtyLeft / qtyTotal) * 100);
  const isAvailable = box.status === 'active' && qtyLeft > 0;
  const isFav = state.favorites.has(Number(box.id)) || Boolean(box.isFavorited);
  if (isFav) state.favorites.add(Number(box.id));
  const postedText = fmtPostedFull(box.createdAt) || 'Đang cập nhật';
  const sellerName = box.storeName || box.ownerName || 'Cửa hàng đối tác';
  const ratingText = Number(box.storeRating || 0).toFixed(1);
  const completedCount = Number(box.storeCompletedOrders || 0);
  const dietaryTags = Array.isArray(box.dietaryTags) ? box.dietaryTags : [];
  const mapsUrl = Number.isFinite(Number(box.lat)) && Number.isFinite(Number(box.lng))
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${box.lat},${box.lng}`)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${box.storeAddress || ''} Đà Nẵng`)}`;

  root.innerHTML = `
    <div class="pd-topbar">
      <button type="button" class="btn btn-outline btn-sm pd-back-btn" id="pdBackBtn">← Quay lại</button>
      <nav class="pd-breadcrumb" aria-label="Điều hướng">
        <button type="button" class="pd-crumb-link" id="pdHomeCrumb">Trang chủ</button>
        <span aria-hidden="true">/</span>
        <span>${esc(catLabel(box.category))}</span>
        <span aria-hidden="true">/</span>
        <span class="pd-crumb-current">${esc(box.title)}</span>
      </nav>
      <button type="button" class="btn btn-outline btn-sm pd-share-top" id="pdShareBtn">🔗 Chia sẻ</button>
    </div>

    ${!isAvailable ? `
      <div class="pd-unavailable-banner" role="status">
        <div>
          <strong>${qtyLeft <= 0 || box.status === 'sold_out' ? '😔 Sản phẩm này đã hết hàng' : '⏸️ Sản phẩm hiện đang tạm ngưng nhận'}</strong>
          <span>Bạn vẫn có thể lưu yêu thích hoặc quay lại để khám phá các gói còn hàng khác gần bạn.</span>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="pdBrowseOtherBtn">Xem sản phẩm khác</button>
      </div>` : ''}

    <div class="pd-main-grid">
      <!-- Left: Multi-image Gallery -->
      <section class="card pd-gallery-card" aria-label="Hình ảnh sản phẩm">
        <div class="pd-hero-frame">
          <img id="pdMainImage" src="${esc(images[0])}" alt="${esc(box.title)}" onerror="this.onerror=null;this.src='${esc(fbImg)}'" />
          ${pct > 0 ? `<span class="pd-discount-badge">-${pct}%</span>` : ''}
          <span class="home-status pd-status-badge is-${status.tone}">${esc(status.text)}</span>
          ${images.length > 1 ? `
            <button type="button" class="pd-gallery-nav prev" id="pdImgPrev" aria-label="Ảnh trước">‹</button>
            <button type="button" class="pd-gallery-nav next" id="pdImgNext" aria-label="Ảnh tiếp theo">›</button>
            <span class="pd-gallery-counter" id="pdImgCounter">1 / ${images.length}</span>
          ` : ''}
        </div>
        ${images.length > 1 ? `
          <div class="pd-thumbs" id="pdThumbs" role="tablist" aria-label="Chọn ảnh sản phẩm">
            ${images.map((imgUrl, idx) => `
              <button type="button" class="pd-thumb ${idx === 0 ? 'is-active' : ''}" data-pd-thumb="${idx}" aria-label="Xem ảnh ${idx + 1}">
                <img src="${esc(imgUrl)}" alt="${esc(box.title)} - ảnh ${idx + 1}" onerror="this.onerror=null;this.src='${esc(fbImg)}'" />
              </button>`).join('')}
          </div>` : ''}
      </section>

      <!-- Right: Purchase & Core Info -->
      <section class="card pd-summary-card" aria-label="Thông tin sản phẩm">
        <div class="pd-badges-row">
          <span class="pill-green">${esc(catLabel(box.category))}</span>
          ${box.matchScore != null ? `<span class="pd-match-pill">⚡ ${box.matchScore}% Smart Match</span>` : ''}
          <span class="pd-posted-pill">🕒 Đăng ${esc(postedText)}</span>
        </div>

        <h1 class="pd-title">${esc(box.title)}</h1>

        <div class="pd-price-panel">
          <div class="pd-price-main">
            <span class="pd-price-now" id="pdUnitPrice">${box.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(box.rescuePrice)}</span>
            ${box.originalPrice > box.rescuePrice ? `<span class="pd-price-orig">${fmtVnd(box.originalPrice)}</span>` : ''}
            ${pct > 0 ? `<span class="discount-tag">Tiết kiệm ${pct}%</span>` : ''}
          </div>
          ${savedPerUnit > 0 ? `<div class="small-note pd-save-note">Giảm ${fmtVnd(savedPerUnit)} mỗi phần so với giá gốc</div>` : ''}
        </div>

        <div class="pd-quick-facts">
          <div class="pd-fact">
            <span class="pd-fact-lbl">Tình trạng</span>
            <strong class="pd-fact-val pd-tone-${status.tone}">${esc(status.text)}</strong>
          </div>
          <div class="pd-fact">
            <span class="pd-fact-lbl">Số lượng hiện có</span>
            <strong class="pd-fact-val">${isAvailable ? `Còn ${qtyLeft}/${qtyTotal} phần` : '0 phần (Đã hết)'}</strong>
          </div>
          <div class="pd-fact">
            <span class="pd-fact-lbl">Khung giờ nhận</span>
            <strong class="pd-fact-val">${esc(box.pickupStart)} – ${esc(box.pickupEnd)}</strong>
          </div>
          <div class="pd-fact">
            <span class="pd-fact-lbl">Khoảng cách</span>
            <strong class="pd-fact-val">${box.distanceKm != null ? `${box.distanceKm} km` : esc(box.storeDistrict || 'Đà Nẵng')}</strong>
          </div>
        </div>

        <div class="stock-meter pd-stock-meter" aria-label="Còn ${qtyLeft} trên ${qtyTotal} phần">
          <div class="stock-head">
            <span>Tỷ lệ còn lại tại quán</span>
            <span><b>${qtyLeft}</b>/${qtyTotal} phần</span>
          </div>
          <div class="stock-track"><div class="stock-fill" style="width:${stockPct}%"></div></div>
        </div>

        <div class="pd-pickup-highlight">
          <div><strong>🕒 Thời gian &amp; phương thức nhận:</strong> ${esc(box.pickupStart)} – ${esc(box.pickupEnd)} · ${esc(box.pickupMethod || 'Nhận trực tiếp tại cửa hàng bằng mã QR LOOP')}</div>
          <div><strong>📍 Địa điểm nhận:</strong> ${esc(box.storeAddress || '')}${box.storeDistrict ? ` (Q. ${esc(box.storeDistrict)})` : ''}</div>
        </div>

        <div class="pd-order-controls ${!isAvailable ? 'is-disabled' : ''}">
          <div class="pd-qty-row">
            <label for="pdOrderQty">Số lượng muốn nhận <span class="muted">(tối đa ${Math.min(5, Math.max(1, qtyLeft))})</span></label>
            <div class="qty-control">
              <button type="button" class="qty-btn" id="pdQtyDecBtn" ${!isAvailable ? 'disabled' : ''}>−</button>
              <input type="number" id="pdOrderQty" min="1" max="${Math.max(1, Math.min(5, qtyLeft))}" value="1" ${!isAvailable ? 'disabled' : ''} />
              <button type="button" class="qty-btn" id="pdQtyIncBtn" ${!isAvailable ? 'disabled' : ''}>+</button>
            </div>
          </div>
          <div class="pd-total-row">
            <span>Tổng thanh toán:</span>
            <div>
              <strong class="price-now" id="pdTotalPrice">${box.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(box.rescuePrice)}</strong>
              <span class="small-note muted" id="pdSavedTotal"></span>
            </div>
          </div>

          <div id="pdPayBlock" class="modal-pay-block hidden">
            <label for="pdOrderPay" style="font-size:0.88rem;font-weight:700;display:block;margin-bottom:6px">Chọn phương thức thanh toán / xác nhận nhận</label>
            <select id="pdOrderPay" class="cart-pay-select">
              <option value="momo">💜 Ví MoMo (Mô phỏng)</option>
              <option value="vnpay">🔵 VNPay QR (Mô phỏng)</option>
              <option value="cash">💵 Tiền mặt khi nhận tại quầy</option>
            </select>
          </div>
        </div>

        <div class="pd-actions-primary">
          <button type="button" class="btn btn-primary pd-btn-claim" id="pdClaimBtn" ${!isAvailable ? 'disabled' : ''}>
            ${isAvailable ? '🤝 Nhận sản phẩm' : 'Đã hết / Ngừng bán'}
          </button>
          <button type="button" class="btn btn-secondary pd-btn-cart" id="pdAddCartBtn" ${!isAvailable ? 'disabled' : ''}>
            🛒 Thêm vào giỏ
          </button>
        </div>

        <div class="pd-actions-secondary">
          <button type="button" class="btn btn-outline pd-btn-fav ${isFav ? 'is-fav' : ''}" id="pdFavBtn" data-box-id="${box.id}" aria-pressed="${isFav}">
            ${isFav ? '❤️ Đã yêu thích' : '🤍 Lưu yêu thích'}
          </button>
          <button type="button" class="btn contact-seller-btn" id="pdContactBtn">
            💬 Liên hệ với người bán
          </button>
          <button type="button" class="btn btn-outline" id="pdShareQuickBtn">
            🔗 Chia sẻ
          </button>
        </div>
      </section>
    </div>

    <!-- Seller / Poster Info Card -->
    <section class="card pd-seller-card" aria-label="Thông tin người đăng">
      <div class="pd-seller-left">
        <div class="pd-seller-avatar pd-seller-avatar--lg" id="pdSellerAvatar"></div>
        <div class="pd-seller-info">
          <div class="pd-seller-title-row">
            <h3>${esc(sellerName)}</h3>
            ${box.storeVerified ? '<span class="pill-green">✅ Đã xác minh</span>' : ''}
          </div>
          ${box.ownerName && box.ownerName !== sellerName ? `<div class="small-note muted" style="margin:2px 0 4px">Người đăng: <strong>${esc(box.ownerName)}</strong></div>` : ''}
          <div class="pd-seller-stats">
            <span class="pd-rating-badge">★ ${ratingText} / 5.0</span>
            <span>· ${completedCount} lượt giao thành công</span>
            ${box.storeDistrict ? `<span>· Q. ${esc(box.storeDistrict)}</span>` : ''}
          </div>
          ${box.storeDescription ? `<p class="muted small-note" style="margin-top:6px">${esc(box.storeDescription)}</p>` : ''}
        </div>
      </div>
      <div class="pd-seller-actions">
        ${box.storePhone ? `<a href="tel:${esc(box.storePhone)}" class="btn btn-outline btn-sm">📞 ${esc(box.storePhone)}</a>` : ''}
        <button type="button" class="btn btn-sm contact-seller-btn" id="pdSellerContactBtn">💬 Liên hệ với người bán</button>
      </div>
    </section>

    <!-- Details & Location Grid -->
    <div class="pd-details-grid">
      <section class="card pd-desc-card" aria-label="Mô tả chi tiết và an toàn thực phẩm">
        <h3>📋 Mô tả chi tiết &amp; Thông tin sản phẩm</h3>
        <p class="pd-description">${esc(box.description)}</p>
        <dl class="pd-spec-list">
          <div><dt>Danh mục</dt><dd>${esc(catLabel(box.category))} (${esc(box.category)})</dd></div>
          <div><dt>Ngày đăng</dt><dd>${esc(postedText)}</dd></div>
          <div><dt>Tình trạng</dt><dd>${esc(status.text)} · Còn ${qtyLeft}/${qtyTotal} phần</dd></div>
          <div><dt>Khối lượng ước tính</dt><dd>${Number(box.weightKg || 0)} kg / phần</dd></div>
          <div><dt>Khuyến nghị dùng</dt><dd>${esc(box.expiryNote || 'Sử dụng trong ngày')}</dd></div>
          <div><dt>Bảo quản</dt><dd>${esc(box.storageCondition || 'Theo hướng dẫn tại cửa hàng')}</dd></div>
          <div><dt>Thành phần dị ứng</dt><dd>${esc(box.allergens || 'Công bố tại cửa hàng')}</dd></div>
          ${dietaryTags.length ? `<div><dt>Nhãn phù hợp</dt><dd class="pd-tags">${dietaryTags.map((t) => `<span class="listing-chip">${esc(t)}</span>`).join('')}</dd></div>` : ''}
        </dl>
      </section>

      <section class="card pd-location-card" aria-label="Địa điểm và cách thức nhận sản phẩm">
        <div class="card-head compact">
          <h3>📍 Địa điểm &amp; Phương thức nhận</h3>
          <a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Mở Google Maps ↗</a>
        </div>
        <div class="pd-location-meta">
          <div><strong>Địa chỉ nhận:</strong> ${esc(box.storeAddress || 'Đang cập nhật')}</div>
          <div><strong>Khu vực:</strong> ${esc(box.storeDistrict ? `Quận ${box.storeDistrict}, TP. Đà Nẵng` : 'TP. Đà Nẵng')}</div>
          <div><strong>Khung giờ nhận:</strong> ${esc(box.pickupStart)} – ${esc(box.pickupEnd)}</div>
          <div><strong>Phương thức nhận:</strong> ${esc(box.pickupMethod || 'Nhận trực tiếp tại cửa hàng bằng mã QR LOOP')}</div>
        </div>
        <div id="pdLocationMap" class="pd-location-map"></div>
      </section>
    </div>
  `;

  // Render seller avatar safely
  renderAvatarEl(
    $('#pdSellerAvatar'),
    { name: box.ownerName || sellerName, avatar: box.ownerAvatar || '' },
    sellerName.charAt(0).toUpperCase() || 'L'
  );

  // Render map
  renderProductDetailLocationMap(box);

  // Gallery navigation
  let activeImgIdx = 0;
  function setGalleryImage(nextIdx) {
    activeImgIdx = (nextIdx + images.length) % images.length;
    const mainImg = $('#pdMainImage');
    if (mainImg) mainImg.src = images[activeImgIdx];
    const counter = $('#pdImgCounter');
    if (counter) counter.textContent = `${activeImgIdx + 1} / ${images.length}`;
    $$('[data-pd-thumb]').forEach((t) => {
      t.classList.toggle('is-active', Number(t.dataset.pdThumb) === activeImgIdx);
    });
  }
  $('#pdImgPrev')?.addEventListener('click', () => setGalleryImage(activeImgIdx - 1));
  $('#pdImgNext')?.addEventListener('click', () => setGalleryImage(activeImgIdx + 1));
  $$('[data-pd-thumb]').forEach((thumb) => {
    thumb.addEventListener('click', () => setGalleryImage(Number(thumb.dataset.pdThumb)));
  });

  // Back & Share & Explore
  $('#pdBackBtn')?.addEventListener('click', goBackFromProductDetail);
  $('#pdHomeCrumb')?.addEventListener('click', goBackFromProductDetail);
  $('#pdBrowseOtherBtn')?.addEventListener('click', goBackFromProductDetail);
  $('#pdShareBtn')?.addEventListener('click', () => shareProduct(box));
  $('#pdShareQuickBtn')?.addEventListener('click', () => shareProduct(box));

  // Favorite button
  $('#pdFavBtn')?.addEventListener('click', () => toggleFavorite(box.id, $('#pdFavBtn')));

  // Liên hệ với người bán -> điều hướng 2 nhánh (có kênh chat: mở phòng chat; chưa có: thẻ số điện thoại)
  $('#pdContactBtn')?.addEventListener('click', () => contactSeller({ boxId: box.id, storeId: box.storeId, box }));
  $('#pdSellerContactBtn')?.addEventListener('click', () => contactSeller({ boxId: box.id, storeId: box.storeId, box }));

  // Quantity & Claim / Cart
  const qtyInput = $('#pdOrderQty');
  const maxOrderQty = Math.max(1, Math.min(5, qtyLeft));
  if (qtyInput && opts.initialQty && isAvailable) {
    qtyInput.value = Math.max(1, Math.min(Number(opts.initialQty) || 1, maxOrderQty));
  }
  function updateDetailPrice() {
    if (!qtyInput) return;
    const q = isAvailable ? Math.max(1, Math.min(Number(qtyInput.value) || 1, maxOrderQty)) : 1;
    qtyInput.value = q;
    const totalEl = $('#pdTotalPrice');
    if (totalEl) totalEl.textContent = box.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(box.rescuePrice * q);
    const savedEl = $('#pdSavedTotal');
    if (savedEl) {
      savedEl.textContent = savedPerUnit > 0 ? ` · Tiết kiệm ${fmtVnd(savedPerUnit * q)}` : '';
    }
  }
  updateDetailPrice();

  $('#pdQtyDecBtn')?.addEventListener('click', () => {
    if (!qtyInput) return;
    qtyInput.value = Math.max(1, Number(qtyInput.value) - 1);
    updateDetailPrice();
  });
  $('#pdQtyIncBtn')?.addEventListener('click', () => {
    if (!qtyInput) return;
    qtyInput.value = Math.min(maxOrderQty, Number(qtyInput.value) + 1);
    updateDetailPrice();
  });
  qtyInput?.addEventListener('input', updateDetailPrice);

  $('#pdAddCartBtn')?.addEventListener('click', async () => {
    if (!isAvailable) return;
    const qty = Math.max(1, Number(qtyInput?.value) || 1);
    if (!requireLoginForAction(box.id, qty, 'add_to_cart')) return;
    try {
      await api('/api/cart/add', { method: 'POST', body: { boxId: box.id, quantity: qty } });
      toast(`🛒 Đã thêm "${box.title}" vào giỏ hàng!`);
      bumpCartIcon();
      await loadCart();
    } catch (err) {
      if (err.status === 401) return handleUnauthorizedSession('add_to_cart', box.id, qty);
      toast(err.message, true);
    }
  });

  let claimConfirmMode = Boolean(opts.showBuyNow);
  let claimIdemKey = null;
  let claimSig = '';
  if (claimConfirmMode && isAvailable) {
    $('#pdPayBlock')?.classList.remove('hidden');
    const claimBtn = $('#pdClaimBtn');
    if (claimBtn) claimBtn.textContent = '✅ Xác nhận nhận sản phẩm & Lấy mã QR';
  }
  $('#pdClaimBtn')?.addEventListener('click', async () => {
    if (!isAvailable) return;
    const qty = Math.max(1, Number(qtyInput?.value) || 1);
    if (!requireLoginForAction(box.id, qty, 'buy_now')) return;
    if (!claimConfirmMode) {
      claimConfirmMode = true;
      $('#pdPayBlock')?.classList.remove('hidden');
      $('#pdClaimBtn').textContent = '✅ Xác nhận nhận sản phẩm & Lấy mã QR';
      return;
    }
    const claimBtn = $('#pdClaimBtn');
    claimBtn.disabled = true;
    claimBtn.textContent = '⏳ Đang xử lý...';
    try {
      const paymentMethod = $('#pdOrderPay')?.value || 'momo';
      const sig = `${box.id}:${qty}:${paymentMethod}`;
      if (!claimIdemKey || claimSig !== sig) {
        claimIdemKey = createIdempotencyKey();
        claimSig = sig;
      }
      const { order } = await api('/api/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': claimIdemKey },
        body: { boxId: box.id, quantity: qty, paymentMethod }
      });
      claimIdemKey = null;
      await loadStoresAndBoxes();
      await loadHomeShowcase();
      await loadMyOrders();
      await openProductDetail(box.id, { skipHistory: true });
      await showOrderSuccessModal([order]);
    } catch (err) {
      if (err.status === 401) {
        claimBtn.disabled = false;
        claimBtn.textContent = '✅ Xác nhận nhận sản phẩm & Lấy mã QR';
        return handleUnauthorizedSession('buy_now', box.id, qty);
      }
      toast(err.message, true);
      claimBtn.disabled = false;
      claimBtn.textContent = '✅ Xác nhận nhận sản phẩm & Lấy mã QR';
      if (err.status === 404 || err.status === 409 || err.status === 410) {
        await openProductDetail(box.id, { skipHistory: true });
      }
    }
  });

  if (opts.openContact) {
    openContactSellerModal(box);
  }
}

async function openProductDetail(boxId, opts = {}) {
  const id = Number(boxId);
  if (state.activeView !== 'product-detail') {
    state.detailReturnView = state.activeView || 'rescuer';
    state.detailReturnTab = state.rescuerTab || 'explore';
    state.detailReturnScrollY = window.scrollY || 0;
  }

  if (!opts.skipHistory) {
    try {
      window.history.pushState({ view: 'product-detail', boxId: id }, '', `/product/${id}`);
      state.pushedDetailInSession = true;
    } catch {}
  }

  state.activeView = 'product-detail';
  $$('.tab-btn[data-view]').forEach((b) => b.classList.remove('active'));
  $$('.view-section').forEach((s) => s.classList.toggle('hidden', s.id !== 'view-product-detail'));
  animatePanel($('#view-product-detail'));
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });

  const root = $('#productDetailRoot');
  root.innerHTML = renderProductDetailSkeleton();
  $('#pdBackBtn')?.addEventListener('click', goBackFromProductDetail);

  const reqSeq = ++productDetailReqSeq;
  try {
    const lat = state.smartProfile?.lat || 16.0738;
    const lng = state.smartProfile?.lng || 108.1499;
    const { box } = await api(`/api/boxes/${id}?lat=${lat}&lng=${lng}`);
    if (reqSeq !== productDetailReqSeq) return;
    state.currentDetailBox = box;
    renderProductDetail(box, opts);
  } catch (err) {
    if (reqSeq !== productDetailReqSeq) return;
    state.currentDetailBox = null;
    const isGone = err.status === 404 || err.status === 410;
    root.innerHTML = renderProductDetailError({
      title: err.status === 410 ? 'Sản phẩm đã bị xóa' : isGone ? 'Không tìm thấy sản phẩm' : 'Không thể tải thông tin sản phẩm',
      message: err.message || 'Vui lòng kiểm tra lại đường dẫn hoặc thử lại sau.',
      canRetry: !isGone
    });
    $('#pdBackBtn')?.addEventListener('click', goBackFromProductDetail);
    $('#pdErrorBackBtn')?.addEventListener('click', goBackFromProductDetail);
    $('#pdExploreBtn')?.addEventListener('click', goBackFromProductDetail);
    $('#pdRetryBtn')?.addEventListener('click', () => openProductDetail(id, { ...opts, skipHistory: true }));
  }
}

function restoreFromProductDetail() {
  const targetView = state.detailReturnView && state.detailReturnView !== 'product-detail' ? state.detailReturnView : 'rescuer';
  state.activeView = targetView;
  if (targetView === 'home') setMainNavActive('home');
  else if (targetView === 'rescuer') setMainNavActive('shop');
  else setMainNavActive('');
  $$('.view-section').forEach((s) => s.classList.toggle('hidden', s.id !== `view-${targetView}`));
  animatePanel($(`#view-${targetView}`));
  if (targetView === 'rescuer' && state.map) {
    setTimeout(() => {
      state.map.invalidateSize();
      updateMapLabelsVisibility();
    }, 120);
  }
  const restoreY = state.detailReturnScrollY || 0;
  requestAnimationFrame(() => {
    window.scrollTo({ top: restoreY, behavior: 'auto' });
  });
}

function goBackFromProductDetail() {
  if (state.pushedDetailInSession && window.history.state?.view === 'product-detail') {
    window.history.back();
    return;
  }
  const fallbackUrl = state.detailReturnView === 'home' ? '/' : '/cua-hang';
  try {
    window.history.replaceState({ view: state.detailReturnView || 'rescuer' }, '', fallbackUrl);
  } catch {}
  state.pushedDetailInSession = false;
  restoreFromProductDetail();
}

async function openBoxModal(boxId, opts = {}) {
  return openProductDetail(boxId, opts);
}

/* ==================== ORDER SUCCESS MODAL ==================== */
async function showOrderSuccessModal(placedOrders) {
  // Lấy QR từ /api/orders/mine (cùng cách tạo QR phía server cho mọi đơn)
  const { orders: mine = [] } = await api('/api/orders/mine');
  const list = placedOrders.map((p) => mine.find((m) => m.orderCode === p.orderCode) || p);
  const cashNote = list.some((o) => o.paymentMethod === 'cash')
    ? '<div class="safety-banner"><strong>⏱️ Quý khách có thể hủy đơn trong vòng 1 giờ sau khi đặt.</strong></div>'
    : '';
  const blocks = list.map((o) => `
    <div class="order-card">
      <img class="order-qr" src="${o.qrDataUrl || ''}" alt="QR ${esc(o.orderCode)}" />
      <div style="flex:1">
        <div class="order-box-head">${foodImg(o.boxImageUrl, o.boxCategory, o.boxTitle, 'order-thumb')}<h4 style="margin:6px 0 4px">${esc(o.boxTitle)}</h4></div>
        <div class="small-note"><strong>Mã đơn:</strong> <code>${esc(o.orderCode)}</code></div>
        <div class="small-note muted">📍 ${esc(o.storeAddress || '')}</div>
        <div class="small-note muted">🕒 Khung giờ nhận: ${esc(o.pickupWindow)}</div>
        <div class="small-note muted">SL: ${o.quantity} · Tổng: <b>${fmtVnd(o.totalVnd)}</b></div>
      </div>
    </div>`).join('');

  $('#orderSuccessBody').innerHTML = `
    <h2 style="margin:0 0 12px">Đặt hàng thành công</h2>
    ${blocks}
    ${cashNote}
    <div class="modal-action-btns">
      <button class="btn btn-secondary btn-action" id="orderSuccessCloseBtn">Đóng</button>
      <button class="btn btn-primary btn-action" id="orderSuccessViewBtn">Xem đơn hàng</button>
    </div>`;
  $('#orderSuccessCloseBtn').addEventListener('click', () => $('#orderSuccessModal').classList.add('hidden'));
  $('#orderSuccessViewBtn').addEventListener('click', async () => {
    // Đóng hẳn modal + giỏ hàng, rồi chuyển sang view Người mua (nếu đang ở chi tiết/trang chủ...) trước khi mở tab Đơn hàng
    $('#orderSuccessModal').classList.add('hidden');
    $('#cartDrawer')?.classList.add('hidden');
    try {
      if (state.activeView !== 'rescuer') await switchView('rescuer', { preserveList: true });
    } catch (err) {
      console.error(err);
    }
    switchRescuerTab('orders');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  $('#orderSuccessModal').classList.remove('hidden');
  launchEcoConfetti();
}

/* ==================== ĐƠN HÀNG: 3 TAB (Chờ nhận / Đã nhận / Đã hủy) ==================== */
const ORDER_TABS = {
  reserved: { label: 'Chờ nhận', icon: '⏳', empty: 'Các đơn bạn đã đặt và đang chờ đến lấy sẽ hiện ở đây.' },
  picked_up: { label: 'Đã nhận', icon: '✅', empty: 'Những đơn bạn đã nhận thành công sẽ hiện ở đây.' },
  cancelled: { label: 'Đã hủy', icon: '🚫', empty: 'Những đơn đã hủy sẽ hiện ở đây.' }
};
// Gộp các trạng thái đơn về 3 nhóm hiển thị.
const ORDER_GROUP = { reserved: 'reserved', pending: 'reserved', ready: 'reserved', picked_up: 'picked_up', completed: 'picked_up', cancelled: 'cancelled', expired: 'cancelled' };
const orderGroup = (o) => ORDER_GROUP[o.status] || 'reserved';
const PAYMENT_LABELS = { momo: '💜 Ví MoMo', vnpay: '🔵 VNPay QR', cash: '💵 Tiền mặt tại quầy' };

// Dữ liệu mẫu (cùng cấu trúc với /api/orders/mine) để xem giao diện cả 3 trạng thái.
const MOCK_ORDERS = [
  { id: 'mock-1', status: 'reserved', orderCode: 'LOOP-DEMO-101', createdAt: '2026-12-02 03:10:00', boxTitle: 'Combo cà phê & Croissant', boxCategory: 'Cafe Box', boxImageUrl: '/assets/food/cafe/cafe-box-croissant-ca-phe-01.png', storeName: 'The Coffee House', storeDistrict: 'Hải Châu', pickupWindow: '20:00 - 21:30', quantity: 2, totalVnd: 58000, savedVnd: 62000, paymentMethod: 'cash', cancelMinutesLeft: 45 },
  { id: 'mock-2', status: 'reserved', orderCode: 'LOOP-DEMO-102', createdAt: '2026-12-02 04:25:00', boxTitle: 'Salad gà ngô khay lớn', boxCategory: 'Healthy Box', boxImageUrl: '/assets/food/healthy/healthy-box-salad-ga-ngo-01.png', storeName: 'Green Bowl Đà Nẵng', storeDistrict: 'Sơn Trà', pickupWindow: '19:30 - 20:30', quantity: 1, totalVnd: 39000, savedVnd: 41000, paymentMethod: 'momo', cancelMinutesLeft: 0 },
  { id: 'mock-3', status: 'picked_up', orderCode: 'LOOP-DEMO-097', createdAt: '2026-12-01 11:40:00', boxTitle: 'Cơm gà chiên giòn', boxCategory: 'Lunch Box', boxImageUrl: '/assets/food/lunch/lunch-box-com-ga-chien-01.png', storeName: 'Cơm Nhà Mình', storeDistrict: 'Thanh Khê', pickupWindow: '18:00 - 19:00', quantity: 1, totalVnd: 35000, savedVnd: 30000, paymentMethod: 'vnpay', cancelMinutesLeft: 0 },
  { id: 'mock-4', status: 'picked_up', orderCode: 'LOOP-DEMO-089', createdAt: '2026-11-29 10:05:00', boxTitle: 'Hộp macaron mix vị', boxCategory: 'Bakery Box', boxImageUrl: '/assets/food/bakery/bakery-macaron-tin-01.png', storeName: 'Lan Box', storeDistrict: 'Hải Châu', pickupWindow: '20:30 - 21:30', quantity: 3, totalVnd: 120000, savedVnd: 130000, paymentMethod: 'cash', cancelMinutesLeft: 0 },
  { id: 'mock-5', status: 'cancelled', cancelReason: 'Bạn bận đột xuất nên không kịp đến lấy.', orderCode: 'LOOP-DEMO-081', createdAt: '2026-11-27 12:15:00', boxTitle: 'Bánh ngọt kraft box', boxCategory: 'Bakery Box', boxImageUrl: '/assets/food/bakery/bakery-pastry-kraft-box-01.png', storeName: 'Phúc Long', storeDistrict: 'Ngũ Hành Sơn', pickupWindow: '20:00 - 21:00', quantity: 1, totalVnd: 45000, savedVnd: 40000, paymentMethod: 'cash', cancelMinutesLeft: 0 }
];

const ordersUI = { tab: 'reserved', demo: false, mock: null, real: [] };

function fmtOrderDate(str) {
  const d = new Date(`${String(str || '').replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const isOrdersDemo = () => ordersUI.demo || ordersUI.real.length === 0;

function currentOrders() {
  if (isOrdersDemo()) {
    if (!ordersUI.mock) ordersUI.mock = MOCK_ORDERS.map((o) => ({ ...o }));
    return ordersUI.mock;
  }
  return ordersUI.real;
}

// Hộp thoại xác nhận dạng modal (thay cho confirm() của trình duyệt).
function confirmDialog({ title, message, confirmText = 'Xác nhận', cancelText = 'Quay lại', danger = false }) {
  return new Promise((resolve) => {
    const prevFocus = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'oc-dialog-backdrop';
    wrap.innerHTML = `
      <div class="oc-dialog" role="alertdialog" aria-modal="true" aria-labelledby="ocDlgTitle" aria-describedby="ocDlgMsg">
        <div class="oc-dialog-ico ${danger ? 'is-danger' : ''}" aria-hidden="true">${danger ? '🗑️' : '📦'}</div>
        <h4 id="ocDlgTitle">${esc(title)}</h4>
        <p id="ocDlgMsg">${esc(message)}</p>
        <div class="oc-dialog-actions">
          <button type="button" class="oc-btn oc-btn-ghost" data-dlg="no">${esc(cancelText)}</button>
          <button type="button" class="oc-btn ${danger ? 'oc-btn-danger' : 'oc-btn-primary'}" data-dlg="yes">${esc(confirmText)}</button>
        </div>
      </div>`;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(false); }
    };
    const close = (val) => {
      document.removeEventListener('keydown', onKey, true);
      wrap.classList.add('is-closing');
      setTimeout(() => wrap.remove(), 160);
      prevFocus?.focus?.();
      resolve(val);
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) return close(false);
      const b = e.target.closest('[data-dlg]');
      if (b) close(b.dataset.dlg === 'yes');
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(wrap);
    wrap.querySelector('[data-dlg="no"]').focus();
  });
}

function orderCardHtml(o) {
  const st = orderGroup(o);
  const tab = ORDER_TABS[st] || { label: st };
  const canCancel = o.cancelMinutesLeft > 0;
  const date = fmtOrderDate(o.createdAt);
  const pay = PAYMENT_LABELS[o.paymentMethod] || esc(o.paymentMethod);
  let reason = '';
  if (st === 'cancelled') {
    reason = `<div class="oc-reason"><span aria-hidden="true">💬</span><span><b>Lý do hủy:</b> ${esc(o.cancelReason || 'Bạn đã hủy đơn này.')}</span></div>`;
  }
  let actions = '';
  if (st === 'reserved') {
    actions = `
      <button type="button" class="oc-btn oc-btn-primary" data-oc-act="receive" data-id="${esc(o.id)}">✅ Đã nhận được hàng</button>
      <button type="button" class="oc-btn oc-btn-outline-danger" data-oc-act="cancel" data-id="${esc(o.id)}" ${canCancel ? '' : 'disabled title="Chỉ hủy được đơn tiền mặt trong 60 phút đầu"'}>Hủy đơn</button>
      ${o.qrDataUrl ? `<button type="button" class="oc-btn oc-btn-ghost" data-oc-act="qr" data-id="${esc(o.id)}" aria-expanded="false">▦ Mã QR</button>` : ''}`;
  } else if (st === 'picked_up') {
    actions = `
      <button type="button" class="oc-btn oc-btn-primary" data-oc-act="reorder" data-id="${esc(o.id)}">🔁 Đặt lại</button>
      <button type="button" class="oc-btn oc-btn-ghost" data-oc-act="detail" data-id="${esc(o.id)}" aria-expanded="false">Xem chi tiết</button>`;
  } else {
    actions = `<button type="button" class="oc-btn oc-btn-primary" data-oc-act="reorder" data-id="${esc(o.id)}">🔁 Đặt lại</button>`;
  }
  if (o.storeId) {
    actions += `<button type="button" class="oc-btn contact-seller-btn" data-oc-act="contact" data-id="${esc(o.id)}">💬 Liên hệ với người bán</button>`;
  }
  const hint = st === 'reserved' && canCancel ? `<div class="oc-hint">⏱ Còn ${o.cancelMinutesLeft} phút để hủy</div>` : '';
  return `
    <article class="oc-card oc-${esc(st)}" data-order-id="${esc(o.id)}">
      <header class="oc-head">
        <div class="oc-code"><code>${esc(o.orderCode)}</code><span class="oc-date">${esc(date)}</span></div>
        <span class="oc-badge oc-badge-${esc(st)}">${esc(tab.label)}</span>
      </header>
      <div class="oc-body">
        ${foodImg(o.boxImageUrl, o.boxCategory, o.boxTitle, 'oc-thumb')}
        <div class="oc-info">
          <h4 class="oc-title">${esc(o.boxTitle)}</h4>
          <div class="oc-meta">🏪 ${esc(o.storeName)}${o.storeDistrict ? ` · ${esc(o.storeDistrict)}` : ''}</div>
          <div class="oc-meta">🕒 Nhận: ${esc(o.pickupWindow)} · SL: <b>${Number(o.quantity) || 0}</b></div>
        </div>
        <div class="oc-total"><span>Tổng tiền</span><b class="mono">${fmtVnd(o.totalVnd)}</b></div>
      </div>
      ${reason}
      ${hint}
      <div class="oc-extra hidden" data-oc-extra="detail">
        <div>💳 Thanh toán: ${pay}</div>
        <div>💚 Tiết kiệm: <b>${fmtVnd(o.savedVnd)}</b></div>
        ${o.qrToken ? `<div>🔑 Mã QR: <code>${esc(o.qrToken)}</code></div>` : ''}
      </div>
      ${o.qrDataUrl ? `<div class="oc-extra oc-qr-wrap hidden" data-oc-extra="qr"><img class="oc-qr" src="${o.qrDataUrl}" alt="QR ${esc(o.orderCode)}" /><span>Đưa mã này cho cửa hàng khi đến lấy hàng.</span></div>` : ''}
      <footer class="oc-actions">${actions}</footer>
    </article>`;
}

function renderOrdersView(animate = false) {
  const list = $('#myOrdersList');
  if (!list) return;
  const orders = currentOrders();
  const demo = isOrdersDemo();
  const counts = { reserved: 0, picked_up: 0, cancelled: 0 };
  orders.forEach((o) => { counts[orderGroup(o)] += 1; });
  $$('[data-orders-tab]').forEach((b) => {
    const on = b.dataset.ordersTab === ordersUI.tab;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  });
  $$('[data-count-for]').forEach((el) => { el.textContent = counts[el.dataset.countFor]; });
  $('#ordersDemoNote').classList.toggle('hidden', !demo);
  const toggle = $('#ordersDemoToggle');
  toggle.classList.toggle('hidden', ordersUI.real.length === 0);
  toggle.setAttribute('aria-pressed', String(ordersUI.demo));
  toggle.textContent = ordersUI.demo ? '← Quay lại đơn thật' : '👀 Xem dữ liệu mẫu';

  const rows = orders.filter((o) => orderGroup(o) === ordersUI.tab);
  list.innerHTML = rows.length
    ? rows.map(orderCardHtml).join('')
    : `<div class="oc-empty"><div class="oc-empty-ico" aria-hidden="true">${ORDER_TABS[ordersUI.tab].icon}</div><h4>Chưa có đơn hàng nào</h4><p>${esc(ORDER_TABS[ordersUI.tab].empty)}</p></div>`;
  if (animate) animatePanel(list);
}

function setOrdersTab(tab) {
  if (!ORDER_TABS[tab] || ordersUI.tab === tab) return;
  ordersUI.tab = tab;
  renderOrdersView(true);
}

async function handleOrderAction(btn) {
  const { ocAct: act, id } = btn.dataset;
  const card = btn.closest('.oc-card');
  const order = currentOrders().find((o) => String(o.id) === String(id));
  if (!order) return;
  const mock = isOrdersDemo();

  if (act === 'qr' || act === 'detail') {
    const box = card.querySelector(`[data-oc-extra="${act}"]`);
    const open = box.classList.toggle('hidden') === false;
    btn.setAttribute('aria-expanded', String(open));
    if (act === 'detail') btn.textContent = open ? 'Thu gọn' : 'Xem chi tiết';
    return;
  }

  if (act === 'contact') {
    contactSeller({ boxId: order.boxId, storeId: order.storeId });
    return;
  }

  if (act === 'reorder') {
    switchRescuerTab('explore');
    if (!mock && order.boxId) openBoxModal(order.boxId).catch(() => toast('Gói này hiện không còn để đặt lại.', true));
    else toast(mock ? 'Đây là đơn mẫu — hãy chọn một Surprise Box ở tab Khám phá.' : 'Hãy chọn một Surprise Box ở tab Khám phá.');
    return;
  }

  if (act === 'receive') {
    btn.disabled = true;
    try {
      if (mock) order.status = 'picked_up';
      else {
        await api(`/api/orders/${order.id}/receive`, { method: 'POST' });
        await loadMyOrders();
      }
      toast('Đã xác nhận nhận hàng — đơn chuyển sang "Đã nhận".');
      renderOrdersView(true);
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false;
    }
    return;
  }

  if (act === 'cancel') {
    const ok = await confirmDialog({
      title: 'Hủy đơn hàng này?',
      message: `Đơn ${order.orderCode} (${order.boxTitle}) sẽ chuyển sang mục "Đã hủy" và suất hàng được trả lại cho cửa hàng.`,
      confirmText: 'Hủy đơn',
      cancelText: 'Giữ đơn',
      danger: true
    });
    if (!ok) return;
    btn.disabled = true;
    try {
      if (mock) {
        order.status = 'cancelled';
        order.cancelReason = 'Bạn đã hủy đơn này.';
      } else {
        await api(`/api/orders/${order.id}/cancel`, { method: 'POST' });
        await loadMyOrders();
        loadStoresAndBoxes();
      }
      toast('Đã hủy đơn hàng.');
      renderOrdersView(true);
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false;
    }
  }
}

function bindOrdersUI() {
  $$('[data-orders-tab]').forEach((b) => b.addEventListener('click', () => setOrdersTab(b.dataset.ordersTab)));
  $('#myOrdersList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-oc-act]');
    if (btn && !btn.disabled) handleOrderAction(btn);
  });
  $('#ordersDemoToggle').addEventListener('click', () => {
    ordersUI.demo = !ordersUI.demo;
    ordersUI.mock = null; // mỗi lần bật lại, dữ liệu mẫu được khôi phục nguyên bản
    renderOrdersView(true);
  });
}

async function loadMyOrders() {
  if (!state.token) return;
  try {
    const { orders } = await api('/api/orders/mine');
    state.orders = orders;
    ordersUI.real = orders;
    $('#myOrdersCount').textContent = orders.length;
    renderOrdersView();
    const list = $('#myOrdersList');
    if (orders.length === 0) {
      list.innerHTML = '<div class="card"><p class="muted">Bạn chưa đặt gói thực phẩm nào. Hãy chọn một Surprise Box ở tab Khám phá!</p></div>';
      return;
    }
    list.innerHTML = orders
      .map((o) => {
        const statusText = { reserved: 'Chờ nhận tại quán', picked_up: 'Đã hoàn thành', cancelled: 'Đã hủy' }[o.status] || o.status;
        return `
        <div class="order-card">
          <img class="order-qr" src="${o.qrDataUrl}" alt="QR ${esc(o.orderCode)}" />
          <div style="flex:1">
            <span class="status-pill status-${esc(o.status)}">${statusText}</span>
            <div class="order-box-head">${foodImg(o.boxImageUrl, o.boxCategory, o.boxTitle, 'order-thumb')}<h4 style="margin:6px 0 4px">${esc(o.boxTitle)}</h4></div>
            <div class="small-note"><strong>Mã đơn:</strong> <code>${esc(o.orderCode)}</code> · <strong>QR:</strong> <code>${esc(o.qrToken)}</code></div>
            <div class="small-note muted">🏪 ${esc(o.storeName)} (${esc(o.storeDistrict)})</div>
            <div class="small-note muted">💳 Thanh toán: ${({ momo: '💜 Ví MoMo (Mô phỏng)', vnpay: '🔵 VNPay QR (Mô phỏng)', cash: '💵 Tiền mặt tại quầy' }[o.paymentMethod] || esc(o.paymentMethod))}</div>
            <div class="small-note muted">🕒 Nhận: ${esc(o.pickupWindow)} · SL: ${o.quantity} · Tổng: <b>${fmtVnd(o.totalVnd)}</b> (Tiết kiệm ${fmtVnd(o.savedVnd)})</div>
            <div class="row-actions" style="margin-top:8px">
              <button class="btn btn-outline btn-xs" type="button" data-order-chat-box="${o.boxId}">💬 Nhắn tin cửa hàng</button>
              ${o.cancelMinutesLeft > 0 ? `<button class="btn btn-ghost btn-xs" type="button" data-cancel-order="${o.id}">Hủy đơn hàng</button>` : ''}
            </div>
            ${o.cancelMinutesLeft > 0 ? `<div class="small-note muted" style="margin-top:4px">Còn ${o.cancelMinutesLeft} phút để hủy</div>` : ''}
          </div>
        </div>`;
      })
      .join('');
    list.querySelectorAll('[data-order-chat-box]').forEach((btn) => {
      btn.addEventListener('click', () => startProductChatByBoxId(Number(btn.dataset.orderChatBox)));
    });
    list.querySelectorAll('[data-cancel-order]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Bạn chắc chắn muốn hủy đơn hàng này?')) return;
        btn.disabled = true;
        try {
          await api(`/api/orders/${btn.dataset.cancelOrder}/cancel`, { method: 'POST' });
          toast('Đã hủy đơn hàng.');
          await loadMyOrders();
          loadStoresAndBoxes();
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      });
    });
  } catch {}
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

    <div class="card" id="impactBadgesSection" style="scroll-margin-top:84px">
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
  $('#rescuer-tab-impact').classList.toggle('hidden', tab !== 'impact');
  syncSpaceNav();
  animatePanel($(`#rescuer-tab-${tab}`));
  if (tab === 'explore' && state.map) setTimeout(() => state.map.invalidateSize(), 100);
  if (tab === 'orders') loadMyOrders();
  if (tab === 'impact') {
    loadMyImpact()
      .catch(() => {})
      .then(() => {
        if (state.rescuerTab !== 'impact') return;
        requestAnimationFrame(() => {
          const badges = $('#impactBadgesSection');
          if (badges) badges.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
  }
}

/* ==================== VIEW 2: STORE ==================== */
/* ==================== TẦNG 2: CHUYỂN KHO CHĂN NUÔI 1 CHẠM (Phiên 8A) ==================== */
const T2_REFUND_PER_KG = 1500;
const fmtKg = (v) => `${(Math.round((Number(v) || 0) * 10) / 10).toLocaleString('vi-VN')} kg`;

async function loadTier2Wallet(storeId) {
  try {
    state.t2 = await api(`/api/tier2/overview?storeId=${encodeURIComponent(storeId)}`);
  } catch {
    state.t2 = null;
  }
  renderTier2Wallet();
}

// Lô đang gom (chưa chốt) ở quận của quán
function t2CurrentBatch() {
  const district = state.t2?.storeWallet?.district;
  const list = state.t2?.batches || [];
  return list.find((b) => b.district === district && b.status !== 'claimed') || null;
}

function renderTier2Wallet({ pulse = false } = {}) {
  const card = $('#t2WalletCard');
  if (!card) return;
  const w = state.t2?.storeWallet;
  card.classList.toggle('hidden', !w);
  if (!w) return;
  const rate = state.t2?.pricing?.refundPerKg || T2_REFUND_PER_KG;
  $('#t2RefundRate').textContent = fmtVnd(rate);
  animateCount($('#t2RecycledKg'), w.recycledKg, fmtKg);
  animateCount($('#t2RefundVnd'), w.refundVnd, fmtVnd);
  $('#t2ZeroBadge').classList.toggle('hidden', !w.zeroWastePartner);
  const batch = t2CurrentBatch();
  const pct = batch ? batch.progressPct : 0;
  $('#t2BatchCode').textContent = batch ? batch.code : '—';
  $('#t2BatchDistrict').textContent = batch ? batch.clusterName : `Cụm ${w.district || ''}`;
  $('#t2BatchBar').style.width = `${pct}%`;
  $('#t2BatchProgress').setAttribute('aria-valuenow', String(pct));
  $('#t2BatchKg').textContent = batch
    ? `${fmtKg(batch.totalKg).replace(' kg', '')} / ${batch.targetKg} kg${batch.status === 'ready' ? ' · Sẵn sàng giao' : ''}`
    : 'Lô mới mở khi có lượt chuyển';
  if (pulse) replayAnimation(card, 't2-pulse');
}

function t2BoxActionsHtml(b, recycled) {
  if (recycled) return '<span class="t2-done-pill">♻️ Đã chuyển Tầng 2</span>';
  return `
    <button class="btn btn-outline btn-sm" data-toggle-box="${b.id}" data-next-status="${b.status === 'active' ? 'paused' : 'active'}">
      ${b.status === 'active' ? 'Tạm ẩn' : 'Mở lại'}
    </button>
    <button type="button" class="btn btn-sm t2-open-btn" data-t2-open="${b.id}">♻️ Chuyển Kho Chăn Nuôi (Tầng 2)</button>`;
}

function syncTier2Form() {
  const kg = Number($('#t2WeightInput').value);
  const validKg = Number.isFinite(kg) && kg >= 0.1 && kg <= 200;
  const cat = $('#tier2TransferForm').querySelector('input[name="t2Category"]:checked');
  const ready = validKg && cat && $('#t2BioSafeCheck').checked && $('#t2BrandCheck').checked;
  const rate = state.t2?.pricing?.refundPerKg || T2_REFUND_PER_KG;
  $('#t2Estimate').innerHTML = `Hoàn vốn dự kiến: <b class="mono">${esc(fmtVnd(validKg ? Math.round(Math.round(kg * 10) / 10 * rate) : 0))}</b>`;
  $('#t2SubmitBtn').disabled = !ready || state.t2Busy;
}

function openTier2Modal(boxId) {
  const box = state.t2Boxes?.get(boxId);
  if (!box) return;
  bindTier2Events();
  state.t2BoxId = boxId;
  const form = $('#tier2TransferForm');
  form.reset();
  $('#t2Error').classList.add('hidden');
  const batch = t2CurrentBatch();
  $('#t2ModalBox').textContent = `${box.title} · gom vào ${batch ? `lô ${batch.code} (${batch.clusterName})` : `lô mới ${state.t2?.storeWallet?.district ? `Cụm ${state.t2.storeWallet.district}` : ''}`}`;
  syncTier2Form();
  $('#tier2TransferModal').classList.remove('hidden');
  setTimeout(() => $('#t2WeightInput')?.focus(), 30);
}

function closeTier2Modal() {
  $('#tier2TransferModal')?.classList.add('hidden');
  state.t2BoxId = null;
}

async function submitTier2Transfer(e) {
  e.preventDefault();
  if (state.t2Busy || !state.t2BoxId) return;
  const form = $('#tier2TransferForm');
  const cat = form.querySelector('input[name="t2Category"]:checked');
  const errEl = $('#t2Error');
  errEl.classList.add('hidden');
  state.t2Busy = true;
  syncTier2Form();
  const btn = $('#t2SubmitBtn');
  btn.textContent = '⏳ Đang chuyển…';
  const boxId = state.t2BoxId;
  try {
    const res = await api(`/api/store/boxes/${boxId}/transfer-tier2`, {
      method: 'POST',
      body: {
        weightKg: Number($('#t2WeightInput').value),
        category: cat?.value,
        bioSafeChecked: $('#t2BioSafeCheck').checked,
        brandRemovedChecked: $('#t2BrandCheck').checked
      }
    });
    // Cập nhật ngay ví + lô gom của quận, không chờ tải lại
    if (state.t2) {
      state.t2.storeWallet = res.wallet;
      state.t2.stats = res.stats;
      const i = state.t2.batches.findIndex((b) => b.id === res.batch.id);
      if (i >= 0) state.t2.batches[i] = res.batch;
      else state.t2.batches.push(res.batch);
    }
    renderTier2Wallet({ pulse: true });
    const item = document.querySelector(`[data-t2-item="${boxId}"]`);
    if (item) {
      item.classList.add('is-recycled');
      item.querySelector('.t2-box-actions').innerHTML = t2BoxActionsHtml({ id: boxId }, true);
      const meta = item.querySelector('.t2-box-info .muted');
      if (meta) meta.textContent = meta.textContent.replace(/Còn \d+\//, `Còn ${res.box.quantityLeft}/`);
      replayAnimation(item, 't2-flash');
    }
    closeTier2Modal();
    toast(`♻️ +${fmtVnd(res.refundVnd)} vào Ví Hoàn Vốn Xanh · Lô ${res.batch.code}: ${fmtKg(res.batch.totalKg)}/${res.batch.targetKg} kg`);
  } catch (err) {
    errEl.textContent = err.message || 'Không chuyển được, vui lòng thử lại.';
    errEl.classList.remove('hidden');
  } finally {
    state.t2Busy = false;
    btn.textContent = '♻️ Xác nhận chuyển Tầng 2';
    syncTier2Form();
  }
}

function bindTier2Events() {
  if (state.t2Bound) return;
  state.t2Bound = true;
  const modal = $('#tier2TransferModal');
  const form = $('#tier2TransferForm');
  form.addEventListener('input', syncTier2Form);
  form.addEventListener('change', syncTier2Form);
  form.addEventListener('submit', submitTier2Transfer);
  $('#closeTier2ModalBtn').addEventListener('click', closeTier2Modal);
  modal.querySelector('[data-t2-close]').addEventListener('click', closeTier2Modal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeTier2Modal(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeTier2Modal();
  });
}

async function loadStoreWorkspace(selectedId) {
  const url = selectedId ? `/api/store/dashboard?storeId=${selectedId}` : '/api/store/dashboard';
  const data = await api(url);
  const sel = $('#storeSelector');
  sel.innerHTML = data.stores.map((s) => `<option value="${s.id}" ${s.id === data.activeStore?.id ? 'selected' : ''}>${esc(s.name)} (${s.verified ? 'Đã duyệt' : 'Chờ duyệt'})</option>`).join('');

  if (!data.activeStore) {
    // Đối tác mới: chưa có quán → mở sẵn form khai báo cửa hàng, xóa dữ liệu của tài khoản trước
    $('#activeStoreTitle').textContent = 'Bạn chưa có cửa hàng nào';
    $('#activeStoreMeta').textContent = 'Khai báo thông tin quán bên dưới, chờ Admin duyệt rồi bắt đầu đăng Surprise Box.';
    $('#registerStoreCard')?.classList.remove('hidden');
    const empty = '<p class="muted small-note">Chưa có cửa hàng. Hãy đăng ký cửa hàng trước.</p>';
    $('#storeOrdersList').innerHTML = empty;
    $('#storeBoxesList').innerHTML = empty;
    $('#storeBiMetrics').innerHTML = '';
    $('#storeBiCharts').innerHTML = empty;
    state.t2 = null;
    renderTier2Wallet();
    return;
  }

  $('#activeStoreTitle').textContent = data.activeStore.name;
  $('#activeStoreMeta').textContent = `${data.activeStore.address} · ${data.activeStore.verified ? '✅ Đã xác minh' : '⏳ Chờ Admin duyệt'}`;

  // Store Orders
  const ordersEl = $('#storeOrdersList');
  ordersEl.innerHTML =
    data.orders.length === 0
      ? '<p class="muted small-note">Chưa có đơn hàng nào.</p>'
      : data.orders
          .slice(0, 8)
          .map(
            (o) => `
          <div class="compact-item">
            ${foodImg(o.boxImageUrl, '', o.boxTitle, 'compact-thumb')}
            <div style="flex:1">
              <strong>${esc(o.orderCode)}</strong> · ${esc(o.boxTitle)}<br>
              <span class="muted">${esc(o.customerName)} · ${o.quantity} gói · ${fmtVnd(o.totalVnd)}</span>
            </div>
            <div>
              ${
                o.status === 'reserved'
                  ? `<button class="btn btn-secondary btn-sm" data-quick-verify="${esc(o.orderCode)}">Giao hàng</button>`
                  : `<span class="status-pill status-${esc(o.status)}">${o.status === 'picked_up' ? 'Đã giao' : o.status}</span>`
              }
            </div>
          </div>`
          )
          .join('');

  $$('[data-quick-verify]').forEach((b) => {
    b.addEventListener('click', () => verifyQrCode(b.dataset.quickVerify));
  });

  // Phiên 8A: ví hoàn vốn + lô gom Tầng 2 của quán (lỗi thì vẫn vẽ phần còn lại)
  await loadTier2Wallet(data.activeStore.id);
  state.t2Boxes = new Map(data.boxes.map((b) => [b.id, b]));
  const recycledIds = new Set(state.t2?.storeWallet?.recycledBoxIds || []);

  // Store Boxes
  const boxesEl = $('#storeBoxesList');
  boxesEl.innerHTML =
    data.boxes.length === 0
      ? '<p class="muted small-note">Chưa đăng gói thực phẩm nào.</p>'
      : data.boxes
          .map(
            (b) => `
          <div class="compact-item t2-box-item${recycledIds.has(b.id) ? ' is-recycled' : ''}" data-t2-item="${b.id}">
            ${foodImg(b.imageUrl, b.category, b.title, 'compact-thumb')}
            <div class="t2-box-info">
              <strong>${esc(b.title)}</strong><br>
              <span class="muted">${esc(catLabel(b.category))} · ${fmtVnd(b.rescuePrice)} · Còn ${Math.min(b.quantityLeft, b.quantityTotal)}/${b.quantityTotal} · ${esc(b.pickupStart)}–${esc(b.pickupEnd)}</span>
            </div>
            <div class="t2-box-actions">${t2BoxActionsHtml(b, recycledIds.has(b.id))}</div>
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
  $$('[data-t2-open]').forEach((b) => {
    b.addEventListener('click', () => openTier2Modal(Number(b.dataset.t2Open)));
  });

  // Business Intelligence
  const m = data.metrics;
  const biTotal = Math.max(0, Number(m.totalPostedUnits) || 0);
  m.soldUnits = Math.min(biTotal, Math.max(0, Number(m.soldUnits) || 0));
  (m.byCategory || []).forEach((c) => {
    c.posted = Math.max(0, Number(c.posted) || 0);
    c.booked = Math.min(c.posted, Math.max(0, Number(c.booked) || 0));
  });
  $('#storeBiMetrics').innerHTML = `
    <div class="stat-tile"><div class="stat-val">${m.soldUnits}/${biTotal}</div><div class="stat-lbl">Đã bán (${m.sellThroughRate}%)</div></div>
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
      <thead><tr><th>Mã đơn</th><th>Gói</th><th>Cửa hàng</th><th>Người mua</th><th>Giá trị</th><th>Trạng thái</th></tr></thead>
      <tbody>
        ${ordersRes.orders
          .slice(0, 12)
          .map(
            (o) => `
          <tr>
            <td><code>${esc(o.orderCode)}</code></td>
            <td><div class="admin-box-cell">${foodImg(o.boxImageUrl, '', o.boxTitle, 'compact-thumb')}<span>${esc(o.boxTitle)}</span></div></td>
            <td>${esc(o.storeName)}</td>
            <td>${esc(o.customerName)}</td>
            <td>${fmtVnd(o.totalVnd)}</td>
            <td><span class="status-pill status-${esc(o.status)}">${esc(o.status)}</span></td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}

const LEGAL_DOCS = {
  privacy: {
    title: '🔒 Chính sách bảo mật',
    body: `
      <p>LOOP Đà Nẵng cam kết bảo vệ thông tin tài khoản, vị trí và lịch sử giao dịch của người dùng.</p>
      <ul>
        <li>Mật khẩu được mã hóa một chiều và không bao giờ hiển thị công khai.</li>
        <li>Tọa độ GPS của bạn chỉ được sử dụng để tính khoảng cách đến các cửa hàng gần nhất khi bạn cho phép.</li>
        <li>Thông tin liên hệ chỉ phục vụ quá trình trao nhận thực phẩm giữa người dùng và cửa hàng.</li>
      </ul>`
  },
  terms: {
    title: '📜 Điều khoản sử dụng',
    body: `
      <p>Khi tham gia cộng đồng LOOP, người dùng và cửa hàng đồng thuận các nguyên tắc:</p>
      <ul>
        <li>Cửa hàng công bố trung thực thành phần, hạn dùng khuyến nghị và điều kiện bảo quản.</li>
        <li>Người nhận đến đúng khung giờ công bố và xuất trình mã QR đơn hàng tại quầy.</li>
        <li>Không sử dụng nền tảng cho các nội dung sai lệch hoặc sản phẩm kém chất lượng.</li>
      </ul>`
  },
  safety: {
    title: '🥗 Tiêu chuẩn an toàn thực phẩm',
    body: `
      <p>Mọi sản phẩm đăng trên LOOP đều phải còn hạn sử dụng an toàn và rõ nguồn gốc:</p>
      <ul>
        <li>Ghi rõ điều kiện bảo quản (nhiệt độ phòng, ngăn mát) và thời gian nên tiêu thụ.</li>
        <li>Công bố các thành phần dễ gây dị ứng (gluten, sữa, trứng, hải sản, hạt...).</li>
        <li>Khuyến khích kiểm tra kỹ thông tin tại trang chi tiết trước khi gửi yêu cầu nhận.</li>
      </ul>`
  }
};

function openLegalModal(docKey) {
  const doc = LEGAL_DOCS[docKey];
  const body = $('#legalModalBody');
  if (!doc || !body) return;
  body.innerHTML = `<h2 style="margin:0 0 10px">${doc.title}</h2><div class="lp-legal-content">${doc.body}</div>`;
  $('#legalModal')?.classList.remove('hidden');
}

// Trang chủ của mỗi vai trò là không gian riêng của vai trò đó
async function goHome() {
  ['#cartDrawer', '#notifDrawer', '#authModal', '#kybPortalModal'].forEach((sel) => $(sel)?.classList.add('hidden'));
  const space = currentSpace();
  if (space === 'provider') {
    await goProviderTab('boxes');
    return;
  }
  if (space === 'admin') {
    await goAdminTab('overview');
    return;
  }
  await navigateMainNav('home');
}

/* ==================== EVENT WIRING ==================== */
function bindEvents() {
  $('#brandHome').addEventListener('click', () => goHome());
  $('#brandHome').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      goHome();
    }
  });
  // Menu topbar riêng cho từng không gian vai trò
  $$('[data-buyer-tab]').forEach((btn) => btn.addEventListener('click', () => goBuyerTab(btn.dataset.buyerTab)));
  $$('[data-provider-tab]').forEach((btn) => btn.addEventListener('click', () => goProviderTab(btn.dataset.providerTab)));
  $$('[data-provider-goto]').forEach((btn) => btn.addEventListener('click', () => goProviderTab(btn.dataset.providerGoto)));
  $$('[data-admin-home]').forEach((btn) => btn.addEventListener('click', () => goHome()));
  $$('[data-admin-tab]').forEach((btn) => btn.addEventListener('click', () => goAdminTab(btn.dataset.adminTab)));
  $$('#mainNav [data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigateMainNav(btn.dataset.nav));
  });
  $$('[data-footer-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.footerNav;
      if (target === 'store') switchView('store');
      else navigateMainNav(target);
    });
  });
  $$('[data-legal-doc]').forEach((btn) => {
    btn.addEventListener('click', () => openLegalModal(btn.dataset.legalDoc));
  });
  $('#closeLegalModalBtn')?.addEventListener('click', () => $('#legalModal').classList.add('hidden'));
  $('#legalModal')?.addEventListener('click', (e) => {
    if (e.target === $('#legalModal')) $('#legalModal').classList.add('hidden');
  });

  // Landing Page CTA & Section Actions
  $('#heroExploreBtn')?.addEventListener('click', () => navigateMainNav('shop'));
  $('#heroLearnMoreBtn')?.addEventListener('click', () => {
    $('#homeProblem')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  });
  $('#homeViewAllShopBtn')?.addEventListener('click', () => navigateMainNav('shop'));
  $('#ctaExploreBtn')?.addEventListener('click', () => navigateMainNav('shop'));
  $('#ctaJoinBtn')?.addEventListener('click', () => {
    if (state.token && state.user) {
      navigateMainNav('shop');
      return;
    }
    openAuthModal('register');
  });

  $$('[data-demo-role]').forEach((btn) =>
    btn.addEventListener('click', () => {
      setDemoFabOpen(false);
      demoLogin(btn.dataset.demoRole, true);
    })
  );
  // Nút Demo nổi góc dưới trái: bấm mới bung menu chọn vai trò
  $('#demoFabToggle')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setDemoFabOpen($('#demoFabMenu').classList.contains('hidden'));
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#demoFab')) setDemoFabOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#demoFabMenu')?.classList.contains('hidden')) {
      setDemoFabOpen(false);
      $('#demoFabToggle')?.focus();
    }
  });
  $$('[data-rescuer-tab]').forEach((btn) => btn.addEventListener('click', () => switchRescuerTab(btn.dataset.rescuerTab)));

  $('#findFoodNowBtn')?.addEventListener('click', () => goToFoodList());
  $('#homeCatGrid')?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-home-cat]');
    if (!card) return;
    goToFoodList({ category: card.dataset.homeCat });
  });
  $('#view-home')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-home-retry]')) {
      loadHomeShowcase();
      return;
    }
    const favBtn = e.target.closest('[data-fav-box]');
    if (favBtn) {
      e.preventDefault();
      e.stopPropagation();
      toggleFavorite(Number(favBtn.dataset.favBox), favBtn);
      return;
    }
    const openEl = e.target.closest('[data-open-box], [data-home-open]');
    if (openEl) {
      const id = Number(openEl.dataset.openBox || openEl.dataset.homeOpen);
      if (id) openProductDetail(id);
    }
  });
  $('#view-home')?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target.closest('[data-fav-box]')) return;
    const card = e.target.closest('.home-product[data-open-box]');
    if (card) {
      e.preventDefault();
      openProductDetail(Number(card.dataset.openBox));
    }
  });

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
  $('#filterStatus')?.addEventListener('change', () => {
    applyClientBoxFilters();
    renderBoxes();
  });
  $('#mysterySpinBtn').addEventListener('click', mysterySpin);
  $('#favFilterChip').addEventListener('click', () => {
    state.favOnly = !state.favOnly;
    applyClientBoxFilters();
    renderBoxes();
  });
  updateFavChip();

  // Vietnam Store Map controls
  $('#mapStoreSearch')?.addEventListener('input', () => refreshStoreMapFilterView(false));
  $('#mapProvinceFilter')?.addEventListener('change', () => {
    populateMapFilters(state.stores || []);
    refreshStoreMapFilterView(true);
  });
  $('#mapDistrictFilter')?.addEventListener('change', () => refreshStoreMapFilterView(true));
  $$('[data-map-preset]').forEach((btn) => {
    btn.addEventListener('click', () => applyMapPreset(btn.dataset.mapPreset, true));
  });
  $('#mapLocateMeBtn')?.addEventListener('click', locateCurrentUser);
  $('#mapStreetLayerToggle')?.addEventListener('change', syncStreetUnderlayVisibility);
  $('#mapFullscreenBtn')?.addEventListener('click', () => {
    const wrap = $('#vnMapCanvasWrap');
    if (!wrap) return;
    const isExpanded = wrap.classList.toggle('is-expanded');
    $('#mapFullscreenBtn').textContent = isExpanded ? '✕ Thu gọn' : '⛶';
    setTimeout(() => {
      state.map?.invalidateSize();
      updateMapLabelsVisibility();
    }, 150);
  });

  // Notifications drawer
  $('#notifToggleBtn').addEventListener('click', () => {
    $('#cartDrawer').classList.add('hidden');
    $('#notifDrawer').classList.toggle('hidden');
  });
  $('#closeNotifBtn').addEventListener('click', () => $('#notifDrawer').classList.add('hidden'));

  // ── Giỏ hàng drawer ─────────────────────────────────────────────────────
  $('#cartToggleBtn').addEventListener('click', async () => {
    $('#notifDrawer').classList.add('hidden');
    $('#cartDrawer').classList.toggle('hidden');
    if (!$('#cartDrawer').classList.contains('hidden')) {
      await loadCart();
    }
  });
  $('#closeCartBtn').addEventListener('click', () => $('#cartDrawer').classList.add('hidden'));

  // Modals
  $('#closeBoxModalBtn').addEventListener('click', () => $('#boxModal').classList.add('hidden'));
  $('#closeStoreModalBtn')?.addEventListener('click', () => $('#storeDetailModal').classList.add('hidden'));
  $('#storeDetailModal')?.addEventListener('click', (e) => {
    if (e.target === $('#storeDetailModal')) $('#storeDetailModal').classList.add('hidden');
  });
  $('#closeContactModalBtn')?.addEventListener('click', () => $('#contactSellerModal').classList.add('hidden'));
  $('#contactSellerModal')?.addEventListener('click', (e) => {
    if (e.target === $('#contactSellerModal')) $('#contactSellerModal').classList.add('hidden');
  });
  $('#headerLoginBtn')?.addEventListener('click', () => openAuthModal('login'));
  $('#headerRegisterBtn')?.addEventListener('click', () => openAuthModal('register'));
  $('#closeAuthModalBtn').addEventListener('click', () => $('#authModal').classList.add('hidden'));
  $('#authModal').addEventListener('click', (e) => {
    if (e.target === $('#authModal')) $('#authModal').classList.add('hidden');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $('#authModal').classList.add('hidden');
      $('#boxModal').classList.add('hidden');
      $('#storeDetailModal')?.classList.add('hidden');
      $('#contactSellerModal')?.classList.add('hidden');
      $('#chatExchangeModal')?.classList.add('hidden');
      $('#chatImageModal')?.classList.add('hidden');
      $('#legalModal')?.classList.add('hidden');
      $('#cartDrawer').classList.add('hidden');
      $('#notifDrawer').classList.add('hidden');
      $('#userDropdown')?.classList.add('hidden');
      $('#phoneCountryMenu')?.classList.add('hidden');
      if (state.chatDockOpen) closeChatDock();
    }
  });

  // Header user pill & dropdown
  $('#userPill')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!state.user) {
      openAuthModal('login');
      return;
    }
    const menu = $('#userDropdown');
    const isHidden = menu.classList.toggle('hidden');
    $('#userPill').setAttribute('aria-expanded', String(!isHidden));
  });

  $('#headerProfileBtn')?.addEventListener('click', async () => {
    $('#userDropdown')?.classList.add('hidden');
    $('#userPill')?.setAttribute('aria-expanded', 'false');
    await switchView('profile');
  });

  $('#profileBackHomeBtn')?.addEventListener('click', async () => {
    await switchView('rescuer');
  });

  $('#profileLogoutBtn')?.addEventListener('click', () => {
    logoutUser();
  });

  $('#profileAvatarUploadBtn')?.addEventListener('click', () => {
    $('#profileAvatarInput')?.click();
  });

  $('#profileAvatarInput')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const feedback = $('#profileFeedback');
    if (feedback) {
      feedback.classList.add('hidden');
      feedback.textContent = '';
    }
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const data = await api('/api/auth/profile/avatar', { method: 'POST', body: fd });
      state.user = data.user;
      updateUserHeader();
      renderProfileView(data.user);
      toast('Đã cập nhật ảnh đại diện!');
    } catch (err) {
      if (feedback) {
        feedback.textContent = err.message || 'Không thể tải ảnh đại diện.';
        feedback.classList.remove('hidden');
      }
      toast(err.message || 'Không thể tải ảnh đại diện.', true);
    } finally {
      e.target.value = '';
    }
  });

  $('#profileEditForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const feedback = $('#profileFeedback');
    if (feedback) {
      feedback.classList.add('hidden');
      feedback.textContent = '';
    }
    const name = $('#profileNameInput')?.value.trim();
    const email = $('#profileEmailInput')?.value.trim();
    try {
      const data = await api('/api/auth/profile', {
        method: 'PATCH',
        body: { name, email }
      });
      state.user = data.user;
      updateUserHeader();
      renderProfileView(data.user);
      toast('Đã lưu thông tin hồ sơ!');
    } catch (err) {
      if (feedback) {
        feedback.textContent = err.message || 'Không thể cập nhật hồ sơ.';
        feedback.classList.remove('hidden');
      }
      toast(err.message || 'Không thể cập nhật hồ sơ.', true);
    }
  });

  $$('[data-user-view]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      $('#userDropdown')?.classList.add('hidden');
      $('#userPill')?.setAttribute('aria-expanded', 'false');
      const v = btn.dataset.userView;
      if (v === 'home') await navigateMainNav('home');
      else if (v === 'rescuer') await navigateMainNav('shop');
      else await switchView(v);
    });
  });

  $('#headerAccountBtn')?.addEventListener('click', () => {
    $('#userDropdown')?.classList.add('hidden');
    $('#userPill')?.setAttribute('aria-expanded', 'false');
    openAuthModal('login');
  });

  $('#headerLogoutBtn')?.addEventListener('click', () => {
    logoutUser();
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#userMenuWrap')) {
      $('#userDropdown')?.classList.add('hidden');
      $('#userPill')?.setAttribute('aria-expanded', 'false');
    }
    if (!e.target.closest('#phoneCountryWrap')) {
      $('#phoneCountryMenu')?.classList.add('hidden');
      $('#phoneCountryBtn')?.setAttribute('aria-expanded', 'false');
    }
  });

  $$('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => setAuthTab(btn.dataset.authTab));
  });

  $$('[data-auth-portal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.authPortal !== state.authPortal) {
        ['#loginEmail', '#loginPassword'].forEach((sel) => { const el = $(sel); if (el) el.value = ''; });
      }
      setAuthPortal(btn.dataset.authPortal);
      showAuthError('');
    });
  });

  $$('[data-quick-demo]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await demoLogin(btn.dataset.quickDemo, true);
      $('#authModal').classList.add('hidden');
    });
  });

  $$('[data-fill-email]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('#loginEmail').value = btn.dataset.fillEmail;
      $('#loginPassword').value = 'loop2026';
      showAuthError('');
    });
  });

  $$('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById(btn.dataset.togglePw);
      if (!inp) return;
      inp.type = inp.type === 'password' ? 'text' : 'password';
      btn.textContent = inp.type === 'password' ? '👁' : '🙈';
    });
  });

  $$('input[name="regRoleRadio"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      setRegisterRole(radio.value);
      // Chọn vai trò khi đăng ký cũng quyết định không gian mong muốn sau khi tạo tài khoản
      state.authPortal = radio.value === 'store' ? 'provider' : 'buyer';
    });
  });

  function updatePwConfirmHint() {
    const hint = $('#pwConfirmHint');
    if (!hint) return;
    const pw = $('#regPassword')?.value || '';
    const confirmPw = $('#regPasswordConfirm')?.value || '';
    if (!confirmPw) {
      hint.className = 'small-note muted';
      hint.textContent = '';
      return;
    }
    if (pw === confirmPw) {
      hint.className = 'small-note ok-text';
      hint.textContent = '✓ Mật khẩu khớp';
    } else {
      hint.className = 'small-note error-text';
      hint.textContent = 'Mật khẩu chưa khớp';
    }
  }
  $('#regPassword').addEventListener('input', (e) => {
    evaluatePasswordStrength(e.target.value);
    updatePwConfirmHint();
  });
  $('#regPasswordConfirm')?.addEventListener('input', updatePwConfirmHint);
  initPhoneCountrySelector();
  $('#regPhone')?.addEventListener('input', () => validateRegisterPhoneInstant(false));
  $('#regPhone')?.addEventListener('blur', () => validateRegisterPhoneInstant(true));

  $('#logoutBtn').addEventListener('click', () => {
    logoutUser();
  });

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthError('');
    const submitBtn = $('#loginSubmitBtn');
    const origHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span>Đang đăng nhập...</span>';
    }
    try {
      // Mỗi cổng chỉ nhận đúng loại tài khoản: server từ chối (403), client kiểm tra lại để chắc chắn
      const portal = state.authPortal || 'buyer';
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: { email: $('#loginEmail').value, password: $('#loginPassword').value, portal }
      });
      if (roleToSpace(data.user.role) !== portal) {
        throw new Error(`Đây là tài khoản ${ROLE_LABEL[data.user.role] || data.user.role}, không đăng nhập được ở cổng ${AUTH_PORTAL_NAME[portal]}. Vui lòng chọn đúng cổng đăng nhập.`);
      }
      state.token = data.token;
      state.user = data.user;
      localStorage.setItem('loop_token', state.token);
      updateUserHeader();
      $('#authModal').classList.add('hidden');
      await enterSpaceAfterAuth(data.user, `Xin chào ${data.user.name}!`);
    } catch (err) {
      showAuthError(err.message);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origHtml;
      }
    }
  });

  $('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthError('');
    const pw = $('#regPassword').value;
    const pwConfirm = $('#regPasswordConfirm').value;
    if (pw.length < 6) {
      showAuthError('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }
    if (pw !== pwConfirm) {
      showAuthError('Mật khẩu xác nhận chưa khớp. Vui lòng kiểm tra lại.');
      return;
    }
    if (!validateRegisterPhoneInstant(true)) {
      showAuthError('Số điện thoại chưa đúng định dạng quốc gia đã chọn.');
      return;
    }
    const submitBtn = $('#registerSubmitBtn');
    const origHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span>Đang tạo tài khoản...</span>';
    }
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: {
          name: $('#regName').value,
          phone: $('#regPhone').value,
          phoneCountry: state.regPhoneCountry,
          email: $('#regEmail').value,
          password: pw,
          role: $('#regRole').value,
          district: $('#regDistrict').value
        }
      });
      state.token = data.token;
      state.user = data.user;
      localStorage.setItem('loop_token', state.token);
      updateUserHeader();
      $('#authModal').classList.add('hidden');
      await enterSpaceAfterAuth(data.user, 'Đăng ký thành công!');
    } catch (err) {
      showAuthError(err.message);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origHtml;
      }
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
      switchProviderTab('boxes');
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

/* ==================== GIỎ HÀNG (CART) ==================== */

/**
 * State giỏ hàng: lưu danh sách items từ server
 */
state.cart = { items: [], selectedTotal: 0, selectedSaved: 0 };

/**
 * Cập nhật badge số lượng sản phẩm trong giỏ
 */
function updateCartBadge(count) {
  const badge = $('#cartBadge');
  badge.textContent = count;
  badge.classList.toggle('hidden', count === 0);
}

/**
 * Load giỏ hàng từ server và render
 */
async function loadCart() {
  if (!state.token) return;
  try {
    const data = await api('/api/cart');
    state.cart = data;
    updateCartBadge(data.count);
    renderCartItems(data);
  } catch (err) {
    console.warn('[Cart]', err.message);
  }
}

/**
 * Render toàn bộ giỏ hàng
 */
function renderCartItems(data) {
  const { items = [], selectedTotal = 0, selectedSaved = 0 } = data;
  const list = $('#cartItemsList');

  if (items.length === 0) {
    list.innerHTML = '<div class="cart-empty"><span>🛒</span><p>Giỏ hàng đang trống.<br><small>Hãy khám phá các Surprise Box và thêm vào giỏ nhé!</small></p></div>';
    updateCartSummary(0, 0, 0);
    return;
  }

  list.innerHTML = items.map(item => {
    const pct = Math.round((1 - item.rescuePrice / item.originalPrice) * 100);
    const isUnavailable = item.status !== 'active' || item.quantityLeft === 0;
    return `
    <div class="cart-item ${isUnavailable ? 'cart-item--unavailable' : ''}" data-item-id="${item.id}">
      <label class="cart-item-check">
        <input type="checkbox" class="cart-item-checkbox"
          data-item-id="${item.id}"
          ${item.selected ? 'checked' : ''}
          ${isUnavailable ? 'disabled' : ''} />
      </label>
      ${foodImg(item.imageUrl, item.category, item.title, 'cart-item-img')}
      <div class="cart-item-info">
        <div class="cart-item-store">🏪 ${esc(item.storeName)} · ${esc(item.storeDistrict)}</div>
        <div class="cart-item-title">${esc(item.title)}</div>
        <div class="cart-item-meta">🕒 ${esc(item.pickupStart)}–${esc(item.pickupEnd)}</div>
        ${isUnavailable ? '<span class="cart-item-unavail-badge">Hết hàng / Ngừng bán</span>' : ''}
        <div class="cart-item-price-row">
          <span class="price-now">${fmtVnd(item.rescuePrice)}</span>
          <span class="price-orig" style="font-size:0.78rem">${fmtVnd(item.originalPrice)}</span>
          <span class="discount-tag" style="font-size:0.72rem">-${pct}%</span>
        </div>
      </div>
      <div class="cart-item-actions">
        <div class="qty-control qty-control--sm">
          <button type="button" class="qty-btn" data-cart-dec="${item.id}">−</button>
          <input type="number" class="cart-qty-input" data-item-id="${item.id}"
            min="1" max="${item.quantityLeft}" value="${item.quantity}"
            ${isUnavailable ? 'disabled' : ''} />
          <button type="button" class="qty-btn" data-cart-inc="${item.id}" ${item.quantity >= item.quantityLeft ? 'disabled' : ''}>+</button>
        </div>
        <div class="cart-item-subtotal">${fmtVnd(item.rescuePrice * item.quantity)}</div>
        <button class="cart-item-delete-btn" data-cart-delete="${item.id}" title="Xóa sản phẩm">🗑</button>
      </div>
    </div>`;
  }).join('');

  // Tính selectedCount
  const selectedItems = items.filter(i => i.selected && i.status === 'active');
  updateCartSummary(selectedItems.length, selectedTotal, selectedSaved);
  updateSelectAllCheckbox(items);
  bindCartItemEvents(items);
}

function updateCartSummary(selectedCount, total, saved) {
  $('#cartSelectedCount').textContent = `${selectedCount} sản phẩm`;
  $('#cartTotalVnd').textContent = fmtVnd(total);
  $('#cartSavedVnd').textContent = fmtVnd(saved);
  $('#cartCheckoutCount').textContent = selectedCount;
  $('#cartCheckoutBtn').disabled = selectedCount === 0;
}

function updateSelectAllCheckbox(items) {
  const availableItems = items.filter(i => i.status === 'active');
  const allSelected = availableItems.length > 0 && availableItems.every(i => i.selected);
  const selectAllCb = $('#cartSelectAll');
  if (selectAllCb) {
    selectAllCb.checked = allSelected;
    selectAllCb.indeterminate = !allSelected && availableItems.some(i => i.selected);
  }
}

function bindCartItemEvents(items) {
  // Checkbox chọn từng item
  $$('.cart-item-checkbox').forEach(cb => {
    cb.addEventListener('change', async () => {
      const itemId = cb.dataset.itemId;
      await api(`/api/cart/${itemId}`, {
        method: 'PATCH',
        body: { selected: cb.checked }
      });
      await loadCart();
    });
  });

  // Nút tăng/giảm số lượng
  $$('[data-cart-dec]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const itemId = btn.dataset.cartDec;
      const input = $(`input[data-item-id="${itemId}"]`);
      const newQty = Math.max(1, Number(input.value) - 1);
      await api(`/api/cart/${itemId}`, { method: 'PATCH', body: { quantity: newQty } });
      await loadCart();
    });
  });

  $$('[data-cart-inc]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const itemId = btn.dataset.cartInc;
      const input = $(`input[data-item-id="${itemId}"]`);
      const item = items.find(i => String(i.id) === String(itemId));
      const newQty = Math.min(item?.quantityLeft || 99, Number(input.value) + 1);
      await api(`/api/cart/${itemId}`, { method: 'PATCH', body: { quantity: newQty } });
      await loadCart();
    });
  });

  // Nhập số lượng trực tiếp
  $$('.cart-qty-input').forEach(input => {
    let debounceTimer;
    input.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(async () => {
        const itemId = input.dataset.itemId;
        const qty = Math.max(1, Number(input.value) || 1);
        await api(`/api/cart/${itemId}`, { method: 'PATCH', body: { quantity: qty } });
        await loadCart();
      }, 600);
    });
  });

  // Xóa từng item
  $$('[data-cart-delete]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const itemId = btn.dataset.cartDelete;
      if (!confirm('Bạn muốn xóa sản phẩm này khỏi giỏ hàng?')) return;
      await api(`/api/cart/${itemId}`, { method: 'DELETE' });
      toast('Đã xóa sản phẩm khỏi giỏ hàng.');
      await loadCart();
    });
  });
}

/**
 * Bind các nút giỏ hàng (gọi sau DOM sẵn sàng)
 */
function bindCartEvents() {
  // Chọn tất cả
  $('#cartSelectAll').addEventListener('change', async (e) => {
    const checked = e.target.checked;
    const promises = (state.cart.items || [])
      .filter(i => i.status === 'active')
      .map(i => api(`/api/cart/${i.id}`, { method: 'PATCH', body: { selected: checked } }));
    await Promise.all(promises);
    await loadCart();
  });

  // Xóa các item đã chọn
  $('#cartDeleteSelectedBtn').addEventListener('click', async () => {
    const selected = (state.cart.items || []).filter(i => i.selected);
    if (selected.length === 0) { toast('Chưa chọn sản phẩm nào.', true); return; }
    if (!confirm(`Xóa ${selected.length} sản phẩm đã chọn?`)) return;
    await Promise.all(selected.map(i => api(`/api/cart/${i.id}`, { method: 'DELETE' })));
    toast(`Đã xóa ${selected.length} sản phẩm khỏi giỏ hàng.`);
    await loadCart();
  });

  // Xóa toàn bộ giỏ hàng
  $('#cartClearAllBtn').addEventListener('click', async () => {
    if ((state.cart.items || []).length === 0) return;
    if (!confirm('Xóa toàn bộ giỏ hàng?')) return;
    await api('/api/cart', { method: 'DELETE' });
    toast('Đã xóa toàn bộ giỏ hàng.');
    await loadCart();
  });

  // Thanh toán giỏ hàng (các item đang chọn)
  let cartCheckoutIdemKey = null;
  let cartCheckoutSig = '';
  $('#cartCheckoutBtn').addEventListener('click', async () => {
    if (!state.token || !state.user) {
      openAuthModal('login');
      toast('Vui lòng đăng nhập để thanh toán.');
      return;
    }
    const selected = (state.cart.items || []).filter(i => i.selected && i.status === 'active');
    if (selected.length === 0) { toast('Vui lòng chọn ít nhất 1 sản phẩm để thanh toán.', true); return; }
    const paymentMethod = $('#cartPayMethod').value;
    const sig = `${paymentMethod}:${selected.map(i => `${i.id}x${i.quantity}`).join(',')}`;
    if (!cartCheckoutIdemKey || cartCheckoutSig !== sig) {
      cartCheckoutIdemKey = createIdempotencyKey();
      cartCheckoutSig = sig;
    }
    try {
      const { orders } = await api('/api/cart/checkout', {
        method: 'POST',
        headers: { 'Idempotency-Key': cartCheckoutIdemKey },
        body: { paymentMethod }
      });
      cartCheckoutIdemKey = null;
      $('#cartDrawer').classList.add('hidden');
      await loadCart();
      await loadRescuerWorkspace();
      await showOrderSuccessModal(orders);
    } catch (err) {
      toast(err.message, true);
    }
  });
}

/* ==================== CỘNG ĐỒNG LOOP (Phiên 3 – Giao diện) ==================== */
// Dùng API /api/community (Phiên 1 & 2). Mọi sự kiện gắn 1 lần bằng ủy quyền (bindCommunityEvents).
const CM_PAGE_SIZE = 10;
const CM_COMMENT_PAGE_SIZE = 20;
const CM_MAX_IMAGES = 6;
const CM_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const CM_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const CM_STATUS = {
  draft: { label: 'Bản nháp', ico: '📝' },
  pending: { label: 'Chờ duyệt', ico: '⏳' },
  approved: { label: 'Đã duyệt', ico: '✅' },
  rejected: { label: 'Bị từ chối', ico: '⛔' },
  hidden: { label: 'Đã ẩn', ico: '🙈' }
};
// Tab "Bài viết của tôi": draft/hidden chỉ hiện khi có bài (hoặc đang chọn)
const CM_MINE_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ duyệt' },
  { key: 'approved', label: 'Đã duyệt' },
  { key: 'rejected', label: 'Bị từ chối' },
  { key: 'draft', label: 'Bản nháp', optional: true },
  { key: 'hidden', label: 'Đã ẩn', optional: true }
];
const CM_CAT_ICONS = {
  'Chia sẻ thực phẩm': '🥡',
  'Câu chuyện cộng đồng': '💬',
  'Mẹo bảo quản thực phẩm': '🧊',
  'Công thức nấu ăn': '🍳',
  'Chống lãng phí thực phẩm': '♻️',
  'Hoạt động thiện nguyện': '🤲',
  'Kiến thức và kinh nghiệm': '📚'
};
const CM_FALLBACK_REASONS = [
  { code: 'spam', label: 'Nội dung spam hoặc quảng cáo' },
  { code: 'misinformation', label: 'Thông tin sai lệch' },
  { code: 'off_topic', label: 'Nội dung không liên quan đến cộng đồng' },
  { code: 'offensive', label: 'Ngôn từ xúc phạm' },
  { code: 'scam', label: 'Nội dung có dấu hiệu lừa đảo' },
  { code: 'inappropriate_image', label: 'Hình ảnh không phù hợp' },
  { code: 'other', label: 'Lý do khác' }
];

const cm = {
  scope: 'feed', // feed | mine | saved
  categoryId: '',
  q: '',
  mineStatus: 'all',
  page: 0,
  totalPages: 1,
  total: 0,
  posts: new Map(), // id → post (nguồn dữ liệu chung cho thẻ + modal)
  order: [], // thứ tự id đang hiển thị trên danh sách
  loading: false,
  loadError: '',
  reqSeq: 0,
  categories: [],
  summary: null,
  reasons: null,
  detail: null,
  editor: null,
  report: null,
  pending: null,
  searchTimer: null
};

function cmParseDate(s) {
  if (!s) return null;
  const str = String(s);
  const d = new Date(/[TZ]/.test(str) ? str : `${str.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function cmTimeAgo(s) {
  const d = cmParseDate(s);
  if (!d) return '';
  const sec = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (sec < 60) return 'Vừa xong';
  if (sec < 3600) return `${Math.floor(sec / 60)} phút trước`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} giờ trước`;
  if (sec < 7 * 86400) return `${Math.floor(sec / 86400)} ngày trước`;
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function cmFullDate(s) {
  const d = cmParseDate(s);
  return d ? d.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
}

function cmCatIcon(name) {
  return CM_CAT_ICONS[name] || '🏷️';
}

// Màu sticker danh mục (Phiên 6): theo thứ tự 7 danh mục seed trong CM_CAT_ICONS → class cm-tone-1..7
const CM_CAT_TONES = Object.keys(CM_CAT_ICONS);
function cmCatTone(name) {
  const i = CM_CAT_TONES.indexOf(name);
  return i >= 0 ? `cm-tone-${i + 1}` : '';
}

// Gắn class hiệu ứng tạm thời rồi tự gỡ (chỉ gọi từ thao tác click của người dùng)
function cmFlashClass(el, cls, ms = 500) {
  if (!el) return;
  clearTimeout(el._cmFx?.[cls]);
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  el._cmFx = el._cmFx || {};
  el._cmFx[cls] = setTimeout(() => el.classList.remove(cls), ms);
}

// Linh vật Bé Mầm (Phiên 6.5) trong hero Cộng đồng: bấm để nghe mẹo, mắt dõi theo con trỏ,
// phản ứng khi Thích/Lưu/Chia sẻ/Gửi duyệt (chỉ khi hero đang hiện trên màn hình).
const CM_MASCOT_TIPS = [
  'Chào bạn! Mình là Bé Mầm 🌱 Bấm mình thêm để nghe mẹo sống xanh nhé!',
  'Bọc rau bằng khăn giấy hơi ẩm rồi cho vào hộp kín, rau tươi thêm 3–5 ngày 🥬',
  'Bánh mì hơi cứng? Phết bơ tỏi rồi nướng lại là giòn thơm ngay 🥖',
  'Mang hộp riêng khi đi nhận Surprise Box để bớt một túi nilon ♻️',
  'Cơm nguội đem chiên trứng còn ngon hơn cơm mới nấu 🍳',
  'Vỏ trái cây ủ cùng lá khô sẽ thành phân bón cho chậu cây nhà bạn 🌿',
  'Có mẹo hay? Bấm “Tạo bài viết” để cả Đà Nẵng cùng học nha ✍️',
];
const CM_MASCOT_REACTIONS = {
  like: 'Thêm một trái tim xanh cho cộng đồng! 💚',
  save: 'Đã cất vào túi xanh của bạn rồi nè 🔖',
  share: 'Lan tỏa lối sống xanh thôi nào! 📣',
  submit: 'Bài của bạn đang chờ duyệt, mình hồi hộp quá ✨',
};
const cmMascot = { tip: 0, visible: false, sayTimer: null, raf: 0, bound: false };

function cmMascotSay(text, ms = 4200) {
  const box = $('#cmMascot');
  const say = $('#cmMascotSay');
  if (!box || !say) return;
  say.textContent = text;
  box.classList.add('is-talking');
  clearTimeout(cmMascot.sayTimer);
  cmMascot.sayTimer = setTimeout(() => box.classList.remove('is-talking'), ms);
}

function cmMascotReact(kind) {
  const box = $('#cmMascot');
  if (!box || !cmMascot.visible || !CM_MASCOT_REACTIONS[kind]) return;
  cmFlashClass(box, 'is-happy', 1400);
  cmFlashClass(box, 'is-cheer', 1300);
  cmMascotSay(CM_MASCOT_REACTIONS[kind], 2600);
}

function bindCmMascot() {
  const box = $('#cmMascot');
  const btn = $('#cmMascotBtn');
  const hero = box?.closest('.cm-hero');
  if (!box || !btn || !hero || cmMascot.bound) return;
  cmMascot.bound = true;

  btn.addEventListener('click', () => {
    cmMascotSay(CM_MASCOT_TIPS[cmMascot.tip % CM_MASCOT_TIPS.length]);
    cmMascot.tip += 1;
    cmFlashClass(box, 'is-happy', 1600);
    cmFlashClass(box, 'is-hop', 950);
  });

  // Chỉ phản ứng/theo dõi con trỏ khi hero còn trong khung nhìn
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { cmMascot.visible = entry.isIntersecting; }).observe(hero);
  } else {
    cmMascot.visible = true;
  }

  // Mắt dõi theo con trỏ (chuột/bút), tối đa 3px; tắt khi giảm chuyển động
  const setEyes = (x, y) => {
    box.style.setProperty('--cm-eye-x', `${x.toFixed(2)}px`);
    box.style.setProperty('--cm-eye-y', `${y.toFixed(2)}px`);
  };
  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || prefersReducedMotion() || cmMascot.raf) return;
    const { clientX, clientY } = e;
    cmMascot.raf = requestAnimationFrame(() => {
      cmMascot.raf = 0;
      const r = btn.getBoundingClientRect();
      const dx = clientX - (r.left + r.width / 2);
      const dy = clientY - (r.top + r.height * 0.57);
      const dist = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, dist / 160) * 3;
      setEyes((dx / dist) * k, (dy / dist) * k);
    });
  });
  hero.addEventListener('pointerleave', () => setEyes(0, 0));
}

function cmAvatarHtml(author, size = 'md') {
  const name = String(author?.name || 'LOOP').trim();
  const initial = (name.charAt(0) || 'L').toUpperCase();
  const hue = ((Number(author?.id) || 7) * 47) % 360;
  const img = author?.avatar
    ? `<img src="${esc(author.avatar)}" alt="" loading="lazy" onerror="this.remove()" />`
    : '';
  return `<span class="cm-avatar cm-avatar-${size}" style="--cm-hue:${hue}" aria-hidden="true"><span>${esc(initial)}</span>${img}</span>`;
}

function cmUpsertPost(p) {
  if (!p?.id) return p;
  const old = cm.posts.get(p.id);
  if (old) {
    Object.assign(old, p);
    return old;
  }
  cm.posts.set(p.id, p);
  return p;
}

function cmIsLoggedIn() {
  return Boolean(state.token && state.user);
}

// Khách: lưu thao tác dở, mở modal đăng nhập cổng Người mua
function cmRequireLogin(message, pendingAction = null) {
  if (cmIsLoggedIn()) return true;
  cm.pending = pendingAction;
  toast(message || 'Vui lòng đăng nhập để tham gia Cộng đồng LOOP.');
  openAuthModal({ tab: 'login', portal: 'buyer' });
  return false;
}

function runPendingCommunityAction() {
  const action = cm.pending;
  cm.pending = null;
  if (!cmIsLoggedIn() || state.activeView !== 'community') return;
  if (!action) {
    // Modal bài viết đang mở lúc đăng nhập → tải lại để có trạng thái thích/lưu và ô bình luận
    if (cm.detail) openCommunityPost(cm.detail.postId, { skipHistory: true });
    return;
  }
  if (action.type === 'create') openCommunityEditor();
  else if (action.type === 'scope') setCommunityScope(action.scope);
  else if (action.type === 'post') openCommunityPost(action.postId, { focusComment: action.focusComment });
}

async function loadCommunityCategories() {
  try {
    const { categories } = await api('/api/community/categories');
    cm.categories = Array.isArray(categories) ? categories : [];
  } catch {
    // giữ danh mục cũ nếu lỗi mạng
  }
  renderCommunityCategories();
}

async function loadCommunityView(opts = {}) {
  if (opts.scope) cm.scope = opts.scope;
  if (cm.scope !== 'feed' && !cmIsLoggedIn()) cm.scope = 'feed';
  syncCommunityToolbar();
  await Promise.all([loadCommunityCategories(), loadCommunityPosts({ reset: true })]);
}

async function loadCommunityPosts({ reset = false } = {}) {
  const seq = ++cm.reqSeq;
  if (reset) {
    cm.page = 0;
    cm.totalPages = 1;
    cm.total = 0;
    cm.order = [];
    cm.loadError = '';
    renderCommunitySkeleton();
  }
  cm.loading = true;
  syncCommunityLoadMore();
  const params = new URLSearchParams({ page: String(cm.page + 1), limit: String(CM_PAGE_SIZE) });
  let url = '/api/community/posts';
  if (cm.scope === 'feed') {
    if (cm.categoryId) params.set('category_id', cm.categoryId);
    if (cm.q) params.set('q', cm.q);
  } else if (cm.scope === 'mine') {
    url = '/api/community/my-posts';
    params.set('status', cm.mineStatus);
  } else {
    url = '/api/community/bookmarks';
  }
  const appendFrom = cm.order.length;
  try {
    const data = await api(`${url}?${params}`);
    if (seq !== cm.reqSeq) return;
    (data.posts || []).forEach((p) => {
      cmUpsertPost(p);
      if (!cm.order.includes(p.id)) cm.order.push(p.id);
    });
    cm.page = data.pagination?.page || cm.page + 1;
    cm.totalPages = data.pagination?.totalPages || 1;
    cm.total = data.pagination?.total ?? cm.order.length;
    if (data.summary) cm.summary = data.summary;
    cm.loadError = '';
    if (cm.scope === 'mine') renderCommunityStatusTabs();
    renderCommunityFeed(reset ? 0 : appendFrom);
  } catch (err) {
    if (seq !== cm.reqSeq) return;
    if (err.status === 401 && cm.scope !== 'feed') {
      cm.scope = 'feed';
      syncCommunityToolbar();
      loadCommunityPosts({ reset: true });
      return;
    }
    cm.loadError = err.message || 'Không thể tải bài viết.';
    if (reset || !cm.order.length) renderCommunityFeed(0);
    else toast(cm.loadError, true);
  } finally {
    if (seq === cm.reqSeq) {
      cm.loading = false;
      syncCommunityLoadMore();
    }
  }
}

function syncCommunityLoadMore() {
  const wrap = $('#cmMoreWrap');
  const btn = $('#cmLoadMoreBtn');
  if (!wrap || !btn) return;
  const hasMore = cm.page > 0 && cm.page < cm.totalPages && !cm.loadError;
  wrap.classList.toggle('hidden', !hasMore && !(cm.loading && cm.page > 0));
  btn.disabled = cm.loading;
  btn.textContent = cm.loading ? 'Đang tải…' : '⬇ Tải thêm bài viết';
}

function syncCommunityToolbar() {
  $$('[data-cm-scope]').forEach((b) => {
    const on = b.dataset.cmScope === cm.scope;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  const isFeed = cm.scope === 'feed';
  $('#cmSearchWrap')?.classList.toggle('hidden', !isFeed);
  $('#cmCategoryPills')?.classList.toggle('hidden', !isFeed);
  $('#cmStatusTabs')?.classList.toggle('hidden', cm.scope !== 'mine');
  if ($('#cmSearchInput') && $('#cmSearchInput').value.trim() !== cm.q) $('#cmSearchInput').value = cm.q;
  if (cm.scope === 'mine') renderCommunityStatusTabs();
}

function setCommunityScope(scope) {
  if (!['feed', 'mine', 'saved'].includes(scope)) return;
  if (scope !== 'feed') {
    const msg = scope === 'mine' ? 'Đăng nhập để quản lý bài viết của bạn.' : 'Đăng nhập để xem các bài viết đã lưu.';
    if (!cmRequireLogin(msg, { type: 'scope', scope })) return;
  }
  cm.scope = scope;
  syncCommunityToolbar();
  loadCommunityPosts({ reset: true });
  animatePanel($('#cmFeed'));
}

function renderCommunityCategories() {
  const cats = cm.categories;
  const total = cats.reduce((s, c) => s + (Number(c.postCount) || 0), 0);
  animateCount($('#cmStatPosts'), total, (v) => String(Math.round(v)));
  animateCount($('#cmStatCats'), cats.length, (v) => String(Math.round(v)));

  const pills = $('#cmCategoryPills');
  if (pills) {
    const pill = (id, label, count, tone = '') => {
      const on = String(cm.categoryId) === String(id);
      return `<button type="button" class="cm-pill ${tone} ${on ? 'active' : ''}" data-cm-cat="${esc(id)}" aria-pressed="${on}">${label}${count !== null ? ` <span class="cm-pill-count mono">${count}</span>` : ''}</button>`;
    };
    pills.innerHTML = pill('', '🌈 Tất cả', total) + cats.map((c) => pill(c.id, `${cmCatIcon(c.name)} ${esc(c.name)}`, Number(c.postCount) || 0, cmCatTone(c.name))).join('');
  }
  const side = $('#cmSideCats');
  if (side) {
    side.innerHTML = cats.length
      ? cats.map((c) => `
        <li><button type="button" class="cm-side-cat ${cmCatTone(c.name)} ${String(cm.categoryId) === String(c.id) && cm.scope === 'feed' ? 'active' : ''}" data-cm-cat="${c.id}" title="${esc(c.description || '')}">
          <span>${cmCatIcon(c.name)} ${esc(c.name)}</span><span class="mono">${Number(c.postCount) || 0}</span>
        </button></li>`).join('')
      : '<li class="muted small-note">Chưa tải được danh mục.</li>';
  }
  // Ô chọn danh mục trong form soạn bài
  const sel = $('#cmEditorCategory');
  if (sel) {
    const cur = sel.value;
    sel.innerHTML = '<option value="">— Chọn danh mục —</option>' +
      cats.map((c) => `<option value="${c.id}">${cmCatIcon(c.name)} ${esc(c.name)}</option>`).join('');
    sel.value = cur;
  }
}

function setCommunityCategory(id) {
  cm.categoryId = id ? String(id) : '';
  if (cm.scope !== 'feed') {
    cm.scope = 'feed';
    syncCommunityToolbar();
  }
  renderCommunityCategories();
  loadCommunityPosts({ reset: true });
}

function renderCommunityStatusTabs() {
  const wrap = $('#cmStatusTabs');
  if (!wrap) return;
  const sum = cm.summary || {};
  wrap.innerHTML = CM_MINE_TABS
    .filter((t) => !t.optional || (sum[t.key] || 0) > 0 || cm.mineStatus === t.key)
    .map((t) => {
      const on = cm.mineStatus === t.key;
      const st = t.key === 'all' ? '' : `cm-tab-${t.key}`;
      return `<button type="button" class="cm-status-tab ${st} ${on ? 'active' : ''}" data-cm-status="${t.key}" aria-pressed="${on}">
        ${t.key === 'all' ? '🗂️' : CM_STATUS[t.key].ico} ${t.label} <span class="cm-pill-count mono">${sum[t.key] || 0}</span></button>`;
    })
    .join('');
}

function renderCommunitySkeleton() {
  const feed = $('#cmFeed');
  if (!feed) return;
  $('#cmResultNote')?.classList.add('hidden');
  feed.innerHTML = [0, 1, 2].map(() => `
    <div class="cm-card cm-skeleton" aria-hidden="true">
      <div class="cm-card-head"><span class="cm-sk cm-sk-avatar"></span><div class="cm-card-meta"><span class="cm-sk cm-sk-line w40"></span><span class="cm-sk cm-sk-line w25"></span></div></div>
      <span class="cm-sk cm-sk-line w70 h18"></span><span class="cm-sk cm-sk-line w100"></span><span class="cm-sk cm-sk-line w90"></span>
      <span class="cm-sk cm-sk-block"></span>
    </div>`).join('');
}

function cmEmptyStateHtml() {
  if (cm.loadError) {
    return `<div class="cm-empty"><div class="cm-empty-ico">📡</div><h4>Không tải được bài viết</h4><p>${esc(cm.loadError)}</p>
      <button type="button" class="btn btn-outline" data-cm-action="retry">↻ Thử lại</button></div>`;
  }
  if (cm.scope === 'saved') {
    return `<div class="cm-empty"><div class="cm-empty-ico">🔖</div><h4>Bạn chưa lưu bài viết nào</h4>
      <p>Bấm “Lưu” trên những bài hay để đọc lại bất cứ lúc nào.</p>
      <button type="button" class="btn btn-primary" data-cm-action="scope-feed">📰 Khám phá Bảng tin</button></div>`;
  }
  if (cm.scope === 'mine') {
    const st = cm.mineStatus !== 'all' ? ` ở mục “${CM_STATUS[cm.mineStatus]?.label || ''}”` : '';
    return `<div class="cm-empty"><div class="cm-empty-ico">✍️</div><h4>Chưa có bài viết nào${esc(st)}</h4>
      <p>Chia sẻ câu chuyện giải cứu thực phẩm đầu tiên của bạn với cộng đồng nhé!</p>
      <button type="button" class="btn btn-primary" data-cm-action="create">＋ Tạo bài viết</button></div>`;
  }
  if (cm.q || cm.categoryId) {
    return `<div class="cm-empty"><div class="cm-empty-ico">🔍</div><h4>Không tìm thấy bài viết phù hợp</h4>
      <p>Thử từ khóa khác hoặc xem tất cả danh mục.</p>
      <button type="button" class="btn btn-outline" data-cm-action="clear-filters">✕ Xóa bộ lọc</button></div>`;
  }
  return `<div class="cm-empty"><div class="cm-empty-ico">🌱</div><h4>Cộng đồng đang chờ câu chuyện đầu tiên</h4>
    <p>Hãy là người mở màn: chia sẻ một mẹo chống lãng phí hay một lần giải cứu thực phẩm của bạn.</p>
    <button type="button" class="btn btn-primary" data-cm-action="create">＋ Tạo bài viết</button></div>`;
}

function renderCommunityFeed(appendFrom = 0) {
  const feed = $('#cmFeed');
  if (!feed) return;
  const note = $('#cmResultNote');
  if (note) {
    let text = '';
    if (!cm.loadError && cm.scope === 'feed' && (cm.q || cm.categoryId)) {
      const cat = cm.categories.find((c) => String(c.id) === String(cm.categoryId));
      text = `Tìm thấy ${cm.total} bài viết${cm.q ? ` cho “${cm.q}”` : ''}${cat ? ` trong ${cat.name}` : ''}.`;
    } else if (!cm.loadError && cm.scope === 'saved' && cm.total) {
      text = `Bạn đã lưu ${cm.total} bài viết.`;
    }
    note.textContent = text;
    note.classList.toggle('hidden', !text);
  }
  if (!cm.order.length) {
    feed.innerHTML = cmEmptyStateHtml();
    return;
  }
  const mode = cm.scope === 'mine' ? 'mine' : 'feed';
  const html = (ids) => ids.map((id) => cm.posts.get(id)).filter(Boolean).map((p) => cmPostCardHtml(p, { mode })).join('');
  const appending = appendFrom > 0 && feed.querySelector('[data-cm-post]');
  const before = appending ? feed.querySelectorAll(':scope > .cm-card').length : 0;
  if (appending) {
    feed.insertAdjacentHTML('beforeend', html(cm.order.slice(appendFrom)));
  } else {
    feed.innerHTML = html(cm.order);
  }
  // Staggered Card Cascade (Phiên 6): chỉ các thẻ vừa chèn nhận độ trễ 0/55/110ms…
  const cards = feed.querySelectorAll(':scope > .cm-card');
  for (let i = before; i < cards.length; i++) {
    cards[i].style.setProperty('--cm-stagger', `${Math.min(i - before, 8) * 55}ms`);
  }
}

function cmGalleryHtml(images, { preview = false } = {}) {
  const imgs = images || [];
  if (!imgs.length) return '';
  const shown = imgs.slice(0, 4);
  const extra = imgs.length - shown.length;
  return `<div class="cm-gallery n${shown.length}">${shown.map((img, i) => `
    <button type="button" class="cm-gallery-item" data-cm-action="open-image" data-cm-img="${i}" ${preview ? 'tabindex="-1"' : ''} aria-label="Xem ảnh ${i + 1}">
      <img src="${esc(img.imageUrl)}" alt="Ảnh ${i + 1} của bài viết" loading="lazy" />
      ${i === shown.length - 1 && extra > 0 ? `<span class="cm-gallery-more">+${extra}</span>` : ''}
    </button>`).join('')}</div>`;
}

function cmPostMenuHtml(p) {
  const items = p.isOwner
    ? `<button type="button" role="menuitem" data-cm-action="edit">✏️ Chỉnh sửa bài viết</button>
       <button type="button" role="menuitem" data-cm-action="delete" class="is-danger">🗑️ Xóa bài viết</button>`
    : `<button type="button" role="menuitem" data-cm-action="report-post" class="is-danger">🚩 Báo cáo bài viết</button>`;
  return `<div class="cm-menu-wrap">
    <button type="button" class="cm-menu-btn" data-cm-action="menu" aria-haspopup="true" aria-expanded="false" aria-label="Tùy chọn khác">⋯</button>
    <div class="cm-menu hidden" role="menu">
      <button type="button" role="menuitem" data-cm-action="share">🔗 Sao chép liên kết</button>
      ${items}
    </div>
  </div>`;
}

function cmActionBarHtml(p, { preview = false, withReport = false } = {}) {
  const dis = preview ? 'disabled tabindex="-1"' : '';
  return `
    <div class="cm-stats">
      <span>❤️ <b class="mono" data-cm-like-count>${Number(p.likeCount) || 0}</b> lượt thích</span>
      <button type="button" class="cm-stat-link" data-cm-action="comment" ${dis}>💬 <b class="mono" data-cm-comment-count>${Number(p.commentCount) || 0}</b> bình luận</button>
    </div>
    <div class="cm-actions">
      <button type="button" class="cm-act cm-act-like ${p.isLiked ? 'is-on' : ''}" data-cm-action="like" aria-pressed="${Boolean(p.isLiked)}" ${dis}>
        <span class="cm-act-ico">${p.isLiked ? '❤️' : '🤍'}</span><span>Thích</span></button>
      <button type="button" class="cm-act" data-cm-action="comment" ${dis}><span class="cm-act-ico">💬</span><span>Bình luận</span></button>
      <button type="button" class="cm-act cm-act-save ${p.isSaved ? 'is-on' : ''}" data-cm-action="save" aria-pressed="${Boolean(p.isSaved)}" ${dis}>
        <span class="cm-act-ico">🔖</span><span data-cm-save-label>${p.isSaved ? 'Đã lưu' : 'Lưu'}</span></button>
      <button type="button" class="cm-act" data-cm-action="share" ${dis}><span class="cm-act-ico">🔗</span><span>Chia sẻ</span></button>
      ${withReport && !p.isOwner ? `<button type="button" class="cm-act cm-act-report" data-cm-action="report-post" ${dis}><span class="cm-act-ico">🚩</span><span>Báo cáo</span></button>` : ''}
    </div>`;
}

function cmStatusBadgeHtml(status) {
  const st = CM_STATUS[status];
  return st ? `<span class="cm-status cm-status-${status}">${st.ico} ${st.label}</span>` : '';
}

function cmPostCardHtml(p, { mode = 'feed', preview = false } = {}) {
  const mine = mode === 'mine';
  const approved = p.status === 'approved';
  const author = p.author || {};
  const content = String(p.content || '');
  const LIMIT = 280;
  const long = content.length > LIMIT;
  const excerpt = long ? `${content.slice(0, LIMIT).trimEnd()}…` : content;
  const canOpen = !preview && (approved || (mine && p.status !== 'draft'));
  const edited = p.updatedAt && p.createdAt && p.updatedAt !== p.createdAt && approved && !mine;
  const title = esc(p.title || '(Chưa có tiêu đề)');
  let mineBlock = '';
  if (mine) {
    if (p.status === 'rejected') {
      mineBlock += `<div class="cm-reject-box" role="note"><strong>⛔ Lý do từ chối từ Admin</strong><p>${esc(p.rejectionReason || 'Admin chưa ghi lý do cụ thể.')}</p><small>Hãy chỉnh sửa theo góp ý rồi gửi duyệt lại nhé.</small></div>`;
    } else if (p.status === 'hidden') {
      mineBlock += `<div class="cm-reject-box is-hidden" role="note"><strong>🙈 Bài viết đã bị ẩn do vi phạm</strong>${p.rejectionReason ? `<p>${esc(p.rejectionReason)}</p>` : ''}</div>`;
    } else if (p.status === 'pending') {
      mineBlock += '<div class="cm-pending-box" role="note">⏳ Đang chờ Admin phê duyệt. Bài sẽ hiển thị trên Bảng tin ngay khi được duyệt.</div>';
    } else if (p.status === 'draft') {
      mineBlock += '<div class="cm-pending-box is-draft" role="note">📝 Bản nháp: chỉ mình bạn thấy. Hoàn thiện rồi bấm “Gửi duyệt”.</div>';
    }
  }
  const mineActions = mine ? `
    <div class="cm-mine-actions">
      ${canOpen ? '<button type="button" class="btn btn-outline btn-sm" data-cm-action="open">👁 Xem bài</button>' : ''}
      ${['draft', 'rejected'].includes(p.status) ? '<button type="button" class="btn btn-primary btn-sm" data-cm-action="edit">✏️ Chỉnh sửa &amp; Gửi duyệt lại</button>' : ''}
      ${['pending', 'approved'].includes(p.status) ? '<button type="button" class="btn btn-outline btn-sm" data-cm-action="edit">✏️ Chỉnh sửa</button>' : ''}
      <button type="button" class="btn btn-outline btn-sm cm-btn-danger" data-cm-action="delete">🗑️ Xóa bài viết</button>
    </div>` : '';

  return `
  <article class="cm-card ${mine ? 'is-mine' : ''} ${preview ? 'is-preview' : ''}" ${preview ? '' : `data-cm-post="${p.id}"`}>
    <header class="cm-card-head">
      ${cmAvatarHtml(author)}
      <div class="cm-card-meta">
        <strong class="cm-author">${esc(author.name || 'Thành viên LOOP')}</strong>
        <span class="cm-time" title="${esc(cmFullDate(p.createdAt))}">${esc(cmTimeAgo(p.createdAt) || 'Vừa xong')}${edited ? ' · đã chỉnh sửa' : ''}</span>
      </div>
      <div class="cm-card-tags">
        ${p.categoryName ? `<span class="cm-cat-badge ${cmCatTone(p.categoryName)}">${cmCatIcon(p.categoryName)} ${esc(p.categoryName)}</span>` : ''}
        ${mine ? cmStatusBadgeHtml(p.status) : ''}
      </div>
      ${!preview && approved && !mine ? cmPostMenuHtml(p) : ''}
    </header>
    ${mineBlock}
    <h3 class="cm-card-title">${canOpen ? `<button type="button" class="cm-title-link" data-cm-action="open">${title}</button>` : title}</h3>
    ${excerpt ? `<p class="cm-card-text">${esc(excerpt)}${long && canOpen ? ' <button type="button" class="cm-readmore" data-cm-action="open">Xem thêm</button>' : ''}</p>` : ''}
    ${cmGalleryHtml(p.images, { preview: preview || !canOpen })}
    ${(approved && !mine) || preview ? cmActionBarHtml(p, { preview }) : ''}
    ${mine && approved ? `<div class="cm-stats cm-stats-mine"><span>❤️ <b class="mono" data-cm-like-count>${Number(p.likeCount) || 0}</b> lượt thích</span><span>💬 <b class="mono" data-cm-comment-count>${Number(p.commentCount) || 0}</b> bình luận</span></div>` : ''}
    ${mineActions}
  </article>`;
}

// Đồng bộ nút thích/lưu/đếm trên mọi nơi đang hiển thị bài (thẻ + modal)
function cmSyncPostUI(p) {
  $$(`[data-cm-post="${p.id}"]`).forEach((root) => {
    root.querySelectorAll('[data-cm-action="like"]').forEach((b) => {
      b.classList.toggle('is-on', Boolean(p.isLiked));
      b.setAttribute('aria-pressed', String(Boolean(p.isLiked)));
      const ico = b.querySelector('.cm-act-ico');
      if (ico) ico.textContent = p.isLiked ? '❤️' : '🤍';
    });
    root.querySelectorAll('[data-cm-action="save"]').forEach((b) => {
      b.classList.toggle('is-on', Boolean(p.isSaved));
      b.setAttribute('aria-pressed', String(Boolean(p.isSaved)));
      const label = b.querySelector('[data-cm-save-label]');
      if (label) label.textContent = p.isSaved ? 'Đã lưu' : 'Lưu';
    });
    root.querySelectorAll('[data-cm-like-count]').forEach((el) => { el.textContent = Number(p.likeCount) || 0; });
    root.querySelectorAll('[data-cm-comment-count]').forEach((el) => { el.textContent = Number(p.commentCount) || 0; });
  });
}

function cmRemoveFromList(postId) {
  cm.order = cm.order.filter((id) => id !== postId);
  cm.total = Math.max(0, cm.total - 1);
  const card = $(`#cmFeed [data-cm-post="${postId}"]`);
  if (!card) {
    if (!cm.order.length) renderCommunityFeed(0);
    return;
  }
  card.classList.add('is-leaving');
  setTimeout(() => {
    card.remove();
    if (!cm.order.length) renderCommunityFeed(0);
  }, prefersReducedMotion() ? 0 : 220);
}

async function toggleCommunityLike(postId) {
  if (!cmRequireLogin('Đăng nhập để thích bài viết.', null)) return;
  const p = cm.posts.get(postId);
  if (!p || p._likeBusy) return;
  p._likeBusy = true;
  const prev = { isLiked: p.isLiked, likeCount: p.likeCount };
  // Cập nhật lạc quan ngay lập tức, đồng bộ lại theo số liệu server
  p.isLiked = !p.isLiked;
  p.likeCount = Math.max(0, (Number(p.likeCount) || 0) + (p.isLiked ? 1 : -1));
  cmSyncPostUI(p);
  // Graffiti Spray-Burst: chỉ khi người dùng bấm Thích (class tạm, tự gỡ sau 500ms)
  if (p.isLiked) {
    $$(`[data-cm-post="${postId}"] [data-cm-action="like"]`).forEach((b) => cmFlashClass(b, 'is-burst', 500));
    cmMascotReact('like');
  }
  try {
    const r = await api(`/api/community/posts/${postId}/like`, { method: 'POST' });
    p.isLiked = Boolean(r.liked);
    p.likeCount = Number(r.likesCount) || 0;
  } catch (err) {
    Object.assign(p, prev);
    toast(err.message || 'Không thể thích bài viết.', true);
  } finally {
    p._likeBusy = false;
    cmSyncPostUI(p);
  }
}

async function toggleCommunityBookmark(postId) {
  if (!cmRequireLogin('Đăng nhập để lưu bài viết.', null)) return;
  const p = cm.posts.get(postId);
  if (!p || p._saveBusy) return;
  p._saveBusy = true;
  const prev = p.isSaved;
  p.isSaved = !p.isSaved;
  cmSyncPostUI(p);
  if (p.isSaved) {
    $$(`[data-cm-post="${postId}"] [data-cm-action="save"]`).forEach((b) => cmFlashClass(b, 'is-saving', 500));
    cmMascotReact('save');
  }
  try {
    const r = await api(`/api/community/posts/${postId}/bookmark`, { method: 'POST' });
    p.isSaved = Boolean(r.bookmarked);
    toast(r.message || (p.isSaved ? '🔖 Đã lưu bài viết.' : 'Đã bỏ lưu bài viết.'));
    if (cm.scope === 'saved' && !p.isSaved && state.activeView === 'community') cmRemoveFromList(postId);
  } catch (err) {
    p.isSaved = prev;
    toast(err.message || 'Không thể lưu bài viết.', true);
  } finally {
    p._saveBusy = false;
    cmSyncPostUI(p);
  }
}

// Nút Chia sẻ trên thanh tương tác: tạm đổi sang "✓ Đã chép" (nền lime) trong 1.8s
function cmMarkShareCopied(btn) {
  if (!btn || !btn.classList.contains('cm-act')) return;
  const ico = btn.querySelector('.cm-act-ico');
  const label = btn.querySelector('.cm-act-ico + span');
  if (!btn._cmShareOrig) btn._cmShareOrig = { ico: ico?.textContent, label: label?.textContent };
  clearTimeout(btn._cmShareTimer);
  btn.classList.add('is-copied');
  if (ico) ico.textContent = '✓';
  if (label) label.textContent = 'Đã chép';
  btn._cmShareTimer = setTimeout(() => {
    btn.classList.remove('is-copied');
    if (ico) ico.textContent = btn._cmShareOrig.ico;
    if (label) label.textContent = btn._cmShareOrig.label;
  }, 1800);
}

async function shareCommunityPost(postId, btn = null) {
  const url = `${window.location.origin}/cong-dong?post=${postId}`;
  let copied = false;
  try {
    await navigator.clipboard.writeText(url);
    copied = true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    try { copied = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  if (copied) {
    cmMarkShareCopied(btn);
    cmMascotReact('share');
    toast('🔗 Đã sao chép liên kết bài viết! Dán để chia sẻ với bạn bè.');
  }
  else toast(`Không sao chép tự động được. Liên kết: ${url}`, true);
}

async function deleteCommunityPost(postId) {
  const ok = await confirmDialog({
    title: 'Xóa bài viết này?',
    message: 'Bài viết cùng toàn bộ ảnh, bình luận và lượt thích sẽ bị xóa vĩnh viễn, không thể khôi phục.',
    confirmText: 'Xóa bài viết',
    cancelText: 'Giữ lại',
    danger: true
  });
  if (!ok) return;
  try {
    await api(`/api/community/posts/${postId}`, { method: 'DELETE' });
    toast('🗑️ Đã xóa bài viết.');
    if (cm.detail?.postId === postId) closeCommunityModal('cmPostModal');
    cm.posts.delete(postId);
    if (cm.scope === 'mine') {
      loadCommunityPosts({ reset: true });
    } else {
      cmRemoveFromList(postId);
    }
    loadCommunityCategories();
  } catch (err) {
    toast(err.message || 'Không thể xóa bài viết.', true);
  }
}

function closeCommunityMenus(except = null) {
  $$('.cm-menu').forEach((m) => {
    if (m === except) return;
    m.classList.add('hidden');
    m.previousElementSibling?.setAttribute('aria-expanded', 'false');
  });
}

/* ---- Modal: chi tiết bài viết + bình luận ---- */
function cmOpenModal(id) {
  const modal = $(`#${id}`);
  if (!modal) return;
  modal.classList.remove('hidden');
  document.body.classList.add('cm-modal-open');
}

function closeCommunityModal(id, opts = {}) {
  const modal = $(`#${id}`);
  if (!modal || modal.classList.contains('hidden')) return;
  modal.classList.add('hidden');
  if (id === 'cmPostModal') {
    cm.detail = null;
    if (!opts.skipHistory && /^\/(cong-dong|community)\/?$/.test(window.location.pathname) && window.location.search.includes('post=')) {
      try { window.history.replaceState({ view: 'community', nav: 'community' }, '', '/cong-dong'); } catch {}
    }
  }
  if (id === 'cmEditorModal') {
    cmRevokeEditorFiles();
    cm.editor = null;
  }
  if (id === 'cmReportModal') cm.report = null;
  if (id === 'cmAdminActionModal') cma.action = null;
  if (id === 'cmAdminDetailModal') {
    closeCmaLightbox();
    cma.detail = null;
  }
  if (!$$('.cm-modal').some((m) => !m.classList.contains('hidden'))) document.body.classList.remove('cm-modal-open');
}

function closeAllCommunityModals(opts = {}) {
  ['cmAdminActionModal', 'cmAdminDetailModal', 'cmReportModal', 'cmEditorModal', 'cmPostModal'].forEach((id) => closeCommunityModal(id, opts));
}

async function openCommunityFromNotification(postId) {
  if (state.activeView !== 'community') {
    await navigateMainNav('community', { noScroll: true });
    if (state.activeView !== 'community') return;
  }
  const known = cm.posts.get(postId);
  // Bài chưa duyệt / bị từ chối của chính mình → mở "Bài viết của tôi" để thấy trạng thái & lý do
  try {
    const { post } = await api(`/api/community/posts/${postId}`);
    cmUpsertPost(post);
    if (post.status === 'approved') {
      await openCommunityPost(postId);
    } else {
      cm.mineStatus = post.status === 'hidden' || post.status === 'rejected' ? post.status : 'all';
      setCommunityScope('mine');
    }
  } catch {
    if (known) await openCommunityPost(postId);
    else toast('Bài viết không còn tồn tại hoặc đã bị gỡ.', true);
  }
}

async function openCommunityPost(postId, opts = {}) {
  if (!postId) return;
  if (state.activeView !== 'community') {
    await navigateMainNav('community', { noScroll: true });
    if (state.activeView !== 'community') return;
  }
  closeCommunityMenus();
  cm.detail = {
    postId,
    comments: [],
    page: 0,
    totalPages: 1,
    totalComments: 0,
    loadingComments: false,
    replyTo: null,
    replyDraft: '',
    editingId: null,
    editDraft: '',
    imageIndex: Number(opts.imageIndex) || 0
  };
  const body = $('#cmPostModalBody');
  body.innerHTML = '<div class="cm-modal-loading"><span class="cm-spinner" aria-hidden="true"></span> Đang tải bài viết…</div>';
  cmOpenModal('cmPostModal');
  try {
    const { post } = await api(`/api/community/posts/${postId}`);
    if (cm.detail?.postId !== postId) return;
    cmUpsertPost(post);
    renderCommunityPostDetail();
    if (!opts.skipHistory) {
      try { window.history.replaceState({ view: 'community', nav: 'community', post: postId }, '', `/cong-dong?post=${postId}`); } catch {}
    }
    if (post.status === 'approved') {
      await loadCommunityComments({ reset: true });
      if (opts.focusComment) {
        const input = $('#cmCommentInput');
        if (input) {
          input.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
          input.focus({ preventScroll: true });
        }
      }
    }
  } catch (err) {
    if (cm.detail?.postId !== postId) return;
    body.innerHTML = `<div class="cm-empty cm-empty-modal"><div class="cm-empty-ico">🫥</div><h4 id="cmPostModalTitle">Không tìm thấy bài viết</h4>
      <p>${esc(err.status === 404 ? 'Bài viết không tồn tại, chưa được duyệt hoặc đã bị gỡ.' : (err.message || 'Không thể tải bài viết.'))}</p>
      <button type="button" class="btn btn-outline" data-cm-close="cmPostModal">Đóng</button></div>`;
  }
}

function cmViewerHtml(p) {
  const imgs = p.images || [];
  if (!imgs.length) return '';
  const i = Math.min(Math.max(0, cm.detail?.imageIndex || 0), imgs.length - 1);
  const multi = imgs.length > 1;
  return `
    <div class="cm-viewer" id="cmViewer">
      <div class="cm-viewer-main">
        <img src="${esc(imgs[i].imageUrl)}" alt="Ảnh ${i + 1}/${imgs.length} của bài viết" />
        ${multi ? `
          <button type="button" class="cm-viewer-nav prev" data-cm-action="gal-prev" aria-label="Ảnh trước">‹</button>
          <button type="button" class="cm-viewer-nav next" data-cm-action="gal-next" aria-label="Ảnh sau">›</button>
          <span class="cm-viewer-count mono">${i + 1}/${imgs.length}</span>` : ''}
      </div>
      ${multi ? `<div class="cm-viewer-thumbs">${imgs.map((img, k) => `
        <button type="button" class="cm-viewer-thumb ${k === i ? 'active' : ''}" data-cm-action="gal-go" data-cm-img="${k}" aria-label="Xem ảnh ${k + 1}" aria-current="${k === i}">
          <img src="${esc(img.imageUrl)}" alt="" loading="lazy" /></button>`).join('')}</div>` : ''}
    </div>`;
}

function renderCommunityViewer() {
  const p = cm.detail && cm.posts.get(cm.detail.postId);
  const el = $('#cmViewer');
  if (!p || !el) return;
  el.outerHTML = cmViewerHtml(p);
}

function renderCommunityPostDetail() {
  const p = cm.detail && cm.posts.get(cm.detail.postId);
  if (!p) return;
  const approved = p.status === 'approved';
  const author = p.author || {};
  const me = state.user;
  const banner = approved ? '' : `<div class="cm-detail-banner cm-status-${p.status}">${cmStatusBadgeHtml(p.status)}
    <span>${p.status === 'rejected' ? `Lý do từ chối: ${esc(p.rejectionReason || 'chưa ghi')}` : p.status === 'pending' ? 'Bài viết đang chờ Admin phê duyệt, chỉ bạn nhìn thấy.' : p.status === 'hidden' ? `Bài đã bị ẩn${p.rejectionReason ? `: ${esc(p.rejectionReason)}` : '.'}` : 'Bản nháp, chỉ bạn nhìn thấy.'}</span></div>`;
  $('#cmPostModalBody').innerHTML = `
    <article class="cm-detail" data-cm-post="${p.id}">
      <header class="cm-card-head">
        ${cmAvatarHtml(author, 'lg')}
        <div class="cm-card-meta">
          <strong class="cm-author">${esc(author.name || 'Thành viên LOOP')}</strong>
          <span class="cm-time" title="${esc(cmFullDate(p.createdAt))}">${esc(cmTimeAgo(p.createdAt))}${p.categoryName ? ` · ${cmCatIcon(p.categoryName)} ${esc(p.categoryName)}` : ''}</span>
        </div>
        ${approved ? cmPostMenuHtml(p) : ''}
      </header>
      ${banner}
      <h2 class="cm-detail-title" id="cmPostModalTitle">${esc(p.title || '(Chưa có tiêu đề)')}</h2>
      ${cmViewerHtml(p)}
      <div class="cm-detail-content">${esc(p.content || '')}</div>
      ${approved ? cmActionBarHtml(p, { withReport: true }) : ''}
      ${approved ? `
      <section class="cm-comments" aria-labelledby="cmCommentsTitle">
        <h3 id="cmCommentsTitle">💬 Bình luận <span class="cm-pill-count mono" data-cm-comment-count>${Number(p.commentCount) || 0}</span></h3>
        ${me ? `
          <form class="cm-comment-form" id="cmCommentForm">
            ${cmAvatarHtml(me, 'sm')}
            <div class="cm-comment-input-wrap">
              <textarea id="cmCommentInput" rows="2" maxlength="1000" placeholder="Viết bình luận thân thiện, hữu ích…" aria-label="Viết bình luận"></textarea>
              <div class="cm-comment-form-foot"><small class="muted"><span id="cmCommentCount">0</span>/1000</small>
                <button type="submit" class="btn btn-primary btn-sm" id="cmCommentSubmit">Gửi bình luận</button></div>
            </div>
          </form>` : `
          <div class="cm-login-hint"><span>Đăng nhập để tham gia thảo luận cùng cộng đồng.</span>
            <button type="button" class="btn btn-primary btn-sm" data-cm-action="login-comment">Đăng nhập để bình luận</button></div>`}
        <div class="cm-comment-list" id="cmCommentList"><div class="cm-modal-loading small"><span class="cm-spinner" aria-hidden="true"></span> Đang tải bình luận…</div></div>
        <div class="cm-more hidden" id="cmMoreCommentsWrap"><button type="button" class="btn btn-outline btn-sm" data-cm-action="more-comments">Xem thêm bình luận</button></div>
      </section>` : ''}
    </article>`;
}

async function loadCommunityComments({ reset = false } = {}) {
  const d = cm.detail;
  if (!d || d.loadingComments) return;
  const postId = d.postId;
  d.loadingComments = true;
  const moreBtn = $('#cmMoreCommentsWrap button');
  if (moreBtn) {
    moreBtn.disabled = true;
    moreBtn.textContent = 'Đang tải…';
  }
  try {
    const page = reset ? 1 : d.page + 1;
    const data = await api(`/api/community/posts/${postId}/comments?page=${page}&limit=${CM_COMMENT_PAGE_SIZE}`);
    if (cm.detail !== d) return;
    if (reset) d.comments = [];
    const have = new Set(d.comments.map((c) => c.id));
    (data.comments || []).forEach((c) => {
      if (!have.has(c.id)) d.comments.push({ ...c, replies: c.replies || [] });
    });
    d.page = data.pagination?.page || page;
    d.totalPages = data.pagination?.totalPages || 1;
    d.totalComments = Number(data.totalComments) || 0;
    const p = cm.posts.get(postId);
    if (p && Number.isFinite(d.totalComments)) {
      p.commentCount = d.totalComments;
      cmSyncPostUI(p);
    }
    renderCommunityComments();
  } catch (err) {
    if (cm.detail !== d) return;
    const list = $('#cmCommentList');
    if (list && !d.comments.length) {
      list.innerHTML = `<p class="muted small-note">${esc(err.message || 'Không tải được bình luận.')} <button type="button" class="cm-link-btn" data-cm-action="retry-comments">Thử lại</button></p>`;
    } else {
      toast(err.message || 'Không tải được bình luận.', true);
    }
  } finally {
    d.loadingComments = false;
    const btn = $('#cmMoreCommentsWrap button');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Xem thêm bình luận';
    }
  }
}

// Giữ nội dung đang gõ ở ô trả lời / ô sửa khi vẽ lại danh sách
function cmCaptureCommentDrafts() {
  const d = cm.detail;
  if (!d) return;
  const reply = $('#cmReplyInput');
  if (reply) d.replyDraft = reply.value;
  const edit = $('#cmEditCommentInput');
  if (edit) d.editDraft = edit.value;
}

function cmCommentHtml(c, isReply) {
  const d = cm.detail;
  const post = cm.posts.get(d.postId);
  const author = c.author || {};
  const editing = d.editingId === c.id;
  const isOp = post?.author?.id && author.id === post.author.id;
  return `
    <div class="cm-comment ${isReply ? 'is-reply' : ''}" data-cm-comment="${c.id}">
      ${cmAvatarHtml(author, 'sm')}
      <div class="cm-comment-body">
        <div class="cm-bubble">
          <div class="cm-comment-head">
            <strong>${esc(author.name || 'Thành viên LOOP')}</strong>
            ${isOp ? '<span class="cm-op-badge">Tác giả</span>' : ''}
          </div>
          ${editing ? `
            <textarea id="cmEditCommentInput" class="cm-inline-input" rows="2" maxlength="1000" aria-label="Sửa bình luận">${esc(d.editDraft)}</textarea>
            <div class="cm-inline-actions">
              <button type="button" class="btn btn-outline btn-sm" data-cm-action="cancel-edit">Hủy</button>
              <button type="button" class="btn btn-primary btn-sm" data-cm-action="save-comment">Lưu thay đổi</button>
            </div>` : `<p class="cm-comment-text">${esc(c.content)}</p>`}
        </div>
        <div class="cm-comment-tools">
          <span class="cm-time" title="${esc(cmFullDate(c.createdAt))}">${esc(cmTimeAgo(c.createdAt))}${c.isEdited ? ' · đã sửa' : ''}</span>
          <button type="button" data-cm-action="reply">↩ Trả lời</button>
          ${c.canEdit && !editing ? '<button type="button" data-cm-action="edit-comment">✏️ Sửa</button>' : ''}
          ${c.isOwner ? '<button type="button" data-cm-action="delete-comment" class="is-danger">🗑️ Xóa</button>' : ''}
          ${!c.isOwner ? '<button type="button" data-cm-action="report-comment" class="is-muted">🚩 Báo cáo</button>' : ''}
        </div>
      </div>
    </div>`;
}

function renderCommunityComments() {
  const d = cm.detail;
  const list = $('#cmCommentList');
  if (!d || !list) return;
  cmCaptureCommentDrafts();
  if (!d.comments.length) {
    list.innerHTML = '<div class="cm-comment-empty">🌿 Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ suy nghĩ!</div>';
  } else {
    list.innerHTML = d.comments.map((root) => {
      const replying = d.replyTo && d.replyTo.rootId === root.id;
      return `
        <div class="cm-thread" data-cm-thread="${root.id}">
          ${cmCommentHtml(root, false)}
          ${(root.replies || []).length || replying ? `<div class="cm-replies">
            ${(root.replies || []).map((r) => cmCommentHtml(r, true)).join('')}
            ${replying ? `
              <form class="cm-reply-form" id="cmReplyForm">
                ${cmAvatarHtml(state.user, 'xs')}
                <div class="cm-comment-input-wrap">
                  <div class="cm-replying-to">Đang trả lời <b>${esc(d.replyTo.name)}</b></div>
                  <textarea id="cmReplyInput" rows="2" maxlength="1000" placeholder="Viết câu trả lời…" aria-label="Viết câu trả lời">${esc(d.replyDraft)}</textarea>
                  <div class="cm-inline-actions">
                    <button type="button" class="btn btn-outline btn-sm" data-cm-action="cancel-reply">Hủy</button>
                    <button type="submit" class="btn btn-primary btn-sm">Gửi trả lời</button>
                  </div>
                </div>
              </form>` : ''}
          </div>` : ''}
        </div>`;
    }).join('');
  }
  $('#cmMoreCommentsWrap')?.classList.toggle('hidden', !(d.page < d.totalPages));
}

function cmFindComment(commentId) {
  const d = cm.detail;
  if (!d) return null;
  for (const root of d.comments) {
    if (root.id === commentId) return { comment: root, root };
    const r = (root.replies || []).find((x) => x.id === commentId);
    if (r) return { comment: r, root };
  }
  return null;
}

function cmFlashComment(commentId) {
  const el = $(`[data-cm-comment="${commentId}"]`);
  if (!el) return;
  replayAnimation(el, 'cm-new');
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
}

async function submitCommunityComment(text, parentId = null, btn = null) {
  const d = cm.detail;
  if (!d) return false;
  if (!cmRequireLogin('Đăng nhập để bình luận.', { type: 'post', postId: d.postId, focusComment: true })) return false;
  const content = String(text || '').trim();
  if (!content) {
    toast('Vui lòng nhập nội dung bình luận.', true);
    return false;
  }
  if (content.length > 1000) {
    toast('Bình luận tối đa 1000 ký tự.', true);
    return false;
  }
  const label = btn?.textContent;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Đang gửi…';
  }
  try {
    const body = { content };
    if (parentId) body.parent_id = parentId;
    const { comment } = await api(`/api/community/posts/${d.postId}/comments`, { method: 'POST', body });
    if (cm.detail !== d) return true;
    if (comment.parentId) {
      const root = d.comments.find((c) => c.id === comment.parentId);
      if (root) {
        root.replies = [...(root.replies || []), comment];
        root.replyCount = (root.replyCount || 0) + 1;
      }
      d.replyTo = null;
      d.replyDraft = '';
    } else {
      d.comments.unshift({ ...comment, replies: [], replyCount: 0 });
    }
    d.totalComments += 1;
    const p = cm.posts.get(d.postId);
    if (p) {
      p.commentCount = (Number(p.commentCount) || 0) + 1;
      cmSyncPostUI(p);
    }
    if (!comment.parentId) {
      const input = $('#cmCommentInput');
      if (input) input.value = '';
      if ($('#cmCommentCount')) $('#cmCommentCount').textContent = '0';
    }
    renderCommunityComments();
    cmFlashComment(comment.id);
    toast(comment.parentId ? '↩ Đã gửi câu trả lời.' : '💬 Đã gửi bình luận.');
    return true;
  } catch (err) {
    toast(err.message || 'Không thể gửi bình luận.', true);
    return false;
  } finally {
    if (btn && btn.isConnected) {
      btn.disabled = false;
      btn.textContent = label;
    }
  }
}

async function saveCommunityCommentEdit(commentId) {
  const found = cmFindComment(commentId);
  const input = $('#cmEditCommentInput');
  if (!found || !input) return;
  const content = input.value.trim();
  if (!content) {
    toast('Nội dung bình luận không được để trống.', true);
    return;
  }
  if (content === found.comment.content) {
    cm.detail.editingId = null;
    renderCommunityComments();
    return;
  }
  try {
    const { comment } = await api(`/api/community/comments/${commentId}`, { method: 'PUT', body: { content } });
    Object.assign(found.comment, {
      content: comment.content,
      isEdited: comment.isEdited,
      updatedAt: comment.updatedAt,
      canEdit: comment.canEdit
    });
    cm.detail.editingId = null;
    cm.detail.editDraft = '';
    renderCommunityComments();
    cmFlashComment(commentId);
    toast('✏️ Đã cập nhật bình luận.');
  } catch (err) {
    toast(err.message || 'Không thể sửa bình luận.', true);
  }
}

async function deleteCommunityComment(commentId) {
  const found = cmFindComment(commentId);
  if (!found) return;
  const isRoot = found.root.id === commentId;
  const replies = isRoot ? (found.root.replies || []).length : 0;
  const ok = await confirmDialog({
    title: 'Xóa bình luận?',
    message: isRoot && replies ? `Bình luận và ${replies} câu trả lời bên dưới sẽ không còn hiển thị.` : 'Bình luận sẽ bị xóa khỏi bài viết.',
    confirmText: 'Xóa bình luận',
    cancelText: 'Giữ lại',
    danger: true
  });
  if (!ok || !cm.detail) return;
  try {
    await api(`/api/community/comments/${commentId}`, { method: 'DELETE' });
    const d = cm.detail;
    if (!d) return;
    const removed = isRoot ? 1 + replies : 1;
    if (isRoot) d.comments = d.comments.filter((c) => c.id !== commentId);
    else found.root.replies = found.root.replies.filter((r) => r.id !== commentId);
    if (d.editingId === commentId) d.editingId = null;
    if (d.replyTo && isRoot && d.replyTo.rootId === commentId) d.replyTo = null;
    d.totalComments = Math.max(0, d.totalComments - removed);
    const p = cm.posts.get(d.postId);
    if (p) {
      p.commentCount = Math.max(0, (Number(p.commentCount) || 0) - removed);
      cmSyncPostUI(p);
    }
    renderCommunityComments();
    toast('🗑️ Đã xóa bình luận.');
  } catch (err) {
    toast(err.message || 'Không thể xóa bình luận.', true);
  }
}

/* ---- Modal: báo cáo vi phạm ---- */
async function openCommunityReport({ postId = null, commentId = null }) {
  if (!cmRequireLogin('Đăng nhập để báo cáo nội dung vi phạm.', null)) return;
  if (!cm.reasons) {
    try {
      const { reasons } = await api('/api/community/report-reasons');
      cm.reasons = Array.isArray(reasons) && reasons.length ? reasons : CM_FALLBACK_REASONS;
    } catch {
      cm.reasons = CM_FALLBACK_REASONS;
    }
  }
  cm.report = { postId, commentId };
  closeCommunityMenus();
  const reasons = commentId ? cm.reasons.filter((r) => r.code !== 'inappropriate_image') : cm.reasons;
  const list = $('#cmReasonList');
  list.innerHTML = '<legend class="sr-only">Lý do báo cáo</legend>' + reasons.map((r, i) => `
    <label class="cm-reason">
      <input type="radio" name="cmReportReason" value="${esc(r.code)}" />
      <span>${esc(r.label)}</span>
    </label>`).join('');
  const target = commentId ? 'bình luận' : 'bài viết';
  const post = !commentId && postId ? cm.posts.get(postId) : null;
  $('#cmReportTitle').textContent = `🚩 Báo cáo ${target}`;
  $('#cmReportTarget').textContent = post
    ? `Bài viết: “${String(post.title || '').slice(0, 80)}”. Chọn 1 lý do phù hợp nhất.`
    : `Chọn 1 lý do phù hợp nhất cho ${target} này. Admin sẽ xem xét sớm.`;
  $('#cmReportDesc').value = '';
  $('#cmReportDescHint').textContent = '(không bắt buộc)';
  $('#cmReportError').classList.add('hidden');
  $('#cmReportSubmitBtn').disabled = false;
  cmOpenModal('cmReportModal');
  list.querySelector('input')?.focus();
}

async function submitCommunityReport() {
  const r = cm.report;
  if (!r) return;
  const errEl = $('#cmReportError');
  const showErr = (msg) => {
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
  };
  const reason = $('input[name="cmReportReason"]:checked')?.value;
  const description = $('#cmReportDesc').value.trim();
  if (!reason) return showErr('Vui lòng chọn một lý do báo cáo.');
  if (reason === 'other' && description.length < 5) return showErr('Với “Lý do khác”, vui lòng mô tả cụ thể (ít nhất 5 ký tự).');
  errEl.classList.add('hidden');
  const btn = $('#cmReportSubmitBtn');
  btn.disabled = true;
  btn.textContent = 'Đang gửi…';
  try {
    const body = { reason, description };
    if (r.commentId) body.comment_id = r.commentId;
    else body.post_id = r.postId;
    await api('/api/community/reports', { method: 'POST', body });
    closeCommunityModal('cmReportModal');
    toast('✅ Đã gửi báo cáo. Cảm ơn bạn đã giúp cộng đồng LOOP an toàn hơn!');
  } catch (err) {
    showErr(err.message || 'Không thể gửi báo cáo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Gửi báo cáo';
  }
}

/* ---- Modal: tạo / chỉnh sửa bài viết (có xem trước) ---- */
function cmRevokeEditorFiles() {
  (cm.editor?.files || []).forEach((f) => {
    try { URL.revokeObjectURL(f.url); } catch {}
  });
}

function cmEditorImageCount() {
  const ed = cm.editor;
  if (!ed) return 0;
  return ed.existing.filter((img) => !ed.removeIds.has(img.id)).length + ed.files.length;
}

function renderCommunityEditorThumbs() {
  const ed = cm.editor;
  const wrap = $('#cmEditorThumbs');
  if (!ed || !wrap) return;
  const kept = ed.existing.filter((img) => !ed.removeIds.has(img.id));
  const count = kept.length + ed.files.length;
  wrap.innerHTML = [
    ...kept.map((img) => `
      <div class="cm-thumb"><img src="${esc(img.imageUrl)}" alt="Ảnh đã đăng" />
        <button type="button" class="cm-thumb-x" data-cm-thumb="old:${img.id}" aria-label="Xóa ảnh này">✕</button></div>`),
    ...ed.files.map((f, i) => `
      <div class="cm-thumb is-new"><img src="${esc(f.url)}" alt="${esc(f.file.name)}" />
        <span class="cm-thumb-tag">Mới</span>
        <button type="button" class="cm-thumb-x" data-cm-thumb="new:${i}" aria-label="Xóa ảnh ${esc(f.file.name)}">✕</button></div>`),
    count < CM_MAX_IMAGES
      ? `<button type="button" class="cm-thumb cm-thumb-add" data-cm-thumb="add"><span aria-hidden="true">📷</span><span>Thêm ảnh</span><small class="mono">${count}/${CM_MAX_IMAGES}</small></button>`
      : ''
  ].join('');
}

function cmEditorSetError(msg) {
  const el = $('#cmEditorError');
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
}

function cmEditorSetMode(mode) {
  const ed = cm.editor;
  if (!ed) return;
  ed.mode = mode === 'preview' ? 'preview' : 'edit';
  const preview = ed.mode === 'preview';
  $$('[data-cm-mode]').forEach((b) => {
    const on = b.dataset.cmMode === ed.mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('#cmEditorForm').classList.toggle('hidden', preview);
  $('#cmEditorPreview').classList.toggle('hidden', !preview);
  $('#cmPreviewToggleBtn').textContent = preview ? '✏️ Quay lại soạn bài' : '👁 Xem trước bài viết';
  if (preview) renderCommunityEditorPreview();
}

function renderCommunityEditorPreview() {
  const ed = cm.editor;
  if (!ed) return;
  const catId = $('#cmEditorCategory').value;
  const cat = cm.categories.find((c) => String(c.id) === String(catId));
  const kept = ed.existing.filter((img) => !ed.removeIds.has(img.id));
  const fake = {
    id: 0,
    title: $('#cmEditorTitleInput').value.trim() || 'Tiêu đề bài viết của bạn',
    content: $('#cmEditorContent').value.trim() || 'Nội dung bài viết sẽ hiển thị ở đây…',
    categoryName: cat?.name || '',
    author: state.user || {},
    images: [...kept, ...ed.files.map((f) => ({ imageUrl: f.url }))],
    likeCount: ed.post?.likeCount || 0,
    commentCount: ed.post?.commentCount || 0,
    isLiked: false,
    isSaved: false,
    status: 'approved',
    createdAt: new Date().toISOString()
  };
  $('#cmEditorPreview').innerHTML = `
    <p class="cm-preview-note">👁 Đây là giao diện thẻ bài viết sẽ hiển thị trên Bảng tin sau khi được Admin duyệt.</p>
    ${cmPostCardHtml(fake, { preview: true })}`;
}

async function openCommunityEditor(postId = null) {
  if (!cmRequireLogin('Đăng nhập để tạo bài viết chia sẻ với cộng đồng.', postId ? null : { type: 'create' })) return;
  closeCommunityMenus();
  if (!cm.categories.length) await loadCommunityCategories();
  let post = null;
  if (postId) {
    try {
      ({ post } = await api(`/api/community/posts/${postId}`));
    } catch (err) {
      toast(err.message || 'Không thể mở bài viết để chỉnh sửa.', true);
      return;
    }
    if (post.status === 'hidden') {
      toast('Bài viết đã bị ẩn do vi phạm nên không thể chỉnh sửa.', true);
      return;
    }
  }
  cmRevokeEditorFiles();
  cm.editor = { postId, post, existing: [...(post?.images || [])], removeIds: new Set(), files: [], mode: 'edit', busy: false };
  $('#cmEditorTitle').textContent = post ? '✏️ Chỉnh sửa bài viết' : '✍️ Tạo bài viết mới';
  $('#cmEditorTitleInput').value = post?.title || '';
  $('#cmEditorCategory').value = post?.categoryId ? String(post.categoryId) : (cm.scope === 'feed' && cm.categoryId ? cm.categoryId : '');
  $('#cmEditorContent').value = post?.content || '';
  $('#cmTitleCount').textContent = String($('#cmEditorTitleInput').value.length);
  $('#cmContentCount').textContent = String($('#cmEditorContent').value.length);
  const notice = $('#cmEditorRejected');
  if (post?.status === 'rejected') {
    notice.className = 'cm-reject-box';
    notice.innerHTML = `<strong>⛔ Lý do từ chối từ Admin</strong><p>${esc(post.rejectionReason || 'Admin chưa ghi lý do cụ thể.')}</p><small>Chỉnh sửa theo góp ý rồi bấm “Gửi duyệt lại”.</small>`;
  } else if (post?.status === 'approved') {
    notice.className = 'cm-pending-box';
    notice.textContent = 'ℹ️ Bài viết đã được duyệt. Sau khi chỉnh sửa, bài sẽ tạm ẩn khỏi Bảng tin và chờ Admin duyệt lại.';
  } else if (post?.status === 'pending') {
    notice.className = 'cm-pending-box';
    notice.textContent = '⏳ Bài viết đang chờ duyệt. Bạn vẫn có thể chỉnh sửa trước khi Admin xem xét.';
  } else {
    notice.className = 'hidden';
    notice.innerHTML = '';
  }
  $('#cmSubmitBtn').textContent = post && post.status !== 'draft' ? '🚀 Gửi duyệt lại' : '🚀 Gửi duyệt';
  $('#cmEditorImages').value = '';
  cmEditorSetError('');
  renderCommunityEditorThumbs();
  cmEditorSetMode('edit');
  $('#cmEditorFormWrap').classList.remove('hidden');
  $('#cmEditorSuccess').classList.add('hidden');
  cmOpenModal('cmEditorModal');
  requestAnimationFrame(() => $('#cmEditorTitleInput')?.focus());
}

function addCommunityEditorFiles(fileList) {
  const ed = cm.editor;
  if (!ed) return;
  const errors = [];
  for (const file of Array.from(fileList || [])) {
    if (cmEditorImageCount() >= CM_MAX_IMAGES) {
      errors.push(`Mỗi bài viết tối đa ${CM_MAX_IMAGES} ảnh.`);
      break;
    }
    if (!CM_IMAGE_TYPES.includes(file.type)) {
      errors.push(`“${file.name}” không phải ảnh JPG/PNG/WebP.`);
      continue;
    }
    if (file.size > CM_MAX_IMAGE_BYTES) {
      errors.push(`“${file.name}” vượt quá 5MB.`);
      continue;
    }
    ed.files.push({ file, url: URL.createObjectURL(file) });
  }
  cmEditorSetError(errors.join(' '));
  renderCommunityEditorThumbs();
}

function cmValidateEditor(status) {
  const title = $('#cmEditorTitleInput').value.trim();
  const content = $('#cmEditorContent').value.trim();
  const cat = $('#cmEditorCategory').value;
  if (!title) return { msg: 'Vui lòng nhập tiêu đề bài viết.', field: '#cmEditorTitleInput' };
  if (title.length > 200) return { msg: 'Tiêu đề tối đa 200 ký tự.', field: '#cmEditorTitleInput' };
  if (content.length > 10000) return { msg: 'Nội dung tối đa 10.000 ký tự.', field: '#cmEditorContent' };
  if (status === 'pending') {
    if (title.length < 5) return { msg: 'Tiêu đề cần ít nhất 5 ký tự để gửi duyệt.', field: '#cmEditorTitleInput' };
    if (!cat) return { msg: 'Vui lòng chọn danh mục cho bài viết.', field: '#cmEditorCategory' };
    if (content.length < 20) return { msg: 'Nội dung cần ít nhất 20 ký tự để gửi duyệt.', field: '#cmEditorContent' };
  }
  return null;
}

async function submitCommunityEditor(status) {
  const ed = cm.editor;
  if (!ed || ed.busy) return;
  const invalid = cmValidateEditor(status);
  if (invalid) {
    cmEditorSetMode('edit');
    cmEditorSetError(invalid.msg);
    $(invalid.field)?.focus();
    return;
  }
  cmEditorSetError('');
  const fd = new FormData();
  fd.append('title', $('#cmEditorTitleInput').value.trim());
  fd.append('content', $('#cmEditorContent').value.trim());
  const cat = $('#cmEditorCategory').value;
  if (cat) fd.append('category_id', cat);
  fd.append('status', status);
  ed.files.forEach((f) => fd.append('images', f.file));
  if (ed.removeIds.size) fd.append('removeImageIds', JSON.stringify([...ed.removeIds]));

  ed.busy = true;
  const draftBtn = $('#cmSaveDraftBtn');
  const submitBtn = $('#cmSubmitBtn');
  const labels = [draftBtn.textContent, submitBtn.textContent];
  draftBtn.disabled = true;
  submitBtn.disabled = true;
  (status === 'draft' ? draftBtn : submitBtn).textContent = status === 'draft' ? 'Đang lưu…' : 'Đang gửi…';
  try {
    const url = ed.postId ? `/api/community/posts/${ed.postId}` : '/api/community/posts';
    const { post, message } = await api(url, { method: ed.postId ? 'PUT' : 'POST', body: fd });
    cmUpsertPost(post);
    // Bài đã sửa không còn "approved" thì rút khỏi Bảng tin / Bài đã lưu
    if (cm.scope !== 'mine' && cm.order.includes(post.id) && post.status !== 'approved') cmRemoveFromList(post.id);
    if (cm.scope === 'mine') loadCommunityPosts({ reset: true });
    cmRevokeEditorFiles();
    if (cm.editor === ed) {
      ed.files = [];
      if (status === 'pending') {
        $('#cmEditorFormWrap').classList.add('hidden');
        $('#cmEditorSuccess').classList.remove('hidden');
        $('#cmGoMinePostsBtn')?.focus();
        cmMascotReact('submit');
      } else {
        closeCommunityModal('cmEditorModal');
      }
    }
    toast(message || (status === 'draft' ? '💾 Đã lưu bản nháp.' : '⏳ Đã gửi bài viết, vui lòng chờ Admin phê duyệt.'));
  } catch (err) {
    cmEditorSetError(err.message || 'Không thể lưu bài viết.');
  } finally {
    ed.busy = false;
    draftBtn.disabled = false;
    submitBtn.disabled = false;
    draftBtn.textContent = labels[0];
    submitBtn.textContent = labels[1];
  }
}

/* ---- Ủy quyền sự kiện ---- */
function handleCommunityAction(btn, e) {
  const action = btn.dataset.cmAction;
  const postEl = btn.closest('[data-cm-post]');
  const postId = postEl ? Number(postEl.dataset.cmPost) : null;
  const commentEl = btn.closest('[data-cm-comment]');
  const commentId = commentEl ? Number(commentEl.dataset.cmComment) : null;
  const d = cm.detail;

  switch (action) {
    case 'create':
      openCommunityEditor();
      break;
    case 'open':
      if (postId) openCommunityPost(postId);
      break;
    case 'comment':
      if (!postId) break;
      if (d?.postId === postId && $('#cmPostModal').contains(btn)) {
        const input = $('#cmCommentInput');
        if (input) {
          input.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
          input.focus({ preventScroll: true });
        } else {
          cmRequireLogin('Đăng nhập để bình luận.', { type: 'post', postId, focusComment: true });
        }
      } else {
        openCommunityPost(postId, { focusComment: true });
      }
      break;
    case 'open-image':
      if (postId) openCommunityPost(postId, { imageIndex: Number(btn.dataset.cmImg) || 0 });
      break;
    case 'like':
      if (postId) toggleCommunityLike(postId);
      break;
    case 'save':
      if (postId) toggleCommunityBookmark(postId);
      break;
    case 'share':
      closeCommunityMenus();
      if (postId) shareCommunityPost(postId, btn);
      break;
    case 'menu': {
      e.stopPropagation();
      const menu = btn.nextElementSibling;
      const willOpen = menu.classList.contains('hidden');
      closeCommunityMenus(menu);
      menu.classList.toggle('hidden', !willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) menu.querySelector('button')?.focus();
      break;
    }
    case 'report-post':
      closeCommunityMenus();
      if (postId) openCommunityReport({ postId });
      break;
    case 'edit':
      closeCommunityMenus();
      if (postId) openCommunityEditor(postId);
      break;
    case 'delete':
      closeCommunityMenus();
      if (postId) deleteCommunityPost(postId);
      break;
    case 'retry':
      loadCommunityPosts({ reset: true });
      break;
    case 'scope-feed':
      setCommunityScope('feed');
      break;
    case 'clear-filters':
      cm.q = '';
      if ($('#cmSearchInput')) $('#cmSearchInput').value = '';
      setCommunityCategory('');
      break;
    case 'gal-prev':
    case 'gal-next':
    case 'gal-go': {
      const p = d && cm.posts.get(d.postId);
      const n = p?.images?.length || 0;
      if (!n) break;
      if (action === 'gal-go') d.imageIndex = Number(btn.dataset.cmImg) || 0;
      else d.imageIndex = (d.imageIndex + (action === 'gal-next' ? 1 : -1) + n) % n;
      renderCommunityViewer();
      break;
    }
    case 'login-comment':
      if (d) cmRequireLogin('Đăng nhập để bình luận.', { type: 'post', postId: d.postId, focusComment: true });
      break;
    case 'more-comments':
      loadCommunityComments();
      break;
    case 'retry-comments':
      loadCommunityComments({ reset: true });
      break;
    case 'reply': {
      if (!d || !commentId) break;
      if (!cmRequireLogin('Đăng nhập để trả lời bình luận.', { type: 'post', postId: d.postId })) break;
      const found = cmFindComment(commentId);
      if (!found) break;
      cmCaptureCommentDrafts();
      const name = found.comment.author?.name || 'Thành viên LOOP';
      const isSelf = found.comment.author?.id === state.user?.id;
      // Trả lời 1 câu trả lời: vẫn gắn vào bình luận gốc (cây 2 cấp), gợi ý nhắc tên
      const sameThread = d.replyTo?.rootId === found.root.id;
      d.replyTo = { rootId: found.root.id, name };
      if (!sameThread || !d.replyDraft) d.replyDraft = found.comment.id !== found.root.id && !isSelf ? `@${name} ` : '';
      renderCommunityComments();
      const input = $('#cmReplyInput');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
      break;
    }
    case 'cancel-reply':
      if (d) {
        d.replyTo = null;
        d.replyDraft = '';
        renderCommunityComments();
      }
      break;
    case 'edit-comment': {
      const found = cmFindComment(commentId);
      if (!d || !found) break;
      cmCaptureCommentDrafts();
      d.editingId = commentId;
      d.editDraft = found.comment.content;
      renderCommunityComments();
      $('#cmEditCommentInput')?.focus();
      break;
    }
    case 'cancel-edit':
      if (d) {
        d.editingId = null;
        d.editDraft = '';
        renderCommunityComments();
      }
      break;
    case 'save-comment':
      if (commentId) saveCommunityCommentEdit(commentId);
      break;
    case 'delete-comment':
      if (commentId) deleteCommunityComment(commentId);
      break;
    case 'report-comment':
      if (commentId) openCommunityReport({ commentId, postId: d?.postId || null });
      break;
    default:
      break;
  }
}

function bindCommunityEvents() {
  const view = $('#view-community');
  if (!view) return;
  const onClick = (e) => {
    const btn = e.target.closest('[data-cm-action]');
    if (btn && !btn.disabled) {
      handleCommunityAction(btn, e);
      return;
    }
    const cat = e.target.closest('[data-cm-cat]');
    if (cat) {
      setCommunityCategory(cat.dataset.cmCat);
      if (cat.classList.contains('cm-side-cat')) $('#cmCategoryPills')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
      return;
    }
    const scope = e.target.closest('[data-cm-scope]');
    if (scope) {
      setCommunityScope(scope.dataset.cmScope);
      return;
    }
    const st = e.target.closest('[data-cm-status]');
    if (st) {
      cm.mineStatus = st.dataset.cmStatus;
      renderCommunityStatusTabs();
      loadCommunityPosts({ reset: true });
    }
  };
  view.addEventListener('click', onClick);
  $('#cmPostModal').addEventListener('click', onClick);

  $('#cmCreateBtn').addEventListener('click', () => openCommunityEditor());
  $('#cmRulesBtn').addEventListener('click', () => {
    const card = $('#cmRulesCard');
    card?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    replayAnimation(card, 'cm-new');
  });
  $('#cmLoadMoreBtn').addEventListener('click', () => {
    if (!cm.loading) loadCommunityPosts();
  });

  // Tìm kiếm có debounce
  $('#cmSearchInput').addEventListener('input', (e) => {
    clearTimeout(cm.searchTimer);
    const value = e.target.value.trim();
    cm.searchTimer = setTimeout(() => {
      if (value === cm.q) return;
      cm.q = value;
      loadCommunityPosts({ reset: true });
    }, 400);
  });
  $('#cmSearchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(cm.searchTimer);
      cm.q = e.target.value.trim();
      loadCommunityPosts({ reset: true });
    }
  });

  // Đóng modal: nút [data-cm-close], bấm nền, phím Esc
  $$('.cm-modal').forEach((modal) => {
    modal.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-cm-close]');
      if (closeBtn) closeCommunityModal(closeBtn.dataset.cmClose);
      else if (e.target === modal) closeCommunityModal(modal.id);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('.oc-dialog-backdrop') || !$('#authModal')?.classList.contains('hidden')) return;
    const openMenu = $$('.cm-menu').find((m) => !m.classList.contains('hidden'));
    if (openMenu) {
      closeCommunityMenus();
      openMenu.previousElementSibling?.focus();
      return;
    }
    // Thứ tự lớp trên cùng → dưới: modal xử lý admin → chi tiết bài (admin) → báo cáo → soạn bài → chi tiết bài
    const top = ['cmAdminActionModal', 'cmAdminDetailModal', 'cmReportModal', 'cmEditorModal', 'cmPostModal'].find((id) => !$(`#${id}`)?.classList.contains('hidden'));
    // Đang phóng to ảnh trong modal chi tiết admin (và không có modal xử lý đè lên) → Esc chỉ đóng ảnh
    if (top === 'cmAdminDetailModal' && !$('#cmaLightbox')?.classList.contains('hidden')) {
      closeCmaLightbox();
      return;
    }
    if (top) closeCommunityModal(top);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.cm-menu-wrap')) closeCommunityMenus();
  });
  // Phím mũi tên trong bộ xem ảnh
  $('#cmPostModal').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || /textarea|input/i.test(e.target.tagName)) return;
    const btn = $(`#cmViewer [data-cm-action="${e.key === 'ArrowLeft' ? 'gal-prev' : 'gal-next'}"]`);
    if (btn) {
      e.preventDefault();
      handleCommunityAction(btn, e);
    }
  });

  // Form bình luận + trả lời (form vẽ lại động → ủy quyền submit)
  $('#cmPostModal').addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'cmCommentForm') {
      submitCommunityComment($('#cmCommentInput')?.value, null, $('#cmCommentSubmit'));
    } else if (e.target.id === 'cmReplyForm' && cm.detail?.replyTo) {
      submitCommunityComment($('#cmReplyInput')?.value, cm.detail.replyTo.rootId, e.target.querySelector('[type="submit"]'));
    }
  });
  $('#cmPostModal').addEventListener('input', (e) => {
    if (e.target.id === 'cmCommentInput' && $('#cmCommentCount')) $('#cmCommentCount').textContent = String(e.target.value.length);
  });
  $('#cmPostModal').addEventListener('keydown', (e) => {
    // Ctrl/Cmd + Enter để gửi nhanh
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && /cmCommentInput|cmReplyInput/.test(e.target.id)) {
      e.preventDefault();
      e.target.closest('form')?.requestSubmit();
    }
  });

  // Soạn bài
  $('#cmEditorTitleInput').addEventListener('input', (e) => { $('#cmTitleCount').textContent = String(e.target.value.length); });
  $('#cmEditorContent').addEventListener('input', (e) => { $('#cmContentCount').textContent = String(e.target.value.length); });
  $('#cmEditorForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitCommunityEditor('pending');
  });
  $('#cmEditorImages').addEventListener('change', (e) => {
    addCommunityEditorFiles(e.target.files);
    e.target.value = '';
  });
  $('#cmEditorThumbs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cm-thumb]');
    const ed = cm.editor;
    if (!b || !ed) return;
    const [kind, val] = b.dataset.cmThumb.split(':');
    if (kind === 'add') {
      $('#cmEditorImages').click();
      return;
    }
    if (kind === 'old') ed.removeIds.add(Number(val));
    if (kind === 'new') {
      const [removed] = ed.files.splice(Number(val), 1);
      if (removed) {
        try { URL.revokeObjectURL(removed.url); } catch {}
      }
    }
    cmEditorSetError('');
    renderCommunityEditorThumbs();
  });
  $$('[data-cm-mode]').forEach((b) => b.addEventListener('click', () => cmEditorSetMode(b.dataset.cmMode)));
  $('#cmPreviewToggleBtn').addEventListener('click', () => cmEditorSetMode(cm.editor?.mode === 'preview' ? 'edit' : 'preview'));
  $('#cmSaveDraftBtn').addEventListener('click', () => submitCommunityEditor('draft'));
  $('#cmSubmitBtn').addEventListener('click', () => submitCommunityEditor('pending'));
  $('#cmGoMinePostsBtn').addEventListener('click', () => {
    closeCommunityModal('cmEditorModal');
    cm.mineStatus = 'pending';
    setCommunityScope('mine');
    const layout = $('#view-community .cm-layout');
    if (layout) {
      const top = layout.getBoundingClientRect().top + window.scrollY - 130;
      window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  });

  // Báo cáo
  $('#cmReportForm').addEventListener('submit', (e) => {
    e.preventDefault();
    submitCommunityReport();
  });
  $('#cmReasonList').addEventListener('change', (e) => {
    if (e.target.name !== 'cmReportReason') return;
    $('#cmReportDescHint').textContent = e.target.value === 'other' ? '(bắt buộc, ít nhất 5 ký tự)' : '(không bắt buộc)';
    $('#cmReportError').classList.add('hidden');
  });

  bindCmMascot();
}

/* ==================== ADMIN: KIỂM DUYỆT CỘNG ĐỒNG (Phiên 3) ==================== */
// Dùng /api/admin/community/* (posts, comments, reports). Panel #admin-panel-community, modal #cmAdminActionModal.
const CMA_PAGE_SIZE = 10;
const CMA_COMMENT_STATUS = {
  visible: { label: 'Đang hiển thị', cls: 'approved', ico: '👁' },
  hidden: { label: 'Đã ẩn', cls: 'hidden', ico: '🙈' },
  deleted: { label: 'Đã xóa', cls: 'rejected', ico: '🗑️' }
};
const CMA_REPORT_STATUS = {
  pending: { label: 'Chờ xử lý', cls: 'pending', ico: '⏳' },
  resolved: { label: 'Đã xử lý', cls: 'approved', ico: '✅' },
  dismissed: { label: 'Đã bác bỏ', cls: 'draft', ico: '↩' }
};
const CMA_REJECT_NOTES = [
  'Nội dung chưa liên quan đến thực phẩm hoặc Cộng đồng LOOP.',
  'Có dấu hiệu quảng cáo, mua bán. Vui lòng chuyển sang hình thức chia sẻ/cho tặng.',
  'Tiêu đề hoặc nội dung còn quá ngắn, chưa rõ ý. Vui lòng bổ sung chi tiết.',
  'Hình ảnh chưa rõ ràng hoặc không phù hợp với nội dung.'
];
const CMA_RESOLVE_NOTES = [
  'Đã xác minh nội dung vi phạm và gỡ khỏi Cộng đồng.',
  'Đã nhắc nhở người đăng, nội dung được giữ lại.',
  'Nội dung không vi phạm quy định Cộng đồng LOOP.'
];

const cma = {
  tab: 'posts',
  posts: { status: 'pending', categoryId: '', q: '', page: 1 },
  comments: { status: 'all', reported: false, q: '', postId: null, postTitle: '', page: 1 },
  reports: { status: 'pending', type: '', reason: '', page: 1 },
  stats: { posts: null, comments: null, reports: null },
  items: new Map(), // key `${tab}:${id}` → dữ liệu đang hiển thị
  expanded: new Set(),
  pagination: null,
  reasons: [],
  seq: 0,
  action: null,
  detail: null, // { id, post, loading, error, busy } của #cmAdminDetailModal
  selected: new Set(), // id bài chờ duyệt đang được chọn để duyệt hàng loạt
  bulkBusy: false,
  bulkProgress: '',
  searchTimer: null,
  bound: false
};

function cmaApiBase() {
  return '/api/admin/community';
}

async function refreshCmAdminStats() {
  if (state.user?.role !== 'admin') return;
  try {
    const [p, c, r] = await Promise.all([
      api(`${cmaApiBase()}/posts?limit=1`),
      api(`${cmaApiBase()}/comments?limit=1`),
      api(`${cmaApiBase()}/reports?limit=1`)
    ]);
    cma.stats = { posts: p.stats, comments: c.stats, reports: r.stats };
    if (Array.isArray(r.reasons)) cma.reasons = r.reasons;
  } catch {
    return;
  }
  renderCmAdminStats();
}

function renderCmAdminStats() {
  const { posts: p, comments: c, reports: r } = cma.stats;
  const pendingPosts = p?.pending || 0;
  const pendingReports = r?.pending || 0;
  const badge = $('#cmaNavBadge');
  if (badge) {
    const n = pendingPosts + pendingReports;
    badge.textContent = n > 99 ? '99+' : String(n);
    badge.classList.toggle('hidden', n === 0);
    badge.title = `${pendingPosts} bài chờ duyệt · ${pendingReports} báo cáo chờ xử lý`;
  }
  if ($('#cmaTabCountPosts')) $('#cmaTabCountPosts').textContent = String(pendingPosts);
  if ($('#cmaTabCountReports')) $('#cmaTabCountReports').textContent = String(pendingReports);
  if ($('#cmaTabCountComments')) $('#cmaTabCountComments').textContent = String(c?.reported || 0);
  $$('.cma-tab-count').forEach((el) => el.classList.toggle('is-zero', el.textContent === '0'));
  const box = $('#cmaStats');
  if (!box) return;
  const tile = (ico, val, label, tone, go) => `
    <button type="button" class="cma-stat cma-tone-${tone}" data-cma-go="${go}">
      <span class="cma-stat-ico" aria-hidden="true">${ico}</span>
      <span class="cma-stat-val mono">${Number(val) || 0}</span>
      <span class="cma-stat-lbl">${label}</span>
    </button>`;
  box.innerHTML = [
    tile('⏳', pendingPosts, 'Bài chờ duyệt', 'amber', 'posts:pending'),
    tile('🚩', pendingReports, 'Báo cáo chờ xử lý', 'red', 'reports:pending'),
    tile('💬', c?.reported || 0, 'Bình luận bị báo cáo', 'orange', 'comments:reported'),
    tile('✅', p?.approved || 0, 'Bài đang hiển thị', 'green', 'posts:approved'),
    tile('⛔', p?.rejected || 0, 'Bài bị từ chối', 'slate', 'posts:rejected'),
    tile('🙈', (p?.hidden || 0) + (c?.hidden || 0), 'Nội dung đã ẩn', 'purple', 'posts:hidden')
  ].join('');
}

async function loadCmAdmin() {
  bindCmAdminEvents();
  syncCmAdminTabs();
  renderCmAdminFilters();
  await Promise.all([refreshCmAdminStats(), loadCmAdminList()]);
}

function syncCmAdminTabs() {
  $$('[data-cma-tab]').forEach((b) => {
    const on = b.dataset.cmaTab === cma.tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
}

function setCmAdminTab(tab, preset = {}) {
  cma.tab = ['posts', 'comments', 'reports'].includes(tab) ? tab : 'posts';
  Object.assign(cma[cma.tab], preset, { page: 1 });
  syncCmAdminTabs();
  renderCmAdminFilters();
  loadCmAdminList();
}

function cmaPill(group, value, label, count, current) {
  const on = String(current) === String(value);
  return `<button type="button" class="cm-status-tab ${on ? 'active' : ''}" data-cma-filter="${group}" data-value="${esc(value)}" aria-pressed="${on}">${label}${count !== undefined ? ` <span class="cm-pill-count mono">${Number(count) || 0}</span>` : ''}</button>`;
}

function renderCmAdminFilters() {
  const box = $('#cmaFilters');
  if (!box) return;
  const f = cma[cma.tab];
  if (cma.tab === 'posts') {
    const s = cma.stats.posts || {};
    const cats = cm.categories || [];
    box.innerHTML = `
      <div class="cma-pills">
        ${cmaPill('status', 'pending', '⏳ Chờ duyệt', s.pending, f.status)}
        ${cmaPill('status', 'approved', '✅ Đã duyệt', s.approved, f.status)}
        ${cmaPill('status', 'rejected', '⛔ Bị từ chối', s.rejected, f.status)}
        ${cmaPill('status', 'hidden', '🙈 Đã ẩn', s.hidden, f.status)}
        ${cmaPill('status', 'draft', '📝 Bản nháp', s.draft, f.status)}
        ${cmaPill('status', 'all', '🗂️ Tất cả', s.total, f.status)}
      </div>
      <div class="cma-filter-row">
        <label class="cm-search cma-search"><span aria-hidden="true">🔍</span>
          <input type="search" data-cma-search value="${esc(f.q)}" placeholder="Tìm tiêu đề, nội dung…" maxlength="100" aria-label="Tìm bài viết" /></label>
        <select class="cma-select" data-cma-select="categoryId" aria-label="Lọc danh mục">
          <option value="">Mọi danh mục</option>
          ${cats.map((c) => `<option value="${c.id}" ${String(f.categoryId) === String(c.id) ? 'selected' : ''}>${cmCatIcon(c.name)} ${esc(c.name)}</option>`).join('')}
        </select>
      </div>`;
    if (!cats.length) loadCommunityCategories().then(() => { if (cma.tab === 'posts') renderCmAdminFilters(); });
  } else if (cma.tab === 'reports') {
    const s = cma.stats.reports || {};
    box.innerHTML = `
      <div class="cma-pills">
        ${cmaPill('status', 'pending', '⏳ Chờ xử lý', s.pending, f.status)}
        ${cmaPill('status', 'resolved', '✅ Đã xử lý', s.resolved, f.status)}
        ${cmaPill('status', 'dismissed', '↩ Đã bác bỏ', s.dismissed, f.status)}
        ${cmaPill('status', 'all', '🗂️ Tất cả', s.total, f.status)}
      </div>
      <div class="cma-filter-row">
        <select class="cma-select" data-cma-select="type" aria-label="Loại nội dung">
          <option value="" ${!f.type ? 'selected' : ''}>Bài viết &amp; bình luận</option>
          <option value="post" ${f.type === 'post' ? 'selected' : ''}>Chỉ bài viết</option>
          <option value="comment" ${f.type === 'comment' ? 'selected' : ''}>Chỉ bình luận</option>
        </select>
        <select class="cma-select" data-cma-select="reason" aria-label="Lý do báo cáo">
          <option value="">Mọi lý do</option>
          ${(cma.reasons.length ? cma.reasons : CM_FALLBACK_REASONS).map((r) => `<option value="${esc(r.code)}" ${f.reason === r.code ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
        </select>
      </div>`;
  } else {
    const s = cma.stats.comments || {};
    box.innerHTML = `
      <div class="cma-pills">
        ${cmaPill('status', 'all', '🗂️ Tất cả', s.total, f.status)}
        ${cmaPill('status', 'visible', '👁 Đang hiển thị', s.visible, f.status)}
        ${cmaPill('status', 'hidden', '🙈 Đã ẩn', s.hidden, f.status)}
        ${cmaPill('status', 'deleted', '🗑️ Đã xóa', s.deleted, f.status)}
        <button type="button" class="cm-status-tab cm-tab-rejected ${f.reported ? 'active' : ''}" data-cma-filter="reported" aria-pressed="${f.reported}">🚩 Đang bị báo cáo <span class="cm-pill-count mono">${s.reported || 0}</span></button>
      </div>
      <div class="cma-filter-row">
        <label class="cm-search cma-search"><span aria-hidden="true">🔍</span>
          <input type="search" data-cma-search value="${esc(f.q)}" placeholder="Tìm nội dung, tên hoặc email…" maxlength="100" aria-label="Tìm bình luận" /></label>
        ${f.postId ? `<span class="cma-chip">📝 Bài #${f.postId}: ${esc(String(f.postTitle || '').slice(0, 40))} <button type="button" data-cma-action="clear-post" aria-label="Bỏ lọc theo bài">✕</button></span>` : ''}
      </div>`;
  }
}

function cmaListUrl() {
  const f = cma[cma.tab];
  const params = new URLSearchParams({ page: String(f.page), limit: String(CMA_PAGE_SIZE) });
  if (cma.tab === 'posts') {
    params.set('status', f.status);
    if (f.categoryId) params.set('category_id', f.categoryId);
    if (f.q) params.set('q', f.q);
  } else if (cma.tab === 'reports') {
    params.set('status', f.status);
    if (f.type) params.set('type', f.type);
    if (f.reason) params.set('reason', f.reason);
  } else {
    params.set('status', f.status);
    if (f.reported) params.set('reported', 'true');
    if (f.q) params.set('q', f.q);
    if (f.postId) params.set('post_id', String(f.postId));
  }
  return `${cmaApiBase()}/${cma.tab}?${params}`;
}

async function loadCmAdminList() {
  const list = $('#cmaList');
  if (!list) return;
  const seq = ++cma.seq;
  const tab = cma.tab;
  if (!cmaBulkEnabled()) cma.selected.clear();
  renderCmaBulkBar();
  list.innerHTML = '<div class="cm-modal-loading"><span class="cm-spinner" aria-hidden="true"></span> Đang tải dữ liệu kiểm duyệt…</div>';
  $('#cmaPager')?.classList.add('hidden');
  try {
    const data = await api(cmaListUrl());
    if (seq !== cma.seq) return;
    const rows = data[tab] || [];
    cma.items = new Map(rows.map((row) => [`${tab}:${row.id}`, row]));
    cma.pagination = data.pagination || null;
    if (data.stats) {
      cma.stats[tab] = data.stats;
      renderCmAdminStats();
      renderCmAdminFilters();
    }
    if (Array.isArray(data.reasons)) cma.reasons = data.reasons;
    renderCmAdminList();
  } catch (err) {
    if (seq !== cma.seq) return;
    list.innerHTML = `<div class="cm-empty"><div class="cm-empty-ico">📡</div><h4>Không tải được dữ liệu</h4><p>${esc(err.message || 'Vui lòng thử lại.')}</p>
      <button type="button" class="btn btn-outline" data-cma-action="reload">↻ Thử lại</button></div>`;
  }
}

function renderCmAdminList() {
  const list = $('#cmaList');
  const rows = [...cma.items.values()];
  if (!rows.length) {
    const empty = {
      posts: cma.posts.status === 'pending' ? ['🎉', 'Không còn bài nào chờ duyệt', 'Bạn đã xử lý hết hàng đợi. Bài mới gửi sẽ xuất hiện tại đây.'] : ['🗂️', 'Không có bài viết phù hợp', 'Thử đổi trạng thái, danh mục hoặc từ khóa.'],
      reports: cma.reports.status === 'pending' ? ['🕊️', 'Không có báo cáo chờ xử lý', 'Cộng đồng đang yên bình. Báo cáo mới sẽ xuất hiện tại đây.'] : ['🗂️', 'Không có báo cáo phù hợp', 'Thử đổi bộ lọc.'],
      comments: ['💬', 'Không có bình luận phù hợp', 'Thử đổi trạng thái hoặc từ khóa.']
    }[cma.tab];
    list.innerHTML = `<div class="cm-empty"><div class="cm-empty-ico">${empty[0]}</div><h4>${empty[1]}</h4><p>${empty[2]}</p></div>`;
  } else {
    const render = { posts: cmaPostCardHtml, reports: cmaReportCardHtml, comments: cmaCommentCardHtml }[cma.tab];
    list.innerHTML = rows.map(render).join('');
  }
  cmaPruneSelection();
  renderCmaBulkBar();
  const pager = $('#cmaPager');
  const pg = cma.pagination;
  if (pager && pg) {
    pager.classList.toggle('hidden', pg.totalPages <= 1);
    pager.innerHTML = `
      <button type="button" class="btn btn-outline btn-sm" data-cma-page="${pg.page - 1}" ${pg.page <= 1 ? 'disabled' : ''}>‹ Trước</button>
      <span class="mono">Trang ${pg.page}/${pg.totalPages} · ${pg.total} mục</span>
      <button type="button" class="btn btn-outline btn-sm" data-cma-page="${pg.page + 1}" ${pg.page >= pg.totalPages ? 'disabled' : ''}>Sau ›</button>`;
  }
}

function cmaThumbsHtml(images) {
  if (!images?.length) return '';
  return `<div class="cma-thumbs">${images.map((img, i) => `
    <a class="cma-thumb" href="${esc(img.imageUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Mở ảnh ${i + 1} trong tab mới">
      <img src="${esc(img.imageUrl)}" alt="Ảnh ${i + 1}" loading="lazy" /></a>`).join('')}</div>`;
}

function cmaExpandableText(key, text, limit = 360) {
  const content = String(text || '');
  if (content.length <= limit) return `<p class="cm-card-text">${esc(content)}</p>`;
  const open = cma.expanded.has(key);
  return `<p class="cm-card-text">${esc(open ? content : `${content.slice(0, limit).trimEnd()}…`)}
    <button type="button" class="cm-readmore" data-cma-action="expand" data-key="${esc(key)}">${open ? 'Thu gọn' : 'Xem toàn bộ'}</button></p>`;
}

function cmaPostCardHtml(p) {
  const author = p.author || {};
  const s = p.status;
  const btn = (action, label, cls = 'btn-outline') => `<button type="button" class="btn ${cls} btn-sm" data-cma-action="${action}">${label}</button>`;
  const actions = [btn('detail', '🔎 Xem chi tiết', 'cma-btn-detail')];
  if (s === 'pending') actions.push(btn('approve', '✅ Duyệt bài', 'btn-primary'), btn('reject', '⛔ Từ chối', 'cma-btn-reject'), btn('hide', '🙈 Ẩn'));
  if (s === 'approved') actions.push(btn('hide', '🙈 Ẩn bài'), btn('reject', '⛔ Từ chối', 'cma-btn-reject'));
  if (s === 'rejected') actions.push(btn('approve', '✅ Duyệt lại', 'btn-primary'), btn('hide', '🙈 Ẩn'));
  if (s === 'hidden') actions.push(btn('approve', '♻️ Khôi phục &amp; duyệt', 'btn-primary'));
  if (s !== 'draft' && (Number(p.commentCount) || 0) > 0) actions.push(btn('post-comments', `💬 Bình luận (${p.commentCount})`));
  actions.push(btn('delete-post', '🗑️ Xóa vĩnh viễn', 'cm-btn-danger'));
  const reasonBox = (s === 'rejected' || s === 'hidden') && p.rejectionReason
    ? `<div class="cm-reject-box ${s === 'hidden' ? 'is-hidden' : ''}"><strong>${s === 'hidden' ? '🙈 Lý do ẩn' : '⛔ Lý do từ chối'}</strong><p>${esc(p.rejectionReason)}</p></div>` : '';
  const selectable = cmaBulkEnabled() && s === 'pending';
  const checked = selectable && cma.selected.has(p.id);
  return `
    <article class="cma-card cma-post is-${s} ${selectable ? 'is-selectable' : ''} ${checked ? 'is-selected' : ''}" data-cma-id="${p.id}">
      <header class="cm-card-head">
        ${selectable ? `<label class="cma-check" title="Chọn để duyệt hàng loạt">
          <input type="checkbox" data-cma-check="${p.id}" ${checked ? 'checked' : ''} ${cma.bulkBusy ? 'disabled' : ''} aria-label="Chọn bài #${p.id} để duyệt hàng loạt" /></label>` : ''}
        ${cmAvatarHtml(author)}
        <div class="cm-card-meta">
          <strong class="cm-author">${esc(author.name || 'Thành viên LOOP')}</strong>
          <span class="cm-time" title="${esc(cmFullDate(p.createdAt))}">#${p.id} · gửi ${esc(cmTimeAgo(p.createdAt))}${p.updatedAt && p.updatedAt !== p.createdAt ? ` · sửa ${esc(cmTimeAgo(p.updatedAt))}` : ''}</span>
        </div>
        <div class="cm-card-tags">
          ${p.categoryName ? `<span class="cm-cat-badge ${cmCatTone(p.categoryName)}">${cmCatIcon(p.categoryName)} ${esc(p.categoryName)}</span>` : '<span class="cm-cat-badge cma-nocat">Chưa chọn danh mục</span>'}
          ${cmStatusBadgeHtml(s)}
        </div>
      </header>
      <h3 class="cm-card-title">${esc(p.title || '(Chưa có tiêu đề)')}</h3>
      ${cmaExpandableText(`post:${p.id}`, p.content)}
      ${cmaThumbsHtml(p.images)}
      ${reasonBox}
      <div class="cma-meta-row">
        <span>❤️ <b class="mono">${Number(p.likeCount) || 0}</b></span>
        <span>💬 <b class="mono">${Number(p.commentCount) || 0}</b></span>
        <span>🖼️ <b class="mono">${(p.images || []).length}</b> ảnh</span>
        ${p.approvedAt && s === 'approved' ? `<span>✅ Duyệt ${esc(cmTimeAgo(p.approvedAt))}</span>` : ''}
      </div>
      ${s === 'draft' ? '<div class="cm-pending-box is-draft">📝 Bản nháp: tác giả chưa gửi duyệt, chưa thể duyệt/từ chối.</div>' : ''}
      <div class="cma-actions">${actions.join('')}</div>
    </article>`;
}

function cmaSmallStatus(map, status) {
  const st = map[status];
  return st ? `<span class="cm-status cm-status-${st.cls}">${st.ico} ${st.label}</span>` : '';
}

function cmaCommentCardHtml(c) {
  const author = c.author || {};
  const btn = (action, label, cls = 'btn-outline') => `<button type="button" class="btn ${cls} btn-sm" data-cma-action="${action}">${label}</button>`;
  const actions = [];
  if (c.status === 'visible') actions.push(btn('c-hide', '🙈 Ẩn'), btn('c-delete', '🗑️ Xóa', 'cm-btn-danger'));
  if (c.status === 'hidden') actions.push(btn('c-visible', '♻️ Khôi phục', 'btn-primary'), btn('c-delete', '🗑️ Xóa', 'cm-btn-danger'));
  if (c.status === 'deleted') actions.push(btn('c-visible', '♻️ Khôi phục', 'btn-primary'));
  if (c.pendingReportCount > 0) actions.push(btn('c-reports', `🚩 Xem ${c.pendingReportCount} báo cáo`));
  return `
    <article class="cma-card cma-comment is-${c.status}" data-cma-id="${c.id}">
      <header class="cm-card-head">
        ${cmAvatarHtml(author, 'sm')}
        <div class="cm-card-meta">
          <strong class="cm-author">${esc(author.name || 'Thành viên LOOP')}</strong>
          <span class="cm-time">${esc(author.email || '')} · #${c.id} · ${esc(cmTimeAgo(c.createdAt))}${c.updatedAt && c.updatedAt !== c.createdAt ? ' · đã sửa' : ''}</span>
        </div>
        <div class="cm-card-tags">
          ${c.pendingReportCount > 0 ? `<span class="cm-status cm-status-rejected">🚩 ${c.pendingReportCount} báo cáo chờ</span>` : (c.reportCount > 0 ? `<span class="cm-status cm-status-draft">🚩 ${c.reportCount} báo cáo</span>` : '')}
          ${cmaSmallStatus(CMA_COMMENT_STATUS, c.status)}
        </div>
      </header>
      <div class="cma-in-post">${c.parentId ? '↩ Trả lời trong' : '💬 Bình luận trong'} bài <b>“${esc(c.postTitle || '')}”</b> ${c.postStatus !== 'approved' ? cmStatusBadgeHtml(c.postStatus) : ''}
        <button type="button" class="cm-link-btn" data-cma-action="c-post">Lọc theo bài này</button></div>
      <blockquote class="cma-quote">${esc(c.content)}</blockquote>
      <div class="cma-actions">${actions.join('')}</div>
    </article>`;
}

function cmaReportCardHtml(r) {
  const isComment = r.targetType === 'comment';
  const btn = (action, label, cls = 'btn-outline') => `<button type="button" class="btn ${cls} btn-sm" data-cma-action="${action}">${label}</button>`;
  let target = '';
  if (isComment && r.comment) {
    target = `
      <div class="cma-target">
        <div class="cma-target-head">💬 Bình luận của <b>${esc(r.comment.author?.name || '')}</b> ${cmaSmallStatus(CMA_COMMENT_STATUS, r.comment.status)}</div>
        <blockquote class="cma-quote">${esc(r.comment.content)}</blockquote>
        ${r.post ? `<div class="cma-in-post">Trong bài <b>“${esc(r.post.title)}”</b> của ${esc(r.post.author?.name || '')}</div>` : ''}
      </div>`;
  } else if (r.post) {
    target = `
      <div class="cma-target">
        <div class="cma-target-head">📝 Bài viết của <b>${esc(r.post.author?.name || '')}</b> ${cmStatusBadgeHtml(r.post.status)}</div>
        <strong class="cma-target-title">${esc(r.post.title)}</strong>
        ${cmaExpandableText(`report:${r.id}`, r.post.content, 220)}
        ${cmaThumbsHtml(r.post.images)}
      </div>`;
  }
  const actions = [];
  if (r.status === 'pending') {
    actions.push(btn('r-resolve', '✅ Xử lý vi phạm', 'btn-primary'), btn('r-dismiss', '↩ Bác bỏ'));
  }
  if (isComment && r.post) actions.push(btn('r-comments', '💬 Bình luận của bài'));
  return `
    <article class="cma-card cma-report is-${r.status}" data-cma-id="${r.id}">
      <header class="cma-report-head">
        <span class="cma-reason">🚩 ${esc(r.reasonLabel || r.reason)}</span>
        <span class="cma-type">${isComment ? '💬 Bình luận' : '📝 Bài viết'}</span>
        ${cmaSmallStatus(CMA_REPORT_STATUS, r.status)}
        <span class="cm-time" title="${esc(cmFullDate(r.createdAt))}">#${r.id} · ${esc(cmTimeAgo(r.createdAt))}</span>
      </header>
      <div class="cma-reporter">${cmAvatarHtml(r.reporter, 'xs')} <span>Người báo cáo: <b>${esc(r.reporter?.name || '')}</b> <span class="muted">${esc(r.reporter?.email || '')}</span></span></div>
      ${r.description ? `<p class="cma-desc">“${esc(r.description)}”</p>` : ''}
      ${target}
      ${r.status !== 'pending' ? `<div class="cma-resolution is-${r.status}"><strong>${r.status === 'resolved' ? '✅ Kết quả xử lý' : '↩ Lý do bác bỏ'}</strong><p>${esc(r.adminNote || '')}</p>
        <small class="muted">${r.handledBy ? `bởi ${esc(r.handledBy.name)}` : ''}${r.handledAt ? ` · ${esc(cmFullDate(r.handledAt))}` : ''}</small></div>` : ''}
      ${actions.length ? `<div class="cma-actions">${actions.join('')}</div>` : ''}
    </article>`;
}

/* ---- Modal xử lý dùng chung ---- */
function openCmAdminAction(config) {
  cma.action = config;
  $('#cmaActionTitle').textContent = config.title;
  $('#cmaActionContext').innerHTML = config.context || '';
  const opts = $('#cmaActionOptions');
  if (config.options?.length) {
    opts.innerHTML = '<legend class="sr-only">Hình thức xử lý</legend>' + config.options.map((o) => `
      <label class="cm-reason cma-option">
        <input type="radio" name="cmaOption" value="${esc(o.value)}" ${o.value === config.defaultOption ? 'checked' : ''} />
        <span><b>${esc(o.label)}</b>${o.desc ? `<small>${esc(o.desc)}</small>` : ''}</span>
      </label>`).join('');
    opts.classList.remove('hidden');
  } else {
    opts.innerHTML = '';
    opts.classList.add('hidden');
  }
  $('#cmaNoteLabel').innerHTML = `${esc(config.noteLabel)} ${config.noteMin ? '<b>*</b>' : '<em class="muted">(không bắt buộc)</em>'}`;
  const note = $('#cmaNote');
  note.value = '';
  note.placeholder = config.placeholder || '';
  $('#cmaNoteHint').textContent = config.hint || (config.noteMin ? `Tối thiểu ${config.noteMin} ký tự. Nội dung này được gửi kèm thông báo.` : 'Nếu nhập, lý do sẽ được gửi kèm thông báo cho người đăng.');
  const quick = $('#cmaQuickNotes');
  if (config.quickNotes?.length) {
    quick.innerHTML = config.quickNotes.map((t) => `<button type="button" class="cma-quick-btn" data-cma-quick="${esc(t)}">${esc(t)}</button>`).join('');
    quick.classList.remove('hidden');
  } else {
    quick.innerHTML = '';
    quick.classList.add('hidden');
  }
  $('#cmaActionError').classList.add('hidden');
  const submit = $('#cmaActionSubmit');
  submit.textContent = config.submitLabel || 'Xác nhận';
  submit.className = `btn ${config.danger ? 'btn-danger' : 'btn-primary'}`;
  submit.disabled = false;
  cmOpenModal('cmAdminActionModal');
  requestAnimationFrame(() => note.focus());
}

async function submitCmAdminAction() {
  const a = cma.action;
  if (!a || a.busy) return;
  const note = $('#cmaNote').value.trim();
  const option = $('input[name="cmaOption"]:checked')?.value;
  const errEl = $('#cmaActionError');
  const fail = (msg) => {
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
  };
  if (a.options?.length && !option) return fail('Vui lòng chọn hình thức xử lý.');
  if (a.noteMin && note.length < a.noteMin) return fail(`${a.noteLabel} cần ít nhất ${a.noteMin} ký tự.`);
  errEl.classList.add('hidden');
  a.busy = true;
  const submit = $('#cmaActionSubmit');
  const label = submit.textContent;
  submit.disabled = true;
  submit.textContent = 'Đang xử lý…';
  try {
    const message = await a.run(note, option);
    closeCommunityModal('cmAdminActionModal');
    if (a.fromDetail) closeCommunityModal('cmAdminDetailModal');
    toast(message || 'Đã xử lý.');
    await cmaAfterChange();
  } catch (err) {
    fail(err.message || 'Không thể xử lý, vui lòng thử lại.');
  } finally {
    a.busy = false;
    if (submit.isConnected) {
      submit.disabled = false;
      submit.textContent = label;
    }
  }
}

async function cmaAfterChange() {
  // Trang hiện tại có thể rỗng sau khi xử lý → lùi 1 trang
  const f = cma[cma.tab];
  if (cma.items.size <= 1 && f.page > 1) f.page -= 1;
  await Promise.all([refreshCmAdminStats(), loadCmAdminList()]);
}

function cmaPostContext(p) {
  return `<div class="cma-context-card"><b>📝 ${esc(p.title || '')}</b><span>${esc(p.author?.name || '')} · ${esc(p.categoryName || 'Chưa có danh mục')}</span></div>`;
}

function cmaCommentContext(c) {
  return `<div class="cma-context-card"><b>💬 ${esc(c.author?.name || '')}</b><span>“${esc(String(c.content || '').slice(0, 160))}”</span></div>`;
}

async function cmaApprovePost(p, opts = {}) {
  const card = $(`#cmaList [data-cma-id="${p.id}"]`);
  const scopes = [card, opts.fromDetail ? $('#cmaDetailFoot') : null].filter(Boolean);
  const setBusy = (on) => scopes.forEach((el) => el.querySelectorAll('button').forEach((b) => { b.disabled = on; }));
  setBusy(true);
  try {
    const r = await api(`${cmaApiBase()}/posts/${p.id}/approve`, { method: 'PATCH' });
    toast(`✅ ${r.message || 'Đã duyệt bài viết.'} Tác giả đã được thông báo.`);
    card?.classList.add('is-leaving');
    if (opts.fromDetail) closeCommunityModal('cmAdminDetailModal');
    cma.selected.delete(p.id);
    await cmaAfterChange();
  } catch (err) {
    toast(err.message || 'Không thể duyệt bài.', true);
    setBusy(false);
  }
}

// Thao tác trên 1 bài viết, dùng chung cho thẻ trong danh sách và modal chi tiết (opts.fromDetail).
// Xử lý xong (thành công) thì đóng modal chi tiết, tải lại danh sách + 6 ô KPI.
function cmaPostAction(action, item, opts = {}) {
  const fromDetail = Boolean(opts.fromDetail);
  switch (action) {
    case 'approve':
      cmaApprovePost(item, { fromDetail });
      break;
    case 'reject':
      openCmAdminAction({
        title: '⛔ Từ chối bài viết',
        context: cmaPostContext(item),
        noteLabel: 'Lý do từ chối',
        noteMin: 5,
        placeholder: 'Giải thích ngắn gọn để tác giả biết cần sửa gì…',
        hint: 'Bắt buộc, tối thiểu 5 ký tự. Tác giả sẽ thấy lý do này trong “Bài viết của tôi” và thông báo.',
        quickNotes: CMA_REJECT_NOTES,
        submitLabel: 'Từ chối bài viết',
        danger: true,
        fromDetail,
        run: async (note) => (await api(`${cmaApiBase()}/posts/${item.id}/reject`, { method: 'PATCH', body: { rejection_reason: note } })).message
      });
      break;
    case 'hide':
      openCmAdminAction({
        title: '🙈 Ẩn bài viết',
        context: cmaPostContext(item),
        noteLabel: 'Lý do ẩn',
        noteMin: 0,
        placeholder: 'VD: Nội dung vi phạm quy định cộng đồng…',
        quickNotes: CMA_REJECT_NOTES.slice(0, 2),
        submitLabel: 'Ẩn bài viết',
        danger: true,
        fromDetail,
        run: async (note) => (await api(`${cmaApiBase()}/posts/${item.id}/hide`, { method: 'PATCH', body: note ? { reason: note } : {} })).message
      });
      break;
    case 'delete-post':
      confirmDialog({
        title: 'Xóa vĩnh viễn bài viết?',
        message: `“${String(item.title || '').slice(0, 80)}” cùng ảnh, bình luận, lượt thích và các báo cáo liên quan sẽ bị xóa, không thể khôi phục. Nếu chỉ cần gỡ khỏi Bảng tin, hãy dùng “Ẩn”.`,
        confirmText: 'Xóa vĩnh viễn',
        cancelText: 'Giữ lại',
        danger: true
      }).then(async (ok) => {
        if (!ok) return;
        try {
          await api(`/api/community/posts/${item.id}`, { method: 'DELETE' });
          toast('🗑️ Đã xóa vĩnh viễn bài viết.');
          if (fromDetail) closeCommunityModal('cmAdminDetailModal');
          cma.selected.delete(item.id);
          await cmaAfterChange();
        } catch (err) {
          toast(err.message || 'Không thể xóa bài viết.', true);
        }
      });
      break;
    default:
      break;
  }
}

/* ---- Modal xem chi tiết toàn bộ bài viết (#cmAdminDetailModal) ---- */
async function openCmAdminDetail(item) {
  const id = Number(item.id);
  cma.detail = { id, post: item, loading: true, error: '' };
  renderCmAdminDetail();
  cmOpenModal('cmAdminDetailModal');
  requestAnimationFrame(() => $('#cmAdminDetailModal .modal-close')?.focus());
  try {
    // Lấy bản mới nhất (admin xem được mọi trạng thái); dữ liệu trong danh sách có thể đã cũ
    const data = await api(`/api/community/posts/${id}`);
    if (cma.detail?.id !== id) return;
    cma.detail.post = { ...item, ...(data.post || {}) };
  } catch (err) {
    if (cma.detail?.id !== id) return;
    cma.detail.error = err.message || 'Không tải được bản mới nhất.';
  }
  cma.detail.loading = false;
  renderCmAdminDetail();
}

function cmaDetailActionsHtml(p) {
  const s = p.status;
  const btn = (action, label, cls = 'btn-outline') => `<button type="button" class="btn ${cls}" data-cma-detail-action="${action}">${label}</button>`;
  const main = [];
  if (s === 'pending') main.push(btn('approve', '✅ Duyệt bài', 'btn-primary'), btn('reject', '⛔ Từ chối', 'cma-btn-reject'), btn('hide', '🙈 Ẩn bài'));
  if (s === 'approved') main.push(btn('hide', '🙈 Ẩn bài'), btn('reject', '⛔ Từ chối', 'cma-btn-reject'));
  if (s === 'rejected') main.push(btn('approve', '✅ Duyệt bài', 'btn-primary'), btn('hide', '🙈 Ẩn bài'));
  if (s === 'hidden') main.push(btn('approve', '♻️ Khôi phục &amp; duyệt', 'btn-primary'));
  return `
    <div class="cma-detail-actions">${main.join('') || '<span class="muted small-note">📝 Bản nháp: tác giả chưa gửi duyệt, chưa thể duyệt/từ chối.</span>'}</div>
    <div class="cma-detail-actions">
      <button type="button" class="btn btn-outline" data-cm-close="cmAdminDetailModal">Đóng</button>
      ${btn('delete-post', '🗑️ Xóa vĩnh viễn', 'cm-btn-danger')}
    </div>`;
}

function renderCmAdminDetail() {
  const body = $('#cmaDetailBody');
  const foot = $('#cmaDetailFoot');
  const d = cma.detail;
  if (!body || !foot || !d) return;
  const p = d.post || {};
  const author = p.author || {};
  const s = p.status;
  const images = p.images || [];
  const history = [];
  if (p.rejectionReason) {
    const label = s === 'hidden' ? '🙈 Lý do ẩn gần nhất' : (s === 'rejected' ? '⛔ Lý do từ chối gần nhất' : '📝 Ghi chú kiểm duyệt cũ');
    history.push(`<div class="cm-reject-box ${s === 'hidden' ? 'is-hidden' : ''}"><strong>${label}</strong><p>${esc(p.rejectionReason)}</p></div>`);
  }
  if (s === 'approved' && p.approvedAt) history.push(`<div class="cma-history-item">✅ Đã duyệt lúc <b>${esc(cmFullDate(p.approvedAt))}</b></div>`);
  if (s === 'pending' && p.updatedAt && p.updatedAt !== p.createdAt) {
    history.push('<div class="cma-history-item">↻ Tác giả đã chỉnh sửa bài sau khi tạo (nếu từng bị từ chối, lý do cũ đã được xóa khi gửi duyệt lại).</div>');
  }
  body.innerHTML = `
    <article class="cma-detail" data-cma-detail-id="${p.id}">
      <div class="cma-detail-tags">
        ${cmStatusBadgeHtml(s)}
        ${p.categoryName ? `<span class="cm-cat-badge ${cmCatTone(p.categoryName)}">${cmCatIcon(p.categoryName)} ${esc(p.categoryName)}</span>` : '<span class="cm-cat-badge cma-nocat">Chưa chọn danh mục</span>'}
        <span class="cma-detail-id mono">Bài #${p.id}</span>
        ${d.loading ? '<span class="cma-detail-sync"><span class="cm-spinner" aria-hidden="true"></span> Đang cập nhật…</span>' : ''}
      </div>
      <h3 class="cm-detail-title" id="cmaDetailTitle">${esc(p.title || '(Chưa có tiêu đề)')}</h3>
      <section class="cma-detail-author" aria-label="Người đăng">
        ${cmAvatarHtml(author)}
        <dl>
          <div><dt>Người đăng</dt><dd><b>${esc(author.name || 'Thành viên LOOP')}</b></dd></div>
          <div><dt>Email</dt><dd>${author.email ? `<a href="mailto:${esc(author.email)}">${esc(author.email)}</a>` : '<span class="muted">—</span>'}</dd></div>
          <div><dt>ID người dùng</dt><dd class="mono">#${esc(author.id ?? '—')}</dd></div>
          <div><dt>Gửi lúc</dt><dd>${esc(cmFullDate(p.createdAt))} <span class="muted">(${esc(cmTimeAgo(p.createdAt))})</span></dd></div>
          ${p.updatedAt && p.updatedAt !== p.createdAt ? `<div><dt>Cập nhật lần cuối</dt><dd>${esc(cmFullDate(p.updatedAt))}</dd></div>` : ''}
        </dl>
      </section>
      ${d.error ? `<p class="cm-editor-error">⚠️ ${esc(d.error)} Đang hiển thị dữ liệu từ danh sách.</p>` : ''}
      <div class="cm-detail-content cma-detail-content">${p.content ? esc(p.content) : '<span class="muted">(Chưa có nội dung)</span>'}</div>
      ${images.length ? `
        <section class="cma-detail-gallery" aria-label="Ảnh đính kèm">
          <h4>🖼️ Ảnh đính kèm <span class="muted">(${images.length})</span></h4>
          <div class="cma-detail-images n${Math.min(images.length, 3)}">
            ${images.map((img, i) => `<button type="button" class="cma-detail-img" data-cma-zoom="${i}" aria-label="Phóng to ảnh ${i + 1}">
              <img src="${esc(img.imageUrl)}" alt="Ảnh ${i + 1} của bài #${p.id}" loading="lazy" /><span class="cma-zoom-ico" aria-hidden="true">🔍</span></button>`).join('')}
          </div>
        </section>` : '<p class="muted small-note">Bài viết không có ảnh đính kèm.</p>'}
      <section class="cma-detail-history" aria-label="Lịch sử kiểm duyệt">
        <h4>🗂️ Lịch sử kiểm duyệt</h4>
        ${history.length ? history.join('') : '<p class="muted small-note">Chưa có lý do từ chối hay ghi chú kiểm duyệt nào.</p>'}
      </section>
      <div class="cma-meta-row">
        <span>❤️ <b class="mono">${Number(p.likeCount) || 0}</b> lượt thích</span>
        <span>💬 <b class="mono">${Number(p.commentCount) || 0}</b> bình luận</span>
      </div>
    </article>`;
  foot.innerHTML = cmaDetailActionsHtml(p);
}

function openCmaLightbox(index) {
  const images = cma.detail?.post?.images || [];
  const box = $('#cmaLightbox');
  if (!box || !images.length) return;
  const i = ((Number(index) || 0) + images.length) % images.length;
  box.dataset.index = String(i);
  box.innerHTML = `
    <button type="button" class="cma-lb-close" data-cma-lb="close" aria-label="Đóng ảnh">✕</button>
    ${images.length > 1 ? '<button type="button" class="cma-lb-nav prev" data-cma-lb="prev" aria-label="Ảnh trước">‹</button>' : ''}
    <img src="${esc(images[i].imageUrl)}" alt="Ảnh ${i + 1}/${images.length}" />
    ${images.length > 1 ? '<button type="button" class="cma-lb-nav next" data-cma-lb="next" aria-label="Ảnh sau">›</button>' : ''}
    <span class="cma-lb-count mono">${i + 1}/${images.length}</span>
    <a class="cma-lb-open" href="${esc(images[i].imageUrl)}" target="_blank" rel="noopener noreferrer">Mở ảnh gốc ↗</a>`;
  box.classList.remove('hidden');
  box.querySelector('.cma-lb-close')?.focus();
}

function closeCmaLightbox() {
  const box = $('#cmaLightbox');
  if (!box || box.classList.contains('hidden')) return;
  box.classList.add('hidden');
  box.innerHTML = '';
}

/* ---- Duyệt hàng loạt (chỉ khi lọc "Chờ duyệt") ---- */
function cmaBulkEnabled() {
  return cma.tab === 'posts' && cma.posts.status === 'pending';
}

function cmaPagePendingIds() {
  return [...cma.items.values()].filter((p) => p.status === 'pending').map((p) => p.id);
}

function cmaPruneSelection() {
  if (!cmaBulkEnabled()) {
    cma.selected.clear();
    return;
  }
  const pendingIds = new Set(cmaPagePendingIds());
  [...cma.selected].forEach((id) => { if (!pendingIds.has(id)) cma.selected.delete(id); });
}

function renderCmaBulkBar() {
  const bar = $('#cmaBulkBar');
  if (!bar) return;
  const n = cma.selected.size;
  if (!cmaBulkEnabled() || (n === 0 && !cma.bulkBusy)) {
    bar.classList.add('hidden');
    bar.innerHTML = '';
    return;
  }
  const pageIds = cmaPagePendingIds();
  const allSelected = pageIds.length > 0 && pageIds.every((id) => cma.selected.has(id));
  const dis = cma.bulkBusy ? 'disabled' : '';
  bar.innerHTML = `
    <span class="cma-bulk-count">☑️ <b class="mono">${n}</b> bài đã chọn${cma.bulkProgress ? ` · <span class="cma-bulk-progress">${esc(cma.bulkProgress)}</span>` : ''}</span>
    <div class="cma-bulk-actions">
      ${allSelected ? '' : `<button type="button" class="btn btn-outline btn-sm" data-cma-bulk="select-page" ${dis}>Chọn tất cả trang này (${pageIds.length})</button>`}
      <button type="button" class="btn btn-outline btn-sm" data-cma-bulk="clear" ${dis}>Bỏ chọn</button>
      <button type="button" class="btn btn-primary btn-sm" data-cma-bulk="approve" ${cma.bulkBusy || !n ? 'disabled' : ''}>${cma.bulkBusy ? '<span class="cm-spinner" aria-hidden="true"></span> Đang duyệt…' : `✅ Duyệt hàng loạt (${n})`}</button>
    </div>`;
  bar.classList.remove('hidden');
}

function cmaSyncSelectionUI() {
  $$('#cmaList [data-cma-check]').forEach((input) => {
    input.checked = cma.selected.has(Number(input.dataset.cmaCheck));
    input.disabled = cma.bulkBusy;
    input.closest('.cma-card')?.classList.toggle('is-selected', input.checked);
  });
  renderCmaBulkBar();
}

async function cmaBulkApprove() {
  if (cma.bulkBusy || !cmaBulkEnabled()) return;
  const ids = [...cma.selected];
  if (!ids.length) return;
  const ok = await confirmDialog({
    title: `Duyệt ${ids.length} bài viết?`,
    message: `${ids.length} bài đã chọn sẽ hiển thị công khai trên Bảng tin và tác giả nhận thông báo. Hãy chắc chắn bạn đã xem nội dung từng bài.`,
    confirmText: `Duyệt ${ids.length} bài`,
    cancelText: 'Xem lại'
  });
  if (!ok) return;
  cma.bulkBusy = true;
  let success = 0;
  const failed = [];
  // Gọi tuần tự API duyệt sẵn có cho từng bài (tránh dồn request, giữ thứ tự thông báo)
  for (let i = 0; i < ids.length; i += 1) {
    cma.bulkProgress = `Đang duyệt ${i + 1}/${ids.length}…`;
    cmaSyncSelectionUI();
    try {
      await api(`${cmaApiBase()}/posts/${ids[i]}/approve`, { method: 'PATCH' });
      success += 1;
      cma.selected.delete(ids[i]);
      $(`#cmaList [data-cma-id="${ids[i]}"]`)?.classList.add('is-leaving');
    } catch (err) {
      failed.push({ id: ids[i], message: err.message });
    }
  }
  cma.bulkBusy = false;
  cma.bulkProgress = '';
  const summary = `Duyệt hàng loạt: ✅ ${success} bài thành công${failed.length ? ` · ⚠️ ${failed.length} thất bại (#${failed.map((f) => f.id).join(', #')})` : ''}.`;
  toast(summary, success === 0);
  if (failed.length) console.warn('[Duyệt hàng loạt] Bài lỗi:', failed);
  // Trang hiện tại có thể trống sau khi duyệt → lùi 1 trang
  if (success >= cma.items.size && cma.posts.page > 1) cma.posts.page -= 1;
  await Promise.all([refreshCmAdminStats(), loadCmAdminList()]);
}

function handleCmAdminAction(btn) {
  const action = btn.dataset.cmaAction;
  const card = btn.closest('[data-cma-id]');
  const id = card ? Number(card.dataset.cmaId) : null;
  const item = id ? cma.items.get(`${cma.tab}:${id}`) : null;
  switch (action) {
    case 'reload':
      loadCmAdminList();
      break;
    case 'expand': {
      const key = btn.dataset.key;
      if (cma.expanded.has(key)) cma.expanded.delete(key);
      else cma.expanded.add(key);
      renderCmAdminList();
      break;
    }
    case 'clear-post':
      setCmAdminTab('comments', { postId: null, postTitle: '' });
      break;
    // ---- Bài viết ----
    case 'detail':
      if (item) openCmAdminDetail(item);
      break;
    case 'approve':
    case 'reject':
    case 'hide':
    case 'delete-post':
      if (item) cmaPostAction(action, item);
      break;
    case 'post-comments':
      if (item) setCmAdminTab('comments', { postId: item.id, postTitle: item.title, status: 'all', reported: false, q: '' });
      break;
    // ---- Bình luận ----
    case 'c-hide':
    case 'c-delete':
    case 'c-visible': {
      if (!item) break;
      const status = { 'c-hide': 'hidden', 'c-delete': 'deleted', 'c-visible': 'visible' }[action];
      const cfg = {
        hidden: ['🙈 Ẩn bình luận', 'Ẩn bình luận', true],
        deleted: ['🗑️ Xóa bình luận', 'Xóa bình luận', true],
        visible: ['♻️ Khôi phục bình luận', 'Khôi phục', false]
      }[status];
      openCmAdminAction({
        title: cfg[0],
        context: cmaCommentContext(item),
        noteLabel: status === 'visible' ? 'Ghi chú' : 'Lý do',
        noteMin: 0,
        placeholder: status === 'visible' ? 'VD: Đã xem xét lại, bình luận không vi phạm.' : 'VD: Ngôn từ xúc phạm thành viên khác.',
        submitLabel: cfg[1],
        danger: cfg[2],
        run: async (note) => (await api(`${cmaApiBase()}/comments/${item.id}/status`, { method: 'PATCH', body: { status, reason: note || undefined } })).message
      });
      break;
    }
    case 'c-post':
      if (item) setCmAdminTab('comments', { postId: item.postId, postTitle: item.postTitle, status: 'all', reported: false, q: '' });
      break;
    case 'c-reports':
      setCmAdminTab('reports', { status: 'pending', type: 'comment', reason: '' });
      break;
    // ---- Báo cáo ----
    case 'r-resolve': {
      if (!item) break;
      const isComment = item.targetType === 'comment';
      const targetActive = isComment ? item.comment?.status === 'visible' : item.post?.status === 'approved';
      const options = [
        { value: 'hide', label: isComment ? '🙈 Ẩn bình luận' : '🙈 Ẩn bài viết', desc: 'Gỡ khỏi Cộng đồng, có thể khôi phục sau.' },
        ...(isComment ? [{ value: 'delete', label: '🗑️ Xóa bình luận', desc: 'Xóa mềm, người đăng nhận thông báo.' }] : []),
        { value: 'none', label: '📝 Chỉ ghi nhận', desc: 'Không gỡ nội dung (VD: đã nhắc nhở người đăng).' }
      ];
      openCmAdminAction({
        title: '✅ Xử lý báo cáo vi phạm',
        context: `<div class="cma-context-card"><b>🚩 ${esc(item.reasonLabel)}</b><span>${isComment ? `Bình luận: “${esc(String(item.comment?.content || '').slice(0, 140))}”` : `Bài viết: “${esc(item.post?.title || '')}”`}</span>
          ${!targetActive ? '<span class="cma-warn">Nội dung này hiện đã bị ẩn/xóa hoặc không còn công khai.</span>' : ''}</div>`,
        options,
        defaultOption: targetActive ? 'hide' : 'none',
        noteLabel: 'Ghi chú kết quả xử lý',
        noteMin: 5,
        placeholder: 'Kết quả này được gửi tới người báo cáo…',
        hint: '5–1000 ký tự. Các báo cáo đang chờ khác về cùng nội dung sẽ được xử lý cùng lúc khi bạn gỡ nội dung.',
        quickNotes: CMA_RESOLVE_NOTES.slice(0, 2),
        submitLabel: 'Hoàn tất xử lý',
        run: async (note, option) => {
          const r = await api(`${cmaApiBase()}/reports/${item.id}`, { method: 'PATCH', body: { status: 'resolved', action: option, admin_note: note } });
          const extra = r.alsoResolved > 0 ? ` (kèm ${r.alsoResolved} báo cáo trùng)` : '';
          return `${r.message || 'Đã xử lý báo cáo.'}${extra}`;
        }
      });
      break;
    }
    case 'r-dismiss':
      if (!item) break;
      openCmAdminAction({
        title: '↩ Bác bỏ báo cáo',
        context: `<div class="cma-context-card"><b>🚩 ${esc(item.reasonLabel)}</b><span>Người báo cáo: ${esc(item.reporter?.name || '')}</span></div>`,
        noteLabel: 'Lý do bác bỏ',
        noteMin: 5,
        placeholder: 'VD: Nội dung không vi phạm quy định Cộng đồng LOOP.',
        hint: '5–1000 ký tự, gửi kèm thông báo cho người báo cáo. Nội dung bị báo cáo được giữ nguyên.',
        quickNotes: [CMA_RESOLVE_NOTES[2]],
        submitLabel: 'Bác bỏ báo cáo',
        run: async (note) => (await api(`${cmaApiBase()}/reports/${item.id}`, { method: 'PATCH', body: { status: 'dismissed', action: 'none', admin_note: note } })).message
      });
      break;
    case 'r-comments':
      if (item?.post) setCmAdminTab('comments', { postId: item.post.id, postTitle: item.post.title, status: 'all', reported: false, q: '' });
      break;
    default:
      break;
  }
}

function bindCmAdminEvents() {
  if (cma.bound) return;
  const panel = $('#admin-panel-community');
  if (!panel) return;
  cma.bound = true;
  panel.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-cma-tab]');
    if (tabBtn) return setCmAdminTab(tabBtn.dataset.cmaTab);
    const go = e.target.closest('[data-cma-go]');
    if (go) {
      const [tab, value] = go.dataset.cmaGo.split(':');
      if (tab === 'comments') return setCmAdminTab('comments', { reported: value === 'reported', status: 'all', postId: null, postTitle: '' });
      return setCmAdminTab(tab, { status: value });
    }
    const filter = e.target.closest('[data-cma-filter]');
    if (filter) {
      const f = cma[cma.tab];
      if (filter.dataset.cmaFilter === 'reported') f.reported = !f.reported;
      else f.status = filter.dataset.value;
      f.page = 1;
      renderCmAdminFilters();
      return loadCmAdminList();
    }
    const page = e.target.closest('[data-cma-page]');
    if (page && !page.disabled) {
      cma[cma.tab].page = Math.max(1, Number(page.dataset.cmaPage) || 1);
      loadCmAdminList();
      $('#admin-panel-community .cma-tabs')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      return undefined;
    }
    const bulk = e.target.closest('[data-cma-bulk]');
    if (bulk) {
      if (bulk.disabled || cma.bulkBusy) return undefined;
      if (bulk.dataset.cmaBulk === 'select-page') cmaPagePendingIds().forEach((id) => cma.selected.add(id));
      else if (bulk.dataset.cmaBulk === 'clear') cma.selected.clear();
      else if (bulk.dataset.cmaBulk === 'approve') return cmaBulkApprove();
      return cmaSyncSelectionUI();
    }
    const btn = e.target.closest('[data-cma-action]');
    if (btn && !btn.disabled) handleCmAdminAction(btn);
    return undefined;
  });
  panel.addEventListener('change', (e) => {
    const check = e.target.closest('[data-cma-check]');
    if (check) {
      const id = Number(check.dataset.cmaCheck);
      if (cma.bulkBusy) {
        check.checked = cma.selected.has(id);
        return;
      }
      if (check.checked) cma.selected.add(id);
      else cma.selected.delete(id);
      cmaSyncSelectionUI();
      return;
    }
    const sel = e.target.closest('[data-cma-select]');
    if (!sel) return;
    const f = cma[cma.tab];
    f[sel.dataset.cmaSelect] = sel.value;
    f.page = 1;
    loadCmAdminList();
  });
  panel.addEventListener('input', (e) => {
    if (!e.target.matches('[data-cma-search]')) return;
    clearTimeout(cma.searchTimer);
    const tab = cma.tab;
    const value = e.target.value.trim();
    cma.searchTimer = setTimeout(() => {
      if (cma.tab !== tab || cma[tab].q === value) return;
      cma[tab].q = value;
      cma[tab].page = 1;
      loadCmAdminList();
    }, 400);
  });
  $('#cmaRefreshBtn')?.addEventListener('click', () => loadCmAdmin());
  // Modal chi tiết bài viết: nút thao tác ở chân modal, phóng to ảnh (nút đóng/bấm nền dùng [data-cm-close] chung)
  $('#cmAdminDetailModal')?.addEventListener('click', (e) => {
    const lb = e.target.closest('[data-cma-lb]');
    if (lb || e.target.id === 'cmaLightbox') {
      const box = $('#cmaLightbox');
      const i = Number(box.dataset.index) || 0;
      const kind = lb?.dataset.cmaLb || 'close';
      if (kind === 'prev') openCmaLightbox(i - 1);
      else if (kind === 'next') openCmaLightbox(i + 1);
      else closeCmaLightbox();
      return;
    }
    const zoom = e.target.closest('[data-cma-zoom]');
    if (zoom) return openCmaLightbox(Number(zoom.dataset.cmaZoom));
    const act = e.target.closest('[data-cma-detail-action]');
    if (act && !act.disabled && cma.detail?.post) cmaPostAction(act.dataset.cmaDetailAction, cma.detail.post, { fromDetail: true });
    return undefined;
  });
  $('#cmaLightbox')?.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    openCmaLightbox((Number($('#cmaLightbox').dataset.index) || 0) + (e.key === 'ArrowLeft' ? -1 : 1));
  });
  $('#cmaActionForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    submitCmAdminAction();
  });
  $('#cmaQuickNotes')?.addEventListener('click', (e) => {
    const q = e.target.closest('[data-cma-quick]');
    if (!q) return;
    const note = $('#cmaNote');
    note.value = q.dataset.cmaQuick;
    note.focus();
    $('#cmaActionError').classList.add('hidden');
  });
  $('#cmaNote')?.addEventListener('input', () => $('#cmaActionError').classList.add('hidden'));
  $('#cmaActionOptions')?.addEventListener('change', () => $('#cmaActionError').classList.add('hidden'));
}

/* ==================== BOOT & ROUTING ==================== */
function getRouteProductId() {
  const pathMatch = /^\/product\/(\d+)\/?$/.exec(window.location.pathname);
  if (pathMatch) return Number(pathMatch[1]);
  const qId = new URLSearchParams(window.location.search).get('product');
  return qId && /^\d+$/.test(qId) ? Number(qId) : null;
}

function getRouteTarget() {
  const pid = getRouteProductId();
  if (pid) return { type: 'product-detail', productId: pid };
  const p = window.location.pathname.replace(/\/+$/, '') || '/';
  if (p === '/cua-hang' || p === '/shop' || p === '/explore') return { type: 'nav', nav: 'shop' };
  if (p === '/cong-dong' || p === '/community') {
    const postParam = new URLSearchParams(window.location.search).get('post');
    return { type: 'nav', nav: 'community', postId: postParam && /^\d+$/.test(postParam) ? Number(postParam) : null };
  }
  if (p === '/cach-hoat-dong') return { type: 'nav', nav: 'how-it-works' };
  if (p === '/ve-chung-toi') return { type: 'nav', nav: 'about' };
  if (p === '/doi-tac' || p === '/store') return { type: 'view', view: 'store' };
  if (p === '/san-gom-lo' || p === '/tier2-market') return { type: 'view', view: 'tier2-market' };
  if (p === '/admin') return { type: 'view', view: 'admin', adminTab: 'overview' };
  if (p === '/admin/cong-dong' || p === '/admin/community') return { type: 'view', view: 'admin', adminTab: 'community' };
  if (p === '/admin/chan-nuoi' || p === '/admin/livestock') return { type: 'view', view: 'admin', adminTab: 'livestock' };
  if (p === '/profile') return { type: 'view', view: 'profile' };
  if (p === '/tin-nhan' || p === '/chat') return { type: 'view', view: 'chat' };
  return { type: 'nav', nav: 'home' };
}

window.addEventListener('popstate', () => {
  const target = getRouteTarget();
  if (target.type === 'product-detail') {
    openProductDetail(target.productId, { skipHistory: true });
  } else if (state.activeView === 'product-detail' && ((target.nav === 'shop' && state.detailReturnView === 'rescuer') || (target.nav === 'home' && state.detailReturnView === 'home'))) {
    restoreFromProductDetail();
  } else if (target.type === 'nav' && target.nav === 'community' && state.activeView === 'community') {
    // Đóng/mở modal bài viết theo ?post= mà không tải lại bảng tin
    if (target.postId) openCommunityPost(target.postId, { skipHistory: true });
    else closeAllCommunityModals({ skipHistory: true });
  } else if (target.type === 'nav') {
    navigateMainNav(target.nav, { skipHistory: true, noScroll: target.nav === 'home' }).then(() => {
      if (target.postId) openCommunityPost(target.postId, { skipHistory: true });
    });
  } else if (target.type === 'view' && target.view === 'admin' && state.activeView === 'admin') {
    switchAdminTab(target.adminTab || 'overview', { keepUrl: true });
  } else if (target.type === 'view') {
    if (target.adminTab) state.adminTab = target.adminTab;
    switchView(target.view, { keepUrl: true });
  }
});

/* ==================== DIRECT CHAT (NGƯỜI CHO <-> NGƯỜI NHẬN) ==================== */
// 3 chip hỏi nhanh khi khách nhắn quán (bấm là gửi luôn).
const CHAT_QUICK_REPLIES_RECEIVER = [
  { label: 'Túi này còn nhận trước 21h được không ạ?', text: 'Túi này còn nhận trước 21h được không ạ?', send: true },
  { label: 'Quán có hỗ trợ túi giấy mang về không?', text: 'Quán có hỗ trợ túi giấy mang về không?', send: true },
  { label: 'Mình ghé lấy sau 15 phút nữa nhé!', text: 'Mình ghé lấy sau 15 phút nữa nhé!', send: true }
];

const CHAT_QUICK_REPLIES_GIVER = [
  { label: 'Xin chào, sản phẩm vẫn còn nhé!', text: 'Xin chào, sản phẩm vẫn còn nhé!' },
  { label: 'Bạn có thể đến nhận vào lúc...', text: 'Bạn có thể đến nhận vào lúc ' },
  { label: 'Đây là địa chỉ nhận thực phẩm của mình.', text: 'Đây là địa chỉ nhận thực phẩm của mình.', appendAddress: true },
  { label: 'Sản phẩm đã có người đăng ký nhận.', text: 'Sản phẩm đã có người đăng ký nhận.' },
  { label: 'Cảm ơn bạn đã quan tâm!', text: 'Cảm ơn bạn đã quan tâm!' }
];

function parseUtcIso(ts) {
  if (!ts) return null;
  const iso = String(ts).includes('T') ? String(ts) : `${String(ts).replace(' ', 'T')}Z`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmtChatClock(ts) {
  const d = parseUtcIso(ts) || new Date();
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function fmtChatRelative(ts) {
  const d = parseUtcIso(ts);
  if (!d) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin}p`;
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
}

function updateChatUnreadBadge(total) {
  state.chatUnreadTotal = Number(total || 0);
  const badge = $('#chatBadge');
  if (badge) {
    badge.textContent = state.chatUnreadTotal > 99 ? '99+' : String(state.chatUnreadTotal);
    badge.classList.toggle('hidden', state.chatUnreadTotal <= 0);
  }
  const topChip = $('#chatDockTopUnread');
  if (topChip) {
    topChip.textContent = `${state.chatUnreadTotal > 99 ? '99+' : state.chatUnreadTotal} mới`;
    topChip.classList.toggle('hidden', state.chatUnreadTotal <= 0);
  }
  const storeUnread = $('#storeChatUnread');
  if (storeUnread) {
    storeUnread.textContent = String(state.chatUnreadTotal);
  }
  updateAdminDot();
}

function syncChatDockAuthState() {
  const authed = Boolean(state.token && state.user);
  if (authed) ensureChatOwner();
  $('#chatDockGuest')?.classList.toggle('hidden', authed);
  $('#chatShell')?.classList.toggle('hidden', !authed);
  if (authed && state.chatDockOpen && state.chatTab === 'chat') {
    loadChatWorkspace();
  }
  updateAdminDot();
}

async function openChatDock(opts = {}) {
  $('#cartDrawer')?.classList.add('hidden');
  $('#notifDrawer')?.classList.add('hidden');
  $('#userDropdown')?.classList.add('hidden');
  state.chatDockOpen = true;
  dismissChatHint(true);
  $('#chatDockPanel')?.classList.remove('hidden');
  const fab = $('#chatDockFab');
  if (fab) fab.setAttribute('aria-expanded', 'true');
  if ($('#chatDockFabLabel')) $('#chatDockFabLabel').textContent = 'Thu gọn';

  const authed = Boolean(state.token && state.user);
  $('#chatDockGuest')?.classList.toggle('hidden', authed);
  $('#chatShell')?.classList.toggle('hidden', !authed);
  const tab = opts.tab || (opts.selectConvId ? 'chat' : state.chatTab);
  setChatTab(tab, { skipLoad: true });
  if (authed && tab === 'chat') {
    await loadChatWorkspace(opts);
  }
}

function closeChatDock() {
  state.chatDockOpen = false;
  $('#chatDockPanel')?.classList.add('hidden');
  const fab = $('#chatDockFab');
  if (fab) fab.setAttribute('aria-expanded', 'false');
  if ($('#chatDockFabLabel')) $('#chatDockFabLabel').textContent = 'Tin nhắn';
}

function toggleChatDock() {
  if (state.chatDockOpen) closeChatDock();
  else openChatDock();
}

async function refreshChatUnreadCount() {
  if (!state.token || !state.user) return;
  try {
    const data = await api('/api/chat/unread-count');
    updateChatUnreadBadge(data.unreadTotal || 0);
  } catch {}
}

function closeChatRealtime() {
  if (state.chatSse) {
    try { state.chatSse.close(); } catch {}
    state.chatSse = null;
  }
  if (state.chatPollTimer) {
    clearInterval(state.chatPollTimer);
    state.chatPollTimer = null;
  }
  if (state.chatPresenceTimer) {
    clearInterval(state.chatPresenceTimer);
    state.chatPresenceTimer = null;
  }
}

// Đổi tài khoản (đăng nhập lại / đổi vai Demo): đóng SSE của người cũ và xóa bộ nhớ đệm hội thoại.
function ensureChatOwner() {
  const uid = state.user?.id ?? null;
  if (!uid || state.chatRealtimeUid === uid) return;
  if (state.chatRealtimeUid !== null) {
    closeChatRealtime();
    state.chatConversations = [];
    state.activeChatId = null;
    state.chatMessagesByConv = new Map();
    state.chatOptimisticMsgsByConv = new Map();
  }
  state.chatRealtimeUid = uid;
}

function startChatRealtime() {
  if (!state.token || !state.user) return;
  ensureChatOwner();
  refreshChatUnreadCount();

  if (!state.chatPresenceTimer) {
    state.chatPresenceTimer = setInterval(async () => {
      if (!state.token || !state.user || document.hidden) return;
      try {
        const res = await api('/api/chat/heartbeat', { method: 'POST' });
        updateChatUnreadBadge(res.unreadTotal || 0);
        if (state.chatDockOpen) {
          setChatNetworkError(false);
        }
      } catch {
        if (state.chatDockOpen) setChatNetworkError(true);
      }
    }, 30000);
  }

  if (!state.chatPollTimer) {
    state.chatPollTimer = setInterval(async () => {
      if (!state.token || !state.user || !state.chatDockOpen) return;
      await syncActiveChatQuietly();
    }, 5000);
  }

  if (state.chatSse || typeof window.EventSource !== 'function') return;
  try {
    const es = new EventSource(`/api/chat/stream?token=${encodeURIComponent(state.token)}`);
    state.chatSse = es;

    es.addEventListener('connected', (e) => {
      setChatNetworkError(false);
      try {
        const data = JSON.parse(e.data || '{}');
        updateChatUnreadBadge(data.unreadTotal || 0);
      } catch {}
    });

    es.addEventListener('new_message', async (e) => {
      try {
        const payload = JSON.parse(e.data || '{}');
        const convId = Number(payload.conversationId);
        const msg = payload.message;
        const isMine = Number(msg?.senderUserId) === Number(state.user?.id);
        const myUnread = isMine ? payload.senderUnread : payload.recipientUnread;
        if (typeof myUnread === 'number') updateChatUnreadBadge(myUnread);

        if (convId && msg) {
          const existing = state.chatMessagesByConv.get(convId) || [];
          if (!existing.some((m) => Number(m.id) === Number(msg.id))) {
            state.chatMessagesByConv.set(convId, [...existing, msg]);
          }
          if (state.chatDockOpen && Number(state.activeChatId) === convId) {
            renderChatMessages(convId, { scrollToBottom: true });
            if (!isMine) {
              api(`/api/chat/conversations/${convId}/read`, { method: 'POST' })
                .then((r) => updateChatUnreadBadge(r.unreadTotal || 0))
                .catch(() => {});
            }
          } else if (!isMine && !state.chatDockOpen) {
            toast(`💬 Tin nhắn mới: ${(msg.content || 'Đã gửi hình ảnh/thông tin').slice(0, 60)}`);
          }
          await loadChatConversations(true);
        }
      } catch {}
    });

    es.addEventListener('messages_read', (e) => {
      try {
        const payload = JSON.parse(e.data || '{}');
        const convId = Number(payload.conversationId);
        const ids = new Set((payload.messageIds || []).map(Number));
        const list = state.chatMessagesByConv.get(convId);
        if (list && ids.size > 0) {
          list.forEach((m) => {
            if (ids.has(Number(m.id))) {
              m.isRead = true;
              m.status = 'read';
              m.readAt = payload.readAt || new Date().toISOString();
            }
          });
          if (state.chatDockOpen && Number(state.activeChatId) === convId) {
            renderChatMessages(convId, { scrollToBottom: false });
          }
        }
      } catch {}
    });

    es.onerror = () => {
      if (state.chatDockOpen && navigator.onLine === false) {
        setChatNetworkError(true);
      }
    };
  } catch {
    state.chatSse = null;
  }
}

function setChatNetworkError(isErr) {
  state.chatNetworkError = Boolean(isErr);
  const banner = $('#chatNetBanner');
  if (banner) banner.classList.toggle('hidden', !state.chatNetworkError);
}

async function syncActiveChatQuietly() {
  if (!state.token || !state.user) return;
  try {
    await loadChatConversations(true);
    if (state.activeChatId) {
      const msgs = state.chatMessagesByConv.get(Number(state.activeChatId)) || [];
      const lastId = msgs.length > 0 ? Number(msgs[msgs.length - 1].id || 0) : 0;
      const data = await api(`/api/chat/conversations/${state.activeChatId}/messages?afterId=${lastId}&markRead=1`);
      updateChatUnreadBadge(data.unreadTotal || 0);
      if (data.conversation) {
        updateSingleConversationInState(data.conversation);
        renderChatThreadHeaderAndProduct(data.conversation);
      }
      if (Array.isArray(data.messages) && data.messages.length > 0) {
        const existing = state.chatMessagesByConv.get(Number(state.activeChatId)) || [];
        const seen = new Set(existing.map((m) => Number(m.id)));
        const merged = [...existing];
        data.messages.forEach((m) => {
          if (!seen.has(Number(m.id))) merged.push(m);
        });
        state.chatMessagesByConv.set(Number(state.activeChatId), merged);
        renderChatMessages(Number(state.activeChatId), { scrollToBottom: true });
      }
    }
    setChatNetworkError(false);
  } catch {
    setChatNetworkError(true);
  }
}

function updateSingleConversationInState(conv) {
  if (!conv) return;
  const idx = state.chatConversations.findIndex((c) => Number(c.id) === Number(conv.id));
  if (idx >= 0) state.chatConversations[idx] = conv;
  else state.chatConversations.unshift(conv);
}

async function startProductChatByBoxId(boxId) {
  await contactSeller({ boxId: Number(boxId) });
}

async function startProductChat(box) {
  if (!box || !box.id) return;
  await contactSeller({ boxId: box.id, storeId: box.storeId, box });
}

/* ---------- LIÊN HỆ VỚI NGƯỜI BÁN: điều hướng 2 nhánh ---------- */
// Gom thông tin liên hệ từ túi (ưu tiên) hoặc cửa hàng: { storeId, storeName, phone, hasChatChannel, boxId, boxTitle }.
async function resolveSellerContact({ boxId = null, storeId = null, box = null, store = null } = {}) {
  let b = box && box.storeHasChatChannel !== undefined ? box : null;
  if (!b && boxId) {
    try { b = (await api(`/api/boxes/${Number(boxId)}`)).box; } catch (err) { if (!storeId) throw err; }
  }
  if (b) {
    return {
      storeId: Number(b.storeId),
      storeName: b.storeName || 'Cửa hàng',
      phone: b.storePhone || '',
      hasChatChannel: b.storeHasChatChannel === true,
      boxId: Number(b.id),
      boxTitle: b.title || ''
    };
  }
  let s = store && store.hasChatChannel !== undefined ? store : null;
  if (!s && storeId) s = (await api(`/api/stores/${Number(storeId)}`)).store;
  if (!s) throw new Error('Không tìm thấy thông tin cửa hàng.');
  return { storeId: Number(s.id), storeName: s.name, phone: s.phone || '', hasChatChannel: s.hasChatChannel === true, boxId: null, boxTitle: '' };
}

const telHref = (phone) => `tel:${String(phone || '').replace(/[^\d+]/g, '')}`;

function showSellerPhoneCard(info) {
  const modal = $('#sellerPhoneModal');
  if (!modal) return;
  const phone = info.phone || '';
  $('#sellerPhoneStore').textContent = info.storeName || 'Cửa hàng';
  const num = $('#sellerPhoneNumber');
  num.textContent = phone || 'Chưa cập nhật số điện thoại';
  num.classList.toggle('is-missing', !phone);
  if (phone) num.setAttribute('href', telHref(phone)); else num.removeAttribute('href');
  const call = $('#sellerPhoneCallBtn');
  call.classList.toggle('hidden', !phone);
  call.setAttribute('href', telHref(phone));
  $('#sellerPhoneCopyBtn').classList.toggle('hidden', !phone);
  $('#sellerPhoneCopyBtn').dataset.phone = phone;
  modal.classList.remove('hidden');
  replayAnimation(modal.querySelector('.seller-phone-card'), 'is-popping');
  requestAnimationFrame(() => (phone ? call : $('#sellerPhoneCloseBtn'))?.focus());
}

function closeSellerPhoneCard() {
  $('#sellerPhoneModal')?.classList.add('hidden');
}

async function copySellerPhone() {
  const phone = $('#sellerPhoneCopyBtn')?.dataset.phone || '';
  if (!phone) return;
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(phone);
      ok = true;
    }
  } catch {}
  if (!ok) {
    const ta = document.createElement('textarea');
    ta.value = phone;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  toast(ok ? `📋 Đã sao chép số ${phone}` : 'Không sao chép được, bạn hãy giữ chọn số để sao chép.', !ok);
}

function bindSellerPhoneCard() {
  const modal = $('#sellerPhoneModal');
  if (!modal || modal.dataset.bound) return;
  modal.dataset.bound = '1';
  $('#sellerPhoneCloseBtn')?.addEventListener('click', closeSellerPhoneCard);
  $('#sellerPhoneCopyBtn')?.addEventListener('click', copySellerPhone);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeSellerPhoneCard(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) closeSellerPhoneCard();
  });
}

// Bấm "Liên hệ với người bán": quán có kênh chat → mở thẳng phòng chat; chưa có → thẻ số điện thoại.
async function contactSeller({ boxId = null, storeId = null, box = null, store = null } = {}) {
  let info;
  try {
    info = await resolveSellerContact({ boxId, storeId, box, store });
  } catch (err) {
    toast(err.message || 'Không tải được thông tin người bán.', true);
    return;
  }
  if (!info.hasChatChannel) {
    showSellerPhoneCard(info);
    return;
  }
  if (!state.token || !state.user) {
    requireLoginForAction(info.boxId, 1, info.boxId ? 'contact_seller' : 'contact_store');
    if (!info.boxId && state.pendingPurchaseAction) state.pendingPurchaseAction.storeId = info.storeId;
    return;
  }
  try {
    const data = await api('/api/chat/conversations/start', {
      method: 'POST',
      body: info.boxId ? { boxId: info.boxId } : { storeId: info.storeId }
    });
    const conv = data.conversation;
    ['#boxModal', '#storeDetailModal', '#contactSellerModal'].forEach((sel) => $(sel)?.classList.add('hidden'));
    closeSellerPhoneCard();
    updateSingleConversationInState(conv);
    state.chatShowQuickReplies = true;
    await openChatDock({ selectConvId: conv.id });
    const input = $('#chatMsgInput');
    if (input && !input.disabled) requestAnimationFrame(() => input.focus({ preventScroll: true }));
  } catch (err) {
    if (err.status === 401) {
      handleUnauthorizedSession(info.boxId ? 'contact_seller' : 'contact_store', info.boxId, 1);
      if (!info.boxId && state.pendingPurchaseAction) state.pendingPurchaseAction.storeId = info.storeId;
      return;
    }
    if (err.status === 409) {
      showSellerPhoneCard(info);
      return;
    }
    if (err.status === 400 && String(err.message || '').includes('chính mình')) {
      toast('Đây là cửa hàng của bạn. Mở "Tin nhắn khách" để trả lời khách nhé!');
      await openStoreInbox();
      return;
    }
    toast(err.message || 'Không thể bắt đầu cuộc trò chuyện.', true);
  }
}

// Hộp thư của chủ quán: mở widget Tin nhắn, ưu tiên khách có tin chưa đọc.
async function openStoreInbox() {
  if (!state.token || !state.user) {
    requireLoginForAction(null, 1, 'open_chat_inbox');
    return;
  }
  state.chatAdminActive = false;
  try {
    const data = await api('/api/chat/conversations');
    state.chatConversations = data.conversations || [];
    updateChatUnreadBadge(data.unreadTotal || 0);
  } catch {}
  const mine = state.chatConversations.filter((c) => c.viewerRoleInChat === 'giver');
  const target = mine.find((c) => Number(c.unreadCount) > 0) || mine[0];
  if (!target) toast('Chưa có khách nào nhắn tin cho quán. Tin mới sẽ hiện ngay tại đây.');
  await openChatDock(target ? { selectConvId: target.id } : { tab: 'chat' });
}

async function loadChatWorkspace(opts = {}) {
  if (!state.token || !state.user) return;
  startChatRealtime();
  await loadChatConversations(true);

  if (state.chatAdminActive && !opts.selectConvId) {
    openAdminChannel();
    return;
  }

  const targetId = opts.selectConvId
    ? Number(opts.selectConvId)
    : (state.activeChatId && state.chatConversations.some((c) => Number(c.id) === Number(state.activeChatId)))
      ? Number(state.activeChatId)
      : (state.chatConversations[0] ? Number(state.chatConversations[0].id) : null);

  if (targetId) {
    await openChatConversation(targetId);
  } else {
    openAdminChannel();
  }
}

async function loadChatConversations(preserveSelection = true) {
  const listEl = $('#chatConvList');
  if (!state.token || !state.user) return;
  try {
    const q = encodeURIComponent(state.chatSearchQuery || '');
    const data = await api(`/api/chat/conversations?q=${q}`);
    state.chatConversations = data.conversations || [];
    updateChatUnreadBadge(data.unreadTotal || 0);
    setChatNetworkError(false);
    renderChatConversations(preserveSelection);
  } catch (err) {
    setChatNetworkError(true);
    if (listEl) {
      listEl.innerHTML = `<div class="chat-empty-state"><p>Không tải được danh sách hội thoại.</p><button type="button" class="btn btn-outline btn-xs" id="chatConvRetryBtn">Thử lại</button></div>`;
      $('#chatConvRetryBtn')?.addEventListener('click', () => loadChatConversations(preserveSelection));
    }
  }
}

function renderChatConversations() {
  const listEl = $('#chatConvList');
  if (!listEl) return;
  const items = state.chatConversations || [];
  if (items.length === 0) {
    const isSearch = Boolean(state.chatSearchQuery.trim());
    listEl.innerHTML = isSearch
      ? `<div class="chat-empty-state"><p>Không tìm thấy cuộc trò chuyện nào khớp "<strong>${esc(state.chatSearchQuery)}</strong>".</p></div>`
      : `<div class="chat-empty-state"><p>Chưa có cuộc trò chuyện nào.</p><p class="small-note muted">Nhấn "Liên hệ người đăng" ở bất kỳ sản phẩm nào để bắt đầu trao đổi.</p><button type="button" class="btn btn-primary btn-xs" id="chatEmptyExploreBtn">🛍️ Khám phá ngay</button></div>`;
    $('#chatEmptyExploreBtn')?.addEventListener('click', () => navigateMainNav('shop'));
    return;
  }

  listEl.innerHTML = items.map((conv) => {
    const active = Number(conv.id) === Number(state.activeChatId);
    const unread = Number(conv.unreadCount || 0);
    const peer = conv.peer || {};
    const product = conv.product || {};
    const preview = conv.lastMessageText
      ? ((Number(conv.lastSenderUserId) === Number(state.user?.id) ? 'Bạn: ' : '') + conv.lastMessageText)
      : 'Chưa có tin nhắn — hãy gửi lời chào!';
    return `
      <button type="button" class="chat-conv-item${active ? ' active' : ''}${unread > 0 ? ' is-unread' : ''}" data-conv-id="${conv.id}" role="option" aria-selected="${active}">
        <div class="chat-peer-avatar-wrap">
          <div class="chat-peer-avatar" data-conv-avatar="${conv.id}"></div>
          <span class="chat-online-dot${peer.isOnline ? ' online' : ''}" title="${esc(peer.presenceLabel || '')}"></span>
        </div>
        <div class="chat-conv-body">
          <div class="chat-conv-top">
            <span class="chat-conv-name">${esc(peer.name || 'Người dùng LOOP')}</span>
            <span class="chat-conv-time">${esc(fmtChatRelative(conv.lastMessageAt))}</span>
          </div>
          <div class="chat-conv-product">${product.title || conv.contextBoxTitle
            ? `📦 ${esc(product.title || conv.contextBoxTitle)}`
            : conv.viewerRoleInChat === 'giver' && conv.store?.name ? `🏪 ${esc(conv.store.name)}` : '🏪 Hỏi chung về cửa hàng'}</div>
          <div class="chat-conv-bottom">
            <span class="chat-conv-preview">${esc(preview)}</span>
            ${unread > 0 ? `<span class="chat-unread-pill">${unread > 99 ? '99+' : unread}</span>` : ''}
          </div>
        </div>
      </button>`;
  }).join('');

  items.forEach((conv) => {
    const av = listEl.querySelector(`[data-conv-avatar="${conv.id}"]`);
    const peer = conv.peer || {};
    renderAvatarEl(av, { name: peer.name, avatar: peer.avatar }, (peer.name || 'L').charAt(0).toUpperCase());
  });

  listEl.querySelectorAll('[data-conv-id]').forEach((btn) => {
    btn.addEventListener('click', () => openChatConversation(Number(btn.dataset.convId)));
  });
}

function renderChatThreadHeaderAndProduct(conv) {
  if (!conv) return;
  const peer = conv.peer || {};
  const product = conv.product || {};
  const store = conv.store || {};

  renderAvatarEl($('#chatPeerAvatar'), { name: peer.name, avatar: peer.avatar }, (peer.name || 'L').charAt(0).toUpperCase());
  const dot = $('#chatPeerOnlineDot');
  if (dot) dot.classList.toggle('online', Boolean(peer.isOnline));

  if ($('#chatPeerName')) $('#chatPeerName').textContent = peer.name || 'Người dùng LOOP';
  const roleLabel = conv.viewerRoleInChat === 'giver' ? 'Khách hàng' : '🏪 Cửa hàng';
  if ($('#chatPeerRoleBadge')) $('#chatPeerRoleBadge').textContent = roleLabel;
  $('#chatPeerVerified')?.classList.toggle('hidden', !peer.isVerified);

  // Thẻ ngữ cảnh: túi thực phẩm khách đang hỏi
  const ctxEl = $('#chatContextChip');
  if (ctxEl) {
    const ctxTitle = conv.contextBoxTitle || product.title || '';
    ctxEl.classList.toggle('hidden', !ctxTitle);
    const metaBits = product.id
      ? [product.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(product.rescuePrice), product.pickupStart ? `Nhận ${product.pickupStart}–${product.pickupEnd}` : '', product.statusLabel || '']
        .filter(Boolean)
      : [];
    ctxEl.innerHTML = ctxTitle
      ? `<div class="chat-context-text"><span aria-hidden="true">🛍️</span> ${conv.viewerRoleInChat === 'giver' ? 'Khách đang hỏi về' : 'Đang hỏi về'}: <b>${esc(ctxTitle)}</b>
          ${metaBits.length ? `<span class="chat-context-meta">${metaBits.map(esc).join(' · ')}</span>` : ''}</div>
        ${product.id && product.status !== 'removed' ? '<button type="button" class="chat-context-open" id="chatContextOpenBtn">Xem túi →</button>' : ''}`
      : '';
    $('#chatContextOpenBtn')?.addEventListener('click', () => openProductDetail(product.id));
  }
  const presEl = $('#chatPeerPresence');
  if (presEl) {
    presEl.textContent = peer.presenceLabel || 'Ngoại tuyến';
    presEl.classList.toggle('is-online', Boolean(peer.isOnline));
  }

  const callBtn = $('#chatCallPeerBtn');
  // Chủ quán nhìn khách: không hiện số của chính quán
  const phone = conv.viewerRoleInChat === 'giver' ? (peer.phone || '') : (peer.phone || store.phone || '');
  if (callBtn) {
    if (phone && !peer.isUnavailable) {
      callBtn.classList.remove('hidden');
      callBtn.onclick = () => { window.location.href = telHref(phone); };
      callBtn.innerHTML = `📞 <span class="chat-call-num">${esc(phone)}</span>`;
      callBtn.setAttribute('aria-label', `Gọi ${phone}`);
    } else {
      callBtn.classList.add('hidden');
    }
  }

  const alertEl = $('#chatPeerAlert');
  const composerDisable = Boolean(peer.isUnavailable);
  if (alertEl) {
    if (peer.accountStatus === 'locked') {
      alertEl.textContent = '⚠️ Tài khoản đối phương đã bị khóa. Bạn chỉ có thể xem lại lịch sử trò chuyện.';
      alertEl.classList.remove('hidden');
    } else if (peer.accountStatus === 'missing') {
      alertEl.textContent = '⚠️ Người dùng này không còn tồn tại trên hệ thống. Không thể gửi tin nhắn mới.';
      alertEl.classList.remove('hidden');
    } else {
      alertEl.classList.add('hidden');
    }
  }
  if ($('#chatMsgInput')) $('#chatMsgInput').disabled = composerDisable;
  if ($('#chatSendBtn')) $('#chatSendBtn').disabled = composerDisable;
  if ($('#chatAttachImgBtn')) $('#chatAttachImgBtn').disabled = composerDisable;

  const prodEl = $('#chatProductCard');
  if (prodEl && !product.id) {
    // Hội thoại mở từ thẻ cửa hàng (không gắn túi cụ thể): hiện thẻ cửa hàng thay cho thẻ sản phẩm.
    prodEl.innerHTML = `
      <div class="chat-product-left">
        <div class="chat-store-ico" aria-hidden="true">🏪</div>
        <div class="chat-product-info">
          <div class="chat-product-title">${esc(store.name || peer.name || 'Cửa hàng LOOP')}</div>
          <div class="chat-product-meta">${store.address ? `<span>📍 ${esc(store.address)}</span>` : ''}</div>
        </div>
      </div>
      ${store.id ? '<div><button type="button" class="btn btn-outline btn-xs" id="chatOpenStoreBtn">Xem quán →</button></div>' : ''}`;
    $('#chatOpenStoreBtn')?.addEventListener('click', () => openStoreDetailModal(store.id));
  } else if (prodEl) {
    const priceText = product.rescuePrice === 0 ? 'Miễn phí' : fmtVnd(product.rescuePrice);
    const canOpenDetail = Boolean(product.id && product.status !== 'removed' && product.status !== 'deleted');
    prodEl.innerHTML = `
      <div class="chat-product-left">
        <img class="chat-product-thumb" src="${esc(product.imageUrl || '/assets/bakery-box.svg')}" alt="${esc(product.title || 'Sản phẩm')}" />
        <div class="chat-product-info">
          <div class="chat-product-title">${esc(product.title || 'Sản phẩm LOOP')}</div>
          <div class="chat-product-meta">
            <strong>${esc(priceText)}</strong>
            <span>· SL còn: <b>${Number(product.quantityLeft || 0)}</b>/${Number(product.quantityTotal || 0)}</span>
            ${product.pickupStart ? `<span>· 🕒 ${esc(product.pickupStart)}–${esc(product.pickupEnd)}</span>` : ''}
            <span class="chat-product-status${product.isUnavailable ? ' unavailable' : ''}">${esc(product.statusLabel || 'Đang mở')}</span>
          </div>
          ${store.name ? `<div class="small-note muted" style="margin-top:2px">🏪 ${esc(store.name)}${store.address ? ` · ${esc(store.address)}` : ''}</div>` : ''}
        </div>
      </div>
      <div>
        ${canOpenDetail
          ? `<button type="button" class="btn btn-outline btn-xs" id="chatOpenDetailBtn">Xem chi tiết →</button>`
          : `<span class="small-note muted">Sản phẩm ngừng hiển thị</span>`}
      </div>`;
    $('#chatOpenDetailBtn')?.addEventListener('click', () => openProductDetail(product.id));
  }

  renderQuickRepliesForConversation(conv);
}

function renderQuickRepliesForConversation(conv) {
  const wrap = $('#chatQuickReplies');
  if (!wrap) return;
  wrap.classList.toggle('hidden', !state.chatShowQuickReplies);
  const list = conv?.viewerRoleInChat === 'giver' ? CHAT_QUICK_REPLIES_GIVER : CHAT_QUICK_REPLIES_RECEIVER;
  wrap.innerHTML = list.map((item, idx) => `
    <button type="button" class="chat-quick-chip" data-quick-idx="${idx}">${esc(item.label)}</button>
  `).join('');

  wrap.querySelectorAll('[data-quick-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = list[Number(btn.dataset.quickIdx)];
      if (!tpl) return;
      let text = tpl.text;
      if (tpl.appendAddress && conv?.store?.address) {
        text = `${text} ${conv.store.address}${conv.product?.pickupStart ? ` (nhận ${conv.product.pickupStart}–${conv.product.pickupEnd})` : ''}`;
      }
      if (tpl.send && conv?.id && !$('#chatMsgInput')?.disabled) {
        dispatchChatMessage(conv.id, { messageType: 'text', content: text });
        return;
      }
      const input = $('#chatMsgInput');
      if (input) {
        input.value = text;
        input.focus();
        input.dispatchEvent(new Event('input'));
      }
    });
  });
}

async function openChatConversation(convId) {
  const id = Number(convId);
  if (!id) return;
  state.activeChatId = id;
  state.chatAdminActive = false;
  $('#chatAdminThread')?.classList.add('hidden');
  $('#chatAdminChannel')?.classList.remove('active');
  state.chatLoadingMsgs = true;
  state.chatFirstUnreadMsgId = null;

  $('#chatNoThread')?.classList.add('hidden');
  $('#chatActiveThread')?.classList.remove('hidden');
  $('#chatShell')?.classList.add('is-thread-open');
  renderChatConversations();

  const conv = state.chatConversations.find((c) => Number(c.id) === id);
  if (conv) renderChatThreadHeaderAndProduct(conv);

  const msgContainer = $('#chatMessagesList');
  if (msgContainer) {
    msgContainer.innerHTML = '<div class="chat-empty-state" role="status">Đang tải tin nhắn...</div>';
  }

  try {
    const data = await api(`/api/chat/conversations/${id}/messages?markRead=1`);
    state.chatLoadingMsgs = false;
    setChatNetworkError(false);
    updateChatUnreadBadge(data.unreadTotal || 0);
    if (data.conversation) {
      updateSingleConversationInState(data.conversation);
      renderChatThreadHeaderAndProduct(data.conversation);
    }
    const msgs = data.messages || [];
    state.chatMessagesByConv.set(id, msgs);
    renderChatMessages(id, { scrollToBottom: true });
    riseChatMessages(msgContainer);
    renderChatConversations();
  } catch (err) {
    state.chatLoadingMsgs = false;
    setChatNetworkError(true);
    if (msgContainer) {
      msgContainer.innerHTML = `<div class="chat-empty-state is-error"><p>Không tải được tin nhắn (${esc(err.message || 'Lỗi kết nối')}).</p><button type="button" class="btn btn-outline btn-xs" id="chatMsgRetryBtn">Thử lại</button></div>`;
      $('#chatMsgRetryBtn')?.addEventListener('click', () => openChatConversation(id));
    }
  }
}

function renderMessageCardBody(m) {
  const meta = m.metadata || {};
  if (m.messageType === 'pickup_info' || m.messageType === 'schedule_confirm') {
    const title = m.messageType === 'schedule_confirm' ? '📅 Xác nhận lịch & số lượng nhận' : '📦 Thông tin nhận thực phẩm';
    const mapsLink = meta.lat && meta.lng
      ? `https://www.google.com/maps?q=${meta.lat},${meta.lng}`
      : (meta.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(meta.address)}` : '');
    return `
      <div class="chat-card-msg">
        <div class="chat-card-msg-head">${title}</div>
        ${meta.pickupDate || meta.pickupTime ? `<div class="chat-card-msg-row">🕒 <strong>Thời gian:</strong> ${esc([meta.pickupDate, meta.pickupTime].filter(Boolean).join(' · '))}</div>` : ''}
        ${meta.quantity ? `<div class="chat-card-msg-row">🔢 <strong>Số lượng:</strong> ${Number(meta.quantity)} phần</div>` : ''}
        ${meta.foodCondition ? `<div class="chat-card-msg-row">🍽️ <strong>Tình trạng:</strong> ${esc(meta.foodCondition)}</div>` : ''}
        ${meta.address ? `<div class="chat-card-msg-row">📍 <strong>Địa điểm:</strong> ${esc(meta.address)}</div>` : ''}
        ${meta.note ? `<div class="chat-card-msg-row">📝 ${esc(meta.note)}</div>` : ''}
        ${m.content ? `<div class="chat-card-msg-row">${esc(m.content)}</div>` : ''}
        ${mapsLink ? `<a href="${mapsLink}" target="_blank" rel="noopener noreferrer" class="small-note" style="color:inherit;text-decoration:underline;margin-top:2px">🗺️ Mở vị trí trên Google Maps ↗</a>` : ''}
      </div>`;
  }
  if (m.messageType === 'location') {
    const mapsLink = meta.lat && meta.lng
      ? `https://www.google.com/maps?q=${meta.lat},${meta.lng}`
      : (meta.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(meta.address)}` : '');
    return `
      <div class="chat-card-msg">
        <div class="chat-card-msg-head">📍 Địa chỉ nhận thực phẩm</div>
        ${meta.storeName ? `<div class="chat-card-msg-row"><strong>${esc(meta.storeName)}</strong></div>` : ''}
        ${meta.address ? `<div class="chat-card-msg-row">${esc(meta.address)}</div>` : ''}
        ${meta.pickupWindow ? `<div class="chat-card-msg-row">🕒 Khung giờ nhận: ${esc(meta.pickupWindow)}</div>` : ''}
        ${m.content && !meta.address ? `<div class="chat-card-msg-row">${esc(m.content)}</div>` : ''}
        ${mapsLink ? `<a href="${mapsLink}" target="_blank" rel="noopener noreferrer" class="small-note" style="color:inherit;text-decoration:underline;margin-top:2px">🗺️ Xem chỉ đường Google Maps ↗</a>` : ''}
      </div>`;
  }
  return '';
}

function renderChatMessages(convId, opts = {}) {
  const listEl = $('#chatMessagesList');
  if (!listEl || Number(state.activeChatId) !== Number(convId)) return;

  const persisted = state.chatMessagesByConv.get(Number(convId)) || [];
  const optimistic = state.chatOptimisticMsgsByConv.get(Number(convId)) || [];
  const allMsgs = [...persisted, ...optimistic];

  if (allMsgs.length === 0) {
    listEl.innerHTML = `<div class="chat-empty-state"><p>Chưa có tin nhắn nào trong cuộc trò chuyện này.</p><p class="small-note muted">Hãy gửi lời chào hoặc chọn tin nhắn nhanh bên dưới để bắt đầu trao đổi.</p></div>`;
    return;
  }

  let lastDateStr = '';
  const html = allMsgs.map((m) => {
    const mine = Number(m.senderUserId) === Number(state.user?.id);
    const dt = parseUtcIso(m.createdAt) || new Date();
    const dateStr = dt.toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
    let dividerHtml = '';
    if (dateStr !== lastDateStr) {
      lastDateStr = dateStr;
      dividerHtml += `<div class="chat-date-divider">${esc(dateStr)}</div>`;
    }

    const imgHtml = (m.imageUrl || m.localPreviewUrl)
      ? `<img class="chat-msg-img" src="${esc(m.imageUrl || m.localPreviewUrl)}" alt="Hình ảnh thực phẩm" data-zoom-img="${esc(m.imageUrl || m.localPreviewUrl)}" />`
      : '';
    const cardHtml = renderMessageCardBody(m);
    const textHtml = !cardHtml && m.content ? `<div>${esc(m.content)}</div>` : '';

    let statusHtml = '';
    if (mine) {
      if (m._localStatus === 'sending') {
        statusHtml = '<span class="chat-msg-status">⏳ Đang gửi</span>';
      } else if (m._localStatus === 'failed') {
        statusHtml = `<button type="button" class="link-btn chat-msg-status is-failed" data-retry-local="${esc(m.clientMsgId)}">⚠️ Không gửi được · Thử lại</button>`;
      } else if (m.isRead || m.status === 'read') {
        statusHtml = '<span class="chat-msg-status is-read">✓✓ Đã xem</span>';
      } else {
        statusHtml = '<span class="chat-msg-status">✓ Đã gửi</span>';
      }
    }

    return `${dividerHtml}
      <div class="chat-msg ${mine ? 'is-mine' : 'is-theirs'}${!mine && !m.isRead ? ' is-new-incoming' : ''}">
        <div class="chat-bubble">${imgHtml}${cardHtml}${textHtml}</div>
        <div class="chat-msg-meta">
          <span>${esc(fmtChatClock(m.createdAt))}</span>
          ${statusHtml}
        </div>
      </div>`;
  }).join('');

  listEl.innerHTML = html;

  listEl.querySelectorAll('[data-zoom-img]').forEach((img) => {
    img.addEventListener('click', () => {
      const lb = $('#chatLightboxImg');
      if (lb) lb.src = img.dataset.zoomImg;
      $('#chatImageModal')?.classList.remove('hidden');
    });
  });

  listEl.querySelectorAll('[data-retry-local]').forEach((btn) => {
    btn.addEventListener('click', () => retryFailedLocalMessage(Number(convId), btn.dataset.retryLocal));
  });

  if (opts.scrollToBottom !== false) {
    requestAnimationFrame(() => {
      listEl.scrollTop = listEl.scrollHeight;
    });
  }
}

function clearPendingChatImage() {
  if (state.chatPendingImagePreviewUrl) {
    try { URL.revokeObjectURL(state.chatPendingImagePreviewUrl); } catch {}
  }
  state.chatPendingImageFile = null;
  state.chatPendingImagePreviewUrl = '';
  const bar = $('#chatImagePreviewBar');
  if (bar) bar.classList.add('hidden');
  if ($('#chatImageInput')) $('#chatImageInput').value = '';
}

function selectChatImageFile(file) {
  if (!file) return;
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type)) {
    toast('Chỉ hỗ trợ ảnh định dạng JPEG, PNG, WebP hoặc GIF.', true);
    if ($('#chatImageInput')) $('#chatImageInput').value = '';
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast('Dung lượng ảnh vượt quá giới hạn 5MB.', true);
    if ($('#chatImageInput')) $('#chatImageInput').value = '';
    return;
  }
  clearPendingChatImage();
  state.chatPendingImageFile = file;
  state.chatPendingImagePreviewUrl = URL.createObjectURL(file);
  if ($('#chatPreviewThumb')) $('#chatPreviewThumb').src = state.chatPendingImagePreviewUrl;
  if ($('#chatPreviewName')) $('#chatPreviewName').textContent = file.name || 'image';
  if ($('#chatPreviewSize')) $('#chatPreviewSize').textContent = `${Math.max(1, Math.round(file.size / 1024))} KB`;
  $('#chatImagePreviewBar')?.classList.remove('hidden');
}

function addOptimisticMessage(convId, payload) {
  const clientMsgId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const optMsg = {
    id: clientMsgId,
    conversationId: Number(convId),
    senderUserId: Number(state.user?.id),
    messageType: payload.messageType || 'text',
    content: payload.content || '',
    localPreviewUrl: payload.localPreviewUrl || '',
    metadata: payload.metadata || {},
    clientMsgId,
    _localStatus: 'sending',
    _retryPayload: payload,
    createdAt: new Date().toISOString()
  };
  const existing = state.chatOptimisticMsgsByConv.get(Number(convId)) || [];
  state.chatOptimisticMsgsByConv.set(Number(convId), [...existing, optMsg]);
  renderChatMessages(convId, { scrollToBottom: true });
  return optMsg;
}

function settleOptimisticMessage(convId, clientMsgId, persistedMsg, failedErr = null) {
  const optList = state.chatOptimisticMsgsByConv.get(Number(convId)) || [];
  if (persistedMsg) {
    state.chatOptimisticMsgsByConv.set(
      Number(convId),
      optList.filter((m) => m.clientMsgId !== clientMsgId)
    );
    const msgs = state.chatMessagesByConv.get(Number(convId)) || [];
    if (!msgs.some((m) => Number(m.id) === Number(persistedMsg.id))) {
      state.chatMessagesByConv.set(Number(convId), [...msgs, persistedMsg]);
    }
  } else {
    state.chatOptimisticMsgsByConv.set(
      Number(convId),
      optList.map((m) => (m.clientMsgId === clientMsgId ? { ...m, _localStatus: 'failed', _error: failedErr } : m))
    );
  }
  renderChatMessages(convId, { scrollToBottom: Boolean(persistedMsg) });
}

async function dispatchChatMessage(convId, payload, existingClientMsgId = '') {
  const opt = existingClientMsgId
    ? (state.chatOptimisticMsgsByConv.get(Number(convId)) || []).find((m) => m.clientMsgId === existingClientMsgId)
    : addOptimisticMessage(convId, payload);
  if (!opt) return;

  opt._localStatus = 'sending';
  renderChatMessages(convId, { scrollToBottom: false });

  try {
    let body;
    if (payload.file) {
      const fd = new FormData();
      fd.append('image', payload.file);
      fd.append('messageType', 'image');
      fd.append('content', payload.content || '');
      fd.append('clientMsgId', opt.clientMsgId);
      body = fd;
    } else {
      body = {
        messageType: payload.messageType || 'text',
        content: payload.content || '',
        metadata: payload.metadata || {},
        clientMsgId: opt.clientMsgId
      };
    }

    const res = await api(`/api/chat/conversations/${convId}/messages`, { method: 'POST', body });
    setChatNetworkError(false);
    settleOptimisticMessage(convId, opt.clientMsgId, res.message);
    if (res.conversation) {
      updateSingleConversationInState(res.conversation);
      renderChatConversations();
    }
  } catch (err) {
    setChatNetworkError(true);
    settleOptimisticMessage(convId, opt.clientMsgId, null, err.message);
    toast(err.message || 'Không gửi được tin nhắn.', true);
  }
}

function retryFailedLocalMessage(convId, clientMsgId) {
  const optList = state.chatOptimisticMsgsByConv.get(Number(convId)) || [];
  const item = optList.find((m) => m.clientMsgId === clientMsgId);
  if (!item || !item._retryPayload) return;
  dispatchChatMessage(convId, item._retryPayload, clientMsgId);
}

function bindChatEvents() {
  $('#chatDockFab')?.addEventListener('click', toggleChatDock);
  $('#chatDockCloseBtn')?.addEventListener('click', closeChatDock);
  $('#chatDockExpandBtn')?.addEventListener('click', () => {
    $('#chatDock')?.classList.toggle('is-expanded');
  });
  $('#chatDockLoginBtn')?.addEventListener('click', () => openAuthModal('login'));
  $('#chatDockRegisterBtn')?.addEventListener('click', () => openAuthModal('register'));

  $('#storeChatInboxBtn')?.addEventListener('click', openStoreInbox);
  bindSellerPhoneCard();
  $('#chatBrowseShopBtn')?.addEventListener('click', () => {
    closeChatDock();
    navigateMainNav('shop');
  });
  $('#chatRefreshBtn')?.addEventListener('click', () => syncActiveChatQuietly());
  $('#chatRetrySyncBtn')?.addEventListener('click', () => syncActiveChatQuietly());

  $('#chatMobileBackBtn')?.addEventListener('click', () => {
    $('#chatShell')?.classList.remove('is-thread-open');
  });

  let chatSearchTimer;
  $('#chatSearchInput')?.addEventListener('input', (e) => {
    state.chatSearchQuery = e.target.value || '';
    clearTimeout(chatSearchTimer);
    chatSearchTimer = setTimeout(() => loadChatConversations(true), 220);
  });

  $('#chatAttachImgBtn')?.addEventListener('click', () => $('#chatImageInput')?.click());
  $('#chatImageInput')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) selectChatImageFile(file);
  });
  $('#chatImageRemoveBtn')?.addEventListener('click', () => clearPendingChatImage());

  $('#chatQuickToggleBtn')?.addEventListener('click', () => {
    state.chatShowQuickReplies = !state.chatShowQuickReplies;
    $('#chatQuickReplies')?.classList.toggle('hidden', !state.chatShowQuickReplies);
  });

  $('#chatScheduleToolBtn')?.addEventListener('click', () => {
    const conv = state.chatConversations.find((c) => Number(c.id) === Number(state.activeChatId));
    if (!conv) return;
    const today = new Date().toISOString().slice(0, 10);
    if ($('#chatExDate') && !$('#chatExDate').value) $('#chatExDate').value = today;
    if ($('#chatExTime') && conv.product?.pickupStart) {
      $('#chatExTime').value = `${conv.product.pickupStart} - ${conv.product.pickupEnd}`;
    }
    if ($('#chatExAddress') && conv.store?.address) {
      $('#chatExAddress').value = conv.store.address;
    }
    if ($('#chatExCondition') && conv.product?.storageCondition) {
      $('#chatExCondition').value = conv.product.expiryNote || conv.product.storageCondition;
    }
    $('#chatExchangeModal')?.classList.remove('hidden');
  });

  $('#closeChatExchangeBtn')?.addEventListener('click', () => $('#chatExchangeModal')?.classList.add('hidden'));
  $('#cancelChatExchangeBtn')?.addEventListener('click', () => $('#chatExchangeModal')?.classList.add('hidden'));
  $('#chatExchangeModal')?.addEventListener('click', (e) => {
    if (e.target === $('#chatExchangeModal')) $('#chatExchangeModal').classList.add('hidden');
  });

  $('#chatExchangeForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeChatId) return;
    const convId = Number(state.activeChatId);
    const conv = state.chatConversations.find((c) => Number(c.id) === convId);
    const metadata = {
      pickupDate: $('#chatExDate')?.value || '',
      pickupTime: $('#chatExTime')?.value.trim() || '',
      quantity: Number($('#chatExQty')?.value || 1),
      foodCondition: $('#chatExCondition')?.value.trim() || '',
      address: $('#chatExAddress')?.value.trim() || '',
      note: $('#chatExNote')?.value.trim() || '',
      lat: conv?.store?.lat,
      lng: conv?.store?.lng
    };
    const messageType = $('#chatExType')?.value || 'schedule_confirm';
    $('#chatExchangeModal')?.classList.add('hidden');
    await dispatchChatMessage(convId, {
      messageType,
      content: metadata.note || `${metadata.pickupDate} ${metadata.pickupTime}`.trim(),
      metadata
    });
  });

  $('#chatSendAddressBtn')?.addEventListener('click', async () => {
    if (!state.activeChatId) return;
    const conv = state.chatConversations.find((c) => Number(c.id) === Number(state.activeChatId));
    if (!conv) return;
    if (conv.viewerRoleInChat === 'receiver' && !conv.store?.address) {
      const input = $('#chatMsgInput');
      if (input) {
        input.value = 'Bạn cho tôi xin địa chỉ và khung giờ nhận thực phẩm nhé!';
        input.focus();
      }
      return;
    }
    const store = conv.store || {};
    await dispatchChatMessage(conv.id, {
      messageType: 'location',
      content: store.address || 'Địa chỉ nhận thực phẩm',
      metadata: {
        storeName: store.name || conv.peer?.name || '',
        address: store.address || '',
        district: store.district || '',
        pickupWindow: conv.product?.pickupStart ? `${conv.product.pickupStart} – ${conv.product.pickupEnd}` : '',
        lat: store.lat,
        lng: store.lng
      }
    });
  });

  $('#chatMsgInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      $('#chatComposerForm')?.requestSubmit();
    }
  });

  $('#chatComposerForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.activeChatId) return;
    const input = $('#chatMsgInput');
    const content = (input?.value || '').trim();
    const file = state.chatPendingImageFile;
    if (!file && !content) {
      toast('Vui lòng nhập tin nhắn hoặc chọn hình ảnh.', true);
      return;
    }
    const localPreviewUrl = state.chatPendingImagePreviewUrl || '';
    if (input) input.value = '';
    const savedFile = file;
    state.chatPendingImageFile = null;
    state.chatPendingImagePreviewUrl = '';
    $('#chatImagePreviewBar')?.classList.add('hidden');
    if ($('#chatImageInput')) $('#chatImageInput').value = '';

    await dispatchChatMessage(state.activeChatId, {
      messageType: savedFile ? 'image' : 'text',
      content,
      file: savedFile,
      localPreviewUrl
    });
    if (localPreviewUrl) {
      setTimeout(() => { try { URL.revokeObjectURL(localPreviewUrl); } catch {} }, 10000);
    }
  });

  $('#closeChatImageBtn')?.addEventListener('click', () => $('#chatImageModal')?.classList.add('hidden'));
  $('#chatImageModal')?.addEventListener('click', (e) => {
    if (e.target === $('#chatImageModal')) $('#chatImageModal').classList.add('hidden');
  });

  window.addEventListener('offline', () => {
    if (state.chatDockOpen) setChatNetworkError(true);
  });
  window.addEventListener('online', () => {
    if (state.chatDockOpen) {
      setChatNetworkError(false);
      syncActiveChatQuietly();
    }
  });
}

/* ==================== TRỢ GIÚP (BÉ MẦM) + KÊNH ADMIN + NÚT CHỈ DẪN ==================== */
const CHAT_HINT_LIFETIME_MS = 15000;
const CHAT_HINT_FADE_MS = 450;
let chatHintTimer = null;

function dismissChatHint(immediate = false) {
  const el = $('#chatHintArrow');
  clearTimeout(chatHintTimer);
  if (!el || el.classList.contains('hidden')) return;
  if (immediate || prefersReducedMotion()) {
    el.classList.add('hidden');
    return;
  }
  el.classList.add('is-leaving');
  setTimeout(() => el.classList.add('hidden'), CHAT_HINT_FADE_MS);
}

function initChatHint() {
  const el = $('#chatHintArrow');
  if (!el) return;
  el.addEventListener('click', () => {
    dismissChatHint(true);
    openChatDock({ tab: 'help' });
  });
  chatHintTimer = setTimeout(() => dismissChatHint(false), CHAT_HINT_LIFETIME_MS - CHAT_HINT_FADE_MS);
}

function helpMascotSvg(size = 30) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 9c-1-5 2-8 7-8-.2 4.6-2.6 7.2-7 8z" fill="#10B981" stroke="#0F291E" stroke-width="1.5" stroke-linejoin="round"/><path d="M20 9c1-4-1-6-5-6 0 3.6 1.8 5.4 5 6z" fill="#BEF264" stroke="#0F291E" stroke-width="1.5" stroke-linejoin="round"/><circle cx="20" cy="23" r="14" fill="#BEF264" stroke="#0F291E" stroke-width="1.8"/><circle cx="14.5" cy="21" r="2" fill="#0F291E"/><circle cx="25.5" cy="21" r="2" fill="#0F291E"/><path d="M15 27c2.6 3 7.4 3 10 0" fill="none" stroke="#0F291E" stroke-width="1.8" stroke-linecap="round"/><circle cx="11.5" cy="26" r="2" fill="#FF5A36" opacity=".55"/><circle cx="28.5" cy="26" r="2" fill="#FF5A36" opacity=".55"/></svg>`;
}

const HELP_FAQS = [
  {
    id: 'surprise',
    q: 'Túi bất ngờ (Surprise Box) hoạt động thế nào?',
    a: 'Surprise Box là túi thực phẩm còn ngon cuối ngày mà quán đóng gói sẵn với giá cứu rẻ hơn nhiều so với giá gốc. Bạn chưa biết chính xác bên trong có món gì, nhưng biết loại túi (Bánh ngọt, Cơm, Healthy, Nước uống...), giá, thông tin dị ứng và khung giờ nhận.\nCách dùng: chọn túi → Đặt giữ → nhận mã QR → đến quán đúng khung giờ và đưa mã để nhận túi.',
    actions: ['explore']
  },
  {
    id: 'late',
    q: 'Tôi đến quán trễ hơn giờ hẹn nhận đồ thì xử lý sao?',
    a: 'Quán chỉ giữ túi trong khung giờ nhận ghi trên đơn. Nếu bạn biết mình sẽ trễ, hãy nhắn quán sớm (nút "Liên hệ người đăng" ở túi) để hỏi xem có thể giữ thêm được không.\nNếu đã quá khung giờ và quán không thể giữ, đơn có thể bị hủy vì thực phẩm cần được xử lý trong ngày. Trường hợp bất khả kháng, bạn gửi báo cáo để Admin LOOP hỗ trợ xem xét.',
    actions: ['report']
  },
  {
    id: 'spoiled',
    q: 'Thực phẩm nhận được có dấu hiệu hư hỏng hoặc sai mô tả?',
    a: 'Bạn đừng ăn hoặc uống phần thực phẩm đó. Hãy chụp lại ảnh (cả bao bì lẫn thực phẩm), ghi rõ mã đơn, tên quán, thời điểm nhận và gửi báo cáo cho Admin LOOP Đà Nẵng ngay. Admin sẽ xác minh với quán và phản hồi hướng xử lý.',
    actions: ['report']
  },
  {
    id: 'safety',
    q: 'Làm sao biết quán trên LOOP đảm bảo an toàn thực phẩm?',
    a: 'Quán đối tác phải cam kết đóng gói trong ngày, ghi rõ thành phần, thông tin dị ứng và điều kiện bảo quản trên từng túi. Bạn nên đọc kỹ mô tả, ghi chú hạn dùng và dùng trong thời gian khuyến nghị.\nNếu thấy quán có dấu hiệu không đảm bảo, hãy báo cho Admin để được kiểm tra.',
    actions: ['explore', 'report']
  },
  {
    id: 'community',
    q: 'Cách đăng bài chia sẻ thực phẩm lên Cộng đồng LOOP?',
    a: 'Vào mục Cộng đồng, bấm "Tạo bài viết", chọn danh mục, nhập tiêu đề (5–200 ký tự) và nội dung (tối thiểu 20 ký tự), thêm tối đa 6 ảnh rồi gửi duyệt. Admin sẽ kiểm duyệt trước khi bài hiển thị công khai; bạn theo dõi trạng thái ở "Bài viết của tôi".',
    actions: ['community']
  },
  {
    id: 'store',
    q: 'Quán của tôi muốn đăng ký mở bán túi giải cứu trên LOOP?',
    a: 'Bạn đăng ký tài khoản với vai trò Đối tác Cửa hàng, cập nhật thông tin quán (tên, địa chỉ, giờ mở cửa), sau đó đăng túi đầu tiên: chọn loại túi, giá cứu, số lượng và khung giờ nhận. LOOP AI có thể gợi ý tên, mô tả và giá từ ảnh. Cần được tư vấn thêm thì nhắn Admin nhé.',
    actions: ['admin']
  }
];

const HELP_ACTIONS = {
  explore: { label: '🛍️ Khám phá túi gần bạn', cls: '' },
  community: { label: '✨ Mở Cộng đồng', cls: '' },
  report: { label: '🚨 Báo cáo sự cố cho Admin', cls: 'is-coral' },
  admin: { label: '💬 Nhắn Admin', cls: '' }
};

function renderHelpList() {
  const list = $('#helpFaqList');
  if (!list) return;
  const kw = (state.helpFilter || '').trim().toLowerCase();
  const items = HELP_FAQS.filter((f) => !kw || f.q.toLowerCase().includes(kw) || f.a.toLowerCase().includes(kw));
  if (!items.length) {
    list.innerHTML = '<div class="chat-empty-state"><p>Không có vấn đề khớp từ khóa.</p><button type="button" class="btn btn-outline btn-xs" data-help-act="admin">Nhắn Admin ngay</button></div>';
    bindHelpActions(list);
    return;
  }
  list.innerHTML = items.map((f) => `
    <button type="button" class="chat-help-q${state.helpActiveId === f.id ? ' active' : ''}" data-help-q="${f.id}">${esc(f.q)}</button>`).join('');
  list.querySelectorAll('[data-help-q]').forEach((b) => b.addEventListener('click', () => askHelp(b.dataset.helpQ)));
}

function helpBubbleBot(html) {
  return `<div class="chat-msg is-theirs help-bot"><span class="help-bot-ava">${helpMascotSvg(30)}</span><div class="help-bot-col"><div class="chat-bubble">${html}</div></div></div>`;
}

function ensureHelpGreeting() {
  const th = $('#helpThread');
  if (!th || th.dataset.ready === '1') return;
  th.dataset.ready = '1';
  th.innerHTML = helpBubbleBot('<div>Chào bạn! Mình là <strong>Bé Mầm LOOP</strong> 🌱 Hãy chọn một vấn đề ở cột bên để mình hướng dẫn nhé.</div>');
  const head = $('#helpHeadAvatar');
  if (head && !head.innerHTML) head.innerHTML = helpMascotSvg(34);
}

function bindHelpActions(root) {
  root.querySelectorAll('[data-help-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.helpAct;
      const q = btn.dataset.helpCtx || '';
      if (act === 'explore') { closeChatDock(); navigateMainNav('shop'); }
      else if (act === 'community') { closeChatDock(); navigateMainNav('community'); }
      else if (act === 'report') goAdminChannel(`Mình muốn báo cáo sự cố — ${q}\nMã đơn / tên quán: \nMô tả chi tiết: `);
      else goAdminChannel(q ? `Mình cần hỗ trợ thêm về: ${q}` : '');
    });
  });
}

function askHelp(id) {
  const f = HELP_FAQS.find((x) => x.id === id);
  const th = $('#helpThread');
  if (!f || !th) return;
  ensureHelpGreeting();
  state.helpActiveId = id;
  renderHelpList();
  $('#chatPaneHelp')?.classList.add('is-thread-open');
  th.insertAdjacentHTML('beforeend', `<div class="chat-msg is-mine"><div class="chat-bubble">${esc(f.q)}</div></div>`);
  th.scrollTop = th.scrollHeight;
  setTimeout(() => {
    const body = esc(f.a).split('\n').map((p) => `<p>${p}</p>`).join('');
    const acts = f.actions.map((a) => `<button type="button" class="help-act ${HELP_ACTIONS[a].cls}" data-help-act="${a}" data-help-ctx="${esc(f.q)}">${HELP_ACTIONS[a].label}</button>`).join('');
    th.insertAdjacentHTML('beforeend', helpBubbleBot(`${body}<div class="help-acts">${acts}<button type="button" class="help-act is-ghost" data-help-act="admin" data-help-ctx="${esc(f.q)}">Vẫn cần hỗ trợ? → Nhắn Admin ngay</button></div>`));
    bindHelpActions(th.lastElementChild);
    requestAnimationFrame(() => { th.scrollTop = th.scrollHeight; });
  }, 250);
}

/* ---- Kênh Admin (lưu cục bộ trên trình duyệt: server chưa có API chat) ---- */
const ADMIN_CHAT_KEY = 'loop_admin_chat_v1';
const ADMIN_ALERT_LEVELS = {
  violation: { label: 'Cảnh báo vi phạm', ico: '⚠️' },
  food: { label: 'An toàn thực phẩm', ico: '🍽️' },
  system: { label: 'Thông báo hệ thống', ico: '📢' },
  kyb_ok: { label: 'Thông báo chính thức · KYB', ico: '✅' },
  kyb_reject: { label: 'Thông báo chính thức · KYB', ico: '❌' }
};
const ADMIN_ALERT_TEMPLATES = [
  { level: 'violation', label: '⚠️ Vi phạm', title: 'Cảnh báo vi phạm quy định', text: 'Hệ thống ghi nhận hành vi chưa đúng quy định cộng đồng LOOP. Vui lòng rà soát lại và tuân thủ để tránh bị hạn chế tài khoản.' },
  { level: 'violation', label: '🕒 Nhắc nhận đơn', title: 'Nhắc nhở đơn hàng', text: 'Bạn có đơn đang chờ nhận. Vui lòng đến đúng khung giờ trên đơn hoặc hủy nếu không thể đến để quán kịp xử lý.' },
  { level: 'food', label: '🍽️ An toàn TP', title: 'Cảnh báo an toàn thực phẩm', text: 'Vui lòng bảo quản đúng nhiệt độ, không dùng thực phẩm quá hạn hoặc có mùi lạ, và dùng hết trong ngày nhận.' },
  { level: 'system', label: '📢 Hệ thống', title: 'Thông báo hệ thống', text: 'LOOP Đà Nẵng sẽ bảo trì ngắn vào 02:00–03:00 đêm nay. Các đơn đang giữ không bị ảnh hưởng.' }
];
const ADMIN_USER_CHIPS = ['Mình cần hỗ trợ đơn hàng', 'Báo cáo sự cố thực phẩm', 'Hỏi về duyệt bài cộng đồng'];

function adminChatLoad() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(ADMIN_CHAT_KEY) || 'null'); } catch {}
  if (!data || !Array.isArray(data.messages)) {
    data = { messages: [{ id: 'm0', from: 'admin', kind: 'alert', level: 'system', title: 'Chào mừng đến kênh Admin', text: 'Đây là kênh chính thức để nhận cảnh báo và hỗ trợ từ Admin LOOP Đà Nẵng.', ts: Date.now() - 60000 }] };
    adminChatSave(data);
  }
  return data;
}
function adminChatSave(data) {
  try { localStorage.setItem(ADMIN_CHAT_KEY, JSON.stringify(data)); } catch {}
}
function adminViewerSide() { return state.user?.role === 'admin' ? 'admin' : 'user'; }
function adminSeenKey() { return `loop_admin_chat_seen_${adminViewerSide()}`; }
function adminSeenTs() {
  let v = null;
  try { v = Number(localStorage.getItem(adminSeenKey())); } catch {}
  if (!v) { v = Date.now(); adminMarkSeen(v); }
  return v;
}
function adminMarkSeen(ts = Date.now()) {
  try { localStorage.setItem(adminSeenKey(), String(ts)); } catch {}
}
// Phiên 8B: tin `targeted` (thẻ KYB) chỉ hiện với Admin và đúng người nhận `toUserId`.
function adminMsgVisible(m, side = adminViewerSide()) {
  if (!m.targeted || side === 'admin') return true;
  return m.toUserId != null && m.toUserId === state.user?.id;
}
function adminUnreadCount() {
  if (!state.token || !state.user) return 0;
  const side = adminViewerSide();
  const seen = adminSeenTs();
  return adminChatLoad().messages.filter((m) => m.from !== side && m.ts > seen && adminMsgVisible(m, side)).length;
}
function updateAdminDot() {
  const n = state.chatTab === 'chat' && state.chatAdminActive && state.chatDockOpen ? 0 : adminUnreadCount();
  $('#chatAdminDot')?.classList.toggle('hidden', n <= 0);
  const pill = $('#chatAdminUnread');
  if (pill) { pill.textContent = String(n); pill.classList.toggle('hidden', n <= 0); }
  // Badge nút chat nổi = tin trực tiếp chưa đọc + tin kênh Admin chưa đọc.
  const total = Number(state.chatUnreadTotal || 0) + n;
  const badge = $('#chatBadge');
  if (badge) {
    badge.textContent = total > 99 ? '99+' : String(total);
    badge.classList.toggle('hidden', total <= 0);
  }
}
function adminAppend(msg) {
  const data = adminChatLoad();
  data.messages.push({ id: `m${Date.now()}${Math.floor(Math.random() * 1000)}`, ts: Date.now(), ...msg });
  if (data.messages.length > 200) data.messages.splice(0, data.messages.length - 200);
  adminChatSave(data);
}

function renderAdminThread() {
  const list = $('#adminMsgList');
  if (!list) return;
  const side = adminViewerSide();
  const isAdmin = side === 'admin';
  const msgs = adminChatLoad().messages.filter((m) => adminMsgVisible(m, side));
  list.innerHTML = msgs.map((m) => {
    const time = fmtChatClock(new Date(m.ts).toISOString());
    const toTag = isAdmin && m.targeted ? `<span class="admin-alert-to">${m.from === 'admin' ? '→' : '←'} ${esc(m.toName || 'Người dùng')}</span>` : '';
    if (m.kind === 'alert') {
      const lv = ADMIN_ALERT_LEVELS[m.level] || ADMIN_ALERT_LEVELS.system;
      const ack = m.level === 'violation' && !isAdmin
        ? (m.ack ? `<div class="admin-alert-ack is-done">✓ Đã xác nhận lúc ${esc(fmtChatClock(new Date(m.ack).toISOString()))}</div>` : `<button type="button" class="admin-alert-btn" data-admin-ack="${esc(m.id)}">✓ Đã hiểu &amp; Xác nhận</button>`)
        : '';
      const meta = Array.isArray(m.meta) && m.meta.length
        ? `<dl class="admin-alert-meta">${m.meta.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
        : '';
      const cta = m.cta === 'kyb' && !isAdmin ? '<button type="button" class="admin-alert-btn is-kyb" data-kyb-open>🚜 Mở Cổng Đối tác Chăn nuôi</button>' : '';
      return `<article class="admin-alert is-${esc(m.level)}" role="alert"><div class="admin-alert-head"><span class="admin-alert-tag">${lv.ico} ${esc(lv.label)}</span><span class="admin-alert-time">${esc(time)}</span></div>${toTag}<strong class="admin-alert-title">${esc(m.title || lv.label)}</strong><p>${esc(m.text)}</p>${meta}${ack}${cta}</article>`;
    }
    const mine = m.from === side;
    return `<div class="chat-msg ${mine ? 'is-mine' : 'is-theirs'}">${toTag}<div class="chat-bubble">${esc(m.text).replace(/\n/g, '<br>')}</div><div class="chat-msg-meta"><span>${esc(time)}</span></div></div>`;
  }).join('');
  list.querySelectorAll('[data-admin-ack]').forEach((btn) => btn.addEventListener('click', () => {
    const data = adminChatLoad();
    const m = data.messages.find((x) => x.id === btn.dataset.adminAck);
    if (m) { m.ack = Date.now(); adminChatSave(data); renderAdminThread(); toast('Đã ghi nhận xác nhận của bạn.'); }
  }));
  const last = msgs[msgs.length - 1];
  const prev = $('#chatAdminChannelPreview');
  if (prev && last) prev.textContent = (last.kind === 'alert' ? '⚠️ ' : '') + (last.title || last.text || '').slice(0, 60);
  requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; });
}

function renderAdminTools() {
  const isAdmin = adminViewerSide() === 'admin';
  const label = $('#adminToolsLabel');
  const row = $('#adminChipRow');
  if (!label || !row) return;
  if ($('#chatAdminChannelName')) $('#chatAdminChannelName').textContent = isAdmin ? 'Kênh cảnh báo người dùng' : 'Admin LOOP Đà Nẵng';
  if ($('#adminThreadName')) $('#adminThreadName').textContent = isAdmin ? 'Kênh cảnh báo người dùng' : 'Admin LOOP Đà Nẵng';
  if (isAdmin) {
    label.textContent = '⚡ Gửi cảnh báo mẫu';
    row.innerHTML = ADMIN_ALERT_TEMPLATES.map((t, i) => `<button type="button" class="chat-quick-chip admin-tpl is-${t.level}" data-admin-tpl="${i}">${esc(t.label)}</button>`).join('');
    row.querySelectorAll('[data-admin-tpl]').forEach((b) => b.addEventListener('click', () => {
      const t = ADMIN_ALERT_TEMPLATES[Number(b.dataset.adminTpl)];
      adminAppend({ from: 'admin', kind: 'alert', level: t.level, title: t.title, text: t.text });
      renderAdminThread();
      toast('Đã gửi cảnh báo mẫu tới người dùng.');
    }));
  } else {
    label.textContent = 'Nhắn nhanh';
    row.innerHTML = ADMIN_USER_CHIPS.map((t, i) => `<button type="button" class="chat-quick-chip" data-admin-chip="${i}">${esc(t)}</button>`).join('');
    row.querySelectorAll('[data-admin-chip]').forEach((b) => b.addEventListener('click', () => {
      const input = $('#adminMsgInput');
      if (input) { input.value = ADMIN_USER_CHIPS[Number(b.dataset.adminChip)]; input.focus(); }
    }));
  }
}

function openAdminChannel() {
  state.chatAdminActive = true;
  state.activeChatId = null;
  $('#chatNoThread')?.classList.add('hidden');
  $('#chatActiveThread')?.classList.add('hidden');
  $('#chatAdminThread')?.classList.remove('hidden');
  $('#chatAdminChannel')?.classList.add('active');
  $('#chatShell')?.classList.add('is-thread-open');
  document.querySelectorAll('#chatConvList .chat-conv-item.active').forEach((el) => el.classList.remove('active'));
  renderAdminTools();
  renderAdminThread();
  adminMarkSeen();
  updateAdminDot();
  if (state.chatAdminPrefill) {
    const input = $('#adminMsgInput');
    if (input) { input.value = state.chatAdminPrefill; input.focus(); }
    state.chatAdminPrefill = '';
  }
}

function goAdminChannel(prefill = '') {
  state.chatAdminActive = true;
  state.chatAdminPrefill = prefill;
  openChatDock({ tab: 'chat' });
}

function setChatTab(tab, opts = {}) {
  state.chatTab = tab === 'chat' ? 'chat' : 'help';
  const isChat = state.chatTab === 'chat';
  $('#chatPaneHelp')?.classList.toggle('hidden', isChat);
  $('#chatPaneChat')?.classList.toggle('hidden', !isChat);
  [['#chatTabHelp', !isChat], ['#chatTabAdmin', isChat]].forEach(([sel, on]) => {
    const b = $(sel);
    if (!b) return;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  });
  if (!isChat) { ensureHelpGreeting(); renderHelpList(); }
  if (isChat && !opts.skipLoad && state.token && state.user) loadChatWorkspace();
  updateAdminDot();
}

function bindHelpAndAdminEvents() {
  $$('[data-chat-tab]').forEach((b) => b.addEventListener('click', () => setChatTab(b.dataset.chatTab)));
  $('#helpSearchInput')?.addEventListener('input', (e) => { state.helpFilter = e.target.value || ''; renderHelpList(); });
  $('#helpBackBtn')?.addEventListener('click', () => $('#chatPaneHelp')?.classList.remove('is-thread-open'));
  $('#adminBackBtn')?.addEventListener('click', () => $('#chatShell')?.classList.remove('is-thread-open'));
  $('#chatAdminChannel')?.addEventListener('click', () => openAdminChannel());
  $('#adminMsgInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#adminComposerForm')?.requestSubmit(); }
  });
  $('#adminComposerForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('#adminMsgInput');
    const text = (input?.value || '').trim();
    if (!text) { toast('Vui lòng nhập tin nhắn.', true); return; }
    const side = adminViewerSide();
    adminAppend({ from: side, kind: 'text', text });
    if (input) input.value = '';
    renderAdminThread();
    adminMarkSeen();
    if (side === 'user') {
      setTimeout(() => {
        adminAppend({ from: 'admin', kind: 'text', text: 'Admin LOOP Đà Nẵng đã nhận tin nhắn của bạn và sẽ phản hồi sớm nhất trong giờ làm việc (8:00–21:00). (Tin phản hồi tự động)' });
        if (state.chatDockOpen && state.chatTab === 'chat' && state.chatAdminActive) { renderAdminThread(); adminMarkSeen(); }
        updateAdminDot();
      }, 700);
    }
  });
  window.addEventListener('storage', (e) => {
    if (e.key !== ADMIN_CHAT_KEY) return;
    if (state.chatDockOpen && state.chatTab === 'chat' && state.chatAdminActive) { renderAdminThread(); adminMarkSeen(); }
    updateAdminDot();
  });
  initChatHint();
  updateAdminDot();
}

/* ==== KYB HỘ CHĂN NUÔI + DUYỆT ADMIN + VAN ĐIỀU TIẾT TẦNG 2 (Phiên 8B) ==== */
// Quy tắc hạn mức khớp KYB_LIVESTOCK trong server/routes/tier2.js (server tự tính lại khi nhận hồ sơ).
const KYB_LIVESTOCK = {
  pig: { label: 'Heo thịt/nái', ico: '🐖', unit: 'con', kgPerUnit: 2.4 },
  poultry: { label: 'Gia cầm', ico: '🐔', unit: 'con', kgPerUnit: 0.12 },
  aqua: { label: 'Thủy sản', ico: '🐟', unit: 'con', kgPerUnit: 0.03 },
  bsf: { label: 'Ấu trùng ruồi lính đen', ico: '🪱', unit: 'khay nuôi', kgPerUnit: 1.5 }
};
const KYB_DISTRICTS = {
  'Hòa Vang': { label: 'Huyện Hòa Vang (Đà Nẵng)', gps: '16.0336°N · 108.0606°E' },
  'Điện Bàn': { label: 'Thị xã Điện Bàn (Quảng Nam)', gps: '15.8921°N · 108.2453°E' },
  'Đại Lộc': { label: 'Huyện Đại Lộc (Quảng Nam)', gps: '15.8829°N · 108.0948°E' }
};
const KYB_MIN_KG = 10;
const KYB_MAX_KG = 2000;
const KYB_DOC_MAX_BYTES = 8 * 1024 * 1024;
const KYB_REJECT_NOTES = [
  'Ảnh chứng từ chưa rõ, vui lòng chụp lại giấy phép hộ kinh doanh.',
  'Quy mô đàn khai báo chưa khớp với ảnh khu vực chuồng trại.',
  'Trang trại sát khu dân cư, chưa đạt điều kiện an toàn sinh học.'
];
const KYB_STATUS_UI = {
  pending: { label: '⏳ Chờ duyệt', cls: 'is-pending' },
  approved: { label: '✅ Đã xác minh', cls: 'is-approved' },
  rejected: { label: '❌ Đã từ chối', cls: 'is-rejected' }
};

const kyb = {
  overview: null,
  editing: false,
  doc: null,
  tab: 'profile',
  busy: false,
  bound: false,
  claimBusy: false,
  admin: { filter: 'pending', profiles: [], stats: null, error: '', batches: [], t2stats: null, valveError: '', rejectingId: null, busyId: null, zoomId: null, valveBusy: new Set(), bound: false }
};

function kybDailyLimit(key, herd) {
  const rule = KYB_LIVESTOCK[key];
  const n = Number(herd);
  if (!rule || !Number.isFinite(n) || n <= 0) return 0;
  return Math.min(KYB_MAX_KG, Math.round(n * rule.kgPerUnit));
}
const kybDistrictLabel = (d) => KYB_DISTRICTS[d]?.label || d || '—';
const kybKgDay = (n) => `${Number(n || 0).toLocaleString('vi-VN')} kg/ngày`;
function kybLivestockText(p) {
  const rule = KYB_LIVESTOCK[p.livestockKey];
  const herd = p.herdSize ? ` · ${Number(p.herdSize).toLocaleString('vi-VN')} ${p.herdUnit || rule?.unit || ''}` : '';
  return `${rule?.ico || '🐾'} ${p.livestockType || rule?.label || ''}${herd}`;
}
function kybFmtDate(iso) {
  if (!iso) return '';
  try { return new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }); } catch { return ''; }
}

/* ---- Cổng KYB (người mua) ---- */
async function openKybPortal(tab = 'profile') {
  bindKybEvents();
  $('#userDropdown')?.classList.add('hidden');
  const modal = $('#kybPortalModal');
  if (!modal) return;
  modal.classList.remove('hidden');
  setKybTab(tab);
  $('#kybStatusCard').classList.remove('hidden');
  $('#kybStatusCard').innerHTML = '<p class="kyb-loading">Đang tải hồ sơ…</p>';
  await loadKybOverview();
  renderKybPortal();
}

function closeKybPortal() {
  $('#kybPortalModal')?.classList.add('hidden');
  // Phiên 8C: trạng thái KYB có thể vừa đổi (nộp hồ sơ, chốt lô) → làm mới Sàn Gom Lô đang mở.
  if (state.activeView === 'tier2-market') loadTier2Market();
}

async function loadKybOverview() {
  try { kyb.overview = await api('/api/tier2/overview'); } catch { kyb.overview = null; }
}

function setKybTab(tab) {
  kyb.tab = tab === 'market' ? 'market' : 'profile';
  $('#kybPaneProfile')?.classList.toggle('hidden', kyb.tab !== 'profile');
  $('#kybPaneMarket')?.classList.toggle('hidden', kyb.tab !== 'market');
  $$('[data-kyb-tab]').forEach((b) => {
    const on = b.dataset.kybTab === kyb.tab;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', String(on));
  });
  if (kyb.tab === 'market') renderKybMarket();
}

function kybMetaHtml(rows) {
  return `<dl class="kyb-meta">${rows.map(([k, v, mono]) => `<div><dt>${esc(k)}</dt><dd${mono ? ' class="mono"' : ''}>${esc(v)}</dd></div>`).join('')}</dl>`;
}

function renderKybPortal() {
  const card = $('#kybStatusCard');
  const form = $('#kybApplyForm');
  if (!card || !form) return;
  const loggedIn = Boolean(state.token && state.user);
  const k = kyb.overview?.kyb || { status: 'none', profile: null };
  const p = k.profile;
  let html = '';
  if (!loggedIn) {
    html = `<div class="kyb-status-badge is-guest">🔐 Cần đăng nhập</div><p class="kyb-status-note">Đăng nhập tài khoản Người mua để gửi hồ sơ KYB. Bạn vẫn có thể xem trước biểu mẫu bên dưới.</p><button type="button" class="btn btn-sm t2-open-btn" data-kyb-login>Đăng nhập ngay</button>`;
  } else if (!kyb.overview) {
    html = '<div class="kyb-status-badge is-rejected">⚠️ Không tải được hồ sơ</div><p class="kyb-status-note">Kiểm tra kết nối rồi thử lại.</p><button type="button" class="btn btn-sm btn-outline" data-kyb-retry>Thử lại</button>';
  } else if (k.status === 'pending' && p) {
    html = `<div class="kyb-status-badge is-pending">⏳ Đang chờ Admin kiểm duyệt</div><h4>${esc(p.farmName)}</h4>${kybMetaHtml([['Mã hồ sơ', p.id, true], ['Hạn mức đề xuất', kybKgDay(p.dailyCapacityKg)], ['Khu vực', kybDistrictLabel(p.district)], ['Vật nuôi', kybLivestockText(p)]])}<p class="kyb-status-note">Admin LOOP sẽ gửi Thẻ thông báo chính thức vào kênh 💬 Chat &amp; Cảnh báo Admin khi có kết quả.</p><button type="button" class="btn btn-sm btn-outline" data-kyb-chat>💬 Mở kênh Chat Admin</button>`;
  } else if (k.status === 'approved' && p) {
    html = `<div class="kyb-status-badge is-approved"><span class="kyb-seal" aria-hidden="true">✓</span> Hộ Chăn Nuôi Đã Kiểm Chứng</div><h4>${esc(p.farmName)}</h4>${kybMetaHtml([['Mã định danh KYB', p.id, true], ['Hạn mức ngày', kybKgDay(p.dailyCapacityKg)], ['Khu vực', kybDistrictLabel(p.district)], ['Vật nuôi', kybLivestockText(p)]])}<button type="button" class="btn btn-sm t2-open-btn" data-kyb-goto="market">🧺 Vào Sàn Gom Lô B2B</button>`;
  } else if (k.status === 'rejected' && p) {
    html = `<div class="kyb-status-badge is-rejected">❌ Từ chối</div><h4>${esc(p.farmName)}</h4><p class="kyb-reason"><b>Lý do:</b> ${esc(p.reviewNote || 'Hồ sơ chưa đạt yêu cầu.')}</p>${kyb.editing ? '<p class="kyb-status-note">Cập nhật thông tin bên dưới rồi gửi lại hồ sơ.</p>' : '<button type="button" class="btn btn-sm t2-open-btn" data-kyb-reapply>✍️ Nộp lại hồ sơ</button>'}`;
  }
  card.innerHTML = html;
  card.className = `kyb-status${html ? '' : ' hidden'}`;
  const showForm = !loggedIn || !kyb.overview || k.status === 'none' || (k.status === 'rejected' && kyb.editing);
  form.classList.toggle('hidden', !showForm);
  syncKybForm();
  if (kyb.tab === 'market') renderKybMarket();
}

function kybPrefillFromProfile(p) {
  if (!p) return;
  $('#kybFarmName').value = p.farmName || '';
  $('#kybOwnerName').value = p.ownerName || '';
  $('#kybPhone').value = p.phone || '';
  $('#kybDistrict').value = KYB_DISTRICTS[p.district] ? p.district : '';
  const radio = p.livestockKey && $(`input[name="kybLivestock"][value="${p.livestockKey}"]`);
  if (radio) radio.checked = true;
  $('#kybHerdSize').value = p.herdSize || '';
}

function kybFormValues() {
  return {
    farmName: ($('#kybFarmName')?.value || '').trim(),
    ownerName: ($('#kybOwnerName')?.value || '').trim(),
    phone: ($('#kybPhone')?.value || '').trim(),
    district: $('#kybDistrict')?.value || '',
    livestockKey: $('input[name="kybLivestock"]:checked')?.value || '',
    herdSize: Number($('#kybHerdSize')?.value || 0),
    commit: Boolean($('#kybCommitCheck')?.checked)
  };
}

function kybShowError(msg) {
  const el = $('#kybError');
  if (!el) return;
  el.textContent = msg || '';
  el.classList.toggle('hidden', !msg);
}

function syncKybForm() {
  const v = kybFormValues();
  const rule = KYB_LIVESTOCK[v.livestockKey];
  if ($('#kybHerdUnit')) $('#kybHerdUnit').textContent = rule?.unit || 'con';
  const limit = kybDailyLimit(v.livestockKey, v.herdSize);
  const box = $('#kybLimitBox');
  const herdOk = Number.isInteger(v.herdSize) && v.herdSize >= 1;
  let hint = 'Chọn vật nuôi và nhập quy mô đàn để hệ thống tự tính.';
  let warn = false;
  if (rule && herdOk) {
    if (limit < KYB_MIN_KG) {
      hint = `⚠️ Quy mô chưa đạt hạn mức tối thiểu ${KYB_MIN_KG} kg/ngày để mua lô.`;
      warn = true;
    } else {
      hint = `${v.herdSize.toLocaleString('vi-VN')} ${rule.unit} × ${String(rule.kgPerUnit).replace('.', ',')} kg${limit >= KYB_MAX_KG ? ` → chạm trần ${KYB_MAX_KG.toLocaleString('vi-VN')} kg` : ''}. Đơn vượt hạn mức sẽ bị chặn để chống đầu cơ gom hàng.`;
    }
  } else if (rule && v.herdSize) {
    hint = '⚠️ Số lượng đàn phải là số nguyên dương.';
    warn = true;
  }
  if ($('#kybLimitOut')) $('#kybLimitOut').textContent = rule && herdOk && limit ? kybKgDay(limit) : '— kg/ngày';
  if ($('#kybLimitHint')) $('#kybLimitHint').textContent = hint;
  box?.classList.toggle('is-warn', warn);
  box?.classList.toggle('is-ok', Boolean(rule && herdOk && limit >= KYB_MIN_KG));
  const valid = v.farmName.length >= 3 && v.ownerName.length >= 2 && Boolean(KYB_DISTRICTS[v.district])
    && Boolean(rule) && herdOk && limit >= KYB_MIN_KG && Boolean(kyb.doc) && v.commit;
  const btn = $('#kybSubmitBtn');
  if (btn) btn.disabled = !valid || kyb.busy;
  return valid;
}

function kybSetDoc(url) {
  kyb.doc = url || null;
  const prev = $('#kybDocPreview');
  if (prev) {
    prev.innerHTML = url ? `<img src="${esc(url)}" alt="Ảnh chứng từ đã chọn" />` : '<span>📄 Chưa có ảnh</span>';
    prev.classList.toggle('has-img', Boolean(url));
  }
  $('#kybDocClearBtn')?.classList.toggle('hidden', !url);
  kybShowError('');
  syncKybForm();
}

// Ảnh mẫu (SVG) cho người xem demo: ghi rõ "ẢNH MẪU DEMO", không mô phỏng giấy tờ thật.
function kybSampleDocDataUrl() {
  const farm = esc(($('#kybFarmName')?.value || '').trim().slice(0, 38) || 'Hộ chăn nuôi mẫu LOOP');
  const place = esc(kybDistrictLabel($('#kybDistrict')?.value || 'Hòa Vang'));
  const rule = KYB_LIVESTOCK[$('input[name="kybLivestock"]:checked')?.value] || KYB_LIVESTOCK.pig;
  const line = (y, w) => `<rect x="60" y="${y}" width="${w}" height="9" rx="4" fill="#D9E8DF"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="440" viewBox="0 0 640 440"><defs><pattern id="d" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill="#0F291E" opacity=".12"/></pattern></defs><rect width="640" height="440" fill="#F7FEE7"/><rect width="640" height="440" fill="url(#d)"/><rect x="24" y="24" width="592" height="392" rx="18" fill="#fff" stroke="#0F291E" stroke-width="4"/><path d="M24 42a18 18 0 0 1 18-18h556a18 18 0 0 1 18 18v52H24z" fill="#047857"/><text x="320" y="56" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="#BEF264" letter-spacing="2">ẢNH MẪU DEMO · KHÔNG CÓ GIÁ TRỊ PHÁP LÝ</text><text x="320" y="82" text-anchor="middle" font-family="Arial,sans-serif" font-size="21" font-weight="700" fill="#fff">HỒ SƠ NĂNG LỰC HỘ CHĂN NUÔI</text><text x="60" y="134" font-family="Arial,sans-serif" font-size="15" fill="#436456">Tên hộ kinh doanh</text><text x="60" y="162" font-family="Arial,sans-serif" font-size="22" font-weight="700" fill="#0F291E">${farm}</text><text x="60" y="198" font-family="Arial,sans-serif" font-size="15" fill="#0F291E">Khu vực: ${place}</text><text x="60" y="224" font-family="Arial,sans-serif" font-size="15" fill="#0F291E">Vật nuôi chính: ${esc(rule.label)}</text>${line(252, 380)}${line(272, 340)}${line(292, 360)}${line(312, 250)}<g transform="rotate(-12 520 336)"><circle cx="520" cy="336" r="58" fill="none" stroke="#E13B18" stroke-width="5"/><circle cx="520" cy="336" r="48" fill="none" stroke="#E13B18" stroke-width="2"/><text x="520" y="331" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="#E13B18">LOOP</text><text x="520" y="350" text-anchor="middle" font-family="Arial,sans-serif" font-size="11" font-weight="700" fill="#E13B18">MẪU DEMO</text></g><text x="60" y="392" font-family="Arial,sans-serif" font-size="13" fill="#436456">🐾 Chuồng trại khép kín · Đệm lót sinh học</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function kybReadDocFile(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { kybShowError('Chỉ nhận ảnh JPG, PNG hoặc WEBP.'); return; }
  if (file.size > KYB_DOC_MAX_BYTES) { kybShowError('Ảnh vượt quá 8MB, vui lòng chọn ảnh nhỏ hơn.'); return; }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    // Thu nhỏ còn cạnh dài 960px (JPEG) để hồ sơ gọn, vừa giới hạn của server.
    const scale = Math.min(1, 960 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    kybSetDoc(canvas.toDataURL('image/jpeg', 0.8));
  };
  img.onerror = () => { URL.revokeObjectURL(url); kybShowError('Không đọc được ảnh, vui lòng chọn ảnh khác.'); };
  img.src = url;
}

async function submitKybApply(e) {
  e.preventDefault();
  if (!state.token || !state.user) {
    toast('Vui lòng đăng nhập tài khoản Người mua để gửi hồ sơ KYB.');
    closeKybPortal();
    openAuthModal({ tab: 'login', portal: 'buyer' });
    return;
  }
  if (!syncKybForm() || kyb.busy) {
    kybShowError('Vui lòng hoàn tất đủ 5 bước: thông tin, khu vực, quy mô đàn, ảnh chứng từ và cam kết.');
    return;
  }
  const v = kybFormValues();
  const btn = $('#kybSubmitBtn');
  kyb.busy = true;
  btn.disabled = true;
  btn.textContent = 'Đang gửi hồ sơ…';
  kybShowError('');
  try {
    const res = await api('/api/kyb/apply', {
      method: 'POST',
      body: {
        farmName: v.farmName,
        ownerName: v.ownerName,
        phone: v.phone,
        district: v.district,
        livestockKey: v.livestockKey,
        herdSize: v.herdSize,
        dailyCapacityKg: kybDailyLimit(v.livestockKey, v.herdSize),
        docImage: kyb.doc,
        commitmentAccepted: true
      }
    });
    const p = res.profile;
    kyb.overview = { ...(kyb.overview || {}), kyb: { status: p.status, profile: p } };
    kyb.editing = false;
    $('#kybApplyForm').reset();
    kybSetDoc(null);
    // Ghi vết vào kênh Chat & Cảnh báo Admin (chỉ chủ hồ sơ và Admin thấy).
    adminAppend({ from: 'user', kind: 'text', targeted: true, toUserId: state.user.id, toName: p.farmName, text: `📨 Đã gửi hồ sơ KYB ${p.id} – ${p.farmName} (${kybKgDay(p.dailyCapacityKg)}). Nhờ Admin thẩm định giúp.` });
    updateAdminDot();
    renderKybPortal();
    toast(res.message || 'Đã gửi hồ sơ KYB.');
  } catch (err) {
    kybShowError(err.message);
    if (err.status === 409) { await loadKybOverview(); renderKybPortal(); }
  } finally {
    kyb.busy = false;
    btn.textContent = '🪪 Gửi hồ sơ xác minh';
    syncKybForm();
  }
}

/* ---- Sàn Gom Lô B2B (người mua đã KYB) ---- */
function kybBatchStatus(b) {
  if (b.status === 'claimed') return { label: `🔒 Đã chốt · ${b.claimedBy?.farmName || 'trang trại'}`, cls: 'is-claimed' };
  if (b.status === 'ready') return { label: '🚚 Đủ lô · sẵn sàng giao', cls: 'is-ready' };
  return { label: '⏳ Đang gom', cls: 'is-collecting' };
}

function kybBatchBodyHtml(b) {
  const st = kybBatchStatus(b);
  return `<div class="t2-valve-top"><span class="t2-valve-code mono">${esc(b.code)}</span><span class="t2-valve-cluster">${esc(b.clusterName)}</span><span class="t2-valve-status ${st.cls}">${esc(st.label)}</span></div>
    <div class="t2-valve-kg"><strong class="mono">${esc(fmtKg(b.totalKg))}</strong><span>/ ${esc(String(b.targetKg))} kg mục tiêu</span></div>
    <div class="t2-progress" aria-hidden="true"><span style="width:${Number(b.progressPct) || 0}%"></span></div>
    <div class="t2-valve-mix"><span>🥖 ${esc(fmtKg(b.starchKg))}</span><span>🥬 ${esc(fmtKg(b.veggieKg))}</span><span>🌱 ${esc(fmtKg(b.organicKg))}</span><span class="mono t2-valve-money">${esc(fmtVnd(b.goodsVnd))}</span></div>`;
}

function renderKybMarket() {
  const list = $('#kybMarketList');
  if (!list) return;
  const ov = kyb.overview;
  if (!ov) { list.innerHTML = '<p class="kyb-empty">Chưa tải được Sàn Gom Lô. Vui lòng thử lại.</p>'; return; }
  const k = ov.kyb || { status: 'none' };
  const approved = k.status === 'approved';
  const head = approved
    ? `<div class="kyb-market-head is-ok"><span class="kyb-seal" aria-hidden="true">✓</span><div><b>${esc(k.profile.farmName)}</b><small>Hạn mức ${esc(kybKgDay(k.profile.dailyCapacityKg))} · ${esc(k.profile.id)}</small></div></div>`
    : '<div class="kyb-market-head"><span aria-hidden="true">🔒</span><div><b>Chỉ hộ chăn nuôi đã kiểm chứng KYB mới chốt mua được lô.</b><small>Gửi hồ sơ ở tab "Hồ sơ KYB" để được Admin cấp huy hiệu.</small></div></div>';
  const items = (ov.batches || []).map((b) => {
    const internal = b.dispatchMode === 'internal_farm';
    const claimed = b.status === 'claimed';
    let action;
    if (claimed) action = '<span class="kyb-lock-pill">Lô đã có chủ</span>';
    else if (internal) action = '<span class="kyb-lock-pill is-internal">🏠 Đang ưu tiên trang trại nội bộ LOOP</span>';
    else if (!approved) action = '<button type="button" class="btn btn-sm btn-outline" disabled>🔒 Cần huy hiệu KYB</button>';
    else action = `<button type="button" class="btn btn-sm t2-open-btn" data-kyb-claim="${esc(b.id)}" ${kyb.claimBusy ? 'disabled' : ''}>🤝 Chốt mua lô · ${esc(fmtVnd(b.goodsVnd))}</button>`;
    return `<article class="t2-valve kyb-lot ${internal ? 'is-internal' : 'is-b2b'} ${claimed ? 'is-claimed' : ''}">${kybBatchBodyHtml(b)}<div class="kyb-lot-foot"><span class="kyb-lot-price">${esc(fmtVnd(b.pricePerKg))}/kg</span>${action}</div></article>`;
  }).join('');
  list.innerHTML = head + (items || '<p class="kyb-empty">Chưa có lô nguyên liệu nào.</p>');
}

async function claimKybBatch(id) {
  const b = (kyb.overview?.batches || []).find((x) => x.id === id);
  if (!b || kyb.claimBusy) return;
  const ok = await confirmDialog({ title: `Chốt mua lô ${b.code}?`, message: `${fmtKg(b.totalKg)} nguyên liệu thức ăn chăn nuôi · ${fmtVnd(b.goodsVnd)}. Khối lượng được tính vào hạn mức ngày của trang trại.`, confirmText: 'Chốt mua' });
  if (!ok) return;
  kyb.claimBusy = true;
  renderKybMarket();
  try {
    const res = await api(`/api/tier2/batches/${encodeURIComponent(id)}/claim`, { method: 'POST', body: {} });
    toast(`${res.message} Hóa đơn ${fmtVnd(res.invoice.totalVnd)} (phí điều phối ${fmtVnd(res.invoice.loopFeeVnd)}).`);
  } catch (err) {
    toast(err.message, true);
  }
  kyb.claimBusy = false;
  await loadKybOverview();
  renderKybPortal();
}

function bindKybEvents() {
  if (kyb.bound) return;
  const modal = $('#kybPortalModal');
  const form = $('#kybApplyForm');
  if (!modal || !form) return;
  kyb.bound = true;
  form.addEventListener('input', () => { kybShowError(''); syncKybForm(); });
  form.addEventListener('change', syncKybForm);
  form.addEventListener('submit', submitKybApply);
  $('#kybDocInput').addEventListener('change', (e) => { kybReadDocFile(e.target.files?.[0]); e.target.value = ''; });
  $('#kybSampleDocBtn').addEventListener('click', () => { kybSetDoc(kybSampleDocDataUrl()); toast('Đã gắn ảnh hồ sơ mẫu (demo).'); });
  $('#kybDocClearBtn').addEventListener('click', () => kybSetDoc(null));
  $('#closeKybModalBtn').addEventListener('click', closeKybPortal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) { closeKybPortal(); return; }
    const t = e.target.closest('button');
    if (!t) return;
    if (t.matches('[data-kyb-close]')) closeKybPortal();
    else if (t.dataset.kybTab) setKybTab(t.dataset.kybTab);
    else if (t.dataset.kybGoto) setKybTab(t.dataset.kybGoto);
    else if (t.dataset.kybClaim) claimKybBatch(t.dataset.kybClaim);
    else if (t.matches('[data-kyb-login]')) { closeKybPortal(); openAuthModal({ tab: 'login', portal: 'buyer' }); }
    else if (t.matches('[data-kyb-retry]')) openKybPortal(kyb.tab);
    else if (t.matches('[data-kyb-chat]')) { closeKybPortal(); goAdminChannel(); }
    else if (t.matches('[data-kyb-reapply]')) {
      kyb.editing = true;
      kybPrefillFromProfile(kyb.overview?.kyb?.profile);
      renderKybPortal();
      $('#kybFarmName')?.focus();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden') && !document.querySelector('.oc-dialog-backdrop')) closeKybPortal();
  });
}

// Nút mở cổng có thể nằm ở chân trang, menu tài khoản hoặc thẻ thông báo trong chat (vẽ động) → ủy quyền.
function bindKybGlobal() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-kyb-open]');
    if (!b) return;
    e.preventDefault();
    if (currentSpace() !== 'buyer') { toast('Cổng Đối tác Chăn nuôi dành cho tài khoản Người mua / hộ chăn nuôi.'); return; }
    openKybPortal(b.dataset.kybOpen === 'market' ? 'market' : 'profile');
  });
}

/* ---- Thẻ thông báo chính thức vào kênh Chat & Cảnh báo Admin ---- */
function kybPushChatCard(p) {
  const ok = p.status === 'approved';
  adminAppend({
    from: 'admin',
    kind: 'alert',
    level: ok ? 'kyb_ok' : 'kyb_reject',
    targeted: true,
    toUserId: p.userId ?? null,
    toName: p.farmName,
    title: ok ? 'Hộ Chăn Nuôi Đã Kiểm Chứng' : 'Hồ sơ KYB chưa được duyệt',
    text: ok
      ? `${p.farmName} đã được cấp Huy hiệu Xác minh KYB. Bạn có thể vào Sàn Gom Lô B2B để chốt mua nguyên liệu thức ăn chăn nuôi trong hạn mức ngày.`
      : `Hồ sơ của ${p.farmName} bị từ chối. Lý do: ${String(p.reviewNote || '').replace(/[.\s]+$/, '')}. Vui lòng bổ sung và nộp lại trong Cổng Đối tác Chăn nuôi.`,
    meta: ok
      ? [['Mã KYB', p.id], ['Hạn mức', kybKgDay(p.dailyCapacityKg)], ['Khu vực', kybDistrictLabel(p.district)]]
      : [['Mã hồ sơ', p.id], ['Khu vực', kybDistrictLabel(p.district)]],
    cta: 'kyb'
  });
  if (state.chatDockOpen && state.chatTab === 'chat' && state.chatAdminActive) renderAdminThread();
  updateAdminDot();
}

/* ---- Admin: tab "Duyệt Hộ Chăn Nuôi & Điều Phối Tầng 2" ---- */
async function loadKybAdmin() {
  bindKybAdminEvents();
  const list = $('#kybAdminList');
  if (list && !kyb.admin.profiles.length) list.innerHTML = '<p class="kyb-loading">Đang tải hồ sơ KYB…</p>';
  const valves = $('#t2ValveList');
  if (valves && !kyb.admin.batches.length) valves.innerHTML = '<p class="kyb-loading">Đang tải lô nguyên liệu…</p>';
  await Promise.all([loadKybAdminList(), loadT2Valves()]);
}

async function loadKybAdminList() {
  const a = kyb.admin;
  try {
    const res = await api('/api/admin/kyb?status=all');
    a.profiles = res.profiles || [];
    a.stats = res.stats || null;
    a.error = '';
  } catch (err) {
    a.error = err.message || 'Không tải được hồ sơ KYB.';
  }
  renderKybAdminList();
  renderKybAdminKpis();
  renderKybNavBadge(a.stats?.pending || 0);
}

async function loadT2Valves() {
  const a = kyb.admin;
  try {
    const ov = await api('/api/tier2/overview');
    a.batches = ov.batches || [];
    a.t2stats = ov.stats || null;
    a.valveError = '';
  } catch (err) {
    a.valveError = err.message || 'Không tải được lô nguyên liệu.';
  }
  renderT2Valves();
  renderKybAdminKpis();
}

async function refreshKybNavBadge() {
  if (state.user?.role !== 'admin') return;
  try {
    const res = await api('/api/admin/kyb?status=pending');
    renderKybNavBadge(res.stats?.pending || 0);
  } catch {}
}

function renderKybNavBadge(n) {
  const el = $('#kybNavBadge');
  if (!el) return;
  el.textContent = String(n);
  el.classList.toggle('hidden', !n);
}

function renderKybAdminKpis() {
  const box = $('#kybAdminKpis');
  if (!box) return;
  const s = kyb.admin.stats || {};
  const batches = kyb.admin.batches || [];
  const open = batches.filter((b) => b.dispatchMode === 'b2b_marketplace' && b.status !== 'claimed').length;
  const internal = batches.filter((b) => b.dispatchMode === 'internal_farm' && b.status !== 'claimed').length;
  const kpis = [
    ['⏳', 'Chờ duyệt', s.pending || 0, 'is-coral'],
    ['🏅', 'Đã xác minh', s.approved || 0, 'is-lime'],
    ['🤝', 'Lô mở sàn B2B', `${open}/${open + internal}`, ''],
    ['♻️', 'Tầng 2 đã gom', fmtKg(kyb.admin.t2stats?.feedRecycledKgTier2 || 0), '']
  ];
  box.innerHTML = kpis.map(([ico, label, val, cls]) => `<div class="kyb-kpi ${cls}"><span class="kyb-kpi-ico" aria-hidden="true">${ico}</span><span class="kyb-kpi-label">${esc(label)}</span><strong class="mono">${esc(String(val))}</strong></div>`).join('');
}

function kybAdminCardHtml(p) {
  const a = kyb.admin;
  const st = KYB_STATUS_UI[p.status] || KYB_STATUS_UI.pending;
  const d = KYB_DISTRICTS[p.district];
  const gps = d
    ? `📍 ${esc(d.label)} · <span class="mono">${esc(d.gps)}</span> · <b>ngoại thành</b>`
    : `⚠️ ${esc(p.district)} · ngoài vùng tiếp nhận`;
  const busy = a.busyId === p.id;
  const doc = p.docImage
    ? `<button type="button" class="kyb-doc-thumb" data-kyb-zoom="${esc(p.id)}" aria-label="Phóng to ảnh chứng từ của ${esc(p.farmName)}"><img src="${esc(p.docImage)}" alt="Ảnh chứng từ ${esc(p.farmName)}" loading="lazy" /><span class="kyb-zoom-hint">${a.zoomId === p.id ? '− Thu nhỏ' : '🔍 Phóng to'}</span></button>`
    : '<div class="kyb-doc-thumb is-empty"><span aria-hidden="true">📄</span><small>Chưa tải ảnh chứng từ</small></div>';
  let foot = '';
  if (p.status === 'pending') {
    foot = `<div class="kyb-card-actions">
        <button type="button" class="kyb-btn-approve" data-kyb-approve="${esc(p.id)}" ${busy ? 'disabled' : ''}>${busy ? 'Đang xử lý…' : '✓ Cấp Huy Hiệu Xác Minh'}</button>
        <button type="button" class="kyb-btn-reject" data-kyb-reject="${esc(p.id)}" ${busy ? 'disabled' : ''} aria-expanded="${a.rejectingId === p.id}">✕ Từ chối</button>
      </div>`;
    if (a.rejectingId === p.id) {
      foot += `<form class="kyb-reject-form" data-kyb-reject-form="${esc(p.id)}">
          <label>Lý do từ chối <span class="kyb-opt">(ít nhất 5 ký tự, gửi kèm thông báo cho chủ trại)</span><textarea rows="2" maxlength="500" data-kyb-reason placeholder="Nêu rõ điều cần bổ sung…"></textarea></label>
          <div class="kyb-reason-chips">${KYB_REJECT_NOTES.map((n, i) => `<button type="button" class="chat-quick-chip" data-kyb-note="${i}">${esc(n)}</button>`).join('')}</div>
          <div class="kyb-reject-actions"><button type="button" class="btn btn-sm btn-outline" data-kyb-reject-cancel>Hủy</button><button type="submit" class="kyb-btn-reject is-solid" ${busy ? 'disabled' : ''}>Xác nhận từ chối &amp; gửi thông báo</button></div>
        </form>`;
    }
  } else if (p.status === 'approved') {
    foot = `<p class="kyb-verdict is-approved">🏅 Huy hiệu xác minh${p.reviewedAt ? ` · ${esc(kybFmtDate(p.reviewedAt))}` : ''}${p.reviewNote ? ` — ${esc(p.reviewNote)}` : ''}</p>`;
  } else if (p.status === 'rejected') {
    foot = `<p class="kyb-verdict is-rejected">❌ Lý do: ${esc(p.reviewNote || '—')}</p>`;
  }
  return `<article class="kyb-card ${st.cls} ${a.zoomId === p.id ? 'is-zoomed' : ''}" data-kyb-card="${esc(p.id)}">
      ${doc}
      <div class="kyb-card-body">
        <div class="kyb-card-head"><span class="kyb-id mono">${esc(p.id)}</span><span class="kyb-status-pill ${st.cls}">${esc(st.label)}</span></div>
        <h4>${esc(p.farmName)}</h4>
        <p class="kyb-owner">👤 ${esc(p.ownerName || '—')}${p.phone ? ` · <span class="mono">${esc(p.phone)}</span>` : ''}</p>
        <div class="kyb-chips">
          <span class="kyb-chip">${esc(kybLivestockText(p))}</span>
          <span class="kyb-chip is-limit">⚖️ Hạn mức ${esc(kybKgDay(p.dailyCapacityKg))}</span>
          ${p.commitmentAccepted ? '<span class="kyb-chip is-commit">✍️ Đã ký cam kết</span>' : ''}
        </div>
        <p class="kyb-gps">${gps}</p>
        <p class="kyb-time">Gửi lúc ${esc(kybFmtDate(p.submittedAt))}</p>
        ${foot}
      </div>
    </article>`;
}

function renderKybAdminList() {
  const a = kyb.admin;
  const list = $('#kybAdminList');
  if (!list) return;
  const s = a.stats || {};
  $$('[data-kyb-count]').forEach((el) => { el.textContent = String(s[el.dataset.kybCount] || 0); });
  $$('[data-kyb-filter]').forEach((b) => {
    const on = b.dataset.kybFilter === a.filter;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  if (a.error) {
    list.innerHTML = `<p class="kyb-empty">⚠️ ${esc(a.error)} <button type="button" class="btn btn-sm btn-outline" data-kyb-admin-retry>Thử lại</button></p>`;
    return;
  }
  const items = a.filter === 'all' ? a.profiles : a.profiles.filter((p) => p.status === a.filter);
  const empty = { pending: '🎉 Không còn hồ sơ nào chờ duyệt.', approved: 'Chưa có trang trại nào được xác minh.', rejected: 'Chưa có hồ sơ bị từ chối.', all: 'Chưa có hồ sơ KYB nào.' };
  list.innerHTML = items.length ? items.map(kybAdminCardHtml).join('') : `<p class="kyb-empty">${empty[a.filter]}</p>`;
}

function renderT2Valves() {
  const a = kyb.admin;
  const list = $('#t2ValveList');
  if (!list) return;
  if (a.valveError) {
    list.innerHTML = `<p class="kyb-empty">⚠️ ${esc(a.valveError)} <button type="button" class="btn btn-sm btn-outline" data-valve-retry>Thử lại</button></p>`;
    return;
  }
  list.innerHTML = a.batches.map((b) => {
    const internal = b.dispatchMode === 'internal_farm';
    const claimed = b.status === 'claimed';
    const busy = a.valveBusy.has(b.id);
    return `<article class="t2-valve ${internal ? 'is-internal' : 'is-b2b'} ${claimed ? 'is-claimed' : ''}" data-valve-id="${esc(b.id)}">
        ${kybBatchBodyHtml(b)}
        <div class="t2-valve-switch">
          <span class="t2-valve-opt is-left ${internal ? 'is-on' : ''}">🏠 Trang trại nội bộ LOOP tự tiêu thụ</span>
          <button type="button" class="t2-switch" role="switch" aria-checked="${!internal}" aria-label="Mở sàn B2B cho lô ${esc(b.code)}" data-valve-toggle="${esc(b.id)}" ${claimed || busy ? 'disabled' : ''}><span class="t2-switch-knob" aria-hidden="true"></span></button>
          <span class="t2-valve-opt is-right ${!internal ? 'is-on' : ''}">🤝 Mở sàn B2B cho Hộ chăn nuôi kiểm chứng</span>
        </div>
      </article>`;
  }).join('') || '<p class="kyb-empty">Chưa có lô nguyên liệu nào.</p>';
}

async function toggleT2Valve(id) {
  const a = kyb.admin;
  const b = a.batches.find((x) => x.id === id);
  if (!b || b.status === 'claimed' || a.valveBusy.has(id)) return;
  const prev = b.dispatchMode;
  const mode = prev === 'internal_farm' ? 'b2b_marketplace' : 'internal_farm';
  b.dispatchMode = mode; // gạt lạc quan, lỗi thì hoàn tác
  a.valveBusy.add(id);
  renderT2Valves();
  renderKybAdminKpis();
  try {
    const res = await api(`/api/tier2/batches/${encodeURIComponent(id)}/dispatch-mode`, { method: 'POST', body: { mode } });
    Object.assign(b, res.batch);
    toast(res.message);
  } catch (err) {
    b.dispatchMode = prev;
    toast(err.message, true);
  }
  a.valveBusy.delete(id);
  renderT2Valves();
  renderKybAdminKpis();
  const card = $(`[data-valve-id="${CSS.escape(id)}"]`);
  if (card) replayAnimation(card, 't2-flash');
}

async function reviewKyb(id, decision, note = '') {
  const a = kyb.admin;
  if (a.busyId) return;
  a.busyId = id;
  renderKybAdminList();
  try {
    const res = await api(`/api/admin/kyb/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: { decision, note: note || (decision === 'approved' ? 'Đã đối chiếu ảnh chứng từ, quy mô đàn và khu vực ngoại thành.' : '') }
    });
    a.rejectingId = null;
    kybPushChatCard(res.profile);
    toast(`${res.message} Đã gửi Thẻ thông báo vào kênh Chat & Cảnh báo Admin của ${res.profile.farmName}.`);
  } catch (err) {
    toast(err.message, true);
  }
  a.busyId = null;
  await loadKybAdminList();
}

function bindKybAdminEvents() {
  const a = kyb.admin;
  if (a.bound) return;
  const panel = $('#admin-panel-livestock');
  if (!panel) return;
  a.bound = true;
  panel.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || !panel.contains(t)) return;
    if (t.dataset.kybFilter) { a.filter = t.dataset.kybFilter; a.rejectingId = null; renderKybAdminList(); }
    else if (t.dataset.kybApprove) reviewKyb(t.dataset.kybApprove, 'approved');
    else if (t.dataset.kybReject) {
      a.rejectingId = a.rejectingId === t.dataset.kybReject ? null : t.dataset.kybReject;
      renderKybAdminList();
      $(`[data-kyb-reject-form="${CSS.escape(t.dataset.kybReject)}"] textarea`)?.focus();
    } else if (t.matches('[data-kyb-reject-cancel]')) { a.rejectingId = null; renderKybAdminList(); }
    else if (t.dataset.kybNote) {
      const ta = t.closest('form')?.querySelector('[data-kyb-reason]');
      if (ta) { ta.value = KYB_REJECT_NOTES[Number(t.dataset.kybNote)]; ta.focus(); }
    } else if (t.dataset.kybZoom) { a.zoomId = a.zoomId === t.dataset.kybZoom ? null : t.dataset.kybZoom; renderKybAdminList(); }
    else if (t.dataset.valveToggle) toggleT2Valve(t.dataset.valveToggle);
    else if (t.matches('[data-kyb-admin-retry]')) loadKybAdminList();
    else if (t.matches('[data-valve-retry]')) loadT2Valves();
  });
  panel.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-kyb-reject-form]');
    if (!form) return;
    e.preventDefault();
    const note = (form.querySelector('[data-kyb-reason]')?.value || '').trim();
    if (note.length < 5) { toast('Lý do từ chối cần ít nhất 5 ký tự.', true); return; }
    reviewKyb(form.dataset.kybRejectForm, 'rejected', note);
  });
}

/* ==== SÀN GOM LÔ B2B + TÁC ĐỘNG KÉP + CHUYỂN VAI DEMO (Phiên 8C) ==== */
const T2M_ROUTE = '/san-gom-lo';
const T2M_FEED_REF_PRICE = 7900; // giá cám công nghiệp tham chiếu (đ/kg), chỉ để tính % tiết kiệm
const T2M_SUBS_KEY = 'loop_t2_subs_v1';
const T2M_TRUCK_WINDOW = 'Tập kết 21:30–23:00 · giao trại 05:30 sáng';
// Nguồn gom minh họa cho 3 lô seed; lô mới mở thì dùng số lượt chuyển thật.
const T2M_SOURCES = {
  'Hải Châu': 'Gom từ 6 tiệm bánh & 3 quán cơm',
  'Sơn Trà': 'Gom từ 4 quán hải sản & 2 tiệm bánh',
  'Liên Chiểu': 'Gom từ 5 bếp ăn tập thể & 2 quán cơm'
};
const T2M_MIX = [
  { key: 'starchKg', cls: 'is-starch', label: 'Tinh bột' },
  { key: 'veggieKg', cls: 'is-veggie', label: 'Rau củ' },
  { key: 'organicKg', cls: 'is-organic', label: 'Bã hữu cơ' }
];
const tm = { overview: null, error: '', busyId: null, subPick: new Set(), receipt: null, bound: false };

const tmDistrictName = (d) => (d === 'Hòa Vang' ? `Huyện ${d}` : `Quận ${d}`);
const tmSavePct = (price) => Math.max(0, Math.round((1 - Number(price || 0) / T2M_FEED_REF_PRICE) * 100));

function tmLoadSubs() {
  try { return JSON.parse(localStorage.getItem(T2M_SUBS_KEY) || '{}') || {}; } catch { return {}; }
}
function tmSaveSub(district, sub) {
  const all = tmLoadSubs();
  all[district] = sub;
  try { localStorage.setItem(T2M_SUBS_KEY, JSON.stringify(all)); } catch {}
}

// Hạn mức ngày: cộng dồn các lô trang trại đã chốt hôm nay (ngày UTC, khớp claimedTodayKg của server).
function tmLimitInfo() {
  const k = tm.overview?.kyb || { status: 'none' };
  if (k.status !== 'approved' || !k.profile) return null;
  const today = new Date().toISOString().slice(0, 10);
  const used = (tm.overview.batches || [])
    .filter((b) => b.claimedBy?.profileId === k.profile.id && String(b.claimedAt || '').startsWith(today))
    .reduce((s, b) => s + Number(b.totalKg || 0), 0);
  const cap = Number(k.profile.dailyCapacityKg) || 0;
  return { profile: k.profile, cap, used: Math.round(used * 10) / 10, remaining: Math.max(0, Math.round((cap - used) * 10) / 10) };
}

async function openTier2Market() {
  if (currentSpace() !== 'buyer') {
    toast('Sàn Gom Lô dành cho tài khoản Người mua / hộ chăn nuôi.');
    return;
  }
  ['#kybPortalModal', '#tier2TransferModal', '#boxModal', '#cartDrawer', '#notifDrawer'].forEach((s) => $(s)?.classList.add('hidden'));
  closeAllCommunityModals();
  if (window.location.pathname !== T2M_ROUTE) {
    try { window.history.pushState({ view: 'tier2-market' }, '', T2M_ROUTE); } catch {}
  }
  await switchView('tier2-market', { keepUrl: true });
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

async function loadTier2Market() {
  bindTier2Market();
  if (!tm.overview) $('#tmGrid').innerHTML = '<p class="tm-loading">Đang tải lô nguyên liệu…</p>';
  try {
    tm.overview = await api('/api/tier2/overview');
    tm.error = '';
  } catch (err) {
    tm.error = err.message || 'Không tải được Sàn Gom Lô.';
  }
  renderTier2Market();
}

function renderTier2Market() {
  renderTmAccess();
  renderTmReceipt();
  const grid = $('#tmGrid');
  if (!grid) return;
  if (tm.error) {
    grid.innerHTML = `<p class="tm-empty">⚠️ ${esc(tm.error)} <button type="button" class="tm-refresh" data-tm-retry>Thử lại</button></p>`;
    $('#tmCount').textContent = '—';
    return;
  }
  const batches = tm.overview?.batches || [];
  const open = batches.filter((b) => b.status !== 'claimed').length;
  $('#tmCount').textContent = `${open}/${batches.length} lô đang mở`;
  grid.innerHTML = batches.map(tmCardHtml).join('') || '<p class="tm-empty">Chưa có lô nguyên liệu nào.</p>';
}

function renderTmAccess() {
  const card = $('#tmAccessCard');
  if (!card) return;
  const k = tm.overview?.kyb || { status: 'none' };
  const lim = tmLimitInfo();
  if (lim) {
    const pct = lim.cap ? Math.min(100, Math.round((lim.used / lim.cap) * 100)) : 0;
    card.className = 'tm-access is-approved';
    card.innerHTML = `<span class="tm-badge-ok">✅ Đã xác minh KYB · Hạn mức ${esc(String(lim.cap))} kg/ngày</span>
      <b class="tm-farm">${esc(lim.profile.farmName)}</b>
      <small class="tm-farm-meta">${esc(lim.profile.id)} · ${esc(kybDistrictLabel(lim.profile.district))}</small>
      <div class="tm-limit"><div class="tm-limit-bar" aria-hidden="true"><span style="width:${pct}%"></span></div>
      <span class="mono">Còn <b>${esc(String(lim.remaining))} kg</b> hôm nay · đã nhận ${esc(String(lim.used))} kg</span></div>`;
    return;
  }
  card.className = 'tm-access is-locked';
  if (k.status === 'pending') {
    card.innerHTML = `<span class="tm-badge-wait">⏳ Hồ sơ KYB ${esc(k.profile?.id || '')} đang chờ Admin duyệt</span>
      <p class="tm-access-note">Bạn xem được mọi lô; nút chốt mua mở khi hồ sơ được duyệt.</p>
      <button type="button" class="tm-kyb-btn" data-kyb-open>📄 Xem hồ sơ KYB</button>`;
    return;
  }
  const note = !state.user
    ? 'Đăng nhập tài khoản Người mua rồi gửi hồ sơ hộ chăn nuôi để được cấp hạn mức.'
    : k.status === 'rejected'
      ? 'Hồ sơ trước chưa đạt. Bổ sung chứng từ và nộp lại để mở quyền chốt lô.'
      : 'Chỉ trang trại đã kiểm chứng (KYB) mới chốt mua được lô nguyên liệu.';
  card.innerHTML = `<span class="tm-badge-lock">🔒 Chưa có quyền chốt lô</span>
    <p class="tm-access-note">${esc(note)}</p>
    <button type="button" class="tm-kyb-btn" data-kyb-open>🔒 Đăng ký xác minh hộ chăn nuôi để chốt lô</button>`;
}

function tmMixHtml(b) {
  const total = T2M_MIX.reduce((s, m) => s + Number(b[m.key] || 0), 0);
  const parts = T2M_MIX.map((m) => ({ ...m, kg: Number(b[m.key] || 0), pct: total ? Math.round((Number(b[m.key] || 0) / total) * 100) : 0 }));
  const aria = parts.map((p) => `${p.pct}% ${p.label.toLowerCase()}`).join(', ');
  const bar = total
    ? parts.filter((p) => p.kg > 0).map((p) => `<span class="tm-mix-seg ${p.cls}" style="flex:${p.kg} 1 0">${p.pct >= 14 ? `${p.pct}%` : ''}</span>`).join('')
    : '<span class="tm-mix-seg is-empty">Chưa có nguyên liệu</span>';
  const legend = parts.map((p) => `<li><i class="${p.cls}" aria-hidden="true"></i>${esc(p.label)} <b class="mono">${p.pct}%</b></li>`).join('');
  return `<div class="tm-mix" role="img" aria-label="Tỷ lệ dinh dưỡng: ${esc(aria)}">${bar}</div><ul class="tm-mix-legend">${legend}</ul>`;
}

function tmCardHtml(b) {
  const internal = b.dispatchMode === 'internal_farm';
  const claimed = b.status === 'claimed';
  const lim = tmLimitInfo();
  const subs = tmLoadSubs();
  const source = T2M_SOURCES[b.district] || (b.contributions ? `Gom từ ${b.contributions} lượt chuyển của cửa hàng đối tác` : 'Lô mới mở, đang chờ cửa hàng chuyển nguyên liệu');
  const busy = tm.busyId === b.id;
  let actions;
  if (claimed) {
    const mine = state.user && b.claimedBy?.userId === state.user.id;
    actions = `<span class="tm-state is-claimed">${mine ? '✅ Lô của bạn · chờ xe giao' : `🔒 Đã chốt · ${esc(b.claimedBy?.farmName || 'trang trại')}`}</span>`;
  } else if (internal) {
    actions = '<span class="tm-state is-internal">🏠 Đang điều phối về Trang trại nội bộ LOOP</span>';
  } else {
    const over = lim && Number(b.totalKg) > lim.remaining;
    const subbed = subs[b.district];
    const subCtl = subbed
      ? `<span class="tm-sub-on">📅 Đang bao tiêu cụm này · Thứ 2-4-6</span>`
      : `<label class="tm-sub"><input type="checkbox" data-tm-sub="${esc(b.id)}" ${tm.subPick.has(b.id) ? 'checked' : ''}><span>📅 Đăng ký bao tiêu định kỳ (Thứ 2-4-6)</span></label>`;
    actions = `${subCtl}
      <button type="button" class="tm-claim" data-tm-claim="${esc(b.id)}" ${busy || over || tm.busyId ? 'disabled' : ''}>${busy ? '⏳ Đang chốt…' : 'Chốt Lô Nguyên Liệu'}</button>
      ${over ? `<small class="tm-hint is-warn">Vượt hạn mức còn lại hôm nay (${esc(String(lim.remaining))} kg).</small>` : ''}
      ${!lim ? '<small class="tm-hint">Cần huy hiệu KYB để chốt lô.</small>' : ''}`;
  }
  const save = tmSavePct(b.pricePerKg);
  return `<article class="tm-card ${claimed ? 'is-claimed' : internal ? 'is-internal' : 'is-b2b'}" data-tm-batch="${esc(b.id)}">
    <header class="tm-card-head">
      <span class="tm-code mono">${esc(b.code)}</span>
      <span class="tm-kg"><b class="mono">${esc(fmtKg(b.totalKg))}</b></span>
    </header>
    <h3 class="tm-cluster">${esc(tmDistrictName(b.district))}</h3>
    <p class="tm-source">${esc(source)}</p>
    ${tmMixHtml(b)}
    <div class="tm-econ">
      <div class="tm-price-row">
        <div class="tm-price"><b class="mono">${esc(fmtVnd(b.pricePerKg))}</b><span>/kg</span></div>
        <span class="tm-save">Tiết kiệm ${save}% so với cám công nghiệp</span>
      </div>
      <p class="tm-fee">Đã bao gồm ${esc(String(b.loopFeePct))}% phí điều phối &amp; gom lô của LOOP</p>
      <dl class="tm-rows">
        <div><dt>Thành tiền cả lô</dt><dd class="mono">${esc(fmtVnd(b.goodsVnd))}</dd></div>
        <div><dt>Trong đó phí LOOP</dt><dd class="mono">${esc(fmtVnd(b.loopFeeVnd))}</dd></div>
        <div><dt>🚚 Khung giờ xe</dt><dd>${esc(T2M_TRUCK_WINDOW)}</dd></div>
      </dl>
    </div>
    <footer class="tm-actions">${actions}</footer>
  </article>`;
}

function renderTmReceipt() {
  const box = $('#tmReceipt');
  if (!box) return;
  const r = tm.receipt;
  if (!r) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.classList.remove('hidden');
  box.innerHTML = `<div class="tm-receipt-head"><span class="tm-receipt-seal" aria-hidden="true">✓</span>
      <div><b>Đã chốt lô ${esc(r.batchCode)} thành công</b><small>${esc(r.farmName)} · ${esc(r.cluster)}</small></div>
      <button type="button" class="tm-receipt-close" data-tm-receipt-close aria-label="Đóng xác nhận">✕</button></div>
    <dl class="tm-rows">
      <div><dt>Khối lượng</dt><dd class="mono">${esc(fmtKg(r.weightKg))} × ${esc(fmtVnd(r.pricePerKg))}/kg</dd></div>
      <div><dt>Tổng thanh toán</dt><dd class="mono"><b>${esc(fmtVnd(r.totalVnd))}</b></dd></div>
      <div><dt>Phí điều phối LOOP (đã gồm)</dt><dd class="mono">${esc(fmtVnd(r.loopFeeVnd))}</dd></div>
      <div><dt>Hạn mức còn lại hôm nay</dt><dd class="mono">${esc(String(r.remainingAfter))} kg</dd></div>
      <div><dt>🚚 Giao hàng</dt><dd>${esc(T2M_TRUCK_WINDOW)}</dd></div>
      ${r.sub ? `<div><dt>📅 Bao tiêu định kỳ</dt><dd>Thứ 2-4-6 · ~${esc(fmtKg(r.weightKg))}/chuyến ≈ <b class="mono">${esc(fmtVnd(r.sub.weeklyVnd))}</b>/tuần</dd></div>` : ''}
    </dl>`;
}

async function tmClaim(id) {
  if (tm.busyId) return;
  const b = (tm.overview?.batches || []).find((x) => x.id === id);
  if (!b) return;
  if (!state.user) {
    toast('Vui lòng đăng nhập tài khoản Người mua / hộ chăn nuôi để chốt lô.');
    openAuthModal({ tab: 'login', portal: 'buyer' });
    return;
  }
  const lim = tmLimitInfo();
  if (!lim) {
    toast('Cần huy hiệu KYB hộ chăn nuôi để chốt lô. Mở cổng đăng ký…');
    openKybPortal('profile');
    return;
  }
  const kg = Number(b.totalKg) || 0;
  const sub = tm.subPick.has(id);
  const after = Math.round((lim.remaining - kg) * 10) / 10;
  const weeklyVnd = Math.round(kg * b.pricePerKg * 3);
  const lines = [
    `Khối lượng: ${fmtKg(kg)} × ${fmtVnd(b.pricePerKg)}/kg`,
    `Tổng thanh toán: ${fmtVnd(b.goodsVnd)} (đã gồm phí LOOP ${fmtVnd(b.loopFeeVnd)})`,
    `Hạn mức ngày: còn ${lim.remaining} kg → ${after} kg sau khi chốt`
  ];
  if (sub) lines.push(`📅 Bao tiêu Thứ 2-4-6: ~${fmtKg(kg)}/chuyến × 3 ≈ ${fmtVnd(weeklyVnd)}/tuần`);
  const ok = await confirmDialog({ title: `Chốt lô ${b.code}?`, message: lines.join('\n'), confirmText: 'Chốt lô' });
  if (!ok) return;
  tm.busyId = id;
  renderTier2Market();
  try {
    const res = await api(`/api/tier2/batches/${encodeURIComponent(id)}/claim`, { method: 'POST', body: {} });
    const inv = res.invoice;
    const subInfo = sub ? { batchCode: b.code, kgPerTrip: kg, days: 'T2-T4-T6', weeklyVnd, since: new Date().toISOString() } : null;
    if (subInfo) tmSaveSub(b.district, subInfo);
    tm.subPick.delete(id);
    tm.receipt = { ...inv, farmName: lim.profile.farmName, cluster: tmDistrictName(b.district), remainingAfter: after, sub: subInfo };
    toast(`🎉 ${res.message}`);
    launchEcoConfetti(28);
  } catch (err) {
    toast(err.message, true);
  }
  tm.busyId = null;
  await loadTier2Market();
  $('#tmReceipt')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
}

function bindTier2Market() {
  if (tm.bound) return;
  const view = $('#view-tier2-market');
  if (!view) return;
  tm.bound = true;
  view.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.tmClaim) tmClaim(t.dataset.tmClaim);
    else if (t.id === 'tmRefreshBtn' || t.matches('[data-tm-retry]')) loadTier2Market();
    else if (t.matches('[data-tm-receipt-close]')) { tm.receipt = null; renderTmReceipt(); }
  });
  view.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-tm-sub]');
    if (!cb) return;
    if (cb.checked) tm.subPick.add(cb.dataset.tmSub);
    else tm.subPick.delete(cb.dataset.tmSub);
  });
}

/* ---- Bảng Tác Động Kép trên Trang chủ ---- */
async function loadDualLoopStats() {
  const fmt = (v) => `${Math.round(v).toLocaleString('vi-VN')}+`;
  try {
    const { stats } = await api('/api/tier2/overview');
    animateCount($('#lpLoopMeals'), stats?.mealsRescuedTier1 ?? 1420, fmt);
    animateCount($('#lpLoopFeed'), stats?.feedRecycledKgTier2 ?? 860, fmt);
  } catch {
    // Giữ số tĩnh trong HTML khi không tải được.
  }
}

/* ---- Thanh chuyển vai trò 1 chạm (nút Demo) ---- */
const DEMO_PASSWORD = 'loop2026'; // mật khẩu chung của tài khoản demo (đã dùng ở chip điền nhanh)
const DEMO_PERSONAS = {
  bakery: { label: '🥖 Chủ tiệm bánh Hải Châu', role: 'store', email: 'store2@loop.dn', portal: 'provider' },
  admin: { label: '🛡️ Admin LOOP Đà Nẵng', role: 'admin' },
  // Tài khoản riêng để không biến người mua mặc định (rescuer@loop.dn, tự đăng nhập khi mở trang) thành trang trại.
  farm: { label: '🚜 Chủ trang trại Hòa Vang', role: 'rescuer', email: 'rescuer2@loop.dn', portal: 'buyer' }
};
let personaBusy = false;

function syncPersonaActive() {
  let cur = '';
  try { cur = sessionStorage.getItem('loop_demo_persona') || ''; } catch {}
  $$('[data-demo-persona]').forEach((b) => {
    const on = b.dataset.demoPersona === cur && state.user?.role === DEMO_PERSONAS[cur]?.role;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-current', on ? 'true' : 'false');
  });
}

async function personaSession(p) {
  let data = null;
  if (p.email) {
    // Vai có tài khoản riêng (store2 = quán ở Hải Châu, rescuer2 = trang trại): đăng nhập bằng tài khoản demo, lỗi thì quay về demo-login theo vai.
    try { data = await api('/api/auth/login', { method: 'POST', body: { email: p.email, password: DEMO_PASSWORD, portal: p.portal } }); } catch { data = null; }
  }
  if (!data) data = await api('/api/auth/demo-login', { method: 'POST', body: { role: p.role } });
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem('loop_token', state.token);
  updateUserHeader();
  await loadFavoritesFromServer();
}

// Vai trang trại: bảo đảm tài khoản có hồ sơ KYB đã duyệt (nộp hồ sơ mẫu + Admin demo duyệt hộ, token Admin không lưu vào phiên).
async function ensureFarmKyb() {
  const ov = await api('/api/tier2/overview');
  const k = ov.kyb || { status: 'none' };
  if (k.status === 'approved') return k.profile;
  let profile = k.profile;
  if (k.status !== 'pending') {
    const res = await api('/api/kyb/apply', {
      method: 'POST',
      body: {
        farmName: 'Trang trại Heo Sinh Thái Hòa Vang',
        ownerName: state.user?.name || 'Chủ trại Hòa Vang',
        district: 'Hòa Vang',
        livestockKey: 'pig',
        herdSize: 104,
        dailyCapacityKg: kybDailyLimit('pig', 104),
        docImage: kybSampleDocDataUrl(),
        commitmentAccepted: true
      }
    });
    profile = res.profile;
  }
  const admRes = await fetch('/api/auth/demo-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'admin' }) });
  const adm = await admRes.json().catch(() => ({}));
  if (!admRes.ok || !adm.token) throw new Error(adm.error || 'Không mở được phiên Admin demo để duyệt KYB.');
  const rv = await fetch(`/api/admin/kyb/${encodeURIComponent(profile.id)}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adm.token}` },
    body: JSON.stringify({ decision: 'approved', note: 'Duyệt nhanh cho kịch bản demo.' })
  });
  const data = await rv.json().catch(() => ({}));
  if (!rv.ok) throw new Error(data.error || 'Không duyệt được hồ sơ KYB demo.');
  kybPushChatCard(data.profile);
  return data.profile;
}

function personaOpenBakeryTransfer() {
  const recycled = new Set(state.t2?.storeWallet?.recycledBoxIds || []);
  const boxes = [...(state.t2Boxes?.values() || [])].filter((b) => !recycled.has(b.id) && b.status !== 'removed');
  const pick = boxes.find((b) => b.category === 'Bakery Box') || boxes[0];
  if (!pick) {
    toast('Quán chưa còn gói nào để chuyển Tầng 2. Hãy đăng gói mới ở tab "Đăng gói".');
    return;
  }
  openTier2Modal(pick.id);
  $('#t2WeightInput').value = '15';
  const starch = $('#tier2TransferForm input[name="t2Category"][value="starch"]');
  if (starch) starch.checked = true;
  syncTier2Form();
}

async function runDemoPersona(key) {
  const p = DEMO_PERSONAS[key];
  if (!p || personaBusy) return;
  if (!state.demoAuthEnabled) { toast('Chế độ demo đang tắt ở môi trường này.', true); return; }
  personaBusy = true;
  const toggle = $('#demoFabToggle');
  const toggleText = toggle?.textContent;
  if (toggle) { toggle.disabled = true; toggle.textContent = '⏳ Đang đổi vai…'; }
  try {
    ['#tier2TransferModal', '#kybPortalModal', '#boxModal', '#cartDrawer', '#notifDrawer', '#authModal', '#storeDetailModal', '#contactSellerModal', '#sellerPhoneModal'].forEach((s) => $(s)?.classList.add('hidden'));
    closeAllCommunityModals();
    await personaSession(p);
    try { sessionStorage.setItem('loop_demo_persona', key); } catch {}
    if (key === 'bakery') {
      state.providerTab = 'boxes';
      try { window.history.pushState({ view: 'store' }, '', '/doi-tac'); } catch {}
      await switchView('store', { keepUrl: true });
      personaOpenBakeryTransfer();
      toast(`${p.label}: đã điền sẵn 15 kg bánh mì (Tinh bột), tick 2 cam kết rồi bấm Chuyển.`);
    } else if (key === 'admin') {
      state.adminTab = 'livestock';
      await switchView('admin');
      toast(`${p.label}: duyệt hồ sơ hộ chăn nuôi và gạt van điều tiết lô ở cột bên phải.`);
    } else {
      await loadCart();
      await ensureFarmKyb();
      tm.overview = null;
      await openTier2Market();
      toast(`${p.label}: huy hiệu KYB đã xác minh, chọn lô và bấm "Chốt Lô Nguyên Liệu".`);
    }
  } catch (err) {
    toast(err.message || 'Không chuyển được vai trò demo.', true);
  } finally {
    personaBusy = false;
    if (toggle) { toggle.disabled = false; toggle.textContent = toggleText || '🎬 Demo'; }
    syncPersonaActive();
  }
}

// Gắn 1 lần trong boot: chọn vai + mọi nút mở Sàn Gom Lô (`[data-t2-market-open]`, có cả nút vẽ động).
function bindTier2MarketGlobal() {
  $$('[data-demo-persona]').forEach((btn) => btn.addEventListener('click', () => {
    setDemoFabOpen(false);
    runDemoPersona(btn.dataset.demoPersona);
  }));
  $$('[data-demo-role]').forEach((btn) => btn.addEventListener('click', () => {
    try { sessionStorage.removeItem('loop_demo_persona'); } catch {}
    // demoLogin đưa về trang chủ của không gian nhưng không đổi URL → đồng bộ để F5 không mở lại trang cũ.
    const home = { rescuer: '/', store: '/doi-tac', admin: '/admin' }[btn.dataset.demoRole];
    if (home && window.location.pathname !== home) {
      try { window.history.pushState({}, '', home); } catch {}
    }
  }));
  $('#demoFabToggle')?.addEventListener('click', syncPersonaActive);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-t2-market-open]');
    if (!b) return;
    e.preventDefault();
    openTier2Market();
  });
}

/* ==== SPLASH MỞ MÀN (#loopSplash) ==== */
// Giữ nguyên khi chuột đứng yên; tắt khi chuột dịch >= 10px, chạm, cuộn, nhấn phím hoặc click.
// 1750ms đầu khóa tự tắt (5 bàn tay chụm vào giỏ trong ~1.65s); thao tác chủ động trong lúc khóa được dồn lại.
function initLoopSplash() {
  const el = document.getElementById('loopSplash');
  if (!el) return;
  const reduced = prefersReducedMotion();
  const MOVE_PX = 10;
  let armed = false;
  let queued = false;
  let leaving = false;
  let base = null;

  const onMove = (e) => {
    if (!armed) return;
    if (!base) { base = { x: e.clientX, y: e.clientY }; return; }
    if (Math.hypot(e.clientX - base.x, e.clientY - base.y) >= MOVE_PX) leave();
  };
  const onAction = () => { if (armed) leave(); else queued = true; };
  const onTouch = (e) => { if (e.cancelable) e.preventDefault(); onAction(); };
  const listeners = [
    [window, 'mousemove', onMove, { passive: true }],
    [window, 'wheel', onAction, { passive: true }],
    [window, 'keydown', onAction, false],
    [el, 'click', onAction, false],
    // Không passive: chặn click giả lập sau khi chạm, tránh bấm nhầm phần tử bên dưới.
    [el, 'touchstart', onTouch, { passive: false }]
  ];
  listeners.forEach(([t, type, fn, opt]) => t.addEventListener(type, fn, opt));

  function leave() {
    if (leaving) return;
    leaving = true;
    listeners.forEach(([t, type, fn, opt]) => t.removeEventListener(type, fn, opt));
    try { sessionStorage.setItem('loop_splash_seen', '1'); } catch { /* chế độ riêng tư: bỏ qua */ }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      el.remove();
    };
    el.addEventListener('transitionend', (e) => { if (e.target === el) finish(); });
    setTimeout(finish, 800);
    el.classList.add('is-leaving');
  }

  setTimeout(() => {
    armed = true;
    if (queued) leave();
  }, reduced ? 0 : 1750);
}

initLoopSplash();

(async function boot() {
  bindEvents();
  bindCartEvents();
  bindCategoryPanel();
  bindOrdersUI();
  bindChatEvents();
  bindHelpAndAdminEvents();
  bindCommunityEvents();
  bindKybGlobal();
  bindTier2MarketGlobal();
  await ensureSession();
  const target = getRouteTarget();
  if (target.type === 'product-detail') {
    await Promise.all([loadRescuerWorkspace(), loadCart()]);
    await openProductDetail(target.productId, { skipHistory: true });
  } else if (target.type === 'nav') {
    await Promise.all([loadNotifications(), loadCart()]);
    await navigateMainNav(target.nav, { skipHistory: true, noScroll: target.nav === 'home' });
    if (target.postId && state.activeView === 'community') await openCommunityPost(target.postId, { skipHistory: true });
  } else if (target.type === 'view') {
    await Promise.all([loadNotifications(), loadCart()]);
    if (target.adminTab) state.adminTab = target.adminTab;
    await switchView(target.view, { keepUrl: true });
  }
})();
