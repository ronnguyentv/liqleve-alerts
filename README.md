# LiqLeve alerts

Bot báo BUY/SELL, mốc thanh lý và SL của BTC, ETH qua Telegram, 15 phút quét một lần. Giá lấy từ Hyperliquid. Bot không đặt lệnh.

- Secrets cần có: `TG_TOKEN` (mã bot) và `TG_CHAT` (chat id). Không ghi hai mã này vào file nào trong repo.
- Tin thử: Actions → alerts → Run workflow.
- `rule.js` lấy từ chart của liqleve.com, không sửa tay.
- Tín hiệu tự động theo luật cố định, không phải lời khuyên đầu tư.
