// 合盤的盤面依據：全部由程式從命盤算出，畫面直接顯示，也是交給 Claude 解讀的資料。
// 輸入的命盤是 ziwei-engine 的 buildOutput 經 toTraditional 轉成繁體的結果（宮名、星名、四化都是繁體）。
import { buildOutput, toTraditional } from './ziwei-engine.js?v=a065c5d60f915723';
import { correctedTime } from './clock.js?v=a065c5d60f915723';

export const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
const STEMS = '甲乙丙丁戊己庚辛壬癸';
// 流年看今年起 SPAN 年；流月看今年與明年（MONTH_YEARS 年）。
export const SPAN = 5;
export const MONTH_YEARS = 2;
export const MONTH_NAMES = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
export const RELATIONS = ['本人', '配偶', '子女', '父母', '配偶父母', '兄弟姊妹', '其他'];
// 時辰欄選「不知道」：12 個時辰排出 12 個不同命宮，命宮、身宮、大限、流年、大項都定不下來，
// 只留出生年決定的部分（農曆、生年干支、生年四化星），關係改用太歲入卦（他的生年四化與生年地支落在家人盤的哪一宮）。
export const UNKNOWN_HOUR = '不知道';
export const knowsHour = member => member.branch !== UNKNOWN_HOUR;
const PARENT_LABEL = { 男: '父', 女: '母' };
const CHILD_LABEL = { 男: '子', 女: '女' };
// 兩人各自和本人的關係 → 兩人之間的關係。親子列的第一個是父母那一方。
const PARENT_CHILD = [['本人', '子女'], ['配偶', '子女'], ['父母', '本人'], ['父母', '兄弟姊妹'], ['配偶父母', '配偶']];
const SIBLINGS = [['本人', '兄弟姊妹'], ['兄弟姊妹', '兄弟姊妹'], ['子女', '子女']];
const IN_LAWS = [['父母', '配偶'], ['配偶', '兄弟姊妹'], ['配偶父母', '本人'], ['配偶父母', '父母']];

const short = type => String(type).replace(/^化/, '');
const idx = branch => BRANCHES.indexOf(branch);

/** 宮位內容：主星（亮度）與四化、輔星與四化，例如「七殺（旺）＋文曲化科＋陀羅」；沒有主星寫「無主星」。 */
export function describePalace(palace) {
  const star = (s, bright) => s.name + (bright && s.brightness ? `（${s.brightness}）` : '') + (s.sihua ? s.sihua : '');
  const major = palace.major_stars.map(s => star(s, true));
  const minor = palace.minor_stars.map(s => star(s, false));
  return [...(major.length ? major : ['無主星']), ...minor].join('＋');
}

/** 宮名加「宮」字（命宮本來就有）。 */
export const palaceWord = name => name.endsWith('宮') ? name : name + '宮';

const palaceAt = (chart, branch) => chart.palaces.find(p => p.branch === branch);
const palaceNamed = (chart, name) => chart.palaces.find(p => p.name === name);

/** 某顆星（主星或輔星）在這張盤的哪一宮；找不到回傳 null。 */
export function palaceOfStar(chart, star) {
  return chart.palaces.find(p => [...p.major_stars, ...p.minor_stars].some(s => s.name === star)) || null;
}

// 候選時辰的白話（時辰不明時給家人挑時辰用，不送給 Claude）：命宮主星的個性關鍵字、身宮所在宮代表的一生重心。
const TRAITS = {
  紫微: '有主見、愛面子', 天機: '聰明、想很多', 太陽: '熱心、外向', 武曲: '果斷、重錢', 天同: '隨和、愛享福', 廉貞: '好強、有原則', 天府: '穩重、會存錢',
  太陰: '細膩、顧家', 貪狼: '多才、愛熱鬧', 巨門: '口才好、挑剔', 天相: '熱心公道、重門面', 天梁: '愛照顧人、愛說教', 七殺: '衝、獨立', 破軍: '敢變、不守舊',
};
// 身宮只會落在這六宮（由時辰決定）
const FOCUS = { 命宮: '個性一輩子不太變', 福德: '重心情、享受', 官祿: '重工作', 遷移: '常往外跑', 財帛: '重錢', 夫妻: '以另一半為重' };

