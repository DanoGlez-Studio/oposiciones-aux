import { matchOption, sections, inSection } from "./lawmatch.js";

/**
 * Normas citadas por las preguntas (campo "refs") y su texto oficial, que
 * genera tools/fetch-laws.mjs en src/data/laws. El índice se carga al
 * arrancar; el texto de cada norma, la primera vez que hace falta.
 */
import catalog from "../data/laws/catalog.json";

const loaders = import.meta.glob(["../data/laws/*.json", "!../data/laws/catalog.json"], { import: "default" });
const loaded = new Map();

export const laws = catalog;
const byId = new Map(catalog.map((l) => [l.id, l]));

export const lawMeta = (id) => byId.get(id);

/** Texto completo de una norma: { ...meta, articles: [{ n, title, text, since, current? }] }. */
export function loadLaw(id) {
  if (!loaded.has(id)) {
    const loader = loaders[`../data/laws/${id}.json`];
    loaded.set(id, loader ? loader() : Promise.reject(new Error(`Norma desconocida: ${id}`)));
  }
  return loaded.get(id);
}

export const loadLaws = (ids) => Promise.all([...new Set(ids)].map(loadLaw));

/** «art. 21.2» / «anexo» / «» (norma entera). */
export function articleLabel(art, apt) {
  if (!art) return "";
  if (art === "anexo") return "anexo";
  return `art. ${art}${apt ? `.${apt}` : ""}`;
}

/** Texto corto de una referencia: «Ley 39/2015, art. 21.2». */
export function refLabel(ref) {
  const short = lawMeta(ref.law)?.short ?? ref.law;
  const art = articleLabel(ref.art, ref.apt);
  return art ? `${short}, ${art}` : short;
}

export const articleKey = (law, art) => `${law}/${art}`;

/** Preguntas de un banco agrupadas por artículo («ley/art») y por norma. */
export function indexQuestions(bank) {
  const byArticle = new Map();
  const byLaw = new Map();
  const add = (map, key, id) => {
    if (!map.has(key)) map.set(key, []);
    if (!map.get(key).includes(id)) map.get(key).push(id);
  };
  for (const q of bank.questions) {
    for (const ref of [...(q.refs ?? []), ...(q.update?.refs ?? [])]) {
      add(byLaw, ref.law, q.id);
      if (ref.art) add(byArticle, articleKey(ref.law, ref.art), q.id);
    }
  }
  return { byArticle, byLaw };
}

/**
 * Lo que hay que leer para una pregunta: los artículos citados con el
 * apartado marcado y la comparación de cada opción con la ley.
 * Si la referencia no indica artículo, se busca el artículo de la norma
 * en el que aparecen las opciones.
 *
 * Devuelve [{ law, article|null, apt, guessed, matches: [{ option, para, span, changes }] }].
 */
export async function readingFor(question) {
  const refs = question.refs ?? [];
  const texts = await loadLaws(refs.map((r) => r.law));
  const lawOf = new Map(texts.map((l) => [l.id, l]));
  const out = [];

  for (const ref of refs) {
    const law = lawOf.get(ref.law);
    if (ref.art) {
      const article = law.articles.find((a) => a.n === ref.art);
      const prev = out.find((r) => r.law.id === law.id && r.article === article);
      if (prev) {
        prev.apts.push(ref.apt);
        continue;
      }
      out.push({ law, article, apts: [ref.apt], guessed: false, matches: compare(question, article) });
      continue;
    }
    // Sin artículo: el que mejor case con alguna opción (si la norma está entera).
    let best = null;
    for (const article of law.articles) {
      const matches = compare(question, article);
      const score = matches.reduce((s, m) => s + (m.option === question.answer ? 2 : 1), 0);
      if (score && (!best || score > best.score)) best = { article, matches, score };
    }
    out.push({ law, article: best?.article ?? null, apts: [], guessed: Boolean(best), matches: best?.matches ?? [] });
  }
  return out.map(({ apts, ...r }) => ({ ...r, apts: apts.filter(Boolean) }));
}

function compare(question, article) {
  return question.options
    .map((text, option) => {
      const m = matchOption(text, article.text);
      return m && { option, ...m };
    })
    .filter(Boolean);
}

/** Párrafos del artículo con su apartado y si pertenecen a lo citado. */
export function paragraphsOf(article, apts = []) {
  const secs = sections(article.text);
  return article.text.map((text, i) => ({
    text,
    cited: apts.some((apt) => inSection(secs[i], apt)),
  }));
}

/**
 * Artículos de la norma nueva que cita la anotación de la pregunta
 * (q.update), agrupados por artículo: [{ law, article, apts }].
 */
export async function updateFor(question) {
  const refs = question.update?.refs ?? [];
  const texts = await loadLaws(refs.map((r) => r.law));
  const lawOf = new Map(texts.map((l) => [l.id, l]));
  const out = [];
  for (const ref of refs) {
    const law = lawOf.get(ref.law);
    const article = law.articles.find((a) => a.n === ref.art);
    if (!article) continue;
    const prev = out.find((u) => u.law === law && u.article === article);
    if (prev) prev.apts.push(ref.apt);
    else out.push({ law, article, apts: [ref.apt] });
  }
  return out.map((u) => ({ ...u, apts: u.apts.filter(Boolean) }));
}
