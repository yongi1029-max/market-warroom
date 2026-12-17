#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ETF 盤門｜TW × US ETF War Room 資料抓取與籌碼分析引擎
1. 透過 Yahoo Finance 抓取台股熱門 ETF（市值/高股息/美債/科技）與美股跨資產 ETF（股/債/金/幣）
2. 透過臺灣證券交易所 T86 抓取當日全市場 ETF（含主動式 ETF 如 00981A/00406A）外資與投信買賣超排行
3. 輸出至 data/etf/daily/{date}.json 並更新 data/etf/index.json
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
DATA_DIR = BASE_DIR.parent / "data" / "etf"
DAILY_DIR = DATA_DIR / "daily"
INDEX_PATH = DATA_DIR / "index.json"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
}

TW_ETFS = [
    ("0050.TW", "0050", "元大台灣50", "市值型"),
    ("006208.TW", "006208", "富邦台50", "市值型"),
    ("0056.TW", "0056", "元大高股息", "高股息"),
    ("00878.TW", "00878", "國泰永續高股息", "高股息"),
    ("00919.TW", "00919", "群益台灣精選高息", "高股息"),
    ("00929.TW", "00929", "復華台灣科技優息", "高股息"),
    ("00713.TW", "00713", "元大台灣高息低波", "高股息"),
    ("00940.TW", "00940", "元大台灣價值高息", "高股息"),
    ("00935.TW", "00935", "野村臺灣新科技50", "科技主題"),
    ("00757.TW", "00757", "統一FANG+", "美股科技"),
    ("00662.TW", "00662", "富邦NASDAQ", "美股科技"),
    ("00679B.TWO", "00679B", "元大美債20年", "長天期美債"),
    ("00687B.TWO", "00687B", "國泰20年美債", "長天期美債"),
    ("00795B.TWO", "00795B", "中信美國公債20年", "長天期美債"),
]

US_ETFS = [
    ("SPY", "SPY", "SPDR 標普 500", "美股大盤"),
    ("QQQ", "QQQ", "Invesco 那斯達克100", "美股科技"),
    ("SMH", "SMH", "VanEck 半導體", "半導體"),
    ("SOXX", "SOXX", "iShares 費城半導體", "半導體"),
    ("IWM", "IWM", "iShares 羅素2000", "小型股"),
    ("SCHD", "SCHD", "嘉信美國紅利股", "高股息"),
    ("TLT", "TLT", "iShares 20年美債", "長天期美債"),
    ("IEF", "IEF", "iShares 7-10年美債", "中期美債"),
    ("GLD", "GLD", "SPDR 黃金信託", "避險商品"),
    ("SLV", "SLV", "iShares 白銀信託", "避險商品"),
    ("IBIT", "IBIT", "貝萊德比特幣 ETF", "加密資產"),
    ("ARKK", "ARKK", "方舟創新 ETF", "成長主題"),
]


def parse_num(val: Any, default: float = 0.0) -> float:
    if val is None:
        return default
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip().replace(",", "").replace("%", "").replace("+", "")
    if not s or s in ("--", "-", "N/A"):
        return default
    try:
        return float(s)
    except ValueError:
        return default


def fetch_yahoo_etf(yf_sym: str, code: str, name: str, category: str, market: str) -> Optional[Dict[str, Any]]:
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{yf_sym}?range=2mo&interval=1d"
    tz = timezone(timedelta(hours=8 if market == "TW" else -5))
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
            chg_pct = ((last["close"] - prev["close"]) / prev["close"] * 100.0) if prev["close"] else 0.0
            base_5d = bars[-6]["close"] if len(bars) >= 6 else bars[0]["close"]
            chg_5d = ((last["close"] - base_5d) / base_5d * 100.0) if base_5d else 0.0
            base_20d = bars[-20]["close"] if len(bars) >= 20 else bars[0]["close"]
            chg_20d = ((last["close"] - base_20d) / base_20d * 100.0) if base_20d else 0.0

            recent_20 = bars[-20:]
            ma20 = sum(b["close"] for b in recent_20) / len(recent_20)
            dist_ma20 = ((last["close"] - ma20) / ma20 * 100.0) if ma20 else 0.0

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

            return {
                "code": code,
                "name": name,
                "category": category,
                "market": market,
                "date": last["date"],
                "close": round(last["close"], 2),
                "change_pct": round(chg_pct, 2),
                "change_5d_pct": round(chg_5d, 2),
                "change_20d_pct": round(chg_20d, 2),
                "dist_ma20_pct": round(dist_ma20, 2),
                "vol_ratio": round(vol_ratio, 2),
                "rsi14": round(rsi14, 1),
            }
        except Exception:
            if attempt < 2:
                time.sleep(0.5)
    return None


