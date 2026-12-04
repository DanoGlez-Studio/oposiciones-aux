// Descarga el texto oficial de las normas que citan los bancos de preguntas
// y lo guarda en src/data/laws/<id>.json.
//
//   npm run laws
//
// - Normas estatales: API de datos abiertos del BOE (legislación consolidada).
//   Se guarda la versión de cada artículo vigente en la fecha del banco
//   ("lawsDate") y, si cambió después, también la versión actual.
//   Solo se guardan los artículos que cita alguna pregunta.
// - Normas canarias: texto publicado en el BOC (no hay versión consolidada).
//   Se guardan todos sus artículos y anexos.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { LAWS } from "./laws.catalog.mjs";

const root = new URL("../", import.meta.url);
const banksDir = new URL("src/data/banks/", root);
const outDir = new URL("src/data/laws/", root);
const BOE_API = "https://www.boe.es/datosabiertos/api/legislacion-consolidada/id";

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;| /g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name] ?? m)
    .replace(/\s+/g, " ")
    .trim();

const ENTITIES = {
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É",
  Iacute: "Í", Oacute: "Ó", Uacute: "Ú", ntilde: "ñ", Ntilde: "Ñ", uuml: "ü", Uuml: "Ü",
  ordf: "ª", ordm: "º", laquo: "«", raquo: "»", iquest: "¿", iexcl: "¡", ndash: "–", mdash: "—",
  hellip: "…", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", euro: "€", middot: "·", deg: "°",
};

async function get(url, accept) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { Accept: accept, "User-Agent": "oposiciones-aux/1.0" } });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
}

/** Artículos citados por los bancos, agrupados por norma, y fecha de referencia. */
async function collectRefs() {
  const cited = new Map();
  let date = null;
  for (const file of (await readdir(banksDir)).filter((f) => f.endsWith(".json"))) {
    const bank = JSON.parse(await readFile(new URL(file, banksDir), "utf8"));
    if (bank.lawsDate && (!date || bank.lawsDate > date)) date = bank.lawsDate;
    for (const q of bank.questions) {
      for (const ref of [...(q.refs ?? []), ...(q.update?.refs ?? [])]) {
        if (!cited.has(ref.law)) cited.set(ref.law, new Set());
        if (ref.art) cited.get(ref.law).add(ref.art);
      }
    }
  }
  return { cited, date: (date ?? new Date().toISOString().slice(0, 10)).replaceAll("-", "") };
}

