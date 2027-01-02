#!/usr/bin/env node
// アーティスト別SEOページ＋曲別SEOページ＋季節特集ページ＋sitemap.xml を生成する。
//
// 生成物:
//   artist/index.html        アーティスト一覧
//   artist/<slug>.html       アーティスト別 音域・最高音ページ（全収録アーティスト）
//   song/<slug>.html         曲別 最高音・音域ページ（全収録曲）
//   season/sotsugyo.html     卒業・送別会で歌える曲 特集
//   js/artist-slugs.js       アーティスト名→slug対応表（アプリ内リンク用）
//   sitemap.xml              上記全ページ入りで再生成
//
// 曲・アーティストを追加したら、このスクリプトを1回実行して再生成し、
// 生成されたファイルをまとめてpushする。
//
// 使い方: node tools/gen_seo_pages.js
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SITE = "https://otonote.vercel.app";
const TODAY = new Date().toISOString().slice(0, 10);

// ---- データ読み込み ----
global.window = {};
require(path.join(ROOT, "js/data.js"));
require(path.join(ROOT, "js/data-researched.js"));
require(path.join(ROOT, "js/artist-readings.js"));
require(path.join(ROOT, "js/title-readings.js"));
const songs = [...(window.OTO_SONGS || []), ...(window.OTO_SONGS_RESEARCHED || [])];
const readings = window.OTO_ARTIST_READINGS || {};
const titleReadings = window.OTO_TITLE_READINGS || {};

// ---- 音名表記（js/logic.js の karaokeName と同じ規則） ----
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
function scientificName(midi) {
  if (midi == null) return "—";
  return NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1);
}
function karaokeName(midi) {
  if (midi == null) return "—";
  const name = NOTE_NAMES[midi % 12];
  const octave = Math.floor(midi / 12) - 1;
  if (octave <= 1) return "low" + name;
  if (octave === 2) {
    if (name === "A" || name === "A#" || name === "B") return "mid1" + name;
    return "low" + name;
  }
  if (octave === 3) return "mid1" + name;
  if (octave === 4) return midi >= 69 ? "hi" + name : "mid2" + name;
  if (octave === 5) return midi >= 81 ? "hihi" + name : "hi" + name;
  return "hihi" + name;
}
function noteLabel(midi) {
  if (midi == null) return "—";
  return karaokeName(midi) + "（" + scientificName(midi) + "）";
}

// ---- slug生成 ----
// ひらがな→ローマ字（簡易ヘボン式）。slugの安定性が目的で、表記の厳密さは問わない。
const KANA_ROMAJI = {
  あ: "a", い: "i", う: "u", え: "e", お: "o",
  か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so",
  た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no",
  は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo",
  や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro",
  わ: "wa", を: "wo", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go",
  ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do",
  ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po",
  ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o",
  ゃ: "ya", ゅ: "yu", ょ: "yo", ゎ: "wa",
  きゃ: "kya", きゅ: "kyu", きょ: "kyo",
  しゃ: "sha", しゅ: "shu", しょ: "sho",
  ちゃ: "cha", ちゅ: "chu", ちょ: "cho",
  にゃ: "nya", にゅ: "nyu", にょ: "nyo",
  ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo",
  みゃ: "mya", みゅ: "myu", みょ: "myo",
  りゃ: "rya", りゅ: "ryu", りょ: "ryo",
  ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo",
  じゃ: "ja", じゅ: "ju", じょ: "jo",
  びゃ: "bya", びゅ: "byu", びょ: "byo",
  ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo",
  ふぁ: "fa", ふぃ: "fi", ふぇ: "fe", ふぉ: "fo",
  うぃ: "wi", うぇ: "we", うぉ: "wo",
  てぃ: "ti", でぃ: "di", とぅ: "tu", どぅ: "du",
  しぇ: "she", ちぇ: "che", じぇ: "je",
  つぁ: "tsa", つぃ: "tsi", つぇ: "tse", つぉ: "tso",
  ゔ: "vu",
};
function katakanaToHiragana(s) {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}
function kanaToRomaji(s) {
  s = katakanaToHiragana(s);
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (KANA_ROMAJI[two]) { out += KANA_ROMAJI[two]; i++; continue; }
    const c = s[i];
    if (c === "っ") {
      // 次の子音を重ねる
      const next = KANA_ROMAJI[s.slice(i + 1, i + 3)] || KANA_ROMAJI[s[i + 1]] || "";
      out += next ? next[0] : "";
      continue;
    }
    if (c === "ー") {
      // 長音は直前の母音を重ねる
      const m = out.match(/[aiueo]$/);
      if (m) out += m[0];
      continue;
    }
    if (KANA_ROMAJI[c]) { out += KANA_ROMAJI[c]; continue; }
    out += c;
  }
  return out;
}
function slugifyText(candidates, fallback) {
  for (const cand of candidates) {
    if (!cand) continue;
    const slug = kanaToRomaji(cand)
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .replace(/-{2,}/g, "-")
      .slice(0, 80)
      .replace(/-+$/g, "");
    if (slug) return slug;
  }
  return fallback;
}
function slugifySongTitle(song) {
  // 英語表記は曲名そのものから。日本語表記は読みから（無ければ曲名自体＝かな表記）。
  const candidates = [];
  if (/^[\x20-\x7e]+$/.test(song.title)) candidates.push(song.title);
  if (titleReadings[song.title]) candidates.push(...titleReadings[song.title].split(/\s+/));
  candidates.push(song.title);
  return slugifyText(candidates, "song");
}
function slugifyArtist(name) {
  // 英語表記は名前そのものから（back number -> back-number）。
  // 日本語表記は読みから。読みの先頭が漢字等の場合は次の候補・名前自体を試す。
  const candidates = [];
  if (/^[\x20-\x7e]+$/.test(name)) candidates.push(name);
  if (readings[name]) candidates.push(...readings[name].split(/\s+/));
  candidates.push(name);
  let base = "";
  for (const cand of candidates) {
    const slug = kanaToRomaji(cand)
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .replace(/-{2,}/g, "-");
    if (slug) { base = slug; break; }
  }
  base = base
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  if (!base) base = "artist";
  return base;
}

