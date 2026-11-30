/**
 * Migración de progresos guardados con formatos anteriores.
 * Los datos antiguos no se borran: solo se copian al formato actual.
 */

/** Claves de localStorage usadas por versiones anteriores, por banco. */
const LEGACY_KEYS = {
  "aux-admin-scs-2022": ["opo-aux-scs-v1"],
};

/** Formato v1: { q: {id: {n, ok, ko, box, due, last}}, failed: {id: n}, hist: [...] } */
function isV1(raw) {
  return raw && typeof raw === "object" && raw.q && raw.failed && !raw.cards;
}

function fromV1(raw) {
  const cards = {};
  for (const [id, c] of Object.entries(raw.q)) {
    cards[id] = { seen: c.n ?? 0, right: c.ok ?? 0, wrong: c.ko ?? 0, box: c.box ?? 0, due: c.due ?? 0, last: c.last };
  }
  const exams = (raw.hist ?? []).map((h) => ({
    date: h.date,
    size: h.n,
    right: h.ok,
    wrong: h.ko,
    blank: h.blank,
    score: h.score,
    seconds: h.secs ?? 0,
  }));
  return { cards, failed: { ...raw.failed }, exams };
}

/** Convierte cualquier formato conocido al actual. Devuelve null si no lo reconoce. */
export function upgrade(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.cards && raw.failed) return raw;
  if (isV1(raw)) return fromV1(raw);
  return null;
}

/** Busca progreso de versiones anteriores para este banco. */
export function findLegacyProgress(bankId) {
  for (const key of LEGACY_KEYS[bankId] ?? []) {
    try {
      const upgraded = upgrade(JSON.parse(localStorage.getItem(key)));
      if (upgraded) return upgraded;
    } catch {
      // Ignora entradas corruptas y prueba la siguiente.
    }
  }
  return null;
}