/** 一張盤的命宮與身宮白話：stars 主星（命宮沒有主星時是對宮的，borrowed 為 true）、traits 個性關鍵字、shen 身宮所在宮、focus 一生重心。 */
export function hourSketch(chart) {
  const C = chart.chart, ming = palaceAt(C, C.ming_gong.branch);
  const borrowed = !ming.major_stars.length;
  const stars = (borrowed ? palaceAt(C, BRANCHES[(idx(ming.branch) + 6) % 12]) : ming).major_stars.map(s => s.name);
  const shen = palaceAt(C, C.shen_gong.branch).name;
  return { stars: stars.join(''), borrowed, traits: stars.map(s => TRAITS[s]).join('、'), shen, focus: FOCUS[shen] };
}

// 推定時辰時和家人比對用的白話（不送給 Claude），照合盤看法 2、4：
// 對方的命宮落在自己盤的哪一宮，對方就牽動自己那一宮的事；命宮地支三合、六合合拍，六沖互補也互衝，六害容易誤會。
const LINK = {
  命宮: '像{}的知己', 兄弟: '像{}的手足', 夫妻: '牽動{}的感情', 子女: '像{}的小孩', 財帛: '牽動{}的金錢觀', 疾厄: '牽動{}的身心',
  遷移: '牽動{}在外的事', 交友: '像{}的朋友', 官祿: '牽動{}的工作', 田宅: '牽動{}的家', 福德: '牽動{}的心情', 父母: '像{}的長輩',
};
const MESH = { 三合: '合拍', 六合: '合拍', 六沖: '互補也互衝', 六害: '容易誤會' };

/**
 * id 這位家人和每位有命盤的家人，一人一筆 { id, name, text, detail }：text 是白話（self 是稱呼他的代名詞，另一位叫「對方」），
 * detail 是兩邊的命宮落點、星曜與命宮地支。兩人命宮同一宮時互相落在命宮，只寫個性很像。
 */
export function hourLinks(facts, id, self) {
  return facts.pairs.filter(p => (p.a === id || p.b === id) && p.aSeesB && p.bSeesA).map(pair => {
    const first = pair.a === id, other = first ? pair.b : pair.a, name = facts.people.find(p => p.id === other).name;
    const inTheirs = (first ? pair.bSeesA : pair.aSeesB).otherMing, inMine = (first ? pair.aSeesB : pair.bSeesA).otherMing;
    const [x, y] = pair.mingBranches.split('－');
    const mesh = pair.branchRelation.map(r => MESH[r]).filter(Boolean).join('、');
    const text = pair.branchRelation.includes('同宮') ? '命宮同一宮，個性很像'
      : `${self}${LINK[inTheirs.palace].replace('{}', '對方')}，對方${LINK[inMine.palace].replace('{}', self)}${mesh ? '；' + mesh : ''}`;
    const detail = [`${self}的命宮落在${name}的${palaceWord(inTheirs.palace)}：${inTheirs.stars}`, `${name}的命宮落在${self}的${palaceWord(inMine.palace)}：${inMine.stars}`,
      `命宮地支 ${first ? `${x}－${y}` : `${y}－${x}`}${pair.branchRelation.length ? ' ' + pair.branchRelation.join('、') : ''}`].join('；');
    return { id: other, name, text, detail };
  });
}

/** 兩個地支的關係：同宮、三合、六合、六沖、六害；都不是回傳空陣列。 */
export function branchRelation(a, b) {
  const i = idx(a), j = idx(b);
  if (i === j) return ['同宮'];
  const found = [];
  if ((i - j + 12) % 4 === 0) found.push('三合');
  if ((i + j) % 12 === 1) found.push('六合');
  if ((i - j + 12) % 12 === 6) found.push('六沖');
  if ((i + j) % 12 === 7) found.push('六害');
  return found;
}

