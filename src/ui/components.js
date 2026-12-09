import { refLabel } from "../core/laws.js";
import { LETTERS, percent } from "../core/utils.js";
import { html } from "./dom.js";
import { updateBadge } from "./law.js";

const lawLink = (ref) => `#/laws?${ref.law}${ref.art ? `/${ref.art}` : ""}`;

/** Enlaces a los artículos que cita la pregunta. */
export function lawRefs(question) {
  const refs = [...(question.refs ?? []), ...(question.update?.refs ?? [])];
  if (!refs.length) return "";
  return html`<p class="law-refs">${refs.map((r) => html`<a class="law-ref" href="${lawLink(r)}">§ ${refLabel(r)}</a>`)}</p>`;
}

export function progressBar(value, total) {
  return html`<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${value}">
    <span style="width:${percent(value, total)}%"></span>
  </div>`;
}

export function sessionHeader({ label, value, total, extra = "" }) {
  return html`<header class="session-bar">
    <button class="icon-btn" data-action="exit" aria-label="Salir">✕</button>
    ${progressBar(value, total)}
    <span class="session-bar__count">${label}</span>
    ${extra}
  </header>`;
}

/**
 * Pregunta con sus opciones.
 * state: { selected, reveal } — reveal pinta acierto/fallo y desactiva los botones.
 */
export function questionCard(question, { selected = null, reveal = false, meta = "" } = {}) {
  return html`<article class="question">
    ${meta && html`<p class="question__meta">${meta}</p>`}
    <h2 class="question__text">${question.text}</h2>
    <div class="options">
      ${question.options.map((text, i) => {
        let state = "";
        if (reveal) state = i === question.answer ? "is-correct" : i === selected ? "is-wrong" : "is-muted";
        else if (i === selected) state = "is-selected";
        return html`<button class="option ${state}" data-action="answer" data-option="${i}" ${reveal ? "disabled" : ""}>
          <span class="option__letter">${LETTERS[i]}</span><span class="option__text">${text}</span>
        </button>`;
      })}
    </div>
  </article>`;
}

export function explanation(question, { correct, collapsed = false }) {
  const body = html`<p>${question.explanation}</p>`;
  if (collapsed) {
    return html`<details class="explain explain--ok">
      <summary><strong>¡Correcto!</strong> <span>Ver explicación</span></summary>${body}
    </details>`;
  }
  return html`<section class="explain ${correct ? "explain--ok" : "explain--ko"}">
    <p class="explain__title">${correct ? "¡Correcto!" : `La correcta es la ${LETTERS[question.answer]}`}</p>
    ${body}
  </section>`;
}

export function reviewItem(question, { picked = null, number } = {}) {
  const wrong = picked !== null && picked !== question.answer;
  return html`<li class="review__item">
    <p class="review__q">${number ? html`<span class="review__n">${number}</span>` : ""}${question.text}</p>
    ${picked === null && number ? html`<p class="review__a is-blank">Sin responder</p>` : ""}
    ${wrong ? html`<p class="review__a is-wrong">${LETTERS[picked]}) ${question.options[picked]}</p>` : ""}
    <p class="review__a is-correct">${LETTERS[question.answer]}) ${question.options[question.answer]}</p>
    <p class="review__why">${question.explanation}</p>
    ${updateBadge(question)}
    ${lawRefs(question)}
  </li>`;
}

export function segmented(name, options, current) {
  return html`<div class="segmented" role="radiogroup">
    ${options.map(
      (o) => html`<label><input type="radio" name="${name}" value="${o.value}" ${String(o.value) === String(current) ? "checked" : ""}><span>${o.label}</span></label>`,
    )}
  </div>`;
}

export function topicChecklist(name, bank, selected) {
  const all = selected.length === 0;
  return html`<fieldset class="topic-list">
    <div class="topic-list__head">
      <legend>Temas</legend>
      <button type="button" class="link" data-action="topics-all" data-target="${name}">Todos</button>
      <button type="button" class="link" data-action="topics-none" data-target="${name}">Ninguno</button>
    </div>
    ${bank.topics.map(
      (t) => html`<label class="check">
        <input type="checkbox" name="${name}" value="${t.id}" ${all || selected.includes(t.id) ? "checked" : ""}>
        <span>${t.name}</span><small>${bank.countByTopic(t.id)}</small>
      </label>`,
    )}
  </fieldset>`;
}

/** Marca guardada cuando no hay ningún tema elegido ([] significa "todos"). */
export const NO_TOPIC = "__none__";

/** Devuelve [] si están todos marcados (equivale a "todos los temas") y [NO_TOPIC] si no hay ninguno. */
export function readTopics(form, name, bank) {
  const checked = [...form.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);
  if (checked.length === 0) return [NO_TOPIC];
  return checked.length === bank.topics.length ? [] : checked;
}

export function topicsLabel(bank, topics) {
  if (!topics.length) return "Todos los temas";
  if (topics.includes(NO_TOPIC)) return "Ningún tema";
  if (topics.length === 1) return bank.topicName(topics[0]);
  return `${topics.length} temas`;
}

export function emptyState({ icon, title, text, actions = "" }) {
  return html`<div class="empty">
    <div class="empty__icon">${icon}</div>
    <h2>${title}</h2>
    <p>${text}</p>
    <div class="row row--center">${actions}</div>
  </div>`;
}
