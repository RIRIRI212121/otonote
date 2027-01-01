# オトノート 計測（GA4）

測定ID: `G-2JX14QF9G6`（プロパティ「オトノート」）。
2026-12-23にGTM経由から直接タグ（gtag.js）に一本化した。GTMコンテナ（GTM-NF85H659）の中身はこのGA4だけだったためで、プロパティ・測定IDは同じなので過去データは連続している。

## カスタムイベント（js/analytics.js）

個人を特定できる情報（メモ・音域の数値）は送らない。検索語は曲名・アーティスト名の需要把握のため送る（2026-12-27に方針変更。0件検索が検索の23%に達し、中身が分からないと曲追加の優先順位が付けられなかったため）。

| イベント | 意味 | 主なパラメータ |
|---|---|---|
| onboarding_start | 初回設定の開始 | entry: first / redo / fresh（?fresh=1お試しモード） |
| onboarding_method_select | 初回設定で音域の決め方を選択 | method: ratings（曲から推定）/ voice（歌声で測る）, entry: choice / voice_switch（測定をやめて曲推定へ切替） |
| onboarding_complete | 初回設定の完了 | method: ratings / voice / preset / skip, rated_count |
| onboarding_step | 初回設定の各画面表示（2027-01-01追加。離脱箇所の特定用。同一画面の再描画では送らず、戻る操作で再表示された場合は再度送る） | field: welcome / gender / method_choice / aptitude（得意度質問）/ ratings（曲評価）/ voice_intro（測定開始画面）/ voice_mic_request（測定開始ボタン押下＝マイク許可直前）/ voice_mic_error（マイク不可・不許可）/ voice_phase_chest_high（地声高音）/ voice_phase_chest_low（地声低音）/ voice_phase_falsetto（裏声）/ result（結果画面）, method: ratings / voice / none（方式未選択）, entry: first / redo / fresh（歌声測定内は onboarding） |
| range_estimate | 曲評価から音域推定を実行 | rated_count |
| key_estimate_complete | 曲＋キーから音域推定を実行（2026-12-29追加） | comfort: easy（余裕）/ just（ちょうど）/ giri（ギリギリ）, shift: キー変更（-6〜+6） |
| key_estimate_register | キー推定の結果を音域に登録 | comfort, shift（同上） |
| profile_tune_suggest | 歌った感想と判定の食い違いから音域微調整を提案（音域タブ表示、同一提案はセッション1回） | field: chestLow / chestHigh / chestLimit / falsettoHigh, action: up / down, count（根拠曲数） |
| profile_tune_apply | 微調整提案を適用 | field, action, count |
| profile_tune_dismiss | 微調整提案を断る（30日間再提案しない） | field, action, count |
| voice_measure_start | 歌声測定を開始（マイク許可後） | entry: onboarding / profile（音域タブ） |
| voice_measure_complete | 歌声測定が結果画面まで到達 | entry: onboarding / profile |
| voice_measure_register | 測定結果を音域に登録 | entry: onboarding / profile |
| share_image_create | 音域シェア画像を生成（シート表示） | area: profile（音域タブ）/ voice_result（測定結果）/ onboarding（初回設定内の測定結果） |
| share_image_save | シェア画像を保存・共有 | area: 同上, method: download / share |
| song_search | 曲検索（入力停止後、同一語はセッション1回） | search_area, search_term, result_count, query_length |
| search_no_results | 検索結果0件 | 同上 |
| song_rating | 余裕／ギリギリ／無理の評価 | rating, area |
| note_save | マイノート登録・解除 | action: add / remove, status |
| note_status_change | 歌ってみたい／歌った／お気に入り変更 | status |
| changelog_open | おすすめ上部「最近の追加」を開く | count（前回確認以降の新着曲数） |
| changelog_song_click | 「最近の追加」の曲名をタップして曲検索へ | artist_name |
| artist_page_click | アーティスト絞り込み時の音域カードからアーティスト別音域ページ（/artist/<slug>.html）へ | artist_name |
| today_mode_open | マイノート上部「今日歌う曲」を開く | count（リストの曲数） |
| today_list_add | 今日歌う曲リストに追加 | area: recommend / profile / mynote / today（当日パネル内の追加）, count |
| today_list_remove | 今日歌う曲リストから外す | area: recommend / profile / mynote / today |
| today_song_done | 当日モードで歌ったチェック／解除 | action: done / undone |
| favorite_artist_add | お気に入り歌手の追加 | artist_name, method: heart / input |
| manual_song_add | 曲の手動追加 | rating |
| filter_apply | 絞り込み適用 | filter_type（judgement / tag / era）, filter_value（tag の場合: hype=盛り上がる / calm=しっとり / known=みんな知ってる / duet / falsetto。旧 standard は known に統合、2026-12-28〜） |
| tab_view | タブ切替 | tab_name |
| more_songs_click | 「もっと見る」 | area |
| contact_form_click | お問い合わせ／曲追加リクエストフォームを開く | source: settings / mynote / recommend_no_results / mynote_no_results |
| install_click | ホーム画面追加ボタン | - |
| transfer_qr_create | 引き継ぎQR作成 | - |

ピアノ鍵盤による音域設定は2026-12-29に削除したため、`piano_range_set` / `piano_to_recommend` は同日以降送信されない（過去データにのみ存在）。

`?fresh=1`（初期状態で試せるお試しモード、保存されない）で開いた場合、全カスタムイベントに `fresh_mode: 1` が付く。通常利用の集計からは除外して読む。

読み方: page_view → onboarding_start → onboarding_complete が新規ユーザーのファネル。
オンボーディング内の離脱は onboarding_step を field 別に並べると分かる（welcome → gender → method_choice → aptitude → ratings → result、歌声測定は method_choice → voice_intro → voice_mic_request → voice_measure_start（マイク許可後）→ voice_phase_* → voice_measure_complete（結果表示）→ result）。field / method / entry は登録済みカスタムディメンションなので、GA側の追加登録は不要。
song_rating / note_save が「使われている」証拠、search_no_results が曲追加の優先順位の材料になる。

イベントスコープのカスタムディメンションは2026-12-27に登録済み（14件）:
search_term, search_area, rating, artist_name, entry, method, action, status,
tab_name, filter_type, filter_value, area, source, field。
登録前のデータには遡って適用されないため、パラメータ別の内訳は2026-12-27以降分から読める。

## 投稿別UTM（TikTok）

投稿ごとにQRコードと固定コメントのURLを変えて、どの投稿から来たか分ける。

- utm_source: `tiktok`（固定）
- utm_medium: `qr`（スライドのQR）/ `comment`（固定コメントのURL）/ `profile`（プロフィールリンク）
- utm_campaign: `YYYYMM_テーマ`（例: `202612_higedan`）。投稿日が確定していれば `YYYYMMDD_テーマ`
- utm_content: `slide7` / `pinned` など置き場所

例:
- QR: `https://otonote.vercel.app/?utm_source=tiktok&utm_medium=qr&utm_campaign=202612_higedan&utm_content=slide7`
- 固定コメント: `https://otonote.vercel.app/?utm_source=tiktok&utm_medium=comment&utm_campaign=202612_higedan&utm_content=pinned`

URL生成: `python3 tools/utm_url.py 202612_higedan`（QR用とコメント用を両方出す）。
QR画像はそのURLから生成する（例: `npx qrcode -o qr.png "<URL>"`）。

アプリ側は、GAがUTMを読み取った後にアドレスバーからUTMを消す（js/analytics.js）。
ブックマークや共有で再訪までTikTok経由に数えられるのを防ぐため。
