// オトノート 音域結果のシェア画像（canvasで端末内生成。外部送信なし）
// 画像に入れるのは音域と曲名だけ。性別などの個人情報は入れない。
(function (global) {
  "use strict";

  var WIDTH = 1080, HEIGHT = 1350; // SNS投稿向きの縦長（4:5）
  var SOLFEGE = ["ド", "ド#", "レ", "レ#", "ミ", "ファ", "ファ#", "ソ", "ソ#", "ラ", "ラ#", "シ"];
  function solfegeName(midi) { return SOLFEGE[((midi % 12) + 12) % 12]; }

  function logic() {
    if (global.OtoLogic) return global.OtoLogic;
    if (typeof require !== "undefined") return require("./logic.js");
    return null;
  }
  // 例: 67 -> "mid2G（ソ）"
  function noteText(midi) {
    if (midi == null) return "—";
    var L = logic();
    return (L ? L.karaokeName(midi) : String(midi)) + "（" + solfegeName(midi) + "）";
  }

  // ①歌いやすい曲から3曲選ぶ。好きな歌手→DAMランキング曲を優先し、同じ歌手は1曲まで。
  // 音域の幅が狭い曲（CMジングル等）は後回しにする。
  // judged: [{ song, level, score, fav }]（levelは原曲キー判定）
  function pickEasySongs(judged, count) {
    count = count || 3;
    var easy = judged.filter(function (x) { return x.level === "easy"; }).slice();
    easy.sort(function (a, b) {
      var fa = a.fav ? 0 : 1, fb = b.fav ? 0 : 1;
      if (fa !== fb) return fa - fb;
      var wa = (a.song.chestHigh != null && a.song.chestLow != null && a.song.chestHigh - a.song.chestLow >= 12) ? 0 : 1;
      var wb = (b.song.chestHigh != null && b.song.chestLow != null && b.song.chestHigh - b.song.chestLow >= 12) ? 0 : 1;
      if (wa !== wb) return wa - wb;
      var ra = a.song.damRank ? 0 : 1, rb = b.song.damRank ? 0 : 1;
      if (ra !== rb) return ra - rb;
      if (a.song.damRank && b.song.damRank) return a.song.damRank - b.song.damRank;
      return (b.score || 0) - (a.score || 0);
    });
    var out = [], seenArtist = {};
    easy.forEach(function (x) {
      if (out.length >= count || seenArtist[x.song.artist]) return;
      seenArtist[x.song.artist] = true;
      out.push(x.song);
    });
    // 歌手の重複を避けると足りない場合は、重複を許して埋める
    if (out.length < count) {
      easy.forEach(function (x) {
        if (out.length >= count || out.indexOf(x.song) !== -1) return;
        out.push(x.song);
      });
    }
    return out;
  }

  // 幅に収まるよう末尾を…で切る（ctx.measureText前提）
  function fitText(ctx, text, maxWidth) {
    text = String(text == null ? "" : text);
    if (ctx.measureText(text).width <= maxWidth) return text;
    var t = text;
    while (t.length > 1 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
    return t + "…";
  }

  var FONT = '"Hiragino Kaku Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif';
  function font(weight, size) { return weight + " " + size + "px " + FONT; }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 音符マーク（icon.svgのオレンジ音符を簡略化）
  function drawNote(ctx, cx, cy, s) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.fillStyle = "#f06414";
    ctx.beginPath();
    ctx.moveTo(18, -70);
    ctx.lineTo(18, 30);
    ctx.bezierCurveTo(-2, 12, -22, 8, -40, 20);
    ctx.bezierCurveTo(-62, 34, -54, 66, -30, 68);
    ctx.bezierCurveTo(-4, 70, 18, 52, 18, 24);
    ctx.lineTo(18, -38);
    ctx.bezierCurveTo(52, -28, 62, -2, 66, 28);
    ctx.bezierCurveTo(56, 2, 40, -12, 18, -20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // profile: { chestLow, chestHigh, chestLimit, falsettoHigh }
  // songs: 歌いやすい曲（最大3曲、原曲キー前提）
  function draw(ctx, profile, songs) {
    var W = WIDTH, H = HEIGHT;
    // 背景: クリーム
    ctx.fillStyle = "#f7ecd2";
    ctx.fillRect(0, 0, W, H);
    // 白カード
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, 56, 56, W - 112, H - 112, 48);
    ctx.fill();
    ctx.strokeStyle = "#e6dfd2";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // ヘッダー: 音符＋アプリ名
    drawNote(ctx, 285, 142, 1.0);
    ctx.fillStyle = "#2b2620";
    ctx.font = font("800", 84);
    ctx.fillText("オトノート", 612, 142);
    ctx.fillStyle = "#7a7264";
    ctx.font = font("600", 36);
    ctx.fillText("自分の音域で歌える曲を見つける", W / 2, 216);

    // 見出し
    ctx.fillStyle = "#e2603f";
    ctx.font = font("800", 44);
    ctx.fillText("わたしの音域", W / 2, 296);

    // 地声範囲（大きく）
    ctx.fillStyle = "#2b2620";
    var rangeText = "地声 " + noteText(profile.chestLow) + " 〜 " + noteText(profile.chestHigh);
    var rangeSize = 70;
    ctx.font = font("800", rangeSize);
    while (rangeSize > 44 && ctx.measureText(rangeText).width > W - 220) {
      rangeSize -= 4;
      ctx.font = font("800", rangeSize);
    }
    ctx.fillText(rangeText, W / 2, 376);

    // 音域バー（緑=余裕の範囲、淡緑=限界まで、オレンジ=裏声）
    var barX = 150, barW = W - 300, barY = 436, barH = 38;
    var MIN = 40, MAX = 82;
    function pos(m) { return barX + Math.max(0, Math.min(1, (m - MIN) / (MAX - MIN))) * barW; }
    ctx.fillStyle = "#efe9dc";
    roundRect(ctx, barX, barY, barW, barH, 20); ctx.fill();
    if (profile.falsettoHigh != null && profile.falsettoHigh > profile.chestLimit) {
      ctx.fillStyle = "#f5b98a";
      roundRect(ctx, pos(profile.chestLimit), barY, Math.max(28, pos(profile.falsettoHigh) - pos(profile.chestLimit)), barH, 20); ctx.fill();
    }
    ctx.fillStyle = "#a9d8bc";
    roundRect(ctx, pos(profile.chestLow), barY, Math.max(28, pos(profile.chestLimit) - pos(profile.chestLow)), barH, 20); ctx.fill();
    ctx.fillStyle = "#2e9e6b";
    roundRect(ctx, pos(profile.chestLow), barY, Math.max(28, pos(profile.chestHigh) - pos(profile.chestLow)), barH, 20); ctx.fill();
    // バーの目盛りラベル
    ctx.fillStyle = "#7a7264";
    ctx.font = font("600", 28);
    [[48, "mid1C"], [60, "mid2C"], [72, "hiC"]].forEach(function (pair) {
      ctx.fillText(pair[1], pos(pair[0]), barY + barH + 34);
    });

    // 詳細行
    var rows = [
      ["地声・余裕上限", noteText(profile.chestHigh)],
      ["地声・限界（単発）", noteText(profile.chestLimit)],
      ["裏声・最高音", profile.falsettoHigh != null ? noteText(profile.falsettoHigh) + " まで" : "—"]
    ];
    var y = 566;
    rows.forEach(function (row) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#7a7264";
      ctx.font = font("700", 38);
      ctx.fillText(row[0], 150, y);
      ctx.textAlign = "right";
      ctx.fillStyle = "#2b2620";
      ctx.font = font("800", 42);
      ctx.fillText(row[1], W - 150, y);
      y += 62;
    });

    // 歌いやすい曲
    ctx.textAlign = "center";
    ctx.fillStyle = "#2e9e6b";
    ctx.font = font("800", 44);
    ctx.fillText("① 歌いやすい曲", W / 2, y + 30);
    y += 98;
    var list = (songs || []).slice(0, 3);
    if (!list.length) {
      ctx.fillStyle = "#7a7264";
      ctx.font = font("600", 36);
      ctx.fillText("音域を登録すると、合う曲が出てくるよ", W / 2, y + 30);
      y += 96;
    } else {
      list.forEach(function (song) {
        ctx.fillStyle = "#e5f5ec";
        roundRect(ctx, 130, y - 48, W - 260, 96, 24); ctx.fill();
        ctx.textAlign = "left";
        ctx.fillStyle = "#2b2620";
        ctx.font = font("800", 42);
        ctx.fillText(fitText(ctx, song.title, W - 344), 172, y - 22);
        ctx.fillStyle = "#7a7264";
        ctx.font = font("600", 32);
        ctx.fillText(fitText(ctx, song.artist, W - 560), 172, y + 26);
        ctx.textAlign = "right";
        ctx.fillStyle = "#e2603f";
        ctx.font = font("800", 32);
        ctx.fillText("原曲キー", W - 172, y + 26);
        ctx.textAlign = "center";
        y += 116;
      });
    }

    // フッター
    ctx.fillStyle = "#7a7264";
    ctx.font = font("600", 34);
    ctx.fillText("自分の音域、測ってみない？", W / 2, H - 164);
    ctx.fillStyle = "#e2603f";
    ctx.font = font("800", 46);
    ctx.fillText("otonote.vercel.app", W / 2, H - 102);
  }

  // canvas要素を作って描く（ブラウザ用）
  function renderCanvas(profile, songs, doc) {
    var d = doc || global.document;
    var canvas = d.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    draw(canvas.getContext("2d"), profile, songs);
    return canvas;
  }

  var api = {
    WIDTH: WIDTH, HEIGHT: HEIGHT,
    solfegeName: solfegeName, noteText: noteText,
    pickEasySongs: pickEasySongs, fitText: fitText,
    draw: draw, renderCanvas: renderCanvas
  };
  global.OtoShare = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
