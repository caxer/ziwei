// 紫微斗數排盤引擎：逐條移植 ziwei-doushu skill 的 scripts/ziwei_cli.py（build_output）。
// buildOutput 的結果（欄位、簡體字串、錯誤訊息）與 Python 版逐字相同，由 test/engine-vs-python.mjs 對照 Python 驗證；
// 畫面要顯示繁體時再用 toTraditional 轉。瀏覽器與 Node 都能直接載入，除了曆法表不依賴任何東西。
// 曆法表 lunar-data.js 由 scripts/build-lunar-data.py 從 lunar_python 產生，只涵蓋農曆 1900–2100 年，超出就丟 RangeError。
import { FIRST_LUNAR_YEAR, LAST_LUNAR_YEAR, LUNAR_YEARS } from './lunar-data.js?v=a20b8716a9851fa2';

// ───────────── ziwei_cli.py 的常數（字串照抄，不可改成繁體） ─────────────

const DEFAULT_RULESET = 'ziwei-sanhe-v1';
const STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
// 地支序號即命盤宮位序號：子=0 … 亥=11；序號遞增為順時針
const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const YIN = 2; // 寅宮
const PALACE_NAMES = ['命宫', '兄弟', '夫妻', '子女', '财帛', '疾厄', '迁移', '交友', '官禄', '田宅', '福德', '父母'];
const STEM_NUMBER = { 甲: 1, 乙: 1, 丙: 2, 丁: 2, 戊: 3, 己: 3, 庚: 4, 辛: 4, 壬: 5, 癸: 5 };
const BRANCH_NUMBER = { 子: 1, 午: 1, 丑: 1, 未: 1, 寅: 2, 申: 2, 卯: 2, 酉: 2, 辰: 3, 戌: 3, 巳: 3, 亥: 3 };
const JU_BY_REMAINDER = { 1: ['木三局', 3], 2: ['金四局', 4], 3: ['水二局', 2], 4: ['火六局', 6], 5: ['土五局', 5] };
const YIN_STEM_BY_YEAR_STEM = { 甲: '丙', 己: '丙', 乙: '戊', 庚: '戊', 丙: '庚', 辛: '庚', 丁: '壬', 壬: '壬', 戊: '甲', 癸: '甲' };
const ZIWEI_GROUP_OFFSETS = [['紫微', 0], ['天机', -1], ['太阳', -3], ['武曲', -4], ['天同', -5], ['廉贞', -8]];
const TIANFU_GROUP_OFFSETS = [
  ['天府', 0], ['太阴', 1], ['贪狼', 2], ['巨门', 3],
  ['天相', 4], ['天梁', 5], ['七杀', 6], ['破军', 10],
];
const MAJOR_STARS = [...ZIWEI_GROUP_OFFSETS, ...TIANFU_GROUP_OFFSETS].map(([name]) => name);
const KUI_YUE = {
  甲: ['丑', '未'], 戊: ['丑', '未'], 庚: ['丑', '未'],
  乙: ['子', '申'], 己: ['子', '申'],
  丙: ['亥', '酉'], 丁: ['亥', '酉'],
  辛: ['午', '寅'],
  壬: ['卯', '巳'], 癸: ['卯', '巳'],
};
const LUCUN = { 甲: '寅', 乙: '卯', 丙: '巳', 戊: '巳', 丁: '午', 己: '午', 庚: '申', 辛: '酉', 壬: '亥', 癸: '子' };
const SANHE_GROUP = {
  寅: '寅午戌', 午: '寅午戌', 戌: '寅午戌',
  申: '申子辰', 子: '申子辰', 辰: '申子辰',
  巳: '巳酉丑', 酉: '巳酉丑', 丑: '巳酉丑',
  亥: '亥卯未', 卯: '亥卯未', 未: '亥卯未',
};
const HUO_START = { 寅午戌: '丑', 申子辰: '寅', 巳酉丑: '卯', 亥卯未: '酉' };
const LING_START = { 寅午戌: '卯', 申子辰: '戌', 巳酉丑: '戌', 亥卯未: '戌' };
const TIANMA = { 寅午戌: '申', 申子辰: '寅', 巳酉丑: '亥', 亥卯未: '巳' };
const SIHUA_TYPES = ['化禄', '化权', '化科', '化忌'];
const SIHUA = {
  甲: ['廉贞', '破军', '武曲', '太阳'],
  乙: ['天机', '天梁', '紫微', '太阴'],
  丙: ['天同', '天机', '文昌', '廉贞'],
  丁: ['太阴', '天同', '天机', '巨门'],
  戊: ['贪狼', '太阴', '右弼', '天机'],
  己: ['武曲', '贪狼', '天梁', '文曲'],
  庚: ['太阳', '武曲', '太阴', '天同'],
  辛: ['巨门', '太阳', '文曲', '文昌'],
  壬: ['天梁', '紫微', '左辅', '武曲'],
  癸: ['破军', '巨门', '太阴', '贪狼'],
};
// 十四主星廟旺利平陷，列序 子→亥
const BRIGHTNESS = Object.fromEntries(Object.entries({
  紫微: '平 庙 旺 旺 得地 旺 庙 庙 旺 旺 得地 旺',
  天机: '庙 落陷 得地 旺 利 平 庙 落陷 得地 旺 利 平',
  太阳: '落陷 不得地 旺 庙 旺 旺 旺 得地 得地 平 不得地 落陷',
  武曲: '旺 庙 得地 利 庙 平 旺 庙 得地 利 庙 平',
  天同: '旺 不得地 利 平 平 庙 落陷 不得地 旺 平 平 庙',
  廉贞: '平 利 庙 平 利 落陷 平 利 庙 平 利 落陷',
  天府: '庙 庙 庙 得地 庙 得地 旺 庙 得地 旺 庙 得地',
  太阴: '庙 庙 旺 落陷 落陷 落陷 不得地 不得地 利 旺 旺 庙',
  贪狼: '旺 庙 平 利 庙 落陷 旺 庙 平 利 庙 落陷',
  巨门: '旺 不得地 庙 庙 落陷 旺 旺 不得地 庙 庙 落陷 旺',
  天相: '庙 庙 庙 落陷 得地 得地 庙 得地 庙 落陷 得地 得地',
  天梁: '庙 旺 庙 庙 庙 落陷 庙 旺 落陷 得地 庙 落陷',
  七杀: '旺 庙 庙 旺 庙 平 旺 庙 庙 旺 庙 平',
  破军: '庙 旺 得地 落陷 旺 平 庙 旺 得地 落陷 旺 平',
}).map(([star, row]) => [star, row.split(' ')]));
// 命主按命宮地支、身主按年支
const MING_ZHU = ['贪狼', '巨门', '禄存', '文曲', '廉贞', '武曲', '破军', '武曲', '廉贞', '文曲', '禄存', '巨门'];
const SHEN_ZHU = ['火星', '天相', '天梁', '天同', '文昌', '天机', '火星', '天相', '天梁', '天同', '文昌', '天机'];
// 紫微同宮組合只可能出現的宮位（順序同 Python dict，影響 ziwei_partner 取第一個）
const ZIWEI_PAIR_BRANCHES = [['天府', ['寅', '申']], ['贪狼', ['卯', '酉']], ['天相', ['辰', '戌']], ['七杀', ['巳', '亥']], ['破军', ['丑', '未']]];

