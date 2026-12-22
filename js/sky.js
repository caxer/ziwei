// 全家星座圖的版面（只算位置，不碰 DOM，app.js 照著畫）：每位家人一顆星，依輩分分上下排；每兩人一條線，線上一個標籤。
// 每條線都要有標籤：先放完整的（Claude 的 tag），放不下改用短稱呼（父女、祖孫…），再放不下就把圖拉高重排。

const GENERATION = { 父母: 0, 配偶父母: 0, 本人: 1, 配偶: 1, 兄弟姊妹: 1, 其他: 1, 子女: 2 };
const ORDER = { 本人: 0, 配偶: 1, 兄弟姊妹: 2, 其他: 3, 父母: 0, 配偶父母: 1, 子女: 0 };
const KIND_ORDER = ['夫妻', '親子', '手足', '祖孫', '姻親', '其他'];
// 標籤在線上的位置（0 是 a 那端、1 是 b 那端）：從中點往兩端，每 2% 試一次
const SPOTS = [0.5, ...Array.from({ length: 19 }, (_, i) => [0.48 - i * 0.02, 0.52 + i * 0.02]).flat()].map(t => Math.round(t * 100) / 100);
// 手機（圖寬不到 480）的星、字、標籤都小一號：r 星的半徑、gap 星外留白、ch 標籤每字寬、pad 標籤左右內距、pill 標籤高、sub 星下那行的字級
const SIZES = {
  small: { r: 28, gap: 6, ch: 12, pad: 12, pill: 26, sub: 12 },
  large: { r: 34, gap: 8, ch: 14, pad: 22, pill: 30, sub: 13 },
};
const STEP = 20;
// 每條線和它的標籤同一色；星座圖底色在深淺主題都是深紫，所以只要一組亮色
export const SKY_COLORS = ['#ffb86b', '#7fd8ff', '#ff8fb1', '#9be88a', '#f5e07a', '#c3a6ff', '#6fe0cc', '#ff7a6b'];

const chars = text => [...text].length;
const overlap = ([a, b, c, d], [e, f, g, k]) => Math.max(0, Math.min(c, g) - Math.max(a, e)) * Math.max(0, Math.min(d, k) - Math.max(b, f));
/** 方框 [左, 上, 右, 下] 有沒有碰到圓（圓心 x、y，半徑 r）。 */
const touches = ([a, b, c, d], [x, y, r]) => (Math.max(a, Math.min(x, c)) - x) ** 2 + (Math.max(b, Math.min(y, d)) - y) ** 2 < r * r;

/** 每位家人在圖上的相對位置（0–1）：上排父母、中排本人這一輩、下排子女。同排三人以上時隔一位往內錯開（四人以上錯多一點），長線才不會穿過中間那位、相鄰兩人之間也有地方放標籤。 */
function seats(members) {
  const rows = [0, 1, 2].map(g => members.filter(m => GENERATION[m.relation] === g)
    .sort((a, b) => ORDER[a.relation] - ORDER[b.relation] || a.date.localeCompare(b.date))).filter(row => row.length);
  const ys = { 1: [0.5], 2: [0.22, 0.76], 3: [0.16, 0.5, 0.84] }[rows.length];
  const at = {};
  rows.forEach((row, r) => row.forEach((m, i) => {
    const shift = row.length >= 3 && i % 2 ? (ys[r] > 0.5 ? -1 : 1) * (row.length >= 4 ? 0.11 : 0.07) : 0;
    at[m.id] = { x: row.length === 1 ? 0.5 : 0.14 + 0.72 * i / (row.length - 1), y: ys[r] + shift };
  }));
  return at;
}

/**
 * a 到 b 的線（二次曲線，控制點 c 在兩人連線的中垂線上，bend 0 就是直線）。直線會穿過別人的星時，往兩側一次比一次彎，
 * 用第一條不碰到別人、不出圖的弧。回傳 { c, nx, ny（連線的法向量）, at(t)（線上的點）, d（SVG path） }。
 */
