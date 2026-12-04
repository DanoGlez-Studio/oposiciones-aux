// Comprueba la integridad de los bancos de preguntas antes de compilar.
import { readdir, readFile } from "node:fs/promises";

const dir = new URL("../src/data/banks/", import.meta.url);
const lawsDir = new URL("../src/data/laws/", import.meta.url);
const errors = [];

// Normas descargadas con `npm run laws` (ver tools/fetch-laws.mjs).
const catalog = JSON.parse(await readFile(new URL("catalog.json", lawsDir), "utf8"));
const lawArticles = new Map(catalog.map((l) => [l.id, new Set(l.articles)]));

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
    if (q.update) {
      if (!["vigente", "cambia", "obsoleta"].includes(q.update.status)) fail(`${where}: estado de anotación desconocido "${q.update.status}"`);
      if (!q.update.note?.trim()) fail(`${where}: anotación sin texto`);
    }
    for (const ref of [...(q.refs ?? []), ...(q.update?.refs ?? [])]) {
      const articles = lawArticles.get(ref.law);
      if (!articles) fail(`${where}: norma sin descargar "${ref.law}" (ejecuta npm run laws)`);
      else if (ref.art && !articles.has(ref.art)) fail(`${where}: falta el artículo ${ref.art} de ${ref.law} (ejecuta npm run laws)`);
    }
  }
  const withLaw = bank.questions.filter((q) => q.refs?.length).length;
  console.log(`✓ ${file}: ${bank.questions.length} preguntas (${withLaw} con ley), ${bank.topics.length} temas`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