const DEFAULT_LEAP_MONTH_RULE = 'split_15';
// 用 Map 而不是物件：避免 "toString"、"constructor" 這類原型屬性被當成合法值
const LEAP_MONTH_RULES = new Map([
  ['current', '闰月整月按本月'],
  ['next', '闰月整月按下月'],
  ['split_15', '闰月十五日及以前按本月，十六日起按下月'],
]);
const LATE_ZI_RULES = new Map([
  ['next_day', '23:00 起视为次日子时，农历日期按次日计算（calculation.md 默认口径）'],
  ['same_day', '23:00 起取子时，但农历日期仍按当天（沿用用户既定口径时使用）'],
]);
const GENDER_ALIASES = new Map([['男', '男'], ['male', '男'], ['m', '男'], ['女', '女'], ['female', '女'], ['f', '女']]);

const MISSING_TIME = '缺少出生时间：紫微排盘需要出生时辰，请先向用户确认';
const NEAR_BOUNDARY_WARNING = '出生时间距时辰交界不足 15 分钟，时辰有误差时盘面会整体改变，建议按相邻两个时辰各排一盘对照。';
const ROLLOVER_WARNING = '出生于 23 点后，已按次日子时排盘（农历日期取次日）；若用户既定口径不换日，请改用 late_zi_rule=same_day 重排。';

