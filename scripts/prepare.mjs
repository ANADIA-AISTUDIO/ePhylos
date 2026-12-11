import { mkdir, readdir, readFile, rm, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sourceDir = path.join(root, "contenido", "articulos");
const imageDir = path.join(root, "contenido", "img");
const contentDir = path.join(root, "src", "content", "articulos");
const publicImg = path.join(root, "public", "img");
const pdfSource = path.join(root, "contenido", "pdf");
const publicPdf = path.join(root, "public", "pdf");
const generated = path.join(root, "src", "generated");

/** Vista previa completa: PREVIEW_ALL=1 abre los 78 ensayos sin tocar el calendario de producción
 *  (cada ensayo conserva su mes y su etiqueta de edición). Por defecto, la compuerta por mes manda. */
const PREVIEW_ALL = ["1", "true", "si", "sí"].includes(String(process.env.PREVIEW_ALL || "").trim().toLowerCase());

const MONTHS = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];

/** El mes 0 se publica el día del lanzamiento. Los siguientes, el día 1. */
const MES0_OPEN = "2026-11-26";

function editionMonthStart(mes) {
  const date = new Date(Date.UTC(2026, 11 + mes, 1));
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

function editionStart(mes) {
  return mes === 0 ? MES0_OPEN : editionMonthStart(mes);
}

function caracasDate(instant) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

function referenceDate() {
  const override = process.env.EPHYLOS_AS_OF;
  if (!override) return caracasDate(new Date());
  const trimmed = override.trim();
  const instant = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? new Date(`${trimmed}T12:00:00-04:00`)
    : new Date(trimmed);
  if (Number.isNaN(instant.getTime())) throw new Error(`EPHYLOS_AS_OF inválido: ${override}`);
  return caracasDate(instant);
}

function parseFrontmatter(raw) {
  if (!raw.startsWith("---")) throw new Error("Falta el front matter");
  const end = raw.indexOf("\n---", 3);
  if (end < 0) throw new Error("Front matter sin cierre");
  const block = raw.slice(3, end).trim();
  const body = raw.slice(end + 4).replace(/^\n/, "");
  const data = {};
  let key = null;
  let list = null;
  let blockKey = null;
  let blockLines = [];
  const flushBlock = () => {
    if (blockKey) {
      data[blockKey] = blockLines.join("\n").trim();
      blockKey = null;
      blockLines = [];
    }
  };
  for (const line of block.split("\n")) {
    if (blockKey && (line.startsWith("  ") || line.startsWith("\t"))) {
      blockLines.push(line.trim());
      continue;
    }
    flushBlock();
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && list) {
      data[list].push(item[1].replace(/^"|"$/g, ""));
      continue;
    }
    const field = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!field) continue;
    key = field[1];
    const value = field[2];
    if (value === "" || value === "|" || value === ">") {
      if (key === "autores") {
        data[key] = [];
        list = key;
      } else {
        blockKey = key;
        list = null;
      }
      continue;
    }
    list = null;
    data[key] = value.replace(/^"|"$/g, "");
  }
  flushBlock();
  data.numero = Number(data.numero);
  if (data.mes !== undefined) data.mes = Number(data.mes);
  return { data, body };
}

function editionMeta(mes) {
  const inicio = editionStart(mes);
  const label = editionMonthStart(mes);
  const [year, month] = label.split("-").map(Number);
  const nombreMes = MONTHS[month - 1];
  const nombre = `${nombreMes[0].toUpperCase()}${nombreMes.slice(1)} ${year}`;
  return { mes, inicio, nombre, anuncio: `Próximamente · ${nombreMes} ${year}`, ancla: `mes-${mes}` };
}

const amazonConfig = JSON.parse(await readFile(path.join(root, "src/data/amazon.json"), "utf8"));
// Preferir AMAZON_TAG del entorno; si falta, src/data/amazon.json. El marcador TAG-AFILIADO nunca
// viaja en una URL: sin etiqueta real se quita el parámetro tag; con etiqueta real se sustituye.
const amazonTag = String(process.env.AMAZON_TAG ?? amazonConfig.tag ?? "").trim();
const tagValido = Boolean(amazonTag) && amazonTag !== "TAG-AFILIADO";
// Aviso visible que escribe ePhylos junto a cada enlace. Se muestra mientras no haya etiqueta real.
const MARCADOR_VISIBLE = /\s*\(etiqueta: TAG-AFILIADO, provisional\)/g;

