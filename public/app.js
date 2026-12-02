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
  userLocation: null,
  vnGeoPromise: null,
  vnMapLayers: null,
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
  chatDockOpen: false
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

// Chuyển cảnh tab/view: fade + trượt 6px trong 240ms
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
      updateUserHeader();
    } catch (err) {
      if (err.status === 401) {
        // Token hết hạn/không hợp lệ: về trạng thái khách
        state.token = '';
        state.user = null;
        localStorage.removeItem('loop_token');
        updateUserHeader();
      }
      // Lỗi mạng/máy chủ tạm thời: giữ nguyên token, không đăng xuất
    }
    return;
  }
  // Chưa có token: hiển thị trạng thái khách để người dùng thấy rõ nút Đăng nhập / Đăng ký trên góc phải
  state.user = null;
  updateUserHeader();
}

/* ---- Không gian theo vai trò: buyer (rescuer/khách) | provider (store) | admin ---- */
const SPACE_HOME_VIEW = { buyer: 'home', provider: 'store', admin: 'admin' };
// View mà mỗi không gian được phép mở (profile dùng chung)
const SPACE_VIEWS = {
  buyer: ['home', 'rescuer', 'product-detail'],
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
  $$('[data-admin-home]').forEach((b) => setActive(b, v === 'admin'));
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

// Sau khi đăng nhập/đăng ký: đưa người dùng vào đúng không gian theo role thật của tài khoản
async function enterSpaceAfterAuth(user, greeting) {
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
  } else {
    await loadPublicStats();
  }
}

