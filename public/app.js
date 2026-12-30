// Traditional Chinese Global Economic & Geopolitical Dashboard
const RANGES = [
  { key: "3m", label: "3M", days: 92 },
  { key: "6m", label: "6M", days: 184 },
  { key: "1y", label: "1Y", days: 366 },
  { key: "2y", label: "2Y", days: 732 }
];

const chartInstances = new Map();

// Explanations from the user's approved indicator review
const EXPLAIN = {
  sp500: "追蹤美國約 500 家大型上市公司，是觀察美國股市整體表現最常用的指標，也反映投資人對企業獲利和經濟前景的看法。",
  qqq: "追蹤那斯達克 100 指數，科技股比重大，對利率變化特別敏感。",
  dow: "由 30 家美國大型企業組成。和 QQQ 對照，可以看出漲跌是否集中在科技股。",
  taiex: "反映台灣上市股票的整體表現，半導體股的影響很大。",
  tsmc: "全球最大的晶圓代工廠，是觀察 AI 和半導體需求的重要參考。",
  csi300: "中國上海和深圳 300 家具代表性的大型股票，反映中國 A 股整體走勢。",
  hsi: "香港股市的主要指數，包含許多中國企業，較容易受國際資金影響。",
  stoxx600: "涵蓋歐洲 600 家不同規模的公司，代表歐洲股市整體表現。",
  fed_funds: "聯準會設定的政策利率。升息通常用來抑制通膨，會增加借貸成本；降息則降低借貸成本，支持消費和投資。",
  taiwan_cbc_rate: "台灣的政策利率，影響國內存款、貸款利率和資金流向。",
  ecb_dfr: "歐洲央行的主要政策利率，決定歐元區的貨幣政策鬆緊。",
  us_2y_10y: "2 年期主要反映市場預期聯準會未來兩年會怎麼調整利率；10 年期反映市場對長期經濟成長和通膨的看法，也是房貸、企業融資和股票估值的基準。",
  us_10y2y: "用 10 年期減去 2 年期殖利率。若變成負值稱為殖利率倒掛，過去經常出現在美國經濟衰退之前。",
  de_10y: "歐元區長期利率的基準，地位類似美國 10 年期公債；與美債 10 年期的利差反映美歐貨幣政策與景氣差異。",
  us_core_pce: "PCE 是聯準會衡量 2% 通膨目標的核心指標。「核心」排除波動較大的食品和能源，較能看出持續性的通膨趨勢。",
  us_cpi: "衡量美國家庭購買商品和服務的價格變化，通常比同月份的 PCE 早公布，公布時經常引起市場波動。",
  ea_hicp: "統一計算方式的歐元區消費者物價，是歐洲央行判斷通膨的主要依據。",
  taiwan_cpi: "衡量台灣家庭日常購買商品和服務的價格變化，與去年同月相比（年增率）可看出本地生活成本上升或下降的程度，也是台灣央行決定利率時的參考。",
  china_cpi: "衡量中國居民購買商品和服務的價格變化。數值偏低或轉為負數，可能表示中國內需疲弱；明顯上升則可能表示生活成本壓力增加，有助於判斷中國的貨幣政策方向。",
  us_nfp: "每月新增的非農業工作數量，反映企業是否持續招聘以及經濟動能，搭配 3 個月移動平均可濾除單月雜訊。",
  us_unemployment: "正在找工作但沒有工作的人占勞動力的比例，持續上升代表就業市場轉弱。",
  us_jobless_claims: "每週首次申請失業救濟的人數，能比每月數據更早發現裁員是否增加；搭配 4 週平均可平滑單週波動。",
  pmi_group: "採購經理人指數調查企業的訂單、生產與就業情況。高於 50 代表擴張，低於 50 代表收縮。中國官方 PMI 偏重大型企業，財新 PMI 偏重中小型企業。",
  taiwan_export_orders: "台灣廠商接獲的海外訂單，通常早於實際出口，可以預先觀察外部需求。",
  taiwan_exports: "台灣實際出口金額年增率，反映已經實現的海外需求。",
  china_tsf: "中國實體經濟從金融體系獲得的融資，反映信貸需求以及政府刺激政策是否帶動借款。",
  china_housing_prices: "房地產影響中國家庭財富、地方政府收入和營建需求，是觀察中國內需的重要線索。",
  china_new_home_sales: "中國新建商品房銷售年增率，反映房地產買氣與去化速度。",
  dxy: "衡量美元對一籃子主要貨幣的強弱，其中歐元占比最高。美元走強通常會加重其他國家償還美元債務的負擔。",
  usdtwd: "數字上升代表台幣貶值，有利於出口商把美元收入換成更多台幣，但會提高進口能源和原物料的成本。",
  usdcnh: "離岸人民幣在中國境外交易，較能反映國際市場的看法。數字上升代表人民幣貶值，有時伴隨資金外流。",
  eurusd: "數字上升代表歐元升值，主要受歐美利率差距和兩地經濟相對強弱影響。",
  brent: "國際原油的定價基準。上漲可能是需求增加或供給中斷，會推高運輸和生產成本，進而帶動通膨。",
  gold: "常見的避險資產，各國央行也會持有。地緣政治不確定性升高、美元走弱或扣除通膨後的實質利率下降時，黃金通常較受青睞。",
  wti: "美國的原油基準，和布蘭特原油一起看，可以比較美國與全球的供需差異。",
  copper: "廣泛用於建築、電力、電子產品和電動車，價格常被用來觀察全球工業需求。",
  ttf_gas: "歐洲天然氣的價格基準，直接影響歐洲家庭的能源支出和工業成本。",
  wheat: "俄羅斯和烏克蘭都是重要的小麥出口國，價格可以反映戰事對糧食供給的影響。",
  vix: "根據 S&P 500 選擇權價格計算，反映市場預期未來 30 天的波動程度。股市大跌或不確定性升高時通常會上升。",
  us_hy_spread: "信用評等較低的企業發行債券時，比美國公債多付的利息。利差擴大代表投資人更擔心企業違約，企業融資也會變難。",
  it_de_spread: "義大利 10 年公債殖利率減去德國 10 年公債殖利率。利差擴大通常代表市場更擔心義大利的財政狀況或歐元區內部穩定。"
};

