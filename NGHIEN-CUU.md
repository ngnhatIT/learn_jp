# Nghiên cứu: dạy và học ngoại ngữ hiệu quả, và áp dụng vào Nihongo Michi

Tổng hợp ngày 2026-12-06. Ghi rõ mức độ bằng chứng; chỉ dẫn những nguồn đã tra trong lần tổng hợp này (nhiều nguồn mới đọc phần tóm tắt, chưa đọc toàn văn).

## 1. Những gì trang đã làm đúng (giữ nguyên)

| Nguyên lý | Bằng chứng | Trong trang |
|---|---|---|
| Tự nhớ lại (retrieval practice) | Mạnh: Roediger & Karpicke 2006 | Flashcard: nhìn mặt trước, nhớ rồi mới lật |
| Ôn giãn cách | Mạnh: Cepeda và cộng sự 2006 | FSRS‑4.5 trong `site/srs.js` (trước đây SM‑2) |
| Luyện hai chiều | Trung bình | Thẻ hỏi ngược nghĩa → từ |
| Học xen kẽ | Mạnh ở môn toán, với ngôn ngữ là suy rộng | Mục mới trộn kanji / từ / ngữ pháp |

## 2. Những gì còn thiếu, và đã bổ sung

### a. Bốn mảng cân bằng (Paul Nation, *Four Strands*)
Một khoá học tốt chia thời gian gần đều cho: **đầu vào có nghĩa** (nghe, đọc), **đầu ra có nghĩa** (nói, viết), **học có chủ đích** (từ vựng, ngữ pháp), **luyện tốc độ/trôi chảy**. Trang gần như chỉ phục vụ mảng thứ ba.
→ **Đã làm:** thêm mục giải thích ở trang Lộ trình, nhắc người học dành thời gian tương đương cho đọc, nghe, viết câu.
Mức bằng chứng: khung lý thuyết được dẫn rộng rãi, ít thử nghiệm đối chứng trực tiếp.

### b. Nghe hiểu (Vandergrift & Goh)
Nghe chiếm 1/3 điểm N3 và có điểm liệt riêng, nhưng trang chưa có phần nghe. Nghiên cứu về nghe L2 nhấn mạnh xử lý từ dưới lên: nhận ra từ trong dòng âm thanh, tách ranh giới từ (đọc chính tả từng phần được dùng để luyện và đo kỹ năng này).
→ **Đã làm:** *thẻ nghe*. Thẻ từ vựng đã học có ~30% khả năng chỉ phát **câu ví dụ** (không hiện chữ); người học phải nghe ra từ và nghĩa. Dùng câu thay vì từ đơn vì từ đơn tiếng Nhật rất nhiều từ đồng âm. Nếu máy không có giọng tiếng Nhật, thẻ nghe tự tắt để không chấm sai.
→ **Đã làm thêm:** *chép chính tả* (nghe câu, gõ lại, so từng âm để thấy chỗ tách ranh giới từ sai), *shadowing* có ghi âm để tự so ngữ điệu, lời thoại bấm từng dòng để nghe lại, và thống kê độ chính xác theo dạng bài để biết dạng nào yếu.
Mức bằng chứng: trung bình; nhiều nguồn là luận văn và bài tổng quan.

### c. Luyện đúng dạng sẽ bị kiểm tra (transfer‑appropriate processing)
Morris, Bransford & Franks (1977): cách xử lý lúc học quyết định bài kiểm tra nào làm tốt. Ngữ pháp JLPT được hỏi bằng câu điền chỗ trống, nhưng thẻ ôn chỉ hỏi "mẫu này nghĩa là gì".
→ **Đã làm:** thẻ ngữ pháp khi ôn hiện **câu điền chỗ trống**, các lựa chọn xáo trộn mỗi lần. Chọn sai thì trang nhắc chấm "Quên" (phản hồi sửa lỗi ngay; các phân tích tổng hợp về phản hồi sửa lỗi, ví dụ Lyster & Saito 2010, ủng hộ hiệu quả chung của nó).
Giới hạn: mỗi mẫu chỉ có một câu luyện, cũng là câu dùng trong đề thi thử, nên điểm 文法 của đề thi thử có thể cao hơn thực lực. Cải tiến tiếp theo: thêm 2–3 câu luyện cho mỗi mẫu.

### d. Đoán trước khi học (pretesting / errorful generation)
Kornell và cộng sự (2009): đoán trước khi thấy đáp án giúp nhớ hơn, kể cả khi đoán sai; các nghiên cứu sau mở rộng cho từ vựng ngoại ngữ. Cơ chế còn tranh luận.
→ **Đã làm:** thẻ mới nhắc "cứ đoán trước khi lật" (người Việt có lợi thế đoán nghĩa từ âm Hán‑Việt). Đồng thời **sửa lỗi thuật toán**: trước đây chấm "Quên" ở lần đầu gặp bị tính là một lần quên và hạ hệ số dễ, làm thẻ bị lặp dày hơn mức cần. Giờ lần đầu không bị phạt.

### e. Từ đơn lẻ hay từ trong câu
Kết quả nghiên cứu lẫn lộn: thẻ từ–nghĩa nhanh nhất để nối mặt chữ với nghĩa; câu giúp học cách dùng (trợ từ, từ đi kèm, dạng chia) và nghe/đọc. Nên kết hợp: học mới bằng thẻ, ôn dần trong câu.
→ **Đã làm:** *thẻ câu*. Thẻ từ đã học có ~25% khả năng hiện câu ví dụ với từ bị che (động từ/tính từ đã chia thì che phần gốc), kèm nghĩa; người học nhớ ra từ còn thiếu. Từ không có câu ví dụ chứa nó thì dùng thẻ thường.
Mức bằng chứng: trung bình; đây là áp dụng hợp lý, chưa có thử nghiệm riêng cho tiếng Nhật.

## 3. Chưa làm (đề xuất cho lần sau)
- ~~Đổi SM‑2 sang FSRS~~ — đã làm: FSRS‑4.5 với trọng số mặc định, mục tiêu nhớ 90%; thẻ SM‑2 cũ chuyển đổi khi ôn lần kế (khoảng cách → độ ổn định, hệ số dễ → độ khó). Chưa tối ưu trọng số theo dữ liệu từng người.
- Bài nghe hội thoại kiểu đề thi; luyện tốc độ (đọc nhanh các thẻ đã thuộc); nhập câu tự viết.

## Nguồn đã tra
- Nation, Four Strands: https://core.ac.uk/download/357330216.pdf , https://www.jstage.jst.go.jp/article/jacetselectedpapers/7/0/7_160/_article/-char/en
- Vandergrift & Goh, nghe L2: https://discovery-pp.ucl.ac.uk/id/eprint/1527147/1/Isaacs_BookReview.Vandergrift%2526Goh2.pdf , https://ruor.uottawa.ca/bitstreams/50537f5c-f311-4fe6-9c74-129a7b93d3da/download
- Transfer‑appropriate processing: https://en.wikipedia.org/wiki/Transfer-appropriate_processing , https://link.springer.com/content/pdf/10.3758/BF03213486.pdf
- Pretesting: https://pubmed.ncbi.nlm.nih.gov/33793291/ , https://link.springer.com/article/10.3758/s13421-021-01218-6
- Phản hồi sửa lỗi: https://resolve.cambridge.org/core/journals/studies-in-second-language-acquisition/article/oral-feedback-in-classroom-sla/4999EE1C8379B2BF026B148EAF373CA1