function applyAmazonTag(markdown) {
  let out = markdown.replace(/https?:\/\/(?:www\.)?amazon\.[^\s)"]+/gi, (rawUrl) => {
    let url;
    try {
      url = new URL(rawUrl);
    } catch {
      return rawUrl;
    }
    url.searchParams.delete("tag");
    if (tagValido) url.searchParams.set("tag", amazonTag);
    return url.toString();
  });
  if (tagValido) out = out.replace(MARCADOR_VISIBLE, "");
  return out;
}

const mesesMap = JSON.parse(await readFile(path.join(root, "contenido", "meses.json"), "utf8"));

/** Los .md de origen llevan `# título` y `## A versus B`, que la cabecera de la página ya muestra,
 *  y encabezados `###`. Para publicar se retiran esas dos líneas y se sube un nivel cada `###`.
 *  El texto del ensayo no se modifica. */
function prepararCuerpo(body) {
  let lines = body.replace(/^\n+/, "").split("\n");
  if (lines[0]?.startsWith("# ")) lines.shift();
  while (lines[0] === "") lines.shift();
  if (lines[0]?.startsWith("## ")) lines.shift();
  return lines.map((l) => (l.startsWith("### ") ? l.slice(1) : l)).join("\n").replace(/^\n+/, "");
}

/** Resumen para tarjetas y metadatos: primer párrafo del artículo, hasta ~3 frases / 420 caracteres. */
function resumenDe(body) {
  const seccion = body.split(/\n###? Art[ií]culo\s*\n/)[1] ?? body;
  const parrafo = seccion
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith("*Por ") && !p.startsWith("#") && !p.startsWith("**") && !p.startsWith("-"));
  const texto = String(parrafo || "").replace(/\s+/g, " ").replace(/[*_]/g, "");
  const frases = texto.match(/[^.!?]+[.!?]+(?:\s|$)/g) || [texto];
  let out = "";
  for (const f of frases) {
    if (out && (out + f).length > 420) break;
    out += f;
    if (out.split(/[.!?]\s/).length >= 3) break;
  }
  return (out || texto).trim().slice(0, 460);
}

const yq = (v) => JSON.stringify(String(v));

const today = referenceDate();
await rm(contentDir, { recursive: true, force: true });
await rm(publicImg, { recursive: true, force: true });
await rm(publicPdf, { recursive: true, force: true });
await mkdir(contentDir, { recursive: true });
await mkdir(publicImg, { recursive: true });
await mkdir(publicPdf, { recursive: true });

let pdfByNumero = new Map();
try {
  const pdfNames = (await readdir(pdfSource)).filter((name) => name.endsWith(".pdf"));
  pdfByNumero = new Map(pdfNames.map((name) => [Number(name.slice(0, 2)), name]));
} catch {
  pdfByNumero = new Map();
}
const pdfMap = {};
await mkdir(generated, { recursive: true });

