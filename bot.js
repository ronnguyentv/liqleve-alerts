// Quét BTC/ETH trên Hyperliquid, báo BUY/SELL và TP/SL qua Telegram. Không đặt lệnh.
'use strict';
const fs = require('fs'), R = require('./rule.js');
const HL = 'https://api.hyperliquid.xyz/info', FILE = process.env.STATE_FILE || 'state.json';
const COINS = ['BTC', 'ETH'];
const TFS = (process.env.TFS || '15,30,45,60,90,120,180,240,300,360,480,720,1440').split(',').map(Number).filter(m => R.TF[m]);
const WEAK = [5, 10, 90];                       // khung lỗ trong test
const SRC_MIN = { '5m': 5, '15m': 15, '30m': 30, '1h': 60, '2h': 120, '4h': 240, '8h': 480, '12h': 720, '1d': 1440 };
const name = m => m === 1440 ? '1D' : m === 90 ? '90m' : m >= 60 ? m / 60 + 'H' : m + 'm';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const px = (v, c) => v.toLocaleString('en-US', { minimumFractionDigits: c === 'BTC' ? 0 : 1, maximumFractionDigits: c === 'BTC' ? 0 : 1 });
const hm = t => new Date(t).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const want = (m, k) => m === k ? 1000 : Math.max(300, Math.ceil(1000 * m / k) + 80);

async function candles(coin, iv, n, now) {
  const ms = SRC_MIN[iv] * 6e4;
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(HL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ type: 'candleSnapshot', req: { coin, interval: iv, startTime: now - Math.min(n, 5000) * ms, endTime: now } }) });
      if (!r.ok) throw new Error('Hyperliquid ' + r.status);
      const j = await r.json();
      if (!Array.isArray(j) || !j.length) throw new Error('Hyperliquid: no candles');
      return j.map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.v }));
    } catch (e) { if (i >= 3) throw e; await sleep(4000 * (i + 1)); }
  }
}

// Lỗi chỉ in mã trạng thái: không bao giờ in địa chỉ có mã bot.
async function send(text) {
  if (process.env.DRY) { console.log('[thử] ' + text.replace(/\n/g, ' | ')); return; }
  // dán thừa chữ "bot", dấu ngoặc hay cả đường link vẫn lấy được đúng mã; không bao giờ in mã ra
  const tk = ((process.env.TG_TOKEN || '').match(/\d{6,}:[\w-]{30,}/) || [])[0], chat = ((process.env.TG_CHAT || '').match(/-?\d{5,}/) || [])[0];
  if (!tk) throw new Error('TG_TOKEN không đúng dạng số:chữ' + (/\d{6,}:[\w-]{30,}/.test(process.env.TG_CHAT || '') ? ' (mã bot đang nằm ở ô TG_CHAT, hai ô bị đổi chỗ)' : /:/.test(process.env.TG_TOKEN || '') ? ' (phần sau dấu hai chấm bị thiếu)' : ' (không có dấu hai chấm)'));
  if (!chat) throw new Error('TG_CHAT không có dãy số');
  for (let i = 0; ; i++) {
    let code = 0, why = 'không kết nối được';
    try {
      const r = await fetch('https://api.telegram.org/bot' + tk + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000), body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }) });
      code = r.status; if (r.ok) return;
      why = String((await r.json().catch(() => ({}))).description || '');
    } catch (e) { /* thử lại */ }
    if (i >= 3 || (code >= 400 && code < 500 && code !== 429)) throw new Error('Telegram ' + code + ' ' + why);
    await sleep(3000 * (i + 1));
  }
}

function entryText(c, m, z, now, price) {
  const late = Math.round((now - z.at) / 6e4);
  return (z.d > 0 ? '🟢 BUY (LONG) ' : '🔴 SELL (SHORT) ') + c + ' ' + name(m) +
    '\nVào ' + px(z.e, c) + ' | SL ' + px(z.sl, c) + ' | TP ' + px(z.tp, c) +
    '\nNến đóng ' + hm(z.at) + (late > 1 ? ' (tin trễ ' + late + ' phút)' : '') + ', giá lúc này ' + px(price, c) +
    (WEAK.includes(m) ? '\n⚠️ Khung ' + name(m) + ' lỗ trong test.' : '');
}

