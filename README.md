# Lịch trực Trung tâm Tim mạch

Web app để **xem** lịch trực, thống kê buổi trực, ai đang vắng và **ghi chú** (xin nghỉ gấp, điều công tác). Lịch hàng tháng do Claude xếp
(xem [quy trình](docs/quy-trinh-hang-thang.md)) rồi ghi vào một Google Sheet riêng.
Repo này công khai nên **không** đưa tên bác sĩ, file Excel hay file dữ liệu vào đây.

## Dùng thử (không cần Google)
Mở trang web, nạp file `seed.json`. Dữ liệu chỉ nằm trong trình duyệt của máy đó.

## Bật GitHub Pages
Settings > Pages > Source: *Deploy from a branch* > chọn nhánh và thư mục `/ (root)`.

## Đăng nhập Gmail và đọc Google Sheet (làm một lần)
1. Vào [Google Cloud Console](https://console.cloud.google.com/), tạo một dự án.
2. *APIs & Services > Library*: bật **Google Sheets API**.
3. *OAuth consent screen*: loại *External*, để ở chế độ *Testing*, thêm hai Gmail được xem vào *Test users*.
4. *Credentials > Create credentials > OAuth client ID*, loại *Web application*; thêm địa chỉ GitHub Pages
   (dạng `https://<tài-khoản>.github.io`) vào *Authorized JavaScript origins*.
5. Điền Client ID vào `js/data/config.js` (mã Sheet đã điền sẵn).
6. Chỉ hai người phụ trách lịch được chia sẻ Google Sheet, quyền *Editor* (để ghi được tab `Ghi chú`).
   Không thêm ai khác, không bật chia sẻ bằng link.

Ai không được chia sẻ Sheet thì đăng nhập cũng không thấy gì. Ứng dụng xin quyền Google Sheets để đọc lịch
và thêm dòng vào tab `Ghi chú`.

## Cách xếp lịch
- Ba vòng tua (cọc 1, cọc 2, Hoàng Mai) xoay theo thứ tự, nối tiếp tháng trước; cơ sở đổi theo cặp.
- Bỏ lượt khi trực can thiệp; người trực 1/2 bỏ cách lượt.
- Cố xếp cọc 1 khoa trùng ngày với cọc 1 BV (không bắt buộc). Vắng dưới 2 tuần: đổi buổi hoặc có người trực thay và ghi sổ bù; từ 2 tuần: cắt, không bù.
- Cọc 1 hoặc cọc 2 làm được siêu âm thực quản thì kiêm luôn. Cuối tuần thiếu tháng trước được bù tháng sau.
- Sau đó đổi từng cặp để cân cuối tuần, giãn khoảng cách, ghép siêu âm - can thiệp (quy tắc mềm).

## Kiểm thử
`npm install && node --test`