// ---- HTML共通部品 ----
function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
const HEAD_TAGS = `<!-- GA4計測（トップページと同じ直接タグ） -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-2JX14QF9G6"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-2JX14QF9G6');
</script>
<!-- Google AdSense審査用コード（2026-12-31設置。広告枠は審査通過後に別途） -->
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3853313739481696"
     crossorigin="anonymous"></script>`;
const CSS = `
  :root{--bg:#f7f5f0;--card:#fff;--ink:#2b2620;--muted:#7a7264;--accent:#e2603f;--accent-soft:#fdeee8;--border:#e6dfd2;--no-range:#4f6d8f;--no-range-soft:#e8eef4}
  *{box-sizing:border-box}
  html{-webkit-text-size-adjust:100%}
  body{margin:0;font-family:"Hiragino Kaku Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif;background:var(--bg);color:var(--ink);line-height:1.6;font-size:16px;overflow-wrap:break-word}
  .wrap{max-width:760px;margin:0 auto;padding:20px 16px 40px}
  header.site{text-align:center;padding:8px 0 4px}
  header.site a{display:inline-block;padding:6px 4px;color:var(--ink);text-decoration:none;font-weight:bold;font-size:1.3rem;letter-spacing:.04em}
  header.site p{margin:2px 0 0;color:var(--muted);font-size:.85rem}
  h1{font-size:1.45rem;line-height:1.4;margin:18px 0 8px;overflow-wrap:anywhere}
  h2{font-size:1.1rem;margin:26px 0 8px;overflow-wrap:anywhere}
  .lead{color:var(--muted);font-size:.95rem}
  .summary{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px 16px;margin:16px 0}
  .summary ul{margin:0;padding-left:1.2em}
  .summary li{overflow-wrap:anywhere}
  table{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0;background:var(--card);border:1px solid var(--border);border-radius:14px;overflow:hidden;font-size:.92rem}
  th,td{padding:9px 8px;text-align:left;border-bottom:1px solid var(--border);vertical-align:top}
  th{background:var(--accent-soft);font-size:.82rem;line-height:1.35}
  th:first-child{width:40%}
  th:nth-child(2),th:nth-child(3),th:nth-child(4){width:20%}
  tr:last-child td{border-bottom:none}
  td:first-child{overflow-wrap:anywhere}
  td small{color:var(--muted)}
  td.note{font-weight:bold;overflow-wrap:anywhere}
  .norange td{color:var(--no-range)}
  .cta{display:block;text-align:center;background:var(--accent);color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:15px 18px;margin:24px 0 8px;min-height:52px}
  .cta-sub{text-align:center;color:var(--muted);font-size:.85rem;margin:0}
  .artist-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
  .artist-list a{display:block;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:12px;color:var(--ink);text-decoration:none;font-size:.95rem;min-height:48px;overflow-wrap:anywhere}
  .artist-list small{color:var(--muted)}
  td a{color:var(--ink);text-decoration:underline;text-decoration-color:var(--accent);text-underline-offset:3px}
  .range-chart{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px 16px 10px;margin:16px 0}
  .range-chart h2{margin:0 0 4px;font-size:1rem}
  .rc-labels{position:relative;height:1.5em;font-size:.8rem;font-weight:bold}
  .rc-labels span{position:absolute;transform:translateX(-50%);white-space:nowrap;background:var(--card);padding:0 3px}
  .rc-labels .rc-fal{color:#c98a6b;font-weight:normal}
  .rb{border-radius:6px;background:linear-gradient(90deg,transparent var(--l),var(--accent) var(--l),var(--accent) var(--c),#f6c3ac var(--c),#f6c3ac var(--f),transparent var(--f)),repeating-linear-gradient(90deg,#efe9dd 0,#efe9dd calc(24% - 1px),#ddd2bd calc(24% - 1px),#ddd2bd 24%)}
  .rc-track{height:24px}
  .rc-axis{position:relative;height:1.4em;font-size:.72rem;color:var(--muted)}
  .rc-axis span{position:absolute;transform:translateX(-50%);white-space:nowrap}
  .rc-ref{position:relative;height:16px;border-radius:4px;background:#f1ece1;margin-top:5px;font-size:.7rem;color:var(--muted)}
  .rc-ref i{position:absolute;top:0;bottom:0;border-radius:4px}
  .rc-ref b{position:absolute;left:6px;top:0;line-height:16px;font-weight:normal}
  .rc-legend{font-size:.78rem;color:var(--muted);margin:8px 0 2px}
  .rc-legend .sw{display:inline-block;width:14px;height:9px;border-radius:2px;vertical-align:middle;margin:0 3px 0 8px}
  .rc-legend .sw:first-child{margin-left:0}
  tr:has(+tr.rbrow) td{border-bottom:none;padding-bottom:4px}
  tr.rbrow td{padding-top:0}
  .rb-mini{height:10px;border-radius:5px}
  .related{list-style:none;margin:0;padding:0}
  .related li{background:var(--card);border:1px solid var(--border);border-radius:12px;margin-bottom:8px}
  .related a{display:block;padding:12px;color:var(--ink);text-decoration:none;min-height:48px;overflow-wrap:anywhere}
  .related small{color:var(--muted)}
  footer{margin-top:36px;text-align:center;color:var(--muted);font-size:.85rem}
  footer a{color:var(--accent);display:inline-block;padding:8px 2px}
  @media (max-width:560px){
    .wrap{padding:14px 12px 36px}
    h1{font-size:1.28rem;margin-top:12px}
    h2{font-size:1.05rem;margin-top:22px}
    .lead{font-size:.92rem}
    .summary{padding:12px 14px;border-radius:12px}
    table{font-size:.9rem;border-radius:12px}
    th,td{padding:9px 6px}
    th{font-size:.76rem}
    th:first-child{width:38%}
    th:nth-child(2),th:nth-child(3),th:nth-child(4){width:20.66%}
    td.note{font-size:.88rem}
    .artist-list{grid-template-columns:repeat(2,minmax(0,1fr))}
    .artist-list a{padding:12px 10px}
    .cta{padding:15px 12px}
  }
`;
function pageHtml({ title, description, canonical, body }) {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
${HEAD_TAGS}
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="icon" type="image/svg+xml" href="/icon.svg">
<meta name="theme-color" content="#e07a2f">
<meta property="og:type" content="website">
<meta property="og:site_name" content="オトノート">
<meta property="og:locale" content="ja_JP">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(canonical)}">
<style>${CSS}</style>
</head>
<body>
<div class="wrap">
<header class="site"><a href="/">オトノート</a><p>自分の音域で歌えるカラオケ曲が見つかる無料アプリ</p></header>
${body}
<footer>
<p><a href="/">オトノート トップ</a>｜<a href="/artist/">アーティスト一覧</a>｜<a href="/season/sotsugyo.html">卒業・送別会特集</a>｜<a href="/privacy.html">プライバシーポリシー</a></p>
<p>音域データは出典・自信度付きで1曲ずつ確認して登録しています。</p>
</footer>
</div>
</body>
</html>
`;
}
// ---- 音域棒グラフ ----
// 固定スケール lowC(MIDI36)〜hihiD(MIDI86)。全収録曲（最低lowD・裏声最高hihiC#）をカバー。
// CSSグラデーション1要素で描く（JS不要）。--l=最低音位置、--c=地声最高音位置、--f=裏声最高音位置（%）。
const SCALE_LO = 36, SCALE_HI = 86;
function scalePct(midi) {
  const p = ((midi - SCALE_LO) / (SCALE_HI - SCALE_LO)) * 100;
  return Math.max(0, Math.min(100, p)).toFixed(1) + "%";
}
function rangeBarVars(s) {
  const low = s.chestLow != null ? s.chestLow : s.chestHigh - 1;
  const fal = s.falsettoHigh != null && s.falsettoHigh > s.chestHigh ? s.falsettoHigh : s.chestHigh;
  return `--l:${scalePct(low)};--c:${scalePct(s.chestHigh)};--f:${scalePct(fal)}`;
}
function rangeChartHtml(s) {
  if (s.chestHigh == null) return "";
  const lowLabel = s.chestLow != null
    ? `<span style="left:clamp(30px,${scalePct(s.chestLow)},calc(100% - 30px))">最低 ${karaokeName(s.chestLow)}</span>` : "";
  const falLabel = s.falsettoHigh != null && s.falsettoHigh > s.chestHigh
    ? `<span class="rc-fal" style="left:clamp(34px,${scalePct(s.falsettoHigh)},calc(100% - 34px))">裏声 ${karaokeName(s.falsettoHigh)}</span>` : "";
  const axis = [[36, "lowC"], [48, "mid1C"], [60, "mid2C"], [72, "hiC"], [84, "hihiC"]]
    .map(([m, n]) => `<span style="left:clamp(16px,${scalePct(m)},calc(100% - 16px))">${n}</span>`).join("");
  // 男女の目安帯（一般的な目安。個人差が大きい旨を凡例に明記）
  const ref = (lo, hi, color, label) =>
    `<div class="rc-ref"><i style="left:${scalePct(lo)};width:calc(${scalePct(hi)} - ${scalePct(lo)});background:${color}"></i><b>${label}</b></div>`;
  return `<div class="range-chart">
