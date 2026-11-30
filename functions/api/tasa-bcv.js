/**
 * Tasa oficial USD del BCV, con reserva en dolarapi (replica la tasa oficial).
 * Caché aproximada de 30 minutos.
 */
const CACHE_MS = 30 * 60 * 1000;
const BCV_URL = "https://www.bcv.org.ve/";
const DOLARAPI_URL = "https://ve.dolarapi.com/v1/dolares/oficial";
const UA =
  "Mozilla/5.0 (compatible; ePhylos/1.0; +https://ephylos-preview.pages.dev)";

let memory = { at: 0, payload: null };

export async function onRequestGet({ request }) {
  try {
    const now = Date.now();
    if (memory.payload && now - memory.at < CACHE_MS) {
      return json(memory.payload, 200, "HIT");
    }

    const cache = caches.default;
    const cacheKey = new Request("https://ephylos.internal/api/tasa-bcv", {
      method: "GET",
    });
    const cached = await cache.match(cacheKey);
    if (cached) {
      const payload = await cached.clone().json();
      memory = { at: now, payload };
      return json(payload, 200, "HIT");
    }

    let payload = await fetchBcv();
    if (!payload) payload = await fetchDolarapi();
    if (!payload) {
      return json({ ok: false, error: "tasa_no_disponible" }, 503, "MISS");
    }

    memory = { at: now, payload };
    const res = json(payload, 200, "MISS");
    try {
      const toStore = res.clone();
      toStore.headers.set("Cache-Control", "public, max-age=1800");
      await cache.put(cacheKey, toStore);
    } catch {
      /* el Cache API no está en todos los entornos locales */
    }
    return res;
  } catch {
    return json({ ok: false, error: "tasa_no_disponible" }, 503, "MISS");
  }
}

async function fetchBcv() {
  try {
    const res = await fetch(BCV_URL, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
      cf: { cacheTtl: 1800, cacheEverything: true },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const parsed = parseBcv(html);
    if (!parsed) return null;
    return {
      ok: true,
      tasa: parsed.tasa,
      fecha_valor: parsed.fecha_valor,
      fecha_valor_texto: parsed.fecha_valor_texto,
      fuente: "bcv",
      fuente_etiqueta: "Banco Central de Venezuela",
    };
  } catch {
    return null;
  }
}

async function fetchDolarapi() {
  try {
    const res = await fetch(DOLARAPI_URL, {
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    const tasa = Number(data.promedio);
    if (!Number.isFinite(tasa) || tasa <= 0) return null;
    const iso = String(data.fechaActualizacion || "").trim();
    return {
      ok: true,
      tasa,
      fecha_valor: iso || null,
      fecha_valor_texto: formatearFecha(iso),
      fuente: "alterna",
      fuente_etiqueta: "fuente alterna que replica la tasa oficial del BCV",
    };
  } catch {
    return null;
  }
}

function parseBcv(html) {
  const start = html.search(/id=["']dolar["']/i);
  if (start < 0) return null;
  const slice = html.slice(start, start + 3000);
  const strong = slice.match(/<strong[^>]*>\s*([\d.,]+)\s*<\/strong>/i);
  if (!strong) return null;
  const tasa = parseVeNumber(strong[1]);
  if (!tasa) return null;

  const fechaAttr = html.match(
    /Fecha Valor:[\s\S]{0,280}?content=["']([^"']+)["'][\s\S]{0,200}?>([^<]+)/i
  );
  const fechaPlain = html.match(/Fecha Valor:\s*([^<\n]+)/i);
  const iso = fechaAttr ? fechaAttr[1].trim() : null;
  const texto =
    (fechaAttr && fechaAttr[2].trim()) ||
    (fechaPlain && fechaPlain[1].trim()) ||
    formatearFecha(iso);
  return { tasa, fecha_valor: iso, fecha_valor_texto: compact(texto) };
}

function parseVeNumber(raw) {
  const s = String(raw).trim().replace(/\s/g, "");
  if (!s) return null;
  let normalized;
  if (s.includes(",") && s.includes(".")) {
    const lastComma = s.lastIndexOf(",");
    const lastDot = s.lastIndexOf(".");
    normalized =
      lastComma > lastDot
        ? s.replace(/\./g, "").replace(",", ".")
        : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    normalized = s.replace(/\./g, "").replace(",", ".");
  } else {
    normalized = s;
  }
  const n = Number(normalized);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatearFecha(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return iso;
    return formatearFecha(`${m[1]}-${m[2]}-${m[3]}T12:00:00-04:00`);
  }
  try {
    return new Intl.DateTimeFormat("es-VE", {
      timeZone: "America/Caracas",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(d);
  } catch {
    return iso;
  }
}

function compact(s) {
  return String(s || "").replace(/\s+/g, " ").trim() || null;
}

function json(body, status, cacheState) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 ? "public, max-age=1800" : "no-store",
      "X-Tasa-Cache": cacheState,
    },
  });
}
