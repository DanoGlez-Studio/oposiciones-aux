/**
 * Compara el texto de una opción con el de un artículo para localizar el
 * fragmento de la ley del que sale y las palabras que la opción cambia.
 * Sin DOM: se usa en la app y en las herramientas de comprobación.
 */

const fold = (w) => w.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// Para que «3 meses» y «tres meses» cuenten como lo mismo.
const NUMBERS = {
  1: "uno", 2: "dos", 3: "tres", 4: "cuatro", 5: "cinco", 6: "seis", 7: "siete", 8: "ocho", 9: "nueve",
  10: "diez", 11: "once", 12: "doce", 13: "trece", 14: "catorce", 15: "quince", 16: "dieciseis",
  18: "dieciocho", 20: "veinte", 24: "veinticuatro", 30: "treinta", 40: "cuarenta", 45: "cuarenta",
  48: "cuarenta", 60: "sesenta", 90: "noventa", 100: "cien",
};
const canon = (w) => {
  const f = fold(w);
  if (f === "un" || f === "una") return "uno";
  return NUMBERS[f] ?? f;
};

// Palabras que por sí solas no cambian el sentido («la», «de»…).
const FILLER = new Set(
  "el la los las lo un una unos unas uno de del al a y e o u en que se su sus por para con le les este esta estos estas dicho dicha dichos dichas cual".split(" "),
);

