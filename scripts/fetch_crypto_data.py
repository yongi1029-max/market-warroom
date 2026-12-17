#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
幣門｜Crypto War Room 加密貨幣戰情抓取與分析引擎
1. 透過 Yahoo Finance 抓取 12 檔主流加密貨幣 (BTC/ETH/SOL/BNB/XRP/DOGE 等) 與 4 檔華爾街加密標的 (IBIT/ETHA/MSTR/COIN)
2. 透過 Alternative.me API 抓取官方 Fear & Greed Index (0~100) 與 7 日變化
3. 計算五維度加密多空溫度計、山寨季風向與跨資產雷達，輸出至 data/crypto/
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
DATA_DIR = BASE_DIR.parent / "data" / "crypto"
DAILY_DIR = DATA_DIR / "daily"
INDEX_PATH = DATA_DIR / "index.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
}

COINS = [
    ("BTC-USD", "BTC", "比特幣 Bitcoin", "數位黃金"),
    ("ETH-USD", "ETH", "以太幣 Ethereum", "智慧合約"),
    ("SOL-USD", "SOL", "Solana", "高速公鏈"),
    ("BNB-USD", "BNB", "幣安幣 BNB", "交易所公鏈"),
    ("XRP-USD", "XRP", "瑞波幣 XRP", "跨境支付"),
    ("DOGE-USD", "DOGE", "狗狗幣 Dogecoin", "迷因龍頭"),
    ("ADA-USD", "ADA", "Cardano", "公鏈生態"),
    ("AVAX-USD", "AVAX", "Avalanche", "公鏈生態"),
    ("LINK-USD", "LINK", "Chainlink", "預言機 / RWA"),
    ("DOT-USD", "DOT", "Polkadot", "跨鏈基礎"),
    ("LTC-USD", "LTC", "萊特幣 Litecoin", "支付公鏈"),
    ("BCH-USD", "BCH", "比特幣現金 BCH", "支付公鏈"),
]

WALL_ST_CRYPTO = [
    ("IBIT", "IBIT", "貝萊德比特幣 ETF", "現貨 ETF"),
    ("ETHA", "ETHA", "貝萊德以太幣 ETF", "現貨 ETF"),
    ("MSTR", "MSTR", "Strategy (微策略)", "BTC 儲備股"),
    ("COIN", "COIN", "Coinbase", "合規交易所"),
]


def fetch_fear_greed() -> Dict[str, Any]:
    url = "https://api.alternative.me/fng/?limit=7"
    try:
        r = requests.get(url, headers=HEADERS, timeout=10)
        if r.status_code == 200:
            data = r.json().get("data") or []
            if data:
                curr = int(data[0]["value"])
                prev = int(data[1]["value"]) if len(data) > 1 else curr
                w7 = int(data[-1]["value"])
                cls_map = {
                    "Extreme Fear": "極度恐懼",
                    "Fear": "恐懼",
                    "Neutral": "中性",
                    "Greed": "貪婪",
                    "Extreme Greed": "極度貪婪",
                }
                raw_cls = data[0].get("value_classification", "Neutral")
                return {
                    "value": curr,
                    "prev": prev,
                    "delta_1d": curr - prev,
                    "delta_7d": curr - w7,
                    "label": cls_map.get(raw_cls, raw_cls),
                }
    except Exception:
        pass
    return {"value": 50, "prev": 50, "delta_1d": 0, "delta_7d": 0, "label": "中性"}


