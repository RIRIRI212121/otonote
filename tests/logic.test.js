// 判定ロジックのテスト: node tests/logic.test.js
const assert = require("assert");
const L = require("../js/logic.js");

// 音名表記
assert.strictEqual(L.karaokeName(47), "mid1B");
assert.strictEqual(L.karaokeName(50), "mid1D");
assert.strictEqual(L.karaokeName(67), "mid2G");
assert.strictEqual(L.karaokeName(68), "mid2G#");
assert.strictEqual(L.karaokeName(69), "hiA");
assert.strictEqual(L.karaokeName(71), "hiB");
assert.strictEqual(L.karaokeName(72), "hiC");
assert.strictEqual(L.karaokeName(44), "lowG#");
assert.strictEqual(L.karaokeName(45), "mid1A");
assert.strictEqual(L.scientificName(69), "A4");

// 開発者の推定プロフィール（地声 mid1B〜mid2G余裕、限界hiA単発、裏声hiC）
const profile = { chestLow: 47, chestHigh: 67, chestLimit: 69, falsettoHigh: 72 };

const sakura = { title: "サクラウサギ", chestLow: 50, chestHigh: 69, falsettoHigh: 72, highFreq: "rare", centerHigh: 67 };
const lemon = { title: "Lemon", chestLow: 47, chestHigh: 68, falsettoHigh: 71, highFreq: "some" };
const orange = { title: "オレンジ", chestLow: 47, chestHigh: 67, falsettoHigh: 67, highFreq: "some" };
const ballad = { title: "歌うたいのバラッド", chestLow: 45, chestHigh: 69, falsettoHigh: 69, highFreq: "frequent", centerHigh: 67 };
const happy = { title: "HAPPY BIRTHDAY", chestLow: 42, chestHigh: 68, falsettoHigh: 71, highFreq: "some" };
const seishun = { title: "青春と一瞬", chestLow: 55, chestHigh: 71, falsettoHigh: 73, highFreq: "rare" };
const dandan = { title: "DAN DAN 心魅かれてく", chestLow: 44, chestHigh: 69, falsettoHigh: null, highFreq: "frequent" };

// 余裕で歌える3曲は①、無理な4曲は①にならないこと
assert.strictEqual(L.judgeSong(profile, sakura).original.level, "easy", "サクラウサギは①");
assert.strictEqual(L.judgeSong(profile, lemon).original.level, "easy", "Lemonは①");
assert.strictEqual(L.judgeSong(profile, orange).original.level, "easy", "オレンジは①");
for (const s of [ballad, happy, seishun, dandan]) {
  assert.notStrictEqual(L.judgeSong(profile, s).original.level, "easy", s.title + "は①ではない");
}

// DAN DANは音域の幅（lowG#〜hiA）が広く、どのキーでも収まらない
const dd = L.judgeSong(profile, dandan);
assert.strictEqual(dd.noKeyFits, true, "DAN DANはキー変更でも収まらない");

// 推奨キー: 青春と一瞬はキーを下げれば歌いやすくなるはず
const ss = L.judgeSong(profile, seishun);
assert.ok(ss.recommended && ss.recommended.shift < 0, "青春と一瞬にマイナスの推奨キー");

// 曲からの推定がプロフィールを再現すること
const est = L.estimateProfile([
  { song: sakura, rating: "easy" },
  { song: lemon, rating: "easy" },
  { song: orange, rating: "easy" },
  { song: ballad, rating: "muri" },
  { song: happy, rating: "muri" },
  { song: seishun, rating: "muri" },
  { song: dandan, rating: "muri" }
]);
assert.strictEqual(est.profile.chestLow, 47, "推定: 地声最低音 mid1B");
assert.strictEqual(est.profile.chestHigh, 67, "推定: 地声余裕上限 mid2G");
assert.strictEqual(est.profile.chestLimit, 69, "推定: 地声限界 hiA");
assert.strictEqual(est.profile.falsettoHigh, 72, "推定: 裏声 hiC");
assert.ok(est.notes.length >= 4, "推定の説明が付く");

