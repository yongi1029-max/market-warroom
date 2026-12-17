#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
匯債門｜FX & Bonds Macro War Room 資料抓取與宏觀流動性分析引擎
1. 透過 Yahoo Finance 抓取美國公債殖利率曲線 (^IRX 3M / ^FVX 5Y / ^TNX 10Y / ^TYX 30Y)
2. 抓取主要外匯 (DXY / USD-TWD / USD-JPY / EUR-USD / GBP-USD / USD-CNY / AUD-USD) 與黃金原油
3. 自動計算 10Y-3M 利差、20日前殖利率曲線對照與五維度宏觀流動性評分，輸出至 data/macro/
"""

import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR.parent / "data" / "macro"
DAILY_DIR = DATA_DIR / "daily"
INDEX_PATH = DATA_DIR / "index.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
}

BONDS = [
    ("^IRX", "US3M", "美國 3 個月期公債", "政策利率錨", "3M"),
    ("^FVX", "US5Y", "美國 5 年期公債", "中期利率", "5Y"),
    ("^TNX", "US10Y", "美國 10 年期公債", "全球定價錨", "10Y"),
    ("^TYX", "US30Y", "美國 30 年期公債", "長端通膨預期", "30Y"),
]

FX_PAIRS = [
    ("DX-Y.NYB", "DXY", "美元指數 DXY", "美元強弱總指標", 2),
    ("TWD=X", "USD/TWD", "美元兌台幣", "台股外資熱錢指標", 3),
    ("JPY=X", "USD/JPY", "美元兌日圓", "全球套利交易警報", 2),
    ("EURUSD=X", "EUR/USD", "歐元兌美元", "歐洲景氣風向", 4),
    ("GBPUSD=X", "GBP/USD", "英鎊兌美元", "英國利率風向", 4),
    ("CNY=X", "USD/CNY", "美元兌人民幣", "亞幣連動指標", 4),
    ("AUDUSD=X", "AUD/USD", "澳幣兌美元", "商品風險貨幣", 4),
]

COMMODITIES = [
    ("GC=F", "GOLD", "黃金期貨", "避險與實質利率", 1),
    ("CL=F", "WTI", "WTI 原油期貨", "通膨成本指標", 2),
    ("TLT", "TLT", "20年美債 ETF", "長債價格指標", 2),
]


def fetch_yahoo_series(yf_sym: str, code: str, name: str, tag: str, group: str, digits: int = 3, tenor: str = "") -> Optional[Dict[str, Any]]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{yf_sym}?range=2mo&interval=1d"
    tz = timezone(timedelta(hours=-5))
    for attempt in range(3):
        try:
            r = requests.get(url, headers=HEADERS, timeout=10)
            if r.status_code != 200:
                continue
            payload = r.json()
            res = payload["chart"]["result"][0]
            meta = res.get("meta") or {}
            ts_list = res.get("timestamp") or []
            q = res["indicators"]["quote"][0]
            closes = q.get("close") or []

            bars_by_date: Dict[str, float] = {}
            for i in range(len(ts_list)):
                c = closes[i] if i < len(closes) else None
                if c is None:
                    continue
                d_str = datetime.fromtimestamp(ts_list[i], tz=tz).strftime("%Y-%m-%d")
                bars_by_date[d_str] = float(c)

            reg_price = meta.get("regularMarketPrice")
            reg_ts = meta.get("regularMarketTime")
            if reg_price is not None and reg_ts is not None:
                reg_date = datetime.fromtimestamp(reg_ts, tz=tz).strftime("%Y-%m-%d")
                bars_by_date[reg_date] = float(reg_price)

            dates = sorted(bars_by_date.keys())
            if len(dates) < 2:
                return None

            vals = [bars_by_date[d] for d in dates]
            last_v = vals[-1]
            prev_v = vals[-2]
            v_5d = vals[-6] if len(vals) >= 6 else vals[0]
            v_20d = vals[-20] if len(vals) >= 20 else vals[0]
            ma20 = sum(vals[-20:]) / len(vals[-20:])

            diff_1d = last_v - prev_v
            chg_1d_pct = (diff_1d / prev_v * 100.0) if prev_v else 0.0
            chg_5d_pct = ((last_v - v_5d) / v_5d * 100.0) if v_5d else 0.0
            chg_20d_pct = ((last_v - v_20d) / v_20d * 100.0) if v_20d else 0.0
            dist_ma20_pct = ((last_v - ma20) / ma20 * 100.0) if ma20 else 0.0

            # RSI 14
            r_vals = vals[-15:]
            gains, losses = [], []
            for i in range(1, len(r_vals)):
                d = r_vals[i] - r_vals[i - 1]
                gains.append(max(d, 0.0))
                losses.append(max(-d, 0.0))
            if gains and (sum(gains) + sum(losses)) > 0:
                ag = sum(gains) / len(gains)
                al = sum(losses) / len(losses)
                rsi14 = 100.0 - (100.0 / (1.0 + ag / al)) if al > 0 else 100.0
            else:
                rsi14 = 50.0

            return {
                "code": code,
                "name": name,
                "tag": tag,
                "group": group,
                "tenor": tenor,
                "date": dates[-1],
                "close": round(last_v, digits),
                "prev_close": round(prev_v, digits),
                "val_20d_ago": round(v_20d, digits),
                "diff_1d": round(diff_1d, digits),
                "diff_bp": round(diff_1d * 100.0, 1) if group == "bond" else 0.0,
                "change_1d_pct": round(chg_1d_pct, 2),
                "change_5d_pct": round(chg_5d_pct, 2),
                "change_20d_pct": round(chg_20d_pct, 2),
                "ma20": round(ma20, digits),
                "dist_ma20_pct": round(dist_ma20_pct, 2),
                "rsi14": round(rsi14, 1),
            }
        except Exception:
            if attempt < 2:
                time.sleep(0.5)
    return None


def build_macro_report() -> Dict[str, Any]:
    tasks = []
    for sym, code, name, tag, tenor in BONDS:
        tasks.append((sym, code, name, tag, "bond", 3, tenor))
    for sym, code, name, tag, digits in FX_PAIRS:
        tasks.append((sym, code, name, tag, "fx", digits, ""))
    for sym, code, name, tag, digits in COMMODITIES:
        tasks.append((sym, code, name, tag, "commodity", digits, ""))

    bonds, fx_list, comm_list = [], [], []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(fetch_yahoo_series, *t): t for t in tasks}
        for fut in as_completed(futs):
            item = fut.result()
            if not item:
                continue
            if item["group"] == "bond":
                bonds.append(item)
            elif item["group"] == "fx":
                fx_list.append(item)
            else:
                comm_list.append(item)

    b_ord = {c: i for i, (_, c, _, _, _) in enumerate(BONDS)}
    fx_ord = {c: i for i, (_, c, _, _, _) in enumerate(FX_PAIRS)}
    cm_ord = {c: i for i, (_, c, _, _, _) in enumerate(COMMODITIES)}
    bonds.sort(key=lambda x: b_ord.get(x["code"], 99))
    fx_list.sort(key=lambda x: fx_ord.get(x["code"], 99))
    comm_list.sort(key=lambda x: cm_ord.get(x["code"], 99))

    by_code = {x["code"]: x for x in bonds + fx_list + comm_list}
    us3m = by_code.get("US3M")
    us5y = by_code.get("US5Y")
    us10y = by_code.get("US10Y")
    us30y = by_code.get("US30Y")
    dxy = by_code.get("DXY")
    usdtwd = by_code.get("USD/TWD")
    usdjpy = by_code.get("USD/JPY")
    gold = by_code.get("GOLD")
    wti = by_code.get("WTI")

    spread_10_3m_bp = round((us10y["close"] - us3m["close"]) * 100.0, 1) if (us10y and us3m) else 0.0
    spread_30_5_bp = round((us30y["close"] - us5y["close"]) * 100.0, 1) if (us30y and us5y) else 0.0

    # 五維度宏觀流動性評分 (-9 ~ +9，正分代表流動性寬鬆利股市，負分代表緊縮壓抑風險資產)
    s_10y = 2 if (us10y and us10y["close"] <= 3.9) else (1 if (us10y and us10y["diff_bp"] <= -4) else (-2 if (us10y and us10y["close"] >= 4.6) else (-1 if (us10y and us10y["diff_bp"] >= 4) else 0)))
    s_dxy = 2 if (dxy and dxy["close"] <= 100) else (1 if (dxy and dxy["change_1d_pct"] <= -0.3) else (-2 if (dxy and dxy["close"] >= 106) else (-1 if (dxy and dxy["change_1d_pct"] >= 0.3) else 0)))
    s_curve = 2 if spread_10_3m_bp >= 40 else (1 if spread_10_3m_bp >= 0 else (-2 if spread_10_3m_bp <= -50 else -1))
    s_twd = 2 if (usdtwd and usdtwd["change_5d_pct"] <= -0.4) else (1 if (usdtwd and usdtwd["change_1d_pct"] < 0) else (-2 if (usdtwd and usdtwd["change_5d_pct"] >= 0.6) else (-1 if (usdtwd and usdtwd["change_1d_pct"] > 0.15) else 0)))
    s_jpy = -1 if (usdjpy and usdjpy["change_5d_pct"] <= -1.5) else (1 if (usdjpy and abs(usdjpy["change_5d_pct"]) < 1.0) else 0)

    total_score = max(-9, min(9, s_10y + s_dxy + s_curve + s_twd + s_jpy))
    if total_score >= 4:
        label, tone = "流動性寬鬆", "bullish"
    elif total_score >= 1:
        label, tone = "環境溫和", "bullish"
    elif total_score <= -4:
        label, tone = "高息緊縮警戒", "bearish"
    elif total_score <= -1:
        label, tone = "美元利率偏緊", "bearish"
    else:
        label, tone = "宏觀中性平衡", "neutral"

    now_tw = datetime.now(timezone(timedelta(hours=8)))
    date_iso = now_tw.strftime("%Y-%m-%d")

    curve_status = "正常正斜率" if spread_10_3m_bp >= 0 else "殖利率倒掛警戒"
    twd_status = "台幣偏升（有利外資回流）" if (usdtwd and usdtwd["change_5d_pct"] < 0) else "台幣偏貶（留意熱錢外流）"

    signals = [
        {
            "title": "美國公債殖利率曲線（10Y − 3M）",
            "severity": "high" if spread_10_3m_bp < 0 else "medium",
            "metric": f"10Y {us10y['close']:.3f}% ｜ 3M {us3m['close']:.3f}% ｜ 利差 {spread_10_3m_bp:+.1f} bp" if (us10y and us3m) else "無資料",
            "interpretation": f"目前呈現「{curve_status}」，30Y−5Y 利差為 {spread_30_5_bp:+.1f} bp。10 年期殖利率單日變動 {us10y['diff_bp']:+.1f} bp，直接影響科技股估值折現壓力。" if us10y else "資料更新中。",
        },
        {
            "title": "美元兌台幣（USD/TWD）熱錢溫度",
            "severity": "high" if (usdtwd and abs(usdtwd["change_5d_pct"]) >= 0.6) else "medium",
            "metric": f"USD/TWD {usdtwd['close']:.3f}（單日 {usdtwd['change_1d_pct']:+.2f}% ｜ 5日 {usdtwd['change_5d_pct']:+.2f}%）" if usdtwd else "無資料",
            "interpretation": f"{twd_status}。當美元兌台幣走低（台幣升值）通常伴隨外資匯入台股；反之走高則代表資金撤出或避險需求升溫。",
        },
        {
            "title": "日圓套利交易（USD/JPY）波動監控",
            "severity": "high" if (usdjpy and usdjpy["change_5d_pct"] <= -1.5) else "low",
            "metric": f"USD/JPY {usdjpy['close']:.2f}（單日 {usdjpy['change_1d_pct']:+.2f}% ｜ 5日 {usdjpy['change_5d_pct']:+.2f}%）" if usdjpy else "無資料",
            "interpretation": "日圓若短線急升（USD/JPY 大跌），易觸發全球日圓套利交易（Carry Trade）平倉賣壓，拖累美日台科技股。",
        },
        {
            "title": "美元指數 DXY 與黃金／原油通膨對照",
            "severity": "medium",
            "metric": f"DXY {dxy['close']:.2f} ｜ 黃金 ${gold['close']:,.1f} ｜ 原油 ${wti['close']:.2f}" if (dxy and gold and wti) else "宏觀報價已更新",
            "interpretation": "美元與黃金同步走強常代表地緣或避險情緒升溫；原油走勢則直接牽動美國通膨預期與長端美債殖利率方向。",
        },
    ]

    return {
        "date": date_iso,
        "generated_at": now_tw.strftime("%Y-%m-%d %H:%M (台北)"),
        "source_note": "同步自 Yahoo Finance 全球外匯、美國公債殖利率與大宗商品公開行情",
        "regime": {
            "score": total_score,
            "min": -9,
            "max": 9,
            "label": label,
            "tone": tone,
            "headline": (
                f"美債 10Y 報 {us10y['close']:.3f}%（{us10y['diff_bp']:+.1f} bp），美元指數 {dxy['close']:.2f}、台幣 {usdtwd['close']:.3f}｜{label}"
                if (us10y and dxy and usdtwd)
                else f"匯債宏觀流動性評分 {total_score:+d}（{label}）"
            ),
            "summary": f"美國公債殖利率曲線 10Y−3M 利差為 {spread_10_3m_bp:+.1f} bp（{curve_status}）。美元指數 DXY 收 {dxy['close'] if dxy else '--'}（{dxy['change_1d_pct']:+.2f}%），美元兌台幣 {usdtwd['close'] if usdtwd else '--'}（{twd_status.split('（')[0]}），美元兌日圓 {usdjpy['close'] if usdjpy else '--'}，綜合宏觀流動性評分 {total_score:+d} 分（{label}）。" if dxy else "宏觀數據已更新。",
            "dimensions": [
                {"name": "10Y 美債殖利率壓力", "score": s_10y, "max": 2, "detail": f"US10Y {us10y['close']:.3f}%（單日 {us10y['diff_bp']:+.1f} bp）" if us10y else "--"},
                {"name": "美元指數 DXY 強弱", "score": s_dxy, "max": 2, "detail": f"DXY {dxy['close']:.2f}（{dxy['change_1d_pct']:+.2f}%）" if dxy else "--"},
                {"name": "殖利率曲線利差", "score": s_curve, "max": 2, "detail": f"10Y−3M {spread_10_3m_bp:+.1f} bp（{curve_status}）"},
                {"name": "台幣匯率熱錢方向", "score": s_twd, "max": 2, "detail": f"USD/TWD {usdtwd['close']:.3f}（5日 {usdtwd['change_5d_pct']:+.2f}%）" if usdtwd else "--"},
                {"name": "日圓套利穩定度", "score": s_jpy, "max": 1, "detail": f"USD/JPY {usdjpy['close']:.2f}（5日 {usdjpy['change_5d_pct']:+.2f}%）" if usdjpy else "--"},
            ],
        },
        "yield_curve": {
            "spread_10_3m_bp": spread_10_3m_bp,
            "spread_30_5_bp": spread_30_5_bp,
            "status": curve_status,
            "points": bonds,
        },
        "telemetry": {
            "us10y": us10y,
            "us3m": us3m,
            "dxy": dxy,
            "usdtwd": usdtwd,
            "usdjpy": usdjpy,
            "gold": gold,
            "wti": wti,
        },
        "radar": {
            "verdict": curve_status,
            "signals": signals,
        },
        "bonds": bonds,
        "fx": fx_list,
        "commodities": comm_list,
    }


def save_report(report: Dict[str, Any]) -> Path:
    DAILY_DIR.mkdir(parents=True, exist_ok=True)
    date_iso = report["date"]
    out_path = DAILY_DIR / f"{date_iso}.json"
    out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    index_data = {"latest": date_iso, "dates": []}
    if INDEX_PATH.exists():
        try:
            index_data = json.loads(INDEX_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass

    existing = {item["date"]: item for item in index_data.get("dates", [])}
    t = report["telemetry"]
    existing[date_iso] = {
        "date": date_iso,
        "us10y": t["us10y"]["close"] if t.get("us10y") else 0.0,
        "usdtwd": t["usdtwd"]["close"] if t.get("usdtwd") else 0.0,
        "dxy": t["dxy"]["close"] if t.get("dxy") else 0.0,
        "score": report["regime"]["score"],
        "label": report["regime"]["label"],
    }
    sorted_dates = sorted(existing.values(), key=lambda x: x["date"], reverse=True)
    INDEX_PATH.write_text(json.dumps({"latest": sorted_dates[0]["date"], "dates": sorted_dates}, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_path


def main() -> int:
    print("正在同步美國公債殖利率曲線、主要外匯與黃金原油宏觀行情...")
    try:
        report = build_macro_report()
        out = save_report(report)
        t = report["telemetry"]
        print(
            f"同步完成！日期：{report['date']}，US10Y {t['us10y']['close']:.3f}%，DXY {t['dxy']['close']:.2f}，"
            f"USD/TWD {t['usdtwd']['close']:.3f}，已儲存至 {out}"
        )
        return 0
    except Exception as e:
        print(f"[ERROR] 外匯與美債同步失敗：{e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
