const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

// Lấy URL từ tham số dòng lệnh
const targetUrl = process.argv[2] || 'https://www.binance.com/en/copy-trading/lead-details/4753185532199309057?timeRange=30D';
const traderId = targetUrl.split('/').pop().split('?')[0];
const dataDir = path.join(__dirname, 'data');

if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);
const outputFile = path.join(dataDir, `${traderId}.json`);

(async () => {
  console.log(`Target Trader ID: ${traderId}`);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  const page = await context.newPage();

  let allPositions = [];

  // Lắng nghe API
  page.on('response', async response => {
    const url = response.url();
    // Danh sách các từ khóa API có thể chứa dữ liệu lịch sử
    const keywords = ['get-closed-position', 'position-history', 'get-copy-trade-history', 'history-list'];
    
    if (keywords.some(k => url.includes(k))) {
      console.log(`Phát hiện API dữ liệu: ...${url.slice(-50)}`);
      try {
        const json = await response.json();
        const list = json.data?.list || json.data?.data?.list || json.data || [];
        if (Array.isArray(list)) {
          list.forEach(item => {
            if (item.id && !allPositions.find(p => p.id === item.id)) {
              allPositions.push(item);
            }
          });
          console.log(`Đã cập nhật: ${allPositions.length} lệnh.`);
          fs.writeFileSync(outputFile, JSON.stringify({ data: { list: allPositions } }, null, 2));
        }
      } catch (e) {}
    }
  });

  try {
    console.log('Đang tải trang...');
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    
    // Đợi một chút để các script load
    await page.waitForTimeout(5000);

    // Xử lý các thông báo chặn màn hình (Cookies, Tips)
    console.log('Kiểm tra và dọn dẹp các popup (Cookies, Tips)...');
    const overlays = [
      'button:has-text("Accept")',
      'button:has-text("Accept Cookies")',
      'button:has-text("Accept Cookies & Continue")',
      '.bn-overlay-close',
      'text="Skip"',
      '#onetrust-accept-btn-handler'
    ];

    for (const s of overlays) {
      try {
        if (await page.locator(s).isVisible()) {
          await page.click(s, { timeout: 2000 });
          console.log(`Đã đóng popup: ${s}`);
        }
      } catch (e) {}
    }

    console.log('Tìm và click tab Lịch sử vị thế...');
    const selectors = [
      'text="Position History"', 
      'text="Lịch sử vị thế"', 
      'div[id*="PositionHistory"]',
      'div:has-text("Position History")'
    ];

    let clicked = false;
    for (const s of selectors) {
      try {
        const el = page.locator(s).last();
        if (await el.isVisible()) {
          await el.click({ timeout: 5000 });
          console.log(`Đã click tab bằng: ${s}`);
          clicked = true;
          break;
        }
      } catch (e) {}
    }

    if (!clicked) {
      console.log('Không tìm thấy tab bằng click trực tiếp, thử dùng lệnh force click...');
      await page.click('text="Position History"', { force: true }).catch(() => {});
    }

    await page.waitForTimeout(4000);

    console.log('Bắt đầu cuộn (Auto-Scroll)...');
    let lastCount = 0;
    let noNewDataRetries = 0;

    for (let i = 0; i < 40; i++) {
      await page.mouse.wheel(0, 1500);
      await page.waitForTimeout(2000);

      if (allPositions.length > 0 && allPositions.length === lastCount) {
        noNewDataRetries++;
      } else if (allPositions.length > 0) {
        noNewDataRetries = 0;
      }
      lastCount = allPositions.length;
      if (noNewDataRetries >= 6) break;
    }

    // --- CHUYỂN MỐC THỜI GIAN THÀNH 365 DAYS ---
    try {
      console.log('Đang chuyển mốc thời gian hiển thị sang 365 Days...');
      const dropdown = page.locator('//div[text()="Performance"]/following-sibling::div//*[contains(text(), "Days") or contains(text(), "All")]').first();
      if (await dropdown.isVisible()) {
        await dropdown.click({ timeout: 5000 });
        await page.waitForTimeout(1000);
        
        const options = page.locator('text="365 Days"');
        const count = await options.count();
        let clickedOption = false;
        for (let i = 0; i < count; i++) {
          const el = options.nth(i);
          if (await el.isVisible()) {
            await el.click({ timeout: 5000 });
            clickedOption = true;
            console.log('Đã chuyển thành công sang mốc 365 Days.');
            break;
          }
        }
        if (clickedOption) {
          await page.waitForTimeout(3000); // Đợi dữ liệu mới tải xong
        }
      }
    } catch (e) {
      console.error('Không thể chuyển mốc thời gian sang 365 Days:', e.message);
    }

    // --- CÀO THÊM THÔNG TIN TỔNG QUAN ---
    console.log('Đang thu thập thông tin tổng quan của Lead Trader...');
    const overview = await page.evaluate(() => {
      const text = document.body.innerText;
      
      const findValueByLabel = (label) => {
        const regex = new RegExp(label + '\\s+([^\\n]+)', 'i');
        const match = text.match(regex);
        return match ? match[1].trim() : null;
      };

      const perfMatch = text.match(/Performance\s+([^\n]+)\s+ROI\s+PnL\s+([^\n]+)\s+([^\n]+)/i);
      
      return {
        aum: findValueByLabel('AUM'),
        leadingMarginBalance: findValueByLabel('Leading Margin Balance'),
        copierPnl: findValueByLabel('Copier PnL'),
        sharpeRatio: findValueByLabel('Sharpe Ratio'),
        mdd: findValueByLabel('MDD'),
        perfTimeRange: perfMatch ? perfMatch[1] : null,
        perfRoi: perfMatch ? perfMatch[2] : null,
        perfPnl: perfMatch ? perfMatch[3] : null
      };
    }).catch(err => {
      console.error('Lỗi khi cào overview:', err);
      return null;
    });

    if (overview) {
      console.log('Đã cào thông tin tổng quan thành công:', overview);
      fs.writeFileSync(outputFile, JSON.stringify({
        overview,
        data: { list: allPositions }
      }, null, 2));
    }

  } catch (error) {
    console.error('Lỗi chi tiết:', error);
  } finally {
    if (allPositions.length === 0) {
      const debugFile = `debug_${traderId}.png`;
      await page.screenshot({ path: debugFile, fullPage: true });
      console.log(`LỖI: 0 lệnh. Đã chụp ảnh màn hình: ${debugFile}`);
    }
    await browser.close();
    console.log(`========================================`);
    console.log(`KẾT THÚC: ${allPositions.length} lệnh cho Trader ${traderId}`);
    console.log(`========================================`);
  }
})();
