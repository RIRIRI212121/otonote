// 歌声測定モジュールのテスト: node tests/voice.test.js
const assert = require("assert");
const V = require("../js/voice-measure.js");

// 性別ごとの開始音と、最初に聞くプレビュー（自然音を1つずつ5音）
assert.strictEqual(V.START_NOTES.male, 55); // mid1G・ソ
assert.strictEqual(V.START_NOTES.female, 60); // mid2C・ド
assert.strictEqual(V.START_NOTES.other, 57); // mid1A・ラ
assert.deepStrictEqual(V.previewNotes("male"), [55, 57, 59, 60, 62]); // ソ→ラ→シ→ド→レ
assert.deepStrictEqual(V.previewNotes("female"), [60, 62, 64, 65, 67]); // ド→レ→ミ→ファ→ソ
assert.deepStrictEqual(V.previewNotes("other"), [57, 59, 60, 62, 64]); // ラ→シ→ド→レ→ミ

// 自然音だけ進む（シャープ/フラットは出さない）
assert.strictEqual(V.isNatural(55), true);
assert.strictEqual(V.isNatural(56), false); // ソ#
assert.strictEqual(V.nextNatural(59, 1), 60); // シ→ド
assert.strictEqual(V.nextNatural(64, 1), 65); // ミ→ファ
assert.strictEqual(V.nextNatural(60, -1), 59); // ド→シ
assert.strictEqual(V.nextNatural(55, -1), 53); // ソ→ファ（低い方の開始音）
assert.strictEqual(V.nextNatural(57, -1), 55); // ラ→ソ
// 開始音から上下にたどっても自然音しか出ない
["male", "female", "other"].forEach((g) => {
  let m = V.START_NOTES[g];
  for (let i = 0; i < 20; i++) { m = V.nextNatural(m, 1); assert.ok(V.isNatural(m), `up ${m}`); }
  m = V.START_NOTES[g];
  for (let i = 0; i < 20; i++) { m = V.nextNatural(m, -1); assert.ok(V.isNatural(m), `down ${m}`); }
});

// 音階名
assert.strictEqual(V.solfegeName(55), "ソ");
assert.strictEqual(V.solfegeName(60), "ド");
assert.strictEqual(V.solfegeName(61), "ド#");

// 測定結果 -> プロフィール（余裕上限は限界-2を自然音に寄せる、測れなかった項目は今の設定を引き継ぐ）
const current = { chestLow: 47, chestHigh: 67, chestLimit: 69, falsettoHigh: 72 };
assert.deepStrictEqual(
  V.resultToProfile({ chestLow: 47, chestHigh: 69, falsetto: 74 }, current),
  { chestLow: 47, chestHigh: 67, chestLimit: 69, falsettoHigh: 74 }
);
// 限界がド(72)なら余裕の目安はラ#(70)ではなくラ(69)
assert.strictEqual(
  V.resultToProfile({ chestLow: 47, chestHigh: 72, falsetto: 76 }, current).chestHigh, 69
);
assert.deepStrictEqual(
  V.resultToProfile({ chestLow: null, chestHigh: null, falsetto: null }, current),
  current
);
// 限界が低くても余裕上限が最低音を下回らない
const narrow = V.resultToProfile({ chestLow: 55, chestHigh: 56, falsetto: 65 }, current);
assert.ok(narrow.chestLow <= narrow.chestHigh && narrow.chestHigh <= narrow.chestLimit);

// ピッチ検出（合成波形: 基音+倍音）
function synth(midi, sampleRate) {
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  const buf = new Float32Array(2048);
  for (let i = 0; i < buf.length; i++) {
    const t = i / sampleRate;
    buf[i] = Math.sin(2 * Math.PI * freq * t) * 0.6 +
             Math.sin(4 * Math.PI * freq * t) * 0.25 +
             Math.sin(6 * Math.PI * freq * t) * 0.1;
  }
  return buf;
}
[69, 60, 47, 72, 40, 55].forEach((midi) => {
  const freq = V.detectPitch(synth(midi, 48000), 48000);
  const detected = 69 + 12 * Math.log2(freq / 440);
  assert.ok(Math.abs(detected - midi) < 0.5, `midi ${midi} detected as ${detected}`);
});
// 無音は不明
assert.strictEqual(V.detectPitch(new Float32Array(2048), 48000), -1);

console.log("voice.test.js OK");
