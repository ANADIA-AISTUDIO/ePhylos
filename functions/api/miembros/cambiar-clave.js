/** POST /api/miembros/cambiar-clave — { nueva, repetir, actual? }. Requiere sesión. */
import { json, ahoraCaracas, leerSesion, verificarClave, hashClave, validarClaveNueva, crearCookieSesion } from "../../../lib/miembros.js";

export async function onRequestPost({ request, env }) {
  const s = await leerSesion(request, env);
  if (!s) return json({ ok: false, error: "sin_sesion" }, 401);
  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: "json_invalido" }, 400); }
  const nueva = typeof b.nueva === "string" ? b.nueva : "";
  const repetir = typeof b.repetir === "string" ? b.repetir : "";
  if (!s.cambio) {
    if (!(await verificarClave(String(b.actual || ""), s.miembro.clave_hash))) {
      return json({ ok: false, error: "actual_incorrecta", mensaje: "La contraseña actual no es correcta." }, 400);
    }
  }
  const err = validarClaveNueva(nueva);
  if (err) return json({ ok: false, error: "clave_debil", mensaje: err }, 400);
  if (nueva !== repetir) return json({ ok: false, error: "no_coinciden", mensaje: "Las dos contraseñas no coinciden." }, 400);
  if (await verificarClave(nueva, s.miembro.clave_hash)) {
    return json({ ok: false, error: "igual_a_temporal", mensaje: "La contraseña nueva debe ser distinta de la temporal." }, 400);
  }
  const hash = await hashClave(nueva);
  await env.DB.prepare(
    "UPDATE miembros SET clave_hash = ?, debe_cambiar_clave = 0, reset_hash = NULL, reset_expira = NULL, actualizado = ? WHERE id = ?"
  ).bind(hash, ahoraCaracas(), s.miembro.id).run();
  const cookie = await crearCookieSesion(env, { ...s.miembro, clave_hash: hash }, { cambio: false });
  return json({ ok: true }, 200, { "Set-Cookie": cookie });
}
