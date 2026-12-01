import { config } from '../config.js';

const { baseUrl, apiKey, baseCollection, warehouseDataset } = config.synapseOne;

function extractJsonFromText(text) {
  if (!text || typeof text !== 'string') return null;
  const cleaned = text.trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

export async function synapseRequest(path, { method = 'GET', body, timeoutMs = 8000 } = {}) {
  if (!apiKey) {
    return { ok: false, status: 0, error: 'SYNAPSEONE_API_KEY is not configured', latencyMs: 0 };
  }
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { 'X-API-Key': apiKey };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
      latencyMs: Date.now() - started
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err.name === 'AbortError' ? 'Request timeout' : err.message,
      latencyMs: Date.now() - started
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getSynapseHealth() {
  if (!apiKey) {
    return {
      configured: false,
      baseUrl,
      services: {}
    };
  }
  const [gateway, auth, inference, geo, faststore, warehouse] = await Promise.all([
    synapseRequest('/health', { timeoutMs: 5000 }),
    synapseRequest('/v1/auth/verify', { timeoutMs: 5000 }),
    synapseRequest('/v1/inference/health', { timeoutMs: 5000 }),
    synapseRequest(`/v1/base/collections/${baseCollection}/geo/stats`, { timeoutMs: 5000 }),
    synapseRequest('/v1/faststore/stats', { timeoutMs: 5000 }),
    synapseRequest(`/v1/warehouse/datasets/${warehouseDataset}`, { timeoutMs: 5000 })
  ]);

  return {
    configured: true,
    baseUrl,
    services: {
      gateway: { ok: gateway.ok, status: gateway.status, latencyMs: gateway.latencyMs },
      auth: { ok: auth.ok, valid: Boolean(auth.data?.valid), orgId: auth.data?.org_id || null, latencyMs: auth.latencyMs },
      inference: {
        ok: inference.ok,
        models: inference.data?.models || null,
        latencyMs: inference.latencyMs
      },
      synapseBaseGeo: {
        ok: geo.ok,
        collection: baseCollection,
        features: geo.data?.features ?? null,
        latencyMs: geo.latencyMs
      },
      faststore: {
        ok: faststore.ok,
        backend: faststore.data?.backend || null,
        keys: faststore.data?.keys ?? null,
        latencyMs: faststore.latencyMs
      },
      warehouse: {
        ok: warehouse.ok,
        dataset: warehouseDataset,
        rowCount: warehouse.data?.rowCount ?? null,
        latencyMs: warehouse.latencyMs
      }
    }
  };
}

function roundToThousand(n) {
  return Math.max(10000, Math.round(n / 1000) * 1000);
}

function buildLocalAiFallback({ imageFilename, hintText, originalPrice, quantity, pickupEnd, storageNote, allergens }) {
  const text = `${imageFilename || ''} ${hintText || ''}`.toLowerCase();
  let category = 'Mixed Box';
  let title = 'Gói Thực Phẩm Bất Ngờ Cuối Ngày';
  let description =
    'Tuyển chọn các món ăn còn tươi ngon trong ngày từ cửa hàng địa phương tại Đà Nẵng, đóng gói gọn gàng để cứu thực phẩm và tiết kiệm chi phí.';
  let suggestedAllergens = ['Cần cửa hàng xác nhận thành phần dị ứng'];

  if (/cafe|cà phê|ca phe|coffee|cold brew|trà|tra|tea|latte|espresso|matcha/.test(text)) {
    category = 'Cafe Box';
    title = 'Cafe Surprise Box — Đồ Uống & Bánh Chiều';
    description =
      'Tuyển chọn đồ uống pha chế trong ngày (cà phê, trà trái cây) kèm bánh ngọt hoặc sandwich cuối buổi từ quán cafe tại Đà Nẵng.';
    suggestedAllergens = ['Sữa', 'Caffeine', 'Bột mì (nếu kèm bánh)'];
  } else if (/banh|bread|pastry|croissant|cake|muffin|tart|bakery|kem|bông lan/.test(text)) {
    category = 'Bakery Box';
    title = 'Bakery Surprise Box — Bánh Tươi Cuối Ngày';
    description =
      'Gồm 3–4 loại bánh nướng trong ngày (bánh mì, bánh ngọt, pastry tùy mẻ cuối ngày) còn thơm ngon, thích hợp ăn tối hoặc bữa sáng hôm sau.';
    suggestedAllergens = ['Bột mì (Gluten)', 'Trứng', 'Sữa/Bơ'];
  } else if (/noodle|ramen|udon|hu tieu|hủ tiếu|\bbun\b|\bpho\b|\bmi\b|mì|bún|phở|mỳ|\bmy\b/.test(text)) {
    category = 'Noodle Box';
    title = 'Noodle Rescue Box — Mỳ, Bún, Phở Cuối Ca';
    description =
      'Các phần mỳ, bún, phở hoặc hủ tiếu nấu trong ngày còn dư cuối ca, đóng gói gọn gàng, ăn ngon nhất khi dùng sớm trong buổi tối.';
    suggestedAllergens = ['Bột mì (Gluten)', 'Đậu nành / nước dùng (cần xác nhận)'];
  } else if (/com|bun|mi|lunch|trua|suat|ga|thit|pho|rice|meal/.test(text)) {
    category = 'Lunch Box';
    title = 'Lunch Rescue Box — Suất Ăn Chế Biến Trong Ngày';
    description =
      'Suất ăn chế biến nóng trong ngày còn dư phần chuẩn bị, cân đối dinh dưỡng, phù hợp cho sinh viên và người đi làm tại Đà Nẵng.';
    suggestedAllergens = ['Đậu nành / Gia vị (cần xác nhận)'];
  } else if (/salad|healthy|chay|rau|trai cay|fruit|yogurt|smoothie|bowl/.test(text)) {
    category = 'Healthy Box';
    title = 'Healthy Green Box — Rau Trái & Đồ Ăn Lành Mạnh';
    description =
      'Gói thực phẩm thanh đạm gồm salad, trái cây hoặc món ít dầu mỡ còn trong ngày, giữ độ tươi ngon và giảm lãng phí thực phẩm.';
    suggestedAllergens = ['Có thể chứa hạt / mè (cần xác nhận)'];
  }

  const orig = Number(originalPrice) > 0 ? Number(originalPrice) : 90000;
  const suggestedPrice = roundToThousand(orig * 0.42);
  const missingFields = [];
  if (!pickupEnd) missingFields.push('Khung giờ / hạn chót nhận hàng');
  if (!storageNote) missingFields.push('Điều kiện bảo quản (nhiệt độ phòng / ngăn mát)');
  if (!allergens || allergens.length === 0) missingFields.push('Thành phần dị ứng cần công bố');
  if (!quantity) missingFields.push('Số lượng gói mở bán');

  return {
    title,
    category,
    description,
    suggestedPrice,
    suggestedOriginalPrice: orig,
    suggestedAllergens,
    missingFields,
    safetyNotice:
      'Lưu ý an toàn: AI chỉ gợi ý tên, mô tả và mức giá tham khảo. Cửa hàng bắt buộc tự kiểm tra và xác nhận hạn sử dụng, tình trạng bảo quản và thành phần dị ứng trước khi đăng.',
    aiSource: 'local-rule-fallback'
  };
}

export async function generateBoxWithAI(input) {
  const {
    imageFilename = '',
    hintText = '',
    originalPrice = 100000,
    quantity = 5,
    pickupEnd = '',
    storageNote = '',
    allergens = '',
    storeName = ''
  } = input;

  const fallback = buildLocalAiFallback({
    imageFilename,
    hintText,
    originalPrice,
    quantity,
    pickupEnd,
    storageNote,
    allergens
  });

  if (!apiKey) {
    return fallback;
  }

  const orig = Number(originalPrice) > 0 ? Number(originalPrice) : 100000;
  const prompt = [
    'Tạo 1 JSON gói thực phẩm dư thừa tại Đà Nẵng (không markdown, không suy đoán hạn dùng/an toàn).',
    'category chỉ chọn: "Bakery Box" | "Lunch Box" | "Healthy Box" | "Mixed Box" | "Cafe Box" | "Noodle Box" (Noodle Box = mỳ/bún/phở/hủ tiếu; Lunch Box = cơm; Cafe Box = nước uống).',
    `Input: store="${storeName}", hint="${hintText}", originalPrice=${orig}, qty=${quantity}, pickupEnd="${pickupEnd}", storage="${storageNote}", allergens="${allergens}".`,
    'Schema: {"title":"...","category":"Bakery Box","description":"Mô tả ngắn 1-2 câu","suggestedPrice":40000,"suggestedAllergens":["..."],"missingFields":["..."]}'
  ].join('\n');

  const res = await synapseRequest('/v1/inference/chat/completions', {
    method: 'POST',
    timeoutMs: 16000,
    body: {
      messages: [
        { role: 'system', content: 'Trả lời ngắn gọn chỉ bằng 1 JSON object hợp lệ.' },
        { role: 'user', content: prompt }
      ],
      max_tokens: 1500,
      temperature: 0.2
    }
  });

  const msg = res.data?.choices?.[0]?.message;
  const content = msg?.content || msg?.reasoning || '';
  const parsed = extractJsonFromText(content);
  if (!res.ok || !parsed || !parsed.title) {
    return {
      ...fallback,
      synapseStatus: res.status,
      synapseError: res.error || (res.ok ? 'Could not parse JSON from model' : 'API error')
    };
  }

  const allowedCategories = ['Bakery Box', 'Lunch Box', 'Healthy Box', 'Mixed Box', 'Cafe Box', 'Noodle Box'];
  const safeCategory = allowedCategories.includes(parsed.category) ? parsed.category : fallback.category;
  const parsedPrice = Number(parsed.suggestedPrice);
  const safePrice =
    Number.isFinite(parsedPrice) && parsedPrice >= 10000 && parsedPrice < orig
      ? roundToThousand(parsedPrice)
      : fallback.suggestedPrice;

  return {
    title: String(parsed.title).slice(0, 90),
    category: safeCategory,
    description: String(parsed.description || fallback.description).slice(0, 400),
    suggestedPrice: safePrice,
    suggestedOriginalPrice: orig,
    suggestedAllergens: Array.isArray(parsed.suggestedAllergens) && parsed.suggestedAllergens.length
      ? parsed.suggestedAllergens.map(String).slice(0, 6)
      : fallback.suggestedAllergens,
    missingFields: Array.isArray(parsed.missingFields) && parsed.missingFields.length
      ? parsed.missingFields.map(String)
      : fallback.missingFields,
    safetyNotice: fallback.safetyNotice,
    aiSource: 'synapseone-llm',
    model: res.data?.model || 'synapseone',
    latencyMs: res.latencyMs
  };
}

export async function askBusinessAssistantWithAI({ store, metrics, question }) {
  const localInsights = [
    metrics.peakWindow
      ? `Khung giờ có nhiều lượt đặt nhất của cửa hàng là ${metrics.peakWindow}.`
      : 'Chưa đủ dữ liệu khung giờ; khuyến nghị mở bán thử khung 17:30–20:00.',
    metrics.topCategory
      ? `Loại gói bán tốt nhất là ${metrics.topCategory} (tỷ lệ bán thành công ${metrics.sellThroughRate}%).`
      : 'Bakery Box và Lunch Box thường có tốc độ đặt nhanh nhất vào cuối buổi.',
    metrics.unsoldCount > 0
      ? `Hiện có ${metrics.unsoldCount} gói chưa được đặt hết — thử giảm 10% giá gói hoặc đăng sớm hơn 30 phút để tăng Smart Match.`
      : 'Tỷ lệ tiêu thụ hiện tại rất tốt, có thể tăng thêm 1–2 gói vào cuối tuần.'
  ];

  if (!apiKey) {
    return {
      answer: localInsights.join(' '),
      insights: localInsights,
      aiSource: 'local-rule-fallback'
    };
  }

  const prompt = [
    `Bạn là LOOP Business Assistant cho cửa hàng "${store.name}" tại quận ${store.district}, TP. Đà Nẵng.`,
    'Dữ liệu thực tế từ hệ thống:',
    JSON.stringify(metrics),
    `Câu hỏi của chủ cửa hàng: "${question || 'Phân tích hiệu quả bán gói thực phẩm dư thừa tuần này và đề xuất tối ưu'}"`,
    'Hãy trả lời ngắn gọn bằng tiếng Việt (tối đa 4 gạch đầu dòng thực tế dựa đúng trên số liệu trên, không bịa số liệu mới). Trả về JSON: {"answer":"tóm tắt 1 đoạn ngắn","insights":["gợi ý 1","gợi ý 2","gợi ý 3"]}'
  ].join('\n');

  const res = await synapseRequest('/v1/inference/chat/completions', {
    method: 'POST',
    timeoutMs: 14000,
    body: {
      messages: [
        { role: 'system', content: 'Trả lời bằng JSON hợp lệ, bám sát số liệu đầu vào.' },
        { role: 'user', content: prompt }
      ],
      max_tokens: 900,
      temperature: 0.3
    }
  });

  const parsed = extractJsonFromText(res.data?.choices?.[0]?.message?.content);
  if (!res.ok || !parsed?.answer) {
    return {
      answer: localInsights.join(' '),
      insights: localInsights,
      aiSource: 'local-rule-fallback'
    };
  }

  return {
    answer: String(parsed.answer),
    insights: Array.isArray(parsed.insights) ? parsed.insights.map(String) : localInsights,
    aiSource: 'synapseone-llm',
    model: res.data?.model || 'synapseone',
    latencyMs: res.latencyMs
  };
}

export async function syncStoreGeo(store) {
  if (!apiKey) return { ok: false, skipped: true };
  return synapseRequest(`/v1/base/collections/${baseCollection}/geo/features`, {
    method: 'POST',
    timeoutMs: 5000,
    body: {
      features: [
        {
          type: 'Feature',
          id: `store-${store.id}`,
          properties: {
            storeId: store.id,
            name: store.name,
            district: store.district,
            category: store.category
          },
          geometry: {
            type: 'Point',
            coordinates: [Number(store.lng), Number(store.lat)]
          }
        }
      ]
    }
  });
}

export async function queryNearbyStoresGeo(lng, lat, radiusMeters = 5000) {
  if (!apiKey) return { ok: false, skipped: true };
  return synapseRequest(`/v1/base/collections/${baseCollection}/geo/near`, {
    method: 'POST',
    timeoutMs: 5000,
    body: {
      lng: Number(lng),
      lat: Number(lat),
      radiusMeters: Number(radiusMeters),
      limit: 50
    }
  });
}

export async function acquireBoxLock(boxId, owner = 'loop-checkout') {
  if (!apiKey) return { ok: true, localOnly: true, acquired: true, token: null };
  const res = await synapseRequest(`/v1/faststore/locks/loop-box-${boxId}/acquire`, {
    method: 'POST',
    timeoutMs: 3000,
    body: { ttlMs: 5000, owner }
  });
  if (!res.ok) {
    // Graceful degradation: never block user checkout if external cache is transiently unreachable
    return { ok: true, fallback: true, acquired: true, token: null };
  }
  return { ok: true, ...res.data };
}

export async function releaseBoxLock(boxId, token) {
  if (!apiKey || !token) return { ok: true, skipped: true };
  return synapseRequest(`/v1/faststore/locks/loop-box-${boxId}/release`, {
    method: 'POST',
    timeoutMs: 3000,
    body: { token }
  });
}

export async function pushRescueAnalytics({ orderCode, district, boxesRescued, savedVnd }) {
  if (!apiKey) return { ok: false, skipped: true };
  return synapseRequest(`/v1/warehouse/datasets/${warehouseDataset}/rows`, {
    method: 'POST',
    timeoutMs: 5000,
    body: {
      rows: [
        {
          order_code: String(orderCode),
          district: String(district),
          boxes_rescued: Number(boxesRescued),
          saved_vnd: Number(savedVnd)
        }
      ]
    }
  });
}

export async function sendSynapseNotification({ recipient, subject, body }) {
  if (!apiKey) return { ok: false, skipped: true };
  return synapseRequest('/v1/notifications', {
    method: 'POST',
    timeoutMs: 4000,
    body: {
      channel: 'in_app',
      recipient: String(recipient),
      subject: String(subject),
      body: String(body)
    }
  });
}
