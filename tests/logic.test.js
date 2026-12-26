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

console.log("all tests passed");
