const state = {
  token: localStorage.getItem('loop_token') || '',
  user: null,
  demoAuthEnabled: true,
  regPhoneCountry: 'VN',
  activeView: 'rescuer',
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
  homeBoxes: null,
  favorites: loadFavorites(), // Set boxId, lưu ở localStorage['loop_favorites']
  favOnly: false,
  spinning: false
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

/* ==================== YÊU THÍCH (localStorage) ==================== */
function loadFavorites() {
  try {
    const arr = JSON.parse(localStorage.getItem('loop_favorites') || '[]');
    return new Set(Array.isArray(arr) ? arr.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []);
  } catch {
    return new Set();
  }
}

function saveFavorites() {
  try {
    localStorage.setItem('loop_favorites', JSON.stringify([...state.favorites]));
  } catch {}
}

function updateFavChip() {
  const chip = $('#favFilterChip');
  if (!chip) return;
  chip.setAttribute('aria-pressed', String(state.favOnly));
  $('#favChipCount').textContent = state.favorites.size;
}

function toggleFavorite(boxId, btn) {
  const isFav = !state.favorites.has(boxId);
  if (isFav) state.favorites.add(boxId);
  else state.favorites.delete(boxId);
  saveFavorites();
  updateFavChip();
  if (btn) {
    btn.classList.toggle('is-fav', isFav);
    btn.setAttribute('aria-pressed', String(isFav));
    btn.setAttribute('aria-label', isFav ? 'Bỏ thích Box này' : 'Thả tim Box này');
    if (isFav) replayAnimation(btn, 'pop');
  }
  // Đang lọc "Đã thích" mà bỏ tim thì thẻ đó phải biến khỏi danh sách
  if (state.favOnly && !isFav) {
    applyClientBoxFilters();
    renderBoxes();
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
  // Chưa có token: vào chế độ demo người mua nếu demo bật
  if (state.demoAuthEnabled) {
    await demoLogin('rescuer', false);
  } else {
    state.user = null;
    updateUserHeader();
  }
}

/* ---- Không gian theo vai trò: buyer (rescuer/khách) | provider (store) | admin ---- */
const SPACE_HOME_VIEW = { buyer: 'rescuer', provider: 'store', admin: 'admin' };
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

function openAuthModal({ tab = 'login', portal } = {}) {
  setAuthTab(tab);
  setAuthPortal(portal || currentSpace());
  $('#authModal')?.classList.remove('hidden');
}

function requireAdminLogin() {
  toast('Chỉ tài khoản Quản trị viên mới có quyền truy cập khu vực này. Vui lòng đăng nhập bằng tài khoản Admin.', true);
  openAuthModal({ tab: 'login', portal: 'admin' });
}

// Sau khi đăng nhập/đăng ký: đưa người dùng vào đúng không gian theo role thật của tài khoản
async function enterSpaceAfterAuth(user, greeting) {
  const space = roleToSpace(user.role);
  const wanted = state.authPortal || 'buyer';
  if (wanted !== space) {
    toast(`Tài khoản này là ${ROLE_LABEL[user.role] || user.role}. Đã đưa bạn vào ${SPACE_LABEL[space]}.`);
  } else {
    toast(`${greeting} Chào mừng vào ${SPACE_LABEL[space]}.`);
  }
  await switchView(SPACE_HOME_VIEW[space]);
  await loadCart();
  await restorePendingPurchaseAction();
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

function requireLoginForAction(productId, quantity, action) {
  if (state.token && state.user) return true;
  state.pendingPurchaseAction = { productId, quantity, action };
  $('#boxModal').classList.add('hidden');
  openAuthModal({ tab: 'login', portal: 'buyer' });
  toast('Vui lòng đăng nhập để tiếp tục mua hàng.');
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
    const { box } = await api(`/api/boxes/${productId}`);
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
      await openBoxModal(box.id, { initialQty: quantity, showBuyNow: true });
      toast('Đã khôi phục thao tác mua. Vui lòng kiểm tra và xác nhận đặt hàng.');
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
  const authBtn = $('#authModalBtn');
  const dropdownEl = $('#userDropdown');
  const currentBar = $('#authCurrentBar');
  const currentText = $('#authCurrentUserText');
  if (!state.user) {
    $('#userNameLabel').textContent = 'Chưa đăng nhập';
    renderAvatarEl(avatarEl, null, '?');
    if (caretEl) caretEl.classList.add('hidden');
    if (authBtn) authBtn.classList.remove('hidden');
    if (dropdownEl) dropdownEl.classList.add('hidden');
    if (currentBar) currentBar.classList.add('hidden');
    return;
  }
  const roleLabel = ROLE_LABEL[state.user.role] || state.user.role;
  $('#userNameLabel').textContent = `${state.user.name} (${roleLabel})`;
  renderAvatarEl(avatarEl, state.user, 'L');
  if (caretEl) caretEl.classList.remove('hidden');
  if (authBtn) authBtn.classList.add('hidden');
  if ($('#userDropdownName')) $('#userDropdownName').textContent = state.user.name;
  if ($('#userDropdownEmail')) $('#userDropdownEmail').textContent = state.user.email;
  if ($('#userDropdownRole')) $('#userDropdownRole').textContent = roleLabel;
  if (currentBar && currentText) {
    currentBar.classList.remove('hidden');
    currentText.textContent = `${state.user.name} · ${state.user.email} (${roleLabel})`;
  }
}

function logoutUser() {
  state.token = '';
  state.user = null;
  state.notifications = [];
  state.pendingPurchaseAction = null;
  state.cart = { items: [], selectedTotal: 0, selectedSaved: 0, count: 0 };
  localStorage.removeItem('loop_token');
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
  // Đăng xuất luôn quay về không gian Người mua (khách vãng lai)
  if (state.activeView !== 'rescuer') {
    switchView('rescuer');
  } else {
    syncSpaceNav();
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

async function switchView(view) {
  applyRoleSpace();
  const space = currentSpace();
  const home = SPACE_HOME_VIEW[space];
  // Mỗi vai trò chỉ thấy không gian của mình (+ hồ sơ cá nhân)
  if (view !== 'profile' && view !== home) {
    if (view === 'admin') {
      requireAdminLogin();
      return;
    }
    if (view === 'store' && space === 'buyer') {
      toast('Kênh Đối tác Cửa hàng chỉ dành cho tài khoản Cửa hàng. Vui lòng đăng nhập hoặc đăng ký tài khoản Đối tác.');
      openAuthModal({ tab: 'login', portal: 'provider' });
      return;
    }
    view = home;
  }
  state.activeView = view;
  $$('.view-section').forEach((s) => s.classList.toggle('hidden', s.id !== `view-${view}`));
  if (view === 'store') switchProviderTab(state.providerTab || 'boxes');
  syncSpaceNav();
  animatePanel($(`#view-${view}`));

  if (view === 'rescuer') await loadRescuerWorkspace();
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
  try {
    const { stats } = await api('/api/public/stats');
    // Đếm tăng mượt trong 800ms (lần đầu từ 0, các lần sau từ số đang hiển thị)
    animateCount($('#statRescuedBoxes'), stats.rescuedBoxes, (v) => String(v));
    animateCount($('#statRescuedKg'), stats.rescuedKg, (v) => `${v} kg`);
    animateCount($('#statSavedVnd'), stats.savedVnd, (v) => fmtVnd(Math.round(v)));
    animateCount($('#statActiveStores'), stats.activeStores, (v) => String(v));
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

  const [boxesRes, storesRes] = await Promise.all([
    api(`/api/boxes?${params.toString()}`),
    api(`/api/stores?lat=${state.smartProfile?.lat || 16.0738}&lng=${state.smartProfile?.lng || 108.1499}`)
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
  return `
    <article class="home-product">
      <div class="home-product-media">
        ${foodImg(b.imageUrl, b.category, b.title)}
        <span class="home-status is-${status.tone}">${esc(status.text)}</span>
      </div>
      <div class="home-product-body">
        <h3>${esc(b.title)}</h3>
        <p class="home-product-meta"><span>Số lượng</span> Còn ${qty}${total ? `/${total}` : ''}</p>
        <p class="home-product-meta"><span>Địa điểm</span> ${esc(place || b.storeAddress || 'Đà Nẵng')}</p>
        ${b.storeAddress ? `<p class="home-product-addr">${esc(b.storeAddress)}</p>` : ''}
        ${posted ? `<p class="home-product-meta"><span>Đăng</span> ${esc(posted)}</p>` : ''}
        <button type="button" class="btn btn-primary btn-sm" data-home-open="${Number(b.id)}">Xem chi tiết</button>
      </div>
    </article>`;
}

function renderHomeNewest(boxes) {
  const grid = $('#homeNewestGrid');
  if (!grid) return;
  const newest = sortBoxesByNewest(boxes).slice(0, 8);
  if (newest.length === 0) {
    grid.innerHTML = `<div class="home-state">Chưa có sản phẩm nào đang mở bán. Khi cửa hàng đăng gói mới, danh sách sẽ hiện tại đây.</div>`;
    return;
  }
  grid.innerHTML = newest.map(homeProductCard).join('');
}

function renderHomeCoffee(boxes) {
  const host = $('#homeCoffeeProducts');
  const countEl = $('#homeCoffeeCount');
  const cafe = sortBoxesByNewest((boxes || []).filter((b) => b.category === 'Cafe Box'));
  if (countEl) {
    countEl.textContent = cafe.length
      ? `${cafe.length} Box cà phê đang mở bán`
      : 'Chưa có Box cà phê đang mở bán';
  }
  if (!host) return;
  if (cafe.length === 0) {
    host.innerHTML = `<p class="home-state">Hiện chưa có Box cà phê nào đang mở. Nút khám phá vẫn mở đúng danh mục cà phê trên danh sách.</p>`;
    return;
  }
  host.innerHTML = cafe.slice(0, 3).map(homeProductCard).join('');
}

let homeShowcaseReq = 0;
async function loadHomeShowcase() {
  const req = ++homeShowcaseReq;
  const grid = $('#homeNewestGrid');
  const coffee = $('#homeCoffeeProducts');
  if (grid) grid.innerHTML = `<div class="home-state" role="status">Đang tải sản phẩm mới...</div>`;
  if (coffee) coffee.innerHTML = `<p class="home-state" role="status">Đang tải Box cà phê...</p>`;
  renderHomeCategories();
  try {
    const data = await api('/api/boxes');
    if (req !== homeShowcaseReq) return;
    state.homeBoxes = Array.isArray(data?.boxes) ? data.boxes : [];
    renderHomeCategories();
    renderHomeNewest(state.homeBoxes);
    renderHomeCoffee(state.homeBoxes);
  } catch (err) {
    if (req !== homeShowcaseReq) return;
    const message = err?.message || 'Không kết nối được máy chủ.';
    if (grid) {
      grid.innerHTML = `<div class="home-state is-error" role="alert"><p>Không tải được sản phẩm mới. ${esc(message)}</p><button type="button" class="btn btn-outline btn-sm" data-home-retry>Thử lại</button></div>`;
    }
    if (coffee) {
      coffee.innerHTML = `<p class="home-state is-error" role="alert">Không tải được Box cà phê. ${esc(message)}</p>`;
    }
    const countEl = $('#homeCoffeeCount');
    if (countEl) countEl.textContent = 'Chưa tải được số Box cà phê';
  }
}

async function goToFoodList({ category } = {}) {
  if (state.activeView !== 'rescuer') await switchView('rescuer');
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

// Lọc phía client: loại Box và chip "❤️ Đã thích"
function applyClientBoxFilters(cat = $('#filterCategory').value) {
  let list = state.allBoxes || [];
  if (cat !== 'all') list = list.filter((b) => b.category === cat);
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
  if (cat !== 'all') chips.push(catLabel(cat));
  if (dist !== 'all') chips.push(`Q. ${dist}`);
  if (maxPrice) chips.push(`≤ ${fmtVnd(Number(maxPrice))}`);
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
      const fav = state.favorites.has(Number(b.id));
      return `
      <article class="box-card${low ? ' is-low' : ''}" data-box-id="${b.id}">
        <div class="box-img-wrap">
          ${foodImg(b.imageUrl, b.category, b.title)}
          <div class="box-badges">
            <button type="button" class="fav-btn${fav ? ' is-fav' : ''}" data-fav-box="${b.id}" aria-pressed="${fav}" aria-label="${fav ? 'Bỏ thích Box này' : 'Thả tim Box này'}">♥</button>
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
            <span class="price-now">${fmtVnd(b.rescuePrice)}</span>
            <span class="price-orig">${fmtVnd(b.originalPrice)}</span>
          </div>
          <button class="btn btn-primary btn-sm btn-pill" data-open-box="${b.id}">Xem &amp; Đặt giữ</button>
        </footer>
      </article>`;
    })
    .join('');

  $$('[data-open-box]').forEach((btn) => {
    btn.addEventListener('click', () => openBoxModal(Number(btn.dataset.openBox)));
  });
  $$('#boxesGrid [data-fav-box]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation(); // không mở modal chi tiết gói
      toggleFavorite(Number(btn.dataset.favBox), btn);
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
  await openBoxModal(selectedBox.id);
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

async function openBoxModal(boxId, opts = {}) {
  try {
    const { box } = await api(`/api/boxes/${boxId}`);
    const breakdown = box.matchBreakdown || {};
    const body = $('#boxModalBody');
    body.innerHTML = `
      <div class="modal-hero-img">
        ${foodImg(box.imageUrl, box.category, box.title)}
        <span class="discount-tag">-${Math.round((1 - box.rescuePrice / box.originalPrice) * 100)}%</span>
      </div>
      <div style="margin-top:12px">
        <span class="pill-green">${esc(catLabel(box.category))} · ${box.matchScore ?? 85}% Smart Match</span>
        <h2 style="margin:4px 0">${esc(box.title)}</h2>
        <p class="muted" style="margin:0 0 10px">🏪 <strong>${esc(box.storeName)}</strong> — ${esc(box.storeAddress)} (${box.distanceKm} km)</p>
        <p>${esc(box.description)}</p>
        <div class="modal-price-row">
          <span class="price-now">${fmtVnd(box.rescuePrice)}</span>
          <span class="price-orig">${fmtVnd(box.originalPrice)}</span>
          <span class="muted small-note">· Còn ${box.quantityLeft}/${box.quantityTotal} gói</span>
        </div>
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

        <!-- ===== CHỌN SỐ LƯỢNG + THANH TOÁN ===== -->
        <div class="modal-qty-row" style="margin-top:14px">
          <label style="font-size:0.9rem;font-weight:600">Số lượng gói
            <span class="muted" style="font-weight:400">(còn ${box.quantityLeft})</span>
          </label>
          <div class="qty-control">
            <button type="button" class="qty-btn" id="qtyDecBtn">−</button>
            <input type="number" id="orderQty" min="1" max="${box.quantityLeft}" value="1" />
            <button type="button" class="qty-btn" id="qtyIncBtn">+</button>
          </div>
        </div>

        <!-- Giá hiển thị động -->
        <div class="modal-price-block">
          <span class="price-now" id="modalTotalPrice">${fmtVnd(box.rescuePrice)}</span>
          <span class="price-orig">${fmtVnd(box.originalPrice)}</span>
          <span class="discount-tag">-${Math.round((1 - box.rescuePrice / box.originalPrice) * 100)}%</span>
          <span class="small-note muted" id="modalSavedLabel"> · Tiết kiệm ${fmtVnd(box.originalPrice - box.rescuePrice)}/gói</span>
        </div>

        <!-- Thanh toán (chỉ hiện khi Mua ngay) -->
        <div id="modalPayBlock" class="modal-pay-block hidden">
          <label style="font-size:0.88rem;font-weight:600;display:block;margin-bottom:4px">Phương thức thanh toán</label>
          <select id="orderPay" class="cart-pay-select">
            <option value="momo">💜 Ví MoMo (Mô phỏng)</option>
            <option value="vnpay">🔵 VNPay QR (Mô phỏng)</option>
            <option value="cash">💵 Tiền mặt tại quầy</option>
          </select>
        </div>

        <!-- 2 nút hành động -->
        <div class="modal-action-btns">
          <button class="btn btn-secondary btn-action" id="modalAddCartBtn">
            🛒 Thêm vào giỏ
          </button>
          <button class="btn btn-primary btn-action" id="modalBuyNowBtn">
            ⚡ Mua ngay
          </button>
        </div>

        <!-- Form ẩn để submit Mua ngay -->
        <form id="checkoutForm" style="display:none"></form>
      </div>`;

    // ── Điều chỉnh số lượng ─────────────────────────────────────────────────
    const qtyInput = $('#orderQty');
    if (opts.initialQty) {
      qtyInput.value = Math.max(1, Math.min(Number(opts.initialQty) || 1, box.quantityLeft));
    }
    function updateModalPrice() {
      const q = Math.max(1, Math.min(Number(qtyInput.value) || 1, box.quantityLeft));
      qtyInput.value = q;
      $('#modalTotalPrice').textContent = fmtVnd(box.rescuePrice * q);
      $('#modalSavedLabel').textContent = ` · Tiết kiệm ${fmtVnd((box.originalPrice - box.rescuePrice) * q)}`;
    }
    updateModalPrice();
    $('#qtyDecBtn').addEventListener('click', () => { qtyInput.value = Math.max(1, Number(qtyInput.value) - 1); updateModalPrice(); });
    $('#qtyIncBtn').addEventListener('click', () => { qtyInput.value = Math.min(box.quantityLeft, Number(qtyInput.value) + 1); updateModalPrice(); });
    qtyInput.addEventListener('input', updateModalPrice);

    // ── Thêm vào giỏ hàng ──────────────────────────────────────────────────
    $('#modalAddCartBtn').addEventListener('click', async () => {
      const qty = Math.max(1, Number(qtyInput.value) || 1);
      if (!requireLoginForAction(box.id, qty, 'add_to_cart')) return;
      try {
        await api('/api/cart/add', { method: 'POST', body: { boxId: box.id, quantity: qty } });
        toast(`🛒 Đã thêm "${box.title}" vào giỏ hàng!`);
        $('#boxModal').classList.add('hidden');
        bumpCartIcon();
        await loadCart();
      } catch (err) {
        toast(err.message, true);
      }
    });

    // ── Mua ngay ───────────────────────────────────────────────────────────
    let buyNowMode = Boolean(opts.showBuyNow);
    let buyNowIdemKey = null;
    let buyNowSig = '';
    if (buyNowMode) {
      $('#modalPayBlock').classList.remove('hidden');
      $('#modalBuyNowBtn').textContent = '✅ Xác nhận đặt & Nhận mã QR';
    }
    $('#modalBuyNowBtn').addEventListener('click', async () => {
      const qty = Math.max(1, Number(qtyInput.value) || 1);
      if (!requireLoginForAction(box.id, qty, 'buy_now')) return;
      if (!buyNowMode) {
        // Lần đầu bấm: hiện ô thanh toán
        buyNowMode = true;
        $('#modalPayBlock').classList.remove('hidden');
        $('#modalBuyNowBtn').textContent = '✅ Xác nhận đặt & Nhận mã QR';
        return;
      }
      // Lần hai bấm: đặt hàng
      try {
        const paymentMethod = $('#orderPay').value;
        const sig = `${box.id}:${qty}:${paymentMethod}`;
        if (!buyNowIdemKey || buyNowSig !== sig) {
          buyNowIdemKey = createIdempotencyKey();
          buyNowSig = sig;
        }
        const { order } = await api('/api/orders', {
          method: 'POST',
          headers: { 'Idempotency-Key': buyNowIdemKey },
          body: { boxId: box.id, quantity: qty, paymentMethod }
        });
        buyNowIdemKey = null;
        $('#boxModal').classList.add('hidden');
        await loadRescuerWorkspace();
        await showOrderSuccessModal([order]);
      } catch (err) {
        toast(err.message, true);
      }
    });

    $('#boxModal').classList.remove('hidden');
  } catch (err) {
    toast(err.message, true);
  }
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
              <span class="muted">${esc(catLabel(b.category))} · ${fmtVnd(b.rescuePrice)} · Còn ${b.quantityLeft}/${b.quantityTotal} · ${esc(b.pickupStart)}–${esc(b.pickupEnd)}</span>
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

async function goHome() {
  ['#cartDrawer', '#notifDrawer', '#smartMatchPanel', '#boxModal', '#authModal'].forEach((sel) => {
    const el = $(sel);
    if (el) el.classList.add('hidden');
  });

  // Trang chủ của mỗi vai trò là không gian riêng của vai trò đó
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

  if (state.activeView !== 'rescuer') {
    await switchView('rescuer');
  }
  switchRescuerTab('explore');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==================== EVENT WIRING ==================== */
function bindEvents() {
  $('#brandHome').addEventListener('click', goHome);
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

  $('#findFoodNowBtn').addEventListener('click', () => goToFoodList());
  $('#homeSeeAllBtn').addEventListener('click', () => goToFoodList({ category: 'all' }));
  $('#exploreCoffeeBtn').addEventListener('click', () => goToFoodList({ category: 'Cafe Box' }));
  $('#homeCatGrid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-home-cat]');
    if (!card) return;
    goToFoodList({ category: card.dataset.homeCat });
  });
  document.querySelector('.home-landing')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-home-retry]')) {
      loadHomeShowcase();
      return;
    }
    const openBtn = e.target.closest('[data-home-open]');
    if (openBtn) openBoxModal(Number(openBtn.dataset.homeOpen));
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
  $('#mysterySpinBtn').addEventListener('click', mysterySpin);
  $('#favFilterChip').addEventListener('click', () => {
    state.favOnly = !state.favOnly;
    applyClientBoxFilters();
    renderBoxes();
  });
  updateFavChip();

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
  $('#authModalBtn').addEventListener('click', () => openAuthModal({ tab: 'login', portal: 'buyer' }));
  $('#closeAuthModalBtn').addEventListener('click', () => $('#authModal').classList.add('hidden'));
  $('#authModal').addEventListener('click', (e) => {
    if (e.target === $('#authModal')) $('#authModal').classList.add('hidden');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $('#authModal').classList.add('hidden');
      $('#boxModal').classList.add('hidden');
      $('#cartDrawer').classList.add('hidden');
      $('#notifDrawer').classList.add('hidden');
      $('#userDropdown')?.classList.add('hidden');
      $('#phoneCountryMenu')?.classList.add('hidden');
    }
  });

  // Header user pill & dropdown
  $('#userPill')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!state.user) {
      openAuthModal({ tab: 'login', portal: 'buyer' });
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
      await switchView(btn.dataset.userView);
    });
  });

  $('#headerAccountBtn')?.addEventListener('click', () => {
    $('#userDropdown')?.classList.add('hidden');
    $('#userPill')?.setAttribute('aria-expanded', 'false');
    openAuthModal({ tab: 'login' });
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

  $('#regPassword').addEventListener('input', (e) => evaluatePasswordStrength(e.target.value));
  initPhoneCountrySelector();
  $('#regPhone')?.addEventListener('input', () => validateRegisterPhoneInstant(false));
  $('#regPhone')?.addEventListener('blur', () => validateRegisterPhoneInstant(true));

  $('#logoutBtn').addEventListener('click', () => {
    logoutUser();
  });

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showAuthError('');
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
      await enterSpaceAfterAuth(data.user, `Xin chào ${data.user.name}!`);
    } catch (err) {
      showAuthError(err.message);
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
      openAuthModal({ tab: 'login', portal: 'buyer' });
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

/* ==================== BOOT ==================== */
(async function boot() {
  bindEvents();
  bindCartEvents();
  bindCategoryPanel();
  bindOrdersUI();
  await ensureSession();
  applyRoleSpace();
  // Mở đúng không gian theo vai trò của phiên hiện tại (Người mua / Đối tác Cửa hàng / Quản trị)
  await switchView(SPACE_HOME_VIEW[currentSpace()]);
  await loadCart(); // Load giỏ hàng lúc khởi động để hiển thị badge
})();
