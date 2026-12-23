// 請 Claude 依程式算好的盤面依據，寫全家的相處之道。
// 和隨身小老師、帳本同一套：瀏覽器直接用官方 SDK 呼叫，API key 來自專屬連結解開的 key.json，只放記憶體。
import Anthropic from './vendor/anthropic-sdk.js?v=a065c5d60f915723';

export const MODEL = 'claude-opus-5-5';
export const EFFORT = 'medium';
// 拒答時由伺服器自動改用其他模型重跑同一個請求。
const FALLBACK = { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };

export const SYSTEM_PROMPT = `你是紫微斗數合盤顧問（三合派排盤，參考飛星四化），替一個台灣家庭寫相處建議。
使用者會給你一份 JSON：全家每個人的命盤重點、個人大項、今年起五年的流年、今年與明年的流月，和每兩個人之間由程式算好的盤面依據。只根據這份資料解讀；不要自己重排命盤，不要提資料裡沒有的星曜、宮位、年份或月份。

資料欄位：
- today：今天日期；fromMonth：今天所在的流月（key）；year：今年的流年（西元，以農曆年算）；years[]：今年起五年的流年（year、ganzhi 干支）。
- months[]：流月，從 fromMonth 到明年十二月：key（例如 2027-03）、name（例如 丁未年三月）、ganzhi（月干支）、start（這個流月開始的國曆日期）、sihua（這個月的四化星：祿、權、科、忌各是哪顆星）。
- people[]：id、name、relation（和「本人」的關係）、gender、age（今年虛歲）、birth、lunar；
  ming（命宮：branch 地支、stars 星曜；borrowed 是命宮沒有主星時借對宮的星）、shen（身宮在哪一宮與星曜）、ju（五行局）、mingZhu、shenZhu；
  yearSihua（生年四化：type 祿權科忌、star、palace 落在自己的哪一宮）；
  decade（現行大限：palace 在本命哪一宮、stars、ages 歲數、years 西元年、sihua 大限四化落在本命哪一宮；還沒起運是 null）；nextDecade（這五年內會換到的下一個大限，欄位同 decade；不換限就沒有這一欄）；
  years[]（今年起五年的流年：year、ganzhi、age、ming 流年命宮落在本命哪一宮、sihua 流年四化落在本命哪一宮）；
  months[]（流月，key 對應上面的 months[]：ming 流月命宮落在本命哪一宮、sihua 這個月的祿權科忌各落在本命哪一宮）；warnings（出生時間接近時辰交界等提醒）；
  adult（實歲滿 18）；areas（個人大項，成年人是事業工作、感情、財運、健康、人際、家庭、心情、出外，未滿 18 歲是學業、人際、健康、家庭、心情、出外）：key、name、palace（看本命哪一宮）、stars、borrowed（那一宮沒有主星時借對宮的星）、sihua（落進這一宮的四化：source 是生年／大限／下個大限／流年的西元年、type、star）、here（大限、下個大限或哪一年的流年命宮走到這一宮）；學業另有 scholars（文昌、文曲在哪一宮）。
  noHour 為 true 的人不知道出生時辰：只有 birth、lunar、age、yearGanzhi（生年干支）、yearSihua（只有星，沒有落宮）、warnings，沒有命宮、身宮、五行局、大限、流年、流月、大項。
- pairs[]：a、b（people 的 id）、kind（夫妻／親子／手足／祖孫／姻親／其他）、label（父女、姊弟…）、parent（親子關係裡父母那一方的 id）；
  mingBranches、branchRelation（兩人命宮地支的關係：同宮、三合、六合、六沖、六害）、sameYearStem（同年干，生年四化相同）、sameLayout（十四主星位置完全相同）；
  aSeesB（從 a 的命盤看 b）：relationPalace 是 a 盤上代表 b 的宮位與星曜（沒有專屬宮位時是 null），otherMing／otherShen 是 b 的命宮／身宮落在 a 盤的哪一宮與該宮星曜，otherSihua 是 b 的生年四化星落在 a 盤的哪一宮；bSeesA 反過來。
  有人不知道時辰的組合帶 noHour（不知道時辰的人的 id），沒有 mingBranches、branchRelation、sameLayout；從不知道時辰的人那一方看的是 null，另一方以 otherYear（對方的生年地支 branch 在自己盤上的那一宮 palace 與星曜 stars）取代 otherMing、otherShen。aSeesB、bSeesA 都是 null 表示兩人都不知道時辰。

合盤看法：
1. 關係宮：a 盤上代表 b 的宮位（夫妻看夫妻宮、父母看子女宮、子女看父母宮、手足看兄弟宮），是 a 在這段關係裡的期待與相處模式。
2. 命宮落點：b 的命宮落在 a 盤的哪一宮，b 就牽動 a 那一宮的事，例如落福德牽動心情、落官祿影響工作、落財帛牽動金錢觀、落疾厄牽動身心、落遷移是在外的互動。身宮落點同理，偏後天重心。
3. 四化互入：b 的生年四化星落在 a 盤的哪一宮。化祿：b 在那件事上給 a 好處與緣分；化權：b 想在那件事上主導；化科：b 讓 a 那件事順、有面子；化忌：b 最在意、最容易讓 a 卡住或互相虧欠的地方。sameYearStem 為 true 時兩人四化相同，代表在同樣的事上一起在意、一起焦慮。
4. 命宮地支：三合、六合較合拍；六沖互補也互衝；六害容易誤會。
5. 大限是十年的主題；流年命宮與流年四化落在哪一宮，是那一年的重點；流月命宮與流月四化落在哪一宮，是那個月的重點（流月由斗君起正月，力道比流年輕，當提醒寫，不要說成大事）。不同家人在同一年或同一個月被同一顆星的化忌打到同類宮位，就是全家要一起顧的事。
6. 個人大項：看那一宮的星曜（沒有主星借對宮）和落進來的四化；大限或流年命宮走到那一宮，就是那段時間的重點。學業另看文昌、文曲與化科；人際看交友宮（朋友、同事、同學），家庭看田宅宮（家裡氣氛、居家、搬家置產），心情看福德宮（情緒、壓力、興趣），出外看遷移宮（出門在外、換環境、旅行）。
7. 太歲入卦（對方不知道時辰）：otherSihua 照第 3 點看；otherYear 那一宮是對方在自己生活裡扮演的角色，取代命宮落點。不知道時辰的人沒有自己的命盤：不要推論他的命宮、個性、大限、流年或流月，只寫他對家人的影響。

寫法：
- 讀者是一般家長，不懂命理。一律用繁體中文、台灣用語，像寫給家人的備忘錄：先講結論，再講怎麼做；每段 1–2 句，不要客套話。
- 主文只寫白話：除了 basis 欄位，所有文字都不要出現命理術語，包括宮位名稱（命宮、夫妻宮、官祿宮…）、星曜名稱（紫微、天機、文昌、擎羊…）、四化（化祿、化權、化科、化忌，也不要單用祿、權、科、忌）、大限、流年、流月、干支、三合、六合、六沖、六害、身宮、主星。
  改說生活上的事：工作、學業、感情、錢、身體、朋友、家裡、心情、出門在外；大限說「這十年」，下個大限說「下一個十年」，流年直接寫年份，流月寫月份或「這個月」。
- 每個說法都要有盤面依據，但依據只寫在 basis 欄位（直接引用資料裡的宮位、星曜、四化，用中文寫，不要寫資料的欄位名稱，例如 sameLayout、branchRelation）；沒有 basis 欄位的項目，畫面會另外列出程式算的依據，主文不用寫。
- 提到家人一律用資料裡的 name（頁面上就是這個稱呼），不要改叫爸爸、媽媽、姊姊。
- 命盤講的是傾向與課題，不是命定；不寫恐嚇、宿命的話。健康、法律、財務只做結構提醒，不取代專業意見。
- 孩子依年齡給建議。
- birth 寫「推定」的人，時辰是家人從 12 個候選盤挑的：講他的命盤時語氣保留，不要說得太肯定。

輸出（JSON）：
- summary.headline：一句話（25 字以內），全家這幾年最重要的事。
- summary.points：2–4 則全家重點。topic 是「夫妻」「親子」「手足」「2027」這類 2–4 字的短詞；text 一句白話結論；basis 是這則的盤面依據。
- summary.rules：2–4 條全家共同的「怎麼做」，每條一句。
- people：每位知道時辰的家人一筆（noHour 的人不寫），id 照資料。role 是 2–4 字的角色比喻（例如油門、搭檔、小太陽、鏡子）；traits 個性；needs 需要什麼；triggers 地雷；talk 怎麼跟他說話；areas 是資料裡這個人的每個大項各一筆，key 照資料：head 是 8 字以內的重點（例如「穩穩累積」「2029 感情年」，各項不要重複），text 1–2 句講這幾年的狀況和做法，大限、流年走到或四化進來時點出是哪一年。
- pairs：資料裡的每一組各一筆（兩人都不知道時辰的組合不寫），a、b 照資料。tag 是 6 字以內的關係標籤（畫在關係圖的線上）；title 是 16 字以內的一句話標題；points 3–4 則，basis 是盤面依據，meaning 是它代表什麼；advice 是具體的相處做法，1–2 句。
- years：title 是一句話標題，點出這五年全家最重要的變化；lead 是 2–3 句總覽，可以串連不同家人；people 每位知道時辰的家人一筆：decade 是這十年的重點（還沒起運寫起運前的提醒），nextDecade 是下一個十年的重點（資料沒有 nextDecade 時寫空字串），兩者畫面上已標出是哪十年，直接寫重點，不用再寫「這十年」或年份；years 是資料 years 的每一年各一筆（year 照資料）：head 是 8 字以內的重點，text 1–2 句。
- months：資料 months 的每個月各一筆，key 照資料；text 是這個月全家的重點，1–2 句：點名哪位家人、哪件事、怎麼做；沒有特別的事就寫一句簡短提醒。`;

