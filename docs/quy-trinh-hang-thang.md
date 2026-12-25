# Quy trình xếp lịch hàng tháng (dành cho Claude)

Người dùng nhờ Claude xếp lịch ngay trong project. Web app chỉ đọc Google Sheet.
Bản dữ liệu đang giữ: `/mnt/project-files/lich-truc/state.json` (có tên thật, không đưa vào repo).
Mã Google Sheet: ghi trong bộ nhớ project.

## 1. Hỏi người dùng (nếu chưa có)
- Lịch cọc 1 BV của bệnh viện cho tháng đó (ngày, người).
- Trực can thiệp theo tuần và cấp cứu nhịp (cấp cứu nhịp chỉ 3 người, xem tab của tháng trước).
- Công văn công tác (kèm ngày nộp), đi học, cưới hỏi, tang. Việc riêng khác thì bác sĩ tự đổi.
- Ngày lễ trong tháng, người mới vào hoặc nghỉ tua.

## 2. Đọc lại Sheet
Sheet có thể đã được sửa tay. Đọc (get_values) tab `Lịch <tháng trước>`, `Tháng`, `Công tác - nghỉ`, `Sổ bù`,
và `Bác sĩ`, `Vòng tua`, `Cấu hình` nếu người dùng nói đã sửa; ghi thành JSON `{"tên tab": [[hàng]]}`.

## 3. Chạy
    npm install
    node tools/xep-lich.mjs state.json dau-vao.json ra/ sua-tu-sheet.json

`dau-vao.json`:

    {"month": "2027-02", "status": "draft",
     "bv":     [{"date": "2027-02-03", "shift": "", "name": "..."}],
     "weeks":  [{"type": "canthiep", "from": "2027-02-01", "to": "2027-02-07", "names": ["...", "..."]},
                {"type": "nhip",     "from": "2027-02-01", "to": "2027-02-07", "names": ["..."]}],
     "leaves": [{"name": "...", "from": "2027-02-10", "to": "2027-02-12", "type": "congtac",
                 "submitted": "2027-01-14", "note": "..."}],
     "cuts":   [{"name": "...", "reason": "..."}]}

`type` nghỉ: congtac, dihoc, cuoihoi, tang, viecrieng, khac. `shift`: "" (ngày thường), "D" hoặc "N".

## 4. Cho người dùng xem
Gửi file `ra/lich-truc-<tháng>.xlsx` kèm danh sách cảnh báo và các chỗ đảo (công cụ in ra).
Sửa theo ý họ: đổi `dau-vao.json` rồi chạy lại, hoặc đổi tay trực tiếp trên tab của Sheet.

## 5. Ghi vào Sheet
`ra/tabs.json` có nội dung các tab cần ghi. Thêm tab `Lịch <tháng>` nếu chưa có (addSheet), rồi ghi từng tab
(update_values từ ô A1; nếu tab cũ dài hơn thì xoá phần dư). Trạng thái "dự thảo" để lãnh đạo xem;
khi duyệt đổi ô Trạng thái trong tab `Tháng` thành "đã chốt". Cuối cùng chép `ra/state.json` đè lên bản đang giữ.

## Giới hạn
Lịch Tết cần xếp riêng (chia ngày và đêm, có quy ước khác), công cụ chưa làm phần này.
