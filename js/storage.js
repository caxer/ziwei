// 家人資料與 Claude 的分析只存在這台裝置（各看各的）：用專屬連結的金鑰加密後放 localStorage。
// caxer.github.io 上的網站共用同一個網域，名稱加上網站目錄，不會和其他網站的資料混在一起。
import './link-key.js?v=a20b8716a9851fa2';

const NAME = 'ziwei:' + new URL('./', location.href).pathname + ':data';
const CONTEXT = 'ziwei/data/v1';
const KEEP = 3; // 保留最近幾份分析（家人或年份改過又改回來時不必重花一次）

export const EMPTY = Object.freeze({ v: 1, members: [], analyses: {} });

/** 讀出這台裝置的資料；沒有資料回傳空的，解不開（換了專屬連結）時 lost 為 true。 */
export async function load(key) {
  let box;
  try { box = localStorage.getItem(NAME); } catch { return { data: { ...EMPTY }, lost: false }; }
  if (!box) return { data: { ...EMPTY }, lost: false };
  try {
    const data = JSON.parse(await LinkKey.open(key, JSON.parse(box), CONTEXT));
    if (data?.v !== 1 || !Array.isArray(data.members)) throw new Error('format');
    return { data: { ...EMPTY, ...data }, lost: false };
  } catch { return { data: { ...EMPTY }, lost: true }; }
}

let saving = Promise.resolve();
/** 依呼叫順序寫入，舊的不會蓋掉新的；瀏覽器不讓存時回傳 false（這次開著仍可使用）。 */
export function save(key, data) {
  const analyses = Object.fromEntries(Object.entries(data.analyses || {}).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, KEEP));
  const value = { v: 1, members: data.members, analyses };
  saving = saving.then(async () => {
    try { localStorage.setItem(NAME, JSON.stringify(await LinkKey.seal(key, JSON.stringify(value), CONTEXT))); return true; }
    catch { return false; }
  });
  return saving;
}

export function clear() {
  try { localStorage.removeItem(NAME); } catch { /* 沒有儲存空間 */ }
}