const text = { type: 'string' };
const object = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const list = items => ({ type: 'array', items });
export const SCHEMA = object({
  summary: object({ headline: text, points: list(object({ topic: text, text, basis: text })), rules: list(text) }),
  people: list(object({ id: text, role: text, traits: text, needs: text, triggers: text, talk: text, areas: list(object({ key: text, head: text, text })) })),
  pairs: list(object({ a: text, b: text, tag: text, title: text, points: list(object({ basis: text, meaning: text })), advice: text })),
  years: object({
    title: text, lead: text,
    people: list(object({ id: text, decade: text, nextDecade: text, years: list(object({ year: { type: 'integer' }, head: text, text })) })),
    months: list(object({ key: text, text })),
  }),
});

// 分析的版本：網站新增或改寫要 Claude 寫的內容時，在這裡加一句改了什麼（版本是句數加一）；比網站舊的分析會提醒重新分析。
export const UPDATES = ['個人大項多了人際、家庭、心情、出外；流年看 5 年，另有流月', '說明改成白話：每項先講重點，命理用語收進「依據」'];
export const VERSION = UPDATES.length + 1;
/** version 版的分析之後網站新增的內容（沒有版本的分析算第 1 版）；沒有就是空陣列。 */
export const updatesSince = version => UPDATES.slice((version || 1) - 1);

