import { db } from '../db.js';
import { pushRescueAnalytics } from './synapseone.js';

export const ORDER_STATUS_META = {
  pending: {
    key: 'pending',
    label: 'Chờ xác nhận',
    shortLabel: 'Chờ xác nhận',
    stepIndex: 1,
    description: 'Đơn đã được tạo và đang chờ cửa hàng xác nhận giữ gói thực phẩm.'
  },
  reserved: {
    key: 'pending',
    label: 'Chờ xác nhận',
    shortLabel: 'Chờ xác nhận',
    stepIndex: 1,
    description: 'Đơn đã được tạo và đang chờ cửa hàng xác nhận giữ gói thực phẩm.'
  },
  confirmed: {
    key: 'confirmed',
    label: 'Đã xác nhận',
    shortLabel: 'Đã xác nhận',
    stepIndex: 2,
    description: 'Cửa hàng đã xác nhận đơn và giữ suất thực phẩm cho bạn.'
  },
  preparing: {
    key: 'preparing',
    label: 'Đang chuẩn bị',
    shortLabel: 'Đang chuẩn bị',
    stepIndex: 3,
    description: 'Cửa hàng đang đóng gói Surprise Box đúng điều kiện bảo quản.'
  },
  handed_over: {
    key: 'handed_over',
    label: 'Đã bàn giao',
    shortLabel: 'Đã bàn giao',
    stepIndex: 4,
    description: 'Cửa hàng đã bàn giao gói thực phẩm cho bạn / người nhận.'
  },
  picked_up: {
    key: 'completed',
    label: 'Đã hoàn thành',
    shortLabel: 'Hoàn thành',
    stepIndex: 5,
    description: 'Giao dịch hoàn tất. Giá trị giải cứu đã được ghi nhận vào LOOP Impact!'
  },
  completed: {
    key: 'completed',
    label: 'Đã hoàn thành',
    shortLabel: 'Hoàn thành',
    stepIndex: 5,
    description: 'Giao dịch hoàn tất. Giá trị giải cứu đã được ghi nhận vào LOOP Impact!'
  },
  cancelled: {
    key: 'cancelled',
    label: 'Đã hủy',
    shortLabel: 'Đã hủy',
    stepIndex: 0,
    description: 'Đơn hàng đã bị hủy và số lượng gói đã được hoàn lại cho cửa hàng.'
  }
};

export const VALID_TARGET_STATUSES = ['pending', 'confirmed', 'preparing', 'handed_over', 'picked_up', 'completed', 'cancelled'];

const DEFAULT_NOTES = {
  pending: 'Đơn hàng đã được tạo trên hệ thống LOOP.',
  confirmed: 'Cửa hàng đã xác nhận đơn và giữ gói thực phẩm cho bạn.',
  preparing: 'Cửa hàng đang chuẩn bị & đóng gói Surprise Box.',
  handed_over: 'Cửa hàng đã bàn giao gói thực phẩm tại quầy.',
  picked_up: 'Đơn hàng đã hoàn thành và ghi nhận vào LOOP Impact.',
  completed: 'Người mua đã xác nhận nhận đủ hàng — đơn hoàn thành!',
  cancelled: 'Đơn hàng đã bị hủy.'
};

const STORE_TRANSITION_ORDER = ['pending', 'confirmed', 'preparing', 'handed_over', 'completed'];

export function normalizeStatusKey(status) {
  if (status === 'reserved') return 'pending';
  if (status === 'picked_up') return 'completed';
  return status;
}

export function getStatusMeta(status) {
  return ORDER_STATUS_META[status] || ORDER_STATUS_META.pending;
}

export function getOrderHistory(orderId) {
  return db
    .prepare(
      `
      SELECT id, orderId, status, note, actorRole, actorName, createdAt
      FROM order_status_history
      WHERE orderId = ?
      ORDER BY id ASC
    `
    )
    .all(orderId)
    .map((h) => ({
      ...h,
      normalizedStatus: normalizeStatusKey(h.status),
      statusLabel: getStatusMeta(h.status).label
    }));
}