async function run(state, now) {
  const first = !state.since; if (first) state.since = now;
  state.open = state.open || {}; state.seen = state.seen || {};
  const out = []; let failed = 0;
  for (const c of COINS) {
    const need = {}, src = {};
    for (const m of TFS) for (const k of [m, ...R.TF[m][2], R.TF[m][3]]) { const s = R.TF[k]; need[s[0]] = Math.max(need[s[0]] || 0, Math.ceil(want(m, k) * k / s[1])); }
    for (const iv in need) { try { src[iv] = await candles(c, iv, need[iv], now); } catch (e) { console.log(c, iv, e.message); } await sleep(+(process.env.GAP ?? 700)); }
    const bars = {}, get = k => { const s = R.TF[k]; if (!src[s[0]]) throw new Error('thiếu nến ' + s[0]); return bars[k] = bars[k] || R.agg(src[s[0]], k, s[1]); };
    for (const m of TFS) {
      const id = c + m;
      try {
        const b = get(m), price = b[b.length - 1].c, L = [...new Set([...R.TF[m][2], R.TF[m][3]])].map(k => { const x = get(k); return { m: k, b: x, o: R.osc(x) }; });
        // lệnh đang theo dõi: SL được xét trước TP, giống web
        const z = state.open[id];
        if (z) for (const x of b) {
          if (x.t < z.at) continue;
          const sl = z.d > 0 ? x.l <= z.sl : x.h >= z.sl, tp = z.d > 0 ? x.h >= z.tp : x.l <= z.tp;
          if (!sl && !tp) continue;
          out.push({ close: id, text: (sl ? '❌ CHẠM SL ' : '✅ CHẠM TP ') + c + ' ' + name(m) + '\n' + (z.d > 0 ? 'BUY' : 'SELL') + ' vào ' + px(z.e, c) + ', ' + (sl ? 'SL ' + px(z.sl, c) : 'TP ' + px(z.tp, c)) }); break;
        }
        for (const s of R.signals(L, R.calc(b), m)) {
          const at = b[s.i + 1].t, key = id + '-' + at;
          if (at < state.since || state.seen[key]) continue;
          const n = { d: s.d, e: s.e, sl: s.sl, tp: s.tp, at };
          if (s.x === -1) out.push({ key, id, open: n, text: entryText(c, m, n, now, price) });
          else out.push({ key, text: entryText(c, m, n, now, price) + '\n' + (s.r > 0 ? '✅ Lệnh này đã chạm TP trước khi tin tới.' : '❌ Lệnh này đã chạm SL trước khi tin tới.') });
        }
      } catch (e) { failed++; console.log(id, e.message); }
    }
  }
  return { out, failed, first };
}

async function main() {
  // chưa dán Secrets thì nghỉ, không báo lỗi mỗi 15 phút
  if (!process.env.DRY && !((process.env.TG_TOKEN || '').trim() && (process.env.TG_CHAT || '').trim())) { console.log('::warning::Chưa có Secrets TG_TOKEN và TG_CHAT, bot chưa chạy.'); return; }
  const now = +process.env.NOW || Date.now();
  let state = {}; try { state = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { /* lần đầu */ }
  const save = () => fs.writeFileSync(FILE, JSON.stringify(state, null, 1) + '\n');
  const { out, failed, first } = await run(state, now);
  if (first) await send('✅ LiqLeve bot đã chạy.\nTheo dõi BTC, ETH trên ' + TFS.map(name).join(', ') + '.\nTín hiệu tự động theo luật, không phải lời khuyên.');
  else if (process.env.TEST === 'true') await send('🔔 Tin thử. Bot đang chạy, ' + (Object.keys(state.open).length || 'chưa có') + ' lệnh đang mở.');
  save();
  // gửi xong tin nào mới ghi nhớ tin đó, để lỗi giữa chừng không làm mất hay lặp tin
  for (const m of out) { await send(m.text); if (m.close) delete state.open[m.close]; if (m.key) state.seen[m.key] = 1; if (m.open) state.open[m.id] = m.open; save(); }
  for (const k in state.seen) if (+k.split('-')[1] < now - 120 * 864e5) delete state.seen[k];
  // mỗi thứ Hai (giờ VN) báo một dòng để biết bot còn sống; lần ghi này cũng giữ cho lịch GitHub không bị tắt
  const wk = Math.floor((now + 7 * 36e5 - 4 * 864e5) / 6048e5);
  if (state.week !== undefined && state.week !== wk) await send('Bot vẫn chạy. Lệnh đang mở: ' + (Object.keys(state.open).map(k => k.slice(0, 3) + ' ' + name(+k.slice(3)) + ' ' + (state.open[k].d > 0 ? 'BUY' : 'SELL')).join(', ') || 'không có') + '.');
  state.week = wk; save();
  console.log('Xong ' + new Date(now).toISOString() + ', ' + out.length + ' tin, ' + failed + ' khung lỗi');
  if (failed > TFS.length) process.exitCode = 1;
}
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { run };