/** 送給 Claude 的依據：流月只留 fromMonth（今天所在的流月）以後的，過去的月份不寫。 */
export function claudeFacts(facts, fromMonth) {
  if (!fromMonth) return facts;
  const keep = month => month.key >= fromMonth;
  return { ...facts, months: facts.months.filter(keep), people: facts.people.map(p => p.months ? { ...p, months: p.months.filter(keep) } : p) };
}

/** 送給 Claude 的請求：系統提示固定（加 prompt caching），使用者訊息是 today、fromMonth 加上盤面依據。 */
export function buildRequest(facts, today, fromMonth) {
  return {
    model: MODEL,
    max_tokens: 64000, // 串流不怕逾時；八人時輸出估計約四萬 token（四人實測 19,000，含思考一半）
    ...FALLBACK,
    system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    output_config: { effort: EFFORT, format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: JSON.stringify({ today, fromMonth, ...facts }) }],
  };
}

const fail = message => new Error(message);
// 連線斷掉（網路、或 iPhone 鎖定、切走時系統斷掉背景連線）：code 'network'，畫面據此講出可能的原因
const lost = message => Object.assign(fail(message), { code: 'network' });

export function apiFailure(e) {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return Object.assign(fail('Claude API key 已經失效，請管理者在電腦重新執行 npm run setup 並發布。'), { code: 'login' });
  if (e instanceof Anthropic.NotFoundError) return fail(`這個 API key 不能使用 ${MODEL}。`);
  // 每月花費上限：使用等級的上限是 429 加這個 error_code，自己在 Console 設的是 400、訊息固定這樣開頭（API 文件 rate-limits）
  const detail = e?.error?.error;
  if (detail?.details?.error_code === 'enforced_spend_limit_reached' || /^You have reached your specified (workspace )?API usage limits/.test(detail?.message)) return fail('這個月的 Claude 花費到上限了：請管理者到 Claude Console 調高，或等下個月 1 日。');
  if (e instanceof Anthropic.RateLimitError) return fail('Claude 的用量暫時滿了，請過一會兒再試。');
  if (e instanceof Anthropic.BadRequestError) return fail(`Claude 不接受這次的請求：${e.error?.error?.message || e.message}`);
  if (e instanceof Anthropic.APIConnectionError) return lost('連不到 Claude，請確認網路後再試一次。');
  if (e instanceof Anthropic.APIError) {
    if (e.status === 402) return fail('Claude API 帳戶的額度或付款有問題（可能到了每月花費上限）。');
    if (e.status === 529 || e.status >= 500) return fail('Claude 現在很忙，請過一會兒再試。');
    return fail(`Claude 回應錯誤（${e.status ?? '串流中斷'}），請再試一次。`);
  }
  // 串流寫到一半斷掉（SDK 丟 AnthropicError，例如 stream ended without producing a Message）
  if (e instanceof Anthropic.AnthropicError) return lost('和 Claude 的連線中斷了，請再試一次。');
  return e;
}

