// Danh mục nhân vật, vật phẩm, cửa hàng, sự kiện và giai đoạn cốt truyện.
// LƯU Ý CÔNG BẰNG: mọi chỉ số ở đây chỉ tác động tới phần giải trí (sát thương, máu nhân vật, vàng),
// tuyệt đối không tác động tới điểm kiến thức.
'use strict';

const HEROES = {
  warrior: { name: 'Chiến binh', skill: 'Trảm Phong Kiếm', skillDesc: 'Lần tấn công kế tiếp gây sát thương gấp đôi.', ult: 'Cuồng Nộ Chiến Thần' },
  mage: { name: 'Pháp sư', skill: 'Sấm Sét Tinh Tú', skillDesc: 'Gọi sấm sét đánh trúng mọi quái vật.', ult: 'Mưa Sao Băng' },
  archer: { name: 'Cung thủ', skill: 'Tiễn Xuyên Mây', skillDesc: 'Bắn từ xa, chí mạng chắc chắn ở lượt kế.', ult: 'Vạn Tiễn Tề Phát' },
  guardian: { name: 'Hộ vệ', skill: 'Khiên Thánh Quang', skillDesc: 'Tạo khiên bảo vệ đồng đội trước đòn đánh của Boss.', ult: 'Pháo Đài Bất Diệt' },
  healer: { name: 'Trị liệu sư', skill: 'Suối Nguồn Sinh Mệnh', skillDesc: 'Hồi máu và năng lượng cho đồng đội.', ult: 'Phước Lành Bình Minh' },
  dragon: { name: 'Kỵ sĩ rồng', skill: 'Triệu Hồi Rồng Thần', skillDesc: 'Rồng con phun lửa hỗ trợ trong 2 lượt.', ult: 'Long Hống Thiên Địa' },
};

// Cửa hàng (chỉ dùng vàng trong trò chơi – không có tiền thật)
const SHOP = {
  weapon: { name: 'Kiếm thần (nâng cấp vũ khí)', kind: 'upgrade', max: 3, prices: [120, 220, 360], desc: 'Tăng sức tấn công trong phần giải trí; vũ khí phát sáng.' },
  armor: { name: 'Áo giáp huyền thoại', kind: 'upgrade', max: 3, prices: [100, 200, 320], desc: 'Tăng máu nhân vật; giáp đổi màu vàng ánh kim.' },
  skill: { name: 'Bí kíp kỹ năng', kind: 'upgrade', max: 3, prices: [150, 260, 400], desc: 'Kỹ năng riêng mạnh hơn và tốn ít năng lượng hơn.' },
  boots: { name: 'Giày tốc độ', kind: 'upgrade', max: 1, prices: [90], desc: 'Nhân vật chạy nhanh hơn, tới trận trước và nhận thêm 10% vàng từ rương.' },
  shield: { name: 'Khiên bất tử', kind: 'item', price: 70, desc: 'Chặn một đòn đánh hoặc sự kiện bất ngờ.' },
  potion: { name: 'Bình hồi phục', kind: 'item', price: 50, desc: 'Hồi đầy máu và +40 năng lượng.' },
  thunder: { name: 'Sấm sét', kind: 'item', price: 90, desc: 'Lượt tấn công kế tiếp đánh lan tất cả quái vật (+50%).' },
  egg: { name: 'Trứng rồng thần', kind: 'item', price: 140, desc: 'Triệu hồi rồng con hỗ trợ ở lượt kế.' },
  chest: { name: 'Rương huyền thoại', kind: 'item', price: 160, desc: 'Mở ra một vật phẩm đặc biệt ngẫu nhiên.' },
};
const ITEM_KEYS = ['shield', 'potion', 'thunder', 'egg'];

const STAGES = {
  lobby: { name: 'Triệu tập anh hùng', scene: 'plaza' },
  village: { name: 'Làng khởi đầu', scene: 'village', level: 1 },
  forest: { name: 'Rừng quái vật', scene: 'forest', level: 2 },
  shop: { name: 'Nâng cấp sức mạnh', scene: 'village' },
  cave: { name: 'Hang động thử thách', scene: 'cave', level: 3 },
  boss: { name: 'Đại chiến Boss', scene: 'arena' },
  victory: { name: 'Vinh danh anh hùng', scene: 'plaza' },
};

const MONSTERS = {
  village: ['slime', 'mushroom', 'slime'],
  forest: ['mushroom', 'imp', 'bat', 'slime'],
  cave: ['golem', 'bat', 'imp'],
};

const EVENTS = {
  boss_transform: { name: 'Boss biến hình!', desc: 'Chúa Tể Grumbor nổi giận và biến thành Hỏa Ma Vương!' },
  dragon_ally: { name: 'Rồng thần xuất hiện!', desc: 'Rồng thần bay tới phun lửa hỗ trợ cả đội.' },
  gold_rain: { name: 'Mưa vàng!', desc: 'Những đồng vàng lấp lánh rơi xuống – mọi anh hùng nhận thêm vàng.' },
  secret_shop: { name: 'Cửa hàng bí mật!', desc: 'Thương nhân bí ẩn giảm giá 40% trong thời gian ngắn.' },
  legendary_chest: { name: 'Rương huyền thoại!', desc: 'Một rương báu phát sáng – mỗi anh hùng nhận một vật phẩm.' },
  monster_sleep: { name: 'Quái vật ngủ quên!', desc: 'Quái vật ngáp dài và ngủ gật – lượt sau sát thương tăng 50%.' },
  frog: { name: 'Biến thành ếch!', desc: 'Một phép thuật lạc đường biến quái vật thành ếch – lượt sau sát thương x2.' },
  glow_up: { name: 'Nâng cấp ngoại hình!', desc: 'Hào quang anh hùng bao phủ mọi nhân vật.' },
  mystery_box: { name: 'Hộp quà bí ẩn!', desc: 'Mỗi anh hùng nhận một hộp quà với vật phẩm ngẫu nhiên.' },
  team_combo: { name: 'Kỹ năng liên hoàn toàn đội!', desc: 'Cả đội đồng loạt tung kỹ năng!' },
  boss_roar: { name: 'Boss gầm thét!', desc: 'Boss tung đòn sóng âm – Khiên bảo vệ các anh hùng.' },
};
const RANDOM_EVENTS = ['dragon_ally', 'gold_rain', 'secret_shop', 'legendary_chest', 'monster_sleep', 'frog', 'glow_up', 'mystery_box'];

const DEFAULT_SETTINGS = {
  mode: 'individual', // individual | team | classboss
  teamCount: 4,
  autoAdvance: false,
  revealSeconds: 10,
  speedBonus: true,
  showLeaderboard: true,
  shuffleQuestions: false,
  shuffleOptions: true,
  endWhenAllAnswered: true,
  shopSeconds: 60,
  bossQuestionCount: 0, // 0 = tự động (~30%)
  unityThreshold: 80, // % cả lớp trả lời đúng một câu để kích hoạt Sức mạnh đoàn kết
  bossGoal: 70, // % mục tiêu kiến thức của cả lớp để hạ Boss
  randomEvents: true,
  showExplanation: true,
  requireStudentCode: false,
};

module.exports = { HEROES, SHOP, ITEM_KEYS, STAGES, MONSTERS, EVENTS, RANDOM_EVENTS, DEFAULT_SETTINGS };
