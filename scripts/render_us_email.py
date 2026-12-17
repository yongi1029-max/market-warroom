#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
美股盤門｜US Market War Room HTML 解盤早報渲染器
將 data/daily/{date}.json 渲染為相容 Gmail 的 Inline-CSS HTML 早報。
"""

import html
import json
import sys
from pathlib import Path
from typing import Any, Dict

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR.parent / "data" / "us"
DAILY_DIR = DATA_DIR / "daily"
INDEX_PATH = DATA_DIR / "index.json"
OUT_DIR = BASE_DIR / "out"


def esc(v: Any) -> str:
    return html.escape(str(v if v is not None else ""))


def fmt_signed(num: Any, digits: int = 2, suffix: str = "") -> str:
    try:
        n = float(num)
    except (TypeError, ValueError):
        return "--"
    sign = "+" if n > 0 else ""
    return f"{sign}{n:,.{digits}f}{suffix}"


def mkt_color(num: Any) -> str:
    try:
        n = float(num)
    except (TypeError, ValueError):
        return "#241E15"
    if n > 0:
        return "#C93333"  # 台灣投資人習慣：紅漲
    if n < 0:
        return "#12805C"  # 綠跌
    return "#5C5346"


def render_email_html(report: Dict[str, Any]) -> str:
    date_str = report.get("date", "")
    gen_at = report.get("generated_at", "")
    reg = report.get("market_regime", {})
    idx = report.get("indices", {})
    spx = idx.get("spx", {})
    ndx = idx.get("ndx", {})
    dji = idx.get("dji", {})
    sox = idx.get("sox", {})
    rut = idx.get("rut", {})
    macro = idx.get("macro", {})
    vix = macro.get("vix") or {}
    tnx = macro.get("tnx") or {}
    dxy = macro.get("dxy") or {}
    tsm = macro.get("tsm") or {}
    radar = report.get("divergence_radar", {})
    pb = report.get("playbook", {})
    stocks = report.get("stocks", {})
    spotlight = report.get("spotlight_alert")

    score = reg.get("score", 0)
    score_str = f"+{score}" if score > 0 else str(score)
    score_color = "#12805C" if score <= -2 else ("#C93333" if score >= 2 else "#1D63B8")

    # 五維度
    dim_rows = ""
    for d in reg.get("dimensions", []):
        ds = d.get("score", 0)
        ds_str = f"+{ds}" if ds > 0 else str(ds)
        dim_rows += f"""
        <tr>
          <td style="padding:7px 8px;border-bottom:1px solid #E2E8F0;font-size:13px;color:#141E2E;font-weight:600;">{esc(d.get('name'))}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #E2E8F0;font-size:13px;font-family:Consolas,monospace;font-weight:700;color:{mkt_color(ds)};text-align:center;">{ds_str} / {esc(d.get('max'))}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #E2E8F0;font-size:12px;color:#475569;">{esc(d.get('detail'))}</td>
        </tr>
        """

    # 背離雷達
    radar_items = ""
    for sig in radar.get("signals", []):
        sev = sig.get("severity", "medium")
        sev_bg = "#FDECEC" if sev == "high" else "#EBF3FC"
        sev_fg = "#C93333" if sev == "high" else "#1D63B8"
        sev_txt = "高度關注" if sev == "high" else ("重點觀察" if sev == "medium" else "常態")
        radar_items += f"""
        <tr>
          <td style="padding:10px 0;border-bottom:1px dashed #DCE3EE;">
            <div style="margin-bottom:4px;">
              <span style="font-size:14px;font-weight:700;color:#141E2E;">{esc(sig.get('title'))}</span>
              <span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:{sev_bg};color:{sev_fg};font-size:11px;font-weight:600;">{sev_txt}</span>
            </div>
            <div style="font-size:12.5px;font-family:Consolas,monospace;color:#1D63B8;font-weight:700;margin-bottom:4px;">{esc(sig.get('metric'))}</div>
            <div style="font-size:13px;color:#475569;line-height:1.65;">{esc(sig.get('interpretation'))}</div>
          </td>
        </tr>
        """

    # Mag 7 & AI 領漲 / 領跌
    def build_stock_rows(rows) -> str:
        if not rows:
            return '<tr><td colspan="3" style="padding:8px;font-size:12px;color:#64748B;">無資料</td></tr>'
        out = ""
        for s in rows[:5]:
            pct = s.get("change_pct", 0)
            out += f"""
            <tr>
              <td style="padding:6px 8px;border-bottom:1px solid #E2E8F0;font-size:12.5px;color:#141E2E;"><strong>{esc(s.get('symbol'))}</strong> <span style="color:#64748B;">{esc(s.get('name').split(' ')[0])}</span></td>
              <td style="padding:6px 8px;border-bottom:1px solid #E2E8F0;font-size:12.5px;font-family:Consolas,monospace;text-align:right;color:#141E2E;">${s.get('close', 0):.2f}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #E2E8F0;font-size:12.5px;font-family:Consolas,monospace;font-weight:700;color:{mkt_color(pct)};text-align:right;">{fmt_signed(pct, 2, '%')}</td>
            </tr>
            """
        return out

    # 明日劇本
    scenario_items = ""
    for sc in pb.get("scenarios", []):
        tone = sc.get("tone", "neutral")
        border_c = "#C93333" if tone == "bullish" else ("#12805C" if tone == "bearish" else "#1D63B8")
        scenario_items += f"""
        <div style="margin-bottom:10px;padding:12px 14px;background:#F7F9FC;border-left:4px solid {border_c};border-radius:6px;">
          <div style="font-size:14px;font-weight:700;color:#141E2E;margin-bottom:4px;">{esc(sc.get('name'))}</div>
          <div style="font-size:12.5px;color:#475569;line-height:1.6;"><strong>觸發條件：</strong>{esc(sc.get('condition'))}</div>
          <div style="font-size:12.5px;color:#475569;line-height:1.6;margin-top:3px;"><strong>應對策略：</strong>{esc(sc.get('action'))}</div>
        </div>
        """

    spot_block = ""
    if spotlight:
        spot_block = f"""
        <tr><td style="padding:14px 22px 0 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFF8EB;border:1px solid #E6A23C;border-left:4px solid #D98A1A;border-radius:8px;">
            <tr><td style="padding:12px 16px;font-size:13px;color:#2A2014;line-height:1.65;">
              <strong>焦點量能異動｜{esc(spotlight.get('name'))}（{esc(spotlight.get('symbol'))}）</strong><br/>
              成交量達 20 日均量 <strong style="font-family:Consolas,monospace;">{spotlight.get('vol_ratio', 1):.2f} 倍</strong>，單日漲跌 <strong style="font-family:Consolas,monospace;color:{mkt_color(spotlight.get('change_pct'))};">{fmt_signed(spotlight.get('change_pct'), 2, '%')}</strong>。
            </td></tr>
          </table>
        </td></tr>
        """

    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>美股盤門早報 {esc(date_str)}</title>
</head>
<body style="margin:0;padding:0;background-color:#E8EEF6;font-family:'Segoe UI','Microsoft JhengHei','PingFang TC',Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#E8EEF6" style="background-color:#E8EEF6;">
  <tr><td align="center" style="padding:24px 10px;">
    <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:640px;max-width:100%;background-color:#FFFFFF;border:1px solid #CFD9E8;border-radius:12px;overflow:hidden;">
      <!-- Header -->
      <tr>
        <td style="background-color:#0B1526;padding:18px 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td>
                <div style="color:#FFFFFF;font-size:19px;font-weight:700;letter-spacing:0.5px;">美股盤門 US Market War Room</div>
                <div style="color:#6CB3F7;font-size:11.5px;margin-top:3px;">美股盤後多空戰情 × 台股開盤風向早報</div>
              </td>
              <td align="right" style="vertical-align:middle;">
                <div style="color:#EEF2F7;font-size:15px;font-weight:700;font-family:Consolas,monospace;">{esc(date_str)}</div>
                <div style="color:#8FA3C0;font-size:11px;margin-top:2px;">{esc(gen_at)}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      <!-- Hero Regime -->
      <tr>
        <td style="padding:18px 22px 0 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFFFF;border:1px solid #DCE3EE;border-left:4px solid {score_color};border-radius:10px;">
            <tr><td style="padding:16px 18px;">
              <div style="font-size:12px;color:#64748B;margin-bottom:6px;">
                美股多空溫度計：<strong style="color:{score_color};font-size:15px;font-family:Consolas,monospace;">{score_str} / 9</strong>（{esc(reg.get('label'))}）｜<strong style="color:#1D63B8;">{esc(reg.get('tw_link_verdict'))}</strong>
              </div>
              <div style="font-size:17px;font-weight:700;color:#141E2E;line-height:1.4;margin-bottom:8px;">{esc(reg.get('headline'))}</div>
              <div style="font-size:13.5px;color:#475569;line-height:1.7;">{esc(reg.get('summary'))}</div>
            </td></tr>
          </table>
        </td>
      </tr>

      <!-- Core Indices 2x2 -->
      <tr>
        <td style="padding:14px 22px 0 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border-spacing:8px 8px;margin:-8px;">
            <tr>
              <td width="50%" style="background:#F7F9FC;border:1px solid #DCE3EE;border-radius:8px;padding:12px 14px;">
                <div style="font-size:11.5px;color:#64748B;">標普 500 S&amp;P 500</div>
                <div style="font-size:20px;font-weight:700;font-family:Consolas,monospace;color:{mkt_color(spx.get('change_pct'))};margin-top:2px;">{spx.get('close', 0):,.2f}</div>
                <div style="font-size:12px;font-family:Consolas,monospace;color:{mkt_color(spx.get('change_pct'))};">{fmt_signed(spx.get('change'), 2)} ({fmt_signed(spx.get('change_pct'), 2, '%')})</div>
              </td>
              <td width="50%" style="background:#F7F9FC;border:1px solid #DCE3EE;border-radius:8px;padding:12px 14px;">
                <div style="font-size:11.5px;color:#64748B;">那斯達克 100 NDX</div>
                <div style="font-size:20px;font-weight:700;font-family:Consolas,monospace;color:{mkt_color(ndx.get('change_pct'))};margin-top:2px;">{ndx.get('close', 0):,.2f}</div>
                <div style="font-size:12px;font-family:Consolas,monospace;color:{mkt_color(ndx.get('change_pct'))};">{fmt_signed(ndx.get('change'), 2)} ({fmt_signed(ndx.get('change_pct'), 2, '%')})</div>
              </td>
            </tr>
            <tr>
              <td width="50%" style="background:#F7F9FC;border:1px solid #DCE3EE;border-radius:8px;padding:12px 14px;">
                <div style="font-size:11.5px;color:#64748B;">費城半導體 SOX ／ 台積電 ADR</div>
                <div style="font-size:18px;font-weight:700;font-family:Consolas,monospace;color:{mkt_color(sox.get('change_pct'))};margin-top:2px;">SOX {fmt_signed(sox.get('change_pct'), 2, '%')}</div>
                <div style="font-size:12px;font-family:Consolas,monospace;color:{mkt_color(tsm.get('change_pct'))};">TSM ${tsm.get('close', 0):.2f} ({fmt_signed(tsm.get('change_pct'), 2, '%')})</div>
              </td>
              <td width="50%" style="background:#F7F9FC;border:1px solid #DCE3EE;border-radius:8px;padding:12px 14px;">
                <div style="font-size:11.5px;color:#64748B;">VIX ／ 10Y 殖利率 ／ 道瓊</div>
                <div style="font-size:18px;font-weight:700;font-family:Consolas,monospace;color:#141E2E;margin-top:2px;">VIX {vix.get('close', '--')}</div>
                <div style="font-size:12px;color:#475569;">10Y {tnx.get('close', '--')}% ｜ 道瓊 {fmt_signed(dji.get('change_pct'), 2, '%')} ｜ 羅素 {fmt_signed(rut.get('change_pct'), 2, '%')}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      {spot_block}

      <!-- 5 Dimensions -->
      <tr>
        <td style="padding:16px 22px 0 22px;">
          <div style="font-size:15px;font-weight:700;color:#141E2E;margin-bottom:8px;">五維度美股環境評分對帳</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #DCE3EE;border-collapse:collapse;">
            <thead>
              <tr style="background:#F7F9FC;">
                <th align="left" style="padding:8px;font-size:12px;color:#64748B;border-bottom:1px solid #CFD9E8;">維度</th>
                <th align="center" style="padding:8px;font-size:12px;color:#64748B;border-bottom:1px solid #CFD9E8;">得分</th>
                <th align="left" style="padding:8px;font-size:12px;color:#64748B;border-bottom:1px solid #CFD9E8;">對帳依據</th>
              </tr>
            </thead>
            <tbody>{dim_rows}</tbody>
          </table>
        </td>
      </tr>

      <!-- Divergence Radar -->
      <tr>
        <td style="padding:18px 22px 0 22px;">
          <div style="font-size:15px;font-weight:700;color:#141E2E;margin-bottom:4px;">跨資產背離與台股連動雷達</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">{radar_items}</table>
        </td>
      </tr>

      <!-- Mag 7 / AI Top 5 -->
      <tr>
        <td style="padding:16px 22px 0 22px;">
          <div style="font-size:15px;font-weight:700;color:#141E2E;margin-bottom:8px;">科技巨頭與 AI 半導體強弱排行</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="49%" valign="top">
                <div style="font-size:12.5px;font-weight:700;color:#C93333;margin-bottom:4px;">強勢領漲前 5</div>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #DCE3EE;border-collapse:collapse;">
                  <tbody>{build_stock_rows(stocks.get('gainers', []))}</tbody>
                </table>
              </td>
              <td width="2%"></td>
              <td width="49%" valign="top">
                <div style="font-size:12.5px;font-weight:700;color:#12805C;margin-bottom:4px;">弱勢領跌前 5</div>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #DCE3EE;border-collapse:collapse;">
                  <tbody>{build_stock_rows(stocks.get('losers', []))}</tbody>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      <!-- Playbook -->
      <tr>
        <td style="padding:18px 22px 0 22px;">
          <div style="font-size:15px;font-weight:700;color:#141E2E;margin-bottom:8px;">下一個交易日戰術劇本</div>
          {scenario_items}
        </td>
      </tr>

      <!-- Footer -->
      <tr>
        <td style="padding:18px 22px;background:#F7F9FC;border-top:1px solid #DCE3EE;margin-top:16px;">
          <div style="font-size:12px;color:#64748B;line-height:1.7;">
            本早報由 <strong>美股盤門 US Market War Room</strong> 自動彙整 Yahoo Finance 公開行情產出，僅供個人研究與複盤參考，不構成任何投資建議。<br/>
            公開互動戰情室（手機／電腦皆可開）：<a href="https://yongi1029-max.github.io/market-warroom/us/" style="color:#1D63B8;">美股盤門公開版</a> ｜ <a href="https://yongi1029-max.github.io/market-warroom/tw/" style="color:#A66C12;">台股盤門公開版</a>
          </div>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>
"""


def get_subject(report: Dict[str, Any]) -> str:
    date_str = report.get("date", "")
    spx = report.get("indices", {}).get("spx", {})
    sox = report.get("indices", {}).get("sox", {})
    reg = report.get("market_regime", {})
    s_pct = spx.get("change_pct", 0)
    sox_pct = sox.get("change_pct", 0)
    score = reg.get("score", 0)
    s_str = f"+{score}" if score > 0 else str(score)
    return (
        f"美股盤門早報｜{date_str}｜SPX {spx.get('close', 0):,.0f}（{s_pct:+.2f}%）"
        f"｜SOX {sox_pct:+.2f}%｜環境分 {s_str}（{reg.get('label', '')}）"
    )


def main() -> int:
    date_arg = sys.argv[1] if len(sys.argv) > 1 else None
    if not date_arg:
        idx = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
        date_arg = idx["latest"]
    report = json.loads((DAILY_DIR / f"{date_arg}.json").read_text(encoding="utf-8"))
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    html_out = OUT_DIR / f"us_newsletter_{date_arg}.html"
    html_out.write_text(render_email_html(report), encoding="utf-8")
    print(f"美股 HTML 早報已產出：{html_out}")
    print(f"主旨：{get_subject(report)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
