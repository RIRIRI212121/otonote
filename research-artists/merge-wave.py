#!/usr/bin/env python3
"""Usage: python3 merge-wave.py wave6  (merges research-artists/wave6/batch-[0-9]*.json)"""
import json, glob, re, sys, os, datetime
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
import update_changelog
wave = sys.argv[1]
def norm(t): return re.sub(r'[\s　＝=]', '', str(t)).lower()
existing = json.load(open('data-research.json'))
new = []
for f in sorted(glob.glob(f'research-artists/{wave}/batch-[0-9]*.json')):
    new += json.load(open(f))
keys = {(norm(s['title']), norm(s['artist'])) for s in existing}
new = [s for s in new if (norm(s['title']), norm(s['artist'])) not in keys]
used = {s['id'] for s in existing if s.get('id')}
n = len([s for s in existing if str(s.get('id', '')).startswith('artist-')])
for s in new:
    n += 1; sid = f"artist-{n}"
    while sid in used:
        n += 1; sid = f"artist-{n}"
    used.add(sid); s['id'] = sid
all_songs = existing + new
all_songs.sort(key=lambda s: (s.get('damRank') is None, s.get('damRank') or 999, s['artist'], s['title']))
json.dump(all_songs, open('data-research.json', 'w'), ensure_ascii=False, indent=1)
with open('js/data-researched.js', 'w') as f:
    f.write("// 音域データ（出典・自信度付き、1曲ずつ確認して登録）\n// DAM週間TOP100＋年間アーティストTOP20の人気曲。元データ: data-research.json\n")
    f.write("window.OTO_SONGS_RESEARCHED = ")
    json.dump(all_songs, f, ensure_ascii=False, indent=1); f.write(";\n")
# 最近追加された曲の履歴（data-changelog.json / js/data-changelog.js）にも記録する
update_changelog.append_additions(new, datetime.date.today().isoformat())
print('total researched', len(all_songs), 'added', len(new))
