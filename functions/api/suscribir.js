/**
 * POST /api/suscribir — alta de suscriptor (vista previa).
 * Guarda la referencia de Pago Móvil en D1 (tabla `referencias`), crea la cuenta en `miembros`
 * con una contraseña temporal de 8 caracteres (solo se guarda su hash PBKDF2) y se la envía por
 * correo si el envío está activado (EMAIL_PROVIDER). Ver scripts/miembros.sql.
 */
import {
  PLANES, EMAIL_RE, json, clean, normalizarId, ahoraCaracas,
  claveTemporal, hashClave, enviarCorreo, correoClaveTemporal,
} from "../../lib/miembros.js";

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ ok: false, error: "sin_base_de_datos" }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: "json_invalido" }, 400); }

  const identificacionTexto = clean(b.identificacion, 40);
  const identificacion = normalizarId(identificacionTexto);
  const nombre = clean(b.nombre, 120);
  const correo = clean(b.correo, 160).toLowerCase();
  const telefono = clean(b.telefono, 20);
  const plan = clean(b.plan, 20).toLowerCase();
  const referencia = clean(b.referencia, 40);
  const tasa = b.tasa == null || b.tasa === "" ? null : Number(b.tasa);

  const errores = {};
  if (identificacion.length < 5) errores.identificacion = "Indique su número de identificación.";
  if (nombre.length < 3 || !/\s/.test(nombre)) errores.nombre = "Indique su nombre completo.";
  if (!EMAIL_RE.test(correo)) errores.correo = "Indique un correo válido.";
  if (!/^\+[1-9]\d{6,14}$/.test(telefono)) errores.telefono = "Indique un número telefónico válido con su código de país.";
  if (!PLANES[plan]) errores.plan = "Elija un plan.";
  if (!/^[0-9A-Za-z./-]{4,40}$/.test(referencia)) errores.referencia = "Indique el número de referencia del Pago Móvil.";
  if (tasa != null && (!Number.isFinite(tasa) || tasa <= 0 || tasa > 1e9)) errores.tasa = "Tasa no válida.";
  if (Object.keys(errores).length) return json({ ok: false, error: "validacion", errores }, 400);

  const monto_usd = PLANES[plan].usd;
  const monto_bs = tasa != null ? Number((tasa * monto_usd).toFixed(2)) : null;
  const fecha = ahoraCaracas();
  const userAgent = (request.headers.get("User-Agent") || "").slice(0, 300);

  const existente = await env.DB.prepare(
    "SELECT id, identificacion, correo FROM miembros WHERE identificacion = ? OR correo = ?"
  ).bind(identificacion, correo).all();
  const filas = existente.results || [];

  if (filas.length > 1 || (filas.length === 1 && (filas[0].identificacion !== identificacion || filas[0].correo !== correo))) {
    return json({
      ok: false,
      error: "datos_en_uso",
      mensaje: "Ese número de identificación o ese correo ya están registrados con otros datos. Escríbanos a anadiaaistudio@gmail.com para revisarlo.",
    }, 409);
  }

  let miembroId;
  let nuevo = false;
  let correoRes = { enviado: false, motivo: "no_aplica" };

  if (filas.length === 1) {
    // Renovación: misma persona; no se cambia su contraseña.
    miembroId = filas[0].id;
    await env.DB.prepare("UPDATE miembros SET plan = ?, telefono = ?, nombre = ?, actualizado = ? WHERE id = ?")
      .bind(plan, telefono, nombre, fecha, miembroId).run();
  } else {
    nuevo = true;
    const temporal = claveTemporal(8);
    const hash = await hashClave(temporal);
    const ins = await env.DB.prepare(
      `INSERT INTO miembros (identificacion, nombre, correo, telefono, plan, estado, clave_hash, debe_cambiar_clave, clave_enviada, user_agent, creado)
       VALUES (?, ?, ?, ?, ?, 'pendiente_verificacion', ?, 1, 0, ?, ?)`
    ).bind(identificacion, nombre, correo, telefono, plan, hash, userAgent, fecha).run();
    miembroId = ins.meta.last_row_id;
    const url = new URL("/miembros/", request.url).toString();
    correoRes = await enviarCorreo(env, { to: correo, ...correoClaveTemporal({ nombre, clave: temporal, url }) });
    if (correoRes.enviado) {
      await env.DB.prepare("UPDATE miembros SET clave_enviada = 1 WHERE id = ?").bind(miembroId).run();
    }
  }

  await env.DB.prepare(
    `INSERT INTO referencias (referencia, nombre, correo, monto_bs, tasa, plan, fecha, user_agent, identificacion, telefono, monto_usd, miembro_id, actualizado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(referencia, nombre, correo, monto_bs, tasa, plan, fecha, userAgent, identificacion, telefono, monto_usd, miembroId, fecha).run();

  return json({ ok: true, nuevo, correo_enviado: correoRes.enviado, motivo_correo: correoRes.enviado ? null : correoRes.motivo, fecha, monto_bs, monto_usd });
}

export async function onRequestGet() {
  return json({ ok: false, error: "metodo_no_permitido" }, 405);
}
