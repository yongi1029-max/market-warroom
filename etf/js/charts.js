/**
 * ETF 盤門跨資產動能羅盤（純原生 SVG）
 */

window.ETFWarRoomCharts = (function () {
  function renderETFCompass(mountEl, inspectorEl, items) {
    if (!mountEl || !inspectorEl) return;
    if (!items || items.length === 0) {
      mountEl.innerHTML = `<div class="text-muted" style="padding:36px 16px;text-align:center;font-size:13px;">尚無 ETF 動能資料。</div>`;
      inspectorEl.innerHTML = `<div class="text-muted" style="font-size:13px;">無資料</div>`;
      return;
    }

    const W = 620;
    const H = 370;
    const pad = { top: 34, right: 34, bottom: 48, left: 60 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const xs = items.map((d) => d.change_pct);
    const ys = items.map((d) => d.change_5d_pct);
    const maxAbsX = Math.max(1.5, ...xs.map((v) => Math.abs(v))) * 1.25;
    const maxAbsY = Math.max(2.0, ...ys.map((v) => Math.abs(v))) * 1.25;

    const scaleX = (v) => pad.left + ((v + maxAbsX) / (2 * maxAbsX)) * plotW;
    const scaleY = (v) => pad.top + ((maxAbsY - v) / (2 * maxAbsY)) * plotH;
    const zeroX = scaleX(0);
    const zeroY = scaleY(0);

    const maxVol = Math.max(1.2, ...items.map((d) => d.vol_ratio || 1));
    const bubbleR = (vr) => 8 + Math.sqrt(Math.max(0.2, vr) / maxVol) * 16;

    const placed = items.map((item, idx) => ({
      item,
      idx,
      cx: scaleX(item.change_pct),
      cy: scaleY(item.change_5d_pct),
      r: bubbleR(item.vol_ratio),
    }));

    const circlesHtml = placed
      .map((p, i) => {
        const isTW = p.item.market === "TW";
        const fill = isTW ? "var(--gold)" : "var(--accent)";
        const nearPrev = placed.slice(0, i).some((q) => Math.hypot(p.cx - q.cx, p.cy - q.cy) < 38);
        const labelY = nearPrev ? p.cy + p.r + 12 : p.cy - p.r - 5;
        return `
          <g class="compass-node" data-idx="${p.idx}" tabindex="0" role="button" aria-label="${p.item.code} ${p.item.name}" style="cursor:pointer;">
            <circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="${p.r.toFixed(1)}" fill="${fill}" fill-opacity="0.28" stroke="${fill}" stroke-width="1.8" />
            <text x="${p.cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="var(--ink-primary)" font-size="10.5" font-weight="600" font-family="var(--font-mono)">${p.item.code}</text>
          </g>
        `;
      })
      .join("");

    mountEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="display:block;width:100%;height:auto;" role="img" aria-label="跨資產 ETF 動能四象限羅盤">
        <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" stroke="var(--border-hairline)" />
        <line x1="${zeroX.toFixed(1)}" y1="${pad.top}" x2="${zeroX.toFixed(1)}" y2="${H - pad.bottom}" stroke="var(--border-strong)" stroke-dasharray="4 4" />
        <line x1="${pad.left}" y1="${zeroY.toFixed(1)}" x2="${W - pad.right}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-dasharray="4 4" />

        <text x="${pad.left + 8}" y="${pad.top + 15}" fill="var(--ink-muted)" font-size="10.5">短線拉回（5日強但今日跌）</text>
        <text x="${W - pad.right - 8}" y="${pad.top + 15}" text-anchor="end" fill="var(--mkt-up)" font-size="10.5">強勢主升（5日強且今日漲）</text>
        <text x="${pad.left + 8}" y="${H - pad.bottom - 8}" fill="var(--mkt-down)" font-size="10.5">弱勢續跌（5日弱且今日跌）</text>
        <text x="${W - pad.right - 8}" y="${H - pad.bottom - 8}" text-anchor="end" fill="var(--ink-muted)" font-size="10.5">低檔反彈（5日弱但今日漲）</text>

        <text x="${pad.left + plotW / 2}" y="${H - 12}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11">單日漲跌幅（%）｜金圈＝台股 ETF · 青圈＝美股 ETF</text>
        <text x="16" y="${pad.top + plotH / 2}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11" transform="rotate(-90 16 ${pad.top + plotH / 2})">近 5 日累積報酬（%）</text>

        ${circlesHtml}
      </svg>
    `;

    function updateInspector(item) {
      const cls = (v) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "");
      const fmt = (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
      const unit = item.market === "TW" ? "TWD" : "USD";

      inspectorEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <strong style="font-size:16px;"><span class="mono">${item.code}</span> ${item.name}</strong>
          <span class="badge badge-accent">${item.market === "TW" ? "台股" : "美股"} · ${item.category}</span>
        </div>
        <div style="font-size:13px;color:var(--ink-secondary);">最新收盤：<span class="mono">${item.close.toFixed(2)} ${unit}</span>（${item.date}）｜RSI14：<span class="mono">${item.rsi14}</span></div>
        <div class="inspector-kv">
          <div>
            <div class="t-label">單日漲跌</div>
            <div class="mono ${cls(item.change_pct)}" style="font-size:18px;font-weight:700;">${fmt(item.change_pct)}</div>
          </div>
          <div>
            <div class="t-label">近 5 日報酬</div>
            <div class="mono ${cls(item.change_5d_pct)}" style="font-size:18px;font-weight:700;">${fmt(item.change_5d_pct)}</div>
          </div>
          <div>
            <div class="t-label">近 20 日報酬</div>
            <div class="mono ${cls(item.change_20d_pct)}" style="font-size:16px;font-weight:600;">${fmt(item.change_20d_pct)}</div>
          </div>
          <div>
            <div class="t-label">距月線（20MA）</div>
            <div class="mono ${cls(item.dist_ma20_pct)}" style="font-size:16px;font-weight:600;">${fmt(item.dist_ma20_pct)}</div>
          </div>
          <div>
            <div class="t-label">量能倍數（對20日均）</div>
            <div class="mono text-accent" style="font-size:15px;font-weight:600;">${item.vol_ratio.toFixed(2)}x</div>
          </div>
          <div>
            <div class="t-label">位階狀態</div>
            <div style="font-size:14px;font-weight:600;">${item.dist_ma20_pct >= 0 ? "站上月線" : "月線下方"}</div>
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

  return { renderETFCompass };
})();
