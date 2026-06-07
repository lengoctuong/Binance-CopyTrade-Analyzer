Phân tích **Position History (Lịch sử vị thế đã đóng)** là bước quan trọng nhất để bóc trần chiến lược giao dịch thực sự, loại bỏ các yếu tố làm đẹp số liệu từ nền tảng. Từ dữ liệu thô này, có thể trích xuất các insight định lượng (quantitative insights) sau:

**1. Tỷ lệ Rủi ro / Lợi nhuận (Risk/Reward Ratio - R:R)**

* **Chỉ số PnL trung bình:** So sánh giá trị tuyệt đối giữa Lệnh Thắng Trung Bình (Average Win) và Lệnh Thua Trung Bình (Average Loss).
* **Insight:** Các tài khoản có Win Rate > 80% thường có R:R cực kỳ tệ. Lịch sử có thể cho thấy họ ăn 10 lệnh liên tiếp, mỗi lệnh lãi $5, nhưng chỉ 1 lệnh thua lỗ mất $50. Điều này chứng tỏ chiến lược kỳ vọng toán học (Expected Value) bằng 0 hoặc âm trong dài hạn.

**2. Thời gian nắm giữ vị thế (Holding Duration)**

* **Tính toán thời gian:** Trừ thời gian đóng lệnh (Close Time) cho thời gian mở lệnh (Open Time).
* **Phát hiện "Gồng lỗ chốt non":** Nếu các lệnh thắng có Holding Duration tính bằng phút (chốt lời ngay khi giá xanh), nhưng các lệnh thua có Holding Duration tính bằng ngày hoặc tuần, đây là dấu hiệu rõ ràng nhất của việc không có kỹ năng quản trị rủi ro và không đặt Stop-loss.

**3. Sự nhất quán về Phân bổ vốn và Đòn bẩy (Position Sizing & Leverage)**

* **Sự bất thường của Khối lượng (Volume/Margin):** Kiểm tra xem mức ký quỹ (Margin) hoặc đòn bẩy giữa các lệnh có đồng đều không.
* **Phát hiện thủ thuật thao túng ROI:** Lịch sử sẽ phơi bày việc trader dùng vốn cực nhỏ ($10) với đòn bẩy 50x để lấy % ROI cao ở những lệnh đầu tiên, sau đó đổi sang vốn lớn ($1000) với đòn bẩy 2x để giữ an toàn.
* **Chiến thuật nhồi lệnh (Martingale):** Lịch sử sẽ hiện rõ các chuỗi lệnh cùng một cặp giao dịch với khối lượng tăng dần đều khi giá đi ngược hướng. Đây là chiến lược có rủi ro cháy tài khoản cao nhất.

**4. Phân tích Tương quan Tài sản (Asset Correlation)**

* **Danh mục giao dịch:** Xem các mã tài sản (Ticker) được giao dịch.
* **Insight:** Trader mở cùng lúc 3 lệnh Long trên BTC, ETH, và SOL không có nghĩa là họ đang đa dạng hóa (Diversification). Do tính tương quan cao của thị trường Crypto, việc này thực chất là nhân gấp 3 lần rủi ro (Risk Exposure) vào cùng một hướng thị trường.

**5. Đánh giá Mức độ Trượt giá và Phí giao dịch (Slippage & Fees)**

* **Phân tích chi phí ẩn:** Xem tỷ trọng giữa Phí giao dịch (Trading Fee / Funding Fee) so với Lợi nhuận ròng (Net PnL).
* **Insight:** Với chiến thuật Scalping tần suất cao (High-Frequency) hoặc sử dụng đòn bẩy lớn, phí giao dịch có thể "ăn mòn" toàn bộ lợi nhuận. Nếu một tài khoản có Gross PnL dương nhưng Net PnL âm hoặc rất thấp do phí, mô hình đó không thể nhân rộng (scale) với số vốn lớn.

---

## Hướng dẫn cài đặt và khởi chạy dự án

Dự án này sử dụng **Node.js** và **Playwright** để tự động crawl dữ liệu lịch sử vị thế giao dịch của Lead Trader từ Binance Copy Trading, sau đó phân tích định lượng các chỉ số nhằm bóc trần chiến thuật thực sự của họ.

### 1. Cài đặt các thư viện cần thiết

Trước hết, bạn cần cài đặt Node.js trên máy tính của mình. Sau đó, mở terminal tại thư mục dự án và chạy lệnh sau để cài đặt các thư viện phụ thuộc (Playwright):

```bash
npm install
```

Nếu chạy lần đầu tiên và cần cài đặt trình duyệt cho Playwright, bạn có thể chạy thêm lệnh:
```bash
npx playwright install
```

### 2. Thu thập dữ liệu giao dịch (Crawl)

Sử dụng script `crawl.js` để tự động hóa việc mở trình duyệt headless, truy cập trang Copy Trading của Lead Trader, chuyển sang tab Lịch sử vị thế và tự động cuộn (auto-scroll) để tải toàn bộ lịch sử.

**Cú pháp:**
```bash
node crawl.js "<URL_LEAD_TRADER>"
```

**Ví dụ:**
```bash
node crawl.js "https://www.binance.com/en/copy-trading/lead-details/4753185532199309057?timeRange=30D"
```

*Dữ liệu tải về sẽ được tự động lưu thành file JSON trong thư mục `data/` với tên file là ID của Lead Trader (Ví dụ: `data/4753185532199309057.json`).*

### 3. Phân tích dữ liệu giao dịch (Analyze)

Sử dụng script `analyze.js` để phân tích file dữ liệu đã tải xuống và xuất báo cáo phân tích định lượng (tỷ lệ thắng thực tế, tỷ lệ rủi ro/lợi nhuận R:R, thời gian nắm giữ lệnh trung bình, cảnh báo gồng lỗ hoặc đổi đòn bẩy ảo, chỉ số biến động và Sharpe Ratio,...).

**Cú pháp:**
```bash
node analyze.js <ID_LEAD_TRADER_HOAC_TEN_FILE>
```

**Ví dụ:**
```bash
node analyze.js 4753185532199309057
```
hoặc:
```bash
node analyze.js 4753185532199309057.json
```

*Kết quả phân tích sẽ được in trực tiếp lên Terminal, đồng thời tự động lưu thành một file báo cáo Markdown đẹp mắt trong thư mục `reports/` dưới tên `<ID_LEAD_TRADER>.md` (ví dụ: `reports/4753185532199309057.md`) để tiện theo dõi và lưu trữ.*
