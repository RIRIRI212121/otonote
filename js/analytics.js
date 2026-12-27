// オトノート 計測（GA4カスタムイベント）
// 方針:
// - 個人を特定できる情報（メモ・音域の数値そのもの）は送らない
// - 検索語は曲名・アーティスト名の需要把握のため送る（2026-12-27に方針変更）
// - イベント名だけでファネルが読めるようにし、詳細はパラメータに付ける
// - 計測が失敗してもアプリ本体は止めない
(function (global) {
  "use strict";

  var searchTimers = {};
  var searchSent = {};
  var onceSent = {};

  // ?fresh=1（お試しモード）の計測を通常利用と分けられるようにする
  var freshMode = false;
  try {
    freshMode = !!global.location &&
      new URLSearchParams(global.location.search).get("fresh") === "1";
  } catch (e) {}

  function track(name, params) {
    try {
      if (typeof global.gtag === "function") {
        var p = params || {};
        if (freshMode) p = Object.assign({}, p, { fresh_mode: 1 });
        global.gtag("event", name, p);
      }
    } catch (e) { /* 計測失敗でアプリを止めない */ }
  }

  // 同じセッションで1回だけ送る（ピアノ調整のような連続操作用）
  function trackOnce(key, name, params) {
    if (onceSent[key]) return;
    onceSent[key] = true;
    track(name, params);
  }

  // 検索は入力が止まってから送る。検索語も送り、0件検索の需要を把握する
  function trackSearch(area, query, resultCount) {
    var q = String(query || "").trim();
    if (!q) return;
    clearTimeout(searchTimers[area]);
    searchTimers[area] = setTimeout(function () {
      var key = area + "|" + q;
      if (searchSent[key]) return;
      searchSent[key] = true;
      var params = {
        search_area: area,
        search_term: q.slice(0, 100),
        result_count: resultCount,
        query_length: q.length
      };
      track("song_search", params);
      if (resultCount === 0) track("search_no_results", params);
    }, 800);
  }

  // UTM付きURLで来た場合、GAが読み取った後にアドレスバーからUTMを消す。
  // そのままブックマーク・共有されると、再訪までTikTok経由に数えられてしまうため。
  function cleanUtmParams() {
    try {
      var url = new URL(global.location.href);
      var hasUtm = false;
      ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].forEach(function (k) {
        if (url.searchParams.has(k)) { hasUtm = true; url.searchParams.delete(k); }
      });
      if (hasUtm && global.history && global.history.replaceState) {
        global.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
    } catch (e) { /* 消せなくても計測自体は成立する */ }
  }

  if (typeof document !== "undefined" && global.location) {
    // page_view がUTMを読み取る時間を確保してから消す
    setTimeout(cleanUtmParams, 2000);
  }

  var api = { track: track, trackOnce: trackOnce, trackSearch: trackSearch, cleanUtmParams: cleanUtmParams };
  global.OtoAnalytics = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
