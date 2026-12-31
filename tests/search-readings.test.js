// ひらがな読み検索のテスト: node tests/search-readings.test.js
// 「ふじいかぜ」で藤井風が当たること等（2026-12-31の0件検索対策）を確認する。
// normalizeText と ARTIST_ALIASES は js/app.js から取り出して本番と一致させる。
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
global.window = {};
eval(fs.readFileSync(path.join(ROOT, "js/title-readings.js"), "utf8"));
eval(fs.readFileSync(path.join(ROOT, "js/artist-readings.js"), "utf8"));
eval(fs.readFileSync(path.join(ROOT, "js/data.js"), "utf8"));
const songs = JSON.parse(fs.readFileSync(path.join(ROOT, "data-research.json"), "utf8"))
  .concat(window.OTO_SONGS || []);

const appSrc = fs.readFileSync(path.join(ROOT, "js/app.js"), "utf8");
const normalizeText = eval(
  "(" + appSrc.match(/function normalizeText\(s\) \{[\s\S]*?\n  \}/)[0] + ")"
);
const ARTIST_ALIASES = eval(
  "(" + appSrc.match(/var ARTIST_ALIASES = \{[\s\S]*?\n  \};/)[0]
    .replace("var ARTIST_ALIASES = ", "").replace(/;$/, "") + ")"
);

function songMatches(song, normalizedQuery) {
  if (!normalizedQuery) return true;
  var alias = ARTIST_ALIASES[song.artist] || "";
  var reading = (window.OTO_TITLE_READINGS || {})[song.title] || "";
  var artistReading = (window.OTO_ARTIST_READINGS || {})[song.artist] || "";
  return normalizeText(song.title + song.artist + alias + reading + artistReading)
    .indexOf(normalizedQuery) !== -1;
}

function artistsFor(rawQuery) {
  const q = normalizeText(rawQuery);
  return [...new Set(songs.filter((s) => songMatches(s, q)).map((s) => s.artist))];
}

// アーティスト名のひらがな読み
assert.ok(artistsFor("ふじいかぜ").includes("藤井風"), "ふじいかぜ→藤井風");
assert.ok(artistsFor("ふじい").includes("藤井風"), "ふじい→藤井風");
assert.ok(artistsFor("よねづ").includes("米津玄師"), "よねづ→米津玄師");
assert.ok(artistsFor("ほしのげん").includes("星野源"), "ほしのげん→星野源");
assert.ok(artistsFor("すだまさき").includes("菅田将暉"), "すだまさき→菅田将暉");
assert.ok(artistsFor("はたもとひろ").some((a) => a.includes("秦")), "はたもとひろ→秦基博");
assert.ok(artistsFor("ひなたざか").includes("日向坂46"), "ひなたざか→日向坂46");
assert.ok(artistsFor("ゆうり").includes("優里"), "ゆうり→優里");
// カタカナ・英語表記の別名（既存挙動）
assert.ok(artistsFor("ばっくなんばー").includes("back number"), "ばっくなんばー→back number");
assert.ok(artistsFor("バックナンバー").includes("back number"), "バックナンバー→back number");
assert.ok(artistsFor("あいみょん").includes("あいみょん"), "あいみょん→あいみょん");
// 曲名のひらがな読み（既存挙動）
assert.ok(artistsFor("うたうたい").includes("斉藤和義"), "うたうたい→斉藤和義");
// 漢字そのままも従来通り
assert.ok(artistsFor("藤井風").includes("藤井風"), "藤井風→藤井風");

console.log("search-readings.test.js OK");
