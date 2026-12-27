#!/usr/bin/env python3
"""曲名のひらがな読みマップ js/title-readings.js を生成する。

0件検索「うたうたい」（歌うたいのバラッドがひらがなで当たらない）対策。
読みは検索の追加マッチ条件としてのみ使うため、読みが多少ずれても
既存の検索結果は減らない。明らかな誤読は OVERRIDES に足す。

使い方: pykakasi が入った環境で
  python3 tools/gen_title_readings.py
"""
import json
import re
import sys
from pathlib import Path

try:
    import pykakasi
except ImportError:
    sys.exit("pykakasi が必要です: pip install pykakasi")

ROOT = Path(__file__).resolve().parent.parent

# pykakasi の誤読を直す上書き（曲名 -> 読み）
OVERRIDES = {
    "春泥棒": "はるどろぼう",
    "歌うたいのバラッド": "うたうたいのばらっど",
}


def collect_titles():
    titles = set()
    data = json.loads((ROOT / "data-research.json").read_text(encoding="utf-8"))
    for song in data:
        titles.add(song["title"])
    src = (ROOT / "js/data.js").read_text(encoding="utf-8")
    for m in re.finditer(r'"?title"?\s*:\s*"([^"]+)"', src):
        titles.add(m.group(1))
    return titles


def main():
    kakasi = pykakasi.kakasi()
    readings = {}
    for title in sorted(collect_titles()):
        if not re.search(r"[一-鿿]", title):
            continue
        if title in OVERRIDES:
            readings[title] = OVERRIDES[title]
            continue
        reading = "".join(item["hira"] for item in kakasi.convert(title))
        if reading and reading != title:
            # 「君」は曲名では「きみ」が多いので両読みを持たせる（空白区切りで併記）
            if "君" in title and "くん" in reading:
                reading = reading + " " + reading.replace("くん", "きみ")
            readings[title] = reading

    lines = [
        "// 曲名のひらがな読み（tools/gen_title_readings.py で生成、手で編集しない）",
        "// 検索の追加マッチ条件としてのみ使う。読みがずれても既存検索は壊れない",
        "window.OTO_TITLE_READINGS = {",
    ]
    items = sorted(readings.items())
    for i, (title, reading) in enumerate(items):
        comma = "," if i < len(items) - 1 else ""
        lines.append(
            "  %s: %s%s"
            % (json.dumps(title, ensure_ascii=False),
               json.dumps(reading, ensure_ascii=False), comma)
        )
    lines.append("};")
    out = ROOT / "js/title-readings.js"
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{out}: {len(readings)} titles")


if __name__ == "__main__":
    main()
