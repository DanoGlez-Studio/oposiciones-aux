import { FAILED_STREAK_TO_CLEAR } from "../core/config.js";
import { ItemKind } from "../core/scheduler.js";
import { percent } from "../core/utils.js";
import { readingFor, updateFor } from "../core/laws.js";
import { explanation, questionCard, reviewItem, sessionHeader } from "../ui/components.js";
import { $, html, onAction, render } from "../ui/dom.js";
import { lawReading } from "../ui/law.js";
import { bindAnswerKeys } from "../ui/keyboard.js";

const KIND_LABEL = {
  [ItemKind.NEW]: "Nueva",
  [ItemKind.REVIEW]: "Repaso",
  [ItemKind.FAILED]: "Fallada",
  [ItemKind.RETRY]: "Otra vez",
};

/**
 * Ejecuta una DrillSession en pantalla: pregunta, corrección inmediata con
 * explicación y resumen final. Compartido por Aprender y Falladas.
 */
export function runDrill(ctx, app, session, { title, onRestart, restartLabel = "Otra sesión", footnote = "" }) {
  const { outlet } = ctx;
  const { bank, progress } = app;

  ctx.guard(() => session.finished || session.index === 0 && !session.answered || confirm("¿Salir de la sesión?"));

  // Texto de la ley de cada pregunta: se pide al mostrarla para tenerlo listo al responder.
  const readings = new Map();
  const readingOf = (question) => {
    if (!question.refs?.length) return null;
    if (!readings.has(question.id)) {
      const reading = Promise.all([readingFor(question), updateFor(question)]).catch(() => [[], []]);
      readings.set(question.id, reading);
    }
    return readings.get(question.id);
  };

  function feedbackText(question, correct) {
    if (!correct || session.mode !== "failed") return null;
    if (progress.isFailed(question.id)) {
      const left = FAILED_STREAK_TO_CLEAR - progress.failedStreak(question.id);
      return `Aciértala ${left} vez más para quitarla de falladas.`;
    }
    return "Quitada de tus falladas.";
  }

  function draw() {
    if (session.finished) return drawSummary();
    const item = session.current;
    const question = bank.question(item.id);
    const answered = session.answered;
    const correct = answered && session.selected === question.answer;
    const note = answered && feedbackText(question, correct);

    render(
      outlet,
      html`<div class="session">
        ${sessionHeader({ label: `${session.index + 1}/${session.queue.length}`, value: session.index, total: session.queue.length })}
        ${questionCard(question, {
          selected: session.selected,
          reveal: answered,
          meta: html`<span class="tag tag--${item.kind}">${KIND_LABEL[item.kind]}</span> ${bank.topicName(question.topic)}`,
        })}
        ${answered && explanation(question, { correct, collapsed: correct })}
        ${note && html`<p class="note">${note}</p>`}
        ${answered && question.refs?.length > 0 && html`<div data-law aria-live="polite"></div>`}
        <footer class="session-foot">
          ${answered
            ? html`<button class="btn btn--primary btn--block" data-action="next" autofocus>Continuar</button>`
            : html`<p class="hint">Elige una respuesta</p>`}
        </footer>
      </div>`,
    );
    if (answered) $("[data-action=next]", outlet)?.focus({ preventScroll: true });

    const reading = readingOf(question);
    if (answered && reading) {
      const shownIndex = session.index;
      reading.then(([r, updates]) => {
        const slot = $("[data-law]", outlet);
        if (slot && session.index === shownIndex && session.answered) slot.outerHTML = String(lawReading(question, r, updates));
      });
    }
  }

  function drawSummary() {
    ctx.release();
    const s = session.summary();
    const rate = percent(s.firstTry, s.seen);
    render(
      outlet,
      html`<section class="result">
        <p class="eyebrow">${title}</p>
        <div class="result__score ${rate >= 70 ? "is-pass" : "is-fail"}">${rate}%</div>
        <p class="muted">acertadas a la primera · ${s.firstTry} de ${s.seen}</p>
        <div class="kpis">
          <div><b>${s.seen}</b><span>vistas</span></div>
          <div><b>${s.missed.length}</b><span>falladas hoy</span></div>
          <div><b>${progress.failedIds().length}</b><span>pendientes</span></div>
        </div>
        ${footnote && html`<p class="muted">${footnote()}</p>`}
        <div class="row row--center">
          <button class="btn btn--primary" data-action="restart">${restartLabel}</button>
          <button class="btn" data-nav="home">Inicio</button>
        </div>
        ${s.missed.length > 0 &&
        html`<h3 class="section-title">Repasa lo que fallaste</h3>
          <ol class="review">${s.missed.map((id) => reviewItem(bank.question(id)))}</ol>`}
      </section>`,
    );
  }

  function answer(option) {
    if (session.answered || session.finished) return;
    session.answer(option, bank.question(session.current.id));
    draw();
  }

  function next() {
    if (!session.answered) return;
    session.next();
    draw();
    window.scrollTo(0, 0);
  }

  const offClick = onAction(outlet, {
    answer: (el) => answer(Number(el.dataset.option)),
    next,
    exit: () => ctx.navigate("home"),
    restart: onRestart,
  });
  const offKeys = bindAnswerKeys({
    onAnswer: answer,
    onNext: next,
    active: () => !session.finished,
  });

  draw();
  return () => {
    offClick();
    offKeys();
  };
}
