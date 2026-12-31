# Đóng góp cho HeronCAD

[English](CONTRIBUTING.md) | **Tiếng Việt**

## Chuẩn bị

```
npm install
npm test
npm run app
```

Cần Node.js 20 trở lên. Đọc và ghi DWG cần thêm ODA File Converter; các phần khác thì không. Máy mới thì làm theo [hướng dẫn cài đặt từng bước](SETUP.vi.md).

## Quy ước

- **Hành xử giống AutoCAD**: cùng tên lệnh, viết tắt, lời nhắc và thứ tự hỏi, để người quen AutoCAD dùng được ngay.
- `src/core` không phụ thuộc giao diện và phải có test. Lệnh là một generator, xem các file `commands*.ts`.
- Lệnh mới nên có nút trên Ribbon (`src/ui/ribbon.ts`) và biểu tượng (`src/ui/icons.ts`).
- File DXF ghi ra phải mở được trong AutoCAD, không lỗi AUDIT.
- Không để mất dữ liệu: nội dung nào không đọc được phải báo cho người dùng, và không tự ghi đè file gốc.
- Chú thích và câu hiện ra cho người dùng viết bằng tiếng Việt trong mã, bọc bằng `tr('...')` hoặc `` tr`... ${x}` ``, rồi thêm bản tiếng Anh vào `src/core/en.ts` (hoặc `electron/en.json`). Test sẽ báo câu nào còn thiếu.
- Commit, issue và pull request viết bằng tiếng Anh; có thể kèm tiếng Việt.

## Không chép mã GPL

Có thể học tính năng từ QCAD, LibreCAD, LibreDWG qua tài liệu và cách dùng, nhưng không chép hay dịch mã nguồn của họ vào đây.

## Gửi thay đổi

1. Tạo nhánh, sửa, thêm test.
2. Chạy `npm test` và `npm run build`.
3. Mở pull request, ghi rõ thay đổi gì và đã thử thế nào.

Không đính kèm bản vẽ thật của công ty hay khách hàng vào issue hoặc pull request. Hãy vẽ một file nhỏ gây ra cùng lỗi.

Khi gửi thay đổi, bạn đồng ý phát hành phần đó theo giấy phép GPL-3.0 trở lên của dự án.
