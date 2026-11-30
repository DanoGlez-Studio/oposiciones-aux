const ANSWER_KEYS = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 };

/** Atajos de teclado: 1-4 / A-D responden, Enter o → avanzan, ← retrocede. */
export function bindAnswerKeys({ onAnswer, onNext, onPrev, active = () => true }) {
  const listener = (event) => {
    if (!active() || event.metaKey || event.ctrlKey || event.altKey) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    const key = event.key.toLowerCase();

    if (key in ANSWER_KEYS) {
      onAnswer?.(ANSWER_KEYS[key]);
    } else if (key === "enter" || key === "arrowright") {
      if (!onNext) return;
      event.preventDefault();
      onNext();
    } else if (key === "arrowleft" && onPrev) {
      onPrev();
    }
  };
  document.addEventListener("keydown", listener);
  return () => document.removeEventListener("keydown", listener);
}
