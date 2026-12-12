/**
 * 盤門 TAIEX War Room 圖表繪製模組（純原生 SVG，零外部依賴）
 * 1. renderRegimeGauge: -9 ~ +9 多空環境溫度計半圓儀表
 * 2. renderSectorCompass: 四象限互動式產業資金泡泡羅盤
 */

window.WarRoomCharts = (function () {
  function renderRegimeGauge(container, regime) {
    if (!container || !regime) return;
    const min = regime.min ?? -9;
    const max = regime.max ?? 9;
    const score = Math.max(min, Math.min(max, Number(regime.score ?? 0)));
    const ratio = (score - min) / (max - min); // 0..1
    const angleDeg = 180 - ratio * 180; // 180 (左偏空) -> 0 (右偏多)
    const angleRad = (angleDeg * Math.PI) / 180;

    const cx = 100;
    const cy = 96;
    const r = 74;
    const nx = cx + (r - 12) * Math.cos(angleRad);
    const ny = cy - (r - 12) * Math.sin(angleRad);

    const scoreColor =
      score <= -2 ? "var(--tw-down)" : score >= 2 ? "var(--tw-up)" : "var(--accent)";
    const deltaText =
      regime.delta_1d !== undefined && regime.delta_1d !== 0
        ? `較前日 ${regime.delta_1d > 0 ? "+" : ""}${regime.delta_1d}`
        : "五維度即時評分";

    container.innerHTML = `
      <svg viewBox="0 0 200 124" width="196" height="122" role="img" aria-label="市場環境分數 ${score} 分">
        <path d="M 26 96 A 74 74 0 0 1 76 26" fill="none" stroke="var(--tw-down)" stroke-width="11" stroke-linecap="round" opacity="0.85" />
        <path d="M 81 24.5 A 74 74 0 0 1 119 24.5" fill="none" stroke="var(--accent)" stroke-width="11" stroke-linecap="round" opacity="0.8" />
        <path d="M 124 26 A 74 74 0 0 1 174 96" fill="none" stroke="var(--tw-up)" stroke-width="11" stroke-linecap="round" opacity="0.85" />

        <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${scoreColor}" stroke-width="3.2" stroke-linecap="round" />
        <circle cx="${cx}" cy="${cy}" r="5.5" fill="${scoreColor}" />

        <text x="20" y="114" fill="var(--ink-muted)" font-size="10" font-family="var(--font-mono)">-9 偏空</text>
        <text x="150" y="114" fill="var(--ink-muted)" font-size="10" font-family="var(--font-mono)">+9 偏多</text>

        <text x="${cx}" y="76" text-anchor="middle" fill="${scoreColor}" font-size="26" font-weight="700" font-family="var(--font-mono)">${score > 0 ? "+" + score : score}</text>
        <text x="${cx}" y="114" text-anchor="middle" fill="var(--ink-secondary)" font-size="11">${deltaText}</text>
      </svg>
    `;
  }

  function renderSectorCompass(mountEl, inspectorEl, items) {
    if (!mountEl || !inspectorEl) return;
    if (!items || items.length === 0) {
      mountEl.innerHTML = `<div class="text-muted" style="padding:36px 16px;text-align:center;font-size:13px;">本日同步資料尚未包含類股細項，可切換至 2026-12-11 檢視完整 11 產業資金羅盤。</div>`;
      inspectorEl.innerHTML = `<div class="text-muted" style="font-size:13px;">無可檢視的產業泡泡資料。</div>`;
      return;
    }

    const W = 600;
    const H = 360;
    const pad = { top: 34, right: 32, bottom: 48, left: 60 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const xs = items.map((d) => d.change_pct);
    const ys = items.map((d) => d.net_billion);
    const maxAbsX = Math.max(4, ...xs.map((v) => Math.abs(v))) * 1.18;
    const minX = Math.min(-maxAbsX, Math.min(...xs) - 1.2);
    const maxX = Math.max(2.5, Math.max(...xs) + 1.8);

    // Y 軸採用非線性壓縮（symlog）並留出足夠上下邊距避免大泡泡裁切
    const symlog = (v) => Math.sign(v) * Math.log10(1 + Math.abs(v) * 0.45);
    const yMapped = ys.map(symlog);
    const minY = Math.min(-1.2, ...yMapped) - 0.55;
    const maxY = Math.max(1.2, ...yMapped) + 0.45;

    const scaleX = (v) => pad.left + ((v - minX) / (maxX - minX)) * plotW;
    const scaleY = (v) => pad.top + ((maxY - symlog(v)) / (maxY - minY)) * plotH;
    const zeroX = scaleX(0);
    const zeroY = scaleY(0);

    const maxShare = Math.max(...items.map((d) => d.share_pct || 1));
    const bubbleR = (share) => 8 + Math.sqrt((share || 1) / maxShare) * 22;

    const shortName = (name) =>
      name
        .replace("及週邊設備", "週邊")
        .replace("工業", "")
        .replace("保險業", "")
        .replace("業", "");

    // 計算每個點的位置並微調相鄰標籤避免重疊
    const placed = items.map((item, idx) => ({
      item,
      idx,
      cx: scaleX(item.change_pct),
      cy: scaleY(item.net_billion),
      r: bubbleR(item.share_pct),
      label: shortName(item.name),
    }));

    const circlesHtml = placed
      .map((p, i) => {
        const isBuy = p.item.net_billion >= 0;
        const fill = isBuy ? "var(--tw-up)" : "var(--tw-down)";
        // 若與前面任一泡泡距離過近，將標籤放到泡泡下方
        const nearPrev = placed
          .slice(0, i)
          .some((q) => Math.hypot(p.cx - q.cx, p.cy - q.cy) < 42);
        const labelY = nearPrev ? p.cy + p.r + 13 : p.cy - p.r - 5;
        return `
          <g class="compass-node" data-idx="${p.idx}" tabindex="0" role="button" aria-label="${p.item.name} 漲跌 ${p.item.change_pct}% 法人 ${p.item.net_billion} 億" style="cursor:pointer;">
            <circle cx="${p.cx.toFixed(1)}" cy="${p.cy.toFixed(1)}" r="${p.r.toFixed(1)}" fill="${fill}" fill-opacity="0.28" stroke="${fill}" stroke-width="1.8" />
            <text x="${p.cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="var(--ink-primary)" font-size="11" font-weight="500">${p.label}</text>
          </g>
        `;
      })
      .join("");

    mountEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="display:block;width:100%;height:auto;" role="img" aria-label="產業資金流四象限羅盤">
        <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" stroke="var(--border-hairline)" />
        <!-- 零軸 -->
        <line x1="${zeroX.toFixed(1)}" y1="${pad.top}" x2="${zeroX.toFixed(1)}" y2="${H - pad.bottom}" stroke="var(--border-strong)" stroke-dasharray="4 4" />
        <line x1="${pad.left}" y1="${zeroY.toFixed(1)}" x2="${W - pad.right}" y2="${zeroY.toFixed(1)}" stroke="var(--border-strong)" stroke-dasharray="4 4" />

        <!-- 象限標註 -->
        <text x="${pad.left + 8}" y="${pad.top + 15}" fill="var(--ink-muted)" font-size="10.5">逆勢承接（跌但法人買）</text>
        <text x="${W - pad.right - 8}" y="${pad.top + 15}" text-anchor="end" fill="var(--tw-up)" font-size="10.5">強勢吸金（漲且法人買）</text>
        <text x="${pad.left + 8}" y="${H - pad.bottom - 8}" fill="var(--tw-down)" font-size="10.5">弱勢提款（跌且法人賣）</text>
        <text x="${W - pad.right - 8}" y="${H - pad.bottom - 8}" text-anchor="end" fill="var(--ink-muted)" font-size="10.5">逢高調節（漲但法人賣）</text>

        <!-- 軸標題 -->
        <text x="${pad.left + plotW / 2}" y="${H - 12}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11">當日產業漲跌幅（%）</text>
        <text x="16" y="${pad.top + plotH / 2}" text-anchor="middle" fill="var(--ink-secondary)" font-size="11" transform="rotate(-90 16 ${pad.top + plotH / 2})">法人買賣超（億元，對數刻度）</text>

        ${circlesHtml}
      </svg>
    `;

    function updateInspector(item) {
      const quad =
        item.net_billion >= 0 && item.change_pct >= 0
          ? "強勢吸金"
          : item.net_billion >= 0 && item.change_pct < 0
          ? "逆勢承接"
          : item.net_billion < 0 && item.change_pct < 0
          ? "弱勢提款"
          : "逢高調節";
      const netCls = item.net_billion >= 0 ? "text-up" : "text-down";
      const pctCls = item.change_pct >= 0 ? "text-up" : "text-down";
      const volDiag =
        item.vol_ratio >= 1.5
          ? "顯著爆量（留意隔日延續性）"
          : item.vol_ratio <= 0.7
          ? "明顯縮量（流動性降溫或鎖量）"
          : "量能常態";

      inspectorEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <strong style="font-size:16px;">${item.name}</strong>
          <span class="badge badge-accent">${quad}</span>
        </div>
        <div style="font-size:13px;color:var(--ink-secondary);">診斷：${volDiag}</div>
        <div class="inspector-kv">
          <div>
            <div class="t-label">當日漲跌</div>
            <div class="mono ${pctCls}" style="font-size:18px;font-weight:700;">${item.change_pct > 0 ? "+" : ""}${item.change_pct.toFixed(2)}%</div>
          </div>
          <div>
            <div class="t-label">法人淨買賣超</div>
            <div class="mono ${netCls}" style="font-size:18px;font-weight:700;">${item.net_billion > 0 ? "+" : ""}${item.net_billion.toFixed(2)} 億</div>
          </div>
          <div>
            <div class="t-label">成交金額占比</div>
            <div class="mono" style="font-size:16px;font-weight:600;">${item.share_pct.toFixed(2)}%</div>
          </div>
          <div>
            <div class="t-label">量能倍數（對20日均）</div>
            <div class="mono" style="font-size:16px;font-weight:600;">${item.vol_ratio.toFixed(2)}x</div>
          </div>
          <div>
            <div class="t-label">上漲家數比</div>
            <div class="mono" style="font-size:15px;">${Math.round(item.up_ratio * 100)}%</div>
          </div>
          <div>
            <div class="t-label">資金熱度分數</div>
            <div class="mono text-accent" style="font-size:15px;font-weight:600;">${item.heat.toFixed(2)}</div>
          </div>
        </div>
      `;
    }

    // 預設顯示第一個（通常為半導體或熱度最高）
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