<h2>音域の広さ（棒グラフ）</h2>
<div class="rc-labels">${lowLabel}<span style="left:clamp(34px,${scalePct(s.chestHigh)},calc(100% - 34px))">地声最高 ${karaokeName(s.chestHigh)}</span>${falLabel}</div>
<div class="rb rc-track" style="${rangeBarVars(s)}" role="img" aria-label="音域 ${s.chestLow != null ? karaokeName(s.chestLow) + "から" : ""}地声最高${karaokeName(s.chestHigh)}${s.falsettoHigh != null ? "、裏声最高" + karaokeName(s.falsettoHigh) : ""}"></div>
<div class="rc-axis">${axis}</div>
${ref(45, 67, "#b9c9d9", "男性の目安")}
${ref(57, 74, "#e3c3d2", "女性の目安")}
<p class="rc-legend"><span class="sw" style="background:var(--accent)"></span>地声の範囲<span class="sw" style="background:#f6c3ac"></span>裏声まで　※男女の目安は一般的な範囲で、個人差があります</p>
</div>`;
}
function songRows(list, showArtist) {
  return list.map((s) => {
    const noRange = s.chestHigh == null;
    const slug = songSlugOf.get(s);
    const titleLink = slug ? `<a href="/song/${slug}.html">${esc(s.title)}</a>` : esc(s.title);
    const title = showArtist ? `${titleLink}<br><small>${esc(s.artist)}</small>` : titleLink;
    if (noRange) {
      return `<tr class="norange"><td>${title}</td><td colspan="3">音域データなし（検索専用）</td></tr>`;
    }
    return `<tr><td>${title}</td><td class="note">${noteLabel(s.chestHigh)}</td><td class="note">${noteLabel(s.chestLow)}</td><td class="note">${s.falsettoHigh != null ? noteLabel(s.falsettoHigh) : "—"}</td></tr>