def fetch_twse_etf_chips() -> Dict[str, Any]:
    """從證交所 T86 抓取最新交易日全市場 ETF（含主動式 ETF）外資／投信買賣超張數"""
    now_tw = datetime.now(timezone(timedelta(hours=8)))
    t86_date = None
    rows = []

    # 往回最多找 7 天以避開週末與國定假日
    for offset in range(7):
        d = now_tw - timedelta(days=offset)
        ymd = d.strftime("%Y%m%d")
        url = f"https://www.twse.com.tw/rwd/zh/fund/T86?date={ymd}&selectType=0099P&response=json"
        try:
            r = requests.get(url, headers=HEADERS, timeout=14)
            if r.status_code != 200:
                continue
            data = r.json()
            if data.get("stat") != "OK" or not data.get("data"):
                continue
            t86_date = d.strftime("%Y-%m-%d")
            for item in data["data"]:
                if len(item) < 18:
                    continue
                code = str(item[0]).strip()
                name = str(item[1]).strip()
                f_lots = int(round(parse_num(item[4]) / 1000.0))
                t_lots = int(round(parse_num(item[10]) / 1000.0))
                total_lots = int(round(parse_num(item[18]) / 1000.0)) if len(item) > 18 else (f_lots + t_lots)
                rows.append({
                    "code": code,
                    "name": name,
                    "foreign_lots": f_lots,
                    "trust_lots": t_lots,
                    "total_lots": total_lots,
                    "is_active": code.endswith("A") or ("主動" in name),
                })
            break
        except Exception:
            continue

    foreign_buy = sorted([x for x in rows if x["foreign_lots"] > 0], key=lambda x: x["foreign_lots"], reverse=True)[:10]
    foreign_sell = sorted([x for x in rows if x["foreign_lots"] < 0], key=lambda x: x["foreign_lots"])[:10]
    active_etfs = sorted([x for x in rows if x["is_active"]], key=lambda x: abs(x["foreign_lots"]), reverse=True)[:15]
    active_net_lots = sum(x["foreign_lots"] for x in rows if x["is_active"])

    return {
        "t86_date": t86_date,
        "total_etf_count": len(rows),
        "foreign_buy_top10": foreign_buy,
        "foreign_sell_top10": foreign_sell,
        "active_etfs": active_etfs,
        "active_foreign_net_lots": active_net_lots,
    }


