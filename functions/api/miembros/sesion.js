/** GET /api/miembros/sesion — estado de la sesión actual. */
import { json, leerSesion } from "../../../lib/miembros.js";

export async function onRequestGet({ request, env }) {
  const s = await leerSesion(request, env);
  if (!s) return json({ ok: false, sesion: false });
  const m = s.miembro;
  return json({ ok: true, sesion: true, cambiar: s.cambio, nombre: m.nombre, plan: m.plan, estado: m.estado });
}