<tr class="rbrow"><td colspan="4"><div class="rb rb-mini" style="${rangeBarVars(s)}" role="img" aria-label="音域の棒グラフ"></div></td></tr>`;
  }).join("\n");
}
function songTable(list, showArtist) {
  const legend = list.some((s) => s.chestHigh != null)
    ? `<p class="rc-legend"><span class="sw" style="background:var(--accent)"></span>地声の範囲<span class="sw" style="background:#f6c3ac"></span>裏声まで（横軸はlowC〜hihiDの固定スケール）</p>\n` : "";
  return legend + `<table>
<thead><tr><th>曲名</th><th>地声最高音</th><th>最低音</th><th>裏声最高音</th></tr></thead>
<tbody>
${songRows(list, showArtist)}
</tbody>
</table>`;
}
function ctaHtml(text) {
  return `<a class="cta" href="${SITE}/">${esc(text)}</a>
<p class="cta-sub">登録不要・無料。歌声測定や曲の評価から自分の音域を推定できます。</p>`;
}

// ---- アーティスト別に集計 ----
const byArtist = new Map();
for (const s of songs) {
  if (!byArtist.has(s.artist)) byArtist.set(s.artist, []);
  byArtist.get(s.artist).push(s);
}
const artists = [...byArtist.keys()].sort((a, b) => a.localeCompare(b, "ja"));

// slugの衝突回避（決定的に -2, -3 を付ける）
const slugOf = new Map();
const usedSlugs = new Set();
for (const name of artists) {
  let slug = slugifyArtist(name);
  if (usedSlugs.has(slug)) {
    let n = 2;
    while (usedSlugs.has(slug + "-" + n)) n++;
    slug = slug + "-" + n;
  }
  usedSlugs.add(slug);
  slugOf.set(name, slug);
}

// ---- 曲別slug ----
// 曲名の読みローマ字を基本にし、同名曲（同じslugになる曲が複数）は
// 全てアーティスト名slugを付けて区別する。それでも衝突する場合は -2, -3。
const songSlugOf = new Map();
{
  const baseOf = new Map();
  const baseCount = new Map();
  for (const s of songs) {
    const base = slugifySongTitle(s);
    baseOf.set(s, base);
    baseCount.set(base, (baseCount.get(base) || 0) + 1);
  }
  const usedSongSlugs = new Set();
  for (const s of songs) {
    let slug = baseOf.get(s);
    if (baseCount.get(slug) > 1) slug = slug + "-" + slugOf.get(s.artist);
    if (usedSongSlugs.has(slug)) {
      let n = 2;
      while (usedSongSlugs.has(slug + "-" + n)) n++;
      slug = slug + "-" + n;
    }
    usedSongSlugs.add(slug);
    songSlugOf.set(s, slug);
  }
}

// アプリ内（アーティスト絞り込み時の音域カード）からSEOページへリンクするための対応表。
// slug生成はこのスクリプトが唯一の正で、アプリ側はこの表を引くだけにする。
const slugMap = {};
for (const name of artists) slugMap[name] = slugOf.get(name);
fs.writeFileSync(
  path.join(ROOT, "js", "artist-slugs.js"),
  "// アーティスト名→SEOページslug対応表。tools/gen_seo_pages.js が生成する。手で編集しない。\n" +
    "window.OTO_ARTIST_SLUGS = " + JSON.stringify(slugMap) + ";\n"
);

fs.mkdirSync(path.join(ROOT, "artist"), { recursive: true });
fs.mkdirSync(path.join(ROOT, "season"), { recursive: true });
// 曲別ページは件数が多いので、古い生成物を残さないよう毎回作り直す
fs.rmSync(path.join(ROOT, "song"), { recursive: true, force: true });
fs.mkdirSync(path.join(ROOT, "song"), { recursive: true });

const sitemapUrls = [
  { loc: SITE + "/", changefreq: "weekly", priority: "1.0" },
  { loc: SITE + "/privacy.html", changefreq: "yearly", priority: "0.3" },
  { loc: SITE + "/artist/", changefreq: "weekly", priority: "0.8" },
  { loc: SITE + "/season/sotsugyo.html", changefreq: "monthly", priority: "0.8" },
];

// ---- アーティスト別ページ ----
for (const name of artists) {
  const list = byArtist.get(name);
  const withRange = list.filter((s) => s.chestHigh != null)
    .sort((a, b) => a.chestHigh - b.chestHigh || a.title.localeCompare(b.title, "ja"));
  const noRange = list.filter((s) => s.chestHigh == null)
    .sort((a, b) => a.title.localeCompare(b.title, "ja"));
  const slug = slugOf.get(name);
  const canonical = `${SITE}/artist/${slug}.html`;

  let summaryItems = `<li>収録曲：${list.length}曲（音域データあり${withRange.length}曲）</li>`;
  let descExtra = "";
  if (withRange.length) {
    const highest = withRange[withRange.length - 1];
    const lowestSong = withRange.reduce((m, s) => (s.chestLow != null && (m == null || s.chestLow < m.chestLow) ? s : m), null);
    const falsettoSongs = withRange.filter((s) => s.falsettoHigh != null);
    const falsettoTop = falsettoSongs.length
      ? falsettoSongs.reduce((m, s) => (s.falsettoHigh > m.falsettoHigh ? s : m))
      : null;
    summaryItems += `<li>地声最高音が一番高い曲：「${esc(highest.title)}」${noteLabel(highest.chestHigh)}</li>`;
    if (lowestSong) summaryItems += `<li>最低音が一番低い曲：「${esc(lowestSong.title)}」${noteLabel(lowestSong.chestLow)}</li>`;
    if (falsettoTop) summaryItems += `<li>裏声最高音が一番高い曲：「${esc(falsettoTop.title)}」${noteLabel(falsettoTop.falsettoHigh)}</li>`;
    const easiest = withRange[0];
    summaryItems += `<li>地声最高音が一番低く歌いやすい曲：「${esc(easiest.title)}」${noteLabel(easiest.chestHigh)}</li>`;
    descExtra = `地声最高音は「${highest.title}」の${karaokeName(highest.chestHigh)}、一番歌いやすいのは「${easiest.title}」${karaokeName(easiest.chestHigh)}。`;
  }

  const body = `
