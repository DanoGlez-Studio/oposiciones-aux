import { percent } from "../core/utils.js";
import { html, onAction, render } from "../ui/dom.js";

export function homeView(ctx, app) {
  const { outlet } = ctx;
  const { bank, progress } = app;

  function draw() {
    const all = progress.summarize(bank.questions);
    const failed = progress.failedIds().length;
    const last = progress.exams.at(-1);
    const mastered = percent(all.mastered, all.total);

    render(
      outlet,
      html`<section class="home">
        <header class="home__head">
          <h1>${bank.title}</h1>
          <p class="muted">${bank.subtitle} · ${bank.size} preguntas</p>
        </header>

        <div class="overall">
          <div class="overall__bar">
            <span class="b-ok" style="width:${percent(all.mastered, all.total)}%"></span>
            <span class="b-learn" style="width:${percent(all.learning, all.total)}%"></span>
            <span class="b-ko" style="width:${percent(all.failed, all.total)}%"></span>
          </div>
          <p><b>${mastered}%</b> dominado · ${all.seen} de ${all.total} vistas</p>
        </div>

        <nav class="tiles">
          <a class="tile tile--primary" href="#/learn" data-nav="learn">
            <span class="tile__icon" aria-hidden="true">●</span>
            <span class="tile__title">Aprender</span>
            <span class="tile__sub">${all.new ? `${all.new} nuevas por ver` : "Repasa y consolida"}</span>
          </a>
          <a class="tile" href="#/exam" data-nav="exam">
            <span class="tile__icon" aria-hidden="true">▣</span>
            <span class="tile__title">Test</span>
            <span class="tile__sub">${last ? `Último: ${last.score.toFixed(2)}` : "Simulacro de examen"}</span>
          </a>
          <a class="tile ${failed ? "tile--alert" : ""}" href="#/failed" data-nav="failed">
            <span class="tile__icon" aria-hidden="true">✕</span>
            <span class="tile__title">Falladas</span>
            <span class="tile__sub">${failed ? `${failed} por repasar` : "Ninguna pendiente"}</span>
          </a>
          <a class="tile" href="#/bank" data-nav="bank">
            <span class="tile__icon" aria-hidden="true">≡</span>
            <span class="tile__title">Preguntas</span>
            <span class="tile__sub">Consulta y busca</span>
          </a>
        </nav>

        <details class="settings">
          <summary>Progreso por tema</summary>
          <ul class="topics">
            ${bank.topics.map((t) => {
              const s = progress.summarize(bank.questionsIn([t.id]));
              return html`<li>
                <div class="topics__row"><span>${t.name}</span><b>${percent(s.mastered, s.total)}%</b></div>
                <div class="overall__bar overall__bar--thin">
                  <span class="b-ok" style="width:${percent(s.mastered, s.total)}%"></span>
                  <span class="b-learn" style="width:${percent(s.learning, s.total)}%"></span>
                  <span class="b-ko" style="width:${percent(s.failed, s.total)}%"></span>
                </div>
              </li>`;
            })}
          </ul>
        </details>

        <details class="settings">
          <summary>Copia de seguridad</summary>
          <div class="settings__body">
            <p class="muted">Tu progreso se guarda en este navegador. Exporta el archivo para llevarlo a otro dispositivo.</p>
            <div class="row">
              <button class="btn" data-action="export">Exportar</button>
              <label class="btn">Importar<input type="file" accept="application/json" data-import hidden></label>
              <button class="btn btn--danger" data-action="reset">Borrar progreso</button>
            </div>
          </div>
        </details>
      </section>`,
    );

    outlet.querySelector("[data-import]").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        progress.import(await file.text());
        draw();
      } catch {
        alert("El archivo no es un progreso válido.");
      }
    });
  }

  const offClick = onAction(outlet, {
    export: () => {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([progress.export()], { type: "application/json" }));
      link.download = `progreso-${bank.id}-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(link.href);
    },
    reset: () => {
      if (confirm("¿Borrar todo tu progreso? No se puede deshacer.")) {
        progress.reset();
        draw();
      }
    },
  });

  draw();
  return offClick;
}
