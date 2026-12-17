#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
盤門｜TAIEX War Room HTML 解盤晚報渲染器
將 data/daily/{date}.json 轉為相容 Gmail 行動端與桌面端的 Inline-CSS HTML 晚報。
"""

import html
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR.parent / "data" / "tw"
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


def tw_color(num: Any) -> str:
    try:
        n = float(num)
    except (TypeError, ValueError):
        return "#241E15"
    if n > 0:
        return "#C93333"  # 台股紅漲
    if n < 0:
        return "#12805C"  # 台股綠跌
    return "#5C5346"


def render_email_html(report: Dict[str, Any]) -> str:
    date_str = report.get("date", "")
    gen_at = report.get("generated_at", "")
    reg = report.get("market_regime", {})
    tx = report.get("indices", {}).get("taiex", {})
    otc = report.get("indices", {}).get("otc", {})
    br = report.get("indices", {}).get("breadth", {})
    gl = report.get("indices", {}).get("global", {})
    inst = report.get("institutional", {})
    fo = report.get("futures_options", {})
    radar = report.get("divergence_radar", {})
    pb = report.get("playbook", {})
    dt = report.get("day_trading_alert")

    score = reg.get("score", 0)
    score_str = f"+{score}" if score > 0 else str(score)
    score_color = "#12805C" if score <= -2 else ("#C93333" if score >= 2 else "#A66C12")

    # 五維度表格列
    dim_rows = ""
    for d in reg.get("dimensions", []):
        ds = d.get("score", 0)
        ds_str = f"+{ds}" if ds > 0 else str(ds)
        dim_rows += f"""
        <tr>
          <td style="padding:7px 8px;border-bottom:1px solid #EAE2D3;font-size:13px;color:#17202E;font-weight:600;">{esc(d.get('name'))}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #EAE2D3;font-size:13px;font-family:Consolas,monospace;font-weight:700;color:{tw_color(ds)};text-align:center;">{ds_str} / {esc(d.get('max'))}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #EAE2D3;font-size:12px;color:#5C5346;">{esc(d.get('detail'))}</td>
        </tr>
        """

    # 背離雷達列
    radar_items = ""
    for sig in radar.get("signals", []):
        sev = sig.get("severity", "medium")
        sev_bg = "#E5F5EE" if sev == "high" else "#FBF1DF"
        sev_fg = "#12805C" if sev == "high" else "#9E660D"
        sev_txt = "高度警戒" if sev == "high" else ("重點觀察" if sev == "medium" else "常態")
        radar_items += f"""
        <tr>
          <td style="padding:10px 0;border-bottom:1px dashed #E5DCCB;">
            <div style="margin-bottom:4px;">
              <span style="font-size:14px;font-weight:700;color:#17202E;">{esc(sig.get('title'))}</span>
              <span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:{sev_bg};color:{sev_fg};font-size:11px;font-weight:600;">{sev_txt}</span>
            </div>
            <div style="font-size:12.5px;font-family:Consolas,monospace;color:#A66C12;font-weight:700;margin-bottom:4px;">{esc(sig.get('metric'))}</div>
            <div style="font-size:13px;color:#4A5568;line-height:1.65;">{esc(sig.get('interpretation'))}</div>
          </td>
        </tr>
        """

    # 明日劇本
    scenario_items = ""
    for sc in pb.get("scenarios", []):
        tone = sc.get("tone", "neutral")
        border_c = "#C93333" if tone == "bullish" else ("#12805C" if tone == "bearish" else "#D9A441")
        scenario_items += f"""
        <div style="margin-bottom:10px;padding:12px 14px;background:#F8F4EC;border-left:4px solid {border_c};border-radius:6px;">
          <div style="font-size:14px;font-weight:700;color:#17202E;margin-bottom:4px;">{esc(sc.get('name'))}</div>
          <div style="font-size:12.5px;color:#4A5568;line-height:1.6;"><strong>觸發條件：</strong>{esc(sc.get('condition'))}</div>
          <div style="font-size:12.5px;color:#4A5568;line-height:1.6;margin-top:3px;"><strong>應對策略：</strong>{esc(sc.get('action'))}</div>
        </div>
        """

    # 關鍵價位
    level_rows = ""
    for lv in pb.get("key_levels", []):
        is_cur = lv.get("type") == "current"
        bg = "#FBF3E2" if is_cur else "#FFFFFF"
        val_c = "#C93333" if lv.get("type") == "resistance" else ("#12805C" if lv.get("type") == "support" else "#A66C12")
        level_rows += f"""
        <tr style="background:{bg};">
          <td style="padding:7px 8px;border-bottom:1px solid #EAE2D3;font-size:12.5px;color:#17202E;font-weight:{'700' if is_cur else '500'};">{esc(lv.get('label'))}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #EAE2D3;font-size:13px;font-family:Consolas,monospace;font-weight:700;color:{val_c};text-align:right;">{lv.get('value', 0):,.2f}</td>
          <td style="padding:7px 8px;border-bottom:1px solid #EAE2D3;font-size:12px;color:#5C5346;">{esc(lv.get('note'))}</td>
        </tr>
        """

    # 外資買賣超前 5 精選
    def build_top5_rows(rows: List[Dict[str, Any]], is_buy: bool) -> str:
        if not rows:
            return '<tr><td colspan="3" style="padding:8px;font-size:12px;color:#76879E;">無資料</td></tr>'
        out = ""
        for r in rows[:5]:
            lc = "#C93333" if is_buy else "#12805C"
            lots = r.get("lots", 0)
            pct = r.get("change_pct", 0)
            pct_s = fmt_signed(pct, 2, "%") if pct else "--"
            out += f"""
            <tr>
              <td style="padding:6px 8px;border-bottom:1px solid #EAE2D3;font-size:12.5px;color:#17202E;"><span style="font-family:Consolas,monospace;color:#6C7584;">{esc(r.get('code'))}</span> {esc(r.get('name'))}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #EAE2D3;font-size:12.5px;font-family:Consolas,monospace;font-weight:700;color:{lc};text-align:right;">{lots:+,}</td>
              <td style="padding:6px 8px;border-bottom:1px solid #EAE2D3;font-size:12px;font-family:Consolas,monospace;color:{tw_color(pct)};text-align:right;">{pct_s}</td>
            </tr>
            """
        return out

    dt_block = ""
    if dt:
        dt_block = f"""
        <tr><td style="padding:14px 22px 0 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFF8EB;border:1px solid #E6A23C;border-left:4px solid #D98A1A;border-radius:8px;">
            <tr><td style="padding:12px 16px;font-size:13px;color:#2A2014;line-height:1.65;">
              <strong>當沖異常快訊｜{esc(dt.get('name'))}（{esc(dt.get('code'))}）</strong><br/>
              當沖佔比由 {dt.get('prev_ratio_pct')}% 跳升至 <strong style="font-family:Consolas,monospace;">{dt.get('curr_ratio_pct')}%</strong>（+{dt.get('jump_pp')} 個百分點）。{esc(dt.get('note'))}
            </td></tr>
          </table>
        </td></tr>
        """

    tx_close = tx.get("close", 0.0)
    tx_chg = tx.get("change_points", 0.0)
    tx_pct = tx.get("change_pct", 0.0)
    vol_b = tx.get("volume_billion", 0.0)
    vol_r = tx.get("volume_ratio", 1.0)
    f_oi = fo.get("foreign_tx_oi", 0)
    f_oi_s = f"{f_oi:,} 口" if f_oi else "盤後待補"

    return f"""<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>盤門解盤晚報 {esc(date_str)}</title>