/** Palabras con su posición en el texto original. */
export function tokenize(text) {
  return [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({
    word: canon(m[0]),
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** ¿Es un cambio sin importancia: solo artículos/preposiciones o la misma palabra conjugada? */
function trivial(optWords, lawWords) {
  const all = [...optWords, ...lawWords];
  if (all.every((t) => FILLER.has(t.word))) return true;
  const content = (ws) => ws.filter((t) => !FILLER.has(t.word));
  const [o, l] = [content(optWords), content(lawWords)];
  if (o.length === 1 && l.length === 1) {
    const [a, b] = [o[0].word, l[0].word];
    let k = 0;
    while (k < a.length && a[k] === b[k]) k++;
    return k >= 5 || (k >= 4 && Math.abs(a.length - b.length) <= 2);
  }
  return false;
}

/** Pares [i, j] de la subsecuencia común más larga entre dos listas de palabras. */
function lcs(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i].word === b[j].word ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const pairs = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i].word === b[j].word) pairs.push([i++, j++]);
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

/**
 * Quita de los extremos las coincidencias sueltas (palabras como «de» o «la»
 * emparejadas lejos del resto), que estirarían el fragmento.
 */
function trimPairs(pairs) {
  const gap = (p, q) => q[1] - p[1];
  let s = 0;
  let e = pairs.length - 1;
  while (e - s >= 2 && gap(pairs[s], pairs[s + 1]) > 6) s++;
  while (e - s >= 2 && gap(pairs[e - 1], pairs[e]) > 6) e--;
  return pairs.slice(s, e + 1);
}

/** ¿Hay un signo de puntuación fuerte entre dos posiciones del texto? */
const breakBetween = (text, from, to) => /[.;:]/.test(text.slice(from, to));

/**
 * Palabras de la ley que ocupan el sitio de las que la opción pone en un
 * extremo de la frase: tantas como ponga la opción, sin pasar de la frase.
 */
function edgeLawWords(law, lawText, anchorIndex, count, direction) {
  const out = [];
  for (let j = anchorIndex + direction; out.length < count && j >= 0 && j < law.length; j += direction) {
    const prev = direction > 0 ? law[j - 1] : law[j + 1];
    const [from, to] = direction > 0 ? [prev.end, law[j].start] : [law[j].end, prev.start];
    if (breakBetween(lawText, from, to)) break;
    if (lawText[law[j].end] === ")") break; // etiqueta de lista: «b)»
    direction > 0 ? out.push(law[j]) : out.unshift(law[j]);
  }
  return out;
}

/** Grupos de palabras distintas entre dos anclas comunes: { option, law, lawRange }. */
function hunks(opt, law, pairs, optText, lawText) {
  const out = [];
  const last = pairs.length;
  for (let k = 0; k <= last; k++) {
    const i0 = k === 0 ? -1 : pairs[k - 1][0];
    const i1 = k === last ? opt.length : pairs[k][0];
    const optWords = opt.slice(i0 + 1, i1);
    let lawWords;
    if (k === 0) lawWords = optWords.length ? edgeLawWords(law, lawText, pairs[0][1], optWords.length, -1) : [];
    else if (k === last) lawWords = optWords.length ? edgeLawWords(law, lawText, pairs[last - 1][1], optWords.length, 1) : [];
    else lawWords = law.slice(pairs[k - 1][1] + 1, pairs[k][1]);
    if (!optWords.length && !lawWords.length) continue;
    if (trivial(optWords, lawWords)) continue;
    out.push({
      option: optWords.length ? optText.slice(optWords[0].start, optWords.at(-1).end) : "",
      law: lawWords.length ? lawText.slice(lawWords[0].start, lawWords.at(-1).end) : "",
      lawRange: lawWords.length ? [lawWords[0].start, lawWords.at(-1).end] : null,
    });
  }
  return out;
}

const MIN_WORDS = 4;

/**
 * Busca la opción en los párrafos del artículo.
 * Devuelve null si no se parece lo bastante a ningún párrafo; si se parece:
 *   { para, span: [inicio, fin] en el texto del párrafo, coverage, changes }
 * changes = [] cuando la opción reproduce literalmente la ley.
 */
export function matchOption(optionText, paragraphs) {
  const opt = tokenize(optionText);
  if (opt.length < MIN_WORDS) return null;
  let best = null;
  paragraphs.forEach((text, para) => {
    const law = tokenize(text);
    if (!law.length) return;
    const pairs = trimPairs(lcs(opt, law));
    if (pairs.length < 3) return;
    const coverage = pairs.length / opt.length;
    const spanWords = pairs.at(-1)[1] - pairs[0][1] + 1;
    const density = pairs.length / spanWords;
    const score = coverage * 2 + density;
    if (!best || score > best.score) best = { para, law, text, pairs, coverage, density, score };
  });
  if (!best || best.coverage < 0.6 || best.density < 0.5) return null;

  const { law, text, pairs } = best;
  const changes = hunks(opt, law, pairs, optionText, text);
  const changedWords = changes.reduce((n, c) => n + tokenize(c.option).length + tokenize(c.law).length, 0);
  // Si cambia media frase ya no es «la misma frase con una palabra cambiada».
  if (changedWords > Math.max(6, opt.length * 0.5)) return null;
  const ranges = changes.map((c) => c.lawRange).filter(Boolean);
  return {
    para: best.para,
    span: [
      Math.min(law[pairs[0][1]].start, ...ranges.map((r) => r[0])),
      Math.max(law[pairs.at(-1)[1]].end, ...ranges.map((r) => r[1])),
    ],
    coverage: Math.round(best.coverage * 100) / 100,
    changes,
  };
}

/**
 * Apartado de cada párrafo («1», «2.b)»…): los párrafos que no empiezan
 * apartado pertenecen al anterior.
 */
export function sections(paragraphs) {
  let num = null;
  let letter = null;
  return paragraphs.map((text) => {
    const n = text.match(/^(\d+)\s*(?:\.-?|-)\s/);
    const l = text.match(/^([a-zñ])\)\s/);
    if (n) {
      num = n[1];
      letter = null;
    } else if (l) {
      letter = l[1];
    }
    return { num, letter };
  });
}

/** ¿El párrafo pertenece al apartado citado («2», «1.a)», «2.b)»)? */
export function inSection(section, apt) {
  if (!apt) return false;
  const m = apt.match(/^(\d+)(?:\.([a-zñ])\))?/);
  if (!m) return false;
  return section.num === m[1] && (!m[2] || section.letter === m[2]);
}
