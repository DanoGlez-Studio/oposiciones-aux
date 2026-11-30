/**
 * Banco de preguntas de una oposición. Cada banco es un JSON en src/data/banks
 * con el formato { id, title, subtitle, topics: [{id, name}], questions: [...] }.
 */
export class Bank {
  constructor(data) {
    this.id = data.id;
    this.title = data.title;
    this.subtitle = data.subtitle ?? "";
    this.topics = data.topics;
    this.questions = data.questions;
    this.byId = new Map(this.questions.map((q) => [q.id, q]));
    this.topicById = new Map(this.topics.map((t) => [t.id, t]));
  }

  get size() {
    return this.questions.length;
  }

  question(id) {
    return this.byId.get(id);
  }

  topicName(topicId) {
    return this.topicById.get(topicId)?.name ?? topicId;
  }

  questionsIn(topicIds) {
    if (!topicIds || topicIds.length === 0) return this.questions;
    const set = new Set(topicIds);
    return this.questions.filter((q) => set.has(q.topic));
  }

  countByTopic(topicId) {
    return this.questions.reduce((n, q) => n + (q.topic === topicId ? 1 : 0), 0);
  }
}

const modules = import.meta.glob("../data/banks/*.json", { eager: true, import: "default" });

export const banks = Object.values(modules).map((data) => new Bank(data));

export function getBank(id) {
  return banks.find((b) => b.id === id) ?? banks[0];
}