// コーチマーク吹き出し位置: どの画面サイズ・対象位置でも全体が画面内に収まる
// （iPad横 1180x820 / 1024x768、iPhone縦 390x844 / 360x640）
for (const vh of [820, 768, 844, 640]) {
  for (const cardH of [150, 190, 230]) {
    // 対象が上部（絞り込みボタン・設定ボタン想定）→ 下に出て収まる
    let top = L.coachCardTop(60, 110, cardH, vh);
    assert.ok(top >= 12 && top + cardH <= vh - 12, `上部対象 vh=${vh} cardH=${cardH} top=${top}`);
    // 対象が中ほどで背が高い（1枚目の曲カード想定、iPad横で下にはみ出していたケース）
    top = L.coachCardTop(vh * 0.35, vh * 0.75, cardH, vh);
    assert.ok(top >= 12 && top + cardH <= vh - 12, `曲カード vh=${vh} cardH=${cardH} top=${top}`);
    // 対象が画面最下部（マイノートタブ想定）→ 上に出て収まる
    top = L.coachCardTop(vh - 64, vh, cardH, vh);
    assert.ok(top >= 12 && top + cardH <= vh - 12, `下部タブ vh=${vh} cardH=${cardH} top=${top}`);
    // 対象が画面全体を占める極端ケースでもクランプされる
    top = L.coachCardTop(0, vh, cardH, vh);
    assert.ok(top >= 12 && top + cardH <= vh - 12, `全面 vh=${vh} cardH=${cardH} top=${top}`);
    // 対象なし → 中央で収まる
    top = L.coachCardTop(null, null, cardH, vh);
    assert.ok(top >= 12 && top + cardH <= vh - 12, `対象なし vh=${vh} cardH=${cardH} top=${top}`);
  }
}
// 下に収まる場合は従来通り対象の下（スマホ縦の見た目を変えない）
assert.strictEqual(L.coachCardTop(120, 170, 190, 844), 188);

// 音域微調整の提案（歌った感想と判定の食い違い）
function tuneSong(chestLow, chestHigh, extra) {
  return Object.assign({ title: "t", chestLow, chestHigh, falsettoHigh: null, highFreq: "frequent", centerHigh: 62 }, extra || {});
}
function rated(song, rating) { return { song, rating }; }

// ①判定なのに無理が3曲（最高音=余裕上限）→ 余裕上限を1半音下げる提案
let tune = L.suggestProfileTune(profile, [
  rated(tuneSong(50, 67), "muri"), rated(tuneSong(52, 67), "muri"), rated(tuneSong(50, 66), "muri")
]);
assert.ok(tune && tune.field === "chestHigh" && tune.direction === "down", "微調整: 余裕上限を下げる提案");
assert.strictEqual(tune.from, 67);
assert.strictEqual(tune.to, 66, "微調整: mid2G→mid2F#");
assert.strictEqual(tune.count, 3);

// 食い違いが2曲だけでは提案しない
assert.strictEqual(L.suggestProfileTune(profile, [
  rated(tuneSong(50, 67), "muri"), rated(tuneSong(52, 67), "muri")
]), null, "微調整: 2曲では提案しない");

// 逆向きの証拠（余裕上限まで余裕で歌えた曲）が拮抗したら提案しない
assert.strictEqual(L.suggestProfileTune(profile, [
  rated(tuneSong(50, 67), "muri"), rated(tuneSong(52, 67), "muri"), rated(tuneSong(50, 66), "muri"),
  rated(tuneSong(50, 67), "easy"), rated(tuneSong(52, 68), "easy")
]), null, "微調整: 逆向き証拠が拮抗したら提案しない");

// ギリギリは弱い証拠（無理2曲+ギリギリ2曲で提案）
tune = L.suggestProfileTune(profile, [
  rated(tuneSong(50, 67), "muri"), rated(tuneSong(52, 67), "muri"),
  rated(tuneSong(50, 67), "giri"), rated(tuneSong(53, 66), "giri")
]);
assert.ok(tune && tune.field === "chestHigh" && tune.count === 4, "微調整: ギリギリは弱い証拠として数える");

