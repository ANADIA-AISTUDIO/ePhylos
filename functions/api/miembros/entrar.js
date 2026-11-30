/** POST /api/miembros/entrar — { usuario (identificación o correo), clave } */
import { json, clean, normalizarId, ahoraCaracas, verificarClave, crearCookieSesion } from "../../../lib/miembros.js";

const MAX_INTENTOS = 5;
const BLOQUEO_SEG = 15 * 60;

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.SESSION_SECRET) return json({ ok: false, error: "no_configurado" }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: "json_invalido" }, 400); }
  const usuario = clean(b.usuario, 160);
  const clave = typeof b.clave === "string" ? b.clave.slice(0, 128) : "";
  if (usuario.length < 4 || clave.length < 1) return json({ ok: false, error: "credenciales" }, 400);

  let m;
  if (usuario.includes("@")) {
    m = await env.DB.prepare("SELECT * FROM miembros WHERE correo = ?").bind(usuario.toLowerCase()).first();
  } else {
    const id = normalizarId(usuario);
    m = await env.DB.prepare(
      "SELECT * FROM miembros WHERE identificacion IN (?, ?, ?) ORDER BY identificacion = ? DESC LIMIT 1"
    ).bind(id, "V" + id, "E" + id, id).first();
  }
  const fallo = json({ ok: false, error: "credenciales", mensaje: "Identificación, correo o contraseña incorrectos." }, 401);
  if (!m) return fallo;

  if (m.bloqueado_hasta && Date.parse(m.bloqueado_hasta) > Date.now()) {
    return json({ ok: false, error: "bloqueado", mensaje: "Demasiados intentos. Vuelva a intentarlo en 15 minutos." }, 429);
  }

  let ok = await verificarClave(clave, m.clave_hash);
  let usoReset = false;
  if (!ok && m.reset_hash && m.reset_expira && Date.parse(m.reset_expira) > Date.now()) {
    ok = await verificarClave(clave, m.reset_hash);
    usoReset = ok;
  }

  const ahora = ahoraCaracas();
  if (!ok) {
    const intentos = (m.intentos_fallidos || 0) + 1;
    if (intentos >= MAX_INTENTOS) {
      await env.DB.prepare("UPDATE miembros SET intentos_fallidos = 0, bloqueado_hasta = ? WHERE id = ?")
        .bind(ahoraCaracas(BLOQUEO_SEG), m.id).run();
    } else {
      await env.DB.prepare("UPDATE miembros SET intentos_fallidos = ? WHERE id = ?").bind(intentos, m.id).run();
    }
    return fallo;
  }

  if (usoReset) {
    await env.DB.prepare(
      "UPDATE miembros SET clave_hash = reset_hash, reset_hash = NULL, reset_expira = NULL, debe_cambiar_clave = 1, actualizado = ? WHERE id = ?"
    ).bind(ahora, m.id).run();
    m.clave_hash = m.reset_hash;
    m.debe_cambiar_clave = 1;
  }
  await env.DB.prepare("UPDATE miembros SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso = ? WHERE id = ?")
    .bind(ahora, m.id).run();

  const cambiar = m.debe_cambiar_clave === 1;
  const cookie = await crearCookieSesion(env, m, { cambio: cambiar });
  return json({ ok: true, cambiar, nombre: m.nombre }, 200, { "Set-Cookie": cookie });
}
