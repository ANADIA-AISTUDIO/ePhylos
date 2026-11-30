/**
 * Recibe una referencia de Pago Móvil y la guarda en D1 (env.DB) o, si no hay D1, en KV (env.REFERENCIAS).
 * No hay endpoint público de listado.
 *
 * Crear D1 (cuando el token tenga permiso Account → D1 → Edit):
 *   npx wrangler d1 create ephylos-referencias
 *   npx wrangler d1 execute ephylos-referencias --remote --file=scripts/referencias.sql
 * En wrangler.toml:
 *   [[d1_databases]]
 *   binding = "DB"
 *   database_name = "ephylos-referencias"
 *   database_id = "<id>"
 *
 * Consultar después (no hay listado público):
 *   npx wrangler d1 execute ephylos-referencias --remote --command "SELECT id, referencia, nombre, correo, plan, monto_bs, tasa, fecha FROM referencias ORDER BY id DESC LIMIT 100;"
 */
const PLANES = new Set(["mensual", "trimestral", "semestral"]);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "json_invalido" }, 400);
  }

  const referencia = clean(body.referencia, 40);
  const nombre = clean(body.nombre, 120);
  const correo = clean(body.correo, 160).toLowerCase();
  const plan = clean(body.plan, 20).toLowerCase();
  const monto_bs = body.monto_bs == null || body.monto_bs === "" ? null : Number(body.monto_bs);
  const tasa = body.tasa == null || body.tasa === "" ? null : Number(body.tasa);

  if (referencia.length < 4 || !/^[0-9A-Za-z./-]{4,40}$/.test(referencia)) {
    return json({ ok: false, error: "referencia_invalida" }, 400);
  }
  if (nombre.length < 2) {
    return json({ ok: false, error: "nombre_invalido" }, 400);
  }
  if (!EMAIL.test(correo)) {
    return json({ ok: false, error: "correo_invalido" }, 400);
  }
  if (plan && !PLANES.has(plan)) {
    return json({ ok: false, error: "plan_invalido" }, 400);
  }
  if (monto_bs != null && (!Number.isFinite(monto_bs) || monto_bs <= 0 || monto_bs > 1e9)) {
    return json({ ok: false, error: "monto_invalido" }, 400);
  }
  if (tasa != null && (!Number.isFinite(tasa) || tasa <= 0 || tasa > 1e9)) {
    return json({ ok: false, error: "tasa_invalida" }, 400);
  }

  const fecha = nowCaracasIso();
  const userAgent = (request.headers.get("User-Agent") || "").slice(0, 300);
  const row = {
    referencia,
    nombre,
    correo,
    plan: plan || null,
    monto_bs,
    tasa,
    fecha,
    user_agent: userAgent,
  };

  try {
    const persistido = await persist(env, row);
    return json({ ok: true, persistido, fecha });
  } catch {
    // El correo de FormSubmit sigue en el navegador; no bloqueamos el aviso.
    return json({ ok: true, persistido: false, fecha, aviso: "sin_almacen" }, 200);
  }
}

export async function onRequestGet() {
  return json({ ok: false, error: "metodo_no_permitido" }, 405);
}

async function persist(env, row) {
  if (env && env.DB && typeof env.DB.prepare === "function") {
    await env.DB.prepare(
      `INSERT INTO referencias (referencia, nombre, correo, monto_bs, tasa, plan, fecha, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        row.referencia,
        row.nombre,
        row.correo,
        row.monto_bs,
        row.tasa,
        row.plan,
        row.fecha,
        row.user_agent
      )
      .run();
    return true;
  }
  if (env && env.REFERENCIAS && typeof env.REFERENCIAS.put === "function") {
    const key = `ref:${row.fecha}:${row.referencia}`;
    await env.REFERENCIAS.put(key, JSON.stringify(row));
    return true;
  }
  return false;
}

function nowCaracasIso() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const g = (t) => parts.find((p) => p.type === t)?.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}:${g("second")}-04:00`;
}

function clean(v, max) {
  return String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
