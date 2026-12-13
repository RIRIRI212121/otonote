// オトノート アプリ本体
(function () {
  "use strict";
  var L = window.OtoLogic;

  // ---------- 状態（localStorageに保存） ----------
  var DEFAULT_PROFILE = { chestLow: 47, chestHigh: 67, chestLimit: 69, falsettoHigh: 72 };
  var state = loadState();

  function loadState() {
    try {
      var raw = localStorage.getItem("otonote-v1");
      if (raw) {
        var s = JSON.parse(raw);
        s.profile = Object.assign({}, DEFAULT_PROFILE, s.profile);
        s.saved = s.saved || {};
        s.calibration = s.calibration || {};
        s.manualSongs = s.manualSongs || [];
        return s;
      }
    } catch (e) { /* 破損時は初期化 */ }
    return { profile: Object.assign({}, DEFAULT_PROFILE), saved: {}, calibration: {}, manualSongs: [] };
  }
  function saveState() {
    try { localStorage.setItem("otonote-v1", JSON.stringify(state)); } catch (e) {}
  }

  function allSongs() {
    var seen = {};
    var list = [];
    (window.OTO_SONGS || []).concat(window.OTO_SONGS_RESEARCHED || []).concat(state.manualSongs)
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

  function rangeBarHtml(song) {
    if (song.chestLow == null || song.chestHigh == null) return "";
    var p = state.profile;
    var html = '<div class="range-bar">';
    html += '<div class="user-band" style="left:' + barPos(p.chestLow) + "%;width:" +
      (barPos(p.chestLimit) - barPos(p.chestLow)) + '%" title="自分の地声範囲"></div>';
    html += '<div class="song-band" style="left:' + barPos(song.chestLow) + "%;width:" +
      Math.max(1.5, barPos(song.chestHigh) - barPos(song.chestLow)) + '%"></div>';
    if (song.falsettoHigh != null && song.falsettoHigh > song.chestHigh) {
      html += '<div class="falsetto-band" style="left:' + barPos(song.chestHigh) + "%;width:" +
        Math.max(1.5, barPos(song.falsettoHigh) - barPos(song.chestHigh)) + '%"></div>';
    }
    html += "</div>";
    html += '<div class="range-scale"><span>lowE</span><span>mid1C</span><span>mid2C</span><span>hiC</span><span>hihiC</span></div>';
    return html;
  }

  function songCardHtml(song, opts) {
    opts = opts || {};
    var judged = L.judgeSong(state.profile, song);
    var level = judged.original.level;
    var isSaved = !!state.saved[song.id];
    var html = '<article class="song-card" data-song-id="' + esc(song.id) + '">';
    html += '<div class="song-head">';
    if (song.damRank) html += '<span class="rank-badge">DAM週間 ' + song.damRank + "位</span>";
    html += "<div><div class=\"song-title\">" + esc(song.title) + "</div>" +
      '<div class="song-artist">' + esc(song.artist) +
      (song.album ? ' <span class="song-album">/ 『' + esc(song.album) + "』</span>" : "") +
      "</div></div>";
    html += '<button class="register-btn' + (isSaved ? " registered" : "") + '" data-register="' + esc(song.id) + '">' +
      (isSaved ? "登録済み" : "登録") + "</button>";
    html += "</div>";

    html += '<div class="judge-row">';
    html += '<span class="judge-badge judge-' + level + '">' + LEVEL_LABEL[level] + "</span>";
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

    if (judged.original.reasons.length) {
      html += '<ul class="reasons">' + judged.original.reasons.map(function (r) {
        return "<li>" + esc(r) + "</li>";
      }).join("") + "</ul>";
    }

    html += rangeBarHtml(song);
    html += '<button class="detail-toggle" data-detail="' + esc(song.id) + '">詳細を見る</button>';
    html += '<div class="song-detail" hidden>' + detailHtml(song) + "</div>";

    if (opts.noteControls) html += noteControlsHtml(song);
    html += "</article>";
    return html;
  }

  function detailHtml(song) {
    var rows = [];
    if (song.chestLow != null) rows.push(["地声最低音", L.noteLabel(song.chestLow) + (song.lowPosition ? "（" + esc(song.lowPosition) + "）" : "")]);
    if (song.chestHigh != null) rows.push(["地声最高音", L.noteLabel(song.chestHigh) + (song.highPosition ? "（" + esc(song.highPosition) + "）" : "")]);
    if (song.falsettoHigh != null) rows.push(["裏声最高音", L.noteLabel(song.falsettoHigh)]);
    if (song.centerLow != null && song.centerHigh != null) {
      rows.push(["中心音域", L.karaokeName(song.centerLow) + "〜" + L.karaokeName(song.centerHigh)]);
    }
    if (song.highFreq) {
      rows.push(["高音の頻度", { rare: "単発", some: "そこそこ", frequent: "頻出" }[song.highFreq] || song.highFreq]);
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
      "</div>";
  }

  // ---------- おすすめ ----------
  var recommendFilter = "all";
  function renderRecommend() {
    var songs = allSongs().slice().sort(function (a, b) {
      return (a.damRank || 999) - (b.damRank || 999);
    });
    var counts = { easy: 0, challenge: 0, key: 0 };
    var judged = songs.map(function (s) {
      var j = L.judgeSong(state.profile, s);
      if (j.original.level === "easy") counts.easy++;
      if (j.original.level === "challenge") counts.challenge++;
      if (j.recommended) counts.key++;
      return { song: s, judged: j };
    });
    var filtered = judged.filter(function (x) {
      if (recommendFilter === "all") return true;
      if (recommendFilter === "key") return !!x.judged.recommended;
      return x.judged.original.level === recommendFilter;
    });
    document.getElementById("recommend-note").textContent =
      "DAM週間ランキング上位曲を中心に" + songs.length + "曲を判定中。" +
      "①歌いやすい " + counts.easy + "曲 / ②挑戦 " + counts.challenge + "曲 / キー変更で歌える " + counts.key + "曲";
    document.getElementById("recommend-list").innerHTML =
      filtered.length ? filtered.map(function (x) { return songCardHtml(x.song); }).join("")
        : '<p class="empty-box">この条件の曲はまだありません。音域設定を見直すか、曲検索から追加してみてください。</p>';
  }

  // ---------- 曲検索 ----------
  function renderSearch() {
    var q = document.getElementById("search-input").value.trim().toLowerCase();
    var results = q ? allSongs().filter(function (s) {
      return (s.title + " " + s.artist).toLowerCase().indexOf(q) !== -1;
    }) : [];
    document.getElementById("search-results").innerHTML =
      results.map(function (s) { return songCardHtml(s); }).join("");
    document.getElementById("search-empty").hidden = !(q && results.length === 0);
    if (q && results.length === 0) {
      var form = document.getElementById("manual-add-form");
      form.elements.title.value = document.getElementById("search-input").value.trim();
    }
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
      if (m >= state.profile.chestLow && m <= state.profile.chestLimit) cls += " in-range";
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
      if (b >= state.profile.chestLow && b <= state.profile.chestLimit) cls2 += " in-range";
      if (state.profile[selectedField] === b) cls2 += " selected-key";
      html += '<button class="' + cls2 + '" data-midi="' + b + '" aria-label="' + L.noteLabel(b) +
        '" style="left:calc(' + ((leftWhite + 1) * whiteW) + "% - " + (whiteW * 0.32) + "%);width:" +
        (whiteW * 0.64) + '%"></button>';
    }
    piano.innerHTML = html;
  }

  var audioCtx = null;
  function playTone(midi) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      osc.type = "sine";
      gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.2);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 1.2);
    } catch (e) { /* 音が出なくても設定は続行 */ }
  }

  // ---------- 曲から推定 ----------
  function renderCalibration() {
    var songs = allSongs().filter(function (s) { return s.chestLow != null; });
    document.getElementById("calibration-list").innerHTML = songs.map(function (s) {
      var rating = state.calibration[s.id] || "";
      function btn(v, label) {
        return '<button class="rating-btn' + (rating === v ? " active" : "") +
          '" data-cal-song="' + esc(s.id) + '" data-rating="' + v + '">' + label + "</button>";
      }
      return '<div class="calibration-item"><div><span class="cal-title">' + esc(s.title) + "</span> " +
        '<span class="cal-artist">' + esc(s.artist) + " / 地声 " + L.karaokeName(s.chestLow) + "〜" +
        L.karaokeName(s.chestHigh) + "</span></div>" +
        '<div class="rating-btns">' + btn("easy", "余裕") + btn("giri", "ギリギリ") + btn("muri", "無理") + "</div></div>";
    }).join("");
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
    box.hidden = false;
    box.innerHTML = "<b>推定結果を音域設定に反映しました</b><ul>" +
      result.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>" +
      '<p class="small">鍵盤で微調整もできます。おすすめタブで判定が更新されています。</p>';
    renderAll();
  }

  // ---------- マイノート ----------
  var noteFilter = "all";
  function renderMyNote() {
    var ids = Object.keys(state.saved);
    var songs = ids.map(songById).filter(Boolean).filter(function (s) {
      return noteFilter === "all" || (state.saved[s.id].status || "want") === noteFilter;
    });
    document.getElementById("mynote-list").innerHTML =
      songs.map(function (s) { return songCardHtml(s, { noteControls: true }); }).join("");
    document.getElementById("mynote-empty").style.display = songs.length ? "none" : "";
  }

  function renderAll() {
    renderProfileFields();
    renderPiano();
    renderRecommend();
    renderSearch();
    renderCalibration();
    renderMyNote();
  }

  // ---------- イベント ----------
  document.querySelectorAll(".tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".tab").forEach(function (t) { t.classList.remove("active"); });
      document.querySelectorAll(".tab-panel").forEach(function (p) { p.classList.remove("active"); });
      tab.classList.add("active");
      document.getElementById("tab-" + tab.dataset.tab).classList.add("active");
    });
  });

  document.querySelectorAll("[data-filter]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      document.querySelectorAll("[data-filter]").forEach(function (c) { c.classList.remove("active"); });
      chip.classList.add("active");
      recommendFilter = chip.dataset.filter;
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

  document.getElementById("search-input").addEventListener("input", renderSearch);

  var manualForm = document.getElementById("manual-add-form");
  fillNoteSelect(manualForm.elements.chestLow, false);
  fillNoteSelect(manualForm.elements.chestHigh, false);
  fillNoteSelect(manualForm.elements.falsettoHigh, true);
  manualForm.elements.chestLow.value = "48";
  manualForm.elements.chestHigh.value = "67";
  manualForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var f = manualForm.elements;
    var song = {
      id: "manual-" + Date.now(),
      title: f.title.value.trim(),
      artist: f.artist.value.trim(),
      album: null,
      chestLow: parseInt(f.chestLow.value, 10),
      chestHigh: parseInt(f.chestHigh.value, 10),
      falsettoHigh: f.falsettoHigh.value ? parseInt(f.falsettoHigh.value, 10) : null,
      highFreq: "some", centerLow: null, centerHigh: null,
      highPosition: null, lowPosition: null,
      confidence: "低", sourceUrl: null,
      note: "手動追加（自己申告）", damRank: null
    };
    if (!song.title || !song.artist) return;
    state.manualSongs.push(song);
    saveState();
    renderAll();
  });

  document.getElementById("estimate-btn").addEventListener("click", runEstimate);

  document.addEventListener("click", function (ev) {
    var reg = ev.target.closest("[data-register]");
    if (reg) {
      var id = reg.dataset.register;
      if (state.saved[id]) delete state.saved[id];
      else state.saved[id] = { status: "want", sungKey: "", memo: "", savedAt: new Date().toISOString() };
      saveState();
      renderRecommend(); renderSearch(); renderMyNote();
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
      state.profile[selectedField] = midi;
      // 整合性: 最低音 <= 余裕上限 <= 限界 を保つ
      var p = state.profile;
      if (p.chestHigh < p.chestLow) p.chestHigh = p.chestLow;
      if (p.chestLimit < p.chestHigh) p.chestLimit = p.chestHigh;
      saveState();
      playTone(midi);
      renderProfileFields(); renderPiano(); renderRecommend(); renderSearch(); renderMyNote();
      return;
    }
    var cal = ev.target.closest("[data-cal-song]");
    if (cal) {
      var cid = cal.dataset.calSong;
      if (state.calibration[cid] === cal.dataset.rating) delete state.calibration[cid];
      else state.calibration[cid] = cal.dataset.rating;
      saveState();
      renderCalibration();
      return;
    }
    var del = ev.target.closest("[data-note-delete]");
    if (del) {
      delete state.saved[del.dataset.noteDelete];
      saveState();
      renderRecommend(); renderSearch(); renderMyNote();
    }
  });

  document.addEventListener("change", function (ev) {
    var st = ev.target.closest("[data-note-status]");
    if (st && state.saved[st.dataset.noteStatus]) {
      state.saved[st.dataset.noteStatus].status = st.value;
      saveState(); renderMyNote();
    }
  });
  document.addEventListener("input", function (ev) {
    var k = ev.target.closest("[data-note-key]");
    if (k && state.saved[k.dataset.noteKey]) {
      state.saved[k.dataset.noteKey].sungKey = k.value;
      saveState();
    }
    var m = ev.target.closest("[data-note-memo]");
    if (m && state.saved[m.dataset.noteMemo]) {
      state.saved[m.dataset.noteMemo].memo = m.value;
      saveState();
    }
  });

  renderAll();
})();