const files = (await readdir(sourceDir)).filter((name) => name.endsWith(".md")).sort();
const catalog = [];
const imagenesFaltantes = [];
const imagenesPublicas = new Set();
for (const file of files) {
  const raw = await readFile(path.join(sourceDir, file), "utf8");
  const { data, body } = parseFrontmatter(raw);
  const slug = file.replace(/\.md$/, "");
  const autores = Array.isArray(data.autores) ? data.autores : String(data.autores || "").split(/\s+versus\s+/i).map((x) => x.trim());
  if (autores.length !== 2 || !autores[0] || !autores[1]) throw new Error(`${file}: «autores» debe ser «A versus B»`);
  const mesDeclarado = Number.isFinite(data.mes) ? data.mes : mesesMap[String(data.numero)];
  const mes = Number.isFinite(mesDeclarado) ? mesDeclarado : Math.floor((data.numero - 1) / 6);
  if (Number.isFinite(data.mes) && mesesMap[String(data.numero)] !== undefined && mesesMap[String(data.numero)] !== data.mes) {
    throw new Error(`${file}: mes ${data.mes} no coincide con contenido/meses.json (${mesesMap[String(data.numero)]})`);
  }
  const meta = editionMeta(mes);
  const abiertoReal = today >= meta.inicio;
  const publicado = PREVIEW_ALL || abiertoReal;
  const imagenArchivo = `${slug}.jpg`;
  try {
    await readFile(path.join(imageDir, imagenArchivo));
  } catch {
    imagenesFaltantes.push(imagenArchivo);
  }
  const resumen = resumenDe(body);
  catalog.push({
    numero: data.numero,
    titulo: data.titulo,
    autores,
    resumen,
    imagen: `/img/${imagenArchivo}`,
    pie_imagen: data.pie_imagen || "",
    firma: data.firma || "",
    mes,
    slug,
    publicado,
    abierto_real: abiertoReal,
    anuncio: meta.anuncio,
    edicion: meta.nombre,
    ancla: meta.ancla,
  });
  // La tarjeta bloqueada de la portada usa esta misma ilustración. Se publica
  // aunque el mes siga cerrado, para que la portada no quede con imágenes rotas.
  // La página de lectura, el PDF y el sitemap siguen saliendo solo si el mes ya abrió.
  imagenesPublicas.add(imagenArchivo);
  if (publicado) {
    const front = [
      "---",
      `numero: ${data.numero}`,
      `titulo: ${yq(data.titulo)}`,
      "autores:",
      `  - ${yq(autores[0])}`,
      `  - ${yq(autores[1])}`,
      `firma: ${yq(data.firma || "")}`,
      `imagen: ${yq(imagenArchivo)}`,
      `pie_imagen: ${yq(data.pie_imagen || "")}`,
      `mes: ${mes}`,
      `resumen: ${yq(resumen)}`,
      "---",
      "",
    ].join("\n");
    await writeFile(path.join(contentDir, file), front + applyAmazonTag(prepararCuerpo(body)) + "\n");
    const pdfName = pdfByNumero.get(data.numero);
    if (pdfName) {
      await copyFile(path.join(pdfSource, pdfName), path.join(publicPdf, pdfName));
      pdfMap[slug] = `/pdf/${pdfName}`;
    }
  }
}
if (imagenesFaltantes.length) throw new Error(`Faltan imágenes en contenido/img: ${imagenesFaltantes.join(", ")}`);

catalog.sort((a, b) => b.numero - a.numero);
const editions = [...new Set(catalog.map((item) => item.mes))]
  .sort((a, b) => a - b)
  .map((mes) => ({ ...editionMeta(mes), abierto: today >= editionStart(mes) }));

await writeFile(path.join(generated, "catalog.json"), JSON.stringify({ today, preview: PREVIEW_ALL, editions, articulos: catalog }, null, 2));
await writeFile(path.join(generated, "pdf-map.json"), JSON.stringify(pdfMap, null, 2));
// El buscador público solo indexa lo ya abierto. Un mes futuro no aparece en listados.
const busqueda = catalog.filter((item) => item.publicado).map(({ titulo, autores, resumen, slug, publicado, anuncio }) => ({
  titulo,
  autores,
  resumen,
  slug,
  publicado,
  anuncio,
}));
await writeFile(path.join(root, "public", "busqueda.json"), JSON.stringify(busqueda));

for (const image of await readdir(imageDir)) {
  if (!/\.(jpe?g|png|webp|svg)$/i.test(image)) continue;
  // Portadas de tarjetas (abiertas o con candado). Un archivo que ninguna tarjeta usa no se copia.
  if (!imagenesPublicas.has(image)) continue;
  await copyFile(path.join(imageDir, image), path.join(publicImg, image));
}

const published = catalog.filter((item) => item.publicado).map((item) => item.numero);
console.log(`ePhylos · fecha de publicación ${today}${PREVIEW_ALL ? " · VISTA PREVIA COMPLETA (PREVIEW_ALL=1)" : ""} · abiertos: ${published.length} (${published.join(", ") || "ninguno"})`);
