/**
 * 美股盤門 US Market War Room 主控台互動腳本
 */

(function () {
  const state = {
    dates: [],
    currentDate: null,
    report: null,
    activePillarIdx: 0,
    activeStockTab: "all",
    searchQuery: "",
  };

  const els = {
    dateSelect: document.getElementById("dateSelect"),
    refreshBtn: document.getElementById("refreshBtn"),
    reloadBtn: document.getElementById("reloadBtn"),
    exportBtn: document.getElementById("exportBtn"),
    colorModeBtn: document.getElementById("colorModeBtn"),
    themeBtn: document.getElementById("themeBtn"),
    statusToast: document.getElementById("statusToast"),
    statusToastMsg: document.getElementById("statusToastMsg"),
    closeToastBtn: document.getElementById("closeToastBtn"),
    regimeBadge: document.getElementById("regimeBadge"),
    twLinkBadge: document.getElementById("twLinkBadge"),
    reportDateTag: document.getElementById("reportDateTag"),
    heroHeadline: document.getElementById("heroHeadline"),
    heroSummary: document.getElementById("heroSummary"),
    regimeGaugeMount: document.getElementById("regimeGaugeMount"),
    regimeDrivers: document.getElementById("regimeDrivers"),
    dimensionList: document.getElementById("dimensionList"),
    generatedAt: document.getElementById("generatedAt"),
    telemetryGrid: document.getElementById("telemetryGrid"),
    spotlightSection: document.getElementById("spotlightSection"),
    spotlightContent: document.getElementById("spotlightContent"),
    divergenceVerdict: document.getElementById("divergenceVerdict"),
    radarGrid: document.getElementById("radarGrid"),
    sectorSummary: document.getElementById("sectorSummary"),
    compassMount: document.getElementById("compassMount"),
    compassInspector: document.getElementById("compassInspector"),
    pillarTabs: document.getElementById("pillarTabs"),
    pillarBody: document.getElementById("pillarBody"),
    keyLevelsList: document.getElementById("keyLevelsList"),
    nextSessionTag: document.getElementById("nextSessionTag"),
    scenarioStack: document.getElementById("scenarioStack"),
    stockTabs: document.getElementById("stockTabs"),
    stockSearch: document.getElementById("stockSearch"),
    stockTableMount: document.getElementById("stockTableMount"),
    exportModal: document.getElementById("exportModal"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    briefTextarea: document.getElementById("briefTextarea"),
    copyBriefBtn: document.getElementById("copyBriefBtn"),
    downloadBriefBtn: document.getElementById("downloadBriefBtn"),
  };

  function showToast(msg) {
    els.statusToastMsg.textContent = msg;
    els.statusToast.classList.add("visible");
  }

  function hideToast() {
    els.statusToast.classList.remove("visible");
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

  async function fetchJson(url, opts) {
    const res = await fetch(url, opts);
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const err = await res.json();
        detail = err.error || detail;
      } catch (_) {}
      throw new Error(detail);
    }
    return res.json();
  }

  async function loadDateList(selectDate) {
    const idx = await fetchJson(`../data/us/index.json?t=${Date.now()}`, { cache: "no-store" });
    state.dates = idx.dates || [];
    els.dateSelect.innerHTML = state.dates
      .map(
        (d) =>
          `<option value="${d.date}">${d.date} (SPX ${d.change_pct > 0 ? "+" : ""}${d.change_pct}% · ${d.label})</option>`
      )
      .join("");
    const target = selectDate || idx.latest || (state.dates[0] && state.dates[0].date);
    if (target) {
      els.dateSelect.value = target;
      await loadReport(target);
    }
  }

  async function loadReport(dateStr) {
    const report = await fetchJson(`../data/us/daily/${encodeURIComponent(dateStr)}.json?t=${Date.now()}`, { cache: "no-store" });
    state.currentDate = report.date;
    state.report = report;
    state.activePillarIdx = 0;
    renderAll();
  }

  function renderAll() {
    const r = state.report;
    if (!r) return;

    const reg = r.market_regime;
    els.regimeBadge.textContent = `${reg.label} (${reg.score > 0 ? "+" : ""}${reg.score} / ${reg.max})`;
    els.regimeBadge.className = `badge badge-${reg.tone || "neutral"}`;
    els.twLinkBadge.textContent = reg.tw_link_verdict || "";
    els.reportDateTag.textContent = `美東交易日 ${r.date}`;
    els.heroHeadline.textContent = reg.headline;
    els.heroSummary.textContent = reg.summary;
    els.generatedAt.textContent = r.generated_at || "";

    window.USWarRoomCharts.renderRegimeGauge(els.regimeGaugeMount, reg);
    els.regimeDrivers.textContent = (reg.primary_drivers || []).join(" / ");

    els.dimensionList.innerHTML = (reg.dimensions || [])
      .map((d) => {
        const cls = toneClass(d.score);
        return `
          <div class="dim-row">
            <span class="dim-name">${d.name}</span>
            <span class="mono ${cls}" style="font-weight:700;">${d.score > 0 ? "+" : ""}${d.score} / ${d.max}</span>
            <span class="dim-detail" title="${d.detail}">${d.detail}</span>
          </div>
        `;
      })
      .join("");

    // 四大指數與總經 6 格遙測
    const { spx, ndx, dji, sox, rut, macro } = r.indices;
    const vix = macro.vix;
    const tnx = macro.tnx;
    const dxy = macro.dxy;
    const tsm = macro.tsm;

    els.telemetryGrid.innerHTML = `
      <div class="telemetry-cell">
        <span class="t-label">標普 500 S&amp;P 500</span>
        <span class="t-value mono ${toneClass(spx.change_pct)}">${spx.close.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
        <span class="t-sub mono ${toneClass(spx.change_pct)}">${fmtSigned(spx.change, 2)} (${fmtSigned(spx.change_pct, 2, "%")})</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">那斯達克 100 NDX</span>
        <span class="t-value mono ${toneClass(ndx.change_pct)}">${ndx.close.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
        <span class="t-sub mono ${toneClass(ndx.change_pct)}">${fmtSigned(ndx.change, 2)} (${fmtSigned(ndx.change_pct, 2, "%")})</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">費城半導體 SOX</span>
        <span class="t-value mono ${toneClass(sox.change_pct)}">${sox.close.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
        <span class="t-sub mono ${toneClass(sox.change_pct)}">${fmtSigned(sox.change_pct, 2, "%")} ｜ 5日 ${fmtSigned(sox.change_5d_pct, 2, "%")}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">台積電 ADR (TSM)</span>
        <span class="t-value mono ${tsm ? toneClass(tsm.change_pct) : ""}">${tsm ? "$" + tsm.close.toFixed(2) : "--"}</span>
        <span class="t-sub mono ${tsm ? toneClass(tsm.change_pct) : ""}">${tsm ? fmtSigned(tsm.change_pct, 2, "%") + " ｜ 量比 " + tsm.vol_ratio.toFixed(2) + "x" : "--"}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">道瓊 / 羅素 2000</span>
        <span class="t-value mono ${toneClass(dji.change_pct)}" style="font-size:17px;">${dji.close.toLocaleString("en-US", { maximumFractionDigits: 0 })} (${fmtSigned(dji.change_pct, 2, "%")})</span>
        <span class="t-sub mono">羅素 2000：${fmtSigned(rut.change_pct, 2, "%")}</span>
      </div>
      <div class="telemetry-cell">
        <span class="t-label">VIX / 美債 10Y / DXY</span>
        <span class="t-value mono" style="font-size:17px;">VIX ${vix ? vix.close.toFixed(2) : "--"}</span>
        <span class="t-sub mono">10Y ${tnx ? tnx.close.toFixed(2) + "%" : "--"} ｜ DXY ${dxy ? dxy.close.toFixed(2) : "--"}</span>
      </div>
    `;

    // 量能焦點快訊
    if (r.spotlight_alert) {
      const sp = r.spotlight_alert;
      els.spotlightSection.style.display = "block";
      els.spotlightContent.innerHTML = `
        <div>
          <strong>焦點量能異動｜${sp.name}（${sp.symbol}）</strong>
          <span> 成交量達 20 日均量 <strong class="mono">${sp.vol_ratio.toFixed(2)} 倍</strong>，單日漲跌 <strong class="mono ${toneClass(sp.change_pct)}">${fmtSigned(sp.change_pct, 2, "%")}</strong></span>
        </div>
        <span class="text-muted" style="font-size:12px;">${sp.note}</span>
      `;
    } else {
      els.spotlightSection.style.display = "none";
    }

    // 跨資產背離雷達
    els.divergenceVerdict.textContent = r.divergence_radar.verdict;
    els.radarGrid.innerHTML = (r.divergence_radar.signals || [])
      .map((sig) => {
        const badgeCls =
          sig.severity === "high" ? "badge-bearish" : sig.severity === "medium" ? "badge-neutral" : "badge-accent";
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

    // 板塊羅盤
    els.sectorSummary.textContent = r.sectors.summary || "";
    window.USWarRoomCharts.renderSectorCompass(els.compassMount, els.compassInspector, r.sectors.items || []);

    renderPillars();
    renderPlaybook();
    renderStocks();
  }

  function renderPillars() {
    const pillars = state.report.pillars || [];
    els.pillarTabs.innerHTML = pillars
      .map(
        (p, idx) =>
          `<button class="tab-btn ${idx === state.activePillarIdx ? "active" : ""}" data-pidx="${idx}" role="tab" aria-selected="${idx === state.activePillarIdx}">${p.tag}</button>`
      )
      .join("");

    els.pillarTabs.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activePillarIdx = Number(btn.getAttribute("data-pidx"));
        renderPillars();
      });
    });

    const cur = pillars[state.activePillarIdx];
    if (cur) {
      els.pillarBody.innerHTML = `
        <div style="margin-bottom:10px;"><span class="badge badge-accent">${cur.badge}</span></div>
        <ul class="pillar-list">
          ${cur.points.map((pt) => `<li>${pt}</li>`).join("")}
        </ul>
      `;
    }

    const levels = (state.report.playbook && state.report.playbook.key_levels) || [];
    els.keyLevelsList.innerHTML =
      `<div style="font-size:13px;font-weight:700;margin-bottom:4px;">關鍵價位階梯</div>` +
      levels
        .map((lv) => {
          const isCur = lv.type === "current";
          const valCls =
            lv.type === "resistance" ? "text-up" : lv.type === "support" ? "text-down" : "text-accent";
          return `
            <div class="level-row ${isCur ? "is-current" : ""}">
              <span>${lv.label}</span>
              <span class="mono ${valCls}" style="font-weight:700;">${lv.value.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
              <span class="text-muted" style="font-size:12px;">${lv.note}</span>
            </div>
          `;
        })
        .join("");
  }

  function renderPlaybook() {
    const pb = state.report.playbook;
    if (!pb) return;
    els.nextSessionTag.textContent = pb.next_session || "";
    els.scenarioStack.innerHTML = (pb.scenarios || [])
      .map(
        (sc) => `
          <div class="scenario-item tone-${sc.tone || "neutral"}">
            <h4 class="scenario-title">${sc.name}</h4>
            <p class="scenario-line"><strong>觸發條件：</strong>${sc.condition}</p>
            <p class="scenario-line"><strong>應對策略：</strong>${sc.action}</p>
          </div>
        `
      )
      .join("");
  }

  function renderStocks() {
    const tabs = [
      { id: "all", label: "全部焦點股 (14)" },
      { id: "gainers", label: "強勢領漲" },
      { id: "losers", label: "弱勢領跌" },
      { id: "high_vol", label: "爆量異動" },
    ];

    els.stockTabs.innerHTML = tabs
      .map(
        (t) =>
          `<button class="tab-btn ${t.id === state.activeStockTab ? "active" : ""}" data-stab="${t.id}" role="tab" aria-selected="${t.id === state.activeStockTab}">${t.label}</button>`
      )
      .join("");

    els.stockTabs.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeStockTab = btn.getAttribute("data-stab");
        renderStocks();
      });
    });

    const list = (state.report.stocks && state.report.stocks[state.activeStockTab]) || [];
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = list.filter(
      (s) =>
        !q ||
        s.symbol.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.tag.toLowerCase().includes(q)
    );

    if (filtered.length === 0) {
      els.stockTableMount.innerHTML = `<div class="text-muted" style="padding:14px 0;font-size:13px;">無符合條件的美股個股。</div>`;
      return;
    }

    els.stockTableMount.innerHTML = `
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>代號 / 名稱</th>
              <th>主軸分類</th>
              <th class="num">收盤價 (USD)</th>
              <th class="num">單日漲跌</th>
              <th class="num">近 5 日</th>
              <th class="num">量能倍數</th>
              <th class="num">距 20MA</th>
              <th class="num">RSI14</th>
            </tr>
          </thead>
          <tbody>
            ${filtered
              .map(
                (s) => `
                  <tr>
                    <td><strong class="mono">${s.symbol}</strong> <span class="text-muted">${s.name}</span></td>
                    <td><span class="tag-pill">${s.tag}</span></td>
                    <td class="num mono">$${s.close.toFixed(2)}</td>
                    <td class="num mono ${toneClass(s.change_pct)}" style="font-weight:700;">${fmtSigned(s.change_pct, 2, "%")}</td>
                    <td class="num mono ${toneClass(s.change_5d_pct)}">${fmtSigned(s.change_5d_pct, 2, "%")}</td>
                    <td class="num mono ${s.vol_ratio >= 1.5 ? "text-gold" : ""}">${s.vol_ratio.toFixed(2)}x</td>
                    <td class="num mono ${toneClass(s.dist_ma20_pct)}">${fmtSigned(s.dist_ma20_pct, 2, "%")}</td>
                    <td class="num mono">${s.rsi14.toFixed(1)}</td>
                  </tr>
                `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  function buildNewsletterMarkdown() {
    const r = state.report;
    if (!r) return "";
    const { spx, ndx, dji, sox, macro } = r.indices;
    const reg = r.market_regime;
    const tsm = macro.tsm;
    return [
      `# 美股盤門 US Market War Room｜盤後解盤早報（${r.date}）`,
      ``,
      `## 一、今日美股定調與台股風向`,
      `- 環境分數：${reg.score > 0 ? "+" : ""}${reg.score} / ${reg.max}（${reg.label}）`,
      `- 台股連動風向：${reg.tw_link_verdict}（SOX ${fmtSigned(sox.change_pct, 2, "%")} / TSM ADR ${tsm ? fmtSigned(tsm.change_pct, 2, "%") : "--"}）`,
      `- 四大指數：S&P 500 ${spx.close.toFixed(2)}（${fmtSigned(spx.change_pct, 2, "%")}）、NDX ${ndx.close.toFixed(2)}（${fmtSigned(ndx.change_pct, 2, "%")}）、道瓊 ${dji.close.toFixed(0)}（${fmtSigned(dji.change_pct, 2, "%")}）、費半 ${sox.close.toFixed(2)}（${fmtSigned(sox.change_pct, 2, "%")}）`,
      ``,
      `> ${reg.summary}`,
      ``,
      `## 二、跨資產背離雷達`,
      ...(r.divergence_radar.signals || []).map((s) => `- **${s.title}**（${s.metric}）：${s.interpretation}`),
      ``,
      `## 三、下一個交易日戰術劇本`,
      ...(r.playbook.scenarios || []).map((sc) => `- **${sc.name}**\n  - 條件：${sc.condition}\n  - 應對：${sc.action}`),
    ].join("\n");
  }

  els.dateSelect.addEventListener("change", (e) => {
    loadReport(e.target.value).catch((err) => showToast(`切換日期失敗：${err.message}`));
  });

  els.stockSearch.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderStocks();
  });

  if (els.reloadBtn) {
    els.reloadBtn.addEventListener("click", async () => {
      els.reloadBtn.disabled = true;
      els.reloadBtn.textContent = "載入中...";
      try {
        await loadDateList();
        showToast(`已重新載入最新美股盤後資料（最新交易日：${state.currentDate}）。若需立即觸發雲端重抓，請點擊「雲端排程」。`);
      } catch (err) {
        showToast(`重新載入失敗：${err.message}`);
      } finally {
        els.reloadBtn.disabled = false;
        els.reloadBtn.textContent = "重新整理資料";
      }
    });
  }

  if (els.refreshBtn) els.refreshBtn.addEventListener("click", async () => {
    els.refreshBtn.disabled = true;
    els.refreshBtn.querySelector("span").textContent = "同步中...";
    showToast("正在從 Yahoo Finance 同步最新美股四大指數、總經與 12 大板塊...");
    try {
      const res = await fetchJson("/api/refresh", { method: "POST" });
      showToast(res.message || "美股盤後同步完成！");
      await loadDateList(res.date);
    } catch (err) {
      showToast(`同步失敗：${err.message}`);
    } finally {
      els.refreshBtn.disabled = false;
      els.refreshBtn.querySelector("span").textContent = "同步最新美股";
    }
  });

  els.exportBtn.addEventListener("click", () => {
    els.briefTextarea.value = buildNewsletterMarkdown();
    els.exportModal.classList.add("open");
  });

  els.closeModalBtn.addEventListener("click", () => els.exportModal.classList.remove("open"));
  els.exportModal.addEventListener("click", (e) => {
    if (e.target === els.exportModal) els.exportModal.classList.remove("open");
  });

  els.copyBriefBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(els.briefTextarea.value);
      showToast("已複製美股盤門早報全文！");
    } catch (_) {
      els.briefTextarea.select();
      document.execCommand("copy");
      showToast("已複製早報全文。");
    }
  });

  els.downloadBriefBtn.addEventListener("click", () => {
    const blob = new Blob([els.briefTextarea.value], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `美股盤門早報_${state.currentDate || "report"}.md`;
    a.click();
    URL.revokeObjectURL(url);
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

  els.closeToastBtn.addEventListener("click", hideToast);

  loadDateList().catch((err) => showToast(`無法載入美股資料：${err.message}`));
})();
