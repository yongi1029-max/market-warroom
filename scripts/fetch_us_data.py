#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
美股盤門｜US Market War Room 真實盤後資料抓取與解盤分析引擎
透過 Yahoo Finance 公開 Chart API 抓取四大指數、VIX、美債 10Y、DXY、
11 大產業板塊 ETF 與 Mag 7 / AI 半導體核心個股，自動計算五維度環境評分、
跨資產背離雷達、台股連動風向與明日劇本，輸出至 data/daily/{date}.json。
"""

import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR.parent / "data" / "us"
DAILY_DIR = DATA_DIR / "daily"
INDEX_PATH = DATA_DIR / "index.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
}

CORE_INDICES = [
    ("^GSPC", "標普 500", "S&P 500"),
    ("^NDX", "那斯達克 100", "NASDAQ 100"),
    ("^DJI", "道瓊工業", "Dow Jones"),
    ("^SOX", "費城半導體", "PHLX Semi"),
    ("^RUT", "羅素 2000", "Russell 2000"),
]

MACRO_SYMBOLS = [
    ("^VIX", "VIX 恐慌指數"),
    ("^TNX", "美國 10 年期公債殖利率"),
    ("DX-Y.NYB", "美元指數 DXY"),
    ("GC=F", "黃金期貨"),
    ("BTC-USD", "比特幣 BTC"),
    ("TSM", "台積電 ADR"),
]

SECTOR_ETFS = [
    ("SMH", "半導體 ETF", "進攻"),
    ("XLK", "資訊科技", "進攻"),
    ("XLC", "通訊服務", "進攻"),
    ("XLY", "非必需消費", "進攻"),
    ("XLF", "金融板塊", "循環"),
    ("XLI", "工業板塊", "循環"),
    ("XLE", "能源板塊", "循環"),
    ("XLB", "原物料", "循環"),
    ("XLV", "醫療保健", "防禦"),
    ("XLP", "必需消費", "防禦"),
    ("XLU", "公用事業", "防禦"),
    ("XLRE", "房地產", "防禦"),
]

WATCH_STOCKS = [
    ("NVDA", "輝達 NVIDIA", "AI 晶片"),
    ("TSM", "台積電 ADR", "晶圓代工"),
    ("AAPL", "蘋果 Apple", "消費科技"),
    ("MSFT", "微軟 Microsoft", "雲端 AI"),
    ("GOOGL", "谷歌 Alphabet", "雲端搜尋"),
    ("AMZN", "亞馬遜 Amazon", "電商雲端"),
    ("META", "Meta", "社群 AI"),
    ("TSLA", "特斯拉 Tesla", "電動車"),
    ("AVGO", "博通 Broadcom", "AI 網通"),
    ("AMD", "超微 AMD", "AI 晶片"),
    ("MU", "美光 Micron", "記憶體"),
    ("ASML", "艾司摩爾 ASML", "半導體設備"),
    ("ARM", "安謀 ARM", "晶片架構"),
    ("PLTR", "Palantir", "AI 軟體"),
]


def fetch_symbol_history(symbol: str, retries: int = 2) -> Optional[Dict[str, Any]]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=2mo&interval=1d"
    for attempt in range(retries + 1):
        try:
            r = requests.get(url, headers=HEADERS, timeout=10)
            if r.status_code != 200:
                continue
            payload = r.json()
            res = payload["chart"]["result"][0]
            meta = res.get("meta") or {}
            ts_list = res.get("timestamp") or []
            q = res["indicators"]["quote"][0]
            opens = q.get("open") or []
            highs = q.get("high") or []
            lows = q.get("low") or []
            closes = q.get("close") or []
            vols = q.get("volume") or []

            # 依美東日期 (UTC-5) 去重整理日 K，避免盤中快照或最後一筆 None 造成收盤價失真
            from datetime import timedelta
            et_tz = timezone(timedelta(hours=-5))
            bars_by_date: Dict[str, Dict[str, Any]] = {}
            for i in range(len(ts_list)):
                c = closes[i] if i < len(closes) else None
                if c is None:
                    continue
                d_str = datetime.fromtimestamp(ts_list[i], tz=et_tz).strftime("%Y-%m-%d")
                bars_by_date[d_str] = {
                    "ts": ts_list[i],
                    "date": d_str,
                    "open": float(opens[i]) if i < len(opens) and opens[i] is not None else float(c),
                    "high": float(highs[i]) if i < len(highs) and highs[i] is not None else float(c),
                    "low": float(lows[i]) if i < len(lows) and lows[i] is not None else float(c),
                    "close": float(c),
                    "volume": float(vols[i] or 0.0) if i < len(vols) else 0.0,
                }

            # 以 meta.regularMarketPrice 覆寫／補齊最新交易日收盤價（修正 Yahoo interval=1d 尾筆延遲或 None）
            reg_price = meta.get("regularMarketPrice")
            reg_ts = meta.get("regularMarketTime")
            if reg_price is not None and reg_ts is not None:
                reg_date = datetime.fromtimestamp(reg_ts, tz=et_tz).strftime("%Y-%m-%d")
                existing = bars_by_date.get(reg_date)
                bars_by_date[reg_date] = {
                    "ts": reg_ts,
                    "date": reg_date,
                    "open": existing["open"] if existing else float(reg_price),
                    "high": float(meta.get("regularMarketDayHigh") or (existing["high"] if existing else reg_price)),
                    "low": float(meta.get("regularMarketDayLow") or (existing["low"] if existing else reg_price)),
                    "close": float(reg_price),
                    "volume": float(meta.get("regularMarketVolume") or (existing["volume"] if existing else 0.0)),
                }

            bars = [bars_by_date[k] for k in sorted(bars_by_date.keys())]
            if len(bars) < 2:
                return None

            last = bars[-1]
            prev = bars[-2]
            chg = last["close"] - prev["close"]
            chg_pct = (chg / prev["close"] * 100.0) if prev["close"] else 0.0

            recent_20 = bars[-20:]
            ma20 = sum(b["close"] for b in recent_20) / len(recent_20)
            low_20d_bar = min(recent_20, key=lambda b: b["close"])
            high_20d_bar = max(recent_20, key=lambda b: b["close"])

            prev_vols = [b["volume"] for b in bars[-21:-1] if b["volume"] > 0]
            avg_vol = sum(prev_vols) / len(prev_vols) if prev_vols else (last["volume"] or 1.0)
            vol_ratio = (last["volume"] / avg_vol) if (avg_vol > 0 and last["volume"] > 0) else 1.0

            # RSI 14
            r_closes = [b["close"] for b in bars[-15:]]
            gains, losses = [], []
            for i in range(1, len(r_closes)):
                d = r_closes[i] - r_closes[i - 1]
                gains.append(max(d, 0.0))
                losses.append(max(-d, 0.0))
            if gains and (sum(gains) + sum(losses)) > 0:
                ag = sum(gains) / len(gains)
                al = sum(losses) / len(losses)
                rsi14 = 100.0 - (100.0 / (1.0 + ag / al)) if al > 0 else 100.0
            else:
                rsi14 = 50.0

            # 5 日漲跌幅
            base_5d = bars[-6]["close"] if len(bars) >= 6 else bars[0]["close"]
            chg_5d_pct = ((last["close"] - base_5d) / base_5d * 100.0) if base_5d else 0.0

            # 交易日期（已轉為美東日期）
            low_dt = datetime.fromtimestamp(low_20d_bar["ts"], tz=et_tz)

            return {
                "symbol": symbol,
                "date": last["date"],
                "open": round(last["open"], 2),
                "high": round(last["high"], 2),
                "low": round(last["low"], 2),
                "close": round(last["close"], 2),
                "prev_close": round(prev["close"], 2),
                "change": round(chg, 2),
                "change_pct": round(chg_pct, 2),
                "change_5d_pct": round(chg_5d_pct, 2),
                "ma20": round(ma20, 2),
                "dist_ma20_pct": round(((last["close"] - ma20) / ma20 * 100.0), 2) if ma20 else 0.0,
                "low_20d": round(low_20d_bar["close"], 2),
                "low_20d_date": low_dt.strftime("%m/%d"),
                "high_20d": round(high_20d_bar["close"], 2),
                "volume": int(last["volume"]),
                "vol_ratio": round(vol_ratio, 2),
                "rsi14": round(rsi14, 1),
            }
        except Exception:
            if attempt < retries:
                time.sleep(0.6)
    return None


def fetch_all_quotes() -> Dict[str, Dict[str, Any]]:
    all_symbols = (
        [s[0] for s in CORE_INDICES]
        + [s[0] for s in MACRO_SYMBOLS]
        + [s[0] for s in SECTOR_ETFS]
        + [s[0] for s in WATCH_STOCKS]
    )
    unique_symbols = list(dict.fromkeys(all_symbols))
    results: Dict[str, Dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(fetch_symbol_history, sym): sym for sym in unique_symbols}
        for fut in as_completed(futs):
            sym = futs[fut]
            data = fut.result()
            if data:
                results[sym] = data
    return results


def build_us_report() -> Dict[str, Any]:
    quotes = fetch_all_quotes()
    spx = quotes.get("^GSPC")
    if not spx:
        raise RuntimeError("無法從 Yahoo Finance 取得 S&P 500 (^GSPC) 資料，請確認網路連線或稍後再試。")

    date_iso = spx["date"]
    ndx = quotes.get("^NDX", spx)
    dji = quotes.get("^DJI", spx)
    sox = quotes.get("^SOX", spx)
    rut = quotes.get("^RUT", spx)
    vix = quotes.get("^VIX")
    tnx = quotes.get("^TNX")
    dxy = quotes.get("DX-Y.NYB")
    gold = quotes.get("GC=F")
    btc = quotes.get("BTC-USD")
    tsm = quotes.get("TSM")

    # 11 大板塊
    sectors_items = []
    offense_pcts, defense_pcts = [], []
    for sym, cname, style in SECTOR_ETFS:
        q = quotes.get(sym)
        if not q:
            continue
        rel_spy = round(q["change_pct"] - spx["change_pct"], 2)
        if style == "進攻":
            offense_pcts.append(q["change_pct"])
        elif style == "防禦":
            defense_pcts.append(q["change_pct"])
        sectors_items.append({
            "symbol": sym,
            "name": cname,
            "style": style,
            "close": q["close"],
            "change_pct": q["change_pct"],
            "change_5d_pct": q["change_5d_pct"],
            "rel_spx_pct": rel_spy,
            "vol_ratio": q["vol_ratio"],
            "dist_ma20_pct": q["dist_ma20_pct"],
            "rsi14": q["rsi14"],
        })

    sectors_up = sum(1 for x in sectors_items if x["change_pct"] > 0)
    sectors_down = len(sectors_items) - sectors_up
    avg_offense = sum(offense_pcts) / len(offense_pcts) if offense_pcts else 0.0
    avg_defense = sum(defense_pcts) / len(defense_pcts) if defense_pcts else 0.0
    risk_appetite_spread = round(avg_offense - avg_defense, 2)

    # 五維度環境分數 (-9 ~ +9)
    # 1) VIX & 10Y 殖利率 (-2 ~ +2)
    s_macro = 0
    if vix:
        s_macro += -1 if vix["close"] >= 20 else (1 if vix["close"] <= 15 else 0)
    if tnx:
        s_macro += -1 if tnx["change_pct"] >= 1.5 else (1 if tnx["change_pct"] <= -1.2 else 0)

    # 2) 大盤位階與動能 (-2 ~ +2)
    s_trend = (1 if spx["close"] >= spx["ma20"] else -1) + (
        1 if spx["change_pct"] >= 0.5 else (-1 if spx["change_pct"] <= -0.5 else 0)
    )

    # 3) 半導體與 AI 領先指標 (-2 ~ +2)
    s_semi = (1 if sox["change_pct"] >= 0.8 else (-1 if sox["change_pct"] <= -0.8 else 0)) + (
        1 if sox["close"] >= sox["ma20"] else -1
    )

    # 4) 風格與板塊廣度 (-2 ~ +2)
    s_breadth = (1 if sectors_up >= 8 else (-1 if sectors_down >= 8 else 0)) + (
        1 if risk_appetite_spread >= 0.6 else (-1 if risk_appetite_spread <= -0.6 else 0)
    )

    # 5) 美元與小型股流動性 (-1 ~ +1)
    s_liq = 1 if (rut["change_pct"] > 0 and (not dxy or dxy["change_pct"] <= 0.2)) else (
        -1 if (rut["change_pct"] < -0.5 and (not dxy or dxy["change_pct"] >= 0.2)) else 0
    )

    total_score = max(-9, min(9, s_macro + s_trend + s_semi + s_breadth + s_liq))
    if total_score >= 4:
        label, tone = "偏多進攻", "bullish"
    elif total_score >= 1:
        label, tone = "溫和偏多", "bullish"
    elif total_score <= -4:
        label, tone = "偏空警戒", "bearish"
    elif total_score <= -1:
        label, tone = "震盪偏弱", "bearish"
    else:
        label, tone = "中性整理", "neutral"

    # 台股隔日開盤風向球（SOX + TSM ADR 估算）
    tsm_pct = tsm["change_pct"] if tsm else 0.0
    sox_pct = sox["change_pct"]
    tw_signal_score = round(sox_pct * 0.55 + tsm_pct * 0.45, 2)
    if tw_signal_score >= 1.2:
        tw_verdict = "台股開盤偏多順風"
    elif tw_signal_score <= -1.2:
        tw_verdict = "台股開盤承壓逆風"
    else:
        tw_verdict = "台股開盤中性震盪"

    # 跨資產背離雷達
    signals = [
        {
            "title": "費半與台積電 ADR 連動預警",
            "severity": "high" if abs(tw_signal_score) >= 1.8 else ("medium" if abs(tw_signal_score) >= 0.8 else "low"),
            "metric": f"SOX {sox_pct:+.2f}% ｜ TSM ADR {tsm_pct:+.2f}%",
            "interpretation": f"{tw_verdict}（綜合權重動能 {tw_signal_score:+.2f}%）。費半收 {sox['close']:,.2f} 點，位於 20MA（{sox['ma20']:,.2f}）{'上方' if sox['close'] >= sox['ma20'] else '下方'}，直接定調台股電子權值開盤氣氛。",
        },
        {
            "title": "進攻 vs 防禦板塊輪動差",
            "severity": "high" if abs(risk_appetite_spread) >= 1.2 else "medium",
            "metric": f"進攻 {avg_offense:+.2f}% vs 防禦 {avg_defense:+.2f}%（差值 {risk_appetite_spread:+.2f}%）",
            "interpretation": (
                "資金明顯偏好科技與半導體等進攻型板塊，風險胃納擴張。"
                if risk_appetite_spread >= 0.5
                else (
                    "資金轉往公用事業、醫療與必需消費避險，成長股承壓。"
                    if risk_appetite_spread <= -0.5
                    else "進攻與防禦板塊分歧不大，盤面處於結構整理。"
                )
            ),
        },
        {
            "title": "大盤與小型股廣度對照",
            "severity": "medium" if abs(ndx["change_pct"] - rut["change_pct"]) >= 1.0 else "low",
            "metric": f"NDX {ndx['change_pct']:+.2f}% vs 羅素2000 {rut['change_pct']:+.2f}%",
            "interpretation": (
                "權值科技領漲但小型股落後，漲勢集中於大型巨頭。"
                if ndx["change_pct"] - rut["change_pct"] >= 0.8
                else (
                    "中小型股強於科技權值，市場廣度擴散有利多頭延續。"
                    if rut["change_pct"] - ndx["change_pct"] >= 0.8
                    else "大型權值與中小型股步調大致同步。"
                )
            ),
        },
        {
            "title": "VIX 波動率與美債 10Y 壓力",
            "severity": "high" if (vix and vix["close"] >= 22) else "medium",
            "metric": f"VIX {vix['close'] if vix else '--'}（{vix['change_pct']:+.2f}%）｜ 10Y {tnx['close'] if tnx else '--'}%" if vix else "宏觀報價同步中",
            "interpretation": (
                "恐慌指數高於 20 警戒線，短線波動劇烈，需防範程式單追殺。"
                if (vix and vix["close"] >= 20)
                else "VIX 處於可控區間，公債殖利率未引發系統性估值殺盤。"
            ),
        },
    ]

    # 核心個股列表
    stocks_list = []
    for sym, cname, tag in WATCH_STOCKS:
        q = quotes.get(sym)
        if not q:
            continue
        stocks_list.append({
            "symbol": sym,
            "name": cname,
            "tag": tag,
            "close": q["close"],
            "change_pct": q["change_pct"],
            "change_5d_pct": q["change_5d_pct"],
            "vol_ratio": q["vol_ratio"],
            "dist_ma20_pct": q["dist_ma20_pct"],
            "rsi14": q["rsi14"],
        })

    gainers = sorted(stocks_list, key=lambda x: x["change_pct"], reverse=True)
    losers = sorted(stocks_list, key=lambda x: x["change_pct"])
    top_vol = sorted(stocks_list, key=lambda x: x["vol_ratio"], reverse=True)

    # 焦點異動快訊（量能倍數最高或單日振幅最大）
    spotlight = top_vol[0] if top_vol else None

    sorted_sec = sorted(sectors_items, key=lambda x: x["change_pct"], reverse=True)
    best_sec = sorted_sec[0] if sorted_sec else None
    worst_sec = sorted_sec[-1] if sorted_sec else None

    headline = (
        f"標普 500 收 {spx['close']:,.2f}（{spx['change_pct']:+.2f}%），"
        f"費半 {sox['change_pct']:+.2f}%、台積電 ADR {tsm_pct:+.2f}%｜{tw_verdict}"
    )
    summary = (
        f"美股 {date_iso} 收盤：S&P 500 變動 {spx['change']:+.2f} 點、那斯達克 100 {ndx['change_pct']:+.2f}%、道瓊 {dji['change_pct']:+.2f}%。"
        f"12 大板塊 ETF 上漲 {sectors_up} 檔、下跌 {sectors_down} 檔"
        + (f"，最強為 {best_sec['name']}（{best_sec['change_pct']:+.2f}%）、最弱為 {worst_sec['name']}（{worst_sec['change_pct']:+.2f}%）。" if best_sec and worst_sec else "。")
        + f"VIX 收 {vix['close'] if vix else '--'}、美國 10 年期公債殖利率 {tnx['close'] if tnx else '--'}%，整體環境評分 {total_score:+d} 分（{label}）。"
    )

    support_lv = spx["low_20d"]
    resist_lv = max(spx["ma20"], spx["high_20d"])

    report = {
        "date": date_iso,
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M (台北)"),
        "source_note": "即時同步自 Yahoo Finance 公開美股與總經行情",
        "market_regime": {
            "score": total_score,
            "min": -9,
            "max": 9,
            "label": label,
            "tone": tone,
            "headline": headline,
            "summary": summary,
            "tw_link_verdict": tw_verdict,
            "tw_link_score": tw_signal_score,
            "primary_drivers": [
                f"費半 SOX {sox['change_pct']:+.2f}%",
                f"VIX {vix['close'] if vix else '--'}",
                f"進攻/防禦差 {risk_appetite_spread:+.2f}%",
            ],
            "dimensions": [
                {"name": "恐慌與利率（VIX / 10Y）", "score": s_macro, "max": 2, "detail": f"VIX {vix['close'] if vix else '--'} ｜ 10Y {tnx['close'] if tnx else '--'}% ({tnx['change_pct']:+.2f}%)" if tnx else "無資料"},
                {"name": "標普趨勢與位階", "score": s_trend, "max": 2, "detail": f"SPX {spx['close']:,.1f} ｜ 20MA {spx['ma20']:,.1f} ({spx['dist_ma20_pct']:+.2f}%)"},
                {"name": "費半與 AI 領先動能", "score": s_semi, "max": 2, "detail": f"SOX {sox['change_pct']:+.2f}% ｜ TSM ADR {tsm_pct:+.2f}%"},
                {"name": "板塊廣度與風險偏好", "score": s_breadth, "max": 2, "detail": f"板塊 {sectors_up} 漲 {sectors_down} 跌 ｜ 進攻-防禦 {risk_appetite_spread:+.2f}%"},
                {"name": "小型股與美元流動性", "score": s_liq, "max": 1, "detail": f"羅素2000 {rut['change_pct']:+.2f}% ｜ DXY {dxy['close'] if dxy else '--'}"},
            ],
        },
        "indices": {
            "spx": spx,
            "ndx": ndx,
            "dji": dji,
            "sox": sox,
            "rut": rut,
            "macro": {
                "vix": vix,
                "tnx": tnx,
                "dxy": dxy,
                "gold": gold,
                "btc": btc,
                "tsm": tsm,
            },
            "breadth": {
                "sectors_up": sectors_up,
                "sectors_down": sectors_down,
                "risk_appetite_spread": risk_appetite_spread,
            },
        },
        "divergence_radar": {
            "verdict": tw_verdict,
            "signals": signals,
        },
        "sectors": {
            "summary": f"12 大美股產業板塊上漲 {sectors_up} 個、下跌 {sectors_down} 個；進攻型均漲跌 {avg_offense:+.2f}%、防禦型 {avg_defense:+.2f}%。橫軸為當日漲跌幅、縱軸為相對 S&P 500 超額強度、泡泡大小為 20 日均量倍數。",
            "items": sectors_items,
        },
        "spotlight_alert": (
            {
                "symbol": spotlight["symbol"],
                "name": spotlight["name"],
                "vol_ratio": spotlight["vol_ratio"],
                "change_pct": spotlight["change_pct"],
                "note": f"成交量達近 20 日均量 {spotlight['vol_ratio']:.2f} 倍，單日漲跌 {spotlight['change_pct']:+.2f}%，為焦點追蹤名單中量能異動最顯著個股。",
            }
            if spotlight
            else None
        ),
        "stocks": {
            "all": stocks_list,
            "gainers": gainers[:7],
            "losers": losers[:7],
            "high_vol": top_vol[:7],
        },
        "pillars": [
            {
                "id": "tone",
                "tag": "01 美股定調",
                "badge": label,
                "points": [
                    f"S&P 500 收 {spx['close']:,.2f}（{spx['change_pct']:+.2f}%），那斯達克 100 收 {ndx['close']:,.2f}（{ndx['change_pct']:+.2f}%），道瓊收 {dji['close']:,.2f}（{dji['change_pct']:+.2f}%）。",
                    f"費城半導體指數收 {sox['close']:,.2f}（{sox['change_pct']:+.2f}%），近 5 日累計 {sox['change_5d_pct']:+.2f}%。",
                    f"羅素 2000 小型股收 {rut['close']:,.2f}（{rut['change_pct']:+.2f}%），反映中小型內需資金態度。",
                ],
            },
            {
                "id": "macro",
                "tag": "02 總經與利率",
                "badge": "VIX " + (f"{vix['close']:.2f}" if vix else "--"),
                "points": [
                    f"VIX 恐慌指數收 {vix['close']:.2f}（{vix['change_pct']:+.2f}%），作為短線避險情緒溫度計。" if vix else "VIX 暫無報價。",
                    f"美國 10 年期公債殖利率收 {tnx['close']:.2f}%（單日 {tnx['change_pct']:+.2f}%），直接牽動高估值科技股折現率。" if tnx else "美債 10Y 暫無報價。",
                    f"美元指數 DXY 收 {dxy['close']:.2f}（{dxy['change_pct']:+.2f}%），黃金收 {gold['close']:,.1f}、比特幣 {btc['close']:,.0f}。" if (dxy and gold and btc) else "匯率與避險商品資料已更新。",
                ],
            },
            {
                "id": "sectors",
                "tag": "03 板塊與巨頭",
                "badge": f"板塊 {sectors_up}漲{sectors_down}跌",
                "points": [
                    f"最強板塊：{best_sec['name']}（{best_sec['symbol']}，{best_sec['change_pct']:+.2f}%，量比 {best_sec['vol_ratio']:.2f}x）。" if best_sec else "無板塊資料。",
                    f"最弱板塊：{worst_sec['name']}（{worst_sec['symbol']}，{worst_sec['change_pct']:+.2f}%，量比 {worst_sec['vol_ratio']:.2f}x）。" if worst_sec else "無板塊資料。",
                    f"科技巨頭領漲：{gainers[0]['name']}（{gainers[0]['symbol']} {gainers[0]['change_pct']:+.2f}%）；領跌：{losers[0]['name']}（{losers[0]['symbol']} {losers[0]['change_pct']:+.2f}%）。" if (gainers and losers) else "無個股資料。",
                ],
            },
            {
                "id": "tw_impact",
                "tag": "04 台股連動風向",
                "badge": tw_verdict,
                "points": [
                    f"台積電 ADR（TSM）收 {tsm['close']:.2f} 美元（{tsm['change_pct']:+.2f}%），近 5 日 {tsm['change_5d_pct']:+.2f}%，距 20 日均線 {tsm['dist_ma20_pct']:+.2f}%。" if tsm else "TSM ADR 暫無資料。",
                    f"費半（{sox['change_pct']:+.2f}%）與 TSM ADR（{tsm_pct:+.2f}%）綜合動能為 {tw_signal_score:+.2f}%，定調「{tw_verdict}」。",
                    "建議開盤前對照台指期夜盤收盤位置，並觀察台股 AI 權值與半導體設備族群的跳空缺口是否獲法人承接。",
                ],
            },
        ],
        "playbook": {
            "next_session": "下一個美股交易日與台股開盤劇本",
            "key_levels": [
                {"label": "S&P 500 20日高點壓力", "value": spx["high_20d"], "type": "resistance", "note": "突破視為多頭新一波啟動"},
                {"label": "S&P 500 月線（20MA）", "value": spx["ma20"], "type": "pivot", "note": f"距收盤 {spx['dist_ma20_pct']:+.2f}%，中期多空分水嶺"},
                {"label": "S&P 500 當日收盤", "value": spx["close"], "type": "current", "note": f"RSI14 {spx['rsi14']}・量比 {spx['vol_ratio']:.2f}x"},
                {"label": "S&P 500 20日低點支撐", "value": spx["low_20d"], "type": "support", "note": f"{spx['low_20d_date']} 收盤低點，跌破視為轉弱"},
                {"label": "費半 SOX 收盤 / 20MA", "value": sox["close"], "type": "pivot", "note": f"20MA 位於 {sox['ma20']:,.2f}（差距 {sox['dist_ma20_pct']:+.2f}%）"},
            ],
            "scenarios": [
                {
                    "name": "劇本 A｜科技領漲延續多頭",
                    "condition": f"S&P 500 站穩 {spx['ma20']:,.0f} 之上 + VIX 回落至 18 以下 + 費半與 SMH 量增走強",
                    "action": "順勢關注 AI 晶片（NVDA / AVGO / TSM）與高相對強度進攻板塊，並留意台股半導體供應鏈補漲。",
                    "tone": "bullish",
                },
                {
                    "name": "劇本 B｜殖利率與 VIX 雙升殺盤",
                    "condition": f"S&P 500 跌破 {support_lv:,.0f} + 10Y 殖利率走高 + VIX 突破 22",
                    "action": "高估值科技與費半承壓，降低高 Beta 部位，觀察防禦型板塊（XLU / XLP / XLV）與公債避險訊號。",
                    "tone": "bearish",
                },
                {
                    "name": "劇本 C｜權值整理、風格輪動",
                    "condition": f"S&P 500 於 {support_lv:,.0f}～{resist_lv:,.0f} 區間震盪 + 羅素 2000 或金融工業輪漲",
                    "action": "不追高單日爆量題材股，改以財報基本面與站上 20MA 的相對強勢板塊分批布局。",
                    "tone": "neutral",
                },
            ],
        },
    }
    return report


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
    spx = report["indices"]["spx"]
    existing[date_iso] = {
        "date": date_iso,
        "close": spx["close"],
        "change_pct": spx["change_pct"],
        "score": report["market_regime"]["score"],
        "label": report["market_regime"]["label"],
        "source": "Yahoo Finance 即時同步",
    }
    sorted_dates = sorted(existing.values(), key=lambda x: x["date"], reverse=True)
    index_data = {"latest": sorted_dates[0]["date"], "dates": sorted_dates}
    INDEX_PATH.write_text(json.dumps(index_data, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_path


def main() -> int:
    print("正在從 Yahoo Finance 同步最新美股四大指數、總經、12 大板塊與 Mag 7 行情...")
    try:
        report = build_us_report()
        out = save_report(report)
        spx = report["indices"]["spx"]
        sox = report["indices"]["sox"]
        print(f"同步完成！交易日：{report['date']}，SPX {spx['close']:,.2f}（{spx['change_pct']:+.2f}%），SOX {sox['change_pct']:+.2f}%，已儲存至 {out}")
        return 0
    except Exception as e:
        print(f"[ERROR] 同步失敗：{e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