// ②判定なのに余裕が3曲（最高音が余裕上限より上）→ 余裕上限を上げる提案
tune = L.suggestProfileTune(profile, [
  rated(tuneSong(50, 69), "easy"), rated(tuneSong(52, 69), "easy"), rated(tuneSong(50, 68), "easy")
]);
assert.ok(tune && tune.field === "chestHigh" && tune.direction === "up", "微調整: 余裕上限を上げる提案");
assert.strictEqual(tune.to, 68, "微調整: 上げ幅は控えめに1半音");

// 最低音付近で無理が3曲 → 最低音を上げて狭める提案
tune = L.suggestProfileTune(profile, [
  rated(tuneSong(47, 60), "muri"), rated(tuneSong(48, 62), "muri"), rated(tuneSong(47, 64), "muri")
]);
assert.ok(tune && tune.field === "chestLow" && tune.direction === "up" && tune.to === 48,
  "微調整: 最低音を上げる提案");

// 最低音が設定より低いのに余裕が3曲 → 最低音を下げて広げる提案（最大2半音）
tune = L.suggestProfileTune(profile, [
  rated(tuneSong(45, 60), "easy"), rated(tuneSong(44, 62), "easy"), rated(tuneSong(45, 64), "easy")
]);
assert.ok(tune && tune.field === "chestLow" && tune.direction === "down" && tune.to === 45,
  "微調整: 最低音を下げる提案");

// 単発（rare）の最高音=限界で無理が3曲 → 限界を下げる提案
tune = L.suggestProfileTune(profile, [
  rated(tuneSong(50, 69, { highFreq: "rare" }), "muri"),
  rated(tuneSong(52, 69, { highFreq: "rare" }), "muri"),
  rated(tuneSong(50, 68, { highFreq: "rare" }), "muri")
]);
assert.ok(tune && tune.field === "chestLimit" && tune.direction === "down" && tune.to === 68,
  "微調整: 単発限界を下げる提案");

// 裏声最高音=設定で無理が3曲 → 裏声を下げる提案
tune = L.suggestProfileTune(profile, [
  rated(tuneSong(50, 60, { falsettoHigh: 72 }), "muri"),
  rated(tuneSong(52, 62, { falsettoHigh: 72 }), "muri"),
  rated(tuneSong(50, 64, { falsettoHigh: 71 }), "muri")
]);
assert.ok(tune && tune.field === "falsettoHigh" && tune.direction === "down" && tune.to === 71,
  "微調整: 裏声最高音を下げる提案");

// 両方向に食い違いが拮抗したら提案しない
assert.strictEqual(L.suggestProfileTune(profile, [
  rated(tuneSong(50, 67), "muri"), rated(tuneSong(52, 67), "muri"), rated(tuneSong(50, 66), "muri"),
  rated(tuneSong(50, 69), "easy"), rated(tuneSong(52, 69), "easy"), rated(tuneSong(50, 68), "easy")
]), null, "微調整: 両方向拮抗では提案しない");

// 開発者の実評価では誤提案しない
assert.strictEqual(L.suggestProfileTune(profile, [
  rated(sakura, "easy"), rated(lemon, "easy"), rated(orange, "easy"),
  rated(ballad, "muri"), rated(happy, "muri"), rated(seishun, "muri"), rated(dandan, "muri")
]), null, "微調整: 実評価で誤提案しない");

// 音階名・フルラベル（カラオケ表記＋科学的表記＋音階名）
assert.strictEqual(L.solfegeName(72), "ド");
assert.strictEqual(L.solfegeName(69), "ラ");
assert.strictEqual(L.solfegeName(53), "ファ");
assert.strictEqual(L.solfegeName(61), "ド#");
assert.strictEqual(L.solfegeName(null), "—");
assert.strictEqual(L.fullNoteLabel(72), "hiC（C5・ド）");
assert.strictEqual(L.fullNoteLabel(69), "hiA（A4・ラ）");
assert.strictEqual(L.fullNoteLabel(50), "mid1D（D3・レ）");
assert.strictEqual(L.fullNoteLabel(null), "—");

