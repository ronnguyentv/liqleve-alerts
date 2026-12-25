// Quét BTC/ETH trên Hyperliquid theo luật RSI + Baseline gốc, báo BUY/SELL qua Telegram.
// Không có TP theo R: tin ghi các mốc thanh lý phía trước, chạm mốc nào báo mốc đó. Không đặt lệnh.
'use strict';
const fs = require('fs'), R = require('./rule.js');
const HL = 'https://api.hyperliquid.xyz/info', FILE = process.env.STATE_FILE || 'state.json';
const COINS = ['BTC', 'ETH'];
const TFS = (process.env.TFS || '15,30,45,60,90,120,180,240').split(',').map(Number).filter(m => R.TF[m]);
const LIQ = ['https://raw.githubusercontent.com/ronnguyentv/rononcrypto-data/data/liq.json', 'https://rononcrypto.com/data/liq-heat.json'];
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

const usd = v => v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : '$' + Math.round(v / 1e3) + 'K';
const pc = v => (v > 0 ? '+' : '') + v.toFixed(1) + '%';

// các mốc thanh lý hiện tại: { at, BTC: [{p, u}], ETH: [...] }; hỏng thì vẫn báo tín hiệu, chỉ thiếu mốc
async function levels() {
  for (const u of LIQ) try {
    const r = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(20000) }); if (!r.ok) continue;
    const j = await r.json(), o = { at: Date.parse(j.at) };
    for (const c of COINS) {
      const x = j.coins[c];
      if (x.longs) o[c] = x.longs.concat(x.shorts).map(a => ({ p: +a.px, u: a.size * x.mark, up: x.shorts.includes(a) }));
      else { const w = x.rows[x.rows.length - 1]; o.at = w.t; o[c] = Object.keys(w.cells).map(k => ({ p: +k, u: w.cells[k] * w.mark, up: +k > w.mark })); }
    }
    return o;
  } catch (e) { /* thử nguồn sau */ }
  return null;
}
// 3 mốc lớn nhất trong 10% theo hướng lệnh, xếp từ gần tới xa; mốc sát giá dưới 0,3% thì bỏ
function targets(lv, c, d, price) {
  return (lv && lv[c] || []).filter(x => x.up === d > 0 && d * (x.p / price - 1) >= .003 && d * (x.p / price - 1) <= .1)
    .sort((a, b) => b.u - a.u).slice(0, 3).sort((a, b) => d * (a.p - b.p)).map(x => ({ p: x.p, u: Math.round(x.u) }));
}
function entryText(c, m, z, now, price, lv) {
  const late = Math.round((now - z.at) / 6e4), L = z.t.map((x, i) => (i + 1) + '. ' + px(x.p, c) + ' · ' + usd(x.u) + ' · ' + pc((x.p / z.e - 1) * 100));
  const back = (lv && lv[c] || []).filter(x => x.up !== z.d > 0 && Math.abs(x.p / price - 1) <= .05 && z.d * (price - x.p) > 0).sort((a, b) => b.u - a.u)[0];
  return (z.d > 0 ? '🟢 BUY (LONG) ' : '🔴 SELL (SHORT) ') + c + ' ' + name(m) +
    '\nVào ' + px(z.e, c) + ' | SL ' + px(z.sl, c) + ' (' + pc((z.sl / z.e - 1) * 100) + ')' +
    (L.length ? '\n🎯 Mốc thanh lý phía ' + (z.d > 0 ? 'trên' : 'dưới') + ':\n' + L.join('\n') : '\n🎯 Chưa có mốc thanh lý lớn phía ' + (z.d > 0 ? 'trên' : 'dưới') + ' trong 10%') +
    (back ? '\n↩️ Mốc lớn ngược chiều: ' + px(back.p, c) + ' · ' + usd(back.u) : '') +
    '\nNến đóng ' + hm(z.at) + (late > 1 ? ' (tin trễ ' + late + ' phút)' : '') + ', giá lúc này ' + px(price, c) +
    (lv ? '\nMốc quét lúc ' + hm(lv.at) : '');
}

