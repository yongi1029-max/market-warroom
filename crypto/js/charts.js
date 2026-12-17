/**
 * 幣門 Crypto War Room SVG 圖表模組
 */

window.CryptoWarRoomCharts = (function () {
  function renderRegimeGauge(container, regime) {
    if (!container || !regime) return;
    const min = regime.min ?? -9;
    const max = regime.max ?? 9;
    const score = Math.max(min, Math.min(max, Number(regime.score ?? 0)));
    const ratio = (score - min) / (max - min);
    const angleDeg = 180 - ratio * 180;
    const angleRad = (angleDeg * Math.PI) / 180;

    const cx = 100, cy = 96, r = 74;
    const nx = cx + (r - 12) * Math.cos(angleRad);
    const ny = cy - (r - 12) * Math.sin(angleRad);
    const scoreColor = score <= -2 ? "var(--mkt-down)" : score >= 2 ? "var(--mkt-up)" : "var(--accent)";

    container.innerHTML = `
      <svg viewBox="0 0 200 124" width="196" height="122" role="img" aria-label="加密多空溫度計 ${score} 分">
        <path d="M 26 96 A 74 74 0 0 1 76 26" fill="none" stroke="var(--mkt-down)" stroke-width="11" stroke-linecap="round" opacity="0.85" />
        <path d="M 81 24.5 A 74 74 0 0 1 119 24.5" fill="none" stroke="var(--accent)" stroke-width="11" stroke-linecap="round" opacity="0.82" />
        <path d="M 124 26 A 74 74 0 0 1 174 96" fill="none" stroke="var(--mkt-up)" stroke-width="11" stroke-linecap="round" opacity="0.85" />
        <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${scoreColor}" stroke-width="3.2" stroke-linecap="round" />
        <circle cx="${cx}" cy="${cy}" r="5.5" fill="${scoreColor}" />
        <text x="20" y="114" fill="var(--ink-muted)" font-size="10" font-family="var(--font-mono)">-9 恐慌</text>
        <text x="150" y="114" fill="var(--ink-muted)" font-size="10" font-family="var(--font-mono)">+9 貪婪</text>
        <text x="${cx}" y="76" text-anchor="middle" fill="${scoreColor}" font-size="26" font-weight="700" font-family="var(--font-mono)">${score > 0 ? "+" + score : score}</text>
        <text x="${cx}" y="114" text-anchor="middle" fill="var(--ink-secondary)" font-size="11">${regime.label || ""}</text>
      </svg>
    `;
  }

  function renderCryptoCompass(mountEl, inspectorEl, items) {
    if (!mountEl || !inspectorEl) return;
    if (!items || items.length === 0) {
      mountEl.innerHTML = `<div class="text-muted" style="padding:36px 16px;text-align:center;font-size:13px;">尚無加密貨幣資料。</div>`;
      inspectorEl.innerHTML = `<div class="text-muted" style="font-size:13px;">無資料</div>`;
      return;
    }

    const W = 620, H = 365;
    const pad = { top: 34, right: 34, bottom: 48, left: 60 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const xs = items.map((d) => d.change_24h_pct);
    const ys = items.map((d) => d.change_7d_pct);
    const maxAbsX = Math.max(3.0, ...xs.map((v) => Math.abs(v))) * 1.22;
    const maxAbsY = Math.max(5.0, ...ys.map((v) => Math.abs(v))) * 1.22;

    const scaleX = (v) => pad.left + ((v + maxAbsX) / (2 * maxAbsX)) * plotW;
    const scaleY = (v) => pad.top + ((maxAbsY - v) / (2 * maxAbsY)) * plotH;
    const zeroX = scaleX(0);
    const zeroY = scaleY(0);

    const maxVol = Math.max(1.2, ...items.map((d) => d.vol_ratio || 1));
    const bubbleR = (vr) => 8 + Math.sqrt(Math.max(0.2, vr) / maxVol) * 17;

    const placed = items.map((item, idx) => ({
      item,
      idx,
      cx: scaleX(item.change_24h_pct),
      cy: scaleY(item.change_7d_pct),
      r: bubbleR(item.vol_ratio),
    }));

    const circlesHtml = placed
      .map((p, i) => {
        const isUp = p.item.change_24h_pct >= 0;
        const fill = p.item.code === "BTC" ? "var(--accent)" : (isUp ? "var(--mkt-up)" : "var(--mkt-down)");
        const nearPrev = placed.slice(0, i).some((q) => Math.hypot(p.cx - q.cx, p.cy - q.cy) < 38);
        const labelY = nearPrev ? p.cy + p.r + 12 : p.cy - p.r - 5;
        return `
          <g class="compass-node" data-idx="${p.idx}" tabindex="0" role="button" aria-label="${p.item.code} ${p.item.name}" style="cursor:pointer;">
            <circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="${p.r.toFixed(1)}" fill="${fill}" fill-opacity="0.28" stroke="${fill}" stroke-width="1.8" />
            <text x="${p.cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="var(--ink-primary)" font-size="11" font-weight="600" font-family="var(--font-mono)">${p.item.code}</text>
          </g>
        `;
      })
      .join("");

    mountEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="display:block;width:100%;height:auto;" role="img" aria-label="加密貨幣四象限動能羅盤">
        <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" stroke="var(--border-hairline)" />
        <line x1="${zeroX.toFixed(1)}" y1="${pad.top}" x2="${zeroX.toFixed(1)}" y2="${H - pad.bottom}" stroke="var(--border-strong)" stroke-dasharray="4 4" />
        <line x1="${pad.left}" y1="${zeroY.toFixed(1)}" x2="${W - pad.right}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-dasharray="4 4" />

        <text x="${pad.left + 8}" y="${pad.top + 15}" fill="var(--ink-muted)" font-size="10.5">強勢回檔（7日強但24H跌）</text>
        <text x="${W - pad.right - 8}" y="${pad.top + 15}" text-anchor="end" fill="var(--mkt-up)" font-size="10.5">主升領漲（7日強且24H漲）</text>
        <text x="${pad.left + 8}" y="${H - pad.bottom - 8}" fill="var(--mkt-down)" font-size="10.5">弱勢探底（7日弱且24H跌）</text>
        <text x="${W - pad.right - 8}" y="${H - pad.bottom - 8}" text-anchor="end" fill="var(--ink-muted)" font-size="10.5">跌深反彈（7日弱但24H漲）</text>

        <text x="${pad.left + plotW / 2}" y="${H - 12}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11">24H 漲跌幅（%）｜橘圈＝比特幣 BTC</text>
        <text x="16" y="${pad.top + plotH / 2}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11" transform="rotate(-90 16 ${pad.top + plotH / 2})">近 7 日累積報酬（%）</text>

        ${circlesHtml}
      </svg>
    `;

    function updateInspector(item) {
      const cls = (v) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "");
      const fmt = (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;

      inspectorEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:16px;"><span class="mono">${item.code}</span> ${item.name}</strong>
          <span class="badge badge-accent">${item.category}</span>
        </div>
        <div style="font-size:13px;color:var(--ink-secondary);">最新報價：<span class="mono">$${item.close.toLocaleString("en-US")}</span> ｜ RSI14：<span class="mono">${item.rsi14}</span></div>
        <div class="inspector-kv">
          <div>
            <div class="t-label">24H 漲跌</div>
            <div class="mono ${cls(item.change_24h_pct)}" style="font-size:18px;font-weight:700;">${fmt(item.change_24h_pct)}</div>
          </div>
          <div>
            <div class="t-label">近 7 日報酬</div>
            <div class="mono ${cls(item.change_7d_pct)}" style="font-size:18px;font-weight:700;">${fmt(item.change_7d_pct)}</div>
          </div>
          <div>
            <div class="t-label">距月線（20MA）</div>
            <div class="mono ${cls(item.dist_ma20_pct)}" style="font-size:16px;font-weight:600;">${fmt(item.dist_ma20_pct)}</div>
          </div>
          <div>
            <div class="t-label">量能倍數（對20日均）</div>
            <div class="mono text-accent" style="font-size:16px;font-weight:600;">${item.vol_ratio.toFixed(2)}x</div>
          </div>
          <div>
            <div class="t-label">20 日高點壓力</div>
            <div class="mono" style="font-size:14px;">$${item.high_20d.toLocaleString("en-US")}</div>
          </div>
          <div>
            <div class="t-label">20 日低點支撐</div>
            <div class="mono" style="font-size:14px;">$${item.low_20d.toLocaleString("en-US")}</div>
          </div>
        </div>
      `;
    }

    updateInspector(items[0]);

    mountEl.querySelectorAll(".compass-node").forEach((node) => {
      const idx = Number(node.getAttribute("data-idx"));
      node.addEventListener("mouseenter", () => updateInspector(items[idx]));
      node.addEventListener("click", () => updateInspector(items[idx]));
      node.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          updateInspector(items[idx]);
        }
      });
    });
  }

  return { renderRegimeGauge, renderCryptoCompass };
})();