function fmtNum(v, decimals = 2) {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  return Number(v).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function fmtSigned(v, suffix = "%", decimals = 2) {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  const n = Number(v);
  const sign = n > 0 ? "+" : "";
  return `${sign}${fmtNum(n, decimals)}${suffix}`;
}

function deltaClass(v) {
  if (v == null || Number(v) === 0) return "flat";
  return Number(v) > 0 ? "up" : "down";
}

function deltaBadge(label, v, suffix = "%", decimals = 2) {
  return `<span class="delta ${deltaClass(v)}">${label} ${fmtSigned(v, suffix, decimals)}</span>`;
}

function statusTags(ind) {
  let html = "";
  if (!ind || ind.status === "unavailable") {
    html += `<span class="tag unavailable">暫無免費來源</span>`;
  } else {
    if (ind.isProxy) html += `<span class="tag proxy" title="${escapeHtml(ind.proxyNote || "")}">替代指標</span>`;
    if (ind.stale) html += `<span class="tag stale" title="${escapeHtml(ind.staleReason || "")}">資料待更新</span>`;
  }
  return html;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

function sliceByRange(series, rangeKey) {
  if (!Array.isArray(series) || !series.length) return [];
  const cfg = RANGES.find(r => r.key === rangeKey) || RANGES[2];
  const lastDate = new Date(series[series.length - 1].date + "T00:00:00Z");
  const cutoff = new Date(lastDate.getTime() - cfg.days * 86400000).toISOString().slice(0, 10);
  const out = series.filter(p => p.date >= cutoff);
  return out.length >= 2 ? out : series.slice(-Math.min(series.length, 6));
}

function rangeButtonsHtml(chartId, defaultRange) {
  return `<div class="range-controls" data-chart-id="${chartId}">
    ${RANGES.map(r => `<button type="button" class="range-btn ${r.key === defaultRange ? "active" : ""}" data-range="${r.key}">${r.label}</button>`).join("")}
  </div>`;
}

function destroyChart(id) {
  const existing = chartInstances.get(id);
  if (existing) {
    existing.destroy();
    chartInstances.delete(id);
  }
}

// Custom horizontal reference line plugin (for 0%, 2%, 50, etc.)
const refLinePlugin = {
  id: "refLine",
  afterDatasetsDraw(chart, _args, opts) {
    if (!opts || opts.value == null) return;
    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
    if (!y) return;
    const yPos = y.getPixelForValue(opts.value);
    if (yPos < chart.chartArea.top || yPos > chart.chartArea.bottom) return;
    ctx.save();
    ctx.strokeStyle = opts.color || "rgba(251, 191, 36, 0.7)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(left, yPos);
    ctx.lineTo(right, yPos);
    ctx.stroke();
    if (opts.label) {
      ctx.fillStyle = opts.color || "#fbbf24";
      ctx.font = "600 11px Inter, Noto Sans TC, sans-serif";
      ctx.fillText(opts.label, left + 6, yPos - 5);
    }
    ctx.restore();
  }
};

if (window.Chart) {
  window.Chart.register(refLinePlugin);
}

function renderLineChart(canvasId, datasets, options = {}) {
  const el = document.getElementById(canvasId);
  if (!el || !window.Chart) return;
  destroyChart(canvasId);

  // Align labels from union of dates
  const dateSet = new Set();
  for (const ds of datasets) {
    for (const p of ds.data) dateSet.add(p.date);
  }
  const labels = [...dateSet].sort();

  const chartDatasets = datasets.map(ds => {
    const map = new Map(ds.data.map(p => [p.date, p.value]));
    return {
      type: ds.type || "line",
      label: ds.label,
      data: labels.map(d => map.has(d) ? map.get(d) : null),
      borderColor: ds.color || "#38bdf8",
      backgroundColor: ds.bg || (ds.type === "bar" ? "rgba(56, 189, 248, 0.45)" : "rgba(56, 189, 248, 0.10)"),
      borderWidth: ds.type === "bar" ? 0 : (ds.width || 2),
      pointRadius: labels.length <= 28 ? 2.5 : 0,
      pointHoverRadius: 4,
      fill: ds.fill ?? (datasets.length === 1 && ds.type !== "bar"),
      tension: 0.18,
      spanGaps: true,
      borderRadius: ds.type === "bar" ? 3 : 0
    };
  });

  const chart = new Chart(el, {
    type: "line",
    data: { labels, datasets: chartDatasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          display: datasets.length > 1,
          labels: { color: "#cbd5e1", boxWidth: 12, font: { size: 11 } }
        },
        tooltip: {
          backgroundColor: "#0f172a",
          borderColor: "#334155",
          borderWidth: 1,
          titleColor: "#e2e8f0",
          bodyColor: "#f8fafc",
          callbacks: {
            label(ctx) {
              const v = ctx.parsed.y;
              if (v == null) return "";
              return `${ctx.dataset.label}: ${fmtNum(v, options.decimals ?? 2)}${options.unit || ""}`;
            }
          }
        },
        refLine: options.refLine || {}
      },
      scales: {
        x: {
          grid: { color: "rgba(51, 65, 85, 0.25)" },
          ticks: { color: "#94a3b8", maxTicksLimit: 7, font: { size: 10 } }
        },
        y: {
          grid: { color: "rgba(51, 65, 85, 0.35)" },
          ticks: {
            color: "#94a3b8",
            font: { size: 10 },
            callback: v => `${fmtNum(v, options.yDecimals ?? 1)}${options.unit || ""}`
          }
        }
      }
    }
  });
  chartInstances.set(canvasId, chart);
}

// Rebase multiple series to 100 at start of range
function buildRebasedDatasets(items, rangeKey) {
  const out = [];
  for (const it of items) {
    if (!it.ind || it.ind.status !== "live" || !it.ind.series?.length) continue;
    const sliced = sliceByRange(it.ind.series, rangeKey);
    if (sliced.length < 2) continue;
    const base = sliced[0].value;
    if (!base) continue;
    out.push({
      label: it.label,
      color: it.color,
      fill: false,
      data: sliced.map(p => ({ date: p.date, value: Number(((p.value / base) * 100).toFixed(2)) }))
    });
  }
  return out;
}

function unavailableCardHtml(title, explainKey, ind) {
  return `
    <article class="card secondary-card unavailable-card">
      <div class="card-top">
        <div class="card-title-group">
          <h3 class="card-title">${escapeHtml(title)}</h3>
        </div>
        <span class="tag unavailable">暫無免費來源</span>
      </div>
      <div class="unavail-box">${escapeHtml(ind?.reason || "目前無免費公開資料來源。")}</div>
      <p class="explain">${escapeHtml(EXPLAIN[explainKey] || "")}</p>
    </article>
  `;
}

function metaLineHtml(ind) {
  const dateStr = ind?.date ? `資料日期：${ind.date}` : "資料日期：—";
  const srcStr = ind?.source ? `來源：${ind.source}` : "";
  const extra = ind?.isProxy && ind?.proxyNote ? `<div style="width:100%;color:#fde68a;">※ ${escapeHtml(ind.proxyNote)}</div>` : "";
  const staleNote = ind?.stale && ind?.staleReason ? `<div style="width:100%;color:#fdba74;">⚠ ${escapeHtml(ind.staleReason)}</div>` : "";
  return `<div class="meta-line"><span>${escapeHtml(dateStr)}</span><span>${escapeHtml(srcStr)}</span>${extra}${staleNote}</div>`;
}

function secondaryMarketCardHtml({ id, title, ind, explainKey, unit = "", decimals = 2, showBadges = ["d"], defaultRange = "1y", extraLine = "" }) {
  if (!ind || ind.status !== "live") return unavailableCardHtml(title, explainKey, ind);
  const badges = [];
  if (showBadges.includes("d")) badges.push(deltaBadge("日", ind.dailyPct));
  if (showBadges.includes("w")) badges.push(deltaBadge("週", ind.weeklyPct));
  if (showBadges.includes("m")) badges.push(deltaBadge("月", ind.monthlyPct));
  const chartId = `chart-sec-${id}`;
  return `
    <article class="card secondary-card">
      <div class="card-top">
        <div class="card-title-group">
          <h3 class="card-title">${escapeHtml(title)}</h3>
        </div>
        <div>${statusTags(ind)}</div>
      </div>
      <div class="card-value-row">
        <span class="big-value">${fmtNum(ind.latest, decimals)}<span class="unit">${escapeHtml(unit)}</span></span>
      </div>
      <div class="badge-row">${badges.join("")}</div>
      ${extraLine ? `<div style="font-size:0.78rem;color:#94a3b8;">${extraLine}</div>` : ""}
      <button type="button" class="expand-btn" data-expand="${chartId}" data-ind="${id}" data-title="${escapeHtml(title)}" data-range="${defaultRange}" data-unit="${escapeHtml(unit)}" data-decimals="${decimals}">展開走勢圖</button>
      <div class="expandable-chart" id="wrap-${chartId}">
        <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">${rangeButtonsHtml(chartId, defaultRange)}</div>
        <div class="chart-wrap compact"><canvas id="${chartId}"></canvas></div>
      </div>
      <p class="explain">${escapeHtml(EXPLAIN[explainKey] || "")}</p>
      ${metaLineHtml(ind)}
    </article>
  `;
}

