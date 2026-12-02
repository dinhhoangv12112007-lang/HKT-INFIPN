// Bộ sản phẩm demo dựng từ ảnh thật trong public/assets/food/.
// - FOOD_STORES: cửa hàng mới (ngoài 7 cửa hàng gốc id 1..7 trong seedIfEmpty). Khóa `key` dùng để gán sản phẩm.
// - FOOD_PRODUCTS: mỗi ảnh = 1 Surprise Box. `store` là id cửa hàng gốc (số) hoặc `key` cửa hàng mới (chuỗi).
//   `legacyTitle`: tiêu đề gói seed cũ cùng vị trí → DB cũ sẽ được cập nhật tại chỗ (giữ id, giữ lịch sử đơn).
// Lưu ý: địa chỉ của các thương hiệu thật chỉ là địa chỉ minh họa hợp lý tại Đà Nẵng, chưa được xác minh.

export const FOOD_STORES = [
  {
    key: 'me-hoa', owner: 'store@loop.dn', name: 'Cơm Nhà Mệ Hoa — Thanh Khê', category: 'restaurant', district: 'Thanh Khê',
    address: '112 Hà Huy Tập, P. Xuân Hà, Q. Thanh Khê, Đà Nẵng', lat: 16.0702, lng: 108.1868, phone: '0905112233',
    description: 'Quán cơm nhà nấu kiểu miền Trung: cơm tấm sườn, thịt kho trứng, cơm hộp văn phòng.', rating: 4.7
  },
  {
    key: 'seoul-bento', owner: 'store@loop.dn', name: 'Seoul Bento — Hòa Khánh', category: 'restaurant', district: 'Liên Chiểu',
    address: '35 Nguyễn Lương Bằng, P. Hòa Khánh Bắc, Q. Liên Chiểu, Đà Nẵng', lat: 16.0745, lng: 108.1522, phone: '0905223344',
    description: 'Cơm hộp kiểu Hàn cho sinh viên Bách Khoa: cơm chiên, gà sốt cay, gà teriyaki.', rating: 4.6
  },
  {
    key: 'hana-bento', owner: 'store2@loop.dn', name: 'Hana Bento & Sushi — An Thượng', category: 'restaurant', district: 'Ngũ Hành Sơn',
    address: '22 An Thượng 2, P. Mỹ An, Q. Ngũ Hành Sơn, Đà Nẵng', lat: 16.0512, lng: 108.2443, phone: '0905334455',
    description: 'Quán Nhật nhỏ khu phố Tây An Thượng: tonkatsu, bento và sushi trong ngày.', rating: 4.8
  },
  {
    key: 'fit-kitchen', owner: 'store2@loop.dn', name: 'Fit Kitchen Đà Nẵng', category: 'healthy', district: 'Hải Châu',
    address: '74 Lê Đình Dương, P. Phước Ninh, Q. Hải Châu, Đà Nẵng', lat: 16.0608, lng: 108.2176, phone: '0905445577',
    description: 'Bếp eat clean nấu theo mẻ: ức gà, gạo lứt, khoai lang và salad giao văn phòng.', rating: 4.8
  },
  {
    key: 'sugar-bloom', owner: 'store2@loop.dn', name: 'Sugar Bloom Cookie & Cupcake', category: 'bakery', district: 'Hải Châu',
    address: '56 Lê Duẩn, P. Thạch Thang, Q. Hải Châu, Đà Nẵng', lat: 16.0716, lng: 108.2178, phone: '0905556688',
    description: 'Tiệm cookie, cupcake và cheesecake bar làm thủ công mỗi ngày.', rating: 4.7
  },
  {
    key: 'hat-xinh', owner: 'store@loop.dn', name: 'Hạt Xinh — Hạt Dinh Dưỡng & Quà Tặng', category: 'grocery', district: 'Liên Chiểu',
    address: '410 Tôn Đức Thắng, P. Hòa Minh, Q. Liên Chiểu, Đà Nẵng', lat: 16.0628, lng: 108.1652, phone: '0905667799',
    description: 'Hạt rang, trái cây sấy và khay quà tặng; xả khay trưng bày, hộp lệch niêm.', rating: 4.6
  },
  {
    key: 'pho-nui', owner: 'store2@loop.dn', name: 'Phố Núi Coffee Roastery', category: 'cafe', district: 'Sơn Trà',
    address: '15 Hồ Nghinh, P. Phước Mỹ, Q. Sơn Trà, Đà Nẵng', lat: 16.0687, lng: 108.2441, phone: '0905778800',
    description: 'Xưởng rang cà phê Arabica Đà Lạt, hộp quà cà phê và hạt dinh dưỡng.', rating: 4.8
  },
  {
    key: 'lan-box', owner: 'store@loop.dn', name: 'Lan Box Bakery — Nguyễn Tri Phương', category: 'bakery', district: 'Thanh Khê',
    address: '88 Nguyễn Tri Phương, P. Chính Gián, Q. Thanh Khê, Đà Nẵng', lat: 16.0592, lng: 108.2012, phone: '0905889911',
    description: 'Tiệm pastry đóng hộp Lan Box: croissant, pain au chocolat, danish ra lò mỗi sáng.', rating: 4.7
  },
  {
    key: 'seven-eleven', owner: 'store2@loop.dn', name: '7-Eleven — Võ Nguyên Giáp', category: 'convenience', district: 'Sơn Trà',
    address: '120 Võ Nguyên Giáp, P. Phước Mỹ, Q. Sơn Trà, Đà Nẵng', lat: 16.0646, lng: 108.2468, phone: '0905990022',
    description: 'Cửa hàng tiện lợi 24/7 gần biển Mỹ Khê: cà phê pha sẵn và bánh mì trong ngày.', rating: 4.5
  },
  {
    key: 'phindeli', owner: 'store2@loop.dn', name: 'Phindeli — Trần Phú', category: 'cafe', district: 'Hải Châu',
    address: '160 Trần Phú, P. Hải Châu 1, Q. Hải Châu, Đà Nẵng', lat: 16.0662, lng: 108.2226, phone: '0905001133',
    description: 'Cà phê phin Việt Nam và combo bánh mì, croissant buổi sáng.', rating: 4.6
  },
  {
    key: 'phuc-long', owner: 'store2@loop.dn', name: 'Phúc Long — Vincom Ngô Quyền', category: 'cafe', district: 'Sơn Trà',
    address: '910A Ngô Quyền, P. An Hải Bắc, Q. Sơn Trà, Đà Nẵng', lat: 16.0716, lng: 108.2299, phone: '0905112244',
    description: 'Trà và cà phê Phúc Long, combo bánh mì thịt và cà phê sữa.', rating: 4.7
  },
  {
    key: 'coffee-house', owner: 'store2@loop.dn', name: 'The Coffee House — Nguyễn Văn Linh', category: 'cafe', district: 'Hải Châu',
    address: '86 Nguyễn Văn Linh, P. Nam Dương, Q. Hải Châu, Đà Nẵng', lat: 16.0603, lng: 108.2118, phone: '0905223355',
    description: 'Cà phê phin, matcha latte, bánh mì que pate và croissant Mama\'s Bakery.', rating: 4.6
  },
  {
    key: 'sung-cafe', owner: 'store@loop.dn', name: 'Sung Cafe — Trần Hưng Đạo', category: 'cafe', district: 'Sơn Trà',
    address: '429 Trần Hưng Đạo, P. An Hải Tây, Q. Sơn Trà, Đà Nẵng', lat: 16.0628, lng: 108.2296, phone: '0905334466',
    description: 'Quán cafe sân vườn ven sông Hàn, nổi tiếng combo bánh mì kem trứng + cafe sữa.', rating: 4.7
  },
  {
    key: 'pasta-corner', owner: 'store2@loop.dn', name: 'Pasta Corner — Hải Châu', category: 'restaurant', district: 'Hải Châu',
    address: '45 Nguyễn Chí Thanh, P. Thuận Phước, Q. Hải Châu, Đà Nẵng', lat: 16.0757, lng: 108.2189, phone: '0905112255',
    description: 'Quán mỳ Ý nhỏ: spaghetti bò bằm, carbonara và mỳ Ý sốt kem nấu theo mẻ.', rating: 4.6
  },
  {
    key: 'my-lan-chau', owner: 'store2@loop.dn', name: 'Mỳ Lan Châu — Đỗ Bá', category: 'restaurant', district: 'Ngũ Hành Sơn',
    address: '18 Đỗ Bá, P. Mỹ An, Q. Ngũ Hành Sơn, Đà Nẵng', lat: 16.0508, lng: 108.2432, phone: '0905223366',
    description: 'Mỳ kéo tay Lan Châu: sợi mì mềm dai, nước dùng ngọt từ xương ống, bò tái và dầu ớt thơm.', rating: 4.7
  },
  {
    key: 'mr-pokki', owner: 'store@loop.dn', name: 'Mr. Pokki — Korean Topokki Buffet', category: 'restaurant', district: 'Thanh Khê',
    address: '27 Lê Đình Lý, P. Vĩnh Trung, Q. Thanh Khê, Đà Nẵng', lat: 16.0629, lng: 108.2079, phone: '0905334477',
    description: 'Buffet topokki và mỳ cay Hàn Quốc: mỳ cay bò mềm, kim chi, nấm kim châm và xúc xích.', rating: 4.6
  }
];

