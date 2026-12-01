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

test('Order Status Tracking lifecycle: pending -> confirmed -> preparing -> handed_over -> completed & cancel restore', async () => {
  const rescuerLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'rescuer' } });
  const storeLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'store' } });
  const rescuerToken = rescuerLogin.data.token;
  const storeToken = storeLogin.data.token;

  // Box 1 belongs to store 1
  const boxBefore = await req('/api/boxes/1', { token: rescuerToken });
  assert.equal(boxBefore.status, 200);
  const initialQty = boxBefore.data.box.quantityLeft;

  // 1. Place order -> starts in 'pending' (Chờ xác nhận)
  const order1Res = await req('/api/orders', {
    method: 'POST',
    token: rescuerToken,
    body: { boxId: 1, quantity: 1, paymentMethod: 'momo' }
  });
  assert.equal(order1Res.status, 201);
  const order1Id = order1Res.data.order.id;
  assert.equal(order1Res.data.order.status, 'pending');
  assert.equal(order1Res.data.order.statusLabel, 'Chờ xác nhận');
  assert.equal(order1Res.data.order.history.length, 1);

  // 2. Store transitions: pending -> confirmed -> preparing -> handed_over
  const sConfirmed = await req(`/api/store/orders/${order1Id}/status`, {
    method: 'PATCH',
    token: storeToken,
    body: { status: 'confirmed' }
  });
  assert.equal(sConfirmed.status, 200);
  assert.equal(sConfirmed.data.order.status, 'confirmed');
  assert.equal(sConfirmed.data.order.statusLabel, 'Đã xác nhận');

  const sPreparing = await req(`/api/store/orders/${order1Id}/status`, {
    method: 'PATCH',
    token: storeToken,
    body: { status: 'preparing' }
  });
  assert.equal(sPreparing.status, 200);
  assert.equal(sPreparing.data.order.status, 'preparing');
  assert.equal(sPreparing.data.order.statusLabel, 'Đang chuẩn bị');

  // Rescuer cannot cancel after order is preparing
  const badCancel = await req(`/api/orders/${order1Id}/cancel`, {
    method: 'POST',
    token: rescuerToken,
    body: { reason: 'Test late cancel' }
  });
  assert.equal(badCancel.status, 400);

  const sHanded = await req(`/api/store/orders/${order1Id}/status`, {
    method: 'PATCH',
    token: storeToken,
    body: { status: 'handed_over' }
  });
  assert.equal(sHanded.status, 200);
  assert.equal(sHanded.data.order.status, 'handed_over');
  assert.equal(sHanded.data.order.statusLabel, 'Đã bàn giao');

  // Cannot move backwards
  const badBackward = await req(`/api/store/orders/${order1Id}/status`, {
    method: 'PATCH',
    token: storeToken,
    body: { status: 'confirmed' }
  });
  assert.equal(badBackward.status, 400);

  // 3. Rescuer confirms receipt -> completed (Đã hoàn thành)
  const sCompleted = await req(`/api/orders/${order1Id}/confirm-received`, {
    method: 'POST',
    token: rescuerToken,
    body: {}
  });
  assert.equal(sCompleted.status, 200);
  assert.equal(sCompleted.data.order.status, 'completed');
  assert.equal(sCompleted.data.order.statusLabel, 'Đã hoàn thành');
  assert.equal(sCompleted.data.order.history.length, 5);

  // 4. Cancel flow: place order 2 -> cancel while pending -> inventory restored
  const order2Res = await req('/api/orders', {
    method: 'POST',
    token: rescuerToken,
    body: { boxId: 1, quantity: 1, paymentMethod: 'cash' }
  });
  assert.equal(order2Res.status, 201);
  const order2Id = order2Res.data.order.id;

  const cancelRes = await req(`/api/orders/${order2Id}/cancel`, {
    method: 'POST',
    token: rescuerToken,
    body: { reason: 'Bận lịch đột xuất' }
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.order.status, 'cancelled');
  assert.equal(cancelRes.data.order.statusLabel, 'Đã hủy');
  assert.equal(cancelRes.data.order.cancelReason, 'Bận lịch đột xuất');

  const boxAfterCancel = await req('/api/boxes/1', { token: rescuerToken });
  assert.equal(boxAfterCancel.data.box.quantityLeft, initialQty - 1);

  // 5. Filter & counts check in /api/orders/mine
  const mine = await req('/api/orders/mine?status=cancelled', { token: rescuerToken });
  assert.equal(mine.status, 200);
  assert.ok(mine.data.counts.cancelled >= 1);
  assert.ok(mine.data.counts.pending >= 1);
  assert.ok(mine.data.counts.completed >= 1);
  assert.ok(mine.data.orders.every((o) => o.normalizedStatus === 'cancelled'));
});

