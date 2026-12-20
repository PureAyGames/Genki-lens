let dbPromise;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open("genki-lens", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("pages");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction("pages", mode);
    const req = fn(t.objectStore("pages"));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  });
}

export const cacheGet = (key) => tx("readonly", (s) => s.get(key));
export const cachePut = (key, value) => tx("readwrite", (s) => s.put(value, key));
export const cacheClear = () => tx("readwrite", (s) => s.clear());
export const cacheCount = () => tx("readonly", (s) => s.count());
