// 計測モジュールのテスト: node tests/analytics.test.js
const assert = require("assert");

const sent = [];
global.gtag = function (kind, name, params) { sent.push([kind, name, params]); };
const A = require("../js/analytics.js");

// track は gtag event として送る
A.track("song_rating", { rating: "easy" });
assert.deepStrictEqual(sent[0], ["event", "song_rating", { rating: "easy" }]);

// trackOnce は同じキーで2回送らない
A.trackOnce("profile_tune:chestHigh:up", "profile_tune_suggest", { field: "chestHigh" });
A.trackOnce("profile_tune:chestHigh:up", "profile_tune_suggest", { field: "chestHigh" });
assert.strictEqual(sent.filter((x) => x[1] === "profile_tune_suggest").length, 1);

// 検索はデバウンス後に1回だけ、0件なら search_no_results も送る。検索語も含める
A.trackSearch("mynote", "存在しない曲名xyz", 0);
A.trackSearch("mynote", "存在しない曲名xyz", 0);
setTimeout(() => {
  const searches = sent.filter((x) => x[1] === "song_search");
  assert.strictEqual(searches.length, 1);
  assert.strictEqual(searches[0][2].result_count, 0);
  assert.strictEqual(searches[0][2].search_term, "存在しない曲名xyz");
  assert.strictEqual(sent.filter((x) => x[1] === "search_no_results").length, 1);
  console.log("all analytics tests passed");
}, 1000);
