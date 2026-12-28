// 最近追加された曲の履歴データのテスト: node tests/changelog.test.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const entries = JSON.parse(fs.readFileSync(path.join(root, "data-changelog.json"), "utf8"));
const songs = JSON.parse(fs.readFileSync(path.join(root, "data-research.json"), "utf8"));
const known = new Set(songs.map((s) => s.title + "|" + s.artist));

// 新しい順に並んでいること
for (let i = 1; i < entries.length; i++) {
  assert.ok(entries[i - 1].date >= entries[i].date, "日付が新しい順");
}
for (const e of entries) {
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(e.date), "日付形式: " + e.date);
  assert.ok(e.artist && Array.isArray(e.songs) && e.songs.length, "アーティストと曲名: " + e.artist);
  assert.strictEqual(new Set(e.songs).size, e.songs.length, "曲名の重複なし: " + e.artist);
  for (const title of e.songs) {
    assert.ok(known.has(title + "|" + e.artist), "収録曲に存在: " + title + " / " + e.artist);
  }
}

// 初期データ（2026-12-26〜28）の曲数
const byKey = {};
entries.forEach((e) => { byKey[e.date + "|" + e.artist] = e.songs.length; });
assert.strictEqual(byKey["2026-12-28|FUNKY MONKEY BABYS"], 14);
assert.strictEqual(byKey["2026-12-26|AAA"], 14);
assert.strictEqual(byKey["2026-12-26|Sunny Girl"], 10);
assert.strictEqual(byKey["2026-12-27|なとり"], 15);

// 生成JSがJSONと一致すること
global.window = {};
require(path.join(root, "js", "data-changelog.js"));
assert.deepStrictEqual(global.window.OTO_CHANGELOG, entries);

console.log("changelog.test.js OK:", entries.length, "entries,",
  entries.reduce((n, e) => n + e.songs.length, 0), "songs");