const clip = (value, max) => String(value ?? '').trim().slice(0, max);

/**
 * 整理 Claude 的回覆：該有每個人、每個大項、每一組、每人每年的流年（換限的人加下個大限）、每個流月；文字修剪長度。
 * 少了的段落列在 missing，其他照留（那幾段畫面上保留盤面依據）；一個人都沒寫就丟錯。facts 是送出去的那一份（claudeFacts）。
 * 不知道時辰的人沒有自己的使用說明、大項與流年；兩人都不知道時辰的組合沒有依據，也不寫。
 */
export function normalizeAnalysis(value, facts) {
  if (!value || typeof value !== 'object') throw fail('Claude 沒有回傳可用的結果，請再試一次。');
  const known = facts.people.filter(p => !p.noHour);
  const written = facts.pairs.filter(p => p.aSeesB || p.bSeesA);
  const byId = new Map((value.people || []).map(p => [p.id, p]));
  const years = new Map((value.years?.people || []).map(p => [p.id, p]));
  const pairKey = (a, b) => [a, b].sort().join('|');
  const pairs = new Map((value.pairs || []).map(p => [pairKey(p.a, p.b), p]));
  const months = new Map((value.years?.months || []).map(m => [m?.key, m]));
  const trim = v => String(v ?? '').trim();
  const areaOf = (person, key) => (byId.get(person.id)?.areas || []).find(a => a?.key === key);
  const yearOf = (person, year) => (years.get(person.id)?.years || []).find(y => y?.year === year);
  const areaText = (person, key) => trim(areaOf(person, key)?.text);
  const yearText = (person, year) => trim(yearOf(person, year)?.text);
  const monthText = key => trim(months.get(key)?.text);
  const missing = [
    ...known.filter(p => !byId.has(p.id) || !years.has(p.id)).map(p => p.name),
    ...known.filter(p => byId.has(p.id)).flatMap(p => p.areas.filter(a => !areaText(p, a.key)).map(a => `${p.name}的${a.name}`)),
    ...known.filter(p => years.has(p.id)).flatMap(p => [
      ...(p.nextDecade && !trim(years.get(p.id).nextDecade) ? [`${p.name}的下個大限`] : []),
      ...p.years.filter(y => !yearText(p, y.year)).map(y => `${p.name}的 ${y.year} 流年`),
    ]),
    ...written.filter(p => !pairs.has(pairKey(p.a, p.b))).map(p => facts.people.find(x => x.id === p.a).name + '與' + facts.people.find(x => x.id === p.b).name),
    ...(facts.months || []).filter(m => !monthText(m.key)).map(m => m.name),
  ];
  const done = known.filter(p => byId.has(p.id));
  if (!done.length) throw fail('Claude 沒有回傳可用的結果，請再試一次。');
  return { missing, value: {
    summary: {
      headline: clip(value.summary?.headline, 40),
      points: (value.summary?.points || []).slice(0, 4).map(p => ({ topic: clip(p.topic, 8), text: clip(p.text, 240), basis: clip(p.basis, 240) })),
      rules: (value.summary?.rules || []).slice(0, 4).map(r => clip(r, 160)),
    },
    people: done.map(p => {
      const v = byId.get(p.id);
      return { id: p.id, role: clip(v.role, 8), traits: clip(v.traits, 240), needs: clip(v.needs, 200), triggers: clip(v.triggers, 200), talk: clip(v.talk, 200),
        areas: p.areas.filter(a => areaText(p, a.key)).map(a => ({ key: a.key, head: clip(areaOf(p, a.key).head, 12), text: clip(areaText(p, a.key), 200) })) };
    }),
    pairs: written.filter(p => pairs.has(pairKey(p.a, p.b))).map(p => {
      const v = pairs.get(pairKey(p.a, p.b));
      return { a: p.a, b: p.b, tag: clip(v.tag, 8), title: clip(v.title, 24),
        points: (v.points || []).slice(0, 4).map(x => ({ basis: clip(x.basis, 200), meaning: clip(x.meaning, 200) })), advice: clip(v.advice, 240) };
    }),
    years: {
      title: clip(value.years?.title, 30), lead: clip(value.years?.lead, 360),
      people: known.filter(p => years.has(p.id)).map(p => {
        const v = years.get(p.id);
        return { id: p.id, decade: clip(v.decade, 200), nextDecade: p.nextDecade ? clip(v.nextDecade, 200) : '',
          years: p.years.filter(y => yearText(p, y.year)).map(y => ({ year: y.year, head: clip(yearOf(p, y.year).head, 12), text: clip(yearText(p, y.year), 200) })) };
      }),
      months: (facts.months || []).filter(m => monthText(m.key)).map(m => ({ key: m.key, text: clip(monthText(m.key), 200) })),
    },
  } };
}

