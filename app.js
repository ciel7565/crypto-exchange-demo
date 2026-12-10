// 제국 거래소 데모 — 샘플 데이터만 사용합니다. 외부 API 호출, 지갑, 결제 없음.
// 참고 자료: 구글 드라이브의 bitpider 암호화폐 거래소 소개서와 거래소플랫폼 견적서(2019-01-11)
// — BTC/ETH 마켓, 통합 어드민(회원·거래·정산·CS), 4개 언어, Cold Wallet·망 분리 보안 구조를 화면으로 옮긴 데모입니다.
const COINS = {
  BTC: { name: "비트코인", price: 142500000, change: 2.31 },
  ETH: { name: "이더리움", price: 4850000, change: -1.12 },
  SOL: { name: "솔라나", price: 312000, change: 4.05 },
  XRP: { name: "리플", price: 3250, change: 0.84 },
};
let selected = "BTC";
let market = "KRW"; // KRW / BTC / ETH 마켓
let lang = "ko";

const I18N = {
  ko: { demoBadge: "데모 · 실제 거래 아님", chart: "차트", orderBook: "호가창 (샘플)", price: "가격", qty: "수량", total: "합계", admin: "관리자 패널 (샘플)", members: "가입 회원", todayTrades: "오늘 체결 건수", todayVolume: "오늘 거래대금", pending: "입출금 대기", suspicious: "의심 거래 모니터링", adminNote: "회원 관리 · 거래 관리 · 정산 · CS 관리 화면의 샘플입니다. 실제 데이터가 아닙니다.", security: "보안 (데모 안내)" },
  en: { demoBadge: "Demo · Not real trading", chart: "Chart", orderBook: "Order Book (sample)", price: "Price", qty: "Amount", total: "Total", admin: "Admin Panel (sample)", members: "Members", todayTrades: "Trades today", todayVolume: "Volume today", pending: "Pending deposits/withdrawals", suspicious: "Suspicious trade monitoring", adminNote: "Sample of member, trade, settlement and CS management screens. Not real data.", security: "Security (demo note)" },
  zh: { demoBadge: "演示 · 非真实交易", chart: "图表", orderBook: "委托簿（示例）", price: "价格", qty: "数量", total: "合计", admin: "管理面板（示例）", members: "注册会员", todayTrades: "今日成交笔数", todayVolume: "今日交易额", pending: "待处理充提", suspicious: "可疑交易监控", adminNote: "会员管理、交易管理、结算与客服管理界面的示例，非真实数据。", security: "安全（演示说明）" },
  ja: { demoBadge: "デモ · 実際の取引ではありません", chart: "チャート", orderBook: "板情報（サンプル）", price: "価格", qty: "数量", total: "合計", admin: "管理パネル（サンプル）", members: "登録会員", todayTrades: "本日の約定件数", todayVolume: "本日の取引金額", pending: "入出金待ち", suspicious: "不審取引モニタリング", adminNote: "会員管理・取引管理・精算・CS管理画面のサンプルです。実際のデータではありません。", security: "セキュリティ（デモ案内）" },
};

function setLang(l) {
  lang = l;
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    if (I18N[l][key]) el.textContent = I18N[l][key];
  });
}

function selectMarket(m) {
  market = m;
  document.querySelectorAll("#marketTabs button").forEach(b => b.classList.toggle("active", b.textContent.startsWith(m)));
  renderTicker();
  renderOrderBook();
  updatePriceLine();
  const sel = document.getElementById("tradeCoin");
  document.getElementById("tradePrice").value = Math.round(quotePrice(COINS[sel.value].price));
}

// 마켓 기준 통화로 환산한 표시 가격 (샘플 환산)
function quotePrice(krwPrice) {
  if (market === "BTC") return krwPrice / COINS.BTC.price;
  if (market === "ETH") return krwPrice / COINS.ETH.price;
  return krwPrice;
}
function quoteFmt(krwPrice) {
  if (market === "KRW") return fmt(Math.round(krwPrice)) + " KRW";
  return quotePrice(krwPrice).toFixed(market === "BTC" ? 6 : 4) + " " + market;
}
let balance = 10000000; // 데모 잔고 (가상 KRW)
let holdings = { BTC: 0, ETH: 0, SOL: 0, XRP: 0 };
const history = [];
const priceHistory = {};
for (const k in COINS) {
  priceHistory[k] = Array.from({ length: 60 }, (_, i) =>
    COINS[k].price * (1 + (Math.sin(i / 6) * 0.01) + (Math.random() - 0.5) * 0.004));
}
const fmt = n => n.toLocaleString("ko-KR");

function renderTicker() {
  document.getElementById("ticker").innerHTML = Object.entries(COINS).map(([sym, c]) => {
    const cls = c.change >= 0 ? "up" : "down";
    const sign = c.change >= 0 ? "+" : "";
    return `<span>${sym} <b>${quoteFmt(c.price)}</b> <span class="${cls}">${sign}${c.change.toFixed(2)}%</span></span>`;
  }).join("");
}