<h1>${esc(name)}の音域・最高音まとめ</h1>
<p class="lead">${esc(name)}の収録曲${list.length}曲について、地声最高音・最低音・裏声最高音をまとめました。曲は地声最高音が低い順（高音が苦手でも歌いやすい順）に並んでいます。</p>
<div class="summary"><ul>${summaryItems}</ul></div>
<h2>${esc(name)}の曲一覧（地声最高音が低い順）</h2>
${withRange.length ? songTable(withRange, false) : "<p>音域データのある曲はまだありません。</p>"}
${noRange.length ? `<h2>音域データなしの曲（検索専用）</h2>\n${songTable(noRange, false)}` : ""}
${ctaHtml(`${name}の曲を自分の音域で歌えるか調べる`)}
<p class="lead">オトノートでは、自分の音域を登録・測定すると、${esc(name)}を含む${songs.length.toLocaleString("ja-JP")}曲の中から「歌いやすい曲」「挑戦すれば歌える曲」とおすすめキーを提案します。</p>`;

  const html = pageHtml({
    title: `${name} 音域・最高音 | オトノート`,
    description: `${name}の曲の音域（地声最高音・最低音・裏声最高音）まとめ。${descExtra}自分の音域で歌えるか無料で調べられます。`,
    canonical,
    body,
  });
  fs.writeFileSync(path.join(ROOT, "artist", slug + ".html"), html);
  sitemapUrls.push({ loc: canonical, changefreq: "monthly", priority: "0.6" });
}

// ---- アーティスト一覧ページ ----
const listItems = artists.map((name) => {
  const n = byArtist.get(name).length;
  return `<li><a href="/artist/${slugOf.get(name)}.html">${esc(name)}<br><small>${n}曲</small></a></li>`;
}).join("\n");
const indexBody = `
<h1>アーティスト別 音域・最高音一覧</h1>
<p class="lead">オトノートに収録している${artists.length}組のアーティストについて、曲ごとの地声最高音・最低音・裏声最高音をまとめています。気になるアーティストを選んでください。</p>
<ul class="artist-list">
${listItems}
</ul>
${ctaHtml("自分の音域で歌える曲を探す")}`;
fs.writeFileSync(path.join(ROOT, "artist", "index.html"), pageHtml({
  title: "アーティスト別 音域・最高音一覧 | オトノート",
  description: `収録${artists.length}組のアーティストの音域・最高音まとめ。曲ごとの地声最高音・最低音・裏声最高音が分かります。`,
  canonical: SITE + "/artist/",
  body: indexBody,
}));

// ---- 季節特集：卒業・送別会 ----
// 卒業・別れ・旅立ち・感謝テーマの定番曲（収録データにあるものだけを拾う）
const SOTSUgyo_PICK = [
  ["3月9日", "レミオロメン"],
  ["YELL", "いきものがかり"],
  ["旅立ちの唄", "Mr.Children"],
  ["道", "EXILE"],
  ["桜", "コブクロ"],
  ["さくら（独唱）", "森山直太朗"],
  ["栄光の架橋", "ゆず"],
  ["友 〜旅立ちの時〜", "ゆず"],
  ["贈る言葉", "GReeeeN"],
  ["乾杯", "長渕剛"],
  ["卒業", "尾崎豊"],
  ["ありがとう", "いきものがかり"],
  ["SAKURA", "いきものがかり"],
  ["ハナミズキ", "一青 窈"],
  ["世界に一つだけの花", "SMAP"],
  ["空も飛べるはず", "スピッツ"],
  ["負けないで", "ZARD"],
  ["Best Friend", "西野カナ"],
  ["未来予想図Ⅱ", "DREAMS COME TRUE"],
  ["サヨナラの意味", "乃木坂46"],
  ["桜の木になろう", "AKB48"],
  ["旅立ち", "GReeeeN"],
  ["道", "GReeeeN"],
  ["友達の唄", "BUMP OF CHICKEN"],
  ["なごり雪", "イルカ"],
  ["さよならの向う側", "山口百恵"],
  ["いい日旅立ち", "山口百恵"],
  ["YELL～エール～", "コブクロ"],
  ["桜坂", "福山雅治"],
  ["旅路", "藤井風"],
  ["さくら", "ケツメイシ"],
  ["仲間", "ケツメイシ"],
  ["友よ～この先もずっと・・・", "ケツメイシ"],
  ["ファイト！", "中島みゆき"],
  ["上を向いて歩こう", "坂本九"],
  ["全力少年", "スキマスイッチ"],
  ["あとひとつ", "FUNKY MONKEY BABYS"],
  ["ありがとう", "FUNKY MONKEY BABYS"],
  ["希望の唄", "FUNKY MONKEY BABYS"],
  ["青春病", "藤井風"],
  ["春愁", "Mrs. GREEN APPLE"],
  ["さよーならまたいつか！", "米津玄師"],
  ["卒業", "My Hair is Bad"],
  ["青い春", "back number"],
  ["エンディング", "back number"],
  ["笑顔", "back number"],
  ["春を歌にして", "back number"],
  ["明日への扉", "I WiSH"],
  ["仰げば尊し", "童謡・唱歌"],
  ["明日があるさ", "坂本九"],
];
const pickFound = [];
const pickMissing = [];
for (const [title, artist] of SOTSUgyo_PICK) {
  const hit = songs.find((s) => s.title === title && s.artist === artist);
  if (hit) pickFound.push(hit); else pickMissing.push(title + " / " + artist);
}
if (pickMissing.length) console.warn("特集の未収録（スキップ）:", pickMissing.join(", "));
const pickRange = pickFound.filter((s) => s.chestHigh != null)
  .sort((a, b) => a.chestHigh - b.chestHigh || a.title.localeCompare(b.title, "ja"));
const pickNoRange = pickFound.filter((s) => s.chestHigh == null);
const lowFive = pickRange.slice(0, 5);

const seasonBody = `
<h1>卒業・送別会で歌える曲｜高音が苦手でも歌いやすい順</h1>
<p class="lead">卒業式・謝恩会・送別会のカラオケで定番の${pickFound.length}曲を、地声最高音が低い順（高音が苦手でも歌いやすい順）に並べました。みんなが知っている曲ばかりなので、場が盛り上がること間違いなしです。</p>
<div class="summary"><ul>
<li>一番歌いやすいのは「${esc(lowFive[0].title)}」（${esc(lowFive[0].artist)}）地声最高音 ${noteLabel(lowFive[0].chestHigh)}</li>
<li>地声最高音がmid2G（G4）以下の曲が${pickRange.filter((s) => s.chestHigh <= 67).length}曲あります</li>
<li>定番の「3月9日」「YELL」「旅立ちの唄」も収録しています</li>
</ul></div>
<h2>卒業・送別会の定番曲（地声最高音が低い順）</h2>
${songTable(pickRange, true)}
${pickNoRange.length ? `<h2>音域データなしの曲（検索専用）</h2>\n${songTable(pickNoRange, true)}` : ""}
${ctaHtml("自分の音域で歌える卒業ソングを探す")}
<p class="lead">オトノートでは、自分の音域を登録・測定すると、卒業ソングを含む${songs.length.toLocaleString("ja-JP")}曲の中から「歌いやすい曲」「挑戦すれば歌える曲」とおすすめキーを提案します。送別会の前に、無理のないキーも確認できます。</p>`;
fs.writeFileSync(path.join(ROOT, "season", "sotsugyo.html"), pageHtml({
  title: "卒業・送別会で歌える曲 音域まとめ | オトノート",
  description: `卒業・送別会のカラオケ定番${pickFound.length}曲を地声最高音が低い順に紹介。「3月9日」「YELL」「旅立ちの唄」などの最高音が分かります。高音が苦手な人向け。`,
  canonical: SITE + "/season/sotsugyo.html",
  body: seasonBody,
}));


// ---- 曲別ページ ----
for (const s of songs) {
  const slug = songSlugOf.get(s);
  const canonical = `${SITE}/song/${slug}.html`;
  const artistSlug = slugOf.get(s.artist);
  const hasRange = s.chestHigh != null;

  let summaryItems = "";
  let descExtra = "";
  let keyTable = "";
  if (hasRange) {
    summaryItems += `<li>地声最高音：${noteLabel(s.chestHigh)}</li>`;
    if (s.chestLow != null) summaryItems += `<li>最低音：${noteLabel(s.chestLow)}</li>`;
    summaryItems += `<li>裏声最高音：${s.falsettoHigh != null ? noteLabel(s.falsettoHigh) : "裏声なし／データなし"}</li>`;
    descExtra = `地声最高音は${karaokeName(s.chestHigh)}（${scientificName(s.chestHigh)}）`;
    if (s.chestLow != null) descExtra += `、最低音は${karaokeName(s.chestLow)}（${scientificName(s.chestLow)}）`;
    descExtra += "。";
    const keyRows = [-4, -3, -2, -1, 0, 1, 2].map((k) => {
      const label = k === 0 ? "原曲キー" : (k > 0 ? "+" + k : String(k));
      return `<tr${k === 0 ? ' style="font-weight:bold"' : ""}><td>${label}</td><td class="note">${noteLabel(s.chestHigh + k)}</td><td class="note">${s.chestLow != null ? noteLabel(s.chestLow + k) : "—"}</td></tr>`;
    }).join("\n");
    keyTable = `<h2>キー変更した場合の最高音・最低音</h2>
