// 全家紫微合盤：專屬連結解開 Claude API key → 讀這台裝置的家人資料 → 程式排盤、算盤面依據 → 請 Claude 寫相處之道。
// 畫面上的文字全部用 textContent／DOM 產生，不把家人資料或 Claude 的回覆當 HTML。
import './link-key.js?v=a065c5d60f915723';
import './open-guide.js?v=a065c5d60f915723';
import { initLoginScreen } from './login-screen.js?v=a065c5d60f915723';
import { buildOutput } from './ziwei-engine.js?v=a065c5d60f915723';
import { familyFacts, hourSketch, hourLinks, palaceWord, solarOf, monthKeyOn, RELATIONS, BRANCHES, UNKNOWN_HOUR, SPAN, MONTH_YEARS, MONTH_NAMES, knowsHour } from './relations.js?v=a065c5d60f915723';
import { newMember, problem, memberChart, encodeFamily, decodeFamily, keepIds, shareLink, SHARE_PARAM, EXTERNAL_PARAM, factsHash, partHashes, partFits, plainWarning, clockNote, hourSlot, hourRange, BRANCH_RANGES, LATE_ZI, LATE_ZI_RANGE, MAX_MEMBERS, MIN_DATE } from './family.js?v=a065c5d60f915723';
import { clockFast, correctedTime } from './clock.js?v=a065c5d60f915723';
import * as storage from './storage.js?v=a065c5d60f915723';
import { analyze, updatesSince, VERSION } from './ai.js?v=a065c5d60f915723';
import { skyPlan, SKY_COLORS } from './sky.js?v=a065c5d60f915723';

const KEY_CONTEXT = 'ziwei/key/v1';
const $ = selector => document.querySelector(selector);
// 本機測試（serve.mjs --fixture）才會帶 ?fake-ai，改連本機假的 Claude；正式網站一律連 api.anthropic.com。
const FAKE_AI = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('fake-ai')
  ? location.origin + '/fake-anthropic' : undefined;

const state = {
  key: null, apiKey: '', data: { ...storage.EMPTY }, lost: false,
  today: '', year: 0, month: '', charts: {}, facts: null, hash: '', parts: {}, then: {}, who: '',
  tab: 'family', pick: null, // pick：從分析紀錄選的那一份（at）；null 表示看最新的
  yearPick: 0, // 流年分頁選的那一年
  running: null, note: '', error: false,
};

/* ---------- DOM ---------- */

// 子元素可以是巢狀陣列，null／undefined／false 表示這裡不放東西
const kids = children => children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false);

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name === 'class') el.className = value;
    else if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...kids(children));
  return el;
}
/** 換掉 el 的內容，子元素規則同 h()（直接給 replaceChildren 的話，null 和陣列會變成「null」「[object …]」這類字）。 */
const fill = (el, ...children) => el.replaceChildren(...kids(children));
const SVG = 'http://www.w3.org/2000/svg';
function s(tag, attrs, text) {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs || {})) el.setAttribute(name, value);
  if (text !== undefined) el.textContent = text;
  return el;
}

/* ---------- 日期與排盤 ---------- */

const localDate = (date = new Date()) => date.toLocaleDateString('sv-SE');
const ymd = text => text.split('-').map(Number);
const slash = text => ymd(text).join('/');

/** 某個國曆日期是農曆哪一年（正月初一換年）。 */
function lunarYearOn(dateText) {
  const [year, month, day] = ymd(dateText);
  return buildOutput({ calendar_type: 'solar', birth_time: { year, month, day, hour: 12, minute: 0 }, gender: '男' }).calendar.lunar_year;
}
/** 農曆 year 年正月初一的國曆日期 'YYYY-MM-DD'；超出曆法表回傳 null。 */
function newYearDay(year) {
  try { return solarOf(year, 1); } catch { return null; }
}
const monthDay = text => text ? ymd(text).slice(1).join('/') : '';
const dayBefore = text => { const d = new Date(text + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

function computeCharts(members, year) {
  const charts = {};
  for (const member of members) {
    charts[member.id] = {};
    for (let y = year; y < year + SPAN; y++) charts[member.id][y] = memberChart(member, y);
  }
  return charts;
}

/** 現在的家人資料排到某一天的依據與逐段指紋。拿分析寫的那天來排、指紋和它存的相同，表示變的只是日期（換年、滿 18 歲），那幾段照樣能用。 */
async function factsOn(today) {
  const members = state.data.members, year = lunarYearOn(today);
  const facts = familyFacts(members, computeCharts(members, year), year, today);
  return { facts, parts: await partHashes(facts) };
}

async function refresh() {
  const members = state.data.members;
  state.today = localDate();
  state.year = lunarYearOn(state.today);
  state.month = monthKeyOn(state.today);
  state.charts = members.length ? computeCharts(members, state.year) : {};
  state.facts = members.length ? familyFacts(members, state.charts, state.year, state.today) : null;
  state.hash = state.facts ? await factsHash(state.facts) : '';
  state.parts = state.facts ? await partHashes(state.facts) : {};
  state.then = {};
  if (state.facts) for (const a of state.data.analyses) if (a.hash !== state.hash) state.then[a.at] = await factsOn(localDate(new Date(a.at)));
  if (!members.some(m => m.id === state.who)) state.who = (members.find(m => m.relation === '本人') || members[0])?.id || '';
  render();
}

/** App 開著過了一天（例如過夜跨過農曆初一）：回到畫面時重算今天、流年、流月。分析中不重算（下次回到畫面再看）。 */
function newDay() {
  if (state.key && !state.running && state.today && localDate() !== state.today) refreshShown();
}

/**
 * 重排並畫出畫面。畫面出錯時（例如讀到缺欄位的資料）照樣留在主畫面，錯誤寫在分析按鈕上方、也交給瀏覽器的錯誤紀錄，
 * 不會被當成登入失敗。
 */
async function refreshShown() {
  try { await refresh(); }
  catch (error) {
    state.note = '畫面出錯：' + (error.message || error);
    state.error = true;
    try { renderAsk(null); } catch { /* 至少還在主畫面 */ }
    globalThis.reportError?.(error);
  }
}

/**
 * 要顯示的分析：紀錄裡選的那一份，否則是目前盤面依據最新的一份，再沒有就拿最近一份。
 * stale：依據和現在不同；outdated：之後網站新增了要 Claude 寫的內容（要重新分析才有）。
 */
function currentAnalysis() {
  const all = state.data.analyses;
  // 換成別家人後，一段都對不上的分析不拿來顯示（不然頁首還是上一家的重點）；沒有逐段指紋的舊分析照舊
  const related = a => !a.parts || Object.keys(state.parts).some(key => key !== 'months' && [state.parts, state.then[a.at]?.parts].some(now => now?.[key] === a.parts[key]));
  const chosen = all.find(a => a.at === state.pick) || all.find(a => a.hash === state.hash && !a.missing) || all.find(a => a.hash === state.hash) || all.find(related);
  return chosen ? { ...chosen, then: state.then[chosen.at], stale: chosen.hash !== state.hash, outdated: updatesSince(chosen.version).length > 0 } : null;
}

/**
 * 分析裡這個人（id）或這組關係的說明；依據改過的那幾段不拿（例如換了推定的時辰，別的時辰寫的不能當成現在的）。
 * 舊的分析可能少了後來才加的欄位（例如 2026-12-16 以前沒有流月），一律當作可能沒有。
 */
const fits = (analysis, key) => Boolean(analysis) && partFits(analysis, key, state.parts);
const personText = (analysis, id) => fits(analysis, id) ? analysis.value.people?.find(p => p.id === id) : undefined;
const pairText = (analysis, pair) => fits(analysis, `${pair.a}-${pair.b}`) ? analysis.value.pairs?.find(p => p.a === pair.a && p.b === pair.b) : undefined;
/** 分析裡的每月提醒（流月）；流月的依據改過就沒有。 */
const monthNotes = analysis => fits(analysis, 'months') ? analysis.value.years?.months : undefined;

/* ---------- 畫面 ---------- */

const nameOf = id => state.facts.people.find(p => p.id === id)?.name || '';

/** 星座圖上的副標：有分析時是 Claude 寫的角色，否則是和本人的關係；星曜這類命理用語只放在命盤分頁。 */
function nodeSub(person, analysis) {
  if (person.noHour) return '時辰不明';
  return personText(analysis, person.id)?.role || person.relation;
}

/* 分頁：全家、個人、關係、流年、命盤，一次只顯示一頁。 */
const TABS = ['family', 'person', 'pairs', 'years', 'charts'];

function showTab(name) {
  state.tab = name;
  for (const tab of TABS) {
    const button = $('#tab-' + tab);
    button.setAttribute('aria-selected', String(tab === name));
    button.tabIndex = tab === name ? 0 : -1;
    $('#' + tab).hidden = tab !== name;
  }
}

function bindTabs() {
  const tabs = $('#tabs');
  tabs.addEventListener('click', event => {
    const tab = event.target.closest('[role=tab]');
    if (!tab) return;
    showTab(tab.id.slice(4));
    window.scrollTo(0, 0);
  });
  // 左右鍵在分頁間移動（ARIA 分頁慣例）
  tabs.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const shown = [...tabs.querySelectorAll('[role=tab]')].filter(tab => !tab.hidden);
    const at = shown.indexOf(document.activeElement);
    if (at < 0) return;
    const next = shown[(at + (event.key === 'ArrowRight' ? 1 : shown.length - 1)) % shown.length];
    next.focus();
    showTab(next.id.slice(4));
  });
}

