# Nihongo Michi 日本語の道 — Học tiếng Nhật N5 → N1

Website tĩnh (không cần backend, không framework) để học tiếng Nhật từ N5 đến N1, có lộ trình **6 tháng từ nền tảng N5 đến đỗ N3**.

## Tính năng
- **Mức sẵn sàng N3** trên trang tổng quan: điểm 0–100 từ tỉ lệ từ/kanji/ngữ pháp N5–N3 đã nhớ chắc và điểm thi thử N3 gần nhất, kèm cảnh báo khi chậm lộ trình.
- **Lộ trình 6 tháng**: củng cố N5 (2 tuần) → N4 (8 tuần) → N3 (12 tuần) → tổng ôn & thi thử (4 tuần). Hạn mức mỗi ngày tính từ đúng số mục dữ liệu.
- **Học hôm nay / Ôn tập**: flashcard lặp lại ngắt quãng bằng thuật toán FSRS‑4.5 (hẹn ôn lúc khả năng nhớ còn ~90%; thẻ lưu theo SM‑2 cũ được tự chuyển đổi), phím tắt Space (lật thẻ), 1–4 (chấm), Z (hoàn tác), Esc (dừng phiên). Khi học hoặc thi thử, thanh điều hướng ẩn đi để tập trung; trên điện thoại nút lật/chấm nằm sát đáy màn hình. Ở trang danh sách, phím / nhảy tới ô tìm kiếm.
- **Từ vựng** ~8.000 từ N5–N1 có nghĩa tiếng Việt (kèm âm Hán‑Việt cho từ ghép), furigana, phát âm, tới 3 câu ví dụ Tatoeba mỗi từ, có bản dịch tiếng Việt (nhận cả dạng chia động từ/tính từ). Thêm 48 từ đời sống ở Nhật ngoài danh sách JLPT (スマホ, 在留カード, 住民票…) xếp vào N4/N3.
- **Học theo nghiên cứu**: mục mới được xen kẽ kanji/từ/ngữ pháp; thẻ từ đã gặp vài lần có lúc hỏi ngược (nghĩa → từ tiếng Nhật) thành **thẻ nghe** (chỉ phát câu ví dụ, phải nghe ra từ) hoặc **thẻ câu** (câu ví dụ che mất từ, phải nhớ ra từ); ngữ pháp khi ôn được hỏi bằng **câu điền chỗ trống** như đề thi. Giải thích ở trang Lộ trình, tổng hợp nghiên cứu ở [NGHIEN-CUU.md](NGHIEN-CUU.md).
- **Kanji** 2.211 chữ có nghĩa tiếng Việt, âm Hán‑Việt, On/Kun, số nét, danh sách từ chứa chữ.
- **Ngữ pháp** N5–N1 giải thích bằng tiếng Việt, ví dụ và câu luyện tập.
- **Đọc hiểu** 40 bài đọc theo cấp độ có furigana (bật/tắt được), câu hỏi và bản dịch.
- **Thi thử** đề sinh ngẫu nhiên theo cấu trúc JLPT, 4 phần, bấm giờ 40 phút: 文字・語彙 (đọc kanji, chọn chữ viết, điền từ vào câu, chọn nghĩa), 文法 (文法形式 lấy từ câu luyện riêng không dùng khi ôn, và 文の組み立て ★), 読解 (内容理解, 情報検索, 長文), 聴解 (課題理解, ポイント理解, 概要理解, 発話表現, 即時応答, nghe câu; mỗi câu nghe tối đa 2 lần). Chấm theo phần, báo phần dưới điểm liệt, từ làm sai đưa thẳng vào ôn tập.
- **Nghe hiểu**: hội thoại kiểu đề thi đọc bằng hai giọng nam/nữ của trình duyệt (5 dạng bài, N3 có 30 bài; lời thoại có furigana, bấm ▶ ở từng dòng để nghe riêng dòng đó, nút ↺ hoặc phím R nghe lại câu vừa phát). Ba chế độ luyện không giới hạn: **Nghe câu** (chọn nghĩa), **Chép chính tả** (gõ kana hoặc romaji, so từng âm nghe sót), **Shadowing** (nói theo và ghi âm giọng mình; bản ghi chỉ nằm trong trình duyệt). Trang hiện độ chính xác theo từng dạng và đánh dấu dạng yếu nhất; điểm nghe N3 tính vào mức sẵn sàng thi.
- **Sổ lỗi sai**: mọi câu sai trong thi thử, nghe hiểu và chép chính tả được ghi lại (200 lỗi gần nhất), lọc theo nguồn, xoá từng lỗi, ôn ngay các từ liên quan.
- **Kana** bảng Hiragana/Katakana có phát âm và kiểm tra nhanh.
- Tiến độ lưu trong trình duyệt (localStorage), có sao lưu/khôi phục file JSON.