// キー変更後の最高音・最低音・裏声最高音
const keySong = { chestLow: 53, chestHigh: 72, falsettoHigh: 76 };
assert.deepStrictEqual(L.shiftedRange(keySong, 0),
  { chestLow: 53, chestHigh: 72, falsettoHigh: 76 }, "原曲キーはそのまま");
assert.deepStrictEqual(L.shiftedRange(keySong, -3),
  { chestLow: 50, chestHigh: 69, falsettoHigh: 73 }, "キー-3で全部3半音下がる");
assert.strictEqual(L.fullNoteLabel(L.shiftedRange(keySong, -3).chestHigh), "hiA（A4・ラ）");
assert.strictEqual(L.fullNoteLabel(L.shiftedRange(keySong, -3).chestLow), "mid1D（D3・レ）");
assert.deepStrictEqual(L.shiftedRange({ chestLow: null, chestHigh: null, falsettoHigh: null }, -2),
  { chestLow: null, chestHigh: null, falsettoHigh: null }, "音域不明曲はnullのまま");
assert.deepStrictEqual(L.shiftedRange({ chestLow: 50, chestHigh: 67 }, 2),
  { chestLow: 52, chestHigh: 69, falsettoHigh: null }, "裏声データなしはnull");

// おすすめキーと表示値の整合: 青春と一瞬（55〜71、裏声73）はキー-2で①
const sj = L.judgeSong(profile, seishun);
assert.ok(sj.recommended && sj.recommended.shift === -2, "青春と一瞬のおすすめキーは-2");
assert.deepStrictEqual(L.shiftedRange(seishun, sj.recommended.shift),
  { chestLow: 53, chestHigh: 69, falsettoHigh: 71 }, "キー-2後の音域");
// 原曲キーで①の曲はおすすめキーなし（重複表示しない前提）
assert.strictEqual(L.judgeSong(profile, lemon).recommended, null, "①の曲はおすすめキーなし");

// アーティスト音域サマリー（収録曲からの集計）
assert.strictEqual(L.shortNoteLabel(72), "hiC（ド）");
assert.strictEqual(L.shortNoteLabel(46), "mid1A#（ラ#）");
assert.strictEqual(L.shortNoteLabel(null), "—");
const artistSongs = [
  { artist: "A", title: "曲1", chestLow: 47, chestHigh: 69, falsettoHigh: 72 },
  { artist: "A", title: "曲2", chestLow: 45, chestHigh: 71, falsettoHigh: null },
  { artist: "A", title: "曲3", chestLow: 50, chestHigh: 71, falsettoHigh: 76 },
  { artist: "A", title: "曲4（音域不明）", chestLow: null, chestHigh: null, falsettoHigh: null },
  { artist: "A", title: "曲5（部分データ）", chestLow: 43, chestHigh: null, falsettoHigh: null },
  { artist: "B", title: "別アーティスト", chestLow: 40, chestHigh: 80, falsettoHigh: 84 }
];
const asum = L.artistRangeSummary(artistSongs, "A");
assert.strictEqual(asum.totalSongs, 5, "サマリー: 収録曲数");
assert.strictEqual(asum.rangedSongs, 4, "サマリー: 音域データあり曲数（不明曲を除外）");
assert.strictEqual(asum.falsettoSongs, 2, "サマリー: 裏声データあり曲数");
assert.strictEqual(asum.chestLow.midi, 43, "サマリー: 最低音は部分データも含めた最小");
assert.strictEqual(asum.chestLow.title, "曲5（部分データ）");
assert.strictEqual(asum.chestHigh.midi, 71, "サマリー: 地声最高音の最大");
assert.deepStrictEqual(asum.chestHigh.titles, ["曲2", "曲3"], "サマリー: 同点の曲は全部保持");
assert.strictEqual(asum.falsettoHigh.midi, 76, "サマリー: 裏声最高音の最大");
assert.strictEqual(asum.falsettoHigh.title, "曲3");
const noRange = L.artistRangeSummary(artistSongs, "いないアーティスト");
assert.strictEqual(noRange.totalSongs, 0);
assert.strictEqual(noRange.chestLow, null);
assert.strictEqual(noRange.chestHigh, null);
assert.strictEqual(noRange.falsettoHigh, null);
const unknownOnly = L.artistRangeSummary(
  [{ artist: "C", title: "不明曲", chestLow: null, chestHigh: null, falsettoHigh: null }], "C");