function edgeOf(p, q, others, r, W, H) {
  const length = Math.hypot(q.x - p.x, q.y - p.y) || 1, nx = -(q.y - p.y) / length, ny = (q.x - p.x) / length;
  const make = bend => {
    const c = { x: (p.x + q.x) / 2 + nx * bend, y: (p.y + q.y) / 2 + ny * bend };
    const at = t => ({ x: (1 - t) ** 2 * p.x + 2 * (1 - t) * t * c.x + t * t * q.x, y: (1 - t) ** 2 * p.y + 2 * (1 - t) * t * c.y + t * t * q.y });
    return { c, nx, ny, at, d: bend ? `M${p.x} ${p.y}Q${c.x} ${c.y} ${q.x} ${q.y}` : `M${p.x} ${p.y}L${q.x} ${q.y}` };
  };
  const clear = edge => Array.from({ length: 41 }, (_, i) => edge.at(i / 40)).every(pt =>
    pt.x >= 4 && pt.x <= W - 4 && pt.y >= 4 && pt.y <= H - 4 && others.every(o => Math.hypot(pt.x - o.x, pt.y - o.y) > r + 6));
  for (const bend of [0, 50, -50, 80, -80, 110, -110, 140, -140]) {
    const edge = make(bend);
    if (clear(edge)) return edge;
  }
  return make(0);
}

/** 高度 H 時排一次：星與星下的字先占位，標籤照關係種類的順序一條條找空位（完整的放不下改短的）。 */
function arrange(members, subs, pairs, W, H, size) {
  const seat = seats(members);
  const nodes = {}, boxes = [], stars = [];
  for (const m of members) {
    const x = seat[m.id].x * W, y = seat[m.id].y * H;
    const ty = seat[m.id].y < 0.5 ? y - size.r - 10 : y + size.r + size.sub + 7, tw = chars(subs[m.id] || '') * size.sub + 12;
    nodes[m.id] = { x, y, ty };
    stars.push([x, y, size.r]);
    boxes.push([x - size.r - size.gap, y - size.r - size.gap, x + size.r + size.gap, y + size.r + size.gap], [x - tw / 2, ty - size.sub - 4, x + tw / 2, ty + 6]);
  }
  const edges = Object.fromEntries(pairs.map(pair => [`${pair.a}-${pair.b}`,
    edgeOf(nodes[pair.a], nodes[pair.b], members.filter(m => m.id !== pair.a && m.id !== pair.b).map(m => nodes[m.id]), size.r, W, H)]));
  // t 是在線上的位置；off 是往線的旁邊移幾 px（線上放不下時才用）
  const pillAt = (pair, text, t, off = 0) => {
    const edge = edges[`${pair.a}-${pair.b}`], spot = edge.at(t);
    const x = spot.x + edge.nx * off, y = spot.y + edge.ny * off, w = chars(text) * size.ch + size.pad, h = size.pill;
    return { a: pair.a, b: pair.b, text, full: pair.full, x, y, w, h, box: [x - w / 2 - 3, y - h / 2 - 2, x + w / 2 + 3, y + h / 2 + 2] };
  };
  const free = ({ box }) => box[0] >= 0 && box[1] >= 0 && box[2] <= W && box[3] <= H && boxes.every(b => !overlap(b, box));
  const pills = [], missing = [];
  for (const pair of pairs) {
    let pill;
    for (const text of new Set([pair.full, pair.short])) if (!pill) pill = SPOTS.map(t => pillAt(pair, text, t)).find(free);
    if (pill) { pills.push(pill); boxes.push(pill.box); } else missing.push(pair);
  }
  return { H, nodes, edges, boxes, stars, pills, missing, pillAt, free };
}

/**
 * 每條線配一色（SKY_COLORS 的序號）：標籤旁邊有別條線經過時，兩條線一定不同色，才看得出標籤是哪條線的；
 * 從同一顆星出去的線也盡量不同色。依限制多寡排序後逐條挑，挑不出不衝突的就用衝突最少的。
 */
