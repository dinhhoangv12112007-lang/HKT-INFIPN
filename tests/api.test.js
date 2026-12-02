import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

const tmpDb = path.join(os.tmpdir(), `loop-test-${Date.now()}.db`);
process.env.DB_PATH = tmpDb;
// Disable external network latency during deterministic unit/integration tests
process.env.SYNAPSEONE_API_KEY = '';

const { createApp } = await import('../server/app.js');

let server;
let baseUrl;

before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  try { fs.unlinkSync(tmpDb); } catch {}
});

async function req(urlPath, { method = 'GET', token, body, headers: extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('Full LOOP Đà Nẵng end-to-end flow: AI Post -> Smart Match -> Order QR -> Pickup -> Impact & BI', async () => {
  // 1. Health & public stats
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');

  // 2. Demo logins
  const rescuerLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'rescuer' } });
  const storeLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'store' } });
  const demoAdmin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'admin' } });
  assert.equal(demoAdmin.status, 403);
  const adminLogin = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@loop.dn', password: 'loop2026' } });
  assert.equal(rescuerLogin.status, 200);
  assert.equal(storeLogin.status, 200);
  assert.equal(adminLogin.status, 200);

  const rescuerToken = rescuerLogin.data.token;
  const storeToken = storeLogin.data.token;
  const adminToken = adminLogin.data.token;

  // 3. Initial impact baseline
  const impactBefore = await req('/api/impact/me', { token: rescuerToken });
  assert.equal(impactBefore.status, 200);
  const initialBoxes = impactBefore.data.impact.boxesRescued;
  assert.ok(initialBoxes >= 1);

  // 4. Smart Match profile update near ĐH Bách Khoa (Liên Chiểu)
  const smUpdate = await req('/api/smart-match/profile', {
    method: 'PUT',
    token: rescuerToken,
    body: {
      budgetVnd: 45000,
      areaName: 'Gần ĐH Bách Khoa — Liên Chiểu',
      lat: 16.0738,
      lng: 108.1499,
      maxDistanceKm: 4,
      pickupStart: '17:00',
      pickupEnd: '20:30',
      preferredCategories: ['Bakery Box'],
      excludedKeywords: [],
      dietaryTags: []
    }
  });
  assert.equal(smUpdate.status, 200);
  assert.ok(smUpdate.data.recommendations.length > 0);
  assert.ok(smUpdate.data.recommendations[0].matchScore >= 70);

  // 5. Cơ chế 1 — LOOP AI generates draft Surprise Box
  const aiGen = await req('/api/store/ai-generate', {
    method: 'POST',
    token: storeToken,
    body: {
      storeId: 1,
      hintText: '10 bánh croissant bơ và bánh mì bơ tỏi nướng sáng nay',
      originalPrice: 100000,
      quantity: 3
    }
  });
  assert.equal(aiGen.status, 200);
  assert.equal(aiGen.data.suggestion.category, 'Bakery Box');
  assert.ok(aiGen.data.suggestion.safetyNotice.includes('bắt buộc'));
  assert.ok(aiGen.data.suggestion.missingFields.length > 0);

  // 6. Store confirms safety info and publishes box -> triggers Smart Match alerts
  const published = await req('/api/store/boxes', {
    method: 'POST',
    token: storeToken,
    body: {
      storeId: 1,
      title: 'Test Bakery Surprise Box Hòa Khánh',
      category: 'Bakery Box',
      description: 'Bánh ngọt tươi cuối ngày tại Liên Chiểu',
      originalPrice: 100000,
      rescuePrice: 35000,
      quantityTotal: 3,
      weightKg: 0.7,
      pickupStart: '17:30',
      pickupEnd: '20:00',
      expiryNote: 'Dùng trong 12 giờ',
      storageCondition: 'Thoáng mát',
      allergens: 'Bột mì, Sữa',
      aiGenerated: true
    }
  });
  assert.equal(published.status, 201);
  assert.ok(published.data.matchedUsersCount >= 1);
  const newBoxId = published.data.box.id;

  // 7. Rescuer places order and gets QR code
  const orderRes = await req('/api/orders', {
    method: 'POST',
    token: rescuerToken,
    body: { boxId: newBoxId, quantity: 1, paymentMethod: 'momo' }
  });
  assert.equal(orderRes.status, 201);
  assert.ok(orderRes.data.order.qrDataUrl.startsWith('data:image/png;base64,'));
  const qrToken = orderRes.data.order.qrToken;

  // 8. Store verifies QR pickup -> completes order
  const verifyRes = await req('/api/store/orders/verify-qr', {
    method: 'POST',
    token: storeToken,
    body: { code: qrToken }
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.order.status, 'picked_up');

  // 9. Rescuer Impact increases by 1
  const impactAfter = await req('/api/impact/me', { token: rescuerToken });
  assert.equal(impactAfter.data.impact.boxesRescued, initialBoxes + 1);

  // 10. Business Intelligence & Admin overview
  const biRes = await req('/api/store/bi/assistant', {
    method: 'POST',
    token: storeToken,
    body: { storeId: 1, question: 'Khung giờ nào bán tốt nhất?' }
  });
  assert.equal(biRes.status, 200);
  assert.ok(biRes.data.metrics.soldUnits > 0);
  assert.ok(biRes.data.analysis.insights.length > 0);

  const adminOverview = await req('/api/admin/overview', { token: adminToken });
  assert.equal(adminOverview.status, 200);
  assert.ok(adminOverview.data.totals.verifiedStores >= 6);
});

test('Auth register & login flow with district, phone, and duplicate/invalid checks', async () => {
  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Lê Thảo My',
      email: 'thaomy@danang.vn',
      password: 'MyPassword123',
      role: 'rescuer',
      district: 'Sơn Trà',
      phone: '0905112233'
    }
  });
  assert.equal(reg.status, 201);
  assert.ok(reg.data.token);
  assert.equal(reg.data.user.district, 'Sơn Trà');
  assert.equal(reg.data.user.phone, '+84905112233');

  // Duplicate email rejected
  const dup = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Dup', email: 'thaomy@danang.vn', password: 'MyPassword123' }
  });
  assert.equal(dup.status, 409);

  // Duplicate phone rejected
  const dupPhone = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Dup Phone', email: 'other@danang.vn', password: 'MyPassword123', phone: '+84905112233' }
  });
  assert.equal(dupPhone.status, 409);

  // Invalid phone rejected
  const badPhone = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Bad Phone', email: 'badphone@danang.vn', password: 'MyPassword123', phone: '123' }
  });
  assert.equal(badPhone.status, 400);

  // Short password rejected
  const shortPw = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Short Pw', email: 'shortpw@danang.vn', password: '12345' }
  });
  assert.equal(shortPw.status, 400);

  // Multiple accounts without phone allowed (stored as NULL)
  const noPhone1 = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'No Phone 1', email: 'nophone1@danang.vn', password: 'MyPassword123' }
  });
  assert.equal(noPhone1.status, 201);
  assert.equal(noPhone1.data.user.phone, null);

  const noPhone2 = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'No Phone 2', email: 'nophone2@danang.vn', password: 'MyPassword123' }
  });
  assert.equal(noPhone2.status, 201);
  assert.equal(noPhone2.data.user.phone, null);

  // Valid login succeeds
  const okLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'thaomy@danang.vn', password: 'MyPassword123' }
  });
  assert.equal(okLogin.status, 200);
  assert.equal(okLogin.data.user.email, 'thaomy@danang.vn');

  // Wrong password rejected
  const badLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'thaomy@danang.vn', password: 'wrong' }
  });
  assert.equal(badLogin.status, 401);
});

