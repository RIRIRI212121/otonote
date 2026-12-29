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

  var SOLFEGE = ["ド", "ド#", "レ", "レ#", "ミ", "ファ", "ファ#", "ソ", "ソ#", "ラ", "ラ#", "シ"];

  // MIDI -> 音階名 (例: 72 -> "ド", 69 -> "ラ")
  function solfegeName(midi) {
    if (midi == null) return "—";
    return SOLFEGE[((midi % 12) + 12) % 12];
  }

  // カラオケ表記＋科学的表記＋音階名 (例: 72 -> "hiC（C5・ド）")
  function fullNoteLabel(midi) {
    if (midi == null) return "—";
    return karaokeName(midi) + "（" + scientificName(midi) + "・" + solfegeName(midi) + "）";
  }

  // カラオケ表記＋音階名 (例: 72 -> "hiC（ド）", 46 -> "mid1A#（ラ#）")
  function shortNoteLabel(midi) {
    if (midi == null) return "—";
    return karaokeName(midi) + "（" + solfegeName(midi) + "）";
  }

  // 収録曲からアーティストの音域サマリーを集計する。
  // 地声最低音の最小・地声最高音の最大・裏声最高音の最大（それぞれ曲名付き）。
  // 音域データが無い曲・項目は除外する。これは収録曲の中での最高/最低であり、
  // アーティストの実際の音域そのものではない。
  // 戻り値: { artist, totalSongs, rangedSongs, falsettoSongs,
  //           chestLow: {midi,title,titles}|null, chestHigh: 同, falsettoHigh: 同 }
  function artistRangeSummary(songs, artist) {
    var mine = (songs || []).filter(function (s) { return s && s.artist === artist; });
    function extreme(field, isMax) {
      var best = null;
      mine.forEach(function (s) {
        var v = s[field];
        if (v == null) return;
        if (best === null || (isMax ? v > best.midi : v < best.midi)) {
          best = { midi: v, title: s.title, titles: [s.title] };
        } else if (v === best.midi && best.titles.indexOf(s.title) === -1) {
          best.titles.push(s.title);
        }
      });
      return best;
    }
    return {
      artist: artist,
      totalSongs: mine.length,
      rangedSongs: mine.filter(function (s) {
        return s.chestLow != null || s.chestHigh != null || s.falsettoHigh != null;
      }).length,
      falsettoSongs: mine.filter(function (s) { return s.falsettoHigh != null; }).length,
      chestLow: extreme("chestLow", false),
      chestHigh: extreme("chestHigh", true),
      falsettoHigh: extreme("falsettoHigh", true)
    };
  }

  // 曲を shift 半音ずらしたときの最高音・最低音・裏声最高音。
  // データが無い項目は null のまま。shift=0 なら原曲キーの値。
  function shiftedRange(song, shift) {
    function add(v) { return v == null ? null : v + shift; }
    return {
      chestLow: add(song.chestLow),
      chestHigh: add(song.chestHigh),
      falsettoHigh: add(song.falsettoHigh)
    };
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

  // 「この曲はキー○でちょうどいい」から音域を推定する（2026-12-29、フォーム要望）。
  // song: 音域データのある曲、shift: キー変更（半音、-6〜+6）、
  // comfort: "easy"（余裕）| "just"（ちょうど）| "giri"（ギリギリ）
  // 考え方: キー変更後の最高音が、その感覚で出せた音。
  //   余裕     -> まだ上が出るはずなので余裕上限は少し上、限界はさらに上
  //   ちょうど -> 最高音の頻出度で余裕上限を割り引く（単発の高音なら余裕上限は下）
  //   ギリギリ -> その音が限界、余裕上限は少し下
  // 最低音も同じ考え方で目安を出すが、キー選択は高音側で決まることが多いため
  // あくまで目安（登録前に調整可能にする前提）。裏声は触らない。
  // 戻り値: { profile: {chestLow, chestHigh, chestLimit}, shifted: {chestLow, chestHigh}, notes: [] } | null
  function estimateFromKey(song, shift, comfort) {
    if (!song || song.chestLow == null || song.chestHigh == null) return null;
    if (["easy", "just", "giri"].indexOf(comfort) === -1) comfort = "just";
    shift = Math.max(-6, Math.min(6, Math.round(shift || 0)));
    var shiftedHigh = song.chestHigh + shift;
    var shiftedLow = song.chestLow + shift;
    // 最高音の頻出度による割り引き（estimateProfile と同じ考え方）
    var freqAdj = song.highFreq === "frequent" ? 0 : song.highFreq === "rare" ? -2 : -1;
    var chestHigh, chestLimit, chestLow;
    if (comfort === "easy") {
      chestHigh = shiftedHigh + freqAdj + 2;
      chestLimit = shiftedHigh + 3;
      chestLow = shiftedLow - 2;
    } else if (comfort === "giri") {
      chestHigh = shiftedHigh + freqAdj - 1;
      chestLimit = shiftedHigh;
      chestLow = shiftedLow;
    } else { // just
      chestHigh = shiftedHigh + freqAdj;
      chestLimit = shiftedHigh + 1;
      chestLow = shiftedLow - 1;
    }
    function clamp(v) { return Math.max(36, Math.min(84, v)); }
    chestLow = clamp(chestLow);
    chestHigh = clamp(chestHigh);
    chestLimit = clamp(chestLimit);
    if (chestHigh < chestLow) chestHigh = chestLow;
    if (chestLimit < chestHigh) chestLimit = chestHigh;

    var shiftLabel = shift === 0 ? "原曲キー" : "キー" + (shift > 0 ? "+" + shift : shift);
    var comfortLabel = { easy: "余裕", just: "ちょうどいい", giri: "ギリギリ" }[comfort];
    var notes = [
      "「" + song.title + "」の最高音は " + karaokeName(song.chestHigh) + "。" +
        shiftLabel + "では " + karaokeName(shiftedHigh) + " で、それが" + comfortLabel +
        "なら、あなたの地声最高音（余裕）は " + karaokeName(chestHigh) + " 前後、" +
        "単発の限界は " + karaokeName(chestLimit) + " 前後という目安になるよ",
      "最低音は " + shiftLabel + "で " + karaokeName(shiftedLow) + " になる曲やから、" +
        "あなたの地声最低音は " + karaokeName(chestLow) + " 前後と見積もったよ。" +
        "キーは高音側で決めることが多いから、最低音は特に目安として見てね"
    ];
    if (song.highFreq === "rare") {
      notes.push("この曲の最高音は単発（頻出しない）やから、余裕上限は少し低めに見積もってるよ");
    } else if (song.highFreq === "frequent") {
      notes.push("この曲は最高音付近が頻出するから、余裕上限の見積もりは比較的当てになるよ");
    }
    return {
      profile: { chestLow: chestLow, chestHigh: chestHigh, chestLimit: chestLimit },
      shifted: { chestLow: shiftedLow, chestHigh: shiftedHigh },
      notes: notes
    };
  }

  // 実際に歌った感想（余裕/ギリギリ/無理）と判定の食い違いから、
  // 音域プロフィールの微調整を1件だけ提案する。判定ロジック自体は変えない。
  // 誤提案を避けるため、食い違いが3曲以上・強い食い違い（無理/余裕）が2曲以上・
  // 逆向きの証拠より2点以上多い場合だけ提案する。調整幅は最大2半音。
  // entries: [{ song, rating: "easy"|"giri"|"muri" }]
  // 戻り値: { field, direction: "up"|"down", from, to, delta, count, reason } | null
  function suggestProfileTune(profile, entries) {
    if (!profile || !entries || !entries.length) return null;
    var candidates = {};
    var counters = {};
    function cand(field, direction) {
      var key = field + ":" + direction;
      if (!candidates[key]) {
        candidates[key] = { field: field, direction: direction, signals: [] };
      }
      return candidates[key];
    }
    function addSignal(field, direction, weight, value) {
      cand(field, direction).signals.push({ weight: weight, value: value });
    }
    function addCounter(field, direction, weight) {
      var key = field + ":" + direction;
      counters[key] = (counters[key] || 0) + weight;
    }

    entries.forEach(function (e) {
      var song = e.song, rating = e.rating;
      if (!song || song.chestLow == null || song.chestHigh == null) return;
      var level = judgeAtShift(profile, song, 0).level;
      if (level === "unknown") return;
      // 判定よりきつかった（強い/弱い）と、判定より余裕だった（強い/弱い）
      var harder = rating === "muri" && (level === "easy" || level === "challenge") ? 1
        : rating === "giri" && level === "easy" ? 0.5 : 0;
      var easier = rating === "easy" && (level === "challenge" || level === "hard") ? 1
        : rating === "giri" && level === "hard" ? 0.5 : 0;

      var freq = song.highFreq || "some";
      var highField = freq === "rare" ? "chestLimit" : "chestHigh";
      var threshold = freq === "frequent" ? profile.chestHigh
        : freq === "rare" ? profile.chestLimit
        : Math.round((profile.chestHigh + profile.chestLimit) / 2);
      // 他の側が原因かもしれない曲は、その側の証拠にしない
      var lowOk = song.chestLow >= profile.chestLow;
      var highOk = song.chestHigh <= threshold;
      var falOk = song.falsettoHigh == null || profile.falsettoHigh == null ||
        song.falsettoHigh <= profile.falsettoHigh;
      var centerOk = song.centerHigh == null || song.centerHigh <= profile.chestHigh + 1;

      // 高音側（余裕上限 / 単発限界）
      if (lowOk && falOk && centerOk) {
        if (harder && song.chestHigh >= threshold - 2 && song.chestHigh <= threshold + 2) {
          addSignal(highField, "down", harder, song.chestHigh);
        }
        if (easier && song.chestHigh > threshold && song.chestHigh <= threshold + 4) {
          addSignal(highField, "up", easier, song.chestHigh);
        }
        if (rating === "easy" && song.chestHigh >= threshold) addCounter(highField, "down", 1);
        if (rating === "muri" && song.chestHigh <= threshold + 1) addCounter(highField, "up", 1);
      }
      // 低音側（最低音を上げる=狭める / 下げる=広げる）
      if (highOk && falOk && centerOk) {
        if (harder && song.chestLow >= profile.chestLow && song.chestLow <= profile.chestLow + 2) {
          addSignal("chestLow", "up", harder, song.chestLow);
        }
        if (easier && song.chestLow < profile.chestLow && song.chestLow >= profile.chestLow - 4) {
          addSignal("chestLow", "down", easier, song.chestLow);
        }
        if (rating === "easy" && song.chestLow <= profile.chestLow) addCounter("chestLow", "up", 1);
        if (rating === "muri" && song.chestLow >= profile.chestLow - 1) addCounter("chestLow", "down", 1);
      }
      // 裏声側
      if (profile.falsettoHigh != null && song.falsettoHigh != null && lowOk && highOk && centerOk) {
        if (harder && song.falsettoHigh >= profile.falsettoHigh - 2 &&
            song.falsettoHigh <= profile.falsettoHigh + 2) {
          addSignal("falsettoHigh", "down", harder, song.falsettoHigh);
        }
        if (easier && song.falsettoHigh > profile.falsettoHigh &&
            song.falsettoHigh <= profile.falsettoHigh + 4) {
          addSignal("falsettoHigh", "up", easier, song.falsettoHigh);
        }
        if (rating === "easy" && song.falsettoHigh >= profile.falsettoHigh) {
          addCounter("falsettoHigh", "down", 1);
        }
        if (rating === "muri" && song.falsettoHigh <= profile.falsettoHigh + 1) {
          addCounter("falsettoHigh", "up", 1);
        }
      }
    });

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function median(values) {
      var s = values.slice().sort(function (a, b) { return a - b; });
      return s[Math.floor(s.length / 2)];
    }

    var results = [];
    Object.keys(candidates).forEach(function (key) {
      var c = candidates[key];
      var score = 0, strong = 0;
      var values = c.signals.map(function (s) {
        score += s.weight;
        if (s.weight >= 1) strong++;
        return s.value;
      });
      if (c.signals.length < 3 || score < 3 || strong < 2) return;
      if (score < (counters[key] || 0) + 2) return; // 逆向きの証拠が多い・拮抗する場合は出さない

      var from = profile[c.field];
      if (from == null) return;
      var minV = Math.min.apply(null, values);
      var maxV = Math.max.apply(null, values);
      var to;
      if (c.direction === "down") {
        // 低音側を広げる場合は実際に歌えた最低音寄り、それ以外は証拠の中央値の1つ下
        to = c.field === "chestLow" ? clamp(median(values), from - 2, from - 1)
          : clamp(median(values) - 1, from - 2, from - 1);
      } else {
        // 最低音を狭める場合は証拠の中央値の1つ上、それ以外は一番低い証拠まで
        to = c.field === "chestLow" ? clamp(median(values) + 1, from + 1, from + 2)
          : clamp(minV, from + 1, from + 2);
      }
      // プロフィールの整合性（最低音 <= 余裕上限 <= 限界）を壊す提案はしない
      if (c.field === "chestHigh" && c.direction === "up") to = Math.min(to, profile.chestLimit);
      if (c.field === "chestHigh" && c.direction === "down") to = Math.max(to, profile.chestLow);
      if (c.field === "chestLimit" && c.direction === "down") to = Math.max(to, profile.chestHigh);
      if (c.field === "chestLow" && c.direction === "up") to = Math.min(to, profile.chestHigh);
      if (c.field === "falsettoHigh" && c.direction === "down") to = Math.max(to, profile.chestHigh);
      if (to === from) return;

      var count = c.signals.length;
      var reason;
      if (c.field === "chestLow") {
        reason = c.direction === "up"
          ? "判定よりきつかった曲が" + count + "曲あって、最低音が今の設定（" +
            karaokeName(from) + "）付近に集まってるよ"
          : "判定より余裕だった曲が" + count + "曲あって、最低音が今の設定（" +
            karaokeName(from) + "）より低くても歌えてるよ";
      } else if (c.field === "falsettoHigh") {
        reason = c.direction === "down"
          ? "判定よりきつかった曲が" + count + "曲あって、裏声の最高音が今の設定（" +
            karaokeName(from) + "）付近に集まってるよ"
          : "判定より余裕だった曲が" + count + "曲あって、裏声の最高音が今の設定（" +
            karaokeName(from) + "）より上でも歌えてるよ";
      } else {
        var label = c.field === "chestLimit" ? "単発の限界" : "余裕上限";
        reason = c.direction === "down"
          ? "判定よりきつかった曲が" + count + "曲あって、最高音が" + label + "（" +
            karaokeName(from) + "）付近に集まってるよ"
          : "判定より余裕だった曲が" + count + "曲あって、最高音が" + label + "（" +
            karaokeName(from) + "）より上でも歌えてるよ";
      }
      results.push({
        field: c.field, direction: c.direction, from: from, to: to,
        delta: to - from, count: count, score: score, reason: reason
      });
    });

    results.sort(function (a, b) {
      return b.score - a.score || b.count - a.count;
    });
    return results[0] || null;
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
    solfegeName: solfegeName,
    fullNoteLabel: fullNoteLabel,
    shortNoteLabel: shortNoteLabel,
    artistRangeSummary: artistRangeSummary,
    shiftedRange: shiftedRange,
    judgeAtShift: judgeAtShift,
    judgeSong: judgeSong,
    estimateProfile: estimateProfile,
    estimateFromKey: estimateFromKey,
    suggestProfileTune: suggestProfileTune
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.OtoLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