function renderCoinButtons() {
  const wrap = document.getElementById("coinButtons");
  wrap.innerHTML = Object.keys(COINS).map(sym =>
    `<button class="${sym === selected ? "active" : ""}" onclick="selectCoin('${sym}')">${sym} · ${COINS[sym].name}</button>`).join("");
  const sel = document.getElementById("tradeCoin");
  sel.innerHTML = Object.keys(COINS).map(sym => `<option value="${sym}" ${sym === selected ? "selected" : ""}>${sym} · ${COINS[sym].name}</option>`).join("");
}

function selectCoin(sym) {
  selected = sym;
  document.getElementById("tradePrice").value = Math.round(quotePrice(COINS[sym].price));
  renderCoinButtons();
  drawChart();
  renderOrderBook();
  updatePriceLine();
}

function updatePriceLine() {
  const c = COINS[selected];
  const cls = c.change >= 0 ? "up" : "down";
  document.getElementById("priceLine").innerHTML =
    `${selected} · ${c.name} 현재가 <b>${quoteFmt(c.price)}</b> <span class="${cls}">${c.change >= 0 ? "+" : ""}${c.change.toFixed(2)}%</span> (${market} 마켓 · 샘플 가격)`;
}

function drawChart() {
  const canvas = document.getElementById("chart");
  const ctx = canvas.getContext("2d");
  const data = priceHistory[selected];
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const min = Math.min(...data), max = Math.max(...data);
  const pad = (max - min) * 0.2 || 1;
  ctx.beginPath();
  data.forEach((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min + pad) / (max - min + pad * 2)) * h;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#58a6ff";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
  ctx.fillStyle = "rgba(88,166,255,0.12)";
  ctx.fill();
}

function renderOrderBook() {
  const p = COINS[selected].price;
  const rows = [];
  for (let i = 5; i >= 1; i--) {
    const price = p * (1 + i * 0.001);
    const qty = (Math.random() * 0.5 + 0.05).toFixed(4);
    rows.push(`<tr class="ask"><td>${quoteFmt(price)}</td><td>${qty}</td><td>${quoteFmt(price * qty)}</td></tr>`);
  }
  for (let i = 1; i <= 5; i++) {
    const price = p * (1 - i * 0.001);
    const qty = (Math.random() * 0.5 + 0.05).toFixed(4);
    rows.push(`<tr class="bid"><td>${quoteFmt(price)}</td><td>${qty}</td><td>${quoteFmt(price * qty)}</td></tr>`);
  }
  document.getElementById("orderBook").innerHTML = rows.join("");
}

function renderHistory() {
  const el = document.getElementById("history");
  if (!history.length) { el.innerHTML = "<li>아직 주문이 없습니다.</li>"; return; }
  el.innerHTML = history.slice().reverse().map(o =>
    `<li>${o.type === "buy" ? "매수" : "매도"} ${o.coin} ${o.amount}개 · ${fmt(o.price)} KRW · 합계 ${fmt(o.total)} KRW · ${o.time}</li>`).join("");
}

function renderBalance() {
  const parts = Object.entries(holdings).filter(([, v]) => v > 0)
    .map(([k, v]) => `${k} ${v.toFixed(4)}개`).join(", ");
  document.getElementById("balance").textContent =
    `데모 잔고: ${fmt(Math.round(balance))} KRW (가상)` + (parts ? ` · 보유: ${parts}` : "");
}

function placeOrder(type) {
  const coin = document.getElementById("tradeCoin").value;
  const amount = parseFloat(document.getElementById("tradeAmount").value);
  const price = parseFloat(document.getElementById("tradePrice").value);
  const result = document.getElementById("tradeResult");
  if (!amount || amount <= 0 || !price || price <= 0) {
    result.textContent = "수량과 가격을 올바르게 입력해주세요.";
    return;
  }
  const total = Math.round(amount * price);
  if (type === "buy" && total > balance) {
    result.textContent = "데모 잔고가 부족합니다.";
    return;
  }
  if (type === "sell" && holdings[coin] < amount) {
    result.textContent = `보유한 ${coin}이 부족합니다. (보유: ${holdings[coin].toFixed(4)}개)`;
    return;
  }
  if (type === "buy") { balance -= total; holdings[coin] += amount; }
  else { balance += total; holdings[coin] -= amount; }
  history.push({ type, coin, amount, price, total, time: new Date().toLocaleTimeString("ko-KR") });
  result.textContent = `데모 ${type === "buy" ? "매수" : "매도"} 완료: ${coin} ${amount}개, 합계 ${fmt(total)} KRW (가상)`;
  renderHistory();
  renderBalance();
}

// 5초마다 샘플 가격을 살짝 움직입니다 (실제 시세가 아닙니다).
setInterval(() => {
  for (const k in COINS) {
    const move = (Math.random() - 0.5) * 0.004;
    COINS[k].price *= (1 + move);
    COINS[k].change += move * 100;
    priceHistory[k].push(COINS[k].price);
    priceHistory[k].shift();
  }
  renderTicker();
  if (document.getElementById("tradeCoin").value === selected) {
    document.getElementById("tradePrice").value = Math.round(quotePrice(COINS[selected].price));
  }
  drawChart();
  renderOrderBook();
  updatePriceLine();
}, 5000);

selectCoin("BTC");
renderTicker();
renderHistory();
renderBalance();
