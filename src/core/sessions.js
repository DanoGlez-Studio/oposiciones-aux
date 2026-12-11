import { PASS_MARK, RETRY_OFFSET, WRONG_PENALTY } from "./config.js";
import { ItemKind } from "./scheduler.js";

/**
 * Sesión con corrección inmediata (Aprender / Falladas).
 * Las preguntas falladas se reinsertan más adelante en la cola.
 */
export class DrillSession {
  constructor({ mode, queue, progress, requireConfirmation = false, round = false }) {
    this.mode = mode;
    // En una vuelta "sin repetir" cada pregunta sale una sola vez: los fallos no se reinsertan.
    this.round = round;
    this.queue = queue;
    this.progress = progress;
    this.requireConfirmation = requireConfirmation;
    this.index = 0;
    this.selected = null;
    this.firstAttempt = new Map();
    this.correct = 0;
    this.wrong = 0;
  }

  get current() {
    return this.queue[this.index];
  }

  get finished() {
    return this.index >= this.queue.length;
  }

  get answered() {
    return this.selected !== null;
  }

  get remaining() {
    return this.queue.length - this.index;
  }

  answer(option, question) {
    if (this.answered || this.finished) return null;
    const item = this.current;
    const isCorrect = option === question.answer;
    this.selected = option;

    if (!this.firstAttempt.has(item.id)) this.firstAttempt.set(item.id, isCorrect);
    isCorrect ? this.correct++ : this.wrong++;
    this.progress.record(item.id, isCorrect);
    if (this.round) {
      this.progress.markInRound(item.id, "round");
      return isCorrect;
    }

    if (!isCorrect) {
      this.#requeue(item.id, ItemKind.RETRY);
    } else if (this.requireConfirmation && this.progress.isFailed(item.id) && !this.#pending(item.id)) {
      this.queue.push({ id: item.id, kind: ItemKind.FAILED });
    }
    return isCorrect;
  }

  next() {
    this.index += 1;
    this.selected = null;
  }

  #pending(id) {
    return this.queue.slice(this.index + 1).some((item) => item.id === id);
  }

  #requeue(id, kind) {
    const span = RETRY_OFFSET.max - RETRY_OFFSET.min + 1;
    const offset = RETRY_OFFSET.min + Math.floor(Math.random() * span);
    const position = Math.min(this.queue.length, this.index + offset);
    this.queue.splice(position, 0, { id, kind });
  }

  summary() {
    const ids = [...this.firstAttempt.keys()];
    const firstTry = ids.filter((id) => this.firstAttempt.get(id)).length;
    return {
      seen: ids.length,
      firstTry,
      missed: ids.filter((id) => !this.firstAttempt.get(id)),
      stillFailed: ids.filter((id) => this.progress.isFailed(id)).length,
    };
  }
}

/** Simulacro de examen: se responde todo y se corrige al final (o al instante). */
export class ExamSession {
  constructor({ questionIds, progress, instant, penalty }) {
    this.ids = questionIds;
    this.progress = progress;
    this.instant = instant;
    this.penalty = penalty;
    this.index = 0;
    this.answers = new Array(questionIds.length).fill(null);
    this.locked = new Array(questionIds.length).fill(false);
    this.startedAt = Date.now();
    this.finished = false;
  }

  get size() {
    return this.ids.length;
  }

  get answeredCount() {
    return this.answers.filter((a) => a !== null).length;
  }

  get elapsedSeconds() {
    return Math.floor((Date.now() - this.startedAt) / 1000);
  }

  goTo(index) {
    this.index = Math.max(0, Math.min(this.size - 1, index));
  }

  answer(option, question) {
    if (this.locked[this.index]) return;
    this.answers[this.index] = option;
    if (this.instant) {
      this.locked[this.index] = true;
      this.progress.record(question.id, option === question.answer);
    }
  }

  clear() {
    if (!this.locked[this.index]) this.answers[this.index] = null;
  }

  finish(bank) {
    this.finished = true;
    let right = 0;
    let wrong = 0;
    this.ids.forEach((id, i) => {
      const answer = this.answers[i];
      if (answer === null) return;
      const isCorrect = answer === bank.question(id).answer;
      isCorrect ? right++ : wrong++;
      if (!this.locked[i]) this.progress.record(id, isCorrect);
    });

    const blank = this.size - right - wrong;
    const raw = (right / this.size) * 10;
    const net = Math.max(0, ((right - wrong * WRONG_PENALTY) / this.size) * 10);
    const score = this.penalty ? net : raw;
    const result = {
      date: Date.now(),
      size: this.size,
      right,
      wrong,
      blank,
      score: Math.round(score * 100) / 100,
      seconds: this.elapsedSeconds,
    };
    this.progress.addExam(result);
    return { ...result, raw, net, passed: score >= PASS_MARK };
  }
}