test('Reviews (provider + pickup), Feedback & Account/Product Reporting flow', async () => {
  const rescuerLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'rescuer' } });
  const storeLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'store' } });
  const adminLogin = await req('/api/auth/demo-login', { method: 'POST', body: { role: 'admin' } });

  const rescuerToken = rescuerLogin.data.token;
  const storeToken = storeLogin.data.token;
  const adminToken = adminLogin.data.token;

  // 1. Check pending completed orders available for review
  const revMineBefore = await req('/api/reviews/mine', { token: rescuerToken });
  assert.equal(revMineBefore.status, 200);
  assert.ok(revMineBefore.data.pendingReviewOrders.length >= 1);
  const targetOrderId = revMineBefore.data.pendingReviewOrders[0].id;

  // 2. Submit review (đánh giá người cho + trải nghiệm nhận)
  const createRev = await req('/api/reviews', {
    method: 'POST',
    token: rescuerToken,
    body: {
      orderId: targetOrderId,
      providerRating: 5,
      pickupRating: 4,
      tags: ['Thân thiện', 'Đúng giờ'],
      comment: 'Bánh ngon, chủ tiệm rất niềm nở!'
    }
  });
  assert.equal(createRev.status, 201);
  assert.equal(createRev.data.review.providerRating, 5);
  assert.equal(createRev.data.review.pickupRating, 4);
  const reviewId = createRev.data.review.id;

  // Duplicate review rejected
  const dupRev = await req('/api/reviews', {
    method: 'POST',
    token: rescuerToken,
    body: { orderId: targetOrderId, providerRating: 5, pickupRating: 5 }
  });
  assert.equal(dupRev.status, 409);

  // Store replies to review
  const replyRes = await req(`/api/reviews/${reviewId}/reply`, {
    method: 'POST',
    token: storeToken,
    body: { reply: 'Cảm ơn bạn đã ủng hộ tiệm!' }
  });
  assert.equal(replyRes.status, 200);
  assert.equal(replyRes.data.review.storeReply, 'Cảm ơn bạn đã ủng hộ tiệm!');

  // 3. Submit feedback + Admin replies
  const fbCreate = await req('/api/feedbacks', {
    method: 'POST',
    token: rescuerToken,
    body: {
      category: 'feature',
      mood: 'love',
      storeId: 1,
      subject: 'Thêm bộ lọc theo khung giờ tối',
      message: 'Rất thích giao diện mới, mong thêm lọc nhanh sau 19h.'
    }
  });
  assert.equal(fbCreate.status, 201);
  const fbId = fbCreate.data.feedback.id;

  const fbAdminReply = await req(`/api/admin/feedbacks/${fbId}`, {
    method: 'PATCH',
    token: adminToken,
    body: { status: 'responded', adminReply: 'Đã ghi nhận vào lộ trình bản cập nhật tới!' }
  });
  assert.equal(fbAdminReply.status, 200);
  assert.equal(fbAdminReply.data.feedback.status, 'responded');

  // 4. Report product (box) + Admin moderates (pause_box)
  const targets = await req('/api/reports/targets', { token: rescuerToken });
  assert.equal(targets.status, 200);
  assert.ok(targets.data.boxes.length > 0);
  assert.ok(targets.data.stores.length > 0);
  assert.ok(targets.data.users.length > 0);

  const reportRes = await req('/api/reports', {
    method: 'POST',
    token: rescuerToken,
    body: {
      targetType: 'box',
      targetId: 2,
      severity: 'high',
      reason: 'Thiếu hoặc sai thông tin dị ứng / bảo quản',
      description: 'Gói bánh cần ghi chú rõ thành phần sữa và đậu phộng.'
    }
  });
  assert.equal(reportRes.status, 201);
  assert.equal(reportRes.data.report.status, 'pending');
  const reportId = reportRes.data.report.id;

  // Admin resolves report and pauses box 2
  const modRes = await req(`/api/admin/reports/${reportId}`, {
    method: 'PATCH',
    token: adminToken,
    body: {
      status: 'resolved',
      resolutionNote: 'Đã tạm ẩn gói để cửa hàng bổ sung nhãn dị ứng.',
      moderationAction: 'pause_box'
    }
  });
  assert.equal(modRes.status, 200);
  assert.equal(modRes.data.report.status, 'resolved');

  const adminCommunity = await req('/api/admin/community', { token: adminToken });
  assert.equal(adminCommunity.status, 200);
  assert.ok(adminCommunity.data.reports.length >= 1);
  assert.ok(adminCommunity.data.feedbacks.length >= 1);
  assert.ok(adminCommunity.data.reviews.length >= 1);
});