// lunar_python 的 LunarUtil.MONTH、LunarUtil.DAY（lunar_text 用）
const LUNAR_MONTH_NAMES = ['', '正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
const LUNAR_DAY_NAMES = [
  '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

// ───────────── 西曆日序（1970-01-01 = 0；純整數運算，不經 Date，不受時區影響） ─────────────

function daysFromCivil(year, month, day) {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}

function civilFromDays(days) {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day: doy - Math.floor((153 * mp + 2) / 5) + 1 };
}

const pad = (n, width) => String(n).padStart(width, '0');

/** Python date.isoformat()。 */
function isoDate(days) {
  const { year, month, day } = civilFromDays(days);
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function daysInMonth(year, month) {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

// ───────────── 農曆表（lunar-data.js 的位元格式見該檔開頭） ─────────────

const LUNAR = (() => {
  const years = LUNAR_YEARS.map((word, i) => {
    const year = FIRST_LUNAR_YEAR + i;
    const leap = (word >> 13) & 0xf;
    let start = daysFromCivil(year, 1, 1) + ((word >> 17) & 0x3f);
    const months = [];
    for (let m = 1; m <= 12; m++) {
      for (const number of m === leap ? [m, -m] : [m]) {
        const days = (word >> months.length) & 1 ? 30 : 29;
        months.push({ number, days, start });
        start += days;
      }
    }
    return { year, leap, months, start: months[0].start, end: start };
  });
  years.forEach((y, i) => {
    if (i > 0 && years[i - 1].end !== y.start) throw new Error(`lunar-data.js 損毀：農曆 ${y.year} 年與前一年不連續`);
  });
  return { years, start: years[0].start, end: years[years.length - 1].end };
})();

/** 可排盤的日期範圍（排盤日：23 點後換日的話是隔天）。 */
export const SUPPORTED_RANGE = Object.freeze({
  firstLunarYear: FIRST_LUNAR_YEAR,
  lastLunarYear: LAST_LUNAR_YEAR,
  firstSolarDate: isoDate(LUNAR.start),
  lastSolarDate: isoDate(LUNAR.end - 1),
});

function outOfRange() {
  const r = SUPPORTED_RANGE;
  return new RangeError(`日期超出可排盤範圍：只支援農曆 ${r.firstLunarYear}–${r.lastLunarYear} 年（西曆 ${r.firstSolarDate} 至 ${r.lastSolarDate}）`);
}

function lunarYearData(year) {
  if (!(year >= FIRST_LUNAR_YEAR && year <= LAST_LUNAR_YEAR)) throw outOfRange();
  return LUNAR.years[year - FIRST_LUNAR_YEAR];
}

/** Solar.fromYmd(...).getLunar() 的年、月（閏月為負）、日。 */
function solarToLunar(days) {
  if (!(days >= LUNAR.start && days < LUNAR.end)) throw outOfRange();
  let i = civilFromDays(days).year - FIRST_LUNAR_YEAR;
  if (i >= LUNAR.years.length || days < LUNAR.years[i].start) i -= 1;
  const y = LUNAR.years[i];
  const m = y.months.find(x => days < x.start + x.days);
  return { year: y.year, month: m.number, day: days - m.start + 1 };
}

/** ziwei_cli.lunar_to_solar_date，錯誤訊息照 ziwei_cli 與 lunar_python（Lunar.__init__）。 */
function lunarToSolarDays(year, month, day, isLeap) {
  const y = lunarYearData(year);
  if (isLeap && y.leap !== month) throw new Error(`农历 ${year} 年没有闰${month}月`);
  const number = isLeap ? -month : month;
  const m = y.months.find(x => x.number === number);
  if (!m) throw new Error(`wrong lunar year ${year}  month ${number}`);
  if (day < 1) throw new Error('lunar day must bigger than 0');
  if (day > m.days) throw new Error(`only ${m.days} days in lunar year ${year} month ${number}`);
  return m.start + day - 1;
}

// ───────────── Python 語意（payload 可能來自任意 JSON，行為與錯誤訊息照 CPython 3.13） ─────────────

const isDict = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => Object.hasOwn(obj, key) && obj[key] !== undefined;
/** dict.get(key, default)；JS 的 undefined 視同沒有這個鍵。 */
const get = (obj, key, fallback = null) => (has(obj, key) ? obj[key] : fallback);
const pyMod = (a, n) => ((a % n) + n) % n;

function pyTypeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (typeof v === 'string') return 'str';
  return Array.isArray(v) ? 'list' : 'dict';
}

function pyTruthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === 'number') return v !== 0; // NaN 在 Python 是 True
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.values(v).some(x => x !== undefined);
  return true;
}

const pyOr = (v, fallback) => (pyTruthy(v) ? v : fallback);

// str.isspace() 為真的字元（str.strip()、str.split() 用的就是這組）
const PY_SPACE = '\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const PY_SPACE_RE = new RegExp(`[${PY_SPACE}]`);
const PY_STRIP_RE = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, 'g');
const PY_SPLIT_RE = new RegExp(`[${PY_SPACE}]+`);
const pyStrip = s => s.replace(PY_STRIP_RE, '');
const pySplit = s => pyStrip(s).split(PY_SPLIT_RE).filter(Boolean);

const UNPRINTABLE_RE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;

/** repr(str)。 */
function pyStrRepr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += '\\' + ch;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (cp < 0x20 || cp === 0x7f) out += '\\x' + pad(cp.toString(16), 2);
    else if (cp < 0x7f || !UNPRINTABLE_RE.test(ch)) out += ch;
    else if (cp <= 0xff) out += '\\x' + pad(cp.toString(16), 2);
    else if (cp <= 0xffff) out += '\\u' + pad(cp.toString(16), 4);
    else out += '\\U' + pad(cp.toString(16), 8);
  }
  return out + quote;
}

/** 非整數的 repr(float)：最短可還原的位數，指數 < -4 或 >= 16 才用科學記號。 */
function pyFloatRepr(x) {
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x > 0 ? 'inf' : '-inf';
  const [mantissa, expText] = x.toExponential().split('e');
  const exp = Number(expText);
  const sign = x < 0 ? '-' : '';
  const digits = mantissa.replace('-', '').replace('.', '');
  if (exp < -4 || exp >= 16) {
    const m = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    return `${sign}${m}e${exp < 0 ? '-' : '+'}${pad(Math.abs(exp), 2)}`;
  }
  if (exp < 0) return `${sign}0.${'0'.repeat(-exp - 1)}${digits}`;
  return `${sign}${digits.slice(0, exp + 1)}.${digits.slice(exp + 1)}`;
}

