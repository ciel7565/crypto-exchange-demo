// 제국 거래소 — 실시간 시세 + 김치 프리미엄 재정거래 시뮬레이션 (가상 자금)
// 실시간 데이터 출처 (모두 키 없이 쓸 수 있는 공개 API):
// - 업비트 공개 API: wss://api.upbit.com/websocket/v1 (실시간 티커), https://api.upbit.com/v1/ticker, /v1/orderbook, /v1/candles/minutes/60
// - 코인게코 공개 API: https://api.coingecko.com/api/v3/simple/price (해외 USD 시세)
// - exchangerate-api: https://api.exchangerate-api.com/v4/latest/USD (달러 환율)
// 김치 프리미엄 = 업비트 원화가 ÷ (해외 USD가 × 달러 환율) − 1
// 재정거래 시뮬레이션: 해외에서 싸게 사서 국내에서 비싸게 파는 왕복 거래를 가상 자금으로 시뮬레이션합니다.
// 실제 재정거래는 거래소 계정, 입출금, 송금 시간, 출금 한도 등이 필요해 이 페이지에서는 할 수 없습니다.
// 참고: 드라이브의 bitpider 소개서·거래소플랫폼 견적서(2019-01-11)의 마켓·어드민·언어·보안 구조를 화면에 반영했습니다.

const COINS = {
  BTC: { name: "비트코인", upbit: "KRW-BTC", gecko: "bitcoin", price: 65398000, change: -3.93, vol24h: 0 },
  ETH: { name: "이더리움", upbit: "KRW-ETH", gecko: "ethereum", price: 4850000, change: -1.12, vol24h: 0 },
  SOL: { name: "솔라나", upbit: "KRW-SOL", gecko: "solana", price: 312000, change: 4.05, vol24h: 0 },
  XRP: { name: "리플", upbit: "KRW-XRP", gecko: "ripple", price: 3250, change: 0.84, vol24h: 0 },
};
const USD_PRICE = { BTC: 0, ETH: 0, SOL: 0, XRP: 0 };
let usdKrw = 0;
let live = false;
let wsLive = false;
let selected = "BTC";
let market = "KRW";
let lang = "ko";
let book = { asks: [], bids: [] };
let candles = [];
// 수수료 가정 (시뮬레이션용, 실제 거래소마다 다릅니다)
const FEE_UPBIT = 0.0005;   // 업비트 0.05%
const FEE_GLOBAL = 0.001;   // 해외 거래소 0.1%
const FEE_FX = 0.001;       // 환전 스프레드 0.1% 가정
const ARB_THRESHOLD = 0.01; // 김프 1% 이상이면 기회로 표시

// ---- 가상 계좌 (localStorage에 저장) ----
const STORE_KEY = "jeoguk-exchange-v1";
const KIMP_KEY = "jeoguk-kimp-history-v1";
let state = loadState();
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && typeof s.balance === "number") {
      s.arbPnl = s.arbPnl || 0; s.arbTrades = s.arbTrades || 0;
      return s;
    }
  } catch (e) {}
  return { balance: 10000000, holdings: { BTC: 0, ETH: 0, SOL: 0, XRP: 0 }, openOrders: [], trades: [], arbPnl: 0, arbTrades: 0 };
}
function saveState() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
function loadKimpHistory() {
  try { return JSON.parse(localStorage.getItem(KIMP_KEY)) || []; } catch (e) { return []; }
}
function saveKimpHistory(h) { localStorage.setItem(KIMP_KEY, JSON.stringify(h.slice(-180))); }

