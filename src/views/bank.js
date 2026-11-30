import { Status } from "../core/progress.js";
import { normalize } from "../core/utils.js";
import { reviewItem } from "../ui/components.js";
import { $, html, render } from "../ui/dom.js";

const STATUS_FILTERS = [
  { value: "", label: "Todas" },
  { value: Status.NEW, label: "Sin ver" },
  { value: Status.LEARNING, label: "Aprendiendo" },
  { value: Status.MASTERED, label: "Dominadas" },
  { value: Status.FAILED, label: "Falladas" },
];
const PAGE = 40;

export function bankView(ctx, app) {
  const { outlet } = ctx;
  const { bank, progress } = app;
  const index = new Map(bank.questions.map((q) => [q.id, normalize(`${q.text} ${q.options.join(" ")}`)]));

  render(
    outlet,
    html`<section class="bank">
      <h1>Preguntas</h1>
      <div class="filters">
        <input class="input" type="search" placeholder="Buscar por texto o número" data-q>
        <select class="input" data-topic>
          <option value="">Todos los temas</option>
          ${bank.topics.map((t) => html`<option value="${t.id}">${t.name}</option>`)}
        </select>
        <select class="input" data-status>
          ${STATUS_FILTERS.map((s) => html`<option value="${s.value}">${s.label}</option>`)}
        </select>
      </div>
      <p class="muted" data-count></p>
      <ol class="review" data-list></ol>
      <button class="btn btn--block" data-more hidden>Mostrar más</button>
    </section>`,
  );

  const q = $("[data-q]", outlet);
  const topic = $("[data-topic]", outlet);
  const status = $("[data-status]", outlet);
  const list = $("[data-list]", outlet);
  const more = $("[data-more]", outlet);
  let results = [];
  let shown = 0;

  function filter() {
    const term = normalize(q.value.trim());
    results = bank.questions.filter(
      (item) =>
        (!topic.value || item.topic === topic.value) &&
        (!status.value || progress.status(item.id) === status.value) &&
        (!term || String(item.id) === term || index.get(item.id).includes(term)),
    );
    shown = 0;
    list.innerHTML = "";
    $("[data-count]", outlet).textContent = `${results.length} pregunta${results.length === 1 ? "" : "s"}`;
    appendPage();
  }

  function appendPage() {
    const page = results.slice(shown, shown + PAGE);
    list.insertAdjacentHTML("beforeend", page.map((item) => String(reviewItem(item, { number: item.id, picked: item.answer }))).join(""));
    shown += page.length;
    more.hidden = shown >= results.length;
  }

  q.addEventListener("input", filter);
  topic.addEventListener("change", filter);
  status.addEventListener("change", filter);
  more.addEventListener("click", appendPage);
  filter();
}
