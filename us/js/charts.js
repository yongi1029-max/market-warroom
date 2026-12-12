/**
 * 美股盤門 US Market War Room 圖表模組（純原生 SVG）
 * 1. renderRegimeGauge: -9 ~ +9 美股多空溫度計
 * 2. renderSectorCompass: 12 大美股產業板塊四象限泡泡羅盤
 */

window.USWarRoomCharts = (function () {
  function renderRegimeGauge(container, regime) {
    if (!container || !regime) return;
    const min = regime.min ?? -9;
    const max = regime.max ?? 9;
    const score = Math.max(min, Math.min(max, Number(regime.score ?? 0)));
    const ratio = (score - min) / (max - min);
    const angleDeg = 180 - ratio * 180;
    const angleRad = (angleDeg * Math.PI) / 180;

    const cx = 100;
    const cy = 96;
    const r = 74;
    const nx = cx + (r - 12) * Math.cos(angleRad);
    const ny = cy - (r - 12) * Math.sin(angleRad);

    const scoreColor =
      score <= -2 ? "var(--mkt-down)" : score >= 2 ? "var(--mkt-up)" : "var(--gold)";

    container.innerHTML = `
      <svg viewBox="0 0 200 124" width="196" height="122" role="img" aria-label="美股環境分數 ${score} 分">
        <path d="M 26 96 A 74 74 0 0 1 76 26" fill="none" stroke="var(--mkt-down)" stroke-width="11" stroke-linecap="round" opacity="0.85" />
        <path d="M 81 24.5 A 74 74 0 0 1 119 24.5" fill="none" stroke="var(--gold)" stroke-width="11" stroke-linecap="round" opacity="0.82" />
        <path d="M 124 26 A 74 74 0 0 1 174 96" fill="none" stroke="var(--mkt-up)" stroke-width="11" stroke-linecap="round" opacity="0.85" />

        <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${scoreColor}" stroke-width="3.2" stroke-linecap="round" />
        <circle cx="${cx}" cy="${cy}" r="5.5" fill="${scoreColor}" />

        <text x="20" y="114" fill="var(--ink-muted)" font-size="10" font-family="var(--font-mono)">-9 偏空</text>
        <text x="150" y="114" fill="var(--ink-muted)" font-size="10" font-family="var(--font-mono)">+9 偏多</text>
        <text x="${cx}" y="76" text-anchor="middle" fill="${scoreColor}" font-size="26" font-weight="700" font-family="var(--font-mono)">${score > 0 ? "+" + score : score}</text>
        <text x="${cx}" y="114" text-anchor="middle" fill="var(--ink-secondary)" font-size="11">${regime.label || ""}</text>
      </svg>
    `;
  }

  function renderSectorCompass(mountEl, inspectorEl, items) {
    if (!mountEl || !inspectorEl) return;
    if (!items || items.length === 0) {
      mountEl.innerHTML = `<div class="text-muted" style="padding:36px 16px;text-align:center;font-size:13px;">尚無美股板塊資料，請點擊「同步最新美股」。</div>`;
      inspectorEl.innerHTML = `<div class="text-muted" style="font-size:13px;">無板塊資料</div>`;
      return;
    }

    const W = 600;
    const H = 360;
    const pad = { top: 34, right: 32, bottom: 48, left: 60 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const xs = items.map((d) => d.change_pct);
    const ys = items.map((d) => d.rel_spx_pct);
    const maxAbsX = Math.max(1.5, ...xs.map((v) => Math.abs(v))) * 1.25;
    const maxAbsY = Math.max(1.2, ...ys.map((v) => Math.abs(v))) * 1.28;

    const scaleX = (v) => pad.left + ((v + maxAbsX) / (2 * maxAbsX)) * plotW;
    const scaleY = (v) => pad.top + ((maxAbsY - v) / (2 * maxAbsY)) * plotH;
    const zeroX = scaleX(0);
    const zeroY = scaleY(0);

    const maxVol = Math.max(1.2, ...items.map((d) => d.vol_ratio || 1));
    const bubbleR = (vr) => 9 + Math.sqrt(Math.max(0.2, vr) / maxVol) * 18;

    const placed = items.map((item, idx) => ({
      item,
      idx,
      cx: scaleX(item.change_pct),
      cy: scaleY(item.rel_spx_pct),
      r: bubbleR(item.vol_ratio),
    }));

    const circlesHtml = placed
      .map((p, i) => {
        const isUp = p.item.change_pct >= 0;
        const fill = isUp ? "var(--mkt-up)" : "var(--mkt-down)";
        const nearPrev = placed
          .slice(0, i)
          .some((q) => Math.hypot(p.cx - q.cx, p.cy - q.cy) < 42);
        const labelY = nearPrev ? p.cy + p.r + 13 : p.cy - p.r - 5;
        return `
          <g class="compass-node" data-idx="${p.idx}" tabindex="0" role="button" aria-label="${p.item.name} ${p.item.symbol} 漲跌 ${p.item.change_pct}%" style="cursor:pointer;">
            <circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="${p.r.toFixed(1)}" fill="${fill}" fill-opacity="0.28" stroke="${fill}" stroke-width="1.8" />
            <text x="${p.cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="var(--ink-primary)" font-size="11" font-weight="500">${p.item.symbol} ${p.item.name.replace("板塊", "")}</text>
          </g>
        `;
      })
      .join("");

    mountEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="display:block;width:100%;height:auto;" role="img" aria-label="美股板塊資金四象限羅盤">
        <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" stroke="var(--border-hairline)" />
        <line x1="${zeroX.toFixed(1)}" y1="${pad.top}" x2="${zeroX.toFixed(1)}" y2="${H - pad.bottom}" stroke="var(--border-strong)" stroke-dasharray="4 4" />
        <line x1="${pad.left}" y1="${zeroY.toFixed(1)}" x2="${W - pad.right}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-dasharray="4 4" />

        <text x="${pad.left + 8}" y="${pad.top + 15}" fill="var(--ink-muted)" font-size="10.5">抗跌領先（跌但強於標普）</text>
        <text x="${W - pad.right - 8}" y="${pad.top + 15}" text-anchor="end" fill="var(--mkt-up)" font-size="10.5">強勢領漲（漲且強於標普）</text>
        <text x="${pad.left + 8}" y="${H - pad.bottom - 8}" fill="var(--mkt-down)" font-size="10.5">弱勢領跌（跌且弱於標普）</text>
        <text x="${W - pad.right - 8}" y="${H - pad.bottom - 8}" text-anchor="end" fill="var(--ink-muted)" font-size="10.5">跟漲落後（漲但弱於標普）</text>

        <text x="${pad.left + plotW / 2}" y="${H - 12}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11">當日板塊漲跌幅（%）</text>
        <text x="16" y="${pad.top + plotH / 2}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11" transform="rotate(-90 16 ${pad.top + plotH / 2})">相對 S&amp;P 500 超額強度（%）</text>

        ${circlesHtml}
      </svg>
    `;

    function updateInspector(item) {
      const pctCls = item.change_pct >= 0 ? "text-up" : "text-down";
      const relCls = item.rel_spx_pct >= 0 ? "text-up" : "text-down";
      const p5Cls = item.change_5d_pct >= 0 ? "text-up" : "text-down";
      const maCls = item.dist_ma20_pct >= 0 ? "text-up" : "text-down";

      inspectorEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <strong style="font-size:16px;">${item.name} <span class="mono text-muted">${item.symbol}</span></strong>
          <span class="badge badge-accent">${item.style}型板塊</span>
        </div>
        <div style="font-size:13px;color:var(--ink-secondary);">最新收盤：<span class="mono">${item.close.toFixed(2)}</span> 美元 ｜ RSI14：<span class="mono">${item.rsi14}</span></div>
        <div class="inspector-kv">
          <div>
            <div class="t-label">當日漲跌</div>
            <div class="mono ${pctCls}" style="font-size:18px;font-weight:700;">${item.change_pct > 0 ? "+" : ""}${item.change_pct.toFixed(2)}%</div>
          </div>
          <div>
            <div class="t-label">相對標普超額</div>
            <div class="mono ${relCls}" style="font-size:18px;font-weight:700;">${item.rel_spx_pct > 0 ? "+" : ""}${item.rel_spx_pct.toFixed(2)}%</div>
          </div>
          <div>
            <div class="t-label">近 5 日漲跌</div>
            <div class="mono ${p5Cls}" style="font-size:16px;font-weight:600;">${item.change_5d_pct > 0 ? "+" : ""}${item.change_5d_pct.toFixed(2)}%</div>
          </div>
          <div>
            <div class="t-label">量能倍數（對20日均）</div>
            <div class="mono text-accent" style="font-size:16px;font-weight:600;">${item.vol_ratio.toFixed(2)}x</div>
          </div>
          <div>
            <div class="t-label">距月線（20MA）</div>
            <div class="mono ${maCls}" style="font-size:15px;">${item.dist_ma20_pct > 0 ? "+" : ""}${item.dist_ma20_pct.toFixed(2)}%</div>
          </div>
          <div>
            <div class="t-label">短線強弱</div>
            <div style="font-size:14px;font-weight:600;">${item.rel_spx_pct >= 0 ? "跑贏大盤" : "落後大盤"}</div>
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

  return { renderRegimeGauge, renderSectorCompass };
})();
