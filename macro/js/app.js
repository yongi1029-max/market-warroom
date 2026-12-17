/**
 * 匯債門 FX & Bonds 主控台互動腳本
 */

(function () {
  const state = {
    dates: [],
    currentDate: null,
    report: null,
    activeTab: "fx",
    searchQuery: "",
  };

  const els = {
    dateSelect: document.getElementById("dateSelect"),
    reloadBtn: document.getElementById("reloadBtn"),
    themeBtn: document.getElementById("themeBtn"),
    statusToast: document.getElementById("statusToast"),
    statusToastMsg: document.getElementById("statusToastMsg"),
    closeToastBtn: document.getElementById("closeToastBtn"),
    regimeBadge: document.getElementById("regimeBadge"),
    curveBadge: document.getElementById("curveBadge"),
    reportDateTag: document.getElementById("reportDateTag"),
    heroHeadline: document.getElementById("heroHeadline"),
    heroSummary: document.getElementById("heroSummary"),
    regimeGaugeMount: document.getElementById("regimeGaugeMount"),
    dimensionList: document.getElementById("dimensionList"),
    generatedAt: document.getElementById("generatedAt"),
    telemetryGrid: document.getElementById("telemetryGrid"),
    spreadMeta: document.getElementById("spreadMeta"),
    curveMount: document.getElementById("curveMount"),
    curveSummary: document.getElementById("curveSummary"),
    radarVerdict: document.getElementById("radarVerdict"),
    radarGrid: document.getElementById("radarGrid"),
    macroTabs: document.getElementById("macroTabs"),
    macroSearch: document.getElementById("macroSearch"),
    macroTableMount: document.getElementById("macroTableMount"),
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
    const idx = await fetchJson(`../data/macro/index.json?t=${Date.now()}`);
    state.dates = idx.dates || [];
    els.dateSelect.innerHTML = state.dates
      .map((d) => `<option value="${d.date}">${d.date} (10Y ${d.us10y}% · TWD ${d.usdtwd})</option>`)
      .join("");
    const target = selectDate || idx.latest || (state.dates[0] && state.dates[0].date);
    if (target) {
      els.dateSelect.value = target;
      await loadReport(target);
    }
  }

  async function loadReport(dateStr) {
    const report = await fetchJson(`../data/macro/daily/${encodeURIComponent(dateStr)}.json?t=${Date.now()}`);
    state.currentDate = report.date;
    state.report = report;
    renderAll();
  }

  function renderAll() {
    const r = state.report;
    if (!r) return;

    const reg = r.regime;
    els.regimeBadge.textContent = `${reg.label} (${reg.score > 0 ? "+" : ""}${reg.score} / ${reg.max})`;
    els.regimeBadge.className = `badge badge-${reg.tone || "accent"}`;
    els.curveBadge.textContent = r.yield_curve.status;
    els.reportDateTag.textContent = `資料基準日 ${r.date}`;
    els.heroHeadline.textContent = reg.headline;
    els.heroSummary.textContent = reg.summary;
    els.generatedAt.textContent = r.generated_at || "";

    window.MacroWarRoomCharts.renderRegimeGauge(els.regimeGaugeMount, reg);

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
        <span class="t-label">美國 10 年期公債 US10Y</span>
        <span class="t-value mono">${t.us10y ? t.us10y.close.toFixed(3) + "%" : "--"}</span>
        <span class="t-sub mono ${t.us10y ? toneClass(t.us10y.diff_bp) : ""}">${t.us10y ? fmtSigned(t.us10y.diff_bp, 1, " bp") + " ｜ 20日前 " + t.us10y.val_20d_ago.toFixed(2) + "%" : "--"}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">美元指數 DXY</span>
        <span class="t-value mono">${t.dxy ? t.dxy.close.toFixed(2) : "--"}</span>
        <span class="t-sub mono ${t.dxy ? toneClass(t.dxy.change_1d_pct) : ""}">${t.dxy ? fmtSigned(t.dxy.change_1d_pct, 2, "%") + " ｜ 5日 " + fmtSigned(t.dxy.change_5d_pct, 2, "%") : "--"}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">美元兌台幣 USD/TWD</span>
        <span class="t-value mono">${t.usdtwd ? t.usdtwd.close.toFixed(3) : "--"}</span>
        <span class="t-sub mono ${t.usdtwd ? toneClass(t.usdtwd.change_1d_pct) : ""}">${t.usdtwd ? fmtSigned(t.usdtwd.change_1d_pct, 2, "%") + " ｜ 5日 " + fmtSigned(t.usdtwd.change_5d_pct, 2, "%") : "--"}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">美元兌日圓 USD/JPY</span>
        <span class="t-value mono">${t.usdjpy ? t.usdjpy.close.toFixed(2) : "--"}</span>
        <span class="t-sub mono ${t.usdjpy ? toneClass(t.usdjpy.change_1d_pct) : ""}">${t.usdjpy ? fmtSigned(t.usdjpy.change_1d_pct, 2, "%") + " ｜ 5日 " + fmtSigned(t.usdjpy.change_5d_pct, 2, "%") : "--"}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">黃金期貨 GOLD</span>
        <span class="t-value mono">${t.gold ? "$" + t.gold.close.toLocaleString("en-US") : "--"}</span>
        <span class="t-sub mono ${t.gold ? toneClass(t.gold.change_1d_pct) : ""}">${t.gold ? fmtSigned(t.gold.change_1d_pct, 2, "%") : "--"}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">WTI 原油期貨</span>
        <span class="t-value mono">${t.wti ? "$" + t.wti.close.toFixed(2) : "--"}</span>
        <span class="t-sub mono ${t.wti ? toneClass(t.wti.change_1d_pct) : ""}">${t.wti ? fmtSigned(t.wti.change_1d_pct, 2, "%") : "--"}</span>
      </div>
    `;

    els.spreadMeta.textContent = `10Y−3M 利差 ${fmtSigned(r.yield_curve.spread_10_3m_bp, 1, " bp")}`;
    window.MacroWarRoomCharts.renderYieldCurve(els.curveMount, els.curveSummary, r.yield_curve);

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

    renderTable();
  }

  function renderTable() {
    const tabs = [
      { id: "fx", label: "主要外匯匯率 (7)" },
      { id: "bonds", label: "美國公債殖利率 (4)" },
      { id: "commodities", label: "債市與商品對照 (3)" },
    ];

    els.macroTabs.innerHTML = tabs
      .map(
        (t) =>
          `<button class="tab-btn ${t.id === state.activeTab ? "active" : ""}" data-tab="${t.id}" role="tab" aria-selected="${t.id === state.activeTab}">${t.label}</button>`
      )
      .join("");

    els.macroTabs.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeTab = btn.getAttribute("data-tab");
        renderTable();
      });
    });

    const q = state.searchQuery.trim().toLowerCase();
    const list = (state.report[state.activeTab] || []).filter(
      (x) => !q || x.code.toLowerCase().includes(q) || x.name.toLowerCase().includes(q) || x.tag.toLowerCase().includes(q)
    );

    if (list.length === 0) {
      els.macroTableMount.innerHTML = `<div class="text-muted" style="padding:14px 0;font-size:13px;">無符合條件的標的。</div>`;
      return;
    }

    const isBond = state.activeTab === "bonds";
    els.macroTableMount.innerHTML = `
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>代號 / 名稱</th>
              <th>宏觀角色</th>
              <th class="num">${isBond ? "最新殖利率" : "最新報價"}</th>
              <th class="num">${isBond ? "單日變動 (bp)" : "單日漲跌"}</th>
              <th class="num">近 5 日</th>
              <th class="num">近 20 日</th>
              <th class="num">距 20MA</th>
              <th class="num">RSI14</th>
            </tr>
          </thead>
          <tbody>
            ${list
              .map(
                (x) => `<tr>
                  <td><strong class="mono">${x.code}</strong> <span class="text-muted">${x.name}</span></td>
                  <td><span class="tag-pill">${x.tag}</span></td>
                  <td class="num mono">${isBond ? x.close.toFixed(3) + "%" : x.close.toLocaleString("en-US")}</td>
                  <td class="num mono ${toneClass(isBond ? x.diff_bp : x.change_1d_pct)}" style="font-weight:700;">${isBond ? fmtSigned(x.diff_bp, 1, " bp") : fmtSigned(x.change_1d_pct, 2, "%")}</td>
                  <td class="num mono ${toneClass(x.change_5d_pct)}">${fmtSigned(x.change_5d_pct, 2, "%")}</td>
                  <td class="num mono ${toneClass(x.change_20d_pct)}">${fmtSigned(x.change_20d_pct, 2, "%")}</td>
                  <td class="num mono ${toneClass(x.dist_ma20_pct)}">${fmtSigned(x.dist_ma20_pct, 2, "%")}</td>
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

  els.macroSearch.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderTable();
  });

  els.reloadBtn.addEventListener("click", async () => {
    els.reloadBtn.disabled = true;
    els.reloadBtn.textContent = "載入中...";
    try {
      await loadDateList();
      showToast(`已重新載入最新匯債宏觀資料（日期：${state.currentDate}）。`);
    } catch (err) {
      showToast(`重新載入失敗：${err.message}`);
    } finally {
      els.reloadBtn.disabled = false;
      els.reloadBtn.textContent = "重新整理資料";
    }
  });

  els.themeBtn.addEventListener("click", () => {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    document.documentElement.setAttribute("data-theme", isLight ? "dark" : "light");
    els.themeBtn.textContent = isLight ? "日報亮色" : "戰情暗色";
  });

  els.closeToastBtn.addEventListener("click", () => els.statusToast.classList.remove("visible"));

  loadDateList().catch((err) => showToast(`無法載入匯債資料：${err.message}`));
})();
