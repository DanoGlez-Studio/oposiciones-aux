import { articleLabel, paragraphsOf } from "../core/laws.js";
import { LETTERS } from "../core/utils.js";
import { html, raw } from "./dom.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s) => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** «20250403» → «03/04/2025». */
export const formatLawDate = (d) => (d ? `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}` : "");

export const lawHref = (lawId, art) => `#/laws?${lawId}${art ? `/${art}` : ""}`;

/**
 * Pinta un párrafo con resaltados. marks: [{ span:[a,b], kind:"ok"|"trap", diffs:[[a,b]] }].
 * El fragmento de la opción va subrayado y las palabras que cambia la opción, en negrita.
 */
function paragraphHtml(text, marks = []) {
  if (!marks.length) return esc(text);
  const hl = new Array(text.length).fill(null);
  const diff = new Uint8Array(text.length);
  for (const m of marks) {
    for (let i = m.span[0]; i < m.span[1]; i++) if (hl[i] !== "ok") hl[i] = m.kind;
    for (const [a, b] of m.diffs) for (let i = a; i < b; i++) diff[i] = 1;
  }
  let out = "";
  let i = 0;
  while (i < text.length) {
    let j = i;
    while (j < text.length && hl[j] === hl[i] && diff[j] === diff[i]) j++;
    let piece = esc(text.slice(i, j));
    if (diff[i]) piece = `<strong class="law-diff">${piece}</strong>`;
    if (hl[i]) piece = `<mark class="law-hl law-hl--${hl[i]}">${piece}</mark>`;
    out += piece;
    i = j;
  }
  return out;
}

/**
 * Texto de un artículo. options:
 *   apts: apartados citados (se marcan);
 *   matches: resultado de readingFor (se resaltan los fragmentos);
 *   answer: índice de la respuesta correcta (su fragmento va en verde);
 *   only: si hay apartado o resaltados, muestra solo esos párrafos y el resto en «Ver artículo completo».
 */
export function articleText(article, { apts = [], matches = [], answer = null, only = false } = {}) {
  const paras = paragraphsOf(article, apts);
  const marksByPara = new Map();
  for (const m of matches) {
    const kind = m.option === answer ? "ok" : m.changes.length ? "trap" : null;
    if (!kind) continue;
    const list = marksByPara.get(m.para) ?? [];
    list.push({ span: m.span, kind, diffs: m.changes.map((c) => c.lawRange).filter(Boolean) });
    marksByPara.set(m.para, list);
  }
  const render = (p, i) =>
    html`<p class="law-p ${p.cited ? "is-cited" : ""}">${raw(paragraphHtml(p.text, marksByPara.get(i)))}</p>`;

  const focus = paras.map((p, i) => p.cited || marksByPara.has(i));
  const trimmed = only && focus.some(Boolean) && focus.some((f) => !f) && paras.length > 3;
  if (!trimmed) return html`<div class="law-text">${paras.map(render)}</div>`;

  const excerpt = [];
  paras.forEach((p, i) => {
    if (focus[i]) excerpt.push(render(p, i));
    else if (focus[i - 1] || i === 0) excerpt.push(html`<p class="law-gap">[…]</p>`);
  });
  return html`<div class="law-text">${excerpt}</div>
    <details class="law-full">
      <summary>Ver artículo completo</summary>
      <div class="law-text">${paras.map(render)}</div>
    </details>`;
}

/** Aviso de que el artículo cambió después de la fecha del repertorio. */
export function articleChange(article) {
  if (!article.current) return "";
  return html`<details class="law-changed">
    <summary>Modificado el ${formatLawDate(article.current.since)}, después del repertorio</summary>
    <p class="law-changed__note">Arriba tienes la redacción que se aplicó al repertorio. Esta es la actual:</p>
    <div class="law-text">${article.current.text.map((t) => html`<p class="law-p">${t}</p>`)}</div>
  </details>`;
}

export function articleHeading(article) {
  if (article.n === "anexo") return article.title || "Anexo";
  return `Artículo ${article.n}${article.title ? `. ${article.title}` : ""}`;
}

export const UPDATE_LABEL = {
  vigente: "Sigue igual con la norma nueva",
  cambia: "Cambia la redacción con la norma nueva",
  obsoleta: "Obsoleta con la norma nueva",
};

/** Anotación de una pregunta cuya norma se derogó: { status, note } en q.update. */
export function updateBadge(question) {
  const u = question.update;
  if (!u) return "";
  return html`<p class="law-update law-update--${u.status}">
    <strong>${UPDATE_LABEL[u.status]}.</strong> ${u.note}
  </p>`;
}