## Chạy
```bash
npm start          # http://localhost:8080
```
(Phải mở qua máy chủ web, không mở trực tiếp file `index.html`.)

## Dựng lại dữ liệu & kiểm thử
```bash
npm run build      # data-src/ -> site/data/  (có kiểm tra: số lượng, trường rỗng, trùng id, không lọt dữ liệu WaniKani)
npm test           # kiểm thử thuật toán SRS và căn furigana
```
Furigana (chữ hiragana nhỏ trên kanji) cho câu ví dụ và câu hỏi ngữ pháp được sinh một lần bằng bộ tách từ kuromoji (từ điển IPADIC), lưu ở `data-src/furigana/sentences.json`; bản build thường chỉ đọc file này nên không cần kuromoji:
```bash
npm install --save-dev kuromoji
npm run furigana   # build -> sinh furigana -> build lại
```
Người học bật/tắt furigana bằng nút ふ ở thanh bên (trên điện thoại: thanh trên cùng). Câu hỏi từ vựng trong đề thi thử không hiện furigana để không lộ đáp án.

## Triển khai
Thư mục `site/` là toàn bộ website — đưa lên GitHub Pages, Netlify, Cloudflare Pages… là chạy.

Bản chính chạy tại https://ngnhatit.github.io/learn_jp/, đăng từ nhánh `gh-pages` (chỉ chứa nội dung thư mục `site/`). Sau khi commit lên `main`, cập nhật trang bằng:

```bash
git subtree split --prefix site -b gh-pages && git push origin gh-pages
```

Workflow `.github/workflows/pages.yml` (chạy test rồi đăng `site/` mỗi lần push lên `main`) đã có sẵn nhưng hiện chưa chạy được vì GitHub Actions của tài khoản đang bị khoá. Khi Actions chạy lại, vào Settings › Pages chọn Source là "GitHub Actions" để dùng nó thay cho nhánh `gh-pages`.

## Lưu ý
- Chính tả tiếng Việt được chuẩn hoá khi build (dấu kiểu cũ: hóa, thủy; âm Hán‑Việt dùng y: lý, kỳ).
- Nghĩa tiếng Việt (từ vựng, kanji) do AI soạn, hiển thị kèm nghĩa tiếng Anh gốc để đối chiếu.
- Phát âm dùng giọng tiếng Nhật có sẵn của trình duyệt/hệ điều hành.
- Phần **nghe** dùng giọng máy của trình duyệt (cần có giọng tiếng Nhật; không có thì thẻ nghe và phần 聴解 của đề thi tự tắt). Giọng máy rõ và đều hơn người thật, nên vẫn nên luyện thêm bằng NHK News Web Easy, podcast. Kịch bản hội thoại do AI soạn (`data-src/listening/`), chưa được người bản ngữ hiệu đính.
- Câu điền chỗ trống khi ôn ngữ pháp cũng là câu dùng trong đề thi thử, nên điểm phần 文法 của đề thi thử có thể cao hơn thực lực.
- Bản dịch tiếng Việt của câu ví dụ do AI dịch, chưa hiệu đính; câu nào chưa có bản dịch thì hiện bản tiếng Anh gốc.
- Nội dung ngữ pháp/bài đọc do AI biên soạn, chưa được người bản ngữ hiệu đính.

Nguồn dữ liệu và giấy phép: xem [NOTICE.md](NOTICE.md). Nội dung tự soạn: CC BY-SA 4.0; mã nguồn: MIT.
