// Photo and progress stay in this browser: the photo in IndexedDB, the rest in localStorage.
const STATE = 'drag-mirror:purple:1', SHAPE = 'drag-mirror:shape:purple:1';
const open = () => new Promise((ok, no) => { const r = indexedDB.open('drag-mirror', 1); r.onupgradeneeded = () => r.result.createObjectStore('photo'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function run(mode, f) { const db = await open(); try { return await new Promise((ok, no) => { const t = db.transaction('photo', mode), r = f(t.objectStore('photo')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); } }
const read = k => { try { return JSON.parse(localStorage.getItem(k)) ?? {}; } catch { return {}; } };
export const savePhoto = f => run('readwrite', s => s.put(f, 'current'));
export const readPhoto = () => run('readonly', s => s.get('current'));
export const readState = () => read(STATE), readShape = () => read(SHAPE);
export const saveState = x => localStorage.setItem(STATE, JSON.stringify(x));
export const saveShape = x => localStorage.setItem(SHAPE, JSON.stringify(x));
export async function eraseAll() { localStorage.removeItem(STATE); localStorage.removeItem(SHAPE); await run('readwrite', s => s.clear()); }
