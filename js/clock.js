// 台灣的鐘有些年代比標準時間（UTC+8）快一小時：1937–1945 年用日本時間，戰後有些年的夏天用夏令（日光節約）時間。
// 當年照鐘面記下來的出生時間，排盤前要減一小時。測試會拿系統的時區資料（Asia/Taipei）逐日核對這張表。出處：
// - 日本時間：臺灣總督府告示 https://www.th.gov.tw/Epaper_Content/236/10052/
// - 夏令時間：省政府公報逐年考證 https://blog.yorkxin.org/posts/dst-in-taiwan-study/（網路上常見的氣象局舊表，1946、1947 年是錯的）
// 夏令結束那晚的 23–24 點鐘面上走了兩次，分不出是哪一次，當成還沒調回來的那次。

const JAPAN_TIME = ['1937-10-01', '1945-09-20'];
// 夏令時間：[頭一年, 最後一年, 開始的月日, 最後一天的月日]
const SUMMER_TIME = [
  [1946, 1946, '05-15', '09-30'], [1947, 1947, '04-15', '10-31'], [1948, 1951, '05-01', '09-30'],
  [1952, 1952, '03-01', '10-31'], [1953, 1954, '04-01', '10-31'], [1955, 1959, '04-01', '09-30'],
  [1960, 1961, '06-01', '09-30'], [1974, 1975, '04-01', '09-30'], [1979, 1979, '07-01', '09-30'],
];

/** 這一天（'YYYY-MM-DD'）台灣的鐘是不是快一小時。 */
export function clockFast(date) {
  const year = Number(date.slice(0, 4)), day = date.slice(5);
  return (date >= JAPAN_TIME[0] && date <= JAPAN_TIME[1])
    || SUMMER_TIME.some(([first, last, from, to]) => year >= first && year <= last && day >= from && day <= to);
}

/**
 * 有填時間、出生那天鐘又快的人，減一小時後的時間（time 是 '20:45'，text 是畫面與依據用的 '21:45→20:45'）；不用減的回傳 null，
 * 家人選了「不減」（asIs：國外出生，或填的已經減過）也是。0 點多減完是前一晚 23 點多，和當天 0 點多是同一個子時。
 */
export function correctedTime(member) {
  if (!member.time || member.asIs || !clockFast(member.date)) return null;
  const hour = Number(member.time.slice(0, 2));
  const time = String((hour + 23) % 24).padStart(2, '0') + member.time.slice(2);
  return { time, text: `${member.time}→${hour ? '' : '前一晚 '}${time}` };
}