async function run(state, now, lv) {
  const first = !state.since; if (first) state.since = now;
  state.open = state.open || {}; state.seen = state.seen || {};
  const out = []; let failed = 0;
  if (lv === undefined) lv = await levels();
  for (const c of COINS) {
    const need = {}, src = {};
    for (const m of TFS) for (const k of [m, ...R.TF[m][2], R.TF[m][3]]) { const s = R.TF[k]; need[s[0]] = Math.max(need[s[0]] || 0, Math.ceil(want(m, k) * k / s[1])); }
    for (const iv in need) { try { src[iv] = await candles(c, iv, need[iv], now); } catch (e) { console.log(c, iv, e.message); } await sleep(+(process.env.GAP ?? 700)); }
    const bars = {}, get = k => { const s = R.TF[k]; if (!src[s[0]]) throw new Error('thiếu nến ' + s[0]); return bars[k] = bars[k] || R.agg(src[s[0]], k, s[1]); };
    for (const m of TFS) {
      const id = c + m;
      try {
        const b = get(m), price = b[b.length - 1].c, L = [...new Set([...R.TF[m][2], R.TF[m][3]])].map(k => { const x = get(k); return { m: k, b: x, o: R.osc(x) }; });
        // lệnh đang theo dõi: trong cùng một nến thì xét SL trước mốc
        const fine = src['15m'] || b;
        for (const key in state.open) {
          const z = state.open[key]; if (z.id !== id) continue;
          let hit = z.hit || 0, end = false;
          for (const x of fine) {
            if (x.t < z.at || end) continue;
            if (z.d > 0 ? x.l <= z.sl : x.h >= z.sl) {
              end = true; out.push({ close: key, hit, text: (hit ? '⏹ VỀ SL ' : '❌ CHẠM SL ') + c + ' ' + name(m) + '\n' + (z.d > 0 ? 'BUY' : 'SELL') + ' vào ' + px(z.e, c) + ', SL ' + px(z.sl, c) + (hit ? '. Trước đó đã chạm mốc ' + hit + '/' + z.t.length : '') }); break;
            }
            while (hit < z.t.length && (z.d > 0 ? x.h >= z.t[hit].p : x.l <= z.t[hit].p)) {
              hit++; end = hit === z.t.length;
              if (hit <= (z.hit || 0)) continue;
              out.push({ [end ? 'close' : 'mark']: key, hit, text: '🎯 CHẠM MỐC ' + hit + '/' + z.t.length + ' ' + c + ' ' + name(m) + '\n' + (z.d > 0 ? 'BUY' : 'SELL') + ' vào ' + px(z.e, c) + ', tới ' + px(z.t[hit - 1].p, c) + ' (' + pc(z.d * (z.t[hit - 1].p / z.e - 1) * 100) + ')' + (end ? '\nĐã hết mốc theo dõi.' : '\nMốc kế: ' + px(z.t[hit].p, c)) });
            }
          }
          if (!end && now - z.at > 25 * 864e5) out.push({ close: key, hit, text: '' });   // quá cũ, ngừng theo dõi
        }
        for (const s of R.signals(L, R.calc(b), m)) {
          const at = b[s.i + 1].t, key = id + '-' + at;
          if (at < Math.max(state.since, now - 6 * 36e5) || state.seen[key]) continue;   // tín hiệu cũ quá 6 tiếng thì bỏ
          const n = { id, d: s.d, e: s.e, sl: s.sl, at, hit: 0, t: targets(lv, c, s.d, s.e) };
          const sl = b.some(x => x.t >= at && (s.d > 0 ? x.l <= s.sl : x.h >= s.sl)), text = entryText(c, m, n, now, price, lv);
          out.push(sl ? { key, text: text + '\n❌ Lệnh này đã chạm SL trước khi tin tới.' } : { key, open: n, text });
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
  if (state.rule !== 'goc') { if (!first) await send('🔁 Bot đã đổi sang luật RSI + Baseline gốc: ' + TFS.map(name).join(', ') + '.\nTin sẽ ghi các mốc thanh lý thay cho TP.'); state.rule = 'goc'; }
  if (first) await send('✅ LiqLeve bot đã chạy.\nTheo dõi BTC, ETH trên ' + TFS.map(name).join(', ') + '.\nTín hiệu tự động theo luật, không phải lời khuyên.');
  else if (process.env.TEST === 'true') await send('🔔 Tin thử. Bot đang chạy, ' + (Object.keys(state.open).length || 'chưa có') + ' lệnh đang mở.');
  save();
  // gửi xong tin nào mới ghi nhớ tin đó, để lỗi giữa chừng không làm mất hay lặp tin
  state.done = state.done || [];
  for (const m of out) {
    if (m.text) await send(m.text);
    if (m.mark) state.open[m.mark].hit = m.hit;
    if (m.close) { const z = state.open[m.close]; if (m.text) state.done.push({ key: m.close, d: z.d, e: z.e, sl: z.sl, t: z.t.map(x => x.p), hit: m.hit, end: now }); delete state.open[m.close]; }
    if (m.key) state.seen[m.key] = 1;
    if (m.open) state.open[m.key] = m.open;
    save();
  }
  for (const k in state.seen) if (+k.split('-')[1] < now - 120 * 864e5) delete state.seen[k];
  // mỗi thứ Hai (giờ VN) báo một dòng để biết bot còn sống; lần ghi này cũng giữ cho lịch GitHub không bị tắt
  const wk = Math.floor((now + 7 * 36e5 - 4 * 864e5) / 6048e5);
  if (state.week !== undefined && state.week !== wk) await send('Bot vẫn chạy. Lệnh đang mở: ' + (Object.values(state.open).map(z => z.id.slice(0, 3) + ' ' + name(+z.id.slice(3)) + ' ' + (z.d > 0 ? 'BUY' : 'SELL')).join(', ') || 'không có') + '.' +
    ((state.done || []).length ? ' Đã xong ' + state.done.length + ' lệnh: ' + state.done.filter(x => x.hit > 0).length + ' lệnh chạm ít nhất mốc 1, ' + state.done.filter(x => !x.hit).length + ' lệnh chạm SL trước.' : ''));
  state.week = wk; save();
  console.log('Xong ' + new Date(now).toISOString() + ', ' + out.length + ' tin, ' + failed + ' khung lỗi');
  if (failed > TFS.length) process.exitCode = 1;
}
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { run, targets, entryText };