function render() {
  const has = state.data.members.length > 0;
  const pairs = has && state.facts.pairs.length > 0;
  $('#tabs').hidden = !has;
  $('#tab-pairs').hidden = !pairs;
  $('#report').hidden = !has;
  if (!has || (!pairs && state.tab === 'pairs')) showTab('family');
  const analysis = has ? currentAnalysis() : null;
  renderHero(analysis);
  renderSky(analysis);
  renderMade(analysis);
  if (!has) return;
  renderPerson(analysis);
  renderPairs(analysis);
  renderYears(analysis);
  renderChart();
}

/**
 * 全家分頁的頁首：Claude 寫的一句話重點當標題，下面是全家重點（每則一個短詞＋一句白話）、這個月的提醒和怎麼做；
 * 重點的依據收在「依據」裡。還沒分析時寫這個網站能看到什麼。
 */
function renderHero(analysis) {
  const facts = state.facts, sum = analysis?.value.summary;
  $('#headline').textContent = sum?.headline || '全家紫微合盤';
  $('#kicker').hidden = !sum?.headline;
  const summary = $('#summary');
  if (!facts) {
    fill(summary, h('p', { class: 'intro' }, state.lost
      ? '這台裝置之前的家人資料是用另一條專屬連結存的，打不開了。請重新輸入，或請家人傳分享連結來。'
      : '輸入全家人的生日與時辰，就能看到每個人的個性、這幾年的重點，和家人之間怎麼相處。'));
  } else if (!analysis) {
    fill(summary, h('p', { class: 'intro' }, '命盤排好了。請 Claude 寫成白話：每個人的個性和這幾年的重點、家人怎麼相處、每年每月要留意的事。'));
  } else {
    const points = sum?.points || [], rules = sum?.rules || [];
    const month = monthNotes(analysis)?.find(m => m.key === state.month)?.text, bases = points.filter(point => point.basis);
    fill(summary,
      h('ul', { class: 'points' }, points.map(point => h('li', null, h('b', null, point.topic), h('span', null, point.text)))),
      month ? h('p', { class: 'now' }, h('b', null, '這個月'), h('span', null, month)) : null,
      rules.length ? h('h2', { class: 'rh' }, '怎麼做') : null,
      rules.length ? h('ul', { class: 'rules' }, rules.map(rule => h('li', null, rule))) : null,
      bases.length ? why(bases.map(point => `${point.topic}：${point.basis}`)) : null,
    );
  }
  renderAsk(analysis);
}

function renderAsk(analysis) {
  const note = $('#ask-note'), button = $('#analyze'), stop = $('#stop');
  const has = state.data.members.length > 0;
  stop.hidden = !state.running;
  button.disabled = Boolean(state.running);
  note.classList.toggle('err', state.error);
  if (!has) {
    button.textContent = '輸入家人';
    note.textContent = state.note;
    $('#ask').hidden = false;
    return;
  }
  if (state.running) {
    button.textContent = '分析中…';
    note.textContent = state.note;
  } else if (state.note) {
    note.textContent = state.note;
    button.textContent = analysis ? '重新分析' : (state.error ? '再試一次' : '請 Claude 分析');
  } else if (analysis?.outdated) {
    note.textContent = `網站更新：${updatesSince(analysis.version).join('；')}，請重新分析。`;
    button.textContent = '重新分析';
  } else if (analysis?.missing && !analysis.stale) {
    note.textContent = `這份分析少了 ${analysis.missing} 段，其他照常可看；重新分析會補齊。`;
    button.textContent = '重新分析';
  } else if (analysis?.stale) {
    note.textContent = '這份分析是之前做的，之後家人資料、年份或網站有改過。';
    button.textContent = '重新分析';
  } else {
    note.textContent = '';
    button.textContent = '請 Claude 分析';
  }
  $('#ask').hidden = Boolean(analysis && !analysis.stale && !analysis.outdated && !analysis.missing && !state.running && !state.note);
}

/* 星座圖：每位家人一顆星，每兩人一條線，線上標關係（有分析時用 Claude 的標籤）；版面由 sky.js 算，每條線都有標籤。 */
let seed = 7;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const DOTS = Array.from({ length: 70 }, () => [random(), random(), 0.5 + random() * 1.3, 0.2 + random() * 0.6]);

