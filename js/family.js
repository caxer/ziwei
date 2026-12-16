// 家人資料：欄位檢查、時辰換算、排盤、家人代碼（在不同裝置間搬家人資料用）。
import { BRANCHES, RELATIONS, UNKNOWN_HOUR, knowsHour } from './relations.js?v=75c6bbe4c45a9e46';
import { buildOutput, toTraditional } from './ziwei-engine.js?v=75c6bbe4c45a9e46';

export const MAX_MEMBERS = 8;
export const MIN_DATE = '1901-01-01';
// 只知道時辰時用該時辰的中間點排盤；子時取 00:00（屬於當天）。
export const BRANCH_HOURS = Object.fromEntries([...BRANCHES].map((b, i) => [b, (i * 2) % 24]));
export const BRANCH_RANGES = Object.fromEntries([...BRANCHES].map((b, i) => {
  const start = (i * 2 + 23) % 24;
  return [b, `${start}–${(start + 2) % 24} 點`];
}));

/** 鐘錶時間 'HH:MM' 落在哪個時辰（23:00 起算子時）。 */
export const branchOfTime = time => BRANCHES[Math.floor((Number(time.slice(0, 2)) + 1) / 2) % 12];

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
    if (m.time && branchOfTime(m.time) !== m.branch) return `「${who}」的時間和時辰不一致。`;
  }
  if (!members.some(knowsHour)) return '至少要有一位家人知道時辰，才排得出命盤。';
  return '';
}

/** 排盤腳本的輸入：有鐘錶時間用時間（23 點後由腳本換到隔天子時），只有時辰用時辰的中間點，時辰不明用中午。 */
export function chartInput(member, year) {
  const [y, m, d] = member.date.split('-').map(Number);
  const [hour, minute] = member.time ? member.time.split(':').map(Number) : [knowsHour(member) ? BRANCH_HOURS[member.branch] : 12, 0];
  return { calendar_type: 'solar', birth_time: { year: y, month: m, day: d, hour, minute }, gender: member.gender, query_year: year };
}

/**
 * 一位家人在 year 年的命盤（繁體）。時辰不明時這張盤只能取農曆、生年干支與生年四化星（relations.js 只取這些）；
 * 生日是除夕的話，晚上 11 點以後出生算隔年，生年干支不同，加一條提醒。
 */
export function memberChart(member, year) {
  const input = chartInput(member, year);
  const out = toTraditional(buildOutput(input));
  if (knowsHour(member)) return out;
  const late = buildOutput({ ...input, birth_time: { ...input.birth_time, hour: 23 } }).calendar;
  if (late.lunar_year !== out.calendar.lunar_year) {
    out.warnings.push(`生日是除夕：晚上 11 點以後出生算隔年（${late.year_ganzhi}年），生年四化不同；這裡照${out.calendar.year_ganzhi}年算。`);
  }
  return out;
}

/* ---------- 家人代碼與分享連結：只含稱呼、關係、性別、生日、時間或時辰，不含分析結果 ---------- */
// 分享連結是網站網址加 #f=<家人代碼>，不帶登入金鑰（#k=）：家人要先用自己的專屬連結登入過，點開才會載入。
// 第五欄：鐘錶時間、時辰、「不知道」，或從候選盤挑定的時辰加「?」（例如「午?」，guess 為 true，畫面標「推定」）。

const PREFIX = 'ZW1.';
const toBase64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export function encodeFamily(members) {
  const rows = members.map(m => [m.name.trim(), m.relation, m.gender, m.date, m.time || m.branch + (m.guess ? '?' : '')]);
  return PREFIX + toBase64Url(new TextEncoder().encode(JSON.stringify(rows)));
}

export const SHARE_PARAM = 'f';

/** 分享連結：page 是目前網址（只留網址本身與查詢字串，原本的 # 整段不要，免得把金鑰帶出去）。 */
export const shareLink = (members, page) => page.split('#')[0] + '#' + SHARE_PARAM + '=' + encodeFamily(members);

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
    const time = /^\d{2}:\d{2}$/.test(when) ? when : '';
    const guess = /^[子丑寅卯辰巳午未申酉戌亥]\?$/.test(when);
    return { ...newMember(relation), name, gender, date, time, branch: time ? branchOfTime(time) : guess ? when[0] : when, ...(guess ? { guess } : {}) };
  });
}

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
 * 沒有逐段指紋的舊分析照舊全部顯示。換了推定的時辰時，別的時辰寫的說明就不會被當成現在的。
 */
export const partFits = (analysis, key, parts) => !analysis.stale || !analysis.parts || analysis.parts[key] === parts[key];
