/**
 * 幣門 Crypto War Room 主控台互動腳本
 */

(function () {
  const state = {
    dates: [],
    currentDate: null,
    report: null,
    activeTab: "coins",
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
    fngBadge: document.getElementById("fngBadge"),
    reportDateTag: document.getElementById("reportDateTag"),
    heroHeadline: document.getElementById("heroHeadline"),
    heroSummary: document.getElementById("heroSummary"),
    regimeGaugeMount: document.getElementById("regimeGaugeMount"),
    dimensionList: document.getElementById("dimensionList"),
    generatedAt: document.getElementById("generatedAt"),
    telemetryGrid: document.getElementById("telemetryGrid"),
    radarVerdict: document.getElementById("radarVerdict"),
    radarGrid: document.getElementById("radarGrid"),
    compassMount: document.getElementById("compassMount"),
    compassInspector: document.getElementById("compassInspector"),
    cryptoTabs: document.getElementById("cryptoTabs"),
    cryptoSearch: document.getElementById("cryptoSearch"),
    cryptoTableMount: document.getElementById("cryptoTableMount"),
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
    const idx = await fetchJson(`../data/crypto/index.json?t=${Date.now()}`);
    state.dates = idx.dates || [];
    els.dateSelect.innerHTML = state.dates
      .map((d) => `<option value="${d.date}">${d.date} (BTC ${d.btc_change_pct > 0 ? "+" : ""}${d.btc_change_pct}% · F&G ${d.fng})</option>`)
      .join("");
    const target = selectDate || idx.latest || (state.dates[0] && state.dates[0].date);
    if (target) {
      els.dateSelect.value = target;
      await loadReport(target);
    }
  }

  async function loadReport(dateStr) {
    const report = await fetchJson(`../data/crypto/daily/${encodeURIComponent(dateStr)}.json?t=${Date.now()}`);
    state.currentDate = report.date;
    state.report = report;
    renderAll();
  }

  function renderAll() {
    const r = state.report;
    if (!r) return;

    const reg = r.regime;
    const fng = r.fng;
    els.regimeBadge.textContent = `${reg.label} (${reg.score > 0 ? "+" : ""}${reg.score} / ${reg.max})`;
    els.regimeBadge.className = `badge badge-${reg.tone || "accent"}`;
    els.fngBadge.textContent = `Fear & Greed ${fng.value} (${fng.label})`;
    els.reportDateTag.textContent = `資料基準日 ${r.date}`;
    els.heroHeadline.textContent = reg.headline;
    els.heroSummary.textContent = reg.summary;
    els.generatedAt.textContent = r.generated_at || "";

    window.CryptoWarRoomCharts.renderRegimeGauge(els.regimeGaugeMount, reg);

    els.dimensionList.innerHTML = (reg.dimensions || [])
      .map(
        (d) => `<div class="dim-row">
          <span class="dim-name">${d.name}</span>
          <span class="mono ${toneClass(d.score)}" style="font-weight:700;">${d.score > 0 ? "+" : ""}${d.score} / ${d.max}</span>
          <span class="dim-detail" title="${d.detail}">${d.detail}</span>
        </div>`
      )
      .join("");

    const t = r.telemetry;
    els.telemetryGrid.innerHTML = `
      <div class="telemetry-cell">
        <span class="t-label">比特幣 BTC</span>
        <span class="t-value mono ${toneClass(t.btc.change_24h_pct)}">$${t.btc.close.toLocaleString("en-US")}</span>
        <span class="t-sub mono ${toneClass(t.btc.change_24h_pct)}">${fmtSigned(t.btc.change_24h_pct, 2, "%")} ｜ 7日 ${fmtSigned(t.btc.change_7d_pct, 2, "%")}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">以太幣 ETH</span>
        <span class="t-value mono ${toneClass(t.eth.change_24h_pct)}">$${t.eth.close.toLocaleString("en-US")}</span>
        <span class="t-sub mono">ETH/BTC ${t.eth_btc_ratio} ｜ ${fmtSigned(t.eth.change_24h_pct, 2, "%")}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">Solana SOL</span>
        <span class="t-value mono ${toneClass(t.sol.change_24h_pct)}">$${t.sol.close.toLocaleString("en-US")}</span>
        <span class="t-sub mono ${toneClass(t.sol.change_24h_pct)}">${fmtSigned(t.sol.change_24h_pct, 2, "%")} ｜ RSI ${t.sol.rsi14}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">恐懼與貪婪指數</span>
        <span class="t-value mono text-accent">${fng.value} / 100</span>
        <span class="t-sub">${fng.label} ｜ 近 7 日 ${fng.delta_7d > 0 ? "+" : ""}${fng.delta_7d}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">貝萊德 BTC ETF (IBIT)</span>
        <span class="t-value mono ${t.ibit ? toneClass(t.ibit.change_24h_pct) : ""}">${t.ibit ? "$" + t.ibit.close.toFixed(2) : "--"}</span>
        <span class="t-sub mono">${t.ibit ? fmtSigned(t.ibit.change_24h_pct, 2, "%") + " ｜ MSTR " + (t.mstr ? fmtSigned(t.mstr.change_24h_pct, 2, "%") : "--") : "--"}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">山寨幣漲跌廣度</span>
        <span class="t-value mono">${t.alts_up} 漲 / ${t.alts_total - t.alts_up} 跌</span>
        <span class="t-sub">${r.radar.verdict}</span>
      </div>
    `;

    els.radarVerdict.textContent = r.radar.verdict;
    els.radarGrid.innerHTML = (r.radar.signals || [])
      .map((sig) => {
        const badgeCls = sig.severity === "high" ? "badge-bearish" : sig.severity === "medium" ? "badge-neutral" : "badge-accent";
        const sevLabel = sig.severity === "high" ? "高度警戒" : sig.severity === "medium" ? "重點觀察" : "常態";
        return `
          <div class="radar-item">
            <div class="radar-head">
              <span class="radar-title">${sig.title}</span>
              <span class="badge ${badgeCls}">${sevLabel}</span>
            </div>
            <div class="radar-metric mono">${sig.metric}</div>
            <p class="radar-desc">${sig.interpretation}</p>
          </div>
        `;
      })
      .join("");

    window.CryptoWarRoomCharts.renderCryptoCompass(els.compassMount, els.compassInspector, r.coins || []);
    renderTable();
  }

  function renderTable() {
    const tabs = [
      { id: "coins", label: "主流加密貨幣 (12)" },
      { id: "movers", label: "24H 強弱排行" },
      { id: "wallst", label: "華爾街 ETF / 概念股" },
    ];

    els.cryptoTabs.innerHTML = tabs
      .map(
        (t) =>
          `<button class="tab-btn ${t.id === state.activeTab ? "active" : ""}" data-tab="${t.id}" role="tab" aria-selected="${t.id === state.activeTab}">${t.label}</button>`
      )
      .join("");

    els.cryptoTabs.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.getAttribute("data-tab");
        renderTable();
      });
    });

    const q = state.searchQuery.trim().toLowerCase();
    const match = (x) =>
      !q ||
      x.code.toLowerCase().includes(q) ||
      x.name.toLowerCase().includes(q) ||
      x.category.toLowerCase().includes(q);

    let list = [];
    if (state.activeTab === "coins") list = (state.report.coins || []).filter(match);
    else if (state.activeTab === "movers") list = [...(state.report.coins || [])].sort((a, b) => b.change_24h_pct - a.change_24h_pct).filter(match);
    else list = (state.report.wallst || []).filter(match);

    if (list.length === 0) {
      els.cryptoTableMount.innerHTML = `<div class="text-muted" style="padding:14px 0;font-size:13px;">無符合條件的加密資產。</div>`;
      return;
    }

    els.cryptoTableMount.innerHTML = `
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>代號 / 名稱</th>
              <th>敘事分類</th>
              <th class="num">最新價 (USD)</th>
              <th class="num">24H 漲跌</th>
              <th class="num">近 7 日</th>
              <th class="num">距 20MA</th>
              <th class="num">量能倍數</th>
              <th class="num">RSI14</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                (x) => `<tr>
                  <td><strong class="mono">${x.code}</strong> <span class="text-muted">${x.name}</span></td>
                  <td><span class="tag-pill">${x.category}</span></td>
                  <td class="num mono">$${x.close.toLocaleString("en-US")}</td>
                  <td class="num mono ${toneClass(x.change_24h_pct)}" style="font-weight:700;">${fmtSigned(x.change_24h_pct, 2, "%")}</td>
                  <td class="num mono ${toneClass(x.change_7d_pct)}">${fmtSigned(x.change_7d_pct, 2, "%")}</td>
                  <td class="num mono ${toneClass(x.dist_ma20_pct)}">${fmtSigned(x.dist_ma20_pct, 2, "%")}</td>
                  <td class="num mono ${x.vol_ratio >= 1.5 ? "text-accent" : ""}">${x.vol_ratio.toFixed(2)}x</td>
                  <td class="num mono">${x.rsi14.toFixed(1)}</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  els.dateSelect.addEventListener("change", (e) => {
    loadReport(e.target.value).catch((err) => showToast(`切換日期失敗：${err.message}`));
  });

  els.cryptoSearch.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderTable();
  });

  els.reloadBtn.addEventListener("click", async () => {
    els.reloadBtn.disabled = true;
    els.reloadBtn.textContent = "載入中...";
    try {
      await loadDateList();
      showToast(`已重新載入最新加密貨幣戰情（日期：${state.currentDate}）。`);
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

  loadDateList().catch((err) => showToast(`無法載入加密貨幣資料：${err.message}`));
})();
