// 家人資料：欄位檢查、時辰換算、排盤、家人代碼（在不同裝置間搬家人資料用）。
import { BRANCHES, RELATIONS, UNKNOWN_HOUR, MONTH_NAMES, knowsHour } from './relations.js?v=a065c5d60f915723';
import { buildOutput, toTraditional } from './ziwei-engine.js?v=a065c5d60f915723';
import { clockFast, correctedTime } from './clock.js?v=a065c5d60f915723';

export const MAX_MEMBERS = 8;
export const MIN_DATE = '1901-01-01';
// 只知道時辰時用該時辰的中間點排盤；只選「子」是當天 0–1 點，取 00:00。
export const BRANCH_HOURS = Object.fromEntries([...BRANCHES].map((b, i) => [b, (i * 2) % 24]));
export const BRANCH_RANGES = Object.fromEntries([...BRANCHES].map((b, i) => {
  const start = (i * 2 + 23) % 24;
  return [b, i ? `${start}–${(start + 2) % 24} 點` : '0–1 點'];
}));
// 子時的另一半：生日當天晚上 23–24 點（時辰欄的「子 23–24 點」，家人存 branch 子加 late）。
// 排盤照 23:30，引擎換到隔天的子時；家人代碼第五欄寫「晚子」。手機上時辰欄放不下「前一晚」這類字，說明寫在選項的 title。
export const LATE_ZI = '晚子';
export const LATE_ZI_RANGE = '23–24 點';

/** 鐘錶時間 'HH:MM' 落在哪個時辰（23:00 起算子時）。 */
export const branchOfTime = time => BRANCHES[Math.floor((Number(time.slice(0, 2)) + 1) / 2) % 12];
/** 時辰欄的選項：23–24 點的子時（LATE_ZI）、12 個時辰或「不知道」；23 點起的時間是 LATE_ZI。 */
export const slotOfTime = time => time.startsWith('23') ? LATE_ZI : branchOfTime(time);
/** 有填時間的人的時辰：那時台灣的鐘快一小時的先減一小時。 */
const timeBranch = member => branchOfTime(correctedTime(member)?.time || member.time);
export const hourSlot = member => !member.time ? (member.late ? LATE_ZI : member.branch) : correctedTime(member) ? timeBranch(member) : slotOfTime(member.time);
/** 時辰的範圍（畫面用），例如「0–1 點」「23–24 點」。 */
export const hourRange = member => member.late ? LATE_ZI_RANGE : BRANCH_RANGES[member.branch];

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => (b % 36).toString(36)).join('');

export function newMember(relation = '本人') {
  return { id: newId(), name: '', relation, gender: '', date: '', time: '', branch: '' };
}

const validDate = text => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

/** 檢查整份家人資料；回傳第一個問題的說明，沒問題回傳空字串。today 是 'YYYY-MM-DD'。 */
export function problem(members, today) {
  if (!members.length) return '請至少輸入一位家人。';
  if (members.length > MAX_MEMBERS) return `最多 ${MAX_MEMBERS} 位家人。`;
  const self = members.filter(m => m.relation === '本人').length;
  if (self !== 1) return self ? '「本人」只能有一位。' : '請把其中一位設為「本人」（其他人的關係以他為準）。';
  if (members.filter(m => m.relation === '配偶').length > 1) return '「配偶」只能有一位。';
  const names = new Set();
  for (const [i, m] of members.entries()) {
    const who = m.name.trim() || `第 ${i + 1} 位`;
    if (!m.name.trim()) return `請輸入第 ${i + 1} 位的稱呼。`;
    if ([...m.name.trim()].length > 4) return `「${who}」的稱呼請在 4 個字以內（要畫進星座圖）。`;
    if (names.has(m.name.trim())) return `有兩位都叫「${who}」，請用不同的稱呼。`;
    names.add(m.name.trim());
    if (!RELATIONS.includes(m.relation)) return `請選「${who}」和本人的關係。`;
    if (!['男', '女'].includes(m.gender)) return `請選「${who}」的性別（決定大限順逆）。`;
    if (!validDate(m.date) || m.date < MIN_DATE || m.date > today) return `請輸入「${who}」的國曆生日（${MIN_DATE.slice(0, 4)} 年到今天）。`;
    if (m.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(m.time)) return `「${who}」的出生時間格式不對。`;
    if (knowsHour(m) && (!BRANCHES.includes(m.branch) || m.branch.length !== 1)) return `請選「${who}」的出生時辰（不知道幾點幾分可以只選時辰，完全不知道選「${UNKNOWN_HOUR}」）。`;
    if (m.time && timeBranch(m) !== m.branch) return `「${who}」的時間和時辰不一致。`;
  }
  if (!members.some(knowsHour)) return '至少要有一位家人知道時辰，才排得出命盤。';
  return '';
}

