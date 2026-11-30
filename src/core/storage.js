const PREFIX = "opos";

export function createStorage(namespace, version = 2) {
  const key = `${PREFIX}:${namespace}:v${version}`;
  return {
    load() {
      try {
        return JSON.parse(localStorage.getItem(key)) ?? null;
      } catch {
        return null;
      }
    },
    save(value) {
      localStorage.setItem(key, JSON.stringify(value));
    },
    clear() {
      localStorage.removeItem(key);
    },
  };
}
