<!--
PR template — abc-frontend (React admin).
Điền đủ 6 mục. Mục không áp dụng ghi "Không áp dụng", đừng xoá mục.
Mục 5: dán output thật, không viết "đã test OK".
-->

## 1. Mục đích thay đổi

<!-- Vì sao cần PR này? Sửa lỗi gì, thêm năng lực gì? 1-3 câu. -->

## 2. Hạng mục / issue liên quan

- Hạng mục trong `IMPLEMENTATION_PLAN.md`: `F0x`
- Issue: #

## 3. Những gì đã thực hiện

| Loại | Nội dung |
|---|---|
| Page / route | |
| Component | |
| Service / API client | |
| Test thêm mới | |

- [ ] Sửa lỗi
- [ ] Tính năng mới
- [ ] Refactor (không đổi hành vi)
- [ ] **Cần đổi API backend** → bắt buộc điền mục 6
- [ ] Đổi style / design system

## 4. Ảnh / video minh hoạ

<!-- BẮT BUỘC với mọi thay đổi UI: ảnh trước/sau hoặc video thao tác.
Nếu ảnh sẽ dùng cho báo cáo DOCX: chụp ở scale 2x để đạt >= 300 DPI tại đúng chiều rộng hiển thị. -->

## 5. Kết quả kiểm tra

```bash
npm run test:types
npm test
npm run build
```

- [ ] `npm run test:types` pass
- [ ] `npm test` pass hết (… / …)
- [ ] `npm run build` thành công
- [ ] Đã thử trên trình duyệt: Chrome / Edge / Firefox — ghi rõ

## 6. Rủi ro cần lưu ý

- **Phụ thuộc backend**: cần PR/deploy backend nào trước? Endpoint/field nào đổi?
- **Phân quyền UI**: role nào thấy được menu/trang này? Đã thử bằng tài khoản role thấp hơn chưa?
- **Định dạng tiền**: hiển thị từ chuỗi decimal, không `parseFloat` rồi format lại?
- **Dữ liệu rỗng / lỗi mạng**: đã thử trạng thái loading, rỗng, 500?
- **Ảnh hưởng trang khác**: có đụng component dùng chung không?

## Checklist reviewer

- [ ] Không hard-code URL/token trong code
- [ ] Không commit `dist/`, ảnh build, file tạm
- [ ] Không sửa test cũ để pass
- [ ] Console không còn warning/error mới