// ---- i18n ----
const I18N = {
  ko: { kimp: "김치 프리미엄", coin: "코인", global: "해외 (USD)", fx: "달러 환율", kimpCol: "김프", kimpNote: "김프가 +면 국내가 해외보다 비싸고, −면 쌉니다. 해외가는 코인게코 USD 시세, 환율은 exchangerate-api 기준입니다. 투자 권유가 아닙니다.", chart: "차트", orderBook: "호가창", admin: "관리자 패널", adminNote: "회원 관리 · 거래 관리 · 정산 · CS 관리 화면의 샘플입니다. 거래대금은 업비트 실시간 데이터입니다.", security: "보안 (데모 안내)", order: "주문하기", coinSel: "코인", orderKind: "주문 방식", limit: "지정가", market: "시장가", orderType: "매수 / 매도", buy: "매수", sell: "매도", amount: "수량", priceLabel: "가격 (KRW)", buyBtn: "매수", sellBtn: "매도", orderNote: "체결 엔진이 실제로 동작합니다. 지정가는 호가와 맞으면 체결되고, 안 맞으면 주문장에 올라갑니다. 시장가는 최우선 호가로 즉시 체결됩니다. 가상 자금으로만 거래되며, 주문 내역은 이 브라우저에 저장됩니다.", myOrders: "내 주문 (미체결)", myTrades: "체결 내역", assets: "내 자산 (실시간 평가)", arb: "재정거래 (김프 차익)", arbNote: "해외에서 사서 국내에서 파는 왕복 거래를 가상 자금으로 시뮬레이션합니다. 수수료는 업비트 0.05%, 해외 0.1%, 환전 0.1%로 가정했습니다. 실제 재정거래는 송금 시간과 출금 한도 때문에 김프가 그대로 수익이 되지 않습니다.", arbAmount: "투자 금액 (KRW)", arbRun: "재정거래 실행 (시뮬레이션)", arbProfit: "예상 수익", arbSignal: "신호", arbOpp: "기회", arbNone: "없음", arbHistory: "김프 추이" },
  en: { kimp: "Kimchi Premium", coin: "Coin", global: "Global (USD)", fx: "USD/KRW", kimpCol: "Premium", kimpNote: "Positive means Korea is more expensive than overseas. Global prices from CoinGecko (USD), FX from exchangerate-api. Not investment advice.", chart: "Chart", orderBook: "Order Book", admin: "Admin Panel", adminNote: "Sample of member, trade, settlement and CS management screens. Volume is live Upbit data.", security: "Security (demo note)", order: "Place Order", coinSel: "Coin", orderKind: "Order type", limit: "Limit", market: "Market", orderType: "Buy / Sell", buy: "Buy", sell: "Sell", amount: "Amount", priceLabel: "Price (KRW)", buyBtn: "Buy", sellBtn: "Sell", orderNote: "The matching engine really runs. Limit orders fill when they cross the book, otherwise they rest on it. Market orders fill at the best price. Virtual funds only; orders are stored in this browser.", myOrders: "My Open Orders", myTrades: "Trade History", assets: "My Assets (live valuation)", arb: "Arbitrage (Kimchi Premium)", arbNote: "Simulates a round trip: buy overseas, sell in Korea, with virtual funds. Assumed fees: Upbit 0.05%, overseas 0.1%, FX 0.1%. Real arbitrage rarely keeps the full premium because of transfer time and withdrawal limits.", arbAmount: "Amount (KRW)", arbRun: "Run Arbitrage (simulation)", arbProfit: "Expected profit", arbSignal: "Signal", arbOpp: "Opportunity", arbNone: "None", arbHistory: "Premium history" },
  zh: { kimp: "泡菜溢价", coin: "币种", global: "海外（USD）", fx: "美元汇率", kimpCol: "溢价", kimpNote: "正值表示韩国价格高于海外。海外价来自 CoinGecko（USD），汇率来自 exchangerate-api。非投资建议。", chart: "图表", orderBook: "委托簿", admin: "管理面板", adminNote: "会员管理、交易管理、结算与客服管理界面的示例，交易额为 Upbit 实时数据。", security: "安全（演示说明）", order: "下单", coinSel: "币种", orderKind: "订单方式", limit: "限价", market: "市价", orderType: "买入 / 卖出", buy: "买入", sell: "卖出", amount: "数量", priceLabel: "价格 (KRW)", buyBtn: "买入", sellBtn: "卖出", orderNote: "撮合引擎真实运行。限价单与盘口交叉时成交，否则挂在盘口上；市价单按最优价立即成交。仅使用虚拟资金，订单保存在本浏览器中。", myOrders: "我的未成交订单", myTrades: "成交记录", assets: "我的资产（实时估值）", arb: "套利（泡菜溢价）", arbNote: "模拟一笔往返套利：海外买入、韩国卖出，使用虚拟资金。假设手续费：Upbit 0.05%、海外 0.1%、换汇 0.1%。实际套利因转账时间和提现额度，很难拿到全部溢价。", arbAmount: "投资金额 (KRW)", arbRun: "执行套利（模拟）", arbProfit: "预期收益", arbSignal: "信号", arbOpp: "机会", arbNone: "无", arbHistory: "溢价走势" },
  ja: { kimp: "キムチプレミアム", coin: "コイン", global: "海外（USD）", fx: "ドル円換算", kimpCol: "プレミアム", kimpNote: "プラスは韓国価格が海外より高く、マイナスは安いことを示します。海外価格は CoinGecko（USD）、為替は exchangerate-api 基準です。投資助言ではありません。", chart: "チャート", orderBook: "板情報", admin: "管理パネル", adminNote: "会員管理・取引管理・精算・CS管理画面のサンプルです。取引金額は Upbit のリアルタイムデータです。", security: "セキュリティ（デモ案内）", order: "注文", coinSel: "コイン", orderKind: "注文方法", limit: "指値", market: "成行", orderType: "買い / 売り", buy: "買い", sell: "売り", amount: "数量", priceLabel: "価格 (KRW)", buyBtn: "買い", sellBtn: "売り", orderNote: "マッチングエンジンが実際に動作します。指値は板と交差すれば約定し、交差しなければ板に残ります。成行は最良価格で即時約定します。仮想資金のみで、注文はこのブラウザに保存されます。", myOrders: "未約定の注文", myTrades: "約定履歴", assets: "資産（リアルタイム評価）", arb: "アービトラージ（キムチプレミアム）", arbNote: "海外で買って韓国で売る往復取引を仮想資金でシミュレーションします。手数料は Upbit 0.05%、海外 0.1%、為替 0.1%と仮定しています。実際の裁定取引は送金時間や出金限度のため、プレミアム全額が利益にはなりません。", arbAmount: "投資金額 (KRW)", arbRun: "裁定取引を実行（シミュレーション）", arbProfit: "予想利益", arbSignal: "シグナル", arbOpp: "機会あり", arbNone: "なし", arbHistory: "プレミアム推移" },
};
function setLang(l) {
  lang = l;
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.getAttribute("data-i18n");
    if (I18N[l][key]) el.firstChild.textContent = I18N[l][key];
  });
  renderAll();
}

