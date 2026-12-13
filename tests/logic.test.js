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

console.log("all tests passed");
