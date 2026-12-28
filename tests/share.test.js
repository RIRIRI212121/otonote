// 音域シェア画像モジュールのテスト: node tests/share.test.js
const assert = require("assert");
const S = require("../js/share-image.js");

assert.strictEqual(S.WIDTH, 1080);
assert.strictEqual(S.HEIGHT, 1350);
assert.strictEqual(S.noteText(67), "mid2G（ソ）");
assert.strictEqual(S.noteText(46), "mid1A#（ラ#）");
assert.strictEqual(S.noteText(72), "hiC（ド）");
assert.strictEqual(S.noteText(null), "—");

// ①曲の選定: DAMランキング優先、同じ歌手は1曲まで、easy以外は入らない
const judged = [
  { song: { title: "A", artist: "歌手1", damRank: 50 }, level: "easy", score: 10 },
  { song: { title: "B", artist: "歌手1", damRank: 3 }, level: "easy", score: 10 },
  { song: { title: "C", artist: "歌手2", damRank: 20 }, level: "easy", score: 5 },
  { song: { title: "D", artist: "歌手3" }, level: "easy", score: 99 },
  { song: { title: "E", artist: "歌手4", damRank: 1 }, level: "challenge", score: 99 },
  { song: { title: "F", artist: "歌手5" }, level: "easy", score: 50 }
];
assert.deepStrictEqual(S.pickEasySongs(judged, 3).map((s) => s.title), ["B", "C", "D"]);
// 歌手が2人しかいなければ重複を許して3曲埋める
assert.deepStrictEqual(
  S.pickEasySongs(judged.slice(0, 3), 3).map((s) => s.title), ["B", "C", "A"]);
assert.deepStrictEqual(S.pickEasySongs([], 3), []);
// 好きな歌手が最優先、音域の幅が狭い曲（ジングル等）は後回し
const judged2 = [
  { song: { title: "ジングル", artist: "歌手X", damRank: 4, chestLow: 55, chestHigh: 64 }, level: "easy", score: 0 },
  { song: { title: "本命", artist: "歌手Y", damRank: 30, chestLow: 48, chestHigh: 67 }, level: "easy", score: 0, fav: true },
  { song: { title: "定番", artist: "歌手Z", damRank: 7, chestLow: 50, chestHigh: 67 }, level: "easy", score: 0 }
];
assert.deepStrictEqual(S.pickEasySongs(judged2, 3).map((s) => s.title), ["本命", "定番", "ジングル"]);

// 描画: 偽ctxで描かれる文字列を回収し、必須要素と個人情報なしを確認
function fakeCtx() {
  const texts = [];
  return {
    texts,
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "", textBaseline: "",
    fillRect() {}, beginPath() {}, moveTo() {}, arcTo() {}, closePath() {},
    fill() {}, stroke() {}, save() {}, restore() {}, translate() {}, scale() {},
    bezierCurveTo() {}, lineTo() {},
    measureText(t) { return { width: String(t).length * 30 }; },
    fillText(t) { texts.push(String(t)); }
  };
}
const ctx = fakeCtx();
S.draw(ctx, { chestLow: 46, chestHigh: 67, chestLimit: 69, falsettoHigh: 72 }, [
  { title: "曲タイトル1", artist: "歌手A" },
  { title: "とても長い曲のタイトルで画像の幅を超えてしまうような名前の曲", artist: "歌手B" },
  { title: "曲3", artist: "歌手C" }
]);
const all = ctx.texts.join("\n");
assert.ok(all.includes("オトノート"), "アプリ名");
assert.ok(all.includes("地声 mid1A#（ラ#） 〜 mid2G（ソ）"), "地声範囲: " + all);
assert.ok(all.includes("hiA（ラ）"), "限界");
assert.ok(all.includes("hiC（ド）"), "裏声");
assert.ok(all.includes("曲タイトル1") && all.includes("歌手A"), "曲1");
assert.ok(all.includes("原曲キー"), "キー表示");
assert.ok(all.includes("otonote.vercel.app"), "URL");
assert.ok(!/男性|女性/.test(all), "性別を入れない");
assert.ok(ctx.texts.some((t) => t.endsWith("…")), "長い曲名は省略される");

// 曲なしでも描ける
const ctx2 = fakeCtx();
S.draw(ctx2, { chestLow: 48, chestHigh: 65, chestLimit: 67, falsettoHigh: null }, []);
assert.ok(ctx2.texts.join("\n").includes("otonote.vercel.app"));

console.log("share.test.js OK");
