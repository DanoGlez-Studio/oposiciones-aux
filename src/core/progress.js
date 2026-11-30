import {
  DEFAULT_SETTINGS,
  FAILED_STREAK_TO_CLEAR,
  MASTERED_BOX,
  MAX_BOX,
  REVIEW_INTERVALS,
} from "./config.js";

export const Status = Object.freeze({
  NEW: "new",
  LEARNING: "learning",
  MASTERED: "mastered",
  FAILED: "failed",
});

const emptyState = () => ({
  cards: {},
  failed: {},
  exams: [],
  settings: structuredClone(DEFAULT_SETTINGS),
});

/**
 * Progreso del usuario sobre un banco: estado de cada pregunta (caja Leitner),
 * lista de falladas, historial de simulacros y preferencias.
 */
export class Progress extends EventTarget {
  constructor(storage) {
    super();
    this.storage = storage;
    this.state = this.#hydrate(storage.load());
  }

  #hydrate(raw) {
    const base = emptyState();
    if (!raw || typeof raw !== "object" || !raw.cards) return base;
    return {
      ...base,
      ...raw,
      settings: {
        learn: { ...base.settings.learn, ...raw.settings?.learn },
        exam: { ...base.settings.exam, ...raw.settings?.exam },
      },
    };
  }

  #commit() {
    this.storage.save(this.state);
    this.dispatchEvent(new Event("change"));
  }

  card(id) {
    return this.state.cards[id];
  }

  record(id, correct, now = Date.now()) {
    const card = (this.state.cards[id] ??= { seen: 0, right: 0, wrong: 0, box: 0, due: 0 });
    card.seen += 1;
    card.last = now;

    if (correct) {
      card.right += 1;
      card.box = Math.min(MAX_BOX, card.box + 1);
      if (id in this.state.failed) {
        this.state.failed[id] += 1;
        if (this.state.failed[id] >= FAILED_STREAK_TO_CLEAR) delete this.state.failed[id];
      }
    } else {
      card.wrong += 1;
      card.box = 1;
      this.state.failed[id] = 0;
    }

    card.due = now + REVIEW_INTERVALS[card.box];
    this.#commit();
  }

  status(id) {
    if (this.isFailed(id)) return Status.FAILED;
    const card = this.card(id);
    if (!card) return Status.NEW;
    return card.box >= MASTERED_BOX ? Status.MASTERED : Status.LEARNING;
  }

  isFailed(id) {
    return id in this.state.failed;
  }

  failedStreak(id) {
    return this.state.failed[id] ?? 0;
  }

  failedIds() {
    return Object.keys(this.state.failed).map(Number);
  }

  isDue(id, now = Date.now()) {
    const card = this.card(id);
    return Boolean(card) && card.due <= now;
  }

  summarize(questions) {
    const counts = { new: 0, learning: 0, mastered: 0, failed: 0 };
    for (const q of questions) counts[this.status(q.id)] += 1;
    return { ...counts, total: questions.length, seen: questions.length - counts.new };
  }

  addExam(result) {
    this.state.exams.push(result);
    this.#commit();
  }

  get exams() {
    return this.state.exams;
  }

  get settings() {
    return this.state.settings;
  }

  updateSettings(section, patch) {
    this.state.settings[section] = { ...this.state.settings[section], ...patch };
    this.#commit();
  }

  export() {
    return JSON.stringify(this.state);
  }

  import(json) {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== "object" || !parsed.cards || !parsed.failed) {
      throw new Error("Formato de progreso no válido");
    }
    this.state = this.#hydrate(parsed);
    this.#commit();
  }

  reset() {
    this.state = emptyState();
    this.#commit();
  }
}
