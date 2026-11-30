// Comprueba la integridad de los bancos de preguntas antes de compilar.
import { readdir, readFile } from "node:fs/promises";

const dir = new URL("../src/data/banks/", import.meta.url);
const errors = [];

for (const file of (await readdir(dir)).filter((f) => f.endsWith(".json"))) {
  const bank = JSON.parse(await readFile(new URL(file, dir), "utf8"));
  const fail = (msg) => errors.push(`${file}: ${msg}`);

  for (const key of ["id", "title", "topics", "questions"]) if (!bank[key]) fail(`falta "${key}"`);
  const topicIds = new Set(bank.topics.map((t) => t.id));
  const seen = new Set();

  for (const q of bank.questions) {
    const where = `pregunta ${q.id}`;
    if (seen.has(q.id)) fail(`${where} duplicada`);
    seen.add(q.id);
    if (!topicIds.has(q.topic)) fail(`${where}: tema desconocido "${q.topic}"`);
    if (!q.text?.trim()) fail(`${where}: sin enunciado`);
    if (!Array.isArray(q.options) || q.options.length < 2) fail(`${where}: opciones insuficientes`);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) fail(`${where}: respuesta fuera de rango`);
    if (!q.explanation?.trim()) fail(`${where}: sin explicación`);
  }
  console.log(`✓ ${file}: ${bank.questions.length} preguntas, ${bank.topics.length} temas`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