/** Anotación con los artículos nuevos para leer (updates: resultado de updateFor). */
function updateBlock(question, updates) {
  if (!question.update) return "";
  return html`<div class="law-update-block">
    ${updateBadge(question)}
    ${updates.map(
      (u) => html`<details class="law-full">
        <summary>Leer el ${u.law.short.replace(/\s*\(.*\)$/, "")}, ${articleLabel(u.article.n, u.apts[0])}</summary>
        <p class="law-art__title">${articleHeading(u.article)}</p>
        ${articleText(u.article, { apts: u.apts, only: u.apts.length > 0 })}
        <p class="law-art__links">
          <a href="${lawHref(u.law.id, u.article.n)}">Ver en Leyes</a>
          <a href="${u.law.url}" target="_blank" rel="noopener">${sourceNote(u.law)} ↗</a>
        </p>
      </details>`,
    )}
  </div>`;
}

/** Aviso de norma derogada después del repertorio. */
export function repealNotice(law) {
  if (!law.repealed) return "";
  const { by, since, url } = law.repealed;
  return html`<p class="law-repealed">
    <strong>Derogada</strong> desde el ${since.split("-").reverse().join("/")} por el
    <a href="${url}" target="_blank" rel="noopener">${by} ↗</a>. Aquí tienes el texto que se aplicó
    al repertorio; si el temario de tu convocatoria se actualiza, estas preguntas podrían cambiar.
  </p>`;
}

/** «Fecha del texto» que se enseña junto al enlace oficial. */
export function sourceNote(law) {
  return law.source === "BOE"
    ? `Texto del BOE vigente a ${law.textDate.split("-").reverse().join("/")}`
    : "Texto publicado en el BOC";
}

const quote = (s) => `«${s}»`;

function describeChange(c) {
  if (c.option && c.law) return html`dice ${quote(c.option)}; la ley, <b>${quote(c.law)}</b>`;
  if (c.option) return html`añade ${quote(c.option)}, que la ley no dice`;
  return html`se salta <b>${quote(c.law)}</b>`;
}

/** Lista «Ojo a las palabras»: qué cambia cada opción respecto a la ley. */
function trapList(question, readings) {
  const items = [];
  const seen = new Set();
  for (const r of readings) {
    for (const m of r.matches) {
      if (seen.has(m.option)) continue;
      const isAnswer = m.option === question.answer;
      if (!m.changes.length && !isAnswer) continue;
      seen.add(m.option);
      const changes = m.changes.slice(0, 3);
      items.push({
        option: m.option,
        body: m.changes.length
          ? html`${changes.map((c, i) => html`${i ? "; " : ""}${describeChange(c)}`)}${m.changes.length > 3 ? "…" : ""}`
          : html`es la frase literal de la ley`,
        isAnswer,
        literal: !m.changes.length,
      });
    }
  }
  if (!items.length) return "";
  items.sort((a, b) => a.option - b.option);
  return html`<div class="traps">
    <p class="traps__title">Ojo a las palabras</p>
    <ul>
      ${items.map(
        (it) => html`<li class="${it.isAnswer ? "is-answer" : ""}">
          <span class="traps__letter">${LETTERS[it.option]}</span>
          <span>${it.isAnswer && !it.literal ? html`<em>(la respuesta)</em> ` : ""}${it.body}</span>
        </li>`,
      )}
    </ul>
  </div>`;
}

/**
 * Panel «Lee la ley» que sale tras responder en Aprender y Falladas.
 * readings: resultado de readingFor(question).
 */
export function lawReading(question, readings, updates = []) {
  if (!readings.length) return "";
  const titles = readings.map((r) => `${r.law.short}${r.article && !r.guessed ? `, ${articleLabel(r.article.n, r.apts[0])}` : ""}`);
  return html`<section class="law-read">
    <header class="law-read__head">
      <span class="law-read__icon" aria-hidden="true">§</span>
      <div>
        <p class="law-read__eyebrow">Lee la ley</p>
        <p class="law-read__title">${[...new Set(titles)].join(" · ")}</p>
      </div>
    </header>
    ${[...new Map(readings.map((r) => [r.law.id, r.law])).values()].map(repealNotice)}
    ${updateBlock(question, updates)}
    ${readings.map(
      (r) => html`<article class="law-art">
        ${r.article
          ? html`<p class="law-art__title">${articleHeading(r.article)}</p>
              ${r.guessed && html`<p class="law-art__hint">La pregunta no cita artículo: este es el de la norma en el que aparece la respuesta.</p>`}
              ${articleText(r.article, {
                apts: r.apts,
                matches: r.matches,
                answer: question.answer,
                // Recortar solo si se sabe dónde está la respuesta; si no, se lee entero.
                only: r.apts.length > 0 || r.matches.some((m) => m.option === question.answer),
              })}
              ${articleChange(r.article)}`
          : html`<p class="law-art__title">${r.law.title}</p>
              <p class="law-art__hint">La pregunta trata sobre la norma en sí; no hay un artículo concreto que leer.</p>`}
        <p class="law-art__links">
          <a href="${lawHref(r.law.id, r.article?.n)}">${r.article ? "Preguntas de este artículo" : "Ver la norma"}</a>
          <a href="${r.law.url}" target="_blank" rel="noopener">${sourceNote(r.law)} ↗</a>
        </p>
      </article>`,
    )}
    ${trapList(question, readings)}
  </section>`;
}

