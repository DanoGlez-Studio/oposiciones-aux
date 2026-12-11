const MINUTE = 60_000;
const DAY = 86_400_000;

/** Intervalos de repaso por caja (sistema Leitner). Índice = caja. */
export const REVIEW_INTERVALS = [0, 10 * MINUTE, DAY, 3 * DAY, 7 * DAY, 15 * DAY];
export const MAX_BOX = REVIEW_INTERVALS.length - 1;

/** Caja a partir de la cual una pregunta se considera dominada. */
export const MASTERED_BOX = 3;

/** Aciertos consecutivos necesarios para sacar una pregunta de "falladas". */
export const FAILED_STREAK_TO_CLEAR = 2;

/** Reparto de una sesión de aprendizaje. */
export const LEARN_MIX = { failed: 0.3, review: 0.2 };

/** Al fallar, la pregunta reaparece entre estas posiciones más adelante. */
export const RETRY_OFFSET = { min: 3, max: 5 };

/** Penalización por fallo en los simulacros (−1/3). */
export const WRONG_PENALTY = 1 / 3;
export const PASS_MARK = 5;

export const DEFAULT_SETTINGS = {
  learn: { size: 20, order: "syllabus", topics: [], mode: "spaced" },
  exam: { mode: "normal", size: 30, topics: [], instant: false, penalty: true, prioritizeFailed: false },
};
