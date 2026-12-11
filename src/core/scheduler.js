import { LEARN_MIX } from "./config.js";
import { shuffle } from "./utils.js";

export const ItemKind = Object.freeze({
  NEW: "new",
  REVIEW: "review",
  FAILED: "failed",
  RETRY: "retry",
});

/**
 * Construye la cola de una sesión de aprendizaje: preguntas nuevas (en orden de
 * temario o aleatorio) intercaladas con falladas y repasos pendientes.
 */
export function buildLearnQueue({ bank, progress, size, topics, order = "syllabus", now = Date.now() }) {
  const pool = bank.questionsIn(topics);

  const failed = shuffle(pool.filter((q) => progress.isFailed(q.id)));
  const due = pool
    .filter((q) => !progress.isFailed(q.id) && progress.isDue(q.id, now))
    .sort((a, b) => progress.card(a.id).box - progress.card(b.id).box || progress.card(a.id).due - progress.card(b.id).due);
  let fresh = pool.filter((q) => !progress.card(q.id));
  if (order === "random") fresh = shuffle(fresh);

  const take = allocate(size, {
    failed: { available: failed.length, share: LEARN_MIX.failed },
    review: { available: due.length, share: LEARN_MIX.review },
    fresh: { available: fresh.length, share: 1 },
  });

  let others = shuffle([
    ...failed.slice(0, take.failed).map((q) => ({ id: q.id, kind: ItemKind.FAILED })),
    ...due.slice(0, take.review).map((q) => ({ id: q.id, kind: ItemKind.REVIEW })),
  ]);
  const news = fresh.slice(0, take.fresh).map((q) => ({ id: q.id, kind: ItemKind.NEW }));

  // Si no hay bastantes nuevas, falladas ni repasos pendientes, se completa la
  // sesión adelantando el repaso de las que ya se han visto (las más flojas antes).
  const missing = size - others.length - news.length;
  if (missing > 0) {
    const used = new Set([...others, ...news].map((item) => item.id));
    others = shuffle([...others, ...weakestFirst(pool.filter((q) => !used.has(q.id)), progress, missing)]);
  }
  return interleave(news, others);
}

function allocate(size, buckets) {
  const take = {
    failed: Math.min(buckets.failed.available, Math.round(size * buckets.failed.share)),
    review: Math.min(buckets.review.available, Math.round(size * buckets.review.share)),
  };
  take.fresh = Math.min(buckets.fresh.available, size - take.failed - take.review);

  let left = size - take.failed - take.review - take.fresh;
  for (const key of ["failed", "review"]) {
    const extra = Math.min(left, buckets[key].available - take[key]);
    take[key] += extra;
    left -= extra;
  }
  return take;
}

/** Reparte `others` de forma uniforme entre las nuevas, que mantienen su orden. */
function interleave(news, others) {
  const total = news.length + others.length;
  const out = [];
  let n = 0;
  let o = 0;
  for (let k = 0; k < total; k++) {
    const othersDue = o < others.length && (o + 1) / others.length <= (k + 1) / total;
    out.push(n >= news.length || othersDue ? others[o++] : news[n++]);
  }
  return out;
}

function weakestFirst(pool, progress, size) {
  const rank = (q) => progress.card(q.id)?.box ?? 0;
  return shuffle(
    pool
      .slice()
      .sort((a, b) => rank(a) - rank(b) || (progress.card(a.id)?.due ?? 0) - (progress.card(b.id)?.due ?? 0))
      .slice(0, size),
  ).map((q) => ({ id: q.id, kind: ItemKind.REVIEW }));
}

/**
 * Modo "sin repetir": el siguiente bloque de preguntas que aún no han salido en
 * la vuelta actual. Al acabar la vuelta, empieza otra desde el principio.
 */
export function buildRoundQueue({ bank, progress, size, topics, order = "syllabus" }) {
  const pool = bank.questionsIn(topics);
  let left = pool.filter((q) => !progress.inRound(q.id));
  if (!left.length && pool.length) {
    progress.resetRound(pool.map((q) => q.id));
    left = pool;
  }
  if (order === "random") left = shuffle(left);
  return left
    .slice(0, size)
    .map((q) => ({ id: q.id, kind: progress.card(q.id) ? ItemKind.REVIEW : ItemKind.NEW }));
}

/**
 * Preguntas de un test. Nunca repite una pregunta dentro del mismo test.
 * - normal: `size` preguntas al azar.
 * - full: todas las preguntas de los temas elegidos.
 * - round: las siguientes `size` que aún no han salido en la vuelta de tests;
 *   al acabar la vuelta, empieza otra.
 */
export function buildExamQuestions({ bank, progress, mode = "normal", size, topics, prioritizeFailed }) {
  const all = bank.questionsIn(topics);
  let pool = all;
  if (mode === "round") {
    pool = all.filter((q) => !progress.inRound(q.id, "examRound"));
    if (!pool.length && all.length) {
      progress.resetRound(all.map((q) => q.id), "examRound");
      pool = all;
    }
  }
  const count = mode === "full" || size === "all" ? pool.length : Math.min(size, pool.length);
  const ordered = prioritizeFailed
    ? [...shuffle(pool.filter((q) => progress.isFailed(q.id))), ...shuffle(pool.filter((q) => !progress.isFailed(q.id)))]
    : shuffle(pool);
  const ids = [...new Set(ordered.map((q) => q.id))].slice(0, count);
  return prioritizeFailed ? shuffle(ids) : ids;
}