def fetch_yahoo_asset(yf_sym: str, code: str, name: str, category: str, group: str) -> Optional[Dict[str, Any]]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{yf_sym}?range=2mo&interval=1d"
    tz = timezone.utc if group == "coin" else timezone(timedelta(hours=-5))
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
            vols = q.get("volume") or []

            bars_by_date: Dict[str, Dict[str, Any]] = {}
            for i in range(len(ts_list)):
                c = closes[i] if i < len(closes) else None
                if c is None:
                    continue
                d_str = datetime.fromtimestamp(ts_list[i], tz=tz).strftime("%Y-%m-%d")
                bars_by_date[d_str] = {
                    "date": d_str,
                    "close": float(c),
                    "volume": float(vols[i] or 0.0) if i < len(vols) else 0.0,
                }

            reg_price = meta.get("regularMarketPrice")
            reg_ts = meta.get("regularMarketTime")
            if reg_price is not None and reg_ts is not None:
                reg_date = datetime.fromtimestamp(reg_ts, tz=tz).strftime("%Y-%m-%d")
                existing = bars_by_date.get(reg_date)
                bars_by_date[reg_date] = {
                    "date": reg_date,
                    "close": float(reg_price),
                    "volume": float(meta.get("regularMarketVolume") or (existing["volume"] if existing else 0.0)),
                }

            bars = [bars_by_date[k] for k in sorted(bars_by_date.keys())]
            if len(bars) < 2:
                return None

            last = bars[-1]
            prev = bars[-2]
            chg_24h = ((last["close"] - prev["close"]) / prev["close"] * 100.0) if prev["close"] else 0.0
            base_7d = bars[-8]["close"] if len(bars) >= 8 else bars[0]["close"]
            chg_7d = ((last["close"] - base_7d) / base_7d * 100.0) if base_7d else 0.0

            recent_20 = bars[-20:]
            ma20 = sum(b["close"] for b in recent_20) / len(recent_20)
            dist_ma20 = ((last["close"] - ma20) / ma20 * 100.0) if ma20 else 0.0
            low_20d = min(b["close"] for b in recent_20)
            high_20d = max(b["close"] for b in recent_20)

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

            digits = 4 if last["close"] < 2 else (2 if last["close"] < 1000 else 1)
            return {
                "code": code,
                "name": name,
                "category": category,
                "group": group,
                "date": last["date"],
                "close": round(last["close"], digits),
                "change_24h_pct": round(chg_24h, 2),
                "change_7d_pct": round(chg_7d, 2),
                "ma20": round(ma20, digits),
                "dist_ma20_pct": round(dist_ma20, 2),
                "high_20d": round(high_20d, digits),
                "low_20d": round(low_20d, digits),
                "vol_ratio": round(vol_ratio, 2),
                "rsi14": round(rsi14, 1),
            }
        except Exception:
            if attempt < 2:
                time.sleep(0.5)
    return None