function renderSky(analysis) {
  const sky = $('#sky');
  const facts = state.facts;
  if (!facts) { sky.replaceChildren(); sky.removeAttribute('height'); sky.closest('figure').hidden = true; return; }
  sky.closest('figure').hidden = false;
  const subs = Object.fromEntries(facts.people.map(person => [person.id, nodeSub(person, analysis)]));
  const plan = skyPlan({
    members: state.data.members, subs, W: sky.clientWidth || 600,
    pairs: facts.pairs.map(pair => ({ a: pair.a, b: pair.b, kind: pair.kind, full: pairText(analysis, pair)?.tag || pair.label, short: pair.label })),
  });
  const { W, H, r, nodes } = plan;
  sky.setAttribute('viewBox', `0 0 ${W} ${H}`);
  sky.setAttribute('height', H);
  sky.classList.toggle('small', plan.small);
  const stars = facts.people.map(person => {
    const { x, y, ty } = nodes[person.id];
    const size = [...person.name].length <= 2 ? 16 : [...person.name].length === 3 ? 15 : 12;
    const g = s('a', { class: person.noHour ? 'node nohour' : 'node', href: '#person', 'data-id': person.id, 'aria-label': `${person.name}：看個人分頁` });
    g.append(s('circle', { cx: x, cy: y, r }), s('text', { class: 'nm', x, y: y + size * 0.36, 'text-anchor': 'middle', 'font-size': size }, person.name),
      s('text', { class: 'sub', x, y: ty, 'text-anchor': 'middle' }, subs[person.id]));
    return g;
  });
  const hue = (a, b) => `--c:${SKY_COLORS[plan.edges[`${a}-${b}`].color]}`;
  const lines = facts.pairs.map(pair => s('path', { class: 'ln', style: hue(pair.a, pair.b), d: plan.edges[`${pair.a}-${pair.b}`].d }));
  // 放不下完整標籤時畫的是短稱呼：完整的放在提示與讀屏文字
  const pills = plan.pills.map(pill => {
    const a = s('a', { class: 'pill', style: hue(pill.a, pill.b), href: `#pair-${pill.a}-${pill.b}`, 'data-pair': `pair-${pill.a}-${pill.b}`, 'aria-label': `${nameOf(pill.a)}和${nameOf(pill.b)}：${pill.full}` });
    a.append(s('title', null, `${nameOf(pill.a)}和${nameOf(pill.b)}：${pill.full}`),
      s('rect', { x: pill.x - pill.w / 2, y: pill.y - pill.h / 2, width: pill.w, height: pill.h, rx: pill.h / 2 }),
      s('text', { x: pill.x, y: pill.y + (plan.small ? 4 : 5), 'text-anchor': 'middle' }, pill.text));
    return a;
  });
  const free = (x, y) => !plan.boxes.some(([a, b, c, d]) => x > a && x < c && y > b && y < d);
  const dots = DOTS.filter(([x, y]) => free(x * W, y * H)).map(([x, y, rr, o]) =>
    s('circle', { cx: (x * W).toFixed(1), cy: (y * H).toFixed(1), r: rr.toFixed(2), fill: '#fff', opacity: o.toFixed(2) }));
  sky.replaceChildren(...dots, ...lines, ...pills, ...stars);
}

const WAIT = '請 Claude 分析後，這裡會寫出白話的說明。';

/**
 * 收起來的「依據」：程式算的宮位、星曜、四化（命理用語都放這裡），點開才看；在卡片裡時按鈕在右上角。
 * content 是一行字、一串字（列成清單）或已經排好的元素。
 */
function why(content) {
  const body = typeof content === 'string' ? h('p', null, content)
    : Array.isArray(content) ? h('ul', null, content.filter(Boolean).map(line => h('li', null, line))) : content;
  return h('details', { class: 'why' }, h('summary', null, '依據'), body);
}

/**
 * 一張白話卡片：標題是名稱加 Claude 寫的短重點（head），下面一兩句說明（沒有分析時寫 WAIT），依據收在右上角。
 * when 是名稱旁的小字（例如流月的起日），extra 接在說明後面（例如這十年）。
 */
function item({ name, head, when, text, extra, basis, attrs }) {
  return h('article', { class: 'card item', ...attrs },
    h('h3', null, h('span', { class: 'k' }, name), head ? h('span', { class: 'head' }, head) : null, when ? h('span', { class: 'when' }, when) : null),
    h('p', { class: text ? 'say' : 'wait' }, text || WAIT),
    extra || null,
    basis ? why(basis) : null);
}

function starsLine(person) {
  const ming = `命宮${person.ming.branch}：${person.ming.stars}${person.ming.borrowed ? `，借對宮 ${person.ming.borrowed}` : ''}`;
  const shen = person.shen.palace === '命宮' ? '命身同宮' : `身宮${person.shen.palace}：${person.shen.stars}`;
  return `${ming} · ${shen}`;
}

/** 選家人的按鈕（個人與命盤分頁共用同一個選擇）。 */
function personChips() {
  return state.facts.people.map(p => h('button', { type: 'button', 'aria-pressed': String(p.id === state.who), onclick: () => pickPerson(p.id) }, p.name));
}
function pickPerson(id) {
  state.who = id;
  const analysis = currentAnalysis();
  renderPerson(analysis);
  renderChart();
}

/**
 * 大項的盤面依據，一行一種：宮位星曜；大限、下個大限、今年起每年流年落進來的四化，同一個來源寫在一起（例如「2027年 祿太陰・科天機」；
 * 生年四化已標在星曜上）；大限或哪一年的流年命宮走到這裡；學業加文昌文曲。
 */
function areaBasis(area, person) {
  const parts = [`${palaceWord(area.palace)}：${area.stars}${area.borrowed ? `，借對宮 ${area.borrowed}` : ''}`];
  const groups = [];
  for (const item of area.sihua.filter(item => item.source !== '生年')) {
    if (groups.at(-1)?.source === item.source) groups.at(-1).items.push(item);
    else groups.push({ source: item.source, items: [item] });
  }
  if (groups.length) parts.push(groups.map(g => `${/^\d+$/.test(g.source) ? g.source + '年' : g.source} ${g.items.map(i => i.type + i.star).join('・')}`).join('、'));
  if (area.here.length) parts.push(area.here.map(at => at === '大限' ? '現行大限在這一宮'
    : at === '下個大限' ? `下個大限（${person.nextDecade.years}）在這一宮` : `${at} 流年命宮在這一宮`).join('、'));
  if (area.scholars) parts.push(area.scholars.map(item => `${item.star}在${item.palace ? palaceWord(item.palace) : '盤外'}`).join('、'));
  return parts;
}

const ANIMALS = '鼠牛虎兔龍蛇馬羊猴雞狗豬';
const animal = branch => ANIMALS[BRANCHES.indexOf(branch)];

/** 個人分頁：第一張卡是名字、角色與使用說明（個性、需要、地雷、怎麼說），下面每個大項一張白話卡片。 */
function renderPerson(analysis) {
  $('#person-chips').replaceChildren(...personChips());
  const person = state.facts.people.find(p => p.id === state.who);
  const member = state.data.members.find(m => m.id === person.id);
  const text = personText(analysis, person.id);
  const top = h('div', { class: 'person-head' }, h('h2', null, person.name), h('span', { class: 'role' }, text?.role || person.relation));
  const chart = state.charts[person.id][state.year];
  const warnings = [clockNote(member), ...chart.warnings.map(w => plainWarning(w, chart.calendar))].filter(Boolean).map(note => h('p', { class: 'warn' }, '⚠ ' + note));
  if (person.noHour) {
    fill($('#person-view'), h('article', { class: 'card item' }, top, h('p', { class: 'say' },
      `不知道出生時辰（屬${animal(person.yearGanzhi[1])}），排不出${person.name}自己的命盤。${person.name}對家人的影響看「關係」；想找出最像的時辰，到「命盤」點 12 個時辰試試。`)),
    warnings);
    return;
  }
  // 名字、角色和使用說明（個性、需要、地雷、怎麼說）放同一張卡，命宮身宮這些收在右上角的依據
  const guide = text
    ? h('dl', { class: 'guide' }, [['個性', text.traits], ['需要', text.needs], ['地雷', text.triggers], ['怎麼說', text.talk]].map(([dt, dd]) => [h('dt', null, dt), h('dd', null, dd)]))
    : h('p', { class: 'wait' }, WAIT);
  fill($('#person-view'),
    h('article', { class: 'card item' }, top, guide,
      why([starsLine(person) + (member.guess ? '（時辰推定）' : ''), `${person.ju}・命主${person.mingZhu}・身主${person.shenZhu}`, `生年四化：${sihuaText(person.yearSihua)}`])),
    h('div', { class: 'areas' }, person.areas.map(area => {
      const words = text?.areas?.find(a => a.key === area.key);
      return item({ name: area.name, head: words?.head, text: words?.text, basis: areaBasis(area, person) });
    })),
    warnings);
}