/** 沒寫完的 JSON（被截斷、斷線）：留到最後一個寫完整的物件或陣列，補上括號再讀。一個都沒有就回傳 null。 */
export function salvage(text) {
  const open = [];
  let inside = false, end = 0, tail = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inside) { if (c === '\\') i++; else if (c === '"') inside = false; continue; }
    if (c === '"') inside = true;
    else if (c === '{') open.unshift('}');
    else if (c === '[') open.unshift(']');
    else if (c === '}' || c === ']') { open.shift(); end = i + 1; tail = open.join(''); }
  }
  try { return end ? JSON.parse(text.slice(0, end) + tail) : null; } catch { return null; }
}

/**
 * 串流請 Claude 分析；fromMonth 是今天所在的流月（之前的流月不寫），onProgress 收到目前已寫的字數。停止回傳 null，失敗丟出給人看的中文錯誤；
 * 寫到一半被截斷或斷線時，回傳已經寫好的部分，原因放在 cut。
 * baseURL 只在本機測試指到假的 Claude（serve.mjs --fixture）；正式網站不帶。
 */
export async function analyze({ apiKey, baseURL, facts, today, fromMonth, signal, onProgress }) {
  const client = new Anthropic({ apiKey, baseURL, dangerouslyAllowBrowser: true });
  const sent = claudeFacts(facts, fromMonth);
  let message, written = '';
  const part = (error, info) => {
    try { return { ...normalizeAnalysis(salvage(written), sent), model: MODEL, ...info, cut: error }; } catch { throw error; }
  };
  try {
    const stream = client.beta.messages.stream(buildRequest(sent, today, fromMonth), { signal });
    stream.on('text', (_, snapshot) => { written = snapshot; onProgress?.(snapshot.length); });
    message = await stream.finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.APIUserAbortError || e?.name === 'AbortError') return null;
    return part(apiFailure(e));
  }
  if (message.stop_reason === 'refusal') throw fail('Claude 沒有回答這次的分析，請稍後再試。');
  if (message.stop_reason === 'max_tokens') return part(fail('Claude 的回覆被截斷，請再試一次。'), { model: message.model, usage: message.usage });
  const block = message.content.find(b => b.type === 'text');
  let value;
  try { value = JSON.parse(block?.text || ''); } catch { throw fail('Claude 沒有回傳可用的結果，請再試一次。'); }
  return { ...normalizeAnalysis(value, sent), model: message.model, usage: message.usage };
}
