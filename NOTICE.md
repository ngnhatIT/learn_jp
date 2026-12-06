# Nguồn dữ liệu & giấy phép / Data sources & licences

| Dữ liệu | Nguồn | Giấy phép |
|---|---|---|
| Từ vựng JLPT N5–N1 (`site/data/vocab-n*.json`) | Jonathan Waller, JLPT Resources, http://www.tanos.co.uk/jlpt/ (trang gốc hiện không truy cập được) — qua https://github.com/elzup/jlpt-word-list (MIT) ← jamsinclair/open-anki-jlpt-decks ← chyyran/jlpt-anki-decks | CC BY (theo các bản phân phối lại; chưa đối chiếu được với trang gốc) |
| Kanji: nghĩa, On/Kun, số nét (`site/data/kanji-n*.json`) | KANJIDIC2, © Electronic Dictionary Research and Development Group, https://www.edrdg.org/edrdg/licence.html — qua https://github.com/davidluzgouveia/kanji-data (MIT; đã bỏ toàn bộ trường WaniKani `wk_*`). Cấp JLPT theo J. Waller. | CC BY-SA 4.0 |
| Âm Hán‑Việt (trường `hv`) | Bảng biên soạn cho dự án (`data-src/hanviet.json`), đối chiếu với Unicode Unihan `kVietnamese` (https://www.unicode.org/license.txt) | CC BY-SA 4.0; Unihan: Unicode License v3 |
| Câu ví dụ từ vựng (trường `ex`, kèm số câu `t`) | Tatoeba, https://tatoeba.org — qua https://www.manythings.org/anki/ | CC BY 2.0 FR |
| Bản dịch tiếng Việt của câu ví dụ (trường `ex[].vi`, `data-src/vi/ex-*.json`) | Dịch từ câu Tatoeba cho dự án này (AI dịch, chưa hiệu đính) | CC BY 2.0 FR (tác phẩm phái sinh của Tatoeba) |
| Kịch bản nghe hiểu (`data-src/listening/`) | Biên soạn riêng cho dự án này (AI soạn, chưa hiệu đính); phát bằng giọng đọc của trình duyệt | CC BY-SA 4.0 |
| Furigana của câu ví dụ, câu ngữ pháp, bài nghe và các bài đọc chưa có furigana soạn tay (`data-src/furigana/sentences.json`, trường `f`) | Sinh tự động bằng kuromoji (Apache-2.0) với từ điển IPADIC (giấy phép kiểu BSD của NAIST), cộng vài quy tắc sửa trong `scripts/furigana.mjs`; chưa hiệu đính, có thể sai ở từ nhiều cách đọc | Theo giấy phép của câu gốc (Tatoeba: CC BY 2.0 FR; câu tự soạn: CC BY-SA 4.0) |
| Từ vựng đời sống bổ sung ngoài danh sách JLPT (`data-src/vocab-extra.json`, id dạng `v4-e01`) | Biên soạn riêng cho dự án này (AI soạn, chưa hiệu đính) | CC BY-SA 4.0 |
| Ngữ pháp, bài đọc (kể cả `readings-more.json`), câu hỏi luyện tập (kể cả `drills-n*.json`), nghĩa tiếng Việt từ vựng N5–N3 (`data-src/grammar`, `data-src/reading`, `data-src/vi`) | Biên soạn riêng cho dự án này (AI soạn, chưa hiệu đính) | CC BY-SA 4.0 (mặc định, cùng điều kiện chia sẻ với KANJIDIC2; chủ dự án có thể đổi) |

Các tệp `site/data/kanji-n*.json` là tác phẩm phái sinh từ KANJIDIC2 và được phân phối lại theo CC BY-SA 4.0 (https://www.edrdg.org/edrdg/licence.html). Bản quyền Unicode Unihan: © 1991-2026 Unicode, Inc., Unicode License v3.
JLPT là nhãn hiệu của The Japan Foundation và JEES; dự án này không liên kết với các tổ chức đó. Đề thi thử được sinh tự động từ dữ liệu trên, không sao chép đề thi thật.

Mã nguồn (`site/*.js`, `site/*.css`, `site/index.html`, `scripts/`, `test/`): MIT.