function policyRateCardHtml(title, ind, explainKey) {
  if (!ind || ind.status !== "live") return unavailableCardHtml(title, explainKey, ind);
  const displayVal = ind.rangeText || `${fmtNum(ind.latest, ind.latest % 0.25 !== 0 ? 3 : 2)}%`;
  const lastChangeStr = ind.lastChangeBp != null
    ? `${ind.lastChangeBp > 0 ? "+" : ""}${ind.lastChangeBp} bp (${ind.lastChangeDate || "—"})`
    : "—";
  return `
    <article class="card primary-card">
      <div class="card-top">
        <div class="card-title-group">
          <div class="card-kicker">主要政策利率</div>
          <h3 class="card-title">${escapeHtml(title)}</h3>
        </div>
        <div>${statusTags(ind)}</div>
      </div>
      <div class="big-value">${escapeHtml(displayVal)}</div>
      <dl class="policy-details">
        <div><dt>上次調整</dt><dd>${escapeHtml(lastChangeStr)}</dd></div>
        <div><dt>下次會議</dt><dd>${escapeHtml(ind.nextMeeting || "待公告")}</dd></div>
      </dl>
      ${ind.nextMeetingNote ? `<div style="font-size:0.72rem;color:#94a3b8;">${escapeHtml(ind.nextMeetingNote)}</div>` : ""}
      <p class="explain">${escapeHtml(EXPLAIN[explainKey] || "")}</p>
      ${metaLineHtml(ind)}
    </article>
  `;
}