const sihuaText = items => items.map(i => `${i.type} ${i.star}→${i.palace ? palaceWord(i.palace) : '不在盤上'}`).join('、');

/** 程式算的盤面依據（給人核對，也是送給 Claude 的資料）。不知道時辰的那一方沒有自己的盤，只列另一方看他的依據。 */
function basisItems(pair) {
  const A = nameOf(pair.a), B = nameOf(pair.b);
  const same = pair.sameYearStem ? '；同年干，生年四化相同' : '';
  const side = (self, other, v) => v ? [
    v.relationPalace ? `${self}的${palaceWord(v.relationPalace.name)}（代表${other}）：${v.relationPalace.stars}` : null,
    v.otherYear ? `${other}的生年${v.otherYear.branch}（屬${animal(v.otherYear.branch)}）落在${self}的${palaceWord(v.otherYear.palace)}：${v.otherYear.stars}` : null,
    v.otherMing ? `${other}的命宮落在${self}的${palaceWord(v.otherMing.palace)}：${v.otherMing.stars}` : null,
    v.otherShen ? `${other}的身宮落在${self}的${palaceWord(v.otherShen.palace)}：${v.otherShen.stars}` : null,
    `${other}的生年四化入${self}的盤：${sihuaText(v.otherSihua)}`,
  ].filter(Boolean) : [];
  if (pair.noHour) {
    if (!pair.aSeesB && !pair.bSeesA) return ['兩人都不知道時辰，沒有盤面依據。'];
    return [`${pair.noHour.map(nameOf).join('、')}時辰不明，只看太歲入卦${same}`, ...side(A, B, pair.aSeesB), ...side(B, A, pair.bSeesA)];
  }
  const extra = [pair.branchRelation.length ? `（${pair.branchRelation.join('、')}）` : '', same, pair.sameLayout ? '；十四主星位置相同' : ''].join('');
  return [`命宮地支 ${pair.mingBranches}${extra}`, ...side(A, B, pair.aSeesB), ...side(B, A, pair.bSeesA)];
}

/** 關係分頁：每組一張卡，先寫一句話標題和怎麼做；Claude 的理由和程式算的依據收在「依據」。 */
function renderPairs(analysis) {
  $('#pair-list').replaceChildren(...state.facts.pairs.map(pair => {
    const text = pairText(analysis, pair), none = !pair.aSeesB && !pair.bSeesA;
    const program = h('ul', null, basisItems(pair).map(line => h('li', null, line)));
    const basis = text ? h('div', null,
      h('ul', { class: 'reasons' }, (text.points || []).map(point => h('li', null, point.meaning, h('small', null, point.basis)))),
      h('p', { class: 'why-h' }, '程式算的依據'), program) : program;
    return h('article', { class: 'card item pair', id: `pair-${pair.a}-${pair.b}` },
      h('p', { class: 'kind' }, `${pair.label}・${nameOf(pair.a)} × ${nameOf(pair.b)}`),
      h('h3', null, text?.title || pair.kind),
      text ? h('p', { class: 'say' }, h('b', { class: 'do' }, '怎麼做'), text.advice) : h('p', { class: 'wait' }, none ? '兩人都不知道時辰，沒有依據。' : WAIT),
      none ? null : why(basis));
  }));
}

function yearCell(y) {
  return `流年命宮在${palaceWord(y.ming)}；${sihuaText(y.sihua)}`;
}

/**
 * 運勢分頁：年份按鈕（今年起 SPAN 年，農曆年）選一年，每個人一張卡：那一年的短重點與說明、這十年（那年已換限的寫下一個十年）；
 * 依據是流年與大限。今年、明年另列每月提醒（流月），今年從這個月起。
 */
function renderYears(analysis) {
  const facts = state.facts, text = analysis?.value.years;
  if (!facts.years.some(y => y.year === state.yearPick)) state.yearPick = facts.year;
  const year = state.yearPick, ganzhi = facts.years.find(y => y.year === year).ganzhi;
  const [first, last] = [facts.years[0], facts.years.at(-1)];
  $('#years-title').textContent = text?.title || `${first.year}–${last.year} 運勢`;
  $('#years-lead').textContent = text?.lead || '';
  $('#years-lead').hidden = !text?.lead;
  $('#year-chips').replaceChildren(...facts.years.map(y => h('button', {
    type: 'button', 'aria-pressed': String(y.year === year), onclick: () => { state.yearPick = y.year; renderYears(currentAnalysis()); },
  }, String(y.year))));
  // 農曆年和國曆年錯開：寫出這一年從哪天到哪天
  const start = newYearDay(year), end = newYearDay(year + 1);
  $('#year-span').textContent = start && end ? `農曆年 ${slash(start)}–${slash(dayBefore(end))}` : '';
  $('#years-list').replaceChildren(...facts.people.filter(person => !person.noHour).map(person => {
    const words = fits(analysis, person.id) ? text?.people?.find(p => p.id === person.id) : undefined;
    const at = state.charts[person.id][year].horoscope.decadal;
    const next = Boolean(at && person.nextDecade && at.natal_palace === person.nextDecade.palace);
    const d = !at ? null : next ? person.nextDecade : person.decade;
    // 分析當時的「下一個十年」換年後可能已經是「這十年」：照宮位對
    const was = analysis?.then?.facts.people.find(p => p.id === person.id) || person, palace = at?.natal_palace;
    const ten = palace && palace === was.nextDecade?.palace ? words?.nextDecade : palace === was.decade?.palace ? words?.decade : undefined;
    const said = words?.years?.find(item => item.year === year);
    return item({
      name: person.name, head: said?.head, text: said?.text,
      extra: ten ? h('p', { class: 'ten' }, h('b', null, !d ? '這幾年' : `${next ? '下一個十年' : '這十年'}（${d.years}）`), ten) : null,
      basis: [`${year} ${ganzhi}：${yearCell(person.years.find(item => item.year === year))}`,
        d ? `${next ? '下個大限' : '大限'} ${d.ages} 歲（${d.years}）${palaceWord(d.palace)}：${d.stars}；大限四化 ${sihuaText(d.sihua)}` : '還沒進入第一個大限'],
    });
  }));
  renderMonths(analysis, year);
}