<p class="lead">カラオケでキーを下げると、地声最高音は半音ずつ下がります。高音が苦手な場合は-2〜-4が目安です。</p>
<table>
<thead><tr><th>キー</th><th>地声最高音</th><th>最低音</th></tr></thead>
<tbody>
${keyRows}
</tbody>
</table>`;
  } else {
    summaryItems += `<li>この曲は音域データがまだ登録されていません（検索専用）。</li>`;
    descExtra = "音域データは調査中です。";
  }
  if (s.releaseYear) summaryItems += `<li>リリース：${s.releaseYear}年</li>`;

  const others = byArtist.get(s.artist)
    .filter((o) => o !== s && o.chestHigh != null)
    .sort((a, b) => a.chestHigh - b.chestHigh || a.title.localeCompare(b.title, "ja"))
    .slice(0, 8);
  const othersHtml = others.length ? `<h2>${esc(s.artist)}の他の曲（歌いやすい順）</h2>
<ul class="related">
${others.map((o) => `<li><a href="/song/${songSlugOf.get(o)}.html">${esc(o.title)}<br><small>地声最高音 ${noteLabel(o.chestHigh)}</small></a></li>`).join("\n")}
</ul>
<p><a href="/artist/${artistSlug}.html">${esc(s.artist)}の曲一覧・音域まとめを見る</a></p>` : `<p><a href="/artist/${artistSlug}.html">${esc(s.artist)}の曲一覧・音域まとめを見る</a></p>`;

  const body = `