assert.strictEqual(unknownOnly.rangedSongs, 0, "サマリー: 全曲不明なら対象0曲");
assert.strictEqual(unknownOnly.chestHigh, null);

// 曲＋キーから音域推定（estimateFromKey）
// 例: さよならエレジー（地声49〜68、最高音は単発=rare）をキー-2でちょうど
const elegy = { title: "さよならエレジー", artist: "菅田将暉", chestLow: 49, chestHigh: 68, highFreq: "rare" };
const ke = L.estimateFromKey(elegy, -2, "just");
assert.strictEqual(ke.shifted.chestHigh, 66, "キー-2後の最高音は66");
assert.strictEqual(ke.shifted.chestLow, 47, "キー-2後の最低音は47");
assert.strictEqual(ke.profile.chestHigh, 64, "単発の高音なので余裕上限は66-2=64");
assert.strictEqual(ke.profile.chestLimit, 67, "ちょうどなら限界は最高音+1");
assert.strictEqual(ke.profile.chestLow, 46, "最低音の目安は47-1=46");
assert.ok(ke.notes[0].indexOf("さよならエレジー") !== -1, "根拠に曲名が入る");
// 余裕なら上、ギリギリなら下にずれる
const keEasy = L.estimateFromKey(elegy, -2, "easy");
const keGiri = L.estimateFromKey(elegy, -2, "giri");
assert.ok(keEasy.profile.chestHigh > ke.profile.chestHigh, "余裕なら余裕上限は上");
assert.ok(keEasy.profile.chestLimit > ke.profile.chestLimit, "余裕なら限界も上");
assert.ok(keEasy.profile.chestLow < ke.profile.chestLow, "余裕なら最低音は下");
assert.ok(keGiri.profile.chestHigh < ke.profile.chestHigh, "ギリギリなら余裕上限は下");
assert.strictEqual(keGiri.profile.chestLimit, 66, "ギリギリなら限界はその音そのまま");
assert.strictEqual(keGiri.profile.chestLow, 47, "ギリギリなら最低音はその音そのまま");
// 頻出する高音の曲は割り引かない
const freqSong = { title: "頻出曲", chestLow: 48, chestHigh: 69, highFreq: "frequent" };
assert.strictEqual(L.estimateFromKey(freqSong, 0, "just").profile.chestHigh, 69, "頻出曲は原曲キーちょうどで余裕上限=最高音");
// 音域データなし・不正入力は null / 既定値
assert.strictEqual(L.estimateFromKey({ title: "x", chestLow: null, chestHigh: null }, 0, "just"), null);
assert.strictEqual(L.estimateFromKey(null, 0, "just"), null);
assert.strictEqual(L.estimateFromKey(elegy, -99, "just").shifted.chestHigh, 62, "shiftは-6にクランプ");
assert.strictEqual(L.estimateFromKey(elegy, 99, "just").shifted.chestHigh, 74, "shiftは+6にクランプ");
assert.deepStrictEqual(L.estimateFromKey(elegy, -2, "unknown").profile, ke.profile, "未知のcomfortはjust扱い");
// 整合性: chestLow <= chestHigh <= chestLimit
[elegy, freqSong].forEach(function (s) {
  [-6, -2, 0, 3, 6].forEach(function (sh) {
    ["easy", "just", "giri"].forEach(function (c) {
      const r = L.estimateFromKey(s, sh, c);
      assert.ok(r.profile.chestLow <= r.profile.chestHigh && r.profile.chestHigh <= r.profile.chestLimit,
        "整合性 " + s.title + " shift=" + sh + " " + c);
    });
  });
});

console.log("all tests passed");
