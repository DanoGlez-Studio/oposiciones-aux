import "../styles/laws.css";
import { articleKey, indexQuestions, lawMeta, loadLaw, laws } from "../core/laws.js";
import { ItemKind } from "../core/scheduler.js";
import { DrillSession } from "../core/sessions.js";
import { shuffle } from "../core/utils.js";
import { emptyState, reviewItem } from "../ui/components.js";
import { $, html, onAction, render } from "../ui/dom.js";
import { articleChange, articleHeading, articleText, repealNotice, sourceNote } from "../ui/law.js";
import { runDrill } from "./drill.js";

/** Parámetro de `#/laws?<lawId>` o `#/laws?<lawId>/<art>`. */
function routeParam() {
  const hash = location.hash;
  const i = hash.indexOf("?");
  if (i < 0) return { lawId: null, art: null };
  const raw = decodeURIComponent(hash.slice(i + 1));
  if (!raw) return { lawId: null, art: null };
  const slash = raw.indexOf("/");
  if (slash < 0) return { lawId: raw, art: null };
  return { lawId: raw.slice(0, slash), art: raw.slice(slash + 1) || null };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function failedIn(ids, progress) {
  return ids.filter((id) => progress.isFailed(id)).length;
}

function aptsCited(bank, lawId, art, ids) {
  const apts = [];
  for (const id of ids) {
    const q = bank.question(id);
    for (const ref of [...(q.refs ?? []), ...(q.update?.refs ?? [])]) {
      if (ref.law === lawId && ref.art === art && ref.apt && !apts.includes(ref.apt)) apts.push(ref.apt);
    }
  }
  return apts;
}

/** Preguntas que citan la norma sin artículo concreto. */
function generalIds(bank, lawId) {
  return bank.questions
    .filter((q) => (q.refs ?? []).some((r) => r.law === lawId && !r.art))
    .map((q) => q.id);
}

/**
 * Normas «extra»: las que solo citan las anotaciones (q.update) porque
 * sustituyen a una norma derogada. Las preguntas siguen la norma antigua.
 */
function extraLaws(bank) {
  const inRepertoire = new Set(bank.questions.flatMap((q) => (q.refs ?? []).map((r) => r.law)));
  const extra = new Set();
  for (const q of bank.questions) for (const r of q.update?.refs ?? []) if (!inRepertoire.has(r.law)) extra.add(r.law);
  return extra;
}

/** Norma derogada a la que sustituye una norma extra. */
const replacedBy = (law) => laws.find((l) => l.repealed?.url === law.url);

/** «2 siguen igual · 3 cambian · 7 obsoletas» para las preguntas afectadas. */
function updateSummary(bank, ids) {
  const count = (status) => ids.filter((id) => bank.question(id).update?.status === status).length;
  return [
    [count("vigente"), "sigue igual", "siguen igual"],
    [count("cambia"), "cambia", "cambian"],
    [count("obsoleta"), "obsoleta", "obsoletas"],
  ]
    .filter(([n]) => n)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
    .join(" · ");
}

function lawCard(law, questionIds, articleCount, progress, extra = null) {
  const n = questionIds.length;
  const failed = failedIn(questionIds, progress);
  const meta = extra
    ? `Afecta a ${plural(n, "pregunta", "preguntas")}: ${extra.summary}`
    : `${plural(n, "pregunta", "preguntas")} · ${plural(articleCount, "artículo", "artículos")}`;
  return html`<a class="laws-card ${extra ? "laws-card--extra" : ""}" href="#/laws?${law.id}">
    <strong class="laws-card__short">${law.short}${law.repealed ? html` <span class="laws-card__repealed">Derogada</span>` : ""}${extra ? html` <span class="laws-card__extra">Extra · norma nueva</span>` : ""}</strong>
    ${extra?.replaces && html`<span class="laws-card__replaces">Sustituye al ${extra.replaces.short}</span>`}
    <span class="laws-card__title muted">${law.title}</span>
    <span class="laws-card__meta muted"
      >${meta}${failed ? html` · <span class="laws-card__failed">${plural(failed, "fallada", "falladas")}</span>` : ""}</span
    >
  </a>`;
}

function lawGroup(title, items, index, progress, { intro = "", extraInfo = null } = {}) {
  if (!items.length) return "";
  return html`<section class="laws-group">
    <h2 class="laws-group__title">${title}</h2>
    ${intro && html`<p class="muted laws-group__intro">${intro}</p>`}
    <div class="laws-list">
      ${items.map((law) => {
        const ids = index.byLaw.get(law.id) ?? [];
        const articleCount = law.articles.filter((n) => index.byArticle.has(articleKey(law.id, n))).length;
        return lawCard(law, ids, articleCount, progress, extraInfo?.(law, ids));
      })}
    </div>
  </section>`;
}

export function lawsView(ctx, app) {
  const { outlet } = ctx;
  const { bank, progress } = app;
  const index = indexQuestions(bank);
  const extras = extraLaws(bank);
  const extraInfo = (law, ids) => ({ replaces: replacedBy(law), summary: updateSummary(bank, ids) });
  let drillCleanup = null;
  let offClick = null;
  let loadToken = 0;

  function bindActions(handlers) {
    offClick?.();
    offClick = onAction(outlet, handlers);
  }

  function startPractice(ids, title) {
    if (!ids.length) return;
    const queue = shuffle([...ids]).map((id) => ({ id, kind: ItemKind.NEW }));
    drillCleanup?.();
    drillCleanup = runDrill(ctx, app, new DrillSession({ mode: "learn", queue, progress }), {
      title,
      onRestart: () => startPractice(ids, title),
    });
  }

  function drawIndex() {
    const cited = laws.filter((law) => (index.byLaw.get(law.id) ?? []).length > 0);
    const sortByQuestions = (a, b) => (index.byLaw.get(b.id)?.length ?? 0) - (index.byLaw.get(a.id)?.length ?? 0);
    const state = cited.filter((l) => l.source === "BOE").sort(sortByQuestions);
    const canary = cited.filter((l) => l.source === "BOC" && !extras.has(l.id)).sort(sortByQuestions);
    const extra = cited.filter((l) => extras.has(l.id)).sort(sortByQuestions);

    render(
      outlet,
      html`<section class="launch laws">
        <h1>Leyes</h1>
        <p class="muted">Las normas que citan las preguntas. Ábrelas para leer los artículos que se preguntan.</p>
        ${!cited.length
          ? emptyState({
              icon: "§",
              title: "Sin normas citadas",
              text: "Cuando las preguntas tengan referencias a leyes, aparecerán aquí.",
            })
          : html`${lawGroup("Normas estatales", state, index, progress)}${lawGroup("Normas canarias", canary, index, progress)}${lawGroup(
              "Normas nuevas (extra)",
              extra,
              index,
              progress,
              {
                intro:
                  "No entran en el repertorio: las preguntas siguen los decretos antiguos. Son las normas que los sustituyen; ábrelas para ver qué preguntas cambiarían y por qué.",
                extraInfo,
              },
            )}`}
      </section>`,
    );
  }

  function extraNotice(law, ids) {
    const old = replacedBy(law);
    return html`<p class="laws-extra-note">
      <strong>Norma extra.</strong> ${old ? `Sustituye al ${old.short}, que está derogado. ` : ""}Las preguntas del
      repertorio siguen el decreto antiguo y sus respuestas no cambian. Debajo de cada artículo verás a qué preguntas
      afecta: ${updateSummary(bank, ids)}.
    </p>`;
  }

  function questionsBlock(ids) {
    return html`<ol class="review">
      ${ids.map((id) => {
        const q = bank.question(id);
        return reviewItem(q, { number: q.id, picked: q.answer });
      })}
    </ol>`;
  }

  function drawLawShell(meta, lawIds) {
    render(
      outlet,
      html`<section class="launch laws laws--detail">
        <p class="laws-back"><a href="#/laws">← Todas las leyes</a></p>
        <h1>${meta.short}</h1>
        <p class="muted laws-title">${meta.title}</p>
        <p class="laws-source">
          <a href="${meta.url}" target="_blank" rel="noopener">${sourceNote(meta)} ↗</a>
        </p>
        ${repealNotice(meta)}
        ${extras.has(meta.id) && extraNotice(meta, lawIds)}
        ${lawIds.length
          ? html`<button class="btn btn--primary btn--xl" data-action="practice-law">
              Practicar las ${lawIds.length} pregunta${lawIds.length === 1 ? "" : "s"}${extras.has(meta.id) ? " afectadas" : ""}
            </button>`
          : ""}
        <p class="muted" data-laws-status>Cargando…</p>
        <div data-laws-body></div>
      </section>`,
    );
    bindActions({
      "practice-law": () => startPractice(lawIds, `Practicar · ${meta.short}`),
    });
  }

  function articleDetails(law, openArt) {
    const lawId = law.id;
    return law.articles.map((article) => {
      const ids = index.byArticle.get(articleKey(lawId, article.n)) ?? [];
      const n = ids.length;
      const apts = aptsCited(bank, lawId, article.n, ids);
      const open = openArt != null && String(openArt) === String(article.n);
      return html`<details class="settings laws-art ${n ? "" : "laws-art--dim"}" id="art-${article.n}" ${open ? "open" : ""}>
        <summary class="laws-art__summary">
          <span class="laws-art__heading">${articleHeading(article)}</span>
          ${n ? html`<span class="laws-art__count muted">${plural(n, "pregunta", "preguntas")}</span>` : ""}
        </summary>
        <div class="laws-art__body">
          ${articleText(article, { apts })}
          ${articleChange(article)}
          ${n
            ? html`<button class="btn btn--primary" data-action="practice-art" data-art="${article.n}">
                  Practicar estas ${n}
                </button>
                ${questionsBlock(ids)}`
            : ""}
        </div>
      </details>`;
    });
  }

  async function drawLaw(lawId, art) {
    const meta = lawMeta(lawId);
    if (!meta) {
      render(
        outlet,
        emptyState({
          icon: "§",
          title: "Norma no encontrada",
          text: "Esa referencia no está en el índice de leyes de este repertorio.",
          actions: html`<a class="btn btn--primary" href="#/laws">Ver todas las leyes</a>`,
        }),
      );
      return;
    }

    const lawIds = index.byLaw.get(lawId) ?? [];
    const token = ++loadToken;
    drawLawShell(meta, lawIds);

    let law;
    try {
      law = await loadLaw(lawId);
    } catch {
      if (token !== loadToken) return;
      const status = $("[data-laws-status]", outlet);
      if (status) status.textContent = "No se pudo cargar el texto de esta norma.";
      return;
    }
    if (token !== loadToken) return;

    const generals = generalIds(bank, lawId);
    const body = $("[data-laws-body]", outlet);
    const status = $("[data-laws-status]", outlet);
    if (status) status.remove();
    if (!body) return;

    body.innerHTML = String(html`<div class="laws-articles">
      ${articleDetails(law, art)}
      ${generals.length
        ? html`<section class="laws-general">
            <h2 class="laws-group__title">Preguntas sobre la norma en general</h2>
            <button class="btn btn--primary" data-action="practice-general">Practicar estas ${generals.length}</button>
            ${questionsBlock(generals)}
          </section>`
        : ""}
    </div>`);

    bindActions({
      "practice-law": () => startPractice(lawIds, `Practicar · ${meta.short}`),
      "practice-art": (el) => {
        const ids = index.byArticle.get(articleKey(lawId, el.dataset.art)) ?? [];
        startPractice(ids, `Practicar · ${meta.short}`);
      },
      "practice-general": () => startPractice(generals, `Practicar · ${meta.short}`),
    });

    if (art) {
      requestAnimationFrame(() => {
        const el = $(`#art-${CSS.escape(art)}`, outlet);
        if (!el) return;
        el.open = true;
        el.scrollIntoView({ block: "start" });
      });
    }
  }

  const { lawId, art } = routeParam();
  if (lawId) drawLaw(lawId, art);
  else drawIndex();

  return () => {
    loadToken += 1;
    offClick?.();
    drillCleanup?.();
  };
}
