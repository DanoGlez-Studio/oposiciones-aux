import { buildExamQuestions } from "../core/scheduler.js";
import { ExamSession } from "../core/sessions.js";
import { formatDuration } from "../core/utils.js";
import {
  explanation,
  questionCard,
  readTopics,
  reviewItem,
  segmented,
  sessionHeader,
  topicChecklist,
  topicsLabel,
} from "../ui/components.js";
import { $, html, onAction, render } from "../ui/dom.js";
import { bindAnswerKeys } from "../ui/keyboard.js";

const SIZES = [10, 20, 30, 50, 100, "all"].map((n) => ({ value: n, label: n === "all" ? "Todas" : String(n) }));

export function examView(ctx, app) {
  const { outlet } = ctx;
  const { bank, progress } = app;
  let session = null;
  let timer = null;
  let showAll = false;
  let offKeys = () => {};

  /* ---------- Configuración ---------- */
  function drawSetup() {
    const s = progress.settings.exam;
    const last = progress.exams.at(-1);
    render(
      outlet,
      html`<section class="launch">
        <h1>Test</h1>
        <p class="muted">Simulacro tipo examen. Respondes todas y corriges al final.</p>
        <div class="field">
          <span class="field__label">Número de preguntas</span>
          <form id="exam-size">${segmented("size", SIZES, s.size)}</form>
        </div>
        <button class="btn btn--primary btn--xl" data-action="start">Empezar test</button>
        ${last && html`<p class="muted center">Último: <b>${last.score.toFixed(2)}</b> · ${last.right}/${last.size} aciertos</p>`}
        <details class="settings">
          <summary>Personalizar <span class="muted">· ${topicsLabel(bank, s.topics)}</span></summary>
          <form class="settings__body" id="exam-settings">
            <label class="switch"><input type="checkbox" name="instant" ${s.instant ? "checked" : ""}><span>Corregir cada pregunta al momento</span></label>
            <label class="switch"><input type="checkbox" name="penalty" ${s.penalty ? "checked" : ""}><span>Restar 1/3 por fallo</span></label>
            <label class="switch"><input type="checkbox" name="prioritizeFailed" ${s.prioritizeFailed ? "checked" : ""}><span>Incluir primero mis falladas</span></label>
            ${topicChecklist("topics", bank, s.topics)}
          </form>
        </details>
      </section>`,
    );

    $("#exam-size", outlet).addEventListener("change", (e) => {
      const v = e.target.value;
      progress.updateSettings("exam", { size: v === "all" ? "all" : Number(v) });
    });
    const form = $("#exam-settings", outlet);
    form.addEventListener("change", () => {
      progress.updateSettings("exam", {
        instant: form.instant.checked,
        penalty: form.penalty.checked,
        prioritizeFailed: form.prioritizeFailed.checked,
        topics: readTopics(form, "topics", bank),
      });
      $("details.settings summary .muted", outlet).textContent = `· ${topicsLabel(bank, progress.settings.exam.topics)}`;
    });
  }

  function start(ids) {
    const s = progress.settings.exam;
    const questionIds = ids ?? buildExamQuestions({ bank, progress, ...s });
    if (!questionIds.length) return alert("No hay preguntas en los temas elegidos.");
    session = new ExamSession({ questionIds, progress, instant: s.instant, penalty: s.penalty });
    showAll = false;
    ctx.guard(() => !session || session.finished || confirm("¿Salir del test? Se perderán las respuestas."));
    clearInterval(timer);
    timer = setInterval(() => {
      const clock = $("[data-clock]", outlet);
      if (clock) clock.textContent = formatDuration(session.elapsedSeconds);
    }, 1000);
    offKeys = bindAnswerKeys({
      active: () => session && !session.finished,
      onAnswer: answer,
      onNext: () => move(1),
      onPrev: () => move(-1),
    });
    drawQuestion();
  }

  /* ---------- Examen ---------- */
  function drawQuestion() {
    const i = session.index;
    const question = bank.question(session.ids[i]);
    const selected = session.answers[i];
    const locked = session.locked[i];
    const isLast = i === session.size - 1;

    render(
      outlet,
      html`<div class="session">
        ${sessionHeader({
          label: `${i + 1}/${session.size}`,
          value: session.answeredCount,
          total: session.size,
          extra: html`<span class="clock" data-clock>${formatDuration(session.elapsedSeconds)}</span>`,
        })}
        ${questionCard(question, { selected, reveal: locked, meta: bank.topicName(question.topic) })}
        ${locked && explanation(question, { correct: selected === question.answer, collapsed: selected === question.answer })}
        <footer class="session-foot session-foot--split">
          <button class="btn" data-action="prev" ${i === 0 ? "disabled" : ""}>Anterior</button>
          ${isLast
            ? html`<button class="btn btn--primary" data-action="finish">Corregir</button>`
            : html`<button class="btn btn--primary" data-action="next">Siguiente</button>`}
        </footer>
        <div class="grid-toggle">
          <button class="link" data-action="toggle-grid">${showAll ? "Ocultar preguntas" : `Ver todas (${session.answeredCount}/${session.size} respondidas)`}</button>
          ${!isLast && html`<button class="link" data-action="finish">Entregar ya</button>`}
        </div>
        ${showAll && numberGrid()}
      </div>`,
    );
  }

  function numberGrid() {
    return html`<nav class="numbers">
      ${session.ids.map((id, k) => {
        let cls = session.answers[k] !== null ? "is-answered" : "";
        if (session.locked[k]) cls = session.answers[k] === bank.question(id).answer ? "is-correct" : "is-wrong";
        return html`<button class="${cls} ${k === session.index ? "is-current" : ""}" data-action="goto" data-index="${k}">${k + 1}</button>`;
      })}
    </nav>`;
  }

  function answer(option) {
    if (!session || session.finished || session.locked[session.index]) return;
    const question = bank.question(session.ids[session.index]);
    const changed = session.answers[session.index] !== option;
    session.answer(option, question);
    drawQuestion();
    if (!session.instant && changed && session.index < session.size - 1) {
      setTimeout(() => {
        if (!session.finished && session.answers[session.index] === option) move(1);
      }, 220);
    }
  }

  function move(delta) {
    if (!session || session.finished) return;
    session.goTo(session.index + delta);
    drawQuestion();
  }

  function finish() {
    const blank = session.size - session.answeredCount;
    if (blank && !confirm(`Te quedan ${blank} sin responder. ¿Corregir igualmente?`)) return;
    clearInterval(timer);
    offKeys();
    const result = session.finish(bank);
    ctx.release();
    drawResult(result);
  }

  /* ---------- Resultado ---------- */
  function drawResult(result, onlyWrong = true) {
    const items = session.ids
      .map((id, k) => ({ id, picked: session.answers[k], number: k + 1 }))
      .filter((x) => !onlyWrong || x.picked !== bank.question(x.id).answer);
    const toRepeat = session.ids.filter((id, k) => session.answers[k] !== bank.question(id).answer);

    render(
      outlet,
      html`<section class="result">
        <p class="eyebrow">Resultado</p>
        <div class="result__score ${result.passed ? "is-pass" : "is-fail"}">${result.score.toFixed(2)}</div>
        <p class="muted">${session.penalty ? `sin penalizar: ${result.raw.toFixed(2)}` : `con penalización: ${result.net.toFixed(2)}`}</p>
        <div class="kpis">
          <div><b class="ok">${result.right}</b><span>aciertos</span></div>
          <div><b class="ko">${result.wrong}</b><span>fallos</span></div>
          <div><b>${result.blank}</b><span>en blanco</span></div>
          <div><b>${formatDuration(result.seconds)}</b><span>tiempo</span></div>
        </div>
        <div class="row row--center">
          ${toRepeat.length > 0 && html`<button class="btn btn--primary" data-action="repeat">Repetir fallos (${toRepeat.length})</button>`}
          <button class="btn" data-action="new">Nuevo test</button>
        </div>
        <div class="section-title row">
          <span>${onlyWrong ? "Fallos y en blanco" : "Todas las preguntas"}</span>
          <button class="link" data-action="toggle-review">${onlyWrong ? "Ver todas" : "Ver solo fallos"}</button>
        </div>
        ${items.length
          ? html`<ol class="review">${items.map((x) => reviewItem(bank.question(x.id), x))}</ol>`
          : html`<p class="muted center">¡Sin fallos!</p>`}
      </section>`,
    );
    reviewState = { result, onlyWrong, toRepeat };
  }
  let reviewState = null;

  const offClick = onAction(outlet, {
    start: () => start(),
    answer: (el) => answer(Number(el.dataset.option)),
    next: () => move(1),
    prev: () => move(-1),
    goto: (el) => {
      session.goTo(Number(el.dataset.index));
      drawQuestion();
    },
    "toggle-grid": () => {
      showAll = !showAll;
      drawQuestion();
    },
    finish,
    exit: () => ctx.navigate("home"),
    repeat: () => start(reviewState.toRepeat),
    new: () => {
      session = null;
      drawSetup();
    },
    "toggle-review": () => drawResult(reviewState.result, !reviewState.onlyWrong),
    "topics-all": () => toggleTopics(true),
    "topics-none": () => toggleTopics(false),
  });

  function toggleTopics(checked) {
    const form = $("#exam-settings", outlet);
    form.querySelectorAll('input[name="topics"]').forEach((i) => (i.checked = checked));
    form.dispatchEvent(new Event("change"));
  }

  const beforeUnload = (e) => {
    if (session && !session.finished) e.preventDefault();
  };
  window.addEventListener("beforeunload", beforeUnload);

  drawSetup();
  return () => {
    clearInterval(timer);
    offClick();
    offKeys();
    window.removeEventListener("beforeunload", beforeUnload);
  };
}
