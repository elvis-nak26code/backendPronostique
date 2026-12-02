const store = new Map();
const inflight = new Map();

/** Cache mémoire avec TTL, partagé par tous les fournisseurs. */
export async function cached(key, ttlSeconds, loader) {
  const hit = store.get(key);
  if (hit && Date.now() < hit.expires) return hit.value;
  if (inflight.has(key)) return inflight.get(key);
  const task = Promise.resolve()
    .then(loader)
    .then((value) => {
      store.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, task);
  return task;
}

export function invalidate(prefix) {
  for (const key of store.keys()) if (key.startsWith(prefix)) store.delete(key);
}

export function cacheStats() {
  return { entries: store.size, keys: [...store.keys()] };
}
