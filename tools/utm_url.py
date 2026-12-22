#!/usr/bin/env python3
"""TikTok投稿別のUTM付きURLを出す。

使い方: python3 tools/utm_url.py 202612_higedan
campaign名は YYYYMM_テーマ（投稿日確定なら YYYYMMDD_テーマ）。
QR画像は出てきたURLから生成する: npx qrcode -o qr.png "<QR用URL>"
"""
import sys
from urllib.parse import urlencode

BASE = "https://otonote.vercel.app/"


def url(medium, campaign, content):
    q = urlencode({
        "utm_source": "tiktok",
        "utm_medium": medium,
        "utm_campaign": campaign,
        "utm_content": content,
    })
    return f"{BASE}?{q}"


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    campaign = sys.argv[1]
    print("QR用:        ", url("qr", campaign, "slide7"))
    print("固定コメント用:", url("comment", campaign, "pinned"))