def build_etf_report() -> Dict[str, Any]:
    tasks = []
    for yf_sym, code, name, cat in TW_ETFS:
        tasks.append((yf_sym, code, name, cat, "TW"))
    for yf_sym, code, name, cat in US_ETFS:
        tasks.append((yf_sym, code, name, cat, "US"))

    tw_list, us_list = [], []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(fetch_yahoo_etf, *t): t for t in tasks}
        for fut in as_completed(futs):
            item = fut.result()
            if not item:
                continue
            if item["market"] == "TW":
                tw_list.append(item)
            else:
                us_list.append(item)

    # 依原始清單排序
    tw_order = {c: i for i, (_, c, _, _) in enumerate(TW_ETFS)}
    us_order = {c: i for i, (_, c, _, _) in enumerate(US_ETFS)}
    tw_list.sort(key=lambda x: tw_order.get(x["code"], 99))
    us_list.sort(key=lambda x: us_order.get(x["code"], 99))

    chips = fetch_twse_etf_chips()

    # 計算最新資料日
    all_dates = [x["date"] for x in tw_list + us_list]
    if chips.get("t86_date"):
        all_dates.append(chips["t86_date"])
    latest_date = max(all_dates) if all_dates else datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")

    def avg_pct(items: List[Dict[str, Any]], cats: List[str]) -> float:
        vals = [x["change_pct"] for x in items if x["category"] in cats]
        return round(sum(vals) / len(vals), 2) if vals else 0.0

    tw_cap = avg_pct(tw_list, ["市值型", "科技主題"])
    tw_div = avg_pct(tw_list, ["高股息"])
    bond_avg = avg_pct(tw_list + us_list, ["長天期美債", "中期美債"])
    us_tech = avg_pct(us_list, ["美股科技", "半導體"])
    safe_avg = avg_pct(us_list, ["避險商品"])

    # 資金風格判讀
    if us_tech >= 0.8 and tw_cap >= 0.5:
        regime_label, tone = "風險偏好進攻", "bullish"
        headline = f"科技與市值 ETF 雙線領漲（台股市值 {tw_cap:+.2f}%、美股科技 {us_tech:+.2f}%），資金積極擁抱成長股"
    elif bond_avg >= 0.5 and (tw_cap <= -0.5 or us_tech <= -0.5):
        regime_label, tone = "債券避險吸金", "bearish"
        headline = f"美債 ETF 逆勢走強（{bond_avg:+.2f}%），股票成長型 ETF 承壓，資金明顯轉向防禦避險"
    elif tw_div > tw_cap + 0.4:
        regime_label, tone = "高息防禦輪動", "neutral"
        headline = f"高股息 ETF（{tw_div:+.2f}%）表現優於市值型（{tw_cap:+.2f}%），內資偏好息收抗震標的"
    else:
        regime_label, tone = "跨資產均衡整理", "neutral"
        headline = f"台股市值 ETF {tw_cap:+.2f}%、高股息 {tw_div:+.2f}%、美債 {bond_avg:+.2f}%，跨資產資金呈區間輪動"

    # 合併泡泡羅盤資料（精選 16 檔代表性台美 ETF）
    compass_codes = {"0050", "0056", "00878", "00919", "00713", "00935", "00757", "00679B", "SPY", "QQQ", "SMH", "IWM", "SCHD", "TLT", "GLD", "IBIT"}
    compass_items = [x for x in (tw_list + us_list) if x["code"] in compass_codes]

    return {
        "date": latest_date,
        "generated_at": datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d %H:%M (台北)"),
        "source_note": "同步自臺灣證券交易所 T86（ETF 法人籌碼）與 Yahoo Finance 公開行情",
        "regime": {
            "label": regime_label,
            "tone": tone,
            "headline": headline,
            "summary": f"今日跨資產 ETF 平均表現：台股市值／科技 {tw_cap:+.2f}%、台股高股息 {tw_div:+.2f}%、美股科技／半導體 {us_tech:+.2f}%、長天期美債 {bond_avg:+.2f}%、黃金白銀避險 {safe_avg:+.2f}%。證交所最新（{chips.get('t86_date') or latest_date}）共統計 {chips.get('total_etf_count', 0)} 檔上市 ETF，主動式 ETF 外資合計 {chips.get('active_foreign_net_lots', 0):+,} 張。",
        },
        "buckets": {
            "tw_cap_pct": tw_cap,
            "tw_div_pct": tw_div,
            "us_tech_pct": us_tech,
            "bond_pct": bond_avg,
            "safe_pct": safe_avg,
            "active_foreign_net_lots": chips.get("active_foreign_net_lots", 0),
        },
        "compass": compass_items,
        "tw_etfs": tw_list,
        "us_etfs": us_list,
        "chips": chips,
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
    b = report["buckets"]
    existing[date_iso] = {
        "date": date_iso,
        "tw_cap_pct": b["tw_cap_pct"],
        "bond_pct": b["bond_pct"],
        "label": report["regime"]["label"],
        "source": "TWSE T86 + Yahoo Finance",
    }
    sorted_dates = sorted(existing.values(), key=lambda x: x["date"], reverse=True)
    INDEX_PATH.write_text(json.dumps({"latest": sorted_dates[0]["date"], "dates": sorted_dates}, ensure_ascii=False, indent=2), encoding="utf-8")
    return out_path


def main() -> int:
    print("正在同步台美股熱門 ETF 行情與證交所 T86 ETF 法人籌碼...")
    try:
        report = build_etf_report()
        out = save_report(report)
        print(f"同步完成！資料日：{report['date']}，台股 ETF {len(report['tw_etfs'])} 檔、美股 ETF {len(report['us_etfs'])} 檔、T86 上市 ETF {report['chips']['total_etf_count']} 檔，已儲存至 {out}")
        return 0
    except Exception as e:
        print(f"[ERROR] ETF 同步失敗：{e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