function colorOf(edges, pills) {
  const keys = Object.keys(edges), must = {}, soft = {};
  for (const key of keys) { must[key] = new Set(); soft[key] = new Set(); }
  const points = Object.fromEntries(keys.map(key => [key, Array.from({ length: 61 }, (_, i) => edges[key].at(i / 60))]));
  for (const pill of pills) {
    const own = `${pill.a}-${pill.b}`, [l, t, r, b] = pill.box, m = 8;
    for (const key of keys) if (key !== own && points[key].some(pt => pt.x > l - m && pt.x < r + m && pt.y > t - m && pt.y < b + m)) {
      must[own].add(key); must[key].add(own);
    }
  }
  for (const p of keys) for (const q of keys) if (p !== q && p.split('-').some(id => q.split('-').includes(id))) soft[p].add(q);
  const color = {}, used = SKY_COLORS.map(() => 0);
  for (const key of [...keys].sort((p, q) => must[q].size - must[p].size || soft[q].size - soft[p].size)) {
    const clash = (set, i) => [...set].filter(k => color[k] === i).length;
    const cost = i => clash(must[key], i) * 1000 + clash(soft[key], i) * 10 + used[i];
    const pick = SKY_COLORS.map((_, i) => i).reduce((i, j) => cost(j) < cost(i) ? j : i);
    color[key] = pick;
    used[pick]++;
  }
  return color;
}

/**
 * 整張圖的版面。members 是家人（id、relation、date），subs 是每人星下那行字（{ id: 字 }），
 * pairs 是 [{ a, b, kind, full（完整標籤）, short（短稱呼） }]，W 是圖寬。
 * 回傳 { W, H, small, r, nodes: { id: { x, y, ty（星下那行字的基線） } }, edges: { 'a-b': { d（SVG path）, c（控制點）, color（SKY_COLORS 的序號） } },
 * pills: [{ a, b, text, full, x, y, w, h }], boxes（占用的範圍，背景星星要避開） }。
 */
export function skyPlan({ members, subs, pairs, W }) {
  const small = W < 480, size = small ? SIZES.small : SIZES.large;
  const first = Math.round(Math.min(460, Math.max(360, W * 0.78))), most = Math.max(first, Math.round(W * (small ? 2.4 : 1.5)));
  const ordered = [...pairs].sort((p, q) => KIND_ORDER.indexOf(p.kind) - KIND_ORDER.indexOf(q.kind));
  let best;
  for (let H = first; H <= most; H += STEP) {
    const plan = arrange(members, subs, ordered, W, H, size);
    if (!best || plan.missing.length < best.missing.length) best = plan;
    if (!plan.missing.length) break;
  }
  // 拉到最高還有放不下的（一排擠太多人時）：用短稱呼，先找線旁邊的空位，再不行擺在重疊最少的地方；寧可疊一點也不少一條，但不蓋到人的星
  for (const pair of best.missing) {
    const near = [1, -1, 1.6, -1.6, 2.2, -2.2].flatMap(k => SPOTS.map(t => best.pillAt(pair, pair.short, t, k * size.pill)));
    const cost = pill => best.boxes.reduce((sum, b) => sum + overlap(b, pill.box), 0) + (best.stars.some(star => touches(pill.box, star)) ? 1e9 : 0);
    const pill = near.find(best.free) || [...SPOTS.map(t => best.pillAt(pair, pair.short, t)), ...near].reduce((p, q) => cost(q) < cost(p) ? q : p);
    best.pills.push(pill);
    best.boxes.push(pill.box);
  }
  const colors = colorOf(best.edges, best.pills);
  const edges = Object.fromEntries(Object.entries(best.edges).map(([key, { d, c }]) => [key, { d, c, color: colors[key] }]));
  return { W, H: best.H, small, r: size.r, nodes: best.nodes, edges, pills: best.pills, boxes: best.boxes };
}
