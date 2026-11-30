import { FAILED_STREAK_TO_CLEAR } from "../core/config.js";
import { ItemKind } from "../core/scheduler.js";
import { DrillSession } from "../core/sessions.js";
import { shuffle } from "../core/utils.js";
import { emptyState, reviewItem } from "../ui/components.js";
import { html, onAction, render } from "../ui/dom.js";
import { runDrill } from "./drill.js";

export function failedView(ctx, app) {
  const { outlet } = ctx;
  const { bank, progress } = app;
  let cleanup = null;

  function start(topicId) {
    const ids = progress.failedIds().filter((id) => !topicId || bank.question(id).topic === topicId);
    if (!ids.length) return;
    const queue = shuffle(ids).map((id) => ({ id, kind: ItemKind.FAILED }));
    cleanup?.();
    cleanup = runDrill(ctx, app, new DrillSession({ mode: "failed", queue, progress, requireConfirmation: true }), {
      title: "Repaso de falladas",
      onRestart: () => (progress.failedIds().length ? start() : drawList()),
    });
  }

  function drawList() {
    const ids = progress.failedIds().sort((a, b) => a - b);
    if (!ids.length) {
      render(
        outlet,
        emptyState({
          icon: "✓",
          title: "Sin preguntas falladas",
          text: "Cuando falles una pregunta en Aprender o en un Test, aparecerá aquí hasta que la aciertes dos veces seguidas.",
          actions: html`<button class="btn btn--primary" data-nav="learn">Ir a Aprender</button>`,
        }),
      );
      return;
    }

    const byTopic = bank.topics
      .map((t) => ({ ...t, count: ids.filter((id) => bank.question(id).topic === t.id).length }))
      .filter((t) => t.count > 0);

    render(
      outlet,
      html`<section class="launch">
        <h1>Falladas <span class="badge">${ids.length}</span></h1>
        <p class="muted">Cada pregunta sale de la lista cuando la aciertas ${FAILED_STREAK_TO_CLEAR} veces seguidas.</p>
        <button class="btn btn--primary btn--xl" data-action="start">Repasar las ${ids.length}</button>
        ${byTopic.length > 1 &&
        html`<div class="chips">
          ${byTopic.map((t) => html`<button class="chip" data-action="start-topic" data-topic="${t.id}">${t.name} <b>${t.count}</b></button>`)}
        </div>`}
        <details class="settings">
          <summary>Ver la lista</summary>
          <ol class="review">${ids.map((id) => reviewItem(bank.question(id)))}</ol>
        </details>
      </section>`,
    );
  }

  const offClick = onAction(outlet, {
    start: () => start(),
    "start-topic": (el) => start(el.dataset.topic),
  });

  drawList();
  return () => {
    offClick();
    cleanup?.();
  };
}