const food = (dir, file) => `/assets/food/${dir}/${file}`;
const EVENING = ['18:00', '21:00'];

export const FOOD_PRODUCTS = [
  // ── 7 sản phẩm đầu thay cho 7 gói seed cũ (giữ đúng cửa hàng 1..6) ──────────────
  {
    store: 1, img: food('bakery', 'bakery-pastry-kraft-box-01.png'), legacyTitle: 'Bakery Surprise Box — Bánh Ngọt & Croissant Cuối Ngày',
    title: 'Khay Pastry Kraft Cuối Ngày — Croissant, Danish & Muffin', category: 'Bakery Box',
    description: 'Hộp kraft 6 chiếc ngẫu nhiên: croissant bơ, pain au chocolat, danish mứt dâu, bánh cuộn quế và muffin socola nướng trong ngày.',
    originalPrice: 180000, rescuePrice: 85000, quantityTotal: 8, quantityLeft: 6, weightKg: 0.8, pickup: ['17:30', '20:30'],
    expiryNote: 'Ngon nhất trong 24 giờ kể từ khi nhận', storageCondition: 'Nhiệt độ phòng thoáng mát, hâm lò 3 phút cho giòn lại',
    allergens: 'Bột mì (Gluten), Trứng, Sữa/Bơ', dietaryTags: ['sweet', 'pastry']
  },
  {
    store: 1, img: food('mixed', 'mixed-box-sandwich-canape-01.png'), legacyTitle: 'Combo Bánh Mì Ngũ Cốc & Sandwich Sinh Viên',
    title: 'Hộp Sandwich & Canapé Tiệc Trà', category: 'Mixed Box',
    description: 'Sandwich tam giác kẹp nguội, trứng, dưa leo kèm canapé vỏ ngàn lớp nhân kem phô mai, cá ngừ — phần dư sau tiệc buổi chiều.',
    originalPrice: 150000, rescuePrice: 69000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.7, pickup: EVENING,
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát 2–6°C',
    allergens: 'Bột mì, Trứng, Sữa, Cá', dietaryTags: ['quick-meal']
  },
  {
    store: 2, img: food('bakery', 'bakery-cookie-dessert-plate-01.png'), legacyTitle: 'Sông Hàn Pastry & Muffin Mystery Box',
    title: 'Khay Bánh Quy Bơ & 3 Loại Sốt Chấm', category: 'Bakery Box',
    description: 'Bánh quy bơ nướng giòn rắc đường kèm 3 hũ sốt chấm: socola hạt phỉ, kem phô mai chip socola và custard vani.',
    originalPrice: 120000, rescuePrice: 55000, quantityTotal: 6, quantityLeft: 3, weightKg: 0.5, pickup: ['17:00', '20:00'],
    expiryNote: 'Bánh dùng trong 2 ngày, sốt dùng trong 24 giờ', storageCondition: 'Sốt để ngăn mát, bánh để hộp kín',
    allergens: 'Bột mì, Trứng, Sữa, Hạt phỉ', dietaryTags: ['sweet', 'pastry', 'cafe']
  },
  {
    store: 3, img: food('bakery', 'bakery-mixed-pastry-tray-01.png'), legacyTitle: 'Lunch Box Cơm Văn Phòng & Bánh Mặn Thanh Khê',
    title: 'Hộp Bông Lan Chà Bông & Bánh Ngàn Lớp', category: 'Bakery Box',
    description: 'Mỗi hộp gồm bông lan chà bông sốt bơ trứng, bánh ngàn lớp đường giòn và 1 bánh quy bơ, đóng hộp trong từng phần.',
    originalPrice: 65000, rescuePrice: 30000, quantityTotal: 8, quantityLeft: 6, weightKg: 0.4, pickup: ['17:30', '20:30'],
    expiryNote: 'Dùng trong 24 giờ', storageCondition: 'Ngăn mát nếu để qua đêm',
    allergens: 'Bột mì, Trứng, Sữa, Thịt heo (chà bông)', dietaryTags: ['pastry']
  },
  {
    store: 4, img: food('healthy', 'healthy-box-ca-hoi-mang-tay-01.png'), legacyTitle: 'Healthy Salad & Granola Bowl Box',
    title: 'Cá Hồi Áp Chảo & Măng Tây Healthy Box', category: 'Healthy Box',
    description: 'Phi lê cá hồi áp chảo chanh vàng, măng tây xanh và salad rau củ trong hộp giấy kraft, nấu trong ngày.',
    originalPrice: 160000, rescuePrice: 75000, quantityTotal: 5, quantityLeft: 3, weightKg: 0.45, pickup: ['16:30', '19:30'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát 2–6°C, hâm nóng nhẹ trước khi ăn',
    allergens: 'Cá hồi', dietaryTags: ['healthy', 'low-sugar']
  },
  {
    store: 5, img: food('bakery', 'bakery-brownie-strawberry-01.png'), legacyTitle: 'Mỹ An Sweet Treat Box (Gần ĐH Kinh Tế)',
    title: 'Hộp 4 Bánh Socola Dâu Tây', category: 'Bakery Box',
    description: '4 bánh gato socola nhiều tầng phủ kem ganache, dâu tây tươi và miếng socola đen, đựng hộp giấy trắng.',
    originalPrice: 140000, rescuePrice: 65000, quantityTotal: 5, quantityLeft: 4, weightKg: 0.5, pickup: EVENING,
    expiryNote: 'Dùng trong 24 giờ', storageCondition: 'Bắt buộc giữ lạnh 2–6°C',
    allergens: 'Bột mì, Trứng, Sữa, Socola', dietaryTags: ['sweet']
  },
  {
    store: 6, img: food('healthy', 'healthy-box-sandwich-ga-01.png'), legacyTitle: 'Hòa Xuân Sourdough & Bagel Rescue Box',
    title: 'Lunch Box Sandwich Gà Nguyên Cám & Rau Củ', category: 'Healthy Box',
    description: '2 sandwich gà xé bánh mì nguyên cám kèm dưa leo, cà rốt, đậu que, kiwi, dâu, khoai tây chiên và sốt hummus.',
    originalPrice: 110000, rescuePrice: 49000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.6, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát 2–6°C',
    allergens: 'Bột mì, Mè (hummus), Sữa', dietaryTags: ['healthy']
  },

  // ── Bánh ngọt ─────────────────────────────────────────────────────────────
  {
    store: 2, img: food('bakery', 'bakery-macaron-tin-01.png'),
    title: 'Hộp Thiếc Bánh Hạnh Nhân Isgro (Hàng Nhập)', category: 'Bakery Box',
    description: 'Hộp thiếc tròn bánh hạnh nhân kiểu Ý nhãn Isgro Pastries: vị vani và socola trắng rưới socola đen, hàng nhập còn hạn ngắn.',
    originalPrice: 220000, rescuePrice: 110000, quantityTotal: 4, quantityLeft: 2, weightKg: 0.4, pickup: ['17:00', '20:00'],
    expiryNote: 'Hạn dùng in trên hộp còn 5 ngày', storageCondition: 'Nhiệt độ phòng, tránh nắng',
    allergens: 'Hạnh nhân, Trứng, Sữa', dietaryTags: ['sweet']
  },
  {
    store: 'lan-box', img: food('bakery', 'bakery-lan-box-pastry-01.png'),
    title: 'Lan Box Pastry — Croissant, Pain au Chocolat & Bánh Gối', category: 'Bakery Box',
    description: 'Hộp giấy Lan Box gồm croissant, pain au chocolat, danish trứng, bánh cuộn nho và bánh gối ngàn lớp nhân mặn ra lò buổi sáng.',
    originalPrice: 150000, rescuePrice: 69000, quantityTotal: 6, quantityLeft: 5, weightKg: 0.7, pickup: EVENING,
    expiryNote: 'Ngon nhất trong 24 giờ', storageCondition: 'Nhiệt độ phòng, hâm lò cho giòn lại',
    allergens: 'Bột mì (Gluten), Trứng, Sữa/Bơ', dietaryTags: ['pastry']
  },

  // ── Cơm ───────────────────────────────────────────────────────────────────
  {
    store: 'me-hoa', img: food('lunch', 'lunch-box-dia-thit-trung-01.png'),
    title: 'Cơm Tấm Sườn Bì Chả Trứng Ốp La', category: 'Lunch Box',
    description: 'Sườn nướng mật ong, bì, chả trứng hấp, lạp xưởng, trứng ốp la, dưa leo cà chua và mỡ hành.',
    originalPrice: 55000, rescuePrice: 28000, quantityTotal: 8, quantityLeft: 5, weightKg: 0.55, pickup: ['19:30', '21:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Giữ ấm hoặc hâm lại bằng lò vi sóng',
    allergens: 'Trứng, Nước mắm, Đậu nành', dietaryTags: ['hot-meal']
  },
  {
    store: 'me-hoa', img: food('lunch', 'lunch-box-com-thit-kho-trung-01.png'),
    title: 'Cơm Thịt Kho Trứng & Cải Luộc', category: 'Lunch Box',
    description: 'Thịt ba chỉ kho nước dừa, 2 nửa trứng kho, cải thìa luộc trên cơm trắng trong hộp inox giữ nhiệt.',
    originalPrice: 50000, rescuePrice: 25000, quantityTotal: 7, quantityLeft: 6, weightKg: 0.5, pickup: ['19:00', '21:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Giữ ấm hoặc hâm lại',
    allergens: 'Trứng, Nước mắm', dietaryTags: ['hot-meal']
  },
  {
    store: 'me-hoa', img: food('lunch', 'lunch-box-com-go-canh-01.png'),
    title: 'Cơm Văn Phòng Hộp Gỗ — Đậu Hũ Nhồi & Canh Rau', category: 'Lunch Box',
    description: 'Cơm trắng, đậu hũ nhồi thịt chiên, chả lụa, súp lơ cà rốt luộc kèm hộp canh rau ngót thịt bằm.',
    originalPrice: 45000, rescuePrice: 22000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.6, pickup: ['13:30', '15:30'],
    expiryNote: 'Dùng trước 19:00 hôm nay', storageCondition: 'Hâm nóng lại trước khi ăn',
    allergens: 'Đậu nành, Nước mắm', dietaryTags: ['hot-meal']
  },
  {
    store: 'seoul-bento', img: food('lunch', 'lunch-box-com-chien-3-ngan-01.png'),
    title: 'Bento Cơm Chiên & Gà Teriyaki 3 Ngăn', category: 'Lunch Box',
    description: 'Cơm chiên trứng, gà nướng sốt teriyaki, gà viên sốt cay kiểu Hàn và salad bắp cải tím.',
    originalPrice: 65000, rescuePrice: 32000, quantityTotal: 8, quantityLeft: 6, weightKg: 0.6, pickup: ['19:00', '21:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Hâm lại bằng lò vi sóng 1–2 phút',
    allergens: 'Trứng, Đậu nành, Mè', dietaryTags: ['hot-meal']
  },
  {
    store: 'seoul-bento', img: food('lunch', 'lunch-box-com-ga-sot-01.png'),
    title: 'Cơm Gà Sốt Cay Hàn Quốc & Trứng Cuộn', category: 'Lunch Box',
    description: 'Cơm trắng rắc mè đen, gà chiên sốt cay ngọt, trứng cuộn tamagoyaki, xúc xích, kim chi và salad.',
    originalPrice: 70000, rescuePrice: 35000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.6, pickup: ['19:00', '21:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Hâm lại bằng lò vi sóng',
    allergens: 'Trứng, Đậu nành, Mè, Bột mì', dietaryTags: ['hot-meal']
  },
  {
    store: 'seoul-bento', img: food('lunch', 'lunch-box-com-ga-chien-01.png'),
    title: 'Combo 2 Hộp Cơm Gà Chiên Giòn & Cơm Chiên', category: 'Lunch Box',
    description: 'Combo 2 hộp: cơm chiên và cơm trắng kèm gà chiên giòn, gà viên sốt cam và salad rau tím, hợp ăn chung 2 người.',
    originalPrice: 120000, rescuePrice: 59000, quantityTotal: 4, quantityLeft: 3, weightKg: 1.1, pickup: ['19:00', '21:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Hâm lại bằng lò vi sóng',
    allergens: 'Trứng, Đậu nành, Bột mì', dietaryTags: ['hot-meal']
  },
  {
    store: 'hana-bento', img: food('lunch', 'lunch-box-com-tonkatsu-01.png'),
    title: 'Cơm Tonkatsu Heo Chiên Xù & Salad', category: 'Lunch Box',
    description: 'Thịt heo chiên xù kiểu Nhật cắt lát, cơm trắng, salad bắp cải cà chua và lát chanh.',
    originalPrice: 85000, rescuePrice: 42000, quantityTotal: 6, quantityLeft: 5, weightKg: 0.6, pickup: ['19:30', '21:30'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Hâm lò nướng để giữ lớp vỏ giòn',
    allergens: 'Bột mì, Trứng, Đậu nành', dietaryTags: ['hot-meal']
  },
  {
    store: 'hana-bento', img: food('lunch', 'lunch-box-bento-nhieu-mon-01.png'),
    title: 'Bento Nhật 4 Ngăn & Súp Miso', category: 'Lunch Box',
    description: 'Cơm nắm rắc mè, cá nướng teriyaki, trứng luộc, rau củ xào, cải chíp kèm súp miso và hộp trái cây.',
    originalPrice: 95000, rescuePrice: 45000, quantityTotal: 5, quantityLeft: 3, weightKg: 0.75, pickup: ['19:30', '21:30'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát, hâm nóng phần cơm và súp',
    allergens: 'Cá, Trứng, Đậu nành, Mè', dietaryTags: ['hot-meal']
  },

  // ── Healthy ───────────────────────────────────────────────────────────────
  {
    store: 'fit-kitchen', img: food('healthy', 'healthy-box-ga-rau-khay-01.png'),
    title: 'Khay Ức Gà Nướng, Khoai Lang & Gạo Lứt Đen', category: 'Healthy Box',
    description: 'Ức gà nướng thảo mộc, khoai lang tím và vàng hấp, gạo lứt đen hạt điều, bông cải và hũ sốt mè rang.',
    originalPrice: 75000, rescuePrice: 35000, quantityTotal: 8, quantityLeft: 6, weightKg: 0.55, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong 24 giờ', storageCondition: 'Ngăn mát 2–6°C',
    allergens: 'Mè, Hạt điều', dietaryTags: ['healthy', 'low-sugar']
  },
  {
    store: 'fit-kitchen', img: food('healthy', 'healthy-box-xien-ga-nhieu-hop-01.png'),
    title: 'Gà Xiên Ớt Chuông, Bánh Mì Đen & Salad', category: 'Healthy Box',
    description: 'Xiên ức gà nướng ớt chuông hành tây, 3 lát bánh mì đen, salad rau mầm cà chua bi và sốt sữa chua.',
    originalPrice: 80000, rescuePrice: 39000, quantityTotal: 7, quantityLeft: 5, weightKg: 0.5, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát 2–6°C',
    allergens: 'Bột mì, Sữa chua', dietaryTags: ['healthy']
  },
  {
    store: 'fit-kitchen', img: food('healthy', 'healthy-box-ga-trai-cay-01.png'),
    title: 'Eat Clean Box Gà, Gạo Lứt & Trái Cây', category: 'Healthy Box',
    description: 'Ức gà áp chảo, gạo lứt huyết rồng, bông cải, cà rốt, đậu đỏ, bắp, bơ, dâu tây và thanh long.',
    originalPrice: 85000, rescuePrice: 42000, quantityTotal: 5, quantityLeft: 4, weightKg: 0.55, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát 2–6°C',
    allergens: 'Không chứa gluten (cần cửa hàng xác nhận)', dietaryTags: ['healthy', 'low-sugar']
  },
  {
    store: 4, img: food('healthy', 'healthy-box-salad-ga-ngo-01.png'),
    title: 'Salad Gà, Bắp Ngọt & Miến Trộn Rau Thơm', category: 'Healthy Box',
    description: 'Ức gà nướng, xà lách, bắp ngọt, chuối, kèm miến trộn rau thơm ớt và dưa leo.',
    originalPrice: 70000, rescuePrice: 33000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.5, pickup: ['16:30', '19:30'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát 2–6°C',
    allergens: 'Có thể chứa đậu phộng (cần xác nhận)', dietaryTags: ['healthy']
  },
  {
    store: 6, img: food('healthy', 'healthy-box-ca-sot-banh-mi-den-01.png'),
    title: 'Cá Sốt Teriyaki Mè & Bánh Mì Đen Nguyên Cám', category: 'Healthy Box',
    description: 'Phi lê cá sốt teriyaki rắc mè, bánh mì đen nguyên cám nướng lò củi, xà lách, cà chua bi, bắp và dưa leo.',
    originalPrice: 90000, rescuePrice: 42000, quantityTotal: 5, quantityLeft: 3, weightKg: 0.55, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát, hâm nóng phần cá',
    allergens: 'Cá, Bột mì, Mè, Đậu nành', dietaryTags: ['healthy']
  },

  // ── Box Tổng hợp ──────────────────────────────────────────────────────────
  {
    store: 'hana-bento', img: food('mixed', 'mixed-box-bento-sushi-01.png'),
    title: 'Bento Sushi & Gyoza Tổng Hợp', category: 'Mixed Box',
    description: 'Sushi cuộn maki, gyoza áp chảo, thịt nướng teriyaki, tôm tempura và rau củ ngâm kiểu Nhật.',
    originalPrice: 180000, rescuePrice: 85000, quantityTotal: 4, quantityLeft: 2, weightKg: 0.7, pickup: ['19:30', '21:30'],
    expiryNote: 'Dùng trong 3 giờ kể từ khi nhận', storageCondition: 'Giữ lạnh, không hâm phần sushi',
    allergens: 'Cá, Tôm (hải sản), Đậu nành, Bột mì, Mè', dietaryTags: ['quick-meal']
  },
  {
    store: 'sugar-bloom', img: food('mixed', 'mixed-box-banh-quy-cupcake-01.png'),
    title: 'Hộp Cookie & Cupcake 8 Vị', category: 'Mixed Box',
    description: 'Cookie red velvet socola trắng, cookie cốm màu, cupcake vani, cupcake red velvet, blondie bánh quy caramel và rocky road kẹo dẻo.',
    originalPrice: 250000, rescuePrice: 120000, quantityTotal: 4, quantityLeft: 2, weightKg: 0.8, pickup: EVENING,
    expiryNote: 'Dùng trong 2 ngày', storageCondition: 'Cupcake để ngăn mát, cookie để hộp kín',
    allergens: 'Bột mì, Trứng, Sữa, Có thể chứa hạt', dietaryTags: ['sweet']
  },
  {
    store: 5, img: food('mixed', 'mixed-box-brownie-nhieu-vi-01.png'),
    title: 'Hộp 12 Brownie & Blondie Nhiều Vị', category: 'Mixed Box',
    description: '12 miếng brownie socola, blondie socola trắng, caramel bơ đậu phộng, hạnh nhân và bánh quy vụn, mỗi miếng một vị.',
    originalPrice: 280000, rescuePrice: 130000, quantityTotal: 3, quantityLeft: 2, weightKg: 0.9, pickup: EVENING,
    expiryNote: 'Dùng trong 3 ngày', storageCondition: 'Hộp kín, nhiệt độ phòng mát',
    allergens: 'Bột mì, Trứng, Sữa, Đậu phộng, Hạnh nhân', dietaryTags: ['sweet']
  },
  {
    store: 'sugar-bloom', img: food('mixed', 'mixed-box-banh-ngot-nhieu-vi-01.png'),
    title: 'Hộp 6 Cheesecake Bar Nhiều Vị', category: 'Mixed Box',
    description: 'Cheesecake việt quất xoáy, cheesecake chanh dây, bar bánh quy caramel, mâm xôi socola, socola đen và banoffee kem tươi.',
    originalPrice: 210000, rescuePrice: 99000, quantityTotal: 4, quantityLeft: 3, weightKg: 0.7, pickup: EVENING,
    expiryNote: 'Dùng trong 24 giờ', storageCondition: 'Bắt buộc giữ lạnh 2–6°C',
    allergens: 'Sữa, Trứng, Bột mì, Socola', dietaryTags: ['sweet']
  },
  {
    store: 'hat-xinh', img: food('mixed', 'mixed-box-hat-dinh-duong-01.png'),
    title: 'Khay Hạt Dinh Dưỡng 6 Ngăn & Trái Cây Sấy', category: 'Mixed Box',
    description: 'Hạt điều rang, hạnh nhân, dẻ cười, hạt phỉ, macca và trái cây sấy (mơ, nho khô) — khay trưng bày đã mở niêm.',
    originalPrice: 320000, rescuePrice: 160000, quantityTotal: 4, quantityLeft: 3, weightKg: 0.8, pickup: ['17:00', '21:00'],
    expiryNote: 'Dùng trong 2 tuần sau khi nhận', storageCondition: 'Hộp kín, nơi khô ráo',
    allergens: 'Các loại hạt cây (điều, hạnh nhân, dẻ cười, phỉ, macca)', dietaryTags: ['vegetarian', 'healthy']
  },

  // ── Nước uống (Cafe) ──────────────────────────────────────────────────────
  {
    store: 'seven-eleven', img: food('cafe', 'cafe-box-ca-phe-da-banh-trung-01.png'),
    title: '7-Eleven Cà Phê Sữa Đá & Bánh Mì Sốt Trứng Muối', category: 'Cafe Box',
    description: 'Ly cà phê sữa đá 7-Eleven kèm 2 nửa bánh mì sốt trứng muối, phần pha chế và bánh trong ngày.',
    originalPrice: 55000, rescuePrice: 27000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.45, pickup: ['20:00', '22:00'],
    expiryNote: 'Dùng ngay trong tối nay', storageCondition: 'Cà phê giữ lạnh, bánh để nhiệt độ phòng',
    allergens: 'Sữa, Trứng, Bột mì, Caffeine', dietaryTags: ['cafe']
  },
  {
    store: 'phindeli', img: food('cafe', 'cafe-box-combo-banh-mi-ca-phe-01.png'),
    title: 'Combo Phindeli — Bánh Mì/Croissant + Cà Phê', category: 'Cafe Box',
    description: 'Bánh mì Việt Nam hoặc croissant bơ kèm 1 ly cà phê sữa đá Phindeli, phần chuẩn bị dư cuối ngày.',
    originalPrice: 55000, rescuePrice: 27000, quantityTotal: 5, quantityLeft: 3, weightKg: 0.5, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Cà phê giữ lạnh',
    allergens: 'Bột mì, Sữa, Trứng, Caffeine', dietaryTags: ['cafe']
  },
  {
    store: 'phuc-long', img: food('cafe', 'cafe-box-combo-banh-mi-thit-01.png'),
    title: 'Combo Phúc Long Bánh Mì Thịt & Cà Phê Sữa', category: 'Cafe Box',
    description: 'Bánh mì thịt nguội rau dưa kèm 1 ly cà phê sữa đá Phúc Long, phần combo sáng còn dư cuối ngày.',
    originalPrice: 119000, rescuePrice: 59000, quantityTotal: 4, quantityLeft: 3, weightKg: 0.55, pickup: ['17:30', '20:30'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Bánh mì để nhiệt độ phòng, cà phê giữ lạnh',
    allergens: 'Bột mì, Sữa, Trứng, Caffeine', dietaryTags: ['cafe']
  },
  {
    store: 'coffee-house', img: food('cafe', 'cafe-box-combo-ca-phe-pate-01.png'),
    title: 'Combo Phin Sữa & Bánh Mì Que Pate', category: 'Cafe Box',
    description: '1 ly phin sữa đá size S kèm 1 bánh mì que pate nướng giòn của The Coffee House.',
    originalPrice: 39000, rescuePrice: 19000, quantityTotal: 8, quantityLeft: 6, weightKg: 0.35, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Bánh mì hâm lò cho giòn',
    allergens: 'Bột mì, Sữa, Gan heo (pate), Caffeine', dietaryTags: ['cafe']
  },
  {
    store: 'coffee-house', img: food('cafe', 'cafe-box-croissant-ca-phe-01.png'),
    title: 'Mama Croissant & Cà Phê / Matcha Latte', category: 'Cafe Box',
    description: 'Croissant bơ Pháp Mama\'s Bakery kèm 1 ly cà phê sữa nóng hoặc matcha latte đá.',
    originalPrice: 79000, rescuePrice: 39000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.4, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Croissant hâm lò 2–3 phút',
    allergens: 'Bột mì, Sữa/Bơ, Trứng, Caffeine', dietaryTags: ['cafe', 'pastry']
  },
  {
    store: 'sung-cafe', img: food('cafe', 'cafe-box-combo-banh-mi-kem-trung-01.png'),
    title: 'Combo Bánh Mì Kem Trứng + Cafe Sữa', category: 'Cafe Box',
    description: 'Ly cafe sữa đậm đà kèm hũ kem trứng béo ngậy và bánh mì tươi nướng giòn để chấm.',
    originalPrice: 35000, rescuePrice: 17000, quantityTotal: 8, quantityLeft: 5, weightKg: 0.4, pickup: ['18:30', '21:30'],
    expiryNote: 'Kem trứng dùng trong tối nay', storageCondition: 'Kem trứng giữ lạnh',
    allergens: 'Trứng, Sữa, Bột mì, Caffeine', dietaryTags: ['cafe', 'sweet']
  },
  {
    store: 'pho-nui', img: food('cafe', 'cafe-box-hop-qua-ca-phe-01.png'),
    title: 'Hộp Quà Cà Phê Arabica Đà Lạt & Hạt Dinh Dưỡng', category: 'Cafe Box',
    description: 'Túi cà phê rang xay Arabica Đà Lạt, 2 hũ hạt dinh dưỡng, hũ mật ong và túi bánh quy hạt trong hộp gỗ (vỏ hộp trưng bày hơi trầy).',
    originalPrice: 450000, rescuePrice: 220000, quantityTotal: 3, quantityLeft: 2, weightKg: 0.9, pickup: ['17:00', '21:00'],
    expiryNote: 'Cà phê dùng trong 2 tháng, hạt trong 1 tháng', storageCondition: 'Nơi khô ráo, tránh nắng',
    allergens: 'Các loại hạt, Mật ong, Caffeine', dietaryTags: ['cafe']
  },

  // ── Mỳ (Noodle Box) ───────────────────────────────────────────────────────
  {
    store: 'pasta-corner', img: food('noodle', 'noodle-box-spaghetti-bolognese-01.webp'),
    title: 'Spaghetti Bò Bằm Sốt Cà Chua & Phô Mai', category: 'Noodle Box',
    description: 'Mỳ Ý spaghetti sốt bò bằm cà chua đậm vị, rắc phô mai bào và lá húng quế, nấu theo mẻ cuối ngày.',
    originalPrice: 85000, rescuePrice: 39000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.45, pickup: EVENING,
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Ngăn mát 2–6°C, hâm lò vi sóng 2 phút',
    allergens: 'Bột mì (Gluten), Sữa/Phô mai, Thịt bò', dietaryTags: ['quick-meal']
  },
  {
    store: 'my-lan-chau', img: food('noodle', 'noodle-box-my-lan-chau-poster-01.png'),
    title: 'Mỳ Lan Châu Bò Tái — Mỳ Kéo Tay Nước Dùng Xương Ống', category: 'Noodle Box',
    description: 'Mỳ kéo tay sợi mềm dai trong nước dùng ngọt từ xương ống, kèm bò tái, củ cải trắng, hành ngò và dầu ớt thơm.',
    originalPrice: 75000, rescuePrice: 35000, quantityTotal: 8, quantityLeft: 5, weightKg: 0.6, pickup: ['17:30', '20:30'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Nước dùng và mỳ đóng riêng, hâm sôi trước khi chan',
    allergens: 'Bột mì (Gluten), Thịt bò, Hành', dietaryTags: ['quick-meal']
  },
  {
    store: 'mr-pokki', img: food('noodle', 'noodle-box-my-cay-bo-mem-01.webp'),
    title: 'Mỳ Cay Bò Mềm Kim Chi & Nấm Kim Châm', category: 'Noodle Box',
    description: 'Nồi mỳ cay kiểu Hàn: bò mềm, kim chi, nấm kim châm, cá viên, xúc xích và rau cải trong nước dùng cay đậm.',
    originalPrice: 99000, rescuePrice: 49000, quantityTotal: 5, quantityLeft: 3, weightKg: 0.7, pickup: ['17:30', '21:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Hâm sôi lại trước khi ăn, không để qua đêm',
    allergens: 'Bột mì (Gluten), Thịt bò, Cá (cá viên), Đậu nành', dietaryTags: ['quick-meal']
  },
  {
    store: 'seoul-bento', img: food('noodle', 'noodle-box-my-cay-tom-01.webp'),
    title: 'Mỳ Cay Hải Sản Tôm Tươi Nồi Đất', category: 'Noodle Box',
    description: 'Mỳ cay nồi đất với tôm tươi, bông cải xanh, bắp cải tím, ớt tươi và tỏi phi, nước dùng cay vừa.',
    originalPrice: 89000, rescuePrice: 42000, quantityTotal: 6, quantityLeft: 4, weightKg: 0.65, pickup: ['17:30', '20:30'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Hâm sôi lại trước khi ăn',
    allergens: 'Bột mì (Gluten), Tôm (giáp xác), Đậu nành', dietaryTags: ['quick-meal']
  },
  {
    store: 'seoul-bento', img: food('noodle', 'noodle-box-my-cay-xuc-xich-01.webp'),
    title: 'Mỳ Cay Trộn Xúc Xích & Cải Thìa', category: 'Noodle Box',
    description: 'Mỳ cay trộn sốt ớt Hàn Quốc kèm xúc xích cắt lát và cải thìa xanh giòn, dùng nóng hoặc nguội đều ngon.',
    originalPrice: 59000, rescuePrice: 28000, quantityTotal: 8, quantityLeft: 6, weightKg: 0.45, pickup: ['17:00', '20:00'],
    expiryNote: 'Dùng trong tối nay', storageCondition: 'Nhiệt độ phòng hoặc ngăn mát, hâm lò vi sóng 1–2 phút',
    allergens: 'Bột mì (Gluten), Thịt heo (xúc xích), Đậu nành', dietaryTags: ['quick-meal']
  }
];