export function enrichOrder(order) {
  if (!order) return null;
  const normalized = normalizeStatusKey(order.status);
  const meta = getStatusMeta(order.status);
  const history = getOrderHistory(order.id);
  return {
    ...order,
    normalizedStatus: normalized,
    statusLabel: meta.label,
    statusDescription: meta.description,
    stepIndex: meta.stepIndex,
    canCancelByRescuer: ['pending', 'confirmed'].includes(normalized),
    canConfirmByRescuer: normalized === 'handed_over',
    history
  };
}

/**
 * Transitions an order to a new status with validation, timestamps, audit history,
 * inventory restore on cancel, user notification, and Synapse Warehouse sync on completion.
 */
export async function transitionOrderStatus({
  orderId,
  nextStatus,
  actor,
  note = '',
  cancelReason = '',
  viaQr = false
}) {
  if (!VALID_TARGET_STATUSES.includes(nextStatus)) {
    const err = new Error('Trạng thái đơn hàng không hợp lệ.');
    err.status = 400;
    throw err;
  }

  const order = db
    .prepare(
      `
      SELECT o.*, s.district AS storeDistrict, s.ownerUserId, s.name AS storeName, fb.title AS boxTitle
      FROM orders o
      JOIN stores s ON s.id = o.storeId
      JOIN food_boxes fb ON fb.id = o.boxId
      WHERE o.id = ?
    `
    )
    .get(orderId);

  if (!order) {
    const err = new Error('Không tìm thấy đơn hàng.');
    err.status = 404;
    throw err;
  }

  const currentNorm = normalizeStatusKey(order.status);
  const nextNorm = normalizeStatusKey(nextStatus);

  if (currentNorm === 'completed') {
    const err = new Error(`Đơn ${order.orderCode} đã hoàn thành trước đó.`);
    err.status = 409;
    throw err;
  }
  if (currentNorm === 'cancelled') {
    const err = new Error(`Đơn ${order.orderCode} đã bị hủy trước đó.`);
    err.status = 400;
    throw err;
  }

  if (nextNorm === currentNorm && !viaQr) {
    const err = new Error(`Đơn hàng đang ở trạng thái "${getStatusMeta(nextStatus).label}".`);
    err.status = 409;
    throw err;
  }

  // Permission & state machine guard
  if (actor.role === 'rescuer') {
    if (order.userId !== actor.id) {
      const err = new Error('Bạn không có quyền thao tác đơn hàng này.');
      err.status = 403;
      throw err;
    }
    if (nextNorm === 'cancelled') {
      if (!['pending', 'confirmed'].includes(currentNorm)) {
        const err = new Error('Chỉ có thể hủy đơn khi ở trạng thái Chờ xác nhận hoặc Đã xác nhận.');
        err.status = 400;
        throw err;
      }
    } else if (nextNorm === 'completed') {
      if (currentNorm !== 'handed_over') {
        const err = new Error('Bạn chỉ có thể xác nhận hoàn thành sau khi cửa hàng Đã bàn giao.');
        err.status = 400;
        throw err;
      }
    } else {
      const err = new Error('Người mua không thể chuyển sang trạng thái này.');
      err.status = 403;
      throw err;
    }
  } else {
    // store or admin
    if (actor.role !== 'admin' && order.ownerUserId !== actor.id) {
      const err = new Error('Đơn hàng này thuộc cửa hàng khác.');
      err.status = 403;
      throw err;
    }
    if (nextNorm !== 'cancelled' && !viaQr) {
      const curIdx = STORE_TRANSITION_ORDER.indexOf(currentNorm);
      const nextIdx = STORE_TRANSITION_ORDER.indexOf(nextNorm);
      if (nextIdx <= curIdx) {
        const err = new Error('Không thể quay ngược trạng thái đơn hàng.');
        err.status = 400;
        throw err;
      }
    }
  }

  const finalReason = String(cancelReason || note || '').trim();
  const historyNote =
    String(note || '').trim() ||
    (nextNorm === 'cancelled' && finalReason ? `Lý do hủy: ${finalReason}` : DEFAULT_NOTES[nextStatus]);

  db.exec('BEGIN IMMEDIATE');
  try {
    const sets = ['status = ?', "updatedAt = datetime('now')"];
    const params = [nextStatus];

    // Fill intermediate milestone timestamps if jumped (e.g. via QR scan)
    if (['confirmed', 'preparing', 'handed_over', 'completed'].includes(nextNorm) && !order.confirmedAt) {
      sets.push("confirmedAt = datetime('now')");
    }
    if (['preparing', 'handed_over', 'completed'].includes(nextNorm) && !order.preparingAt) {
      sets.push("preparingAt = datetime('now')");
    }
    if (['handed_over', 'completed'].includes(nextNorm) && !order.handedOverAt) {
      sets.push("handedOverAt = datetime('now')");
    }
    if (nextNorm === 'completed') {
      sets.push("pickedUpAt = datetime('now')");
    }
    if (nextNorm === 'cancelled') {
      sets.push("cancelledAt = datetime('now')");
      sets.push('cancelReason = ?');
      params.push(finalReason || 'Hủy theo yêu cầu');

      // Restore box inventory atomically
      db.prepare(
        `
        UPDATE food_boxes
        SET quantityLeft = quantityLeft + ?,
            status = CASE WHEN status = 'sold_out' THEN 'active' ELSE status END
        WHERE id = ?
      `
      ).run(order.quantity, order.boxId);
    }

    params.push(order.id);
    db.prepare(`UPDATE orders SET ${sets.join(', ')} WHERE id = ?`).run(...params);

    db.prepare(
      `
      INSERT INTO order_status_history (orderId, status, note, actorRole, actorName)
      VALUES (?, ?, ?, ?, ?)
    `
    ).run(order.id, nextStatus, historyNote, actor.role || 'system', actor.name || 'Hệ thống');

    const notifTitleByStatus = {
      confirmed: `Đơn ${order.orderCode} đã được xác nhận`,
      preparing: `Cửa hàng đang chuẩn bị đơn ${order.orderCode}`,
      handed_over: `Đơn ${order.orderCode} đã bàn giao — vui lòng kiểm tra & hoàn tất`,
      completed: `Cứu thành công ${order.boxTitle}!`,
      cancelled: `Đơn ${order.orderCode} đã được hủy`
    };
    const notifBodyByStatus = {
      confirmed: `${order.storeName} đã xác nhận giữ ${order.quantity} gói cho bạn (${order.pickupWindow}).`,
      preparing: `${order.storeName} đang đóng gói ${order.boxTitle} để sẵn sàng trao tay.`,
      handed_over: `${order.storeName} đã đánh dấu bàn giao gói thực phẩm. Nhấn "Đã nhận hàng" để hoàn tất & cộng điểm Impact!`,
      completed: `Cảm ơn bạn đã nhận đơn ${order.orderCode}. Bạn vừa tiết kiệm ${order.savedVnd.toLocaleString('vi-VN')}đ và cứu ${order.weightKg} kg thực phẩm!`,
      cancelled: finalReason ? `Lý do: ${finalReason}` : `Đơn ${order.orderCode} tại ${order.storeName} đã được hủy.`
    };

    db.prepare(
      `
      INSERT INTO notifications (userId, type, title, body, boxId)
      VALUES (?, ?, ?, ?, ?)
    `
    ).run(
      order.userId,
      nextNorm === 'completed' ? 'impact' : 'order',
      notifTitleByStatus[nextNorm] || `Cập nhật đơn ${order.orderCode}`,
      notifBodyByStatus[nextNorm] || historyNote,
      order.boxId
    );

    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }

  let warehouseSynced = false;
  if (nextNorm === 'completed') {
    const syncRes = await pushRescueAnalytics({
      orderCode: order.orderCode,
      district: order.storeDistrict,
      boxesRescued: order.quantity,
      savedVnd: order.savedVnd
    });
    warehouseSynced = Boolean(syncRes.ok);
  }

  const updated = db
    .prepare(
      `
      SELECT o.*, fb.title AS boxTitle, fb.category AS boxCategory, fb.allergens, fb.storageCondition,
        s.name AS storeName, s.address AS storeAddress, s.district AS storeDistrict,
        u.name AS customerName, u.phone AS customerPhone
      FROM orders o
      JOIN food_boxes fb ON fb.id = o.boxId
      JOIN stores s ON s.id = o.storeId
      JOIN users u ON u.id = o.userId
      WHERE o.id = ?
    `
    )
    .get(order.id);

  return {
    order: enrichOrder(updated),
    warehouseSynced
  };
}
