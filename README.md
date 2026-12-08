# Voxtext

Ứng dụng web chuyển văn bản thành giọng đọc đa ngôn ngữ, nghe thử và tải file MP3. Ứng dụng dùng Google Cloud Text-to-Speech để lấy danh sách ngôn ngữ/giọng hiện hành và tạo audio ở máy chủ.

## Chạy ứng dụng

Cần Node.js 20 trở lên. Dự án không cần cài thư viện ngoài.

1. Trong Google Cloud Console, tạo một dự án, bật Cloud Text-to-Speech API và tạo API key chỉ cho máy chủ. Google Cloud có thể yêu cầu bật billing.
2. Sao chép .env.example thành .env, rồi điền GOOGLE_TTS_API_KEY.
3. Chạy máy chủ bằng lệnh npm start.
4. Mở http://127.0.0.1:4173.

Có thể đặt PORT để đổi cổng. API key chỉ được đọc từ môi trường máy chủ; không đưa key vào public/ hoặc trình duyệt. Chưa cấu hình key thì giao diện vẫn mở và liệt kê các ngôn ngữ dự phòng, nhưng không tạo được audio thật.

Máy chủ mặc định lắng nghe trên `0.0.0.0` để Render có thể truy cập. Khi chạy trên máy cá nhân, vẫn mở `http://127.0.0.1:4173`; có thể đặt `HOST=127.0.0.1` nếu chỉ muốn máy chủ nhận kết nối từ máy của bạn.

## Đưa lên GitHub và Render

Upload cả thư mục `src/` và `public/` cùng các file ở gốc dự án lên GitHub, giữ nguyên cấu trúc:

```text
package.json
render.yaml
src/
  server.mjs
  provider.mjs
public/
  index.html
  app.js
  styles.css
  logo.png
  favicon.png
  apple-touch-icon.png
```

Không upload `.env` chứa API key. Dự án này cần máy chủ Node.js nên GitHub Pages không chạy được chức năng tạo MP3.

Với Web Service đã tạo trên Render, mở **Settings** và đặt:

| Mục | Giá trị |
| --- | --- |
| Root Directory | Để trống nếu `package.json`, `src/` và `public/` nằm ngay gốc repository |
| Build Command | `npm install --omit=dev` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Trong **Environment**, thêm `NODE_VERSION=22` và `GOOGLE_TTS_API_KEY` với key của bạn. Để Render tự cấp `PORT`; không cần đặt `PORT` hoặc `HOST`. Sau khi cập nhật mã trên GitHub, chọn **Manual Deploy → Deploy latest commit**.

Nếu tạo dịch vụ mới, có thể dùng **New → Blueprint**, chọn repository và dùng file `render.yaml` có sẵn. Render sẽ hỏi giá trị `GOOGLE_TTS_API_KEY`. File Blueprint không tự cập nhật Settings của Web Service đã tạo thủ công.

### Lỗi Cannot find module trên Render

Nếu log ghi `Cannot find module '/opt/render/project/src/src/server.mjs'`, hãy kiểm tra nhánh GitHub mà Render đang triển khai có file `src/server.mjs` và `src/provider.mjs`, đúng chữ thường. `/opt/render/project/src` là thư mục checkout của Render; phần `src/server.mjs` phía sau là đường dẫn trong ứng dụng, nên hai lần `src` là bình thường.

Nếu file đang nằm trong một thư mục bao ngoài, ví dụ `noii/src/server.mjs`, đặt **Root Directory** là `noii`. Nếu đã upload các file rời ở gốc, đưa chúng vào đúng các thư mục ở trên. Giữ **Start Command** là `npm start`, rồi triển khai commit mới nhất.

## Sử dụng

- Nhập tối đa 5.000 ký tự, chọn ngôn ngữ và một trong các giọng mà dịch vụ trả về.
- Nghe thử bằng một câu mẫu theo ngôn ngữ đã chọn hoặc tạo audio từ nội dung của bạn.
- Nghe trực tiếp trong trang rồi tải MP3 về máy.
- Văn bản và audio không được lưu trên máy chủ. Audio chỉ tồn tại trong bộ nhớ trình duyệt của phiên hiện tại.

## Kiểm thử

Chạy npm test. Bộ kiểm thử dùng provider giả lập để kiểm tra xác thực, lọc giọng theo ngôn ngữ, phản hồi MP3 và xử lý lỗi mà không cần API key. Tạo audio thật cần cấu hình Google Cloud API key.

## Giới hạn hiện tại

- Google Cloud Text-to-Speech cung cấp các ngôn ngữ và giọng đang khả dụng cho dự án/API key; danh mục có thể thay đổi theo thời gian.
- Tạo MP3 thật cần kết nối mạng và API key hợp lệ. Số ký tự hoặc lượt gọi có thể chịu quota và phí của Google Cloud.
- Mỗi lần tạo giới hạn 5.000 ký tự. Hỗ trợ văn bản dài hơn và các nhà cung cấp khác có thể bổ sung ở giai đoạn sau.