/**
 * 排盤腳本的輸入：有鐘錶時間用時間（那時台灣的鐘快一小時的減一小時；23 點後由腳本換到隔天子時），
 * 只有時辰用時辰的中間點（23–24 點的子時用 23:30），時辰不明用中午。
 */
export function chartInput(member, year) {
  const [y, m, d] = member.date.split('-').map(Number);
  const [hour, minute] = member.time ? member.time.split(':').map(Number)
    : !knowsHour(member) ? [12, 0] : member.late ? [23, 30] : [BRANCH_HOURS[member.branch], 0];
  const at = new Date(Date.UTC(y, m - 1, d, hour - (correctedTime(member) ? 1 : 0), minute));
  return {
    calendar_type: 'solar', gender: member.gender, query_year: year,
    birth_time: { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, day: at.getUTCDate(), hour: at.getUTCHours(), minute: at.getUTCMinutes() },
  };
}

/**
 * 排盤引擎的提醒是寫給排盤程式看的（含 late_zi_rule 這類參數與「用戶既定口徑」），畫面上換成給家人看的白話；認不得的照原文。
 * 只在顯示時換：送給 Claude 的依據（personFacts 的 warnings）照引擎原文，依據指紋不變，已存的分析不會因此變成舊資料。
 */
export function plainWarning(text, calendar) {
  if (text.startsWith('出生時間距時辰交界')) return '出生時間離時辰交界不到 15 分鐘，時辰可能是前一個或後一個。';
  if (text.startsWith('出生於 23 點後')) return '晚上 11 點後出生，已算成隔天的子時。';
  if (text.startsWith('出生於農曆閏')) {
    return `農曆${calendar.lunar_text.split('年')[1]}出生：閏月十五日以前算本月、十六日起算下個月，這裡算${MONTH_NAMES[calendar.chart_month - 1]}。`;
  }
  return text;
}

/** 出生那天台灣的鐘快一小時的提醒，沒有就是空字串。只在畫面顯示，不放進依據：只選時辰的人盤沒有變，已存的分析照用。 */
export function clockNote(member) {
  if (!clockFast(member.date) || member.guess || !member.branch || !knowsHour(member)) return '';
  if (!member.time) return '那時台灣的鐘快一小時，時辰可能是前一個。';
  const corrected = correctedTime(member);
  return corrected ? `那時台灣的鐘快一小時，減掉再排盤：${corrected.text}。` : '';
}

/**
 * 一位家人在 year 年的命盤（繁體；提醒是引擎原文，顯示時用 plainWarning）。時辰不明時這張盤只能取農曆、生年干支與生年四化星（relations.js 只取這些）；
 * 生日是除夕的話，晚上 11 點以後出生算隔年，生年干支不同，加一條提醒（鐘快一小時的年代，鐘面到 12 點才換，不用提醒）。
 */
export function memberChart(member, year) {
  const input = chartInput(member, year);
  const out = toTraditional(buildOutput(input));
  if (knowsHour(member) || clockFast(member.date)) return out;
  const late = buildOutput({ ...input, birth_time: { ...input.birth_time, hour: 23 } }).calendar;
  if (late.lunar_year !== out.calendar.lunar_year) {
    out.warnings.push(`生日是除夕：晚上 11 點以後出生算隔年（${late.year_ganzhi}年），生年四化不同；這裡照${out.calendar.year_ganzhi}年算。`);
  }
  return out;
}

/* ---------- 家人代碼與分享連結：只含稱呼、關係、性別、生日、時間或時辰，不含分析結果 ---------- */
// 分享連結是網站網址加 ?openExternalBrowser=1 與 #f=<家人代碼>，不帶登入金鑰（#k=）：家人要先用自己的專屬連結登入過，點開才會載入。
// openExternalBrowser=1 讓 LINE 直接用外部瀏覽器開（家人是在那裡登入的）；網站開啟後拿掉（open-guide 的 gate）。
// 第五欄：鐘錶時間（那時台灣的鐘快一小時、但家人選了「不減」的加「!」）、時辰（「子」是 0–1 點）、23–24 點的子時「晚子」、「不知道」，
// 或從候選盤挑定的時辰加「?」（例如「午?」，guess 為 true，畫面標「推定」）。

