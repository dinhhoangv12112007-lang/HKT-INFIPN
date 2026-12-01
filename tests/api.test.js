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

async function req(urlPath, { method = 'GET', token, body } = {}) {
  const headers = {};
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
  const adminLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'admin' } });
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