test('Purchase security: Guest 401, server-side price/userId, atomic stock, idempotency, anti-IDOR', async () => {
  // 1. Guest -> 401 on cart & order endpoints
  assert.equal((await req('/api/cart')).status, 401);
  assert.equal((await req('/api/cart/add', { method: 'POST', body: { boxId: 1, quantity: 1 } })).status, 401);
  assert.equal((await req('/api/cart/checkout', { method: 'POST', body: { paymentMethod: 'momo' } })).status, 401);
  assert.equal((await req('/api/orders', { method: 'POST', body: { boxId: 1, quantity: 1 } })).status, 401);
  assert.equal((await req('/api/orders/mine')).status, 401);

  // Setup users A, B and store
  const storeLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'store' } });
  const storeToken = storeLogin.data.token;
  const userALogin = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Buyer A', email: 'buyera@danang.vn', password: 'Password123' }
  });
  const userBLogin = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Buyer B', email: 'buyerb@danang.vn', password: 'Password123' }
  });
  assert.equal(userALogin.status, 201);
  assert.equal(userBLogin.status, 201);
  const tokenA = userALogin.data.token;
  const userAId = userALogin.data.user.id;
  const tokenB = userBLogin.data.token;
  const userBId = userBLogin.data.user.id;

  // Publish box with stock = 1, rescuePrice = 40000
  const pub1 = await req('/api/store/boxes', {
    method: 'POST',
    token: storeToken,
    body: {
      storeId: 1,
      title: 'Sec Test Box Stock 1',
      category: 'Bakery Box',
      description: 'Test atomic stock',
      originalPrice: 90000,
      rescuePrice: 40000,
      quantityTotal: 1,
      pickupStart: '17:00',
      pickupEnd: '20:00',
      expiryNote: 'Trong ngày',
      storageCondition: 'Nhiệt độ phòng'
    }
  });
  assert.equal(pub1.status, 201);
  const box1Id = pub1.data.box.id;

  // 2. Concurrent requests exceeding stock -> only 1 succeeds
  const [c1, c2] = await Promise.all([
    req('/api/orders', {
      method: 'POST',
      token: tokenA,
      body: { boxId: box1Id, quantity: 1, paymentMethod: 'momo', rescuePrice: 1, totalVnd: 1, userId: userBId }
    }),
    req('/api/orders', {
      method: 'POST',
      token: tokenB,
      body: { boxId: box1Id, quantity: 1, paymentMethod: 'momo' }
    })
  ]);
  const statuses = [c1.status, c2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409]);

  // 3. Verify tampered price/userId was ignored on the winning order
  const winner = c1.status === 201 ? c1 : c2;
  assert.equal(winner.data.order.totalVnd, 40000);
  assert.equal(winner.data.order.userId, c1.status === 201 ? userAId : userBId);

  // Out-of-stock box rejected on /api/cart/add, invalid qty rejected
  const addSoldOut = await req('/api/cart/add', { method: 'POST', token: tokenA, body: { boxId: box1Id, quantity: 1 } });
  assert.ok([404, 409].includes(addSoldOut.status));

  // Publish box2 with stock = 3 for idempotency & cart/IDOR tests
  const pub2 = await req('/api/store/boxes', {
    method: 'POST',
    token: storeToken,
    body: {
      storeId: 1,
      title: 'Sec Test Box Stock 3',
      category: 'Lunch Box',
      description: 'Test idempotency and cart',
      originalPrice: 80000,
      rescuePrice: 35000,
      quantityTotal: 3,
      pickupStart: '17:00',
      pickupEnd: '20:00',
      expiryNote: 'Trong ngày',
      storageCondition: 'Bảo quản mát'
    }
  });
  assert.equal(pub2.status, 201);
  const box2Id = pub2.data.box.id;

  assert.equal((await req('/api/cart/add', { method: 'POST', token: tokenA, body: { boxId: box2Id, quantity: 0 } })).status, 400);
  assert.equal((await req('/api/cart/add', { method: 'POST', token: tokenA, body: { boxId: box2Id, quantity: 1.5 } })).status, 400);

  // 4. Idempotency on POST /api/orders -> sending twice creates only 1 order
  const idemKey1 = `test-order-${Date.now()}`;
  const o1 = await req('/api/orders', {
    method: 'POST',
    token: tokenA,
    headers: { 'Idempotency-Key': idemKey1 },
    body: { boxId: box2Id, quantity: 1, paymentMethod: 'vnpay' }
  });
  const o2 = await req('/api/orders', {
    method: 'POST',
    token: tokenA,
    headers: { 'Idempotency-Key': idemKey1 },
    body: { boxId: box2Id, quantity: 1, paymentMethod: 'vnpay' }
  });
  assert.equal(o1.status, 201);
  assert.equal(o2.status, 201);
  assert.equal(o1.data.order.orderCode, o2.data.order.orderCode);

  // 5. Anti-IDOR: User A's cart item cannot be modified/deleted/checked out by User B
  const addA = await req('/api/cart/add', { method: 'POST', token: tokenA, body: { boxId: box2Id, quantity: 1 } });
  assert.equal(addA.status, 201);
  const cartItemAId = addA.data.item.id;

  assert.equal((await req(`/api/cart/${cartItemAId}`, { method: 'PATCH', token: tokenB, body: { quantity: 2 } })).status, 404);
  assert.equal((await req(`/api/cart/${cartItemAId}`, { method: 'DELETE', token: tokenB })).status, 404);
  assert.equal((await req('/api/cart/checkout', { method: 'POST', token: tokenB, body: { paymentMethod: 'momo', itemIds: [cartItemAId] } })).status, 400);

  // Cart checkout idempotency
  const idemCart = `test-cart-${Date.now()}`;
  const chk1 = await req('/api/cart/checkout', {
    method: 'POST',
    token: tokenA,
    headers: { 'Idempotency-Key': idemCart },
    body: { paymentMethod: 'cash', userId: userBId, totalVnd: 1 }
  });
  const chk2 = await req('/api/cart/checkout', {
    method: 'POST',
    token: tokenA,
    headers: { 'Idempotency-Key': idemCart },
    body: { paymentMethod: 'cash' }
  });
  assert.equal(chk1.status, 201);
  assert.equal(chk2.status, 201);
  assert.equal(chk1.data.orders[0].orderCode, chk2.data.orders[0].orderCode);
  assert.equal(chk1.data.orders[0].totalVnd, 35000);
  assert.equal(chk1.data.orders[0].userId, userAId);

  // User B's /api/orders/mine does not contain User A's orders
  const ordersB = await req('/api/orders/mine', { token: tokenB });
  assert.equal(ordersB.status, 200);
  assert.ok(ordersB.data.orders.every((o) => o.userId === userBId));
});