function buildPage(data, geo, news) {
  const I = data.indicators || {};
  const liveCount = Object.values(I).filter(v => v.status === "live").length;
  const staleCount = Object.values(I).filter(v => v.stale).length;
  const unavailCount = Object.values(I).filter(v => v.status === "unavailable").length;

  const updatedDisplay = (data.updatedAt || "").replace("T", " ").replace("+08:00", " (台北時間 UTC+8)");
  document.getElementById("statusBar").innerHTML = `
    <span class="status-pill live-pill">即時指標 <strong>${liveCount}</strong> 項</span>
    ${staleCount ? `<span class="status-pill">待更新 <strong>${staleCount}</strong> 項</span>` : ""}
    <span class="status-pill">暫無免費來源 <strong>${unavailCount}</strong> 項</span>
    <span class="status-pill">更新：<strong>${escapeHtml(updatedDisplay)}</strong></span>
  `;

  const sp = I.sp500;
  const brent = I.brent;
  const gold = I.gold;
  const vix = I.vix;
  const dxy = I.dxy;

  const app = document.getElementById("app");
  app.innerHTML = `
    <!-- 1. 股市 -->
    <section class="dashboard-section" id="sec-stocks">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">1</span>股市</h2>
        <p class="section-desc">主要看 S&amp;P 500 走勢與各地區指數相對表現（起點換算為 100）</p>
      </div>
      <div class="primary-grid two-col">
        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">主要指標</div>
              <h3 class="card-title">S&amp;P 500 指數</h3>
            </div>
            ${rangeButtonsHtml("chart-sp500", "1y")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtNum(sp?.latest, 2)}</span>
            ${statusTags(sp)}
          </div>
          <div class="badge-row">
            ${deltaBadge("日", sp?.dailyPct)}
            ${deltaBadge("週", sp?.weeklyPct)}
            ${deltaBadge("月", sp?.monthlyPct)}
            ${deltaBadge("今年以來", sp?.ytdPct)}
          </div>
          <div class="chart-wrap"><canvas id="chart-sp500"></canvas></div>
          <p class="explain">${EXPLAIN.sp500}</p>
          ${metaLineHtml(sp)}
        </article>

        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">區域比較（起點 = 100）</div>
              <h3 class="card-title">美・台・中・港・歐 股市相對表現</h3>
            </div>
            ${rangeButtonsHtml("chart-regional-stocks", "1y")}
          </div>
          <div class="chart-wrap" style="height:298px;"><canvas id="chart-regional-stocks"></canvas></div>
          <p class="explain">將 S&amp;P 500、台灣加權、滬深 300、恒生與歐洲 STOXX 600 在所選期間起點換算為 100，快速比較各地區資金強弱（可切換 3M / 6M / 1Y / 2Y）。</p>
          <div class="meta-line"><span>資料基準：各市場最新收盤日</span><span>來源：Yahoo Finance</span></div>
        </article>
      </div>

      <div class="secondary-grid">
        ${secondaryMarketCardHtml({ id: "qqq", title: "QQQ（那斯達克 100 ETF）", ind: I.qqq, explainKey: "qqq", unit: "USD" })}
        ${secondaryMarketCardHtml({ id: "dow", title: "道瓊工業指數", ind: I.dow, explainKey: "dow" })}
        ${secondaryMarketCardHtml({ id: "taiex", title: "台灣加權指數", ind: I.taiex, explainKey: "taiex" })}
        ${secondaryMarketCardHtml({ id: "tsmc", title: "台積電 (2330.TW)", ind: I.tsmc, explainKey: "tsmc", unit: "TWD", decimals: 1 })}
        ${secondaryMarketCardHtml({ id: "csi300", title: "滬深 300 指數", ind: I.csi300, explainKey: "csi300" })}
        ${secondaryMarketCardHtml({ id: "hsi", title: "恒生指數", ind: I.hsi, explainKey: "hsi" })}
        ${secondaryMarketCardHtml({ id: "stoxx600", title: "歐洲 STOXX 600", ind: I.stoxx600, explainKey: "stoxx600" })}
      </div>
    </section>

    <!-- 2. 利率與貨幣政策 -->
    <section class="dashboard-section" id="sec-rates">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">2</span>利率與貨幣政策</h2>
        <p class="section-desc">三大央行政策利率、美債 2Y/10Y 殖利率與倒掛利差（基點 bp 表示，100 bp = 1%）</p>
      </div>
      <div class="policy-grid">
        ${policyRateCardHtml("美國聯邦基金利率", I.fed_funds, "fed_funds")}
        ${policyRateCardHtml("台灣央行重貼現率", I.taiwan_cbc_rate, "taiwan_cbc_rate")}
        ${policyRateCardHtml("歐洲央行存款機制利率", I.ecb_dfr, "ecb_dfr")}
      </div>
      <div class="primary-grid two-col">
        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">公債殖利率</div>
              <h3 class="card-title">美國 2 年期與 10 年期公債殖利率</h3>
            </div>
            ${rangeButtonsHtml("chart-us-yields", "1y")}
          </div>
          <div class="badge-row">
            <span class="delta flat">2Y: ${fmtNum(I.us_2y?.latest, 2)}% (日 ${fmtSigned(I.us_2y?.dailyBp, " bp", 0)} / 月 ${fmtSigned(I.us_2y?.monthlyBp, " bp", 0)})</span>
            <span class="delta flat">10Y: ${fmtNum(I.us_10y?.latest, 2)}% (日 ${fmtSigned(I.us_10y?.dailyBp, " bp", 0)} / 月 ${fmtSigned(I.us_10y?.monthlyBp, " bp", 0)})</span>
          </div>
          <div class="chart-wrap"><canvas id="chart-us-yields"></canvas></div>
          <p class="explain">${EXPLAIN.us_2y_10y}</p>
          ${metaLineHtml(I.us_10y)}
        </article>

        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">殖利率曲線</div>
              <h3 class="card-title">美國 10 年期減 2 年期利差</h3>
            </div>
            ${rangeButtonsHtml("chart-us-10y2y", "2y")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtSigned(I.us_10y2y?.latestBp, " bp", 0)}<span class="unit">(${fmtSigned(I.us_10y2y?.latest, "%", 2)})</span></span>
            ${deltaBadge("日變動", I.us_10y2y?.dailyBp, " bp", 0)}
          </div>
          <div class="chart-wrap"><canvas id="chart-us-10y2y"></canvas></div>
          <p class="explain">${EXPLAIN.us_10y2y}</p>
          ${metaLineHtml(I.us_10y2y)}
        </article>
      </div>

      <div class="secondary-grid">
        ${I.de_10y?.status === "live" ? `
          <article class="card secondary-card">
            <div class="card-top">
              <h3 class="card-title">德國 10 年期公債殖利率</h3>
              <div>${statusTags(I.de_10y)}</div>
            </div>
            <div class="card-value-row">
              <span class="big-value">${fmtNum(I.de_10y.latest, 2)}<span class="unit">%</span></span>
            </div>
            <div class="badge-row">
              ${deltaBadge("月變動", I.de_10y.monthlyBp, " bp", 0)}
              <span class="delta flat">與美債 10Y 利差 ${fmtSigned(I.de_10y.spreadVsUsBp, " bp", 0)}</span>
            </div>
            <button type="button" class="expand-btn" data-expand="chart-sec-de_10y" data-ind="de_10y" data-title="德國 10 年期公債殖利率" data-range="2y" data-unit="%" data-decimals="2">展開走勢圖</button>
            <div class="expandable-chart" id="wrap-chart-sec-de_10y">
              <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">${rangeButtonsHtml("chart-sec-de_10y", "2y")}</div>
              <div class="chart-wrap compact"><canvas id="chart-sec-de_10y"></canvas></div>
            </div>
            <p class="explain">${EXPLAIN.de_10y}</p>
            ${metaLineHtml(I.de_10y)}
          </article>
        ` : unavailableCardHtml("德國 10 年期公債殖利率", "de_10y", I.de_10y)}
      </div>
    </section>

    <!-- 3. 通膨 -->
    <section class="dashboard-section" id="sec-inflation">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">3</span>通膨</h2>
        <p class="section-desc">比較美國、歐元區、台灣與中國的通膨年增率，預設顯示 2 年走勢與 2% 參考線，並附最新月增率與前值</p>
      </div>
      <div class="primary-grid">
        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">主要指標（對照 2% 目標線）</div>
              <h3 class="card-title">美、歐、台、中通膨年增率比較</h3>
            </div>
            ${rangeButtonsHtml("chart-inflation", "2y")}
          </div>
          <div class="badge-row">
            <span class="delta flat">核心 PCE：${fmtNum(I.us_core_pce?.latest, 2)}% (前值 ${fmtNum(I.us_core_pce?.prevYoY, 2)}%｜月增 ${fmtSigned(I.us_core_pce?.latestMoM)})</span>
            <span class="delta flat">美國 CPI：${fmtNum(I.us_cpi?.latest, 2)}% (前值 ${fmtNum(I.us_cpi?.prevYoY, 2)}%｜月增 ${fmtSigned(I.us_cpi?.latestMoM)})</span>
            <span class="delta flat">歐元區 HICP：${fmtNum(I.ea_hicp?.latest, 2)}% (前值 ${fmtNum(I.ea_hicp?.prevYoY, 2)}%｜月增 ${fmtSigned(I.ea_hicp?.latestMoM)})</span>
            <span class="delta flat">台灣 CPI：${fmtNum(I.taiwan_cpi?.latest, 2)}% (前值 ${fmtNum(I.taiwan_cpi?.prevYoY, 2)}%｜月增 ${fmtSigned(I.taiwan_cpi?.latestMoM)})</span>
            <span class="delta flat">中國 CPI：${fmtNum(I.china_cpi?.latest, 2)}% (前值 ${fmtNum(I.china_cpi?.prevYoY, 2)}%｜月增 ${fmtSigned(I.china_cpi?.latestMoM)})</span>
          </div>
          <div class="chart-wrap"><canvas id="chart-inflation"></canvas></div>
          <p class="explain">比較五項指標：美國核心 PCE、美國 CPI、歐元區 HICP、台灣 CPI 與中國 CPI。綠色虛線為美國與歐元區的 2% 通膨目標，對台灣與中國僅供比較參考。</p>
          <p class="explain">${EXPLAIN.us_core_pce}</p>
          <div class="meta-line"><span>資料日期：美核心 PCE ${I.us_core_pce?.date || "—"} / 美 CPI ${I.us_cpi?.date || "—"} / 歐元區 HICP ${I.ea_hicp?.date || "—"} / 台 CPI ${I.taiwan_cpi?.date || "—"} / 中 CPI ${I.china_cpi?.date || "—"}</span><span>來源：FRED / BEA、U.S. BLS、Eurostat、台灣行政院主計總處、中國國家統計局（東方財富）</span></div>
        </article>
      </div>
      <div class="secondary-grid">
        ${[
          { id: "us_cpi", title: "美國 CPI（年增率）", ind: I.us_cpi, key: "us_cpi" },
          { id: "ea_hicp", title: "歐元區 HICP（年增率）", ind: I.ea_hicp, key: "ea_hicp" },
          { id: "taiwan_cpi", title: "台灣 CPI 年增率", ind: I.taiwan_cpi, key: "taiwan_cpi" },
          { id: "china_cpi", title: "中國 CPI 年增率", ind: I.china_cpi, key: "china_cpi" }
        ].map(x => x.ind?.status === "live" ? `
          <article class="card secondary-card">
            <div class="card-top"><h3 class="card-title">${x.title}</h3><div>${statusTags(x.ind)}</div></div>
            <div class="big-value">${fmtNum(x.ind.latest, 2)}<span class="unit">% YoY</span></div>
            <div class="badge-row">
              <span class="delta flat">前值 ${fmtNum(x.ind.prevYoY, 2)}%</span>
              <span class="delta flat">最新月增 ${fmtSigned(x.ind.latestMoM)} (前月 ${fmtSigned(x.ind.prevMoM)})</span>
            </div>
            <button type="button" class="expand-btn" data-expand="chart-sec-${x.id}" data-ind="${x.id}" data-title="${x.title}" data-range="2y" data-unit="%" data-decimals="2" data-ref="2">展開 2 年走勢</button>
            <div class="expandable-chart" id="wrap-chart-sec-${x.id}">
              <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">${rangeButtonsHtml("chart-sec-" + x.id, "2y")}</div>
              <div class="chart-wrap compact"><canvas id="chart-sec-${x.id}"></canvas></div>
            </div>
            <p class="explain">${EXPLAIN[x.key]}</p>
            ${metaLineHtml(x.ind)}
          </article>
        ` : unavailableCardHtml(x.title, x.key, x.ind)).join("")}
      </div>
    </section>

    <!-- 4. 就業 -->
    <section class="dashboard-section" id="sec-employment">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">4</span>就業</h2>
        <p class="section-desc">美國非農就業新增人數（含 3 個月平均）、失業率與每週初領失業金</p>
      </div>
      <div class="primary-grid two-col">
        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">主要指標</div>
              <h3 class="card-title">美國非農就業新增人數（月增）</h3>
            </div>
            ${rangeButtonsHtml("chart-nfp", "1y")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtSigned(I.us_nfp?.latest, " 千人", 0)}</span>
            <span class="delta flat">3 個月平均 ${fmtSigned(I.us_nfp?.ma3Latest, " 千人", 0)}</span>
            <span class="delta flat">前月 ${fmtSigned(I.us_nfp?.prevValue, " 千人", 0)}</span>
          </div>
          <div class="chart-wrap"><canvas id="chart-nfp"></canvas></div>
          <p class="explain">${EXPLAIN.us_nfp}</p>
          ${metaLineHtml(I.us_nfp)}
        </article>

        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">副指標（2 年走勢）</div>
              <h3 class="card-title">美國失業率</h3>
            </div>
            ${rangeButtonsHtml("chart-unrate", "2y")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtNum(I.us_unemployment?.latest, 1)}<span class="unit">%</span></span>
            <span class="delta flat">前月 ${fmtNum(I.us_unemployment?.prevValue, 1)}%</span>
          </div>
          <div class="chart-wrap"><canvas id="chart-unrate"></canvas></div>
          <p class="explain">${EXPLAIN.us_unemployment}</p>
          ${metaLineHtml(I.us_unemployment)}
        </article>
      </div>
      <div class="secondary-grid">
        ${I.us_jobless_claims?.status === "live" ? `
          <article class="card secondary-card">
            <div class="card-top"><h3 class="card-title">美國每週初領失業金人數</h3><div>${statusTags(I.us_jobless_claims)}</div></div>
            <div class="big-value">${fmtNum(I.us_jobless_claims.latest / 1000, 1)}<span class="unit">萬人</span></div>
            <div class="badge-row">
              <span class="delta flat">4 週平均 ${fmtNum(I.us_jobless_claims.avg4w / 1000, 1)} 萬人</span>
              <span class="delta flat">前週 ${fmtNum(I.us_jobless_claims.prevValue / 1000, 1)} 萬人</span>
            </div>
            <button type="button" class="expand-btn" data-expand="chart-sec-us_jobless_claims" data-ind="us_jobless_claims" data-title="美國每週初領失業金人數" data-range="1y" data-unit=" 人" data-decimals="0">展開走勢圖</button>
            <div class="expandable-chart" id="wrap-chart-sec-us_jobless_claims">
              <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">${rangeButtonsHtml("chart-sec-us_jobless_claims", "1y")}</div>
              <div class="chart-wrap compact"><canvas id="chart-sec-us_jobless_claims"></canvas></div>
            </div>
            <p class="explain">${EXPLAIN.us_jobless_claims}</p>
            ${metaLineHtml(I.us_jobless_claims)}
          </article>
        ` : unavailableCardHtml("美國每週初領失業金人數", "us_jobless_claims", I.us_jobless_claims)}
      </div>
    </section>

    <!-- 5. 經濟活動 -->
    <section class="dashboard-section" id="sec-activity">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">5</span>經濟活動</h2>
        <p class="section-desc">製造業 PMI（50 榮枯線）、台灣外銷訂單與出口、中國信貸與房地產</p>
      </div>
      <div class="primary-grid two-col">
        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">主要指標（50 榮枯線）</div>
              <h3 class="card-title">製造業採購經理人指數（PMI）</h3>
            </div>
            ${rangeButtonsHtml("chart-pmi", "1y")}
          </div>
          <div class="badge-row">
            <span class="delta ${I.china_nbs_pmi?.latest >= 50 ? "up" : "down"}">中國官方 PMI：${fmtNum(I.china_nbs_pmi?.latest, 1)} (前月 ${fmtNum(I.china_nbs_pmi?.prevValue, 1)})</span>
            <span class="tag unavailable">美國 ISM：暫無免費 API</span>
            <span class="tag unavailable">歐元區 PMI：暫無免費 API</span>
            <span class="tag unavailable">中國財新 PMI：暫無免費 API</span>
          </div>
          <div class="chart-wrap"><canvas id="chart-pmi"></canvas></div>
          <p class="explain">${EXPLAIN.pmi_group}</p>
          ${metaLineHtml(I.china_nbs_pmi)}
        </article>

        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">中國內需觀察（1 年走勢）</div>
              <h3 class="card-title">中國 70 大中城市新建商品住宅價格年增率</h3>
            </div>
            ${rangeButtonsHtml("chart-cn-housing", "1y")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtSigned(I.china_housing_prices?.latest, "%", 2)}</span>
            ${statusTags(I.china_housing_prices)}
            <span class="delta flat">前月 ${fmtSigned(I.china_housing_prices?.prevValue, "%", 2)}</span>
          </div>
          <div class="chart-wrap"><canvas id="chart-cn-housing"></canvas></div>
          <p class="explain">${EXPLAIN.china_housing_prices}</p>
          ${metaLineHtml(I.china_housing_prices)}
        </article>
      </div>

      <div class="secondary-grid">
        ${unavailableCardHtml("美國 ISM 製造業 PMI", "pmi_group", I.us_ism_pmi)}
        ${unavailableCardHtml("歐元區製造業 PMI", "pmi_group", I.ea_mfg_pmi)}
        ${unavailableCardHtml("中國財新製造業 PMI", "pmi_group", I.china_caixin_pmi)}
        ${unavailableCardHtml("台灣外銷訂單（年增率）", "taiwan_export_orders", I.taiwan_export_orders)}
        ${unavailableCardHtml("台灣出口金額（年增率）", "taiwan_exports", I.taiwan_exports)}
        ${unavailableCardHtml("中國社會融資規模（TSF）", "china_tsf", I.china_tsf)}
        ${unavailableCardHtml("中國新屋銷售（年增率）", "china_new_home_sales", I.china_new_home_sales)}
      </div>
    </section>

    <!-- 6. 匯率 -->
    <section class="dashboard-section" id="sec-fx">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">6</span>匯率</h2>
        <p class="section-desc">美元指數 6 個月走勢，以及台幣、離岸人民幣、歐元近 1 週與 1 個月變化</p>
      </div>
      <div class="primary-grid">
        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">主要指標</div>
              <h3 class="card-title">美元指數（DXY）</h3>
            </div>
            ${rangeButtonsHtml("chart-dxy", "6m")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtNum(dxy?.latest, 2)}</span>
            ${deltaBadge("日", dxy?.dailyPct)}
            ${deltaBadge("1 週", dxy?.weeklyPct)}
            ${deltaBadge("1 個月", dxy?.monthlyPct)}
          </div>
          <div class="chart-wrap"><canvas id="chart-dxy"></canvas></div>
          <p class="explain">${EXPLAIN.dxy}</p>
          ${metaLineHtml(dxy)}
        </article>
      </div>
      <div class="secondary-grid">
        ${secondaryMarketCardHtml({ id: "usdtwd", title: "美元兌台幣 (USD/TWD)", ind: I.usdtwd, explainKey: "usdtwd", decimals: 3, showBadges: ["w", "m"], defaultRange: "6m" })}
        ${secondaryMarketCardHtml({ id: "usdcnh", title: "美元兌離岸人民幣 (USD/CNH)", ind: I.usdcnh, explainKey: "usdcnh", decimals: 4, showBadges: ["w", "m"], defaultRange: "6m" })}
        ${secondaryMarketCardHtml({ id: "eurusd", title: "歐元兌美元 (EUR/USD)", ind: I.eurusd, explainKey: "eurusd", decimals: 4, showBadges: ["w", "m"], defaultRange: "6m" })}
      </div>
    </section>

    <!-- 7. 大宗商品 -->
    <section class="dashboard-section" id="sec-commodities">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">7</span>大宗商品</h2>
        <p class="section-desc">布蘭特原油與黃金並列全球主要指標，搭配 WTI 價差、銅、歐洲天然氣與小麥</p>
      </div>
      <div class="primary-grid two-col">
        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">全球主要指標</div>
              <h3 class="card-title">布蘭特原油（Brent）</h3>
            </div>
            ${rangeButtonsHtml("chart-brent", "1y")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtNum(brent?.latest, 2)}<span class="unit">USD/桶</span></span>
            ${deltaBadge("日", brent?.dailyPct)}
            ${deltaBadge("週", brent?.weeklyPct)}
            ${deltaBadge("月", brent?.monthlyPct)}
          </div>
          <div class="chart-wrap"><canvas id="chart-brent"></canvas></div>
          <p class="explain">${EXPLAIN.brent}</p>
          ${metaLineHtml(brent)}
        </article>

        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">全球主要指標</div>
              <h3 class="card-title">黃金（Gold）</h3>
            </div>
            ${rangeButtonsHtml("chart-gold", "1y")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtNum(gold?.latest, 1)}<span class="unit">USD/盎司</span></span>
            ${deltaBadge("日", gold?.dailyPct)}
            ${deltaBadge("週", gold?.weeklyPct)}
            ${deltaBadge("月", gold?.monthlyPct)}
          </div>
          <div class="chart-wrap"><canvas id="chart-gold"></canvas></div>
          <p class="explain">${EXPLAIN.gold}</p>
          ${metaLineHtml(gold)}
        </article>
      </div>

      <div class="primary-grid">
        <article class="card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">工業需求指標（6 個月走勢）</div>
              <h3 class="card-title">銅期貨（Copper）</h3>
            </div>
            ${rangeButtonsHtml("chart-copper", "6m")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtNum(I.copper?.latest, 3)}<span class="unit">USD/磅</span></span>
            ${deltaBadge("日", I.copper?.dailyPct)}
            ${deltaBadge("週", I.copper?.weeklyPct)}
            ${deltaBadge("月", I.copper?.monthlyPct)}
          </div>
          <div class="chart-wrap compact"><canvas id="chart-copper"></canvas></div>
          <p class="explain">${EXPLAIN.copper}</p>
          ${metaLineHtml(I.copper)}
        </article>
      </div>

      <div class="secondary-grid">
        ${secondaryMarketCardHtml({
          id: "wti", title: "WTI 原油", ind: I.wti, explainKey: "wti", unit: "USD/桶",
          showBadges: ["d", "w", "m"], defaultRange: "1y",
          extraLine: I.wti?.spreadVsBrent != null ? `與布蘭特價差：${fmtSigned(I.wti.spreadVsBrent, " USD/桶", 2)}` : ""
        })}
        ${secondaryMarketCardHtml({ id: "ttf_gas", title: "歐洲天然氣 (TTF)", ind: I.ttf_gas, explainKey: "ttf_gas", unit: "EUR/MWh", showBadges: ["w", "m"], defaultRange: "6m" })}
        ${secondaryMarketCardHtml({ id: "wheat", title: "小麥期貨 (CBOT Wheat)", ind: I.wheat, explainKey: "wheat", unit: "US¢/蒲式耳", showBadges: ["w", "m"], defaultRange: "6m" })}
      </div>
    </section>

    <!-- 8. 市場風險 -->
    <section class="dashboard-section" id="sec-risk">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">8</span>市場風險</h2>
        <p class="section-desc">VIX 恐慌指數、美國高收益債利差與歐元區德義主權債利差</p>
      </div>
      <div class="primary-grid two-col">
        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">主要指標（3 個月走勢）</div>
              <h3 class="card-title">VIX 恐慌指數</h3>
            </div>
            ${rangeButtonsHtml("chart-vix", "3m")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtNum(vix?.latest, 2)}</span>
            ${deltaBadge("日", vix?.dailyPct)}
            ${deltaBadge("週", vix?.weeklyPct)}
            ${deltaBadge("月", vix?.monthlyPct)}
          </div>
          <div class="chart-wrap"><canvas id="chart-vix"></canvas></div>
          <p class="explain">${EXPLAIN.vix}</p>
          ${metaLineHtml(vix)}
        </article>

        <article class="card primary-card">
          <div class="card-top">
            <div class="card-title-group">
              <div class="card-kicker">信用風險（1 年走勢）</div>
              <h3 class="card-title">美國高收益債利差（ICE BofA OAS）</h3>
            </div>
            ${rangeButtonsHtml("chart-hy", "1y")}
          </div>
          <div class="card-value-row">
            <span class="big-value">${fmtNum(I.us_hy_spread?.latestBp, 0)}<span class="unit">bp (${fmtNum(I.us_hy_spread?.latest, 2)}%)</span></span>
            ${deltaBadge("日", I.us_hy_spread?.dailyBp, " bp", 0)}
            ${deltaBadge("月", I.us_hy_spread?.monthlyBp, " bp", 0)}
          </div>
          <div class="chart-wrap"><canvas id="chart-hy"></canvas></div>
          <p class="explain">${EXPLAIN.us_hy_spread}</p>
          ${metaLineHtml(I.us_hy_spread)}
        </article>
      </div>
      <div class="secondary-grid">
        ${I.it_de_spread?.status === "live" ? `
          <article class="card secondary-card">
            <div class="card-top"><h3 class="card-title">義大利與德國 10 年期公債利差</h3><div>${statusTags(I.it_de_spread)}</div></div>
            <div class="big-value">${fmtNum(I.it_de_spread.latest, 0)}<span class="unit">bp</span></div>
            <div class="badge-row">${deltaBadge("1 個月變化", I.it_de_spread.monthlyBp, " bp", 0)}</div>
            <button type="button" class="expand-btn" data-expand="chart-sec-it_de_spread" data-ind="it_de_spread" data-title="義德 10 年公債利差 (bp)" data-range="2y" data-unit=" bp" data-decimals="0">展開走勢圖</button>
            <div class="expandable-chart" id="wrap-chart-sec-it_de_spread">
              <div style="display:flex;justify-content:flex-end;margin-bottom:6px;">${rangeButtonsHtml("chart-sec-it_de_spread", "2y")}</div>
              <div class="chart-wrap compact"><canvas id="chart-sec-it_de_spread"></canvas></div>
            </div>
            <p class="explain">${EXPLAIN.it_de_spread}</p>
            ${metaLineHtml(I.it_de_spread)}
          </article>
        ` : unavailableCardHtml("義大利與德國 10 年期公債利差", "it_de_spread", I.it_de_spread)}
      </div>
    </section>

    <!-- 9. 地緣政治風險 -->
    <section class="dashboard-section" id="sec-geopolitics">
      <div class="section-header">
        <h2 class="section-title"><span class="section-num">9</span>地緣政治風險</h2>
        <p class="section-desc">結合新聞摘要、事件時間軸、自動 RSS 追蹤與連動市場指標（摘要檔更新：${escapeHtml((geo?.updatedAt || "—").replace("T", " ").replace("+08:00", " UTC+8"))}）</p>
      </div>
      <div class="geo-grid">
        ${renderGeoCard("russia_ukraine", geo?.regions?.russia_ukraine, news?.items?.russia_ukraine, [
          { name: "歐洲天然氣 (TTF)", val: I.ttf_gas?.status === "live" ? `${fmtNum(I.ttf_gas.latest, 2)} EUR` : "—", sub: I.ttf_gas?.weeklyPct != null ? `週 ${fmtSigned(I.ttf_gas.weeklyPct)}` : "" },
          { name: "小麥期貨", val: I.wheat?.status === "live" ? `${fmtNum(I.wheat.latest, 1)} US¢` : "—", sub: I.wheat?.weeklyPct != null ? `週 ${fmtSigned(I.wheat.weeklyPct)}` : "" },
          { name: "布蘭特原油", val: brent?.status === "live" ? `${fmtNum(brent.latest, 2)} USD` : "—", sub: brent?.weeklyPct != null ? `週 ${fmtSigned(brent.weeklyPct)}` : "" }
        ])}

        ${renderGeoCard("iran", geo?.regions?.iran, news?.items?.iran, [
          { name: "布蘭特原油", val: brent?.status === "live" ? `${fmtNum(brent.latest, 2)} USD` : "—", sub: brent?.dailyPct != null ? `日 ${fmtSigned(brent.dailyPct)}` : "" },
          { name: "黃金 (避險)", val: gold?.status === "live" ? `${fmtNum(gold.latest, 1)} USD` : "—", sub: gold?.weeklyPct != null ? `週 ${fmtSigned(gold.weeklyPct)}` : "" }
        ])}

        ${renderGeoCard("taiwan_strait", geo?.regions?.taiwan_strait, news?.items?.taiwan_strait, [
          { name: "美元兌台幣", val: I.usdtwd?.status === "live" ? fmtNum(I.usdtwd.latest, 3) : "—", sub: I.usdtwd?.weeklyPct != null ? `週 ${fmtSigned(I.usdtwd.weeklyPct)}` : "" },
          { name: "台股外資買賣超", val: I.twse_foreign_net?.status === "live" ? `${fmtSigned(I.twse_foreign_net.latest, " 億元", 1)}` : "—", sub: I.twse_foreign_net?.date || "" },
          { name: "台積電 (2330.TW)", val: I.tsmc?.status === "live" ? `${fmtNum(I.tsmc.latest, 1)} TWD` : "—", sub: I.tsmc?.dailyPct != null ? `日 ${fmtSigned(I.tsmc.dailyPct)}` : "" }
        ], I.taiwan_strait_pla)}
      </div>
    </section>
  `;

  // Initialize all primary charts
  const chartRenderers = {
    "chart-sp500": (r) => {
      if (sp?.status === "live") renderLineChart("chart-sp500", [{ label: "S&P 500", data: sliceByRange(sp.series, r), color: "#38bdf8" }]);
    },
    "chart-regional-stocks": (r) => {
      const ds = buildRebasedDatasets([
        { label: "S&P 500 (美)", ind: I.sp500, color: "#38bdf8" },
        { label: "台灣加權 (台)", ind: I.taiex, color: "#34d399" },
        { label: "滬深 300 (中)", ind: I.csi300, color: "#f87171" },
        { label: "恒生 (港)", ind: I.hsi, color: "#fbbf24" },
        { label: "STOXX 600 (歐)", ind: I.stoxx600, color: "#a78bfa" }
      ], r);
      renderLineChart("chart-regional-stocks", ds, { refLine: { value: 100, label: "起點 = 100", color: "rgba(148,163,184,0.6)" } });
    },
    "chart-us-yields": (r) => {
      const ds = [];
      if (I.us_2y?.status === "live") ds.push({ label: "美國 2 年期", data: sliceByRange(I.us_2y.series, r), color: "#fbbf24", fill: false });
      if (I.us_10y?.status === "live") ds.push({ label: "美國 10 年期", data: sliceByRange(I.us_10y.series, r), color: "#38bdf8", fill: false });
      renderLineChart("chart-us-yields", ds, { unit: "%", decimals: 2 });
    },
    "chart-us-10y2y": (r) => {
      if (I.us_10y2y?.status === "live") {
        renderLineChart("chart-us-10y2y", [{ label: "10Y - 2Y 利差", data: sliceByRange(I.us_10y2y.series, r), color: "#34d399" }], {
          unit: "%", decimals: 2, refLine: { value: 0, label: "零軸 (0% 倒掛分界)", color: "rgba(248, 113, 113, 0.8)" }
        });
      }
    },
    "chart-inflation": (r) => {
      const ds = [];
      if (I.us_core_pce?.status === "live") ds.push({ label: "美國核心 PCE", data: sliceByRange(I.us_core_pce.series, r), color: "#38bdf8", fill: false });
      if (I.us_cpi?.status === "live") ds.push({ label: "美國 CPI", data: sliceByRange(I.us_cpi.series, r), color: "#fbbf24", fill: false });
      if (I.ea_hicp?.status === "live") ds.push({ label: "歐元區 HICP", data: sliceByRange(I.ea_hicp.series, r), color: "#a78bfa", fill: false });
      if (I.taiwan_cpi?.status === "live") ds.push({ label: "台灣 CPI", data: sliceByRange(I.taiwan_cpi.series, r), color: "#f472b6", fill: false });
      if (I.china_cpi?.status === "live") ds.push({ label: "中國 CPI", data: sliceByRange(I.china_cpi.series, r), color: "#ff8a3d", fill: false });
      renderLineChart("chart-inflation", ds, {
        unit: "%", decimals: 2, refLine: { value: 2, label: "2% 通膨目標", color: "rgba(52, 211, 153, 0.8)" }
      });
    },
    "chart-nfp": (r) => {
      if (I.us_nfp?.status === "live") {
        renderLineChart("chart-nfp", [
          { type: "bar", label: "單月新增 (千人)", data: sliceByRange(I.us_nfp.series, r), color: "#38bdf8", bg: "rgba(56, 189, 248, 0.45)" },
          { type: "line", label: "3 個月平均 (千人)", data: sliceByRange(I.us_nfp.ma3Series, r), color: "#fbbf24", fill: false, width: 2.2 }
        ], { unit: " 千人", decimals: 0, yDecimals: 0, refLine: { value: 0, color: "rgba(148,163,184,0.5)" } });
      }
    },
    "chart-unrate": (r) => {
      if (I.us_unemployment?.status === "live") {
        renderLineChart("chart-unrate", [{ label: "美國失業率", data: sliceByRange(I.us_unemployment.series, r), color: "#f87171" }], { unit: "%", decimals: 1 });
      }
    },
    "chart-pmi": (r) => {
      if (I.china_nbs_pmi?.status === "live") {
        renderLineChart("chart-pmi", [{ label: "中國官方製造業 PMI", data: sliceByRange(I.china_nbs_pmi.series, r), color: "#f87171", fill: false }], {
          decimals: 1, refLine: { value: 50, label: "50 榮枯線", color: "rgba(251, 191, 36, 0.85)" }
        });
      }
    },
    "chart-cn-housing": (r) => {
      if (I.china_housing_prices?.status === "live") {
        renderLineChart("chart-cn-housing", [{ label: "70 城新屋價格年增率均值", data: sliceByRange(I.china_housing_prices.series, r), color: "#fb923c" }], {
          unit: "%", decimals: 2, refLine: { value: 0, label: "0% 持平線", color: "rgba(148,163,184,0.65)" }
        });
      }
    },
    "chart-dxy": (r) => {
      if (dxy?.status === "live") renderLineChart("chart-dxy", [{ label: "美元指數 (DXY)", data: sliceByRange(dxy.series, r), color: "#38bdf8" }]);
    },
    "chart-brent": (r) => {
      if (brent?.status === "live") renderLineChart("chart-brent", [{ label: "布蘭特原油", data: sliceByRange(brent.series, r), color: "#fb923c" }], { unit: " USD" });
    },
    "chart-gold": (r) => {
      if (gold?.status === "live") renderLineChart("chart-gold", [{ label: "黃金", data: sliceByRange(gold.series, r), color: "#fbbf24" }], { unit: " USD", decimals: 1 });
    },
    "chart-copper": (r) => {
      if (I.copper?.status === "live") renderLineChart("chart-copper", [{ label: "銅期貨", data: sliceByRange(I.copper.series, r), color: "#f97316" }], { unit: " USD", decimals: 3 });
    },
    "chart-vix": (r) => {
      if (vix?.status === "live") renderLineChart("chart-vix", [{ label: "VIX", data: sliceByRange(vix.series, r), color: "#f87171" }], {
        refLine: { value: 20, label: "警戒參考線 (20)", color: "rgba(251, 191, 36, 0.7)" }
      });
    },
    "chart-hy": (r) => {
      if (I.us_hy_spread?.status === "live") {
        renderLineChart("chart-hy", [{ label: "高收益債 OAS (%)", data: sliceByRange(I.us_hy_spread.series, r), color: "#c084fc" }], { unit: "%", decimals: 2 });
      }
    },
    "chart-pla": (r) => {
      if (I.taiwan_strait_pla?.status === "live") {
        const sliced = sliceByRange(I.taiwan_strait_pla.series, r);
        renderLineChart("chart-pla", [
          { type: "bar", label: "共機架次", data: sliced.map(p => ({ date: p.date, value: p.aircraft })), color: "#f87171", bg: "rgba(248, 113, 113, 0.5)" },
          { type: "line", label: "共艦艘次", data: sliced.map(p => ({ date: p.date, value: p.vessels })), color: "#38bdf8", fill: false, width: 2 }
        ], { decimals: 0, yDecimals: 0 });
      }
    }
  };

  // Render defaults
  const defaultRanges = {
    "chart-sp500": "1y",
    "chart-regional-stocks": "1y",
    "chart-us-yields": "1y",
    "chart-us-10y2y": "2y",
    "chart-inflation": "2y",
    "chart-nfp": "1y",
    "chart-unrate": "2y",
    "chart-pmi": "1y",
    "chart-cn-housing": "1y",
    "chart-dxy": "6m",
    "chart-brent": "1y",
    "chart-gold": "1y",
    "chart-copper": "6m",
    "chart-vix": "3m",
    "chart-hy": "1y",
    "chart-pla": "3m"
  };

  for (const [cid, rng] of Object.entries(defaultRanges)) {
    chartRenderers[cid]?.(rng);
  }

  // Secondary chart renderer helper
  function renderSecondaryChart(chartId, indId, title, rangeKey, unit, decimals, refVal) {
    const ind = I[indId];
    if (!ind || ind.status !== "live" || !ind.series?.length) return;
    const opts = { unit: unit || "", decimals: Number(decimals ?? 2) };
    if (refVal != null && refVal !== "") {
      opts.refLine = { value: Number(refVal), label: `${refVal}${unit || ""}`, color: "rgba(52, 211, 153, 0.8)" };
    }
    const datasets = [{ label: title, data: sliceByRange(ind.series, rangeKey), color: "#38bdf8" }];
    if (indId === "us_jobless_claims" && ind.avg4wSeries?.length) {
      datasets.push({ label: "4 週移動平均", data: sliceByRange(ind.avg4wSeries, rangeKey), color: "#fbbf24", fill: false });
    }
    renderLineChart(chartId, datasets, opts);
  }

  // Delegate clicks for range buttons & expand buttons
  app.addEventListener("click", (e) => {
    const rangeBtn = e.target.closest(".range-btn");
    if (rangeBtn) {
      const group = rangeBtn.closest(".range-controls");
      const chartId = group.dataset.chartId;
      const range = rangeBtn.dataset.range;
      group.querySelectorAll(".range-btn").forEach(b => b.classList.toggle("active", b === rangeBtn));
      if (chartRenderers[chartId]) {
        chartRenderers[chartId](range);
      } else {
        const expBtn = app.querySelector(`[data-expand="${chartId}"]`);
        if (expBtn) {
          renderSecondaryChart(chartId, expBtn.dataset.ind, expBtn.dataset.title, range, expBtn.dataset.unit, expBtn.dataset.decimals, expBtn.dataset.ref);
        }
      }
      return;
    }

    const tlToggle = e.target.closest(".timeline-toggle-btn");
    if (tlToggle) {
      const listId = tlToggle.getAttribute("aria-controls");
      const listEl = listId ? document.getElementById(listId) : null;
      if (listEl) {
        const expanded = listEl.classList.toggle("expanded");
        tlToggle.setAttribute("aria-expanded", String(expanded));
        const hiddenCount = tlToggle.dataset.hiddenCount || "0";
        tlToggle.textContent = expanded ? "收合較舊事件" : `顯示更多（尚有 ${hiddenCount} 則）`;
      }
      return;
    }

    const expBtn = e.target.closest(".expand-btn");
    if (expBtn) {
      const chartId = expBtn.dataset.expand;
      const wrap = document.getElementById(`wrap-${chartId}`);
      if (!wrap) return;
      const isOpen = wrap.classList.toggle("open");
      expBtn.textContent = isOpen ? "收合走勢圖" : "展開走勢圖";
      if (isOpen) {
        const activeBtn = wrap.querySelector(".range-btn.active");
        const rng = activeBtn ? activeBtn.dataset.range : (expBtn.dataset.range || "1y");
        renderSecondaryChart(chartId, expBtn.dataset.ind, expBtn.dataset.title, rng, expBtn.dataset.unit, expBtn.dataset.decimals, expBtn.dataset.ref);
      }
    }
  });
}