<h1>「${esc(s.title)}」（${esc(s.artist)}）の最高音・音域</h1>
<p class="lead">「${esc(s.title)}」は${esc(s.artist)}の曲です。${hasRange ? `地声最高音は${noteLabel(s.chestHigh)}${s.chestLow != null ? `、最低音は${noteLabel(s.chestLow)}` : ""}です。カラオケで原曲キーのまま歌えるか、キーをいくつ下げればいいかの目安にしてください。` : "この曲の音域データはまだ登録されていません。同じアーティストの他の曲の音域は下から確認できます。"}</p>
<div class="summary"><ul>${summaryItems}</ul></div>
${rangeChartHtml(s)}
${keyTable}
${ctaHtml("自分の音域で歌えるか調べる")}
${othersHtml}
<p class="lead">オトノートでは、自分の音域を登録・測定すると、${songs.length.toLocaleString("ja-JP")}曲の中から「歌いやすい曲」「挑戦すれば歌える曲」とおすすめキーを提案します。</p>`;

  const html = pageHtml({
    title: `${s.title}（${s.artist}）最高音・音域 | オトノート`,
    description: `「${s.title}」（${s.artist}）の音域まとめ。${descExtra}キー変更（-2等）した場合の最高音の目安も分かります。自分の音域で歌えるか無料で調べられます。`,
    canonical,
    body,
  });
  fs.writeFileSync(path.join(ROOT, "song", slug + ".html"), html);
  sitemapUrls.push({ loc: canonical, changefreq: "monthly", priority: "0.5" });
}

// ---- sitemap.xml ----
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map((u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${TODAY}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join("\n")}
</urlset>
`;
fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemap);

console.log(`アーティストページ: ${artists.length}件 + 一覧1件`);
console.log(`曲別ページ: ${songs.length}件（音域あり${songs.filter((s) => s.chestHigh != null).length} / なし${songs.filter((s) => s.chestHigh == null).length}）`);
console.log("曲slug例: 水平線 ->", songSlugOf.get(songs.find((s) => s.title === "水平線" && s.artist === "back number")));
console.log(`特集ページ: 卒業・送別会 ${pickFound.length}曲（音域あり${pickRange.length} / なし${pickNoRange.length}）`);
console.log("低め5曲:", lowFive.map((s) => `${s.title}（${s.artist}）${karaokeName(s.chestHigh)}`).join("、"));
console.log(`sitemap.xml: ${sitemapUrls.length} URL`);
console.log("slug例: back number ->", slugOf.get("back number"), "/ 藤井風 ->", slugOf.get("藤井風"));
