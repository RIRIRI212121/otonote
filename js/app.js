// オトノート アプリ本体
(function () {
  "use strict";
  var L = window.OtoLogic;
  var A = window.OtoAnalytics || { track: function () {}, trackOnce: function () {}, trackSearch: function () {} };
  var REQUEST_FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSdd59ElUghr4DesI2_6y-gslE6srExTm-poaG42o_JAwEcrjA/viewform";
  // フォームの「追加してほしいアーティスト」欄のentry ID。検索語を入れた状態で開く
  var REQUEST_FORM_ARTIST_ENTRY = "entry.2035839980";
  function requestLinkHtml(source, label, term) {
    var url = REQUEST_FORM_URL;
    var t = String(term || "").trim();
    if (t) url += "?usp=pp_url&" + REQUEST_FORM_ARTIST_ENTRY + "=" + encodeURIComponent(t);
    return '<a class="primary-btn contact-link request-link" data-request-source="' + esc(source) +
      '" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(label) + "</a>";
  }
  // 0件検索の「もしかして」候補: 検索語の先頭2文字を含むアーティスト名を出す
  function suggestSimilarHtml(area, rawQuery) {
    var q = normalizeText(rawQuery);
    if (q.length < 2) return "";
    var head = q.slice(0, 2);
    var seen = {}, out = [];
    allSongs().forEach(function (song) {
      if (out.length >= 3 || seen[song.artist]) return;
      if (normalizeText(song.artist).indexOf(head) !== -1) {
        seen[song.artist] = true;
        out.push(song.artist);
      }
    });
    if (!out.length) return "";
    return '<p class="suggest-row">もしかして：' + out.map(function (a) {
      return '<button type="button" class="suggest-chip" data-suggest-area="' + esc(area) +
        '" data-suggest="' + esc(a) + '">' + esc(a) + "</button>";
    }).join("") + "</p>";
  }

  // ---------- 状態（localStorageに保存） ----------
  // ?fresh=1 はお試しモード: 初期状態で開き、保存は一切しない。
  // 既存データ（otonote-v1 / otonote-onboarded / Cookie）には触らないので、
  // 通常URLで開き直せば元のデータに戻る。
  var FRESH = false;
  try { FRESH = new URLSearchParams(location.search).get("fresh") === "1"; } catch (e) {}
  var DEFAULT_PROFILE = { chestLow: 47, chestHigh: 67, chestLimit: 69, falsettoHigh: 72 };
  var state = loadState();

  function freshState() {
    return { profile: Object.assign({}, DEFAULT_PROFILE), saved: {}, calibration: {}, manualSongs: [], favoriteArtists: [], favBoostOff: [], friends: [], gender: null, onboarded: false, today: { date: todayStr(), items: [] }, profileTuneCooldown: {} };
  }
  // ---------- 今日歌う曲（カラオケ当日モード） ----------
  // state.today = { date: "YYYY-MM-DD", items: [{ id, done }] }
  // 日付が変わったらリストは残し、チェックだけリセットする
  // （前日に準備したリストが当日そのまま使えるように）。
  function todayStr() {
    var d = new Date();
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function normalizeToday() {
    if (!state.today || !Array.isArray(state.today.items)) {
      state.today = { date: todayStr(), items: [] };
      return true;
    }
    var changed = false;
    var seen = {};
    state.today.items = state.today.items.filter(function (it) {
      if (!it || !it.id || seen[it.id]) { changed = true; return false; }
      seen[it.id] = true;
      it.done = !!it.done;
      return true;
    });
    if (state.today.date !== todayStr()) {
      state.today.date = todayStr();
      state.today.items.forEach(function (it) { it.done = false; });
      changed = true;
    }
    return changed;
  }
  function isInToday(id) {
    return !!(state.today && state.today.items.some(function (it) { return it.id === id; }));
  }
  function loadState() {
    if (FRESH) return freshState();
    try {
      var raw = localStorage.getItem("otonote-v1");
      if (raw) {
        var s = JSON.parse(raw);
        s.profile = Object.assign({}, DEFAULT_PROFILE, s.profile);
        s.saved = s.saved || {};
        s.calibration = s.calibration || {};
        s.manualSongs = s.manualSongs || [];
        s.favoriteArtists = s.favoriteArtists || [];
        s.favBoostOff = s.favBoostOff || [];
        s.friends = s.friends || [];
        s.profileTuneCooldown = s.profileTuneCooldown || {};
        if (s.onboarded === undefined) s.onboarded = true; // 既存ユーザーは設定済み扱い
        return s;
      }
    } catch (e) { /* 破損時は初期化 */ }
    return freshState();
  }
  function saveState() {
    if (FRESH) return; // お試しモードでは保存しない（既存データを壊さない）
    try { localStorage.setItem("otonote-v1", JSON.stringify(state)); } catch (e) {}
  }
  if (normalizeToday()) saveState(); // 日付が変わっていたらチェックをリセットして保存

  // アプリ収録曲（シード＋調査済み。手動追加曲は含めない）
  function dbSongs() {
    var seen = {};
    var list = [];
    (window.OTO_SONGS || []).concat(window.OTO_SONGS_RESEARCHED || [])
      .forEach(function (s) {
        var key = s.title + "|" + s.artist;
        if (seen[key]) return;
        seen[key] = true;
        list.push(s);
      });
    return list;
  }
  function allSongs() {
    var seen = {};
    var list = [];
    dbSongs().concat(state.manualSongs)
      .forEach(function (s) {
        var key = s.title + "|" + s.artist;
        if (seen[key]) return;
        seen[key] = true;
        list.push(s);
      });
    return list;
  }
  function songById(id) {
    return allSongs().filter(function (s) { return s.id === id; })[0] || null;
  }

  // ---------- 共通描画 ----------
  var LEVEL_LABEL = {
    easy: "① 歌いやすい",
    challenge: "② 挑戦すれば歌える",
    hard: "原曲キーはきつい",
    unknown: "音域データなし"
  };
  var BAR_MIN = 40, BAR_MAX = 79;
  function barPos(midi) {
    return Math.max(0, Math.min(100, (midi - BAR_MIN) / (BAR_MAX - BAR_MIN) * 100));
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // 検索の表記ゆれ吸収: カタカナ→ひらがな、全角英数→半角、空白・記号除去、小文字化
  function normalizeText(s) {
    return String(s == null ? "" : s)
      .replace(/[ァ-ヶ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); })
      .replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .toLowerCase()
      .replace(/[\s　・･\-ー~〜!！?？.,、。'"’“”()（）\[\]【】/／&＆+＋=＝]/g, "");
  }
  // 英語表記アーティストのカタカナ読み・略称（2026-12-27、0件検索「バックナンバー」対策）
  var ARTIST_ALIASES = {
    "back number": "バックナンバー ばっくなんばー",
    "Official髭男dism": "オフィシャルヒゲダンディズム ひげだん ヒゲダン",
    "Mrs. GREEN APPLE": "ミセスグリーンアップル みせす ミセス",
    "Mr.Children": "ミスターチルドレン みすたーちるどれん ミスチル みすちる",
    "SEKAI NO OWARI": "セカイノオワリ せかいのおわり セカオワ せかおわ",
    "ONE OK ROCK": "ワンオクロック わんおくろっく ワンオク わんおく",
    "RADWIMPS": "ラッドウィンプス らっどうぃんぷす ラッド",
    "BUMP OF CHICKEN": "バンプオブチキン ばんぷおぶちきん バンプ",
    "King Gnu": "キングヌー きんぐぬー",
    "Vaundy": "バウンディ ばうんでぃ",
    "Ado": "アド あど",
    "YOASOBI": "ヨアソビ よあそび",
    "aiko": "アイコ あいこ",
    "EXILE": "エグザイル えぐざいる",
    "GReeeeN": "グリーン ぐりーん",
    "L'Arc～en～Ciel": "ラルクアンシエル らるくあんしえる ラルク",
    "Saucy Dog": "サウシードッグ さうしーどっぐ サウシー",
    "Creepy Nuts": "クリーピーナッツ くりーぴーなっつ",
    "Snow Man": "スノーマン すのーまん スノ",
    "SixTONES": "ストーンズ すとーんず スト",
    "King & Prince": "キングアンドプリンス きんぐあんどぷりんす キンプリ きんぷり",
    "KinKi Kids": "キンキキッズ きんききっず キンキ",
    "B'z": "ビーズ びーず",
    "AKB48": "エーケービーフォーティーエイト あきば",
    "AAA": "トリプルエー とりぷるえー",
    "BE:FIRST": "ビーファースト びーふぁーすと",
    "BTS": "ビーティーエス ぼうだん 防弾少年団",
    "IVE": "アイヴ あいゔ",
    "LE SSERAFIM": "ルセラフィム るせらふぃむ ルセラ",
    "NiziU": "ニジュー にじゅー",
    "SEVENTEEN": "セブンティーン せぶんてぃーん セブチ",
    "Stray Kids": "ストレイキッズ すとれいきっず スキズ",
    "TWICE": "トゥワイス とぅわいす",
    "FRUITS ZIPPER": "フルーツジッパー ふるーつじっぱー ふるっぱー",
    "CUTIE STREET": "キューティーストリート きゅーてぃーすとりーと きゅーすと",
    "M!LK": "ミルク みるく",
    "Novelbright": "ノーベルブライト のーべるぶらいと",
    "My Hair is Bad": "マイヘアーイズバッド まいへあ マイヘア",
    "This is LAST": "ディスイズラスト でぃすいずらすと",
    "sumika": "スミカ すみか",
    "imase": "イマセ いませ",
    "tuki.": "ツキ つき",
    "tani yuuki": "タニユウキ たにゆうき",
    "Nissy": "ニッシー にっしー",
    "iLiFE!": "アイライフ あいらいふ",
    "Sunny Girl": "サニーガール さにーがーる",
    "＝LOVE": "イコールラブ いこーるらぶ イコラブ",
    "=LOVE": "イコールラブ いこーるらぶ イコラブ",
    "≠ME": "ノットイコールミー のっといこーるみー ノイミー のいみー",
    "SUPER BEAVER": "スーパービーバー すーぱーびーばー",
    "WANIMA": "ワニマ わにま",
    "DISH//": "ディッシュ でぃっしゅ",
    "GLAY": "グレイ ぐれい",
    "MISIA": "ミーシャ みーしゃ",
    "LiSA": "リサ りさ",
    "miwa": "ミワ みわ",
    "ano": "アノ あの あのちゃん",
    "wacci": "ワッチ わっち",
    "flumpool": "フランプール ふらんぷーる",
    "Omoinotake": "オモイノタケ おもいのたけ",
    "HoneyWorks": "ハニーワークス はにーわーくす ハニワ",
    "KANA-BOON": "カナブーン かなぶーん",
    "ASIAN KUNG-FU GENERATION": "アジアンカンフージェネレーション あじかん アジカン",
    "ORANGE RANGE": "オレンジレンジ おれんじれんじ",
    "Aqua Timez": "アクアタイムズ あくあたいむず",
    "DREAMS COME TRUE": "ドリームズカムトゥルー どりかむ ドリカム",
    "SMAP": "スマップ すまっぷ",
    "三代目 J SOUL BROTHERS": "さんだいめじぇいそうるぶらざーず 三代目",
    "GENERATIONS": "ジェネレーションズ じぇねれーしょんず ジェネ",
    "SHISHAMO": "シシャモ ししゃも",
    "Superfly": "スーパーフライ すーぱーふらい",
    "ZARD": "ザード ざーど",
    "[Alexandros]": "アレキサンドロス あれきさんどろす ドロス",
    "X JAPAN": "エックスジャパン えっくす",
    "THE BLUE HEARTS": "ザブルーハーツ ぶるーはーつ ブルハ",
    "CHAGE and ASKA": "チャゲアンドアスカ ちゃげあす チャゲアス",
    "Every Little Thing": "エブリリトルシング えぶりりとるしんぐ",
    "FUNKY MONKEY BABYS": "ファンキーモンキーベイビーズ ふぁんもん ファンモン",
    "Little Glee Monster": "リトルグリーモンスター りとるぐりーもんすたー リトグリ",
    "MONGOL800": "モンパチ もんぱち",
    "10-FEET": "テンフィート てんふぃーと",
    "Acid Black Cherry": "アシッドブラックチェリー あしっどぶらっくちぇりー",
    "Awesome City Club": "オーサムシティクラブ おーさむしてぃくらぶ",
    "Ayumu Imazu": "アユムイマヅ あゆむいまづ",
    "CANDY TUNE": "キャンディーチューン きゃんでぃーちゅーん きゃんちゅー",
    "HANA": "ハナ はな",
    "AiScReam": "アイスクリーム あいすくりーむ",
    "class": "クラス くらす",
    "globe": "グローブ ぐろーぶ",
    "NEWS": "ニュース にゅーす",
    "SPEED": "スピード すぴーど",
    "WANDS": "ワンズ わんず",
    "YUI": "ユイ ゆい",
    "BoA": "ボア ぼあ",
    "AI": "アイ あい",
    "May J.": "メイジェイ めいじぇい",
    "Rihwa": "リファ りふぁ",
    "Foorin": "フーリン ふーりん",
    "BEGIN": "ビギン びぎん",
    "HY": "エイチワイ えいちわい",
    "KAN": "カン かん",
    "KAT-TUN": "カトゥーン かとぅーん",
    "DOMOTO": "ドウモト どうもと",
    "SKRYU": "スクリュ すくりゅ",
    "Da-iCE": "ダイス だいす",
    "SPYAIR": "スパイエアー すぱいえあー",
    "Aimer": "エメ えめ",
    "かりゆし58": "かりゆしごじゅうはち かりゆし",
    "ゴールデンボンバー": "金爆 きんばく",
    "UA": "ウア うあ",
    "ラッツ&スター": "らっつあんどすたー シャネルズ しゃねるず",
    "鈴木鈴木": "すずきすずき",
    "竹内まりや": "たけうちまりや",
    "山口百恵": "やまぐちももえ",
    "中島美嘉": "なかしまみか",
    "徳永英明": "とくながひであき",
    "SIX LOUNGE": "シックスラウンジ しっくすらうんじ"
  };
  function songMatches(song, normalizedQuery) {
    if (!normalizedQuery) return true;
    var alias = ARTIST_ALIASES[song.artist] || "";
    // 曲名のひらがな読みでも当たるようにする（追加条件のみ、既存検索は減らない）
    var reading = (window.OTO_TITLE_READINGS || {})[song.title] || "";
    return normalizeText(song.title + song.artist + alias + reading).indexOf(normalizedQuery) !== -1;
  }

  function rangeBarHtml(song) {
    if (song.chestLow == null || song.chestHigh == null) return "";
    var p = state.profile;
    var html = '<div class="range-bar">';
    html += '<div class="user-band" style="left:' + barPos(p.chestLow) + "%;width:" +
      (barPos(p.chestLimit) - barPos(p.chestLow)) + '%" title="自分の地声範囲（限界まで）"></div>';
    html += '<div class="user-comfort-band" style="left:' + barPos(p.chestLow) + "%;width:" +
      (barPos(p.chestHigh) - barPos(p.chestLow)) + '%" title="余裕で出る範囲"></div>';
    html += '<div class="song-band" style="left:' + barPos(song.chestLow) + "%;width:" +
      Math.max(1.5, barPos(song.chestHigh) - barPos(song.chestLow)) + '%"></div>';
    if (song.falsettoHigh != null && song.falsettoHigh > song.chestHigh) {
      html += '<div class="falsetto-band" style="left:' + barPos(song.chestHigh) + "%;width:" +
        Math.max(1.5, barPos(song.falsettoHigh) - barPos(song.chestHigh)) + '%"></div>';
    }
    html += "</div>";
    // 目盛りラベルはバーと同じ線形位置（barPos）に置く。等間隔配置だと
    // hiB(71)のバー端がhiC(72)ラベルより右に見えるずれが起きる。
    html += '<div class="range-scale">' + [["lowE", 40], ["mid1C", 48], ["mid2C", 60], ["hiC", 72], ["hiG", 79]]
      .map(function (t) {
        return '<span style="left:' + barPos(t[1]) + '%">' + t[0] + "</span>";
      }).join("") + "</div>";
    return html;
  }

  function todayToggleHtml(song) {
    var inToday = isInToday(song.id);
    return '<button class="today-toggle-btn' + (inToday ? " active" : "") +
      '" data-today-toggle="' + esc(song.id) + '" aria-pressed="' + inToday + '">' +
      (inToday ? "✓ 今日のリスト入り" : "🎤 今日歌う曲に入れる") + "</button>";
  }

  function songCardHtml(song, opts) {
    opts = opts || {};
    var judged = L.judgeSong(state.profile, song);
    var level = judged.original.level;
    var isSaved = !!state.saved[song.id];
    var html = '<article class="song-card" data-song-id="' + esc(song.id) + '">';
    html += '<div class="song-head">';
    var isFav = isFavoriteArtist(song.artist);
    html += '<div class="song-head-main"><div class="song-title">' + esc(song.title) + "</div>" +
       '<div class="song-artist"><button class="song-artist-name" data-artist-filter="' + esc(song.artist) + '" title="' + esc(song.artist) + 'の曲だけ表示">' + esc(song.artist) + "</button>" +
      '<button class="artist-fav-btn' + (isFav ? " active" : "") + '" data-fav-artist="' + esc(song.artist) +
      '" aria-label="' + esc(song.artist) + 'をお気に入り' + (isFav ? "解除" : "登録") + '" title="お気に入りの歌手に' +
      (isFav ? "登録済み（押すと解除）" : "登録") + '">' + (isFav ? "♥" : "♡") + "</button></div>" +
      (song.album ? '<div class="song-album">『' + esc(song.album) + "』</div>" : "") +
      "</div>";
    html += '<button class="register-btn' + (isSaved ? " registered" : "") + '" data-register="' + esc(song.id) + '">' +
      (isSaved ? "登録済み" : "登録") + "</button>";
    html += "</div>";

    html += '<div class="judge-row">';
    if (song.damRank) html += '<span class="rank-badge">DAM週間 ' + song.damRank + "位</span>";
    html += '<span class="judge-badge judge-' + level + '">' + LEVEL_LABEL[level] + "</span>";
    (song.moodTags || []).forEach(function (t) {
      if (t === "hype") html += '<span class="mood-badge mood-hype">盛り上がる</span>';
      if (t === "calm") html += '<span class="mood-badge mood-calm">しっとり</span>';
    });
    var myRating = state.calibration[song.id];
    if (myRating) {
      html += '<span class="rating-badge rating-' + myRating + '">' +
        { easy: "余裕で歌える", giri: "ギリギリ歌える", muri: "無理だった" }[myRating] + "</span>";
    }
    if (judged.recommended) {
      var sh = judged.recommended.shift;
      html += '<span class="key-badge">キー' + (sh > 0 ? "+" + sh : sh) + "なら" +
        (judged.recommended.level === "easy" ? "①歌いやすい" : "②挑戦圏") + "</span>";
    } else if (judged.noKeyFits) {
      html += '<span class="range-text">音域の幅が広く、キー変更でも収まりにくい曲</span>';
    }
    if (song.chestLow != null) {
      html += '<span class="range-text">地声 ' + L.karaokeName(song.chestLow) + "〜" + L.karaokeName(song.chestHigh) +
        (song.falsettoHigh != null ? " / 裏声 " + L.karaokeName(song.falsettoHigh) + "まで" : "") + "</span>";
    }
    html += "</div>";

    html += rangeBarHtml(song);
    html += '<button class="detail-toggle" data-detail="' + esc(song.id) + '">詳細・評価</button>';
    html += '<div class="song-detail" hidden>';
    if (judged.original.reasons.length) {
      // 理由は原曲キーでの判定。キー変更の表示と混ざらないよう見出しを付ける
      if (judged.recommended) html += '<div class="reasons-label">原曲キーでは</div>';
      html += '<ul class="reasons">' + judged.original.reasons.map(function (r) {
        return "<li>" + esc(r) + "</li>";
      }).join("") + "</ul>";
    }
    // カードから直接評価（原曲キーでの感覚）。無理を付けるとおすすめから消える
    html += '<div class="card-rating"><span class="card-rating-label">原曲キーで</span>' +
      [["easy", "余裕"], ["giri", "ギリギリ"], ["muri", "無理"]].map(function (pair) {
        return '<button class="rating-btn' + (myRating === pair[0] ? " active" : "") +
          '" data-cal-song="' + esc(song.id) + '" data-rating="' + pair[0] + '">' + pair[1] + "</button>";
      }).join("") + "</div>";
    // 当日リストへの追加。登録曲カードでは下のコントロール側に出すので二重にしない
    if (!opts.noteControls) html += '<div class="today-toggle-row">' + todayToggleHtml(song) + "</div>";
    html += detailHtml(song, judged) + "</div>";

    if (opts.noteControls) html += noteControlsHtml(song);
    html += "</article>";
    return html;
  }

  // 最高音・最低音・裏声最高音を1行にまとめる（カラオケ表記＋音階名）
  function rangeLineHtml(range, song, withPosition) {
    var parts = [];
    if (range.chestHigh != null) {
      parts.push("最高 " + L.fullNoteLabel(range.chestHigh) +
        (withPosition && song.highPosition ? "（" + esc(song.highPosition) + "）" : ""));
    }
    if (range.chestLow != null) {
      parts.push("最低 " + L.fullNoteLabel(range.chestLow) +
        (withPosition && song.lowPosition ? "（" + esc(song.lowPosition) + "）" : ""));
    }
    if (range.falsettoHigh != null) {
      parts.push("裏声最高 " + L.fullNoteLabel(range.falsettoHigh));
    }
    return parts.join("／");
  }

  function detailHtml(song, judged) {
    var rows = [];
    var originalLine = rangeLineHtml(L.shiftedRange(song, 0), song, true);
    if (originalLine) rows.push(["原曲キー", originalLine]);
    // おすすめキーで歌った場合の最高音・最低音（原曲キーと同じなら出さない）
    var rec = judged && judged.recommended;
    if (rec && rec.shift !== 0) {
      var shiftedLine = rangeLineHtml(L.shiftedRange(song, rec.shift), song, false);
      if (shiftedLine) {
        rows.push(["キー" + (rec.shift > 0 ? "+" + rec.shift : rec.shift) + "なら", shiftedLine]);
      }
    }
    if (song.centerLow != null && song.centerHigh != null) {
      rows.push(["中心音域", L.karaokeName(song.centerLow) + "〜" + L.karaokeName(song.centerHigh) + "（原曲キー）"]);
    }
    if (song.highFreq) {
      rows.push(["高音の頻度", { rare: "単発", some: "そこそこ", frequent: "頻出" }[song.highFreq] || song.highFreq]);
    }
    if (song.moodTags && song.moodTags.length) {
      rows.push(["雰囲気", song.moodTags.map(function (t) {
        return { hype: "盛り上がる", calm: "しっとり", known: "みんな知ってる" }[t] || t;
      }).join("・")]);
    }
    if (song.confidence) rows.push(["データ自信度", esc(song.confidence)]);
    if (song.note) rows.push(["注記", esc(song.note)]);
    var links = [];
    if (song.sourceUrl) links.push('<a href="' + esc(song.sourceUrl) + '" target="_blank" rel="noopener">出典</a>');
    links.push('<a href="https://www.google.com/search?q=' +
      encodeURIComponent(song.title + " " + song.artist + " 歌詞") +
      '" target="_blank" rel="noopener">歌詞を検索</a>');
    rows.push(["リンク", links.join(" / ")]);
    return "<dl>" + rows.map(function (r) {
      return "<dt>" + r[0] + "</dt><dd>" + r[1] + "</dd>";
    }).join("") + "</dl>";
  }

  function noteControlsHtml(song) {
    var entry = state.saved[song.id] || {};
    var status = entry.status || "want";
    function opt(v, label) {
      return '<option value="' + v + '"' + (status === v ? " selected" : "") + ">" + label + "</option>";
    }
    return '<div class="note-controls">' +
      '<select data-note-status="' + esc(song.id) + '">' +
      opt("want", "歌ってみたい") + opt("sang", "歌った") + opt("fav", "お気に入り") + "</select>" +
      '<input class="key-input" data-note-key="' + esc(song.id) + '" placeholder="歌ったキー（例: -2）" value="' + esc(entry.sungKey || "") + '">' +
      '<input class="memo-input" data-note-memo="' + esc(song.id) + '" placeholder="感想メモ" value="' + esc(entry.memo || "") + '">' +
      '<button class="delete-btn" data-note-delete="' + esc(song.id) + '">削除</button>' +
      todayToggleHtml(song) +
      "</div>";
  }

  // ---------- おすすめ ----------
  var recommendFilter = "all";
  var recommendLimit = 30;
  var recommendTags = {};
  var recommendEra = null;
  var selectedFavArtist = null;
  var searchLimit = 30;

  function isFavoriteArtist(artist) {
    return (state.favoriteArtists || []).indexOf(artist) !== -1;
  }
  // お気に入り登録はそのままで、おすすめ上位への優先表示だけ止めている歌手
  function isFavBoostOn(artist) {
    return isFavoriteArtist(artist) && (state.favBoostOff || []).indexOf(artist) === -1;
  }
  function renderFavoriteArtists() {
    var favs = state.favoriteArtists || [];
    // おすすめ側: ×はお気に入り削除ではなく、上位優先表示のON/OFF切り替え
    var recommendHtml = favs.map(function (name) {
      var on = isFavBoostOn(name);
      return '<span class="fav-chip' + (on ? "" : " boost-off") + (selectedFavArtist === name ? " selected" : "") +
        '" data-select-fav-artist="' + esc(name) + '">' + (on ? "♥ " : "♡ ") + esc(name) +
        '<button class="fav-chip-remove" data-fav-boost="' + esc(name) + '" aria-label="' +
        esc(name) + 'の上位優先表示を' + (on ? "止める" : "戻す") + '" title="上位優先表示を' +
        (on ? "止める（お気に入りは残ります）" : "戻す") + '">' + (on ? "×" : "＋") + "</button></span>";
    }).join("");
    var recommendChips = document.getElementById("fav-artist-chips");
    if (recommendChips) {
      recommendChips.innerHTML = recommendHtml;
      recommendChips.style.display = favs.length ? "" : "none";
    }
    var list = document.getElementById("artist-list");
    if (list && !list.options.length) {
      var seen = {}, artists = [];
      allSongs().forEach(function (s) {
        if (!seen[s.artist]) { seen[s.artist] = true; artists.push(s.artist); }
      });
      list.innerHTML = artists.sort().map(function (name) {
        return '<option value="' + esc(name) + '"></option>';
      }).join("");
    }
  }

  // 歌いやすさスコア: 自分の地声範囲（緑）に入っている幅が大きく、
  // はみ出している幅が小さいほど高い
  function singabilityScore(song) {
    if (song.chestLow == null || song.chestHigh == null) return -999;
    var p = state.profile;
    var overlap = Math.max(0, Math.min(song.chestHigh, p.chestLimit) - Math.max(song.chestLow, p.chestLow));
    var protrude = Math.max(0, p.chestLow - song.chestLow) + Math.max(0, song.chestHigh - p.chestLimit);
    return overlap - protrude * 2;
  }

  var FEMALE_ARTISTS = ["あいみょん","aiko","中島みゆき","倖田來未","AKB48","Ado","浜崎あゆみ","美空ひばり","西野カナ","＝LOVE","=LOVE","いきものがかり","DREAMS COME TRUE","石川さゆり","高橋洋子","中島美嘉","AI","BoA","太田裕美","一青 窈","MISIA","椎名林檎","Superfly","宇多田ヒカル","岩崎良美","アイナ･ジ･エンド","tuki.","ちゃんみな","広瀬香美","岡本真夜","安室奈美恵","SPEED","モーニング娘。","夏川りみ","島谷ひとみ","大塚愛","ZARD","Every Little Thing","globe","乃木坂46","櫻坂46","日向坂46","TWICE","YOASOBI","ヨルシカ","ずっと真夜中でいいのに。","FRUITS ZIPPER","CUTIE STREET","≠ME","NiziU","LE SSERAFIM","IVE","緑黄色社会","テレサ・テン","松田聖子","レベッカ","小林明子","八代亜紀","PRINCESS PRINCESS","松任谷由実","欧陽菲菲","久保田早紀","イルカ","中森明菜","井上あずみ","薬師丸ひろ子","渡辺真知子","ドリーミング","宇野ゆう子","杏里","松谷祐子","橋本潮","鈴木宏子","斉藤由貴","小柳ルミ子","ちあきなおみ","いしだあゆみ","都はるみ","ザ・ピーナッツ","西田佐知子","ペギー葉山","並木路子","笠置シヅ子","川田正子","神楽坂はん子","高峰三枝子","淡谷のり子","柳井はるみ","藤本二三吉","LiSA","miwa","シェネル","Foorin","絢香","Rihwa","松たか子","阿部真央","AKINO","HANA","CANDY TUNE","AiScReam","SHISHAMO","ストロベリー・フラワー","なこみく＆めるみお(HKT48)","加藤ミリヤ","May J.","手嶌葵","大山のぶ代","イディナ・メンゼル","MACO","Little Glee Monster","天野春子(小泉今日子)","やみの おねえさん","I WiSH","DALI","YUI","ano","相川七瀬","REBECCA","iLiFE!","丁","コレサワ","Aimer","UA","竹内まりや","山口百恵"];
  var MIXED_ARTISTS = ["HY","鈴木聖美 WITH RATS&STAR","石原裕次郎/牧村旬子","コロムビアゆりかご会","中島義実/ヤング・フレッシュ","藤山一郎/奈良光枝","霧島昇/ミス・コロムビア","唱歌","童謡","校歌・学生歌","HoneyWorks","Awesome City Club","童謡・唱歌","クリスマスソング","米津玄師, 宇多田ヒカル","加藤ミリヤ×清水翔太","青山テルマ feat.SoulJa","合唱","パジャマパーティーズ","AAA"];
  function artistGender(artist) {
    if (FEMALE_ARTISTS.indexOf(artist) !== -1) return "female";
    if (MIXED_ARTISTS.indexOf(artist) !== -1) return "other";
    return "male";
  }
  // 同性ボーカル:異性ボーカル = 6:4 で混ぜる（各グループ内の順序は維持）
  function interleaveByGender(items) {
    if (state.gender !== "male" && state.gender !== "female") return items;
    var same = [], other = [], neutral = [];
    items.forEach(function (x) {
      var g = artistGender(x.song.artist);
      if (g === state.gender) same.push(x);
      else if (g === "other") neutral.push(x);
      else other.push(x);
    });
    var pattern = [1,1,0,1,0,1,1,0,1,0]; // 1=同性 0=異性（6:4）
    var out = [], si = 0, oi = 0, pi = 0;
    while (si < same.length || oi < other.length) {
      var wantSame = pattern[pi % pattern.length] === 1;
      pi++;
      if (wantSame && si < same.length) out.push(same[si++]);
      else if (!wantSame && oi < other.length) out.push(other[oi++]);
      else if (si < same.length) out.push(same[si++]);
      else out.push(other[oi++]);
    }
    return out.concat(neutral);
  }

  // アーティストで絞り込んだ時に、収録曲から集計した音域サマリーを小さく表示する。
  // 収録曲の中での最高/最低であり、アーティストの実際の音域そのものではない。
  function renderArtistRangeSummary() {
    var box = document.getElementById("artist-range-summary");
    if (!box) return;
    if (!selectedFavArtist) { box.hidden = true; box.innerHTML = ""; return; }
    var sum = L.artistRangeSummary(dbSongs(), selectedFavArtist);
    function titleText(extreme) {
      var extra = extreme.titles.length > 1 ? " ほか" + (extreme.titles.length - 1) + "曲" : "";
      return "「" + esc(extreme.title) + "」" + extra;
    }
    var rows = [];
    if (sum.chestLow && sum.chestHigh) {
      rows.push('<div class="artist-range-main">地声 <b>' + L.shortNoteLabel(sum.chestLow.midi) +
        "〜" + L.shortNoteLabel(sum.chestHigh.midi) + "</b>" +
        (sum.falsettoHigh ? " / 裏声 <b>" + L.shortNoteLabel(sum.falsettoHigh.midi) + "</b>まで" : "") +
        "</div>");
    }
    if (sum.chestLow) {
      rows.push('<div class="artist-range-row"><span>最低音</span>' +
        L.shortNoteLabel(sum.chestLow.midi) + " " + titleText(sum.chestLow) + "</div>");
    }
    if (sum.chestHigh) {
      rows.push('<div class="artist-range-row"><span>地声最高音</span>' +
        L.shortNoteLabel(sum.chestHigh.midi) + " " + titleText(sum.chestHigh) + "</div>");
    }
    if (sum.falsettoHigh) {
      rows.push('<div class="artist-range-row"><span>裏声最高音</span>' +
        L.shortNoteLabel(sum.falsettoHigh.midi) + " " + titleText(sum.falsettoHigh) + "</div>");
    }
    if (!rows.length) {
      rows.push('<div class="artist-range-row">音域データのある収録曲がまだありません</div>');
    }
    box.hidden = false;
    box.innerHTML =
      '<div class="artist-range-title">🎤 ' + esc(selectedFavArtist) + "の音域（収録曲から）</div>" +
      rows.join("") +
      '<div class="artist-range-note">収録' + sum.totalSongs + "曲中、音域データのある" +
      sum.rangedSongs + "曲から集計。収録曲の中での最高・最低で、実際の音域そのものではありません。</div>";
  }

  // ---------- 最近追加された曲 ----------
  // 履歴は data-changelog.json（js/data-changelog.js に生成）。新しい順。
  // 前回開いた時より新しい追加があれば NEW バッジを出し、開いたら既読にする。
  var changelogOpen = false;
  function changelogEntries() {
    return (window.OTO_CHANGELOG || []).filter(function (e) {
      return e && e.date && e.artist && Array.isArray(e.songs) && e.songs.length;
    });
  }
  function changelogSeenDate() {
    if (FRESH) return "";
    try { return localStorage.getItem("otonote-changelog-seen") || ""; } catch (e) { return ""; }
  }
  function renderChangelog() {
    var box = document.getElementById("changelog-box");
    if (!box) return;
    var entries = changelogEntries();
    if (!entries.length) { box.hidden = true; box.innerHTML = ""; return; }
    var latest = entries[0].date;
    var seen = changelogSeenDate();
    var unseen = entries.filter(function (e) { return e.date > seen; });
    var unseenCount = unseen.reduce(function (n, e) { return n + e.songs.length; }, 0);
    var head = entries.slice(0, 3).map(function (e) {
      return esc(e.artist) + e.songs.length + "曲";
    }).join("・") + (entries.length > 3 ? "…" : "");
    var html =
      '<button type="button" class="changelog-toggle" id="changelog-toggle" aria-expanded="' +
      (changelogOpen ? "true" : "false") + '">' +
      '<span class="changelog-head">🆕 最近の追加：' + head + "</span>" +
      (unseenCount && !changelogOpen
        ? '<span class="changelog-new">NEW ' + unseenCount + "曲</span>" : "") +
      '<span class="changelog-arrow">' + (changelogOpen ? "閉じる▴" : "開く▾") + "</span></button>";
    if (changelogOpen) {
      var lastDate = "";
      html += '<div class="changelog-panel">' + entries.map(function (e) {
        var dateHtml = "";
        if (e.date !== lastDate) {
          lastDate = e.date;
          var parts = e.date.split("-");
          dateHtml = '<div class="changelog-date">' +
            parseInt(parts[1], 10) + "/" + parseInt(parts[2], 10) + " 追加</div>";
        }
        return dateHtml +
          '<div class="changelog-artist">' + esc(e.artist) +
          '<span>' + e.songs.length + "曲</span></div>" +
          '<div class="changelog-songs">' + e.songs.map(function (title) {
            return '<button type="button" class="changelog-song" data-changelog-song="' +
              esc(title) + '" data-changelog-artist="' + esc(e.artist) + '">' +
              esc(title) + "</button>";
          }).join("") + "</div>";
      }).join("") + "</div>";
    }
    box.hidden = false;
    box.innerHTML = html;
    var toggle = document.getElementById("changelog-toggle");
    if (toggle) toggle.addEventListener("click", function () {
      changelogOpen = !changelogOpen;
      if (changelogOpen) {
        A.track("changelog_open", { count: unseenCount });
        if (!FRESH) {
          try { localStorage.setItem("otonote-changelog-seen", latest); } catch (e) {}
        }
      }
      renderChangelog();
    });
    box.querySelectorAll("[data-changelog-song]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        // 音域未登録の曲も見られるよう、マイノートの曲検索で開く
        var title = btn.dataset.changelogSong;
        A.track("changelog_song_click", { artist_name: btn.dataset.changelogArtist });
        var input = document.getElementById("singable-search");
        if (input) input.value = title;
        searchLimit = 30;
        var noteTab = document.querySelector('.tab[data-tab="mynote"]');
        if (noteTab && !noteTab.classList.contains("active")) noteTab.click();
        renderSingable();
        window.scrollTo(0, 0);
      });
    });
  }

  function renderRecommend() {
    var songs = allSongs().slice().sort(function (a, b) {
      var fa = isFavBoostOn(a.artist) ? 0 : 1;
      var fb = isFavBoostOn(b.artist) ? 0 : 1;
      if (fa !== fb) return fa - fb;
      // DAMランキング曲を先に（順位順）、その後は歌いやすさ順
      var ra = a.damRank ? 0 : 1;
      var rb = b.damRank ? 0 : 1;
      if (ra !== rb) return ra - rb;
      if (a.damRank && b.damRank) return a.damRank - b.damRank;
      var diff = singabilityScore(b) - singabilityScore(a);
      if (diff !== 0) return diff;
      return (a.chestHigh || 999) - (b.chestHigh || 999);
    });
    var counts = { easy: 0, challenge: 0, key: 0 };
    var judged = songs.map(function (s) {
      var j = L.judgeSong(state.profile, s);
      if (j.original.level === "easy") counts.easy++;
      if (j.original.level === "challenge") counts.challenge++;
      if (j.recommended) counts.key++;
      return { song: s, judged: j };
    });
    var searchEl = document.getElementById("recommend-search");
    var q = searchEl ? normalizeText(searchEl.value) : "";
    var highEl = document.getElementById("recommend-high-max");
    var highMax = highEl && highEl.value ? parseInt(highEl.value, 10) : null;
    var anyTag = Object.keys(recommendTags).some(function (t) { return recommendTags[t]; });
    var filtered = judged.filter(function (x) {
      if (x.judged.original.level === "unknown") return false; // 音域未登録は検索のみ
      if (state.calibration[x.song.id] === "muri") return false; // 無理と評価した曲はおすすめから隠す
      if (!songMatches(x.song, q)) return false;
      if (highMax != null && (x.song.chestHigh == null || x.song.chestHigh > highMax)) return false;
      if (selectedFavArtist && x.song.artist !== selectedFavArtist) return false;
      if (recommendEra != null) {
        var ry = x.song.releaseYear;
        if (ry == null) return false;
        if (recommendEra === 1990 ? ry >= 2000 : (ry < recommendEra || ry >= recommendEra + 10)) return false;
      }
      // タグ（自動判定）
      for (var tag in recommendTags) {
        if (!recommendTags[tag]) continue;
        // 雰囲気タグ（moodTags）。「みんな知ってる」は旧・定番（DAMランキング入り）も含む
        if ((tag === "hype" || tag === "calm") &&
            (x.song.moodTags || []).indexOf(tag) === -1) return false;
        if (tag === "known" && !x.song.damRank &&
            (x.song.moodTags || []).indexOf("known") === -1) return false;
        if (tag === "duet" && !/デュエット|コラボ|feat\./i.test(x.song.title + " " + (x.song.note || ""))) return false;
        if (tag === "falsetto" && x.song.falsettoHigh == null) return false;
      }
      if (anyTag && recommendFilter !== "fav") return true;
      if (recommendFilter === "all") return true;
      if (recommendFilter === "key") return !!x.judged.recommended;
      if (recommendFilter === "fav") return isFavoriteArtist(x.song.artist);
      return x.judged.original.level === recommendFilter;
    });
    document.getElementById("recommend-note").textContent =
      songs.length + "曲を判定中（DAMランキング順→歌いやすさ順）。" +
      "①歌いやすい " + counts.easy + "曲 / ②挑戦 " + counts.challenge + "曲 / キー変更で歌える " + counts.key + "曲" +
      ((q || highMax != null) ? "（絞り込み結果 " + filtered.length + "曲）" : "");
    var chipBox = document.getElementById("active-filter-chips");
    if (chipBox) {
      var label = { easy: "① 歌いやすい", challenge: "② 挑戦すれば歌える", key: "キー変更で歌える", fav: "♥ 好きなアーティスト", all: "判定：全部" }[recommendFilter];
      var tagLabels = { hype: "盛り上がる", calm: "しっとり", known: "みんな知ってる", duet: "デュエット・コラボ", falsetto: "裏声を使う" };
      var favArtistChip = selectedFavArtist
        ? '<button class="active-chip" data-clear-fav-artist="1">♥ ' + esc(selectedFavArtist) + " ×</button>" : "";
      var eraChip = recommendEra != null
        ? '<button class="active-chip" data-clear-era="1">' + (recommendEra === 1990 ? "1990年代以前" : recommendEra + "年代") + " ×</button>" : "";
      var extraChips = favArtistChip + eraChip + Object.keys(recommendTags).filter(function (t) { return recommendTags[t]; })
          .map(function (t) { return '<button class="active-chip" data-clear-tag="' + t + '">' + tagLabels[t] + " ×</button>"; }).join("");
      chipBox.innerHTML = (recommendFilter !== "all"
        ? '<button class="active-chip" id="active-filter-chip">' + label + " ×</button>" : "") + extraChips +
        (highMax != null ? '<button class="active-chip" id="active-high-chip">最高音 ' + L.karaokeName(highMax) + "以下 ×</button>" : "");
    }
    if (!q) {
      var favPart = filtered.filter(function (x) { return isFavBoostOn(x.song.artist); });
      var restPart = filtered.filter(function (x) { return !isFavBoostOn(x.song.artist); });
      filtered = favPart.concat(interleaveByGender(restPart));
    }
    renderArtistRangeSummary();
    var shown = filtered.slice(0, recommendLimit);
    var rawSearchCount = q ? songs.filter(function (x) { return songMatches(x, q); }).length : null;
    document.getElementById("recommend-list").innerHTML =
      filtered.length ? shown.map(function (x) { return songCardHtml(x.song); }).join("") +
        (filtered.length > shown.length
          ? '<button class="primary-btn more-btn" data-more="recommend">もっと見る（残り' +
            (filtered.length - shown.length) + "曲）</button>" : "")
        : (q && rawSearchCount === 0
          ? '<div class="empty-box"><p>「' + esc(searchEl.value.trim()) +
            '」はまだ入っていません。リクエストしてもらえると、音域を調べて追加します。</p>' +
            suggestSimilarHtml("recommend", searchEl.value) +
            requestLinkHtml("recommend_no_results",
              "「" + searchEl.value.trim() + "」をリクエストする", searchEl.value) + "</div>"
          : '<p class="empty-box">' + (recommendFilter === "fav"
            ? "好きなアーティストがまだ登録されていません。曲カードの歌手名の横の♡から登録してみてください。"
            : "この条件の曲はまだありません。音域設定を見直すか、曲検索から追加してみてください。") + "</p>");
  }

  function fillNoteSelect(select, allowEmpty) {
    var html = allowEmpty ? '<option value="">なし</option>' : "";
    for (var m = 41; m <= 77; m++) {
      html += '<option value="' + m + '">' + L.noteLabel(m) + "</option>";
    }
    select.innerHTML = html;
  }

  // ---------- 音域設定（鍵盤） ----------
  var PROFILE_FIELDS = [
    { key: "chestLow", name: "地声 最低音" },
    { key: "chestHigh", name: "地声 最高音（余裕）" },
    { key: "chestLimit", name: "地声 限界（単発）" },
    { key: "falsettoHigh", name: "裏声 最高音" }
  ];
  var selectedField = "chestHigh";
  var PIANO_LOW = 41, PIANO_HIGH = 77; // F2〜F5
  var BLACK = { 1: true, 3: true, 6: true, 8: true, 10: true };

  function renderProfileFields() {
    document.getElementById("profile-fields").innerHTML = PROFILE_FIELDS.map(function (f) {
      var v = state.profile[f.key];
      return '<button class="profile-field' + (selectedField === f.key ? " selected" : "") +
        '" data-field="' + f.key + '"><span class="field-name">' + f.name + '</span>' +
        '<span class="field-value">' + (v == null ? "未設定" : L.noteLabel(v)) + "</span></button>";
    }).join("");
    var p = state.profile;
    document.getElementById("profile-summary").innerHTML =
      "地声 <b>" + L.karaokeName(p.chestLow) + "〜" + L.karaokeName(p.chestHigh) + "</b>" +
      "（限界 " + L.karaokeName(p.chestLimit) + "）" +
      (p.falsettoHigh != null ? " / 裏声 <b>" + L.karaokeName(p.falsettoHigh) + "</b>まで" : "");
    var shareValue = document.getElementById("share-range-value");
    if (shareValue) {
      shareValue.textContent = "地声 " + L.karaokeName(p.chestLow) + "〜" + L.karaokeName(p.chestHigh) +
        "（限界 " + L.karaokeName(p.chestLimit) + "）" +
        (p.falsettoHigh != null ? " / 裏声 " + L.karaokeName(p.falsettoHigh) + "まで" : "");
    }
  }

  // ---------- 歌った感想からの音域微調整提案 ----------
  // 判定と評価（余裕/ギリギリ/無理）の食い違いが溜まったら、音域タブ上部で提案する。
  // 断る／適用したら同じ項目・同じ方向は30日間再提案しない。
  var PROFILE_TUNE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
  function currentProfileTune() {
    var entries = Object.keys(state.calibration).map(function (id) {
      var song = songById(id);
      return song ? { song: song, rating: state.calibration[id] } : null;
    }).filter(Boolean);
    var tune = L.suggestProfileTune(state.profile, entries);
    if (!tune) return null;
    var last = (state.profileTuneCooldown || {})[tune.field + ":" + tune.direction];
    if (last && Date.now() - last < PROFILE_TUNE_COOLDOWN_MS) return null;
    return tune;
  }
  function renderProfileTune() {
    var card = document.getElementById("profile-tune-card");
    if (!card) return;
    var tune = currentProfileTune();
    var tab = document.querySelector('.tab[data-tab="profile"]');
    if (tab) tab.classList.toggle("has-tune", !!tune);
    if (!tune) { card.hidden = true; card.innerHTML = ""; return; }
    var field = PROFILE_FIELDS.filter(function (f) { return f.key === tune.field; })[0];
    var fieldName = field ? field.name : tune.field;
    var verb = tune.to < tune.from ? "下げ" : "上げ";
    var note = tune.field === "chestLow"
      ? (tune.direction === "up" ? "（低音側を少し狭める）" : "（低音側を少し広げる）") : "";
    card.hidden = false;
    card.innerHTML =
      '<div class="profile-tune-title">🎯 音域の微調整の提案</div>' +
      '<p class="profile-tune-reason">' + esc(tune.reason) + "。</p>" +
      '<p class="profile-tune-change">' + esc(fieldName) + "を <b>" + L.karaokeName(tune.from) +
      " → " + L.karaokeName(tune.to) + "</b> に" + verb + "ますか？" + note + "</p>" +
      '<div class="profile-tune-btns">' +
      '<button type="button" class="primary-btn profile-tune-apply" data-profile-tune-apply>適用する</button>' +
      '<button type="button" class="profile-tune-dismiss" data-profile-tune-dismiss>今はしない</button>' +
      "</div>";
    A.trackOnce(
      "profile_tune_suggest:" + tune.field + ":" + tune.direction + ":" + tune.from + ":" + tune.to,
      "profile_tune_suggest",
      { field: tune.field, action: tune.direction, count: tune.count });
  }
  function applyProfileTune() {
    var tune = currentProfileTune();
    if (!tune) { renderProfileTune(); return; }
    var prevProfile = Object.assign({}, state.profile);
    state.profile[tune.field] = tune.to;
    var p = state.profile;
    if (p.chestHigh < p.chestLow) p.chestHigh = p.chestLow;
    if (p.chestLimit < p.chestHigh) p.chestLimit = p.chestHigh;
    if (!state.profileTuneCooldown) state.profileTuneCooldown = {};
    var key = tune.field + ":" + tune.direction;
    var prevCooldown = state.profileTuneCooldown[key];
    state.profileTuneCooldown[key] = Date.now();
    saveState();
    A.track("profile_tune_apply", { field: tune.field, action: tune.direction, count: tune.count });
    renderAll();
    showUndoToast("音域を調整しました（" + L.karaokeName(tune.from) + " → " +
      L.karaokeName(tune.to) + "）", function () {
        state.profile = prevProfile;
        if (prevCooldown) state.profileTuneCooldown[key] = prevCooldown;
        else delete state.profileTuneCooldown[key];
        saveState();
        renderAll();
      });
  }
  function dismissProfileTune() {
    var tune = currentProfileTune();
    if (!tune) { renderProfileTune(); return; }
    if (!state.profileTuneCooldown) state.profileTuneCooldown = {};
    var key = tune.field + ":" + tune.direction;
    var prevCooldown = state.profileTuneCooldown[key];
    state.profileTuneCooldown[key] = Date.now();
    saveState();
    A.track("profile_tune_dismiss", { field: tune.field, action: tune.direction, count: tune.count });
    renderProfileTune();
    showUndoToast("この提案は30日間出さないようにしました", function () {
      if (prevCooldown) state.profileTuneCooldown[key] = prevCooldown;
      else delete state.profileTuneCooldown[key];
      saveState();
      renderProfileTune();
    });
  }

  function renderPiano() {
    var piano = document.getElementById("piano");
    var whites = [];
    for (var m = PIANO_LOW; m <= PIANO_HIGH; m++) {
      if (!BLACK[m % 12]) whites.push(m);
    }
    var whiteW = 100 / whites.length;
    var html = "";
    whites.forEach(function (m) {
      var cls = "white-key";
      if (m >= state.profile.chestLow && m <= state.profile.chestHigh) cls += " in-range";
      else if (m > state.profile.chestHigh && m <= state.profile.chestLimit) cls += " limit-range";
      if (state.profile[selectedField] === m) cls += " selected-key";
      var label = m % 12 === 0 ? L.karaokeName(m) : "";
      html += '<button class="' + cls + '" data-midi="' + m + '" aria-label="' + L.noteLabel(m) + '">' +
        '<span class="key-label">' + label + "</span></button>";
    });
    // 黒鍵は白鍵の境界に絶対配置
    var whiteIndex = {};
    whites.forEach(function (m, i) { whiteIndex[m] = i; });
    for (var b = PIANO_LOW; b <= PIANO_HIGH; b++) {
      if (!BLACK[b % 12]) continue;
      var leftWhite = whiteIndex[b - 1];
      if (leftWhite == null) continue;
      var cls2 = "black-key";
      if (b >= state.profile.chestLow && b <= state.profile.chestHigh) cls2 += " in-range";
      else if (b > state.profile.chestHigh && b <= state.profile.chestLimit) cls2 += " limit-range";
      if (state.profile[selectedField] === b) cls2 += " selected-key";
      html += '<button class="' + cls2 + '" data-midi="' + b + '" aria-label="' + L.noteLabel(b) +
        '" style="left:calc(' + ((leftWhite + 1) * whiteW) + "% - " + (whiteW * 0.32) + "%);width:" +
        (whiteW * 0.64) + '%"></button>';
    }
    piano.innerHTML = html;
  }


  var toneCache = {};
  function toneUrl(midi) {
    if (toneCache[midi]) return toneCache[midi];
    var freq = 440 * Math.pow(2, (midi - 69) / 12);
    var rate = 22050, seconds = 1.2, n = Math.floor(rate * seconds);
    var buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    function wstr(off, str) { for (var i = 0; i < str.length; i++) v.setUint8(off + i, str.charCodeAt(i)); }
    wstr(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); wstr(8, "WAVEfmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
    v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    wstr(36, "data"); v.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) {
      var t = i / rate;
      var env = Math.exp(-3 * t);
      var sample = (Math.sin(2 * Math.PI * freq * t) * 0.8 +
        Math.sin(4 * Math.PI * freq * t) * 0.2) * env;
      v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
    }
    var url = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
    toneCache[midi] = url;
    return url;
  }
  function playTone(midi) {
    try {
      var audio = new Audio(toneUrl(midi));
      audio.play();
    } catch (e) { /* 音が出なくても設定は続行 */ }
  }

  // ---------- 曲から推定 ----------
  var calLimit = 10;
  function renderCalibration() {
    var input = document.getElementById("cal-search");
    var q = input ? normalizeText(input.value) : "";
    var songs = allSongs().filter(function (s) { return s.chestLow != null; });
    if (q) {
      songs = songs.filter(function (s) { return songMatches(s, q); });
    } else {
      // 評価済みの曲はマイノートに集約し、ここでは未評価の曲だけ出す
      songs = songs.filter(function (s) { return !state.calibration[s.id]; });
      // 歌えそうな曲を先に（判定①→②→キー変更→無理、同順位はDAM順）
      var rank = { easy: 0, challenge: 1, hard: 2, unknown: 3 };
      songs = songs.map(function (s) { return { s: s, j: L.judgeSong(state.profile, s).original }; })
        .sort(function (x, y) {
          var d = rank[x.j.level] - rank[y.j.level];
          if (d) return d;
          return (x.s.damRank || 9999) - (y.s.damRank || 9999);
        }).map(function (x) { return x.s; });
    }
    var total = songs.length;
    songs = songs.slice(0, calLimit);
    document.getElementById("calibration-list").innerHTML =
      (q && total === 0 ? '<p class="empty-box">見つかりませんでした。マイノートの検索から手動で追加できます。</p>' : "") +
      songs.map(function (s) {
      var rating = state.calibration[s.id] || "";
      function btn(v, label) {
        return '<button class="rating-btn' + (rating === v ? " active" : "") +
          '" data-cal-song="' + esc(s.id) + '" data-rating="' + v + '">' + label + "</button>";
      }
      return '<div class="calibration-item"><div><span class="cal-title">' + esc(s.title) + "</span> " +
        '<span class="cal-artist">' + esc(s.artist) + " / 地声 " + L.karaokeName(s.chestLow) + "〜" +
        L.karaokeName(s.chestHigh) + "</span></div>" +
        '<div class="rating-btns">' + btn("easy", "余裕") + btn("giri", "ギリギリ") + btn("muri", "無理") + "</div></div>";
      }).join("") +
      (total > songs.length
        ? '<button class="primary-btn more-btn" data-more="calibration">もっと見る（残り' +
          (total - songs.length) + "曲）</button>" : "");
  }

  function runEstimate() {
    var entries = Object.keys(state.calibration).map(function (id) {
      var song = songById(id);
      return song ? { song: song, rating: state.calibration[id] } : null;
    }).filter(Boolean);
    var box = document.getElementById("estimate-result");
    var result = L.estimateProfile(entries);
    if (!result) {
      box.hidden = false;
      box.innerHTML = "「余裕」または「ギリギリ」の曲を1曲以上選んでください。";
      return;
    }
    state.profile = result.profile;
    saveState();
    A.track("range_estimate", { rated_count: entries.length });
    box.hidden = false;
    box.innerHTML = "<b>推定結果を音域設定に反映しました</b><ul>" +
      result.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>" +
      '<p class="small">鍵盤で微調整もできます。おすすめタブで判定が更新されています。</p>';
    renderAll();
  }

  // ---------- キーから推定（2026-12-29、フォーム要望） ----------
  // 「この曲はキー-2でちょうど」から音域を推定する。音域データのある曲のみ対象。
  var keyEst = { songId: null, shift: 0, comfort: "just", draft: null };
  function keyShiftLabel(shift) {
    return shift === 0 ? "原曲キー" : "キー" + (shift > 0 ? "+" + shift : shift);
  }
  function renderKeyEstResults() {
    var input = document.getElementById("key-est-search");
    var box = document.getElementById("key-est-results");
    if (!input || !box) return;
    var q = normalizeText(input.value);
    if (!q) { box.innerHTML = ""; return; }
    var songs = allSongs().filter(function (s) {
      return s.chestLow != null && s.chestHigh != null && songMatches(s, q);
    }).slice(0, 8);
    if (!songs.length) {
      box.innerHTML = '<p class="empty-box">音域データのある曲が見つからへんかった。別の曲名・アーティスト名で探してみて。</p>';
      return;
    }
    box.innerHTML = songs.map(function (s) {
      return '<button type="button" class="key-est-item' +
        (keyEst.songId === s.id ? " selected" : "") + '" data-key-song="' + esc(s.id) + '">' +
        '<span><span class="cal-title">' + esc(s.title) + "</span> " +
        '<span class="cal-artist">' + esc(s.artist) + " / 地声 " + L.karaokeName(s.chestLow) +
        "〜" + L.karaokeName(s.chestHigh) + "</span></span></button>";
    }).join("");
  }
  function renderKeyEstForm() {
    var form = document.getElementById("key-est-form");
    var song = keyEst.songId ? songById(keyEst.songId) : null;
    if (!form) return;
    form.hidden = !song;
    if (!song) return;
    document.getElementById("key-est-selected").innerHTML =
      esc(song.title) + ' <span class="cal-artist">' + esc(song.artist) + " / 地声 " +
      L.karaokeName(song.chestLow) + "〜" + L.karaokeName(song.chestHigh) + "</span>";
    document.getElementById("key-est-shift").textContent = keyShiftLabel(keyEst.shift);
    document.querySelectorAll("[data-key-step]").forEach(function (btn) {
      var next = keyEst.shift + parseInt(btn.dataset.keyStep, 10);
      btn.disabled = next < -6 || next > 6;
    });
    document.querySelectorAll("[data-key-comfort]").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.keyComfort === keyEst.comfort);
    });
  }
  function renderKeyEstResult() {
    var box = document.getElementById("key-est-result");
    if (!box) return;
    if (!keyEst.draft) { box.hidden = true; box.innerHTML = ""; return; }
    var d = keyEst.draft;
    function adjustRow(field, label) {
      return '<div class="key-est-adjust-row"><span class="key-est-label">' + label + "</span>" +
        '<button type="button" class="key-est-step" data-key-adjust="' + field + '" data-key-delta="-1" aria-label="' + label + 'を半音下げる">−</button>' +
        '<span class="key-est-adjust-val">' + L.fullNoteLabel(d[field]) + "</span>" +
        '<button type="button" class="key-est-step" data-key-adjust="' + field + '" data-key-delta="1" aria-label="' + label + 'を半音上げる">＋</button></div>';
    }
    box.hidden = false;
    box.innerHTML = "<b>推定結果</b><ul>" +
      d.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>" +
      adjustRow("chestLow", "地声 最低音") +
      adjustRow("chestHigh", "地声 最高音（余裕）") +
      adjustRow("chestLimit", "地声 限界（単発）") +
      '<p class="small">裏声は今の設定のまま。登録後に下のピアノ鍵盤でも直せるよ。</p>' +
      '<button type="button" id="key-est-register-btn" class="primary-btn">この音域で登録する</button>' +
      '<p class="small" id="key-est-done" hidden>✓ 登録したよ。おすすめの判定が更新されてるはず。</p>';
    var regBtn = document.getElementById("key-est-register-btn");
    if (regBtn) regBtn.addEventListener("click", registerKeyEstimate);
  }
  function runKeyEstimate() {
    var song = keyEst.songId ? songById(keyEst.songId) : null;
    var result = song ? L.estimateFromKey(song, keyEst.shift, keyEst.comfort) : null;
    if (!result) return;
    keyEst.draft = Object.assign({}, result.profile, { notes: result.notes });
    A.track("key_estimate_complete", { comfort: keyEst.comfort, shift: keyEst.shift });
    renderKeyEstResult();
  }
  function registerKeyEstimate() {
    if (!keyEst.draft) return;
    var d = keyEst.draft;
    state.profile.chestLow = d.chestLow;
    state.profile.chestHigh = d.chestHigh;
    state.profile.chestLimit = d.chestLimit;
    if (state.profile.chestHigh < state.profile.chestLow) state.profile.chestHigh = state.profile.chestLow;
    if (state.profile.chestLimit < state.profile.chestHigh) state.profile.chestLimit = state.profile.chestHigh;
    saveState();
    A.track("key_estimate_register", { comfort: keyEst.comfort, shift: keyEst.shift });
    renderAll();
    renderKeyEstResult();
    var done = document.getElementById("key-est-done");
    if (done) done.hidden = false;
  }

  // ---------- マイノート ----------
  var noteFilter = "all";
  var ratingFilter = "all";
  var todayOpen = false;

  // 当日モードで大きく出すキー表示。マイノートに保存したキーを優先し、
  // 無ければ判定のおすすめキー、それも無ければ原曲キー。
  function todayKeyHtml(song) {
    var entry = state.saved[song.id] || {};
    var savedKey = String(entry.sungKey || "").trim();
    if (savedKey) {
      var label = /^[+\-]?\d+$/.test(savedKey)
        ? "キー" + (savedKey.charAt(0) === "+" || savedKey.charAt(0) === "-" ? savedKey : "+" + savedKey)
        : savedKey;
      if (label === "キー+0" || label === "キー-0") label = "原曲キー";
      return '<div class="today-key"><span class="today-key-main">' + esc(label) +
        '</span><span class="today-key-sub">マイノートのキー</span></div>';
    }
    var judged = L.judgeSong(state.profile, song);
    if (judged.recommended) {
      var sh = judged.recommended.shift;
      return '<div class="today-key"><span class="today-key-main">キー' + (sh > 0 ? "+" + sh : sh) +
        '</span><span class="today-key-sub">おすすめキー</span></div>';
    }
    var sub = { easy: "① 歌いやすい", challenge: "② 挑戦圏", hard: "原曲はきつめ", unknown: "音域データなし" }[judged.original.level];
    return '<div class="today-key"><span class="today-key-main">原曲キー</span>' +
      '<span class="today-key-sub">' + esc(sub) + "</span></div>";
  }

  function renderToday() {
    if (normalizeToday()) saveState();
    var entryBtn = document.getElementById("today-open-btn");
    var panel = document.getElementById("today-panel");
    if (!entryBtn || !panel) return;
    var items = state.today.items
      .map(function (it) { return { it: it, song: songById(it.id) }; })
      .filter(function (x) { return x.song; });
    var doneCount = items.filter(function (x) { return x.it.done; }).length;
    var rest = items.length - doneCount;
    entryBtn.textContent = "🎤 今日歌う曲" +
      (items.length ? "（全" + items.length + "曲・残り" + rest + "曲）" : "") +
      (todayOpen ? "　閉じる▴" : "　開く▾");
    entryBtn.setAttribute("aria-expanded", String(todayOpen));
    panel.hidden = !todayOpen;
    if (!todayOpen) return;

    document.getElementById("today-summary").textContent = items.length
      ? "残り " + rest + " 曲（歌った " + doneCount + " / 全 " + items.length + "）" : "";
    var nextId = null;
    items.forEach(function (x) { if (nextId === null && !x.it.done) nextId = x.it.id; });
    var list = document.getElementById("today-list");
    if (!items.length) {
      list.innerHTML = '<p class="empty-box">まだ入ってないよ。下の登録した曲から選ぶか、' +
        '各曲の「🎤 今日歌う曲に入れる」（おすすめでは詳細・評価の中）で追加してね。</p>';
    } else {
      list.innerHTML = items.map(function (x, idx) {
        var s = x.song, done = x.it.done;
        return '<div class="today-row' + (done ? " done" : "") + (x.it.id === nextId ? " next" : "") + '">' +
          '<button class="today-check" data-today-done="' + esc(s.id) + '" aria-pressed="' + done +
          '" aria-label="' + esc(s.title) + (done ? "のチェックを外す" : "を歌ったことにする") + '">' +
          (done ? "✓" : "") + "</button>" +
          '<div class="today-main">' +
            (x.it.id === nextId ? '<span class="today-next-badge">次はこれ</span>' : "") +
            '<div class="today-title">' + esc(s.title) + "</div>" +
            '<div class="today-artist">' + esc(s.artist) + "</div>" +
          "</div>" +
          todayKeyHtml(s) +
          '<div class="today-row-controls">' +
            '<button data-today-move="-1" data-today-id="' + esc(s.id) + '" aria-label="上へ"' + (idx === 0 ? " disabled" : "") + ">↑</button>" +
            '<button data-today-move="1" data-today-id="' + esc(s.id) + '" aria-label="下へ"' + (idx === items.length - 1 ? " disabled" : "") + ">↓</button>" +
            '<button data-today-remove="' + esc(s.id) + '" aria-label="今日のリストから外す">×</button>' +
          "</div></div>";
      }).join("");
    }
    // 登録した曲から追加（まだ入っていないものだけ）
    var candidates = Object.keys(state.saved).map(songById).filter(Boolean)
      .filter(function (s) { return !isInToday(s.id); });
    var select = document.getElementById("today-add-select");
    var addRow = document.getElementById("today-add-row");
    var addNote = document.getElementById("today-add-note");
    if (candidates.length) {
      addRow.hidden = false;
      select.innerHTML = candidates.map(function (s) {
        return '<option value="' + esc(s.id) + '">' + esc(s.title) + " — " + esc(s.artist) + "</option>";
      }).join("");
      addNote.textContent = "";
    } else {
      addRow.hidden = true;
      addNote.textContent = Object.keys(state.saved).length
        ? "登録した曲は全部入ってるよ。"
        : "マイノートに登録した曲がまだないよ。おすすめや検索から「登録」すると、ここから選べるようになる。";
    }
  }

  // カード側の「今日歌う曲に入れる」ボタンの見た目だけをその場で更新する
  // （リスト全体を再描画すると開いている詳細が閉じてしまうため）
  function refreshTodayToggleButtons() {
    document.querySelectorAll("[data-today-toggle]").forEach(function (btn) {
      var inToday = isInToday(btn.dataset.todayToggle);
      btn.classList.toggle("active", inToday);
      btn.setAttribute("aria-pressed", String(inToday));
      btn.textContent = inToday ? "✓ 今日のリスト入り" : "🎤 今日歌う曲に入れる";
    });
  }

  function renderMyNote() {
    renderToday();
    var ids = Object.keys(state.saved);
    var songs = ids.map(songById).filter(Boolean).filter(function (s) {
      return noteFilter === "all" || (state.saved[s.id].status || "want") === noteFilter;
    });
    document.getElementById("mynote-list").innerHTML =
      songs.map(function (s) { return songCardHtml(s, { noteControls: true }); }).join("");
    document.getElementById("mynote-empty").style.display = songs.length ? "none" : "";
    // 評価した曲（余裕/ギリギリ/無理）
    var ratedAll = Object.keys(state.calibration).map(songById).filter(Boolean);
    var rated = ratedAll.filter(function (s) {
      return ratingFilter === "all" || state.calibration[s.id] === ratingFilter;
    });
    var order = { easy: 0, giri: 1, muri: 2 };
    rated.sort(function (a, b) {
      return order[state.calibration[a.id]] - order[state.calibration[b.id]];
    });
    var ratedList = document.getElementById("mynote-rated-list");
    if (ratedList) ratedList.innerHTML = rated.map(function (x) { return songCardHtml(x); }).join("");
    var ratedEmpty = document.getElementById("mynote-rated-empty");
    if (ratedEmpty) ratedEmpty.style.display = rated.length ? "none" : "";
    var countEl = document.getElementById("mynote-rated-count");
    if (countEl) {
      var c = { easy: 0, giri: 0, muri: 0 };
      ratedAll.forEach(function (s) { c[state.calibration[s.id]]++; });
      countEl.textContent = ratedAll.length
        ? "（余裕 " + c.easy + " / ギリギリ " + c.giri + " / 無理 " + c.muri + "）" : "";
    }
  }


  // ---------- 歌える曲タブ ----------
  function ratingItemHtml(s) {
    var rating = state.calibration[s.id] || "";
    function btn(v, label) {
      return '<button class="rating-btn' + (rating === v ? " active" : "") +
        '" data-cal-song="' + esc(s.id) + '" data-rating="' + v + '">' + label + "</button>";
    }
    var range = s.chestLow != null
      ? " / 地声 " + L.karaokeName(s.chestLow) + "〜" + L.karaokeName(s.chestHigh) : " / 音域未登録";
    return '<div class="calibration-item"><div><span class="cal-title">' + esc(s.title) + "</span> " +
      '<span class="cal-artist">' + esc(s.artist) + range + "</span></div>" +
      '<div class="rating-btns">' + btn("easy", "余裕") + btn("giri", "ギリギリ") + btn("muri", "無理") + "</div></div>";
  }

  function renderSingable() {
    var input = document.getElementById("singable-search");
    if (!input) return;
    var q = normalizeText(input.value);
    var results = q ? allSongs().filter(function (s) { return songMatches(s, q); }) : [];
    var shown = results.slice(0, searchLimit);
    document.getElementById("singable-results").innerHTML =
      shown.map(function (s) { return songCardHtml(s); }).join("") +
      (results.length > shown.length
        ? '<button class="primary-btn more-btn" data-more="search">もっと見る（残り' +
          (results.length - shown.length) + "曲）</button>" : "");
    var empty = document.getElementById("singable-empty");
    empty.hidden = !(q && results.length === 0);
    if (q && results.length === 0) {
      document.getElementById("singable-add-form").elements.title.value = input.value.trim();
      var req = document.getElementById("singable-request");
      if (req) req.innerHTML = "<p>みんなのデータベースにも入れてほしいときは、こちらからリクエストできます。</p>" +
        suggestSimilarHtml("mynote", input.value) +
        requestLinkHtml("mynote_no_results",
          "「" + input.value.trim() + "」をリクエストする", input.value);
    }
  }

  var undoTimer = null;
  function showUndoToast(message, undoFn) {
    var old = document.getElementById("undo-toast");
    if (old) old.remove();
    if (undoTimer) clearTimeout(undoTimer);
    var el = document.createElement("div");
    el.id = "undo-toast";
    el.className = "undo-toast";
    el.innerHTML = "<span>" + esc(message) + '</span><button type="button">元に戻す</button>';
    el.querySelector("button").addEventListener("click", function () {
      undoFn();
      el.remove();
    });
    document.body.appendChild(el);
    undoTimer = setTimeout(function () { el.remove(); }, 5000);
  }

  function renderAll() {
    renderChangelog();
    renderProfileFields();
    renderProfileTune();
    renderPiano();
    renderFavoriteArtists();
    renderRecommend();
    renderSingable();
    renderMyNote();
    // 音域タブの全曲リストは重いので、タブを開いたときに描画する
    if (document.getElementById("tab-profile").classList.contains("active")) renderCalibration();
  }

  // ---------- イベント ----------
  var voiceMeasure = null;
  document.querySelectorAll(".tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".tab").forEach(function (t) { t.classList.remove("active"); });
      document.querySelectorAll(".tab-panel").forEach(function (p) { p.classList.remove("active"); });
      tab.classList.add("active");
      document.getElementById("tab-" + tab.dataset.tab).classList.add("active");
      A.track("tab_view", { tab_name: tab.dataset.tab });
      if (tab.dataset.tab !== "profile" && voiceMeasure) voiceMeasure.stop();
      if (tab.dataset.tab === "profile") renderCalibration();
      if (tab.dataset.tab === "mynote") renderSingable();
      if (tab.dataset.tab === "mynote") renderMyNote();
    });
  });

  document.querySelectorAll("[data-filter]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      // 選択中のチップを再タップすると解除（判定で絞らない）
      if (recommendFilter === chip.dataset.filter) {
        recommendFilter = "all";
        chip.classList.remove("active");
      } else {
        document.querySelectorAll("[data-filter]").forEach(function (c) { c.classList.remove("active"); });
        chip.classList.add("active");
        recommendFilter = chip.dataset.filter;
      }
      A.track("filter_apply", { filter_type: "judgement", filter_value: recommendFilter });
      recommendLimit = 30;
      renderRecommend();
    });
  });
  document.querySelectorAll("[data-note-filter]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      document.querySelectorAll("[data-note-filter]").forEach(function (c) { c.classList.remove("active"); });
      chip.classList.add("active");
      noteFilter = chip.dataset.noteFilter;
      renderMyNote();
    });
  });
  document.querySelectorAll("[data-rating-filter]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      document.querySelectorAll("[data-rating-filter]").forEach(function (c) { c.classList.remove("active"); });
      chip.classList.add("active");
      ratingFilter = chip.dataset.ratingFilter;
      renderMyNote();
    });
  });

  var todayOpenBtn = document.getElementById("today-open-btn");
  if (todayOpenBtn) todayOpenBtn.addEventListener("click", function () {
    todayOpen = !todayOpen;
    if (todayOpen) A.track("today_mode_open", { count: state.today.items.length });
    renderToday();
    if (todayOpen) {
      var panel = document.getElementById("today-panel");
      if (panel) panel.scrollIntoView({ block: "nearest" });
    }
  });
  var todayAddBtn = document.getElementById("today-add-btn");
  if (todayAddBtn) todayAddBtn.addEventListener("click", function () {
    var select = document.getElementById("today-add-select");
    var id = select && select.value;
    if (!id || isInToday(id)) return;
    state.today.items.push({ id: id, done: false });
    A.track("today_list_add", { area: "today", count: state.today.items.length });
    saveState();
    refreshTodayToggleButtons();
    renderToday();
  });

  var recommendSearch = document.getElementById("recommend-search");
  if (recommendSearch) recommendSearch.addEventListener("input", function () {
    recommendLimit = 30; renderRecommend();
    var q = normalizeText(recommendSearch.value);
    if (q) A.trackSearch("recommend", recommendSearch.value,
      allSongs().filter(function (x) { return songMatches(x, q); }).length);
  });
  var recommendHighMax = document.getElementById("recommend-high-max");
  if (recommendHighMax) {
    for (var hm = 60; hm <= 79; hm++) {
      var opt = document.createElement("option");
      opt.value = hm;
      opt.textContent = "最高音：" + L.karaokeName(hm) + "以下";
      recommendHighMax.appendChild(opt);
    }
    recommendHighMax.addEventListener("change", function () { recommendLimit = 30; renderRecommend(); });
  }



  var calSearch = document.getElementById("cal-search");
  if (calSearch) calSearch.addEventListener("input", function () {
    calLimit = 10; renderCalibration();
    var q = normalizeText(calSearch.value);
    if (q) A.trackSearch("calibration", calSearch.value,
      allSongs().filter(function (x) { return x.chestLow != null && songMatches(x, q); }).length);
  });
  var keyEstSearch = document.getElementById("key-est-search");
  if (keyEstSearch) keyEstSearch.addEventListener("input", function () {
    renderKeyEstResults();
    var q = normalizeText(keyEstSearch.value);
    if (q) A.trackSearch("key_estimate", keyEstSearch.value,
      allSongs().filter(function (x) {
        return x.chestLow != null && x.chestHigh != null && songMatches(x, q);
      }).length);
  });
  document.querySelectorAll("[data-key-step]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      keyEst.shift = Math.max(-6, Math.min(6, keyEst.shift + parseInt(btn.dataset.keyStep, 10)));
      renderKeyEstForm();
    });
  });
  document.querySelectorAll("[data-key-comfort]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      keyEst.comfort = btn.dataset.keyComfort;
      renderKeyEstForm();
    });
  });
  var keyEstBtn = document.getElementById("key-est-btn");
  if (keyEstBtn) keyEstBtn.addEventListener("click", runKeyEstimate);
  document.addEventListener("click", function (ev) {
    var songBtn = ev.target.closest ? ev.target.closest("[data-key-song]") : null;
    if (songBtn) {
      keyEst.songId = songBtn.dataset.keySong;
      keyEst.draft = null;
      renderKeyEstResults();
      renderKeyEstForm();
      renderKeyEstResult();
      return;
    }
    var adjBtn = ev.target.closest ? ev.target.closest("[data-key-adjust]") : null;
    if (adjBtn && keyEst.draft) {
      var field = adjBtn.dataset.keyAdjust;
      var delta = parseInt(adjBtn.dataset.keyDelta, 10);
      keyEst.draft[field] = Math.max(36, Math.min(84, keyEst.draft[field] + delta));
      if (keyEst.draft.chestHigh < keyEst.draft.chestLow) {
        if (field === "chestLow") keyEst.draft.chestHigh = keyEst.draft.chestLow;
        else keyEst.draft.chestLow = keyEst.draft.chestHigh;
      }
      if (keyEst.draft.chestLimit < keyEst.draft.chestHigh) {
        if (field === "chestHigh") keyEst.draft.chestLimit = keyEst.draft.chestHigh;
        else keyEst.draft.chestHigh = keyEst.draft.chestLimit;
      }
      renderKeyEstResult();
    }
  });
  var singableSearch = document.getElementById("singable-search");
  if (singableSearch) singableSearch.addEventListener("input", function () {
    searchLimit = 30; renderSingable();
    var q = normalizeText(singableSearch.value);
    if (q) A.trackSearch("mynote", singableSearch.value,
      allSongs().filter(function (x) { return songMatches(x, q); }).length);
  });
  var singableForm = document.getElementById("singable-add-form");
  if (singableForm) {
    fillNoteSelect(singableForm.elements.chestLow, true);
    fillNoteSelect(singableForm.elements.chestHigh, true);
    singableForm.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var f = singableForm.elements;
      var song = {
        id: "manual-" + Date.now(),
        title: f.title.value.trim(),
        artist: f.artist.value.trim() || "アーティスト不明",
        album: null,
        chestLow: f.chestLow.value ? parseInt(f.chestLow.value, 10) : null,
        chestHigh: f.chestHigh.value ? parseInt(f.chestHigh.value, 10) : null,
        falsettoHigh: null,
        highFreq: "some", centerLow: null, centerHigh: null,
        highPosition: null, lowPosition: null,
        confidence: "低", sourceUrl: null,
        note: "歌える曲として手動追加（自己申告）", damRank: null
      };
      if (!song.title) return;
      state.manualSongs.push(song);
      A.track("manual_song_add", { rating: f.rating.value });
      state.calibration[song.id] = f.rating.value;
      saveState();
      singableSearch.value = "";
      renderAll();
    });
  }


  function addFavoriteArtist(input) {
    if (!input) return;
    var name = input.value.trim();
    if (!name) return;
    // データベース内の表記に寄せる（部分一致で1件だけならそれを採用）
    var artists = [];
    allSongs().forEach(function (s) { if (artists.indexOf(s.artist) === -1) artists.push(s.artist); });
    var exact = artists.filter(function (x) { return x === name; });
    var partial = artists.filter(function (x) { return normalizeText(x).indexOf(normalizeText(name)) !== -1; });
    if (!exact.length && partial.length === 1) name = partial[0];
    if (!isFavoriteArtist(name)) {
      state.favoriteArtists.push(name);
      saveState();
      A.track("favorite_artist_add", { artist_name: name, method: "input" });
    }
    input.value = "";
    renderFavoriteArtists();
    renderRecommend();
    renderSingable();
    renderMyNote();
  }
  [["fav-artist-input", "fav-artist-add"]].forEach(function (pair) {
    var input = document.getElementById(pair[0]);
    var btn = document.getElementById(pair[1]);
    if (btn) btn.addEventListener("click", function () { addFavoriteArtist(input); });
    if (input) input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); addFavoriteArtist(input); }
    });
  });
  document.addEventListener("click", function (ev) {
    var favBtn = ev.target.closest("[data-fav-artist]");
    if (favBtn) {
      var artistName = favBtn.dataset.favArtist;
      if (isFavoriteArtist(artistName)) {
        state.favoriteArtists = state.favoriteArtists.filter(function (x) { return x !== artistName; });
        state.favBoostOff = (state.favBoostOff || []).filter(function (x) { return x !== artistName; });
      } else {
        state.favoriteArtists.push(artistName);
        A.track("favorite_artist_add", { artist_name: artistName, method: "heart" });
      }
      saveState();
      renderFavoriteArtists();
      renderRecommend();
      renderSingable();
      renderMyNote();
      return;
    }
    var artistFilter = ev.target.closest("[data-artist-filter]");
    if (artistFilter) {
      selectedFavArtist = artistFilter.dataset.artistFilter;
      recommendLimit = 30;
      var recTab = document.querySelector('.tab[data-tab="recommend"]');
      if (recTab && !recTab.classList.contains("active")) recTab.click();
      renderFavoriteArtists(); renderRecommend();
      window.scrollTo(0, 0);
      return;
    }
    var clearFavArtist = ev.target.closest("[data-clear-fav-artist]");
    if (clearFavArtist) {
      selectedFavArtist = null;
      renderFavoriteArtists(); renderRecommend();
      return;
    }
    var selectFav = ev.target.closest("[data-select-fav-artist]");
    if (selectFav && !ev.target.closest("[data-fav-boost]")) {
      var selName = selectFav.dataset.selectFavArtist;
      selectedFavArtist = selectedFavArtist === selName ? null : selName;
      recommendLimit = 30;
      renderFavoriteArtists(); renderRecommend();
      return;
    }
    var boostBtn = ev.target.closest("[data-fav-boost]");
    if (boostBtn) {
      var boostName = boostBtn.dataset.favBoost;
      state.favBoostOff = state.favBoostOff || [];
      if (state.favBoostOff.indexOf(boostName) !== -1) {
        state.favBoostOff = state.favBoostOff.filter(function (x) { return x !== boostName; });
      } else {
        state.favBoostOff.push(boostName);
      }
      saveState();
      renderFavoriteArtists();
      renderRecommend();
      return;
    }
    var rm = ev.target.closest("[data-fav-remove]");
    if (rm) {
      state.favoriteArtists = state.favoriteArtists.filter(function (x) { return x !== rm.dataset.favRemove; });
      state.favBoostOff = (state.favBoostOff || []).filter(function (x) { return x !== rm.dataset.favRemove; });
      saveState();
      renderFavoriteArtists();
      renderRecommend();
      renderSingable();
      renderMyNote();
    }
  });

  function renderGenderChips() {
    document.querySelectorAll("[data-gender]").forEach(function (c) {
      c.classList.toggle("active", (state.gender || "other") === c.dataset.gender);
    });
  }
  document.querySelectorAll("[data-gender]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      state.gender = chip.dataset.gender;
      saveState();
      renderGenderChips();
      renderRecommend();
    });
  });
  renderGenderChips();

  document.getElementById("estimate-btn").addEventListener("click", runEstimate);

  // ---------- 音域結果のシェア画像 ----------
  var shareImageState = { blob: null, url: null, area: "profile" };
  function shareScoreFor(profile, song) {
    if (song.chestLow == null || song.chestHigh == null) return -999;
    var overlap = Math.max(0, Math.min(song.chestHigh, profile.chestLimit) - Math.max(song.chestLow, profile.chestLow));
    var protrude = Math.max(0, profile.chestLow - song.chestLow) + Math.max(0, song.chestHigh - profile.chestLimit);
    return overlap - protrude * 2;
  }
  function openShareImage(profile, area) {
    if (!window.OtoShare) return;
    var judged = allSongs().map(function (s) {
      return { song: s, level: L.judgeSong(profile, s).original.level, score: shareScoreFor(profile, s), fav: isFavoriteArtist(s.artist) };
    });
    var songs = window.OtoShare.pickEasySongs(judged, 3);
    var canvas = window.OtoShare.renderCanvas(profile, songs);
    shareImageState.area = area;
    A.track("share_image_create", { area: area });
    var finish = function (blob) {
      if (shareImageState.url) URL.revokeObjectURL(shareImageState.url);
      shareImageState.blob = blob;
      shareImageState.url = blob ? URL.createObjectURL(blob) : canvas.toDataURL("image/png");
      document.getElementById("share-image-preview").src = shareImageState.url;
      var dl = document.getElementById("share-image-download");
      dl.href = shareImageState.url;
      var shareBtn = document.getElementById("share-image-share-btn");
      var canShareFile = false;
      try {
        canShareFile = !!(blob && navigator.share && navigator.canShare &&
          navigator.canShare({ files: [new File([blob], "otonote-range.png", { type: "image/png" })] }));
      } catch (e) {}
      shareBtn.hidden = !canShareFile;
      document.getElementById("share-image-note").textContent = canShareFile
        ? "「共有する」からSNSなどに送れるよ。保存だけしたいときは下のボタンで。"
        : "「画像を保存する」でダウンロードできるよ。保存できない端末では、上の画像を長押しして保存してみて。";
      document.getElementById("share-sheet").hidden = false;
    };
    if (canvas.toBlob) canvas.toBlob(finish, "image/png");
    else finish(null);
  }
  document.getElementById("share-image-btn").addEventListener("click", function () {
    openShareImage(state.profile, "profile");
  });
  document.getElementById("share-image-download").addEventListener("click", function () {
    A.track("share_image_save", { area: shareImageState.area, method: "download" });
  });
  document.getElementById("share-image-share-btn").addEventListener("click", function () {
    if (!shareImageState.blob || !navigator.share) return;
    var file = new File([shareImageState.blob], "otonote-range.png", { type: "image/png" });
    navigator.share({
      files: [file],
      title: "オトノート 音域結果",
      text: "わたしの音域を測ってみた🎤 https://otonote.vercel.app/"
    }).then(function () {
      A.track("share_image_save", { area: shareImageState.area, method: "share" });
    }).catch(function () { /* キャンセル時は何もしない */ });
  });

  // ---------- 音域の決め方（歌声で測る / 選んだ歌から推定） ----------
  var currentRangeMethod = "estimate";
  function setRangeMethod(method) {
    currentRangeMethod = method;
    document.querySelectorAll("[data-range-method]").forEach(function (card) {
      var selected = card.dataset.rangeMethod === method;
      card.classList.toggle("selected", selected);
      card.setAttribute("aria-selected", selected ? "true" : "false");
    });
    document.getElementById("range-method-voice").hidden = method !== "voice";
    document.getElementById("range-method-estimate").hidden = method !== "estimate";
    document.getElementById("range-method-key").hidden = method !== "key";
    if (method !== "voice" && voiceMeasure) voiceMeasure.stop();
    if (method === "voice" && voiceMeasure) voiceMeasure.refreshGender();
    if (method === "estimate") renderCalibration();
    if (method === "key") { renderKeyEstResults(); renderKeyEstForm(); }
  }
  document.querySelectorAll("[data-range-method]").forEach(function (card) {
    card.addEventListener("click", function () { setRangeMethod(card.dataset.rangeMethod); });
  });
  if (window.OtoVoice) {
    voiceMeasure = window.OtoVoice.createController({
      getGender: function () { return state.gender; },
      onGenderChange: function (gender) {
        state.gender = gender;
        saveState();
        renderGenderChips();
        renderRecommend();
      },
      getProfile: function () { return state.profile; },
      onShareImage: function (profile) {
        openShareImage(profile, (ob && ob.method === "voice") ? "onboarding" : "voice_result");
      },
      onRegister: function (profile) {
        // オンボーディング内での測定なら、結果画面への遷移まで面倒を見る
        if (ob && ob.method === "voice" && ob.step === 4) {
          finishOnboardingVoice(profile);
          return true;
        }
        state.profile = profile;
        saveState();
        renderAll();
        return false;
      },
      track: function (name, params) {
        var p = Object.assign({}, params || {});
        p.entry = (ob && ob.method === "voice") ? "onboarding" : "profile";
        A.track(name, p);
      }
    });
    voiceMeasure.init();
  }
  document.getElementById("vm-to-recommend-btn").addEventListener("click", function () {
    renderRecommend();
    var t = document.querySelector('.tab[data-tab="recommend"]');
    if (t) t.click();
    window.scrollTo(0, 0);
  });

  document.getElementById("piano-to-recommend-btn").addEventListener("click", function () {
    A.track("piano_to_recommend", {});
    renderRecommend();
    var t = document.querySelector('.tab[data-tab="recommend"]');
    if (t) t.click();
    window.scrollTo(0, 0);
  });

  document.addEventListener("click", function (ev) {
    var sug = ev.target.closest("[data-suggest]");
    if (sug) {
      var sugInput = document.getElementById(
        sug.dataset.suggestArea === "mynote" ? "singable-search" : "recommend-search");
      if (sugInput) {
        sugInput.value = sug.dataset.suggest;
        sugInput.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return;
    }
    var more = ev.target.closest("[data-more]");
    if (more) {
      A.track("more_songs_click", { area: more.dataset.more });
      if (more.dataset.more === "recommend") { recommendLimit += 30; renderRecommend(); }
      else if (more.dataset.more === "calibration") { calLimit += 10; renderCalibration(); }
      else { searchLimit += 30; renderSingable(); }
      return;
    }
    var reg = ev.target.closest("[data-register]");
    if (reg) {
      var id = reg.dataset.register;
      if (state.saved[id]) {
        A.track("note_save", { action: "remove" });
        var removedSaved = state.saved[id];
        delete state.saved[id];
        saveState();
        renderRecommend(); renderSingable(); renderMyNote();
        showUndoToast("マイノートから外しました", function () {
          state.saved[id] = removedSaved;
          saveState();
          renderRecommend(); renderSingable(); renderMyNote();
        });
      } else {
        state.saved[id] = { status: "want", sungKey: "", memo: "", savedAt: new Date().toISOString() };
        A.track("note_save", { action: "add", status: "want" });
        saveState();
        renderRecommend(); renderSingable(); renderMyNote();
        maybeShowInstallPrompt();
      }
      return;
    }
    var det = ev.target.closest("[data-detail]");
    if (det) {
      var detail = det.parentElement.querySelector(".song-detail");
      detail.hidden = !detail.hidden;
      det.textContent = detail.hidden ? "詳細を見る" : "詳細を閉じる";
      return;
    }
    var field = ev.target.closest("[data-field]");
    if (field) {
      selectedField = field.dataset.field;
      renderProfileFields(); renderPiano();
      return;
    }
    var key = ev.target.closest("[data-midi]");
    if (key) {
      var midi = parseInt(key.dataset.midi, 10);
      playTone(midi);
      state.profile[selectedField] = midi;
      A.trackOnce("piano:" + selectedField, "piano_range_set", { field: selectedField });
      // 整合性: 最低音 <= 余裕上限 <= 限界 を保つ
      var p = state.profile;
      if (p.chestHigh < p.chestLow) p.chestHigh = p.chestLow;
      if (p.chestLimit < p.chestHigh) p.chestLimit = p.chestHigh;
      saveState();
      renderProfileFields(); renderPiano(); renderRecommend(); renderSingable(); renderMyNote();
      return;
    }
    var cal = ev.target.closest("[data-cal-song]");
    if (cal) {
      var cid = cal.dataset.calSong;
      var prevRating = state.calibration[cid];
      if (prevRating === cal.dataset.rating) delete state.calibration[cid];
      else {
        state.calibration[cid] = cal.dataset.rating;
        var panel = cal.closest(".tab-panel");
        A.track("song_rating", { rating: cal.dataset.rating, area: panel ? panel.id.replace("tab-", "") : "unknown" });
      }
      saveState();
      if (cal.dataset.rating === "muri" && prevRating !== "muri") {
        showUndoToast("「無理」にしたのでおすすめから隠しました", function () {
          if (prevRating) state.calibration[cid] = prevRating;
          else delete state.calibration[cid];
          saveState();
          renderRecommend(); renderSingable(); renderMyNote();
          if (document.getElementById("tab-profile").classList.contains("active")) renderCalibration();
        });
      }
      if (document.getElementById("tab-profile").classList.contains("active")) renderCalibration();
      renderSingable();
      renderMyNote();
      renderRecommend();
      renderProfileTune();
      return;
    }
    if (ev.target.closest("[data-profile-tune-apply]")) { applyProfileTune(); return; }
    if (ev.target.closest("[data-profile-tune-dismiss]")) { dismissProfileTune(); return; }
    var todayToggle = ev.target.closest("[data-today-toggle]");
    if (todayToggle) {
      var tid = todayToggle.dataset.todayToggle;
      var panelEl = todayToggle.closest(".tab-panel");
      var area = panelEl ? panelEl.id.replace("tab-", "") : "unknown";
      if (isInToday(tid)) {
        state.today.items = state.today.items.filter(function (it) { return it.id !== tid; });
        A.track("today_list_remove", { area: area });
      } else {
        state.today.items.push({ id: tid, done: false });
        A.track("today_list_add", { area: area, count: state.today.items.length });
      }
      saveState();
      refreshTodayToggleButtons();
      renderToday();
      return;
    }
    var todayDone = ev.target.closest("[data-today-done]");
    if (todayDone) {
      var doneItem = state.today.items.filter(function (it) { return it.id === todayDone.dataset.todayDone; })[0];
      if (doneItem) {
        doneItem.done = !doneItem.done;
        A.track("today_song_done", { action: doneItem.done ? "done" : "undone" });
        saveState();
        renderToday();
      }
      return;
    }
    var todayMove = ev.target.closest("[data-today-move]");
    if (todayMove) {
      var items = state.today.items;
      var idx = items.findIndex(function (it) { return it.id === todayMove.dataset.todayId; });
      var swap = idx + parseInt(todayMove.dataset.todayMove, 10);
      if (idx >= 0 && swap >= 0 && swap < items.length) {
        var tmp = items[idx]; items[idx] = items[swap]; items[swap] = tmp;
        saveState();
        renderToday();
      }
      return;
    }
    var todayRemove = ev.target.closest("[data-today-remove]");
    if (todayRemove) {
      state.today.items = state.today.items.filter(function (it) { return it.id !== todayRemove.dataset.todayRemove; });
      A.track("today_list_remove", { area: "today" });
      saveState();
      refreshTodayToggleButtons();
      renderToday();
      return;
    }
    var del = ev.target.closest("[data-note-delete]");
    if (del) {
      var delId = del.dataset.noteDelete;
      var removedNote = state.saved[delId];
      delete state.saved[delId];
      saveState();
      renderRecommend(); renderSingable(); renderMyNote();
      if (removedNote) showUndoToast("マイノートから削除しました", function () {
        state.saved[delId] = removedNote;
        saveState();
        renderRecommend(); renderSingable(); renderMyNote();
      });
    }
  });

  document.addEventListener("change", function (ev) {
    var st = ev.target.closest("[data-note-status]");
    if (st && state.saved[st.dataset.noteStatus]) {
      state.saved[st.dataset.noteStatus].status = st.value;
      A.track("note_status_change", { status: st.value });
      saveState(); renderMyNote();
    }
  });
  document.addEventListener("input", function (ev) {
    var k = ev.target.closest("[data-note-key]");
    if (k && state.saved[k.dataset.noteKey]) {
      state.saved[k.dataset.noteKey].sungKey = k.value;
      saveState();
      if (todayOpen) renderToday(); // 当日モードのキー表示に即反映
    }
    var m = ev.target.closest("[data-note-memo]");
    if (m && state.saved[m.dataset.noteMemo]) {
      state.saved[m.dataset.noteMemo].memo = m.value;
      saveState();
    }
  });


  // ---------- 初回オンボーディング ----------
  var OB_PRESETS = {
    male: {
      good:   { chestLow: 45, chestHigh: 69, chestLimit: 71, falsettoHigh: 74 },
      normal: { chestLow: 47, chestHigh: 67, chestLimit: 69, falsettoHigh: 72 },
      weak:   { chestLow: 48, chestHigh: 64, chestLimit: 65, falsettoHigh: 69 }
    },
    female: {
      good:   { chestLow: 53, chestHigh: 74, chestLimit: 76, falsettoHigh: 79 },
      normal: { chestLow: 55, chestHigh: 71, chestLimit: 72, falsettoHigh: 76 },
      weak:   { chestLow: 55, chestHigh: 69, chestLimit: 69, falsettoHigh: 72 }
    },
    other: {
      good:   { chestLow: 48, chestHigh: 71, chestLimit: 72, falsettoHigh: 76 },
      normal: { chestLow: 50, chestHigh: 69, chestLimit: 71, falsettoHigh: 74 },
      weak:   { chestLow: 50, chestHigh: 67, chestLimit: 69, falsettoHigh: 72 }
    }
  };
  var OB_SONGS = {
    male: {
      good: ["ライラック", "ダーリン", "シンデレラボーイ", "怪獣の花唄", "高嶺の花子さん", "Pretender", "ケセラセラ", "Soranji", "恋人ごっこ", "シャルル"],
      normal: ["水平線", "Lemon", "チェリー", "奏(かなで)", "小さな恋のうた", "高嶺の花子さん", "サウダージ", "怪獣の花唄", "栄光の架橋", "I LOVE YOU"],
      weak: ["サクラウサギ", "水平線", "恋", "ハッピーエンド", "奏(かなで)", "Lemon", "I LOVE YOU", "メロディー", "島人ぬ宝", "赤い糸"]
    },
    female: {
      good: ["愛をこめて花束を", "First Love", "366日", "丸の内サディスティック", "雪の華", "Story", "ハレンチ", "晩餐歌", "アイノカタチ feat.HIDE(GReeeeN)", "大阪LOVER"],
      normal: ["マリーゴールド", "ハナミズキ", "糸", "カブトムシ", "雪の華", "Story", "First Love", "愛をこめて花束を", "366日", "丸の内サディスティック"],
      weak: ["糸", "ハナミズキ", "マリーゴールド", "カブトムシ", "木綿のハンカチーフ", "KissHug", "気まぐれロマンティック", "タッチ", "裸の心", "未来予想図Ⅱ"]
    },
    other: {
      good: ["ライラック", "愛をこめて花束を", "シンデレラボーイ", "First Love", "怪獣の花唄", "366日", "Pretender", "雪の華", "ケセラセラ", "丸の内サディスティック"],
      normal: ["水平線", "マリーゴールド", "Lemon", "ハナミズキ", "チェリー", "糸", "高嶺の花子さん", "雪の華", "小さな恋のうた", "Story"],
      weak: ["サクラウサギ", "糸", "水平線", "ハナミズキ", "恋", "マリーゴールド", "奏(かなで)", "カブトムシ", "I LOVE YOU", "木綿のハンカチーフ"]
    }
  };
  var ob = null;

  function obSongs() {
    var byGender = OB_SONGS[ob.gender] || OB_SONGS.other;
    var titles = byGender[ob.aptitude] || byGender.normal;
    return titles.map(function (t) {
      return allSongs().filter(function (s) { return s.title === t; })[0];
    }).filter(Boolean);
  }

  // 歌声測定の画面は音域タブのものをそのままオンボーディング内へ移して使う。
  // 要素を移動するだけなので、測定ロジック・リスナー・マイク状態はそのまま生きる。
  var voiceHome = null;
  function parkVoiceMeasure() {
    var el = document.getElementById("range-method-voice");
    if (!el) return;
    if (!voiceHome) voiceHome = { parent: el.parentNode, next: el.nextSibling };
    el.classList.remove("ob-voice");
    el.hidden = currentRangeMethod !== "voice";
    if (el.parentNode !== voiceHome.parent) {
      voiceHome.parent.insertBefore(el, voiceHome.next);
    }
  }
  function mountVoiceMeasure() {
    var slot = document.getElementById("ob-voice-slot");
    var el = document.getElementById("range-method-voice");
    if (!slot || !el) return;
    if (!voiceHome) voiceHome = { parent: el.parentNode, next: el.nextSibling };
    el.classList.add("ob-voice"); // 性別は選択済みなので性別選択欄は隠す（CSS）
    el.hidden = false;
    slot.appendChild(el);
    if (voiceMeasure) voiceMeasure.refreshGender();
  }

  function renderOnboarding(keepScroll) {
    var box = document.getElementById("onboarding");
    // innerHTML差し替えで測定画面の要素が消えないよう、先に音域タブへ戻しておく
    parkVoiceMeasure();
    if (!ob) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    // 歌声で測る人は得意度質問を飛ばすので全5ステップ、曲から推定は全6ステップ
    var obTotal = ob.method === "ratings" ? 6 : 5;
    var obCurrent = ob.step === 6 ? obTotal : ob.step;
    var dots = [];
    for (var di = 1; di <= obTotal; di++) {
      dots.push('<span class="ob-dot' + (obCurrent >= di ? " active" : "") + '"></span>');
    }
    dots = dots.join("");
    var body = "";
    if (ob.step === 1) {
      body = '<div class="ob-emoji">🎵</div>' +
        '<h2 class="ob-title">こんにちは！<br>オトノートへようこそ</h2>' +
        '<p class="ob-text">オトノートは、あなたの音域に合うカラオケ曲を見つけるノートです。</p>' +
        '<p class="ob-text">声が低くて歌える曲が少ない、高音が苦手で新しい曲を探すのが大変…。そんなときに、<b>①歌いやすい曲</b>と<b>②挑戦すれば歌える曲</b>を、推奨キー付きで提案します。</p>' +
        '<p class="ob-text">まずは1分ほどで、あなたの音域を教えてください。</p>' +
        '<button class="primary-btn ob-main-btn" data-ob="start">はじめる</button>' +
        '<button class="ob-skip" data-ob="skip">あとで設定する</button>';
    } else if (ob.step === 2) {
      body = '<h2 class="ob-title">あなたの性別は？</h2>' +
        '<p class="ob-text">音域の目安を決めるために使います。あとから変更できます。</p>' +
        '<div class="ob-choices">' +
        '<button class="ob-choice' + (ob.gender === "male" ? " selected" : "") + '" data-ob-gender="male">男性</button>' +
        '<button class="ob-choice' + (ob.gender === "female" ? " selected" : "") + '" data-ob-gender="female">女性</button>' +
        '<button class="ob-choice' + (ob.gender === "other" && ob.genderChosen ? " selected" : "") + '" data-ob-gender="other">答えない</button>' +
        '</div>';
    } else if (ob.step === 4 && ob.method === "ratings") {
      body = '<h2 class="ob-title">高い音は得意ですか？</h2>' +
        '<p class="ob-text">カラオケでサビの高音を歌うときの感覚で選んでください。</p>' +
        '<div class="ob-choices">' +
        '<button class="ob-choice' + (ob.aptitude === "good" ? " selected" : "") + '" data-ob-apt="good">得意<small>高音も気持ちよく出る</small></button>' +
        '<button class="ob-choice' + (ob.aptitude === "normal" && ob.aptChosen ? " selected" : "") + '" data-ob-apt="normal">普通<small>曲によってはきつい</small></button>' +
        '<button class="ob-choice' + (ob.aptitude === "weak" ? " selected" : "") + '" data-ob-apt="weak">苦手<small>高音はすぐ裏返る・出ない</small></button>' +
        '</div>';
    } else if (ob.step === 3) {
      body = '<h2 class="ob-title">音域の決め方は？</h2>' +
        '<p class="ob-text">好きな方を選んでください。あとから音域タブでやり直せます。</p>' +
        '<div class="ob-choices">' +
        '<button class="ob-choice' + (ob.method === "ratings" ? " selected" : "") + '" data-ob-method="ratings">🎵 曲から音域を推定する<small>知ってる曲を「余裕／ギリギリ／無理」で答えるだけ。声を出さなくてOK</small></button>' +
        '<button class="ob-choice' + (ob.method === "voice" ? " selected" : "") + '" data-ob-method="voice">🎤 実際に歌声で測る<small>ガイド音に合わせて歌って、どこまで出るか実際に測る。マイクを使います（録音は送りません）。かなり声を出すので、家でやるのがおすすめ</small></button>' +
        '</div>' +
        '<button class="ob-skip" data-ob="finish-preset">どちらもせず、目安だけで始める</button>';
    } else if (ob.step === 4 && ob.method === "voice") {
      body = '<h2 class="ob-title">実際に歌声で測ろう</h2>' +
        '<p class="ob-text">ガイド音に合わせて歌うだけです。途中でやめたくなったら、下のボタンで曲からの推定に切り替えられます。</p>' +
        '<div id="ob-voice-slot"></div>' +
        '<button class="ob-skip" data-ob="voice-to-ratings">やめて曲から推定する</button>';
    } else if (ob.step === 5) {
      var songs = obSongs();
      var rated = Object.keys(ob.ratings).filter(function (id) { return ob.ratings[id] !== "unknown"; }).length;
      body = '<h2 class="ob-title">この曲、原曲キーで歌えますか？</h2>' +
        '<p class="ob-text">' + (ob.aptitude === "good" ? "高音が得意な人向けに、高めの曲を集めました。" : ob.aptitude === "weak" ? "高音が苦手な人向けに、低めの曲を集めました。" : "") + '知っている曲だけでOKです。「無理」な曲があると音域の推定が正確になります。（' + rated + '曲回答中）</p>' +
        songs.map(function (s) {
          var r = ob.ratings[s.id] || "";
          function btn(v, label) {
            return '<button class="rating-btn' + (r === v ? " active" : "") +
              '" data-ob-song="' + esc(s.id) + '" data-ob-rating="' + v + '">' + label + "</button>";
          }
          return '<div class="calibration-item"><div><span class="cal-title">' + esc(s.title) + "</span> " +
            '<span class="cal-artist">' + esc(s.artist) + "</span></div>" +
            '<div class="rating-btns">' + btn("easy", "余裕") + btn("giri", "ギリギリ") +
            btn("muri", "無理") + btn("unknown", "知らない") + "</div></div>";
        }).join("") +
        '<button class="primary-btn ob-main-btn" data-ob="finish"' + (rated >= 3 ? "" : " disabled") +
        '>音域を決める（あと' + Math.max(0, 3 - rated) + '曲）</button>' +
        '<button class="ob-skip" data-ob="finish-preset">曲の回答をスキップする</button>';
    } else if (ob.step === 6) {
      var p = state.profile;
      var counts = { easy: 0, challenge: 0 };
      allSongs().forEach(function (s) {
        var level = L.judgeSong(p, s).original.level;
        if (counts[level] !== undefined) counts[level]++;
      });
      body = '<div class="ob-emoji">🎤</div>' +
        '<h2 class="ob-title">あなたの音域が決まりました</h2>' +
        '<p class="ob-text">地声 <b>' + L.noteLabel(p.chestLow) + " 〜 " + L.noteLabel(p.chestHigh) + "</b>（余裕）<br>" +
        "単発の限界 " + L.noteLabel(p.chestLimit) + " ／ 裏声 " + L.noteLabel(p.falsettoHigh) + " まで</p>" +
        '<p class="ob-text">今のランキング曲の中に、<b>①歌いやすい曲が' + counts.easy + '曲</b>、<b>②挑戦すれば歌える曲が' + counts.challenge + '曲</b>あります。</p>' +
        '<p class="ob-text">音域は「音域設定」タブでいつでも微調整できます。</p>' +
        '<button class="primary-btn ob-main-btn" data-ob="done">では、見てみましょう</button>';
    }
    var back = (ob.step >= 2 && ob.step <= 5)
      ? '<button class="ob-back" data-ob="back">← 戻る</button>' : "";
    var prevScroll = box.scrollTop;
    box.innerHTML = '<div class="ob-card">' + back + '<div class="ob-dots">' + dots + "</div>" + body + "</div>";
    if (ob.step === 4 && ob.method === "voice") mountVoiceMeasure();
    box.scrollTop = keepScroll ? prevScroll : 0;
  }


  // 初回設定の完了は、状態データ・専用キー・Cookieの3か所に残す。
  // どれか1つでも残っていれば、アップデート後も初回画面を出さない。
  function markOnboarded() {
    if (ob && ob.gender) state.gender = ob.gender;
    state.onboarded = true;
    saveState();
    if (FRESH) return; // お試しモードでは完了フラグも残さない
    try { localStorage.setItem("otonote-onboarded", "1"); } catch (e) {}
    try {
      document.cookie = "otonote-onboarded=1; max-age=" + (60 * 60 * 24 * 365) + "; path=/; SameSite=Lax";
    } catch (e) {}
  }
  function hasHistory() {
    if (FRESH) return !!state.onboarded; // お試しモードは常に初期状態から
    if (state.onboarded) return true;
    try { if (localStorage.getItem("otonote-onboarded")) return true; } catch (e) {}
    try { if (document.cookie.indexOf("otonote-onboarded=1") !== -1) return true; } catch (e) {}
    // 保存曲・評価・手動追加のどれかがあれば利用履歴ありとみなす
    if (Object.keys(state.saved).length || Object.keys(state.calibration).length ||
        state.manualSongs.length) return true;
    return false;
  }

  function startOnboarding() {
    A.track("onboarding_start", { entry: FRESH ? "fresh" : (hasHistory() ? "redo" : "first") });
    var sheet = document.getElementById("settings-sheet");
    if (sheet) sheet.hidden = true;
    if (voiceMeasure) voiceMeasure.stop();
    ob = { step: 1, gender: "other", aptitude: "normal", ratings: {}, method: null };
    renderOnboarding();
  }

  function finishOnboarding(useRatings) {
    var preset = OB_PRESETS[ob.gender][ob.aptitude];
    var profile = Object.assign({}, preset);
    if (useRatings) {
      var entries = Object.keys(ob.ratings)
        .filter(function (id) { return ob.ratings[id] !== "unknown"; })
        .map(function (id) {
          var song = songById(id);
          return song ? { song: song, rating: ob.ratings[id] } : null;
        }).filter(Boolean);
      entries.forEach(function (e) { state.calibration[e.song.id] = e.rating; });
      var result = L.estimateProfile(entries);
      if (result) {
        profile.chestLow = Math.min(preset.chestLow, result.profile.chestLow);
        profile.chestHigh = result.profile.chestHigh;
        profile.chestLimit = Math.max(result.profile.chestLimit, profile.chestHigh);
        if (result.profile.falsettoHigh != null) {
          profile.falsettoHigh = Math.max(preset.falsettoHigh, result.profile.falsettoHigh);
        }
      }
    }
    state.profile = profile;
    A.track("onboarding_complete", {
      method: useRatings ? "ratings" : "preset",
      rated_count: useRatings ? Object.keys(ob.ratings).filter(function (id) { return ob.ratings[id] !== "unknown"; }).length : 0
    });
    markOnboarded();
    ob.step = 6;
    renderAll();
    renderOnboarding();
  }

  function finishOnboardingVoice(profile) {
    state.profile = profile;
    A.track("onboarding_complete", { method: "voice", rated_count: 0 });
    markOnboarded();
    if (voiceMeasure) voiceMeasure.stop(); // 測定画面を初期状態に戻して音域タブへ返す
    ob.step = 6;
    renderAll();
    renderOnboarding();
  }

  document.addEventListener("click", function (ev) {
    if (!ob) return;
    var action = ev.target.closest("[data-ob]");
    var gender = ev.target.closest("[data-ob-gender]");
    var apt = ev.target.closest("[data-ob-apt]");
    var methodBtn = ev.target.closest("[data-ob-method]");
    var rate = ev.target.closest("[data-ob-song]");
    if (gender) { ob.gender = gender.dataset.obGender; ob.genderChosen = true; ob.step = 3; renderOnboarding(); return; }
    if (apt) { ob.aptitude = apt.dataset.obApt; ob.aptChosen = true; ob.step = 5; renderOnboarding(); return; }
    if (methodBtn) {
      ob.method = methodBtn.dataset.obMethod;
      A.track("onboarding_method_select", { method: ob.method, entry: "choice" });
      if (ob.method === "voice") {
        // 性別は選択済みの値を使い、測れなかった項目は性別プリセット（得意度は普通扱い）で補う
        state.gender = ob.gender;
        state.profile = Object.assign({}, OB_PRESETS[ob.gender].normal);
      }
      ob.step = 4; // 歌声で測る→測定へ直接、曲から推定→得意度質問へ
      renderOnboarding();
      return;
    }
    if (rate) {
      var id = rate.dataset.obSong;
      if (ob.ratings[id] === rate.dataset.obRating) delete ob.ratings[id];
      else ob.ratings[id] = rate.dataset.obRating;
      renderOnboarding(true); // 回答のたびに一番上に戻らないようにスクロール位置を保持
      return;
    }
    if (!action) return;
    var kind = action.dataset.ob;
    if (kind === "start") { ob.step = 2; renderOnboarding(); }
    else if (kind === "back") {
      if (ob.step === 4 && ob.method === "voice" && voiceMeasure) voiceMeasure.stop();
      ob.step = Math.max(1, ob.step - 1); renderOnboarding();
    }
    else if (kind === "voice-to-ratings") {
      if (voiceMeasure) voiceMeasure.stop();
      ob.method = "ratings";
      A.track("onboarding_method_select", { method: "ratings", entry: "voice_switch" });
      ob.step = ob.aptChosen ? 5 : 4; renderOnboarding(); // 得意度が未回答なら質問から
    }
    else if (kind === "skip") {
      if (voiceMeasure) voiceMeasure.stop();
      A.track("onboarding_complete", { method: "skip", rated_count: 0 });
      markOnboarded(); ob = null; renderOnboarding();
    } else if (kind === "finish") finishOnboarding(true);
    else if (kind === "finish-preset") finishOnboarding(false);
    else if (kind === "done") { ob = null; renderOnboarding(); var t = document.querySelector('.tab[data-tab="recommend"]'); if (t) t.click(); window.scrollTo(0, 0); if (!state.coachSeen) setTimeout(showCoachMarks, 300); }
  });

  var redoBtn = document.getElementById("redo-onboarding-btn");
  if (redoBtn) redoBtn.addEventListener("click", startOnboarding);

  // ---------- タグ絞り込み ----------
  document.addEventListener("click", function (ev) {
    var tagChip = ev.target.closest("[data-tag]");
    if (tagChip) {
      var tag = tagChip.dataset.tag;
      recommendTags[tag] = !recommendTags[tag];
      if (recommendTags[tag]) A.track("filter_apply", { filter_type: "tag", filter_value: tag });
      tagChip.classList.toggle("active", !!recommendTags[tag]);
      recommendLimit = 30; renderRecommend();
      return;
    }
    var eraChipEl = ev.target.closest("[data-era]");
    if (eraChipEl) {
      var era = parseInt(eraChipEl.dataset.era, 10);
      recommendEra = recommendEra === era ? null : era;
      if (recommendEra) A.track("filter_apply", { filter_type: "era", filter_value: String(era) });
      document.querySelectorAll("[data-era]").forEach(function (c) {
        c.classList.toggle("active", parseInt(c.dataset.era, 10) === recommendEra);
      });
      recommendLimit = 30; renderRecommend();
      return;
    }
    var clearEra = ev.target.closest("[data-clear-era]");
    if (clearEra) {
      recommendEra = null;
      document.querySelectorAll("[data-era]").forEach(function (c) { c.classList.remove("active"); });
      recommendLimit = 30; renderRecommend();
      return;
    }
    var clearTag = ev.target.closest("[data-clear-tag]");
    if (clearTag) {
      recommendTags[clearTag.dataset.clearTag] = false;
      document.querySelectorAll("[data-tag]").forEach(function (c) {
        if (c.dataset.tag === clearTag.dataset.clearTag) c.classList.remove("active");
      });
      recommendLimit = 30; renderRecommend();
      return;
    }
  });

  // ---------- シート（絞り込み・設定） ----------
  function openSheet(id) { var el = document.getElementById(id); if (el) el.hidden = false; }
  function closeSheet(id) { var el = document.getElementById(id); if (el) el.hidden = true; }
  var filterOpenBtn = document.getElementById("filter-open-btn");
  if (filterOpenBtn) filterOpenBtn.addEventListener("click", function () { openSheet("filter-sheet"); });
  var settingsBtn = document.getElementById("settings-btn");
  if (settingsBtn) settingsBtn.addEventListener("click", function () { openSheet("settings-sheet"); });
  document.addEventListener("click", function (ev) {
    var closer = ev.target.closest("[data-close-sheet]");
    if (closer) { closeSheet(closer.dataset.closeSheet); return; }
    if (ev.target.classList && ev.target.classList.contains("sheet-overlay")) ev.target.hidden = true;
    if (ev.target.id === "active-filter-chip") {
      recommendFilter = "all";
      document.querySelectorAll("[data-filter]").forEach(function (c) {
        c.classList.remove("active");
      });
      recommendLimit = 30; renderRecommend();
    }
    if (ev.target.id === "active-high-chip") {
      var sel = document.getElementById("recommend-high-max");
      if (sel) sel.value = "";
      recommendLimit = 30; renderRecommend();
    }
  });

  // ---------- コーチマーク（使い方3枚） ----------
  var COACH_STEPS = [
    { target: "#filter-open-btn", text: "おすすめは①歌いやすい曲から出てるよ。判定の切り替えやタグは「絞り込み」から。" },
    { target: "#recommend-list .song-card", text: "好きな歌手は♡で登録すると、その曲が上に出るようになるよ。" },
    { target: '.tab[data-tab="mynote"]', text: "歌いたい曲は「登録」してマイノートへ。歌ったキーとメモも残せるよ。" },
    { target: "#settings-btn", text: "最後に、⚙設定から「ホーム画面に追加」しておくと、アプリみたいにすぐ開けるよ。" }
  ];
  function showCoachMarks() {
    var step = 0;
    var overlay = document.createElement("div");
    overlay.className = "coach-overlay";
    document.body.appendChild(overlay);
    function render() {
      var s = COACH_STEPS[step];
      var el = document.querySelector(s.target);
      var rect = el ? el.getBoundingClientRect() : null;
      var hole = rect
        ? '<div class="coach-hole" style="left:' + (rect.left - 6) + "px;top:" + (rect.top - 6) +
          "px;width:" + (rect.width + 12) + "px;height:" + (rect.height + 12) + 'px"></div>'
        : "";
      overlay.innerHTML = hole +
        '<div class="coach-card" style="top:0;visibility:hidden">' +
        '<div class="coach-dots">' + COACH_STEPS.map(function (_, i) {
          return '<span class="' + (i === step ? "on" : "") + '"></span>';
        }).join("") + "</div>" +
        "<p>" + esc(s.text) + "</p>" +
        '<div class="coach-btns"><button class="coach-skip">スキップ</button>' +
        '<button class="coach-next">' + (step === COACH_STEPS.length - 1 ? "はじめる" : "次へ") + "</button></div></div>";
      // 実測したカード高さで位置を決める（下に収まらなければ上、必ず画面内）
      var card = overlay.querySelector(".coach-card");
      card.style.top = L.coachCardTop(
        rect ? rect.top : null, rect ? rect.bottom : null,
        card.offsetHeight, window.innerHeight) + "px";
      card.style.visibility = "visible";
      overlay.querySelector(".coach-skip").addEventListener("click", finish);
      overlay.querySelector(".coach-next").addEventListener("click", function () {
        step++;
        if (step >= COACH_STEPS.length) finish();
        else render();
      });
    }
    function finish() {
      window.removeEventListener("resize", render);
      overlay.remove();
      state.coachSeen = true;
      saveState();
    }
    // 回転・リサイズで吹き出しが画面外に出ないよう再配置する
    window.addEventListener("resize", render);
    render();
  }
  var coachReplayBtn = document.getElementById("coach-replay-btn");
  if (coachReplayBtn) coachReplayBtn.addEventListener("click", function () {
    closeSheet("settings-sheet");
    var t = document.querySelector('.tab[data-tab="recommend"]');
    if (t) t.click();
    window.scrollTo(0, 0);
    setTimeout(showCoachMarks, 150);
  });

  // ---------- ホーム画面に追加 ----------
  var deferredInstall = null;
  window.addEventListener("beforeinstallprompt", function (ev) {
    ev.preventDefault();
    deferredInstall = ev;
    var btn = document.getElementById("install-btn");
    if (btn) btn.hidden = false;
    var guide = document.getElementById("install-guide");
    if (guide) guide.hidden = true;
  });
  var installBtn = document.getElementById("install-btn");
  if (installBtn) installBtn.addEventListener("click", function () {
    if (!deferredInstall) return;
    A.track("install_click", {});
    deferredInstall.prompt();
    deferredInstall = null;
    installBtn.hidden = true;
  });

  // マイノートに保存した直後に、ホーム画面追加を一度だけ促す（リピーター導線）
  function maybeShowInstallPrompt() {
    try {
      if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) return;
      if (Object.keys(state.saved).length < 3) return;
      var dismissedAt = state.installPromptDismissedAt || 0;
      if (Date.now() - dismissedAt < 30 * 24 * 60 * 60 * 1000) return;
      if (document.getElementById("install-toast")) return;
      var isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
      var el = document.createElement("div");
      el.id = "install-toast";
      el.className = "install-toast";
      el.innerHTML = "<span>マイノートを次回すぐ開けるように、ホーム画面に追加しませんか？" +
        (isIos && !deferredInstall
          ? "<br><small>Safariの下の共有ボタン（□に↑）→「ホーム画面に追加」</small>" : "") +
        '</span><button type="button" class="install-toast-yes">追加する</button>' +
        '<button type="button" class="install-toast-no">あとで</button>';
      document.body.appendChild(el);
      A.track("install_prompt_show", {});
      el.querySelector(".install-toast-yes").addEventListener("click", function () {
        A.track("install_click", {});
        if (deferredInstall) {
          deferredInstall.prompt();
          deferredInstall = null;
          if (installBtn) installBtn.hidden = true;
        }
        state.installPromptDismissedAt = Date.now();
        saveState();
        el.remove();
      });
      el.querySelector(".install-toast-no").addEventListener("click", function () {
        state.installPromptDismissedAt = Date.now();
        saveState();
        el.remove();
      });
      setTimeout(function () { if (el.parentNode) el.remove(); }, 15000);
    } catch (e) { /* 促しが出なくても保存自体は成立する */ }
  }

  // ---------- QRコードでデータ引き継ぎ（アカウント不要） ----------
  function bytesToB64url(bytes) {
    var bin = "";
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlToBytes(str) {
    var b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function encodeTransfer() {
    var json = JSON.stringify(state);
    if (window.CompressionStream) {
      var stream = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
      return new Response(stream).arrayBuffer().then(function (buf) {
        return "g" + bytesToB64url(new Uint8Array(buf));
      });
    }
    return Promise.resolve("r" + bytesToB64url(new TextEncoder().encode(json)));
  }
  function decodeTransfer(code) {
    var bytes = b64urlToBytes(code.slice(1));
    if (code[0] === "g" && window.DecompressionStream) {
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      return new Response(stream).text();
    }
    return Promise.resolve(new TextDecoder().decode(bytes));
  }
  var qrMakeBtn = document.getElementById("qr-make-btn");
  if (qrMakeBtn) qrMakeBtn.addEventListener("click", function () {
    var area = document.getElementById("qr-area");
    area.innerHTML = '<p class="small">作成中…</p>';
    A.track("transfer_qr_create", {});
    encodeTransfer().then(function (code) {
      var url = location.origin + location.pathname + "?import=" + code;
      area.innerHTML = "";
      if (url.length <= 1800 && window.QRCode) {
        var box = document.createElement("div");
        box.className = "qr-box";
        area.appendChild(box);
        new QRCode(box, { text: url, width: 280, height: 280, correctLevel: QRCode.CorrectLevel.L });
        area.insertAdjacentHTML("beforeend",
          '<p class="small">新しい端末のカメラでこのQRコードを読み取ると、データが引き継がれます。</p>');
      } else {
        area.insertAdjacentHTML("beforeend",
          '<p class="small">データ量が多いためQRコードに収まりませんでした。下のリンクをコピーして新しい端末で開いてください。</p>');
      }
      var input = document.createElement("input");
      input.className = "qr-link";
      input.readOnly = true;
      input.value = url;
      input.addEventListener("click", function () { input.select(); });
      area.appendChild(input);
      var copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "primary-btn";
      copyBtn.textContent = "引き継ぎリンクをコピー";
      copyBtn.addEventListener("click", function () {
        function done() { copyBtn.textContent = "コピーしました"; }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(done, function () { input.select(); });
        } else { input.select(); try { document.execCommand("copy"); done(); } catch (e) {} }
      });
      area.appendChild(copyBtn);
      area.insertAdjacentHTML("beforeend",
        '<p class="small">ホーム画面版へ引き継ぐ場合は、このリンクをコピーして、ホーム画面版の案内画面に貼り付けてください（QRをカメラで読むとSafariで開いてしまいます）。</p>');
    }).catch(function () {
      area.innerHTML = '<p class="small">作成に失敗しました。もう一度お試しください。</p>';
    });
  });
  // 引き継ぎデータを取り込む（リンク経由・貼り付け経由共通）
  function applyImport(code) {
    return decodeTransfer(code).then(function (json) {
      var incoming = JSON.parse(json);
      if (!incoming || !incoming.profile) throw new Error("invalid");
      if (!confirm("引き継ぎデータが見つかりました。この端末のデータを上書きして引き継ぎますか？")) return false;
      state = incoming;
      state.profile = Object.assign({}, DEFAULT_PROFILE, state.profile);
      state.saved = state.saved || {};
      state.calibration = state.calibration || {};
      state.manualSongs = state.manualSongs || [];
      state.favoriteArtists = state.favoriteArtists || [];
      state.favBoostOff = state.favBoostOff || [];
      state.profileTuneCooldown = state.profileTuneCooldown || {};
      normalizeToday();
      saveState();
      markOnboarded();
      renderAll();
      alert("引き継ぎが完了しました。");
      return true;
    });
  }
  // 引き継ぎリンクを開いたとき
  var importCode = FRESH ? null : new URLSearchParams(location.search).get("import");
  if (importCode) {
    applyImport(importCode).catch(function () {
      alert("引き継ぎデータを読み取れませんでした。");
    }).then(function () {
      history.replaceState(null, "", location.pathname);
    });
  }

  // ---------- ホーム画面版で初めて開いた時のデータ引き継ぎ案内 ----------
  // iOSではSafariとホーム画面版（standalone）でlocalStorageが別になるため、
  // ホーム画面版の初回はデータが空に見える。その時に引き継ぎ方法を案内する。
  function isStandalone() {
    try {
      return window.matchMedia("(display-mode: standalone)").matches || !!navigator.standalone;
    } catch (e) { return false; }
  }
  // 実データ（登録曲・評価・音域など）があるか。onboardedフラグやCookieは
  // Safariとホーム画面版で共有・混入しうるため、ここでは数えない。
  function hasRealData() {
    if (Object.keys(state.saved).length || Object.keys(state.calibration).length ||
        state.manualSongs.length || state.favoriteArtists.length) return true;
    if (state.gender) return true;
    var p = state.profile || {};
    return ["chestLow", "chestHigh", "chestLimit", "falsettoHigh"].some(function (k) {
      return p[k] !== DEFAULT_PROFILE[k];
    });
  }
  function shouldShowTransferGuide() {
    if (FRESH || importCode) return false;
    if (!isStandalone()) return false;
    if (hasRealData()) return false; // 実データがあるユーザーには出さない
    try { if (localStorage.getItem("otonote-transfer-guide-dismissed")) return false; } catch (e) {}
    return true;
  }
  function showTransferGuide() {
    var box = document.getElementById("onboarding");
    if (!box) { startOnboarding(); return; }
    A.track("transfer_guide_show", {});
    box.hidden = false;
    box.innerHTML = '<div class="ob-card">' +
      '<div class="ob-emoji">🏠</div>' +
      '<h2 class="ob-title">ホーム画面版へようこそ</h2>' +
      '<p class="ob-text">Safariでオトノートを使っていた人は、登録した曲や音域をここに引き継げます（ホーム画面版はSafariとデータの保存場所が別なため、最初は空に見えます）。</p>' +
      '<p class="ob-text"><b>引き継ぎ方</b><br>' +
      '1. Safariでオトノートを開く<br>' +
      '2. 設定の「引き継ぎQRコードを作る」を押す<br>' +
      '3. 「引き継ぎリンクをコピー」を押す<br>' +
      '4. この画面に戻って、下にリンクを貼り付ける</p>' +
      '<p class="ob-text"><small>※QRコードをカメラで読み取るとSafariで開いてしまうため、リンクの貼り付けが確実です。</small></p>' +
      '<input id="transfer-paste" class="qr-link" type="text" placeholder="引き継ぎリンクをここに貼り付け" autocomplete="off">' +
      '<button class="primary-btn ob-main-btn" id="transfer-paste-btn">引き継ぐ</button>' +
      '<p class="ob-text" id="transfer-paste-msg" hidden></p>' +
      '<button class="ob-skip" id="transfer-guide-new">引き継がず、新しく始める</button>' +
      '</div>';
    box.scrollTop = 0;
    document.getElementById("transfer-guide-new").addEventListener("click", function () {
      try { localStorage.setItem("otonote-transfer-guide-dismissed", "1"); } catch (e) {}
      A.track("transfer_guide_dismiss", {});
      startOnboarding();
    });
    document.getElementById("transfer-paste-btn").addEventListener("click", function () {
      var raw = document.getElementById("transfer-paste").value.trim();
      var msg = document.getElementById("transfer-paste-msg");
      var m = raw.match(/[?&]import=([^&\s]+)/);
      var code = m ? decodeURIComponent(m[1]) : raw;
      if (!code) {
        msg.hidden = false;
        msg.textContent = "リンクが空です。Safari側でコピーしたリンクを貼り付けてください。";
        return;
      }
      applyImport(code).then(function (done) {
        if (done) {
          A.track("transfer_guide_import", {});
          box.hidden = true;
          box.innerHTML = "";
        }
      }).catch(function () {
        msg.hidden = false;
        msg.textContent = "引き継ぎデータを読み取れませんでした。リンク全体が貼り付けられているか確認してください。";
      });
    });
  }


  document.addEventListener("click", function (ev) {
    var contactLink = ev.target.closest(".contact-link");
    if (contactLink) A.track("contact_form_click", { source: contactLink.dataset.requestSource || "settings" });
  });

  if (FRESH) {
    var freshBadge = document.createElement("div");
    freshBadge.className = "fresh-badge";
    freshBadge.textContent = "お試しモード（保存されません）";
    document.body.appendChild(freshBadge);
  }

  renderAll();
  // 引き継ぎ案内を最優先で判定する。Cookie共有でhasHistory()がtrueでも、
  // ホーム画面版の実データが空なら案内を出す（案内を閉じたら通常の初回設定へ）。
  if (shouldShowTransferGuide()) showTransferGuide();
  else if (isStandalone() && !hasRealData()) startOnboarding(); // 案内を閉じた後・途中離脱時も初回設定へ
  else if (hasHistory()) { if (!state.onboarded) markOnboarded(); }
  else startOnboarding();
})();
