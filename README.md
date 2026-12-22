# ĐẤU TRƯỜNG TRI THỨC – HUYỀN THOẠI ANH HÙNG

Trò chơi giáo dục nhập vai trực tuyến cho cả lớp (45–60 học sinh) – giáo viên trình chiếu trận chiến 3D, học sinh trả lời câu hỏi trên điện thoại/máy tính bảng, mỗi câu đúng là một đòn tấn công. Cả lớp hợp sức đánh bại Chúa Tể Grumbor để giải cứu lâu đài.

Toàn bộ đồ hoạ 3D (anh hùng, quái vật, Boss, bối cảnh), nhạc nền và hiệu ứng âm thanh đều được tạo bằng mã nguồn trong dự án – không dùng tài nguyên có bản quyền bên ngoài. Phông chữ Baloo 2 và Nunito dùng giấy phép SIL Open Font License.

## Tính năng chính

| Phần | Nội dung |
|---|---|
| Giáo viên | Đăng ký/đăng nhập; ngân hàng câu hỏi theo môn, khối lớp, chủ đề, bài học; tạo, sửa, xóa, nhân bản, sắp xếp; xem trước câu hỏi |
| 12 dạng câu hỏi | Một đáp án, nhiều đáp án, đúng/sai, tình huống nhiều ý Đ/S, trả lời ngắn, điền khuyết, nối cặp, kéo thả, sắp xếp thứ tự, chọn vị trí trên hình, câu hỏi âm thanh/video, tự luận (giáo viên chấm) |
| Nhập hàng loạt | Excel (.xlsx/.xls/.ods), CSV (UTF-8), tệp Word (.docx) hoặc dán văn bản từ Word; có tệp Excel mẫu kèm trang hướng dẫn |
| Nội dung câu hỏi | Hình ảnh, âm thanh, video, công thức toán (`$...$`), đoạn mã; mức độ Nhận biết / Thông hiểu / Vận dụng; thời gian, điểm, lời giải thích riêng từng câu |
| Phòng chơi | Mã 6 số, link, mã QR (phóng to để chiếu), học sinh vào không cần tài khoản; khóa phòng, tạm dừng, tiếp tục, kết thúc; vào lại không mất tiến trình |
| Hành trình 7 chặng | Triệu tập anh hùng → Làng khởi đầu → Rừng quái vật → Cửa hàng nâng cấp → Hang động bí ẩn → Đại chiến Boss → Vinh danh |
| Chế độ | Cá nhân, Đồng đội (điểm đội = trung bình theo thành viên), Cả lớp đánh Boss, Tự học (link riêng, làm lại câu sai) |
| Công bằng | Điểm kiến thức chỉ đến từ việc trả lời đúng; nhân vật, vật phẩm, sự kiện bất ngờ không cộng/trừ điểm kiến thức; không công khai học sinh điểm thấp |
| Báo cáo | Theo học sinh, theo câu, theo mức độ, câu sai nhiều, theo đội, biểu đồ; xuất Excel / CSV / PDF; lưu lịch sử; chấm bài tự luận |

## Chạy trên máy tính

Yêu cầu **Node.js 22.13 trở lên** (dùng SQLite tích hợp sẵn – không cần cài cơ sở dữ liệu).

```bash
npm install
```

```bash
npm start
```

Mở `http://localhost:3000`:

- Giáo viên: `http://localhost:3000/giao-vien` → đăng ký tài khoản (tự có sẵn một bộ câu hỏi mẫu đủ 12 dạng) → **Tạo phòng chơi** → màn hình trình chiếu mở ra.
- Học sinh: quét mã QR hoặc vào `http://<địa-chỉ-máy>:3000/play` rồi nhập mã phòng.

Học sinh dùng điện thoại trong cùng mạng Wi-Fi có thể vào bằng địa chỉ IP của máy giáo viên (ví dụ `http://192.168.1.20:3000`). Để có link dùng được ở mọi nơi, hãy triển khai lên Internet như hướng dẫn dưới đây.

## Đưa lên Internet (có link thật)

Trò chơi cần **một máy chủ chạy liên tục** (Node.js + WebSocket) và **ổ đĩa bền vững** để lưu cơ sở dữ liệu. Các dịch vụ chỉ chứa trang tĩnh (GitHub Pages, Netlify…) không chạy được.

### Cách 1 – Render (render.com)

1. Đưa thư mục dự án lên một kho GitHub.
2. Trên Render chọn **New → Blueprint**, chọn kho vừa tạo. Tệp `render.yaml` đã cấu hình sẵn máy chủ, ổ đĩa 1 GB tại `/var/data` và khóa bí mật.
3. Sau khi triển khai xong, link có dạng `https://dau-truong-tri-thuc.onrender.com`.

Gói miễn phí của Render không có ổ đĩa bền vững và tự tắt khi không dùng, nên dữ liệu có thể mất – hãy dùng gói có ổ đĩa (Starter) cho lớp học thật.

### Cách 2 – Railway (railway.app)