/** 每月提醒（流月）：只排今年、明年，今年從這個月起；每月一張卡，Claude 寫全家的重點，依據是每個人的流月命宮與四化落宮。 */
function renderMonths(analysis, year) {
  const shown = year < state.facts.year + MONTH_YEARS;
  $('#months').hidden = !shown;
  if (!shown) return;
  const notes = monthNotes(analysis);
  const known = state.facts.people.filter(p => !p.noHour);
  $('#months-list').replaceChildren(...state.facts.months.filter(m => m.key.startsWith(year + '-') && m.key >= state.month).map(month => item({
    name: MONTH_NAMES[Number(month.key.slice(5)) - 1], when: `${monthDay(month.start)} 起`,
    text: notes?.find(note => note.key === month.key)?.text,
    basis: [`${month.ganzhi}月四化：${Object.entries(month.sihua).map(([type, star]) => `${star}化${type}`).join('、')}`, ...known.map(person => {
      const m = person.months.find(entry => entry.key === month.key);
      return `${person.name}：流月命宮在${palaceWord(m.ming)}；${Object.entries(m.sihua).map(([type, at]) => `化${type}→${at ? palaceWord(at) : '不在盤上'}`).join('、')}`;
    })],
  })));
}

/* 十二宮盤 */
const POS = { 子: [4, 3], 丑: [4, 2], 寅: [4, 1], 卯: [3, 1], 辰: [2, 1], 巳: [1, 1], 午: [1, 2], 未: [1, 3], 申: [1, 4], 酉: [2, 4], 戌: [3, 4], 亥: [4, 4] };
const HUA = { 祿: 'lu', 權: 'quan', 科: 'ke', 忌: 'ji' };
const short = type => (type || '').replace(/^化/, '');

function starEl(star, cls, decadal) {
  const natal = short(star.sihua), limit = decadal[star.name];
  return h('span', { class: cls }, star.name, star.brightness ? h('span', { class: 'br' }, star.brightness) : null,
    natal ? h('span', { class: `hua n ${HUA[natal]}`, title: `生年化${natal}` }, natal) : null,
    limit ? h('span', { class: `hua d ${HUA[limit]}`, title: `現行大限化${limit}` }, '限' + limit) : null);
}

/**
 * 命盤分頁：選到的家人的十二宮盤。時辰不明或推定的人多一排 12 個時辰（提示寫那個時辰的命宮個性），
 * 點一個就把時辰換成它（標推定），整站跟著重排；推定的人另列他和每位家人的關係白話。
 */
function renderChart() {
  $('#chips').replaceChildren(...personChips());
  const person = state.facts.people.find(p => p.id === state.who);
  const member = state.data.members.find(m => m.id === state.who);
  renderHours(person, member);
  // 時辰不明的人沒有命盤：收起盤和圖例，只留一行說明
  $('#chart-none').hidden = !person.noHour;
  $('#chart').parentElement.hidden = $('#charts .legend').hidden = Boolean(person.noHour);
  if (!person.noHour) drawChart(person, member, state.charts[state.who][state.year]);
}

const sketchText = s => `命宮${s.borrowed ? '無主星，借' : ''}${s.stars}（${s.traits}）；身宮在${palaceWord(s.shen)}（${s.focus}）`;

/** 時辰不明或推定的人：12 個時辰按鈕；推定的再加那個時辰的白話、「改回不知道」、和每位家人的關係。 */
function renderHours(person, member) {
  const choosing = Boolean(person.noHour || member.guess);
  $('#hours').hidden = !choosing;
  if (!choosing) return;
  $('#hour-btns').replaceChildren(...[...BRANCHES].map(branch => h('button', {
    type: 'button', 'aria-pressed': String(Boolean(member.guess) && branch === member.branch),
    title: `${BRANCH_RANGES[branch]}：${sketchText(hourSketch(memberChart({ ...member, time: '', branch }, state.year)))}`,
    onclick: () => setHour(member.id, branch),
  }, branch)));
  $('#hour-pick').hidden = !member.guess;
  const links = member.guess ? hourLinks(state.facts, person.id, member.gender === '女' ? '她' : '他') : [];
  $('#hour-links').hidden = !links.length;
  $('#hour-links').replaceChildren(...links.map(link => h('li', { title: link.detail }, h('b', null, link.name), '：', link.text)));
  if (!member.guess) return;
  $('#hour-line').textContent = `${member.branch}時（${BRANCH_RANGES[member.branch]}，推定）：${sketchText(hourSketch(state.charts[person.id][state.year]))}`;
  // 至少要有一位家人知道時辰：只剩他有命盤時不能改回不知道
  $('#unguess').hidden = !state.data.members.some(m => m.id !== member.id && knowsHour(m));
}

/** 畫一張十二宮盤。 */
function drawChart(person, member, out) {
  const C = out.chart, decade = out.horoscope.decadal;
  const decadal = Object.fromEntries((decade?.sihua || []).map(item => [item.star, short(item.type)]));
  const family = {};
  for (const other of state.facts.people) if (other.id !== person.id && !other.noHour) (family[other.ming.branch] ||= []).push(other.name);
  const cells = C.palaces.map(palace => {
    const [row, col] = POS[palace.branch];
    const cell = h('div', { class: ['cell', palace.branch === C.ming_gong.branch ? 'ming' : '', palace.branch === decade?.branch ? 'dx' : ''].join(' ').trim() },
      h('div', { class: 'st' }, palace.major_stars.map(star => starEl(star, 'maj', decadal)), palace.minor_stars.map(star => starEl(star, 'min', decadal)),
        palace.adjective_stars.length ? h('span', { class: 'adj' }, palace.adjective_stars.join(' ')) : null),
      family[palace.branch] ? h('div', null, family[palace.branch].map(name => h('span', { class: 'fam', title: `${name}的命宮落在這一宮` }, name))) : null,
      h('div', { class: 'foot' }, h('span', { class: 'pname' }, palace.name, h('small', null, palace.ganzhi), palace.is_shen_gong ? h('span', { class: 'shen', title: '身宮' }, '身') : null),
        h('span', { class: 'age' }, `${palace.decadal.start_age}–${palace.decadal.end_age}`)));
    cell.style.gridRow = row;
    cell.style.gridColumn = col;
    return cell;
  });
  const birth = `${slash(member.date)} ${correctedTime(member)?.text || member.time || `${member.branch}時（${hourRange(member)}${member.guess ? '，推定' : ''}）`}`;
  cells.push(h('div', { class: 'center' }, h('b', null, person.name),
    h('span', { title: clockNote(member) || null }, `國曆 ${birth} · ${member.gender}`),
    h('span', null, `農曆 ${out.calendar.lunar_text} ${out.calendar.hour_branch}`),
    h('span', null, `${C.wuxing_ju.name} · 命主${C.ming_zhu} · 身主${C.shen_zhu}`),
    h('span', null, `大限${C.decadal_direction}${decade ? ` · 現行 ${decade.ganzhi}（${person.decade.ages} 歲，${person.decade.years}）` : ''}`)));
  $('#chart').replaceChildren(...cells);
}

// 每百萬 token 的美元價格（輸入、輸出）與顯示名稱；伺服器改用備援模型時照實顯示。
// 快取寫入（5 分鐘）是輸入價的 1.25 倍；快取讀取在這兩個模型都是 0.05 倍（Opus 5.5 $0.20、Sonnet 5.5 $0.10）。
const MODELS = { 'claude-opus-5-5': ['Claude Opus 5.5', 4, 20], 'claude-sonnet-5-5': ['Claude Sonnet 5.5', 2, 10] };
const modelInfo = id => Object.entries(MODELS).find(([key]) => id?.startsWith(key))?.[1];
function costOf(analysis) {
  const info = modelInfo(analysis.model), u = analysis.usage;
  if (!info || !u) return '';
  const input = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) * 1.25 + (u.cache_read_input_tokens || 0) * 0.05;
  return `，約 US$${((input * info[1] + (u.output_tokens || 0) * info[2]) / 1e6).toFixed(2)}`;
}

