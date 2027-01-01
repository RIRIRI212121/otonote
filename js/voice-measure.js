// オトノート 歌声測定（ガイド音に合わせて歌い、音域を測る）
// デモ（demo-voice.html）で確定した方式を本体用に移植したもの:
// - 性別で開始音を変える（男性mid1G=55 / 女性mid2C=60 / 答えないmid1A=57）
// - 出す音は自然音（ド・レ・ミ・ファ・ソ・ラ・シ、白鍵）だけ。
//   自然音を1つずつ進み、出せなかったら直前に出せた自然音が限界
//   （シャープの音は馴染みがなく出しにくいため、半音確認はしない）
// - ガイド音はWAV blob方式（iPhoneの消音スイッチでも鳴る）
// - 判定は±50セント以内を0.5秒安定。録音は端末内だけで処理し、どこにも送らない
(function (global) {
  "use strict";

  var NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  var SOLFEGE = ["ド", "ド#", "レ", "レ#", "ミ", "ファ", "ファ#", "ソ", "ソ#", "ラ", "ラ#", "シ"];
  function solfegeName(midi) { return SOLFEGE[((midi % 12) + 12) % 12]; }
  function midiToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  function freqToMidiFloat(freq) { return 69 + 12 * Math.log2(freq / 440); }

  // 自己相関によるピッチ検出。戻り値: 周波数(Hz) or -1（無音/不明）
  function detectPitch(buf, sampleRate) {
    var SIZE = buf.length;
    var rms = 0;
    for (var i = 0; i < SIZE; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / SIZE);
    if (rms < 0.01) return -1;

    var r1 = 0, r2 = SIZE - 1, thres = 0.2;
    for (var a = 0; a < SIZE / 2; a++) if (Math.abs(buf[a]) < thres) { r1 = a; break; }
    for (var b = 1; b < SIZE / 2; b++) if (Math.abs(buf[SIZE - b]) < thres) { r2 = SIZE - b; break; }
    var seg = buf.slice(r1, r2);
    var N = seg.length;
    if (N < 512) return -1;

    var corr = new Float32Array(N);
    for (var lag = 0; lag < N; lag++) {
      var sum = 0;
      for (var j = 0; j < N - lag; j++) sum += seg[j] * seg[j + lag];
      corr[lag] = sum;
    }
    var d = 0;
    while (d < N - 1 && corr[d] > corr[d + 1]) d++;
    var maxVal = -1, maxPos = -1;
    for (var k = d; k < N; k++) {
      if (corr[k] > maxVal) { maxVal = corr[k]; maxPos = k; }
    }
    if (maxPos <= 0) return -1;
    if (corr[0] <= 0 || maxVal / corr[0] < 0.35) return -1;

    // オクターブ誤検出対策: 半分のラグにも十分強いピークがあればそちらを採る
    var half = Math.round(maxPos / 2);
    if (half > d) {
      var halfBest = -1, halfPos = -1;
      for (var m = Math.max(d, half - 2); m <= Math.min(N - 1, half + 2); m++) {
        if (corr[m] > halfBest) { halfBest = corr[m]; halfPos = m; }
      }
      if (halfBest > maxVal * 0.92) maxPos = halfPos;
    }

    var x1 = corr[maxPos - 1] || 0, x2 = corr[maxPos], x3 = corr[maxPos + 1] || 0;
    var aa = (x1 + x3 - 2 * x2) / 2, bb = (x3 - x1) / 2;
    var shift = aa ? -bb / (2 * aa) : 0;
    if (Math.abs(shift) > 1) shift = 0;
    return sampleRate / (maxPos + shift);
  }

  var START_NOTES = { male: 55, female: 60, other: 57 };
  var GENDER_LABELS = { male: "男性", female: "女性", other: "答えない" };

  // 自然音（白鍵）かどうか。測定で出す音は自然音だけにする
  var NATURAL_PCS = { 0: 1, 2: 1, 4: 1, 5: 1, 7: 1, 9: 1, 11: 1 };
  function isNatural(midi) { return !!NATURAL_PCS[((midi % 12) + 12) % 12]; }
  // dir方向の次の自然音（midi自身が自然音でも、必ず1つ進んだ音を返す）
  function nextNatural(midi, dir) {
    var m = midi + (dir > 0 ? 1 : -1);
    while (!isNatural(m)) m += (dir > 0 ? 1 : -1);
    return m;
  }
  // その音以下で一番近い自然音（余裕の目安を自然音に寄せる用）
  function floorNatural(midi) { return isNatural(midi) ? midi : nextNatural(midi, -1); }

  // 最初に聞くプレビュー: 開始音から自然音を1つずつ5音
  function previewNotes(gender) {
    var notes = [START_NOTES[gender] || START_NOTES.other];
    while (notes.length < 5) notes.push(nextNatural(notes[notes.length - 1], 1));
    return notes;
  }

  // 測定結果 -> 登録用プロフィール。測れなかった項目は今の設定を引き継ぐ
  function resultToProfile(results, current) {
    var limit = results.chestHigh != null ? results.chestHigh : current.chestLimit;
    // 余裕の目安は限界の2半音下を基準に、自然音へ寄せて表示する
    var comfort = results.chestHigh != null ? floorNatural(limit - 2) : current.chestHigh;
    var low = results.chestLow != null ? results.chestLow : current.chestLow;
    if (comfort < low) comfort = low;
    if (limit < comfort) limit = comfort;
    return {
      chestLow: low,
      chestHigh: comfort,
      chestLimit: limit,
      falsettoHigh: results.falsetto != null ? results.falsetto : current.falsettoHigh
    };
  }

  function createController(opts) {
    var L = global.OtoLogic;
    var doc = global.document;
    function $(id) { return doc.getElementById(id); }
    function noteText(midi) {
      return L.karaokeName(midi) + "（" + L.scientificName(midi) + "・" + solfegeName(midi) + "）";
    }

    var gender = "other";
    var phases = [];
    var st = {
      stream: null, audioCtx: null, analyser: null, raf: null,
      phaseIdx: 0, current: 57, lastPassed: null,
      results: {}, passedList: [], draft: null, registered: false,
      listening: false, matchSince: null, busy: false,
      listenSince: null, lastVoiceAt: null, previewing: false
    };

    // ---------- ガイド音（WAV blob方式） ----------
    var toneCache = {};
    function toneUrl(midi, seconds) {
      var key = midi + "_" + seconds;
      if (toneCache[key]) return toneCache[key];
      var freq = midiToFreq(midi);
      var rate = 22050, n = Math.floor(rate * seconds);
      var buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
      function wstr(off, str) { for (var i = 0; i < str.length; i++) v.setUint8(off + i, str.charCodeAt(i)); }
      wstr(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); wstr(8, "WAVEfmt ");
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
      v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      wstr(36, "data"); v.setUint32(40, n * 2, true);
      var samples = new Float32Array(n), peak = 0;
      for (var i = 0; i < n; i++) {
        var t = i / rate;
        var attack = Math.min(1, t / 0.01);
        var env = attack * (0.55 + 0.45 * Math.exp(-1.2 * t));
        samples[i] = (Math.sin(2 * Math.PI * freq * t) * 0.62 +
                      Math.sin(4 * Math.PI * freq * t) * 0.24 +
                      Math.sin(6 * Math.PI * freq * t) * 0.09 +
                      Math.sin(8 * Math.PI * freq * t) * 0.05) * env;
        if (Math.abs(samples[i]) > peak) peak = Math.abs(samples[i]);
      }
      var gain = peak > 0 ? 0.95 / peak : 1; // クリッピングしない範囲で最大音量
      for (var j = 0; j < n; j++) {
        v.setInt16(44 + j * 2, Math.max(-1, Math.min(1, samples[j] * gain)) * 32767, true);
      }
      var url = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
      toneCache[key] = url;
      return url;
    }
    function volume() {
      var el = $("vm-vol");
      return Math.max(0.1, Math.min(1, ((el && el.value) || 100) / 100));
    }
    // iPhone Safariは、ユーザー操作の流れで一度再生できたaudio要素なら
    // その後の自動再生（音が進んだ時のガイド音）も許可する。逆に毎回
    // new Audio()すると操作起点でない再生として弾かれることがある。
    // そのため要素は1つだけ作って使い回し、操作のタイミングで解錠する。
    var sharedAudio = null;
    var playSeq = 0;
    function getAudio() {
      if (!sharedAudio) {
        sharedAudio = new Audio();
        sharedAudio.preload = "auto";
      }
      return sharedAudio;
    }
    // ボタン操作（測定開始・プレビュー・もう一度聞く）の最中に呼ぶ。
    // 無音を一瞬鳴らして要素を解錠し、以降の自動再生を通す。
    function unlockAudio() {
      try {
        var audio = getAudio();
        if (audio.dataset.unlocked) return;
        audio.src = toneUrl(69, 0.05);
        audio.volume = 0;
        var p = audio.play();
        function mark() {
          audio.dataset.unlocked = "1";
          try { audio.pause(); } catch (e) {}
        }
        if (p && p.then) p.then(mark).catch(function () {});
        else mark();
      } catch (e) {}
    }
    function playTone(midi, seconds, onDone, onFail) {
      var seq = ++playSeq;
      try {
        var audio = getAudio();
        try { audio.pause(); } catch (e) {}
        audio.src = toneUrl(midi, seconds);
        audio.volume = volume();
        var fired = false;
        function done() {
          if (!fired && seq === playSeq) { fired = true; if (onDone) onDone(); }
        }
        audio.onended = done;
        var p = audio.play();
        if (p && p.then) {
          p.then(function () { audio.dataset.unlocked = "1"; })
           .catch(function () { if (onFail) onFail(); done(); });
        } else if (p && p.catch) {
          p.catch(function () { if (onFail) onFail(); done(); });
        }
        setTimeout(done, seconds * 1000 + 1100); // 保険
      } catch (e) {
        if (onFail) onFail();
        if (onDone) onDone();
      }
    }

    // ---------- 画面 ----------
    function show(screen) {
      ["vm-screen-start", "vm-screen-measure", "vm-screen-result"].forEach(function (id) {
        $(id).hidden = id !== screen;
      });
    }
    function setStatus(text, ok) {
      var el = $("vm-status");
      el.textContent = text;
      el.className = "vm-status" + (ok ? " ok" : "");
    }
    function renderGender() {
      doc.querySelectorAll("[data-voice-gender]").forEach(function (b) {
        b.classList.toggle("selected", b.dataset.voiceGender === gender);
      });
      var start = START_NOTES[gender];
      $("vm-start-note").textContent = GENDER_LABELS[gender] + "は" + noteText(start) + "から始めます。";
      $("vm-preview-notes").innerHTML = previewNotes(gender).map(function (m) {
        return '<span class="vm-preview-chip" data-vm-preview="' + m + '">' +
          L.karaokeName(m) + "・" + solfegeName(m) + "</span>";
      }).join("");
    }
    function refreshGender() {
      var g = opts.getGender && opts.getGender();
      gender = (g === "male" || g === "female") ? g : "other";
      renderGender();
    }

    // 最初に1音ずつ音を出すプレビュー
    function playPreview() {
      unlockAudio();
      if (st.previewing) return;
      st.previewing = true;
      var notes = previewNotes(gender);
      var btn = $("vm-preview-btn");
      btn.disabled = true;
      btn.textContent = "🔊 鳴らしてるよ…";
      var i = 0;
      function next() {
        doc.querySelectorAll("[data-vm-preview]").forEach(function (c) {
          c.classList.toggle("playing", Number(c.dataset.vmPreview) === notes[i]);
        });
        if (i >= notes.length) {
          st.previewing = false;
          btn.disabled = false;
          btn.textContent = "🔊 最初に1音ずつ聞く";
          return;
        }
        playTone(notes[i], 0.85, function () { i++; setTimeout(next, 120); });
      }
      next();
    }

    // ---------- 測定フロー ----------
    function buildPhases() {
      var start = START_NOTES[gender];
      phases = [
        { key: "chestHigh", label: "① 地声・高い方", hint: "地声で", start: start, dir: 1, limit: 84 },
        { key: "chestLow", label: "② 地声・低い方", hint: "地声で", start: nextNatural(start, -1), dir: -1, limit: 36 },
        { key: "falsetto", label: "③ 裏声・高い方", hint: "裏声で", start: null, dir: 1, limit: 88 }
      ];
    }
    function startPhase(idx) {
      st.phaseIdx = idx;
      var ph = phases[idx];
      // フェーズ到達のステップ計測（オンボーディング外では呼び出し側で捨てる）
      if (opts.track) opts.track("onboarding_step", {
        field: ph.key === "chestHigh" ? "voice_phase_chest_high"
          : ph.key === "chestLow" ? "voice_phase_chest_low" : "voice_phase_falsetto"
      });
      if (ph.key === "falsetto") {
        // 地声限界の次の自然音から（測れなかったらファ=65から）
        ph.start = st.results.chestHigh != null ? nextNatural(st.results.chestHigh, 1) : 65;
      }
      st.current = ph.start;
      st.lastPassed = null;
      st.passedList = [];
      $("vm-phase-label").textContent = ph.label + "（" + ph.hint + "歌ってね）";
      renderPassed();
      presentNote();
    }
    function presentNote() {
      var midi = st.current;
      $("vm-stage-label").textContent = "ド・レ・ミの音だけ、1つずつ進んでるよ";
      $("vm-guide-name").textContent = L.karaokeName(midi);
      $("vm-guide-sci").textContent = L.scientificName(midi) + "・" + solfegeName(midi);
      $("vm-match-meter").style.width = "0%";
      $("vm-detected").innerHTML = "あなたの声：—";
      $("vm-detected").className = "vm-detected";
      $("vm-pass-pop").textContent = "";
      $("vm-voice-hint").textContent = "";
      st.matchSince = null;
      st.listening = false;
      setStatus("ガイド音を聞いてね…");
      playGuide(midi);
    }
    function playGuide(midi) {
      st.listening = false;
      st.matchSince = null;
      playTone(midi, 1.5, function () {
        // スピーカーの残響を拾わないよう少し待ってから判定開始
        setTimeout(function () {
          if (st.current === midi && st.stream && !$("vm-screen-measure").hidden) {
            st.listening = true;
            st.listenSince = performance.now();
            st.lastVoiceAt = null;
            setStatus("同じ高さで歌ってみて 🎤");
          }
        }, 350);
      }, function () {
        // 自動再生が弾かれたら手動導線を案内（判定自体はそのまま始まる）
        setStatus("ガイド音を自動で鳴らせへんかった。「🔊 もう一度聞く」を押してみて");
      });
    }
    function renderPassed() {
      $("vm-passed").innerHTML = st.passedList.length ?
        "出せた音：<b>" + st.passedList.map(function (m) { return L.karaokeName(m); }).join(" → ") + "</b>" : "";
    }
    function onPass() {
      if (st.busy) return;
      st.busy = true;
      st.listening = false;
      st.lastPassed = st.current;
      st.passedList.push(st.current);
      renderPassed();
      setStatus("出せた！ " + L.karaokeName(st.current) + " ✓", true);
      $("vm-pass-pop").textContent = "🎉 出せた！";
      $("vm-voice-hint").textContent = "";
      $("vm-match-meter").style.width = "100%";
      var ph = phases[st.phaseIdx];
      var next = nextNatural(st.current, ph.dir); // 自然音を1つずつ進む
      setTimeout(function () {
        st.busy = false;
        if (!st.stream) return;
        if ((ph.dir > 0 && next > ph.limit) || (ph.dir < 0 && next < ph.limit)) {
          endPhase();
        } else {
          st.current = next;
          presentNote();
        }
      }, 900);
    }
    function onMiss(reason) {
      if (st.busy) return;
      st.listening = false;
      st.matchSince = null;
      $("vm-match-meter").style.width = "0%";
      st.busy = true;
      // 半音確認はしない（シャープが出るため）。直前に出せた自然音が限界
      setStatus(reason + " 限界は" +
        (st.lastPassed != null ? L.karaokeName(st.lastPassed) + "（" + solfegeName(st.lastPassed) + "）" : "測れへんかった") +
        "みたい。次へ進むね。");
      setTimeout(function () { st.busy = false; if (st.stream) endPhase(); }, 1200);
    }
    function endPhase() {
      var ph = phases[st.phaseIdx];
      st.results[ph.key] = st.lastPassed;
      if (st.phaseIdx + 1 < phases.length) startPhase(st.phaseIdx + 1);
      else showResult();
    }

    // ---------- 結果・登録 ----------
    var RESULT_FIELDS = [
      { key: "chestLow", label: "地声・最低音" },
      { key: "chestHigh", label: "地声・余裕の目安（限界より少し下）" },
      { key: "chestLimit", label: "地声・最高音（限界）" },
      { key: "falsettoHigh", label: "裏声・最高音" }
    ];
    function renderResult() {
      var measured = {
        chestLow: st.results.chestLow, chestHigh: null,
        chestLimit: st.results.chestHigh, falsettoHigh: st.results.falsetto
      };
      $("vm-result-rows").innerHTML = RESULT_FIELDS.map(function (f) {
        var v = st.draft[f.key];
        var note = (f.key !== "chestHigh" && measured[f.key] == null) ?
          '<span class="vm-result-note">測れへんかったので今の設定のまま</span>' : "";
        return '<div class="vm-result-row"><span>' + f.label + note + "</span>" +
          '<span class="vm-adjust"><button type="button" data-vm-adjust="' + f.key + ':-1" aria-label="半音下げる">−</button>' +
          "<b>" + (v == null ? "未設定" : noteText(v)) + "</b>" +
          '<button type="button" data-vm-adjust="' + f.key + ':1" aria-label="半音上げる">＋</button></span></div>';
      }).join("");
    }
    function showResult() {
      stopMic();
      st.draft = resultToProfile(st.results, opts.getProfile());
      st.registered = false;
      $("vm-register-done").hidden = true;
      $("vm-register-btn").hidden = false;
      renderResult();
      show("vm-screen-result");
      if (opts.track) opts.track("voice_measure_complete", {});
    }
    function adjustDraft(key, delta) {
      if (!st.draft || st.draft[key] == null) return;
      st.draft[key] = Math.max(36, Math.min(88, st.draft[key] + delta));
      var d = st.draft;
      if (d.chestHigh < d.chestLow) d.chestHigh = d.chestLow;
      if (d.chestLimit < d.chestHigh) d.chestLimit = d.chestHigh;
      if (d.falsettoHigh != null && d.falsettoHigh < d.chestHigh) d.falsettoHigh = d.chestHigh;
      renderResult();
    }

    // ---------- マイク＋判定ループ ----------
    function loop() {
      st.raf = requestAnimationFrame(loop);
      if (!st.analyser) return;
      var buf = new Float32Array(st.analyser.fftSize);
      st.analyser.getFloatTimeDomainData(buf);
      var rms = 0;
      for (var i = 0; i < buf.length; i++) rms += buf[i] * buf[i];
      rms = Math.sqrt(rms / buf.length);
      $("vm-level-meter").style.width = Math.min(100, Math.round(rms * 400)) + "%";
      $("vm-level-text").textContent = rms < 0.01 ? "聞こえてへん" : rms < 0.04 ? "小さい" : "拾えてる！";
      if (!st.listening || st.busy) return;
      if (st.listenSince && performance.now() - st.listenSince > 15000) {
        onMiss("なかなか合わへんかったね。");
        return;
      }
      var freq = detectPitch(buf, st.audioCtx.sampleRate);
      if (freq <= 0) {
        $("vm-detected").innerHTML = "あなたの声：—";
        $("vm-detected").className = "vm-detected";
        st.matchSince = null;
        $("vm-match-meter").style.width = "0%";
        if (st.listenSince && performance.now() - st.listenSince > 1800 &&
            (!st.lastVoiceAt || performance.now() - st.lastVoiceAt > 1800)) {
          $("vm-voice-hint").textContent = "声が聞こえていません。もう少し大きく歌ってみて 🎤";
        }
        return;
      }
      st.lastVoiceAt = performance.now();
      $("vm-voice-hint").textContent = "";
      var midiFloat = freqToMidiFloat(freq);
      var nearest = Math.round(midiFloat);
      var diffCents = Math.round((midiFloat - st.current) * 100);
      var octaveOff = Math.abs(Math.abs(diffCents) - 1200) <= 50;
      var cls = "vm-detected", arrow = "";
      if (Math.abs(diffCents) <= 50) { cls += " match"; arrow = " ✓ 合ってる！そのまま"; }
      else if (diffCents < 0) { cls += " low"; arrow = " ⬆ もっと高く"; }
      else { cls += " high"; arrow = " ⬇ もっと低く"; }
      $("vm-detected").className = cls;
      $("vm-detected").innerHTML = "あなたの声：<b>" + L.karaokeName(nearest) +
        "（" + solfegeName(nearest) + "）</b>" + arrow +
        '<div class="vm-cents">' + L.scientificName(nearest) + "・" + solfegeName(nearest) +
        " / ガイド音とのずれ " + (diffCents >= 0 ? "+" : "") + diffCents + "セント" +
        (octaveOff ? "（1オクターブずれてるよ）" : "") + "</div>";

      if (Math.abs(diffCents) <= 50) {
        var now = performance.now();
        if (st.matchSince == null) st.matchSince = now;
        var held = now - st.matchSince;
        $("vm-match-meter").style.width = Math.min(100, held / 500 * 100) + "%";
        if (held >= 500) onPass();
      } else {
        st.matchSince = null;
        $("vm-match-meter").style.width = "0%";
      }
    }
    function stopMic() {
      if (st.raf) cancelAnimationFrame(st.raf);
      st.raf = null;
      if (st.stream) st.stream.getTracks().forEach(function (t) { t.stop(); });
      st.stream = null;
      if (st.audioCtx) st.audioCtx.close().catch(function () {});
      st.audioCtx = null;
      st.analyser = null;
      st.listening = false;
    }
    // タブ/方式を離れたらマイクを止めてスタート画面に戻す
    function stop() {
      playSeq++; // 鳴りかけのガイド音の完了コールバックを無効化
      if (sharedAudio) { try { sharedAudio.pause(); } catch (e) {} }
      stopMic();
      st.busy = false;
      st.registered = false;
      $("vm-register-btn").hidden = false;
      $("vm-register-done").hidden = true;
      show("vm-screen-start");
    }

    function start() {
      // 「測定をはじめる」押下＝マイク許可ダイアログ直前。許可後が voice_measure_start
      if (opts.track) opts.track("onboarding_step", { field: "voice_mic_request" });
      unlockAudio(); // ボタン操作の流れで解錠し、以降の自動ガイド音を通す
      var err = $("vm-mic-error");
      err.hidden = true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        err.textContent = "このブラウザではマイクが使えへんみたい。SafariかChromeの最新版で開いてみて。曲から推定する方法に切り替えても大丈夫やよ。";
        err.hidden = false;
        if (opts.track) opts.track("onboarding_step", { field: "voice_mic_error" });
        if (opts.onMicError) opts.onMicError();
        return;
      }
      navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      }).then(function (stream) {
        st.stream = stream;
        var AC = global.AudioContext || global.webkitAudioContext;
        st.audioCtx = new AC();
        if (st.audioCtx.resume) st.audioCtx.resume();
        var src = st.audioCtx.createMediaStreamSource(stream);
        st.analyser = st.audioCtx.createAnalyser();
        st.analyser.fftSize = 2048;
        src.connect(st.analyser);
        st.results = {};
        buildPhases();
        show("vm-screen-measure");
        if (opts.track) opts.track("voice_measure_start", {});
        loop();
        startPhase(0);
      }).catch(function () {
        err.textContent = "マイクの許可がもらえへんかった。ブラウザの設定でこのサイトのマイクを許可してから、もう一度押してみて。録音はどこにも送らへんよ。許可が難しいときは、曲から推定する方法に切り替えても大丈夫やよ。";
        err.hidden = false;
        if (opts.track) opts.track("onboarding_step", { field: "voice_mic_error" });
        if (opts.onMicError) opts.onMicError();
      });
    }

    function init() {
      refreshGender();
      doc.querySelectorAll("[data-voice-gender]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          gender = btn.dataset.voiceGender;
          renderGender();
          if (opts.onGenderChange) opts.onGenderChange(gender);
        });
      });
      $("vm-preview-btn").addEventListener("click", playPreview);
      $("vm-start-btn").addEventListener("click", start);
      $("vm-again-btn").addEventListener("click", function () { show("vm-screen-start"); });
      var shareBtn = $("vm-share-btn");
      if (shareBtn) shareBtn.addEventListener("click", function () {
        if (st.draft && opts.onShareImage) opts.onShareImage(Object.assign({}, st.draft));
      });
      $("vm-replay-btn").addEventListener("click", function () {
        unlockAudio();
        if (!st.busy) playGuide(st.current);
      });
      $("vm-cant-btn").addEventListener("click", function () { onMiss("出せへんかったね。"); });
      $("vm-stop-btn").addEventListener("click", function () {
        if (st.busy || !st.stream) return;
        st.listening = false;
        endPhase();
      });
      $("vm-result-rows").addEventListener("click", function (e) {
        var btn = e.target.closest("[data-vm-adjust]");
        if (!btn) return;
        var parts = btn.dataset.vmAdjust.split(":");
        adjustDraft(parts[0], Number(parts[1]));
      });
      $("vm-register-btn").addEventListener("click", function () {
        if (!st.draft) return;
        // onRegisterがtrueを返したら、登録後の画面遷移は呼び出し側
        // （オンボーディングの結果画面など）に任せる
        var handled = opts.onRegister(Object.assign({}, st.draft));
        st.registered = true;
        if (!handled) {
          $("vm-register-btn").hidden = true;
          $("vm-register-done").hidden = false;
        }
        if (opts.track) opts.track("voice_measure_register", {});
      });
    }

    return { init: init, stop: stop, refreshGender: refreshGender };
  }

  var api = {
    detectPitch: detectPitch,
    solfegeName: solfegeName,
    START_NOTES: START_NOTES,
    isNatural: isNatural,
    nextNatural: nextNatural,
    previewNotes: previewNotes,
    resultToProfile: resultToProfile,
    createController: createController
  };
  global.OtoVoice = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