test('User profile & avatar security: anti-IDOR, whitelist role, email uniqueness, MIME/magic-bytes/size, cleanup', async () => {
  // 1. Guest access rejected (401)
  assert.equal((await req('/api/auth/profile')).status, 401);
  assert.equal((await req('/api/auth/profile', { method: 'PATCH', body: { name: 'Guest' } })).status, 401);
  const guestFd = new FormData();
  const guestUpload = await fetch(`${baseUrl}/api/auth/profile/avatar`, { method: 'POST', body: guestFd });
  assert.equal(guestUpload.status, 401);

  // 2. Register two users
  const ts = Date.now();
  const regA = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Profile User A', email: `prof-a-${ts}@loop.dn`, password: 'secret123', role: 'rescuer' }
  });
  const regB = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'Profile User B', email: `prof-b-${ts}@loop.dn`, password: 'secret123', role: 'rescuer' }
  });
  assert.equal(regA.status, 201);
  assert.equal(regB.status, 201);
  const tokenA = regA.data.token;
  const userAId = regA.data.user.id;
  const tokenB = regB.data.token;
  const userBId = regB.data.user.id;

  // 3. Anti-IDOR GET: passing userId of B still returns A's own profile, no passwordHash/token
  const profA = await req(`/api/auth/profile?userId=${userBId}`, { token: tokenA });
  assert.equal(profA.status, 200);
  assert.equal(profA.data.user.id, userAId);
  assert.equal(profA.data.user.email, `prof-a-${ts}@loop.dn`);
  assert.equal(profA.data.user.passwordHash, undefined);
  assert.equal(profA.data.token, undefined);

  // 4. Anti-IDOR & Whitelist PATCH: sending userId/id of B + role/permissions/isVerified/status
  const patchA = await req('/api/auth/profile', {
    method: 'PATCH',
    token: tokenA,
    body: {
      userId: userBId,
      id: userBId,
      name: 'User A Renamed',
      role: 'admin',
      permissions: ['*'],
      isVerified: 1,
      status: 'active'
    }
  });
  assert.equal(patchA.status, 200);
  assert.equal(patchA.data.user.id, userAId);
  assert.equal(patchA.data.user.name, 'User A Renamed');
  assert.equal(patchA.data.user.role, 'rescuer');
  assert.equal(patchA.data.user.passwordHash, undefined);

  // Verify User B was NOT modified
  const profB = await req('/api/auth/profile', { token: tokenB });
  assert.equal(profB.status, 200);
  assert.equal(profB.data.user.name, 'Profile User B');

  // 5. Duplicate email & invalid email blocked
  const dupEmail = await req('/api/auth/profile', {
    method: 'PATCH',
    token: tokenA,
    body: { email: `prof-b-${ts}@loop.dn` }
  });
  assert.equal(dupEmail.status, 409);

  const badEmail = await req('/api/auth/profile', {
    method: 'PATCH',
    token: tokenA,
    body: { email: 'not-an-email' }
  });
  assert.equal(badEmail.status, 400);

  // 6. Avatar upload: wrong MIME rejected
  const badMimeFd = new FormData();
  badMimeFd.append('avatar', new Blob(['<svg></svg>'], { type: 'image/svg+xml' }), 'evil.svg');
  const badMimeRes = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: badMimeFd
  });
  assert.equal(badMimeRes.status, 400);

  // 7. Avatar upload: spoofed MIME (image/png header with text magic bytes) rejected
  const spoofedFd = new FormData();
  spoofedFd.append('avatar', new Blob(['NOT_A_REAL_PNG_FILE'], { type: 'image/png' }), 'fake.png');
  const spoofedRes = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: spoofedFd
  });
  assert.equal(spoofedRes.status, 400);

  // 8. Avatar upload: oversized (> 2MB) rejected
  const oversizedBuf = Buffer.alloc(2 * 1024 * 1024 + 100, 0x00);
  oversizedBuf[0] = 0x89; oversizedBuf[1] = 0x50; oversizedBuf[2] = 0x4e; oversizedBuf[3] = 0x47;
  oversizedBuf[4] = 0x0d; oversizedBuf[5] = 0x0a; oversizedBuf[6] = 0x1a; oversizedBuf[7] = 0x0a;
  const bigFd = new FormData();
  bigFd.append('avatar', new Blob([oversizedBuf], { type: 'image/png' }), 'huge.png');
  const bigRes = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: bigFd
  });
  assert.equal(bigRes.status, 413);

  // 9. Valid PNG upload: saved filename does NOT contain original filename, and old avatar is deleted on replace
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const validPngFd = new FormData();
  validPngFd.append('avatar', new Blob([pngBytes], { type: 'image/png' }), 'my-secret-original-name.png');
  const up1 = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: validPngFd
  });
  const up1Data = await up1.json();
  assert.equal(up1.status, 200);
  assert.ok(up1Data.avatar.startsWith('/uploads/avatar-'));
  assert.ok(up1Data.avatar.endsWith('.png'));
  assert.equal(up1Data.avatar.includes('my-secret-original-name'), false);

  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  const firstFile = path.join(uploadsDir, path.basename(up1Data.avatar));
  assert.equal(fs.existsSync(firstFile), true);

  // Replace with valid JPEG -> firstFile must be deleted
  const jpgBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const validJpgFd = new FormData();
  validJpgFd.append('avatar', new Blob([jpgBytes], { type: 'image/jpeg' }), 'another-original.jpg');
  const up2 = await fetch(`${baseUrl}/api/auth/profile/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenA}` },
    body: validJpgFd
  });
  const up2Data = await up2.json();
  assert.equal(up2.status, 200);
  assert.ok(up2Data.avatar.endsWith('.jpg'));
  assert.equal(up2Data.avatar.includes('another-original'), false);
  assert.equal(fs.existsSync(firstFile), false);

  const secondFile = path.join(uploadsDir, path.basename(up2Data.avatar));
  assert.equal(fs.existsSync(secondFile), true);

  // Clean up test upload artifact
  try { fs.unlinkSync(secondFile); } catch {}
});

