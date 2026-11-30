/**
 * Router por hash. Cada vista es una función (ctx) => cleanup?.
 * Una vista puede bloquear la navegación registrando un guard con ctx.guard().
 */
export function createRouter({ routes, fallback, outlet, onNavigate }) {
  let cleanup = null;
  let guard = null;

  const current = () => location.hash.replace(/^#\/?/, "").split("?")[0] || fallback;

  function mount() {
    cleanup?.();
    cleanup = null;
    guard = null;
    const name = routes[current()] ? current() : fallback;
    onNavigate?.(name);
    window.scrollTo(0, 0);
    cleanup = routes[name]({
      outlet,
      navigate,
      guard: (fn) => (guard = fn),
      release: () => (guard = null),
    }) ?? null;
  }

  function navigate(name) {
    if (guard && !guard()) return;
    guard = null;
    if (current() === name) mount();
    else location.hash = `#/${name}`;
  }

  let lastHash = location.hash;
  window.addEventListener("hashchange", () => {
    if (guard && !guard()) {
      history.replaceState(null, "", lastHash || "#/");
      return;
    }
    lastHash = location.hash;
    mount();
  });

  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-nav]");
    if (!link) return;
    event.preventDefault();
    navigate(link.dataset.nav);
  });

  return { start: mount, navigate };
}
