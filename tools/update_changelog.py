#!/usr/bin/env python3
"""data-changelog.json から js/data-changelog.js を生成する。

曲追加時は data-changelog.json の先頭側（新しい順）に
{"date": "YYYY-MM-DD", "artist": "...", "songs": ["曲名", ...]}
を追記してからこのスクリプトを実行する。
merge-wave.py 経由の追加では自動で追記・再生成される。
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def write_js(entries):
    path = os.path.join(ROOT, "js", "data-changelog.js")
    with open(path, "w", encoding="utf-8") as f:
        f.write("// 最近追加された曲の履歴（元データ: data-changelog.json、tools/update_changelog.py で生成）\n")
        f.write("window.OTO_CHANGELOG = ")
        json.dump(entries, f, ensure_ascii=False, indent=1)
        f.write(";\n")


def load_entries():
    path = os.path.join(ROOT, "data-changelog.json")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_entries(entries):
    path = os.path.join(ROOT, "data-changelog.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=1)
        f.write("\n")
    write_js(entries)


def append_additions(new_songs, date):
    """新規追加曲（dictのリスト）をアーティストごとにまとめて履歴の先頭へ。"""
    if not new_songs:
        return
    by_artist = {}
    for s in new_songs:
        by_artist.setdefault(s["artist"], []).append(s["title"])
    entries = load_entries()
    added = [
        {"date": date, "artist": artist, "songs": titles}
        for artist, titles in by_artist.items()
    ]
    # 同日・同アーティストの既存エントリがあれば曲名をマージする
    for entry in added:
        for old in entries:
            if old["date"] == entry["date"] and old["artist"] == entry["artist"]:
                for t in entry["songs"]:
                    if t not in old["songs"]:
                        old["songs"].append(t)
                break
        else:
            entries.insert(0, entry)
    entries.sort(key=lambda e: e["date"], reverse=True)
    save_entries(entries)


if __name__ == "__main__":
    entries = load_entries()
    write_js(entries)
    print("changelog entries", len(entries),
          "songs", sum(len(e["songs"]) for e in entries))