/** 兩位家人的關係（依各自和本人的關係推算）：kind 是夫妻／親子／手足／祖孫／姻親／其他，label 是畫面上的稱呼。 */
export function pairKind(a, b) {
  const is = ([x, y]) => a.relation === x && b.relation === y ? [a, b] : b.relation === x && a.relation === y ? [b, a] : null;
  if (is(['本人', '配偶']) || is(['父母', '父母']) || is(['配偶父母', '配偶父母'])) return { kind: '夫妻', label: '夫妻' };
  for (const rule of PARENT_CHILD) {
    const found = is(rule);
    if (found) {
      const [parent, child] = found;
      return { kind: '親子', label: PARENT_LABEL[parent.gender] + CHILD_LABEL[child.gender], parent: parent.id, child: child.id };
    }
  }
  if (SIBLINGS.some(is)) {
    const [first, second] = (a.date + (a.time || '')) <= (b.date + (b.time || '')) ? [a, b] : [b, a];
    const label = first.gender === second.gender ? (first.gender === '男' ? '兄弟' : '姊妹') : (first.gender === '女' ? '姊弟' : '兄妹');
    return { kind: '手足', label };
  }
  if (is(['父母', '子女']) || is(['配偶父母', '子女'])) return { kind: '祖孫', label: '祖孫' };
  if (IN_LAWS.some(is)) return { kind: '姻親', label: '姻親' };
  return { kind: '其他', label: '家人' };
}

/** A 盤上代表 B 的宮位；沒有專屬宮位的關係回傳 null。 */
function relationPalaceName(kind, self, other) {
  if (kind.kind === '夫妻') return '夫妻';
  if (kind.kind === '手足') return '兄弟';
  if (kind.kind === '親子') return kind.parent === self.id ? '子女' : '父母';
  return null;
}

const sihuaList = (items, chartForPalace) => items.map(h => {
  const palace = chartForPalace ? palaceOfStar(chartForPalace, h.star) : null;
  return { type: short(h.type), star: h.star, palace: chartForPalace ? palace?.name ?? null : h.palace };
});

/**
 * A 看 B：B 在 A 盤上的關係宮、命宮與身宮落點、B 的生年四化落在 A 盤哪一宮。
 * B 不知道時辰時沒有命宮與身宮，改看 B 的生年地支在 A 盤上的那一宮（太歲入卦）。
 */
function view(self, other, kind) {
  const A = self.chart.chart, B = other.chart.chart;
  const relName = relationPalaceName(kind, self, other);
  const rel = relName ? palaceNamed(A, relName) : null;
  const relationPalace = rel ? { name: rel.name, stars: describePalace(rel) } : null;
  if (!knowsHour(other)) {
    const branch = other.chart.calendar.year_ganzhi[1], at = palaceAt(A, branch);
    return { relationPalace, otherYear: { branch, palace: at.name, stars: describePalace(at) }, otherSihua: sihuaList(B.year_sihua, A) };
  }
  const ming = palaceAt(A, B.ming_gong.branch), shen = palaceAt(A, B.shen_gong.branch);
  return {
    relationPalace,
    otherMing: { palace: ming.name, stars: describePalace(ming) },
    otherShen: { palace: shen.name, stars: describePalace(shen) },
    otherSihua: sihuaList(B.year_sihua, A),
  };
}

const ganzhiYear = year => STEMS[(year - 4) % 10] + BRANCHES[(year - 4) % 12];

/* ---------- 流月 ---------- */