test('Product detail API: multi-image, seller metadata, missing/removed/sold_out states, favorites & contact auth', async () => {
  const storeLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'store' } });
  const rescuerLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'rescuer' } });
  const adminLogin = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@loop.dn', password: 'loop2026' } });
  const storeToken = storeLogin.data.token;
  const rescuerToken = rescuerLogin.data.token;
  const adminToken = adminLogin.data.token;

  // 1. Publish a product with multiple images and custom pickupMethod
  const pub = await req('/api/store/boxes', {
    method: 'POST',
    token: storeToken,
    body: {
      storeId: 1,
      title: 'Chi tiết Bakery Multi-Image Box',
      category: 'Bakery Box',
      description: 'Mô tả chi tiết bánh tươi cuối ngày',
      originalPrice: 120000,
      rescuePrice: 45000,
      quantityTotal: 2,
      weightKg: 0.75,
      pickupStart: '18:00',
      pickupEnd: '20:30',
      pickupMethod: 'Nhận tại quầy số 2 với mã QR LOOP',
      expiryNote: 'Dùng trong 24 giờ',
      storageCondition: 'Thoáng mát',
      allergens: 'Gluten, Sữa',
      imageUrl: '/assets/bakery-box.svg',
      images: ['/assets/bakery-box.svg', '/assets/mixed-box.svg']
    }
  });
  assert.equal(pub.status, 201);
  const boxId = pub.data.box.id;

  // 2. Detail endpoint returns complete DB-backed fields
  const detail = await req(`/api/boxes/${boxId}`);
  assert.equal(detail.status, 200);
  const b = detail.data.box;
  assert.equal(b.id, boxId);
  assert.equal(b.title, 'Chi tiết Bakery Multi-Image Box');
  assert.deepEqual(b.images, ['/assets/bakery-box.svg', '/assets/mixed-box.svg']);
  assert.equal(b.pickupMethod, 'Nhận tại quầy số 2 với mã QR LOOP');
  assert.ok(b.createdAt);
  assert.ok(b.storeName);
  assert.ok(b.ownerName);
  assert.equal(typeof b.storeRating, 'number');
  assert.equal(b.isSoldOut, false);
  assert.equal(b.isFavorited, false);

  // 3. Guest cannot favorite or contact seller (401)
  assert.equal((await req('/api/favorites')).status, 401);
  assert.equal((await req(`/api/favorites/${boxId}`, { method: 'POST' })).status, 401);
  assert.equal((await req(`/api/favorites/${boxId}`, { method: 'DELETE' })).status, 401);
  assert.equal((await req(`/api/boxes/${boxId}/contact`, { method: 'POST', body: { message: 'Xin chào' } })).status, 401);

  // 4. Authenticated user can save & remove favorite, persisted in DB
  const favAdd = await req(`/api/favorites/${boxId}`, { method: 'POST', token: rescuerToken });
  assert.equal(favAdd.status, 201);
  assert.equal(favAdd.data.isFavorited, true);

  const detailAuthed = await req(`/api/boxes/${boxId}`, { token: rescuerToken });
  assert.equal(detailAuthed.status, 200);
  assert.equal(detailAuthed.data.box.isFavorited, true);

  const favList = await req('/api/favorites', { token: rescuerToken });
  assert.equal(favList.status, 200);
  assert.ok(favList.data.favoriteIds.includes(boxId));

  const favDel = await req(`/api/favorites/${boxId}`, { method: 'DELETE', token: rescuerToken });
  assert.equal(favDel.status, 200);
  assert.equal(favDel.data.isFavorited, false);

  // 5. Contact seller validation & notification creation
  const badContact = await req(`/api/boxes/${boxId}/contact`, {
    method: 'POST',
    token: rescuerToken,
    body: { message: 'hi' }
  });
  assert.equal(badContact.status, 400);

  const okContact = await req(`/api/boxes/${boxId}/contact`, {
    method: 'POST',
    token: rescuerToken,
    body: { message: 'Tôi muốn hỏi gói này còn bánh sừng bò không ạ?' }
  });
  assert.equal(okContact.status, 201);
  assert.equal(okContact.data.ok, true);

  const ownerNotifs = await req('/api/notifications', { token: storeToken });
  assert.equal(ownerNotifs.status, 200);
  assert.ok(ownerNotifs.data.notifications.some((n) => n.type === 'message' && n.boxId === boxId));

  // 6. Sold-out state returns 200 with isSoldOut = true
  const soldOrder = await req('/api/orders', {
    method: 'POST',
    token: rescuerToken,
    body: { boxId, quantity: 2, paymentMethod: 'momo' }
  });
  assert.equal(soldOrder.status, 201);
  const soldDetail = await req(`/api/boxes/${boxId}`);
  assert.equal(soldDetail.status, 200);
  assert.equal(soldDetail.data.box.quantityLeft, 0);
  assert.equal(soldDetail.data.box.status, 'sold_out');
  assert.equal(soldDetail.data.box.isSoldOut, true);

  // 7. Non-existent and invalid IDs return 404
  assert.equal((await req('/api/boxes/9999999')).status, 404);
  assert.equal((await req('/api/boxes/not-an-id')).status, 404);

  // 8. Removed product returns 410 PRODUCT_REMOVED
  const rem = await req(`/api/admin/boxes/${boxId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'removed' }
  });
  assert.equal(rem.status, 200);
  const removedDetail = await req(`/api/boxes/${boxId}`);
  assert.equal(removedDetail.status, 410);
  assert.equal(removedDetail.data.code, 'PRODUCT_REMOVED');

  // 9. SPA deep link route serves index.html
  const spaRes = await fetch(`${baseUrl}/product/${boxId}`);
  assert.equal(spaRes.status, 200);
  const spaHtml = await spaRes.text();
  assert.ok(spaHtml.includes('view-product-detail'));
});

test('Vietnam GIS GeoJSON assets & Store Map APIs: provinces, borders, Hoàng Sa/Trường Sa, store filters & missing coords', async () => {
  // 1. Verify GeoJSON files are served and contain verified Vietnam provinces, borders, and islands
  const [provRes, borderRes, outlineRes, neighborRes] = await Promise.all([
    fetch(`${baseUrl}/data/vietnam-provinces.geojson`),
    fetch(`${baseUrl}/data/vietnam-borders.geojson`),
    fetch(`${baseUrl}/data/vietnam-outline.geojson`),
    fetch(`${baseUrl}/data/region-neighbors.geojson`)
  ]);
  assert.equal(provRes.status, 200);
  assert.equal(borderRes.status, 200);
  assert.equal(outlineRes.status, 200);
  assert.equal(neighborRes.status, 200);

  const provJson = await provRes.json();
  const borderJson = await borderRes.json();
  assert.equal(provJson.features.length, 65);
  const hoangSa = provJson.features.find((f) => f.properties.archipelago === 'hoang_sa');
  const truongSa = provJson.features.find((f) => f.properties.archipelago === 'truong_sa');
  assert.ok(hoangSa && hoangSa.geometry.coordinates.length === 22);
  assert.ok(truongSa && truongSa.geometry.coordinates.length === 304);

  const partners = new Set(borderJson.features.map((f) => f.properties.partner));
  assert.ok(partners.has('China'));
  assert.ok(partners.has('Laos'));
  assert.ok(partners.has('Cambodia'));

  // 2. Store listing API returns coordinates, owner info, province, and supports search/province/district filters
  const allStores = await req('/api/stores');
  assert.equal(allStores.status, 200);
  assert.ok(allStores.data.stores.length >= 6);
  const firstStore = allStores.data.stores[0];
  assert.equal(firstStore.hasCoordinates, true);
  assert.ok(firstStore.province);
  assert.ok('ownerName' in firstStore);
  assert.ok('ownerAvatar' in firstStore);

  const filteredDistrict = await req('/api/stores?district=Hải%20Châu');
  assert.equal(filteredDistrict.status, 200);
  assert.ok(filteredDistrict.data.stores.length > 0);
  assert.ok(filteredDistrict.data.stores.every((s) => s.district === 'Hải Châu'));

  // 3. Store detail API returns store & active boxes
  const storeDetail = await req(`/api/stores/${firstStore.id}`);
  assert.equal(storeDetail.status, 200);
  assert.equal(storeDetail.data.store.id, firstStore.id);
  assert.ok(Array.isArray(storeDetail.data.boxes));

  // 4. Registering a store without coordinates preserves null (no fake coordinates), and /api/stores marks hasCoordinates: false
  const storeLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'store' } });
  const adminLogin = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@loop.dn', password: 'loop2026' } });
  const regNoCoord = await req('/api/store/register', {
    method: 'POST',
    token: storeLogin.data.token,
    body: {
      name: 'Cửa hàng Chưa Có GPS — Huế',
      category: 'cafe',
      province: 'Thừa Thiên Huế',
      district: 'TP. Huế',
      address: '15 Lê Lợi, TP. Huế'
    }
  });
  assert.equal(regNoCoord.status, 201);
  assert.equal(regNoCoord.data.store.lat, null);
  assert.equal(regNoCoord.data.store.lng, null);

  await req(`/api/admin/stores/${regNoCoord.data.store.id}/verify`, {
    method: 'PATCH',
    token: adminLogin.data.token,
    body: { verified: true }
  });

  const hueStores = await req('/api/stores?province=Thừa%20Thiên%20Huế');
  assert.equal(hueStores.status, 200);
  const foundNoCoord = hueStores.data.stores.find((s) => s.id === regNoCoord.data.store.id);
  assert.ok(foundNoCoord);
  assert.equal(foundNoCoord.hasCoordinates, false);
  assert.equal(foundNoCoord.lat, null);
  assert.equal(foundNoCoord.lng, null);
  assert.equal(foundNoCoord.distanceKm, null);
});

test('Landing page & Shop separation: public stats DB fields, newest sort, and SPA routes', async () => {
  const pub = await req('/api/public/stats');
  assert.equal(pub.status, 200);
  assert.equal(typeof pub.data.stats.totalSharedUnits, 'number');
  assert.equal(typeof pub.data.stats.rescuedBoxes, 'number');
  assert.equal(typeof pub.data.stats.activeStores, 'number');
  assert.equal(typeof pub.data.stats.totalUsers, 'number');
  assert.equal(typeof pub.data.stats.co2SavedKg, 'number');
  assert.ok(Array.isArray(pub.data.byCategory));
  assert.ok(pub.data.byCategory.length > 0);

  const newest = await req('/api/boxes?sort=newest');
  assert.equal(newest.status, 200);
  assert.ok(Array.isArray(newest.data.boxes));
  assert.ok(newest.data.boxes.length >= 4);

  for (const route of ['/', '/cua-hang', '/cach-hoat-dong', '/ve-chung-toi']) {
    const r = await fetch(`${baseUrl}${route}`);
    assert.equal(r.status, 200);
    const html = await r.text();
    assert.ok(html.includes('view-home'));
    assert.ok(html.includes('view-rescuer'));
  }
});

test('Login portals: buyer/provider/admin portals only accept their own account type', async () => {
  const accounts = {
    buyer: 'rescuer@loop.dn',
    provider: 'store@loop.dn',
    admin: 'admin@loop.dn'
  };
  const roleByPortal = { buyer: 'rescuer', provider: 'store', admin: 'admin' };
  for (const [portal, email] of Object.entries(accounts)) {
    for (const [tryPortal, role] of Object.entries(roleByPortal)) {
      const r = await req('/api/auth/login', { method: 'POST', body: { email, password: 'loop2026', portal: tryPortal } });
      if (tryPortal === portal) {
        assert.equal(r.status, 200, `${email} phải đăng nhập được ở cổng ${tryPortal}`);
        assert.equal(r.data.user.role, role);
        assert.ok(r.data.token);
      } else {
        assert.equal(r.status, 403, `${email} không được đăng nhập ở cổng ${tryPortal}`);
        assert.ok(!r.data.token, 'không được cấp token khi sai cổng');
        assert.ok(r.data.error.includes('cổng'));
      }
    }
  }
  // Sai mật khẩu vẫn là 401 (không lộ vai trò của email), cổng lạ là 400, không gửi cổng thì hành xử như cũ
  const wrongPw = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@loop.dn', password: 'sai-mat-khau', portal: 'buyer' } });
  assert.equal(wrongPw.status, 401);
  const badPortal = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@loop.dn', password: 'loop2026', portal: 'root' } });
  assert.equal(badPortal.status, 400);
  const legacy = await req('/api/auth/login', { method: 'POST', body: { email: 'admin@loop.dn', password: 'loop2026' } });
  assert.equal(legacy.status, 200);
});

test('Community Phiên 1: categories, draft/pending, multi-image upload, moderation, notifications, anti-IDOR, XSS', async () => {
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  const communityFiles = () => fs.readdirSync(uploadsDir).filter((f) => f.startsWith('community-'));
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const jpgBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  async function multipart(urlPath, { method = 'POST', token, fields = {}, files = [] }) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    for (const f of files) fd.append('images', new Blob([f.bytes], { type: f.type }), f.name);
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: fd });
    return { status: res.status, data: await res.json() };
  }

  // 1. Danh mục mặc định
  const cats = await req('/api/community/categories');
  assert.equal(cats.status, 200);
  assert.equal(cats.data.categories.length, 7);
  const catId = cats.data.categories.find((c) => c.name === 'Mẹo bảo quản thực phẩm').id;
  const otherCatId = cats.data.categories.find((c) => c.name === 'Công thức nấu ăn').id;

  const tokenA = (await req('/api/auth/demo-login', { method: 'POST', body: { role: 'rescuer' } })).data.token;
  const tokenB = (await req('/api/auth/login', { method: 'POST', body: { email: 'rescuer2@loop.dn', password: 'loop2026' } })).data.token;
  const adminToken = (await req('/api/auth/login', { method: 'POST', body: { email: 'admin@loop.dn', password: 'loop2026' } })).data.token;
  assert.ok(tokenA && tokenB && adminToken);

  // 2. Khách không đăng bài được; user không tự gửi approved
  assert.equal((await req('/api/community/posts', { method: 'POST', body: { title: 'x' } })).status, 401);
  const selfApprove = await req('/api/community/posts', {
    method: 'POST', token: tokenA,
    body: { title: 'Bài tự duyệt', content: 'Nội dung đủ dài để gửi duyệt ngay lập tức.', category_id: catId, status: 'approved' }
  });
  assert.equal(selfApprove.status, 400);

  // 3. Lưu nháp (cho phép thiếu nội dung/danh mục); admin không duyệt được nháp
  const draft = await req('/api/community/posts', { method: 'POST', token: tokenA, body: { title: 'Nháp mẹo giữ rau', status: 'draft' } });
  assert.equal(draft.status, 201);
  assert.equal(draft.data.post.status, 'draft');
  assert.equal((await req(`/api/admin/community/posts/${draft.data.post.id}/approve`, { method: 'PATCH', token: adminToken })).status, 409);
  // Gửi duyệt nháp khi thiếu nội dung → 400
  const draftSubmitBad = await req(`/api/community/posts/${draft.data.post.id}`, { method: 'PUT', token: tokenA, body: { status: 'pending' } });
  assert.equal(draftSubmitBad.status, 400);

  // 4. Ảnh giả mạo bị chặn và không để lại file rác
  const filesBefore = communityFiles().length;
  const spoof = await multipart('/api/community/posts', {
    token: tokenA,
    fields: { title: 'Bài có ảnh giả', content: 'Nội dung đủ dài để gửi duyệt bài viết.', category_id: String(catId) },
    files: [{ bytes: pngBytes, type: 'image/png', name: 'ok.png' }, { bytes: Buffer.from('NOT_AN_IMAGE'), type: 'image/png', name: 'fake.png' }]
  });
  assert.equal(spoof.status, 400);
  const svg = await multipart('/api/community/posts', {
    token: tokenA,
    fields: { title: 'Bài có SVG', content: 'Nội dung đủ dài để gửi duyệt bài viết.', category_id: String(catId) },
    files: [{ bytes: Buffer.from('<svg onload="alert(1)"></svg>'), type: 'image/svg+xml', name: 'x.svg' }]
  });
  assert.equal(svg.status, 400);
  assert.equal(communityFiles().length, filesBefore);

  // 5. Đăng bài nhiều ảnh, gửi duyệt; XSS bị làm sạch
  const created = await multipart('/api/community/posts', {
    token: tokenA,
    fields: {
      title: '<script>alert(1)</script>Mẹo giữ <b>rau</b> tươi lâu',
      content: 'Bọc rau bằng khăn giấy ẩm <img src=x onerror=alert(1)> rồi cho vào hộp kín, để ngăn mát.',
      category_id: String(catId)
    },
    files: [{ bytes: pngBytes, type: 'image/png', name: 'a.png' }, { bytes: jpgBytes, type: 'image/jpeg', name: 'b.jpg' }]
  });
  assert.equal(created.status, 201);
  const post = created.data.post;
  assert.equal(post.status, 'pending');
  assert.equal(post.images.length, 2);
  assert.equal(post.title, 'Mẹo giữ rau tươi lâu');
  assert.ok(!post.content.includes('<img'));
  assert.ok(post.images.every((img) => /^\/uploads\/community-/.test(img.imageUrl)));
  const imagePaths = post.images.map((img) => path.join(uploadsDir, path.basename(img.imageUrl)));
  assert.ok(imagePaths.every((p) => fs.existsSync(p)));

  // 6. Bài pending không công khai; chỉ tác giả/admin xem được
  const publicList1 = await req('/api/community/posts');
  assert.ok(!publicList1.data.posts.some((p) => p.id === post.id));
  assert.equal((await req(`/api/community/posts/${post.id}`)).status, 404);
  assert.equal((await req(`/api/community/posts/${post.id}`, { token: tokenB })).status, 404);
  assert.equal((await req(`/api/community/posts/${post.id}`, { token: tokenA })).status, 200);
  assert.equal((await req(`/api/community/posts/${post.id}`, { token: adminToken })).status, 200);

  // 7. Anti-IDOR: người khác không sửa/xóa được
  assert.equal((await req(`/api/community/posts/${post.id}`, { method: 'PUT', token: tokenB, body: { title: 'Hack' } })).status, 404);
  assert.equal((await req(`/api/community/posts/${post.id}`, { method: 'DELETE', token: tokenB })).status, 404);

  // 8. Phân quyền admin
  assert.equal((await req('/api/admin/community/posts', { token: tokenA })).status, 403);
  assert.equal((await req('/api/admin/community/posts')).status, 401);
  assert.equal((await req(`/api/admin/community/posts/${post.id}/approve`, { method: 'PATCH', token: tokenA })).status, 403);

  // 9. Từ chối: bắt buộc lý do, gửi thông báo kèm lý do
  assert.equal((await req(`/api/admin/community/posts/${post.id}/reject`, { method: 'PATCH', token: adminToken, body: {} })).status, 400);
  const rejected = await req(`/api/admin/community/posts/${post.id}/reject`, {
    method: 'PATCH', token: adminToken, body: { rejection_reason: 'Thiếu nguồn tham khảo' }
  });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.data.post.status, 'rejected');
  const notifs1 = await req('/api/notifications', { token: tokenA });
  const rejectNotif = notifs1.data.notifications.find((n) => n.type === 'community' && n.postId === post.id);
  assert.ok(rejectNotif && rejectNotif.body.includes('Thiếu nguồn tham khảo'));
  const myRejected = await req('/api/community/my-posts?status=rejected', { token: tokenA });
  assert.equal(myRejected.status, 200);
  assert.equal(myRejected.data.posts[0].rejectionReason, 'Thiếu nguồn tham khảo');
  assert.ok(myRejected.data.summary.rejected >= 1 && myRejected.data.summary.draft >= 1);

  // 10. Sửa bài bị từ chối → pending, xóa lý do cũ; gỡ 1 ảnh thì file bị xóa
  const removedPath = imagePaths[1];
  const resubmit = await req(`/api/community/posts/${post.id}`, {
    method: 'PUT', token: tokenA,
    body: { content: 'Bọc rau bằng khăn giấy ẩm rồi cho vào hộp kín (nguồn: Viện Dinh dưỡng).', removeImageIds: [post.images[1].id] }
  });
  assert.equal(resubmit.status, 200);
  assert.equal(resubmit.data.post.status, 'pending');
  assert.equal(resubmit.data.post.rejectionReason, null);
  assert.equal(resubmit.data.post.images.length, 1);
  assert.equal(fs.existsSync(removedPath), false);

  // 11. Duyệt → công khai, có thông báo, có đủ thông tin hiển thị
  const approved = await req(`/api/admin/community/posts/${post.id}/approve`, { method: 'PATCH', token: adminToken });
  assert.equal(approved.status, 200);
  assert.equal(approved.data.post.status, 'approved');
  assert.ok(approved.data.post.approvedAt);
  assert.equal((await req(`/api/admin/community/posts/${post.id}/approve`, { method: 'PATCH', token: adminToken })).status, 409);
  const notifs2 = await req('/api/notifications', { token: tokenA });
  assert.ok(notifs2.data.notifications.some((n) => n.type === 'community' && n.title.includes('duyệt') && n.postId === post.id));

  const publicList2 = await req(`/api/community/posts?category_id=${catId}&q=${encodeURIComponent('giữ rau')}&page=1&limit=5`, { token: tokenB });
  assert.equal(publicList2.status, 200);
  const listed = publicList2.data.posts.find((p) => p.id === post.id);
  assert.ok(listed);
  assert.equal(listed.categoryName, 'Mẹo bảo quản thực phẩm');
  assert.ok(listed.author.name);
  assert.equal(listed.images.length, 1);
  assert.equal(listed.likeCount, 0);
  assert.equal(listed.commentCount, 0);
  assert.equal(listed.isLiked, false);
  assert.equal(listed.isSaved, false);
  assert.equal(listed.rejectionReason, null);
  assert.equal(publicList2.data.pagination.limit, 5);
  const otherCat = await req(`/api/community/posts?category_id=${otherCatId}`);
  assert.ok(!otherCat.data.posts.some((p) => p.id === post.id));
  const wildcard = await req(`/api/community/posts?q=${encodeURIComponent('%')}`);
  assert.equal(wildcard.status, 200);
  assert.equal(wildcard.data.posts.length, 0);
  assert.equal((await req('/api/community/posts?category_id=abc')).status, 400);
  assert.equal((await req(`/api/community/posts/${post.id}`)).status, 200);
  // Người khác không sửa được bài đã công khai
  assert.equal((await req(`/api/community/posts/${post.id}`, { method: 'PUT', token: tokenB, body: { title: 'Hack' } })).status, 403);

  // 12. Admin list + số liệu tổng hợp
  const adminList = await req('/api/admin/community/posts?status=approved', { token: adminToken });
  assert.equal(adminList.status, 200);
  assert.ok(adminList.data.posts.every((p) => p.status === 'approved'));
  for (const key of ['total', 'pending', 'approved', 'rejected', 'hidden', 'pendingReports']) {
    assert.equal(typeof adminList.data.stats[key], 'number');
  }
  assert.ok(adminList.data.stats.approved >= 1);

  // 13. Ẩn bài vi phạm → biến mất khỏi danh sách công khai, tác giả không sửa được
  const hidden = await req(`/api/admin/community/posts/${post.id}/hide`, { method: 'PATCH', token: adminToken, body: { reason: 'Quảng cáo trá hình' } });
  assert.equal(hidden.status, 200);
  assert.equal(hidden.data.post.status, 'hidden');
  assert.ok(!(await req('/api/community/posts')).data.posts.some((p) => p.id === post.id));
  assert.equal((await req(`/api/community/posts/${post.id}`, { method: 'PUT', token: tokenA, body: { title: 'Mở lại bài' } })).status, 409);
  const notifs3 = await req('/api/notifications', { token: tokenA });
  assert.ok(notifs3.data.notifications.some((n) => n.postId === post.id && n.title.includes('ẩn')));

  // 14. Tác giả xóa bài → file ảnh còn lại bị dọn
  const del = await req(`/api/community/posts/${post.id}`, { method: 'DELETE', token: tokenA });
  assert.equal(del.status, 200);
  assert.equal(fs.existsSync(imagePaths[0]), false);
  assert.equal((await req(`/api/community/posts/${post.id}`, { token: adminToken })).status, 404);
  assert.equal((await req(`/api/community/posts/${draft.data.post.id}`, { method: 'DELETE', token: tokenA })).status, 200);
});

test('Community Phiên 2: like/bookmark toggle + rate-limit, nested comments, spam/XSS filter, reports, admin moderation', async () => {
  const tokenA = (await req('/api/auth/demo-login', { method: 'POST', body: { role: 'rescuer' } })).data.token;
  const tokenB = (await req('/api/auth/login', { method: 'POST', body: { email: 'rescuer2@loop.dn', password: 'loop2026' } })).data.token;
  const tokenC = (await req('/api/auth/demo-login', { method: 'POST', body: { role: 'store' } })).data.token;
  const adminToken = (await req('/api/auth/login', { method: 'POST', body: { email: 'admin@loop.dn', password: 'loop2026' } })).data.token;
  assert.ok(tokenA && tokenB && tokenC && adminToken);
  const notifsOf = async (token) => (await req('/api/notifications', { token })).data.notifications;

  // 0. Chuẩn bị: P đã duyệt, Q còn chờ duyệt (đều của A)
  const catId = (await req('/api/community/categories')).data.categories[0].id;
  const mk = (title) => req('/api/community/posts', {
    method: 'POST', token: tokenA,
    body: { title, content: 'Nội dung chia sẻ đủ dài để gửi duyệt bài viết cộng đồng.', category_id: catId }
  });
  const P = (await mk('Phiên 2: bài đã duyệt')).data.post;
  const Q = (await mk('Phiên 2: bài chờ duyệt')).data.post;
  assert.equal((await req(`/api/admin/community/posts/${P.id}/approve`, { method: 'PATCH', token: adminToken })).status, 200);

  // 1. Thích: chỉ user đăng nhập, chỉ bài approved, toggle + đếm đúng
  assert.equal((await req(`/api/community/posts/${P.id}/like`, { method: 'POST' })).status, 401);
  assert.equal((await req(`/api/community/posts/${Q.id}/like`, { method: 'POST', token: tokenB })).status, 404);
  assert.equal((await req(`/api/community/posts/${Q.id}/like`, { method: 'POST', token: tokenA })).status, 400);
  const like1 = await req(`/api/community/posts/${P.id}/like`, { method: 'POST', token: tokenB });
  assert.equal(like1.status, 200);
  assert.deepEqual([like1.data.liked, like1.data.likesCount], [true, 1]);
  assert.equal((await req(`/api/community/posts/${P.id}/like`, { method: 'POST', token: tokenC })).data.likesCount, 2);
  const unlike = await req(`/api/community/posts/${P.id}/like`, { method: 'POST', token: tokenB });
  assert.deepEqual([unlike.data.liked, unlike.data.likesCount], [false, 1]);
  assert.equal((await req(`/api/community/posts/${P.id}/like`, { method: 'POST', token: tokenB })).data.liked, true);
  const viewB = (await req(`/api/community/posts/${P.id}`, { token: tokenB })).data.post;
  assert.equal(viewB.isLiked, true);
  assert.equal(viewB.likeCount, 2);
  // Rate-limit: tối đa 8 lần bấm / 30 giây / user / bài (B đã bấm 3 lần)
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await req(`/api/community/posts/${P.id}/like`, { method: 'POST', token: tokenB })).status, 200);
  }
  const limited = await req(`/api/community/posts/${P.id}/like`, { method: 'POST', token: tokenB });
  assert.equal(limited.status, 429);
  assert.ok(limited.data.retryAfter >= 1);
  assert.equal((await req(`/api/community/posts/${P.id}`)).data.post.likeCount, 1); // B kết thúc ở trạng thái bỏ thích

  // 2. Lưu bài + danh sách bài đã lưu
  assert.equal((await req('/api/community/bookmarks')).status, 401);
  assert.equal((await req(`/api/community/posts/${Q.id}/bookmark`, { method: 'POST', token: tokenB })).status, 404);
  const bm1 = await req(`/api/community/posts/${P.id}/bookmark`, { method: 'POST', token: tokenB });
  assert.equal(bm1.status, 200);
  assert.equal(bm1.data.bookmarked, true);
  const saved1 = await req('/api/community/bookmarks', { token: tokenB });
  assert.equal(saved1.status, 200);
  const savedP = saved1.data.posts.find((p) => p.id === P.id);
  assert.ok(savedP && savedP.isSaved && savedP.savedAt);
  assert.equal((await req(`/api/community/posts/${P.id}/bookmark`, { method: 'POST', token: tokenB })).data.bookmarked, false);
  assert.ok(!(await req('/api/community/bookmarks', { token: tokenB })).data.posts.some((p) => p.id === P.id));
  assert.equal((await req(`/api/community/posts/${P.id}/bookmark`, { method: 'POST', token: tokenB })).data.bookmarked, true);

  // 3. Bình luận: đăng nhập, chặn bài chưa duyệt, sanitize XSS, độ dài
  const commentUrl = `/api/community/posts/${P.id}/comments`;
  assert.equal((await req(commentUrl, { method: 'POST', body: { content: 'Khách bình luận' } })).status, 401);
  assert.equal((await req(`/api/community/posts/${Q.id}/comments`, { method: 'POST', token: tokenB, body: { content: 'Bình luận bài chưa duyệt' } })).status, 404);
  assert.equal((await req(`/api/community/posts/${Q.id}/comments`, { method: 'POST', token: tokenA, body: { content: 'Tự bình luận bài chưa duyệt' } })).status, 400);
  assert.equal((await req(`/api/community/posts/${Q.id}/comments`)).status, 404);
  assert.equal((await req(commentUrl, { method: 'POST', token: tokenB, body: { content: '   ' } })).status, 400);
  assert.equal((await req(commentUrl, { method: 'POST', token: tokenB, body: { content: 'a'.repeat(1001) } })).status, 400);
  const c1Res = await req(commentUrl, {
    method: 'POST', token: tokenB,
    body: { content: 'Mẹo hay quá <script>alert(1)</script><b>cảm ơn</b> bạn <img src=x onerror=alert(1)>' }
  });
  assert.equal(c1Res.status, 201);
  const c1 = c1Res.data.comment;
  assert.equal(c1.parentId, null);
  assert.ok(!/<script|<b>|<img/i.test(c1.content));
  assert.ok(c1.content.includes('cảm ơn'));
  assert.ok((await notifsOf(tokenA)).some((n) => n.postId === P.id && n.title.includes('Bình luận mới')));

  // Chống spam: gửi lặp y hệt, link rút gọn, quá nhiều link, từ ngữ thô tục, quảng cáo cờ bạc
  assert.equal((await req(commentUrl, { method: 'POST', token: tokenB, body: { content: c1.content } })).status, 409);
  for (const content of [
    'Xem thêm tại https://bit.ly/abc123 nhé',
    'Link: a.com, b.com, c.com và d.com',
    'Đồ óc chó, viết gì vậy',
    'Vào nhà cái uy tín nhận thưởng ngay'
  ]) {
    assert.equal((await req(commentUrl, { method: 'POST', token: tokenB, body: { content } })).status, 400, content);
  }

  // Trả lời lồng nhau (parent_id) + thông báo cho chủ bình luận gốc
  const r1Res = await req(commentUrl, { method: 'POST', token: tokenC, body: { content: 'Mình cũng thấy vậy!', parent_id: c1.id } });
  assert.equal(r1Res.status, 201);
  const r1 = r1Res.data.comment;
  assert.equal(r1.parentId, c1.id);
  assert.ok((await notifsOf(tokenB)).some((n) => n.postId === P.id && n.title.includes('trả lời')));
  // Trả lời một câu trả lời → vẫn gắn vào bình luận gốc (cây 2 cấp), báo cho chủ câu trả lời
  const r2Res = await req(commentUrl, { method: 'POST', token: tokenA, body: { content: 'Cảm ơn hai bạn đã góp ý.', parentId: r1.id } });
  assert.equal(r2Res.status, 201);
  const r2 = r2Res.data.comment;
  assert.equal(r2.parentId, c1.id);
  assert.ok((await notifsOf(tokenC)).some((n) => n.postId === P.id && n.title.includes('trả lời')));
  assert.equal((await req(commentUrl, { method: 'POST', token: tokenB, body: { content: 'parent sai', parent_id: 'abc' } })).status, 400);
  assert.equal((await req(commentUrl, { method: 'POST', token: tokenB, body: { content: 'parent không tồn tại', parent_id: 999999 } })).status, 404);

  // Cây bình luận công khai
  const tree1 = await req(commentUrl);
  assert.equal(tree1.status, 200);
  assert.equal(tree1.data.totalComments, 3);
  assert.equal(tree1.data.comments.length, 1);
  const root = tree1.data.comments[0];
  assert.equal(root.id, c1.id);
  assert.ok(root.author.name && 'avatar' in root.author && root.createdAt);
  assert.deepEqual(root.replies.map((r) => r.id), [r1.id, r2.id]);
  assert.equal((await req(`/api/community/posts/${P.id}`)).data.post.commentCount, 3);

  // 4. Sửa/xóa: chỉ chủ bình luận (anti-IDOR)
  assert.equal((await req(`/api/community/comments/${c1.id}`, { method: 'PUT', token: tokenC, body: { content: 'Sửa trộm' } })).status, 403);
  assert.equal((await req(`/api/community/comments/${c1.id}`, { method: 'DELETE', token: tokenC })).status, 403);
  assert.equal((await req(`/api/community/comments/${c1.id}`, { method: 'PUT', token: tokenB, body: { content: 'đm sửa bậy' } })).status, 400);
  const edited = await req(`/api/community/comments/${c1.id}`, { method: 'PUT', token: tokenB, body: { content: 'Mẹo hay quá, cảm ơn bạn đã chia sẻ!' } });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.comment.content, 'Mẹo hay quá, cảm ơn bạn đã chia sẻ!');
  assert.equal((await req(`/api/community/comments/${r1.id}`, { method: 'DELETE', token: tokenC })).status, 200);
  assert.equal((await req(`/api/community/comments/${r1.id}`, { method: 'DELETE', token: tokenC })).status, 404);
  const tree2 = await req(commentUrl);
  assert.deepEqual(tree2.data.comments[0].replies.map((r) => r.id), [r2.id]);
  assert.equal(tree2.data.totalComments, 2);

  // Rate-limit bình luận: tối đa 5 bình luận / phút / user (B đã có 1)
  const floodIds = [];
  for (let i = 1; i <= 4; i += 1) {
    const r = await req(commentUrl, { method: 'POST', token: tokenB, body: { content: `Bình luận thứ ${i} của B` } });
    assert.equal(r.status, 201);
    floodIds.push(r.data.comment.id);
  }
  assert.equal((await req(commentUrl, { method: 'POST', token: tokenB, body: { content: 'Bình luận thứ 5 của B' } })).status, 429);

  // 5. Báo cáo vi phạm
  const reasons = (await req('/api/community/report-reasons')).data.reasons;
  assert.equal(reasons.length, 7);
  assert.equal((await req('/api/community/reports', { method: 'POST', body: { post_id: P.id, reason: 'spam' } })).status, 401);
  const repPost = await req('/api/community/reports', { method: 'POST', token: tokenB, body: { post_id: P.id, reason: 'Nội dung spam hoặc quảng cáo', description: 'Có link bán hàng' } });
  assert.equal(repPost.status, 201);
  assert.equal(repPost.data.report.reason, 'spam');
  assert.equal(repPost.data.report.reasonLabel, 'Nội dung spam hoặc quảng cáo');
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenB, body: { post_id: P.id, reason: 'scam' } })).status, 409);
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenB, body: { post_id: P.id, comment_id: c1.id, reason: 'spam' } })).status, 400);
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenB, body: { reason: 'spam' } })).status, 400);
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenC, body: { post_id: P.id, reason: 'không hợp lệ' } })).status, 400);
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenC, body: { post_id: P.id, reason: 'other' } })).status, 400);
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenA, body: { post_id: P.id, reason: 'spam' } })).status, 400);
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenB, body: { post_id: Q.id, reason: 'spam' } })).status, 404);
  const repComment = await req('/api/community/reports', { method: 'POST', token: tokenC, body: { comment_id: c1.id, reason: 'offensive' } });
  assert.equal(repComment.status, 201);
  assert.equal(repComment.data.report.targetType, 'comment');
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenA, body: { comment_id: c1.id, reason: 'inappropriate_image' } })).status, 400);
  assert.equal((await req('/api/community/reports', { method: 'POST', token: tokenC, body: { post_id: P.id, reason: 'Lý do khác', description: 'Bài viết sao chép từ trang khác' } })).status, 201);
  const repDismiss = await req('/api/community/reports', { method: 'POST', token: tokenA, body: { comment_id: floodIds[0], reason: 'spam' } });
  assert.equal(repDismiss.status, 201);

  // 6. Admin quản lý bình luận
  assert.equal((await req('/api/admin/community/comments', { token: tokenA })).status, 403);
  const searchC = await req(`/api/admin/community/comments?q=${encodeURIComponent('cảm ơn bạn đã chia sẻ')}`, { token: adminToken });
  assert.equal(searchC.status, 200);
  const foundC1 = searchC.data.comments.find((c) => c.id === c1.id);
  assert.ok(foundC1 && foundC1.author.email === 'rescuer2@loop.dn' && foundC1.postTitle);
  const reportedC = await req('/api/admin/community/comments?reported=true', { token: adminToken });
  assert.equal(reportedC.data.comments.find((c) => c.id === c1.id)?.pendingReportCount, 1);
  assert.equal(typeof reportedC.data.stats.hidden, 'number');
  assert.equal((await req(`/api/admin/community/comments/${r2.id}/status`, { method: 'PATCH', token: tokenA, body: { status: 'hidden' } })).status, 403);
  assert.equal((await req(`/api/admin/community/comments/${r2.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'abc' } })).status, 400);
  const hideR2 = await req(`/api/admin/community/comments/${r2.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'hidden', reason: 'Lạc đề' } });
  assert.equal(hideR2.status, 200);
  assert.equal(hideR2.data.comment.status, 'hidden');
  assert.equal((await req(`/api/admin/community/comments/${r2.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'hidden' } })).status, 409);
  assert.ok((await notifsOf(tokenA)).some((n) => n.postId === P.id && n.title === 'Bình luận đã bị ẩn' && n.body.includes('Lạc đề')));
  assert.ok((await req('/api/admin/community/comments?status=hidden', { token: adminToken })).data.comments.some((c) => c.id === r2.id));
  assert.ok(!(await req(commentUrl)).data.comments.some((c) => c.replies.some((r) => r.id === r2.id)));
  // Chủ bình luận bị ẩn không tự sửa được
  assert.equal((await req(`/api/community/comments/${r2.id}`, { method: 'PUT', token: tokenA, body: { content: 'Sửa lại' } })).status, 409);

  // 7. Admin xử lý báo cáo
  const pendingReports = await req('/api/admin/community/reports?status=pending', { token: adminToken });
  assert.equal(pendingReports.status, 200);
  const postRep = pendingReports.data.reports.find((r) => r.id === repPost.data.report.id);
  assert.ok(postRep && postRep.post.title === P.title && postRep.reporter.name && postRep.reasonLabel && postRep.description === 'Có link bán hàng');
  const commentRep = pendingReports.data.reports.find((r) => r.id === repComment.data.report.id);
  assert.ok(commentRep && commentRep.comment.id === c1.id && commentRep.comment.content && commentRep.comment.author.name);
  assert.ok(pendingReports.data.stats.pending >= 4);
  assert.equal((await req('/api/admin/community/reports?status=abc', { token: adminToken })).status, 400);
  assert.equal((await req('/api/admin/community/reports', { token: tokenB })).status, 403);

  const repUrl = (id) => `/api/admin/community/reports/${id}`;
  assert.equal((await req(repUrl(repComment.data.report.id), { method: 'PATCH', token: adminToken, body: {} })).status, 400);
  assert.equal((await req(repUrl(repComment.data.report.id), { method: 'PATCH', token: adminToken, body: { status: 'dismissed', action: 'delete', admin_note: 'Không vi phạm' } })).status, 400);
  // Bác bỏ: nội dung giữ nguyên, người báo cáo được báo
  const dismissed = await req(repUrl(repDismiss.data.report.id), { method: 'PATCH', token: adminToken, body: { status: 'dismissed', admin_note: 'Không phát hiện vi phạm' } });
  assert.equal(dismissed.status, 200);
  assert.equal(dismissed.data.report.status, 'dismissed');
  assert.equal(dismissed.data.report.comment.status, 'visible');
  assert.ok((await notifsOf(tokenA)).some((n) => n.title === 'Báo cáo của bạn đã được xem xét'));
  // Xử lý báo cáo bình luận + xóa bình luận vi phạm
  const resolvedC = await req(repUrl(repComment.data.report.id), { method: 'PATCH', token: adminToken, body: { admin_note: 'Đã xóa bình luận xúc phạm', action: 'delete' } });
  assert.equal(resolvedC.status, 200);
  assert.equal(resolvedC.data.actionApplied, true);
  assert.equal(resolvedC.data.report.status, 'resolved');
  assert.equal(resolvedC.data.report.adminNote, 'Đã xóa bình luận xúc phạm');
  assert.equal(resolvedC.data.report.comment.status, 'deleted');
  assert.ok(resolvedC.data.report.handledBy && resolvedC.data.report.handledAt);
  assert.equal((await req(repUrl(repComment.data.report.id), { method: 'PATCH', token: adminToken, body: { admin_note: 'Xử lý lại lần 2' } })).status, 409);
  assert.ok((await notifsOf(tokenC)).some((n) => n.title === 'Báo cáo của bạn đã được xử lý' && n.body.includes('Đã xóa bình luận xúc phạm')));
  assert.ok((await notifsOf(tokenB)).some((n) => n.title === 'Bình luận đã bị xóa'));
  assert.ok(!(await req(commentUrl)).data.comments.some((c) => c.id === c1.id));
  // Báo cáo bài viết: không xóa vĩnh viễn qua báo cáo; ẩn thì báo cáo chờ khác cùng bài cũng được xử lý theo
  assert.equal((await req(repUrl(repPost.data.report.id), { method: 'PATCH', token: adminToken, body: { admin_note: 'Xóa bài', action: 'delete' } })).status, 400);
  const resolvedP = await req(repUrl(repPost.data.report.id), { method: 'PATCH', token: adminToken, body: { admin_note: 'Đã ẩn bài quảng cáo', action: 'hide' } });
  assert.equal(resolvedP.status, 200);
  assert.equal(resolvedP.data.actionApplied, true);
  assert.equal(resolvedP.data.alsoResolved, 1);
  assert.equal(resolvedP.data.report.post.status, 'hidden');
  assert.ok((await notifsOf(tokenA)).some((n) => n.postId === P.id && n.title === 'Bài viết đã bị ẩn'));
  assert.ok((await notifsOf(tokenC)).filter((n) => n.title === 'Báo cáo của bạn đã được xử lý').length >= 2);
  const resolvedList = await req('/api/admin/community/reports?status=resolved&type=post', { token: adminToken });
  assert.equal(resolvedList.data.reports.filter((r) => r.post?.id === P.id).length, 2);

  // Bài bị ẩn: không còn tương tác, không còn trong danh sách đã lưu
  assert.equal((await req(`/api/community/posts/${P.id}/like`, { method: 'POST', token: tokenC })).status, 404);
  assert.equal((await req(commentUrl)).status, 404);
  assert.ok(!(await req('/api/community/bookmarks', { token: tokenB })).data.posts.some((p) => p.id === P.id));

  // 8. Dọn dữ liệu: xóa bài kéo theo bình luận/báo cáo (CASCADE)
  assert.equal((await req(`/api/community/posts/${P.id}`, { method: 'DELETE', token: tokenA })).status, 200);
  assert.equal((await req(`/api/community/posts/${Q.id}`, { method: 'DELETE', token: tokenA })).status, 200);
  const afterDelete = await req('/api/admin/community/reports', { token: adminToken });
  assert.ok(!afterDelete.data.reports.some((r) => r.post?.id === P.id));
});
