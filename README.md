# かんじ れんしゅう — App học Kanji tiểu học Nhật Bản

**▶ Mở app: https://yuginhc.github.io/kanji/**

App web (HTML/CSS/JS thuần, không cần cài đặt) để bé học **1026 chữ Hán tiểu học** theo
**学年別漢字配当表** (bảng phân bổ chữ Hán theo lớp, áp dụng từ 2020). Chạy trên iPad / iPhone / máy tính
qua trình duyệt, có thể "Thêm vào màn hình chính" như một app và dùng offline.

## Tính năng

| | Chức năng | Mô tả |
|---|---|---|
| 🎮 | ゲーム (3 game) | **Mỗi ngày phải làm xong 1 bài まとめテスト mới mở khoá; mỗi game chơi tối đa 3 lần/ngày** |
| 🏎️ | ・かんじ レース | Đua ô tô/xe máy 3 làn; mỗi cổng là 1 câu hỏi 3 đáp án. Đúng +1, sai −1 (hiện đáp án đúng). Bắt đầu 3 điểm, hết điểm game over, qua hết câu là về đích 🏁 |
| 🧩 | ・かんじ パズル | Ghép bộ phận thành chữ (日＋月＝明, 亻＋木＝休). Khung nét đứt gợi ý vị trí từng bộ; dữ liệu bộ phận lấy từ KanjiVG (753 chữ ghép được) |
| 👾 | ・かんじ バトル | Viết tay chữ còn thiếu trong từ để tấn công quái vật (3 màn, có boss). Viết càng chuẩn sát thương càng cao; "わからない" hoặc sai quá nhiều thì bị mất tim |
| 📖 | かんじカード | Hoạt hình thứ tự nét, số nét, bộ thủ, 音読み/訓読み (theo 常用漢字表), từ ví dụ có furigana, đọc to bằng giọng Nhật, chữ cùng bộ thủ |
| ✏️ | かいて みよう | Viết theo 3 bước: ① なぞる (tô theo mẫu) → ② うすい (mẫu mờ) → ③ 見ないで (tự viết). **Chấm từng nét**: sai thứ tự nét, viết ngược chiều, nét quá ngắn/dài đều được nhắc |
| 🗣️ | よみ クイズ | Chọn cách đọc đúng của từ (đáp án nhiễu là các lỗi thường gặp: âm đục, っ, trường âm, âm On/Kun khác) |
| 🔍 | かんじ クイズ | Từ có ô trống □ + furigana, chọn chữ Hán đúng (đáp án nhiễu là chữ **đồng âm** / cùng bộ thủ — kiểu bẫy hay gặp trong bài kiểm tra ở Nhật) |
| 📝 | かきとり テスト | Bài chính tả kiểu 漢字テスト ở trường: nghe/đọc từ, tự viết chữ vào ô, chấm ◎○△× |
| 🔢 | かくすう・かきじゅん | Chữ này mấy nét? Nét màu đỏ là nét thứ mấy? |
| 💯 | まとめ テスト | Đề tổng hợp, chấm điểm 100, vẽ はなまる khi đạt ≥ 80 điểm |
| 🔁 | にがて ふくしゅう | Tự gom các chữ bé làm sai; đúng 2 lần liên tiếp thì chữ rời khỏi danh sách |
| 🀄 | かんじ ひょう | Bảng chữ lớp 1–6, tô màu theo mức độ đã thuộc, chấm đỏ là chữ "yếu" |
| 🏆 | がんばり きろく | Sao ⭐, chuỗi ngày học 🔥, lịch 4 tuần, tiến độ từng lớp, sổ sticker 💮 |
| ⚙️ | せってい | Chọn lớp, chọn **phạm vi chữ** (theo nhóm 20 chữ hoặc tự chọn đúng các chữ bé học trên lớp tuần này), mức chấm, số câu, mục tiêu/ngày |

Câu hỏi được chọn **ưu tiên chữ bé còn yếu** (lặp lại ngắt quãng đơn giản). Tiến độ lưu trong trình duyệt (localStorage) của từng máy.

## Đưa lên GitHub Pages

1. Tạo repo mới trên GitHub (ví dụ `kanji`), rồi trong thư mục này:
   ```bash
   git init
   git add .
   git commit -m "Kanji app"
   git branch -M main
   git remote add origin https://github.com/<tên-bạn>/kanji.git
   git push -u origin main
   ```
2. Trên GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**.
3. Sau 1–2 phút app có ở `https://<tên-bạn>.github.io/kanji/`.
4. Trên iPad/iPhone: mở link bằng **Safari → nút Chia sẻ ⬆︎ → "Thêm vào MH chính"** (app cũng tự hiện hướng dẫn này trên trang chủ).
   Icon 「字」 sẽ xuất hiện trên màn hình chính; mở bằng icon thì app chạy toàn màn hình, dùng được khi không có mạng.

> ⚠️ Trên iOS, app mở từ icon và app mở trong Safari **lưu tiến độ riêng**. Hãy cho bé luôn mở bằng icon.
> Safari có thể tự xoá dữ liệu của trang web không mở trong 7 ngày, còn app thêm vào màn hình chính thì không bị.

> Chạy thử trên máy tính: `python -m http.server` trong thư mục này rồi mở http://localhost:8000

## Cấu trúc

```
index.html          giao diện
css/style.css       style (thân thiện với trẻ, hỗ trợ iPad/iPhone, Apple Pencil)
js/app.js           toàn bộ logic: chấm nét, quiz, lưu tiến độ
js/data.js          1026 chữ: lớp, số nét, bộ thủ, âm On/Kun, từ ví dụ
js/strokes/g1..g6   dữ liệu nét (SVG path) theo lớp, tải khi cần
js/parts.js         bộ phận cấu tạo chữ (cho game ghép bộ)
sw.js, manifest.json  dùng offline + cài lên màn hình chính
```

Từ ví dụ viết theo cú pháp furigana `学[がっ]校[こう]` trong `js/data.js` (trường `w`) — có thể sửa/thêm từ.

## Nguồn dữ liệu & bản quyền

- Danh sách chữ theo lớp: 学年別漢字配当表 (文部科学省, 2017告示・2020施行)
- Âm đọc / bộ thủ / số nét: 常用漢字表 (2010)
- Dữ liệu nét viết: [KanjiVG](https://kanjivg.tagaini.net/) © Ulrich Apel — giấy phép **CC BY-SA 3.0**
  (các file `js/strokes/*.js` là tác phẩm phái sinh và giữ cùng giấy phép)
- Font chữ: [Klee One](https://fonts.google.com/specimen/Klee+One) (SIL OFL) — kiểu chữ gần với 教科書体 trong sách giáo khoa
