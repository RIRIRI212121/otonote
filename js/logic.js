// オトノート判定ロジック（ブラウザ / Node 両対応の純粋関数）
// 音はすべて MIDI ノート番号で扱う。例: mid1B=B2=47, mid2G=G4=67, hiA=A4=69, hiC=C5=72
(function (global) {
  "use strict";

  var NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

  // MIDI -> 科学的表記 (例: 69 -> "A4")
  function scientificName(midi) {
    if (midi == null) return "—";
    return NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
  }

  // MIDI -> カラオケ表記 (例: 47 -> "mid1B", 67 -> "mid2G", 69 -> "hiA", 44 -> "lowG#")
  function karaokeName(midi) {
    if (midi == null) return "—";
    var name = NOTE_NAMES[midi % 12];
    var octave = Math.floor(midi / 12) - 1; // C4=60 -> 4
    if (octave <= 1) return "low" + name; // 〜B1（実用上ほぼ出ない）
    if (octave === 2) {
      // low域: C2〜B2。ただし A2/B2 は mid1A/mid1B と書く流儀が多い
      if (name === "A" || name === "A#" || name === "B") return "mid1" + name;
      return "low" + name;
    }
    if (octave === 3) return "mid1" + name;
    if (octave === 4) {
      // C4〜G#4 は mid2、A4以上は hi
      if (midi >= 69) return "hi" + name;
      return "mid2" + name;
    }
    if (octave === 5) {
      if (midi >= 81) return "hihi" + name;
      return "hi" + name;
    }
    return "hihi" + name;
  }

  function noteLabel(midi) {
    if (midi == null) return "—";
    return karaokeName(midi) + "（" + scientificName(midi) + "）";
  }

  // 曲を shift 半音ずらしたときの判定。
  // profile: { chestLow, chestHigh(余裕), chestLimit(単発の限界), falsettoHigh }
  // song:    { chestLow, chestHigh, falsettoHigh, highFreq, centerLow, centerHigh }
  // 戻り値: { level: "easy"|"challenge"|"hard"|"unknown", reasons: [文字列] }
  function judgeAtShift(profile, song, shift) {
    if (song.chestLow == null || song.chestHigh == null) {
      return { level: "unknown", reasons: ["音域データ未登録"] };
    }
    var reasons = [];
    var level = "easy";
    function downgrade(to, reason) {
      var order = { easy: 0, challenge: 1, hard: 2 };
      if (order[to] > order[level]) level = to;
      if (reason) reasons.push(reason);
    }

    var low = song.chestLow + shift;
    var high = song.chestHigh + shift;
    var falsetto = song.falsettoHigh != null ? song.falsettoHigh + shift : null;
    var centerHigh = song.centerHigh != null ? song.centerHigh + shift : null;

    // 低音側
    if (low < profile.chestLow - 2) {
      downgrade("hard", "最低音 " + karaokeName(low) + " が低すぎる");
    } else if (low < profile.chestLow) {
      downgrade("challenge", "最低音 " + karaokeName(low) + " は少し低め（ごまかし可）");
    }

    // 地声高音側: 頻出する高音は「余裕の上限」、単発の高音は「限界」まで許容する
    var freq = song.highFreq || "some";
    if (freq === "frequent") {
      if (high > profile.chestHigh + 2) {
        downgrade("hard", "最高音 " + karaokeName(high) + " が頻出して高い");
      } else if (high > profile.chestHigh) {
        downgrade("challenge", "最高音 " + karaokeName(high) + " が頻出する");
      }
    } else if (freq === "rare") {
      if (high > profile.chestLimit + 2) {
        downgrade("hard", "最高音 " + karaokeName(high) + " が限界を超える");
      } else if (high > profile.chestLimit) {
        downgrade("challenge", "最高音 " + karaokeName(high) + " は限界の少し上（単発）");
      }
    } else {
      // some / 不明: 余裕と限界の中間を基準にする
      var mid = Math.round((profile.chestHigh + profile.chestLimit) / 2);
      if (high > profile.chestLimit + 2) {
        downgrade("hard", "最高音 " + karaokeName(high) + " が高い");
      } else if (high > mid) {
        downgrade("challenge", "最高音 " + karaokeName(high) + " はやや高め");
      }
    }

    // 中心音域が高すぎると、最高音が届いても疲れる
    if (centerHigh != null && centerHigh > profile.chestHigh + 1) {
      downgrade("challenge", "曲の中心音域が高めで疲れやすい");
    }

    // 裏声側
    if (falsetto != null && profile.falsettoHigh != null) {
      if (falsetto > profile.falsettoHigh + 2) {
        downgrade("hard", "裏声最高音 " + karaokeName(falsetto) + " が高い");
      } else if (falsetto > profile.falsettoHigh) {
        downgrade("challenge", "裏声最高音 " + karaokeName(falsetto) + " はやや高め");
      }
    }

    return { level: level, reasons: reasons };
  }

  // 原曲キー判定 + 推奨キー（①歌いやすいになる最小のキー変更。無ければ②になる最小）
  function judgeSong(profile, song) {
    var original = judgeAtShift(profile, song, 0);
    var order = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6];
    var bestEasy = null;
    var bestChallenge = null;
    for (var i = 0; i < order.length; i++) {
      var s = order[i];
      var r = judgeAtShift(profile, song, s);
      if (r.level === "easy" && bestEasy === null) bestEasy = s;
      if (r.level === "challenge" && bestChallenge === null) bestChallenge = s;
    }
    var recommended = null;
    if (original.level !== "easy") {
      if (bestEasy !== null) recommended = { shift: bestEasy, level: "easy" };
      else if (bestChallenge !== null && original.level === "hard") {
        recommended = { shift: bestChallenge, level: "challenge" };
      }
    }
    return {
      original: original,
      recommended: recommended,
      // 音域の幅自体が広く、どのキーでも収まらない曲
      noKeyFits: original.level === "hard" && recommended === null
    };
  }

  // 曲の評価（余裕/ギリギリ/無理）から音域プロフィールを推定する。
  // entries: [{ song, rating: "easy"|"giri"|"muri" }]
  function estimateProfile(entries) {
    var easy = entries.filter(function (e) { return e.rating === "easy"; });
    var giri = entries.filter(function (e) { return e.rating === "giri"; });
    var muri = entries.filter(function (e) { return e.rating === "muri"; });
    if (easy.length === 0 && giri.length === 0) return null;

    var notes = [];

    // 地声最低音: 余裕で歌える曲の最低音のうち最も低いもの
    var chestLow = null;
    easy.concat(giri).forEach(function (e) {
      if (e.song.chestLow != null) {
        chestLow = chestLow === null ? e.song.chestLow : Math.min(chestLow, e.song.chestLow);
      }
    });
    if (chestLow !== null) notes.push("地声最低音は " + noteLabel(chestLow) + " 付近（余裕で歌える曲の最低音から）");

    // 地声の余裕上限: 余裕な曲について、頻出する高音はそのまま、単発の高音は2半音引いて見積もる
    var chestHigh = null;
    easy.forEach(function (e) {
      if (e.song.chestHigh == null) return;
      var sustained = e.song.highFreq === "frequent" ? e.song.chestHigh : e.song.chestHigh - 2;
      chestHigh = chestHigh === null ? sustained : Math.max(chestHigh, sustained);
    });
    if (chestHigh === null && giri.length) {
      giri.forEach(function (e) {
        if (e.song.chestHigh != null) {
          chestHigh = chestHigh === null ? e.song.chestHigh - 2 : Math.max(chestHigh, e.song.chestHigh - 2);
        }
      });
    }
    if (chestHigh !== null) notes.push("地声の余裕上限は " + noteLabel(chestHigh) + " 付近（高音の頻出度を考慮）");

    // 地声の限界（単発）: 余裕/ギリギリな曲の最高音の最大
    var chestLimit = null;
    easy.concat(giri).forEach(function (e) {
      if (e.song.chestHigh != null) {
        chestLimit = chestLimit === null ? e.song.chestHigh : Math.max(chestLimit, e.song.chestHigh);
      }
    });
    if (chestLimit !== null && chestHigh !== null && chestLimit < chestHigh) chestLimit = chestHigh;
    if (chestLimit !== null) notes.push("地声の単発限界は " + noteLabel(chestLimit) + " 付近");

    // 裏声最高音: 余裕/ギリギリな曲の裏声最高音の最大
    var falsettoHigh = null;
    easy.concat(giri).forEach(function (e) {
      if (e.song.falsettoHigh != null) {
        falsettoHigh = falsettoHigh === null ? e.song.falsettoHigh : Math.max(falsettoHigh, e.song.falsettoHigh);
      }
    });
    if (falsettoHigh !== null) notes.push("裏声最高音は " + noteLabel(falsettoHigh) + " 付近");

    // 無理な曲との整合性チェック（説明用）
    muri.forEach(function (e) {
      if (e.song.chestLow != null && chestLow !== null && e.song.chestLow < chestLow - 1) {
        notes.push("「" + e.song.title + "」は最低音 " + karaokeName(e.song.chestLow) + " が低くて無理、という説明がつく");
      } else if (e.song.highFreq === "frequent" && chestHigh !== null && e.song.chestHigh >= chestHigh) {
        notes.push("「" + e.song.title + "」は最高音 " + karaokeName(e.song.chestHigh) + " が頻出するため無理、という説明がつく");
      } else if (e.song.chestHigh != null && chestLimit !== null && e.song.chestHigh > chestLimit) {
        notes.push("「" + e.song.title + "」は最高音 " + karaokeName(e.song.chestHigh) + " が限界を超える");
      }
    });

    return {
      profile: {
        chestLow: chestLow != null ? chestLow : 48,
        chestHigh: chestHigh != null ? chestHigh : 67,
        chestLimit: chestLimit != null ? chestLimit : 69,
        falsettoHigh: falsettoHigh
      },
      notes: notes
    };
  }

  // コーチマーク吹き出しの top 位置。対象の下に収まれば下、収まらなければ上、
  // どちらも収まらなければ広い方に寄せてビューポート内にクランプする。
  // rectTop/rectBottom が null の場合は画面中央。
  function coachCardTop(rectTop, rectBottom, cardHeight, viewportHeight) {
    var margin = 12, gap = 18;
    var maxTop = Math.max(margin, viewportHeight - margin - cardHeight);
    if (rectTop == null || rectBottom == null) {
      return Math.min(Math.max(margin, (viewportHeight - cardHeight) / 2), maxTop);
    }
    var below = rectBottom + gap;
    if (below <= maxTop) return below;
    var above = rectTop - gap - cardHeight;
    if (above >= margin) return above;
    var spaceBelow = viewportHeight - rectBottom;
    var spaceAbove = rectTop;
    var top = spaceBelow >= spaceAbove ? below : above;
    return Math.min(Math.max(margin, top), maxTop);
  }

  var api = {
    coachCardTop: coachCardTop,
    scientificName: scientificName,
    karaokeName: karaokeName,
    noteLabel: noteLabel,
    judgeAtShift: judgeAtShift,
    judgeSong: judgeSong,
    estimateProfile: estimateProfile
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.OtoLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