</head>
<body style="margin:0;padding:0;background-color:#EDE7DA;font-family:'Segoe UI','Microsoft JhengHei','PingFang TC',Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#EDE7DA" style="background-color:#EDE7DA;">
  <tr><td align="center" style="padding:24px 10px;">
    <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:640px;max-width:100%;background-color:#FFFDFA;border:1px solid #D8CEBC;border-radius:12px;overflow:hidden;">
      <!-- Header -->
      <tr>
        <td style="background-color:#0F1724;padding:18px 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td>
                <div style="color:#FFFFFF;font-size:19px;font-weight:700;letter-spacing:0.5px;">盤門 TAIEX War Room</div>
                <div style="color:#E0A83B;font-size:11.5px;margin-top:3px;">台股盤後多空戰情晚報</div>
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
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFFFFF;border:1px solid #E5DCCB;border-left:4px solid {score_color};border-radius:10px;">
            <tr><td style="padding:16px 18px;">
              <div style="font-size:12px;color:#6C7584;margin-bottom:6px;">
                盤門多空溫度計：<strong style="color:{score_color};font-size:15px;font-family:Consolas,monospace;">{score_str} / 9</strong>（{esc(reg.get('label'))}）
              </div>
              <div style="font-size:18px;font-weight:700;color:#17202E;line-height:1.4;margin-bottom:8px;">{esc(reg.get('headline'))}</div>
              <div style="font-size:13.5px;color:#4A5568;line-height:1.7;">{esc(reg.get('summary'))}</div>
            </td></tr>
          </table>
        </td>
      </tr>

      <!-- Core Telemetry 2x2 -->
      <tr>
        <td style="padding:14px 22px 0 22px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border-spacing:8px 8px;margin:-8px;">
            <tr>
              <td width="50%" style="background:#F8F4EC;border:1px solid #E5DCCB;border-radius:8px;padding:12px 14px;">
                <div style="font-size:11.5px;color:#6C7584;">加權指數 TAIEX</div>
                <div style="font-size:20px;font-weight:700;font-family:Consolas,monospace;color:{tw_color(tx_chg)};margin-top:2px;">{tx_close:,.2f}</div>
                <div style="font-size:12px;font-family:Consolas,monospace;color:{tw_color(tx_chg)};">{fmt_signed(tx_chg, 2)} ({fmt_signed(tx_pct, 2, '%')})</div>
              </td>
              <td width="50%" style="background:#F8F4EC;border:1px solid #E5DCCB;border-radius:8px;padding:12px 14px;">
                <div style="font-size:11.5px;color:#6C7584;">三大法人合計</div>
                <div style="font-size:20px;font-weight:700;font-family:Consolas,monospace;color:{tw_color(inst.get('total_billion'))};margin-top:2px;">{fmt_signed(inst.get('total_billion'), 1, ' 億')}</div>
                <div style="font-size:12px;color:#5C5346;">外資 {fmt_signed(inst.get('foreign_billion'), 1)} ／ 投信 {fmt_signed(inst.get('trust_billion'), 1)}</div>
              </td>
            </tr>
            <tr>
              <td width="50%" style="background:#F8F4EC;border:1px solid #E5DCCB;border-radius:8px;padding:12px 14px;">
                <div style="font-size:11.5px;color:#6C7584;">成交金額與市場寬度</div>
                <div style="font-size:18px;font-weight:700;font-family:Consolas,monospace;color:#17202E;margin-top:2px;">{vol_b:,.0f} 億（{vol_r:.2f}x）</div>
                <div style="font-size:12px;color:#5C5346;">上漲 {br.get('advancers', 0)} 家 ／ 下跌 {br.get('decliners', 0)} 家</div>
              </td>
              <td width="50%" style="background:#F8F4EC;border:1px solid #E5DCCB;border-radius:8px;padding:12px 14px;">
                <div style="font-size:11.5px;color:#6C7584;">外資台指期與 VIX</div>
                <div style="font-size:18px;font-weight:700;font-family:Consolas,monospace;color:{tw_color(f_oi)};margin-top:2px;">{f_oi_s}</div>
                <div style="font-size:12px;color:#5C5346;">VIX {gl.get('vix', '--')} ／ SOX {fmt_signed(gl.get('sox_change_pct'), 2, '%')}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      {dt_block}

      <!-- 5 Dimensions -->
      <tr>
        <td style="padding:16px 22px 0 22px;">
          <div style="font-size:15px;font-weight:700;color:#17202E;margin-bottom:8px;">五維度環境評分對帳</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E5DCCB;border-radius:8px;border-collapse:collapse;">
            <thead>
              <tr style="background:#F8F4EC;">
                <th align="left" style="padding:8px;font-size:12px;color:#6C7584;border-bottom:1px solid #D8CEBC;">維度</th>
                <th align="center" style="padding:8px;font-size:12px;color:#6C7584;border-bottom:1px solid #D8CEBC;">得分</th>
                <th align="left" style="padding:8px;font-size:12px;color:#6C7584;border-bottom:1px solid #D8CEBC;">對帳依據</th>
              </tr>
            </thead>
            <tbody>{dim_rows}</tbody>
          </table>
        </td>
      </tr>

      <!-- Divergence Radar -->
      <tr>
        <td style="padding:18px 22px 0 22px;">
          <div style="font-size:15px;font-weight:700;color:#17202E;margin-bottom:4px;">主力背離偵測雷達｜{esc(radar.get('verdict'))}</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            {radar_items}
          </table>
        </td>
      </tr>

      <!-- Key Levels + Playbook -->
      <tr>
        <td style="padding:18px 22px 0 22px;">
          <div style="font-size:15px;font-weight:700;color:#17202E;margin-bottom:8px;">關鍵價位階梯與明日劇本（{esc(pb.get('next_session'))}）</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E5DCCB;border-collapse:collapse;margin-bottom:14px;">
            <tbody>{level_rows}</tbody>
          </table>
          {scenario_items}
        </td>
      </tr>

      <!-- Foreign Top 5 Buy / Sell -->
      <tr>
        <td style="padding:16px 22px 0 22px;">
          <div style="font-size:15px;font-weight:700;color:#17202E;margin-bottom:8px;">外資現貨買賣超前 5 精選（單位：張）</div>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="49%" valign="top">
                <div style="font-size:12.5px;font-weight:700;color:#C93333;margin-bottom:4px;">外資買超前 5</div>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E5DCCB;border-collapse:collapse;">
                  <tbody>{build_top5_rows(inst.get('foreign_buy_top10', []), True)}</tbody>
                </table>
              </td>
              <td width="2%"></td>
              <td width="49%" valign="top">
                <div style="font-size:12.5px;font-weight:700;color:#12805C;margin-bottom:4px;">外資賣超前 5</div>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #E5DCCB;border-collapse:collapse;">
                  <tbody>{build_top5_rows(inst.get('foreign_sell_top10', []), False)}</tbody>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      <!-- Footer -->
      <tr>
        <td style="padding:20px 22px;background:#F8F4EC;border-top:1px solid #E5DCCB;margin-top:18px;">
          <div style="font-size:12px;color:#6C7584;line-height:1.7;">
            本晚報由 <strong>盤門 TAIEX War Room</strong> 自動彙整臺灣證券交易所與公開市場資料產出，僅供個人研究與複盤參考，不構成任何投資建議。<br/>
            本機／公開互動戰情室（含產業資金羅盤與土洋對作篩選）：<a href="https://yongi1029-max.github.io/market-warroom/tw/" style="color:#A66C12;">台股盤門公開版</a> ｜ <a href="https://yongi1029-max.github.io/market-warroom/us/" style="color:#1D63B8;">美股盤門公開版</a>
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
    tx = report.get("indices", {}).get("taiex", {})
    reg = report.get("market_regime", {})
    close = tx.get("close", 0)
    pct = tx.get("change_pct", 0)
    sign = "+" if pct > 0 else ""
    score = reg.get("score", 0)
    s_str = f"+{score}" if score > 0 else str(score)
    # Windows cmd 傳遞主旨若含 % 會需跳脫，寫在 JSON/SMTP 或提醒呼叫端處理
    return f"盤門解盤晚報｜{date_str}｜TAIEX {close:,.0f}（{sign}{pct:.2f}%）｜環境分 {s_str}（{reg.get('label', '')}）"


def main() -> int:
    date_arg = sys.argv[1] if len(sys.argv) > 1 else None
    if not date_arg:
        idx = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
        date_arg = idx["latest"]
    report_path = DAILY_DIR / f"{date_arg}.json"
    report = json.loads(report_path.read_text(encoding="utf-8"))
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    html_out = OUT_DIR / f"newsletter_{date_arg}.html"
    html_out.write_text(render_email_html(report), encoding="utf-8")
    print(f"HTML 晚報已產出：{html_out}")
    print(f"主旨：{get_subject(report)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
