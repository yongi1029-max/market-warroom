#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
雲端寄信工具（供 GitHub Actions 呼叫）
讀取環境變數 GMAIL_USER / GMAIL_APP_PASSWORD / RECIPIENT_EMAIL，
將最新台股或美股盤後 JSON 渲染為 HTML 早晚報並透過 Gmail SMTP 寄出。
用法：python scripts/send_cloud_email.py tw|us
"""

import json
import os
import smtplib
import sys
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_ROOT = BASE_DIR.parent / "data"


def send_smtp(sender: str, app_password: str, recipient: str, subject: str, html_body: str, plain_body: str, from_name: str) -> None:
    msg = MIMEMultipart("alternative")
    msg["From"] = f"{from_name} <{sender}>"
    msg["To"] = recipient
    msg["Subject"] = subject
    msg.attach(MIMEText(plain_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=25) as smtp:
        smtp.login(sender, app_password)
        smtp.sendmail(sender, [recipient], msg.as_string())


def main() -> int:
    if len(sys.argv) < 2 or sys.argv[1] not in ("tw", "us"):
        print("用法：python scripts/send_cloud_email.py tw|us", file=sys.stderr)
        return 1

    market = sys.argv[1]
    sender = os.environ.get("GMAIL_USER", "").strip()
    recipient = os.environ.get("RECIPIENT_EMAIL", sender).strip()
    app_password = os.environ.get("GMAIL_APP_PASSWORD", "").replace(" ", "").strip()

    if not sender or not app_password:
        print("[SKIP] 未設定 GMAIL_USER 或 GMAIL_APP_PASSWORD Secrets，略過雲端寄信。")
        return 0

    idx_path = DATA_ROOT / market / "index.json"
    idx = json.loads(idx_path.read_text(encoding="utf-8"))
    latest = idx["latest"]
    report = json.loads((DATA_ROOT / market / "daily" / f"{latest}.json").read_text(encoding="utf-8"))

    if market == "tw":
        from render_tw_email import get_subject, render_email_html
        from_name = "盤門 TAIEX War Room"
    else:
        from render_us_email import get_subject, render_email_html
        from_name = "美股盤門 US War Room"

    subject = get_subject(report)
    html_body = render_email_html(report)
    reg = report.get("market_regime", {})
    plain_body = f"{subject}\n\n{reg.get('headline', '')}\n{reg.get('summary', '')}"

    send_smtp(sender, app_password, recipient, subject, html_body, plain_body, from_name)
    print(f"[OK] 雲端已成功寄出 {market.upper()} {latest} 報表至 {recipient}！")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