const PREFIX = 'ZW1.';
const toBase64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export function encodeFamily(members) {
  const rows = members.map(m => [m.name.trim(), m.relation, m.gender, m.date,
    m.time ? m.time + (m.asIs && clockFast(m.date) ? '!' : '') : m.late ? LATE_ZI : m.branch + (m.guess ? '?' : '')]);
  return PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(rows)));
}

export const SHARE_PARAM = 'f';
export const EXTERNAL_PARAM = 'openExternalBrowser';

/** 分享連結：page 是目前網址（只留網址本身與查詢字串，原本的 # 整段不要，免得把金鑰帶出去），查詢字串已有 openExternalBrowser 就不再加。 */
export function shareLink(members, page) {
  const base = page.split('#')[0];
  const query = new URL(base).searchParams.has(EXTERNAL_PARAM) ? '' : (!base.includes('?') ? '?' : base.endsWith('?') ? '' : '&') + EXTERNAL_PARAM + '=1';
  return base + query + '#' + SHARE_PARAM + '=' + encodeFamily(members);
}

/** 讀家人代碼或分享連結；格式不對丟出給人看的錯誤。回傳新的 id，不沿用任何舊資料。 */
export function decodeFamily(text) {
  let code = String(text || '').trim().replace(/\s+/g, '');
  if (code.includes('#')) code = new URLSearchParams(code.slice(code.indexOf('#') + 1)).get(SHARE_PARAM) || '';
  const broken = new Error('家人代碼不完整，請重新複製整段代碼（ZW1. 開頭）。');
  if (!code.startsWith(PREFIX)) throw broken;
  let rows;
  try { rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(code.slice(PREFIX.length)))); }
  catch { throw broken; }
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_MEMBERS) throw broken;
  return rows.map(row => {
    if (!Array.isArray(row) || row.length !== 5 || !row.every(v => typeof v === 'string')) throw broken;
    const [name, relation, gender, date, when] = row;
    const time = /^\d{2}:\d{2}!?$/.test(when) ? when.slice(0, 5) : '', asIs = Boolean(time) && when.endsWith('!');
    const guess = /^[子丑寅卯辰巳午未申酉戌亥]\?$/.test(when), late = when === LATE_ZI;
    const branch = time ? timeBranch({ date, time, asIs }) : guess ? when[0] : late ? '子' : when;
    return { ...newMember(relation), name, gender, date, time, branch, ...(asIs ? { asIs } : {}), ...(guess ? { guess } : {}), ...(late ? { late } : {}) };
  });
}

/** 匯入的家人（members）和這台已有的（mine）逐字相同的那幾位沿用原本的 id：指紋才對得上，已有的分析不會整份空掉。 */
export const keepIds = (members, mine) => members.map(m => ({ ...m, id: mine.find(own => encodeFamily([own]) === encodeFamily([m]))?.id || m.id }));

/** 盤面依據的指紋：家人或年份改了，指紋就不同，舊的分析會標成「需要重新分析」。 */
export async function factsHash(facts) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(facts)));
  return Array.from(new Uint8Array(digest).slice(0, 12), b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 每個人（key 是 id）、每組關係（key 是「a-b」）與流月（key 是 months：全家的流月和每個人的稱呼、流月）各自的指紋，分析時一起存：
 * 之後家人資料改了，依據沒變的那幾段仍可用那份分析的說明。
 */
export async function partHashes(facts) {
  const months = { months: facts.months, people: facts.people.filter(p => p.months).map(p => [p.name, p.months]) };
  const parts = [...facts.people.map(p => [p.id, p]), ...facts.pairs.map(p => [`${p.a}-${p.b}`, p]), ['months', months]];
  return Object.fromEntries(await Promise.all(parts.map(async ([key, part]) => [key, await factsHash(part)])));
}

/**
 * 分析（stale 表示整份依據和現在不同）裡 key 那一段的說明現在能不能用：整份沒變，或那一段的指紋和現在的 parts 相同。
 * then 是現在的家人排到分析那天的結果：和它相同，表示變的只是日期（換年、滿 18 歲），說明照樣能用。
 * 沒有逐段指紋的舊分析（2026-12-13 以前）依據改過就都不用。換了推定的時辰時，別的時辰寫的說明就不會被當成現在的。
 */
export const partFits = (analysis, key, parts) => !analysis.stale || Boolean(analysis.parts?.[key]) && [parts, analysis.then?.parts].some(now => now?.[key] === analysis.parts[key]);
