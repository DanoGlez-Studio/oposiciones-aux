import { buildLearnQueue, buildRoundQueue } from "../core/scheduler.js";
import { DrillSession } from "../core/sessions.js";
import { readTopics, segmented, topicChecklist, topicsLabel } from "../ui/components.js";
import { $, html, onAction, render } from "../ui/dom.js";
import { runDrill } from "./drill.js";

const SIZES = [10, 20, 30, 50, 100].map((n) => ({ value: n, label: String(n) }));
const MODES = [
  { value: "spaced", label: "Con repetición" },
  { value: "round", label: "Sin repetir" },
];
const ORDERS = [
  { value: "syllabus", label: "Temario" },
  { value: "random", label: "Aleatorio" },
];

export function learnView(ctx, app) {
  const { outlet } = ctx;
  const { bank, progress } = app;
  let cleanup = null;

  function roundStats(topics) {
    const pool = bank.questionsIn(topics);
    const done = pool.filter((q) => progress.inRound(q.id)).length;
    return { total: pool.length, done, left: pool.length - done };
  }

  function start() {
    const { size, topics, order, mode } = progress.settings.learn;
    const round = mode === "round";
    const queue = (round ? buildRoundQueue : buildLearnQueue)({ bank, progress, size, topics, order });
    if (!queue.length) return alert("No hay preguntas en los temas elegidos.");
    cleanup?.();
    cleanup = runDrill(ctx, app, new DrillSession({ mode: "learn", queue, progress, round }), {
      title: round ? "Bloque sin repetir" : "Sesión de aprendizaje",
      onRestart: start,
      ...(round && {
        restartLabel: "Siguiente bloque",
        footnote: () => {
          const r = roundStats(topics);
          return r.left
            ? `Llevas ${r.done} de ${r.total} preguntas en esta vuelta · quedan ${r.left}`
            : `¡Vuelta completa! Has visto las ${r.total} preguntas. El siguiente bloque empieza otra vuelta.`;
        },
      }),
    });
  }

  function drawSetup() {
    const settings = progress.settings.learn;
    const pool = bank.questionsIn(settings.topics);
    const stats = progress.summarize(pool);
    const round = settings.mode === "round";
    const r = roundStats(settings.topics);
    const blockSize = Math.min(settings.size, r.left || r.total);
    render(
      outlet,
      html`<section class="launch">
        <h1>Aprender</h1>
        <div class="mode-switch" id="learn-mode">${segmented("mode", MODES, settings.mode)}</div>
        ${round
          ? html`<p class="muted">Recorre todas las preguntas por bloques: ninguna se repite hasta que hayas visto todas. Lo que falles se apunta en tus falladas, con la explicación.</p>
              <div class="kpis">
                <div><b>${r.done}</b><span>vistas en esta vuelta</span></div>
                <div><b>${r.left}</b><span>quedan</span></div>
                <div><b>${r.total ? Math.ceil(r.left / settings.size) : 0}</b><span>bloques de ${settings.size}</span></div>
              </div>
              <button class="btn btn--primary btn--xl" data-action="start">${r.left ? (r.done ? "Siguiente bloque" : "Empezar") : "Empezar otra vuelta"} · ${blockSize} preguntas</button>
              ${r.done > 0 && html`<button type="button" class="link" data-action="reset-round">Reiniciar la vuelta</button>`}`
          : html`<p class="muted">Preguntas nuevas mezcladas con tus fallos y repasos. Lo que falles te vuelve a salir, con la explicación.</p>
              <div class="kpis">
                <div><b>${stats.new}</b><span>nuevas</span></div>
                <div><b>${stats.failed}</b><span>falladas</span></div>
                <div><b>${stats.mastered}</b><span>dominadas</span></div>
              </div>
              <button class="btn btn--primary btn--xl" data-action="start">Empezar · ${settings.size} preguntas</button>`}
        <details class="settings">
          <summary>Personalizar <span class="muted">· ${topicsLabel(bank, settings.topics)}</span></summary>
          <form class="settings__body" id="learn-settings">
            <div class="field"><span class="field__label">Preguntas por sesión</span>${segmented("size", SIZES, settings.size)}</div>
            <div class="field"><span class="field__label">Orden de las nuevas</span>${segmented("order", ORDERS, settings.order)}</div>
            ${topicChecklist("topics", bank, settings.topics)}
          </form>
        </details>
      </section>`,
    );

    $("#learn-mode", outlet).addEventListener("change", (event) => {
      progress.updateSettings("learn", { mode: event.target.value });
      const open = $("details.settings", outlet).open;
      drawSetup();
      $("details.settings", outlet).open = open;
    });

    const form = $("#learn-settings", outlet);
    form.addEventListener("change", () => {
      progress.updateSettings("learn", {
        size: Number(form.size.value),
        order: form.order.value,
        topics: readTopics(form, "topics", bank),
      });
      const open = $("details.settings", outlet).open;
      drawSetup();
      $("details.settings", outlet).open = open;
    });
  }

  const offClick = onAction(outlet, {
    start,
    "reset-round": () => {
      if (!confirm("¿Empezar la vuelta desde el principio? Tu progreso y tus falladas no se tocan.")) return;
      progress.resetRound(bank.questionsIn(progress.settings.learn.topics).map((q) => q.id));
      drawSetup();
    },
    "topics-all": () => toggleAll(true),
    "topics-none": () => toggleAll(false),
  });

  function toggleAll(checked) {
    const form = $("#learn-settings", outlet);
    form.querySelectorAll('input[name="topics"]').forEach((i) => (i.checked = checked));
    form.dispatchEvent(new Event("change"));
  }

  drawSetup();
  return () => {
    offClick();
    cleanup?.();
  };
}