def build_crypto_report() -> Dict[str, Any]:
    tasks = [(s, c, n, cat, "coin") for s, c, n, cat in COINS] + [
        (s, c, n, cat, "wallst") for s, c, n, cat in WALL_ST_CRYPTO
    ]
    coins_list, wallst_list = [], []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(fetch_yahoo_asset, *t): t for t in tasks}
        for fut in as_completed(futs):
            item = fut.result()
            if not item:
                continue
            if item["group"] == "coin":
                coins_list.append(item)
            else:
                wallst_list.append(item)

    coin_order = {c: i for i, (_, c, _, _) in enumerate(COINS)}
    ws_order = {c: i for i, (_, c, _, _) in enumerate(WALL_ST_CRYPTO)}
    coins_list.sort(key=lambda x: coin_order.get(x["code"], 99))
    wallst_list.sort(key=lambda x: ws_order.get(x["code"], 99))

    fng = fetch_fear_greed()
    by_code = {x["code"]: x for x in coins_list + wallst_list}
    btc = by_code.get("BTC")
    if not btc:
        raise RuntimeError("無法取得比特幣 (BTC-USD) 行情資料")
    eth = by_code.get("ETH", btc)
    sol = by_code.get("SOL", btc)
    ibit = by_code.get("IBIT")
    mstr = by_code.get("MSTR")

    alts = [x for x in coins_list if x["code"] != "BTC"]
    alts_up = sum(1 for x in alts if x["change_24h_pct"] > 0)
    avg_alt_24h = round(sum(x["change_24h_pct"] for x in alts) / len(alts), 2) if alts else 0.0
    alt_spread = round(avg_alt_24h - btc["change_24h_pct"], 2)
    avg_vol_r = round(sum(x["vol_ratio"] for x in coins_list) / len(coins_list), 2) if coins_list else 1.0
    eth_btc_ratio = round(eth["close"] / btc["close"], 5) if btc["close"] else 0.0

    # 五維度加密溫度計 (-9 ~ +9)
    s_fng = 2 if fng["value"] >= 65 else (1 if fng["value"] >= 53 else (-2 if fng["value"] <= 30 else (-1 if fng["value"] <= 45 else 0)))
    s_btc = (1 if btc["close"] >= btc["ma20"] else -1) + (1 if btc["change_24h_pct"] >= 1.5 else (-1 if btc["change_24h_pct"] <= -1.5 else 0))
    s_alt = (1 if alts_up >= 7 else (-1 if alts_up <= 4 else 0)) + (1 if alt_spread >= 0.8 else (-1 if alt_spread <= -0.8 else 0))
    ws_avg = sum(x["change_24h_pct"] for x in wallst_list) / len(wallst_list) if wallst_list else 0.0
    s_ws = 2 if ws_avg >= 2.0 else (1 if ws_avg >= 0.4 else (-2 if ws_avg <= -2.0 else (-1 if ws_avg <= -0.4 else 0)))
    s_vol = 1 if (avg_vol_r >= 1.15 and btc["change_24h_pct"] > 0) else (-1 if (avg_vol_r >= 1.15 and btc["change_24h_pct"] < 0) else 0)

    total_score = max(-9, min(9, s_fng + s_btc + s_alt + s_ws + s_vol))
    if total_score >= 4:
        label, tone = "多頭進攻", "bullish"
    elif total_score >= 1:
        label, tone = "溫和偏多", "bullish"
    elif total_score <= -4:
        label, tone = "恐慌警戒", "bearish"
    elif total_score <= -1:
        label, tone = "震盪偏弱", "bearish"
    else:
        label, tone = "區間盤整", "neutral"

    now_tw = datetime.now(timezone(timedelta(hours=8)))
    date_iso = now_tw.strftime("%Y-%m-%d")

    alt_verdict = (
        "山寨幣強於大餅（資金外溢風險偏好）"
        if alt_spread >= 0.8
        else ("比特幣吸血獨強（防禦集中大餅）" if alt_spread <= -0.8 else "大餅與山寨步調同步")
    )

    signals = [
        {
            "title": "恐懼與貪婪情緒極值偵測",
            "severity": "high" if (fng["value"] <= 25 or fng["value"] >= 75) else "medium",
            "metric": f"Fear & Greed {fng['value']} / 100（{fng['label']}，近7日 {fng['delta_7d']:+d}）",
            "interpretation": (
                "市場落入極度恐懼區，短線恐慌拋壓重但往往接近波段情緒冰點。"
                if fng["value"] <= 25
                else ("市場處於極度貪婪區，留意高槓桿合約清算回吐風險。" if fng["value"] >= 75 else "情緒處於常態區間，以均線位階與資金流為主導。")
            ),
        },
        {
            "title": "BTC vs 山寨幣資金輪動",
            "severity": "medium" if abs(alt_spread) >= 0.8 else "low",
            "metric": f"BTC {btc['change_24h_pct']:+.2f}% vs 山寨均 {avg_alt_24h:+.2f}%（ETH/BTC {eth_btc_ratio}）",
            "interpretation": f"{alt_verdict}；11 檔主流山寨幣今日上漲 {alts_up} 檔、下跌 {len(alts) - alts_up} 檔。",
        },
        {
            "title": "華爾街現貨 ETF 與概念股連動",
            "severity": "high" if abs(ws_avg) >= 3.0 else "medium",
            "metric": f"IBIT {ibit['change_24h_pct']:+.2f}% ｜ MSTR {mstr['change_24h_pct']:+.2f}%" if (ibit and mstr) else f"華爾街均漲跌 {ws_avg:+.2f}%",
            "interpretation": "華爾街比特幣現貨 ETF（IBIT）與微策略（MSTR）代表傳統機構資金進出溫度，常領先或放大加密市場隔日波動。",
        },
        {
            "title": "比特幣關鍵月線位階",
            "severity": "high" if abs(btc["dist_ma20_pct"]) >= 6.0 else "medium",
            "metric": f"BTC ${btc['close']:,.1f} ｜ 20MA ${btc['ma20']:,.1f}（{btc['dist_ma20_pct']:+.2f}%）",
            "interpretation": f"比特幣目前位於 20 日均線{'上方' if btc['close'] >= btc['ma20'] else '下方'}，20 日區間為 ${btc['low_20d']:,.0f} ～ ${btc['high_20d']:,.0f}，RSI14 為 {btc['rsi14']}。",
        },
    ]

    return {
        "date": date_iso,
        "generated_at": now_tw.strftime("%Y-%m-%d %H:%M (台北)"),
        "source_note": "同步自 Yahoo Finance 與 Alternative.me Fear & Greed 公開行情",
        "regime": {
            "score": total_score,
            "min": -9,
            "max": 9,
            "label": label,
            "tone": tone,
            "headline": f"比特幣報 ${btc['close']:,.1f}（{btc['change_24h_pct']:+.2f}%），恐懼貪婪指數 {fng['value']}（{fng['label']}）｜{alt_verdict.split('（')[0]}",
            "summary": f"24H 加密市場焦點：BTC {btc['change_24h_pct']:+.2f}%（7日 {btc['change_7d_pct']:+.2f}%）、ETH ${eth['close']:,.1f}（{eth['change_24h_pct']:+.2f}%）、SOL ${sol['close']:,.2f}（{sol['change_24h_pct']:+.2f}%）。主流山寨幣 {alts_up}/{len(alts)} 檔收紅，華爾街加密標的均變動 {ws_avg:+.2f}%，綜合環境評分 {total_score:+d} 分（{label}）。",
            "dimensions": [
                {"name": "恐懼貪婪情緒", "score": s_fng, "max": 2, "detail": f"F&G {fng['value']}（{fng['label']}，1日 {fng['delta_1d']:+d}）"},
                {"name": "比特幣主趨勢", "score": s_btc, "max": 2, "detail": f"BTC ${btc['close']:,.0f} ｜ 20MA {btc['dist_ma20_pct']:+.2f}%"},
                {"name": "山寨幣廣度輪動", "score": s_alt, "max": 2, "detail": f"上漲 {alts_up}/{len(alts)} 檔 ｜ 強弱差 {alt_spread:+.2f}%"},
                {"name": "華爾街 ETF / 概念股", "score": s_ws, "max": 2, "detail": f"IBIT / ETHA / MSTR / COIN 均 {ws_avg:+.2f}%"},
                {"name": "主流幣量能動能", "score": s_vol, "max": 1, "detail": f"平均量比 {avg_vol_r:.2f}x"},
            ],
        },
        "fng": fng,
        "telemetry": {
            "btc": btc,
            "eth": eth,
            "sol": sol,
            "ibit": ibit,
            "mstr": mstr,
            "eth_btc_ratio": eth_btc_ratio,
            "alts_up": alts_up,
            "alts_total": len(alts),
        },
        "radar": {
            "verdict": alt_verdict.split("（")[0],
            "signals": signals,
        },
        "coins": coins_list,
        "wallst": wallst_list,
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
    btc = report["telemetry"]["btc"]
    existing[date_iso] = {
        "date": date_iso,
        "btc_close": btc["close"],
        "btc_change_pct": btc["change_24h_pct"],
        "fng": report["fng"]["value"],
        "score": report["regime"]["score"],
        "label": report["regime"]["label"],
    }
    sorted_dates = sorted(existing.values(), key=lambda x: x["date"], reverse=True)
    INDEX_PATH.write_text(json.dumps({"latest": sorted_dates[0]["date"], "dates": sorted_dates}, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_path


def main() -> int:
    print("正在同步 12 檔主流加密貨幣、恐懼貪婪指數與華爾街加密標的...")
    try:
        report = build_crypto_report()
        out = save_report(report)
        btc = report["telemetry"]["btc"]
        print(f"同步完成！日期：{report['date']}，BTC ${btc['close']:,.1f}（{btc['change_24h_pct']:+.2f}%），F&G {report['fng']['value']}（{report['fng']['label']}），已儲存至 {out}")
        return 0
    except Exception as e:
        print(f"[ERROR] 加密貨幣同步失敗：{e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
