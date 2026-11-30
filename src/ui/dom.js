const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

class SafeHtml {
  constructor(value) {
    this.value = value;
  }
  toString() {
    return this.value;
  }
}

const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

function serialize(value) {
  if (value === null || value === undefined || value === false) return "";
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(serialize).join("");
  return escape(value);
}

/** Plantillas HTML con escapado automático de los valores interpolados. */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((value, i) => {
    out += serialize(value) + strings[i + 1];
  });
  return new SafeHtml(out);
}

export const raw = (value) => new SafeHtml(String(value));

export function render(target, template) {
  target.innerHTML = String(template);
}

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Delegación de eventos por atributo data-action. */
export function onAction(root, handlers) {
  const listener = (event) => {
    const el = event.target.closest("[data-action]");
    if (!el || !root.contains(el)) return;
    const handler = handlers[el.dataset.action];
    if (handler) {
      event.preventDefault();
      handler(el, event);
    }
  };
  root.addEventListener("click", listener);
  return () => root.removeEventListener("click", listener);
}
