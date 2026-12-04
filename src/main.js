import "./styles/main.css";
import { getBank } from "./core/bank.js";
import { findLegacyProgress } from "./core/migrations.js";
import { Progress } from "./core/progress.js";
import { createStorage } from "./core/storage.js";
import { createRouter } from "./router.js";
import { $, $$ } from "./ui/dom.js";
import { bankView } from "./views/bank.js";
import { examView } from "./views/exam.js";
import { failedView } from "./views/failed.js";
import { homeView } from "./views/home.js";
import { lawsView } from "./views/laws.js";
import { learnView } from "./views/learn.js";

const bank = getBank(import.meta.env.VITE_BANK);
const progress = new Progress(createStorage(bank.id), { legacy: findLegacyProgress(bank.id) });
const app = { bank, progress };

document.title = `${bank.title} · Tests`;
$("[data-bank-title]").textContent = bank.title;

function updateFailedBadges() {
  const n = progress.failedIds().length;
  for (const badge of $$("[data-failed-count]")) {
    badge.textContent = n;
    badge.hidden = n === 0;
  }
}
progress.addEventListener("change", updateFailedBadges);
updateFailedBadges();

const router = createRouter({
  outlet: $("#app"),
  fallback: "home",
  routes: {
    home: (ctx) => homeView(ctx, app),
    learn: (ctx) => learnView(ctx, app),
    exam: (ctx) => examView(ctx, app),
    failed: (ctx) => failedView(ctx, app),
    bank: (ctx) => bankView(ctx, app),
    laws: (ctx) => lawsView(ctx, app),
  },
  onNavigate(name) {
    for (const link of $$(".nav [data-nav]")) link.classList.toggle("is-active", link.dataset.nav === name);
    document.body.dataset.route = name;
  },
});

router.start();
