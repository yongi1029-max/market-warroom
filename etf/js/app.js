/**
 * ETF 盤門主控台互動腳本
 */

(function () {
  const state = {
    dates: [],
    currentDate: null,
    report: null,
    activeTab: "tw_etfs",
    searchQuery: "",
  };

  const els = {
    dateSelect: document.getElementById("dateSelect"),
    reloadBtn: document.getElementById("reloadBtn"),
    colorModeBtn: document.getElementById("colorModeBtn"),
    themeBtn: document.getElementById("themeBtn"),
    statusToast: document.getElementById("statusToast"),
    statusToastMsg: document.getElementById("statusToastMsg"),
    closeToastBtn: document.getElementById("closeToastBtn"),
    regimeBadge: document.getElementById("regimeBadge"),
    reportDateTag: document.getElementById("reportDateTag"),
    generatedAt: document.getElementById("generatedAt"),
    heroHeadline: document.getElementById("heroHeadline"),
    heroSummary: document.getElementById("heroSummary"),
    t86DateTag: document.getElementById("t86DateTag"),
    telemetryGrid: document.getElementById("telemetryGrid"),
    compassMount: document.getElementById("compassMount"),
    compassInspector: document.getElementById("compassInspector"),
    chipsCountMeta: document.getElementById("chipsCountMeta"),
    etfTabs: document.getElementById("etfTabs"),
    etfSearch: document.getElementById("etfSearch"),
    etfTableMount: document.getElementById("etfTableMount"),
  };

  function showToast(msg) {
    els.statusToastMsg.textContent = msg;
    els.statusToast.classList.add("visible");
  }

  function fmtSigned(num, digits = 2, suffix = "") {
    if (num === null || num === undefined || Number.isNaN(Number(num))) return "--";
    const n = Number(num);
    const sign = n > 0 ? "+" : "";
    return `${sign}${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${suffix}`;
  }

  function toneClass(num) {
    if (num > 0) return "text-up";
    if (num < 0) return "text-down";
    return "";
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function loadDateList(selectDate) {
    const idx = await fetchJson(`../data/etf/index.json?t=${Date.now()}`);
    state.dates = idx.dates || [];
    els.dateSelect.innerHTML = state.dates
      .map((d) => `<option value="${d.date}">${d.date} (${d.label})</option>`)
      .join("");
    const target = selectDate || idx.latest || (state.dates[0] && state.dates[0].date);
    if (target) {
      els.dateSelect.value = target;
      await loadReport(target);
    }
  }

  async function loadReport(dateStr) {
    const report = await fetchJson(`../data/etf/daily/${encodeURIComponent(dateStr)}.json?t=${Date.now()}`);
    state.currentDate = report.date;
    state.report = report;
    renderAll();
  }

  function renderAll() {
    const r = state.report;
    if (!r) return;

    const reg = r.regime;
    els.regimeBadge.textContent = reg.label;
    els.regimeBadge.className = `badge badge-${reg.tone || "accent"}`;
    els.reportDateTag.textContent = `資料基準日 ${r.date}`;
    els.generatedAt.textContent = r.generated_at || "";
    els.heroHeadline.textContent = reg.headline;
    els.heroSummary.textContent = reg.summary;
    els.t86DateTag.textContent = r.chips && r.chips.t86_date ? `T86 籌碼日 ${r.chips.t86_date}` : "";
    els.chipsCountMeta.textContent = `證交所統計 ${r.chips ? r.chips.total_etf_count : 0} 檔上市 ETF`;

    const b = r.buckets;
    els.telemetryGrid.innerHTML = `
      <div class="telemetry-cell">
        <span class="t-label">台股市值 / 科技</span>
        <span class="t-value mono ${toneClass(b.tw_cap_pct)}">${fmtSigned(b.tw_cap_pct, 2, "%")}</span>
        <span class="t-sub">0050 / 006208 / 00935</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">台股高股息</span>
        <span class="t-value mono ${toneClass(b.tw_div_pct)}">${fmtSigned(b.tw_div_pct, 2, "%")}</span>
        <span class="t-sub">0056 / 00878 / 00919</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">美股科技 / 半導體</span>
        <span class="t-value mono ${toneClass(b.us_tech_pct)}">${fmtSigned(b.us_tech_pct, 2, "%")}</span>
        <span class="t-sub">QQQ / SMH / SOXX</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">長天期美債 ETF</span>
        <span class="t-value mono ${toneClass(b.bond_pct)}">${fmtSigned(b.bond_pct, 2, "%")}</span>
        <span class="t-sub">00679B / 00687B / TLT</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">黃金 / 白銀避險</span>
        <span class="t-value mono ${toneClass(b.safe_pct)}">${fmtSigned(b.safe_pct, 2, "%")}</span>
        <span class="t-sub">GLD / SLV</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">主動式 ETF 外資淨量</span>
        <span class="t-value mono ${toneClass(b.active_foreign_net_lots)}">${b.active_foreign_net_lots > 0 ? "+" : ""}${b.active_foreign_net_lots.toLocaleString("en-US")}</span>
        <span class="t-sub">單位：張（T86 統計）</span>
      </div>
    `;

    window.ETFWarRoomCharts.renderETFCompass(els.compassMount, els.compassInspector, r.compass || []);
    renderTables();
  }

  function renderTables() {
    const tabs = [
      { id: "tw_etfs", label: "台股熱門 ETF" },
      { id: "us_etfs", label: "美股跨資產 ETF" },
      { id: "foreign_chips", label: "外資買賣超 ETF Top 10" },
      { id: "active_etfs", label: "主動式 ETF 籌碼" },
    ];

    els.etfTabs.innerHTML = tabs
      .map(
        (t) =>
          `<button class="tab-btn ${t.id === state.activeTab ? "active" : ""}" data-tab="${t.id}" role="tab" aria-selected="${t.id === state.activeTab}">${t.label}</button>`
      )
      .join("");

    els.etfTabs.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.getAttribute("data-tab");
        renderTables();
      });
    });

    const q = state.searchQuery.trim().toLowerCase();
    const match = (x) =>
      !q ||
      String(x.code || "").toLowerCase().includes(q) ||
      String(x.name || "").toLowerCase().includes(q) ||
      String(x.category || "").toLowerCase().includes(q);

    const r = state.report;

    if (state.activeTab === "tw_etfs" || state.activeTab === "us_etfs") {
      const list = (r[state.activeTab] || []).filter(match);
      const unit = state.activeTab === "tw_etfs" ? "TWD" : "USD";
      if (list.length === 0) {
        els.etfTableMount.innerHTML = `<div class="text-muted" style="padding:14px 0;font-size:13px;">無符合條件的 ETF。</div>`;
        return;
      }
      els.etfTableMount.innerHTML = `
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>代號 / 名稱</th>
                <th>分類</th>
                <th class="num">收盤 (${unit})</th>
                <th class="num">單日漲跌</th>
                <th class="num">近 5 日</th>
                <th class="num">近 20 日</th>
                <th class="num">距 20MA</th>
                <th class="num">量比</th>
                <th class="num">RSI14</th>
              </tr>
            </thead>
            <tbody>
              ${list
                .map(
                  (x) => `<tr>
                    <td><strong class="mono">${x.code}</strong> ${x.name}</td>
                    <td><span class="tag-pill">${x.category}</span></td>
                    <td class="num mono">${x.close.toFixed(2)}</td>
                    <td class="num mono ${toneClass(x.change_pct)}" style="font-weight:700;">${fmtSigned(x.change_pct, 2, "%")}</td>
                    <td class="num mono ${toneClass(x.change_5d_pct)}">${fmtSigned(x.change_5d_pct, 2, "%")}</td>
                    <td class="num mono ${toneClass(x.change_20d_pct)}">${fmtSigned(x.change_20d_pct, 2, "%")}</td>
                    <td class="num mono ${toneClass(x.dist_ma20_pct)}">${fmtSigned(x.dist_ma20_pct, 2, "%")}</td>
                    <td class="num mono ${x.vol_ratio >= 1.5 ? "text-gold" : ""}">${x.vol_ratio.toFixed(2)}x</td>
                    <td class="num mono">${x.rsi14.toFixed(1)}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    } else if (state.activeTab === "foreign_chips") {
      const buys = ((r.chips && r.chips.foreign_buy_top10) || []).filter(match);
      const sells = ((r.chips && r.chips.foreign_sell_top10) || []).filter(match);
      const buildSub = (title, rows, isBuy) => `
        <div class="data-table-wrap">
          <div style="font-size:13px;font-weight:700;margin-bottom:8px;">${title}</div>
          <table class="data-table">
            <thead><tr><th>代號 / 名稱</th><th class="num">外資（張）</th><th class="num">三大法人合計（張）</th></tr></thead>
            <tbody>
              ${
                rows.length
                  ? rows
                      .map(
                        (x) => `<tr>
                          <td><span class="mono text-muted">${x.code}</span> ${x.name}${x.is_active ? ' <span class="tag-pill tag-active">主動</span>' : ""}</td>
                          <td class="num mono ${isBuy ? "text-up" : "text-down"}" style="font-weight:700;">${x.foreign_lots > 0 ? "+" : ""}${x.foreign_lots.toLocaleString("en-US")}</td>
                          <td class="num mono ${toneClass(x.total_lots)}">${x.total_lots > 0 ? "+" : ""}${x.total_lots.toLocaleString("en-US")}</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="3" class="text-muted">無符合資料</td></tr>`
              }
            </tbody>
          </table>
        </div>
      `;
      els.etfTableMount.innerHTML = `<div class="tables-two-col">
        ${buildSub("外資買超上市 ETF 前 10", buys, true)}
        ${buildSub("外資賣超上市 ETF 前 10", sells, false)}
      </div>`;
    } else if (state.activeTab === "active_etfs") {
      const list = ((r.chips && r.chips.active_etfs) || []).filter(match);
      els.etfTableMount.innerHTML = list.length
        ? `<div class="data-table-wrap"><table class="data-table">
            <thead><tr><th>代號 / 名稱</th><th class="num">外資買賣超（張）</th><th class="num">投信買賣超（張）</th><th class="num">三大法人合計（張）</th></tr></thead>
            <tbody>
              ${list
                .map(
                  (x) => `<tr>
                    <td><strong class="mono">${x.code}</strong> ${x.name} <span class="tag-pill tag-active">主動式</span></td>
                    <td class="num mono ${toneClass(x.foreign_lots)}" style="font-weight:700;">${x.foreign_lots > 0 ? "+" : ""}${x.foreign_lots.toLocaleString("en-US")}</td>
                    <td class="num mono ${toneClass(x.trust_lots)}">${x.trust_lots > 0 ? "+" : ""}${x.trust_lots.toLocaleString("en-US")}</td>
                    <td class="num mono ${toneClass(x.total_lots)}">${x.total_lots > 0 ? "+" : ""}${x.total_lots.toLocaleString("en-US")}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table></div>`
        : `<div class="text-muted" style="padding:14px 0;font-size:13px;">今日 T86 暫無主動式 ETF 異動資料。</div>`;
    }
  }

  els.dateSelect.addEventListener("change", (e) => {
    loadReport(e.target.value).catch((err) => showToast(`切換日期失敗：${err.message}`));
  });

  els.etfSearch.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderTables();
  });

  els.reloadBtn.addEventListener("click", async () => {
    els.reloadBtn.disabled = true;
    els.reloadBtn.textContent = "載入中...";
    try {
      await loadDateList();
      showToast(`已重新載入最新 ETF 戰情資料（資料日：${state.currentDate}）。`);
    } catch (err) {
      showToast(`重新載入失敗：${err.message}`);
    } finally {
      els.reloadBtn.disabled = false;
      els.reloadBtn.textContent = "重新整理資料";
    }
  });

  els.colorModeBtn.addEventListener("click", () => {
    const isUS = document.documentElement.getAttribute("data-color-mode") === "us";
    document.documentElement.setAttribute("data-color-mode", isUS ? "tw" : "us");
    els.colorModeBtn.textContent = isUS ? "紅漲綠跌" : "美股綠漲";
  });

  els.themeBtn.addEventListener("click", () => {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    document.documentElement.setAttribute("data-theme", isLight ? "dark" : "light");
    els.themeBtn.textContent = isLight ? "日報亮色" : "戰情暗色";
  });

  els.closeToastBtn.addEventListener("click", () => els.statusToast.classList.remove("visible"));

  loadDateList().catch((err) => showToast(`無法載入 ETF 資料：${err.message}`));
})();
