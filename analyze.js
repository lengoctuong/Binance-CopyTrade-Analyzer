const fs = require('fs');
const path = require('path');

/**
 * Tính phân vị (Percentile) của một mảng số
 */
function getPercentile(arr, percentile) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const index = (sorted.length - 1) * percentile;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

/**
 * Phân tích dữ liệu lịch sử vị thế từ Binance
 */
function analyzeData() {
  // Lấy tên file từ tham số dòng lệnh
  const fileName = process.argv[2];
  
  if (!fileName) {
    console.error('Lỗi: Vui lòng cung cấp tên file hoặc ID trader. Ví dụ: node analyze.js 4753185532199309057');
    return;
  }

  // Hỗ trợ cả ID trader và đường dẫn đầy đủ
  const filePath = fileName.endsWith('.json') 
    ? path.join(__dirname, 'data', fileName)
    : path.join(__dirname, 'data', `${fileName}.json`);

  if (!fs.existsSync(filePath)) {
    console.error(`Lỗi: Không tìm thấy file tại ${filePath}`);
    return;
  }

  let rawData;
  try {
    rawData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (e) {
    console.error('Lỗi: File JSON không hợp lệ.');
    return;
  }

  // Dữ liệu thực tế từ Binance nằm trong .data.list
  const positions = rawData.data?.list || rawData.data || [];

  if (!Array.isArray(positions) || positions.length === 0) {
    console.log('Không tìm thấy dữ liệu vị thế nào để phân tích.');
    return;
  }

  const traderId = path.basename(filePath, '.json');
  const reportsDir = path.join(__dirname, 'reports');
  if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir);
  }
  const reportPath = path.join(reportsDir, `${traderId}.md`);

  const consoleLines = [];
  const mdLines = [];

  function addHeader(title, level = 2) {
    const hashes = '#'.repeat(level);
    consoleLines.push(`\n--- ${title.toUpperCase()} ---`);
    mdLines.push(`\n${hashes} ${title}`);
  }

  function addLine(text = '') {
    consoleLines.push(text);
    mdLines.push(text);
  }

  // Tiêu đề chính
  consoleLines.push('==================================================');
  consoleLines.push(`PHÂN TÍCH CHIẾN THUẬT LEAD TRADER (${positions.length} lệnh cuối)`);
  consoleLines.push('==================================================\n');

  mdLines.push(`# PHÂN TÍCH CHIẾN THUẬT LEAD TRADER (${positions.length} lệnh cuối)\n`);

  let totalWin = 0;
  let totalLoss = 0;
  let winCount = 0;
  let lossCount = 0;
  let totalDuration = 0;
  let winDuration = 0;
  let lossDuration = 0;
  let totalFees = 0; // Lưu ý: Một số API không trả về fee trực tiếp trong list này

  const symbolStats = {};

  positions.forEach(pos => {
    const pnl = parseFloat(pos.closingPnl || 0);
    const openTime = parseInt(pos.opened || 0);
    const closeTime = pos.closed ? parseInt(pos.closed) : null;
    
    // Chỉ tính thời gian nếu lệnh đã đóng hoàn toàn
    if (closeTime && openTime) {
      const duration = (closeTime - openTime) / 1000; // giây
      
      if (pnl > 0) {
        totalWin += pnl;
        winCount++;
        winDuration += duration;
      } else {
        totalLoss += Math.abs(pnl);
        lossCount++;
        lossDuration += duration;
      }
      totalDuration += duration;
    } else {
      // Nếu lệnh chưa đóng hoàn toàn, vẫn tính PnL nhưng không tính thời gian
      if (pnl > 0) {
        totalWin += pnl;
        winCount++;
      } else {
        totalLoss += Math.abs(pnl);
        lossCount++;
      }
    }

    // Thống kê theo cặp tiền
    if (!symbolStats[pos.symbol]) {
      symbolStats[pos.symbol] = { count: 0, pnl: 0, win: 0 };
    }
    symbolStats[pos.symbol].count++;
    symbolStats[pos.symbol].pnl += pnl;
    if (pnl > 0) symbolStats[pos.symbol].win++;
  });

  const avgWin = winCount > 0 ? totalWin / winCount : 0;
  const avgLoss = lossCount > 0 ? totalLoss / lossCount : 0;
  const rrRatio = avgLoss > 0 ? avgWin / avgLoss : Infinity;
  const winRate = (winCount / positions.length) * 100;

  // --- TÍNH TOÁN EXPECTANCY (KỲ VỌNG / LỢI THẾ GIAO DỊCH) ---
  const winRateProb = winCount / positions.length;
  const lossRateProb = 1 - winRateProb;
  const expectancyPnl = (winRateProb * avgWin) - (lossRateProb * avgLoss);

  let totalWinRoi = 0;
  let totalLossRoi = 0;
  let winRoiCount = 0;
  let lossRoiCount = 0;
  positions.forEach(pos => {
    const pnl = parseFloat(pos.closingPnl || 0);
    const roi = pos.roi ? parseFloat(pos.roi) : null;
    if (roi !== null && !isNaN(roi)) {
      if (pnl > 0) {
        totalWinRoi += roi;
        winRoiCount++;
      } else {
        totalLossRoi += Math.abs(roi);
        lossRoiCount++;
      }
    }
  });
  const avgWinRoi = winRoiCount > 0 ? totalWinRoi / winRoiCount : 0;
  const avgLossRoi = lossRoiCount > 0 ? totalLossRoi / lossRoiCount : 0;
  const expectancyRoi = (winRateProb * avgWinRoi - lossRateProb * avgLossRoi) * 100; // hiển thị dạng %

  // --- TÍNH TOÁN SHARPE RATIO ---
  // 1. Sharpe Ratio theo Daily PnL
  const closeTimes = positions
    .map(pos => pos.closed ? parseInt(pos.closed) : null)
    .filter(t => t !== null);

  let dailyPnLSharpe = 0;
  let annualizedSharpe = 0;
  let totalDaysAnalyzed = 0;

  if (closeTimes.length > 0) {
    const dayMs = 24 * 60 * 60 * 1000;
    const minTime = Math.min(...closeTimes);
    const maxTime = Math.max(...closeTimes);
    const startDay = Math.floor(minTime / dayMs);
    const endDay = Math.floor(maxTime / dayMs);
    totalDaysAnalyzed = endDay - startDay + 1;

    const dailyPnLMap = {};
    for (let d = startDay; d <= endDay; d++) {
      dailyPnLMap[d] = 0;
    }

    positions.forEach(pos => {
      if (pos.closed) {
        const d = Math.floor(parseInt(pos.closed) / dayMs);
        const pnl = parseFloat(pos.closingPnl || 0);
        if (dailyPnLMap[d] !== undefined) {
          dailyPnLMap[d] += pnl;
        }
      }
    });

    const pnlValues = Object.values(dailyPnLMap);
    const n = pnlValues.length;
    if (n > 0) {
      const meanPnL = pnlValues.reduce((sum, val) => sum + val, 0) / n;
      const variancePnL = pnlValues.reduce((sum, val) => sum + Math.pow(val - meanPnL, 2), 0) / (n > 1 ? n - 1 : 1);
      const stdDevPnL = Math.sqrt(variancePnL);

      dailyPnLSharpe = stdDevPnL > 0 ? meanPnL / stdDevPnL : 0;
      annualizedSharpe = dailyPnLSharpe * Math.sqrt(365); // Thị trường crypto chạy 24/7/365
    }
  }

  // 2. Sharpe Ratio theo Trade ROI
  let tradeRoiSharpe = 0;
  const rois = positions
    .map(pos => pos.roi ? parseFloat(pos.roi) : null)
    .filter(r => r !== null && !isNaN(r));

  if (rois.length > 0) {
    const meanRoi = rois.reduce((sum, val) => sum + val, 0) / rois.length;
    const varianceRoi = rois.reduce((sum, val) => sum + Math.pow(val - meanRoi, 2), 0) / (rois.length > 1 ? rois.length - 1 : 1);
    const stdDevRoi = Math.sqrt(varianceRoi);

    tradeRoiSharpe = stdDevRoi > 0 ? meanRoi / stdDevRoi : 0;
  }

  // 3. Phân tích đòn bẩy (Leverage)
  const leverages = positions
    .map(pos => pos.leverage ? parseFloat(pos.leverage) : null)
    .filter(l => l !== null && !isNaN(l));

  let avgLeverage = 0;
  let minLeverage = 0;
  let maxLeverage = 0;
  let medianLeverage = 0;
  let levDist = { low: 0, med: 0, high: 0, ultra: 0 }; // <=10x, 11x-30x, 31x-50x, >50x

  if (leverages.length > 0) {
    avgLeverage = leverages.reduce((sum, val) => sum + val, 0) / leverages.length;
    minLeverage = Math.min(...leverages);
    maxLeverage = Math.max(...leverages);
    medianLeverage = getPercentile(leverages, 0.5);

    leverages.forEach(lev => {
      if (lev <= 10) levDist.low++;
      else if (lev <= 30) levDist.med++;
      else if (lev <= 50) levDist.high++;
      else levDist.ultra++;
    });
  }

  // 4. Phân phối ROI (Percentiles)
  let roiMin = 0;
  let roiQ1 = 0;
  let roiMedian = 0;
  let roiQ3 = 0;
  let roiMax = 0;
  if (rois.length > 0) {
    roiMin = Math.min(...rois) * 100;
    roiQ1 = getPercentile(rois, 0.25) * 100;
    roiMedian = getPercentile(rois, 0.50) * 100;
    roiQ3 = getPercentile(rois, 0.75) * 100;
    roiMax = Math.max(...rois) * 100;
  }

  // 5. Phân phối PnL
  const pnls = positions
    .map(pos => parseFloat(pos.closingPnl || 0))
    .filter(p => !isNaN(p));

  let pnlMin = 0;
  let pnlQ1 = 0;
  let pnlMedian = 0;
  let pnlQ3 = 0;
  let pnlMax = 0;
  let pnlAvg = 0;

  if (pnls.length > 0) {
    pnlMin = Math.min(...pnls);
    pnlQ1 = getPercentile(pnls, 0.25);
    pnlMedian = getPercentile(pnls, 0.50);
    pnlQ3 = getPercentile(pnls, 0.75);
    pnlMax = Math.max(...pnls);
    pnlAvg = pnls.reduce((sum, val) => sum + val, 0) / pnls.length;
  }

  const avgTradesPerDay = totalDaysAnalyzed > 0 ? (positions.length / totalDaysAnalyzed) : 0;

  // Bắt đầu đẩy nội dung vào báo cáo
  if (rawData.overview) {
    const ov = rawData.overview;
    addHeader('0. THÔNG TIN LEAD TRADER (TRÊN BINANCE)');
    if (ov.aum) addLine(`Tài sản quản lý (AUM):     ${ov.aum}`);
    if (ov.leadingMarginBalance) addLine(`Số dư ký quỹ của Lead:     ${ov.leadingMarginBalance}`);
    if (ov.copierPnl) addLine(`Lợi nhuận của Người copy:  ${ov.copierPnl}`);
    if (ov.perfRoi && ov.perfPnl && ov.perfTimeRange) {
      addLine(`Hiệu suất (${ov.perfTimeRange}):       ROI: ${ov.perfRoi} | PnL: ${ov.perfPnl}`);
    }
    if (ov.sharpeRatio) addLine(`Chỉ số Sharpe (Binance):   ${ov.sharpeRatio}`);
    if (ov.mdd) addLine(`MDD (Sụt giảm tối đa):     ${ov.mdd}`);
  }

  addHeader('1. HIỆU SUẤT TỔNG QUAN');
  addLine(`Tỷ lệ Thắng (Win Rate): ${winRate.toFixed(2)}% (${winCount}/${positions.length})`);
  addLine(`Tần suất giao dịch:      ${avgTradesPerDay.toFixed(2)} lệnh/ngày (Tổng ${positions.length} lệnh trong ${totalDaysAnalyzed} ngày)`);
  addLine(`Lợi nhuận TB lệnh thắng: $${avgWin.toFixed(2)}`);
  addLine(`Thua lỗ TB lệnh thua:    $${avgLoss.toFixed(2)}`);
  addLine(`Tỷ lệ R:R thực tế:       1:${rrRatio.toFixed(2)}`);
  addLine(`Kỳ vọng mỗi lệnh (Expectancy PnL): $${expectancyPnl.toFixed(2)} (Trung bình số tiền kiếm được trên mỗi lệnh)`);
  addLine(`Kỳ vọng ROI (Expectancy ROI):      ${expectancyRoi.toFixed(2)}% (Trung bình % ROI kiếm được trên mỗi lệnh)`);
  
  if (expectancyPnl > 0) {
    addLine('\n✅ ĐÁNH GIÁ CHIẾN THUẬT: Chiến thuật có "Lợi thế giao dịch" (Trading Edge) DƯƠNG. Về dài hạn, trader này sẽ kiếm được tiền.');
  } else {
    addLine('\n⚠️ CẢNH BÁO CHIẾN THUẬT: Chiến thuật có "Lợi thế giao dịch" (Trading Edge) ÂM. Trader này đang mất tiền trên mỗi lệnh giao dịch về mặt dài hạn.');
  }

  if (winRate > 80 && expectancyPnl <= 0) {
    addLine('🚨 CẢNH BÁO NGUY HIỂM: "Bẫy Win Rate cao". Mặc dù tỷ lệ thắng rất cao (>80%), nhưng kỳ vọng (Expectancy) lại âm do thua lỗ ở các lệnh thua quá lớn, nuốt chửng toàn bộ lợi nhuận.');
  } else if (winRate > 80 && rrRatio < 0.3) {
    addLine('⚠️ CẢNH BÁO: "Win Rate" ảo. Lãi thì ít mà lỗ thì cực nặng. Đây là dấu hiệu của việc gồng lỗ không đặt Stop-loss.');
  } else if (rrRatio > 1) {
    addLine('✅ ĐÁNH GIÁ: Trader có kỹ năng quản trị rủi ro tốt (Lãi TB > Lỗ TB).');
  }

  addHeader('2. THỜI GIAN NẮM GIỮ (HOLDING DURATION)');
  addLine(`Thời gian giữ lệnh TB:       ${(totalDuration / positions.length / 60).toFixed(2)} phút`);
  addLine(`Thời gian giữ lệnh THẮNG TB: ${(winDuration / winCount / 60).toFixed(2)} phút`);
  addLine(`Thời gian giữ lệnh THUA TB:  ${(lossDuration / lossCount / 60).toFixed(2)} phút`);

  if (lossDuration / lossCount > (winDuration / winCount) * 3) {
    addLine('\n⚠️ PHÁT HIỆN: "Gồng lỗ kinh niên". Thời gian gồng lệnh thua gấp nhiều lần lệnh thắng.');
  }

  addHeader('3. CHỈ SỐ BIẾN ĐỘNG & SHARPE (SHARPE RATIO)');
  addLine(`Số ngày phân tích:           ${totalDaysAnalyzed} ngày`);
  addLine(`Sharpe Ratio (Daily PnL):    ${annualizedSharpe.toFixed(4)} (Thường niên hóa)`);
  addLine(`Sharpe Ratio (Trade ROI):     ${tradeRoiSharpe.toFixed(4)} (Theo từng lệnh)`);
  
  if (annualizedSharpe > 2) {
    addLine('\n✅ ĐÁNH GIÁ: Chỉ số Sharpe rất xuất sắc. Lợi nhuận hàng ngày cực kỳ đều đặn và ít biến động.');
  } else if (annualizedSharpe > 1) {
    addLine('\n✅ ĐÁNH GIÁ: Chỉ số Sharpe tốt. Lợi nhuận tương đối ổn định.');
  } else if (annualizedSharpe > 0) {
    addLine('\n⚠️ ĐÁNH GIÁ: Chỉ số Sharpe thấp. Lợi nhuận hàng ngày có biến động rất lớn so với mức lãi.');
  } else if (annualizedSharpe < 0) {
    addLine('\n⚠️ ĐÁNH GIÁ: Sharpe âm. Tài khoản đang thua lỗ hoặc phân bổ lợi nhuận không đồng đều.');
  }

  addHeader('4. PHÂN PHỐI HIỆU SUẤT (ROI PERCENTILES)');
  addLine(`ROI Thấp nhất (Min):         ${roiMin.toFixed(2)}%`);
  addLine(`ROI Phân vị 25% (Q1):        ${roiQ1.toFixed(2)}% (25% số lệnh có ROI thấp hơn mức này)`);
  addLine(`ROI Trung vị 50% (Q2):       ${roiMedian.toFixed(2)}% (50% số lệnh có ROI thấp hơn mức này)`);
  addLine(`ROI Phân vị 75% (Q3):        ${roiQ3.toFixed(2)}% (75% số lệnh có ROI thấp hơn mức này)`);
  addLine(`ROI Cao nhất (Max):          ${roiMax.toFixed(2)}%`);

  if (roiMedian < 0 && winRate > 70) {
    addLine('\n⚠️ CẢNH BÁO: Dù Win Rate cao nhưng ROI trung vị vẫn âm hoặc cực thấp. Lịch sử giao dịch có thể bị méo do một vài lệnh gồng quá đà.');
  }

  addHeader('5. PHÂN PHỐI LỢI NHUẬN (PNL DISTRIBUTIONS)');
  addLine(`PnL Tệ nhất (Min):           $${pnlMin.toFixed(2)}`);
  addLine(`PnL Phân vị 25% (Q1):        $${pnlQ1.toFixed(2)}`);
  addLine(`PnL Trung vị 50% (Q2):       $${pnlMedian.toFixed(2)}`);
  addLine(`PnL Phân vị 75% (Q3):        $${pnlQ3.toFixed(2)}`);
  addLine(`PnL Tốt nhất (Max):          $${pnlMax.toFixed(2)}`);
  addLine(`PnL Trung bình (Mean):       $${pnlAvg.toFixed(2)}`);

  addHeader('6. TỔNG QUAN ĐÒN BẨY (LEVERAGE INSIGHTS)');
  addLine(`Đòn bẩy: TB ${avgLeverage.toFixed(1)}x | Trung vị ${medianLeverage}x | Nhỏ nhất ${minLeverage}x | Lớn nhất ${maxLeverage}x`);
  addLine('Phân bổ mức đòn bẩy:');
  addLine(`- Thấp (<= 10x):             ${levDist.low} lệnh (${(levDist.low / leverages.length * 100).toFixed(1)}%)`);
  addLine(`- Trung bình (11x-30x):      ${levDist.med} lệnh (${(levDist.med / leverages.length * 100).toFixed(1)}%)`);
  addLine(`- Cao (31x-50x):             ${levDist.high} lệnh (${(levDist.high / leverages.length * 100).toFixed(1)}%)`);
  addLine(`- Cực cao (> 50x):           ${levDist.ultra} lệnh (${(levDist.ultra / leverages.length * 100).toFixed(1)}%)`);

  if (avgLeverage > 30) {
    addLine('\n⚠️ CẢNH BÁO: Trader sử dụng đòn bẩy trung bình rất cao. Rủi ro cháy tài khoản lớn khi thị trường biến động mạnh.');
  }

  addHeader('7. TOP CẶP TIỀN GIAO DỊCH');
  Object.entries(symbolStats)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5)
    .forEach(([symbol, stats]) => {
      const sWinRate = (stats.win / stats.count) * 100;
      addLine(`- ${symbol.padEnd(12)}: ${stats.count} lệnh | WinRate: ${sWinRate.toFixed(1)}% | PnL: $${stats.pnl.toFixed(2)}`);
    });

  // Đóng kết thúc phần console
  consoleLines.push('\n==================================================');

  // Ghi file báo cáo markdown
  const mdContent = mdLines.join('\n');
  fs.writeFileSync(reportPath, mdContent, 'utf8');

  // In ra màn hình console
  consoleLines.forEach(line => console.log(line));
  console.log(`\n💾 Đã lưu báo cáo phân tích vào: ${reportPath}`);
}

analyzeData('data.json');