const paragraphs = (xml) =>
  [...xml.matchAll(/<p(?:\s+class="([^"]*)")?[^>]*>([\s\S]*?)<\/p>/g)]
    .map(([, cls = "", text]) => ({ cls, text: decode(text) }))
    .filter((p) => p.text);

/** Separa el encabezado «Artículo 21. Obligación de resolver.» del cuerpo. */
function splitHeading(paras) {
  const head = paras.findIndex((p) => p.cls === "articulo");
  const heading = head >= 0 ? paras[head].text : "";
  const title = heading.replace(/^Art[ií]culo\s+[\w]+\.?\s*/i, "").replace(/\.$/, "");
  return { title, body: paras.filter((_, i) => i !== head).map((p) => p.text) };
}

async function fetchBoe(law, articles, date) {
  const xml = (await get(`${BOE_API}/${law.boe}/texto`, "application/xml")).toString("utf8");
  const out = [];
  for (const art of [...articles].sort((a, b) => parseInt(a) - parseInt(b))) {
    // El id del bloque no siempre coincide con el número (p. ej. "a1-2" es el artículo 10).
    const opening = law.blockIds?.[art]
      ? `<bloque id="${law.blockIds[art]}"[^>]*>`
      : `<bloque [^>]*titulo="Art[ií]culo[\\s\\u00a0]+${art}"[^>]*>`;
    const block = xml.match(new RegExp(`${opening}([\\s\\S]*?)</bloque>`))?.[1];
    if (!block) throw new Error(`${law.id}: no se encuentra el artículo ${art} en el BOE`);
    const versions = [...block.matchAll(/<version [^>]*fecha_vigencia="(\d+)"[^>]*>([\s\S]*?)<\/version>/g)].map(
      ([, from, body]) => ({ from, ...splitHeading(paragraphs(body)) }),
    );
    const atDate = versions.filter((v) => v.from <= date).at(-1) ?? versions[0];
    const latest = versions.at(-1);
    const article = { n: art, title: atDate.title, text: atDate.body, since: atDate.from };
    if (latest !== atDate && latest.body.join("\n") !== atDate.body.join("\n")) {
      article.current = { since: latest.from, title: latest.title, text: latest.body };
    }
    out.push(article);
  }
  return out;
}

async function fetchBoc(law) {
  const page = (await get(law.boc, "text/html")).toString("utf8");
  // En el HTML del BOC el encabezado «Artículo 2.- Título.» a veces va pegado
  // al párrafo anterior o al siguiente: se separa antes de agrupar.
  const paras = [...page.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
    .flatMap(([, t]) => decode(t).split(/(?=\bArt[ií]culo\s+(?:\d+|único)\s*\.?-)/))
    .map((t) => t.trim())
    .filter(Boolean);

  const blocks = [];
  let current = null;
  for (const text of paras) {
    const art = text.match(/^Art[ií]culo\s+(\d+|único)\s*\.?\s*-?\s*([^.]*)\.?\s*(.*)$/);
    const annex = /^ANEXO\b/i.test(text) || (law.annex && text.startsWith(law.annex));
    const stop = /^(DISPOSICI[OÓ]N(ES)?\s|Dado en|Dada en|Santa Cruz de Tenerife|Las Palmas de Gran Canaria,)/i.test(text);
    if (art) {
      current = { n: art[1].toLowerCase(), title: art[2].trim(), text: art[3] ? [art[3]] : [] };
      blocks.push(current);
    } else if (annex) {
      current = { n: "anexo", title: law.annex ? "Anexo" : text, text: law.annex ? [text] : [] };
      blocks.push(current);
    } else if (stop && current?.n !== "anexo") {
      current = null;
    } else if (current) {
      current.text.push(text);
    }
  }
  if (!blocks.length) throw new Error(`${law.id}: no se han encontrado artículos en el BOC`);
  return blocks.filter((b) => b.text.length);
}

const { cited, date } = await collectRefs();
await mkdir(outDir, { recursive: true });
const unknown = [...cited.keys()].filter((id) => !LAWS.some((l) => l.id === id));
if (unknown.length) throw new Error(`Normas citadas sin ficha en tools/laws.catalog.mjs: ${unknown.join(", ")}`);

const catalog = [];
for (const law of LAWS.filter((l) => cited.has(l.id))) {
  const wanted = cited.get(law.id);
  const articles = law.boe ? await fetchBoe(law, wanted, date) : await fetchBoc(law);
  const missing = [...wanted].filter((n) => !articles.some((a) => a.n === n));
  if (missing.length) throw new Error(`${law.id}: faltan los artículos ${missing.join(", ")}`);
  const { boe, boc, blockIds, annex, ...meta } = law;
  const data = {
    ...meta,
    source: boe ? "BOE" : "BOC",
    url: boe ? `https://www.boe.es/buscar/act.php?id=${boe}` : boc,
    textDate: boe ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}` : null,
    articles,
  };
  await writeFile(new URL(`${law.id}.json`, outDir), JSON.stringify(data, null, 1) + "\n");
  catalog.push({ ...data, articles: articles.map((a) => a.n) });
  const changed = articles.filter((a) => a.current).length;
  console.log(`✓ ${law.short}: ${articles.length} artículos${changed ? ` (${changed} modificados después)` : ""}`);
}

// Índice ligero que la app carga al arrancar; el texto de cada norma se carga al usarlo.
await writeFile(new URL("catalog.json", outDir), JSON.stringify(catalog, null, 1) + "\n");