async function demoLogin(role, switchTab = true) {
  if (!state.demoAuthEnabled) return;
  if (role === 'admin') {
    requireAdminLogin();
    return;
  }
  const data = await api('/api/auth/demo-login', {
    method: 'POST',
    body: { role }
  });
  state.token = data.token;
  state.user = data.user;
  localStorage.setItem('loop_token', state.token);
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
    contact_seller: 'nhắn tin trao đổi với người đăng',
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
  setAuthTab('login');
  if (['profile', 'store', 'admin'].includes(state.activeView)) {
    navigateMainNav('home');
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
  $$('#mainNav [data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === navKey));
}

async function navigateMainNav(navKey, opts = {}) {
  // Điều hướng công khai (Trang chủ/Cửa hàng/Giới thiệu) chỉ thuộc không gian Người mua
  if (currentSpace() !== 'buyer') {
    await goHome();
    return;
  }
  ['#cartDrawer', '#notifDrawer', '#smartMatchPanel', '#boxModal', '#storeDetailModal', '#contactSellerModal', '#legalModal', '#authModal'].forEach((sel) => {
    const el = $(sel);
    if (el) el.classList.add('hidden');
  });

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

  if (navKey === 'how-it-works') {
    requestAnimationFrame(() => $('#homeHowItWorks')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }));
  } else if (navKey === 'about') {
    requestAnimationFrame(() => $('#homeAbout')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' }));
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
  else setMainNavActive('');

  $$('.view-section').forEach((s) => s.classList.toggle('hidden', s.id !== `view-${view}`));
  if (view === 'store') switchProviderTab(state.providerTab || 'boxes');
  syncSpaceNav();
  animatePanel($(`#view-${view}`));

  if (view === 'home') {
    await Promise.all([loadPublicStats(), loadHomeShowcase()]);
  }
  if (view === 'rescuer') {
    if (!opts.preserveList) await loadRescuerWorkspace();
    setTimeout(() => {
      state.map?.invalidateSize();
      updateMapLabelsVisibility();
    }, 160);
  }
  if (view === 'store') await loadStoreWorkspace();
  if (view === 'admin') await loadAdminWorkspace();
  if (view === 'profile') await loadProfileWorkspace();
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
        if (bid) {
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
  { value: 'all', label: 'Tất cả Box', desc: 'Mọi gói đang mở bán gần bạn', img: 'box-cat-all.svg', tone: 'all' },
  { value: 'Noodle Box', label: 'Mỳ', desc: 'Mỳ trộn, bún, phở, hủ tiếu', img: 'box-cat-noodle.svg', tone: 'noodle' },
  { value: 'Lunch Box', label: 'Cơm', desc: 'Cơm văn phòng, bento, kimbap', img: 'box-cat-rice.svg', tone: 'rice' },
  { value: 'Cafe Box', label: 'Nước uống', desc: 'Trà sữa, cà phê, nước ép', img: 'box-cat-drink.svg', tone: 'drink' },
  { value: 'Bakery Box', label: 'Bánh ngọt', desc: 'Croissant, bánh mì, bánh kem', img: 'box-cat-bakery.svg', tone: 'bakery' },
  { value: 'Mixed Box', label: 'Box Tổng hợp', desc: 'Combo nhiều món bất ngờ', img: 'box-cat-mixed.svg', tone: 'mixed' },
  { value: 'Healthy Box', label: 'Healthy', desc: 'Salad, trái cây, món thanh đạm', img: 'box-cat-healthy.svg', tone: 'healthy' }
];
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
const catImgSrc = (c) => `/assets/${c.img}`;
let catPanelOpener = null;

function categoryCount(value) {
  const list = state.allBoxes || [];
  return value === 'all' ? list.length : list.filter((b) => b.category === value).length;
}

function updateCategoryUI() {
  const cur = catInfo($('#filterCategory').value) || BOX_CATEGORIES[0];
  $('#catTriggerIcon').src = catImgSrc(cur);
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
      <span class="cat-art"><img src="${catImgSrc(c)}" alt="" /></span>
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
      <button type="button" class="home-cat${c.value === selected ? ' is-selected' : ''}" role="listitem" data-home-cat="${esc(c.value)}" aria-pressed="${c.value === selected}">
        <span class="home-cat-art"><img src="${catImgSrc(c)}" alt="" /></span>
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
  vietnam: { bounds: VIETNAM_BOUNDS },
  danang: { center: [16.062, 108.205], zoom: 12 },
  hoang_sa: { center: [16.45, 111.95], zoom: 8 },
  truong_sa: { center: [9.95, 113.85], zoom: 7 },
  phu_quoc: { center: [10.25, 103.98], zoom: 10 },
  con_dao: { center: [8.69, 106.60], zoom: 11 },
  cat_ba: { center: [20.78, 107.03], zoom: 11 },
  ly_son: { center: [15.38, 109.12], zoom: 12 }
};

const VIETNAM_GEO_LABELS = [
  // Quần đảo & Đảo trọng điểm (ưu tiên cao)
  { id: 'hoang_sa', name: 'Quần đảo Hoàng Sa', sub: 'TP. Đà Nẵng', lat: 16.50, lng: 111.95, kind: 'archipelago', priority: 1, minZoom: 4, maxZoom: 8 },
  { id: 'truong_sa', name: 'Quần đảo Trường Sa', sub: 'Tỉnh Khánh Hòa', lat: 10.05, lng: 114.15, kind: 'archipelago', priority: 1, minZoom: 4, maxZoom: 7 },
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
  // Thành phố / Địa danh đất liền (ẩn khi zoom vào đường phố)
  { id: 'city_hn', name: 'Hà Nội', sub: 'Thủ đô', lat: 21.0285, lng: 105.8542, kind: 'city', priority: 2, minZoom: 5, maxZoom: 9 },
  { id: 'city_dn', name: 'Đà Nẵng', sub: 'Trung tâm LOOP', lat: 16.0544, lng: 108.2022, kind: 'city', priority: 2, minZoom: 5, maxZoom: 9 },
  { id: 'city_hcm', name: 'TP. Hồ Chí Minh', sub: '', lat: 10.7769, lng: 106.7009, kind: 'city', priority: 2, minZoom: 5, maxZoom: 9 },
  { id: 'city_ct', name: 'Cần Thơ', sub: '', lat: 10.0452, lng: 105.7469, kind: 'city', priority: 3, minZoom: 6, maxZoom: 9 },
  // Biển & Quốc gia láng giềng
  { id: 'sea_east', name: 'BIỂN ĐÔNG', sub: '', lat: 13.8, lng: 112.6, kind: 'sea', priority: 1, minZoom: 4, maxZoom: 8 },
  { id: 'sea_tonkin', name: 'Vịnh Bắc Bộ', sub: '', lat: 19.7, lng: 107.6, kind: 'sea', priority: 3, minZoom: 5, maxZoom: 8 },
  { id: 'sea_thailand', name: 'Vịnh Thái Lan', sub: '', lat: 9.2, lng: 102.2, kind: 'sea', priority: 3, minZoom: 5, maxZoom: 8 },
  { id: 'nb_chn', name: 'TRUNG QUỐC', sub: '', lat: 23.6, lng: 107.4, kind: 'country', priority: 3, minZoom: 4, maxZoom: 7 },
  { id: 'nb_lao', name: 'LÀO', sub: '', lat: 18.8, lng: 102.6, kind: 'country', priority: 3, minZoom: 4, maxZoom: 7 },
  { id: 'nb_khm', name: 'CAMPUCHIA', sub: '', lat: 12.6, lng: 104.9, kind: 'country', priority: 3, minZoom: 4, maxZoom: 7 }
];

function loadVietnamGeoData() {
  if (!state.vnGeoPromise) {
    state.vnGeoPromise = Promise.all([
      fetch('/data/region-neighbors.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('/data/vietnam-provinces.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('/data/vietnam-outline.geojson').then((r) => (r.ok ? r.json() : null)),
      fetch('/data/vietnam-borders.geojson').then((r) => (r.ok ? r.json() : null))
    ])
      .then(([neighbors, provinces, outline, borders]) => ({ neighbors, provinces, outline, borders }))
      .catch(() => null);
  }
  return state.vnGeoPromise;
}

function syncStreetUnderlayVisibility() {
  if (!state.map || !state.mapStreetLayer) return;
  const toggle = $('#mapStreetLayerToggle');
  const wantStreet = toggle ? toggle.checked : true;
  const z = state.map.getZoom();
  const shouldShow = wantStreet && z >= 10;
  if (shouldShow && !state.map.hasLayer(state.mapStreetLayer)) {
    state.mapStreetLayer.addTo(state.map);
  } else if (!shouldShow && state.map.hasLayer(state.mapStreetLayer)) {
    state.map.removeLayer(state.mapStreetLayer);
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

  const userLat = state.userLocation?.lat || state.smartProfile?.lat;
  const userLng = state.userLocation?.lng || state.smartProfile?.lng;
  const userLabel = state.userLocation?.label || state.smartProfile?.areaName || 'Vị trí của bạn';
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

function locateCurrentUser() {
  if (!navigator.geolocation) {
    toast('Trình duyệt của bạn không hỗ trợ định vị GPS.', true);
    return;
  }
  const btn = $('#mapLocateMeBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Đang định vị...';
  }
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      state.userLocation = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        label: 'Vị trí hiện tại của bạn (GPS)'
      };
      if (btn) {
        btn.disabled = false;
        btn.textContent = '📍 Vị trí tôi';
      }
      toast('Đã xác định vị trí hiện tại của bạn!');
      await loadStoresAndBoxes();
      if (state.map) {
        state.map.setView([state.userLocation.lat, state.userLocation.lng], 13, { animate: !prefersReducedMotion() });
      }
    },
    (err) => {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '📍 Vị trí tôi';
      }
      const msg = err.code === 1
        ? 'Bạn chưa cấp quyền truy cập vị trí. Hãy cho phép định vị để xem cửa hàng gần bạn.'
        : 'Không thể lấy vị trí hiện tại. Vui lòng thử lại sau.';
      toast(msg, true);
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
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
      minZoom: 4,
      maxZoom: 18,
      zoomControl: true,
      worldCopyJump: false,
      maxBounds: [[5.5, 101.0], [24.5, 118.5]],
      maxBoundsViscosity: 0.85
    });

    state.map.createPane('pane-tiles').style.zIndex = 150;
    state.map.createPane('pane-neighbors').style.zIndex = 210;
    state.map.createPane('pane-vietnam').style.zIndex = 230;
    state.map.createPane('pane-coastline').style.zIndex = 250;
    state.map.createPane('pane-borders').style.zIndex = 270;
    state.map.createPane('pane-labels').style.zIndex = 450;
    state.map.createPane('pane-stores').style.zIndex = 620;

    state.mapStreetLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png', {
      pane: 'pane-tiles',
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      opacity: 0.78,
      maxZoom: 18
    });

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

    // Mặc định cố định góc nhìn tại TP. Đà Nẵng, đồng thời vẫn tải đầy đủ lớp bản đồ Việt Nam & quần đảo Hoàng Sa, Trường Sa
    state.map.setView([16.062, 108.205], 12);
    state.mapInitialFitDone = true;

    const geo = await loadVietnamGeoData();
    if (geo && state.map) {
      if (geo.neighbors) {
        L.geoJSON(geo.neighbors, {
          pane: 'pane-neighbors',
          style: {
            color: '#cfc9bc',
            weight: 0.9,
            fillColor: '#ebe7de',
            fillOpacity: 0.82
          },
          onEachFeature: (feature, layer) => {
            if (feature.properties?.nameVi) {
              layer.bindTooltip(feature.properties.nameVi, { sticky: true, direction: 'center', className: 'vn-map-tooltip' });
            }
          }
        }).addTo(state.map);
      }

      if (geo.provinces) {
        L.geoJSON(geo.provinces, {
          pane: 'pane-vietnam',
          style: (feature) => {
            const isIslandGroup = Boolean(feature.properties?.isArchipelago);
            return isIslandGroup
              ? {
                  color: '#0f766e',
                  weight: 1.6,
                  fillColor: '#fde68a',
                  fillOpacity: 0.95
                }
              : {
                  color: '#88b89b',
                  weight: 0.85,
                  dashArray: '2 3',
                  fillColor: '#f1faf3',
                  fillOpacity: 0.95
                };
          },
          onEachFeature: (feature, layer) => {
            const label = feature.properties?.nameVi || feature.properties?.name;
            if (label) {
              layer.bindTooltip(label, { sticky: true, direction: 'top', className: 'vn-map-tooltip' });
            }
            if (!feature.properties?.isArchipelago) {
              layer.on({
                mouseover: (ev) => ev.target.setStyle({ fillColor: '#dcf4e4', weight: 1.3 }),
                mouseout: (ev) => ev.target.setStyle({ fillColor: '#f1faf3', weight: 0.85 })
              });
            }
          }
        }).addTo(state.map);
      }

      if (geo.outline) {
        L.geoJSON(geo.outline, {
          pane: 'pane-coastline',
          interactive: false,
          style: {
            color: '#0f766e',
            weight: 1.7,
            fill: false
          }
        }).addTo(state.map);
      }

      if (geo.borders) {
        // Viền nền sáng + nét đứt biên giới quốc gia trên đất liền
        L.geoJSON(geo.borders, {
          pane: 'pane-borders',
          interactive: false,
          style: { color: '#fff1f2', weight: 4.2, opacity: 0.9 }
        }).addTo(state.map);
        L.geoJSON(geo.borders, {
          pane: 'pane-borders',
          style: { color: '#9f1239', weight: 2.2, dashArray: '7 4', opacity: 0.95 },
          onEachFeature: (feature, layer) => {
            if (feature.properties?.labelVi) {
              layer.bindTooltip(feature.properties.labelVi, { sticky: true, className: 'vn-map-tooltip' });
            }
          }
        }).addTo(state.map);
      }

      // Nhãn địa danh, biển và đảo/quần đảo Việt Nam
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
    }
  }

  renderStoreMarkersOnMap(filtered);
  setTimeout(() => {
    state.map?.invalidateSize();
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
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager_nolabels/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO'
    }).addTo(m);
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
          <button type="button" class="btn btn-outline" id="pdContactBtn">
            💬 Liên hệ người đăng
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
        <button type="button" class="btn btn-primary btn-sm" id="pdSellerContactBtn">💬 Liên hệ người đăng</button>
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

  // Contact seller buttons -> open direct chat for this product
  $('#pdContactBtn')?.addEventListener('click', () => startProductChat(box));
  $('#pdSellerContactBtn')?.addEventListener('click', () => startProductChat(box));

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
  $('#orderSuccessViewBtn').addEventListener('click', () => {
    $('#orderSuccessModal').classList.add('hidden');
    switchRescuerTab('orders');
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

  // Store Boxes
  const boxesEl = $('#storeBoxesList');
  boxesEl.innerHTML =
    data.boxes.length === 0
      ? '<p class="muted small-note">Chưa đăng gói thực phẩm nào.</p>'
      : data.boxes
          .map(
            (b) => `
          <div class="compact-item">
            ${foodImg(b.imageUrl, b.category, b.title, 'compact-thumb')}
            <div style="flex:1">
              <strong>${esc(b.title)}</strong><br>
              <span class="muted">${esc(catLabel(b.category))} · ${fmtVnd(b.rescuePrice)} · Còn ${Math.min(b.quantityLeft, b.quantityTotal)}/${b.quantityTotal} · ${esc(b.pickupStart)}–${esc(b.pickupEnd)}</span>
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
  ['#cartDrawer', '#notifDrawer', '#authModal'].forEach((sel) => $(sel)?.classList.add('hidden'));
  const space = currentSpace();
  if (space === 'provider') {
    await goProviderTab('boxes');
    return;
  }
  if (space === 'admin') {
    if (state.activeView !== 'admin') await switchView('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
  if (p === '/cach-hoat-dong') return { type: 'nav', nav: 'how-it-works' };
  if (p === '/ve-chung-toi') return { type: 'nav', nav: 'about' };
  if (p === '/doi-tac' || p === '/store') return { type: 'view', view: 'store' };
  if (p === '/admin') return { type: 'view', view: 'admin' };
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
  } else if (target.type === 'nav') {
    navigateMainNav(target.nav, { skipHistory: true, noScroll: target.nav === 'home' });
  } else if (target.type === 'view') {
    switchView(target.view, { keepUrl: true });
  }
});

/* ==================== DIRECT CHAT (NGƯỜI CHO <-> NGƯỜI NHẬN) ==================== */
const CHAT_QUICK_REPLIES_RECEIVER = [
  { label: 'Xin chào, sản phẩm này còn không ạ?', text: 'Xin chào, sản phẩm này còn không ạ?' },
  { label: 'Tôi có thể nhận thực phẩm vào lúc nào?', text: 'Tôi có thể nhận thực phẩm vào lúc nào?' },
  { label: 'Bạn cho tôi xin địa chỉ nhận nhé!', text: 'Bạn cho tôi xin địa chỉ nhận nhé!' },
  { label: 'Tôi muốn đăng ký nhận sản phẩm này.', text: 'Tôi muốn đăng ký nhận sản phẩm này.' },
  { label: 'Cảm ơn bạn đã chia sẻ!', text: 'Cảm ơn bạn đã chia sẻ!' }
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
}

function syncChatDockAuthState() {
  const authed = Boolean(state.token && state.user);
  $('#chatDockGuest')?.classList.toggle('hidden', authed);
  $('#chatShell')?.classList.toggle('hidden', !authed);
  if (authed && state.chatDockOpen) {
    loadChatWorkspace();
  }
}

async function openChatDock(opts = {}) {
  $('#cartDrawer')?.classList.add('hidden');
  $('#notifDrawer')?.classList.add('hidden');
  $('#userDropdown')?.classList.add('hidden');
  state.chatDockOpen = true;
  $('#chatDockPanel')?.classList.remove('hidden');
  const fab = $('#chatDockFab');
  if (fab) fab.setAttribute('aria-expanded', 'true');
  if ($('#chatDockFabLabel')) $('#chatDockFabLabel').textContent = 'Thu gọn';

  const authed = Boolean(state.token && state.user);
  $('#chatDockGuest')?.classList.toggle('hidden', authed);
  $('#chatShell')?.classList.toggle('hidden', !authed);
  if (authed) {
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

function startChatRealtime() {
  if (!state.token || !state.user) return;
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
  if (!requireLoginForAction(Number(boxId), 1, 'contact_seller')) return;
  try {
    const { box } = await api(`/api/boxes/${Number(boxId)}`);
    await startProductChat(box);
  } catch (err) {
    toast(err.message || 'Không thể mở cuộc trò chuyện cho sản phẩm này.', true);
  }
}

async function startProductChat(box) {
  if (!box || !box.id) return;
  if (!requireLoginForAction(box.id, 1, 'contact_seller')) return;
  try {
    const data = await api('/api/chat/conversations/start', {
      method: 'POST',
      body: { boxId: box.id }
    });
    const conv = data.conversation;
    updateSingleConversationInState(conv);
    await openChatDock({ selectConvId: conv.id });
  } catch (err) {
    if (err.status === 401) {
      handleUnauthorizedSession('contact_seller', box.id, 1);
      return;
    }
    if (err.status === 400 && String(err.message || '').includes('chính mình')) {
      toast('Bạn là người đăng sản phẩm này. Mở hộp thư để trả lời người nhận!');
      await openChatDock();
      return;
    }
    toast(err.message || 'Không thể bắt đầu cuộc trò chuyện.', true);
  }
}

async function loadChatWorkspace(opts = {}) {
  if (!state.token || !state.user) return;
  startChatRealtime();
  await loadChatConversations(true);

  const targetId = opts.selectConvId
    ? Number(opts.selectConvId)
    : (state.activeChatId && state.chatConversations.some((c) => Number(c.id) === Number(state.activeChatId)))
      ? Number(state.activeChatId)
      : (state.chatConversations[0] ? Number(state.chatConversations[0].id) : null);

  if (targetId) {
    await openChatConversation(targetId);
  } else {
    state.activeChatId = null;
    $('#chatNoThread')?.classList.remove('hidden');
    $('#chatActiveThread')?.classList.add('hidden');
    $('#chatShell')?.classList.remove('is-thread-open');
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
          <div class="chat-conv-product">📦 ${esc(product.title || 'Sản phẩm LOOP')}</div>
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
  const roleLabel = conv.viewerRoleInChat === 'giver' ? 'Người nhận' : 'Người cho · Cửa hàng';
  if ($('#chatPeerRoleBadge')) $('#chatPeerRoleBadge').textContent = roleLabel;
  const presEl = $('#chatPeerPresence');
  if (presEl) {
    presEl.textContent = peer.presenceLabel || 'Ngoại tuyến';
    presEl.classList.toggle('is-online', Boolean(peer.isOnline));
  }

  const callBtn = $('#chatCallPeerBtn');
  const phone = peer.phone || store.phone || '';
  if (callBtn) {
    if (phone && !peer.isUnavailable) {
      callBtn.classList.remove('hidden');
      callBtn.onclick = () => { window.location.href = `tel:${phone}`; };
      callBtn.textContent = `📞 ${phone}`;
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
  if (prodEl) {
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

  $('#storeChatInboxBtn')?.addEventListener('click', () => openChatDock());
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

(async function boot() {
  bindEvents();
  bindCartEvents();
  bindCategoryPanel();
  bindOrdersUI();
  bindChatEvents();
  await ensureSession();
  const target = getRouteTarget();
  if (target.type === 'product-detail') {
    await Promise.all([loadRescuerWorkspace(), loadCart()]);
    await openProductDetail(target.productId, { skipHistory: true });
  } else if (target.type === 'nav') {
    await Promise.all([loadNotifications(), loadCart()]);
    await navigateMainNav(target.nav, { skipHistory: true, noScroll: target.nav === 'home' });
  } else if (target.type === 'view') {
    await Promise.all([loadNotifications(), loadCart()]);
    await switchView(target.view, { keepUrl: true });
  }
})();