function renderGeoCard(regionKey, region, rssItems, refChips, plaData = null) {
  if (!region) return "";
  const badgeCls = region.statusLevel === "high" ? "high" : "elevated";
  const DEFAULT_TIMELINE_LIMIT = 8;
  const sortedTimeline = [...(region.timeline || [])]
    .map((ev, idx) => ({ ev, idx }))
    .sort((a, b) => {
      const cmp = String(b.ev?.date || "").localeCompare(String(a.ev?.date || ""));
      return cmp !== 0 ? cmp : a.idx - b.idx;
    })
    .map(x => x.ev);

  const timelineListId = `timeline-${regionKey}`;
  const hiddenCount = Math.max(0, sortedTimeline.length - DEFAULT_TIMELINE_LIMIT);
  const timelineHtml = sortedTimeline.map((ev, idx) => `
    <li class="${idx >= DEFAULT_TIMELINE_LIMIT ? "timeline-item-hidden" : ""}">
      <div class="timeline-header-row">
        <span class="timeline-date">${escapeHtml(ev.date)}</span>
        ${ev.major === true ? `<span class="tag major">重大</span>` : ""}
      </div>
      <div class="timeline-title">${escapeHtml(ev.title)}</div>
      <p class="timeline-detail">${escapeHtml(ev.detail)}</p>
      <a href="${escapeHtml(ev.sourceUrl)}" target="_blank" rel="noopener">來源：${escapeHtml(ev.sourceName)} ↗</a>
    </li>
  `).join("");
  const timelineToggleHtml = hiddenCount > 0 ? `
    <button type="button" class="timeline-toggle-btn" aria-expanded="false" aria-controls="${timelineListId}" data-hidden-count="${hiddenCount}">顯示更多（尚有 ${hiddenCount} 則）</button>
  ` : "";

  const rssHtml = Array.isArray(rssItems) && rssItems.length ? `
    <details class="rss-box">
      <summary>自動收集最新國際新聞標題（${rssItems.length} 則）</summary>
      <ul class="rss-list">
        ${rssItems.map(it => `<li><a href="${escapeHtml(it.url)}" target="_blank" rel="noopener">${escapeHtml(it.title)}</a> <span style="color:#64748b;">(${escapeHtml(it.source)})</span></li>`).join("")}
      </ul>
    </details>
  ` : "";

  const unavailHtml = Array.isArray(region.unavailableMetrics) && region.unavailableMetrics.length ? `
    <div class="unavail-box">
      ${region.unavailableMetrics.map(u => `<div><strong>${escapeHtml(u.name)}（暫無免費來源）：</strong>${escapeHtml(u.reason)}</div>`).join("")}
    </div>
  ` : "";

  const plaChartHtml = plaData?.status === "live" ? `
    <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">
      <div class="card-top" style="margin-bottom:6px;">
        <div>
          <div class="card-kicker">台海軍事動態（近 30 日累計：共機 ${plaData.last30AircraftSum} 架次 / 共艦 ${plaData.last30VesselsSum} 艘次）</div>
          <h4 style="margin:0;font-size:0.92rem;">中國軍機與軍艦每日周邊活動數</h4>
        </div>
        ${rangeButtonsHtml("chart-pla", "3m")}
      </div>
      <div class="chart-wrap compact"><canvas id="chart-pla"></canvas></div>
      <div class="meta-line"><span>資料日期：${escapeHtml(plaData.date)}</span><span>來源：${escapeHtml(plaData.source)}</span></div>
    </div>
  ` : "";

  return `
    <article class="card primary-card">
      <div class="card-top">
        <div class="card-title-group">
          <div class="card-kicker">區域衝突追蹤</div>
          <h3 class="card-title">${escapeHtml(region.title)}</h3>
        </div>
        <span class="tag ${badgeCls}">${escapeHtml(region.statusLabel || "關注")}</span>
      </div>
      <div class="geo-card-body">
        <div>
          <p class="geo-summary">${escapeHtml(region.summary)}</p>
          <ul class="watch-list">${(region.watchPoints || []).map(w => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
          <div style="font-size:0.75rem;color:#94a3b8;margin-top:8px;">連動市場指標（即時引用自本儀表板）：</div>
          <div class="ref-chips">
            ${refChips.map(c => `<div class="ref-chip"><span class="ref-name">${escapeHtml(c.name)}</span><span class="ref-val">${escapeHtml(c.val)}</span> ${c.sub ? `<span style="font-size:0.72rem;color:#94a3b8;">${escapeHtml(c.sub)}</span>` : ""}</div>`).join("")}
          </div>
          ${unavailHtml}
          ${rssHtml}
        </div>
        <div>
          <div style="font-size:0.8rem;font-weight:700;color:#cbd5e1;margin-bottom:10px;">近期重要事件時間軸</div>
          <ol class="timeline" id="${timelineListId}">${timelineHtml}</ol>
          ${timelineToggleHtml}
        </div>
      </div>
      ${plaChartHtml}
    </article>
  `;
}

async function init() {
  try {
    const bust = `?t=${Date.now()}`;
    const [indRes, geoRes, newsRes] = await Promise.all([
      fetch(`./data/indicators.json${bust}`),
      fetch(`./data/geopolitics.json${bust}`),
      fetch(`./data/geopolitics-news.json${bust}`).catch(() => null)
    ]);
    if (!indRes.ok) throw new Error(`indicators.json HTTP ${indRes.status}`);
    const data = await indRes.json();
    const geo = geoRes.ok ? await geoRes.json() : { regions: {} };
    const news = newsRes && newsRes.ok ? await newsRes.json() : { items: {} };
    buildPage(data, geo, news);
  } catch (err) {
    document.getElementById("app").innerHTML = `
      <div class="card unavailable-card">
        <h3>資料載入失敗</h3>
        <p class="explain">無法讀取儀表板資料檔（${escapeHtml(err.message)}）。請稍後重新整理，或檢查 GitHub Actions 最近一次執行狀態。</p>
      </div>
    `;
  }
}

init();
