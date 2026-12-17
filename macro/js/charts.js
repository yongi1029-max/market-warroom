/**
 * 匯債門 FX & Bonds SVG 圖表模組
 * 1. renderRegimeGauge: 宏觀流動性溫度計 (-9 ~ +9)
 * 2. renderYieldCurve: 美國公債殖利率曲線圖 (3M -> 5Y -> 10Y -> 30Y，含 20 日前虛線對照)
 */

window.MacroWarRoomCharts = (function () {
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
      <svg viewBox="0 0 200 124" width="196" height="122" role="img" aria-label="宏觀流動性溫度計 ${score} 分">
        <path d="M 26 96 A 74 74 0 0 1 76 26" fill="none" stroke="var(--mkt-down)" stroke-width="11" stroke-linecap="round" opacity="0.85" />
        <path d="M 81 24.5 A 74 74 0 0 1 119 24.5" fill="none" stroke="var(--accent)" stroke-width="11" stroke-linecap="round" opacity="0.82" />
        <path d="M 124 26 A 74 74 0 0 1 174 96" fill="none" stroke="var(--mkt-up)" stroke-width="11" stroke-linecap="round" opacity="0.85" />
        <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${scoreColor}" stroke-width="3.2" stroke-linecap="round" />
        <circle cx="${cx}" cy="${cy}" r="5.5" fill="${scoreColor}" />
        <text x="20" y="114" fill="var(--ink-muted)" font-size="10" font-family="var(--font-mono)">-9 緊縮</text>
        <text x="150" y="114" fill="var(--ink-muted)" font-size="10" font-family="var(--font-mono)">+9 寬鬆</text>
        <text x="${cx}" y="76" text-anchor="middle" fill="${scoreColor}" font-size="26" font-weight="700" font-family="var(--font-mono)">${score > 0 ? "+" + score : score}</text>
        <text x="${cx}" y="114" text-anchor="middle" fill="var(--ink-secondary)" font-size="11">${regime.label || ""}</text>
      </svg>
    `;
  }

  function renderYieldCurve(mountEl, summaryEl, yc) {
    if (!mountEl || !summaryEl || !yc) return;
    const pts = yc.points || [];
    if (pts.length === 0) {
      mountEl.innerHTML = `<div class="text-muted" style="padding:36px 16px;text-align:center;font-size:13px;">尚無美債殖利率資料。</div>`;
      return;
    }

    const W = 600, H = 290;
    const pad = { top: 34, right: 42, bottom: 42, left: 54 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const allVals = pts.flatMap((p) => [p.close, p.val_20d_ago]);
    const minY = Math.floor((Math.min(...allVals) - 0.35) * 4) / 4;
    const maxY = Math.ceil((Math.max(...allVals) + 0.35) * 4) / 4;
    const spanY = Math.max(0.5, maxY - minY);

    const scaleX = (i) => pad.left + (i / Math.max(1, pts.length - 1)) * plotW;
    const scaleY = (v) => pad.top + ((maxY - v) / spanY) * plotH;

    const currPath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${scaleX(i).toFixed(1)} ${scaleY(p.close).toFixed(1)}`).join(" ");
    const prevPath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${scaleX(i).toFixed(1)} ${scaleY(p.val_20d_ago).toFixed(1)}`).join(" ");

    const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const val = minY + t * spanY;
      const y = scaleY(val);
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--border-hairline)" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--ink-muted)" font-size="10.5" font-family="var(--font-mono)">${val.toFixed(2)}%</text>
      `;
    }).join("");

    const dots = pts.map((p, i) => {
      const x = scaleX(i);
      const y = scaleY(p.close);
      const yOld = scaleY(p.val_20d_ago);
      return `
        <circle cx="${x.toFixed(1)}" cy="${yOld.toFixed(1)}" r="3.5" fill="var(--ink-muted)" />
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="var(--accent)" stroke="var(--bg-surface)" stroke-width="1.8" />
        <text x="${x.toFixed(1)}" y="${(y - 11).toFixed(1)}" text-anchor="middle" fill="var(--ink-primary)" font-size="11.5" font-weight="700" font-family="var(--font-mono)">${p.close.toFixed(2)}%</text>
        <text x="${x.toFixed(1)}" y="${H - 14}" text-anchor="middle" fill="var(--ink-secondary)" font-size="12" font-weight="600" font-family="var(--font-mono)">${p.tenor}</text>
      `;
    }).join("");

    mountEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="display:block;width:100%;height:auto;" role="img" aria-label="美國公債殖利率曲線圖">
        ${gridLines}
        <path d="${prevPath}" fill="none" stroke="var(--ink-muted)" stroke-width="1.8" stroke-dasharray="5 5" />
        <path d="${currPath}" fill="none" stroke="var(--accent)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
        ${dots}
        <text x="${W - pad.right}" y="18" text-anchor="end" fill="var(--ink-muted)" font-size="10.5">實線＝最新殖利率 ｜ 虛線＝20 日前</text>
      </svg>
    `;

    const s10_3 = yc.spread_10_3m_bp;
    const s30_5 = yc.spread_30_5_bp;
    const isInv = s10_3 < 0;

    summaryEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <strong style="font-size:15px;">曲線型態診斷</strong>
        <span class="badge ${isInv ? "badge-bearish" : "badge-accent"}">${yc.status}</span>
      </div>
      <div style="font-size:13px;color:var(--ink-secondary);line-height:1.65;">
        ${
          isInv
            ? "10 年期殖利率低於 3 個月期（曲線倒掛），反映短端政策利率仍高於長期經濟成長預期，對信用擴張構成緊縮壓力。"
            : "10 年期殖利率高於 3 個月期（正斜率正常化），短端與長端利差呈現健康斜率，可觀察長端是否因通膨預期再走陡。"
        }
      </div>
      <div class="kv-grid">
        <div>
          <div class="t-label">10Y − 3M 利差</div>
          <div class="mono ${isInv ? "text-down" : "text-accent"}" style="font-size:18px;font-weight:700;">${s10_3 > 0 ? "+" : ""}${s10_3.toFixed(1)} bp</div>
        </div>
        <div>
          <div class="t-label">30Y − 5Y 斜率</div>
          <div class="mono" style="font-size:18px;font-weight:700;">${s30_5 > 0 ? "+" : ""}${s30_5.toFixed(1)} bp</div>
        </div>
      </div>
    `;
  }

  return { renderRegimeGauge, renderYieldCurve };
})();