const when = iso => {
  const at = new Date(iso);
  return `${at.getMonth() + 1}/${at.getDate()} ${at.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
};

/** 這份分析是誰寫的、何時、花多少；兩份以上時可從紀錄切換。 */
function renderMade(analysis) {
  $('#made-row').hidden = !analysis;
  if (!analysis) return;
  const list = state.data.analyses;
  const select = $('#hist');
  select.hidden = list.length < 2;
  select.disabled = Boolean(state.running);
  select.replaceChildren(...list.map(a => h('option', { value: a.at, selected: a.at === analysis.at },
    `${when(a.at)}${a.hash !== state.hash ? '（舊資料）' : updatesSince(a.version).length ? '（舊版）' : ''}`)));
  $('#made').replaceChildren(`${modelInfo(analysis.model)?.[0] || analysis.model || 'Claude'} 撰寫${list.length < 2 ? `於 ${when(analysis.at)}` : ''}${costOf(analysis)}。`,
    analysis.stale || analysis.outdated || state.running ? '' : h('button', { type: 'button', class: 'linkish', onclick: () => runAnalysis() }, '重新分析'));
}

/* ---------- Claude 分析 ---------- */

// 分析中鎖定螢幕或切到別的 App 後連線斷掉：iPhone 會斷掉背景的連線
const AWAY = '畫面關掉或切走，連線斷了';

/** 分析中不讓螢幕自動關（Screen Wake Lock）；不支援或被拒（例如低電量模式）就照常分析。切走時系統會放掉，回到畫面再要一次。 */
async function keepAwake() {
  const run = state.running;
  if (!run || run.locking || !navigator.wakeLock || document.visibilityState !== 'visible' || (run.lock && !run.lock.released)) return;
  run.locking = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (state.running === run) run.lock = lock; else lock.release().catch(() => {});
  } catch { /* 不讓就照常分析 */ } finally { run.locking = false; }
}

/** 同一支手機開著兩個畫面（Android 的主畫面 App 和瀏覽器、兩個分頁）：另一邊存了家人或分析，這邊跟著讀新的，之後存檔才不會蓋掉。 */
window.addEventListener('storage', async event => {
  if (event.key !== storage.name() || !state.key || state.running) return;
  const { data, lost } = await storage.load(state.key);
  if (!lost) { state.data = data; await refreshShown(); }
});

async function runAnalysis() {
  if (state.running) return;
  if (!state.data.members.length) { openEditor(); return; }
  const controller = new AbortController();
  const started = Date.now();
  let chars = 0;
  const tick = () => {
    const seconds = Math.round((Date.now() - started) / 1000);
    state.note = chars ? `撰寫中…${chars.toLocaleString()} 字、${seconds} 秒，請留在這個畫面` : `思考中…${seconds} 秒（四人約 2–3 分鐘），請留在這個畫面`;
    renderAsk(currentAnalysis());
  };
  const run = state.running = { controller, timer: setInterval(tick, 1000), away: false };
  state.error = false;
  tick();
  keepAwake();
  renderMade(currentAnalysis());
  const hash = state.hash, parts = state.parts, facts = state.facts;
  try {
    const result = await analyze({ apiKey: state.apiKey, baseURL: FAKE_AI, facts, today: state.today, fromMonth: state.month, signal: controller.signal, onProgress: n => { chars = n; } });
    if (!result) { state.note = '已停止，這次沒有存。'; return; }
    const other = await storage.load(state.key); // 分析這幾分鐘裡另一個畫面存的也留著
    if (!other.lost) state.data.analyses = [...state.data.analyses, ...other.data.analyses.filter(a => !state.data.analyses.some(b => b.at === a.at))];
    state.data.analyses = storage.keepAnalyses([{ hash, parts, value: result.value, ...(result.missing.length ? { missing: result.missing.length } : {}), model: result.model, usage: result.usage, version: VERSION, at: new Date().toISOString() }, ...state.data.analyses]);
    state.pick = null;
    state.note = result.cut ? `${result.cut.code === 'network' && run.away ? AWAY : result.cut.message.replace('，請再試一次。', '')}：寫好的留著，少了 ${result.missing.length} 段。` : '';
    if (!await storage.save(state.key, state.data)) { state.note = '這個瀏覽器不讓網站存資料：分析結果關掉就不見了。'; state.error = true; }
  } catch (error) {
    state.note = error.code === 'network' && run.away ? `${AWAY}：請留在這個畫面再試一次。` : error.message || String(error);
    state.error = true;
  } finally {
    clearInterval(run.timer);
    run.lock?.release().catch(() => {});
    state.running = null;
    render();
  }
}

/* ---------- 編輯家人 ---------- */

let draft = [];
const editor = () => $('#editor');

function showEditorError(message) {
  const el = $('#editor-error');
  el.textContent = message || '';
  el.hidden = !message;
  // 訊息在家人清單下面：捲到看得見（不被上下固定的標題列、按鈕列蓋住，見 .ed-error 的 scroll-margin）
  if (message) el.scrollIntoView({ block: 'nearest' });
}

/** 一排單選按鈕（性別、鐘快一小時）：options 是 [值, 字, 提示]，選了就呼叫 pick(值)。 */
function choice(cls, label, options, current, pick) {
  const buttons = options.map(([value, text, title]) => h('button', { type: 'button', title, 'aria-pressed': String(value === current), onclick: e => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    pick(value);
  } }, text));
  return h('div', { class: cls, role: 'group', 'aria-label': label }, h('span', { class: 'flabel' }, label), h('div', { class: 'seg' }, buttons));
}

function memberRow(member, index) {
  const field = (cls, label, control) => h('label', { class: cls }, h('span', null, label), control);
  const update = () => { showEditorError(''); };
  const name = h('input', { value: member.name, maxlength: 4, autocomplete: 'off', placeholder: '例如 爸爸', oninput: e => { member.name = e.target.value; update(); } });
  const relation = h('select', { onchange: e => { member.relation = e.target.value; update(); } },
    RELATIONS.map(r => h('option', { value: r, selected: r === member.relation }, r)));
  const gender = choice('f-gender', '性別', [['男', '男'], ['女', '女']], member.gender, value => { member.gender = value; update(); });
  const date = h('input', { type: 'date', value: member.date, min: MIN_DATE, max: state.today, oninput: e => { member.date = e.target.value; syncHour(); update(); } });
  // 時辰欄的選項：23–24 點的子時（存成 branch 子加 late）、12 個時辰、不知道
  const setSlot = value => {
    member.branch = value === LATE_ZI ? '子' : value;
    if (value === LATE_ZI) member.late = true; else delete member.late;
  };
  const slot = hourSlot(member);
  const branch = h('select', { title: `晚上 11 點後出生選「子 ${LATE_ZI_RANGE}」，生日照填當天；完全不知道選「${UNKNOWN_HOUR}」：排不出命盤，只用出生年看對家人的影響`, onchange: e => {
    setSlot(e.target.value);
    delete member.guess;
    if (member.time && hourSlot(member) !== e.target.value) { member.time = ''; time.value = ''; }
    syncHour();
    update();
  } }, h('option', { value: '' }, '請選'),
  h('option', { value: LATE_ZI, selected: slot === LATE_ZI, title: '晚上 11 點到 12 點出生：生日照填當天，命盤算成隔天的子時' }, `子 ${LATE_ZI_RANGE}`),
  [...BRANCHES].map(b => h('option', { value: b, selected: b === slot }, `${b} ${BRANCH_RANGES[b]}`)),
  h('option', { value: UNKNOWN_HOUR, selected: slot === UNKNOWN_HOUR }, UNKNOWN_HOUR));
  const time = h('input', { type: 'time', value: member.time, oninput: e => {
    member.time = e.target.value;
    delete member.guess;
    syncHour();
    update();
  } });
  const clock = choice('f-clock', '那時台灣的鐘快一小時', [[true, '減一小時', '1937–1945 年用日本時間，1946–1979 年有些夏天用夏令時間，減一小時才是現在的標準時間'], [false, '不減（國外出生）', '在國外出生，或填的時間已經減過']], !member.asIs, minus => {
    if (minus) delete member.asIs; else member.asIs = true;
    syncHour();
    update();
  });
  const note = h('p', { class: 'warn' });
  // 有填時間就照時間帶出時辰（以前存的時辰沒減過，打開時也在這裡換）。生日那天台灣的鐘快一小時：有填時間的出現「減一小時」那一列，只選時辰的出現提醒
  const syncHour = () => {
    if (member.time) setSlot(branch.value = hourSlot(member));
    clock.hidden = !(member.time && clockFast(member.date));
    note.textContent = '⚠ ' + clockNote(member);
    note.hidden = Boolean(member.time) || !clockNote(member);
  };
  syncHour();
  return h('fieldset', { class: 'mrow', 'aria-label': `第 ${index + 1} 位家人` },
    field('f-name', '稱呼', name), field('f-rel', '關係（對本人）', relation),
    h('div', { class: 'f-del' }, h('button', { type: 'button', class: 'del', title: '刪除這位家人', onclick: () => { draft.splice(index, 1); drawRows(); } }, '刪除')),
    gender,
    field('f-date', '國曆生日', date),
    field('f-branch', '時辰', branch),
    field('f-time', '時間（選填）', time),
    clock, note);
}

function drawRows() {
  $('#rows').replaceChildren(...draft.map(memberRow));
  $('#add').hidden = draft.length >= MAX_MEMBERS;
}

function openEditor() {
  draft = state.data.members.map(m => ({ ...m }));
  if (!draft.length) draft.push(newMember('本人'));
  showEditorError('');
  $('#code').value = '';
  drawRows();
  editor().showModal();
}

function nextRelation() {
  if (!draft.some(m => m.relation === '本人')) return '本人';
  if (!draft.some(m => m.relation === '配偶')) return '配偶';
  return '子女';
}

/** 換上新的家人資料：重排、存到這台裝置。 */
async function saveMembers(members) {
  state.data = { ...state.data, members };
  state.lost = false;
  state.pick = null;
  state.note = '';
  state.error = false;
  await refreshShown();
  if (!await storage.save(state.key, state.data)) { state.note = '這個瀏覽器不讓網站存資料：家人資料關掉就不見了。'; state.error = true; renderAsk(currentAnalysis()); }
}

async function saveEditor() {
  const members = draft.map(m => ({ ...m, name: m.name.trim() }));
  const message = problem(members, localDate());
  if (message) { showEditorError(message); return; }
  editor().close();
  await saveMembers(members);
}

/** 命盤分頁點時辰：時辰不明或推定的人（id）換成這個時辰並標推定；branch 是「不知道」時改回時辰不明。整站跟著重排、存檔。 */
async function setHour(id, branch) {
  const member = state.data.members.find(m => m.id === id);
  // 知道時辰的人不從這裡改（要改用編輯家人）
  if (!member || (knowsHour(member) && !member.guess) || member.branch === branch) return;
  const { guess, ...rest } = member;
  const next = branch === UNKNOWN_HOUR ? { ...rest, time: '', branch } : { ...rest, time: '', branch, guess: true };
  await saveMembers(state.data.members.map(m => m.id === member.id ? next : m));
  $('#hour-btns [aria-pressed=true]')?.focus();
}

function bindEditor() {
  $('#edit').addEventListener('click', openEditor);
  $('#cancel').addEventListener('click', () => editor().close());
  $('#add').addEventListener('click', () => { draft.push(newMember(nextRelation())); drawRows(); $('#rows').lastElementChild?.querySelector('input')?.focus(); });
  $('#save').addEventListener('click', saveEditor);
  $('#copy-code').addEventListener('click', async () => {
    const message = problem(draft, localDate());
    if (message) { showEditorError(message); return; }
    const link = shareLink(draft, location.href);
    try { await navigator.clipboard.writeText(link); showEditorError('已複製。用主畫面 App 的家人，要在 App 裡「編輯家人 → 分享家人」貼上。'); }
    catch { $('#code').value = link; showEditorError('無法自動複製，連結已放在下面的欄位，請自己複製。'); }
  });
  $('#import').addEventListener('click', () => {
    try {
      draft = keepIds(decodeFamily($('#code').value), state.data.members);
      drawRows();
      showEditorError(`已匯入 ${draft.length} 位家人，按「儲存並排盤」完成。`);
    } catch (error) { showEditorError(error.message); }
  });
}

/* ---------- 開啟 ---------- */

// 分享連結 #f=<家人代碼>：一開啟就從網址拿掉（重新整理或再分享都不會帶著），先記在這台裝置，登入後載入。
// 記在 localStorage 而不是分頁：家人還沒登入時，常是回 LINE 點自己的專屬連結，那會開在另一個分頁。只留一天。
const SHARED = 'ziwei:shared', SHARED_DAYS = 1;

function takeShared() {
  const params = new URLSearchParams(location.hash.slice(1));
  const code = params.get(SHARE_PARAM);
  if (!code) return;
  params.delete(SHARE_PARAM);
  const rest = params.toString();
  try { history.replaceState(history.state, '', location.pathname + location.search + (rest ? '#' + rest : '')); } catch { location.hash = rest; }
  try { localStorage.setItem(SHARED, JSON.stringify({ code, at: Date.now() })); } catch { /* 不能存就只在已登入時用得到 */ }
}

/** 還在等登入的分享代碼（過期的順便清掉）；take 為 true 時拿出來就刪。 */
function pendingShared(take) {
  try {
    const saved = JSON.parse(localStorage.getItem(SHARED) || 'null');
    if (take || saved && !(Date.now() - saved.at < SHARED_DAYS * 864e5)) localStorage.removeItem(SHARED);
    return saved && Date.now() - saved.at < SHARED_DAYS * 864e5 && typeof saved.code === 'string' ? saved.code : '';
  } catch { return ''; }
}

/** 登入後載入分享來的家人：和這台裝置的一樣就不動；這台已有別的家人時先問，免得蓋掉。 */
async function loadShared() {
  const code = pendingShared(true);
  if (!code) return;
  let members;
  try {
    members = decodeFamily(code);
    const message = problem(members, localDate());
    if (message) throw new Error('分享連結裡的家人資料不完整：' + message);
  } catch (error) {
    state.note = error.message;
    state.error = true;
    renderAsk(currentAnalysis());
    return;
  }
  const mine = state.data.members;
  if (mine.length && encodeFamily(mine) === encodeFamily(members)) return;
  if (mine.length && !confirm(`把這台裝置的家人換成分享來的 ${members.length} 位嗎？（原本的 ${mine.length} 位會被取代）`)) return;
  await saveMembers(keepIds(members, mine));
  if (!state.error) { state.note = `已載入分享的 ${members.length} 位家人。`; renderAsk(currentAnalysis()); }
}

const login = initLoginScreen($('#lock'), { onKey: async key => { if (await unlock(key, true)) { await loadShared(); firstRun(); } } });
let unlocking = false;

// 還沒有家人時直接開編輯視窗；但手機第一次登入會先出現「加到主畫面」提示，這時不開，免得蓋住提示
// （iPhone 的主畫面和 Safari 分開存資料，要先加到主畫面、從那裡開再輸入）。按「輸入家人」照樣能開。
function firstRun() {
  if (!state.data.members.length && !document.getElementById('og-bar')) openEditor();
}

function showLock(message) {
  $('#app').hidden = true;
  const code = pendingShared(false), note = $('#lock [data-share-note]');
  let count = 0;
  try { count = code ? decodeFamily(code).length : 0; } catch { /* 壞掉的代碼登入後才報錯 */ }
  note.textContent = code ? `收到分享的${count ? ` ${count} 位` : ''}家人，登入後自動載入。` : '';
  note.hidden = !code;
  login.render({ visible: true, message });
}

// 只有 404 是還沒設定（不能反過來把沒見過的狀態碼當成沒設定：那句說明會叫人重跑 setup，所有連結就得重發）。
// 連不到網站（離線、GitHub Pages 暫時 5xx、429 等）不是設定問題：記下這次開的金鑰，網路恢復、回到畫面或從快取回來時自動再開一次。
// 用同一把而不是再讀 LinkKey.current()：第一次點連結就離線時，金鑰已從網址拿掉、也還沒記住（記住的金鑰就是同一把）。
const offline = () => Object.assign(new Error('連不到網站，網路恢復後會自動再試。'), { code: 'offline' });
let retry = null;

/** 用金鑰解開 key.json、讀出這台裝置的資料；成功回傳 true。 */
async function unlock(key, fresh) {
  if (unlocking) return false;
  unlocking = true;
  login.render({ busy: true, message: '' });
  try {
    const res = await fetch('key.json', { cache: 'no-store' }).catch(() => { throw offline(); });
    if (res.status === 404) throw new Error('這個網站還沒設定好（找不到 key.json）。');
    if (!res.ok) throw offline();
    const box = await res.json().catch(error => { if (error instanceof SyntaxError) return null; throw offline(); });
    if (box?.v !== 1 || !Array.isArray(box.slots)) throw new Error('key.json 格式不對，請管理者重新執行 npm run setup 後發布。');
    const secret = JSON.parse(await LinkKey.openAny(key, box.slots, KEY_CONTEXT));
    if (typeof secret?.apiKey !== 'string') throw new Error('key.json 格式不對，請管理者重新執行 npm run setup 後發布。');
    const remembered = !fresh || await LinkKey.save(key);
    state.key = key;
    state.apiKey = secret.apiKey;
    const stored = await storage.load(key);
    state.data = stored.data;
    state.lost = stored.lost;
    if (!remembered) state.note = '這個瀏覽器無法記住登入，下次仍要用專屬連結開啟。';
    login.render({ visible: false });
    $('#app').hidden = false;
    retry = null;
  } catch (error) {
    if (error.code === 'revoked' && !fresh) await LinkKey.forget();
    retry = error.code === 'offline' ? { key, fresh } : null;
    showLock(error.message || '無法開啟');
    return false;
  } finally {
    unlocking = false;
    login.render({ busy: false });
  }
  // 登入已經成功：之後畫面出錯留在主畫面顯示，不當成登入失敗
  await refreshShown();
  return true;
}

/** 登入畫面寫著連不到網站時再開一次（網路恢復、回到畫面、從快取回來各試一次），成功就接著做登入後的事。 */
async function retryOpen() {
  if (!retry || unlocking || document.visibilityState === 'hidden') return;
  const { key, fresh } = retry;
  if (!await unlock(key, fresh)) return;
  OpenGuide.afterLogin({ fresh });
  await loadShared();
  firstRun();
}

async function boot() {
  bindEditor();
  bindTabs();
  $('#analyze').addEventListener('click', () => state.data.members.length ? runAnalysis() : openEditor());
  $('#unguess').addEventListener('click', () => setHour(state.who, UNKNOWN_HOUR));
  $('#stop').addEventListener('click', () => state.running?.controller.abort());
  // 切走：分析中記下來（連線斷了才講得出原因）。回到畫面：分析中再要一次螢幕常亮；
  // 不然登入畫面寫著連不到網站就再開一次，已開啟就看是不是換了一天
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (state.running) state.running.away = true; }
    else if (state.running) keepAwake();
    else { retryOpen(); newDay(); }
  });
  addEventListener('pageshow', () => { retryOpen(); newDay(); });
  addEventListener('online', retryOpen);
  $('#hist').addEventListener('change', event => { state.pick = event.target.value; render(); });
  // 星座圖：點家人到個人分頁，點關係到關係分頁的那一組
  $('#sky').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    event.preventDefault();
    if (link.dataset.pair) {
      showTab('pairs');
      document.getElementById(link.dataset.pair)?.scrollIntoView({ block: 'start' });
    } else if (link.dataset.id) {
      pickPerson(link.dataset.id);
      showTab('person');
      window.scrollTo(0, 0);
    }
  });
  new ResizeObserver(() => { if (state.facts) renderSky(currentAnalysis()); }).observe($('#sky'));
  // LINE 等內建瀏覽器點開分享連結：家人是在外部瀏覽器登入的，轉去那裡開同一個網址。LINE 已帶參數還留在這裡
  // （舊版 LINE 或回到這頁）就不再轉，免得來回跳；轉不過去時照常開，登入畫面會寫收到分享。
  const browser = OpenGuide.info();
  if (browser.app && new URLSearchParams(location.hash.slice(1)).has(SHARE_PARAM)
    && !(browser.app === 'LINE' && new URL(location.href).searchParams.has(EXTERNAL_PARAM))) location.replace(OpenGuide.externalUrl(location.href, browser));
  // LINE 等內建瀏覽器帶著連結開啟：先請使用者改用瀏覽器，選「先在這裡使用」才讀金鑰。
  await OpenGuide.gate();
  takeShared();
  // 頁面開著時又點了分享連結（只改 hash）：重新開啟才會載入
  addEventListener('hashchange', () => { if (new URLSearchParams(location.hash.slice(1)).has(SHARE_PARAM)) location.reload(); });
  let found;
  try { found = await LinkKey.current(); } catch (error) { showLock(error.message); return; }
  if (!found) { showLock(''); return; }
  if (await unlock(found.key, found.fresh)) {
    OpenGuide.afterLogin({ fresh: found.fresh });
    await loadShared();
    firstRun();
  }
}

boot();