1. **New Project → Deploy from GitHub repo**.
2. Thêm **Volume**, gắn vào đường dẫn `/data`.
3. Đặt biến môi trường `DATA_DIR=/data`, `NODE_ENV=production`, `TOKEN_SECRET=<chuỗi ngẫu nhiên dài>`.
4. Mở **Settings → Networking → Generate Domain** để lấy link.

### Cách 3 – Máy chủ riêng / VPS bằng Docker

```bash
docker build -t dau-truong-tri-thuc .
```

```bash
docker run -d --name dau-truong -p 3000:3000 -v dau-truong-data:/data -e PUBLIC_URL=https://ten-mien-cua-ban.vn --restart unless-stopped dau-truong-tri-thuc
```

Đặt Nginx/Caddy phía trước để có HTTPS. Với Nginx cần bật chuyển tiếp WebSocket:

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

### Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `PORT` | Cổng máy chủ | `3000` |
| `PUBLIC_URL` | Địa chỉ công khai dùng để tạo link và mã QR (nên đặt khi chạy sau proxy/tên miền) | Tự nhận từ yêu cầu |
| `DATA_DIR` | Thư mục lưu CSDL và tệp tải lên – phải là ổ đĩa bền vững | `./data` |
| `DB_FILE` | Đường dẫn tệp CSDL SQLite (nếu muốn đặt riêng) | `DATA_DIR/dautruong.db` |
| `TOKEN_SECRET` | Khóa bí mật mã hóa phương án trả lời | Tự tạo và lưu trong `DATA_DIR/.token-secret` |
| `NODE_ENV` | Đặt `production` để bật bộ nhớ đệm tệp tĩnh | – |

Sao lưu dữ liệu: sao chép thư mục `DATA_DIR` (tệp `dautruong.db*` và thư mục `uploads/`).

## Kiểm thử

```bash
npm test
```

Kiểm thử nhanh toàn hệ thống trên CSDL tạm: tài khoản, phân quyền, chấm điểm đúng/sai cho cả 12 dạng câu hỏi, kiểm tra câu hỏi gửi học sinh không chứa đáp án, nhập Excel/CSV/Word, tự học, một ván chơi trọn vẹn qua Socket.IO, kết nối lại, báo cáo và xuất tệp.

```bash
npm run loadtest -- http://localhost:3000 60
```

Kiểm thử tải: một giáo viên và 60 học sinh mô phỏng chơi trọn một ván trên máy chủ đang chạy (rớt mạng – kết nối lại, mua đồ, dùng kỹ năng, gửi đáp án hai lần…). Học sinh mô phỏng chỉ tồn tại trong bài kiểm thử, phòng chơi thật không bao giờ có người chơi ảo.

## Bảo mật & quyền riêng tư

- Đáp án đúng không bao giờ được gửi tới thiết bị học sinh trước khi công bố: phương án được mã hóa (HMAC) và xáo trộn theo từng phòng; máy chủ tự chấm điểm, kiểm soát thời gian, chống gửi lại.
- Chỉ giáo viên chủ phòng (đăng nhập bằng cookie httpOnly) mới điều khiển được phòng, xem báo cáo, chấm tự luận.
- Mật khẩu được băm bằng bcrypt; đăng nhập có giới hạn số lần thử.
- Học sinh chỉ cần nhập tên (mã học sinh không bắt buộc). Bảng xếp hạng chỉ hiển thị nhóm dẫn đầu; mỗi học sinh xem kết quả riêng trên thiết bị của mình.

## Cấu trúc thư mục

```
server/          Máy chủ Express + Socket.IO
  index.js       API, trang, sự kiện thời gian thực
  db.js          Cơ sở dữ liệu SQLite
  questions.js   12 dạng câu hỏi: kiểm tra, ẩn đáp án, chấm điểm
  importer.js    Nhập Excel / CSV / Word, tạo tệp mẫu
  reports.js     Báo cáo, xuất Excel / CSV / PDF
  game/          Luật chơi: phòng, chặng, Boss, cửa hàng, sự kiện
public/          Giao diện
  index.html     Trang chủ
  teacher.html   Khu vực giáo viên (/giao-vien)
  host.html      Màn hình trình chiếu (/trinh-chieu)
  play.html      Thiết bị học sinh (/play)
  solo.html      Tự học (/tu-hoc)
  js/game3d/     Đồ hoạ 3D (Three.js): anh hùng, quái vật, bối cảnh, hiệu ứng
  js/audio.js    Nhạc nền và hiệu ứng âm thanh tổng hợp bằng WebAudio
tests/           Kiểm thử nhanh và kiểm thử tải
```

## Lưu dữ liệu lâu dài trên gói miễn phí (Neon)

Gói Free của Render xóa ổ đĩa mỗi khi máy chủ khởi động lại. Đặt biến môi trường `DATABASE_URL` là chuỗi kết nối PostgreSQL (ví dụ dự án miễn phí trên neon.tech):
máy chủ sẽ tải bản sao lưu về khi khởi động, sao lưu mỗi 10 giây khi có thay đổi và sao lưu lần cuối trước khi tắt (`server/persist.js`, bảng `dt_files`).
Nếu không đọc được bản sao lưu cũ, máy chủ vẫn chạy nhưng tắt sao lưu để không ghi đè dữ liệu cũ.
