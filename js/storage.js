// 家人資料與 Claude 的分析只存在這台裝置（各看各的）：用專屬連結的金鑰加密後放 localStorage。
// caxer.github.io 上的網站共用同一個網域，名稱加上網站目錄，不會和其他網站的資料混在一起。
import './link-key.js?v=b5aceb4669728f9d';

const name = () => 'ziwei:' + new URL('./', location.href).pathname + ':data';
const CONTEXT = 'ziwei/data/v1';
export const KEEP = 5; // 保留最近 5 份分析：同一家人可以切換比較，家人或年份改過又改回來時也不必重花一次

export const EMPTY = Object.freeze({ v: 1, members: [], analyses: Object.freeze([]) });

/**
 * 分析紀錄整理成由新到舊、最多 KEEP 份的陣列：[{ hash（盤面依據指紋）, parts（每人、每組關係與流月的指紋）, value, model, usage, version（分析版本，見 ai.js 的 UPDATES；沒有就是第 1 版）, at }]。
 * 舊版存成 { 指紋: 分析 } 的物件，讀到時轉成陣列。
 */
export function keepAnalyses(analyses) {
  const list = Array.isArray(analyses) ? analyses : Object.entries(analyses || {}).map(([hash, analysis]) => ({ hash, ...analysis }));
  return list.filter(a => a && typeof a.at === 'string' && typeof a.hash === 'string').sort((a, b) => b.at.localeCompare(a.at)).slice(0, KEEP);
}

/** 讀出這台裝置的資料；沒有資料回傳空的，解不開（換了專屬連結）時 lost 為 true。 */
export async function load(key) {
  let box;
  try { box = localStorage.getItem(name()); } catch { return { data: { ...EMPTY }, lost: false }; }
  if (!box) return { data: { ...EMPTY }, lost: false };
  try {
    const data = JSON.parse(await LinkKey.open(key, JSON.parse(box), CONTEXT));
    if (data?.v !== 1 || !Array.isArray(data.members)) throw new Error('format');
    return { data: { ...EMPTY, ...data, analyses: keepAnalyses(data.analyses) }, lost: false };
  } catch { return { data: { ...EMPTY }, lost: true }; }
}

let saving = Promise.resolve();
/** 依呼叫順序寫入，舊的不會蓋掉新的；瀏覽器不讓存時回傳 false（這次開著仍可使用）。 */
export function save(key, data) {
  const value = { v: 1, members: data.members, analyses: keepAnalyses(data.analyses) };
  saving = saving.then(async () => {
    try { localStorage.setItem(name(), JSON.stringify(await LinkKey.seal(key, JSON.stringify(value), CONTEXT))); return true; }
    catch { return false; }
  });
  return saving;
}

export function clear() {
  try { localStorage.removeItem(name()); } catch { /* 沒有儲存空間 */ }
}
