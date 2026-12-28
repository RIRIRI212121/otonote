# 追加アーティスト波テンプレート

対象アーティスト（2000〜2025年の人気アーティストTOP20出現組）の人気曲30曲を調べ、
既存DBに無い曲の音域データを出典付きで調査する。

手順:
1. 各アーティストの人気曲30曲リストを作成（カラオケ人気優先: JOYSOUND/DAMアーティストページ、
   なければ配信人気曲・代表曲ランキング。出典URL記録）。リストを
   research-artists/extra-<wave>-songs.json に保存。
2. 既存DB（data-research.json + js/data.js の曲名|アーティスト）と重複する曲を除く。
3. 残りの曲を10曲前後のバッチで並列調査し、research-artists/wave<N>/batch-*.json に保存。

スキーマ: data-research.json と同じ
{title, artist, album|null, damRank:null, chestLow, chestHigh, falsettoHigh|null,
 centerLow|null, centerHigh|null, highFreq:"rare"|"frequent"|null,
 highPosition, lowPosition, confidence:"高"|"中"|"低", sourceUrl, note}

MIDI基準: lowA=45, lowB=47, mid1C=48, mid1D=50, mid1E=52, mid1F=53, mid1G=55,
mid1A=57, mid1B=59, mid2C=60, mid2D=62, mid2E=64, mid2F=65, mid2G=67,
hiA=69, hiB=71, hiC=72, hiD=74, hiE=76, hiF=77, hiG=79, hihiA=81, hihiB=83, hihiC=84。
科学的音名 C4=60, A4=69, C5=72 を優先。表記割れはnoteへ。

ルール: 推測で埋めない（null+自信度低）、文章転載しない、シャウト等は除外してnote、
グループ/デュエットは曲全体の音域、albumは確認できた場合のみ、
429時は検索スニペット複数出典一致で記録しnote明記。

追加履歴: merge-wave.py でマージすると、追加曲が data-changelog.json
（js/data-changelog.js に生成）へ日付・アーティスト・曲名で自動記録され、
アプリの「最近の追加」に表示される。merge-wave.py を使わず手で追加した場合は、
data-changelog.json に {"date","artist","songs"} を追記して
python3 tools/update_changelog.py を実行すること。
