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

const SIZES = [10, 20, 30, 50, 100].map((n) => ({ value: n, label: String(n) }));
const MODES = [
  { value: "normal", label: "Normal" },
  { value: "full", label: "Completo" },
  { value: "round", label: "Sin repetir" },
];
const MODE_HELP = {
  normal: "Simulacro tipo examen con preguntas al azar, sin repetir ninguna dentro del test. Respondes todas y corriges al final.",
  full: "Todas las preguntas de los temas elegidos en un solo test, sin repetir ninguna.",
  round: "Recorre el banco en varios tests: ninguna pregunta se repite hasta que hayas hecho todas. Con tests de 50, las 300 preguntas salen en 6 tests.",
};

export function examView(ctx, app) {
  const { outlet } = ctx;
  const { bank, progress } = app;
  let session = null;
  let roundTest = false;
  let timer = null;
  let showAll = false;
  let offKeys = () => {};

  /* ---------- Configuración ---------- */
  function roundStats(topics) {
    const pool = bank.questionsIn(topics);
    const done = pool.filter((q) => progress.inRound(q.id, "examRound")).length;
    return { total: pool.length, done, left: pool.length - done };
  }

  function drawSetup() {
    // Antes "Todas" era un tamaño más; ahora es el modo Completo.
    if (progress.settings.exam.size === "all") progress.updateSettings("exam", { mode: "full", size: 50 });
    const s = progress.settings.exam;
    const mode = MODES.some((m) => m.value === s.mode) ? s.mode : "normal";
    const last = progress.exams.at(-1);
    const pool = bank.questionsIn(s.topics);
    const r = roundStats(s.topics);
    const tests = Math.ceil(r.total / s.size);
    const testNumber = Math.floor(r.done / s.size) + 1;
    const startLabel =
      mode === "full"
        ? `Empezar test · ${pool.length} preguntas`
        : mode === "round"
          ? r.left
            ? `${r.done ? "Siguiente test" : "Empezar"} · ${Math.min(s.size, r.left)} preguntas`
            : `Empezar otra vuelta · ${Math.min(s.size, r.total)} preguntas`
          : `Empezar test · ${Math.min(s.size, pool.length)} preguntas`;
    render(
      outlet,
      html`<section class="launch">
        <h1>Test</h1>
        <div class="mode-switch" id="exam-mode">${segmented("mode", MODES, mode)}</div>
        <p class="muted">${MODE_HELP[mode]}</p>
        ${mode === "round" &&
        html`<div class="kpis">
          <div><b>${r.left ? Math.min(testNumber, tests) : tests}/${tests}</b><span>${r.left ? "test de la vuelta" : "vuelta completa"}</span></div>
          <div><b>${r.done}</b><span>hechas</span></div>
          <div><b>${r.left}</b><span>quedan</span></div>
        </div>`}
        ${mode !== "full" &&
        html`<div class="field">
          <span class="field__label">${mode === "round" ? "Preguntas por test" : "Número de preguntas"}</span>
          <form id="exam-size">${segmented("size", SIZES, s.size)}</form>
        </div>`}
        <button class="btn btn--primary btn--xl" data-action="start">${startLabel}</button>
        ${mode === "round" && r.done > 0 && html`<button type="button" class="link" data-action="reset-round">Reiniciar la vuelta</button>`}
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

    $("#exam-mode", outlet).addEventListener("change", (e) => {
      const mode = e.target.value;
      // Sin repetir: por defecto, tests de 50 (las 300 preguntas en 6 tests).
      progress.updateSettings("exam", mode === "round" ? { mode, size: 50 } : { mode });
      redrawSetup();
    });
    $("#exam-size", outlet)?.addEventListener("change", (e) => {
      progress.updateSettings("exam", { size: Number(e.target.value) });
      redrawSetup();
    });
    const form = $("#exam-settings", outlet);
    form.addEventListener("change", () => {
      progress.updateSettings("exam", {
        instant: form.instant.checked,
        penalty: form.penalty.checked,
        prioritizeFailed: form.prioritizeFailed.checked,
        topics: readTopics(form, "topics", bank),
      });
      redrawSetup();
    });
  }

  /** Vuelve a pintar la configuración sin cerrar «Personalizar» si estaba abierto. */
  function redrawSetup() {
    const open = $("details.settings", outlet).open;
    drawSetup();
    $("details.settings", outlet).open = open;
  }

  function start(ids) {
    const s = progress.settings.exam;
    const questionIds = ids ?? buildExamQuestions({ bank, progress, ...s });
    if (!questionIds.length) return alert("No hay preguntas en los temas elegidos.");
    roundTest = !ids && s.mode === "round";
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
    if (roundTest) progress.markInRound(session.ids, "examRound");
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
          <button class="btn" data-action="new">${roundTest ? "Siguiente test" : "Nuevo test"}</button>
        </div>
        ${roundTest && html`<p class="muted center">${roundNote()}</p>`}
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

  function roundNote() {
    const r = roundStats(progress.settings.exam.topics);
    return r.left
      ? `Llevas ${r.done} de ${r.total} preguntas en esta vuelta · quedan ${r.left}`
      : `¡Vuelta completa! Has hecho las ${r.total} preguntas. El siguiente test empieza otra vuelta.`;
  }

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
      if (roundTest) return start();
      session = null;
      drawSetup();
    },
    "reset-round": () => {
      if (!confirm("¿Empezar la vuelta de tests desde el principio? Tu progreso y tus falladas no se tocan.")) return;
      progress.resetRound(bank.questionsIn(progress.settings.exam.topics).map((q) => q.id), "examRound");
      redrawSetup();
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