// ---- 표시 도우미 ----
const fmt = n => Math.round(n).toLocaleString("ko-KR");
function quotePrice(krwPrice) {
  if (market === "BTC") return krwPrice / COINS.BTC.price;
  if (market === "ETH") return krwPrice / COINS.ETH.price;
  return krwPrice;
}
function quoteFmt(krwPrice) {
  if (market === "KRW") return fmt(krwPrice) + " KRW";
  return quotePrice(krwPrice).toFixed(market === "BTC" ? 6 : 4) + " " + market;
}
function kimp(sym) {
  if (!USD_PRICE[sym] || !usdKrw) return null;
  return COINS[sym].price / (USD_PRICE[sym] * usdKrw) - 1;
}
// 김프에서 수수료를 뺀 순수익률 (재정거래 기대 수익)
function arbNetRate(sym) {
  const p = kimp(sym);
  if (p === null) return null;
  return p - FEE_UPBIT - FEE_GLOBAL - FEE_FX;
}

// ---- 실시간 데이터: 업비트 웹소켓 (실시간 푸시) + REST 폴링 (보조) ----
let ws = null;
function connectWS() {
  try {
    ws = new WebSocket("wss://api.upbit.com/websocket/v1");
    ws.onopen = () => {
      ws.send(JSON.stringify([
        { ticket: "jeoguk-exchange" },
        { type: "ticker", codes: Object.values(COINS).map(c => c.upbit), isOnlyRealtime: true },
      ]));
    };
    ws.onmessage = async (ev) => {
      try {
        const text = ev.data instanceof Blob ? await ev.data.text() : ev.data;
        const t = JSON.parse(text);
        const sym = (t.code || "").replace("KRW-", "");
        if (!COINS[sym]) return;
        COINS[sym].price = t.trade_price;
        COINS[sym].change = t.signed_change_rate * 100;
        if (t.acc_trade_price_24h) COINS[sym].vol24h = t.acc_trade_price_24h;
        wsLive = true; live = true; setBadge(true);
        renderTicker(); renderKimp(); renderArb(); updatePriceLine(); renderAdmin(); renderBalance();
      } catch (e) {}
    };
    ws.onclose = () => { wsLive = false; setBadge(live); setTimeout(connectWS, 5000); };
    ws.onerror = () => { try { ws.close(); } catch (e) {} };
  } catch (e) { /* REST 폴링으로 동작 */ }
}
let globalSource = "";
let fxSource = "";
async function fetchTickers() {
  try {
    const markets = Object.values(COINS).map(c => c.upbit).join(",");
    const res = await fetch(`https://api.upbit.com/v1/ticker?markets=${markets}`);
    const ticks = await res.json();
    ticks.forEach(t => {
      const sym = t.market.replace("KRW-", "");
      if (!COINS[sym]) return;
      COINS[sym].price = t.trade_price;
      COINS[sym].change = t.signed_change_rate * 100;
      COINS[sym].vol24h = t.acc_trade_price_24h;
    });
    live = true;
    setBadge(true);
    renderAll();
    fetchBook();
    fetchCandles();
  } catch (e) {
    if (!wsLive) { live = false; setBadge(false); renderAll(); }
  }
}
// 해외 USD 시세: 코인게코가 안 되면 바이낸스(한국에서는 접속 가능)로 대체
async function fetchGlobal() {
  try {
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,ripple&vs_currencies=usd");
    if (!res.ok) throw new Error("gecko " + res.status);
    const gecko = await res.json();
    Object.values(COINS).forEach(c => { if (gecko[c.gecko] && gecko[c.gecko].usd) USD_PRICE[c.upbit.replace("KRW-", "")] = gecko[c.gecko].usd; });
    globalSource = "코인게코";
  } catch (e) {
    try {
      const res = await fetch('https://api.binance.com/api/v3/ticker/price?symbols=["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT"]');
      if (!res.ok) throw new Error("binance " + res.status);
      const data = await res.json();
      data.forEach(d => {
        const sym = d.symbol.replace("USDT", "");
        if (USD_PRICE[sym] !== undefined) USD_PRICE[sym] = parseFloat(d.price);
      });
      globalSource = "바이낸스";
    } catch (e2) {
      globalSource = "해외가 불러오기 실패 · 다시 시도 중";
    }
  }
  updateGlobalStatus();
  recordKimp();
  renderKimp(); renderArb(); updatePriceLine();
}
// 달러 환율: exchangerate-api → er-api → 업비트 KRW-USDT 시세 순으로 대체
async function fetchFx() {
  try {
    const res = await fetch("https://api.exchangerate-api.com/v4/latest/USD");
    if (!res.ok) throw new Error("fx " + res.status);
    const fx = await res.json();
    usdKrw = fx.rates.KRW;
    fxSource = "exchangerate-api";
  } catch (e) {
    try {
      const res = await fetch("https://open.er-api.com/v6/latest/USD");
      if (!res.ok) throw new Error("er-api " + res.status);
      const fx = await res.json();
      usdKrw = fx.rates.KRW;
      fxSource = "er-api";
    } catch (e2) {
      try {
        const res = await fetch("https://api.upbit.com/v1/ticker?markets=KRW-USDT");
        const data = await res.json();
        usdKrw = data[0].trade_price; // 1 USDT ≈ 1 USD
        fxSource = "업비트 KRW-USDT";
      } catch (e3) {
        fxSource = "환율 불러오기 실패 · 다시 시도 중";
      }
    }
  }
  updateGlobalStatus();
  recordKimp();
  renderKimp(); renderArb(); updatePriceLine();
}
function updateGlobalStatus() {
  const el = document.getElementById("globalStatus");
  if (el) el.textContent = `해외가 출처: ${globalSource || "불러오는 중…"} · 환율 출처: ${fxSource || "불러오는 중…"} · 업데이트: ${new Date().toLocaleTimeString("ko-KR")}`;
}
async function fetchLive() {
  await fetchTickers();
  await fetchGlobal();
  await fetchFx();
}
async function fetchBook() {
  try {
    const res = await fetch(`https://api.upbit.com/v1/orderbook?markets=KRW-${selected}`);
    const data = await res.json();
    const units = data[0].orderbook_units.slice(0, 10);
    book.asks = units.map(u => ({ price: u.ask_price, qty: u.ask_size, mine: false })).sort((a, b) => a.price - b.price);
    book.bids = units.map(u => ({ price: u.bid_price, qty: u.bid_size, mine: false })).sort((a, b) => b.price - a.price);
    state.openOrders.filter(o => o.coin === selected).forEach(o => {
      const side = o.type === "buy" ? book.bids : book.asks;
      side.push({ price: o.price, qty: o.remaining, mine: true });
      side.sort((a, b) => o.type === "buy" ? b.price - a.price : a.price - b.price);
    });
    renderOrderBook();
  } catch (e) {}
}
async function fetchCandles() {
  try {
    const res = await fetch(`https://api.upbit.com/v1/candles/minutes/60?market=KRW-${selected}&count=60`);
    const data = await res.json();
    candles = data.reverse().map(c => c.trade_price);
    drawChart();
  } catch (e) {}
}
function setBadge(ok) {
  const b = document.getElementById("liveBadge");
  b.textContent = wsLive ? "● 실시간 (웹소켓)" : ok ? "● 실시간 연결됨" : "○ 연결 실패 · 샘플 표시 중";
  b.classList.toggle("off", !ok && !wsLive);
}

