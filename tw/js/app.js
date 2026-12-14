/**
 * 盤門 TAIEX War Room 主控台互動腳本
 */

(function () {
  const state = {
    dates: [],
    currentDate: null,
    report: null,
    activePillarIdx: 0,
    activeChipTab: "foreign",
    searchQuery: "",
  };

  const els = {
    dateSelect: document.getElementById("dateSelect"),
    refreshBtn: document.getElementById("refreshBtn"),
    reloadBtn: document.getElementById("reloadBtn"),
    exportBtn: document.getElementById("exportBtn"),
    themeBtn: document.getElementById("themeBtn"),
    statusToast: document.getElementById("statusToast"),
    statusToastMsg: document.getElementById("statusToastMsg"),
    closeToastBtn: document.getElementById("closeToastBtn"),
    headerMeta: document.getElementById("headerMeta"),
    regimeBadge: document.getElementById("regimeBadge"),
    reportDateTag: document.getElementById("reportDateTag"),
    sourceTag: document.getElementById("sourceTag"),
    heroHeadline: document.getElementById("heroHeadline"),
    heroSummary: document.getElementById("heroSummary"),
    regimeGaugeMount: document.getElementById("regimeGaugeMount"),
    regimeDrivers: document.getElementById("regimeDrivers"),
    dimensionList: document.getElementById("dimensionList"),
    generatedAt: document.getElementById("generatedAt"),
    telemetryGrid: document.getElementById("telemetryGrid"),
    dayTradeSection: document.getElementById("dayTradeSection"),
    dayTradeContent: document.getElementById("dayTradeContent"),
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
    eventsList: document.getElementById("eventsList"),
    crossSummaryMeta: document.getElementById("crossSummaryMeta"),
    chipTabs: document.getElementById("chipTabs"),
    stockSearch: document.getElementById("stockSearch"),
    chipTableMount: document.getElementById("chipTableMount"),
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
    return `${sign}${n.toLocaleString("zh-TW", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${suffix}`;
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
    const idx = await fetchJson(`../data/tw/index.json?t=${Date.now()}`, { cache: "no-store" });
    state.dates = idx.dates || [];
    els.dateSelect.innerHTML = state.dates
      .map(
        (d) =>
          `<option value="${d.date}">${d.date} (${d.change_pct > 0 ? "+" : ""}${d.change_pct}% · ${d.label})</option>`
      )
      .join("");
    const target = selectDate || idx.latest || (state.dates[0] && state.dates[0].date);
    if (target) {
      els.dateSelect.value = target;
      await loadReport(target);
    }
  }

  async function loadReport(dateStr) {
    const report = await fetchJson(`../data/tw/daily/${encodeURIComponent(dateStr)}.json?t=${Date.now()}`, { cache: "no-store" });
    state.currentDate = report.date;
    state.report = report;
    state.activePillarIdx = 0;
    renderAll();
  }

  function renderAll() {
    const r = state.report;
    if (!r) return;

    // 1. Hero 與溫度計
    const reg = r.market_regime;
    els.regimeBadge.textContent = `${reg.label} (${reg.score > 0 ? "+" : ""}${reg.score} / ${reg.max})`;
    els.regimeBadge.className = `badge badge-${reg.tone || "neutral"}`;
    els.reportDateTag.textContent = `資料基準日 ${r.date}`;
    els.sourceTag.textContent = r.source_note || "";
    els.heroHeadline.textContent = reg.headline;
    els.heroSummary.textContent = reg.summary;
    els.generatedAt.textContent = r.generated_at || "";

    window.WarRoomCharts.renderRegimeGauge(els.regimeGaugeMount, reg);
    els.regimeDrivers.textContent = (reg.primary_drivers || []).slice(0, 2).join(" / ");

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

    // 2. 右側核心遙測格線
    const tx = r.indices.taiex;
    const otc = r.indices.otc;
    const br = r.indices.breadth;
    const gl = r.indices.global;
    const inst = r.institutional;
    const fo = r.futures_options;

    els.telemetryGrid.innerHTML = `
      <div class="telemetry-cell span-2">
        <span class="t-label">加權指數 TAIEX</span>
        <div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;">
          <span class="t-value mono ${toneClass(tx.change_points)}">${tx.close.toLocaleString("zh-TW", { minimumFractionDigits: 2 })}</span>
          <span class="mono ${toneClass(tx.change_points)}" style="font-size:14px;font-weight:600;">${fmtSigned(tx.change_points, 2)} (${fmtSigned(tx.change_pct, 2, "%")})</span>
        </div>
        <span class="t-sub">櫃買 ${fmtSigned(otc.change_pct, 2, "%")} ｜ 上漲 ${br.advancers} 家 / 下跌 ${br.decliners} 家</span>
      </div>

      <div class="telemetry-cell">
        <span class="t-label">成交金額 / 量能比</span>
        <span class="t-value mono">${tx.volume_billion.toLocaleString("zh-TW", { maximumFractionDigits: 0 })} 億</span>
        <span class="t-sub">20 日均量 ${tx.volume_ratio.toFixed(2)} 倍（RSI ${tx.rsi14}）</span>
      </div>

      <div class="telemetry-cell">
        <span class="t-label">三大法人合計</span>
        <span class="t-value mono ${toneClass(inst.total_billion)}">${fmtSigned(inst.total_billion, 1, " 億")}</span>
        <span class="t-sub">外資 ${fmtSigned(inst.foreign_billion, 1)} / 投信 ${fmtSigned(inst.trust_billion, 1)}</span>
      </div>

      <div class="telemetry-cell">
        <span class="t-label">外資台指期未平倉</span>
        <span class="t-value mono ${toneClass(fo.foreign_tx_oi)}">${fo.foreign_tx_oi ? fo.foreign_tx_oi.toLocaleString("zh-TW") + " 口" : "盤後待補"}</span>
        <span class="t-sub">${fo.foreign_tx_oi ? `單日 ${fmtSigned(fo.foreign_tx_oi_change, 0, " 口")} ｜ PCR ${fo.pcr_pct}%` : "現貨同步模式"}</span>
      </div>

      <div class="telemetry-cell">
        <span class="t-label">國際風險與散戶情緒</span>
        <span class="t-value mono">VIX ${gl.vix ? gl.vix.toFixed(2) : "--"}</span>
        <span class="t-sub">SOX ${fmtSigned(gl.sox_change_pct, 2, "%")}${fo.tmf_retail_ratio_pct ? ` ｜ 微台 ${fo.tmf_retail_ratio_pct}%` : ""}</span>
      </div>
    `;

    // 3. 當沖異常橫幅
    if (r.day_trading_alert) {
      const dt = r.day_trading_alert;
      els.dayTradeSection.style.display = "block";
      els.dayTradeContent.innerHTML = `
        <div>
          <strong>當沖異常快訊：${dt.name}（${dt.code}）</strong>
          <span> 當沖佔比由 ${dt.prev_ratio_pct}% 跳升至 <strong class="mono">${dt.curr_ratio_pct}%</strong>（+${dt.jump_pp} 個百分點）</span>
        </div>
        <span class="text-muted" style="font-size:12px;">${dt.note}</span>
      `;
    } else {
      els.dayTradeSection.style.display = "none";
    }

    // 4. 背離偵測雷達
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

    // 5. 產業資金羅盤
    els.sectorSummary.textContent = r.sectors.summary || "";
    window.WarRoomCharts.renderSectorCompass(els.compassMount, els.compassInspector, r.sectors.items || []);

    // 6. 四段結構解盤與關鍵價位
    renderPillars();
    renderPlaybook();

    // 7. 籌碼主力追蹤中心
    renderChipCenter();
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
              <span class="mono ${valCls}" style="font-weight:700;">${lv.value.toLocaleString("zh-TW", { minimumFractionDigits: 2 })}</span>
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

    els.eventsList.innerHTML = (pb.events || [])
      .map(
        (ev) => `
          <div style="display:flex;justify-content:space-between;gap:12px;padding:8px 10px;background:var(--bg-subtle);border-radius:var(--radius-sm);flex-wrap:wrap;">
            <div>
              <strong class="mono text-accent">${ev.date}</strong>
              <span style="margin-left:8px;font-weight:600;">${ev.title}</span>
              <div class="text-muted" style="font-size:12px;margin-top:2px;">${ev.detail}</div>
            </div>
            <span class="badge badge-neutral" style="align-self:flex-start;">影響度 ${ev.impact}</span>
          </div>
        `
      )
      .join("");
  }

  function getCrossMap() {
    const inst = state.report.institutional;
    const fBuy = new Set((inst.foreign_buy_top10 || []).map((x) => x.code));
    const fSell = new Set((inst.foreign_sell_top10 || []).map((x) => x.code));
    const tBuy = new Set((inst.trust_buy_top10 || []).map((x) => x.code));
    const tSell = new Set((inst.trust_sell_top10 || []).map((x) => x.code));

    const conflict = new Set();
    fSell.forEach((c) => {
      if (tBuy.has(c)) conflict.add(c);
    });
    fBuy.forEach((c) => {
      if (tSell.has(c)) conflict.add(c);
    });
    return { conflict, fBuy, fSell, tBuy, tSell };
  }

  function renderChipCenter() {
    const tabs = [
      { id: "foreign", label: "外資買賣超" },
      { id: "trust", label: "投信買賣超" },
      { id: "gov", label: "八大官股護盤" },
      { id: "etf", label: "主動式 ETF 動向" },
      { id: "watchlist", label: "AI 研究觀察名單" },
    ];

    const cross = getCrossMap();
    els.crossSummaryMeta.textContent =
      cross.conflict.size > 0
        ? `偵測到 ${cross.conflict.size} 檔土洋對作標的`
        : "即時比對外資、投信與主動 ETF";

    els.chipTabs.innerHTML = tabs
      .map(
        (t) =>
          `<button class="tab-btn ${t.id === state.activeChipTab ? "active" : ""}" data-ctab="${t.id}" role="tab" aria-selected="${t.id === state.activeChipTab}">${t.label}</button>`
      )
      .join("");

    els.chipTabs.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeChipTab = btn.getAttribute("data-ctab");
        renderChipCenter();
      });
    });

    const q = state.searchQuery.trim().toLowerCase();
    const match = (item) =>
      !q ||
      String(item.code || "").toLowerCase().includes(q) ||
      String(item.name || "").toLowerCase().includes(q) ||
      String(item.sector || "").toLowerCase().includes(q);

    const inst = state.report.institutional;

    function buildLotsTable(title, rows, isBuy) {
      const filtered = (rows || []).filter(match);
      if (filtered.length === 0) {
        return `<div><div style="font-size:13px;font-weight:700;margin-bottom:8px;">${title}</div><div class="text-muted" style="font-size:13px;padding:14px 0;">無符合條件的資料</div></div>`;
      }
      return `
        <div class="data-table-wrap">
          <div style="font-size:13px;font-weight:700;margin-bottom:8px;">${title}</div>
          <table class="data-table">
            <thead>
              <tr>
                <th>代號 / 名稱</th>
                <th class="num">買賣超（張）</th>
                <th class="num">漲跌幅</th>
              </tr>
            </thead>
            <tbody>
              ${filtered
                .map((row) => {
                  const tag = cross.conflict.has(row.code)
                    ? `<span class="cross-tag">土洋對作</span>`
                    : "";
                  const lotCls = isBuy ? "text-up" : "text-down";
                  return `
                    <tr>
                      <td><span class="mono text-muted">${row.code}</span> ${row.name}${tag}</td>
                      <td class="num mono ${lotCls}" style="font-weight:600;">${row.lots > 0 ? "+" : ""}${row.lots.toLocaleString("zh-TW")}</td>
                      <td class="num mono ${toneClass(row.change_pct)}">${row.change_pct ? fmtSigned(row.change_pct, 2, "%") : "--"}</td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    if (state.activeChipTab === "foreign") {
      els.chipTableMount.innerHTML = `<div class="tables-two-col">
        ${buildLotsTable("外資買超前 10", inst.foreign_buy_top10, true)}
        ${buildLotsTable("外資賣超前 10", inst.foreign_sell_top10, false)}
      </div>`;
    } else if (state.activeChipTab === "trust") {
      els.chipTableMount.innerHTML = `<div class="tables-two-col">
        ${buildLotsTable("投信買超前 10", inst.trust_buy_top10, true)}
        ${buildLotsTable("投信賣超前 10", inst.trust_sell_top10, false)}
      </div>`;
    } else if (state.activeChipTab === "gov") {
      const gov = inst.gov_banks || { buy_billion: 0, sell_billion: 0, net_billion: 0, top_buys: [] };
      const rows = (gov.top_buys || []).filter(match);
      els.chipTableMount.innerHTML = `
        <div style="display:flex;gap:20px;flex-wrap:wrap;margin-bottom:14px;font-size:14px;">
          <span>合計買進 <strong class="mono text-up">${gov.buy_billion.toFixed(1)} 億</strong></span>
          <span>合計賣出 <strong class="mono text-down">${gov.sell_billion.toFixed(1)} 億</strong></span>
          <span>淨買超 <strong class="mono ${toneClass(gov.net_billion)}">${fmtSigned(gov.net_billion, 1, " 億")}</strong></span>
        </div>
        ${
          rows.length
            ? `<div class="data-table-wrap"><table class="data-table"><thead><tr><th>代號 / 名稱</th><th class="num">官股買超金額（億元）</th></tr></thead><tbody>
                ${rows
                  .map(
                    (x) =>
                      `<tr><td><span class="mono text-muted">${x.code}</span> ${x.name}</td><td class="num mono text-up" style="font-weight:600;">+${x.amount_billion.toFixed(1)} 億</td></tr>`
                  )
                  .join("")}
              </tbody></table></div>`
            : `<div class="text-muted" style="font-size:13px;">本日無八大官股個股明細（可切換至 2026-12-11 檢視完整紀錄）。</div>`
        }
      `;
    } else if (state.activeChipTab === "etf") {
      const etf = state.report.active_etf;
      const buys = (etf.top_buys || []).filter(match);
      const sells = (etf.top_sells || []).filter(match);
      els.chipTableMount.innerHTML = `
        <p style="margin:0 0 12px 0;font-size:13.5px;color:var(--ink-secondary);">${etf.summary}</p>
        <div class="tables-two-col">
          <div class="data-table-wrap">
            <div style="font-size:13px;font-weight:700;margin-bottom:8px;">主動 ETF 增持排行</div>
            <table class="data-table">
              <thead><tr><th>代號 / 名稱</th><th class="num">估算買超</th><th class="num">漲跌幅</th></tr></thead>
              <tbody>
                ${
                  buys.length
                    ? buys
                        .map(
                          (x) =>
                            `<tr><td><span class="mono text-muted">${x.code}</span> ${x.name}</td><td class="num mono text-up">+${x.amount_billion.toFixed(2)} 億</td><td class="num mono ${toneClass(x.change_pct)}">${fmtSigned(x.change_pct, 2, "%")}</td></tr>`
                        )
                        .join("")
                    : `<tr><td colspan="3" class="text-muted">無資料</td></tr>`
                }
              </tbody>
            </table>
          </div>
          <div class="data-table-wrap">
            <div style="font-size:13px;font-weight:700;margin-bottom:8px;">主動 ETF 減持排行</div>
            <table class="data-table">
              <thead><tr><th>代號 / 名稱</th><th class="num">估算賣超</th><th class="num">漲跌幅</th></tr></thead>
              <tbody>
                ${
                  sells.length
                    ? sells
                        .map(
                          (x) =>
                            `<tr><td><span class="mono text-muted">${x.code}</span> ${x.name}</td><td class="num mono text-down">${x.amount_billion.toFixed(2)} 億</td><td class="num mono ${toneClass(x.change_pct)}">${fmtSigned(x.change_pct, 2, "%")}</td></tr>`
                        )
                        .join("")
                    : `<tr><td colspan="3" class="text-muted">無資料</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      `;
    } else if (state.activeChipTab === "watchlist") {
      const list = (state.report.watchlist || []).filter(match);
      els.chipTableMount.innerHTML = list.length
        ? `<div class="data-table-wrap"><table class="data-table">
            <thead><tr><th>代號 / 名稱</th><th>產業</th><th class="num">量能倍數</th><th>籌碼 / 量價</th><th>近 3 月營收 YoY</th><th>研究備註</th></tr></thead>
            <tbody>
              ${list
                .map(
                  (w) => `<tr>
                    <td><span class="mono text-muted">${w.code}</span> <strong>${w.name}</strong></td>
                    <td>${w.sector}</td>
                    <td class="num mono text-accent">${w.vol_ratio.toFixed(2)}x</td>
                    <td class="mono">${w.metric}</td>
                    <td class="mono">${w.yoy}</td>
                    <td style="white-space:normal;min-width:200px;color:var(--ink-secondary);">${w.note}</td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table></div>`
        : `<div class="text-muted" style="font-size:13px;">無符合條件的觀察名單。</div>`;
    }
  }

  function buildNewsletterMarkdown() {
    const r = state.report;
    if (!r) return "";
    const tx = r.indices.taiex;
    const inst = r.institutional;
    const reg = r.market_regime;
    const lines = [
      `# 盤門 TAIEX War Room｜盤後解盤晚報（${r.date}）`,
      ``,
      `## 一、今日市場定調`,
      `- 環境分數：${reg.score > 0 ? "+" : ""}${reg.score} / ${reg.max}（${reg.label}）`,
      `- 加權指數：${tx.close.toLocaleString("zh-TW", { minimumFractionDigits: 2 })}（${fmtSigned(tx.change_points, 2)} / ${fmtSigned(tx.change_pct, 2, "%")}）`,
      `- 成交金額：${tx.volume_billion.toLocaleString("zh-TW", { maximumFractionDigits: 1 })} 億元（20 日均量 ${tx.volume_ratio.toFixed(2)} 倍）`,
      `- 三大法人：合計 ${fmtSigned(inst.total_billion, 1, " 億")}（外資 ${fmtSigned(inst.foreign_billion, 1)}、投信 ${fmtSigned(inst.trust_billion, 1)}、自營商 ${fmtSigned(inst.dealer_billion, 1)}）`,
      ``,
      `> ${reg.summary}`,
      ``,
      `## 二、主力背離偵測`,
      ...(r.divergence_radar.signals || []).map((s) => `- **${s.title}**（${s.metric}）：${s.interpretation}`),
      ``,
      `## 三、明日戰術劇本（${r.playbook.next_session}）`,
      ...(r.playbook.scenarios || []).map((sc) => `- **${sc.name}**\n  - 條件：${sc.condition}\n  - 應對：${sc.action}`),
      ``,
      `---`,
      `本晚報由「盤門 TAIEX War Room」自動彙整，僅供研究參考，非投資建議。`,
    ];
    return lines.join("\n");
  }

  // 事件綁定
  els.dateSelect.addEventListener("change", (e) => {
    loadReport(e.target.value).catch((err) => showToast(`切換日期失敗：${err.message}`));
  });

  els.stockSearch.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderChipCenter();
  });

  if (els.reloadBtn) {
    els.reloadBtn.addEventListener("click", async () => {
      els.reloadBtn.disabled = true;
      els.reloadBtn.textContent = "載入中...";
      try {
        await loadDateList();
        showToast(`已重新載入最新台股盤後資料（最新交易日：${state.currentDate}）。若需立即觸發雲端重抓，請點擊「雲端排程」。`);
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
    showToast("正在連線臺灣證券交易所與國際行情抓取最新盤後資料...");
    try {
      const res = await fetchJson("/api/refresh", { method: "POST" });
      showToast(res.message || "盤後資料同步完成！");
      await loadDateList(res.date);
    } catch (err) {
      showToast(`同步失敗：${err.message}`);
    } finally {
      els.refreshBtn.disabled = false;
      els.refreshBtn.querySelector("span").textContent = "同步最新盤後";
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
      showToast("已將晚報全文複製到剪貼簿！");
    } catch (_) {
      els.briefTextarea.select();
      document.execCommand("copy");
      showToast("已複製晚報全文。");
    }
  });

  els.downloadBriefBtn.addEventListener("click", () => {
    const blob = new Blob([els.briefTextarea.value], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `盤門解盤晚報_${state.currentDate || "report"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  });

  els.themeBtn.addEventListener("click", () => {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    document.documentElement.setAttribute("data-theme", isLight ? "dark" : "light");
    els.themeBtn.textContent = isLight ? "日報亮色" : "戰情暗色";
  });
  els.themeBtn.textContent = "日報亮色";

  els.closeToastBtn.addEventListener("click", hideToast);

  // 初始化載入
  loadDateList().catch((err) => {
    showToast(`無法載入解盤資料：${err.message}`);
  });
})();
