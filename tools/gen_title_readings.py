#!/usr/bin/env python3
"""曲名・アーティスト名のひらがな読みマップを生成する。

生成物:
  js/title-readings.js   (window.OTO_TITLE_READINGS: 曲名 -> 読み)
  js/artist-readings.js  (window.OTO_ARTIST_READINGS: アーティスト名 -> 読み)

0件検索「うたうたい」（歌うたいのバラッドがひらがなで当たらない）、
「ふじいかぜ」（藤井風がひらがなで当たらない、2026-12-31）対策。
読みは検索の追加マッチ条件としてのみ使うため、読みが多少ずれても
既存の検索結果は減らない。明らかな誤読は下の OVERRIDES に足す。

曲・アーティストを追加したら、このスクリプトを1回実行すれば
曲名・アーティスト名の両方の読みが再生成される（手順はここに一本化）。

英語表記アーティストは js/app.js の ARTIST_ALIASES のカタカナ読みを
ひらがな化して取り込む（検索側の正規化でもカタカナ→ひらがな変換は
されるが、読みマップ側にも持たせておく）。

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

# アーティスト名の誤読上書き（アーティスト名 -> 読み。空白区切りで複数可）
ARTIST_OVERRIDES = {
    "EBiDAN (恵比寿学園男子部)": "えびだん えびすがくえんだんしぶ",
    "Official髭男dism": "おふぃしゃるひげだんでぃずむ ひげだん",
    "THE 虎舞竜": "ざとらぶりゅう とらぶりゅう",
    "TK from 凛として時雨": "てぃーけーふろむりんとしてしぐれ りんとしてしぐれ",
    "ずっと真夜中でいいのに。": "ずっとまよなかでいいのに ずとまよ",
    "丁": "てい ちょう",
    "中島美嘉": "なかしまみか なかじまみか",
    "中島義実/ヤング・フレッシュ": "なかじまよしみやんぐふれっしゅ",
    "中西保志": "なかにしやすし",
    "倖田來未": "こうだくみ",
    "優里": "ゆうり",
    "光GENJI": "ひかりげんじ",
    "八代亜紀": "やしろあき",
    "千昌夫": "せんまさお",
    "吉幾三": "よしいくぞう",
    "大山のぶ代": "おおやまのぶよ",
    "寺尾聰": "てらおあきら",
    "家入レオ": "いえいりれお",
    "小林旭": "こばやしあきら",
    "岡本敦郎": "おかもとあつろう",
    "広瀬香美": "ひろせこうみ",
    "手嶌葵": "てしまあおい",
    "日向坂46": "ひなたざか46",
    "村田英雄": "むらたひでお",
    "槇原敬之": "まきはらのりゆき",
    "橋本潮": "はしもとうしお",
    "欧陽菲菲": "おうやんふぃーふぃー",
    "瑛人": "えいと",
    "秋川雅史": "あきかわまさふみ",
    "秦 基博": "はたもとひろ",
    "秦基博": "はたもとひろ",
    "米津玄師": "よねづけんし",
    "米津玄師, 宇多田ヒカル": "よねづけんしうただひかる",
    "米米CLUB": "こめこめくらぶ",
    "緑黄色社会": "りょくおうしょくしゃかい",
    "菅田将暉": "すだまさき",
    "薫と友樹、たまにムック。": "かおるとゆうきたまにむっく",
    "藤本二三吉": "ふじもとふみきち",
    "高峰三枝子": "たかみねみえこ",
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


def collect_artists():
    artists = set()
    data = json.loads((ROOT / "data-research.json").read_text(encoding="utf-8"))
    for song in data:
        artists.add(song["artist"])
    src = (ROOT / "js/data.js").read_text(encoding="utf-8")
    for m in re.finditer(r'"?artist"?\s*:\s*"([^"]+)"', src):
        artists.add(m.group(1))
    return artists


def collect_aliases():
    """js/app.js の ARTIST_ALIASES を読み取り、カタカナ読みをひらがな化する。"""
    src = (ROOT / "js/app.js").read_text(encoding="utf-8")
    m = re.search(r"var ARTIST_ALIASES = \{(.*?)\n  \};", src, re.S)
    aliases = {}
    if not m:
        return aliases
    for key, val in re.findall(r'"([^"]+)":\s*"([^"]+)"', m.group(1)):
        hira = "".join(
            chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in val
        )
        aliases[key] = hira
    return aliases


def write_map(path, var_name, comment_lines, readings):
    lines = comment_lines + [f"window.{var_name} = {{"]
    items = sorted(readings.items())
    for i, (key, reading) in enumerate(items):
        comma = "," if i < len(items) - 1 else ""
        lines.append(
            "  %s: %s%s"
            % (json.dumps(key, ensure_ascii=False),
               json.dumps(reading, ensure_ascii=False), comma)
        )
    lines.append("};")
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{path}: {len(readings)} entries")


def main():
    kakasi = pykakasi.kakasi()

    # 曲名の読み
    title_readings = {}
    for title in sorted(collect_titles()):
        if not re.search(r"[一-鿿]", title):
            continue
        if title in OVERRIDES:
            title_readings[title] = OVERRIDES[title]
            continue
        reading = "".join(item["hira"] for item in kakasi.convert(title))
        if reading and reading != title:
            # 「君」は曲名では「きみ」が多いので両読みを持たせる（空白区切りで併記）
            if "君" in title and "くん" in reading:
                reading = reading + " " + reading.replace("くん", "きみ")
            title_readings[title] = reading
    write_map(
        ROOT / "js/title-readings.js",
        "OTO_TITLE_READINGS",
        [
            "// 曲名のひらがな読み（tools/gen_title_readings.py で生成、手で編集しない）",
            "// 検索の追加マッチ条件としてのみ使う。読みがずれても既存検索は壊れない",
        ],
        title_readings,
    )

    # アーティスト名の読み（漢字はpykakasi＋上書き、英語表記は別名のひらがな化）
    aliases = collect_aliases()
    artist_readings = {}
    for artist in sorted(collect_artists()):
        parts = []
        if artist in ARTIST_OVERRIDES:
            parts.append(ARTIST_OVERRIDES[artist])
        elif re.search(r"[一-鿿]", artist):
            reading = "".join(item["hira"] for item in kakasi.convert(artist))
            if reading and reading != artist:
                parts.append(reading)
        if artist in aliases:
            parts.append(aliases[artist])
        if parts:
            # 重複する読みを除いて空白区切りで併記
            seen = []
            for part in " ".join(parts).split():
                if part not in seen:
                    seen.append(part)
            artist_readings[artist] = " ".join(seen)
    write_map(
        ROOT / "js/artist-readings.js",
        "OTO_ARTIST_READINGS",
        [
            "// アーティスト名のひらがな読み（tools/gen_title_readings.py で生成、手で編集しない）",
            "// 検索の追加マッチ条件としてのみ使う。読みがずれても既存検索は壊れない",
        ],
        artist_readings,
    )


if __name__ == "__main__":
    main()
