// Photo and progress stay in this browser: the photo in IndexedDB, the rest in localStorage.
// One make-up in progress at a time (its key still has the name of the first look); the adapted shapes are kept for each look.
const STATE = 'drag-mirror:purple:1', SHAPE = 'drag-mirror:shape:', shapeOf = look => `${SHAPE}${look}:1`;
const open = () => new Promise((ok, no) => { const r = indexedDB.open('drag-mirror', 1); r.onupgradeneeded = () => r.result.createObjectStore('photo'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function run(mode, f) { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('photo', mode), r = f(t.objectStore('photo')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
const read = k => { try { return JSON.parse(localStorage.getItem(k)) ?? {}; } catch { return {}; } };
export const savePhoto = f => run('readwrite', s => s.put(f, 'current'));
export const readPhoto = () => run('readonly', s => s.get('current'));
export const readState = () => read(STATE), readShape = look => read(shapeOf(look));
export const saveState = x => localStorage.setItem(STATE, JSON.stringify(x));
export const saveShape = (look, x) => localStorage.setItem(shapeOf(look), JSON.stringify(x));
export async function eraseAll() { localStorage.removeItem(STATE); Object.keys(localStorage).filter(k => k.startsWith(SHAPE)).forEach(k => localStorage.removeItem(k)); await run('readwrite', s => s.clear()); }
