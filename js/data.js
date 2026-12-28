// オトノート シード楽曲データ
// 音は MIDI ノート番号。mid1B=B2=47, mid1D=D3=50, mid2G=G4=67, hiA=A4=69, hiB=B4=71, hiC=C5=72
// 各曲に出典URLと自信度を付ける。データは1曲ずつ確認して追加する（丸ごと転載しない）。
window.OTO_SONGS = [
  {
    id: "sakura-usagi",
    title: "サクラウサギ",
    moodTags: ["calm"],
    artist: "川崎鷹也",
    album: null,
    chestLow: 50, chestHigh: 69, falsettoHigh: 72,
    highFreq: "rare", centerLow: null, centerHigh: 67,
    highPosition: "ラスサビ（地声hiAは1回のみ、通常サビはmid2Gまで）",
    lowPosition: "Aメロ・Bメロ",
    confidence: "高",
    sourceUrl: "https://onikikenkyujo.com/2026/07/26/%e3%82%b5%e3%82%af%e3%83%a9%e3%82%a6%e3%82%b5%e3%82%ae%ef%bc%88%e5%b7%9d%e5%b4%8e%e9%b7%b9%e4%b9%9f%ef%bc%89%e9%9f%b3%e5%9f%9f/",
    note: null,
    damRank: 83
  },
  {
    id: "lemon",
    title: "Lemon",
    moodTags: ["calm", "known"],
    artist: "米津玄師",
    album: "STRAY SHEEP",
    chestLow: 47, chestHigh: 68, falsettoHigh: 71,
    highFreq: "some", centerLow: null, centerHigh: null,
    highPosition: "サビ（裏声hiB）",
    lowPosition: "Aメロ冒頭",
    confidence: "中",
    sourceUrl: "https://www.karaoto.net/artist/87",
    note: "地声最高音は出典によりmid2G#〜hiBとばらつきあり。ここでは地声mid2G#・裏声hiBとして登録",
    damRank: 45
  },
  {
    id: "orange-smap",
    title: "オレンジ",
    moodTags: ["calm", "known"],
    artist: "SMAP",
    album: null,
    chestLow: 47, chestHigh: 67, falsettoHigh: 67,
    highFreq: "some", centerLow: null, centerHigh: null,
    highPosition: "サビ",
    lowPosition: null,
    confidence: "高",
    sourceUrl: "https://utakey.jp/songs/566185/",
    note: null,
    damRank: null
  },
  {
    id: "utautai-no-ballad",
    title: "歌うたいのバラッド",
    moodTags: ["calm", "known"],
    artist: "斉藤和義",
    album: null,
    chestLow: 45, chestHigh: 69, falsettoHigh: 69,
    highFreq: "frequent", centerLow: null, centerHigh: 67,
    highPosition: "ラストサビ（hiAは1回、mid2Gが20回以上頻出）",
    lowPosition: "Aメロ",
    confidence: "高",
    sourceUrl: "https://vocal-range.com/archives/post-9201.html",
    note: null,
    damRank: 48
  },
  {
    id: "happy-birthday-backnumber",
    title: "HAPPY BIRTHDAY",
    moodTags: ["calm"],
    artist: "back number",
    album: "MAGIC",
    chestLow: 42, chestHigh: 68, falsettoHigh: 71,
    highFreq: "some", centerLow: null, centerHigh: null,
    highPosition: null,
    lowPosition: null,
    confidence: "中",
    sourceUrl: "https://kkti.app/key/artists/2",
    note: "最低音は出典によりlowF#〜lowG#。音域が約2.4オクターブと広い",
    damRank: null
  },
  {
    id: "seishun-to-isshun",
    title: "青春と一瞬",
    moodTags: ["hype"],
    artist: "マカロニえんぴつ",
    album: "season",
    chestLow: 55, chestHigh: 71, falsettoHigh: 73,
    highFreq: "rare", centerLow: null, centerHigh: null,
    highPosition: "ラスサビ（地声hiBは1回、裏声hiC#も1回）",
    lowPosition: null,
    confidence: "高",
    sourceUrl: "https://vocal-range.com/archives/post-3635.html",
    note: null,
    damRank: null
  },
  {
    id: "dan-dan",
    title: "DAN DAN 心魅かれてく",
    moodTags: ["hype", "known"],
    artist: "FIELD OF VIEW",
    album: "FIELD OF VIEW II",
    chestLow: 44, chestHigh: 69, falsettoHigh: null,
    highFreq: "frequent", centerLow: null, centerHigh: null,
    highPosition: "サビ（hiAが11回）",
    lowPosition: "2番Aメロ（1回）",
    confidence: "高",
    sourceUrl: "https://vocal-range.com/archives/post-7305.html",
    note: null,
    damRank: null
  }
];

// DAM週間ランキング（2026-12-13更新）の順位。音域データ未登録の曲は判定「データなし」になる。
window.OTO_DAM_WEEKLY = {
  updated: "2026-12-13",
  sourceUrl: "https://www.clubdam.com/ranking/"
};
