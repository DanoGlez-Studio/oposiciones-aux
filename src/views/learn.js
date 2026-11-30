import { buildLearnQueue } from "../core/scheduler.js";
import { DrillSession } from "../core/sessions.js";
import { readTopics, segmented, topicChecklist, topicsLabel } from "../ui/components.js";
import { $, html, onAction, render } from "../ui/dom.js";
import { runDrill } from "./drill.js";

const SIZES = [10, 20, 30, 50].map((n) => ({ value: n, label: String(n) }));
const ORDERS = [
  { value: "syllabus", label: "Temario" },
  { value: "random", label: "Aleatorio" },
];

export function learnView(ctx, app) {
  const { outlet } = ctx;
  const { bank, progress } = app;
  let cleanup = null;

  function start() {
    const { size, topics, order } = progress.settings.learn;
    const queue = buildLearnQueue({ bank, progress, size, topics, order });
    if (!queue.length) return alert("No hay preguntas en los temas elegidos.");
    cleanup?.();
    cleanup = runDrill(ctx, app, new DrillSession({ mode: "learn", queue, progress }), {
      title: "Sesión de aprendizaje",
      onRestart: start,
    });
  }

  function drawSetup() {
    const settings = progress.settings.learn;
    const pool = bank.questionsIn(settings.topics);
    const stats = progress.summarize(pool);
    render(
      outlet,
      html`<section class="launch">
        <h1>Aprender</h1>
        <p class="muted">Preguntas nuevas mezcladas con tus fallos y repasos. Lo que falles te vuelve a salir, con la explicación.</p>
        <div class="kpis">
          <div><b>${stats.new}</b><span>nuevas</span></div>
          <div><b>${stats.failed}</b><span>falladas</span></div>
          <div><b>${stats.mastered}</b><span>dominadas</span></div>
        </div>
        <button class="btn btn--primary btn--xl" data-action="start">Empezar · ${settings.size} preguntas</button>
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