// ---- 김프 추이 기록 ----
let lastKimpRecord = 0;
function recordKimp() {
  const now = Date.now();
  if (now - lastKimpRecord < 30000) return; // 30초마다 기록
  lastKimpRecord = now;
  const entry = { t: now };
  Object.keys(COINS).forEach(sym => { const p = kimp(sym); if (p !== null) entry[sym] = p; });
  if (Object.keys(entry).length < 2) return;
  const h = loadKimpHistory();
  h.push(entry);
  saveKimpHistory(h);
  drawKimpChart();
}
function drawKimpChart() {
  const canvas = document.getElementById("kimpChart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const h = loadKimpHistory();
  const data = h.map(e => e[selected]).filter(v => typeof v === "number");
  const w = canvas.width, hh = canvas.height;
  ctx.clearRect(0, 0, w, hh);
  if (data.length < 2) {
    ctx.fillStyle = "#8b949e"; ctx.font = "13px sans-serif";
    ctx.fillText("김프 추이를 모으는 중입니다…", 10, hh / 2);
    return;
  }
  const min = Math.min(...data, 0), max = Math.max(...data, 0);
  const pad = (max - min) * 0.2 || 0.001;
  // 0% 기준선
  const y0 = hh - ((0 - min + pad) / (max - min + pad * 2)) * hh;
  ctx.strokeStyle = "#30363d"; ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(w, y0); ctx.stroke();
  ctx.beginPath();
  data.forEach((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = hh - ((v - min + pad) / (max - min + pad * 2)) * hh;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = "#f85149"; ctx.lineWidth = 2; ctx.stroke();
}

// ---- 렌더링 ----
function renderTicker() {
  document.getElementById("ticker").innerHTML = Object.entries(COINS).map(([sym, c]) => {
    const cls = c.change >= 0 ? "up" : "down";
    const sign = c.change >= 0 ? "+" : "";
    return `<span>${sym} <b>${fmt(c.price)}</b> <span class="${cls}">${sign}${c.change.toFixed(2)}%</span></span>`;
  }).join("");
}
function renderKimp() {
  document.getElementById("kimpTable").innerHTML = Object.keys(COINS).map(sym => {
    const p = kimp(sym);
    const cell = p === null ? "—" : `<span class="${p >= 0 ? "kimp-pos" : "kimp-neg"}">${p >= 0 ? "+" : ""}${(p * 100).toFixed(2)}%</span>`;
    return `<tr><td>${sym} · ${COINS[sym].name}</td><td>${fmt(COINS[sym].price)}</td><td>${USD_PRICE[sym] ? "$" + USD_PRICE[sym].toLocaleString("en-US") : "—"}</td><td>${usdKrw ? fmt(usdKrw) + "원" : "—"}</td><td>${cell}</td></tr>`;
  }).join("");
}
function renderArb() {
  const el = document.getElementById("arbTable");
  if (!el) return;
  el.innerHTML = Object.keys(COINS).map(sym => {
    const p = kimp(sym);
    const net = arbNetRate(sym);
    const isOpp = net !== null && p !== null && p > 0.01;
    const profit = net === null ? "—" : `${net >= 0 ? "+" : ""}${fmt(1000000 * net)} KRW`;
    const sig = p === null ? "—" : isOpp
      ? `<span class="kimp-pos">${I18N[lang].arbOpp}</span>`
      : `<span style="color:#8b949e">${I18N[lang].arbNone}</span>`;
    const pCell = p === null ? "—" : `<span class="${p >= 0 ? "kimp-pos" : "kimp-neg"}">${p >= 0 ? "+" : ""}${(p * 100).toFixed(2)}%</span>`;
    return `<tr><td>${sym}</td><td>${pCell}</td><td>${profit}</td><td>${sig}</td></tr>`;
  }).join("");
  const pnl = document.getElementById("arbPnl");
  if (pnl) pnl.textContent = `누적 재정거래 손익: ${state.arbPnl >= 0 ? "+" : ""}${fmt(state.arbPnl)} KRW · 실행 ${state.arbTrades}회 (가상)`;
}
function renderCoinButtons() {
  document.getElementById("coinButtons").innerHTML = Object.keys(COINS).map(sym =>
    `<button class="${sym === selected ? "active" : ""}" onclick="selectCoin('${sym}')">${sym} · ${COINS[sym].name}</button>`).join("");
  const sel = document.getElementById("tradeCoin");
  sel.innerHTML = Object.keys(COINS).map(sym => `<option value="${sym}" ${sym === selected ? "selected" : ""}>${sym} · ${COINS[sym].name}</option>`).join("");
  const arbSel = document.getElementById("arbCoin");
  if (arbSel) arbSel.innerHTML = Object.keys(COINS).map(sym => `<option value="${sym}" ${sym === selected ? "selected" : ""}>${sym} · ${COINS[sym].name}</option>`).join("");
}
function renderOrderBook() {
  const rows = [];
  book.asks.slice().reverse().forEach(a =>
    rows.push(`<tr class="ask"><td>${quoteFmt(a.price)}${a.mine ? " ★" : ""}</td><td>${a.qty.toFixed(4)}</td><td>${quoteFmt(a.price * a.qty)}</td></tr>`));
  book.bids.forEach(b =>
    rows.push(`<tr class="bid"><td>${quoteFmt(b.price)}${b.mine ? " ★" : ""}</td><td>${b.qty.toFixed(4)}</td><td>${quoteFmt(b.price * b.qty)}</td></tr>`));
  document.getElementById("orderBook").innerHTML = rows.join("") || `<tr><td colspan="3">호가를 불러오는 중…</td></tr>`;
}
function renderAdmin() {
  document.getElementById("adminTable").innerHTML = Object.keys(COINS).map(sym =>
    `<tr><td>${sym} 24시간 거래대금</td><td>${COINS[sym].vol24h ? fmt(COINS[sym].vol24h) + " KRW" : "—"}</td></tr>`).join("") +
    `<tr><td>가입 회원 (샘플)</td><td>1,284명</td></tr><tr><td>입출금 대기 (샘플)</td><td>3건</td></tr><tr><td>의심 거래 모니터링 (샘플)</td><td>0건</td></tr>`;
}
function drawChart() {
  const canvas = document.getElementById("chart");
  const ctx = canvas.getContext("2d");
  const data = candles.length > 1 ? candles : Array.from({ length: 60 }, (_, i) => COINS[selected].price * (1 + Math.sin(i / 6) * 0.01));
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
  ctx.strokeStyle = "#58a6ff"; ctx.lineWidth = 2; ctx.stroke();
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
  ctx.fillStyle = "rgba(88,166,255,0.12)"; ctx.fill();
}
function updatePriceLine() {
  const c = COINS[selected];
  const cls = c.change >= 0 ? "up" : "down";
  const kp = kimp(selected);
  document.getElementById("priceLine").innerHTML =
    `${selected} · ${c.name} 현재가 <b>${fmt(c.price)} KRW</b> <span class="${cls}">${c.change >= 0 ? "+" : ""}${c.change.toFixed(2)}%</span>` +
    (kp !== null ? ` · 김프 <b class="${kp >= 0 ? "kimp-pos" : "kimp-neg"}">${kp >= 0 ? "+" : ""}${(kp * 100).toFixed(2)}%</b>` : "") +
    ` (${market} 마켓 · ${wsLive ? "웹소켓 실시간" : live ? "실시간" : "샘플"})`;
  document.getElementById("dataStatus").textContent = live
    ? `업데이트: ${new Date().toLocaleTimeString("ko-KR")} · 출처: 업비트${wsLive ? " 웹소켓" : ""}, 코인게코, exchangerate-api`
    : "실시간 연결에 실패해 샘플 가격을 표시 중입니다. 새로고침하면 다시 연결합니다.";
}
function renderOrders() {
  const el = document.getElementById("openOrders");
  el.innerHTML = state.openOrders.length ? state.openOrders.map((o, i) =>
    `<li>${o.type === "buy" ? "매수" : "매도"} ${o.coin} ${o.remaining.toFixed(4)}/${o.amount.toFixed(4)}개 · ${fmt(o.price)} KRW <button onclick="cancelOrder(${i})" style="background:#21262d;color:#e6edf3;border:1px solid #30363d;border-radius:4px;padding:2px 8px;cursor:pointer">취소</button></li>`).join("")
    : "<li>미체결 주문이 없습니다.</li>";
  const h = document.getElementById("history");
  h.innerHTML = state.trades.length ? state.trades.slice().reverse().slice(0, 20).map(t =>
    `<li>${t.type === "buy" ? "매수" : "매도"} ${t.coin} ${t.amount.toFixed(4)}개 · ${fmt(t.price)} KRW · 합계 ${fmt(t.total)} KRW · ${t.time}</li>`).join("")
    : "<li>아직 체결이 없습니다.</li>";
}
function renderBalance() {
  let total = state.balance;
  const parts = Object.entries(state.holdings).filter(([, v]) => v > 0).map(([k, v]) => {
    const val = v * COINS[k].price;
    total += val;
    return `${k} ${v.toFixed(4)}개 (${fmt(val)} KRW)`;
  });
  document.getElementById("balance").textContent = `보유 현금: ${fmt(state.balance)} KRW (가상)`;
  document.getElementById("portfolio").textContent = parts.length
    ? `보유 코인: ${parts.join(", ")} · 총 평가: ${fmt(total)} KRW`
    : `보유 코인 없음 · 총 평가: ${fmt(total)} KRW`;
}
function renderAll() {
  renderTicker(); renderKimp(); renderArb(); renderCoinButtons(); renderOrderBook();
  renderAdmin(); drawChart(); drawKimpChart(); updatePriceLine(); renderOrders(); renderBalance();
}
function selectCoin(sym) {
  selected = sym;
  document.getElementById("tradePrice").value = Math.round(quotePrice(COINS[sym].price));
  renderCoinButtons(); drawChart(); drawKimpChart(); renderOrderBook(); updatePriceLine();
  fetchBook(); fetchCandles();
}
function selectMarket(m) {
  market = m;
  document.querySelectorAll("#marketTabs button").forEach(b => b.classList.toggle("active", b.textContent.startsWith(m)));
  renderTicker(); renderOrderBook(); updatePriceLine();
  document.getElementById("tradePrice").value = Math.round(quotePrice(COINS[selected].price));
}
function togglePriceInput() {
  document.getElementById("tradePrice").disabled = document.getElementById("tradeKind").value === "market";
}

// ---- 재정거래 시뮬레이션 ----
function executeArb() {
  const coin = document.getElementById("arbCoin").value;
  const amount = parseFloat(document.getElementById("arbAmount").value);
  const result = document.getElementById("arbResult");
  const p = kimp(coin);
  if (p === null) { result.textContent = "실시간 김프를 불러오는 중입니다. 잠시 후 다시 시도해주세요."; return; }
  if (!amount || amount <= 0) { result.textContent = "투자 금액을 올바르게 입력해주세요."; return; }
  if (amount > state.balance) { result.textContent = "가상 잔고가 부족합니다."; return; }
  const overseasKrw = USD_PRICE[coin] * usdKrw; // 해외가 원화 환산
  const buyQty = (amount * (1 - FEE_FX)) / overseasKrw; // 환전 수수료 후 해외 매수 수량
  const sellProceeds = buyQty * COINS[coin].price * (1 - FEE_UPBIT) * (1 - FEE_GLOBAL);
  const profit = Math.round(sellProceeds - amount);
  state.balance += profit;
  state.arbPnl += profit;
  state.arbTrades += 1;
  state.trades.push({ type: "buy", coin, amount: buyQty, price: Math.round(overseasKrw), total: Math.round(amount), time: new Date().toLocaleTimeString("ko-KR") + " · 재정거래" });
  saveState();
  result.innerHTML = `재정거래 시뮬레이션 완료: ${coin} ${buyQty.toFixed(6)}개 · 해외 매수가 ${fmt(overseasKrw)} KRW → 업비트 매도가 ${fmt(COINS[coin].price)} KRW · 김프 ${(p * 100).toFixed(2)}% · 손익 <b class="${profit >= 0 ? "kimp-pos" : "kimp-neg"}">${profit >= 0 ? "+" : ""}${fmt(profit)} KRW</b> (수수료 반영 후, 가상)`;
  renderAll();
}

// ---- 체결 엔진 ----
function cancelOrder(i) {
  state.openOrders.splice(i, 1);
  saveState(); renderOrders(); fetchBook();
}
function recordTrade(type, coin, amount, price) {
  const total = Math.round(amount * price);
  state.trades.push({ type, coin, amount, price, total, time: new Date().toLocaleTimeString("ko-KR") });
  if (type === "buy") { state.balance -= total; state.holdings[coin] += amount; }
  else { state.balance += total; state.holdings[coin] -= amount; }
}
function placeOrder(type) {
  const coin = document.getElementById("tradeCoin").value;
  const kind = document.getElementById("tradeKind").value;
  const amount = parseFloat(document.getElementById("tradeAmount").value);
  const priceInput = parseFloat(document.getElementById("tradePrice").value);
  const result = document.getElementById("tradeResult");
  if (!amount || amount <= 0) { result.textContent = "수량을 올바르게 입력해주세요."; return; }
  let price = kind === "market"
    ? (type === "buy" ? (book.asks[0] ? book.asks[0].price : COINS[coin].price) : (book.bids[0] ? book.bids[0].price : COINS[coin].price))
    : priceInput;
  if (!price || price <= 0) { result.textContent = "가격을 올바르게 입력해주세요."; return; }
  if (kind === "market") price = Math.round(price);
  const estTotal = Math.round(amount * price);
  if (type === "buy" && estTotal > state.balance && kind === "limit") {
    result.textContent = "가상 잔고가 부족합니다."; return;
  }
  if (type === "sell" && state.holdings[coin] < amount) {
    result.textContent = `보유한 ${coin}이 부족합니다. (보유: ${state.holdings[coin].toFixed(4)}개)`; return;
  }
  let remaining = amount;
  let filled = 0;
  const opposite = type === "buy" ? book.asks : book.bids;
  while (remaining > 0 && opposite.length) {
    const best = opposite[0];
    const cross = type === "buy" ? (kind === "market" || price >= best.price) : (kind === "market" || price <= best.price);
    if (!cross) break;
    const fillQty = Math.min(remaining, best.qty);
    const fillPrice = best.price;
    if (type === "buy" && state.balance < Math.round(fillQty * fillPrice)) break;
    recordTrade(type, coin, fillQty, fillPrice);
    remaining -= fillQty; filled += fillQty;
    best.qty -= fillQty;
    if (best.qty <= 0.00000001) opposite.shift();
    if (type === "sell" && state.holdings[coin] < 0.00000001) break;
  }
  if (remaining > 0.00000001) {
    if (kind === "market") {
      const fillPrice = COINS[coin].price;
      if (type === "buy" && state.balance >= Math.round(remaining * fillPrice)) {
        recordTrade(type, coin, remaining, fillPrice); filled += remaining; remaining = 0;
      } else if (type === "sell") {
        recordTrade(type, coin, remaining, fillPrice); filled += remaining; remaining = 0;
      }
    } else {
      state.openOrders.push({ type, coin, amount, remaining, price, time: new Date().toLocaleTimeString("ko-KR") });
    }
  }
  saveState();
  const done = filled > 0.00000001;
  result.textContent = done
    ? `${type === "buy" ? "매수" : "매도"} 체결 ${filled.toFixed(4)}개` + (remaining > 0.00000001 ? ` · 나머지 ${remaining.toFixed(4)}개 지정가 주문으로 등록됨` : " · 전량 체결됨")
    : `지정가 주문 등록됨: ${coin} ${amount.toFixed(4)}개 · ${fmt(price)} KRW (호가와 맞지 않아 대기 중)`;
  renderAll(); fetchBook();
}

// ---- 시작 ----
selectCoin("BTC");
renderAll();
connectWS();       // 업비트 웹소켓 실시간 티커
fetchLive();       // 초기 데이터 (업비트 + 해외가 + 환율)
setInterval(fetchTickers, 10000); // 업비트 시세 10초마다 갱신
setInterval(fetchBook, 10000);
setInterval(() => { fetchGlobal(); fetchFx(); }, 30000); // 해외가·환율 30초마다 갱신