const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`;
const dayNumber = text => Date.parse(text + 'T00:00:00Z') / 864e5;

/** 農曆 year 年 month 月（leap 為閏月）day 日是國曆哪一天（'YYYY-MM-DD'）；沒有這個閏月時丟錯。 */
export function solarOf(year, month, day = 1, leap = false) {
  return buildOutput({ calendar_type: 'lunar', birth_time: { year, month, day, hour: 12, minute: 0, is_leap_month: leap }, gender: '男' })
    .normalized_input.civil_solar_datetime.slice(0, 10);
}

/** 國曆日期在哪一個流月（key 例如 '2026-11'）：閏月照排盤的規則，十五日以前算本月，十六日起算下個月。 */
export function monthKeyOn(dateText) {
  const [year, month, day] = dateText.split('-').map(Number);
  const cal = buildOutput({ calendar_type: 'solar', birth_time: { year, month, day, hour: 12, minute: 0 }, gender: '男' }).calendar;
  const m = cal.is_leap_month && cal.lunar_day > 15 ? cal.lunar_month + 1 : cal.lunar_month;
  return m > 12 ? monthKey(cal.lunar_year + 1, 1) : monthKey(cal.lunar_year, m);
}

/**
 * 天干的四化星（祿權科忌）。排盤引擎只算年干的四化（流年四化），所以借同天干的年份取出；流月用月干查這張表。
 * 回傳 [{ type: '祿', star }…]。
 */
const stemStars = {};
function sihuaOfStem(stem) {
  return stemStars[stem] ||= toTraditional(buildOutput({
    calendar_type: 'solar', birth_time: { year: 2000, month: 6, day: 1, hour: 12, minute: 0 }, gender: '男', query_year: 2024 + STEMS.indexOf(stem),
  }).horoscope.yearly.sihua).map(h => ({ type: short(h.type), star: h.star }));
}

/**
 * 農曆 year 年的 12 個流月：key、name（丙午年十一月）、ganzhi（月干支，年干五虎遁起正月）、start（這個流月開始的國曆日期）、
 * sihua（月干四化：{ 祿: 星, 權: 星, 科: 星, 忌: 星 }）。前一個月有閏月時，閏月十六日起就算這個月（start 提早）。
 */
function lunarMonths(year) {
  const starts = [solarOf(year - 1, 12), ...MONTH_NAMES.map((_, i) => solarOf(year, i + 1))];
  const first = (STEMS.indexOf(ganzhiYear(year)[0]) % 5) * 2 + 2;
  return MONTH_NAMES.map((name, i) => {
    const gap = dayNumber(starts[i + 1]) - dayNumber(starts[i]) > 31; // 前一個月後面有閏月
    const start = !gap ? starts[i + 1] : i ? solarOf(year, i, 16, true) : solarOf(year - 1, 12, 16, true);
    const stem = STEMS[(first + i) % 10];
    return { key: monthKey(year, i + 1), name: ganzhiYear(year) + '年' + name, ganzhi: stem + BRANCHES[(i + 2) % 12], start,
      sihua: Object.fromEntries(sihuaOfStem(stem).map(h => [h.type, h.star])) };
  });
}

/**
 * 一個人的流月（斗君）：從流年地支那一宮起正月，逆數到生月，再從那一宮起子時、順數到生時，就是這一年正月的流月命宮，之後每月順移一宮。
 * 回傳 [{ key, ming（流月命宮落在本命哪一宮）, sihua（這個月的祿權科忌落在本命哪一宮：{ 祿: 宮, … }）}]。
 */
function personMonths(out, months) {
  const C = out.chart, birthMonth = out.calendar.chart_month, hour = idx(out.calendar.hour_branch[0]);
  return months.map(month => {
    const [year, m] = month.key.split('-').map(Number);
    const first = idx(ganzhiYear(year)[1]) - (birthMonth - 1) + hour;
    return {
      key: month.key, ming: palaceAt(C, BRANCHES[(first + m - 1 + 24) % 12]).name,
      sihua: Object.fromEntries(Object.entries(month.sihua).map(([type, star]) => [type, palaceOfStar(C, star)?.name ?? null])),
    };
  });
}

/* ---------- 個人 ---------- */

// 個人大項：每項看本命盤的一宮。實歲滿 18 看事業工作、感情、財運、健康、人際、家庭、心情、出外，未滿看學業、人際、健康、家庭、心情、出外。
export const AREAS = {
  career: { name: '事業工作', palace: '官祿' },
  love: { name: '感情', palace: '夫妻' },
  money: { name: '財運', palace: '財帛' },
  health: { name: '健康', palace: '疾厄' },
  study: { name: '學業', palace: '官祿' },
  social: { name: '人際', palace: '交友' },
  home: { name: '家庭', palace: '田宅' },
  mood: { name: '心情', palace: '福德' },
  travel: { name: '出外', palace: '遷移' },
};
export const ADULT_AGE = 18;
const ADULT_AREAS = ['career', 'love', 'money', 'health', 'social', 'home', 'mood', 'travel'];
const CHILD_AREAS = ['study', 'social', 'health', 'home', 'mood', 'travel'];

/** 實歲：today（'YYYY-MM-DD'）時滿幾歲。 */
export function realAge(date, today) {
  const [y, m, d] = date.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

/**
 * 一個大項的盤面依據：那一宮的星曜（無主星時借對宮）、落進這一宮的四化（生年、現行大限、下個大限、今年起每年的流年；
 * 流年的 source 是西元年），以及大限或哪一年的流年命宮走到這一宮；學業另外列文昌、文曲在哪一宮。
 */
function areaFacts(key, C, { yearSihua, decade, nextDecade, years }) {
  const { name, palace: palaceName } = AREAS[key];
  const palace = palaceNamed(C, palaceName);
  const sources = [['生年', yearSihua], ['大限', decade?.sihua || []], ['下個大限', nextDecade?.sihua || []], ...years.map(y => [String(y.year), y.sihua])];
  return {
    key, name, palace: palaceName, stars: describePalace(palace),
    borrowed: palace.major_stars.length ? null : describePalace(palaceAt(C, BRANCHES[(idx(palace.branch) + 6) % 12])),
    sihua: sources.flatMap(([source, items]) => items.filter(h => h.palace === palaceName).map(h => ({ source, type: h.type, star: h.star }))),
    here: [['大限', decade?.palace], ['下個大限', nextDecade?.palace], ...years.map(y => [String(y.year), y.ming])].filter(([, at]) => at === palaceName).map(([when]) => when),
    ...(key === 'study' ? { scholars: ['文昌', '文曲'].map(star => ({ star, palace: palaceOfStar(C, star)?.name ?? null })) } : {}),
  };
}

/**
 * 一個人的重點：命宮、身宮、五行局、生年四化、現行大限（這幾年會換限時另列下個大限）、今年起 SPAN 年的流年、
 * 今年與明年的流月、個人大項。charts 是 { [year]: 轉成繁體的 buildOutput }，要有今年起 SPAN 年；months 是 lunarMonths 的結果。
 */
export function personFacts(member, charts, year, today, months) {
  const now = charts[year];
  const C = now.chart;
  const lunarBirth = now.calendar.lunar_year;
  if (!knowsHour(member)) return {
    id: member.id, name: member.name, relation: member.relation, gender: member.gender, noHour: true,
    birth: member.date.split('-').map(Number).join('/') + ' 時辰不明',
    lunar: now.calendar.lunar_text, age: year - lunarBirth + 1, yearGanzhi: now.calendar.year_ganzhi,
    yearSihua: C.year_sihua.map(h => ({ type: short(h.type), star: h.star })),
    warnings: now.warnings,
  };
  const ming = palaceAt(C, C.ming_gong.branch), shen = palaceAt(C, C.shen_gong.branch);
  const span = Array.from({ length: SPAN }, (_, i) => charts[year + i]);
  const decadeFacts = d => d && {
    palace: d.natal_palace, stars: describePalace(palaceAt(C, d.branch)), ganzhi: d.ganzhi,
    ages: `${d.start_age}–${d.end_age}`, years: `${lunarBirth + d.start_age - 1}–${lunarBirth + d.end_age - 1}`,
    sihua: sihuaList(d.sihua),
  };
  const decade = now.horoscope.decadal;
  // 這幾年裡第一個和現行大限不同的大限（還沒起運的孩子就是第一個大限）
  const later = span.map(out => out.horoscope.decadal).find(d => d && d.branch !== decade?.branch);
  const yearFacts = out => ({
    year: out.horoscope.query_lunar_year,
    ganzhi: out.horoscope.yearly.ganzhi,
    age: out.horoscope.nominal_age,
    ming: out.horoscope.yearly.ming_on_natal_palace,
    sihua: sihuaList(out.horoscope.yearly.sihua),
  });
  const corrected = correctedTime(member);
  const facts = {
    id: member.id, name: member.name, relation: member.relation, gender: member.gender,
    // 23–24 點的子時（late）寫出時段：盤上的農曆日期是隔天
    birth: member.date.split('-').map(Number).join('/') + ' ' + (corrected ? corrected.text + '（那時台灣的鐘快一小時）' : member.time
      || (member.late ? '23–24 點（子時）' : member.branch + '時') + (member.guess ? '（推定）' : '')),
    lunar: now.calendar.lunar_text + ' ' + now.calendar.hour_branch,
    age: year - lunarBirth + 1,
    adult: realAge(member.date, today) >= ADULT_AGE,
    ming: { branch: C.ming_gong.branch, stars: describePalace(ming), borrowed: ming.major_stars.length ? null : describePalace(palaceAt(C, BRANCHES[(idx(C.ming_gong.branch) + 6) % 12])) },
    shen: { palace: shen.name, stars: describePalace(shen) },
    ju: C.wuxing_ju.name, mingZhu: C.ming_zhu, shenZhu: C.shen_zhu,
    yearSihua: sihuaList(C.year_sihua),
    decade: decadeFacts(decade),
    ...(later ? { nextDecade: decadeFacts(later) } : {}),
    years: span.map(yearFacts),
    months: personMonths(now, months),
    warnings: now.warnings,
  };
  facts.areas = (facts.adult ? ADULT_AREAS : CHILD_AREAS).map(key => areaFacts(key, C, facts));
  return facts;
}

/**
 * 全家的盤面依據。members 是家人資料（id、name、relation、gender、date、time 或 branch），
 * charts 是 { [id]: { [year]: family.js 的 memberChart } }（今年起 SPAN 年），year 是今年的流年（西元，以農曆年算），
 * today（'YYYY-MM-DD'）決定誰滿 18 歲、看哪幾個大項。years 是今年起 SPAN 年的干支，months 是今年與明年的流月。
 * 有人不知道時辰的組合帶 noHour（那些人的 id），只有從知道時辰那一方看的依據，另一方是 null。
 */
export function familyFacts(members, charts, year, today) {
  const months = Array.from({ length: MONTH_YEARS }, (_, i) => lunarMonths(year + i)).flat();
  const people = members.map(m => ({ ...m, chart: charts[m.id][year] }));
  const pairs = [];
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      const a = people[i], b = people[j];
      const kind = pairKind(a, b);
      const A = a.chart.chart, B = b.chart.chart;
      const head = { a: a.id, b: b.id, kind: kind.kind, label: kind.label, ...(kind.parent ? { parent: kind.parent } : {}) };
      const sameYearStem = a.chart.calendar.year_ganzhi[0] === b.chart.calendar.year_ganzhi[0];
      if (!knowsHour(a) || !knowsHour(b)) {
        pairs.push({ ...head, noHour: [a, b].filter(m => !knowsHour(m)).map(m => m.id), sameYearStem,
          aSeesB: knowsHour(a) ? view(a, b, kind) : null, bSeesA: knowsHour(b) ? view(b, a, kind) : null });
        continue;
      }
      pairs.push({
        ...head,
        mingBranches: `${A.ming_gong.branch}－${B.ming_gong.branch}`,
        branchRelation: branchRelation(A.ming_gong.branch, B.ming_gong.branch),
        sameYearStem,
        sameLayout: A.star_index['紫微'] === B.star_index['紫微'],
        aSeesB: view(a, b, kind),
        bSeesA: view(b, a, kind),
      });
    }
  }
  return {
    year, years: Array.from({ length: SPAN }, (_, i) => ({ year: year + i, ganzhi: ganzhiYear(year + i) })), months,
    people: members.map(m => personFacts(m, charts[m.id], year, today, months)),
    pairs,
  };
}