/**
 * repr()。JSON 解析後分不出 2 與 2.0，整數值一律當 int；String(n) 的寫法正好與 JSON.stringify 相同，
 * 所以從 JS 物件序列化給 Python 的數字兩邊印法一致（超過 2^53 的整數字面值 JS 本來就無法保留）。
 */
function pyRepr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : pyFloatRepr(v);
  if (typeof v === 'string') return pyStrRepr(v);
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  return `{${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${pyStrRepr(k)}: ${pyRepr(x)}`).join(', ')}}`;
}

const pyStr = v => (typeof v === 'string' ? v : pyRepr(v));

/** Unicode 十進位數字（Nd）的值；Nd 一定是 0–9 連續成組排列。不是數字回傳 -1。 */
function decimalValue(ch) {
  if (!/\p{Nd}/u.test(ch)) return -1;
  const cp = ch.codePointAt(0);
  let start = cp;
  while (/\p{Nd}/u.test(String.fromCodePoint(start - 1))) start -= 1;
  return (cp - start) % 10;
}

/** int(value)：字串照 Python 規則（前後空白、正負號、底線分隔、全形等 Unicode 數字）。 */
function pyInt(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') {
    if (Number.isNaN(v)) throw new Error('cannot convert float NaN to integer');
    if (!Number.isFinite(v)) throw new Error('cannot convert float infinity to integer');
    return Math.trunc(v) + 0; // + 0 把 -0 變成 0
  }
  if (typeof v !== 'string') {
    throw new TypeError(`int() argument must be a string, a bytes-like object or a real number, not '${pyTypeName(v)}'`);
  }
  // 同 CPython：ASCII 原樣保留（所以 \x1c–\x1f 不算空白），其餘的空白換成空格、Unicode 數字換成 0–9
  let ascii = '';
  for (const ch of v) {
    if (ch.codePointAt(0) < 0x7f) ascii += ch;
    else if (PY_SPACE_RE.test(ch)) ascii += ' ';
    else {
      const digit = decimalValue(ch);
      ascii += digit >= 0 ? digit : '?';
    }
  }
  const match = /^[ \t\n\v\f\r]*([+-]?)(\d(?:_?\d)*)[ \t\n\v\f\r]*$/.exec(ascii);
  if (!match) throw new Error(`invalid literal for int() with base 10: ${[...pyStrRepr(v)].slice(0, 200).join('')}`);
  const n = Number(match[2].replaceAll('_', ''));
  return match[1] === '-' ? 0 - n : n;
}

/** dict[key]：沒有這個鍵時 Python 丟 KeyError，訊息是 repr(key)。 */
function item(obj, key) {
  if (!has(obj, key)) throw new Error(pyStrRepr(key));
  return obj[key];
}

/** datetime.date(year, month, day) 的檢查與訊息（Windows 上 C long 是 32 位元）。 */
function pyDate(year, month, day) {
  for (const n of [year, month, day]) {
    if (!(n >= -2147483648 && n <= 2147483647)) throw new Error('Python int too large to convert to C long');
  }
  if (year < 1 || year > 9999) throw new Error(`year ${year} is out of range`);
  if (month < 1 || month > 12) throw new Error('month must be in 1..12');
  if (day < 1 || day > daysInMonth(year, month)) throw new Error('day is out of range for month');
  return daysFromCivil(year, month, day);
}

/** x in some_dict：list、dict 不可雜湊會丟 TypeError；其他非字串型別一定不在字串鍵的 dict 裡。 */
function pyIn(v, map) {
  if (v !== null && typeof v === 'object') throw new TypeError(`unhashable type: '${pyTypeName(v)}'`);
  return typeof v === 'string' && map.has(v);
}

const sortedKeysText = map => pyRepr([...map.keys()].sort());

function cloneJson(v) {
  if (Array.isArray(v)) return v.map(cloneJson);
  if (isDict(v)) return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, cloneJson(x)]));
  return v;
}

// ───────────── ziwei_cli.py 的函式 ─────────────

const wrap = index => pyMod(index, 12);
const b = name => BRANCHES.indexOf(name);

function parseDatetimeString(value) {
  let normalized = pyStrip(value).replaceAll('T', ' ').replaceAll('/', '-').replaceAll('年', '-').replaceAll('月', '-').replaceAll('日', ' ');
  normalized = normalized.replaceAll('时', ':').replaceAll('點', ':').replaceAll('点', ':').replaceAll('分', '').replaceAll('秒', '');
  const parts = pySplit(normalized);
  if (parts.length === 0) throw new Error('birth_time 不能为空');
  const dateBits = parts[0].split('-').filter(Boolean).map(pyInt);
  if (dateBits.length !== 3) throw new Error('日期格式需为 YYYY-MM-DD');
  if (parts.length < 2) throw new Error(MISSING_TIME);
  const timeBits = parts[1].split(':').filter(Boolean).map(pyInt);
  if (timeBits.length === 0) throw new Error('出生时间格式需为 HH:MM');
  return {
    year: dateBits[0],
    month: dateBits[1],
    day: dateBits[2],
    hour: timeBits[0],
    minute: timeBits.length > 1 ? timeBits[1] : 0,
  };
}

function normalizeInput(payload) {
  if (!isDict(payload)) throw new Error(`'${pyTypeName(payload)}' object has no attribute 'get'`);
  const warnings = [];
  const calendarType = pyStrip(pyStr(pyOr(get(payload, 'calendar_type'), 'solar'))).toLowerCase();
  const rawInput = get(payload, 'birth_time');
  if (rawInput === null || rawInput === '') throw new Error('缺少 birth_time');

  let raw;
  let isLeap;
  if (isDict(rawInput)) {
    if (!has(rawInput, 'hour')) throw new Error(MISSING_TIME);
    raw = {
      year: pyInt(item(rawInput, 'year')),
      month: pyInt(item(rawInput, 'month')),
      day: pyInt(item(rawInput, 'day')),
      hour: pyInt(rawInput.hour),
      minute: pyInt(get(rawInput, 'minute', 0)),
    };
    isLeap = pyTruthy(get(rawInput, 'is_leap_month', false));
  } else {
    raw = parseDatetimeString(pyStr(rawInput));
    isLeap = pyTruthy(get(payload, 'is_leap_month', false));
  }

  if (!(raw.hour >= 0 && raw.hour <= 23 && raw.minute >= 0 && raw.minute <= 59)) {
    throw new Error('出生时间超出范围，小时应为 0-23，分钟 0-59');
  }

  let solarDays;
  if (calendarType === 'solar') solarDays = pyDate(raw.year, raw.month, raw.day);
  else if (calendarType === 'lunar') solarDays = lunarToSolarDays(raw.year, raw.month, raw.day, isLeap);
  else throw new Error(`不支持的 calendar_type: ${calendarType}（只接受 solar 或 lunar）`);

  const genderRaw = pyStrip(pyStr(pyOr(get(payload, 'gender'), ''))).toLowerCase();
  if (!GENDER_ALIASES.has(genderRaw)) throw new Error('缺少或无法识别 gender（男/女）：性别决定大限顺逆，请先向用户确认');

  let leapRule = get(payload, 'leap_month_rule');
  let leapRuleSource = 'explicit';
  if (leapRule === null || leapRule === '') [leapRule, leapRuleSource] = [DEFAULT_LEAP_MONTH_RULE, 'default'];
  if (!pyIn(leapRule, LEAP_MONTH_RULES)) throw new Error(`leap_month_rule 只接受 ${sortedKeysText(LEAP_MONTH_RULES)}`);
  const lateZiRule = pyOr(get(payload, 'late_zi_rule'), 'next_day');
  if (!pyIn(lateZiRule, LATE_ZI_RULES)) throw new Error(`late_zi_rule 只接受 ${sortedKeysText(LATE_ZI_RULES)}`);

  const fromBoundary = pyMod(raw.hour * 60 + raw.minute - 60, 120);
  if (Math.min(fromBoundary, 120 - fromBoundary) <= 15) warnings.push(NEAR_BOUNDARY_WARNING);

  return {
    calendarType,
    solarDays, // 民用西曆日期（未做子時換日）
    hour: raw.hour,
    minute: raw.minute,
    gender: GENDER_ALIASES.get(genderRaw),
    leapMonthRule: leapRule,
    leapMonthRuleSource: leapRuleSource,
    lateZiRule,
    originalInput: rawInput,
    warnings,
  };
}

/** 時辰：23:00-00:59 子，01:00-02:59 丑 … */
const hourBranchIndex = hour => Math.floor((hour + 1) / 2) % 12;

/** 把民用日期換成排盤用的農曆年、月、日與時辰。 */
function resolveCalendar(info) {
  const hourIndex = hourBranchIndex(info.hour);
  let chartDays = info.solarDays;
  let dayRollover = false;
  if (info.hour === 23 && info.lateZiRule === 'next_day') {
    chartDays += 1;
    dayRollover = true;
  }
  const lunar = solarToLunar(chartDays);
  const lunarMonth = Math.abs(lunar.month);
  const isLeap = lunar.month < 0;
  let chartMonth = lunarMonth;
  if (isLeap) {
    const rule = info.leapMonthRule;
    if (rule === 'next' || (rule === 'split_15' && lunar.day > 15)) chartMonth = (lunarMonth % 12) + 1;
  }
  const yearStem = STEMS[pyMod(lunar.year - 4, 10)];
  const yearBranch = BRANCHES[pyMod(lunar.year - 4, 12)];
  return {
    chartSolarDays: chartDays,
    dayRollover,
    lunarYear: lunar.year,
    lunarMonth,
    lunarDay: lunar.day,
    isLeapMonth: isLeap,
    chartMonth,
    yearStem,
    yearBranch,
    hourIndex,
    lunarText: `${yearStem}${yearBranch}年${isLeap ? '闰' : ''}${LUNAR_MONTH_NAMES[lunarMonth]}月${LUNAR_DAY_NAMES[lunar.day]}`,
  };
}

/** 起寅首：寅宮起首干，按寅卯…亥子丑順排。 */
function palaceStem(yearStem, branchIndex) {
  const start = STEMS.indexOf(YIN_STEM_BY_YEAR_STEM[yearStem]);
  return STEMS[(start + wrap(branchIndex - YIN)) % 10];
}

function wuxingJu(stem, branch) {
  let total = STEM_NUMBER[stem] + BRANCH_NUMBER[branch];
  while (total > 5) total -= 5;
  return JU_BY_REMAINDER[total];
}

/** 安紫微星訣：商數從寅起數，不足數奇逆偶順。 */
function ziweiPosition(juNumber, lunarDay) {
  const quotient = Math.ceil(lunarDay / juNumber);
  const shortfall = quotient * juNumber - lunarDay;
  const base = wrap(YIN + quotient - 1);
  if (shortfall === 0) return base;
  return shortfall % 2 === 1 ? wrap(base - shortfall) : wrap(base + shortfall);
}

function placeMajorStars(ziweiIndex) {
  const positions = Object.fromEntries(ZIWEI_GROUP_OFFSETS.map(([name, offset]) => [name, wrap(ziweiIndex + offset)]));
  const tianfuIndex = wrap(4 - ziweiIndex); // 紫微、天府以寅申為軸對稱
  for (const [name, offset] of TIANFU_GROUP_OFFSETS) positions[name] = wrap(tianfuIndex + offset);
  return positions;
}

function placeMinorStars(yearStem, yearBranch, chartMonth, hourIndex) {
  const group = SANHE_GROUP[yearBranch];
  const [kui, yue] = KUI_YUE[yearStem];
  const lucun = b(LUCUN[yearStem]);
  return {
    文昌: wrap(b('戌') - hourIndex),
    文曲: wrap(b('辰') + hourIndex),
    左辅: wrap(b('辰') + chartMonth - 1),
    右弼: wrap(b('戌') - (chartMonth - 1)),
    天魁: b(kui),
    天钺: b(yue),
    禄存: lucun,
    擎羊: wrap(lucun + 1),
    陀罗: wrap(lucun - 1),
    火星: wrap(b(HUO_START[group]) + hourIndex),
    铃星: wrap(b(LING_START[group]) + hourIndex),
    地空: wrap(b('亥') - hourIndex),
    地劫: wrap(b('亥') + hourIndex),
    天马: b(TIANMA[group]),
  };
}

function placeAdjectiveStars(yearBranch, chartMonth) {
  const yb = b(yearBranch);
  const hongluan = wrap(b('卯') - yb);
  return {
    天刑: wrap(b('酉') + chartMonth - 1),
    天姚: wrap(b('丑') + chartMonth - 1),
    红鸾: hongluan,
    天喜: wrap(hongluan + 6),
    天哭: wrap(b('午') - yb),
    天虚: wrap(b('午') + yb),
  };
}

function sihuaForStem(stem, starIndex, palaceNameByBranch) {
  return SIHUA_TYPES.map((kind, i) => {
    const star = SIHUA[stem][i];
    const idx = starIndex[star];
    return { type: kind, star, branch: BRANCHES[idx], palace: palaceNameByBranch[idx] };
  });
}

/** 陽男陰女順行，陰男陽女逆行。 */
function decadalDirection(yearStem, gender) {
  const isYangYear = STEMS.indexOf(yearStem) % 2 === 0;
  return isYangYear === (gender === '男') ? 1 : -1;
}

function buildChart(info) {
  const cal = resolveCalendar(info);
  const { yearStem, yearBranch, hourIndex, chartMonth } = cal;

  const monthPalace = wrap(YIN + chartMonth - 1);
  const mingIdx = wrap(monthPalace - hourIndex);
  const shenIdx = wrap(monthPalace + hourIndex);

  const palaceNameByBranch = {};
  PALACE_NAMES.forEach((name, i) => { palaceNameByBranch[wrap(mingIdx - i)] = name; });
  const stemsByBranch = BRANCHES.map((_, idx) => palaceStem(yearStem, idx));
  const [juName, juNumber] = wuxingJu(stemsByBranch[mingIdx], BRANCHES[mingIdx]);

  const ziweiIdx = ziweiPosition(juNumber, cal.lunarDay);
  const major = placeMajorStars(ziweiIdx);
  const minor = placeMinorStars(yearStem, yearBranch, chartMonth, hourIndex);
  const adjective = placeAdjectiveStars(yearBranch, chartMonth);
  const starIndex = { ...major, ...minor, ...adjective };

  const yearSihua = sihuaForStem(yearStem, starIndex, palaceNameByBranch);
  const sihuaByStar = Object.fromEntries(yearSihua.map(item => [item.star, item.type]));

  const direction = decadalDirection(yearStem, info.gender);
  const decadalByBranch = new Map(); // 插入順序 = 大限順序（build_horoscope 依此找當前大限）
  for (let step = 0; step < 12; step++) {
    decadalByBranch.set(wrap(mingIdx + direction * step), { start_age: juNumber + 10 * step, end_age: juNumber + 10 * step + 9 });
  }

  const palaces = PALACE_NAMES.map((name, i) => {
    const idx = wrap(mingIdx - i);
    return {
      name,
      branch: BRANCHES[idx],
      stem: stemsByBranch[idx],
      ganzhi: stemsByBranch[idx] + BRANCHES[idx],
      is_shen_gong: idx === shenIdx,
      major_stars: MAJOR_STARS.filter(s => major[s] === idx)
        .map(s => ({ name: s, brightness: BRIGHTNESS[s][idx], sihua: sihuaByStar[s] ?? null })),
      minor_stars: Object.keys(minor).filter(s => minor[s] === idx).map(s => ({ name: s, sihua: sihuaByStar[s] ?? null })),
      adjective_stars: Object.keys(adjective).filter(s => adjective[s] === idx),
      decadal: decadalByBranch.get(idx),
    };
  });

  return { calendar: cal, mingIdx, shenIdx, juName, juNumber, starIndex, major, yearSihua, direction, palaces, palaceNameByBranch, stemsByBranch, decadalByBranch };
}

function selfCheck(chart) {
  const { major } = chart;
  const issues = [];
  if (Object.keys(major).sort().join() !== [...MAJOR_STARS].sort().join()) issues.push('十四主星不完整');
  const ziweiBranch = BRANCHES[major['紫微']];
  for (const [partner, allowed] of ZIWEI_PAIR_BRANCHES) {
    if (major[partner] === major['紫微'] && !allowed.includes(ziweiBranch)) {
      issues.push(`紫微${partner}同宫出现在${ziweiBranch}，违反 calculation.md §7.4`);
    }
  }
  for (const item of chart.yearSihua) {
    if (!Object.hasOwn(chart.starIndex, item.star)) issues.push(`四化星 ${item.star} 不在盘上`);
  }
  if (issues.length) throw new Error(issues.join('；'));
  const partner = ZIWEI_PAIR_BRANCHES.find(([p]) => major[p] === major['紫微']);
  return { major_star_count: Object.keys(major).length, ziwei_branch: ziweiBranch, ziwei_partner: partner ? partner[0] : null, passed: true };
}

/** 大限四化（大限宮干）與流年命宮、流年四化（流年天干）。 */
function buildHoroscope(chart, queryYear) {
  const cal = chart.calendar;
  const nominalAge = queryYear - cal.lunarYear + 1;
  const names = chart.palaceNameByBranch;
  const yearStem = STEMS[pyMod(queryYear - 4, 10)];
  const yearBranchIdx = pyMod(queryYear - 4, 12);
  const result = {
    query_lunar_year: queryYear,
    nominal_age: nominalAge,
    yearly: {
      ganzhi: yearStem + BRANCHES[yearBranchIdx],
      ming_branch: BRANCHES[yearBranchIdx],
      ming_on_natal_palace: names[yearBranchIdx],
      palaces: PALACE_NAMES.map((name, i) => ({
        name,
        branch: BRANCHES[wrap(yearBranchIdx - i)],
        natal_palace: names[wrap(yearBranchIdx - i)],
      })),
      sihua: sihuaForStem(yearStem, chart.starIndex, names),
    },
    decadal: null,
  };
  for (const [idx, span] of chart.decadalByBranch) {
    if (span.start_age <= nominalAge && nominalAge <= span.end_age) {
      const stem = chart.stemsByBranch[idx];
      result.decadal = {
        branch: BRANCHES[idx],
        ganzhi: stem + BRANCHES[idx],
        natal_palace: names[idx],
        start_age: span.start_age,
        end_age: span.end_age,
        sihua: sihuaForStem(stem, chart.starIndex, names),
      };
    }
  }
  return result;
}

/**
 * 排盤：等同 ziwei_cli.build_output(payload)，回傳的物件與 Python 版的 JSON 逐字相同（簡體）。
 * payload 欄位：calendar_type（solar|lunar）、birth_time（"YYYY-MM-DD HH:MM" 或 {year,month,day,hour,minute,is_leap_month}）、
 * gender、late_zi_rule、leap_month_rule、is_leap_month、query_year、ruleset。
 * 不合法的輸入丟出 Error，訊息與 Python 的例外訊息相同；排盤日超出曆法表範圍丟 RangeError（繁體說明）。
 */
export function buildOutput(payload) {
  const info = normalizeInput(payload);
  const chart = buildChart(info);
  const cal = chart.calendar;
  const check = selfCheck(chart);
  const warnings = [...info.warnings];
  if (cal.dayRollover) warnings.push(ROLLOVER_WARNING);
  if (cal.isLeapMonth) {
    const origin = info.leapMonthRuleSource === 'default' ? '默认算法' : '调用方指定';
    warnings.push(
      `出生于农历闰${cal.lunarMonth}月${cal.lunarDay}日，闰月按 ${info.leapMonthRule}（${origin}：${LEAP_MONTH_RULES.get(info.leapMonthRule)}）`
      + `定为${cal.chartMonth}月；若用户既定口径不同，请改 leap_month_rule 重排。`,
    );
  }

  const { mingIdx, shenIdx } = chart;
  const output = {
    normalized_input: {
      calendar_type: info.calendarType,
      original_birth_time: cloneJson(info.originalInput),
      civil_solar_datetime: `${isoDate(info.solarDays)} ${pad(info.hour, 2)}:${pad(info.minute, 2)}`,
      gender: info.gender,
      leap_month_rule: info.leapMonthRule,
      leap_month_rule_source: info.leapMonthRuleSource,
      late_zi_rule: info.lateZiRule,
    },
    calendar: {
      chart_solar_date: isoDate(cal.chartSolarDays),
      day_rollover_applied: cal.dayRollover,
      lunar_year: cal.lunarYear,
      lunar_month: cal.lunarMonth,
      lunar_day: cal.lunarDay,
      is_leap_month: cal.isLeapMonth,
      chart_month: cal.chartMonth,
      lunar_text: cal.lunarText,
      year_ganzhi: cal.yearStem + cal.yearBranch,
      year_yinyang: STEMS.indexOf(cal.yearStem) % 2 === 0 ? '阳' : '阴',
      hour_branch: BRANCHES[cal.hourIndex] + '时',
    },
    ruleset: {
      id: pyStr(pyOr(get(payload, 'ruleset'), DEFAULT_RULESET)),
      source: 'references/calculation.md、references/sihua.md、references/stars.md',
      year_rule: '以农历正月初一换年，年干支取农历年。',
      late_zi_rule: LATE_ZI_RULES.get(info.lateZiRule),
      leap_month_rule: {
        id: info.leapMonthRule,
        source: info.leapMonthRuleSource,
        description: LEAP_MONTH_RULES.get(info.leapMonthRule),
        applied: cal.isLeapMonth,
      },
      age_rule: '大限年龄为虚岁。',
    },
    chart: {
      ming_gong: { branch: BRANCHES[mingIdx], ganzhi: chart.stemsByBranch[mingIdx] + BRANCHES[mingIdx] },
      shen_gong: { branch: BRANCHES[shenIdx], palace: chart.palaceNameByBranch[shenIdx] },
      wuxing_ju: { name: chart.juName, number: chart.juNumber },
      ming_zhu: MING_ZHU[mingIdx],
      shen_zhu: SHEN_ZHU[b(cal.yearBranch)],
      decadal_direction: chart.direction === 1 ? '顺行' : '逆行',
      year_sihua: chart.yearSihua,
      star_index: Object.fromEntries(Object.entries(chart.starIndex).map(([name, idx]) => [name, BRANCHES[idx]])),
      palaces: chart.palaces,
      self_check: check,
    },
    warnings,
  };
  const queryYear = get(payload, 'query_year');
  if (queryYear !== null && queryYear !== '') {
    const year = pyInt(queryYear);
    if (!Number.isSafeInteger(year)) throw new RangeError('query_year 超出可計算範圍');
    output.horoscope = buildHoroscope(chart, year);
  }
  return output;
}

// ───────────── 簡轉繁（台灣用字） ─────────────

// 收字範圍：ziwei_cli.py 的所有字串常值，加上 test/engine-vs-python.mjs 全部樣本的 Python 輸出與錯誤訊息。
// 只列簡繁不同的字；同形字（干、斗、只、面、表、致、向…）不轉。一字多繁的依本程式的用法挑：
// 历→曆（農曆）、后→後（23 點後）、于→於（出生於）、范→範（範圍）、钟→鐘（分鐘）。
const S2T_PAIRS = (
  '与與 两兩 个個 为為 从從 会會 体體 军軍 农農 决決 则則 别別 历曆 变變 后後 围圍 宫宮 对對 岁歲 应應 庙廟 当當 径徑 户戶 '
  + '于於 换換 数數 无無 时時 暂暫 机機 杀殺 权權 条條 档檔 没沒 点點 现現 盘盤 确確 禄祿 称稱 红紅 级級 给給 罗羅 脚腳 腊臘 '
  + '节節 范範 虚虛 见見 规規 视視 计計 认認 议議 诀訣 识識 误誤 说說 请請 读讀 调調 贞貞 财財 贪貪 轴軸 辅輔 输輸 迁遷 运運 '
  + '违違 邻鄰 钟鐘 钺鉞 铃鈴 门門 闰閏 间間 阳陽 阴陰 顺順 马馬 鸾鸞 龄齡'
).split(' ');
const S2T = new Map(S2T_PAIRS.map(pair => [pair[0], pair[1]]));
const S2T_RE = new RegExp(`[${[...S2T.keys()].join('')}]`, 'g');
const convertText = text => text.replace(S2T_RE, ch => S2T.get(ch));

/** 把值裡所有字串（含物件的鍵，例如 star_index 的星名）轉成台灣繁體；其他型別原樣回傳。 */
export function toTraditional(value) {
  if (typeof value === 'string') return convertText(value);
  if (Array.isArray(value)) return value.map(toTraditional);
  if (isDict(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [convertText(k), toTraditional(v)]));
  return value;
}
