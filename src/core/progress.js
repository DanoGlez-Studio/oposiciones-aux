import {
  DEFAULT_SETTINGS,
  FAILED_STREAK_TO_CLEAR,
  MASTERED_BOX,
  MAX_BOX,
  REVIEW_INTERVALS,
} from "./config.js";
import { upgrade } from "./migrations.js";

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
  round: {},
  examRound: {},
  settings: structuredClone(DEFAULT_SETTINGS),
});

/**
 * Progreso del usuario sobre un banco: estado de cada pregunta (caja Leitner),
 * lista de falladas, historial de simulacros y preferencias.
 */
export class Progress extends EventTarget {
  constructor(storage, { legacy = null } = {}) {
    super();
    this.storage = storage;
    const saved = storage.load();
    this.state = this.#hydrate(saved ?? legacy);
    if (legacy && !this.state.legacyMerged) {
      if (saved) this.#mergeLegacy(upgrade(legacy));
      this.state.legacyMerged = true;
      storage.save(this.state);
    }
  }

  /** Añade el progreso de una versión anterior sin pisar lo ya hecho en esta. */
  #mergeLegacy(legacy) {
    for (const [id, card] of Object.entries(legacy.cards)) {
      if (this.state.cards[id]) continue;
      this.state.cards[id] = card;
      if (id in legacy.failed) this.state.failed[id] = legacy.failed[id];
    }
    this.state.exams = [...legacy.exams, ...this.state.exams].sort((a, b) => a.date - b.date);
  }

  #hydrate(input) {
    const base = emptyState();
    const raw = upgrade(input);
    if (!raw) return base;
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

  /**
   * Vuelta completa al banco (modo "sin repetir"): preguntas ya mostradas en la vuelta actual.
   * Aprender usa la vuelta "round" y Test la suya propia, "examRound".
   */
  inRound(id, key = "round") {
    return id in this.state[key];
  }

  markInRound(ids, key = "round") {
    for (const id of [].concat(ids)) this.state[key][id] = 1;
    this.#commit();
  }

  /** Empieza otra vuelta para estas preguntas (las de otros temas conservan la suya). */
  resetRound(ids, key = "round") {
    for (const id of ids) delete this.state[key][id];
    this.#commit();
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
    if (!upgrade(parsed)) throw new Error("Formato de progreso no válido");
    this.state = this.#hydrate(parsed);
    this.#commit();
  }

  reset() {
    this.state = { ...emptyState(), legacyMerged: true };
    this.#commit();
  }
}
